// mesh3d.js — mesh generation: extrude paths/text, primitives, bevel, deformation (pins + fields)
import { triangulate, flattenPath, signedArea } from './geom2d.js';
import { glyphPaths } from './glyphs.js';
import { clamp, lerp, norm3, sub3, dot3, cross3, len3, scale3, add3 } from './util.js';

export function emptyMesh() { return { positions: [], normals: [], indices: [], colors: null }; }

// offset a closed contour outward by d (positive = expand polygon area)
export function offsetContour(pts, d) {
  const n = pts.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]];
    const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
    const n1 = [-e1[1] / l1, e1[0] / l1], n2 = [-e2[1] / l2, e2[0] / l2];
    let nx = n1[0] + n2[0], ny = n1[1] + n2[1];
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    // area sign: for CCW (positive area in y-down?) — just scale by 1/cos half angle approx
    out.push([p[0] + nx * d, p[1] + ny * d]);
  }
  return out;
}
function contourAreaSign(pts) { return Math.sign(signedArea(pts)); }

// extrude a set of 2D paths (layer space, y-down) into a 3D mesh along +z, with chamfer bevel.
// Caps are NOT triangulated: mesh carries capContours + capBBox; the GL shader does an
// even-odd point-in-contour test per fragment, which is exact for arbitrary holes.
export function extrudePaths(paths, depth, bevel, bevelSegs = 2) {
  const mesh = emptyMesh();
  const contours = paths.filter(p => p && p.pts && p.pts.length >= 3).map(p => flattenPath(p, 8));
  if (!contours.length) return mesh;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of contours) for (const p of c) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  mesh.capContours = contours;
  mesh.capBBox = [x0, y0, x1, y1];
  const contoursAbs = contours.map(c => Math.abs(signedArea(c)));
  const maxArea = Math.max(...contoursAbs);
  const isHole = contours.map((c, i) => contoursAbs[i] < maxArea * 0.999 && pointInAnyContour(c[0], contours.filter((_, j) => j !== i && contoursAbs[j] >= contoursAbs[i])));
  const b = Math.max(0, Math.min(bevel, depth / 2));
  const seg = Math.max(1, bevelSegs | 0);
  const ringDefs = [];
  for (let i = 0; i <= seg; i++) { const u = i / seg; ringDefs.push({ z: b * u, off: -b * (1 - u) }); }
  for (let i = 1; i <= seg; i++) { const u = i / seg; ringDefs.push({ z: depth - b + b * u, off: -b * u }); }
  const ringContours = ringDefs.map(rd => contours.map((c, i) => {
    let d = rd.off;
    if (isHole[i]) d = -d;
    if (d === 0) return c;
    return offsetContour(c, d * (contourAreaSign(c) >= 0 ? 1 : -1));
  }));
  const pushRing = (rc, z) => {
    const idxs = [];
    for (const c of rc) {
      const arr = [];
      for (const p of c) { mesh.positions.push(p[0], p[1], z); arr.push(mesh.positions.length / 3 - 1); }
      idxs.push(arr);
    }
    return idxs;
  };
  const allRings = ringContours.map((rc, i) => ({ z: ringDefs[i].z, idxs: pushRing(rc, ringDefs[i].z) }));
  for (let r = 0; r < allRings.length - 1; r++) {
    const A = allRings[r], B = allRings[r + 1];
    for (let ci = 0; ci < A.idxs.length; ci++) {
      const a = A.idxs[ci], b = B.idxs[ci];
      const n = a.length;
      for (let i = 0; i < n; i++) {
        const a0 = a[i], a1 = a[(i + 1) % n], b0 = b[(i + 1) % n], b1 = b[i];
        mesh.indices.push(a0, b1, a1, a0, b0, b1);
      }
    }
  }
  // caps: two big quads (bottom z=0 facing -z, top z=depth facing +z); shader discards outside contours
  const capVerts = (z) => {
    const base = mesh.positions.length / 3;
    mesh.positions.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z);
    return [base, base + 1, base + 2, base + 3];
  };
  const cb = capVerts(0), ct = capVerts(depth);
  mesh.capIndices = { bottom: [cb[0], cb[2], cb[1], cb[0], cb[3], cb[2]], top: [ct[0], ct[1], ct[2], ct[0], ct[2], ct[3]] };
  mesh.hasShaderCaps = true;
  computeNormals(mesh);
  return mesh;
}
function pointInAnyContour(p, polys) {
  for (const poly of polys) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      if ((poly[i][1] > p[1]) !== (poly[j][1] > p[1]) && p[0] < (poly[j][0] - poly[i][0]) * (p[1] - poly[i][1]) / ((poly[j][1] - poly[i][1]) || 1e-9) + poly[i][0]) c = !c;
    }
    if (c) return true;
  }
  return false;
}
export function computeNormals(mesh) {
  const n = mesh.positions.length / 3;
  mesh.normals = new Array(mesh.positions.length).fill(0);
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = mesh.indices[i] * 3, b = mesh.indices[i + 1] * 3, c = mesh.indices[i + 2] * 3;
    const ax = mesh.positions[a], ay = mesh.positions[a + 1], az = mesh.positions[a + 2];
    const e1 = [mesh.positions[b] - ax, mesh.positions[b + 1] - ay, mesh.positions[b + 2] - az];
    const e2 = [mesh.positions[c] - ax, mesh.positions[c + 1] - ay, mesh.positions[c + 2] - az];
    const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    for (const idx of [a, b, c]) { mesh.normals[idx] += nx; mesh.normals[idx + 1] += ny; mesh.normals[idx + 2] += nz; }
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2]) || 1;
    mesh.normals[i * 3] /= l; mesh.normals[i * 3 + 1] /= l; mesh.normals[i * 3 + 2] /= l;
  }
}

