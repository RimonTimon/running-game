import { computeAiInput } from './ai.ts';
import { getCourseById } from './courses.ts';
import {
  distToSegmentSq,
  getPendulumState,
  getPlatformRect,
  getPuncherState,
  getSweeperTips,
  RACER_HALF_H,
  RACER_HALF_W,
} from './geometry.ts';
import {
  RACER_PRESETS,
  type CourseDef,
  type GameEvent,
  type NetRacerSnap,
  type PlayerInput,
  type RacerState,
  type RaceWorld,
  type RagdollNode,
  type WorldSnapshot,
} from './types.ts';

const GRAVITY = 1420;
const MAX_RUN_SPEED = 345;
const GROUND_ACCEL = 2700;
const AIR_ACCEL = 1900;
const GROUND_FRICTION = 2200;
const AIR_DRAG = 160;
const JUMP_VEL = -640;
const DOUBLE_JUMP_VEL = -575;
const COYOTE_TIME = 0.15;
const JUMP_BUFFER_TIME = 0.16;
const LADDER_SPEED = 250;
const DIVE_SPEED = 475;
const DIVE_DURATION = 0.34;
const DIVE_COOLDOWN = 1.05;
const STAIR_STEP_HEIGHT = 24;
const GUN_AMMO_PER_UNLOCK = 3;
const GUN_SHOT_COOLDOWN = 0.24;
const BULLET_SPEED = 740;
const GUN_HIT_RAGDOLL_DURATION = 2.45;

// 8-node Verlet stickman ragdoll structure:
// 0: head, 1: neck, 2: torsoMid, 3: pelvis, 4: lHand, 5: rHand, 6: lFoot, 7: rFoot
const RAGDOLL_LINKS: Array<[number, number, number]> = [
  [0, 1, 10], // head -> neck
  [1, 2, 11], // neck -> torsoMid
  [2, 3, 11], // torsoMid -> pelvis
  [1, 4, 18], // neck -> lHand
  [1, 5, 18], // neck -> rHand
  [3, 6, 20], // pelvis -> lFoot
  [3, 7, 20], // pelvis -> rFoot
  // Structural braces so stickman keeps a funny gangly silhouette
  [0, 3, 29],
  [4, 5, 16],
  [6, 7, 12],
];

export interface RacerSetupSpec {
  id: string;
  slot: number;
  name: string;
  isBot: boolean;
}

export function createRaceWorld(courseId: string, specs: RacerSetupSpec[]): RaceWorld {
  const course = getCourseById(courseId);
  const movingPlatforms: RaceWorld['movingPlatforms'] = {};
  const crumbles: RaceWorld['crumbles'] = {};
  const trampolines: RaceWorld['trampolines'] = {};

  for (const p of course.platforms) {
    if (p.kind === 'moving') {
      movingPlatforms[p.id] = { id: p.id, x: p.x, y: p.y, vx: 0, vy: 0 };
    } else if (p.kind === 'crumble') {
      crumbles[p.id] = { id: p.id, state: 'intact', timer: 0 };
    }
  }
  for (const tr of course.trampolines) {
    trampolines[tr.id] = { id: tr.id, compress: 0 };
  }

  const skillTable = [0.68, 0.63, 0.58, 0.72, 0.65, 0.6, 0.7, 0.56];

  const racers: RacerState[] = specs.map((spec, idx) => {
    const preset = RACER_PRESETS[spec.slot % RACER_PRESETS.length];
    const startX = course.spawnX + idx * 24;
    const startY = course.spawnY;
    return {
      id: spec.id,
      slot: spec.slot,
      name: spec.name,
      color: preset.color,
      accent: preset.accent,
      accessory: preset.accessory,
      isBot: spec.isBot,
      x: startX,
      y: startY,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: false,
      onLadder: false,
      ladderId: null,
      ladderCooldown: 0,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      jumpsLeft: 2,
      prevJumpHeld: false,
      prevDiveHeld: false,
      prevShootHeld: false,
      diveTimer: 0,
      diveCooldown: 0,
      invulnTimer: 0,
      squashX: 1,
      squashY: 1,
      runCycle: idx * 1.1,
      climbCycle: 0,
      gunCharge: 25,
      gunAmmo: 0,
      gunCooldown: 0,
      maxReachedX: startX,
      ragdoll: false,
      ragdollTimer: 0,
      ragdollNodes: [],
      checkpointIndex: -1,
      respawnX: startX,
      respawnY: startY,
      finished: false,
      finishTime: null,
      finishRank: null,
      bonks: 0,
      aiJumpCooldown: 0,
      aiStuckTimer: 0,
      aiLastX: startX,
      aiSkill: skillTable[spec.slot % skillTable.length],
    };
  });

  return {
    courseId: course.id,
    time: 0,
    phase: 'countdown',
    countdown: 3.1,
    lastCountdownInt: 4,
    racers,
    movingPlatforms,
    crumbles,
    trampolines,
    barrels: [],
    nextBarrelId: 1,
    bullets: [],
    nextBulletId: 1,
    finishOrder: [],
    finishClockAfterWinner: 0,
    events: [],
  };
}

function createRagdollNodesFromRacer(
  r: RacerState,
  impulseX: number,
  impulseY: number
): RagdollNode[] {
  const dt = 1 / 60;
  const baseVx = (r.vx * 0.45 + impulseX) * dt;
  const baseVy = (r.vy * 0.45 + impulseY) * dt;
  // Give head & feet opposite spin impulses for hilarious cartwheeling!
  const spin = (impulseX >= 0 ? 1 : -1) * 3.8;

  const offsets: Array<[number, number, number, number]> = [
    [0, -21, spin, -spin * 0.4], // 0 head
    [0, -11, spin * 0.5, 0], // 1 neck
    [0, 0, 0, 0], // 2 torsoMid
    [0, 10, -spin * 0.4, 0], // 3 pelvis
    [-14, -4, spin * 1.2, -1.2], // 4 lHand
    [14, -4, -spin * 1.2, 1.2], // 5 rHand
    [-9, 23, -spin * 1.1, 0.8], // 6 lFoot
    [9, 23, -spin * 0.9, -0.8], // 7 rFoot
  ];

  return offsets.map(([ox, oy, svx, svy]) => {
    const nx = r.x + ox;
    const ny = r.y + oy;
    return {
      x: nx,
      y: ny,
      ox: nx - (baseVx + svx),
      oy: ny - (baseVy + svy),
    };
  });
}

