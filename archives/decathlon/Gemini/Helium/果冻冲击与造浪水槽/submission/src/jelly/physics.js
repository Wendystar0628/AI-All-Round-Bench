// 3D Volumetric Neo-Hookean XPBD Soft-Body Solver with Genuine Stress-Based Topological Fracture
// - Discretized into isotropic tetrahedra (NO pre-cut pieces!)
// - Exact volume preservation via coupled deviatoric + hydrostatic Neo-Hookean XPBD constraints
// - Cohesive shared-face stress fracture (Cauchy normal tension + shear traction -> Griffith damage)
// - Dynamic vertex-fan BFS splitting creates independent wobbling fragments with zero re-welding
// - Full two-way rigid ball coupling, ball-ball, tabletop Coulomb friction, and jelly-jelly/fragment collisions

import { clamp } from '../core/math.js';
import { generateTetraMesh } from './meshGen.js';

const GRAVITY = -9.81;
const TABLE_HALF_X = 4.65;
const TABLE_HALF_Z = 2.65;

// Invert 3x3 column-major matrix stored in flat array
function invert3x3(m, out, off) {
  const a00 = m[0], a01 = m[3], a02 = m[6];
  const a10 = m[1], a11 = m[4], a12 = m[7];
  const a20 = m[2], a21 = m[5], a22 = m[8];

  const c00 = a11 * a22 - a12 * a21;
  const c01 = -(a10 * a22 - a12 * a20);
  const c02 = a10 * a21 - a11 * a20;
  const det = a00 * c00 + a01 * c01 + a02 * c02;
  if (Math.abs(det) < 1e-10) {
    out[off] = 1; out[off + 1] = 0; out[off + 2] = 0;
    out[off + 3] = 0; out[off + 4] = 1; out[off + 5] = 0;
    out[off + 6] = 0; out[off + 7] = 0; out[off + 8] = 1;
    return 0;
  }
  const invD = 1.0 / det;
  // Column-major result
  out[off + 0] = c00 * invD;
  out[off + 3] = (a02 * a21 - a01 * a22) * invD;
  out[off + 6] = (a01 * a12 - a02 * a11) * invD;

  out[off + 1] = c01 * invD;
  out[off + 4] = (a00 * a22 - a02 * a20) * invD;
  out[off + 7] = (a02 * a10 - a00 * a12) * invD;

  out[off + 2] = c02 * invD;
  out[off + 5] = (a01 * a20 - a00 * a21) * invD;
  out[off + 8] = (a00 * a11 - a01 * a10) * invD;
  return det;
}

export class JellyBody {
  constructor(cfg) {
    this.id = cfg.id;
    this.name = cfg.name;
    this.shape = cfg.shape;
    this.color = cfg.color;           // RGB absorption tint [r, g, b]
    this.scatterColor = cfg.scatterColor || cfg.color;
    this.stiffnessMul = cfg.stiffnessMul ?? 1.0; // relative base stiffness
    this.toughnessMul = cfg.toughnessMul ?? 1.0; // relative base toughness
    this.density = cfg.density ?? 950;           // kg/m^3 (realistic gelatin)
    this.dampingMul = cfg.dampingMul ?? 1.0;
    this.origin = [...cfg.origin];
    this.canFracture = cfg.canFracture !== false;

    const mesh = generateTetraMesh(cfg.shape, cfg.shapeParams, cfg.spacing ?? 0.25);

    // Pre-allocate generous capacity for vertex duplication during dynamic cracking
    const maxVerts = mesh.vertexCount + Math.min(3600, mesh.tetCount * 3);
    this.maxVerts = maxVerts;
    this.vCount = mesh.vertexCount;
    this.baseVCount = mesh.vertexCount;
    this.tetCount = mesh.tetCount;

    this.pos = new Float64Array(maxVerts * 3);
    this.prevPos = new Float64Array(maxVerts * 3);
    this.vel = new Float64Array(maxVerts * 3);
    this.restPos = new Float64Array(maxVerts * 3);
    this.invMass = new Float64Array(maxVerts);
    this.compId = new Int32Array(maxVerts);
    this.isSurfaceVert = new Uint8Array(maxVerts);
    this.birthAge = new Float32Array(maxVerts); // seconds since split clone
    this.vertDamage = new Float32Array(maxVerts); // visual crazing near cracks
    this.normals = new Float32Array(maxVerts * 3);

    this.tets = new Int32Array(mesh.tets);
    this.invDm = new Float64Array(this.tetCount * 9);
    this.restVol = new Float64Array(this.tetCount);
    this.tetStress = new Float32Array(this.tetCount);

    for (let i = 0; i < this.vCount; i++) {
      const rx = mesh.positions[i * 3];
      const ry = mesh.positions[i * 3 + 1];
      const rz = mesh.positions[i * 3 + 2];
      this.restPos[i * 3] = rx;
      this.restPos[i * 3 + 1] = ry;
      this.restPos[i * 3 + 2] = rz;
      this.pos[i * 3] = rx + this.origin[0];
      this.pos[i * 3 + 1] = ry + this.origin[1];
      this.pos[i * 3 + 2] = rz + this.origin[2];
      this.prevPos[i * 3] = this.pos[i * 3];
      this.prevPos[i * 3 + 1] = this.pos[i * 3 + 1];
      this.prevPos[i * 3 + 2] = this.pos[i * 3 + 2];
      this.isSurfaceVert[i] = mesh.isBoundary[i];
      this.birthAge[i] = 10.0;
    }

    // Build rest inverse shape matrices, rest volumes, and lumped vertex masses
    const vMass = new Float64Array(maxVerts);
    const dm = new Float64Array(9);
    for (let t = 0; t < this.tetCount; t++) {
      const a = this.tets[t * 4];
      const b = this.tets[t * 4 + 1];
      const c = this.tets[t * 4 + 2];
      const d = this.tets[t * 4 + 3];
      dm[0] = this.restPos[b * 3] - this.restPos[a * 3];
      dm[1] = this.restPos[b * 3 + 1] - this.restPos[a * 3 + 1];
      dm[2] = this.restPos[b * 3 + 2] - this.restPos[a * 3 + 2];
      dm[3] = this.restPos[c * 3] - this.restPos[a * 3];
      dm[4] = this.restPos[c * 3 + 1] - this.restPos[a * 3 + 1];
      dm[5] = this.restPos[c * 3 + 2] - this.restPos[a * 3 + 2];
      dm[6] = this.restPos[d * 3] - this.restPos[a * 3];
      dm[7] = this.restPos[d * 3 + 1] - this.restPos[a * 3 + 1];
      dm[8] = this.restPos[d * 3 + 2] - this.restPos[a * 3 + 2];
      const det = invert3x3(dm, this.invDm, t * 9);
      const vol = Math.max(1e-6, Math.abs(det) / 6.0);
      this.restVol[t] = vol;
      const m4 = (vol * this.density) * 0.25;
      vMass[a] += m4; vMass[b] += m4; vMass[c] += m4; vMass[d] += m4;
    }
    this.totalMass = 0;
    for (let i = 0; i < this.vCount; i++) {
      this.totalMass += vMass[i];
      this.invMass[i] = vMass[i] > 1e-6 ? 1.0 / vMass[i] : 0;
    }

    // Build interior cohesive faces & exterior surface render triangles
    this.vertTets = Array.from({ length: maxVerts }, () => []);
    for (let t = 0; t < this.tetCount; t++) {
      for (let k = 0; k < 4; k++) {
        this.vertTets[this.tets[t * 4 + k]].push(t);
      }
    }

    // Each tet has 4 local faces: [1,2,3], [0,3,2], [0,1,3], [0,2,1]
    this.tetFaces = new Int32Array(this.tetCount * 4).fill(-1);
    this.interiorFaces = []; // { id, tetA, tetB, lfA, lfB, a, b, c, damage, broken, lastStress }
    this.surfaceTris = [];   // { tet, lf, a, b, c, isFracture }
    this.brokenCount = 0;
    this.componentCount = 1;
    this.nextCompId = 1;
    this.crackEnergy = 0;
    this.crackPlanes = []; // emergent { px, py, pz, nx, ny, nz } nucleated by live peak stress (rest-space!)

    // Temporary map for finding shared faces
    const fMap = new Map();
    const canonKey = (x, y, z) => {
      if (x > y) { const t = x; x = y; y = t; }
      if (y > z) { const t = y; y = z; z = t; }
      if (x > y) { const t = x; x = y; y = t; }
      return `${x}_${y}_${z}`;
    };

    for (let t = 0; t < this.tetCount; t++) {
      const v0 = this.tets[t * 4], v1 = this.tets[t * 4 + 1], v2 = this.tets[t * 4 + 2], v3 = this.tets[t * 4 + 3];
      const triples = [
        [v1, v2, v3, v0],
        [v0, v3, v2, v1],
        [v0, v1, v3, v2],
        [v0, v2, v1, v3],
      ];
      for (let lf = 0; lf < 4; lf++) {
        let [a, b, c, opp] = triples[lf];
        // Orient CCW outward relative to tet `t`
        const ax = this.restPos[a * 3], ay = this.restPos[a * 3 + 1], az = this.restPos[a * 3 + 2];
        const e1x = this.restPos[b * 3] - ax, e1y = this.restPos[b * 3 + 1] - ay, e1z = this.restPos[b * 3 + 2] - az;
        const e2x = this.restPos[c * 3] - ax, e2y = this.restPos[c * 3 + 1] - ay, e2z = this.restPos[c * 3 + 2] - az;
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;
        const ox = this.restPos[opp * 3] - ax, oy = this.restPos[opp * 3 + 1] - ay, oz = this.restPos[opp * 3 + 2] - az;
        if (nx * ox + ny * oy + nz * oz > 0) {
          const tmp = b; b = c; c = tmp;
        }
        const key = canonKey(a, b, c);
        const prev = fMap.get(key);
        if (prev) {
          const fid = this.interiorFaces.length;
          const face = {
            id: fid,
            tetA: prev.tet,
            lfA: prev.lf,
            tetB: t,
            lfB: lf,
            a: prev.a, b: prev.b, c: prev.c,
            aB: a, bB: b, cB: c,
            damage: 0,
            broken: false,
            lastStress: 0,
          };
          this.interiorFaces.push(face);
          this.tetFaces[prev.tet * 4 + prev.lf] = fid;
          this.tetFaces[t * 4 + lf] = fid;
          fMap.delete(key);
        } else {
          fMap.set(key, { tet: t, lf, a, b, c });
        }
      }
    }

    // Remaining entries in fMap are true exterior boundary triangles
    for (const rem of fMap.values()) {
      this.surfaceTris.push({
        tet: rem.tet,
        lf: rem.lf,
        a: rem.a, b: rem.b, c: rem.c,
        isFracture: 0,
      });
    }

    // Allocate reusable render mesh arrays (sized generously for dynamic cracks!)
    // We render surface triangles with per-triangle vertices for fracture faces (sharp wet highlight!)
    // and smooth normals on intact exterior faces.
    this.maxRenderTris = this.surfaceTris.length + this.interiorFaces.length * 2;
    this.renderDirty = true;
    this.updateNormals();
  }

