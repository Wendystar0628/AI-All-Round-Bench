// XPBD tetrahedral soft-body jelly with volume preservation and strain-based fracture.
// Render surface: boundary faces of the tet lattice, subdivided and projected onto the
// smooth SDF surface at rest, deformed affinely per tet (smooth silhouette + clean cracks).
import { makeRNG } from '../engine/math.js';

export function sdRoundBox(px, py, pz, hx, hy, hz, r) {
  const qx = Math.abs(px) - hx + r, qy = Math.abs(py) - hy + r, qz = Math.abs(pz) - hz + r;
  const mx = Math.max(qx, 0), my = Math.max(qy, 0), mz = Math.max(qz, 0);
  return Math.hypot(mx, my, mz) + Math.min(Math.max(qx, Math.max(qy, qz)), 0) - r;
}
export function sdDome(px, py, pz, R) {
  return Math.max(Math.hypot(px, py, pz) - R, -py);
}
export function sdCylinder(px, py, pz, r, h) {
  const dx = Math.hypot(px, pz) - r;
  const dy = Math.abs(py) - h;
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
}

function sdfGradient(sdf, x, y, z, out) {
  const e = 0.004;
  out[0] = (sdf(x + e, y, z) - sdf(x - e, y, z)) / (2 * e);
  out[1] = (sdf(x, y + e, z) - sdf(x, y - e, z)) / (2 * e);
  out[2] = (sdf(x, y, z + e) - sdf(x, y, z - e)) / (2 * e);
  const l = Math.hypot(out[0], out[1], out[2]) || 1;
  out[0] /= l; out[1] /= l; out[2] /= l;
  return out;
}

// 6-tet decomposition of a cube around the v0-v7 diagonal.
// corner index bits: 1=x, 2=y, 4=z
const CUBE_TETS = [
  [0, 1, 3, 7], [0, 1, 5, 7], [0, 2, 3, 7], [0, 2, 6, 7], [0, 4, 5, 7], [0, 4, 6, 7],
];
const TET_EDGES = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
const TET_FACES = [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]];

export class Jelly {
  constructor(opts) {
    this.name = opts.name || 'jelly';
    this.origin = opts.origin.slice();       // world position of shape local origin
    this.sdf = opts.sdf;                     // local-space SDF, base of shape at local y=0
    this.bounds = opts.bounds;               // {min:[..], max:[..]} local
    this.res = opts.res || 12;
    this.color = opts.color || [0.9, 0.3, 0.35];
    this.softMul = opts.softMul ?? 1;
    this.toughMul = opts.toughMul ?? 1;
    this.density = opts.density ?? 950;
    this.subdiv = opts.subdiv ?? 3;
    this.seed = opts.seed ?? 1234;
    this.onFracture = null;                  // callback(tetIndex, worldPos)
    this._build();
  }

