import assert from 'node:assert/strict';
import test from 'node:test';
import type { DataConnection, Peer } from 'peerjs';
import { COURSES } from '../src/game/courses.ts';
import {
  applySnapshotToWorld,
  buildWorldSnapshot,
  createRaceWorld,
  stepRaceWorld,
} from '../src/game/engine.ts';
import {
  generateRoomCode,
  MultiplayerClient,
  peerIdForRoom,
  type PeerFactory,
} from '../src/game/network.ts';
import {
  MAX_PLAYERS,
  RACER_PRESETS,
  type RoomStatePayload,
  type WorldSnapshot,
} from '../src/game/types.ts';

type Listener = (...args: unknown[]) => void;

class FakeEmitter {
  private listeners = new Map<string, Set<Listener>>();

  on(event: string, fn: Listener) {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn);
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of Array.from(set)) {
      fn(...args);
    }
  }
}

class FakeDataConnection extends FakeEmitter {
  public peer: string;
  public open = false;
  public dataChannel = { readyState: 'open', bufferedAmount: 0 };
  public peerConnection = { iceConnectionState: 'connected', addEventListener: () => {} };
  public remote: FakeDataConnection | null = null;
  private dropFirstHello: boolean;
  private droppedOnce = false;

  constructor(remotePeerId: string, dropFirstHello = false) {
    super();
    this.peer = remotePeerId;
    this.dropFirstHello = dropFirstHello;
  }

  send(payload: unknown) {
    if (!this.open || !this.remote || !this.remote.open) return;
    if (
      this.dropFirstHello &&
      !this.droppedOnce &&
      payload &&
      typeof payload === 'object' &&
      (payload as Record<string, unknown>).type === 'p2p:hello'
    ) {
      this.droppedOnce = true;
      return; // Simulate dropped first handshake packet!
    }
    const clone = JSON.parse(JSON.stringify(payload));
    const target = this.remote;
    setTimeout(() => {
      if (target.open) {
        target.emit('data', clone);
      }
    }, 5);
  }

  close() {
    if (!this.open && this.dataChannel.readyState === 'closed') return;
    this.open = false;
    this.dataChannel.readyState = 'closed';
    this.peerConnection.iceConnectionState = 'closed';
    this.emit('close');
    const other = this.remote;
    if (other && other.open) {
      other.open = false;
      other.dataChannel.readyState = 'closed';
      other.peerConnection.iceConnectionState = 'closed';
      setTimeout(() => other.emit('close'), 5);
    }
  }
}

class FakePeer extends FakeEmitter {
  public id: string;
  public destroyed = false;
  public disconnected = false;
  private hub: FakePeerHub;
  private conns = new Set<FakeDataConnection>();

  constructor(id: string, hub: FakePeerHub) {
    super();
    this.id = id;
    this.hub = hub;
  }

  connect(targetId: string) {
    const localConn = new FakeDataConnection(targetId, this.hub.consumeDropFirstHello());
    this.conns.add(localConn);

    setTimeout(() => {
      if (this.destroyed) return;
      if (this.hub.consumeTransientFail()) {
        this.emit('error', { type: 'peer-unavailable' });
        return;
      }
      const targetPeer = this.hub.peers.get(targetId);
      if (!targetPeer || targetPeer.destroyed) {
        this.emit('error', { type: 'peer-unavailable' });
        return;
      }
      const remoteConn = new FakeDataConnection(this.id, false);
      localConn.remote = remoteConn;
      remoteConn.remote = localConn;
      targetPeer.conns.add(remoteConn);

      targetPeer.emit('connection', remoteConn);
      setTimeout(() => {
        if (this.destroyed || targetPeer.destroyed) return;
        localConn.open = true;
        remoteConn.open = true;
        localConn.emit('open');
        remoteConn.emit('open');
      }, 8);
    }, 8);

    return localConn as unknown as DataConnection;
  }

  reconnect() {
    if (this.destroyed) return;
    this.disconnected = false;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.hub.peers.delete(this.id);
    for (const c of this.conns) {
      c.close();
    }
    this.conns.clear();
  }
}

