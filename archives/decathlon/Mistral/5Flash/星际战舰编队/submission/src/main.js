// main.js — boot, asset build, auto-loop playback, deterministic video export interface.
import { createGL, VoxelMesh, quatFromAxisAngle } from './glutil.js';
import { meshGrid, VoxelGrid, rng, hollowGrid } from './voxel.js';
import { matFlags, M } from './materials.js';
import { Renderer, Billboards } from './renderer.js';
import { buildFlagship, buildEscort, buildVanguard, buildCraft, buildMissile, buildReactorRing, buildMechArm, buildEnergyBlock, buildCiwsTurret } from './ships.js';
import { buildAsteroid, splitAsteroid, gridBounds } from './asteroids.js';
import { Timeline, FIELD_A, cameraAt } from './timeline.js';
import { FLEET, T_LOOP } from './fleet.js';

const canvas = document.getElementById('view');
const bootEl = document.getElementById('boot');
const bootBar = document.getElementById('bootbar');

const gl = createGL(canvas);
const renderer = new Renderer(gl, canvas);
window.__gl = gl;
window.__renderer = renderer;
const billboards = new Billboards(90000);

function setProgress(p) { bootBar.style.width = (p * 100).toFixed(0) + '%'; }
function frameYield() { return new Promise(r => setTimeout(r, 0)); }

const params = new URLSearchParams(location.search);
const debugCam = params.has('cam') ? params.get('cam').split(',').map(Number) : null;
const debugTarget = params.has('target') ? params.get('target').split(',').map(Number) : [0, 0, 0];
const debugFov = params.has('fov') ? parseFloat(params.get('fov')) : 0;

let assets = null;
let timeline = null;
let startTime = performance.now();
let paused = params.has('t');
let fixedT = params.has('t') ? parseFloat(params.get('t')) : 0;
let exportMode = false;

function meshOpts(grid, extraFn) {
  return meshGrid(grid, (x, y, z, m, d) => {
    let f = matFlags(m);
    if (extraFn) f |= extraFn(x, y, z, m, d);
    return f;
  });
}

