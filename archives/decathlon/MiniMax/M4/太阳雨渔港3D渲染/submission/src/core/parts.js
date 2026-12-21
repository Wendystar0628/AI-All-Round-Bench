// 通用部件：带洞口的墙板、朝向面片、鱼箱/周转筐
import * as THREE from 'three';
import { M, box, cyl, sph, quad } from './geo.js';
import { MAT } from './toon.js';

export function wallX(b, mat, col, xw, z0, z1, y0, y1, t, ops) {
  let z = z0;
  const add = (za, zb, ya, yb) => { if (zb - za > 1e-3 && yb - ya > 1e-3) b.add(box(t, yb - ya, zb - za), mat, M(xw, (ya + yb) / 2, (za + zb) / 2), col); };
  for (const [ua, ub, ya, yb] of ops.slice().sort((a, c) => a[0] - c[0])) { add(z, ua, y0, y1); add(ua, ub, y0, ya); add(ua, ub, yb, y1); z = ub; }
  add(z, z1, y0, y1);
}
export function wallZ(b, mat, col, zw, x0, x1, y0, y1, t, ops) {
  let x = x0;
  const add = (xa, xb, ya, yb) => { if (xb - xa > 1e-3 && yb - ya > 1e-3) b.add(box(xb - xa, yb - ya, t), mat, M((xa + xb) / 2, (ya + yb) / 2, zw), col); };
  for (const [ua, ub, ya, yb] of ops.slice().sort((a, c) => a[0] - c[0])) { add(x, ua, y0, y1); add(ua, ub, y0, ya); add(ua, ub, yb, y1); x = ub; }
  add(x, x1, y0, y1);
}
/** 带任意（可重叠）洞口的墙板：按断点切格。axis='x' 表示墙面位于 x=pos（沿 z 延伸），'z' 表示位于 z=pos（沿 x 延伸） */
export function wallGrid(b, mat, col, axis, pos, u0, u1, y0, y1, t, rects) {
  const us = [...new Set([u0, u1, ...rects.flatMap((r) => [r[0], r[1]])])].filter((v) => v >= u0 - 1e-6 && v <= u1 + 1e-6).sort((a, c) => a - c);
  const ys = [...new Set([y0, y1, ...rects.flatMap((r) => [r[2], r[3]])])].filter((v) => v >= y0 - 1e-6 && v <= y1 + 1e-6).sort((a, c) => a - c);
  for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const ua = us[i], ub = us[i + 1], ya = ys[j], yb = ys[j + 1];
    if (ub - ua < 1e-4 || yb - ya < 1e-4) continue;
    const um = (ua + ub) / 2, ym = (ya + yb) / 2;
    if (rects.some((r) => um > r[0] && um < r[1] && ym > r[2] && ym < r[3])) continue;
    if (axis === 'x') b.add(box(t, yb - ya, ub - ua), mat, M(pos, ym, um), col);
    else b.add(box(ub - ua, yb - ya, t), mat, M(um, ym, pos), col);
  }
}

/** 朝 -x 的面片（屏幕、照片等） */
export function faceNX(x, yc, zc, w, h) { return quad([x, yc - h / 2, zc - w / 2], [x, yc - h / 2, zc + w / 2], [x, yc + h / 2, zc + w / 2], [x, yc + h / 2, zc - w / 2]); }
/** 朝 +z 的面片 */
export function facePZ(xc, yc, z, w, h) { return quad([xc - w / 2, yc - h / 2, z], [xc + w / 2, yc - h / 2, z], [xc + w / 2, yc + h / 2, z], [xc - w / 2, yc + h / 2, z]); }


/** 白色塑料鱼箱 */
export function crate(cb, x, y, z, yaw, col = 0xf4f4ee, top = 0xcfdde2, h = 0.3) {
  const L = 0.62, W = 0.42;
  cb.add(box(L, h, W), MAT.gloss, M(x, y + h / 2, z, 0, yaw, 0), col);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  cb.add(box(L - 0.07, 0.02, W - 0.07), MAT.paint, M(x, y + h + 0.002, z, 0, yaw, 0), top);
  for (const sz of [-1, 1]) { const p = P(0, sz * W / 2); cb.add(box(L + 0.03, 0.035, 0.03), MAT.gloss, M(p[0], y + h - 0.01, p[1], 0, yaw, 0), col); }
  for (const sx of [-1, 1]) {
    const p = P(sx * L / 2, 0);
    cb.add(box(0.03, 0.035, W + 0.03), MAT.gloss, M(p[0], y + h - 0.01, p[1], 0, yaw, 0), col);
    const q = P(sx * (L / 2 + 0.004), 0);
    cb.add(box(0.012, 0.05, 0.16), MAT.paint, M(q[0], y + h * 0.68, q[1], 0, yaw, 0), 0x8d9aa0);
    for (const lz of [-0.14, 0, 0.14]) { const r = P(sx * (L / 2 + 0.004), lz); cb.add(box(0.014, h * 0.8, 0.02), MAT.gloss, M(r[0], y + h * 0.45, r[1], 0, yaw, 0), col); }
  }
  for (const sz of [-1, 1]) for (const lx of [-0.18, 0, 0.18]) { const r = P(lx, sz * (W / 2 + 0.004)); cb.add(box(0.02, h * 0.8, 0.014), MAT.gloss, M(r[0], y + h * 0.45, r[1], 0, yaw, 0), col); }
}
/** 蓝色周转筐 */
export function basket(cb, x, y, z, yaw, col = 0x3f78b8) {
  const g = new THREE.CylinderGeometry(0.36, 0.3, 0.26, 4, 1); g.rotateY(Math.PI / 4); g.scale(1.18, 1, 0.82);
  cb.add(g, MAT.gloss, M(x, y + 0.13, z, 0, yaw, 0), col);
  cb.add(box(0.6, 0.03, 0.42), MAT.gloss, M(x, y + 0.265, z, 0, yaw, 0), 0x2f5f9e);
  cb.add(box(0.5, 0.02, 0.32), MAT.paint, M(x, y + 0.272, z, 0, yaw, 0), 0x26405c);
}
export function fishIn(cb, x, y, z, yaw) {
  for (let i = 0; i < 4; i++) { const f = sph(0.11, 8, 5); f.scale(1.5, 0.3, 0.5); cb.add(f, MAT.gloss, M(x + (i % 2) * 0.14 - 0.07, y, z + (i - 1.5) * 0.075, 0, yaw + 0.3 * (i - 1.5), 0), i % 2 ? 0xa9c8d8 : 0x8fb4c8); }
}
