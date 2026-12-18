// Built-in Web Audio Procedural Sound & Music Synthesizer for Audio/Timbre Layers
// Generates rich blacksmith/forge cinematic soundscapes purely from parameters & events:
//   - anvil: modal inharmonic metallic clang + sub impact punch + shimmering ring
//   - whoosh: Doppler bandpass noise sweep for hammer swing / reveal
//   - drone: warm low furnace hearth harmonic drone with slow filter breathing
//   - spark: high-frequency micro-transient metallic crackle bursts
//   - quench: hiss steam sweep + cooling tonal drop
//   - pad: resonant dark-bronze ambient chord
//   - pulse: crisp metallic scribe / chisel tick
// Also computes a SILENT deterministic amplitude envelope & waveform peaks for Timeline/Meters/videoExport!

import { hashString, createRng } from '../core/random.js';
import { clamp } from '../core/math.js';
import { evalProp, isLayerActiveAtTime } from '../anim/eval.js';

export const INSTRUMENT_OPTIONS = [
  { id: 'anvil', label: '锻锤金属撞击' },
  { id: 'whoosh', label: '挥锤风声' },
  { id: 'drone', label: '炉火低鸣' },
  { id: 'spark', label: '火星噼啪' },
  { id: 'quench', label: '淬火蒸汽' },
  { id: 'pad', label: '青铜和弦铺底' },
  { id: 'pulse', label: '刻线脉冲' },
];

