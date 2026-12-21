'use strict';

class SoundEngine {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.waveSource = null;
    this.waveGain = null;
    this.lastWave = 0;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.42; this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = last * 0.72 + (Math.random() * 2 - 1) * 0.28; data[i] = last; }
      this.startWaveAmbient();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setEnabled(v) {
    this.enabled = v;
    if (v) this.unlock();
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(v ? 0.42 : 0.0, this.ctx.currentTime, 0.05);
  }

  noise(duration, gain, freq = 900, q = 0.8, type = 'bandpass') {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter); filter.connect(g); g.connect(this.master); src.start(t); src.stop(t + duration + 0.03);
  }

  tone(freq, endFreq, duration, gain, type = 'sine') {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(endFreq, 20), t + duration);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + duration + 0.02);
  }

  impact(strength = 1, jelly = true) {
    this.unlock();
    this.tone(jelly ? 115 : 165, jelly ? 48 : 62, 0.28, 0.34 * strength, 'sine');
    this.noise(0.16, 0.20 * strength, jelly ? 420 : 720, 0.7);
    if (jelly) this.tone(240, 155, 0.42, 0.07 * strength, 'triangle');
  }

  bounce(strength = 1) { this.tone(190, 105, 0.16, 0.12 * strength, 'triangle'); this.noise(0.07, 0.06 * strength, 1100, 0.6); }
  crack() { this.noise(0.34, 0.48, 2300, 0.4, 'highpass'); this.tone(90, 38, 0.42, 0.28, 'sawtooth'); }
  splash(strength = 1) { this.noise(0.48, 0.27 * strength, 1250, 0.55); this.tone(155, 62, 0.22, 0.10 * strength); }
  collision(strength = 1) { this.tone(420, 230, 0.07, 0.08 * strength, 'triangle'); this.noise(0.05, 0.05 * strength, 1800, 0.8); }

  startWaveAmbient() {
    if (!this.ctx || this.waveSource) return;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuffer; src.loop = true;
    const filter = this.ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 520; filter.Q.value = 0.5;
    const gain = this.ctx.createGain(); gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(this.master); src.start();
    this.waveSource = src; this.waveGain = gain; this.waveFilter = filter;
  }

  updateWave(amp) {
    if (!this.ctx || !this.waveGain) return;
    const t = this.ctx.currentTime;
    this.waveGain.gain.setTargetAtTime(amp * 0.12, t, 0.18);
    this.waveFilter.frequency.setTargetAtTime(360 + amp * 780, t, 0.2);
    this.lastWave = amp;
  }
}
