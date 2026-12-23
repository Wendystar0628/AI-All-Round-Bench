// 港口建模：岸桥、货轮、跨运车、高杆灯、码头附属件、集装箱、城市。坐标直接是世界坐标（码头前沿 z=-60，面 y=4）
import { T, Ry, Rx, Rz, rng, sub, len, frameY, norm, cross, mix } from '../geo/math.js';
import { box, rod, tube, lathe, latheAB, torus, hexa } from '../geo/solids.js';
import { QUAY_Y, QUAY_Z, SHIP } from './world.js';

export const H = { PALE: 0, RED: 1, GALV: 2, DARK: 3, CONC: 4, RUB: 5, YEL: 6, HULL: 7, HULLRED: 8, SHIPW: 9, DECK: 10, GLASS: 11, WIN: 12, LAMP: 13, SODIUM: 14, BEACON: 15, BLUE: 16, CABLE: 17, GREEN: 18, CABWIN: 19, AMBER: 20 };
const Y = QUAY_Y;
/** 不倒角的盒子（远处或大批量件） */
export function qb(K, c, s, mat, o = {}) {
  const S = K[o.to || 'main'], M = o.M ? (K.push(o.M), K.M) : K.M, t = o.tint ?? 128, x = s[0] / 2, y = s[1] / 2, z = s[2] / 2, ex = o.ex ?? 0;
  const F = [[[1, 0, 0], [0, 1, 0], [0, 0, 1], x, y, z], [[-1, 0, 0], [0, 1, 0], [0, 0, -1], x, y, z], [[0, 1, 0], [0, 0, 1], [1, 0, 0], y, z, x], [[0, -1, 0], [0, 0, 1], [-1, 0, 0], y, z, x], [[0, 0, 1], [0, 1, 0], [-1, 0, 0], z, y, x], [[0, 0, -1], [0, 1, 0], [1, 0, 0], z, y, x]];
  F.forEach(([n, u, v, a, b, d], i) => { if (o.skip && o.skip.includes(i)) return; const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, r]) => S.v(M, [c[0] + n[0] * a + u[0] * b * p + v[0] * d * r, c[1] + n[1] * a + u[1] * b * p + v[1] * d * r, c[2] + n[2] * a + u[2] * b * p + v[2] * d * r], n, mat, t, 0, Array.isArray(ex) ? ex[i] : ex)); S.quad(q[0], q[1], q[2], q[3]); });
  if (o.M) K.pop();
}
/** 两点间的矩形截面杆 */
function strut(K, a, b, w, h, mat, o = {}) { const d = sub(b, a), L = len(d); K.push(frameY(a, d, o.xh)); (o.bev === 0 ? qb(K, [0, L / 2, 0], [w, L, h], mat, o) : box(K, [0, L / 2, 0], [w, L, h], o.bev ?? 0.05, mat, o)); K.pop(); }
const rail = (K, a, b, mat = H.YEL) => { const d = sub(b, a), L = len(d), n = Math.max(1, Math.round(L / 2.4)); for (const h of [0.55, 1.1]) strut(K, [a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.05, 0.05, mat, { bev: 0 }); for (let i = 0; i <= n; i++) { const t = i / n, p = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t]; qb(K, [p[0], p[1] + 0.55, p[2]], [0.05, 1.1, 0.05], mat); } };
const lampBox = (K, p, dir, list, o = {}) => { K.push(frameY(p, dir)); qb(K, [0, -0.12, 0], [0.9, 0.3, 0.62], H.DARK); qb(K, [0, 0.05, 0], [0.8, 0.06, 0.52], o.mat ?? H.LAMP); K.pop(); list.push({ p, d: dir, c: o.c ?? [1, .95, .86], s: o.s ?? 1 }); };

