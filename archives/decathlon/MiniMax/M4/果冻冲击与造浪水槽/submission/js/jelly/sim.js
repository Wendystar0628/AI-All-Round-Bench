/* 果冻软体：四面体 XPBD（边长 + 体积约束）、断裂判据与节点分裂、球—果冻—台面接触 */
(function (root) {
  'use strict';

  const EDGE_PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
  const FACES = [[1, 2, 3], [0, 3, 2], [0, 1, 3], [0, 2, 1]];
  const HASH_TABLE = 8192;

  // ---- 移动四面体查表（Kuhn 剖分，与相邻单元共面一致，表面封闭） ----
  const KUHN = [[0, 1, 3, 7], [0, 1, 5, 7], [0, 2, 3, 7], [0, 2, 6, 7], [0, 4, 5, 7], [0, 4, 6, 7]];
  const TET_EDGES = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
  const MT = new Int8Array(16 * 7);
  const KUHN_FLIP = new Uint8Array(6);
  (function buildMT() {
    const ref = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (let mask = 0; mask < 16; mask++) {
      const ins = [], outs = [];
      for (let v = 0; v < 4; v++) ((mask >> v) & 1 ? ins : outs).push(v);
      const pts = [];
      for (const i of ins) for (const o of outs) {
        const e = TET_EDGES.findIndex((p) => (p[0] === i && p[1] === o) || (p[0] === o && p[1] === i));
        pts.push({ e, p: [(ref[i][0] + ref[o][0]) / 2, (ref[i][1] + ref[o][1]) / 2, (ref[i][2] + ref[o][2]) / 2] });
      }
      const cen = (arr) => { const c = [0, 0, 0]; for (const v of arr) { c[0] += ref[v][0]; c[1] += ref[v][1]; c[2] += ref[v][2]; } return [c[0] / arr.length, c[1] / arr.length, c[2] / arr.length]; };
      const n = sub(cen(outs), cen(ins));
      let order = pts.map((_, i) => i);
      if (pts.length === 4) {
        const c = [0, 0, 0]; for (const q of pts) { c[0] += q.p[0] / 4; c[1] += q.p[1] / 4; c[2] += q.p[2] / 4; }
        const u = sub(pts[0].p, c);
        const w = cross(n, u);
        const ang = pts.map((q) => Math.atan2(dot(sub(q.p, c), w), dot(sub(q.p, c), u)));
        order.sort((a, b) => ang[a] - ang[b]);
      }
      const tris = pts.length === 0 ? [] : pts.length === 3 ? [[order[0], order[1], order[2]]] : [[order[0], order[1], order[2]], [order[0], order[2], order[3]]];
      const out = [];
      for (const t of tris) {
        const nn = cross(sub(pts[t[1]].p, pts[t[0]].p), sub(pts[t[2]].p, pts[t[0]].p));
        if (dot(nn, n) < 0) out.push(t[0], t[2], t[1]); else out.push(t[0], t[1], t[2]);
      }
      MT[mask * 7] = out.length;
      for (let k = 0; k < out.length; k++) MT[mask * 7 + 1 + k] = pts[out[k]].e;
    }
    const corner = (c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1];
    for (let t = 0; t < 6; t++) {
      const a = corner(KUHN[t][0]), b = corner(KUHN[t][1]), c = corner(KUHN[t][2]), d = corner(KUHN[t][3]);
      KUHN_FLIP[t] = dot(sub(b, a), cross(sub(c, a), sub(d, a))) < 0 ? 1 : 0;
    }
  })();

  class SoftBody {
    constructor(mesh, opt) {
      this.name = opt.name || 'jelly';
      this.h = mesh.h;
      this.density = opt.density || 1000;
      const n = mesh.n, m = mesh.tets.length / 4;
      this.n = n; this.m = m;
      this.cap = n * 2 + 64;
      this.x = new Float32Array(this.cap * 3);
      this.xp = new Float32Array(this.cap * 3);
      this.v = new Float32Array(this.cap * 3);
      this.x0 = new Float32Array(this.cap * 3);
      this.xPrevTick = new Float32Array(this.cap * 3);
      this.xPrevTick.set(mesh.pos);
      this.w = new Float32Array(this.cap);
      this.nodeActive = new Uint8Array(this.cap);
      this.nodePiece = new Int32Array(this.cap);
      this.nodeStress = new Float32Array(this.cap);
      this.nodeSurface = new Uint8Array(this.cap);
      this.x.set(mesh.pos); this.x0.set(mesh.pos);
      this.nodeActive.fill(1);
      this.lat = mesh.lat; this.nodeLat = mesh.nodeLat; this.latFirst = mesh.latFirst; this.sdfAll = mesh.sdfAll; this.latPos = mesh.latPos;
      this.nodeCrack = new Uint8Array(this.cap);
      this.pieces = new Map();
      this.edgeVert = new Int32Array(mesh.lat.N * 7);
      this.smoothIters = 3;
      this.tets = Uint32Array.from(mesh.tets);
      this.tetVol0 = new Float32Array(m);
      this.tetActive = new Uint8Array(m).fill(1);
      this.tetEdges = new Uint32Array(m * 6);
      this.tetAlphaV = new Float32Array(m);
      this.tetRatio = new Float32Array(m).fill(1);
      this.dmInv = new Float32Array(m * 9);
      this.brokenCount = 0;
      this.version = 0;
      this.needRelax = false; this.touched = false; this.maxStress = 0;
      this.pieceBase = 0;
      this.pieceCount = 1;
      this.damp = opt.damp !== undefined ? opt.damp : 0.12;
      this.edgeDamp = opt.edgeDamp !== undefined ? opt.edgeDamp : 0.5;
      this.setMaterial(opt.stiffness !== undefined ? opt.stiffness : 0.4, opt.toughness !== undefined ? opt.toughness : 0.6);
      this._buildEdges();
      this._computeMass();
      this._buildDmInv();
      this._buildFaces();
      this._markSurface();
      this._buildPieces();
    }

    // 静止形状矩阵的逆，用于由四面体求形变梯度 F = Ds·Dm⁻¹
    _buildDmInv() {
      const x = this.x0, T = this.tets;
      for (let t = 0; t < this.m; t++) {
        const a = T[t * 4] * 3, b = T[t * 4 + 1] * 3, c = T[t * 4 + 2] * 3, d = T[t * 4 + 3] * 3;
        const m00 = x[b] - x[a], m10 = x[b + 1] - x[a + 1], m20 = x[b + 2] - x[a + 2];
        const m01 = x[c] - x[a], m11 = x[c + 1] - x[a + 1], m21 = x[c + 2] - x[a + 2];
        const m02 = x[d] - x[a], m12 = x[d + 1] - x[a + 1], m22 = x[d + 2] - x[a + 2];
        const c00 = m11 * m22 - m12 * m21, c01 = m02 * m21 - m01 * m22, c02 = m01 * m12 - m02 * m11;
        const det = m00 * c00 + m10 * c01 + m20 * c02;
        const id = det !== 0 ? 1 / det : 0;
        const o = t * 9;
        const D = this.dmInv;
        D[o] = c00 * id; D[o + 1] = c01 * id; D[o + 2] = c02 * id;
        D[o + 3] = (m12 * m20 - m10 * m22) * id; D[o + 4] = (m00 * m22 - m02 * m20) * id; D[o + 5] = (m02 * m10 - m00 * m12) * id;
        D[o + 6] = (m10 * m21 - m11 * m20) * id; D[o + 7] = (m01 * m20 - m00 * m21) * id; D[o + 8] = (m00 * m11 - m01 * m10) * id;
      }
    }

    // 主伸长：返回 [λmax, λmin]（由 C=FᵀF 的特征值开方）
    principalStretches(t, x) {
      const T = this.tets, D = this.dmInv;
      const a = T[t * 4] * 3, b = T[t * 4 + 1] * 3, c = T[t * 4 + 2] * 3, d = T[t * 4 + 3] * 3;
      const ax = x[a], ay = x[a + 1], az = x[a + 2];
      const s00 = x[b] - ax, s10 = x[b + 1] - ay, s20 = x[b + 2] - az;
      const s01 = x[c] - ax, s11 = x[c + 1] - ay, s21 = x[c + 2] - az;
      const s02 = x[d] - ax, s12 = x[d + 1] - ay, s22 = x[d + 2] - az;
      const o = t * 9;
      const f00 = s00 * D[o] + s01 * D[o + 3] + s02 * D[o + 6], f01 = s00 * D[o + 1] + s01 * D[o + 4] + s02 * D[o + 7], f02 = s00 * D[o + 2] + s01 * D[o + 5] + s02 * D[o + 8];
      const f10 = s10 * D[o] + s11 * D[o + 3] + s12 * D[o + 6], f11 = s10 * D[o + 1] + s11 * D[o + 4] + s12 * D[o + 7], f12 = s10 * D[o + 2] + s11 * D[o + 5] + s12 * D[o + 8];
      const f20 = s20 * D[o] + s21 * D[o + 3] + s22 * D[o + 6], f21 = s20 * D[o + 1] + s21 * D[o + 4] + s22 * D[o + 7], f22 = s20 * D[o + 2] + s21 * D[o + 5] + s22 * D[o + 8];
      const c00 = f00 * f00 + f10 * f10 + f20 * f20, c11 = f01 * f01 + f11 * f11 + f21 * f21, c22 = f02 * f02 + f12 * f12 + f22 * f22;
      const c01 = f00 * f01 + f10 * f11 + f20 * f21, c02 = f00 * f02 + f10 * f12 + f20 * f22, c12 = f01 * f02 + f11 * f12 + f21 * f22;
      const p1 = c01 * c01 + c02 * c02 + c12 * c12;
      let e1, e3;
      if (p1 < 1e-12) { e1 = Math.max(c00, c11, c22); e3 = Math.min(c00, c11, c22); }
      else {
        const q = (c00 + c11 + c22) / 3;
        const p2 = (c00 - q) * (c00 - q) + (c11 - q) * (c11 - q) + (c22 - q) * (c22 - q) + 2 * p1;
        const p = Math.sqrt(p2 / 6);
        const i1 = 1 / p;
        const b00 = (c00 - q) * i1, b11 = (c11 - q) * i1, b22 = (c22 - q) * i1, b01 = c01 * i1, b02 = c02 * i1, b12 = c12 * i1;
        let r = (b00 * (b11 * b22 - b12 * b12) - b01 * (b01 * b22 - b12 * b02) + b02 * (b01 * b12 - b11 * b02)) / 2;
        r = r > 1 ? 1 : r < -1 ? -1 : r;
        const phi = Math.acos(r) / 3;
        e1 = q + 2 * p * Math.cos(phi);
        e3 = q + 2 * p * Math.cos(phi + 2.0943951023931953);
      }
      return [Math.sqrt(Math.max(e1, 0)), Math.sqrt(Math.max(e3, 0))];
    }

    // 软硬 s∈[0,1] → 剪切模量；结实 t∈[0,1] → 临界拉伸/体积
    setMaterial(stiff, tough) {
      this.stiffness = stiff; this.toughness = tough;
      const mu = 1400 + stiff * 11000;           // Pa
      this.mu = mu;
      const kEdge = mu * this.h * 2.4;
      this.edgeAlpha = 1 / kEdge;
      const K = mu * 9 + 3000;
      for (let t = 0; t < this.m; t++) this.tetAlphaV[t] = this.tetVol0[t] / K;
      this.lamC = 1.75 + 1.25 * tough;      // 最大主伸长临界值
      this.lamMinC = 0.40 - 0.22 * tough;   // 最小主伸长临界值（压溃）
    }

    _tetVolume(t, x) {
      const T = this.tets, a = T[t * 4] * 3, b = T[t * 4 + 1] * 3, c = T[t * 4 + 2] * 3, d = T[t * 4 + 3] * 3;
      const ax = x[a], ay = x[a + 1], az = x[a + 2];
      const bx = x[b] - ax, by = x[b + 1] - ay, bz = x[b + 2] - az;
      const cx = x[c] - ax, cy = x[c + 1] - ay, cz = x[c + 2] - az;
      const dx = x[d] - ax, dy = x[d + 1] - ay, dz = x[d + 2] - az;
      return (bx * (cy * dz - cz * dy) + by * (cz * dx - cx * dz) + bz * (cx * dy - cy * dx)) / 6;
    }

    _computeMass() {
      const m = this.m, w = this.w;
      w.fill(0);
      for (let t = 0; t < m; t++) {
        const V = Math.abs(this._tetVolume(t, this.x0));
        this.tetVol0[t] = V;
        const mm = this.density * V / 4;
        for (let k = 0; k < 4; k++) w[this.tets[t * 4 + k]] += mm;
      }
      for (let i = 0; i < this.n; i++) w[i] = w[i] > 0 ? 1 / w[i] : 0;
    }

    _buildEdges() {
      const map = new Map();
      const E = [];
      const T = this.tets, m = this.m;
      const cur = new Int32Array(6);
      for (let t = 0; t < m; t++) {
        if (!this.tetActive[t]) continue;
        for (let k = 0; k < 6; k++) {
          let a = T[t * 4 + EDGE_PAIRS[k][0]], b = T[t * 4 + EDGE_PAIRS[k][1]];
          if (a > b) { const s = a; a = b; b = s; }
          const key = a * 1048576 + b;
          let id = map.get(key);
          if (id === undefined) { id = E.length / 2; map.set(key, id); E.push(a, b); }
          cur[k] = id;
        }
        for (let k = 0; k < 6; k++) this.tetEdges[t * 6 + k] = cur[k];
      }
      this.edges = Uint32Array.from(E);
      this.ne = E.length / 2;
      this.edgeRest = new Float32Array(this.ne);
      const x = this.x0, Ed = this.edges;
      for (let e = 0; e < this.ne; e++) {
        const i = Ed[2 * e] * 3, j = Ed[2 * e + 1] * 3;
        this.edgeRest[e] = Math.hypot(x[j] - x[i], x[j + 1] - x[i + 1], x[j + 2] - x[i + 2]);
      }
    }

    _buildFaces() {
      const map = new Map();
      const m = this.m, T = this.tets;
      this.faceNbr = new Int32Array(m * 4).fill(-1);
      for (let t = 0; t < m; t++) for (let f = 0; f < 4; f++) {
        const ids = [T[t * 4 + FACES[f][0]], T[t * 4 + FACES[f][1]], T[t * 4 + FACES[f][2]]].sort((a, b) => a - b);
        const key = ids[0] * 1099511627776 + ids[1] * 1048576 + ids[2];
        const o = map.get(key);
        if (o === undefined) map.set(key, t * 4 + f);
        else { this.faceNbr[t * 4 + f] = o >> 2; this.faceNbr[o] = t; }
      }
    }

    _markSurface() {
      this.nodeSurface.fill(0);
      const m = this.m, T = this.tets;
      for (let t = 0; t < m; t++) {
        if (!this.tetActive[t]) continue;
        for (let f = 0; f < 4; f++) {
          const nb = this.faceNbr[t * 4 + f];
          if (nb < 0 || !this.tetActive[nb]) {
            for (let k = 0; k < 3; k++) this.nodeSurface[T[t * 4 + FACES[f][k]]] = 1;
          }
        }
      }
    }

    _grow(extra) {
      if (this.n + extra <= this.cap) return;
      const cap = (this.n + extra) * 2;
      const g = (old, Type, k) => { const a = new Type(cap * k); a.set(old); return a; };
      this.x = g(this.x, Float32Array, 3); this.xp = g(this.xp, Float32Array, 3); this.v = g(this.v, Float32Array, 3);
      this.x0 = g(this.x0, Float32Array, 3); this.w = g(this.w, Float32Array, 1);
      this.xPrevTick = g(this.xPrevTick, Float32Array, 3);
      this.nodeActive = g(this.nodeActive, Uint8Array, 1); this.nodePiece = g(this.nodePiece, Int32Array, 1);
      this.nodeStress = g(this.nodeStress, Float32Array, 1); this.nodeSurface = g(this.nodeSurface, Uint8Array, 1);
      this.nodeCrack = g(this.nodeCrack, Uint8Array, 1);
      this.cap = cap;
    }

    integrate(h, g) {
      const x = this.x, xp = this.xp, v = this.v, w = this.w;
      const n3 = this.n * 3;
      for (let i = 0; i < n3; i += 3) {
        xp[i] = x[i]; xp[i + 1] = x[i + 1]; xp[i + 2] = x[i + 2];
      }
      for (let i = 0; i < this.n; i++) {
        if (w[i] === 0) continue;
        const k = i * 3;
        v[k + 1] -= g * h;
        x[k] += v[k] * h; x[k + 1] += v[k + 1] * h; x[k + 2] += v[k + 2] * h;
      }
    }

    solveEdges(h) {
      const x = this.x, w = this.w, E = this.edges, R = this.edgeRest;
      const a = this.edgeAlpha / (h * h);
      const ne = this.ne;
      for (let e = 0; e < ne; e++) {
        const ni = E[2 * e], nj = E[2 * e + 1];
        const wi = w[ni], wj = w[nj];
        const ws = wi + wj;
        if (ws === 0) continue;
        const i = ni * 3, j = nj * 3;
        const dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2];
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (len < 1e-9) continue;
        const s = (len - R[e]) / (ws + a) / len;
        const kx = dx * s, ky = dy * s, kz = dz * s;
        x[i] += wi * kx; x[i + 1] += wi * ky; x[i + 2] += wi * kz;
        x[j] -= wj * kx; x[j + 1] -= wj * ky; x[j + 2] -= wj * kz;
      }
    }

    solveVolumes(h) {
      const x = this.x, w = this.w, T = this.tets, m = this.m;
      const ih2 = 1 / (h * h);
      for (let t = 0; t < m; t++) {
        if (!this.tetActive[t]) continue;
        const na = T[t * 4], nb = T[t * 4 + 1], nc = T[t * 4 + 2], nd = T[t * 4 + 3];
        const wa = w[na], wb = w[nb], wc = w[nc], wd = w[nd];
        if (wa + wb + wc + wd === 0) continue;
        const a = na * 3, b = nb * 3, c = nc * 3, d = nd * 3;
        const ax = x[a], ay = x[a + 1], az = x[a + 2];
        const e1x = x[b] - ax, e1y = x[b + 1] - ay, e1z = x[b + 2] - az;
        const e2x = x[c] - ax, e2y = x[c + 1] - ay, e2z = x[c + 2] - az;
        const e3x = x[d] - ax, e3y = x[d + 1] - ay, e3z = x[d + 2] - az;
        // 梯度（×6）
        const gbx = e2y * e3z - e2z * e3y, gby = e2z * e3x - e2x * e3z, gbz = e2x * e3y - e2y * e3x;
        const gcx = e3y * e1z - e3z * e1y, gcy = e3z * e1x - e3x * e1z, gcz = e3x * e1y - e3y * e1x;
        const gdx = e1y * e2z - e1z * e2y, gdy = e1z * e2x - e1x * e2z, gdz = e1x * e2y - e1y * e2x;
        const gax = -(gbx + gcx + gdx), gay = -(gby + gcy + gdy), gaz = -(gbz + gcz + gdz);
        const V = (e1x * gbx + e1y * gby + e1z * gbz) / 6;
        const C = V - this.tetVol0[t];
        const sum = (wa * (gax * gax + gay * gay + gaz * gaz) + wb * (gbx * gbx + gby * gby + gbz * gbz) +
          wc * (gcx * gcx + gcy * gcy + gcz * gcz) + wd * (gdx * gdx + gdy * gdy + gdz * gdz)) / 36;
        const s = -C / (sum + this.tetAlphaV[t] * ih2) / 6;
        x[a] += wa * s * gax; x[a + 1] += wa * s * gay; x[a + 2] += wa * s * gaz;
        x[b] += wb * s * gbx; x[b + 1] += wb * s * gby; x[b + 2] += wb * s * gbz;
        x[c] += wc * s * gcx; x[c + 1] += wc * s * gcy; x[c + 2] += wc * s * gcz;
        x[d] += wd * s * gdx; x[d + 1] += wd * s * gdy; x[d + 2] += wd * s * gdz;
      }
    }

    updateVelocity(h) {
      const x = this.x, xp = this.xp, v = this.v, w = this.w;
      const ih = 1 / h;
      for (let i = 0; i < this.n; i++) {
        if (w[i] === 0) continue;
        const k = i * 3;
        v[k] = (x[k] - xp[k]) * ih; v[k + 1] = (x[k + 1] - xp[k + 1]) * ih; v[k + 2] = (x[k + 2] - xp[k + 2]) * ih;
      }
    }

    dampVelocities(dt) {
      const v = this.v, w = this.w, x = this.x, E = this.edges;
      const k = Math.max(0, 1 - this.damp * dt);
      const n3 = this.n * 3;
      for (let i = 0; i < n3; i++) v[i] *= k;
      const s = Math.min(0.9, this.edgeDamp * dt) * 0.5;
      for (let e = 0; e < this.ne; e++) {
        const ni = E[2 * e], nj = E[2 * e + 1];
        if (w[ni] === 0 || w[nj] === 0) continue;
        const i = ni * 3, j = nj * 3;
        const dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2];
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (len < 1e-9) continue;
        const nx = dx / len, ny = dy / len, nz = dz / len;
        const vr = (v[j] - v[i]) * nx + (v[j + 1] - v[i + 1]) * ny + (v[j + 2] - v[i + 2]) * nz;
        const f = vr * s;
        v[i] += nx * f; v[i + 1] += ny * f; v[i + 2] += nz * f;
        v[j] -= nx * f; v[j + 1] -= ny * f; v[j + 2] -= nz * f;
      }
    }

    // 断裂判据：单元最大主伸长 > 临界值（拉断）或最小主伸长 < 临界值（压溃）→ 单元失效
    checkFracture(maxFail) {
      const m = this.m, x = this.x, T = this.tets;
      const cand = [];
      const lam = this.lamC, lmin = this.lamMinC;
      this.nodeStress.fill(0);
      let maxSt = 0;
      for (let t = 0; t < m; t++) {
        if (!this.tetActive[t]) continue;
        const ps = this.principalStretches(t, x);
        this.tetRatio[t] = ps[0] * ps[1];
        const sev = Math.max((ps[0] - 1) / (lam - 1), (1 - ps[1]) / (1 - lmin));
        const st = Math.min(1.5, Math.max(0, sev));
        if (st > maxSt) maxSt = st;
        for (let k = 0; k < 4; k++) { const nd = T[t * 4 + k]; if (st > this.nodeStress[nd]) this.nodeStress[nd] = st; }
        if (sev > 1) cand.push(sev, t);
      }
      this.maxStress = maxSt;
      if (cand.length === 0) return 0;
      const list = [];
      for (let i = 0; i < cand.length; i += 2) list.push([cand[i], cand[i + 1]]);
      list.sort((a, b) => b[0] - a[0]);
      const lim = maxFail || Math.max(3, Math.floor(m * 0.03));
      const failed = Math.min(lim, list.length);
      for (let i = 0; i < failed; i++) {
        const t = list[i][1];
        this.tetActive[t] = 0;
        for (let k = 0; k < 4; k++) this.nodeCrack[T[t * 4 + k]] = 1;
      }
      this.brokenCount += failed;
      this._buildEdges();
      this._splitNodes();
      this._markSurface();
      this._buildPieces();
      this.version++;
      return failed;
    }

    // 失效单元把节点分成多个连通分量 → 复制节点，让碎块真正分开
    _splitNodes() {
      const T = this.tets, m = this.m, n = this.n;
      const parent = new Int32Array(n);
      for (let i = 0; i < n; i++) parent[i] = i;
      const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
      for (let t = 0; t < m; t++) {
        if (!this.tetActive[t]) continue;
        const r0 = find(T[t * 4]);
        for (let k = 1; k < 4; k++) { const r = find(T[t * 4 + k]); if (r !== r0) parent[r] = r0; }
      }
      const owner = new Int32Array(n).fill(-1);
      let split = 0;
      for (let t = 0; t < m; t++) {
        if (!this.tetActive[t]) continue;
        const comp = find(T[t * 4]);
        for (let k = 0; k < 4; k++) {
          const nd = T[t * 4 + k];
          if (owner[nd] === -1) owner[nd] = comp;
          else if (owner[nd] !== comp) {
            this._grow(1);
            const nn = this.n++;
            this.x.copyWithin(nn * 3, nd * 3, nd * 3 + 3);
            this.xp.copyWithin(nn * 3, nd * 3, nd * 3 + 3);
            this.v.copyWithin(nn * 3, nd * 3, nd * 3 + 3);
            this.w[nn] = this.w[nd];
            this.nodeActive[nn] = 1;
            this.nodeStress[nn] = this.nodeStress[nd];
            this.nodeCrack[nn] = this.nodeCrack[nd];
            this.xPrevTick.copyWithin(nn * 3, nd * 3, nd * 3 + 3);
            T[t * 4 + k] = nn;
            owner[nn] = comp;
            split++;
          }
        }
      }
      // 组件编号
      const comps = new Map();
      let ci = 0;
      for (let i = 0; i < this.n; i++) {
        if (owner[i] === -1) { this.nodeActive[i] = 0; this.w[i] = 0; this.nodeCrack[i] = 0; continue; }
        const c = find(owner[i]);
        let id = comps.get(c);
        if (id === undefined) { id = ci++; comps.set(c, id); }
        this.nodePiece[i] = this.pieceBase + id;
      }
      this.pieceBase += ci + 1;
      this.pieceCount = ci;
      return split;
    }

    // 记录上一物理步的节点位置，供渲染插值
    savePrev() { this.xPrevTick.set(this.x.subarray(0, this.n * 3)); }

    // 为每个碎块准备渲染数据：它拥有的晶格节点、周围外侧节点如何外推、涉及哪些晶格单元
    _buildPieces() {
      const L = this.lat, N = L.N, nxn = L.nxn, nyn = L.nyn, nzn = L.nzn;
      this.pieces.clear();
      const byPiece = new Map();
      for (let i = 0; i < this.n; i++) {
        if (!this.nodeActive[i]) continue;
        const p = this.nodePiece[i];
        let a = byPiece.get(p);
        if (!a) { a = []; byPiece.set(p, a); }
        a.push(i);
      }
      const stamp = new Int32Array(N);
      let st = 1;
      const x0 = this.x0, latPos = this.latPos;
      for (const [p, nodes] of byPiece) {
        const owner = new Int32Array(N).fill(-1);
        for (const nd of nodes) owner[this.nodeLat[nd]] = nd;
        const cells = [];
        const need = [];
        const sCell = st, sLat = st + 1;
        st += 2;
        for (const nd of nodes) {
          const lat = this.nodeLat[nd];
          const i = lat % nxn, j = ((lat / nxn) | 0) % nyn, k = (lat / (nxn * nyn)) | 0;
          for (let dk = -1; dk <= 0; dk++) for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) {
            const ci = i + di, cj = j + dj, ck = k + dk;
            if (ci < 0 || cj < 0 || ck < 0 || ci >= nxn - 1 || cj >= nyn - 1 || ck >= nzn - 1) continue;
            const cid = ci + cj * (nxn - 1) + ck * (nxn - 1) * (nyn - 1);
            if (stamp[cid] === sCell) continue;
            stamp[cid] = sCell;
            cells.push(cid);
            for (let c = 0; c < 8; c++) {
              const cl = (ci + (c & 1)) + (cj + ((c >> 1) & 1)) * nxn + (ck + ((c >> 2) & 1)) * nxn * nyn;
              if (owner[cl] < 0 && stamp[cl] !== sLat) { stamp[cl] = sLat; need.push(cl); }
            }
          }
        }
        const foreign = new Int32Array(N).fill(-1);
        const extFrom = new Int32Array(N).fill(-1);
        const extOff = new Float32Array(N * 3);
        const fOut = new Float32Array(N);
        const flagOut = new Uint8Array(N);
        for (const cl of need) {
          const first = this.latFirst[cl];
          if (first >= 0) {
            fOut[cl] = 0.88 * this.h; flagOut[cl] = 1;
            if (this.nodeActive[first] && this.nodePiece[first] !== p) foreign[cl] = first;
          } else fOut[cl] = Math.max(0.03 * this.h, this.sdfAll[cl]);
          const px = latPos[cl * 3], py = latPos[cl * 3 + 1], pz = latPos[cl * 3 + 2];
          let best = -1, bd = 1e9;
          for (const nd of nodes) {
            const dx = x0[nd * 3] - px, dy = x0[nd * 3 + 1] - py, dz = x0[nd * 3 + 2] - pz;
            const d = dx * dx + dy * dy + dz * dz;
            if (d < bd) { bd = d; best = nd; }
          }
          extFrom[cl] = best;
          extOff[cl * 3] = px - x0[best * 3]; extOff[cl * 3 + 1] = py - x0[best * 3 + 1]; extOff[cl * 3 + 2] = pz - x0[best * 3 + 2];
        }
        this.pieces.set(p, { nodes: Int32Array.from(nodes), owner, foreign, extFrom, extOff, fOut, flagOut, cells: Int32Array.from(cells) });
      }
    }

    // 渲染网格：在变形后的晶格上做移动四面体。节点上的场 = 静止形状的符号距离；
    // 裂口处的节点取略小于 0 的值，被删掉的区域取正值，于是裂口面从裂口节点之间穿过。
    buildRenderMesh() {
      const cap = Math.max(1024, this.n * 6);
      return {
        nv: 0, nt: 0, cap,
        pos: new Float32Array(cap * 3), nrm: new Float32Array(cap * 3), crack: new Float32Array(cap), stress: new Float32Array(cap),
        tris: new Uint32Array(cap * 6),
      };
    }

    _growRender(rm) {
      const cap = rm.cap * 2;
      const g = (old, Type, k) => { const a = new Type(cap * k); a.set(old); return a; };
      rm.pos = g(rm.pos, Float32Array, 3); rm.nrm = g(rm.nrm, Float32Array, 3);
      rm.crack = g(rm.crack, Float32Array, 1); rm.stress = g(rm.stress, Float32Array, 1);
      rm.tris = g(rm.tris, Uint32Array, 6);
      rm.cap = cap;
    }

    // 每帧生成表面（alpha 为两个物理步之间的插值系数）
    updateRenderMesh(rm, alpha) {
      const x = this.x, xp = this.xPrevTick, n = this.n;
      if (!this._xn || this._xn.length < this.cap * 3) this._xn = new Float32Array(this.cap * 3);
      const X = this._xn;
      const a1 = alpha === undefined ? 1 : alpha, a0 = 1 - a1;
      for (let i = 0; i < n * 3; i++) X[i] = xp[i] * a0 + x[i] * a1;
      const L = this.lat, nxn = L.nxn, nyn = L.nyn;
      const cx = nxn - 1, cy = nyn - 1;
      const ev = this.edgeVert;
      const h = this.h;
      const cpos = this._cpos || (this._cpos = new Float32Array(24));
      const cf = this._cf || (this._cf = new Float32Array(8));
      const cflag = this._cflag || (this._cflag = new Uint8Array(8));
      const cst = this._cst || (this._cst = new Float32Array(8));
      const clat = this._clat || (this._clat = new Int32Array(8));
      const sdfAll = this.sdfAll, nodeCrack = this.nodeCrack, st = this.nodeStress;
      let nv = 0, nt = 0;
      for (const piece of this.pieces.values()) {
        ev.fill(-1);
        const owner = piece.owner, foreign = piece.foreign, extFrom = piece.extFrom, extOff = piece.extOff, fOut = piece.fOut, flagOut = piece.flagOut;
        const cells = piece.cells;
        for (let q = 0; q < cells.length; q++) {
          const cid = cells[q];
          const i = cid % cx, j = ((cid / cx) | 0) % cy, k = (cid / (cx * cy)) | 0;
          let mask = 0, ok = true;
          for (let c = 0; c < 8; c++) {
            const cl = (i + (c & 1)) + (j + ((c >> 1) & 1)) * nxn + (k + ((c >> 2) & 1)) * nxn * nyn;
            const o = owner[cl];
            clat[c] = cl;
            if (o >= 0) {
              cpos[c * 3] = X[o * 3]; cpos[c * 3 + 1] = X[o * 3 + 1]; cpos[c * 3 + 2] = X[o * 3 + 2];
              cf[c] = nodeCrack[o] ? -0.12 * h : sdfAll[cl];
              cflag[c] = nodeCrack[o] ? 1 : 0;
              cst[c] = st[o];
            } else {
              const fg = foreign[cl];
              if (fg >= 0) { cpos[c * 3] = X[fg * 3]; cpos[c * 3 + 1] = X[fg * 3 + 1]; cpos[c * 3 + 2] = X[fg * 3 + 2]; }
              else {
                const s = extFrom[cl];
                if (s < 0) { ok = false; break; }
                cpos[c * 3] = X[s * 3] + extOff[cl * 3]; cpos[c * 3 + 1] = X[s * 3 + 1] + extOff[cl * 3 + 1]; cpos[c * 3 + 2] = X[s * 3 + 2] + extOff[cl * 3 + 2];
              }
              cf[c] = fOut[cl]; cflag[c] = flagOut[cl]; cst[c] = 0;
            }
            if (cf[c] < 0) mask |= 1 << c;
          }
          if (!ok || mask === 0 || mask === 255) continue;
          for (let t = 0; t < 6; t++) {
            const tet = KUHN[t];
            const tm = ((mask >> tet[0]) & 1) | (((mask >> tet[1]) & 1) << 1) | (((mask >> tet[2]) & 1) << 2) | (((mask >> tet[3]) & 1) << 3);
            if (tm === 0 || tm === 15) continue;
            const row = tm * 7, cnt = MT[row];
            const flip = KUHN_FLIP[t];
            for (let e = 0; e < cnt; e++) {
              const te = MT[row + 1 + e];
              let ca = tet[TET_EDGES[te][0]], cb = tet[TET_EDGES[te][1]];
              // 晶格棱编号：轴向 3 种 + 面对角线 3 种 + 体对角线 1 种，以较小端点为基准
              const ex = (ca ^ cb) & 1, ey = ((ca ^ cb) >> 1) & 1, ez = ((ca ^ cb) >> 2) & 1;
              const dir = ex + ey * 2 + ez * 4;
              const la = clat[ca], lb = clat[cb];
              const eid = (la < lb ? la : lb) * 7 + dir;
              if (la > lb) { const s = ca; ca = cb; cb = s; }
              let v = ev[eid];
              if (v < 0) {
                if (nv >= rm.cap) this._growRender(rm);
                const fa = cf[ca], fb = cf[cb];
                const tt = fa / (fa - fb);
                const o3 = nv * 3, pa = ca * 3, pb = cb * 3, P = rm.pos;
                P[o3] = cpos[pa] + (cpos[pb] - cpos[pa]) * tt;
                P[o3 + 1] = cpos[pa + 1] + (cpos[pb + 1] - cpos[pa + 1]) * tt;
                P[o3 + 2] = cpos[pa + 2] + (cpos[pb + 2] - cpos[pa + 2]) * tt;
                rm.crack[nv] = (cflag[ca] + cflag[cb]) * 0.5;
                rm.stress[nv] = Math.max(cst[ca], cst[cb]);
                v = nv++;
                ev[eid] = v;
              }
              if (nt * 3 + 3 > rm.tris.length) this._growRender(rm);
              if (flip) rm.tris[nt * 3 + e - (e % 3) + 2 - (e % 3)] = v; else rm.tris[nt * 3 + e] = v;
            }
            nt += cnt / 3;
          }
        }
      }
      rm.nv = nv; rm.nt = nt;
      const nrm = rm.nrm, T = rm.tris;
      // Taubin 平滑（λ/μ 交替），抹掉移动四面体网格的锯齿褶皱，同时基本不收缩
      {
        let pos = rm.pos;
        const deg = this._deg || (this._deg = new Int32Array(0));
        if (deg.length < nv + 1) this._deg = new Int32Array((nv + 1) * 2);
        const dg = this._deg;
        dg.fill(0, 0, nv + 1);
        for (let t = 0; t < nt * 3; t++) dg[T[t] + 1] += 2;
        for (let v = 0; v < nv; v++) dg[v + 1] += dg[v];
        const start = dg.slice(0, nv + 1);
        if (!this._nb || this._nb.length < nt * 6) this._nb = new Int32Array(nt * 12);
        const nb = this._nb, fill = this._fill || (this._fill = new Int32Array(0));
        if (fill.length < nv) this._fill = new Int32Array(nv * 2);
        const fl = this._fill;
        for (let v = 0; v < nv; v++) fl[v] = start[v];
        for (let t = 0; t < nt * 3; t += 3) {
          const a = T[t], b = T[t + 1], c = T[t + 2];
          nb[fl[a]++] = b; nb[fl[a]++] = c; nb[fl[b]++] = a; nb[fl[b]++] = c; nb[fl[c]++] = a; nb[fl[c]++] = b;
        }
        if (!this._tmp || this._tmp.length < nv * 3) this._tmp = new Float32Array(nv * 6);
        const tmp = this._tmp;
        const pass = (k) => {
          for (let v = 0; v < nv; v++) {
            let ax = 0, ay = 0, az = 0;
            const e = start[v + 1];
            for (let q = start[v]; q < e; q++) { const o = nb[q] * 3; ax += pos[o]; ay += pos[o + 1]; az += pos[o + 2]; }
            const c = e - start[v];
            if (c === 0) { tmp[v * 3] = pos[v * 3]; tmp[v * 3 + 1] = pos[v * 3 + 1]; tmp[v * 3 + 2] = pos[v * 3 + 2]; continue; }
            ax /= c; ay /= c; az /= c;
            const o = v * 3;
            tmp[o] = pos[o] + k * (ax - pos[o]); tmp[o + 1] = pos[o + 1] + k * (ay - pos[o + 1]); tmp[o + 2] = pos[o + 2] + k * (az - pos[o + 2]);
          }
          pos.set(tmp.subarray(0, nv * 3));
        };
        for (let it = 0; it < this.smoothIters; it++) { pass(0.5); pass(-0.53); }
      }
      // 法线（面积加权）
      const pos = rm.pos;
      nrm.fill(0, 0, nv * 3);
      for (let t = 0; t < nt * 3; t += 3) {
        const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
        const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        nrm[a] += nx; nrm[a + 1] += ny; nrm[a + 2] += nz;
        nrm[b] += nx; nrm[b + 1] += ny; nrm[b + 2] += nz;
        nrm[c] += nx; nrm[c + 1] += ny; nrm[c + 2] += nz;
      }
      for (let v = 0; v < nv; v++) {
        const k = v * 3; const l = Math.hypot(nrm[k], nrm[k + 1], nrm[k + 2]) || 1;
        nrm[k] /= l; nrm[k + 1] /= l; nrm[k + 2] /= l;
      }
    }

    totalVolume() {
      let V = 0, V0 = 0;
      for (let t = 0; t < this.m; t++) { V0 += this.tetVol0[t]; if (this.tetActive[t]) V += this._tetVolume(t, this.x); }
      return [V, V0];
    }

    bounds() {
      const x = this.x; let cx = 0, cy = 0, cz = 0, c = 0;
      for (let i = 0; i < this.n; i++) { if (!this.nodeActive[i]) continue; cx += x[i * 3]; cy += x[i * 3 + 1]; cz += x[i * 3 + 2]; c++; }
      return c ? [cx / c, cy / c, cz / c] : [0, 0, 0];
    }

    topY() {
      const x = this.x; let m = -1e9;
      for (let i = 0; i < this.n; i++) if (this.nodeActive[i] && x[i * 3 + 1] > m) m = x[i * 3 + 1];
      return m;
    }
  }

  /* ---------------- 场景世界 ---------------- */
  class JellyWorld {
    constructor(opt) {
      opt = opt || {};
      this.g = 9.81;
      this.bodies = [];
      this.balls = [];
      this.tableY = 0;
      this.tableR = opt.tableR || 0.7;
      this.tableThick = 0.05;
      this.h = opt.h || 0.012;
      this.skin = 0.004;
      this.rc = 0.42 * this.h;
      this.muTable = 0.6;
      this.events = [];
      this.time = 0;
      this.hashHead = new Int32Array(HASH_TABLE);
      this.hashNext = null;
      this.gBody = null; this.gNode = null; this.gTotal = 0;
      this.maxFailPerTick = opt.maxFailPerTick || 0;
      this.iters = opt.iters || 1;
      this.relax = opt.relax !== undefined ? opt.relax : 6;
      this.contactK = opt.contactK !== undefined ? opt.contactK : 1;
    }

    addBody(b) { b.pieceBase = 0; for (let i = 0; i < b.n; i++) b.nodePiece[i] = 0; this.bodies.push(b); return b; }
    clear() { this.bodies.length = 0; this.balls.length = 0; this.events.length = 0; this.time = 0; }

    addBall(o) {
      const b = {
        c: o.c.slice(), v: (o.v || [0, 0, 0]).slice(), w: (o.w || [0, 0, 0]).slice(), q: [0, 0, 0, 1],
        prevC: o.c.slice(), prevQ: [0, 0, 0, 1], tc: o.c.slice(), tq: [0, 0, 0, 1], R: o.R, M: o.M, invM: 1 / o.M, mat: o.mat || 'steel',
        e: o.e !== undefined ? o.e : 0.45, mu: o.mu !== undefined ? o.mu : 0.45,
        held: !!o.held, active: true, onTable: false, contacts: [], contactN: 0, inJelly: false, wasInJelly: false, id: this.balls.length,
      };
      b.I = 0.4 * b.M * b.R * b.R;
      this.balls.push(b);
      return b;
    }

    _emit(type, intensity, pos) { if (this.events.length < 64) this.events.push({ type, intensity, pos: pos ? pos.slice() : [0, 0, 0] }); }

    buildHash() {
      let total = 0;
      for (const b of this.bodies) total += b.n;
      if (!this.gBody || this.gBody.length < total) { this.gBody = new Int32Array(total + 16); this.gNode = new Int32Array(total + 16); this.hashNext = new Int32Array(total + 16); }
      const cs = 2 * this.rc + 0.01;
      this.hashHead.fill(-1);
      let k = 0;
      for (let bi = 0; bi < this.bodies.length; bi++) {
        const b = this.bodies[bi];
        for (let i = 0; i < b.n; i++) {
          if (!b.nodeActive[i] || !b.nodeSurface[i]) continue;
          const x = b.x[i * 3], y = b.x[i * 3 + 1], z = b.x[i * 3 + 2];
          const ix = Math.floor(x / cs), iy = Math.floor(y / cs), iz = Math.floor(z / cs);
          const h = ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) & (HASH_TABLE - 1);
          this.gBody[k] = bi; this.gNode[k] = i;
          this.hashNext[k] = this.hashHead[h]; this.hashHead[h] = k;
          k++;
        }
      }
      this.gTotal = k;
      this.hashCs = cs;
    }

    tick(dt, sub) {
      this.buildHash();
      for (const b of this.bodies) b.savePrev();
      for (const b of this.balls) { b.tc = b.c.slice(); b.tq = b.q.slice(); }
      const h = dt / sub;
      for (let s = 0; s < sub; s++) this.substep(h);
      for (const b of this.bodies) {
        // 先让被球压紧的单元松弛回弹，再做断裂判定（松弛只改变判定时刻的形状，不改变动量）
        if (b.needRelax) for (let k = 0; k < this.relax; k++) { b.solveEdges(h); b.solveVolumes(h); }
        const f = b.checkFracture(this.maxFailPerTick);
        if (f > 0) { const c = b.bounds(); this._emit('crack', f, c); }
        b.needRelax = b.touched || b.maxStress > 0.35;
        b.touched = false;
        b.dampVelocities(dt);
      }
      this.time += dt;
    }

    substep(h) {
      const g = this.g;
      for (const b of this.bodies) { b.integrate(h, g); }
      for (const b of this.balls) {
        b.prevC[0] = b.c[0]; b.prevC[1] = b.c[1]; b.prevC[2] = b.c[2];
        b.prevQ = b.q.slice();
        b.contactN = 0; b.onTable = false;
        if (b.held || !b.active) continue;
        b.v[1] -= g * h;
        b.c[0] += b.v[0] * h; b.c[1] += b.v[1] * h; b.c[2] += b.v[2] * h;
      }
      for (let it = 0; it < this.iters; it++) {
        for (const b of this.bodies) { b.solveEdges(h); b.solveVolumes(h); }
        this.contactTable();
        this.contactBallNodes();
        this.contactNodes();
        this.contactBalls();
      }
      for (const b of this.balls) {
        if (b.inJelly && !b.wasInJelly) {
          const sp = Math.hypot(b.v[0], b.v[1], b.v[2]);
          this._emit('impact', Math.min(1.5, sp * Math.sqrt(b.M) * 0.45), b.c);
        }
        b.wasInJelly = b.inJelly;
      }
      for (const b of this.bodies) b.updateVelocity(h);
      for (const b of this.balls) {
        if (b.held || !b.active) continue;
        b.v[0] = (b.c[0] - b.prevC[0]) / h; b.v[1] = (b.c[1] - b.prevC[1]) / h; b.v[2] = (b.c[2] - b.prevC[2]) / h;
        b.q = root.M3.q.integrate(b.q, b.w, h);
      }
      this.ballVelocityPass(h);
      for (const b of this.bodies) b.tableFrictionDone = false;
    }

    contactTable() {
      const ty = this.tableY + this.skin, tr = this.tableR, mu = this.muTable, bottom = this.tableY - this.tableThick;
      for (const b of this.bodies) {
        const x = b.x, xp = b.xp, w = b.w;
        for (let i = 0; i < b.n; i++) {
          if (w[i] === 0) continue;
          const k = i * 3;
          const y = x[k + 1];
          if (y >= ty || y < bottom) continue;
          const r = Math.hypot(x[k], x[k + 2]);
          if (r >= tr) continue;
          const pen = ty - y;
          x[k + 1] = ty;
          const dx = x[k] - xp[k], dz = x[k + 2] - xp[k + 2];
          const d = Math.hypot(dx, dz);
          if (d <= mu * pen) { x[k] = xp[k]; x[k + 2] = xp[k + 2]; }
          else { const s = Math.min(1, mu * pen / d); x[k] -= dx * s; x[k + 2] -= dz * s; }
        }
      }
      // 球与台面
      for (const b of this.balls) {
        if (b.held || !b.active) continue;
        const y = b.c[1], r = Math.hypot(b.c[0], b.c[2]);
        if (y < this.tableY + b.R && y > bottom && r < tr) {
          if (y > this.tableY - 0.012 || r < tr - b.R * 0.5) { b.c[1] = this.tableY + b.R; b.onTable = true; }
          else { const s = (tr + b.R) / (r || 1); b.c[0] *= s; b.c[2] *= s; }
        }
      }
    }

    // 球与果冻节点：位置级接触 + 摩擦
    contactBallNodes() {
      const skin = this.skin;
      for (const ball of this.balls) {
        if (ball.held || !ball.active) continue;
        const R = ball.R + skin, R2 = R * R;
        let hit = 0;
        for (const b of this.bodies) {
          const x = b.x, xp = b.xp, w = b.w;
          const n = b.n;
          for (let i = 0; i < n; i++) {
            if (w[i] === 0) continue;
            const k = i * 3;
            const dx = x[k] - ball.c[0], dy = x[k + 1] - ball.c[1], dz = x[k + 2] - ball.c[2];
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= R2) continue;
            const d = Math.sqrt(d2);
            let nx, ny, nz;
            if (d > 1e-6) { nx = dx / d; ny = dy / d; nz = dz / d; } else { nx = 0; ny = 1; nz = 0; }
            const pen = R - d;
            const wn = w[i], wb = ball.invM, ws = wn + wb;
            const pk = pen * this.contactK;
            x[k] += nx * pk * wn / ws; x[k + 1] += ny * pk * wn / ws; x[k + 2] += nz * pk * wn / ws;
            ball.c[0] -= nx * pk * wb / ws; ball.c[1] -= ny * pk * wb / ws; ball.c[2] -= nz * pk * wb / ws;
            // 摩擦
            let rx = (x[k] - xp[k]) - (ball.c[0] - ball.prevC[0]);
            let ry = (x[k + 1] - xp[k + 1]) - (ball.c[1] - ball.prevC[1]);
            let rz = (x[k + 2] - xp[k + 2]) - (ball.c[2] - ball.prevC[2]);
            const rn = rx * nx + ry * ny + rz * nz;
            rx -= nx * rn; ry -= ny * rn; rz -= nz * rn;
            const rl = Math.hypot(rx, ry, rz);
            if (rl > 1e-9) {
              const f = Math.min(rl, ball.mu * pen * 1.2) / rl;
              x[k] -= rx * f * wn / ws; x[k + 1] -= ry * f * wn / ws; x[k + 2] -= rz * f * wn / ws;
              ball.c[0] += rx * f * wb / ws; ball.c[1] += ry * f * wb / ws; ball.c[2] += rz * f * wb / ws;
            }
            b.touched = true;
            if (ball.contactN < 256) {
              const ci = ball.contactN++;
              ball.contacts[ci * 5] = b; ball.contacts[ci * 5 + 1] = i; ball.contacts[ci * 5 + 2] = nx;
              ball.contacts[ci * 5 + 3] = ny; ball.contacts[ci * 5 + 4] = nz;
            }
            hit++;
          }
        }
        ball.inJelly = hit > 0;
      }
    }

    // 果冻之间 / 碎块之间：表面节点互斥
    contactNodes() {
      const cs = this.hashCs, d0 = 2 * this.rc, d02 = d0 * d0;
      const head = this.hashHead, next = this.hashNext, gB = this.gBody, gN = this.gNode, total = this.gTotal;
      const bodies = this.bodies;
      for (let i = 0; i < total; i++) {
        const bi = gB[i], ni = gN[i];
        const A = bodies[bi];
        const xa = A.x, k = ni * 3;
        const px = xa[k], py = xa[k + 1], pz = xa[k + 2];
        const ix = Math.floor(px / cs), iy = Math.floor(py / cs), iz = Math.floor(pz / cs);
        const pa = A.nodePiece[ni];
        for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const hh = (((ix + dx) * 73856093) ^ ((iy + dy) * 19349663) ^ ((iz + dz) * 83492791)) & (HASH_TABLE - 1);
          for (let j = head[hh]; j >= 0; j = next[j]) {
            if (j <= i) continue;
            const bj = gB[j], nj = gN[j];
            const B = bodies[bj];
            if (B.nodePiece[nj] === pa) continue;
            const xb = B.x, q = nj * 3;
            const ex = xb[q] - xa[k], ey = xb[q + 1] - xa[k + 1], ez = xb[q + 2] - xa[k + 2];
            const d2 = ex * ex + ey * ey + ez * ez;
            if (d2 >= d02 || d2 < 1e-12) continue;
            const d = Math.sqrt(d2);
            const wa = A.w[ni], wb = B.w[nj], ws = wa + wb;
            if (ws === 0) continue;
            const pen = d0 - d, s = pen / d / ws;
            xa[k] -= ex * s * wa; xa[k + 1] -= ey * s * wa; xa[k + 2] -= ez * s * wa;
            xb[q] += ex * s * wb; xb[q + 1] += ey * s * wb; xb[q + 2] += ez * s * wb;
            // 切向摩擦
            const rxa = xa[k] - A.xp[k], rya = xa[k + 1] - A.xp[k + 1], rza = xa[k + 2] - A.xp[k + 2];
            const rxb = xb[q] - B.xp[q], ryb = xb[q + 1] - B.xp[q + 1], rzb = xb[q + 2] - B.xp[q + 2];
            let tx = rxa - rxb, ty = rya - ryb, tz = rza - rzb;
            const tn = (tx * ex + ty * ey + tz * ez) / d;
            tx -= ex / d * tn; ty -= ey / d * tn; tz -= ez / d * tn;
            const f = 0.35;
            xa[k] -= tx * f * wa / ws; xa[k + 1] -= ty * f * wa / ws; xa[k + 2] -= tz * f * wa / ws;
            xb[q] += tx * f * wb / ws; xb[q + 1] += ty * f * wb / ws; xb[q + 2] += tz * f * wb / ws;
          }
        }
      }
    }

    contactBalls() {
      const balls = this.balls;
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        if (a.held || !a.active) continue;
        for (let j = i + 1; j < balls.length; j++) {
          const b = balls[j];
          if (b.held || !b.active) continue;
          const dx = b.c[0] - a.c[0], dy = b.c[1] - a.c[1], dz = b.c[2] - a.c[2];
          const R = a.R + b.R, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= R * R || d2 < 1e-12) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, pen = R - d;
          const ws = a.invM + b.invM;
          a.c[0] -= nx * pen * a.invM / ws; a.c[1] -= ny * pen * a.invM / ws; a.c[2] -= nz * pen * a.invM / ws;
          b.c[0] += nx * pen * b.invM / ws; b.c[1] += ny * pen * b.invM / ws; b.c[2] += nz * pen * b.invM / ws;
          a.ballContact = b; b.ballContact = a; a.bcn = [nx, ny, nz]; b.bcn = [nx, ny, nz];
        }
      }
    }

    ballVelocityPass(h) {
      for (const b of this.balls) {
        if (b.held || !b.active) continue;
        const M = b.M, I = b.I, R = b.R;
        // 球—球
        const o = b.ballContact;
        if (o) {
          const n = b.bcn;
          const rvn = (o.v[0] - b.v[0]) * n[0] + (o.v[1] - b.v[1]) * n[1] + (o.v[2] - b.v[2]) * n[2];
          if (rvn < 0) {
            const ws = b.invM + o.invM;
            const j = -(1 + 0.6) * rvn / ws;
            b.v[0] -= n[0] * j * b.invM; b.v[1] -= n[1] * j * b.invM; b.v[2] -= n[2] * j * b.invM;
            if (-rvn > 0.35) this._emit('clack', Math.min(1.5, -rvn * 0.5), b.c);
            // 摩擦（带自旋）
            const rx = n[0] * R, ry = n[1] * R, rz = n[2] * R;
            const ux = b.v[0] + (b.w[1] * rz - b.w[2] * ry) - o.v[0] - (o.w[1] * -rz - o.w[2] * -ry);
            const uy = b.v[1] + (b.w[2] * rx - b.w[0] * rz) - o.v[1] - (o.w[2] * -rx - o.w[0] * -rz);
            const uz = b.v[2] + (b.w[0] * ry - b.w[1] * rx) - o.v[2] - (o.w[0] * -ry - o.w[1] * -rx);
            const un = ux * n[0] + uy * n[1] + uz * n[2];
            const tx = ux - n[0] * un, ty = uy - n[1] * un, tz = uz - n[2] * un;
            const meff = 1 / (b.invM + o.invM + 2.5 * b.invM + 2.5 * o.invM);
            const tl = Math.hypot(tx, ty, tz);
            if (tl > 1e-6) {
              const jt = Math.min(meff * tl, 0.3 * j) / tl;
              b.v[0] -= tx * jt * b.invM; b.v[1] -= ty * jt * b.invM; b.v[2] -= tz * jt * b.invM;
              b.w[0] -= (ry * tz - rz * ty) * jt * R / I; b.w[1] -= (rz * tx - rx * tz) * jt * R / I; b.w[2] -= (rx * ty - ry * tx) * jt * R / I;
            }
          }
          b.ballContact = null;
        }
        // 球—台面
        if (b.onTable) {
          const vn = b.v[1];
          let jn = M * 9.81 * h;
          if (vn < 0) {
            const e = (-vn > 0.35) ? b.e : 0;
            jn = M * (1 + e) * (-vn);
            b.v[1] = -e * vn;
            if (-vn > 0.4) this._emit('thud', Math.min(1.5, -vn * 0.45 * Math.sqrt(M * 0.6)), b.c);
          }
          // 接触点速度 v + w × (0,-R,0)
          const cx = b.v[0] + b.w[2] * R, cz = b.v[2] - b.w[0] * R;
          const tl = Math.hypot(cx, cz);
          if (tl > 1e-6) {
            const jt = Math.min(tl / (b.invM + R * R / I), b.mu * jn) / tl;
            const jx = -cx * jt, jz = -cz * jt;
            b.v[0] += jx * b.invM; b.v[2] += jz * b.invM;
            // r × J, r=(0,-R,0)
            b.w[0] += (-R * jz) / I; b.w[2] += (R * jx) / I;
          }
          const rr = Math.max(0, 1 - 0.45 * h);
          b.v[0] *= rr; b.v[2] *= rr;
        }
        // 球—果冻：摩擦与滚动
        if (b.contactN > 0) {
          const meff = 1 / (b.invM + R * R / I);
          for (let c = 0; c < b.contactN; c++) {
            const body = b.contacts[c * 5], i = b.contacts[c * 5 + 1];
            const nx = b.contacts[c * 5 + 2], ny = b.contacts[c * 5 + 3], nz = b.contacts[c * 5 + 4];
            const v = body.v, k = i * 3;
            const rx = -nx * R, ry = -ny * R, rz = -nz * R;
            let ux = b.v[0] + (b.w[1] * rz - b.w[2] * ry) - v[k];
            let uy = b.v[1] + (b.w[2] * rx - b.w[0] * rz) - v[k + 1];
            let uz = b.v[2] + (b.w[0] * ry - b.w[1] * rx) - v[k + 2];
            const un = ux * nx + uy * ny + uz * nz;
            ux -= nx * un; uy -= ny * un; uz -= nz * un;
            const tl = Math.hypot(ux, uy, uz);
            if (tl < 1e-6) continue;
            const wn = body.w[i];
            const me = 1 / (b.invM + R * R / I + wn);
            const jt = Math.min(me * tl, b.mu * M * 9.81 * h * 3 / b.contactN) / tl;
            const jx = -ux * jt, jy = -uy * jt, jz = -uz * jt;
            b.v[0] += jx * b.invM; b.v[1] += jy * b.invM; b.v[2] += jz * b.invM;
            b.w[0] += (ry * jz - rz * jy) / I; b.w[1] += (rz * jx - rx * jz) / I; b.w[2] += (rx * jy - ry * jx) / I;
            v[k] -= jx * wn; v[k + 1] -= jy * wn; v[k + 2] -= jz * wn;
          }
          // 滚动阻尼
          const rr = Math.max(0, 1 - 0.6 * h);
          b.w[0] *= rr; b.w[1] *= rr; b.w[2] *= rr;
        }
        // 掉出舞台后回收
        if (b.c[1] < -3) b.active = false;
      }
    }
  }

  root.JellySim = { SoftBody, JellyWorld };
})(typeof window !== 'undefined' ? window : globalThis);