export class ForgeAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.activeNodes = [];
    this.muted = false;
  }

  ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.72;
    this.masterGain.connect(this.ctx.destination);
    this._createNoiseBuffer();
    return this.ctx;
  }

  _createNoiseBuffer() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    const rng = createRng(99173);
    for (let i = 0; i < len; i++) data[i] = rng() * 2 - 1;
    this.noiseBuffer = buf;
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.02);
    }
  }

  stopAll() {
    for (const node of this.activeNodes) {
      try { node.stop?.(); } catch {}
      try { node.disconnect?.(); } catch {}
    }
    this.activeNodes.length = 0;
  }

  // Schedule all audio layers starting from composition time `startCompTime`
  scheduleCompPlayback(comp, startCompTime) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stopAll();

    const now = ctx.currentTime + 0.03;
    for (const layer of comp.layers) {
      if (layer.type !== 'audio' || !layer.enabled || layer.audioData?.muted) continue;
      const ad = layer.audioData;
      const baseGain = clamp(evalProp(comp, layer, 'audioData.gain', ad.gain, startCompTime), 0, 1.5);
      if (baseGain <= 0.002) continue;

      for (const ev of ad.events || []) {
        const evStart = (ev.time ?? 0) + (layer.startTime || 0);
        const evDur = Math.max(0.05, ev.duration ?? 0.5);
        const evEnd = evStart + evDur;
        if (evEnd < startCompTime || evStart > comp.duration) continue;
        if (evEnd < layer.inPoint - 0.01 || evStart > layer.outPoint + 0.01) continue;

        const effectiveStart = Math.max(startCompTime, layer.inPoint);
        const delay = Math.max(0, evStart - startCompTime) + Math.max(0, effectiveStart - Math.max(evStart, startCompTime));
        const offset = Math.max(0, effectiveStart - evStart);
        const remaining = Math.max(0.05, Math.min(evEnd, layer.outPoint) - Math.max(evStart, effectiveStart));
        const when = now + delay;
        const vel = clamp((ev.velocity ?? 0.8) * baseGain, 0, 1.2);
        const pitch = ev.pitch ?? 110;

        this._scheduleEvent(ad.instrument, when, remaining, pitch, vel, ev.timbre ?? 0.5, ad.pan ?? 0, offset);
      }
    }
  }

  _track(node) {
    this.activeNodes.push(node);
    return node;
  }

  _makePanner(pan) {
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : this.ctx.createGain();
    if (p.pan) p.pan.value = clamp(pan, -1, 1);
    p.connect(this.masterGain);
    return p;
  }

  _scheduleEvent(instrument, when, dur, pitch, vel, timbre, pan, offset) {
    const ctx = this.ctx;
    const out = this._makePanner(pan);

    if (instrument === 'anvil') {
      // Heavy sub punch + metallic inharmonic FM partials mimicking struck glowing steel!
      const sub = this._track(ctx.createOscillator());
      const subG = this._track(ctx.createGain());
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(pitch * 0.9, when);
      sub.frequency.exponentialRampToValueAtTime(34, when + 0.22);
      subG.gain.setValueAtTime(vel * 0.85, when);
      subG.gain.exponentialRampToValueAtTime(0.001, when + Math.min(0.45, dur));
      sub.connect(subG); subG.connect(out);
      sub.start(when); sub.stop(when + Math.min(0.5, dur));

      // Modal steel overtones
      const ratios = [1.0, 1.54, 2.13, 2.89, 3.74, 4.92];
      ratios.forEach((r, idx) => {
        const osc = this._track(ctx.createOscillator());
        const g = this._track(ctx.createGain());
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(pitch * 3.1 * r, when);
        osc.frequency.exponentialRampToValueAtTime(pitch * 3.06 * r, when + dur);
        const amp = (vel * 0.24) / (1 + idx * 0.65);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(amp, when + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur * (1 - idx * 0.1));
        osc.connect(g); g.connect(out);
        osc.start(when); osc.stop(when + dur + 0.05);
      });

      // Sharp metallic strike noise transient (skip when resuming mid-decay)
      if (this.noiseBuffer && offset < 0.08) {
        const src = this._track(ctx.createBufferSource());
        src.buffer = this.noiseBuffer;
        const filt = this._track(ctx.createBiquadFilter());
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(2200 + timbre * 2400, when);
        filt.Q.value = 1.6;
        const ng = this._track(ctx.createGain());
        ng.gain.setValueAtTime(vel * 0.55, when);
        ng.gain.exponentialRampToValueAtTime(0.0001, when + 0.14);
        src.connect(filt); filt.connect(ng); ng.connect(out);
        src.start(when); src.stop(when + 0.18);
      }
    } else if (instrument === 'whoosh') {
      if (!this.noiseBuffer) return;
      const src = this._track(ctx.createBufferSource());
      src.buffer = this.noiseBuffer;
      const filt = this._track(ctx.createBiquadFilter());
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(140 + pitch, when);
      filt.frequency.exponentialRampToValueAtTime(980 + pitch * 3, when + dur * 0.72);
      filt.frequency.exponentialRampToValueAtTime(180, when + dur);
      filt.Q.value = 2.4;
      const g = this._track(ctx.createGain());
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(vel * 0.55, when + dur * 0.65);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      src.connect(filt); filt.connect(g); g.connect(out);
      src.start(when, offset % 1); src.stop(when + dur + 0.05);
    } else if (instrument === 'drone' || instrument === 'pad') {
      const freqs = instrument === 'drone' ? [pitch, pitch * 1.5, pitch * 2.005] : [pitch, pitch * 1.189, pitch * 1.498, pitch * 2.0];
      const filt = this._track(ctx.createBiquadFilter());
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(instrument === 'drone' ? 240 + timbre * 420 : 620 + timbre * 780, when);
      filt.Q.value = 1.4;
      const master = this._track(ctx.createGain());
      master.gain.setValueAtTime(0.0001, when);
      master.gain.linearRampToValueAtTime(vel * 0.28, when + Math.min(1.1, dur * 0.28));
      master.gain.setValueAtTime(vel * 0.28, Math.max(when + 0.05, when + dur - 1.2));
      master.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      filt.connect(master); master.connect(out);
      for (const f of freqs) {
        const osc = this._track(ctx.createOscillator());
        osc.type = instrument === 'drone' ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(f, when);
        osc.connect(filt);
        osc.start(when); osc.stop(when + dur + 0.05);
      }
    } else if (instrument === 'spark') {
      if (!this.noiseBuffer) return;
      const rng = createRng(Math.round(when * 1000) + Math.round(pitch));
      const pops = Math.max(3, Math.round(dur * 18));
      for (let i = 0; i < pops; i++) {
        const pt = when + rng() * dur;
        const src = this._track(ctx.createBufferSource());
        src.buffer = this.noiseBuffer;
        const filt = this._track(ctx.createBiquadFilter());
        filt.type = 'highpass';
        filt.frequency.value = 3200 + rng() * 3500;
        const g = this._track(ctx.createGain());
        const pv = vel * (0.12 + rng() * 0.22);
        g.gain.setValueAtTime(pv, pt);
        g.gain.exponentialRampToValueAtTime(0.0001, pt + 0.03 + rng() * 0.05);
        src.connect(filt); filt.connect(g); g.connect(out);
        src.start(pt, rng()); src.stop(pt + 0.09);
      }
    } else if (instrument === 'quench') {
      if (!this.noiseBuffer) return;
      const src = this._track(ctx.createBufferSource());
      src.buffer = this.noiseBuffer;
      const filt = this._track(ctx.createBiquadFilter());
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(4800, when);
      filt.frequency.exponentialRampToValueAtTime(900, when + dur);
      filt.Q.value = 1.0;
      const g = this._track(ctx.createGain());
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(vel * 0.34, when + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      src.connect(filt); filt.connect(g); g.connect(out);
      src.start(when); src.stop(when + dur + 0.05);
    } else {
      // pulse / scribe chime
      const osc = this._track(ctx.createOscillator());
      const g = this._track(ctx.createGain());
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitch * 2, when);
      osc.frequency.exponentialRampToValueAtTime(pitch, when + dur);
      g.gain.setValueAtTime(vel * 0.25, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      osc.connect(g); g.connect(out);
      osc.start(when); osc.stop(when + dur + 0.03);
    }
  }
}

