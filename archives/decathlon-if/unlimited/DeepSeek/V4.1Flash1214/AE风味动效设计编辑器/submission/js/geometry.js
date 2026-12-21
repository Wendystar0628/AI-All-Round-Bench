// 二维轮廓、描边、三角剖分、布尔运算、形变、挤出与网格工具
import { clamp, lerp, smoothstep, hash1, noiseVec3, valueNoise2, deg2rad, m4 } from './math.js';

const EPS = 1e-7;
export const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const add2 = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const mul2 = (a, s) => [a[0] * s, a[1] * s];
export const len2 = (a) => Math.hypot(a[0], a[1]);
export const norm2 = (a) => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
export const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vnorm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vsub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export function polyArea(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}
export function polyPerimeter(pts, closed = true) {
  let l = 0;
  for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) l += dist2(pts[i], pts[(i + 1) % pts.length]);
  return l;
}
export function pointInPoly(pt, pts) {
  let inside = false;
  const x = pt[0], y = pt[1];
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-15) + xi) inside = !inside;
  }
  return inside;
}
export function pointInLoops(pt, loops) {
  let c = 0;
  for (const l of loops) if (pointInPoly(pt, l.pts || l)) c++;
  return c % 2 === 1;
}
export function simplifyLoop(pts, eps = 1e-5) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
    const ab = sub2(b, a), bc = sub2(c, b);
    const cr = Math.abs(ab[0] * bc[1] - ab[1] * bc[0]);
    const la = len2(ab), lb = len2(bc);
    if (lb < eps || la < eps) continue;
    if (cr / (la * lb + 1e-12) < 1e-4) continue;
    out.push(b);
  }
  return out.length >= 3 ? out : pts.slice();
}

// ---------- strokes ----------
export function sampleLine(pts, n = 12) {
  // resample arbitrary polyline (open) into roughly n points
  if (pts.length < 2) return pts.slice();
  const total = polyPerimeter(pts, false);
  if (total < 1e-9) return pts.slice();
  const step = total / Math.max(1, n - 1);
  const out = [pts[0].slice()];
  let acc = 0, segIdx = 0;
  let segStart = 0;
  for (let k = 1; k < n - 1; k++) {
    const target = step * k;
    while (segIdx < pts.length - 2 && target > segStart + dist2(pts[segIdx], pts[segIdx + 1])) {
      segStart += dist2(pts[segIdx], pts[segIdx + 1]);
      segIdx++;
    }
    const segLen = dist2(pts[segIdx], pts[segIdx + 1]) || 1;
    const u = clamp((target - segStart) / segLen, 0, 1);
    out.push([lerp(pts[segIdx][0], pts[segIdx + 1][0], u), lerp(pts[segIdx][1], pts[segIdx + 1][1], u)]);
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}
export function catmullRom(points, perSeg = 8) {
  if (points.length <= 2) return points.map((p) => p.slice());
  const out = [];
  const P = (i) => points[clamp(i, 0, points.length - 1)];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let j = 0; j < perSeg; j++) {
      const t = j / perSeg, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  out.push(points[points.length - 1].slice());
  return out;
}

export function strokeOutline(centerline, width, closed = false) {
  const pts = centerline;
  if (pts.length < 2 || width <= 0) return [];
  const hw = width / 2;
  const normals = [];
  for (let i = 0; i < pts.length; i++) {
    let t;
    if (closed) {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
      t = norm2(sub2(b, a));
    } else {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      t = norm2(sub2(b, a));
    }
    normals.push([-t[1], t[0]]);
  }
  const left = pts.map((p, i) => [p[0] + normals[i][0] * hw, p[1] + normals[i][1] * hw]);
  const right = pts.map((p, i) => [p[0] - normals[i][0] * hw, p[1] - normals[i][1] * hw]);
  const loop = [];
  if (closed) {
    for (let i = 0; i < pts.length; i++) loop.push(left[i]);
    for (let i = pts.length - 1; i >= 0; i--) loop.push(right[i]);
  } else {
    for (let i = 0; i < pts.length; i++) loop.push(left[i]);
    // end cap: from left to right around forward tangent
    const ne = normals[normals.length - 1];
    const a0 = Math.atan2(ne[1], ne[0]);
    for (let k = 1; k < 6; k++) {
      const a = a0 - (Math.PI * k) / 6;
      loop.push([pts[pts.length - 1][0] + Math.cos(a) * hw, pts[pts.length - 1][1] + Math.sin(a) * hw]);
    }
    for (let i = pts.length - 1; i >= 0; i--) loop.push(right[i]);
    // start cap
    const ns = normals[0];
    const b0 = Math.atan2(ns[1], ns[0]);
    for (let k = 1; k < 6; k++) {
      const a = b0 - Math.PI - (Math.PI * k) / 6;
      loop.push([pts[0][0] + Math.cos(a) * hw, pts[0][1] + Math.sin(a) * hw]);
    }
  }
  return loop;
}

// triangles for WebGL stroking of open / closed polylines (flat x,y pairs)
export function strokeTriangles(polylines, width, closed = false, colorFn = null) {
  const out = [];
  const hw = width / 2;
  for (let pi = 0; pi < polylines.length; pi++) {
    const pts = polylines[pi];
    if (!pts || pts.length < 2) continue;
    const col = colorFn ? colorFn(pi) : null;
    const pushTri = (a, b, c) => {
      if (col) out.push(a[0], a[1], ...col, b[0], b[1], ...col, c[0], c[1], ...col);
      else out.push(a[0], a[1], b[0], b[1], c[0], c[1]);
    };
    const N = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < N; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const d = sub2(q, p), l = len2(d);
      if (l < 1e-8) continue;
      const n = [-d[1] / l * hw, d[0] / l * hw];
      const a = [p[0] + n[0], p[1] + n[1]], b = [p[0] - n[0], p[1] - n[1]];
      const c = [q[0] + n[0], q[1] + n[1]], e = [q[0] - n[0], q[1] - n[1]];
      pushTri(a, b, c); pushTri(c, b, e);
    }
    // round joins / caps
    const circle = (center, r) => {
      const seg = 8;
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
        pushTri(center, [center[0] + Math.cos(a0) * r, center[1] + Math.sin(a0) * r], [center[0] + Math.cos(a1) * r, center[1] + Math.sin(a1) * r]);
      }
    };
    const start = closed ? 0 : 1;
    const end = closed ? pts.length : pts.length - 1;
    for (let i = start; i < end; i++) circle(pts[i], hw);
    if (!closed) { circle(pts[0], hw); circle(pts[pts.length - 1], hw); }
  }
  return out;
}

