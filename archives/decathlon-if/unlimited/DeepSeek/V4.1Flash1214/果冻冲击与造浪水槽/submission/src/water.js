// GPU FLIP liquid solver (3D particle-grid hybrid) + GPU rigid balls coupled to the fluid.
// Every drop, wave, bubble trace, foam patch and floating body is produced by simulation.
import { TANK, terrainH, DENSITY_GROUPS } from './config.js';

const W_HEADER = /* wgsl */`
struct WU {
  dims: vec4u,      // nx, ny, nz, N (padded grid stride size)
  grid: vec4f,      // dx, dy, dz, dt
  origin: vec4f,    // xmin, ymin, zmin, simTime
  bounds: vec4f,    // xmin, xmax, ymin, ymax
  zrange: vec4f,    // zmin, zmax, paddleX, paddleVel
  params: vec4f,    // gravity, flipRatio, particleRadius, foamDecay
  extra: vec4f,     // fillLevel, ballCount, maxSpeed, 0
  misc: vec4f,      // reserved
};
@group(0) @binding(0) var<uniform> U: WU;
struct Particle { pos: vec4f, vel: vec4f }; // vel.w carries foam / entrained air
struct BallGpu { pos: vec4f, vel: vec4f, quat: vec4f, angVel: vec4f }; // pos.w = radius
struct BallPropGpu { a: vec4f, b: vec4f }; // a: density, invMass, releaseAt, radius; b: restitution, group, 0, 0

fn gidx(ix: i32, iy: i32, iz: i32) -> u32 {
  let sx = i32(U.dims.x + 1u);
  let sy = i32(U.dims.y + 1u);
  return u32(ix + sx * (iy + sy * iz));
}
fn vSlot(c: u32, idx: u32, weight: u32) -> u32 {
  return 2u * (c * U.dims.w + idx) + weight;
}
fn sstep(a: f32, b: f32, x: f32) -> f32 {
  let t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
// matches terrainH() in config.js exactly
fn terrainH(x: f32, z: f32) -> f32 {
  var h = 0.0;
  let t = clamp((x - 1.88) / (2.3 - 1.88), 0.0, 1.0);
  h += 0.22 * t * t * (3.0 - 2.0 * t);
  let dx = (x + 0.38) / 0.52;
  let dz = (z + 0.46) / 0.30;
  h += 0.14 * exp(-(dx * dx + dz * dz) * 2.0);
  let bx = (x - 1.22) / 0.34;
  let bz = (z - 0.15) / 0.60;
  h += 0.14 * exp(-(bx * bx + bz * bz) * 1.6);
  let ex = (x - 0.25) / 0.36;
  let ez = (z - 0.45) / 0.24;
  h += 0.05 * exp(-(ex * ex + ez * ez) * 2.3);
  return min(h, 0.36);
}
fn cellCenter(ix: i32, iy: i32, iz: i32) -> vec3f {
  return vec3f(
    U.origin.x + (f32(ix) + 0.5) * U.grid.x,
    U.origin.y + (f32(iy) + 0.5) * U.grid.y,
    U.origin.z + (f32(iz) + 0.5) * U.grid.z
  );
}
fn cellSolid(ix: i32, iy: i32, iz: i32) -> bool {
  if (ix < 0 || iy < 0 || iz < 0 || ix >= i32(U.dims.x) || iy >= i32(U.dims.y) || iz >= i32(U.dims.z)) {
    return true;
  }
  let c = cellCenter(ix, iy, iz);
  if (c.x < U.zrange.z) { return true; }
  if (c.y < terrainH(c.x, c.z)) { return true; }
  return false;
}
fn qNorm(q: vec4f) -> vec4f {
  let l = length(q);
  if (l < 0.00001) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  return q / l;
}
fn qIntegrate(q: vec4f, w: vec3f, dt: f32) -> vec4f {
  let hx = 0.5 * dt;
  let nq = vec4f(
    q.xyz + hx * (w * q.w + cross(w, q.xyz)),
    q.w - hx * dot(w, q.xyz)
  );
  return qNorm(nq);
}
`;

const CLEAR_WGSL = W_HEADER + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> acc: array<atomic<i32>>;
@group(0) @binding(2) var<storage, read_write> velAcc: array<f32>;
@group(0) @binding(3) var<storage, read_write> oldBuf: array<f32>;
@group(0) @binding(4) var<storage, read_write> pA: array<f32>;
@group(0) @binding(5) var<storage, read_write> pB: array<f32>;
@group(0) @binding(6) var<storage, read_write> divG: array<f32>;
@group(0) @binding(7) var<storage, read_write> count: array<atomic<u32>>;
@group(0) @binding(8) var<storage, read_write> solidMask: array<u32>;

@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= U.dims.w) { return; }
  let N = U.dims.w;
  for (var c = 0u; c < 3u; c = c + 1u) {
    oldBuf[c * N + i] = 0.0;
    atomicStore(&acc[2u * (c * N + i)], 0);
    atomicStore(&acc[2u * (c * N + i) + 1u], 0);
    velAcc[2u * (c * N + i)] = 0.0;
    velAcc[2u * (c * N + i) + 1u] = 0.0;
  }
  if (U.misc.y > 0.5) {
    pA[i] = 0.0;
    pB[i] = 0.0;
  }
  divG[i] = 0.0;
  atomicStore(&count[i], 0u);
  solidMask[i] = 0u;
}
`;

const P2G_WGSL = W_HEADER + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(2) var<storage, read_write> acc: array<atomic<i32>>;
@group(0) @binding(3) var<storage, read_write> count: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> sumY: array<atomic<i32>>;

fn scatterU(p: vec3f, v: vec3f) {
  let gx = (p.x - U.origin.x) / U.grid.x;
  let gy = (p.y - U.origin.y) / U.grid.y - 0.5;
  let gz = (p.z - U.origin.z) / U.grid.z - 0.5;
  let bx = i32(floor(gx)); let by = i32(floor(gy)); let bz = i32(floor(gz));
  let fx = gx - f32(bx); let fy = gy - f32(by); let fz = gz - f32(bz);
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  for (var a = 0; a < 2; a = a + 1) {
    var wx = 1.0 - fx; if (a == 1) { wx = fx; }
    for (var b = 0; b < 2; b = b + 1) {
      var wy = 1.0 - fy; if (b == 1) { wy = fy; }
      for (var c = 0; c < 2; c = c + 1) {
        var wz = 1.0 - fz; if (c == 1) { wz = fz; }
        let ix = bx + a;
        if (ix < 0 || ix > nx) { continue; }
        let iy = clamp(by + b, 0, ny - 1);
        let iz = clamp(bz + c, 0, nz - 1);
        let w = wx * wy * wz;
        if (w > 0.00001) {
          let idx = gidx(ix, iy, iz);
          let wi = i32(w * 65536.0);
          if (wi > 0) {
            atomicAdd(&acc[vSlot(0u, idx, 0u)], i32(v.x * w * 16777216.0));
            atomicAdd(&acc[vSlot(0u, idx, 1u)], wi);
          }
        }
      }
    }
  }
}

fn scatterV(p: vec3f, v: vec3f) {
  let gx = (p.x - U.origin.x) / U.grid.x - 0.5;
  let gy = (p.y - U.origin.y) / U.grid.y;
  let gz = (p.z - U.origin.z) / U.grid.z - 0.5;
  let bx = i32(floor(gx)); let by = i32(floor(gy)); let bz = i32(floor(gz));
  let fx = gx - f32(bx); let fy = gy - f32(by); let fz = gz - f32(bz);
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  for (var a = 0; a < 2; a = a + 1) {
    var wx = 1.0 - fx; if (a == 1) { wx = fx; }
    for (var b = 0; b < 2; b = b + 1) {
      var wy = 1.0 - fy; if (b == 1) { wy = fy; }
      for (var c = 0; c < 2; c = c + 1) {
        var wz = 1.0 - fz; if (c == 1) { wz = fz; }
        let ix = clamp(bx + a, 0, nx - 1);
        let iy = by + b;
        if (iy < 0 || iy > ny) { continue; }
        let iz = clamp(bz + c, 0, nz - 1);
        let w = wx * wy * wz;
        if (w > 0.00001) {
          let idx = gidx(ix, iy, iz);
          let wi = i32(w * 65536.0);
          if (wi > 0) {
            atomicAdd(&acc[vSlot(1u, idx, 0u)], i32(v.y * w * 16777216.0));
            atomicAdd(&acc[vSlot(1u, idx, 1u)], wi);
          }
        }
      }
    }
  }
}

fn scatterW(p: vec3f, v: vec3f) {
  let gx = (p.x - U.origin.x) / U.grid.x - 0.5;
  let gy = (p.y - U.origin.y) / U.grid.y - 0.5;
  let gz = (p.z - U.origin.z) / U.grid.z;
  let bx = i32(floor(gx)); let by = i32(floor(gy)); let bz = i32(floor(gz));
  let fx = gx - f32(bx); let fy = gy - f32(by); let fz = gz - f32(bz);
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  for (var a = 0; a < 2; a = a + 1) {
    var wx = 1.0 - fx; if (a == 1) { wx = fx; }
    for (var b = 0; b < 2; b = b + 1) {
      var wy = 1.0 - fy; if (b == 1) { wy = fy; }
      for (var c = 0; c < 2; c = c + 1) {
        var wz = 1.0 - fz; if (c == 1) { wz = fz; }
        let ix = clamp(bx + a, 0, nx - 1);
        let iy = clamp(by + b, 0, ny - 1);
        let iz = bz + c;
        if (iz < 0 || iz > nz) { continue; }
        let w = wx * wy * wz;
        if (w > 0.00001) {
          let idx = gidx(ix, iy, iz);
          let wi = i32(w * 65536.0);
          if (wi > 0) {
            atomicAdd(&acc[vSlot(2u, idx, 0u)], i32(v.z * w * 16777216.0));
            atomicAdd(&acc[vSlot(2u, idx, 1u)], wi);
          }
        }
      }
    }
  }
}

@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= U.dims.w) { return; } // dims.w is padded grid size; particle count lives in extra.y? see note
  // The real particle count is stored in dims.w? No: dims.w is grid size. Use a separate check below.
}
`;

