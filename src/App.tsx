import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud, type HudSnapshot } from './components/GameHud.tsx';
import { LobbyModal } from './components/LobbyModal.tsx';
import { TitleOverlay } from './components/TitleOverlay.tsx';
import { COURSES, getCourseById } from './game/courses.ts';
import {
  applySnapshotToWorld,
  createRaceWorld,
  respawnRacerAtCheckpoint,
  stepClientInterpolation,
  stepRaceWorld,
  type RacerSetupSpec,
} from './game/engine.ts';
import { computeRacerProgress } from './game/geometry.ts';
import { UI } from './game/i18n.ts';
import { MultiplayerClient } from './game/network.ts';
import { RaceRenderer } from './game/renderer.ts';
import { soundEngine } from './game/sound.ts';
import {
  RACER_PRESETS,
  type GameMode,
  type GameScreen,
  type PlayerInput,
  type RaceWorld,
  type RoomStatePayload,
} from './game/types.ts';

const BEST_TIMES_KEY = 'wobble_dash_best_v1';
const NICKNAME_KEY = 'wobble_dash_nick_v1';

function loadBestTimes(): Record<string, number> {
  try {
    const raw = localStorage.getItem(BEST_TIMES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function loadDefaultNickname(): string {
  try {
    const saved = localStorage.getItem(NICKNAME_KEY);
    if (saved && saved.trim().length > 0) return saved.trim().slice(0, 14);
  } catch {
    // Ignore storage errors
  }
  const num = Math.floor(10 + Math.random() * 89);
  return `Runner${num}`;
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    navigator.maxTouchPoints > 0 ||
    'ontouchstart' in window
  );
}

function saveBestTime(courseId: string, time: number, current: Record<string, number>) {
  if (current[courseId] !== undefined && current[courseId] <= time) return current;
  const next = { ...current, [courseId]: Math.round(time * 10) / 10 };
  try {
    localStorage.setItem(BEST_TIMES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

function createDemoWorld(courseId: string): RaceWorld {
  const specs: RacerSetupSpec[] = RACER_PRESETS.map((p, idx) => ({
    id: `demo_${idx}`,
    slot: idx,
    name: p.nameEn,
    isBot: true,
  }));
  const w = createRaceWorld(courseId, specs);
  w.phase = 'racing';
  w.countdown = 0;
  return w;
}

function emptyInput(): PlayerInput {
  return { left: false, right: false, up: false, down: false, jump: false, dive: false };
}

export default function App() {
  const [screen, setScreen] = useState<GameScreen>('TITLE');
  const [mode, setMode] = useState<GameMode>('single');
  const [courseId, setCourseId] = useState<string>(COURSES[0].id);
  const [muted, setMuted] = useState(false);
  const [showTouchControls, setShowTouchControls] = useState<boolean>(detectTouchDevice);
  const [bestTimes, setBestTimes] = useState<Record<string, number>>(loadBestTimes);

  // Multiplayer UI state (zero-login instant code flow)
  const [netConnected, setNetConnected] = useState(false);
  const [netPlayerId, setNetPlayerId] = useState<string | null>(null);
  const [playerName, setPlayerName] = useState<string>(loadDefaultNickname);
  const [room, setRoom] = useState<RoomStatePayload | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot>({
    courseName: COURSES[0].nameEn,
    phase: 'countdown',
    countdownInt: 3,
    raceTime: 0,
    racers: [],
    primaryRank: 1,
  });

  // Mutable simulation refs isolated from React render cycle
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<RaceWorld>(createDemoWorld(COURSES[0].id));
  const rendererRef = useRef<RaceRenderer>(new RaceRenderer());
  const netRef = useRef<MultiplayerClient | null>(null);

  const screenRef = useRef<GameScreen>('TITLE');
  const modeRef = useRef<GameMode>('single');
  const courseIdRef = useRef<string>(COURSES[0].id);
  const playerNameRef = useRef<string>(playerName);
  const localIdsRef = useRef<string[]>([]);
  const localIdSetRef = useRef<Set<string>>(new Set());
  const keysHeldRef = useRef<Set<string>>(new Set());
  const touchInputRef = useRef<PlayerInput>(emptyInput());
  const pendingRoomCodeRef = useRef<string | null>(null);
  const lastRespawnAtRef = useRef<number>(0);

  const setLocalIds = useCallback((ids: string[]) => {
    localIdsRef.current = ids;
    localIdSetRef.current = new Set(ids);
  }, []);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    playerNameRef.current = playerName;
    try {
      localStorage.setItem(NICKNAME_KEY, playerName);
    } catch {
      // Ignore storage errors
    }
  }, [playerName]);

  useEffect(() => {
    courseIdRef.current = courseId;
    if (screenRef.current === 'TITLE') {
      const demo = createDemoWorld(courseId);
      worldRef.current = demo;
      rendererRef.current.resetCamera(getCourseById(courseId));
    }
  }, [courseId]);

  // Automatically enable on-screen controls upon first real touch interaction (e.g. hybrid laptops / tablets)
  useEffect(() => {
    const onFirstTouch = () => {
      setShowTouchControls(true);
    };
    window.addEventListener('touchstart', onFirstTouch, { passive: true, once: true });
    return () => {
      window.removeEventListener('touchstart', onFirstTouch);
    };
  }, []);

  const syncHudFromWorld = useCallback(() => {
    const world = worldRef.current;
    const course = getCourseById(world.courseId);
    const localSet = localIdSetRef.current;

    const ordered = [...world.racers].sort((a, b) => {
      if (a.finishRank !== null && b.finishRank !== null) return a.finishRank - b.finishRank;
      if (a.finishRank !== null) return -1;
      if (b.finishRank !== null) return 1;
      return b.x - a.x;
    });

    const rankById = new Map<string, number>();
    ordered.forEach((r, idx) => rankById.set(r.id, idx + 1));

    const summaries = world.racers.map((r) => ({
      id: r.id,
      slot: r.slot,
      name: r.name,
      color: r.color,
      accessory: r.accessory,
      progress: computeRacerProgress(r.x, course),
      rank: rankById.get(r.id) ?? 1,
      finished: r.finished,
      finishTime: r.finishTime,
      bonks: r.bonks,
      isLocal: localSet.has(r.id),
      isBot: r.isBot,
    }));

    const primaryId = localIdsRef.current[0];
    const primaryRank = (primaryId && rankById.get(primaryId)) || 1;
    const raceTime = world.phase === 'countdown' ? 0 : Math.max(0, world.time - 3.1);

    setHud({
      courseName: course.nameEn,
      phase: world.phase,
      countdownInt: Math.ceil(world.countdown),
      raceTime,
      racers: summaries,
      primaryRank,
    });
  }, []);

  const startOfflineRace = useCallback(
    (targetMode: GameMode, targetCourseId: string) => {
      soundEngine.unlock();
      setMode(targetMode);
      modeRef.current = targetMode;

      const specs: RacerSetupSpec[] = [];
      if (targetMode === 'local2p') {
        specs.push(
          { id: 'p1', slot: 0, name: UI.p1Label, isBot: false },
          { id: 'p2', slot: 1, name: UI.p2Label, isBot: false },
          { id: 'bot_2', slot: 2, name: RACER_PRESETS[2].nameEn, isBot: true },
          { id: 'bot_3', slot: 3, name: RACER_PRESETS[3].nameEn, isBot: true }
        );
        setLocalIds(['p1', 'p2']);
      } else {
        specs.push(
          { id: 'p1', slot: 0, name: UI.youLabel, isBot: false },
          { id: 'bot_1', slot: 1, name: RACER_PRESETS[1].nameEn, isBot: true },
          { id: 'bot_2', slot: 2, name: RACER_PRESETS[2].nameEn, isBot: true },
          { id: 'bot_3', slot: 3, name: RACER_PRESETS[3].nameEn, isBot: true }
        );
        setLocalIds(['p1']);
      }

      const w = createRaceWorld(targetCourseId, specs);
      worldRef.current = w;
      rendererRef.current.resetCamera(getCourseById(targetCourseId));
      setScreen('PLAYING');
      screenRef.current = 'PLAYING';
      syncHudFromWorld();
    },
    [setLocalIds, syncHudFromWorld]
  );

  // Initialize WebSocket client & auto-join ?room=XXXX invite links
  useEffect(() => {
    const client = new MultiplayerClient({
      onConnectionChange: (conn) => {
        setNetConnected(conn);
        if (conn && pendingRoomCodeRef.current) {
          const code = pendingRoomCodeRef.current;
          pendingRoomCodeRef.current = null;
          client.joinRoom(code, playerNameRef.current || 'Runner');
        }
      },
      onWelcome: (pid) => {
        setNetPlayerId(pid);
      },
      onRoomState: (rm) => {
        setRoom(rm);
        setRoomError(null);
        setCourseId(rm.courseId);
        if (rm.status === 'lobby' && (screenRef.current === 'FINISH' || screenRef.current === 'PLAYING')) {
          setScreen('LOBBY');
          screenRef.current = 'LOBBY';
        }
      },
      onRoomError: (msg) => {
        setRoomError(msg);
      },
      onRaceStart: (cId, pid, snap) => {
        soundEngine.unlock();
        setMode('online');
        modeRef.current = 'online';
        setCourseId(cId);
        courseIdRef.current = cId;
        setLocalIds([pid]);

        const initSpecs: RacerSetupSpec[] = snap.racers.map((sr) => ({
          id: sr.id,
          slot: sr.slot,
          name: sr.name,
          isBot: sr.isBot,
        }));
        const w = createRaceWorld(cId, initSpecs);
        applySnapshotToWorld(w, snap);
        worldRef.current = w;
        rendererRef.current.resetCamera(getCourseById(cId));
        setScreen('PLAYING');
        screenRef.current = 'PLAYING';
        syncHudFromWorld();
      },
      onSnapshot: (snap) => {
        if (modeRef.current !== 'online') return;
        const w = worldRef.current;
        applySnapshotToWorld(w, snap);

        if (snap.events.length > 0) {
          const focusSet = localIdSetRef.current;
          rendererRef.current.ingestEvents(snap.events, focusSet);
          for (const evt of snap.events) {
            soundEngine.playEvent(evt, !evt.racerId || focusSet.has(evt.racerId));
          }
        }

        if (snap.phase === 'finished' && screenRef.current === 'PLAYING') {
          const myRacer = w.racers.find((r) => localIdSetRef.current.has(r.id));
          if (myRacer && myRacer.finishTime !== null) {
            setBestTimes((prev) => saveBestTime(w.courseId, myRacer.finishTime!, prev));
          }
          setScreen('FINISH');
          screenRef.current = 'FINISH';
          syncHudFromWorld();
        }
      },
    });

    netRef.current = client;

    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('room');
    if (inviteCode && /^[A-Za-z0-9]{4}$/.test(inviteCode.trim())) {
      pendingRoomCodeRef.current = inviteCode.trim().toUpperCase();
      setMode('online');
      modeRef.current = 'online';
      setScreen('LOBBY');
      screenRef.current = 'LOBBY';
      client.connect();
    }

    return () => {
      client.disconnect();
    };
  }, [setLocalIds, syncHudFromWorld]);

  const readHumanInputs = useCallback((): Record<string, PlayerInput> => {
    const keys = keysHeldRef.current;
    const touch = touchInputRef.current;
    const held = (code: string) => keys.has(code);

    if (modeRef.current === 'local2p') {
      const p1Up = held('KeyW');
      const p2Up = held('ArrowUp');
      return {
        p1: {
          left: held('KeyA'),
          right: held('KeyD'),
          up: p1Up,
          down: held('KeyS'),
          jump: p1Up || held('Space'),
          dive: held('ShiftLeft') || held('KeyE') || held('KeyF'),
        },
        p2: {
          left: held('ArrowLeft'),
          right: held('ArrowRight'),
          up: p2Up,
          down: held('ArrowDown'),
          jump: p2Up || held('Numpad0'),
          dive: held('ShiftRight') || held('Enter') || held('Slash'),
        },
      };
    }

    const up = held('KeyW') || held('ArrowUp') || touch.up;
    const primary: PlayerInput = {
      left: held('KeyA') || held('ArrowLeft') || touch.left,
      right: held('KeyD') || held('ArrowRight') || touch.right,
      up,
      down: held('KeyS') || held('ArrowDown') || touch.down,
      jump: held('Space') || up || touch.jump,
      dive: held('ShiftLeft') || held('ShiftRight') || held('KeyE') || held('KeyK') || touch.dive,
    };

    const pid = localIdsRef.current[0] ?? 'p1';
    return { [pid]: primary };
  }, []);

  useEffect(() => {
    const preventKeys = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (preventKeys.has(e.code)) {
        e.preventDefault();
      }

      if (e.code === 'Escape') {
        if (screenRef.current === 'PLAYING') {
          setScreen('PAUSED');
          screenRef.current = 'PAUSED';
        } else if (screenRef.current === 'PAUSED') {
          setScreen('PLAYING');
          screenRef.current = 'PLAYING';
        }
        return;
      }

      if (
        e.code === 'KeyR' &&
        screenRef.current === 'PLAYING' &&
        modeRef.current !== 'online' &&
        worldRef.current.phase === 'racing'
      ) {
        const now = performance.now();
        if (now - lastRespawnAtRef.current > 1500) {
          lastRespawnAtRef.current = now;
          const p1 = worldRef.current.racers.find((r) => r.id === localIdsRef.current[0]);
          if (p1) respawnRacerAtCheckpoint(p1);
        }
        return;
      }

      if (screenRef.current === 'TITLE' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startOfflineRace('single', courseIdRef.current);
        return;
      }

      keysHeldRef.current.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysHeldRef.current.clear();
      touchInputRef.current = emptyInput();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [startOfflineRace]);

  // Isolated 60fps simulation & render loop with responsive viewport sizing
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    let accumulator = 0;
    let hudSyncAccum = 0;
    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    const FIXED_DT = 1 / 60;
    const emptySet = new Set<string>();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewW = window.visualViewport?.width ?? window.innerWidth;
      viewH = window.visualViewport?.height ?? window.innerHeight;
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);
    window.visualViewport?.addEventListener('resize', resize);

    const frame = (now: number) => {
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      const renderer = rendererRef.current;
      const world = worldRef.current;
      const curScreen = screenRef.current;
      const curMode = modeRef.current;

      if (renderer.hitstopTimer > 0) {
        renderer.hitstopTimer = Math.max(0, renderer.hitstopTimer - dt);
      } else if (curScreen === 'TITLE' || curScreen === 'LOBBY') {
        accumulator += dt;
        while (accumulator >= FIXED_DT) {
          stepRaceWorld(world, {}, FIXED_DT);
          if (world.events.length > 0) {
            renderer.ingestEvents(world.events, emptySet);
          }
          accumulator -= FIXED_DT;
        }
        if (world.phase === 'finished' || world.time > 34) {
          worldRef.current = createDemoWorld(courseIdRef.current);
          renderer.resetCamera(getCourseById(courseIdRef.current));
        }
      } else if (curScreen === 'PLAYING') {
        const inputs = readHumanInputs();

        if (curMode === 'online') {
          const pid = localIdsRef.current[0];
          if (pid && inputs[pid]) {
            netRef.current?.sendInput(inputs[pid]);
          }
          stepClientInterpolation(world, dt);
        } else {
          accumulator += dt;
          while (accumulator >= FIXED_DT) {
            stepRaceWorld(world, inputs, FIXED_DT);
            if (world.events.length > 0) {
              const focusSet = localIdSetRef.current;
              renderer.ingestEvents(world.events, focusSet);
              for (const evt of world.events) {
                soundEngine.playEvent(evt, !evt.racerId || focusSet.has(evt.racerId));
              }
            }
            accumulator -= FIXED_DT;
          }

          if (world.phase === 'finished') {
            const p1 = world.racers.find((r) => localIdSetRef.current.has(r.id));
            if (p1 && p1.finishTime !== null) {
              setBestTimes((prev) => saveBestTime(world.courseId, p1.finishTime!, prev));
            }
            setScreen('FINISH');
            screenRef.current = 'FINISH';
            syncHudFromWorld();
          }
        }
      }

      renderer.updateEffects(dt);
      renderer.updateCamera(
        worldRef.current,
        localIdsRef.current,
        viewW,
        viewH,
        dt,
        curScreen === 'TITLE' || curScreen === 'LOBBY'
      );

      renderer.render(
        ctx,
        viewW,
        viewH,
        worldRef.current,
        localIdSetRef.current
      );

      if (curScreen === 'PLAYING') {
        hudSyncAccum += dt;
        if (hudSyncAccum >= 0.065) {
          hudSyncAccum = 0;
          syncHudFromWorld();
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
      window.visualViewport?.removeEventListener('resize', resize);
    };
  }, [readHumanInputs, syncHudFromWorld]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleOpenMultiplayer = () => {
    soundEngine.unlock();
    setMode('online');
    modeRef.current = 'online';
    setRoomError(null);
    netRef.current?.connect();
    setScreen('LOBBY');
    screenRef.current = 'LOBBY';
  };

  const handleCreateRoom = () => {
    setRoomError(null);
    netRef.current?.createRoom(playerName.trim() || 'Runner', courseId);
  };

  const handleJoinRoom = (code: string) => {
    setRoomError(null);
    netRef.current?.joinRoom(code, playerName.trim() || 'Runner');
  };

  const handleLeaveRoom = () => {
    netRef.current?.leaveRoom();
    setRoom(null);
    setRoomError(null);
    if (window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const handleBackToMenu = () => {
    if (mode === 'online' && room) {
      netRef.current?.leaveRoom();
      setRoom(null);
    }
    setLocalIds([]);
    worldRef.current = createDemoWorld(courseId);
    rendererRef.current.resetCamera(getCourseById(courseId));
    setScreen('TITLE');
    screenRef.current = 'TITLE';
  };

  const handleBackToRoom = () => {
    if (mode === 'online' && room) {
      netRef.current?.backToLobby();
    }
  };

  const handleRestartRace = () => {
    if (mode === 'online') {
      netRef.current?.startRace();
    } else {
      startOfflineRace(mode, courseId);
    }
  };

  const handleTouchInputChange = (key: keyof PlayerInput, active: boolean) => {
    touchInputRef.current[key] = active;
  };

  const isHostOrOffline =
    mode !== 'online' ||
    Boolean(room && netPlayerId && room.players.some((p) => p.id === netPlayerId && p.isHost));

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-sky-500">
      <canvas ref={canvasRef} className="block w-full h-full" />

      {screen === 'TITLE' && (
        <TitleOverlay
          muted={muted}
          onToggleMute={handleToggleMute}
          courseId={courseId}
          onSelectCourse={setCourseId}
          onPlaySolo={() => startOfflineRace('single', courseId)}
          onOpenMultiplayer={handleOpenMultiplayer}
          onPlayLocal2P={() => startOfflineRace('local2p', courseId)}
          bestTimes={bestTimes}
        />
      )}

      {screen === 'LOBBY' && (
        <LobbyModal
          connected={netConnected}
          playerId={netPlayerId}
          playerName={playerName}
          onChangePlayerName={setPlayerName}
          room={room}
          roomError={roomError}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onUpdateConfig={(cId, bots) => netRef.current?.updateRoomConfig(cId, bots)}
          onStartRace={() => netRef.current?.startRace()}
          onBack={() => {
            setScreen('TITLE');
            screenRef.current = 'TITLE';
          }}
        />
      )}

      {(screen === 'PLAYING' || screen === 'PAUSED' || screen === 'FINISH') && (
        <GameHud
          screen={screen}
          mode={mode}
          hud={hud}
          muted={muted}
          showTouchControls={showTouchControls}
          isHostOrOffline={isHostOrOffline}
          onToggleMute={handleToggleMute}
          onToggleTouchControls={() => setShowTouchControls((v) => !v)}
          onPause={() => {
            setScreen('PAUSED');
            screenRef.current = 'PAUSED';
          }}
          onResume={() => {
            setScreen('PLAYING');
            screenRef.current = 'PLAYING';
          }}
          onRestart={handleRestartRace}
          onBackToMenu={handleBackToMenu}
          onBackToRoom={handleBackToRoom}
          onTouchInputChange={handleTouchInputChange}
        />
      )}
    </div>
  );
}