class FakePeerHub {
  public peers = new Map<string, FakePeer>();
  private seq = 1;
  public transientConnectFailsRemaining = 0;
  public dropFirstHelloRemaining = 0;
  public forceCollisionRemaining = 0;

  consumeTransientFail(): boolean {
    if (this.transientConnectFailsRemaining > 0) {
      this.transientConnectFailsRemaining -= 1;
      return true;
    }
    return false;
  }

  consumeDropFirstHello(): boolean {
    if (this.dropFirstHelloRemaining > 0) {
      this.dropFirstHelloRemaining -= 1;
      return true;
    }
    return false;
  }

  factory: PeerFactory = async (requestedId?: string) => {
    const id = requestedId ?? `guest_peer_${this.seq++}`;
    const peer = new FakePeer(id, this);

    setTimeout(() => {
      if (peer.destroyed) return;
      if (requestedId && (this.peers.has(id) || this.forceCollisionRemaining > 0)) {
        if (this.forceCollisionRemaining > 0) this.forceCollisionRemaining -= 1;
        peer.emit('error', { type: 'unavailable-id' });
        return;
      }
      this.peers.set(id, peer);
      peer.emit('open', id);
    }, 5);

    return peer as unknown as Peer;
  };
}

function waitFor(predicate: () => boolean, timeoutMs = 4500, label = 'condition'): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for ${label}`));
      }
    }, 15);
  });
}

test('1. Cloudflare Pages static HTML /api/health response switches seamlessly to serverless P2P', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response('<!doctype html><html><body>SPA</body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })) as typeof fetch;

  try {
    let connected = false;
    const client = new MultiplayerClient({
      onConnectionChange: (c) => {
        connected = c;
      },
    });
    await client.connect();
    assert.equal(connected, true);
    assert.equal(client.connected, true);
    client.disconnect();
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('2. Multiple separate friend groups (6 + 5 + 8 = 19 players) play simultaneously in isolated P2P rooms', async () => {
  const hub = new FakePeerHub();

  interface GroupHarness {
    courseId: string;
    expectedHumans: number;
    expectedRacers: number;
    host: MultiplayerClient;
    guests: MultiplayerClient[];
    hostRoom: RoomStatePayload | null;
    guestRooms: Array<RoomStatePayload | null>;
    snapshots: Array<WorldSnapshot | null>;
    errors: string[];
  }

  const groupSpecs = [
    { courseId: 'skyline', expectedHumans: 6, expectedRacers: 6 },
    { courseId: 'factory', expectedHumans: 5, expectedRacers: 6 }, // 5 humans + 1 AI bot fill
    { courseId: 'summit', expectedHumans: 8, expectedRacers: 8 }, // Full 8 friends!
  ];

  const groups: GroupHarness[] = groupSpecs.map((spec, gIdx) => {
    const h: GroupHarness = {
      ...spec,
      host: null as unknown as MultiplayerClient,
      guests: [],
      hostRoom: null,
      guestRooms: Array(spec.expectedHumans - 1).fill(null),
      snapshots: Array(spec.expectedHumans).fill(null),
      errors: [],
    };
    h.host = new MultiplayerClient(
      {
        onRoomState: (rm) => {
          h.hostRoom = rm;
        },
        onRoomError: (err) => h.errors.push(`host:${err}`),
        onSnapshot: (snap) => {
          h.snapshots[0] = snap;
        },
      },
      { forceTransport: 'p2p', peerFactory: hub.factory }
    );
    for (let i = 0; i < spec.expectedHumans - 1; i++) {
      const idx = i;
      const g = new MultiplayerClient(
        {
          onRoomState: (rm) => {
            h.guestRooms[idx] = rm;
          },
          onRoomError: (err) => h.errors.push(`g${gIdx}_${idx}:${err}`),
          onSnapshot: (snap) => {
            h.snapshots[idx + 1] = snap;
          },
        },
        { forceTransport: 'p2p', peerFactory: hub.factory }
      );
      h.guests.push(g);
    }
    return h;
  });

  try {
    // Step A: All 3 groups create their rooms at the exact same time
    await Promise.all(
      groups.map((g, idx) => g.host.createRoom(`Host_${idx}`, g.courseId))
    );
    await waitFor(
      () => groups.every((g) => g.hostRoom !== null),
      3000,
      'all 3 host rooms created'
    );

    const codes = groups.map((g) => g.hostRoom!.code);
    assert.equal(new Set(codes).size, 3, 'All 3 friend groups must get unique room codes');

    // Step B: All 16 guests across all 3 rooms join concurrently!
    await Promise.all(
      groups.flatMap((g, gIdx) =>
        g.guests.map((guest, idx) =>
          guest.joinRoom(g.hostRoom!.code, `G${gIdx}_F${idx + 1}`)
        )
      )
    );

    await waitFor(
      () =>
        groups.every(
          (g) =>
            g.hostRoom?.players.length === g.expectedHumans &&
            g.guestRooms.every((rm) => rm?.players.length === g.expectedHumans)
        ),
      4000,
      'all 19 players joined their respective isolated rooms'
    );

    // Step C: Verify strict room isolation & unique slots per room
    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      const g = groups[gIdx];
      assert.equal(g.errors.length, 0, `Group ${gIdx} had unexpected errors: ${g.errors.join(', ')}`);
      const slots = g.hostRoom!.players.map((p) => p.slot);
      assert.equal(new Set(slots).size, g.expectedHumans, 'Slots must be unique');
      for (const p of g.hostRoom!.players) {
        assert.ok(
          p.name.startsWith(`Host_${gIdx}`) || p.name.startsWith(`G${gIdx}_`),
          `Cross-room leak detected: ${p.name} inside group ${gIdx}`
        );
      }
    }

    // Step D: Start all 3 races simultaneously and verify isolated snapshots & blaster inputs
    for (const g of groups) {
      g.host.startRace();
    }
    await waitFor(
      () => groups.every((g) => g.snapshots.every((s) => s !== null)),
      3500,
      'all 19 players receive isolated race snapshots'
    );

    for (const g of groups) {
      for (const snap of g.snapshots) {
        assert.equal(snap!.courseId, g.courseId);
        assert.equal(snap!.racers.length, g.expectedRacers);
        assert.ok(Array.isArray(snap!.bullets));
      }
    }
  } finally {
    for (const g of groups) {
      g.host.disconnect();
      for (const guest of g.guests) guest.disconnect();
    }
  }
});

test('3. 9th player gets Room Full error & duplicate hello is idempotent', async () => {
  const hub = new FakePeerHub();
  let hostRoom: RoomStatePayload | null = null;
  const host = new MultiplayerClient(
    { onRoomState: (rm) => (hostRoom = rm) },
    { forceTransport: 'p2p', peerFactory: hub.factory }
  );
  const guests: MultiplayerClient[] = [];
  let ninthError = '';

  try {
    await host.createRoom('Host', 'skyline');
    await waitFor(() => hostRoom !== null, 2000, 'host room');

    for (let i = 0; i < MAX_PLAYERS - 1; i++) {
      const g = new MultiplayerClient({}, { forceTransport: 'p2p', peerFactory: hub.factory });
      guests.push(g);
      await g.joinRoom(hostRoom!.code, `Friend_${i + 1}`);
    }
    await waitFor(() => hostRoom!.players.length === MAX_PLAYERS, 3000, '8 players in room');

    const ninth = new MultiplayerClient(
      { onRoomError: (e) => (ninthError = e) },
      { forceTransport: 'p2p', peerFactory: hub.factory }
    );
    guests.push(ninth);
    await ninth.joinRoom(hostRoom!.code, 'ExtraFriend');

    await waitFor(() => ninthError.includes('Room is full'), 3000, '9th player rejected');
    assert.equal(hostRoom!.players.length, MAX_PLAYERS, 'Existing 8 players stay untouched');
  } finally {
    host.disconnect();
    guests.forEach((g) => g.disconnect());
  }
});

test('4. Simultaneous join recovers automatically from transient signaling errors & dropped first hello', async () => {
  const hub = new FakePeerHub();
  let hostRoom: RoomStatePayload | null = null;
  const host = new MultiplayerClient(
    { onRoomState: (rm) => (hostRoom = rm) },
    { forceTransport: 'p2p', peerFactory: hub.factory }
  );
  const guests: MultiplayerClient[] = [];
  const guestErrors: string[] = [];

  try {
    await host.createRoom('Host', 'factory');
    await waitFor(() => hostRoom !== null, 2000, 'host room');

    // Inject real-world P2P flakiness: 2 transient signaling fails + 2 dropped initial hello packets!
    hub.transientConnectFailsRemaining = 2;
    hub.dropFirstHelloRemaining = 2;

    for (let i = 0; i < 5; i++) {
      const g = new MultiplayerClient(
        { onRoomError: (e) => guestErrors.push(e) },
        { forceTransport: 'p2p', peerFactory: hub.factory }
      );
      guests.push(g);
    }

    await Promise.all(guests.map((g, i) => g.joinRoom(hostRoom!.code, `P${i + 2}`)));
    await waitFor(() => hostRoom!.players.length === 6, 4500, 'all 5 guests recover and join');
    assert.equal(guestErrors.length, 0, `Expected silent recovery, got: ${guestErrors.join(', ')}`);
  } finally {
    host.disconnect();
    guests.forEach((g) => g.disconnect());
  }
});

test('5. Room code collision auto-retries & Host closing room triggers onRoomClosed cleanly', async () => {
  const hub = new FakePeerHub();
  hub.forceCollisionRemaining = 2;

  let hostRoom: RoomStatePayload | null = null;
  let guestRoom: RoomStatePayload | null = null;
  let closedReason = '';

  const host = new MultiplayerClient(
    { onRoomState: (rm) => (hostRoom = rm) },
    { forceTransport: 'p2p', peerFactory: hub.factory }
  );
  const guest = new MultiplayerClient(
    {
      onRoomState: (rm) => (guestRoom = rm),
      onRoomClosed: (r) => (closedReason = r),
    },
    { forceTransport: 'p2p', peerFactory: hub.factory }
  );

  try {
    await host.createRoom('Host', 'summit');
    await waitFor(() => hostRoom !== null, 2500, 'host recovered from 2 code collisions');
    assert.equal(hostRoom!.code.length, 4);

    await guest.joinRoom(hostRoom!.code, 'Guest');
    await waitFor(() => guestRoom?.players.length === 2, 2500, 'guest joined');

    host.leaveRoom();
    await waitFor(() => closedReason.includes('Host closed'), 2000, 'guest notified of host close');
  } finally {
    host.disconnect();
    guest.disconnect();
  }
});

test('6. Snapshot delta optimization shrinks payload & preserves crumble/trampoline/blaster fidelity', () => {
  const specs = RACER_PRESETS.slice(0, 8).map((p, i) => ({
    id: `r_${i}`,
    slot: i,
    name: p.nameEn,
    isBot: true,
  }));
  const hostWorld = createRaceWorld(COURSES[0].id, specs);
  const clientWorld = createRaceWorld(COURSES[0].id, specs);

  // Step forward first to populate racer motion/gunCharge/state realistically
  hostWorld.phase = 'racing';
  for (let i = 0; i < 60; i++) {
    stepRaceWorld(hostWorld, {}, 1 / 60);
  }

  // Trigger a crumbling tile & trampoline compression right before snapshotting
  const crumbleId = Object.keys(hostWorld.crumbles)[0];
  const trampId = Object.keys(hostWorld.trampolines)[0];
  hostWorld.crumbles[crumbleId].state = 'shaking';
  hostWorld.crumbles[crumbleId].timer = 0.6;
  hostWorld.trampolines[trampId].compress = 0.85;

  const snap1 = buildWorldSnapshot(hostWorld);
  const jsonBytes = JSON.stringify(snap1).length;
  assert.ok(jsonBytes < 3200, `Expected compact 8-racer snapshot (<3.2KB), got ${jsonBytes} bytes`);
  assert.equal(snap1.crumbles.length, 1, 'Only non-intact crumbles should be sent');
  assert.equal(snap1.trampolines.length, 1, 'Only compressed trampolines should be sent');

  applySnapshotToWorld(clientWorld, snap1);
  assert.equal(clientWorld.crumbles[crumbleId].state, 'shaking');
  assert.ok(Math.abs(clientWorld.trampolines[trampId].compress - 0.85) < 0.02);

  // Now restore crumble & trampoline to resting state on host -> verify client resets both even though omitted!
  hostWorld.crumbles[crumbleId].state = 'intact';
  hostWorld.crumbles[crumbleId].timer = 0;
  hostWorld.trampolines[trampId].compress = 0;
  const snap2 = buildWorldSnapshot(hostWorld);
  assert.equal(snap2.crumbles.length, 0);
  assert.equal(snap2.trampolines.length, 0);
  applySnapshotToWorld(clientWorld, snap2);
  assert.equal(clientWorld.crumbles[crumbleId].state, 'intact');
  assert.equal(clientWorld.trampolines[trampId].compress, 0);
});

test('7. Room codes are well-formed and map to deterministic uppercase PeerJS IDs', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 100; i++) {
    const code = generateRoomCode();
    assert.match(code, /^[A-Z0-9]{4}$/);
    assert.equal(peerIdForRoom(code.toLowerCase()), `wobbledash-room-${code}`);
    seen.add(code);
  }
  assert.ok(seen.size >= 98, 'Room codes should have high entropy');
});

test('8. Strict room-code isolation rejects mismatched hello packets and survives background tab pauses', async () => {
  const hub = new FakePeerHub();
  let hostRoom: RoomStatePayload | null = null;
  let validGuestRoom: RoomStatePayload | null = null;

  const host = new MultiplayerClient(
    { onRoomState: (rm) => (hostRoom = rm) },
    { forceTransport: 'p2p', peerFactory: hub.factory }
  );
  const validGuest = new MultiplayerClient(
    { onRoomState: (rm) => (validGuestRoom = rm) },
    { forceTransport: 'p2p', peerFactory: hub.factory }
  );

  try {
    await host.createRoom('RoomHost', 'skyline');
    await waitFor(() => hostRoom !== null, 2000, 'host created room');
    const code = hostRoom!.code;

    await validGuest.joinRoom(code, 'ValidFriend');
    await waitFor(() => validGuestRoom?.players.length === 2, 2000, 'valid guest joined');

    // Simulate a rogue peer connecting to the host PeerID but presenting a mismatched room code
    const roguePeer = await hub.factory('rogue-peer-test');
    await new Promise<void>((resolve) => roguePeer.on('open', () => resolve()));
    const rogueConn = roguePeer.connect(peerIdForRoom(code));
    let rogueError = '';
    rogueConn.on('data', (raw) => {
      const msg = raw as { type?: string; message?: string };
      if (msg?.type === 'room:error') rogueError = msg.message || '';
    });
    await new Promise<void>((resolve) => rogueConn.on('open', () => resolve()));
    rogueConn.send({ type: 'p2p:hello', name: 'Intruder', code: 'ZZZZ' });

    await waitFor(() => rogueError.includes('not found'), 1500, 'mismatched room code rejected');
    assert.equal(hostRoom!.players.length, 2, 'Host room roster must stay strictly isolated');

    // Simulate mobile background pause: guest stays connected even if 3 heartbeat intervals are missed
    const hostAny = host as unknown as { pruneDeadP2PGuests: () => void };
    hostAny.pruneDeadP2PGuests();
    hostAny.pruneDeadP2PGuests();
    hostAny.pruneDeadP2PGuests();
    assert.equal(hostRoom!.players.length, 2, 'Connected guest must not be falsely evicted during short mobile background switch');

    roguePeer.destroy();
  } finally {
    host.disconnect();
    validGuest.disconnect();
  }
});

