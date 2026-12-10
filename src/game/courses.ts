import type { CourseDef, PlatformDef } from './types.ts';

function makeStaircase(
  prefix: string,
  startX: number,
  baseY: number,
  steps: number,
  stepW: number,
  stepH: number,
  dir: 1 | -1 = 1
): PlatformDef[] {
  const result: PlatformDef[] = [];
  for (let i = 0; i < steps; i++) {
    const stepTop = baseY - (i + 1) * stepH;
    const x = dir === 1 ? startX + i * stepW : startX - (i + 1) * stepW;
    const totalH = (i + 1) * stepH + 40;
    result.push({
      id: `${prefix}_${i}`,
      x,
      y: stepTop,
      w: stepW + 2,
      h: totalH,
      kind: 'stair',
    });
  }
  return result;
}

function makeDownStairs(
  prefix: string,
  startX: number,
  topY: number,
  steps: number,
  stepW: number,
  stepH: number
): PlatformDef[] {
  const result: PlatformDef[] = [];
  for (let i = 0; i < steps; i++) {
    const y = topY + i * stepH;
    result.push({
      id: `${prefix}_${i}`,
      x: startX + i * stepW,
      y,
      w: stepW + 2,
      h: (steps - i) * stepH + 40,
      kind: 'stair',
    });
  }
  return result;
}

