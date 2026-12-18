// True 3D Solid Extrusion from arbitrary multi-contour shapes with holes & concave corners
// Includes chamfer/rounded bevels, subdivided caps for smooth bending/twisting/denting/pins,
// analytical UVs, vertex normals, and rich procedural preset meshes!

import { organizePolygonsWithHoles, signedArea } from './path2d.js';
import { triangulateShape } from './triangulate.js';
import { v3 } from '../core/math.js';

// Compute safe miter-clamped inward/outward offset ring for a closed 2D ring (CCW outer -> normal points OUT if offset > 0)
export function offsetRing(pts, offsetDist, miterLimit = 2.2) {
  const n = pts.length;
  if (n < 3 || Math.abs(offsetDist) < 1e-4) return pts.map((p) => [p[0], p[1]]);
  // Determine orientation so outward normal for CCW is (dy, -dx)
  const isCCW = signedArea(pts) > 0;
  const sign = isCCW ? 1 : -1;

  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    let d1x = curr[0] - prev[0], d1y = curr[1] - prev[1];
    let l1 = Math.hypot(d1x, d1y);
    if (l1 < 1e-6) { d1x = 1; d1y = 0; l1 = 1; }
    d1x /= l1; d1y /= l1;

    let d2x = next[0] - curr[0], d2y = next[1] - curr[1];
    let l2 = Math.hypot(d2x, d2y);
    if (l2 < 1e-6) { d2x = d1x; d2y = d1y; l2 = 1; }
    d2x /= l2; d2y /= l2;

    // Outward normals (for outer CCW, right-hand normal of edge is (dy, -dx); for CW hole, flip)
    const n1x = d1y * sign, n1y = -d1x * sign;
    const n2x = d2y * sign, n2y = -d2x * sign;

    let bx = n1x + n2x;
    let by = n1y + n2y;
    let bl = Math.hypot(bx, by);
    if (bl < 1e-4) {
      out[i] = [curr[0] + n1x * offsetDist, curr[1] + n1y * offsetDist];
      continue;
    }
    bx /= bl; by /= bl;
    const cosHalf = bx * n1x + by * n1y;
    const miter = cosHalf > 0.25 ? Math.min(miterLimit, 1 / cosHalf) : miterLimit;
    // Also clamp by local edge length so tight concave glyph corners never self-invert!
    const maxLocal = Math.min(l1, l2) * 0.65;
    let shift = offsetDist * miter;
    if (Math.abs(shift) > maxLocal && maxLocal > 0.5) {
      shift = Math.sign(shift) * Math.min(Math.abs(shift), Math.max(Math.abs(offsetDist) * 0.45, maxLocal));
    }
    out[i] = [curr[0] + bx * shift, curr[1] + by * shift];
  }
  return out;
}

// Simplify extremely tiny consecutive segments before extrusion to prevent degenerate side-wall normals
function cleanRing(pts, minLen = 0.25) {
  const out = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) >= minLen) {
      out.push([p[0], p[1]]);
    }
  }
  if (out.length > 2) {
    const f = out[0], l = out[out.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < minLen) out.pop();
  }
  return out;
}

export function createEmptyMesh() {
  return {
    positions: new Float32Array(0),
    normals: new Float32Array(0),
    uvs: new Float32Array(0),
    indices: new Uint32Array(0),
    bounds: { min: [0, 0, 0], max: [0, 0, 0], center: [0, 0, 0], size: [0, 0, 0] },
    vertexCount: 0,
    triangleCount: 0,
  };
}

