// Multi-contour 2D Bezier path geometry: flattening, winding, arc-length trim, repeater, morphing with hole correspondence

import { clamp, lerp } from '../core/math.js';

// Signed area (positive = CCW in Y-up coords, negative = CW)
export function signedArea(pts) {
  let area = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area * 0.5;
}

export function polygonCentroid(pts) {
  let cx = 0, cy = 0;
  const n = pts.length;
  if (n === 0) return [0, 0];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const cross = a[0] * b[1] - b[0] * a[1];
    area += cross;
    cx += (a[0] + b[0]) * cross;
    cy += (a[1] + b[1]) * cross;
  }
  if (Math.abs(area) < 1e-6) {
    let sx = 0, sy = 0;
    for (const p of pts) { sx += p[0]; sy += p[1]; }
    return [sx / n, sy / n];
  }
  const f = 1 / (3 * area);
  return [cx * f, cy * f];
}

export function pointInPolygon(pt, ring) {
  const x = pt[0], y = pt[1];
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function computeContoursBounds(contours) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of contours) {
    const pts = c.pts || c;
    for (const pt of pts) {
      const p = pt.p || pt;
      if (p[0] < minX) minX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] > maxY) maxY = p[1];
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, cx: 0, cy: 0 };
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY, cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5 };
}

// Flatten a cubic bezier curve into polyline points (excluding p0 if requested)
export function flattenCubic(p0, p1, p2, p3, segments = 10, out = []) {
  // Adaptive segment count based on control polygon curvature
  const d =
    Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) +
    Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) +
    Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
  const chord = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
  const n = d - chord < 0.08 ? 1 : Math.max(2, Math.min(24, Math.ceil(segments * Math.sqrt(Math.max(0.25, (d - chord) * 0.12 + 0.5)))));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const mt = 1 - t;
    out.push([
      mt * mt * mt * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t * t * t * p3[0],
      mt * mt * mt * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

// Convert a Bezier Contour `{ closed, points: [{p, in, out}] }` into a clean polyline `{ closed, pts: [[x,y], ...] }`
export function flattenContour(contour, segments = 8) {
  if (!contour) return { closed: true, pts: [] };
  if (Array.isArray(contour.pts)) {
    return { closed: contour.closed !== false, pts: contour.pts.map((p) => [p[0], p[1]]) };
  }
  const src = contour.points || [];
  if (src.length === 0) return { closed: contour.closed !== false, pts: [] };
  const closed = contour.closed !== false;
  const pts = [[src[0].p[0], src[0].p[1]]];
  const segCount = closed ? src.length : src.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = src[i];
    const b = src[(i + 1) % src.length];
    const p0 = a.p;
    const p3 = b.p;
    const outH = a.out || [0, 0];
    const inH = b.in || [0, 0];
    if (Math.hypot(outH[0], outH[1]) < 1e-4 && Math.hypot(inH[0], inH[1]) < 1e-4) {
      if (!(closed && i === segCount - 1)) pts.push([p3[0], p3[1]]);
    } else {
      const p1 = [p0[0] + outH[0], p0[1] + outH[1]];
      const p2 = [p3[0] + inH[0], p3[1] + inH[1]];
      const sub = flattenCubic(p0, p1, p2, p3, segments);
      if (closed && i === segCount - 1) sub.pop();
      for (const sp of sub) pts.push(sp);
    }
  }
  // Remove consecutive duplicates
  const cleaned = [];
  for (const p of pts) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-4) cleaned.push(p);
  }
  if (closed && cleaned.length > 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-4) cleaned.pop();
  }
  return { closed, pts: cleaned };
}

export function flattenContours(contours, segments = 8) {
  if (!Array.isArray(contours)) return [];
  return contours.map((c) => flattenContour(c, segments)).filter((c) => c.pts.length >= (c.closed ? 3 : 2));
}

// Convert polyline back to Bezier contour for editing/morphing
export function polylineToContour(poly) {
  return {
    closed: poly.closed !== false,
    points: poly.pts.map((p) => ({ p: [p[0], p[1]], in: [0, 0], out: [0, 0] })),
  };
}

// Compute arc-length array and total length of a polyline
export function polylineLength(pts, closed = false) {
  let len = 0;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    len += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return len;
}

