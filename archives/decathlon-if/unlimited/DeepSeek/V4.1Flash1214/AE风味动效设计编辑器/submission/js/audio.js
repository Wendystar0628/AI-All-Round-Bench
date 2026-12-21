// 内置音色合成：炉心配乐与锻打音效（Web Audio，无外部音频素材）
import { createEvalContext, evaluateProp } from './anim.js';
import { mulberry32, clamp } from './math.js';

const NOTE = {
  D2: 73.42, A2: 110.0, D3: 146.83, F3: 174.61, G3: 196.0, A3: 220.0, C4: 261.63,
  D4: 293.66, F4: 349.23, G4: 392.0, A4: 440.0, C5: 523.25, D5: 587.33, F5: 698.46, A5: 880.0,
  D6: 1174.66,
};
function keySemitone(key) {
  const map = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
  const v = map[String(key || 'D').trim()];
  return (v === undefined ? 2 : v) - 2;
}

function makeNoiseBuffer(ctx, seconds = 3, seed = 12345) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    const rng = mulberry32(seed + ch * 7919);
    for (let i = 0; i < len; i++) data[i] = rng() * 2 - 1;
  }
  return buf;
}
function makeImpulse(ctx, seconds = 2.6, decay = 2.8) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    const rng = mulberry32(991 + ch * 313);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.exp(-t * decay) * (1 - t / seconds);
      data[i] = (rng() * 2 - 1) * env * 0.85;
    }
    // 少量早期反射
    for (let k = 0; k < 6; k++) {
      const idx = Math.floor(sr * (0.018 + k * 0.037 + rng() * 0.02));
      if (idx < len) data[idx] += (k % 2 ? -1 : 1) * 0.35 * Math.pow(0.72, k);
    }
  }
  return buf;
}

