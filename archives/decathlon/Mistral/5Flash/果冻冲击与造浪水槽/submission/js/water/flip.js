// FLIP fluid simulation on WebGPU compute shaders — MAC (staggered) grid edition.
// Face-centered velocities (u/v/w), cell-centered pressure with exact face fluxes,
// particle advection, two-way coupled rigid balls (GPU), piston wave maker,
// heightfield terrain, aeration (foam / bubbles / spray), surface nets extraction.
import { makeRNG } from '../engine/math.js';

export const TANK = { Lx: 4.8, Ly: 1.8, Lz: 1.8, waterLevel: 1.15 };
export const GRID = { NX: 96, NY: 36, NZ: 36 };
export const H = TANK.Lx / GRID.NX; // 0.05
export const PPC = 6;               // particles per cell target
export const MAX_BALLS = 48;

export function terrainH(x, z) {
  let h = 0;
  if (x > 3.6) h = (x - 3.6) * 0.32;
  const dx = x - 2.55, dz = z - 0.95;
  h += 0.20 * Math.exp(-(dx * dx + dz * dz) / 0.16);
  return h;
}

const COMMON_WGSL = /* wgsl */`
struct SimParams {
  dt: f32, time: f32, gravity: f32, flipRatio: f32,
  gridDim: vec4u,      // NX, NY, NZ, particleCount
  domain: vec4f,       // Lx, Ly, Lz, h
  water: vec4f,        // level, iso, ppc, aerationDecay
  paddle: vec4f,       // centerX, halfThick, topY, velocityX
  paddle2: vec4f,      // enabled, amplitude, freq, -
  misc: vec4f,         // ballCount, dragK, -, -
  misc2: vec4f,        // velScale, weightScale, -, -
};
@group(0) @binding(0) var<uniform> P: SimParams;

struct Accum { v: atomic<i32>, w: atomic<u32> };
struct Ball {
  pos: vec4f,    // xyz center, w radius
  vel: vec4f,    // xyz velocity, w density kg/m3
  color: vec4f,  // rgb, w state (0 off, 1 active, 2 held)
  params: vec4f, // x group, y mass, z roughness, w metalness
};

const FLUID: u32 = 1u;
const SOLID: u32 = 2u;

fn NX() -> i32 { return i32(P.gridDim.x); }
fn NY() -> i32 { return i32(P.gridDim.y); }
fn NZ() -> i32 { return i32(P.gridDim.z); }
fn cellIndex(i: i32, j: i32, k: i32) -> u32 {
  return u32(i + j * NX() + k * NX() * NY());
}
fn uIndex(i: i32, j: i32, k: i32) -> u32 {
  return u32(i + j * (NX() + 1) + k * (NX() + 1) * NY());
}
fn vIndex(i: i32, j: i32, k: i32) -> u32 {
  return u32(i + j * NX() + k * NX() * (NY() + 1));
}
fn wIndex(i: i32, j: i32, k: i32) -> u32 {
  return u32(i + j * NX() + k * NX() * NY());
}
fn inCell(i: i32, j: i32, k: i32) -> bool {
  return i >= 0 && j >= 0 && k >= 0 && i < NX() && j < NY() && k < NZ();
}
fn cellCenter(i: i32, j: i32, k: i32) -> vec3f {
  let h = P.domain.w;
  return vec3f((f32(i) + 0.5) * h, (f32(j) + 0.5) * h, (f32(k) + 0.5) * h);
}
fn terrainHeight(x: f32, z: f32) -> f32 {
  var h = 0.0;
  if (x > 3.6) { h = (x - 3.6) * 0.32; }
  let dx = x - 2.55; let dz = z - 0.95;
  h = h + 0.20 * exp(-(dx * dx + dz * dz) / 0.16);
  return h;
}
fn paddleMinX() -> f32 { return P.paddle.x - P.paddle.y; }
fn paddleMaxX() -> f32 { return P.paddle.x + P.paddle.y; }
fn insidePaddle(p: vec3f) -> bool {
  if (P.paddle2.x < 0.5) { return false; }
  return p.x > paddleMinX() && p.x < paddleMaxX() && p.y < P.paddle.z && p.y > 0.0;
}
`;

