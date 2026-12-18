// 布尔运算：栅格化合成 + 轮廓追踪（对任意用户绘制形状有效，天然支持孔洞）
// 以及多边形三角化（ear clipping + 孔洞桥接）
import { flattenPath, pointInContour } from './path.js';
import { traceCanvas, tracedToPath } from './trace.js';

const boolCache = new Map();

function pathKey(path) {
  return JSON.stringify(path).length + ':' + JSON.stringify(path).slice(0, 4000);
}

function drawPathToCtx(ctx, path, scale, ox, oy) {
  const flat = flattenPath(path, 24);
  ctx.beginPath();
  for (const c of flat) {
    const pts = c.points;
    if (pts.length < 2) continue;
    ctx.moveTo(pts[0].x * scale + ox, pts[0].y * scale + oy);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * scale + ox, pts[i].y * scale + oy);
    if (c.closed) ctx.closePath();
  }
}

// op: 'union' | 'subtract' | 'intersect' | 'exclude'
// 返回 Path（在 A 的坐标系中）
export function booleanPaths(pathA, pathB, op, bounds) {
  const key = op + '|' + pathKey(pathA) + '|' + pathKey(pathB);
  if (boolCache.has(key)) return boolCache.get(key);
  const b = bounds || { x: -2000, y: -2000, w: 8000, h: 8000 };
  const maxDim = 900;
  const scale = Math.min(maxDim / Math.max(b.w, 1), maxDim / Math.max(b.h, 1), 4);
  const W = Math.max(8, Math.ceil(b.w * scale) + 4);
  const H = Math.max(8, Math.ceil(b.h * scale) + 4);
  const ox = -b.x * scale + 2, oy = -b.y * scale + 2;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#fff';
  // 先画 A
  drawPathToCtx(ctx, pathA, scale, ox, oy);
  ctx.fill('evenodd');
  // 再按运算合成 B
  ctx.globalCompositeOperation =
    op === 'union' ? 'source-over' :
    op === 'subtract' ? 'destination-out' :
    op === 'intersect' ? 'source-in' : 'xor';
  drawPathToCtx(ctx, pathB, scale, ox, oy);
  ctx.fill('evenodd');
  ctx.globalCompositeOperation = 'source-over';
  const traced = traceCanvas(cv, 128, 1.0);
  // 坐标还原
  for (const c of traced) for (const p of c.points) {
    p.x = (p.x - ox) / scale; p.y = (p.y - oy) / scale;
  }
  const result = tracedToPath(traced);
  if (boolCache.size > 300) boolCache.clear();
  boolCache.set(key, result);
  return result;
}

