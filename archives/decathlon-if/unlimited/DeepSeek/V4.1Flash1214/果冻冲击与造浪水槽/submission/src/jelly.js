// Volumetric jelly soft bodies: tetrahedral XPBD-style solver with edge + volume constraints,
// two-way rigid ball contact, friction, fracture by stress criterion and freely jiggling fragments.
import { v3, clamp, lerp, quatIdentity, quatIntegrate, smoothstep } from './math.js';

export const TABLE_Y = 0.02;
const G = 9.81;
export const NODE_RADIUS = 0.032;

export const JELLY_DEFS = [
  {
    id: 'amber', name: '琥珀穹顶', en: 'AMBER DOME', color: [1.0, 0.42, 0.12],
    shape: { type: 'dome', W: 1.22, H: 0.78, D: 1.0, cells: [9, 6, 7], exp: 2.55 },
    x: -1.07, z: 0.03, yaw: 0.14, softness: 0.58, toughness: 0.90, totalMass: 4.2, seed: 11, shapeFactor: 1.0,
  },
  {
    id: 'lime', name: '青柠塔', en: 'LIME TOWER', color: [0.52, 0.92, 0.28],
    shape: { type: 'tower', W: 0.84, H: 1.02, D: 0.84, cells: [6, 9, 6], exp: 3.35, flutes: 0.045 },
    x: 0.02, z: -0.08, yaw: -0.10, softness: 0.34, toughness: 0.86, totalMass: 4.6, seed: 23, shapeFactor: 0.94,
  },
  {
    id: 'berry', name: '莓果方冻', en: 'BERRY BLOCK', color: [1.0, 0.20, 0.42],
    shape: { type: 'cube', W: 0.94, H: 0.82, D: 0.92, cells: [7, 6, 6], exp: 4.3 },
    x: 1.09, z: 0.07, yaw: 0.24, softness: 0.70, toughness: 0.55, totalMass: 4.0, seed: 37, shapeFactor: 1.04,
  },
];

function mapShape(a, v, b, shape) {
  const hx = shape.W / 2, hy = shape.H / 2, hz = shape.D / 2;
  const p = shape.exp ?? 3.0;
  const n = Math.pow(Math.pow(Math.abs(a), p) + Math.pow(Math.abs(v), p) + Math.pow(Math.abs(b), p), 1 / p);
  if (n < 1e-6) return [0, 0, 0];
  // radial fraction inside the cube: only the cube-surface point (max(|a|,|v|,|b|)=1) is pushed
  // onto the superellipsoid, interior lattice layers stay interior (no folding).
  const m = Math.max(Math.abs(a), Math.abs(v), Math.abs(b));
  const k = m / n;
  let x = a * hx * k;
  let y = v * hy * k;
  let z = b * hz * k;
  if (shape.type === 'dome') {
    const yn = clamp((y + hy) / (2 * hy), 0, 1);
    const bulge = 1 + 0.095 * Math.pow(1 - yn, 2.0) - 0.03 * Math.pow(yn, 3.0);
    x *= bulge; z *= bulge;
    y += 0.025 * hy * Math.sin(yn * Math.PI); // soft crown
  } else if (shape.type === 'tower') {
    const ang = Math.atan2(z / Math.max(hz, 1e-5), x / Math.max(hx, 1e-5));
    const ff = shape.flutes * Math.cos(6 * ang) * (0.75 + 0.25 * Math.abs(v));
    x *= 1 + ff; z *= 1 + ff;
    const yn = clamp((y + hy) / (2 * hy), 0, 1);
    const pinch = 1 - 0.055 * Math.sin(yn * Math.PI) + 0.035 * Math.pow(1 - yn, 2);
    x *= pinch; z *= pinch;
  } else if (shape.type === 'cube') {
    const yn = clamp((y + hy) / (2 * hy), 0, 1);
    // pillowy molded edges: slightly pinched waist, puffed top
    const pillow = 1 + 0.04 * Math.pow(yn, 1.2) - 0.03 * Math.pow(1 - yn, 1.5);
    x *= pillow; z *= pillow;
  }
  return [x, y, z];
}

function signedTetVol(pos, i0, i1, i2, i3) {
  const ax = pos[i1 * 3] - pos[i0 * 3], ay = pos[i1 * 3 + 1] - pos[i0 * 3 + 1], az = pos[i1 * 3 + 2] - pos[i0 * 3 + 2];
  const bx = pos[i2 * 3] - pos[i0 * 3], by = pos[i2 * 3 + 1] - pos[i0 * 3 + 1], bz = pos[i2 * 3 + 2] - pos[i0 * 3 + 2];
  const cx = pos[i3 * 3] - pos[i0 * 3], cy = pos[i3 * 3 + 1] - pos[i0 * 3 + 1], cz = pos[i3 * 3 + 2] - pos[i0 * 3 + 2];
  return (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
}

const TET_FACES = [
  [1, 2, 3], // opposite 0
  [0, 3, 2], // opposite 1
  [0, 1, 3], // opposite 2
  [0, 2, 1], // opposite 3
];

function buildEdgesAndSurface(tets, nodeCount, restPos) {
  const edgeSet = new Map();
  for (let t = 0; t < tets.length; t += 4) {
    const v = [tets[t], tets[t + 1], tets[t + 2], tets[t + 3]];
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const a = Math.min(v[i], v[j]), b = Math.max(v[i], v[j]);
      const key = a * nodeCount + b;
      if (!edgeSet.has(key)) edgeSet.set(key, [a, b]);
    }
  }
  const ea = new Int32Array(edgeSet.size), eb = new Int32Array(edgeSet.size), er = new Float32Array(edgeSet.size);
  let ei = 0;
  for (const [a, b] of edgeSet.values()) {
    ea[ei] = a; eb[ei] = b;
    er[ei] = Math.hypot(restPos[a * 3] - restPos[b * 3], restPos[a * 3 + 1] - restPos[b * 3 + 1], restPos[a * 3 + 2] - restPos[b * 3 + 2]);
    ei++;
  }
  // surface extraction: face used by exactly one tet
  const faceMap = new Map();
  for (let t = 0; t < tets.length; t += 4) {
    const v = [tets[t], tets[t + 1], tets[t + 2], tets[t + 3]];
    for (let f = 0; f < 4; f++) {
      const tri = TET_FACES[f];
      const a = v[tri[0]], b = v[tri[1]], c = v[tri[2]];
      const key = [a, b, c].sort((x, y) => x - y).join(',');
      const rec = faceMap.get(key);
      if (rec) rec.count++;
      else faceMap.set(key, { count: 1, a, b, c });
    }
  }
  const tris = [];
  for (const rec of faceMap.values()) if (rec.count === 1) tris.push(rec.a, rec.b, rec.c);
  return { ea, eb, er, surfaceTris: new Int32Array(tris) };
}

