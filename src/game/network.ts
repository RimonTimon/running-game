import type { PlayerInput, RoomStatePayload, WorldSnapshot } from './types.ts';

export interface NetworkCallbacks {
  onConnectionChange?: (connected: boolean) => void;
  onWelcome?: (playerId: string) => void;
  onRoomState?: (room: RoomStatePayload) => void;
  onRoomError?: (message: string) => void;
  onRaceStart?: (courseId: string, playerId: string, snapshot: WorldSnapshot) => void;
  onSnapshot?: (snapshot: WorldSnapshot) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: NetworkCallbacks;
  private reconnectTimer: number | null = null;
  private manualClose = false;
  private lastInputKey = '';
  private lastInputSentAt = 0;
  public playerId: string | null = null;
  public connected = false;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.manualClose = false;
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
    };

    ws.onclose = () => {
      this.connected = false;
      this.callbacks.onConnectionChange?.(false);
      if (!this.manualClose) {
        this.reconnectTimer = window.setTimeout(() => {
          this.connect();
        }, 1800);
      }
    };

    ws.onerror = () => {
      // Handled by onclose auto-reconnect
    };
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
    this.connected = false;
  }

  private send(payload: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  createRoom(name: string, courseId: string) {
    this.send({ type: 'room:create', name, courseId });
  }

  joinRoom(code: string, name: string) {
    this.send({ type: 'room:join', code: code.toUpperCase().trim(), name });
  }

  leaveRoom() {
    this.send({ type: 'room:leave' });
  }

  updateRoomConfig(courseId: string, fillWithBots: boolean) {
    this.send({ type: 'room:config', courseId, fillWithBots });
  }

  startRace() {
    this.send({ type: 'room:start' });
  }

  backToLobby() {
    this.send({ type: 'room:back_to_lobby' });
  }

  sendInput(input: PlayerInput) {
    const key = `${input.left ? 1 : 0}${input.right ? 1 : 0}${input.up ? 1 : 0}${input.down ? 1 : 0}${input.jump ? 1 : 0}${input.dive ? 1 : 0}`;
    const now = performance.now();
    if (key === this.lastInputKey && now - this.lastInputSentAt < 140) {
      return;
    }
    this.lastInputKey = key;
    this.lastInputSentAt = now;
    this.send({
      type: 'input:state',
      left: input.left,
      right: input.right,
      up: input.up,
      down: input.down,
      jump: input.jump,
      dive: input.dive,
    });
  }
}