const flipWGSL = /* wgsl */`
${COMMON_WGSL}
@group(0) @binding(1) var<storage, read_write> accumU: array<Accum>;
@group(0) @binding(2) var<storage, read_write> accumV: array<Accum>;
@group(0) @binding(3) var<storage, read_write> accumW: array<Accum>;
@group(0) @binding(4) var<storage, read_write> uFace: array<vec4f>;  // x=vel, y=weight, z=oldVel, w=solidFlag
@group(0) @binding(5) var<storage, read_write> vFace: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> wFace: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> gridType: array<u32>;
@group(0) @binding(8) var<storage, read_write> pressure: array<f32>;
@group(0) @binding(9) var<storage, read_write> pressureTmp: array<f32>;
@group(0) @binding(10) var<storage, read_write> divergence: array<f32>;
@group(0) @binding(11) var<storage, read_write> partPos: array<vec4f>;   // xyz, w aeration
@group(0) @binding(12) var<storage, read_write> partVel: array<vec4f>;  // xyz, w seed
@group(0) @binding(13) var<storage, read_write> balls: array<Ball>;

// solid velocity at a world position (xyz vel, w = inside flag)
fn solidVelAt(p: vec3f) -> vec4f {
  if (p.y < terrainHeight(p.x, p.z)) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  if (insidePaddle(p)) { return vec4f(P.paddle.w, 0.0, 0.0, 1.0); }
  let nBalls = u32(P.misc.x);
  for (var bi = 0u; bi < nBalls; bi++) {
    let b = balls[bi];
    if (b.color.w != 1.0) { continue; }
    let d = p - b.pos.xyz;
    if (dot(d, d) < b.pos.w * b.pos.w) { return vec4f(b.vel.xyz, 1.0); }
  }
  return vec4f(0.0);
}

// ---- trilinear samplers on face grids ----
fn sampleU(pos: vec3f, old: bool) -> f32 {
  let h = P.domain.w;
  let c = vec3f(pos.x / h, pos.y / h - 0.5, pos.z / h - 0.5);
  let i0 = vec3i(floor(c));
  let f = c - vec3f(i0);
  var sum = 0.0; var wsum = 0.0;
  for (var dk = 0; dk < 2; dk++) {
    for (var dj = 0; dj < 2; dj++) {
      for (var di = 0; di < 2; di++) {
        let ii = i0.x + di; let jj = i0.y + dj; let kk = i0.z + dk;
        if (ii < 0 || jj < 0 || kk < 0 || ii > NX() || jj >= NY() || kk >= NZ()) { continue; }
        let w = (select(1.0 - f.x, f.x, di == 1)) * (select(1.0 - f.y, f.y, dj == 1)) * (select(1.0 - f.z, f.z, dk == 1));
        let fc = uFace[uIndex(ii, jj, kk)];
        sum = sum + w * select(fc.x, fc.z, old) * fc.y;
        wsum = wsum + w * fc.y;
      }
    }
  }
  return sum / max(wsum, 1e-6);
}
fn sampleV(pos: vec3f, old: bool) -> f32 {
  let h = P.domain.w;
  let c = vec3f(pos.x / h - 0.5, pos.y / h, pos.z / h - 0.5);
  let i0 = vec3i(floor(c));
  let f = c - vec3f(i0);
  var sum = 0.0; var wsum = 0.0;
  for (var dk = 0; dk < 2; dk++) {
    for (var dj = 0; dj < 2; dj++) {
      for (var di = 0; di < 2; di++) {
        let ii = i0.x + di; let jj = i0.y + dj; let kk = i0.z + dk;
        if (ii < 0 || jj < 0 || kk < 0 || ii >= NX() || jj > NY() || kk >= NZ()) { continue; }
        let w = (select(1.0 - f.x, f.x, di == 1)) * (select(1.0 - f.y, f.y, dj == 1)) * (select(1.0 - f.z, f.z, dk == 1));
        let fc = vFace[vIndex(ii, jj, kk)];
        sum = sum + w * select(fc.x, fc.z, old) * fc.y;
        wsum = wsum + w * fc.y;
      }
    }
  }
  return sum / max(wsum, 1e-6);
}
fn sampleW(pos: vec3f, old: bool) -> f32 {
  let h = P.domain.w;
  let c = vec3f(pos.x / h - 0.5, pos.y / h - 0.5, pos.z / h);
  let i0 = vec3i(floor(c));
  let f = c - vec3f(i0);
  var sum = 0.0; var wsum = 0.0;
  for (var dk = 0; dk < 2; dk++) {
    for (var dj = 0; dj < 2; dj++) {
      for (var di = 0; di < 2; di++) {
        let ii = i0.x + di; let jj = i0.y + dj; let kk = i0.z + dk;
        if (ii < 0 || jj < 0 || kk < 0 || ii >= NX() || jj >= NY() || kk > NZ()) { continue; }
        let w = (select(1.0 - f.x, f.x, di == 1)) * (select(1.0 - f.y, f.y, dj == 1)) * (select(1.0 - f.z, f.z, dk == 1));
        let fc = wFace[wIndex(ii, jj, kk)];
        sum = sum + w * select(fc.x, fc.z, old) * fc.y;
        wsum = wsum + w * fc.y;
      }
    }
  }
  return sum / max(wsum, 1e-6);
}
fn sampleVel(pos: vec3f, old: bool) -> vec3f {
  return vec3f(sampleU(pos, old), sampleV(pos, old), sampleW(pos, old));
}
fn sampleDensity(pos: vec3f) -> f32 {
  // average of nearby face weights ~= particles per cell
  let h = P.domain.w;
  let c = pos / h - vec3f(0.5);
  let i0 = vec3i(floor(c));
  let f = c - vec3f(i0);
  var sum = 0.0;
  for (var dk = 0; dk < 2; dk++) {
    for (var dj = 0; dj < 2; dj++) {
      for (var di = 0; di < 2; di++) {
        let ii = i0.x + di; let jj = i0.y + dj; let kk = i0.z + dk;
        if (!inCell(ii, jj, kk)) { continue; }
        let w = (select(1.0 - f.x, f.x, di == 1)) * (select(1.0 - f.y, f.y, dj == 1)) * (select(1.0 - f.z, f.z, dk == 1));
        let fw = (uFace[uIndex(ii, jj, kk)].y + uFace[uIndex(ii + 1, jj, kk)].y
                + vFace[vIndex(ii, jj, kk)].y + vFace[vIndex(ii, jj + 1, kk)].y
                + wFace[wIndex(ii, jj, kk)].y + wFace[wIndex(ii, jj, kk + 1)].y) / 6.0;
        sum = sum + w * fw;
      }
    }
  }
  return sum;
}

// ---------- clear ----------
@compute @workgroup_size(64)
fn clearGrid(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  let nU = u32((NX() + 1) * NY() * NZ());
  let nV = u32(NX() * (NY() + 1) * NZ());
  let nW = u32(NX() * NY() * (NZ() + 1));
  if (idx < nU) {
    atomicStore(&accumU[idx].v, 0); atomicStore(&accumU[idx].w, 0u);
    uFace[idx] = vec4f(0.0);
  }
  if (idx < nV) {
    atomicStore(&accumV[idx].v, 0); atomicStore(&accumV[idx].w, 0u);
    vFace[idx] = vec4f(0.0);
  }
  if (idx < nW) {
    atomicStore(&accumW[idx].v, 0); atomicStore(&accumW[idx].w, 0u);
    wFace[idx] = vec4f(0.0);
  }
  let nC = u32(NX() * NY() * NZ());
  if (idx < nC) {
    gridType[idx] = 0u;
    divergence[idx] = 0.0;
  }
  // pressure intentionally NOT cleared (warm start)
}

// ---------- ball simulation (single thread) ----------
@compute @workgroup_size(1)
fn ballSim() {
  let dt = P.dt;
  let g = P.gravity;
  let nBalls = u32(P.misc.x);
  for (var bi = 0u; bi < nBalls; bi++) {
    var b = balls[bi];
    if (b.color.w < 0.5) { continue; }
    if (b.color.w > 1.5) { continue; }  // held
    var pos = b.pos.xyz;
    var vel = b.vel.xyz;
    let r = b.pos.w;
    let rho = max(b.vel.w, 50.0);
    vel.y = vel.y - g * dt;
    // buoyancy & drag sampled on the ball surface (outside the solid volume)
    let ppc = P.water.z;
    var submerged = 0.0;
    var fv = vec3f(0.0);
    var dirs = array<vec3f, 6>(vec3f(1.0, 0.0, 0.0), vec3f(-1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0),
                               vec3f(0.0, -1.0, 0.0), vec3f(0.0, 0.0, 1.0), vec3f(0.0, 0.0, -1.0));
    for (var di = 0; di < 6; di++) {
      let sp = pos + dirs[di] * (r * 1.25);
      submerged = submerged + clamp(sampleDensity(sp) / ppc, 0.0, 1.0);
      fv = fv + sampleVel(sp, false);
    }
    submerged = submerged / 6.0;
    fv = fv / 6.0;
    vel.y = vel.y + submerged * (1000.0 / rho) * g * dt;
    let vRel = vel - fv;
    let speed = length(vRel);
    let dragAmt = clamp(P.misc.y * submerged * dt * (0.6 + speed * 0.8), 0.0, 0.9);
    vel = vel - vRel * dragAmt;
    pos = pos + vel * dt;
    let Lx = P.domain.x; let Ly = P.domain.y; let Lz = P.domain.z;
    if (pos.x - r < 0.0) { pos.x = r; vel.x = abs(vel.x) * 0.3; }
    if (pos.x + r > Lx) { pos.x = Lx - r; vel.x = -abs(vel.x) * 0.3; }
    if (pos.z - r < 0.0) { pos.z = r; vel.z = abs(vel.z) * 0.3; }
    if (pos.z + r > Lz) { pos.z = Lz - r; vel.z = -abs(vel.z) * 0.3; }
    if (pos.y - r < 0.0) { pos.y = r; vel.y = abs(vel.y) * 0.25; vel.x = vel.x * 0.9; vel.z = vel.z * 0.9; }
    if (pos.y + r > Ly) { pos.y = Ly - r; vel.y = -abs(vel.y) * 0.2; }
    let th = terrainHeight(pos.x, pos.z);
    if (pos.y - r < th) {
      pos.y = th + r;
      if (vel.y < 0.0) { vel.y = -vel.y * 0.25; }
      vel.x = vel.x * 0.94; vel.z = vel.z * 0.94;
    }
    if (insidePaddle(pos)) {
      if (pos.x < P.paddle.x) { pos.x = paddleMinX() - r; vel.x = min(vel.x, P.paddle.w) - 0.5; }
      else { pos.x = paddleMaxX() + r; vel.x = max(vel.x, P.paddle.w) + 0.5; }
    }
    balls[bi].pos = vec4f(pos, r);
    balls[bi].vel = vec4f(vel, rho);
  }
  for (var i = 0u; i < nBalls; i++) {
    if (balls[i].color.w != 1.0) { continue; }
    for (var j = i + 1u; j < nBalls; j++) {
      if (balls[j].color.w != 1.0) { continue; }
      let d = balls[j].pos.xyz - balls[i].pos.xyz;
      let dist = length(d);
      let rsum = balls[i].pos.w + balls[j].pos.w;
      if (dist < rsum && dist > 1e-6) {
        let n = d / dist;
        let pen = rsum - dist;
        let mi = balls[i].params.y; let mj = balls[j].params.y;
        let wi = 1.0 / mi; let wj = 1.0 / mj;
        let ws = wi + wj;
        balls[i].pos = vec4f(balls[i].pos.xyz - n * pen * (wi / ws), balls[i].pos.w);
        balls[j].pos = vec4f(balls[j].pos.xyz + n * pen * (wj / ws), balls[j].pos.w);
        let rv = balls[j].vel.xyz - balls[i].vel.xyz;
        let vn = dot(rv, n);
        if (vn < 0.0) {
          let e = 0.35;
          let imp = -(1.0 + e) * vn / ws;
          balls[i].vel = vec4f(balls[i].vel.xyz - n * imp * wi, balls[i].vel.w);
          balls[j].vel = vec4f(balls[j].vel.xyz + n * imp * wj, balls[j].vel.w);
        }
      }
    }
  }
}

// ---------- particle to grid (faces + cell marking) ----------
@compute @workgroup_size(64)
fn p2g(@builtin(global_invocation_id) gid: vec3u) {
  let pi = gid.x;
  if (pi >= P.gridDim.w) { return; }
  let pos = partPos[pi].xyz;
  let vel = partVel[pi].xyz;
  let h = P.domain.w;
  let vs = P.misc2.x;
  let ws = P.misc2.y;
  // u faces
  {
    let c = vec3f(pos.x / h, pos.y / h - 0.5, pos.z / h - 0.5);
    let i0 = vec3i(floor(c));
    let f = c - vec3f(i0);
    for (var dk = 0; dk < 2; dk++) {
      for (var dj = 0; dj < 2; dj++) {
        for (var di = 0; di < 2; di++) {
          let ii = i0.x + di; let jj = i0.y + dj; let kk = i0.z + dk;
          if (ii < 0 || jj < 0 || kk < 0 || ii > NX() || jj >= NY() || kk >= NZ()) { continue; }
          let w = (select(1.0 - f.x, f.x, di == 1)) * (select(1.0 - f.y, f.y, dj == 1)) * (select(1.0 - f.z, f.z, dk == 1));
          if (w < 0.001) { continue; }
          let fi = uIndex(ii, jj, kk);
          atomicAdd(&accumU[fi].v, i32(vel.x * w * vs));
          atomicAdd(&accumU[fi].w, u32(w * ws));
        }
      }
    }
  }
  // v faces
  {
    let c = vec3f(pos.x / h - 0.5, pos.y / h, pos.z / h - 0.5);
    let i0 = vec3i(floor(c));
    let f = c - vec3f(i0);
    for (var dk = 0; dk < 2; dk++) {
      for (var dj = 0; dj < 2; dj++) {
        for (var di = 0; di < 2; di++) {
          let ii = i0.x + di; let jj = i0.y + dj; let kk = i0.z + dk;
          if (ii < 0 || jj < 0 || kk < 0 || ii >= NX() || jj > NY() || kk >= NZ()) { continue; }
          let w = (select(1.0 - f.x, f.x, di == 1)) * (select(1.0 - f.y, f.y, dj == 1)) * (select(1.0 - f.z, f.z, dk == 1));
          if (w < 0.001) { continue; }
          let fi = vIndex(ii, jj, kk);
          atomicAdd(&accumV[fi].v, i32(vel.y * w * vs));
          atomicAdd(&accumV[fi].w, u32(w * ws));
        }
      }
    }
  }
  // w faces
  {
    let c = vec3f(pos.x / h - 0.5, pos.y / h - 0.5, pos.z / h);
    let i0 = vec3i(floor(c));
    let f = c - vec3f(i0);
    for (var dk = 0; dk < 2; dk++) {
      for (var dj = 0; dj < 2; dj++) {
        for (var di = 0; di < 2; di++) {
          let ii = i0.x + di; let jj = i0.y + dj; let kk = i0.z + dk;
          if (ii < 0 || jj < 0 || kk < 0 || ii >= NX() || jj >= NY() || kk > NZ()) { continue; }
          let w = (select(1.0 - f.x, f.x, di == 1)) * (select(1.0 - f.y, f.y, dj == 1)) * (select(1.0 - f.z, f.z, dk == 1));
          if (w < 0.001) { continue; }
          let fi = wIndex(ii, jj, kk);
          atomicAdd(&accumW[fi].v, i32(vel.z * w * vs));
          atomicAdd(&accumW[fi].w, u32(w * ws));
        }
      }
    }
  }
  // mark fluid cells (8 around particle)
  {
    let c = pos / h - vec3f(0.5);
    let i0 = vec3i(floor(c));
    let f = c - vec3f(i0);
    for (var dk = 0; dk < 2; dk++) {
      for (var dj = 0; dj < 2; dj++) {
        for (var di = 0; di < 2; di++) {
          let ii = i0.x + di; let jj = i0.y + dj; let kk = i0.z + dk;
          if (!inCell(ii, jj, kk)) { continue; }
          let w = (select(1.0 - f.x, f.x, di == 1)) * (select(1.0 - f.y, f.y, dj == 1)) * (select(1.0 - f.z, f.z, dk == 1));
          if (w > 0.02) { let ci = cellIndex(ii, jj, kk); gridType[ci] = gridType[ci] | FLUID; }
        }
      }
    }
  }
}

// ---------- mark solid cells ----------
@compute @workgroup_size(64)
fn markSolidCells(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= u32(NX() * NY() * NZ())) { return; }
  let i = i32(idx % u32(NX()));
  let j = i32((idx / u32(NX())) % u32(NY()));
  let k = i32(idx / u32(NX() * NY()));
  let c = cellCenter(i, j, k);
  let sv = solidVelAt(c);
  if (sv.w > 0.5) { gridType[idx] = SOLID; }
}

// ---------- mark solid faces + domain boundary faces ----------
@compute @workgroup_size(64)
fn markSolidFaces(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  let h = P.domain.w;
  let nU = u32((NX() + 1) * NY() * NZ());
  let nV = u32(NX() * (NY() + 1) * NZ());
  let nW = u32(NX() * NY() * (NZ() + 1));
  if (idx < nU) {
    let i = i32(idx % u32(NX() + 1));
    let j = i32((idx / u32(NX() + 1)) % u32(NY()));
    let k = i32(idx / u32((NX() + 1) * NY()));
    let p = vec3f(f32(i) * h, (f32(j) + 0.5) * h, (f32(k) + 0.5) * h);
    var f = uFace[idx];
    if (i == 0 || i == NX()) { f = vec4f(0.0, 1.0, 0.0, 1.0); }
    else {
      let sv = solidVelAt(p);
      if (sv.w > 0.5) { f = vec4f(sv.x, 1.0, sv.x, 1.0); }
    }
    uFace[idx] = f;
  }
  if (idx < nV) {
    let i = i32(idx % u32(NX()));
    let j = i32((idx / u32(NX())) % u32(NY() + 1));
    let k = i32(idx / u32(NX() * (NY() + 1)));
    let p = vec3f((f32(i) + 0.5) * h, f32(j) * h, (f32(k) + 0.5) * h);
    var f = vFace[idx];
    if (j == 0 || j == NY()) { f = vec4f(0.0, 1.0, 0.0, 1.0); }
    else {
      let sv = solidVelAt(p);
      if (sv.w > 0.5) { f = vec4f(sv.y, 1.0, sv.y, 1.0); }
    }
    vFace[idx] = f;
  }
  if (idx < nW) {
    let i = i32(idx % u32(NX()));
    let j = i32((idx / u32(NX())) % u32(NY()));
    let k = i32(idx / u32(NX() * NY()));
    let p = vec3f((f32(i) + 0.5) * h, (f32(j) + 0.5) * h, f32(k) * h);
    var f = wFace[idx];
    if (k == 0 || k == NZ()) { f = vec4f(0.0, 1.0, 0.0, 1.0); }
    else {
      let sv = solidVelAt(p);
      if (sv.w > 0.5) { f = vec4f(sv.z, 1.0, sv.z, 1.0); }
    }
    wFace[idx] = f;
  }
}

// ---------- normalize faces (decode accum, gravity on v, save old) ----------
@compute @workgroup_size(64)
fn normalizeFaces(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  let vs = P.misc2.x;
  let ws = P.misc2.y;
  let nU = u32((NX() + 1) * NY() * NZ());
  let nV = u32(NX() * (NY() + 1) * NZ());
  let nW = u32(NX() * NY() * (NZ() + 1));
  if (idx < nU) {
    var f = uFace[idx];
    if (f.w < 0.5) {
      let wRaw = f32(atomicLoad(&accumU[idx].w)) / ws;
      if (wRaw > 0.0001) {
        var vel = f32(atomicLoad(&accumU[idx].v)) / vs / wRaw;
        vel = clamp(vel, -12.0, 12.0);
        f = vec4f(vel, wRaw, vel, 0.0);
      } else { f = vec4f(0.0); }
    }
    uFace[idx] = f;
  }
  if (idx < nV) {
    var f = vFace[idx];
    if (f.w < 0.5) {
      let wRaw = f32(atomicLoad(&accumV[idx].w)) / ws;
      if (wRaw > 0.0001) {
        var vel = f32(atomicLoad(&accumV[idx].v)) / vs / wRaw;
        let old = vel;
        vel = vel - P.gravity * P.dt;
        vel = clamp(vel, -12.0, 12.0);
        f = vec4f(vel, wRaw, old, 0.0);
      } else { f = vec4f(0.0); }
    }
    vFace[idx] = f;
  }
  if (idx < nW) {
    var f = wFace[idx];
    if (f.w < 0.5) {
      let wRaw = f32(atomicLoad(&accumW[idx].w)) / ws;
      if (wRaw > 0.0001) {
        var vel = f32(atomicLoad(&accumW[idx].v)) / vs / wRaw;
        vel = clamp(vel, -12.0, 12.0);
        f = vec4f(vel, wRaw, vel, 0.0);
      } else { f = vec4f(0.0); }
    }
    wFace[idx] = f;
  }
}

// ---------- divergence from face fluxes ----------
@compute @workgroup_size(64)
fn computeDivergence(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= u32(NX() * NY() * NZ())) { return; }
  if ((gridType[idx] & FLUID) == 0u || (gridType[idx] & SOLID) != 0u) { divergence[idx] = 0.0; return; }
  let i = i32(idx % u32(NX()));
  let j = i32((idx / u32(NX())) % u32(NY()));
  let k = i32(idx / u32(NX() * NY()));
  let h = P.domain.w;
  let div = (uFace[uIndex(i + 1, j, k)].x - uFace[uIndex(i, j, k)].x
           + vFace[vIndex(i, j + 1, k)].x - vFace[vIndex(i, j, k)].x
           + wFace[wIndex(i, j, k + 1)].x - wFace[wIndex(i, j, k)].x) / h;
  divergence[idx] = div;
}

// ---------- pressure jacobi ----------
@compute @workgroup_size(64)
fn jacobi(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= u32(NX() * NY() * NZ())) { return; }
  if ((gridType[idx] & FLUID) == 0u || (gridType[idx] & SOLID) != 0u) { pressureTmp[idx] = 0.0; return; }
  let i = i32(idx % u32(NX()));
  let j = i32((idx / u32(NX())) % u32(NY()));
  let k = i32(idx / u32(NX() * NY()));
  let h = P.domain.w;
  var sum = 0.0;
  var cnt = 0.0;
  for (var d = 0; d < 6; d++) {
    var ni = i; var nj = j; var nk = k;
    if (d == 0) { ni = i + 1; } else if (d == 1) { ni = i - 1; }
    else if (d == 2) { nj = j + 1; } else if (d == 3) { nj = j - 1; }
    else if (d == 4) { nk = k + 1; } else { nk = k - 1; }
    if (!inCell(ni, nj, nk)) { continue; }
    let nidx = cellIndex(ni, nj, nk);
    let nt = gridType[nidx];
    if ((nt & SOLID) != 0u) { continue; }
    cnt = cnt + 1.0;
    if ((nt & FLUID) != 0u) { sum = sum + pressure[nidx]; }
  }
  if (cnt < 0.5) { pressureTmp[idx] = 0.0; return; }
  let b = h * h * divergence[idx] / P.dt;
  pressureTmp[idx] = (sum - b) / cnt;
}

// ---------- subtract pressure gradient on faces ----------
@compute @workgroup_size(64)
fn subtractGradient(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  let h = P.domain.w;
  let dt = P.dt;
  let nU = u32((NX() + 1) * NY() * NZ());
  let nV = u32(NX() * (NY() + 1) * NZ());
  let nW = u32(NX() * NY() * (NZ() + 1));
  if (idx < nU) {
    let i = i32(idx % u32(NX() + 1));
    let j = i32((idx / u32(NX() + 1)) % u32(NY()));
    let k = i32(idx / u32((NX() + 1) * NY()));
    var f = uFace[idx];
    if (f.w < 0.5 && i > 0 && i < NX()) {
      let lIdx = cellIndex(i - 1, j, k);
      let rIdx = cellIndex(i, j, k);
      let lt = gridType[lIdx]; let rt = gridType[rIdx];
      let lFluid = (lt & FLUID) != 0u; let rFluid = (rt & FLUID) != 0u;
      if (lFluid || rFluid) {
        let pL = select(select(pressure[rIdx], 0.0, (lt & SOLID) == 0u), pressure[lIdx], lFluid);
        let pR = select(select(pressure[lIdx], 0.0, (rt & SOLID) == 0u), pressure[rIdx], rFluid);
        f.x = f.x - dt * (pR - pL) / h;
        uFace[idx] = f;
      }
    }
  }
  if (idx < nV) {
    let i = i32(idx % u32(NX()));
    let j = i32((idx / u32(NX())) % u32(NY() + 1));
    let k = i32(idx / u32(NX() * (NY() + 1)));
    var f = vFace[idx];
    if (f.w < 0.5 && j > 0 && j < NY()) {
      let bIdx = cellIndex(i, j - 1, k);
      let tIdx = cellIndex(i, j, k);
      let bt = gridType[bIdx]; let tt = gridType[tIdx];
      let bFluid = (bt & FLUID) != 0u; let tFluid = (tt & FLUID) != 0u;
      if (bFluid || tFluid) {
        let pB = select(select(pressure[tIdx], 0.0, (bt & SOLID) == 0u), pressure[bIdx], bFluid);
        let pT = select(select(pressure[bIdx], 0.0, (tt & SOLID) == 0u), pressure[tIdx], tFluid);
        f.x = f.x - dt * (pT - pB) / h;
        vFace[idx] = f;
      }
    }
  }
  if (idx < nW) {
    let i = i32(idx % u32(NX()));
    let j = i32((idx / u32(NX())) % u32(NY()));
    let k = i32(idx / u32(NX() * NY()));
    var f = wFace[idx];
    if (f.w < 0.5 && k > 0 && k < NZ()) {
      let bIdx = cellIndex(i, j, k - 1);
      let fIdx = cellIndex(i, j, k);
      let bt = gridType[bIdx]; let ft = gridType[fIdx];
      let bFluid = (bt & FLUID) != 0u; let fFluid = (ft & FLUID) != 0u;
      if (bFluid || fFluid) {
        let pB = select(select(pressure[fIdx], 0.0, (bt & SOLID) == 0u), pressure[bIdx], bFluid);
        let pF = select(select(pressure[bIdx], 0.0, (ft & SOLID) == 0u), pressure[fIdx], fFluid);
        f.x = f.x - dt * (pF - pB) / h;
        wFace[idx] = f;
      }
    }
  }
}

// ---------- grid to particle + advect + collide ----------
@compute @workgroup_size(64)
fn g2p(@builtin(global_invocation_id) gid: vec3u) {
  let pi = gid.x;
  if (pi >= P.gridDim.w) { return; }
  var pos = partPos[pi].xyz;
  var vel = partVel[pi].xyz;
  var aer = partPos[pi].w;
  let h = P.domain.w;
  let dt = P.dt;
  let ci = vec3i(floor(pos / h));
  var inAir = true;
  if (inCell(ci.x, ci.y, ci.z)) {
    let t = gridType[cellIndex(ci.x, ci.y, ci.z)];
    inAir = (t & (FLUID | SOLID)) == 0u;
  }
  if (inAir) {
    vel.y = vel.y - P.gravity * dt;
    vel = vel * (1.0 - 0.15 * dt);
  } else {
    let vNew = sampleVel(pos, false);
    let vOld = sampleVel(pos, true);
    let vFlip = vel + (vNew - vOld);
    vel = mix(vNew, vFlip, P.flipRatio);
    vel = vel * (1.0 - 0.6 * dt);
  }
  // aeration dynamics
  let speed = length(vel);
  aer = aer * (1.0 - P.water.w * dt);
  let dens = sampleDensity(pos);
  if (speed > 3.2 && dens < P.water.z * 0.9) {
    aer = aer + dt * (speed - 3.2) * 0.4;
  }
  let nBalls = u32(P.misc.x);
  for (var bi = 0u; bi < nBalls; bi++) {
    let b = balls[bi];
    if (b.color.w != 1.0) { continue; }
    let d = pos - b.pos.xyz;
    if (length(d) < b.pos.w + 0.06) {
      let bspd = length(b.vel.xyz);
      aer = aer + dt * 1.5 * clamp(bspd / 1.5, 0.0, 1.0);
    }
  }
  aer = clamp(aer, 0.0, 1.0);
  vel.y = vel.y + aer * 1.2 * dt;
  // advect
  pos = pos + vel * dt;
  // density correction: push particles from over-dense regions toward lower density
  // (keeps the fluid near-incompressible despite projection error)
  {
    let tgt = P.water.z;
    let d0 = sampleDensity(pos);
    if (d0 > tgt * 1.08) {
      let e = h * 0.8;
      let gx = sampleDensity(pos + vec3f(e, 0.0, 0.0)) - d0;
      let gy = sampleDensity(pos + vec3f(0.0, e, 0.0)) - d0;
      let gz = sampleDensity(pos + vec3f(0.0, 0.0, e)) - d0;
      let g = vec3f(gx, gy, gz);
      let gl = length(g);
      if (gl > 1e-6) {
        let push = min((d0 - tgt) / tgt, 0.4) * h * 0.5;
        pos = pos - g / gl * push;
      }
    }
  }
  // domain walls
  let Lx = P.domain.x; let Ly = P.domain.y; let Lz = P.domain.z;
  let m = h * 0.5;
  if (pos.x < m) { pos.x = m; vel.x = abs(vel.x) * 0.1; }
  if (pos.x > Lx - m) { pos.x = Lx - m; vel.x = -abs(vel.x) * 0.1; }
  if (pos.z < m) { pos.z = m; vel.z = abs(vel.z) * 0.1; }
  if (pos.z > Lz - m) { pos.z = Lz - m; vel.z = -abs(vel.z) * 0.1; }
  if (pos.y < m) { pos.y = m; vel.y = abs(vel.y) * 0.1; }
  if (pos.y > Ly - m) { pos.y = Ly - m; vel.y = -abs(vel.y) * 0.1; }
  // terrain
  let th = terrainHeight(pos.x, pos.z) + h * 0.4;
  if (pos.y < th) {
    pos.y = th;
    if (vel.y < 0.0) { vel.y = -vel.y * 0.2; }
    vel.x = vel.x * 0.9; vel.z = vel.z * 0.9;
  }
  // paddle
  if (insidePaddle(pos)) {
    if (pos.x < P.paddle.x) { pos.x = paddleMinX() - h * 0.1; vel.x = min(vel.x, P.paddle.w); }
    else { pos.x = paddleMaxX() + h * 0.1; vel.x = max(vel.x, P.paddle.w); }
  }
  // balls
  for (var bi = 0u; bi < nBalls; bi++) {
    let b = balls[bi];
    if (b.color.w != 1.0) { continue; }
    let d = pos - b.pos.xyz;
    let dd = length(d);
    let rr = b.pos.w + h * 0.3;
    if (dd < rr && dd > 1e-6) {
      let n = d / dd;
      pos = b.pos.xyz + n * rr;
      let vn = dot(vel - b.vel.xyz, n);
      if (vn < 0.0) { vel = vel - n * vn * 1.2; }
      vel = vel + (b.vel.xyz - vel) * 0.15;
    }
  }
  partPos[pi] = vec4f(pos, aer);
  partVel[pi] = vec4f(vel, partVel[pi].w);
}
`;

