import type { DataConnection, Peer, PeerOptions } from 'peerjs';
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
  onRoomClosed?: (reason: string) => void;
  onRaceStart?: (courseId: string, playerId: string, snapshot: WorldSnapshot) => void;
  onSnapshot?: (snapshot: WorldSnapshot) => void;
}

export type PeerFactory = (id?: string, options?: Record<string, unknown>) => Promise<Peer>;

export interface MultiplayerClientOptions {
  peerFactory?: PeerFactory;
  forceTransport?: 'ws' | 'p2p';
}

interface P2PGuest {
  id: string;
  slot: number;
  name: string;
  conn: DataConnection;
  input: PlayerInput;
  missedPings: number;
}

function emptyInput(): PlayerInput {
  return { left: false, right: false, up: false, down: false, jump: false, dive: false, shoot: false };
}

export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(4);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

export function peerIdForRoom(code: string): string {
  return `wobbledash-room-${code.toUpperCase()}`;
}

function safeSend(conn: DataConnection, payload: unknown): boolean {
  try {
    if (!conn.open) return false;
    const dc = (conn as unknown as { dataChannel?: RTCDataChannel }).dataChannel;
    if (dc && dc.readyState !== 'open') return false;
    conn.send(payload);
    return true;
  } catch {
    return false;
  }
}

function canSendSnapshot(conn: DataConnection): boolean {
  if (!conn.open) return false;
  const dc = (conn as unknown as { dataChannel?: RTCDataChannel }).dataChannel;
  if (dc) {
    if (dc.readyState !== 'open') return false;
    // Skip frame if guest's send buffer is backed up so 1 slow peer never stalls the room
    if (dc.bufferedAmount > 48000) return false;
  }
  return true;
}

