// voxel.js — chunked sparse voxel grid + primitives + greedy mesher.
// All geometry in the film is built on one integer voxel lattice (cell size = 1 unit).

const CS = 16; // chunk size
const CS2 = CS * CS;
const CS3 = CS * CS * CS;

export class VoxelGrid {
  constructor() {
    this.chunks = new Map(); // numeric key -> {ox,oy,oz, data:Uint8Array}
  }
  static key(cx, cy, cz) { return (cx + 512) + (cy + 512) * 1024 + (cz + 512) * 1048576; }
  _chunk(cx, cy, cz, create) {
    const k = VoxelGrid.key(cx, cy, cz);
    let c = this.chunks.get(k);
    if (!c && create) {
      c = { ox: cx * CS, oy: cy * CS, oz: cz * CS, data: new Uint8Array(CS3) };
      this.chunks.set(k, c);
    }
    return c;
  }
  get(x, y, z) {
    const cx = x >> 4, cy = y >> 4, cz = z >> 4;
    const c = this.chunks.get(VoxelGrid.key(cx, cy, cz));
    if (!c) return 0;
    return c.data[(x - c.ox) + (z - c.oz) * CS + (y - c.oy) * CS2];
  }
  set(x, y, z, v) {
    const cx = x >> 4, cy = y >> 4, cz = z >> 4;
    const c = this._chunk(cx, cy, cz, v !== 0);
    if (!c) return;
    c.data[(x - c.ox) + (z - c.oz) * CS + (y - c.oy) * CS2] = v;
  }
  box(x0, y0, z0, x1, y1, z1, mat) {
    const ax = Math.min(x0, x1) | 0, bx = Math.max(x0, x1) | 0;
    const ay = Math.min(y0, y1) | 0, by = Math.max(y0, y1) | 0;
    const az = Math.min(z0, z1) | 0, bz = Math.max(z0, z1) | 0;
    for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) this.set(x, y, z, mat);
  }
  clearBox(x0, y0, z0, x1, y1, z1) { this.box(x0, y0, z0, x1, y1, z1, 0); }
  shellBox(x0, y0, z0, x1, y1, z1, mat, t = 1) {
    this.box(x0, y0, z0, x1, y0 + t - 1, z1, mat);
    this.box(x0, y1 - t + 1, z0, x1, y1, z1, mat);
    this.box(x0, y0, z0, x0 + t - 1, y1, z1, mat);
    this.box(x1 - t + 1, y0, z0, x1, y1, z1, mat);
    this.box(x0, y0, z0, x1, y1, z0 + t - 1, mat);
    this.box(x0, y0, z1 - t + 1, x1, y1, z1, mat);
  }
  cylZ(cx, cy, z0, z1, r, mat, innerR = -1) {
    const r2 = r * r, ir2 = innerR * innerR;
    for (let z = Math.min(z0, z1) | 0; z <= Math.max(z0, z1) | 0; z++)
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          const dx = x - cx, dy = y - cy, d2 = dx * dx + dy * dy;
          if (d2 <= r2 && (innerR < 0 || d2 > ir2)) this.set(x, y, z, mat);
        }
  }
  cylY(cx, cz, y0, y1, r, mat, innerR = -1) {
    const r2 = r * r, ir2 = innerR * innerR;
    for (let y = Math.min(y0, y1) | 0; y <= Math.max(y0, y1) | 0; y++)
      for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++)
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          const dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
          if (d2 <= r2 && (innerR < 0 || d2 > ir2)) this.set(x, y, z, mat);
        }
  }
  cylX(cy, cz, x0, x1, r, mat, innerR = -1) {
    const r2 = r * r, ir2 = innerR * innerR;
    for (let x = Math.min(x0, x1) | 0; x <= Math.max(x0, x1) | 0; x++)
      for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++)
        for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
          const dy = y - cy, dz = z - cz, d2 = dy * dy + dz * dz;
          if (d2 <= r2 && (innerR < 0 || d2 > ir2)) this.set(x, y, z, mat);
        }
  }
  sphere(cx, cy, cz, r, mat, innerR = -1) {
    const r2 = r * r, ir2 = innerR * innerR;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++)
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          const dx = x - cx, dy = y - cy, dz = z - cz, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 <= r2 && (innerR < 0 || d2 > ir2)) this.set(x, y, z, mat);
        }
  }
  ellipsoid(cx, cy, cz, rx, ry, rz, mat, innerScale = -1) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x - cx) / rx, dy = (y - cy) / ry, dz = (z - cz) / rz;
          const d = dx * dx + dy * dy + dz * dz;
          if (d <= 1 && (innerScale < 0 || d > innerScale * innerScale)) this.set(x, y, z, mat);
        }
  }
  line(x0, y0, z0, x1, y1, z1, mat, t = 0) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) * 2 + 1;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const x = Math.round(x0 + dx * f), y = Math.round(y0 + dy * f), z = Math.round(z0 + dz * f);
      if (t <= 0) this.set(x, y, z, mat);
      else this.box(x - t, y - t, z - t, x + t, y + t, z + t, mat);
    }
  }
  count() {
    let n = 0;
    for (const c of this.chunks.values()) for (let i = 0; i < c.data.length; i++) if (c.data[i]) n++;
    return n;
  }
}

