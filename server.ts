import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { COURSES } from './src/game/courses.ts';
import { buildWorldSnapshot, createRaceWorld, stepRaceWorld } from './src/game/engine.ts';
import {
  MAX_PLAYERS,
  RACER_PRESETS,
  type GameEvent,
  type LobbyPlayerInfo,
  type PlayerInput,
  type RaceWorld,
  type RoomStatePayload,
} from './src/game/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  name: string;
  slot: number;
  input: PlayerInput;
}

interface RoomInstance {
  code: string;
  hostId: string;
  courseId: string;
  fillWithBots: boolean;
  status: 'lobby' | 'racing';
  clients: Map<string, ConnectedClient>;
  world: RaceWorld | null;
  pendingEvents: GameEvent[];
  tickCounter: number;
  createdAt: number;
}

const rooms = new Map<string, RoomInstance>();
const clients = new Map<string, ConnectedClient>();

let nextClientSeq = 1;

function emptyInput(): PlayerInput {
  return { left: false, right: false, up: false, down: false, jump: false, dive: false, shoot: false };
}

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `R${Math.floor(100 + Math.random() * 899)}`;
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().slice(0, 16);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sendJson(ws: WebSocket, msg: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function buildRoomPayload(room: RoomInstance): RoomStatePayload {
  const players: LobbyPlayerInfo[] = Array.from(room.clients.values())
    .sort((a, b) => a.slot - b.slot)
    .map((c) => {
      const preset = RACER_PRESETS[c.slot % RACER_PRESETS.length];
      return {
        id: c.id,
        slot: c.slot,
        name: c.name,
        color: preset.color,
        accent: preset.accent,
        accessory: preset.accessory,
        isHost: c.id === room.hostId,
        ready: true,
      };
    });

  return {
    code: room.code,
    courseId: room.courseId,
    fillWithBots: room.fillWithBots,
    status: room.status,
    players,
  };
}

function broadcastRoomState(room: RoomInstance) {
  const payload = buildRoomPayload(room);
  for (const client of room.clients.values()) {
    sendJson(client.ws, { type: 'room:state', room: payload });
  }
}

function assignFreeSlot(room: RoomInstance): number {
  const used = new Set(Array.from(room.clients.values()).map((c) => c.slot));
  for (let s = 0; s < MAX_PLAYERS; s++) {
    if (!used.has(s)) return s;
  }
  return 0;
}

function startRoomRace(room: RoomInstance) {
  const specs: Array<{ id: string; slot: number; name: string; isBot: boolean }> = [];
  const usedSlots = new Set<number>();

  for (const c of Array.from(room.clients.values()).sort((a, b) => a.slot - b.slot)) {
    c.input = emptyInput();
    specs.push({ id: c.id, slot: c.slot, name: c.name, isBot: false });
    usedSlots.add(c.slot);
  }

  if (room.fillWithBots) {
    const targetCount = Math.max(6, specs.length);
    for (let s = 0; s < MAX_PLAYERS && specs.length < targetCount; s++) {
      if (!usedSlots.has(s)) {
        const preset = RACER_PRESETS[s % RACER_PRESETS.length];
        specs.push({
          id: `bot_${s}`,
          slot: s,
          name: `${preset.nameEn} (AI)`,
          isBot: true,
        });
        usedSlots.add(s);
      }
    }
  }

  specs.sort((a, b) => a.slot - b.slot);
  room.world = createRaceWorld(room.courseId, specs);
  room.status = 'racing';
  room.pendingEvents = [];
  room.tickCounter = 0;

  const snap = buildWorldSnapshot(room.world);
  for (const c of room.clients.values()) {
    sendJson(c.ws, {
      type: 'race:start',
      courseId: room.courseId,
      playerId: c.id,
      snapshot: snap,
    });
  }
  broadcastRoomState(room);
}

function removeClientFromRoom(client: ConnectedClient) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  room.clients.delete(client.id);

  // If race is active, convert disconnected human racer to AI so race stays smooth
  if (room.world) {
    const racer = room.world.racers.find((r) => r.id === client.id);
    if (racer) {
      racer.isBot = true;
      racer.name = `${racer.name} (AI)`;
    }
  }

  if (room.clients.size === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === client.id) {
    const nextHost = room.clients.values().next().value;
    if (nextHost) {
      room.hostId = nextHost.id;
    }
  }

  broadcastRoomState(room);
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size, players: clients.size });
  });

  wss.on('connection', (ws) => {
    const clientId = `p_${nextClientSeq++}_${Math.random().toString(36).slice(2, 6)}`;
    const client: ConnectedClient = {
      id: clientId,
      ws,
      roomCode: null,
      name: 'Racer',
      slot: 0,
      input: emptyInput(),
    };
    clients.set(clientId, client);

    sendJson(ws, { type: 'welcome', playerId: clientId });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'room:create') {
        removeClientFromRoom(client);
        const code = generateRoomCode();
        const courseId =
          typeof msg.courseId === 'string' && COURSES.some((c) => c.id === msg.courseId)
            ? msg.courseId
            : COURSES[0].id;
        client.name = sanitizeName(msg.name, 'Player 1');
        client.slot = 0;
        client.roomCode = code;

        const room: RoomInstance = {
          code,
          hostId: client.id,
          courseId,
          fillWithBots: true,
          status: 'lobby',
          clients: new Map([[client.id, client]]),
          world: null,
          pendingEvents: [],
          tickCounter: 0,
          createdAt: Date.now(),
        };
        rooms.set(code, room);
        broadcastRoomState(room);
      } else if (type === 'room:join') {
        const rawCode = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
        if (!/^[A-Z0-9]{4}$/.test(rawCode)) {
          sendJson(ws, { type: 'room:error', message: 'Invalid 4-character room code.' });
          return;
        }
        const room = rooms.get(rawCode);
        if (!room) {
          sendJson(ws, { type: 'room:error', message: `Room ${rawCode} not found.` });
          return;
        }
        if (room.clients.size >= MAX_PLAYERS) {
          sendJson(ws, { type: 'room:error', message: `Room is full (max ${MAX_PLAYERS} players).` });
          return;
        }
        if (room.status === 'racing') {
          sendJson(ws, { type: 'room:error', message: 'Race already in progress! Wait for next round.' });
          return;
        }

        removeClientFromRoom(client);
        client.slot = assignFreeSlot(room);
        client.name = sanitizeName(msg.name, `Player ${client.slot + 1}`);
        client.roomCode = room.code;
        room.clients.set(client.id, client);
        broadcastRoomState(room);
      } else if (type === 'room:leave') {
        removeClientFromRoom(client);
      } else if (type === 'room:config') {
        if (!client.roomCode) return;
        const room = rooms.get(client.roomCode);
        if (!room || room.hostId !== client.id) return;
        if (typeof msg.courseId === 'string' && COURSES.some((c) => c.id === msg.courseId)) {
          room.courseId = msg.courseId;
        }
        if (typeof msg.fillWithBots === 'boolean') {
          room.fillWithBots = msg.fillWithBots;
        }
        broadcastRoomState(room);
      } else if (type === 'room:start') {
        if (!client.roomCode) return;
        const room = rooms.get(client.roomCode);
        if (!room || room.hostId !== client.id) return;
        if (room.status === 'racing' && room.world && room.world.phase === 'countdown') return;
        startRoomRace(room);
      } else if (type === 'room:back_to_lobby') {
        if (!client.roomCode) return;
        const room = rooms.get(client.roomCode);
        if (!room || room.hostId !== client.id) return;
        room.status = 'lobby';
        room.world = null;
        broadcastRoomState(room);
      } else if (type === 'input:state') {
        client.input = {
          left: Boolean(msg.left),
          right: Boolean(msg.right),
          up: Boolean(msg.up),
          down: Boolean(msg.down),
          jump: Boolean(msg.jump),
          dive: Boolean(msg.dive),
          shoot: Boolean(msg.shoot),
        };
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(client);
      clients.delete(clientId);
    });
  });

  // Authoritative 60Hz simulation loop for active online multiplayer rooms
  const FIXED_DT = 1 / 60;
  let cleanupCounter = 0;
  setInterval(() => {
    cleanupCounter += 1;
    // Periodically remove abandoned rooms older than 15 min
    if (cleanupCounter % 3600 === 0) {
      const now = Date.now();
      for (const [code, room] of rooms.entries()) {
        if (room.clients.size === 0 || (room.status === 'lobby' && now - room.createdAt > 15 * 60 * 1000)) {
          rooms.delete(code);
        }
      }
    }

    // Keep idle WebSocket connections alive behind Cloud Run / reverse proxies (every 25s)
    if (cleanupCounter % 1500 === 0) {
      for (const c of clients.values()) {
        if (c.ws.readyState === WebSocket.OPEN) {
          try {
            c.ws.ping();
          } catch {
            // Ignore closed socket
          }
        }
      }
    }

    if (rooms.size === 0) return;

    for (const room of rooms.values()) {
      if (room.status !== 'racing' || !room.world) continue;

      const humanInputs: Record<string, PlayerInput> = {};
      for (const c of room.clients.values()) {
        humanInputs[c.id] = c.input;
      }

      stepRaceWorld(room.world, humanInputs, FIXED_DT);
      if (room.world.events.length > 0) {
        room.pendingEvents.push(...room.world.events);
      }

      room.tickCounter += 1;
      // Broadcast snapshots at 30Hz (every 2 ticks) or immediately on race finish
      if (room.tickCounter % 2 === 0 || room.world.phase === 'finished') {
        const snap = buildWorldSnapshot(room.world);
        snap.events = room.pendingEvents;
        room.pendingEvents = [];

        const payload = JSON.stringify({ type: 'race:snapshot', snapshot: snap });
        for (const c of room.clients.values()) {
          if (c.ws.readyState === WebSocket.OPEN) {
            c.ws.send(payload);
          }
        }
      }
    }
  }, 1000 / 60);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Wobble Dash server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
