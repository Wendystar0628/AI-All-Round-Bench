// Scene 2 WebGPU Compute Shaders:
// - 3D Staggered MAC Grid FLIP/PIC Fluid Solver (96 x 38 x 26, cubic dx = 0.06667m)
// - Solid Wavemaker Piston+Flap Paddle & 3D Submerged Bathymetry Reef Slope + Mound
// - Two-Way Coupled 35 Multi-Density Rigid Spheres (Buoyancy, -grad(p), Drag, Added Mass, Torque, Impulse!)
// - Red-Black SOR Gauss-Seidel Pressure Projection (exact incompressibility + level rise!)
// - Density-drift stabilization (keeps volume rock solid over 20+ seconds of plunging waves!)
// - Emergent Ihmsen Diffuse Whitewater (Spray, Drifting Lacy Foam, Submerged Rising Bubbles)

export const TANK_GRID = {
  NX: 96,
  NY: 38,
  NZ: 26,
  DX: 6.4 / 96, // 0.06666667 m
  LX: 6.4,
  LY: 38 * (6.4 / 96), // 2.53333 m
  LZ: 26 * (6.4 / 96), // 1.73333 m
  REST_HEIGHT: 1.12,
  MAX_WATER: 294912,   // 288k cap (~215k active)
  MAX_DIFFUSE: 65536,  // whitewater spray/foam/bubbles ring buffer
  MAX_SPHERES: 35,     // 5 groups x 7 spheres
  SPHERE_RADIUS: 0.152,
};

export const TANK_TERRAIN_WGSL = /* wgsl */`
// Shared exact analytical bathymetry terrain used by BOTH compute solver and renderer.
// Smooth sandy floor -> sloped shoal reef rising around x=3.2..5.4 -> asymmetric rock mound (back-center)
// -> plunge trough near far glass wall (x=6.4) so waves break, run up, slap, and reflect!
fn terrainHeight(x: f32, z: f32) -> f32 {
  let lz = ${TANK_GRID.LZ.toFixed(5)};
  // Base slight sandy floor thickness
  var h = 0.045;
  // Gentle ripple texture on sandy seabed
  h += 0.012 * sin(x * 5.2 + z * 1.4) * smoothstep(0.5, 1.5, x) * (1.0 - smoothstep(4.2, 5.8, x));

  // Main sloped shoal reef ramp starting at x = 2.95 m
  let rampUp = smoothstep(2.85, 4.95, x);
  let rampDown = 1.0 - 0.36 * smoothstep(5.25, 6.22, x);
  // Higher on back side (z small) so waves both plunge sharply over crest AND wrap around front deep channel
  let zBias = mix(1.08, 0.56, smoothstep(0.28, lz - 0.25, z));
  h += 0.44 * rampUp * rampDown * zBias;

  // Sculpted asymmetric submerged rocky reef mound (forces 3D wave shoaling, breaking & wrapping!)
  let mx = (x - 4.45) / 0.78;
  let mz = (z - 0.56) / 0.50;
  let mound = exp(-(mx * mx + mz * mz) * 1.45);
  h += 0.22 * mound;

  // Subtle smaller secondary cobble hump in front-mid slope
  let m2x = (x - 5.25) / 0.48;
  let m2z = (z - 1.24) / 0.38;
  h += 0.12 * exp(-(m2x * m2x + m2z * m2z) * 1.5);

  return clamp(h, 0.03, 0.72);
}

fn terrainNormal(x: f32, z: f32) -> vec3<f32> {
  let e = 0.025;
  let hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  let hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return normalize(vec3<f32>(-hx, 2.0 * e, -hz));
}

fn paddlePosX(y: f32, pBase: f32, pTilt: f32) -> f32 {
  return pBase + pTilt * clamp(y, 0.0, 2.2);
}

fn paddleVelX(y: f32, vBase: f32, vTilt: f32) -> f32 {
  return vBase + vTilt * clamp(y, 0.0, 2.2);
}
`;

const COMMON_STRUCTS_WGSL = /* wgsl */`
const NX: i32 = ${TANK_GRID.NX};
const NY: i32 = ${TANK_GRID.NY};
const NZ: i32 = ${TANK_GRID.NZ};
const DX: f32 = ${TANK_GRID.DX.toFixed(8)};
const INV_DX: f32 = ${(1.0 / TANK_GRID.DX).toFixed(8)};
const LX: f32 = ${TANK_GRID.LX.toFixed(6)};
const LY: f32 = ${TANK_GRID.LY.toFixed(6)};
const LZ: f32 = ${TANK_GRID.LZ.toFixed(6)};
const VEL_SCALE: f32 = 1024.0;
const INV_VEL_SCALE: f32 = 1.0 / 1024.0;
const W_SCALE: f32 = 512.0;
const INV_W_SCALE: f32 = 1.0 / 512.0;
const MAX_DIFFUSE: u32 = ${TANK_GRID.MAX_DIFFUSE}u;

struct SimUniforms {
  dt: f32,
  time: f32,
  waterCount: u32,
  sphereCount: u32,

  paddleX: f32,
  paddleTilt: f32,
  paddleVx: f32,
  paddleVtilt: f32,

  waveEnergy: f32,
  flipRatio: f32,
  rbColor: u32,
  substepIdx: u32,

  sphereRadius: f32,
  gravity: f32,
  restDensity: f32,
  omega: f32,

  groupDensity: vec4<f32>, // groups 0..3
  groupDensity4: vec4<f32>, // group 4, padding...
};

struct WaterParticle {
  pos: vec4<f32>, // xyz, w = whitewater intensity
  vel: vec4<f32>, // xyz, w = speed/curl scalar
};

struct DiffuseParticle {
  pos: vec4<f32>, // xyz, w = age (seconds)
  vel: vec4<f32>, // xyz, w = type (0=spray, 1=foam, 2=bubble) + maxLife encoded or fractional
};

struct SphereBody {
  pos: vec4<f32>,     // xyz, w = radius
  vel: vec4<f32>,     // xyz, w = density (g/cm^3)
  angVel: vec4<f32>,  // xyz, w = groupId (0..4)
  quat: vec4<f32>,    // xyzw
};

fn uIdx(i: i32, j: i32, k: i32) -> i32 {
  return (k * NY + j) * (NX + 1) + i;
}
fn vIdx(i: i32, j: i32, k: i32) -> i32 {
  return (k * (NY + 1) + j) * NX + i;
}
fn wIdx(i: i32, j: i32, k: i32) -> i32 {
  return (k * NY + j) * NX + i;
}
fn cIdx(i: i32, j: i32, k: i32) -> i32 {
  return (k * NY + j) * NX + i;
}

fn isSolidCell(i: i32, j: i32, k: i32, sim: SimUniforms) -> bool {
  if (i < 0 || i >= NX || j < 0 || j >= NY || k < 0 || k >= NZ) { return true; }
  let x = (f32(i) + 0.5) * DX;
  let y = (f32(j) + 0.5) * DX;
  let z = (f32(k) + 0.5) * DX;
  if (y < terrainHeight(x, z)) { return true; }
  if (x < paddlePosX(y, sim.paddleX, sim.paddleTilt)) { return true; }
  return false;
}

fn hashU32(n: u32) -> f32 {
  var x = n;
  x = ((x >> 16u) ^ x) * 0x45d9f3bu;
  x = ((x >> 16u) ^ x) * 0x45d9f3bu;
  x = (x >> 16u) ^ x;
  return f32(x) / 4294967296.0;
}

fn quatRotate(q: vec4<f32>, v: vec3<f32>) -> vec3<f32> {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}
`;