// Trim a single polyline by exact arc-length fraction [startFrac, endFrac] (in [0..1] after offset)
export function trimPolyline(poly, startPct, endPct, offsetDeg = 0) {
  const pts = poly.pts;
  const closed = poly.closed !== false;
  if (pts.length < 2) return [];

  let s = clamp(Math.min(startPct, endPct) / 100, 0, 1);
  let e = clamp(Math.max(startPct, endPct) / 100, 0, 1);
  const off = ((offsetDeg / 360) % 1 + 1) % 1;

  if (e - s <= 1e-5) return [];
  if (e - s >= 0.9999 && off < 1e-5) return [{ closed, pts: pts.slice() }];

  // Build cumulative lengths
  const segCount = closed ? pts.length : pts.length - 1;
  const cum = [0];
  let total = 0;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cum.push(total);
  }
  if (total < 1e-6) return [];

  const sampleAt = (dist) => {
    const d = closed ? ((dist % total) + total) % total : clamp(dist, 0, total);
    for (let i = 0; i < segCount; i++) {
      if (d <= cum[i + 1] + 1e-6) {
        const span = cum[i + 1] - cum[i] || 1;
        const t = clamp((d - cum[i]) / span, 0, 1);
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }
    }
    const last = closed ? pts[0] : pts[pts.length - 1];
    return [last[0], last[1]];
  };

  const extractRange = (f0, f1) => {
    const d0 = f0 * total;
    const d1 = f1 * total;
    if (d1 - d0 <= 1e-4) return null;
    const out = [sampleAt(d0)];
    // Collect interior vertices between d0 and d1
    const baseWrap = Math.floor(d0 / total) * total;
    for (let w = 0; w <= 1; w++) {
      const shift = baseWrap + w * total;
      for (let i = 1; i < cum.length - 1; i++) {
        const cd = shift + cum[i];
        if (cd > d0 + 1e-4 && cd < d1 - 1e-4) {
          out.push(pts[i % pts.length].slice());
        }
      }
      const endVertex = shift + total;
      if (closed && endVertex > d0 + 1e-4 && endVertex < d1 - 1e-4) {
        out.push(pts[0].slice());
      }
    }
    out.push(sampleAt(d1));
    return { closed: false, pts: out };
  };

  if (closed) {
    const res = extractRange(s + off, e + off);
    return res ? [res] : [];
  } else {
    const fs = clamp(s + off, 0, 1);
    const fe = clamp(e + off, 0, 1);
    const res = extractRange(fs, fe);
    return res ? [res] : [];
  }
}

// Trim a whole group of contours sequentially (AE "Simultaneously" or "Individually" along combined arc-length!)
export function trimContours(polylines, startPct, endPct, offsetDeg = 0, mode = 'sequential') {
  if (mode === 'simultaneous') {
    const out = [];
    for (const poly of polylines) {
      out.push(...trimPolyline(poly, startPct, endPct, offsetDeg));
    }
    return out;
  }
  // Sequential across all contours by exact total arc length
  const lens = polylines.map((p) => polylineLength(p.pts, p.closed));
  const total = lens.reduce((a, b) => a + b, 0);
  if (total < 1e-6) return [];

  const off = ((offsetDeg / 360) % 1 + 1) % 1;
  const s = clamp(Math.min(startPct, endPct) / 100, 0, 1);
  const e = clamp(Math.max(startPct, endPct) / 100, 0, 1);
  if (e - s <= 1e-5) return [];
  const rawStart = (s + off) * total;
  const rawEnd = (e + off) * total;
  // Support wrapping around total sequence arc-length when offsetDeg !== 0!
  const windows = [];
  for (const shift of [-total, 0, total]) {
    const ws = Math.max(0, rawStart + shift);
    const we = Math.min(total, rawEnd + shift);
    if (we > ws + 1e-4) windows.push([ws, we]);
  }

  const out = [];
  let cursor = 0;
  for (let i = 0; i < polylines.length; i++) {
    const L = lens[i];
    if (L > 1e-5) {
      for (const [globalStart, globalEnd] of windows) {
        const segStart = Math.max(globalStart, cursor);
        const segEnd = Math.min(globalEnd, cursor + L);
        if (segEnd > segStart + 1e-4) {
          const localS = ((segStart - cursor) / L) * 100;
          const localE = ((segEnd - cursor) / L) * 100;
          if (localS <= 0.01 && localE >= 99.99) {
            out.push({ closed: polylines[i].closed, pts: polylines[i].pts.slice() });
          } else {
            out.push(...trimPolyline(polylines[i], localS, localE, 0));
          }
        }
      }
    }
    cursor += L;
  }
  return out;
}

// Repeater: duplicate contours N times with cumulative transform (offset, rotate, scale)
export function repeatContours(polylines, copies = 3, offsetX = 90, offsetY = 0, rotDeg = 0, scalePct = 100) {
  const n = Math.max(0, Math.round(copies));
  if (n === 0) return [];
  const out = [];
  const scStep = scalePct / 100;
  const radStep = (rotDeg * Math.PI) / 180;
  for (let i = 0; i < n; i++) {
    const tx = offsetX * i;
    const ty = offsetY * i;
    const ang = radStep * i;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const sc = Math.pow(scStep, i);
    for (const poly of polylines) {
      out.push({
        closed: poly.closed,
        pts: poly.pts.map(([x, y]) => {
          const sx = x * sc;
          const sy = y * sc;
          return [sx * c - sy * s + tx, sx * s + sy * c + ty];
        }),
      });
    }
  }
  return out;
}

