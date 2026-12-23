// 木作、瓦作等反复用到的构件
import { PAT } from '../core/geo.js';
import { Rng, TAU, lerp, clamp, v3, spline } from '../core/util.js';

export const W = { dark: '#6f4734', mid: '#8a5b3e', light: '#b98d5e', pale: '#d3ae7a', old: '#7d6656', floor: '#b57a4c', black: '#4a3a3a', red: '#d8452a' };
export const wood = (b, c, o) => b.mat(PAT.wood, c, { par: 0.14, ...o });

// 局部 XY 平面里的细格：x0..x1, y0..y1，竖 nx 根横 ny 根
export function lattice(b, x0, y0, x1, y1, nx, ny, t = 0.018, d = 0.02, z = 0) {
  for (let i = 1; i < nx; i++) { const x = lerp(x0, x1, i / nx); b.bb(x - t / 2, y0, z - d / 2, x + t / 2, y1, z + d / 2); }
  for (let j = 1; j < ny; j++) { const y = lerp(y0, y1, j / ny); b.bb(x0, y - t / 2, z - d / 2 + 0.002, x1, y + t / 2, z + d / 2 - 0.002); }
}
// 一扇格子拉门，原点在左下角，朝 +z；返回玻璃矩形
export function sash(b, w, h, o = {}) {
  const f = o.f ?? 0.045, d = o.d ?? 0.032, k = o.kick ?? 0.34;
  wood(b, o.c || W.mid); b.bb(0, 0, -d / 2, f, h, d / 2, 0.004); b.bb(w - f, 0, -d / 2, w, h, d / 2, 0.004); b.bb(f, h - f, -d / 2, w - f, h, d / 2, 0.004); b.bb(f, 0, -d / 2, w - f, f * 1.3, d / 2, 0.004);
  let y = f * 1.3;
  if (k) { b.bb(f, y, -d / 5, w - f, k, d / 5); b.bb(f, k, -d / 2, w - f, k + f * 0.7, d / 2, 0.003); y = k + f * 0.7; for (let i = 1; i < 4; i++) b.bb(lerp(f, w - f, i / 4) - 0.006, f * 1.3, d / 5, lerp(f, w - f, i / 4) + 0.006, k, d / 5 + 0.006); }
  lattice(b, f, y, w - f, h - f, o.nx ?? 3, o.ny ?? 5, o.t ?? 0.014, d * 0.6);
  if (o.paper) { b.mat(PAT.paper, '#fbf1dc', { emi: o.emi ?? 0.35, line: 0.3 }); b.bb(f, y, -d * 0.42, w - f, h - f, -d * 0.36); }
  return [f, y, w - f, h - f];
}
// 带圆孔的墙板：局部 XY，x0..x1,y0..y1，圆心 (cx,cy) 半径 r，厚 t
export function wallHole(b, x0, y0, x1, y1, cx, cy, r, t, seg = 48) {
  const ray = (a) => { const c = Math.cos(a), s = Math.sin(a); let k = 1e9; if (c > 1e-6) k = Math.min(k, (x1 - cx) / c); if (c < -1e-6) k = Math.min(k, (x0 - cx) / c); if (s > 1e-6) k = Math.min(k, (y1 - cy) / s); if (s < -1e-6) k = Math.min(k, (y0 - cy) / s); return [cx + c * k, cy + s * k]; };
  const A = []; for (let i = 0; i <= seg; i++) A.push((i / seg) * TAU); for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) A.push((Math.atan2(y - cy, x - cx) + TAU) % TAU); A.sort((p, q) => p - q);
  b.one(() => {
    for (let i = 0; i < A.length - 1; i++) {
      if (A[i + 1] - A[i] < 1e-5) continue;
      const p = ray(A[i] + 1e-6), q = ray(A[i + 1] - 1e-6), u = [cx + Math.cos(A[i]) * r, cy + Math.sin(A[i]) * r], v = [cx + Math.cos(A[i + 1]) * r, cy + Math.sin(A[i + 1]) * r];
      for (const s of [1, -1]) b.q(b.v(u[0], u[1], s * t / 2, 0, 0, s, u[0], u[1]), b.v(p[0], p[1], s * t / 2, 0, 0, s, p[0], p[1]), b.v(q[0], q[1], s * t / 2, 0, 0, s, q[0], q[1]), b.v(v[0], v[1], s * t / 2, 0, 0, s, v[0], v[1]));
      b.q(b.v(u[0], u[1], t / 2, -Math.cos(A[i]), -Math.sin(A[i]), 0), b.v(u[0], u[1], -t / 2, -Math.cos(A[i]), -Math.sin(A[i]), 0), b.v(v[0], v[1], -t / 2, -Math.cos(A[i + 1]), -Math.sin(A[i + 1]), 0), b.v(v[0], v[1], t / 2, -Math.cos(A[i + 1]), -Math.sin(A[i + 1]), 0));
    }
  });
}
// 栈瓦屋面。局部：x 沿屋脊，z 顺坡向下，y 法向
export function tiles(b, w, len, o = {}) {
  const cw = o.cw ?? 0.27, rh = o.rh ?? 0.235, nx = Math.round(w / cw), nz = Math.round(len / rh), dx = w / nx, dz = len / nz, r = new Rng(o.seed || 3), S = (u) => (u < 0.66 ? -0.012 * Math.sin((Math.PI * u) / 0.66) : 0.036 * Math.sin((Math.PI * (u - 0.66)) / 0.34)), n = 9;
  const pal = o.pal || ['#5a5c66', '#646670', '#51535d', '#6c6d76', '#5f5c63'];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (o.keep && !o.keep((i + 0.5) * dx, (j + 0.5) * dz, i, j)) continue;
    b.mat(PAT.tile, r.pick(pal), { par: 0.5, line: 0.85, jit: 0.05 });
    const x0 = i * dx, z0 = j * dz - 0.03, z1 = (j + 1) * dz + 0.012, lift = 0.030, q = r.s(0.004);
    b.one(() => {
      let a = [];
      for (let k = 0; k <= n; k++) { const u = k / n, y = S(u) + q, sl = (S(Math.min(1, u + 0.03)) - S(Math.max(0, u - 0.03))) / (0.06 * dx), X = x0 + u * dx * 1.03; const e = [b.v(X, y, z0, -sl, 1, 0.10, X, z0), b.v(X, y + lift, z1, -sl, 1, 0.10, X, z1), b.v(X, y + lift, z1, 0, 0.1, 1, X, z1), b.v(X, y + lift - 0.024, z1, 0, 0.1, 1, X, z1 + 0.02)]; if (k) { b.q(a[0], a[1], e[1], e[0]); b.q(a[2], a[3], e[3], e[2]); } a = e; }
    });
    if (j === nz - 1 && o.eave !== false) { b.save().T(x0 + dx * 0.85, 0.040, z1 + 0.004).RX(Math.PI / 2); b.lathe([[0.0, 0.018], [0.018, 0.018], [0.020, 0.010], [0.040, 0.010], [0.043, 0.018], [0.056, 0.018], [0.058, 0.0]], 16); b.restore(); }
  }
}
// 屋脊：叠瓦几层再盖圆瓦，沿 +x 长 L
export function ridge(b, L, o = {}) {
  const k = o.s ?? 1, r = new Rng(5), pal = ['#575963', '#61636d', '#4f515b'];
  for (let j = 0; j < 3; j++) { const n = Math.round(L / 0.34), w = (0.20 - j * 0.028) * k; for (let i = 0; i < n; i++) { b.mat(PAT.tile, r.pick(pal), { par: 0.5 }); b.box((i + 0.5) * (L / n), (0.02 + j * 0.036) * k, 0, L / n - 0.006, 0.030 * k, w, 0.006); } }
  const n = Math.round(L / 0.30); for (let i = 0; i < n; i++) { b.mat(PAT.tile, r.pick(pal), { par: 0.55 }); b.save().T(i * (L / n), 0.115 * k, 0).RZ(-Math.PI / 2).RX(0); b.lathe([[0.070 * k, 0], [0.076 * k, L / n * 0.96], [0.060 * k, L / n]], 12, { arc: [-Math.PI / 2 - 0.2, Math.PI / 2 + 0.2] }); b.restore(); }
}
// 鬼瓦：脊端的饰瓦，朝 +x
export function oni(b, s = 1) {
  b.save().RY(Math.PI / 2).S(s); b.mat(PAT.tile, '#555762', { par: 0.6 });
  const p = []; for (let i = 0; i <= 24; i++) { const a = lerp(-0.5, Math.PI + 0.5, i / 24), k = 0.17 + 0.025 * Math.cos(a * 6); p.push([Math.cos(a) * k * 1.05, 0.10 + Math.sin(a) * k * 1.15]); } b.plate(p, 0.05);
  b.save().T(0, 0.12, 0.03); const st = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + Math.PI / 2, k = i % 2 ? 0.045 : 0.095; st.push([Math.cos(a) * k, Math.sin(a) * k]); } b.plate(st, 0.03); b.restore();
  for (const x of [-1, 1]) { b.save().T(x * 0.15, 0.0, 0.01).RX(Math.PI / 2); b.torus(0.045, 0.018, 16, 6); b.restore(); } b.restore();
}
// 星形多边形
export const star = (R, r = R * 0.42, n = 5, a0 = Math.PI / 2) => Array.from({ length: n * 2 }, (_, i) => { const a = a0 + (i / (n * 2)) * TAU, k = i % 2 ? r : R; return [Math.cos(a) * k, Math.sin(a) * k]; });
// 不规则石形
export function blob(cx, cz, rx, rz, seed, n = 13, a0 = 0) { const r = new Rng(seed), p1 = r.r(6), p2 = r.r(6); return Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, k = 1 + 0.10 * Math.sin(a * 2 + p1) + 0.07 * Math.sin(a * 3 + p2) + r.s(0.03), x = Math.cos(a) * rx * k, z = Math.sin(a) * rz * k; return [cx + x * Math.cos(a0) - z * Math.sin(a0), cz + x * Math.sin(a0) + z * Math.cos(a0)]; }); }
// 纸垂（しで）：折叠的白纸，从原点向下垂；带随风摆动
export function shide(b, s = 1, ph = 0) {
  b.mat(PAT.paper, '#fffaf0', { emi: 0.12, line: 0.7 }); b.sway(0.30 * s, ph, (x, y) => clamp(-y / (0.42 * s)));
  let x = 0, y = 0; for (let i = 0; i < 4; i++) { const w = 0.085 * s, h = 0.115 * s, z = (i % 2 ? 0.010 : -0.004) * s; b.quad([x, y, z], [x + w, y - 0.03 * s, z], [x + w, y - h - 0.03 * s, z], [x, y - h, z]); x += w * 0.55 * (i % 2 ? -1 : 1); y -= h * 0.82; }
  b.sway(0);
}
// 注连绳：两端细中间粗，带垂穗
export function shimenawa(b, p0, p1, sag, r, o = {}) {
  const n = 28, pts = []; for (let i = 0; i <= n; i++) { const t = i / n; const p = v3.lerp(p0, p1, t); p[1] -= sag * 4 * t * (1 - t); if (o.bow) { p[0] += o.bow[0] * 4 * t * (1 - t); p[2] += o.bow[1] * 4 * t * (1 - t); } pts.push(p); }
  b.mat(PAT.cloth, '#d9bd7c', { line: 1 }); b.rope(pts, (t) => r * (0.42 + 0.58 * Math.sin(Math.PI * clamp(t, 0.04, 0.96))), 3, o.turns ?? 7, 7);
  const m = o.tassel ?? 3; for (let i = 0; i < m; i++) { const p = pts[Math.round(((i + 0.5) / m) * n)]; b.mat(PAT.cloth, '#cfae68', { line: 0.7 }); b.save().T(p[0], p[1] - r * 0.6, p[2]); b.lathe([[r * 0.20, 0], [r * 0.34, -r * 1.0], [r * 0.62, -r * 2.9], [0, -r * 2.8]], 9, { wave: (a) => 1 + 0.10 * Math.sin(a * 6) }); b.restore(); }
  return pts;
}
export const arcPts = (cx, cy, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
// 花盆
export function pot(b, x, y, z, r, h, c, o = {}) {
  b.mat(o.pat ?? PAT.plain, c, { par: o.par ?? 0.12 }); b.save().T(x, y, z);
  b.lathe([[0, 0.0], [r * 0.66, 0], [r * 0.95, h * 0.86], [r * 1.05, h * 0.86], [r * 1.05, h], [r * 0.90, h], [r * 0.86, h * 0.84], [0, h * 0.84]], o.seg || 18); b.mat(PAT.soil, '#5b412f', { line: 0.2 }); b.lathe([[0, h * 0.86], [r * 0.87, h * 0.85]], 14); b.restore();
}
