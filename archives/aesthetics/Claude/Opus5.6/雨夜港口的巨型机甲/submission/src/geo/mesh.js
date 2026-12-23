// 网格收集器：所有几何都往这里写。三角形朝向由顶点法线自动校正，镜像变换下也不会翻面。
import { mm, tp, td, I, Sc } from './math.js';

/** 材质编号（着色器里按编号取底色 / 金属度 / 粗糙度） */
export const MAT = {
  ARMOR: 0,   // 海军蓝装甲漆
  DARK: 1,    // 深灰蓝装甲（腹甲、插板）
  GUN: 2,     // 枪灰骨架
  STEEL: 3,   // 磨银钢
  BRASS: 4,   // 暗黄铜
  RED: 5, WHITE: 6,
  RUBBER: 7,  // 软管
  RIM: 8,     // 磨亮的翻边
  INNER: 9,   // 板缝深处
  GOLD: 10,   // 炉口内唇
  YELLOW: 11,
  BLADE: 12,  // 链锯剑磨银钢
  NAVY: 13,   // 更深的蓝（背光侧护片）
  COPPER: 14, // 链锯背侧的橙铜垫
  LAMP: 15, LAMPG: 16, LAMPR: 17, // 自发光：冷白 / 绿 / 红
  VISOR: 18,  // 面罩
  LAMPW: 19,  // 近距灯（略暖的白）
  CORE: 20,   // 炉内自发光
  GLASS: 21,  // 炉罩
};

export class Sink {
  constructor(name, withUV = false) {
    this.name = name;
    this.nv = 0; this.ni = 0;
    this.pos = new Float32Array(3 << 15); this.nrm = new Float32Array(3 << 15); this.att = new Uint8Array(4 << 15);
    this.uv = withUV ? new Float32Array(2 << 15) : null;
    this.idx = new Uint32Array(3 << 16);
  }
  _growV() {
    const g = (a, C) => { const b = new C(a.length * 2); b.set(a); return b; };
    this.pos = g(this.pos, Float32Array); this.nrm = g(this.nrm, Float32Array); this.att = g(this.att, Uint8Array);
    if (this.uv) this.uv = g(this.uv, Float32Array);
  }
  v(M, p, n, mat, tint = 128, edge = 0, extra = 128, u = 0, w = 0) {
    if ((this.nv + 1) * 3 > this.pos.length) this._growV();
    const i = this.nv, o = i * 3;
    if (M) { p = tp(M, p); n = td(M, n); }
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.pos[o] = p[0]; this.pos[o + 1] = p[1]; this.pos[o + 2] = p[2];
    this.nrm[o] = n[0] / l; this.nrm[o + 1] = n[1] / l; this.nrm[o + 2] = n[2] / l;
    const q = i * 4; this.att[q] = mat; this.att[q + 1] = tint; this.att[q + 2] = edge; this.att[q + 3] = extra;
    if (this.uv) { this.uv[i * 2] = u; this.uv[i * 2 + 1] = w; }
    this.nv++;
    return i;
  }
  tri(a, b, c) {
    if (a === b || b === c || a === c) return;
    const P = this.pos, N = this.nrm, i = a * 3, j = b * 3, k = c * 3;
    const ux = P[j] - P[i], uy = P[j + 1] - P[i + 1], uz = P[j + 2] - P[i + 2];
    const vx = P[k] - P[i], vy = P[k + 1] - P[i + 1], vz = P[k + 2] - P[i + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-16) return;
    const d = cx * (N[i] + N[j] + N[k]) + cy * (N[i + 1] + N[j + 1] + N[k + 1]) + cz * (N[i + 2] + N[j + 2] + N[k + 2]);
    if (this.ni + 3 > this.idx.length) { const b2 = new Uint32Array(this.idx.length * 2); b2.set(this.idx); this.idx = b2; }
    this.idx[this.ni++] = a;
    if (d >= 0) { this.idx[this.ni++] = b; this.idx[this.ni++] = c; } else { this.idx[this.ni++] = c; this.idx[this.ni++] = b; }
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
}

/** 一个身体部件的全部输出：主网格、细小件（阴影/倒影里可省）、贴在甲面上的漆块、带贴图的喷字，以及灯和滴水线 */
export class Kit {
  constructor(name) {
    this.name = name;
    this.main = new Sink('main'); this.detail = new Sink('detail');
    this.over = new Sink('over'); this.decal = new Sink('decal', true);
    this.glass = new Sink('glass', true); // 面罩透光窗
    this.lamps = []; this.drips = []; this.tags = {};
    this.M = I(); this.st = []; this.seed = 1; this.side = -1;
  }
  push(...ms) { this.st.push(this.M); this.M = mm(this.M, ...ms); }
  pop() { this.M = this.st.pop(); }
  with(M, fn) { this.push(M); fn(); this.pop(); }
  /** 右侧（x<0）建模一次，镜像得到左侧。fn(side)：-1 右，+1 左 */
  both(fn) { this.side = -1; fn(-1); this.push(Sc(-1, 1, 1)); this.side = 1; fn(1); this.pop(); this.side = -1; }
  p(q) { return tp(this.M, q); }
  d(q) { return td(this.M, q); }
  lamp(o) { this.lamps.push({ ...o, p: this.p(o.p), dir: o.dir ? this.d(o.dir) : null }); }
  drip(line, o = {}) { this.drips.push({ line: line.map(q => this.p(q)), ...o }); }
  tag(name, q) { this.tags[name] = this.p(q); }
  next() { return ++this.seed; }
}