// Compute SILENT deterministic amplitude level [0..1] for any audio layer at comp time `t`
// (Used for timeline waveform strips & live visual VU meter — zero speaker playback!)
export function sampleAudioLayerLevel(comp, layer, time) {
  if (!layer || layer.type !== 'audio' || !isLayerActiveAtTime(layer, time) || layer.audioData?.muted) {
    return 0;
  }
  const ad = layer.audioData;
  const gain = clamp(evalProp(comp, layer, 'audioData.gain', ad.gain, time), 0, 1.5);
  const inst = ad.instrument;
  let peak = 0;

  for (const ev of ad.events || []) {
    const dt = time - ((ev.time ?? 0) + (layer.startTime || 0));
    const dur = Math.max(0.04, ev.duration ?? 0.5);
    if (dt < 0 || dt > dur) continue;
    const u = dt / dur;
    const vel = ev.velocity ?? 0.8;
    let env = 0;
    if (inst === 'anvil') env = Math.exp(-u * 5.2) * (0.75 + 0.25 * Math.sin(dt * 95));
    else if (inst === 'whoosh') env = Math.pow(Math.sin(u * Math.PI), 1.6);
    else if (inst === 'drone' || inst === 'pad') env = Math.min(1, u * 4) * Math.min(1, (1 - u) * 3.5) * (0.52 + 0.14 * Math.sin(dt * 5.2 + hashString(ev.id || 'e') % 7));
    else if (inst === 'spark') env = Math.exp(-u * 2.5) * (0.4 + 0.6 * Math.abs(Math.sin(dt * 67 + (ev.pitch || 1))));
    else if (inst === 'quench') env = Math.min(1, u * 7) * Math.exp(-Math.max(0, u - 0.1) * 2.8);
    else env = Math.exp(-u * 6);
    peak = Math.max(peak, env * vel * gain);
  }
  return clamp(peak, 0, 1);
}

export function sampleCompAudioLevels(comp, time) {
  let maxL = 0;
  let maxR = 0;
  for (const l of comp.layers || []) {
    if (l.type !== 'audio') continue;
    const lvl = sampleAudioLayerLevel(comp, l, time);
    const pan = clamp(l.audioData?.pan ?? 0, -1, 1);
    maxL = Math.max(maxL, lvl * (1 - Math.max(0, pan) * 0.5));
    maxR = Math.max(maxR, lvl * (1 + Math.min(0, pan) * 0.5));
  }
  return { left: maxL, right: maxR, mono: Math.max(maxL, maxR) };
}
