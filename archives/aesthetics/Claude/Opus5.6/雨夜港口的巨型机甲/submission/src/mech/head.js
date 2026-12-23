// 头盔、面罩、耳盘
import { crv, arc, T, Rx, Ry, Rz, mm, DEG, norm, add, mul, sub, mix, frameXY, cross, table, rng } from '../geo/math.js';
import { MAT } from '../geo/mesh.js';
import { plate, sheet, at, paint, stripe, decal, thicken } from '../geo/plate.js';
import { path, pInter, ccw, rrect } from '../geo/poly.js';
import { box, solid, hexa, prism, lathe, latheAB, rod, torus, tube, hubCap, beam, loft, sring } from '../geo/solids.js';
import { chip } from './torso.js';
import { TILE } from './decals.js';

const R0 = 2.35, HZ = 0.45;
/** 头部各层的椭圆筒面：参数 (u = θ·R0, y) */
const E = (rx, rz, push = () => 0) => { const X = typeof rx === 'function' ? rx : () => rx, Z = typeof rz === 'function' ? rz : () => rz; const f = (u, y) => { const t = u / R0, s = Math.sin(t), c = Math.cos(t), k = push(t / DEG, y); return [(X(y) + k) * s, y, HZ + (Z(y) + k) * c]; }; f.dir = u => [Math.sin(u / R0), 0, Math.cos(u / R0)]; return f; };
const U = d => d * DEG * R0;
const ux = (x, rx) => -Math.asin(Math.min(1, Math.abs(x) / rx)) * R0 * Math.sign(-x);
/** 穹顶：参数 (u = 方位·2, v = 仰角·2)，仰角 0 在 y=68 */
const DY = 67.95, dome = (k = 0) => { const f = (u, v) => { const a = u / 2, b = v / 2, c = Math.cos(b), z = Math.cos(a); return [(1.62 + k) * c * Math.sin(a), DY + (2.0 + k) * Math.sin(b), HZ - 0.12 + ((z > 0 ? 2.45 : 2.3) + k) * c * z]; }; f.dir = (u, v) => [Math.cos(v / 2) * Math.sin(u / 2), Math.sin(v / 2), Math.cos(v / 2) * Math.cos(u / 2)]; return f; };
const du = d => d * DEG * 2;

// 眉甲上下缘（按方位角）
const browT = table([0, 9, 18, 34, 60, 95, 118], [67.98, 68.16, 68.4, 68.52, 68.52, 68.44, 68.3]);
const browB = table([0, 5, 11, 18, 32, 60, 95, 118], [67.32, 67.4, 67.66, 67.86, 67.94, 67.92, 67.86, 67.8]);
// 面罩下缘：两侧低谷、中央拱起
const visB = table([0, 6, 14, 24, 31, 40, 52, 64], [66.88, 66.84, 66.62, 66.42, 66.5, 66.92, 67.16, 67.24]);