export function triggerRagdoll(
  world: RaceWorld,
  racer: RacerState,
  impulseX: number,
  impulseY: number,
  duration: number,
  eventKind: 'bonk' | 'tackle' | 'gun_hit' = 'bonk',
  popText?: string
) {
  if (racer.finished || racer.invulnTimer > 0) return;

  racer.ragdoll = true;
  racer.ragdollTimer = Math.max(racer.ragdollTimer, duration);
  racer.onLadder = false;
  racer.ladderId = null;
  racer.diveTimer = 0;
  racer.grounded = false;
  racer.bonks += 1;

  if (racer.ragdollNodes.length === 8) {
    // Already ragdolled: add extra chaotic impulse!
    const dt = 1 / 60;
    for (let i = 0; i < racer.ragdollNodes.length; i++) {
      const n = racer.ragdollNodes[i];
      n.ox -= impulseX * dt * 0.7;
      n.oy -= impulseY * dt * 0.7;
    }
  } else {
    racer.ragdollNodes = createRagdollNodesFromRacer(racer, impulseX, impulseY);
  }

  const speedMag = Math.hypot(impulseX, impulseY);
  world.events.push({
    kind: eventKind,
    x: racer.x,
    y: racer.y - 10,
    color: racer.color,
    intensity: Math.min(1.5, speedMag / 500),
    racerId: racer.id,
    text: popText ?? (eventKind === 'tackle' ? 'SMACK!' : 'BONK!'),
  });
}

function pushEvent(world: RaceWorld, evt: GameEvent) {
  world.events.push(evt);
}

export function stepRaceWorld(
  world: RaceWorld,
  humanInputs: Record<string, PlayerInput>,
  dt: number
) {
  const course = getCourseById(world.courseId);
  world.events = [];

  // 1. Update global clock & countdown
  world.time += dt;

  if (world.phase === 'countdown') {
    world.countdown -= dt;
    const countInt = Math.ceil(world.countdown);
    if (countInt !== world.lastCountdownInt && countInt >= 1 && countInt <= 3) {
      world.lastCountdownInt = countInt;
      pushEvent(world, { kind: 'countdown', x: course.spawnX + 80, y: course.spawnY - 60, text: String(countInt) });
    }
    if (world.countdown <= 0) {
      world.phase = 'racing';
      world.countdown = 0;
      pushEvent(world, { kind: 'go', x: course.spawnX + 80, y: course.spawnY - 60, text: 'GO!' });
    }
  } else if (world.phase === 'racing' && world.finishOrder.length > 0) {
    world.finishClockAfterWinner += dt;
    const allHumansFinished = world.racers
      .filter((r) => !r.isBot)
      .every((r) => r.finished);
    const graceLimit = allHumansFinished ? 2.6 : 5.5;
    if (
      world.finishOrder.length >= world.racers.length ||
      world.finishClockAfterWinner >= graceLimit
    ) {
      world.phase = 'finished';
    }
  }

  // 2. Update moving platforms
  for (const p of course.platforms) {
    if (p.kind !== 'moving') continue;
    const rt = world.movingPlatforms[p.id];
    if (!rt) continue;
    const range = p.moveRange ?? 60;
    const speed = p.moveSpeed ?? 2;
    const phase = p.movePhase ?? 0;
    const prevX = rt.x;
    const prevY = rt.y;
    const offset = Math.sin(world.time * speed + phase) * range;
    if (p.moveAxis === 'x') {
      rt.x = p.x + offset;
      rt.y = p.y;
    } else {
      rt.x = p.x;
      rt.y = p.y + offset;
    }
    rt.vx = (rt.x - prevX) / dt;
    rt.vy = (rt.y - prevY) / dt;
  }

  // 3. Update crumbling tiles
  for (const p of course.platforms) {
    if (p.kind !== 'crumble') continue;
    const cr = world.crumbles[p.id];
    if (!cr) continue;
    if (cr.state === 'shaking') {
      cr.timer -= dt;
      if (cr.timer <= 0) {
        cr.state = 'gone';
        cr.timer = 2.8; // regenerates after 2.8s
      }
    } else if (cr.state === 'gone') {
      cr.timer -= dt;
      if (cr.timer <= 0) {
        cr.state = 'intact';
        cr.timer = 0;
      }
    }
  }

  // 4. Decay trampoline springs
  for (const tr of course.trampolines) {
    const rt = world.trampolines[tr.id];
    if (rt && rt.compress > 0) {
      rt.compress = Math.max(0, rt.compress - dt * 5.2);
    }
  }

  // 5. Spawn & step rolling barrels
  updateBarrels(world, course, dt);

  // 6. Step every racer
  const resolvedInputs: Record<string, PlayerInput> = {};
  for (const r of world.racers) {
    if (world.phase === 'countdown') {
      resolvedInputs[r.id] = { left: false, right: false, up: false, down: false, jump: false, dive: false, shoot: false };
    } else if (r.isBot || r.finished) {
      resolvedInputs[r.id] = computeAiInput(r, course, world, dt);
    } else {
      resolvedInputs[r.id] = humanInputs[r.id] ?? {
        left: false,
        right: false,
        up: false,
        down: false,
        jump: false,
        dive: false,
        shoot: false,
      };
    }
  }

  for (const r of world.racers) {
    stepRacer(r, resolvedInputs[r.id], course, world, dt);
  }

  // 6b. Step & resolve Blaster Gun bullets
  updateBullets(world, course, dt);

  // 7. Racer-vs-Racer collisions (shoving & dive tackles!)
  resolveRacerInteractions(world);

  // 8. Obstacles vs Racers (pendulums, sweepers, punchers, barrels)
  resolveObstacleHits(world, course);

  // 9. Checkpoints, finish line & water/void respawn
  resolveCheckpointsAndFinish(world, course);
}

