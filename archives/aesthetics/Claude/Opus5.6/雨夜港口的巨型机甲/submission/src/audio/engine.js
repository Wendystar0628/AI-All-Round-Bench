// 声音引擎：素材由程序合成（synth.js），响度与方位由声景函数给出（scape.js）。
// 实时观看与逐帧导出走同一张混音图，区别只在参数是逐帧更新还是预先排好
import { SR } from './synth.js';
import { listen, LOOPS, oneShots } from './scape.js';
import { getSchedule, setSchedule } from '../env/world.js';

// —— 素材库：几个后台线程分头合成 ——
const ORDER = ['rainFar', 'seaLow', 'white', 'rainMid', 'heli', 'seaWash', 'reactor', 'rainMetal', 'splash0', 'splash1', 'splash2', 'splash3', 'quay0', 'quay1', 'quay2', 'rainBox', 'rainGround', 'slap', 'thunderFar1', 'thunderNear', 'thunderFar0', 'horn', 'creak0', 'creak1', 'creak2'];
let bank = null;
export function loadBank() {
  if (bank) return bank; const got = {}, done = {}, all = {}; for (const n of ORDER) all[n] = new Promise(r => { done[n] = r; });
  const put = (n, ch) => { const b = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: SR }); ch.forEach((x, i) => b.copyToChannel(x, i)); got[n] = b; done[n](b); };
  const q = [...ORDER], here = async n => { const { JOBS } = await import('./synth.js'); put(n, JOBS[n]()); };
  for (let k = Math.min(5, Math.max(2, (navigator.hardwareConcurrency || 4) - 2)); k--;) {
    let cur = null; const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), next = () => { cur = q.shift(); if (cur) w.postMessage(cur); else w.terminate(); };
    w.onmessage = e => { put(e.data.name, e.data.ch); next(); }; w.onerror = async e => { e.preventDefault(); w.terminate(); if (cur) await here(cur); while (q.length) await here(q.shift()); }; next();
  }
  return bank = { got, all };
}

// —— 混音图 ——
/** 总线：切掉听不见的超低频 → 轻压缩 → 限幅 → 软削波兜底（输出不会超过 0.95） */
function master(ctx) {
  const N = (t, o) => { const n = ctx[t](); for (const k in o) n[k].value !== undefined ? n[k].value = o[k] : n[k] = o[k]; return n; };
  const inp = N('createGain', { gain: .62 }), hp = N('createBiquadFilter', { type: 'highpass', frequency: 30, Q: .7 }), sh = N('createBiquadFilter', { type: 'highshelf', frequency: 6500, gain: -1.5 });
  const cp = N('createDynamicsCompressor', { threshold: -8, knee: 6, ratio: 6, attack: .003, release: .20 }), trim = N('createGain', { gain: .74 }), ws = ctx.createWaveShaper(), out = N('createGain', { gain: 0 });
  const c = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 2, a = Math.abs(x); c[i] = Math.sign(x) * (a < .7 ? a : .7 + .25 * Math.tanh((a - .7) / .25)); } ws.curve = c; const pre = N('createGain', { gain: .5 });
  inp.connect(hp).connect(sh).connect(cp).connect(trim).connect(pre).connect(ws).connect(out).connect(ctx.destination); return { inp, out };
}
/** 一个声源：素材 → 滤波 → 增益 → 声像 → 总线 */
function voice(ctx, buf, def, dst) {
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = buf; s.loop = !!def.loop; s.playbackRate.value = def.rate || 1; fl.type = def.type || 'lowpass'; fl.Q.value = def.q || .5; g.gain.value = 0;
  s.connect(fl).connect(g).connect(p).connect(dst); return { s, fl, g, p, f: def.f, stop() { try { s.stop(); } catch { /* 还没开始 */ } s.disconnect(); p.disconnect(); } };
}
const hz = f => Math.min(20000, Math.max(40, f));

