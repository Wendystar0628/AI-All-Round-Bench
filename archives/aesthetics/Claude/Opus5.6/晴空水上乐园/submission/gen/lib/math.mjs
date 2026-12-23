// 数学与噪声工具（确定性，全部可复现）
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
export const TAU = Math.PI * 2;

export function hash1(n) { n = Math.imul(n ^ 0x27d4eb2d, 0x85ebca6b); n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16; return (n >>> 0) / 4294967296; }
export function hash2(x, y) { return hash1(Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663)); }
export function hash3(x, y, z) { return hash1(Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791)); }

export function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash2(ix, iy), hash2(ix + 1, iy), fx), lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), fx), fy);
}
export function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = lerp(lerp(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), fx), lerp(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), fx), fy);
  const b = lerp(lerp(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), fx), lerp(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), fx), fy);
  return lerp(a, b, fz);
}
export function fbm2(x, y, o = 4) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * noise2(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; } return s / n; }
// 块状噪声：每个格子一个常数，边界带抖动，用来做一块块的岩石
export function cell2(x, y) { return hash2(Math.floor(x), Math.floor(y)); }

export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 2D 有符号距离
export const sdCircle = (cx, cz, r) => (x, z) => Math.hypot(x - cx, z - cz) - r;
export const sdBox = (x0, z0, x1, z1, r = 0) => { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = Math.abs(x1 - x0) / 2 - r, hz = Math.abs(z1 - z0) / 2 - r; return (x, z) => { const dx = Math.abs(x - cx) - hx, dz = Math.abs(z - cz) - hz; return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - r; }; };
export const sdUnion = (k, ...f) => (x, z) => { let d = f[0](x, z); for (let i = 1; i < f.length; i++) d = k > 0 ? smin(d, f[i](x, z), k) : Math.min(d, f[i](x, z)); return d; };
export const sdSub = (a, b) => (x, z) => Math.max(a(x, z), -b(x, z));
export const sdAnd = (a, b) => (x, z) => Math.max(a(x, z), b(x, z));
export const sdSeg = (ax, az, bx, bz, r) => (x, z) => { const px = x - ax, pz = z - az, dx = bx - ax, dz = bz - az; const t = clamp((px * dx + pz * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(px - dx * t, pz - dz * t) - r; };
export const sdPolyline = (pts, r) => (x, z) => { let d = 1e9; for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; const px = x - ax, pz = z - az, dx = bx - ax, dz = bz - az; const t = clamp((px * dx + pz * dz) / (dx * dx + dz * dz || 1), 0, 1); const q = Math.hypot(px - dx * t, pz - dz * t); if (q < d) d = q; } return d - r; };

// Catmull-Rom（向心参数化）采样，返回等弧长点列
export function catmull(pts, step = 0.1, closed = false) {
  const n = pts.length, D = pts[0].length, dense = [];
  const P = i => closed ? pts[((i % n) + n) % n] : i < 0 ? pts[0].map((v, k) => 2 * v - pts[1][k]) : i >= n ? pts[n - 1].map((v, k) => 2 * v - pts[n - 2][k]) : pts[i];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const dd = (a, b) => Math.max(1e-4, Math.pow(a.reduce((s, v, k) => s + (v - b[k]) ** 2, 0), 0.25));
    const t0 = 0, t1 = t0 + dd(p0, p1), t2 = t1 + dd(p1, p2), t3 = t2 + dd(p2, p3);
    const N = 60;
    for (let j = 0; j < N; j++) {
      const t = lerp(t1, t2, j / N), q = [];
      for (let k = 0; k < D; k++) {
        const a1 = ((t1 - t) * p0[k] + (t - t0) * p1[k]) / (t1 - t0), a2 = ((t2 - t) * p1[k] + (t - t1) * p2[k]) / (t2 - t1), a3 = ((t3 - t) * p2[k] + (t - t2) * p3[k]) / (t3 - t2);
        const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0), b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
        q.push(((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1));
      }
      dense.push(q);
    }
  }
  dense.push(closed ? pts[0].slice() : pts[n - 1].slice());
  return resample(dense, step);
}
export function resample(pts, step) {
  const out = [pts[0].slice()]; let acc = 0, total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
  const n = Math.max(2, Math.round(total / step)), st = total / n; let next = st;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = dist(a, b);
    while (acc + L >= next - 1e-9 && out.length < n) { const t = (next - acc) / (L || 1); out.push(a.map((v, k) => lerp(v, b[k], t))); next += st; }
    acc += L;
  }
  out.push(pts[pts.length - 1].slice()); out.step = st; out.length3 = total; return out;
}
export function dist(a, b) { let s = 0; for (let k = 0; k < 3 && k < a.length; k++) s += (a[k] - b[k]) ** 2; return Math.sqrt(s); }
export function blurPath(p, r, it = 2, dims = [0, 1, 2]) { // 端点固定的滑动平均
  for (let q = 0; q < it; q++) { const c = p.map(v => v.slice()); for (let i = 1; i < p.length - 1; i++) { const w = Math.min(r, i, p.length - 1 - i); for (const k of dims) { let s = 0; for (let j = -w; j <= w; j++) s += c[i + j][k]; p[i][k] = s / (2 * w + 1); } } } return p;
}
export const V = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
