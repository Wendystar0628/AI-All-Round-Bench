// Robust 2D Polygon Boolean operations (Union, Difference, Intersect, XOR)
// powered by local vendor/polygon-clipping.js — handles arbitrary concave shapes & holes!

import polygonClipping from '../../vendor/polygon-clipping.js';
import { organizePolygonsWithHoles, signedArea, pointInPolygon } from './path2d.js';

function closeRing(pts) {
  if (!pts || pts.length < 3) return null;
  const r = pts.map(([x, y]) => [x, y]);
  const f = r[0];
  const l = r[r.length - 1];
  if (Math.hypot(f[0] - l[0], f[1] - l[1]) > 1e-6) {
    r.push([f[0], f[1]]);
  }
  return r.length >= 4 ? r : null;
}

// Convert `{ outer, holes }[]` to GeoJSON MultiPolygon for polygon-clipping
export function shapesToMultiPolygon(shapes) {
  const mp = [];
  for (const s of shapes) {
    const outer = closeRing(s.outer);
    if (!outer) continue;
    const rings = [outer];
    for (const h of s.holes || []) {
      const hr = closeRing(h);
      if (hr) rings.push(hr);
    }
    mp.push(rings);
  }
  return mp;
}

// Convert polylines list to MultiPolygon (preserving holes automatically!)
export function polylinesToMultiPolygon(polylines) {
  return shapesToMultiPolygon(organizePolygonsWithHoles(polylines));
}

// Convert polygon-clipping MultiPolygon result back to flat polylines list `{ closed, pts }`
export function multiPolygonToPolylines(mp) {
  const out = [];
  if (!Array.isArray(mp)) return out;
  for (const poly of mp) {
    for (let rIdx = 0; rIdx < poly.length; rIdx++) {
      const ring = poly[rIdx];
      if (!ring || ring.length < 4) continue;
      // Drop closing duplicate vertex
      const pts = ring.slice(0, ring.length - 1).map(([x, y]) => [x, y]);
      if (pts.length < 3) continue;
      // Ensure outer is CCW (area > 0) and holes are CW (area < 0)
      const area = signedArea(pts);
      if (rIdx === 0 && area < 0) pts.reverse();
      else if (rIdx > 0 && area > 0) pts.reverse();
      out.push({ closed: true, pts });
    }
  }
  return out;
}

export function multiPolygonToShapes(mp) {
  const shapes = [];
  if (!Array.isArray(mp)) return shapes;
  for (const poly of mp) {
    if (!poly || poly.length === 0) continue;
    const outerRaw = poly[0];
    if (!outerRaw || outerRaw.length < 4) continue;
    const outer = outerRaw.slice(0, outerRaw.length - 1).map(([x, y]) => [x, y]);
    if (signedArea(outer) < 0) outer.reverse();
    const holes = [];
    for (let i = 1; i < poly.length; i++) {
      const hRaw = poly[i];
      if (!hRaw || hRaw.length < 4) continue;
      const h = hRaw.slice(0, hRaw.length - 1).map(([x, y]) => [x, y]);
      if (signedArea(h) > 0) h.reverse();
      holes.push(h);
    }
    shapes.push({ outer, holes });
  }
  return shapes;
}

export function booleanPolylines(polylinesA, polylinesB, mode = 'union') {
  const mpA = polylinesToMultiPolygon(polylinesA);
  const mpB = polylinesToMultiPolygon(polylinesB);
  if (mode === 'union') {
    if (!mpA.length) return polylinesB;
    if (!mpB.length) return polylinesA;
    return multiPolygonToPolylines(polygonClipping.union(mpA, mpB));
  }
  if (mode === 'difference') {
    if (!mpA.length) return [];
    if (!mpB.length) return polylinesA;
    return multiPolygonToPolylines(polygonClipping.difference(mpA, mpB));
  }
  if (mode === 'intersect') {
    if (!mpA.length || !mpB.length) return [];
    return multiPolygonToPolylines(polygonClipping.intersection(mpA, mpB));
  }
  if (mode === 'xor') {
    if (!mpA.length) return polylinesB;
    if (!mpB.length) return polylinesA;
    return multiPolygonToPolylines(polygonClipping.xor(mpA, mpB));
  }
  return polylinesA;
}

// Clean & fuse overlapping glyph stroke contours (critical for CJK TrueType fonts!)
// Uses true winding-aware nesting depth so BOTH overlapping strokes (鼎/锻/锋)
// AND nested islands inside holes (国/回/圆/图/因) are preserved accurately!
export function cleanGlyphPolylines(polylines) {
  const closed = polylines.filter((p) => p.pts && p.pts.length >= 3);
  if (closed.length === 0) return [];
  try {
    const items = closed
      .map((p) => {
        const area = signedArea(p.pts);
        return {
          pts: p.pts,
          area,
          absArea: Math.abs(area),
          sign: area >= 0 ? 1 : -1,
          depth: 0,
        };
      })
      .filter((m) => m.absArea >= 0.05)
      .sort((a, b) => b.absArea - a.absArea);

    if (items.length === 0) return [];

    // For each contour (largest -> smallest), find smallest strictly containing contour.
    // Same winding sign keeps parent depth (overlapping CJK outer strokes);
    // opposite winding sign increments depth (hole inside solid, or island inside hole!).
    for (let i = 0; i < items.length; i++) {
      const child = items[i];
      const probe = child.pts[0];
      let parent = null;
      for (let j = i - 1; j >= 0; j--) {
        const cand = items[j];
        if (cand.absArea <= child.absArea * 1.001) continue;
        if (pointInPolygon(probe, cand.pts)) {
          parent = cand;
          break; // items are sorted descending, so first hit is smallest container
        }
      }
      if (parent) {
        child.depth = child.sign === parent.sign ? parent.depth : parent.depth + 1;
      }
    }

    // Group contours by depth level and combine even levels (+) / odd levels (-)
    const levels = new Map();
    let maxDepth = 0;
    for (const it of items) {
      const ring = closeRing(it.pts);
      if (!ring) continue;
      if (!levels.has(it.depth)) levels.set(it.depth, []);
      levels.get(it.depth).push([[ring]]);
      if (it.depth > maxDepth) maxDepth = it.depth;
    }

    const d0 = levels.get(0);
    if (!d0 || d0.length === 0) {
      return multiPolygonToPolylines(shapesToMultiPolygon(organizePolygonsWithHoles(closed)));
    }
    let result = d0.length === 1 ? d0[0] : polygonClipping.union(...d0);
    for (let d = 1; d <= maxDepth; d++) {
      const grp = levels.get(d);
      if (!grp || grp.length === 0) continue;
      const lvlUnion = grp.length === 1 ? grp[0] : polygonClipping.union(...grp);
      result = d % 2 === 1
        ? polygonClipping.difference(result, lvlUnion)
        : polygonClipping.union(result, lvlUnion);
    }

    return multiPolygonToPolylines(result);
  } catch (err) {
    // Fallback to raw hole organization if numerical degeneracy occurs
    console.warn('cleanGlyphPolylines fallback:', err?.message || err);
    return closed;
  }
}

// Compute union of multiple shape arrays (for Multi-contour shapes)
export function unionAllPolylines(listOfPolylineSets) {
  const mps = listOfPolylineSets.map(polylinesToMultiPolygon).filter((m) => m.length > 0);
  if (mps.length === 0) return [];
  if (mps.length === 1) return multiPolygonToPolylines(mps[0]);
  return multiPolygonToPolylines(polygonClipping.union(...mps));
}
