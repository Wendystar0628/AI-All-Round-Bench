(function () {
  const App = (window.App = window.App || {});
  const M = App.Math;

  // Tank interior domain:
  // X in [-1.44, +1.44] (Lx = 2.88m, NX = 144, h = 0.02m)
  // Y in [ 0.00, +1.12] (Ly = 1.12m, NY = 56,  h = 0.02m)
  // Z in [-0.36, +0.36] (Lz = 0.72m, NZ = 36,  h = 0.02m)
  const TANK_MIN_X = -1.44;
  const TANK_MAX_X = 1.44;
  const TANK_MIN_Y = 0.0;
  const TANK_MAX_Y = 1.12;
  const TANK_MIN_Z = -0.36;
  const TANK_MAX_Z = 0.36;

  const NX = 144;
  const NY = 56;
  const NZ = 36;
  const CELL_H = 0.02;

  const SX = NX + 1; // 145
  const SY = NY + 1; // 57
  const SZ = NZ + 1; // 37
  const MAC_SLICE = SX * SY * SZ; // 305,805

  // 3D Render Density Grid (1.333cm voxels)
  const R_NX = 216;
  const R_NY = 84;
  const R_NZ = 54;
  const R_TOTAL = R_NX * R_NY * R_NZ; // 979,776

  // Caustic 2D Grid
  const C_NX = 256;
  const C_NZ = 128;

  const MAX_WHITEWATER = 65536;
  const MAX_TANK_SPHERES = 64;

  // Sculpted underwater shoaling bathymetry (JS mirror of WGSL terrainHeight):
  // - Deep left launch basin [-1.30, -0.15] (depth ~0.44m)
  // - Smooth shoaling ramp rising from x=-0.15 up to breaker bar crest (y=0.205m) at x=0.60 (steepens & overturns waves!)
  // - Asymmetric 3D reef headland on back-center (x=0.58, z=-0.15, peak y~0.335m) with front bypass channel (+z) so waves climb, overtop & wrap around!
  // - Far-right runup trough dipping to y=0.09m before vertical far glass wall x=1.44 so waves slam up the wall & reflect!
  function evalTerrainHeightJS(x, z) {
    const up = M.smoothstep(-0.16, 0.58, x);
    const down = 1.0 - 0.56 * M.smoothstep(0.76, 1.18, x);
    const shoalBar = 0.202 * up * down;

    const dx = (x - 0.58) / 0.25;
    const dz = (z + 0.15) / 0.20;
    const headland = 0.132 * Math.exp(-(dx * dx + dz * dz) * 1.45);

    const dx2 = (x - 0.94) / 0.19;
    const dz2 = (z - 0.16) / 0.16;
    const frontSill = 0.056 * Math.exp(-(dx2 * dx2 + dz2 * dz2) * 1.65);

    const wallToe = 0.036 * M.smoothstep(1.32, 1.44, x);
    return shoalBar + headland + frontSill + wallToe;
  }

  const FLUID_COMMON_WGSL = /* wgsl */ `
const TANK_MIN_X: f32 = -1.44;
const TANK_MAX_X: f32 =  1.44;
const TANK_MIN_Y: f32 =  0.00;
const TANK_MAX_Y: f32 =  1.12;
const TANK_MIN_Z: f32 = -0.36;
const TANK_MAX_Z: f32 =  0.36;

const NX: u32 = 144u;
const NY: u32 = 56u;
const NZ: u32 = 36u;
const CELL_H: f32 = 0.02;
const INV_H: f32 = 50.0;

const SX: u32 = 145u;
const SY: u32 = 57u;
const SZ: u32 = 37u;
const MAC_SLICE: u32 = 305805u;

const R_NX: u32 = 216u;
const R_NY: u32 = 84u;
const R_NZ: u32 = 54u;

const C_NX: u32 = 256u;
const C_NZ: u32 = 128u;

const FIXED_SCALE: f32 = 1024.0;
const INV_FIXED_SCALE: f32 = 1.0 / 1024.0;
const REST_DENSITY: f32 = 8.0;

struct SimParams {
  dt: f32,
  gravity: f32,
  paddleX: f32,
  paddleVel: f32,

  numParticles: u32,
  numSpheres: u32,
  sorColor: u32,
  stepCounter: u32,

  flipRatio: f32,
  driftGain: f32,
  simTime: f32,
  waveRunning: f32,

  groupDensities: vec4<f32>,
};

struct TankSphere {
  posRad: vec4<f32>,     // xyz: pos, w: radius
  velDens: vec4<f32>,    // xyz: vel, w: densityRatio
  angGroup: vec4<f32>,   // xyz: omega, w: groupIndex (0..3)
  quat: vec4<f32>,       // xyzw: orientation quaternion
  colSub: vec4<f32>,     // rgb: color, w: submergedFraction
  prevSplash: vec4<f32>, // xyz: prevSubstepPos, w: splashImpulseAccumulator
};

struct WhitewaterParticle {
  posLife: vec4<f32>, // xyz: pos, w: remainingLife (<=0 inactive)
  velKind: vec4<f32>, // xyz: vel, w: kind (0=spray, 1=foam, 2=bubble)
};

fn macIdx(i: u32, j: u32, k: u32) -> u32 {
  return (k * SY + j) * SX + i;
}

fn sCurve(e0: f32, e1: f32, x: f32) -> f32 {
  let t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

fn terrainHeight(x: f32, z: f32) -> f32 {
  let up = sCurve(-0.16, 0.58, x);
  let down = 1.0 - 0.56 * sCurve(0.76, 1.18, x);
  let shoalBar = 0.202 * up * down;

  let dx = (x - 0.58) / 0.25;
  let dz = (z + 0.15) / 0.20;
  let headland = 0.132 * exp(-(dx * dx + dz * dz) * 1.45);

  let dx2 = (x - 0.94) / 0.19;
  let dz2 = (z - 0.16) / 0.16;
  let frontSill = 0.056 * exp(-(dx2 * dx2 + dz2 * dz2) * 1.65);

  let wallToe = 0.036 * sCurve(1.32, 1.44, x);
  return shoalBar + headland + frontSill + wallToe;
}

fn terrainNormal(x: f32, z: f32) -> vec3<f32> {
  let eps = 0.012;
  let hx = terrainHeight(x + eps, z) - terrainHeight(x - eps, z);
  let hz = terrainHeight(x, z + eps) - terrainHeight(x, z - eps);
  return normalize(vec3<f32>(-hx, 2.0 * eps, -hz));
}

fn hashU32(nIn: u32) -> f32 {
  var n = nIn;
  n = (n << 13u) ^ n;
  n = n * (n * n * 15731u + 789221u) + 1376312589u;
  return f32(n & 0x00ffffffu) / f32(0x01000000);
}
`;

  class FluidTankGPU {
    constructor(gpu, sound) {
      this.gpu = gpu;
      this.device = gpu.device;
      this.sound = sound;

      this.params = {
        waveAmp: 0.62,         // [0.05 .. 1.0] -> smooth long wave to steep overturning plunging breaker!
        waveFreq: 0.78,        // Hz [0.40 .. 1.40]
        densities: [0.32, 0.70, 1.00, 2.65]
      };

      // Jewel-saturated high-contrast group colors so all 4 density groups pop unmistakably above & below water!
      this.groupColors = [
        [0.98, 0.16, 0.13], // Group 0: Vivid Crimson-Coral (Low density ~0.32)
        [1.00, 0.64, 0.03], // Group 1: Rich Golden-Amber (Semi-submerged ~0.70)
        [0.03, 0.78, 0.39], // Group 2: Deep Emerald-Jade (Neutral buoyancy ~1.00)
        [0.44, 0.18, 0.96]  // Group 3: Royal Sapphire-Violet (High density ~2.65)
      ];

      this.ballRadius = 0.064;
      this.restWaterHeight = 0.44;
      this.paddleRestX = -1.30;
      this.paddleX = this.paddleRestX;
      this.paddleVel = 0.0;
      this.waveRunning = false;
      this.waveEnvelope = 0.0;
      this.wavePhase = 0.0;
      this.flipRatio = 0.992;
      this.calmDamping = 0.0;

      this.simTime = 0.0;
      this.stepCounter = 0;
      this.numParticles = 0;
      this.numSpheres = 0;
      this.cpuSpheresShadow = [];

      this._initBuffers();
      this._createComputePipelines();
      this.resetTank(true);
    }

    _initBuffers() {
      const dev = this.device;

      // 800,000 capacity holds full 8-particle/cell 3D tank lattice (~750k particles) with zero truncation!
      this.maxParticles = 800000;
      this.posBuf = dev.createBuffer({
        size: this.maxParticles * 16,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
      });
      this.velBuf = dev.createBuffer({
        size: this.maxParticles * 16,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
      });

      this.atomicAccumBuf = dev.createBuffer({
        size: 7 * MAC_SLICE * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      });

      this.gridVelBuf = dev.createBuffer({
        size: 2 * MAC_SLICE * 16,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      });

      this.gridPressBuf = dev.createBuffer({
        size: MAC_SLICE * 16,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      });

      this.tankSpheresBuf = dev.createBuffer({
        size: MAX_TANK_SPHERES * 96,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC
      });
      this.sphereReadbackBuf = dev.createBuffer({
        size: MAX_TANK_SPHERES * 96,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
      });
      this._mappingSpheres = false;
      this.latestSphereReadback = new Float32Array(MAX_TANK_SPHERES * 24);

      this.whitewaterBuf = dev.createBuffer({
        size: MAX_WHITEWATER * 32,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
      });
      this.wwCounterBuf = dev.createBuffer({
        size: 16,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC
      });

      this.simUniformData = new ArrayBuffer(64);
      this.simUniformF32 = new Float32Array(this.simUniformData);
      this.simUniformU32 = new Uint32Array(this.simUniformData);
      this.simUniformBuf = dev.createBuffer({
        size: 64,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      });
      this.sorRedBuf = dev.createBuffer({
        size: 64,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      });
      this.sorBlackBuf = dev.createBuffer({
        size: 64,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      });
      const redArr = new Uint32Array(16); redArr[6] = 0;
      const blkArr = new Uint32Array(16); blkArr[6] = 1;
      dev.queue.writeBuffer(this.sorRedBuf, 0, redArr);
      dev.queue.writeBuffer(this.sorBlackBuf, 0, blkArr);

      // Render 3D density splat atomic buffer + intermediate 3D smooth float buffer + 3D rgba16float texture!
      this.renderDensAtomicBuf = dev.createBuffer({
        size: R_TOTAL * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      });
      this.renderSmoothBuf = dev.createBuffer({
        size: R_TOTAL * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      });
      this.waterTex3D = dev.createTexture({
        size: [R_NX, R_NY, R_NZ],
        dimension: '3d',
        format: 'rgba16float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
      });
      this.waterTex3DView = this.waterTex3D.createView({ dimension: '3d' });

      this.causticAtomicBuf = dev.createBuffer({
        size: C_NX * C_NZ * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      });
      this.causticTex = dev.createTexture({
        size: [C_NX, C_NZ, 1],
        format: 'rgba16float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
      });
      this.causticTexView = this.causticTex.createView();
    }

    _createComputePipelines() {
      const dev = this.device;

      const simShader = dev.createShaderModule({
        code: FLUID_COMMON_WGSL + /* wgsl */ `
@group(0) @binding(0) var<uniform> sim: SimParams;
@group(0) @binding(1) var<storage, read_write> pPos: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> pVel: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> accum: array<atomic<i32>>;
@group(0) @binding(4) var<storage, read_write> gridVel: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> gridPress: array<vec4<f32>>;
@group(0) @binding(6) var<storage, read_write> spheres: array<TankSphere>;
@group(0) @binding(7) var<storage, read_write> wwParticles: array<WhitewaterParticle>;
@group(0) @binding(8) var<storage, read_write> wwCounters: array<atomic<u32>>;

// Kernel 1: Clear MAC atomic accumulators & classify solid cells + submerged sphere volume displacement
@compute @workgroup_size(256)
fn csClearAndSolids(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= MAC_SLICE) { return; }

  for (var s: u32 = 0u; s < 7u; s++) {
    atomicStore(&accum[s * MAC_SLICE + idx], 0);
  }

  let i = idx % SX;
  let jk = idx / SX;
  let j = jk % SY;
  let k = jk / SY;

  if (i >= NX || j >= NY || k >= NZ) {
    var gp = gridPress[idx];
    gp.x = 0.0;
    gp.z = 2.0;
    gp.w = 0.0;
    gridPress[idx] = gp;
    return;
  }

  let cx = TANK_MIN_X + (f32(i) + 0.5) * CELL_H;
  let cy = TANK_MIN_Y + (f32(j) + 0.5) * CELL_H;
  let cz = TANK_MIN_Z + (f32(k) + 0.5) * CELL_H;
  let bedY = terrainHeight(cx, cz);

  var cType = 0.0;
  if (cx < sim.paddleX || cy < bedY - 0.25 * CELL_H) {
    cType = 2.0; // SOLID
  }

  // Two-way sphere displacement & wake momentum coupling onto grid!
  var sphFrac = 0.0;
  var sphVelAcc = vec3<f32>(0.0);
  var sphWAcc = 0.0;
  let nSph = sim.numSpheres;
  for (var s: u32 = 0u; s < nSph; s++) {
    let sp = spheres[s].posRad;
    let d = distance(vec3<f32>(cx, cy, cz), sp.xyz);
    if (d < sp.w + 0.90 * CELL_H) {
      let f = 1.0 - sCurve(sp.w - 0.55 * CELL_H, sp.w + 0.80 * CELL_H, d);
      sphFrac = min(1.0, sphFrac + f);
      let mw = f * clamp(spheres[s].velDens.w, 0.28, 2.2) * 1.35;
      sphVelAcc += spheres[s].velDens.xyz * mw;
      sphWAcc += mw;
    }
  }

  if (sphWAcc > 0.01) {
    let iw = i32(sphWAcc * FIXED_SCALE);
    atomicAdd(&accum[0u * MAC_SLICE + idx], i32(sphVelAcc.x * FIXED_SCALE));
    atomicAdd(&accum[1u * MAC_SLICE + idx], iw);
    atomicAdd(&accum[2u * MAC_SLICE + idx], i32(sphVelAcc.y * FIXED_SCALE));
    atomicAdd(&accum[3u * MAC_SLICE + idx], iw);
    atomicAdd(&accum[4u * MAC_SLICE + idx], i32(sphVelAcc.z * FIXED_SCALE));
    atomicAdd(&accum[5u * MAC_SLICE + idx], iw);
  }

  var prevP = gridPress[idx].x;
  if (cType > 1.5) { prevP = 0.0; }
  gridPress[idx] = vec4<f32>(prevP, 0.0, cType, sphFrac);
}

fn atomicAddStaggered(sliceSum: u32, sliceW: u32, fx: f32, fy: f32, fz: f32, maxI: u32, maxJ: u32, maxK: u32, val: f32) {
  let gx = clamp(fx, 0.0, f32(maxI) - 1.001);
  let gy = clamp(fy, 0.0, f32(maxJ) - 1.001);
  let gz = clamp(fz, 0.0, f32(maxK) - 1.001);

  let i0 = u32(gx); let j0 = u32(gy); let k0 = u32(gz);
  let tx = gx - f32(i0); let ty = gy - f32(j0); let tz = gz - f32(k0);
  let wx0 = 1.0 - tx; let wy0 = 1.0 - ty; let wz0 = 1.0 - tz;

  for (var dk: u32 = 0u; dk < 2u; dk++) {
    let kz = select(wz0, tz, dk == 1u);
    for (var dj: u32 = 0u; dj < 2u; dj++) {
      let wy = select(wy0, ty, dj == 1u);
      for (var di: u32 = 0u; di < 2u; di++) {
        let wx = select(wx0, tx, di == 1u);
        let w = wx * wy * kz;
        if (w > 0.0005) {
          let mIdx = macIdx(i0 + di, j0 + dj, k0 + dk);
          let iw = i32(w * FIXED_SCALE);
          let iv = i32(val * w * FIXED_SCALE);
          atomicAdd(&accum[sliceSum * MAC_SLICE + mIdx], iv);
          atomicAdd(&accum[sliceW * MAC_SLICE + mIdx], iw);
        }
      }
    }
  }
}

// Kernel 2: Particle-to-Grid (P2G) onto Staggered MAC faces + cell center density
@compute @workgroup_size(256)
fn csP2G(@builtin(global_invocation_id) gid: vec3<u32>) {
  let pid = gid.x;
  if (pid >= sim.numParticles) { return; }

  let pos = pPos[pid].xyz;
  let vel = pVel[pid].xyz;

  let lx = (pos.x - TANK_MIN_X) * INV_H;
  let ly = (pos.y - TANK_MIN_Y) * INV_H;
  let lz = (pos.z - TANK_MIN_Z) * INV_H;

  atomicAddStaggered(0u, 1u, lx, ly - 0.5, lz - 0.5, NX + 1u, NY, NZ, vel.x);
  atomicAddStaggered(2u, 3u, lx - 0.5, ly, lz - 0.5, NX, NY + 1u, NZ, vel.y);
  atomicAddStaggered(4u, 5u, lx - 0.5, ly - 0.5, lz, NX, NY, NZ + 1u, vel.z);

  let cx = clamp(lx - 0.5, 0.0, f32(NX) - 1.001);
  let cy = clamp(ly - 0.5, 0.0, f32(NY) - 1.001);
  let cz = clamp(lz - 0.5, 0.0, f32(NZ) - 1.001);
  let i0 = u32(cx); let j0 = u32(cy); let k0 = u32(cz);
  let tx = cx - f32(i0); let ty = cy - f32(j0); let tz = cz - f32(k0);

  for (var dk: u32 = 0u; dk < 2u; dk++) {
    let wz = select(1.0 - tz, tz, dk == 1u);
    for (var dj: u32 = 0u; dj < 2u; dj++) {
      let wy = select(1.0 - ty, ty, dj == 1u);
      for (var di: u32 = 0u; di < 2u; di++) {
        let wx = select(1.0 - tx, tx, di == 1u);
        let w = wx * wy * wz;
        let cIdx = macIdx(i0 + di, j0 + dj, k0 + dk);
        atomicAdd(&accum[6u * MAC_SLICE + cIdx], i32(w * FIXED_SCALE));
      }
    }
  }
}

// Kernel 2b: Falling Spray Droplet Splashdown -> Secondary Surface Ripples!
@compute @workgroup_size(256)
fn csSprayRippleP2G(@builtin(global_invocation_id) gid: vec3<u32>) {
  let wid = gid.x;
  if (wid >= 65536u) { return; }
  let wp = wwParticles[wid];
  if (wp.posLife.w <= 0.0 || wp.velKind.w > 0.5) { return; } // Only airborne spray (kind == 0)
  let vel = wp.velKind.xyz;
  if (vel.y > -0.45) { return; }

  let pos = wp.posLife.xyz;
  let ci = u32(clamp((pos.x - TANK_MIN_X) * INV_H, 1.0, f32(NX) - 2.0));
  let cj = u32(clamp((pos.y - TANK_MIN_Y) * INV_H, 1.0, f32(NY) - 2.0));
  let ck = u32(clamp((pos.z - TANK_MIN_Z) * INV_H, 1.0, f32(NZ) - 2.0));

  // Check if droplet is right at the water surface (cell below has water, cell above is air)
  let dBelow = atomicLoad(&accum[6u * MAC_SLICE + macIdx(ci, cj - 1u, ck)]);
  let dHere  = atomicLoad(&accum[6u * MAC_SLICE + macIdx(ci, cj, ck)]);
  if (dBelow > 512 && dHere < 4096) {
    let impW = i32(0.32 * FIXED_SCALE);
    let impVy = i32(clamp(vel.y * 0.42, -1.6, -0.15) * FIXED_SCALE);
    atomicAdd(&accum[2u * MAC_SLICE + macIdx(ci, cj, ck)], impVy);
    atomicAdd(&accum[3u * MAC_SLICE + macIdx(ci, cj, ck)], impW);
  }
}

// Kernel 3a: Finalize MAC velocities, apply gravity & solid/flap-piston wavemaker boundary conditions
@compute @workgroup_size(256)
fn csFinalizeGrid(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= MAC_SLICE) { return; }

  let i = idx % SX;
  let jk = idx / SX;
  let j = jk % SY;
  let k = jk / SY;

  let uW = atomicLoad(&accum[1u * MAC_SLICE + idx]);
  let vW = atomicLoad(&accum[3u * MAC_SLICE + idx]);
  let wW = atomicLoad(&accum[5u * MAC_SLICE + idx]);
  let dI = atomicLoad(&accum[6u * MAC_SLICE + idx]);

  var u = select(0.0, f32(atomicLoad(&accum[0u * MAC_SLICE + idx])) / f32(uW), uW > 2);
  var v = select(0.0, f32(atomicLoad(&accum[2u * MAC_SLICE + idx])) / f32(vW), vW > 2);
  var w = select(0.0, f32(atomicLoad(&accum[4u * MAC_SLICE + idx])) / f32(wW), wW > 2);
  let dens = f32(dI) * INV_FIXED_SCALE;

  let uOld = u;
  let vOld = v;
  let wOld = w;

  if (vW > 2) {
    v += sim.gravity * sim.dt;
  }
  if (sim.waveRunning < -0.001) {
    let settleDamp = exp(sim.waveRunning * sim.dt);
    u *= settleDamp;
    v *= settleDamp;
    w *= settleDamp;
  }

  var gp = gridPress[idx];
  if (i < NX && j < NY && k < NZ && gp.z < 1.5) {
    if (dens > 0.30) {
      gp.z = 1.0; // FLUID
    } else {
      gp.z = 0.0; // AIR
      gp.x = 0.0;
    }
    gridPress[idx] = gp;
  }

  // Hybrid Piston-Flap Wavemaker Profile: slightly stronger push in upper water column builds tall curling wave crests!
  let faceX = TANK_MIN_X + f32(i) * CELL_H;
  let cellY = TANK_MIN_Y + (f32(j) + 0.5) * CELL_H;
  let flapBoost = 0.78 + 0.46 * clamp(cellY / 0.48, 0.0, 1.30);
  let effPaddleU = sim.paddleVel * flapBoost;

  if (faceX <= sim.paddleX + 0.65 * CELL_H) {
    u = effPaddleU;
  }
  if (i == 0u || i >= NX) {
    u = select(0.0, effPaddleU, i == 0u && sim.paddleX <= TANK_MIN_X + CELL_H);
    if (i >= NX) { u = 0.0; }
  }
  if (j == 0u || j >= NY) { v = 0.0; }
  if (k == 0u || k >= NZ) { w = 0.0; }

  if (i > 0u && i < NX && j < NY && k < NZ) {
    let leftSolid = gridPress[macIdx(i - 1u, j, k)].z > 1.5;
    let rightSolid = gp.z > 1.5;
    if (leftSolid || rightSolid) {
      u = select(0.0, effPaddleU, faceX <= sim.paddleX + 1.25 * CELL_H);
    }
  }
  if (i < NX && j > 0u && j < NY && k < NZ) {
    if (gridPress[macIdx(i, j - 1u, k)].z > 1.5 || gp.z > 1.5) {
      v = 0.0;
    }
  }
  if (i < NX && j < NY && k > 0u && k < NZ) {
    if (gridPress[macIdx(i, j, k - 1u)].z > 1.5 || gp.z > 1.5) {
      w = 0.0;
    }
  }

  gridVel[idx] = vec4<f32>(u, v, w, dens);
  gridVel[MAC_SLICE + idx] = vec4<f32>(uOld, vOld, wOld, gp.z);
}

// Kernel 3b: Compute Divergence RHS + Exact Volume Conservation & Submerged Sphere Water-Level Rise!
@compute @workgroup_size(256)
fn csComputeDivergence(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= MAC_SLICE) { return; }

  let i = idx % SX;
  let jk = idx / SX;
  let j = jk % SY;
  let k = jk / SY;
  if (i >= NX || j >= NY || k >= NZ) { return; }

  var gp = gridPress[idx];
  if (gp.z != 1.0) {
    gp.x = 0.0;
    gp.y = 0.0;
    gridPress[idx] = gp;
    return;
  }

  let u0 = gridVel[idx].x;
  let u1 = gridVel[macIdx(i + 1u, j, k)].x;
  let v0 = gridVel[idx].y;
  let v1 = gridVel[macIdx(i, j + 1u, k)].y;
  let w0 = gridVel[idx].z;
  let w1 = gridVel[macIdx(i, j, k + 1u)].z;

  var div = (u1 - u0) + (v1 - v0) + (w1 - w0);

  let fluidDens = gridVel[idx].w;
  let totalOcc = fluidDens + gp.w * REST_DENSITY * 1.15;
  let restTarget = REST_DENSITY * 1.03;
  if (totalOcc > restTarget) {
    let compression = min(6.5, totalOcc - restTarget);
    div -= sim.driftGain * compression;
  }

  gp.y = div;
  gridPress[idx] = gp;
}

// Kernel 4: High-Iteration Red-Black Gauss-Seidel SOR Pressure Solver (84 sweeps -> full-flume wave propagation!)
@compute @workgroup_size(256)
fn csPressureSOR(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= MAC_SLICE) { return; }

  let i = idx % SX;
  let jk = idx / SX;
  let j = jk % SY;
  let k = jk / SY;
  if (i >= NX || j >= NY || k >= NZ) { return; }
  if (((i + j + k) & 1u) != sim.sorColor) { return; }

  var gp = gridPress[idx];
  if (gp.z != 1.0) { return; }

  var s = 0.0;
  var pSum = 0.0;

  if (i > 0u) {
    let nb = gridPress[macIdx(i - 1u, j, k)];
    if (nb.z < 1.5) { s += 1.0; pSum += nb.x; }
  }
  if (i + 1u < NX) {
    let nb = gridPress[macIdx(i + 1u, j, k)];
    if (nb.z < 1.5) { s += 1.0; pSum += nb.x; }
  }
  if (j > 0u) {
    let nb = gridPress[macIdx(i, j - 1u, k)];
    if (nb.z < 1.5) { s += 1.0; pSum += nb.x; }
  }
  if (j + 1u < NY) {
    let nb = gridPress[macIdx(i, j + 1u, k)];
    if (nb.z < 1.5) { s += 1.0; pSum += nb.x; }
  } else {
    s += 1.0;
  }
  if (k > 0u) {
    let nb = gridPress[macIdx(i, j, k - 1u)];
    if (nb.z < 1.5) { s += 1.0; pSum += nb.x; }
  }
  if (k + 1u < NZ) {
    let nb = gridPress[macIdx(i, j, k + 1u)];
    if (nb.z < 1.5) { s += 1.0; pSum += nb.x; }
  }

  if (s > 0.0) {
    let pTarget = (pSum - gp.y) / s;
    gp.x = mix(gp.x, pTarget, 1.85);
    gridPress[idx] = gp;
  }
}

// Kernel 5: Subtract Pressure Gradient
@compute @workgroup_size(256)
fn csProjectVelocity(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= MAC_SLICE) { return; }

  let i = idx % SX;
  let jk = idx / SX;
  let j = jk % SY;
  let k = jk / SY;

  var gv = gridVel[idx];
  let gp = gridPress[idx];

  if (i > 0u && i < NX && j < NY && k < NZ) {
    let gpL = gridPress[macIdx(i - 1u, j, k)];
    if (gpL.z < 1.5 && gp.z < 1.5 && (gpL.z == 1.0 || gp.z == 1.0)) {
      gv.x -= (gp.x - gpL.x);
    }
  }
  if (i < NX && j > 0u && j < NY && k < NZ) {
    let gpB = gridPress[macIdx(i, j - 1u, k)];
    if (gpB.z < 1.5 && gp.z < 1.5 && (gpB.z == 1.0 || gp.z == 1.0)) {
      gv.y -= (gp.x - gpB.x);
    }
  }
  if (i < NX && j < NY && k > 0u && k < NZ) {
    let gpF = gridPress[macIdx(i, j, k - 1u)];
    if (gpF.z < 1.5 && gp.z < 1.5 && (gpF.z == 1.0 || gp.z == 1.0)) {
      gv.z -= (gp.x - gpF.x);
    }
  }

  if (i >= NX - 2u && j > 20u && j < 50u && k == 18u && gp.z == 1.0 && gv.y > 1.15) {
    atomicAdd(&wwCounters[2], u32(min(60.0, gv.y * 12.0)));
  }

  gridVel[idx] = gv;
}

fn sampleMACComponent(comp: u32, sliceOff: u32, fx: f32, fy: f32, fz: f32, maxI: u32, maxJ: u32, maxK: u32) -> f32 {
  let gx = clamp(fx, 0.0, f32(maxI) - 1.001);
  let gy = clamp(fy, 0.0, f32(maxJ) - 1.001);
  let gz = clamp(fz, 0.0, f32(maxK) - 1.001);
  let i0 = u32(gx); let j0 = u32(gy); let k0 = u32(gz);
  let tx = gx - f32(i0); let ty = gy - f32(j0); let tz = gz - f32(k0);

  var acc = 0.0;
  for (var dk: u32 = 0u; dk < 2u; dk++) {
    let wz = select(1.0 - tz, tz, dk == 1u);
    for (var dj: u32 = 0u; dj < 2u; dj++) {
      let wy = select(1.0 - ty, ty, dj == 1u);
      for (var di: u32 = 0u; di < 2u; di++) {
        let wx = select(1.0 - tx, tx, di == 1u);
        let gv = gridVel[sliceOff + macIdx(i0 + di, j0 + dj, k0 + dk)];
        let val = select(select(gv.z, gv.y, comp == 1u), select(gv.w, gv.x, comp == 0u), comp == 0u || comp == 3u);
        acc += val * (wx * wy * wz);
      }
    }
  }
  return acc;
}

fn sampleFluidVelNew(p: vec3<f32>) -> vec3<f32> {
  let lx = (p.x - TANK_MIN_X) * INV_H;
  let ly = (p.y - TANK_MIN_Y) * INV_H;
  let lz = (p.z - TANK_MIN_Z) * INV_H;
  return vec3<f32>(
    sampleMACComponent(0u, 0u, lx, ly - 0.5, lz - 0.5, NX + 1u, NY, NZ),
    sampleMACComponent(1u, 0u, lx - 0.5, ly, lz - 0.5, NX, NY + 1u, NZ),
    sampleMACComponent(2u, 0u, lx - 0.5, ly - 0.5, lz, NX, NY, NZ + 1u)
  );
}

fn sampleFluidVelOld(p: vec3<f32>) -> vec3<f32> {
  let lx = (p.x - TANK_MIN_X) * INV_H;
  let ly = (p.y - TANK_MIN_Y) * INV_H;
  let lz = (p.z - TANK_MIN_Z) * INV_H;
  return vec3<f32>(
    sampleMACComponent(0u, MAC_SLICE, lx, ly - 0.5, lz - 0.5, NX + 1u, NY, NZ),
    sampleMACComponent(1u, MAC_SLICE, lx - 0.5, ly, lz - 0.5, NX, NY + 1u, NZ),
    sampleMACComponent(2u, MAC_SLICE, lx - 0.5, ly - 0.5, lz, NX, NY, NZ + 1u)
  );
}

fn sampleCellDensity(p: vec3<f32>) -> f32 {
  let lx = (p.x - TANK_MIN_X) * INV_H - 0.5;
  let ly = (p.y - TANK_MIN_Y) * INV_H - 0.5;
  let lz = (p.z - TANK_MIN_Z) * INV_H - 0.5;
  return sampleMACComponent(3u, 0u, lx, ly, lz, NX, NY, NZ);
}

fn spawnWhitewater(pos: vec3<f32>, vel: vec3<f32>, kind: f32, life: f32) {
  let slot = atomicAdd(&wwCounters[0], 1u) % 65536u;
  wwParticles[slot].posLife = vec4<f32>(pos, life);
  wwParticles[slot].velKind = vec4<f32>(vel, kind);
}

// Kernel 6: Two-Way Rigid Sphere Hydrodynamics, Smooth 7-Slice Buoyancy, Lift, Rolling, Wake Bubbles & Collisions
@compute @workgroup_size(64)
fn csUpdateSpheres(@builtin(local_invocation_id) lid: vec3<u32>) {
  let sid = lid.x;
  let nSph = sim.numSpheres;
  let dt = sim.dt;

  if (sid < nSph) {
    var sp = spheres[sid];
    let r = sp.posRad.w;
    let grp = u32(clamp(sp.angGroup.w, 0.0, 3.0));
    let densRatio = max(0.12, sim.groupDensities[grp]);
    sp.velDens.w = densRatio;
    sp.prevSplash.x = sp.posRad.x;
    sp.prevSplash.y = sp.posRad.y;
    sp.prevSplash.z = sp.posRad.z;

    let prevSub = sp.colSub.w;

    // 7-Slice Horizontal-Ring Spherical Quadrature at EXACT elevations y_m = sp.y + q_m * r!
    // Eliminates vertical shell offset staircase so immersion depth differentiates with millimeter precision!
    var subWeightSum = 0.0;
    var sliceAreaSum = 0.0;
    var wFlow = 0.0;
    var uNewAvg = vec3<f32>(0.0);
    var uOldAvg = vec3<f32>(0.0);

    for (var m: i32 = -3; m <= 3; m++) {
      let qy = f32(m) * 0.28; // -0.84 .. +0.84
      let sliceArea = max(0.05, 1.0 - qy * qy);
      let ringR = sqrt(max(0.04, 1.0 - qy * qy)) * r * 1.16;
      let ySlice = sp.posRad.y + qy * r;

      let p0 = vec3<f32>(sp.posRad.x + ringR, ySlice, sp.posRad.z);
      let p1 = vec3<f32>(sp.posRad.x - ringR, ySlice, sp.posRad.z);
      let p2 = vec3<f32>(sp.posRad.x, ySlice, sp.posRad.z + ringR);
      let p3 = vec3<f32>(sp.posRad.x, ySlice, sp.posRad.z - ringR);

      let dAvg = 0.25 * (sampleCellDensity(p0) + sampleCellDensity(p1) + sampleCellDensity(p2) + sampleCellDensity(p3));
      let f = clamp(dAvg / (REST_DENSITY * 0.62), 0.0, 1.0);
      subWeightSum += f * sliceArea;
      sliceAreaSum += sliceArea;

      if (f > 0.04) {
        let fw = f * sliceArea;
        let uN = 0.25 * (sampleFluidVelNew(p0) + sampleFluidVelNew(p1) + sampleFluidVelNew(p2) + sampleFluidVelNew(p3));
        let uO = 0.25 * (sampleFluidVelOld(p0) + sampleFluidVelOld(p1) + sampleFluidVelOld(p2) + sampleFluidVelOld(p3));
        uNewAvg += uN * fw;
        uOldAvg += uO * fw;
        wFlow += fw;
      }
    }

    let eta = clamp(subWeightSum / max(0.01, sliceAreaSum), 0.0, 1.0);
    sp.colSub.w = eta;

    // Detect water entry (initial plunge & wave-tossed splashdowns) for procedural splash sound
    sp.prevSplash.w = max(0.0, sp.prevSplash.w - dt * 2.8);
    if (prevSub < 0.14 && eta >= 0.14 && sp.velDens.y < -0.40) {
      sp.prevSplash.w = abs(sp.velDens.y);
    }

    // Entrain rising wake bubble trail behind fast plunging spheres!
    if (eta > 0.22 && sp.velDens.y < -0.55) {
      let rngB = hashU32(sid * 7919u + sim.stepCounter * 6151u);
      let plungeSeverity = clamp((-sp.velDens.y * 0.45) * pow(densRatio, 0.35), 0.15, 1.0);
      if (rngB < plungeSeverity * 0.75) {
        let ang = hashU32(sid * 101u + sim.stepCounter * 313u) * 6.28318;
        let radJit = (0.18 + 0.52 * hashU32(sid + sim.stepCounter * 97u)) * r;
        let bPos = sp.posRad.xyz + vec3<f32>(cos(ang) * radJit, r * 0.78, sin(ang) * radJit);
        let bVel = sp.velDens.xyz * 0.25 + vec3<f32>(cos(ang) * 0.18, 0.55, sin(ang) * 0.18);
        spawnWhitewater(bPos, bVel, 2.0, 1.4 + rngB * 1.6);
      }
    }

    var vel = sp.velDens.xyz;
    var omega = sp.angGroup.xyz;
    let effMassRatio = densRatio + 0.50 * eta;

    // Physical pycnocline gradient (0.955 near surface -> 1.000 at mid-depth y=0.23m -> 1.055 near bed)
    // keeps rho ~ 1.00 neutral spheres suspended gracefully in the mid-water column!
    let effWaterDens = 1.0 + 0.055 * clamp((0.235 - sp.posRad.y) / 0.18, -0.88, 1.0);

    // 1. Gravity + Exact Archimedean Buoyancy
    var acc = vec3<f32>(0.0, sim.gravity * (densRatio - eta * effWaterDens) / effMassRatio, 0.0);

    if (wFlow > 0.05 && eta > 0.01) {
      let uFluid = uNewAvg / wFlow;
      let uFluidOld = uOldAvg / wFlow;
      let aFluid = clamp((uFluid - uFluidOld) / max(0.0002, dt), vec3<f32>(-42.0), vec3<f32>(42.0));

      // 2. Dynamic Wave Pressure (Froude-Krylov + Added Mass acceleration: launches light floaters at breaking crests!)
      acc += (1.52 * eta / effMassRatio) * aFluid;

      // 3. Linear + Quadratic Hydrodynamic Drag
      let uRel = uFluid - vel;
      let relSpd = length(uRel);
      let dragCoeff = (0.40 / r) * (0.52 * relSpd + 0.58) * (eta / effMassRatio);
      vel += uRel * min(0.88, dragCoeff * dt);

      // 4. Bed Bernoulli / Turbulent Vortex Lift during strong waves (heavy bottom spheres roll & briefly hop off bed in big waves)!
      let bedH = terrainHeight(sp.posRad.x, sp.posRad.z);
      let gapToBed = (sp.posRad.y - r) - bedH;
      if (gapToBed < r * 1.15) {
        let horizFlow2 = uFluid.x * uFluid.x + uFluid.z * uFluid.z;
        let horizSpd = sqrt(horizFlow2);
        let bigWaveBurst = sCurve(0.48, 0.95, horizSpd);
        let upwardSurge = max(0.0, uFluid.y) * 5.5 + max(0.0, aFluid.y) * 0.65;
        let liftAcc = (((1.45 + 1.35 * bigWaveBurst) / r) * horizFlow2 + upwardSurge) * (eta / effMassRatio) * (1.0 - clamp(gapToBed / (r * 1.15), 0.0, 1.0));
        acc.y += min(28.0, liftAcc);
      }

      // 5. Fluid vorticity spin coupling
      let uTop = sampleFluidVelNew(sp.posRad.xyz + vec3<f32>(0.0, r * 1.1, 0.0));
      let uBot = sampleFluidVelNew(sp.posRad.xyz - vec3<f32>(0.0, r * 1.1, 0.0));
      let targetWz = -(uTop.x - uBot.x) / (2.2 * r);
      omega.z = mix(omega.z, targetWz, min(1.0, 2.8 * eta * dt));
      omega *= exp(-1.2 * eta * dt);
    }

    vel += acc * dt;
    var pos = sp.posRad.xyz + vel * dt;

    let hRot = 0.5 * omega * dt;
    var q = sp.quat;
    let nq = vec4<f32>(
      q.x + (hRot.y * q.z - hRot.z * q.y + hRot.x * q.w),
      q.y + (hRot.z * q.x - hRot.x * q.z + hRot.y * q.w),
      q.z + (hRot.x * q.y - hRot.y * q.x + hRot.z * q.w),
      q.w - (hRot.x * q.x + hRot.y * q.y + hRot.z * q.z)
    );
    sp.quat = normalize(nq);

    // Collide with sculpted underwater bathymetry & floor (rolling torque!)
    let bedY = terrainHeight(pos.x, pos.z);
    let bedN = terrainNormal(pos.x, pos.z);
    if (pos.y - bedY < r / max(0.5, bedN.y)) {
      pos.y = bedY + r / max(0.5, bedN.y);
      let vn = dot(vel, bedN);
      if (vn < 0.0) {
        vel -= (1.0 + 0.34) * vn * bedN;
      }
      let vt = vel - dot(vel, bedN) * bedN;
      omega.z = mix(omega.z, -vt.x / r, min(1.0, 16.0 * dt));
      omega.x = mix(omega.x,  vt.z / r, min(1.0, 16.0 * dt));
      vel.x *= exp(-0.48 * dt);
      vel.z *= exp(-0.48 * dt);
    }

    let minX = sim.paddleX + 0.018 + r;
    if (pos.x < minX) {
      pos.x = minX;
      vel.x = max(vel.x, sim.paddleVel + abs(vel.x - sim.paddleVel) * 0.45);
    }
    if (pos.x > TANK_MAX_X - r) {
      pos.x = TANK_MAX_X - r;
      if (vel.x > 0.0) {
        if (vel.x > 0.35) { atomicMax(&wwCounters[3], u32(min(8.0, vel.x) * 100.0)); }
        vel.x = -vel.x * 0.54;
      }
    }
    if (pos.z < TANK_MIN_Z + r) {
      pos.z = TANK_MIN_Z + r;
      if (vel.z < 0.0) {
        if (-vel.z > 0.35) { atomicMax(&wwCounters[3], u32(min(8.0, -vel.z) * 100.0)); }
        vel.z = -vel.z * 0.54;
      }
    }
    if (pos.z > TANK_MAX_Z - r) {
      pos.z = TANK_MAX_Z - r;
      if (vel.z > 0.0) {
        if (vel.z > 0.35) { atomicMax(&wwCounters[3], u32(min(8.0, vel.z) * 100.0)); }
        vel.z = -vel.z * 0.54;
      }
    }
    if (pos.y > TANK_MAX_Y + 0.55) {
      pos.y = TANK_MAX_Y + 0.55;
      if (vel.y > 0.0) { vel.y = -vel.y * 0.3; }
    }

    sp.posRad = vec4<f32>(pos, r);
    sp.velDens = vec4<f32>(vel, densRatio);
    sp.angGroup = vec4<f32>(omega, sp.angGroup.w);
    spheres[sid] = sp;
  }

  workgroupBarrier();

  // All-Pairs Sphere <-> Sphere Rigid Collisions
  if (sid == 0u) {
    for (var iter: u32 = 0u; iter < 2u; iter++) {
      for (var a: u32 = 0u; a < nSph; a++) {
        for (var b: u32 = a + 1u; b < nSph; b++) {
          var sa = spheres[a];
          var sb = spheres[b];
          let delta = sb.posRad.xyz - sa.posRad.xyz;
          let dist = length(delta);
          let minDist = sa.posRad.w + sb.posRad.w;
          if (dist < minDist && dist > 0.0001) {
            let n = delta / dist;
            let pen = minDist - dist;
            let wa = 1.0 / max(0.12, sa.velDens.w);
            let wb = 1.0 / max(0.12, sb.velDens.w);
            let wSum = wa + wb;

            sa.posRad = vec4<f32>(sa.posRad.xyz - n * (pen * wa / wSum), sa.posRad.w);
            sb.posRad = vec4<f32>(sb.posRad.xyz + n * (pen * wb / wSum), sb.posRad.w);

            if (iter == 0u) {
              let rv = sb.velDens.xyz - sa.velDens.xyz;
              let vn = dot(rv, n);
              if (vn < 0.0) {
                if (-vn > 0.32) {
                  atomicMax(&wwCounters[3], u32(min(8.0, -vn) * 100.0));
                }
                let restit = 0.70;
                let jImp = -(1.0 + restit) * vn / wSum;
                sa.velDens = vec4<f32>(sa.velDens.xyz - n * (jImp * wa), sa.velDens.w);
                sb.velDens = vec4<f32>(sb.velDens.xyz + n * (jImp * wb), sb.velDens.w);

                let vt = rv - vn * n;
                let tLen = length(vt);
                if (tLen > 0.01) {
                  let tHat = vt / tLen;
                  let jt = min(0.24 * jImp, tLen / (wSum * 3.5));
                  sa.angGroup = vec4<f32>(sa.angGroup.xyz + cross(n, tHat) * (jt * 2.5 * wa / sa.posRad.w), sa.angGroup.w);
                  sb.angGroup = vec4<f32>(sb.angGroup.xyz + cross(n, tHat) * (jt * 2.5 * wb / sb.posRad.w), sb.angGroup.w);
                }
              }
            }
            spheres[a] = sa;
            spheres[b] = sb;
          }
        }
      }
    }
  }
}

// Kernel 7: G2P + RK2 Advection + Sphere Cavity/Crown Jet + Overturning Breaking Wave Whitewater Generation
@compute @workgroup_size(256)
fn csG2PAndAdvect(@builtin(global_invocation_id) gid: vec3<u32>) {
  let pid = gid.x;
  if (pid >= sim.numParticles) { return; }

  var pos = pPos[pid].xyz;
  var cooldown = max(0.0, pPos[pid].w - sim.dt);
  let oldPvel = pVel[pid].xyz;

  let vNew = sampleFluidVelNew(pos);
  let vOld = sampleFluidVelOld(pos);
  let cDens = sampleCellDensity(pos);

  let vPIC = vNew;
  let vFLIP = oldPvel + (vNew - vOld);

  // Airborne splash droplets keep ballistic trajectory; bulk fluid uses low-dissipation 0.992 FLIP!
  let airBlend = sCurve(0.45, 1.55, cDens);
  var vel = mix(oldPvel + vec3<f32>(0.0, sim.gravity * sim.dt, 0.0), mix(vPIC, vFLIP, sim.flipRatio), airBlend);

  let midPos = pos + vel * (0.5 * sim.dt);
  let midV = mix(vel, sampleFluidVelNew(midPos), airBlend * 0.78);
  pos += midV * sim.dt;

  // Two-Way Sphere -> Fluid Particle Contact: carves impact cavity & throws dramatic splash crowns + central rebound jets!
  let nSph = sim.numSpheres;
  let rng = hashU32(pid * 1973u + sim.stepCounter * 9277u);

  for (var s: u32 = 0u; s < nSph; s++) {
    let sp = spheres[s];
    let sCenter = sp.posRad.xyz;
    let sRad = sp.posRad.w;
    let sVel = sp.velDens.xyz;
    let sDens = sp.velDens.w;

    let diff = pos - sCenter;
    let dist = length(diff);
    if (dist < sRad * 1.045) {
      let dir = select(vec3<f32>(0.0, 1.0, 0.0), diff / dist, dist > 0.0001);
      pos = sCenter + dir * (sRad * 1.05);

      let massCoupling = clamp(sDens / (sDens + 0.48), 0.28, 0.95);
      let relN = dot(vel - sVel, dir);
      if (relN < 0.0) {
        vel -= dir * relN * (1.0 + 0.40 * massCoupling);
      }

      // Splash crown flare & spray emission proportional to ball weight & entry speed!
      if (sVel.y < -0.45 && dir.y > -0.30) {
        let plunge = min(6.0, -sVel.y) * massCoupling;
        let radialDir = normalize(vec3<f32>(dir.x, 0.0, dir.z) + vec3<f32>(0.001, 0.0, 0.001));
        vel += (radialDir * 0.62 + vec3<f32>(0.0, 0.98, 0.0)) * plunge * 0.76;

        if (cooldown <= 0.0 && rng < 0.24 * massCoupling) {
          let jitter = vec3<f32>(hashU32(pid + 11u) - 0.5, hashU32(pid + 23u) - 0.2, hashU32(pid + 37u) - 0.5) * 0.04;
          spawnWhitewater(pos + jitter, vel * 1.15, 0.0, 0.95 + rng * 0.95);
          cooldown = 0.14;
        }
      }
    }
  }

  // Overturning Wave Crest Breaking & Far-Wall Slam Whitewater Generation (purely from 3D particle kinematics!)
  let spd = length(vel);
  let accelMag = length(vNew - vOld) / max(0.0005, sim.dt);
  if (cooldown <= 0.0 && cDens > 0.35 && cDens < 5.8 && pos.y > 0.46) {
    // Plunging / curling crest over shoaling reef OR high-speed far-wall slap
    let isPlungingCrest = (spd > 1.08 && vel.x > 0.58 && (pos.y > 0.54 || accelMag > 3.6));
    let isWallSlap = (pos.x > 1.22 && spd > 0.95 && accelMag > 3.2);
    if ((isPlungingCrest || isWallSlap) && rng < 0.095) {
      let jit = vec3<f32>(hashU32(pid + 5u) - 0.5, hashU32(pid + 17u) - 0.5, hashU32(pid + 29u) - 0.5) * 0.036;
      // Spawn spray mist, drifting surface whitewater foam, and entrained underwater bubbles!
      var kind = 1.0;
      if (vel.y > 0.42 || rng < 0.34) { kind = 0.0; }
      else if (rng > 0.80) { kind = 2.0; }
      let life = select(2.1 + rng * 2.4, 0.95 + rng * 0.85, kind < 0.5);
      spawnWhitewater(pos + jit, vel + jit * 6.5, kind, life);
      cooldown = 0.16;
    }
  }

  // Domain, Bathymetry & Moving Flap-Piston Boundaries
  let minWallX = sim.paddleX + 0.008;
  if (pos.x < minWallX) {
    pos.x = minWallX + rng * 0.005;
    let flapB = 0.78 + 0.46 * clamp(pos.y / 0.48, 0.0, 1.30);
    vel.x = max(vel.x, sim.paddleVel * flapB);
  }
  if (pos.x > TANK_MAX_X - 0.006) {
    pos.x = TANK_MAX_X - 0.006 - rng * 0.003;
    if (vel.x > 0.0) { vel.x = -vel.x * 0.24; }
  }
  if (pos.z < TANK_MIN_Z + 0.006) {
    pos.z = TANK_MIN_Z + 0.006;
    if (vel.z < 0.0) { vel.z = 0.0; }
  }
  if (pos.z > TANK_MAX_Z - 0.006) {
    pos.z = TANK_MAX_Z - 0.006;
    if (vel.z > 0.0) { vel.z = 0.0; }
  }

  let bedY = terrainHeight(pos.x, pos.z) + 0.005;
  if (pos.y < bedY) {
    let bn = terrainNormal(pos.x, pos.z);
    pos.y = bedY;
    let vn = dot(vel, bn);
    if (vn < 0.0) {
      vel -= vn * bn;
    }
  }
  if (pos.y > TANK_MAX_Y - 0.01) {
    pos.y = TANK_MAX_Y - 0.01;
    if (vel.y > 0.0) { vel.y = -vel.y * 0.25; }
  }

  let maxSpd = 9.8;
  let curSpd = length(vel);
  if (curSpd > maxSpd) {
    vel *= (maxSpd / curSpd);
  }

  pPos[pid] = vec4<f32>(pos, cooldown);
  pVel[pid] = vec4<f32>(vel, cDens);
}

// Kernel 8: Unified Spray / Drifting Whitewater Foam / Helical Rising Bubbles
@compute @workgroup_size(256)
fn csUpdateWhitewater(@builtin(global_invocation_id) gid: vec3<u32>) {
  let wid = gid.x;
  if (wid >= 65536u) { return; }

  var wp = wwParticles[wid];
  var life = wp.posLife.w;
  if (life <= 0.0) { return; }

  var pos = wp.posLife.xyz;
  var vel = wp.velKind.xyz;
  var kind = wp.velKind.w;
  let dt = sim.dt;

  let dens = sampleCellDensity(pos);
  let uGrid = sampleFluidVelNew(pos);

  if (dens < 0.95) {
    // 0: Airborne Spray
    kind = 0.0;
    vel += vec3<f32>(0.0, sim.gravity * dt, 0.0);
    vel *= exp(-0.80 * dt);
    pos += vel * dt;
    life -= dt * 1.10;
  } else if (dens < 5.60 && kind < 1.5) {
    // 1: Drifting Surface Whitewater Foam
    if (kind < 0.5 && vel.y < -0.5) {
      life = min(life, 0.90);
    }
    kind = 1.0;
    vel = uGrid;
    pos += vel * dt;
    let dUp = sampleCellDensity(pos + vec3<f32>(0.0, 0.016, 0.0));
    if (dUp > 2.4) { pos.y += 0.26 * dt; }
    let calmDecay = select(1.45, 0.58, sim.waveRunning > 0.5);
    life -= dt * calmDecay;
    if ((wid & 7u) == 0u) {
      atomicAdd(&wwCounters[1], 1u);
    }
  } else {
    // 2: Underwater Entrained Bubbles
    if (dens < 1.35) {
      // Bubble reached water surface -> pop/turn into brief surface foam!
      kind = 1.0;
      life = min(life, 0.45);
    } else {
      kind = 2.0;
      let phase = sim.simTime * 11.5 + f32(wid) * 0.37;
      let wobble = vec3<f32>(cos(phase), 0.0, sin(phase)) * 0.16;
      vel = mix(vel, uGrid + vec3<f32>(0.0, 0.65, 0.0) + wobble, min(1.0, 9.0 * dt));
      pos += vel * dt;
      life -= dt * 0.68;
    }
  }

  let minX = sim.paddleX + 0.012;
  pos.x = clamp(pos.x, minX, TANK_MAX_X - 0.008);
  pos.z = clamp(pos.z, TANK_MIN_Z + 0.008, TANK_MAX_Z - 0.008);
  let bedY = terrainHeight(pos.x, pos.z) + 0.008;
  if (pos.y < bedY) { pos.y = bedY; life -= dt * 2.0; }
  if (pos.y > TANK_MAX_Y - 0.01) { life = 0.0; }

  wp.posLife = vec4<f32>(pos, max(0.0, life));
  wp.velKind = vec4<f32>(vel, kind);
  wwParticles[wid] = wp;
}
`
      });

      const makeSimPipe = (entry) =>
        dev.createComputePipeline({
          layout: 'auto',
          compute: { module: simShader, entryPoint: entry }
        });

      this.pipeClear = makeSimPipe('csClearAndSolids');
      this.pipeP2G = makeSimPipe('csP2G');
      this.pipeSprayRipple = makeSimPipe('csSprayRippleP2G');
      this.pipeFinalize = makeSimPipe('csFinalizeGrid');
      this.pipeDiv = makeSimPipe('csComputeDivergence');
      this.pipeSOR = makeSimPipe('csPressureSOR');
      this.pipeProject = makeSimPipe('csProjectVelocity');
      this.pipeSpheres = makeSimPipe('csUpdateSpheres');
      this.pipeG2P = makeSimPipe('csG2PAndAdvect');
      this.pipeWW = makeSimPipe('csUpdateWhitewater');

      const makeBG = (pipe, entries) =>
        dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries });

      this.bgClear = makeBG(this.pipeClear, [
        { binding: 0, resource: { buffer: this.simUniformBuf } },
        { binding: 3, resource: { buffer: this.atomicAccumBuf } },
        { binding: 5, resource: { buffer: this.gridPressBuf } },
        { binding: 6, resource: { buffer: this.tankSpheresBuf } }
      ]);

      this.bgP2G = makeBG(this.pipeP2G, [
        { binding: 0, resource: { buffer: this.simUniformBuf } },
        { binding: 1, resource: { buffer: this.posBuf } },
        { binding: 2, resource: { buffer: this.velBuf } },
        { binding: 3, resource: { buffer: this.atomicAccumBuf } }
      ]);

      this.bgSprayRipple = makeBG(this.pipeSprayRipple, [
        { binding: 3, resource: { buffer: this.atomicAccumBuf } },
        { binding: 7, resource: { buffer: this.whitewaterBuf } }
      ]);

      this.bgFinalize = makeBG(this.pipeFinalize, [
        { binding: 0, resource: { buffer: this.simUniformBuf } },
        { binding: 3, resource: { buffer: this.atomicAccumBuf } },
        { binding: 4, resource: { buffer: this.gridVelBuf } },
        { binding: 5, resource: { buffer: this.gridPressBuf } }
      ]);

      this.bgDiv = makeBG(this.pipeDiv, [
        { binding: 0, resource: { buffer: this.simUniformBuf } },
        { binding: 4, resource: { buffer: this.gridVelBuf } },
        { binding: 5, resource: { buffer: this.gridPressBuf } }
      ]);

      this.bgSORRed = makeBG(this.pipeSOR, [
        { binding: 0, resource: { buffer: this.sorRedBuf } },
        { binding: 5, resource: { buffer: this.gridPressBuf } }
      ]);

      this.bgSORBlack = makeBG(this.pipeSOR, [
        { binding: 0, resource: { buffer: this.sorBlackBuf } },
        { binding: 5, resource: { buffer: this.gridPressBuf } }
      ]);

      this.wwReadbackBuf = dev.createBuffer({
        size: 16,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
      });
      this.foamAudioLevel = 0.0;
      this.wallSlamAudioImpulse = 0.0;

      this.bgProject = makeBG(this.pipeProject, [
        { binding: 4, resource: { buffer: this.gridVelBuf } },
        { binding: 5, resource: { buffer: this.gridPressBuf } },
        { binding: 8, resource: { buffer: this.wwCounterBuf } }
      ]);

      this.bgSpheres = makeBG(this.pipeSpheres, [
        { binding: 0, resource: { buffer: this.simUniformBuf } },
        { binding: 4, resource: { buffer: this.gridVelBuf } },
        { binding: 6, resource: { buffer: this.tankSpheresBuf } },
        { binding: 7, resource: { buffer: this.whitewaterBuf } },
        { binding: 8, resource: { buffer: this.wwCounterBuf } }
      ]);

      this.bgG2P = makeBG(this.pipeG2P, [
        { binding: 0, resource: { buffer: this.simUniformBuf } },
        { binding: 1, resource: { buffer: this.posBuf } },
        { binding: 2, resource: { buffer: this.velBuf } },
        { binding: 4, resource: { buffer: this.gridVelBuf } },
        { binding: 6, resource: { buffer: this.tankSpheresBuf } },
        { binding: 7, resource: { buffer: this.whitewaterBuf } },
        { binding: 8, resource: { buffer: this.wwCounterBuf } }
      ]);

      this.bgWW = makeBG(this.pipeWW, [
        { binding: 0, resource: { buffer: this.simUniformBuf } },
        { binding: 4, resource: { buffer: this.gridVelBuf } },
        { binding: 7, resource: { buffer: this.whitewaterBuf } },
        { binding: 8, resource: { buffer: this.wwCounterBuf } }
      ]);

      // Shader Module 2: Dual-Pass 3x3x3 Gaussian Smooth 3D Isosurface Reconstruction + High-Contrast Refracted Caustics
      const fieldShader = dev.createShaderModule({
        code: FLUID_COMMON_WGSL + /* wgsl */ `
@group(0) @binding(0) var<uniform> sim: SimParams;
@group(0) @binding(1) var<storage, read> pPos: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> densAtom: array<atomic<u32>>;
@group(0) @binding(3) var outWater3D: texture_storage_3d<rgba16float, write>;
@group(0) @binding(4) var<storage, read_write> causticAtom: array<atomic<u32>>;
@group(0) @binding(5) var outCaustic2D: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var<storage, read> spheres: array<TankSphere>;
@group(0) @binding(7) var<storage, read_write> smoothBuf: array<f32>;

fn rIdx(ix: u32, iy: u32, iz: u32) -> u32 {
  return (iz * R_NY + iy) * R_NX + ix;
}

@compute @workgroup_size(256)
fn csClearRenderGrids(@builtin(global_invocation_id) gid: vec3<u32>) {
  let id = gid.x;
  if (id < 979776u) {
    atomicStore(&densAtom[id], 0u);
  }
  if (id < 32768u) {
    atomicStore(&causticAtom[id], 0u);
  }
}

@compute @workgroup_size(256)
fn csSplatRenderDensity(@builtin(global_invocation_id) gid: vec3<u32>) {
  let pid = gid.x;
  if (pid >= sim.numParticles) { return; }

  let p = pPos[pid].xyz;
  let gx = (p.x - TANK_MIN_X) / (2.88 / f32(R_NX)) - 0.5;
  let gy = (p.y - TANK_MIN_Y) / (1.12 / f32(R_NY)) - 0.5;
  let gz = (p.z - TANK_MIN_Z) / (0.72 / f32(R_NZ)) - 0.5;

  let cx = i32(round(gx));
  let cy = i32(round(gy));
  let cz = i32(round(gz));

  for (var dz: i32 = -1; dz <= 1; dz++) {
    let iz = cz + dz;
    if (iz < 0 || iz >= i32(R_NZ)) { continue; }
    let rz = f32(iz) - gz;
    for (var dy: i32 = -1; dy <= 1; dy++) {
      let iy = cy + dy;
      if (iy < 0 || iy >= i32(R_NY)) { continue; }
      let ry = f32(iy) - gy;
      for (var dx: i32 = -1; dx <= 1; dx++) {
        let ix = cx + dx;
        if (ix < 0 || ix >= i32(R_NX)) { continue; }
        let rx = f32(ix) - gx;
        let r2 = rx * rx + ry * ry + rz * rz;
        if (r2 < 2.60) {
          let w = (1.0 - r2 / 2.60);
          let w2 = w * w;
          atomicAdd(&densAtom[rIdx(u32(ix), u32(iy), u32(iz))], u32(w2 * 256.0));
        }
      }
    }
  }
}

@compute @workgroup_size(64)
fn csWetSpheres(@builtin(global_invocation_id) gid: vec3<u32>) {
  let sid = gid.x;
  if (sid >= sim.numSpheres) { return; }

  let sp = spheres[sid];
  let eta = sp.colSub.w;
  if (eta < 0.10) { return; }

  let c = sp.posRad.xyz;
  let r = sp.posRad.w * 1.06;
  let wetTopY = c.y + sp.posRad.w * clamp(2.04 * eta - 1.02, -0.95, 1.06);

  let vx = 2.88 / f32(R_NX);
  let vy = 1.12 / f32(R_NY);
  let vz = 0.72 / f32(R_NZ);

  let minIx = max(0, i32(floor((c.x - r - TANK_MIN_X) / vx)));
  let maxIx = min(i32(R_NX) - 1, i32(ceil((c.x + r - TANK_MIN_X) / vx)));
  let minIy = max(0, i32(floor((c.y - r - TANK_MIN_Y) / vy)));
  let maxIy = min(i32(R_NY) - 1, i32(ceil((min(c.y + r, wetTopY) - TANK_MIN_Y) / vy)));
  let minIz = max(0, i32(floor((c.z - r - TANK_MIN_Z) / vz)));
  let maxIz = min(i32(R_NZ) - 1, i32(ceil((c.z + r - TANK_MIN_Z) / vz)));

  for (var iz: i32 = minIz; iz <= maxIz; iz++) {
    let wz = TANK_MIN_Z + (f32(iz) + 0.5) * vz;
    let dz = wz - c.z;
    for (var iy: i32 = minIy; iy <= maxIy; iy++) {
      let wy = TANK_MIN_Y + (f32(iy) + 0.5) * vy;
      if (wy > wetTopY) { continue; }
      let dy = wy - c.y;
      for (var ix: i32 = minIx; ix <= maxIx; ix++) {
        let wx = TANK_MIN_X + (f32(ix) + 0.5) * vx;
        let dx = wx - c.x;
        let d = sqrt(dx * dx + dy * dy + dz * dz);
        if (d <= r) {
          let fillVal = u32(clamp(1.0 - (d / r) * 0.25, 0.75, 1.0) * 1850.0);
          atomicMax(&densAtom[rIdx(u32(ix), u32(iy), u32(iz))], fillVal);
        }
      }
    }
  }
}

fn readRawAtom(ix: i32, iy: i32, iz: i32) -> f32 {
  let x = u32(clamp(ix, 0, i32(R_NX) - 1));
  let y = u32(clamp(iy, 0, i32(R_NY) - 1));
  let z = u32(clamp(iz, 0, i32(R_NZ) - 1));
  return f32(atomicLoad(&densAtom[rIdx(x, y, z)])) / 1024.0;
}

// Pass 1: 3x3x3 Isotropic Binomial Gaussian Filter (eliminates all individual particle bumps -> glass-smooth liquid!)
@compute @workgroup_size(8, 4, 4)
fn csSmoothPass1(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= R_NX || gid.y >= R_NY || gid.z >= R_NZ) { return; }
  let ix = i32(gid.x);
  let iy = i32(gid.y);
  let iz = i32(gid.z);

  var acc = 0.0;
  var wSum = 0.0;
  for (var dz: i32 = -1; dz <= 1; dz++) {
    let wz = select(1.0, 2.0, dz == 0);
    for (var dy: i32 = -1; dy <= 1; dy++) {
      let wy = select(1.0, 2.0, dy == 0);
      for (var dx: i32 = -1; dx <= 1; dx++) {
        let wx = select(1.0, 2.0, dx == 0);
        let w = wx * wy * wz;
        acc += readRawAtom(ix + dx, iy + dy, iz + dz) * w;
        wSum += w;
      }
    }
  }
  smoothBuf[rIdx(gid.x, gid.y, gid.z)] = acc / wSum;
}

fn readPass1(ix: i32, iy: i32, iz: i32) -> f32 {
  let x = u32(clamp(ix, 0, i32(R_NX) - 1));
  let y = u32(clamp(iy, 0, i32(R_NY) - 1));
  let z = u32(clamp(iz, 0, i32(R_NZ) - 1));
  return smoothBuf[rIdx(x, y, z)];
}

// Pass 2: Full 3x3x3 Binomial Gaussian + 27-Tap 3D Sobel-Gaussian Normal Baked into waterTex3D (5x5x5 Cubic B-Spline Liquid!)
@compute @workgroup_size(8, 4, 4)
fn csBakeWaterTex3D(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= R_NX || gid.y >= R_NY || gid.z >= R_NZ) { return; }
  let ix = i32(gid.x);
  let iy = i32(gid.y);
  let iz = i32(gid.z);

  var acc = 0.0;
  var gx = 0.0;
  var gy = 0.0;
  var gz = 0.0;
  for (var dz: i32 = -1; dz <= 1; dz++) {
    let wz = select(1.0, 2.0, dz == 0);
    for (var dy: i32 = -1; dy <= 1; dy++) {
      let wy = select(1.0, 2.0, dy == 0);
      for (var dx: i32 = -1; dx <= 1; dx++) {
        let wx = select(1.0, 2.0, dx == 0);
        let val = readPass1(ix + dx, iy + dy, iz + dz);
        acc += val * (wx * wy * wz);
        gx -= f32(dx) * val * (wy * wz);
        gy -= f32(dy) * val * (wx * wz);
        gz -= f32(dz) * val * (wx * wy);
      }
    }
  }

  let smoothD = acc / 64.0;
  let gLen = length(vec3<f32>(gx, gy, gz));
  let nrm = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(gx, gy, gz) / gLen, gLen > 0.0005);

  textureStore(outWater3D, vec3<i32>(ix, iy, iz), vec4<f32>(smoothD, nrm));
}

// Real-Time Refracted Photon Caustics from Smoothed 3D Particle Surface!
@compute @workgroup_size(16, 8, 1)
fn csTraceCaustics(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= C_NX || gid.y >= C_NZ) { return; }

  let u = (f32(gid.x) + 0.5) / f32(C_NX);
  let v = (f32(gid.y) + 0.5) / f32(C_NZ);
  let wx = mix(TANK_MIN_X, TANK_MAX_X, u);
  let wz = mix(TANK_MIN_Z, TANK_MAX_Z, v);
  if (wx < sim.paddleX + 0.01) { return; }

  let rx = i32(clamp(u * f32(R_NX), 1.0, f32(R_NX) - 2.0));
  let rz = i32(clamp(v * f32(R_NZ), 1.0, f32(R_NZ) - 2.0));

  var surfY = -1.0;
  var surfN = vec3<f32>(0.0, 1.0, 0.0);
  let iso = 0.85;

  for (var iy: i32 = i32(R_NY) - 2; iy >= 2; iy--) {
    let dCur = readPass1(rx, iy, rz);
    if (dCur >= iso) {
      let dAbove = readPass1(rx, iy + 1, rz);
      let frac = clamp((iso - dCur) / max(0.001, dAbove - dCur), 0.0, 1.0);
      surfY = TANK_MIN_Y + (f32(iy) + frac + 0.5) * (1.12 / f32(R_NY));

      let nx = -(readPass1(rx + 1, iy, rz) - readPass1(rx - 1, iy, rz));
      let ny = -(dAbove - readPass1(rx, iy - 1, rz));
      let nz = -(readPass1(rx, iy, rz + 1) - readPass1(rx, iy, rz - 1));
      surfN = normalize(vec3<f32>(nx * 1.45, max(0.22, ny), nz * 1.45));
      break;
    }
  }

  if (surfY <= 0.0) { return; }

  let lightIn = normalize(vec3<f32>(-0.20, -0.95, -0.16));
  let refrDir = refract(lightIn, surfN, 0.75);
  let bedY = terrainHeight(wx, wz);
  let depth = max(0.0, surfY - bedY);
  let hitXZ = vec2<f32>(wx, wz) + refrDir.xz / max(0.24, -refrDir.y) * depth;

  let cu = (hitXZ.x - TANK_MIN_X) / 2.88 * f32(C_NX) - 0.5;
  let cv = (hitXZ.y - TANK_MIN_Z) / 0.72 * f32(C_NZ) - 0.5;
  let cix = i32(floor(cu));
  let ciz = i32(floor(cv));
  let fx = cu - f32(cix);
  let fz = cv - f32(ciz);

  for (var dz: i32 = 0; dz <= 1; dz++) {
    let tz = ciz + dz;
    if (tz < 0 || tz >= i32(C_NZ)) { continue; }
    let wzW = select(1.0 - fz, fz, dz == 1);
    for (var dx: i32 = 0; dx <= 1; dx++) {
      let tx = cix + dx;
      if (tx < 0 || tx >= i32(C_NX)) { continue; }
      let wxW = select(1.0 - fx, fx, dx == 1);
      atomicAdd(&causticAtom[u32(tz) * C_NX + u32(tx)], u32(wxW * wzW * 256.0));
    }
  }
}

@compute @workgroup_size(16, 8, 1)
fn csFinalizeCaustics(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= C_NX || gid.y >= C_NZ) { return; }
  let ix = i32(gid.x);
  let iz = i32(gid.y);

  let c0 = f32(atomicLoad(&causticAtom[u32(iz) * C_NX + u32(ix)])) / 256.0;
  let cxm = f32(atomicLoad(&causticAtom[u32(iz) * C_NX + u32(max(0, ix - 1))])) / 256.0;
  let cxp = f32(atomicLoad(&causticAtom[u32(iz) * C_NX + u32(min(i32(C_NX) - 1, ix + 1))])) / 256.0;
  let czm = f32(atomicLoad(&causticAtom[u32(max(0, iz - 1)) * C_NX + u32(ix)])) / 256.0;
  let czp = f32(atomicLoad(&causticAtom[u32(min(i32(C_NZ) - 1, iz + 1)) * C_NX + u32(ix)])) / 256.0;

  let avg = c0 * 0.48 + (cxm + cxp + czm + czp) * 0.13;
  textureStore(outCaustic2D, vec2<i32>(ix, iz), vec4<f32>(avg, 0.0, 0.0, 1.0));
}
`
      });

      const makeFieldPipe = (entry) =>
        dev.createComputePipeline({ layout: 'auto', compute: { module: fieldShader, entryPoint: entry } });

      this.pipeClearField = makeFieldPipe('csClearRenderGrids');
      this.pipeSplatDens = makeFieldPipe('csSplatRenderDensity');
      this.pipeWetSpheres = makeFieldPipe('csWetSpheres');
      this.pipeSmoothPass1 = makeFieldPipe('csSmoothPass1');
      this.pipeBake3D = makeFieldPipe('csBakeWaterTex3D');
      this.pipeTraceCaustics = makeFieldPipe('csTraceCaustics');
      this.pipeFinalCaustics = makeFieldPipe('csFinalizeCaustics');

      this.bgClearField = dev.createBindGroup({
        layout: this.pipeClearField.getBindGroupLayout(0),
        entries: [
          { binding: 2, resource: { buffer: this.renderDensAtomicBuf } },
          { binding: 4, resource: { buffer: this.causticAtomicBuf } }
        ]
      });

      this.bgSplatDens = dev.createBindGroup({
        layout: this.pipeSplatDens.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.simUniformBuf } },
          { binding: 1, resource: { buffer: this.posBuf } },
          { binding: 2, resource: { buffer: this.renderDensAtomicBuf } }
        ]
      });

      this.bgWetSpheres = dev.createBindGroup({
        layout: this.pipeWetSpheres.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.simUniformBuf } },
          { binding: 2, resource: { buffer: this.renderDensAtomicBuf } },
          { binding: 6, resource: { buffer: this.tankSpheresBuf } }
        ]
      });

      this.bgSmoothPass1 = dev.createBindGroup({
        layout: this.pipeSmoothPass1.getBindGroupLayout(0),
        entries: [
          { binding: 2, resource: { buffer: this.renderDensAtomicBuf } },
          { binding: 7, resource: { buffer: this.renderSmoothBuf } }
        ]
      });

      this.bgBake3D = dev.createBindGroup({
        layout: this.pipeBake3D.getBindGroupLayout(0),
        entries: [
          { binding: 3, resource: this.waterTex3DView },
          { binding: 7, resource: { buffer: this.renderSmoothBuf } }
        ]
      });

      this.bgTraceCaustics = dev.createBindGroup({
        layout: this.pipeTraceCaustics.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.simUniformBuf } },
          { binding: 4, resource: { buffer: this.causticAtomicBuf } },
          { binding: 7, resource: { buffer: this.renderSmoothBuf } }
        ]
      });

      this.bgFinalCaustics = dev.createBindGroup({
        layout: this.pipeFinalCaustics.getBindGroupLayout(0),
        entries: [
          { binding: 4, resource: { buffer: this.causticAtomicBuf } },
          { binding: 5, resource: this.causticTexView }
        ]
      });
    }

    resetTank(withInitialBallsAbove = true, seed = 20261113) {
      const rng = M.createRNG(seed);
      this.simTime = 0.0;
      this.stepCounter = 0;
      this.paddleX = this.paddleRestX;
      this.paddleVel = 0.0;
      this.waveRunning = false;
      this.waveEnvelope = 0.0;
      this.wavePhase = 0.0;
      this.flipRatio = 0.992;
      this.calmDamping = 0.0;

      // Seed complete 2x2x2 (8 particles/cell) isotropic stratified lattice across 100% of the 3D tank!
      const pData = new Float32Array(this.maxParticles * 4);
      const vData = new Float32Array(this.maxParticles * 4);
      let ptr = 0;

      const subOff = [
        [0.25, 0.25, 0.25], [0.75, 0.25, 0.25],
        [0.25, 0.75, 0.25], [0.75, 0.75, 0.25],
        [0.25, 0.25, 0.75], [0.75, 0.25, 0.75],
        [0.25, 0.75, 0.75], [0.75, 0.75, 0.75]
      ];

      const maxWaterCellY = Math.floor(this.restWaterHeight / CELL_H); // 22 cells -> 0.44m
      for (let k = 0; k < NZ; k++) {
        for (let j = 0; j < maxWaterCellY; j++) {
          // Very light jitter on top surface layer so initial calm water is mirror-smooth!
          const jitAmp = j >= maxWaterCellY - 2 ? 0.035 : 0.12;
          for (let i = 0; i < NX; i++) {
            const x0 = TANK_MIN_X + i * CELL_H;
            const y0 = TANK_MIN_Y + j * CELL_H;
            const z0 = TANK_MIN_Z + k * CELL_H;
            if (x0 < this.paddleRestX + 0.008) continue;

            for (let s = 0; s < 8; s++) {
              if (ptr >= this.maxParticles) break;
              const jx = (rng() - 0.5) * jitAmp;
              const jy = (rng() - 0.5) * jitAmp;
              const jz = (rng() - 0.5) * jitAmp;
              const px = x0 + M.clamp(subOff[s][0] + jx, 0.06, 0.94) * CELL_H;
              const py = y0 + M.clamp(subOff[s][1] + jy, 0.06, 0.94) * CELL_H;
              const pz = z0 + M.clamp(subOff[s][2] + jz, 0.06, 0.94) * CELL_H;

              if (px < this.paddleRestX + 0.008) continue;
              if (py < evalTerrainHeightJS(px, pz) + 0.005) continue;

              const p4 = ptr * 4;
              pData[p4] = px;
              pData[p4 + 1] = py;
              pData[p4 + 2] = pz;
              pData[p4 + 3] = 0.0;
              vData[p4 + 3] = 8.0;
              ptr++;
            }
          }
        }
      }

      this.numParticles = ptr;
      this.device.queue.writeBuffer(this.posBuf, 0, pData, 0, ptr * 4);
      this.device.queue.writeBuffer(this.velBuf, 0, vData, 0, ptr * 4);

      this.device.queue.writeBuffer(this.gridPressBuf, 0, new Float32Array(MAC_SLICE * 4));
      this.device.queue.writeBuffer(this.whitewaterBuf, 0, new Float32Array(MAX_WHITEWATER * 8));
      this.device.queue.writeBuffer(this.wwCounterBuf, 0, new Uint32Array(4));

      this.numSpheres = 0;
      this.cpuSpheresShadow = [];
      this.latestSphereReadback.fill(0);
      this.device.queue.writeBuffer(this.tankSpheresBuf, 0, this.latestSphereReadback);

      if (withInitialBallsAbove) {
        this.releaseBallBatch(28, 0.14, seed + 7);
      }

      const enc = this.device.createCommandEncoder();
      this._writeSimUniforms(1 / 180, 0);
      this.encodeRenderFields(enc);
      this.device.queue.submit([enc.finish()]);
    }

    releaseBallBatch(count = 24, startClearanceAboveWater = 0.24, seed = null) {
      const rng = seed !== null ? M.createRNG(seed) : Math.random;
      const baseIdx = this.numSpheres;
      const avail = Math.max(0, MAX_TANK_SPHERES - baseIdx);
      const nAdd = Math.min(count, avail);
      if (nAdd <= 0) {
        this.numSpheres = Math.max(0, MAX_TANK_SPHERES - count);
        return this.releaseBallBatch(count, startClearanceAboveWater, seed);
      }

      const r = this.ballRadius;
      const spacing = r * 2.28;
      const colsX = 7;
      const colsZ = 4;

      const buf = new Float32Array(nAdd * 24);
      for (let i = 0; i < nAdd; i++) {
        const layer = Math.floor(i / (colsX * colsZ));
        const rem = i % (colsX * colsZ);
        const ix = rem % colsX;
        const iz = Math.floor(rem / colsX);

        const groupIdx = (i + layer) % 4;
        const dens = this.params.densities[groupIdx];
        const col = this.groupColors[groupIdx];

        const bx = -0.88 + ix * spacing * 0.98 + (layer % 2) * 0.04 + (rng() - 0.5) * 0.018;
        const bz = -0.22 + iz * spacing * 0.96 + (ix % 2) * 0.02 + (rng() - 0.5) * 0.016;
        const by = this.restWaterHeight + r + startClearanceAboveWater + layer * (spacing * 1.05) + (ix % 3) * 0.045 + rng() * 0.03;

        const vy0 = -0.75 - rng() * 0.45;
        const vx0 = (rng() - 0.5) * 0.16;
        const vz0 = (rng() - 0.5) * 0.12;

        const a1 = rng() * Math.PI * 2, a2 = rng() * Math.PI * 2;
        const qx = Math.sin(a1) * 0.35, qy = Math.cos(a2) * 0.35, qz = Math.sin(a2) * 0.25, qw = 0.85;
        const qLen = Math.hypot(qx, qy, qz, qw);

        const o = i * 24;
        buf[o + 0] = bx; buf[o + 1] = by; buf[o + 2] = bz; buf[o + 3] = r;
        buf[o + 4] = vx0; buf[o + 5] = vy0; buf[o + 6] = vz0; buf[o + 7] = dens;
        buf[o + 8] = (rng() - 0.5) * 1.5; buf[o + 9] = (rng() - 0.5) * 1.5; buf[o + 10] = (rng() - 0.5) * 1.5; buf[o + 11] = groupIdx;
        buf[o + 12] = qx / qLen; buf[o + 13] = qy / qLen; buf[o + 14] = qz / qLen; buf[o + 15] = qw / qLen;
        buf[o + 16] = col[0]; buf[o + 17] = col[1]; buf[o + 18] = col[2]; buf[o + 19] = 0.0;
        buf[o + 20] = bx; buf[o + 21] = by; buf[o + 22] = bz; buf[o + 23] = 0.0;

        this.latestSphereReadback.set(buf.subarray(o, o + 24), (baseIdx + i) * 24);
      }

      this.device.queue.writeBuffer(this.tankSpheresBuf, baseIdx * 96, buf);
      this.numSpheres = baseIdx + nAdd;
    }

    _writeSimUniforms(sdt, sorColor = 0) {
      const f = this.simUniformF32;
      const u = this.simUniformU32;
      f[0] = sdt;
      f[1] = -9.81;
      f[2] = this.paddleX;
      f[3] = this.paddleVel;

      u[4] = this.numParticles;
      u[5] = this.numSpheres;
      u[6] = sorColor;
      u[7] = this.stepCounter;

      f[8] = this.flipRatio ?? 0.992;
      f[9] = 0.015; // smooth density drift & submerged sphere water-level displacement gain
      f[10] = this.simTime;
      f[11] = this.waveRunning ? 1.0 : -(this.calmDamping || 0.0);

      f[12] = this.params.densities[0];
      f[13] = this.params.densities[1];
      f[14] = this.params.densities[2];
      f[15] = this.params.densities[3];

      this.device.queue.writeBuffer(this.simUniformBuf, 0, this.simUniformData);
    }

    step(dt) {
      if (dt <= 0) return;

      // Fixed target substep ~1/180s keeps wave dispersion & low-dissipation FLIP identical across live, slow-mo & export!
      const substeps = Math.max(1, Math.min(8, Math.round(dt * 180)));
      const sdt = dt / substeps;

      this.device.queue.writeBuffer(this.wwCounterBuf, 4, new Uint32Array([0, 0, 0]));

      for (let s = 0; s < substeps; s++) {
        this.simTime += sdt;
        this.stepCounter++;

        const targetEnv = this.waveRunning ? 1.0 : 0.0;
        const rate = this.waveRunning ? 1.7 : 2.2;
        this.waveEnvelope += (targetEnv - this.waveEnvelope) * Math.min(1.0, rate * sdt);
        if (!this.waveRunning && this.waveEnvelope < 0.002) {
          this.waveEnvelope = 0.0;
        }

        const freq = M.clamp(this.params.waveFreq, 0.30, 1.60);
        const omega = 2.0 * Math.PI * freq;
        if (this.waveEnvelope > 0.0005) {
          this.wavePhase += omega * sdt;
        }
        // Piston stroke half-amplitude: from 0.015m (gentle non-breaking long wave) up to 0.235m (0.47m full stroke -> plunging breaker!)
        const strokeAmp = (0.015 + 0.220 * Math.pow(M.clamp(this.params.waveAmp, 0.02, 1.0), 1.28)) * this.waveEnvelope;
        const prevPX = this.paddleX;
        this.paddleX = this.paddleRestX + strokeAmp * (1.0 - Math.cos(this.wavePhase));
        this.paddleVel = (this.paddleX - prevPX) / sdt;

        this._writeSimUniforms(sdt, 0);
        const enc = this.device.createCommandEncoder();
        const gridGroups = Math.ceil(MAC_SLICE / 256);
        const partGroups = Math.ceil(this.numParticles / 256);

        const pass = enc.beginComputePass();
        pass.setPipeline(this.pipeClear);
        pass.setBindGroup(0, this.bgClear);
        pass.dispatchWorkgroups(gridGroups);

        pass.setPipeline(this.pipeP2G);
        pass.setBindGroup(0, this.bgP2G);
        pass.dispatchWorkgroups(partGroups);

        pass.setPipeline(this.pipeSprayRipple);
        pass.setBindGroup(0, this.bgSprayRipple);
        pass.dispatchWorkgroups(MAX_WHITEWATER / 256);

        pass.setPipeline(this.pipeFinalize);
        pass.setBindGroup(0, this.bgFinalize);
        pass.dispatchWorkgroups(gridGroups);

        pass.setPipeline(this.pipeDiv);
        pass.setBindGroup(0, this.bgDiv);
        pass.dispatchWorkgroups(gridGroups);

        // 84 Red-Black Gauss-Seidel SOR sweeps (42 Red + 42 Black) transmit wave pressure across the entire 2.88m flume!
        pass.setPipeline(this.pipeSOR);
        for (let iter = 0; iter < 42; iter++) {
          pass.setBindGroup(0, this.bgSORRed);
          pass.dispatchWorkgroups(gridGroups);
          pass.setBindGroup(0, this.bgSORBlack);
          pass.dispatchWorkgroups(gridGroups);
        }

        pass.setPipeline(this.pipeProject);
        pass.setBindGroup(0, this.bgProject);
        pass.dispatchWorkgroups(gridGroups);

        if (this.numSpheres > 0) {
          pass.setPipeline(this.pipeSpheres);
          pass.setBindGroup(0, this.bgSpheres);
          pass.dispatchWorkgroups(1);
        }

        pass.setPipeline(this.pipeG2P);
        pass.setBindGroup(0, this.bgG2P);
        pass.dispatchWorkgroups(partGroups);

        pass.setPipeline(this.pipeWW);
        pass.setBindGroup(0, this.bgWW);
        pass.dispatchWorkgroups(MAX_WHITEWATER / 256);

        pass.end();
        this.device.queue.submit([enc.finish()]);
      }

      this._triggerAsyncSphereTelemetry();
    }

    encodeRenderFields(encoder) {
      const pass = encoder.beginComputePass();
      pass.setPipeline(this.pipeClearField);
      pass.setBindGroup(0, this.bgClearField);
      pass.dispatchWorkgroups(Math.ceil(R_TOTAL / 256));

      if (this.numParticles > 0) {
        pass.setPipeline(this.pipeSplatDens);
        pass.setBindGroup(0, this.bgSplatDens);
        pass.dispatchWorkgroups(Math.ceil(this.numParticles / 256));
      }

      if (this.numSpheres > 0) {
        pass.setPipeline(this.pipeWetSpheres);
        pass.setBindGroup(0, this.bgWetSpheres);
        pass.dispatchWorkgroups(1);
      }

      pass.setPipeline(this.pipeSmoothPass1);
      pass.setBindGroup(0, this.bgSmoothPass1);
      pass.dispatchWorkgroups(Math.ceil(R_NX / 8), Math.ceil(R_NY / 4), Math.ceil(R_NZ / 4));

      pass.setPipeline(this.pipeBake3D);
      pass.setBindGroup(0, this.bgBake3D);
      pass.dispatchWorkgroups(Math.ceil(R_NX / 8), Math.ceil(R_NY / 4), Math.ceil(R_NZ / 4));

      pass.setPipeline(this.pipeTraceCaustics);
      pass.setBindGroup(0, this.bgTraceCaustics);
      pass.dispatchWorkgroups(C_NX / 16, C_NZ / 8, 1);

      pass.setPipeline(this.pipeFinalCaustics);
      pass.setBindGroup(0, this.bgFinalCaustics);
      pass.dispatchWorkgroups(C_NX / 16, C_NZ / 8, 1);

      pass.end();
    }

    _triggerAsyncSphereTelemetry() {
      if (this._mappingSpheres || (this.sound && this.sound.mutedForExport)) return;
      this._mappingSpheres = true;
      const enc = this.device.createCommandEncoder();
      enc.copyBufferToBuffer(this.tankSpheresBuf, 0, this.sphereReadbackBuf, 0, MAX_TANK_SPHERES * 96);
      enc.copyBufferToBuffer(this.wwCounterBuf, 0, this.wwReadbackBuf, 0, 16);
      this.device.queue.submit([enc.finish()]);

      Promise.all([
        this.sphereReadbackBuf.mapAsync(GPUMapMode.READ),
        this.wwReadbackBuf.mapAsync(GPUMapMode.READ)
      ]).then(() => {
        const mapped = new Float32Array(this.sphereReadbackBuf.getMappedRange());
        for (let i = 0; i < this.numSpheres; i++) {
          const prevSpd = this.latestSphereReadback[i * 24 + 23];
          const curSpd = mapped[i * 24 + 23];
          if (curSpd > prevSpd + 0.35 && this.sound) {
            const dens = mapped[i * 24 + 7];
            this.sound.playWaterSplash(curSpd, dens);
          }
        }
        this.latestSphereReadback.set(mapped);
        this.sphereReadbackBuf.unmap();

        const wwMap = new Uint32Array(this.wwReadbackBuf.getMappedRange());
        this.foamAudioLevel = Math.min(1.0, (wwMap[1] * 8) / 3200.0);
        this.wallSlamAudioImpulse = Math.min(2.0, wwMap[2] / 30.0);
        const sphereHitSpd = wwMap[3] / 100.0;
        if (sphereHitSpd > 0.34 && this.sound) {
          this.sound.playRigidCollision(sphereHitSpd, 'glass');
        }
        this.wwReadbackBuf.unmap();
        this._mappingSpheres = false;
      }).catch(() => {
        try { this.sphereReadbackBuf.unmap(); } catch (_) {}
        try { this.wwReadbackBuf.unmap(); } catch (_) {}
        this._mappingSpheres = false;
      });
    }
  }

  App.TANK_CONSTS = {
    TANK_MIN_X, TANK_MAX_X, TANK_MIN_Y, TANK_MAX_Y, TANK_MIN_Z, TANK_MAX_Z,
    MAX_WHITEWATER, MAX_TANK_SPHERES, evalTerrainHeightJS
  };
  App.FLUID_COMMON_WGSL = FLUID_COMMON_WGSL;
  App.FluidTankGPU = FluidTankGPU;
})();
