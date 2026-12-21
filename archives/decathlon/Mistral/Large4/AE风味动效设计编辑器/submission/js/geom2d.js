// geom2d.js — 2D paths, sampling, strokes, trim, booleans, morph, triangulation
import { clamp, lerp } from './util.js';

// path: { closed, pts: [{p:[x,y], si:[x,y], so:[x,y]}] } tangents relative to point
export function makePath(closed = false) { return { closed, pts: [] }; }
export function pathFromPoints(pts, closed = true) {
  return { closed, pts: pts.map(p => ({ p: [p[0], p[1]], si: [0, 0], so: [0, 0] })) };
}
export function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
export function segPoint(a, u) {
  // a: {p, si, so}, b implicit next; here single-segment bezier between a.p..b.p
  return null;
}
export function pathSegPoint2(a, b, u) {
  const p0 = a.p, p1 = [a.p[0] + a.so[0], a.p[1] + a.so[1]];
  const p3 = b.p, p2 = [b.p[0] + b.si[0], b.p[1] + b.si[1]];
  const u2 = 1 - u;
  return [u2 * u2 * u2 * p0[0] + 3 * u2 * u2 * u * p1[0] + 3 * u2 * u * u * p2[0] + u * u * u * p3[0],
          u2 * u2 * u2 * p0[1] + 3 * u2 * u2 * u * p1[1] + 3 * u2 * u * u * p2[1] + u * u * u * p3[1]];
}
// flatten path to polyline
export function flattenPath(path, perSeg = 12) {
  const pts = path.pts; if (!pts.length) return [];
  const out = [];
  const n = pts.length;
  const segs = path.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    for (let j = 0; j < perSeg; j++) out.push(pathSegPoint2(a, b, j / perSeg));
  }
  out.push(path.closed ? pts[0].p : pts[n - 1].p);
  return out;
}
export function polyLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (pts.length > 2) L += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
  return L;
}
export function pointAtLength(pts, s, closed = true) {
  const total = polyLength(closed ? pts.concat([pts[0]]) : pts);
  // build cumulative
  let acc = 0;
  const P = closed && pts.length > 2 ? pts.concat([pts[0]]) : pts;
  for (let i = 1; i < P.length; i++) {
    const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    if (acc + d >= s) {
      const u = d > 0 ? (s - acc) / d : 0;
      return [lerp(P[i - 1][0], P[i][0], u), lerp(P[i - 1][1], P[i][1], u)];
    }
    acc += d;
  }
  return P[P.length - 1];
}
export function subPolyline(pts, s0, s1, closed = true) {
  // extract sub polyline between arc lengths s0..s1 (in px along path)
  const P = closed && pts.length > 2 ? pts.concat([pts[0]]) : pts;
  const total = polyLength(P);
  const out = [];
  let acc = 0;
  const push = (p) => out.push(p);
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const segStart = acc, segEnd = acc + d;
    if (segEnd >= s0 && segStart <= s1) {
      const u0 = clamp((s0 - segStart) / (d || 1e-9), 0, 1), u1 = clamp((s1 - segStart) / (d || 1e-9), 0, 1);
      if (u0 > 0) push([lerp(a[0], b[0], u0), lerp(a[1], b[1], u0)]);
      if (u1 < 1) push([lerp(a[0], b[0], u1), lerp(a[1], b[1], u1)]);
      else push([b[0], b[1]]);
    }
    acc = segEnd;
  }
  if (!out.length) return [pointAtLength(P, s0, false)];
  return out;
}
// stroke a polyline into a filled outline polygon (round joins/caps approx)
export function strokePolyline(pts, width, closed = false) {
  const hw = width / 2;
  if (pts.length < 2) return [];
  const n = pts.length;
  const left = [], right = [];
  const P = closed ? pts.concat([pts[0], pts[1] || pts[0]]) : pts;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const nx = -dy * hw, ny = dx * hw;
    left.push([p[0] + nx, p[1] + ny]);
    right.push([p[0] - nx, p[1] - ny]);
  }
  if (closed) { left.shift(); right.shift(); left.pop(); right.pop(); return left.concat(right.reverse()); }
  // caps
  return left.concat(right.reverse());
}

