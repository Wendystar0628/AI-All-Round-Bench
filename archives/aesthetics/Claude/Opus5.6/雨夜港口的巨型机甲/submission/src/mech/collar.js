// 护领环、五边形盖甲、上胸斜板与罩件、后颈护板
import { crv, arc, field, T, Rx, Ry, Rz, mm, DEG, norm, add, mul, sub, mix, frameXY, cross } from '../geo/math.js';
import { MAT } from '../geo/mesh.js';
import { plate, front, back, top, cyl, flatXY, paint, stripe, decal, at, rivet } from '../geo/plate.js';
import { circle, rrect, path } from '../geo/poly.js';
import { box, solid, hexa, frustum, prism, lathe, latheAB, rod, torus, tube, hose, piston, beam, loft, sring } from '../geo/solids.js';
import { chip } from './torso.js';
import { TILE } from './decals.js';

const CZ = 0.35, CR = 4.35;                       // 护领中心 z、参数化半径
const cb = th => { const c = Math.cos(th), s = Math.sin(th); return [4.9 * s, c > 0 ? 64.95 - 1.9 * c : 64.9 - 1.3 * c, CZ + (c > 0 ? 5.55 : 4.3) * c]; };
const ct = th => { const c = Math.cos(th), s = Math.sin(th); return [3.72 * s, c > 0 ? 66.1 - 1.2 * c : 66.1 - 0.9 * c, CZ + (c > 0 ? 3.95 : 3.5) * c]; };
const VM = 2.25;                                   // 斜坡长（米）
/** 护领斜坡面：参数 (a = θ·CR, v = 自下缘起的坡长) */
const collarS = (() => { const f = (a, v) => { const th = a / CR, q = v / VM, A = cb(th), B = ct(th), bl = 0.13 * Math.sin(Math.PI * Math.min(1, Math.max(0, q))); return [mix(A[0], B[0], q) + bl * Math.sin(th), mix(A[1], B[1], q) + bl * 0.8, mix(A[2], B[2], q) + bl * Math.cos(th)]; }; f.dir = a => [Math.sin(a / CR), 0.6, Math.cos(a / CR)]; return f; })();
const deg = d => d * DEG * CR;