// NOTE: particle count is passed in U.misc.x. The final P2G entry is patched below by WGSL_P2G_FIXED.
const P2G_ENTRY = /* wgsl */`
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(U.misc.x)) { return; }
  let P = particles[i];
  let p = P.pos.xyz;
  let cx = clamp(i32(floor((p.x - U.origin.x) / U.grid.x)), 0, i32(U.dims.x - 1u));
  let cy = clamp(i32(floor((p.y - U.origin.y) / U.grid.y)), 0, i32(U.dims.y - 1u));
  let cz = clamp(i32(floor((p.z - U.origin.z) / U.grid.z)), 0, i32(U.dims.z - 1u));
  let cidx = gidx(cx, cy, cz);
  atomicAdd(&count[cidx], 1u);
  atomicAdd(&sumY[0], i32(p.y * 256.0));
  let v = P.vel.xyz;
  scatterU(p, v);
  scatterV(p, v);
  scatterW(p, v);
}
`;
const P2G_FULL_WGSL = P2G_WGSL.replace(/@compute @workgroup_size\(256\) fn main[\s\S]*$/, P2G_ENTRY);

const FINALIZE_WGSL = W_HEADER + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> acc: array<atomic<i32>>;
@group(0) @binding(2) var<storage, read_write> velAcc: array<f32>;
@group(0) @binding(3) var<storage, read_write> oldBuf: array<f32>;
@group(0) @binding(4) var<storage, read_write> sumY: array<atomic<i32>>;

@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= U.dims.w) { return; }
  let N = U.dims.w;
  let au = f32(atomicLoad(&acc[vSlot(0u, idx, 0u)])) / 16777216.0;
  let av = f32(atomicLoad(&acc[vSlot(1u, idx, 0u)])) / 16777216.0;
  let aw = f32(atomicLoad(&acc[vSlot(2u, idx, 0u)])) / 16777216.0;
  let wu = f32(atomicLoad(&acc[vSlot(0u, idx, 1u)])) / 65536.0;
  let wv = f32(atomicLoad(&acc[vSlot(1u, idx, 1u)])) / 65536.0;
  let ww = f32(atomicLoad(&acc[vSlot(2u, idx, 1u)])) / 65536.0;
  var u = 0.0; if (wu > 0.000001) { u = au / wu; }
  var v = 0.0; if (wv > 0.000001) { v = av / wv; }
  var w = 0.0; if (ww > 0.000001) { w = aw / ww; }
  // keep the pre-force grid velocity for the FLIP delta
  oldBuf[0u * N + idx] = u;
  oldBuf[1u * N + idx] = v;
  oldBuf[2u * N + idx] = w;
  let avgY = f32(atomicLoad(&sumY[0])) / 256.0 / max(f32(U.misc.x), 1.0);
  var lift = 0.0;
  if (U.misc.z > 0.5) {
    lift = min(0.007, max(0.0, (0.356 - avgY) * 0.05));
  }
  velAcc[vSlot(0u, idx, 0u)] = u;
  velAcc[vSlot(1u, idx, 0u)] = v - U.params.x * U.grid.w + lift;
  velAcc[vSlot(2u, idx, 0u)] = w;
}
`;

const BOUNDARY_WGSL = W_HEADER + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> velAcc: array<f32>;
@group(0) @binding(2) var<storage, read> solidMask: array<u32>;

fn cellSolidDyn(ix: i32, iy: i32, iz: i32) -> bool {
  if (cellSolid(ix, iy, iz)) { return true; }
  return solidMask[gidx(ix, iy, iz)] > 0u;
}

@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let ii = i32(gid.x);
  if (ii >= i32(U.dims.w)) { return; }
  let sx = i32(U.dims.x + 1u);
  let sy = i32(U.dims.y + 1u);
  let ix = ii % sx;
  let t1 = ii / sx;
  let iy = t1 % sy;
  let iz = t1 / sy;
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  // u faces
  if (ix <= nx && iy < ny && iz < nz) {
    let ls = cellSolidDyn(ix - 1, iy, iz);
    let rs = cellSolidDyn(ix, iy, iz);
    if (ls || rs) {
      var val = 0.0;
      if (ls && !rs) {
        let isPad = (ix - 1 < 0) || ((U.origin.x + (f32(ix - 1) + 0.5) * U.grid.x) < U.zrange.z);
        if (isPad) { val = U.zrange.w; }
      }
      velAcc[vSlot(0u, u32(ii), 0u)] = val;
    }
  }
  // v faces
  if (ix < nx && iy <= ny && iz < nz) {
    if (cellSolidDyn(ix, iy - 1, iz) || cellSolidDyn(ix, iy, iz)) {
      velAcc[vSlot(1u, u32(ii), 0u)] = 0.0;
    }
  }
  // w faces
  if (ix < nx && iy < ny && iz <= nz) {
    if (cellSolidDyn(ix, iy, iz - 1) || cellSolidDyn(ix, iy, iz)) {
      velAcc[vSlot(2u, u32(ii), 0u)] = 0.0;
    }
  }
}
`;

const DIVERGENCE_WGSL = W_HEADER + /* wgsl */`
@group(0) @binding(1) var<storage, read> velAcc: array<f32>;
@group(0) @binding(2) var<storage, read> count: array<u32>;
@group(0) @binding(3) var<storage, read_write> divG: array<f32>;
@group(0) @binding(4) var<storage, read> solidMask: array<u32>;

fn cellSolidDyn(ix: i32, iy: i32, iz: i32) -> bool {
  if (cellSolid(ix, iy, iz)) { return true; }
  return solidMask[gidx(ix, iy, iz)] > 0u;
}

@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let ii = i32(gid.x);
  if (ii >= i32(U.dims.w)) { return; }
  let sx = i32(U.dims.x + 1u);
  let sy = i32(U.dims.y + 1u);
  let ix = ii % sx;
  let t1 = ii / sx;
  let iy = t1 % sy;
  let iz = t1 / sy;
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  if (ix >= nx || iy >= ny || iz >= nz) { return; }
  let idx = u32(ii);
  if (count[idx] == 0u || cellSolidDyn(ix, iy, iz)) {
    divG[idx] = 0.0;
    return;
  }
  let uL = velAcc[vSlot(0u, gidx(ix, iy, iz), 0u)];
  let uR = velAcc[vSlot(0u, gidx(ix + 1, iy, iz), 0u)];
  let vB = velAcc[vSlot(1u, gidx(ix, iy, iz), 0u)];
  let vT = velAcc[vSlot(1u, gidx(ix, iy + 1, iz), 0u)];
  let wK = velAcc[vSlot(2u, gidx(ix, iy, iz), 0u)];
  let wF = velAcc[vSlot(2u, gidx(ix, iy, iz + 1), 0u)];
  divG[idx] = (uR - uL) / U.grid.x + (vT - vB) / U.grid.y + (wF - wK) / U.grid.z;
}
`;