// ---------------- surface nets ----------------
const surfaceWGSL = /* wgsl */`
${COMMON_WGSL}
@group(0) @binding(1) var<storage, read_write> uFace: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> vFace: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> wFace: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> gridType: array<u32>;
@group(0) @binding(5) var<storage, read_write> cellVert: array<i32>;
@group(0) @binding(6) var<storage, read_write> waterVerts: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> waterIndices: array<u32>;
@group(0) @binding(8) var<storage, read_write> indirect: array<atomic<u32>>;
@group(0) @binding(9) var<storage, read_write> vertCounter: array<atomic<u32>>;
@group(0) @binding(10) var<storage, read_write> cellDens: array<f32>;
@group(0) @binding(11) var<storage, read_write> cellDensTmp: array<f32>;

fn faceDensity(i: i32, j: i32, k: i32) -> f32 {
  if (!inCell(i, j, k)) { return 0.0; }
  let t = gridType[cellIndex(i, j, k)];
  if ((t & SOLID) != 0u) { return 0.0; }
  let fw = (uFace[uIndex(i, j, k)].y + uFace[uIndex(i + 1, j, k)].y
          + vFace[vIndex(i, j, k)].y + vFace[vIndex(i, j + 1, k)].y
          + wFace[wIndex(i, j, k)].y + wFace[wIndex(i, j, k + 1)].y) / 6.0;
  return fw;
}

// raw cell density from face weights
@compute @workgroup_size(64)
fn densCompute(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= u32(NX() * NY() * NZ())) { return; }
  let i = i32(idx % u32(NX()));
  let j = i32((idx / u32(NX())) % u32(NY()));
  let k = i32(idx / u32(NX() * NY()));
  cellDens[idx] = faceDensity(i, j, k);
}

// 3x3x3 box blur: smooths small density pockets (avoids internal surface artifacts)
@compute @workgroup_size(64)
fn densBlur(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= u32(NX() * NY() * NZ())) { return; }
  let i = i32(idx % u32(NX()));
  let j = i32((idx / u32(NX())) % u32(NY()));
  let k = i32(idx / u32(NX() * NY()));
  var sum = 0.0;
  var cnt = 0.0;
  for (var dk = -1; dk <= 1; dk++) {
    for (var dj = -1; dj <= 1; dj++) {
      for (var di = -1; di <= 1; di++) {
        let ii = i + di; let jj = j + dj; let kk = k + dk;
        if (!inCell(ii, jj, kk)) { continue; }
        sum = sum + cellDens[cellIndex(ii, jj, kk)];
        cnt = cnt + 1.0;
      }
    }
  }
  cellDensTmp[idx] = sum / cnt;
}

fn cellDensity(i: i32, j: i32, k: i32) -> f32 {
  if (!inCell(i, j, k)) { return 0.0; }
  return cellDens[cellIndex(i, j, k)];
}
fn cellSpeed(i: i32, j: i32, k: i32) -> f32 {
  if (!inCell(i, j, k)) { return 0.0; }
  let vx = (uFace[uIndex(i, j, k)].x + uFace[uIndex(i + 1, j, k)].x) * 0.5;
  let vy = (vFace[vIndex(i, j, k)].x + vFace[vIndex(i, j + 1, k)].x) * 0.5;
  let vz = (wFace[wIndex(i, j, k)].x + wFace[wIndex(i, j, k + 1)].x) * 0.5;
  return length(vec3f(vx, vy, vz));
}

@compute @workgroup_size(64)
fn clearSurface(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x == 0u) {
    atomicStore(&indirect[0], 0u);
    atomicStore(&vertCounter[0], 0u);
  }
  let idx = gid.x;
  let total = u32(NX() * NY() * NZ());
  if (idx < total) { cellVert[idx] = -1; }
}

@compute @workgroup_size(64)
fn surfacePass1(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  let total = u32((NX() - 1) * (NY() - 1) * (NZ() - 1));
  if (idx >= total) { return; }
  let i = i32(idx % u32(NX() - 1));
  let j = i32((idx / u32(NX() - 1)) % u32(NY() - 1));
  let k = i32(idx / u32((NX() - 1) * (NY() - 1)));
  let iso = P.water.y;
  var d: array<f32, 8>;
  var mask = 0u;
  for (var c = 0; c < 8; c++) {
    let di = i + (c & 1);
    let dj = j + ((c >> 1) & 1);
    let dk = k + ((c >> 2) & 1);
    d[c] = cellDensity(di, dj, dk) - iso;
    if (d[c] > 0.0) { mask = mask | (1u << u32(c)); }
  }
  let cubeIdx = cellIndex(i, j, k);
  if (mask == 0u || mask == 255u) { cellVert[cubeIdx] = -1; return; }
  let h = P.domain.w;
  var acc = vec3f(0.0);
  var cnt = 0.0;
  for (var e = 0; e < 12; e++) {
    var a = 0; var b = 0;
    if (e == 0) { a = 0; b = 1; } else if (e == 1) { a = 2; b = 3; }
    else if (e == 2) { a = 4; b = 5; } else if (e == 3) { a = 6; b = 7; }
    else if (e == 4) { a = 0; b = 2; } else if (e == 5) { a = 1; b = 3; }
    else if (e == 6) { a = 4; b = 6; } else if (e == 7) { a = 5; b = 7; }
    else if (e == 8) { a = 0; b = 4; } else if (e == 9) { a = 1; b = 5; }
    else if (e == 10) { a = 2; b = 6; } else { a = 3; b = 7; }
    if ((d[a] > 0.0) == (d[b] > 0.0)) { continue; }
    let t = d[a] / (d[a] - d[b]);
    let ca = vec3f(f32(i + (a & 1)), f32(j + ((a >> 1) & 1)), f32(k + ((a >> 2) & 1)));
    let cb = vec3f(f32(i + (b & 1)), f32(j + ((b >> 1) & 1)), f32(k + ((b >> 2) & 1)));
    acc = acc + mix(ca, cb, t);
    cnt = cnt + 1.0;
  }
  if (cnt < 0.5) { cellVert[cubeIdx] = -1; return; }
  let latticePos = acc / cnt;
  let world = (latticePos + vec3f(0.5)) * h;
  let gx = cellDensity(i + 1, j, k) - cellDensity(i - 1, j, k);
  let gy = cellDensity(i, j + 1, k) - cellDensity(i, j - 1, k);
  let gz = cellDensity(i, j, k + 1) - cellDensity(i, j, k - 1);
  let n = normalize(vec3f(-gx, -gy, -gz) + vec3f(1e-6, 1e-6, 1e-6));
  let speed = cellSpeed(i, j, k);
  let foam = clamp((speed - 2.5) / 3.0, 0.0, 1.0);
  let vi = atomicAdd(&vertCounter[0], 1u);
  waterVerts[vi * 2u] = vec4f(world, foam);
  waterVerts[vi * 2u + 1u] = vec4f(n, 0.0);
  cellVert[cubeIdx] = i32(vi);
}

@compute @workgroup_size(64)
fn surfacePass2(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  let ex = u32((NX() - 1) * NY() * NZ());
  let ey = u32(NX() * (NY() - 1) * NZ());
  let total = ex + ey + u32(NX() * NY() * (NZ() - 1));
  if (idx >= total) { return; }
  let iso = P.water.y;
  var i = 0; var j = 0; var k = 0; var dir = 0;
  if (idx < ex) {
    dir = 0;
    i = i32(idx % u32(NX() - 1));
    j = i32((idx / u32(NX() - 1)) % u32(NY()));
    k = i32(idx / u32((NX() - 1) * NY()));
  } else if (idx < ex + ey) {
    dir = 1;
    let e2 = idx - ex;
    i = i32(e2 % u32(NX()));
    j = i32((e2 / u32(NX())) % u32(NY() - 1));
    k = i32(e2 / u32(NX() * (NY() - 1)));
  } else {
    dir = 2;
    let e2 = idx - ex - ey;
    i = i32(e2 % u32(NX()));
    j = i32((e2 / u32(NX())) % u32(NY()));
    k = i32(e2 / u32(NX() * NY()));
  }
  var i2 = i; var j2 = j; var k2 = k;
  if (dir == 0) { i2 = i + 1; } else if (dir == 1) { j2 = j + 1; } else { k2 = k + 1; }
  let d1 = cellDensity(i, j, k) - iso;
  let d2 = cellDensity(i2, j2, k2) - iso;
  if ((d1 > 0.0) == (d2 > 0.0)) { return; }
  var c0 = vec3i(i, j, k); var c1 = vec3i(i, j, k); var c2 = vec3i(i, j, k); var c3 = vec3i(i, j, k);
  if (dir == 0) {
    c0 = vec3i(i, j - 1, k - 1); c1 = vec3i(i, j, k - 1); c2 = vec3i(i, j, k); c3 = vec3i(i, j - 1, k);
  } else if (dir == 1) {
    c0 = vec3i(i - 1, j, k - 1); c1 = vec3i(i - 1, j, k); c2 = vec3i(i, j, k); c3 = vec3i(i, j, k - 1);
  } else {
    c0 = vec3i(i - 1, j - 1, k); c1 = vec3i(i, j - 1, k); c2 = vec3i(i, j, k); c3 = vec3i(i - 1, j, k);
  }
  if (!inCell(c0.x, c0.y, c0.z) || !inCell(c1.x, c1.y, c1.z) || !inCell(c2.x, c2.y, c2.z) || !inCell(c3.x, c3.y, c3.z)) { return; }
  let v0 = cellVert[cellIndex(c0.x, c0.y, c0.z)];
  let v1 = cellVert[cellIndex(c1.x, c1.y, c1.z)];
  let v2 = cellVert[cellIndex(c2.x, c2.y, c2.z)];
  let v3 = cellVert[cellIndex(c3.x, c3.y, c3.z)];
  if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) { return; }
  let base = atomicAdd(&indirect[0], 6u);
  if (d1 > 0.0) {
    waterIndices[base] = u32(v0); waterIndices[base + 1u] = u32(v1); waterIndices[base + 2u] = u32(v2);
    waterIndices[base + 3u] = u32(v0); waterIndices[base + 4u] = u32(v2); waterIndices[base + 5u] = u32(v3);
  } else {
    waterIndices[base] = u32(v0); waterIndices[base + 1u] = u32(v2); waterIndices[base + 2u] = u32(v1);
    waterIndices[base + 3u] = u32(v0); waterIndices[base + 4u] = u32(v3); waterIndices[base + 5u] = u32(v2);
  }
}
`;