function makePieceFromArrays(pos, surfaceTris, tets, restVol, invMassVal, restPos = null) {
  const nodeCount = pos.length / 3;
  const prev = new Float32Array(pos);
  const vel = new Float32Array(nodeCount * 3);
  const rest = restPos ? new Float32Array(restPos) : new Float32Array(pos);
  const { ea, eb, er } = buildEdgesAndSurface(tets, nodeCount, rest);
  const piece = {
    nodeCount, pos, prev, vel, rest, invMassVal,
    tets: new Int32Array(tets), restVol: new Float32Array(restVol),
    ea, eb, er, surfaceTris,
    boundaryIdx: new Int32Array(0), boundaryFlag: new Uint8Array(nodeCount),
    renderVerts: new Float32Array(nodeCount * 8),
    surfaceIndices: surfaceTris,
    center: [0, 0, 0], radius: 0.4,
    _gpu: null,
    updateRenderVerts() { updatePieceRenderVerts(piece); },
  };
  // boundary nodes
  const bset = new Set();
  for (let i = 0; i < surfaceTris.length; i++) bset.add(surfaceTris[i]);
  piece.boundaryIdx = Int32Array.from(bset);
  for (const i of bset) piece.boundaryFlag[i] = 1;
  computePieceCenter(piece);
  return piece;
}

function computePieceCenter(piece) {
  let cx = 0, cy = 0, cz = 0;
  const n = piece.nodeCount;
  for (let i = 0; i < n; i++) { cx += piece.pos[i * 3]; cy += piece.pos[i * 3 + 1]; cz += piece.pos[i * 3 + 2]; }
  cx /= n; cy /= n; cz /= n;
  piece.center[0] = cx; piece.center[1] = cy; piece.center[2] = cz;
  let r2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = piece.pos[i * 3] - cx, dy = piece.pos[i * 3 + 1] - cy, dz = piece.pos[i * 3 + 2] - cz;
    r2 = Math.max(r2, dx * dx + dy * dy + dz * dz);
  }
  piece.radius = Math.sqrt(r2);
}

