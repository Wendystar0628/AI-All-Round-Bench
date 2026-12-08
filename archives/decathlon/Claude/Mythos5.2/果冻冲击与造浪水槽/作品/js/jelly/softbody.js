// 体积软体：体素格 → 每格 5 个四面体；XPBD Neo-Hookean（偏量 + 体积两约束）求解。
// 断裂：相邻体素间界面的拉伸应变超过材料结实程度时断开，按节点周围的连通性分裂节点，
// 裂面成为新的表面；碎块仍是完整的弹性体。
const CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const TETS_EVEN = [[0, 1, 2, 4], [3, 2, 1, 7], [5, 1, 4, 7], [6, 2, 4, 7], [1, 2, 4, 7]];
const TETS_ODD = [[1, 0, 3, 5], [2, 0, 3, 6], [4, 0, 5, 6], [7, 3, 5, 6], [0, 3, 5, 6]];
const FACES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]]; // -x +x -y +y -z +z
const TET_EDGES = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
const DIRS = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];

export class SoftWorld {
  constructor(opts = {}) {
    this.NCAP = opts.nodeCap || 12000;
    const N = this.NCAP;
    this.x = new Float64Array(N * 3); this.p = new Float64Array(N * 3); this.v = new Float64Array(N * 3);
    this.w = new Float64Array(N); this.mass = new Float64Array(N);
    this.nodeBody = new Int32Array(N); this.nodeComp = new Int32Array(N); this.surf = new Uint8Array(N);
    this.pre = new Float64Array(N * 3);
    this.nn = 0;
    this.bodies = [];
    this.cells = []; // {body, i,j,k, nodes:Int32Array(8), orig:Int32Array(8), tet0}
    this.tetIdx = []; this.tetCell = []; this.tetCorner = [];
    this.invDm = []; this.restVol = []; this.restEdge = [];
    this.ifaces = []; // {a,b,dir,rest,broken,weak}
    this.balls = [];
    this.g = -9.81;
    this.table = { y: 0, hx: 1.05, hz: 0.68, mu: 0.55 };
    this.events = [];
    this.time = 0;
    this.stepCount = 0;
    this.dirty = true;
    this.maxE = [0, 0, 0, 0];
    this.maxE = [0, 0, 0, 0];
  }