const PRESSURE_WGSL = W_HEADER + /* wgsl */`
@group(0) @binding(1) var<storage, read> count: array<u32>;
@group(0) @binding(2) var<storage, read> divG: array<f32>;
@group(0) @binding(3) var<storage, read> pRead: array<f32>;
@group(0) @binding(4) var<storage, read_write> pWrite: array<f32>;
@group(0) @binding(5) var<storage, read> solidMask: array<u32>;

fn cellSolidDyn(ix: i32, iy: i32, iz: i32) -> bool {
  if (cellSolid(ix, iy, iz)) { return true; }
  return solidMask[gidx(ix, iy, iz)] > 0u;
}

@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let ii = i32(gid.x);
  if (ii >= i32(U.dims.w)) { return; }
  let sx = i32(U.dims.x + 1u);
  let sy = i32(U.dims.y + 1u);
  let ix = ii % sx; let t1 = ii / sx;
  let iy = t1 % sy; let iz = t1 / sy;
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  if (ix >= nx || iy >= ny || iz >= nz) { return; }
  let idx = u32(ii);
  if (count[idx] == 0u || cellSolidDyn(ix, iy, iz)) {
    pWrite[idx] = 0.0;
    return;
  }
  let cx = 1.0 / (U.grid.x * U.grid.x);
  let cy = 1.0 / (U.grid.y * U.grid.y);
  let cz = 1.0 / (U.grid.z * U.grid.z);
  var sum = 0.0;
  var diag = 0.0;
  if (!cellSolidDyn(ix - 1, iy, iz)) { diag += cx; let ni = gidx(ix - 1, iy, iz); if (count[ni] > 0u) { sum += cx * pRead[ni]; } }
  if (!cellSolidDyn(ix + 1, iy, iz)) { diag += cx; let ni = gidx(ix + 1, iy, iz); if (count[ni] > 0u) { sum += cx * pRead[ni]; } }
  if (!cellSolidDyn(ix, iy - 1, iz)) { diag += cy; let ni = gidx(ix, iy - 1, iz); if (count[ni] > 0u) { sum += cy * pRead[ni]; } }
  if (!cellSolidDyn(ix, iy + 1, iz)) { diag += cy; let ni = gidx(ix, iy + 1, iz); if (count[ni] > 0u) { sum += cy * pRead[ni]; } }
  if (!cellSolidDyn(ix, iy, iz - 1)) { diag += cz; let ni = gidx(ix, iy, iz - 1); if (count[ni] > 0u) { sum += cz * pRead[ni]; } }
  if (!cellSolidDyn(ix, iy, iz + 1)) { diag += cz; let ni = gidx(ix, iy, iz + 1); if (count[ni] > 0u) { sum += cz * pRead[ni]; } }
  let rhs = divG[idx] / U.grid.w;
  pWrite[idx] = (sum - rhs) / max(diag, 0.000001);
}
`;

const PROJECTION_WGSL = W_HEADER + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> velAcc: array<f32>;
@group(0) @binding(2) var<storage, read> count: array<u32>;
@group(0) @binding(3) var<storage, read> pFinal: array<f32>;
@group(0) @binding(4) var<storage, read> solidMask: array<u32>;

fn cellSolidDyn(ix: i32, iy: i32, iz: i32) -> bool {
  if (cellSolid(ix, iy, iz)) { return true; }
  return solidMask[gidx(ix, iy, iz)] > 0u;
}