export function trimPolyline(pts, start, end, closed = false) {
  // start/end in 0..1 of total length
  if (pts.length < 2) return [];
  const total = polyPerimeter(pts, closed);
  if (total < 1e-9) return [];
  let s = clamp(start, 0, 1) * total, e = clamp(end, 0, 1) * total;
  if (e <= s) return [];
  const samples = [];
  const count = Math.max(4, Math.ceil(pts.length * (e - s) / total * 1.5));
  const src = closed ? [...pts, pts[0]] : pts;
  const pointAt = (d) => {
    let acc = 0;
    for (let i = 0; i < src.length - 1; i++) {
      const sl = dist2(src[i], src[i + 1]);
      if (acc + sl >= d) {
        const u = (d - acc) / (sl || 1);
        return [lerp(src[i][0], src[i + 1][0], u), lerp(src[i][1], src[i + 1][1], u)];
      }
      acc += sl;
    }
    return src[src.length - 1].slice();
  };
  for (let k = 0; k <= count; k++) samples.push(pointAt(lerp(s, e, k / count)));
  return samples;
}
export function trimLoops(loops, start, end, offset = 0) {
  const out = [];
  for (const lp of loops) {
    const pts = lp.pts || lp;
    const s = clamp(start + offset, 0, 1), e = clamp(end + offset, 0, 1);
    // wrap if end exceeds 1
    if (start + offset < 0 || end + offset > 1) {
      const t = trimPolyline(pts, 0, 1, true);
      if (s < 1) out.push(t.slice(0, Math.max(2, Math.round(t.length * clamp(s, 0, 1)))));
      if (e > 1) out.push(t);
      continue;
    }
    const tr = trimPolyline(pts, s, e, true);
    if (tr.length >= 2) out.push(tr);
  }
  return out;
}

export function resampleLoop(pts, count = 80) {
  const n = pts.length;
  if (n < 2) return Array.from({ length: count }, () => pts[0] ? pts[0].slice() : [0, 0]);
  const total = polyPerimeter(pts, true);
  if (total < 1e-10) return Array.from({ length: count }, () => pts[0].slice());
  const out = [];
  let seg = 0, segStart = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / count) * total;
    while (seg < n - 1 && target > segStart + dist2(pts[seg], pts[seg + 1])) {
      segStart += dist2(pts[seg], pts[seg + 1]); seg++;
    }
    const sl = dist2(pts[seg], pts[(seg + 1) % n]) || 1;
    const u = clamp((target - segStart) / sl, 0, 1);
    const b = pts[(seg + 1) % n];
    out.push([lerp(pts[seg][0], b[0], u), lerp(pts[seg][1], b[1], u)]);
  }
  return out;
}

// ---------- loop classification / triangulation ----------
export function classifyLoops(loops) {
  const normalized = loops
    .map((l) => (l.pts ? l.pts : l).map((p) => [p[0], p[1]]))
    .filter((l) => l.length >= 3)
    .map((pts, i) => ({ pts, area: Math.abs(polyArea(pts)), idx: i, depth: 0, parent: -1, group: -1 }));
  normalized.sort((a, b) => b.area - a.area);
  const groups = [];
  for (let i = 0; i < normalized.length; i++) {
    const loop = normalized[i];
    let parent = -1;
    for (let j = i - 1; j >= 0; j--) {
      // point in containing candidate, check first vertex
      if (normalized[j].area > loop.area && pointInPoly(loop.pts[0], normalized[j].pts)) { parent = j; break; }
    }
    loop.parent = parent;
    loop.depth = parent >= 0 ? normalized[parent].depth + 1 : 0;
    loop.hole = loop.depth % 2 === 1;
    if (!loop.hole) {
      loop.group = groups.length;
      groups.push({ outer: loop.pts, holes: [], area: loop.area });
    } else {
      const g = normalized[parent].group;
      loop.group = g;
      if (g >= 0) groups[g].holes.push(loop.pts);
    }
  }
  // normalize orientations: outer CCW, holes CW
  for (const g of groups) {
    if (polyArea(g.outer) < 0) g.outer.reverse();
    for (const h of g.holes) if (polyArea(h) > 0) h.reverse();
  }
  return groups;
}

function pointInTriangle(p, a, b, c) {
  const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
  const d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]);
  const d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
  const neg = d1 < -EPS || d2 < -EPS || d3 < -EPS;
  const pos = d1 > EPS || d2 > EPS || d3 > EPS;
  return !(neg && pos);
}
function samePoint(a, b) { return Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7; }
function cross2(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }

function bridgeHole(poly, hole) {
  // poly CCW, hole CW. Find rightmost hole vertex, ray +x to nearest poly edge.
  let hi = 0;
  for (let i = 1; i < hole.length; i++) {
    if (hole[i][0] > hole[hi][0] + 1e-9 || (Math.abs(hole[i][0] - hole[hi][0]) < 1e-9 && hole[i][1] < hole[hi][1])) hi = i;
  }
  const H = hole[hi];
  let best = null;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ay = a[1], by = b[1];
    if ((ay > H[1]) === (by > H[1])) continue;
    const u = (H[1] - ay) / (by - ay);
    const x = a[0] + (b[0] - a[0]) * u;
    if (x >= H[0] - 1e-7) {
      if (!best || x < best.x - 1e-9) best = { x, i, y: H[1] };
    }
  }
  if (!best) {
    // fallback: nearest vertex
    let bestD = Infinity, bi = 0;
    for (let i = 0; i < poly.length; i++) {
      const d = dist2(poly[i], H);
      if (d < bestD) { bestD = d; bi = i; }
    }
    const out = poly.slice(0, bi + 1);
    for (let k = 0; k < hole.length; k++) out.push(hole[(hi + k) % hole.length]);
    out.push(H);
    return out.concat(poly.slice(bi));
  }
  const I = [best.x, H[1]];
  const out = [];
  for (let i = 0; i <= best.i; i++) out.push(poly[i]);
  out.push(I);
  for (let k = 0; k < hole.length; k++) out.push(hole[(hi + k) % hole.length]);
  out.push(H);
  out.push(I);
  for (let i = best.i + 1; i < poly.length; i++) out.push(poly[i]);
  return out;
}

function earClip(poly) {
  // returns flat triangle points [x,y,...]
  let pts = poly.slice();
  // remove consecutive duplicates
  let cleaned = [];
  for (const p of pts) if (!cleaned.length || !samePoint(p, cleaned[cleaned.length - 1])) cleaned.push(p);
  if (cleaned.length > 1 && samePoint(cleaned[0], cleaned[cleaned.length - 1])) cleaned.pop();
  pts = cleaned;
  if (polyArea(pts) < 0) pts.reverse();
  const tris = [];
  let guard = 0;
  while (pts.length > 3 && guard++ < 6000) {
    let earFound = false;
    const n = pts.length;
    let bestEar = -1, bestArea = Infinity;
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
      const cr = cross2(a, b, c);
      if (cr <= 1e-9) continue;
      let contains = false;
      for (let j = 0; j < n; j++) {
        if (j === i || j === (i - 1 + n) % n || j === (i + 1) % n) continue;
        const q = pts[j];
        if (samePoint(q, a) || samePoint(q, b) || samePoint(q, c)) continue;
        if (pointInTriangle(q, a, b, c)) { contains = true; break; }
      }
      if (!contains) {
        if (cr < bestArea) { bestArea = cr; bestEar = i; }
      }
    }
    if (bestEar >= 0) {
      const i = bestEar, n2 = pts.length;
      const a = pts[(i - 1 + n2) % n2], b = pts[i], c = pts[(i + 1) % n2];
      tris.push(a[0], a[1], b[0], b[1], c[0], c[1]);
      pts.splice(i, 1);
      earFound = true;
    }
    if (!earFound) {
      // try remove collinear or degenerate vertex
      let removed = false;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
        if (Math.abs(cross2(a, b, c)) < 1e-7) { pts.splice(i, 1); removed = true; break; }
      }
      if (!removed) {
        // last resort: drop vertex with smallest abs cross
        let mi = 0, mc = Infinity;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
          const v = Math.abs(cross2(a, b, c));
          if (v < mc) { mc = v; mi = i; }
        }
        const a = pts[(mi - 1 + pts.length) % pts.length], b = pts[mi], c = pts[(mi + 1) % pts.length];
        tris.push(a[0], a[1], b[0], b[1], c[0], c[1]);
        pts.splice(mi, 1);
      }
    }
  }
  if (pts.length === 3) {
    const a = pts[0], b = pts[1], c = pts[2];
    if (Math.abs(cross2(a, b, c)) > 1e-12) tris.push(a[0], a[1], b[0], b[1], c[0], c[1]);
  }
  return tris;
}

export function triangulateLoops(loops) {
  const groups = classifyLoops(loops);
  const out = [];
  for (const g of groups) {
    let poly = g.outer.slice();
    for (const h of g.holes) poly = bridgeHole(poly, h);
    const tris = earClip(poly);
    for (let i = 0; i < tris.length; i++) out.push(tris[i]);
  }
  return out;
}