export class JellyBody {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.en = def.en;
    this.color = [...def.color];
    this.shape = def.shape;
    this.homeX = def.x; this.homeZ = def.z; this.baseYaw = def.yaw;
    this.seed = def.seed;
    this.shapeFactor = def.shapeFactor ?? 1.0;
    this.totalMass = def.totalMass;
    this.softness = def.softness;
    this.toughness = def.toughness;
    this.baseSoftness = def.softness;
    this.baseToughness = def.toughness;
    this.pieces = [];
    this.damage = 0;
    this.pendingScore = 0;
    this.pendingPoint = [0, 0, 0];
    this.pendingBall = null;
    this.cracked = false;
    this.crackCount = 0;
    this.lastFractureTime = -10;
    this.selected = false;
    this._origNodeCount = 0;
    this._nodeInvMass = 0;
    this._cellSize = 0.12;
    this._impactAccum = 0;
  }

  get minCell() {
    const c = this.shape.cells;
    return Math.min(this.shape.W / c[0], this.shape.H / c[1], this.shape.D / c[2]);
  }

  buildRest() {
    const sh = this.shape;
    const [cx, cy, cz] = sh.cells;
    const nx = cx + 1, ny = cy + 1, nz = cz + 1;
    const nodeCount = nx * ny * nz;
    const raw = new Float32Array(nodeCount * 3);
    for (let iz = 0; iz < nz; iz++) {
      for (let iy = 0; iy < ny; iy++) {
        for (let ix = 0; ix < nx; ix++) {
          const a = (ix / cx) * 2 - 1;
          const v = (iy / cy) * 2 - 1;
          const b = (iz / cz) * 2 - 1;
          const p = mapShape(a, v, b, sh);
          const idx = ix + nx * (iy + ny * iz);
          raw[idx * 3] = p[0]; raw[idx * 3 + 1] = p[1]; raw[idx * 3 + 2] = p[2];
        }
      }
    }
    // put base on the table
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < nodeCount; i++) { minY = Math.min(minY, raw[i * 3 + 1]); maxY = Math.max(maxY, raw[i * 3 + 1]); }
    const dy = TABLE_Y - minY;
    const cosY = Math.cos(this.baseYaw), sinY = Math.sin(this.baseYaw);
    const pos = new Float32Array(nodeCount * 3);
    for (let i = 0; i < nodeCount; i++) {
      const x0 = raw[i * 3], z0 = raw[i * 3 + 2];
      const x1 = x0 * cosY + z0 * sinY;
      const z1 = -x0 * sinY + z0 * cosY;
      pos[i * 3] = x1 + this.homeX;
      pos[i * 3 + 1] = raw[i * 3 + 1] + dy;
      pos[i * 3 + 2] = z1 + this.homeZ;
    }
    const id = (ix, iy, iz) => ix + nx * (iy + ny * iz);
    const tets = [];
    const restVol = [];
    for (let iz = 0; iz < cz; iz++) {
      for (let iy = 0; iy < cy; iy++) {
        for (let ix = 0; ix < cx; ix++) {
          const v000 = id(ix, iy, iz), v100 = id(ix + 1, iy, iz), v010 = id(ix, iy + 1, iz), v110 = id(ix + 1, iy + 1, iz);
          const v001 = id(ix, iy, iz + 1), v101 = id(ix + 1, iy, iz + 1), v011 = id(ix, iy + 1, iz + 1), v111 = id(ix + 1, iy + 1, iz + 1);
          const six = [
            [v000, v100, v110, v111], [v000, v110, v010, v111], [v000, v010, v011, v111],
            [v000, v011, v001, v111], [v000, v001, v101, v111], [v000, v101, v100, v111],
          ];
          for (const q of six) {
            let vol = signedTetVol(pos, q[0], q[1], q[2], q[3]);
            if (vol < 0) { const tmp = q[1]; q[1] = q[2]; q[2] = tmp; vol = -vol; }
            if (vol < 1e-8) continue;
            tets.push(q[0], q[1], q[2], q[3]);
            restVol.push(vol);
          }
        }
      }
    }
    this._origNodeCount = nodeCount;
    const nodeMass = this.totalMass / nodeCount;
    this._nodeInvMass = 1 / nodeMass;
    this._cellSize = this.minCell;
    const piece = makePieceFromArrays(pos, new Int32Array(0), tets, restVol, this._nodeInvMass);
    // rebuild piece with proper surface tris (reuse arrays)
    const built = buildEdgesAndSurface(piece.tets, nodeCount, piece.rest);
    piece.ea = built.ea; piece.eb = built.eb; piece.er = built.er;
    piece.surfaceTris = built.surfaceTris; piece.surfaceIndices = built.surfaceTris;
    const bset = new Set();
    for (let i = 0; i < built.surfaceTris.length; i++) bset.add(built.surfaceTris[i]);
    piece.boundaryIdx = Int32Array.from(bset);
    piece.boundaryFlag = new Uint8Array(nodeCount);
    for (const i of bset) piece.boundaryFlag[i] = 1;
    this.pieces = [piece];
    this.cracked = false;
    this.crackCount = 0;
    this.damage = 0;
    this.pendingScore = 0;
    this.pendingPoint = [0, 0, 0];
    this.pendingBall = null;
    this._lastImpactScore = 0;
    this.lastFractureTime = -10;
    this._impactAccum = 0;
    computePieceCenter(piece);
  }

  setSoftness(s) {
    this.softness = clamp(s, 0, 1);
    if (this.pieces.length) {
      // rest topology keeps its history, only constitutive response changes
    }
  }

  setToughness(t) { this.toughness = clamp(t, 0, 1); }

  get stiffnessParams() {
    const s = this.softness;
    return {
      kEdge: lerp(0.105, 0.43, s),
      kVol: lerp(0.72, 0.94, s),
      damping: lerp(0.42, 0.72, s),
      iterations: 6,
    };
  }

  // relax a freshly built piece on the table under gravity (no fracture, strong damping)
  settle(steps = 64, dt = 1 / 120) {
    const params = this.stiffnessParams;
    for (let st = 0; st < steps; st++) {
      for (const piece of this.pieces) {
        const pos = piece.pos, prev = piece.prev;
        const nodeCount = piece.nodeCount;
        for (let i = 0; i < nodeCount; i++) {
          const ix = i * 3;
          pos[ix] = pos[ix]; // no-op keeps positions in place
          const py = pos[ix + 1];
          // simple damped gravity relaxation (positions directly)
          pos[ix + 1] = py - 0.00011 * (1.0 - this.softness * 0.45);
        }
        for (let it = 0; it < params.iterations; it++) {
          solvePieceConstraints(piece, params.kEdge, params.kVol);
          clampPieceTable(piece);
        }
        for (let i = 0; i < nodeCount * 3; i += 3) {
          const y = pos[i + 1];
          if (y < TABLE_Y) pos[i + 1] = TABLE_Y;
        }
      }
    }
    // Lock in the relaxed shape as the new rest state so the jelly starts calm.
    for (const piece of this.pieces) {
      piece.rest.set(piece.pos);
      piece.prev.set(piece.pos);
      piece.vel.fill(0);
      recalcRestMetrics(piece);
      computePieceCenter(piece);
    }
  }

  addImpact(score, point, ball) {
    this.pendingScore += score;
    if (!this.pendingPoint || score >= this._lastImpactScore) {
      this._lastImpactScore = score;
      this.pendingPoint = [point[0], point[1], point[2]];
      this.pendingBall = ball;
    }
  }

  // process pending impulses after the constraint solve; returns fracture event or null
  tryFracture(time) {
    const pending = this.pendingScore;
    this.pendingScore = 0;
    this._lastImpactScore = 0;
    if (pending <= 0) return null;
    if (time - this.lastFractureTime < 0.12) {
      this.damage += pending * 0.35;
      return null;
    }
    const strength = 0.55 + 2.05 * this.toughness;
    const crackAt = strength * 0.72;
    const splitAt = strength * 1.08;
    const total = pending + this.damage;
    if (total < crackAt) {
      this.damage += pending * 0.36;
      return null;
    }
    // fracture criterion crossed: choose severity from excess stress
    let severity = 1;
    if (total >= splitAt) {
      severity = total >= splitAt * 1.1 ? 3 : 2;
    }
    const point = this.pendingPoint;
    const ball = this.pendingBall;
    this.lastFractureTime = time;
    this.cracked = true;
    this.crackCount++;
    this.damage = 0;
    const evt = this.applyFracture(severity, point, ball);
    return evt;
  }

  applyFracture(severity, point, ball) {
    // deterministic crack plane orientation seeded per jelly + hit count, biased away from impact direction
    const hitVel = ball ? ball._preVel || [0, -1, 0] : [0, -1, 0];
    const hdir = v3.norm([hitVel[0], 0, hitVel[2]]);
    const hlen = Math.hypot(hitVel[0], hitVel[2]);
    const baseAng = this.seed * 1.37 + this.crackCount * 1.73 + hlen * 0.4;
    const theta = baseAng + (hlen > 0.2 ? Math.atan2(hdir[2], hdir[0]) * 0.35 : 0);
    const n1 = v3.norm([Math.cos(theta), 0.10 * Math.sin(theta * 2.1 + 0.5), Math.sin(theta)]);
    const n2 = v3.norm([Math.cos(theta + 1.15), -0.08, Math.sin(theta + 1.15)]);
    const slabHalf = this.minCell * 0.62;
    const notchR = Math.max(this.shape.W, this.shape.H, this.shape.D) * 0.34;
    const removedInfo = [];
    let totalRemoved = 0;
    for (const piece of this.pieces) {
      const tCount = piece.tets.length / 4;
      const remove = new Uint8Array(tCount);
      const pos = piece.pos;
      for (let t = 0; t < tCount; t++) {
        const i0 = piece.tets[t * 4], i1 = piece.tets[t * 4 + 1], i2 = piece.tets[t * 4 + 2], i3 = piece.tets[t * 4 + 3];
        const cx = (pos[i0 * 3] + pos[i1 * 3] + pos[i2 * 3] + pos[i3 * 3]) * 0.25;
        const cy = (pos[i0 * 3 + 1] + pos[i1 * 3 + 1] + pos[i2 * 3 + 1] + pos[i3 * 3 + 1]) * 0.25;
        const cz = (pos[i0 * 3 + 2] + pos[i1 * 3 + 2] + pos[i2 * 3 + 2] + pos[i3 * 3 + 2]) * 0.25;
        const dx = cx - point[0], dy = cy - point[1], dz = cz - point[2];
        const local = Math.hypot(dx, dy, dz);
        const d1 = Math.abs(dx * n1[0] + dy * n1[1] + dz * n1[2]);
        let cut = false;
        if (severity === 1) {
          cut = d1 < slabHalf * 1.15 && local < notchR;
        } else {
          cut = d1 < slabHalf;
          if (severity === 3) {
            const d2 = Math.abs(dx * n2[0] + dy * n2[1] + dz * n2[2]);
            if (d2 < slabHalf * 0.9 && local < Math.max(this.shape.W, this.shape.H) * 0.62) cut = true;
          }
          if (local < slabHalf * 1.2) cut = true; // a little crater at the impact point
        }
        if (cut) { remove[t] = 1; totalRemoved++; }
      }
      removedInfo.push({ piece, remove });
    }
    if (totalRemoved === 0) {
      // emergency fallback: remove the tet nearest the impact point
      let best = null, bestD = Infinity;
      for (const piece of this.pieces) {
        const tCount = piece.tets.length / 4;
        for (let t = 0; t < tCount; t++) {
          const i0 = piece.tets[t * 4];
          const dx = piece.pos[i0 * 3] - point[0], dy = piece.pos[i0 * 3 + 1] - point[1], dz = piece.pos[i0 * 3 + 2] - point[2];
          const d = dx * dx + dy * dy + dz * dz;
          if (d < bestD) { bestD = d; best = { piece, t }; }
        }
      }
      if (best) {
        const rec = removedInfo.find((r) => r.piece === best.piece);
        rec.remove[best.t] = 1;
      }
    }
    const newPieces = [];
    for (const { piece, remove } of removedInfo) {
      const active = [];
      const tCount = piece.tets.length / 4;
      for (let t = 0; t < tCount; t++) if (!remove[t]) active.push(t);
      if (active.length === 0) continue;
      const comps = connectedComponents(piece, active);
      for (const compTetIndices of comps) {
        const np = clonePieceSubset(piece, compTetIndices, n1, severity, point);
        if (np) newPieces.push(np);
      }
    }
    this.pieces = newPieces;
    // tiny separation impulse for split halves
    if (severity >= 2) {
      for (const piece of this.pieces) {
        const side = (piece.center[0] - point[0]) * n1[0] + (piece.center[1] - point[1]) * n1[1] + (piece.center[2] - point[2]) * n1[2];
        const dir = side >= 0 ? 1 : -1;
        const push = 0.22 + 0.12 * severity;
        for (let i = 0; i < piece.nodeCount; i++) {
          piece.vel[i * 3] += n1[0] * push * dir;
          piece.vel[i * 3 + 1] += (Math.abs(n1[1]) * 0.4) * push * dir + 0.10;
          piece.vel[i * 3 + 2] += n1[2] * push * dir;
        }
      }
    }
    return { type: 'crack', body: this, severity, point: [...point] };
  }

  get stats() {
    return { softness: this.softness, toughness: this.toughness, cracked: this.cracked, pieces: this.pieces.length };
  }
}

