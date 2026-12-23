// 体素陨石：层状断面、裂隙、贯通空洞；目标岩块预先按不规则分区切成若干体素大块
import { M } from '../materials.js';
import { hash, vnoise, clamp, lerp } from '../math.js';
// 低频噪声预采样到 4 格点阵再插值
function lattice(g, fn, s = 4) {
  const nx = Math.ceil(g.nx / s) + 2, ny = Math.ceil(g.ny / s) + 2, nz = Math.ceil(g.nz / s) + 2, a = new Float32Array(nx * ny * nz); const zb = Math.floor(g.z0 / s) * s;
  for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let x = 0; x < nx; x++, i++) a[i] = fn(g.x0 + x * s, g.y0 + j * s, zb + k * s);
  return (x, y, z) => { const X = (x - g.x0) / s, Y = (y - g.y0) / s, Z = (z - zb) / s, xi = X | 0, yi = Y | 0, zi = Z | 0, fx = X - xi, fy = Y - yi, fz = Z - zi, i = xi + nx * (yi + ny * zi), sy = nx, sz = nx * ny; return lerp(lerp(lerp(a[i], a[i + 1], fx), lerp(a[i + sy], a[i + sy + 1], fx), fy), lerp(lerp(a[i + sz], a[i + sz + 1], fx), lerp(a[i + sz + sy], a[i + sz + sy + 1], fx), fy), fz); };
}
export function seedsOf(r) { // 分区种子（局部坐标）；首个裂面大致过撞击点
  const out = []; for (let k = 0; k < r.pieces; k++) { const u = hash(r.seed, k, 1) * 2 - 1, a = (k + hash(r.seed, k, 2) * 0.7) / r.pieces * Math.PI * 2, q = Math.sqrt(1 - u * u) * (0.42 + 0.2 * hash(r.seed, k, 3)); out.push([Math.cos(a) * q * r.r[0], u * 0.55 * r.r[1], Math.sin(a) * q * r.r[2]]); } return out;
}
export function buildRock(g, def) {
  const R = def.rock, { r, seed } = R, cut = []; for (let k = 0; k < (R.facets ?? 9); k++) { const u = hash(seed, k, 11) * 2 - 1, a = hash(seed, k, 12) * 6.283, q = Math.sqrt(1 - u * u); cut.push([Math.cos(a) * q, u, Math.sin(a) * q, 0.68 + 0.26 * hash(seed, k, 13)]); }
  const mean = (r[0] + r[1] + r[2]) / 3, f = 2.2 / mean, caves = []; for (let k = 0; k < (R.caves ?? 2); k++) { const a = hash(seed, k, 21) * 6.283, u = hash(seed, k, 22) * 1.2 - 0.6; caves.push([Math.cos(a) * 0.8 * r[0], u * r[1], Math.sin(a) * 0.8 * r[2], (0.26 + 0.2 * hash(seed, k, 23)) * mean]); }
  const tun = R.tunnel ? [hash(seed, 31) * 0.4 - 0.2, hash(seed, 32) * 0.3 - 0.15] : null, st = R.strata ?? 5;
  const sdf = lattice(g, (x, y, z) => {
    const yy = y; let l = Math.hypot(x / r[0], yy / r[1], z / r[2]); let d = l - 1; for (const c of cut) d = Math.max(d, (x / r[0] * c[0] + yy / r[1] * c[1] + z / r[2] * c[2]) - c[3]);
    d += (vnoise(x * f, y * f, z * f, seed) - 0.5) * 0.40 + (vnoise(x * f * 2.7, y * f * 2.7, z * f * 2.7, seed + 1) - 0.5) * 0.12;
    for (const c of caves) d = Math.max(d, (c[3] - Math.hypot(x - c[0], (y - c[1]) * 1.2, z - c[2])) / mean);
    if (tun) d = Math.max(d, 0.17 - Math.hypot(x / mean - tun[0], (y / mean - tun[1]) * 1.3) + (vnoise(z * f * 2, 3, 7, seed) - 0.5) * 0.1); return d * mean;
  });
  const warp = lattice(g, (x, y, z) => (vnoise(x * f * 3.1, y * f * 3.1, z * f * 3.1, seed + 7) - 0.5) * 2), hue = lattice(g, (x, y, z) => vnoise(x * f * 1.3, y * f * 4, z * f * 1.3, seed + 9));
  const seeds = R.pieces > 1 ? seedsOf(R) : null, me = def.piece, tilt = [hash(seed, 41) * 0.5 - 0.25, hash(seed, 42) * 0.5 - 0.25], bq = mean > 60 ? 3 : mean > 24 ? 2 : 1;
  g.fill(g.x0, g.y0, g.z0, g.x1, g.y1, g.z1, (x, y, z) => {
    const X = x + 0.5, Y = y + 0.5, Z = z + 0.5; const lay = Math.floor((Y + X * tilt[0] + Z * tilt[1]) / st), w = warp(x, y, z); // 层状台阶：同一层共用一条轮廓，水平方向再按块取整
    const yl = clamp((lay + 0.5) * st - X * tilt[0] - Z * tilt[1], g.y0, g.y1 - 2), qx = Math.floor(x / bq) * bq + bq * 0.5, qz = Math.floor(z / bq) * bq + bq * 0.5; let d = sdf(clamp(qx, g.x0, g.x1 - 1), yl, clamp(qz, g.z0, g.z1 - 1)) + (hash(lay, seed, 5) - 0.5) * (R.step ?? 5) * 1.7;
    if (d > 0) return -1; const ck = Math.abs(((X * 0.7 + Z * 0.5 + w * 26) / (mean * 0.8)) % 1); if (d > -9 && (R.crack ?? 1) && ck > 0.955) return -1; // 浅裂隙
    let mat = d > -14 ? [M.ROCK1, M.ROCK2, M.ROCK3, M.ROCK4][Math.min(3, Math.floor((hash(lay, seed, 6) * 0.55 + hue(x, y, z) * 0.75) * 3.2))] : M.ROCK2;
    if (seeds) { // 归属最近的种子（加扰动，裂面起伏）
      let b0 = 1e9, b1 = 1e9, bi = -1, w2 = w * mean * 0.20 + (hash(Math.floor((X + lay * 3) / (st * 1.6)), lay, Math.floor((Z - lay * 2) / (st * 1.6)), seed + 50) - 0.5) * mean * 0.13; for (let k = 0; k < seeds.length; k++) { const s = seeds[k], dd = Math.hypot(X - s[0] + w2, Y - s[1] + w2 * 0.6, Z - s[2] - w2); if (dd < b0) { b1 = b0; b0 = dd; bi = k; } else if (dd < b1) b1 = dd; }
      if (bi !== me) return -1; const e = b1 - b0; if (e < 2.6) return d > -2.2 ? M.ROCKCRACK : M.ROCKHOT; if (e < 9 && d <= -1.5) return M.ROCKHOT;
    }
    return mat;
  });
}
const bnd = (r, k = 1.12) => [-Math.ceil(r[0] * k) - 2, -Math.ceil(r[1] * k) - 2, -Math.ceil(r[2] * k) - 2, Math.ceil(r[0] * k) + 2, Math.ceil(r[1] * k) + 2, Math.ceil(r[2] * k) + 2];
export const TARGETS = {
  tA: { r: [122, 96, 108], seed: 5, pieces: 7, caves: 2, tunnel: 1, strata: 6, step: 7 },   // 主炮目标
  tB: { r: [92, 78, 88], seed: 17, pieces: 7, caves: 2, strata: 5, step: 6 },   // 导弹目标
  tC: { r: [76, 58, 66], seed: 29, pieces: 9, caves: 2, strata: 5, step: 5 },   // 脉冲目标
  tD: { r: [34, 27, 31], seed: 43, pieces: 5, caves: 1, strata: 4, step: 3 },   // 近防目标
};
export const PLAIN = {
  r1: { r: [104, 70, 88], seed: 101, caves: 3, tunnel: 1, strata: 6, step: 7 }, r2: { r: [58, 46, 66], seed: 102, caves: 2, tunnel: 1, strata: 5, step: 5 }, r3: { r: [34, 24, 28], seed: 103, caves: 1, strata: 4, step: 3 },
  r4: { r: [15, 11, 13], seed: 104, caves: 1, strata: 3, step: 2, crack: 0 }, r5: { r: [7, 5, 6], seed: 105, caves: 0, strata: 2, step: 1, crack: 0 }, r6: { r: [4, 2.6, 3.2], seed: 106, caves: 0, strata: 1, step: 0.6, crack: 0 },
};
export const ROCK_MODELS = {};
for (const k in PLAIN) ROCK_MODELS[k] = { def: { bounds: bnd(PLAIN[k].r), pivot: [0, 0, 0], rock: PLAIN[k], chunk: 90 }, build: buildRock };
for (const k in TARGETS) for (let i = 0; i < TARGETS[k].pieces; i++) ROCK_MODELS[k + '_' + i] = { def: { bounds: bnd(TARGETS[k].r), pivot: [0, 0, 0], rock: TARGETS[k], piece: i, chunk: 128 }, build: buildRock };
// 实体碎屑（单体素与小簇）
const shard = (seed, a, b, c, n) => ({ def: { bounds: [0, 0, 0, a, b, c], pivot: [a / 2, b / 2, c / 2] }, build: g => g.fill(0, 0, 0, a, b, c, (x, y, z) => { const e = Math.hypot((x + .5) / a - .5, (y + .5) / b - .5, (z + .5) / c - .5); return e + hash(x, y, z, seed) * n < 0.62 ? (hash(x, y, z, seed + 3) < .45 ? M.ROCKHOT : hash(x, y, z, seed + 4) < .5 ? M.ROCK1 : M.ROCK3) : -1; }) });
ROCK_MODELS.s0 = { def: { bounds: [0, 0, 0, 1, 1, 1], pivot: [.5, .5, .5] }, build: g => g.box(0, 0, 0, 1, 1, 1, M.ROCKHOT) };
ROCK_MODELS.s1 = shard(1, 3, 2, 3, .2); ROCK_MODELS.s2 = shard(2, 5, 4, 4, .3); ROCK_MODELS.s3 = shard(3, 9, 5, 7, .42); ROCK_MODELS.s4 = shard(4, 14, 7, 10, .36);
