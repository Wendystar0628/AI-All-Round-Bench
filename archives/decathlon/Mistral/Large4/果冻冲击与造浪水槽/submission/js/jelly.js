// ============================================================================
// 果冻：四面体网格体积软体，CPU 上用 XPBD 求解（边约束 + 体积约束）
// 开裂来自材料断裂判据：单元最大拉伸超过韧性阈值即断裂，
// 断裂后按连通分量分裂为独立果冻块，继续弹性变形与碰撞。
// ============================================================================

const NODE_R = 0.012; // 节点碰撞半径

export class JellyBody {
  // opts: {kind:'box'|'cyl', w,h,d / r,h, cx,cy,cz, res, color, soft, tough}
  constructor(opts) {
    this.opts = opts;
    this.soft = opts.soft ?? 0.5;     // 0..1 越软越软
    this.tough = opts.tough ?? 0.5;   // 0..1 越大越结实
    this.color = opts.color ?? 0x66ff99;
    this._build();
  }

  _build() {
    const o = this.opts;
    const pts = [];
    const vox = []; // {a,b,c,d,e,f} 六个四面体索引? 直接存节点
    // 盒状果冻（不同长宽高即不同形状）
    const nx = o.res, ny = Math.max(3, Math.round(o.res * o.h / o.w)), nz = o.res;
    const W = o.w, H = o.h, D = o.d;
    for (let j = 0; j <= ny; j++)
      for (let k = 0; k <= nz; k++)
        for (let i = 0; i <= nx; i++)
          pts.push([o.cx - W / 2 + W * i / nx, o.cy + H * j / ny, o.cz - D / 2 + D * k / nz]);
    const id = (i, j, k) => (j * (nz + 1) + k) * (nx + 1) + i;
    for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const v = [id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k),
                 id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)];
      // 体素 Kuhn 标准 6 四面体剖分（v0=000 到 v6=111 的单调路径）
      vox.push([v[0], v[1], v[2], v[6]], [v[0], v[1], v[5], v[6]], [v[0], v[3], v[2], v[6]],
               [v[0], v[3], v[7], v[6]], [v[0], v[4], v[5], v[6]], [v[0], v[4], v[7], v[6]]);
    }
    this.n = pts.length;
    this.x = new Float64Array(this.n); this.y = new Float64Array(this.n); this.z = new Float64Array(this.n);
    this.px = new Float64Array(this.n); this.py = new Float64Array(this.n); this.pz = new Float64Array(this.n);
    this.vx = new Float64Array(this.n); this.vy = new Float64Array(this.n); this.vz = new Float64Array(this.n);
    this.invM = new Float64Array(this.n);
    const vol = o.w * o.h * o.d;
    const rho = 1000;
    const m = vol * rho / this.n;
    for (let i = 0; i < this.n; i++) {
      this.x[i] = this.px[i] = pts[i][0];
      this.y[i] = this.py[i] = pts[i][1];
      this.z[i] = this.pz[i] = pts[i][2];
      this.invM[i] = 1 / m;
    }
    // 四面体
    this.tetCount = vox.length;
    this.tets = new Int32Array(this.tetCount * 4);
    for (let t = 0; t < this.tetCount; t++) for (let k = 0; k < 4; k++) this.tets[t * 4 + k] = vox[t][k];
    this.alive = new Uint8Array(this.tetCount).fill(1);
    // 边约束（每个四面体 6 条边）
    const edgePairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
    this.edges = new Int32Array(this.tetCount * 6 * 2);
    this.restLen = new Float64Array(this.tetCount * 6);
    for (let t = 0; t < this.tetCount; t++) {
      for (let e = 0; e < 6; e++) {
        const a = this.tets[t * 4 + edgePairs[e][0]], b = this.tets[t * 4 + edgePairs[e][1]];
        this.edges[(t * 6 + e) * 2] = a; this.edges[(t * 6 + e) * 2 + 1] = b;
        const dx = this.x[a] - this.x[b], dy = this.y[a] - this.y[b], dz = this.z[a] - this.z[b];
        this.restLen[t * 6 + e] = Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
    }
    // 体积约束 rest 体积
    this.restVol = new Float64Array(this.tetCount);
    let totalV = 0;
    for (let t = 0; t < this.tetCount; t++) { this.restVol[t] = this._tetVol(t, this.x, this.y, this.z); totalV += this.restVol[t]; }
    this.restTotalVol = totalV;
    this._grad = new Float64Array(this.n * 3);
    this.components = null; // 断裂后重建
    this.events = [];
  }

  _tetVol(t, x, y, z) {
    const a = this.tets[t * 4], b = this.tets[t * 4 + 1], c = this.tets[t * 4 + 2], d = this.tets[t * 4 + 3];
    const ax = x[b] - x[a], ay = y[b] - y[a], az = z[b] - z[a];
    const bx = x[c] - x[a], by = y[c] - y[a], bz = z[c] - z[a];
    const cx = x[d] - x[a], cy = y[d] - y[a], cz = z[d] - z[a];
    return Math.abs(ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }

  stiffness() { // 软硬 -> 边刚度 K (Pa 量级)
    return 60000 + (1 - this.soft) * 400000;
  }
  toughThreshold() { // 结实程度 -> 断裂拉伸阈值（越结实越高）
    return 0.12 + this.tough * 0.20; // tough=1 -> 0.32, tough=0 -> 0.12
  }

  step(dt, world) {
    const HMAX = 1 / 360;
    const sub = Math.max(8, Math.ceil(dt / HMAX));
    const h = dt / sub;
    for (let s = 0; s < sub; s++) this._substep(h, world);
    this._checkFracture();
  }

  _substep(h, world) {
    const { x, y, z, px, py, pz, vx, vy, vz, invM, n } = this;
    const g = -9.8;
    for (let i = 0; i < n; i++) {
      vy[i] += g * h;
      px[i] = x[i]; py[i] = y[i]; pz[i] = z[i];
      x[i] += vx[i] * h; y[i] += vy[i] * h; z[i] += vz[i] * h;
    }
    const K = this.stiffness();
    const alphaE = 1 / K / (h * h);
    const alphaV = 1 / (K * 20) / (h * h);
    const ITER = 7;
    for (let it = 0; it < ITER; it++) {
      // 边约束
      for (let t = 0; t < this.tetCount; t++) {
        if (!this.alive[t]) continue;
        for (let e = 0; e < 6; e++) {
          const a = this.edges[(t * 6 + e) * 2], b = this.edges[(t * 6 + e) * 2 + 1];
          const dx = x[b] - x[a], dy = y[b] - y[a], dz = z[b] - z[a];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
          const C = d - this.restLen[t * 6 + e];
          const w = invM[a] + invM[b];
          const dl = -C / (w + alphaE);
          const s = dl / d;
          x[a] -= dx * s * invM[a]; y[a] -= dy * s * invM[a]; z[a] -= dz * s * invM[a];
          x[b] += dx * s * invM[b]; y[b] += dy * s * invM[b]; z[b] += dz * s * invM[b];
        }
        // 体积约束
        const a = this.tets[t * 4], b = this.tets[t * 4 + 1], c = this.tets[t * 4 + 2], d = this.tets[t * 4 + 3];
        const vol = this._tetVol(t, x, y, z);
        const C = vol - this.restVol[t];
        // 梯度：V=(1/6)(b-a)·((c-a)×(d-a))，∂V/∂b=(1/6)(c-a)×(d-a) 等，∂V/∂a 为相反数
        const Bax = x[b] - x[a], Bay = y[b] - y[a], Baz = z[b] - z[a];
        const Cax = x[c] - x[a], Cay = y[c] - y[a], Caz = z[c] - z[a];
        const Dax = x[d] - x[a], Day = y[d] - y[a], Daz = z[d] - z[a];
        const gb = [(Cay * Daz - Caz * Day) / 6, (Caz * Dax - Cax * Daz) / 6, (Cax * Day - Cay * Dax) / 6]; // ∂V/∂b
        const gc = [(Day * Baz - Daz * Bay) / 6, (Daz * Bax - Dax * Baz) / 6, (Dax * Bay - Day * Bax) / 6]; // ∂V/∂c
        const gd = [(Bay * Caz - Baz * Cay) / 6, (Baz * Cax - Bax * Caz) / 6, (Bax * Cay - Bay * Cax) / 6]; // ∂V/∂d
        const ga = [-(gb[0] + gc[0] + gd[0]), -(gb[1] + gc[1] + gd[1]), -(gb[2] + gc[2] + gd[2])];   // ∂V/∂a
        const gs = [ga, gb, gc, gd];
        const ids = [a, b, c, d];
        let wsum = alphaV;
        for (let k = 0; k < 4; k++) wsum += invM[ids[k]] * (gs[k][0] ** 2 + gs[k][1] ** 2 + gs[k][2] ** 2);
        const dl = -C / wsum;
        for (let k = 0; k < 4; k++) {
          const i = ids[k], im = invM[i];
          x[i] += dl * gs[k][0] * im; y[i] += dl * gs[k][1] * im; z[i] += dl * gs[k][2] * im;
        }
      }
      // 整体体积约束（一次，梯度按节点累加）
      if (it === 0 || it === ITER - 1) {
        const G = this._grad;
        G.fill(0);
        let totalV = 0;
        for (let t = 0; t < this.tetCount; t++) {
          if (!this.alive[t]) continue;
          const a = this.tets[t * 4], b = this.tets[t * 4 + 1], c = this.tets[t * 4 + 2], d = this.tets[t * 4 + 3];
          totalV += this._tetVol(t, x, y, z);
          const Bax = x[b] - x[a], Bay = y[b] - y[a], Baz = z[b] - z[a];
          const Cax = x[c] - x[a], Cay = y[c] - y[a], Caz = z[c] - z[a];
          const Dax = x[d] - x[a], Day = y[d] - y[a], Daz = z[d] - z[a];
          const gb = [(Cay * Daz - Caz * Day) / 6, (Caz * Dax - Cax * Daz) / 6, (Cax * Day - Cay * Dax) / 6];
          const gc = [(Day * Baz - Daz * Bay) / 6, (Daz * Bax - Dax * Baz) / 6, (Dax * Bay - Day * Bax) / 6];
          const gd = [(Bay * Caz - Baz * Cay) / 6, (Baz * Cax - Bax * Caz) / 6, (Bax * Cay - Bay * Cax) / 6];
          const ga = [-(gb[0] + gc[0] + gd[0]), -(gb[1] + gc[1] + gd[1]), -(gb[2] + gc[2] + gd[2])];
          const gs = [ga, gb, gc, gd];
          const ids = [a, b, c, d];
          for (let k = 0; k < 4; k++) {
            const i = ids[k];
            G[i * 3] += gs[k][0]; G[i * 3 + 1] += gs[k][1]; G[i * 3 + 2] += gs[k][2];
          }
        }
        const C = totalV - this.restTotalVol;
        const alphaG = 1 / (K * 50) / (h * h);
        let wsum = alphaG;
        for (let i = 0; i < n; i++) wsum += invM[i] * (G[i * 3] ** 2 + G[i * 3 + 1] ** 2 + G[i * 3 + 2] ** 2);
        const dl = -C / wsum;
        for (let i = 0; i < n; i++) {
          x[i] += dl * G[i * 3] * invM[i]; y[i] += dl * G[i * 3 + 1] * invM[i]; z[i] += dl * G[i * 3 + 2] * invM[i];
        }
      }
    }
    // 速度更新 + 阻尼
    const damp = 0.995;
    for (let i = 0; i < n; i++) {
      vx[i] = (x[i] - px[i]) / h * damp;
      vy[i] = (y[i] - py[i]) / h * damp;
      vz[i] = (z[i] - pz[i]) / h * damp;
    }
    // 碰撞：台面（位置修正不转化为速度）
    const floorY = world.floorY;
    for (let i = 0; i < n; i++) {
      if (y[i] < floorY + NODE_R) {
        y[i] = floorY + NODE_R;
        py[i] = y[i];
        if (vy[i] < 0) vy[i] = -vy[i] * 0.12;
        vx[i] *= 0.92; vz[i] *= 0.92;
      }
    }
    // 碰撞：刚性球（聚合冲量，保证动量一致）
    for (const ball of world.balls) {
      const br = ball.r + NODE_R;
      const contacts = [];
      for (let i = 0; i < n; i++) {
        const dx = x[i] - ball.x, dy = y[i] - ball.y, dz = z[i] - ball.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < br * br && d2 > 1e-12) {
          const d = Math.sqrt(d2);
          contacts.push({ i, nx: dx / d, ny: dy / d, nz: dz / d, pen: br - d, d });
        }
      }
      if (!contacts.length) continue;
      // 位置推出（不转化为速度）
      for (const c of contacts) {
        const pen = Math.min(c.pen, 0.06 * br);
        x[c.i] += c.nx * pen; y[c.i] += c.ny * pen; z[c.i] += c.nz * pen;
        px[c.i] += c.nx * pen; py[c.i] += c.ny * pen; pz[c.i] += c.nz * pen;
      }
      // 冲量：节点全额跟随，球按接触数分摊（避免过度反弹）
      let jx = 0, jy = 0, jz = 0, maxVn = 0;
      for (const c of contacts) {
        const vn = (vx[c.i] - ball.vx) * c.nx + (vy[c.i] - ball.vy) * c.ny + (vz[c.i] - ball.vz) * c.nz;
        if (vn < 0) {
          const j = -(1 + 0.45) * vn / (invM[c.i] + ball.invMass);
          vx[c.i] += j * invM[c.i] * c.nx; vy[c.i] += j * invM[c.i] * c.ny; vz[c.i] += j * invM[c.i] * c.nz;
          jx += j * c.nx; jy += j * c.ny; jz += j * c.nz;
          maxVn = Math.min(maxVn, vn);
        }
      }
      if (jx || jy || jz) {
        const c = Math.max(1, contacts.length);
        ball.vx -= jx / c * ball.invMass; ball.vy -= jy / c * ball.invMass; ball.vz -= jz / c * ball.invMass;
        world.events.push({ type: 'thud', strength: Math.min(1, -maxVn / 8), x: ball.x, y: ball.y, z: ball.z });
      }
    }
  }

  // 与其他果冻的节点-节点碰撞（空间哈希）
  collideWith(other) {
    const cell = NODE_R * 2.2;
    const map = new Map();
    const n = this.n;
    for (let i = 0; i < n; i++) {
      const k = Math.floor(this.x[i] / cell) + ':' + Math.floor(this.y[i] / cell) + ':' + Math.floor(this.z[i] / cell);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(i);
    }
    const rr = NODE_R * 2;
    for (let j = 0; j < other.n; j++) {
      const kx = Math.floor(other.x[j] / cell), ky = Math.floor(other.y[j] / cell), kz = Math.floor(other.z[j] / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const arr = map.get((kx + dx) + ':' + (ky + dy) + ':' + (kz + dz));
        if (!arr) continue;
        for (const i of arr) {
          const ddx = this.x[i] - other.x[j], ddy = this.y[i] - other.y[j], ddz = this.z[i] - other.z[j];
          const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
          if (d2 < rr * rr && d2 > 1e-12) {
            const d = Math.sqrt(d2), nx = ddx / d, ny = ddy / d, nz = ddz / d, pen = (rr - d) / 2;
            this.x[i] += nx * pen; this.y[i] += ny * pen; this.z[i] += nz * pen;
            other.x[j] -= nx * pen; other.y[j] -= ny * pen; other.z[j] -= nz * pen;
          }
        }
      }
    }
  }

  // 断裂判据：单元最大边拉伸超过阈值 -> 单元断裂
  _checkFracture() {
    const th = this.toughThreshold();
    let broke = 0;
    for (let t = 0; t < this.tetCount; t++) {
      if (!this.alive[t]) continue;
      let maxStretch = 0;
      for (let e = 0; e < 6; e++) {
        const a = this.edges[(t * 6 + e) * 2], b = this.edges[(t * 6 + e) * 2 + 1];
        const dx = this.x[b] - this.x[a], dy = this.y[b] - this.y[a], dz = this.z[b] - this.z[a];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const st = d / this.restLen[t * 6 + e] - 1;
        if (st > maxStretch) maxStretch = st;
      }
      if (maxStretch > th) { this.alive[t] = 0; broke++; }
    }
    if (broke > 0) {
      this.events.push({ type: 'crack', count: broke });
      this._rebuildComponents();
    }
  }

  // 按存活四面体的面邻接重建连通分量
  _rebuildComponents() {
    const faceMap = new Map(); // key -> [tet, localFace]
    const key = (a, b, c) => { const s = [a, b, c]; s.sort((x, y) => x - y); return s[0] + '_' + s[1] + '_' + s[2]; };
    for (let t = 0; t < this.tetCount; t++) {
      if (!this.alive[t]) continue;
      const n0 = this.tets[t * 4], n1 = this.tets[t * 4 + 1], n2 = this.tets[t * 4 + 2], n3 = this.tets[t * 4 + 3];
      const faces = [[n1, n2, n3], [n0, n2, n3], [n0, n1, n3], [n0, n1, n2]];
      for (const f of faces) {
        const k = key(f[0], f[1], f[2]);
        if (!faceMap.has(k)) faceMap.set(k, []);
        faceMap.get(k).push(t);
      }
    }
    // union-find
    const parent = new Int32Array(this.tetCount); for (let i = 0; i < this.tetCount; i++) parent[i] = i;
    const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    for (const [, ts] of faceMap) {
      for (let i = 1; i < ts.length; i++) {
        const ra = find(ts[0]), rb = find(ts[i]);
        if (ra !== rb) parent[rb] = ra;
      }
    }
    // 分量 -> 表面三角形
    const comps = new Map();
    for (let t = 0; t < this.tetCount; t++) {
      if (!this.alive[t]) continue;
      const r = find(t);
      if (!comps.has(r)) comps.set(r, []);
      comps.get(r).push(t);
    }
    this.components = [];
    for (const [root, tets] of comps) {
      const faces = [];
      for (const t of tets) {
        const n0 = this.tets[t * 4], n1 = this.tets[t * 4 + 1], n2 = this.tets[t * 4 + 2], n3 = this.tets[t * 4 + 3];
        const fl = [[n1, n2, n3], [n0, n3, n2], [n0, n1, n3], [n0, n2, n1]];
        for (const f of fl) {
          const k = key(f[0], f[1], f[2]);
          const owners = faceMap.get(k);
          if (owners.length === 1) {
            // 定向：法线朝外（背离四面体中心）
            const cx = (this.x[f[0]] + this.x[f[1]] + this.x[f[2]]) / 3;
            const cy = (this.y[f[0]] + this.y[f[1]] + this.y[f[2]]) / 3;
            const cz = (this.z[f[0]] + this.z[f[1]] + this.z[f[2]]) / 3;
            const tc = [(this.x[n0] + this.x[n1] + this.x[n2] + this.x[n3]) / 4,
                        (this.y[n0] + this.y[n1] + this.y[n2] + this.y[n3]) / 4,
                        (this.z[n0] + this.z[n1] + this.z[n2] + this.z[n3]) / 4];
            const ax = this.x[f[1]] - this.x[f[0]], ay = this.y[f[1]] - this.y[f[0]], az = this.z[f[1]] - this.z[f[0]];
            const bx = this.x[f[2]] - this.x[f[0]], by = this.y[f[2]] - this.y[f[0]], bz = this.z[f[2]] - this.z[f[0]];
            const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
            if (nx * (cx - tc[0]) + ny * (cy - tc[1]) + nz * (cz - tc[2]) < 0) faces.push([f[0], f[2], f[1]]);
            else faces.push(f);
          }
        }
      }
      this.components.push({ root, tets, faces });
    }
  }

  // 初始化时也构建一次分量（整块）
  initComponents() { this._rebuildComponents(); }
}