function connectedComponents(piece, activeTets) {
  const tets = piece.tets;
  // face -> active local indices
  const faceMap = new Map();
  const ordered = [];
  for (let k = 0; k < activeTets.length; k++) {
    const t = activeTets[k];
    const v = [tets[t * 4], tets[t * 4 + 1], tets[t * 4 + 2], tets[t * 4 + 3]];
    ordered.push(v);
    for (let f = 0; f < 4; f++) {
      const tri = TET_FACES[f];
      const key = [v[tri[0]], v[tri[1]], v[tri[2]]].sort((a, b) => a - b).join(',');
      let arr = faceMap.get(key);
      if (!arr) { arr = []; faceMap.set(key, arr); }
      arr.push(k);
    }
  }
  const n = ordered.length;
  const comp = new Int32Array(n).fill(-1);
  let nc = 0;
  const stack = [];
  for (let s = 0; s < n; s++) {
    if (comp[s] !== -1) continue;
    comp[s] = nc;
    stack.push(s);
    while (stack.length) {
      const cur = stack.pop();
      const v = ordered[cur];
      for (let f = 0; f < 4; f++) {
        const tri = TET_FACES[f];
        const key = [v[tri[0]], v[tri[1]], v[tri[2]]].sort((a, b) => a - b).join(',');
        const arr = faceMap.get(key);
        if (!arr) continue;
        for (const nb of arr) {
          if (comp[nb] === -1) { comp[nb] = nc; stack.push(nb); }
        }
      }
    }
    nc++;
  }
  const groups = Array.from({ length: nc }, () => []);
  for (let k = 0; k < n; k++) groups[comp[k]].push(activeTets[k]);
  // drop degenerate slivers with too few tetrahedra
  return groups.filter((g) => g.length >= 1);
}

function clonePieceSubset(src, activeTets, normal, severity, point) {
  const usedMap = new Map();
  const oldIds = [];
  const srcTets = src.tets;
  for (const t of activeTets) {
    for (let j = 0; j < 4; j++) {
      const id = srcTets[t * 4 + j];
      if (!usedMap.has(id)) { usedMap.set(id, oldIds.length); oldIds.push(id); }
    }
  }
  const nc = oldIds.length;
  const pos = new Float32Array(nc * 3), prev = new Float32Array(nc * 3), rest = new Float32Array(nc * 3), vel = new Float32Array(nc * 3);
  for (let i = 0; i < nc; i++) {
    const o = oldIds[i];
    pos[i * 3] = src.pos[o * 3]; pos[i * 3 + 1] = src.pos[o * 3 + 1]; pos[i * 3 + 2] = src.pos[o * 3 + 2];
    prev[i * 3] = src.prev[o * 3]; prev[i * 3 + 1] = src.prev[o * 3 + 1]; prev[i * 3 + 2] = src.prev[o * 3 + 2];
    rest[i * 3] = src.rest[o * 3]; rest[i * 3 + 1] = src.rest[o * 3 + 1]; rest[i * 3 + 2] = src.rest[o * 3 + 2];
    vel[i * 3] = src.vel[o * 3]; vel[i * 3 + 1] = src.vel[o * 3 + 1]; vel[i * 3 + 2] = src.vel[o * 3 + 2];
  }
  const nt = activeTets.length;
  const tets = new Int32Array(nt * 4);
  const restVol = new Float32Array(nt);
  for (let k = 0; k < nt; k++) {
    const t = activeTets[k];
    for (let j = 0; j < 4; j++) tets[k * 4 + j] = usedMap.get(srcTets[t * 4 + j]);
    restVol[k] = src.restVol[t];
  }
  const built = buildEdgesAndSurface(tets, nc, rest);
  const piece = {
    nodeCount: nc, pos, prev, vel, rest, invMassVal: src.invMassVal,
    tets, restVol, ea: built.ea, eb: built.eb, er: built.er,
    surfaceTris: built.surfaceTris, surfaceIndices: built.surfaceTris,
    boundaryIdx: new Int32Array(0), boundaryFlag: new Uint8Array(nc),
    renderVerts: new Float32Array(nc * 8), center: [0, 0, 0], radius: 0.3, _gpu: null,
    updateRenderVerts() { updatePieceRenderVerts(piece); },
  };
  const bset = new Set();
  for (let i = 0; i < built.surfaceTris.length; i++) bset.add(built.surfaceTris[i]);
  piece.boundaryIdx = Int32Array.from(bset);
  for (const i of bset) piece.boundaryFlag[i] = 1;
  computePieceCenter(piece);
  return piece;
}

