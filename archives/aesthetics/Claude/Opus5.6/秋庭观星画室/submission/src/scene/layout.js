// 全场的平面与高程：两条主线、水路、三级地势都在这里定，其余模块只引用。
import { smooth, clamp, fbm2, polyDist, lerp, spline } from '../core/util.js';
import { POND } from '../core/materials.js';

export const HALF = 12, BOTTOM = -3.2, TERR = 2.8, FLOOR = 0.95, TX = -2.2, TZ = -4.0;
export const STAIR = { x: 8, w: 2.4, z0: 1.8, z1: -3.8, n: 14 };
export const TORII = { x: 8, z: 9.2 };

export const SLAB_PATH = [[-8.6, 12], [-8.6, 6.3]];
export const STONE_PATH = spline([[-8.6, 6.0], [-8.75, 4.8], [-8.45, 3.6], [-8.6, 2.3], [-8.6, 1.25]], 24);
export const BRANCH = spline([[-8.0, 3.2], [-6.6, 3.75], [-4.6, 4.2], [-2.4, 4.45], [-0.4, 4.25], [0.75, 4.12]], 40);
export const BRANCH2 = spline([[2.95, 4.12], [4.0, 4.3], [5.4, 4.75], [6.9, 4.95]], 24);
export const STREAM = spline([[2.55, -3.75], [2.35, -2.7], [2.85, -1.3], [3.15, 0.1], [2.65, 1.6], [2.0, 2.9], [1.8, 4.1], [1.35, 5.2], [0.95, 6.2]], 64);
export const streamW = (s) => lerp(0.36, 0.52, smooth(0, 0.6, s)) + 0.28 * smooth(0.82, 1, s);
export const SAND = [[-7.5, 6.35], [-7.2, 5.92], [-6.0, 5.78], [-5.0, 5.98], [-4.5, 6.6], [-4.45, 7.4], [-4.58, 8.2], [-4.7, 9.0], [-4.76, 9.8], [-4.72, 10.25], [-5.0, 10.5], [-6.5, 10.55], [-7.35, 10.45], [-7.55, 9.8], [-7.58, 8]];

const MOUNDS = [[-1.7, 1.5, 2.3, 0.44], [0.3, 0.2, 1.7, 0.26], [4.7, 1.0, 1.4, 0.34], [5.2, 7.7, 1.4, 0.22], [-3.0, -2.2, 1.2, 0.20], [-5.6, 4.9, 0.9, 0.12], [10.7, 5.6, 1.5, 0.30], [11.2, 9.6, 1.1, 0.18], [-11.0, 6.2, 1.4, 0.26], [-3.6, 5.6, 1.1, 0.30], [3.6, 6.2, 1.0, 0.18], [0.0, -2.6, 1.6, 0.10]];

export const inTerr = (x, z) => x > TX && z < TZ;
export const stairY = (z) => clamp((STAIR.z0 - z) / (STAIR.z0 - STAIR.z1)) * TERR;

// 路径只在自己的包围盒附近才需要测距
const boxed = (pts, m) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const p of pts) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); } const far = [1e3, 0, 1]; return (x, z) => (x < a - m || x > b + m || z < c - m || z > d + m ? far : polyDist(pts, x, z)); };
const dStone = boxed(STONE_PATH, 1.6), dSlab = boxed(SLAB_PATH, 1.6), dBr = boxed(BRANCH, 1.4), dBr2 = boxed(BRANCH2, 1.4), dStream = boxed(STREAM, 1.6);
function H0(x, z) {
  if (inTerr(x, z)) {
    const r = Math.hypot(x + 0.6, z + 5.6);
    let h = TERR + 0.05 * (fbm2(x * 0.5 + 40, z * 0.5) - 0.5) * smooth(1.4, 3, Math.abs(x - 8)) + 0.34 * Math.exp(-r * r / 2.6);
    return h;
  }
  let k = 1;
  k *= smooth(0.45, 1.5, dStone(x, z)[0]) * smooth(0.6, 1.5, dSlab(x, z)[0]);
  k *= smooth(0.4, 1.3, dBr(x, z)[0]) * smooth(0.4, 1.3, dBr2(x, z)[0]);
  k *= smooth(1.25, 2.2, Math.abs(x - 8));                                   // 参道
  k *= smooth(0, 1, Math.max(x + 3.2, z - 0.8));                              // 画室四周的砂砾
  const pr = Math.hypot(x - POND.x, z - POND.z); k *= smooth(POND.R + 0.05, POND.R + 1.0, pr);
  k *= smooth(0.0, 0.9, Math.max(-7.9 - x, x + 4.3, 5.5 - z, z - 10.8));      // 枯山水
  let m = 0.05 + 0.10 * fbm2(x * 0.55, z * 0.55 + 9);
  for (const [a, b, r, h] of MOUNDS) { const d2 = ((x - a) ** 2 + (z - b) ** 2) / (r * r); if (d2 < 6) m += h * Math.exp(-d2 * 1.3); }
  let h = 0.02 + m * k;
  // 石阶两侧的苔坡
  if (z < 2.6) {
    const e = Math.abs(x - 8) - 1.42; if (e > -0.3) h = Math.max(h, stairY(z + 0.25) * smooth(1.35, 0.05, e) - 0.04);
  }
  const [sd, ss] = dStream(x, z), w = streamW(ss);
  if (sd < w + 0.7) h = lerp(-0.26, h, smooth(w * 0.55, w + 0.42, sd));
  return h;
}
// 高程只算一次，存成 0.08 米的网格，之后双线性取值（高台边界两侧分开存）
const GN = 300, GS = 24 / GN, GA = new Float32Array((GN + 1) ** 2).fill(NaN), GB = new Float32Array((GN + 1) ** 2).fill(NaN);
export function H(x, z) {
  const t = inTerr(x, z), G = t ? GB : GA, fx = clamp((x + 12) / GS, 0, GN - 1e-4), fz = clamp((z + 12) / GS, 0, GN - 1e-4), i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j;
  const g = (p, q) => { const k = q * (GN + 1) + p; let v = G[k]; if (v !== v) { let X = p * GS - 12, Z = q * GS - 12; if (t) { X = Math.max(X, TX + 1e-3); Z = Math.min(Z, TZ - 1e-3); } else if (inTerr(X, Z)) { if (X - TX < TZ - Z) X = TX - 1e-3; else Z = TZ + 1e-3; } v = G[k] = H0(X, Z); } return v; };
  return lerp(lerp(g(i, j), g(i + 1, j), a), lerp(g(i, j + 1), g(i + 1, j + 1), a), b);
}
export const inPondHole = (x, z) => Math.hypot(x - POND.x, z - POND.z) < POND.R - 0.10;
// 切角抽出方向上，岸边要让开的一道缺口
export function inNotch(x, z, grow = 0) {
  const dx = x - POND.x, dz = z - POND.z, [c, s] = POND.wd, a = dx * c + dz * s, b = -dx * s + dz * c;
  return a > 3 && a < POND.R + 1.32 + grow && Math.abs(b) < a * Math.tan(POND.half) * 0.86 + 0.10 + grow;
}