// ---------- primitives ----------
export function boxMesh(w, h, d) {
  const x = w / 2, y = h / 2, z = d / 2;
  const mesh = emptyMesh();
  const v = [
    [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
    [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z],
  ];
  mesh.positions = v.flat();
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  for (const f of faces) mesh.indices.push(f[0], f[1], f[2], f[0], f[2], f[3]);
  computeNormals(mesh);
  return mesh;
}
export function planeMesh(w, h, seg = 1) {
  const mesh = emptyMesh();
  for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
    mesh.positions.push(-w / 2 + w * i / seg, -h / 2 + h * j / seg, 0);
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
    mesh.indices.push(a, c, b, b, c, d);
  }
  computeNormals(mesh);
  return mesh;
}
export function cylinderMesh(r, h, seg = 24) {
  const mesh = emptyMesh();
  for (let j = 0; j <= 1; j++) for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2;
    mesh.positions.push(Math.cos(a) * r, -h / 2 + h * j, Math.sin(a) * r);
  }
  for (let i = 0; i < seg; i++) {
    const a = i, b = i + 1, c = i + seg + 1, d = i + seg + 2;
    mesh.indices.push(a, c, b, b, c, d);
  }
  computeNormals(mesh);
  return mesh;
}
export function sphereMesh(r, seg = 16, rings = 12) {
  const mesh = emptyMesh();
  for (let j = 0; j <= rings; j++) {
    const ph = j / rings * Math.PI;
    for (let i = 0; i <= seg; i++) {
      const th = i / seg * Math.PI * 2;
      mesh.positions.push(Math.sin(ph) * Math.cos(th) * r, Math.cos(ph) * r, Math.sin(ph) * Math.sin(th) * r);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
    mesh.indices.push(a, c, b, b, c, d);
  }
  computeNormals(mesh);
  return mesh;
}
export function transformMesh(mesh, m) {
  // bake 4x4 matrix into positions
  const out = { positions: new Array(mesh.positions.length), indices: mesh.indices.slice(), normals: new Array(mesh.positions.length) };
  for (let i = 0; i < mesh.positions.length / 3; i++) {
    const x = mesh.positions[i * 3], y = mesh.positions[i * 3 + 1], z = mesh.positions[i * 3 + 2];
    out.positions[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out.positions[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out.positions[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  computeNormals(out);
  return out;
}
export function mergeMeshes(meshes) {
  const out = emptyMesh();
  for (const m of meshes) {
    const base = out.positions.length / 3;
    out.positions.push(...m.positions);
    out.normals.push(...(m.normals || new Array(m.positions.length).fill(0)));
    for (const i of m.indices) out.indices.push(base + i);
  }
  return out;
}

// ---------- deformation: pins + fields ----------
// pins: [{mode:'position'|'rotation'|'scale', pos:[x,y,z] (current), base:[x,y,z], rot, scale, radius}]
export function deformMesh(base, pins, fields, strength = 1) {
  const n = base.positions.length / 3;
  const out = { positions: new Array(base.positions.length), indices: base.indices.slice(), normals: [] };
  if (base.hasShaderCaps) {
    out.hasShaderCaps = true;
    out.capContours = base.capContours;
    out.capBBox = base.capBBox;
    out.capIndices = base.capIndices;
  }
  for (let i = 0; i < n; i++) {
    const bx = base.positions[i * 3], by = base.positions[i * 3 + 1], bz = base.positions[i * 3 + 2];
    let x = bx, y = by, z = bz;
    for (const pin of pins || []) {
      const c = pin.base;
      const d = Math.hypot(bx - c[0], by - c[1], bz - c[2]);
      const r = pin.radius || 100;
      let w = clamp(1 - d / r, 0, 1); w = w * w * (3 - 2 * w);
      if (w <= 0) continue;
      if (pin.mode === 'position') {
        x += (pin.pos[0] - c[0]) * w; y += (pin.pos[1] - c[1]) * w; z += (pin.pos[2] - c[2]) * w;
      } else if (pin.mode === 'scale') {
        const s = 1 + (pin.scale - 1) * w;
        x = c[0] + (x - c[0]) * s; y = c[1] + (y - c[1]) * s; z = c[2] + (z - c[2]) * s;
      } else if (pin.mode === 'rotation') {
        const a = pin.rot * w * Math.PI / 180;
        const dx = x - c[0], dy = y - c[1];
        const cs = Math.cos(a), sn = Math.sin(a);
        x = c[0] + dx * cs - dy * sn; y = c[1] + dx * sn + dy * cs;
      }
    }
    for (const f of fields || []) {
      const v = f.sample([x, y, z]);
      x += v[0] * strength; y += v[1] * strength; z += v[2] * strength;
    }
    out.positions[i * 3] = x; out.positions[i * 3 + 1] = y; out.positions[i * 3 + 2] = z;
  }
  computeNormals(out);
  return out;
}

// text -> contours (paths) centered
export function textPaths(text, fontSize) {
  const paths = [];
  for (const ch of [...text]) {
    const gp = glyphPaths(ch, fontSize);
    if (gp) paths.push(...gp);
  }
  // center: compute bbox
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of paths) for (const v of p.pts) {
    const pts = flattenPath(p, 4);
    for (const q of pts) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (const p of paths) for (const v of p.pts) { v.p[0] -= cx; v.p[1] -= cy; v.si[0] -= 0; v.si[1] -= 0; }
  return paths;
}