// ---------- boolean via marching squares ----------
export function booleanLoops(loopsA, loopsB, mode = 'union', gridRes = 150) {
  const all = [...loopsA, ...loopsB].map((l) => l.pts || l);
  if (!loopsA.length && !loopsB.length) return [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const l of all) for (const p of l) {
    if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
  }
  const pad = Math.max(maxX - minX, maxY - minY) * 0.06 + 1e-3;
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  const w = maxX - minX, h = maxY - minY;
  const nx = Math.max(24, Math.round(gridRes * Math.sqrt(w / (h || 1))));
  const ny = Math.max(24, Math.round(gridRes * Math.sqrt(h / (w || 1))));
  const dx = w / nx, dy = h / ny;
  const A = loopsA.map((l) => l.pts || l), B = loopsB.map((l) => l.pts || l);
  const inA = new Uint8Array((nx + 1) * (ny + 1));
  const inB = new Uint8Array((nx + 1) * (ny + 1));
  const val = new Uint8Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const p = [minX + i * dx, minY + j * dy];
      const a = pointInLoops(p, A) ? 1 : 0, b = pointInLoops(p, B) ? 1 : 0;
      const idx = j * (nx + 1) + i;
      inA[idx] = a; inB[idx] = b;
      val[idx] = mode === 'union' ? (a | b) : mode === 'intersect' ? (a & b) : (a && !b ? 1 : 0);
    }
  }
  // store segments by edge keys
  const segAdj = new Map(); // key -> [segIdx...]
  const segs = [];
  const hPt = (i, j) => [minX + (i + 0.5) * dx, minY + j * dy];
  const vPt = (i, j) => [minX + i * dx, minY + (j + 0.5) * dy];
  const hKey = (i, j) => `h${i},${j}`;
  const vKey = (i, j) => `v${i},${j}`;
  const addSeg = (k1, p1, k2, p2) => {
    const idx = segs.length;
    segs.push({ a: k1, b: k2, pa: p1, pb: p2 });
    if (!segAdj.has(k1)) segAdj.set(k1, []);
    if (!segAdj.has(k2)) segAdj.set(k2, []);
    segAdj.get(k1).push(idx); segAdj.get(k2).push(idx);
  };
  const table = {
    0: [], 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]],
    6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[1, 2]],
    12: [[1, 3]], 13: [[0, 1]], 14: [[3, 0]], 15: [],
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const tl = val[j * (nx + 1) + i], tr = val[j * (nx + 1) + i + 1];
      const bl = val[(j + 1) * (nx + 1) + i], br = val[(j + 1) * (nx + 1) + i + 1];
      const code = tl | (tr << 1) | (br << 2) | (bl << 3);
      if (!code || code === 15) continue;
      const edges = [
        [hKey(i, j), hPt(i, j)],
        [vKey(i + 1, j), vPt(i + 1, j)],
        [hKey(i, j + 1), hPt(i, j + 1)],
        [vKey(i, j), vPt(i, j)],
      ];
      let pairs = table[code];
      if (code === 5 || code === 10) {
        const c = (tl + tr + bl + br) >= 2 ? 1 : 0;
        // choose connected topology based on center
        if (code === 5) pairs = c ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]];
        else pairs = c ? [[3, 0], [1, 2]] : [[0, 1], [2, 3]];
      }
      for (const [e1, e2] of pairs) addSeg(edges[e1][0], edges[e1][1], edges[e2][0], edges[e2][1]);
    }
  }
  const used = new Uint8Array(segs.length);
  const loops = [];
  for (let s = 0; s < segs.length; s++) {
    if (used[s]) continue;
    // follow chain from segs[s].b
    const loopPts = [];
    let cur = s, curKey = segs[s].a;
    const startKey = curKey;
    let guard = 0;
    while (cur >= 0 && !used[cur] && guard++ < segs.length + 5) {
      used[cur] = 1;
      const sg = segs[cur];
      const nextKey = sg.a === curKey ? sg.b : sg.a;
      const pt = sg.a === curKey ? sg.pa : sg.pb;
      loopPts.push(pt);
      curKey = nextKey;
      if (curKey === startKey) break;
      const cand = segAdj.get(curKey) || [];
      cur = cand.find((k) => !used[k]);
    }
    if (loopPts.length >= 3) {
      const simp = simplifyLoop(loopPts, 1e-7);
      if (simp.length >= 3 && Math.abs(polyArea(simp)) > dx * dy * 0.1) loops.push(simp);
    }
  }
  return loops;
}

// ---------- morph ----------
export function morphLoops(loopsA, loopsB, t, samples = 72) {
  const tClamped = clamp(t, 0, 1);
  const groupsA = classifyLoops(loopsA), groupsB = classifyLoops(loopsB);
  const outerA = groupsA.map((g) => g.outer).sort((a, b) => Math.abs(polyArea(b)) - Math.abs(polyArea(a)));
  const outerB = groupsB.map((g) => g.outer).sort((a, b) => Math.abs(polyArea(b)) - Math.abs(polyArea(a)));
  const holesA = groupsA.flatMap((g) => g.holes).sort((a, b) => Math.abs(polyArea(b)) - Math.abs(polyArea(a)));
  const holesB = groupsB.flatMap((g) => g.holes).sort((a, b) => Math.abs(polyArea(b)) - Math.abs(polyArea(a)));
  const out = [];
  const morphSet = (arrA, arrB) => {
    const count = Math.max(arrA.length, arrB.length);
    const ca = arrA.reduce((s, l) => [s[0] + l[0][0] / arrA.length, s[1] + l[0][1] / arrA.length], [0, 0]);
    const cb = arrB.reduce((s, l) => [s[0] + l[0][0] / arrB.length, s[1] + l[0][1] / arrB.length], [0, 0]);
    for (let i = 0; i < count; i++) {
      const A = arrA[i] || Array.from({ length: samples }, () => [lerp(ca[0], cb[0], 0.5), lerp(ca[1], cb[1], 0.5)]);
      const B = arrB[i] || Array.from({ length: samples }, () => [lerp(ca[0], cb[0], 0.5), lerp(ca[1], cb[1], 0.5)]);
      const ra = resampleLoop(A, samples), rb = resampleLoop(B, samples);
      // align start point to minimize distance
      let bestOff = 0, bestD = Infinity;
      for (let off = 0; off < samples; off++) {
        let d = 0;
        for (let k = 0; k < samples; k += 4) d += dist2(ra[k], rb[(k + off) % samples]);
        if (d < bestD) { bestD = d; bestOff = off; }
      }
      const loop = [];
      for (let k = 0; k < samples; k++) {
        const b = rb[(k + bestOff) % samples];
        loop.push([lerp(ra[k][0], b[0], tClamped), lerp(ra[k][1], b[1], tClamped)]);
      }
      const area = Math.abs(polyArea(loop));
      if (area > 1e-8) out.push(loop);
    }
  };
  morphSet(outerA, outerB);
  morphSet(holesA, holesB);
  return out;
}