export function collar(K) {
  const rimAt = (d, k = 0) => { const p = ct(d * DEG); return [p[0], p[1] + k, p[2]]; };
  K.both(() => {
    // 主坡：每侧从正前到后方，分块
    const vs = [-158, -128, -96, -66, -40, -15].map(d => [[deg(d), -0.2], [deg(d), 1.8]]);
    const pl = plate(K, collarS, [[deg(-172), 0], [deg(0), 0], [deg(0), 1.62], [deg(-172), 1.62]], {
      t: 0.42, gd: 0.1, gw: 0.055, bo: 0.1, tol: 0.02, seams: [...vs, [[deg(-150), 0.74], [deg(-66), 0.74]]], rv: { r: 0.06, inset: 0.27, prob: 0.7 },
      cells: [{ ring: [[deg(-37), 0.42, 0.06], [deg(-17.5), 0.3, 0.06], [deg(-15.5), 0.66, 0.06], [deg(-24), 1.16, 0.1], [deg(-38.5), 1.16, 0.1]], dh: -0.14, mat: MAT.NAVY }],
    });
    // 斜置双排冷白点阵灯：嵌在斜坡凹槽里
    const c = at(collarS, deg(-27.5), 0.72, -0.05, pl.sg), ax = norm(sub(at(collarS, deg(-18), 0.52).p, at(collarS, deg(-37), 0.92).p));
    K.push(frameXY(c.p, ax, norm(cross(c.n, ax))));
    box(K, [0, 0, 0.02], [1.52, 0.56, 0.16], 0.04, MAT.GUN);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) box(K, [-0.6 + i * 0.24, r ? 0.125 : -0.125, 0.1], [0.185, 0.19, 0.08], 0.025, MAT.LAMP);
    K.lamp({ p: [0, 0, 0.35], dir: [0, 0, 1], type: 'bar', size: 0.8, color: 0xdfeaff }); K.pop();
    // 坡面小件
    for (const [d, v, w, h] of [[-52, 1.1, 0.34, 0.2], [-55, 0.62, 0.26, 0.26], [-80, 1.12, 0.4, 0.2], [-112, 0.42, 0.5, 0.24], [-84, 0.36, 0.22, 0.2], [-140, 1.15, 0.3, 0.2]]) chip(K, pl, deg(d), v, w, h, 0.05);
    K.collarPl = pl;
    decal(pl, deg(-73), 1.2, 0.62, 0.42, 0, TILE.fish, { mat: MAT.YELLOW }); decal(pl, deg(-105), 1.18, 0.7, 0.24, 0, TILE.ser1);
  });
  // 上唇：外侧陡坡带 + 磨亮的圆棱 + 内侧斜带
  const lip = (r0, y0, r1, y1, L) => { const f = (a, v) => { const th = a / CR, q = v / L, p = ct(th), c = Math.cos(th), sn = Math.sin(th), k = mix(r0, r1, q); return [p[0] + k * sn, p[1] + mix(y0, y1, q), p[2] + k * c]; }; return f; };
  const outS = lip(0.42, -0.66, 0.06, 0.1, 0.84), inS = lip(-0.1, 0.1, -0.46, -0.95, 1.1); outS.dir = a => [Math.sin(a / CR), 0.5, Math.cos(a / CR)]; inS.dir = a => [-Math.sin(a / CR), 0.35, -Math.cos(a / CR)];
  const cutsAt = [-160, -132, -104, -74, -46, -22, 22, 46, 74, 104, 132, 160].map(d => [[deg(d), -0.2], [deg(d), 1.4]]);
  K.both(() => {
    const po = plate(K, outS, [[deg(-179.8), 0], [deg(0), 0], [deg(0), 0.84], [deg(-179.8), 0.84]], { t: 0.3, bo: 0.05, gw: 0.05, tol: 0.02, seams: cutsAt.slice(0, 6), rv: { r: 0.045, inset: 0.16, prob: 0.7 } });
    for (const d of [-34, -60, -90, -118]) chip(K, po, deg(d), 0.42, 0.3, 0.2, 0.05);
    plate(K, inS, [[deg(-179.8), 0], [deg(0), 0], [deg(0), 1.05], [deg(-179.8), 1.05]], { t: 0.12, bo: 0.04, gw: 0.05, tol: 0.03, mat: MAT.DARK, seams: cutsAt.slice(0, 6) });
  });
  const ring = []; for (let i = 0; i <= 72; i++) { const p = rimAt(-180 + i * 5, 0.1); ring.push(p); } tube(K, ring, 0.12, { mat: MAT.ARMOR, seg: 10, raw: true, caps: false, tint: 150 });
  for (const d of [-146, -89, -58, -30, 30, 58, 89, 146]) { const th = d * DEG, p = ct(th); K.push(T(p[0] + 0.2 * Math.sin(th), p[1] - 0.2, p[2] + 0.2 * Math.cos(th)), Ry(d), Rx(-26)); box(K, [0, 0, 0.02], [0.2, 0.74, 0.16], 0.04, MAT.RIM); K.pop(); }
  // 内圈暗色颈环（下颌与护领之间）
  for (const [r, y, h, m] of [[3.42, -0.25, 0.42, MAT.GUN], [3.15, -0.5, 0.34, MAT.STEEL], [2.95, -0.75, 0.5, MAT.GUN]]) { const q = []; for (let i = 0; i <= 56; i++) { const t = i / 56 * 6.2831853; q.push([r * Math.sin(t), 65.75 + y - 0.75 * Math.cos(t), CZ + 0.05 + r * Math.cos(t)]); } tube(K, q, h / 2, { mat: m, seg: 8, raw: true, caps: false }); }
  for (let i = 0; i < 44; i++) { const t = (i + 0.5) / 44 * 6.2831853, r = 3.33; K.push(T(r * Math.sin(t), 65.72 - 0.75 * Math.cos(t), CZ + 0.05 + r * Math.cos(t)), Ry(t / DEG)); box(K, [0, 0, 0], [0.1, 0.34, 0.3], 0.02, MAT.GUN, { to: 'detail' }); K.pop(); }
  // 颈腔底，遮住内部
  loft(K, [sring(0, 63.2, 0.2, 3.7, 3.7), sring(0, 64.6, 0.35, 3.35, 3.3), sring(0, 65.6, 0.35, 2.6, 2.6)], { mat: MAT.INNER });
  chinShield(K);
}
function chinShield(K) {
  // 带中脊的五边形盖甲：左右两片折面在中线相接
  const f = (x, y) => 4.62 + (66 - y) * 0.72 - 0.05 * (66 - y) ** 2 - 0.3 * Math.abs(x) - 0.12 * x * x;
  K.both(() => {
    const F = front(f), pl = plate(K, F, [[-0.012, 65.92], [-0.42, 65.74, 0.1], [-1.14, 65.24, 0.16], [-1.28, 64.92, 0.2], [-1.04, 64.6, 0.2], [-0.6, 64.42, 0.2], [-0.012, 64.36]], {
      h: 0.16, t: 0.5, bo: 0.08, wear: 0.12, cells: [{ ring: [[-0.22, 65.56, 0.05], [-0.98, 65.12, 0.05], [-1.0, 64.9, 0.05], [-0.22, 64.8, 0.05]], dh: -0.09, mat: MAT.DARK }], rv: { r: 0.045, inset: 0.13, prob: 0.6 } });
    for (let i = 0; i < 6; i++) { const x = -0.3 - i * 0.115, y0 = 64.86 + i * 0.018, y1 = 65.46 - i * 0.062; const a = at(F, x, y0, 0.12, pl.sg).p, b = at(F, x - 0.05, y1, 0.12, pl.sg).p; rod(K, a, b, 0.036, MAT.RIM, { seg: 6 }); }
    // 盖甲下的竖条，压在护领中缝上
    const G = front((x, y) => 5.98 - (y - 63) * 0.62 - 0.1 * Math.abs(x)), q = plate(K, G, [[-0.03, 64.62], [-0.86, 64.66], [-0.76, 63.02, 0.05], [-0.03, 62.72, 0.02]], { h: 0.12, t: 0.5, bo: 0.06, seams: [[[-0.45, 64.7], [-0.4, 62.6]]], rv: { r: 0.045, inset: 0.12, prob: 0.8 } });
    box(K, [-1.34, 65.12, 4.42], [0.22, 0.3, 0.4], 0.05, MAT.RIM, { R: Ry(-34) });
  });
}

