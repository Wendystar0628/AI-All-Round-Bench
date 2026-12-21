/* 程序化音效：撞击 / 回弹 / 开裂 / 球碰撞 / 入水 / 造浪。
 * 纯 WebAudio 合成，无外部资源；首次用户交互后才允许播放（浏览器策略）。
 */
(function () {
  'use strict';
  const A = {
    ctx: null, master: null, noiseBuf: null, enabled: true, last: {},

    ensure() {
      try {
        if (!this.ctx) {
          const Ctor = window.AudioContext || window.webkitAudioContext;
          if (!Ctor) return null;
          this.ctx = new Ctor();
          this.master = this.ctx.createGain();
          this.master.gain.value = this.enabled ? 0.32 : 0.0;
          this.master.connect(this.ctx.destination);
          const n = Math.floor(this.ctx.sampleRate * 1.2);
          const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
          const d = buf.getChannelData(0);
          for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
          this.noiseBuf = buf;
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
      } catch (e) { return null; }
    },

    setEnabled(v) {
      this.enabled = !!v;
      if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.enabled ? 0.32 : 0.0, this.ctx.currentTime, 0.02);
    },

    _throttle(key, gap) {
      const t = this.ctx ? this.ctx.currentTime : 0;
      if (this.last[key] !== undefined && t - this.last[key] < gap) return false;
      this.last[key] = t; return true;
    },

    tone(f0, f1, dur, type, gain, delay) {
      const c = this.ctx, t = c.currentTime + (delay || 0);
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(0.012, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    },

    noise(dur, gain, type, f0, f1, q, delay) {
      const c = this.ctx, t = c.currentTime + (delay || 0);
      const s = c.createBufferSource(); s.buffer = this.noiseBuf;
      const f = c.createBiquadFilter(); f.type = type || 'lowpass'; f.Q.value = q || 0.8;
      f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(0.02, dur * 0.18));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(this.master);
      s.start(t); s.stop(t + dur + 0.02);
    },

    play(e) {
      if (!this.enabled || !e) return;
      if (!this.ensure()) return;
      const s = e.strength === undefined ? 0.6 : Math.max(0.05, Math.min(1, e.strength));
      switch (e.type) {
        case 'impact':
          if (!this._throttle('impact', 0.045)) return;
          this.tone(150 + 60 * s, 42, 0.22 + 0.18 * s, 'sine', 0.55 * s);
          this.noise(0.10 + 0.08 * s, 0.22 * s, 'lowpass', 1800, 260, 0.7);
          break;
        case 'rebound':
          if (!this._throttle('rebound', 0.08)) return;
          this.tone(220 + 180 * s, 520 + 220 * s, 0.16, 'sine', 0.22 * s);
          break;
        case 'crack':
          this.noise(0.16 + 0.12 * s, 0.42 * s, 'bandpass', 2400, 900, 1.6);
          this.tone(190, 55, 0.28, 'triangle', 0.38 * s);
          this.noise(0.30, 0.16 * s, 'highpass', 3200, 1400, 0.8, 0.03);
          break;
        case 'ballhit':
          if (!this._throttle('ballhit', 0.035)) return;
          this.tone(760 + 500 * s, 430 + 200 * s, 0.10, 'triangle', 0.20 * s);
          this.tone(1280, 980, 0.07, 'sine', 0.10 * s);
          break;
        case 'splash':
          if (!this._throttle('splash', 0.06)) return;
          this.noise(0.20 + 0.16 * s, 0.30 * s, 'lowpass', 3600, 480, 0.9);
          this.noise(0.10, 0.12 * s, 'highpass', 2600, 5200, 0.7, 0.02);
          break;
        case 'wave':
          if (!this._throttle('wave', 0.30)) return;
          this.noise(0.55, 0.16 * s, 'lowpass', 420, 170, 0.6);
          this.tone(70, 48, 0.50, 'sine', 0.16 * s);
          break;
        case 'release':
          this.noise(0.16, 0.10, 'bandpass', 900, 380, 0.9);
          break;
        default: break;
      }
    },
  };

  // 浏览器要求先与页面交互才允许播放声音
  const unlock = () => { A.ensure(); };
  window.addEventListener('pointerdown', unlock, { once: false });
  window.addEventListener('keydown', unlock, { once: false });

  window.AudioFX = A;
})();
