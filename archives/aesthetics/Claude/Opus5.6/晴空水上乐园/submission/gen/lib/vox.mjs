// 体素画布：Grid（稀疏大世界）与 Model（小模型）共用同一套形状函数。
// 所有坐标以米为单位，自动落到体素网格上；材质编号见 shared/palette.js
import { clamp } from './math.mjs';

export const packN = (x, y, z) => { // 八面体编码的平滑法线，0 表示没有
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / s, v = z / s;
  if (y < 0) { const a = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1), b = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = a; v = b; }
  return (clamp(Math.round(u * 127) + 128, 1, 255) << 8) | clamp(Math.round(v * 127) + 128, 1, 255);
};

class Vox {
  // 米 → 体素下标
  i(v) { return Math.round(v / this.vs); }
  box(x0, y0, z0, x1, y1, z1, m) {
    const a = this.i(Math.min(x0, x1)), b = this.i(Math.max(x0, x1)), c = this.i(Math.min(y0, y1)), d = this.i(Math.max(y0, y1)), e = this.i(Math.min(z0, z1)), f = this.i(Math.max(z0, z1));
    const fn = typeof m === 'function';
    for (let z = e; z < f; z++) for (let y = c; y < d; y++) for (let x = a; x < b; x++) { const q = fn ? m(x, y, z) : m; if (q !== null && q !== undefined) this.set(x, y, z, q); }
    return this;
  }
  // 空心盒（墙厚 t）
  shell(x0, y0, z0, x1, y1, z1, t, m, { top = true, bottom = true } = {}) {
    this.box(x0, y0, z0, x1, y1, z0 + t, m); this.box(x0, y0, z1 - t, x1, y1, z1, m); this.box(x0, y0, z0, x0 + t, y1, z1, m); this.box(x1 - t, y0, z0, x1, y1, z1, m);
    if (top) this.box(x0, y1 - t, z0, x1, y1, z1, m); if (bottom) this.box(x0, y0, z0, x1, y0 + t, z1, m); return this;
  }
  // 通用填充：fn(x,y,z)（米，体素中心）→ 材质 / 0 清空 / null 不动；可返回 [mat, nx,ny,nz]
  fill(x0, y0, z0, x1, y1, z1, fn) {
    const s = this.vs, a = Math.floor(x0 / s), b = Math.ceil(x1 / s), c = Math.floor(y0 / s), d = Math.ceil(y1 / s), e = Math.floor(z0 / s), f = Math.ceil(z1 / s);
    for (let z = e; z < f; z++) for (let y = c; y < d; y++) for (let x = a; x < b; x++) {
      const q = fn((x + 0.5) * s, (y + 0.5) * s, (z + 0.5) * s, x, y, z); if (q === null || q === undefined) continue;
      if (typeof q === 'number') this.set(x, y, z, q); else this.setN(x, y, z, q[0], packN(q[1], q[2], q[3]));
    }
    return this;
  }
  cyl(cx, cz, r, y0, y1, m, { r0 = 0, nrm = false } = {}) {
    const fn = typeof m === 'function';
    return this.fill(cx - r, y0, cz - r, cx + r, y1, cz + r, (x, y, z, i, j, k) => { const d = Math.hypot(x - cx, z - cz); if (d >= r || d < r0) return null; const q = fn ? m(x, y, z, i, j, k) : m; return nrm && q ? [q, (x - cx) / d, 0, (z - cz) / d] : q; });
  }
  cylX(cy, cz, r, x0, x1, m, { r0 = 0, nrm = false } = {}) { const fn = typeof m === 'function'; return this.fill(x0, cy - r, cz - r, x1, cy + r, cz + r, (x, y, z, i, j, k) => { const d = Math.hypot(y - cy, z - cz); if (d >= r || d < r0) return null; const q = fn ? m(x, y, z, i, j, k) : m; return nrm && q ? [q, 0, (y - cy) / d, (z - cz) / d] : q; }); }
  cylZ(cx, cy, r, z0, z1, m, { r0 = 0, nrm = false } = {}) { const fn = typeof m === 'function'; return this.fill(cx - r, cy - r, z0, cx + r, cy + r, z1, (x, y, z, i, j, k) => { const d = Math.hypot(x - cx, y - cy); if (d >= r || d < r0) return null; const q = fn ? m(x, y, z, i, j, k) : m; return nrm && q ? [q, (x - cx) / d, (y - cy) / d, 0] : q; }); }
  ellipsoid(cx, cy, cz, rx, ry, rz, m, { nrm = false, hollow = 0, y0 = -1e9, y1 = 1e9 } = {}) {
    const fn = typeof m === 'function';
    return this.fill(cx - rx, Math.max(cy - ry, y0), cz - rz, cx + rx, Math.min(cy + ry, y1), cz + rz, (x, y, z, i, j, k) => {
      const u = (x - cx) / rx, v = (y - cy) / ry, w = (z - cz) / rz, d = Math.sqrt(u * u + v * v + w * w); if (d >= 1 || d < hollow) return null;
      const q = fn ? m(x, y, z, i, j, k) : m; if (!nrm || !q) return q; const nx = u / rx, ny = v / ry, nz = w / rz, l = Math.hypot(nx, ny, nz) || 1; return [q, nx / l, ny / l, nz / l];
    });
  }
  sphere(cx, cy, cz, r, m, o) { return this.ellipsoid(cx, cy, cz, r, r, r, m, o); }
  // 任意方向的杆
  rod(p, q, r, m, { nrm = false, square = false } = {}) {
    const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], L2 = dx * dx + dy * dy + dz * dz || 1, fn = typeof m === 'function';
    return this.fill(Math.min(p[0], q[0]) - r, Math.min(p[1], q[1]) - r, Math.min(p[2], q[2]) - r, Math.max(p[0], q[0]) + r, Math.max(p[1], q[1]) + r, Math.max(p[2], q[2]) + r, (x, y, z, i, j, k) => {
      const t = clamp(((x - p[0]) * dx + (y - p[1]) * dy + (z - p[2]) * dz) / L2, 0, 1), a = x - p[0] - dx * t, b = y - p[1] - dy * t, c = z - p[2] - dz * t;
      const d = square ? Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) : Math.hypot(a, b, c); if (d >= r) return null; const v = fn ? m(t, x, y, z, i, j, k) : m; return nrm && v && d > 1e-6 ? [v, a / d, b / d, c / d] : v;
    });
  }
  // 细线（一体素粗，沿最长轴步进）
  line(p, q, m) {
    const a = [this.i(p[0]), this.i(p[1]), this.i(p[2])], b = [this.i(q[0]), this.i(q[1]), this.i(q[2])], n = Math.max(1, Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]));
    for (let i = 0; i <= n; i++) this.set(Math.round(a[0] + (b[0] - a[0]) * i / n), Math.round(a[1] + (b[1] - a[1]) * i / n), Math.round(a[2] + (b[2] - a[2]) * i / n), m); return this;
  }
  // 位图贴到面上：bm={w,h,get(x,y)}; o=左上角（米）; u,v 为体素步进向量（v 朝下）
  stamp(bm, o, u, v, fg, { bg = null, thick = 1, n = [0, 0, 0], px = 1 } = {}) {
    const a = [this.i(o[0]), this.i(o[1]), this.i(o[2])];
    for (let y = 0; y < bm.h * px; y++) for (let x = 0; x < bm.w * px; x++) {
      const c = bm.get(Math.floor(x / px), Math.floor(y / px)), m = typeof fg === 'function' ? fg(c, x, y) : (c ? fg : bg); if (m === null || m === undefined) continue;
      for (let t = 0; t < thick; t++) this.set(a[0] + u[0] * x + v[0] * y + n[0] * t, a[1] + u[1] * x + v[1] * y + n[1] * t, a[2] + u[2] * x + v[2] * y + n[2] * t, m);
    } return this;
  }
}

