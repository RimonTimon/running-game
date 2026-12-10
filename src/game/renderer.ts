import { getCourseById } from './courses.ts';
import {
  getPendulumState,
  getPlatformRect,
  getPuncherState,
  getSweeperTips,
  RACER_HALF_H,
} from './geometry.ts';
import type { CourseDef, GameEvent, RacerState, RaceWorld } from './types.ts';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  shape: 'circle' | 'star' | 'confetti' | 'spark';
  rot: number;
  vrot: number;
}

interface FloatingPop {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export class RaceRenderer {
  public camX = 240;
  public camY = 380;
  public camZoom = 1;
  public shake = 0;
  public hitstopTimer = 0;

  private particles: Particle[] = [];
  private pops: FloatingPop[] = [];
  private cachedSkyTheme = '';
  private cachedSkyH = 0;
  private cachedSkyGrad: CanvasGradient | null = null;
  private viewLeft = -500;
  private viewRight = 2000;
  private viewTop = -500;
  private viewBottom = 1500;

  public resetCamera(course: CourseDef) {
    this.camX = course.spawnX + 180;
    this.camY = course.spawnY - 40;
    this.camZoom = 1;
    this.shake = 0;
    this.hitstopTimer = 0;
    this.particles = [];
    this.pops = [];
  }

