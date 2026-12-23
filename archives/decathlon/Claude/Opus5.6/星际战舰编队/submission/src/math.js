// 小型数学库：向量用数组，矩阵列主序
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smoother = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// 确定性哈希 → [0,1)
export function hash(a, b = 0, c = 0, d = 0) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647) + Math.imul(d | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export function rng(seed) { let i = 0; return () => hash(seed, ++i, 7919); }
export function vnoise(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const h = (i, j, k) => hash(xi + i, yi + j, zi + k, s);
  const a = lerp(lerp(h(0, 0, 0), h(1, 0, 0), fx), lerp(h(0, 1, 0), h(1, 1, 0), fx), fy);
  const b = lerp(lerp(h(0, 0, 1), h(1, 0, 1), fx), lerp(h(0, 1, 1), h(1, 1, 1), fx), fy);
  return lerp(a, b, fz);
}
// 连续随机起伏（用于镜头微动、编队漂移）；对周期 P 严格循环
export function loopNoise(t, P, seed, harm = 3) {
  let s = 0, n = 0;
  for (let k = 1; k <= harm; k++) { const a = 1 / k; s += a * Math.sin(2 * Math.PI * (k * t / P + hash(seed, k))); n += a; }
  return s / n;
}
export const mat4 = {
  mul(a, b) {
    const o = new Float64Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  perspective(fovy, asp, n, f, jx = 0, jy = 0) {
    const t = 1 / Math.tan(fovy / 2), o = new Float64Array(16);
    o[0] = t / asp; o[5] = t; o[8] = jx; o[9] = jy; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o;
  },
  ortho(l, r, b, t, n, f) {
    const o = new Float64Array(16);
    o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n); o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1; return o;
  },
  // 相机基：right, up, back
  view(eye, R, U, B) {
    const o = new Float64Array(16);
    o[0] = R[0]; o[4] = R[1]; o[8] = R[2]; o[1] = U[0]; o[5] = U[1]; o[9] = U[2]; o[2] = B[0]; o[6] = B[1]; o[10] = B[2];
    o[12] = -dot(R, eye); o[13] = -dot(U, eye); o[14] = -dot(B, eye); o[15] = 1; return o;
  },
};
export function basisFrom(eye, target, roll = 0) {
  const B = norm(sub(eye, target)); let R = norm(cross([0, 1, 0], B)); let U = cross(B, R);
  if (roll) { const c = Math.cos(roll), s = Math.sin(roll); const R2 = add(mul(R, c), mul(U, s)); U = add(mul(U, c), mul(R, -s)); R = R2; }
  return { R, U, B };
}
// 刚体变换：rot 为 3x3（行主序数组 9），pos；欧拉角 yaw(Y) pitch(X) roll(Z)
export function rotYPR(y, p, r) {
  const cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(r), sr = Math.sin(r);
  // R = Ry * Rx * Rz
  return [cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp,
    cp * sr, cp * cr, -sp,
    -sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp];
}
export function rotAxis(a, th) {
  const [x, y, z] = a, c = Math.cos(th), s = Math.sin(th), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}
export function rotMul(a, b) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
}
export const rotVec = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
export const rotVecT = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
export const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
// 让 +Z 指向 dir 的旋转
export function rotLook(dir, roll = 0) {
  const f = norm(dir); let r = cross([0, 1, 0], f); if (len(r) < 1e-4) r = [1, 0, 0]; r = norm(r); const u = cross(f, r);
  const m = [r[0], u[0], f[0], r[1], u[1], f[1], r[2], u[2], f[2]];
  return roll ? rotMul(m, rotYPR(0, 0, roll)) : m;
}
// 非均匀 Catmull-Rom（C1）
export function splineAt(ts, vs, t) {
  const n = ts.length; if (t <= ts[0]) t = ts[0]; if (t >= ts[n - 1]) t = ts[n - 1];
  let i = 0; while (i < n - 2 && t > ts[i + 1]) i++;
  const t1 = ts[i], t2 = ts[i + 1], h = t2 - t1, u = (t - t1) / h;
  const num = typeof vs[0] === 'number', K = num ? 1 : vs[0].length, out = num ? 0 : new Array(K);
  const g = (j, k) => num ? vs[j] : vs[j][k];
  const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  let r = 0;
  for (let k = 0; k < K; k++) {
    const p1 = g(i, k), p2 = g(i + 1, k), d = (p2 - p1) / h;
    let m1, m2;
    if (i > 0) { const t0 = ts[i - 1], p0 = g(i - 1, k), d0 = (p1 - p0) / (t1 - t0); m1 = (d0 * h + d * (t1 - t0)) / (t2 - t0); } else m1 = d;
    if (i < n - 2) { const t3 = ts[i + 2], p3 = g(i + 2, k), d1 = (p3 - p2) / (t3 - t2); m2 = (d * (t3 - t2) + d1 * h) / (t3 - t1); } else m2 = d;
    r = h00 * p1 + h10 * h * m1 + h01 * p2 + h11 * h * m2; if (!num) out[k] = r;
  }
  return num ? r : out;
}