// ---------- extrude ----------
function insetLoop(loop, amount) {
  const n = loop.length;
  const sign = polyArea(loop) >= 0 ? 1 : -1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = loop[(i - 1 + n) % n], p1 = loop[i], p2 = loop[(i + 1) % n];
    const e0 = norm2(sub2(p1, p0)), e1 = norm2(sub2(p2, p1));
    const l0 = [-e0[1], e0[0]], l1 = [-e1[1], e1[0]];
    // inward normals for solid
    const a0 = [l0[0] * sign, l0[1] * sign], a1 = [l1[0] * sign, l1[1] * sign];
    let mx = a0[0] + a1[0], my = a0[1] + a1[1];
    const ml = Math.hypot(mx, my);
    if (ml < 1e-6) { mx = a0[0]; my = a0[1]; } else { mx /= ml; my /= ml; }
    const dot = clamp(mx * a0[0] + my * a0[1], 0.35, 1);
    const d = amount / dot;
    out.push([p1[0] + mx * d, p1[1] + my * d]);
  }
  return out;
}

export function extrudeLoops(loops, depth = 0.3, bevel = 0.03) {
  const groups = classifyLoops(loops);
  if (!groups.length) return emptyMesh();
  const d = Math.max(0.004, depth);
  const b = clamp(bevel, 0, Math.min(d * 0.45, 0.12));
  const zSide = d / 2, zFace = d / 2 + b;
  const pos = [], nor = [];
  const pushTri = (a, b2, c, n) => {
    pos.push(a[0], a[1], a[2], b2[0], b2[1], b2[2], c[0], c[1], c[2]);
    nor.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
  };
  const quad = (a, b2, c, d2) => {
    const n = vnorm3(cross3(vsub3(b2, a), vsub3(c, a)));
    pushTri(a, b2, c, n); pushTri(a, c, d2, n);
  };
  // front / back faces
  const frontTris = triangulateLoops(loops);
  for (let i = 0; i < frontTris.length; i += 6) {
    const a = [frontTris[i], frontTris[i + 1], zFace];
    const b2 = [frontTris[i + 2], frontTris[i + 3], zFace];
    const c = [frontTris[i + 4], frontTris[i + 5], zFace];
    pushTri(a, b2, c, [0, 0, 1]);
    pushTri([a[0], a[1], -zFace], [c[0], c[1], -zFace], [b2[0], b2[1], -zFace], [0, 0, -1]);
  }
  for (const g of groups) {
    const allLoops = [g.outer, ...g.holes];
    for (const loop of allLoops) {
      const L = loop;
      const ins = b > 0 ? insetLoop(L, b) : L;
      const n = L.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const lo = L[i], lj = L[j], io = ins[i], ij = ins[j];
        // side wall (zSide)
        quad([lo[0], lo[1], -zSide], [lj[0], lj[1], -zSide], [lj[0], lj[1], zSide], [lo[0], lo[1], zSide]);
        if (b > 0) {
          // front bevel
          quad([lo[0], lo[1], zSide], [lj[0], lj[1], zSide], [ij[0], ij[1], zFace], [io[0], io[1], zFace]);
          // back bevel
          quad([io[0], io[1], -zFace], [ij[0], ij[1], -zFace], [lj[0], lj[1], -zSide], [lo[0], lo[1], -zSide]);
        }
      }
    }
  }
  return finalizeMesh(pos, nor);
}

