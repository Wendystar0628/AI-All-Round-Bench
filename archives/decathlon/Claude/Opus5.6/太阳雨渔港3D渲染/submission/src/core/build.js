// 合批建模器：所有模型都由这里的基本体拼出来，再合成少量大网格。
import * as THREE from 'three';
const { Matrix4, Matrix3, Vector3, Color } = THREE;
const TAU = Math.PI * 2;

export const K = {
  PLAIN: 0, CONC: 1, SHIP: 2, RUST: 3, IRON: 4, WOOD: 5, TILE: 6, ROPE: 7, RUBBER: 8, ATLAS: 9,
  SCREEN: 10, LEAF: 11, BED: 12, PLASTER: 13, GLOSS: 14, CEIL: 15, GROUND: 16, WALL: 17, HAZ: 18,
  NET: 19, GRASS: 20, STRATA: 21, CORR: 22, FLOORWET: 23, ICE: 24, CLOTH: 25, KELP: 26, BLOCK: 27, FEATHER: 28, FUR: 29, SOIL: 30, FLAG: 31, WIRE: 32, CANOPY: 33,
};
// 标志位：1 不画法线内线，2 室内光，4 干燥，8 完全不描边，16 细线
export const F = { NONORM: 1, INDOOR: 2, DRY: 4, NOLINE: 8, THIN: 16 };

const colCache = new Map();
function toRGB(c) {
  if (Array.isArray(c)) return c;
  let v = colCache.get(c);
  if (!v) {
    const n = typeof c === 'number' ? c : parseInt(c.replace('#', ''), 16);
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    colCache.set(c, v);
  }
  return v;
}

let ID = 1;
export function nextId() { ID++; return ((ID * 89) % 250) + 4; }

export class Batch {
  constructor(name = '') {
    this.name = name;
    this.cap = 4096; this.icap = 8192; this.n = 0; this.ni = 0;
    this.P = new Float32Array(this.cap * 3); this.N = new Float32Array(this.cap * 3);
    this.C = new Uint8Array(this.cap * 4); this.UV = new Float32Array(this.cap * 2);
    this.D = new Uint8Array(this.cap * 4); this.W = new Float32Array(this.cap);
    this.I = new Uint32Array(this.icap);
    this.m = new Matrix4(); this.nm = new Matrix3(); this.st = [];
    this.flags = 0; this.gid = 0; this.neg = false;
  }
  _grow(v, i) {
    if (this.n + v > this.cap) {
      while (this.n + v > this.cap) this.cap *= 2;
      const g = (A, k, T) => { const b = new T(this.cap * k); b.set(A); return b; };
      this.P = g(this.P, 3, Float32Array); this.N = g(this.N, 3, Float32Array); this.C = g(this.C, 4, Uint8Array);
      this.UV = g(this.UV, 2, Float32Array); this.D = g(this.D, 4, Uint8Array); this.W = g(this.W, 1, Float32Array);
    }
    if (this.ni + i > this.icap) { while (this.ni + i > this.icap) this.icap *= 2; const b = new Uint32Array(this.icap); b.set(this.I); this.I = b; }
  }
  // —— 变换栈 ——
  push() { this.st.push(this.m.clone()); return this; }
  pop() { this.m = this.st.pop(); return this; }
  T(x, y, z) { this.m.multiply(new Matrix4().makeTranslation(x, y, z)); return this; }
  RX(a) { this.m.multiply(new Matrix4().makeRotationX(a)); return this; }
  RY(a) { this.m.multiply(new Matrix4().makeRotationY(a)); return this; }
  RZ(a) { this.m.multiply(new Matrix4().makeRotationZ(a)); return this; }
  S(x, y = x, z = x) { this.m.multiply(new Matrix4().makeScale(x, y, z)); return this; }
  at(x, y, z, fn, ry = 0, rx = 0, rz = 0) {
    this.push().T(x, y, z); if (ry) this.RY(ry); if (rx) this.RX(rx); if (rz) this.RZ(rz);
    fn(this); return this.pop();
  }
  group(fn) { const g = this.gid; this.gid = nextId(); fn(this); this.gid = g; return this; }
  withFlags(f, fn) { const o = this.flags; this.flags |= f; fn(this); this.flags = o; return this; }

