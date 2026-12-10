import {
  getPendulumState,
  getPlatformRect,
  getPuncherState,
  getSweeperTips,
  RACER_HALF_H,
} from './geometry.ts';
import type { CourseDef, PlayerInput, RacerState, RaceWorld } from './types.ts';

export function computeAiInput(
  racer: RacerState,
  course: CourseDef,
  world: RaceWorld,
  dt: number
): PlayerInput {
  const input: PlayerInput = {
    left: false,
    right: true,
    up: false,
    down: false,
    jump: false,
    dive: false,
    shoot: false,
  };

  if (racer.finished || racer.ragdoll || world.phase !== 'racing') {
    input.right = false;
    return input;
  }

  racer.aiJumpCooldown = Math.max(0, racer.aiJumpCooldown - dt);

  // Track if stuck (e.g. against wall or obstacle)
  if (Math.abs(racer.x - racer.aiLastX) < 12 * dt) {
    racer.aiStuckTimer += dt;
  } else {
    racer.aiStuckTimer = Math.max(0, racer.aiStuckTimer - dt * 2);
  }
  racer.aiLastX = racer.x;

  const feetY = racer.y + RACER_HALF_H;

  // 1. Ladder climbing logic: if currently on a ladder, climb up until near top
  if (racer.onLadder && racer.ladderId) {
    const lad = course.ladders.find((l) => l.id === racer.ladderId);
    if (lad) {
      input.up = true;
      input.right = feetY < lad.y + 24;
      input.left = false;
      if (feetY < lad.y + 16) {
        input.jump = true;
        input.right = true;
      }
      return input;
    }
  }

  // Check if there is a ladder right here or slightly ahead that leads significantly higher
  for (const lad of course.ladders) {
    const ladCenter = lad.x + lad.w * 0.5;
    const dx = ladCenter - racer.x;
    const verticalOverlap = feetY >= lad.y + 28 && feetY <= lad.y + lad.h + 25;
    if (verticalOverlap && dx > -16 && dx < 95) {
      // Check if there's an upper platform we need to reach via this ladder
      if (Math.abs(dx) < lad.w * 0.5 + 8) {
        input.up = true;
        input.right = dx > 4;
        input.left = dx < -4;
        return input;
      } else if (dx > 0) {
        // Walk directly to ladder
        input.right = true;
        input.left = false;
      }
    }
  }

  // 2. Look ahead for ledges / gaps & walls
  const lookDist = 42 + Math.max(0, racer.vx) * 0.14;
  const probeX = racer.x + lookDist;
  let hasGroundAhead = false;
  let highWallAhead = false;
  let standingOnCrumble = false;

  for (const p of course.platforms) {
    const rect = getPlatformRect(p, world);
    if (!rect.active) continue;

    if (
      racer.x >= rect.x - 10 &&
      racer.x <= rect.x + rect.w + 10 &&
      Math.abs(feetY - rect.y) < 14 &&
      p.kind === 'crumble'
    ) {
      standingOnCrumble = true;
    }

    // Ground ahead within jumpable vertical drop
    if (
      probeX >= rect.x - 8 &&
      probeX <= rect.x + rect.w + 8 &&
      rect.y >= feetY - 38 &&
      rect.y <= feetY + 85
    ) {
      hasGroundAhead = true;
    }

    // Tall obstacle wall directly in front (not a climbable low stair)
    if (
      rect.x > racer.x + 4 &&
      rect.x < racer.x + 56 &&
      rect.y < feetY - 26 &&
      rect.y + rect.h > feetY - 10
    ) {
      highWallAhead = true;
    }
  }

  // Jump across gaps or over tall ledges
  if (racer.grounded && racer.aiJumpCooldown <= 0) {
    if (!hasGroundAhead || highWallAhead || standingOnCrumble) {
      input.jump = true;
      racer.aiJumpCooldown = 0.24;
    }
  }

  // 3. Avoid incoming rolling barrels by jumping
  for (const b of world.barrels) {
    const dx = b.x - racer.x;
    const dy = Math.abs(b.y - racer.y);
    if (dx > -10 && dx < 95 && dy < 42 && racer.grounded && racer.aiJumpCooldown <= 0) {
      input.jump = true;
      racer.aiJumpCooldown = 0.35;
    }
  }

  // 4. React to pendulums: pause briefly if swinging straight into our face, or dash under!
  for (const pen of course.pendulums) {
    const st = getPendulumState(pen, world.time);
    const dx = st.bobX - racer.x;
    const dy = Math.abs(st.bobY - racer.y);
    if (dx > 10 && dx < 85 && dy < 58 && racer.aiSkill > 0.45) {
      if (st.vx < -40) {
        // Bob swinging toward us — wait a split second!
        input.right = false;
      } else if (racer.grounded && racer.diveCooldown <= 0 && dx < 55) {
        // Dive under/past!
        input.dive = true;
      }
    }
  }

  // 5. React to sweepers: jump when bar sweeps low near racer
  for (const sw of course.sweepers) {
    const dx = Math.abs(sw.cx - racer.x);
    if (dx < sw.armLength + 30 && Math.abs(sw.cy - racer.y) < 95) {
      const tips = getSweeperTips(sw, world.time);
      for (const tip of tips) {
        if (tip.y2 > racer.y - 10 && Math.abs(tip.x2 - racer.x) < 58 && racer.grounded && racer.aiJumpCooldown <= 0) {
          input.jump = true;
          racer.aiJumpCooldown = 0.3;
        }
      }
    }
  }

  // 6. React to punching gloves: jump if telegraphing right in front
  for (const pu of course.punchers) {
    const ps = getPuncherState(pu, world.time);
    if ((ps.telegraph > 0.45 || ps.extension > 0.2) && Math.abs(ps.headX - racer.x) < 75 && Math.abs(ps.headY - racer.y) < 42) {
      if (racer.grounded && racer.aiJumpCooldown <= 0) {
        input.jump = true;
        racer.aiJumpCooldown = 0.35;
      }
    }
  }

  // 7. Playful dive-tackle or blaster shot at rivals ahead!
  if (racer.gunAmmo > 0 && racer.gunCooldown <= 0 && !racer.onLadder) {
    for (const other of world.racers) {
      if (other.id === racer.id || other.ragdoll || other.finished || other.invulnTimer > 0) continue;
      const dx = other.x - racer.x;
      const dy = Math.abs(other.y - racer.y);
      if (dx > 50 && dx < 330 && dy < 44 && Math.sin(world.time * 5.2 + racer.slot * 1.7) > 0.65) {
        input.shoot = true;
        break;
      }
    }
  }

  if (racer.grounded && racer.diveCooldown <= 0 && hasGroundAhead && racer.aiSkill > 0.55) {
    for (const other of world.racers) {
      if (other.id === racer.id || other.ragdoll || other.finished) continue;
      const dx = other.x - racer.x;
      const dy = Math.abs(other.y - racer.y);
      if (dx > 28 && dx < 82 && dy < 24 && Math.sin(world.time * 7 + racer.slot * 2.1) > 0.85) {
        input.dive = true;
        break;
      }
    }
  }

  // 8. Stuck recovery
  if (racer.aiStuckTimer > 0.45) {
    if (racer.grounded) {
      input.jump = true;
    }
    if (racer.aiStuckTimer > 0.9) {
      // Try hopping slightly back then forward or grabbing nearby ladder
      input.right = false;
      input.left = true;
      input.up = true;
      if (racer.aiStuckTimer > 1.25) {
        racer.aiStuckTimer = 0;
      }
    }
  }

  // Subtle pacing variation per bot so they don't move in exact lockstep
  if (racer.grounded && racer.aiSkill < 0.72) {
    const wave = Math.sin(world.time * 2.3 + racer.slot * 1.9);
    if (wave < -0.82 && !standingOnCrumble && hasGroundAhead) {
      input.right = false;
    }
  }

  return input;
}
