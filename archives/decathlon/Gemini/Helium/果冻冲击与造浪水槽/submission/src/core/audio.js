// Procedural Web Audio Synthesizer — zero external audio assets, muted cleanly during export.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.enabled = false;
    this.exportMuted = false;

    // Continuous wave bed nodes (created lazily on enable)
    this.waveGain = null;
    this.waveFilter = null;
    this.lastEventTime = {};
    this.stats = {
      jellyImpacts: 0,
      jellyRebounds: 0,
      jellyCracks: 0,
      ballClacks: 0,
      splashes: 0,
      waveUpdates: 0,
    };
  }

  _ensureContext() {
    if (this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(this.ctx.destination);

    // Build reusable 2-second pink-ish noise buffer
    const len = Math.floor(this.ctx.sampleRate * 2.0);
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = this.noiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      ch[i] = (b0 + b1 + b2 + w * 0.18) * 1.4;
    }

    // Continuous ambient wave roar loop
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 320;
    filter.Q.value = 0.65;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
    this.waveFilter = filter;
    this.waveGain = gain;
    return true;
  }

  async setEnabled(on) {
    this.enabled = !!on;
    if (this.enabled) {
      if (this._ensureContext() && this.ctx.state === 'suspended') {
        await this.ctx.resume().catch(() => {});
      }
      if (this.master && !this.exportMuted) {
        this.master.gain.setTargetAtTime(0.65, this.ctx.currentTime, 0.05);
      }
    } else if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.04);
    }
    return this.enabled;
  }

  setExportMuted(muted) {
    this.exportMuted = !!muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled && !this.exportMuted ? 0.65 : 0.0, this.ctx.currentTime, 0.02);
    }
  }

  _canPlay(key, minIntervalMs = 45) {
    if (!this.enabled || this.exportMuted || !this.ctx || this.ctx.state !== 'running') return false;
    const now = performance.now();
    if (now - (this.lastEventTime[key] || 0) < minIntervalMs) return false;
    this.lastEventTime[key] = now;
    return true;
  }

  playJellyImpact(intensity = 0.7, stiffness = 1.0) {
    this.stats.jellyImpacts++;
    if (!this._canPlay('jImp', 60)) return;
    const t = this.ctx.currentTime;
    const vol = Math.min(0.65, 0.14 + intensity * 0.45);

    // Sub thud + elastic jelly wobble
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const f0 = 62 + stiffness * 42 + intensity * 28;
    osc.frequency.setValueAtTime(f0 * 1.45, t);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + 0.12);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.85, t + 0.28);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.38);

    // Soft slap transient
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520 + intensity * 900, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 0.14);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.45, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    n.connect(lp);
    lp.connect(ng);
    ng.connect(this.master);
    n.start(t);
    n.stop(t + 0.18);
  }

  playJellyRebound(intensity = 0.5, stiffness = 1.0) {
    this.stats.jellyRebounds++;
    if (!this._canPlay('jReb', 110)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = 75 + stiffness * 45;
    osc.frequency.setValueAtTime(base * 0.8, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.4, t + 0.09);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(Math.min(0.28, 0.08 + intensity * 0.18), t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.34);
  }

  playJellyCrack(intensity = 0.8) {
    this.stats.jellyCracks++;
    if (!this._canPlay('jCrack', 50)) return;
    const t = this.ctx.currentTime;
    const vol = Math.min(0.55, 0.16 + intensity * 0.35);

    // Wet tearing crackle burst
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400 + Math.random() * 600, t);
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.14);
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(vol, t + 0.005);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(this.master);
    n.start(t);
    n.stop(t + 0.18);

    // Elastic snap
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240 + Math.random() * 90, t);
    osc.frequency.exponentialRampToValueAtTime(58, t + 0.075);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(vol * 0.32, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    osc.connect(og);
    og.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  playBallClack(intensity = 0.5, metallic = true) {
    this.stats.ballClacks++;
    if (!this._canPlay('clack', 55)) return;
    const t = this.ctx.currentTime;
    const vol = Math.min(0.4, 0.06 + intensity * 0.28);
    const freqs = metallic ? [310, 745, 1320] : [180, 420];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * (0.94 + Math.random() * 0.12), t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol / (idx + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.14 / (idx * 0.6 + 1));
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  playSplash(intensity = 0.6) {
    this.stats.splashes++;
    if (!this._canPlay('splash', 55)) return;
    const t = this.ctx.currentTime;
    const vol = Math.min(0.45, 0.08 + intensity * 0.32);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(850 + intensity * 950, t);
    bp.frequency.exponentialRampToValueAtTime(340, t + 0.28);
    bp.Q.value = 0.7;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(vol, t + 0.015);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(this.master);
    n.start(t);
    n.stop(t + 0.35);

    // Subtle rising bubble bloop
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const b0 = 260 + Math.random() * 240;
    osc.frequency.setValueAtTime(b0, t + 0.03);
    osc.frequency.exponentialRampToValueAtTime(b0 * 2.1, t + 0.11);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.001, t + 0.03);
    og.gain.linearRampToValueAtTime(vol * 0.22, t + 0.045);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(og);
    og.connect(this.master);
    osc.start(t + 0.03);
    osc.stop(t + 0.14);
  }

  updateWaveBed(level = 0, breakerEnergy = 0) {
    this.stats.waveUpdates++;
    if (!this.waveGain || !this.waveFilter || !this.ctx) return;
    const active = this.enabled && !this.exportMuted && this.ctx.state === 'running';
    const targetGain = active ? Math.min(0.42, level * 0.24 + breakerEnergy * 0.28) : 0;
    const targetFreq = 260 + level * 320 + breakerEnergy * 680;
    this.waveGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.12);
    this.waveFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.12);
  }
}
