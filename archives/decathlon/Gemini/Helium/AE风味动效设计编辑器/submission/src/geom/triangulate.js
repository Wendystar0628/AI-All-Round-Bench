// Triangulation with holes and concave polygons via vendor/earcut.js
// plus optional interior Steiner subdivision for smooth bending, twisting, denting, and pin deformation!

import earcut from '../../vendor/earcut.js';
import { pointInPolygon, signedArea } from './path2d.js';

export function triangulateShape(outer, holes = [], subdivideStep = 0) {
  if (!outer || outer.length < 3) return { verts: [], indices: [] };

  // Ensure outer is CCW and holes are CW
  const oRing = signedArea(outer) < 0 ? outer.slice().reverse() : outer.slice();
  const hRings = holes
    .filter((h) => h && h.length >= 3)
    .map((h) => (signedArea(h) > 0 ? h.slice().reverse() : h.slice()));

  const flat = [];
  const holeIndices = [];
  for (const p of oRing) {
    flat.push(p[0], p[1]);
  }
  for (const h of hRings) {
    holeIndices.push(flat.length / 2);
    for (const p of h) flat.push(p[0], p[1]);
  }

  let indices = earcut(flat, holeIndices.length ? holeIndices : undefined, 2);
  let verts = [];
  for (let i = 0; i < flat.length; i += 2) verts.push([flat[i], flat[i + 1]]);

  // If subdivision is requested (for smooth 3D bending, twisting, dents, pins, field displacement!),
  // perform midpoint triangle refinement up to edge length <= subdivideStep!
  if (subdivideStep > 0) {
    const refined = refineTriangles(verts, indices, subdivideStep, 2);
    verts = refined.verts;
    indices = refined.indices;
  }

  return { verts, indices };
}

// Fast triangle midpoint edge-length subdivision (preserves exact outer/hole boundary!)
export function refineTriangles(vertsIn, indicesIn, maxEdge = 36, maxPasses = 2) {
  let verts = vertsIn.map((v) => [v[0], v[1]]);
  let indices = indicesIn.slice();

  for (let pass = 0; pass < maxPasses; pass++) {
    const edgeMid = new Map();
    const getMid = (a, b) => {
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (edgeMid.has(k)) return edgeMid.get(k);
      const va = verts[a], vb = verts[b];
      const idx = verts.length;
      verts.push([(va[0] + vb[0]) * 0.5, (va[1] + vb[1]) * 0.5]);
      edgeMid.set(k, idx);
      return idx;
    };

    const next = [];
    let splitAny = false;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const va = verts[a], vb = verts[b], vc = verts[c];
      const dab = Math.hypot(vb[0] - va[0], vb[1] - va[1]);
      const dbc = Math.hypot(vc[0] - vb[0], vc[1] - vb[1]);
      const dca = Math.hypot(va[0] - vc[0], va[1] - vc[1]);
      const needAB = dab > maxEdge;
      const needBC = dbc > maxEdge;
      const needCA = dca > maxEdge;

      if (!needAB && !needBC && !needCA) {
        next.push(a, b, c);
        continue;
      }
      splitAny = true;
      const count = (needAB ? 1 : 0) + (needBC ? 1 : 0) + (needCA ? 1 : 0);
      if (count === 3) {
        const ab = getMid(a, b), bc = getMid(b, c), ca = getMid(c, a);
        next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      } else if (count === 2) {
        // Rotate so the unsplit edge is (b, c)
        let r0 = a, r1 = b, r2 = c;
        if (!needAB) { r0 = c; r1 = a; r2 = b; }
        else if (!needCA) { r0 = b; r1 = c; r2 = a; }
        const m01 = getMid(r0, r1);
        const m20 = getMid(r2, r0);
        next.push(r0, m01, m20, m01, r1, r2, m01, r2, m20);
      } else {
        // Split longest flagged edge
        if (needAB) {
          const m = getMid(a, b);
          next.push(a, m, c, m, b, c);
        } else if (needBC) {
          const m = getMid(b, c);
          next.push(a, b, m, a, m, c);
        } else {
          const m = getMid(c, a);
          next.push(a, b, m, m, b, c);
        }
      }
    }
    indices = next;
    if (!splitAny || verts.length > 18000) break;
  }

  return { verts, indices };
}

// Re-export pointInPolygon for convenience
export { pointInPolygon };