/** 岸桥。原点：前沿正下方地面；+z 朝海 */
export function crane(K, x, lamps, beacons, o = {}) {
  const P = o.paint ?? H.PALE, G = H.GALV; K.push(T(x, Y, QUAY_Z)); const w = 11, zf = -4, zb = -34, top = 45;
  const L0 = [], B0 = [], at = p => [p[0] + x, p[1] + Y, p[2] + QUAY_Z];
  for (const z of [zf, zb]) {
    box(K, [0, 2.6, z], [27, 1.7, 1.7], 0.1, P); for (const s of [-1, 1]) { for (let k = 0; k < 4; k++) { const wx = s * (8.4 + k * 1.75); latheAB(K, [wx, 0.62, z - 0.32], [wx, 0.62, z + 0.32], [[0, 0], [0.6, 0], [0.6, 0.64], [0, 0.64]], { mat: H.DARK, seg: 14 }); } box(K, [s * 11, 1.4, z], [6.6, 0.75, 1.1], 0.06, H.DARK); box(K, [s * 14.1, 1.9, z], [0.5, 1.5, 1.5], 0.08, H.YEL); }
    for (const s of [-1, 1]) box(K, [s * w, top / 2 + 2.9, z], [1.75, top - 1, 2.0], 0.1, P);
    box(K, [0, 17.4, z], [23.6, 2.4, 1.8], 0.1, P); box(K, [0, top + 1.6, z], [24, 2.2, 2.0], 0.1, P);
  }
  for (const s of [-1, 1]) { box(K, [s * w, 17.4, -19], [1.4, 1.9, 29], 0.1, P); box(K, [s * w, top + 1.6, -19], [1.4, 1.9, 29], 0.1, P); strut(K, [s * w, 18.4, zf - 1], [s * w, top, zb + 1], 0.95, 0.95, P); rail(K, [s * (w + 0.9), 18.4, zf], [s * (w + 0.9), 18.4, zb]); qb(K, [s * (w + 1.1), 18.35, -19], [1.0, 0.08, 29], G); }
  // 主梁：双箱梁 + 横联 + 走道
  const gy = top + 4.2, z0 = -58, z1 = 50; for (const s of [-1, 1]) { box(K, [s * 3.5, gy, (z0 + z1) / 2], [1.35, 2.5, z1 - z0], 0.12, P); qb(K, [s * 5.0, gy + 0.7, (z0 + z1) / 2], [1.1, 0.08, z1 - z0], G); rail(K, [s * 5.5, gy + 0.72, z0], [s * 5.5, gy + 0.72, z1]); for (let z = z0 + 2; z < z1; z += 1.5) qb(K, [s * 4.2, gy - 0.15, z], [0.08, 1.9, 0.09], P); qb(K, [s * 2.75, gy - 1.0, (z0 + z1) / 2], [0.25, 0.2, z1 - z0], G); }
  for (let z = z0; z <= z1 + 0.1; z += 9) box(K, [0, gy + (z > 40 ? 0 : 0.6), z], [6.2, 0.8, 0.8], 0.05, P); for (let z = z0 + 4.5; z < z1; z += 9) { strut(K, [-2.9, gy + 0.9, z - 4.2], [2.9, gy + 0.9, z + 4.2], 0.22, 0.22, P, { bev: 0 }); }
  // A 形塔架与拉杆
  const ap = [0, 76, -7]; for (const s of [-1, 1]) { strut(K, [s * 6.5, top + 2.6, zf], [s * 2.6, 76, -7], 1.05, 1.15, P); strut(K, [s * 2.6, 75.5, -7.4], [s * 6.5, top + 2.6, zb], 0.8, 0.8, P); for (const z of [21, 46]) for (const q of [-0.22, 0.22]) rod(K, [s * 2.6 + q, 75.8, -6.4], [s * 3.5 + q, gy + 1.2, z], 0.11, H.DARK, { seg: 6 }); rod(K, [s * 2.6, 75.8, -7.4], [s * 3.5, gy + 1.2, -52], 0.12, H.DARK, { seg: 6 }); box(K, [s * 3.5, gy + 1.6, 21], [0.7, 0.9, 1.1], 0.05, P); }
  box(K, [0, 76, -7], [7, 1.4, 1.5], 0.1, P); box(K, [0, 63, -5.6], [8.0, 0.8, 0.8], 0.06, P); qb(K, [0, 77, -7], [6.6, 0.08, 2.4], G); rail(K, [-3.2, 77, -5.9], [3.2, 77, -5.9]); rod(K, [0, 76.6, -7], [0, 81, -7], 0.09, G, { seg: 6 });
  // 机房、梯道
  box(K, [0, gy + 4.4, -45], [8.6, 5.2, 15], 0.12, H.SHIPW); for (let i = 0; i < 6; i++) qb(K, [4.36, gy + 4.6, -50.5 + i * 2.1], [0.08, 1.6, 1.2], i % 2 ? H.GALV : H.DARK); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) qb(K, [-3 + i * 1.5, gy + 5.2, -45 + s * 7.55], [0.9, 0.8, 0.06], i === 2 ? H.WIN : H.GLASS); box(K, [1.5, gy + 7.5, -47], [2.4, 1.1, 3.2], 0.08, H.GALV);
  const sd = o.side ? 1 : -1; for (let k = 0; k < 7; k++) { const y = 3 + k * 6.2, s = k % 2 ? 1 : -1; qb(K, [sd * (w + 2.0), y + 6.2, zb + 1 - s * 2.4], [1.8, 0.1, 1.6], G); strut(K, [sd * (w + 2.0), y, zb + 1 + s * 2.4], [sd * (w + 2.0), y + 6.2, zb + 1 - s * 2.4], 1.0, 0.16, G, { bev: 0 }); rail(K, [sd * (w + 2.85), y, zb + 1 + s * 2.4], [sd * (w + 2.85), y + 6.2, zb + 1 - s * 2.4]); }
  box(K, [-sd * (w + 2.0), 24, zb + 0.5], [2.0, 43, 2.0], 0.06, H.GALV); box(K, [-sd * (w + 2.0), 12 + (o.lift ?? 8), zb + 1.7], [1.7, 2.6, 0.5], 0.05, H.WIN);
  // 小车、司机室、吊具
  const tz = o.trolley ?? 16; box(K, [0, gy - 1.2, tz], [6.4, 0.9, 6.0], 0.08, G); box(K, [0, gy - 0.4, tz], [4.4, 0.9, 3.6], 0.08, H.DARK); box(K, [-2.6, gy - 3.6, tz + 4.6], [2.4, 2.7, 3.4], 0.1, H.SHIPW); qb(K, [-2.6, gy - 3.7, tz + 6.32], [2.1, 1.7, 0.06], H.CABWIN); qb(K, [-2.6, gy - 4.98, tz + 5.2], [1.9, 0.06, 2.0], H.CABWIN); for (const s of [-1, 1]) qb(K, [-2.6 + s * 1.22, gy - 3.6, tz + 4.9], [0.06, 1.4, 2.0], H.CABWIN);
  // 灯：主梁下成对泛光灯，门框上斜照灯
  for (const z of [-24, -6, 9, 24, 39, 48]) for (const s of [-1, 1]) lampBox(K, [s * 4.6, gy - 1.5, z], norm([s * 0.12, -1, 0.1]), L0, { s: z > 0 ? 1 : .8 });
  for (const s of [-1, 1]) { lampBox(K, [s * 9, 18.2, zf + 1.1], norm([0, -0.8, 0.6]), L0, { s: .8, c: [1, .84, .6] }); lampBox(K, [s * 9, 18.2, zb - 1.1], norm([0, -0.8, -0.6]), L0, { s: .8, c: [1, .84, .6] }); lampBox(K, [s * 7, top + 2.9, zf + 1.2], norm([s * .3, -0.6, 0.75]), L0, { s: 1.15 }); }
  for (const p of [[-2.8, 77.6, -7], [2.8, 77.6, -7], [0, 81.2, -7], [-3.5, gy + 1.8, z1 - .4], [3.5, gy + 1.8, z1 - .4], [0, gy + 7.6, -52]]) { latheAB(K, [p[0], p[1] - 0.3, p[2]], [p[0], p[1] + 0.3, p[2]], [[0, 0], [0.2, 0], [0.2, 0.12], [0.17, 0.5, H.BEACON], [0, 0.62, H.BEACON]], { mat: H.DARK, seg: 10 }); B0.push(p); }
  for (let i = 0; i < 26; i++) { const t = i / 25; qb(K, [0.9 * (i % 2 ? 1 : -1), gy - 1.75, z0 + (z1 - z0) * t], [0.1, 0.35, 0.1], H.DARK); }
  if (o.spreader) for (const s of [-1, 1]) for (const q of [-1, 1]) rod(K, [s * 2.0, gy - 1.6, tz + q * 0.9], [s * 2.0, o.spreader + 1.5, tz + q * 0.9], 0.055, H.CABLE, { seg: 5 });
  K.pop(); L0.forEach(l => lamps.push({ ...l, p: at(l.p) })); B0.forEach(p => beacons.push(at(p)));
}
/** 吊具（局部原点在箱顶中心，长边沿 x） */
export function spreader(K) { box(K, [0, 1.35, 0], [5.0, 0.9, 1.9], 0.08, H.YEL); box(K, [0, 0.5, 0], [12.2, 0.55, 1.0], 0.06, H.YEL); for (const s of [-1, 1]) { box(K, [s * 5.95, 0.28, 0], [0.5, 0.5, 2.44], 0.06, H.YEL); for (const q of [-1, 1]) box(K, [s * 5.95, -0.1, q * 1.15], [0.35, 0.5, 0.3], 0.04, H.DARK); for (const q of [-1, 1]) latheAB(K, [s * 2.0, 1.9, q * 0.9 - 0.12], [s * 2.0, 1.9, q * 0.9 + 0.12], [[0, 0], [0.38, 0], [0.38, 0.24], [0, 0.24]], { mat: H.DARK, seg: 14 }); } qb(K, [1.6, 1.9, 0], [0.4, 0.3, 0.4], H.AMBER); }