// face directions: 0:+X 1:-X 2:+Y 3:-Y 4:+Z 5:-Z ; tangent axes (u,v) with u x v = normal
const DIRS = [
  { n: [1, 0, 0], u: 1, v: 2, axis: 0, s: 1 },
  { n: [-1, 0, 0], u: 2, v: 1, axis: 0, s: -1 },
  { n: [0, 1, 0], u: 2, v: 0, axis: 1, s: 1 },
  { n: [0, -1, 0], u: 0, v: 2, axis: 1, s: -1 },
  { n: [0, 0, 1], u: 0, v: 1, axis: 2, s: 1 },
  { n: [0, 0, -1], u: 1, v: 0, axis: 2, s: -1 },
];

// Greedy-mesh a grid into interleaved vertex data (pos 3f + packed 1u).
// Optimized: single cell pass per chunk, direct typed-array neighbor access.
export function meshGrid(grid, flagsFn) {
  const positions = [];
  const packed = [];
  const indices = [];
  let vcount = 0;

  const emitQuad = (dir, plane, a0, a1, b0, b1, mat, flags) => {
    const D = DIRS[dir];
    const nAxis = D.axis, uAxis = D.u, vAxis = D.v;
    const p = [0, 0, 0];
    p[nAxis] = plane;
    const corner = (au, bv) => {
      const q = [p[0], p[1], p[2]];
      q[uAxis] = au; q[vAxis] = bv;
      return q;
    };
    const c0 = corner(a0, b0), c1 = corner(a1 + 1, b0), c2 = corner(a1 + 1, b1 + 1), c3 = corner(a0, b1 + 1);
    const pk = (dir & 7) | ((mat & 255) << 3) | ((flags & 255) << 11);
    for (const c of [c0, c1, c2, c3]) {
      positions.push(c[0], c[1], c[2]);
      packed.push(pk);
    }
    indices.push(vcount, vcount + 1, vcount + 2, vcount, vcount + 2, vcount + 3);
    vcount += 4;
  };

  // per-dir face lists: faces[dir] = array of [slice, a, b, mat, flags] in chunk-local coords
  for (const chunk of grid.chunks.values()) {
    const { ox, oy, oz, data } = chunk;
    const faces = [[], [], [], [], [], []];
    for (let ly = 0; ly < CS; ly++) {
      for (let lz = 0; lz < CS; lz++) {
        for (let lx = 0; lx < CS; lx++) {
          const m = data[lx + lz * CS + ly * CS2];
          if (!m) continue;
          const gx = ox + lx, gy = oy + ly, gz = oz + lz;
          const lc = [lx, ly, lz];
          for (let d = 0; d < 6; d++) {
            const D = DIRS[d];
            // neighbor local coords
            const nx = lx + D.n[0], ny = ly + D.n[1], nz = lz + D.n[2];
            let nm;
            if (nx >= 0 && nx < CS && ny >= 0 && ny < CS && nz >= 0 && nz < CS) {
              nm = data[nx + nz * CS + ny * CS2];
            } else {
              nm = grid.get(gx + D.n[0], gy + D.n[1], gz + D.n[2]);
            }
            if (nm) continue;
            // face exposed: record in slice along normal axis
            const fl = flagsFn ? flagsFn(gx, gy, gz, m, d) : 0;
            const slice = lc[D.axis];
            const a = lc[D.u], b = lc[D.v];
            faces[d].push(slice, a, b, m, fl);
          }
        }
      }
    }
    // greedy merge per dir
    for (let d = 0; d < 6; d++) {
      const F = faces[d];
      if (!F.length) continue;
      const D = DIRS[d];
      // group by slice
      const bySlice = new Map();
      for (let i = 0; i < F.length; i += 5) {
        const s = F[i];
        let arr = bySlice.get(s);
        if (!arr) { arr = []; bySlice.set(s, arr); }
        arr.push(F[i + 1], F[i + 2], F[i + 3], F[i + 4]);
      }
      for (const [slice, arr] of bySlice) {
        // mask over (a,b) local 0..15
        const mask = new Uint8Array(CS * CS);
        const fmask = new Uint8Array(CS * CS);
        for (let i = 0; i < arr.length; i += 4) {
          mask[arr[i] + arr[i + 1] * CS] = arr[i + 2];
          fmask[arr[i] + arr[i + 1] * CS] = arr[i + 3];
        }
        for (let b = 0; b < CS; b++) {
          for (let a = 0; a < CS;) {
            const m = mask[a + b * CS];
            if (!m) { a++; continue; }
            const fl = fmask[a + b * CS];
            let a2 = a;
            while (a2 + 1 < CS && mask[a2 + 1 + b * CS] === m && fmask[a2 + 1 + b * CS] === fl) a2++;
            let b2 = b;
            outer: while (b2 + 1 < CS) {
              for (let aa = a; aa <= a2; aa++) {
                if (mask[aa + (b2 + 1) * CS] !== m || fmask[aa + (b2 + 1) * CS] !== fl) break outer;
              }
              b2++;
            }
            const planeWorld = (D.axis === 0 ? ox : D.axis === 1 ? oy : oz) + slice + (D.s > 0 ? 1 : 0);
            const aWorld = (D.u === 0 ? ox : D.u === 1 ? oy : oz) + a;
            const bWorld = (D.v === 0 ? ox : D.v === 1 ? oy : oz) + b;
            const aWorld2 = (D.u === 0 ? ox : D.u === 1 ? oy : oz) + a2;
            const bWorld2 = (D.v === 0 ? ox : D.v === 1 ? oy : oz) + b2;
            emitQuad(d, planeWorld, aWorld, aWorld2, bWorld, bWorld2, m, fl);
            for (let bb = b; bb <= b2; bb++) for (let aa = a; aa <= a2; aa++) mask[aa + bb * CS] = 0;
            a = a2 + 1;
          }
        }
      }
    }
  }

  const n = packed.length;
  const buf = new ArrayBuffer(n * 16);
  const f32 = new Float32Array(buf);
  const u32 = new Uint32Array(buf);
  for (let i = 0; i < n; i++) {
    f32[i * 4] = positions[i * 3];
    f32[i * 4 + 1] = positions[i * 3 + 1];
    f32[i * 4 + 2] = positions[i * 3 + 2];
    u32[i * 4 + 3] = packed[i];
  }
  return { vertBytes: buf, indices: new Uint32Array(indices), vertexCount: n };
}

