// 四面体网格生成：BCC 晶格裁剪到有符号距离形状，边界节点投影到曲面并做质量平滑。
// 网格只是材料离散；裂缝由运行时的应力判据在单元面之间打开，不含任何预切结构。

const len = Math.hypot;
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);

// 各形状的局部坐标：底面 y=0，单位 m
export const SHAPES = {
  // 十二瓣圆模布丁
  pudding: {
    name: '花模布丁', box: [0.19, 0.185, 0.19], top: 0.165,
    sdf(x, y, z) {
      const H = 0.165, r = len(x, z), th = Math.atan2(z, x);
      const t = Math.min(1, Math.max(0, y / H));
      const flute = 0.0085 * Math.cos(12 * th) * Math.min(1, r / 0.06) * (1 - 0.35 * t);
      const R = 0.158 - 0.040 * t + flute;
      const side = (r - R) * 0.95;
      const top = y - H + 0.010 * Math.exp(-(r * r) / 0.0025) + 0.0035 * (r / 0.12) ** 2;
      return smax(smax(side, top, 0.036), -y, 0.014);
    },
  },
  // 宽矮方糕
  block: {
    name: '圆角方糕', box: [0.17, 0.16, 0.145], top: 0.145,
    sdf(x, y, z) {
      const rr = 0.026, hx = 0.158 - rr, hy = 0.0725 - rr, hz = 0.130 - rr;
      const qx = Math.abs(x) - hx, qy = Math.abs(y - 0.0725) - hy, qz = Math.abs(z) - hz;
      return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - rr;
    },
  },
  // 高塔（细高、易倾倒）
  tower: {
    name: '高柱果冻', box: [0.10, 0.28, 0.10], top: 0.262,
    sdf(x, y, z) {
      const H = 0.262, t = Math.min(1, Math.max(0, y / H));
      const R = 0.088 - 0.012 * t;
      const p = 4, r = Math.pow(Math.pow(Math.abs(x), p) + Math.pow(Math.abs(z), p), 1 / p);
      const side = (r - R) * 0.93;
      return smax(smax(side, y - H, 0.040), -y, 0.012);
    },
  },
  // 半球穹顶
  dome: {
    name: '穹顶果冻', box: [0.15, 0.15, 0.15], top: 0.135,
    sdf(x, y, z) { return smax((len(x, y * 1.02, z) - 0.138), -y, 0.016); },
  },
};

