// Tetrahedral XPBD soft bodies with a stable Neo-Hookean material
// (Macklin & Mueller 2021). The deviatoric and hydrostatic constraints of each
// element are solved as one coupled 2x2 system, which keeps the rest state exact.
// Positions live in WebAssembly memory so the element solve can run as SIMD
// (see wasm/tet.ts); everything else is plain JavaScript over the same buffers.
// Vertex arrays use a stride of 4; x[4i+3] holds the inverse mass.
import { buildJellyMesh, mulberry32 } from './mesh.js';

const BATCH = 320; // bytes per group of four vertex-disjoint elements

// local faces of a positively oriented tet, outward winding, index = opposite vertex
export const TET_FACES = [[1, 2, 3], [0, 3, 2], [0, 1, 3], [0, 2, 1]];

export class SoftBodies {
  constructor(specs, kernel, seed = 7) {
    this.bodies = [];
    const meshes = specs.map((s) => buildJellyMesh(s));
    let nv = 0, nt = 0;
    for (const m of meshes) { nv += m.positions.length / 3; nt += m.tets.length / 4; }
    const cap = Math.ceil(nv * 2.6) + 512;
    this.vertexCapacity = cap;
    this.nv = nv;
    this.nt = nt;
    // one extra vertex pads incomplete batches; it has no mass and never moves
    this.dummy = cap;
    const instance = new WebAssembly.Instance(kernel, { env: { abort: () => { throw new Error('tet kernel abort'); } } });
    this.kernel = instance.exports;
    const xOff = 65536;
    const pOff = xOff + (cap + 1) * 16;
    const batchOff = pOff + (cap + 1) * 16;
    const need = batchOff + Math.ceil(nt / 4 + 160) * BATCH + BATCH * 64;
    const memory = this.kernel.memory;
    const extra = Math.ceil((need - memory.buffer.byteLength) / 65536);
    if (extra > 0) memory.grow(extra);
    this.xOff = xOff; this.pOff = pOff; this.batchOff = batchOff;
    this.x = new Float32Array(memory.buffer, xOff, (cap + 1) * 4);
    this.p = new Float32Array(memory.buffer, pOff, (cap + 1) * 4);
    this.v = new Float32Array(cap * 4);
    this.rest = new Float32Array(cap * 4);
    this.w = new Float64Array(cap);
    this.mass = new Float64Array(cap);
    this.vbody = new Int32Array(cap);
    this.vcomp = new Int32Array(cap);
    this.vorig = new Int32Array(cap);
    this.x.fill(0);
    this.p.fill(0);
    this.tets = new Int32Array(nt * 4);
    this.invDm = new Float64Array(nt * 9);
    this.vol = new Float64Array(nt);
    this.tbody = new Int32Array(nt);
    this.cD = new Float64Array(nt); // 1 / (mu V)
    this.cH = new Float64Array(nt); // 1 / (lambda V)
    this.gam = new Float64Array(nt);
    this.tau = new Float64Array(nt);
    this.strain = new Float32Array(nt * 6);
    this.strainMag = new Float32Array(nt);

    let vo = 0, to = 0;
    for (let bi = 0; bi < specs.length; bi++) {
      const spec = specs[bi];
      const m = meshes[bi];
      const count = m.positions.length / 3;
      const [ox, oy, oz] = spec.position || [0, 0, 0];
      const yaw = spec.yaw || 0;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      for (let i = 0; i < count; i++) {
        const px = m.positions[i * 3], py = m.positions[i * 3 + 1], pz = m.positions[i * 3 + 2];
        const k = (vo + i) * 4;
        this.x[k] = ox + px * cy + pz * sy;
        this.x[k + 1] = oy + py;
        this.x[k + 2] = oz - px * sy + pz * cy;
        this.rest[k] = px; this.rest[k + 1] = py; this.rest[k + 2] = pz;
        this.vbody[vo + i] = bi;
        this.vcomp[vo + i] = bi;
        this.vorig[vo + i] = vo + i;
      }
      const tc = m.tets.length / 4;
      for (let t = 0; t < tc; t++) {
        for (let j = 0; j < 4; j++) this.tets[(to + t) * 4 + j] = m.tets[t * 4 + j] + vo;
        this.tbody[to + t] = bi;
      }
      this.bodies.push({
        spec,
        material: { ...spec.material },
        vStart: vo, vCount: count,
        tStart: to, tCount: tc,
        brokenFaces: 0,
        aabb: new Float64Array(6),
      });
      vo += count;
      to += tc;
    }

    this._initElements();
    this._initFaces(seed);
    this._initBatches(seed);
    this.updateMaterials();
    this.surfaceVersion = 0;
    this.rebuildSurface();
    this.updateComponents();
    this.updateBounds();
  }