/** 高杆灯 */
export function mast(K, x, z, sodium, lamps, h = 36) {
  K.push(T(x, Y, z)); lathe(K, [[0.62, 0], [0.62, 0.5], [0.42, 0.7], [0.18, h], [0, h]], { mat: H.GALV, seg: 10 }); box(K, [0, 0.45, 0], [1.7, 0.9, 1.7], 0.08, H.YEL); torus(K, [0, h - 0.6, 0], [0, 1, 0], 1.5, 0.09, H.GALV, { seg: 20 }); for (let i = 0; i < 4; i++) { K.push(Ry(i * 45)); qb(K, [0, h - 0.6, 0], [3.0, 0.1, 0.1], H.GALV); K.pop(); }
  for (let i = 0; i < 8; i++) { K.push(Ry(i * 45 + 10), T(0, h - 0.75, 1.65), Rx(28)); qb(K, [0, 0, 0], [0.7, 0.24, 0.55], H.DARK); qb(K, [0, -0.14, 0.03], [0.6, 0.05, 0.45], sodium ? H.SODIUM : H.LAMP); K.pop(); }
  K.pop(); lamps.push({ p: [x, Y + h - 1.1, z], d: [0, -1, 0], c: sodium ? [1, .50, .15] : [1, .93, .84], s: 2.1, mast: 1, na: sodium });
}

