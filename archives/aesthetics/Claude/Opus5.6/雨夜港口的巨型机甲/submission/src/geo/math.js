// 基础数学：数组向量、3x4 仿射、确定性随机、样条、薄板样条深度场

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const DEG = Math.PI / 180;

// ---------- 仿射矩阵：12 个数，行主序 [r00 r01 r02 tx | r10 ... ] ----------
export const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const Sc = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
export const Rx = d => { const c = Math.cos(d * DEG), s = Math.sin(d * DEG); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]; };
export const Ry = d => { const c = Math.cos(d * DEG), s = Math.sin(d * DEG); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]; };
export const Rz = d => { const c = Math.cos(d * DEG), s = Math.sin(d * DEG); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]; };
export function mm(...ms) {
  let A = ms[0];
  for (let k = 1; k < ms.length; k++) {
    const B = ms[k], R = new Array(12);
    for (let r = 0; r < 3; r++) {
      const a = A[r * 4], b = A[r * 4 + 1], c = A[r * 4 + 2], d = A[r * 4 + 3];
      R[r * 4] = a * B[0] + b * B[4] + c * B[8];
      R[r * 4 + 1] = a * B[1] + b * B[5] + c * B[9];
      R[r * 4 + 2] = a * B[2] + b * B[6] + c * B[10];
      R[r * 4 + 3] = a * B[3] + b * B[7] + c * B[11] + d;
    }
    A = R;
  }
  return A;
}
export const tp = (M, p) => [
  M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3],
  M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7],
  M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]];
export const td = (M, p) => [
  M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
  M[4] * p[0] + M[5] * p[1] + M[6] * p[2],
  M[8] * p[0] + M[9] * p[1] + M[10] * p[2]];
/** 正交（可含镜像）矩阵的逆 */
export function inv(M) {
  const a = M[0], b = M[1], c = M[2], d = M[4], e = M[5], f = M[6], g = M[8], h = M[9], i = M[10];
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
  const R = [A / D, (c * h - b * i) / D, (b * f - c * e) / D, 0, B / D, (a * i - c * g) / D, (c * d - a * f) / D, 0, C / D, (b * g - a * h) / D, (a * e - b * d) / D, 0];
  const t = td(R, [M[3], M[7], M[11]]);
  R[3] = -t[0]; R[7] = -t[1]; R[11] = -t[2];
  return R;
}
/** 以 o 为原点、y 轴指向 dir、x 轴尽量贴近 xh 的坐标架 */
export function frameY(o, dir, xh = [1, 0, 0]) {
  const y = norm(dir);
  let x = mad(xh, y, -dot(xh, y));
  if (len(x) < 1e-4) { const alt = Math.abs(y[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; x = mad(alt, y, -dot(alt, y)); }
  x = norm(x);
  const z = cross(x, y);
  return [x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2]];
}
/** x、y 轴与原点给定的坐标架（z = x × y） */
export function frameXY(o, x, y) {
  x = norm(x); y = norm(mad(y, x, -dot(x, y)));
  const z = cross(x, y);
  return [x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2]];
}

// ---------- 随机 ----------
export function rng(seed) {
  let a = seed >>> 0 || 1;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = arr => arr[Math.floor(f() * arr.length) % arr.length];
  f.sign = () => (f() < 0.5 ? -1 : 1);
  f.gauss = () => { let u = 0, v = 0; while (!u) u = f(); while (!v) v = f(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307 * v); };
  return f;
}
export const hash1 = n => { let t = Math.imul((n | 0) ^ 0x9E3779B9, 0x85ebca6b); t ^= t >>> 13; t = Math.imul(t, 0xc2b2ae35); t ^= t >>> 16; return (t >>> 0) / 4294967296; };

// ---------- 曲线 ----------
/** Catmull-Rom 采样（2D/3D 任意维），n = 每段细分 */
export function crv(pts, n = 6, closed = false) {
  const out = [], N = pts.length, dim = pts[0].length;
  const at = i => closed ? pts[(i + N) % N] : pts[clamp(i, 0, N - 1)];
  const segs = closed ? N : N - 1;
  for (let i = 0; i < segs; i++) {
    const p1 = at(i), p2 = at(i + 1);
    const p0 = (!closed && i === 0) ? p1.map((c, k) => 2 * c - p2[k]) : at(i - 1);
    const p3 = (!closed && i === N - 2) ? p2.map((c, k) => 2 * c - p1[k]) : at(i + 2);
    for (let j = 0; j < n; j++) {
      const t = j / n, t2 = t * t, t3 = t2 * t, q = [];
      for (let k = 0; k < dim; k++) q.push(0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
      out.push(q);
    }
  }
  if (!closed) out.push(pts[N - 1].slice());
  return out;
}
/** 圆弧点列（度） */
export function arc(cx, cy, r, a0, a1, n = 12) {
  const o = [];
  for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * DEG; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return o;
}
/** 分段线性 / 平滑插值表 */
export function table(xs, ys, smoothing = true) {
  const n = xs.length;
  if (!smoothing) return x => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < n; i++) if (x <= xs[i]) return mix(ys[i - 1], ys[i], (x - xs[i - 1]) / (xs[i] - xs[i - 1])); return ys[n - 1]; };
  // 单调 Hermite（Fritsch–Carlson）
  const d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]);
  return x => {
    if (x <= xs[0]) return ys[0] + (x - xs[0]) * m[0];
    if (x >= xs[n - 1]) return ys[n - 1] + (x - xs[n - 1]) * m[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return ys[i] * (2 * t3 - 3 * t2 + 1) + h * m[i] * (t3 - 2 * t2 + t) + ys[i + 1] * (-2 * t3 + 3 * t2) + h * m[i + 1] * (t3 - t2);
  };
}

// ---------- 薄板样条深度场：给几个 [x, y, z] 控制深度，得到过这些点的光滑面 ----------
export function field(pts, lambda = 0) {
  const n = pts.length, N = n + 3;
  const A = Array.from({ length: N }, () => new Float64Array(N + 1));
  const phi = r2 => r2 < 1e-12 ? 0 : 0.5 * r2 * Math.log(r2);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) A[i][j] = phi((pts[i][0] - pts[j][0]) ** 2 + (pts[i][1] - pts[j][1]) ** 2) + (i === j ? lambda : 0);
    A[i][n] = A[n][i] = 1; A[i][n + 1] = A[n + 1][i] = pts[i][0]; A[i][n + 2] = A[n + 2][i] = pts[i][1];
    A[i][N] = pts[i][2];
  }
  for (let c = 0; c < N; c++) {
    let p = c; for (let r = c + 1; r < N; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const pv = A[c][c] || 1e-12;
    for (let r = 0; r < N; r++) if (r !== c) { const f = A[r][c] / pv; if (f) for (let k = c; k <= N; k++) A[r][k] -= f * A[c][k]; }
  }
  const w = new Float64Array(N); for (let i = 0; i < N; i++) w[i] = A[i][N] / (A[i][i] || 1e-12);
  const X = Float64Array.from(pts, p => p[0]), Y = Float64Array.from(pts, p => p[1]);
  return (x, y) => {
    let s = w[n] + w[n + 1] * x + w[n + 2] * y;
    for (let i = 0; i < n; i++) { const dx = x - X[i], dy = y - Y[i], r2 = dx * dx + dy * dy; if (r2 > 1e-12) s += w[i] * 0.5 * r2 * Math.log(r2); }
    return s;
  };
}
