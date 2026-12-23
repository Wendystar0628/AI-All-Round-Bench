// 造型 Worker：生成体素网格并网格化
import { meshGrid, occupancy } from '../voxel/mesher.js';
import { buildFlagship } from '../models/flagship.js';
import { buildGuard, buildVanguard, buildBoat, buildTurretBase, buildTurretHead, buildPDHead, buildPDBase, buildMissile } from '../models/escorts.js';
import { buildRock, fracture, raycast } from '../models/asteroids.js';
import { buildBridge, buildHoloGrid, buildHoloShip, buildHoloScreen } from '../models/bridge.js';
import { buildHangar } from '../models/hangar.js';
import { buildCore, buildCoreRing, buildDrone } from '../models/core.js';
import { buildGallery, buildClaw, buildBlock } from '../models/gallery.js';
import { TARGETS, SEEDS, raysFor } from '../show/battle.js';
import { MAT } from '../voxel/materials.js';
import { buildGate } from '../models/gate.js';

const BUILDERS = {
  flagship: buildFlagship, guard: buildGuard, vanguard: buildVanguard, boat: buildBoat,
  turretBase: buildTurretBase, turretHead: buildTurretHead, pdHead: buildPDHead, pdBase: buildPDBase, missile: buildMissile,
  bridge: buildBridge, holoGrid: buildHoloGrid,
  holoFlag: () => buildHoloShip('flag'), holoGuard: () => buildHoloShip('guard'), holoVan: () => buildHoloShip('van'), holoRock: () => buildHoloShip('rock'),
  holoScreen0: () => buildHoloScreen(3), holoScreen1: () => buildHoloScreen(8),
  hangar: buildHangar, core: buildCore,
  ring0: () => buildCoreRing(36, 45, 6, 3, 0.16), ring1: () => buildCoreRing(46, 53, 4, 2, 0.2),
  ring2: () => buildCoreRing(33, 41, 8, 4, 0.14), ring3: () => buildCoreRing(55, 60, 3, 6, 0.1),
  drone: buildDrone, gallery: buildGallery, claw: buildClaw, block: () => buildBlock(), blockW: () => buildBlock(MAT.BLOCKW), gate: buildGate,
};

self.onmessage = (ev) => {
  const { id, name } = ev.data;
  try {
    const res = build(name);
    const transfer = [];
    for (const p of res.parts) transfer.push(p.data.buffer);
    if (res.occ) transfer.push(res.occ.data.buffer);
    self.postMessage({ id, name, res }, transfer);
  } catch (e) {
    self.postMessage({ id, name, error: String(e && e.stack || e) });
  }
};

function build(name) {
  if (name.startsWith('ast:')) return buildTarget(name.slice(4));
  if (name.startsWith('rock:')) {
    const k = +name.slice(5);
    const sizes = [[34, 26, 30], [22, 18, 24], [14, 12, 13], [9, 8, 10], [52, 40, 46], [70, 56, 60]];
    const [a, b, c] = sizes[k];
    const { grid } = buildRock(1000 + k * 17, a, b, c, { holes: k > 3 ? 4 : 2, cuts: 4, tunnel: k >= 4 });
    return pack(grid, null, true);
  }
  const g = BUILDERS[name]();
  const big = ['flagship', 'guard', 'vanguard', 'bridge', 'hangar', 'core', 'gallery'].includes(name);
  return pack(g, null, big);
}

function pack(grid, parts, occ) {
  return { origin: [grid.ox, grid.oy, grid.oz], size: [grid.nx, grid.ny, grid.nz], parts: meshGrid(grid, parts), occ: occ ? occupancy(grid, 4) : null };
}

function buildTarget(key) {
  const t = TARGETS[key];
  const seedMap = { A: 201, B: 305, C: 412, D1: 521, D2: 633, D3: 747 };
  const [rx, ry, rz] = t.r;
  const small = key.startsWith('D');
  const { grid } = buildRock(seedMap[key], rx, ry, rz, { holes: small ? 1 : 4, cuts: small ? 3 : 5, tunnel: key === 'A' || key === 'C' });
  // 射线命中点（舰队坐标）
  const hits = {};
  for (const r of raysFor(key)) {
    const o = [r.o[0] - t.c[0], r.o[1] - t.c[1], r.o[2] - t.c[2]];
    const a = [r.a[0] - t.c[0], r.a[1] - t.c[1], r.a[2] - t.c[2]];
    // 从包围球外开始步进
    const d = [a[0] - o[0], a[1] - o[1], a[2] - o[2]];
    const L = Math.hypot(...d);
    const start = Math.max(0, L - Math.max(rx, ry, rz) * 2.2);
    const s = [o[0] + (d[0] / L) * start, o[1] + (d[1] / L) * start, o[2] + (d[2] / L) * start];
    const h = raycast(grid, s, a);
    hits[r.id] = [h[0] + t.c[0], h[1] + t.c[1], h[2] + t.c[2]];
  }
  const seeds = SEEDS[key].map((s) => [s[0], s[1], s[2], s[3]]);
  const { parts, centers } = fracture(grid, seeds, 0.045, small ? 4 : 16);
  const out = pack(grid, parts, true);
  out.hits = hits;
  out.centers = centers;
  return out;
}
