// 网格构建器：把建筑构件写进可增长的类型化数组，支持变换栈、弯曲映射、实例化构件与“细节层”。
import { cross, norm } from './util.js';

/** 材质层编号，与 render/materials.js 的纹理数组一一对应 */
export const L = {
  ASHLAR: 0, MASONRY: 1, STONE: 2, PLASTER: 3, COPPER: 4, TERRA: 5, PLANK: 6, TIMBER: 7,
  COBBLE: 8, PAVING: 9, GRASS: 10, ROCK: 11, MARBLE: 12, IRON: 13, GOLD: 14, DOME: 15,
  FABRIC: 16, SOIL: 17, BARK: 18, MOSS: 19, STAINED: 20, GLASS: 21, CRYSTAL: 22, FLAT: 23, OLDSTONE: 24, ROPE: 25
};

export const ID = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export function mulM(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) {
    const a0 = a[r * 4], a1 = a[r * 4 + 1], a2 = a[r * 4 + 2], a3 = a[r * 4 + 3];
    o[r * 4] = a0 * b[0] + a1 * b[4] + a2 * b[8];
    o[r * 4 + 1] = a0 * b[1] + a1 * b[5] + a2 * b[9];
    o[r * 4 + 2] = a0 * b[2] + a1 * b[6] + a2 * b[10];
    o[r * 4 + 3] = a0 * b[3] + a1 * b[7] + a2 * b[11] + a3;
  }
  return o;
}
export const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const S = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
export const RY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]; };
export const RX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]; };
export const RZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]; };
export const chain = (...ms) => ms.reduce((a, b) => mulM(a, b));
export const xf = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
/** 由三根轴和原点组成矩阵 */
export const basis = (x, y, z, o) => [x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2]];
/** 让 +Y 指向 d 的旋转 */
export function alignY(d, o = [0, 0, 0], roll = 0) {
  const y = norm(d); const ref = Math.abs(y[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  const x = norm(cross(ref, y)), z = cross(x, y);
  const m = basis(x, y, z, o);
  return roll ? mulM(m, RY(roll)) : m;
}

export class Buf {
  constructor(cv = 4096) {
    this.nv = 0; this.ni = 0; this.cv = cv; this.ci = cv * 2;
    this.pos = new Float32Array(cv * 3); this.nrm = new Int8Array(cv * 4); this.uv = new Float32Array(cv * 2);
    this.col = new Uint8Array(cv * 4); this.mat = new Uint8Array(cv * 4); this.idx = new Uint32Array(this.ci);
  }
  growV() {
    const c = this.cv = this.cv * 2; const g = (A, n) => { const b = new A.constructor(c * n); b.set(A); return b; };
    this.pos = g(this.pos, 3); this.nrm = g(this.nrm, 4); this.uv = g(this.uv, 2); this.col = g(this.col, 4); this.mat = g(this.mat, 4);
  }
  growI() { this.ci *= 2; const b = new Uint32Array(this.ci); b.set(this.idx); this.idx = b; }
  tri(a, b, c) { if (this.ni + 3 > this.ci) this.growI(); const i = this.ni; this.idx[i] = a; this.idx[i + 1] = b; this.idx[i + 2] = c; this.ni = i + 3; }
  quad(a, b, c, d) { if (this.ni + 6 > this.ci) this.growI(); const i = this.ni, X = this.idx; X[i] = a; X[i + 1] = b; X[i + 2] = c; X[i + 3] = a; X[i + 4] = c; X[i + 5] = d; this.ni = i + 6; }
  finish() {
    if (!this.nv) return null;
    const p = this.pos; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (let i = 0, n = this.nv * 3; i < n; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]; let r2 = 0;
    for (let i = 0, n = this.nv * 3; i < n; i += 3) { const x = p[i] - c[0], y = p[i + 1] - c[1], z = p[i + 2] - c[2]; const d = x * x + y * y + z * z; if (d > r2) r2 = d; }
    return {
      nv: this.nv, ni: this.ni, sphere: [...c, Math.sqrt(r2)], box: [x0, y0, z0, x1, y1, z1],
      pos: this.pos.slice(0, this.nv * 3), nrm: this.nrm.slice(0, this.nv * 4), uv: this.uv.slice(0, this.nv * 2),
      col: this.col.slice(0, this.nv * 4), mat: this.mat.slice(0, this.nv * 4), idx: this.idx.slice(0, this.ni)
    };
  }
}

export class Geo {
  constructor() {
    this.bufs = { base: new Buf(1 << 14), fine: new Buf(1 << 12), leaf: new Buf(1 << 8), water: new Buf(1 << 8), falls: new Buf(1 << 8) };
    this.cur = this.bufs.base;
    this.m = ID(); this.nm = null; this.st = []; this.warp = null;
    this.layer = 0; this.c = [128, 128, 128]; this.par = [0, 0, 0]; this.wet = 0;
    this.uo = 0; this.vo = 0; this.inst = {}; this.data = {};
    this.uvRot = false; this.ca = 255;
  }
  // ---------------- 状态
  /** 材质：层、颜色倍率（1 = 原色，上限 2）、风化/苔藓、自发光、随风摆动 */
  mat(layer, tint = 1, weather = 0, glow = 0, sway = 0) {
    this.layer = layer;
    const t = typeof tint === 'number' ? [tint, tint, tint] : tint;
    this.c = [Math.min(255, t[0] * 128) | 0, Math.min(255, t[1] * 128) | 0, Math.min(255, t[2] * 128) | 0];
    this.par = [Math.min(255, weather * 255) | 0, Math.min(255, glow * 255) | 0, Math.min(255, sway * 255) | 0];
    this.wet = 0;
    return this;
  }
  /** 其后的顶点不受实例颜色影响（用于窗框、石构件等） */
  keep(on = true) { this.ca = on ? 0 : 255; return this; }
  fine(on = true) { this.cur = on ? this.bufs.fine : this.bufs.base; return this; }
  /** 在细节层里执行 */
  det(fn) { const c = this.cur; this.cur = this.bufs.fine; fn(); this.cur = c; return this; }
  push(m) { this.st.push(this.m, this.nm); this.m = mulM(this.m, m); this.nm = null; return this; }
  pop() { this.nm = this.st.pop(); this.m = this.st.pop(); return this; }
  /** 平移 + 绕 y 旋转后执行 fn */
  at(x, y, z, ry, fn, s = 1) {
    const c = Math.cos(ry) * s, k = Math.sin(ry) * s;
    this.push([c, 0, k, x, 0, s, 0, y, -k, 0, c, z]); fn(this); this.pop(); return this;
  }
  with(m, fn) { this.push(m); fn(this); this.pop(); return this; }
  bend(w, fn) { const o = this.warp; this.warp = w; fn(this); this.warp = o; return this; }
  _nm() {
    const m = this.m;
    return this.nm = [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8],
      m[9] * m[2] - m[10] * m[1], m[10] * m[0] - m[8] * m[2], m[8] * m[1] - m[9] * m[0],
      m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]];
  }
  // ---------------- 写顶点
  v(x, y, z, nx, ny, nz, u, v) {
    const B = this.cur; if (B.nv >= B.cv) B.growV();
    if (this.warp) { const w = this.warp(x, y, z, nx, ny, nz); x = w[0]; y = w[1]; z = w[2]; nx = w[3]; ny = w[4]; nz = w[5]; }
    const m = this.m, n = this.nm || this._nm(), i = B.nv++, i3 = i * 3, i4 = i * 4, i2 = i * 2;
    B.pos[i3] = m[0] * x + m[1] * y + m[2] * z + m[3];
    B.pos[i3 + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
    B.pos[i3 + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    const a = n[0] * nx + n[1] * ny + n[2] * nz, b = n[3] * nx + n[4] * ny + n[5] * nz, c = n[6] * nx + n[7] * ny + n[8] * nz;
    const l = 127 / (Math.sqrt(a * a + b * b + c * c) || 1);
    B.nrm[i4] = Math.round(a * l); B.nrm[i4 + 1] = Math.round(b * l); B.nrm[i4 + 2] = Math.round(c * l); B.nrm[i4 + 3] = this.wet;
    if (this.uvRot) { B.uv[i2] = v + this.uo; B.uv[i2 + 1] = u + this.vo; } else { B.uv[i2] = u + this.uo; B.uv[i2 + 1] = v + this.vo; }
    const C = this.c, p = this.par;
    B.col[i4] = C[0]; B.col[i4 + 1] = C[1]; B.col[i4 + 2] = C[2]; B.col[i4 + 3] = this.ca;
    B.mat[i4] = this.layer; B.mat[i4 + 1] = p[0]; B.mat[i4 + 2] = p[1]; B.mat[i4 + 3] = p[2];
    return i;
  }
  /** 四边形（数值版），自动法线与盒投影 UV（米制） */
  q(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
    const ux = cx - ax, uy = cy - ay, uz = cz - az, vx = dx - bx, vy = dy - by, vz = dz - bz;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l < 1e-10) return;
    nx /= l; ny /= l; nz /= l;
    const X = Math.abs(nx), Y = Math.abs(ny), Z = Math.abs(nz);
    let a, b, c, d;
    if (Y > X * 1.2 && Y > Z * 1.2) {
      a = this.v(ax, ay, az, nx, ny, nz, ax, az); b = this.v(bx, by, bz, nx, ny, nz, bx, bz); c = this.v(cx, cy, cz, nx, ny, nz, cx, cz); d = this.v(dx, dy, dz, nx, ny, nz, dx, dz);
    } else if (X > Z) {
      a = this.v(ax, ay, az, nx, ny, nz, az, ay); b = this.v(bx, by, bz, nx, ny, nz, bz, by); c = this.v(cx, cy, cz, nx, ny, nz, cz, cy); d = this.v(dx, dy, dz, nx, ny, nz, dz, dy);
    } else {
      a = this.v(ax, ay, az, nx, ny, nz, ax, ay); b = this.v(bx, by, bz, nx, ny, nz, bx, by); c = this.v(cx, cy, cz, nx, ny, nz, cx, cy); d = this.v(dx, dy, dz, nx, ny, nz, dx, dy);
    }
    this.cur.quad(a, b, c, d);
  }
  quad(a, b, c, d) { this.q(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]); }
  /** 四边形，UV 指定四角 */
  quadUV(a, b, c, d, ua, ub, uc, ud) {
    const n = cross([c[0] - a[0], c[1] - a[1], c[2] - a[2]], [d[0] - b[0], d[1] - b[1], d[2] - b[2]]);
    const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-10) return; const x = n[0] / l, y = n[1] / l, z = n[2] / l;
    this.cur.quad(this.v(a[0], a[1], a[2], x, y, z, ua[0], ua[1]), this.v(b[0], b[1], b[2], x, y, z, ub[0], ub[1]),
      this.v(c[0], c[1], c[2], x, y, z, uc[0], uc[1]), this.v(d[0], d[1], d[2], x, y, z, ud[0], ud[1]));
  }
  tri(a, b, c) {
    let n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-10) return; const x = n[0] / l, y = n[1] / l, z = n[2] / l;
    const X = Math.abs(x), Y = Math.abs(y), Z = Math.abs(z);
    const w = p => (Y > X * 1.2 && Y > Z * 1.2) ? this.v(p[0], p[1], p[2], x, y, z, p[0], p[2]) : X > Z ? this.v(p[0], p[1], p[2], x, y, z, p[2], p[1]) : this.v(p[0], p[1], p[2], x, y, z, p[0], p[1]);
    this.cur.tri(w(a), w(b), w(c));
  }
  /** 切到叶片 / 水面缓冲；fn 执行完恢复 */
  into(name, fn) { const c = this.cur; this.cur = this.bufs[name]; fn(this); this.cur = c; return this; }
  /** 叶片材质：图集层、颜色、透光、摆动 */
  leafMat(layer, tint = 1, trans = .8, sway = .3) { this.mat(layer, tint, trans, 0, sway); return this; }
  /** 叶片卡：中心 c，右 r，上 u（半宽 / 全高向量），统一法线 n */
  card(c, r, u, n, uv = [0, 0, 1, 1], swTop = null) {
    const p = [[c[0] - r[0], c[1] - r[1], c[2] - r[2]], [c[0] + r[0], c[1] + r[1], c[2] + r[2]]], w = this.par[2];
    const a = this.v(...p[0], ...n, uv[0], uv[1]), b = this.v(...p[1], ...n, uv[2], uv[1]); if (swTop !== null) this.par[2] = Math.min(255, swTop * 255) | 0;
    const d = this.v(p[1][0] + u[0], p[1][1] + u[1], p[1][2] + u[2], ...n, uv[2], uv[3]), e = this.v(p[0][0] + u[0], p[0][1] + u[1], p[0][2] + u[2], ...n, uv[0], uv[3]); this.par[2] = w; this.cur.quad(a, b, d, e);
  }
  /** 盒子。faces 位掩码：1 -x, 2 +x, 4 -y, 8 +y, 16 -z, 32 +z */
  box(x0, y0, z0, x1, y1, z1, faces = 63) {
    if (faces & 1) this.q(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
    if (faces & 2) this.q(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1);
    if (faces & 4) this.q(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
    if (faces & 8) this.q(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0);
    if (faces & 16) this.q(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0);
    if (faces & 32) this.q(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
  }
  /** 以底面中心定位的盒子 */
  cbox(cx, y, cz, w, h, d, faces = 63) { this.box(cx - w / 2, y, cz - d / 2, cx + w / 2, y + h, cz + d / 2, faces); }
  /** 倒角盒：上缘和竖棱带倒角，近看有受光的边 */
  bbox(x0, y0, z0, x1, y1, z1, b = 0.04, faces = 63) {
    b = Math.min(b, (x1 - x0) * 0.4, (y1 - y0) * 0.4, (z1 - z0) * 0.4);
    const X0 = x0 + b, X1 = x1 - b, Z0 = z0 + b, Z1 = z1 - b, Y1 = y1 - b;
    this.q(x0, y0, Z0, x0, y0, Z1, x0, Y1, Z1, x0, Y1, Z0); this.q(x1, y0, Z1, x1, y0, Z0, x1, Y1, Z0, x1, Y1, Z1);
    this.q(X1, y0, z0, X0, y0, z0, X0, Y1, z0, X1, Y1, z0); this.q(X0, y0, z1, X1, y0, z1, X1, Y1, z1, X0, Y1, z1);
    this.q(X0, y1, Z1, X1, y1, Z1, X1, y1, Z0, X0, y1, Z0);
    if (faces & 4) this.q(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
    this.q(x0, y0, Z1, X0, y0, z1, X0, Y1, z1, x0, Y1, Z1); this.q(X1, y0, z1, x1, y0, Z1, x1, Y1, Z1, X1, Y1, z1);
    this.q(x1, y0, Z0, X1, y0, z0, X1, Y1, z0, x1, Y1, Z0); this.q(X0, y0, z0, x0, y0, Z0, x0, Y1, Z0, X0, Y1, z0);
    this.q(x0, Y1, Z0, x0, Y1, Z1, X0, y1, Z1, X0, y1, Z0); this.q(x1, Y1, Z1, x1, Y1, Z0, X1, y1, Z0, X1, y1, Z1);
    this.q(X0, Y1, z1, X1, Y1, z1, X1, y1, Z1, X0, y1, Z1); this.q(X1, Y1, z0, X0, Y1, z0, X0, y1, Z0, X1, y1, Z0);
    this.tri([x0, Y1, Z1], [X0, Y1, z1], [X0, y1, Z1]); this.tri([X1, Y1, z1], [x1, Y1, Z1], [X1, y1, Z1]);
    this.tri([x1, Y1, Z0], [X1, Y1, z0], [X1, y1, Z0]); this.tri([X0, Y1, z0], [x0, Y1, Z0], [X0, y1, Z0]);
  }
  /** 放一个实例化构件。mx 为局部矩阵，会乘上当前变换；弯曲映射作用在原点与朝向上 */
  add(name, mx, tint = 1, seed = 0) {
    let m = mx;
    if (this.warp) {
      const o = this.warp(m[3], m[7], m[11], 1, 0, 0), e = this.warp(m[3], m[7], m[11], 0, 1, 0), f = this.warp(m[3], m[7], m[11], 0, 0, 1);
      const X = norm([o[3], o[4], o[5]]), Y = norm([e[3], e[4], e[5]]), Z = norm([f[3], f[4], f[5]]);
      m = mulM(basis(X, Y, Z, [o[0], o[1], o[2]]), [m[0], m[1], m[2], 0, m[4], m[5], m[6], 0, m[8], m[9], m[10], 0]);
    }
    m = mulM(this.m, m);
    const t = typeof tint === 'number' ? [tint, tint, tint] : tint;
    (this.inst[name] || (this.inst[name] = [])).push(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], t[0] * 0.5, t[1] * 0.5, t[2] * 0.5, seed);
    return this;
  }
  /** 简写：位置 + 绕 y 旋转 + 缩放 */
  put(name, x, y, z, ry = 0, s = 1, tint = 1, seed = 0) {
    const sx = Array.isArray(s) ? s : [s, s, s], c = Math.cos(ry), k = Math.sin(ry);
    return this.add(name, [c * sx[0], 0, k * sx[2], x, 0, sx[1], 0, y, -k * sx[0], 0, c * sx[2], z], tint, seed);
  }
  /** 当前变换下的世界坐标（含弯曲） */
  world(x, y, z) { if (this.warp) { const w = this.warp(x, y, z, 0, 1, 0); x = w[0]; y = w[1]; z = w[2]; } return xf(this.m, [x, y, z]); }
  finish(name) {
    const inst = {};
    for (const k in this.inst) inst[k] = new Float32Array(this.inst[k]);
    return { name, base: this.bufs.base.finish(), fine: this.bufs.fine.finish(), leaf: this.bufs.leaf.finish(), water: this.bufs.water.finish(), falls: this.bufs.falls.finish(), inst, data: this.data };
  }
}
/** 收集结果里所有可转移的缓冲区 */
export function transfers(parts) {
  const t = new Set();
  for (const p of parts) {
    for (const k of ['base', 'fine', 'leaf', 'water', 'falls']) if (p[k]) for (const a of ['pos', 'nrm', 'uv', 'col', 'mat', 'idx']) t.add(p[k][a].buffer);
    for (const k in p.inst) t.add(p.inst[k].buffer);
  }
  return [...t];
}
/** 柱面弯曲：x 沿弧长，z 沿半径外向；圆心在原点，角度 0 朝 +z */
export const bendCyl = (R, a0 = 0) => (x, y, z, nx, ny, nz) => {
  const a = a0 + x / R, s = Math.sin(a), c = Math.cos(a), r = R + z;
  return [r * s, y, r * c, nx * c + nz * s, ny, -nx * s + nz * c];
};
