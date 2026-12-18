// Isotropic tetrahedral mesh generator for molded gelatin shapes.
// Uses alternating 5-tet parity cube subdivision clipped by smooth SDFs,
// with volume-guarded surface projection & smoothing for zero inverted tets.

import { clamp, smoothstep } from '../core/math.js';

// Signed Distance Functions (centered horizontally at x=0,z=0, base sitting at y=0)
export function evalShapeSDF(shape, x, y, z, p) {
  if (shape === 'dome') {
    // Classic molded fluted pudding / gelatin frustum with soft beveled top & base
    const H = p.height;
    const t = clamp(y / H, 0, 1);
    const rBase = p.radiusBottom;
    const rTop = p.radiusTop;
    // Slight convex belly + rounded shoulder
    const baseR = rBase + (rTop - rBase) * Math.pow(t, 0.92);
    const angle = Math.atan2(z, x);
    // Scalloped 10-lobe fluting fading gently near the very bottom and top
    const fluteMask = smoothstep(0.03, 0.18, t) * (1.0 - smoothstep(0.76, 0.96, t));
    const flute = 1.0 + 0.052 * Math.cos(10.0 * angle) * fluteMask;
    const targetR = baseR * flute;
    const radial = Math.hypot(x, z) - targetR;
    const vert = Math.max(-y, y - H);
    // Smooth union/intersection for plump beveled edges
    const b = 0.14;
    const qx = radial + b;
    const qy = vert + b;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - b;
  }

  if (shape === 'cube') {
    // Rounded bevel gelatin block sitting at y = 0..H
    const hx = p.halfW;
    const hy = p.height * 0.5;
    const hz = p.halfD;
    const b = p.bevel ?? 0.13;
    const qx = Math.abs(x) - (hx - b);
    const qy = Math.abs(y - hy) - (hy - b);
    const qz = Math.abs(z) - (hz - b);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - b;
  }

  // Tall rounded cylinder / custard tower
  const H = p.height;
  const r = p.radius;
  const b = p.bevel ?? 0.11;
  const dr = Math.hypot(x, z) - (r - b);
  const dy = Math.abs(y - H * 0.5) - (H * 0.5 - b);
  return Math.hypot(Math.max(dr, 0), Math.max(dy, 0)) + Math.min(Math.max(dr, dy), 0) - b;
}

function sdfGradient(shape, x, y, z, p) {
  const e = 0.008;
  const gx = evalShapeSDF(shape, x + e, y, z, p) - evalShapeSDF(shape, x - e, y, z, p);
  const gy = evalShapeSDF(shape, x, y + e, z, p) - evalShapeSDF(shape, x, y - e, z, p);
  const gz = evalShapeSDF(shape, x, y, z + e, p) - evalShapeSDF(shape, x, y, z - e, p);
  const len = Math.hypot(gx, gy, gz) || 1;
  return [gx / len, gy / len, gz / len];
}

function tetSignedVol(verts, a, b, c, d) {
  const ax = verts[a * 3], ay = verts[a * 3 + 1], az = verts[a * 3 + 2];
  const e1x = verts[b * 3] - ax, e1y = verts[b * 3 + 1] - ay, e1z = verts[b * 3 + 2] - az;
  const e2x = verts[c * 3] - ax, e2y = verts[c * 3 + 1] - ay, e2z = verts[c * 3 + 2] - az;
  const e3x = verts[d * 3] - ax, e3y = verts[d * 3 + 1] - ay, e3z = verts[d * 3 + 2] - az;
  return (
    e1x * (e2y * e3z - e2z * e3y) -
    e1y * (e2x * e3z - e2z * e3x) +
    e1z * (e2x * e3y - e2y * e3x)
  ) / 6.0;
}