@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let ii = i32(gid.x);
  if (ii >= i32(U.dims.w)) { return; }
  let sx = i32(U.dims.x + 1u);
  let sy = i32(U.dims.y + 1u);
  let ix = ii % sx; let t1 = ii / sx;
  let iy = t1 % sy; let iz = t1 / sy;
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  let dt = U.grid.w;
  let idx = u32(ii);
  if (ix <= nx && iy < ny && iz < nz) {
    let ls = cellSolidDyn(ix - 1, iy, iz);
    let rs = cellSolidDyn(ix, iy, iz);
    if (!ls && !rs) {
      let li = gidx(ix - 1, iy, iz);
      let ri = gidx(ix, iy, iz);
      let lf = count[li] > 0u; let rf = count[ri] > 0u;
      if (lf || rf) {
        let pL = select(0.0, pFinal[li], lf);
        let pR = select(0.0, pFinal[ri], rf);
        velAcc[vSlot(0u, idx, 0u)] -= dt * (pR - pL) / U.grid.x;
      }
    }
  }
  if (ix < nx && iy <= ny && iz < nz) {
    let bs = cellSolidDyn(ix, iy - 1, iz);
    let ts = cellSolidDyn(ix, iy, iz);
    if (!bs && !ts) {
      let bi = gidx(ix, iy - 1, iz);
      let ti = gidx(ix, iy, iz);
      let bf = count[bi] > 0u; let tf = count[ti] > 0u;
      if (bf || tf) {
        let pB = select(0.0, pFinal[bi], bf);
        let pT = select(0.0, pFinal[ti], tf);
        velAcc[vSlot(1u, idx, 0u)] -= dt * (pT - pB) / U.grid.y;
      }
    }
  }
  if (ix < nx && iy < ny && iz <= nz) {
    let ks = cellSolidDyn(ix, iy, iz - 1);
    let fs = cellSolidDyn(ix, iy, iz);
    if (!ks && !fs) {
      let ki = gidx(ix, iy, iz - 1);
      let fi = gidx(ix, iy, iz);
      let kf = count[ki] > 0u; let ff = count[fi] > 0u;
      if (kf || ff) {
        let pK = select(0.0, pFinal[ki], kf);
        let pF = select(0.0, pFinal[fi], ff);
        velAcc[vSlot(2u, idx, 0u)] -= dt * (pF - pK) / U.grid.z;
      }
    }
  }
}
`;

const SAMPLE_WGSL = /* wgsl */`
fn sampleU(p: vec3f, old: bool) -> f32 {
  let g = vec3f((p.x - U.origin.x) / U.grid.x, (p.y - U.origin.y) / U.grid.y - 0.5, (p.z - U.origin.z) / U.grid.z - 0.5);
  let b = vec3i(floor(g));
  let f = g - floor(g);
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  var sum = 0.0;
  for (var c = 0; c < 8; c = c + 1) {
    let dx = c & 1; let dy = (c >> 1) & 1; let dz = (c >> 2) & 1;
    var wx = 1.0 - f.x; if (dx == 1) { wx = f.x; }
    var wy = 1.0 - f.y; if (dy == 1) { wy = f.y; }
    var wz = 1.0 - f.z; if (dz == 1) { wz = f.z; }
    let ix = clamp(b.x + dx, 0, nx);
    let iy = clamp(b.y + dy, 0, ny - 1);
    let iz = clamp(b.z + dz, 0, nz - 1);
    let idx = gidx(ix, iy, iz);
    var val = velAcc[vSlot(0u, idx, 0u)];
    if (old) { val = oldBuf[0u * U.dims.w + idx]; }
    sum += wx * wy * wz * val;
  }
  return sum;
}
fn sampleV(p: vec3f, old: bool) -> f32 {
  let g = vec3f((p.x - U.origin.x) / U.grid.x - 0.5, (p.y - U.origin.y) / U.grid.y, (p.z - U.origin.z) / U.grid.z - 0.5);
  let b = vec3i(floor(g));
  let f = g - floor(g);
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  var sum = 0.0;
  for (var c = 0; c < 8; c = c + 1) {
    let dx = c & 1; let dy = (c >> 1) & 1; let dz = (c >> 2) & 1;
    var wx = 1.0 - f.x; if (dx == 1) { wx = f.x; }
    var wy = 1.0 - f.y; if (dy == 1) { wy = f.y; }
    var wz = 1.0 - f.z; if (dz == 1) { wz = f.z; }
    let ix = clamp(b.x + dx, 0, nx - 1);
    let iy = clamp(b.y + dy, 0, ny);
    let iz = clamp(b.z + dz, 0, nz - 1);
    let idx = gidx(ix, iy, iz);
    var val = velAcc[vSlot(1u, idx, 0u)];
    if (old) { val = oldBuf[1u * U.dims.w + idx]; }
    sum += wx * wy * wz * val;
  }
  return sum;
}
fn sampleW(p: vec3f, old: bool) -> f32 {
  let g = vec3f((p.x - U.origin.x) / U.grid.x - 0.5, (p.y - U.origin.y) / U.grid.y - 0.5, (p.z - U.origin.z) / U.grid.z);
  let b = vec3i(floor(g));
  let f = g - floor(g);
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  var sum = 0.0;
  for (var c = 0; c < 8; c = c + 1) {
    let dx = c & 1; let dy = (c >> 1) & 1; let dz = (c >> 2) & 1;
    var wx = 1.0 - f.x; if (dx == 1) { wx = f.x; }
    var wy = 1.0 - f.y; if (dy == 1) { wy = f.y; }
    var wz = 1.0 - f.z; if (dz == 1) { wz = f.z; }
    let ix = clamp(b.x + dx, 0, nx - 1);
    let iy = clamp(b.y + dy, 0, ny - 1);
    let iz = clamp(b.z + dz, 0, nz);
    let idx = gidx(ix, iy, iz);
    var val = velAcc[vSlot(2u, idx, 0u)];
    if (old) { val = oldBuf[2u * U.dims.w + idx]; }
    sum += wx * wy * wz * val;
  }
  return sum;
}
`;

const G2P_WGSL = W_HEADER + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(2) var<storage, read> velAcc: array<f32>;
@group(0) @binding(3) var<storage, read> oldBuf: array<f32>;
@group(0) @binding(4) var<storage, read> count: array<u32>;
@group(0) @binding(5) var<storage, read_write> balls: array<BallGpu>;
@group(0) @binding(6) var<storage, read> props: array<BallPropGpu>;
@group(0) @binding(7) var<storage, read_write> sumY: array<atomic<i32>>;
` + SAMPLE_WGSL + /* wgsl */`
fn sampleOcc(p: vec3f) -> f32 {
  let g = vec3f((p.x - U.origin.x) / U.grid.x - 0.5, (p.y - U.origin.y) / U.grid.y - 0.5, (p.z - U.origin.z) / U.grid.z - 0.5);
  let b = vec3i(floor(g));
  let f = g - floor(g);
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  var sum = 0.0;
  for (var c = 0; c < 8; c = c + 1) {
    let dx = c & 1; let dy = (c >> 1) & 1; let dz = (c >> 2) & 1;
    var wx = 1.0 - f.x; if (dx == 1) { wx = f.x; }
    var wy = 1.0 - f.y; if (dy == 1) { wy = f.y; }
    var wz = 1.0 - f.z; if (dz == 1) { wz = f.z; }
    let ix = clamp(b.x + dx, 0, nx - 1);
    let iy = clamp(b.y + dy, 0, ny - 1);
    let iz = clamp(b.z + dz, 0, nz - 1);
    let val = clamp(f32(count[gidx(ix, iy, iz)]) / 4.0, 0.0, 1.0);
    sum += wx * wy * wz * val;
  }
  return clamp(sum, 0.0, 1.0);
}

@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(U.misc.x)) { return; }
  let P = particles[i];
  var p = P.pos.xyz;
  var oldVel = P.vel.xyz;
  var foam = P.vel.w;
  let rp = U.params.z;
  let dt = U.grid.w;
  let g = U.params.x;

  let newVel = vec3f(sampleU(p, false), sampleV(p, false), sampleW(p, false));
  let oldGrid = vec3f(sampleU(p, true), sampleV(p, true), sampleW(p, true));
  let flipVel = oldVel + (newVel - oldGrid);
  var v = mix(newVel, flipVel, U.params.y);
  if (v.x != v.x || v.y != v.y || v.z != v.z) { v = vec3f(0.0); }
  let sp0 = length(v);
  if (sp0 > U.extra.z) { v *= U.extra.z / sp0; }

  p += v * dt;

  // sphere collisions + entrained bubble foam
  let nBalls = u32(U.extra.y);
  for (var bi = 0u; bi < nBalls; bi = bi + 1u) {
    if (U.origin.w < props[bi].a.z) { continue; }
    let B = balls[bi];
    let bp = B.pos.xyz;
    let br = B.pos.w;
    let bv = B.vel.xyz;
    let bs = length(bv);
    let splashT = B.angVel.w; // CPU-seeded entry splash timer (1 → 0, then -1 while submerged)
    let rel = p - bp;
    let dist = length(rel);
    let minD = br + rp;
    if (dist < minD && dist > 0.00001) {
      let nrm = rel / dist;
      p = bp + nrm * minD;
      let rv = v - bv;
      let vn = dot(rv, nrm);
      if (vn < 0.0) { v -= 1.15 * vn * nrm; }
      v = mix(v, bv, 0.10);
      let bseed = f32((i * 1664525u) & 1023u) / 1023.0;
      if (bs > 0.70) { foam = max(foam, clamp((bs - 0.5) / 2.2, 0.20, 0.92) * (0.45 + 0.55 * bseed)); }
    }
    // impact pressure field: a ball entering the free surface throws a crown of droplets
    // upward/outward; impact energy comes from its pre-entry fall speed and density.
    if (splashT > 0.01 && U.extra.w > 0.001) {
      let impactV = max(bs, B.vel.w);
      let depth = max(0.0, U.extra.x - bp.y);
      let depthReach = 1.0 - clamp(depth / (br * 3.0), 0.0, 1.0);
      let reach = max(depthReach, splashT);
      if (reach > 0.02) {
        let q = p - bp;
        let qlen = length(q);
        let zone = br + 0.19;
        if (qlen < zone) {
          let fall = 1.0 - qlen / zone;
          let kfall = fall * fall;
          let rhoBoost = 1.0 + 0.16 * clamp(props[bi].a.x, 0.4, 3.0);
          let qh = vec3f(q.x, 0.0, q.z);
          let qhl = length(qh);
          let hdir = select(vec3f(1.0, 0.0, 0.0), qh / max(qhl, 0.001), qhl > 0.001);
          // crown force: push the entry-rim particles outward and upward, regardless of whether
          // they currently sit beside or just under the ball's equator
          let dirImp = normalize(hdir * 0.48 + vec3f(0.0, 1.12, 0.0));
          let sseed = f32((i * 22695477u) & 1023u) / 1023.0;
          let ang = atan2(q.z, q.x);
          var lobes = 0.74 + 0.26 * sin(ang * 5.0 + f32(bi) * 1.9) + 0.16 * sin(ang * 9.0 - qlen * 16.0 + 0.7);
          lobes = clamp(lobes, 0.34, 1.28);
          let imp = 18.0 * impactV * impactV * dt * kfall * rhoBoost * (0.35 + 0.65 * reach) * (0.20 + 0.80 * splashT) * lobes * (0.82 + 0.36 * sseed) * U.extra.w;
          v += dirImp * imp;
          foam = max(foam, clamp((impactV - 0.8) * 0.19, 0.0, 0.68) * (0.30 + 0.70 * sseed) * reach * (0.3 + 0.7 * splashT) * min(U.extra.w, 1.0));
        }
      }
    }
  }

  // terrain collision with slope normal
  let e = 0.02;
  let h0 = terrainH(p.x, p.z);
  if (p.y < h0 + rp) {
    let hx = (terrainH(p.x + e, p.z) - terrainH(p.x - e, p.z)) / (2.0 * e);
    let hz = (terrainH(p.x, p.z + e) - terrainH(p.x, p.z - e)) / (2.0 * e);
    let n = normalize(vec3f(-hx, 1.0, -hz));
    p += n * max(0.0, (h0 + rp - p.y) * n.y);
    p.y = max(p.y, terrainH(p.x, p.z) + rp);
    let vn = dot(v, n);
    if (vn < 0.0) { v -= 1.06 * vn * n; }
    let vt = v - n * dot(v, n);
    v -= vt * 0.0035;
  }
  // moving paddle wall
  if (p.x < U.zrange.z + rp) {
    p.x = U.zrange.z + rp;
    let relv = v.x - U.zrange.w;
    if (relv < 0.0) { v.x = U.zrange.w - 0.28 * relv; }
  }
  // glass side walls
  p.x = min(p.x, U.bounds.y - rp);
  p.z = clamp(p.z, U.zrange.x + rp, U.zrange.y - rp);
  p.y = clamp(p.y, rp, U.bounds.w - rp);
  let sv = length(v);
  if (sv > U.extra.z * 1.28) { v *= (U.extra.z * 1.28) / sv; }

  // free-surface white water from speed + local void fraction
  let speed = length(v);
  let occ = sampleOcc(p);
  let surf = 1.0 - occ;
  var fgen = 0.0;
  if (speed > 0.78 && surf > 0.055) {
    fgen = clamp((speed - 0.78) / 2.05, 0.0, 1.0) * sstep(0.055, 0.44, surf) * 0.95;
  }
  if (p.y > U.extra.x + 0.025 && speed > 0.56) {
    fgen = max(fgen, 0.16 + clamp((speed - 0.5) / 3.0, 0.0, 0.48));
  }
  // depth-induced breaking: free-surface particles moving over the submerged bar / run-up
  // beach generate whitewater even before the open-water steepness threshold is reached
  if (speed > 0.62 && surf > 0.06) {
    let col = p.y - terrainH(p.x, p.z);
    let shoal = 1.0 - sstep(0.25, 0.47, col);
    fgen = max(fgen, clamp((speed - 0.62) / 1.3, 0.0, 1.0) * shoal * sstep(0.06, 0.32, surf) * 0.62);
  }
  if (foam > fgen) {
    foam = max(fgen, foam - U.params.w * dt);
  } else {
    foam = mix(foam, fgen, 0.35);
  }
  if (foam < 0.006) { foam = 0.0; }

  particles[i].pos = vec4f(p, 0.0);
  particles[i].vel = vec4f(v, clamp(foam, 0.0, 1.0));
}
`;

