export type GameMode = 'single' | 'online';

export type GameScreen = 'TITLE' | 'LOBBY' | 'PLAYING' | 'PAUSED' | 'FINISH';

export type AccessoryType =
  | 'headband'
  | 'propeller'
  | 'mohawk'
  | 'crown'
  | 'tophat'
  | 'horns'
  | 'halo'
  | 'sunglasses';

export const MAX_PLAYERS = 8;

export type PlatformKind = 'solid' | 'stair' | 'crumble' | 'boost' | 'moving' | 'start' | 'finish';

export interface PlatformDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: PlatformKind;
  moveAxis?: 'x' | 'y';
  moveRange?: number;
  moveSpeed?: number;
  movePhase?: number;
  boostDir?: 1 | -1;
}

export interface LadderDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TrampolineDef {
  id: string;
  x: number;
  y: number;
  w: number;
  power: number;
}

export interface PendulumDef {
  id: string;
  pivotX: number;
  pivotY: number;
  length: number;
  radius: number;
  maxAngle: number;
  speed: number;
  phase: number;
}

export interface SweeperDef {
  id: string;
  cx: number;
  cy: number;
  armLength: number;
  speed: number;
  phase: number;
  doubleBar?: boolean;
}

export interface PuncherDef {
  id: string;
  x: number;
  y: number;
  dir: 1 | -1;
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
  y: number;
}

export interface CourseDef {
  id: string;
  nameEn: string;
  descEn: string;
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
  shoot: boolean;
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

export interface BulletRuntime {
  id: number;
  ownerId: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
}

export interface TrampolineRuntime {
  id: string;
  compress: number;
}

export interface RacerState {
  id: string;
  slot: number; // 0..7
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
  prevShootHeld: boolean;
  // Action states
  diveTimer: number;
  diveCooldown: number;
  invulnTimer: number;
  squashX: number;
  squashY: number;
  runCycle: number;
  climbCycle: number;
  // Unlockable Blaster Gun ability (3 rapid shots -> hits cause 2.4s ragdoll!)
  gunCharge: number; // 0..100
  gunAmmo: number; // 0..3
  gunCooldown: number; // delay between shots
  maxReachedX: number;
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
  | 'shoot'
  | 'gun_hit'
  | 'gun_unlock'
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
  bullets: BulletRuntime[];
  nextBulletId: number;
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

export interface NetRacerSnap {
  id: string;
  slot: number;
  name: string;
  color?: string;
  accent?: string;
  accessory?: AccessoryType;
  isBot?: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded?: boolean;
  onLadder?: boolean;
  diveTimer?: number;
  invulnTimer?: number;
  runCycle: number;
  climbCycle?: number;
  squashX?: number;
  squashY?: number;
  gunCharge: number;
  gunAmmo?: number;
  ragdoll?: boolean;
  ragdollTimer?: number;
  ragdollNodes?: number[];
  checkpointIndex?: number;
  finished?: boolean;
  finishTime?: number | null;
  finishRank?: number | null;
  bonks?: number;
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
  bullets: Array<{ id: number; color: string; x: number; y: number; vx: number; vy: number }>;
  finishOrder: string[];
  events: GameEvent[];
}

export const RACER_PRESETS: Array<{
  nameEn: string;
  color: string;
  accent: string;
  accessory: AccessoryType;
}> = [
  { nameEn: 'Red Ninja', color: '#EF4444', accent: '#FCA5A5', accessory: 'headband' },
  { nameEn: 'Blue Turbo', color: '#2563EB', accent: '#93C5FD', accessory: 'propeller' },
  { nameEn: 'Green Spike', color: '#10B981', accent: '#6EE7B7', accessory: 'mohawk' },
  { nameEn: 'Gold Champ', color: '#F59E0B', accent: '#FDE68A', accessory: 'crown' },
  { nameEn: 'Violet Gent', color: '#8B5CF6', accent: '#DDD6FE', accessory: 'tophat' },
  { nameEn: 'Coral Imp', color: '#F43F5E', accent: '#FDA4AF', accessory: 'horns' },
  { nameEn: 'Cyan Angel', color: '#06B6D4', accent: '#A5F3FC', accessory: 'halo' },
  { nameEn: 'Lime Shades', color: '#84CC16', accent: '#D9F99D', accessory: 'sunglasses' },
];