// Build a razor-smooth layered radial-ring tetrahedral mesh for axisymmetric shapes ('dome', 'cylinder').
// Eliminates cube-grid sawtooth silhouettes completely -> glossy sculpted pudding & tower profiles!
function generateRadialTetraMesh(shape, params) {
  const isDome = shape === 'dome';
  const H = params.height;
  const nY = isDome ? 6 : 8;      // vertical layers (0..nY)
  const nA = isDome ? 20 : 18;    // angular segments (20 = exact 2x per flute for 10 scalloped lobes!)
  const nR = isDome ? 3 : 2;      // concentric radial rings (isotropic chunky tets on wide dome!)

  const verts = [];
  const isBoundary = [];
  const ringIdx = (j, r, a) => {
    // r == 0 is center axis spine
    if (r === 0) return j * (1 + nR * nA);
    return j * (1 + nR * nA) + 1 + (r - 1) * nA + (a % nA);
  };

  for (let j = 0; j <= nY; j++) {
    const t = j / nY;
    const y = t * H;
    // Compute exact sculpted outer radius profile with smooth rounded top & bottom fillets
    let baseR;
    if (isDome) {
      const rB = params.radiusBottom;
      const rT = params.radiusTop;
      baseR = rB + (rT - rB) * Math.pow(t, 0.88);
      // Plump rounded shoulder bevel at top & slight fillet at bottom
      if (t > 0.82) {
        const u = (t - 0.82) / 0.18;
        baseR *= Math.sqrt(Math.max(0.18, 1.0 - u * u * 0.48));
      } else if (t < 0.08) {
        const u = (0.08 - t) / 0.08;
        baseR *= (1.0 - u * u * 0.06);
      }
    } else {
      baseR = params.radius;
      if (t > 0.86) {
        const u = (t - 0.86) / 0.14;
        baseR *= Math.sqrt(Math.max(0.28, 1.0 - u * u * 0.42));
      } else if (t < 0.10) {
        const u = (0.10 - t) / 0.10;
        baseR *= (1.0 - u * u * 0.08);
      }
    }

    // Center axis vertex
    verts.push(0, y, 0);
    isBoundary.push(j === 0 || j === nY ? 1 : 0);

    for (let r = 1; r <= nR; r++) {
      const frac = r / nR;
      for (let a = 0; a < nA; a++) {
        const ang = (a / nA) * Math.PI * 2.0;
        let flute = 1.0;
        if (isDome && r === nR) {
          const fm = smoothstep(0.05, 0.20, t) * (1.0 - smoothstep(0.75, 0.94, t));
          flute = 1.0 + 0.036 * Math.cos(10.0 * ang) * fm;
        } else if (isDome) {
          flute = 1.0 + 0.012 * Math.cos(10.0 * ang);
        }
        const rad = baseR * frac * flute;
        verts.push(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
        isBoundary.push(j === 0 || j === nY || r === nR ? 1 : 0);
      }
    }
  }

  // Helper: 100% conforming Dompierre 3-tet prism split (shared quad diagonals match globally by vertex ID!)
  const tets = [];
  const pushTet = (a, b, c, d) => {
    if (tetSignedVol(verts, a, b, c, d) < 0) tets.push(a, c, b, d);
    else tets.push(a, b, c, d);
  };
  const splitPrism = (a0, b0, c0, a1, b1, c1) => {
    // Choose base triad containing the minimum vertex ID of the prism, rotating cyclic order
    let bot = [a0, b0, c0];
    let top = [a1, b1, c1];
    const minAll = Math.min(a0, b0, c0, a1, b1, c1);
    if (top.includes(minAll)) {
      // Flip prism upside down (reverses triangle order to keep orientation positive)
      bot = [a1, c1, b1];
      top = [a0, c0, b0];
    }
    while (bot[0] !== minAll) {
      bot = [bot[1], bot[2], bot[0]];
      top = [top[1], top[2], top[0]];
    }
    const [p0, p1, p2] = bot;
    const [q0, q1, q2] = top;
    // Split opposite quad (p1, p2, q2, q1) consistently by comparing min vertex ID of each diagonal
    if (Math.min(p1, q2) < Math.min(p2, q1)) {
      pushTet(p0, p1, p2, q2);
      pushTet(p0, p1, q2, q1);
      pushTet(p0, q1, q2, q0);
    } else {
      pushTet(p0, p1, p2, q1);
      pushTet(p0, p2, q2, q1);
      pushTet(p0, q1, q2, q0);
    }
  };

  for (let j = 0; j < nY; j++) {
    const c0 = ringIdx(j, 0, 0);
    const c1 = ringIdx(j + 1, 0, 0);
    for (let a = 0; a < nA; a++) {
      const aNext = (a + 1) % nA;
      // Inner pie wedge (center -> ring 1)
      const i0a = ringIdx(j, 1, a);
      const i0b = ringIdx(j, 1, aNext);
      const i1a = ringIdx(j + 1, 1, a);
      const i1b = ringIdx(j + 1, 1, aNext);
      splitPrism(c0, i0b, i0a, c1, i1b, i1a);

      // Outer annular rings (r -> r+1)
      for (let r = 1; r < nR; r++) {
        const p00 = ringIdx(j, r, a);
        const p01 = ringIdx(j, r, aNext);
        const p10 = ringIdx(j, r + 1, a);
        const p11 = ringIdx(j, r + 1, aNext);
        const q00 = ringIdx(j + 1, r, a);
        const q01 = ringIdx(j + 1, r, aNext);
        const q10 = ringIdx(j + 1, r + 1, a);
        const q11 = ringIdx(j + 1, r + 1, aNext);
        // Consistent quad diagonal along vertical axis so top/bottom annular faces conform 100%!
        if ((a + r) % 2 === 0) {
          splitPrism(p00, p01, p11, q00, q01, q11);
          splitPrism(p00, p11, p10, q00, q11, q10);
        } else {
          splitPrism(p00, p01, p10, q00, q01, q10);
          splitPrism(p01, p11, p10, q01, q11, q10);
        }
      }
    }
  }

  return {
    positions: new Float32Array(verts),
    tets: new Int32Array(tets),
    vertexCount: verts.length / 3,
    tetCount: tets.length / 4,
    isBoundary: new Uint8Array(isBoundary),
  };
}

// Build a glass-smooth structured rounded-bevel cube tetrahedral mesh (zero jagged SDF clipping!).
// Uses exact alternating 5-tet parity on a regular grid with analytic rounded-box corner projection.
function generateRoundedCubeTetraMesh(params) {
  const hx = params.halfW;
  const hy = params.height * 0.5;
  const hz = params.halfD;
  const b = params.bevel ?? 0.16;
  const nx = 6, ny = 5, nz = 6;
  const verts = [];
  const isBoundary = [];
  const id = (i, j, k) => (k * (ny + 1) + j) * (nx + 1) + i;

  for (let k = 0; k <= nz; k++) {
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        // Start in [-hx..hx], [-hy..hy], [-hz..hz]
        let x = (i / nx * 2 - 1) * hx;
        let y = (j / ny * 2 - 1) * hy;
        let z = (k / nz * 2 - 1) * hz;

        // Smooth exact rounded-box mapping (pulls corners onto sphere of radius `b` while keeping flat faces!)
        const ix = hx - b;
        const iy = hy - b;
        const iz = hz - b;
        const cx = clamp(x, -ix, ix);
        const cy = clamp(y, -iy, iy);
        const cz = clamp(z, -iz, iz);
        const dx = x - cx, dy = y - cy, dz = z - cz;
        const dLen = Math.hypot(dx, dy, dz);
        if (dLen > 1e-6) {
          // Map box corner distance smoothly to rounded sphere radius `b`
          const maxC = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
          const targetR = maxC; // preserves flat outer planes while curving edges/corners cleanly!
          const scale = targetR / dLen;
          x = cx + dx * scale;
          y = cy + dy * scale;
          z = cz + dz * scale;
        }

        // Shift so base sits flush at y = 0
        verts.push(x, y + hy, z);
        isBoundary.push(i === 0 || i === nx || j === 0 || j === ny || k === 0 || k === nz ? 1 : 0);
      }
    }
  }

  const tets = [];
  const pushTet = (a, b2, c, d) => {
    if (tetSignedVol(verts, a, b2, c, d) < 0) tets.push(a, c, b2, d);
    else tets.push(a, b2, c, d);
  };

  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const c000 = id(i, j, k);
        const c100 = id(i + 1, j, k);
        const c010 = id(i, j + 1, k);
        const c110 = id(i + 1, j + 1, k);
        const c001 = id(i, j, k + 1);
        const c101 = id(i + 1, j, k + 1);
        const c011 = id(i, j + 1, k + 1);
        const c111 = id(i + 1, j + 1, k + 1);
        if ((i + j + k) % 2 === 0) {
          pushTet(c000, c100, c010, c001);
          pushTet(c100, c110, c010, c111);
          pushTet(c010, c001, c111, c011);
          pushTet(c100, c001, c101, c111);
          pushTet(c100, c010, c001, c111);
        } else {
          pushTet(c100, c110, c000, c101);
          pushTet(c000, c010, c110, c011);
          pushTet(c000, c001, c101, c011);
          pushTet(c110, c101, c111, c011);
          pushTet(c000, c110, c101, c011);
        }
      }
    }
  }

  // Ensure bottom sits exactly at y = 0
  let minY = Infinity;
  for (let i = 0; i < verts.length / 3; i++) minY = Math.min(minY, verts[i * 3 + 1]);
  for (let i = 0; i < verts.length / 3; i++) verts[i * 3 + 1] -= minY;

  return {
    positions: new Float32Array(verts),
    tets: new Int32Array(tets),
    vertexCount: verts.length / 3,
    tetCount: tets.length / 4,
    isBoundary: new Uint8Array(isBoundary),
  };
}

