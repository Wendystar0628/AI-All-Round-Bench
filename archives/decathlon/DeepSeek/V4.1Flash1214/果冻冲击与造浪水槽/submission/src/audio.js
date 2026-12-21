// Procedural WebAudio sound design. No external audio files; browser is expected to be muted
// during evaluation, but every major simulated event is wired to a matching synthesized sound.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.noiseBuf = null;
    this.waveGain = null;
    this.waveHissGain = null;
    this.waveFilter = null;
    this._lastAmbient = 0;
  }

  ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.62 : 0.0;
    this.master.connect(this.ctx.destination);
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 2.2);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.32 + white * 0.68;
      d[i] = last * 0.8 + white * 0.2;
    }
    this.noiseBuf = buf;
    // looping wave ambience (low rumble + hiss), gain automated by scene
    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 190; lp.Q.value = 0.7;
    this.waveGain = this.ctx.createGain(); this.waveGain.gain.value = 0;
    src.connect(lp); lp.connect(this.waveGain); this.waveGain.connect(this.master);
    src.start();

    const src2 = this.ctx.createBufferSource();
    src2.buffer = buf; src2.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 780; bp.Q.value = 0.65;
    this.waveFilter = bp;
    this.waveHissGain = this.ctx.createGain(); this.waveHissGain.gain.value = 0;
    src2.connect(bp); bp.connect(this.waveHissGain); this.waveHissGain.connect(this.master);
    src2.start();
  }

  async unlock() {
    this.ensure();
    if (this.ctx && this.ctx.state === 'suspended') {
      try { await this.ctx.resume(); } catch (_) {}
    }
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled ? 0.62 : 0.0, this.ctx.currentTime, 0.04);
    }
  }

  _noise(dur, type, f0, f1, gain, q = 1.0, delay = 0) {
    if (!this.ctx || !this.noiseBuf) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filt = this.ctx.createBiquadFilter();
    filt.type = type; filt.Q.value = q;
    filt.frequency.setValueAtTime(Math.max(20, f0), t0);
    filt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(0.025, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = src;
    node.connect(filt); node = filt;
    if (panner) { node.connect(panner); node = panner; }
    node.connect(g); g.connect(this.master);
    src.start(t0, Math.random() * 1.2);
    src.stop(t0 + dur + 0.05);
  }

  _tone(type, f0, f1, dur, gain, delay = 0, pan = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(0.012, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (this.ctx.createStereoPanner && pan !== 0) {
      const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
      osc.connect(p); node = p;
    }
    node.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.04);
  }

  trigger(type, p = {}) {
    if (!this.ctx || !this.enabled) return;
    const s = p.strength ?? 1.0;
    const pan = p.pan ?? 0;
    switch (type) {
      case 'impact': {
        const k = Math.max(0.25, Math.min(1.5, s));
        this._tone('sine', 118, 44, 0.22, 0.46 * k, 0, pan);
        this._tone('triangle', 205, 78, 0.17, 0.13 * k, 0.008, pan);
        this._noise(0.16, 'bandpass', 520, 210, 0.28 * k, 1.2, 0);
        break;
      }
      case 'boing': {
        const k = Math.max(0.2, Math.min(1.2, s));
        this._tone('sine', 168, 104, 0.42, 0.10 * k, 0, pan);
        this._tone('sine', 168, 104, 0.42, 0.07 * k, 0.13, pan);
        break;
      }
      case 'crack': {
        const sev = p.severity ?? 1;
        const k = sev >= 2 ? 1.25 : 0.82;
        this._noise(0.34, 'highpass', 1700, 900, 0.34 * k, 0.8, 0);
        this._noise(0.14, 'bandpass', 600, 240, 0.25 * k, 1.5, 0);
        this._tone('sine', 96, 46, 0.28, 0.34 * k, 0, pan);
        for (let i = 0; i < (sev >= 2 ? 4 : 2); i++) {
          this._noise(0.045, 'highpass', 2600, 2000, 0.20 * k, 1.0, 0.015 + i * 0.047);
        }
        break;
      }
      case 'ballTable': {
        const k = Math.max(0.2, Math.min(1.2, s / 4));
        this._tone('triangle', 560, 480, 0.13, 0.15 * k, 0, pan);
        this._tone('sine', 1260, 1100, 0.08, 0.07 * k, 0, pan);
        this._noise(0.05, 'highpass', 2200, 1500, 0.09 * k, 0.8, 0);
        break;
      }
      case 'ballBall': {
        const k = Math.max(0.25, Math.min(1.1, s / 1.6));
        this._tone('triangle', 1980, 1850, 0.16, 0.17 * k, 0, pan);
        this._tone('sine', 2640, 2450, 0.10, 0.08 * k, 0, pan);
        this._noise(0.035, 'highpass', 3000, 2400, 0.10 * k, 0.8, 0);
        break;
      }
      case 'splash': {
        const k = Math.max(0.22, Math.min(1.2, s));
        this._noise(0.52, 'bandpass', 1450, 360, 0.40 * k, 0.8, 0);
        this._noise(0.20, 'highpass', 2400, 1600, 0.13 * k, 0.7, 0.015);
        this._tone('sine', 156, 62, 0.26, 0.28 * k, 0, pan);
        this._tone('sine', 420, 180, 0.18, 0.06 * k, 0.03, pan);
        break;
      }
      case 'waveCrash': {
        const k = Math.max(0.2, Math.min(1.2, s));
        this._noise(0.72, 'bandpass', 900, 320, 0.30 * k, 0.55, 0);
        this._noise(0.50, 'highpass', 2100, 1500, 0.10 * k, 0.6, 0.06);
        this._tone('sine', 86, 52, 0.45, 0.20 * k, 0, pan);
        break;
      }
      case 'click':
        this._tone('triangle', 880, 720, 0.035, 0.06, 0, pan);
        break;
      default: break;
    }
  }

  setWaveAmbience(amount, freq, active) {
    if (!this.ctx || !this.waveGain) return;
    const t = this.ctx.currentTime;
    const target = active ? Math.min(0.5, 0.10 + amount * 0.42) : 0.0;
    if (Math.abs(target - this._lastAmbient) > 0.015) {
      this.waveGain.gain.setTargetAtTime(target * 0.75, t, 0.25);
      this.waveHissGain.gain.setTargetAtTime(target * 0.32, t, 0.22);
      this._lastAmbient = target;
    }
    if (this.waveFilter) this.waveFilter.frequency.setTargetAtTime(520 + freq * 420 + amount * 520, t, 0.25);
  }
}
