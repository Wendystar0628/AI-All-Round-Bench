// Synthesized sound effects (WebAudio) — no audio files, fully offline.
export class AudioSys {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.waveGain = null;
    this.waveFilter = null;
    this.waveSrc = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    // shared noise buffer
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
  }

  setEnabled(b) {
    this.enabled = b;
    if (b) {
      this.ensure();
      if (this.master) this.master.gain.value = 0.55;
    } else if (this.master) {
      this.master.gain.value = 0.0;
    }
  }

  _noise(dur) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    return src;
  }

  _env(gainNode, t0, attack, peak, decay) {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t0);
    g.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + attack);
    g.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  }

  thud(strength = 1, pitch = 1) {
    if (!this.enabled || !this.ctx) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160 * pitch, t0);
    osc.frequency.exponentialRampToValueAtTime(45 * pitch, t0 + 0.18);
    const g = this.ctx.createGain();
    this._env(g, t0, 0.005, 0.5 * strength, 0.22);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + 0.3);
    // noise transient
    const n = this._noise();
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'lowpass'; nf.frequency.value = 900;
    const ng = this.ctx.createGain();
    this._env(ng, t0, 0.003, 0.25 * strength, 0.08);
    n.connect(nf); nf.connect(ng); ng.connect(this.master);
    n.start(t0); n.stop(t0 + 0.12);
  }

  boing(strength = 1, softness = 0.5) {
    if (!this.enabled || !this.ctx) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const base = 220 - softness * 120;
    osc.frequency.setValueAtTime(base, t0);
    // wobble
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 9 + softness * 6;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 60 + softness * 80;
    lfo.connect(lfoGain); lfoGain.connect(osc.frequency);
    osc.frequency.exponentialRampToValueAtTime(base * 0.5, t0 + 0.5);
    const g = this.ctx.createGain();
    this._env(g, t0, 0.01, 0.22 * strength, 0.55);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); lfo.start(t0);
    osc.stop(t0 + 0.7); lfo.stop(t0 + 0.7);
  }

  crack(strength = 1) {
    if (!this.enabled || !this.ctx) return;
    const t0 = this.ctx.currentTime;
    for (let i = 0; i < 5; i++) {
      const t = t0 + i * 0.035 + Math.random() * 0.02;
      const n = this._noise();
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1800 + Math.random() * 2500;
      f.Q.value = 2.5;
      const g = this.ctx.createGain();
      this._env(g, t, 0.002, (0.3 - i * 0.04) * strength, 0.05);
      n.connect(f); f.connect(g); g.connect(this.master);
      n.start(t); n.stop(t + 0.08);
    }
    this.thud(0.6 * strength, 0.7);
  }

  click(strength = 1) {
    if (!this.enabled || !this.ctx) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 1400 + Math.random() * 600;
    const g = this.ctx.createGain();
    this._env(g, t0, 0.002, 0.08 * strength, 0.03);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + 0.05);
  }

  splash(strength = 1) {
    if (!this.enabled || !this.ctx) return;
    const t0 = this.ctx.currentTime;
    const n = this._noise();
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(4000, t0);
    f.frequency.exponentialRampToValueAtTime(500, t0 + 0.4);
    const g = this.ctx.createGain();
    this._env(g, t0, 0.008, 0.4 * strength, 0.45);
    n.connect(f); f.connect(g); g.connect(this.master);
    n.start(t0); n.stop(t0 + 0.55);
    // bubbles
    for (let i = 0; i < 4; i++) {
      const t = t0 + 0.05 + Math.random() * 0.3;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const f0 = 400 + Math.random() * 500;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * 2.2, t + 0.06);
      const bg = this.ctx.createGain();
      this._env(bg, t, 0.005, 0.05 * strength, 0.07);
      osc.connect(bg); bg.connect(this.master);
      osc.start(t); osc.stop(t + 0.1);
    }
  }

  whoosh(strength = 1) {
    if (!this.enabled || !this.ctx) return;
    const t0 = this.ctx.currentTime;
    const n = this._noise();
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(300, t0);
    f.frequency.exponentialRampToValueAtTime(1200, t0 + 0.25);
    f.Q.value = 1.2;
    const g = this.ctx.createGain();
    this._env(g, t0, 0.05, 0.12 * strength, 0.3);
    n.connect(f); f.connect(g); g.connect(this.master);
    n.start(t0); n.stop(t0 + 0.4);
  }

  startWaveLoop() {
    if (!this.enabled || !this.ctx || this.waveSrc) return;
    const src = this._noise();
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 400;
    const g = this.ctx.createGain();
    g.gain.value = 0.0;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start();
    this.waveSrc = src; this.waveFilter = f; this.waveGain = g;
  }

  setWaveEnergy(e) {
    if (!this.waveGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.waveGain.gain.setTargetAtTime(0.16 * e, t, 0.15);
    this.waveFilter.frequency.setTargetAtTime(250 + 500 * e, t, 0.2);
  }

  stopWaveLoop() {
    if (this.waveSrc) {
      try { this.waveSrc.stop(); } catch (e) { /* already stopped */ }
      this.waveSrc = null; this.waveGain = null; this.waveFilter = null;
    }
  }

  play(ev) {
    if (!this.enabled) return;
    this.ensure();
    if (!this.ctx) return;
    switch (ev.type) {
      case 'impact': this.thud(ev.strength, 0.9); this.boing(ev.strength * 0.8, 0.5); break;
      case 'crack': this.crack(ev.strength); break;
      case 'bounce': this.thud(ev.strength * 0.7, 1.4); break;
      case 'click': this.click(ev.strength); break;
      case 'whoosh': this.whoosh(ev.strength); break;
      case 'splash': this.splash(ev.strength); break;
      case 'waveStart': this.whoosh(0.8); this.startWaveLoop(); break;
      case 'waveStop': this.stopWaveLoop(); break;
      default: break;
    }
  }
}