  _initElements() {
    const x = this.x;
    for (let t = 0; t < this.nt; t++) {
      const a = this.tets[t * 4] * 4, b = this.tets[t * 4 + 1] * 4, c = this.tets[t * 4 + 2] * 4, d = this.tets[t * 4 + 3] * 4;
      const m00 = x[b] - x[a], m01 = x[c] - x[a], m02 = x[d] - x[a];
      const m10 = x[b + 1] - x[a + 1], m11 = x[c + 1] - x[a + 1], m12 = x[d + 1] - x[a + 1];
      const m20 = x[b + 2] - x[a + 2], m21 = x[c + 2] - x[a + 2], m22 = x[d + 2] - x[a + 2];
      const c00 = m11 * m22 - m12 * m21, c01 = m12 * m20 - m10 * m22, c02 = m10 * m21 - m11 * m20;
      const det = m00 * c00 + m01 * c01 + m02 * c02;
      const inv = 1 / det;
      const q = this.invDm;
      const o = t * 9;
      q[o] = c00 * inv;
      q[o + 1] = (m02 * m21 - m01 * m22) * inv;
      q[o + 2] = (m01 * m12 - m02 * m11) * inv;
      q[o + 3] = c01 * inv;
      q[o + 4] = (m00 * m22 - m02 * m20) * inv;
      q[o + 5] = (m02 * m10 - m00 * m12) * inv;
      q[o + 6] = c02 * inv;
      q[o + 7] = (m01 * m20 - m00 * m21) * inv;
      q[o + 8] = (m00 * m11 - m01 * m10) * inv;
      this.vol[t] = det / 6;
      const density = this.bodies[this.tbody[t]].material.density;
      for (let j = 0; j < 4; j++) this.mass[this.tets[t * 4 + j]] += (density * this.vol[t]) / 4;
    }
    for (let i = 0; i < this.nv; i++) this._setInvMass(i, 1 / this.mass[i]);
  }

  _setInvMass(i, w) {
    this.w[i] = w;
    this.x[i * 4 + 3] = w;
  }

