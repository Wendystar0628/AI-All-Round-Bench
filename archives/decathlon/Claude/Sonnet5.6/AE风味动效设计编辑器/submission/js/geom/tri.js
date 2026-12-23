// 带内部点细分的三角化：earcut 初始剖分 + Steiner 点插入 + Delaunay 翻边（边界边受约束）
import earcut from '../../vendor/earcut.js';
import { resamplePts, cleanPts, signedArea } from './path.js';

const orient = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

function inCircle(a, b, c, d) {
  const ax = a[0] - d[0], ay = a[1] - d[1], bx = b[0] - d[0], by = b[1] - d[1], cx = c[0] - d[0], cy = c[1] - d[1];
  return (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
}

class Mesher {
  constructor(pts, tris, constrained) {
    this.p = pts;
    this.t = []; // [a,b,c]（逆时针，面积为正）
    this.n = []; // 邻接：n[k] 对应顶点 k 对面的边
    this.cons = constrained;
    for (let i = 0; i < tris.length; i += 3) {
      let a = tris[i], b = tris[i + 1], c = tris[i + 2];
      if (orient(...pts[a], ...pts[b], ...pts[c]) < 0) [b, c] = [c, b];
      this.t.push([a, b, c]);
      this.n.push([-1, -1, -1]);
    }
    const edges = new Map();
    this.t.forEach((tr, ti) => {
      for (let k = 0; k < 3; k++) {
        const a = tr[(k + 1) % 3], b = tr[(k + 2) % 3];
        const key = a < b ? a * 1e6 + b : b * 1e6 + a;
        const o = edges.get(key);
        if (o) { this.n[ti][k] = o[0]; this.n[o[0]][o[1]] = ti; edges.delete(key); } else edges.set(key, [ti, k]);
      }
    });
    this.last = 0;
  }
  isCons(a, b) { return this.cons.has(a < b ? a * 1e6 + b : b * 1e6 + a); }
  locate(q) {
    let ti = this.last < this.t.length ? this.last : 0;
    for (let step = 0; step < 400; step++) {
      const tr = this.t[ti];
      let moved = false;
      for (let k = 0; k < 3; k++) {
        const a = this.p[tr[(k + 1) % 3]], b = this.p[tr[(k + 2) % 3]];
        if (orient(a[0], a[1], b[0], b[1], q[0], q[1]) < -1e-9) {
          const nb = this.n[ti][k];
          if (nb >= 0) { ti = nb; moved = true; break; }
        }
      }
      if (!moved) {
        if (this.contains(ti, q)) return ti;
        break;
      }
    }
    for (let i = 0; i < this.t.length; i++) if (this.contains(i, q)) return i;
    return -1;
  }
  contains(ti, q) {
    const tr = this.t[ti];
    for (let k = 0; k < 3; k++) {
      const a = this.p[tr[(k + 1) % 3]], b = this.p[tr[(k + 2) % 3]];
      if (orient(a[0], a[1], b[0], b[1], q[0], q[1]) < 1e-7) return false; // 落在边上的点跳过
    }
    return true;
  }
  replaceNb(ti, from, to) {
    if (ti < 0) return;
    const k = this.n[ti].indexOf(from);
    if (k >= 0) this.n[ti][k] = to;
  }
  insert(pi) {
    const q = this.p[pi];
    const ti = this.locate(q);
    if (ti < 0) return false;
    const [a, b, c] = this.t[ti];
    const [na, nb, nc] = this.n[ti];
    const t1 = this.t.length, t2 = t1 + 1;
    this.t[ti] = [pi, b, c]; this.n[ti] = [na, t1, t2];
    this.t.push([pi, c, a]); this.n.push([nb, t2, ti]);
    this.t.push([pi, a, b]); this.n.push([nc, ti, t1]);
    this.replaceNb(nb, ti, t1);
    this.replaceNb(nc, ti, t2);
    this.last = ti;
    this.legalize([[ti, 0], [t1, 0], [t2, 0]]);
    return true;
  }
  legalize(stack) {
    let guard = 0;
    while (stack.length && guard++ < 4000) {
      const [ti, k] = stack.pop();
      const u = this.n[ti][k];
      if (u < 0) continue;
      const tr = this.t[ti];
      const p = tr[k], a = tr[(k + 1) % 3], b = tr[(k + 2) % 3];
      if (this.isCons(a, b)) continue;
      const ur = this.t[u];
      const j = this.n[u].indexOf(ti);
      if (j < 0) continue;
      const d = ur[j];
      if (inCircle(this.p[p], this.p[a], this.p[b], this.p[d]) <= 1e-7) continue;
      // 四边形须为凸
      if (orient(...this.p[p], ...this.p[a], ...this.p[d]) <= 0 || orient(...this.p[p], ...this.p[d], ...this.p[b]) <= 0) continue;
      const nPA = this.n[ti][(k + 2) % 3]; // 边 p-a（b 对面）
      const nBP = this.n[ti][(k + 1) % 3]; // 边 b-p（a 对面）
      const ka = ur.indexOf(a), kb = ur.indexOf(b);
      const nDB = this.n[u][ka]; // 边 d-b（a 对面）
      const nAD = this.n[u][kb]; // 边 a-d（b 对面）
      this.t[ti] = [p, a, d]; this.n[ti] = [nAD, u, nPA];
      this.t[u] = [p, d, b]; this.n[u] = [nDB, nBP, ti];
      this.replaceNb(nAD, u, ti);
      this.replaceNb(nBP, ti, u);
      stack.push([ti, 0], [u, 0]);
    }
  }
}

// rings: [outer, ...holes]，返回 {pts, tris, loops}；loops 为各边界环的顶点序号
export function triangulateRings(rings, h = 20, opts = {}) {
  const pts = [], loops = [], holes = [], flat = [];
  rings.forEach((ring, ri) => {
    let r = cleanPts(ring, true, 0.2);
    if (r.length < 3) return;
    if (opts.resample !== false) r = resamplePts(r, true, opts.edge || h);
    // 外环面积为正、孔为负
    const sign = ri === 0 ? 1 : -1;
    if (signedArea(r) * sign < 0) r.reverse();
    if (ri > 0) holes.push(pts.length);
    const loop = [];
    for (const p of r) { loop.push(pts.length); pts.push([p[0], p[1]]); flat.push(p[0], p[1]); }
    loops.push(loop);
  });
  if (pts.length < 3) return { pts, tris: [], loops };
  const base = earcut(flat, holes.length ? holes : null, 2);
  if (opts.interior === false || !base.length) return { pts, tris: base, loops };
  const cons = new Set();
  for (const loop of loops) for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length];
    cons.add(a < b ? a * 1e6 + b : b * 1e6 + a);
  }
  const mesher = new Mesher(pts, base, cons);
  // 先整体做一轮翻边改善 earcut 结果
  const all = [];
  for (let i = 0; i < mesher.t.length; i++) all.push([i, 0], [i, 1], [i, 2]);
  mesher.legalize(all);
  // 六角格内部点
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const cell = h;
  const grid = new Map();
  const gk = (i, j) => i * 100003 + j;
  for (const loop of loops) for (let i = 0; i < loop.length; i++) {
    const a = pts[loop[i]], b = pts[loop[(i + 1) % loop.length]];
    const gx0 = Math.floor(Math.min(a[0], b[0]) / cell), gx1 = Math.floor(Math.max(a[0], b[0]) / cell);
    const gy0 = Math.floor(Math.min(a[1], b[1]) / cell), gy1 = Math.floor(Math.max(a[1], b[1]) / cell);
    for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
      const k = gk(gx, gy);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(a, b);
    }
  }
  const nearBoundary = (x, y, d) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    for (let i = gx - 1; i <= gx + 1; i++) for (let j = gy - 1; j <= gy + 1; j++) {
      const l = grid.get(gk(i, j));
      if (!l) continue;
      for (let s = 0; s < l.length; s += 2) {
        const a = l[s], b = l[s + 1];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        let t = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = x - a[0] - dx * t, ey = y - a[1] - dy * t;
        if (ex * ex + ey * ey < d * d) return true;
      }
    }
    return false;
  };
  const inside = (x, y) => {
    let c = false;
    for (const loop of loops) for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const a = pts[loop[i]], b = pts[loop[j]];
      if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  };
  const step = h * 0.92, rowH = step * 0.866;
  let row = 0, added = 0;
  const maxPts = opts.maxInterior || 6000;
  for (let y = y0 + rowH * 0.5; y < y1 && added < maxPts; y += rowH, row++) {
    for (let x = x0 + (row % 2 ? step * 0.5 : step * 0.13); x < x1 && added < maxPts; x += step) {
      const jx = x + ((row * 7919 + added * 104729) % 101 - 50) * step * 0.0006;
      if (!inside(jx, y) || nearBoundary(jx, y, h * 0.45)) continue;
      pts.push([jx, y]);
      if (!mesher.insert(pts.length - 1)) pts.pop(); else added++;
    }
  }
  const tris = [];
  for (const t of mesher.t) tris.push(t[0], t[1], t[2]);
  return { pts, tris, loops };
}

// 简单三角化（绘制用，不细分）
export function triangulateSimple(region) {
  const flat = [], holes = [];
  for (const p of region.outer) flat.push(p[0], p[1]);
  for (const h of region.holes) {
    holes.push(flat.length / 2);
    for (const p of h) flat.push(p[0], p[1]);
  }
  return { flat, idx: earcut(flat, holes.length ? holes : null, 2) };
}
// 将多个区域合并成一个三角形顶点数组 [x,y,...]
export function regionsToTriangles(regions, out = []) {
  for (const r of regions) {
    const { flat, idx } = triangulateSimple(r);
    for (const i of idx) out.push(flat[i * 2], flat[i * 2 + 1]);
  }
  return out;
}