// ---------------- 三角化 ----------------
// 输入：flatted contours [{points:[{x,y}], closed}]（可含孔洞）
// 输出：{ positions: Float32Array([x,y,...]), indices: Uint32Array }
export function triangulate(contours) {
  // 分类外轮廓与孔洞
  const classified = contours.map(c => {
    let depth = 0;
    const probe = c.points[0];
    for (const o of contours) {
      if (o === c || o.points.length < 3) continue;
      if (pointInContour(probe, o.points)) depth++;
    }
    return { pts: c.points.slice(), depth, hole: depth % 2 === 1 };
  }).filter(c => c.pts.length >= 3);

  const positions = [];
  const indices = [];
  const outers = classified.filter(c => !c.hole);
  const holes = classified.filter(c => c.hole);

  for (const outer of outers) {
    // 分配给它的孔洞（质心在其内）
    const myHoles = holes.filter(h => pointInContour(centroidOf(h.pts), outer.pts));
    let poly = outer.pts.map(p => ({ x: p.x, y: p.y }));
    // 确保外轮廓为 CCW（在 y 向下坐标系中 area>0 视为 CCW；统一用有符号面积调整）
    if (signedArea(poly) < 0) poly.reverse();
    // 桥接孔洞
    const sortedHoles = myHoles.map(h => {
      let pts = h.pts.map(p => ({ x: p.x, y: p.y }));
      if (signedArea(pts) > 0) pts.reverse(); // 孔洞取反向
      return pts;
    }).sort((a, b) => Math.max(...b.map(p => p.x)) - Math.max(...a.map(p => p.x)));
    for (const hole of sortedHoles) {
      poly = bridgeHole(poly, hole);
    }
    const tris = earClip(poly);
    const base = positions.length / 2;
    for (const p of poly) positions.push(p.x, p.y);
    for (const t of tris) indices.push(base + t[0], base + t[1], base + t[2]);
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

function centroidOf(pts) {
  let x = 0, y = 0;
  for (const p of pts) { x += p.x; y += p.y; }
  return { x: x / pts.length, y: y / pts.length };
}

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

function segIntersect(a, b, c, d) {
  const d1 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d2 = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
  const d3 = (d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x);
  const d4 = (d.x - c.x) * (b.y - c.y) - (d.y - c.y) * (b.x - c.x);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

// 将孔洞桥接进外轮廓（keyhole 桥接）
function bridgeHole(poly, hole) {
  // 找孔洞最右点
  let hi = 0;
  for (let i = 1; i < hole.length; i++) if (hole[i].x > hole[hi].x) hi = i;
  const h = hole[hi];
  // 找外轮廓上可见的最近顶点
  let best = -1, bestD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const d = Math.hypot(p.x - h.x, p.y - h.y);
    if (d >= bestD) continue;
    // 检查线段 h-p 是否与任何边相交
    let ok = true;
    for (let j = 0; j < poly.length; j++) {
      const a = poly[j], b = poly[(j + 1) % poly.length];
      if (a === p || b === p) continue;
      if (segIntersect(h, p, a, b)) { ok = false; break; }
    }
    if (!ok) continue;
    for (let j = 0; j < hole.length; j++) {
      const a = hole[j], b = hole[(j + 1) % hole.length];
      if (a === h || b === h) continue;
      if (segIntersect(h, p, a, b)) { ok = false; break; }
    }
    if (ok) { best = i; bestD = d; }
  }
  if (best < 0) best = 0;
  const p = poly[best];
  // 构建桥接多边形：poly[0..best] + p + hole[hi..] + hole[..hi] + h + p + poly[best..]
  const holeRot = hole.slice(hi).concat(hole.slice(0, hi));
  const merged = [
    ...poly.slice(0, best + 1),
    { x: p.x, y: p.y },
    ...holeRot,
    { x: h.x, y: h.y },
    { x: p.x, y: p.y },
    ...poly.slice(best)
  ];
  return merged;
}

function pointInTri(p, a, b, c) {
  const d1 = (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y);
  const d2 = (p.x - c.x) * (b.y - c.y) - (b.x - c.x) * (p.y - c.y);
  const d3 = (p.x - a.x) * (c.y - a.y) - (c.x - a.x) * (p.y - a.y);
  const hasNeg = d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9;
  const hasPos = d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9;
  return !(hasNeg && hasPos);
}

// ear clipping（输入为简单多边形，CCW）
function earClip(poly) {
  const n = poly.length;
  if (n < 3) return [];
  const idx = [...Array(n).keys()];
  const tris = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i - 1 + idx.length) % idx.length];
      const i1 = idx[i];
      const i2 = idx[(i + 1) % idx.length];
      const a = poly[i0], b = poly[i1], c = poly[i2];
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (cross <= 1e-12) continue; // 凹顶点或共线
      let contains = false;
      for (const j of idx) {
        if (j === i0 || j === i1 || j === i2) continue;
        if (pointInTri(poly[j], a, b, c)) { contains = true; break; }
      }
      if (contains) continue;
      tris.push([i0, i1, i2]);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) {
      // 数值困境：移除夹角最小的顶点
      let worst = 0, worstAngle = Infinity;
      for (let i = 0; i < idx.length; i++) {
        const a = poly[idx[(i - 1 + idx.length) % idx.length]];
        const b = poly[idx[i]];
        const c = poly[idx[(i + 1) % idx.length]];
        const v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: c.x - b.x, y: c.y - b.y };
        const ang = Math.abs(Math.atan2(v1.x * v2.y - v1.y * v2.x, v1.x * v2.x + v1.y * v2.y));
        if (ang < worstAngle) { worstAngle = ang; worst = i; }
      }
      idx.splice(worst, 1);
    }
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}