  // Colour the elements so that a batch never touches a vertex twice. Splitting
  // vertices at cracks only removes sharing, so the batches stay valid.
  _initBatches(seed) {
    const rand = mulberry32(seed * 17 + 3);
    const nt = this.nt, tets = this.tets;
    const used = [];
    const color = new Int32Array(nt);
    const colors = [];
    const mask = new Uint32Array(this.nv * 4);
    for (let t = 0; t < nt; t++) {
      let c = 0;
      for (;;) {
        const word = c >> 5, bit = 1 << (c & 31);
        let free = true;
        for (let j = 0; j < 4; j++) if (mask[tets[t * 4 + j] * 4 + word] & bit) { free = false; break; }
        if (free) break;
        c++;
      }
      color[t] = c;
      for (let j = 0; j < 4; j++) mask[tets[t * 4 + j] * 4 + (c >> 5)] |= 1 << (c & 31);
      if (!colors[c]) colors[c] = [];
      colors[c].push(t);
    }
    let nb = 0;
    for (const list of colors) nb += Math.ceil(list.length / 4);
    this.batchCount = nb;
    this.colorCount = colors.length;
    const memory = this.kernel.memory;
    const i32 = new Int32Array(memory.buffer, this.batchOff, (nb * BATCH) / 4);
    const f32 = new Float32Array(memory.buffer, this.batchOff, (nb * BATCH) / 4);
    this.batchI = i32;
    this.batchF = f32;
    this.slot = new Int32Array(nt);
    let b = 0;
    for (const list of colors) {
      // mild shuffle inside a colour to avoid a directional bias
      for (let i = 0; i < list.length; i++) {
        const j = Math.min(list.length - 1, i + Math.floor(rand() * 16));
        const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
      }
      for (let s = 0; s < list.length; s += 4, b++) {
        for (let lane = 0; lane < 4; lane++) {
          const o = (b * BATCH) / 4;
          const t = list[s + lane];
          if (t === undefined) {
            for (let j = 0; j < 4; j++) i32[o + j * 4 + lane] = this.dummy * 16;
            for (let k = 0; k < 9; k++) f32[o + 16 + k * 4 + lane] = k % 4 === 0 ? 1 : 0;
            f32[o + 52 + lane] = 1; f32[o + 56 + lane] = 1; f32[o + 60 + lane] = 1; f32[o + 64 + lane] = 0;
            continue;
          }
          this.slot[t] = b * 4 + lane;
          for (let j = 0; j < 4; j++) i32[o + j * 4 + lane] = tets[t * 4 + j] * 16;
          for (let k = 0; k < 9; k++) f32[o + 16 + k * 4 + lane] = this.invDm[t * 9 + k];
        }
      }
    }
  }

  // call after changing a body's material
  updateMaterials() {
    const f32 = this.batchF;
    for (let t = 0; t < this.nt; t++) {
      const m = this.bodies[this.tbody[t]].material;
      const s = this.slot[t];
      const o = ((s >> 2) * BATCH) / 4, lane = s & 3;
      f32[o + 52 + lane] = 1 / (m.mu * this.vol[t]);
      f32[o + 56 + lane] = 1 / (m.lambda * this.vol[t]);
      f32[o + 60 + lane] = 1 + m.mu / m.lambda;
      f32[o + 64 + lane] = m.damping;
    }
  }

  _initFaces(seed) {
    const map = new Map();
    this.tetFace = new Int32Array(this.nt * 4).fill(-1);
    const fA = [], fB = [], lA = [], lB = [];
    const tets = this.tets;
    for (let t = 0; t < this.nt; t++) {
      for (let l = 0; l < 4; l++) {
        const f = TET_FACES[l];
        const a = tets[t * 4 + f[0]], b = tets[t * 4 + f[1]], c = tets[t * 4 + f[2]];
        const lo = Math.min(a, b, c), hi = Math.max(a, b, c), mid = a + b + c - lo - hi;
        const key = lo + ',' + mid + ',' + hi;
        const prev = map.get(key);
        if (prev === undefined) {
          map.set(key, t * 4 + l);
        } else {
          const id = fA.length;
          const pt = prev >> 2, pl = prev & 3;
          fA.push(pt); lA.push(pl); fB.push(t); lB.push(l);
          this.tetFace[pt * 4 + pl] = id;
          this.tetFace[t * 4 + l] = id;
          map.delete(key);
        }
      }
    }
    const nf = fA.length;
    this.nf = nf;
    this.fA = Int32Array.from(fA);
    this.fB = Int32Array.from(fB);
    this.lA = Uint8Array.from(lA);
    this.lB = Uint8Array.from(lB);
    this.broken = new Uint8Array(nf);
    this.damage = new Float32Array(nf);
    this.strength = new Float32Array(nf);
    const rand = mulberry32(seed * 31 + 5);
    for (let i = 0; i < nf; i++) this.strength[i] = 0.82 + rand() * 0.4;
    // vertex -> incident tets
    this.vtets = new Array(this.vertexCapacity);
    for (let i = 0; i < this.nv; i++) this.vtets[i] = [];
    for (let t = 0; t < this.nt; t++) for (let j = 0; j < 4; j++) this.vtets[tets[t * 4 + j]].push(t);
  }