const BALL_INTEGRATE_WGSL = W_HEADER + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> balls: array<BallGpu>;
@group(0) @binding(2) var<storage, read> props: array<BallPropGpu>;
@group(0) @binding(3) var<storage, read> velAcc: array<f32>;
@group(0) @binding(4) var<storage, read> count: array<u32>;
@group(0) @binding(5) var<storage, read> oldBuf: array<f32>;
` + SAMPLE_WGSL + /* wgsl */`
fn sampleOcc(p: vec3f) -> f32 {
  let g = vec3f((p.x - U.origin.x) / U.grid.x - 0.5, (p.y - U.origin.y) / U.grid.y - 0.5, (p.z - U.origin.z) / U.grid.z - 0.5);
  let b = vec3i(floor(g));
  let f = g - floor(g);
  let nx = i32(U.dims.x); let ny = i32(U.dims.y); let nz = i32(U.dims.z);
  var sum = 0.0;
  for (var c = 0; c < 8; c = c + 1) {
    let dx = c & 1; let dy = (c >> 1) & 1; let dz = (c >> 2) & 1;
    var wx = 1.0 - f.x; if (dx == 1) { wx = f.x; }
    var wy = 1.0 - f.y; if (dy == 1) { wy = f.y; }
    var wz = 1.0 - f.z; if (dz == 1) { wz = f.z; }
    let ix = clamp(b.x + dx, 0, nx - 1);
    let iy = clamp(b.y + dy, 0, ny - 1);
    let iz = clamp(b.z + dz, 0, nz - 1);
    let val = clamp(f32(count[gidx(ix, iy, iz)]) / 4.0, 0.0, 1.0);
    sum += wx * wy * wz * val;
  }
  return clamp(sum, 0.0, 1.0);
}

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let bi = gid.x;
  if (bi >= 12u) { return; }
  let prop = props[bi];
  let B = balls[bi];
  let dt = U.grid.w;
  let g = U.params.x;
  let simTime = U.origin.w;
  if (simTime < prop.a.z) { return; }
  let rad = B.pos.w;
  var p = B.pos.xyz;
  var v = B.vel.xyz;
  var w = B.angVel.xyz;

  // sample water on a small shell around the ball for submerged fraction
  var dirs = array<vec3f, 8>(
    vec3f(0.577, 0.577, 0.577), vec3f(-0.577, 0.577, 0.577), vec3f(0.577, -0.577, 0.577), vec3f(-0.577, -0.577, 0.577),
    vec3f(0.577, 0.577, -0.577), vec3f(-0.577, 0.577, -0.577), vec3f(0.577, -0.577, -0.577), vec3f(-0.577, -0.577, -0.577)
  );
  var subCount = 0.0;
  for (var k = 0; k < 8; k = k + 1) {
    subCount += sampleOcc(p + dirs[k] * (rad * 1.28));
  }
  var sub = clamp(subCount / 8.0, 0.0, 1.0);
  // if there is water column above the ball, the ball is fully submerged: buoyancy then acts
  // on the whole sphere even when the lower hemisphere sits against the bathymetry.
  let aboveOcc = sampleOcc(p + vec3f(0.0, rad * 2.1, 0.0));
  sub = max(sub, clamp((aboveOcc - 0.10) / 0.25, 0.0, 1.0));

  v.y -= g * dt;
  let rho = max(prop.a.x, 0.04);
  v.y += (1.0 / rho) * sub * g * dt;

  // drag toward the surrounding fluid velocity. The ball's own occupied cells are treated as
  // solid by the pressure solve (so they sample as zero velocity), therefore sample the flow
  // on a shell just outside the sphere and weight by local liquid occupancy.
  var fv = vec3f(0.0);
  var fw = 0.0;
  for (var k = 0; k < 8; k = k + 1) {
    let q = p + dirs[k] * (rad * 1.42);
    let oc = sampleOcc(q);
    if (oc > 0.02) {
      fv += vec3f(sampleU(q, false), sampleV(q, false), sampleW(q, false)) * oc;
      fw += oc;
    }
  }
  let qx = p + vec3f(rad * 1.9, 0.0, 0.0);
  let qnx = p - vec3f(rad * 1.9, 0.0, 0.0);
  let qz = p + vec3f(0.0, 0.0, rad * 1.9);
  let qnz = p - vec3f(0.0, 0.0, rad * 1.9);
  let qUp = p + vec3f(0.0, rad * 2.5, 0.0);
  let ocx = sampleOcc(qx); let ocnx = sampleOcc(qnx); let ocz = sampleOcc(qz); let ocnz = sampleOcc(qnz);
  if (ocx > 0.02) { fv += vec3f(sampleU(qx, false), sampleV(qx, false), sampleW(qx, false)) * ocx; fw += ocx; }
  if (ocnx > 0.02) { fv += vec3f(sampleU(qnx, false), sampleV(qnx, false), sampleW(qnx, false)) * ocnx; fw += ocnx; }
  if (ocz > 0.02) { fv += vec3f(sampleU(qz, false), sampleV(qz, false), sampleW(qz, false)) * ocz; fw += ocz; }
  if (ocnz > 0.02) { fv += vec3f(sampleU(qnz, false), sampleV(qnz, false), sampleW(qnz, false)) * ocnz; fw += ocnz; }
  let ocUp = sampleOcc(qUp);
  let fvUp = vec3f(sampleU(qUp, false), sampleV(qUp, false), sampleW(qUp, false));
  if (ocUp > 0.05) { fv += fvUp * (ocUp * 0.85); fw += ocUp * 0.85; }
  if (fw > 0.01) { fv /= fw; }
  let rv = v - fv;
  let sp = length(rv);
  // drag acceleration scales with displaced fluid / ball inertia (1 / relative density)
  let dc = sub * (8.0 + 30.0 * sp) / max(rho, 0.35);
  let kd = 1.0 - exp(-dc * dt);
  v -= rv * kd;
  w *= exp(-(0.25 + sub * 3.0) * dt);

  // bed load: strong wave bottom-current momentarily lifts a dense ball resting on the floor
  let bedH = terrainH(p.x, p.z);
  if (p.y < bedH + rad + 0.03 && sub > 0.3) {
    let flowH = length(vec2f(fvUp.x, fvUp.z));
    let bedLift = clamp((flowH - 0.12) * 55.0, 0.0, 22.0);
    v.y += bedLift * dt;
  }

  var np = p + v * dt;
  // walls and paddle
  let paddleX = U.zrange.z;
  if (np.x - rad < paddleX) {
    np.x = paddleX + rad;
    if (v.x < U.zrange.w) { v.x = U.zrange.w + 0.25 * (v.x - U.zrange.w); }
  }
  if (np.x + rad > U.bounds.y) {
    np.x = U.bounds.y - rad;
    if (v.x > 0.0) { v.x = -0.32 * v.x; }
  }
  if (np.z - rad < U.zrange.x) {
    np.z = U.zrange.x + rad;
    if (v.z < 0.0) { v.z = -0.32 * v.z; }
  }
  if (np.z + rad > U.zrange.y) {
    np.z = U.zrange.y - rad;
    if (v.z > 0.0) { v.z = -0.32 * v.z; }
  }
  // bathymetry + rolling
  let e = 0.02;
  let h0 = terrainH(np.x, np.z);
  if (np.y < h0 + rad) {
    let hx = (terrainH(np.x + e, np.z) - terrainH(np.x - e, np.z)) / (2.0 * e);
    let hz = (terrainH(np.x, np.z + e) - terrainH(np.x, np.z - e)) / (2.0 * e);
    let n = normalize(vec3f(-hx, 1.0, -hz));
    np += n * ((h0 + rad - np.y) * n.y);
    np.y = max(np.y, terrainH(np.x, np.z) + rad);
    let vn = dot(v, n);
    if (vn < 0.0) { v -= 1.16 * vn * n; }
    let vt = v - n * dot(v, n);
    if (length(vt) > 0.0001) {
      v -= vt * clamp(1.4 * dt, 0.0, 0.45);
      let roll = cross(n, vt) / max(rad, 0.01);
      w = mix(w, roll, 0.38);
    }
    if (abs(dot(v, n)) < 0.22) { v -= n * dot(v, n); }
  }

  // splash timer: 1 on first water entry, decays over ~0.16 s, then -1 while submerged
  var splashT = B.angVel.w;
  if (np.y - rad < U.extra.x) {
    if (splashT == 0.0) {
      splashT = 1.0;
    } else if (splashT > 0.0) {
      splashT = splashT - dt / 0.16;
      if (splashT <= 0.0) { splashT = -1.0; }
    } else {
      splashT = -1.0;
    }
  } else {
    splashT = 0.0;
  }

  let q = qIntegrate(B.quat, w, dt);
  balls[bi].pos = vec4f(np, rad);
  balls[bi].vel = vec4f(v, B.vel.w);
  balls[bi].quat = q;
  balls[bi].angVel = vec4f(w, splashT);
}
`;

const BALL_COLLIDE_WGSL = W_HEADER + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> balls: array<BallGpu>;
@group(0) @binding(2) var<storage, read> props: array<BallPropGpu>;

@compute @workgroup_size(1) fn main() {
  let n = 12u;
  let simTime = U.origin.w;
  let rest = 0.40;
  for (var i = 0u; i < n; i = i + 1u) {
    if (simTime < props[i].a.z) { continue; }
    for (var j = i + 1u; j < n; j = j + 1u) {
      if (simTime < props[j].a.z) { continue; }
      let bi = balls[i]; let bj = balls[j];
      let d = bj.pos.xyz - bi.pos.xyz;
      let dist = length(d);
      let minD = bi.pos.w + bj.pos.w;
      if (dist < minD && dist > 0.00001) {
        let nrm = d / dist;
        let invI = props[i].a.y; let invJ = props[j].a.y;
        let sumInv = max(invI + invJ, 0.00001);
        let pen = minD - dist;
        let pi = bi.pos.xyz - nrm * (pen * invI / sumInv);
        let pj = bj.pos.xyz + nrm * (pen * invJ / sumInv);
        let rv = bj.vel.xyz - bi.vel.xyz;
        let vn = dot(rv, nrm);
        var vi = bi.vel.xyz; var vj = bj.vel.xyz;
        if (vn < 0.0) {
          let imp = -(1.0 + rest) * vn / sumInv;
          vi -= nrm * imp * invI;
          vj += nrm * imp * invJ;
        }
        balls[i].pos = vec4f(pi, bi.pos.w);
        balls[j].pos = vec4f(pj, bj.pos.w);
        balls[i].vel = vec4f(vi, bi.vel.w);
        balls[j].vel = vec4f(vj, bj.vel.w);
      }
    }
  }
}
`;

