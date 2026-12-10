import type { GameEvent } from './types.ts';

class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public setMuted(m: boolean) {
    this.muted = m;
  }

  public playEvent(evt: GameEvent, isLocalFocus: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const vol = isLocalFocus ? 1.0 : 0.42;

    switch (evt.kind) {
      case 'jump':
        this.playJump(ctx, vol * 0.22);
        break;
      case 'boing':
        this.playBoing(ctx, vol * 0.34);
        break;
      case 'bonk':
      case 'tackle':
        this.playBonk(ctx, vol * 0.38, evt.intensity ?? 1);
        break;
      case 'boost':
        this.playBoost(ctx, vol * 0.24);
        break;
      case 'checkpoint':
        this.playCheckpoint(ctx, vol * 0.3);
        break;
      case 'splash':
        this.playSplash(ctx, vol * 0.3);
        break;
      case 'countdown':
        this.playBeep(ctx, 520, 0.12, 0.22);
        break;
      case 'go':
        this.playBeep(ctx, 880, 0.26, 0.28);
        break;
      case 'finish':
        this.playFanfare(ctx, 0.32);
        break;
      case 'shoot':
        this.playShoot(ctx, vol * 0.28);
        break;
      case 'gun_unlock':
        this.playGunUnlock(ctx, vol * 0.3);
        break;
      case 'gun_hit':
        this.playGunHit(ctx, vol * 0.42);
        break;
    }
  }

  private playJump(ctx: AudioContext, gainVal: number) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.11);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private playBoing(ctx: AudioContext, gainVal: number) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.28);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  private playBonk(ctx: AudioContext, gainVal: number, intensity: number) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    const baseFreq = 190 + Math.min(120, intensity * 60);
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.16);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  private playBoost(ctx: AudioContext, gainVal: number) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.16);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  private playCheckpoint(ctx: AudioContext, gainVal: number) {
    const notes = [523.25, 659.25, 783.99];
    const now = ctx.currentTime;
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(gainVal, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  private playSplash(ctx: AudioContext, gainVal: number) {
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.24);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.22);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  private playBeep(ctx: AudioContext, freq: number, dur: number, gainVal: number) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private playFanfare(ctx: AudioContext, gainVal: number) {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.095;
      const dur = idx === notes.length - 1 ? 0.52 : 0.18;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(gainVal, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    });
  }

  private playShoot(ctx: AudioContext, gainVal: number) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(860, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.11);
    gain.gain.setValueAtTime(gainVal * 0.65, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private playGunUnlock(ctx: AudioContext, gainVal: number) {
    const notes = [587.33, 880, 1174.66];
    const now = ctx.currentTime;
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(gainVal, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  private playGunHit(ctx: AudioContext, gainVal: number) {
    const now = ctx.currentTime;
    // Funny electric zap + cartoon bonk
    const zap = ctx.createOscillator();
    const zapGain = ctx.createGain();
    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(680, now);
    zap.frequency.exponentialRampToValueAtTime(92, now + 0.22);
    zapGain.gain.setValueAtTime(gainVal * 0.75, now);
    zapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    zap.connect(zapGain);
    zapGain.connect(ctx.destination);
    zap.start(now);
    zap.stop(now + 0.25);

    const wobble = ctx.createOscillator();
    const wGain = ctx.createGain();
    wobble.type = 'triangle';
    wobble.frequency.setValueAtTime(220, now + 0.04);
    wobble.frequency.exponentialRampToValueAtTime(460, now + 0.12);
    wobble.frequency.exponentialRampToValueAtTime(140, now + 0.28);
    wGain.gain.setValueAtTime(gainVal * 0.65, now + 0.04);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    wobble.connect(wGain);
    wGain.connect(ctx.destination);
    wobble.start(now + 0.04);
    wobble.stop(now + 0.31);
  }
}

export const soundEngine = new SoundEngine();