  predict(dt, gravity) {
    const { x, p, v, nv } = this;
    const gdt = gravity * dt;
    for (let i = 0; i < nv * 4; i += 4) {
      v[i + 1] += gdt;
      p[i] = x[i]; p[i + 1] = x[i + 1]; p[i + 2] = x[i + 2];
      x[i] += v[i] * dt; x[i + 1] += v[i + 1] * dt; x[i + 2] += v[i + 2] * dt;
    }
  }

  solveElements(dt, reverse) {
    this.kernel.solve(this.xOff, this.pOff, this.batchOff, this.batchCount, reverse ? 1 : 0, 1 / (dt * dt), 1 / dt);
  }

  // Ground plane with static/kinetic friction, plus the walls of the stage tray.
  solveGround(floorY, bounds) {
    const { x, p, nv } = this;
    const [hx, hz] = bounds;
    for (let i = 0; i < nv * 4; i += 4) {
      const pen = floorY - x[i + 1];
      if (pen > 0) {
        x[i + 1] = floorY;
        const dx = x[i] - p[i], dz = x[i + 2] - p[i + 2];
        const len = Math.sqrt(dx * dx + dz * dz);
        const stat = 0.85 * pen + 2e-5;
        if (len < stat) {
          x[i] = p[i]; x[i + 2] = p[i + 2];
        } else {
          const k = Math.min(1, (0.55 * pen + 1e-5) / len);
          x[i] -= dx * k; x[i + 2] -= dz * k;
        }
      }
      if (x[i + 1] < floorY + 0.045) {
        if (x[i] > hx) x[i] = hx; else if (x[i] < -hx) x[i] = -hx;
        if (x[i + 2] > hz) x[i + 2] = hz; else if (x[i + 2] < -hz) x[i + 2] = -hz;
      }
    }
  }

  updateVelocities(dt) {
    const { x, p, v, nv } = this;
    const inv = 1 / dt;
    const vmax = 14;
    for (let i = 0; i < nv * 4; i += 4) {
      let vx = (x[i] - p[i]) * inv, vy = (x[i + 1] - p[i + 1]) * inv, vz = (x[i + 2] - p[i + 2]) * inv;
      const s2 = vx * vx + vy * vy + vz * vz;
      if (s2 > vmax * vmax) { const k = vmax / Math.sqrt(s2); vx *= k; vy *= k; vz *= k; }
      v[i] = vx; v[i + 1] = vy; v[i + 2] = vz;
    }
  }

  // remove all motion (used after the bodies have settled under gravity)
  freeze() {
    this.v.fill(0);
    this.p.set(this.x);
  }