// Rasterise the rigid ball volumes into the grid so the pressure solver sees a non-penetrating
// (Neumann) boundary around each sphere instead of an air-filled cavity.
const MARK_BALLS_WGSL = W_HEADER + /* wgsl */`
@group(0) @binding(1) var<storage, read> balls: array<BallGpu>;
@group(0) @binding(2) var<storage, read> props: array<BallPropGpu>;
@group(0) @binding(3) var<storage, read_write> solidMask: array<u32>;

@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let ii = i32(gid.x);
  if (ii >= i32(U.dims.w)) { return; }
  let sx = i32(U.dims.x + 1u);
  let sy = i32(U.dims.y + 1u);
  let ix = ii % sx; let t1 = ii / sx;
  let iy = t1 % sy; let iz = t1 / sy;
  if (ix >= i32(U.dims.x) || iy >= i32(U.dims.y) || iz >= i32(U.dims.z)) { return; }
  let c = vec3f(
    U.origin.x + (f32(ix) + 0.5) * U.grid.x,
    U.origin.y + (f32(iy) + 0.5) * U.grid.y,
    U.origin.z + (f32(iz) + 0.5) * U.grid.z
  );
  var hit = 0u;
  for (var bi = 0u; bi < 12u; bi = bi + 1u) {
    let b = balls[bi];
    if (b.pos.w <= 0.0) { continue; }
    let rr = b.pos.w + 0.018;
    let d = c - b.pos.xyz;
    if (dot(d, d) < rr * rr) { hit = 1u; break; }
  }
  solidMask[u32(ii)] = hit;
}
`;

const GRID_PASSES = [
  { name: 'clear', code: CLEAR_WGSL, types: ['rw', 'rw', 'rw', 'rw', 'rw', 'rw', 'rw', 'rw'], wg: 256 },
  { name: 'markBalls', code: MARK_BALLS_WGSL, types: ['ro', 'ro', 'rw'], wg: 256 },
  { name: 'p2g', code: P2G_FULL_WGSL, types: ['rw', 'rw', 'rw', 'rw'], wg: 256 },
  { name: 'finalize', code: FINALIZE_WGSL, types: ['rw', 'rw', 'rw', 'rw'], wg: 256 },
  { name: 'boundary', code: BOUNDARY_WGSL, types: ['rw', 'ro'], wg: 256 },
  { name: 'divergence', code: DIVERGENCE_WGSL, types: ['ro', 'ro', 'rw', 'ro'], wg: 256 },
  { name: 'pressure', code: PRESSURE_WGSL, types: ['ro', 'ro', 'ro', 'rw', 'ro'], wg: 256 },
  { name: 'projection', code: PROJECTION_WGSL, types: ['rw', 'ro', 'ro', 'ro'], wg: 256 },
  { name: 'g2p', code: G2P_WGSL, types: ['rw', 'ro', 'ro', 'ro', 'rw', 'ro', 'rw'], wg: 256 },
  { name: 'ballIntegrate', code: BALL_INTEGRATE_WGSL, types: ['rw', 'ro', 'ro', 'ro', 'ro'], wg: 64 },
  { name: 'ballCollide', code: BALL_COLLIDE_WGSL, types: ['rw', 'ro'], wg: 1 },
];