export class FlipSim {
  static async create(device, opts = {}) {
    const sim = new FlipSim(device, opts);
    await sim.init();
    return sim;
  }

  constructor(device, opts) {
    this.device = device;
    this.NX = GRID.NX; this.NY = GRID.NY; this.NZ = GRID.NZ;
    this.h = H;
    this.cellCount = this.NX * this.NY * this.NZ;
    this.uCount = (this.NX + 1) * this.NY * this.NZ;
    this.vCount = this.NX * (this.NY + 1) * this.NZ;
    this.wCount = this.NX * this.NY * (this.NZ + 1);
    this.maxBalls = MAX_BALLS;
    this.params = {
      dt: 1 / 120, time: 0, gravity: 9.81, flipRatio: 0.94,
      waterLevel: TANK.waterLevel, iso: PPC * 0.55, ppc: PPC,
      aerationDecay: 0.8,
      paddleX: 0.16, paddleHalf: 0.06, paddleTop: 1.72, paddleVel: 0,
      paddleEnabled: 0, paddleAmp: 0.1, paddleFreq: 0.5,
      ballCount: 0, dragK: 2.2,
      velScale: 2048, weightScale: 256,
    };
    this.ballData = new Float32Array(MAX_BALLS * 16);
    this.time = 0;
    this.jacobiIters = 64;
    this.params.flipRatio = 0.90;
  }