  // ---------------------------------------------------------------- fracture
  // Spatial strain e = (F F^T - I)/2 per element.
  computeStrain(active) {
    const { x, tets, invDm, strain, strainMag, nt, tbody } = this;
    for (let t = 0; t < nt; t++) {
      if (active && !active[tbody[t]]) { strainMag[t] = 0; continue; }
      const a = tets[t * 4] * 4, b = tets[t * 4 + 1] * 4, c = tets[t * 4 + 2] * 4, d = tets[t * 4 + 3] * 4;
      const o = t * 9;
      const x0 = x[a], y0 = x[a + 1], z0 = x[a + 2];
      const d00 = x[b] - x0, d10 = x[b + 1] - y0, d20 = x[b + 2] - z0;
      const d01 = x[c] - x0, d11 = x[c + 1] - y0, d21 = x[c + 2] - z0;
      const d02 = x[d] - x0, d12 = x[d + 1] - y0, d22 = x[d + 2] - z0;
      const f00 = d00 * invDm[o] + d01 * invDm[o + 3] + d02 * invDm[o + 6], f01 = d00 * invDm[o + 1] + d01 * invDm[o + 4] + d02 * invDm[o + 7], f02 = d00 * invDm[o + 2] + d01 * invDm[o + 5] + d02 * invDm[o + 8];
      const f10 = d10 * invDm[o] + d11 * invDm[o + 3] + d12 * invDm[o + 6], f11 = d10 * invDm[o + 1] + d11 * invDm[o + 4] + d12 * invDm[o + 7], f12 = d10 * invDm[o + 2] + d11 * invDm[o + 5] + d12 * invDm[o + 8];
      const f20 = d20 * invDm[o] + d21 * invDm[o + 3] + d22 * invDm[o + 6], f21 = d20 * invDm[o + 1] + d21 * invDm[o + 4] + d22 * invDm[o + 7], f22 = d20 * invDm[o + 2] + d21 * invDm[o + 5] + d22 * invDm[o + 8];
      const s = t * 6;
      const exx = 0.5 * (f00 * f00 + f01 * f01 + f02 * f02 - 1);
      const eyy = 0.5 * (f10 * f10 + f11 * f11 + f12 * f12 - 1);
      const ezz = 0.5 * (f20 * f20 + f21 * f21 + f22 * f22 - 1);
      const exy = 0.5 * (f00 * f10 + f01 * f11 + f02 * f12);
      const exz = 0.5 * (f00 * f20 + f01 * f21 + f02 * f22);
      const eyz = 0.5 * (f10 * f20 + f11 * f21 + f12 * f22);
      strain[s] = exx; strain[s + 1] = eyy; strain[s + 2] = ezz; strain[s + 3] = exy; strain[s + 4] = exz; strain[s + 5] = eyz;
      strainMag[t] = Math.sqrt(exx * exx + eyy * eyy + ezz * ezz + 2 * (exy * exy + exz * exz + eyz * eyz));
    }
  }

  // largest principal stretch minus one, from b = F F^T = 2e + I
  _stretch(t, out) {
    const e = this.strain, s = t * 6;
    const a = 2 * e[s] + 1, d = 2 * e[s + 1] + 1, f = 2 * e[s + 2] + 1;
    const b = 2 * e[s + 3], c = 2 * e[s + 4], g = 2 * e[s + 5];
    let x = 0.62, y = 0.29, z = 0.73, l = 1;
    for (let k = 0; k < (out ? 24 : 7); k++) {
      const nx = a * x + b * y + c * z, ny = b * x + d * y + g * z, nz = c * x + g * y + f * z;
      l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (!(l > 1e-12)) return 0;
      x = nx / l; y = ny / l; z = nz / l;
    }
    if (out) { out[0] = x; out[1] = y; out[2] = z; }
    return Math.sqrt(l) - 1;
  }

  _restCentroid(t, out) {
    const { tets, rest } = this;
    out[0] = out[1] = out[2] = 0;
    for (let k = 0; k < 4; k++) {
      const v = tets[t * 4 + k] * 4;
      out[0] += rest[v] / 4; out[1] += rest[v + 1] / 4; out[2] += rest[v + 2] / 4;
    }
    return out;
  }

