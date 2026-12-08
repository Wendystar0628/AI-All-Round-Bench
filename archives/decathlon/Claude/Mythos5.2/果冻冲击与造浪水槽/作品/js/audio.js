// WebAudio 合成音效：所有声音由事件强度实时合成，无外部音频文件
export class Sound {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.last = {};
    const unlock = () => this._init();
    window.addEventListener('pointerdown', unlock, { once: false });
    window.addEventListener('keydown', unlock, { once: false });
  }
  _init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      this.ctx = new C();
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = this.enabled ? 0.8 : 0;
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
      this.master.connect(comp); comp.connect(c.destination);
      const len = c.sampleRate * 2;
      this.noise = c.createBuffer(1, len, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // 造浪电机与浪声：持续音，增益随状态变化
      this.motor = c.createOscillator(); this.motor.type = 'sawtooth'; this.motor.frequency.value = 46;
      const mf = c.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 260;
      this.motorGain = c.createGain(); this.motorGain.gain.value = 0;
      this.motor.connect(mf); mf.connect(this.motorGain); this.motorGain.connect(this.master); this.motor.start();
      const surf = c.createBufferSource(); surf.buffer = this.noise; surf.loop = true;
      this.surfFilter = c.createBiquadFilter(); this.surfFilter.type = 'lowpass'; this.surfFilter.frequency.value = 700;
      this.surfGain = c.createGain(); this.surfGain.gain.value = 0;
      surf.connect(this.surfFilter); this.surfFilter.connect(this.surfGain); this.surfGain.connect(this.master); surf.start();
    } catch (e) { this.ctx = null; }
  }
  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }
  _ok(type, gap = 0.04) {
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return false;
    const t = this.ctx.currentTime;
    if (this.last[type] && t - this.last[type] < gap) return false;
    this.last[type] = t;
    return true;
  }
  _pan(p) { const n = this.ctx.createStereoPanner(); n.pan.value = Math.max(-1, Math.min(1, p || 0)); n.connect(this.master); return n; }
  _tone(freq, f2, dur, gain, type, out, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  _noise(dur, gain, ftype, f1, f2, q, out, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = ftype; f.Q.value = q || 0.8;
    f.frequency.setValueAtTime(f1, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  play(type, strength = 1, pan = 0, extra = {}) {
    if (!this._ok(type, extra.gap ?? 0.05)) return;
    const s = Math.max(0, Math.min(1.6, strength));
    const out = this._pan(pan);
    switch (type) {
      case 'jellyHit': // 沉闷的“噗”+ 果冻的湿软声
        this._tone(110 - 30 * Math.min(1, s), 38, 0.35 + 0.2 * s, 0.55 * s + 0.1, 'sine', out);
        this._noise(0.18 + 0.12 * s, 0.35 * s, 'lowpass', 900, 180, 1.2, out);
        this._tone(260, 140, 0.25, 0.08 * s, 'triangle', out, 0.02);
        break;
      case 'rebound': // 回弹的“啵嘤”
        { const c = this.ctx, t = c.currentTime; const o = c.createOscillator(); o.type = 'sine';
          o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(230 + 60 * s, t + 0.08); o.frequency.exponentialRampToValueAtTime(110, t + 0.45);
          const lfo = c.createOscillator(); lfo.frequency.value = 13; const lg = c.createGain(); lg.gain.value = 18; lfo.connect(lg); lg.connect(o.frequency);
          const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18 + 0.15 * s, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
          o.connect(g); g.connect(out); o.start(t); lfo.start(t); o.stop(t + 0.55); lfo.stop(t + 0.55); }
        break;
      case 'crack': // 撕裂：密集的高频碎响 + 低频闷裂
        for (let i = 0; i < 6; i++) this._noise(0.05 + Math.random() * 0.05, 0.25 + 0.2 * Math.random(), 'bandpass', 1800 + Math.random() * 2500, 900, 2.5, out, i * 0.018 + Math.random() * 0.01);
        this._noise(0.35, 0.4, 'lowpass', 500, 120, 1, out);
        this._tone(70, 40, 0.3, 0.35, 'sine', out);
        break;
      case 'tableHit':
        this._tone(170 + 40 * Math.random(), 90, 0.22, 0.35 * s, 'sine', out);
        this._noise(0.06, 0.4 * s, 'bandpass', 1500, 700, 1.5, out);
        break;
      case 'ballHit': { // 钢球清脆、石球低沉
        const stone = extra.stone;
        const base = stone ? 900 : 2100;
        [1, 1.58, 2.37, 3.4].forEach((k, i) => this._tone(base * k * (0.97 + 0.06 * Math.random()), null, (stone ? 0.08 : 0.35) / (1 + i * 0.6), (0.22 * s) / (1 + i), 'sine', out));
        this._noise(0.03, 0.4 * s, 'highpass', 2500, null, 0.7, out);
        break; }
      case 'rimHit':
        [1, 2.76, 5.4].forEach((k, i) => this._tone(620 * k, null, 0.5 / (1 + i), 0.12 * s / (1 + i), 'sine', out));
        break;
      case 'splash': { // 入水：先“噗通”后水花
        const d = 0.25 + 0.35 * Math.min(1, s);
        this._tone(220 + 120 * Math.random(), 60, 0.12 + 0.1 * s, 0.25 * s, 'sine', out);
        this._noise(d, 0.45 * s + 0.05, 'bandpass', 2600, 500, 0.9, out, 0.01);
        for (let i = 0; i < 3; i++) this._tone(500 + Math.random() * 700, 1400, 0.05, 0.05 * s, 'sine', out, 0.08 + i * 0.05 + Math.random() * 0.04);
        break; }
      case 'clack':
        this._tone(1200 + 300 * Math.random(), null, 0.08, 0.15 * s, 'sine', out);
        break;
    }
  }
  // 造浪电机和浪声的持续量
  setAmbient(motor, surf) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    this.motorGain.gain.setTargetAtTime(this.enabled ? Math.min(0.25, motor * 0.25) : 0, t, 0.1);
    this.motor.frequency.setTargetAtTime(40 + 30 * Math.min(1, motor), t, 0.1);
    this.surfGain.gain.setTargetAtTime(this.enabled ? Math.min(0.6, surf * 0.6) : 0, t, 0.15);
    this.surfFilter.frequency.setTargetAtTime(400 + 1600 * Math.min(1, surf), t, 0.15);
  }
}