function updateBarrels(world: RaceWorld, course: CourseDef, dt: number) {
  for (const sp of course.barrelSpawners) {
    const prevTick = Math.floor((world.time - dt + sp.phase) / sp.interval);
    const currTick = Math.floor((world.time + sp.phase) / sp.interval);
    if (currTick > prevTick && world.barrels.length < 10) {
      world.barrels.push({
        id: world.nextBarrelId++,
        x: sp.x,
        y: sp.y,
        vx: sp.dir * sp.speed,
        vy: 0,
        radius: 17,
        angle: 0,
        age: 0,
      });
    }
  }

  for (let i = world.barrels.length - 1; i >= 0; i--) {
    const b = world.barrels[i];
    b.age += dt;
    b.vy += GRAVITY * 0.85 * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += (b.vx / b.radius) * dt;

    // Collide barrel with solid/stair platforms
    for (const p of course.platforms) {
      const rect = getPlatformRect(p, world);
      if (!rect.active) continue;
      if (
        b.x + b.radius > rect.x &&
        b.x - b.radius < rect.x + rect.w &&
        b.y + b.radius > rect.y &&
        b.y - b.radius < rect.y + rect.h
      ) {
        if (b.vy >= 0 && b.y - b.vy * dt <= rect.y + 8) {
          b.y = rect.y - b.radius;
          b.vy = -Math.min(260, Math.abs(b.vy) * 0.42);
        }
      }
    }

    if (b.y > course.fallLimitY || b.age > 9.5) {
      world.barrels.splice(i, 1);
    }
  }
}