/** 跨运车（局部：x 为行进方向） */
export function straddle(K, lamps, at, M) {
  const P = H.YEL, L = [-3.9, 0, 3.9]; for (const s of [-1, 1]) { box(K, [0, 1.75, s * 2.35], [10.2, 0.85, 0.75], 0.08, P); for (const x of [-4, -1.4, 1.4, 4]) { latheAB(K, [x, 0.8, s * 2.35 - 0.3], [x, 0.8, s * 2.35 + 0.3], [[0, 0], [0.3, 0], [0.42, 0.08], [0.8, 0.02], [0.8, 0.58], [0.42, 0.52], [0, 0.6]], { mat: H.RUB, seg: 18 }); box(K, [x, 1.4, s * 2.35], [0.7, 0.8, 0.9], 0.05, H.DARK); } for (const x of L) box(K, [x, 6.9, s * 2.35], [0.62, 9.6, 0.62], 0.06, P); box(K, [0, 11.9, s * 2.35], [10.6, 0.9, 0.8], 0.08, P); strut(K, [-3.6, 2.4, s * 2.35], [-0.3, 6.2, s * 2.35], 0.3, 0.3, P); }
  for (const x of L) box(K, [x, 11.9, 0], [0.7, 0.8, 4.4], 0.06, P); box(K, [-3.4, 13.0, 0.9], [3.0, 1.5, 2.6], 0.08, H.GALV); box(K, [0.4, 12.9, -1], [2.2, 1.2, 1.8], 0.08, H.DARK); box(K, [4.9, 9.7, 1.4], [2.0, 2.3, 1.7], 0.1, H.SHIPW); qb(K, [5.93, 9.8, 1.4], [0.05, 1.5, 1.4], H.CABWIN); for (const s of [-1, 1]) qb(K, [5.0, 9.8, 1.4 + s * 0.87], [1.4, 1.3, 0.05], H.CABWIN); rail(K, [-5, 12.4, -2.7], [5, 12.4, -2.7]); rail(K, [-5, 12.4, 2.7], [5, 12.4, 2.7]);
  for (const [x, z] of [[5.35, -2.35], [5.35, 2.35], [-5.35, -2.35], [-5.35, 2.35]]) { qb(K, [x, 11.2, z], [0.12, 0.3, 0.6], H.LAMP); qb(K, [x * 0.98, 2.1, z], [0.1, 0.25, 0.4], x > 0 ? H.LAMP : H.BEACON, { ex: 255 }); }
  latheAB(K, [0, 12.35, 0], [0, 12.9, 0], [[0, 0], [0.2, 0], [0.18, 0.4, H.AMBER], [0, 0.5, H.AMBER]], { mat: H.DARK, seg: 10 });
}

/** 码头附属：护舷、系缆桩、护轮坎、缆绳 */
export function quayParts(K, x0, x1) {
  for (let x = x0; x <= x1; x += 13) { // 橡胶护舷 + 防冲板
    if (x > SHIP.x0 - 4 || true) { for (const s of [-1, 1]) latheAB(K, [x + s * 1.1, 0.6, QUAY_Z], [x + s * 1.1, 0.6, QUAY_Z + 1.25], [[0, 0], [0.95, 0], [0.95, 0.15], [0.62, 0.35], [0.55, 1.0], [0.75, 1.25], [0, 1.25]], { mat: H.RUB, seg: 18 }); box(K, [x, 0.6, QUAY_Z + 1.42], [4.2, 3.7, 0.34], 0.06, H.DARK); for (const s of [-1, 1]) { box(K, [x + s * 1.02, 0.6, QUAY_Z + 1.63], [1.8, 3.3, 0.12], 0.03, H.RUB); rod(K, [x + s * 1.6, 2.3, QUAY_Z + 1.4], [x + s * 1.9, 3.5, QUAY_Z + 0.02], 0.05, H.DARK, { seg: 5 }); } }
    K.push(T(x + 6.5, Y, QUAY_Z - 1.15)); lathe(K, [[0.62, 0], [0.62, 0.1], [0.42, 0.14], [0.34, 0.3], [0.33, 0.62], [0.46, 0.78], [0.5, 0.92], [0.42, 1.02], [0, 1.06]], { mat: H.YEL, seg: 20 }); box(K, [0, 0.05, 0], [1.5, 0.12, 1.3], 0.03, H.DARK); K.pop();
  }
  for (let x = x0 - 8; x < x1 + 8; x += 6) box(K, [x + 3, Y + 0.16, QUAY_Z - 0.28], [5.4, 0.34, 0.42], 0.06, H.YEL, { tint: (Math.round(x / 6) & 1) ? 60 : 160 });
  for (let x = x0; x < x1; x += 39) { for (const s of [-1, 1]) rod(K, [x + s * 0.25, 3.9, QUAY_Z + 0.12], [x + s * 0.25, -1.5, QUAY_Z + 0.12], 0.05, H.YEL, { seg: 6 }); for (let k = 0; k < 11; k++) qb(K, [x, 3.6 - k * 0.42, QUAY_Z + 0.13], [0.5, 0.05, 0.05], H.YEL); }
}