export const COURSES: CourseDef[] = [
  // =========================================================================
  // COURSE 1: SKYLINE STAIRS (Fun, approachable Wipeout parkour)
  // =========================================================================
  {
    id: 'skyline',
    nameEn: 'Skyline Stairs',
    nameBn: 'Skyline Stairs',
    descEn: 'Grand staircases, ladders, swinging hammers & trampolines',
    descBn: 'Grand staircases, ladders, swinging hammers & trampolines',
    difficulty: 1,
    theme: 'skyline',
    spawnX: 110,
    spawnY: 460,
    finishX: 4300,
    finishY: 220,
    fallLimitY: 900,
    platforms: [
      { id: 's1_start', x: 0, y: 520, w: 380, h: 120, kind: 'start' },
      ...makeStaircase('s1_st1', 380, 520, 6, 36, 16, 1),
      { id: 's1_p2', x: 596, y: 424, w: 480, h: 80, kind: 'solid' },
      // Comfortable gap (105px)
      { id: 's1_p3', x: 1180, y: 424, w: 380, h: 70, kind: 'solid' },
      { id: 's1_boost1', x: 1645, y: 440, w: 295, h: 48, kind: 'boost', boostDir: 1 },
      { id: 's1_cp1_plat', x: 2020, y: 460, w: 360, h: 90, kind: 'solid' },
      { id: 's1_tower_top', x: 2260, y: 280, w: 390, h: 40, kind: 'solid' },
      // Wider, forgiving crumbling tiles
      { id: 's1_cr1', x: 2705, y: 290, w: 108, h: 24, kind: 'crumble' },
      { id: 's1_cr2', x: 2845, y: 290, w: 108, h: 24, kind: 'crumble' },
      { id: 's1_cr3', x: 2985, y: 290, w: 108, h: 24, kind: 'crumble' },
      // Generous safety deck with bounce pad below crumbling bridge
      { id: 's1_safety', x: 2710, y: 495, w: 380, h: 40, kind: 'solid' },
      { id: 's1_cp2_plat', x: 3130, y: 310, w: 250, h: 80, kind: 'solid' },
      ...makeStaircase('s1_st2', 3380, 310, 8, 38, 16, 1),
      { id: 's1_runway', x: 3684, y: 182, w: 355, h: 60, kind: 'solid' },
      // Wider, gentler moving ferry
      { id: 's1_mv1', x: 4065, y: 215, w: 145, h: 24, kind: 'moving', moveAxis: 'y', moveRange: 42, moveSpeed: 1.45, movePhase: 0 },
      { id: 's1_finish', x: 4235, y: 220, w: 360, h: 120, kind: 'finish' },
    ],
    ladders: [
      { id: 's1_lad1', x: 2285, y: 280, w: 48, h: 180 },
      { id: 's1_lad2', x: 3150, y: 310, w: 48, h: 185 },
    ],
    trampolines: [
      { id: 's1_tr1', x: 1480, y: 424, w: 64, power: 830 },
      { id: 's1_tr2', x: 2860, y: 495, w: 74, power: 890 },
      { id: 's1_tr3', x: 3960, y: 182, w: 60, power: 780 },
    ],
    pendulums: [
      { id: 's1_pen1', pivotX: 820, pivotY: 165, length: 214, radius: 24, maxAngle: 0.78, speed: 1.85, phase: 0 },
      { id: 's1_pen2', pivotX: 2520, pivotY: 40, length: 200, radius: 24, maxAngle: 0.72, speed: 2.0, phase: 1.5 },
      { id: 's1_pen3', pivotX: 3860, pivotY: -65, length: 204, radius: 24, maxAngle: 0.75, speed: 2.1, phase: 0.7 },
    ],
    sweepers: [
      { id: 's1_sw1', cx: 1355, cy: 365, armLength: 68, speed: 1.75, phase: 0, doubleBar: true },
    ],
    punchers: [
      { id: 's1_pu1', x: 2375, y: 245, dir: 1, reach: 82, period: 3.3, phase: 0.4 },
      { id: 's1_pu2', x: 3725, y: 148, dir: 1, reach: 82, period: 3.0, phase: 1.1 },
    ],
    barrelSpawners: [
      { id: 's1_bs1', x: 3695, y: 150, dir: -1, interval: 4.3, phase: 0.5, speed: 150 },
    ],
    checkpoints: [
      { id: 's1_cp1', x: 2140, y: 460 },
      { id: 's1_cp2', x: 3220, y: 310 },
    ],
  },

  // =========================================================================
  // COURSE 2: FACTORY CHAOS (Turbo conveyors, boxing gloves & lifts)
  // =========================================================================
  {
    id: 'factory',
    nameEn: 'Factory Chaos',
    nameBn: 'Factory Chaos',
    descEn: 'Turbo conveyors, boxing gloves, moving lifts & crumbling floors',
    descBn: 'Turbo conveyors, boxing gloves, moving lifts & crumbling floors',
    difficulty: 2,
    theme: 'factory',
    spawnX: 100,
    spawnY: 460,
    finishX: 4480,
    finishY: 260,
    fallLimitY: 920,
    platforms: [
      { id: 'f_start', x: 0, y: 520, w: 340, h: 120, kind: 'start' },
      { id: 'f_b1', x: 340, y: 520, w: 360, h: 52, kind: 'boost', boostDir: 1 },
      { id: 'f_p1', x: 790, y: 470, w: 480, h: 65, kind: 'solid' },
      { id: 'f_mv1', x: 1380, y: 450, w: 150, h: 24, kind: 'moving', moveAxis: 'x', moveRange: 72, moveSpeed: 1.45, movePhase: 0 },
      { id: 'f_cp1', x: 1625, y: 450, w: 330, h: 90, kind: 'solid' },
      { id: 'f_mid_tier', x: 1850, y: 270, w: 310, h: 36, kind: 'solid' },
      { id: 'f_top_tier', x: 2050, y: 120, w: 315, h: 36, kind: 'solid' },
      ...makeDownStairs('f_dst', 2360, 136, 7, 36, 18),
      { id: 'f_b2', x: 2612, y: 262, w: 335, h: 48, kind: 'boost', boostDir: 1 },
      { id: 'f_cr1', x: 3020, y: 270, w: 104, h: 24, kind: 'crumble' },
      { id: 'f_cr2', x: 3165, y: 255, w: 104, h: 24, kind: 'crumble' },
      { id: 'f_cr3', x: 3310, y: 270, w: 104, h: 24, kind: 'crumble' },
      { id: 'f_cp2', x: 3460, y: 310, w: 485, h: 70, kind: 'solid' },
      ...makeStaircase('f_st2', 3940, 310, 5, 34, 14, 1),
      { id: 'f_b3', x: 4110, y: 240, w: 265, h: 46, kind: 'boost', boostDir: 1 },
      { id: 'f_finish', x: 4410, y: 260, w: 360, h: 120, kind: 'finish' },
    ],
    ladders: [
      { id: 'f_lad1', x: 1875, y: 270, w: 48, h: 180 },
      { id: 'f_lad2', x: 2080, y: 120, w: 48, h: 150 },
    ],
    trampolines: [
      { id: 'f_tr1', x: 620, y: 520, w: 62, power: 820 },
      { id: 'f_tr2', x: 2865, y: 262, w: 64, power: 810 },
      { id: 'f_tr3', x: 4305, y: 240, w: 60, power: 790 },
    ],
    pendulums: [
      { id: 'f_pen1', pivotX: 2210, pivotY: -120, length: 198, radius: 24, maxAngle: 0.74, speed: 2.05, phase: 0.4 },
      { id: 'f_pen2', pivotX: 3730, pivotY: 50, length: 212, radius: 25, maxAngle: 0.78, speed: 2.15, phase: 1.7 },
    ],
    sweepers: [
      { id: 'f_sw1', cx: 970, cy: 410, armLength: 66, speed: 1.9, phase: 0, doubleBar: true },
      { id: 'f_sw2', cx: 1155, cy: 410, armLength: 64, speed: -1.8, phase: 1.2, doubleBar: true },
    ],
    punchers: [
      { id: 'f_pu1', x: 1945, y: 235, dir: 1, reach: 84, period: 3.0, phase: 0 },
      { id: 'f_pu2', x: 3560, y: 274, dir: 1, reach: 86, period: 2.9, phase: 0.5 },
      { id: 'f_pu3', x: 3860, y: 274, dir: -1, reach: 86, period: 3.1, phase: 1.4 },
    ],
    barrelSpawners: [
      { id: 'f_bs1', x: 2375, y: 100, dir: 1, interval: 4.1, phase: 0.3, speed: 165 },
    ],
    checkpoints: [
      { id: 'f_cp1', x: 1720, y: 450 },
      { id: 'f_cp2', x: 3510, y: 310 },
    ],
  },

  // =========================================================================
  // COURSE 3: SUMMIT SCRAMBLE (Vertical mountain climb & grand leap)
  // =========================================================================
  {
    id: 'summit',
    nameEn: 'Summit Scramble',
    nameBn: 'Summit Scramble',
    descEn: 'Towering staircases, double hammers, steep ladders & summit leap',
    descBn: 'Towering staircases, double hammers, steep ladders & summit leap',
    difficulty: 3,
    theme: 'summit',
    spawnX: 110,
    spawnY: 540,
    finishX: 4290,
    finishY: -80,
    fallLimitY: 960,
    platforms: [
      { id: 'm_start', x: 0, y: 600, w: 340, h: 120, kind: 'start' },
      ...makeStaircase('m_st1', 340, 600, 10, 36, 16, 1),
      { id: 'm_p1', x: 700, y: 440, w: 400, h: 70, kind: 'solid' },
      { id: 'm_mv1', x: 1165, y: 390, w: 145, h: 24, kind: 'moving', moveAxis: 'y', moveRange: 58, moveSpeed: 1.55, movePhase: 0.5 },
      { id: 'm_cp1', x: 1365, y: 340, w: 335, h: 75, kind: 'solid' },
      { id: 'm_cr1', x: 1760, y: 330, w: 104, h: 24, kind: 'crumble' },
      { id: 'm_cr2', x: 1905, y: 315, w: 104, h: 24, kind: 'crumble' },
      { id: 'm_cliff_base', x: 2050, y: 310, w: 350, h: 80, kind: 'solid' },
      { id: 'm_cliff_top', x: 2290, y: 120, w: 435, h: 46, kind: 'solid' },
      { id: 'm_cp2', x: 2800, y: 140, w: 555, h: 65, kind: 'solid' },
      ...makeStaircase('m_st2', 3350, 140, 11, 36, 16, 1),
      { id: 'm_ridge', x: 3746, y: -36, w: 365, h: 55, kind: 'solid' },
      { id: 'm_finish', x: 4220, y: -80, w: 400, h: 120, kind: 'finish' },
    ],
    ladders: [
      { id: 'm_lad1', x: 2315, y: 120, w: 48, h: 190 },
      { id: 'm_lad2', x: 2110, y: 120, w: 48, h: 190 },
    ],
    trampolines: [
      { id: 'm_tr1', x: 1620, y: 340, w: 62, power: 830 },
      { id: 'm_tr2', x: 2635, y: 120, w: 62, power: 790 },
      { id: 'm_tr3', x: 4020, y: -36, w: 68, power: 900 },
    ],
    pendulums: [
      { id: 'm_pen1', pivotX: 890, pivotY: 185, length: 210, radius: 25, maxAngle: 0.78, speed: 1.9, phase: 0 },
      { id: 'm_pen2', pivotX: 2990, pivotY: -120, length: 214, radius: 25, maxAngle: 0.8, speed: 2.05, phase: 0 },
      { id: 'm_pen3', pivotX: 3190, pivotY: -120, length: 214, radius: 25, maxAngle: 0.8, speed: 2.05, phase: 3.14 },
    ],
    sweepers: [
      { id: 'm_sw1', cx: 2510, cy: 62, armLength: 68, speed: 2.0, phase: 0.4, doubleBar: true },
      { id: 'm_sw2', cx: 3890, cy: -94, armLength: 66, speed: -2.05, phase: 1.0, doubleBar: true },
    ],
    punchers: [
      { id: 'm_pu1', x: 1470, y: 304, dir: 1, reach: 84, period: 3.0, phase: 0.2 },
      { id: 'm_pu2', x: 2390, y: 84, dir: 1, reach: 84, period: 2.9, phase: 1.1 },
    ],
    barrelSpawners: [
      { id: 'm_bs1', x: 720, y: 405, dir: -1, interval: 4.5, phase: 0.4, speed: 150 },
      { id: 'm_bs2', x: 3760, y: -68, dir: -1, interval: 4.0, phase: 0.2, speed: 160 },
    ],
    checkpoints: [
      { id: 'm_cp1', x: 1430, y: 340 },
      { id: 'm_cp2', x: 2850, y: 140 },
    ],
  },
];

export function getCourseById(id: string): CourseDef {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}