  public ingestEvents(events: GameEvent[], focusIds: Set<string>) {
    for (const evt of events) {
      const isFocus = !evt.racerId || focusIds.has(evt.racerId);
      if (evt.kind === 'jump') {
        this.spawnBurst(evt.x, evt.y, 6, '#FFFFFF', 'circle', 90);
      } else if (evt.kind === 'boing') {
        this.spawnBurst(evt.x, evt.y, 12, '#FB7185', 'spark', 220);
        if (evt.text) this.spawnPop(evt.x, evt.y - 18, evt.text, '#E11D48');
        if (isFocus) this.shake = Math.max(this.shake, 5);
      } else if (evt.kind === 'bonk' || evt.kind === 'tackle') {
        this.spawnBurst(evt.x, evt.y, 14, '#FACC15', 'star', 280);
        this.spawnBurst(evt.x, evt.y, 8, evt.color ?? '#FFFFFF', 'circle', 180);
        if (evt.text) this.spawnPop(evt.x, evt.y - 24, evt.text, '#EF4444');
        if (isFocus) {
          this.shake = Math.max(this.shake, 11 * (evt.intensity ?? 1));
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.048);
        }
      } else if (evt.kind === 'boost') {
        this.spawnBurst(evt.x, evt.y, 8, '#38BDF8', 'spark', 200);
      } else if (evt.kind === 'checkpoint') {
        this.spawnBurst(evt.x, evt.y, 20, '#10B981', 'confetti', 260);
        if (evt.text) this.spawnPop(evt.x, evt.y - 30, evt.text, '#059669');
      } else if (evt.kind === 'splash') {
        this.spawnBurst(evt.x, evt.y, 18, '#38BDF8', 'circle', 290);
      } else if (evt.kind === 'finish') {
        for (let i = 0; i < 42; i++) {
          const colors = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#EC4899'];
          this.spawnBurst(
            evt.x,
            evt.y - 30,
            1,
            colors[i % colors.length],
            'confetti',
            380
          );
        }
        if (evt.text) this.spawnPop(evt.x, evt.y - 50, evt.text, '#F59E0B');
        this.shake = Math.max(this.shake, 8);
      } else if (evt.kind === 'shoot') {
        this.spawnBurst(evt.x, evt.y, 7, '#FB923C', 'spark', 200);
        this.spawnBurst(evt.x, evt.y, 4, '#FEF08A', 'circle', 130);
        if (evt.text) this.spawnPop(evt.x, evt.y - 20, evt.text, '#F97316');
        if (isFocus) this.shake = Math.max(this.shake, 3);
      } else if (evt.kind === 'gun_unlock') {
        this.spawnBurst(evt.x, evt.y - 10, 14, '#FACC15', 'star', 240);
        this.spawnBurst(evt.x, evt.y - 10, 8, '#F97316', 'spark', 200);
        if (evt.text) this.spawnPop(evt.x, evt.y - 34, evt.text, '#EA580C');
      } else if (evt.kind === 'gun_hit') {
        this.spawnBurst(evt.x, evt.y, 18, '#FACC15', 'star', 310);
        this.spawnBurst(evt.x, evt.y, 10, '#38BDF8', 'spark', 250);
        this.spawnBurst(evt.x, evt.y, 6, evt.color ?? '#FB923C', 'circle', 180);
        if (evt.text) this.spawnPop(evt.x, evt.y - 28, evt.text, '#F97316');
        if (isFocus) {
          this.shake = Math.max(this.shake, 13);
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.056);
        }
      }
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    shape: Particle['shape'],
    speed: number
  ) {
    if (this.particles.length > 260) {
      this.particles.splice(0, count);
    }
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const mag = (0.35 + Math.random() * 0.85) * speed;
      const life = shape === 'confetti' ? 1.1 + Math.random() * 0.7 : 0.35 + Math.random() * 0.35;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * mag,
        vy: Math.sin(ang) * mag - (shape === 'confetti' ? 160 : 60),
        size: shape === 'confetti' ? 6 + Math.random() * 4 : 3.5 + Math.random() * 4,
        color,
        life,
        maxLife: life,
        shape,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
      });
    }
  }

  private spawnPop(x: number, y: number, text: string, color: string) {
    this.pops.push({
      x,
      y,
      vy: -62,
      text,
      color,
      life: 0.78,
      maxLife: 0.78,
    });
  }

  public updateEffects(dt: number) {
    this.shake = Math.max(0, this.shake - dt * 28);

    // O(1) swap-remove avoids array shift churn during heavy confetti bursts
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        const last = this.particles.length - 1;
        if (i !== last) this.particles[i] = this.particles[last];
        this.particles.pop();
        continue;
      }
      p.vy += (p.shape === 'confetti' ? 380 : 620) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    }

    for (let i = this.pops.length - 1; i >= 0; i--) {
      const pop = this.pops[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        const last = this.pops.length - 1;
        if (i !== last) this.pops[i] = this.pops[last];
        this.pops.pop();
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.94;
    }
  }

  public updateCamera(
    world: RaceWorld,
    focusIds: string[],
    viewportW: number,
    viewportH: number,
    dt: number,
    isTitleDemo: boolean
  ) {
    const targets = world.racers.filter((r) => focusIds.includes(r.id));
    let targetX = this.camX;
    let targetY = this.camY;
    // Guarantee generous world visibility on mobile portrait, mobile landscape, tablets & wide desktops
    const baseZoomW = viewportW / 860;
    const baseZoomH = viewportH / 540;
    const responsiveZoom = Math.min(1.08, Math.max(0.46, Math.min(baseZoomW, baseZoomH)));
    const leadX = Math.min(130, viewportW * 0.14 / responsiveZoom);
    let targetZoom = responsiveZoom;

    if (isTitleDemo && world.racers.length > 0) {
      const leader = [...world.racers].sort((a, b) => b.x - a.x)[0];
      targetX = leader.x + leadX * 0.85;
      targetY = leader.y - 24;
      targetZoom = Math.min(0.98, responsiveZoom);
    } else if (targets.length === 1) {
      const t = targets[0];
      targetX = t.x + leadX + t.vx * 0.16;
      targetY = t.y - 24;
      targetZoom = responsiveZoom;
    } else if (targets.length >= 2) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const t of targets) {
        if (t.x < minX) minX = t.x;
        if (t.x > maxX) maxX = t.x;
        if (t.y < minY) minY = t.y;
        if (t.y > maxY) maxY = t.y;
      }
      targetX = (minX + maxX) * 0.5 + 65;
      targetY = (minY + maxY) * 0.5 - 20;
      const spanX = Math.max(520, maxX - minX + 340);
      const spanY = Math.max(360, maxY - minY + 260);
      const zoomX = viewportW / spanX;
      const zoomY = viewportH / spanY;
      targetZoom = Math.max(0.44, Math.min(responsiveZoom, Math.min(zoomX, zoomY)));
    }

    const smooth = 1 - Math.exp(-dt * 6.5);
    this.camX += (targetX - this.camX) * smooth;
    this.camY += (targetY - this.camY) * smooth;
    this.camZoom += (targetZoom - this.camZoom) * (1 - Math.exp(-dt * 4.5));
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    world: RaceWorld,
    localPlayerIds: Set<string>
  ) {
    const course = getCourseById(world.courseId);

    // Compute world-space frustum bounds for culling off-screen geometry
    const halfW = (width * 0.5) / this.camZoom + 180;
    const halfH = (height * 0.52) / this.camZoom + 180;
    this.viewLeft = this.camX - halfW;
    this.viewRight = this.camX + halfW;
    this.viewTop = this.camY - halfH;
    this.viewBottom = this.camY + halfH;

    // 1. Sky & Parallax Backdrop
    this.drawSkyAndParallax(ctx, width, height, course, world.time);

    // 2. World Camera Transform
    ctx.save();
    const shakeX = this.shake > 0.2 ? (Math.random() - 0.5) * this.shake * 1.8 : 0;
    const shakeY = this.shake > 0.2 ? (Math.random() - 0.5) * this.shake * 1.8 : 0;

    ctx.translate(width * 0.5 + shakeX, height * 0.52 + shakeY);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    // 3. Platforms & Stairs
    this.drawPlatforms(ctx, course, world);

    // 4. Ladders
    this.drawLadders(ctx, course, world.time);

    // 5. Trampolines
    this.drawTrampolines(ctx, course, world);

    // 6. Checkpoints & Grand Finish Arch
    this.drawCheckpointsAndFinish(ctx, course, world, localPlayerIds);

    // 7. Obstacles (Pendulums, Sweepers, Punchers, Barrels)
    this.drawObstacles(ctx, course, world);

    // 8. Stickman Racers (bots first, local humans on top so never obscured)
    let leaderId: string | null = null;
    if (world.phase === 'racing' && world.racers.length > 1) {
      let bestX = -Infinity;
      for (const r of world.racers) {
        if (!r.finished && r.x > bestX) {
          bestX = r.x;
          leaderId = r.id;
        }
      }
    }
    const sortedRacers = [...world.racers].sort((a, b) => {
      const aLoc = localPlayerIds.has(a.id) ? 1 : 0;
      const bLoc = localPlayerIds.has(b.id) ? 1 : 0;
      return aLoc - bLoc;
    });
    for (const r of sortedRacers) {
      this.drawStickman(ctx, r, world.time, localPlayerIds.has(r.id), r.id === leaderId);
    }

    // 8.5 Blaster Bolts
    this.drawBullets(ctx, world);

    // 9. Particles & Comic Popups
    this.drawParticles(ctx);
    this.drawPops(ctx);

    // 10. Hazard Water / Abyss Wave Strip
    this.drawHazardWater(ctx, course, world.time);

    ctx.restore();
  }

  private drawSkyAndParallax(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    course: CourseDef,
    time: number
  ) {
    if (this.cachedSkyTheme !== course.theme || this.cachedSkyH !== h || !this.cachedSkyGrad) {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      if (course.theme === 'factory') {
        grad.addColorStop(0, '#EA580C');
        grad.addColorStop(0.55, '#FDBA74');
        grad.addColorStop(1, '#FEF3C7');
      } else if (course.theme === 'summit') {
        grad.addColorStop(0, '#1D4ED8');
        grad.addColorStop(0.55, '#60A5FA');
        grad.addColorStop(1, '#E0F2FE');
      } else {
        grad.addColorStop(0, '#0284C7');
        grad.addColorStop(0.58, '#7DD3FC');
        grad.addColorStop(1, '#FEF9C3');
      }
      this.cachedSkyTheme = course.theme;
      this.cachedSkyH = h;
      this.cachedSkyGrad = grad;
    }
    ctx.fillStyle = this.cachedSkyGrad;
    ctx.fillRect(0, 0, w, h);

    // Sun glow
    ctx.save();
    const sunX = w * 0.78 - this.camX * 0.015;
    const sunY = h * 0.2;
    ctx.fillStyle = course.theme === 'factory' ? 'rgba(255, 247, 237, 0.55)' : 'rgba(255, 255, 240, 0.5)';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 64, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Soft layered clouds (parallax 0.08)
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    const cloudSpan = w + 420;
    for (let i = 0; i < 8; i++) {
      const baseX = i * 260 - this.camX * 0.08 + time * (6 + (i % 3) * 3);
      const cx = ((baseX % cloudSpan) + cloudSpan) % cloudSpan - 200;
      const cy = 70 + (i % 4) * 56;
      const s = 0.8 + (i % 3) * 0.28;
      ctx.beginPath();
      ctx.arc(cx, cy, 28 * s, 0, Math.PI * 2);
      ctx.arc(cx + 26 * s, cy - 8 * s, 32 * s, 0, Math.PI * 2);
      ctx.arc(cx + 56 * s, cy, 24 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Distant silhouette layer (mountains / skyline / factory gears)
    ctx.save();
    const paraX = -this.camX * 0.16;
    if (course.theme === 'summit') {
      ctx.fillStyle = 'rgba(30, 58, 138, 0.24)';
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = -2; i < 16; i++) {
        const px = paraX % 320 + i * 240;
        const peakH = 190 + ((i * 73) & 127);
        ctx.lineTo(px, h - peakH);
        ctx.lineTo(px + 120, h - 80);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    } else if (course.theme === 'factory') {
      ctx.fillStyle = 'rgba(124, 45, 18, 0.20)';
      for (let i = -1; i < 12; i++) {
        const bx = ((paraX + i * 210) % (w + 420) + (w + 420)) % (w + 420) - 180;
        const bh = 140 + (i % 3) * 65;
        ctx.fillRect(bx, h - bh, 110, bh);
        // Smokestack
        ctx.fillRect(bx + 18, h - bh - 48, 22, 48);
      }
    } else {
      ctx.fillStyle = 'rgba(12, 74, 110, 0.16)';
      for (let i = -1; i < 14; i++) {
        const bx = ((paraX + i * 160) % (w + 320) + (w + 320)) % (w + 320) - 140;
        const bh = 110 + ((i * 53) % 140);
        ctx.fillRect(bx, h - bh, 96, bh);
      }
    }
    ctx.restore();

    // Festive swaying stadium bunting flags at top
    ctx.save();
    const flagColors = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#F43F5E'];
    const ropeOffset = -(this.camX * 0.25) % 420;
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.35)';
    ctx.lineWidth = 2;
    for (let s = -1; s < Math.ceil(w / 420) + 2; s++) {
      const x0 = ropeOffset + s * 420;
      const x1 = x0 + 420;
      const sag = 34 + Math.sin(time * 1.6 + s) * 4;
      ctx.beginPath();
      ctx.moveTo(x0, 8);
      ctx.quadraticCurveTo((x0 + x1) * 0.5, 8 + sag, x1, 8);
      ctx.stroke();

      for (let f = 1; f <= 7; f++) {
        const t = f / 8;
        const fx = x0 + (x1 - x0) * t;
        const fy = 8 + 2 * (1 - t) * t * sag;
        ctx.fillStyle = flagColors[(f + s + 10) % flagColors.length];
        ctx.beginPath();
        ctx.moveTo(fx - 9, fy);
        ctx.lineTo(fx + 9, fy);
        ctx.lineTo(fx + Math.sin(time * 3 + f) * 3, fy + 18);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawPlatforms(ctx: CanvasRenderingContext2D, course: CourseDef, world: RaceWorld) {
    for (const p of course.platforms) {
      const rect = getPlatformRect(p, world);
      if (
        rect.x + rect.w < this.viewLeft ||
        rect.x > this.viewRight ||
        rect.y + rect.h < this.viewTop ||
        rect.y > this.viewBottom
      ) {
        continue;
      }

      // Ghost outline for vanished crumbling tiles
      if (!rect.active && p.kind === 'crumble') {
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x, p.y, p.w, p.h);
        ctx.restore();
        continue;
      }

      let drawX = rect.x;
      let drawY = rect.y;
      if (p.kind === 'crumble') {
        const cr = world.crumbles[p.id];
        if (cr && cr.state === 'shaking') {
          drawX += (Math.random() - 0.5) * 6;
          drawY += (Math.random() - 0.5) * 4;
        }
      }

      ctx.save();

      // Drop shadow for grounded depth
      ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
      ctx.fillRect(drawX + 5, drawY + 6, rect.w, rect.h);

      if (p.kind === 'stair') {
        // Concrete bleacher step with crisp safety-yellow lip
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(drawX, drawY, rect.w, rect.h);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(drawX, drawY + 12, rect.w, rect.h - 12);
        // Yellow grip strip on step nose
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(drawX, drawY, rect.w, 6);
      } else if (p.kind === 'boost') {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(drawX, drawY, rect.w, rect.h);
        // Animated glowing cyan chevrons
        ctx.save();
        ctx.beginPath();
        ctx.rect(drawX, drawY, rect.w, rect.h);
        ctx.clip();
        ctx.fillStyle = '#0EA5E9';
        ctx.fillRect(drawX, drawY, rect.w, 10);
        const shift = ((world.time * 130 * rect.boostDir) % 28 + 28) % 28;
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3.5;
        for (let cx = drawX - 28 + shift; cx < drawX + rect.w + 28; cx += 28) {
          ctx.beginPath();
          const dir = rect.boostDir;
          ctx.moveTo(cx - 6 * dir, drawY + 16);
          ctx.lineTo(cx + 6 * dir, drawY + 26);
          ctx.lineTo(cx - 6 * dir, drawY + 36);
          ctx.stroke();
        }
        ctx.restore();
      } else if (p.kind === 'crumble') {
        const cr = world.crumbles[p.id];
        ctx.fillStyle = cr?.state === 'shaking' ? '#FB923C' : '#F59E0B';
        ctx.fillRect(drawX, drawY, rect.w, rect.h);
        // Cracks across crumbling slab
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(drawX + rect.w * 0.3, drawY);
        ctx.lineTo(drawX + rect.w * 0.42, drawY + 12);
        ctx.lineTo(drawX + rect.w * 0.34, drawY + rect.h);
        ctx.moveTo(drawX + rect.w * 0.72, drawY);
        ctx.lineTo(drawX + rect.w * 0.64, drawY + 14);
        ctx.stroke();
      } else if (p.kind === 'moving') {
        ctx.fillStyle = '#334155';
        ctx.fillRect(drawX, drawY, rect.w, rect.h);
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(drawX, drawY, rect.w, 7);
        // Bolts
        ctx.fillStyle = '#94A3B8';
        ctx.beginPath();
        ctx.arc(drawX + 10, drawY + 15, 3, 0, Math.PI * 2);
        ctx.arc(drawX + rect.w - 10, drawY + 15, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'finish') {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(drawX, drawY, rect.w, rect.h);
        // Checkered top border
        const sq = 16;
        for (let i = 0; i < Math.ceil(rect.w / sq); i++) {
          ctx.fillStyle = i % 2 === 0 ? '#0F172A' : '#FFFFFF';
          ctx.fillRect(drawX + i * sq, drawY, Math.min(sq, rect.w - i * sq), 12);
        }
      } else {
        // Solid / Start course beam
        ctx.fillStyle = course.theme === 'factory' ? '#475569' : '#F1F5F9';
        ctx.fillRect(drawX, drawY, rect.w, rect.h);
        // Top running track turf/trim
        ctx.fillStyle =
          p.kind === 'start'
            ? '#2563EB'
            : course.theme === 'factory'
            ? '#F97316'
            : course.theme === 'summit'
            ? '#0EA5E9'
            : '#10B981';
        ctx.fillRect(drawX, drawY, rect.w, 11);

        // Industrial truss lines inside deeper platforms
        if (rect.h >= 55) {
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
          ctx.lineWidth = 2;
          for (let tx = drawX + 20; tx < drawX + rect.w - 20; tx += 52) {
            ctx.beginPath();
            ctx.moveTo(tx, drawY + 14);
            ctx.lineTo(tx + 26, drawY + rect.h - 6);
            ctx.lineTo(tx + 52, drawY + 14);
            ctx.stroke();
          }
        }
      }

      // Crisp dark ink outline
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(drawX, drawY, rect.w, rect.h);
      ctx.restore();
    }
  }

  private drawLadders(ctx: CanvasRenderingContext2D, course: CourseDef, time: number) {
    for (const lad of course.ladders) {
      if (lad.x + lad.w < this.viewLeft || lad.x > this.viewRight) continue;
      ctx.save();
      const leftX = lad.x + 6;
      const rightX = lad.x + lad.w - 6;

      // Subtle climb-guide glow chevron
      const bob = Math.sin(time * 4.5) * 4;
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
      ctx.lineWidth = 2.5;
      const midX = lad.x + lad.w * 0.5;
      const arrowY = lad.y + lad.h * 0.5 + bob;
      ctx.beginPath();
      ctx.moveTo(midX - 7, arrowY + 4);
      ctx.lineTo(midX, arrowY - 4);
      ctx.lineTo(midX + 7, arrowY + 4);
      ctx.stroke();

      // Rungs
      for (let ry = lad.y + 12; ry < lad.y + lad.h - 4; ry += 18) {
        ctx.fillStyle = '#FDE047';
        ctx.fillRect(leftX, ry - 3, rightX - leftX, 6);
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 2;
        ctx.strokeRect(leftX, ry - 3, rightX - leftX, 6);
      }

      // Side rails
      for (const rx of [leftX - 4, rightX - 2]) {
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(rx, lad.y - 4, 7, lad.h + 8);
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx, lad.y - 4, 7, lad.h + 8);
      }
      ctx.restore();
    }
  }

  private drawTrampolines(ctx: CanvasRenderingContext2D, course: CourseDef, world: RaceWorld) {
    for (const tr of course.trampolines) {
      if (tr.x + tr.w < this.viewLeft || tr.x > this.viewRight) continue;
      const rt = world.trampolines[tr.id];
      const comp = rt ? rt.compress : 0;
      const padH = 11;
      const springH = 14 - comp * 8;
      const topY = tr.y - springH - padH;

      ctx.save();
      // Coiled spring zig-zag
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const cx = tr.x + tr.w * 0.5;
      ctx.moveTo(cx - 14, tr.y);
      ctx.lineTo(cx + 14, tr.y - springH * 0.35);
      ctx.lineTo(cx - 14, tr.y - springH * 0.7);
      ctx.lineTo(cx + 14, topY + padH);
      ctx.stroke();

      // Bounce pad
      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.roundRect(tr.x, topY, tr.w, padH, 5);
      ctx.fill();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // White center stripe
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(tr.x + tr.w * 0.22, topY + 2, tr.w * 0.56, 3);
      ctx.restore();
    }
  }

  private drawCheckpointsAndFinish(
    ctx: CanvasRenderingContext2D,
    course: CourseDef,
    world: RaceWorld,
    localPlayerIds: Set<string>
  ) {
    // Check highest checkpoint reached by local player (or leader in demo)
    let bestCp = -1;
    for (const r of world.racers) {
      if (localPlayerIds.size === 0 || localPlayerIds.has(r.id)) {
        if (r.checkpointIndex > bestCp) bestCp = r.checkpointIndex;
      }
    }

    course.checkpoints.forEach((cp, idx) => {
      const active = idx <= bestCp;
      ctx.save();
      // Pole
      ctx.fillStyle = '#334155';
      ctx.fillRect(cp.x - 3, cp.y - 78, 6, 78);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2;
      ctx.strokeRect(cp.x - 3, cp.y - 78, 6, 78);

      // Flag pennant
      const flutter = Math.sin(world.time * 7 + idx) * 4;
      ctx.fillStyle = active ? '#10B981' : '#94A3B8';
      ctx.beginPath();
      ctx.moveTo(cp.x + 3, cp.y - 76);
      ctx.lineTo(cp.x + 42, cp.y - 64 + flutter);
      ctx.lineTo(cp.x + 3, cp.y - 50);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Top finial ball
      ctx.fillStyle = active ? '#FACC15' : '#CBD5E1';
      ctx.beginPath();
      ctx.arc(cp.x, cp.y - 80, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Grand Finish Line Arch
    ctx.save();
    const fx = course.finishX;
    const fy = course.finishY;

    // Arch pillars
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(fx - 10, fy - 145, 14, 145);
    ctx.fillRect(fx + 64, fy - 145, 14, 145);

    // Checkered overhead banner
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(fx - 18, fy - 168, 104, 34);
    const sq = 13;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 8; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#0F172A' : '#FFFFFF';
        ctx.fillRect(fx - 18 + col * sq, fy - 168 + row * 17, sq, 17);
      }
    }
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 3;
    ctx.strokeRect(fx - 18, fy - 168, 104, 34);

    // Golden Crown icon atop arch
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(fx + 14, fy - 170);
    ctx.lineTo(fx + 18, fy - 194);
    ctx.lineTo(fx + 27, fy - 180);
    ctx.lineTo(fx + 34, fy - 198);
    ctx.lineTo(fx + 41, fy - 180);
    ctx.lineTo(fx + 50, fy - 194);
    ctx.lineTo(fx + 54, fy - 170);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Finish tape (intact until first winner crosses)
    if (world.finishOrder.length === 0) {
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(fx + 4, fy - 42);
      ctx.lineTo(fx + 64, fy - 42);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawObstacles(ctx: CanvasRenderingContext2D, course: CourseDef, world: RaceWorld) {
    // 1. Swinging Pendulums
    for (const pen of course.pendulums) {
      if (pen.pivotX + pen.length + pen.radius < this.viewLeft || pen.pivotX - pen.length - pen.radius > this.viewRight) {
        continue;
      }
      const st = getPendulumState(pen, world.time);
      ctx.save();

      // Subtle swing-arc telegraph
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.22)';
      ctx.setLineDash([7, 7]);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(
        pen.pivotX,
        pen.pivotY,
        pen.length,
        Math.PI * 0.5 - pen.maxAngle,
        Math.PI * 0.5 + pen.maxAngle
      );
      ctx.stroke();
      ctx.setLineDash([]);

      // Steel chain/rod
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(pen.pivotX, pen.pivotY);
      ctx.lineTo(st.bobX, st.bobY);
      ctx.stroke();

      // Pivot mount
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(pen.pivotX, pen.pivotY, 10, 0, Math.PI * 2);
      ctx.fill();

      // Heavy Wipeout wrecking ball bob
      ctx.translate(st.bobX, st.bobY);
      ctx.rotate(-st.angle);
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(0, 0, pen.radius, 0, Math.PI * 2);
      ctx.fill();
      // White hazard band
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-pen.radius + 3, -6, (pen.radius - 3) * 2, 12);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, pen.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Spinning Sweeper Bars
    for (const sw of course.sweepers) {
      if (sw.cx + sw.armLength + 20 < this.viewLeft || sw.cx - sw.armLength - 20 > this.viewRight) {
        continue;
      }
      const tips = getSweeperTips(sw, world.time);
      ctx.save();
      for (const tip of tips) {
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tip.x1, tip.y1);
        ctx.lineTo(tip.x2, tip.y2);
        ctx.stroke();

        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(tip.x1, tip.y1);
        ctx.lineTo(tip.x2, tip.y2);
        ctx.stroke();

        // Red padded bumper cap at tip
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(tip.x2, tip.y2, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Motorized center hub
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(sw.cx, sw.cy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.arc(sw.cx, sw.cy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Boxing Glove Punchers
    for (const pu of course.punchers) {
      if (pu.x + pu.reach + 40 < this.viewLeft || pu.x - pu.reach - 40 > this.viewRight) {
        continue;
      }
      const ps = getPuncherState(pu, world.time);
      const jitterY = ps.telegraph > 0 ? Math.sin(world.time * 58) * 3.5 * ps.telegraph : 0;

      ctx.save();
      // Mount housing
      ctx.fillStyle = '#334155';
      ctx.fillRect(pu.x - 14, pu.y - 16, 28, 32);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(pu.x - 14, pu.y - 16, 28, 32);

      // Accordion spring arm
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      const coils = 5;
      const dx = ps.headX - pu.x;
      ctx.moveTo(pu.x, pu.y);
      for (let i = 1; i <= coils; i++) {
        const t = i / (coils + 1);
        const sy = pu.y + (i % 2 === 0 ? -9 : 9);
        ctx.lineTo(pu.x + dx * t, sy + jitterY * 0.5);
      }
      ctx.lineTo(ps.headX, ps.headY + jitterY);
      ctx.stroke();

      // Big Red Boxing Glove!
      ctx.translate(ps.headX, ps.headY + jitterY);
      ctx.scale(pu.dir, 1);
      ctx.fillStyle = ps.telegraph > 0.35 ? '#F97316' : '#DC2626';
      ctx.beginPath();
      ctx.arc(0, 0, ps.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2.8;
      ctx.stroke();
      // Thumb bump
      ctx.beginPath();
      ctx.arc(-5, -13, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // White cuff
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-20, -10, 8, 20);
      ctx.strokeRect(-20, -10, 8, 20);

      // Windup warning exclamation mark
      if (ps.telegraph > 0.25) {
        ctx.scale(pu.dir, 1); // unflip text
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 3;
        ctx.font = '800 18px "Bricolage Grotesque", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeText('!', 0, -25);
        ctx.fillText('!', 0, -25);
      }
      ctx.restore();
    }

    // 4. Rolling Barrels
    for (const b of world.barrels) {
      if (b.x + b.radius < this.viewLeft || b.x - b.radius > this.viewRight) {
        continue;
      }
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      ctx.fillStyle = '#B45309';
      ctx.beginPath();
      ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
      ctx.fill();

      // Cross hazard slats
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-b.radius + 3, 0);
      ctx.lineTo(b.radius - 3, 0);
      ctx.moveTo(0, -b.radius + 3);
      ctx.lineTo(0, b.radius - 3);
      ctx.stroke();

      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBullets(ctx: CanvasRenderingContext2D, world: RaceWorld) {
    if (!world.bullets || world.bullets.length === 0) return;
    for (const b of world.bullets) {
      if (b.x < this.viewLeft || b.x > this.viewRight || b.y < this.viewTop || b.y > this.viewBottom) {
        continue;
      }
      const ang = Math.atan2(b.vy, b.vx);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);

      // Trailing energy streak
      const grad = ctx.createLinearGradient(-28, 0, 8, 0);
      grad.addColorStop(0, 'rgba(251, 146, 60, 0)');
      grad.addColorStop(0.55, 'rgba(251, 146, 60, 0.72)');
      grad.addColorStop(1, '#FEF08A');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-28, -3);
      ctx.lineTo(6, -6);
      ctx.lineTo(6, 6);
      ctx.lineTo(-28, 3);
      ctx.closePath();
      ctx.fill();

      // Main cartoon energy bolt capsule
      ctx.fillStyle = '#F97316';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-8, -5.5, 18, 11, 5.5);
      ctx.fill();
      ctx.stroke();

      // Bright core highlight
      ctx.fillStyle = '#FEF9C3';
      ctx.beginPath();
      ctx.ellipse(2, 0, 5.5, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawBlasterGun(
    ctx: CanvasRenderingContext2D,
    handX: number,
    handY: number,
    facing: 1 | -1,
    ammo: number
  ) {
    ctx.save();
    ctx.translate(handX, handY);
    ctx.scale(facing, 1);

    // Handle grip
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-3, 0, 6, 9, 2);
    ctx.fill();
    ctx.stroke();

    // Chunky cartoon blaster barrel
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.roundRect(-5, -7, 19, 9, 3);
    ctx.fill();
    ctx.stroke();

    // Glowing muzzle tip
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.roundRect(12, -5.5, 4.5, 6, 2);
    ctx.fill();
    ctx.stroke();

    // Mini ammo indicator dots along top of barrel
    for (let i = 0; i < Math.min(3, ammo); i++) {
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(-1 + i * 4.8, -3, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawStickman(
    ctx: CanvasRenderingContext2D,
    r: RacerState,
    time: number,
    isLocalPlayer: boolean,
    isLeader: boolean
  ) {
    // Invulnerability blink after recovering from ragdoll
    if (r.invulnTimer > 0 && Math.floor(r.invulnTimer * 18) % 2 === 0) {
      ctx.save();
      ctx.globalAlpha = 0.52;
      this.drawStickmanBody(ctx, r, time, isLocalPlayer, isLeader);
      ctx.restore();
      return;
    }
    this.drawStickmanBody(ctx, r, time, isLocalPlayer, isLeader);
  }

  private drawStickmanBody(
    ctx: CanvasRenderingContext2D,
    r: RacerState,
    time: number,
    isLocalPlayer: boolean,
    isLeader: boolean
  ) {
    ctx.save();

    if (r.ragdoll && r.ragdollNodes.length === 8) {
      // FULL FLOPPY VERLET RAGDOLL RENDERING!
      const [head, neck, mid, pelvis, lHand, rHand, lFoot, rFoot] = r.ragdollNodes;

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Dark outer outline pass for crisp 2D cartoon look
      const drawLimbs = (stroke: string, width: number) => {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.beginPath();
        // Spine
        ctx.moveTo(neck.x, neck.y);
        ctx.quadraticCurveTo(mid.x, mid.y, pelvis.x, pelvis.y);
        // Arms
        ctx.moveTo(neck.x, neck.y);
        ctx.lineTo(lHand.x, lHand.y);
        ctx.moveTo(neck.x, neck.y);
        ctx.lineTo(rHand.x, rHand.y);
        // Legs
        ctx.moveTo(pelvis.x, pelvis.y);
        ctx.lineTo(lFoot.x, lFoot.y);
        ctx.moveTo(pelvis.x, pelvis.y);
        ctx.lineTo(rFoot.x, rFoot.y);
        ctx.stroke();
      };

      drawLimbs('#0F172A', 8.5);
      drawLimbs(r.color, 4.8);

      // Head
      const headAng = Math.atan2(head.y - neck.y, head.x - neck.x) + Math.PI * 0.5;
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(headAng);
      this.drawHeadAndAccessory(ctx, r, time, true);
      ctx.restore();

      // Orbiting cartoon dizzy stars above ragdoll head!
      for (let s = 0; s < 3; s++) {
        const a = time * 8 + (s * Math.PI * 2) / 3;
        const sx = head.x + Math.cos(a) * 18;
        const sy = head.y - 16 + Math.sin(a) * 6;
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // ACTIVE PROCEDURAL STICKMAN ANIMATION!
      ctx.translate(r.x, r.y);
      ctx.scale(r.squashX, r.squashY);

      const speedRatio = Math.min(1, Math.abs(r.vx) / 320);
      const isDiving = r.diveTimer > 0;
      const lean = isDiving
        ? r.facing * 1.15
        : r.onLadder
        ? 0
        : (r.vx / 340) * 0.28;

      ctx.rotate(lean);

      const f = r.facing;
      let headX = 0;
      let headY = -20;
      const neckX = 0;
      const neckY = -10;
      const pelvisX = 0;
      const pelvisY = 8;

      // Compute procedural limb endpoints
      let lHandX = -10;
      let lHandY = 0;
      let rHandX = 10;
      let rHandY = 0;
      let lFootX = -7;
      let lFootY = RACER_HALF_H;
      let rFootX = 7;
      let rFootY = RACER_HALF_H;

      if (r.onLadder) {
        const c = r.climbCycle;
        lHandX = -11;
        lHandY = -14 + Math.sin(c) * 8;
        rHandX = 11;
        rHandY = -14 - Math.sin(c) * 8;
        lFootX = -9;
        lFootY = 20 - Math.sin(c) * 7;
        rFootX = 9;
        rFootY = 20 + Math.sin(c) * 7;
      } else if (isDiving) {
        // Superman dive tackle pose!
        headX = f * 2;
        headY = -19;
        lHandX = f * 16;
        lHandY = -18;
        rHandX = f * 18;
        rHandY = -12;
        lFootX = -f * 14;
        lFootY = 20;
        rFootX = -f * 8;
        rFootY = 24;
      } else if (!r.grounded) {
        // Airborne flailing arms & tucked/kicking legs
        const flail = Math.sin(r.runCycle * 1.6);
        lHandX = -14;
        lHandY = -14 + flail * 8;
        rHandX = 14;
        rHandY = -14 - flail * 8;
        lFootX = -8 + flail * 5;
        lFootY = 19;
        rFootX = 9 - flail * 5;
        rFootY = 23;
      } else if (speedRatio > 0.08) {
        // Energetic stickman sprint cycle!
        const s = Math.sin(r.runCycle);
        const c = Math.cos(r.runCycle);
        const bounce = Math.abs(c) * 3 * speedRatio;
        headY -= bounce;
        lFootX = s * 14 * speedRatio;
        lFootY = RACER_HALF_H - Math.max(0, c) * 7 * speedRatio;
        rFootX = -s * 14 * speedRatio;
        rFootY = RACER_HALF_H - Math.max(0, -c) * 7 * speedRatio;

        lHandX = -s * 14 * speedRatio;
        lHandY = -2 + Math.abs(s) * 4;
        rHandX = s * 14 * speedRatio;
        rHandY = -2 + Math.abs(s) * 4;
      } else {
        // Idle rhythmic bounce
        const idle = Math.sin(time * 5 + r.slot) * 1.8;
        headY += idle;
        lHandX = -10;
        lHandY = 2 + idle;
        rHandX = 10;
        rHandY = 2 + idle;
      }

      // Ground contact shadow
      if (r.grounded) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.beginPath();
        ctx.ellipse(0, RACER_HALF_H + 1, 14, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const drawSkeleton = (stroke: string, width: number) => {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.beginPath();
        // Spine
        ctx.moveTo(neckX, neckY);
        ctx.lineTo(pelvisX, pelvisY);
        // Back arm + front arm with bent elbow feel
        ctx.moveTo(neckX, neckY);
        ctx.quadraticCurveTo((neckX + lHandX) * 0.5 - f * 3, (neckY + lHandY) * 0.5 + 4, lHandX, lHandY);
        ctx.moveTo(neckX, neckY);
        ctx.quadraticCurveTo((neckX + rHandX) * 0.5 - f * 3, (neckY + rHandY) * 0.5 + 4, rHandX, rHandY);
        // Legs with natural knee bend
        ctx.moveTo(pelvisX, pelvisY);
        ctx.quadraticCurveTo((pelvisX + lFootX) * 0.5 + f * 4, (pelvisY + lFootY) * 0.5 - 2, lFootX, lFootY);
        ctx.moveTo(pelvisX, pelvisY);
        ctx.quadraticCurveTo((pelvisX + rFootX) * 0.5 + f * 4, (pelvisY + rFootY) * 0.5 - 2, rFootX, rFootY);
        ctx.stroke();
      };

      // Aim front arm forward when carrying a loaded blaster!
      const holdingBlaster = !r.onLadder && !isDiving && r.gunAmmo > 0;
      if (holdingBlaster) {
        if (f === 1) {
          rHandX = 14;
          rHandY = -5;
        } else {
          lHandX = -14;
          lHandY = -5;
        }
      }

      drawSkeleton('#0F172A', 8.5);
      drawSkeleton(r.color, 4.8);

      // Cute Blaster Gun in front hand when unlocked
      if (holdingBlaster) {
        const gx = f === 1 ? rHandX : lHandX;
        const gy = f === 1 ? rHandY : lHandY;
        this.drawBlasterGun(ctx, gx, gy, f, r.gunAmmo);
      }

      // Head & Accessory
      ctx.save();
      ctx.translate(headX, headY);
      this.drawHeadAndAccessory(ctx, r, time, false);
      ctx.restore();
    }

    ctx.restore();

    // Floating crisp name tag + player pointer above stickman
    ctx.save();
    const tagY = r.y - 46;
    ctx.font = isLocalPlayer
      ? '700 12px "Plus Jakarta Sans", "Bricolage Grotesque", sans-serif'
      : '600 11px "Plus Jakarta Sans", "Bricolage Grotesque", sans-serif';
    ctx.textAlign = 'center';

    const label = r.name;
    const textW = ctx.measureText(label).width;
    const padX = 7;

    if (isLocalPlayer) {
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(r.x - textW * 0.5 - padX, tagY - 13, textW + padX * 2, 18, 5);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, r.x, tagY);

      // Small downward pointer triangle in racer's color
      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.moveTo(r.x - 5, tagY + 7);
      ctx.lineTo(r.x + 5, tagY + 7);
      ctx.lineTo(r.x, tagY + 13);
      ctx.closePath();
      ctx.fill();

      // Subtle dive-tackle cooldown bar under tag when recharging
      if (r.diveCooldown > 0.05) {
        const ratio = 1 - Math.min(1, r.diveCooldown / 1.15);
        const bw = 26;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.fillRect(r.x - bw * 0.5, tagY - 17, bw, 3);
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(r.x - bw * 0.5, tagY - 17, bw * ratio, 3);
      }
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
      ctx.beginPath();
      ctx.roundRect(r.x - textW * 0.5 - 5, tagY - 12, textW + 10, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(label, r.x, tagY);
    }

    // Floating bouncing 1st-place leader star above the current leader!
    if (isLeader) {
      const bob = Math.sin(time * 7) * 2.5;
      const ly = tagY - 24 + bob;
      ctx.save();
      ctx.translate(r.x, ly);
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-7, 4);
      ctx.lineTo(-8, -4);
      ctx.lineTo(-3, 0);
      ctx.lineTo(0, -6);
      ctx.lineTo(3, 0);
      ctx.lineTo(8, -4);
      ctx.lineTo(7, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawHeadAndAccessory(
    ctx: CanvasRenderingContext2D,
    r: RacerState,
    time: number,
    isDizzy: boolean
  ) {
    const f = r.facing;

    // Head circle
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    // Expressive cartoon eyes!
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.8;
    if (isDizzy) {
      // X-X funny knocked-out eyes
      for (const ex of [-3.5, 3.5]) {
        ctx.beginPath();
        ctx.moveTo(ex - 2, -2);
        ctx.lineTo(ex + 2, 2);
        ctx.moveTo(ex + 2, -2);
        ctx.lineTo(ex - 2, 2);
        ctx.stroke();
      }
    } else if (r.finished) {
      // Happy ^ ^ eyes
      for (const ex of [-3, 3]) {
        ctx.beginPath();
        ctx.arc(ex, 0, 2.3, Math.PI, 0);
        ctx.stroke();
      }
    } else {
      // Directional eyes looking forward
      const eyeOffset = f * 2.8;
      ctx.beginPath();
      ctx.arc(eyeOffset - 2.4, -1, 1.7, 0, Math.PI * 2);
      ctx.arc(eyeOffset + 2.4, -1, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distinct shape-coded accessory
    if (r.accessory === 'headband') {
      ctx.fillStyle = r.color;
      ctx.fillRect(-10, -7, 20, 4);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-10, -7, 20, 4);
      // Fluttering tails
      const wave = Math.sin(time * 16 + r.slot) * 3;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-f * 9, -5);
      ctx.lineTo(-f * 19, -7 + wave);
      ctx.moveTo(-f * 9, -4);
      ctx.lineTo(-f * 17, -1 - wave);
      ctx.stroke();
    } else if (r.accessory === 'propeller') {
      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.arc(0, -4, 9.5, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      // Spinning yellow propeller
      const spin = Math.cos(time * (r.grounded ? 14 : 36)) * 10;
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-spin, -15);
      ctx.lineTo(spin, -15);
      ctx.stroke();
    } else if (r.accessory === 'mohawk') {
      ctx.fillStyle = r.color;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-6, -8);
      ctx.lineTo(-4, -17);
      ctx.lineTo(0, -10);
      ctx.lineTo(3, -18);
      ctx.lineTo(6, -9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (r.accessory === 'crown') {
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-7, -8);
      ctx.lineTo(-8, -17);
      ctx.lineTo(-3, -12);
      ctx.lineTo(0, -19);
      ctx.lineTo(3, -12);
      ctx.lineTo(8, -17);
      ctx.lineTo(7, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (r.accessory === 'tophat') {
      // Classy dark top hat with colored ribbon
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.8;
      ctx.fillRect(-11, -10, 22, 3.5);
      ctx.strokeRect(-11, -10, 22, 3.5);
      ctx.fillRect(-7, -21, 14, 11);
      ctx.strokeRect(-7, -21, 14, 11);
      ctx.fillStyle = r.color;
      ctx.fillRect(-7, -13, 14, 3);
    } else if (r.accessory === 'horns') {
      // Cute curved mischief devil horns
      ctx.fillStyle = '#F43F5E';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.7;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * 3.5, -8.5);
        ctx.quadraticCurveTo(dir * 10, -13, dir * 8.5, -18.5);
        ctx.quadraticCurveTo(dir * 5, -14, dir * 7.5, -7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (r.accessory === 'halo') {
      // Bobbing glowing golden halo
      const hover = Math.sin(time * 6 + r.slot) * 1.5;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.ellipse(0, -15 + hover, 8.5, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, -15 + hover, 8.5, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (r.accessory === 'sunglasses') {
      // Cool retro sunglasses over the eyes
      const sx = f * 2.2;
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(sx - 7.5, -4, 6.5, 5, 1.5);
      ctx.roundRect(sx + 1, -4, 6.5, 5, 1.5);
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx - 1, -2);
      ctx.lineTo(sx + 1, -2);
      ctx.stroke();
      // White specular glint
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(sx - 6, -2.5);
      ctx.lineTo(sx - 3.5, -0.5);
      ctx.moveTo(sx + 2.5, -2.5);
      ctx.lineTo(sx + 5, -0.5);
      ctx.stroke();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      if (p.x < this.viewLeft || p.x > this.viewRight || p.y < this.viewTop || p.y > this.viewBottom) {
        continue;
      }
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'confetti') {
        ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
      } else if (p.shape === 'star') {
        ctx.beginPath();
        for (let k = 0; k < 5; k++) {
          const a = (k * Math.PI * 2) / 5;
          const b = a + Math.PI / 5;
          ctx.lineTo(Math.cos(a) * p.size, Math.sin(a) * p.size);
          ctx.lineTo(Math.cos(b) * p.size * 0.45, Math.sin(b) * p.size * 0.45);
        }
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawPops(ctx: CanvasRenderingContext2D) {
    for (const pop of this.pops) {
      const t = 1 - pop.life / pop.maxLife;
      const scale = t < 0.18 ? 0.6 + (t / 0.18) * 0.6 : 1.2 - (t - 0.18) * 0.25;
      const alpha = pop.life < 0.25 ? pop.life / 0.25 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(pop.x, pop.y);
      ctx.scale(scale, scale);
      ctx.font = '800 18px "Bricolage Grotesque", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0F172A';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      ctx.restore();
    }
  }

  private drawHazardWater(ctx: CanvasRenderingContext2D, course: CourseDef, time: number) {
    const waterY = course.fallLimitY - 40;
    ctx.save();
    ctx.fillStyle =
      course.theme === 'factory'
        ? 'rgba(234, 88, 12, 0.72)'
        : 'rgba(14, 165, 233, 0.68)';
    ctx.beginPath();
    const startX = this.camX - 1600;
    const endX = this.camX + 1600;
    ctx.moveTo(startX, waterY + 300);
    for (let x = startX; x <= endX; x += 48) {
      const wy = waterY + Math.sin(x * 0.025 + time * 4) * 7;
      ctx.lineTo(x, wy);
    }
    ctx.lineTo(endX, waterY + 300);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
