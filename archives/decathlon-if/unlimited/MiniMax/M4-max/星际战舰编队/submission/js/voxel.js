'use strict';
/* 体素网格、材质表、光照烘焙与网格化（贪心合并 + 顶点 AO + 凸棱标记） */

/* ---------------- 材质表 ---------------- */
const PAL = [];
(function () {
  const def = (id, name, c, rough, metal, e, g, flow, a) => { PAL[id] = { id, name, c, rough, metal, e: e || [0, 0, 0], g: g || 0, flow: flow || 0, a: a === undefined ? 1 : a }; };
  def(0, 'EMPTY', [0, 0, 0], 1, 0);
  def(1, 'HULL', [0.74, 0.78, 0.82], 0.52, 0.08);
  def(2, 'HULL_B', [0.63, 0.68, 0.75], 0.55, 0.08);
  def(3, 'HULL_C', [0.82, 0.84, 0.84], 0.48, 0.06);
  def(4, 'HULL_D', [0.50, 0.57, 0.66], 0.58, 0.10);
  def(5, 'SLATE', [0.33, 0.39, 0.48], 0.60, 0.15);
  def(6, 'NAVY', [0.095, 0.13, 0.21], 0.78, 0.10);
  def(7, 'NAVY2', [0.045, 0.06, 0.10], 0.85, 0.05);
  def(8, 'METAL', [0.52, 0.55, 0.60], 0.26, 0.92);
  def(9, 'TEAL', [0.13, 0.36, 0.41], 0.50, 0.10);
  def(10, 'ROCK_A', [0.40, 0.36, 0.33], 0.92, 0.0);
  def(11, 'ROCK_B', [0.29, 0.27, 0.26], 0.95, 0.0);
  def(12, 'ROCK_C', [0.47, 0.37, 0.29], 0.90, 0.0);
  def(13, 'ROCK_D', [0.21, 0.20, 0.21], 0.95, 0.0);
  def(14, 'FLOOR', [0.13, 0.16, 0.22], 0.36, 0.30);
  def(15, 'PANEL', [0.62, 0.66, 0.71], 0.55, 0.08);
  def(16, 'PANEL_D', [0.27, 0.32, 0.41], 0.62, 0.12);
  def(17, 'COPPER', [0.62, 0.40, 0.24], 0.35, 0.85);
  const A = [1.0, 0.52, 0.14], C = [0.26, 0.84, 1.0], W = [1.0, 0.94, 0.82];
  const sc = (c, s) => [c[0] * s, c[1] * s, c[2] * s];
  def(20, 'E_AMBER', [0.30, 0.16, 0.05], 0.5, 0, sc(A, 2.4));
  def(21, 'E_AMBER_D', [0.20, 0.11, 0.04], 0.5, 0, sc(A, 0.9));
  def(22, 'E_CYAN', [0.08, 0.25, 0.30], 0.5, 0, sc(C, 2.4));
  def(23, 'E_CYAN_D', [0.05, 0.15, 0.20], 0.5, 0, sc(C, 0.9));
  def(24, 'E_WHITE', [0.4, 0.4, 0.4], 0.5, 0, sc(W, 3.4));
  def(25, 'E_ENGINE', [0.35, 0.18, 0.06], 0.5, 0, sc([1.0, 0.60, 0.24], 2.8), 1);
  def(26, 'E_SEAM', [0.25, 0.13, 0.04], 0.5, 0, sc(A, 1.5), 18);
  for (let i = 0; i < 8; i++) def(27 + i, 'E_GUN' + i, [0.06, 0.16, 0.22], 0.5, 0, sc([0.35, 0.88, 1.0], 3.2), 2 + i);
  def(35, 'E_MUZZLE', [0.1, 0.2, 0.25], 0.5, 0, sc([0.55, 0.92, 1.0], 4.0), 16);
  def(36, 'E_CIWS', [0.3, 0.2, 0.1], 0.5, 0, sc([1.0, 0.78, 0.45], 4.0), 17);
  def(37, 'E_RACK', [0.3, 0.1, 0.05], 0.5, 0, sc([1.0, 0.36, 0.12], 2.2), 21);
  def(38, 'E_CORE', [0.1, 0.3, 0.35], 0.5, 0, sc([0.36, 0.90, 1.0], 2.6), 22, 2);
  def(39, 'E_CORE_D', [0.05, 0.14, 0.2], 0.5, 0, sc([0.20, 0.60, 1.0], 1.1), 22, 2);
  def(40, 'E_RING', [0.08, 0.22, 0.28], 0.5, 0, sc(C, 2.3), 23);
  def(41, 'E_GUIDE', [0.25, 0.14, 0.05], 0.5, 0, sc(A, 1.7), 24, 1);
  def(42, 'E_BLOCK', [0.1, 0.3, 0.35], 0.5, 0, sc([0.45, 0.95, 1.0], 2.2), 25);
  def(43, 'E_NODE', [0.06, 0.16, 0.2], 0.5, 0, sc(C, 2.4), 26);
  def(44, 'E_MISSILE', [0.3, 0.2, 0.1], 0.5, 0, sc([1.0, 0.72, 0.32], 5.0), 27);
  def(45, 'E_SHUT_ENG', [0.3, 0.2, 0.1], 0.5, 0, sc([1.0, 0.66, 0.28], 2.0), 28);
  def(46, 'E_SHUT_COCK', [0.06, 0.2, 0.25], 0.5, 0, sc(C, 1.6), 29);
  def(47, 'E_HATCH', [0.3, 0.3, 0.3], 0.5, 0, sc([0.85, 0.93, 1.0], 1.1), 30);
  def(48, 'E_CAVITY', [0.2, 0.3, 0.35], 0.5, 0, sc([0.62, 0.93, 1.0], 4.2), 31, 1);
  def(49, 'E_SCREEN_C', [0.04, 0.12, 0.16], 0.4, 0, sc([0.18, 0.74, 0.92], 1.0));
  def(50, 'E_SCREEN_A', [0.16, 0.09, 0.03], 0.4, 0, sc([1.0, 0.58, 0.18], 1.0));
  def(51, 'E_FLOW', [0.06, 0.18, 0.22], 0.5, 0, sc(C, 2.0), 0, 1);
  def(52, 'E_FLOW_A', [0.2, 0.11, 0.04], 0.5, 0, sc(A, 2.0), 0, 1);
  def(53, 'E_BERTH', [0.25, 0.18, 0.1], 0.5, 0, sc([1.0, 0.76, 0.46], 0.75));
  def(54, 'E_FRAME', [0.25, 0.13, 0.04], 0.5, 0, sc(A, 2.2));
  def(55, 'E_CLAMP', [0.25, 0.13, 0.04], 0.5, 0, sc(A, 2.6), 0, 3);
  def(56, 'E_SCREEN_W', [0.2, 0.2, 0.2], 0.4, 0, sc([0.8, 0.9, 1.0], 1.0));
  def(57, 'E_SHIELD_CORE', [0.1, 0.3, 0.35], 0.5, 0, sc([0.4, 0.92, 1.0], 3.4), 26);
  def(60, 'T_SCREEN', [0.08, 0.30, 0.40], 0.3, 0, sc([0.14, 0.62, 0.82], 0.85), 0, 0, 0.42);
  def(61, 'T_ENERGY', [0.15, 0.50, 0.60], 0.3, 0, sc([0.30, 0.90, 1.0], 1.5), 25, 0, 0.50);
  def(62, 'T_GLASS', [0.50, 0.70, 0.80], 0.2, 0, [0, 0, 0], 0, 0, 0.20);
})();
const BAKE = { 20: 0.5, 21: 0.7, 22: 0.5, 23: 0.6, 24: 0.3, 25: 0.6, 26: 0.8, 35: 0.3, 36: 0.3, 37: 0.6, 38: 0.2, 39: 0.35, 40: 0.5, 41: 0.6, 42: 0.3, 43: 0.5, 45: 0.6, 46: 0.6, 47: 0.2, 48: 0.2, 49: 0.6, 50: 0.6, 51: 0.5, 52: 0.5, 53: 0.35, 54: 0.5, 55: 0.5, 56: 0.6 };
for (let i = 27; i <= 34; i++) PAL[i].bake = 0.3;
for (const k in BAKE) PAL[k].bake = BAKE[k];
const M = {};
PAL.forEach((p) => { if (p) M[p.name] = p.id; });
const PAL_BYTES = new Uint8Array(256 * 3 * 4);
PAL.forEach((p) => {
  if (!p) return;
  const o = p.id * 4;
  PAL_BYTES[o] = p.c[0] * 255; PAL_BYTES[o + 1] = p.c[1] * 255; PAL_BYTES[o + 2] = p.c[2] * 255; PAL_BYTES[o + 3] = p.rough * 255;
  const q = 1024 + o;
  PAL_BYTES[q] = clamp(p.e[0] / 6 * 255, 0, 255); PAL_BYTES[q + 1] = clamp(p.e[1] / 6 * 255, 0, 255); PAL_BYTES[q + 2] = clamp(p.e[2] / 6 * 255, 0, 255); PAL_BYTES[q + 3] = p.metal * 255;
  const r = 2048 + o;
  PAL_BYTES[r] = p.g * 8; PAL_BYTES[r + 1] = p.flow * 85; PAL_BYTES[r + 2] = p.a * 255; PAL_BYTES[r + 3] = 0;
});