export function computeMeshBoundsAndNormals(mesh, recomputeNormals = false) {
  const pos = mesh.positions;
  const idx = mesh.indices;
  const vCount = pos.length / 3;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  if (!Number.isFinite(minX)) { minX = minY = minZ = maxX = maxY = maxZ = 0; }
  mesh.bounds = {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    center: [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5],
    size: [maxX - minX, maxY - minY, maxZ - minZ],
  };
  mesh.vertexCount = vCount;
  mesh.triangleCount = idx.length / 3;

  if (recomputeNormals) {
    const norms = mesh.normals.length === pos.length ? mesh.normals : new Float32Array(pos.length);
    norms.fill(0);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
      const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      norms[a] += nx; norms[a + 1] += ny; norms[a + 2] += nz;
      norms[b] += nx; norms[b + 1] += ny; norms[b + 2] += nz;
      norms[c] += nx; norms[c + 1] += ny; norms[c + 2] += nz;
    }
    for (let i = 0; i < norms.length; i += 3) {
      const l = Math.hypot(norms[i], norms[i + 1], norms[i + 2]);
      if (l > 1e-7) {
        norms[i] /= l; norms[i + 1] /= l; norms[i + 2] /= l;
      } else {
        norms[i] = 0; norms[i + 1] = 0; norms[i + 2] = 1;
      }
    }
    mesh.normals = norms;
  }
  return mesh;
}

