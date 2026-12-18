// asteroids.js — voxel asteroid fields + precomputed fragmentation.
import { VoxelGrid, rng, makeNoise3 } from './voxel.js';
import { M } from './materials.js';

// Build one irregular voxel asteroid centered at origin.
// Hollow for larger radii (invisible interior not filled). Returns grid.
export function buildAsteroid(r, seed, opts = {}) {
  const g = new VoxelGrid();
  const rand = rng(seed);
  const noise = makeNoise3(seed * 7 + 13);
  const noise2 = makeNoise3(seed * 13 + 5);
  const rx = r * (0.8 + rand() * 0.5), ry = r * (0.7 + rand() * 0.5), rz = r * (0.8 + rand() * 0.5);
  const hollow = opts.hollow !== undefined ? opts.hollow : (r > 45 ? 0.45 + rand() * 0.2 : 0);
  const cr = Math.ceil(Math.max(rx, ry, rz) * 1.35) + 2;
  const cells = []; // [x,y,z,mat]
  for (let y = -cr; y <= cr; y++) {
    const ny = y / ry;
    for (let z = -cr; z <= cr; z++) {
      const nz = z / rz;
      for (let x = -cr; x <= cr; x++) {
        const nx = x / rx;
        const d = nx * nx + ny * ny + nz * nz;
        if (d > 2.1) continue;
        const n1 = noise(x * 0.06, y * 0.06, z * 0.06);
        const n2 = noise2(x * 0.15, y * 0.15, z * 0.15);
        const surf = 1.0 + n1 * 0.35 + n2 * 0.12;
        if (d > surf) continue;
        if (hollow > 0 && d < hollow * hollow * surf) continue;
        const band = Math.sin(y * 0.11 + n1 * 2.5) + noise2(x * 0.03, y * 0.03, z * 0.03) * 0.8;
        let mat = M.ROCK_M;
        if (band > 0.7) mat = M.ROCK_L;
        else if (band < -0.6) mat = M.ROCK_D;
        if (d < 0.35 && hollow === 0) mat = M.ROCK_D;
        g.set(x, y, z, mat);
        cells.push(x, y, z);
      }
    }
  }
  // carve cracks: planar slits through the cell list
  const nCracks = 2 + Math.floor(rand() * 3);
  for (let c = 0; c < nCracks; c++) {
    const ax = rand() * 2 - 1, ay = rand() * 2 - 1, az = rand() * 2 - 1;
    const al = Math.hypot(ax, ay, az) || 1;
    const off = (rand() * 2 - 1) * r * 0.5;
    const w = 1 + Math.floor(rand() * 2);
    for (let i = 0; i < cells.length; i += 3) {
      const x = cells[i], y = cells[i + 1], z = cells[i + 2];
      if (!g.get(x, y, z)) continue;
      const dist = Math.abs((x * ax + y * ay + z * az) / al - off);
      if (dist < w) g.set(x, y, z, 0);
    }
  }
  // carve a through-hole sometimes
  if (opts.hole !== false && rand() < 0.6) {
    const hx = (rand() * 2 - 1) * r * 0.4, hy = (rand() * 2 - 1) * r * 0.4;
    const hr = r * (0.12 + rand() * 0.15);
    const hr2 = hr * hr;
    for (let i = 0; i < cells.length; i += 3) {
      const x = cells[i], y = cells[i + 1], z = cells[i + 2];
      if (!g.get(x, y, z)) continue;
      const dx = x - hx, dy = y - hy;
      if (dx * dx + dy * dy < hr2) g.set(x, y, z, 0);
    }
  }
  return g;
}

// collect filled cells of a grid into a flat array [x,y,z,mat,...]
export function cellList(grid) {
  const out = [];
  for (const c of grid.chunks.values()) {
    const d = c.data;
    for (let ly = 0; ly < 16; ly++) for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const m = d[lx + lz * 16 + ly * 256];
      if (m) out.push(c.ox + lx, c.oy + ly, c.oz + lz, m);
    }
  }
  return out;
}

// Split an asteroid grid into chunks by nearest-seed partition.
// Returns {chunks:[{grid, center, owner}], owner:Map}
export function splitAsteroid(grid, k, seed) {
  const rand = rng(seed);
  const cells = cellList(grid);
  const n = cells.length / 4;
  // seed points from random filled cells
  const seeds = [];
  for (let i = 0; i < k; i++) {
    const idx = Math.floor(rand() * n) * 4;
    seeds.push([cells[idx], cells[idx + 1], cells[idx + 2]]);
  }
  // assign each cell to nearest seed
  const assign = new Uint8Array(n);
  const counts = new Array(k).fill(0);
  const sums = Array.from({ length: k }, () => [0, 0, 0]);
  for (let i = 0; i < n; i++) {
    const x = cells[i * 4], y = cells[i * 4 + 1], z = cells[i * 4 + 2];
    let best = 0, bd = Infinity;
    for (let s = 0; s < k; s++) {
      const dx = x - seeds[s][0], dy = y - seeds[s][1], dz = z - seeds[s][2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; best = s; }
    }
    assign[i] = best;
    counts[best]++;
    sums[best][0] += x; sums[best][1] += y; sums[best][2] += z;
  }
  // build chunk grids recentered at centroid
  const owner = new Map();
  const chunks = [];
  for (let s = 0; s < k; s++) {
    if (!counts[s]) continue;
    const cx = Math.round(sums[s][0] / counts[s]);
    const cy = Math.round(sums[s][1] / counts[s]);
    const cz = Math.round(sums[s][2] / counts[s]);
    chunks.push({ grid: new VoxelGrid(), center: [cx, cy, cz], owner: s, cellIdx: [] });
  }
  const chunkByOwner = new Map(chunks.map(c => [c.owner, c]));
  for (let i = 0; i < n; i++) {
    const s = assign[i];
    const ch = chunkByOwner.get(s);
    if (!ch) continue;
    const x = cells[i * 4], y = cells[i * 4 + 1], z = cells[i * 4 + 2], m = cells[i * 4 + 3];
    ch.grid.set(x - ch.center[0], y - ch.center[1], z - ch.center[2], m);
    owner.set(x + ',' + y + ',' + z, s);
  }
  return { chunks, owner, seeds };
}

// bounds of a grid
export function gridBounds(grid) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const c of grid.chunks.values()) {
    for (let ly = 0; ly < 16; ly++) for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      if (!c.data[lx + lz * 16 + ly * 256]) continue;
      const x = c.ox + lx, y = c.oy + ly, z = c.oz + lz;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
  }
  return [x0, y0, z0, x1, y1, z1];
}