// Transform polylines by 2D TRS
export function transformPolylines(polylines, tx = 0, ty = 0, rotDeg = 0, sx = 1, sy = 1) {
  const rad = (rotDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return polylines.map((poly) => ({
    closed: poly.closed,
    pts: poly.pts.map(([x, y]) => {
      const px = x * sx;
      const py = y * sy;
      return [px * c - py * s + tx, px * s + py * c + ty];
    }),
  }));
}

// Organize flat closed polylines into Polygon-with-Holes hierarchy `{ outer, holes: [] }` using nesting parity
export function organizePolygonsWithHoles(polylines) {
  const closed = polylines.filter((p) => p.closed !== false && p.pts.length >= 3);
  const meta = closed.map((poly, idx) => {
    const area = signedArea(poly.pts);
    return { idx, pts: poly.pts, absArea: Math.abs(area), area, parent: -1, depth: 0 };
  });
  // Sort largest area first
  meta.sort((a, b) => b.absArea - a.absArea);

  for (let i = 0; i < meta.length; i++) {
    const testPt = meta[i].pts[0];
    let deepestParent = -1;
    for (let j = i - 1; j >= 0; j--) {
      if (pointInPolygon(testPt, meta[j].pts)) {
        deepestParent = j;
        break;
      }
    }
    if (deepestParent !== -1) {
      meta[i].parent = deepestParent;
      meta[i].depth = meta[deepestParent].depth + 1;
    }
  }

  const shapes = [];
  const mapIdxToShape = new Map();
  for (let i = 0; i < meta.length; i++) {
    const m = meta[i];
    if (m.depth % 2 === 0) {
      // Outer shell -> CCW
      const outer = m.area < 0 ? m.pts.slice().reverse() : m.pts.slice();
      const shape = { outer, holes: [] };
      shapes.push(shape);
      mapIdxToShape.set(i, shape);
    } else {
      // Hole -> CW belonging to its direct parent outer shell
      const hole = m.area > 0 ? m.pts.slice().reverse() : m.pts.slice();
      const parentShape = mapIdxToShape.get(m.parent);
      if (parentShape) parentShape.holes.push(hole);
    }
  }
  return shapes;
}

// Resample a closed or open polyline to exact N evenly spaced vertices
export function resamplePolyline(pts, count, closed = true) {
  if (pts.length === 0) return [];
  if (pts.length === 1) return Array.from({ length: count }, () => pts[0].slice());
  const segCount = closed ? pts.length : pts.length - 1;
  const cum = [0];
  let total = 0;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cum.push(total);
  }
  if (total < 1e-6) return Array.from({ length: count }, () => pts[0].slice());
  const out = [];
  const denom = closed ? count : Math.max(1, count - 1);
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / denom) * total;
    while (seg < segCount - 1 && cum[seg + 1] < target) seg++;
    const span = cum[seg + 1] - cum[seg] || 1;
    const t = clamp((target - cum[seg]) / span, 0, 1);
    const a = pts[seg];
    const b = pts[(seg + 1) % pts.length];
    out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
  }
  return out;
}

// Align start index of closed ring B to minimize squared vertex distance to ring A
function alignRingStart(ringA, ringB) {
  const n = ringA.length;
  let bestShift = 0;
  let bestErr = Infinity;
  const step = n > 96 ? 2 : 1;
  for (let shift = 0; shift < n; shift += step) {
    let err = 0;
    for (let i = 0; i < n; i += step) {
      const a = ringA[i];
      const b = ringB[(i + shift) % n];
      const dx = a[0] - b[0];
      const dy = a[1] - b[1];
      err += dx * dx + dy * dy;
    }
    if (err < bestErr) {
      bestErr = err;
      bestShift = shift;
    }
  }
  const rotated = new Array(n);
  for (let i = 0; i < n; i++) rotated[i] = ringB[(i + bestShift) % n];
  return rotated;
}

function morphSingleRing(ringA, ringB, t, samples = 72) {
  const n = Math.max(samples, ringA.length, ringB.length);
  const aCCW = signedArea(ringA) < 0 ? ringA.slice().reverse() : ringA;
  const bCCW = signedArea(ringB) < 0 ? ringB.slice().reverse() : ringB;
  const ra = resamplePolyline(aCCW, Math.min(160, n), true);
  const rb = alignRingStart(ra, resamplePolyline(bCCW, ra.length, true));
  const out = ra.map((p, i) => [lerp(p[0], rb[i][0], t), lerp(p[1], rb[i][1], t)]);
  return out;
}

