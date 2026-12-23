// Tetrahedral mesh generation for jelly bodies.
// A 2D cross-section (rounded rectangle lattice, or concentric rings of
// near-equilateral triangles for round moulds) is extruded in layers into prisms,
// three tetrahedra each. This keeps elements well shaped right into the rounded
// corners. Interior vertices are jittered so that fracture paths are irregular.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// vertical profile of each mould: (disk point, relative height) -> position
const moulds = {
  // rounded cube: rounded vertical edges from the section, rounded top edge here
  box(a, b, v, s) {
    const hx = s.size[0] / 2, hz = s.size[2] / 2, h = s.size[1];
    const y = v * h;
    const R = s.round ?? 0.027;
    const t = Math.max(0, (y - (h - R)) / R);
    const inset = R * 0.34 * (1 - Math.sqrt(Math.max(0, 1 - t * t)));
    const ix = hx - R, iz = hz - R;
    let x = a * hx, z = b * hz;
    const dx = Math.max(0, Math.abs(x) - ix), dz = Math.max(0, Math.abs(z) - iz);
    if (dx > 0 && dz > 0) {
      const k = Math.max(dx, dz) / Math.hypot(dx, dz);
      x = Math.sign(x) * (ix + dx * k);
      z = Math.sign(z) * (iz + dz * k);
    }
    const edge = Math.max(Math.abs(a), Math.abs(b));
    const drop = R * 0.12 * Math.pow(edge, 8) * t * t;
    return [x * (1 - inset / hx), y - drop, z * (1 - inset / hz)];
  },
  // truncated cone with a gently domed top: a pudding / flan
  pudding(a, b, v, s) {
    const rr = Math.min(1, Math.hypot(a, b));
    let r = s.radiusBottom + (s.radiusTop - s.radiusBottom) * v;
    const e = Math.max(0, (v - 0.78) / 0.22);
    r *= 1 - 0.09 * e * e;
    const dome = s.dome * (1 - rr * rr) * v * v;
    const rimDrop = 0.05 * s.height * Math.pow(rr, 6) * e;
    return [a * r, v * s.height + dome - rimDrop, b * r];
  },
  cylinder(a, b, v, s) {
    const rr = Math.min(1, Math.hypot(a, b));
    const e = Math.max(0, (v - 0.82) / 0.18);
    const r = s.radius * (1 - 0.08 * e * e);
    const rimDrop = 0.04 * s.height * Math.pow(rr, 6) * e;
    return [a * r, v * s.height - rimDrop, b * r];
  },
};

// square lattice with diagonals radiating from the centre, so corner triangles
// stay fat when the corners are rounded off
function gridSection(nx, nz) {
  const points = [];
  for (let k = 0; k <= nz; k++) {
    for (let i = 0; i <= nx; i++) {
      points.push([(i / nx) * 2 - 1, (k / nz) * 2 - 1, i === 0 || k === 0 || i === nx || k === nz]);
    }
  }
  const tris = [];
  const id = (i, k) => i + (nx + 1) * k;
  for (let k = 0; k < nz; k++) {
    for (let i = 0; i < nx; i++) {
      const a = id(i, k), b = id(i + 1, k), c = id(i + 1, k + 1), d = id(i, k + 1);
      const sameSign = (i + 0.5 - nx / 2) * (k + 0.5 - nz / 2) > 0;
      if (sameSign) tris.push([a, b, c], [a, c, d]);
      else tris.push([a, b, d], [b, c, d]);
    }
  }
  return { points, tris, cell: [2 / nx, 2 / nz] };
}

// centre plus ring k carrying 6k points
function ringSection(rings) {
  const points = [[0, 0, false]];
  const ringStart = [0];
  for (let k = 1; k <= rings; k++) {
    ringStart.push(points.length);
    for (let j = 0; j < 6 * k; j++) {
      const a = (j / (6 * k)) * Math.PI * 2 + (k % 2) * 0.02;
      points.push([Math.cos(a) * (k / rings), Math.sin(a) * (k / rings), k === rings]);
    }
  }
  const tris = [];
  for (let k = 1; k <= rings; k++) {
    const outer = (i) => ringStart[k] + (i % (6 * k));
    const inner = (i) => (k === 1 ? 0 : ringStart[k - 1] + (i % (6 * (k - 1))));
    for (let s = 0; s < 6; s++) {
      for (let i = 0; i < k; i++) {
        tris.push([inner(s * (k - 1) + i), outer(s * k + i), outer(s * k + i + 1)]);
        if (i < k - 1) tris.push([inner(s * (k - 1) + i), outer(s * k + i + 1), inner(s * (k - 1) + i + 1)]);
      }
    }
  }
  return { points, tris, cell: [1 / rings, 1 / rings] };
}