/* ---------------- 体素网格 ---------------- */
class Vox {
  constructor(sx, sy, sz) {
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.d = new Uint8Array(sx * sy * sz);
    this.emis = [];
    this.light = null;
  }
  get(x, y, z) {
    if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return 0;
    return this.d[(y * this.sz + z) * this.sx + x];
  }
  set(x, y, z, m) {
    if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return;
    this.d[(y * this.sz + z) * this.sx + x] = m;
    if (m && PAL[m].e[0] + PAL[m].e[1] + PAL[m].e[2] > 0) this.emis.push(x, y, z, x + 1, y + 1, z + 1, m);
  }
  /* 半开区间 [x0,x1) × [y0,y1) × [z0,z1) */
  box(x0, y0, z0, x1, y1, z1, m) {
    if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
    if (y0 > y1) { const t = y0; y0 = y1; y1 = t; }
    if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
    x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0); z0 = Math.max(0, z0 | 0);
    x1 = Math.min(this.sx, x1 | 0); y1 = Math.min(this.sy, y1 | 0); z1 = Math.min(this.sz, z1 | 0);
    if (x0 >= x1 || y0 >= y1 || z0 >= z1) return;
    if (m && PAL[m].e[0] + PAL[m].e[1] + PAL[m].e[2] > 0) this.emis.push(x0, y0, z0, x1, y1, z1, m);
    const d = this.d, sx = this.sx, sz = this.sz;
    for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) d.fill(m, (y * sz + z) * sx + x0, (y * sz + z) * sx + x1);
  }
  /* 空心盒（壁厚 t） */
  shell(x0, y0, z0, x1, y1, z1, t, m) {
    this.box(x0, y0, z0, x1, y0 + t, z1, m); this.box(x0, y1 - t, z0, x1, y1, z1, m);
    this.box(x0, y0 + t, z0, x0 + t, y1 - t, z1, m); this.box(x1 - t, y0 + t, z0, x1, y1 - t, z1, m);
    this.box(x0 + t, y0 + t, z0, x1 - t, y1 - t, z0 + t, m); this.box(x0 + t, y0 + t, z1 - t, x1 - t, y1 - t, z1, m);
  }
  /* 沿 X 轴的实心圆柱 / 圆环 */
  cylX(x0, x1, cy, cz, r, m) { this.cyl(0, x0, x1, cy, cz, r, 0, m); }
  ringX(x0, x1, cy, cz, r0, r1, m) { this.cyl(0, x0, x1, cy, cz, r1, r0, m); }
  cylY(y0, y1, cx, cz, r, m) { this.cyl(1, y0, y1, cx, cz, r, 0, m); }
  ringY(y0, y1, cx, cz, r0, r1, m) { this.cyl(1, y0, y1, cx, cz, r1, r0, m); }
  cylZ(z0, z1, cx, cy, r, m) { this.cyl(2, z0, z1, cx, cy, r, 0, m); }
  ringZ(z0, z1, cx, cy, r0, r1, m) { this.cyl(2, z0, z1, cx, cy, r1, r0, m); }
  cyl(axis, a0, a1, c1, c2, r, r0, m) {
    if (a0 > a1) { const t = a0; a0 = a1; a1 = t; }
    const i0 = Math.floor(c1 - r), i1 = Math.ceil(c1 + r), j0 = Math.floor(c2 - r), j1 = Math.ceil(c2 + r);
    const r2 = r * r, r02 = r0 * r0;
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
      const di = i + 0.5 - c1, dj = j + 0.5 - c2, q = di * di + dj * dj;
      if (q >= r2 || q < r02) continue;
      if (axis === 0) this.box(a0, i, j, a1, i + 1, j + 1, m);
      else if (axis === 1) this.box(i, a0, j, i + 1, a1, j + 1, m);
      else this.box(i, j, a0, i + 1, j + 1, a1, m);
    }
  }
  sphere(cx, cy, cz, r, m) {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y < Math.ceil(cy + r); y++) for (let z = Math.floor(cz - r); z < Math.ceil(cz + r); z++) for (let x = Math.floor(cx - r); x < Math.ceil(cx + r); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, dz = z + 0.5 - cz;
      if (dx * dx + dy * dy + dz * dz < r2) this.set(x, y, z, m);
    }
  }
  /* 盒体，沿 axis 方向拉伸，截面为 2D 掩码函数 f(i,j)->bool，i/j 为另外两轴的体素坐标 */
  extrude(axis, a0, a1, i0, i1, j0, j1, f, m) {
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
      if (!f(i, j)) continue;
      if (axis === 0) this.box(a0, i, j, a1, i + 1, j + 1, m);
      else if (axis === 1) this.box(i, a0, j, i + 1, a1, j + 1, m);
      else this.box(i, j, a0, i + 1, j + 1, a1, m);
    }
  }
}