// Collapse a ring to its centroid (when morphing a shape with holes <-> shape without holes)
function collapsedRing(ring) {
  const c = polygonCentroid(ring);
  return ring.map(() => [c[0], c[1]]);
}

// Path morphing between two sets of polylines preserving OUTER <-> OUTER and HOLE <-> HOLE correspondence!
export function morphContourSets(polylinesA, polylinesB, tRaw) {
  const t = clamp(tRaw, 0, 1);
  if (t <= 1e-4) return polylinesA.map((p) => ({ closed: p.closed, pts: p.pts.map((pt) => [pt[0], pt[1]]) }));
  if (t >= 0.9999) return polylinesB.map((p) => ({ closed: p.closed, pts: p.pts.map((pt) => [pt[0], pt[1]]) }));

  const shapesA = organizePolygonsWithHoles(polylinesA);
  const shapesB = organizePolygonsWithHoles(polylinesB);
  const maxShapes = Math.max(shapesA.length, shapesB.length);
  const out = [];

  for (let s = 0; s < maxShapes; s++) {
    const sA = shapesA[s];
    const sB = shapesB[s];
    if (sA && sB) {
      const outer = morphSingleRing(sA.outer, sB.outer, t);
      out.push({ closed: true, pts: outer });
      // Match holes by nearest centroid!
      const hA = sA.holes.slice();
      const hB = sB.holes.slice();
      const usedB = new Set();
      for (let i = 0; i < hA.length; i++) {
        const ca = polygonCentroid(hA[i]);
        let bestIdx = -1;
        let bestDist = Infinity;
        for (let j = 0; j < hB.length; j++) {
          if (usedB.has(j)) continue;
          const cb = polygonCentroid(hB[j]);
          const d = Math.hypot(ca[0] - cb[0], ca[1] - cb[1]);
          if (d < bestDist) { bestDist = d; bestIdx = j; }
        }
        if (bestIdx >= 0) {
          usedB.add(bestIdx);
          const morphed = morphSingleRing(hA[i], hB[bestIdx], t, 48).reverse();
          out.push({ closed: true, pts: morphed });
        } else {
          // Hole fades shut toward its own centroid
          const morphed = morphSingleRing(hA[i], collapsedRing(hA[i]), t, 48).reverse();
          out.push({ closed: true, pts: morphed });
        }
      }
      for (let j = 0; j < hB.length; j++) {
        if (!usedB.has(j)) {
          // New hole opens up smoothly from its own centroid
          const morphed = morphSingleRing(collapsedRing(hB[j]), hB[j], t, 48).reverse();
          out.push({ closed: true, pts: morphed });
        }
      }
    } else if (sA) {
      out.push({ closed: true, pts: morphSingleRing(sA.outer, collapsedRing(sA.outer), t) });
      for (const h of sA.holes) {
        out.push({ closed: true, pts: morphSingleRing(h, collapsedRing(h), t, 48).reverse() });
      }
    } else if (sB) {
      out.push({ closed: true, pts: morphSingleRing(collapsedRing(sB.outer), sB.outer, t) });
      for (const h of sB.holes) {
        out.push({ closed: true, pts: morphSingleRing(collapsedRing(h), h, t, 48).reverse() });
      }
    }
  }
  return out;
}

// Sample a point & tangent along a set of polylines by normalized parameter u in [0, 1]
export function samplePointOnPolylines(polylines, u, rngVal = 0) {
  if (!polylines || polylines.length === 0) return { point: [0, 0], tangent: [1, 0], normal: [0, 1] };
  const lens = polylines.map((p) => polylineLength(p.pts, p.closed));
  const total = lens.reduce((a, b) => a + b, 0);
  if (total < 1e-6) return { point: [0, 0], tangent: [1, 0], normal: [0, 1] };
  let target = (((u + rngVal) % 1) + 1) % 1 * total;
  for (let i = 0; i < polylines.length; i++) {
    if (target <= lens[i] + 1e-5 || i === polylines.length - 1) {
      const poly = polylines[i];
      const pts = poly.pts;
      const segCount = poly.closed ? pts.length : pts.length - 1;
      for (let j = 0; j < segCount; j++) {
        const a = pts[j];
        const b = pts[(j + 1) % pts.length];
        const sl = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (target <= sl + 1e-5 || j === segCount - 1) {
          const frac = sl > 1e-6 ? clamp(target / sl, 0, 1) : 0;
          const dx = sl > 1e-6 ? (b[0] - a[0]) / sl : 1;
          const dy = sl > 1e-6 ? (b[1] - a[1]) / sl : 0;
          return {
            point: [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac],
            tangent: [dx, dy],
            normal: [dy, -dx],
          };
        }
        target -= sl;
      }
    }
    target -= lens[i];
  }
  return { point: [0, 0], tangent: [1, 0], normal: [0, 1] };
}
