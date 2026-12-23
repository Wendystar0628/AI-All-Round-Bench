// 数学、随机与噪声。随机全部带种子，画面每次打开都一致。
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const fract = (x) => x - Math.floor(x);
export const mod = (x, m) => ((x % m) + m) % m;
export const hyp = Math.hypot;
export const hash1 = (n) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453123);
export const hash2 = (a, b) => fract(Math.sin(a * 127.1 + b * 311.7) * 43758.5453123);
export const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const ease5 = (t) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };

export class Rng {
  constructor(seed = 1) { this.a = (seed * 2654435761) >>> 0; }
  f() {
    let a = (this.a = (this.a + 0x6d2b79f5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  r(a = 1, b) { return b === undefined ? this.f() * a : a + (b - a) * this.f(); }
  s(a = 1) { return (this.f() * 2 - 1) * a; }
  int(a, b) { return Math.floor(this.r(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.f() * arr.length)]; }
  chance(p) { return this.f() < p; }
  g() { return (this.f() + this.f() + this.f() - 1.5) / 1.5; }
}

const P = new Uint8Array(512);
{
  const r = new Rng(7);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r.f() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const q = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export function noise2(x, y) {
  const X = Math.floor(x), Y = Math.floor(y), fx = q(x - X), fy = q(y - Y);
  const h = (i, j) => P[P[(X + i) & 255] + ((Y + j) & 255)] / 255;
  return lerp(lerp(h(0, 0), h(1, 0), fx), lerp(h(0, 1), h(1, 1), fx), fy);
}
export function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = q(x - X), fy = q(y - Y), fz = q(z - Z);
  const h = (i, j, k) => P[P[P[(X + i) & 255] + ((Y + j) & 255)] + ((Z + k) & 255)] / 255;
  return lerp(
    lerp(lerp(h(0, 0, 0), h(1, 0, 0), fx), lerp(h(0, 1, 0), h(1, 1, 0), fx), fy),
    lerp(lerp(h(0, 0, 1), h(1, 0, 1), fx), lerp(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
}
export function fbm2(x, y, o = 4) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * noise2(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; } return s / n; }
export function fbm3(x, y, z, o = 3) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * noise3(x, y, z); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; z = z * 2.03 + 3.3; a *= 0.5; } return s / n; }

// 颜色
const cache = new Map();
export function hex(c) {
  if (Array.isArray(c)) return c;
  let v = cache.get(c);
  if (!v) { const n = parseInt(c.slice(1), 16); v = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; cache.set(c, v); }
  return v;
}
export const mix3 = (a, b, t) => { a = hex(a); b = hex(b); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; };
export const mul3 = (a, k) => { a = hex(a); return Array.isArray(k) ? [a[0] * k[0], a[1] * k[1], a[2] * k[2]] : [a[0] * k, a[1] * k, a[2] * k]; };

// 向量（数组）
export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  mad: (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
};

// 过点的 Catmull-Rom（向心近似用均匀即可），返回 n 段重采样点
export function spline(pts, n = 24, closed = false) {
  const m = pts.length, out = [];
  const at = (i) => (closed ? pts[mod(i, m)] : pts[clamp(i, 0, m - 1)]);
  const segs = closed ? m : m - 1;
  for (let k = 0; k <= n; k++) {
    const u = (k / n) * segs, i = Math.min(Math.floor(u), segs - 1), t = u - i;
    out.push(crom(at(i - 1), at(i), at(i + 1), at(i + 2), t));
  }
  return out;
}
export function crom(p0, p1, p2, p3, t) {
  const r = new Array(p1.length), t2 = t * t, t3 = t2 * t;
  for (let d = 0; d < p1.length; d++)
    r[d] = 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t3);
  return r;
}
// 折线到点的距离（二维），返回 [距离, 归一化弧长, 侧向符号]
export function polyDist(pts, x, z) {
  let best = 1e9, bs = 0, sd = 1, acc = 0, total = 0;
  for (let i = 0; i < pts.length - 1; i++) total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / l2);
    const px = ax + dx * t - x, pz = az + dz * t - z, d = Math.hypot(px, pz), l = Math.sqrt(l2);
    if (d < best) { best = d; bs = (acc + t * l) / total; sd = dx * (z - az) - dz * (x - ax) > 0 ? 1 : -1; }
    acc += l;
  }
  return [best, bs, sd];
}