  _build() {
    const rng = makeRNG(this.seed);
    const b = this.bounds;
    const size = [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
    const maxDim = Math.max(size[0], size[1], size[2]);
    const h = maxDim / this.res;
    this.h = h;
    const nx = Math.ceil(size[0] / h), ny = Math.ceil(size[1] / h), nz = Math.ceil(size[2] / h);
    this.grid = [nx, ny, nz];
    const sdf = this.sdf;
    const ox = b.min[0], oy = b.min[1], oz = b.min[2];

    // inside cells
    const inside = new Uint8Array(nx * ny * nz);
    let cellCount = 0;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const cx = ox + (i + 0.5) * h, cy = oy + (j + 0.5) * h, cz = oz + (k + 0.5) * h;
      if (sdf(cx, cy, cz) < 0) { inside[(k * ny + j) * nx + i] = 1; cellCount++; }
    }
    this.cellCount = cellCount;

    // vertex map: grid point -> particle index
    const vmap = new Int32Array((nx + 1) * (ny + 1) * (nz + 1)).fill(-1);
    const gidx = (i, j, k) => (k * (ny + 1) + j) * (nx + 1) + i;
    const positions = [];
    const addVert = (i, j, k) => {
      const gi = gidx(i, j, k);
      if (vmap[gi] >= 0) return vmap[gi];
      const idx = positions.length / 3;
      vmap[gi] = idx;
      positions.push(ox + i * h, oy + j * h, oz + k * h);
      return idx;
    };
    const cornerOff = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const tets = [];
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!inside[(k * ny + j) * nx + i]) continue;
      const c = cornerOff.map(([di, dj, dk]) => addVert(i + di, j + dj, k + dk));
      for (const t of CUBE_TETS) tets.push([c[t[0]], c[t[1]], c[t[2]], c[t[3]]]);
    }

    const n = positions.length / 3;
    this.nParticles = n;
    this.pos = new Float32Array(positions);           // local coords
    this.rest = new Float32Array(positions);
    this.vel = new Float32Array(n * 3);
    this.prev = new Float32Array(n * 3);
    this.normal = new Float32Array(n * 3);
    const totalMass = cellCount * h * h * h * this.density;
    this.particleMass = totalMass / n;
    this.invMass = new Float32Array(n).fill(1 / this.particleMass);

    const nt = tets.length;
    this.nTets = nt;
    this.tetCorners = new Uint32Array(nt * 4);
    this.tetRest6V = new Float32Array(nt);
    this.tetState = new Uint8Array(nt);               // 0 attached, 1 detached
    this.tetThreshold = new Float32Array(nt);
    this.tetStrain = new Float32Array(nt);
    for (let t = 0; t < nt; t++) {
      const [a, b2, c, d] = tets[t];
      this.tetCorners[t * 4] = a; this.tetCorners[t * 4 + 1] = b2;
      this.tetCorners[t * 4 + 2] = c; this.tetCorners[t * 4 + 3] = d;
      this.tetRest6V[t] = this._tet6V(a, b2, c, d, this.rest);
      this.tetThreshold[t] = 0.8 + 0.4 * rng();
    }
    // attached reference count per particle (for fracture cloning)
    this.attRef = new Uint16Array(n);
    for (let t = 0; t < nt; t++) for (let c = 0; c < 4; c++) this.attRef[this.tetCorners[t * 4 + c]]++;

    // constraints: 6 edges + 1 volume per tet
    this.edgeA = new Uint32Array(nt * 6);
    this.edgeB = new Uint32Array(nt * 6);
    this.edgeRest = new Float32Array(nt * 6);
    this.edgeLambda = new Float32Array(nt * 6);
    this.volLambda = new Float32Array(nt);
    this.shapeLambda = new Float32Array(n);
    for (let t = 0; t < nt; t++) {
      for (let e = 0; e < 6; e++) {
        const [i0, i1] = TET_EDGES[e];
        const a = this.tetCorners[t * 4 + i0], b2 = this.tetCorners[t * 4 + i1];
        this.edgeA[t * 6 + e] = a; this.edgeB[t * 6 + e] = b2;
        this.edgeRest[t * 6 + e] = this._dist(a, b2, this.rest);
      }
    }

    // runtime material params (set via setMaterial)
    this.compliance = 1e-4;
    this.volCompliance = 2e-6;
    this.shapeCompliance = 0.03;
    this.damping = 1.2;
    this.fractureBase = 0.5;
    this.gravity = -9.81;
    this.awake = true;
    this.sleepTimer = 0;
    this.fractureDirty = true;
    this.frameCount = 0;
    this._buildRenderMesh();
  }

  _dist(a, b, arr) {
    const dx = arr[a * 3] - arr[b * 3], dy = arr[a * 3 + 1] - arr[b * 3 + 1], dz = arr[a * 3 + 2] - arr[b * 3 + 2];
    return Math.hypot(dx, dy, dz);
  }

  _tet6V(a, b, c, d, arr) {
    const ax = arr[a * 3], ay = arr[a * 3 + 1], az = arr[a * 3 + 2];
    const e1x = arr[b * 3] - ax, e1y = arr[b * 3 + 1] - ay, e1z = arr[b * 3 + 2] - az;
    const e2x = arr[c * 3] - ax, e2y = arr[c * 3 + 1] - ay, e2z = arr[c * 3 + 2] - az;
    const e3x = arr[d * 3] - ax, e3y = arr[d * 3 + 1] - ay, e3z = arr[d * 3 + 2] - az;
    return e1x * (e2y * e3z - e2z * e3y) + e1y * (e2z * e3x - e2x * e3z) + e1z * (e2x * e3y - e2y * e3x);
  }

  setMaterial({ softness, toughness }) {
    // softness, toughness in [0,1]
    const s = Math.min(1, Math.max(0, softness * this.softMul));
    const t = Math.min(1, Math.max(0, toughness * this.toughMul));
    this.compliance = 8e-4 + s * s * 5.2e-3;
    this.volCompliance = this.compliance * 0.025;
    this.shapeCompliance = 0.008 + s * 0.03;
    this.damping = 2.0 - s * 1.5;
    this.fractureBase = (0.35 + t * 2.2) * (0.7 + 0.6 * s);
  }

  worldPos(i, out) {
    out[0] = this.pos[i * 3] + this.origin[0];
    out[1] = this.pos[i * 3 + 1] + this.origin[1];
    out[2] = this.pos[i * 3 + 2] + this.origin[2];
    return out;
  }

  // ---------------- simulation ----------------
  step(dt, colliders) {
    if (!this.awake) return;
    const sub = 2;
    const h = dt / sub;
    for (let s = 0; s < sub; s++) this._substep(h, colliders);
    this.frameCount++;
    if (this.frameCount % 2 === 0) this._checkFracture();
    // sleep detection
    let maxV = 0;
    for (let i = 0; i < this.nParticles * 3; i += 3) {
      const v = Math.abs(this.vel[i]) + Math.abs(this.vel[i + 1]) + Math.abs(this.vel[i + 2]);
      if (v > maxV) maxV = v;
    }
    if (maxV < 0.06) {
      this.sleepTimer += dt;
      if (this.sleepTimer > 1.2) this.awake = false;
    } else this.sleepTimer = 0;
  }

  wake() { this.awake = true; this.sleepTimer = 0; }

  _substep(dt, colliders) {
    const n = this.nParticles;
    const pos = this.pos, vel = this.vel, prev = this.prev;
    const g = this.gravity * dt;
    const damp = Math.max(0, 1 - this.damping * dt);
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      vel[i3 + 1] += g;
      vel[i3] *= damp; vel[i3 + 1] *= damp; vel[i3 + 2] *= damp;
      prev[i3] = pos[i3]; prev[i3 + 1] = pos[i3 + 1]; prev[i3 + 2] = pos[i3 + 2];
      pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
    }
    this.edgeLambda.fill(0);
    this.volLambda.fill(0);
    this.shapeLambda.fill(0);
    const iters = 2;
    for (let it = 0; it < iters; it++) {
      this._solveEdges(dt);
      this._solveVolumes(dt);
      this._solveShapeMatching(dt);
    }
    this._collide(colliders, dt);
    const invDt = 1 / dt;
    for (let i = 0; i < n * 3; i++) vel[i] = (pos[i] - prev[i]) * invDt;
  }

  _solveEdges(dt) {
    const pos = this.pos, invMass = this.invMass;
    const alpha = this.compliance / (dt * dt);
    const nt = this.nTets;
    for (let t = 0; t < nt; t++) {
      for (let e = 0; e < 6; e++) {
        const ci = t * 6 + e;
        const a = this.edgeA[ci], b = this.edgeB[ci];
        const a3 = a * 3, b3 = b * 3;
        let dx = pos[a3] - pos[b3], dy = pos[a3 + 1] - pos[b3 + 1], dz = pos[a3 + 2] - pos[b3 + 2];
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-9) continue;
        const C = len - this.edgeRest[ci];
        const wa = invMass[a], wb = invMass[b];
        const wsum = wa + wb + alpha;
        const dl = (-C - alpha * this.edgeLambda[ci]) / wsum;
        this.edgeLambda[ci] += dl;
        const nx = dx / len, ny = dy / len, nz = dz / len;
        pos[a3] += nx * dl * wa; pos[a3 + 1] += ny * dl * wa; pos[a3 + 2] += nz * dl * wa;
        pos[b3] -= nx * dl * wb; pos[b3 + 1] -= ny * dl * wb; pos[b3 + 2] -= nz * dl * wb;
      }
    }
  }

  _solveVolumes(dt) {
    const pos = this.pos, invMass = this.invMass;
    const alpha = this.volCompliance / (dt * dt);
    const nt = this.nTets;
    for (let t = 0; t < nt; t++) {
      const c0 = this.tetCorners[t * 4], c1 = this.tetCorners[t * 4 + 1], c2 = this.tetCorners[t * 4 + 2], c3 = this.tetCorners[t * 4 + 3];
      const p0 = c0 * 3, p1 = c1 * 3, p2 = c2 * 3, p3 = c3 * 3;
      const e1x = pos[p1] - pos[p0], e1y = pos[p1 + 1] - pos[p0 + 1], e1z = pos[p1 + 2] - pos[p0 + 2];
      const e2x = pos[p2] - pos[p0], e2y = pos[p2 + 1] - pos[p0 + 1], e2z = pos[p2 + 2] - pos[p0 + 2];
      const e3x = pos[p3] - pos[p0], e3y = pos[p3 + 1] - pos[p0 + 1], e3z = pos[p3 + 2] - pos[p0 + 2];
      const sixV = e1x * (e2y * e3z - e2z * e3y) + e1y * (e2z * e3x - e2x * e3z) + e1z * (e2x * e3y - e2y * e3x);
      const C = sixV - this.tetRest6V[t];
      // gradients
      const g1x = e2y * e3z - e2z * e3y, g1y = e2z * e3x - e2x * e3z, g1z = e2x * e3y - e2y * e3x;
      const g2x = e3y * e1z - e3z * e1y, g2y = e3z * e1x - e3x * e1z, g2z = e3x * e1y - e3y * e1x;
      const g3x = e1y * e2z - e1z * e2y, g3y = e1z * e2x - e1x * e2z, g3z = e1x * e2y - e1y * e2x;
      const g0x = -(g1x + g2x + g3x), g0y = -(g1y + g2y + g3y), g0z = -(g1z + g2z + g3z);
      const w0 = invMass[c0], w1 = invMass[c1], w2 = invMass[c2], w3 = invMass[c3];
      const denom = w0 * (g0x * g0x + g0y * g0y + g0z * g0z) + w1 * (g1x * g1x + g1y * g1y + g1z * g1z)
        + w2 * (g2x * g2x + g2y * g2y + g2z * g2z) + w3 * (g3x * g3x + g3y * g3y + g3z * g3z) + alpha;
      if (denom < 1e-12) continue;
      const dl = (-C - alpha * this.volLambda[t]) / denom;
      this.volLambda[t] += dl;
      pos[p0] += g0x * dl * w0; pos[p0 + 1] += g0y * dl * w0; pos[p0 + 2] += g0z * dl * w0;
      pos[p1] += g1x * dl * w1; pos[p1 + 1] += g1y * dl * w1; pos[p1 + 2] += g1z * dl * w1;
      pos[p2] += g2x * dl * w2; pos[p2 + 1] += g2y * dl * w2; pos[p2 + 2] += g2z * dl * w2;
      pos[p3] += g3x * dl * w3; pos[p3 + 1] += g3y * dl * w3; pos[p3 + 2] += g3z * dl * w3;
    }
  }

  // Weak shape matching: resists deformation (prevents gravity sag, restores shape)
  // while allowing free rigid-body motion (sliding / toppling).
  _solveShapeMatching(dt) {
    const n = this.nParticles, pos = this.pos, rest = this.rest;
    const attached = this.pAttached;
    let cx = 0, cy = 0, cz = 0, qx = 0, qy = 0, qz = 0, cnt = 0;
    for (let i = 0; i < n; i++) {
      if (!attached[i]) continue;
      cnt++;
      cx += pos[i * 3]; cy += pos[i * 3 + 1]; cz += pos[i * 3 + 2];
      qx += rest[i * 3]; qy += rest[i * 3 + 1]; qz += rest[i * 3 + 2];
    }
    if (cnt < 8) return;
    cx /= cnt; cy /= cnt; cz /= cnt; qx /= cnt; qy /= cnt; qz /= cnt;
    // covariance A = Σ (p-c)(q-c0)^T
    let a00 = 0, a01 = 0, a02 = 0, a10 = 0, a11 = 0, a12 = 0, a20 = 0, a21 = 0, a22 = 0;
    for (let i = 0; i < n; i++) {
      if (!attached[i]) continue;
      const px = pos[i * 3] - cx, py = pos[i * 3 + 1] - cy, pz = pos[i * 3 + 2] - cz;
      const qxx = rest[i * 3] - qx, qyy = rest[i * 3 + 1] - qy, qzz = rest[i * 3 + 2] - qz;
      a00 += px * qxx; a01 += px * qyy; a02 += px * qzz;
      a10 += py * qxx; a11 += py * qyy; a12 += py * qzz;
      a20 += pz * qxx; a21 += pz * qyy; a22 += pz * qzz;
    }
    // polar decomposition: R = A (A^T A)^-1/2 via iteration R <- 0.5 (R + R^-T)
    let r00 = a00, r01 = a01, r02 = a02, r10 = a10, r11 = a11, r12 = a12, r20 = a20, r21 = a21, r22 = a22;
    for (let it = 0; it < 6; it++) {
      const det = r00 * (r11 * r22 - r12 * r21) - r01 * (r10 * r22 - r12 * r20) + r02 * (r10 * r21 - r11 * r20);
      if (Math.abs(det) < 1e-12) break;
      const id = 1 / det;
      // inverse
      const i00 = (r11 * r22 - r12 * r21) * id, i01 = (r02 * r21 - r01 * r22) * id, i02 = (r01 * r12 - r02 * r11) * id;
      const i10 = (r12 * r20 - r10 * r22) * id, i11 = (r00 * r22 - r02 * r20) * id, i12 = (r02 * r10 - r00 * r12) * id;
      const i20 = (r10 * r21 - r11 * r20) * id, i21 = (r01 * r20 - r00 * r21) * id, i22 = (r00 * r11 - r01 * r10) * id;
      // R^-T = transpose of inverse
      const n00 = 0.5 * (r00 + i00), n01 = 0.5 * (r01 + i10), n02 = 0.5 * (r02 + i20);
      const n10 = 0.5 * (r10 + i01), n11 = 0.5 * (r11 + i11), n12 = 0.5 * (r12 + i21);
      const n20 = 0.5 * (r20 + i02), n21 = 0.5 * (r21 + i12), n22 = 0.5 * (r22 + i22);
      r00 = n00; r01 = n01; r02 = n02; r10 = n10; r11 = n11; r12 = n12; r20 = n20; r21 = n21; r22 = n22;
    }
    const alpha = this.shapeCompliance / (dt * dt);
    const invMass = this.invMass;
    for (let i = 0; i < n; i++) {
      if (!attached[i]) continue;
      const qxx = rest[i * 3] - qx, qyy = rest[i * 3 + 1] - qy, qzz = rest[i * 3 + 2] - qz;
      const gx = r00 * qxx + r01 * qyy + r02 * qzz + cx;
      const gy = r10 * qxx + r11 * qyy + r12 * qzz + cy;
      const gz = r20 * qxx + r21 * qyy + r22 * qzz + cz;
      let dx = pos[i * 3] - gx, dy = pos[i * 3 + 1] - gy, dz = pos[i * 3 + 2] - gz;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-9) continue;
      const w = invMass[i];
      const dl = (-len - alpha * this.shapeLambda[i]) / (w + alpha);
      this.shapeLambda[i] += dl;
      const nx = dx / len, ny = dy / len, nz = dz / len;
      pos[i * 3] += nx * dl * w; pos[i * 3 + 1] += ny * dl * w; pos[i * 3 + 2] += nz * dl * w;
    }
  }

  // colliders: { tableY, tableMin:[x,z], tableMax:[x,z], floorY, bounds:{min,max}, balls:[{pos,radius,invMass,vel}] }
  _collide(colliders, dt) {
    const pos = this.pos, vel = this.vel, prev = this.prev;
    const n = this.nParticles;
    const o = this.origin;
    const friction = 0.35;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const wx = pos[i3] + o[0], wy = pos[i3 + 1] + o[1], wz = pos[i3 + 2] + o[2];
      // table top
      if (colliders.tableY !== undefined && wy < colliders.tableY &&
          wx > colliders.tableMin[0] && wx < colliders.tableMax[0] &&
          wz > colliders.tableMin[1] && wz < colliders.tableMax[1]) {
        pos[i3 + 1] += colliders.tableY - wy;
        // friction: pull tangential position back toward prev
        pos[i3] += (prev[i3] - pos[i3]) * friction;
        pos[i3 + 2] += (prev[i3 + 2] - pos[i3 + 2]) * friction;
      } else if (wy < colliders.floorY) {
        pos[i3 + 1] += colliders.floorY - wy;
        pos[i3] += (prev[i3] - pos[i3]) * friction;
        pos[i3 + 2] += (prev[i3 + 2] - pos[i3 + 2]) * friction;
      }
      // balls
      if (colliders.balls) {
        for (const ball of colliders.balls) {
          if (!ball.active) continue;
          const dx = wx - ball.pos[0], dy = wy - ball.pos[1], dz = wz - ball.pos[2];
          const d2 = dx * dx + dy * dy + dz * dz;
          const r = ball.radius;
          if (d2 < r * r && d2 > 1e-12) {
            const d = Math.sqrt(d2);
            const nx = dx / d, ny = dy / d, nz = dz / d;
            const pen = (r - d) * 0.6; // soft contact: allow slight penetration per substep
            const wp = this.invMass[i], wb = ball.invMass;
            const wsum = wp + wb;
            // move particle out (local coords)
            pos[i3] += nx * pen * (wp / wsum);
            pos[i3 + 1] += ny * pen * (wp / wsum);
            pos[i3 + 2] += nz * pen * (wp / wsum);
            // reaction on ball
            ball.pos[0] -= nx * pen * (wb / wsum);
            ball.pos[1] -= ny * pen * (wb / wsum);
            ball.pos[2] -= nz * pen * (wb / wsum);
            ball.contactImpulse = (ball.contactImpulse || 0) + pen * this.particleMass;
            this.awake = true; this.sleepTimer = 0;
            // friction against ball surface
            const tvx = vel[i3] - ball.vel[0], tvy = vel[i3 + 1] - ball.vel[1], tvz = vel[i3 + 2] - ball.vel[2];
            const vn = tvx * nx + tvy * ny + tvz * nz;
            const tx = tvx - vn * nx, ty = tvy - vn * ny, tz = tvz - vn * nz;
            vel[i3] -= tx * 0.4; vel[i3 + 1] -= ty * 0.4; vel[i3 + 2] -= tz * 0.4;
          }
        }
      }
      // world bounds (soft walls)
      const B = colliders.bounds;
      if (B) {
        const lx = pos[i3], ly = pos[i3 + 1], lz = pos[i3 + 2];
        const wx2 = lx + o[0], wy2 = ly + o[1], wz2 = lz + o[2];
        if (wx2 < B.min[0]) pos[i3] += B.min[0] - wx2;
        if (wx2 > B.max[0]) pos[i3] -= wx2 - B.max[0];
        if (wz2 < B.min[2]) pos[i3 + 2] += B.min[2] - wz2;
        if (wz2 > B.max[2]) pos[i3 + 2] -= wz2 - B.max[2];
        if (wy2 > B.max[1]) pos[i3 + 1] -= wy2 - B.max[1];
      }
    }
  }

  // ---------------- fracture ----------------
  _checkFracture() {
    const pos = this.pos;
    // raw strain per tet
    for (let t = 0; t < this.nTets; t++) {
      if (this.tetState[t] === 1) { this.tetStrain[t] = 0; continue; }
      const c0 = this.tetCorners[t * 4], c1 = this.tetCorners[t * 4 + 1], c2 = this.tetCorners[t * 4 + 2], c3 = this.tetCorners[t * 4 + 3];
      let maxStrain = 0;
      const corners = [c0, c1, c2, c3];
      for (let e = 0; e < 6; e++) {
        const [i0, i1] = TET_EDGES[e];
        const a = corners[i0], b = corners[i1];
        const rest = this.edgeRest[t * 6 + e];
        if (rest < 1e-9) continue;
        const dx = pos[a * 3] - pos[b * 3], dy = pos[a * 3 + 1] - pos[b * 3 + 1], dz = pos[a * 3 + 2] - pos[b * 3 + 2];
        // tension only: cracks are driven by stretching, not compression
        const s = Math.hypot(dx, dy, dz) / rest - 1;
        if (s > maxStrain) maxStrain = s;
      }
      const sixV = this._tet6V(c0, c1, c2, c3, pos);
      const rest6V = this.tetRest6V[t];
      const volStrain = Math.max(0, sixV / rest6V - 1);
      this.tetStrain[t] = Math.max(0, maxStrain) + 0.6 * volStrain;
    }
    // smooth strain over face-neighbors: a crack needs a region of high stress
    let anyBroken = false;
    let brokenThisCheck = 0;
    const MAX_BREAK_PER_CHECK = 30; // finite crack propagation speed
    this.maxSmoothedStrain = 0;
    for (let t = 0; t < this.nTets; t++) {
      if (this.tetState[t] === 1) continue;
      const nbs = this.tetNeighbors[t];
      let sum = this.tetStrain[t] * 2, cnt = 2;
      for (let k = 0; k < nbs.length; k++) {
        const nb = nbs[k];
        if (this.tetState[nb] === 1) continue;
        sum += this.tetStrain[nb]; cnt++;
      }
      const strain = sum / cnt;
      if (strain > this.maxSmoothedStrain) this.maxSmoothedStrain = strain;
      const threshold = this.fractureBase * this.tetThreshold[t];
      if (strain > threshold && brokenThisCheck < MAX_BREAK_PER_CHECK) {
        this._detachTet(t);
        anyBroken = true;
        brokenThisCheck++;
      }
    }
    if (anyBroken) {
      this.fractureDirty = true;
      this._buildBoundaryFaces();
      this._buildRenderMesh();
    }
  }

  _detachTet(t) {
    this.tetState[t] = 1;
    const corners = [0, 1, 2, 3].map(c => this.tetCorners[t * 4 + c]);
    // clone corners still referenced by other attached tets
    const newCorners = corners.slice();
    for (let c = 0; c < 4; c++) {
      const p = corners[c];
      this.attRef[p]--;
      if (this.attRef[p] > 0) {
        // clone particle
        const np = this.nParticles;
        this._growParticles(1);
        this.pos[np * 3] = this.pos[p * 3]; this.pos[np * 3 + 1] = this.pos[p * 3 + 1]; this.pos[np * 3 + 2] = this.pos[p * 3 + 2];
        this.rest[np * 3] = this.rest[p * 3]; this.rest[np * 3 + 1] = this.rest[p * 3 + 1]; this.rest[np * 3 + 2] = this.rest[p * 3 + 2];
        this.vel[np * 3] = this.vel[p * 3]; this.vel[np * 3 + 1] = this.vel[p * 3 + 1]; this.vel[np * 3 + 2] = this.vel[p * 3 + 2];
        this.prev[np * 3] = this.prev[p * 3]; this.prev[np * 3 + 1] = this.prev[p * 3 + 1]; this.prev[np * 3 + 2] = this.prev[p * 3 + 2];
        this.invMass[np] = this.invMass[p];
        this.attRef[np] = 0;
        newCorners[c] = np;
      }
    }
    // remap tet corners + its constraints
    for (let c = 0; c < 4; c++) this.tetCorners[t * 4 + c] = newCorners[c];
    for (let e = 0; e < 6; e++) {
      const [i0, i1] = TET_EDGES[e];
      this.edgeA[t * 6 + e] = newCorners[i0];
      this.edgeB[t * 6 + e] = newCorners[i1];
    }
    // cascade: weaken direct neighbors (tets sharing a corner particle)
    const weakened = new Set();
    for (let c = 0; c < 4; c++) {
      const p = newCorners[c];
      for (let t2 = 0; t2 < this.nTets; t2++) {
        if (t2 === t || this.tetState[t2] === 1) continue;
        for (let c2 = 0; c2 < 4; c2++) {
          if (this.tetCorners[t2 * 4 + c2] === p) { weakened.add(t2); break; }
        }
      }
    }
    for (const t2 of weakened) this.tetThreshold[t2] = Math.max(0.6, this.tetThreshold[t2] * 0.94);
    if (this.onFracture) {
      const wp = [0, 0, 0];
      this.worldPos(newCorners[0], wp);
      this.onFracture(t, wp);
    }
  }

  _growParticles(extra) {
    const n = this.nParticles;
    const grow = (arr, stride) => {
      const na = new arr.constructor((n + extra) * stride);
      na.set(arr);
      return na;
    };
    this.pos = grow(this.pos, 3);
    this.rest = grow(this.rest, 3);
    this.vel = grow(this.vel, 3);
    this.prev = grow(this.prev, 3);
    this.normal = grow(this.normal, 3);
    const nm = new Float32Array(n + extra); nm.set(this.invMass); this.invMass = nm;
    const na = new Uint16Array(n + extra); na.set(this.attRef); this.attRef = na;
    const np2 = new Uint8Array(n + extra); if (this.pAttached) np2.set(this.pAttached); this.pAttached = np2;
    const nl = new Float32Array(n + extra); nl.set(this.shapeLambda); this.shapeLambda = nl;
    this.nParticles = n + extra;
  }

  // ---------------- boundary faces + render mesh ----------------
  _buildBoundaryFaces() {
    // face key -> count; faces are (tet, localFaceIdx)
    const map = new Map();
    const faces = [];
    for (let t = 0; t < this.nTets; t++) {
      for (let f = 0; f < 4; f++) {
        const [i0, i1, i2] = TET_FACES[f];
        const a = this.tetCorners[t * 4 + i0], b = this.tetCorners[t * 4 + i1], c = this.tetCorners[t * 4 + i2];
        const key = [a, b, c].sort((x, y) => x - y).join(',');
        const entry = map.get(key);
        if (entry) { entry.count++; entry.tets.push(t); }
        else map.set(key, { count: 1, tets: [t], face: f, verts: [a, b, c] });
      }
    }
    this.boundaryFaces = [];
    // face-adjacency between tets (for strain smoothing in the fracture criterion)
    this.tetNeighbors = Array.from({ length: this.nTets }, () => []);
    for (const entry of map.values()) {
      if (entry.count === 1) {
        this.boundaryFaces.push({ tet: entry.tets[0], face: entry.face, verts: entry.verts });
      } else if (entry.count === 2) {
        const [t0, t1] = entry.tets;
        this.tetNeighbors[t0].push(t1);
        this.tetNeighbors[t1].push(t0);
      }
    }
    // mask of particles belonging to still-attached tets (shape matching only applies to these)
    if (!this.pAttached || this.pAttached.length < this.nParticles) this.pAttached = new Uint8Array(this.nParticles);
    this.pAttached.fill(0);
    for (let t = 0; t < this.nTets; t++) {
      if (this.tetState[t] === 1) continue;
      for (let c = 0; c < 4; c++) this.pAttached[this.tetCorners[t * 4 + c]] = 1;
    }
  }

  _buildRenderMesh() {
    if (!this.boundaryFaces) this._buildBoundaryFaces();
    const k = this.subdiv;
    const sdf = this.sdf;
    const grad = [0, 0, 0];
    const vertsPerFace = (k + 1) * (k + 2) / 2;
    const trisPerFace = k * k;
    const F = this.boundaryFaces.length;
    // sub-vertex data
    this.rvTet = new Uint32Array(F * vertsPerFace);
    this.rvBary = new Float32Array(F * vertsPerFace * 4);
    this.rvRestNormal = new Float32Array(F * vertsPerFace * 3);
    this.rIndices = new Uint32Array(F * trisPerFace * 3);
    const baryList = [];
    for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) baryList.push([i / k, j / k, 1 - (i + j) / k]);
    // triangle connectivity pattern within one face (local vertex ids)
    const vidx = (i, j) => { let c = 0; for (let ii = 0; ii < i; ii++) c += (k - ii + 1); return c + j; };
    const pattern = [];
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k - i; j++) {
        pattern.push(vidx(i, j), vidx(i + 1, j), vidx(i, j + 1));
        if (i + j < k - 1) pattern.push(vidx(i + 1, j), vidx(i + 1, j + 1), vidx(i, j + 1));
      }
    }
    // replicate pattern per face with vertex offset (winding fixed per face below)
    // (indices are written inside the face loop after computing the flip flag)
    // per-face vertex data
    const rest = this.rest;
    const tmpN = [0, 0, 0];
    for (let f = 0; f < F; f++) {
      const bf = this.boundaryFaces[f];
      const t = bf.tet;
      const [li0, li1, li2] = TET_FACES[bf.face];
      const oppIdx = [0, 1, 2, 3].find(x => x !== li0 && x !== li1 && x !== li2);
      const c0 = this.tetCorners[t * 4 + li0], c1 = this.tetCorners[t * 4 + li1], c2 = this.tetCorners[t * 4 + li2];
      const c3 = this.tetCorners[t * 4 + oppIdx];
      // rest positions of the 4 tet corners
      const r0 = [rest[c0 * 3], rest[c0 * 3 + 1], rest[c0 * 3 + 2]];
      const r1 = [rest[c1 * 3], rest[c1 * 3 + 1], rest[c1 * 3 + 2]];
      const r2 = [rest[c2 * 3], rest[c2 * 3 + 1], rest[c2 * 3 + 2]];
      const r3 = [rest[c3 * 3], rest[c3 * 3 + 1], rest[c3 * 3 + 2]];
      // barycentric solve helper: p = r0 + u*(r1-r0) + v*(r2-r0) + w*(r3-r0)
      const e1 = [r1[0] - r0[0], r1[1] - r0[1], r1[2] - r0[2]];
      const e2 = [r2[0] - r0[0], r2[1] - r0[1], r2[2] - r0[2]];
      const e3 = [r3[0] - r0[0], r3[1] - r0[1], r3[2] - r0[2]];
      const det = e1[0] * (e2[1] * e3[2] - e2[2] * e3[1]) - e1[1] * (e2[0] * e3[2] - e2[2] * e3[0]) + e1[2] * (e2[0] * e3[1] - e2[1] * e3[0]);
      const invDet = Math.abs(det) > 1e-12 ? 1 / det : 0;
      const solveBary = (p) => {
        const dx = p[0] - r0[0], dy = p[1] - r0[1], dz = p[2] - r0[2];
        const c23x = e2[1] * e3[2] - e2[2] * e3[1], c23y = e2[2] * e3[0] - e2[0] * e3[2], c23z = e2[0] * e3[1] - e2[1] * e3[0];
        const c31x = e3[1] * e1[2] - e3[2] * e1[1], c31y = e3[2] * e1[0] - e3[0] * e1[2], c31z = e3[0] * e1[1] - e3[1] * e1[0];
        const c12x = e1[1] * e2[2] - e1[2] * e2[1], c12y = e1[2] * e2[0] - e1[0] * e2[2], c12z = e1[0] * e2[1] - e1[1] * e2[0];
        const uu = (dx * c23x + dy * c23y + dz * c23z) * invDet;
        const vv = (dx * c31x + dy * c31y + dz * c31z) * invDet;
        const ww = (dx * c12x + dy * c12y + dz * c12z) * invDet;
        return [1 - uu - vv - ww, uu, vv, ww];
      };
      const restPos = new Float32Array(vertsPerFace * 3);
      for (let v = 0; v < vertsPerFace; v++) {
        const [w0, w1, w2] = baryList[v];
        // rest position on the flat face
        let px = w0 * r0[0] + w1 * r1[0] + w2 * r2[0];
        let py = w0 * r0[1] + w1 * r1[1] + w2 * r2[1];
        let pz = w0 * r0[2] + w1 * r1[2] + w2 * r2[2];
        // project onto smooth SDF surface (2 Newton steps), iso-offset +2mm to avoid
        // z-fighting with the table top at the contact patch
        for (let it = 0; it < 2; it++) {
          const d = sdf(px, py, pz) - 0.002;
          sdfGradient(sdf, px, py, pz, tmpN);
          px -= d * tmpN[0]; py -= d * tmpN[1]; pz -= d * tmpN[2];
        }
        sdfGradient(sdf, px, py, pz, tmpN);
        restPos[v * 3] = px; restPos[v * 3 + 1] = py; restPos[v * 3 + 2] = pz;
        const bary = solveBary([px, py, pz]);
        // reorder barycentric weights into TET corner order (li0,li1,li2,opp)
        const baryTet = [0, 0, 0, 0];
        baryTet[li0] = bary[0]; baryTet[li1] = bary[1]; baryTet[li2] = bary[2]; baryTet[oppIdx] = bary[3];
        const vi = f * vertsPerFace + v;
        this.rvTet[vi] = t;
        this.rvBary[vi * 4] = baryTet[0]; this.rvBary[vi * 4 + 1] = baryTet[1];
        this.rvBary[vi * 4 + 2] = baryTet[2]; this.rvBary[vi * 4 + 3] = baryTet[3];
        this.rvRestNormal[vi * 3] = tmpN[0]; this.rvRestNormal[vi * 3 + 1] = tmpN[1]; this.rvRestNormal[vi * 3 + 2] = tmpN[2];
      }
      // fix winding: first pattern triangle's geometric normal should agree with the
      // outward SDF gradient; flip triangle order if not
      {
        const i0 = pattern[0], i1 = pattern[1], i2 = pattern[2];
        const ax = restPos[i1 * 3] - restPos[i0 * 3], ay = restPos[i1 * 3 + 1] - restPos[i0 * 3 + 1], az = restPos[i1 * 3 + 2] - restPos[i0 * 3 + 2];
        const bx = restPos[i2 * 3] - restPos[i0 * 3], by = restPos[i2 * 3 + 1] - restPos[i0 * 3 + 1], bz = restPos[i2 * 3 + 2] - restPos[i0 * 3 + 2];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const cx = (restPos[i0 * 3] + restPos[i1 * 3] + restPos[i2 * 3]) / 3;
        const cy = (restPos[i0 * 3 + 1] + restPos[i1 * 3 + 1] + restPos[i2 * 3 + 1]) / 3;
        const cz = (restPos[i0 * 3 + 2] + restPos[i1 * 3 + 2] + restPos[i2 * 3 + 2]) / 3;
        sdfGradient(sdf, cx, cy, cz, tmpN);
        const flip = (nx * tmpN[0] + ny * tmpN[1] + nz * tmpN[2]) < 0;
        const base = f * vertsPerFace;
        const off = f * pattern.length;
        for (let p = 0; p < pattern.length; p += 3) {
          if (flip) {
            this.rIndices[off + p] = pattern[p] + base;
            this.rIndices[off + p + 1] = pattern[p + 2] + base;
            this.rIndices[off + p + 2] = pattern[p + 1] + base;
          } else {
            this.rIndices[off + p] = pattern[p] + base;
            this.rIndices[off + p + 1] = pattern[p + 1] + base;
            this.rIndices[off + p + 2] = pattern[p + 2] + base;
          }
        }
      }
    }
    this.rVertexCount = F * vertsPerFace;
    this.rIndexCount = F * pattern.length;
    this.rVertices = new Float32Array(this.rVertexCount * 6);
    this.fractureDirty = false;
    this.meshDirty = true;
  }

  // per-frame: deform render vertices
  updateRenderMesh() {
    const F = this.boundaryFaces.length;
    const k = this.subdiv;
    const vertsPerFace = (k + 1) * (k + 2) / 2;
    const pos = this.pos;
    const out = this.rVertices;
    // per-tet normal matrices, cached in preallocated arrays
    if (!this._nmCache || this._nmCache.length < this.nTets * 9) {
      this._nmCache = new Float32Array(this.nTets * 9);
      this._nmValid = new Uint8Array(this.nTets);
    }
    const nmCache = this._nmCache, nmValid = this._nmValid;
    nmValid.fill(0);
    const getNM = (t) => {
      const base = t * 9;
      if (nmValid[t]) return base;
      nmValid[t] = 1;
      const c0 = this.tetCorners[t * 4], c1 = this.tetCorners[t * 4 + 1], c2 = this.tetCorners[t * 4 + 2], c3 = this.tetCorners[t * 4 + 3];
      const p0x = pos[c0 * 3], p0y = pos[c0 * 3 + 1], p0z = pos[c0 * 3 + 2];
      const e1x = pos[c1 * 3] - p0x, e1y = pos[c1 * 3 + 1] - p0y, e1z = pos[c1 * 3 + 2] - p0z;
      const e2x = pos[c2 * 3] - p0x, e2y = pos[c2 * 3 + 1] - p0y, e2z = pos[c2 * 3 + 2] - p0z;
      const e3x = pos[c3 * 3] - p0x, e3y = pos[c3 * 3 + 1] - p0y, e3z = pos[c3 * 3 + 2] - p0z;
      const r0x = this.rest[c0 * 3], r0y = this.rest[c0 * 3 + 1], r0z = this.rest[c0 * 3 + 2];
      const f1x = this.rest[c1 * 3] - r0x, f1y = this.rest[c1 * 3 + 1] - r0y, f1z = this.rest[c1 * 3 + 2] - r0z;
      const f2x = this.rest[c2 * 3] - r0x, f2y = this.rest[c2 * 3 + 1] - r0y, f2z = this.rest[c2 * 3 + 2] - r0z;
      const f3x = this.rest[c3 * 3] - r0x, f3y = this.rest[c3 * 3 + 1] - r0y, f3z = this.rest[c3 * 3 + 2] - r0z;
      // NM = inv(F)^T = inv(E)^T * Frest^T
      const detE = e1x * (e2y * e3z - e2z * e3y) - e1y * (e2x * e3z - e2z * e3x) + e1z * (e2x * e3y - e2y * e3x);
      const nm = nmCache;
      if (Math.abs(detE) < 1e-14) {
        nm[base] = 1; nm[base + 1] = 0; nm[base + 2] = 0;
        nm[base + 3] = 0; nm[base + 4] = 1; nm[base + 5] = 0;
        nm[base + 6] = 0; nm[base + 7] = 0; nm[base + 8] = 1;
      } else {
        const id = 1 / detE;
        // variables iAB below are entries of G = inv(E)^T in row-major order (iAB = G[A][B])
        const i00 = (e2y * e3z - e2z * e3y) * id, i01 = (e1z * e3y - e1y * e3z) * id, i02 = (e1y * e2z - e1z * e2y) * id;
        const i10 = (e2z * e3x - e2x * e3z) * id, i11 = (e1x * e3z - e1z * e3x) * id, i12 = (e1z * e2x - e1x * e2z) * id;
        const i20 = (e2x * e3y - e2y * e3x) * id, i21 = (e1y * e3x - e1x * e3y) * id, i22 = (e1x * e2y - e1y * e2x) * id;
        // Frest entries (columns f1,f2,f3): F[r][c] = f_{c+1}[r]
        const F00 = f1x, F01 = f2x, F02 = f3x, F10 = f1y, F11 = f2y, F12 = f3y, F20 = f1z, F21 = f2z, F22 = f3z;
        nm[base] = i00 * F00 + i01 * F01 + i02 * F02;
        nm[base + 1] = i00 * F10 + i01 * F11 + i02 * F12;
        nm[base + 2] = i00 * F20 + i01 * F21 + i02 * F22;
        nm[base + 3] = i10 * F00 + i11 * F01 + i12 * F02;
        nm[base + 4] = i10 * F10 + i11 * F11 + i12 * F12;
        nm[base + 5] = i10 * F20 + i11 * F21 + i12 * F22;
        nm[base + 6] = i20 * F00 + i21 * F01 + i22 * F02;
        nm[base + 7] = i20 * F10 + i21 * F11 + i22 * F12;
        nm[base + 8] = i20 * F20 + i21 * F21 + i22 * F22;
      }
      return base;
    };
    for (let f = 0; f < F; f++) {
      const bf = this.boundaryFaces[f];
      const t = bf.tet;
      const c0 = this.tetCorners[t * 4], c1 = this.tetCorners[t * 4 + 1], c2 = this.tetCorners[t * 4 + 2], c3 = this.tetCorners[t * 4 + 3];
      const p0x = pos[c0 * 3], p0y = pos[c0 * 3 + 1], p0z = pos[c0 * 3 + 2];
      const p1x = pos[c1 * 3], p1y = pos[c1 * 3 + 1], p1z = pos[c1 * 3 + 2];
      const p2x = pos[c2 * 3], p2y = pos[c2 * 3 + 1], p2z = pos[c2 * 3 + 2];
      const p3x = pos[c3 * 3], p3y = pos[c3 * 3 + 1], p3z = pos[c3 * 3 + 2];
      const nmBase = getNM(t);
      for (let v = 0; v < vertsPerFace; v++) {
        const vi = f * vertsPerFace + v;
        const b0 = this.rvBary[vi * 4], b1 = this.rvBary[vi * 4 + 1], b2 = this.rvBary[vi * 4 + 2], b3 = this.rvBary[vi * 4 + 3];
        const x = b0 * p0x + b1 * p1x + b2 * p2x + b3 * p3x;
        const y = b0 * p0y + b1 * p1y + b2 * p2y + b3 * p3y;
        const z = b0 * p0z + b1 * p1z + b2 * p2z + b3 * p3z;
        const rx = this.rvRestNormal[vi * 3], ry = this.rvRestNormal[vi * 3 + 1], rz = this.rvRestNormal[vi * 3 + 2];
        let nx = nmCache[nmBase] * rx + nmCache[nmBase + 1] * ry + nmCache[nmBase + 2] * rz;
        let ny = nmCache[nmBase + 3] * rx + nmCache[nmBase + 4] * ry + nmCache[nmBase + 5] * rz;
        let nz = nmCache[nmBase + 6] * rx + nmCache[nmBase + 7] * ry + nmCache[nmBase + 8] * rz;
        const l = Math.hypot(nx, ny, nz) || 1;
        const o = vi * 6;
        out[o] = x + this.origin[0]; out[o + 1] = y + this.origin[1]; out[o + 2] = z + this.origin[2];
        out[o + 3] = nx / l; out[o + 4] = ny / l; out[o + 5] = nz / l;
      }
    }
  }

  reset() {
    this.pos.set(this.rest);
    this.vel.fill(0);
    this.prev.set(this.rest);
    // note: after fracture, particle count grew; reset restores only original particles.
    // Full reset is handled by the scene re-creating jellies.
    this.awake = true;
    this.sleepTimer = 0;
  }
}