  // shape(u,v,w) -> [x,y,z]，u,v,w ∈ [0,1]
  addBody(def) {
    const { nx, ny, nz, shape, density = 1050, E = 8000, nu = 0.46, toughness = 0.6, damping = 2.0, offset = [0, 0, 0] } = def;
    const b = {
      id: this.bodies.length, def, nx, ny, nz, density, E, nu, toughness, damping,
      node0: this.nn, cell0: this.cells.length, cellCount: nx * ny * nz,
      grid: new Int32Array(nx * ny * nz),
      faces: [], crackFaces: [], comps: 1,
    };
    const lerpShape = shape;
    // 节点
    const nid = (i, j, k) => b.node0 + i + (nx + 1) * (j + (ny + 1) * k);
    for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const id = nid(i, j, k);
      const P = lerpShape(i / nx, j / ny, k / nz);
      this.x[id * 3] = P[0] + offset[0]; this.x[id * 3 + 1] = P[1] + offset[1]; this.x[id * 3 + 2] = P[2] + offset[2];
      this.nodeBody[id] = b.id;
    }
    this.nn = b.node0 + (nx + 1) * (ny + 1) * (nz + 1);
    b.origCount = this.nn - b.node0;
    b.inc = Array.from({ length: b.origCount }, () => []);
    // 体素与四面体
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const ci = this.cells.length;
      b.grid[i + nx * (j + ny * k)] = ci;
      const nodes = new Int32Array(8), orig = new Int32Array(8);
      for (let c = 0; c < 8; c++) {
        const o = nid(i + CORNER[c][0], j + CORNER[c][1], k + CORNER[c][2]);
        nodes[c] = o; orig[c] = o;
        b.inc[o - b.node0].push(ci * 8 + c);
      }
      const cell = { body: b.id, i, j, k, nodes, orig, tet0: this.restVol.length, faceBroken: new Uint8Array(6) };
      this.cells.push(cell);
      const pat = ((i + j + k) & 1) ? TETS_ODD : TETS_EVEN;
      for (const t of pat) {
        const tt = t.slice();
        let ids = tt.map((c) => nodes[c]);
        let vol = this._vol(ids);
        if (vol < 0) { const s = tt[0]; tt[0] = tt[1]; tt[1] = s; ids = tt.map((c) => nodes[c]); vol = -vol; }
        this.tetIdx.push(...ids); this.tetCell.push(ci); this.tetCorner.push(...tt);
        this.restVol.push(vol);
        this.invDm.push(...this._invDm(ids));
        for (const [p, q] of TET_EDGES) { const a = ids[p] * 3, bq = ids[q] * 3; this.restEdge.push(Math.hypot(this.x[a] - this.x[bq], this.x[a + 1] - this.x[bq + 1], this.x[a + 2] - this.x[bq + 2])); }
      }
    }
    // 界面
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = b.grid[i + nx * (j + ny * k)];
      const nb = [[i + 1, j, k, 1], [i, j + 1, k, 3], [i, j, k + 1, 5]];
      for (const [ii, jj, kk, f] of nb) {
        if (ii >= nx || jj >= ny || kk >= nz) continue;
        const c2 = b.grid[ii + nx * (jj + ny * kk)];
        const ca = this._centroid(a), cb = this._centroid(c2);
        const rest = Math.hypot(ca[0] - cb[0], ca[1] - cb[1], ca[2] - cb[2]);
        const iface = { a, b: c2, fa: f, fb: f - 1, rest, broken: false, weak: 0 };
        this.ifaces.push(iface);
        this.cells[a]['if' + f] = this.ifaces.length - 1;
        this.cells[c2]['if' + (f - 1)] = this.ifaces.length - 1;
      }
    }
    this.bodies.push(b);
    this._finalize();
    return b;
  }

  _finalize() {
    this.tetIdxA = Int32Array.from(this.tetIdx);
    this.invDmA = Float64Array.from(this.invDm);
    this.restVolA = Float64Array.from(this.restVol);
    this.restEdgeA = Float64Array.from(this.restEdge);
    this.tetBody = new Int32Array(this.restVol.length);
    for (let t = 0; t < this.restVol.length; t++) this.tetBody[t] = this.cells[this.tetCell[t]].body;
    this.recomputeMass();
    this.rebuildSurface();
    for (let i = 0; i < this.nn * 3; i++) this.p[i] = this.x[i];
  }

  setMaterial(bodyId, E, toughness, nu) {
    const b = this.bodies[bodyId];
    if (E != null) b.E = E;
    if (toughness != null) b.toughness = toughness;
    if (nu != null) b.nu = nu;
  }

  _vol(ids) {
    const x = this.x;
    const a = ids[0] * 3, b = ids[1] * 3, c = ids[2] * 3, d = ids[3] * 3;
    const e1x = x[b] - x[a], e1y = x[b + 1] - x[a + 1], e1z = x[b + 2] - x[a + 2];
    const e2x = x[c] - x[a], e2y = x[c + 1] - x[a + 1], e2z = x[c + 2] - x[a + 2];
    const e3x = x[d] - x[a], e3y = x[d + 1] - x[a + 1], e3z = x[d + 2] - x[a + 2];
    return (e1x * (e2y * e3z - e2z * e3y) - e1y * (e2x * e3z - e2z * e3x) + e1z * (e2x * e3y - e2y * e3x)) / 6;
  }

  _invDm(ids) {
    const x = this.x;
    const a = ids[0] * 3;
    const m = [];
    for (let c = 1; c < 4; c++) { const o = ids[c] * 3; m.push(x[o] - x[a], x[o + 1] - x[a + 1], x[o + 2] - x[a + 2]); }
    // 列：m[0..2]=e1, m[3..5]=e2, m[6..8]=e3；Dm 行主序 Dm[r][c] = e_c[r]
    const a00 = m[0], a10 = m[1], a20 = m[2], a01 = m[3], a11 = m[4], a21 = m[5], a02 = m[6], a12 = m[7], a22 = m[8];
    const det = a00 * (a11 * a22 - a12 * a21) - a01 * (a10 * a22 - a12 * a20) + a02 * (a10 * a21 - a11 * a20);
    const id = 1 / det;
    // 行主序逆矩阵
    return [
      (a11 * a22 - a12 * a21) * id, (a02 * a21 - a01 * a22) * id, (a01 * a12 - a02 * a11) * id,
      (a12 * a20 - a10 * a22) * id, (a00 * a22 - a02 * a20) * id, (a02 * a10 - a00 * a12) * id,
      (a10 * a21 - a11 * a20) * id, (a01 * a20 - a00 * a21) * id, (a00 * a11 - a01 * a10) * id,
    ];
  }

  _centroid(ci, out) {
    const n = this.cells[ci].nodes, x = this.x;
    let sx = 0, sy = 0, sz = 0;
    for (let c = 0; c < 8; c++) { const o = n[c] * 3; sx += x[o]; sy += x[o + 1]; sz += x[o + 2]; }
    out = out || [0, 0, 0];
    out[0] = sx / 8; out[1] = sy / 8; out[2] = sz / 8;
    return out;
  }

  recomputeMass() {
    this.mass.fill(0, 0, this.nn);
    const T = this.tetIdxA, V = this.restVolA;
    for (let t = 0; t < V.length; t++) {
      const dm = V[t] * this.bodies[this.tetBody[t]].density / 4;
      for (let c = 0; c < 4; c++) this.mass[T[t * 4 + c]] += dm;
    }
    for (let i = 0; i < this.nn; i++) this.w[i] = this.mass[i] > 0 ? 1 / this.mass[i] : 0;
  }

  rebuildSurface() {
    this.surf.fill(0, 0, this.nn);
    for (const b of this.bodies) { b.faces = []; b.crackFaces = []; }
    for (let ci = 0; ci < this.cells.length; ci++) {
      const cell = this.cells[ci];
      const b = this.bodies[cell.body];
      for (let f = 0; f < 6; f++) {
        const ii = cell.i + DIRS[f][0], jj = cell.j + DIRS[f][1], kk = cell.k + DIRS[f][2];
        let boundary = false, crack = false;
        if (ii < 0 || jj < 0 || kk < 0 || ii >= b.nx || jj >= b.ny || kk >= b.nz) boundary = true;
        else {
          const ifi = cell['if' + f];
          if (ifi !== undefined && this.ifaces[ifi].broken) { boundary = true; crack = true; }
        }
        if (!boundary) continue;
        const q = FACES[f].map((c) => cell.nodes[c]);
        (crack ? b.crackFaces : b.faces).push(q[0], q[1], q[2], q[0], q[2], q[3]);
        for (const n of q) this.surf[n] = 1;
      }
    }
    this._labelComponents();
    // 球-果冻碰撞用的三角形表（外表面 + 裂面）
    for (const b of this.bodies) b.tris = Int32Array.from(b.faces.concat(b.crackFaces));
    this.dirty = true;
  }

  _labelComponents() {
    const parent = new Int32Array(this.cells.length);
    for (let i = 0; i < parent.length; i++) parent[i] = i;
    const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    for (const f of this.ifaces) if (!f.broken) { const ra = find(f.a), rb = find(f.b); if (ra !== rb) parent[ra] = rb; }
    const compOfCell = new Int32Array(this.cells.length);
    const remap = new Map();
    for (let i = 0; i < this.cells.length; i++) {
      const r = find(i);
      if (!remap.has(r)) remap.set(r, remap.size);
      compOfCell[i] = remap.get(r);
    }
    this.compOfCell = compOfCell;
    for (const b of this.bodies) b.comps = 0;
    const seen = new Set();
    for (let i = 0; i < this.cells.length; i++) {
      const c = this.cells[i];
      for (let k = 0; k < 8; k++) this.nodeComp[c.nodes[k]] = compOfCell[i];
      const key = compOfCell[i];
      if (!seen.has(key)) { seen.add(key); this.bodies[c.body].comps++; }
    }
  }

  // ---------- 断裂 ----------
  _breakInterface(fi) {
    const f = this.ifaces[fi];
    if (f.broken) return;
    f.broken = true;
    const A = this.cells[f.a];
    const b = this.bodies[A.body];
    // 裂尖应力集中：同一平面内相邻界面削弱，使裂缝沿面扩展
    const dir = f.fa; // 1,3,5
    const axis = (dir - 1) / 2;
    const others = [0, 1, 2].filter((a) => a !== axis);
    for (const ax of others) for (const s of [-2, -1, 1, 2]) {
      const di = [0, 0, 0]; di[ax] = s;
      const inc = Math.abs(s) === 1 ? 0.34 : 0.16;
      const ii = A.i + di[0], jj = A.j + di[1], kk = A.k + di[2];
      if (ii < 0 || jj < 0 || kk < 0 || ii >= b.nx || jj >= b.ny || kk >= b.nz) continue;
      const nc = this.cells[b.grid[ii + b.nx * (jj + b.ny * kk)]];
      const nfi = nc['if' + dir];
      if (nfi !== undefined) { const g = this.ifaces[nfi]; g.weak = Math.min(0.78, g.weak + inc); }
    }
    // 受影响的 4 个原始节点重新分配副本
    const corners = FACES[f.fa];
    const touched = new Set();
    for (const c of corners) this._splitNode(b, A.orig[c], touched);
    // 更新四面体索引
    for (const ci of touched) {
      const cell = this.cells[ci];
      for (let t = cell.tet0; t < cell.tet0 + 5; t++) for (let c = 0; c < 4; c++) this.tetIdxA[t * 4 + c] = cell.nodes[this.tetCorner[t * 4 + c]];
    }
    this.events.push({ type: 'crack', body: b.id, pos: this._centroid(f.a), strength: 1 });
    b.crackT = this.time;
    this._needSurface = true;
  }

  _splitNode(b, orig, touched) {
    const list = b.inc[orig - b.node0]; // ci*8+c
    const n = list.length;
    const cells = list.map((e) => e >> 3), corner = list.map((e) => e & 7);
    const par = cells.map((_, i) => i);
    const find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const A = this.cells[cells[i]], B = this.cells[cells[j]];
      const d = Math.abs(A.i - B.i) + Math.abs(A.j - B.j) + Math.abs(A.k - B.k);
      if (d !== 1) continue;
      let fdir;
      if (B.i > A.i) fdir = 1; else if (B.i < A.i) fdir = 0; else if (B.j > A.j) fdir = 3; else if (B.j < A.j) fdir = 2; else if (B.k > A.k) fdir = 5; else fdir = 4;
      const fi = A['if' + fdir];
      if (fi === undefined || this.ifaces[fi].broken) continue;
      par[find(i)] = find(j);
    }
    const claimed = new Set();
    const groups = new Map();
    for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
    for (const g of groups.values()) {
      const cur = this.cells[cells[g[0]]].nodes[corner[g[0]]];
      let target = cur;
      if (claimed.has(cur)) {
        if (this.nn >= this.NCAP) return;
        target = this.nn++;
        for (let k = 0; k < 3; k++) { this.x[target * 3 + k] = this.x[cur * 3 + k]; this.p[target * 3 + k] = this.p[cur * 3 + k]; this.v[target * 3 + k] = this.v[cur * 3 + k]; }
        this.nodeBody[target] = this.nodeBody[cur];
      }
      claimed.add(target);
      for (const i of g) { this.cells[cells[i]].nodes[corner[i]] = target; touched.add(cells[i]); }
    }
  }

  // 只允许竖直裂面，且平行裂面之间至少隔 3 个体素：碎块是成块的楔形，不会剥出薄片
  _crackAllowed(fi) {
    const f = this.ifaces[fi];
    if (f.fa === 3) return false;
    const A = this.cells[f.a];
    const b = this.bodies[A.body];
    const ax = f.fa === 1 ? 0 : 2;
    for (const s of [-3, -2, -1, 1, 2, 3]) {
      const ii = A.i + (ax === 0 ? s : 0), kk = A.k + (ax === 2 ? s : 0);
      if (ii < 0 || kk < 0 || ii >= b.nx || kk >= b.nz) continue;
      const nc = this.cells[b.grid[ii + b.nx * (A.j + b.ny * kk)]];
      const g = nc['if' + f.fa];
      if (g !== undefined && this.ifaces[g].broken) return false;
    }
    return true;
  }

  _smallSide(start, skipIf, limit) {
    const seen = this._bfsSeen || (this._bfsSeen = new Map());
    seen.clear();
    const q = [start]; seen.set(start, 1);
    while (q.length) {
      const c = q.pop();
      const cell = this.cells[c];
      for (let f = 0; f < 6; f++) {
        const fi = cell['if' + f];
        if (fi === undefined || fi === skipIf) continue;
        const g = this.ifaces[fi];
        if (g.broken) continue;
        const n = g.a === c ? g.b : g.a;
        if (seen.has(n)) continue;
        seen.set(n, 1);
        if (seen.size >= limit) return false;
        q.push(n);
      }
    }
    return true;
  }

  checkFracture() {
    const cen = this._cen || (this._cen = new Float64Array(this.cells.length * 3));
    const x = this.x;
    for (let ci = 0; ci < this.cells.length; ci++) {
      const n = this.cells[ci].nodes;
      let sx = 0, sy = 0, sz = 0;
      for (let c = 0; c < 8; c++) { const o = n[c] * 3; sx += x[o]; sy += x[o + 1]; sz += x[o + 2]; }
      cen[ci * 3] = sx / 8; cen[ci * 3 + 1] = sy / 8; cen[ci * 3 + 2] = sz / 8;
    }
    let broke = 0;
    const cand = [];
    for (const b of this.bodies) {
      if (!b.crackQueue || !b.crackQueue.length) continue;
      const n = Math.min(b.crackQueue.length, 8);
      for (const [, gi] of b.crackQueue.splice(0, n)) {
        if (this.ifaces[gi].broken || !this._crackAllowed(gi)) continue;
        if (this._smallSide(this.ifaces[gi].a, gi, 10) || this._smallSide(this.ifaces[gi].b, gi, 10)) continue;
        this._breakInterface(gi); broke++;
      }
    }
    for (let fi = 0; fi < this.ifaces.length; fi++) {
      const f = this.ifaces[fi];
      if (f.broken) continue;
      const b = this.bodies[this.cells[f.a].body];
      if (!(b.toughness < 50)) continue;
      const dx = cen[f.a * 3] - cen[f.b * 3], dy = cen[f.a * 3 + 1] - cen[f.b * 3 + 1], dz = cen[f.a * 3 + 2] - cen[f.b * 3 + 2];
      const e = Math.sqrt(dx * dx + dy * dy + dz * dz) / f.rest - 1;
      if (e > (this.maxE[this.cells[f.a].body] || 0)) this.maxE[this.cells[f.a].body] = e;
      const thr = b.toughness * (1 - f.weak);
      if (b.pending && !b.damaged && e > b.toughness) b.pending.cnt++;
      if (e > thr) cand.push([e / thr, fi]);
    }
    cand.sort((a, b) => b[0] - a[0]);
    for (const b of this.bodies) if (b.pending && !b.damaged) { b.pending.over = Math.max(b.pending.over, b.pending.cnt); b.pending.cnt = 0; }
    // 冲击造成的损伤：某个果冻第一次超限时，从受击处沿两个竖直面向外扩展损伤，
    // 超限越多损伤范围越大（只开裂 → 被砸开）；之后仍由应变判据逐个断开界面。
    for (const [ratio, fi] of cand) {
      const A = this.cells[this.ifaces[fi].a];
      const b = this.bodies[A.body];
      if (b.damaged) continue;
      if (!b.pending) { b.pending = { t: this.time, cell: A, ratio, cnt: 0, over: 0 }; continue; }
      if (ratio > b.pending.ratio) b.pending.ratio = ratio;
    }
    for (const b of this.bodies) {
      if (b.damaged || !b.pending || this.time - b.pending.t < 0.012) continue;
      b.damaged = true;
      const A = b.pending.cell, ratio = b.pending.ratio;
      // 冲击轻重：撞击动能 / (刚度 × 结实程度²) 决定裂纹能走多远（只开裂 → 裂穿 → 砸开）
      let ke = 0;
      for (const bl of this.balls) if (bl.impactBody === b.id && this.time - bl.impactT < 0.4) ke = Math.max(ke, bl.impactKE);
      const sev = ke / (b.E * b.toughness * b.toughness);
      const ext = Math.max(b.nx, b.nz) * Math.min(1.4, Math.max(0.12, (sev - 0.002) * 100));
      b.severity = sev;
      b.crackQueue = [];
      for (let gi = 0; gi < this.ifaces.length; gi++) {
        const g = this.ifaces[gi];
        const C = this.cells[g.a];
        if (C.body !== b.id) continue;
        let onPlane = false, d = 0;
        if (g.fa === 1 && C.i === A.i) { onPlane = true; d = Math.hypot(C.k - A.k, (C.j - A.j) * 0.6); }
        if (g.fa === 5 && C.k === A.k) { onPlane = true; d = Math.hypot(C.i - A.i, (C.j - A.j) * 0.6); }
        if (!onPlane) continue;
        const k = 1 - d / ext;
        if (k > 0) g.weak = Math.max(g.weak, Math.min(0.975, 1.3 * k));
        // 损伤足够重的界面在随后几毫秒内由受击处向外依次断开（裂纹扩展）
        if (k > 0.22) b.crackQueue.push([d, gi]);
      }
      b.crackQueue.sort((p, q) => p[0] - q[0]);
    }
    const links = this._links || (this._links = new Int8Array(this.cells.length));
    if (cand.length) {
      links.fill(0);
      for (const f of this.ifaces) if (!f.broken) { links[f.a]++; links[f.b]++; }
    }
    for (const [, fi] of cand) {
      if (broke >= 24) break;
      const f = this.ifaces[fi];
      // 不产生小碎渣：断开后任一侧连通的体素少于 10 个就不断（碎块至少是成块的果冻）
      if (links[f.a] <= 1 || links[f.b] <= 1 || !this._crackAllowed(fi)) continue;
      if (this._smallSide(f.a, fi, 10) || this._smallSide(f.b, fi, 10)) continue;
      this._breakInterface(fi); links[f.a]--; links[f.b]--; broke++;
    }
    if (this._needSurface) { this._needSurface = false; this.recomputeMass(); this.rebuildSurface(); }
    return broke;
  }

  // ---------- 球 ----------
  addBall(o) {
    const ball = {
      x: o.pos.slice(), p: o.pos.slice(), v: (o.vel || [0, 0, 0]).slice(), r: o.r, m: o.m, w: 1 / o.m,
      q: [0, 0, 0, 1], om: [0, 0, 0], kind: o.kind || 'steel', id: this.balls.length, contact: 0, lastHit: -1, mesh: null,
      vpre: [0, 0, 0], onJelly: 0, prevOnJelly: 0,
    };
    this.balls.push(ball);
    return ball;
  }

  // ---------- 主循环 ----------
  step(dt, nSub) {
    const h = dt / nSub;
    for (let s = 0; s < nSub; s++) {
      this._substep(h);
      this.stepCount++;
      if ((this.stepCount & 1) === 0) this.checkFracture();
    }
    this.time += dt;
  }

  _substep(h) {
    const x = this.x, p = this.p, v = this.v, w = this.w, nn = this.nn, g = this.g;
    for (let i = 0; i < nn; i++) {
      if (w[i] === 0) continue;
      const o = i * 3;
      v[o + 1] += g * h;
      p[o] = x[o]; p[o + 1] = x[o + 1]; p[o + 2] = x[o + 2];
      x[o] += v[o] * h; x[o + 1] += v[o + 1] * h; x[o + 2] += v[o + 2] * h;
    }
    for (const b of this.balls) {
      b.v[1] += g * h;
      b.p[0] = b.x[0]; b.p[1] = b.x[1]; b.p[2] = b.x[2];
      b.vpre[0] = b.v[0]; b.vpre[1] = b.v[1]; b.vpre[2] = b.v[2];
      b.x[0] += b.v[0] * h; b.x[1] += b.v[1] * h; b.x[2] += b.v[2] * h;
      b.prevOnJelly = b.onJelly; b.onJelly = 0;
    }
    this._solveTets(h);
    this._limitEdges();
    this._ballJelly();
    this._ballBall();
    this._ground(h);
    if (this._needNodeContacts()) this._nodeContacts();
    // 速度更新 + 阻尼
    for (let i = 0; i < nn; i++) {
      if (w[i] === 0) continue;
      const o = i * 3;
      const damp = Math.max(0, 1 - this.bodies[this.nodeBody[i]].damping * h);
      v[o] = (x[o] - p[o]) / h * damp; v[o + 1] = (x[o + 1] - p[o + 1]) / h * damp; v[o + 2] = (x[o + 2] - p[o + 2]) / h * damp;
      const sp2 = v[o] * v[o] + v[o + 1] * v[o + 1] + v[o + 2] * v[o + 2];
      if (sp2 > 36) { const k = 6 / Math.sqrt(sp2); v[o] *= k; v[o + 1] *= k; v[o + 2] *= k; }
    }
    for (const b of this.balls) {
      for (let k = 0; k < 3; k++) b.v[k] = (b.x[k] - b.p[k]) / h;
      this._ballRestitution(b, h);
      // 姿态：滚动角速度
      const qd = this._quatIntegrate(b.q, b.om, h); b.q = qd;
      b.om[0] *= 1 - 0.2 * h; b.om[1] *= 1 - 0.2 * h; b.om[2] *= 1 - 0.2 * h;
      if (b.onJelly && !b.prevOnJelly) {
        b.impactKE = 0.5 * b.m * (b.vpre[0] * b.vpre[0] + b.vpre[1] * b.vpre[1] + b.vpre[2] * b.vpre[2]); b.impactT = this.time; b.impactBody = b.lastBody;
        const sp = -b.vpre[1];
        this.events.push({ type: 'jellyHit', strength: Math.hypot(b.vpre[0], b.vpre[1], b.vpre[2]) * Math.sqrt(b.m), pos: b.x.slice(), ball: b.id, vy: sp });
      }
      if (!b.onJelly && b.prevOnJelly && b.v[1] > 0.6) this.events.push({ type: 'rebound', strength: b.v[1], pos: b.x.slice() });
    }
  }

  _quatIntegrate(q, w, h) {
    const [x, y, z, ww] = q;
    const ox = w[0], oy = w[1], oz = w[2];
    const nx = x + 0.5 * h * (ww * ox + y * oz - z * oy);
    const ny = y + 0.5 * h * (ww * oy + z * ox - x * oz);
    const nz = z + 0.5 * h * (ww * oz + x * oy - y * ox);
    const nw = ww + 0.5 * h * (-x * ox - y * oy - z * oz);
    const l = Math.hypot(nx, ny, nz, nw);
    return [nx / l, ny / l, nz / l, nw / l];
  }

  _solveTets(h) {
    const x = this.x, w = this.w, T = this.tetIdxA, IM = this.invDmA, V = this.restVolA, TB = this.tetBody;
    const nt = V.length;
    const h2 = h * h;
    const bodies = this.bodies;
    const muA = bodies.map((b) => b.E / (2 * (1 + b.nu)));
    const laA = bodies.map((b) => b.E * b.nu / ((1 + b.nu) * (1 - 2 * b.nu)));
    for (let t = 0; t < nt; t++) {
      const i0 = T[t * 4] * 3, i1 = T[t * 4 + 1] * 3, i2 = T[t * 4 + 2] * 3, i3 = T[t * 4 + 3] * 3;
      const w0 = w[i0 / 3], w1 = w[i1 / 3], w2 = w[i2 / 3], w3 = w[i3 / 3];
      const m = t * 9;
      const b00 = IM[m], b01 = IM[m + 1], b02 = IM[m + 2], b10 = IM[m + 3], b11 = IM[m + 4], b12 = IM[m + 5], b20 = IM[m + 6], b21 = IM[m + 7], b22 = IM[m + 8];
      const mu = muA[TB[t]], la = laA[TB[t]];
      const vol = V[t];
      for (let pass = 0; pass < 2; pass++) {
        // Ds 列 = e1,e2,e3
        const e1x = x[i1] - x[i0], e1y = x[i1 + 1] - x[i0 + 1], e1z = x[i1 + 2] - x[i0 + 2];
        const e2x = x[i2] - x[i0], e2y = x[i2 + 1] - x[i0 + 1], e2z = x[i2 + 2] - x[i0 + 2];
        const e3x = x[i3] - x[i0], e3y = x[i3 + 1] - x[i0 + 1], e3z = x[i3 + 2] - x[i0 + 2];
        // F = Ds * Dm^-1 ，F 的列 f0,f1,f2
        const f0x = e1x * b00 + e2x * b10 + e3x * b20, f0y = e1y * b00 + e2y * b10 + e3y * b20, f0z = e1z * b00 + e2z * b10 + e3z * b20;
        const f1x = e1x * b01 + e2x * b11 + e3x * b21, f1y = e1y * b01 + e2y * b11 + e3y * b21, f1z = e1z * b01 + e2z * b11 + e3z * b21;
        const f2x = e1x * b02 + e2x * b12 + e3x * b22, f2y = e1y * b02 + e2y * b12 + e3y * b22, f2z = e1z * b02 + e2z * b12 + e3z * b22;
        let C, alpha, g0x, g0y, g0z, g1x, g1y, g1z, g2x, g2y, g2z;
        if (pass === 0) {
          const r2 = f0x * f0x + f0y * f0y + f0z * f0z + f1x * f1x + f1y * f1y + f1z * f1z + f2x * f2x + f2y * f2y + f2z * f2z;
          C = Math.sqrt(r2);
          if (C < 1e-9) continue;
          alpha = 1 / (mu * vol);
          const ic = 1 / C;
          // dC/dF = F / C
          g0x = f0x * ic; g0y = f0y * ic; g0z = f0z * ic; g1x = f1x * ic; g1y = f1y * ic; g1z = f1z * ic; g2x = f2x * ic; g2y = f2y * ic; g2z = f2z * ic;
        } else {
          // dC/dF = cof(F)：列 f1×f2, f2×f0, f0×f1
          g0x = f1y * f2z - f1z * f2y; g0y = f1z * f2x - f1x * f2z; g0z = f1x * f2y - f1y * f2x;
          g1x = f2y * f0z - f2z * f0y; g1y = f2z * f0x - f2x * f0z; g1z = f2x * f0y - f2y * f0x;
          g2x = f0y * f1z - f0z * f1y; g2y = f0z * f1x - f0x * f1z; g2z = f0x * f1y - f0y * f1x;
          const det = f0x * g0x + f0y * g0y + f0z * g0z;
          C = det - (1 + mu / la);
          alpha = 1 / (la * vol);
        }
        // 节点梯度：G = dC/dF * Dm^-T  → 第 j 列 = sum_k dC/dF[:,k] * invDm[j][k]
        const q1x = g0x * b00 + g1x * b01 + g2x * b02, q1y = g0y * b00 + g1y * b01 + g2y * b02, q1z = g0z * b00 + g1z * b01 + g2z * b02;
        const q2x = g0x * b10 + g1x * b11 + g2x * b12, q2y = g0y * b10 + g1y * b11 + g2y * b12, q2z = g0z * b10 + g1z * b11 + g2z * b12;
        const q3x = g0x * b20 + g1x * b21 + g2x * b22, q3y = g0y * b20 + g1y * b21 + g2y * b22, q3z = g0z * b20 + g1z * b21 + g2z * b22;
        const q0x = -q1x - q2x - q3x, q0y = -q1y - q2y - q3y, q0z = -q1z - q2z - q3z;
        const wsum = w0 * (q0x * q0x + q0y * q0y + q0z * q0z) + w1 * (q1x * q1x + q1y * q1y + q1z * q1z) + w2 * (q2x * q2x + q2y * q2y + q2z * q2z) + w3 * (q3x * q3x + q3y * q3y + q3z * q3z);
        const den = wsum + alpha / h2;
        if (den < 1e-12) continue;
        const dl = -C / den;
        x[i0] += dl * w0 * q0x; x[i0 + 1] += dl * w0 * q0y; x[i0 + 2] += dl * w0 * q0z;
        x[i1] += dl * w1 * q1x; x[i1 + 1] += dl * w1 * q1y; x[i1 + 2] += dl * w1 * q1z;
        x[i2] += dl * w2 * q2x; x[i2 + 1] += dl * w2 * q2y; x[i2 + 2] += dl * w2 * q2z;
        x[i3] += dl * w3 * q3x; x[i3 + 1] += dl * w3 * q3y; x[i3 + 2] += dl * w3 * q3z;
      }
    }
  }

  // 拉伸上限：任何四面体的边都不超过静止长度的 2.2 倍。被压到翻转的单元在分裂后失去支撑时，
  // 节点不会被甩成长尖刺（XPBD 的硬性应变限制）。
  _limitEdges() {
    const x = this.x, w = this.w, T = this.tetIdxA, RE = this.restEdgeA, nt = this.restVolA.length;
    const k = 2.2;
    for (let t = 0; t < nt; t++) {
      for (let e = 0; e < 6; e++) {
        const i = T[t * 4 + TET_EDGES[e][0]], j = T[t * 4 + TET_EDGES[e][1]];
        const a = i * 3, b = j * 3;
        const dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2];
        const L2 = dx * dx + dy * dy + dz * dz;
        const Lmax = RE[t * 6 + e] * k;
        if (L2 <= Lmax * Lmax) continue;
        const L = Math.sqrt(L2), ws = w[i] + w[j];
        if (ws === 0) continue;
        const c = (L - Lmax) / (L * ws);
        x[a] -= dx * c * w[i]; x[a + 1] -= dy * c * w[i]; x[a + 2] -= dz * c * w[i];
        x[b] += dx * c * w[j]; x[b + 1] += dy * c * w[j]; x[b + 2] += dz * c * w[j];
      }
    }
  }

  _ground(h) {
    const x = this.x, p = this.p, nn = this.nn, T = this.table;
    const mu = T.mu;
    for (let i = 0; i < nn; i++) {
      const o = i * 3;
      if (x[o + 1] < T.y) {
        const pen = T.y - x[o + 1];
        x[o + 1] = T.y;
        const dx = x[o] - p[o], dz = x[o + 2] - p[o + 2];
        const dt = Math.hypot(dx, dz);
        if (dt < mu * pen * 1.2) { x[o] = p[o]; x[o + 2] = p[o + 2]; }
        else { const k = mu * pen / dt; x[o] -= dx * k; x[o + 2] -= dz * k; }
      }
      if (x[o] < -T.hx) x[o] = -T.hx; else if (x[o] > T.hx) x[o] = T.hx;
      if (x[o + 2] < -T.hz) x[o + 2] = -T.hz; else if (x[o + 2] > T.hz) x[o + 2] = T.hz;
    }
    for (const b of this.balls) {
      const fl = T.y + b.r;
      if (b.x[1] < fl) {
        b.x[1] = fl;
        b.ground = true;
        // 滚动摩擦：位移的切向分量转化为滚动
        const dx = b.x[0] - b.p[0], dz = b.x[2] - b.p[2];
        b.x[0] -= dx * 0.004; b.x[2] -= dz * 0.004;
        b.om[0] = (dz / h) / b.r; b.om[2] = -(dx / h) / b.r;
        if (b.vpre[1] < -0.8) this.events.push({ type: 'tableHit', strength: -b.vpre[1] * Math.sqrt(b.m), pos: b.x.slice() });
      } else b.ground = false;
      const lim = [T.hx - b.r, T.hz - b.r];
      if (b.x[0] < -lim[0]) { b.x[0] = -lim[0]; b.wallX = 1; } else if (b.x[0] > lim[0]) { b.x[0] = lim[0]; b.wallX = 1; }
      if (b.x[2] < -lim[1]) { b.x[2] = -lim[1]; b.wallZ = 1; } else if (b.x[2] > lim[1]) { b.x[2] = lim[1]; b.wallZ = 1; }
    }
  }

  _ballRestitution(b, h) {
    if (b.ground && b.vpre[1] < -0.5) b.v[1] = -0.45 * b.vpre[1];
    if (b.wallX) { b.v[0] = -0.5 * b.vpre[0]; b.wallX = 0; this.events.push({ type: 'rimHit', strength: Math.abs(b.vpre[0]) * Math.sqrt(b.m), pos: b.x.slice() }); }
    if (b.wallZ) { b.v[2] = -0.5 * b.vpre[2]; b.wallZ = 0; this.events.push({ type: 'rimHit', strength: Math.abs(b.vpre[2]) * Math.sqrt(b.m), pos: b.x.slice() }); }
    if (b.bbHit) {
      const o = b.bbHit; b.bbHit = null;
      const n = o.n, e = 0.55;
      const rv = (b.vpre[0] - o.other.vpre[0]) * n[0] + (b.vpre[1] - o.other.vpre[1]) * n[1] + (b.vpre[2] - o.other.vpre[2]) * n[2];
      if (rv < -0.3) {
        const cur = (b.v[0] - o.other.v[0]) * n[0] + (b.v[1] - o.other.v[1]) * n[1] + (b.v[2] - o.other.v[2]) * n[2];
        const J = (-e * rv - cur) / (b.w + o.other.w);
        for (let k = 0; k < 3; k++) { b.v[k] += J * b.w * n[k]; o.other.v[k] -= J * o.other.w * n[k]; }
      }
    }
  }

  _ballBall() {
    const B = this.balls;
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j];
      const dx = a.x[0] - b.x[0], dy = a.x[1] - b.x[1], dz = a.x[2] - b.x[2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz), R = a.r + b.r;
      if (d < R && d > 1e-9) {
        const n = [dx / d, dy / d, dz / d];
        const C = d - R, ws = a.w + b.w;
        for (let k = 0; k < 3; k++) { a.x[k] -= C * a.w / ws * n[k]; b.x[k] += C * b.w / ws * n[k]; }
        const rv = (a.vpre[0] - b.vpre[0]) * n[0] + (a.vpre[1] - b.vpre[1]) * n[1] + (a.vpre[2] - b.vpre[2]) * n[2];
        if (rv < -0.3 && !a.bbHit) {
          a.bbHit = { other: b, n };
          this.events.push({ type: 'ballHit', strength: -rv * Math.sqrt(Math.min(a.m, b.m)), pos: a.x.slice(), kinds: [a.kind, b.kind] });
        }
      }
    }
  }

  _ballJelly() {
    const x = this.x, w = this.w;
    for (const ball of this.balls) {
      const c = ball.x, R = ball.r;
      for (const b of this.bodies) {
        // 包围盒粗筛
        if (!b.bbox) continue;
        const bb = b.bbox;
        if (c[0] + R < bb[0] || c[0] - R > bb[3] || c[1] + R < bb[1] || c[1] - R > bb[4] || c[2] + R < bb[2] || c[2] - R > bb[5]) continue;
        const tris = b.tris;
        const nExt = b.faces.length;
        const maxPen = t0crack(b, this.time) ? 0.0025 : 0.008;
        for (let t = 0; t < tris.length; t += 3) {
          const ia = tris[t], ib = tris[t + 1], ic = tris[t + 2];
          const ax = x[ia * 3], ay = x[ia * 3 + 1], az = x[ia * 3 + 2];
          const bx = x[ib * 3], by = x[ib * 3 + 1], bz = x[ib * 3 + 2];
          const cx = x[ic * 3], cy = x[ic * 3 + 1], cz = x[ic * 3 + 2];
          // 快速剔除
          const mnx = Math.min(ax, bx, cx), mxx = Math.max(ax, bx, cx);
          if (c[0] + R < mnx || c[0] - R > mxx) continue;
          const mny = Math.min(ay, by, cy), mxy = Math.max(ay, by, cy);
          if (c[1] + R < mny || c[1] - R > mxy) continue;
          const mnz = Math.min(az, bz, cz), mxz = Math.max(az, bz, cz);
          if (c[2] + R < mnz || c[2] - R > mxz) continue;
          const r = closestTri(c[0], c[1], c[2], ax, ay, az, bx, by, bz, cx, cy, cz);
          const qx = r[0], qy = r[1], qz = r[2], u = r[3], v = r[4], ww = r[5];
          let nx = c[0] - qx, ny = c[1] - qy, nz = c[2] - qz;
          let d = Math.sqrt(nx * nx + ny * ny + nz * nz);
          // 三角形外法线
          const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
          let tx = e1y * e2z - e1z * e2y, ty = e1z * e2x - e1x * e2z, tz = e1x * e2y - e1y * e2x;
          const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= tl; ty /= tl; tz /= tl;
          let C;
          if (d > 1e-7) {
            nx /= d; ny /= d; nz /= d;
            const side = nx * tx + ny * ty + nz * tz;
            if (side < 0) {
              // 球心已越过该面：只在很浅时处理，深处交给其他三角形；裂面不做反向推（刚裂开时裂面常穿过球）
              if (t >= nExt || d > R * 0.6) continue;
              nx = tx; ny = ty; nz = tz; C = -d - R;
            } else {
              if (d >= R) continue;
              C = d - R;
            }
          } else { if (t >= nExt) continue; nx = tx; ny = ty; nz = tz; C = -R; }
          // 每个子步的修正量有上限：刚露出的裂面若与球重叠，分几步慢慢推开，不会被一下甩飞
          if (C < -maxPen) C = -maxPen;
          const wa = w[ia], wb = w[ib], wc = w[ic];
          const ws = ball.w + wa * u * u + wb * v * v + wc * ww * ww;
          const dl = -C / ws;
          c[0] += ball.w * dl * nx; c[1] += ball.w * dl * ny; c[2] += ball.w * dl * nz;
          x[ia * 3] -= wa * u * dl * nx; x[ia * 3 + 1] -= wa * u * dl * ny; x[ia * 3 + 2] -= wa * u * dl * nz;
          x[ib * 3] -= wb * v * dl * nx; x[ib * 3 + 1] -= wb * v * dl * ny; x[ib * 3 + 2] -= wb * v * dl * nz;
          x[ic * 3] -= wc * ww * dl * nx; x[ic * 3 + 1] -= wc * ww * dl * ny; x[ic * 3 + 2] -= wc * ww * dl * nz;
          ball.onJelly = 1;
          ball.lastBody = b.id;
          // 球在果冻面上滚动
          const dxb = c[0] - ball.p[0], dzb = c[2] - ball.p[2];
          ball.om[0] = ball.om[0] * 0.9 + 0.1 * (dzb / 0.0015) / R; ball.om[2] = ball.om[2] * 0.9 - 0.1 * (dxb / 0.0015) / R;
        }
      }
    }
  }

  updateBBoxes() {
    for (const b of this.bodies) {
      const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      const tr = b.tris;
      const x = this.x;
      for (let t = 0; t < tr.length; t++) {
        const o = tr[t] * 3;
        if (x[o] < bb[0]) bb[0] = x[o]; if (x[o] > bb[3]) bb[3] = x[o];
        if (x[o + 1] < bb[1]) bb[1] = x[o + 1]; if (x[o + 1] > bb[4]) bb[4] = x[o + 1];
        if (x[o + 2] < bb[2]) bb[2] = x[o + 2]; if (x[o + 2] > bb[5]) bb[5] = x[o + 2];
      }
      b.bbox = bb;
    }
  }

  _needNodeContacts() {
    // 只有不同果冻的包围盒相互靠近，或某个果冻已碎成多块时，才做表面节点间的碰撞
    if (this.bodies.some((b) => b.comps > 1)) return true;
    const m = (this.contactR || 0.018) * 2;
    for (let i = 0; i < this.bodies.length; i++) for (let j = i + 1; j < this.bodies.length; j++) {
      const a = this.bodies[i].bbox, b = this.bodies[j].bbox;
      if (!a || !b) continue;
      if (a[0] - m < b[3] && b[0] - m < a[3] && a[1] - m < b[4] && b[1] - m < a[4] && a[2] - m < b[5] && b[2] - m < a[5]) return true;
    }
    return false;
  }

  _nodeContacts() {
    // 不同果冻 / 不同碎块的表面节点之间的排斥（空间哈希）
    const rc = this.contactR || 0.018;
    const x = this.x, w = this.w, nn = this.nn, surf = this.surf, comp = this.nodeComp;
    const inv = 1 / rc;
    const map = this._hash || (this._hash = new Map());
    map.clear();
    const list = [];
    for (let i = 0; i < nn; i++) {
      if (!surf[i]) continue;
      const kx = Math.floor(x[i * 3] * inv), ky = Math.floor(x[i * 3 + 1] * inv), kz = Math.floor(x[i * 3 + 2] * inv);
      const key = (kx * 73856093) ^ (ky * 19349663) ^ (kz * 83492791);
      let a = map.get(key); if (!a) { a = []; map.set(key, a); }
      a.push(i); list.push(i);
    }
    const rc2 = rc * rc;
    for (const i of list) {
      const kx = Math.floor(x[i * 3] * inv), ky = Math.floor(x[i * 3 + 1] * inv), kz = Math.floor(x[i * 3 + 2] * inv);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (let oz = -1; oz <= 1; oz++) {
        const key = ((kx + ox) * 73856093) ^ ((ky + oy) * 19349663) ^ ((kz + oz) * 83492791);
        const a = map.get(key); if (!a) continue;
        for (const j of a) {
          if (j <= i || comp[j] === comp[i]) continue;
          const dx = x[i * 3] - x[j * 3], dy = x[i * 3 + 1] - x[j * 3 + 1], dz = x[i * 3 + 2] - x[j * 3 + 2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= rc2) continue;
          const d = Math.sqrt(d2) || 1e-6;
          const ws = w[i] + w[j]; if (ws === 0) continue;
          const C = (d - rc) / ws;
          let nx = dx / d, ny = dy / d, nz = dz / d;
          if (d2 < 1e-12) { nx = 0; ny = 1; nz = 0; }
          x[i * 3] -= w[i] * C * nx; x[i * 3 + 1] -= w[i] * C * ny; x[i * 3 + 2] -= w[i] * C * nz;
          x[j * 3] += w[j] * C * nx; x[j * 3 + 1] += w[j] * C * ny; x[j * 3 + 2] += w[j] * C * nz;
        }
      }
    }
  }
}

