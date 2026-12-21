// Procedural meshes. Vertex layout: position(3) normal(3) uv(2), 32 bytes.
import { terrainH, TANK } from './config.js';

export class MeshBuilder {
  constructor() {
    this.pos = [];
    this.norm = [];
    this.uv = [];
    this.idx = [];
  }
  vertex(p, n, u = 0, v = 0) {
    const i = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    this.norm.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    return i;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d, n, uvs = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const i0 = this.vertex(a, n, uvs[0][0], uvs[0][1]);
    const i1 = this.vertex(b, n, uvs[1][0], uvs[1][1]);
    const i2 = this.vertex(c, n, uvs[2][0], uvs[2][1]);
    const i3 = this.vertex(d, n, uvs[3][0], uvs[3][1]);
    this.idx.push(i0, i1, i2, i0, i2, i3);
    return i0;
  }
  toGeometry() {
    const count = this.pos.length / 3;
    const verts = new Float32Array(count * 8);
    for (let i = 0; i < count; i++) {
      verts[i * 8 + 0] = this.pos[i * 3 + 0];
      verts[i * 8 + 1] = this.pos[i * 3 + 1];
      verts[i * 8 + 2] = this.pos[i * 3 + 2];
      verts[i * 8 + 3] = this.norm[i * 3 + 0];
      verts[i * 8 + 4] = this.norm[i * 3 + 1];
      verts[i * 8 + 5] = this.norm[i * 3 + 2];
      verts[i * 8 + 6] = this.uv[i * 2 + 0];
      verts[i * 8 + 7] = this.uv[i * 2 + 1];
    }
    return { vertices: verts, indices: new Uint32Array(this.idx), indexCount: this.idx.length, vertexCount: count };
  }
}

export function createSphere(radius = 1, latSeg = 28, lonSeg = 40) {
  const b = new MeshBuilder();
  for (let iy = 0; iy <= latSeg; iy++) {
    const phi = (iy / latSeg) * Math.PI;
    const sp = Math.sin(phi), cp = Math.cos(phi);
    for (let ix = 0; ix <= lonSeg; ix++) {
      const th = (ix / lonSeg) * Math.PI * 2;
      const x = sp * Math.cos(th), y = cp, z = sp * Math.sin(th);
      b.vertex([x * radius, y * radius, z * radius], [x, y, z], ix / lonSeg, iy / latSeg);
    }
  }
  for (let iy = 0; iy < latSeg; iy++) {
    for (let ix = 0; ix < lonSeg; ix++) {
      const a = iy * (lonSeg + 1) + ix;
      const d = a + 1;
      const btm = (iy + 1) * (lonSeg + 1) + ix;
      const c = btm + 1;
      if (iy > 0) b.tri(a, d, btm);
      if (iy < latSeg - 1) b.tri(d, c, btm);
    }
  }
  return b.toGeometry();
}

// Unit-height cylinder centered at y=0. Caps use planar UV in [0,1] (useful for ring shaders).
export function createCylinder(rTop, rBottom, height, segments = 72, capTop = true, capBottom = true) {
  const b = new MeshBuilder();
  const h = height / 2;
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const slope = (rBottom - rTop) / height;
    const nl = Math.hypot(1, slope);
    const n0 = [c0 / nl, slope / nl, s0 / nl];
    const n1 = [c1 / nl, slope / nl, s1 / nl];
    const p0 = [c0 * rTop, h, s0 * rTop], p1 = [c1 * rTop, h, s1 * rTop];
    const p2 = [c1 * rBottom, -h, s1 * rBottom], p3 = [c0 * rBottom, -h, s0 * rBottom];
    const i0 = b.vertex(p0, n0, i / segments, 0);
    const i1 = b.vertex(p1, n1, (i + 1) / segments, 0);
    const i2 = b.vertex(p2, n1, (i + 1) / segments, 1);
    const i3 = b.vertex(p3, n0, i / segments, 1);
    b.idx.push(i0, i1, i2, i0, i2, i3);
  }
  if (capTop) {
    const c = b.vertex([0, h, 0], [0, 1, 0], 0.5, 0.5);
    const first = b.pos.length / 3;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const x = Math.cos(a), z = Math.sin(a);
      b.vertex([x * rTop, h, z * rTop], [0, 1, 0], 0.5 + x * 0.5, 0.5 + z * 0.5);
    }
    for (let i = 0; i < segments; i++) b.idx.push(c, first + i + 1, first + i);
  }
  if (capBottom) {
    const c = b.vertex([0, -h, 0], [0, -1, 0], 0.5, 0.5);
    const first = b.pos.length / 3;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const x = Math.cos(a), z = Math.sin(a);
      b.vertex([x * rBottom, -h, z * rBottom], [0, -1, 0], 0.5 + x * 0.5, 0.5 + z * 0.5);
    }
    for (let i = 0; i < segments; i++) b.idx.push(c, first + i, first + i + 1);
  }
  return b.toGeometry();
}

