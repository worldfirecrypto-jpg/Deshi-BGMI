import type { WeaponId } from './types';

/** Procedural Web Audio API sound engine + Hindi/Hinglish Voice-Pack (speechSynthesis). */
export class DeshiAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private masterVolume = 0.9;
  private sfxVolume = 0.95;
  private hindiVoiceEnabled = true;
  private dholTimers: number[] = [];
  private planeOsc: OscillatorNode | null = null;
  private planeNoise: AudioBufferSourceNode | null = null;
  private planeGain: GainNode | null = null;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * 1.4);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    } catch {
      this.ctx = null;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public applySettings(master: number, sfx: number, hindiVoice: boolean): void {
    this.masterVolume = Math.max(0, Math.min(1, master));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    this.hindiVoiceEnabled = hindiVoice;
    if (!hindiVoice) {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
    }
    if (this.planeGain && this.ctx) {
      const target = this.muted ? 0 : 0.14 * this.masterVolume * this.sfxVolume;
      this.planeGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
  }

  public startPlaneEngine(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    if (this.planeGain) return;
    try {
      const now = this.ctx.currentTime;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14 * this.masterVolume * this.sfxVolume, now + 0.65);
      gain.connect(this.ctx.destination);

      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(56, now);
      const oscLp = this.ctx.createBiquadFilter();
      oscLp.type = 'lowpass';
      oscLp.frequency.setValueAtTime(160, now);
      osc.connect(oscLp);
      oscLp.connect(gain);
      osc.start(now);

      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      noise.loop = true;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(340, now);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.55, now);
      noise.connect(lp);
      lp.connect(ng);
      ng.connect(gain);
      noise.start(now);

      this.planeOsc = osc;
      this.planeNoise = noise;
      this.planeGain = gain;
    } catch {
      this.stopPlaneEngine();
    }
  }

  public setPlaneEngineVolume(factor: number): void {
    if (!this.planeGain || !this.ctx) return;
    const f = this.muted ? 0 : Math.max(0, Math.min(1, factor)) * 0.14 * this.masterVolume * this.sfxVolume;
    this.planeGain.gain.setTargetAtTime(f, this.ctx.currentTime, 0.12);
  }

  public stopPlaneEngine(): void {
    try {
      this.planeOsc?.stop();
      this.planeNoise?.stop();
      this.planeGain?.disconnect();
    } catch {
      // ignore already stopped
    }
    this.planeOsc = null;
    this.planeNoise = null;
    this.planeGain = null;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopDholBeat();
      this.stopPlaneEngine();
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
    }
    return this.muted;
  }

  /** Hindi / Indian English speechSynthesis Voice-Pack (safe offline fallback). */
  public speakLine(text: string): void {
    if (this.muted || !this.hindiVoiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices?.() ?? [];
      const deshiVoice =
        voices.find((v) => /^hi[-_]/i.test(v.lang)) ||
        voices.find((v) => /^en[-_]IN/i.test(v.lang));
      if (deshiVoice) utter.voice = deshiVoice;
      utter.lang = deshiVoice?.lang ?? 'hi-IN';
      utter.rate = 1.05;
      utter.pitch = 0.96;
      utter.volume = Math.max(0.05, Math.min(1, 0.85 * this.masterVolume));
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore on unsupported environments
    }
  }

  public playWeaponShot(weaponId: WeaponId, volumeScale = 1, distant = false): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const gainMaster = Math.max(0.01, Math.min(1, volumeScale * this.masterVolume * this.sfxVolume));

    const cfg =
      weaponId === 'awm'
        ? { f0: 195, fEnd: 28, oscDur: 0.34, noiseFreq: 950, noiseDur: 0.45, amp: 0.65 }
        : weaponId === 'katta'
          ? { f0: 112, fEnd: 24, oscDur: 0.24, noiseFreq: 540, noiseDur: 0.32, amp: 0.62 }
          : weaponId === 'm416'
            ? { f0: 168, fEnd: 46, oscDur: 0.1, noiseFreq: 1650, noiseDur: 0.14, amp: 0.38 }
            : { f0: 138, fEnd: 34, oscDur: 0.15, noiseFreq: 1220, noiseDur: 0.19, amp: 0.48 };

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = weaponId === 'awm' ? 'sawtooth' : 'triangle';
    const baseFreq = (distant ? cfg.f0 * 0.72 : cfg.f0) * (0.94 + Math.random() * 0.12);
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(cfg.fEnd, now + cfg.oscDur);
    oscGain.gain.setValueAtTime(cfg.amp * gainMaster, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + cfg.oscDur + 0.02);
    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + cfg.oscDur + 0.03);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = distant ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(distant ? 620 : cfg.noiseFreq + Math.random() * 260, now);
    filter.Q.setValueAtTime(distant ? 0.7 : 0.85, now);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime((distant ? 0.24 : cfg.amp + 0.12) * gainMaster, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + cfg.noiseDur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + cfg.noiseDur + 0.02);
  }

  public playDholBeat(durationSec = 3.8): void {
    this.stopDholBeat();
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const hit = (type: 'dha' | 'ge' | 'ta') => {
      if (this.muted || !this.ctx || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type === 'ta' ? 'triangle' : 'sine';
      const f1 = type === 'dha' ? 145 : type === 'ge' ? 105 : 290;
      const f2 = type === 'dha' ? 58 : type === 'ge' ? 46 : 165;
      o.frequency.setValueAtTime(f1, now);
      o.frequency.exponentialRampToValueAtTime(f2, now + 0.13);
      g.gain.setValueAtTime(type === 'ta' ? 0.16 : 0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(now);
      o.stop(now + 0.18);

      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(type === 'ta' ? 1600 : 520, now);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.08, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      n.connect(f);
      f.connect(ng);
      ng.connect(this.ctx.destination);
      n.start(now);
      n.stop(now + 0.06);
    };

    // Classic Punjabi Bhangra dhol pattern (Dha-ge-na-ti-dha-ge-ta!)
    const pattern: Array<[number, 'dha' | 'ge' | 'ta']> = [
      [0, 'dha'],
      [210, 'ge'],
      [360, 'ta'],
      [540, 'dha'],
      [740, 'ta'],
      [900, 'ge'],
      [1050, 'dha'],
      [1230, 'ta'],
    ];
    const loopMs = 1400;
    const endAt = durationSec * 1000;
    for (let base = 0; base < endAt; base += loopMs) {
      for (const [offset, kind] of pattern) {
        if (base + offset > endAt) break;
        const id = window.setTimeout(() => hit(kind), base + offset);
        this.dholTimers.push(id);
      }
    }
  }

  public stopDholBeat(): void {
    while (this.dholTimers.length > 0) {
      const id = this.dholTimers.pop();
      if (id !== undefined) window.clearTimeout(id);
    }
  }

  public playVehicleHorn(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Double-tone Desi Thar / Auto horn!
    [392, 494].forEach((freq) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      o.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.09, now + 0.03);
      g.gain.setValueAtTime(0.09, now + 0.28);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      o.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      o.start(now);
      o.stop(now + 0.36);
    });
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
    click(0.08, 420, 180, 0.09);
    click(0.95, 240, 520, 0.11);
    click(1.55, 680, 260, 0.13);
    click(1.75, 320, 840, 0.1);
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
    this.playDholBeat(3.6);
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

  public playParachuteOpen(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(920, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.52);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.6);
  }

  public playGrenadePin(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1400, now);
    o.frequency.exponentialRampToValueAtTime(620, now + 0.08);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(now);
    o.stop(now + 0.1);
  }

  public playExplosion(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(118, now);
    o.frequency.exponentialRampToValueAtTime(22, now + 0.65);
    og.gain.setValueAtTime(0.75, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    o.connect(og);
    og.connect(this.ctx.destination);
    o.start(now);
    o.stop(now + 0.74);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1300, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.88);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.55, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    n.connect(lp);
    lp.connect(ng);
    ng.connect(this.ctx.destination);
    n.start(now);
    n.stop(now + 0.95);
  }

  public playDefeat(): void {
    this.stopDholBeat();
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
