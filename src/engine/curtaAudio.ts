/**
 * Procedural Web Audio synthesizer for authentic Curta mechanical calculator sounds.
 * Zero external audio assets — all clicks, ratchets, brass pings, and clearing sweeps
 * are synthesized in real time using short shaped noise bursts and resonant filters.
 */
export class CurtaAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.25);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    return this.ctx;
  }

  private playMetallicClick(
    ctx: AudioContext,
    time: number,
    freq: number,
    volume: number,
    duration = 0.032,
    q = 4.5,
  ): void {
    if (!this.noiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, time);
    filter.Q.setValueAtTime(q, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(time);
    src.stop(time + duration + 0.01);
  }

  private playBrassBody(
    ctx: AudioContext,
    time: number,
    freqStart: number,
    freqEnd: number,
    volume: number,
    duration = 0.06,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqStart, time);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, time + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(time);
    osc.stop(time + duration + 0.01);
  }

  /** Crisp detent click when moving an input setting slider (0..9) */
  public playSliderClick(digit: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pitchScale = 1 + digit * 0.045;
    this.playMetallicClick(ctx, now, 2800 * pitchScale, 0.22, 0.022, 6.2);
    this.playBrassBody(ctx, now, 620 * pitchScale, 260, 0.08, 0.032);
  }

  /**
   * All eight setting levers snapping back to 0 at once: a short, dense
   * descending "kasha" of detent clicks ending in a soft body thock.
   * Deliberately unlike the clearing sweep, which is a longer rising
   * ratchet run (~0.4s) ending in a high chink.
   */
  public playSliderReset(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const leverCount = 8;
    for (let i = 0; i < leverCount; i++) {
      const t = now + i * 0.009;
      this.playMetallicClick(ctx, t, 3200 - i * 110, 0.15, 0.018, 6.5);
    }
    const endT = now + leverCount * 0.009 + 0.012;
    this.playMetallicClick(ctx, endT, 1750, 0.2, 0.026, 4.5);
    this.playBrassBody(ctx, endT, 520, 210, 0.12, 0.05);
  }

  /** Heavy collar clunk when lifting/dropping the crank between + and - */
  public playCrankLift(lifted: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (lifted) {
      this.playMetallicClick(ctx, now, 1150, 0.28, 0.042, 3.0);
      this.playBrassBody(ctx, now, 290, 520, 0.14, 0.07);
      this.playMetallicClick(ctx, now + 0.055, 2200, 0.18, 0.025, 5.5);
    } else {
      this.playMetallicClick(ctx, now, 950, 0.3, 0.045, 2.8);
      this.playBrassBody(ctx, now, 420, 190, 0.16, 0.075);
      this.playMetallicClick(ctx, now + 0.048, 1600, 0.22, 0.028, 4.2);
    }
  }

  /** Solid detent thock when rotating the carriage ring to a new digit multiplier */
  public playCarriageShift(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playMetallicClick(ctx, now, 880, 0.26, 0.048, 2.4);
    this.playBrassBody(ctx, now, 240, 145, 0.14, 0.065);
    this.playMetallicClick(ctx, now + 0.065, 2450, 0.2, 0.024, 5.8);
  }

  /** Full 360-degree crank ratchet rotation with stepped drum engagement and carry clacks */
  public playCrankTurn(isSubtract: boolean, carryCount: number, durationMs = 520): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const durSec = durationMs / 1000;
    const baseFreq = isSubtract ? 1950 : 1580;

    // Initial spring release tick
    this.playMetallicClick(ctx, now, baseFreq * 0.72, 0.22, 0.03, 3.8);

    // 10 rhythmic gear-tooth ratchet clicks across the stepped drum sweep
    const tickCount = 10;
    for (let i = 0; i < tickCount; i++) {
      // Slightly eased timing mimicking hand acceleration & detent settle
      const u = i / tickCount;
      const t = now + 0.035 + u * (durSec * 0.78);
      const env = Math.sin(u * Math.PI * 0.9 + 0.15);
      const vol = 0.09 + env * 0.09;
      const f = baseFreq * (0.94 + Math.sin(i * 1.3) * 0.08);
      this.playMetallicClick(ctx, t, f, vol, 0.019, 6.8);
      if (i % 2 === 0) {
        this.playBrassBody(ctx, t, isSubtract ? 480 : 390, 210, vol * 0.25, 0.022);
      }
    }

    // Carry-over bell lever clack(s) near the back half of the turn
    const clampedCarries = Math.min(carryCount, 4);
    for (let c = 0; c < clampedCarries; c++) {
      const t = now + durSec * (0.58 + c * 0.06);
      this.playMetallicClick(ctx, t, 3100 + c * 180, 0.24, 0.034, 7.5);
      this.playBrassBody(ctx, t, 980 + c * 90, 440, 0.11, 0.055);
    }

    // Satisfying final home-position detent lock "chack!"
    const endT = now + durSec * 0.88;
    this.playMetallicClick(ctx, endT, 1280, 0.3, 0.038, 3.2);
    this.playBrassBody(ctx, endT, 510, 175, 0.16, 0.058);
  }

  /** Iconic Curta clearing ring "Zzzzz-chink!" sweep */
  public playClearSweep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const count = 14;
    for (let i = 0; i < count; i++) {
      const t = now + i * 0.026;
      const rise = 1 + (i / count) * 0.45;
      this.playMetallicClick(ctx, t, 2200 * rise, 0.14 + (i % 3 === 0 ? 0.06 : 0), 0.02, 5.2);
    }
    const endT = now + count * 0.026 + 0.02;
    this.playMetallicClick(ctx, endT, 3400, 0.28, 0.045, 5.0);
    this.playBrassBody(ctx, endT, 840, 320, 0.14, 0.065);
  }

  /** Gentle antique brass chime when a learning challenge is solved */
  public playChallengeSuccess(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.11, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.noiseBuffer = null;
  }
}