function t0crack(b, time) { return b.crackT != null && time - b.crackT < 0.25; }

// 点到三角形最近点（Ericson），返回 [qx,qy,qz,u,v,w]（重心坐标对应 a,b,c）
const _cr = new Float64Array(6);
function closestTri(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const r = _cr;
  if (d1 <= 0 && d2 <= 0) { r[0] = ax; r[1] = ay; r[2] = az; r[3] = 1; r[4] = 0; r[5] = 0; return r; }
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { r[0] = bx; r[1] = by; r[2] = bz; r[3] = 0; r[4] = 1; r[5] = 0; return r; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); r[0] = ax + v * abx; r[1] = ay + v * aby; r[2] = az + v * abz; r[3] = 1 - v; r[4] = v; r[5] = 0; return r; }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { r[0] = cx; r[1] = cy; r[2] = cz; r[3] = 0; r[4] = 0; r[5] = 1; return r; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const ww = d2 / (d2 - d6); r[0] = ax + ww * acx; r[1] = ay + ww * acy; r[2] = az + ww * acz; r[3] = 1 - ww; r[4] = 0; r[5] = ww; return r; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const ww = (d4 - d3) / ((d4 - d3) + (d5 - d6)); r[0] = bx + ww * (cx - bx); r[1] = by + ww * (cy - by); r[2] = bz + ww * (cz - bz); r[3] = 0; r[4] = 1 - ww; r[5] = ww; return r; }
  const den = 1 / (va + vb + vc);
  const v = vb * den, ww = vc * den;
  r[0] = ax + abx * v + acx * ww; r[1] = ay + aby * v + acy * ww; r[2] = az + abz * v + acz * ww; r[3] = 1 - v - ww; r[4] = v; r[5] = ww;
  return r;
}
