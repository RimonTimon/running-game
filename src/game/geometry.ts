import type {
  CourseDef,
  PendulumDef,
  PlatformDef,
  PuncherDef,
  RaceWorld,
  SweeperDef,
} from './types.ts';

export const RACER_HALF_W = 13;
export const RACER_HALF_H = 24;

export interface LivePlatformRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  kind: PlatformDef['kind'];
  boostDir: 1 | -1;
  active: boolean;
}

export function getPlatformRect(p: PlatformDef, world: RaceWorld): LivePlatformRect {
  if (p.kind === 'moving') {
    const rt = world.movingPlatforms[p.id];
    if (rt) {
      return {
        id: p.id,
        x: rt.x,
        y: rt.y,
        w: p.w,
        h: p.h,
        vx: rt.vx,
        vy: rt.vy,
        kind: p.kind,
        boostDir: p.boostDir ?? 1,
        active: true,
      };
    }
  }
  if (p.kind === 'crumble') {
    const cr = world.crumbles[p.id];
    return {
      id: p.id,
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      vx: 0,
      vy: 0,
      kind: p.kind,
      boostDir: 1,
      active: !cr || cr.state !== 'gone',
    };
  }
  return {
    id: p.id,
    x: p.x,
    y: p.y,
    w: p.w,
    h: p.h,
    vx: 0,
    vy: 0,
    kind: p.kind,
    boostDir: p.boostDir ?? 1,
    active: true,
  };
}

export function getPendulumState(pen: PendulumDef, time: number) {
  const angle = Math.sin(time * pen.speed + pen.phase) * pen.maxAngle;
  const angVel = Math.cos(time * pen.speed + pen.phase) * pen.maxAngle * pen.speed;
  const bobX = pen.pivotX + Math.sin(angle) * pen.length;
  const bobY = pen.pivotY + Math.cos(angle) * pen.length;
  const vx = Math.cos(angle) * pen.length * angVel;
  const vy = -Math.sin(angle) * pen.length * angVel;
  return { angle, bobX, bobY, vx, vy };
}

export function getSweeperTips(sw: SweeperDef, time: number) {
  const angle = time * sw.speed + sw.phase;
  const tips: Array<{ x1: number; y1: number; x2: number; y2: number; angle: number }> = [
    {
      x1: sw.cx,
      y1: sw.cy,
      x2: sw.cx + Math.cos(angle) * sw.armLength,
      y2: sw.cy + Math.sin(angle) * sw.armLength,
      angle,
    },
  ];
  if (sw.doubleBar) {
    const opp = angle + Math.PI;
    tips.push({
      x1: sw.cx,
      y1: sw.cy,
      x2: sw.cx + Math.cos(opp) * sw.armLength,
      y2: sw.cy + Math.sin(opp) * sw.armLength,
      angle: opp,
    });
  }
  return tips;
}

export interface PuncherState {
  extension: number; // 0..1
  telegraph: number; // 0..1 windup shake before firing
  firing: boolean;
  headX: number;
  headY: number;
  radius: number;
}

export function getPuncherState(pu: PuncherDef, time: number): PuncherState {
  const cycle = ((time + pu.phase) % pu.period + pu.period) % pu.period;
  const frac = cycle / pu.period;
  let extension = 0;
  let telegraph = 0;
  let firing = false;

  if (frac < 0.52) {
    extension = 0;
  } else if (frac < 0.72) {
    // Windup telegraph shake
    telegraph = (frac - 0.52) / 0.2;
    extension = 0;
  } else if (frac < 0.80) {
    // Explosive punch outward!
    const t = (frac - 0.72) / 0.08;
    extension = Math.min(1, t * t * (3 - 2 * t));
    firing = true;
  } else if (frac < 0.88) {
    // Brief hold at full extension
    extension = 1;
    firing = false;
  } else {
    // Smooth retract
    const t = (frac - 0.88) / 0.12;
    extension = Math.max(0, 1 - t);
  }

  const headX = pu.x + pu.dir * (20 + extension * pu.reach);
  const headY = pu.y;
  return { extension, telegraph, firing, headX, headY, radius: 19 };
}

export function distToSegmentSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { distSq: number; cx: number; cy: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) {
    const ex = px - x1;
    const ey = py - y1;
    return { distSq: ex * ex + ey * ey, cx: x1, cy: y1 };
  }
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return { distSq: ex * ex + ey * ey, cx, cy };
}

export function computeRacerProgress(racerX: number, course: CourseDef): number {
  const span = Math.max(1, course.finishX - course.spawnX);
  return Math.max(0, Math.min(1, (racerX - course.spawnX) / span));
}
