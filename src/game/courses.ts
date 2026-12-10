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
  // COURSE 1: SKYLINE MARATHON (~8,200px long, 4 checkpoints!)
  // =========================================================================
  {
    id: 'skyline',
    nameEn: 'Skyline Marathon',
    descEn: 'Long sunlit parkour with grand stairs, ladders, hammers & sky jumps',
    difficulty: 1,
    theme: 'skyline',
    spawnX: 90,
    spawnY: 460,
    finishX: 8220,
    finishY: 120,
    fallLimitY: 940,
    platforms: [
      // Zone 1: Start & Grand Stairs
      { id: 's1_start', x: 0, y: 520, w: 420, h: 120, kind: 'start' },
      ...makeStaircase('s1_st1', 420, 520, 6, 36, 16, 1),
      { id: 's1_p2', x: 636, y: 424, w: 480, h: 80, kind: 'solid' },
      { id: 's1_p3', x: 1215, y: 424, w: 380, h: 70, kind: 'solid' },
      { id: 's1_boost1', x: 1680, y: 440, w: 300, h: 48, kind: 'boost', boostDir: 1 },

      // Zone 2: Checkpoint 1 & Sky Ladder Tower
      { id: 's1_cp1_plat', x: 2055, y: 460, w: 360, h: 90, kind: 'solid' },
      { id: 's1_tower_top', x: 2295, y: 280, w: 400, h: 40, kind: 'solid' },
      { id: 's1_cr1', x: 2745, y: 290, w: 112, h: 24, kind: 'crumble' },
      { id: 's1_cr2', x: 2890, y: 290, w: 112, h: 24, kind: 'crumble' },
      { id: 's1_cr3', x: 3035, y: 290, w: 112, h: 24, kind: 'crumble' },
      { id: 's1_safety', x: 2745, y: 495, w: 390, h: 40, kind: 'solid' },

      // Zone 3: Checkpoint 2 & Barrel Staircase
      { id: 's1_cp2_plat', x: 3190, y: 310, w: 280, h: 80, kind: 'solid' },
      ...makeStaircase('s1_st2', 3470, 310, 8, 38, 16, 1),
      { id: 's1_runway1', x: 3774, y: 182, w: 420, h: 60, kind: 'solid' },
      // Downward sprint stairs!
      ...makeDownStairs('s1_dst1', 4194, 198, 7, 38, 18),
      { id: 's1_boost2', x: 4460, y: 324, w: 340, h: 48, kind: 'boost', boostDir: 1 },

      // Zone 4: Checkpoint 3 & Double Pendulum Arena
      { id: 's1_cp3_plat', x: 4880, y: 340, w: 580, h: 80, kind: 'solid' },
      { id: 's1_mv1', x: 5545, y: 315, w: 155, h: 24, kind: 'moving', moveAxis: 'y', moveRange: 48, moveSpeed: 1.5, movePhase: 0 },
      { id: 's1_p4', x: 5775, y: 290, w: 440, h: 70, kind: 'solid' },
      { id: 's1_cr4', x: 6270, y: 290, w: 112, h: 24, kind: 'crumble' },
      { id: 's1_cr5', x: 6420, y: 275, w: 112, h: 24, kind: 'crumble' },

      // Zone 5: Checkpoint 4 & Final Grand Staircase + Victory Sprint
      { id: 's1_cp4_plat', x: 6585, y: 300, w: 330, h: 85, kind: 'solid' },
      ...makeStaircase('s1_st3', 6915, 300, 10, 38, 16, 1),
      { id: 's1_final_deck', x: 7295, y: 140, w: 460, h: 60, kind: 'solid' },
      { id: 's1_boost3', x: 7755, y: 140, w: 290, h: 48, kind: 'boost', boostDir: 1 },
      { id: 's1_finish', x: 8140, y: 120, w: 400, h: 120, kind: 'finish' },
    ],
    ladders: [
      { id: 's1_lad1', x: 2320, y: 280, w: 48, h: 180 },
      { id: 's1_lad2', x: 3205, y: 310, w: 48, h: 185 },
      { id: 's1_lad3', x: 6605, y: 300, w: 48, h: 195 },
    ],
    trampolines: [
      { id: 's1_tr1', x: 1515, y: 424, w: 66, power: 830 },
      { id: 's1_tr2', x: 2900, y: 495, w: 74, power: 890 },
      { id: 's1_tr3', x: 4725, y: 324, w: 66, power: 810 },
      { id: 's1_tr4', x: 6135, y: 290, w: 64, power: 810 },
      { id: 's1_tr5', x: 7970, y: 140, w: 66, power: 820 },
    ],
    pendulums: [
      { id: 's1_pen1', pivotX: 860, pivotY: 165, length: 214, radius: 24, maxAngle: 0.78, speed: 1.85, phase: 0 },
      { id: 's1_pen2', pivotX: 2560, pivotY: 40, length: 200, radius: 24, maxAngle: 0.72, speed: 2.0, phase: 1.5 },
      { id: 's1_pen3', pivotX: 3980, pivotY: -65, length: 204, radius: 24, maxAngle: 0.75, speed: 2.0, phase: 0.7 },
      { id: 's1_pen4', pivotX: 5090, pivotY: 85, length: 212, radius: 25, maxAngle: 0.78, speed: 1.9, phase: 0 },
      { id: 's1_pen5', pivotX: 5310, pivotY: 85, length: 212, radius: 25, maxAngle: 0.78, speed: 1.9, phase: 3.1 },
      { id: 's1_pen6', pivotX: 7540, pivotY: -115, length: 212, radius: 25, maxAngle: 0.78, speed: 2.05, phase: 1.1 },
    ],
    sweepers: [
      { id: 's1_sw1', cx: 1390, cy: 365, armLength: 68, speed: 1.75, phase: 0, doubleBar: true },
      { id: 's1_sw2', cx: 5980, cy: 230, armLength: 68, speed: -1.85, phase: 0.8, doubleBar: true },
    ],
    punchers: [
      { id: 's1_pu1', x: 2410, y: 245, dir: 1, reach: 82, period: 3.3, phase: 0.4 },
      { id: 's1_pu2', x: 3825, y: 148, dir: 1, reach: 82, period: 3.1, phase: 1.1 },
      { id: 's1_pu3', x: 5835, y: 255, dir: 1, reach: 82, period: 3.0, phase: 0.3 },
      { id: 's1_pu4', x: 7360, y: 105, dir: 1, reach: 82, period: 2.9, phase: 0.9 },
    ],
    barrelSpawners: [
      { id: 's1_bs1', x: 3790, y: 150, dir: -1, interval: 4.3, phase: 0.5, speed: 150 },
      { id: 's1_bs2', x: 7310, y: 105, dir: -1, interval: 4.2, phase: 0.2, speed: 155 },
    ],
    checkpoints: [
      { id: 's1_cp1', x: 2160, y: 460 },
      { id: 's1_cp2', x: 3280, y: 310 },
      { id: 's1_cp3', x: 4930, y: 340 },
      { id: 's1_cp4', x: 6680, y: 300 },
    ],
  },

  // =========================================================================
  // COURSE 2: FACTORY FRENZY (~8,600px long, 4 checkpoints!)
  // =========================================================================
  {
    id: 'factory',
    nameEn: 'Factory Frenzy',
    descEn: 'Turbo conveyor belts, boxing glove alleys, tall lifts & barrel chutes',
    difficulty: 2,
    theme: 'factory',
    spawnX: 90,
    spawnY: 460,
    finishX: 8580,
    finishY: 180,
    fallLimitY: 960,
    platforms: [
      // Zone 1: Turbo Launch & Sweeper Deck
      { id: 'f_start', x: 0, y: 520, w: 400, h: 120, kind: 'start' },
      { id: 'f_b1', x: 400, y: 520, w: 360, h: 52, kind: 'boost', boostDir: 1 },
      { id: 'f_p1', x: 850, y: 470, w: 480, h: 65, kind: 'solid' },
      { id: 'f_mv1', x: 1440, y: 450, w: 155, h: 24, kind: 'moving', moveAxis: 'x', moveRange: 72, moveSpeed: 1.45, movePhase: 0 },

      // Zone 2: Checkpoint 1 & Twin-Ladder Factory Tower
      { id: 'f_cp1', x: 1685, y: 450, w: 330, h: 90, kind: 'solid' },
      { id: 'f_mid_tier', x: 1910, y: 270, w: 315, h: 36, kind: 'solid' },
      { id: 'f_top_tier', x: 2110, y: 120, w: 325, h: 36, kind: 'solid' },
      ...makeDownStairs('f_dst1', 2435, 136, 7, 36, 18),
      { id: 'f_b2', x: 2687, y: 262, w: 340, h: 48, kind: 'boost', boostDir: 1 },
      { id: 'f_cr1', x: 3095, y: 270, w: 108, h: 24, kind: 'crumble' },
      { id: 'f_cr2', x: 3245, y: 255, w: 108, h: 24, kind: 'crumble' },
      { id: 'f_cr3', x: 3395, y: 270, w: 108, h: 24, kind: 'crumble' },

      // Zone 3: Checkpoint 2 & Boxing Glove Alley
      { id: 'f_cp2', x: 3550, y: 310, w: 510, h: 70, kind: 'solid' },
      ...makeStaircase('f_st2', 4060, 310, 6, 36, 15, 1),
      { id: 'f_b3', x: 4276, y: 220, w: 340, h: 48, kind: 'boost', boostDir: 1 },
      { id: 'f_p2', x: 4700, y: 240, w: 460, h: 65, kind: 'solid' },

      // Zone 4: Checkpoint 3 & Moving Sky Shuttles + Ladder Ascent
      { id: 'f_cp3', x: 5250, y: 280, w: 320, h: 80, kind: 'solid' },
      { id: 'f_mv2', x: 5665, y: 265, w: 155, h: 24, kind: 'moving', moveAxis: 'x', moveRange: 75, moveSpeed: 1.5, movePhase: 0.4 },
      { id: 'f_mv3', x: 5980, y: 240, w: 155, h: 24, kind: 'moving', moveAxis: 'y', moveRange: 55, moveSpeed: 1.6, movePhase: 1.4 },
      { id: 'f_p3', x: 6220, y: 260, w: 460, h: 70, kind: 'solid' },
      { id: 'f_tower2', x: 6540, y: 90, w: 380, h: 40, kind: 'solid' },

      // Zone 5: Checkpoint 4 & Final Conveyor Gauntlet
      { id: 'f_cp4', x: 7000, y: 140, w: 350, h: 70, kind: 'solid' },
      ...makeDownStairs('f_dst2', 7350, 156, 6, 36, 16),
      { id: 'f_b4', x: 7566, y: 252, w: 400, h: 48, kind: 'boost', boostDir: 1 },
      { id: 'f_p4', x: 8055, y: 210, w: 380, h: 60, kind: 'solid' },
      { id: 'f_finish', x: 8510, y: 180, w: 420, h: 120, kind: 'finish' },
    ],
    ladders: [
      { id: 'f_lad1', x: 1935, y: 270, w: 48, h: 180 },
      { id: 'f_lad2', x: 2140, y: 120, w: 48, h: 150 },
      { id: 'f_lad3', x: 6565, y: 90, w: 48, h: 170 },
    ],
    trampolines: [
      { id: 'f_tr1', x: 675, y: 520, w: 64, power: 820 },
      { id: 'f_tr2', x: 2945, y: 262, w: 64, power: 810 },
      { id: 'f_tr3', x: 4545, y: 220, w: 64, power: 800 },
      { id: 'f_tr4', x: 7885, y: 252, w: 66, power: 840 },
      { id: 'f_tr5', x: 8360, y: 210, w: 64, power: 800 },
    ],
    pendulums: [
      { id: 'f_pen1', pivotX: 2275, pivotY: -120, length: 198, radius: 24, maxAngle: 0.74, speed: 2.0, phase: 0.4 },
      { id: 'f_pen2', pivotX: 3810, pivotY: 50, length: 212, radius: 25, maxAngle: 0.78, speed: 2.1, phase: 1.7 },
      { id: 'f_pen3', pivotX: 6760, pivotY: -150, length: 200, radius: 24, maxAngle: 0.76, speed: 2.05, phase: 0.6 },
      { id: 'f_pen4', pivotX: 8230, pivotY: -45, length: 210, radius: 25, maxAngle: 0.78, speed: 2.1, phase: 1.3 },
    ],
    sweepers: [
      { id: 'f_sw1', cx: 1030, cy: 410, armLength: 66, speed: 1.9, phase: 0, doubleBar: true },
      { id: 'f_sw2', cx: 1215, cy: 410, armLength: 64, speed: -1.8, phase: 1.2, doubleBar: true },
      { id: 'f_sw3', cx: 4920, cy: 182, armLength: 68, speed: 1.95, phase: 0.5, doubleBar: true },
      { id: 'f_sw4', cx: 6410, cy: 202, armLength: 66, speed: -1.9, phase: 0.2, doubleBar: true },
    ],
    punchers: [
      { id: 'f_pu1', x: 2005, y: 235, dir: 1, reach: 84, period: 3.0, phase: 0 },
      { id: 'f_pu2', x: 3640, y: 274, dir: 1, reach: 86, period: 2.9, phase: 0.5 },
      { id: 'f_pu3', x: 3960, y: 274, dir: -1, reach: 86, period: 3.1, phase: 1.4 },
      { id: 'f_pu4', x: 7160, y: 105, dir: 1, reach: 86, period: 2.8, phase: 0.7 },
    ],
    barrelSpawners: [
      { id: 'f_bs1', x: 2450, y: 100, dir: 1, interval: 4.1, phase: 0.3, speed: 165 },
      { id: 'f_bs2', x: 7365, y: 120, dir: 1, interval: 4.0, phase: 0.8, speed: 170 },
    ],
    checkpoints: [
      { id: 'f_cp1', x: 1765, y: 450 },
      { id: 'f_cp2', x: 3590, y: 310 },
      { id: 'f_cp3', x: 5320, y: 280 },
      { id: 'f_cp4', x: 7060, y: 140 },
    ],
  },

  // =========================================================================
  // COURSE 3: MEGA SUMMIT (~9,300px ultra-long mountain marathon, 5 checkpoints!)
  // =========================================================================
  {
    id: 'summit',
    nameEn: 'Mega Summit',
    descEn: 'Epic marathon climb with massive stairs, canyons, ladders & summit crown',
    difficulty: 3,
    theme: 'summit',
    spawnX: 90,
    spawnY: 540,
    finishX: 9240,
    finishY: -260,
    fallLimitY: 980,
    platforms: [
      // Zone 1: Base Camp & 10-Step Giant Staircase
      { id: 'm_start', x: 0, y: 600, w: 380, h: 120, kind: 'start' },
      ...makeStaircase('m_st1', 380, 600, 10, 36, 16, 1),
      { id: 'm_p1', x: 740, y: 440, w: 410, h: 70, kind: 'solid' },
      { id: 'm_mv1', x: 1215, y: 390, w: 150, h: 24, kind: 'moving', moveAxis: 'y', moveRange: 56, moveSpeed: 1.55, movePhase: 0.5 },

      // Zone 2: Checkpoint 1 & Crumble Canyon + Cliff Ladders
      { id: 'm_cp1', x: 1420, y: 340, w: 340, h: 75, kind: 'solid' },
      { id: 'm_cr1', x: 1815, y: 330, w: 108, h: 24, kind: 'crumble' },
      { id: 'm_cr2', x: 1965, y: 315, w: 108, h: 24, kind: 'crumble' },
      { id: 'm_cliff_base', x: 2115, y: 310, w: 355, h: 80, kind: 'solid' },
      { id: 'm_cliff_top', x: 2350, y: 120, w: 440, h: 46, kind: 'solid' },

      // Zone 3: Checkpoint 2 & Double Hammer Ridge + 11-Step Stairs
      { id: 'm_cp2', x: 2865, y: 140, w: 560, h: 65, kind: 'solid' },
      ...makeStaircase('m_st2', 3425, 140, 11, 36, 16, 1),
      { id: 'm_ridge1', x: 3821, y: -36, w: 410, h: 55, kind: 'solid' },
      { id: 'm_b1', x: 4231, y: -36, w: 320, h: 48, kind: 'boost', boostDir: 1 },

      // Zone 4: Checkpoint 3 & Alpine Valley Bounce
      { id: 'm_cp3', x: 4655, y: -20, w: 420, h: 65, kind: 'solid' },
      ...makeDownStairs('m_dst1', 5075, -4, 7, 36, 16),
      { id: 'm_valley', x: 5327, y: 108, w: 510, h: 70, kind: 'solid' },
      { id: 'm_mv2', x: 5920, y: 65, w: 155, h: 24, kind: 'moving', moveAxis: 'x', moveRange: 75, moveSpeed: 1.55, movePhase: 0 },

      // Zone 5: Checkpoint 4 & Twin Ladder Peak + Crumble Skybridge
      { id: 'm_cp4', x: 6180, y: 60, w: 360, h: 75, kind: 'solid' },
      { id: 'm_peak_mid', x: 6420, y: -120, w: 420, h: 46, kind: 'solid' },
      { id: 'm_cr3', x: 6900, y: -115, w: 108, h: 24, kind: 'crumble' },
      { id: 'm_cr4', x: 7050, y: -125, w: 108, h: 24, kind: 'crumble' },
      { id: 'm_cr5', x: 7200, y: -115, w: 108, h: 24, kind: 'crumble' },

      // Zone 6: Checkpoint 5 & Ultimate 12-Step Crown Ascent!
      { id: 'm_cp5', x: 7365, y: -90, w: 350, h: 75, kind: 'solid' },
      ...makeStaircase('m_st3', 7715, -90, 12, 36, 14, 1),
      { id: 'm_summit_run', x: 8147, y: -258, w: 460, h: 55, kind: 'solid' },
      { id: 'm_b2', x: 8607, y: -258, w: 310, h: 48, kind: 'boost', boostDir: 1 },
      { id: 'm_finish', x: 9140, y: -260, w: 440, h: 120, kind: 'finish' },
    ],
    ladders: [
      { id: 'm_lad1', x: 2375, y: 120, w: 48, h: 190 },
      { id: 'm_lad2', x: 2170, y: 120, w: 48, h: 190 },
      { id: 'm_lad3', x: 6445, y: -120, w: 48, h: 180 },
    ],
    trampolines: [
      { id: 'm_tr1', x: 1675, y: 340, w: 64, power: 830 },
      { id: 'm_tr2', x: 2700, y: 120, w: 64, power: 790 },
      { id: 'm_tr3', x: 4480, y: -36, w: 66, power: 830 },
      { id: 'm_tr4', x: 5765, y: 108, w: 66, power: 820 },
      { id: 'm_tr5', x: 8845, y: -258, w: 72, power: 910 },
    ],
    pendulums: [
      { id: 'm_pen1', pivotX: 930, pivotY: 185, length: 210, radius: 25, maxAngle: 0.78, speed: 1.9, phase: 0 },
      { id: 'm_pen2', pivotX: 3055, pivotY: -120, length: 214, radius: 25, maxAngle: 0.8, speed: 2.05, phase: 0 },
      { id: 'm_pen3', pivotX: 3255, pivotY: -120, length: 214, radius: 25, maxAngle: 0.8, speed: 2.05, phase: 3.14 },
      { id: 'm_pen4', pivotX: 5560, pivotY: -145, length: 210, radius: 25, maxAngle: 0.78, speed: 2.0, phase: 0.5 },
      { id: 'm_pen5', pivotX: 8390, pivotY: -510, length: 210, radius: 25, maxAngle: 0.78, speed: 2.05, phase: 1.2 },
    ],
    sweepers: [
      { id: 'm_sw1', cx: 2570, cy: 62, armLength: 68, speed: 2.0, phase: 0.4, doubleBar: true },
      { id: 'm_sw2', cx: 4020, cy: -94, armLength: 66, speed: -2.0, phase: 1.0, doubleBar: true },
      { id: 'm_sw3', cx: 6640, cy: -178, armLength: 66, speed: 1.95, phase: 0.3, doubleBar: true },
    ],
    punchers: [
      { id: 'm_pu1', x: 1525, y: 304, dir: 1, reach: 84, period: 3.0, phase: 0.2 },
      { id: 'm_pu2', x: 2450, y: 84, dir: 1, reach: 84, period: 2.9, phase: 1.1 },
      { id: 'm_pu3', x: 4820, y: -56, dir: 1, reach: 84, period: 3.0, phase: 0.6 },
      { id: 'm_pu4', x: 8220, y: -294, dir: 1, reach: 84, period: 2.8, phase: 0.4 },
    ],
    barrelSpawners: [
      { id: 'm_bs1', x: 760, y: 405, dir: -1, interval: 4.5, phase: 0.4, speed: 150 },
      { id: 'm_bs2', x: 3840, y: -68, dir: -1, interval: 4.2, phase: 0.2, speed: 155 },
      { id: 'm_bs3', x: 8165, y: -290, dir: -1, interval: 4.1, phase: 0.6, speed: 160 },
    ],
    checkpoints: [
      { id: 'm_cp1', x: 1480, y: 340 },
      { id: 'm_cp2', x: 2915, y: 140 },
      { id: 'm_cp3', x: 4720, y: -20 },
      { id: 'm_cp4', x: 6240, y: 60 },
      { id: 'm_cp5', x: 7420, y: -90 },
    ],
  },
];

export function getCourseById(id: string): CourseDef {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}