  // 写入一段网格：pos/nor/uv 平面数组 + 索引
  raw(pos, nor, uv, idx, o = {}) {
    const nv = pos.length / 3; this._grow(nv, idx.length);
    const base = this.n; const m = this.m.elements;
    this.nm.getNormalMatrix(this.m); const q = this.nm.elements;
    const det = this.m.determinant(); const flip = det < 0;
    const c = toRGB(o.c === undefined ? 0xffffff : o.c);
    const par = o.p === undefined ? 128 : Math.round(o.p * 255);
    const kind = o.k || 0; const id = o.id || this.gid || nextId();
    const em = Math.round((o.e || 0) * 255); const fl = this.flags | (o.f || 0);
    const sway = o.w;
    for (let i = 0; i < nv; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const j = base + i;
      const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], Z = m[2] * x + m[6] * y + m[10] * z + m[14];
      this.P[j * 3] = X; this.P[j * 3 + 1] = Y; this.P[j * 3 + 2] = Z;
      let nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2];
      let a = q[0] * nx + q[3] * ny + q[6] * nz, b = q[1] * nx + q[4] * ny + q[7] * nz, d = q[2] * nx + q[5] * ny + q[8] * nz;
      const l = Math.hypot(a, b, d) || 1;
      this.N[j * 3] = a / l; this.N[j * 3 + 1] = b / l; this.N[j * 3 + 2] = d / l;
      this.UV[j * 2] = uv ? uv[i * 2] : 0; this.UV[j * 2 + 1] = uv ? uv[i * 2 + 1] : 0;
      let cc = c; if (o.vc) cc = o.vc(x, y, z, i) || c;
      this.C[j * 4] = cc[0]; this.C[j * 4 + 1] = cc[1]; this.C[j * 4 + 2] = cc[2]; this.C[j * 4 + 3] = par;
      this.D[j * 4] = kind; this.D[j * 4 + 1] = id; this.D[j * 4 + 2] = em; this.D[j * 4 + 3] = fl;
      this.W[j] = sway === undefined ? 0 : typeof sway === 'function' ? sway(x, y, z, i) : sway;
    }
    if (flip) for (let i = 0; i < idx.length; i += 3) { this.I[this.ni++] = base + idx[i]; this.I[this.ni++] = base + idx[i + 2]; this.I[this.ni++] = base + idx[i + 1]; }
    else for (let i = 0; i < idx.length; i++) this.I[this.ni++] = base + idx[i];
    this.n += nv; return this;
  }
  geo(g, o) {
    const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv ? g.attributes.uv.array : null;
    let idx = g.index ? g.index.array : null;
    if (!idx) { idx = new Uint32Array(p.length / 3); for (let i = 0; i < idx.length; i++) idx[i] = i; }
    return this.raw(p, n, u, idx, o);
  }

  // —— 基本体 ——
  // 倒角方盒：x,z 为中心，y 为底面
  box(x, y, z, w, h, d, o = {}) {
    const mn = Math.min(w, h, d);
    let b = o.b === undefined ? Math.min(0.025, mn * 0.16) : Math.min(o.b, mn * 0.49);
    const X = w / 2, Y = h / 2, Z = d / 2; const cy = y + Y;
    const pos = [], nor = [], uv = [], idx = [];
    const quad = (a, bb, c, d2, n1, n2, n3, n4, u) => {
      const s = pos.length / 3;
      pos.push(...a, ...bb, ...c, ...d2); nor.push(...n1, ...n2, ...n3, ...n4);
      uv.push(...(u || [0, 0, 1, 0, 1, 1, 0, 1])); idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
    };
    const xi = X - b, yi = Y - b, zi = Z - b;
    const P = (a, bb, c) => [x + a, cy + bb, z + c];
    const px = [1, 0, 0], nx = [-1, 0, 0], py = [0, 1, 0], ny = [0, -1, 0], pz = [0, 0, 1], nz = [0, 0, -1];
    quad(P(-xi, -yi, Z), P(xi, -yi, Z), P(xi, yi, Z), P(-xi, yi, Z), pz, pz, pz, pz);
    quad(P(xi, -yi, -Z), P(-xi, -yi, -Z), P(-xi, yi, -Z), P(xi, yi, -Z), nz, nz, nz, nz);
    quad(P(X, -yi, zi), P(X, -yi, -zi), P(X, yi, -zi), P(X, yi, zi), px, px, px, px);
    quad(P(-X, -yi, -zi), P(-X, -yi, zi), P(-X, yi, zi), P(-X, yi, -zi), nx, nx, nx, nx);
    quad(P(-xi, Y, zi), P(xi, Y, zi), P(xi, Y, -zi), P(-xi, Y, -zi), py, py, py, py);
    if (!o.nobot) quad(P(-xi, -Y, -zi), P(xi, -Y, -zi), P(xi, -Y, zi), P(-xi, -Y, zi), ny, ny, ny, ny);
    if (b > 0) {
      // 棱
      for (const sx of [1, -1]) for (const sz of [1, -1]) {
        const nA = [sx, 0, 0], nB = [0, 0, sz];
        const a = [P(sx * X, -yi, sz * zi), P(sx * xi, -yi, sz * Z), P(sx * xi, yi, sz * Z), P(sx * X, yi, sz * zi)];
        const flip = sx * sz > 0;
        if (flip) quad(a[1], a[0], a[3], a[2], nB, nA, nA, nB); else quad(a[0], a[1], a[2], a[3], nA, nB, nB, nA);
      }
      for (const sy of [1, -1]) {
        for (const sx of [1, -1]) {
          const nA = [sx, 0, 0], nB = [0, sy, 0];
          const a = [P(sx * X, sy * yi, -zi), P(sx * X, sy * yi, zi), P(sx * xi, sy * Y, zi), P(sx * xi, sy * Y, -zi)];
          if (sx * sy > 0) quad(a[1], a[0], a[3], a[2], nA, nA, nB, nB); else quad(a[0], a[1], a[2], a[3], nA, nA, nB, nB);
        }
        for (const sz of [1, -1]) {
          const nA = [0, 0, sz], nB = [0, sy, 0];
          const a = [P(-xi, sy * yi, sz * Z), P(xi, sy * yi, sz * Z), P(xi, sy * Y, sz * zi), P(-xi, sy * Y, sz * zi)];
          if (sz * sy > 0) quad(a[0], a[1], a[2], a[3], nA, nA, nB, nB); else quad(a[1], a[0], a[3], a[2], nA, nA, nB, nB);
        }
        for (const sx of [1, -1]) for (const sz of [1, -1]) {
          const s = pos.length / 3;
          pos.push(...P(sx * X, sy * yi, sz * zi), ...P(sx * xi, sy * Y, sz * zi), ...P(sx * xi, sy * yi, sz * Z));
          nor.push(sx, 0, 0, 0, sy, 0, 0, 0, sz); uv.push(0, 0, 0, 0, 0, 0);
          if (sx * sy * sz > 0) idx.push(s, s + 1, s + 2); else idx.push(s, s + 2, s + 1);
        }
      }
    }
    return this.raw(pos, nor, uv, idx, o);
  }
  // 圆台：底在 y，沿 +y
  cyl(x, y, z, r0, r1, h, o = {}) {
    const n = o.seg || 16; const pos = [], nor = [], uv = [], idx = [];
    const sl = (r0 - r1) / h; const nl = Math.hypot(1, sl);
    const a0 = o.a0 || 0, aL = o.aL || TAU;
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * aL, c = Math.cos(a), s = Math.sin(a);
      pos.push(x + c * r0, y, z + s * r0, x + c * r1, y + h, z + s * r1);
      for (let k = 0; k < 2; k++) nor.push(c / nl, sl / nl, s / nl);
      uv.push(i / n, 0, i / n, 1);
      if (i < n) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    if (!o.open) {
      for (const [yy, r, sy] of [[y, r0, -1], [y + h, r1, 1]]) {
        if (r < 1e-4) continue; if (sy < 0 && o.nobot) continue;
        const c0 = pos.length / 3; pos.push(x, yy, z); nor.push(0, sy, 0); uv.push(0.5, 0.5);
        for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * aL; pos.push(x + Math.cos(a) * r, yy, z + Math.sin(a) * r); nor.push(0, sy, 0); uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5); }
        for (let i = 0; i < n; i++) sy > 0 ? idx.push(c0, c0 + i + 2, c0 + i + 1) : idx.push(c0, c0 + i + 1, c0 + i + 2);
      }
    }
    return this.raw(pos, nor, uv, idx, o);
  }
  // 两点之间的圆杆
  rod(a, b, r, o = {}) {
    const A = new Vector3(...a), B = new Vector3(...b); const d = B.clone().sub(A); const L = d.length(); if (L < 1e-5) return this;
    const q = new THREE.Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.multiplyScalar(1 / L));
    this.push(); this.m.multiply(new Matrix4().compose(A, q, new Vector3(1, 1, 1)));
    this.cyl(0, 0, 0, r, o.r1 === undefined ? r : o.r1, L, { seg: 8, ...o }); return this.pop();
  }
  // 方杆
  bar(a, b, w, h, o = {}) {
    const A = new Vector3(...a), B = new Vector3(...b); const d = B.clone().sub(A); const L = d.length();
    const zax = d.multiplyScalar(1 / L); let up = Math.abs(zax.y) > 0.95 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
    const xax = new Vector3().crossVectors(up, zax).normalize(); const yax = new Vector3().crossVectors(zax, xax);
    const M = new Matrix4().makeBasis(xax, yax, zax).setPosition(A);
    this.push(); this.m.multiply(M); this.box(0, -h / 2, L / 2, w, h, L, o); return this.pop();
  }
  // 沿折线/曲线的管
  tube(pts, r, o = {}) {
    const seg = o.seg || 6; let P = pts.map(p => p.isVector3 ? p : new Vector3(...p));
    if (o.smooth) { const c = new THREE.CatmullRomCurve3(P, !!o.closed, 'centripetal'); P = c.getSpacedPoints(o.smooth); if (o.closed) P.pop(); }
    const n = P.length; const closed = !!o.closed; const pos = [], nor = [], uv = [], idx = [];
    const Tn = [], T0 = new Vector3();
    for (let i = 0; i < n; i++) {
      const a = P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      Tn.push(b.clone().sub(a).normalize());
    }
    let nrm = new Vector3(0, 1, 0); if (Math.abs(Tn[0].y) > 0.9) nrm.set(1, 0, 0);
    nrm.crossVectors(Tn[0], nrm).normalize(); let len = 0;
    const rings = closed ? n + 1 : n;
    for (let i = 0; i < rings; i++) {
      const k = i % n; const t = Tn[k];
      nrm.addScaledVector(t, -nrm.dot(t)).normalize(); const bi = new Vector3().crossVectors(t, nrm);
      if (i) len += P[k].distanceTo(P[(i - 1) % n]);
      const rr = typeof r === 'function' ? r(i / (rings - 1)) : r;
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * TAU, c = Math.cos(a), s = Math.sin(a);
        const nx = nrm.x * c + bi.x * s, ny = nrm.y * c + bi.y * s, nz = nrm.z * c + bi.z * s;
        pos.push(P[k].x + nx * rr, P[k].y + ny * rr, P[k].z + nz * rr); nor.push(nx, ny, nz); uv.push(len, j / seg);
        if (i < rings - 1 && j < seg) { const b = i * (seg + 1) + j; idx.push(b, b + 1, b + seg + 1, b + 1, b + seg + 2, b + seg + 1); }
      }
    }
    if (!closed && !o.open) {
      for (const [i, s] of [[0, -1], [n - 1, 1]]) {
        const b = pos.length / 3; const t = Tn[i]; pos.push(P[i].x, P[i].y, P[i].z); nor.push(t.x * s, t.y * s, t.z * s); uv.push(0, 0);
        const st = i * (seg + 1);
        for (let j = 0; j <= seg; j++) { pos.push(pos[(st + j) * 3], pos[(st + j) * 3 + 1], pos[(st + j) * 3 + 2]); nor.push(t.x * s, t.y * s, t.z * s); uv.push(0, 0); }
        for (let j = 0; j < seg; j++) s > 0 ? idx.push(b, b + 1 + j, b + 2 + j) : idx.push(b, b + 2 + j, b + 1 + j);
      }
    }
    return this.raw(pos, nor, uv, idx, o);
  }
  // 旋转体 profile: [[r,y],...]；硬边通过 o.hard
  lathe(prof, o = {}) {
    const n = o.seg || 20; const pos = [], nor = [], uv = [], idx = []; const m = prof.length;
    const segN = []; for (let i = 0; i < m - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1]; const l = Math.hypot(dr, dy) || 1; segN.push([dy / l, -dr / l]); }
    const rows = [];
    for (let i = 0; i < m - 1; i++) {
      const cur = segN[i]; const prev = i > 0 ? segN[i - 1] : cur, nxt = i < m - 2 ? segN[i + 1] : cur;
      const avg = (a, b) => { const d = a[0] * b[0] + a[1] * b[1]; if (d < (o.crease === undefined ? 0.6 : o.crease)) return null; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
      rows.push([prof[i], avg(prev, cur) || cur], [prof[i + 1], avg(cur, nxt) || cur]);
    }
    for (let k = 0; k < rows.length; k++) {
      const [[r, y], nn] = rows[k];
      for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, c = Math.cos(a), s = Math.sin(a); pos.push(r * c, y, r * s); nor.push(nn[0] * c, nn[1], nn[0] * s); uv.push(i / n, k / rows.length); }
      if (k % 2 === 0) for (let i = 0; i < n; i++) { const b = k * (n + 1) + i; idx.push(b, b + n + 1, b + 1, b + 1, b + n + 1, b + n + 2); }
    }
    return this.raw(pos, nor, uv, idx, o);
  }
  sph(x, y, z, r, o = {}) {
    const W = o.seg || 16, H = o.rows || Math.max(6, Math.round(W * 0.6)); const pos = [], nor = [], uv = [], idx = [];
    const sx = (o.sx || 1) * r, sy = (o.sy || 1) * r, sz = (o.sz || 1) * r; const t0 = o.t0 || 0, t1 = o.t1 || Math.PI;
    for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) {
      const t = t0 + (t1 - t0) * (j / H), a = (i / W) * TAU; const st = Math.sin(t);
      const nx = st * Math.cos(a), ny = Math.cos(t), nz = st * Math.sin(a);
      pos.push(x + nx * sx, y + ny * sy, z + nz * sz);
      const l = Math.hypot(nx / sx, ny / sy, nz / sz); nor.push(nx / sx / l, ny / sy / l, nz / sz / l); uv.push(i / W, j / H);
      if (j < H && i < W) { const b = j * (W + 1) + i; idx.push(b, b + 1, b + W + 1, b + 1, b + W + 2, b + W + 1); }
    }
    return this.raw(pos, nor, uv, idx, o);
  }
  // 圆环：axis 为法向轴
  torus(x, y, z, R, r, o = {}) {
    const n = o.seg || 24, m = o.rs || 8; const pos = [], nor = [], uv = [], idx = []; const ax = o.axis || 'y'; const arc = o.arc || TAU, st = o.a0 || 0;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const a = st + (i / n) * arc, b = (j / m) * TAU; const c = Math.cos(a), s = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const rr = R + r * cb; let p = [rr * c, r * sb, rr * s], nn = [cb * c, sb, cb * s];
      if (ax === 'x') { p = [p[1], p[0], p[2]]; nn = [nn[1], nn[0], nn[2]]; } else if (ax === 'z') { p = [p[0], p[2], p[1]]; nn = [nn[0], nn[2], nn[1]]; }
      pos.push(x + p[0], y + p[1], z + p[2]); nor.push(...nn); uv.push(i / n, j / m);
      if (i < n && j < m) { const q = i * (m + 1) + j; ax === 'y' ? idx.push(q, q + 1, q + m + 1, q + 1, q + m + 2, q + m + 1) : idx.push(q, q + m + 1, q + 1, q + 1, q + m + 1, q + m + 2); }
    }
    return this.raw(pos, nor, uv, idx, o);
  }
  // 平面四边形 a b c d（逆时针朝外），uv: [u0,v0,u1,v1]
  quad(a, b, c, d, o = {}) {
    const A = new Vector3(...a), B = new Vector3(...b), D = new Vector3(...d); const n = B.sub(A).cross(D.sub(new Vector3(...a))).normalize();
    const u = o.uv || [0, 0, 1, 1];
    const nn = [n.x, n.y, n.z];
    return this.raw([...a, ...b, ...c, ...d], [...nn, ...nn, ...nn, ...nn], [u[0], u[1], u[2], u[1], u[2], u[3], u[0], u[3]], [0, 1, 2, 0, 2, 3], o);
  }
  // 贴花：以 (x,y,z) 为中心、朝 +z 的矩形
  decal(x, y, z, w, h, region, o = {}) {
    const W = w / 2, H = h / 2;
    return this.quad([x - W, y - H, z], [x + W, y - H, z], [x + W, y + H, z], [x - W, y + H, z], { k: K.ATLAS, uv: region.uv, ...o });
  }
  // 沿 y 挤出多边形 pts:[[x,z],...]
  prism(pts, y0, y1, o = {}) {
    const n = pts.length; let area = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const p = area < 0 ? pts.slice().reverse() : pts; // xz 平面内统一方向
    const pos = [], nor = [], uv = [], idx = [];
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; const s = pos.length / 3;
      pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
      for (let k = 0; k < 4; k++) nor.push(dz / l, 0, -dx / l); uv.push(0, 0, l, 0, l, y1 - y0, 0, y1 - y0); idx.push(s, s + 2, s + 1, s, s + 3, s + 2);
    }
    const tri = THREE.ShapeUtils.triangulateShape(p.map(q => new THREE.Vector2(q[0], q[1])), []);
    for (const [y, sy] of [[y1, 1], [y0, -1]]) {
      if (sy < 0 && o.nobot) continue;
      const s = pos.length / 3; for (const q of p) { pos.push(q[0], y, q[1]); nor.push(0, sy, 0); uv.push(q[0], q[1]); }
      for (const t of tri) sy > 0 ? idx.push(s + t[0], s + t[2], s + t[1]) : idx.push(s + t[0], s + t[1], s + t[2]);
    }
    return this.raw(pos, nor, uv, idx, o);
  }
  // 放样：rows 为若干等长点列，自动平滑法线
  loft(rows, o = {}) {
    const R = rows.length, C = rows[0].length; const pos = [], uv = [], idx = [];
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { pos.push(...rows[i][j]); uv.push(j / (C - 1), i / (R - 1)); }
    const closeC = !!o.closeC; let fl = !!o.flip;
    if (o.auto) { // 闭合环放样：按“法线背离环心”自动定向
      let s = 0; for (let i = 0; i < R - 1; i++) { const c = [0, 0, 0]; for (const q of rows[i]) for (let k = 0; k < 3; k++) c[k] += q[k] / C; for (let j = 0; j < C - 1; j++) { const a = rows[i][j], b = rows[i][j + 1], d = rows[i + 1][j]; const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; s += n[0] * (a[0] - c[0]) + n[1] * (a[1] - c[1]) + n[2] * (a[2] - c[2]); } } fl = s < 0;
    }
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < (closeC ? C : C - 1); j++) {
      const a = i * C + j, b = i * C + ((j + 1) % C), c = a + C, d = b + C;
      if (fl) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    return this.raw(pos, smoothNormals(pos, idx), uv, idx, o);
  }
  // 任意三角形集合 + 平滑法线（crease=false 为平面着色）
  tri(pos, idx, o = {}) {
    if (o.flat) { const p = []; for (const i of idx) p.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); const ii = [...Array(idx.length).keys()]; return this.raw(p, smoothNormals(p, ii), null, ii, o); }
    return this.raw(pos, smoothNormals(pos, idx), o.uvs || null, idx, o);
  }
  toGeometry() {
    const g = new THREE.BufferGeometry(); const n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.UV.slice(0, n * 2), 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.C.slice(0, n * 4), 4, true));
    g.setAttribute('aD', new THREE.BufferAttribute(this.D.slice(0, n * 4), 4, false));
    g.setAttribute('aSway', new THREE.BufferAttribute(this.W.slice(0, n), 1));
    g.setIndex(new THREE.BufferAttribute(this.I.slice(0, this.ni), 1)); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
export function smoothNormals(pos, idx) {
  const n = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}