function stepRacer(
  r: RacerState,
  input: PlayerInput,
  course: CourseDef,
  world: RaceWorld,
  dt: number
) {
  r.invulnTimer = Math.max(0, r.invulnTimer - dt);
  r.ladderCooldown = Math.max(0, r.ladderCooldown - dt);
  r.diveCooldown = Math.max(0, r.diveCooldown - dt);
  r.gunCooldown = Math.max(0, r.gunCooldown - dt);

  // Blaster Gun unlock charge: fills smoothly as racer progresses forward
  if (world.phase === 'racing' && !r.finished && r.gunAmmo <= 0) {
    let gain = dt * 5.4;
    if (r.x > r.maxReachedX) {
      gain += (r.x - r.maxReachedX) * 0.048;
      r.maxReachedX = r.x;
    }
    addGunCharge(world, r, gain);
  }

  // Relax squash & stretch smoothly back to 1
  r.squashX += (1 - r.squashX) * Math.min(1, dt * 14);
  r.squashY += (1 - r.squashY) * Math.min(1, dt * 14);

  if (r.ragdoll) {
    stepRagdollPhysics(r, course, world, dt);
    return;
  }

  const jumpJustPressed = input.jump && !r.prevJumpHeld;
  const diveJustPressed = input.dive && !r.prevDiveHeld;
  const shootPressed = input.shoot;
  r.prevJumpHeld = input.jump;
  r.prevDiveHeld = input.dive;
  r.prevShootHeld = input.shoot;

  // Fire unlocked Blaster Gun (2-3 rapid shots!)
  if (
    shootPressed &&
    r.gunAmmo > 0 &&
    r.gunCooldown <= 0 &&
    !r.onLadder &&
    world.phase === 'racing' &&
    !r.finished
  ) {
    const dir = input.left ? -1 : input.right ? 1 : r.facing;
    r.facing = dir;
    r.gunAmmo -= 1;
    r.gunCooldown = GUN_SHOT_COOLDOWN;
    if (r.gunAmmo <= 0) {
      r.gunCharge = 0;
    }
    const muzzleX = r.x + dir * 22;
    const muzzleY = r.y - 6;
    world.bullets.push({
      id: world.nextBulletId++,
      ownerId: r.id,
      color: r.color,
      x: muzzleX,
      y: muzzleY,
      vx: dir * BULLET_SPEED,
      vy: -22,
      age: 0,
    });
    // Funny little recoil kick
    r.vx -= dir * 48;
    r.squashX = 0.84;
    r.squashY = 1.16;
    pushEvent(world, {
      kind: 'shoot',
      x: muzzleX,
      y: muzzleY,
      color: r.color,
      racerId: r.id,
      text: 'PEW!',
    });
  }

  if (jumpJustPressed) {
    r.jumpBufferTimer = JUMP_BUFFER_TIME;
  } else {
    r.jumpBufferTimer = Math.max(0, r.jumpBufferTimer - dt);
  }

  if (r.grounded) {
    r.coyoteTimer = COYOTE_TIME;
    r.jumpsLeft = 2;
  } else {
    r.coyoteTimer = Math.max(0, r.coyoteTimer - dt);
  }

  // Check ladder grab
  const feetY = r.y + RACER_HALF_H;
  const headY = r.y - RACER_HALF_H;

  let justGrabbedLadder = false;
  if (!r.onLadder && r.ladderCooldown <= 0 && (input.up || input.down)) {
    for (const lad of course.ladders) {
      const cx = lad.x + lad.w * 0.5;
      const inX = Math.abs(r.x - cx) < lad.w * 0.5 + 11;
      const inY =
        (input.up && feetY >= lad.y + 4 && headY <= lad.y + lad.h) ||
        (input.down && feetY >= lad.y - 6 && feetY <= lad.y + lad.h - 10);
      if (inX && inY) {
        r.onLadder = true;
        r.ladderId = lad.id;
        r.grounded = false;
        r.diveTimer = 0;
        r.vx = 0;
        r.vy = 0;
        justGrabbedLadder = true;
        break;
      }
    }
  }

  // LADDER CLIMBING STATE
  if (r.onLadder && r.ladderId) {
    const lad = course.ladders.find((l) => l.id === r.ladderId);
    if (!lad) {
      r.onLadder = false;
      r.ladderId = null;
    } else {
      const cx = lad.x + lad.w * 0.5;
      r.x += (cx - r.x) * Math.min(1, dt * 12);

      let climbVy = 0;
      if (input.up) climbVy = -LADDER_SPEED;
      else if (input.down) climbVy = LADDER_SPEED;

      let nudgeVx = 0;
      if (input.left) {
        nudgeVx = -110;
        r.facing = -1;
      } else if (input.right) {
        nudgeVx = 110;
        r.facing = 1;
      }

      r.vx = nudgeVx;
      r.vy = climbVy;
      r.x += r.vx * dt;
      r.y += r.vy * dt;

      if (Math.abs(climbVy) > 5) {
        r.climbCycle += dt * 13;
      }

      // Leap off ladder with jump (skip on initial grab frame and when purely holding up to climb)
      const wantsLadderLeap =
        !justGrabbedLadder && jumpJustPressed && (!input.up || input.left || input.right);
      if (wantsLadderLeap) {
        r.onLadder = false;
        r.ladderId = null;
        r.ladderCooldown = 0.22;
        r.vy = JUMP_VEL * 0.92;
        r.vx = (input.right ? 1 : input.left ? -1 : r.facing) * 240;
        r.squashX = 0.8;
        r.squashY = 1.25;
        pushEvent(world, { kind: 'jump', x: r.x, y: r.y + RACER_HALF_H, color: r.color, racerId: r.id });
      } else if (r.y + RACER_HALF_H <= lad.y + 4 && input.up) {
        // Neatly step onto the top landing!
        r.y = lad.y - RACER_HALF_H;
        r.vy = -120;
        r.vx = r.facing * 150;
        r.onLadder = false;
        r.ladderId = null;
        r.ladderCooldown = 0.2;
      } else if (
        Math.abs(r.x - cx) > lad.w * 0.5 + 16 ||
        r.y - RACER_HALF_H > lad.y + lad.h ||
        r.y + RACER_HALF_H > lad.y + lad.h + 18
      ) {
        r.onLadder = false;
        r.ladderId = null;
      }
      return;
    }
  }

  // DIVE / TACKLE ACTION
  if (diveJustPressed && r.diveCooldown <= 0 && world.phase === 'racing') {
    const dir: 1 | -1 = input.left ? -1 : input.right ? 1 : r.facing;
    r.facing = dir;
    r.diveTimer = DIVE_DURATION;
    r.diveCooldown = DIVE_COOLDOWN;
    r.vx = dir * DIVE_SPEED;
    r.vy = Math.min(r.vy, -195);
    r.grounded = false;
    r.squashX = 1.38;
    r.squashY = 0.72;
    pushEvent(world, { kind: 'jump', x: r.x, y: r.y + 10, color: r.color, racerId: r.id });
  }

  if (r.diveTimer > 0) {
    r.diveTimer = Math.max(0, r.diveTimer - dt);
  }

  // HORIZONTAL ACCELERATION
  const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (moveDir !== 0) {
    r.facing = moveDir > 0 ? 1 : -1;
  }

  if (r.diveTimer <= 0) {
    const accel = r.grounded ? GROUND_ACCEL : AIR_ACCEL;
    if (moveDir !== 0) {
      const target = moveDir * MAX_RUN_SPEED;
      // Preserve overspeed (from speed boosts) while moving in same direction
      if (Math.sign(r.vx) === moveDir && Math.abs(r.vx) > MAX_RUN_SPEED) {
        r.vx -= Math.sign(r.vx) * 280 * dt;
      } else {
        const diff = target - r.vx;
        const delta = Math.sign(diff) * Math.min(Math.abs(diff), accel * dt);
        r.vx += delta;
      }
    } else {
      const decel = r.grounded ? GROUND_FRICTION : AIR_DRAG;
      if (Math.abs(r.vx) <= decel * dt) {
        r.vx = 0;
      } else {
        r.vx -= Math.sign(r.vx) * decel * dt;
      }
    }
  }

  // JUMP WITH COYOTE TIME, INPUT BUFFER & FORGIVING DOUBLE JUMP!
  if (r.jumpBufferTimer > 0 && r.coyoteTimer > 0) {
    r.vy = JUMP_VEL;
    r.grounded = false;
    r.coyoteTimer = 0;
    r.jumpBufferTimer = 0;
    r.jumpsLeft = 1;
    r.diveTimer = 0;
    r.squashX = 0.78;
    r.squashY = 1.26;
    pushEvent(world, { kind: 'jump', x: r.x, y: r.y + RACER_HALF_H, color: r.color, racerId: r.id });
  } else if (jumpJustPressed && !r.grounded && r.jumpsLeft > 0) {
    // Mid-air rescue double-jump!
    r.vy = DOUBLE_JUMP_VEL;
    r.jumpsLeft = 0;
    r.jumpBufferTimer = 0;
    r.diveTimer = 0;
    r.squashX = 0.76;
    r.squashY = 1.3;
    pushEvent(world, { kind: 'jump', x: r.x, y: r.y + RACER_HALF_H, color: '#FFFFFF', racerId: r.id });
  }

  // Variable jump height (release jump early for shorter hop)
  if (!input.jump && r.vy < -260 && r.diveTimer <= 0) {
    r.vy += GRAVITY * 0.9 * dt;
  }

  // Apply gravity
  r.vy = Math.min(1150, r.vy + GRAVITY * dt);

  // Move X & resolve horizontal + smooth stair step-up
  const prevX = r.x;
  const prevY = r.y;
  r.x += r.vx * dt;
  if (r.x < 18) {
    r.x = 18;
    r.vx = Math.max(0, r.vx);
  }

  for (const p of course.platforms) {
    const rect = getPlatformRect(p, world);
    if (!rect.active) continue;
    if (
      r.x + RACER_HALF_W > rect.x &&
      r.x - RACER_HALF_W < rect.x + rect.w &&
      r.y + RACER_HALF_H > rect.y + 3 &&
      r.y - RACER_HALF_H < rect.y + rect.h - 2
    ) {
      const stepDelta = r.y + RACER_HALF_H - rect.y;
      // Smooth stair step-up (grounded) OR forgiving airborne ledge-mantle assist!
      if (stepDelta > 0 && stepDelta <= STAIR_STEP_HEIGHT + 4 && r.vy >= -180) {
        r.y = rect.y - RACER_HALF_H;
        r.vy = Math.min(0, r.vy);
        r.grounded = true;
      } else if (prevX <= rect.x) {
        r.x = rect.x - RACER_HALF_W;
        r.vx = Math.min(0, r.vx);
      } else if (prevX >= rect.x + rect.w) {
        r.x = rect.x + rect.w + RACER_HALF_W;
        r.vx = Math.max(0, r.vx);
      }
    }
  }

  // Move Y & resolve vertical collisions
  const wasGrounded = r.grounded;
  r.grounded = false;
  r.y += r.vy * dt;

  for (const p of course.platforms) {
    const rect = getPlatformRect(p, world);
    if (!rect.active) continue;
    if (
      r.x + RACER_HALF_W - 2 > rect.x &&
      r.x - RACER_HALF_W + 2 < rect.x + rect.w &&
      r.y + RACER_HALF_H > rect.y &&
      r.y - RACER_HALF_H < rect.y + rect.h
    ) {
      // Landing on top
      if (r.vy >= 0 && prevY + RACER_HALF_H <= rect.y + 16) {
        const impactVy = r.vy;
        r.y = rect.y - RACER_HALF_H;
        r.vy = 0;
        r.grounded = true;

        // Carry player with moving platform
        if (p.kind === 'moving') {
          r.x += rect.vx * dt;
        }

        // Trigger crumbling tile shake (generous 0.85s grace before dropping!)
        if (p.kind === 'crumble') {
          const cr = world.crumbles[p.id];
          if (cr && cr.state === 'intact') {
            cr.state = 'shaking';
            cr.timer = 0.85;
          }
        }

        // Speed boost strip!
        if (p.kind === 'boost') {
          const boostVel = rect.boostDir * 565;
          if (Math.abs(r.vx) < 510) {
            pushEvent(world, { kind: 'boost', x: r.x, y: r.y + RACER_HALF_H, color: '#38BDF8', racerId: r.id });
          }
          r.vx += (boostVel - r.vx) * Math.min(1, dt * 12);
        }

        if (!wasGrounded && impactVy > 220) {
          r.squashX = 1.24;
          r.squashY = 0.78;
        }
      } else if (r.vy < 0 && prevY - RACER_HALF_H >= rect.y + rect.h - 14) {
        // Head bonk on underside (skip one-way top feel for thin crumble/moving platforms)
        if (p.kind === 'solid' || p.kind === 'start' || p.kind === 'finish') {
          r.y = rect.y + rect.h + RACER_HALF_H;
          r.vy = 0;
        }
      }
    }
  }

  // Trampoline bounce!
  for (const tr of course.trampolines) {
    if (
      r.vy >= -40 &&
      r.x + RACER_HALF_W > tr.x &&
      r.x - RACER_HALF_W < tr.x + tr.w &&
      r.y + RACER_HALF_H >= tr.y - 12 &&
      r.y + RACER_HALF_H <= tr.y + 18
    ) {
      r.y = tr.y - RACER_HALF_H - 4;
      r.vy = -tr.power;
      r.vx = Math.max(r.vx, 220);
      r.grounded = false;
      r.jumpsLeft = 1;
      r.squashX = 0.68;
      r.squashY = 1.42;
      addGunCharge(world, r, 10);
      const rt = world.trampolines[tr.id];
      if (rt) rt.compress = 1;
      pushEvent(world, {
        kind: 'boing',
        x: tr.x + tr.w * 0.5,
        y: tr.y - 8,
        color: '#F43F5E',
        racerId: r.id,
        text: 'BOING!',
      });
    }
  }

  // Update running limb cycle
  if (r.grounded && Math.abs(r.vx) > 18) {
    r.runCycle += Math.abs(r.vx) * dt * 0.048;
  } else if (!r.grounded) {
    r.runCycle += dt * 7;
  }
}