// Extrude a multi-contour polyline array (with concave regions and holes) into a closed 3D solid mesh!
export function extrudePolylines(polylines, opts = {}) {
  const depth = Math.max(0.5, opts.depth ?? 100);
  const bevelSize = Math.max(0, opts.bevelSize ?? 6);
  const bevelThickness = Math.max(0, opts.bevelThickness ?? 8);
  const bevelSegs = bevelSize > 0.1 && bevelThickness > 0.1 ? Math.max(1, Math.min(6, Math.round(opts.bevelSegments ?? 2))) : 0;
  const subdivideStep = opts.subdivide ?? 0; // e.g., 32 for smooth bending/denting/twisting
  const centerZ = opts.centerZ !== false;

  const shapes = organizePolygonsWithHoles(polylines);
  if (shapes.length === 0) return createEmptyMesh();

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const zFrontBase = centerZ ? depth * 0.5 : depth;
  const zBackBase = centerZ ? -depth * 0.5 : 0;
  const zFrontCap = zFrontBase + (bevelSegs > 0 ? bevelThickness : 0);
  const zBackCap = zBackBase - (bevelSegs > 0 ? bevelThickness : 0);

  // Compute global XY bounds for clean UV mapping
  let gMinX = Infinity, gMinY = Infinity, gMaxX = -Infinity, gMaxY = -Infinity;
  for (const s of shapes) {
    for (const p of s.outer) {
      if (p[0] < gMinX) gMinX = p[0]; if (p[0] > gMaxX) gMaxX = p[0];
      if (p[1] < gMinY) gMinY = p[1]; if (p[1] > gMaxY) gMaxY = p[1];
    }
  }
  const gW = Math.max(1, gMaxX - gMinX);
  const gH = Math.max(1, gMaxY - gMinY);
  const uvX = (x) => (x - gMinX) / gW;
  const uvY = (y) => (y - gMinY) / gH;

  const addVert = (x, y, z, nx, ny, nz, u, v) => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    normals.push(nx, ny, nz);
    uvs.push(u, v);
    return idx;
  };

  // Emit a ring-to-ring quad strip along a closed contour (with sharp or smooth bevel normals)
  const addStrip = (ringA, zA, ringB, zB, isHole, smooth = false, vA = 0, vB = 1) => {
    const n = ringA.length;
    if (n < 3) return;
    // Outward normal flips for holes and ring order ensures CCW front-facing triangles!
    let cumU = 0;
    const lengths = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p0 = ringA[i], p1 = ringA[(i + 1) % n];
      lengths[i] = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    }
    const perim = lengths.reduce((a, b) => a + b, 0) || 1;
    const invP = 1 / perim;

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a0 = ringA[i], a1 = ringA[j];
      const b0 = ringB[i], b1 = ringB[j];

      // Quad edge vectors for outward normal (from A->B along -Z, a0->a1 CCW outer / CW hole)
      const tx = a1[0] - a0[0], ty = a1[1] - a0[1], tz = 0;
      const sx = b0[0] - a0[0], sy = b0[1] - a0[1], sz = zB - zA;
      // Outward right-hand normal for CCW winding (v0, v2, v1) = s x t
      let nx = sy * tz - sz * ty;
      let ny = sz * tx - sx * tz;
      let nz = sx * ty - sy * tx;
      const nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-6) continue;
      nx /= nl; ny /= nl; nz /= nl;

      const u0 = cumU * invP;
      cumU += lengths[i];
      const u1 = cumU * invP;

      const v0 = addVert(a0[0], a0[1], zA, nx, ny, nz, u0, vA);
      const v1 = addVert(a1[0], a1[1], zA, nx, ny, nz, u1, vA);
      const v2 = addVert(b1[0], b1[1], zB, nx, ny, nz, u1, vB);
      const v3 = addVert(b0[0], b0[1], zB, nx, ny, nz, u0, vB);

      // Outward CCW winding matching cap rims (watertight orientable 2-manifold!)
      indices.push(v0, v2, v1, v0, v3, v2);
    }
  };

  // Compute safe bevel cap factor so narrow glyph strokes never self-intersect when inset
  const safeOffset = Math.min(bevelSize, Math.min(gW, gH) * 0.045);

  for (const shape of shapes) {
    const outer = cleanRing(shape.outer, 0.3);
    if (outer.length < 3) continue;
    if (signedArea(outer) < 0) outer.reverse();
    const holes = shape.holes
      .map((h) => cleanRing(h, 0.3))
      .filter((h) => h.length >= 3)
      .map((h) => (signedArea(h) > 0 ? h.reverse() : h));

    // 1. Triangulate base shape (caps sit flush at zFrontCap / zBackCap with optional subdivision)
    const { verts: capVerts, indices: capTris } = triangulateShape(outer, holes, subdivideStep);
    if (capTris.length === 0) continue;

    // Front cap (+Z facing)
    const frontOffset = positions.length / 3;
    for (const [x, y] of capVerts) {
      addVert(x, y, zFrontCap, 0, 0, 1, uvX(x), uvY(y));
    }
    for (let i = 0; i < capTris.length; i += 3) {
      indices.push(frontOffset + capTris[i], frontOffset + capTris[i + 1], frontOffset + capTris[i + 2]);
    }

    // Back cap (-Z facing, flipped winding)
    const backOffset = positions.length / 3;
    for (const [x, y] of capVerts) {
      addVert(x, y, zBackCap, 0, 0, -1, uvX(x), uvY(y));
    }
    for (let i = 0; i < capTris.length; i += 3) {
      indices.push(backOffset + capTris[i], backOffset + capTris[i + 2], backOffset + capTris[i + 1]);
    }

    // 2. Build side walls + rounded/chamfered bevel strips (outer + every hole!)
    const allRings = [
      { ring: outer, isHole: false },
      ...holes.map((h) => ({ ring: h, isHole: true })),
    ];

    for (const { ring, isHole } of allRings) {
      if (bevelSegs > 0 && safeOffset > 0.1) {
        // Build profile slices from zFrontCap -> zFrontBase -> (mid side slices if subdivided) -> zBackBase -> zBackCap
        const rings = [];
        const zs = [];
        // Front bevel: curved quarter-circle flaring outward as Z goes from zFrontCap down to zFrontBase
        for (let b = 0; b <= bevelSegs; b++) {
          const theta = (b / bevelSegs) * (Math.PI * 0.5);
          const off = Math.sin(theta) * safeOffset;
          const z = zFrontCap - (1 - Math.cos(theta)) * bevelThickness;
          rings.push(b === 0 ? ring : offsetRing(ring, off));
          zs.push(z);
        }
        // Main extruded side walls (subdivide along Z for smooth twist/bend!)
        const zSlices = subdivideStep > 0 ? Math.max(2, Math.min(8, Math.round(depth / subdivideStep))) : 1;
        const mainRing = rings[rings.length - 1];
        for (let s = 1; s < zSlices; s++) {
          rings.push(mainRing);
          zs.push(zFrontBase + (zBackBase - zFrontBase) * (s / zSlices));
        }
        // Back bevel: flaring inward back to base ring (watertight flush from zBackBase -> zBackCap!)
        for (let b = 0; b <= bevelSegs; b++) {
          const theta = (Math.PI * 0.5) * (1 - b / bevelSegs);
          const off = Math.sin(theta) * safeOffset;
          const z = zBackBase - Math.cos(theta) * bevelThickness;
          rings.push(b === bevelSegs ? ring : offsetRing(ring, off));
          zs.push(z);
        }

        const totalSegs = rings.length - 1;
        for (let r = 0; r < totalSegs; r++) {
          addStrip(rings[r], zs[r], rings[r + 1], zs[r + 1], isHole, true, r / totalSegs, (r + 1) / totalSegs);
        }
      } else {
        // Sharp clean straight extrusion walls (subdivided along Z if needed)
        const zSlices = subdivideStep > 0 ? Math.max(2, Math.min(8, Math.round(depth / subdivideStep))) : 1;
        for (let s = 0; s < zSlices; s++) {
          const z0 = zFrontBase + (zBackBase - zFrontBase) * (s / zSlices);
          const z1 = zFrontBase + (zBackBase - zFrontBase) * ((s + 1) / zSlices);
          addStrip(ring, z0, ring, z1, isHole, false, s / zSlices, (s + 1) / zSlices);
        }
      }
    }
  }

  const mesh = {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    bounds: null,
    vertexCount: 0,
    triangleCount: 0,
  };
  return computeMeshBoundsAndNormals(mesh, false);
}