// —— 实时 ——
export function createLiveAudio() {
  const B = loadBank(), ctx = new AudioContext({ sampleRate: SR, latencyHint: 'interactive' }), M = master(ctx), loops = [], shots = new Set(); let last = null, off = false, paused = false;
  const AHEAD = .30, set = (v, E, now, tau) => { const [g, p, f] = v.f(E); v.g.gain.setTargetAtTime(g, now, tau); v.p.pan.setTargetAtTime(p, now, tau); v.fl.frequency.setTargetAtTime(hz(f), now, tau); };
  LOOPS.forEach((d, i) => B.all[d.buf].then(b => { if (off) return; const v = voice(ctx, b, { ...d, loop: true }, M.inp); v.s.start(0, (d.off || i * .37) % b.duration); loops.push(v); }));
  const level = (v, tau) => M.out.gain.setTargetAtTime(v, ctx.currentTime, tau), clear = () => { for (const v of shots) v.stop(); shots.clear(); };
  return {
    ctx, out: M.out, get voices() { return loops.length + shots.size; },
    start(t) { last = t; ctx.resume(); level(1, .55); },
    update(t, cam) {
      if (paused || ctx.state !== 'running') { last = t; return; } const now = ctx.currentTime, E = listen(t, cam); for (const v of loops) set(v, E, now, .07);
      for (const v of shots) if (now > v.end) { v.stop(); shots.delete(v); } else set(v, E, now, .07);
      const to = t + AHEAD; if (last === null || Math.abs(to - last) > 2) last = t; if (to > last) { oneShots(last, to, d => { const b = B.got[d.buf]; if (!b) return; const at = Math.max(now, now + d.t - t), v = voice(ctx, b, d, M.inp), [g, p, f] = d.f(E); v.g.gain.value = g; v.p.pan.value = p; v.fl.frequency.value = hz(f); v.s.start(at); v.end = at + b.duration / (d.rate || 1) + .1; shots.add(v); }); last = to; }
    },
    pause(on) { if (on === paused) return; paused = on; if (on) { level(0, .03); setTimeout(() => { if (paused) ctx.suspend(); }, 160); } else { ctx.resume(); level(1, .4); } },
    resync(t) { clear(); last = t; }, close() { off = true; clear(); ctx.close(); },
  };
}

// —— 导出：整段预先排好，离线渲染成 WAV ——
const RATE = 100; // 参数曲线每秒取样数
const smooth = a => { const o = new Float32Array(a.length), n = a.length - 1; for (let i = 0; i <= n; i++) { let s = 0; for (let k = -3; k <= 3; k++) s += a[Math.min(n, Math.max(0, i + k))]; o[i] = s / 7; } return o; }; // 约 60 ms，切镜时不爆音
export async function renderTour(tour) {
  const B = loadBank(); await Promise.all(ORDER.map(n => B.all[n])); const L = tour.length, ctx = new OfflineAudioContext(2, Math.round(L * SR), SR), M = master(ctx), n = Math.ceil(L * RATE), ears = [], keep = getSchedule(); setSchedule(tour.schedule);
  for (let i = 0; i <= n; i++) { const t = Math.min(L - 1e-4, i / RATE); ears.push(listen(t, tour.camera(t, 16 / 9))); }
  const curves = (v, i0, i1, t0) => { const m = Math.max(2, i1 - i0 + 1), g = new Float32Array(m), p = new Float32Array(m), f = new Float32Array(m); for (let k = 0; k < m; k++) { const r = v.f(ears[Math.min(n, i0 + k)]); g[k] = r[0]; p[k] = r[1]; f[k] = hz(r[2]); } const d = (m - 1) / RATE; v.g.gain.setValueCurveAtTime(smooth(g), t0, d); v.p.pan.setValueCurveAtTime(smooth(p), t0, d); v.fl.frequency.setValueCurveAtTime(smooth(f), t0, d); };
  LOOPS.forEach((d, i) => { const b = B.got[d.buf], v = voice(ctx, b, { ...d, loop: true }, M.inp); v.s.start(0, (d.off || i * .37) % b.duration); curves(v, 0, n, 0); });
  oneShots(0, L, d => { const b = B.got[d.buf], v = voice(ctx, b, d, M.inp); if (d.t >= L) return; v.s.start(d.t); const i0 = Math.round(d.t * RATE); curves(v, i0, Math.min(n, i0 + Math.ceil(b.duration / (d.rate || 1) * RATE)), d.t); });
  setSchedule(keep); M.out.gain.setValueAtTime(0, 0); M.out.gain.linearRampToValueAtTime(1, .12); M.out.gain.setValueAtTime(1, L - 1.3); M.out.gain.linearRampToValueAtTime(0, L - .01);
  return wav(await ctx.startRendering());
}
/** 16 位立体声 WAV */
function wav(b) {
  const n = b.length, o = new DataView(new ArrayBuffer(44 + n * 4)), s = (p, x) => { for (let i = 0; i < x.length; i++) o.setUint8(p + i, x.charCodeAt(i)); }, l = b.getChannelData(0), r = b.getChannelData(1);
  s(0, 'RIFF'); o.setUint32(4, 36 + n * 4, true); s(8, 'WAVEfmt '); o.setUint32(16, 16, true); o.setUint16(20, 1, true); o.setUint16(22, 2, true); o.setUint32(24, SR, true); o.setUint32(28, SR * 4, true); o.setUint16(32, 4, true); o.setUint16(34, 16, true); s(36, 'data'); o.setUint32(40, n * 4, true);
  const q = v => Math.max(-32768, Math.min(32767, Math.round(v * 32767))), a = new Int16Array(o.buffer, 44); for (let i = 0; i < n; i++) { a[i * 2] = q(l[i]); a[i * 2 + 1] = q(r[i]); } return new Blob([o.buffer], { type: 'audio/wav' });
}
