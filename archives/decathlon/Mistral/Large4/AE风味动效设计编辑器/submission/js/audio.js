// audio.js — WebAudio synthesized sound layers (音色图层)
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = false;
  }
  ensure() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      this.master.connect(this.ctx.destination);
      this.enabled = true;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  // schedule one sound at absolute time `when` (ctx time)
  play(kind, when, { freq = 110, dur = 1, gain = 0.5 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.connect(this.master);
    if (kind === 'hit') {
      // metallic hammer hit: noise burst + inharmonic partials
      const dur2 = Math.min(dur, 0.5);
      const buf = ctx.createBuffer(1, ctx.sampleRate * dur2, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * dur2 * 0.12));
      const src = ctx.createBufferSource(); src.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq * 8; bp.Q.value = 1.2;
      g.gain.linearRampToValueAtTime(gain, when + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, when + dur2);
      src.connect(bp); bp.connect(g); src.start(when);
      for (const [f, a] of [[1, 0.5], [2.76, 0.3], [5.4, 0.18], [8.9, 0.1]]) {
        const o = ctx.createOscillator(); o.frequency.value = freq * 4 * f;
        const og = ctx.createGain();
        og.gain.setValueAtTime(gain * a, when);
        og.gain.exponentialRampToValueAtTime(0.001, when + dur2 * (1 - f * 0.08));
        o.connect(og); og.connect(this.master);
        o.start(when); o.stop(when + dur2);
      }
    } else if (kind === 'whoosh') {
      const dur2 = Math.max(0.1, dur);
      const buf = ctx.createBuffer(1, ctx.sampleRate * dur2, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) { const u = i / d.length; d[i] = (Math.random() * 2 - 1) * Math.sin(u * Math.PI); }
      const src = ctx.createBufferSource(); src.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
      bp.frequency.setValueAtTime(freq * 2, when);
      bp.frequency.exponentialRampToValueAtTime(freq * 10, when + dur2);
      g.gain.setValueAtTime(gain * 0.6, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + dur2);
      src.connect(bp); bp.connect(g); src.start(when);
    } else if (kind === 'drone') {
      const dur2 = Math.max(0.1, dur);
      for (const [f, a] of [[freq, 0.5], [freq * 1.5, 0.25], [freq * 2.02, 0.2]]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = freq * 6;
        const og = ctx.createGain();
        og.gain.setValueAtTime(0, when);
        og.gain.linearRampToValueAtTime(gain * a * 0.25, when + dur2 * 0.3);
        og.gain.linearRampToValueAtTime(gain * a * 0.25, when + dur2 * 0.7);
        og.gain.linearRampToValueAtTime(0, when + dur2);
        o.connect(lp); lp.connect(og); og.connect(this.master);
        o.start(when); o.stop(when + dur2 + 0.05);
      }
    } else if (kind === 'pluck') {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = freq * 2;
      const og = ctx.createGain();
      og.gain.setValueAtTime(gain, when);
      og.gain.exponentialRampToValueAtTime(0.001, when + Math.max(0.1, dur));
      o.connect(og); og.connect(this.master);
      o.start(when); o.stop(when + dur + 0.05);
    } else if (kind === 'chime') {
      for (const [f, dl] of [[freq * 4, 0], [freq * 6.01, 0.06]]) {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
        const og = ctx.createGain();
        og.gain.setValueAtTime(gain * 0.4, when + dl);
        og.gain.exponentialRampToValueAtTime(0.001, when + dl + Math.max(0.2, dur));
        o.connect(og); og.connect(this.master);
        o.start(when + dl); o.stop(when + dl + dur + 0.1);
      }
    }
  }
  // schedule all audio layers of comp for playback starting at compTime `from` (seconds), horizon
  scheduleComp(project, comp, from, horizon = 2) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const t0 = from;
    for (const l of comp.layers) {
      if (l.type !== 'audio' || !l.enabled) continue;
      if (from < l.inPoint || from >= l.outPoint) continue;
      const ct = l.content;
      const ctxEv = { project, comp, layer: l, time: from, stack: new Set(), errors: new Map(), depth: 0 };
      // continuous sound (drone) spanning the layer
      if (ct.kind === 'drone') {
        const start = Math.max(from, l.inPoint);
        const end = Math.min(l.outPoint, from + horizon);
        if (end > start) this.play('drone', now + (start - from), { freq: ct.baseFreq?.v ?? 55, dur: end - start, gain: (ct.gain?.v ?? 0.5) * 0.5 });
      }
      for (const ev of (ct.events || [])) {
        const et = ev.t;
        if (et >= from && et < from + horizon) {
          this.play(ev.kind || ct.kind, now + (et - from), { freq: ev.freq ?? ct.baseFreq?.v ?? 110, dur: ev.dur ?? ct.dur?.v ?? 0.6, gain: (ev.gain ?? ct.gain?.v ?? 0.5) });
        }
      }
    }
  }
}