export function emptyMesh() {
  return { positions: new Float32Array(0), normals: new Float32Array(0), vertexCount: 0, bounds: { min: [0, 0, 0], max: [0, 0, 0] } };
}
export function finalizeMesh(pos, nor) {
  const positions = new Float32Array(pos), normals = new Float32Array(nor);
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (positions[i + k] < min[k]) min[k] = positions[i + k];
      if (positions[i + k] > max[k]) max[k] = positions[i + k];
    }
  }
  if (!positions.length) { min = [0, 0, 0]; max = [0, 0, 0]; }
  return { positions, normals, vertexCount: positions.length / 3, bounds: { min, max } };
}
export function mergeMeshes(meshes) {
  let total = 0;
  for (const m of meshes) total += m.positions.length;
  const pos = new Float32Array(total), nor = new Float32Array(total);
  let o = 0;
  for (const m of meshes) { pos.set(m.positions, o); nor.set(m.normals, o); o += m.positions.length; }
  return finalizeMesh(Array.from(pos), Array.from(nor));
}
export function transformMesh(mesh, { translate = [0, 0, 0], rotate = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const pos = new Float32Array(mesh.positions), nor = new Float32Array(mesh.normals);
  let M = m4.translate(translate[0], translate[1], translate[2]);
  M = m4.multiply(M, m4.rotateZ(deg2rad(rotate[2] || 0)));
  M = m4.multiply(M, m4.rotateY(deg2rad(rotate[1] || 0)));
  M = m4.multiply(M, m4.rotateX(deg2rad(rotate[0] || 0)));
  M = m4.multiply(M, m4.scale(scale[0], scale[1], scale[2]));
  const NM = m4.normalMat3(M);
  for (let i = 0; i < pos.length; i += 3) {
    const p = m4.transformPoint(M, [pos[i], pos[i + 1], pos[i + 2]]);
    pos[i] = p[0]; pos[i + 1] = p[1]; pos[i + 2] = p[2];
    const x = nor[i], y = nor[i + 1], z = nor[i + 2];
    let nx = NM[0] * x + NM[3] * y + NM[6] * z;
    let ny = NM[1] * x + NM[4] * y + NM[7] * z;
    let nz = NM[2] * x + NM[5] * y + NM[8] * z;
    const l = Math.hypot(nx, ny, nz) || 1;
    nor[i] = nx / l; nor[i + 1] = ny / l; nor[i + 2] = nz / l;
  }
  return finalizeMesh(Array.from(pos), Array.from(nor));
}

// ---------- primitive loops ----------
export function rectLoop(w, h, cx = 0, cy = 0) {
  return [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
}
export function roundedRectLoop(w, h, r = 0, cx = 0, cy = 0, seg = 5) {
  r = clamp(r, 0, Math.min(w, h) / 2 - 1e-4);
  if (r <= 1e-4) return rectLoop(w, h, cx, cy);
  const pts = [];
  const corners = [
    [cx + w / 2 - r, cy + h / 2 - r, 0],
    [cx - w / 2 + r, cy + h / 2 - r, Math.PI / 2],
    [cx - w / 2 + r, cy - h / 2 + r, Math.PI],
    [cx + w / 2 - r, cy - h / 2 + r, Math.PI * 1.5],
  ];
  // y-up, CCW: start right-top? Build around CCW: bottom-right angle -pi/2..0, top-right 0..pi/2, top-left pi/2..pi, bottom-left pi..3pi/2
  const cs = [
    [cx + w / 2 - r, cy - h / 2 + r, -Math.PI / 2],
    [cx + w / 2 - r, cy + h / 2 - r, 0],
    [cx - w / 2 + r, cy + h / 2 - r, Math.PI / 2],
    [cx - w / 2 + r, cy - h / 2 + r, Math.PI],
  ];
  for (const [x, y, a0] of cs) {
    for (let k = 0; k <= seg; k++) {
      const a = a0 + (k / seg) * (Math.PI / 2);
      pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
  }
  return simplifyLoop(pts);
}
export function ellipseLoop(rx, ry, cx = 0, cy = 0, seg = 56) {
  const pts = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}
export function starLoop(r, inner, points = 5, cx = 0, cy = 0) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const rr = i % 2 === 0 ? r : inner;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return pts;
}

// ---------- primitive meshes ----------
export function planeMesh(size = 24, y = 0) {
  const s = size / 2;
  const pos = [
    -s, y, -s, -s, y, s, s, y, s,
    -s, y, -s, s, y, s, s, y, -s,
  ];
  const nor = [];
  for (let i = 0; i < 6; i++) nor.push(0, 1, 0);
  return finalizeMesh(pos, nor);
}
export function cylinderMesh(radius, height, segments = 24, center = [0, 0, 0]) {
  const pos = [], nor = [];
  const h = height / 2, cy = center[1];
  const push = (p, n) => { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); };
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const x0 = center[0] + c0 * radius, z0 = center[2] + s0 * radius;
    const x1 = center[0] + c1 * radius, z1 = center[2] + s1 * radius;
    const p00 = [x0, cy - h, z0], p01 = [x0, cy + h, z0], p10 = [x1, cy - h, z1], p11 = [x1, cy + h, z1];
    const n0 = [c0, 0, s0], n1 = [c1, 0, s1];
    push(p00, n0); push(p10, n1); push(p11, n1);
    push(p00, n0); push(p11, n1); push(p01, n0);
    // caps
    push([center[0], cy + h, center[2]], [0, 1, 0]); push(p10, [0, 1, 0]); push(p11, [0, 1, 0]);
    push([center[0], cy - h, center[2]], [0, -1, 0]); push(p01, [0, -1, 0]); push(p00, [0, -1, 0]);
  }
  return finalizeMesh(pos, nor);
}
export function boxMesh(w, h, d, center = [0, 0, 0]) {
  const lo = extrudeLoops([roundedRectLoop(w, h, Math.min(w, h) * 0.04)], d, 0);
  return transformMesh(lo, { translate: center });
}

// ---------- deformation ----------
export function evalFieldDisplacement(field, vals, p, time = 0) {
  const center = vals.position, radius = Math.max(1e-4, vals.radius);
  const str = vals.strength;
  const off = [p[0] - center[0], p[1] - center[1], p[2] - center[2]];
  const dist = Math.hypot(off[0], off[1], off[2]);
  if (dist > radius || Math.abs(str) < 1e-9) return [0, 0, 0];
  const fall = Math.pow(smoothstep(1, 0, dist / radius), Math.max(0.2, vals.falloff || 1));
  if (vals.type === 'swirl') {
    const axis = vals.axis || [0, 1, 0];
    // tangent around axis
    const t = vnorm3(cross3(axis, off));
    return [t[0] * str * fall, t[1] * str * fall, t[2] * str * fall];
  }
  if (vals.type === 'noise') {
    const nv = noiseVec3([p[0] * (vals.frequency || 1.2) + time * 0.15, p[1] * (vals.frequency || 1.2), p[2] * (vals.frequency || 1.2) - time * 0.1], vals.seed || 1);
    return [nv[0] * str * fall, nv[1] * str * fall, nv[2] * str * fall];
  }
  // radial
  const n = dist > 1e-5 ? [off[0] / dist, off[1] / dist, off[2] / dist] : [0, 1, 0];
  return [n[0] * str * fall, n[1] * str * fall, n[2] * str * fall];
}