export function buildTetMesh(shapeId, a) {
  const S = SHAPES[shapeId], f = S.sdf;
  const [bx, by, bz] = S.box;
  const nx = Math.ceil(bx / a) + 1, nz = Math.ceil(bz / a) + 1, ny = Math.ceil(by / a) + 1;
  const ids = new Map(), P = [];
  const key = (i, j, k) => (i + 512) + 1024 * ((j + 512) + 1024 * (k + 512));   // 半格整数坐标
  const node = (i, j, k) => { const q = key(i, j, k); let v = ids.get(q); if (v === undefined) { v = P.length; ids.set(q, v); P.push([i * a / 2, j * a / 2 + a * 0.18, k * a / 2]); } return v; };
  let T = [];
  const tryTet = (c) => {
    let x = 0, y = 0, z = 0; for (const n of c) { x += n[0]; y += n[1]; z += n[2]; }
    if (f(x * a / 8, y * a / 8 + a * 0.18, z * a / 8) < 0) T.push(c.map((n) => node(...n)));
  };
  for (let k = -nz; k < nz; k++) for (let j = -1; j < ny; j++) for (let i = -nx; i < nx; i++) {
    const c = [2 * i + 1, 2 * j + 1, 2 * k + 1];
    for (let ax = 0; ax < 3; ax++) {
      const c2 = [...c]; c2[ax] += 2;
      const u = (ax + 1) % 3, v = (ax + 2) % 3;
      const co = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => { const p = [...c]; p[ax] += 1; p[u] += s; p[v] += t; return p; });
      for (let e = 0; e < 4; e++) tryTet([c, c2, co[e], co[(e + 1) % 4]]);
    }
  }
  const vol = (t) => {
    const [A, B, C, D] = t.map((i) => P[i]);
    const a1 = B[0] - A[0], a2 = B[1] - A[1], a3 = B[2] - A[2], b1 = C[0] - A[0], b2 = C[1] - A[1], b3 = C[2] - A[2], c1 = D[0] - A[0], c2 = D[1] - A[1], c3 = D[2] - A[2];
    return (a1 * (b2 * c3 - b3 * c2) - a2 * (b1 * c3 - b3 * c1) + a3 * (b1 * c2 - b2 * c1)) / 6;
  };
  for (const t of T) if (vol(t) < 0) { const q = t[2]; t[2] = t[3]; t[3] = q; }
  const V0 = a * a * a / 12;
  const FV = [[1, 2, 3], [0, 3, 2], [0, 1, 3], [0, 2, 1]];
  const boundary = () => {
    const m = new Map();
    for (const t of T) for (const fv of FV) { const w = fv.map((q) => t[q]); const s = [...w].sort((p, q) => p - q); const kk = s[0] * 1e10 + s[1] * 1e5 + s[2]; if (m.has(kk)) m.delete(kk); else m.set(kk, w); }
    return [...m.values()];
  };
  const project = (p) => {
    for (let it = 0; it < 4; it++) {
      const e = 1e-4, d = f(p[0], p[1], p[2]);
      const gx = (f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2])) / (2 * e), gy = (f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2])) / (2 * e), gz = (f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)) / (2 * e);
      const g2 = gx * gx + gy * gy + gz * gz + 1e-9; const s = d / g2 * 0.95;
      p[0] -= gx * s; p[1] -= gy * s; p[2] -= gz * s;
    }
  };
  const ROUNDS = 26;
  for (let round = 0; round < ROUNDS; round++) {
    const bf = boundary(), isB = new Uint8Array(P.length);
    for (const w of bf) for (const v of w) isB[v] = 1;
    const nb = P.map(() => new Set());
    for (const t of T) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) nb[t[i]].add(t[j]);
    const bn = P.map(() => new Set());
    for (const w of bf) for (let i = 0; i < 3; i++) { bn[w[i]].add(w[(i + 1) % 3]); bn[w[i]].add(w[(i + 2) % 3]); }
    for (let i = 0; i < P.length; i++) if (isB[i]) project(P[i]);
    const inc = P.map(() => []); T.forEach((t) => t.forEach((v) => inc[v].push(t)));
    for (let it = 0; it < 8; it++) {
      const Q = P.map((p) => [...p]);
      for (let i = 0; i < P.length; i++) {
        const S2 = isB[i] ? bn[i] : nb[i]; if (!S2.size) continue;
        let x = 0, y = 0, z = 0; for (const q of S2) { x += Q[q][0]; y += Q[q][1]; z += Q[q][2]; }
        const w = isB[i] ? 0.35 : 0.5; const n = S2.size;
        const old = [...P[i]]; let q0 = 1e9; for (const t of inc[i]) q0 = Math.min(q0, vol(t));
        P[i][0] += (x / n - P[i][0]) * w; P[i][1] += (y / n - P[i][1]) * w; P[i][2] += (z / n - P[i][2]) * w;
        if (isB[i]) project(P[i]);
        let q1 = 1e9; for (const t of inc[i]) q1 = Math.min(q1, vol(t));
        if (q1 < q0 && q1 < V0 * 0.45) P[i] = old;      // 只接受不恶化最差单元的移动
      }
    }
    // 四点都贴在曲面上的薄片直接剔除（相当于翻转表面对角线，不留坑）
    const before = T.length, last = round > ROUNDS - 8;
    T = T.filter((t) => { const nbC = isB[t[0]] + isB[t[1]] + isB[t[2]] + isB[t[3]]; const v = vol(t); return v > V0 * (nbC >= 4 ? (last ? 0.16 : 0.30) : (last ? 0.015 : 0.06)); });
    if (T.length === before && round > 3) break;
  }
  // 压紧节点编号
  const map = new Int32Array(P.length).fill(-1); const X = [];
  for (const t of T) for (let i = 0; i < 4; i++) { if (map[t[i]] < 0) { map[t[i]] = X.length; X.push(P[t[i]]); } t[i] = map[t[i]]; }
  // 邻接
  const adj = new Int32Array(T.length * 4).fill(-1), m = new Map();
  T.forEach((t, ti) => FV.forEach((fv, k) => { const s = fv.map((q) => t[q]).sort((p, q) => p - q); const kk = s[0] * 1e10 + s[1] * 1e5 + s[2]; const o = m.get(kk); if (o === undefined) m.set(kk, ti * 4 + k); else { adj[ti * 4 + k] = o >> 2; adj[o] = ti; } }));
  const volX = (t) => { const [A, B, C, D] = t.map((i) => X[i]); const a = [0, 1, 2].map((q) => B[q] - A[q]), b = [0, 1, 2].map((q) => C[q] - A[q]), c = [0, 1, 2].map((q) => D[q] - A[q]); return (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; };
  let vmin = 1e9, vs = 0; for (const t of T) { const v = volX(t); vmin = Math.min(vmin, v); vs += v; }
  const onB = new Set(); T.forEach((t, ti) => FV.forEach((fv, k) => { if (adj[ti * 4 + k] < 0) fv.forEach((q) => onB.add(t[q])); }));
  let off = 0; for (const i of onB) if (Math.abs(f(...X[i])) > 0.0012) off++;
  return { X, T, adj, volume: vs, vminRatio: vmin / V0, offSurface: off, surface: onB.size };
}
