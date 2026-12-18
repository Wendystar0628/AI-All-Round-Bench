// 路径模型与运算。
// Path = { contours: [ { pts: [{x,y,in:{x,y}|null,out:{x,y}|null}], closed: bool } ] }
// in/out 为相对顶点的切线手柄偏移
import { cubicAt, clamp, lerp } from '../core/util.js';

export function emptyPath() { return { contours: [] }; }

export function rectPath(x, y, w, h) {
  return { contours: [{ closed: true, pts: [
    { x, y, in: null, out: null }, { x: x + w, y, in: null, out: null },
    { x: x + w, y: y + h, in: null, out: null }, { x, y: y + h, in: null, out: null },
  ] }] };
}

export function ellipsePath(cx, cy, rx, ry) {
  const k = 0.5522847498;
  const ox = rx * k, oy = ry * k;
  return { contours: [{ closed: true, pts: [
    { x: cx, y: cy - ry, in: { x: -ox, y: 0 }, out: { x: ox, y: 0 } },
    { x: cx + rx, y: cy, in: { x: 0, y: -oy }, out: { x: 0, y: oy } },
    { x: cx, y: cy + ry, in: { x: ox, y: 0 }, out: { x: -ox, y: 0 } },
    { x: cx - rx, y: cy, in: { x: 0, y: oy }, out: { x: 0, y: -oy } },
  ] }] };
}

export function pathFromPoints(points, closed = false) {
  // points: [{x,y,in?,out?}]
  return { contours: [{ closed, pts: points.map(p => ({ x: p.x, y: p.y, in: p.in || null, out: p.out || null })) }] };
}

const FLAT_SEGS = 20;
export function flattenContour(contour, segs = FLAT_SEGS) {
  const pts = contour.pts;
  const out = [];
  const n = pts.length;
  if (n === 0) return out;
  out.push({ x: pts[0].x, y: pts[0].y });
  const last = contour.closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const hasCurve = a.out || b.in;
    if (!hasCurve) { out.push({ x: b.x, y: b.y }); continue; }
    const c1 = a.out ? { x: a.x + a.out.x, y: a.y + a.out.y } : { x: a.x, y: a.y };
    const c2 = b.in ? { x: b.x + b.in.x, y: b.y + b.in.y } : { x: b.x, y: b.y };
    for (let s = 1; s <= segs; s++) {
      const t = s / segs;
      out.push({ x: cubicAt(a.x, c1.x, c2.x, b.x, t), y: cubicAt(a.y, c1.y, c2.y, b.y, t) });
    }
  }
  return out;
}

export function flattenPath(path, segs = FLAT_SEGS) {
  return (path?.contours || []).map(c => ({ points: flattenContour(c, segs), closed: c.closed }));
}

export function polylineLength(points, closed = false) {
  let L = 0;
  for (let i = 1; i < points.length; i++) L += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  if (closed && points.length > 1) L += Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y);
  return L;
}

export function pathLength(path) {
  return flattenPath(path).reduce((s, c) => s + polylineLength(c.points, c.closed), 0);
}

// 沿折线按弧长取点
export function pointAtLength(points, closed, dist) {
  const n = points.length;
  if (n === 0) return { x: 0, y: 0 };
  if (n === 1) return { ...points[0] };
  let d = dist;
  const total = polylineLength(points, closed);
  if (closed) { d = ((d % total) + total) % total; } else { d = clamp(d, 0, total); }
  let acc = 0;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = points[i], b = points[(i + 1) % n];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (acc + l >= d) {
      const t = l > 1e-9 ? (d - acc) / l : 0;
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
    }
    acc += l;
  }
  return { ...points[closed ? 0 : n - 1] };
}

// 按弧长切取折线片段 [d0, d1]
export function slicePolyline(points, closed, d0, d1) {
  const total = polylineLength(points, closed);
  if (total < 1e-9) return [];
  if (closed) { d0 = ((d0 % total) + total) % total; d1 = ((d1 % total) + total) % total; }
  else { d0 = clamp(d0, 0, total); d1 = clamp(d1, 0, total); }
  const out = [];
  const n = points.length;
  const segs = closed ? n : n - 1;
  // 收集范围内的顶点
  const sample = (d) => pointAtLength(points, closed, d);
  out.push(sample(d0));
  let acc = 0;
  for (let i = 0; i < segs; i++) {
    const a = points[i], b = points[(i + 1) % n];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const segStart = acc, segEnd = acc + l;
    acc = segEnd;
    // 顶点 b 在 (d0,d1) 内（处理闭合环绕）
    const inRange = closed
      ? ((segEnd > d0 && segEnd < d1) || (d1 < d0 && (segEnd > d0 || segEnd < d1)))
      : (segEnd > d0 && segEnd < d1);
    if (inRange && l > 1e-9) out.push({ x: b.x, y: b.y });
  }
  out.push(sample(d1));
  // 去重相邻点
  const dedup = [];
  for (const p of out) {
    const q = dedup[dedup.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 1e-6) dedup.push(p);
  }
  return dedup;
}