async function build() {
  const t0 = performance.now();
  const A = {};

  // ---- flagship ----
  setProgress(0.03); await frameYield();
  const flag = buildFlagship();
  A.flagMeta = flag.meta;
  setProgress(0.22); await frameYield();
  // spec 2.10: don't fill invisible interior — hollow deep solid cells
  const voxBefore = flag.grid.count();
  const chunkBefore = flag.grid.chunks.size;
  const ht0 = performance.now();
  const hollowInfo = hollowGrid(flag.grid);
  console.log('hollow: voxels', voxBefore, '->', flag.grid.count(), 'chunks', chunkBefore, '->', hollowInfo.remainingChunks, 'ms', (performance.now() - ht0) | 0);
  const inBoxes = flag.meta.interiorBoxes;
  const flagFlags = (x, y, z, m) => {
    const f = matFlags(m);
    if (f & 1) return f;
    for (let i = 0; i < inBoxes.length; i++) {
      const b = inBoxes[i];
      if (x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5]) return f | 1;
    }
    return f;
  };
  let md = meshGrid(flag.grid, flagFlags);
  A.flagMesh = new VoxelMesh(gl, md);
  console.log('flagship verts', md.vertexCount, 'build ms', (performance.now() - t0) | 0);
  setProgress(0.38); await frameYield();

  // ---- fleet class meshes ----
  const escort = buildEscort(false), escortL = buildEscort(true);
  const vanguard = buildVanguard(false), vanguardL = buildVanguard(true);
  hollowGrid(escort.grid); hollowGrid(escortL.grid);
  hollowGrid(vanguard.grid); hollowGrid(vanguardL.grid);
  A.escortMeta = escort.meta; A.vanguardMeta = vanguard.meta;
  A.classMeshes = {
    escort: new VoxelMesh(gl, meshOpts(escort.grid)),
    vanguard: new VoxelMesh(gl, meshOpts(vanguard.grid)),
    escortLOD: new VoxelMesh(gl, meshOpts(escortL.grid)),
    vanguardLOD: new VoxelMesh(gl, meshOpts(vanguardL.grid)),
  };
  setProgress(0.48); await frameYield();

  // ---- small meshes ----
  const craft = buildCraft();
  A.craftMesh = new VoxelMesh(gl, meshOpts(craft.grid));
  const missile = buildMissile();
  A.missileMesh = new VoxelMesh(gl, meshOpts(missile.grid));
  A.ringMeshes = [
    new VoxelMesh(gl, meshOpts(buildReactorRing(52, 3, 11).grid)),
    new VoxelMesh(gl, meshOpts(buildReactorRing(64, 3, 22).grid)),
    new VoxelMesh(gl, meshOpts(buildReactorRing(44, 3, 33).grid)),
  ];
  A.energyBlockMesh = new VoxelMesh(gl, meshOpts(buildEnergyBlock().grid));
  A.mechArmMesh = new VoxelMesh(gl, meshOpts(buildMechArm().grid));
  A.ciwsTurretMesh = new VoxelMesh(gl, meshOpts(buildCiwsTurret().grid));
  // chip meshes: 4 tiny voxel clusters
  A.chipMeshes = [];
  const crand = rng(3131);
  for (let c = 0; c < 4; c++) {
    const g = new VoxelGrid();
    const n = 2 + Math.floor(crand() * 4);
    for (let i = 0; i < n; i++) {
      const x = Math.round((crand() - 0.5) * 4), y = Math.round((crand() - 0.5) * 4), z = Math.round((crand() - 0.5) * 4);
      g.set(x, y, z, crand() < 0.3 ? M.ROCK_L : M.ROCK_M);
      if (crand() < 0.5) g.set(x + 1, y, z, M.ROCK_D);
    }
    A.chipMeshes.push(new VoxelMesh(gl, meshOpts(g)));
  }
  setProgress(0.56); await frameYield();

  // ---- asteroids ----
  const astRand = rng(8080);
  A.asteroids = { fieldA: [], fieldB: [], debris: [] };
  const mkAsteroid = (r, seed, kind, offset, extra) => {
    const grid = buildAsteroid(r, seed);
    const bounds = gridBounds(grid);
    const mesh = new VoxelMesh(gl, meshOpts(grid));
    return { grid, bounds, mesh, r, kind, offset, extra: extra || 0, splitT: undefined, chunks: null, seed };
  };
  // field A: 5 targets + medium + small (y spread clamped so the flagship hull
  // occludes the whole cluster in the opening frame)
  const fieldADefs = [
    { r: 90, off: [0, 0, 0] },
    { r: 60, off: [-260, 60, -180] },
    { r: 70, off: [220, -80, 150] },
    { r: 45, off: [-180, -40, 220] },
    { r: 40, off: [300, 100, -260] },
  ];
  for (let i = 0; i < fieldADefs.length; i++) {
    const d = fieldADefs[i];
    A.asteroids.fieldA.push(mkAsteroid(d.r, 100 + i * 17, 'A', d.off));
  }
  for (let i = 0; i < 6; i++) {
    const off = [(astRand() - 0.5) * 1400, (astRand() - 0.5) * 400, (astRand() - 0.5) * 1100];
    A.asteroids.fieldA.push(mkAsteroid(20 + astRand() * 15, 200 + i * 13, 'A', off));
  }
  for (let i = 0; i < 6; i++) {
    const off = [(astRand() - 0.5) * 1400, (astRand() - 0.5) * 500, (astRand() - 0.5) * 1400];
    A.asteroids.fieldA.push(mkAsteroid(8 + astRand() * 7, 300 + i * 11, 'A', off));
  }
  setProgress(0.66); await frameYield();
  // field B: distant static scenery (port side far ahead)
  const fieldBDefs = [
    { r: 110, off: [-2600, 300, -9500] },
    { r: 80, off: [-3900, -250, -11500] },
    { r: 120, off: [1400, 550, -13500] },
    { r: 70, off: [-1300, -450, -8200] },
  ];
  for (let i = 0; i < fieldBDefs.length; i++) {
    A.asteroids.fieldB.push(mkAsteroid(fieldBDefs[i].r, 400 + i * 19, 'B', fieldBDefs[i].off));
  }
  // debris: fast CIWS targets sweeping past the starboard side
  for (let i = 0; i < 6; i++) {
    const off = [420 + astRand() * 200, 150 + astRand() * 130, -19517 + (astRand() - 0.5) * 1200];
    A.asteroids.debris.push(mkAsteroid(8 + astRand() * 6, 500 + i * 23, 'D', off, 250 + astRand() * 20));
  }
  setProgress(0.74); await frameYield();

  // ---- fragmentation for the 5 targets ----
  const targets = A.asteroids.fieldA.slice(0, 5);
  const chunkCounts = [4, 3, 3, 3, 3];
  for (let i = 0; i < targets.length; i++) {
    const ast = targets[i];
    const split = splitAsteroid(ast.grid, chunkCounts[i], 600 + i * 31);
    const srand = rng(700 + i * 13);
    ast.chunks = split.chunks.map((ch, ci) => {
      // mesh with hot inner faces: neighbor occupied in original grid by another chunk
      const center = ch.center;
      const flagsFn = (x, y, z, m, dir) => {
        const d = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][dir];
        const nx = x + center[0] + d[0], ny = y + center[1] + d[1], nz = z + center[2] + d[2];
        if (ast.grid.get(nx, ny, nz)) {
          const owner = split.owner.get(nx + ',' + ny + ',' + nz);
          if (owner !== undefined && owner !== ch.owner) return 4; // hot fracture face
        }
        return 0;
      };
      const cmd = meshGrid(ch.grid, (x, y, z, m, d) => matFlags(m) | flagsFn(x, y, z, m, d));
      const mesh = new VoxelMesh(gl, cmd);
      // separation velocity: away from asteroid center + random
      const dirOut = [ch.center[0], ch.center[1], ch.center[2]];
      const dl = Math.hypot(...dirOut) || 1;
      const speed = 2 + srand() * 4;
      const vel = [
        dirOut[0] / dl * speed + (srand() - 0.5) * 6,
        dirOut[1] / dl * speed + (srand() - 0.5) * 6,
        dirOut[2] / dl * speed + (srand() - 0.5) * 6,
      ];
      const axis = [srand() - 0.5, srand() - 0.5, srand() - 0.5];
      const al = Math.hypot(...axis) || 1;
      return {
        mesh, center: ch.center, vel,
        axis: [axis[0] / al, axis[1] / al, axis[2] / al],
        angVel: (srand() - 0.5) * 0.25,
      };
    });
    // free the original grid memory after chunking (keep bounds)
    ast.grid = null;
  }
  setProgress(0.92); await frameYield();

  // ---- timeline ----
  A.asteroids.fieldA.forEach(a => { a.kind = 'A'; });
  A.asteroids.fieldB.forEach(a => { a.kind = 'B'; });
  A.asteroids.debris.forEach(a => { a.kind = 'D'; });
  timeline = new Timeline(A);
  assets = A;
  console.log('total build ms', (performance.now() - t0) | 0);
  setProgress(1); await frameYield();
}