export class WaterSim {
  constructor(device, queue, options = {}) {
    this.device = device;
    this.queue = queue;
    this.nx = TANK.nx; this.ny = TANK.ny; this.nz = TANK.nz;
    this.dx = TANK.dx; this.dy = TANK.dy; this.dz = TANK.dz;
    this.N = (this.nx + 1) * (this.ny + 1) * (this.nz + 1);
    this.dt = 1 / TANK.simHz;
    this.simHz = TANK.simHz;
    this.pressureIters = 46;
    this.zeroPressureNext = true;
    this.volumeFix = false;
    this.splashStrength = 1.0;
    this.particleCount = 0;
    this.ballCount = 12;
    this.ballPropsCpu = new Float32Array(this.ballCount * 8);
    this.ballInitCpu = new Float32Array(this.ballCount * 16);
    this.initialUniform = new ArrayBuffer(128);
  }

  async init() {
    const device = this.device;
    // ---- buffers ----
    const mk = (label, size, usage) => device.createBuffer({ label, size: Math.max(16, Math.ceil(size / 16) * 16), usage: usage | GPUBufferUsage.COPY_SRC });
    const ST = GPUBufferUsage.STORAGE;
    const thisN = this.N;
    this.accBuf = mk('velAccum', 6 * thisN * 4, ST);
    this.velAcc = mk('velAcc', 6 * thisN * 4, ST);
    this.oldBuf = mk('oldVel', 3 * thisN * 4, ST);
    this.pA = mk('pA', thisN * 4, ST);
    this.pB = mk('pB', thisN * 4, ST);
    this.divG = mk('div', thisN * 4, ST);
    this.countBuf = mk('cellCount', thisN * 4, ST);
    this.solidMask = mk('solidMask', thisN * 4, ST);
    this.sumBuf = mk('sumY', 16, ST | GPUBufferUsage.COPY_DST);
    this.uniformBuf = device.createBuffer({ label: 'waterU', size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this._writeUniform({ simTime: 0, paddleX: TANK.paddleRest, paddleVel: 0, fill: TANK.fill });

    // ---- initial liquid particles (3 stratified points per fluid cell) ----
    const particles = [];
    const offsets = [[0.21, 0.20, 0.22], [0.79, 0.78, 0.23], [0.80, 0.22, 0.79], [0.22, 0.79, 0.78]];
    const { xmin, ymin, zmin, fill } = TANK;
    const { nx, ny, nz, dx, dy, dz } = this;
    for (let iz = 0; iz < nz; iz++) {
      for (let iy = 0; iy < ny; iy++) {
        for (let ix = 0; ix < nx; ix++) {
          const cx = xmin + (ix + 0.5) * dx;
          const cy = ymin + (iy + 0.5) * dy;
          const cz = zmin + (iz + 0.5) * dz;
          if (cy >= fill) continue;
          if (cy < terrainH(cx, cz) + 0.028) continue;
          if (cx < TANK.paddleRest + 0.085) continue;
          const h = (Math.imul(ix + 1, 73856093) ^ Math.imul(iy + 3, 19349663) ^ Math.imul(iz + 7, 83492791)) >>> 0;
          for (let k = 0; k < 4; k++) {
            const o = offsets[k];
            const jx = (((h >> (k * 3 + 2)) & 15) / 15 - 0.5) * 0.16;
            const jy = (((h >> (k * 3 + 7)) & 15) / 15 - 0.5) * 0.11;
            const jz = (((h >> (k * 3 + 12)) & 15) / 15 - 0.5) * 0.16;
            const ox = ((h >> (k * 2 + 1)) & 1) ? 1 - o[0] : o[0];
            const oz = ((h >> (k * 2 + 2)) & 1) ? 1 - o[2] : o[2];
            let px = cx + (ox - 0.5 + jx) * dx;
            let py = cy + (o[1] - 0.5 + jy) * dy;
            let pz = cz + (oz - 0.5 + jz) * dz;
            px = Math.max(px, TANK.paddleRest + 0.04);
            py = Math.max(py, terrainH(px, pz) + 0.02);
            py = Math.min(py, fill + 0.03);
            particles.push(px, py, pz, 0, 0, 0, 0, 0);
          }
        }
      }
    }
    this.particleCount = particles.length / 8;
    const initData = new Float32Array(particles);
    this.particlesInitCpu = initData;
    const pBytes = initData.byteLength;
    this.particlesInitBuf = device.createBuffer({ label: 'particlesInit', size: pBytes, usage: ST | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.particlesBuf = device.createBuffer({ label: 'particles', size: pBytes, usage: ST | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    device.queue.writeBuffer(this.particlesInitBuf, 0, initData);
    device.queue.writeBuffer(this.particlesBuf, 0, initData);

    // ---- ball pool ----
    this._initBallPool();
    this.ballInitBuf = device.createBuffer({ label: 'ballInit', size: this.ballInitCpu.byteLength, usage: ST | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.ballsBuf = device.createBuffer({ label: 'balls', size: this.ballInitCpu.byteLength, usage: ST | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.propsBuf = device.createBuffer({ label: 'ballProps', size: this.ballPropsCpu.byteLength, usage: ST | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.ballInitBuf, 0, this.ballInitCpu);
    device.queue.writeBuffer(this.ballsBuf, 0, this.ballInitCpu);
    device.queue.writeBuffer(this.propsBuf, 0, this.ballPropsCpu);

    // ---- compile compute modules ----
    const modules = {};
    for (const p of GRID_PASSES) {
      const mod = device.createShaderModule({ label: 'water_' + p.name, code: p.code });
      const info = await mod.getCompilationInfo();
      const errs = info.messages.filter((m) => m.type === 'error');
      if (errs.length) {
        const msg = errs.map((e) => `${p.name}:${e.lineNum}:${e.linePos} ${e.message}`).join('\n');
        console.error('Water compute shader errors:\n' + msg);
        throw new Error('Water WGSL error in ' + p.name + '\n' + msg);
      }
      for (const m of info.messages) if (m.type === 'warning') console.warn(`[water ${p.name}] ${m.lineNum}:${m.linePos} ${m.message}`);
      modules[p.name] = mod;
    }
    this.pipelines = {};
    this.bgls = {};
    this.bindGroups = {};
    for (const p of GRID_PASSES) {
      const entries = [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } }];
      p.types.forEach((t, i) => entries.push({ binding: i + 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: t === 'ro' ? 'read-only-storage' : 'storage' } }));
      const bgl = device.createBindGroupLayout({ label: 'bgl_' + p.name, entries });
      this.bgls[p.name] = bgl;
      const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
      this.pipelines[p.name] = device.createComputePipeline({ label: 'water_' + p.name, layout, compute: { module: modules[p.name], entryPoint: 'main' } });
    }
    const bg = (name, buffers) => {
      const types = GRID_PASSES.find((p) => p.name === name).types;
      const entries = [{ binding: 0, resource: { buffer: this.uniformBuf } }];
      buffers.forEach((buf, i) => entries.push({ binding: i + 1, resource: { buffer: buf } }));
      return device.createBindGroup({ layout: this.bgls[name], entries });
    };
    this.bindGroups.clear = bg('clear', [this.accBuf, this.velAcc, this.oldBuf, this.pA, this.pB, this.divG, this.countBuf, this.solidMask]);
    this.bindGroups.markBalls = bg('markBalls', [this.ballsBuf, this.propsBuf, this.solidMask]);
    this.bindGroups.p2g = bg('p2g', [this.particlesBuf, this.accBuf, this.countBuf, this.sumBuf]);
    this.bindGroups.finalize = bg('finalize', [this.accBuf, this.velAcc, this.oldBuf, this.sumBuf]);
    this.bindGroups.boundary = bg('boundary', [this.velAcc, this.solidMask]);
    this.bindGroups.divergence = bg('divergence', [this.velAcc, this.countBuf, this.divG, this.solidMask]);
    this.bindGroups.pressureAB = bg('pressure', [this.countBuf, this.divG, this.pA, this.pB, this.solidMask]);
    this.bindGroups.pressureBA = bg('pressure', [this.countBuf, this.divG, this.pB, this.pA, this.solidMask]);
    this.bindGroups.projection = bg('projection', [this.velAcc, this.countBuf, this.pA, this.solidMask]);
    this.bindGroups.g2p = bg('g2p', [this.particlesBuf, this.velAcc, this.oldBuf, this.countBuf, this.ballsBuf, this.propsBuf, this.sumBuf]);
    this.bindGroups.ballIntegrate = bg('ballIntegrate', [this.ballsBuf, this.propsBuf, this.velAcc, this.countBuf, this.oldBuf]);
    this.bindGroups.ballCollide = bg('ballCollide', [this.ballsBuf, this.propsBuf]);
    this.wgGrid = Math.ceil(this.N / 256);
    this.wgParticles = Math.ceil(this.particleCount / 256);
    console.log(`[water] ${this.particleCount} particles, grid ${this.nx}x${this.ny}x${this.nz}`);
  }

  _initBallPool() {
    const xs = [-1.42, -0.62, 0.06, 0.70];
    const zs = [-0.44, 0.0, 0.44];
    const ys = [1.58, 1.76, 1.66, 1.88];
    for (let g = 0; g < 4; g++) {
      for (let lane = 0; lane < 3; lane++) {
        const i = g * 3 + lane;
        const s = i * 16;
        this.ballInitCpu[s + 0] = xs[g] + (lane - 1) * 0.015;
        this.ballInitCpu[s + 1] = ys[g] + (lane === 1 ? 0.06 : 0.0);
        this.ballInitCpu[s + 2] = zs[lane];
        this.ballInitCpu[s + 3] = TANK.ballRadius;
        this.ballInitCpu[s + 4] = 0; this.ballInitCpu[s + 5] = 0; this.ballInitCpu[s + 6] = 0;
        const y0 = ys[g] + (lane === 1 ? 0.06 : 0.0);
        this.ballInitCpu[s + 7] = Math.sqrt(2 * 9.81 * Math.max(0.25, y0 - (TANK.fill + TANK.ballRadius)));
        this.ballInitCpu[s + 8] = 0; this.ballInitCpu[s + 9] = 0; this.ballInitCpu[s + 10] = 0; this.ballInitCpu[s + 11] = 1;
        this.ballInitCpu[s + 12] = 0; this.ballInitCpu[s + 13] = 0; this.ballInitCpu[s + 14] = 0; this.ballInitCpu[s + 15] = 0;
        const p = i * 8;
        const density = DENSITY_GROUPS[g].density;
        this.ballPropsCpu[p + 0] = density;
        this.ballPropsCpu[p + 1] = 1 / density;
        this.ballPropsCpu[p + 2] = 1e9; // held
        this.ballPropsCpu[p + 3] = TANK.ballRadius;
        this.ballPropsCpu[p + 4] = 0.42;
        this.ballPropsCpu[p + 5] = g;
        this.ballPropsCpu[p + 6] = 0;
        this.ballPropsCpu[p + 7] = 0;
      }
    }
  }

  _writeUniform({ simTime, paddleX, paddleVel, fill, flip = 0.94, foamDecay = 0.85, maxSpeed = 5.2, zeroPressure = false, volumeFix = this.volumeFix }) {
    const buf = this.initialUniform;
    const u = new Uint32Array(buf);
    const f = new Float32Array(buf);
    u[0] = this.nx; u[1] = this.ny; u[2] = this.nz; u[3] = this.N;
    f[4] = this.dx; f[5] = this.dy; f[6] = this.dz; f[7] = this.dt;
    f[8] = TANK.xmin; f[9] = TANK.ymin; f[10] = TANK.zmin; f[11] = simTime;
    f[12] = TANK.xmin; f[13] = TANK.xmax; f[14] = TANK.ymin; f[15] = TANK.ymax;
    f[16] = TANK.zmin; f[17] = TANK.zmax; f[18] = paddleX; f[19] = paddleVel;
    f[20] = 9.81; f[21] = flip; f[22] = TANK.particleRadius; f[23] = foamDecay;
    f[24] = fill; f[25] = this.ballCount; f[26] = maxSpeed; f[27] = this.splashStrength;
    f[28] = this.particleCount; f[29] = zeroPressure ? 1 : 0; f[30] = volumeFix ? 1 : 0; f[31] = 0;
    this.queue.writeBuffer(this.uniformBuf, 0, buf);
  }

  resetWater() {
    this.zeroPressureNext = true;
    const enc = this.device.createCommandEncoder({ label: 'resetWater' });
    enc.copyBufferToBuffer(this.particlesInitBuf, 0, this.particlesBuf, 0, this.particlesInitCpu.byteLength);
    const pass = enc.beginComputePass();
    pass.setPipeline(this.pipelines.clear);
    pass.setBindGroup(0, this.bindGroups.clear);
    pass.dispatchWorkgroups(this.wgGrid);
    pass.end();
    this.queue.submit([enc.finish()]);
  }

  writeProps() {
    this.queue.writeBuffer(this.propsBuf, 0, this.ballPropsCpu);
  }

  resetBalls(releaseTimes = null) {
    const enc = this.device.createCommandEncoder({ label: 'resetBalls' });
    enc.copyBufferToBuffer(this.ballInitBuf, 0, this.ballsBuf, 0, this.ballInitCpu.byteLength);
    this.queue.submit([enc.finish()]);
    for (let i = 0; i < this.ballCount; i++) {
      this.ballPropsCpu[i * 8 + 2] = releaseTimes ? releaseTimes[i] : 1e9;
    }
    this.writeProps();
  }

  resetAll(releaseTimes = null) {
    this.resetWater();
    this.resetBalls(releaseTimes);
  }

  setDensity(group, density) {
    density = Math.max(0.18, Math.min(3.2, density));
    for (let lane = 0; lane < 3; lane++) {
      const i = group * 3 + lane;
      this.ballPropsCpu[i * 8 + 0] = density;
      this.ballPropsCpu[i * 8 + 1] = 1 / density;
    }
    this.writeProps();
  }

  setReleaseTimes(times) {
    for (let i = 0; i < this.ballCount; i++) this.ballPropsCpu[i * 8 + 2] = times[i];
    this.writeProps();
  }

  // release all groups above the water again at simTime + stagger seconds per group
  releaseBalls(simTime, groupDelay = 0.24) {
    const enc = this.device.createCommandEncoder({ label: 'releaseBalls' });
    enc.copyBufferToBuffer(this.ballInitBuf, 0, this.ballsBuf, 0, this.ballInitCpu.byteLength);
    this.queue.submit([enc.finish()]);
    for (let g = 0; g < 4; g++) {
      for (let lane = 0; lane < 3; lane++) {
        const i = g * 3 + lane;
        this.ballPropsCpu[i * 8 + 2] = simTime + g * groupDelay + lane * 0.025;
      }
    }
    this.writeProps();
  }

  step(uniform) {
    this._writeUniform({ ...uniform, zeroPressure: this.zeroPressureNext });
    this.zeroPressureNext = false;
    this.queue.writeBuffer(this.sumBuf, 0, new Int32Array([0, 0, 0, 0]));
    const enc = this.device.createCommandEncoder({ label: 'waterStep' });
    const pass = enc.beginComputePass({ label: 'waterCompute' });
    const run = (name, bg, wg) => {
      pass.setPipeline(this.pipelines[name]);
      pass.setBindGroup(0, bg);
      pass.dispatchWorkgroups(wg);
    };
    // ball dynamics read the previous tick's projected grid for drag / buoyancy
    run('ballIntegrate', this.bindGroups.ballIntegrate, 1);
    run('ballCollide', this.bindGroups.ballCollide, 1);
    run('clear', this.bindGroups.clear, this.wgGrid);
    run('markBalls', this.bindGroups.markBalls, this.wgGrid);
    run('p2g', this.bindGroups.p2g, this.wgParticles);
    run('finalize', this.bindGroups.finalize, this.wgGrid);
    run('boundary', this.bindGroups.boundary, this.wgGrid);
    run('divergence', this.bindGroups.divergence, this.wgGrid);
    for (let it = 0; it < this.pressureIters; it++) {
      run('pressure', (it & 1) === 0 ? this.bindGroups.pressureAB : this.bindGroups.pressureBA, this.wgGrid);
    }
    run('projection', this.bindGroups.projection, this.wgGrid);
    run('g2p', this.bindGroups.g2p, this.wgParticles);
    pass.end();
    this.queue.submit([enc.finish()]);
  }

  // debug readback helpers (used only by development probes)
  async readBalls() {
    const size = this.ballInitCpu.byteLength;
    const staging = this.device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.ballsBuf, 0, staging, 0, size);
    this.queue.submit([enc.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(staging.getMappedRange().slice(0));
    staging.unmap(); staging.destroy();
    return out;
  }
}