/** 一只 40 英尺集装箱（局部：x 长，y 高，z 宽，原点在底面中心）。extra：1 侧面波纹 2 顶面 3 门 4 端墙波纹 0 框架 */
export function container(K, lod = 0) {
  const L = 12.19, h = 2.59, W = 2.44; if (lod) { qb(K, [0, h / 2, 0], [L, h, W], 0, { ex: [3, 4, 2, 0, 1, 1] }); return; }
  qb(K, [0, h / 2, 0], [L - 0.12, h - 0.2, W - 0.09], 0, { ex: [3, 4, 2, 0, 1, 1] });
  for (const a of [-1, 1]) for (const b of [-1, 1]) { qb(K, [a * (L / 2 - 0.085), h / 2, b * (W / 2 - 0.085)], [0.17, h, 0.17], 0, { ex: 5 }); for (const y of [0.06, h - 0.06]) qb(K, [a * (L / 2 - 0.08), y, b * (W / 2 - 0.08)], [0.2, 0.13, 0.19], 1, { ex: 6 }); }
  for (const b of [-1, 1]) { qb(K, [0, h - 0.05, b * (W / 2 - 0.05)], [L - 0.3, 0.1, 0.1], 0, { ex: 5 }); qb(K, [0, 0.09, b * (W / 2 - 0.05)], [L - 0.3, 0.18, 0.1], 0, { ex: 5 }); }
  for (const a of [-1, 1]) for (const y of [0.09, h - 0.07]) qb(K, [a * (L / 2 - 0.05), y, 0], [0.1, 0.14, W - 0.3], 0, { ex: 5 });
  for (const z of [-0.92, -0.32, 0.32, 0.92]) { rod(K, [L / 2 + 0.02, 0.12, z], [L / 2 + 0.02, h - 0.12, z], 0.022, 1, { seg: 5 }); qb(K, [L / 2 + 0.05, 1.12, z + (z < 0 ? 0.14 : -0.14)], [0.03, 0.05, 0.34], 1, { ex: 6 }); for (const y of [0.35, 1.3, 2.25]) qb(K, [L / 2 + 0.01, y, z], [0.05, 0.08, 0.1], 1, { ex: 6 }); } qb(K, [L / 2 - 0.045, h / 2, 0], [0.05, h - 0.3, 0.03], 1, { ex: 6 });
}