function stepRagdollPhysics(
  r: RacerState,
  course: CourseDef,
  world: RaceWorld,
  dt: number
) {
  const nodes = r.ragdollNodes;
  if (nodes.length !== 8) {
    r.ragdoll = false;
    return;
  }

  const gravStep = GRAVITY * dt * dt * 0.92;
  const damping = 0.992;

  // Verlet integration
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const vx = (n.x - n.ox) * damping;
    const vy = (n.y - n.oy) * damping;
    n.ox = n.x;
    n.oy = n.y;
    n.x += vx;
    n.y += vy + gravStep;
  }

  // Distance constraints + world collision (4 solver passes)
  for (let iter = 0; iter < 4; iter++) {
    for (let k = 0; k < RAGDOLL_LINKS.length; k++) {
      const [aIdx, bIdx, rest] = RAGDOLL_LINKS[k];
      const a = nodes[aIdx];
      const b = nodes[bIdx];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      const diff = (dist - rest) / dist;
      const stiffness = k >= 7 ? 0.22 : 0.5;
      const offsetX = dx * diff * stiffness;
      const offsetY = dy * diff * stiffness;
      a.x += offsetX;
      a.y += offsetY;
      b.x -= offsetX;
      b.y -= offsetY;
    }

    // Collide each ragdoll node with platforms & trampolines
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.x < 12) n.x = 12;

      for (const p of course.platforms) {
        const rect = getPlatformRect(p, world);
        if (!rect.active) continue;
        if (
          n.x > rect.x - 4 &&
          n.x < rect.x + rect.w + 4 &&
          n.y > rect.y - 4 &&
          n.y < rect.y + rect.h + 4
        ) {
          const topPen = n.y - (rect.y - 4);
          const leftPen = n.x - (rect.x - 4);
          const rightPen = rect.x + rect.w + 4 - n.x;
          if (topPen <= leftPen && topPen <= rightPen && topPen < 32) {
            const vx = n.x - n.ox;
            n.y = rect.y - 4;
            n.ox = n.x - vx * 0.78; // surface friction so they tumble nicely!
          } else if (leftPen < rightPen) {
            n.x = rect.x - 4;
          } else {
            n.x = rect.x + rect.w + 4;
          }
        }
      }

      // Ragdoll bounces hilariously off trampolines too!
      for (const tr of course.trampolines) {
        if (n.x > tr.x && n.x < tr.x + tr.w && n.y >= tr.y - 8 && n.y <= tr.y + 14) {
          n.y = tr.y - 9;
          n.oy = n.y + (tr.power * 0.85) * dt;
          const rt = world.trampolines[tr.id];
          if (rt) rt.compress = 1;
        }
      }
    }
  }

  // Sync racer center & velocity from torso/pelvis
  const torso = nodes[2];
  const pelvis = nodes[3];
  r.x = (torso.x + pelvis.x) * 0.5;
  r.y = (torso.y + pelvis.y) * 0.5;
  r.vx = ((torso.x - torso.ox) / dt) * 0.7;
  r.vy = ((torso.y - torso.oy) / dt) * 0.7;

  r.ragdollTimer -= dt;
  const speed = Math.hypot(r.vx, r.vy);

  // Spring back up onto feet when ragdoll timer finishes!
  if (r.ragdollTimer <= 0 && (speed < 480 || r.ragdollTimer < -0.55)) {
    r.ragdoll = false;
    r.ragdollNodes = [];
    r.y -= 14;
    // Ensure recovered stickman doesn't clip inside a solid floor
    for (const p of course.platforms) {
      const rect = getPlatformRect(p, world);
      if (!rect.active) continue;
      if (
        r.x + RACER_HALF_W > rect.x &&
        r.x - RACER_HALF_W < rect.x + rect.w &&
        r.y + RACER_HALF_H > rect.y &&
        r.y - RACER_HALF_H < rect.y + rect.h
      ) {
        r.y = rect.y - RACER_HALF_H - 2;
      }
    }
    r.vy = -210;
    r.vx *= 0.35;
    r.jumpsLeft = 1;
    r.invulnTimer = 1.35; // generous post-recovery grace window so you never get chain-stunned
    r.squashX = 0.78;
    r.squashY = 1.28;
  }
}