/** 上胸斜板（护领 → 肩）、顶面甲板、双圆孔凹槽、三枚罩件 */
export function upperChest(K) {
  const Fz = field([[-3.3, 63.75, 4.75], [-3.7, 62.6, 5.75], [-6.5, 63.55, 3.1], [-6.6, 61.95, 4.55], [-9, 62.7, 0.75], [-9.3, 61.35, 2.0], [-10.2, 61.25, 0.55], [-5, 62.9, 4.55]]);
  const deckF = field([[-3.3, 4.6, 63.55], [-4.7, 1.5, 64.25], [-4.7, -2.5, 64.75], [-6.4, 3.0, 63.6], [-6.4, 0, 64.2], [-6.4, -3.2, 64.5], [-8.9, 1.0, 62.85], [-8.9, -2, 63.1], [-9.4, -3.8, 62.7]]);
  K.both(() => {
    const F = front(Fz), low = [[-10.22, 61.2], [-9.2, 61.35], [-6.6, 61.93], [-3.78, 62.55]];
    const pl = plate(K, F, [[-3.42, 63.72], [-7.45, 63.62], [-7.62, 63.4, 0.05], ...arc(-8.28, 63.02, 0.56, 28, -118, 10), [-9.1, 62.0, 0.1], [-10.25, 61.42, 0.06], ...low], {
      h: 0.3, t: 0.75, gw: 0.05, bo: 0.1, under: true, rims: [{ line: low, w: 0.4, dh: 0.13, mat: MAT.ARMOR, seams: [[[-7.3, 61], [-7.3, 62.5]]] }], seams: [[[-4.95, 64], [-5.35, 62]], [[-7.75, 63.5], [-8.1, 62.35], [-8.3, 61.6]]], rv: { r: 0.055, inset: 0.24, prob: 0.6 } });
    K.slant = pl;
    if (K.side < 0) decal(pl, -6.35, 62.88, 1.15, 1.15, 12, TILE.emblemRed, { mat: MAT.RED }); else { for (let i = 0; i < 4; i++) decal(pl, -5.75 - i * 0.42, 63.02 + i * -0.06, 0.32, 0.32, 0, TILE.star, { mat: MAT.INNER }); decal(pl, -5.9, 62.55, 1.5, 0.4, 8, TILE.ser2); }
    chip(K, pl, -4.3, 63.2, 0.3, 0.2, 0.045, 10); chip(K, pl, -8.75, 62.05, 0.28, 0.2, 0.045, 25);
    // 斜板底缘的磨亮棱
    beam(K, low.map(p => at(F, p[0], p[1] - 0.02, 0.42, pl.sg).p), [0, 0.35, 1], 0.12, 0.14, { mat: MAT.RIM, b: 0.03, cuts: [0.45] });
    // 顶面甲板
    const Dk = top(deckF), dp = plate(K, Dk, [[-3.3, 4.7], [-7.35, 2.95, 0.1], [-7.7, 2.2, 0.1], [-8.5, 1.5, 0.3], [-9.2, 0.4, 0.2], [-9.5, -3.6, 0.3], [-4, -4.2], [-3.2, 0]], {
      t: 0.5, bo: 0.08, seams: [[[-3, 3.05], [-7.6, 1.45], [-9.4, 0.7]], [[-5.15, 5], [-5.35, 2.15]], [[-7.3, 1.5], [-7.5, -4]]], rv: { r: 0.055, inset: 0.25, prob: 0.6 },
      cells: [{ ring: rrect(-6.2, -0.3, 1.0, 2.5, 0.5, 4), dh: -0.16, mat: MAT.STEEL, edge: 60, gw: 0.09 }] });
    stripe(dp, [[-3.6, -2.35], [-9.4, -2.5]], 0.14, MAT.WHITE); stripe(dp, [[-3.6, -2.55], [-9.4, -2.7]], 0.1, MAT.RED);
    decal(dp, -4.75, 0.35, 0.42, 0.38, 0, TILE.warn, { mat: MAT.YELLOW }); decal(dp, -7.95, -0.9, 0.42, 0.38, 0, TILE.warn, { mat: MAT.YELLOW });
    for (const z of [-0.98, 0.32]) { const f = at(Dk, -6.2 + (z + 0.3) * -0.07, z, -0.16, dp.sg); latheAB(K, sub(f.p, mul(f.n, 0.42)), f.p, [[0, 0.06], [0.24, 0.02], [0.33, 0.14], [0.36, 0.44], [0.44, 0.5], [0.49, 0.44], [0.49, 0.3]], { mat: MAT.STEEL, seg: 30, b: 0.02 }); }
    { const f = at(Dk, -6.2, -0.33, -0.06, dp.sg); K.push(frameXY(f.p, [1, 0, 0], norm(cross(f.n, [1, 0, 0])))); box(K, [0, 0, 0], [0.62, 0.12, 0.16], 0.03, MAT.STEEL); K.pop(); }
    // 三枚银灰流线罩件：沿前斜面并列
    [[-6.42, 63.98, 3.0], [-5.55, 64.08, 3.52], [-4.62, 64.2, 4.02]].forEach(([x, y, z], i) => pod(K, [x, y, z], 1 - i * -0.05));
  });
}
function pod(K, p, s) {
  const ax = norm([-0.12, -0.46, 0.88]);
  K.push(frameXY(p, norm(cross(ax, [0, 1, 0])), ax)); // 局部 y = 罩件轴向（向前下）
  K.push([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s * 0.94, 0]);
  lathe(K, [[0, -0.62], [0.3, -0.52], [0.42, -0.24], [0.43, -0.02], [0.385, 0.0], [0.385, 0.03], [0.425, 0.05], [0.4, 0.26], [0.31, 0.5], [0.19, 0.66], [0.1, 0.7], [0.1, 0.76], [0, 0.78]], { mat: MAT.STEEL, seg: 28, b: 0.02, crease: 40 });
  // 锯齿形接缝
  const n = 28; for (let i = 0; i < n; i++) { const a = i / n * 6.2831853, b = (i + 1) / n * 6.2831853, h = k => 0.13 + 0.09 * Math.abs(((k * 6 / n) % 1) - 0.5) * 2, r = 0.424; rod(K, [r * Math.sin(a), h(i), r * Math.cos(a)], [r * Math.sin(b), h(i + 1), r * Math.cos(b)], 0.014, MAT.INNER, { seg: 4, to: 'detail' }); }
  box(K, [0, -0.1, -0.4], [0.78, 0.9, 0.34], 0.08, MAT.ARMOR); K.pop(); K.pop();
}