export function deformMesh(mesh, opts = {}) {
  if (!mesh || !mesh.vertexCount) return mesh;
  const src = mesh.positions, sn = mesh.normals;
  const pos = new Float32Array(src), nor = new Float32Array(sn);
  const fields = opts.fields || [];
  const pins = opts.pins || [];
  const bend = opts.bend || 0, twist = opts.twist || 0;
  const positionsOnly = !!opts.positionsOnly;
  let minY = Infinity, maxY = -Infinity, midY = 0;
  for (let i = 1; i < src.length; i += 3) { if (src[i] < minY) minY = src[i]; if (src[i] > maxY) maxY = src[i]; }
  midY = (minY + maxY) / 2;
  const hgt = Math.max(1e-3, maxY - minY);
  for (let vi = 0; vi < mesh.vertexCount; vi++) {
    const i = vi * 3;
    let px = src[i], py = src[i + 1], pz = src[i + 2];
    let nx = sn[i], ny = sn[i + 1], nz = sn[i + 2];
    if (twist) {
      const ang = twist * ((py - midY) / hgt);
      const c = Math.cos(ang), s = Math.sin(ang);
      const x = px * c - pz * s, z = px * s + pz * c;
      px = x; pz = z;
      if (!positionsOnly) {
        const tnx = nx * c - nz * s, tnz = nx * s + nz * c;
        nx = tnx; nz = tnz;
      }
    }
    if (bend) {
      const x = px;
      pz += bend * x * x;
      py += bend * 0.18 * x * x;
    }
    // fields
    for (const f of fields) {
      const disp = evalFieldDisplacement(f.field, f.vals, [px, py, pz], opts.time || 0);
      px += disp[0]; py += disp[1]; pz += disp[2];
    }
    // pins: smooth blended transforms, not tearing
    if (pins.length) {
      let sumW = 0;
      let dxa = 0, dya = 0, dza = 0;
      let nax = 0, nay = 0, naz = 0;
      let nSum = 0;
      for (const pin of pins) {
        if (pin.enabled === false) continue;
        const r = Math.max(1e-4, pin.radius || 1);
        const pc = pin.position || [0, 0, 0];
        const off = pin.offset || [0, 0, 0];
        const qx = px - (pc[0] + off[0]), qy = py - (pc[1] + off[1]), qz = pz - (pc[2] + off[2]);
        const d = Math.hypot(qx, qy, qz);
        if (d >= r) continue;
        const w = Math.pow(smoothstep(1, 0, d / r), 1.3) * (pin.strength ?? 1);
        if (w <= 1e-6) continue;
        const ang = deg2rad(pin.rotation || 0);
        const c = Math.cos(ang), s = Math.sin(ang);
        const sc = Array.isArray(pin.scale) ? pin.scale : [pin.scale ?? 1, pin.scale ?? 1, 1];
        const rx = qx * c - qy * s, ry = qx * s + qy * c, rz = qz;
        const sx = rx * sc[0], sy = ry * sc[1], sz = rz * (sc[2] ?? 1);
        const tx = sx * c + sy * s, ty = -sx * s + sy * c;
        dxa += w * (pc[0] + off[0] + tx - px); dya += w * (pc[1] + off[1] + ty - py); dza += w * (pc[2] + sz - pz);
        if (!positionsOnly) {
          const nrx = nx * c - ny * s, nry = nx * s + ny * c;
          const nsx = nrx * sc[0], nsy = nry * sc[1], nsz = nz * (sc[2] ?? 1);
          nax += w * (nsx * c + nsy * s); nay += w * (-nsx * s + nsy * c); naz += w * nsz; nSum += w;
        }
        sumW += w;
      }
      if (sumW > 1e-6) {
        const div = Math.max(1, sumW);
        px += dxa / div; py += dya / div; pz += dza / div;
        if (!positionsOnly && nSum > 1e-6) { nx = nax; ny = nay; nz = naz; }
      }
    }
    pos[i] = px; pos[i + 1] = py; pos[i + 2] = pz;
    if (!positionsOnly) {
      const nl = Math.hypot(nx, ny, nz) || 1;
      nor[i] = nx / nl; nor[i + 1] = ny / nl; nor[i + 2] = nz / nl;
    }
  }
  // 场位移与弯曲改变了几何形状：按变形后的三角面重算法线（按位置焊接，保持平滑）
  if (!positionsOnly && (fields.length > 0 || !!bend)) {
    const accum = new Map();
    const triCount = Math.floor(pos.length / 9);
    const vk = (idx) => `${Math.round(pos[idx] * 2500)},${Math.round(pos[idx + 1] * 2500)},${Math.round(pos[idx + 2] * 2500)}`;
    for (let t = 0; t < triCount; t++) {
      const i = t * 9;
      const ax = pos[i], ay = pos[i + 1], az = pos[i + 2];
      const bx = pos[i + 3], by = pos[i + 4], bz = pos[i + 5];
      const cx = pos[i + 6], cy = pos[i + 7], cz = pos[i + 8];
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const fnx = e1y * e2z - e1z * e2y, fny = e1z * e2x - e1x * e2z, fnz = e1x * e2y - e1y * e2x;
      if (Math.abs(fnx) + Math.abs(fny) + Math.abs(fnz) < 1e-12) continue;
      for (let k = 0; k < 3; k++) {
        const key = vk(i + k * 3);
        let a = accum.get(key);
        if (!a) { a = [0, 0, 0]; accum.set(key, a); }
        a[0] += fnx; a[1] += fny; a[2] += fnz;
      }
    }
    for (let i = 0; i < pos.length; i += 3) {
      const a = accum.get(vk(i));
      if (!a) continue;
      const l = Math.hypot(a[0], a[1], a[2]);
      if (l < 1e-12) continue;
      nor[i] = a[0] / l; nor[i + 1] = a[1] / l; nor[i + 2] = a[2] / l;
    }
  }
  return finalizeMesh(Array.from(pos), Array.from(nor));
}

