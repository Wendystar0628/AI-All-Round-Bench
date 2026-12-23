// 几何建模器：把成千上万个小构件累积到一个合并网格里。
// 每个顶点带：位置、法线、颜色+部件号、材质参数、纹理坐标、随风摆动权重。
import * as THREE from '../../vendor/three.module.js';
import { Rng, TAU, hex, fbm3, v3, spline, clamp } from './util.js';

// 材质图样编号，与 shaders.js 里 surface() 的分支一一对应
export const PAT = {
  plain: 0, wood: 1, stone: 2, lacquer: 3, metal: 4, paper: 5, tatami: 6, crust: 7, tile: 8,
  atlas: 9, cloth: 10, bark: 11, fruit: 12, petal: 13, soil: 14, glow: 15, plaster: 16, moss: 17, floor: 18, glaze: 19,
};

const ICO = [];
function ico(level) {
  if (ICO[level]) return ICO[level];
  if (level === 0) {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v3.norm);
    const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    return (ICO[0] = { v, f });
  }
  const p = ico(level - 1), v = p.v.slice(), f = [], mid = new Map();
  const m = (a, b) => {
    const k = a < b ? a * 100000 + b : b * 100000 + a;
    let i = mid.get(k);
    if (i === undefined) { i = v.length; v.push(v3.norm(v3.add(v[a], v[b]))); mid.set(k, i); }
    return i;
  };
  for (const [a, b, c] of p.f) { const x = m(a, b), y = m(b, c), z = m(c, a); f.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); }
  return (ICO[level] = { v, f });
}