export function generateTetraMesh(shape, params, spacing = 0.24) {
  if (shape === 'dome' || shape === 'cylinder') {
    return generateRadialTetraMesh(shape, params);
  }
  if (shape === 'cube') {
    return generateRoundedCubeTetraMesh(params);
  }
  // Determine tight bounding box for rounded bevel cube
  let maxR = 1.0, H = 1.0;
  if (shape === 'dome') {
    maxR = Math.max(params.radiusBottom, params.radiusTop) * 1.12;
    H = params.height;
  } else if (shape === 'cube') {
    maxR = Math.max(params.halfW, params.halfD) + 0.08;
    H = params.height;
  } else {
    maxR = params.radius + 0.08;
    H = params.height;
  }

  const nx = Math.max(4, Math.ceil((maxR * 2.1) / spacing));
  const ny = Math.max(4, Math.ceil((H * 1.06) / spacing));
  const nz = Math.max(4, Math.ceil((maxR * 2.1) / spacing));

  const dx = (maxR * 2.08) / nx;
  const dy = H / ny;
  const dz = (maxR * 2.08) / nz;
  const ox = -maxR * 1.04;
  const oy = 0.0;
  const oz = -maxR * 1.04;

  const rawVerts = [];
  const gridIdx = new Int32Array((nx + 1) * (ny + 1) * (nz + 1)).fill(-1);
  const gId = (i, j, k) => (k * (ny + 1) + j) * (nx + 1) + i;

  const getVert = (i, j, k) => {
    const idx = gId(i, j, k);
    let v = gridIdx[idx];
    if (v === -1) {
      v = rawVerts.length / 3;
      rawVerts.push(ox + i * dx, oy + j * dy, oz + k * dz);
      gridIdx[idx] = v;
    }
    return v;
  };

  // Alternating 5-tet parity subdivision of cubes -> isotropic, zero directional bias
  const rawTets = [];
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const c000 = [i, j, k];
        const c100 = [i + 1, j, k];
        const c010 = [i, j + 1, k];
        const c110 = [i + 1, j + 1, k];
        const c001 = [i, j, k + 1];
        const c101 = [i + 1, j, k + 1];
        const c011 = [i, j + 1, k + 1];
        const c111 = [i + 1, j + 1, k + 1];

        let cellTets;
        if ((i + j + k) % 2 === 0) {
          cellTets = [
            [c000, c100, c010, c001],
            [c100, c110, c010, c111],
            [c010, c001, c111, c011],
            [c100, c001, c101, c111],
            [c100, c010, c001, c111],
          ];
        } else {
          cellTets = [
            [c100, c110, c000, c101],
            [c000, c010, c110, c011],
            [c000, c001, c101, c011],
            [c110, c101, c111, c011],
            [c000, c110, c101, c011],
          ];
        }

        for (const t of cellTets) {
          let cx = 0, cy = 0, cz = 0;
          for (const corner of t) {
            cx += ox + corner[0] * dx;
            cy += oy + corner[1] * dy;
            cz += oz + corner[2] * dz;
          }
          cx *= 0.25; cy *= 0.25; cz *= 0.25;
          const sdf = evalShapeSDF(shape, cx, cy, cz, params);
          // Include tets strictly inside or barely grazing the surface
          if (sdf <= spacing * 0.14) {
            const ids = t.map((c) => getVert(c[0], c[1], c[2]));
            rawTets.push(ids[0], ids[1], ids[2], ids[3]);
          }
        }
      }
    }
  }

  // Ensure positive orientation on every tet
  const tetCount = rawTets.length / 4;
  for (let t = 0; t < tetCount; t++) {
    const a = rawTets[t * 4], b = rawTets[t * 4 + 1], c = rawTets[t * 4 + 2], d = rawTets[t * 4 + 3];
    if (tetSignedVol(rawVerts, a, b, c, d) < 0) {
      rawTets[t * 4 + 1] = c;
      rawTets[t * 4 + 2] = b;
    }
  }

  // Detect boundary faces & boundary vertices
  const faceMap = new Map();
  const faceLocal = [
    [1, 3, 2], // opposite 0 (outward CCW)
    [0, 2, 3], // opposite 1
    [0, 3, 1], // opposite 2
    [0, 1, 2], // opposite 3 -> check winding below
  ];
  // Compute consistent outward CCW winding by testing dot(n, v_opp - v_0) < 0
  const canonFaceKey = (a, b, c) => {
    let x = a, y = b, z = c;
    if (x > y) { const t = x; x = y; y = t; }
    if (y > z) { const t = y; y = z; z = t; }
    if (x > y) { const t = x; x = y; y = t; }
    return `${x}_${y}_${z}`;
  };

  for (let t = 0; t < tetCount; t++) {
    const v = [rawTets[t * 4], rawTets[t * 4 + 1], rawTets[t * 4 + 2], rawTets[t * 4 + 3]];
    const triples = [
      [v[1], v[2], v[3], v[0]],
      [v[0], v[3], v[2], v[1]],
      [v[0], v[1], v[3], v[2]],
      [v[0], v[2], v[1], v[3]],
    ];
    for (let lf = 0; lf < 4; lf++) {
      let [a, b, c, opp] = triples[lf];
      // Verify outward orientation
      const ax = rawVerts[a * 3], ay = rawVerts[a * 3 + 1], az = rawVerts[a * 3 + 2];
      const e1x = rawVerts[b * 3] - ax, e1y = rawVerts[b * 3 + 1] - ay, e1z = rawVerts[b * 3 + 2] - az;
      const e2x = rawVerts[c * 3] - ax, e2y = rawVerts[c * 3 + 1] - ay, e2z = rawVerts[c * 3 + 2] - az;
      const nxv = e1y * e2z - e1z * e2y;
      const nyv = e1z * e2x - e1x * e2z;
      const nzv = e1x * e2y - e1y * e2x;
      const opx = rawVerts[opp * 3] - ax, opy = rawVerts[opp * 3 + 1] - ay, opz = rawVerts[opp * 3 + 2] - az;
      if (nxv * opx + nyv * opy + nzv * opz > 0) {
        const tmp = b; b = c; c = tmp;
      }
      const key = canonFaceKey(a, b, c);
      const entry = faceMap.get(key);
      if (entry) entry.count++;
      else faceMap.set(key, { count: 1, a, b, c });
    }
  }

  const vCount = rawVerts.length / 3;
  const isBoundary = new Uint8Array(vCount);
  const bNeighbors = Array.from({ length: vCount }, () => new Set());
  for (const f of faceMap.values()) {
    if (f.count === 1) {
      isBoundary[f.a] = 1;
      isBoundary[f.b] = 1;
      isBoundary[f.c] = 1;
      bNeighbors[f.a].add(f.b); bNeighbors[f.a].add(f.c);
      bNeighbors[f.b].add(f.a); bNeighbors[f.b].add(f.c);
      bNeighbors[f.c].add(f.a); bNeighbors[f.c].add(f.b);
    }
  }

  // Build vertex -> tet adjacency for volume-guarded smoothing
  const vertTets = Array.from({ length: vCount }, () => []);
  const restVolsInit = new Float64Array(tetCount);
  for (let t = 0; t < tetCount; t++) {
    const a = rawTets[t * 4], b = rawTets[t * 4 + 1], c = rawTets[t * 4 + 2], d = rawTets[t * 4 + 3];
    vertTets[a].push(t); vertTets[b].push(t); vertTets[c].push(t); vertTets[d].push(t);
    restVolsInit[t] = tetSignedVol(rawVerts, a, b, c, d);
  }

  // Smooth & snap boundary vertices onto exact SDF zero-isosurface (preserving positive tet volume!)
  const tryMoveVert = (vi, tx, ty, tz) => {
    const ox0 = rawVerts[vi * 3], oy0 = rawVerts[vi * 3 + 1], oz0 = rawVerts[vi * 3 + 2];
    const tList = vertTets[vi];
    let alpha = 1.0;
    for (let iter = 0; iter < 5; iter++) {
      rawVerts[vi * 3] = ox0 + (tx - ox0) * alpha;
      rawVerts[vi * 3 + 1] = Math.max(0.0, oy0 + (ty - oy0) * alpha);
      rawVerts[vi * 3 + 2] = oz0 + (tz - oz0) * alpha;
      let ok = true;
      for (let ti = 0; ti < tList.length; ti++) {
        const t = tList[ti];
        const v = tetSignedVol(rawVerts, rawTets[t * 4], rawTets[t * 4 + 1], rawTets[t * 4 + 2], rawTets[t * 4 + 3]);
        if (v < restVolsInit[t] * 0.25) {
          ok = false;
          break;
        }
      }
      if (ok) return;
      alpha *= 0.5;
    }
    rawVerts[vi * 3] = ox0;
    rawVerts[vi * 3 + 1] = oy0;
    rawVerts[vi * 3 + 2] = oz0;
  };

  for (let pass = 0; pass < 8; pass++) {
    // 1. Tangential smoothing of boundary vertices
    const targets = new Float32Array(vCount * 3);
    for (let vi = 0; vi < vCount; vi++) {
      if (!isBoundary[vi] || bNeighbors[vi].size === 0) continue;
      let sx = 0, sy = 0, sz = 0;
      for (const nb of bNeighbors[vi]) {
        sx += rawVerts[nb * 3]; sy += rawVerts[nb * 3 + 1]; sz += rawVerts[nb * 3 + 2];
      }
      const inv = 1 / bNeighbors[vi].size;
      sx *= inv; sy *= inv; sz *= inv;
      const px = rawVerts[vi * 3], py = rawVerts[vi * 3 + 1], pz = rawVerts[vi * 3 + 2];
      const blend = 0.50;
      targets[vi * 3] = px + (sx - px) * blend;
      targets[vi * 3 + 1] = py + (sy - py) * blend;
      targets[vi * 3 + 2] = pz + (sz - pz) * blend;
    }
    for (let vi = 0; vi < vCount; vi++) {
      if (!isBoundary[vi]) continue;
      let tx = targets[vi * 3], ty = targets[vi * 3 + 1], tz = targets[vi * 3 + 2];
      // Project onto exact SDF surface
      for (let s = 0; s < 3; s++) {
        const d = evalShapeSDF(shape, tx, ty, tz, params);
        const [gx, gy, gz] = sdfGradient(shape, tx, ty, tz, params);
        tx -= gx * d * 0.92;
        ty -= gy * d * 0.92;
        tz -= gz * d * 0.92;
      }
      tryMoveVert(vi, tx, ty, tz);
    }
  }

  // Ensure lowest vertex sits exactly at y = 0
  let minY = Infinity;
  for (let i = 0; i < vCount; i++) minY = Math.min(minY, rawVerts[i * 3 + 1]);
  for (let i = 0; i < vCount; i++) rawVerts[i * 3 + 1] -= minY;

  return {
    positions: new Float32Array(rawVerts),
    tets: new Int32Array(rawTets),
    vertexCount: vCount,
    tetCount,
    isBoundary,
  };
}
