// 数学、缓动、颜色、随机、文本小工具
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, x) => clamp((x - a) / (b - a));
export const remap = (x, a, b, c, d) => c + (d - c) * clamp((x - a) / (b - a));
export const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const fract = x => x - Math.floor(x);
export const mod = (a, n) => ((a % n) + n) % n;
export const sign = x => (x < 0 ? -1 : 1);

export const E = {
  lin: t => t,
  inQuad: t => t * t,
  outQuad: t => 1 - (1 - t) * (1 - t),
  inOutQuad: t => (t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)),
  inCubic: t => t * t * t,
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOutCubic: t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuart: t => 1 - Math.pow(1 - t, 4),
  inQuart: t => t * t * t * t,
  outQuint: t => 1 - Math.pow(1 - t, 5),
  inOutQuint: t => (t < .5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2),
  outExpo: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inExpo: t => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  inOutExpo: t => (t <= 0 ? 0 : t >= 1 ? 1 : t < .5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2),
  outBack: t => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2),
  outBackS: t => 1 + 1.9 * Math.pow(t - 1, 3) + .9 * Math.pow(t - 1, 2),
  outBackL: t => 1 + 3.6 * Math.pow(t - 1, 3) + 2.6 * Math.pow(t - 1, 2),
  inBack: t => 2.4 * t * t * t - 1.4 * t * t,
  outElastic: t => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -9 * t) * Math.sin((t * 8 - .75) * TAU / 3) + 1),
  // 先猛冲、再缓慢滑行：演出文字用
  slam: t => (t < .28 ? .86 * E.outQuart(t / .28) : .86 + .14 * E.outQuad((t - .28) / .72)),
};
// 片段进度：t 在 start 之后 dur 秒内由 0 到 1
export const seg = (t, start, dur, ease) => { const p = clamp((t - start) / dur); return ease ? ease(p) : p; };
// 出现再消失：in 时长、hold、out 时长
export const pulse = (t, start, i, hold, o, ei = E.outCubic, eo = E.inCubic) =>
  t < start ? 0 : t < start + i ? ei((t - start) / i) : t < start + i + hold ? 1 : t < start + i + hold + o ? 1 - eo((t - start - i - hold) / o) : 0;
// 指数逼近（与帧率无关）
export const approach = (v, target, rate, dt) => target + (v - target) * Math.exp(-rate * dt);

export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * f());
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  return f;
}
// 无状态哈希：同一个 n 永远得到同一个 0..1
export const hash = n => { let x = Math.imul((n | 0) ^ 0x9E3779B9, 0x85EBCA6B); x ^= x >>> 13; x = Math.imul(x, 0xC2B2AE35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };
export const noise1 = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u) * 2 - 1; };

// ---------- 颜色 ----------
const cc = new Map();
export function rgb(c) {
  let v = cc.get(c); if (v) return v;
  if (c[0] === '#') { let h = c.slice(1); if (h.length === 3) h = h.replace(/./g, '$&$&'); const n = parseInt(h.slice(0, 6), 16); v = [n >> 16 & 255, n >> 8 & 255, n & 255, h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1]; }
  else { const m = c.match(/[\d.]+/g).map(Number); v = [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; }
  cc.set(c, v); return v;
}
export const rgba = (c, a) => { const v = rgb(c); return `rgba(${v[0]},${v[1]},${v[2]},${(v[3] * clamp(a)).toFixed(4)})`; };
export const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); t = clamp(t); return `rgba(${Math.round(lerp(p[0], q[0], t))},${Math.round(lerp(p[1], q[1], t))},${Math.round(lerp(p[2], q[2], t))},${lerp(p[3], q[3], t).toFixed(4)})`; };
export const vec = c => { const v = rgb(c); return [v[0] / 255, v[1] / 255, v[2] / 255]; };

// ---------- 数字与文本 ----------
export const comma = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const pad2 = n => String(Math.floor(n)).padStart(2, '0');
export const clock = s => `${pad2(s / 60)}:${pad2(s % 60)}`;
export const clockMs = s => `${pad2(s / 60)}:${pad2(s % 60)}.${pad2((s * 100) % 100)}`;
export const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