export function createBox(w, h, d) {
  const b = new MeshBuilder();
  const x = w / 2, y = h / 2, z = d / 2;
  b.quad([-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z], [0, 0, 1]);
  b.quad([x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z], [0, 0, -1]);
  b.quad([x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z], [1, 0, 0]);
  b.quad([-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z], [-1, 0, 0]);
  b.quad([-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z], [0, 1, 0]);
  b.quad([-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z], [0, -1, 0]);
  return b.toGeometry();
}

// A flat horizontal quad on XZ, normal +Y. uv spans 0..1.
export function createGroundQuad(w, d, y = 0) {
  const b = new MeshBuilder();
  b.quad([-w / 2, y, d / 2], [w / 2, y, d / 2], [w / 2, y, -d / 2], [-w / 2, y, -d / 2], [0, 1, 0],
    [[0, 1], [1, 1], [1, 0], [0, 0]]);
  return b.toGeometry();
}

export function createTerrainMesh() {
  const b = new MeshBuilder();
  const nx = 104, nz = 44;
  const { xmin, xmax, zmin, zmax } = TANK;
  const eps = 0.01;
  for (let iz = 0; iz <= nz; iz++) {
    const z = zmin + (iz / nz) * (zmax - zmin);
    for (let ix = 0; ix <= nx; ix++) {
      const x = xmin + (ix / nx) * (xmax - xmin);
      const y = terrainH(x, z);
      const hx = (terrainH(x + eps, z) - terrainH(x - eps, z)) / (2 * eps);
      const hz = (terrainH(x, z + eps) - terrainH(x, z - eps)) / (2 * eps);
      const len = Math.hypot(-hx, 1, -hz);
      b.vertex([x, y, z], [-hx / len, 1 / len, -hz / len], (x - xmin) / (xmax - xmin), (z - zmin) / (zmax - zmin));
    }
  }
  const row = nx + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * row + ix, bb = (iz + 1) * row + ix, c = bb + 1, d = a + 1;
      // x increases right, z increases toward viewer; winding for +Y normal
      b.idx.push(a, bb, d, bb, c, d);
    }
  }
  // skirts so no floating terrain edge is visible through the glass
  const skirt = (pts, n) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i], p1 = pts[i + 1];
      const a = b.vertex([p0[0], p0[1], p0[2]], n, 0, 0);
      const b1 = b.vertex([p1[0], p1[1], p1[2]], n, 1, 0);
      const c = b.vertex([p1[0], 0, p1[2]], n, 1, 1);
      const d = b.vertex([p0[0], 0, p0[2]], n, 0, 1);
      b.idx.push(a, b1, c, a, c, d);
    }
  };
  // right wall (+X outward)
  let pts = [];
  for (let iz = 0; iz <= nz; iz++) { const z = zmin + (iz / nz) * (zmax - zmin); pts.push([xmax, terrainH(xmax, z), z]); }
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i], p1 = pts[i + 1];
    const a = b.vertex(p0, [1, 0, 0], 0, 0), b1 = b.vertex([p1[0], p1[1], p1[2]], [1, 0, 0], 1, 0);
    const c = b.vertex([p1[0], 0, p1[2]], [1, 0, 0], 1, 1), d = b.vertex([p0[0], 0, p0[2]], [1, 0, 0], 0, 1);
    b.idx.push(a, b1, c, a, c, d);
  }
  // left wall (-X outward)
  pts = [];
  for (let iz = 0; iz <= nz; iz++) { const z = zmin + (iz / nz) * (zmax - zmin); pts.push([xmin, terrainH(xmin, z), z]); }
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i], p1 = pts[i + 1];
    const a = b.vertex(p0, [-1, 0, 0], 0, 0), b1 = b.vertex(p1, [-1, 0, 0], 1, 0);
    const c = b.vertex([p1[0], 0, p1[2]], [-1, 0, 0], 1, 1), d = b.vertex([p0[0], 0, p0[2]], [-1, 0, 0], 0, 1);
    b.idx.push(a, c, b1, a, d, c);
  }
  // front (+Z outward)
  pts = [];
  for (let ix = 0; ix <= nx; ix++) { const x = xmin + (ix / nx) * (xmax - xmin); pts.push([x, terrainH(x, zmax), zmax]); }
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i], p1 = pts[i + 1];
    const a = b.vertex(p0, [0, 0, 1], 0, 0), b1 = b.vertex(p1, [0, 0, 1], 1, 0);
    const c = b.vertex([p1[0], 0, p1[2]], [0, 0, 1], 1, 1), d = b.vertex([p0[0], 0, p0[2]], [0, 0, 1], 0, 1);
    b.idx.push(a, c, b1, a, d, c);
  }
  // back (-Z outward)
  pts = [];
  for (let ix = 0; ix <= nx; ix++) { const x = xmin + (ix / nx) * (xmax - xmin); pts.push([x, terrainH(x, zmin), zmin]); }
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i], p1 = pts[i + 1];
    const a = b.vertex(p0, [0, 0, -1], 0, 0), b1 = b.vertex(p1, [0, 0, -1], 1, 0);
    const c = b.vertex([p1[0], 0, p1[2]], [0, 0, -1], 1, 1), d = b.vertex([p0[0], 0, p0[2]], [0, 0, -1], 0, 1);
    b.idx.push(a, b1, c, a, c, d);
  }
  return b.toGeometry();
}