function recalcRestMetrics(piece) {
  const n = piece.nodeCount;
  for (let e = 0; e < piece.ea.length; e++) {
    const a = piece.ea[e], b = piece.eb[e];
    piece.er[e] = Math.hypot(piece.rest[a * 3] - piece.rest[b * 3], piece.rest[a * 3 + 1] - piece.rest[b * 3 + 1], piece.rest[a * 3 + 2] - piece.rest[b * 3 + 2]);
  }
  for (let t = 0; t < piece.restVol.length; t++) {
    const v = signedTetVol(piece.rest, piece.tets[t * 4], piece.tets[t * 4 + 1], piece.tets[t * 4 + 2], piece.tets[t * 4 + 3]);
    if (v > 0.000001) piece.restVol[t] = v;
  }
}

function solvePieceConstraints(piece, kEdge, kVol) {
  const pos = piece.pos;
  // edges (all nodes share the same inverse mass)
  const ea = piece.ea, eb = piece.eb, er = piece.er;
  for (let e = 0; e < ea.length; e++) {
    const ia = ea[e] * 3, ib = eb[e] * 3;
    const dx = pos[ib] - pos[ia], dy = pos[ib + 1] - pos[ia + 1], dz = pos[ib + 2] - pos[ia + 2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) continue;
    const C = len - er[e];
    const f = kEdge * C / (len * 2.0);
    pos[ia] += dx * f; pos[ia + 1] += dy * f; pos[ia + 2] += dz * f;
    pos[ib] -= dx * f; pos[ib + 1] -= dy * f; pos[ib + 2] -= dz * f;
  }
  // tetrahedral volume constraints
  const tets = piece.tets, rv = piece.restVol;
  for (let t = 0, tn = rv.length; t < tn; t++) {
    const i0 = tets[t * 4] * 3, i1 = tets[t * 4 + 1] * 3, i2 = tets[t * 4 + 2] * 3, i3 = tets[t * 4 + 3] * 3;
    const x0 = pos[i0], y0 = pos[i0 + 1], z0 = pos[i0 + 2];
    const a1x = pos[i1] - x0, a1y = pos[i1 + 1] - y0, a1z = pos[i1 + 2] - z0;
    const a2x = pos[i2] - x0, a2y = pos[i2 + 1] - y0, a2z = pos[i2 + 2] - z0;
    const a3x = pos[i3] - x0, a3y = pos[i3 + 1] - y0, a3z = pos[i3 + 2] - z0;
    // cross products (2*g*6)
    const c23x = a2y * a3z - a2z * a3y, c23y = a2z * a3x - a2x * a3z, c23z = a2x * a3y - a2y * a3x;
    const V = (a1x * c23x + a1y * c23y + a1z * c23z) / 6.0;
    const C = V - rv[t];
    if (Math.abs(C) < 1e-9) continue;
    const g1x = c23x, g1y = c23y, g1z = c23z;
    const g2x = a3y * a1z - a3z * a1y, g2y = a3z * a1x - a3x * a1z, g2z = a3x * a1y - a3y * a1x;
    const g3x = a1y * a2z - a1z * a2y, g3y = a1z * a2x - a1x * a2z, g3z = a1x * a2y - a1y * a2x;
    const g0x = -(g1x + g2x + g3x), g0y = -(g1y + g2y + g3y), g0z = -(g1z + g2z + g3z);
    // gradients of V are g/6; the 6 factors cancel between C and squared gradients
    let S = g0x * g0x + g0y * g0y + g0z * g0z + g1x * g1x + g1y * g1y + g1z * g1z
          + g2x * g2x + g2y * g2y + g2z * g2z + g3x * g3x + g3y * g3y + g3z * g3z;
    if (S < 1e-12) continue;
    // Δp_i = -6 * kVol * C * g_i / S (uniform inverse mass cancels out)
    const fRaw = -6.0 * kVol * C / S;
    // limit the per-iteration displacement for stability during hard impacts
    const maxG = Math.max(
      Math.hypot(g0x, g0y, g0z), Math.hypot(g1x, g1y, g1z),
      Math.hypot(g2x, g2y, g2z), Math.hypot(g3x, g3y, g3z)
    );
    const fLim = 0.085 / Math.max(maxG, 1e-6);
    const fcl = Math.max(-fLim, Math.min(fLim, fRaw));
    pos[i0] += g0x * fcl; pos[i0 + 1] += g0y * fcl; pos[i0 + 2] += g0z * fcl;
    pos[i1] += g1x * fcl; pos[i1 + 1] += g1y * fcl; pos[i1 + 2] += g1z * fcl;
    pos[i2] += g2x * fcl; pos[i2 + 1] += g2y * fcl; pos[i2 + 2] += g2z * fcl;
    pos[i3] += g3x * fcl; pos[i3 + 1] += g3y * fcl; pos[i3 + 2] += g3z * fcl;
  }
}

function clampPieceTable(piece) {
  const pos = piece.pos;
  for (let i = 0; i < piece.nodeCount; i++) {
    if (pos[i * 3 + 1] < TABLE_Y) pos[i * 3 + 1] = TABLE_Y;
    // raised service-tray rim keeps fragments on the demonstration table
    const x = pos[i * 3], z = pos[i * 3 + 2];
    const r = Math.hypot(x, z);
    if (r > 2.72) {
      const k = 2.72 / r;
      pos[i * 3] = x * k; pos[i * 3 + 2] = z * k;
    }
  }
}

// compute smooth vertex normals for rendering
export function updatePieceRenderVerts(piece) {
  const pos = piece.pos, rv = piece.renderVerts, tris = piece.surfaceTris;
  rv.fill(0);
  for (let i = 0; i < piece.nodeCount; i++) {
    rv[i * 8] = pos[i * 3]; rv[i * 8 + 1] = pos[i * 3 + 1]; rv[i * 8 + 2] = pos[i * 3 + 2];
  }
  for (let t = 0; t < tris.length; t += 3) {
    const ia = tris[t] * 3, ib = tris[t + 1] * 3, ic = tris[t + 2] * 3;
    const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2];
    const e1x = pos[ib] - ax, e1y = pos[ib + 1] - ay, e1z = pos[ib + 2] - az;
    const e2x = pos[ic] - ax, e2y = pos[ic + 1] - ay, e2z = pos[ic + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    for (const vi of [tris[t], tris[t + 1], tris[t + 2]]) {
      rv[vi * 8 + 3] += nx; rv[vi * 8 + 4] += ny; rv[vi * 8 + 5] += nz;
    }
  }
  for (let i = 0; i < piece.nodeCount; i++) {
    const nx = rv[i * 8 + 3], ny = rv[i * 8 + 4], nz = rv[i * 8 + 5];
    const l = Math.hypot(nx, ny, nz) || 1;
    rv[i * 8 + 3] = nx / l; rv[i * 8 + 4] = ny / l; rv[i * 8 + 5] = nz / l;
  }
}