function resolveRacerInteractions(world: RaceWorld) {
  if (world.phase !== 'racing') return;
  const list = world.racers;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.finished) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (b.finished) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= 34 || dist < 0.001) continue;

      // Dive tackle hits!
      if (a.diveTimer > 0 && !b.ragdoll && b.invulnTimer <= 0) {
        const dir = dx >= 0 ? 1 : -1;
        triggerRagdoll(world, b, dir * 420, -340, 0.95, 'tackle', 'SMACK!');
        a.diveTimer = 0;
        a.vx *= 0.4;
      } else if (b.diveTimer > 0 && !a.ragdoll && a.invulnTimer <= 0) {
        const dir = dx >= 0 ? -1 : 1;
        triggerRagdoll(world, a, dir * 420, -340, 0.95, 'tackle', 'SMACK!');
        b.diveTimer = 0;
        b.vx *= 0.4;
      } else if (!a.ragdoll && !b.ragdoll && !a.onLadder && !b.onLadder) {
        // Gentle comedic body bump separation
        const overlap = (28 - dist) * 0.25;
        if (overlap > 0) {
          const nx = dx / dist;
          a.vx -= nx * overlap * 18;
          b.vx += nx * overlap * 18;
        }
      }
    }
  }
}

function resolveObstacleHits(world: RaceWorld, course: CourseDef) {
  if (world.phase !== 'racing') return;

  for (const r of world.racers) {
    if (r.finished || r.invulnTimer > 0) continue;

    // 1. Pendulums
    for (const pen of course.pendulums) {
      const st = getPendulumState(pen, world.time);
      const dist = Math.hypot(r.x - st.bobX, r.y - st.bobY);
      if (dist < pen.radius + 14) {
        const pushDir = st.vx !== 0 ? Math.sign(st.vx) : r.x >= st.bobX ? 1 : -1;
        triggerRagdoll(
          world,
          r,
          pushDir * (260 + Math.abs(st.vx) * 0.45),
          -340,
          0.78,
          'bonk',
          'WHACK!'
        );
        break;
      }
    }
    if (r.ragdoll && r.ragdollTimer > 0.7) continue;

    // 2. Spinning Sweeper Bars
    for (const sw of course.sweepers) {
      const tips = getSweeperTips(sw, world.time);
      for (const tip of tips) {
        const { distSq, cx, cy } = distToSegmentSq(r.x, r.y, tip.x1, tip.y1, tip.x2, tip.y2);
        if (distSq < 18 * 18) {
          const dx = r.x - cx;
          const dy = r.y - cy;
          const len = Math.hypot(dx, dy) || 1;
          triggerRagdoll(
            world,
            r,
            (dx / len) * 240 + (sw.speed > 0 ? 85 : -85),
            -320,
            0.7,
            'bonk',
            'SWEEP!'
          );
          break;
        }
      }
    }

    // 3. Boxing Glove Punchers
    for (const pu of course.punchers) {
      const ps = getPuncherState(pu, world.time);
      if (ps.extension > 0.3) {
        const dist = Math.hypot(r.x - ps.headX, r.y - ps.headY);
        if (dist < ps.radius + 15) {
          triggerRagdoll(
            world,
            r,
            pu.dir * (ps.firing ? 420 : 280),
            -310,
            0.78,
            'bonk',
            'POW!'
          );
          break;
        }
      }
    }

    // 4. Rolling Barrels
    for (const b of world.barrels) {
      const dist = Math.hypot(r.x - b.x, r.y - b.y);
      if (dist < b.radius + 13) {
        const dir = b.vx >= 0 ? 1 : -1;
        triggerRagdoll(world, r, dir * 250, -290, 0.68, 'bonk', 'BONK!');
        break;
      }
    }
  }
}

function resolveCheckpointsAndFinish(world: RaceWorld, course: CourseDef) {
  for (const r of world.racers) {
    // Checkpoints (generous vertical window so trampoline leaps still register!)
    for (let i = 0; i < course.checkpoints.length; i++) {
      if (i <= r.checkpointIndex) continue;
      const cp = course.checkpoints[i];
      if (r.x >= cp.x - 20 && Math.abs(r.y - (cp.y - 30)) < 210) {
        r.checkpointIndex = i;
        r.respawnX = cp.x;
        r.respawnY = cp.y - 40;
        addGunCharge(world, r, 24);
        pushEvent(world, {
          kind: 'checkpoint',
          x: cp.x,
          y: cp.y - 48,
          color: r.color,
          racerId: r.id,
          text: 'CHECKPOINT!',
        });
      }
    }

    // Finish Line!
    if (!r.finished && r.x >= course.finishX && r.y <= course.finishY + 80) {
      r.finished = true;
      r.ragdoll = false;
      r.ragdollNodes = [];
      r.finishTime = Math.max(0, world.time - 3.1);
      world.finishOrder.push(r.id);
      r.finishRank = world.finishOrder.length;
      pushEvent(world, {
        kind: 'finish',
        x: course.finishX,
        y: course.finishY - 40,
        color: r.color,
        racerId: r.id,
        text: r.finishRank === 1 ? 'WINNER!' : `#${r.finishRank}`,
      });
    }

    // Fall into abyss / water -> smooth respawn at last checkpoint
    if (r.y > course.fallLimitY) {
      pushEvent(world, { kind: 'splash', x: r.x, y: course.fallLimitY - 20, color: '#38BDF8', racerId: r.id });
      r.x = r.respawnX + (r.slot - 1.5) * 14;
      r.y = r.respawnY - 28;
      r.vx = 0;
      r.vy = 0;
      r.ragdoll = false;
      r.ragdollNodes = [];
      r.onLadder = false;
      r.ladderId = null;
      r.invulnTimer = 1.0;
      r.bonks += 1;
    }
  }
}

