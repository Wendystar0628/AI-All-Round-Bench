// 内置音色合成：离线渲染整段混音，预览按音频时钟同步播放
import { mulberry, hashStr } from '../core/math.js';

export const INSTRUMENTS = {
  taiko: { name: '太鼓', base: 62, decay: 0.55 },
  boom: { name: '重低鼓', base: 44, decay: 1.6 },
  anvil: { name: '铁砧锤击', base: 523, decay: 0.9 },
  bell: { name: '磬', base: 440, decay: 3.2 },
  pad: { name: '弦垫', base: 146.83, decay: 2.5 },
  pluck: { name: '拨弦', base: 293.66, decay: 1.4 },
  bass: { name: '低音', base: 73.42, decay: 0.9 },
  brush: { name: '运笔', base: 2400, decay: 0.22 },
  whoosh: { name: '风火声', base: 500, decay: 1.6 },
  hiss: { name: '淬火嘶声', base: 5200, decay: 1.8 },
  spark: { name: '火星迸溅', base: 3200, decay: 0.5 },
};
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function noteToSemis(n) {
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(String(n).trim());
  if (!m) return null;
  return NOTE[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}
// "时间:音高:力度:时长" 列表
export function parseNotes(str) {
  const out = [];
  for (const tok of String(str).split(/[\s,;，；]+/)) {
    if (!tok) continue;
    const [t, n, v, d] = tok.split(':');
    const time = parseFloat(t);
    if (!isFinite(time)) continue;
    out.push({ time, note: n && n !== 'x' ? n : null, vel: v !== undefined && v !== '' ? parseFloat(v) : 1, dur: d ? parseFloat(d) : null });
  }
  return out;
}

const SR = 44100;
let noiseBuf = null;
function noise(ctx) {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = b.getChannelData(0), r = mulberry(12345);
  for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  noiseBuf = b;
  return b;
}
function env(ctx, t, peak, attack, decay, dest) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + Math.max(0.002, attack));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.002, attack) + Math.max(0.02, decay));
  g.connect(dest);
  return g;
}
function osc(ctx, type, freq, t, end, dest, detune = 0) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.detune.value = detune;
  o.connect(dest);
  o.start(t);
  o.stop(end);
  return o;
}
function noiseSrc(ctx, t, end, dest, offset = 0) {
  const s = ctx.createBufferSource();
  s.buffer = noise(ctx);
  s.loop = true;
  s.connect(dest);
  s.start(t, offset % 1.7);
  s.stop(end);
  return s;
}
function filter(ctx, type, freq, q, dest) {
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  f.connect(dest);
  return f;
}