/* ---------------- 烘焙光场（发光体素向空气传播） ---------------- */
function bakeLight(vox, S, decay) {
  const sx = vox.sx, sy = vox.sy, sz = vox.sz, d = vox.d;
  const gx = Math.ceil(sx / S) + 2, gy = Math.ceil(sy / S) + 2, gz = Math.ceil(sz / S) + 2;
  const n = gx * gy * gz;
  const solid = new Uint8Array(n);
  const L = new Float32Array(n * 3);
  const cidx = (v, g) => clamp(Math.floor(v / S) + 1, 0, g - 1);
  for (let j = 0; j < gy; j++) for (let k = 0; k < gz; k++) for (let i = 0; i < gx; i++) {
    const x0 = (i - 1) * S, y0 = (j - 1) * S, z0 = (k - 1) * S;
    if (x0 < 0 || y0 < 0 || z0 < 0 || x0 + S > sx || y0 + S > sy || z0 + S > sz) continue;
    let all = 1;
    for (let y = y0; y < y0 + S && all; y++) for (let z = z0; z < z0 + S && all; z++) {
      const base = (y * sz + z) * sx + x0;
      for (let x = 0; x < S; x++) if (!d[base + x]) { all = 0; break; }
    }
    solid[(j * gz + k) * gx + i] = all;
  }
  const E = PAL.map((p) => (p ? (p.bake ? [p.e[0] * p.bake, p.e[1] * p.bake, p.e[2] * p.bake] : p.e) : null));
  const em = vox.emis;
  for (let q = 0; q < em.length; q += 7) {
    const e = E[em[q + 6]];
    for (let y = em[q + 1]; y < em[q + 4]; y++) for (let z = em[q + 2]; z < em[q + 5]; z++) for (let x = em[q]; x < em[q + 3]; x++) {
      for (let nb = 0; nb < 6; nb++) {
        const nx = x + (nb === 0 ? 1 : nb === 1 ? -1 : 0), ny = y + (nb === 2 ? 1 : nb === 3 ? -1 : 0), nz = z + (nb === 4 ? 1 : nb === 5 ? -1 : 0);
        if (vox.get(nx, ny, nz)) continue;
        const c = ((cidx(ny, gy) * gz + cidx(nz, gz)) * gx + cidx(nx, gx)) * 3;
        if (e[0] > L[c]) L[c] = e[0]; if (e[1] > L[c + 1]) L[c + 1] = e[1]; if (e[2] > L[c + 2]) L[c + 2] = e[2];
      }
    }
  }
  const QN = 1 << 22, QM = QN - 1;
  const q = new Int32Array(QN);
  const inq = new Uint8Array(n);
  let head = 0, tail = 0;
  for (let c = 0; c < n; c++) if (L[c * 3] + L[c * 3 + 1] + L[c * 3 + 2] > 0.02) { q[tail++] = c; inq[c] = 1; }
  const stx = 1, stz = gx, sty = gz * gx;
  while (head !== tail) {
    const c = q[head]; head = (head + 1) & QM; inq[c] = 0;
    const r = L[c * 3] * decay, g = L[c * 3 + 1] * decay, b = L[c * 3 + 2] * decay;
    if (r + g + b < 0.02) continue;
    const ci = c % gx, ck = ((c / gx) | 0) % gz, cj = (c / (gx * gz)) | 0;
    for (let nb = 0; nb < 6; nb++) {
      let o;
      if (nb === 0) { if (ci + 1 >= gx) continue; o = c + stx; }
      else if (nb === 1) { if (ci - 1 < 0) continue; o = c - stx; }
      else if (nb === 2) { if (cj + 1 >= gy) continue; o = c + sty; }
      else if (nb === 3) { if (cj - 1 < 0) continue; o = c - sty; }
      else if (nb === 4) { if (ck + 1 >= gz) continue; o = c + stz; }
      else { if (ck - 1 < 0) continue; o = c - stz; }
      if (solid[o]) continue;
      const o3 = o * 3;
      let ch = false;
      if (r > L[o3] + 0.004) { L[o3] = r; ch = true; }
      if (g > L[o3 + 1] + 0.004) { L[o3 + 1] = g; ch = true; }
      if (b > L[o3 + 2] + 0.004) { L[o3 + 2] = b; ch = true; }
      if (ch && !inq[o]) { q[tail] = o; tail = (tail + 1) & QM; inq[o] = 1; }
    }
  }
  // 向实心格扩散，避免表面顶点采样时变暗
  let Ls = L;
  for (let pass = 0; pass < 2; pass++) {
    const Ln = new Float32Array(Ls);
    for (let c = 0; c < n; c++) {
      if (!solid[c]) continue;
      const ci = c % gx, ck = ((c / gx) | 0) % gz, cj = (c / (gx * gz)) | 0;
      let r = 0, g = 0, b = 0, cnt = 0;
      if (ci + 1 < gx) { const o = (c + stx) * 3; if (!solid[c + stx]) { r += Ls[o]; g += Ls[o + 1]; b += Ls[o + 2]; cnt++; } }
      if (ci - 1 >= 0) { const o = (c - stx) * 3; if (!solid[c - stx]) { r += Ls[o]; g += Ls[o + 1]; b += Ls[o + 2]; cnt++; } }
      if (cj + 1 < gy) { const o = (c + sty) * 3; if (!solid[c + sty]) { r += Ls[o]; g += Ls[o + 1]; b += Ls[o + 2]; cnt++; } }
      if (cj - 1 >= 0) { const o = (c - sty) * 3; if (!solid[c - sty]) { r += Ls[o]; g += Ls[o + 1]; b += Ls[o + 2]; cnt++; } }
      if (ck + 1 < gz) { const o = (c + stz) * 3; if (!solid[c + stz]) { r += Ls[o]; g += Ls[o + 1]; b += Ls[o + 2]; cnt++; } }
      if (ck - 1 >= 0) { const o = (c - stz) * 3; if (!solid[c - stz]) { r += Ls[o]; g += Ls[o + 1]; b += Ls[o + 2]; cnt++; } }
      if (cnt) { Ln[c * 3] = r / cnt; Ln[c * 3 + 1] = g / cnt; Ln[c * 3 + 2] = b / cnt; }
    }
    Ls = Ln;
  }
  vox.light = { S, gx, gy, gz, L: Ls };
}