export class JellyWorld {
  constructor(options = {}) {
    this.bodies = JELLY_DEFS.map((d) => new JellyBody(d));
    this.balls = [];
    this.events = [];
    this.onEvent = options.onEvent || (() => {});
    this.time = 0;
    this._spatial = new Map();
    this.ballId = 1;
    this.posFriction = 0.22;
    this.kickScale = 2.0;
  }

  resetBodies(overrides = {}) {
    this.balls = [];
    this.events = [];
    this.time = 0;
    for (const body of this.bodies) {
      const o = overrides[body.id];
      if (o) {
        if (o.softness !== undefined) { body.softness = o.softness; body.baseSoftness = o.softness; }
        if (o.toughness !== undefined) { body.toughness = o.toughness; body.baseToughness = o.toughness; }
        else { body.toughness = body.baseToughness; }
        if (o.softness === undefined) body.softness = body.baseSoftness;
      } else {
        body.softness = body.baseSoftness;
        body.toughness = body.baseToughness;
      }
      body.buildRest();
      body.settle(70, 1 / 120);
      body.cracked = false;
    }
  }

  clearBalls() { this.balls = []; }

  addBall(opts) {
    const radius = opts.radius ?? 0.18;
    const mass = opts.mass ?? 10;
    const b = {
      id: this.ballId++,
      pos: [opts.x, opts.y, opts.z],
      prev: [opts.x, opts.y, opts.z],
      vel: [opts.vx || 0, opts.vy || 0, opts.vz || 0],
      preVel: [0, 0, 0],
      radius, mass, invMass: 1 / mass,
      effInvMass: 1 / (mass * 0.12),
      quat: [...quatIdentity()], angVel: [0, 0, 0],
      active: true,
      material: opts.material || { color: [0.72, 0.78, 0.86], metallic: 1.0, roughness: 0.16, kind: 0, extra: [0, 0, 0, 0] },
      isProp: !!opts.isProp,
      _prevTouch: new Set(),
      _touchSet: new Set(),
      _contactPoints: new Map(),
      _touchedTable: false,
    };
    this.balls.push(b);
    return b;
  }

  _emit(evt) {
    this.events.push(evt);
    this.onEvent(evt);
  }

  step(dt) {
    this.time += dt;
    const bodies = this.bodies;
    const balls = this.balls;
    const activeBalls = balls.filter((b) => b.active);

    // ---------- predict ----------
    for (const ball of activeBalls) {
      ball.prev[0] = ball.pos[0]; ball.prev[1] = ball.pos[1]; ball.prev[2] = ball.pos[2];
      ball.preVel[0] = ball.vel[0]; ball.preVel[1] = ball.vel[1]; ball.preVel[2] = ball.vel[2];
      ball.vel[1] -= G * dt;
      // mild air drag
      const air = Math.exp(-0.04 * dt);
      ball.vel[0] *= air; ball.vel[2] *= air;
      ball.pos[0] += ball.vel[0] * dt;
      ball.pos[1] += ball.vel[1] * dt;
      ball.pos[2] += ball.vel[2] * dt;
      ball._prevTouch = ball._touchSet || new Set();
      ball._touchSet = new Set();
      ball._contactPoints = new Map();
      ball._touchedTable = false;
    }
    for (const body of bodies) {
      body.pendingScore = 0;
      body._lastImpactScore = 0;
      body.pendingPoint = null; body.pendingBall = null;
      body.damage *= Math.exp(-0.10 * dt);
      for (const piece of body.pieces) {
        const pos = piece.pos, prev = piece.prev, vel = piece.vel;
        const n = piece.nodeCount;
        for (let i = 0; i < n; i++) {
          const k = i * 3;
          prev[k] = pos[k]; prev[k + 1] = pos[k + 1]; prev[k + 2] = pos[k + 2];
          vel[k + 1] -= G * dt;
          pos[k] += vel[k] * dt;
          pos[k + 1] += vel[k + 1] * dt;
          pos[k + 2] += vel[k + 2] * dt;
        }
      }
    }

    // ---------- constraint solve ----------
    const iterations = 6;
    for (let it = 0; it < iterations; it++) {
      for (const body of bodies) {
        const sp = body.stiffnessParams;
        const kEdge = sp.kEdge * (1.0 + 0.06 * (it === 0 ? 1 : 0));
        for (const piece of body.pieces) {
          solvePieceConstraints(piece, sp.kEdge, sp.kVol);
          clampPieceTable(piece);
          // positional Coulomb-style friction: nodes resting on the table resist sliding,
          // so an eccentric hit tilts/topples the body instead of only translating it
          const pos = piece.pos, prev = piece.prev;
          for (let ni = 0; ni < piece.nodeCount; ni++) {
            const k = ni * 3;
            if (pos[k + 1] <= TABLE_Y + 0.003) {
              pos[k] -= (pos[k] - prev[k]) * this.posFriction;
              pos[k + 2] -= (pos[k + 2] - prev[k + 2]) * this.posFriction;
            }
          }
        }
      }
      // rigid balls vs soft boundary nodes + rigid contact resolution
      this._solveBallContacts(dt);
      this._solveBallTableAndPairs(dt, it === 0);
      this._solveNodeNode();
    }

    // ---------- finalize velocities, friction, damping ----------
    for (const body of bodies) {
      const sp = body.stiffnessParams;
      const damp = Math.exp(-sp.damping * dt);
      for (const piece of body.pieces) {
        const pos = piece.pos, prev = piece.prev, vel = piece.vel;
        const n = piece.nodeCount;
        for (let i = 0; i < n; i++) {
          const k = i * 3;
          let vx = (pos[k] - prev[k]) / dt;
          let vy = (pos[k + 1] - prev[k + 1]) / dt;
          let vz = (pos[k + 2] - prev[k + 2]) / dt;
          // cancel NaN / runaway
          if (vx !== vx || vy !== vy || vz !== vz) { vx = 0; vy = 0; vz = 0; }
          const sp2 = Math.hypot(vx, vy, vz);
          if (sp2 > 18) { const q = 18 / sp2; vx *= q; vy *= q; vz *= q; }
          if (pos[k + 1] <= TABLE_Y + 0.0015) {
            // table friction + support damping
            vx *= 0.955; vz *= 0.955;
            if (vy < 0) vy *= 0.3;
          }
          vel[k] = vx * damp; vel[k + 1] = vy * damp; vel[k + 2] = vz * damp;
        }
        computePieceCenter(piece);
      }
    }

    for (const ball of activeBalls) {
      if (ball._touchSet.size > 0) {
        // register new impacts
        for (const body of bodies) {
          if (!ball._touchSet.has(body.id)) continue;
          if (!ball._prevTouch.has(body.id)) {
            const cp = ball._contactPoints.get(body.id) || ball.pos;
            const speed = Math.hypot(ball.preVel[0], ball.preVel[1], ball.preVel[2]);
            // gentle re-contacts / rolling touches do not accumulate fracture damage
            const hitSpeed = speed < 2.5 ? 0 : speed;
            const bodySoft = body.softness;
            const score = ball.mass * Math.max(0, hitSpeed) / 34.0 * (0.95 + 0.18 * (1 - bodySoft)) * body.shapeFactor;
            if (score > 0.02) {
              body.addImpact(score, cp, ball);
              this._applyEccentricKick(body, ball, cp);
              this._emit({ type: 'impact', body, ball, point: cp, score, speed });
            }
          }
        }
      }
      // ball velocity from corrected position
      let vx = (ball.pos[0] - ball.prev[0]) / dt;
      let vy = (ball.pos[1] - ball.prev[1]) / dt;
      let vz = (ball.pos[2] - ball.prev[2]) / dt;
      if (vx !== vx || vy !== vy || vz !== vz) { vx = vy = vz = 0; }
      const sp = Math.hypot(vx, vy, vz);
      if (sp > 15) { const q = 15 / sp; vx *= q; vy *= q; vz *= q; }
      // table restitution is injected if the ball arrived with downward speed and nothing softer bounced it
      if (ball._touchedTable) {
        const preDown = -ball.preVel[1];
        if (preDown > 0.7) {
          const bounce = preDown * 0.34;
          if (vy < bounce) vy = bounce;
          if (preDown > 1.0) this._emit({ type: 'ballTable', ball, speed: preDown, point: [ball.pos[0], TABLE_Y + 0.01, ball.pos[2]] });
        }
        vx *= 0.982; vz *= 0.982;
        // rolling spin
        const up = [0, 1, 0];
        const roll = [vz / Math.max(ball.radius, 0.02), 0, -vx / Math.max(ball.radius, 0.02)];
        ball.angVel[0] = lerp(ball.angVel[0], roll[0], 0.35);
        ball.angVel[1] = lerp(ball.angVel[1], 0, 0.2);
        ball.angVel[2] = lerp(ball.angVel[2], roll[2], 0.35);
      } else if (ball._touchSet.size > 0) {
        // spin from jelly contact is damped
        ball.angVel[0] *= 0.92; ball.angVel[1] *= 0.92; ball.angVel[2] *= 0.94;
      } else {
        ball.angVel[0] *= 0.995; ball.angVel[1] *= 0.995; ball.angVel[2] *= 0.995;
      }
      ball.vel[0] = vx; ball.vel[1] = vy; ball.vel[2] = vz;
      ball.quat = quatIntegrate(ball.quat, ball.angVel, dt);
    }

    // ---------- fracture ----------
    for (const body of bodies) {
      const evt = body.tryFracture(this.time);
      if (evt) this._emit(evt);
    }

    // prune balls that have fallen far away
    if (this.time % 1 < dt) {
      this.balls = this.balls.filter((b) => b.active && b.pos[1] > -2.5 && Math.abs(b.pos[0]) < 4.5 && Math.abs(b.pos[2]) < 4.5);
    }
  }