  getTetFaceVerts(tet, lf) {
    const v0 = this.tets[tet * 4];
    const v1 = this.tets[tet * 4 + 1];
    const v2 = this.tets[tet * 4 + 2];
    const v3 = this.tets[tet * 4 + 3];
    if (lf === 0) return [v1, v2, v3];
    if (lf === 1) return [v0, v3, v2];
    if (lf === 2) return [v0, v1, v3];
    return [v0, v2, v1];
  }

  getCenterAndHeight() {
    let cx = 0, cy = 0, cz = 0, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < this.vCount; i++) {
      const y = this.pos[i * 3 + 1];
      cx += this.pos[i * 3];
      cy += y;
      cz += this.pos[i * 3 + 2];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const inv = 1 / Math.max(1, this.vCount);
    return { x: cx * inv, y: cy * inv, z: cz * inv, minY, maxY };
  }

  getCurrentTotalVolume() {
    let vol = 0;
    for (let t = 0; t < this.tetCount; t++) {
      const a = this.tets[t * 4], b = this.tets[t * 4 + 1], c = this.tets[t * 4 + 2], d = this.tets[t * 4 + 3];
      const ax = this.pos[a * 3], ay = this.pos[a * 3 + 1], az = this.pos[a * 3 + 2];
      const e1x = this.pos[b * 3] - ax, e1y = this.pos[b * 3 + 1] - ay, e1z = this.pos[b * 3 + 2] - az;
      const e2x = this.pos[c * 3] - ax, e2y = this.pos[c * 3 + 1] - ay, e2z = this.pos[c * 3 + 2] - az;
      const e3x = this.pos[d * 3] - ax, e3y = this.pos[d * 3 + 1] - ay, e3z = this.pos[d * 3 + 2] - az;
      vol += (
        e1x * (e2y * e3z - e2z * e3y) -
        e1y * (e2x * e3z - e2z * e3x) +
        e1z * (e2x * e3y - e2y * e3x)
      ) / 6.0;
    }
    return vol;
  }

  getRestTotalVolume() {
    let v = 0;
    for (let t = 0; t < this.tetCount; t++) v += this.restVol[t];
    return v;
  }

  // Split vertex `vi` across broken interior face adjacency via BFS over tet fan
  _splitVertexAlongBrokenFaces(vi, tetA, tetB) {
    const fan = this.vertTets[vi];
    if (fan.length <= 1) return;

    const n = fan.length;
    const tetToLocal = new Map();
    for (let i = 0; i < n; i++) tetToLocal.set(fan[i], i);

    const visited = new Uint8Array(n);
    const components = [];

    for (let s = 0; s < n; s++) {
      if (visited[s]) continue;
      const comp = [];
      const queue = [s];
      visited[s] = 1;
      while (queue.length > 0) {
        const curIdx = queue.pop();
        const t = fan[curIdx];
        comp.push(t);
        for (let lf = 0; lf < 4; lf++) {
          const fid = this.tetFaces[t * 4 + lf];
          if (fid < 0) continue;
          const face = this.interiorFaces[fid];
          if (face.broken) continue;
          const nbTet = face.tetA === t ? face.tetB : face.tetA;
          const nbLocal = tetToLocal.get(nbTet);
          if (nbLocal !== undefined && !visited[nbLocal]) {
            visited[nbLocal] = 1;
            queue.push(nbLocal);
          }
        }
      }
      components.push(comp);
    }

    if (components.length <= 1) return; // Still connected around this vertex

    // Preserve component 0 on original `vi`; clone new vertices for additional components
    const totalMassOld = this.invMass[vi] > 0 ? 1.0 / this.invMass[vi] : 0;
    const compMass = components.map((comp) => {
      let m = 0;
      for (let i = 0; i < comp.length; i++) m += this.restVol[comp[i]] * this.density * 0.25;
      return Math.max(1e-5, m);
    });
    const sumM = compMass.reduce((a, b) => a + b, 0) || 1;

    // Keep original vertex for comp[0]
    this.vertTets[vi] = components[0];
    this.invMass[vi] = 1.0 / Math.max(1e-4, totalMassOld * (compMass[0] / sumM));
    this.isSurfaceVert[vi] = 1;

    for (let ci = 1; ci < components.length; ci++) {
      if (this.vCount >= this.maxVerts) break;
      const nv = this.vCount++;
      this.pos[nv * 3] = this.pos[vi * 3];
      this.pos[nv * 3 + 1] = this.pos[vi * 3 + 1];
      this.pos[nv * 3 + 2] = this.pos[vi * 3 + 2];
      this.prevPos[nv * 3] = this.prevPos[vi * 3];
      this.prevPos[nv * 3 + 1] = this.prevPos[vi * 3 + 1];
      this.prevPos[nv * 3 + 2] = this.prevPos[vi * 3 + 2];
      this.vel[nv * 3] = this.vel[vi * 3];
      this.vel[nv * 3 + 1] = this.vel[vi * 3 + 1];
      this.vel[nv * 3 + 2] = this.vel[vi * 3 + 2];
      this.restPos[nv * 3] = this.restPos[vi * 3];
      this.restPos[nv * 3 + 1] = this.restPos[vi * 3 + 1];
      this.restPos[nv * 3 + 2] = this.restPos[vi * 3 + 2];
      this.invMass[nv] = 1.0 / Math.max(1e-4, totalMassOld * (compMass[ci] / sumM));
      this.compId[nv] = this.compId[vi];
      this.isSurfaceVert[nv] = 1;
      this.birthAge[nv] = 0.0;
      this.vertDamage[nv] = 1.0;

      const comp = components[ci];
      this.vertTets[nv] = comp;
      for (let i = 0; i < comp.length; i++) {
        const t = comp[i];
        // Update tet vertex index
        for (let k = 0; k < 4; k++) {
          if (this.tets[t * 4 + k] === vi) this.tets[t * 4 + k] = nv;
        }
        // Update any surface tri or interior face referencing (t, vi)
        for (let lf = 0; lf < 4; lf++) {
          const fid = this.tetFaces[t * 4 + lf];
          if (fid >= 0) {
            const f = this.interiorFaces[fid];
            if (f.tetA === t) {
              if (f.a === vi) f.a = nv;
              if (f.b === vi) f.b = nv;
              if (f.c === vi) f.c = nv;
            } else if (f.tetB === t) {
              if (f.aB === vi) f.aB = nv;
              if (f.bB === vi) f.bB = nv;
              if (f.cB === vi) f.cB = nv;
            }
          }
        }
      }
      // Update existing exterior surface triangles referencing those tets
      for (let si = 0; si < this.surfaceTris.length; si++) {
        const st = this.surfaceTris[si];
        if (comp.includes(st.tet)) {
          if (st.a === vi) st.a = nv;
          if (st.b === vi) st.b = nv;
          if (st.c === vi) st.c = nv;
        }
      }
    }
  }

  _recomputeConnectedComponents() {
    // Label vertices by unbroken-face-connected tet components for self/fragment collision
    const visitedTet = new Int32Array(this.tetCount).fill(-1);
    let compCount = 0;
    const queue = [];
    for (let s = 0; s < this.tetCount; s++) {
      if (visitedTet[s] !== -1) continue;
      const cid = this.nextCompId++;
      compCount++;
      visitedTet[s] = cid;
      queue.length = 0;
      queue.push(s);
      while (queue.length > 0) {
        const t = queue.pop();
        for (let k = 0; k < 4; k++) {
          this.compId[this.tets[t * 4 + k]] = cid;
        }
        for (let lf = 0; lf < 4; lf++) {
          const fid = this.tetFaces[t * 4 + lf];
          if (fid < 0) continue;
          const f = this.interiorFaces[fid];
          if (f.broken) continue;
          const nb = f.tetA === t ? f.tetB : f.tetA;
          if (visitedTet[nb] === -1) {
            visitedTet[nb] = cid;
            queue.push(nb);
          }
        }
      }
    }
    this.componentCount = compCount;
  }