// 修剪路径：start/end/offset 百分数
export function trimPath(path, startPct, endPct, offsetPct = 0) {
  const flat = flattenPath(path);
  const contours = [];
  for (const c of flat) {
    const L = polylineLength(c.points, c.closed);
    if (L < 1e-9) continue;
    let s = (startPct / 100 + offsetPct / 100) * L;
    let e = (endPct / 100 + offsetPct / 100) * L;
    if (c.closed) {
      // 环形修剪可能环绕
      const total = L;
      s = ((s % total) + total) % total;
      e = ((e % total) + total) % total;
      if (endPct - startPct >= 100) { contours.push({ closed: true, pts: c.points.map(p => ({ x: p.x, y: p.y, in: null, out: null })) }); continue; }
      let pts;
      if (e >= s) pts = slicePolyline(c.points, true, s, e);
      else {
        const a = slicePolyline(c.points, true, s, total);
        const b = slicePolyline(c.points, true, 0, e);
        pts = a.concat(b.slice(1));
      }
      if (pts.length > 1) contours.push({ closed: false, pts: pts.map(p => ({ x: p.x, y: p.y, in: null, out: null })) });
    } else {
      s = clamp(s, 0, L); e = clamp(e, 0, L);
      if (e - s < 1e-6) continue;
      const pts = slicePolyline(c.points, false, s, e);
      if (pts.length > 1) contours.push({ closed: false, pts: pts.map(p => ({ x: p.x, y: p.y, in: null, out: null })) });
    }
  }
  return { contours };
}

export function transformPath(path, m) {
  const tp = (p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
  const td = (d) => d ? { x: m[0] * d.x + m[2] * d.y, y: m[1] * d.x + m[3] * d.y } : null;
  return {
    contours: (path?.contours || []).map(c => ({
      closed: c.closed,
      pts: c.pts.map(p => { const q = tp(p); return { x: q.x, y: q.y, in: td(p.in), out: td(p.out) }; })
    }))
  };
}

export function pathBounds(path) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of flattenPath(path)) for (const p of c.points) {
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
  }
  if (minX === Infinity) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function resamplePolyline(points, N, closed = false) {
  const L = polylineLength(points, closed);
  if (L < 1e-9 || points.length === 0) return Array.from({ length: N }, () => ({ ...(points[0] || { x: 0, y: 0 }) }));
  const out = [];
  const count = closed ? N : N;
  for (let i = 0; i < count; i++) {
    const d = closed ? (i / N) * L : (i / (N - 1)) * L;
    out.push(pointAtLength(points, closed, d));
  }
  return out;
}

function contourArea(points) {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

function centroid(points) {
  let x = 0, y = 0;
  for (const p of points) { x += p.x; y += p.y; }
  return { x: x / points.length, y: y / points.length };
}

export function pointInContour(pt, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if (((a.y > pt.y) !== (b.y > pt.y)) && (pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x)) inside = !inside;
  }
  return inside;
}