  // A descending ball striking away from the centre of mass delivers an eccentric impulse:
  // part of it becomes whole-body translation and angular velocity, so a high shoulder hit
  // can visibly tip or topple a tall jelly instead of only denting it locally.
  _applyEccentricKick(body, ball, cp) {
    if (!body.pieces.length) return;
    let piece = null, bestD = Infinity;
    for (const pc of body.pieces) {
      const p = pc.pos, n = pc.nodeCount;
      for (let i = 0; i < n; i++) {
        const dx = p[i * 3] - cp[0], dy = p[i * 3 + 1] - cp[1], dz = p[i * 3 + 2] - cp[2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestD) { bestD = d; piece = pc; }
      }
    }
    if (!piece) return;
    const n = piece.nodeCount;
    const pieceMass = Math.max(0.2, body.totalMass * n / Math.max(1, body._origNodeCount));
    const pos = piece.pos, vel = piece.vel, rest = piece.rest;
    let mvx = 0, mvy = 0, mvz = 0;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      mvx += vel[i * 3]; mvy += vel[i * 3 + 1]; mvz += vel[i * 3 + 2];
      const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    mvx /= n; mvy /= n; mvz /= n;
    // contact normal points from the ball centre into the jelly
    let nx = cp[0] - ball.pos[0], ny = cp[1] - ball.pos[1], nz = cp[2] - ball.pos[2];
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    // closing speed along the contact normal (ball pre-impact velocity relative to jelly)
    const rvx = ball.preVel[0] - mvx, rvy = ball.preVel[1] - mvy, rvz = ball.preVel[2] - mvz;
    const closing = (rvx * nx + rvy * ny + rvz * nz);
    if (closing <= 0.25) return;
    const sx = Math.max(0.2, maxX - minX), sy = Math.max(0.2, maxY - minY), sz = Math.max(0.2, maxZ - minZ);
    // only genuinely eccentric contacts transfer rigid-body spin/slide; a near-central hit
    // mainly dents and wraps the jelly, which the contact solver already handles
    const c = piece.center;
    const rx = cp[0] - c[0], ry = cp[1] - c[1], rz = cp[2] - c[2];
    const halfR = 0.5 * Math.max(sx, sz);
    const ecc = clamp((Math.hypot(rx, rz) / Math.max(halfR, 0.1) - 0.15) / 0.45, 0.0, 1.0);
    if (ecc <= 0.01) return;
    // firmer jellies transmit more of the impulse as rigid-body motion; soft ones absorb it
    const alpha = Math.max(0.05, 0.235 - 0.095 * body.softness);
    const jm = ball.mass * closing * alpha * this.kickScale * ecc;
    const Jx = nx * jm, Jy = ny * jm, Jz = nz * jm;
    const dvlx = Jx / pieceMass, dvly = Jy / pieceMass, dvlz = Jz / pieceMass;
    // torque about the piece centre of mass
    const tx = ry * Jz - rz * Jy;
    const ty = rz * Jx - rx * Jz;
    const tz = rx * Jy - ry * Jx;
    // approximate box inertia from rest extents
    const ix = Math.max(0.04, pieceMass * (sy * sy + sz * sz) / 12);
    const iy = Math.max(0.04, pieceMass * (sx * sx + sz * sz) / 12);
    const iz = Math.max(0.04, pieceMass * (sx * sx + sy * sy) / 12);
    let wx = tx / ix, wy = ty / iy, wz = tz / iz;
    const wl = Math.hypot(wx, wy, wz);
    if (wl > 7.5) { const k = 7.5 / wl; wx *= k; wy *= k; wz *= k; }
    const cx = c[0], cy = c[1], cz = c[2];
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      const dx = pos[k] - cx, dy = pos[k + 1] - cy, dz = pos[k + 2] - cz;
      // rigid rotation velocity field + linear impulse, only when not pinned on the table
      const rotX = wy * dz - wz * dy;
      const rotY = wz * dx - wx * dz;
      const rotZ = wx * dy - wy * dx;
      const onTable = pos[k + 1] <= TABLE_Y + 0.004;
      const pin = onTable ? 0.35 : 1.0;
      vel[k] += (dvlx + rotX) * pin;
      vel[k + 1] += (dvly + rotY) * pin;
      vel[k + 2] += (dvlz + rotZ) * pin;
    }
  }

  _solveBallContacts(dt) {
    const balls = this.balls;
    if (!balls.length) return;
    for (const ball of balls) {
      if (!ball.active) continue;
      for (const body of this.bodies) {
        for (const piece of body.pieces) {
          const pos = piece.pos;
          const bnd = piece.boundaryIdx;
          const wN = piece.invMassVal;
          const wB = ball.effInvMass;
          const wSum = wN + wB;
          const rN = NODE_RADIUS * 0.92;
          const minD = ball.radius + rN;
          for (let j = 0; j < bnd.length; j++) {
            const i = bnd[j] * 3;
            const dx = pos[i] - ball.pos[0], dy = pos[i + 1] - ball.pos[1], dz = pos[i + 2] - ball.pos[2];
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= minD * minD) continue;
            const d = Math.sqrt(d2);
            let nx, ny, nz;
            if (d > 1e-5) { nx = dx / d; ny = dy / d; nz = dz / d; }
            else { nx = 0; ny = 1; nz = 0; }
            const pen = minD - d;
            const cN = pen * (wN / wSum);
            const cB = pen * (wB / wSum);
            pos[i] += nx * cN; pos[i + 1] += ny * cN; pos[i + 2] += nz * cN;
            ball.pos[0] -= nx * cB; ball.pos[1] -= ny * cB; ball.pos[2] -= nz * cB;
            ball._touchSet.add(body.id);
            if (!ball._contactPoints.has(body.id)) {
              ball._contactPoints.set(body.id, [pos[i], pos[i + 1], pos[i + 2]]);
            }
          }
        }
      }
    }
  }

  _solveBallTableAndPairs(dt, emitEvents = false) {
    const balls = this.balls.filter((b) => b.active);
    const n = balls.length;
    for (let i = 0; i < n; i++) {
      const b = balls[i];
      if (b.pos[1] < TABLE_Y + b.radius) {
        b.pos[1] = TABLE_Y + b.radius;
        b._touchedTable = true;
      }
      // safety bounds
      b.pos[0] = clamp(b.pos[0], -3.3, 3.3);
      b.pos[2] = clamp(b.pos[2], -2.5, 2.5);
      const br = Math.hypot(b.pos[0], b.pos[2]);
      if (br > 2.73) {
        const k = 2.73 / br;
        b.pos[0] *= k; b.pos[2] *= k;
      }
    }
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = balls[i], b = balls[j];
          const dx = b.pos[0] - a.pos[0], dy = b.pos[1] - a.pos[1], dz = b.pos[2] - a.pos[2];
          const minD = a.radius + b.radius;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= minD * minD || d2 < 1e-10) continue;
          const d = Math.sqrt(d2);
          const nx = dx / d, ny = dy / d, nz = dz / d;
          const pen = minD - d;
          const wA = a.invMass, wB = b.invMass, ws = wA + wB;
          a.pos[0] -= nx * pen * wA / ws; a.pos[1] -= ny * pen * wA / ws; a.pos[2] -= nz * pen * wA / ws;
          b.pos[0] += nx * pen * wB / ws; b.pos[1] += ny * pen * wB / ws; b.pos[2] += nz * pen * wB / ws;
          if (emitEvents && it === 0) {
            const rel = (b.preVel[0] - a.preVel[0]) * nx + (b.preVel[1] - a.preVel[1]) * ny + (b.preVel[2] - a.preVel[2]) * nz;
            if (rel < -0.55) this._emit({ type: 'ballBall', a, b, point: [a.pos[0] + nx * a.radius, a.pos[1] + ny * a.radius, a.pos[2] + nz * a.radius], speed: -rel });
          }
        }
      }
    }
  }

  _solveNodeNode() {
    // uniform hash of boundary nodes; lets fragments and different jellies bump into each other
    const cell = 0.125;
    const map = this._spatial;
    map.clear();
    const nodes = [];
    for (const body of this.bodies) {
      for (const piece of body.pieces) {
        const bnd = piece.boundaryIdx;
        for (let j = 0; j < bnd.length; j++) {
          const i = bnd[j] * 3;
          const p = piece.pos;
          const hx = Math.floor(p[i] / cell), hy = Math.floor(p[i + 1] / cell), hz = Math.floor(p[i + 2] / cell);
          const key = hx + hy * 4096 + hz * 16777216;
          let arr = map.get(key);
          if (!arr) { arr = []; map.set(key, arr); }
          const rec = { piece, i, bodyId: body.id, key, order: nodes.length };
          arr.push(rec);
          nodes.push(rec);
        }
      }
    }
    const minD = 2 * NODE_RADIUS * 0.82;
    const minD2 = minD * minD;
    for (let a = 0; a < nodes.length; a++) {
      const na = nodes[a];
      const pa = na.piece.pos, ia = na.i;
      const x = pa[ia], y = pa[ia + 1], z = pa[ia + 2];
      const hx = Math.floor(x / cell), hy = Math.floor(y / cell), hz = Math.floor(z / cell);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (let oz = -1; oz <= 1; oz++) {
        const arr = map.get((hx + ox) + (hy + oy) * 4096 + (hz + oz) * 16777216);
        if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const nb = arr[k];
          if (nb.order <= na.order) continue;
          if (nb.piece === na.piece) continue;
          const pb = nb.piece.pos, ib = nb.i;
          const dx = pb[ib] - pa[ia], dy = pb[ib + 1] - pa[ia + 1], dz = pb[ib + 2] - pa[ia + 2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= minD2 || d2 < 1e-10) continue;
          const d = Math.sqrt(d2);
          const pen = (minD - d) * 0.5;
          const nx = dx / d, ny = dy / d, nz = dz / d;
          pa[ia] -= nx * pen; pa[ia + 1] -= ny * pen; pa[ia + 2] -= nz * pen;
          pb[ib] += nx * pen; pb[ib + 1] += ny * pen; pb[ib + 2] += nz * pen;
        }
      }
    }
  }
}
