// 躯干正面：胸壳、炉环、上胸斜板
import { crv, arc, field, T, Rx, Ry, Rz, mm, DEG, norm } from '../geo/math.js';
import { MAT } from '../geo/mesh.js';
import { plate, front, top, side, cyl, flatXY, rivets, paint, stripe, decal, at, rivet } from '../geo/plate.js';
import { circle, rrect, rect, path } from '../geo/poly.js';
import { TILE } from './decals.js';
import { box, solid, frustum, prism, lathe, latheAB, rod, torus, tube, hose, piston, hubCap, grille, loft, sring } from '../geo/solids.js';

export const RC = [0, 58.5];         // 炉心（正视）
export const RZ = 7.45;              // 炉环前缘 z

// 胸壳深度场（右半，x<0；中线两侧对称控制点保证 x=0 处光滑）
const S = pts => field([...pts, ...pts.filter(p => p[0] < -0.01).map(p => [-p[0], p[1], p[2]])]);
export const chestF = S([
  [0, 64, 4.2], [0, 61.2, 6.6], [0, 57, 7.0], [-3.4, 63.6, 3.75], [-3.8, 61, 6.1], [-4, 58.5, 6.75], [-4, 56.6, 6.35],
  [-6.6, 62.6, 2.95], [-6.6, 60.4, 4.75], [-6.6, 58.2, 4.95], [-8.6, 61.6, 1.55], [-8.6, 59.9, 2.55], [-8.6, 58.3, 2.6], [-10.05, 60.5, -0.3], [-10.05, 59.4, -0.3]]);

