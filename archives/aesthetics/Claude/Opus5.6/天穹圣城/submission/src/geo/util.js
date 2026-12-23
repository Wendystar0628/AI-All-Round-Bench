// 数学、随机数与噪声。几何模块全部是纯 JS，可以在 Worker 里运行。
export const PI = Math.PI, TAU = Math.PI * 2, DEG = Math.PI / 180;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = x => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mod = (x, n) => ((x % n) + n) % n;
/** 角度差，落在 (-PI, PI] */
export const angDiff = (a, b) => { let d = mod(a - b + PI, TAU) - PI; return d; };

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function rng(seed) {
  let s = (seed * 2654435761) >>> 0;
  const f = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.i = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = a => a[Math.floor(f() * a.length)];
  f.sgn = () => (f() < 0.5 ? -1 : 1);
  f.chance = p => f() < p;
  return f;
}

// ---------------------------------------------------------------- 噪声
const P = new Uint8Array(512);
{
  const r = rng(20261222), p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const G3 = new Float32Array([1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 1, 1, 0, -1, 1, 0, 0, -1, 1, 0, -1, -1]);

/** 三维梯度噪声，约在 [-1, 1] */
export function noise3(x, y, z) {
  const X0 = Math.floor(x), Y0 = Math.floor(y), Z0 = Math.floor(z);
  const fx = x - X0, fy = y - Y0, fz = z - Z0;
  const X = X0 & 255, Y = Y0 & 255, Z = Z0 & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
  let h, g;
  h = (P[AA] & 15) * 3; const g000 = G3[h] * fx + G3[h + 1] * fy + G3[h + 2] * fz;
  h = (P[BA] & 15) * 3; const g100 = G3[h] * (fx - 1) + G3[h + 1] * fy + G3[h + 2] * fz;
  h = (P[AB] & 15) * 3; const g010 = G3[h] * fx + G3[h + 1] * (fy - 1) + G3[h + 2] * fz;
  h = (P[BB] & 15) * 3; const g110 = G3[h] * (fx - 1) + G3[h + 1] * (fy - 1) + G3[h + 2] * fz;
  h = (P[AA + 1] & 15) * 3; const g001 = G3[h] * fx + G3[h + 1] * fy + G3[h + 2] * (fz - 1);
  h = (P[BA + 1] & 15) * 3; const g101 = G3[h] * (fx - 1) + G3[h + 1] * fy + G3[h + 2] * (fz - 1);
  h = (P[AB + 1] & 15) * 3; const g011 = G3[h] * fx + G3[h + 1] * (fy - 1) + G3[h + 2] * (fz - 1);
  h = (P[BB + 1] & 15) * 3; const g111 = G3[h] * (fx - 1) + G3[h + 1] * (fy - 1) + G3[h + 2] * (fz - 1);
  const a = g000 + u * (g100 - g000), b = g010 + u * (g110 - g010), c = g001 + u * (g101 - g001), d = g011 + u * (g111 - g011);
  const e = a + v * (b - a), f = c + v * (d - c);
  g = e + w * (f - e);
  return g;
}
export function fbm3(x, y, z, oct = 4, gain = 0.5, lac = 2.03) {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise3(x, y, z); n += a; a *= gain; x = x * lac + 17.3; y = y * lac - 9.1; z = z * lac + 4.7; }
  return s / n;
}
export function ridge3(x, y, z, oct = 4, gain = 0.5, lac = 2.07) {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(noise3(x, y, z)) * 1.6; s += a * v * v; n += a; a *= gain; x = x * lac + 11.7; y = y * lac + 3.1; z = z * lac - 7.9; }
  return s / n;
}
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const hash3 = hash;
const W = { f1: 0, f2: 0, id: 0 };
/** 三维 Worley 噪声；返回共享对象 {f1, f2, id} */
export function worley3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  let f1 = 9, f2 = 9, id = 0;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = X + i, cy = Y + j, cz = Z + k;
    const h1 = hash(cx, cy, cz), h2 = hash(cx + 57, cy - 13, cz + 91), h3 = hash(cx - 31, cy + 77, cz - 19);
    const dx = cx + h1 - x, dy = cy + h2 - y, dz = cz + h3 - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < f1) { f2 = f1; f1 = d; id = h1 * 0.37 + h2 * 0.63; } else if (d < f2) f2 = d;
  }
  W.f1 = Math.sqrt(f1); W.f2 = Math.sqrt(f2); W.id = id;
  return W;
}

/** Catmull-Rom 曲线采样（可闭合），返回 n 个点 */
export function catmull(pts, n, closed = false, tension = 0.5) {
  const m = pts.length, out = [];
  const seg = closed ? m : m - 1;
  for (let i = 0; i < n; i++) {
    const t = (i / (closed ? n : n - 1)) * seg;
    let k = Math.min(Math.floor(t), seg - 1); const f = t - k;
    const g = j => closed ? pts[mod(j, m)] : pts[clamp(j, 0, m - 1)];
    const p0 = g(k - 1), p1 = g(k), p2 = g(k + 1), p3 = g(k + 2);
    const f2 = f * f, f3 = f2 * f;
    out.push([0, 1, 2].map(c => {
      const m1 = (p2[c] - p0[c]) * tension, m2 = (p3[c] - p1[c]) * tension;
      return (2 * f3 - 3 * f2 + 1) * p1[c] + (f3 - 2 * f2 + f) * m1 + (-2 * f3 + 3 * f2) * p2[c] + (f3 - f2) * m2;
    }));
  }
  return out;
}
/** 折线按弧长重采样；返回 {pts, len, s} */
export function resample(pts, step) {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + len(sub(pts[i], pts[i - 1])));
  const L = s[s.length - 1], n = Math.max(1, Math.round(L / step)), out = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const d = (L * i) / n;
    while (k < s.length - 2 && s[k + 1] < d) k++;
    const f = sat((d - s[k]) / Math.max(1e-9, s[k + 1] - s[k]));
    out.push(mix3(pts[k], pts[k + 1], f));
  }
  return { pts: out, len: L, step: L / n };
}
/** 弧长参数化曲线：返回 at(d) → {p, t} 的取样器 */
export function pathSampler(pts) {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + len(sub(pts[i], pts[i - 1])));
  const L = s[s.length - 1];
  const at = d => {
    d = clamp(d, 0, L);
    let lo = 0, hi = s.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= d) lo = m; else hi = m; }
    const f = (d - s[lo]) / Math.max(1e-9, s[hi] - s[lo]);
    const p = mix3(pts[lo], pts[hi], f);
    const a = pts[Math.max(0, lo - 1)], b = pts[lo], c = pts[hi], e = pts[Math.min(pts.length - 1, hi + 1)];
    const t = norm(mix3(sub(c, a), sub(e, b), f));
    return { p, t };
  };
  return { len: L, at, s };
}