// camera basis for billboards (matches renderer internal computation)
function computeBasis(camPos, camTarget) {
  let fwd = [camTarget[0] - camPos[0], camTarget[1] - camPos[1], camTarget[2] - camPos[2]];
  const fl = Math.hypot(...fwd) || 1; fwd = fwd.map(v => v / fl);
  // right = normalize(cross(fwd, worldUp(0,1,0)))
  let right = [-fwd[2], 0, fwd[0]];
  const rl = Math.hypot(...right) || 1; right = right.map(v => v / rl);
  const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  return { fwd, right, up, camPos };
}

function renderAt(t) {
  const w = Math.min(window.innerWidth * (window.devicePixelRatio || 1), 3840);
  const h = Math.min(window.innerHeight * (window.devicePixelRatio || 1), 2160);
  renderer.resize(w, h);
  let st;
  if (debugCam) {
    // debug free camera: still assemble the world at time t
    st = timeline.frame(t, billboards, computeBasis(debugCam, debugTarget));
    st.camPos = debugCam; st.camTarget = debugTarget;
    if (debugFov) st.fov = debugFov;
  } else {
    const cam = cameraAt(t);
    st = timeline.frame(t, billboards, computeBasis(cam.pos, cam.target));
  }
  window.__lastState = st;
  renderer.render(st);
}

function currentT() {
  if (exportMode) return exportT;
  if (paused) return fixedT;
  return ((performance.now() - startTime) / 1000) % T_LOOP;
}
let exportT = 0;

function loop() {
  if (!exportMode) renderAt(currentT());
  requestAnimationFrame(loop);
}

// ---------------- video export interface ----------------
window.videoExport = {
  runs: ['tour'],
  async begin(runId, opts) {
    const fps = (opts && opts.fps) || 60;
    exportMode = true;
    exportT = 0;
    this._fps = fps;
    return { frames: Math.round(T_LOOP * fps) };
  },
  async frame(i) {
    exportT = i / this._fps;
    renderAt(exportT);
    gl.finish();
  },
  end() {
    exportMode = false;
    startTime = performance.now() - (exportT % T_LOOP) * 1000;
  },
};

// ---------------- debug hooks ----------------
window.__debug = {
  setTime(t) { paused = true; fixedT = t; exportMode = false; renderAt(t); },
  resume() { paused = false; exportMode = false; startTime = performance.now(); },
  camera: (t) => cameraAt(t),
  info: () => ({ ready: !!assets }),
  timeline: () => timeline,
  beam: (t) => timeline.beamState(t),
};

async function main() {
  await build();
  bootEl.classList.add('done');
  window.__ready = true;
  if (paused) renderAt(fixedT);
  requestAnimationFrame(loop);
}

main().catch(e => {
  console.error(e);
  bootEl.innerHTML = '<div style="color:#f66;max-width:80%;white-space:pre-wrap">' + (e.stack || e.message) + '</div>';
});
