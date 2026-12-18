// 挤出实体网格生成：前后面、侧壁、倒角、法线；支持逐顶点 Z 偏移（场/图钉变形后仍正确）
import { flattenPath, offsetPolyline, pointInContour } from './path.js';
import { triangulate } from './boolean.js';

export class MeshBuilder {
  constructor() { this.pos = []; this.nrm = []; this.idx = []; this.map = new Map(); }
  vertex(p, n, group = '') {
    const key = group + '|' + p.map(v => Math.round(v * 100) / 100).join(',') + '|' + n.map(v => Math.round(v * 100) / 100).join(',');
    if (this.map.has(key)) return this.map.get(key);
    const i = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.map.set(key, i);
    return i;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  build() {
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nrm),
      indices: new Uint32Array(this.idx),
    };
  }
}

function classifyContours(contours) {
  return contours.map(c => {
    let depth = 0;
    const probe = c.points[0];
    for (const o of contours) {
      if (o === c || o.points.length < 3) continue;
      if (pointInContour(probe, o.points)) depth++;
    }
    return { points: c.points, hole: depth % 2 === 1 };
  }).filter(c => c.points.length >= 3);
}

function polyArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

// 向内偏移（实体变小）：外轮廓面积变小，孔洞面积变大
function insetContour(points, bs, hole) {
  if (bs <= 1e-6) return points.map(p => ({ x: p.x, y: p.y }));
  const a = offsetPolyline(points, bs, true);
  const b = offsetPolyline(points, -bs, true);
  const aa = Math.abs(polyArea(a)), ab = Math.abs(polyArea(b));
  const orig = Math.abs(polyArea(points));
  if (hole) return aa > ab ? a : b;       // 孔洞变大
  return aa < ab ? a : b;                  // 外轮廓变小
}

