export type Language = 'bn' | 'en';

export type GameMode = 'single' | 'local2p' | 'online';

export type GameScreen = 'TITLE' | 'LOBBY' | 'PLAYING' | 'PAUSED' | 'FINISH';

export type AccessoryType = 'headband' | 'propeller' | 'mohawk' | 'crown';

export type PlatformKind = 'solid' | 'stair' | 'crumble' | 'boost' | 'moving' | 'start' | 'finish';

export interface PlatformDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: PlatformKind;
  // Optional moving platform config
  moveAxis?: 'x' | 'y';
  moveRange?: number;
  moveSpeed?: number;
  movePhase?: number;
  // Optional speed boost direction
  boostDir?: 1 | -1;
}

export interface LadderDef {
  id: string;
  x: number;
  y: number; // top Y
  w: number;
  h: number;
}

export interface TrampolineDef {
  id: string;
  x: number;
  y: number;
  w: number;
  power: number; // upward velocity e.g. 880
}

export interface PendulumDef {
  id: string;
  pivotX: number;
  pivotY: number;
  length: number;
  radius: number;
  maxAngle: number; // radians
  speed: number;
  phase: number;
}

export interface SweeperDef {
  id: string;
  cx: number;
  cy: number;
  armLength: number;
  speed: number; // radians/sec
  phase: number;
  doubleBar?: boolean;
}

export interface PuncherDef {
  id: string;
  x: number;
  y: number;
  dir: 1 | -1; // punches right or left
  reach: number;
  period: number;
  phase: number;
}

export interface BarrelSpawnerDef {
  id: string;
  x: number;
  y: number;
  dir: 1 | -1;
  interval: number;
  phase: number;
  speed: number;
}

export interface CheckpointDef {
  id: string;
  x: number;
  y: number; // ground surface Y
}

export interface CourseDef {
  id: string;
  nameEn: string;
  nameBn: string;
  descEn: string;
  descBn: string;
  difficulty: 1 | 2 | 3;
  theme: 'skyline' | 'factory' | 'summit';
  spawnX: number;
  spawnY: number;
  finishX: number;
  finishY: number;
  fallLimitY: number;
  platforms: PlatformDef[];
  ladders: LadderDef[];
  trampolines: TrampolineDef[];
  pendulums: PendulumDef[];
  sweepers: SweeperDef[];
  punchers: PuncherDef[];
  barrelSpawners: BarrelSpawnerDef[];
  checkpoints: CheckpointDef[];
}

export interface PlayerInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  dive: boolean;
}

export interface RagdollNode {
  x: number;
  y: number;
  ox: number;
  oy: number;
}

export interface CrumbleRuntime {
  id: string;
  state: 'intact' | 'shaking' | 'gone';
  timer: number;
}

export interface MovingRuntime {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface BarrelRuntime {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  age: number;
}

export interface TrampolineRuntime {
  id: string;
  compress: number; // 0..1 visual spring compression
}

export interface RacerState {
  id: string;
  slot: number; // 0..3
  name: string;
  color: string;
  accent: string;
  accessory: AccessoryType;
  isBot: boolean;
  // Core body physics
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  onLadder: boolean;
  ladderId: string | null;
  ladderCooldown: number;
  coyoteTimer: number;
  jumpBufferTimer: number;
  jumpsLeft: number;
  prevJumpHeld: boolean;
  prevDiveHeld: boolean;
  // Action states
  diveTimer: number;
  diveCooldown: number;
  invulnTimer: number;
  squashX: number;
  squashY: number;
  runCycle: number;
  climbCycle: number;
  // Ragdoll state
  ragdoll: boolean;
  ragdollTimer: number;
  ragdollNodes: RagdollNode[];
  // Race progress
  checkpointIndex: number;
  respawnX: number;
  respawnY: number;
  finished: boolean;
  finishTime: number | null;
  finishRank: number | null;
  bonks: number;
  // AI internal helpers
  aiJumpCooldown: number;
  aiStuckTimer: number;
  aiLastX: number;
  aiSkill: number;
}

export type GameEventKind =
  | 'jump'
  | 'boing'
  | 'bonk'
  | 'tackle'
  | 'checkpoint'
  | 'finish'
  | 'splash'
  | 'boost'
  | 'countdown'
  | 'go';

export interface GameEvent {
  kind: GameEventKind;
  x: number;
  y: number;
  color?: string;
  intensity?: number;
  racerId?: string;
  text?: string;
}

export interface RaceWorld {
  courseId: string;
  time: number;
  phase: 'countdown' | 'racing' | 'finished';
  countdown: number;
  lastCountdownInt: number;
  racers: RacerState[];
  movingPlatforms: Record<string, MovingRuntime>;
  crumbles: Record<string, CrumbleRuntime>;
  trampolines: Record<string, TrampolineRuntime>;
  barrels: BarrelRuntime[];
  nextBarrelId: number;
  finishOrder: string[];
  finishClockAfterWinner: number;
  events: GameEvent[];
}

export interface LobbyPlayerInfo {
  id: string;
  slot: number;
  name: string;
  color: string;
  accent: string;
  accessory: AccessoryType;
  isHost: boolean;
  ready: boolean;
}

export interface RoomStatePayload {
  code: string;
  courseId: string;
  fillWithBots: boolean;
  status: 'lobby' | 'racing';
  players: LobbyPlayerInfo[];
}

// Compact network snapshot for 30Hz online broadcasting
export interface NetRacerSnap {
  id: string;
  slot: number;
  name: string;
  color: string;
  accent: string;
  accessory: AccessoryType;
  isBot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  onLadder: boolean;
  diveTimer: number;
  invulnTimer: number;
  runCycle: number;
  climbCycle: number;
  squashX: number;
  squashY: number;
  ragdoll: boolean;
  ragdollTimer: number;
  ragdollNodes: number[]; // flattened [x0,y0,x1,y1,...] rounded to 1 decimal
  checkpointIndex: number;
  finished: boolean;
  finishTime: number | null;
  finishRank: number | null;
  bonks: number;
}

export interface WorldSnapshot {
  courseId: string;
  time: number;
  phase: 'countdown' | 'racing' | 'finished';
  countdown: number;
  racers: NetRacerSnap[];
  crumbles: Array<{ id: string; state: 'intact' | 'shaking' | 'gone'; timer: number }>;
  trampolines: Array<{ id: string; compress: number }>;
  barrels: Array<{ id: number; x: number; y: number; radius: number; angle: number }>;
  finishOrder: string[];
  events: GameEvent[];
}

export const RACER_PRESETS: Array<{
  nameEn: string;
  nameBn: string;
  color: string;
  accent: string;
  accessory: AccessoryType;
}> = [
  { nameEn: 'Red Ninja', nameBn: 'লাল নিনজা', color: '#EF4444', accent: '#FCA5A5', accessory: 'headband' },
  { nameEn: 'Blue Turbo', nameBn: 'নীল টার্বো', color: '#2563EB', accent: '#93C5FD', accessory: 'propeller' },
  { nameEn: 'Green Spike', nameBn: 'সবুজ স্পাইক', color: '#10B981', accent: '#6EE7B7', accessory: 'mohawk' },
  { nameEn: 'Gold Champ', nameBn: 'সোনালী চ্যাম্প', color: '#F59E0B', accent: '#FDE68A', accessory: 'crown' },
];
