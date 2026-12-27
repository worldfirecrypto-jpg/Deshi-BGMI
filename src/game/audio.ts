/** Procedural Web Audio API sound engine (heavy AKM gunshot, reload sequence, footsteps, hits, zone alarm, fanfare). */
export class DeshiAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      // Pre-generate 1.2s white noise buffer for zero-GC gunshot & footstep bursts
      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * 1.2);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    } catch {
      this.ctx = null;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
  }

  public playAkmShot(volumeScale = 1, distant = false): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const gainMaster = Math.max(0.03, Math.min(1, volumeScale));

    // 1. Punchy 7.62mm low-end thump
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = (distant ? 98 : 138) * (0.94 + Math.random() * 0.12);
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    oscGain.gain.setValueAtTime(0.45 * gainMaster, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);

    // 2. Sharp supersonic crack / muzzle blast
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = distant ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(distant ? 680 : 1250 + Math.random() * 350, now);
    filter.Q.setValueAtTime(distant ? 0.7 : 0.9, now);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime((distant ? 0.25 : 0.55) * gainMaster, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (distant ? 0.26 : 0.19));
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + (distant ? 0.28 : 0.21));

    // 3. Metallic bolt snap (only for close/player shots)
    if (!distant) {
      const snap = this.ctx.createOscillator();
      const sGain = this.ctx.createGain();
      snap.type = 'square';
      snap.frequency.setValueAtTime(620 + Math.random() * 120, now + 0.01);
      snap.frequency.exponentialRampToValueAtTime(190, now + 0.055);
      sGain.gain.setValueAtTime(0.08 * gainMaster, now + 0.01);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      snap.connect(sGain);
      sGain.connect(this.ctx.destination);
      snap.start(now + 0.01);
      snap.stop(now + 0.065);
    }
  }

  public playReloadSequence(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const click = (offset: number, f1: number, f2: number, amp: number) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f1, now + offset);
      o.frequency.exponentialRampToValueAtTime(f2, now + offset + 0.07);
      g.gain.setValueAtTime(amp, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.085);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(now + offset);
      o.stop(now + offset + 0.09);
    };
    click(0.08, 420, 180, 0.09); // mag out
    click(0.95, 240, 520, 0.11); // mag in
    click(1.55, 680, 260, 0.13); // bolt rack back
    click(1.75, 320, 840, 0.1);  // bolt snap forward
  }

  public playFootstep(sprinting = false): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(sprinting ? 480 + Math.random() * 140 : 320 + Math.random() * 90, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.11 : 0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.085);
  }

  public playHitMarker(headshot = false, kill = false): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = kill ? 'triangle' : 'sine';
    const f = headshot ? 1550 : 980;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(kill ? f * 1.35 : f * 0.65, now + (kill ? 0.14 : 0.055));
    g.gain.setValueAtTime(kill ? 0.2 : 0.13, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (kill ? 0.16 : 0.06));
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + (kill ? 0.18 : 0.07));
  }

  public playPlayerHurt(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.16);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playPickup(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [520, 740, 980].forEach((freq, i) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, now + i * 0.055);
      g.gain.setValueAtTime(0.1, now + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.12);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(now + i * 0.055);
      o.stop(now + i * 0.055 + 0.13);
    });
  }

  public playScopeToggle(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(760, now);
    o.frequency.exponentialRampToValueAtTime(340, now + 0.05);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(now);
    o.stop(now + 0.06);
  }

  public playVictory(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, now + i * 0.11);
      g.gain.setValueAtTime(0.14, now + i * 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.42);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(now + i * 0.11);
      o.stop(now + i * 0.11 + 0.45);
    });
  }

  public playDefeat(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [320, 260, 195].forEach((f, i) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, now + i * 0.14);
      g.gain.setValueAtTime(0.09, now + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.3);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(now + i * 0.14);
      o.stop(now + i * 0.14 + 0.32);
    });
  }
}
