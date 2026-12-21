// ============ WebAudio 合成音频: 三张图各自的环境音乐 + 音效 ============
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null; this.musicGain = null; this.sfxGain = null;
    this.muted = false;
    this.musicVol = 0.6; this.sfxVol = 0.8;
    this.started = false;
    this.mapIdx = 0;
    this.musicTimer = null;
    this.step = 0;
    this.nextT = 0;
  }
  // 首次用户手势后调用
  start() {
    if (this.started) return;
    this.started = true;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.musicGain.connect(this.master);
    this.sfxGain.connect(this.master);
    this._applyVol();
    this.nextT = this.ctx.currentTime + 0.1;
    this.musicTimer = setInterval(() => this._musicTick(), 100);
  }
  _applyVol() {
    if (!this.ctx) return;
    const m = this.muted ? 0 : this.musicVol;
    const s = this.muted ? 0 : this.sfxVol;
    this.musicGain.gain.setTargetAtTime(m * 0.5, this.ctx.currentTime, 0.1);
    this.sfxGain.gain.setTargetAtTime(s, this.ctx.currentTime, 0.05);
    this.master.gain.setTargetAtTime(1, this.ctx.currentTime, 0.05);
  }
  setMusicVol(v) { this.musicVol = v; this._applyVol(); }
  setSfxVol(v) { this.sfxVol = v; this._applyVol(); }
  setMuted(m) { this.muted = m; this._applyVol(); }

  setMap(i) { this.mapIdx = i; this.step = 0; }

  // 每张地图不同的音乐: 调式/速度/音色不同
  _musicTick() {
    if (!this.ctx || this.muted) return;
    const cfg = [
      { root: 110.0, scale: [0, 3, 5, 7, 10], bpm: 92, wave: 'triangle', bass: 'sine', pad: 0.5 },   // 企业网: 冷峻
      { root: 98.0, scale: [0, 2, 5, 7, 9], bpm: 118, wave: 'sawtooth', bass: 'square', pad: 0.35 },  // 骨干: 紧凑
      { root: 87.3, scale: [0, 1, 5, 6, 10], bpm: 76, wave: 'sine', bass: 'sine', pad: 0.7 },        // 工控: 幽暗
    ][this.mapIdx] || {};
    const spb = 60 / cfg.bpm / 2; // 八分音符
    while (this.nextT < this.ctx.currentTime + 0.25) {
      this._playStep(this.step, this.nextT, spb, cfg);
      this.step++;
      this.nextT += spb;
    }
  }
  _playStep(s, t, spb, cfg) {
    const { root, scale, wave, bass, pad } = cfg;
    const bar = Math.floor(s / 8) % 4;
    // 低音
    if (s % 2 === 0) {
      const deg = [0, 0, 3, 2][bar];
      this._tone(bass, root / 2 * Math.pow(2, scale[deg % scale.length] / 12), t, spb * 1.8, 0.5, this.musicGain);
    }
    // 和弦垫
    if (s % 8 === 0) {
      const chord = [[0, 2, 4], [3, 0, 2], [1, 3, 0], [2, 4, 1]][bar];
      for (const d of chord) this._tone('sine', root * 2 * Math.pow(2, scale[d % scale.length] / 12), t, spb * 8, 0.12 * pad * 2, this.musicGain);
    }
    //琶音
    if (s % 2 === 1) {
      const seq = [0, 2, 4, 3, 1, 4, 2, 3];
      const d = seq[(s + bar * 2) % seq.length];
      this._tone(wave, root * 4 * Math.pow(2, scale[d % scale.length] / 12), t, spb * 0.9, 0.06, this.musicGain);
    }
    // 环境噪声鼓点
    if (s % 4 === 2) this._noise(t, spb * 0.4, 0.05, 1200, this.musicGain);
  }
  _tone(type, freq, t, dur, vol, out) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }
  _noise(t, dur, vol, freq, out) {
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(out);
    src.start(t);
  }
  // ---------- 音效 ----------
  _sfx(fn) { if (!this.ctx || this.muted) return; fn(this.ctx.currentTime); }
  shoot() { this._sfx(t => { this._tone('square', 880 + Math.random() * 220, t, 0.06, 0.08, this.sfxGain); }); }
  pierce() { this._sfx(t => { this._tone('sawtooth', 220, t, 0.18, 0.1, this.sfxGain); this._tone('sawtooth', 440, t + 0.05, 0.15, 0.08, this.sfxGain); }); }
  aoe() { this._sfx(t => { this._noise(t, 0.25, 0.12, 500, this.sfxGain); this._tone('sine', 180, t, 0.25, 0.12, this.sfxGain); }); }
  hit() { this._sfx(t => this._noise(t, 0.05, 0.06, 2500, this.sfxGain)); }
  boom(boss) { this._sfx(t => { this._noise(t, boss ? 0.7 : 0.35, boss ? 0.25 : 0.15, 300, this.sfxGain); this._tone('sine', boss ? 70 : 110, t, boss ? 0.6 : 0.3, 0.2, this.sfxGain); }); }
  melee() { this._sfx(t => { this._noise(t, 0.08, 0.1, 900, this.sfxGain); }); }
  deploy() { this._sfx(t => { this._tone('triangle', 330, t, 0.12, 0.15, this.sfxGain); this._tone('triangle', 495, t + 0.08, 0.15, 0.15, this.sfxGain); }); }
  sell() { this._sfx(t => { this._tone('triangle', 495, t, 0.1, 0.12, this.sfxGain); this._tone('triangle', 330, t + 0.07, 0.12, 0.12, this.sfxGain); }); }
  upgrade() { this._sfx(t => { [440, 554, 659, 880].forEach((f, i) => this._tone('triangle', f, t + i * 0.07, 0.16, 0.13, this.sfxGain)); }); }
  skill() { this._sfx(t => { this._tone('sine', 660, t, 0.3, 0.15, this.sfxGain); this._tone('sine', 990, t + 0.1, 0.35, 0.13, this.sfxGain); }); }
  heal() { this._sfx(t => this._tone('sine', 740, t, 0.15, 0.08, this.sfxGain)); }
  isolate() { this._sfx(t => { this._tone('square', 220, t, 0.2, 0.12, this.sfxGain); this._tone('square', 330, t + 0.12, 0.25, 0.12, this.sfxGain); }); }
  unisolate() { this._sfx(t => { this._tone('square', 330, t, 0.15, 0.1, this.sfxGain); this._tone('square', 220, t + 0.1, 0.2, 0.1, this.sfxGain); }); }
  downgrade() { this._sfx(t => { this._tone('sawtooth', 400, t, 0.3, 0.1, this.sfxGain); this._tone('sawtooth', 200, t + 0.15, 0.35, 0.1, this.sfxGain); }); }
  restore() { this._sfx(t => { this._tone('triangle', 523, t, 0.15, 0.12, this.sfxGain); this._tone('triangle', 784, t + 0.1, 0.2, 0.12, this.sfxGain); }); }
  wave() { this._sfx(t => { this._tone('square', 392, t, 0.12, 0.12, this.sfxGain); this._tone('square', 523, t + 0.12, 0.12, 0.12, this.sfxGain); this._tone('square', 659, t + 0.24, 0.2, 0.12, this.sfxGain); }); }
  alarm() { this._sfx(t => { for (let i = 0; i < 3; i++) this._tone('square', 880, t + i * 0.18, 0.12, 0.1, this.sfxGain); }); }
  leak() { this._sfx(t => { this._tone('sawtooth', 160, t, 0.4, 0.18, this.sfxGain); this._noise(t, 0.3, 0.12, 400, this.sfxGain); }); }
  boss() { this._sfx(t => { this._tone('sawtooth', 55, t, 1.2, 0.25, this.sfxGain); this._tone('sawtooth', 82.5, t + 0.1, 1.1, 0.2, this.sfxGain); this._noise(t + 0.2, 0.8, 0.15, 150, this.sfxGain); }); }
  bossSkill() { this._sfx(t => { this._tone('square', 1200, t, 0.1, 0.1, this.sfxGain); this._tone('square', 900, t + 0.12, 0.15, 0.1, this.sfxGain); }); }
  reveal() { this._sfx(t => this._tone('sine', 1200, t, 0.08, 0.08, this.sfxGain)); }
  denied() { this._sfx(t => { this._tone('square', 140, t, 0.15, 0.12, this.sfxGain); this._tone('square', 110, t + 0.12, 0.2, 0.12, this.sfxGain); }); }
  ui() { this._sfx(t => this._tone('triangle', 700, t, 0.05, 0.08, this.sfxGain)); }
  win() { this._sfx(t => [523, 659, 784, 1047].forEach((f, i) => this._tone('triangle', f, t + i * 0.15, 0.4, 0.15, this.sfxGain))); }
  lose() { this._sfx(t => [392, 330, 262, 196].forEach((f, i) => this._tone('sawtooth', f, t + i * 0.2, 0.5, 0.12, this.sfxGain))); }
}