const CS = 16;
export class Grid extends Vox {
  constructor({ vs, min, max, cap = 40000, solidBelow = 0 }) {
    super(); this.vs = vs; const f = v => Math.floor(Math.round(v / vs) / CS) * CS, c = v => Math.ceil(Math.round(v / vs) / CS) * CS;
    this.o = min.map(f); this.e = max.map(c); this.n = this.e.map((v, k) => (v - this.o[k]) / CS);
    this.table = new Int32Array(new SharedArrayBuffer(this.n[0] * this.n[1] * this.n[2] * 4)).fill(-1);
    this.cap = cap; this.count = 0; this.sb = new SharedArrayBuffer(cap * 4096 * 2); this.data = new Uint16Array(this.sb); this.sbn = new SharedArrayBuffer(cap * 4096 * 2); this.nrm = new Uint16Array(this.sbn); this.solid = solidBelow;
  }
  static view(d) { const g = Object.create(Grid.prototype); Object.assign(g, d); g.data = new Uint16Array(d.sb); g.nrm = new Uint16Array(d.sbn); g.table = new Int32Array(d.tb); return g; }
  share() { return { vs: this.vs, o: this.o, e: this.e, n: this.n, cap: this.cap, count: this.count, sb: this.sb, sbn: this.sbn, tb: this.table.buffer, solid: this.solid }; }
  ci(x, y, z) { const a = (x - this.o[0]) >> 4, b = (y - this.o[1]) >> 4, c = (z - this.o[2]) >> 4; if (x < this.o[0] || y < this.o[1] || z < this.o[2] || a >= this.n[0] || b >= this.n[1] || c >= this.n[2]) return -1; return a + this.n[0] * (b + this.n[1] * c); }
  get(x, y, z) { const i = this.ci(x, y, z); if (i < 0) return y < this.o[1] ? this.solid : 0; const c = this.table[i]; if (c < 0) return c === -2 ? this.solid : 0; return this.data[c * 4096 + (((x - this.o[0]) & 15) | (((y - this.o[1]) & 15) << 4) | (((z - this.o[2]) & 15) << 8))]; }
  getN(x, y, z) { const i = this.ci(x, y, z); if (i < 0) return 0; const c = this.table[i]; if (c < 0) return 0; return this.nrm[c * 4096 + (((x - this.o[0]) & 15) | (((y - this.o[1]) & 15) << 4) | (((z - this.o[2]) & 15) << 8))]; }
  setN(x, y, z, m, n) {
    const i = this.ci(x, y, z); if (i < 0) return; let c = this.table[i];
    if (c < 0) { if (m === 0 && c === -1) return; if (this.count >= this.cap) throw new Error('chunk pool full'); const was = c; c = this.table[i] = this.count++; if (was === -2) this.data.fill(this.solid, c * 4096, c * 4096 + 4096); }
    const k = c * 4096 + (((x - this.o[0]) & 15) | (((y - this.o[1]) & 15) << 4) | (((z - this.o[2]) & 15) << 8)); this.data[k] = m; this.nrm[k] = n;
  }
  set(x, y, z, m) { this.setN(x, y, z, m, 0); }
  at(x, y, z) { const s = this.vs; return this.get(Math.floor(x / s), Math.floor(y / s), Math.floor(z / s)); }
}