  async init() {
    const d = this.device;
    const S = GPUBufferUsage.STORAGE;
    const C = GPUBufferUsage.COPY_DST;
    const CS = GPUBufferUsage.COPY_SRC;
    this.paramBuffer = d.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | C });
    this.accumUBuffer = d.createBuffer({ size: this.uCount * 8, usage: S | C | CS });
    this.accumVBuffer = d.createBuffer({ size: this.vCount * 8, usage: S | C | CS });
    this.accumWBuffer = d.createBuffer({ size: this.wCount * 8, usage: S | C | CS });
    this.uFaceBuffer = d.createBuffer({ size: this.uCount * 16, usage: S | C | CS });
    this.vFaceBuffer = d.createBuffer({ size: this.vCount * 16, usage: S | C | CS });
    this.wFaceBuffer = d.createBuffer({ size: this.wCount * 16, usage: S | C | CS });
    this.gridTypeBuffer = d.createBuffer({ size: this.cellCount * 4, usage: S | C | CS });
    this.pressureBuffer = d.createBuffer({ size: this.cellCount * 4, usage: S | C | CS });
    this.pressureTmpBuffer = d.createBuffer({ size: this.cellCount * 4, usage: S | C | CS });
    this.divergenceBuffer = d.createBuffer({ size: this.cellCount * 4, usage: S | C | CS });
    this.ballBuffer = d.createBuffer({ size: MAX_BALLS * 64, usage: S | C | CS });
    this.particleCount = this._computeParticleCount();
    this.partPosBuffer = d.createBuffer({ size: this.particleCount * 16, usage: S | C | CS });
    this.partVelBuffer = d.createBuffer({ size: this.particleCount * 16, usage: S | C | CS });
    this.cellVertBuffer = d.createBuffer({ size: this.cellCount * 4, usage: S | C });
    this.cellDensBuffer = d.createBuffer({ size: this.cellCount * 4, usage: S | C | CS });
    this.cellDensTmpBuffer = d.createBuffer({ size: this.cellCount * 4, usage: S | C | CS });
    this.maxVerts = 420000;
    this.maxIndices = 2600000;
    this.waterVertBuffer = d.createBuffer({ size: this.maxVerts * 32, usage: S | GPUBufferUsage.VERTEX | C });
    this.waterIndexBuffer = d.createBuffer({ size: this.maxIndices * 4, usage: S | GPUBufferUsage.INDEX | C });
    this.indirectBuffer = d.createBuffer({ size: 32, usage: S | GPUBufferUsage.INDIRECT | C | CS });
    this.vertCounterBuffer = d.createBuffer({ size: 16, usage: S | C | CS });
    d.queue.writeBuffer(this.indirectBuffer, 0, new Uint32Array([0, 1, 0, 0, 0, 0, 0, 0]));
    this._initParticles();
    this._createPipelines();
    this._writeParams();
    for (let i = 0; i < 60; i++) this.step(1 / 120, null);
    await d.queue.onSubmittedWorkDone();
  }

  _computeParticleCount() {
    let count = 0;
    for (let k = 0; k < this.NZ; k++) for (let j = 0; j < this.NY; j++) for (let i = 0; i < this.NX; i++) {
      const x = (i + 0.5) * this.h, y = (j + 0.5) * this.h, z = (k + 0.5) * this.h;
      if (y < TANK.waterLevel && y > terrainH(x, z) + this.h * 0.5) count++;
    }
    return count * PPC;
  }

  _initParticles() {
    const rng = makeRNG(777);
    const pos = new Float32Array(this.particleCount * 4);
    const vel = new Float32Array(this.particleCount * 4);
    let pi = 0;
    const perCell = PPC;
    const side = Math.ceil(Math.cbrt(perCell));
    for (let k = 0; k < this.NZ && pi < this.particleCount; k++) {
      for (let j = 0; j < this.NY && pi < this.particleCount; j++) {
        for (let i = 0; i < this.NX && pi < this.particleCount; i++) {
          const cx = (i + 0.5) * this.h, cy = (j + 0.5) * this.h, cz = (k + 0.5) * this.h;
          if (cy >= TANK.waterLevel || cy <= terrainH(cx, cz) + this.h * 0.5) continue;
          for (let s = 0; s < perCell && pi < this.particleCount; s++) {
            const ox = ((s % side) + 0.5) / side - 0.5;
            const oy = ((Math.floor(s / side) % side) + 0.5) / side - 0.5;
            const oz = (Math.floor(s / (side * side)) + 0.5) / side - 0.5;
            pos[pi * 4] = cx + ox * this.h * 0.9 + (rng() - 0.5) * this.h * 0.15;
            pos[pi * 4 + 1] = cy + oy * this.h * 0.9 + (rng() - 0.5) * this.h * 0.15;
            pos[pi * 4 + 2] = cz + oz * this.h * 0.9 + (rng() - 0.5) * this.h * 0.15;
            pos[pi * 4 + 3] = 0;
            vel[pi * 4 + 3] = rng();
            pi++;
          }
        }
      }
    }
    this.device.queue.writeBuffer(this.partPosBuffer, 0, pos);
    this.device.queue.writeBuffer(this.partVelBuffer, 0, vel);
  }

  _createPipelines() {
    const d = this.device;
    const module = d.createShaderModule({ code: flipWGSL, label: 'flip' });
    const surfModule = d.createShaderModule({ code: surfaceWGSL, label: 'surface' });
    const se = { visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } };
    const bgl = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, ...se }, { binding: 2, ...se }, { binding: 3, ...se }, { binding: 4, ...se },
        { binding: 5, ...se }, { binding: 6, ...se }, { binding: 7, ...se }, { binding: 8, ...se },
        { binding: 9, ...se }, { binding: 10, ...se }, { binding: 11, ...se }, { binding: 12, ...se },
        { binding: 13, ...se },
      ],
    });
    const mkBG = (pA, pB) => d.createBindGroup({
      layout: bgl,
      entries: [
        { binding: 0, resource: { buffer: this.paramBuffer } },
        { binding: 1, resource: { buffer: this.accumUBuffer } },
        { binding: 2, resource: { buffer: this.accumVBuffer } },
        { binding: 3, resource: { buffer: this.accumWBuffer } },
        { binding: 4, resource: { buffer: this.uFaceBuffer } },
        { binding: 5, resource: { buffer: this.vFaceBuffer } },
        { binding: 6, resource: { buffer: this.wFaceBuffer } },
        { binding: 7, resource: { buffer: this.gridTypeBuffer } },
        { binding: 8, resource: { buffer: pA } },
        { binding: 9, resource: { buffer: pB } },
        { binding: 10, resource: { buffer: this.divergenceBuffer } },
        { binding: 11, resource: { buffer: this.partPosBuffer } },
        { binding: 12, resource: { buffer: this.partVelBuffer } },
        { binding: 13, resource: { buffer: this.ballBuffer } },
      ],
    });
    this.bg = mkBG(this.pressureBuffer, this.pressureTmpBuffer);
    this.bgJacobiB = mkBG(this.pressureTmpBuffer, this.pressureBuffer);
    const layout = d.createPipelineLayout({ bindGroupLayouts: [bgl] });
    const mk = (name, entry) => {
      this[name] = d.createComputePipeline({ layout, compute: { module, entryPoint: entry } });
    };
    mk('pipeClear', 'clearGrid');
    mk('pipeBallSim', 'ballSim');
    mk('pipeP2G', 'p2g');
    mk('pipeMarkSolidCells', 'markSolidCells');
    mk('pipeMarkSolidFaces', 'markSolidFaces');
    mk('pipeNormalize', 'normalizeFaces');
    mk('pipeDivergence', 'computeDivergence');
    mk('pipeJacobi', 'jacobi');
    mk('pipeSubtract', 'subtractGradient');
    mk('pipeG2P', 'g2p');

    const sbgl = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, ...se }, { binding: 2, ...se }, { binding: 3, ...se }, { binding: 4, ...se },
        { binding: 5, ...se }, { binding: 6, ...se }, { binding: 7, ...se }, { binding: 8, ...se },
        { binding: 9, ...se }, { binding: 10, ...se }, { binding: 11, ...se },
      ],
    });
    this.sbg = d.createBindGroup({
      layout: sbgl,
      entries: [
        { binding: 0, resource: { buffer: this.paramBuffer } },
        { binding: 1, resource: { buffer: this.uFaceBuffer } },
        { binding: 2, resource: { buffer: this.vFaceBuffer } },
        { binding: 3, resource: { buffer: this.wFaceBuffer } },
        { binding: 4, resource: { buffer: this.gridTypeBuffer } },
        { binding: 5, resource: { buffer: this.cellVertBuffer } },
        { binding: 6, resource: { buffer: this.waterVertBuffer } },
        { binding: 7, resource: { buffer: this.waterIndexBuffer } },
        { binding: 8, resource: { buffer: this.indirectBuffer } },
        { binding: 9, resource: { buffer: this.vertCounterBuffer } },
        { binding: 10, resource: { buffer: this.cellDensBuffer } },
        { binding: 11, resource: { buffer: this.cellDensTmpBuffer } },
      ],
    });
    const slayout = d.createPipelineLayout({ bindGroupLayouts: [sbgl] });
    this.pipeSurfClear = d.createComputePipeline({ layout: slayout, compute: { module: surfModule, entryPoint: 'clearSurface' } });
    this.pipeDensCompute = d.createComputePipeline({ layout: slayout, compute: { module: surfModule, entryPoint: 'densCompute' } });
    this.pipeDensBlur = d.createComputePipeline({ layout: slayout, compute: { module: surfModule, entryPoint: 'densBlur' } });
    this.pipeSurf1 = d.createComputePipeline({ layout: slayout, compute: { module: surfModule, entryPoint: 'surfacePass1' } });
    this.pipeSurf2 = d.createComputePipeline({ layout: slayout, compute: { module: surfModule, entryPoint: 'surfacePass2' } });
  }

  _writeParams() {
    const p = this.params;
    const f = new Float32Array(32);
    const u = new Uint32Array(f.buffer);
    f[0] = p.dt; f[1] = p.time; f[2] = p.gravity; f[3] = p.flipRatio;
    u[4] = this.NX; u[5] = this.NY; u[6] = this.NZ; u[7] = this.particleCount;
    f[8] = TANK.Lx; f[9] = TANK.Ly; f[10] = TANK.Lz; f[11] = this.h;
    f[12] = p.waterLevel; f[13] = p.iso; f[14] = p.ppc; f[15] = p.aerationDecay;
    f[16] = p.paddleX; f[17] = p.paddleHalf; f[18] = p.paddleTop; f[19] = p.paddleVel;
    f[20] = p.paddleEnabled; f[21] = p.paddleAmp; f[22] = p.paddleFreq; f[23] = 0;
    f[24] = p.ballCount; f[25] = p.dragK; f[26] = 1.0; f[27] = p.time;
    f[28] = p.velScale; f[29] = p.weightScale; f[30] = 0; f[31] = 0;
    this.device.queue.writeBuffer(this.paramBuffer, 0, f);
  }

  setBalls(balls) {
    const data = this.ballData;
    data.fill(0);
    let count = 0;
    for (let i = 0; i < Math.min(balls.length, MAX_BALLS); i++) {
      const b = balls[i];
      const o = i * 16;
      data[o] = b.pos[0]; data[o + 1] = b.pos[1]; data[o + 2] = b.pos[2]; data[o + 3] = b.radius;
      data[o + 4] = b.vel[0]; data[o + 5] = b.vel[1]; data[o + 6] = b.vel[2]; data[o + 7] = b.density;
      data[o + 8] = b.color[0]; data[o + 9] = b.color[1]; data[o + 10] = b.color[2]; data[o + 11] = b.active ? 1 : 0;
      data[o + 12] = b.group ?? 0; data[o + 13] = b.mass ?? 1; data[o + 14] = b.rough ?? 0.3; data[o + 15] = b.metal ?? 0.1;
      if (b.active) count = i + 1;
    }
    this.params.ballCount = count;
    this.device.queue.writeBuffer(this.ballBuffer, 0, data);
  }

  writeBallDensity(i, density, mass) {
    const d = this.device;
    d.queue.writeBuffer(this.ballBuffer, i * 64 + 28, new Float32Array([density]));
    d.queue.writeBuffer(this.ballBuffer, i * 64 + 52, new Float32Array([mass]));
  }

  step(dt, encoder) {
    const d = this.device;
    this.params.dt = dt;
    this.time += dt;
    this.params.time = this.time;
    if (this.params.paddleEnabled > 0.5) {
      const w = 2 * Math.PI * this.params.paddleFreq;
      this.params.paddleX = 0.16 + this.params.paddleAmp * Math.sin(w * this.time);
      this.params.paddleVel = this.params.paddleAmp * w * Math.cos(w * this.time);
    } else {
      this.params.paddleVel = 0;
    }
    this._writeParams();
    const enc = encoder || d.createCommandEncoder();
    const cells = this.cellCount;
    const maxFace = Math.max(this.uCount, this.vCount, this.wCount);
    const cg = (pipe, n, bg) => {
      const pass = enc.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bg || this.bg);
      pass.dispatchWorkgroups(Math.ceil(n / 64));
      pass.end();
    };
    cg(this.pipeBallSim, 1);   // reads last step's face data — must run BEFORE clearGrid
    cg(this.pipeClear, maxFace);
    cg(this.pipeP2G, this.particleCount);
    cg(this.pipeMarkSolidCells, cells);
    cg(this.pipeMarkSolidFaces, maxFace);
    cg(this.pipeNormalize, maxFace);
    cg(this.pipeDivergence, cells);
    for (let it = 0; it < this.jacobiIters; it++) {
      cg(this.pipeJacobi, cells, (it % 2 === 0) ? this.bg : this.bgJacobiB);
    }
    cg(this.pipeSubtract, maxFace);
    cg(this.pipeG2P, this.particleCount);
    if (!encoder) d.queue.submit([enc.finish()]);
  }

  extractSurface(encoder) {
    const d = this.device;
    const enc = encoder || d.createCommandEncoder();
    const NX = this.NX, NY = this.NY, NZ = this.NZ;
    const cubes = (NX - 1) * (NY - 1) * (NZ - 1);
    const edges = (NX - 1) * NY * NZ + NX * (NY - 1) * NZ + NX * NY * (NZ - 1);
    const run = (pipe, n) => {
      const pass = enc.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0, this.sbg);
      pass.dispatchWorkgroups(Math.ceil(n / 64));
      pass.end();
    };
    run(this.pipeSurfClear, this.cellCount);
    run(this.pipeDensCompute, this.cellCount);
    // iterated blur: smooths the field AND dilates fluid density into solid regions
    // (submerged balls / terrain / walls then produce no spurious iso-surface)
    for (let b = 0; b < 3; b++) {
      run(this.pipeDensBlur, this.cellCount);
      enc.copyBufferToBuffer(this.cellDensTmpBuffer, 0, this.cellDensBuffer, 0, this.cellCount * 4);
    }
    run(this.pipeSurf1, cubes);
    run(this.pipeSurf2, edges);
    if (!encoder) d.queue.submit([enc.finish()]);
  }

  getWaterHandle() {
    return {
      vb: this.waterVertBuffer,
      ib: this.waterIndexBuffer,
      indirect: this.indirectBuffer,
      shadow: true,
    };
  }

  getParticleBuffer() { return this.partPosBuffer; }
  getParticleCount() { return this.particleCount; }
  getBallBuffer() { return this.ballBuffer; }

  async reset() {
    this.time = 0;
    this.params.time = 0;
    const zeros = new Float32Array(this.cellCount);
    this.device.queue.writeBuffer(this.pressureBuffer, 0, zeros);
    this.device.queue.writeBuffer(this.pressureTmpBuffer, 0, zeros);
    this._initParticles();
    for (let i = 0; i < 60; i++) this.step(1 / 120, null);
    await this.device.queue.onSubmittedWorkDone();
  }

  releaseBall(i, vel) {
    const d = this.device;
    d.queue.writeBuffer(this.ballBuffer, i * 64 + 44, new Float32Array([1]));
    d.queue.writeBuffer(this.ballBuffer, i * 64 + 16, new Float32Array([vel[0], vel[1], vel[2]]));
  }

  holdBall(i, pos) {
    const d = this.device;
    d.queue.writeBuffer(this.ballBuffer, i * 64 + 0, new Float32Array([pos[0], pos[1], pos[2]]));
    d.queue.writeBuffer(this.ballBuffer, i * 64 + 16, new Float32Array([0, 0, 0]));
    d.queue.writeBuffer(this.ballBuffer, i * 64 + 44, new Float32Array([2]));
  }

  async readBalls() {
    const d = this.device;
    const buf = d.createBuffer({ size: MAX_BALLS * 64, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = d.createCommandEncoder();
    enc.copyBufferToBuffer(this.ballBuffer, 0, buf, 0, MAX_BALLS * 64);
    d.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const data = new Float32Array(buf.getMappedRange().slice(0));
    buf.unmap();
    buf.destroy();
    return data;
  }
}