export class Batch {
  constructor(cap = 8192) {
    this.cv = cap; this.ci = cap * 2;
    this.pos = new Float32Array(cap * 3); this.nor = new Int8Array(cap * 4); this.col = new Uint8Array(cap * 4);
    this.aux = new Uint8Array(cap * 4); this.uv = new Float32Array(cap * 2); this.swy = new Uint8Array(cap * 4);
    this.idx = new Uint32Array(this.ci);
    this.n = 0; this.ni = 0; this.hasSway = false;
    this.M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; this.C = null; this.st = [];
    this.rng = new Rng(11); this.idc = 1; this.hold = 0;
    this.base = [1, 1, 1]; this.c = [1, 1, 1]; this.pat = 0; this.par = 0.3; this.emi = 0; this.line = 1; this.jit = 0.04;
    this.sw = 0; this.ph = 0; this.swf = null; this.uo = 0; this.vo = 0;
  }
  // ---- 变换 ----
  save() { this.st.push(this.M.slice()); return this; }
  restore() { this.M = this.st.pop(); this.C = null; return this; }
  T(x, y, z) { const m = this.M; m[3] += m[0] * x + m[1] * y + m[2] * z; m[7] += m[4] * x + m[5] * y + m[6] * z; m[11] += m[8] * x + m[9] * y + m[10] * z; return this; }
  R(ax, a) {
    const c = Math.cos(a), s = Math.sin(a), m = this.M, i = (ax + 1) % 3, j = (ax + 2) % 3;
    for (let r = 0; r < 3; r++) { const p = m[r * 4 + i], w = m[r * 4 + j]; m[r * 4 + i] = p * c + w * s; m[r * 4 + j] = -p * s + w * c; }
    this.C = null; return this;
  }
  RX(a) { return this.R(0, a); }
  RY(a) { return this.R(1, a); }
  RZ(a) { return this.R(2, a); }
  S(x, y = x, z = x) { const m = this.M; for (let r = 0; r < 3; r++) { m[r * 4] *= x; m[r * 4 + 1] *= y; m[r * 4 + 2] *= z; } this.C = null; return this; }
  // 让局部 y 轴指向 dir
  aim(dir) {
    const y = v3.norm(dir), h = Math.abs(y[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0];
    const x = v3.norm(v3.cross(h, y)), z = v3.cross(x, y);
    return this.basis(x, y, z);
  }
  basis(x, y, z) {
    const m = this.M, o = m.slice();
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) { const a = [x, y, z][k]; m[r * 4 + k] = o[r * 4] * a[0] + o[r * 4 + 1] * a[1] + o[r * 4 + 2] * a[2]; }
    this.C = null; return this;
  }
  at(x, y, z, ry, fn, s) { this.save().T(x, y, z); if (ry) this.RY(ry); if (s) this.S(s); fn(this); return this.restore(); }
  pt(p) { const m = this.M; return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]]; }
  // ---- 样式 ----
  mat(pat, color, o) {
    this.pat = pat; if (color) this.base = hex(color);
    this.par = 0.3; this.emi = 0; this.line = 1; this.jit = 0.04;
    if (o) { if (o.par !== undefined) this.par = o.par; if (o.emi !== undefined) this.emi = o.emi; if (o.line !== undefined) this.line = o.line; if (o.jit !== undefined) this.jit = o.jit; }
    return this;
  }
  // 摆动：w 为最大位移（米），swf 可按局部坐标给权重 0..1
  sway(w, ph = 0, swf = null) { this.sw = w; this.ph = ph; this.swf = swf; if (w) this.hasSway = true; return this; }
  one(fn) { this.begin(); this.hold++; fn(this); this.hold--; return this; }
  begin() {
    if (this.hold) return;
    this.idc++;
    const j = 1 + this.rng.s(this.jit), h = this.rng.s(this.jit * 0.5), b = this.base;
    this.c = [clamp(b[0] * (j + h)), clamp(b[1] * j), clamp(b[2] * (j - h))];
    this.uo = this.rng.r(50); this.vo = this.rng.r(50);
  }
  // ---- 顶点 ----
  growV() {
    const c = (this.cv *= 2);
    const g = (A, a, k) => { const n = new A(c * k); n.set(a); return n; };
    this.pos = g(Float32Array, this.pos, 3); this.nor = g(Int8Array, this.nor, 4); this.col = g(Uint8Array, this.col, 4);
    this.aux = g(Uint8Array, this.aux, 4); this.uv = g(Float32Array, this.uv, 2); this.swy = g(Uint8Array, this.swy, 4);
  }
  v(x, y, z, nx, ny, nz, u = 0, w = 0, col = null) {
    if (this.n >= this.cv) this.growV();
    const i = this.n++, m = this.M;
    if (!this.C) {
      const [a, b, c, , d, e, f, , g, h, k] = m;
      this.C = [e * k - f * h, f * g - d * k, d * h - e * g, c * h - b * k, a * k - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d];
      if (a * this.C[0] + b * this.C[1] + c * this.C[2] < 0) this.C = this.C.map((q) => -q);
    }
    const C = this.C;
    this.pos[i * 3] = m[0] * x + m[1] * y + m[2] * z + m[3];
    this.pos[i * 3 + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
    this.pos[i * 3 + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    const X = C[0] * nx + C[1] * ny + C[2] * nz, Y = C[3] * nx + C[4] * ny + C[5] * nz, Z = C[6] * nx + C[7] * ny + C[8] * nz;
    const l = 127 / (Math.hypot(X, Y, Z) || 1);
    this.nor[i * 4] = X * l; this.nor[i * 4 + 1] = Y * l; this.nor[i * 4 + 2] = Z * l;
    const q = col || this.c;
    this.col[i * 4] = clamp(q[0]) * 255; this.col[i * 4 + 1] = clamp(q[1]) * 255; this.col[i * 4 + 2] = clamp(q[2]) * 255;
    this.col[i * 4 + 3] = (this.idc * 73) % 251 + 2;
    this.aux[i * 4] = this.pat; this.aux[i * 4 + 1] = clamp(this.par) * 255; this.aux[i * 4 + 2] = clamp(this.emi) * 255; this.aux[i * 4 + 3] = clamp(this.line) * 255;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = w;
    if (this.sw) { this.swy[i * 4] = clamp(this.sw * (this.swf ? this.swf(x, y, z) : 1)) * 255; this.swy[i * 4 + 1] = (this.ph * 255) & 255; }
    return i;
  }
  t(a, b, c) {
    if (this.ni + 3 > this.ci) { this.ci *= 2; const n = new Uint32Array(this.ci); n.set(this.idx); this.idx = n; }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  q(a, b, c, d) { this.t(a, b, c); this.t(a, c, d); }
  // ---- 基本体 ----
  box(cx, cy, cz, w, h, d, bev = 0, grain = -1) {
    this.begin();
    const H = [w / 2, h / 2, d / 2], c = [cx, cy, cz];
    if (grain < 0) grain = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
    const b = Math.min(bev, H[0] * 0.9, H[1] * 0.9, H[2] * 0.9);
    const uvOf = (p, ax) => { const g = ax === grain ? (ax + 1) % 3 : grain; const o = 3 - ax - g; return [p[g] + this.uo, p[o] + this.vo]; };
    const V = (p, n, ax) => { const [u, w2] = uvOf(p, ax); return this.v(c[0] + p[0], c[1] + p[1], c[2] + p[2], n[0], n[1], n[2], u, w2); };
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const i = (ax + 1) % 3, j = (ax + 2) % 3, n = [0, 0, 0]; n[ax] = s;
      const P = (a, e) => { const p = [0, 0, 0]; p[ax] = s * H[ax]; p[i] = a * (H[i] - b); p[j] = e * (H[j] - b); return V(p, n, ax); };
      this.q(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1));
    }
    if (b > 0) {
      const K = 0.7071;
      for (let ax = 0; ax < 3; ax++) {
        const i = (ax + 1) % 3, j = (ax + 2) % 3;
        for (const a of [-1, 1]) for (const e of [-1, 1]) {
          const n = [0, 0, 0]; n[i] = a * K; n[j] = e * K;
          const P = (s, k) => { const p = [0, 0, 0]; p[ax] = s * (H[ax] - b); p[i] = a * (H[i] - (k ? b : 0)); p[j] = e * (H[j] - (k ? 0 : b)); return V(p, n, i); };
          this.q(P(-1, 0), P(1, 0), P(1, 1), P(-1, 1));
        }
      }
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
        const n = [x * 0.577, y * 0.577, z * 0.577];
        this.t(V([x * H[0], y * (H[1] - b), z * (H[2] - b)], n, 0), V([x * (H[0] - b), y * H[1], z * (H[2] - b)], n, 1), V([x * (H[0] - b), y * (H[1] - b), z * H[2]], n, 2));
      }
    }
    return this;
  }
  bb(x0, y0, z0, x1, y1, z1, bev = 0, grain = -1) { return this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, bev, grain); }
  rod(p0, p1, r0, r1 = r0, seg = 8, cap = true) {
    const d = v3.sub(p1, p0), L = v3.len(d);
    if (L < 1e-6) return this;
    this.begin();
    const y = v3.mul(d, 1 / L), h = Math.abs(y[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], x = v3.norm(v3.cross(h, y)), z = v3.cross(x, y), k = (r0 - r1) / L;
    let a0 = 0, b0 = 0;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU, c = Math.cos(a), s = Math.sin(a);
      const n = [x[0] * c + z[0] * s, x[1] * c + z[1] * s, x[2] * c + z[2] * s], nn = [n[0] + y[0] * k, n[1] + y[1] * k, n[2] + y[2] * k];
      const u = a * Math.max(r0, r1);
      const a1 = this.v(p0[0] + n[0] * r0, p0[1] + n[1] * r0, p0[2] + n[2] * r0, nn[0], nn[1], nn[2], this.uo, u + this.vo);
      const b1 = this.v(p1[0] + n[0] * r1, p1[1] + n[1] * r1, p1[2] + n[2] * r1, nn[0], nn[1], nn[2], this.uo + L, u + this.vo);
      if (i) this.q(a0, a1, b1, b0);
      a0 = a1; b0 = b1;
    }
    if (cap) for (const [p, r, s] of [[p0, r0, -1], [p1, r1, 1]]) {
      if (r < 1e-4) continue;
      const n = v3.mul(y, s), o = this.v(p[0], p[1], p[2], n[0], n[1], n[2], this.uo, this.vo);
      let q0 = 0;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * TAU, c = Math.cos(a) * r, e = Math.sin(a) * r;
        const q1 = this.v(p[0] + x[0] * c + z[0] * e, p[1] + x[1] * c + z[1] * e, p[2] + x[2] * c + z[2] * e, n[0], n[1], n[2], this.uo + c, this.vo + e);
        if (i) this.t(o, q0, q1);
        q0 = q1;
      }
    }
    return this;
  }
  cyl(x, y, z, r0, r1, h, seg = 16, cap = true) { return this.rod([x, y, z], [x, y + h, z], r0, r1, seg, cap); }
  // 沿折线的管；rad 可为数字或 t=>r；opt.flat=[a,b] 压扁截面
  tube(pts, rad, seg = 8, o = {}) {
    this.begin();
    const n = pts.length, R = typeof rad === 'function' ? rad : () => rad, fl = o.flat || [1, 1];
    let y = v3.norm(v3.sub(pts[1], pts[0])), h = o.up || (Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    let x = v3.norm(v3.cross(h, y)), L = 0, prev = null;
    const rings = [];
    for (let i = 0; i < n; i++) {
      const T = v3.norm(v3.sub(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]));
      x = v3.norm(v3.sub(x, v3.mul(T, v3.dot(x, T))));
      const z = v3.cross(x, T), t = i / (n - 1), r = R(t);
      if (i) L += v3.dist(pts[i], pts[i - 1]);
      const ring = [], dr = (R(Math.min(1, t + 0.02)) - R(Math.max(0, t - 0.02))) * -1.2 / ((v3.dist(pts[0], pts[n - 1]) * 0.04) || 1);
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * TAU, c = Math.cos(a) * fl[0], s = Math.sin(a) * fl[1], rr = o.wave ? r * o.wave(t, a) : r;
        const nx = Math.cos(a) / fl[0], nz = Math.sin(a) / fl[1], e = clamp(dr, -0.8, 0.8);
        ring.push(this.v(pts[i][0] + (x[0] * c + z[0] * s) * rr, pts[i][1] + (x[1] * c + z[1] * s) * rr, pts[i][2] + (x[2] * c + z[2] * s) * rr,
          x[0] * nx + z[0] * nz + T[0] * e, x[1] * nx + z[1] * nz + T[1] * e, x[2] * nx + z[2] * nz + T[2] * e, L + this.uo, a * r + this.vo, o.col ? o.col(t, a) : null));
      }
      if (prev) for (let k = 0; k < seg; k++) this.q(prev[k], prev[k + 1], ring[k + 1], ring[k]);
      prev = ring; rings.push(ring); y = T;
    }
    if (o.cap !== false) for (const [i, s] of [[0, -1], [n - 1, 1]]) {
      const T = v3.mul(v3.norm(v3.sub(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)])), s), r = R(i / (n - 1));
      if (r < 1e-4) continue;
      const c = this.v(...v3.mad(pts[i], T, r * (o.round ? 0.5 : 0)), ...T, this.uo, this.vo, o.col ? o.col(i / (n - 1), 0) : null);
      for (let k = 0; k < seg; k++) this.t(c, rings[i][k], rings[i][k + 1]);
    }
    return this;
  }
  // 绕 y 轴旋转体，prof=[[r,y],...]；夹角大处自动断开法线
  lathe(prof, seg = 24, o = {}) {
    this.begin();
    const n = prof.length, a0 = o.arc ? o.arc[0] : 0, a1 = o.arc ? o.arc[1] : TAU, sn = [];
    for (let i = 0; i < n - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; sn.push([dy / l, -dr / l]); }
    let len = 0;
    const cre = o.crease === undefined ? 0.75 : o.crease;
    for (let i = 0; i < n - 1; i++) {
      const nA = i > 0 && sn[i - 1][0] * sn[i][0] + sn[i - 1][1] * sn[i][1] > cre ? [sn[i][0] + sn[i - 1][0], sn[i][1] + sn[i - 1][1]] : sn[i];
      const nB = i < n - 2 && sn[i + 1][0] * sn[i][0] + sn[i + 1][1] * sn[i][1] > cre ? [sn[i][0] + sn[i + 1][0], sn[i][1] + sn[i + 1][1]] : sn[i];
      const l = Math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]);
      let p = 0, q = 0;
      for (let k = 0; k <= seg; k++) {
        const a = a0 + (a1 - a0) * (k / seg), c = Math.cos(a), s = Math.sin(a);
        const W = o.wave ? o.wave(a, prof[i]) : 1, W2 = o.wave ? o.wave(a, prof[i + 1]) : 1;
        const cA = o.col ? o.col(i / (n - 1), a, prof[i]) : null, cB = o.col ? o.col((i + 1) / (n - 1), a, prof[i + 1]) : null;
        const u = a * (o.ur || prof[i][0] || prof[i + 1][0]);
        const p1 = this.v(prof[i][0] * W * c, prof[i][1], prof[i][0] * W * s, nA[0] * c, nA[1], nA[0] * s, u + this.uo, len + this.vo, cA);
        const q1 = this.v(prof[i + 1][0] * W2 * c, prof[i + 1][1], prof[i + 1][0] * W2 * s, nB[0] * c, nB[1], nB[0] * s, u + this.uo, len + l + this.vo, cB);
        if (k) this.q(p, p1, q1, q);
        p = p1; q = q1;
      }
      len += l;
    }
    return this;
  }
  sph(x, y, z, rx, ry = rx, rz = rx, seg = 12, o = {}) {
    this.begin();
    const ns = Math.max(4, Math.round(seg * 0.6)), v0 = o.v0 || 0, v1 = o.v1 === undefined ? 1 : o.v1;
    let prev = null;
    for (let j = 0; j <= ns; j++) {
      const f = (v0 + (v1 - v0) * (j / ns)) * Math.PI, sy = Math.cos(f), sr = Math.sin(f), ring = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * TAU, X = sr * Math.cos(a), Z = sr * Math.sin(a);
        ring.push(this.v(x + X * rx, y + sy * ry, z + Z * rz, X / rx, sy / ry, Z / rz, a * rx + this.uo, f * ry + this.vo, o.col ? o.col(X, sy, Z) : null));
      }
      if (prev) for (let i = 0; i < seg; i++) this.q(prev[i], prev[i + 1], ring[i + 1], ring[i]);
      prev = ring;
    }
    return this;
  }
  // 石头：细分二十面体 + 噪声 + 随机削平面。block=true 时更像砌石
  rock(x, y, z, rx, ry, rz, seed = 1, o = {}) {
    this.begin();
    const { v, f } = ico(o.detail === undefined ? 2 : o.detail), r = new Rng(seed * 131 + 17), rough = o.rough === undefined ? 0.22 : o.rough;
    const cuts = [];
    for (let i = 0; i < (o.cuts === undefined ? 7 : o.cuts); i++) cuts.push([v3.norm([r.s(), r.s(), r.s()]), r.r(0.68, 0.92)]);
    const sx = r.r(100), e = o.block ? 0.42 : 1, P = new Array(v.length), N = v.map(() => [0, 0, 0]);
    for (let i = 0; i < v.length; i++) {
      let d = v[i];
      if (o.block) { const g = (a) => Math.sign(a) * Math.pow(Math.abs(a), e); d = [g(d[0]) * 0.92, g(d[1]) * 0.92, g(d[2]) * 0.92]; }
      let k = 1 + rough * (fbm3(v[i][0] * 1.4 + sx, v[i][1] * 1.4 + sx, v[i][2] * 1.4, 3) - 0.5) * 2;
      let p = [d[0] * k, d[1] * k, d[2] * k];
      for (const [c, h] of cuts) { const t = v3.dot(p, c) - (o.block ? h * 1.25 : h); if (t > 0) p = v3.mad(p, c, -t * 0.9); }
      P[i] = [p[0] * rx, p[1] * ry, p[2] * rz];
    }
    for (const [a, b, c] of f) { const n = v3.cross(v3.sub(P[b], P[a]), v3.sub(P[c], P[a])); for (const i of [a, b, c]) { N[i][0] += n[0]; N[i][1] += n[1]; N[i][2] += n[2]; } }
    const s = this.n;
    for (let i = 0; i < v.length; i++) this.v(x + P[i][0], y + P[i][1], z + P[i][2], N[i][0], N[i][1], N[i][2], P[i][0] + this.uo, P[i][1] + P[i][2] + this.vo, o.col ? o.col(P[i], N[i]) : null);
    for (const [a, b, c] of f) this.t(s + a, s + b, s + c);
    return this;
  }
  // 平面多边形（局部 XY），沿 z 挤出厚度 t，居中
  plate(poly, t = 0.02, o = {}) {
    this.begin();
    const pts = poly.map((p) => new THREE.Vector2(p[0], p[1]));
    if (THREE.ShapeUtils.area(pts) < 0) pts.reverse();
    const F = THREE.ShapeUtils.triangulateShape(pts, []), n = pts.length, us = o.us || 1;
    for (const s of t ? [1, -1] : [1]) {
      const b = this.n;
      for (const p of pts) this.v(p.x, p.y, (s * t) / 2, 0, 0, s, p.x * us + this.uo, p.y * us + this.vo, o.col ? o.col(p.x, p.y) : null);
      for (const f of F) this.t(b + f[0], b + f[1], b + f[2]);
    }
    if (t && o.side !== false) {
      let L = 0;
      for (let i = 0; i < n; i++) {
        const p = pts[i], q = pts[(i + 1) % n], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1, nx = dy / l, ny = -dx / l;
        const cp = o.col ? o.col(p.x, p.y) : null, cq = o.col ? o.col(q.x, q.y) : null;
        this.q(this.v(p.x, p.y, t / 2, nx, ny, 0, L + this.uo, this.vo, cp), this.v(p.x, p.y, -t / 2, nx, ny, 0, L + this.uo, t + this.vo, cp),
          this.v(q.x, q.y, -t / 2, nx, ny, 0, L + l + this.uo, t + this.vo, cq), this.v(q.x, q.y, t / 2, nx, ny, 0, L + l + this.uo, this.vo, cq));
        L += l;
      }
    }
    return this;
  }
  // 水平多边形（局部 XZ），从 y0 到 y1，带可选上沿倒角
  slab(poly, y0, y1, bev = 0, o = {}) {
    this.begin();
    let pts = poly.map((p) => new THREE.Vector2(p[0], p[1]));
    if (THREE.ShapeUtils.area(pts) < 0) pts.reverse();
    const n = pts.length, F = THREE.ShapeUtils.triangulateShape(pts, []);
    const nr = pts.map((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]; const e1 = [p.y - a.y, a.x - p.x], e2 = [b.y - p.y, p.x - b.x]; const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1; const m = [e1[0] / l1 + e2[0] / l2, e1[1] / l1 + e2[1] / l2], l = Math.hypot(...m) || 1; return [m[0] / l, m[1] / l]; });
    const inn = pts.map((p, i) => [p.x - nr[i][0] * bev, p.y - nr[i][1] * bev]);
    const top = this.n;
    for (const p of inn) this.v(p[0], y1, p[1], 0, 1, 0, p[0] + this.uo, p[1] + this.vo, o.top || null);
    for (const f of F) this.t(top + f[0], top + f[1], top + f[2]);
    if (o.bottom) { const b = this.n; for (const p of pts) this.v(p.x, y0, p.y, 0, -1, 0, p.x + this.uo, p.y + this.vo); for (const f of F) this.t(b + f[0], b + f[1], b + f[2]); }
    let L = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, p = pts[i], q = pts[j], l = p.distanceTo(q);
      const flat = o.flat ? (() => { const e = [q.y - p.y, p.x - q.x], m = Math.hypot(...e) || 1; return [[e[0] / m, e[1] / m], [e[0] / m, e[1] / m]]; })() : [nr[i], nr[j]];
      this.q(this.v(p.x, y0, p.y, flat[0][0], 0, flat[0][1], L + this.uo, y0 + this.vo), this.v(q.x, y0, q.y, flat[1][0], 0, flat[1][1], L + l + this.uo, y0 + this.vo),
        this.v(q.x, y1 - bev, q.y, flat[1][0], 0, flat[1][1], L + l + this.uo, y1 + this.vo), this.v(p.x, y1 - bev, p.y, flat[0][0], 0, flat[0][1], L + this.uo, y1 + this.vo));
      if (bev) this.q(this.v(p.x, y1 - bev, p.y, flat[0][0], 1, flat[0][1], L + this.uo, y1 + this.vo), this.v(q.x, y1 - bev, q.y, flat[1][0], 1, flat[1][1], L + l + this.uo, y1 + this.vo),
        this.v(inn[j][0], y1, inn[j][1], flat[1][0], 1.4, flat[1][1], L + l + this.uo, y1 + bev + this.vo), this.v(inn[i][0], y1, inn[i][1], flat[0][0], 1.4, flat[0][1], L + this.uo, y1 + bev + this.vo));
      L += l;
    }
    return this;
  }
  // 参数曲面
  surf(nu, nv, fn, o = {}) {
    this.begin();
    const P = [], us = o.us || 1, vs = o.vs || 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(fn(i / nu, j / nv));
    const at = (i, j) => P[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)], b = this.n;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const wrap = o.wrapU, l = wrap && i === 0 ? at(nu - 1, j) : at(i - 1, j), r = wrap && i === nu ? at(1, j) : at(i + 1, j);
      let n = v3.cross(v3.sub(at(i, j + 1), at(i, j - 1)), v3.sub(r, l));
      if (v3.dot(n, n) < 1e-18) { const k = j < nv / 2 ? j + 1 : j - 1; n = v3.cross(v3.sub(at(i, j + 1), at(i, j - 1)), v3.sub(wrap && i === nu ? at(1, k) : at(i + 1, k), wrap && i === 0 ? at(nu - 1, k) : at(i - 1, k))); }   // 收成一点的那一排，借邻排的方向
      if (o.flip) n = v3.mul(n, -1);
      const p = at(i, j), uv = o.uv ? o.uv(i / nu, j / nv) : [(i / nu) * us + this.uo, (j / nv) * vs + this.vo];
      this.v(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], o.col ? o.col(i / nu, j / nv, p) : null);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i; this.q(a, a + 1, a + nu + 2, a + nu + 1); }
    return this;
  }
  // 贴图面：局部 XY 平面，中心在原点，朝 +z；rect=[u0,v0,u1,v1]（v 向上）
  pic(w, h, rect, o = {}) {
    this.begin();
    const [u0, v0, u1, v1] = rect, cv = o.curve || 0, n = cv ? 10 : 1, b = this.n;
    for (let i = 0; i <= n; i++) {
      const s = i / n, x = (s - 0.5) * w, z = cv ? cv * (1 - Math.pow(s * 2 - 1, 2)) : 0, nx = cv ? (cv * 4 * (s * 2 - 1)) / w : 0;
      for (const j of [0, 1]) this.v(x, (j - 0.5) * h, z, nx, 0, 1, u0 + (u1 - u0) * s, v0 + (v1 - v0) * j);
    }
    for (let i = 0; i < n; i++) this.q(b + i * 2, b + i * 2 + 2, b + i * 2 + 3, b + i * 2 + 1);
    return this;
  }
  tri3(a, b, c, uv) {
    this.begin();
    const n = v3.norm(v3.cross(v3.sub(b, a), v3.sub(c, a)));
    this.t(this.v(...a, ...n, uv ? uv[0] : this.uo, this.vo), this.v(...b, ...n, uv ? uv[1] : this.uo + 0.1, this.vo), this.v(...c, ...n, this.uo, this.vo + 0.1));
    return this;
  }
  quad(a, b, c, d) {
    this.begin();
    const n = v3.norm(v3.cross(v3.sub(b, a), v3.sub(d, a))), U = v3.dist(a, b), W = v3.dist(a, d);
    this.q(this.v(...a, ...n, this.uo, this.vo), this.v(...b, ...n, this.uo + U, this.vo), this.v(...c, ...n, this.uo + U, this.vo + W), this.v(...d, ...n, this.uo, this.vo + W));
    return this;
  }
  torus(R, r, seg = 32, sg = 8, o = {}) {
    const a0 = o.arc ? o.arc[0] : 0, a1 = o.arc ? o.arc[1] : TAU, fl = o.flat || [1, 1];
    this.begin();
    const b = this.n;
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (a1 - a0) * (i / seg), c = Math.cos(a), s = Math.sin(a);
      for (let j = 0; j <= sg; j++) {
        const f = (j / sg) * TAU, x = Math.cos(f) * r * fl[0], y = Math.sin(f) * r * fl[1], nx = Math.cos(f) / fl[0], ny = Math.sin(f) / fl[1];
        this.v((R + x) * c, y, (R + x) * s, nx * c, ny, nx * s, a * R + this.uo, f * r + this.vo);
      }
    }
    for (let i = 0; i < seg; i++) for (let j = 0; j < sg; j++) { const p = b + i * (sg + 1) + j; this.q(p, p + 1, p + sg + 2, p + sg + 1); }
    return this;
  }
  // 截面为矩形的弧环（浑天仪、轮圈）
  hoop(R, w, t, seg = 64, o = {}) {
    const a0 = o.arc ? o.arc[0] : 0, a1 = o.arc ? o.arc[1] : TAU;
    this.begin();
    const prof = [[R - t / 2, -w / 2, 0, -1], [R + t / 2, -w / 2, 0, -1], [R + t / 2, -w / 2, 1, 0], [R + t / 2, w / 2, 1, 0], [R + t / 2, w / 2, 0, 1], [R - t / 2, w / 2, 0, 1], [R - t / 2, w / 2, -1, 0], [R - t / 2, -w / 2, -1, 0]];
    const b = this.n;
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (a1 - a0) * (i / seg), c = Math.cos(a), s = Math.sin(a);
      for (const [r, y, nr, ny] of prof) this.v(r * c, y, r * s, nr * c, ny, nr * s, a * R + this.uo, y + this.vo);
    }
    for (let i = 0; i < seg; i++) for (let j = 0; j < 8; j += 2) { const p = b + i * 8 + j; this.q(p, p + 1, p + 9, p + 8); }
    return this;
  }
  rope(pts, r, strands = 3, turns = 6, seg = 5) {
    this.begin(); this.hold++;
    const n = pts.length;
    let x = null; const fr = [];
    for (let i = 0; i < n; i++) {
      const T = v3.norm(v3.sub(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]));
      if (!x) x = v3.norm(v3.cross(Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], T));
      x = v3.norm(v3.sub(x, v3.mul(T, v3.dot(x, T)))); fr.push([x, v3.cross(x, T)]);
    }
    const R = typeof r === 'function' ? r : () => r;
    for (let s = 0; s < strands; s++) {
      this.hold = 0; this.idc++; this.hold = 1;
      const q = pts.map((p, i) => { const t = i / (n - 1), a = (s / strands) * TAU + t * turns * TAU, rr = R(t) * 0.52; return [0, 1, 2].map((d) => p[d] + (fr[i][0][d] * Math.cos(a) + fr[i][1][d] * Math.sin(a)) * rr); });
      this.tube(q, (t) => R(t) * 0.56, seg);
    }
    this.hold = 0; return this;
  }
  spl(pts, n, rad, seg, o) { return this.tube(spline(pts, n), rad, seg, o); }
  // ---- 输出 ----
  geo() {
    const g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, n * 4), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, n * 4), 4, true));
    g.setAttribute('aux', new THREE.BufferAttribute(this.aux.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2));
    if (this.hasSway) g.setAttribute('sway', new THREE.BufferAttribute(this.swy.slice(0, n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.idx.subarray(0, this.ni)) : this.idx.slice(0, this.ni), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