/** 货轮船体与上层建筑（局部：x 从船首 0 到船尾 len，y 水线 0，z 中线 0） */
export function shipHull(K) {
  const L = SHIP.len, B = SHIP.beam / 2, S = K.main, NX = 90, NY = 16, dk = u => 15 + 4.2 * Math.pow(Math.max(0, 1 - u / 0.13), 1.6);
  const surf = (u, v, s) => { const y = -3 + (dk(u) + 3) * v, e = Math.min(1, u / 0.21), k = mix(3.6, 1.75, v), f = 1 - Math.pow(1 - e, k), a = Math.max(0, (u - 0.9) / 0.1), g = 1 - (mix(0.55, 0.10, v)) * a * a; const x = u * L - 9 * v * v * Math.pow(1 - Math.min(1, u / 0.12), 1.5) + 3; return [x, y, s * B * Math.max(0.004, f) * g]; };
  for (const s of [-1, 1]) { const R = []; for (let i = 0; i <= NX; i++) { const u = Math.pow(i / NX, i / NX < .3 ? 1.35 : 1.0) * 1.0, r = []; for (let j = 0; j <= NY; j++) { const v = j / NY, e = 0.003, p = surf(u, v, s), a = sub(surf(Math.min(1, u + e), v, s), surf(Math.max(0, u - e), v, s)), b = sub(surf(u, Math.min(1, v + e), s), surf(u, Math.max(0, v - e), s)); let n = norm(cross(a, b)); if (n[2] * s < 0) n = [-n[0], -n[1], -n[2]]; r.push(S.v(K.M, p, n, H.HULL, 128, 0, 1)); } R.push(r); } for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) S.quad(R[i][j], R[i + 1][j], R[i + 1][j + 1], R[i][j + 1]); }
  // 尾板与甲板
  { const a = [], b = []; for (let j = 0; j <= NY; j++) { a.push(surf(1, j / NY, 1)); b.push(surf(1, j / NY, -1)); } for (let j = 0; j < NY; j++) { const q = [a[j], a[j + 1], b[j + 1], b[j]].map(p => S.v(K.M, p, [1, 0, 0], H.HULL, 128, 0, 2)); S.quad(...q); } }
  for (let i = 0; i < NX; i++) { const u0 = Math.pow(i / NX, i / NX < .3 ? 1.35 : 1), u1 = Math.pow((i + 1) / NX, (i + 1) / NX < .3 ? 1.35 : 1); const q = [surf(u0, 1, 1), surf(u1, 1, 1), surf(u1, 1, -1), surf(u0, 1, -1)].map(p => S.v(K.M, [p[0], p[1] - 0.9, p[2]], [0, 1, 0], H.DECK, 128, 0, 0)); S.quad(...q); for (const s of [-1, 1]) { const w = [surf(u0, 1, s), surf(u1, 1, s)]; const q2 = [[w[0][0], w[0][1] - 1, w[0][2]], [w[1][0], w[1][1] - 1, w[1][2]], w[1], w[0]].map(p => S.v(K.M, [p[0], p[1], p[2] - s * 0.12], [0, 0, -s], H.SHIPW, 110, 0, 0)); S.quad(...q2); } }
  // 舱口围、绑扎桥
  const D = 14.1; for (let b = 0; b < BAYS.length; b++) { const x = BAYS[b][0]; box(K, [x, D + 0.75, 0], [12.9, 1.5, 36], 0.08, H.DECK); }
  for (let b = 0; b <= BAYS.length; b++) { const x = (BAYS[b] ? BAYS[b][0] - 7.15 : BAYS[b - 1][0] + 7.15); for (let z = -18.5; z <= 18.6; z += 7.4) box(K, [x, D + 4.6, z], [0.45, 9.2, 0.35], 0.04, H.SHIPW); for (const y of [D + 4.4, D + 8.9]) { qb(K, [x, y, 0], [1.0, 0.18, 37.4], H.GALV); rail(K, [x - 0.45, y, -18.6], [x - 0.45, y, 18.6], H.SHIPW); } }
}
/** 甲板上的箱位：[x 中心, 每列层数上限] */
export const BAYS = [[33, 2], [47.4, 4], [61.8, 6], [76.2, 5], [90.6, 0], [105, 1], [119.4, 5], [133.8, 7], [148.2, 4], [162.6, 0], [177, 3], [191.4, 6], [239, 5], [253.4, 4], [267.8, 2]];
export function shipHouse(K, lamps, beacons) {
  const x = 215, D = 14.1, W = H.SHIPW, R = rng(77); box(K, [x, D + 15, 0], [13.5, 30, 33], 0.15, W); box(K, [x - 0.5, D + 31.6, 0], [12.5, 3.6, 41], 0.15, W); box(K, [x + 0.8, D + 34.4, 0], [10, 1.8, 24], 0.12, W); qb(K, [x - 6.82, D + 32.0, 0], [0.06, 1.5, 39.4], H.CABWIN); for (const s of [-1, 1]) qb(K, [x - 1, D + 32.0, s * 20.55], [9, 1.4, 0.06], H.CABWIN);
  for (let f = 0; f < 9; f++) { qb(K, [x, D + 3.2 + f * 3.1, 0], [13.9, 0.14, 33.6], H.GALV); for (const s of [-1, 1]) for (let i = 0; i < 14; i++) { const lit = R() < 0.42; qb(K, [x + s * 6.78, D + 4.9 + f * 3.1, -14.6 + i * 2.25], [0.05, 0.9, 0.8], lit ? H.WIN : H.GLASS, { tint: 90 + R() * 80 | 0 }); } for (const s of [-1, 1]) for (let i = 0; i < 5; i++) qb(K, [x - 4.4 + i * 2.2, D + 4.9 + f * 3.1, s * 16.53], [0.8, 0.9, 0.05], R() < 0.45 ? H.WIN : H.GLASS, { tint: 90 + R() * 80 | 0 }); rail(K, [x + 7.6, D + 3.3 + f * 3.1, -16], [x + 7.6, D + 3.3 + f * 3.1, 16], W); }
  box(K, [x + 13, D + 13, 0], [9, 26, 13], 0.2, H.BLUE); box(K, [x + 13, D + 27, 0], [7.6, 3, 11], 0.2, H.DARK); for (const s of [-1, 1]) for (const q of [-1, 1]) rod(K, [x + 13 + s * 1.8, D + 28, q * 2.4], [x + 13 + s * 1.8, D + 31.5, q * 2.4], 0.5, H.DARK, { seg: 12 });
  // 桅与雷达
  strut(K, [x - 1, D + 35, 0], [x - 1, D + 48, 0], 0.7, 0.7, W); for (const [y, w] of [[40, 6], [43.5, 4.5], [46.5, 3]]) box(K, [x - 1, D + y, 0], [0.4, 0.3, w], 0.03, W); box(K, [x - 2.2, D + 44.2, 0], [0.35, 0.35, 3.6], 0.05, W);
  strut(K, [11, 17.5, 0], [11, 31, 0], 0.55, 0.55, W); box(K, [11, 27, 0], [0.3, 0.3, 3], 0.03, W);
  lamps.push({ p: [11, 29.6, 0], d: [0, -1, 0], c: [1, .96, .9], s: .8 }, { p: [x - 1, D + 48.4, 0], d: [0, -1, 0], c: [1, .96, .9], s: .8 }); for (const s of [-1, 1]) { lamps.push({ p: [x - 6.9, D + 29.4, s * 12], d: norm([-0.7, -0.7, 0]), c: [1, .9, .74], s: 1.3 }); qb(K, [x - 6.95, D + 29.5, s * 12], [0.2, 0.35, 0.8], H.LAMP); lamps.push({ p: [x + 7, D + 28, s * 12], d: norm([0.7, -0.7, 0]), c: [1, .9, .74], s: 1 }); qb(K, [x + 6.95, D + 28.1, s * 12], [0.2, 0.35, 0.8], H.LAMP); }
  qb(K, [11, 29.6, 0], [0.4, 0.4, 0.4], H.LAMP); qb(K, [x - 1, D + 48.3, 0], [0.4, 0.4, 0.4], H.LAMP); beacons.push([x - 1, D + 49.2, 0]); qb(K, [x - 1, D + 49.1, 0], [0.35, 0.35, 0.35], H.BEACON); qb(K, [x - 2, D + 33.6, 20.4], [0.4, 0.4, 0.4], H.GREEN); qb(K, [x - 2, D + 33.6, -20.4], [0.4, 0.4, 0.4], H.BEACON, { ex: 255 });
  // 船首锚机、挡浪板
  for (const s of [-1, 1]) { latheAB(K, [22, 16.4, s * 4], [22, 16.4, s * 7], [[0, 0], [0.9, 0], [0.9, 0.2], [0.5, 0.25], [0.5, 2.7], [0.9, 2.75], [0.9, 3], [0, 3]], { mat: H.DARK, seg: 16 }); box(K, [22, 15.3, s * 5.5], [2.6, 1.4, 4], 0.08, H.DECK); } strut(K, [26.2, 14.4, -15], [26.2, 14.4, 15], 0.3, 4.0, H.SHIPW);
}