// Tank glass panels exported separately so they can be drawn in the transparent pass.
export function createGlassPanels() {
  const b = new MeshBuilder();
  const { xmin, xmax, ymin, ymax, zmin, zmax } = TANK;
  const quadUV = (a, b1, c, d, n) => b.quad(a, b1, c, d, n, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  // We need panel-local uv so edge highlights follow each pane. Build each panel independently in one mesh.
  const addPanel = (p0, p1, p2, p3, n) => {
    const i0 = b.vertex(p0, n, 0, 0), i1 = b.vertex(p1, n, 1, 0), i2 = b.vertex(p2, n, 1, 1), i3 = b.vertex(p3, n, 0, 1);
    b.idx.push(i0, i1, i2, i0, i2, i3);
  };
  addPanel([xmin, ymin, zmax], [xmax, ymin, zmax], [xmax, ymax, zmax], [xmin, ymax, zmax], [0, 0, 1]); // front
  addPanel([xmax, ymin, zmin], [xmin, ymin, zmin], [xmin, ymax, zmin], [xmax, ymax, zmin], [0, 0, -1]); // back
  addPanel([xmax, ymin, zmax], [xmax, ymin, zmin], [xmax, ymax, zmin], [xmax, ymax, zmax], [1, 0, 0]); // right
  addPanel([xmin, ymin, zmin], [xmin, ymin, zmax], [xmin, ymax, zmax], [xmin, ymax, zmin], [-1, 0, 0]); // left
  return b.toGeometry();
}

// Fullscreen triangle for background, composite and tonemap passes.
export function createFullscreenGeometry() {
  return {
    vertices: new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1, 1, 0]),
    indices: null,
    indexCount: 6,
    vertexCount: 6,
  };
}

// Unit box/cube for scene props (identical to createBox(1,1,1)).
export function createUnitBox() { return createBox(1, 1, 1); }

// A small flat disc with planar uv (reuse cylinder geometry helper).
export function createDisc(radius, segments = 64) {
  return createCylinder(radius, radius, 0.006, segments, true, false);
}