// Merge multiple meshes into a single indexed mesh (preserving vertex attributes)
export function mergeMeshes(meshes) {
  let totalV = 0, totalI = 0;
  for (const m of meshes) {
    if (!m || !m.positions) continue;
    totalV += m.positions.length / 3;
    totalI += m.indices.length;
  }
  if (totalV === 0) return createEmptyMesh();
  const positions = new Float32Array(totalV * 3);
  const normals = new Float32Array(totalV * 3);
  const uvs = new Float32Array(totalV * 2);
  const indices = new Uint32Array(totalI);
  let vOff = 0, iOff = 0;
  for (const m of meshes) {
    if (!m || !m.positions || m.positions.length === 0) continue;
    positions.set(m.positions, vOff * 3);
    normals.set(m.normals, vOff * 3);
    uvs.set(m.uvs, vOff * 2);
    for (let i = 0; i < m.indices.length; i++) {
      indices[iOff + i] = m.indices[i] + vOff;
    }
    vOff += m.positions.length / 3;
    iOff += m.indices.length;
  }
  return computeMeshBoundsAndNormals({ positions, normals, uvs, indices, bounds: null, vertexCount: 0, triangleCount: 0 }, false);
}

// Transform mesh vertices & normals by a 4x4 matrix
export function transformMesh(mesh, mat4) {
  const pos = new Float32Array(mesh.positions.length);
  const norms = new Float32Array(mesh.normals.length);
  const uvs = new Float32Array(mesh.uvs);
  const indices = new Uint32Array(mesh.indices);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i], y = mesh.positions[i + 1], z = mesh.positions[i + 2];
    pos[i]     = mat4[0] * x + mat4[4] * y + mat4[8] * z + mat4[12];
    pos[i + 1] = mat4[1] * x + mat4[5] * y + mat4[9] * z + mat4[13];
    pos[i + 2] = mat4[2] * x + mat4[6] * y + mat4[10] * z + mat4[14];

    const nx = mesh.normals[i], ny = mesh.normals[i + 1], nz = mesh.normals[i + 2];
    let rnx = mat4[0] * nx + mat4[4] * ny + mat4[8] * nz;
    let rny = mat4[1] * nx + mat4[5] * ny + mat4[9] * nz;
    let rnz = mat4[2] * nx + mat4[6] * ny + mat4[10] * nz;
    const nl = Math.hypot(rnx, rny, rnz) || 1;
    norms[i] = rnx / nl; norms[i + 1] = rny / nl; norms[i + 2] = rnz / nl;
  }
  return computeMeshBoundsAndNormals({ positions: pos, normals: norms, uvs, indices, bounds: null, vertexCount: 0, triangleCount: 0 }, false);
}

// ---- Procedural Preset Meshes ----