export function buildJellyMesh(spec) {
  const section = spec.shape === 'box' ? gridSection(spec.cells[0], spec.cells[2]) : ringSection(spec.rings);
  const layers = spec.shape === 'box' ? spec.cells[1] : spec.layers;
  const rand = mulberry32(spec.seed || 1);
  const map = moulds[spec.shape];
  const { points, tris, cell } = section;
  const n2 = points.length;
  const positions = new Float64Array(n2 * (layers + 1) * 3);
  const jitter = spec.jitter ?? 0.17;
  for (let j = 0; j <= layers; j++) {
    for (let i = 0; i < n2; i++) {
      let [a, b, rim] = points[i];
      let fj = j;
      if (!rim && j > 0 && j < layers) {
        a += (rand() - 0.5) * 2 * jitter * cell[0];
        b += (rand() - 0.5) * 2 * jitter * cell[1];
        fj += (rand() - 0.5) * 2 * jitter;
      }
      const q = map(a, b, fj / layers, spec);
      const id = (j * n2 + i) * 3;
      positions[id] = q[0];
      positions[id + 1] = q[1];
      positions[id + 2] = q[2];
    }
  }

  // split each prism into three tets; the diagonal on every quad face is chosen
  // from the smallest vertex index so that neighbouring prisms conform
  const rotate = [[0, 1, 2, 3, 4, 5], [1, 2, 0, 4, 5, 3], [2, 0, 1, 5, 3, 4], [3, 5, 4, 0, 2, 1], [4, 3, 5, 1, 0, 2], [5, 4, 3, 2, 1, 0]];
  const tets = [];
  for (let j = 0; j < layers; j++) {
    for (const t of tris) {
      const v = [t[0] + j * n2, t[1] + j * n2, t[2] + j * n2, t[0] + (j + 1) * n2, t[1] + (j + 1) * n2, t[2] + (j + 1) * n2];
      let m = 0;
      for (let q = 1; q < 6; q++) if (v[q] < v[m]) m = q;
      const r = rotate[m].map((q) => v[q]);
      if (Math.min(r[1], r[5]) < Math.min(r[2], r[4])) {
        pushTet(positions, tets, r[0], r[1], r[2], r[5]);
        pushTet(positions, tets, r[0], r[1], r[5], r[4]);
        pushTet(positions, tets, r[0], r[4], r[5], r[3]);
      } else {
        pushTet(positions, tets, r[0], r[1], r[2], r[4]);
        pushTet(positions, tets, r[0], r[4], r[2], r[5]);
        pushTet(positions, tets, r[0], r[4], r[5], r[3]);
      }
    }
  }
  return { positions, tets: new Int32Array(tets) };
}

function pushTet(x, tets, a, b, c, d) {
  if (signedVolume(x, a, b, c, d) < 0) tets.push(a, b, d, c);
  else tets.push(a, b, c, d);
}

export function signedVolume(x, a, b, c, d) {
  const ax = x[a * 3], ay = x[a * 3 + 1], az = x[a * 3 + 2];
  const bx = x[b * 3] - ax, by = x[b * 3 + 1] - ay, bz = x[b * 3 + 2] - az;
  const cx = x[c * 3] - ax, cy = x[c * 3 + 1] - ay, cz = x[c * 3 + 2] - az;
  const dx = x[d * 3] - ax, dy = x[d * 3 + 1] - ay, dz = x[d * 3 + 2] - az;
  return (bx * (cy * dz - cz * dy) - by * (cx * dz - cz * dx) + bz * (cx * dy - cy * dx)) / 6;
}

// shape quality, 1 for a regular tetrahedron
export function tetQuality(x, a, b, c, d) {
  const v = [a, b, c, d];
  let s = 0;
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      for (let k = 0; k < 3; k++) s += (x[v[i] * 3 + k] - x[v[j] * 3 + k]) ** 2;
    }
  }
  const l = Math.sqrt(s / 6);
  return (6 * Math.SQRT2 * Math.abs(signedVolume(x, a, b, c, d))) / (l * l * l);
}