export function buildWorldSnapshot(world: RaceWorld): WorldSnapshot {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return {
    courseId: world.courseId,
    time: Math.round(world.time * 1000) / 1000,
    phase: world.phase,
    countdown: Math.round(world.countdown * 100) / 100,
    racers: world.racers.map((r): NetRacerSnap => {
      const snap: NetRacerSnap = {
        id: r.id,
        slot: r.slot,
        name: r.name,
        x: r1(r.x),
        y: r1(r.y),
        vx: r1(r.vx),
        vy: r1(r.vy),
        facing: r.facing,
        runCycle: r1(r.runCycle),
        gunCharge: Math.round(r.gunCharge),
      };
      if (r.isBot) snap.isBot = true;
      if (r.grounded) snap.grounded = true;
      if (r.onLadder) {
        snap.onLadder = true;
        snap.climbCycle = r1(r.climbCycle);
      }
      if (r.diveTimer > 0.01) snap.diveTimer = r1(r.diveTimer);
      if (r.invulnTimer > 0.01) snap.invulnTimer = r1(r.invulnTimer);
      const sx = Math.round(r.squashX * 100) / 100;
      const sy = Math.round(r.squashY * 100) / 100;
      if (sx !== 1) snap.squashX = sx;
      if (sy !== 1) snap.squashY = sy;
      if (r.gunAmmo > 0) snap.gunAmmo = r.gunAmmo;
      if (r.ragdoll) {
        snap.ragdoll = true;
        snap.ragdollTimer = r1(r.ragdollTimer);
        snap.ragdollNodes = r.ragdollNodes.flatMap((n) => [r1(n.x), r1(n.y)]);
      }
      if (r.checkpointIndex >= 0) snap.checkpointIndex = r.checkpointIndex;
      if (r.finished) snap.finished = true;
      if (r.finishTime !== null) snap.finishTime = Math.round(r.finishTime * 100) / 100;
      if (r.finishRank !== null) snap.finishRank = r.finishRank;
      if (r.bonks > 0) snap.bonks = r.bonks;
      return snap;
    }),
    crumbles: Object.values(world.crumbles)
      .filter((c) => c.state !== 'intact')
      .map((c) => ({
        id: c.id,
        state: c.state,
        timer: r1(c.timer),
      })),
    trampolines: Object.values(world.trampolines)
      .filter((t) => t.compress > 0.01)
      .map((t) => ({
        id: t.id,
        compress: Math.round(t.compress * 100) / 100,
      })),
    barrels: world.barrels.map((b) => ({
      id: b.id,
      x: r1(b.x),
      y: r1(b.y),
      radius: b.radius,
      angle: Math.round(b.angle * 100) / 100,
    })),
    bullets: world.bullets.map((b) => ({
      id: b.id,
      color: b.color,
      x: r1(b.x),
      y: r1(b.y),
      vx: r1(b.vx),
      vy: r1(b.vy),
    })),
    finishOrder: world.finishOrder,
    events: world.events,
  };
}

export function applySnapshotToWorld(world: RaceWorld, snap: WorldSnapshot) {
  const course = getCourseById(snap.courseId);
  world.courseId = snap.courseId;
  world.time = snap.time;
  world.phase = snap.phase;
  world.countdown = snap.countdown;
  world.finishOrder = snap.finishOrder;
  world.events = snap.events;

  // Deterministic moving platform positions from server clock
  for (const p of course.platforms) {
    if (p.kind !== 'moving') continue;
    const range = p.moveRange ?? 60;
    const speed = p.moveSpeed ?? 2;
    const phase = p.movePhase ?? 0;
    const offset = Math.sin(snap.time * speed + phase) * range;
    world.movingPlatforms[p.id] = {
      id: p.id,
      x: p.moveAxis === 'x' ? p.x + offset : p.x,
      y: p.moveAxis === 'y' ? p.y + offset : p.y,
      vx: 0,
      vy: 0,
    };
  }

  for (const p of course.platforms) {
    if (p.kind === 'crumble') {
      world.crumbles[p.id] = { id: p.id, state: 'intact', timer: 0 };
    }
  }
  for (const c of snap.crumbles) {
    world.crumbles[c.id] = { id: c.id, state: c.state, timer: c.timer };
  }
  for (const tr of course.trampolines) {
    world.trampolines[tr.id] = { id: tr.id, compress: 0 };
  }
  for (const t of snap.trampolines) {
    world.trampolines[t.id] = { id: t.id, compress: t.compress };
  }
  world.barrels = snap.barrels.map((b) => ({
    id: b.id,
    x: b.x,
    y: b.y,
    vx: 0,
    vy: 0,
    radius: b.radius,
    angle: b.angle,
    age: 0,
  }));
  world.bullets = (snap.bullets ?? []).map((b) => ({
    id: b.id,
    ownerId: '',
    color: b.color,
    x: b.x,
    y: b.y,
    vx: b.vx,
    vy: b.vy,
    age: 0,
  }));

  // Smoothly reconcile racers
  const byId = new Map(world.racers.map((r) => [r.id, r]));
  world.racers = snap.racers.map((sr) => {
    const existing = byId.get(sr.id);
    const rawNodes = sr.ragdollNodes ?? [];
    const nodes: RagdollNode[] = [];
    for (let i = 0; i + 1 < rawNodes.length; i += 2) {
      nodes.push({
        x: rawNodes[i],
        y: rawNodes[i + 1],
        ox: rawNodes[i],
        oy: rawNodes[i + 1],
      });
    }

    const preset = RACER_PRESETS[sr.slot % RACER_PRESETS.length];
    const isBot = Boolean(sr.isBot);
    const grounded = Boolean(sr.grounded);
    const onLadder = Boolean(sr.onLadder);
    const diveTimer = sr.diveTimer ?? 0;
    const invulnTimer = sr.invulnTimer ?? 0;
    const climbCycle = sr.climbCycle ?? 0;
    const squashX = sr.squashX ?? 1;
    const squashY = sr.squashY ?? 1;
    const gunAmmo = sr.gunAmmo ?? 0;
    const ragdoll = Boolean(sr.ragdoll);
    const ragdollTimer = sr.ragdollTimer ?? 0;
    const checkpointIndex = sr.checkpointIndex ?? -1;
    const finished = Boolean(sr.finished);
    const finishTime = sr.finishTime ?? null;
    const finishRank = sr.finishRank ?? null;
    const bonks = sr.bonks ?? 0;

    if (existing) {
      // Smooth blend unless big teleport (respawn)
      const dist = Math.hypot(sr.x - existing.x, sr.y - existing.y);
      const blend = dist > 140 ? 1 : 0.55;
      existing.x += (sr.x - existing.x) * blend;
      existing.y += (sr.y - existing.y) * blend;
      existing.vx = sr.vx;
      existing.vy = sr.vy;
      existing.facing = sr.facing;
      existing.grounded = grounded;
      existing.onLadder = onLadder;
      existing.diveTimer = diveTimer;
      existing.invulnTimer = invulnTimer;
      existing.runCycle = sr.runCycle;
      existing.climbCycle = climbCycle;
      existing.squashX = squashX;
      existing.squashY = squashY;
      existing.gunCharge = sr.gunCharge;
      existing.gunAmmo = gunAmmo;
      existing.ragdoll = ragdoll;
      existing.ragdollTimer = ragdollTimer;
      existing.ragdollNodes = nodes;
      existing.checkpointIndex = checkpointIndex;
      existing.finished = finished;
      existing.finishTime = finishTime;
      existing.finishRank = finishRank;
      existing.bonks = bonks;
      existing.name = sr.name;
      existing.isBot = isBot;
      return existing;
    }

    return {
      id: sr.id,
      slot: sr.slot,
      name: sr.name,
      color: sr.color ?? preset.color,
      accent: sr.accent ?? preset.accent,
      accessory: sr.accessory ?? preset.accessory,
      isBot,
      x: sr.x,
      y: sr.y,
      vx: sr.vx,
      vy: sr.vy,
      facing: sr.facing,
      grounded,
      onLadder,
      ladderId: null,
      ladderCooldown: 0,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      jumpsLeft: 2,
      prevJumpHeld: false,
      prevDiveHeld: false,
      prevShootHeld: false,
      diveTimer,
      diveCooldown: 0,
      invulnTimer,
      squashX,
      squashY,
      runCycle: sr.runCycle,
      climbCycle,
      gunCharge: sr.gunCharge,
      gunAmmo,
      gunCooldown: 0,
      maxReachedX: sr.x,
      ragdoll,
      ragdollTimer,
      ragdollNodes: nodes,
      checkpointIndex,
      respawnX: sr.x,
      respawnY: sr.y,
      finished,
      finishTime,
      finishRank,
      bonks,
      aiJumpCooldown: 0,
      aiStuckTimer: 0,
      aiLastX: sr.x,
      aiSkill: 0.75,
    };
  });
}