export function createBoxMesh(w = 240, h = 240, d = 240, seg = 1) {
  const positions = [], normals = [], uvs = [], indices = [];
  const addFace = (uAxis, vAxis, nAxis, sizeU, sizeV, distN) => {
    const base = positions.length / 3;
    for (let iy = 0; iy <= seg; iy++) {
      const tv = iy / seg;
      const pv = (tv - 0.5) * sizeV;
      for (let ix = 0; ix <= seg; ix++) {
        const tu = ix / seg;
        const pu = (tu - 0.5) * sizeU;
        positions.push(
          uAxis[0] * pu + vAxis[0] * pv + nAxis[0] * distN,
          uAxis[1] * pu + vAxis[1] * pv + nAxis[1] * distN,
          uAxis[2] * pu + vAxis[2] * pv + nAxis[2] * distN
        );
        normals.push(nAxis[0], nAxis[1], nAxis[2]);
        uvs.push(tu, tv);
      }
    }
    for (let iy = 0; iy < seg; iy++) {
      for (let ix = 0; ix < seg; ix++) {
        const a = base + iy * (seg + 1) + ix;
        const b = a + 1;
        const c = a + seg + 1;
        const dIdx = c + 1;
        indices.push(a, b, dIdx, a, dIdx, c);
      }
    }
  };
  addFace([1, 0, 0], [0, 1, 0], [0, 0, 1], w, h, d * 0.5);
  addFace([-1, 0, 0], [0, 1, 0], [0, 0, -1], w, h, d * 0.5);
  addFace([0, 0, -1], [0, 1, 0], [1, 0, 0], d, h, w * 0.5);
  addFace([0, 0, 1], [0, 1, 0], [-1, 0, 0], d, h, w * 0.5);
  addFace([1, 0, 0], [0, 0, -1], [0, 1, 0], w, d, h * 0.5);
  addFace([1, 0, 0], [0, 0, 1], [0, -1, 0], w, d, h * 0.5);
  return computeMeshBoundsAndNormals({
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    bounds: null, vertexCount: 0, triangleCount: 0,
  }, false);
}

export function createPlaneMesh(w = 1600, d = 1200, segX = 16, segZ = 12) {
  const positions = [], normals = [], uvs = [], indices = [];
  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const pz = (vz - 0.5) * d;
    for (let ix = 0; ix <= segX; ix++) {
      const vx = ix / segX;
      const px = (vx - 0.5) * w;
      positions.push(px, 0, pz);
      normals.push(0, 1, 0);
      uvs.push(vx, vz);
    }
  }
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * (segX + 1) + ix;
      const b = a + 1;
      const c = a + segX + 1;
      const dIdx = c + 1;
      indices.push(a, c, dIdx, a, dIdx, b);
    }
  }
  return computeMeshBoundsAndNormals({
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    bounds: null, vertexCount: 0, triangleCount: 0,
  }, false);
}

export function createSphereMesh(radius = 120, segU = 28, segV = 18) {
  const positions = [], normals = [], uvs = [], indices = [];
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const phi = v * Math.PI;
    const sinP = Math.sin(phi), cosP = Math.cos(phi);
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = u * Math.PI * 2;
      const nx = sinP * Math.cos(theta);
      const ny = cosP;
      const nz = sinP * Math.sin(theta);
      positions.push(nx * radius, ny * radius, nz * radius);
      normals.push(nx, ny, nz);
      uvs.push(u, 1 - v);
    }
  }
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + segU + 1;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  return computeMeshBoundsAndNormals({
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    bounds: null, vertexCount: 0, triangleCount: 0,
  }, false);
}

export function createCylinderMesh(radius = 40, height = 260, segs = 20) {
  const ring = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    ring.push([Math.cos(a) * radius, Math.sin(a) * radius]);
  }
  return extrudePolylines([{ closed: true, pts: ring }], { depth: height, bevelSize: 2, bevelThickness: 2, bevelSegments: 1 });
}

export function createRingMesh(outerR = 160, innerR = 95, depth = 40, segs = 48) {
  const outer = [];
  const inner = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    outer.push([Math.cos(a) * outerR, Math.sin(a) * outerR]);
    inner.push([Math.cos(-a) * innerR, Math.sin(-a) * innerR]);
  }
  return extrudePolylines([{ closed: true, pts: outer }, { closed: true, pts: inner }], { depth, bevelSize: 5, bevelThickness: 6, bevelSegments: 2 });
}

