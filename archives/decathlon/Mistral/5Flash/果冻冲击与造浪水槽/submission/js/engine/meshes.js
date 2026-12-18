// Procedural mesh generation. Vertex layout: position(3f) + normal(3f), interleaved, uint32 indices.
export function createMeshData() {
  return { positions: [], normals: [], indices: [] };
}

export function buildMesh(data) {
  const vcount = data.positions.length / 3;
  const verts = new Float32Array(vcount * 6);
  for (let i = 0; i < vcount; i++) {
    verts[i * 6 + 0] = data.positions[i * 3 + 0];
    verts[i * 6 + 1] = data.positions[i * 3 + 1];
    verts[i * 6 + 2] = data.positions[i * 3 + 2];
    verts[i * 6 + 3] = data.normals[i * 3 + 0];
    verts[i * 6 + 4] = data.normals[i * 3 + 1];
    verts[i * 6 + 5] = data.normals[i * 3 + 2];
  }
  return { vertices: verts, indices: new Uint32Array(data.indices), vertexCount: vcount, indexCount: data.indices.length };
}

function pushVert(data, p, n) {
  data.positions.push(p[0], p[1], p[2]);
  data.normals.push(n[0], n[1], n[2]);
  return data.positions.length / 3 - 1;
}

export function sphereMesh(radius = 1, lat = 24, lon = 32) {
  const d = createMeshData();
  for (let i = 0; i <= lat; i++) {
    const v = i / lat, phi = v * Math.PI;
    for (let j = 0; j <= lon; j++) {
      const u = j / lon, theta = u * Math.PI * 2;
      const x = Math.sin(phi) * Math.cos(theta), y = Math.cos(phi), z = Math.sin(phi) * Math.sin(theta);
      pushVert(d, [x * radius, y * radius, z * radius], [x, y, z]);
    }
  }
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const a = i * (lon + 1) + j, b = a + lon + 1;
      d.indices.push(a, a + 1, b, b, a+1, b + 1);
    }
  }
  return buildMesh(d);
}

export function boxMesh(sx = 1, sy = 1, sz = 1, center = [0, 0, 0]) {
  const d = createMeshData();
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const faces = [
    { n: [1, 0, 0], corners: [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]] },
    { n: [-1, 0, 0], corners: [[-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz]] },
    { n: [0, 1, 0], corners: [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]] },
    { n: [0, -1, 0], corners: [[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]] },
    { n: [0, 0, 1], corners: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], corners: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
  ];
  for (const f of faces) {
    const base = d.positions.length / 3;
    for (const c of f.corners) pushVert(d, [c[0] + center[0], c[1] + center[1], c[2] + center[2]], f.n);
    d.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return buildMesh(d);
}

export function cylinderMesh(radius = 0.5, height = 1, seg = 24, center = [0, 0, 0], capped = true) {
  const d = createMeshData();
  const hy = height / 2;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const x = Math.cos(a), z = Math.sin(a);
    pushVert(d, [x * radius + center[0], -hy + center[1], z * radius + center[2]], [x, 0, z]);
    pushVert(d, [x * radius + center[0], hy + center[1], z * radius + center[2]], [x, 0, z]);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    d.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  if (capped) {
    for (const [y, ny] of [[hy, 1], [-hy, -1]]) {
      const cIdx = pushVert(d, [center[0], y + center[1], center[2]], [0, ny, 0]);
      const ringStart = d.positions.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        pushVert(d, [Math.cos(a) * radius + center[0], y + center[1], Math.sin(a) * radius + center[2]], [0, ny, 0]);
      }
      for (let i = 0; i < seg; i++) {
        if (ny > 0) d.indices.push(cIdx, ringStart + i + 1, ringStart + i);
        else d.indices.push(cIdx, ringStart + i, ringStart + i + 1);
      }
    }
  }
  return buildMesh(d);
}