/** 城市天际线：每栋一个盒子，窗光在着色器里点 */
export function city(K) { const R = rng(4242); for (let i = 0; i < 300; i++) { const z = -1050 - R() * 900, x = (R() - 0.5) * 3300 * (1 + (-z - 1050) / 1900), d = Math.exp(-(((x + 260) / 520) ** 2)) + 0.55 * Math.exp(-(((x - 900) / 300) ** 2)), h = 26 + R() * 62 + d * R() * 235, w = 20 + R() * 30; qb(K, [x, h / 2, z], [w, h, 18 + R() * 22], 21, { tint: R() * 255 | 0, ex: R() * 255 | 0, skip: [3, 5] }); if (h > 120 && R() < 0.8) qb(K, [x, h + 9, z], [1.2, 18, 1.2], 21, { tint: 0, ex: 0 }); } }

/** 直升机（局部：机头 +z，长约 20 米） */
export function heliBody(K) {
  const N = 22, ring = (z, y, rx, ry, e = 1.0) => { const r = []; for (let i = 0; i < N; i++) { const t = i / N * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t); r.push([rx * Math.sign(s) * Math.abs(s) ** e, y + ry * Math.sign(c) * Math.abs(c) ** e, z]); } return r; };
  const L = (rs, mat, o = {}) => { const S = K.main, m = rs.length, id = rs.map((r, j) => r.map((p, i) => { const a = r[(i + 1) % N], b = r[(i + N - 1) % N], u = rs[Math.min(m - 1, j + 1)][i], d = rs[Math.max(0, j - 1)][i]; let n = norm(cross(sub(a, b), sub(u, d))); const cy = r.reduce((s, q) => s + q[1], 0) / N; if (n[0] * p[0] + n[1] * (p[1] - cy) < 0) n = [-n[0], -n[1], -n[2]]; return S.v(K.M, p, n, typeof mat === 'function' ? mat(p) : mat, 128, 0, 7); })); for (let j = 0; j < m - 1; j++) for (let i = 0; i < N; i++) S.quad(id[j][i], id[j][(i + 1) % N], id[j + 1][(i + 1) % N], id[j + 1][i]); };
  const D = H.DARK; L([ring(6.9, -0.55, 0.08, 0.06), ring(6.6, -0.5, 0.55, 0.42), ring(5.8, -0.3, 0.95, 0.85), ring(4.8, 0.02, 1.18, 1.25, .9), ring(3.4, 0.2, 1.32, 1.5, .85), ring(0.5, 0.25, 1.38, 1.55, .85), ring(-2.2, 0.28, 1.3, 1.5, .85), ring(-3.8, 0.55, 0.95, 1.1), ring(-5.2, 0.8, 0.55, 0.62), ring(-9, 1.15, 0.34, 0.38), ring(-12.2, 1.5, 0.24, 0.3), ring(-12.7, 1.55, 0.05, 0.08)], D);
  // 座舱玻璃、发动机舱、旋翼轴
  box(K, [0, 0.72, 4.9], [1.9, 0.75, 1.5], 0.25, H.GLASS, { R: Rx(28) }); for (const s of [-1, 1]) { box(K, [s * 1.3, 0.75, 2.6], [0.12, 0.8, 1.2], 0.04, H.GLASS); box(K, [s * 1.36, 0.1, -0.2], [0.08, 1.9, 2.1], 0.04, H.GALV); box(K, [s * 0.75, 2.0, -0.6], [0.95, 0.9, 4.2], 0.25, D); latheAB(K, [s * 0.78, 2.0, -2.6], [s * 1.0, 2.05, -3.3], [[0, 0], [0.34, 0], [0.4, 0.7], [0.3, 0.72], [0.26, 0.2]], { mat: H.GALV, seg: 14 }); box(K, [s * 1.95, -0.75, -0.3], [1.1, 0.75, 2.8], 0.2, D); latheAB(K, [s * 1.9, -1.55, 0.6], [s * 2.15, -1.55, 0.6], [[0, 0], [0.42, 0], [0.42, 0.25], [0, 0.25]], { mat: H.RUB, seg: 14 }); box(K, [s * 1.5, 1.5, -11.6], [2.6, 0.12, 0.9], 0.04, D); }
  latheAB(K, [0, -1.55, 5.2], [0.2, -1.55, 5.2], [[0, 0], [0.32, 0], [0.32, 0.2], [0, 0.2]], { mat: H.RUB, seg: 12 }); lathe(K, [[0.55, 1.9], [0.42, 2.5], [0.24, 2.7], [0.22, 3.3], [0.42, 3.4], [0.42, 3.62], [0, 3.7]], { mat: H.GALV, seg: 16 });
  hexa(K, [[-0.12, 1.5, -13.0], [0.12, 1.5, -13.0], [0.12, 1.5, -11.2], [-0.12, 1.5, -11.2], [-0.08, 4.4, -13.9], [0.08, 4.4, -13.9], [0.08, 4.4, -12.9], [-0.08, 4.4, -12.9]], 0.04, D);
  // 双探照灯：机腹前下方
  for (const s of [-1, 1]) { K.push(T(s * 1.5, -2.35, 2.9), Rx(-60)); lathe(K, [[0, -0.5], [0.36, -0.45], [0.5, 0.05], [0.56, 0.3], [0.5, 0.34], [0.46, 0.2, H.LAMP], [0, 0.18, H.LAMP]], { mat: H.GALV, seg: 18 }); K.pop(); rod(K, [s * 1.2, -1.2, 2.6], [s * 1.5, -2.2, 2.8], 0.09, H.GALV, { seg: 6 }); }
  qb(K, [0, -1.36, -1], [0.3, 0.12, 0.3], H.BEACON); qb(K, [0, 4.5, -13.4], [0.14, 0.2, 0.2], H.LAMP, { ex: 9 }); qb(K, [-1.5, 1.6, -11.3], [0.12, 0.16, 0.2], H.GREEN); qb(K, [1.5, 1.6, -11.3], [0.12, 0.16, 0.2], H.BEACON, { ex: 255 });
}
/** 旋翼：四片桨叶（渲染时用快速旋转 + 扇形模糊表现） */
export function heliRotor(K) { for (let i = 0; i < 4; i++) { K.push(Ry(i * 90)); box(K, [0.05, 3.62, 1.0], [0.24, 0.16, 1.6], 0.03, H.GALV); hexa(K, [[-0.28, 3.55, 1.6], [0.28, 3.61, 1.6], [0.28, 3.72, 8.2], [-0.28, 3.68, 8.2], [-0.24, 3.63, 1.6], [0.2, 3.66, 1.6], [0.2, 3.77, 8.2], [-0.24, 3.74, 8.2]], 0.02, H.DARK); K.pop(); } }
export { T, Ry };
