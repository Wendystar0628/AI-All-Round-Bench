// 数学基础：向量、4x4 矩阵（列主序）、噪声、哈希、颜色
export const TAU = Math.PI * 2, D2R = Math.PI / 180, R2D = 180 / Math.PI;
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / ((b - a) || 1e-9)); return t * t * (3 - 2 * t); };
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], (a[2] || 0) + (b[2] || 0)],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0)],
  mul: (a, s) => [a[0] * s, a[1] * s, (a[2] || 0) * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + (a[2] || 0) * (b[2] || 0),
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2] || 0),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2] || 0) || 1; return [a[0] / l, a[1] / l, (a[2] || 0) / l]; },
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0)),
  lerp: (a, b, t) => a.map((x, i) => x + ((b[i] ?? 0) - x) * t),
};
export const M = {
  id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  T: (x, y, z = 0) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  S: (x, y, z = 1) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  Rx(d) { const c = Math.cos(d * D2R), s = Math.sin(d * D2R); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
  Ry(d) { const c = Math.cos(d * D2R), s = Math.sin(d * D2R); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
  Rz(d) { const c = Math.cos(d * D2R), s = Math.sin(d * D2R); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
  // 位置 * Rx*Ry*Rz * 缩放 * -锚点
  trs(pos, rx, ry, rz, sc, an) {
    const cx = Math.cos(rx * D2R), sx = Math.sin(rx * D2R), cy = Math.cos(ry * D2R), sy = Math.sin(ry * D2R), cz = Math.cos(rz * D2R), sz = Math.sin(rz * D2R);
    const a = [cy * cz, cx * sz + sx * sy * cz, sx * sz - cx * sy * cz], b = [-cy * sz, cx * cz - sx * sy * sz, sx * cz + cx * sy * sz], c = [sy, -sx * cy, cx * cy];
    const m = [a[0] * sc[0], a[1] * sc[0], a[2] * sc[0], 0, b[0] * sc[1], b[1] * sc[1], b[2] * sc[1], 0, c[0] * sc[2], c[1] * sc[2], c[2] * sc[2], 0, 0, 0, 0, 1];
    m[12] = pos[0] - (m[0] * an[0] + m[4] * an[1] + m[8] * an[2]);
    m[13] = pos[1] - (m[1] * an[0] + m[5] * an[1] + m[9] * an[2]);
    m[14] = pos[2] - (m[2] * an[0] + m[6] * an[1] + m[10] * an[2]);
    return m;
  },
  pt(m, p) { const x = p[0], y = p[1], z = p[2] || 0; return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]; },
  dir(m, p) { const x = p[0], y = p[1], z = p[2] || 0; return [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z]; },
  pt4(m, p) { const x = p[0], y = p[1], z = p[2] || 0; return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]]; },
  inv(m) {
    const o = new Array(16), b = [];
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7], a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    b[0] = a00 * a11 - a01 * a10; b[1] = a00 * a12 - a02 * a10; b[2] = a00 * a13 - a03 * a10; b[3] = a01 * a12 - a02 * a11; b[4] = a01 * a13 - a03 * a11; b[5] = a02 * a13 - a03 * a12;
    b[6] = a20 * a31 - a21 * a30; b[7] = a20 * a32 - a22 * a30; b[8] = a20 * a33 - a23 * a30; b[9] = a21 * a32 - a22 * a31; b[10] = a21 * a33 - a23 * a31; b[11] = a22 * a33 - a23 * a32;
    let d = b[0] * b[11] - b[1] * b[10] + b[2] * b[9] + b[3] * b[8] - b[4] * b[7] + b[5] * b[6];
    if (Math.abs(d) < 1e-14) return M.id();
    d = 1 / d;
    o[0] = (a11 * b[11] - a12 * b[10] + a13 * b[9]) * d; o[1] = (a02 * b[10] - a01 * b[11] - a03 * b[9]) * d; o[2] = (a31 * b[5] - a32 * b[4] + a33 * b[3]) * d; o[3] = (a22 * b[4] - a21 * b[5] - a23 * b[3]) * d;
    o[4] = (a12 * b[8] - a10 * b[11] - a13 * b[7]) * d; o[5] = (a00 * b[11] - a02 * b[8] + a03 * b[7]) * d; o[6] = (a32 * b[2] - a30 * b[5] - a33 * b[1]) * d; o[7] = (a20 * b[5] - a22 * b[2] + a23 * b[1]) * d;
    o[8] = (a10 * b[10] - a11 * b[8] + a13 * b[6]) * d; o[9] = (a01 * b[8] - a00 * b[10] - a03 * b[6]) * d; o[10] = (a30 * b[4] - a31 * b[2] + a33 * b[0]) * d; o[11] = (a21 * b[2] - a20 * b[4] - a23 * b[0]) * d;
    o[12] = (a11 * b[7] - a10 * b[9] - a12 * b[6]) * d; o[13] = (a00 * b[9] - a01 * b[7] + a02 * b[6]) * d; o[14] = (a31 * b[1] - a30 * b[3] - a32 * b[0]) * d; o[15] = (a20 * b[3] - a21 * b[1] + a22 * b[0]) * d;
    return o;
  },
  isId: m => m.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-9),
  // 视图矩阵：x 右、y 下、z 向屏幕内
  look(pos, target, roll = 0) {
    const f = V.norm(V.sub(target, pos));
    let up = [0, 1, 0]; if (Math.abs(f[1]) > 0.9999) up = [0, 0, f[1] > 0 ? -1 : 1];
    let r = V.norm(V.cross(up, f)), d = V.cross(f, r);
    if (roll) { const c = Math.cos(roll * D2R), s = Math.sin(roll * D2R); const r2 = [0, 1, 2].map(i => r[i] * c + d[i] * s), d2 = [0, 1, 2].map(i => -r[i] * s + d[i] * c); r = r2; d = d2; }
    return [r[0], d[0], f[0], 0, r[1], d[1], f[1], 0, r[2], d[2], f[2], 0, -V.dot(r, pos), -V.dot(d, pos), -V.dot(f, pos), 1];
  },
};
// ---------- 哈希 / 随机 ----------
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function hash2(a, b) { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15 | 0, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15; return h >>> 0; }
export const rnd = (seed, i = 0) => hash2(seed | 0, i | 0) / 4294967296;
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 1D 平滑噪声 [-1,1]
export function noise1(seed, x) { const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10); const a = rnd(seed, i) * 2 - 1, b = rnd(seed, i + 1) * 2 - 1; return a + (b - a) * u; }
// 3D 梯度噪声
const P = new Uint8Array(512); { const r = rng(1337), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0;[p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); };
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), X = xi & 255, Y = yi & 255, Z = zi & 255; x -= xi; y -= yi; z -= zi;
  const u = fade(x), v = fade(y), w = fade(z), A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
  const L = lerp;
  return L(L(L(grad(P[AA], x, y, z), grad(P[BA], x - 1, y, z), u), L(grad(P[AB], x, y - 1, z), grad(P[BB], x - 1, y - 1, z), u), v),
    L(L(grad(P[AA + 1], x, y, z - 1), grad(P[BA + 1], x - 1, y, z - 1), u), L(grad(P[AB + 1], x, y - 1, z - 1), grad(P[BB + 1], x - 1, y - 1, z - 1), u), v), w);
}
export const hex2rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
export const rgb2hex = c => '#' + c.slice(0, 3).map(v => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('');
export const toLin = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
let _u = 1; export const uniq = () => _u++;
export class LRU { constructor(n) { this.n = n; this.m = new Map(); } get(k) { const v = this.m.get(k); if (v !== undefined) { this.m.delete(k); this.m.set(k, v); } return v; } set(k, v) { this.m.set(k, v); if (this.m.size > this.n) this.m.delete(this.m.keys().next().value); return v; } clear() { this.m.clear(); } }