  // Material-strength driven cracking. A crack nucleates where the principal
  // stretch exceeds the gel's strength, oriented across the direction of maximum
  // tension, and its front then advances through the material for as long as the
  // gel ahead of it is still being pulled apart (otherwise it arrests).
  findBreakingFaces(dt, active) {
    this.computeStrain(active);
    const { tbody, bodies, tetFace, fA, fB, broken, strainMag, nt, nf } = this;
    if (!this.cracks) {
      this.cracks = [];
      this.lambda = new Float32Array(nt);
      this.centroid = new Float32Array(nt * 3);
      const c = [0, 0, 0];
      for (let t = 0; t < nt; t++) { this._restCentroid(t, c); this.centroid.set(c, t * 3); }
    }
    const lambda = this.lambda;
    for (let t = 0; t < nt; t++) {
      lambda[t] = strainMag[t] > 0.12 ? this._stretch(t) : 0;
    }

    // nucleation: average over the face neighbours so single distorted elements don't count
    let best = -1, bestRatio = 1;
    for (let t = 0; t < nt; t++) {
      if (lambda[t] <= 0) continue;
      const bi = tbody[t];
      const fs = bodies[bi].material.fractureStrain * this.strength[t % nf];
      if (lambda[t] < fs * 0.85) continue;
      let sum = lambda[t] * 2, n = 2;
      for (let l = 0; l < 4; l++) {
        const f = tetFace[t * 4 + l];
        if (f < 0) continue;
        sum += lambda[fA[f] === t ? fB[f] : fA[f]];
        n++;
      }
      const ratio = sum / n / fs;
      if (ratio > bestRatio) { bestRatio = ratio; best = t; }
    }
    if (best >= 0) this._nucleate(best, bestRatio);

    const out = [];
    for (const crack of this.cracks) {
      if (active && !active[crack.body]) continue;
      crack.radius += crack.speed * dt;
      const fs = bodies[crack.body].material.fractureStrain;
      const need = fs * 0.2;
      const list = crack.faces;
      let kept = 0;
      for (let i = 0; i < list.length; i += 2) {
        const f = list[i], r = list[i + 1];
        if (broken[f]) continue;
        if (r < crack.radius && (lambda[fA[f]] > need || lambda[fB[f]] > need) && !crack.taken.has(f)) {
          out.push(f);
          crack.taken.add(f);
          continue;
        }
        list[kept++] = f; list[kept++] = r;
      }
      list.length = kept;
    }
    return out;
  }

  _nucleate(t, ratio) {
    const { tbody, tets, invDm, x, centroid, fA, fB, broken, nf } = this;
    const body = tbody[t];
    const dir = [0, 0, 0];
    this._stretch(t, dir);
    // pull the spatial tension direction back to the material frame: N = F^T n
    const a = tets[t * 4] * 4, b = tets[t * 4 + 1] * 4, c = tets[t * 4 + 2] * 4, d = tets[t * 4 + 3] * 4;
    const o = t * 9;
    const F = new Array(9);
    for (let r = 0; r < 3; r++) {
      const d0 = x[b + r] - x[a + r], d1 = x[c + r] - x[a + r], d2 = x[d + r] - x[a + r];
      for (let k = 0; k < 3; k++) F[r * 3 + k] = d0 * invDm[o + k] + d1 * invDm[o + 3 + k] + d2 * invDm[o + 6 + k];
    }
    let nx = F[0] * dir[0] + F[3] * dir[1] + F[6] * dir[2];
    let ny = F[1] * dir[0] + F[4] * dir[1] + F[7] * dir[2];
    let nz = F[2] * dir[0] + F[5] * dir[1] + F[8] * dir[2];
    // the moulded gel is weakest across its height, so cracks run mostly upright
    ny *= 0.35;
    const len = Math.hypot(nx, ny, nz);
    if (!(len > 1e-9)) return;
    nx /= len; ny /= len; nz /= len;
    const px = centroid[t * 3], py = centroid[t * 3 + 1], pz = centroid[t * 3 + 2];

    let count = 0;
    for (const k of this.cracks) {
      if (k.body !== body) continue;
      count++;
      const align = Math.abs(k.n[0] * nx + k.n[1] * ny + k.n[2] * nz);
      const dist = Math.abs((px - k.p[0]) * k.n[0] + (py - k.p[1]) * k.n[1] + (pz - k.p[2]) * k.n[2]);
      if (align > 0.72 && dist < 0.07) return;
      // a second crack only opens under a clearly stronger load
      if (ratio < 1 + 0.12 * count) return;
    }
    if (count >= 3) return;

    const side = (s) => (centroid[s * 3] - px) * nx + (centroid[s * 3 + 1] - py) * ny + (centroid[s * 3 + 2] - pz) * nz > 1e-4;
    const list = [];
    for (let f = 0; f < nf; f++) {
      if (broken[f]) continue;
      const i = fA[f], j = fB[f];
      if (tbody[i] !== body || side(i) === side(j)) continue;
      const mx = (centroid[i * 3] + centroid[j * 3]) / 2 - px;
      const my = (centroid[i * 3 + 1] + centroid[j * 3 + 1]) / 2 - py;
      const mz = (centroid[i * 3 + 2] + centroid[j * 3 + 2]) / 2 - pz;
      list.push(f, Math.hypot(mx, my, mz));
    }
    this.cracks.push({ body, p: [px, py, pz], n: [nx, ny, nz], radius: 0.018, speed: 3.2, faces: list, taken: new Set() });
  }