// ---------- sampling ----------
export function sampleTriangleSurface(mesh, count, rng, nearPoint = null, nearRadius = 0) {
  // area-weighted random points on triangles. If nearPoint given, restrict candidates by triangle bbox/centroid distance.
  const pos = mesh.positions;
  const triCount = mesh.vertexCount / 3;
  if (!triCount) return [];
  const cand = [];
  let total = 0;
  for (let t = 0; t < triCount; t++) {
    const i = t * 9;
    const a = [pos[i], pos[i + 1], pos[i + 2]], b = [pos[i + 3], pos[i + 4], pos[i + 5]], c = [pos[i + 6], pos[i + 7], pos[i + 8]];
    let ok = true;
    if (nearPoint) {
      const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
      ok = Math.hypot(cx - nearPoint[0], cy - nearPoint[1], cz - nearPoint[2]) <= nearRadius;
    }
    if (!ok) continue;
    const cr = cross3(vsub3(b, a), vsub3(c, a));
    const area = 0.5 * Math.hypot(cr[0], cr[1], cr[2]);
    if (area < 1e-10) continue;
    cand.push({ a, b, c, area, n: vnorm3(cr) });
    total += area;
  }
  if (!cand.length) return [];
  const out = [];
  for (let k = 0; k < count; k++) {
    let r = rng() * total, tri = cand[cand.length - 1];
    for (const c of cand) { r -= c.area; if (r <= 0) { tri = c; break; } }
    let u = rng(), v = rng();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v;
    out.push({
      p: [tri.a[0] * w + tri.b[0] * u + tri.c[0] * v, tri.a[1] * w + tri.b[1] * u + tri.c[1] * v, tri.a[2] * w + tri.b[2] * u + tri.c[2] * v],
      n: tri.n,
    });
  }
  return out;
}

export function sampleLoopsLength(loops, count, rng) {
  // points along contours with tangents/normals (2D)
  const res = [];
  const totals = loops.map((l) => polyPerimeter(l.pts || l, true));
  const total = totals.reduce((a, b) => a + b, 0) || 1;
  for (let k = 0; k < count; k++) {
    let r = rng() * total, li = 0;
    while (li < loops.length - 1 && r > totals[li]) { r -= totals[li]; li++; }
    const l = loops[li].pts || loops[li];
    const d = (r / (totals[li] || 1)) * totals[li];
    let acc = 0, seg = 0;
    for (; seg < l.length - 1; seg++) {
      const sl = dist2(l[seg], l[seg + 1]);
      if (acc + sl >= d) break;
      acc += sl;
    }
    const p = l[seg], q = l[(seg + 1) % l.length];
    const sl = dist2(p, q) || 1, u = clamp((d - acc) / sl, 0, 1);
    res.push({ p: [lerp(p[0], q[0], u), lerp(p[1], q[1], u)], t: [(q[0] - p[0]) / sl, (q[1] - p[1]) / sl] });
  }
  return res;
}

// ray intersection (nearest) with triangle mesh, for accurate 3D picking
export function rayMeshNearest(mesh, origin, dir, model = null, maxDist = 1e9) {
  if (!mesh || !mesh.vertexCount) return null;
  const pos = mesh.positions;
  let best = null;
  const invM = model ? m4.invert(model) : null;
  const ro = invM ? m4.transformPoint(invM, origin) : origin;
  const rd0 = invM ? m4.transformDir(invM, dir) : dir;
  const rdl = Math.hypot(rd0[0], rd0[1], rd0[2]) || 1;
  const rd = [rd0[0] / rdl, rd0[1] / rdl, rd0[2] / rdl];
  for (let i = 0; i < pos.length; i += 9) {
    const v0 = [pos[i], pos[i + 1], pos[i + 2]], v1 = [pos[i + 3], pos[i + 4], pos[i + 5]], v2 = [pos[i + 6], pos[i + 7], pos[i + 8]];
    const e1 = vsub3(v1, v0), e2 = vsub3(v2, v0);
    const h = cross3(rd, e2);
    const a = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
    if (Math.abs(a) < 1e-9) continue;
    const f = 1 / a;
    const s = vsub3(ro, v0);
    const u = f * (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]);
    if (u < 0 || u > 1) continue;
    const q = cross3(s, e1);
    const v = f * (rd[0] * q[0] + rd[1] * q[1] + rd[2] * q[2]);
    if (v < 0 || u + v > 1) continue;
    const t = f * (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]);
    if (t > 1e-4 && t < maxDist) {
      best = { t: t * rdl, localT: t, point: [ro[0] + rd[0] * t, ro[1] + rd[1] * t, ro[2] + rd[2] * t], tri: i };
    }
  }
  return best;
}