/** 后颈护板：前面内凹分块，背面中脊带红白纵条 */
export function neckGuard(K) {
  const zf = (x, y) => -3.15 - (y - 66.5) * 0.17 + 0.082 * x * x;
  const F = front(zf), B = back((x, y) => zf(x, y) - 0.62);
  const topL = crv([[-4.06, 70.02], [-2.3, 70.58], [0, 70.88], [2.3, 70.58], [4.06, 70.02]], 6);
  const sideR = [[3.78, 68.4], [3.42, 66.9], [3.3, 65.2]], ol = [...topL, ...sideR, ...sideR.slice().reverse().map(p => [-p[0], p[1]])];
  const arcs = [crv([[-4, 68.05], [-2.6, 68.75], [0, 69.12], [2.6, 68.75], [4, 68.05]], 5), crv([[-3.8, 66.9], [-1.8, 67.3], [0, 67.45], [1.8, 67.3], [3.8, 66.9]], 5)];
  const pf = plate(K, F, ol, { t: 0.3, bo: 0.06, seams: [...arcs, ...[-2.72, -1.28, 1.28, 2.72].map(x => [[x * 1.03, 71], [x * 0.93, 65]])], rims: [{ line: topL, w: 0.26, dh: 0.1, mat: MAT.ARMOR }], rv: { r: 0.06, inset: 0.26, prob: 0.8 } });
  const pb = plate(K, B, ol, { t: 0.34, bo: 0.07, seams: [...[-1.62, 1.62].map(x => [[x * 1.05, 71], [x * 0.98, 65]]), [[-4, 69.62], [-1.66, 70.05]], [[4, 69.62], [1.66, 70.05]], [[-3.8, 68.3], [-1.6, 68.9]], [[3.8, 68.3], [1.6, 68.9]]], rims: [{ line: topL, w: 0.2, dh: 0.06, mat: MAT.ARMOR }], rv: { r: 0.06, inset: 0.26, prob: 0.8 } });
  decal(pb, -2.9, 69.35, 0.95, 0.4, -9, TILE.h23); decal(pb, 2.9, 69.35, 0.95, 0.4, 9, TILE.h23);
  // 两侧厚边 + 分段
  for (const s of [-1, 1]) beam(K, [[4.1, 70.08], [3.85, 68.7], [3.48, 67.1], [3.34, 65.6], [3.3, 64.6]].map(([x, y]) => [x * s, y, zf(x, y) - 0.3]), [s, 0.1, 0], 0.86, 0.24, { n: 4, mat: MAT.RIM, b: 0.06, cuts: [0.3, 0.6] });
  beam(K, topL.map(([x, y]) => [x, y + 0.03, zf(x, y) - 0.3]), [0, 1, 0], 0.8, 0.2, { mat: MAT.ARMOR, b: 0.06, cuts: [0.18, 0.37, 0.63, 0.82] });
  // 背面中脊：下宽上拱的凸板，漆红白红纵条
  const Bs = back((x, y) => zf(x * 0.55, y) - 1.02 + 0.09 * x * x);
  const ridge = [[-1.95, 62.4], [1.95, 62.4], [2.02, 66.2], [1.72, 67.6], ...arc(0, 67.95, 1.36, 0, 180, 14), [-1.72, 67.6], [-2.02, 66.2]];
  const pr = plate(K, Bs, ridge, { t: 0.6, bo: 0.12, seams: [[[-2.1, 66.2], [2.1, 66.2]], [[-2.1, 64.3], [2.1, 64.3]], [[-1.05, 62], [-1.02, 69.5]], [[1.05, 62], [1.02, 69.5]]], rims: [{ line: [[-1.95, 62.4], [-2.02, 66.2], [-1.72, 67.6], ...arc(0, 67.95, 1.36, 180, 0, 14), [1.72, 67.6], [2.02, 66.2], [1.95, 62.4]], w: 0.24, dh: 0.09, mat: MAT.RIM }], rv: { r: 0.055, inset: 0.2, prob: 0.8 } });
  stripe(pr, [[0, 62.6], [0, 69.05]], 0.34, MAT.WHITE); for (const x of [-0.27, 0.27]) stripe(pr, [[x, 62.6], [x, 69.0]], 0.2, MAT.RED);
  // 上角导航灯：机体右绿左红
  for (const s of [-1, 1]) { const f = at(F, 3.62 * s, 69.78, 0.0, pf.sg); latheAB(K, f.p, add(f.p, mul(f.n, 0.2)), [[0.17, 0], [0.17, 0.1], [0.12, 0.13]], { mat: MAT.STEEL, seg: 16, b: 0.02 }); latheAB(K, add(f.p, mul(f.n, 0.08)), add(f.p, mul(f.n, 0.3)), [[0.115, 0], [0.1, 0.09], [0.05, 0.13], [0, 0.14]], { mat: s < 0 ? MAT.LAMPG : MAT.LAMPR, seg: 14, smoothAll: true }); K.lamp({ p: add(f.p, mul(f.n, 0.3)), dir: f.n, type: 'nav', size: 0.3, color: s < 0 ? 0x30ff70 : 0xff3020 }); }
}