  breakFace(face, world, normalDir) {
    if (face.broken) return;
    face.broken = true;
    face.damage = 1.0;
    face.breakNx = normalDir[0];
    face.breakNy = normalDir[1];
    face.breakNz = normalDir[2];
    this.brokenCount++;
    // Record emergent primary fracture plane in REST space (strictly from the first peak-stress cracks!)
    if (this.crackPlanes.length < 2) {
      const rp = this.restPos;
      const cx = (rp[face.a * 3] + rp[face.b * 3] + rp[face.c * 3]) / 3;
      const cy = (rp[face.a * 3 + 1] + rp[face.b * 3 + 1] + rp[face.c * 3 + 1]) / 3;
      const cz = (rp[face.a * 3 + 2] + rp[face.b * 3 + 2] + rp[face.c * 3 + 2]) / 3;
      // Compute rest-space face normal so curved/deformed cleavage stays consistent
      const e1x = rp[face.b * 3] - rp[face.a * 3], e1y = rp[face.b * 3 + 1] - rp[face.a * 3 + 1], e1z = rp[face.b * 3 + 2] - rp[face.a * 3 + 2];
      const e2x = rp[face.c * 3] - rp[face.a * 3], e2y = rp[face.c * 3 + 1] - rp[face.a * 3 + 1], e2z = rp[face.c * 3 + 2] - rp[face.a * 3 + 2];
      let rnx = e1y * e2z - e1z * e2y;
      let rny = e1z * e2x - e1x * e2z;
      let rnz = e1x * e2y - e1y * e2x;
      const rl = Math.hypot(rnx, rny, rnz) || 1;
      rnx /= rl; rny /= rl; rnz /= rl;
      // Only register a secondary plane if reasonably oblique to the first plane
      const distinct = this.crackPlanes.every((pl) => Math.abs(pl.nx * rnx + pl.ny * rny + pl.nz * rnz) < 0.65);
      if (distinct && (this.crackPlanes.length === 0 || this.brokenCount > 90)) {
        this.crackPlanes.push({ px: cx, py: cy, pz: cz, nx: rnx, ny: rny, nz: rnz });
      }
    }

    // Collect the 3 vertices on this shared face before splitting
    const vertsToSplit = [face.a, face.b, face.c];
    for (let i = 0; i < 3; i++) {
      this._splitVertexAlongBrokenFaces(vertsToSplit[i], face.tetA, face.tetB);
    }

    // Re-orient and expose BOTH newly separated sides as crisp glossy fracture triangles
    const ensureOutwardAndAdd = (tet, lf, a, b, c) => {
      // Find opposite vertex in `tet`
      let opp = -1;
      for (let k = 0; k < 4; k++) {
        const vv = this.tets[tet * 4 + k];
        if (vv !== a && vv !== b && vv !== c) { opp = vv; break; }
      }
      if (opp >= 0) {
        const ax = this.restPos[a * 3], ay = this.restPos[a * 3 + 1], az = this.restPos[a * 3 + 2];
        const e1x = this.restPos[b * 3] - ax, e1y = this.restPos[b * 3 + 1] - ay, e1z = this.restPos[b * 3 + 2] - az;
        const e2x = this.restPos[c * 3] - ax, e2y = this.restPos[c * 3 + 1] - ay, e2z = this.restPos[c * 3 + 2] - az;
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;
        const ox = this.restPos[opp * 3] - ax, oy = this.restPos[opp * 3 + 1] - ay, oz = this.restPos[opp * 3 + 2] - az;
        if (nx * ox + ny * oy + nz * oz > 0) {
          const tmp = b; b = c; c = tmp;
        }
      }
      this.surfaceTris.push({ tet, lf, a, b, c, isFracture: 1 });
    };

    ensureOutwardAndAdd(face.tetA, face.lfA, face.a, face.b, face.c);
    ensureOutwardAndAdd(face.tetB, face.lfB, face.aB, face.bB, face.cB);

    // Energy-releasing crack opening recoil so torn elastic fragments visibly separate & wobble apart!
    const sepPairs = [[face.a, face.aB], [face.b, face.bB], [face.c, face.cB]];
    for (const [va, vb] of sepPairs) {
      if (va !== vb) {
        // Equal-and-opposite elastic energy release recoil separates the two massive cleaved halves cleanly!
        const push = 1.15;
        this.vel[va * 3] -= normalDir[0] * push;
        this.vel[va * 3 + 1] -= normalDir[1] * push;
        this.vel[va * 3 + 2] -= normalDir[2] * push;
        this.vel[vb * 3] += normalDir[0] * push;
        this.vel[vb * 3 + 1] += normalDir[1] * push;
        this.vel[vb * 3 + 2] += normalDir[2] * push;
        this.vertDamage[va] = 1.0;
        this.vertDamage[vb] = 1.0;
      }
    }

    // Spawn 2 tiny translucent jelly flecks along the tearing seam
    if (world) {
      const fx = (this.pos[face.a * 3] + this.pos[face.b * 3] + this.pos[face.c * 3]) / 3;
      const fy = (this.pos[face.a * 3 + 1] + this.pos[face.b * 3 + 1] + this.pos[face.c * 3 + 1]) / 3;
      const fz = (this.pos[face.a * 3 + 2] + this.pos[face.b * 3 + 2] + this.pos[face.c * 3 + 2]) / 3;
      const vx = (this.vel[face.a * 3] + this.vel[face.b * 3] + this.vel[face.c * 3]) / 3;
      const vy = (this.vel[face.a * 3 + 1] + this.vel[face.b * 3 + 1] + this.vel[face.c * 3 + 1]) / 3;
      const vz = (this.vel[face.a * 3 + 2] + this.vel[face.b * 3 + 2] + this.vel[face.c * 3 + 2]) / 3;
      world.spawnFleck(fx, fy, fz, vx, vy, vz, normalDir, this.color);
    }

    this.renderDirty = true;
  }

  updateNormals() {
    this.normals.fill(0, 0, this.vCount * 3);
    for (let i = 0; i < this.surfaceTris.length; i++) {
      const tri = this.surfaceTris[i];
      if (tri.isFracture) continue; // fracture faces use crisp flat/faceted shading in buildRenderBuffers
      const a = tri.a, b = tri.b, c = tri.c;
      const ax = this.pos[a * 3], ay = this.pos[a * 3 + 1], az = this.pos[a * 3 + 2];
      const e1x = this.pos[b * 3] - ax, e1y = this.pos[b * 3 + 1] - ay, e1z = this.pos[b * 3 + 2] - az;
      const e2x = this.pos[c * 3] - ax, e2y = this.pos[c * 3 + 1] - ay, e2z = this.pos[c * 3 + 2] - az;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      this.normals[a * 3] += nx; this.normals[a * 3 + 1] += ny; this.normals[a * 3 + 2] += nz;
      this.normals[b * 3] += nx; this.normals[b * 3 + 1] += ny; this.normals[b * 3 + 2] += nz;
      this.normals[c * 3] += nx; this.normals[c * 3 + 1] += ny; this.normals[c * 3 + 2] += nz;
    }
    for (let i = 0; i < this.vCount; i++) {
      const nx = this.normals[i * 3], ny = this.normals[i * 3 + 1], nz = this.normals[i * 3 + 2];
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-6) {
        this.normals[i * 3] = nx / len;
        this.normals[i * 3 + 1] = ny / len;
        this.normals[i * 3 + 2] = nz / len;
      } else {
        this.normals[i * 3 + 1] = 1;
      }
    }
  }
}

export class RigidBall {
  constructor(cfg) {
    this.id = cfg.id;
    this.radius = cfg.radius;
    this.mass = cfg.mass;
    this.invMass = cfg.mass > 0 ? 1 / cfg.mass : 0;
    this.material = cfg.material || 'brass'; // 'brass' | 'iron' | 'granite' | 'chrome'
    this.pos = new Float64Array(cfg.pos);
    this.vel = new Float64Array(cfg.vel || [0, 0, 0]);
    this.angVel = new Float64Array([0, 0, 0]);
    this.quat = new Float64Array([0, 0, 0, 1]);
    this.restitution = cfg.restitution ?? 0.36;
    this.active = cfg.active !== false;
    this.inContactJelly = new Map();
    this.peakJellyForce = 0;
  }

  integrateRotation(dt) {
    const wx = this.angVel[0], wy = this.angVel[1], wz = this.angVel[2];
    const qx = this.quat[0], qy = this.quat[1], qz = this.quat[2], qw = this.quat[3];
    const hdt = 0.5 * dt;
    this.quat[0] = qx + hdt * (wx * qw + wy * qz - wz * qy);
    this.quat[1] = qy + hdt * (wy * qw + wz * qx - wx * qz);
    this.quat[2] = qz + hdt * (wz * qw + wx * qy - wy * qx);
    this.quat[3] = qw + hdt * (-wx * qx - wy * qy - wz * qz);
    const len = Math.hypot(this.quat[0], this.quat[1], this.quat[2], this.quat[3]) || 1;
    this.quat[0] /= len; this.quat[1] /= len; this.quat[2] /= len; this.quat[3] /= len;
  }
}