function isConnAlive(conn: DataConnection): boolean {
  if (!conn.open) return false;
  const pc = (conn as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
  if (pc && (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed')) {
    return false;
  }
  return true;
}

// Multi-STUN + open keyless community TURN relays so 5–8 friends connect even across mobile 4G/5G CGNAT
const P2P_PEER_OPTIONS = {
  debug: 0,
  pingInterval: 5000,
  config: {
    iceCandidatePoolSize: 8,
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
    ],
  },
};

export class MultiplayerClient {
  private callbacks: NetworkCallbacks;
  private peerFactory: PeerFactory;
  private transport: 'unknown' | 'ws' | 'p2p' = 'unknown';
  private connectPromise: Promise<void> | null = null;

  // WebSocket transport state
  private ws: WebSocket | null = null;
  private wsPendingQueue: string[] = [];
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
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
  private p2pLoopId: ReturnType<typeof setInterval> | null = null;
  private p2pHeartbeatId: ReturnType<typeof setInterval> | null = null;
  private p2pHelloIntervalId: ReturnType<typeof setInterval> | null = null;
  private p2pReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private p2pJoinTimer: ReturnType<typeof setTimeout> | null = null;
  private p2pRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private p2pTick = 0;
  private p2pPendingEvents: GameEvent[] = [];
  private p2pSessionSeq = 0;

  private lastInputKey = '';
  private lastInputSentAt = 0;
  public playerId: string | null = null;
  public connected = false;

  constructor(callbacks: NetworkCallbacks, options?: MultiplayerClientOptions) {
    this.callbacks = callbacks;
    if (options?.forceTransport) {
      this.transport = options.forceTransport;
    }
    this.peerFactory =
      options?.peerFactory ??
      (async (id?: string, opts?: Record<string, unknown>) => {
        const { Peer } = await import('peerjs');
        const peerOpts = opts as PeerOptions | undefined;
        if (id) return new Peer(id, peerOpts);
        return peerOpts ? new Peer(peerOpts) : new Peer();
      });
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
    if (this.connectPromise) {
      return this.connectPromise;
    }

    // Probe /api/health: use native /ws server when present, otherwise switch seamlessly to serverless WebRTC P2P
    this.connectPromise = (async () => {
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
    })();

    try {
      await this.connectPromise;
    } finally {
      this.connectPromise = null;
    }
  }

  private async probeBackendHealth(): Promise<boolean> {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch('/api/health', { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) return false;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) return false;
      const data = (await res.json()) as { ok?: boolean };
      return data.ok === true;
    } catch {
      return false;
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  private connectWebSocket() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.connected = true;
        this.callbacks.onConnectionChange?.(true);
      }
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.callbacks.onConnectionChange?.(true);
      while (this.wsPendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
        const queued = this.wsPendingQueue.shift();
        if (queued) ws.send(queued);
      }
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
        this.reconnectTimer = globalThis.setTimeout(() => {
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
    this.wsPendingQueue = [];
    if (this.reconnectTimer !== null) {
      globalThis.clearTimeout(this.reconnectTimer);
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
    this.p2pSessionSeq += 1;
    if (this.p2pLoopId !== null) {
      globalThis.clearInterval(this.p2pLoopId);
      this.p2pLoopId = null;
    }
    if (this.p2pHeartbeatId !== null) {
      globalThis.clearInterval(this.p2pHeartbeatId);
      this.p2pHeartbeatId = null;
    }
    if (this.p2pHelloIntervalId !== null) {
      globalThis.clearInterval(this.p2pHelloIntervalId);
      this.p2pHelloIntervalId = null;
    }
    if (this.p2pReconnectTimer !== null) {
      globalThis.clearTimeout(this.p2pReconnectTimer);
      this.p2pReconnectTimer = null;
    }
    if (this.p2pJoinTimer !== null) {
      globalThis.clearTimeout(this.p2pJoinTimer);
      this.p2pJoinTimer = null;
    }
    if (this.p2pRetryTimer !== null) {
      globalThis.clearTimeout(this.p2pRetryTimer);
      this.p2pRetryTimer = null;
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
      const oldPeer = this.peer;
      this.peer = null;
      try {
        oldPeer.destroy();
      } catch {
        // Ignore destroy errors
      }
    }
    this.isP2PHost = false;
    this.p2pWorld = null;
    this.p2pRoomCode = '';
    this.p2pStatus = 'lobby';
  }

  private sendWs(payload: unknown, queueIfConnecting = false) {
    const encoded = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(encoded);
    } else if (queueIfConnecting && this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      this.wsPendingQueue.push(encoded);
    }
  }

  // =========================================================================
  // PUBLIC MULTIPLAYER ACTIONS (Works identically on WS & Serverless P2P)
  // =========================================================================

  async createRoom(name: string, courseId: string) {
    if (this.transport === 'unknown') {
      await this.connect();
    }
    if (this.transport === 'ws') {
      this.sendWs({ type: 'room:create', name, courseId }, true);
      return;
    }
    this.createP2PRoom(name, courseId);
  }

  async joinRoom(code: string, name: string) {
    if (this.transport === 'unknown') {
      await this.connect();
    }
    const cleanCode = code.toUpperCase().trim();
    if (this.transport === 'ws') {
      this.sendWs({ type: 'room:join', code: cleanCode, name }, true);
      return;
    }
    this.joinP2PRoom(cleanCode, name, 0);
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
      globalThis.clearInterval(this.p2pLoopId);
      this.p2pLoopId = null;
    }
    this.p2pWorld = null;
    this.p2pStatus = 'lobby';
    this.pruneDeadP2PGuests(false);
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
    } else if (this.hostConn) {
      safeSend(this.hostConn, payload);
    }
  }

  // =========================================================================
  // SERVERLESS WEBRTC P2P IMPLEMENTATION (Zero Backend / Zero API Keys)
  // =========================================================================

  /**
   * Prunes genuinely dead/unresponsive guests using missed-ping counts (NOT raw wall-clock),
   * so switching apps (e.g. copying the room code into WhatsApp) never falsely kicks friends!
   */
  private pruneDeadP2PGuests(incrementPingMiss: boolean): boolean {
    let changed = false;
    for (const [peerKey, guest] of this.p2pGuests.entries()) {
      if (incrementPingMiss) {
        guest.missedPings += 1;
      }
      if (!isConnAlive(guest.conn) || guest.missedPings >= 5) {
        this.p2pGuests.delete(peerKey);
        try {
          guest.conn.close();
        } catch {
          // Ignore close errors
        }
        if (this.p2pWorld) {
          const racer = this.p2pWorld.racers.find((r) => r.id === guest.id);
          if (racer) {
            racer.isBot = true;
            racer.name = `${racer.name} (AI)`;
          }
        }
        changed = true;
      }
    }
    return changed;
  }

  private async createP2PRoom(name: string, courseId: string, retryAttempt = 0) {
    this.cleanupP2P();
    const sessionSeq = this.p2pSessionSeq;
    const code = generateRoomCode();
    const hostPeerId = peerIdForRoom(code);

    const peer = await this.peerFactory(hostPeerId, P2P_PEER_OPTIONS);
    if (sessionSeq !== this.p2pSessionSeq) {
      try {
        peer.destroy();
      } catch {
        // Ignore
      }
      return;
    }

    this.isP2PHost = true;
    this.p2pRoomCode = code;
    this.p2pCourseId = courseId;
    this.p2pFillBots = true;
    this.p2pStatus = 'lobby';
    this.p2pHostName = name.trim().slice(0, 14) || 'Host';
    this.p2pHostInput = emptyInput();
    this.peer = peer;

    let hasOpened = false;
    let signalingRetries = 0;

    const scheduleSignalingReconnect = () => {
      if (this.peer !== peer || peer.destroyed || signalingRetries >= 12) return;
      if (this.p2pReconnectTimer !== null) return;
      signalingRetries += 1;
      const delay = Math.min(8000, 1000 * signalingRetries);
      this.p2pReconnectTimer = globalThis.setTimeout(() => {
        this.p2pReconnectTimer = null;
        if (this.peer !== peer || peer.destroyed) return;
        if (peer.disconnected) {
          try {
            peer.reconnect();
          } catch {
            // Retried on next disconnect/error
          }
        }
      }, delay);
    };

    // Keep all guest WebRTC channels warm & prune genuinely dead connections every 4s
    this.p2pHeartbeatId = globalThis.setInterval(() => {
      if (this.peer !== peer) return;
      if (peer.disconnected && !peer.destroyed) {
        scheduleSignalingReconnect();
      }
      const pruned = this.pruneDeadP2PGuests(true);
      for (const g of this.p2pGuests.values()) {
        safeSend(g.conn, { type: 'p2p:ping' });
      }
      if (pruned && this.p2pStatus === 'lobby') {
        this.broadcastP2PRoomState();
      }
    }, 4000);

    peer.on('open', () => {
      if (this.peer !== peer) return;
      hasOpened = true;
      signalingRetries = 0;
      this.playerId = 'p2p_host';
      this.callbacks.onWelcome?.('p2p_host');
      this.broadcastP2PRoomState();
    });

    peer.on('disconnected', () => {
      if (this.peer !== peer) return;
      // Keep the room silently alive on the signaling server so friends 4..8 can keep joining!
      scheduleSignalingReconnect();
    });

    peer.on('connection', (conn) => {
      if (this.peer !== peer) return;

      const handleGuestGone = () => {
        if (this.peer !== peer) return;
        const guest = this.p2pGuests.get(conn.peer);
        if (!guest || guest.conn !== conn) return;
        this.p2pGuests.delete(conn.peer);
        if (this.p2pWorld) {
          const racer = this.p2pWorld.racers.find((r) => r.id === guest.id);
          if (racer) {
            racer.isBot = true;
            racer.name = `${racer.name} (AI)`;
          }
        }
        this.broadcastP2PRoomState();
      };

      const pc = (conn as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
      if (pc && typeof pc.addEventListener === 'function') {
        pc.addEventListener('iceconnectionstatechange', () => {
          if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') {
            handleGuestGone();
          }
        });
      }

      conn.on('open', () => {
        if (this.peer !== peer) return;
        const existing = this.p2pGuests.get(conn.peer);
        if (existing && existing.conn === conn) {
          existing.missedPings = 0;
          safeSend(conn, { type: 'welcome', playerId: existing.id });
          safeSend(conn, { type: 'room:state', room: this.buildP2PRoomPayload() });
        }
      });

      conn.on('data', (raw) => {
        if (this.peer !== peer) return;
        const msg = raw as Record<string, unknown>;
        if (!msg || typeof msg !== 'object') return;

        const existingGuest = this.p2pGuests.get(conn.peer);
        if (existingGuest) {
          existingGuest.missedPings = 0;
        }

        if (msg.type === 'p2p:pong' || msg.type === 'p2p:ping') {
          if (msg.type === 'p2p:ping') {
            safeSend(conn, { type: 'p2p:pong' });
          }
          return;
        }

        if (msg.type === 'p2p:hello') {
          // Strict room code verification guarantees zero cross-room crosstalk
          if (typeof msg.code === 'string' && msg.code.toUpperCase() !== this.p2pRoomCode) {
            safeSend(conn, { type: 'room:error', message: `Room ${msg.code} not found.` });
            globalThis.setTimeout(() => {
              try {
                conn.close();
              } catch {
                // Ignore
              }
            }, 150);
            return;
          }

          // Idempotent handshake: if guest retries hello, re-send welcome & room:state without duplicating slot!
          if (existingGuest) {
            existingGuest.conn = conn;
            existingGuest.missedPings = 0;
            safeSend(conn, { type: 'welcome', playerId: existingGuest.id });
            safeSend(conn, { type: 'room:state', room: this.buildP2PRoomPayload() });
            return;
          }

          // Prune any genuinely closed connections before checking capacity
          this.pruneDeadP2PGuests(false);

          if (this.p2pGuests.size >= MAX_PLAYERS - 1) {
            safeSend(conn, { type: 'room:error', message: `Room is full (max ${MAX_PLAYERS} players).` });
            globalThis.setTimeout(() => {
              try {
                conn.close();
              } catch {
                // Ignore
              }
            }, 200);
            return;
          }
          if (this.p2pStatus === 'racing') {
            safeSend(conn, { type: 'room:error', message: 'Race already in progress! Wait for next round.' });
            globalThis.setTimeout(() => {
              try {
                conn.close();
              } catch {
                // Ignore
              }
            }, 200);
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
            missedPings: 0,
          });

          safeSend(conn, { type: 'welcome', playerId: guestId });
          this.broadcastP2PRoomState();
        } else if (msg.type === 'input:state') {
          const guest = this.p2pGuests.get(conn.peer);
          if (guest) {
            guest.missedPings = 0;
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

      conn.on('close', handleGuestGone);
      conn.on('error', handleGuestGone);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      if (err.type === 'unavailable-id' && !hasOpened && retryAttempt < 6) {
        // Code already taken by another friend group: silently pick a fresh code
        this.createP2PRoom(name, courseId, retryAttempt + 1);
        return;
      }
      // Once the room is already open, signaling hiccups shouldn't kick the host or show an error
      if (hasOpened) {
        scheduleSignalingReconnect();
        return;
      }
      if (retryAttempt < 2) {
        this.p2pRetryTimer = globalThis.setTimeout(() => {
          this.p2pRetryTimer = null;
          if (this.peer === peer) {
            this.createP2PRoom(name, courseId, retryAttempt + 1);
          }
        }, 1000 + retryAttempt * 600);
        return;
      }
      this.callbacks.onRoomError?.('Could not open room right now. Please tap Create Room again.');
    });
  }

  private async joinP2PRoom(code: string, name: string, attempt = 0) {
    if (!/^[A-Z0-9]{4}$/.test(code)) {
      this.callbacks.onRoomError?.('Please enter a valid 4-character room code.');
      return;
    }
    this.cleanupP2P();
    const sessionSeq = this.p2pSessionSeq;
    const peer = await this.peerFactory(undefined, P2P_PEER_OPTIONS);
    if (sessionSeq !== this.p2pSessionSeq) {
      try {
        peer.destroy();
      } catch {
        // Ignore
      }
      return;
    }
    this.peer = peer;

    let joinedLobby = false;
    let retrying = false;

    const clearJoinTimers = () => {
      if (this.p2pJoinTimer !== null) {
        globalThis.clearTimeout(this.p2pJoinTimer);
        this.p2pJoinTimer = null;
      }
      if (this.p2pHelloIntervalId !== null) {
        globalThis.clearInterval(this.p2pHelloIntervalId);
        this.p2pHelloIntervalId = null;
      }
    };

    const retryOrFail = (reason: 'not-found' | 'timeout' | 'error') => {
      if (this.peer !== peer || joinedLobby || retrying) return;
      clearJoinTimers();

      // Automatically retry up to 2 more times with jittered delay so 4–8 simultaneous joins never collide!
      if (attempt < 2) {
        retrying = true;
        const jitterDelay = 450 + attempt * 450 + Math.floor(Math.random() * 450);
        this.p2pRetryTimer = globalThis.setTimeout(() => {
          this.p2pRetryTimer = null;
          if (sessionSeq !== this.p2pSessionSeq) return;
          this.joinP2PRoom(code, name, attempt + 1);
        }, jitterDelay);
        return;
      }

      this.cleanupP2P();
      if (reason === 'not-found') {
        this.callbacks.onRoomError?.(`Room ${code} not found. Check the code and try again.`);
      } else {
        this.callbacks.onRoomError?.(`Could not join room ${code}. Please tap Join again.`);
      }
    };

    const attemptTimeoutMs = attempt < 2 ? 5500 : 8000;
    this.p2pJoinTimer = globalThis.setTimeout(() => {
      this.p2pJoinTimer = null;
      retryOrFail('timeout');
    }, attemptTimeoutMs);

    peer.on('open', () => {
      if (this.peer !== peer) return;
      const conn = peer.connect(peerIdForRoom(code), {
        reliable: true,
        serialization: 'json',
      });
      this.hostConn = conn;

      const sendHello = () => {
        if (this.peer !== peer || joinedLobby) return;
        safeSend(conn, { type: 'p2p:hello', code, name: name.trim().slice(0, 14) || 'Runner' });
      };

      conn.on('open', () => {
        if (this.peer !== peer) return;
        sendHello();
        if (this.p2pHelloIntervalId !== null) {
          globalThis.clearInterval(this.p2pHelloIntervalId);
        }
        this.p2pHelloIntervalId = globalThis.setInterval(() => {
          if (this.peer !== peer || joinedLobby) {
            if (this.p2pHelloIntervalId !== null) {
              globalThis.clearInterval(this.p2pHelloIntervalId);
              this.p2pHelloIntervalId = null;
            }
            return;
          }
          sendHello();
        }, 650);

        if (this.p2pHeartbeatId !== null) {
          globalThis.clearInterval(this.p2pHeartbeatId);
        }
        this.p2pHeartbeatId = globalThis.setInterval(() => {
          if (this.peer !== peer) return;
          safeSend(conn, { type: 'p2p:ping' });
        }, 4000);
      });

      conn.on('data', (raw) => {
        if (this.peer !== peer) return;
        if (!raw || typeof raw !== 'object') return;
        const msg = raw as Record<string, unknown>;

        if (msg.type === 'p2p:ping') {
          safeSend(conn, { type: 'p2p:pong' });
          return;
        }
        if (msg.type === 'p2p:pong') {
          return;
        }

        if (msg.type === 'room:state' || msg.type === 'race:start') {
          joinedLobby = true;
          clearJoinTimers();
        } else if (msg.type === 'room:error') {
          joinedLobby = true;
          clearJoinTimers();
        }

        this.handleIncomingMessage(msg);
      });

      conn.on('close', () => {
        if (this.peer !== peer) return;
        if (joinedLobby) {
          clearJoinTimers();
          this.cleanupP2P();
          if (this.callbacks.onRoomClosed) {
            this.callbacks.onRoomClosed('Host closed the room.');
          } else {
            this.callbacks.onRoomError?.('Host closed the room.');
          }
        } else {
          retryOrFail('error');
        }
      });

      conn.on('error', () => {
        if (this.peer !== peer) return;
        if (!joinedLobby) {
          retryOrFail('error');
        }
      });
    });

    peer.on('disconnected', () => {
      if (this.peer !== peer) return;
      if (!joinedLobby && !peer.destroyed) {
        try {
          peer.reconnect();
        } catch {
          // Handled by attempt timeout
        }
      }
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      if (joinedLobby) return;
      if (err.type === 'peer-unavailable') {
        retryOrFail('not-found');
      } else {
        retryOrFail('error');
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
      safeSend(g.conn, { type: 'room:state', room: payload });
    }
  }

  private startP2PRace() {
    if (this.p2pLoopId !== null) {
      globalThis.clearInterval(this.p2pLoopId);
      this.p2pLoopId = null;
    }

    this.pruneDeadP2PGuests(false);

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
      safeSend(g.conn, {
        type: 'race:start',
        courseId: this.p2pCourseId,
        playerId: g.id,
        snapshot: initSnap,
      });
    }

    const FIXED_DT = 1 / 60;
    let lastTickTime = performance.now();
    let accum = 0;

    this.p2pLoopId = globalThis.setInterval(() => {
      if (!this.p2pWorld) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0, (now - lastTickTime) / 1000));
      lastTickTime = now;
      accum += rawDt;

      const inputs: Record<string, PlayerInput> = {
        p2p_host: this.p2pHostInput,
      };
      for (const g of this.p2pGuests.values()) {
        inputs[g.id] = g.input;
      }

      let stepped = false;
      while (accum >= FIXED_DT) {
        stepRaceWorld(this.p2pWorld, inputs, FIXED_DT);
        if (this.p2pWorld.events.length > 0) {
          this.p2pPendingEvents.push(...this.p2pWorld.events);
        }
        this.p2pTick += 1;
        accum -= FIXED_DT;
        stepped = true;
        if (this.p2pWorld.phase === 'finished') break;
      }

      if (!stepped) return;

      // Adaptive P2P snapshot cadence: 30Hz for 1–3 guests, 20Hz for 4–7 guests to prevent congestion
      const sendIntervalTicks = this.p2pGuests.size >= 4 ? 3 : 2;
      if (this.p2pTick % sendIntervalTicks === 0 || this.p2pWorld.phase === 'finished') {
        const snap = buildWorldSnapshot(this.p2pWorld);
        snap.events = this.p2pPendingEvents;
        this.p2pPendingEvents = [];

        this.callbacks.onSnapshot?.(snap);
        for (const g of this.p2pGuests.values()) {
          if (canSendSnapshot(g.conn)) {
            safeSend(g.conn, { type: 'race:snapshot', snapshot: snap });
          }
        }

        if (this.p2pWorld.phase === 'finished' && this.p2pLoopId !== null) {
          globalThis.clearInterval(this.p2pLoopId);
          this.p2pLoopId = null;
        }
      }
    }, 16);
  }
}