// ---------- boolean ops via raster + marching squares ----------
// contours: array of arrays of [x,y] (outer+holes mixed, even-odd)
export function rasterBoolean(contoursA, contoursB, op, bbox, res = 220) {
  const { x0, y0, x1, y1 } = bbox;
  const W = Math.max(8, Math.round((x1 - x0) / (Math.max(x1 - x0, y1 - y0)) * res));
  const H = Math.max(8, Math.round((y1 - y0) / (Math.max(x1 - x0, y1 - y0)) * res));
  const gridA = raster(contoursA, x0, y0, x1, y1, W, H);
  const gridB = raster(contoursB, x0, y0, x1, y1, W, H);
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const a = gridA[i], b = gridB[i];
    out[i] = op === 'union' ? (a || b) : op === 'subtract' ? (a && !b) : op === 'intersect' ? (a && b) : (a !== b) ? 1 : 0;
  }
  return marchingSquares(out, W, H, x0, y0, x1, y1);
}
function raster(contours, x0, y0, x1, y1, W, H) {
  const g = new Uint8Array(W * H);
  const polys = contours.map(c => c.map(([x, y]) => [(x - x0) / (x1 - x0) * (W - 1), (y - y0) / (y1 - y0) * (H - 1)]));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let inside = 0;
      for (const poly of polys) {
        // ray cast
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi) c = !c;
        }
        if (c) inside++;
      }
      g[y * W + x] = inside % 2;
    }
  }
  return g;
}
export function marchingSquares(g, W, H, x0, y0, x1, y1) {
  // returns array of contours (arrays of [x,y]) in world coords
  const sx = (x1 - x0) / (W - 1), sy = (y1 - y0) / (H - 1);
  const contours = [];
  const visited = new Set();
  const val = (x, y) => (x >= 0 && y >= 0 && x < W && y < H) ? g[y * W + x] : 0;
  // edge following on dual grid: track segments between cell corners
  const segs = [];
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const a = val(x, y), b = val(x + 1, y), c = val(x + 1, y + 1), d = val(x, y + 1);
    const idx = a | (b << 1) | (c << 2) | (d << 3);
    if (idx === 0 || idx === 15) continue;
    const top = [x + 0.5, y], right = [x + 1, y + 0.5], bottom = [x + 0.5, y + 1], left = [x, y + 0.5];
    const push = (p, q) => segs.push([p, q]);
    switch (idx) {
      case 1: case 14: push(left, top); break;
      case 2: case 13: push(top, right); break;
      case 3: case 12: push(left, right); break;
      case 4: case 11: push(right, bottom); break;
      case 6: case 9: push(top, bottom); break;
      case 7: case 8: push(left, bottom); break;
      case 5: push(left, top); push(right, bottom); break;
      case 10: push(top, right); push(left, bottom); break;
    }
  }
  // chain segments
  const key = p => p[0].toFixed(3) + ',' + p[1].toFixed(3);
  const map = new Map();
  for (const [p, q] of segs) {
    const k1 = key(p), k2 = key(q);
    if (!map.has(k1)) map.set(k1, []);
    if (!map.has(k2)) map.set(k2, []);
    map.get(k1).push(q); map.get(k2).push(p);
  }
  for (const [start, nexts] of map) {
    if (!nexts.length || visited.has(start)) continue;
    const contour = [];
    let cur = start, prev = null;
    for (let step = 0; step < 10000; step++) {
      const [cx, cy] = cur.split(',').map(Number);
      contour.push([x0 + cx * sx, y0 + cy * sy]);
      visited.add(cur);
      const nxt = map.get(cur).find(n => key(n) !== prev);
      if (!nxt) break;
      prev = cur; cur = key(nxt);
      if (cur === start) break;
    }
    if (contour.length >= 3) {
      // simplify + smooth
      const simp = douglasPeucker(contour, 1.2);
      contours.push(smoothContour(simp.length >= 3 ? simp : contour, 2));
    }
  }
  return contours;
}
function douglasPeucker(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Array(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxD = 0, idx = -1;
    const A = pts[a], B = pts[b];
    for (let i = a + 1; i < b; i++) {
      const d = pointSegDist(pts[i], A, B);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps && idx > 0) { keep[idx] = true; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function pointSegDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1e-9;
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2; t = clamp(t, 0, 1);
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function smoothContour(pts, n = 1) {
  if (pts.length < 4) return pts;
  let out = pts;
  for (let k = 0; k < n; k++) {
    const res = [out[0]];
    for (let i = 1; i < out.length - 1; i++) {
      res.push([(out[i - 1][0] + out[i][0] * 2 + out[i + 1][0]) / 4, (out[i - 1][1] + out[i][1] * 2 + out[i + 1][1]) / 4]);
    }
    res.push(out[out.length - 1]);
    out = res;
  }
  return out;
}

// ---------- morph between two sets of contours ----------
export function morphContours(A, B, u) {
  // resample each contour to fixed N points by arc length, pair by index
  const N = 64;
  const ra = A.map(c => resampleClosed(c, N));
  const rb = B.map(c => resampleClosed(c, N));
  const n = Math.max(ra.length, rb.length);
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = ra[i % ra.length], b = rb[i % rb.length];
    out.push(a.map((p, j) => [lerp(p[0], b[j][0], u), lerp(p[1], b[j][1], u)]));
  }
  return out;
}
export function resampleClosed(pts, n) {
  const P = pts.concat([pts[0]]);
  const total = polyLength(P);
  const out = [];
  for (let i = 0; i < n; i++) out.push(pointAtLength(P, (i / n) * total, false));
  return out;
}

// ---------- triangulation with holes: raster mask + bridge-splice + guarded ear clip ----------
export function triangulate(contours) {
  const clean = contours.filter(c => c && c.length >= 3);
  if (!clean.length) return [];
  const sorted = [...clean].sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
  // bbox for mask
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of sorted) for (const p of c) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const W = 160, H = Math.max(8, Math.round(160 * (y1 - y0) / Math.max(x1 - x0, 1e-6)));
  const mask = rasterContours(sorted, x0, y0, x1, y1, W, H);
  const insideMask = (x, y) => {
    const gx = Math.floor((x - x0) / (x1 - x0 + 1e-9) * W), gy = Math.floor((y - y0) / (y1 - y0 + 1e-9) * H);
    return gx >= 0 && gy >= 0 && gx < W && gy < H && mask[gy * W + gx];
  };
  let outer = sorted[0].map(p => ({ x: p[0], y: p[1] }));
  const holes = sorted.slice(1);
  for (const h of holes) {
    const hp = h.map(p => ({ x: p[0], y: p[1] }));
    let hi = 0;
    for (let i = 1; i < hp.length; i++) if (hp[i].x > hp[hi].x || (hp[i].x === hp[hi].x && hp[i].y < hp[hi].y)) hi = i;
    const M = hp[hi];
    // bridge to nearest outer vertex whose connecting segment stays inside the region (mask-checked)
    let bi = -1, bd = Infinity;
    const cand = [];
    for (let i = 0; i < outer.length; i++) { const d = (outer[i].x - M.x) ** 2 + (outer[i].y - M.y) ** 2; cand.push([d, i]); }
    cand.sort((a, b) => a[0] - b[0]);
    for (const [d, i] of cand) {
      const mx = (outer[i].x + M.x) / 2, my = (outer[i].y + M.y) / 2;
      if (insideMask(mx, my)) { bi = i; bd = d; break; }
    }
    if (bi < 0) bi = cand[0][1];
    const rotated = hp.slice(hi).concat(hp.slice(0, hi + 1));
    outer = outer.slice(0, bi + 1).concat(rotated).concat(outer.slice(bi));
  }
  if (signedArea(outer.map(p => [p.x, p.y])) < 0) outer.reverse();
  triangulate.lastSpliced = outer.map(p => [p.x, p.y]);
  return earClipGuarded(outer, insideMask);
}
function rasterContours(contours, x0, y0, x1, y1, W, H) {
  const g = new Uint8Array(W * H);
  const polys = contours.map(c => c.map(([x, y]) => [(x - x0) / (x1 - x0 + 1e-9) * (W - 1), (y - y0) / (y1 - y0 + 1e-9) * (H - 1)]));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let inside = 0;
    for (const poly of polys) {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        if ((yi > y + 0.5) !== (yj > y + 0.5) && x + 0.5 < (xj - xi) * (y + 0.5 - yi) / ((yj - yi) || 1e-9) + xi) c = !c;
      }
      if (c) inside++;
    }
    g[y * W + x] = inside % 2;
  }
  return g;
}
function earClipGuarded(pts, insideMask) {
  const idx = pts.map((_, i) => i);
  const tris = [];
  let guard = 0;
  const area = (p, q, r) => (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  const pip = (a, b, c, p) => {
    const d1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    const d2 = (c.x - b.x) * (p.y - b.y) - (c.y - b.y) * (p.x - b.x);
    const d3 = (a.x - c.x) * (p.y - c.y) - (a.y - c.y) * (p.x - c.x);
    const neg = d1 < -1e-7 || d2 < -1e-7 || d3 < -1e-7, pos = d1 > 1e-7 || d2 > 1e-7 || d3 > 1e-7;
    return (neg || pos) && !(neg && pos); // all-same-sign => inside triangle
  };
  while (idx.length > 3 && guard++ < 50000) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const ai = idx[(i - 1 + idx.length) % idx.length], bi = idx[i], ci = idx[(i + 1) % idx.length];
      const a = pts[ai], b = pts[bi], c = pts[ci];
      if (area(a, b, c) <= 1e-9) continue;
      // centroid must be inside the region (protects holes)
      const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3;
      if (!insideMask(cx, cy)) continue;
      let ok = true;
      for (const j of idx) {
        if (j === ai || j === bi || j === ci) continue;
        if (pip(a, b, c, pts[j])) { ok = false; break; }
      }
      if (ok) { tris.push(ai, bi, ci); idx.splice(i, 1); clipped = true; break; }
    }
    if (!clipped) {
      for (let i = 0; i < idx.length; i++) {
        const a = pts[idx[(i - 1 + idx.length) % idx.length]], b = pts[idx[i]], c = pts[idx[(i + 1) % idx.length]];
        if (Math.abs(area(a, b, c)) < 1e-9 || (a.x === b.x && a.y === b.y)) { idx.splice(i, 1); clipped = true; break; }
      }
      if (!clipped) {
        // last resort: clip vertex whose ear centroid is inside
        for (let i = 0; i < idx.length; i++) {
          const ai = idx[(i - 1 + idx.length) % idx.length], bi = idx[i], ci = idx[(i + 1) % idx.length];
          const a = pts[ai], b = pts[bi], c = pts[ci];
          if (insideMask((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3)) { tris.push(ai, bi, ci); idx.splice(i, 1); clipped = true; break; }
        }
        if (!clipped) { tris.push(idx[0], idx[1], idx[2]); idx.splice(1, 1); }
      }
    }
  }
  if (idx.length === 3) tris.push(idx[0], idx[1], idx[2]);
  return tris;
}