function voice(ctx, inst, t, freq, vel, dur, p, dest, seed) {
  const decay = dur || p.release || INSTRUMENTS[inst].decay;
  const attack = p.attack ?? 0.005;
  const bright = (p.brightness ?? 50) / 50;
  const end = t + attack + decay + 0.1;
  const v = vel;
  if (inst === 'taiko' || inst === 'boom') {
    const g = env(ctx, t, v * (inst === 'boom' ? 0.95 : 0.85), attack, decay, dest);
    const o = osc(ctx, 'sine', freq * 2.3, t, end, g);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.09);
    o.frequency.exponentialRampToValueAtTime(freq * 0.8, t + decay);
    const g2 = env(ctx, t, v * 0.35, 0.001, decay * 0.35, dest);
    const o2 = osc(ctx, 'triangle', freq * 3.1, t, end, g2);
    o2.frequency.exponentialRampToValueAtTime(freq * 1.5, t + 0.07);
    const g3 = env(ctx, t, v * 0.5 * bright, 0.001, 0.06, dest);
    noiseSrc(ctx, t, t + 0.12, filter(ctx, 'lowpass', 900 * bright + 300, 0.7, g3), seed);
  } else if (inst === 'anvil') {
    const partials = [[1, 1, 1], [2.756, 0.7, 0.75], [5.404, 0.5, 0.5], [8.933, 0.32, 0.3], [1.51, 0.3, 0.8], [3.99, 0.22, 0.6]];
    for (const [mul, amp, dk] of partials) {
      const g = env(ctx, t, v * amp * 0.28 * (mul > 4 ? bright : 1), 0.001, decay * dk, dest);
      osc(ctx, 'sine', freq * mul, t, t + decay * dk + 0.05, g);
      osc(ctx, 'sine', freq * mul * 1.006, t, t + decay * dk + 0.05, g);
    }
    const g = env(ctx, t, v * 0.7, 0.001, 0.045, dest);
    noiseSrc(ctx, t, t + 0.08, filter(ctx, 'highpass', 2500 * bright, 0.8, g), seed);
    const g4 = env(ctx, t, v * 0.6, 0.001, 0.16, dest);
    const o = osc(ctx, 'sine', 180, t, t + 0.2, g4);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.14);
  } else if (inst === 'bell') {
    const partials = [[1, 1, 1], [2.0, 0.45, 0.75], [2.41, 0.35, 0.6], [3.0, 0.2, 0.45], [4.53, 0.16, 0.3], [6.8, 0.08, 0.2]];
    for (const [mul, amp, dk] of partials) {
      const g = env(ctx, t, v * amp * 0.3 * (mul > 3 ? bright : 1), attack, decay * dk, dest);
      osc(ctx, 'sine', freq * mul, t, t + decay * dk + 0.1, g);
      osc(ctx, 'sine', freq * mul + 1.3, t, t + decay * dk + 0.1, g);
    }
  } else if (inst === 'pad') {
    const g = ctx.createGain();
    const a = Math.max(0.05, attack), hold = Math.max(0.05, (dur || 3) - a);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v * 0.14, t + a);
    g.gain.setValueAtTime(v * 0.14, t + a + hold);
    g.gain.linearRampToValueAtTime(0.0001, t + a + hold + (p.release || 1.2));
    g.connect(dest);
    const f = filter(ctx, 'lowpass', 500 * bright + 200, 0.6, g);
    f.frequency.setValueAtTime(300 * bright + 150, t);
    f.frequency.linearRampToValueAtTime(900 * bright + 200, t + a + hold);
    const stop = t + a + hold + (p.release || 1.2) + 0.05;
    for (const d of [-9, -3, 4, 11]) osc(ctx, 'sawtooth', freq, t, stop, f, d);
    osc(ctx, 'sine', freq / 2, t, stop, f);
  } else if (inst === 'pluck') {
    const n = Math.floor(SR * (decay + 0.2));
    const buf = ctx.createBuffer(1, n, SR);
    const d = buf.getChannelData(0);
    const period = Math.max(2, Math.round(SR / freq));
    const r = mulberry(seed + 99);
    const ring = new Float32Array(period);
    for (let i = 0; i < period; i++) ring[i] = r() * 2 - 1;
    let idx = 0;
    const damp = Math.pow(0.001, period / (SR * decay));
    for (let i = 0; i < n; i++) {
      const nxt = (idx + 1) % period;
      const val = ring[idx];
      ring[idx] = (val + ring[nxt]) * 0.5 * damp;
      d[i] = val;
      idx = nxt;
    }
    const g = ctx.createGain();
    g.gain.value = v * 0.55;
    g.connect(dest);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(filter(ctx, 'lowpass', 2000 * bright + 800, 0.5, g));
    s.start(t);
  } else if (inst === 'bass') {
    const g = env(ctx, t, v * 0.5, attack, decay, dest);
    const f = filter(ctx, 'lowpass', 300 * bright + 100, 0.8, g);
    osc(ctx, 'triangle', freq, t, end, f);
    osc(ctx, 'sine', freq / 2, t, end, f);
  } else if (inst === 'brush') {
    const g = env(ctx, t, v * 0.32, Math.max(0.03, decay * 0.35), decay * 0.65, dest);
    const f = filter(ctx, 'bandpass', freq * bright, 0.9, g);
    f.frequency.setValueAtTime(freq * 0.6 * bright, t);
    f.frequency.linearRampToValueAtTime(freq * 1.5 * bright, t + decay);
    noiseSrc(ctx, t, end, f, seed);
  } else if (inst === 'whoosh') {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v * 0.6, t + decay * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay * 1.15);
    g.connect(dest);
    const f = filter(ctx, 'bandpass', freq * 0.3, 1.1, g);
    f.frequency.setValueAtTime(freq * 0.25, t);
    f.frequency.exponentialRampToValueAtTime(freq * 3 * bright, t + decay);
    noiseSrc(ctx, t, t + decay * 1.2, f, seed);
  } else if (inst === 'hiss') {
    const g = env(ctx, t, v * 0.32, Math.max(0.02, attack), decay, dest);
    const f = filter(ctx, 'highpass', freq * 0.6 * bright, 0.5, g);
    noiseSrc(ctx, t, end, f, seed);
    const g2 = env(ctx, t, v * 0.14, 0.05, decay * 0.6, dest);
    noiseSrc(ctx, t, t + decay, filter(ctx, 'bandpass', 2600, 2.5, g2), seed + 0.3);
  } else if (inst === 'spark') {
    const r = mulberry(seed * 31 + 7);
    for (let i = 0; i < 26; i++) {
      const dt = Math.pow(r(), 1.8) * decay;
      const g = env(ctx, t + dt, v * (0.08 + r() * 0.2) * (1 - dt / decay), 0.001, 0.008 + r() * 0.02, dest);
      noiseSrc(ctx, t + dt, t + dt + 0.04, filter(ctx, 'bandpass', freq * (0.6 + r() * 1.8), 4, g), r());
    }
  }
}

function impulse(ctx) {
  const len = Math.floor(SR * 2.4);
  const b = ctx.createBuffer(2, len, SR);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c), r = mulberry(771 + c);
    for (let i = 0; i < len; i++) d[i] = (r() * 2 - 1) * Math.pow(1 - i / len, 2.8) * (i < 400 ? i / 400 : 1);
  }
  return b;
}