// Smooth 60fps client-side visual extrapolation between 30Hz server snapshots
export function stepClientInterpolation(world: RaceWorld, dt: number) {
  const course = getCourseById(world.courseId);
  world.time += dt;
  if (world.phase === 'countdown') {
    world.countdown = Math.max(0, world.countdown - dt);
  }

  for (const p of course.platforms) {
    if (p.kind !== 'moving') continue;
    const range = p.moveRange ?? 60;
    const speed = p.moveSpeed ?? 2;
    const phase = p.movePhase ?? 0;
    const offset = Math.sin(world.time * speed + phase) * range;
    const rt = world.movingPlatforms[p.id];
    if (rt) {
      rt.x = p.moveAxis === 'x' ? p.x + offset : p.x;
      rt.y = p.moveAxis === 'y' ? p.y + offset : p.y;
    }
  }

  for (const tr of Object.values(world.trampolines)) {
    if (tr.compress > 0) {
      tr.compress = Math.max(0, tr.compress - dt * 5.2);
    }
  }

  for (const b of world.bullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }

  for (const r of world.racers) {
    if (r.ragdoll) {
      for (const n of r.ragdollNodes) {
        n.x += r.vx * dt * 0.45;
        n.y += r.vy * dt * 0.45;
      }
      r.x += r.vx * dt * 0.45;
      r.y += r.vy * dt * 0.45;
    } else {
      r.x += r.vx * dt * 0.72;
      r.y += r.vy * dt * 0.72;
      if (r.grounded && Math.abs(r.vx) > 18) {
        r.runCycle += Math.abs(r.vx) * dt * 0.048;
      } else if (r.onLadder && Math.abs(r.vy) > 5) {
        r.climbCycle += dt * 13;
      }
    }
    r.squashX += (1 - r.squashX) * Math.min(1, dt * 12);
    r.squashY += (1 - r.squashY) * Math.min(1, dt * 12);
  }
}

export function respawnRacerAtCheckpoint(r: RacerState) {
  if (r.finished) return;
  r.x = r.respawnX;
  r.y = r.respawnY - 28;
  r.vx = 0;
  r.vy = 0;
  r.ragdoll = false;
  r.ragdollNodes = [];
  r.onLadder = false;
  r.ladderId = null;
  r.invulnTimer = 0.9;
}

function addGunCharge(world: RaceWorld, r: RacerState, amount: number) {
  if (r.gunAmmo > 0 || r.finished) return;
  r.gunCharge = Math.min(100, r.gunCharge + amount);
  if (r.gunCharge >= 100) {
    r.gunAmmo = GUN_AMMO_PER_UNLOCK;
    pushEvent(world, {
      kind: 'gun_unlock',
      x: r.x,
      y: r.y - 34,
      color: '#F97316',
      racerId: r.id,
      text: 'BLASTER x3!',
    });
  }
}

const FUNNY_HIT_POPS = ['ZAPPED!', 'GOTCHA!', 'OOPS!', 'BONKED!'];

function updateBullets(world: RaceWorld, course: CourseDef, dt: number) {
  for (let i = world.bullets.length - 1; i >= 0; i--) {
    const b = world.bullets[i];
    b.age += dt;
    b.vy += 120 * dt; // light comedic dart arc
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    let remove = b.age > 1.35 || b.y > course.fallLimitY;

    // Collide with solid platforms
    if (!remove) {
      for (const p of course.platforms) {
        const rect = getPlatformRect(p, world);
        if (!rect.active) continue;
        if (b.x >= rect.x && b.x <= rect.x + rect.w && b.y >= rect.y && b.y <= rect.y + rect.h) {
          remove = true;
          break;
        }
      }
    }

    // Collide with rival stickmen -> hilarious 2.45s ragdoll knockdown!
    if (!remove) {
      for (const r of world.racers) {
        if (r.id === b.ownerId || r.finished || r.invulnTimer > 0) continue;
        const dist = Math.hypot(r.x - b.x, r.y - b.y);
        if (dist < 26) {
          const dir = b.vx >= 0 ? 1 : -1;
          const pop = FUNNY_HIT_POPS[b.id % FUNNY_HIT_POPS.length];
          triggerRagdoll(
            world,
            r,
            dir * 310,
            -350,
            GUN_HIT_RAGDOLL_DURATION,
            'gun_hit',
            pop
          );
          remove = true;
          break;
        }
      }
    }

    if (remove) {
      world.bullets.splice(i, 1);
    }
  }
}


