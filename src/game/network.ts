import type { DataConnection, Peer } from 'peerjs';
import { COURSES } from './courses.ts';
import { buildWorldSnapshot, createRaceWorld, stepRaceWorld } from './engine.ts';
import {
  MAX_PLAYERS,
  RACER_PRESETS,
  type GameEvent,
  type LobbyPlayerInfo,
  type PlayerInput,
  type RaceWorld,
  type RoomStatePayload,
  type WorldSnapshot,
} from './types.ts';

export interface NetworkCallbacks {
  onConnectionChange?: (connected: boolean) => void;
  onWelcome?: (playerId: string) => void;
  onRoomState?: (room: RoomStatePayload) => void;
  onRoomError?: (message: string) => void;
  onRaceStart?: (courseId: string, playerId: string, snapshot: WorldSnapshot) => void;
  onSnapshot?: (snapshot: WorldSnapshot) => void;
}

interface P2PGuest {
  id: string;
  slot: number;
  name: string;
  conn: DataConnection;
  input: PlayerInput;
}

function emptyInput(): PlayerInput {
  return { left: false, right: false, up: false, down: false, jump: false, dive: false, shoot: false };
}

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function peerIdForRoom(code: string): string {
  return `wobbledash-room-${code.toUpperCase()}`;
}

export class MultiplayerClient {
  private callbacks: NetworkCallbacks;
  private transport: 'unknown' | 'ws' | 'p2p' = 'unknown';

  // WebSocket transport state
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private manualClose = false;

  // Serverless WebRTC (PeerJS) transport state — works 100% on static Cloudflare Pages!
  private peer: Peer | null = null;
  private isP2PHost = false;
  private hostConn: DataConnection | null = null;
  private p2pRoomCode = '';
  private p2pCourseId = COURSES[0].id;
  private p2pFillBots = true;
  private p2pStatus: 'lobby' | 'racing' = 'lobby';
  private p2pHostName = 'Host';
  private p2pHostInput: PlayerInput = emptyInput();
  private p2pGuests = new Map<string, P2PGuest>();
  private p2pWorld: RaceWorld | null = null;
  private p2pLoopId: number | null = null;
  private p2pTick = 0;
  private p2pPendingEvents: GameEvent[] = [];

  private lastInputKey = '';
  private lastInputSentAt = 0;
  public playerId: string | null = null;
  public connected = false;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  async connect() {
    this.manualClose = false;
    if (this.transport === 'ws') {
      this.connectWebSocket();
      return;
    }
    if (this.transport === 'p2p') {
      this.connected = true;
      this.callbacks.onConnectionChange?.(true);
      return;
    }

    // Fast probe: use /ws if backend server exists, otherwise switch seamlessly to serverless WebRTC P2P (Cloudflare Pages)
    const hasWsServer = await this.probeBackendHealth();
    if (this.manualClose) return;

    if (hasWsServer) {
      this.transport = 'ws';
      this.connectWebSocket();
    } else {
      this.transport = 'p2p';
      this.connected = true;
      this.callbacks.onConnectionChange?.(true);
    }
  }