  // Break faces and duplicate vertices whose element fan became disconnected.
  applyFracture(faces) {
    if (!faces.length) return;
    const { fA, fB, lA, broken, tets, tetFace, vtets } = this;
    const affected = new Set();
    for (const f of faces) {
      broken[f] = 1;
      const a = fA[f];
      this.bodies[this.tbody[a]].brokenFaces++;
      for (const k of TET_FACES[lA[f]]) affected.add(tets[a * 4 + k]);
    }
    let split = false;
    for (const v of affected) {
      const list = vtets[v];
      if (list.length < 2) continue;
      const parent = new Map();
      for (const t of list) parent.set(t, t);
      const find = (i) => { while (parent.get(i) !== i) { parent.set(i, parent.get(parent.get(i))); i = parent.get(i); } return i; };
      for (const t of list) {
        for (let l = 0; l < 4; l++) {
          if (tets[t * 4 + l] === v) continue; // face opposite v does not contain v
          const f = tetFace[t * 4 + l];
          if (f < 0 || broken[f]) continue;
          const other = fA[f] === t ? fB[f] : fA[f];
          if (!parent.has(other)) continue;
          const ra = find(t), rb = find(other);
          if (ra !== rb) parent.set(ra, rb);
        }
      }
      const groups = new Map();
      for (const t of list) {
        const r = find(t);
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r).push(t);
      }
      if (groups.size < 2) continue;
      const arr = [...groups.values()].sort((p, q) => q.length - p.length);
      for (let g = 1; g < arr.length; g++) {
        if (this.nv >= this.vertexCapacity) break;
        const nv = this.nv++;
        for (let k = 0; k < 3; k++) {
          this.x[nv * 4 + k] = this.x[v * 4 + k];
          this.p[nv * 4 + k] = this.p[v * 4 + k];
          this.v[nv * 4 + k] = this.v[v * 4 + k];
          this.rest[nv * 4 + k] = this.rest[v * 4 + k];
        }
        this.vbody[nv] = this.vbody[v];
        this.vcomp[nv] = this.vcomp[v];
        this.vorig[nv] = this.vorig[v];
        vtets[nv] = arr[g];
        for (const t of arr[g]) {
          for (let k = 0; k < 4; k++) {
            if (tets[t * 4 + k] !== v) continue;
            tets[t * 4 + k] = nv;
            const s = this.slot[t];
            this.batchI[((s >> 2) * BATCH) / 4 + k * 4 + (s & 3)] = nv * 16;
          }
        }
        split = true;
        this._updateMass(nv);
      }
      vtets[v] = arr[0];
      this._updateMass(v);
    }
    this.rebuildSurface();
    if (split) this.updateComponents();
  }

  _updateMass(v) {
    let m = 0;
    for (const t of this.vtets[v]) m += (this.bodies[this.tbody[t]].material.density * this.vol[t]) / 4;
    this.mass[v] = m;
    this._setInvMass(v, m > 0 ? 1 / m : 0);
  }

  // Surface triangles: the original skin plus both sides of every opened crack.
  rebuildSurface() {
    const { tets, tetFace, broken, fA, lA, fB, lB, nt, tbody } = this;
    const tri = [], info = [], body = [], owner = [];
    for (let t = 0; t < nt; t++) {
      for (let l = 0; l < 4; l++) {
        const f = tetFace[t * 4 + l];
        let crack = 0;
        if (f >= 0) {
          if (!broken[f]) continue;
          const other = fA[f] === t ? fB[f] : fA[f];
          const ol = fA[f] === t ? lB[f] : lA[f];
          // only render once the two sides actually separated
          let same = 0;
          for (const k of TET_FACES[l]) {
            const v = tets[t * 4 + k];
            for (const m of TET_FACES[ol]) if (tets[other * 4 + m] === v) { same++; break; }
          }
          if (same === 3) continue;
          crack = 1;
        }
        const face = TET_FACES[l];
        tri.push(tets[t * 4 + face[0]], tets[t * 4 + face[1]], tets[t * 4 + face[2]]);
        info.push(crack);
        body.push(tbody[t]);
        owner.push(t);
      }
    }
    this.tri = Int32Array.from(tri);
    this.triCrack = Uint8Array.from(info);
    this.triBody = Uint8Array.from(body);
    this.triOwner = Int32Array.from(owner);
    this.ntri = info.length;
    // triangles are emitted in element order, so each body owns one contiguous range
    for (const b of this.bodies) { b.triStart = 0; b.triEnd = 0; }
    let start = 0;
    for (let i = 1; i <= body.length; i++) {
      if (i === body.length || body[i] !== body[start]) {
        this.bodies[body[start]].triStart = start;
        this.bodies[body[start]].triEnd = i;
        start = i;
      }
    }
    this.surfaceVersion++;
    const onSurf = new Uint8Array(this.nv);
    for (let i = 0; i < tri.length; i++) onSurf[tri[i]] = 1;
    const list = [];
    for (let i = 0; i < this.nv; i++) if (onSurf[i]) list.push(i);
    this.surfaceVerts = Int32Array.from(list);
  }

  // Connected pieces (through shared vertices).
  updateComponents() {
    const parent = new Int32Array(this.nv);
    for (let i = 0; i < this.nv; i++) parent[i] = i;
    const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const tets = this.tets;
    for (let t = 0; t < this.nt; t++) {
      const r = find(tets[t * 4]);
      for (let k = 1; k < 4; k++) parent[find(tets[t * 4 + k])] = r;
    }
    const ids = new Map();
    for (let i = 0; i < this.nv; i++) {
      const r = find(i);
      let id = ids.get(r);
      if (id === undefined) { id = ids.size; ids.set(r, id); }
      this.vcomp[i] = id;
    }
    this.componentCount = ids.size;
  }

  updateBounds() {
    for (const b of this.bodies) {
      const a = b.aabb;
      a[0] = a[1] = a[2] = 1e9;
      a[3] = a[4] = a[5] = -1e9;
    }
    const { x, vbody, nv } = this;
    for (let i = 0; i < nv; i++) {
      const a = this.bodies[vbody[i]].aabb;
      const px = x[i * 4], py = x[i * 4 + 1], pz = x[i * 4 + 2];
      if (px < a[0]) a[0] = px; if (py < a[1]) a[1] = py; if (pz < a[2]) a[2] = pz;
      if (px > a[3]) a[3] = px; if (py > a[4]) a[4] = py; if (pz > a[5]) a[5] = pz;
    }
  }

  totalVolume(body) {
    const { x, tets, tbody } = this;
    let s = 0;
    for (let t = 0; t < this.nt; t++) {
      if (tbody[t] !== body) continue;
      const a = tets[t * 4] * 4, b = tets[t * 4 + 1] * 4, c = tets[t * 4 + 2] * 4, d = tets[t * 4 + 3] * 4;
      const bx = x[b] - x[a], by = x[b + 1] - x[a + 1], bz = x[b + 2] - x[a + 2];
      const cx = x[c] - x[a], cy = x[c + 1] - x[a + 1], cz = x[c + 2] - x[a + 2];
      const dx = x[d] - x[a], dy = x[d + 1] - x[a + 1], dz = x[d + 2] - x[a + 2];
      s += (bx * (cy * dz - cz * dy) - by * (cx * dz - cz * dx) + bz * (cx * dy - cy * dx)) / 6;
    }
    return s;
  }
}
