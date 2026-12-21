'use strict';
/* 音效（WebAudio）：全部由仿真事件驱动，响度/音高随冲击强度、果冻刚度、球密度变化。
   浏览器要求用户手势后才能发声：首次点击界面时调用 unlock()。 */
(function () {
  const G = window.G;
  const A = {
    ctx: null, enabled: false, master: null, noise: null, water: null, paddle: null, last: {},
    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        const ctx = new AC();
        this.ctx = ctx;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
        this.master = ctx.createGain(); this.master.gain.value = this.enabled ? 0.85 : 0;
        this.master.connect(comp); comp.connect(ctx.destination);
        // 白噪声缓冲
        const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        let s = 1234567;
        for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
        this.noise = buf;
        // 水体环境声：带通噪声，音量随水面起伏变化
        const mk = (freq, q) => {
          const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
          const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
          const g = ctx.createGain(); g.gain.value = 0;
          src.connect(f); f.connect(g); g.connect(this.master); src.start();
          return { f, g };
        };
        this.water = mk(700, 0.6);
        this.paddle = mk(140, 1.2);
      } catch (e) { this.ctx = null; }
    },
    setEnabled(on) {
      this.enabled = !!on;
      if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.85 : 0, this.ctx.currentTime, 0.03);
    },
    ok(key, gap) {
      if (!this.ctx || !this.enabled) return false;
      const t = this.ctx.currentTime;
      if (this.last[key] && t - this.last[key] < gap) return false;
      this.last[key] = t; return true;
    },
    env(g, t, a, peak, dur) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + dur);
    },
    tone(type, f0, f1, peak, dur, t, a) {
      const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      this.env(g, t, a || 0.004, peak, dur);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + (a || 0.004) + 0.05);
      return o;
    },
    burst(ftype, freq, q, peak, dur, t, a, f1) {
      const ctx = this.ctx, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = this.noise; src.loop = true;
      f.type = ftype; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
      if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      this.env(g, t, a || 0.003, peak, dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t, Math.random() * 1.5); src.stop(t + dur + (a || 0.003) + 0.05);
    },
    // ---- 场景一
    impact(mag, stiffness) {
      if (!this.ok('impact', 0.05)) return;
      const t = this.ctx.currentTime, st = Math.sqrt((stiffness || 26000) / 26000);
      const f = 78 * st + 22;
      // 低频“咚”+ 果冻的颤动（调频）
      const o = this.tone('sine', f * 1.5, f * 0.8, 0.75 * mag + 0.08, 0.42 + 0.25 * mag, t);
      const lfo = this.ctx.createOscillator(), lg = this.ctx.createGain();
      lfo.frequency.value = 11 + 5 * st; lg.gain.setValueAtTime(16 * mag, t); lg.gain.exponentialRampToValueAtTime(0.5, t + 0.6);
      lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + 0.9);
      this.tone('triangle', f * 3.1, f * 2.2, 0.16 * mag, 0.16, t);
      this.burst('lowpass', 520, 0.7, 0.5 * mag, 0.09, t);
    },
    rebound(mag) {
      if (!this.ok('rebound', 0.08)) return;
      const t = this.ctx.currentTime;
      this.tone('sine', 150, 240, 0.26 * mag, 0.22, t, 0.012);
      this.tone('sine', 300, 420, 0.07 * mag, 0.14, t, 0.012);
    },
    crack(mag) {
      if (!this.ok('crack', 0.04)) return;
      const t = this.ctx.currentTime;
      this.burst('highpass', 2600, 0.8, 0.55 * mag + 0.1, 0.11, t, 0.001);
      this.burst('bandpass', 900, 2.0, 0.4 * mag + 0.05, 0.2, t + 0.012, 0.002, 300);
      for (let i = 0; i < 3; i++) this.burst('highpass', 4200, 1.0, 0.22 * mag, 0.025, t + 0.03 + i * 0.045 + Math.random() * 0.02, 0.001);
    },
    thud(mag, metal) {
      if (!this.ok('thud', 0.04)) return;
      const t = this.ctx.currentTime;
      this.tone('sine', 105, 48, 0.6 * mag + 0.05, 0.16, t);
      this.burst('lowpass', 380, 0.7, 0.35 * mag, 0.07, t);
      if (metal) this.tone('sine', 1750, 1700, 0.05 * mag, 0.18, t);
    },
    clink(mag, metal) {
      if (!this.ok('clink', 0.035)) return;
      const t = this.ctx.currentTime, b = metal ? 1 : 0.42;
      this.tone('sine', 2150 * b, 2140 * b, 0.22 * mag, 0.26, t, 0.001);
      this.tone('sine', 3420 * b, 3400 * b, 0.13 * mag, 0.18, t, 0.001);
      this.tone('sine', 5230 * b, 5200 * b, 0.07 * mag, 0.11, t, 0.001);
      this.burst('highpass', 3000, 0.7, 0.16 * mag, 0.02, t, 0.001);
    },
    // ---- 场景二
    splash(mag, rho) {
      if (!this.ok('splash', 0.03)) return;
      const t = this.ctx.currentTime, heavy = Math.min(1.6, Math.sqrt((rho || 1000) / 1000));
      this.burst('bandpass', 2400, 0.7, 0.5 * mag, 0.42 + 0.3 * mag, t, 0.008, 600);
      this.burst('highpass', 3800, 0.6, 0.22 * mag, 0.6 * mag + 0.2, t + 0.03, 0.02);
      this.tone('sine', 210 / heavy, 62 / heavy, 0.5 * mag * heavy, 0.24, t + 0.01);
    },
    clack(mag) {
      if (!this.ok('clack', 0.03)) return;
      const t = this.ctx.currentTime;
      this.tone('sine', 1320, 1290, 0.16 * mag, 0.09, t, 0.001);
      this.tone('sine', 2480, 2450, 0.08 * mag, 0.06, t, 0.001);
      this.burst('bandpass', 1800, 1.5, 0.14 * mag, 0.03, t, 0.001);
    },
    // 水体环境声：level 0..1（由水面起伏均方根换算），paddle 0..1（造浪板速度）
    setWater(level, paddle) {
      if (!this.ctx || !this.enabled) return;
      const t = this.ctx.currentTime;
      this.water.g.gain.setTargetAtTime(0.02 + 0.2 * Math.min(1, level), t, 0.12);
      this.water.f.frequency.setTargetAtTime(520 + 900 * Math.min(1, level), t, 0.2);
      this.paddle.g.gain.setTargetAtTime(0.3 * Math.min(1, paddle), t, 0.08);
    },
    silence() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.water.g.gain.setTargetAtTime(0, t, 0.1); this.paddle.g.gain.setTargetAtTime(0, t, 0.1);
    },
  };
  G.Audio = A;
})();