// 路径形变：两个路径之间按 f 插值，孔洞保持对应
export function morphPaths(a, b, f) {
  const fa = flattenPath(a), fb = flattenPath(b);
  if (fa.length === 0) return JSON.parse(JSON.stringify(b));
  if (fb.length === 0) return JSON.parse(JSON.stringify(a));
  // 分类外轮廓与孔洞（按包含深度）
  const classify = (flat) => flat.map(c => {
    let depth = 0;
    const cen = centroid(c.points);
    for (const o of flat) {
      if (o === c) continue;
      if (pointInContour(cen, o.points)) depth++;
    }
    return { ...c, depth, area: Math.abs(contourArea(c.points)), cen };
  });
  const ca = classify(fa), cb = classify(fb);
  const outersA = ca.filter(c => c.depth % 2 === 0).sort((x, y) => y.area - x.area);
  const outersB = cb.filter(c => c.depth % 2 === 0).sort((x, y) => y.area - x.area);
  const holesA = ca.filter(c => c.depth % 2 === 1).sort((x, y) => y.area - x.area);
  const holesB = cb.filter(c => c.depth % 2 === 1).sort((x, y) => y.area - x.area);
  const contours = [];
  const pairUp = (list, other, isHole) => {
    const used = new Set();
    for (const c of list) {
      // 找最近质心且未使用的匹配
      let best = null, bestD = Infinity;
      for (const o of other) {
        if (used.has(o)) continue;
        const d = Math.hypot(o.cen.x - c.cen.x, o.cen.y - c.cen.y) + Math.abs(o.area - c.area) * 0.001;
        if (d < bestD) { bestD = d; best = o; }
      }
      const target = best || other[list.indexOf(c) % Math.max(other.length, 1)];
      if (target) used.add(target);
      const N = clamp(Math.max(c.points.length, target ? target.points.length : 0, 24), 24, 220);
      const pa = resamplePolyline(c.points, N, c.closed);
      const pb = target ? resamplePolyline(target.points, N, target.closed) : pa;
      // 对齐起点：找 pb 中离 pa[0] 最近的点作为起点（保持对应）
      let off = 0, bd = Infinity;
      for (let i = 0; i < pb.length; i++) {
        const d = Math.hypot(pb[i].x - pa[0].x, pb[i].y - pa[0].y);
        if (d < bd) { bd = d; off = i; }
      }
      const pbr = pb.slice(off).concat(pb.slice(0, off));
      const pts = pa.map((p, i) => ({
        x: lerp(p.x, pbr[i].x, f), y: lerp(p.y, pbr[i].y, f), in: null, out: null
      }));
      contours.push({ closed: c.closed && (target ? target.closed : c.closed), pts });
    }
  };
  pairUp(outersA, outersB, false);
  pairUp(holesA, holesB, true);
  // 若 b 多出的轮廓，淡入
  const matchedB = new Set();
  return { contours };
}

// 将路径切分为 K 段弧长大致相等的开放折线（用于「写成」逐笔出现）
export function splitIntoChunks(path, K) {
  const flat = flattenPath(path);
  const items = flat.map(c => ({ points: c.points, closed: c.closed, cen: centroid(c.points), len: polylineLength(c.points, c.closed) }))
    .sort((a, b) => (a.cen.x - b.cen.x) || (a.cen.y - b.cen.y));
  const total = items.reduce((s, c) => s + c.len, 0);
  if (total < 1e-9) return [];
  K = clamp(K, 1, 24);
  const chunks = [];
  let acc = 0;
  const bounds = [];
  for (let i = 0; i <= K; i++) bounds.push((i / K) * total);
  for (const item of items) {
    const start = acc, end = acc + item.len;
    acc = end;
    for (let i = 0; i < K; i++) {
      const b0 = bounds[i], b1 = bounds[i + 1];
      const s = Math.max(start, b0), e = Math.min(end, b1);
      if (e - s < 1e-6) continue;
      const pts = slicePolyline(item.points, item.closed, s - start, e - start);
      if (pts.length > 1) {
        if (!chunks[i]) chunks[i] = [];
        chunks[i].push({ closed: false, pts: pts.map(p => ({ x: p.x, y: p.y, in: null, out: null })) });
      }
    }
  }
  return chunks.filter(Boolean).map(contours => ({ contours }));
}

// 折线偏移（用于倒角内缩），miter 连接
export function offsetPolyline(points, dist, closed = true) {
  const n = points.length;
  if (n < 3) return points.map(p => ({ ...p }));
  const out = [];
  const segs = closed ? n : n - 1;
  const normals = [];
  for (let i = 0; i < segs; i++) {
    const a = points[i], b = points[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1e-9;
    normals.push({ x: -dy / l, y: dx / l });
  }
  for (let i = 0; i < n; i++) {
    const n1 = normals[(i - 1 + segs) % segs];
    const n2 = normals[i % segs];
    let nx = n1.x + n2.x, ny = n1.y + n2.y;
    const nl = Math.hypot(nx, ny) || 1e-9;
    nx /= nl; ny /= nl;
    const dot = nx * n2.x + ny * n2.y;
    const miter = 1 / Math.max(0.35, dot);
    out.push({ x: points[i].x + nx * dist * miter, y: points[i].y + ny * dist * miter });
  }
  return out;
}

export function chaikin(points, iterations = 1, closed = true) {
  let pts = points;
  for (let it = 0; it < iterations; it++) {
    const out = [];
    const n = pts.length;
    const segs = closed ? n : n - 1;
    if (!closed) out.push({ ...pts[0] });
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    if (!closed) out.push({ ...pts[n - 1] });
    pts = out;
  }
  return pts;
}

export function distToPolyline(pt, points, closed = false) {
  let best = Infinity;
  const n = points.length;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = points[i], b = points[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1e-9;
    let t = ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / l2;
    t = clamp(t, 0, 1);
    const px = a.x + t * dx, py = a.y + t * dy;
    best = Math.min(best, Math.hypot(pt.x - px, pt.y - py));
  }
  return best;
}