// seeded RNG (mulberry32)
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// precomputed per-axis neighbor tables: for local coord l and step d (-1..1),
// the chunk offset and the wrapped local coordinate
const HOff = [], HWrap = [];
for (let l = 0; l < 16; l++) {
  HOff[l] = [0, 0, 0]; HWrap[l] = [0, 0, 0];
  for (let d = -1; d <= 1; d++) {
    const v = l + d;
    if (v < 0) { HOff[l][d + 1] = -1; HWrap[l][d + 1] = v + 16; }
    else if (v > 15) { HOff[l][d + 1] = 1; HWrap[l][d + 1] = v - 16; }
    else { HOff[l][d + 1] = 0; HWrap[l][d + 1] = v; }
  }
}

// Remove solid cells that are not visible from any empty cell (deep interior).
// Single pass over the ORIGINAL grid: a solid cell is kept iff at least one of
// its 26 neighbours is empty. Fully-interior chunks are cleared wholesale.
// Visible surfaces are unchanged; enclosed hollow gaps emit no visible faces.
export function hollowGrid(grid) {
  const keyOf = (cx, cy, cz) => (cx + 512) + (cy + 512) * 1024 + (cz + 512) * 1048576;
  const fullCache = new Map();
  const isFull = (c) => {
    if (!c) return false;
    let f = fullCache.get(c);
    if (f === undefined) {
      f = true;
      const d = c.data;
      for (let i = 0; i < d.length; i++) if (!d[i]) { f = false; break; }
      fullCache.set(c, f);
    }
    return f;
  };
  // Pass 1: plan clears reading ONLY original data (no mutation during planning)
  const plan = []; // {chunk, whole} or {chunk, mask:Uint8Array}
  let plannedCells = 0;
  for (const [key, chunk] of [...grid.chunks.entries()]) {
    const cx = (key % 1024) - 512;
    const cy = (Math.floor(key / 1024) % 1024) - 512;
    const cz = Math.floor(key / 1048576) - 512;
    const nb = new Array(27);
    let allFull = true;
    for (let oy = -1; oy <= 1; oy++) for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
      const c = (ox === 0 && oy === 0 && oz === 0) ? chunk : grid.chunks.get(keyOf(cx + ox, cy + oy, cz + oz));
      nb[(oy + 1) * 9 + (oz + 1) * 3 + (ox + 1)] = c;
      if (!isFull(c)) allFull = false;
    }
    if (allFull) { plan.push({ chunk, whole: true }); plannedCells += 4096; continue; }
    const { data } = chunk;
    // bounding box of empty cells in this chunk (for fast deep-cell skip)
    let eMinX = 16, eMinY = 16, eMinZ = 16, eMaxX = -1, eMaxY = -1, eMaxZ = -1;
    for (let ly = 0; ly < 16; ly++) for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      if (data[lx + lz * 16 + ly * 256]) continue;
      if (lx < eMinX) eMinX = lx; if (lx > eMaxX) eMaxX = lx;
      if (ly < eMinY) eMinY = ly; if (ly > eMaxY) eMaxY = ly;
      if (lz < eMinZ) eMinZ = lz; if (lz > eMaxZ) eMaxZ = lz;
    }
    let mask = null;
    for (let ly = 0; ly < 16; ly++) for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const i = lx + lz * 16 + ly * 256;
      if (!data[i]) continue;
      // fast path: cell interior to the chunk and its 26-neighbourhood cannot
      // reach any empty cell (empties live inside [eMin..eMax] per axis)
      const interior = lx > 0 && lx < 15 && ly > 0 && ly < 15 && lz > 0 && lz < 15;
      const farFromEmpty = (lx + 1 < eMinX || lx - 1 > eMaxX || ly + 1 < eMinY || ly - 1 > eMaxY || lz + 1 < eMinZ || lz - 1 > eMaxZ);
      if (interior && farFromEmpty) {
        if (!mask) mask = new Uint8Array(4096);
        mask[i] = 1; plannedCells++;
        continue;
      }
      let keep = false;
      for (let dy = -1; dy <= 1 && !keep; dy++) for (let dz = -1; dz <= 1 && !keep; dz++) for (let dx = -1; dx <= 1 && !keep; dx++) {
        if (dx === 0 && dy === 0 && dz === 0) continue;
        const ox = HOff[lx][dx + 1], oy = HOff[ly][dy + 1], oz = HOff[lz][dz + 1];
        const c = (ox === 0 && oy === 0 && oz === 0) ? chunk : nb[(oy + 1) * 9 + (oz + 1) * 3 + (ox + 1)];
        if (!c) { keep = true; break; }
        const wx = HWrap[lx][dx + 1], wy = HWrap[ly][dy + 1], wz = HWrap[lz][dz + 1];
        if (!c.data[wx + wz * 16 + wy * 256]) keep = true;
      }
      if (!keep) {
        if (!mask) mask = new Uint8Array(4096);
        mask[i] = 1;
        plannedCells++;
      }
    }
    if (mask) plan.push({ chunk, mask });
  }
  // Pass 2: apply
  let clearedCells = 0, clearedChunks = 0;
  for (const p of plan) {
    if (p.whole) { p.chunk.data.fill(0); clearedCells += 4096; clearedChunks++; }
    else {
      const d = p.chunk.data, m = p.mask;
      for (let i = 0; i < 4096; i++) if (m[i]) { d[i] = 0; clearedCells++; }
    }
  }
  // drop fully emptied chunks
  for (const [key, chunk] of [...grid.chunks.entries()]) {
    const d = chunk.data;
    let any = false;
    for (let i = 0; i < d.length; i++) if (d[i]) { any = true; break; }
    if (!any) { grid.chunks.delete(key); clearedChunks++; }
  }
  return { clearedCells, clearedChunks, remainingChunks: grid.chunks.size };
}

// 3D value noise
export function makeNoise3(seed) {
  const r = rng(seed);
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const grad = (h, x, y, z) => {
    switch (h & 7) {
      case 0: return x + y; case 1: return x - y; case 2: return -x + y; case 3: return -x - y;
      case 4: return x + z; case 5: return x - z; case 6: return y + z; default: return y - z;
    }
  };
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a, b, t) => a + (b - a) * t;
  return function (x, y, z) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    const u = fade(x), v = fade(y), w = fade(z);
    const A = perm[X] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z;
    const B = perm[X + 1] + Y, BA = perm[B] + Z, BB = perm[B + 1] + Z;
    return lerp(
      lerp(lerp(grad(perm[AA], x, y, z), grad(perm[BA], x - 1, y, z), u),
        lerp(grad(perm[AB], x, y - 1, z), grad(perm[BB], x - 1, y - 1, z), u), v),
      lerp(lerp(grad(perm[AA + 1], x, y, z - 1), grad(perm[BA + 1], x - 1, y, z - 1), u),
        lerp(grad(perm[AB + 1], x, y - 1, z - 1), grad(perm[BB + 1], x - 1, y - 1, z - 1), u), v),
      w);
  };
}