/* ---------------- 网格化 ---------------- */
const DIRS = [
  { d: 0, s: 1, u: 1, v: 2 }, { d: 0, s: -1, u: 2, v: 1 },
  { d: 1, s: 1, u: 2, v: 0 }, { d: 1, s: -1, u: 0, v: 2 },
  { d: 2, s: 1, u: 0, v: 1 }, { d: 2, s: -1, u: 1, v: 0 },
];
function meshVox(vox, opt) {
  opt = opt || {};
  const sx = vox.sx, sy = vox.sy, sz = vox.sz, d = vox.d;
  const zone = (opt.zone | 0) & 3;
  const LT = opt.light ? vox.light : null;
  const frag = opt.frag || null, fid = opt.fid | 0;
  const occ = opt.occ || null;
  const heatC = opt.heatCenter || null;
  const ofs = opt.offset || [0, 0, 0];
  const ci = (frag && opt.chunkInfo) ? opt.chunkInfo : null;
  const CH = 32, P = CH + 2, PP = P * P;
  const loc = new Uint8Array(PP * P);
  const loc2 = frag ? new Uint8Array(PP * P) : null;
  const locO = (frag || occ) ? new Uint8Array(PP * P) : loc;
  const mask = new Int32Array(CH * CH);
  const st = [1, PP, P];
  const org = [0, 0, 0], dim = [0, 0, 0];
  let cap = 1 << 15, buf = new ArrayBuffer(cap * 24), i16 = new Int16Array(buf), u8 = new Uint8Array(buf), nv = 0;
  let icap = cap * 6 / 4, idx = new Uint32Array(icap), ni = 0;
  const ltmp = [0, 0, 0];
  const sampleLight = (px, py, pz) => {
    const L = LT.L, gx = LT.gx, gy = LT.gy, gz = LT.gz, S = LT.S;
    const fx = clamp(px / S + 0.5, 0, gx - 1.001), fy = clamp(py / S + 0.5, 0, gy - 1.001), fz = clamp(pz / S + 0.5, 0, gz - 1.001);
    const x0 = fx | 0, y0 = fy | 0, z0 = fz | 0, tx = fx - x0, ty = fy - y0, tz = fz - z0;
    const a = (y0 * gz + z0) * gx + x0, b = a + 1, c = a + gx, e = c + 1, f = a + gz * gx, g = f + 1, h = f + gx, k = h + 1;
    for (let ch = 0; ch < 3; ch++) {
      const v = lerp(lerp(lerp(L[a * 3 + ch], L[b * 3 + ch], tx), lerp(L[c * 3 + ch], L[e * 3 + ch], tx), ty),
        lerp(lerp(L[f * 3 + ch], L[g * 3 + ch], tx), lerp(L[h * 3 + ch], L[k * 3 + ch], tx), ty), tz);
      ltmp[ch] = v;
    }
  };
  const pos = [0, 0, 0];
  const pushVert = (dirIdx, ao, hot, edges, m, uu, vv, w, h) => {
    if (nv >= cap) {
      cap *= 2; const nb = new ArrayBuffer(cap * 24); new Uint8Array(nb).set(u8); buf = nb; i16 = new Int16Array(buf); u8 = new Uint8Array(buf);
      icap = cap * 6 / 4; const nidx = new Uint32Array(icap); nidx.set(idx); idx = nidx;
    }
    const o = nv * 12;
    i16[o] = pos[0] + ofs[0]; i16[o + 1] = pos[1] + ofs[1]; i16[o + 2] = pos[2] + ofs[2]; i16[o + 3] = w;
    i16[o + 4] = uu; i16[o + 5] = vv; i16[o + 6] = h; i16[o + 7] = 0;
    const q = nv * 24 + 16;
    u8[q] = dirIdx; u8[q + 1] = ao | (zone << 2) | (hot << 4); u8[q + 2] = edges; u8[q + 3] = m;
    let lr = 0, lg = 0, lb = 0;
    if (LT) { sampleLight(pos[0] + DIRS[dirIdx].s * (DIRS[dirIdx].d === 0 ? 0.5 : 0), pos[1] + (DIRS[dirIdx].d === 1 ? DIRS[dirIdx].s * 0.5 : 0), pos[2] + (DIRS[dirIdx].d === 2 ? DIRS[dirIdx].s * 0.5 : 0)); lr = Math.min(255, ltmp[0] * 64); lg = Math.min(255, ltmp[1] * 64); lb = Math.min(255, ltmp[2] * 64); }
    let hd = 0;
    if (heatC) hd = Math.min(255, Math.round(Math.hypot(pos[0] - heatC[0], pos[1] - heatC[1], pos[2] - heatC[2])));
    u8[q + 4] = lr; u8[q + 5] = lg; u8[q + 6] = lb; u8[q + 7] = hd;
    nv++;
  };
  /* 块状态（仅非碎块网格）：0 全空，1 有空有实，2 全实。整块为空直接跳过；
     整块及其六个邻块都全实则内部没有任何表面，同样跳过 */
  const u32 = (!frag && sx % 4 === 0 && d.byteOffset % 4 === 0) ? new Uint32Array(d.buffer, d.byteOffset, d.length >> 2) : null;
  const cst = new Uint8Array(64 * 64 * 64);
  const ncx = Math.ceil(sx / CH), ncy = Math.ceil(sy / CH), ncz = Math.ceil(sz / CH);
  const chunkState = (ix, iy, iz) => {
    if (ix < 0 || iy < 0 || iz < 0 || ix >= ncx || iy >= ncy || iz >= ncz) return 0;
    const id = (iy * ncz + iz) * ncx + ix;
    if (cst[id]) return cst[id];
    const x0 = ix * CH, y0 = iy * CH, z0 = iz * CH, x1 = Math.min(sx, x0 + CH), y1 = Math.min(sy, y0 + CH), z1 = Math.min(sz, z0 + CH);
    let any = 0, all = 1;
    for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) {
      const base = (y * sz + z) * sx;
      if (u32) {
        const b4 = (base + x0) >> 2, n4 = (x1 - x0) >> 2;
        let ra = 0, rl = 1;
        for (let i = 0; i < n4; i++) { const w = u32[b4 + i]; if (w) ra = 1; if (w !== 0xFFFFFFFF) rl = 0; }
        if (ra) any = 1; if (!rl) all = 0;
      } else {
        for (let x = x0; x < x1; x++) { if (d[base + x]) any = 1; else all = 0; }
      }
      if (any && !all) { cst[id] = 1; return 1; }
    }
    return (cst[id] = any ? 2 : 0);
  };
  for (let cy0 = 0; cy0 < sy; cy0 += CH) for (let cz0 = 0; cz0 < sz; cz0 += CH) for (let cx0 = 0; cx0 < sx; cx0 += CH) {
    if (!frag) {
      const ix = cx0 / CH, iy = cy0 / CH, iz = cz0 / CH, st0 = chunkState(ix, iy, iz);
      if (st0 === 0) continue;
      if (st0 === 2 && chunkState(ix + 1, iy, iz) === 2 && chunkState(ix - 1, iy, iz) === 2 && chunkState(ix, iy + 1, iz) === 2 && chunkState(ix, iy - 1, iz) === 2
        && chunkState(ix, iy, iz + 1) === 2 && chunkState(ix, iy, iz - 1) === 2) continue;
    }
    if (ci) {
      const ix = cx0 / CH, iy = cy0 / CH, iz = cz0 / CH, bit = 1 << fid;
      const idx = (iy * ci.nc[2] + iz) * ci.nc[0] + ix;
      if (!(ci.pres[idx] & bit)) continue;
      if (ci.full[idx] & bit) {
        let deep = true;
        for (let nb = 0; nb < 6 && deep; nb++) {
          const jx = ix + (nb === 0 ? 1 : nb === 1 ? -1 : 0), jy = iy + (nb === 2 ? 1 : nb === 3 ? -1 : 0), jz = iz + (nb === 4 ? 1 : nb === 5 ? -1 : 0);
          if (jx < 0 || jy < 0 || jz < 0 || jx >= ci.nc[0] || jy >= ci.nc[1] || jz >= ci.nc[2]) { deep = false; break; }
          if (!(ci.full[(jy * ci.nc[2] + jz) * ci.nc[0] + jx] & bit)) deep = false;
        }
        if (deep) continue;
      }
    }
    org[0] = cx0; org[1] = cy0; org[2] = cz0;
    dim[0] = Math.min(CH, sx - cx0); dim[1] = Math.min(CH, sy - cy0); dim[2] = Math.min(CH, sz - cz0);
    let zeros = 0, nonzeros = 0;
    for (let ly = -1; ly <= CH; ly++) {
      const y = cy0 + ly, yb = (ly + 1) * PP;
      for (let lz = -1; lz <= CH; lz++) {
        const z = cz0 + lz, zb = yb + (lz + 1) * P + 1;
        if (y < 0 || y >= sy || z < 0 || z >= sz) { for (let lx = 0; lx < P; lx++) { loc[zb + lx] = 0; locO[zb + lx] = 0; if (loc2) loc2[zb + lx] = 0; } continue; }
        const base = (y * sz + z) * sx;
        for (let lx = -1; lx <= CH; lx++) {
          const x = cx0 + lx;
          let v = 0, f = 0, o = 0;
          if (x >= 0 && x < sx) { v = d[base + x]; f = frag ? frag[base + x] : 0; o = occ ? occ[base + x] : v; if (frag && f !== fid) { v = 0; o = 0; } }
          loc[zb + lx] = v; locO[zb + lx] = o; if (loc2) loc2[zb + lx] = f;
          if (lx >= 0 && lx < dim[0] && ly >= 0 && ly < dim[1] && lz >= 0 && lz < dim[2]) { if (o) nonzeros++; else zeros++; }
        }
      }
    }
    if (nonzeros === 0 || (zeros === 0 && !frag)) continue;
    for (let di = 0; di < 6; di++) {
      const D = DIRS[di], sd = D.s * st[D.d], su = st[D.u], sv = st[D.v];
      const nd = dim[D.d], nu = dim[D.u], nv2 = dim[D.v];
      const base0 = (D.d === 0 ? 1 : D.d === 1 ? PP : P) + (D.u === 0 ? 1 : D.u === 1 ? PP : P) + (D.v === 0 ? 1 : D.v === 1 ? PP : P);
      for (let i = 0; i < nd; i++) {
        let any = false;
        const plane = org[D.d] + i + (D.s > 0 ? 1 : 0);
        for (let b = 0; b < nv2; b++) for (let a = 0; a < nu; a++) {
          const c = base0 + i * st[D.d] + a * su + b * sv;
          const m = loc[c];
          let k = 0;
          if (m) {
            const nb = c + sd;
            if (!locO[nb]) {
              const s1 = locO[nb - su] ? 1 : 0, s2 = locO[nb + su] ? 1 : 0, s3 = locO[nb - sv] ? 1 : 0, s4 = locO[nb + sv] ? 1 : 0;
              const c1 = locO[nb - su - sv] ? 1 : 0, c2 = locO[nb + su - sv] ? 1 : 0, c3 = locO[nb + su + sv] ? 1 : 0, c4 = locO[nb - su + sv] ? 1 : 0;
              const a0 = (s1 && s3) ? 0 : 3 - (s1 + s3 + c1), a1 = (s2 && s3) ? 0 : 3 - (s2 + s3 + c2);
              const a2 = (s2 && s4) ? 0 : 3 - (s2 + s4 + c3), a3 = (s1 && s4) ? 0 : 3 - (s1 + s4 + c4);
              const e = (locO[c - su] ? 0 : 1) | (locO[c + su] ? 0 : 2) | (locO[c - sv] ? 0 : 4) | (locO[c + sv] ? 0 : 8);
              const hot = (loc2 && loc2[nb] !== 0 && loc2[nb] !== fid) ? 1 : 0;
              k = m | (a0 << 8) | (a1 << 10) | (a2 << 12) | (a3 << 14) | (e << 16) | (hot << 20);
              if (LT) {
                pos[D.d] = plane; pos[D.u] = org[D.u] + a + 0.5; pos[D.v] = org[D.v] + b + 0.5;
                sampleLight(pos[0] + (D.d === 0 ? D.s * 0.5 : 0), pos[1] + (D.d === 1 ? D.s * 0.5 : 0), pos[2] + (D.d === 2 ? D.s * 0.5 : 0));
                const lq = (Math.min(7, (ltmp[0] * 4) | 0)) | (Math.min(7, (ltmp[1] * 4) | 0) << 3) | (Math.min(7, (ltmp[2] * 4) | 0) << 6);
                k |= lq << 21;
              }
              any = true;
            }
          }
          mask[b * nu + a] = k;
        }
        if (!any) continue;
        for (let b = 0; b < nv2; b++) for (let a = 0; a < nu;) {
          const k = mask[b * nu + a];
          if (!k) { a++; continue; }
          let w = 1; while (a + w < nu && mask[b * nu + a + w] === k) w++;
          let h = 1;
          outer: while (b + h < nv2) { for (let j = 0; j < w; j++) if (mask[(b + h) * nu + a + j] !== k) break outer; h++; }
          for (let hh = 0; hh < h; hh++) for (let j = 0; j < w; j++) mask[(b + hh) * nu + a + j] = 0;
          const m = k & 255, ao = (k >> 8) & 255, edges = (k >> 16) & 15, hot = (k >> 20) & 1;
          const v0 = nv;
          pos[D.d] = plane;
          pos[D.u] = org[D.u] + a; pos[D.v] = org[D.v] + b; pushVert(di, ao & 3, hot, edges, m, 0, 0, w, h);
          pos[D.u] = org[D.u] + a + w; pos[D.v] = org[D.v] + b; pushVert(di, (ao >> 2) & 3, hot, edges, m, w, 0, w, h);
          pos[D.u] = org[D.u] + a + w; pos[D.v] = org[D.v] + b + h; pushVert(di, (ao >> 4) & 3, hot, edges, m, w, h, w, h);
          pos[D.u] = org[D.u] + a; pos[D.v] = org[D.v] + b + h; pushVert(di, (ao >> 6) & 3, hot, edges, m, 0, h, w, h);
          const a00 = ao & 3, a10 = (ao >> 2) & 3, a11 = (ao >> 4) & 3, a01 = (ao >> 6) & 3;
          if (ni + 6 > idx.length) { icap *= 2; const nidx = new Uint32Array(icap); nidx.set(idx); idx = nidx; }
          if (a00 + a11 >= a10 + a01) { idx[ni++] = v0; idx[ni++] = v0 + 1; idx[ni++] = v0 + 2; idx[ni++] = v0; idx[ni++] = v0 + 2; idx[ni++] = v0 + 3; }
          else { idx[ni++] = v0; idx[ni++] = v0 + 1; idx[ni++] = v0 + 3; idx[ni++] = v0 + 1; idx[ni++] = v0 + 2; idx[ni++] = v0 + 3; }
          a += w;
        }
      }
    }
  }
  return { vbuf: buf.slice(0, nv * 24), ibuf: idx.slice(0, ni), nv, ni, sx, sy, sz };
}
SF.Vox = Vox; SF.PAL = PAL; SF.M = M; SF.PAL_BYTES = PAL_BYTES; SF.bakeLight = bakeLight; SF.meshVox = meshVox;