// contours: [{points:[{x,y}], closed}] （flattened）
// opts: { depth, bevelSize, bevelThickness, zFn(x,y)->z }
export function extrudeContours(contours, opts = {}) {
  const depth = Math.max(0.01, opts.depth ?? 60);
  const bs = Math.max(0, opts.bevelSize ?? 0);
  const bt = Math.max(0, opts.bevelThickness ?? 0);
  const zFn = opts.zFn || (() => 0);
  const classified = classifyContours(contours);
  if (classified.length === 0) return { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };

  const useBevel = bs > 1e-6 && bt > 1e-6;
  const mb = new MeshBuilder();

  // ---- 盖面（前 z=zFn，后 z=zFn+depth），含孔洞三角化 ----
  const capContours = classified.map(c => ({
    points: useBevel ? insetContour(c.points, bs, c.hole) : c.points.map(p => ({ x: p.x, y: p.y })),
    closed: true
  }));
  const capTri = triangulate(capContours);
  const capPos = capTri.positions, capIdx = capTri.indices;
  const capCount = capPos.length / 2;

  // 前面顶点与法线（累加面法线）
  const frontN = new Float32Array(capCount * 3);
  const backN = new Float32Array(capCount * 3);
  const triCount = capIdx.length / 3;
  for (let t = 0; t < triCount; t++) {
    const i0 = capIdx[t * 3], i1 = capIdx[t * 3 + 1], i2 = capIdx[t * 3 + 2];
    const ax = capPos[i0 * 2], ay = capPos[i0 * 2 + 1];
    const bx = capPos[i1 * 2], by = capPos[i1 * 2 + 1];
    const cx = capPos[i2 * 2], cy = capPos[i2 * 2 + 1];
    // 面法线（XY 平面内三角形的法线为 ±Z，考虑 zFn 倾斜时用三维叉积）
    const az = zFn(ax, ay), bz = zFn(bx, by), cz = zFn(cx, cy);
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1e-9;
    nx /= nl; ny /= nl; nz /= nl;
    // 前面朝 -Z
    const flip = nz > 0;
    for (const [i, s] of [[i0, 1], [i1, 1], [i2, 1]]) {
      frontN[i * 3] += flip ? -nx : nx;
      frontN[i * 3 + 1] += flip ? -ny : ny;
      frontN[i * 3 + 2] += flip ? -nz : nz;
      backN[i * 3] += flip ? nx : -nx;
      backN[i * 3 + 1] += flip ? ny : -ny;
      backN[i * 3 + 2] += flip ? nz : -nz;
    }
  }
  const frontVerts = [], backVerts = [];
  for (let i = 0; i < capCount; i++) {
    const x = capPos[i * 2], y = capPos[i * 2 + 1];
    const z = zFn(x, y);
    let n = [frontN[i * 3], frontN[i * 3 + 1], frontN[i * 3 + 2]];
    let nl = Math.hypot(...n) || 1e-9;
    frontVerts.push(mb.vertex([x, y, z], [n[0] / nl, n[1] / nl, n[2] / nl], 'capF'));
    n = [backN[i * 3], backN[i * 3 + 1], backN[i * 3 + 2]];
    nl = Math.hypot(...n) || 1e-9;
    backVerts.push(mb.vertex([x, y, z + depth], [n[0] / nl, n[1] / nl, n[2] / nl], 'capB'));
  }
  for (let t = 0; t < triCount; t++) {
    const i0 = capIdx[t * 3], i1 = capIdx[t * 3 + 1], i2 = capIdx[t * 3 + 2];
    // 前面朝 -Z：按法线判断绕序
    const nz = frontN[i0 * 3 + 2] + frontN[i1 * 3 + 2] + frontN[i2 * 3 + 2];
    if (nz <= 0) mb.tri(frontVerts[i0], frontVerts[i1], frontVerts[i2]);
    else mb.tri(frontVerts[i0], frontVerts[i2], frontVerts[i1]);
    if (nz <= 0) mb.tri(backVerts[i0], backVerts[i2], backVerts[i1]);
    else mb.tri(backVerts[i0], backVerts[i1], backVerts[i2]);
  }

  // ---- 侧壁与倒角环 ----
  for (let ci = 0; ci < classified.length; ci++) {
    const c = classified[ci];
    const pts = c.points;
    const n = pts.length;
    const inset = useBevel ? insetContour(pts, bs, c.hole) : null;
    // 每个轮廓点的“外法线”（XY）
    const edgeNormals = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1e-9;
      // 外法线方向：对外轮廓指外，对孔洞指孔内（即实体外部）
      let nx = dy / l, ny = -dx / l;
      // 用面积符号判断绕序，统一朝外
      const area = polyArea(pts);
      const wantOut = !c.hole;
      // 测试：法线方向是否背离质心
      const cen = centroid(pts);
      const mx = (a.x + b.x) / 2 - cen.x, my = (a.y + b.y) / 2 - cen.y;
      const dotC = nx * mx + ny * my;
      if (wantOut ? dotC < 0 : dotC > 0) { nx = -nx; ny = -ny; }
      edgeNormals.push([nx, ny]);
    }
    const vertNormal = (i) => {
      const n1 = edgeNormals[(i - 1 + n) % n], n2 = edgeNormals[i];
      let nx = n1[0] + n2[0], ny = n1[1] + n2[1];
      const l = Math.hypot(nx, ny) || 1e-9;
      return [nx / l, ny / l, 0];
    };
    const zF = (p) => zFn(p.x, p.y);
    if (!useBevel) {
      // 直接侧壁 zF .. zF+depth
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const na = vertNormal(i), nb = vertNormal((i + 1) % n);
        const v0 = mb.vertex([a.x, a.y, zF(a)], na, 'w' + ci);
        const v1 = mb.vertex([b.x, b.y, zF(b)], nb, 'w' + ci);
        const v2 = mb.vertex([b.x, b.y, zF(b) + depth], nb, 'w' + ci);
        const v3 = mb.vertex([a.x, a.y, zF(a) + depth], na, 'w' + ci);
        mb.quad(v0, v1, v2, v3);
      }
    } else {
      // 侧壁 zF+bt .. zF+depth-bt
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const na = vertNormal(i), nb = vertNormal((i + 1) % n);
        const v0 = mb.vertex([a.x, a.y, zF(a) + bt], na, 'w' + ci);
        const v1 = mb.vertex([b.x, b.y, zF(b) + bt], nb, 'w' + ci);
        const v2 = mb.vertex([b.x, b.y, zF(b) + depth - bt], nb, 'w' + ci);
        const v3 = mb.vertex([a.x, a.y, zF(a) + depth - bt], na, 'w' + ci);
        mb.quad(v0, v1, v2, v3);
      }
      // 前倒角环：原始轮廓(zF+bt) → 内缩轮廓(zF)
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const ai = inset[i], bi = inset[(i + 1) % n];
        const na = vertNormal(i), nb = vertNormal((i + 1) % n);
        // 倒角法线：外法线与 -Z 混合
        const bna = norm3([na[0] * 0.7, na[1] * 0.7, -0.7]);
        const bnb = norm3([nb[0] * 0.7, nb[1] * 0.7, -0.7]);
        const v0 = mb.vertex([a.x, a.y, zF(a) + bt], na, 'w' + ci);
        const v1 = mb.vertex([b.x, b.y, zF(b) + bt], nb, 'w' + ci);
        const v2 = mb.vertex([bi.x, bi.y, zFn(bi.x, bi.y)], bnb, 'bf' + ci);
        const v3 = mb.vertex([ai.x, ai.y, zFn(ai.x, ai.y)], bna, 'bf' + ci);
        mb.quad(v0, v1, v2, v3);
        // 后倒角环
        const bna2 = norm3([na[0] * 0.7, na[1] * 0.7, 0.7]);
        const bnb2 = norm3([nb[0] * 0.7, nb[1] * 0.7, 0.7]);
        const w0 = mb.vertex([a.x, a.y, zF(a) + depth - bt], na, 'w' + ci);
        const w1 = mb.vertex([b.x, b.y, zF(b) + depth - bt], nb, 'w' + ci);
        const w2 = mb.vertex([bi.x, bi.y, zFn(bi.x, bi.y) + depth], bnb2, 'bb' + ci);
        const w3 = mb.vertex([ai.x, ai.y, zFn(ai.x, ai.y) + depth], bna2, 'bb' + ci);
        mb.quad(w0, w3, w2, w1);
      }
    }
  }
  return mb.build();
}

function centroid(pts) {
  let x = 0, y = 0;
  for (const p of pts) { x += p.x; y += p.y; }
  return { x: x / pts.length, y: y / pts.length };
}
function norm3(v) { const l = Math.hypot(...v) || 1e-9; return [v[0] / l, v[1] / l, v[2] / l]; }

// 由路径直接挤出
export function extrudePath(path, opts = {}) {
  const flat = flattenPath(path, opts.segments ?? 20).filter(c => c.points.length >= 3);
  return extrudeContours(flat, opts);
}
