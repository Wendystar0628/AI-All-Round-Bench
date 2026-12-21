// ============================================================================
// 音效：WebAudio 实时合成（撞击/回弹/开裂/碰撞/入水/造浪），可开关
// ============================================================================
export class Sfx {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
    this.waveNodes = null;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    // 造浪循环噪声
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 300; bp.Q.value = 0.7;
    const g = this.ctx.createGain(); g.gain.value = 0;
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start();
    this.waveNodes = { g, bp };
  }
  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.55 : 0;
  }
  _noise(dur, { freq = 800, q = 1, gain = 0.5, type = 'lowpass', sweepTo = 0 } = {}) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo > 0) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  }
  _tone(freq, dur, { gain = 0.3, type = 'sine', slideTo = 0 } = {}) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo > 0) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  thud(strength = 0.5) {           // 重击果冻/落地
    this._noise(0.16 + strength * 0.12, { freq: 300 + strength * 500, q: 0.8, gain: 0.25 + strength * 0.5, type: 'lowpass', sweepTo: 90 });
    this._tone(70 + strength * 60, 0.22, { gain: 0.35 * strength + 0.1, type: 'sine', slideTo: 38 });
  }
  boing(strength = 0.4) {          // 果冻回弹振荡
    this._tone(160 + Math.random() * 60, 0.3, { gain: 0.12 * strength + 0.04, type: 'triangle', slideTo: 90 });
  }
  crack() {                        // 开裂
    this._noise(0.09, { freq: 3500, q: 2, gain: 0.55, type: 'highpass' });
    this._noise(0.22, { freq: 900, q: 1, gain: 0.4, type: 'bandpass', sweepTo: 200 });
    this._tone(220, 0.12, { gain: 0.2, type: 'square', slideTo: 60 });
  }
  clack(strength = 0.5) {          // 球体碰撞
    this._tone(1400 + Math.random() * 800, 0.07, { gain: 0.16 * strength + 0.05, type: 'square', slideTo: 500 });
    this._noise(0.05, { freq: 2600, q: 3, gain: 0.2 * strength, type: 'bandpass' });
  }
  splash(strength = 0.5) {         // 入水
    this._noise(0.3 + strength * 0.25, { freq: 1200, q: 0.6, gain: 0.2 + strength * 0.35, type: 'bandpass', sweepTo: 2600 });
    this._noise(0.5, { freq: 500, q: 0.5, gain: 0.15 * strength, type: 'lowpass', sweepTo: 120 });
  }
  setWaveLevel(v) {                // 造浪声（0..1）
    if (this.waveNodes && this.ctx && this.enabled) {
      const t = this.ctx.currentTime;
      this.waveNodes.g.gain.setTargetAtTime(Math.min(0.4, v * 0.4), t, 0.15);
      this.waveNodes.bp.frequency.setTargetAtTime(240 + v * 420, t, 0.2);
    }
  }
}