// 收集合成（含预合成内的音色层）
export function collectAudio(project, comp, offset = 0, limit = [0, comp.duration], depth = 0, out = []) {
  for (const L of comp.layers) {
    if (!L.visible) continue;
    if (L.type === 'audio') out.push({ comp, layer: L, offset, lo: limit[0], hi: limit[1] });
    else if (L.type === 'precomp' && depth < 4 && !L.precomp.timeRemapOn) {
      const c = project.comps[L.precomp.compId];
      if (c) collectAudio(project, c, offset + L.startTime, [Math.max(limit[0], offset + L.inPoint), Math.min(limit[1], offset + L.outPoint)], depth + 1, out);
    }
  }
  return out;
}

export async function renderAudio(project, comp, scene) {
  const length = Math.ceil(comp.duration * SR);
  const ctx = new OfflineAudioContext(2, Math.max(1, length), SR);
  const master = ctx.createGain();
  master.gain.value = 0.82;
  const comp2 = ctx.createDynamicsCompressor();
  comp2.threshold.value = -14; comp2.ratio.value = 4; comp2.attack.value = 0.004; comp2.release.value = 0.22;
  master.connect(comp2);
  comp2.connect(ctx.destination);
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse(ctx);
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  reverb.connect(wet);
  wet.connect(master);
  for (const { comp: c, layer, offset, lo, hi } of collectAudio(project, comp)) {
    const a = layer.audio;
    const V = (k, t) => scene.value(c, layer.id, `audio.${k}`, t);
    const t0 = Math.max(lo, offset + layer.inPoint), t1 = Math.min(hi, offset + layer.outPoint);
    if (t1 <= t0) continue;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(Math.max(0, V('gain', t0 - offset) / 100), t0);
    for (let t = t0 + 0.05; t < t1; t += 0.05) bus.gain.linearRampToValueAtTime(Math.max(0, V('gain', t - offset) / 100), t);
    bus.gain.setValueAtTime(Math.max(0, V('gain', t1 - offset) / 100), Math.max(t0, t1 - 0.03));
    bus.gain.linearRampToValueAtTime(0, t1);
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, V('pan', t0 - offset) / 100));
    bus.connect(pan);
    pan.connect(master);
    const send = ctx.createGain();
    send.gain.value = V('reverb', t0 - offset) / 100;
    pan.connect(send);
    send.connect(reverb);
    const def = INSTRUMENTS[a.instrument] || INSTRUMENTS.taiko;
    const notes = parseNotes(a.notes);
    notes.forEach((n, i) => {
      const t = offset + layer.inPoint + n.time;
      if (t < t0 - 1e-6 || t >= t1) return;
      const local = t - offset;
      let freq = def.base;
      if (n.note !== null) {
        const semis = noteToSemis(n.note);
        if (semis !== null) freq = 440 * Math.pow(2, (semis - 69) / 12);
        else if (isFinite(Number(n.note))) freq = def.base * Math.pow(2, Number(n.note) / 12);
      }
      freq *= Math.pow(2, V('pitch', local) / 12);
      const params = { attack: V('attack', local), release: V('release', local), brightness: V('brightness', local) };
      voice(ctx, a.instrument, Math.max(0, t), freq, Math.max(0, n.vel), n.dur, params, bus, (hashStr(layer.id) % 997) + i);
    });
  }
  return ctx.startRendering();
}

export class AudioPlayer {
  constructor() { this.ctx = null; this.buffer = null; this.src = null; this.startedAt = 0; this.offset = 0; this.muted = false; }
  unlock() {
    if (!this.ctx) {
      try { this.ctx = new AudioContext({ sampleRate: SR }); } catch { this.ctx = null; }
      if (this.ctx) { this.out = this.ctx.createGain(); this.out.gain.value = this.muted ? 0 : 1; this.out.connect(this.ctx.destination); }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }
  setMuted(m) { this.muted = m; if (this.out) this.out.gain.value = m ? 0 : 1; }
  play(offset, loopStart, loopEnd, loop) {
    this.stop();
    if (!this.ctx || !this.buffer) return false;
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffer;
    s.loop = loop;
    s.loopStart = loopStart;
    s.loopEnd = loopEnd;
    s.connect(this.out);
    s.start(0, offset, loop ? undefined : Math.max(0, loopEnd - offset));
    this.src = s;
    this.startedAt = this.ctx.currentTime;
    this.offset = offset;
    return true;
  }
  stop() { if (this.src) { try { this.src.stop(); } catch { /* 已停止 */ } this.src.disconnect(); this.src = null; } }
  elapsed() { return this.ctx ? this.ctx.currentTime - this.startedAt : 0; }
}

// 每 1/60 秒的峰值，用于电平表与波形显示
export function computePeaks(buffer, rate = 60) {
  if (!buffer) return new Float32Array(0);
  const n = Math.ceil(buffer.duration * rate);
  const out = new Float32Array(n * 2);
  const hop = buffer.sampleRate / rate;
  for (let ch = 0; ch < 2; ch++) {
    const d = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1));
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let j = Math.floor(i * hop); j < Math.min(d.length, Math.floor((i + 1) * hop)); j += 2) { const v = Math.abs(d[j]); if (v > m) m = v; }
      out[i * 2 + ch] = m;
    }
  }
  return out;
}