  private async probeBackendHealth(): Promise<boolean> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 900);
    try {
      const res = await fetch('/api/health', { signal: controller.signal });
      if (!res.ok) return false;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) return false;
      const data = (await res.json()) as { ok?: boolean };
      return data.ok === true;
    } catch {
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  }

  private connectWebSocket() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.callbacks.onConnectionChange?.(true);
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      this.handleIncomingMessage(msg);
    };

    ws.onclose = () => {
      this.connected = false;
      this.callbacks.onConnectionChange?.(false);
      if (!this.manualClose && this.transport === 'ws') {
        this.reconnectTimer = window.setTimeout(() => {
          this.connectWebSocket();
        }, 1800);
      }
    };

    ws.onerror = () => {
      // Handled by onclose
    };
  }

  private handleIncomingMessage(msg: Record<string, unknown>) {
    if (msg.type === 'welcome' && typeof msg.playerId === 'string') {
      this.playerId = msg.playerId;
      this.callbacks.onWelcome?.(msg.playerId);
    } else if (msg.type === 'room:state' && msg.room) {
      this.callbacks.onRoomState?.(msg.room as RoomStatePayload);
    } else if (msg.type === 'room:error' && typeof msg.message === 'string') {
      this.callbacks.onRoomError?.(msg.message);
    } else if (msg.type === 'race:start' && msg.snapshot) {
      this.callbacks.onRaceStart?.(
        String(msg.courseId),
        String(msg.playerId),
        msg.snapshot as WorldSnapshot
      );
    } else if (msg.type === 'race:snapshot' && msg.snapshot) {
      this.callbacks.onSnapshot?.(msg.snapshot as WorldSnapshot);
    }
  }

  disconnect() {
    this.manualClose = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.cleanupP2P();
    this.connected = false;
  }

  private cleanupP2P() {
    if (this.p2pLoopId !== null) {
      window.clearInterval(this.p2pLoopId);
      this.p2pLoopId = null;
    }
    for (const g of this.p2pGuests.values()) {
      try {
        g.conn.close();
      } catch {
        // Ignore close errors
      }
    }
    this.p2pGuests.clear();
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // Ignore close errors
      }
      this.hostConn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // Ignore destroy errors
      }
      this.peer = null;
    }
    this.isP2PHost = false;
    this.p2pWorld = null;
    this.p2pRoomCode = '';
    this.p2pStatus = 'lobby';
  }

  private sendWs(payload: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  // =========================================================================
  // PUBLIC MULTIPLAYER ACTIONS (Works identically on WS & Serverless P2P)
  // =========================================================================

  createRoom(name: string, courseId: string) {
    if (this.transport === 'ws') {
      this.sendWs({ type: 'room:create', name, courseId });
      return;
    }
    this.createP2PRoom(name, courseId);
  }

  joinRoom(code: string, name: string) {
    const cleanCode = code.toUpperCase().trim();
    if (this.transport === 'ws') {
      this.sendWs({ type: 'room:join', code: cleanCode, name });
      return;
    }
    this.joinP2PRoom(cleanCode, name);
  }

  leaveRoom() {
    if (this.transport === 'ws') {
      this.sendWs({ type: 'room:leave' });
      return;
    }
    this.cleanupP2P();
  }

  updateRoomConfig(courseId: string, fillWithBots: boolean) {
    if (this.transport === 'ws') {
      this.sendWs({ type: 'room:config', courseId, fillWithBots });
      return;
    }
    if (!this.isP2PHost) return;
    this.p2pCourseId = courseId;
    this.p2pFillBots = fillWithBots;
    this.broadcastP2PRoomState();
  }

  startRace() {
    if (this.transport === 'ws') {
      this.sendWs({ type: 'room:start' });
      return;
    }
    if (!this.isP2PHost) return;
    this.startP2PRace();
  }

  backToLobby() {
    if (this.transport === 'ws') {
      this.sendWs({ type: 'room:back_to_lobby' });
      return;
    }
    if (!this.isP2PHost) return;
    if (this.p2pLoopId !== null) {
      window.clearInterval(this.p2pLoopId);
      this.p2pLoopId = null;
    }
    this.p2pWorld = null;
    this.p2pStatus = 'lobby';
    this.broadcastP2PRoomState();
  }

  sendInput(input: PlayerInput) {
    if (this.transport === 'p2p' && this.isP2PHost) {
      this.p2pHostInput = { ...input };
      return;
    }

    const key = `${input.left ? 1 : 0}${input.right ? 1 : 0}${input.up ? 1 : 0}${input.down ? 1 : 0}${input.jump ? 1 : 0}${input.dive ? 1 : 0}${input.shoot ? 1 : 0}`;
    const now = performance.now();
    if (key === this.lastInputKey && now - this.lastInputSentAt < 140) {
      return;
    }
    this.lastInputKey = key;
    this.lastInputSentAt = now;

    const payload = {
      type: 'input:state',
      left: input.left,
      right: input.right,
      up: input.up,
      down: input.down,
      jump: input.jump,
      dive: input.dive,
      shoot: input.shoot,
    };

    if (this.transport === 'ws') {
      this.sendWs(payload);
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send(payload);
    }
  }

  // =========================================================================
  // SERVERLESS WEBRTC P2P IMPLEMENTATION (Zero Backend / Zero API Keys)
  // =========================================================================

  private async createP2PRoom(name: string, courseId: string) {
    this.cleanupP2P();
    const { Peer } = await import('peerjs');
    const code = generateRoomCode();
    const hostPeerId = peerIdForRoom(code);

    this.isP2PHost = true;
    this.p2pRoomCode = code;
    this.p2pCourseId = courseId;
    this.p2pFillBots = true;
    this.p2pStatus = 'lobby';
    this.p2pHostName = name.trim().slice(0, 14) || 'Host';
    this.p2pHostInput = emptyInput();

    const peer = new Peer(hostPeerId, { debug: 0 });
    this.peer = peer;

    peer.on('open', () => {
      this.playerId = 'p2p_host';
      this.callbacks.onWelcome?.('p2p_host');
      this.broadcastP2PRoomState();
    });

    peer.on('connection', (conn) => {
      conn.on('data', (raw) => {
        const msg = raw as Record<string, unknown>;
        if (msg.type === 'p2p:hello') {
          if (this.p2pGuests.size >= MAX_PLAYERS - 1) {
            conn.send({ type: 'room:error', message: `Room is full (max ${MAX_PLAYERS} players).` });
            window.setTimeout(() => conn.close(), 150);
            return;
          }
          if (this.p2pStatus === 'racing') {
            conn.send({ type: 'room:error', message: 'Race already in progress! Wait for next round.' });
            window.setTimeout(() => conn.close(), 150);
            return;
          }

          const usedSlots = new Set<number>([0, ...Array.from(this.p2pGuests.values()).map((g) => g.slot)]);
          let slot = 1;
          for (let s = 1; s < MAX_PLAYERS; s++) {
            if (!usedSlots.has(s)) {
              slot = s;
              break;
            }
          }
          const guestId = `p2p_${conn.peer.slice(-6)}_${slot}`;
          const guestName =
            typeof msg.name === 'string' && msg.name.trim()
              ? msg.name.trim().slice(0, 14)
              : `Player ${slot + 1}`;

          this.p2pGuests.set(conn.peer, {
            id: guestId,
            slot,
            name: guestName,
            conn,
            input: emptyInput(),
          });

          conn.send({ type: 'welcome', playerId: guestId });
          this.broadcastP2PRoomState();
        } else if (msg.type === 'input:state') {
          const guest = this.p2pGuests.get(conn.peer);
          if (guest) {
            guest.input = {
              left: Boolean(msg.left),
              right: Boolean(msg.right),
              up: Boolean(msg.up),
              down: Boolean(msg.down),
              jump: Boolean(msg.jump),
              dive: Boolean(msg.dive),
              shoot: Boolean(msg.shoot),
            };
          }
        }
      });

      conn.on('close', () => {
        const guest = this.p2pGuests.get(conn.peer);
        if (!guest) return;
        this.p2pGuests.delete(conn.peer);
        if (this.p2pWorld) {
          const racer = this.p2pWorld.racers.find((r) => r.id === guest.id);
          if (racer) {
            racer.isBot = true;
            racer.name = `${racer.name} (AI)`;
          }
        }
        this.broadcastP2PRoomState();
      });
    });

    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        // Rare collision on 4-letter code: retry with a new code
        this.createP2PRoom(name, courseId);
        return;
      }
      this.callbacks.onRoomError?.('Could not open P2P room. Please retry.');
    });
  }

  private async joinP2PRoom(code: string, name: string) {
    if (!/^[A-Z0-9]{4}$/.test(code)) {
      this.callbacks.onRoomError?.('Please enter a valid 4-character room code.');
      return;
    }
    this.cleanupP2P();
    const { Peer } = await import('peerjs');
    const peer = new Peer({ debug: 0 });
    this.peer = peer;

    peer.on('open', () => {
      const conn = peer.connect(peerIdForRoom(code), { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        conn.send({ type: 'p2p:hello', name: name.trim().slice(0, 14) || 'Runner' });
      });

      conn.on('data', (raw) => {
        if (raw && typeof raw === 'object') {
          this.handleIncomingMessage(raw as Record<string, unknown>);
        }
      });

      conn.on('close', () => {
        this.callbacks.onRoomError?.('Host closed the room.');
      });
    });

    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') {
        this.callbacks.onRoomError?.(`Room ${code} not found. Check the code and try again.`);
      } else {
        this.callbacks.onRoomError?.('Could not connect to room. Please try again.');
      }
    });
  }

  private buildP2PRoomPayload(): RoomStatePayload {
    const players: LobbyPlayerInfo[] = [
      {
        id: 'p2p_host',
        slot: 0,
        name: this.p2pHostName,
        color: RACER_PRESETS[0].color,
        accent: RACER_PRESETS[0].accent,
        accessory: RACER_PRESETS[0].accessory,
        isHost: true,
        ready: true,
      },
      ...Array.from(this.p2pGuests.values())
        .sort((a, b) => a.slot - b.slot)
        .map((g) => {
          const preset = RACER_PRESETS[g.slot % RACER_PRESETS.length];
          return {
            id: g.id,
            slot: g.slot,
            name: g.name,
            color: preset.color,
            accent: preset.accent,
            accessory: preset.accessory,
            isHost: false,
            ready: true,
          };
        }),
    ];

    return {
      code: this.p2pRoomCode,
      courseId: this.p2pCourseId,
      fillWithBots: this.p2pFillBots,
      status: this.p2pStatus,
      players,
    };
  }

  private broadcastP2PRoomState() {
    const payload = this.buildP2PRoomPayload();
    this.callbacks.onRoomState?.(payload);
    for (const g of this.p2pGuests.values()) {
      if (g.conn.open) {
        g.conn.send({ type: 'room:state', room: payload });
      }
    }
  }

  private startP2PRace() {
    if (this.p2pLoopId !== null) {
      window.clearInterval(this.p2pLoopId);
      this.p2pLoopId = null;
    }

    const specs: Array<{ id: string; slot: number; name: string; isBot: boolean }> = [
      { id: 'p2p_host', slot: 0, name: this.p2pHostName, isBot: false },
    ];
    const usedSlots = new Set<number>([0]);

    for (const g of Array.from(this.p2pGuests.values()).sort((a, b) => a.slot - b.slot)) {
      g.input = emptyInput();
      specs.push({ id: g.id, slot: g.slot, name: g.name, isBot: false });
      usedSlots.add(g.slot);
    }

    if (this.p2pFillBots) {
      const targetCount = Math.max(6, specs.length);
      for (let s = 0; s < MAX_PLAYERS && specs.length < targetCount; s++) {
        if (!usedSlots.has(s)) {
          const preset = RACER_PRESETS[s % RACER_PRESETS.length];
          specs.push({ id: `bot_${s}`, slot: s, name: `${preset.nameEn} (AI)`, isBot: true });
          usedSlots.add(s);
        }
      }
    }

    specs.sort((a, b) => a.slot - b.slot);
    this.p2pWorld = createRaceWorld(this.p2pCourseId, specs);
    this.p2pStatus = 'racing';
    this.p2pTick = 0;
    this.p2pPendingEvents = [];

    const initSnap = buildWorldSnapshot(this.p2pWorld);
    this.callbacks.onRaceStart?.(this.p2pCourseId, 'p2p_host', initSnap);

    for (const g of this.p2pGuests.values()) {
      if (g.conn.open) {
        g.conn.send({
          type: 'race:start',
          courseId: this.p2pCourseId,
          playerId: g.id,
          snapshot: initSnap,
        });
      }
    }

    const FIXED_DT = 1 / 60;
    this.p2pLoopId = window.setInterval(() => {
      if (!this.p2pWorld) return;
      const inputs: Record<string, PlayerInput> = {
        p2p_host: this.p2pHostInput,
      };
      for (const g of this.p2pGuests.values()) {
        inputs[g.id] = g.input;
      }

      stepRaceWorld(this.p2pWorld, inputs, FIXED_DT);
      if (this.p2pWorld.events.length > 0) {
        this.p2pPendingEvents.push(...this.p2pWorld.events);
      }

      this.p2pTick += 1;
      if (this.p2pTick % 2 === 0 || this.p2pWorld.phase === 'finished') {
        const snap = buildWorldSnapshot(this.p2pWorld);
        snap.events = this.p2pPendingEvents;
        this.p2pPendingEvents = [];

        this.callbacks.onSnapshot?.(snap);
        for (const g of this.p2pGuests.values()) {
          if (g.conn.open) {
            g.conn.send({ type: 'race:snapshot', snapshot: snap });
          }
        }

        if (this.p2pWorld.phase === 'finished' && this.p2pLoopId !== null) {
          window.clearInterval(this.p2pLoopId);
          this.p2pLoopId = null;
        }
      }
    }, 1000 / 60);
  }
}