export class JellyWorld {
  constructor(sound = null) {
    this.sound = sound;
    this.jellies = [];
    this.balls = [];
    this.flecks = []; // { x,y,z, vx,vy,vz, r, color, life, maxLife }
    this.maxFlecks = 160;
    this.simTime = 0;
    this.rngState = 987654321;

    // Global adjustable parameters
    this.params = {
      stiffness: 1.0,  // 0.25 .. 2.60
      toughness: 1.0,  // 0.25 .. 2.60
      damping: 0.28,   // 0.05 .. 1.00
      ballMass: 14.0,  // kg
      ballHeight: 2.45 // m
    };

    // Event counters for telemetry / testing / sound
    this.events = {
      impacts: 0,
      cracks: 0,
      rebounds: 0,
    };

    // Reusable scratch matrices for zero-GC stepping
    this._F = new Float64Array(9);
    this._P = new Float64Array(9);
    this._g1 = new Float64Array(3);
    this._g2 = new Float64Array(3);
    this._g3 = new Float64Array(3);
    this._g0 = new Float64Array(3);
    this._tetSigma = []; // reused per jelly when fracturing
  }

  _rand() {
    let s = (this.rngState = (this.rngState + 0x6D2B79F5) >>> 0);
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  spawnFleck(x, y, z, vx, vy, vz, normalDir, color) {
    // Emit delicate sparse droplets (not confetti!) every few newly torn faces
    if ((this._fleckGate = ((this._fleckGate || 0) + 1)) % 7 !== 0) return;
    if (this.flecks.length >= 42) this.flecks.shift();
    const s1 = (this._rand() - 0.5) * 2.0;
    const s2 = this._rand() * 1.25;
    const s3 = (this._rand() - 0.5) * 2.0;
    this.flecks.push({
      x: x + normalDir[0] * (this._rand() - 0.5) * 0.05,
      y: Math.max(0.025, y + this._rand() * 0.03),
      z: z + normalDir[2] * (this._rand() - 0.5) * 0.05,
      vx: vx * 0.55 + s1,
      vy: Math.max(0.2, vy * 0.4 + s2),
      vz: vz * 0.55 + s3,
      r: 0.014 + this._rand() * 0.016,
      color,
      life: 0,
      maxLife: 2.2 + this._rand() * 1.4,
    });
  }

  resetStage() {
    this.jellies = [];
    this.balls = [];
    this.flecks = [];
    this.simTime = 0;
    this.rngState = 987654321;
    this._fleckGate = 0;
    this.events.impacts = 0;
    this.events.cracks = 0;
    this.events.rebounds = 0;

    // Three distinct molded gelatin specimens on the laboratory plinth
    // 1. Center Hero: Ruby-Raspberry Fluted Molded Dome (medium firmness & toughness)
    this.jellies.push(new JellyBody({
      id: 'hero',
      name: '树莓花瓣冻',
      shape: 'dome',
      shapeParams: { radiusBottom: 0.90, radiusTop: 0.64, height: 1.08 },
      spacing: 0.21,
      color: [0.92, 0.10, 0.22],
      scatterColor: [1.0, 0.25, 0.34],
      stiffnessMul: 1.0,
      toughnessMul: 1.0,
      dampingMul: 0.85,
      density: 920,
      origin: [0.0, 0.0, 0.0],
    }));

    // 2. Left Specimen: Amber-Mango Rounded Cube (firmer & tougher — resists cracking!)
    this.jellies.push(new JellyBody({
      id: 'amber',
      name: '芒果方砖冻',
      shape: 'cube',
      shapeParams: { halfW: 0.60, height: 0.92, halfD: 0.60, bevel: 0.16 },
      spacing: 0.21,
      color: [0.96, 0.52, 0.04],
      scatterColor: [1.0, 0.72, 0.16],
      stiffnessMul: 1.55,
      toughnessMul: 1.75,
      dampingMul: 1.0,
      density: 980,
      origin: [-2.18, 0.0, -0.22],
    }));

    // 3. Right Specimen: Mint-Emerald Tall Cylinder (softer & springier — wobbly!)
    this.jellies.push(new JellyBody({
      id: 'mint',
      name: '青柠高筒冻',
      shape: 'cylinder',
      shapeParams: { radius: 0.50, height: 1.24, bevel: 0.14 },
      spacing: 0.21,
      color: [0.04, 0.72, 0.44],
      scatterColor: [0.18, 0.94, 0.62],
      stiffnessMul: 0.70,
      toughnessMul: 1.15,
      dampingMul: 0.72,
      density: 880,
      origin: [2.12, 0.0, -0.05],
    }));

    // Resting prop ball on far front-left for scale & secondary chain-reaction target
    this.balls.push(new RigidBall({
      id: 'prop-chrome',
      radius: 0.24,
      mass: 6.5,
      material: 'chrome',
      pos: [-1.15, 0.24, 1.32],
      vel: [0, 0, 0],
      restitution: 0.52,
    }));

    this._tetSigma = this.jellies.map((j) => new Float32Array(j.tetCount * 6));
  }

  addBall(cfg) {
    // Keep ball count within renderer buffer capacity (prune oldest dropped ball, keep resting chrome prop at idx 0!)
    if (this.balls.length >= 24) {
      this.balls.splice(1, 1);
    }
    const b = new RigidBall(cfg);
    this.balls.push(b);
    return b;
  }

  step(dt, substeps = 12) {
    if (dt <= 0) return;
    const h = dt / substeps;
    const dampBase = this.params.damping;
    let totalBrokenThisStep = 0;

    for (let s = 0; s < substeps; s++) {
      this.simTime += h;

      // 1. Predict jelly vertex positions under gravity + light velocity damping
      for (let ji = 0; ji < this.jellies.length; ji++) {
        const j = this.jellies[ji];
        const damp = Math.exp(-dampBase * j.dampingMul * 0.48 * h);
        const pos = j.pos, prev = j.prevPos, vel = j.vel;
        for (let i = 0; i < j.vCount; i++) {
          const i3 = i * 3;
          prev[i3] = pos[i3];
          prev[i3 + 1] = pos[i3 + 1];
          prev[i3 + 2] = pos[i3 + 2];
          vel[i3] *= damp;
          vel[i3 + 1] = vel[i3 + 1] * damp + GRAVITY * h;
          vel[i3 + 2] *= damp;
          pos[i3] += vel[i3] * h;
          pos[i3 + 1] += vel[i3 + 1] * h;
          pos[i3 + 2] += vel[i3 + 2] * h;
          if (j.birthAge[i] < 1.0) j.birthAge[i] += h;
        }
      }

      // 2. Predict rigid ball positions
      for (let bi = 0; bi < this.balls.length; bi++) {
        const b = this.balls[bi];
        if (!b.active) continue;
        b.vel[1] += GRAVITY * h;
        b.vel[0] *= Math.exp(-0.08 * h);
        b.vel[2] *= Math.exp(-0.08 * h);
        b.pos[0] += b.vel[0] * h;
        b.pos[1] += b.vel[1] * h;
        b.pos[2] += b.vel[2] * h;
        b.integrateRotation(h);
      }

      // 3. Neo-Hookean XPBD constraints (deviatoric + hydrostatic volume preservation)
      const invH2 = 1.0 / (h * h);
      const F = this._F;
      for (let ji = 0; ji < this.jellies.length; ji++) {
        const j = this.jellies[ji];
        // Tuned gelatin shear modulus (~6.4 kPa * stiffness) -> dramatic juicy 32-44% squash & bulge!
        const mu = 6400.0 * this.params.stiffness * j.stiffnessMul;
        const lambda = mu * 26.0; // strong bulk modulus -> constant volume!
        const gamma = 1.0 + mu / lambda;

        const pos = j.pos, invMass = j.invMass, tets = j.tets, invDm = j.invDm, rVol = j.restVol;
        for (let t = 0; t < j.tetCount; t++) {
          const i0 = tets[t * 4], i1 = tets[t * 4 + 1], i2 = tets[t * 4 + 2], i3 = tets[t * 4 + 3];
          const w0 = invMass[i0], w1 = invMass[i1], w2 = invMass[i2], w3 = invMass[i3];
          const p0x = pos[i0 * 3], p0y = pos[i0 * 3 + 1], p0z = pos[i0 * 3 + 2];
          const d0x = pos[i1 * 3] - p0x, d0y = pos[i1 * 3 + 1] - p0y, d0z = pos[i1 * 3 + 2] - p0z;
          const d1x = pos[i2 * 3] - p0x, d1y = pos[i2 * 3 + 1] - p0y, d1z = pos[i2 * 3 + 2] - p0z;
          const d2x = pos[i3 * 3] - p0x, d2y = pos[i3 * 3 + 1] - p0y, d2z = pos[i3 * 3 + 2] - p0z;

          const o = t * 9;
          const b00 = invDm[o], b10 = invDm[o + 1], b20 = invDm[o + 2];
          const b01 = invDm[o + 3], b11 = invDm[o + 4], b21 = invDm[o + 5];
          const b02 = invDm[o + 6], b12 = invDm[o + 7], b22 = invDm[o + 8];

          // F = D_s * D_m^-1 (columns f0, f1, f2)
          const f0x = d0x * b00 + d1x * b10 + d2x * b20;
          const f0y = d0y * b00 + d1y * b10 + d2y * b20;
          const f0z = d0z * b00 + d1z * b10 + d2z * b20;
          const f1x = d0x * b01 + d1x * b11 + d2x * b21;
          const f1y = d0y * b01 + d1y * b11 + d2y * b21;
          const f1z = d0z * b01 + d1z * b11 + d2z * b21;
          const f2x = d0x * b02 + d1x * b12 + d2x * b22;
          const f2y = d0y * b02 + d1y * b12 + d2y * b22;
          const f2z = d0z * b02 + d1z * b12 + d2z * b22;

          const vol = rVol[t];

          // --- Deviatoric constraint: C_D = sqrt(tr(F^T F)) ---
          const r2 = f0x * f0x + f0y * f0y + f0z * f0z +
                     f1x * f1x + f1y * f1y + f1z * f1z +
                     f2x * f2x + f2y * f2y + f2z * f2z;
          const CD = Math.sqrt(Math.max(1e-8, r2));
          const invCD = 1.0 / CD;
          // dC_D / dF = F / C_D; gradient wrt x_1,x_2,x_3 = (F/C_D) * B^T
          const g1x = (f0x * b00 + f1x * b01 + f2x * b02) * invCD;
          const g1y = (f0y * b00 + f1y * b01 + f2y * b02) * invCD;
          const g1z = (f0z * b00 + f1z * b01 + f2z * b02) * invCD;
          const g2x = (f0x * b10 + f1x * b11 + f2x * b12) * invCD;
          const g2y = (f0y * b10 + f1y * b11 + f2y * b12) * invCD;
          const g2z = (f0z * b10 + f1z * b11 + f2z * b12) * invCD;
          const g3x = (f0x * b20 + f1x * b21 + f2x * b22) * invCD;
          const g3y = (f0y * b20 + f1y * b21 + f2y * b22) * invCD;
          const g3z = (f0z * b20 + f1z * b21 + f2z * b22) * invCD;
          const g0x = -(g1x + g2x + g3x);
          const g0y = -(g1y + g2y + g3y);
          const g0z = -(g1z + g2z + g3z);

          const wSumD = w0 * (g0x * g0x + g0y * g0y + g0z * g0z) +
                        w1 * (g1x * g1x + g1y * g1y + g1z * g1z) +
                        w2 * (g2x * g2x + g2y * g2y + g2z * g2z) +
                        w3 * (g3x * g3x + g3y * g3y + g3z * g3z);
          const alphaD = invH2 / (mu * vol);
          const dLamD = -CD / (wSumD + alphaD);

          pos[i0 * 3] += w0 * dLamD * g0x; pos[i0 * 3 + 1] += w0 * dLamD * g0y; pos[i0 * 3 + 2] += w0 * dLamD * g0z;
          pos[i1 * 3] += w1 * dLamD * g1x; pos[i1 * 3 + 1] += w1 * dLamD * g1y; pos[i1 * 3 + 2] += w1 * dLamD * g1z;
          pos[i2 * 3] += w2 * dLamD * g2x; pos[i2 * 3 + 1] += w2 * dLamD * g2y; pos[i2 * 3 + 2] += w2 * dLamD * g2z;
          pos[i3 * 3] += w3 * dLamD * g3x; pos[i3 * 3 + 1] += w3 * dLamD * g3y; pos[i3 * 3 + 2] += w3 * dLamD * g3z;

          // --- Hydrostatic volume constraint: C_H = det(F) - gamma ---
          // Recompute F with updated positions for maximum stability
          const np0x = pos[i0 * 3], np0y = pos[i0 * 3 + 1], np0z = pos[i0 * 3 + 2];
          const nd0x = pos[i1 * 3] - np0x, nd0y = pos[i1 * 3 + 1] - np0y, nd0z = pos[i1 * 3 + 2] - np0z;
          const nd1x = pos[i2 * 3] - np0x, nd1y = pos[i2 * 3 + 1] - np0y, nd1z = pos[i2 * 3 + 2] - np0z;
          const nd2x = pos[i3 * 3] - np0x, nd2y = pos[i3 * 3 + 1] - np0y, nd2z = pos[i3 * 3 + 2] - np0z;

          const nf0x = nd0x * b00 + nd1x * b10 + nd2x * b20;
          const nf0y = nd0y * b00 + nd1y * b10 + nd2y * b20;
          const nf0z = nd0z * b00 + nd1z * b10 + nd2z * b20;
          const nf1x = nd0x * b01 + nd1x * b11 + nd2x * b21;
          const nf1y = nd0y * b01 + nd1y * b11 + nd2y * b21;
          const nf1z = nd0z * b01 + nd1z * b11 + nd2z * b21;
          const nf2x = nd0x * b02 + nd1x * b12 + nd2x * b22;
          const nf2y = nd0y * b02 + nd1y * b12 + nd2y * b22;
          const nf2z = nd0z * b02 + nd1z * b12 + nd2z * b22;

          // Cofactors of F: [f1xf2, f2xf0, f0xf1]
          const c0x = nf1y * nf2z - nf1z * nf2y;
          const c0y = nf1z * nf2x - nf1x * nf2z;
          const c0z = nf1x * nf2y - nf1y * nf2x;
          const c1x = nf2y * nf0z - nf2z * nf0y;
          const c1y = nf2z * nf0x - nf2x * nf0z;
          const c1z = nf2x * nf0y - nf2y * nf0x;
          const c2x = nf0y * nf1z - nf0z * nf1y;
          const c2y = nf0z * nf1x - nf0x * nf1z;
          const c2z = nf0x * nf1y - nf0y * nf1x;

          const detF = nf0x * c0x + nf0y * c0y + nf0z * c0z;
          const CH = detF - gamma;

          const h1x = c0x * b00 + c1x * b01 + c2x * b02;
          const h1y = c0y * b00 + c1y * b01 + c2y * b02;
          const h1z = c0z * b00 + c1z * b01 + c2z * b02;
          const h2x = c0x * b10 + c1x * b11 + c2x * b12;
          const h2y = c0y * b10 + c1y * b11 + c2y * b12;
          const h2z = c0z * b10 + c1z * b11 + c2z * b12;
          const h3x = c0x * b20 + c1x * b21 + c2x * b22;
          const h3y = c0y * b20 + c1y * b21 + c2y * b22;
          const h3z = c0z * b20 + c1z * b21 + c2z * b22;
          const h0x = -(h1x + h2x + h3x);
          const h0y = -(h1y + h2y + h3y);
          const h0z = -(h1z + h2z + h3z);

          const wSumH = w0 * (h0x * h0x + h0y * h0y + h0z * h0z) +
                        w1 * (h1x * h1x + h1y * h1y + h1z * h1z) +
                        w2 * (h2x * h2x + h2y * h2y + h2z * h2z) +
                        w3 * (h3x * h3x + h3y * h3y + h3z * h3z);
          const alphaH = invH2 / (lambda * vol);
          const safeLamH = -CH / (wSumH + alphaH);

          pos[i0 * 3] += w0 * safeLamH * h0x; pos[i0 * 3 + 1] += w0 * safeLamH * h0y; pos[i0 * 3 + 2] += w0 * safeLamH * h0z;
          pos[i1 * 3] += w1 * safeLamH * h1x; pos[i1 * 3 + 1] += w1 * safeLamH * h1y; pos[i1 * 3 + 2] += w1 * safeLamH * h1z;
          pos[i2 * 3] += w2 * safeLamH * h2x; pos[i2 * 3 + 1] += w2 * safeLamH * h2y; pos[i2 * 3 + 2] += w2 * safeLamH * h2z;
          pos[i3 * 3] += w3 * safeLamH * h3x; pos[i3 * 3 + 1] += w3 * safeLamH * h3y; pos[i3 * 3 + 2] += w3 * safeLamH * h3z;
        }
      }

      // 4. Collisions: Ball <-> Jelly (vertices + surface edge midpoints), Ball <-> Ball, Tabletop, Jelly <-> Jelly
      this._solveCollisions(h);

      // 5. Update velocities from XPBD position corrections + gentle internal strain damping
      for (let ji = 0; ji < this.jellies.length; ji++) {
        const j = this.jellies[ji];
        const pos = j.pos, prev = j.prevPos, vel = j.vel;
        const invH = 1.0 / h;
        const maxSpeed = 24.0;
        for (let i = 0; i < j.vCount; i++) {
          const i3 = i * 3;
          let vx = (pos[i3] - prev[i3]) * invH;
          let vy = (pos[i3 + 1] - prev[i3 + 1]) * invH;
          let vz = (pos[i3 + 2] - prev[i3 + 2]) * invH;
          const sp2 = vx * vx + vy * vy + vz * vz;
          if (sp2 > maxSpeed * maxSpeed) {
            const sc = maxSpeed / Math.sqrt(sp2);
            vx *= sc; vy *= sc; vz *= sc;
            pos[i3] = prev[i3] + vx * h;
            pos[i3 + 1] = prev[i3 + 1] + vy * h;
            pos[i3 + 2] = prev[i3 + 2] + vz * h;
          }
          vel[i3] = vx;
          vel[i3 + 1] = vy;
          vel[i3 + 2] = vz;
        }
      }

      // 6. Velocity-level damping inside each tet (Rayleigh-like viscous gelatin feel)
      for (let ji = 0; ji < this.jellies.length; ji++) {
        const j = this.jellies[ji];
        const relDamp = clamp(dampBase * j.dampingMul * 2.4 * h, 0, 0.25);
        const vel = j.vel, tets = j.tets;
        for (let t = 0; t < j.tetCount; t++) {
          const a = tets[t * 4] * 3, b = tets[t * 4 + 1] * 3, c = tets[t * 4 + 2] * 3, d = tets[t * 4 + 3] * 3;
          const mx = (vel[a] + vel[b] + vel[c] + vel[d]) * 0.25;
          const my = (vel[a + 1] + vel[b + 1] + vel[c + 1] + vel[d + 1]) * 0.25;
          const mz = (vel[a + 2] + vel[b + 2] + vel[c + 2] + vel[d + 2]) * 0.25;
          vel[a] += (mx - vel[a]) * relDamp; vel[a + 1] += (my - vel[a + 1]) * relDamp; vel[a + 2] += (mz - vel[a + 2]) * relDamp;
          vel[b] += (mx - vel[b]) * relDamp; vel[b + 1] += (my - vel[b + 1]) * relDamp; vel[b + 2] += (mz - vel[b + 2]) * relDamp;
          vel[c] += (mx - vel[c]) * relDamp; vel[c + 1] += (my - vel[c + 1]) * relDamp; vel[c + 2] += (mz - vel[c + 2]) * relDamp;
          vel[d] += (mx - vel[d]) * relDamp; vel[d + 1] += (my - vel[d + 1]) * relDamp; vel[d + 2] += (mz - vel[d + 2]) * relDamp;
        }
      }

      // 7. Genuine Material Fracture Check (every 2nd substep for performance & clean crack front propagation!)
      if (s % 2 === 1) {
        totalBrokenThisStep += this._evaluateFracture(h * 2);
      }
    }

    // Update tiny gelatin flecks
    for (let i = this.flecks.length - 1; i >= 0; i--) {
      const f = this.flecks[i];
      f.life += dt;
      if (f.life >= f.maxLife) {
        this.flecks.splice(i, 1);
        continue;
      }
      f.vy += GRAVITY * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      if (f.y < f.r) {
        f.y = f.r;
        f.vy = -f.vy * 0.42;
        f.vx *= 0.84;
        f.vz *= 0.84;
      }
    }

    // Update smooth normals once per render frame
    for (let ji = 0; ji < this.jellies.length; ji++) {
      this.jellies[ji].updateNormals();
    }

    if (totalBrokenThisStep > 0 && this.sound) {
      this.sound.playJellyCrack(Math.min(1, 0.35 + totalBrokenThisStep * 0.08));
    }
  }

  _solveCollisions(h) {
    // Ball <-> Tabletop
    for (let bi = 0; bi < this.balls.length; bi++) {
      const b = this.balls[bi];
      if (!b.active) continue;
      if (b.pos[1] < b.radius && Math.abs(b.pos[0]) < TABLE_HALF_X + 0.5 && Math.abs(b.pos[2]) < TABLE_HALF_Z + 0.5) {
        b.pos[1] = b.radius;
        if (b.vel[1] < -0.35) {
          const hit = Math.min(1, Math.abs(b.vel[1]) / 8.0);
          b.vel[1] = -b.vel[1] * b.restitution;
          if (this.sound && hit > 0.08) this.sound.playBallClack(hit, b.material !== 'granite');
        } else {
          b.vel[1] = 0;
        }
        // Rolling friction & angular coupling
        b.vel[0] *= Math.exp(-0.65 * h);
        b.vel[2] *= Math.exp(-0.65 * h);
        b.angVel[2] = -b.vel[0] / b.radius;
        b.angVel[0] = b.vel[2] / b.radius;
      }
      // Catch far drop-offs softly below stage floor so nothing goes NaN
      if (b.pos[1] < -6.0) {
        b.vel[0] = b.vel[1] = b.vel[2] = 0;
        b.active = false;
      }
    }

    // Ball <-> Ball
    for (let i = 0; i < this.balls.length; i++) {
      const a = this.balls[i];
      if (!a.active) continue;
      for (let k = i + 1; k < this.balls.length; k++) {
        const b = this.balls[k];
        if (!b.active) continue;
        const dx = b.pos[0] - a.pos[0];
        const dy = b.pos[1] - a.pos[1];
        const dz = b.pos[2] - a.pos[2];
        const dist = Math.hypot(dx, dy, dz);
        const minD = a.radius + b.radius;
        if (dist < minD && dist > 1e-6) {
          const nx = dx / dist, ny = dy / dist, nz = dz / dist;
          const pen = minD - dist;
          const wSum = a.invMass + b.invMass;
          const sa = a.invMass / wSum, sb = b.invMass / wSum;
          a.pos[0] -= nx * pen * sa; a.pos[1] -= ny * pen * sa; a.pos[2] -= nz * pen * sa;
          b.pos[0] += nx * pen * sb; b.pos[1] += ny * pen * sb; b.pos[2] += nz * pen * sb;

          const rvx = b.vel[0] - a.vel[0], rvy = b.vel[1] - a.vel[1], rvz = b.vel[2] - a.vel[2];
          const vn = rvx * nx + rvy * ny + rvz * nz;
          if (vn < 0) {
            const e = Math.min(a.restitution, b.restitution) + 0.15;
            const imp = -(1 + e) * vn / wSum;
            a.vel[0] -= imp * a.invMass * nx; a.vel[1] -= imp * a.invMass * ny; a.vel[2] -= imp * a.invMass * nz;
            b.vel[0] += imp * b.invMass * nx; b.vel[1] += imp * b.invMass * ny; b.vel[2] += imp * b.invMass * nz;
            if (this.sound && -vn > 0.6) this.sound.playBallClack(Math.min(1, -vn / 8), true);
          }
        }
      }
    }

    // Ball <-> Jelly (two-way positional + surface-edge midpoint push for smooth wrapping!)
    for (let bi = 0; bi < this.balls.length; bi++) {
      const b = this.balls[bi];
      if (!b.active) continue;
      const bx = b.pos[0], by = b.pos[1], bz = b.pos[2];
      const R = b.radius + 0.015;
      const wB = b.invMass;

      for (let ji = 0; ji < this.jellies.length; ji++) {
        const j = this.jellies[ji];
        const pos = j.pos, prev = j.prevPos, invMass = j.invMass;
        let hitCount = 0;
        let avgNx = 0, avgNy = 0, avgNz = 0;

        // 1. Vertex contacts
        for (let vi = 0; vi < j.vCount; vi++) {
          const i3 = vi * 3;
          const dx = pos[i3] - bx, dy = pos[i3 + 1] - by, dz = pos[i3 + 2] - bz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < R * R && d2 > 1e-10) {
            const d = Math.sqrt(d2);
            const nx = dx / d, ny = dy / d, nz = dz / d;
            const pen = R - d;
            const wV = invMass[vi];
            const wSum = wV + wB;
            const pushV = pen * (wV / wSum);
            const pushB = pen * (wB / wSum);
            pos[i3] += nx * pushV; pos[i3 + 1] += ny * pushV; pos[i3 + 2] += nz * pushV;
            b.pos[0] -= nx * pushB; b.pos[1] -= ny * pushB; b.pos[2] -= nz * pushB;

            // Update ball velocity cleanly from impulse reaction (scaled gently for multi-vertex contacts!)
            const bPushVel = pushB / h;
            b.vel[0] -= nx * bPushVel * 0.24;
            b.vel[1] -= ny * bPushVel * 0.26;
            b.vel[2] -= nz * bPushVel * 0.24;

            // Subtle tangential grip/rolling friction (divided cleanly across multi-vertex contact patch!)
            const vvx = (pos[i3] - prev[i3]) / h - b.vel[0];
            const vvy = (pos[i3 + 1] - prev[i3 + 1]) / h - b.vel[1];
            const vvz = (pos[i3 + 2] - prev[i3 + 2]) / h - b.vel[2];
            const vn = vvx * nx + vvy * ny + vvz * nz;
            const tx = vvx - vn * nx, ty = vvy - vn * ny, tz = vvz - vn * nz;
            const muF = 0.04;
            pos[i3] -= tx * h * muF * (wV / wSum);
            pos[i3 + 1] -= ty * h * muF * (wV / wSum);
            pos[i3 + 2] -= tz * h * muF * (wV / wSum);
            b.vel[0] += tx * 0.018 * (wB / wSum);
            b.vel[2] += tz * 0.018 * (wB / wSum);

            hitCount++;
            avgNx += nx; avgNy += ny; avgNz += nz;
          }
        }

        // 2. Surface triangle centroid/midpoint contacts (prevents ball slipping between vertices on very soft jelly!)
        for (let si = 0; si < j.surfaceTris.length; si++) {
          const tri = j.surfaceTris[si];
          const a3 = tri.a * 3, b3 = tri.b * 3, c3 = tri.c * 3;
          const mx = (pos[a3] + pos[b3] + pos[c3]) / 3;
          const my = (pos[a3 + 1] + pos[b3 + 1] + pos[c3 + 1]) / 3;
          const mz = (pos[a3 + 2] + pos[b3 + 2] + pos[c3 + 2]) / 3;
          const dx = mx - b.pos[0], dy = my - b.pos[1], dz = mz - b.pos[2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < (R * 0.96) * (R * 0.96) && d2 > 1e-10) {
            const d = Math.sqrt(d2);
            const nx = dx / d, ny = dy / d, nz = dz / d;
            const pen = (R * 0.96 - d) * 0.72;
            const wAvg = (invMass[tri.a] + invMass[tri.b] + invMass[tri.c]) / 3;
            const wSum = wAvg + wB;
            const pushT = pen * (wAvg / wSum);
            const pushB = pen * (wB / wSum);
            pos[a3] += nx * pushT; pos[a3 + 1] += ny * pushT; pos[a3 + 2] += nz * pushT;
            pos[b3] += nx * pushT; pos[b3 + 1] += ny * pushT; pos[b3 + 2] += nz * pushT;
            pos[c3] += nx * pushT; pos[c3 + 1] += ny * pushT; pos[c3 + 2] += nz * pushT;
            b.pos[0] -= nx * pushB; b.pos[1] -= ny * pushB; b.pos[2] -= nz * pushB;
            const bv = pushB / h * 0.35;
            b.vel[0] -= nx * bv; b.vel[1] -= ny * bv; b.vel[2] -= nz * bv;
            hitCount++;
          }
        }

        const wasContact = b.inContactJelly.get(j.id) || false;
        if (hitCount > 0 && !wasContact) {
          const speed = Math.hypot(b.vel[0], b.vel[1], b.vel[2]);
          if (speed > 1.3) {
            this.events.impacts++;
            if (this.sound) this.sound.playJellyImpact(Math.min(1, speed / 7.5), this.params.stiffness * j.stiffnessMul);
          }
        } else if (hitCount === 0 && wasContact && b.vel[1] > 0.65) {
          this.events.rebounds++;
          if (this.sound) this.sound.playJellyRebound(Math.min(1, b.vel[1] / 5.5), this.params.stiffness * j.stiffnessMul);
        }
        b.inContactJelly.set(j.id, hitCount > 0);
        void avgNx; void avgNy; void avgNz;
      }
    }

    // Jelly vertex <-> Tabletop with realistic wet-gelatin Coulomb friction (allows sliding + tipping!)
    for (let ji = 0; ji < this.jellies.length; ji++) {
      const j = this.jellies[ji];
      const pos = j.pos, prev = j.prevPos;
      for (let i = 0; i < j.vCount; i++) {
        const i3 = i * 3;
        if (pos[i3 + 1] < 0.0 && Math.abs(pos[i3]) < TABLE_HALF_X + 0.1 && Math.abs(pos[i3 + 2]) < TABLE_HALF_Z + 0.1) {
          const pen = -pos[i3 + 1];
          pos[i3 + 1] = 0.0;
          const dx = pos[i3] - prev[i3];
          const dz = pos[i3 + 2] - prev[i3 + 2];
          const slide = Math.hypot(dx, dz);
          // Physically time-step-scaled wet-gelatin Coulomb friction (no substep superglue!)
          const mu = 0.14;
          if (slide > 1e-7) {
            const red = Math.min(slide, pen * mu * 1.4 + slide * clamp(0.9 * h, 0, 0.02)) / slide;
            pos[i3] -= dx * red;
            pos[i3 + 2] -= dz * red;
          }
        }
        // Soft invisible containment rim so fragments don't vanish completely off stage
        if (pos[i3] < -TABLE_HALF_X) { pos[i3] = -TABLE_HALF_X; prev[i3] = pos[i3] + (pos[i3] - prev[i3]) * 0.3; }
        if (pos[i3] > TABLE_HALF_X) { pos[i3] = TABLE_HALF_X; prev[i3] = pos[i3] + (pos[i3] - prev[i3]) * 0.3; }
        if (pos[i3 + 2] < -TABLE_HALF_Z) { pos[i3 + 2] = -TABLE_HALF_Z; prev[i3 + 2] = pos[i3 + 2] + (pos[i3 + 2] - prev[i3 + 2]) * 0.3; }
        if (pos[i3 + 2] > TABLE_HALF_Z) { pos[i3 + 2] = TABLE_HALF_Z; prev[i3 + 2] = pos[i3 + 2] + (pos[i3 + 2] - prev[i3 + 2]) * 0.3; }
      }
    }

    // Jelly <-> Jelly AND Torn Fragment <-> Fragment (zero re-welding!)
    // Simple fast spatial hash on surface vertices
    const cellSize = 0.16;
    const contactDist = 0.095;
    const contactDist2 = contactDist * contactDist;
    const grid = new Map();

    for (let ji = 0; ji < this.jellies.length; ji++) {
      const j = this.jellies[ji];
      const pos = j.pos;
      for (let vi = 0; vi < j.vCount; vi++) {
        if (!j.isSurfaceVert[vi]) continue;
        const gx = Math.floor(pos[vi * 3] / cellSize);
        const gy = Math.floor(pos[vi * 3 + 1] / cellSize);
        const gz = Math.floor(pos[vi * 3 + 2] / cellSize);
        const key = ((gx + 512) * 1024 + (gy + 512)) * 1024 + (gz + 512);
        let bucket = grid.get(key);
        if (!bucket) { bucket = []; grid.set(key, bucket); }
        bucket.push(ji, vi);
      }
    }

    for (let ji = 0; ji < this.jellies.length; ji++) {
      const ja = this.jellies[ji];
      const pa = ja.pos;
      for (let va = 0; va < ja.vCount; va++) {
        if (!ja.isSurfaceVert[va]) continue;
        const ax = pa[va * 3], ay = pa[va * 3 + 1], az = pa[va * 3 + 2];
        const gx = Math.floor(ax / cellSize);
        const gy = Math.floor(ay / cellSize);
        const gz = Math.floor(az / cellSize);
        const ca = ja.compId[va];
        const wa = ja.invMass[va];

        for (let dz = -1; dz <= 1; dz++) {
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const key = ((gx + dx + 512) * 1024 + (gy + dy + 512)) * 1024 + (gz + dz + 512);
              const bucket = grid.get(key);
              if (!bucket) continue;
              for (let m = 0; m < bucket.length; m += 2) {
                const jj = bucket[m];
                const vb = bucket[m + 1];
                if (jj < ji || (jj === ji && vb <= va)) continue;
                const jb = this.jellies[jj];
                if (jj === ji && (jb.compId[vb] === ca || ja.birthAge[va] < 0.08 || jb.birthAge[vb] < 0.08)) continue;
                const pb = jb.pos;
                const rx = pb[vb * 3] - ax, ry = pb[vb * 3 + 1] - ay, rz = pb[vb * 3 + 2] - az;
                const d2 = rx * rx + ry * ry + rz * rz;
                if (d2 < contactDist2 && d2 > 1e-9) {
                  const d = Math.sqrt(d2);
                  const nx = rx / d, ny = ry / d, nz = rz / d;
                  const pen = (contactDist - d) * 0.42;
                  const wb = jb.invMass[vb];
                  const ws = wa + wb;
                  pa[va * 3] -= nx * pen * (wa / ws);
                  pa[va * 3 + 1] -= ny * pen * (wa / ws);
                  pa[va * 3 + 2] -= nz * pen * (wa / ws);
                  pb[vb * 3] += nx * pen * (wb / ws);
                  pb[vb * 3 + 1] += ny * pen * (wb / ws);
                  pb[vb * 3 + 2] += nz * pen * (wb / ws);
                }
              }
            }
          }
        }
      }
    }
  }

  _evaluateFracture(dt) {
    let brokenTotal = 0;
    const globalTough = this.params.toughness;
    const globalStiff = this.params.stiffness;

    for (let ji = 0; ji < this.jellies.length; ji++) {
      const j = this.jellies[ji];
      if (!j.canFracture) continue;
      // Avoid turning elastic jelly into microscopic dust — fracture splits cleanly into separated chunks!
      if (j.brokenCount > Math.max(60, Math.floor(j.interiorFaces.length * 0.22))) continue;

      const sigBuf = this._tetSigma[ji];
      const mu = 6400.0 * globalStiff * j.stiffnessMul;
      const lambda = mu * 26.0;
      const gamma = 1.0 + mu / lambda;
      const pos = j.pos, tets = j.tets, invDm = j.invDm;

      // 1. Compute symmetric Cauchy stress tensor per tet (6 components: xx, yy, zz, xy, xz, yz)
      for (let t = 0; t < j.tetCount; t++) {
        const i0 = tets[t * 4] * 3, i1 = tets[t * 4 + 1] * 3, i2 = tets[t * 4 + 2] * 3, i3 = tets[t * 4 + 3] * 3;
        const d0x = pos[i1] - pos[i0], d0y = pos[i1 + 1] - pos[i0 + 1], d0z = pos[i1 + 2] - pos[i0 + 2];
        const d1x = pos[i2] - pos[i0], d1y = pos[i2 + 1] - pos[i0 + 1], d1z = pos[i2 + 2] - pos[i0 + 2];
        const d2x = pos[i3] - pos[i0], d2y = pos[i3 + 1] - pos[i0 + 1], d2z = pos[i3 + 2] - pos[i0 + 2];

        const o = t * 9;
        const b00 = invDm[o], b10 = invDm[o + 1], b20 = invDm[o + 2];
        const b01 = invDm[o + 3], b11 = invDm[o + 4], b21 = invDm[o + 5];
        const b02 = invDm[o + 6], b12 = invDm[o + 7], b22 = invDm[o + 8];

        const f0x = d0x * b00 + d1x * b10 + d2x * b20;
        const f0y = d0y * b00 + d1y * b10 + d2y * b20;
        const f0z = d0z * b00 + d1z * b10 + d2z * b20;
        const f1x = d0x * b01 + d1x * b11 + d2x * b21;
        const f1y = d0y * b01 + d1y * b11 + d2y * b21;
        const f1z = d0z * b01 + d1z * b11 + d2z * b21;
        const f2x = d0x * b02 + d1x * b12 + d2x * b22;
        const f2y = d0y * b02 + d1y * b12 + d2y * b22;
        const f2z = d0z * b02 + d1z * b12 + d2z * b22;

        // J = det(F)
        const c0x = f1y * f2z - f1z * f2y, c0y = f1z * f2x - f1x * f2z, c0z = f1x * f2y - f1y * f2x;
        const J = Math.max(0.28, f0x * c0x + f0y * c0y + f0z * c0z);
        const invJ = 1.0 / J;

        // Neo-Hookean Cauchy stress: sigma = (mu / J) * (F F^T - I) + lambda * (J - 1) * I
        // Using exact zero-stress at F = I: (mu/J)*(B - I) + lambda*(J - gamma + mu/lambda) =>
        const bxx = f0x * f0x + f1x * f1x + f2x * f2x;
        const byy = f0y * f0y + f1y * f1y + f2y * f2y;
        const bzz = f0z * f0z + f1z * f1z + f2z * f2z;
        const bxy = f0x * f0y + f1x * f1y + f2x * f2y;
        const bxz = f0x * f0z + f1x * f1z + f2x * f2z;
        const byz = f0y * f0z + f1y * f1z + f2y * f2z;

        const mJ = mu * invJ;
        const hyd = lambda * (J - 1.0) - mJ; // gives zero at F=I
        const s6 = t * 6;
        sigBuf[s6] = mJ * bxx + hyd;
        sigBuf[s6 + 1] = mJ * byy + hyd;
        sigBuf[s6 + 2] = mJ * bzz + hyd;
        sigBuf[s6 + 3] = mJ * bxy;
        sigBuf[s6 + 4] = mJ * bxz;
        sigBuf[s6 + 5] = mJ * byz;

        // Track von-Mises-like scalar stress for subtle internal visual glow
        const dev = Math.sqrt(
          0.5 * ((bxx - byy) * (bxx - byy) + (byy - bzz) * (byy - bzz) + (bzz - bxx) * (bzz - bxx)) +
          3.0 * (bxy * bxy + bxz * bxz + byz * byz)
        );
        j.tetStress[t] = dev;
        void gamma;
      }

      // 2. Evaluate cohesive traction across each unbroken interior face
      // Build crack-tip broken adjacency count for genuine Griffith K_I stress concentration
      const tipCount = new Uint8Array(j.vCount);
      for (let fi = 0; fi < j.interiorFaces.length; fi++) {
        const ff = j.interiorFaces[fi];
        if (!ff.broken) continue;
        tipCount[ff.a]++; tipCount[ff.b]++; tipCount[ff.c]++;
        if (ff.aB !== ff.a) tipCount[ff.aB]++;
        if (ff.bB !== ff.b) tipCount[ff.bB]++;
        if (ff.cB !== ff.c) tipCount[ff.cB]++;
      }

      const critStress = 11200.0 * globalTough * j.toughnessMul * (0.60 + 0.40 * globalStiff * j.stiffnessMul);
      const candidates = [];

      for (let fi = 0; fi < j.interiorFaces.length; fi++) {
        const f = j.interiorFaces[fi];
        if (f.broken) continue;

        const ax = pos[f.a * 3], ay = pos[f.a * 3 + 1], az = pos[f.a * 3 + 2];
        const e1x = pos[f.b * 3] - ax, e1y = pos[f.b * 3 + 1] - ay, e1z = pos[f.b * 3 + 2] - az;
        const e2x = pos[f.c * 3] - ax, e2y = pos[f.c * 3 + 1] - ay, e2z = pos[f.c * 3 + 2] - az;
        let nx = e1y * e2z - e1z * e2y;
        let ny = e1z * e2x - e1x * e2z;
        let nz = e1x * e2y - e1y * e2x;
        const nLen = Math.hypot(nx, ny, nz);
        if (nLen < 1e-8) continue;
        nx /= nLen; ny /= nLen; nz /= nLen;

        const sa = f.tetA * 6, sb = f.tetB * 6;
        const sxx = 0.5 * (sigBuf[sa] + sigBuf[sb]);
        const syy = 0.5 * (sigBuf[sa + 1] + sigBuf[sb + 1]);
        const szz = 0.5 * (sigBuf[sa + 2] + sigBuf[sb + 2]);
        const sxy = 0.5 * (sigBuf[sa + 3] + sigBuf[sb + 3]);
        const sxz = 0.5 * (sigBuf[sa + 4] + sigBuf[sb + 4]);
        const syz = 0.5 * (sigBuf[sa + 5] + sigBuf[sb + 5]);

        // Traction vector t = sigma * n
        const tx = sxx * nx + sxy * ny + sxz * nz;
        const ty = sxy * nx + syy * ny + syz * nz;
        const tz = sxz * nx + syz * ny + szz * nz;

        const sigN = tx * nx + ty * ny + tz * nz;
        const tensile = Math.max(0.0, sigN);
        const shx = tx - sigN * nx, shy = ty - sigN * ny, shz = tz - sigN * nz;
        const shear = Math.hypot(shx, shy, shz);

        // Stress-shielding off-plane + LEFM K_I amplification along the emergent rest-space cleavage plane
        const devBoost = 0.5 * (j.tetStress[f.tetA] + j.tetStress[f.tetB]) * mu * 0.16;
        let planeMult = 1.0;
        if (j.crackPlanes.length > 0) {
          const rp = j.restPos;
          let best = 0.25; // stress shielding suppresses random crater confetti off the main crack!
          for (let pi = 0; pi < j.crackPlanes.length; pi++) {
            const pl = j.crackPlanes[pi];
            // Exact watertight single-surface cut: tetA & tetB centroids on opposite sides of the emergent plane!
            const ta0 = j.tets[f.tetA * 4] * 3, ta1 = j.tets[f.tetA * 4 + 1] * 3, ta2 = j.tets[f.tetA * 4 + 2] * 3, ta3 = j.tets[f.tetA * 4 + 3] * 3;
            const cAx = (rp[ta0] + rp[ta1] + rp[ta2] + rp[ta3]) * 0.25;
            const cAy = (rp[ta0 + 1] + rp[ta1 + 1] + rp[ta2 + 1] + rp[ta3 + 1]) * 0.25;
            const cAz = (rp[ta0 + 2] + rp[ta1 + 2] + rp[ta2 + 2] + rp[ta3 + 2]) * 0.25;
            const tb0 = j.tets[f.tetB * 4] * 3, tb1 = j.tets[f.tetB * 4 + 1] * 3, tb2 = j.tets[f.tetB * 4 + 2] * 3, tb3 = j.tets[f.tetB * 4 + 3] * 3;
            const cBx = (rp[tb0] + rp[tb1] + rp[tb2] + rp[tb3]) * 0.25;
            const cBy = (rp[tb0 + 1] + rp[tb1 + 1] + rp[tb2 + 1] + rp[tb3 + 1]) * 0.25;
            const cBz = (rp[tb0 + 2] + rp[tb1 + 2] + rp[tb2 + 2] + rp[tb3 + 2]) * 0.25;
            const sA = (cAx - pl.px) * pl.nx + (cAy - pl.py) * pl.ny + (cAz - pl.pz) * pl.nz;
            const sB = (cBx - pl.px) * pl.nx + (cBy - pl.py) * pl.ny + (cBz - pl.pz) * pl.nz;
            const onCutSurface = (sA >= 0 && sB < 0) || (sB >= 0 && sA < 0);
            const sScore = onCutSurface ? 4.8 : 0.25;
            if (sScore > best) best = sScore;
          }
          planeMult = best;
        }
        const tipAdj = tipCount[f.a] + tipCount[f.b] + tipCount[f.c];
        const tipBoost = 1.0 + Math.min(3, tipAdj) * 0.28;
        const effStress = (Math.sqrt(tensile * tensile + (0.78 * shear) * (0.78 * shear)) + devBoost) * planeMult * tipBoost;
        f.lastStress = effStress;

        // Progressive damage accumulation with strong Griffith plane-coherence localization
        const localCrit = critStress * (1.0 - 0.58 * f.damage);
        if (effStress > localCrit) {
          const over = (effStress - localCrit) / localCrit;
          f.damage += (Math.pow(over, 1.35) * 5.2 + 0.45) * dt;
          const vd = Math.min(1.0, f.damage);
          if (vd > j.vertDamage[f.a]) j.vertDamage[f.a] = vd;
          if (vd > j.vertDamage[f.b]) j.vertDamage[f.b] = vd;
          if (vd > j.vertDamage[f.c]) j.vertDamage[f.c] = vd;
          if (f.damage >= 1.0) {
            candidates.push({ face: f, stress: effStress, n: [nx, ny, nz] });
          }
        }
      }

      if (candidates.length > 0) {
        // Unzip fracture front cleanly into cohesive chunks — avoid flaking isolated 1-tet corner slivers!
        candidates.sort((a, b) => b.stress - a.stress);
        const countBrokenOnTet = (t) => {
          let c = 0;
          for (let lf = 0; lf < 4; lf++) {
            const fid = j.tetFaces[t * 4 + lf];
            if (fid < 0 || j.interiorFaces[fid].broken) c++;
          }
          return c;
        };
        let snapped = 0;
        for (let k = 0; k < candidates.length && snapped < 8; k++) {
          const cf = candidates[k].face;
          // Once a watertight cleavage plane has nucleated, allow it to cut cleanly through the final rim hinge!
          if (j.crackPlanes.length === 0 && (countBrokenOnTet(cf.tetA) >= 3 || countBrokenOnTet(cf.tetB) >= 3)) continue;
          j.breakFace(cf, this, candidates[k].n);
          snapped++;
        }
        if (snapped > 0) {
          j._recomputeConnectedComponents();
          brokenTotal += snapped;
          this.events.cracks += snapped;
        }
      }
    }

    return brokenTotal;
  }
}