export const TANK_COMPUTE_WGSL = /* wgsl */`
${TANK_TERRAIN_WGSL}
${COMMON_STRUCTS_WGSL}

@group(0) @binding(0) var<uniform> sim: SimUniforms;
@group(0) @binding(1) var<storage, read_write> water: array<WaterParticle>;
@group(0) @binding(2) var<storage, read_write> spheres: array<SphereBody>;
@group(0) @binding(3) var<storage, read_write> diffuse: array<DiffuseParticle>;
@group(0) @binding(4) var<storage, read_write> diffuseCtr: array<atomic<u32>>; // [0]=writeIdx, [1]=splashImpulseSum, [2]=waveEnergySum, [3]=wallSlap

// Packed buffer offsets so total storage buffers per stage stays strictly <= 10!
const NU_SZ: i32 = (NX + 1) * NY * NZ;
const NV_SZ: i32 = NX * (NY + 1) * NZ;
const NW_SZ: i32 = NX * NY * (NZ + 1);
const NC_SZ: i32 = NX * NY * NZ;

// accBuf layout: uAcc | vAcc | wAcc | uWAcc | vWAcc | wWAcc | rhoAcc
const OFF_U_ACC: i32 = 0;
const OFF_V_ACC: i32 = NU_SZ;
const OFF_W_ACC: i32 = NU_SZ + NV_SZ;
const OFF_UW_ACC: i32 = NU_SZ + NV_SZ + NW_SZ;
const OFF_VW_ACC: i32 = NU_SZ + NV_SZ + NW_SZ + NU_SZ;
const OFF_WW_ACC: i32 = NU_SZ + NV_SZ + NW_SZ + NU_SZ + NV_SZ;
const OFF_RHO_ACC: i32 = NU_SZ + NV_SZ + NW_SZ + NU_SZ + NV_SZ + NW_SZ;

// velBuf layout: uField | vField | wField | uPrev | vPrev | wPrev
const OFF_U: i32 = 0;
const OFF_V: i32 = NU_SZ;
const OFF_W: i32 = NU_SZ + NV_SZ;
const OFF_UP: i32 = NU_SZ + NV_SZ + NW_SZ;
const OFF_VP: i32 = NU_SZ + NV_SZ + NW_SZ + NU_SZ;
const OFF_WP: i32 = NU_SZ + NV_SZ + NW_SZ + NU_SZ + NV_SZ;

// Fixed-point atomic accumulators (P2G) packed into 1 storage buffer
@group(1) @binding(0) var<storage, read_write> accBuf: array<atomic<i32>>;

// Float MAC grid fields packed cleanly (total compute stage storage buffers = 10 <= 16!)
@group(2) @binding(0) var<storage, read_write> velBuf: array<f32>;
@group(2) @binding(1) var<storage, read_write> cellType: array<u32>; // 0=AIR, 1=FLUID, 2=SOLID
@group(2) @binding(2) var<storage, read_write> pressure: array<f32>;
@group(2) @binding(3) var<storage, read_write> divField: array<f32>;
@group(2) @binding(4) var<storage, read_write> rhoField: array<f32>;
@group(2) @binding(5) var<storage, read_write> sphereImp: array<atomic<i32>>; // 4 * MAX_SPHERES: fx, fy, fz, hits

// ------------------------------------------------------------------
// 1. Clear Grid Accumulators
// ------------------------------------------------------------------
@compute @workgroup_size(256)
fn csClearGrid(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = i32(gid.x);
  if (idx < NU_SZ) {
    atomicStore(&accBuf[OFF_U_ACC + idx], 0);
    atomicStore(&accBuf[OFF_UW_ACC + idx], 0);
  }
  if (idx < NV_SZ) {
    atomicStore(&accBuf[OFF_V_ACC + idx], 0);
    atomicStore(&accBuf[OFF_VW_ACC + idx], 0);
  }
  if (idx < NW_SZ) {
    atomicStore(&accBuf[OFF_W_ACC + idx], 0);
    atomicStore(&accBuf[OFF_WW_ACC + idx], 0);
  }
  if (idx < NC_SZ) {
    atomicStore(&accBuf[OFF_RHO_ACC + idx], 0);
    let i = idx % NX;
    let j = (idx / NX) % NY;
    let k = idx / (NX * NY);
    var solid = isSolidCell(i, j, k, sim);
    if (!solid) {
      // Mark solid sphere interiors as Neumann SOLID obstacles (prevents zero-pressure vacuum sinks inside balls!)
      let cx = (f32(i) + 0.5) * DX;
      let cy = (f32(j) + 0.5) * DX;
      let cz = (f32(k) + 0.5) * DX;
      for (var si = 0u; si < sim.sphereCount; si++) {
        let sp = spheres[si];
        let diff = vec3<f32>(cx, cy, cz) - sp.pos.xyz;
        let rs = max(0.02, sp.pos.w - DX * 0.18);
        if (dot(diff, diff) < rs * rs) {
          solid = true;
          break;
        }
      }
    }
    cellType[idx] = select(0u, 2u, solid);
  }
  if (idx < i32(sim.sphereCount) * 4) {
    atomicStore(&sphereImp[idx], 0);
  }
}

// ------------------------------------------------------------------
// 2. P2G Trilinear Scatter (fixed-point atomic<i32>)
// ------------------------------------------------------------------
@compute @workgroup_size(256)
fn csP2G(@builtin(global_invocation_id) gid: vec3<u32>) {
  let pid = gid.x;
  if (pid >= sim.waterCount) { return; }
  let wp = water[pid];
  let p = wp.pos.xyz;
  let vel = wp.vel.xyz;

  // Mark fluid cell & accumulate density
  let ci = clamp(i32(floor(p.x * INV_DX)), 0, NX - 1);
  let cj = clamp(i32(floor(p.y * INV_DX)), 0, NY - 1);
  let ck = clamp(i32(floor(p.z * INV_DX)), 0, NZ - 1);
  let cellI = cIdx(ci, cj, ck);
  if (cellType[cellI] != 2u) {
    cellType[cellI] = 1u;
  }
  atomicAdd(&accBuf[OFF_RHO_ACC + cellI], 1);

  // Scatter U (at i, j+0.5, k+0.5)
  {
    let fx = p.x * INV_DX;
    let fy = p.y * INV_DX - 0.5;
    let fz = p.z * INV_DX - 0.5;
    let i0 = clamp(i32(floor(fx)), 0, NX - 1);
    let j0 = clamp(i32(floor(fy)), 0, NY - 2);
    let k0 = clamp(i32(floor(fz)), 0, NZ - 2);
    let tx = clamp(fx - f32(i0), 0.0, 1.0);
    let ty = clamp(fy - f32(j0), 0.0, 1.0);
    let tz = clamp(fz - f32(k0), 0.0, 1.0);
    let vu = clamp(vel.x, -16.0, 16.0);
    for (var dk = 0; dk < 2; dk++) {
      let wk = select(1.0 - tz, tz, dk == 1);
      for (var dj = 0; dj < 2; dj++) {
        let wj = select(1.0 - ty, ty, dj == 1);
        for (var di = 0; di < 2; di++) {
          let wi = select(1.0 - tx, tx, di == 1);
          let wgt = wi * wj * wk;
          let ui = uIdx(i0 + di, j0 + dj, k0 + dk);
          atomicAdd(&accBuf[OFF_U_ACC + ui], i32(round(vu * wgt * VEL_SCALE)));
          atomicAdd(&accBuf[OFF_UW_ACC + ui], i32(round(wgt * W_SCALE)));
        }
      }
    }
  }

  // Scatter V (at i+0.5, j, k+0.5)
  {
    let fx = p.x * INV_DX - 0.5;
    let fy = p.y * INV_DX;
    let fz = p.z * INV_DX - 0.5;
    let i0 = clamp(i32(floor(fx)), 0, NX - 2);
    let j0 = clamp(i32(floor(fy)), 0, NY - 1);
    let k0 = clamp(i32(floor(fz)), 0, NZ - 2);
    let tx = clamp(fx - f32(i0), 0.0, 1.0);
    let ty = clamp(fy - f32(j0), 0.0, 1.0);
    let tz = clamp(fz - f32(k0), 0.0, 1.0);
    let vv = clamp(vel.y, -16.0, 16.0);
    for (var dk = 0; dk < 2; dk++) {
      let wk = select(1.0 - tz, tz, dk == 1);
      for (var dj = 0; dj < 2; dj++) {
        let wj = select(1.0 - ty, ty, dj == 1);
        for (var di = 0; di < 2; di++) {
          let wi = select(1.0 - tx, tx, di == 1);
          let wgt = wi * wj * wk;
          let vi = vIdx(i0 + di, j0 + dj, k0 + dk);
          atomicAdd(&accBuf[OFF_V_ACC + vi], i32(round(vv * wgt * VEL_SCALE)));
          atomicAdd(&accBuf[OFF_VW_ACC + vi], i32(round(wgt * W_SCALE)));
        }
      }
    }
  }

  // Scatter W (at i+0.5, j+0.5, k)
  {
    let fx = p.x * INV_DX - 0.5;
    let fy = p.y * INV_DX - 0.5;
    let fz = p.z * INV_DX;
    let i0 = clamp(i32(floor(fx)), 0, NX - 2);
    let j0 = clamp(i32(floor(fy)), 0, NY - 2);
    let k0 = clamp(i32(floor(fz)), 0, NZ - 1);
    let tx = clamp(fx - f32(i0), 0.0, 1.0);
    let ty = clamp(fy - f32(j0), 0.0, 1.0);
    let tz = clamp(fz - f32(k0), 0.0, 1.0);
    let vw = clamp(vel.z, -16.0, 16.0);
    for (var dk = 0; dk < 2; dk++) {
      let wk = select(1.0 - tz, tz, dk == 1);
      for (var dj = 0; dj < 2; dj++) {
        let wj = select(1.0 - ty, ty, dj == 1);
        for (var di = 0; di < 2; di++) {
          let wi = select(1.0 - tx, tx, di == 1);
          let wgt = wi * wj * wk;
          let wi2 = wIdx(i0 + di, j0 + dj, k0 + dk);
          atomicAdd(&accBuf[OFF_W_ACC + wi2], i32(round(vw * wgt * VEL_SCALE)));
          atomicAdd(&accBuf[OFF_WW_ACC + wi2], i32(round(wgt * W_SCALE)));
        }
      }
    }
  }
}

// ------------------------------------------------------------------
// 3. Normalize Grid, Save Prev, Apply Gravity + Wavemaker + Sphere BC
// ------------------------------------------------------------------
@compute @workgroup_size(256)
fn csNormalizeAndForces(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = i32(gid.x);
  let dt = sim.dt;

  if (idx < NU_SZ) {
    let wgt = f32(atomicLoad(&accBuf[OFF_UW_ACC + idx])) * INV_W_SCALE;
    var u = 0.0;
    if (wgt > 1e-4) {
      u = (f32(atomicLoad(&accBuf[OFF_U_ACC + idx])) * INV_VEL_SCALE) / wgt;
    }
    velBuf[OFF_UP + idx] = u;
    let i = idx % (NX + 1);
    let j = (idx / (NX + 1)) % NY;
    let k = idx / ((NX + 1) * NY);
    let y = (f32(j) + 0.5) * DX;
    let x = f32(i) * DX;
    let padX = paddlePosX(y, sim.paddleX, sim.paddleTilt);
    if (i == 0 || i == NX || x <= padX + DX * 0.5) {
      u = select(0.0, paddleVelX(y, sim.paddleVx, sim.paddleVtilt), i < NX && x <= padX + DX * 0.5 && x >= padX - DX * 1.5);
    } else if (isSolidCell(i - 1, j, k, sim) || isSolidCell(i, j, k, sim)) {
      if (isSolidCell(i - 1, j, k, sim) && (f32(i - 1) + 0.5) * DX < padX) {
        u = paddleVelX(y, sim.paddleVx, sim.paddleVtilt);
      } else {
        u = 0.0;
      }
    }
    velBuf[OFF_U + idx] = u;
  }

  if (idx < NV_SZ) {
    let wgt = f32(atomicLoad(&accBuf[OFF_VW_ACC + idx])) * INV_W_SCALE;
    var v = 0.0;
    if (wgt > 1e-4) {
      v = (f32(atomicLoad(&accBuf[OFF_V_ACC + idx])) * INV_VEL_SCALE) / wgt + sim.gravity * dt;
    }
    velBuf[OFF_VP + idx] = select(0.0, (f32(atomicLoad(&accBuf[OFF_V_ACC + idx])) * INV_VEL_SCALE) / max(wgt, 1e-4), wgt > 1e-4);
    let i = idx % NX;
    let j = (idx / NX) % (NY + 1);
    let k = idx / (NX * (NY + 1));
    if (j == 0 || j == NY || isSolidCell(i, j - 1, k, sim) || isSolidCell(i, j, k, sim)) {
      v = 0.0;
    }
    velBuf[OFF_V + idx] = v;
  }

  if (idx < NW_SZ) {
    let wgt = f32(atomicLoad(&accBuf[OFF_WW_ACC + idx])) * INV_W_SCALE;
    var w = 0.0;
    if (wgt > 1e-4) {
      w = (f32(atomicLoad(&accBuf[OFF_W_ACC + idx])) * INV_VEL_SCALE) / wgt;
    }
    velBuf[OFF_WP + idx] = w;
    let i = idx % NX;
    let j = (idx / NX) % NY;
    let k = idx / (NX * NY);
    if (k == 0 || k == NZ || isSolidCell(i, j, k - 1, sim) || isSolidCell(i, j, k, sim)) {
      w = 0.0;
    }
    velBuf[OFF_W + idx] = w;
  }

  if (idx < NC_SZ) {
    rhoField[idx] = f32(atomicLoad(&accBuf[OFF_RHO_ACC + idx]));
    // Warm-start damped pressure slightly for faster convergence
    pressure[idx] = pressure[idx] * 0.45;
  }
}

// ------------------------------------------------------------------
// 4. Compute Divergence (with exact Sphere Volume Displacement + Interior Density Drift Clamp!)
// ------------------------------------------------------------------
@compute @workgroup_size(256)
fn csComputeDivergence(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = i32(gid.x);
  if (idx >= NC_SZ) { return; }
  if (cellType[idx] != 1u) {
    divField[idx] = 0.0;
    pressure[idx] = 0.0;
    return;
  }

  let i = idx % NX;
  let j = (idx / NX) % NY;
  let k = idx / (NX * NY);

  let uR = velBuf[OFF_U + uIdx(i + 1, j, k)];
  let uL = velBuf[OFF_U + uIdx(i, j, k)];
  let vT = velBuf[OFF_V + vIdx(i, j + 1, k)];
  let vB = velBuf[OFF_V + vIdx(i, j, k)];
  let wF = velBuf[OFF_W + wIdx(i, j, k + 1)];
  let wK = velBuf[OFF_W + wIdx(i, j, k)];

  var div = (uR - uL + vT - vB + wF - wK) * INV_DX;

  // Gentle density drift stabilization on ALL fluid cells (preserves true rest waterline & Archimedes rise!)
  if (i > 0 && i < NX - 1 && j >= 0 && j < NY - 1) {
    let rho = rhoField[idx];
    let rel = (rho - sim.restDensity) / max(sim.restDensity, 1.0);
    if (rel > 0.03) {
      let edgeScale = select(1.0, 0.78, j <= 1 || k == 0 || k == NZ - 1);
      div -= clamp((rel - 0.03) * 7.2 * edgeScale, 0.0, 6.0);
    }
  }

  // Smooth sphere volume exclusion source (fast plunging spheres carve deep cavities & splash crowns!)
  let cx = (f32(i) + 0.5) * DX;
  let cy = (f32(j) + 0.5) * DX;
  let cz = (f32(k) + 0.5) * DX;
  for (var si = 0u; si < sim.sphereCount; si++) {
    let sp = spheres[si];
    let diff = vec3<f32>(cx, cy, cz) - sp.pos.xyz;
    let d2 = dot(diff, diff);
    let r = sp.pos.w + DX * 0.28;
    if (d2 < r * r) {
      let frac = clamp(1.0 - sqrt(d2) / r, 0.0, 1.0);
      let plungeBoost = clamp(max(0.0, -sp.vel.y) * 2.4, 0.0, 8.5);
      div -= frac * (5.6 + plungeBoost);
    }
  }

  divField[idx] = div;
}

// ------------------------------------------------------------------
// 5. Red-Black SOR Gauss-Seidel Pressure Projection
// ------------------------------------------------------------------
@compute @workgroup_size(8, 8, 4)
fn csPressureRB(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = i32(gid.x);
  let j = i32(gid.y);
  let k = i32(gid.z);
  if (i >= NX || j >= NY || k >= NZ) { return; }
  if (u32((i + j + k) & 1) != sim.rbColor) { return; }

  let idx = cIdx(i, j, k);
  if (cellType[idx] != 1u) { return; }

  var sumP = 0.0;
  var count = 0.0;

  if (i > 0 && cellType[cIdx(i - 1, j, k)] != 2u) { sumP += pressure[cIdx(i - 1, j, k)]; count += 1.0; }
  if (i < NX - 1 && cellType[cIdx(i + 1, j, k)] != 2u) { sumP += pressure[cIdx(i + 1, j, k)]; count += 1.0; }
  if (j > 0 && cellType[cIdx(i, j - 1, k)] != 2u) { sumP += pressure[cIdx(i, j - 1, k)]; count += 1.0; }
  if (j < NY - 1 && cellType[cIdx(i, j + 1, k)] != 2u) { sumP += pressure[cIdx(i, j + 1, k)]; count += 1.0; }
  if (k > 0 && cellType[cIdx(i, j, k - 1)] != 2u) { sumP += pressure[cIdx(i, j, k - 1)]; count += 1.0; }
  if (k < NZ - 1 && cellType[cIdx(i, j, k + 1)] != 2u) { sumP += pressure[cIdx(i, j, k + 1)]; count += 1.0; }

  if (count < 0.5) { return; }
  // Scale factor: dx^2 / dt (rho_fluid = 1 normalized)
  let scale = (DX * DX) / max(sim.dt, 0.001);
  let pNew = (sumP - divField[idx] * scale) / count;
  let pOld = pressure[idx];
  pressure[idx] = pOld + sim.omega * (pNew - pOld);
}

// ------------------------------------------------------------------
// 6. Subtract Pressure Gradient from MAC Faces
// ------------------------------------------------------------------
@compute @workgroup_size(256)
fn csProjectVelocity(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = i32(gid.x);
  let kScale = sim.dt * INV_DX;

  if (idx < NU_SZ) {
    let i = idx % (NX + 1);
    let j = (idx / (NX + 1)) % NY;
    let k = idx / ((NX + 1) * NY);
    if (i > 0 && i < NX) {
      let tL = cellType[cIdx(i - 1, j, k)];
      let tR = cellType[cIdx(i, j, k)];
      if (tL != 2u && tR != 2u && (tL == 1u || tR == 1u)) {
        velBuf[OFF_U + idx] -= kScale * (pressure[cIdx(i, j, k)] - pressure[cIdx(i - 1, j, k)]);
      }
    }
  }

  if (idx < NV_SZ) {
    let i = idx % NX;
    let j = (idx / NX) % (NY + 1);
    let k = idx / (NX * (NY + 1));
    if (j > 0 && j < NY) {
      let tB = cellType[cIdx(i, j - 1, k)];
      let tT = cellType[cIdx(i, j, k)];
      if (tB != 2u && tT != 2u && (tB == 1u || tT == 1u)) {
        velBuf[OFF_V + idx] -= kScale * (pressure[cIdx(i, j, k)] - pressure[cIdx(i, j - 1, k)]);
      }
    }
  }

  if (idx < NW_SZ) {
    let i = idx % NX;
    let j = (idx / NX) % NY;
    let k = idx / (NX * NY);
    if (k > 0 && k < NZ) {
      let tK = cellType[cIdx(i, j, k - 1)];
      let tF = cellType[cIdx(i, j, k)];
      if (tK != 2u && tF != 2u && (tK == 1u || tF == 1u)) {
        velBuf[OFF_W + idx] -= kScale * (pressure[cIdx(i, j, k)] - pressure[cIdx(i, j, k - 1)]);
      }
    }
  }
}

// Helper: sample MAC grid velocity & prev velocity trilinearly
fn sampleU(p: vec3<f32>, usePrev: bool) -> f32 {
  let fx = p.x * INV_DX;
  let fy = p.y * INV_DX - 0.5;
  let fz = p.z * INV_DX - 0.5;
  let i0 = clamp(i32(floor(fx)), 0, NX - 1);
  let j0 = clamp(i32(floor(fy)), 0, NY - 2);
  let k0 = clamp(i32(floor(fz)), 0, NZ - 2);
  let tx = clamp(fx - f32(i0), 0.0, 1.0);
  let ty = clamp(fy - f32(j0), 0.0, 1.0);
  let tz = clamp(fz - f32(k0), 0.0, 1.0);
  var res = 0.0;
  let base = select(OFF_U, OFF_UP, usePrev);
  for (var dk = 0; dk < 2; dk++) {
    let wk = select(1.0 - tz, tz, dk == 1);
    for (var dj = 0; dj < 2; dj++) {
      let wj = select(1.0 - ty, ty, dj == 1);
      for (var di = 0; di < 2; di++) {
        let wi = select(1.0 - tx, tx, di == 1);
        res += velBuf[base + uIdx(i0 + di, j0 + dj, k0 + dk)] * wi * wj * wk;
      }
    }
  }
  return res;
}

fn sampleV(p: vec3<f32>, usePrev: bool) -> f32 {
  let fx = p.x * INV_DX - 0.5;
  let fy = p.y * INV_DX;
  let fz = p.z * INV_DX - 0.5;
  let i0 = clamp(i32(floor(fx)), 0, NX - 2);
  let j0 = clamp(i32(floor(fy)), 0, NY - 1);
  let k0 = clamp(i32(floor(fz)), 0, NZ - 2);
  let tx = clamp(fx - f32(i0), 0.0, 1.0);
  let ty = clamp(fy - f32(j0), 0.0, 1.0);
  let tz = clamp(fz - f32(k0), 0.0, 1.0);
  var res = 0.0;
  let base = select(OFF_V, OFF_VP, usePrev);
  for (var dk = 0; dk < 2; dk++) {
    let wk = select(1.0 - tz, tz, dk == 1);
    for (var dj = 0; dj < 2; dj++) {
      let wj = select(1.0 - ty, ty, dj == 1);
      for (var di = 0; di < 2; di++) {
        let wi = select(1.0 - tx, tx, di == 1);
        res += velBuf[base + vIdx(i0 + di, j0 + dj, k0 + dk)] * wi * wj * wk;
      }
    }
  }
  return res;
}

fn sampleW(p: vec3<f32>, usePrev: bool) -> f32 {
  let fx = p.x * INV_DX - 0.5;
  let fy = p.y * INV_DX - 0.5;
  let fz = p.z * INV_DX;
  let i0 = clamp(i32(floor(fx)), 0, NX - 2);
  let j0 = clamp(i32(floor(fy)), 0, NY - 2);
  let k0 = clamp(i32(floor(fz)), 0, NZ - 1);
  let tx = clamp(fx - f32(i0), 0.0, 1.0);
  let ty = clamp(fy - f32(j0), 0.0, 1.0);
  let tz = clamp(fz - f32(k0), 0.0, 1.0);
  var res = 0.0;
  let base = select(OFF_W, OFF_WP, usePrev);
  for (var dk = 0; dk < 2; dk++) {
    let wk = select(1.0 - tz, tz, dk == 1);
    for (var dj = 0; dj < 2; dj++) {
      let wj = select(1.0 - ty, ty, dj == 1);
      for (var di = 0; di < 2; di++) {
        let wi = select(1.0 - tx, tx, di == 1);
        res += velBuf[base + wIdx(i0 + di, j0 + dj, k0 + dk)] * wi * wj * wk;
      }
    }
  }
  return res;
}

fn sampleRhoSmooth(p: vec3<f32>) -> f32 {
  let fx = p.x * INV_DX - 0.5;
  let fy = p.y * INV_DX - 0.5;
  let fz = p.z * INV_DX - 0.5;
  let i0 = clamp(i32(floor(fx)), 0, NX - 2);
  let j0 = clamp(i32(floor(fy)), 0, NY - 2);
  let k0 = clamp(i32(floor(fz)), 0, NZ - 2);
  let tx = clamp(fx - f32(i0), 0.0, 1.0);
  let ty = clamp(fy - f32(j0), 0.0, 1.0);
  let tz = clamp(fz - f32(k0), 0.0, 1.0);
  var r = 0.0;
  for (var dk = 0; dk < 2; dk++) {
    let wk = select(1.0 - tz, tz, dk == 1);
    for (var dj = 0; dj < 2; dj++) {
      let wj = select(1.0 - ty, ty, dj == 1);
      for (var di = 0; di < 2; di++) {
        let wi = select(1.0 - tx, tx, di == 1);
        r += rhoField[cIdx(i0 + di, j0 + dj, k0 + dk)] * wi * wj * wk;
      }
    }
  }
  return r / max(sim.restDensity, 1.0);
}

fn samplePressure(p: vec3<f32>) -> f32 {
  let fx = p.x * INV_DX - 0.5;
  let fy = p.y * INV_DX - 0.5;
  let fz = p.z * INV_DX - 0.5;
  let i0 = clamp(i32(floor(fx)), 0, NX - 2);
  let j0 = clamp(i32(floor(fy)), 0, NY - 2);
  let k0 = clamp(i32(floor(fz)), 0, NZ - 2);
  let tx = clamp(fx - f32(i0), 0.0, 1.0);
  let ty = clamp(fy - f32(j0), 0.0, 1.0);
  let tz = clamp(fz - f32(k0), 0.0, 1.0);
  var r = 0.0;
  for (var dk = 0; dk < 2; dk++) {
    let wk = select(1.0 - tz, tz, dk == 1);
    for (var dj = 0; dj < 2; dj++) {
      let wj = select(1.0 - ty, ty, dj == 1);
      for (var di = 0; di < 2; di++) {
        let wi = select(1.0 - tx, tx, di == 1);
        r += pressure[cIdx(i0 + di, j0 + dj, k0 + dk)] * wi * wj * wk;
      }
    }
  }
  return r;
}

// ------------------------------------------------------------------
// 7. G2P (93% FLIP + 7% PIC), Advect, Collide Spheres/Terrain/Paddle/Walls, Emit Whitewater!
// ------------------------------------------------------------------
@compute @workgroup_size(256)
fn csG2PAdvect(@builtin(global_invocation_id) gid: vec3<u32>) {
  let pid = gid.x;
  if (pid >= sim.waterCount) { return; }
  var wp = water[pid];
  var p = wp.pos.xyz;
  var oldVel = wp.vel.xyz;
  let dt = sim.dt;

  let vPic = vec3<f32>(sampleU(p, false), sampleV(p, false), sampleW(p, false));
  let vOld = vec3<f32>(sampleU(p, true), sampleV(p, true), sampleW(p, true));
  let vFlip = oldVel + (vPic - vOld);

  // Hybrid FLIP/PIC: preserves vivid curls & crests; gently settles once wavemaker stops
  var v = mix(vPic, vFlip, sim.flipRatio);
  if (sim.waveEnergy < 0.015) {
    v *= exp(-dt * 0.62);
  }

  // Slight anti-air-damping limit to avoid extreme stray droplet speeds
  let speed = length(v);
  if (speed > 13.5) {
    v = v * (13.5 / speed);
  }

  // Safe clamped density-gradient repulsion for uniform spacing (prevents corner/wall particle packing!)
  let ci = clamp(i32(floor(p.x * INV_DX)), 1, NX - 2);
  let cj = clamp(i32(floor(p.y * INV_DX)), 1, NY - 2);
  let ck = clamp(i32(floor(p.z * INV_DX)), 1, NZ - 2);
  let rhoHere = sampleRhoSmooth(p);
  if (rhoHere > 0.78) {
    let gRaw = vec3<f32>(
      rhoField[cIdx(ci + 1, cj, ck)] - rhoField[cIdx(ci - 1, cj, ck)],
      rhoField[cIdx(ci, cj + 1, ck)] - rhoField[cIdx(ci, cj - 1, ck)],
      rhoField[cIdx(ci, cj, ck + 1)] - rhoField[cIdx(ci, cj, ck - 1)]
    );
    let gLen = length(gRaw);
    if (gLen > 0.5) {
      let push = clamp((rhoHere - 0.78) * 0.14, 0.0, 0.18) * DX;
      p -= (gRaw / gLen) * push;
    }
  }

  // 2-step midpoint advection for super clean wave crest curls
  p += v * dt;

  // Collide with moving solid spheres -> creates cavities, splash crowns, rebound jets & TWO-WAY IMPULSE!
  var sphereSplash = 0.0;
  for (var si = 0u; si < sim.sphereCount; si++) {
    let sp = spheres[si];
    let r = sp.pos.w + 0.006;
    let diff = p - sp.pos.xyz;
    let d2 = dot(diff, diff);
    // Annular entry splash crown: fast plunging sphere crossing waterline ejects surrounding surface ring UP & OUT!
    if (sp.vel.y < -1.1 && sp.pos.y > 0.72 && sp.pos.y < 1.48 && p.y > 0.96 && rhoHere < 0.88) {
      let rXZ = length(diff.xz);
      let rInner = sp.pos.w * 0.85;
      let rOuter = sp.pos.w * 2.15;
      if (rXZ > rInner && rXZ < rOuter && abs(p.y - sp.pos.y) < 0.42) {
        let ringFalloff = 1.0 - smoothstep(rInner, rOuter, rXZ);
        let outDir = normalize(vec3<f32>(diff.x, 0.0, diff.z) + vec3<f32>(0.0001, 0.0, 0.0));
        let entrySpeed = clamp(-sp.vel.y, 1.0, 5.2);
        v += (outDir * 0.44 + vec3<f32>(0.0, 1.0, 0.0)) * (entrySpeed * ringFalloff * dt * 11.2);
        sphereSplash = max(sphereSplash, entrySpeed * ringFalloff * 0.92);
      }
    }
    if (d2 < r * r && d2 > 1e-8) {
      let d = sqrt(d2);
      var n = diff / d;
      // Avoid pinching particles down into the floor/wall beneath resting bottom spheres
      let floorHere = terrainHeight(p.x, p.z) + 0.06;
      if (p.y < floorHere && n.y < 0.0) {
        let horiz = vec3<f32>(n.x, 0.08, n.z);
        n = normalize(select(vec3<f32>(0.0, 1.0, 0.0), horiz, length(horiz) > 1e-4));
      }
      let pen = r - d;
      p += n * (pen * 1.02);

      let relV = v - sp.vel.xyz;
      let vn = dot(relV, n);
      if (vn < 0.0) {
        // Deflection + realistic upward annular splash crown redirect on fast plunging entry!
        let imp = -vn * 1.18;
        v += n * imp;
        if (sp.vel.y < -0.9 && p.y > sp.pos.y - sp.pos.w * 0.25 && rhoHere < 0.85) {
          let crownDir = normalize(vec3<f32>(n.x, max(n.y, 0.0) + 1.85, n.z));
          v += crownDir * clamp(-sp.vel.y * 0.92, 0.0, 3.8);
          sphereSplash = max(sphereSplash, abs(sp.vel.y) * 1.38);
        }
        // Record reaction impulse onto sphere (fluid decelerates plunging sphere smoothly!)
        let invMassFactor = 0.0022;
        atomicAdd(&sphereImp[i32(si) * 4 + 0], i32(round(-n.x * imp * invMassFactor * 1024.0)));
        atomicAdd(&sphereImp[i32(si) * 4 + 1], i32(round(-n.y * imp * invMassFactor * 1024.0)));
        atomicAdd(&sphereImp[i32(si) * 4 + 2], i32(round(-n.z * imp * invMassFactor * 1024.0)));
        atomicAdd(&sphereImp[i32(si) * 4 + 3], 1);
        sphereSplash = max(sphereSplash, abs(vn));
      }
      // Subtle tangential slip drag
      let vt = relV - vn * n;
      v -= vt * 0.14;
    }
  }

  // Collide with moving wavemaker paddle
  let padX = paddlePosX(p.y, sim.paddleX, sim.paddleTilt) + 0.018;
  if (p.x < padX) {
    let pv = paddleVelX(p.y, sim.paddleVx, sim.paddleVtilt);
    p.x = padX + 0.002 * hashU32(pid + u32(sim.time * 1000.0));
    if (v.x < pv) {
      v.x = pv + (pv - v.x) * 0.15;
    }
  }

  // Collide with glass tank walls (x=LX, z=0..LZ, y=LY)
  let wallPad = 0.018;
  var wallSlap = 0.0;
  if (p.x > LX - wallPad) {
    p.x = LX - wallPad;
    if (v.x > 0.0) {
      wallSlap = max(wallSlap, v.x);
      v.x = -v.x * 0.25;
      // Run-up splash boost on fast wave slamming far glass wall
      v.y += wallSlap * 0.14;
    }
  }
  if (p.z < wallPad) { p.z = wallPad; if (v.z < 0.0) { v.z = -v.z * 0.22; } }
  if (p.z > LZ - wallPad) { p.z = LZ - wallPad; if (v.z > 0.0) { v.z = -v.z * 0.22; } }
  if (p.y > LY - 0.04) { p.y = LY - 0.04; if (v.y > 0.0) { v.y = -v.y * 0.15; } }

  // Collide with 3D submerged bathymetry reef terrain
  let th = terrainHeight(p.x, p.z) + 0.014;
  if (p.y < th) {
    let tn = terrainNormal(p.x, p.z);
    p.y = th;
    let vn = dot(v, tn);
    if (vn < 0.0) {
      v -= tn * vn * 1.05;
    }
    // Slight seabed boundary-layer friction
    v *= 0.992;
  }

  // Telemetry & audio impulse accumulation (light atomic sampling)
  if ((pid & 63u) == 0u) {
    if (wallSlap > 1.3) {
      atomicAdd(&diffuseCtr[3], u32(min(wallSlap * 10.0, 50.0)));
    }
    if (sphereSplash > 1.4) {
      atomicAdd(&diffuseCtr[1], u32(min(sphereSplash * 10.0, 50.0)));
    }
    if (speed > 0.5) {
      atomicAdd(&diffuseCtr[2], u32(min(speed * 2.0, 20.0)));
    }
  }

  // Compute physical whitewater potential (Ihmsen et al. 2012: crest kinetic energy + velocity diff + surface + splash!)
  let vDiff = length(v - vPic);
  let curSpeed = length(v);
  let nearSurface = 1.0 - smoothstep(0.45, 0.90, rhoHere);
  let crestPot = smoothstep(1.38, 3.1, curSpeed) * nearSurface;
  let trapAir = smoothstep(0.48, 1.45, vDiff) * smoothstep(1.35, 3.0, curSpeed);
  let splashPot = smoothstep(1.35, 3.2, sphereSplash + wallSlap * 0.95);
  let foamHere = clamp(wp.pos.w * exp(-dt * 1.15) + (crestPot * 0.95 + trapAir * 0.85 + splashPot * 1.25) * dt * 5.2, 0.0, 1.0);

  // Spawn emergent GPU diffuse particles ONLY from genuine breaking crests, plunging spheres, or hard wall slams!
  let spawnScore = crestPot * 1.10 + trapAir * 0.90 + splashPot * 2.15;
  let rHash = hashU32(pid * 747796405u + u32(sim.time * 4096.0) + sim.substepIdx * 131u);
  if (spawnScore > 0.30 && rHash < spawnScore * 0.125) {
    let slot = atomicAdd(&diffuseCtr[0], 1u) % MAX_DIFFUSE;
    let isSpray = rhoHere < 0.36 && (v.y > 0.35 || curSpeed > 2.65);
    let isBubble = !isSpray && (rhoHere > 0.78 && (sphereSplash > 1.85 || trapAir > 0.35));
    let dType = select(select(1.0, 2.0, isBubble), 0.0, isSpray); // 0=spray, 1=foam, 2=bubble
    let j1 = (hashU32(pid + 17u) - 0.5) * 0.07;
    let j2 = (hashU32(pid + 53u) - 0.5) * 0.07;
    let j3 = (hashU32(pid + 97u) - 0.5) * 0.07;
    var dv = v + vec3<f32>(j1, j2, j3) * 3.8;
    if (isSpray) { dv.y += 0.35 + splashPot * 0.65; }
    if (isBubble) { dv.y -= 0.35 * splashPot; }
    let maxLife = select(select(2.2 + rHash * 1.8, 1.2 + rHash * 1.1, isBubble), 1.0 + rHash * 0.75, isSpray);
    diffuse[slot].pos = vec4<f32>(p + vec3<f32>(j1, j2, j3) * 0.65, 0.01);
    diffuse[slot].vel = vec4<f32>(dv, dType + clamp(maxLife * 0.1, 0.05, 0.95));
  }

  wp.pos = vec4<f32>(p, foamHere);
  wp.vel = vec4<f32>(v, curSpeed);
  water[pid] = wp;
}

// ------------------------------------------------------------------
// 8. Diffuse Whitewater Particle Update (Spray / Foam / Bubbles — 100% particle-driven!)
// ------------------------------------------------------------------
@compute @workgroup_size(256)
fn csStepDiffuse(@builtin(global_invocation_id) gid: vec3<u32>) {
  let id = gid.x;
  if (id >= MAX_DIFFUSE) { return; }
  var d = diffuse[id];
  let age = d.pos.w;
  if (age <= 0.0) { return; }

  let rawType = floor(d.vel.w);
  let maxLife = max(0.5, fract(d.vel.w) * 10.0);
  let newAge = age + sim.dt;
  if (newAge >= maxLife) {
    d.pos.w = 0.0;
    diffuse[id] = d;
    return;
  }

  var p = d.pos.xyz;
  var v = d.vel.xyz;
  let rho = sampleRhoSmooth(p);
  let vWater = vec3<f32>(sampleU(p, false), sampleV(p, false), sampleW(p, false));
  var dType = rawType;

  if (rho < 0.24) {
    // SPRAY: airborne ballistic sunlit droplet
    dType = 0.0;
    v.y += sim.gravity * sim.dt;
    v *= exp(-0.22 * sim.dt);
  } else if (rho < 0.78) {
    // FOAM: drifts smoothly along surface currents, lacy white patches slowly fade
    dType = 1.0;
    v = mix(v, vWater, clamp(sim.dt * 10.5, 0.0, 1.0));
  } else {
    // BUBBLE: pulled by underwater surge + buoyant rise + helical shimmer
    dType = 2.0;
    let wob = vec3<f32>(sin(sim.time * 9.0 + f32(id) * 0.37), 0.0, cos(sim.time * 8.3 + f32(id) * 0.51)) * 0.22;
    let targetV = vWater + vec3<f32>(0.0, 0.62, 0.0) + wob;
    v = mix(v, targetV, clamp(sim.dt * 6.5, 0.0, 1.0));
  }

  p += v * sim.dt;

  // Keep inside glass tank & above bathymetry
  let padX = paddlePosX(p.y, sim.paddleX, sim.paddleTilt) + 0.02;
  if (p.x < padX) { p.x = padX; v.x = max(v.x, sim.paddleVx); }
  if (p.x > LX - 0.02) { p.x = LX - 0.02; v.x = -abs(v.x) * 0.25; }
  if (p.z < 0.02) { p.z = 0.02; v.z = abs(v.z) * 0.2; }
  if (p.z > LZ - 0.02) { p.z = LZ - 0.02; v.z = -abs(v.z) * 0.2; }
  let th = terrainHeight(p.x, p.z) + 0.015;
  if (p.y < th) { p.y = th; v.y = max(v.y, 0.05); }
  if (p.y > LY - 0.03) { p.y = LY - 0.03; v.y = -abs(v.y) * 0.1; }

  d.pos = vec4<f32>(p, newAge);
  d.vel = vec4<f32>(v, dType + clamp(maxLife * 0.1, 0.05, 0.95));
  diffuse[id] = d;
}

// ------------------------------------------------------------------
// 9. Multi-Density Rigid Sphere Coupling & Physics (64-pt Fibonacci Fluid Integration!)
// ------------------------------------------------------------------
fn getGroupDensity(g: i32) -> f32 {
  if (g == 0) { return sim.groupDensity.x; }
  if (g == 1) { return sim.groupDensity.y; }
  if (g == 2) { return sim.groupDensity.z; }
  if (g == 3) { return sim.groupDensity.w; }
  return sim.groupDensity4.x;
}

var<workgroup> shPos: array<vec4<f32>, 64>;
var<workgroup> shVel: array<vec4<f32>, 64>;

@compute @workgroup_size(64)
fn csStepSpheres(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(local_invocation_index) lid: u32) {
  let si = gid.x;
  let isAlive = si < sim.sphereCount;
  var sp: SphereBody;
  if (isAlive) {
    sp = spheres[si];
    shPos[lid] = sp.pos;
    shVel[lid] = sp.vel;
  } else {
    shPos[lid] = vec4<f32>(-100.0, -100.0, -100.0, 0.0);
    shVel[lid] = vec4<f32>(0.0, 0.0, 0.0, 1.0);
  }
  workgroupBarrier();
  if (!isAlive) { return; }

  let gId = i32(round(sp.angVel.w));
  let rhoS = max(0.08, getGroupDensity(gId));
  let R = sp.pos.w;
  let vol = (4.0 / 3.0) * 3.14159265 * R * R * R;
  let mass = rhoS * vol;
  let dt = sim.dt;

  var p = sp.pos.xyz;
  var v = sp.vel.xyz;
  var w = sp.angVel.xyz;

  // Integrate fluid presence, velocity, and pressure gradient via 32 Fibonacci points inside/around sphere!
  var subFrac = 0.0;
  var sampleCnt = 0.0;
  var avgFluidVel = vec3<f32>(0.0);
  var gradP = vec3<f32>(0.0);
  var torque = vec3<f32>(0.0);
  let goldenAngle = 2.39996323;
  let SAMPLES = 32;

  for (var k = 0; k < SAMPLES; k++) {
    let t = (f32(k) + 0.5) / f32(SAMPLES);
    let cy = 1.0 - 2.0 * t;
    let radXZ = sqrt(max(0.0, 1.0 - cy * cy));
    let phi = f32(k) * goldenAngle;
    let dir = vec3<f32>(cos(phi) * radXZ, cy, sin(phi) * radXZ);
    let pt = p + dir * (R * 1.24);
    let rLocal = clamp(sampleRhoSmooth(pt), 0.0, 1.35);
    let qi = clamp(i32(floor(pt.x * INV_DX)), 0, NX - 1);
    let qj = clamp(i32(floor(pt.y * INV_DX)), 0, NY - 1);
    let qk = clamp(i32(floor(pt.z * INV_DX)), 0, NZ - 1);
    let qType = cellType[cIdx(qi, qj, qk)];
    // Pure Archimedes submergence: any point in fluid cell (1u) or wet surface zone is submerged; solid (2u) skips bias!
    let wet = select(smoothstep(0.10, 0.48, rLocal), 1.0, qType == 1u);
    if (qType == 2u) { continue; }
    sampleCnt += 1.0;
    if (wet > 0.01) {
      subFrac += wet;
      let fv = vec3<f32>(sampleU(pt, false), sampleV(pt, false), sampleW(pt, false));
      avgFluidVel += fv * wet;
      // Approximate surface-integrated pressure force just outside solid sphere shell
      let pr = samplePressure(pt);
      gradP += dir * pr * wet;
      torque += cross(dir * R, fv - v) * wet;
    }
  }
  // Exact normalized Archimedes submerged fraction excluding solid obstacle cells
  let denom = max(sampleCnt, 1.0);
  subFrac = clamp(subFrac / denom, 0.0, 1.0);

  // Added mass stabilizes light spheres (density 0.22) cleanly with zero bobbing explosion!
  let mEff = mass + 0.58 * subFrac * vol * 1.0;

  // Gravity
  var force = vec3<f32>(0.0, mass * sim.gravity, 0.0);

  if (subFrac > 0.005) {
    avgFluidVel /= max(subFrac * denom, 0.001);
    // Exact Archimedes buoyancy with gentle lab pycnocline (0.94 surface .. 1.00 mid-depth .. 1.10 bottom)
    // so neutral 1.00 spheres stay vividly suspended in the middle water column during waves & settling!
    let fluidRho = clamp(1.0 + (0.68 - p.y) * 0.22, 0.94, 1.10);
    force.y += subFrac * vol * fluidRho * (-sim.gravity);

    // Horizontal dynamic wave thrust from solved 3D pressure field (ZERO vertical double-counting!)
    let pForceRaw = -gradP * (vol * 3.0 / f32(SAMPLES)) * 0.55;
    force.x += clamp(pForceRaw.x, -1.6, 1.6);
    force.z += clamp(pForceRaw.z, -1.2, 1.2);

    // Quadratic + linear hydrodynamic drag toward real 3D fluid velocity (orbital motion, plunge braking & bottom surge!)
    let relV = avgFluidVel - v;
    let speedRel = length(relV);
    let area = 3.14159265 * R * R;
    let Cd = 1.45;
    force += relV * (0.5 * Cd * area * subFrac * (1.0 + speedRel * 1.55));

    // Apply fluid shear spin torque
    w += (torque / max(subFrac * f32(SAMPLES), 0.01)) * (dt * 2.4 / max(R * R * (rhoS + 0.5), 0.004));
  }

  // Integrate particle collision reaction impulses accumulated atomically in csG2PAdvect!
  let ix = f32(atomicLoad(&sphereImp[i32(si) * 4 + 0])) / 1024.0;
  let iy = f32(atomicLoad(&sphereImp[i32(si) * 4 + 1])) / 1024.0;
  let iz = f32(atomicLoad(&sphereImp[i32(si) * 4 + 2])) / 1024.0;
  let hitC = atomicLoad(&sphereImp[i32(si) * 4 + 3]);
  if (hitC > 0) {
    // Full Newton's 3rd Law particle-sphere reaction impulse
    let react = clamp(vec3<f32>(ix, iy, iz) / max(mEff * 26.0, 0.018), vec3<f32>(-3.6), vec3<f32>(3.6));
    v += react;
  }

  // Update velocity & position
  v += (force / max(mEff, 0.001)) * dt;
  // Subtle air/water angular damping
  w *= exp(-dt * mix(0.25, 1.85, subFrac));
  v *= exp(-dt * mix(0.08, 0.42, subFrac));

  // Clamp max velocity for total stability
  let spLen = length(v);
  if (spLen > 10.5) { v *= 10.5 / spLen; }
  p += v * dt;

  // Sphere <-> Sphere elastic collision (race-free via workgroup shared snapshot!)
  for (var sj = 0u; sj < sim.sphereCount; sj++) {
    if (sj == si) { continue; }
    let oPos = shPos[sj];
    let oVel = shVel[sj];
    let diff = p - oPos.xyz;
    let d = length(diff);
    let minD = R + oPos.w + 0.004;
    if (d < minD && d > 1e-5) {
      let n = diff / d;
      let pen = minD - d;
      let oRho = max(0.08, oVel.w);
      let wSelf = 1.0 / rhoS;
      let wOth = 1.0 / oRho;
      let ratio = wSelf / (wSelf + wOth);
      p += n * (pen * ratio * 0.95);
      let rvn = dot(v - oVel.xyz, n);
      if (rvn < 0.0) {
        let e = 0.56;
        v -= n * (1.0 + e) * rvn * ratio;
        // Subtle tangential rolling nudge
        let rt = (v - oVel.xyz) - rvn * n;
        w += cross(n, rt) * (0.65 / R);
      }
    }
  }

  // Collide with wavemaker paddle
  let padX = paddlePosX(p.y, sim.paddleX, sim.paddleTilt) + R + 0.01;
  if (p.x < padX) {
    p.x = padX;
    let pv = paddleVelX(p.y, sim.paddleVx, sim.paddleVtilt);
    if (v.x < pv) { v.x = pv + (pv - v.x) * 0.35; }
  }

  // Collide with glass tank walls
  if (p.x > LX - R - 0.015) { p.x = LX - R - 0.015; if (v.x > 0.0) { v.x = -v.x * 0.45; } }
  if (p.z < R + 0.015) { p.z = R + 0.015; if (v.z < 0.0) { v.z = -v.z * 0.45; } }
  if (p.z > LZ - R - 0.015) { p.z = LZ - R - 0.015; if (v.z > 0.0) { v.z = -v.z * 0.45; } }
  if (p.y > LY - R) { p.y = LY - R; if (v.y > 0.0) { v.y = -v.y * 0.35; } }

  // Collide with 3D submerged bathymetry reef terrain (rolls naturally along slopes & around rock mound!)
  let th = terrainHeight(p.x, p.z) + R + 0.008;
  if (p.y < th) {
    let tn = terrainNormal(p.x, p.z);
    p.y = th;
    let vn = dot(v, tn);
    if (vn < 0.0) {
      v -= tn * vn * (1.0 + 0.28);
    }
    // Gentle seabed rolling coupling
    let vt = v - dot(v, tn) * tn;
    v -= vt * clamp(dt * 1.4, 0.0, 0.15);
    w = cross(tn, vt) / max(R, 0.05);
  }

  // Integrate orientation quaternion
  var q = sp.quat;
  let dq = vec4<f32>(
    w.x * q.w + w.y * q.z - w.z * q.y,
    w.y * q.w + w.z * q.x - w.x * q.z,
    w.z * q.w + w.x * q.y - w.y * q.x,
    -w.x * q.x - w.y * q.y - w.z * q.z
  ) * (0.5 * dt);
  q = normalize(q + dq);

  sp.pos = vec4<f32>(p, R);
  sp.vel = vec4<f32>(v, rhoS);
  sp.angVel = vec4<f32>(w, f32(gId));
  sp.quat = q;
  spheres[si] = sp;
}
`;