export function head(K) {
  const cr = table([64.9, 65.3, 66, 66.8, 67.6, 68.2], [1.25, 1.5, 1.86, 2.12, 2.2, 2.16]), crz = table([64.9, 65.3, 66, 66.8, 67.6, 68.2], [1.75, 2.05, 2.35, 2.5, 2.5, 2.45]);
  // 内胆
  loft(K, [65.0, 65.6, 66.4, 67.2, 67.9, 68.6, 69.2, 69.6].map(y => { const k = y > 67.95 ? Math.cos(Math.asin((y - 67.95) / 2.05)) : 1; return sring(0, y, HZ - 0.05, (y > 67.95 ? 1.6 * k : cr(y) - 0.32), (y > 67.95 ? 2.1 * k : crz(y) - 0.42), 1, 40); }), { mat: MAT.INNER });
  const brow = E(2.24, 2.62, d => 0.34 * Math.exp(-((d / 15) ** 2)) + 0.05), vis = E(2.02, 2.42), D = dome(0);
  K.both(() => {
    // --- 穹顶两侧主壳 ---
    const b0 = 0.16, ol = [[du(-9), 0.36], [du(-9), 2.5], [du(-60), 2.55], [du(-171), 2.5], [du(-171), b0 - 0.3], [du(-110), b0 - 0.1], [du(-60), 0.3], [du(-30), 0.34]];
    const pl = plate(K, D, ol, { t: 0.22, gd: 0.07, gw: 0.04, b: 0.03, bo: 0.05, tol: 0.012, maxLen: 0.8, wear: 0.12, rv: { r: 0.032, inset: 0.13, prob: 0.6 }, seams: [[[du(-42), 0], [du(-46), 1.25], [du(-9), 1.62]], [[du(-46), 1.25], [du(-118), 1.35], [du(-175), 1.3]], [[du(-96), 0], [du(-100), 3]]] });
    // 头顶两片蝶形小盖
    plate(K, dome(0.06), [[du(-11), 1.72, 0.04], [du(-11), 2.72], [du(-120), 2.6, 0.08], [du(-104), 1.98, 0.1], [du(-52), 1.82, 0.1]], { h: 0.04, t: 0.2, bo: 0.045, b: 0.03, maxLen: 0.7, wear: 0.09, tol: 0.012, seams: [[[du(-9), 2.2], [du(-110), 2.28]]] });
    // --- 眉甲：从两边压向正中 ---
    const bt = [], bb = []; for (let d = 0; d <= 112; d += d < 24 ? 3 : 8) { bt.push([U(-d), browT(d)]); bb.push([U(-d), browB(d)]); }
    const pb = plate(K, brow, [...bt, ...bb.slice().reverse()], { h: 0.05, t: 0.42, bo: 0.06, b: 0.03, gd: 0.07, gw: 0.04, wear: 0.1, maxLen: 0.7, tol: 0.01, under: true, underMat: MAT.GUN, seams: [[[U(-27), 69], [U(-29), 67]], [[U(-72), 69], [U(-70), 67]]], rims: [{ line: bt, w: 0.1, dh: 0.05, mat: MAT.ARMOR }], rv: { r: 0.03, inset: 0.12, prob: 0.5 } });
    chip(K, pb, U(-36), 68.12, 0.34, 0.16, 0.05); chip(K, pb, U(-60), 68.2, 0.22, 0.2, 0.05);
    { // 眉甲与穹顶之间的台面
      const DV = 0.3, sh = (u, q) => { const d = -u / R0 / DEG, a = dome(-0.05)(-d * DEG * 2, DV), b = brow(U(-d), browT(d) - 0.1); return [mix(a[0], b[0] * 0.95, q), mix(a[1], b[1], q), mix(a[2], HZ + (b[2] - HZ) * 0.95, q)]; }; sh.dir = [0, 1, 0];
      plate(K, sh, [[U(-1), 0], [U(-112), 0], [U(-112), 1], [U(-1), 1]], { t: 0.1, bo: 0.02, wear: 0, maxLen: 0.6, tol: 0.02, mat: MAT.ARMOR, seams: [[[U(-27), -1], [U(-27), 2]], [[U(-70), -1], [U(-70), 2]]], gw: 0.04, gd: 0.05 });
    }
    // 正中钝尖
    if (K.side < 0) { K.push(T(0, 67.62, HZ + 2.98)); solid(K, [[-0.2, 0.52, -0.3], [0.2, 0.52, -0.3], [0.2, 0.5, 0.06], [-0.2, 0.5, 0.06], [-0.26, 0, -0.25], [0.26, 0, -0.25], [0.24, 0, 0.13], [-0.24, 0, 0.13], [-0.19, -0.26, -0.25], [0.19, -0.26, -0.25], [0.17, -0.26, 0.05], [-0.17, -0.26, 0.05]], [[0, 1, 2, 3], [8, 9, 10, 11], [0, 1, 5, 4], [4, 5, 9, 8], [2, 3, 7, 6], [6, 7, 11, 10], [1, 2, 6, 5], [5, 6, 10, 9], [3, 0, 4, 7], [7, 4, 8, 11]], 0.04, MAT.ARMOR, { wear: 0.06 }); K.pop(); }
    // --- 太阳穴进气口 ---
    { // 罩壳从开口向后收进穹顶
      const sec = (z, cx, cy, w, h, e) => { const o = []; for (let i = 0; i < 24; i++) { const t = i / 24 * 6.2831853, c = Math.cos(t), q = Math.sin(t); o.push([cx + w * Math.sign(c) * Math.abs(c) ** e, cy + h * Math.sign(q) * Math.abs(q) ** e, z - (cx + w * c + 1.6) * 0.42]); } return o; };
      loft(K, [sec(1.32, -1.5, 68.78, 0.42, 0.3, 0.55), sec(1.2, -1.52, 68.79, 0.5, 0.36, 0.6), sec(0.5, -1.5, 68.86, 0.56, 0.42, 0.7), sec(-0.4, -1.32, 68.92, 0.52, 0.42, 0.8), sec(-1.3, -1.02, 68.9, 0.4, 0.34, 0.9)], { mat: MAT.ARMOR, caps: false, edge: 20 });
      beam(K, sec(1.33, -1.5, 68.78, 0.42, 0.3, 0.55).concat([sec(1.33, -1.5, 68.78, 0.42, 0.3, 0.55)[0]]), [0.3, 0, 1], 0.09, 0.1, { mat: MAT.RIM, b: 0.025 });
      K.push(T(-1.5, 68.78, 1.22), Ry(-23)); box(K, [0, 0, -0.1], [0.86, 0.6, 0.1], 0.02, MAT.INNER); for (let i = 0; i < 6; i++) box(K, [0, -0.21 + i * 0.084, 0], [0.8, 0.026, 0.14], 0.008, MAT.GUN, { R: Rx(28) }); K.pop();
    }
    for (const d of [-30]) { const f = at(D, du(d), 0.72, 0.02, pl.sg); K.push(frameXY(f.p, norm(cross([0, 1, 0], f.n)), norm(cross(f.n, cross([0, 1, 0], f.n))))); box(K, [0, 0, 0], [0.16, 0.26, 0.07], 0.02, MAT.ARMOR, { R: Rz(-12) }); for (let i = 0; i < 4; i++) box(K, [0, -0.085 + i * 0.055, 0.04], [0.11, 0.02, 0.03], 0.006, MAT.INNER, { R: Rz(-12), to: 'detail' }); K.pop(); }
    // --- 面罩：正窗（半幅）与侧窗 ---
    const vt = [], vb = []; for (let d = 0; d <= 60; d += 3) { vt.push([U(-d), browB(d) + 0.1 - (d > 44 ? (d - 44) * 0.012 : 0)]); vb.push([U(-d), visB(d)]); }
    const win = [...vt, ...vb.slice().reverse()], uv = (a, y) => [a * K.side * -1, y - 67];
    sheet(K, vis, 1, { outer: ccw(path(win)), holes: [] }, { h: 0, mat: MAT.VISOR, tol: 0.006, maxLen: 0.35, to: 'glass', uv });
    const sw = ccw(path([[U(-68), 67.3, 0.05], [U(-92), 67.42, 0.05], [U(-90), 67.8, 0.04], [U(-67), 67.82, 0.04]])); sheet(K, vis, 1, { outer: sw, holes: [] }, { h: 0.02, mat: MAT.VISOR, tol: 0.006, maxLen: 0.35, to: 'glass', uv });
    // 斜框与下框
    const P = (S, d, y, h) => at(S, U(d), y, h, 1).p, fr = E(2.02, 2.42);
    beam(K, [P(fr, -61, 67.95, 0.05), P(fr, -62.5, 67.6, 0.06), P(fr, -61.5, 67.16, 0.06)], (t, p) => [p[0], 0, p[2] - HZ], 0.14, 0.16, { mat: MAT.GUN, b: 0.035, n: 4 });
    const lowL = []; for (let d = 0; d <= 63; d += 3) lowL.push(P(fr, -d, visB(Math.min(d, 62)) - 0.03, 0.06)); beam(K, lowL, (t, p) => [p[0], 0, p[2] - HZ], 0.12, 0.22, { mat: MAT.GUN, b: 0.03 });
    const low2 = []; for (let d = 0; d <= 92; d += 4) low2.push(P(fr, -d, (d < 62 ? visB(d) : 67.24 + (d - 62) * 0.003) - 0.15, 0.09)); beam(K, low2, (t, p) => [p[0], 0, p[2] - HZ], 0.13, 0.24, { mat: MAT.ARMOR, b: 0.04, cuts: [0.42] });
    for (const d of [-40, -66]) { const q = at(fr, U(d), (d === -40 ? visB(40) : 67.22) - 0.06, 0.2, 1); K.push(frameXY(q.p, norm(cross([0, 1, 0], q.n)), [0, 1, 0])); box(K, [0, 0, 0], [0.13, 0.36, 0.12], 0.025, MAT.STEEL, { R: Rz(d === -40 ? -28 : 0) }); box(K, [0.0, 0.05, 0.07], [0.07, 0.12, 0.05], 0.015, MAT.GUN, { R: Rz(-28), to: 'detail' }); K.pop(); }
    // --- 颊甲 ---
    const ck = E(y => cr(y) + 0.02, y => crz(y) + 0.02), top = []; for (let d = 24; d <= 104; d += 5) top.push([U(-d), (d < 62 ? visB(d) : 67.24 + (d - 62) * 0.003) - 0.24]);
    const jaw = [[U(-104), 66.0, 0.1], [U(-92), 65.62, 0.1], [U(-60), 65.18, 0.15], [U(-26), 65.05]];
    const pc = plate(K, ck, [...top, ...jaw], { h: 0.06, t: 0.3, gd: 0.07, gw: 0.04, b: 0.03, bo: 0.05, wear: 0.1, maxLen: 0.6, tol: 0.01, rv: { r: 0.03, inset: 0.12, prob: 0.6 }, seams: [[[U(-70), 68], [U(-72), 66.62], [U(-52), 66.22], [U(-44), 65.0]], [[U(-72), 66.62], [U(-110), 66.55]]] });
    stripe(pc, [[U(-84), 66.78], [U(-54), 66.42], [U(-37), 65.42]], 0.1, MAT.RED); chip(K, pc, U(-62), 66.92, 0.2, 0.14, 0.04); chip(K, pc, U(-58), 65.75, 0.3, 0.14, 0.04, 10);
    // --- 下颌正面：斜槽与中央短纵甲 ---
    const mk = E(y => cr(y) * 0.985 + 0.1, y => crz(y) + 0.24), mt = []; for (let d = 0; d <= 25; d += 3) mt.push([U(-d), visB(d) - 0.26]);
    const pm = plate(K, mk, [...mt, [U(-26), 66.12], [U(-28), 65.55, 0.06], [U(-25), 65.12, 0.08], [U(0), 64.98]], { h: 0.02, t: 0.36, bo: 0.05, b: 0.03, wear: 0.1, maxLen: 0.5, tol: 0.01, rv: { r: 0.026, inset: 0.1, prob: 0.5 } });
    const slot = (d, y, w, r) => { const f = at(mk, U(d), y, 0.02, pm.sg); K.push(frameXY(f.p, norm(cross([0, 1, 0], f.n)), norm(cross(f.n, cross([0, 1, 0], f.n)))), Rz(r)); box(K, [0, 0, 0], [w, 0.075, 0.05], 0.018, MAT.INNER, {}); box(K, [0, 0.05, 0.012], [w + 0.03, 0.028, 0.05], 0.01, MAT.RIM, { to: 'detail' }); K.pop(); };
    slot(-19.5, 66.0, 0.3, 14); slot(-20, 65.84, 0.3, 14); slot(-20.5, 65.68, 0.27, 14); slot(-12.5, 65.52, 0.32, 44); slot(-15, 65.36, 0.3, 44);
    if (K.side < 0) {
      const rz = y => crz(y) + 0.24 + HZ, pr = (y, w, k) => [[-w, y, rz(y) - 0.12], [w, y, rz(y) - 0.12], [w * 0.8, y, rz(y) + k], [-w * 0.8, y, rz(y) + k]];
      frustum2(K, pr(65.72, 0.27, 0.16), pr(66.66, 0.2, 0.12), 0.035, MAT.ARMOR); frustum2(K, pr(64.98, 0.33, 0.06), pr(65.7, 0.3, 0.17), 0.06, MAT.NAVY);
      const r2 = rng(5); for (const y of [66.4, 66.0]) box(K, [0, y, rz(y) + 0.14], [0.2, 0.05, 0.04], 0.012, MAT.INNER, { to: 'detail' });
    }
    // --- 耳盘与托架 ---
    hubCap(K, [-2.12, 67.02, 0.12], [-1, 0.02, 0.05], 0.66, 0.42, { mat: MAT.ARMOR, mat2: MAT.STEEL, seg: 36, bolts: 6 });
    box(K, [-2.2, 67.62, 0.1], [0.34, 0.5, 0.4], 0.05, MAT.ARMOR); box(K, [-2.33, 67.05, 0.62], [0.24, 0.5, 0.34], 0.05, MAT.GUN, { R: Ry(16) }); rod(K, [-2.36, 66.6, 0.5], [-2.36, 67.4, 0.62], 0.06, MAT.STEEL);
    for (let i = 0; i < 5; i++) box(K, [-2.16, 67.5 + i * 0.13, 0.86 - i * 0.07], [0.2, 0.06, 0.26], 0.015, MAT.GUN, { R: Ry(24), to: 'detail' });
    // 后脑：分块壳
    const bk = plate(K, ck, [[U(-104), 67.75], [U(-104), 66.3], [U(-140), 65.75], [U(-179.5), 65.7], [U(-179.5), 67.95], [U(-130), 67.95]], { h: 0.0, t: 0.25, bo: 0.05, b: 0.03, gd: 0.07, gw: 0.04, wear: 0.1, maxLen: 0.7, tol: 0.012, seams: [[[U(-100), 67], [U(-180), 67.05]], [[U(-142), 65], [U(-142), 68]]] });
  });
  // --- 头顶红色纵板 + 圆灯 ---
  const cp = a => { const t = a * DEG, z = Math.cos(t); return [0, DY + 2.13 * Math.sin(t), HZ - 0.12 + (z > 0 ? 2.58 : 2.42) * z]; }, path3 = (a0, a1) => { const o = []; for (let i = 0; i <= 14; i++) o.push(cp(a0 + (a1 - a0) * i / 14)); return o; }, up = (t, p) => [0, p[1] - DY, (p[2] - HZ) * 0.8];
  beam(K, path3(9, 62), up, 0.46, 0.2, { mat: MAT.RED, b: 0.045 }); beam(K, path3(63.5, 84), up, 0.4, 0.26, { mat: MAT.RED, b: 0.045 }); beam(K, path3(85.5, 108), up, 0.4, 0.2, { mat: MAT.WHITE, b: 0.045 }); beam(K, path3(109.5, 168), up, 0.42, 0.18, { mat: MAT.RED, b: 0.045 });
  for (const s of [-1, 1]) for (const a of [70, 80]) { const p = cp(a); box(K, [s * 0.27, p[1] + 0.02, p[2]], [0.12, 0.12, 0.2], 0.02, MAT.GUN, { to: 'detail' }); }
  const lp = cp(24), ln = norm(up(0, lp)); latheAB(K, lp, add(lp, ln), [[0.2, 0], [0.2, 0.17], [0.155, 0.19], [0.155, 0.14]], { mat: MAT.STEEL, seg: 22, b: 0.015 }); latheAB(K, lp, add(lp, ln), [[0.155, 0.1], [0.14, 0.165], [0.07, 0.19], [0, 0.195]], { mat: MAT.LAMP, seg: 18, smoothAll: true });
  K.lamp({ p: add(lp, mul(ln, 0.25)), dir: norm([0.0, 0.62, 0.8]), type: 'beam', size: 0.4, color: 0xeaf2ff, name: 'brow' });
  // 右鬓绿灯
  latheAB(K, [-2.24, 67.98, 0.55], [-3.24, 68.1, 0.75], [[0.08, 0], [0.075, 0.07], [0.04, 0.1], [0, 0.105]], { mat: MAT.LAMPG, seg: 10, smoothAll: true }); K.lamp({ p: [-2.42, 68.0, 0.6], dir: [-0.9, 0.1, 0.4], type: 'nav', size: 0.2, color: 0x40ff60 });
  K.lamp({ p: [0, 67.2, HZ + 2.75], dir: [0, -0.05, 1], type: 'visor', size: 1.6, color: 0xffc040 });
}
function frustum2(K, A, B, b, mat) { hexa(K, [...A, ...B], b, mat, { wear: 0.07 }); }