// Grid plane on XZ, y=0, with normals up. sizeX/sizeZ in meters, segs divisions.
export function planeMesh(sizeX = 10, sizeZ = 10, segX = 1, segZ = 1, center = [0, 0, 0]) {
  const d = createMeshData();
  for (let i = 0; i <= segZ; i++) {
    for (let j = 0; j <= segX; j++) {
      const x = (j / segX - 0.5) * sizeX + center[0];
      const z = (i / segZ - 0.5) * sizeZ + center[2];
      pushVert(d, [x, center[1], z], [0, 1, 0]);
    }
  }
  for (let i = 0; i < segZ; i++) {
    for (let j = 0; j < segX; j++) {
      const a = i * (segX + 1) + j, b = a + segX + 1;
      d.indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return buildMesh(d);
}

// Heightfield terrain mesh from height function h(x,z).
export function heightfieldMesh(sizeX, sizeZ, segX, segZ, hFn, center = [0, 0, 0]) {
  const d = createMeshData();
  const eps = 0.01;
  for (let i = 0; i <= segZ; i++) {
    for (let j = 0; j <= segX; j++) {
      const x = (j / segX - 0.5) * sizeX + center[0];
      const z = (i / segZ - 0.5) * sizeZ + center[2];
      const y = hFn(x, z);
      const hx = hFn(x + eps, z) - hFn(x - eps, z);
      const hz = hFn(x, z + eps) - hFn(x, z - eps);
      const n = [-hx, 2 * eps, -hz];
      const l = Math.hypot(n[0], n[1], n[2]);
      pushVert(d, [x, y + center[1], z], [n[0] / l, n[1] / l, n[2] / l]);
    }
  }
  for (let i = 0; i < segZ; i++) {
    for (let j = 0; j < segX; j++) {
      const a = i * (segX + 1) + j, b = a + segX + 1;
      d.indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return buildMesh(d);
}

// Merge multiple built meshes into one (applies optional transform matrix to positions/normals).
export function mergeMeshes(meshes, transforms = null) {
  let vCount = 0, iCount = 0;
  for (const m of meshes) { vCount += m.vertexCount; iCount += m.indexCount; }
  const verts = new Float32Array(vCount * 6);
  const indices = new Uint32Array(iCount);
  let vo = 0, io = 0, base = 0;
  for (let mi = 0; mi < meshes.length; mi++) {
    const m = meshes[mi];
    const t = transforms ? transforms[mi] : null;
    for (let i = 0; i < m.vertexCount; i++) {
      let px = m.vertices[i * 6], py = m.vertices[i * 6 + 1], pz = m.vertices[i * 6 + 2];
      let nx = m.vertices[i * 6 + 3], ny = m.vertices[i * 6 + 4], nz = m.vertices[i * 6 + 5];
      if (t) {
        const x = px, y = py, z = pz;
        px = t[0] * x + t[4] * y + t[8] * z + t[12];
        py = t[1] * x + t[5] * y + t[9] * z + t[13];
        pz = t[2] * x + t[6] * y + t[10] * z + t[14];
        const ux = nx, uy = ny, uz = nz;
        nx = t[0] * ux + t[4] * uy + t[8] * uz;
        ny = t[1] * ux + t[5] * uy + t[9] * uz;
        nz = t[2] * ux + t[6] * uy + t[10] * uz;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      }
      verts[(vo + i) * 6] = px; verts[(vo + i) * 6 + 1] = py; verts[(vo + i) * 6 + 2] = pz;
      verts[(vo + i) * 6 + 3] = nx; verts[(vo + i) * 6 + 4] = ny; verts[(vo + i) * 6 + 5] = nz;
    }
    for (let i = 0; i < m.indexCount; i++) indices[io + i] = m.indices[i] + base;
    vo += m.vertexCount; io += m.indexCount; base += m.vertexCount;
  }
  return { vertices: verts, indices, vertexCount: vCount, indexCount: iCount };
}