export function chest(K) {
  const F = front((x, y) => chestF(x, y));
  K.both(side => {
    const lower = crv([[-10.02, 59.95], [-9.5, 59.35], [-8, 58.82], [-6, 58.45], [-3.4, 58.2]], 5);
    const out = [[0, 63.7], [-3.5, 63.8], [-7, 62.75], [-9.3, 61.55], [-10.08, 60.45, 0.2], ...lower.filter(p => p[0] < -3.95), ...arc(0, 58.5, 3.82, 184, 90, 30)];
    const pl = plate(K, F, out, {
      holes: [], t: 0.5, gd: 0.11, gw: 0.06, b: 0.045, bo: 0.09, rv: { r: 0.065, inset: 0.3, prob: 0.75 },
      rims: [{ line: lower, w: 0.2, dh: 0.05, mat: MAT.RIM, sp: 0 }],
      seams: [
        crv([[-3.3, 64], [-4.1, 61.75], [-4.95, 60.5], [-5.6, 58.2]], 5), [[-1.62, 64], [-1.7, 62.2], [-1.5, 61.6]],
        [[-4.12, 61.68], [-2.2, 61.62]], crv([[-9.4, 60.62], [-7.6, 60.72], [-4.9, 60.6]], 4), crv([[-6.9, 63], [-7.35, 60.72], [-8.05, 59.2], [-8.3, 58.5]], 4),
        [[-8.85, 60.63], [-9.15, 59.2]], [[-5.9, 60.68], [-5.6, 62.6]]],
    });
    // 小件：检修块
    for (const [x, y, w, h, r] of [[-8.6, 60.36, 0.42, 0.26, 0], [-5.95, 60.28, 0.5, 0.3, 0], [-5.9, 58.98, 0.34, 0.3, 0], [-6.75, 58.98, 0.6, 0.2, -10], [-3.05, 61.2, 0.3, 0.2, -20]]) chip(K, pl, x, y, w, h, 0.05, r);
    decal(pl, -7.45, 59.72, 3.35, 0.67, -1.5, TILE.name); K.pl = pl;
    // 放射状白刻度
    for (let i = 0; i < 13; i++) {
      const a = (158 + i * 3.35) * DEG, long = i === 5, r0 = 4.12, r1 = long ? 5.75 : i % 2 ? 4.85 : 5.0;
      stripe(pl, [[r0 * Math.cos(a), 58.5 + r0 * Math.sin(a)], [r1 * Math.cos(a), 58.5 + r1 * Math.sin(a)]], 0.075, MAT.WHITE);
    }
    // 下缘第二层窄边（带一排竖槽）与第三层收边
    const G = front((x, y) => chestF(x, y) - 0.34), L2 = crv([[-9.92, 59.65], [-9.2, 58.85], [-7.6, 58.2], [-5.6, 57.78], [-3.3, 57.5]], 5);
    const p2 = plate(K, G, [[-9.85, 60.3], [-6, 59.2], [-3.3, 59], ...L2.slice().reverse()], { t: 0.45, bo: 0.06, seams: [[[-8.0, 59.6], [-8.05, 57.6]], [[-5.55, 59.4], [-5.5, 57.2]]], mat: MAT.NAVY });
    for (let i = 0; i < 26; i++) { const t = i / 25, x = -7.75 + t * 3.75; if (Math.abs(x + 5.5) < 0.2) continue; const y = 58.33 - (x + 7.75) * 0.145 + 0.02; const f = at(G, x, y, 0.01, p2.sg); K.push([1, 0, f.n[0], f.p[0], 0, 1, f.n[1], f.p[1], 0, 0, f.n[2], f.p[2]]); box(K, [0, 0, 0], [0.055, 0.17, 0.05], 0.012, MAT.INNER, { to: 'detail' }); K.pop(); }
    const G3 = front((x, y) => chestF(x, y) - 0.78), L3 = crv([[-9.7, 59.3], [-8.8, 58.35], [-7.2, 57.65], [-5.4, 57.25], [-3.2, 56.95]], 5);
    plate(K, G3, [[-9.6, 60], [-6, 58.7], [-3.2, 58.4], ...L3.slice().reverse()], { t: 0.4, bo: 0.05, mat: MAT.DARK, seams: [[[-6.8, 59], [-6.7, 56.8]]] });
  });
  reactorRing(K);
}
/** 甲面上的小凸板：四角倒圆，可带铆钉 */
export function chip(K, pl, u, v, w, h, dh = 0.05, rot = 0, mat = null, r = 0.05) {
  const f = at(pl.S, u, v, pl.h, pl.sg);
  plate(K, pl.S, rrect(u, v, w, h, r, rot).map(p => p), { h: pl.h + dh, t: dh + 0.05, b: 0.02, bo: 0.025, wear: 0.06, mat: mat ?? pl.tiles[0].mat, tol: 0.02 });
  return f;
}
export function reactorRing(K) {
  K.push(T(RC[0], RC[1], RZ), Rx(90)); // 局部 y 轴 → +z
  const A = MAT.ARMOR, D = MAT.GUN;
  // 外法兰：与胸壳相接的蓝色厚环
  lathe(K, [[4.02, -1.6], [4.02, -0.32], [3.9, -0.14], [3.72, -0.12], [3.68, -0.5], [3.2, -0.5]], { mat: A, seg: 96, b: 0.05 });
  // 环槽内的放射齿块（上半圈密，下半圈为整段弧板）
  for (let i = 0; i < 22; i++) {
    const t = 180 - 112 + i * 224 / 21, big = i % 3 !== 1;
    K.push(Ry(t)); box(K, [0, -0.3, 3.45], [big ? 0.66 : 0.4, big ? 0.42 : 0.3, 0.46], 0.05, i % 4 === 2 ? MAT.NAVY : A, { taperZ: 0.92 }); if (big) box(K, [0, -0.06, 3.47], [0.3, 0.1, 0.24], 0.03, MAT.GUN, { to: 'detail' }); K.pop();
  }
  for (const [a0, a1] of [[-62, -31], [-29, 29], [31, 62]]) lathe(K, [[3.22, -0.5], [3.7, -0.5], [3.7, -0.12], [3.55, 0.02], [3.22, 0.02], [3.22, -0.5]], { mat: A, seg: Math.round((a1 - a0) / 4), a0: a0, a1: a1, b: 0.05 });
  // 暗金内唇
  lathe(K, [[3.2, -0.7], [3.2, 0.12], [3.13, 0.25], [2.98, 0.3], [2.84, 0.24], [2.78, 0.06], [2.78, -0.35], [2.7, -0.4]], { mat: MAT.GOLD, seg: 110, b: 0.03, crease: 50 });
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { K.push(Ry(s * (84 - i * 3.1))); box(K, [0, 0.2, 3.02], [0.055, 0.2, 0.36], 0.015, MAT.GUN, { to: 'detail' }); K.pop(); }
  K.pop();
}