function interpPoints(points, t) {
  if (!points.length) return 0;
  if (t <= points[0].t) return points[0].v;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    if (t <= b.t) {
      const u = (t - a.t) / Math.max(1e-9, b.t - a.t);
      return a.v + (b.v - a.v) * u;
    }
  }
  return points[points.length - 1].v;
}
function scheduleEnvelope(param, points, fromTime, baseCtx) {
  points = (points || []).map((p) => (Array.isArray(p) ? { t: p[0], v: p[1] } : p));
  if (!points.length) return;
  param.cancelScheduledValues(baseCtx);
  param.setValueAtTime(interpPoints(points, fromTime), baseCtx);
  for (const p of points) {
    if (p.t > fromTime + 1e-4) param.linearRampToValueAtTime(p.v, baseCtx + (p.t - fromTime));
  }
}

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.session = null;
    this.nodes = [];
    this.playing = false;
    this.fromTime = 0;
    this.baseCtx = 0;
    this.enabled = true;
    this.lastError = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.22;
      this.master.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
      this.noiseBuffer = makeNoiseBuffer(this.ctx, 3, 12345);
      this.impulseBuffer = makeImpulse(this.ctx, 2.6, 2.8);
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    } catch (e) {
      this.lastError = e.message || String(e);
      return false;
    }
  }

  stop() {
    if (this.ctx) {
      const now = this.ctx.currentTime;
      for (const n of this.nodes) {
        try { n.stop(now); } catch (e) { /* noop */ }
        try { n.disconnect(); } catch (e) { /* noop */ }
      }
      if (this.session) { try { this.session.disconnect(); } catch (e) { /* noop */ } }
    }
    this.nodes = [];
    this.session = null;
    this.playing = false;
  }

  start(project, comp, fromTime, endTime) {
    if (!this.enabled) return false;
    if (!this.ensure()) return false;
    this.stop();
    const ctx = this.ctx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const baseCtx = ctx.currentTime + 0.06;
    const session = ctx.createGain();
    session.gain.value = 1;
    session.connect(this.master);
    this.session = session;
    this.baseCtx = baseCtx;
    this.fromTime = fromTime;
    this.playing = true;
    try {
      this._scheduleInto(ctx, project, comp, fromTime, endTime, baseCtx, session, { noiseBuffer: this.noiseBuffer, impulseBuffer: this.impulseBuffer, nodes: this.nodes });
    } catch (e) {
      this.lastError = e.message || String(e);
    }
    return true;
  }

  currentTime() {
    if (!this.playing || !this.ctx) return null;
    return this.fromTime + (this.ctx.currentTime - this.baseCtx);
  }

  _scheduleInto(ctx, project, comp, fromTime, endTime, baseCtx, dest, opts = {}) {
    const nodes = opts.nodes || [];
    const noiseBuffer = opts.noiseBuffer || makeNoiseBuffer(ctx, 3, 12345);
    const impulseBuffer = opts.impulseBuffer || makeImpulse(ctx, 2.6, 2.8);
    // reverb send
    const convolver = ctx.createConvolver();
    convolver.buffer = impulseBuffer;
    const wet = ctx.createGain();
    wet.gain.value = 0.32;
    convolver.connect(wet);
    wet.connect(dest);
    const rev = ctx.createGain();
    rev.gain.value = 1;
    rev.connect(convolver);
    const at = (t) => baseCtx + (t - fromTime);
    const track = (node) => { nodes.push(node); return node; };
    const srcStart = (src, when, offset = 0, dur = null) => {
      track(src);
      try { src.start(Math.max(baseCtx, when), offset); } catch (e) { /* noop */ }
      if (dur != null) { try { src.stop(when + dur); } catch (e) { /* noop */ } }
    };

    const buildNoise = (when, dur, filterType, f0, f1, gain, destNode, pan = 0, q = 0.8) => {
      if (when + dur < baseCtx - 0.05) return;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer; src.loop = true;
      const flt = ctx.createBiquadFilter();
      flt.type = filterType; flt.Q.value = q;
      flt.frequency.setValueAtTime(Math.max(20, f0), when);
      if (f1 && f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), when + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), when + Math.min(0.05, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      src.connect(flt); flt.connect(g);
      let out = g;
      if (pan && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p;
      }
      out.connect(destNode);
      srcStart(src, when, 0, dur + 0.08);
    };
    const buildTone = ({ when, freq, type = 'sine', dur = 1, gain = 0.1, attack = 0.005, decay = null, toFreq = null, destNode = dest, pan = 0, detune = 0, send = 0, filter = null }) => {
      if (when + dur < baseCtx - 0.05) return;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(10, freq), when);
      if (toFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(10, toFreq), when + dur);
      if (detune) osc.detune.value = detune;
      const g = ctx.createGain();
      const peak = Math.max(0.0002, gain);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(peak, when + Math.min(attack, dur * 0.4));
      const dk = decay != null ? decay : dur * 0.8;
      g.gain.exponentialRampToValueAtTime(0.0001, when + Math.min(dur, Math.max(attack + 0.02, dk)));
      let node = osc;
      if (filter) {
        const flt = ctx.createBiquadFilter();
        flt.type = filter.type || 'lowpass'; flt.frequency.value = filter.freq || 1200; flt.Q.value = filter.q ?? 0.7;
        node.connect(flt); node = flt;
      }
      node.connect(g);
      let out = g;
      if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
      out.connect(destNode);
      if (send > 0) { const sg = ctx.createGain(); sg.gain.value = send; out.connect(sg); sg.connect(rev); }
      srcStart(osc, when, 0, Math.min(dur, dk) + 0.12);
    };

    for (const layer of comp.layers || []) {
      if (layer.type !== 'audio' || !layer.enabled) continue;
      const A = layer.audio || {};
      const tk = A.kind || 'forgeScore';
      const shift = (layer.inPoint ?? 0) + (Number(A.startTime) || 0);
      const layerEndAbs = Math.min(endTime, layer.outPoint ?? endTime, shift + (Number(A.duration) || (comp.duration || 15)));
      if (layerEndAbs <= fromTime + 1e-4) continue;
      const lf = Math.max(fromTime, shift) - shift;
      const le = layerEndAbs - shift;
      const baseCtxLayer = baseCtx + Math.max(0, shift - fromTime);
      const atLayer = (t) => baseCtx + Math.max(0, shift + t - fromTime);
      const volPoints = [];
      for (let tt = fromTime; tt <= endTime + 0.001; tt += 0.25) {
        try {
          const c = createEvalContext(comp, tt);
          const v = Number(evaluateProp(layer.audio.volume, tt, c, { layer, comp })) / 100;
          volPoints.push({ t: tt, v: clamp(v, 0, 1.5) });
        } catch (e) { volPoints.push({ t: tt, v: 0.7 }); }
      }
      if (!volPoints.length) volPoints.push({ t: fromTime, v: 0.7 });
      const layerGain = ctx.createGain();
      scheduleEnvelope(layerGain.gain, volPoints, fromTime, baseCtx);
      layerGain.connect(dest);
      if (tk === 'forgeSFX') {
        this._buildSFX(ctx, layer, layerGain, rev, lf, le, baseCtxLayer, atLayer, srcStart, buildNoise, buildTone, track);
      } else {
        this._buildScore(ctx, layer, layerGain, rev, lf, le, baseCtxLayer, atLayer, srcStart, buildNoise, buildTone, track, wakeState => {});
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.11;
        const lg = ctx.createGain(); lg.gain.value = 140;
        lfo.connect(lg);
        this._padFilter = this._padFilter || null;
        if (this._padFilter) { try { lg.connect(this._padFilter.frequency); srcStart(lfo, baseCtxLayer, 0, Math.max(0.02, le - lf)); } catch (e) { /* noop */ } }
      }
    }
    // schedule stopping helper
    return nodes;
  }

  _buildScore(ctx, layer, out, rev, fromTime, endTime, baseCtx, at, srcStart, buildNoise, buildTone, track) {
    const A = layer.audio || {};
    const tempo = clamp(Number(A.tempo) || 86, 40, 180);
    const semis = keySemitone(A.key || 'D');
    const tr = (f) => f * Math.pow(2, semis / 12);
    const plays = (t) => t >= fromTime - 0.02 && t <= endTime + 0.02;
    // ---------- 炉心低频氛围 ----------
    const padEnv = [[0, 0], [0.9, 0.075], [3.2, 0.095], [4.5, 0.11], [6.0, 0.145], [8.5, 0.175], [10.0, 0.14], [11.6, 0.105], [13.4, 0.08], [14.4, 0.035], [15.0, 0.0]];
    const padGain = ctx.createGain();
    scheduleEnvelope(padGain.gain, padEnv, fromTime, baseCtx);
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass'; padFilter.frequency.value = 430; padFilter.Q.value = 0.9;
    padFilter.connect(padGain); padGain.connect(out);
    this._padFilter = padFilter;
    const padGainSend = ctx.createGain(); padGainSend.gain.value = 0.35; padGain.connect(padGainSend); padGainSend.connect(rev);
    const padFreqs = [[NOTE.D2, 0.55, 'sawtooth', -6], [NOTE.D2, 0.5, 'sine', 0], [NOTE.A2, 0.34, 'triangle', 5], [NOTE.D3, 0.24, 'sawtooth', 7], [NOTE.F3, 0.12, 'triangle', -4]];
    for (const [f, g, type, det] of padFreqs) {
      if (endTime < fromTime) continue;
      const osc = ctx.createOscillator();
      osc.type = type; osc.frequency.value = tr(f); osc.detune.value = det;
      const gg = ctx.createGain(); gg.gain.value = g;
      osc.connect(gg); gg.connect(padFilter);
      srcStart(osc, baseCtx, 0, endTime - fromTime + 0.8);
    }
    // 缓慢呼吸 LFO
    if (this._padFilter) {
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
      const lg = ctx.createGain(); lg.gain.value = 120;
      lfo.connect(lg); lg.connect(this._padFilter.frequency);
      srcStart(lfo, baseCtx, 0, endTime - fromTime + 0.5);
    }

    // ---------- 心跳低鼓 ----------
    const kickTimes = [4.6, 5.3, 6.68, 7.75, 8.85, 9.55];
    for (const t of kickTimes) {
      if (!plays(t)) continue;
      buildTone({ when: at(t), freq: 62, toFreq: 36, type: 'sine', dur: 0.42, gain: 0.2, attack: 0.008, decay: 0.36, destNode: out });
      buildTone({ when: at(t), freq: 120, toFreq: 70, type: 'triangle', dur: 0.14, gain: 0.05, attack: 0.004, decay: 0.12, destNode: out });
    }

    // ---------- 拨弦 / 铁片音色 ----------
    const pluck = (t, note, vol, pan = 0, dur = 1.1, bright = 1) => {
      if (!plays(t)) return;
      const f = tr(typeof note === 'number' ? note : NOTE[note]);
      const w = at(t);
      buildTone({ when: w, freq: f, type: 'triangle', dur, gain: vol, attack: 0.006, decay: dur * 0.9, destNode: out, pan, send: 0.45 });
      buildTone({ when: w, freq: f * 2.01, type: 'sine', dur: dur * 0.55, gain: vol * 0.32 * bright, attack: 0.004, decay: dur * 0.5, destNode: out, pan: -pan, send: 0.5 });
      buildTone({ when: w, freq: f * 3.98, type: 'sine', dur: dur * 0.25, gain: vol * 0.09 * bright, attack: 0.003, decay: dur * 0.22, destNode: out, pan, send: 0.35 });
    };
    // 书写段：稀疏、克制
    const writeNotes = [
      [0.22, 'D4', 0.11, -0.2, 1.4], [0.86, 'A3', 0.09, 0.16, 1.4], [1.42, 'F4', 0.11, -0.12, 1.3],
      [2.02, 'C4', 0.085, 0.22, 1.4], [2.58, 'D4', 0.1, 0.05, 1.3], [3.12, 'A4', 0.075, -0.08, 1.6],
      [3.72, 'D4', 0.11, -0.15, 1.4], [4.18, 'F4', 0.12, 0.12, 1.2],
    ];
    for (const [t, n, v, p, d] of writeNotes) pluck(t, n, v, p, d);
    // 锻打段：有推进感的十六分/八分音型
    const arp = ['D4', 'A4', 'F4', 'C5', 'A4', 'D5', 'F4', 'A4', 'D4', 'C5', 'A4', 'F4'];
    let tt = 4.62, k = 0;
    const arpStep = 0.349 * (86 / tempo);
    while (tt < 10.0) {
      const prog = (tt - 4.6) / 5.4;
      const accent = k % 4 === 0 ? 1.35 : (k % 4 === 2 ? 1.1 : 0.85);
      pluck(tt, arp[k % arp.length], (0.085 + 0.05 * prog) * accent, Math.sin(k * 1.7) * 0.28, 0.9 + 0.4 * (1 - prog), 1.15);
      tt += arpStep;
      k++;
    }
    // 冷却段：稀疏回响
    const coolNotes = [[10.65, 'D4', 0.11, -0.1, 2.2], [11.35, 'A4', 0.095, 0.14, 2.0], [12.15, 'F4', 0.095, -0.12, 2.0], [12.95, 'D5', 0.075, 0.1, 2.6], [13.7, 'A4', 0.07, -0.06, 2.8]];
    for (const [t, n, v, p, d] of coolNotes) pluck(t, n, v, p, d, 0.9);

    // 冲击前的气息 / 上升噪声
    for (const [t, s] of [[6.0, 0.8], [7.2, 0.9], [8.5, 1.1]]) {
      const st = t - 0.55;
      if (!plays(st)) continue;
      buildNoise(at(st), 0.52, 'bandpass', 380, 1900, 0.065 * s, out, 0, 1.2);
    }
    // 冷却高频泛音
    if (plays(10.8)) {
      buildTone({ when: at(11.0), freq: tr(NOTE.D6), type: 'sine', dur: 4.0, gain: 0.022, attack: 0.8, decay: 4.0, destNode: out, pan: 0.25, send: 0.8 });
      buildTone({ when: at(11.6), freq: tr(NOTE.A5 * 2), type: 'sine', dur: 3.2, gain: 0.018, attack: 0.7, decay: 3.2, destNode: out, pan: -0.25, send: 0.8 });
    }
  }

  _buildSFX(ctx, layer, out, rev, fromTime, endTime, baseCtx, at, srcStart, buildNoise, buildTone, track) {
    const plays = (t) => t >= fromTime - 0.02 && t <= endTime + 0.02;
    const sfx = layer.audio || {};
    const impacts = sfx.impactTimes || [6.0, 7.2, 8.5];
    const scales = [0.82, 0.95, 1.12];

    // 书写笔触
    const brushTimes = [0.04, 0.5, 1.0, 1.5, 2.0, 2.52, 3.02];
    brushTimes.forEach((t, i) => {
      if (!plays(t)) return;
      buildNoise(at(t), 0.24, 'bandpass', 1150 + i * 60, 760, 0.055, out, (i % 2 ? 0.3 : -0.25), 1.4);
      buildTone({ when: at(t), freq: 196 + i * 24, type: 'sine', dur: 0.32, gain: 0.028, attack: 0.03, decay: 0.3, destNode: out, pan: -0.1, send: 0.6 });
    });

    impacts.forEach((t, idx) => {
      const s = scales[idx] || 1;
      // 风阻：由高到低的呼啸
      if (plays(t - 0.34)) {
        buildNoise(at(t - 0.34), 0.33, 'bandpass', 1500, 260, 0.16 * s, out, 0.15, 1.1);
      }
      if (!plays(t)) return;
      const w = at(t);
      // 锻锤金属泛音簇
      const partials = [
        [372, 1.0, 0.22], [681, 1.68, 0.145], [1034, 2.58, 0.095], [1492, 3.72, 0.06],
        [2130, 5.12, 0.04], [2890, 6.95, 0.026], [3810, 8.8, 0.015],
      ];
      partials.forEach(([f, dk, g], pi) => {
        buildTone({
          when: w + pi * 0.0015, freq: f * (1 + (idx - 1) * 0.012), type: pi % 2 ? 'sine' : 'triangle',
          dur: dk * 1.25 * s, gain: g * s, attack: 0.002, decay: dk * s, destNode: out, pan: 0.18,
          send: 0.55, detune: (pi - 3) * 7,
        });
      });
      // 锤头闷响
      buildTone({ when: w, freq: 84, toFreq: 40, type: 'sine', dur: 0.3, gain: 0.42 * s, attack: 0.002, decay: 0.26, destNode: out });
      buildTone({ when: w, freq: 148, toFreq: 62, type: 'triangle', dur: 0.16, gain: 0.16 * s, attack: 0.002, decay: 0.14, destNode: out });
      // 金属撞击噪声瞬态
      buildNoise(w, 0.11, 'highpass', 2100, 1300, 0.16 * s, out, 0.05, 0.7);
      buildNoise(w, 0.055, 'bandpass', 3800, 1400, 0.1 * s, out, 0.12, 1.8);
      // 火星嘶鸣
      buildNoise(w + 0.06, 0.55 * s, 'highpass', 4200, 2800, 0.04 * s, out, 0.3, 0.6);
      const crackleBase = w + 0.15;
      const rng = mulberry32(300 + idx * 17);
      for (let c = 0; c < 7; c++) {
        const ct = crackleBase + rng() * 0.75;
        buildNoise(ct, 0.022 + rng() * 0.018, 'highpass', 5200 + rng() * 1800, 4200, 0.034 * s * (0.5 + rng()), out, (rng() - 0.5) * 0.7, 1.5);
      }
    });

    // 冷却蒸汽嘶声
    const coolStart = sfx.coolStart ?? 10.55, coolEnd = sfx.coolEnd ?? 13.4;
    if (plays(coolStart)) {
      const dur = coolEnd - coolStart;
      const src = ctx.createBufferSource();
      src.buffer = makeNoiseBuffer(ctx, Math.max(1, dur + 0.5), 771);
      const flt = ctx.createBiquadFilter(); flt.type = 'highpass'; flt.frequency.value = 2600; flt.Q.value = 0.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at(Math.max(coolStart, fromTime)));
      g.gain.linearRampToValueAtTime(0.085, at(coolStart + 0.7));
      g.gain.linearRampToValueAtTime(0.065, at(coolStart + 1.5));
      g.gain.exponentialRampToValueAtTime(0.0001, at(coolEnd));
      src.connect(flt); flt.connect(g); g.connect(out);
      srcStart(src, at(coolStart), 0, dur + 0.2);
      // 水滴般的高频收束
      buildTone({ when: at(12.55), freq: NOTE.A5, type: 'sine', dur: 1.8, gain: 0.035, attack: 0.02, decay: 1.6, destNode: out, pan: -0.2, send: 0.8 });
      buildTone({ when: at(13.05), freq: NOTE.D6, type: 'sine', dur: 1.6, gain: 0.03, attack: 0.02, decay: 1.5, destNode: out, pan: 0.2, send: 0.8 });
    }
  }

  async renderOffline(project, comp, duration = 15, sampleRate = 44100) {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OC) throw new Error('当前环境不支持 OfflineAudioContext');
    const oc = new OC(2, Math.ceil(duration * sampleRate), sampleRate);
    const master = oc.createGain(); master.gain.value = 0.8;
    const compr = oc.createDynamicsCompressor();
    compr.threshold.value = -14; compr.knee.value = 18; compr.ratio.value = 4; compr.attack.value = 0.004; compr.release.value = 0.22;
    master.connect(compr); compr.connect(oc.destination);
    const nodes = [];
    this._scheduleInto(oc, project, comp, 0, duration, 0.05, master, { nodes });
    const buf = await oc.startRendering();
    const dataL = buf.getChannelData(0), dataR = buf.getChannelData(1);
    const win = Math.floor(sampleRate * 0.5);
    const rms = [];
    let peak = 0;
    for (let i = 0; i < dataL.length; i += win) {
      let sum = 0, cnt = 0;
      for (let j = i; j < Math.min(dataL.length, i + win); j++) {
        const v = (dataL[j] + dataR[j]) * 0.5;
        sum += v * v; cnt++;
        if (Math.abs(v) > peak) peak = Math.abs(v);
      }
      rms.push(Math.sqrt(sum / Math.max(1, cnt)));
    }
    return { rms, peak, duration };
  }

  waveform(layer, comp, n = 180) {
    // 用于时间轴音频条带的可视化包络（根据音色参数生成，仅作 UI 显示）
    const out = new Float32Array(n);
    const dur = comp.duration || 15;
    const kind = layer.audio?.kind || 'forgeScore';
    if (kind === 'forgeSFX') {
      const addSpike = (t, w, h) => {
        for (let i = 0; i < n; i++) {
          const x = (i / (n - 1)) * dur;
          const d = Math.abs(x - t) / w;
          if (d < 1) out[i] = Math.max(out[i], h * Math.pow(1 - d, 1.5));
        }
      };
      [0.1, 0.55, 1.05, 1.55, 2.05, 2.55, 3.05].forEach((t) => addSpike(t, 0.16, 0.25));
      (layer.audio?.impactTimes || [6, 7.2, 8.5]).forEach((t, i) => { addSpike(t - 0.2, 0.3, 0.45); addSpike(t, 0.16, 0.95 + i * 0.05); addSpike(t + 0.35, 0.45, 0.35); });
      const cs = layer.audio?.coolStart ?? 10.55, ce = layer.audio?.coolEnd ?? 13.4;
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * dur;
        if (x > cs && x < ce) out[i] = Math.max(out[i], 0.18 * Math.sin(Math.PI * (x - cs) / (ce - cs)));
      }
    } else {
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * dur;
        let v = 0.10 + 0.08 * Math.sin(x * 0.9 + 1);
        if (x > 4.4 && x < 10.2) v += 0.22 + 0.08 * Math.sin(x * 17.9);
        if (x > 10.2) v *= Math.max(0, 1 - (x - 10.2) / 5.2);
        out[i] = clamp(v, 0.02, 0.95);
      }
    }
    return out;
  }
}

export { AudioEngine };