export class Model extends Vox {
  constructor(vs, min, max) { super(); this.vs = vs; this.o = min.map(v => Math.floor(v / vs)); this.e = max.map(v => Math.ceil(v / vs)); this.d = this.e.map((v, k) => v - this.o[k]); const n = this.d[0] * this.d[1] * this.d[2]; this.data = new Uint16Array(n); this.nrm = new Uint16Array(n); }
  k(x, y, z) { x -= this.o[0]; y -= this.o[1]; z -= this.o[2]; return x < 0 || y < 0 || z < 0 || x >= this.d[0] || y >= this.d[1] || z >= this.d[2] ? -1 : x + this.d[0] * (y + this.d[1] * z); }
  get(x, y, z) { const k = this.k(x, y, z); return k < 0 ? 0 : this.data[k]; }
  getN(x, y, z) { const k = this.k(x, y, z); return k < 0 ? 0 : this.nrm[k]; }
  setN(x, y, z, m, n) { const k = this.k(x, y, z); if (k >= 0) { this.data[k] = m; this.nrm[k] = n; } }
  set(x, y, z, m) { this.setN(x, y, z, m, 0); }
  // 把模型印进大世界（quarter 为绕 Y 的 90° 转数）
  stampTo(grid, px, py, pz, quarter = 0) {
    const bx = grid.i(px), by = grid.i(py), bz = grid.i(pz);
    for (let z = this.o[2]; z < this.e[2]; z++) for (let y = this.o[1]; y < this.e[1]; y++) for (let x = this.o[0]; x < this.e[0]; x++) {
      const m = this.get(x, y, z); if (!m) continue; let a = x, b = z; for (let q = 0; q < (quarter & 3); q++) { const t = a; a = b; b = -1 - t; }
      grid.set(bx + a, by + y, bz + b, m);
    }
  }
}