export function createGearMesh(outerR = 140, teeth = 12, depth = 48) {
  const rootR = outerR * 0.78;
  const boreR = outerR * 0.30;
  const outer = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    outer.push([Math.cos(a0) * rootR, Math.sin(a0) * rootR]);
    outer.push([Math.cos(a0 + step * 0.16) * outerR, Math.sin(a0 + step * 0.16) * outerR]);
    outer.push([Math.cos(a0 + step * 0.44) * outerR, Math.sin(a0 + step * 0.44) * outerR]);
    outer.push([Math.cos(a0 + step * 0.60) * rootR, Math.sin(a0 + step * 0.60) * rootR]);
  }
  const hole = [];
  const hSegs = 24;
  for (let i = 0; i < hSegs; i++) {
    const a = -(i / hSegs) * Math.PI * 2;
    hole.push([Math.cos(a) * boreR, Math.sin(a) * boreR]);
  }
  return extrudePolylines([{ closed: true, pts: outer }, { closed: true, pts: hole }], {
    depth, bevelSize: 4, bevelThickness: 5, bevelSegments: 2,
  });
}

// Sculpted industrial blacksmith hammer: chamfered steel head + turned handle + pommel cap!
// Pivot sits at grip base [0, 0, 0] with head centered out at [0, 390, 0], striking face along -Z/+Z or +X!
export function createHammerMesh() {
  // Chamfered steel hammer head (extruded along X so striking faces are flat planes on Y/-Y or Z/-Z)
  const hw = 105, hh = 56;
  const c = 14;
  const headPoly = [
    [-hw + c, hh], [hw - c, hh],
    [hw, hh - c], [hw, -hh + c],
    [hw - c, -hh], [-hw + c, -hh],
    [-hw, -hh + c], [-hw, hh - c],
  ];
  const head = extrudePolylines([{ closed: true, pts: headPoly }], {
    depth: 108,
    bevelSize: 10,
    bevelThickness: 12,
    bevelSegments: 2,
  });
  // Position head at top of handle (local [0, 395, 0], oriented so flat face hits downward toward -Y when rotated)
  const headT = transformMesh(head, new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 395, 0, 1,
  ]));
  // Tapered grip handle extending from y=0 to y=390
  const handle = createBoxMesh(28, 410, 38, 2);
  const handleT = transformMesh(handle, new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 195, 0, 1,
  ]));
  // Collar flange reinforcing the head socket
  const collar = createBoxMesh(56, 30, 56, 1);
  const collarT = transformMesh(collar, new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 336, 0, 1,
  ]));
  return mergeMeshes([headT, handleT, collarT]);
}

// Heavy stepped cast-iron anvil / forge pedestal deck
export function createAnvilMesh(width = 980, depth = 520, height = 140) {
  const topSlab = createBoxMesh(width, height * 0.42, depth, 4);
  const topT = transformMesh(topSlab, new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, -height * 0.21, 0, 1,
  ]));
  const neck = createBoxMesh(width * 0.72, height * 0.34, depth * 0.72, 2);
  const neckT = transformMesh(neck, new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, -height * 0.56, 0, 1,
  ]));
  const base = createBoxMesh(width * 0.9, height * 0.28, depth * 0.9, 2);
  const baseT = transformMesh(base, new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, -height * 0.86, 0, 1,
  ]));
  return mergeMeshes([topT, neckT, baseT]);
}

export function createPresetMesh(preset, size = [240, 240, 80]) {
  const w = size[0] ?? 240;
  const h = size[1] ?? 240;
  const d = size[2] ?? 80;
  switch (preset) {
    case 'plane': return createPlaneMesh(w, d > 10 ? d : h, 18, 14);
    case 'sphere': return createSphereMesh(Math.max(w, h) * 0.5, 28, 18);
    case 'cylinder': return createCylinderMesh(w * 0.5, d, 24);
    case 'ring': return createRingMesh(w * 0.5, w * 0.3, d, 48);
    case 'gear': return createGearMesh(Math.max(w, h) * 0.5, 12, d);
    case 'anvil': return createAnvilMesh(w, d, h);
    case 'hammer': return createHammerMesh();
    case 'box':
    default: return createBoxMesh(w, h, d, 4);
  }
}
