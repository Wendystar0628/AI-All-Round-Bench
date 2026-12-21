// js/scene1-mesh.js — Smooth Body-Fitted 3D Tetrahedral Jelly Meshes, Conforming Cleavage Fracture & Phong-Curved Skin
(function (global) {
  'use strict';
  const App = (global.App = global.App || {});

  // Build 5-tet alternating Freudenthal cube mesh with smooth analytical shape warping
  function buildWarpedTetMesh(nx, ny, nz, mapPointFn) {
    const strideY = (nx + 1) * (nz + 1);
    const strideZ = nx + 1;
    const vCount = (nx + 1) * (ny + 1) * (nz + 1);
    const restPos = new Float32Array(vCount * 3);

    const vid = (ix, iy, iz) => iy * strideY + iz * strideZ + ix;

    for (let iy = 0; iy <= ny; iy++) {
      const v = iy / ny; // [0, 1]
      for (let iz = 0; iz <= nz; iz++) {
        const w = (iz / nz) * 2 - 1; // [-1, 1]
        for (let ix = 0; ix <= nx; ix++) {
          const u = (ix / nx) * 2 - 1; // [-1, 1]
          const p = mapPointFn(u, v, w);
          const idx = vid(ix, iy, iz) * 3;
          restPos[idx] = p[0];
          restPos[idx + 1] = p[1];
          restPos[idx + 2] = p[2];
        }
      }
    }

    const tets = [];
    const addTet = (a, b, c, d) => {
      const ax = restPos[a * 3], ay = restPos[a * 3 + 1], az = restPos[a * 3 + 2];
      const e1x = restPos[b * 3] - ax, e1y = restPos[b * 3 + 1] - ay, e1z = restPos[b * 3 + 2] - az;
      const e2x = restPos[c * 3] - ax, e2y = restPos[c * 3 + 1] - ay, e2z = restPos[c * 3 + 2] - az;
      const e3x = restPos[d * 3] - ax, e3y = restPos[d * 3 + 1] - ay, e3z = restPos[d * 3 + 2] - az;
      const det = e1x * (e2y * e3z - e2z * e3y) - e1y * (e2x * e3z - e2z * e3x) + e1z * (e2x * e3y - e2y * e3x);
      if (Math.abs(det) < 1e-8) return;
      if (det > 0) tets.push(a, b, c, d);
      else tets.push(a, b, d, c);
    };

    for (let iy = 0; iy < ny; iy++) {
      for (let iz = 0; iz < nz; iz++) {
        for (let ix = 0; ix < nx; ix++) {
          const c000 = vid(ix, iy, iz);
          const c100 = vid(ix + 1, iy, iz);
          const c010 = vid(ix, iy + 1, iz);
          const c110 = vid(ix + 1, iy + 1, iz);
          const c001 = vid(ix, iy, iz + 1);
          const c101 = vid(ix + 1, iy, iz + 1);
          const c011 = vid(ix, iy + 1, iz + 1);
          const c111 = vid(ix + 1, iy + 1, iz + 1);

          if (((ix + iy + iz) & 1) === 0) {
            addTet(c000, c100, c110, c101);
            addTet(c000, c110, c010, c011);
            addTet(c000, c101, c011, c001);
            addTet(c111, c110, c101, c011);
            addTet(c000, c110, c011, c101);
          } else {
            addTet(c100, c000, c001, c010);
            addTet(c100, c010, c111, c110);
            addTet(c100, c001, c101, c111);
            addTet(c011, c001, c010, c111);
            addTet(c100, c001, c010, c111);
          }
        }
      }
    }

    return { restPos, tets: new Int32Array(tets) };
  }

  // Elliptical disk mapping: [-1,1]^2 -> smooth pole-free unit disk
  function squareToDisk(u, w) {
    const x = u * Math.sqrt(Math.max(0, 1 - 0.5 * w * w));
    const z = w * Math.sqrt(Math.max(0, 1 - 0.5 * u * u));
    return [x, z];
  }

  // Shape 1: Center Hero Ruby Fluted Crown Pudding Dome
  function createFlutedDomeMesh(opts) {
    const rBase = opts.rBase || 0.86;
    const rTop = opts.rTop || 0.59;
    const height = opts.height || 0.92;
    const lobes = opts.lobes || 10;
    const fluteAmp = opts.fluteAmp !== undefined ? opts.fluteAmp : 0.032;
    const nx = opts.nx || 12, ny = opts.ny || 9, nz = opts.nz || 12;

    return buildWarpedTetMesh(nx, ny, nz, (u, v, w) => {
      const [dx, dz] = squareToDisk(u, w);
      const rDisk = Math.hypot(dx, dz);
      const theta = Math.atan2(dz, dx);

      let rProfile = rBase + (rTop - rBase) * Math.pow(v, 0.84);
      const baseFlare = 1.0 + 0.045 * Math.exp(-v * 6.5);
      const topRound = v > 0.78 ? Math.sqrt(Math.max(0.42, 1.0 - Math.pow((v - 0.78) / 0.28, 2) * 0.42)) : 1.0;
      const flute = 1.0 + fluteAmp * Math.cos(lobes * theta) * Math.sin(Math.PI * Math.pow(v, 0.9)) * Math.min(1, rDisk * 1.12);
      const rad = rProfile * baseFlare * topRound * flute;

      const crownLift = v > 0.68 ? (1.0 - rDisk * rDisk) * 0.085 * ((v - 0.68) / 0.32) : 0.0;
      const y = Math.max(0, v * height + crownLift);
      return [dx * rad, y, dz * rad];
    });
  }

  // Shape 2: Soft Rounded Cushion Block (Amber Citrus Jelly)
  function createCushionMesh(opts) {
    const sx = opts.sx || 1.14;
    const sy = opts.sy || 0.74;
    const sz = opts.sz || 1.04;
    const nx = opts.nx || 8, ny = opts.ny || 6, nz = opts.nz || 8;

    return buildWarpedTetMesh(nx, ny, nz, (u, v, w) => {
      const [dx, dz] = squareToDisk(u, w);
      const x = (u * 0.68 + dx * 0.32) * (sx * 0.5);
      const z = (w * 0.68 + dz * 0.32) * (sz * 0.5);
      const rNorm = Math.min(1, Math.hypot(u, w) * 0.72);
      const taper = 1.0 - 0.09 * v - (v > 0.75 ? 0.09 * ((v - 0.75) / 0.25) : 0);
      const topDome = v > 0.64 ? (1.0 - rNorm * rNorm) * 0.075 * ((v - 0.64) / 0.36) : 0;
      const y = Math.max(0, v * sy + topDome);
      return [x * taper, y, z * taper];
    });
  }

  // Shape 3: Sculpted Hexagonal/Ribbed Tall Jelly Tower (Emerald Lime Jelly)
  function createPrismTowerMesh(opts) {
    const rBase = opts.rBase || 0.65;
    const rTop = opts.rTop || 0.53;
    const height = opts.height || 1.04;
    const nx = opts.nx || 8, ny = opts.ny || 8, nz = opts.nz || 8;

    return buildWarpedTetMesh(nx, ny, nz, (u, v, w) => {
      const [dx, dz] = squareToDisk(u, w);
      const rDisk = Math.hypot(dx, dz);
      const theta = Math.atan2(dz, dx);
      const hexMod = 1.0 + 0.062 * Math.cos(6 * theta) * Math.min(1, rDisk * 1.1);
      const topRound = v > 0.80 ? 1.0 - 0.13 * Math.pow((v - 0.80) / 0.20, 2) : 1.0;
      const rProfile = (rBase + (rTop - rBase) * v) * hexMod * topRound;
      const crown = v > 0.74 ? (1.0 - rDisk * rDisk) * 0.06 * ((v - 0.74) / 0.26) : 0;
      return [dx * rProfile, Math.max(0, v * height + crown), dz * rProfile];
    });
  }

  // Canonical key for an unordered triangle of 3 vertex IDs (< 32768 -> exact in 45-bit JS Number)
  function triKey(a, b, c) {
    let s0 = a, s1 = b, s2 = c;
    if (s0 > s1) { const t = s0; s0 = s1; s1 = t; }
    if (s1 > s2) { const t = s1; s1 = s2; s2 = t; }
    if (s0 > s1) { const t = s0; s0 = s1; s1 = t; }
    return s0 + s1 * 32768 + s2 * 1073741824;
  }

  // Live Soft-Body Jelly Entity with Exact Conforming Tetrahedral Cleavage Fracture & Phong-Curved Exterior Skin
  class JellyBody {
    constructor(config) {
      this.id = config.id;
      this.name = config.name;
      this.offset = config.offset ? config.offset.slice() : [0, 0, 0];
      this.absorption = config.absorption || [0.22, 3.85, 3.45];
      this.scatterColor = config.scatterColor || [1.0, 0.14, 0.22];
      this.baseTint = config.baseTint || [0.85, 0.06, 0.14];
      this.stiffnessScale = config.stiffnessScale !== undefined ? config.stiffnessScale : 1.0;
      this.toughnessScale = config.toughnessScale !== undefined ? config.toughnessScale : 1.0;
      this.density = config.density || 1.12;
      this.dampingScale = config.dampingScale !== undefined ? config.dampingScale : 1.0;

      const mesh = config.mesh;
      this.initVertexCount = mesh.restPos.length / 3;
      this.tetCount = mesh.tets.length / 4;

      // Dynamic resizable vertex & tet capacities for runtime conforming cleavage!
      this.maxVertices = Math.max(this.initVertexCount + 4500, 6500);
      this.numVertices = this.initVertexCount;
      this.maxTets = Math.max(this.tetCount + 12000, 18000);

      this.pos = new Float32Array(this.maxVertices * 3);
      this.prevPos = new Float32Array(this.maxVertices * 3);
      this.vel = new Float32Array(this.maxVertices * 3);
      this.restPos = new Float32Array(this.maxVertices * 3);
      this.invMass = new Float32Array(this.maxVertices);
      this.mass = new Float32Array(this.maxVertices);
      this.isSplitVert = new Uint8Array(this.maxVertices);
      this.splitDepth = new Uint8Array(this.maxVertices);
      this.splitOrigin = new Int32Array(this.maxVertices);
      this.damage = new Float32Array(this.maxVertices);
      this.isBoundary = new Uint8Array(this.maxVertices);
      this.compId = new Int32Array(this.maxVertices);
      this.componentCount = 1;

      for (let i = 0; i < this.initVertexCount; i++) {
        const rx = mesh.restPos[i * 3];
        const ry = mesh.restPos[i * 3 + 1];
        const rz = mesh.restPos[i * 3 + 2];
        this.restPos[i * 3] = rx;
        this.restPos[i * 3 + 1] = ry;
        this.restPos[i * 3 + 2] = rz;
        this.pos[i * 3] = rx + this.offset[0];
        this.pos[i * 3 + 1] = ry + this.offset[1];
        this.pos[i * 3 + 2] = rz + this.offset[2];
        this.prevPos[i * 3] = this.pos[i * 3];
        this.prevPos[i * 3 + 1] = this.pos[i * 3 + 1];
        this.prevPos[i * 3 + 2] = this.pos[i * 3 + 2];
        this.splitOrigin[i] = i;
      }

      this.tets = new Int32Array(this.maxTets * 4);
      this.tets.set(mesh.tets);
      this.invDm = new Float32Array(this.maxTets * 9);
      this.restVol = new Float32Array(this.maxTets);

      this.vertTets = new Array(this.maxVertices);
      for (let i = 0; i < this.numVertices; i++) this.vertTets[i] = [];

      // Tracks original & conformed exterior skin triangles (by splitOrigin key) so ONLY newly exposed interior crack walls get isFracture=1!
      this.initialFaceSet = new Set();

      this._precomputeAllTets();
      this._recomputeMasses();
      this.boundaryTris = null;
      this.boundaryIsFracture = null;
      this.boundaryVertList = [];
      this.splitCount = 0;
      this.totalCracks = 0;
      this.activeCracks = [];
      this.rebuildBoundary(true);

      this.vertStress = new Float32Array(this.maxVertices);
      this.vertStressDir = new Float32Array(this.maxVertices * 3);
      this.vertStressW = new Float32Array(this.maxVertices);
    }

    _ensureVertexCapacity(needed) {
      if (needed <= this.maxVertices) return;
      const next = Math.max(needed + 2048, this.maxVertices * 2);
      const growF = (arr, stride) => {
        const out = new Float32Array(next * stride);
        out.set(arr);
        return out;
      };
      const growI = (arr) => {
        const out = new Int32Array(next);
        out.set(arr);
        return out;
      };
      const growU8 = (arr) => {
        const out = new Uint8Array(next);
        out.set(arr);
        return out;
      };
      this.pos = growF(this.pos, 3);
      this.prevPos = growF(this.prevPos, 3);
      this.vel = growF(this.vel, 3);
      this.restPos = growF(this.restPos, 3);
      this.invMass = growF(this.invMass, 1);
      this.mass = growF(this.mass, 1);
      this.damage = growF(this.damage, 1);
      this.vertStress = growF(this.vertStress, 1);
      this.vertStressDir = growF(this.vertStressDir, 3);
      this.vertStressW = growF(this.vertStressW, 1);
      this.isSplitVert = growU8(this.isSplitVert);
      this.splitDepth = growU8(this.splitDepth);
      this.isBoundary = growU8(this.isBoundary);
      this.splitOrigin = growI(this.splitOrigin);
      this.compId = growI(this.compId);
      this.vertTets.length = next;
      this.maxVertices = next;
    }

    _ensureTetCapacity(needed) {
      if (needed <= this.maxTets) return;
      const next = Math.max(needed + 4096, this.maxTets * 2);
      const nTets = new Int32Array(next * 4);
      nTets.set(this.tets);
      const nInvDm = new Float32Array(next * 9);
      nInvDm.set(this.invDm);
      const nRestVol = new Float32Array(next);
      nRestVol.set(this.restVol);
      this.tets = nTets;
      this.invDm = nInvDm;
      this.restVol = nRestVol;
      this.maxTets = next;
    }

    _computeSingleTetRest(t) {
      const rp = this.restPos;
      const tets = this.tets;
      const i0 = tets[t * 4], i1 = tets[t * 4 + 1], i2 = tets[t * 4 + 2], i3 = tets[t * 4 + 3];

      const x0 = rp[i0 * 3], y0 = rp[i0 * 3 + 1], z0 = rp[i0 * 3 + 2];
      let a00 = rp[i1 * 3] - x0, a10 = rp[i1 * 3 + 1] - y0, a20 = rp[i1 * 3 + 2] - z0;
      let a01 = rp[i2 * 3] - x0, a11 = rp[i2 * 3 + 1] - y0, a21 = rp[i2 * 3 + 2] - z0;
      let a02 = rp[i3 * 3] - x0, a12 = rp[i3 * 3 + 1] - y0, a22 = rp[i3 * 3 + 2] - z0;

      let c00 = a11 * a22 - a12 * a21;
      let c01 = a12 * a20 - a10 * a22;
      let c02 = a10 * a21 - a11 * a20;
      let det = a00 * c00 + a01 * c01 + a02 * c02;

      if (det < 0) {
        // Flip winding to guarantee positive rest determinant
        tets[t * 4 + 2] = i3;
        tets[t * 4 + 3] = i2;
        const t0 = a01, t1 = a11, t2 = a21;
        a01 = a02; a11 = a12; a21 = a22;
        a02 = t0; a12 = t1; a22 = t2;
        c00 = a11 * a22 - a12 * a21;
        c01 = a12 * a20 - a10 * a22;
        c02 = a10 * a21 - a11 * a20;
        det = a00 * c00 + a01 * c01 + a02 * c02;
      }

      if (det < 1e-9) return false;
      this.restVol[t] = det / 6.0;
      const invDet = 1.0 / det;
      const o = t * 9;
      this.invDm[o + 0] = c00 * invDet;
      this.invDm[o + 1] = (a02 * a21 - a01 * a22) * invDet;
      this.invDm[o + 2] = (a01 * a12 - a02 * a11) * invDet;
      this.invDm[o + 3] = c01 * invDet;
      this.invDm[o + 4] = (a00 * a22 - a02 * a20) * invDet;
      this.invDm[o + 5] = (a02 * a10 - a00 * a12) * invDet;
      this.invDm[o + 6] = c02 * invDet;
      this.invDm[o + 7] = (a01 * a20 - a00 * a21) * invDet;
      this.invDm[o + 8] = (a00 * a11 - a01 * a10) * invDet;
      return true;
    }

    _precomputeAllTets() {
      for (let i = 0; i < this.numVertices; i++) this.vertTets[i] = [];
      for (let t = 0; t < this.tetCount; t++) {
        this._computeSingleTetRest(t);
        this.vertTets[this.tets[t * 4]].push(t);
        this.vertTets[this.tets[t * 4 + 1]].push(t);
        this.vertTets[this.tets[t * 4 + 2]].push(t);
        this.vertTets[this.tets[t * 4 + 3]].push(t);
      }
    }

    _recomputeMasses() {
      const n = this.numVertices;
      this.mass.fill(0, 0, n);
      const tets = this.tets;
      for (let t = 0; t < this.tetCount; t++) {
        const m4 = 0.25 * this.restVol[t] * this.density;
        this.mass[tets[t * 4]] += m4;
        this.mass[tets[t * 4 + 1]] += m4;
        this.mass[tets[t * 4 + 2]] += m4;
        this.mass[tets[t * 4 + 3]] += m4;
      }
      for (let i = 0; i < n; i++) {
        this.invMass[i] = this.mass[i] > 1e-7 ? 1.0 / this.mass[i] : 0.0;
      }
    }

    // Fast exact boundary face extraction (O(tetCount))
    rebuildBoundary(recordAsExterior) {
      const faceMap = new Map();
      const tets = this.tets;
      const addFace = (a, b, c) => {
        const key = triKey(a, b, c);
        if (faceMap.has(key)) {
          faceMap.delete(key); // Shared interior face -> cancel out!
        } else {
          faceMap.set(key, [a, b, c]);
        }
      };

      for (let t = 0; t < this.tetCount; t++) {
        const a = tets[t * 4], b = tets[t * 4 + 1], c = tets[t * 4 + 2], d = tets[t * 4 + 3];
        addFace(a, c, b);
        addFace(a, b, d);
        addFace(b, c, d);
        addFace(a, d, c);
      }

      const triCount = faceMap.size;
      const tris = new Int32Array(triCount * 3);
      const isFrac = new Uint8Array(triCount);
      this.isBoundary.fill(0, 0, this.numVertices);
      const bVerts = [];
      let ptr = 0, fIdx = 0;

      for (const f of faceMap.values()) {
        const a = f[0], b = f[1], c = f[2];
        tris[ptr++] = a;
        tris[ptr++] = b;
        tris[ptr++] = c;

        const origKey = triKey(this.splitOrigin[a], this.splitOrigin[b], this.splitOrigin[c]);
        if (recordAsExterior) {
          this.initialFaceSet.add(origKey);
          isFrac[fIdx] = 0;
        } else {
          isFrac[fIdx] = this.initialFaceSet.has(origKey) ? 0 : 1;
        }
        fIdx++;

        if (!this.isBoundary[a]) { this.isBoundary[a] = 1; bVerts.push(a); }
        if (!this.isBoundary[b]) { this.isBoundary[b] = 1; bVerts.push(b); }
        if (!this.isBoundary[c]) { this.isBoundary[c] = 1; bVerts.push(c); }
      }

      this.boundaryTris = tris;
      this.boundaryIsFracture = isFrac;
      this.boundaryVertList = bVerts;
      this._updateComponents();
    }

    // Assign connected-component ID to every vertex so fully detached chunks collide crisply without ever blowing up partial fissures!
    _updateComponents() {
      const n = this.numVertices;
      this.compId.fill(-1, 0, n);
      const tets = this.tets;
      let cid = 0;
      const queue = [];
      for (let i = 0; i < n; i++) {
        if (this.compId[i] !== -1) continue;
        const inc = this.vertTets[i];
        if (!inc || inc.length === 0) continue;
        this.compId[i] = cid;
        queue.length = 0;
        queue.push(i);
        let head = 0;
        while (head < queue.length) {
          const v = queue[head++];
          const vt = this.vertTets[v];
          for (let k = 0; k < vt.length; k++) {
            const base = vt[k] * 4;
            for (let c = 0; c < 4; c++) {
              const nv = tets[base + c];
              if (this.compId[nv] === -1) {
                this.compId[nv] = cid;
                queue.push(nv);
              }
            }
          }
        }
        cid++;
      }
      this.componentCount = cid;
    }

    // BFS connected component of tetrahedra & vertices containing seedVert
    _findComponent(seedVert) {
      const visitedV = new Uint8Array(this.numVertices);
      const visitedT = new Uint8Array(this.tetCount);
      const queue = [seedVert];
      visitedV[seedVert] = 1;
      let head = 0;
      const tets = this.tets;
      while (head < queue.length) {
        const v = queue[head++];
        const inc = this.vertTets[v];
        if (!inc) continue;
        for (let k = 0; k < inc.length; k++) {
          const t = inc[k];
          if (visitedT[t]) continue;
          visitedT[t] = 1;
          const base = t * 4;
          for (let c = 0; c < 4; c++) {
            const nv = tets[base + c];
            if (!visitedV[nv]) {
              visitedV[nv] = 1;
              queue.push(nv);
            }
          }
        }
      }
      return { visitedV, visitedT, verts: queue };
    }

    // Evaluate gently undulating organic conchoidal crack-sheet level set phi(x_rest)
    _evalCrackPhi(ck, rx, ry, rz) {
      const dx = rx - ck.ox, dy = ry - ck.oy, dz = rz - ck.oz;
      const planeD = dx * ck.nx + dy * ck.ny + dz * ck.nz;
      const tanD = dx * ck.tx + dy * ck.ty + dz * ck.tz;
      const wave = ck.waveAmp * Math.sin(ry * 4.8 + ck.wavePhase) * Math.cos(tanD * 3.8);
      return planeD + wave;
    }

    // Exact Conforming Marching-Tetrahedra Refinement along a Dynamically Stress-Nucleated Crack Sheet!
    // Subdivides ONLY crossed tets in the nucleated component into 100% watertight, conforming positive-volume sub-tets
    // with canonical vertex-ID quad diagonal tie-breaking -> ZERO T-junctions, ZERO sawtooth voxel teeth!
    conformToCrackSheet(seedVert, ck) {
      const comp = this._findComponent(seedVert);
      if (comp.verts.length < 24) return false; // Don't re-shatter tiny fragments

      // Store vertex level-set values in a Float32Array (growable via Map for newly created vertices)
      const phi = new Float32Array(this.maxVertices);
      const snapEps = 0.020; // Snap vertices within 2cm of sheet -> eliminates sliver tets cleanly!
      const onPlane = new Set();
      let posCnt = 0, negCnt = 0;

      for (let i = 0; i < comp.verts.length; i++) {
        const v = comp.verts[i];
        let val = this._evalCrackPhi(ck, this.restPos[v * 3], this.restPos[v * 3 + 1], this.restPos[v * 3 + 2]);
        if (Math.abs(val) < snapEps) {
          val = 0.0;
          onPlane.add(v);
        } else if (val > 0) {
          posCnt++;
        } else {
          negCnt++;
        }
        phi[v] = val;
      }
      if (posCnt < 6 || negCnt < 6) return false;

      // Record which current exterior faces exist BEFORE cutting, so any sub-triangle of an existing exterior face stays non-fracture!
      // Wait: even simpler! Right AFTER subdividing (while vertices are still fused!), any face on the boundary is exterior,
      // EXCEPT we must preserve existing already-fractured faces from earlier cracks!
      const prevFracKeys = new Set();
      if (this.boundaryTris && this.boundaryIsFracture) {
        for (let f = 0; f < this.boundaryIsFracture.length; f++) {
          if (this.boundaryIsFracture[f]) {
            const a = this.boundaryTris[f * 3], b = this.boundaryTris[f * 3 + 1], c = this.boundaryTris[f * 3 + 2];
            prevFracKeys.add(triKey(this.splitOrigin[a], this.splitOrigin[b], this.splitOrigin[c]));
          }
        }
      }

      const edgeMap = new Map();
      const getCutVert = (u, v) => {
        const lo = u < v ? u : v;
        const hi = u < v ? v : u;
        const key = lo * 65536 + hi;
        const existing = edgeMap.get(key);
        if (existing !== undefined) return existing;

        this._ensureVertexCapacity(this.numVertices + 4);
        const m = this.numVertices++;
        const pu = phi[u], pv = phi[v];
        const t = Math.max(0.18, Math.min(0.82, pu / (pu - pv)));
        const omt = 1.0 - t;
        const iu = u * 3, iv = v * 3, im = m * 3;

        this.restPos[im] = this.restPos[iu] * omt + this.restPos[iv] * t;
        this.restPos[im + 1] = this.restPos[iu + 1] * omt + this.restPos[iv + 1] * t;
        this.restPos[im + 2] = this.restPos[iu + 2] * omt + this.restPos[iv + 2] * t;

        this.pos[im] = this.pos[iu] * omt + this.pos[iv] * t;
        this.pos[im + 1] = this.pos[iu + 1] * omt + this.pos[iv + 1] * t;
        this.pos[im + 2] = this.pos[iu + 2] * omt + this.pos[iv + 2] * t;

        this.prevPos[im] = this.prevPos[iu] * omt + this.prevPos[iv] * t;
        this.prevPos[im + 1] = this.prevPos[iu + 1] * omt + this.prevPos[iv + 1] * t;
        this.prevPos[im + 2] = this.prevPos[iu + 2] * omt + this.prevPos[iv + 2] * t;

        this.vel[im] = this.vel[iu] * omt + this.vel[iv] * t;
        this.vel[im + 1] = this.vel[iu + 1] * omt + this.vel[iv + 1] * t;
        this.vel[im + 2] = this.vel[iu + 2] * omt + this.vel[iv + 2] * t;

        this.splitOrigin[m] = m;
        // Preserve fracture-wall membership ONLY when cutting an edge lying entirely on an existing fracture wall!
        this.isSplitVert[m] = (this.isSplitVert[u] && this.isSplitVert[v]) ? 1 : 0;
        this.splitDepth[m] = Math.max(this.splitDepth[u], this.splitDepth[v]);
        this.damage[m] = 0.0;
        this.vertTets[m] = [];

        edgeMap.set(key, m);
        onPlane.add(m);
        return m;
      };

      const oldTets = this.tets;
      const oldCount = this.tetCount;
      const outTets = [];
      const outSide = []; // +1, -1, or 0 (not in this component)

      const pushTet = (a, b, c, d, side) => {
        outTets.push(a, b, c, d);
        outSide.push(side);
      };

      const posIdx = [];
      const negIdx = [];
      const zeroIdx = [];

      for (let t = 0; t < oldCount; t++) {
        const i0 = oldTets[t * 4], i1 = oldTets[t * 4 + 1], i2 = oldTets[t * 4 + 2], i3 = oldTets[t * 4 + 3];
        if (!comp.visitedT[t]) {
          pushTet(i0, i1, i2, i3, 0);
          continue;
        }
        posIdx.length = 0;
        negIdx.length = 0;
        zeroIdx.length = 0;
        const arr4 = [i0, i1, i2, i3];
        for (let c = 0; c < 4; c++) {
          const v = arr4[c];
          const pv = phi[v];
          if (pv > 0) posIdx.push(v);
          else if (pv < 0) negIdx.push(v);
          else zeroIdx.push(v);
        }

        const nP = posIdx.length, nN = negIdx.length, nZ = zeroIdx.length;
        if (nP === 0 || nN === 0) {
          pushTet(i0, i1, i2, i3, nP > 0 ? 1 : -1);
          continue;
        }

        // Canonical ascending vertex-ID ordering ensures identical quad diagonals on EVERY shared face!
        posIdx.sort((a, b) => a - b);
        negIdx.sort((a, b) => a - b);

        if (nP === 1 && nN === 1 && nZ === 2) {
          const p = posIdx[0], n = negIdx[0], z0 = zeroIdx[0], z1 = zeroIdx[1];
          const m = getCutVert(p, n);
          pushTet(p, m, z0, z1, 1);
          pushTet(m, n, z0, z1, -1);
        } else if (nP === 2 && nN === 1 && nZ === 1) {
          const p0 = posIdx[0], p1 = posIdx[1], n = negIdx[0], z = zeroIdx[0];
          const m0 = getCutVert(p0, n), m1 = getCutVert(p1, n);
          pushTet(n, m0, m1, z, -1);
          pushTet(p0, p1, m1, z, 1);
          pushTet(p0, m0, m1, z, 1);
        } else if (nP === 1 && nN === 2 && nZ === 1) {
          const p = posIdx[0], n0 = negIdx[0], n1 = negIdx[1], z = zeroIdx[0];
          const m0 = getCutVert(p, n0), m1 = getCutVert(p, n1);
          pushTet(p, m0, m1, z, 1);
          pushTet(n0, n1, m1, z, -1);
          pushTet(n0, m0, m1, z, -1);
        } else if (nP === 3 && nN === 1 && nZ === 0) {
          const p0 = posIdx[0], p1 = posIdx[1], p2 = posIdx[2], n = negIdx[0];
          const m0 = getCutVert(p0, n), m1 = getCutVert(p1, n), m2 = getCutVert(p2, n);
          pushTet(n, m0, m1, m2, -1);
          pushTet(p0, p1, p2, m2, 1);
          pushTet(p0, p1, m1, m2, 1);
          pushTet(p0, m0, m1, m2, 1);
        } else if (nP === 1 && nN === 3 && nZ === 0) {
          const p = posIdx[0], n0 = negIdx[0], n1 = negIdx[1], n2 = negIdx[2];
          const m0 = getCutVert(p, n0), m1 = getCutVert(p, n1), m2 = getCutVert(p, n2);
          pushTet(p, m0, m1, m2, 1);
          pushTet(n0, n1, n2, m2, -1);
          pushTet(n0, n1, m1, m2, -1);
          pushTet(n0, m0, m1, m2, -1);
        } else if (nP === 2 && nN === 2 && nZ === 0) {
          const p0 = posIdx[0], p1 = posIdx[1], n0 = negIdx[0], n1 = negIdx[1];
          const m00 = getCutVert(p0, n0);
          const m01 = getCutVert(p0, n1);
          const m10 = getCutVert(p1, n0);
          const m11 = getCutVert(p1, n1);
          // + side prism (base p0,m00,m01 -> top p1,m10,m11)
          pushTet(p0, p1, m10, m11, 1);
          pushTet(p0, m00, m10, m11, 1);
          pushTet(p0, m00, m01, m11, 1);
          // - side prism (base n0,m00,m10 -> top n1,m01,m11)
          pushTet(n0, n1, m01, m11, -1);
          pushTet(n0, m00, m01, m11, -1);
          pushTet(n0, m00, m10, m11, -1);
        }
      }

      const newTetCount = outSide.length;
      this._ensureTetCapacity(newTetCount);
      for (let t = 0; t < newTetCount; t++) {
        this.tets[t * 4] = outTets[t * 4];
        this.tets[t * 4 + 1] = outTets[t * 4 + 1];
        this.tets[t * 4 + 2] = outTets[t * 4 + 2];
        this.tets[t * 4 + 3] = outTets[t * 4 + 3];
      }
      this.tetCount = newTetCount;

      // Recompute rest matrices, adjacency & masses cleanly
      this._precomputeAllTets();
      this._recomputeMasses();

      // Any newly subdivided boundary faces that were NOT already previous fracture walls are exterior skin!
      // Record them into initialFaceSet BEFORE any vertices separate!
      const faceMap = new Map();
      const addF = (a, b, c) => {
        const k = triKey(a, b, c);
        if (faceMap.has(k)) faceMap.delete(k);
        else faceMap.set(k, [a, b, c]);
      };
      for (let t = 0; t < this.tetCount; t++) {
        const a = this.tets[t * 4], b = this.tets[t * 4 + 1], c = this.tets[t * 4 + 2], d = this.tets[t * 4 + 3];
        addF(a, c, b); addF(a, b, d); addF(b, c, d); addF(a, d, c);
      }
      for (const f of faceMap.values()) {
        const oKey = triKey(this.splitOrigin[f[0]], this.splitOrigin[f[1]], this.splitOrigin[f[2]]);
        // If any of the 3 vertices is newly interpolated on an exterior face (not on an earlier fracture wall),
        // register it as exterior skin so ONLY newly unzipped interior faces become fracture walls!
        if (!prevFracKeys.has(oKey)) {
          // Check if it was on a previously fractured wall (all 3 vertices have splitDepth > 0 and were split)
          const wasOldFrac = this.isSplitVert[f[0]] && this.isSplitVert[f[1]] && this.isSplitVert[f[2]] && !this.initialFaceSet.has(oKey);
          if (!wasOldFrac) {
            this.initialFaceSet.add(oKey);
          }
        }
      }

      // Attach exact side map & on-plane vertex list to the crack object!
      // Note: if an earlier crack is still open, refresh its tetSide via phi evaluation if needed.
      ck.onPlaneVerts = Array.from(onPlane);
      ck.tetSide = new Int8Array(newTetCount);
      for (let t = 0; t < newTetCount; t++) ck.tetSide[t] = outSide[t];
      ck.splitDone = new Set();

      // Refresh any existing earlier crack's tetSide array so its indices stay valid!
      for (let ci = 0; ci < this.activeCracks.length; ci++) {
        const oldCk = this.activeCracks[ci];
        if (oldCk === ck) continue;
        const refreshed = new Int8Array(newTetCount);
        for (let t = 0; t < newTetCount; t++) {
          const i0 = this.tets[t * 4], i1 = this.tets[t * 4 + 1], i2 = this.tets[t * 4 + 2], i3 = this.tets[t * 4 + 3];
          const cx = 0.25 * (this.restPos[i0 * 3] + this.restPos[i1 * 3] + this.restPos[i2 * 3] + this.restPos[i3 * 3]);
          const cy = 0.25 * (this.restPos[i0 * 3 + 1] + this.restPos[i1 * 3 + 1] + this.restPos[i2 * 3 + 1] + this.restPos[i3 * 3 + 1]);
          const cz = 0.25 * (this.restPos[i0 * 3 + 2] + this.restPos[i1 * 3 + 2] + this.restPos[i2 * 3 + 2] + this.restPos[i3 * 3 + 2]);
          refreshed[t] = this._evalCrackPhi(oldCk, cx, cy, cz) >= 0 ? 1 : -1;
        }
        oldCk.tetSide = refreshed;
      }

      this.rebuildBoundary(false);
      return true;
    }

      // Separate a single conformed on-plane vertex vi into +side (vi) and -side (vj) cleanly along the exact smooth crack surface!
    splitConformedVertex(vi, ck) {
      if (this.splitDepth[vi] >= 4) return false;
      const inc = this.vertTets[vi];
      if (!inc || inc.length < 2) return false;

      const sideA = [];
      const sideB = [];
      for (let k = 0; k < inc.length; k++) {
        const t = inc[k];
        const s = ck.tetSide[t];
        if (s > 0) sideA.push(t);
        else if (s < 0) sideB.push(t);
      }
      if (sideA.length === 0 || sideB.length === 0) return false;

      this._ensureVertexCapacity(this.numVertices + 2);
      const vj = this.numVertices++;
      this.vertTets[vi] = sideA;
      this.vertTets[vj] = sideB;

      // Compute current deformed world-space crack normal from adjacent +side vs -side centroids!
      let ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
      const tets = this.tets, pos = this.pos;
      for (let k = 0; k < sideA.length; k++) {
        const base = sideA[k] * 4;
        ax += 0.25 * (pos[tets[base] * 3] + pos[tets[base + 1] * 3] + pos[tets[base + 2] * 3] + pos[tets[base + 3] * 3]);
        ay += 0.25 * (pos[tets[base] * 3 + 1] + pos[tets[base + 1] * 3 + 1] + pos[tets[base + 2] * 3 + 1] + pos[tets[base + 3] * 3 + 1]);
        az += 0.25 * (pos[tets[base] * 3 + 2] + pos[tets[base + 1] * 3 + 2] + pos[tets[base + 2] * 3 + 2] + pos[tets[base + 3] * 3 + 2]);
      }
      for (let k = 0; k < sideB.length; k++) {
        const base = sideB[k] * 4;
        bx += 0.25 * (pos[tets[base] * 3] + pos[tets[base + 1] * 3] + pos[tets[base + 2] * 3] + pos[tets[base + 3] * 3]);
        by += 0.25 * (pos[tets[base] * 3 + 1] + pos[tets[base + 1] * 3 + 1] + pos[tets[base + 2] * 3 + 1] + pos[tets[base + 3] * 3 + 1]);
        bz += 0.25 * (pos[tets[base] * 3 + 2] + pos[tets[base + 1] * 3 + 2] + pos[tets[base + 2] * 3 + 2] + pos[tets[base + 3] * 3 + 2]);
      }
      let wnx = ax / sideA.length - bx / sideB.length;
      let wny = ay / sideA.length - by / sideB.length;
      let wnz = az / sideA.length - bz / sideB.length;
      const wLen = Math.hypot(wnx, wny, wnz);
      if (wLen > 1e-4) { wnx /= wLen; wny /= wLen; wnz /= wLen; }
      else { wnx = ck.nx; wny = ck.ny; wnz = ck.nz; }

      const px = pos[vi * 3], py = pos[vi * 3 + 1], pz = pos[vi * 3 + 2];
      const sep = 0.0025;
      pos[vi * 3] = px + wnx * sep;
      pos[vi * 3 + 1] = py + wny * sep;
      pos[vi * 3 + 2] = pz + wnz * sep;
      pos[vj * 3] = px - wnx * sep;
      pos[vj * 3 + 1] = py - wny * sep;
      pos[vj * 3 + 2] = pz - wnz * sep;

      this.prevPos[vj * 3] = this.prevPos[vi * 3] - wnx * sep;
      this.prevPos[vj * 3 + 1] = this.prevPos[vi * 3 + 1] - wny * sep;
      this.prevPos[vj * 3 + 2] = this.prevPos[vi * 3 + 2] - wnz * sep;

      // Elastic strain-energy release separation impulse (clean visible separation as chunks cleave apart!)
      const vRel = 0.34;
      this.vel[vj * 3] = this.vel[vi * 3] - wnx * vRel;
      this.vel[vj * 3 + 1] = this.vel[vi * 3 + 1] - wny * vRel;
      this.vel[vj * 3 + 2] = this.vel[vi * 3 + 2] - wnz * vRel;
      this.vel[vi * 3] += wnx * vRel;
      this.vel[vi * 3 + 1] += wny * vRel;
      this.vel[vi * 3 + 2] += wnz * vRel;

      this.restPos[vj * 3] = this.restPos[vi * 3];
      this.restPos[vj * 3 + 1] = this.restPos[vi * 3 + 1];
      this.restPos[vj * 3 + 2] = this.restPos[vi * 3 + 2];

      this.splitOrigin[vj] = this.splitOrigin[vi];
      this.isSplitVert[vi] = 1;
      this.isSplitVert[vj] = 1;
      const nd = this.splitDepth[vi] + 1;
      this.splitDepth[vi] = nd;
      this.splitDepth[vj] = nd;
      this.damage[vi] = 0.0;
      this.damage[vj] = 0.0;

      for (let k = 0; k < sideB.length; k++) {
        const base = sideB[k] * 4;
        for (let c = 0; c < 4; c++) {
          if (tets[base + c] === vi) tets[base + c] = vj;
        }
      }

      // Exact mass conservation across vi and vj
      let mA = 0, mB = 0;
      for (let k = 0; k < sideA.length; k++) mA += 0.25 * this.restVol[sideA[k]] * this.density;
      for (let k = 0; k < sideB.length; k++) mB += 0.25 * this.restVol[sideB[k]] * this.density;
      this.mass[vi] = Math.max(mA, 1e-6);
      this.mass[vj] = Math.max(mB, 1e-6);
      this.invMass[vi] = 1.0 / this.mass[vi];
      this.invMass[vj] = 1.0 / this.mass[vj];

      this.splitCount++;
      return true;
    }

    computeBounds() {
      let cx = 0, cy = 0, cz = 0, mSum = 0;
      let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9;
      for (let i = 0; i < this.numVertices; i++) {
        const x = this.pos[i * 3], y = this.pos[i * 3 + 1], z = this.pos[i * 3 + 2];
        const m = this.mass[i];
        cx += x * m; cy += y * m; cz += z * m; mSum += m;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      const inv = 1 / (mSum || 1);
      return {
        cx: cx * inv, cy: cy * inv, cz: cz * inv,
        minX, minY, minZ, maxX, maxY, maxZ,
        rx: 0.5 * (maxX - minX), ry: 0.5 * (maxY - minY), rz: 0.5 * (maxZ - minZ)
      };
    }

    // Pack GPU vertex buffer (12 floats per vertex = 48 bytes):
    // pos(3), norm(3), restPos(3), meta(isFracture, jellyId, damage)
    // Exterior smooth skin triangles receive 1-level Curved Phong Tessellation (4 sub-tris) -> silky curved silhouette!
    // Fracture walls receive smooth fracture-wall normals (strictly separated from exterior skin normals -> crisp cut lip + glossy conchoidal interior)!
    packRenderVertices(outBuffer, jellyIndex) {
      const tris = this.boundaryTris;
      const isFrac = this.boundaryIsFracture;
      const triCount = tris.length / 3;
      const pos = this.pos;
      const rp = this.restPos;
      const dmg = this.damage;
      const isSplit = this.isSplitVert;

      if (!this._skinNorm || this._skinNorm.length < this.maxVertices * 3) {
        this._skinNorm = new Float32Array(this.maxVertices * 3);
        this._fracNorm = new Float32Array(this.maxVertices * 3);
      }
      const sn = this._skinNorm;
      const fn = this._fracNorm;
      sn.fill(0, 0, this.numVertices * 3);
      fn.fill(0, 0, this.numVertices * 3);

      // 1. Accumulate separate smooth normals for exterior skin vs interior fracture walls!
      for (let f = 0; f < triCount; f++) {
        const a = tris[f * 3], b = tris[f * 3 + 1], c = tris[f * 3 + 2];
        const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
        const e1x = pos[b * 3] - ax, e1y = pos[b * 3 + 1] - ay, e1z = pos[b * 3 + 2] - az;
        const e2x = pos[c * 3] - ax, e2y = pos[c * 3 + 1] - ay, e2z = pos[c * 3 + 2] - az;
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;
        const dst = isFrac[f] ? fn : sn;
        dst[a * 3] += nx; dst[a * 3 + 1] += ny; dst[a * 3 + 2] += nz;
        dst[b * 3] += nx; dst[b * 3 + 1] += ny; dst[b * 3 + 2] += nz;
        dst[c * 3] += nx; dst[c * 3 + 1] += ny; dst[c * 3 + 2] += nz;
      }

      // Normalize accumulated skin & fracture normals
      for (let i = 0; i < this.numVertices; i++) {
        const o = i * 3;
        let l = Math.hypot(sn[o], sn[o + 1], sn[o + 2]);
        if (l > 1e-7) { sn[o] /= l; sn[o + 1] /= l; sn[o + 2] /= l; }
        l = Math.hypot(fn[o], fn[o + 1], fn[o + 2]);
        if (l > 1e-7) { fn[o] /= l; fn[o + 1] /= l; fn[o + 2] /= l; }
      }

      let ptr = 0;
      const emitV = (px, py, pz, nx, ny, nz, rx, ry, rz, fracVal, dmVal) => {
        outBuffer[ptr++] = px; outBuffer[ptr++] = py; outBuffer[ptr++] = pz;
        outBuffer[ptr++] = nx; outBuffer[ptr++] = ny; outBuffer[ptr++] = nz;
        outBuffer[ptr++] = rx; outBuffer[ptr++] = ry; outBuffer[ptr++] = rz;
        outBuffer[ptr++] = fracVal; outBuffer[ptr++] = jellyIndex; outBuffer[ptr++] = dmVal;
      };

      const phongMid = (paX, paY, paZ, naX, naY, naZ, pbX, pbY, pbZ, nbX, nbY, nbZ, alpha) => {
        const mx = 0.5 * (paX + pbX), my = 0.5 * (paY + pbY), mz = 0.5 * (paZ + pbZ);
        if (alpha <= 0.001) return [mx, my, mz];
        const da = (mx - paX) * naX + (my - paY) * naY + (mz - paZ) * naZ;
        const db = (mx - pbX) * nbX + (my - pbY) * nbY + (mz - pbZ) * nbZ;
        const qx = mx - 0.5 * (da * naX + db * nbX);
        const qy = my - 0.5 * (da * naY + db * nbY);
        const qz = mz - 0.5 * (da * naZ + db * nbZ);
        let ox = mx + (qx - mx) * alpha;
        let oy = my + (qy - my) * alpha;
        let oz = mz + (qz - mz) * alpha;
        // Keep floor-resting bottom flush with bench without dipping below y=0.008
        if (paY <= 0.015 && pbY <= 0.015) oy = Math.max(0.008, Math.min(oy, 0.014));
        else if (oy < 0.008) oy = 0.008;
        return [ox, oy, oz];
      };

      let vertsEmitted = 0;
      for (let f = 0; f < triCount; f++) {
        const a = tris[f * 3], b = tris[f * 3 + 1], c = tris[f * 3 + 2];
        const ia = a * 3, ib = b * 3, ic = c * 3;
        const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2];
        const bx = pos[ib], by = pos[ib + 1], bz = pos[ib + 2];
        const cx = pos[ic], cy = pos[ic + 1], cz = pos[ic + 2];

        if (isFrac[f]) {
          // Crisp smooth-walled conchoidal interior fracture face!
          const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
          const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
          let fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
          const fl = Math.hypot(fx, fy, fz) || 1;
          fx /= fl; fy /= fl; fz /= fl;

          // Smooth glossy fracture-wall normal (92% smooth + 8% subtle facet micro-breakup) -> silky wet conchoidal gelatin!
          const blendN = (idx) => {
            let nx = fn[idx] * 0.92 + fx * 0.08;
            let ny = fn[idx + 1] * 0.92 + fy * 0.08;
            let nz = fn[idx + 2] * 0.92 + fz * 0.08;
            const nl = Math.hypot(nx, ny, nz) || 1;
            return [nx / nl, ny / nl, nz / nl];
          };
          const nA = blendN(ia), nB = blendN(ib), nC = blendN(ic);
          emitV(ax, ay, az, nA[0], nA[1], nA[2], rp[ia], rp[ia + 1], rp[ia + 2], 1.0, 0.0);
          emitV(bx, by, bz, nB[0], nB[1], nB[2], rp[ib], rp[ib + 1], rp[ib + 2], 1.0, 0.0);
          emitV(cx, cy, cz, nC[0], nC[1], nC[2], rp[ic], rp[ic + 1], rp[ic + 2], 1.0, 0.0);
          vertsEmitted += 3;
          continue;
        }

        // Exterior smooth skin triangle -> 1-level Curved Phong Tessellation (4 smooth sub-triangles!)
        const nax = sn[ia], nay = sn[ia + 1], naz = sn[ia + 2];
        const nbx = sn[ib], nby = sn[ib + 1], nbz = sn[ib + 2];
        const ncx = sn[ic], ncy = sn[ic + 1], ncz = sn[ic + 2];

        // Suppress curvature strictly along crack-seam edges (both endpoints split) so seam stays 100% watertight!
        const aAB = (isSplit[a] && isSplit[b]) ? 0.0 : 0.62;
        const aBC = (isSplit[b] && isSplit[c]) ? 0.0 : 0.62;
        const aCA = (isSplit[c] && isSplit[a]) ? 0.0 : 0.62;

        const pAB = phongMid(ax, ay, az, nax, nay, naz, bx, by, bz, nbx, nby, nbz, aAB);
        const pBC = phongMid(bx, by, bz, nbx, nby, nbz, cx, cy, cz, ncx, ncy, ncz, aBC);
        const pCA = phongMid(cx, cy, cz, ncx, ncy, ncz, ax, ay, az, nax, nay, naz, aCA);

        let nabx = nax + nbx, naby = nay + nby, nabz = naz + nbz;
        let l = Math.hypot(nabx, naby, nabz) || 1; nabx /= l; naby /= l; nabz /= l;
        let nbcx = nbx + ncx, nbcy = nby + ncy, nbcz = nbz + ncz;
        l = Math.hypot(nbcx, nbcy, nbcz) || 1; nbcx /= l; nbcy /= l; nbcz /= l;
        let ncax = ncx + nax, ncay = ncy + nay, ncaz = ncz + naz;
        l = Math.hypot(ncax, ncay, ncaz) || 1; ncax /= l; ncay /= l; ncaz /= l;

        const rax = rp[ia], ray = rp[ia + 1], raz = rp[ia + 2];
        const rbx = rp[ib], rby = rp[ib + 1], rbz = rp[ib + 2];
        const rcx = rp[ic], rcy = rp[ic + 1], rcz = rp[ic + 2];

        const rabx = 0.5 * (rax + rbx), raby = 0.5 * (ray + rby), rabz = 0.5 * (raz + rbz);
        const rbcx = 0.5 * (rbx + rcx), rbcy = 0.5 * (rby + rcy), rbcz = 0.5 * (rbz + rcz);
        const rcax = 0.5 * (rcx + rax), rcay = 0.5 * (rcy + ray), rcaz = 0.5 * (rcz + raz);

        const da = dmg[a], db = dmg[b], dc = dmg[c];
        const dab = 0.5 * (da + db), dbc = 0.5 * (db + dc), dca = 0.5 * (dc + da);

        // Sub-tri 1: (a, ab, ca)
        emitV(ax, ay, az, nax, nay, naz, rax, ray, raz, 0.0, da);
        emitV(pAB[0], pAB[1], pAB[2], nabx, naby, nabz, rabx, raby, rabz, 0.0, dab);
        emitV(pCA[0], pCA[1], pCA[2], ncax, ncay, ncaz, rcax, rcay, rcaz, 0.0, dca);
        // Sub-tri 2: (ab, b, bc)
        emitV(pAB[0], pAB[1], pAB[2], nabx, naby, nabz, rabx, raby, rabz, 0.0, dab);
        emitV(bx, by, bz, nbx, nby, nbz, rbx, rby, rbz, 0.0, db);
        emitV(pBC[0], pBC[1], pBC[2], nbcx, nbcy, nbcz, rbcx, rbcy, rbcz, 0.0, dbc);
        // Sub-tri 3: (ca, bc, c)
        emitV(pCA[0], pCA[1], pCA[2], ncax, ncay, ncaz, rcax, rcay, rcaz, 0.0, dca);
        emitV(pBC[0], pBC[1], pBC[2], nbcx, nbcy, nbcz, rbcx, rbcy, rbcz, 0.0, dbc);
        emitV(cx, cy, cz, ncx, ncy, ncz, rcx, rcy, rcz, 0.0, dc);
        // Sub-tri 4: (ab, bc, ca)
        emitV(pAB[0], pAB[1], pAB[2], nabx, naby, nabz, rabx, raby, rabz, 0.0, dab);
        emitV(pBC[0], pBC[1], pBC[2], nbcx, nbcy, nbcz, rbcx, rbcy, rbcz, 0.0, dbc);
        emitV(pCA[0], pCA[1], pCA[2], ncax, ncay, ncaz, rcax, rcay, rcaz, 0.0, dca);
        vertsEmitted += 12;
      }
      return vertsEmitted;
    }
  }

  App.Scene1Mesh = {
    createFlutedDomeMesh,
    createCushionMesh,
    createPrismTowerMesh,
    JellyBody
  };
})(window);
