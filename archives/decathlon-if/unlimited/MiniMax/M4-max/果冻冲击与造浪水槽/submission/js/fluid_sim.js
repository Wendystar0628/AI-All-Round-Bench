'use strict';
/* 造浪水槽：三维 MAC 网格 FLIP 流体（WebGPU 计算着色器）
   - 粒子–网格混合：P2G 用定点原子累加，G2P 用 FLIP/PIC 混合
   - 压力：红黑 Gauss–Seidel（SOR），自由面 p=0
   - 固体：槽壁、静态地形、运动的球与造浪板（按格标记 + 面上速度边界）
   - 球受力：表面积分压力 + 附加质量；泡沫由粒子稀疏度派生；水面高度图由粒子重建（焦散/泡沫用）
   - 造浪板停止后加大水体阻尼，让晃荡衰减（densK 位置修正默认关闭）
*/
(function () {
  const G = window.G;
  const NX = 100, NY = 48, NZ = 30, H = 0.0125;
  const NC = NX * NY * NZ;
  const NP_CAP = 340000, MAX_MOVERS = 48, RHO = 1000;
  const O = [-0.625, 0.014, -0.1875];
  const LX = NX * H, LY = NY * H, LZ = NZ * H;
  const WATER = 0.30, BALL_R = 0.028;
  const PAD_T = 0.0375, PAD_X0 = 0.085;
  const SU = (NX + 1) * NY * NZ, SV = NX * (NY + 1) * NZ, SW = NX * NY * (NZ + 1);
  const G_U = 0, G_V = SU, G_W = SU + SV, G_UO = SU + SV + SW, G_VO = 2 * SU + SV + SW, G_WO = 2 * SU + 2 * SV + SW;
  const G_P = 2 * (SU + SV + SW), G_DENS = G_P + NC, G_DIV = G_P + 2 * NC, G_SURF = G_P + 3 * NC, NG = G_SURF + NX * NZ * 2;
  const A_U = 0, A_V = SU, A_W = SU + SV, A_D = SU + SV + SW, A_WU = A_D + NC, A_WV = A_WU + SU, A_WW = A_WV + SV, A_SURF = A_WW + SW, NA = A_SURF + NX * NZ * 2;
  const GROUPS = 5, PER_GROUP = 8;

  function terrainH(x, z) {
    const lx = x - O[0], lz = z - O[2];
    let h = 0.13 * G.smooth(0.74, 1.25, lx);
    const dx = lx - 0.60, dz = lz - 0.19;
    h += 0.07 * Math.exp(-(dx * dx + dz * dz) / (2 * 0.055 * 0.055));
    return h;
  }

  const WGSL = /* wgsl */`
const NX: i32 = ${NX}; const NY: i32 = ${NY}; const NZ: i32 = ${NZ};
const G_U: u32 = ${G_U}u; const G_V: u32 = ${G_V}u; const G_W: u32 = ${G_W}u;
const G_UO: u32 = ${G_UO}u; const G_VO: u32 = ${G_VO}u; const G_WO: u32 = ${G_WO}u;
const G_P: u32 = ${G_P}u; const G_DENS: u32 = ${G_DENS}u; const G_DIV: u32 = ${G_DIV}u; const G_SURF: u32 = ${G_SURF}u;
const A_U: u32 = ${A_U}u; const A_V: u32 = ${A_V}u; const A_W: u32 = ${A_W}u; const A_D: u32 = ${A_D}u;
const A_WU: u32 = ${A_WU}u; const A_WV: u32 = ${A_WV}u; const A_WW: u32 = ${A_WW}u; const A_SURF: u32 = ${A_SURF}u;
const SCALE_V: f32 = 4096.0; const SCALE_W: f32 = 1048576.0;
const FLUID: u32 = 0x80000000u;
const RHO: f32 = 1000.0;

struct Params { o: vec4f, a: vec4f, b: vec4f, n: vec4u, c: vec4u };
struct Part { pos: vec3f, foam: f32, vel: vec3f, dens: f32 };
struct Mover { pos: vec4f, vel: vec4f, half: vec4f };
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read_write> parts: array<Part>;
@group(0) @binding(2) var<storage, read_write> grid: array<f32>;
@group(0) @binding(3) var<storage, read_write> accum: array<atomic<i32>>;
@group(0) @binding(4) var<storage, read_write> solid: array<u32>;
@group(0) @binding(5) var<storage, read> movers: array<Mover>;
@group(0) @binding(6) var<storage, read_write> forces: array<vec4f>;
@group(1) @binding(0) var caustOut: texture_storage_2d<rgba16float, write>;

fn inb(i: i32, j: i32, k: i32) -> bool { return i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ; }
fn ci(i: i32, j: i32, k: i32) -> u32 { return u32(i + NX * (j + NY * k)); }
fn ui(i: i32, j: i32, k: i32) -> u32 { return u32(i + (NX + 1) * (j + NY * k)); }
fn vi(i: i32, j: i32, k: i32) -> u32 { return u32(i + NX * (j + (NY + 1) * k)); }
fn wi(i: i32, j: i32, k: i32) -> u32 { return u32(i + NX * (j + NY * k)); }
fn kind(s: u32) -> u32 { return s & 0x7fffffffu; }
fn isFluid(s: u32) -> bool { return (s & FLUID) != 0u; }
fn solidAt(i: i32, j: i32, k: i32) -> u32 { if (!inb(i, j, k)) { return 1u; } return solid[ci(i, j, k)]; }
fn terrainH(xz: vec2f) -> f32 {
  let lx = xz.x - P.o.x; let lz = xz.y - P.o.z;
  let d = vec2f(lx - 0.60, lz - 0.19);
  return 0.13 * smoothstep(0.74, 1.25, lx) + 0.07 * exp(-dot(d, d) / (2.0 * 0.055 * 0.055));
}
fn moverVel(s: u32) -> vec3f { if (kind(s) >= 2u) { return movers[kind(s) - 2u].vel.xyz; } return vec3f(0.0); }

@compute @workgroup_size(4, 4, 4)
fn clearAccum(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let j = i32(gid.y); let k = i32(gid.z);
  if (!inb(i, j, k)) { return; }
  let c = ci(i, j, k);
  atomicStore(&accum[A_U + ui(i, j, k)], 0); atomicStore(&accum[A_WU + ui(i, j, k)], 0);
  atomicStore(&accum[A_V + vi(i, j, k)], 0); atomicStore(&accum[A_WV + vi(i, j, k)], 0);
  atomicStore(&accum[A_W + wi(i, j, k)], 0); atomicStore(&accum[A_WW + wi(i, j, k)], 0);
  atomicStore(&accum[A_D + c], 0);
  if (j == 0) { let q = A_SURF + 2u * u32(i + NX * k); atomicStore(&accum[q], -1000000); atomicStore(&accum[q + 1u], 0); }
}

@compute @workgroup_size(4, 4, 4)
fn resetSolid(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let j = i32(gid.y); let k = i32(gid.z);
  if (!inb(i, j, k)) { return; }
  let cc = P.o.xyz + (vec3f(f32(i), f32(j), f32(k)) + 0.5) * P.o.w;
  solid[ci(i, j, k)] = select(0u, 1u, cc.y - P.o.y < terrainH(cc.xz));
}

@compute @workgroup_size(1)
fn markMovers(@builtin(global_invocation_id) gid: vec3u) {
  let m = gid.x; if (m >= P.c.x) { return; }
  let M = movers[m];
  let ext = select(vec3f(M.pos.w), M.half.xyz, M.vel.w > 0.5);
  let c0 = max(vec3i(floor((M.pos.xyz - ext - P.o.xyz) / P.o.w)), vec3i(0));
  let c1 = min(vec3i(floor((M.pos.xyz + ext - P.o.xyz) / P.o.w)), vec3i(NX - 1, NY - 1, NZ - 1));
  for (var k = c0.z; k <= c1.z; k++) { for (var j = c0.y; j <= c1.y; j++) { for (var i = c0.x; i <= c1.x; i++) {
    let cc = P.o.xyz + (vec3f(f32(i), f32(j), f32(k)) + 0.5) * P.o.w;
    var inside = false;
    if (M.vel.w > 0.5) { inside = all(abs(cc - M.pos.xyz) < M.half.xyz); }
    else { inside = distance(cc, M.pos.xyz) < M.pos.w; }
    if (inside) { solid[ci(i, j, k)] = 2u + m; }
  } } }
}

fn splat(base: u32, woff: u32, g: vec3f, val: f32, dim: vec3i) {
  let fl = floor(g); let b = vec3i(fl); let f = g - fl;
  for (var c = 0; c < 8; c++) {
    let d = vec3i(c & 1, (c >> 1) & 1, (c >> 2) & 1);
    let q = b + d;
    if (any(q < vec3i(0)) || any(q >= dim)) { continue; }
    let w = mix(vec3f(1.0) - f, f, vec3f(d));
    let wgt = w.x * w.y * w.z;
    let idx = u32(q.x + dim.x * (q.y + dim.y * q.z));
    if (woff > 0u) { atomicAdd(&accum[base + idx], i32(wgt * val * SCALE_V)); atomicAdd(&accum[base + woff + idx], i32(wgt * SCALE_W)); }
    else { atomicAdd(&accum[base + idx], i32(wgt * SCALE_W)); }
  }
}

@compute @workgroup_size(64)
fn p2g(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= P.n.w) { return; }
  let p = parts[i];
  let g = (p.pos - P.o.xyz) / P.o.w;
  splat(A_U, A_WU - A_U, g - vec3f(0.0, 0.5, 0.5), p.vel.x, vec3i(NX + 1, NY, NZ));
  splat(A_V, A_WV - A_V, g - vec3f(0.5, 0.0, 0.5), p.vel.y, vec3i(NX, NY + 1, NZ));
  splat(A_W, A_WW - A_W, g - vec3f(0.5, 0.5, 0.0), p.vel.z, vec3i(NX, NY, NZ + 1));
  splat(A_D, 0u, g - vec3f(0.5), 1.0, vec3i(NX, NY, NZ));
}

@compute @workgroup_size(4, 4, 4)
fn classify(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let j = i32(gid.y); let k = i32(gid.z);
  if (!inb(i, j, k)) { return; }
  let c = ci(i, j, k);
  let d = f32(atomicLoad(&accum[A_D + c])) / SCALE_W;
  grid[G_DENS + c] = d;
  var s = solid[c];
  if (kind(s) == 0u && d > 0.6) { solid[c] = s | FLUID; }
}

fn faceVel(base: u32, wbase: u32, idx: u32, sA: u32, sB: u32) -> f32 {
  if (kind(sA) != 0u || kind(sB) != 0u) {
    let s = select(sA, sB, kind(sA) == 0u);
    if (kind(s) >= 2u) { let v = movers[kind(s) - 2u].vel.xyz; if (base == A_U) { return v.x; } if (base == A_V) { return v.y; } return v.z; }
    return 0.0;
  }
  let w = atomicLoad(&accum[wbase + idx]);
  if (w > 0) { return f32(atomicLoad(&accum[base + idx])) / f32(w) * (SCALE_W / SCALE_V); }
  return 0.0;
}

@compute @workgroup_size(4, 4, 4)
fn normalize(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let j = i32(gid.y); let k = i32(gid.z);
  if (!inb(i, j, k)) { return; }
  let s = solid[ci(i, j, k)];
  let sL = solidAt(i - 1, j, k); let sD = solidAt(i, j - 1, k); let sB = solidAt(i, j, k - 1);
  let iu = ui(i, j, k); let iv = vi(i, j, k); let iw = wi(i, j, k);
  var u = faceVel(A_U, A_WU, iu, sL, s); var v = faceVel(A_V, A_WV, iv, sD, s); var w = faceVel(A_W, A_WW, iw, sB, s);
  // 旧速度 = 粒子速度（不含重力）；重力加在网格上，再由压力投影抵消
  grid[G_UO + iu] = u; grid[G_VO + iv] = v; grid[G_WO + iw] = w;
  if (kind(s) == 0u && kind(sD) == 0u && atomicLoad(&accum[A_WV + iv]) > 0) { v -= P.a.y * P.a.x; }
  // 水体阻尼（造浪板停止后让晃荡衰减；P.c.y 为阻尼系数 ×1e4）
  let dk = 1.0 - f32(P.c.y) * 1e-4 * P.a.x;
  u *= dk; v *= dk; w *= dk;
  grid[G_U + iu] = u; grid[G_V + iv] = v; grid[G_W + iw] = w;
}

@compute @workgroup_size(4, 4, 4)
fn divergence(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let j = i32(gid.y); let k = i32(gid.z);
  if (!inb(i, j, k)) { return; }
  let c = ci(i, j, k);
  var dv = 0.0;
  if (isFluid(solid[c])) {
    let u0 = grid[G_U + ui(i, j, k)]; let v0 = grid[G_V + vi(i, j, k)]; let w0 = grid[G_W + wi(i, j, k)];
    let u1 = select(0.0, grid[G_U + ui(i + 1, j, k)], i + 1 < NX);
    let v1 = select(0.0, grid[G_V + vi(i, j + 1, k)], j + 1 < NY);
    let w1 = select(0.0, grid[G_W + wi(i, j, k + 1)], k + 1 < NZ);
    dv = u1 - u0 + v1 - v0 + w1 - w0;
  }
  grid[G_DIV + c] = dv;
}

fn rbStep(i: i32, j: i32, k: i32) {
  let c = ci(i, j, k); let s = solid[c];
  if (!isFluid(s)) { grid[G_P + c] = 0.0; return; }
  var sum = 0.0; var n = 0.0;
  var t = solidAt(i - 1, j, k); if (kind(t) == 0u) { n += 1.0; if (isFluid(t)) { sum += grid[G_P + ci(i - 1, j, k)]; } }
  t = solidAt(i + 1, j, k); if (kind(t) == 0u) { n += 1.0; if (isFluid(t)) { sum += grid[G_P + ci(i + 1, j, k)]; } }
  t = solidAt(i, j - 1, k); if (kind(t) == 0u) { n += 1.0; if (isFluid(t)) { sum += grid[G_P + ci(i, j - 1, k)]; } }
  t = solidAt(i, j + 1, k); if (kind(t) == 0u) { n += 1.0; if (isFluid(t)) { sum += grid[G_P + ci(i, j + 1, k)]; } }
  t = solidAt(i, j, k - 1); if (kind(t) == 0u) { n += 1.0; if (isFluid(t)) { sum += grid[G_P + ci(i, j, k - 1)]; } }
  t = solidAt(i, j, k + 1); if (kind(t) == 0u) { n += 1.0; if (isFluid(t)) { sum += grid[G_P + ci(i, j, k + 1)]; } }
  // Σ(p_c − p_n) = −D_c （D_c 为净流出量）：压缩的格子压力为正
  if (n > 0.0) { let p0 = grid[G_P + c]; grid[G_P + c] = p0 + 1.7 * ((sum - grid[G_DIV + c]) / n - p0); }
}
@compute @workgroup_size(4, 4, 4)
fn rbRed(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let j = i32(gid.y); let k = i32(gid.z);
  if (!inb(i, j, k) || ((i + j + k) & 1) != 0) { return; }
  rbStep(i, j, k);
}
@compute @workgroup_size(4, 4, 4)
fn rbBlack(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let j = i32(gid.y); let k = i32(gid.z);
  if (!inb(i, j, k) || ((i + j + k) & 1) != 1) { return; }
  rbStep(i, j, k);
}

@compute @workgroup_size(4, 4, 4)
fn project(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let j = i32(gid.y); let k = i32(gid.z);
  if (!inb(i, j, k)) { return; }
  let c = ci(i, j, k); let s = solid[c]; let f = isFluid(s);
  let pc = grid[G_P + c];
  let sL = solidAt(i - 1, j, k); let sD = solidAt(i, j - 1, k); let sB = solidAt(i, j, k - 1);
  // 面速度 u = u* − (p_右 − p_左)：每个面只由它右侧/上侧/前侧的格子更新一次
  if (kind(s) == 0u && kind(sL) == 0u) {
    let pl = grid[G_P + ci(i - 1, j, k)];
    if (f || isFluid(sL)) { grid[G_U + ui(i, j, k)] -= pc - pl; }
  }
  if (kind(s) == 0u && kind(sD) == 0u) {
    let pd = grid[G_P + ci(i, j - 1, k)];
    if (f || isFluid(sD)) { grid[G_V + vi(i, j, k)] -= pc - pd; }
  }
  if (kind(s) == 0u && kind(sB) == 0u) {
    let pb = grid[G_P + ci(i, j, k - 1)];
    if (f || isFluid(sB)) { grid[G_W + wi(i, j, k)] -= pc - pb; }
  }
}

@compute @workgroup_size(4, 4, 4)
fn extrapolate(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let j = i32(gid.y); let k = i32(gid.z);
  if (!inb(i, j, k)) { return; }
  let s = solid[ci(i, j, k)];
  let sL = solidAt(i - 1, j, k); let sD = solidAt(i, j - 1, k); let sB = solidAt(i, j, k - 1);
  // u
  if (kind(s) == 0u && kind(sL) == 0u && atomicLoad(&accum[A_WU + ui(i, j, k)]) == 0) {
    var sum = 0.0; var cnt = 0.0;
    if (i + 1 <= NX && atomicLoad(&accum[A_WU + ui(i + 1, j, k)]) > 0) { sum += grid[G_U + ui(i + 1, j, k)]; cnt += 1.0; }
    if (i - 1 >= 0 && atomicLoad(&accum[A_WU + ui(i - 1, j, k)]) > 0) { sum += grid[G_U + ui(i - 1, j, k)]; cnt += 1.0; }
    if (j + 1 < NY && atomicLoad(&accum[A_WU + ui(i, j + 1, k)]) > 0) { sum += grid[G_U + ui(i, j + 1, k)]; cnt += 1.0; }
    if (j - 1 >= 0 && atomicLoad(&accum[A_WU + ui(i, j - 1, k)]) > 0) { sum += grid[G_U + ui(i, j - 1, k)]; cnt += 1.0; }
    if (k + 1 < NZ && atomicLoad(&accum[A_WU + ui(i, j, k + 1)]) > 0) { sum += grid[G_U + ui(i, j, k + 1)]; cnt += 1.0; }
    if (k - 1 >= 0 && atomicLoad(&accum[A_WU + ui(i, j, k - 1)]) > 0) { sum += grid[G_U + ui(i, j, k - 1)]; cnt += 1.0; }
    if (cnt > 0.0) { let val = sum / cnt; grid[G_U + ui(i, j, k)] = val; grid[G_UO + ui(i, j, k)] = val; atomicStore(&accum[A_WU + ui(i, j, k)], 1); }
  }
  // v
  if (kind(s) == 0u && kind(sD) == 0u && atomicLoad(&accum[A_WV + vi(i, j, k)]) == 0) {
    var sum = 0.0; var cnt = 0.0;
    if (j + 1 <= NY && atomicLoad(&accum[A_WV + vi(i, j + 1, k)]) > 0) { sum += grid[G_V + vi(i, j + 1, k)]; cnt += 1.0; }
    if (j - 1 >= 0 && atomicLoad(&accum[A_WV + vi(i, j - 1, k)]) > 0) { sum += grid[G_V + vi(i, j - 1, k)]; cnt += 1.0; }
    if (i + 1 < NX && atomicLoad(&accum[A_WV + vi(i + 1, j, k)]) > 0) { sum += grid[G_V + vi(i + 1, j, k)]; cnt += 1.0; }
    if (i - 1 >= 0 && atomicLoad(&accum[A_WV + vi(i - 1, j, k)]) > 0) { sum += grid[G_V + vi(i - 1, j, k)]; cnt += 1.0; }
    if (k + 1 < NZ && atomicLoad(&accum[A_WV + vi(i, j, k + 1)]) > 0) { sum += grid[G_V + vi(i, j, k + 1)]; cnt += 1.0; }
    if (k - 1 >= 0 && atomicLoad(&accum[A_WV + vi(i, j, k - 1)]) > 0) { sum += grid[G_V + vi(i, j, k - 1)]; cnt += 1.0; }
    if (cnt > 0.0) { let val = sum / cnt; grid[G_V + vi(i, j, k)] = val; grid[G_VO + vi(i, j, k)] = val; atomicStore(&accum[A_WV + vi(i, j, k)], 1); }
  }
  // w
  if (kind(s) == 0u && kind(sB) == 0u && atomicLoad(&accum[A_WW + wi(i, j, k)]) == 0) {
    var sum = 0.0; var cnt = 0.0;
    if (k + 1 <= NZ && atomicLoad(&accum[A_WW + wi(i, j, k + 1)]) > 0) { sum += grid[G_W + wi(i, j, k + 1)]; cnt += 1.0; }
    if (k - 1 >= 0 && atomicLoad(&accum[A_WW + wi(i, j, k - 1)]) > 0) { sum += grid[G_W + wi(i, j, k - 1)]; cnt += 1.0; }
    if (i + 1 < NX && atomicLoad(&accum[A_WW + wi(i + 1, j, k)]) > 0) { sum += grid[G_W + wi(i + 1, j, k)]; cnt += 1.0; }
    if (i - 1 >= 0 && atomicLoad(&accum[A_WW + wi(i - 1, j, k)]) > 0) { sum += grid[G_W + wi(i - 1, j, k)]; cnt += 1.0; }
    if (j + 1 < NY && atomicLoad(&accum[A_WW + wi(i, j + 1, k)]) > 0) { sum += grid[G_W + wi(i, j + 1, k)]; cnt += 1.0; }
    if (j - 1 >= 0 && atomicLoad(&accum[A_WW + wi(i, j - 1, k)]) > 0) { sum += grid[G_W + wi(i, j - 1, k)]; cnt += 1.0; }
    if (cnt > 0.0) { let val = sum / cnt; grid[G_W + wi(i, j, k)] = val; grid[G_WO + wi(i, j, k)] = val; atomicStore(&accum[A_WW + wi(i, j, k)], 1); }
  }
}

fn samp(base: u32, g: vec3f, dim: vec3i) -> f32 {
  let fl = floor(g); let b = vec3i(fl); let f = g - fl;
  var s = 0.0;
  for (var c = 0; c < 8; c++) {
    let d = vec3i(c & 1, (c >> 1) & 1, (c >> 2) & 1);
    let q = clamp(b + d, vec3i(0), dim - vec3i(1));
    let w = mix(vec3f(1.0) - f, f, vec3f(d));
    s += w.x * w.y * w.z * grid[base + u32(q.x + dim.x * (q.y + dim.y * q.z))];
  }
  return s;
}
fn sampVel(base: u32, pos: vec3f) -> vec3f {
  let g = (pos - P.o.xyz) / P.o.w;
  return vec3f(samp(base, g - vec3f(0.0, 0.5, 0.5), vec3i(NX + 1, NY, NZ)),
               samp(base + (G_V - G_U), g - vec3f(0.5, 0.0, 0.5), vec3i(NX, NY + 1, NZ)),
               samp(base + (G_W - G_U), g - vec3f(0.5, 0.5, 0.0), vec3i(NX, NY, NZ + 1)));
}

@compute @workgroup_size(64)
fn g2p(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= P.n.w) { return; }
  var p = parts[i];
  var pos = p.pos; var vel = p.vel;
  if (!(pos.x == pos.x && pos.y == pos.y && pos.z == pos.z)) { pos = P.o.xyz + vec3f(0.62, 0.45, 0.19); vel = vec3f(0.0); }
  let h = P.o.w; let dt = P.a.x;
  let un = sampVel(G_U, pos); let uo = sampVel(G_UO, pos);
  var v = mix(un, vel + (un - uo), P.b.x);
  var vm = sampVel(G_U, pos + v * (0.5 * dt));
  // 飞出网格顶部的水花不在网格里：直接施加重力（网格上的重力只作用于有粒子权重的面）
  if (pos.y > P.o.y + f32(NY) * h) { v = p.vel; v.y -= P.a.y * dt; vm = v; }
  vel = v;
  pos += vm * dt;
  let m = 0.3 * h;
  // 槽壁：四周与槽底夹住；顶部是敞口的，飞出的水花落回来
  pos = clamp(pos, P.o.xyz + vec3f(m), P.o.xyz + vec3f(f32(NX), 1.0e6, f32(NZ)) * h - vec3f(m));
  // 运动固体（球、造浪板）
  for (var q = 0u; q < P.c.x; q++) {
    let M = movers[q];
    if (M.vel.w > 0.5) {
      let d = pos - M.pos.xyz;
      if (all(abs(d) < M.half.xyz + vec3f(m))) { let sx = select(-1.0, 1.0, d.x >= 0.0); pos.x = M.pos.x + sx * (M.half.x + m); vel.x = M.vel.x; }
    } else {
      let d = pos - M.pos.xyz; let l = length(d); let rr = M.pos.w + m;
      if (l < rr) {
        let n = d / max(l, 1e-6); pos = M.pos.xyz + n * rr;
        let vn = dot(vel - M.vel.xyz, n); if (vn < 0.0) { vel -= n * vn; }
      }
    }
  }
  // 静态地形
  let th = terrainH(pos.xz);
  if (pos.y < th + m) { pos.y = th + m; if (vel.y < 0.0) { vel.y = 0.0; } vel = vel * 0.995; }
  let sp = length(vel); if (sp > 8.0) { vel *= 8.0 / sp; }
  let cc = clamp(vec3i(floor((pos - P.o.xyz) / h)), vec3i(0), vec3i(NX - 1, NY - 1, NZ - 1));
  let d = grid[G_DENS + ci(cc.x, cc.y, cc.z)];
  var foam = p.foam;
  if (d < 0.45 * P.a.w && sp > 0.45) { foam = min(foam + P.b.z * dt, 1.0); }
  foam = max(foam - P.b.w * dt, 0.0);
  p.pos = pos; p.vel = vel; p.foam = foam; p.dens = d;
  parts[i] = p;
}

@compute @workgroup_size(64)
fn densityCorrect(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= P.n.w) { return; }
  var p = parts[i];
  let h = P.o.w; let n0 = P.a.w;
  let g = (p.pos - P.o.xyz) / h - vec3f(0.5);
  let b = clamp(vec3i(floor(g)), vec3i(0), vec3i(NX - 1, NY - 1, NZ - 1));
  let d = grid[G_DENS + ci(b.x, b.y, b.z)];
  if (d < 0.3 * n0 || d > 3.0 * n0) { return; }
  let xm = max(b.x - 1, 0); let xp = min(b.x + 1, NX - 1); let ym = max(b.y - 1, 0); let yp = min(b.y + 1, NY - 1); let zm = max(b.z - 1, 0); let zp = min(b.z + 1, NZ - 1);
  // 固体邻居按同密度处理（否则底部粒子会被“推离”槽底）
  let cXm = ci(xm, b.y, b.z); let cXp = ci(xp, b.y, b.z); let cYm = ci(b.x, ym, b.z); let cYp = ci(b.x, yp, b.z); let cZm = ci(b.x, b.y, zm); let cZp = ci(b.x, b.y, zp);
  // 自由面附近不做修正（表层密度天然偏低，修正会把表层粒子吸进内部）
  if (!isFluid(solid[cXm]) || !isFluid(solid[cXp]) || !isFluid(solid[cYm]) || !isFluid(solid[cYp]) || !isFluid(solid[cZm]) || !isFluid(solid[cZp])) { return; }
  let dXm = select(grid[G_DENS + cXm], d, kind(solid[cXm]) != 0u);
  let dXp = select(grid[G_DENS + cXp], d, kind(solid[cXp]) != 0u);
  let dYm = select(grid[G_DENS + cYm], d, kind(solid[cYm]) != 0u);
  let dYp = select(grid[G_DENS + cYp], d, kind(solid[cYp]) != 0u);
  let dZm = select(grid[G_DENS + cZm], d, kind(solid[cZm]) != 0u);
  let dZp = select(grid[G_DENS + cZp], d, kind(solid[cZp]) != 0u);
  let gr = vec3f(dXp - dXm, dYp - dYm, dZp - dZm);
  let gl = length(gr);
  if (gl < 0.05) { return; }
  let ds = (d + dXm + dXp + dYm + dYp + dZm + dZp) / 7.0;
  // 只把过密处的粒子往外推（不做吸引：吸引会把槽底/壁面附近的粒子抽走）
  let k = clamp(P.b.y * (ds - n0) / n0, 0.0, 0.08);
  var pos = p.pos - (gr / gl) * (k * h);
  pos = clamp(pos, P.o.xyz + vec3f(0.3 * h), P.o.xyz + vec3f(f32(NX), f32(NY), f32(NZ)) * h - vec3f(0.3 * h));
  p.pos = pos; parts[i] = p;
}

@compute @workgroup_size(64)
fn surf(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= P.n.w) { return; }
  let p = parts[i];
  if (p.pos.y > P.o.y + f32(NY) * P.o.w) { return; }
  let col = clamp(vec2i(floor((p.pos.xz - P.o.xz) / P.o.w)), vec2i(0), vec2i(NX - 1, NZ - 1));
  let q = A_SURF + 2u * u32(col.x + NX * col.y);
  atomicMax(&accum[q], i32(p.pos.y * 100000.0));
  atomicAdd(&accum[q + 1u], i32(p.foam * 4096.0));
}

fn surfH(i: i32, k: i32) -> f32 {
  let v = atomicLoad(&accum[A_SURF + 2u * u32(i + NX * k)]);
  if (v < -500000) { return P.o.y + terrainH(P.o.xz + (vec2f(f32(i), f32(k)) + 0.5) * P.o.w); }
  return f32(v) / 100000.0;
}
@compute @workgroup_size(4, 4, 4)
fn surfBlur(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let k = i32(gid.y);
  if (i >= NX || k >= NZ) { return; }
  var s = 0.0; var ws = 0.0;
  for (var dz = -2; dz <= 2; dz++) { for (var dx = -2; dx <= 2; dx++) {
    let q = clamp(vec2i(i + dx, k + dz), vec2i(0), vec2i(NX - 1, NZ - 1));
    let w = exp(-f32(dx * dx + dz * dz) / 7.0);
    s += w * surfH(q.x, q.y); ws += w;
  } }
  let col = u32(i + NX * k);
  grid[G_SURF + col] = s / ws;
  grid[G_SURF + u32(NX * NZ) + col] = clamp(f32(atomicLoad(&accum[A_SURF + 2u * col + 1u])) / 4096.0 / 48.0, 0.0, 1.0);
}
@compute @workgroup_size(4, 4, 4)
fn surfWrite(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let k = i32(gid.y);
  if (i >= NX || k >= NZ) { return; }
  let col = u32(i + NX * k);
  let xm = max(i - 1, 0); let xp = min(i + 1, NX - 1); let zm = max(k - 1, 0); let zp = min(k + 1, NZ - 1);
  let gx = (grid[G_SURF + u32(xp + NX * k)] - grid[G_SURF + u32(xm + NX * k)]) / (f32(xp - xm) * P.o.w);
  let gz = (grid[G_SURF + u32(i + NX * zp)] - grid[G_SURF + u32(i + NX * zm)]) / (f32(zp - zm) * P.o.w);
  textureStore(caustOut, vec2i(i, k), vec4f(grid[G_SURF + col], gx, gz, grid[G_SURF + u32(NX * NZ) + col]));
}

@compute @workgroup_size(1)
fn ballForces(@builtin(global_invocation_id) gid: vec3u) {
  let m = gid.x; if (m >= P.c.x) { return; }
  let M = movers[m];
  let ext = select(vec3f(M.pos.w), M.half.xyz, M.vel.w > 0.5);
  let c0 = max(vec3i(floor((M.pos.xyz - ext - P.o.xyz) / P.o.w)), vec3i(0));
  let c1 = min(vec3i(floor((M.pos.xyz + ext - P.o.xyz) / P.o.w)), vec3i(NX - 1, NY - 1, NZ - 1));
  var F = vec3f(0.0); var vs = vec3f(0.0); var cnt = 0.0;
  let nmax = vec3i(NX - 1, NY - 1, NZ - 1);
  for (var k = c0.z; k <= c1.z; k++) { for (var j = c0.y; j <= c1.y; j++) { for (var i = c0.x; i <= c1.x; i++) {
    if (kind(solid[ci(i, j, k)]) != 2u + m) { continue; }
    var nb = vec3i(i - 1, j, k);
    if (all(nb >= vec3i(0)) && all(nb <= nmax) && isFluid(solid[ci(nb.x, nb.y, nb.z)])) {
      F.x += grid[G_P + ci(nb.x, nb.y, nb.z)];
      vs += 0.5 * vec3f(grid[G_U + ui(nb.x, nb.y, nb.z)] + grid[G_U + ui(nb.x + 1, nb.y, nb.z)], grid[G_V + vi(nb.x, nb.y, nb.z)] + grid[G_V + vi(nb.x, nb.y + 1, nb.z)], grid[G_W + wi(nb.x, nb.y, nb.z)] + grid[G_W + wi(nb.x, nb.y, nb.z + 1)]); cnt += 1.0;
    }
    nb = vec3i(i + 1, j, k);
    if (all(nb >= vec3i(0)) && all(nb <= nmax) && isFluid(solid[ci(nb.x, nb.y, nb.z)])) {
      F.x -= grid[G_P + ci(nb.x, nb.y, nb.z)];
      vs += 0.5 * vec3f(grid[G_U + ui(nb.x, nb.y, nb.z)] + grid[G_U + ui(nb.x + 1, nb.y, nb.z)], grid[G_V + vi(nb.x, nb.y, nb.z)] + grid[G_V + vi(nb.x, nb.y + 1, nb.z)], grid[G_W + wi(nb.x, nb.y, nb.z)] + grid[G_W + wi(nb.x, nb.y, nb.z + 1)]); cnt += 1.0;
    }
    nb = vec3i(i, j - 1, k);
    if (all(nb >= vec3i(0)) && all(nb <= nmax) && isFluid(solid[ci(nb.x, nb.y, nb.z)])) {
      F.y += grid[G_P + ci(nb.x, nb.y, nb.z)];
      vs += 0.5 * vec3f(grid[G_U + ui(nb.x, nb.y, nb.z)] + grid[G_U + ui(nb.x + 1, nb.y, nb.z)], grid[G_V + vi(nb.x, nb.y, nb.z)] + grid[G_V + vi(nb.x, nb.y + 1, nb.z)], grid[G_W + wi(nb.x, nb.y, nb.z)] + grid[G_W + wi(nb.x, nb.y, nb.z + 1)]); cnt += 1.0;
    }
    nb = vec3i(i, j + 1, k);
    if (all(nb >= vec3i(0)) && all(nb <= nmax) && isFluid(solid[ci(nb.x, nb.y, nb.z)])) {
      F.y -= grid[G_P + ci(nb.x, nb.y, nb.z)];
      vs += 0.5 * vec3f(grid[G_U + ui(nb.x, nb.y, nb.z)] + grid[G_U + ui(nb.x + 1, nb.y, nb.z)], grid[G_V + vi(nb.x, nb.y, nb.z)] + grid[G_V + vi(nb.x, nb.y + 1, nb.z)], grid[G_W + wi(nb.x, nb.y, nb.z)] + grid[G_W + wi(nb.x, nb.y, nb.z + 1)]); cnt += 1.0;
    }
    nb = vec3i(i, j, k - 1);
    if (all(nb >= vec3i(0)) && all(nb <= nmax) && isFluid(solid[ci(nb.x, nb.y, nb.z)])) {
      F.z += grid[G_P + ci(nb.x, nb.y, nb.z)];
      vs += 0.5 * vec3f(grid[G_U + ui(nb.x, nb.y, nb.z)] + grid[G_U + ui(nb.x + 1, nb.y, nb.z)], grid[G_V + vi(nb.x, nb.y, nb.z)] + grid[G_V + vi(nb.x, nb.y + 1, nb.z)], grid[G_W + wi(nb.x, nb.y, nb.z)] + grid[G_W + wi(nb.x, nb.y, nb.z + 1)]); cnt += 1.0;
    }
    nb = vec3i(i, j, k + 1);
    if (all(nb >= vec3i(0)) && all(nb <= nmax) && isFluid(solid[ci(nb.x, nb.y, nb.z)])) {
      F.z -= grid[G_P + ci(nb.x, nb.y, nb.z)];
      vs += 0.5 * vec3f(grid[G_U + ui(nb.x, nb.y, nb.z)] + grid[G_U + ui(nb.x + 1, nb.y, nb.z)], grid[G_V + vi(nb.x, nb.y, nb.z)] + grid[G_V + vi(nb.x, nb.y + 1, nb.z)], grid[G_W + wi(nb.x, nb.y, nb.z)] + grid[G_W + wi(nb.x, nb.y, nb.z + 1)]); cnt += 1.0;
    }
  } } }
  forces[2u * m] = vec4f(F * (RHO * P.o.w * P.o.w * P.o.w / P.a.x), cnt);
  forces[2u * m + 1u] = vec4f(vs / max(cnt, 1.0), 0.0);
}
`;

  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  class FluidSim {
    constructor() {
      this.time = 0;
      this.balls = [];
      this.densities = [250, 620, 1000, 1800, 3200];
      this.amplitude = 0.03; this.frequency = 1.25;
      this.waveOn = false; this.waveEnv = 0; this.phase = -Math.PI / 2;
      this.paddle = { x: PAD_X0, v: 0 };
      this.nParticles = 0;
      this.iterations = 8;
      this.flip = 0.94; this.densK = 0;
      this.events = [];
      this.surf = new Float32Array(NX * NZ);
      this.surfRMS = 0; this.surfMax = 0;
      this.moverData = new Float32Array(MAX_MOVERS * 12);
      this.forceData = new Float32Array(MAX_MOVERS * 8);
      this.ballData = new Float32Array(MAX_MOVERS * 40);
      this.lastDt = 0;
      this.pd = new Float32Array(20); this.pu = new Uint32Array(this.pd.buffer);
    }

    async init() {
      const d = G.device;
      const mod = await G.shader(WGSL, 'fluidSim');
      this.mod = mod;
      const lay = G.layout(['uniform', 'storage', 'storage', 'storage', 'storage', 'ro', 'storage']);
      const layT = G.layout(['texW']);
      this.lay = lay; this.layT = layT;
      this.p = {};
      for (const e of ['clearAccum', 'resetSolid', 'markMovers', 'p2g', 'classify', 'normalize', 'divergence', 'rbRed', 'rbBlack', 'project', 'extrapolate', 'g2p', 'densityCorrect', 'surf', 'surfBlur', 'ballForces']) this.p[e] = G.compute(lay, mod, e);
      this.p.surfWrite = d.createComputePipeline({ layout: G.pipelineLayout([lay, layT]), compute: { module: mod, entryPoint: 'surfWrite' } });
      this.params = G.uniformBuf(80, 'fparams');
      this.bParts = G.buffer(NP_CAP * 32, G.U.STORAGE | G.U.COPY_DST | G.U.COPY_SRC, 'fparts');
      this.bGrid = G.buffer(NG * 4, G.U.STORAGE | G.U.COPY_DST | G.U.COPY_SRC, 'fgrid');
      this.bAccum = G.buffer(NA * 4, G.U.STORAGE | G.U.COPY_DST, 'faccum');
      this.bSolid = G.buffer(NC * 4, G.U.STORAGE | G.U.COPY_DST | G.U.COPY_SRC, 'fsolid');
      this.bMovers = G.buffer(MAX_MOVERS * 48, G.U.STORAGE | G.U.COPY_DST, 'fmovers');
      this.bForces = G.buffer(MAX_MOVERS * 32, G.U.STORAGE | G.U.COPY_DST | G.U.COPY_SRC, 'fforces');
      this.bBalls = G.buffer(MAX_MOVERS * 160, G.U.STORAGE | G.U.COPY_DST, 'fballs');
      this.stage = G.buffer(MAX_MOVERS * 32 + NX * NZ * 4, G.U.MAP_READ | G.U.COPY_DST, 'fstage');
      this.caustTex = G.texture(NX, NZ, 'rgba16float', G.T.STORAGE_BINDING | G.T.TEXTURE_BINDING, 'caust');
      this.caustView = this.caustTex.createView();
      this.bg = G.bindGroup(lay, [this.params, this.bParts, this.bGrid, this.bAccum, this.bSolid, this.bMovers, this.bForces]);
      this.bgT = G.bindGroup(layT, [this.caustView]);
      this.zeroP = new Float32Array(NC);
      if (G.FluidMG) await G.FluidMG.init(this);
    }

    initParticles() {
      const data = new Float32Array(NP_CAP * 8);
      const rnd = rng(20240601);
      let n = 0;
      // 每格 4 个粒子（分层抖动），水面以下 0.30 m
      const TET = [[0.25, 0.25, 0.25], [0.75, 0.75, 0.25], [0.75, 0.25, 0.75], [0.25, 0.75, 0.75]];
      for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const yc = (j + 0.5) * H;
        if (yc > WATER) continue;
        const x = (i + 0.5) * H, z = (k + 0.5) * H;
        // 与 resetSolid 的固体判定保持一致：凡是中心高于地形的格子都放粒子，否则底部会出现“空气格”
        if (x < PAD_X0) continue; // 造浪板及其后方腔室不注水
        for (let q = 0; q < 4; q++) {
          const px = (i + TET[q][0] + (rnd() - 0.5) * 0.22) * H, pz = (k + TET[q][2] + (rnd() - 0.5) * 0.22) * H;
          let py = (j + TET[q][1] + (rnd() - 0.5) * 0.22) * H;
          // 地形高于粒子时，把粒子按比例挪到本格的液体部分（避免在地形表面堆成一团）
          const th = terrainH(O[0] + px, O[2] + pz) + 0.03 * H;
          if (py < th) py = th + Math.min(0.97, Math.max(0.03, (py - (j * H)) / H)) * ((j + 1) * H - th);
          const o = n * 8;
          data[o] = O[0] + px; data[o + 1] = O[1] + py; data[o + 2] = O[2] + pz; data[o + 3] = 0;
          data[o + 4] = 0; data[o + 5] = 0; data[o + 6] = 0; data[o + 7] = 4;
          n++;
        }
      }
      this.nParticles = n;
      this.initialParts = data.slice(0, n * 8);
      G.write(this.bParts, data);
    }

    reset() {
      this.time = 0; this.events = [];
      this.waveEnv = 0; this.phase = -Math.PI / 2; this.paddle.x = PAD_X0; this.paddle.v = 0; this.dampCur = this.waveOn ? 0.02 : 0.24;
      this.balls = [];
      this.forceData.fill(0);
      G.write(this.bForces, this.forceData);
      G.write(this.bGrid, new Float32Array(NG));
      G.write(this.bAccum, new Int32Array(NA));
      this.lastDt = 0;
      this.initParticles();
      this.writeMovers();
      this.writeBalls();
    }

    releaseBalls(height) {
      this.balls = [];
      const rnd = rng(977);
      const base = height !== undefined ? height : 0.16;
      for (let c = 0; c < PER_GROUP; c++) {
        const order = [0, 1, 2, 3, 4];
        for (let q = order.length - 1; q > 0; q--) { const r = Math.floor(rnd() * (q + 1)); const t = order[q]; order[q] = order[r]; order[r] = t; }
        for (let r = 0; r < GROUPS; r++) {
          const g = order[r];
          const lx = 0.20 + c * 0.118 + (rnd() - 0.5) * 0.03;
          const lz = 0.045 + r * 0.071 + (rnd() - 0.5) * 0.012;
          const y = O[1] + WATER + base + rnd() * 0.10;
          const rho = this.densities[g];
          const mass = rho * (4 / 3) * Math.PI * BALL_R * BALL_R * BALL_R;
          this.balls.push({ pos: [O[0] + lx, y, O[2] + lz], vel: [0, 0, 0], r: BALL_R, rho, mass, group: g, quat: [0, 0, 0, 1], F: [0, 0, 0], fvel: [0, 0, 0], fcnt: 0, wet: false, age: 0 });
        }
      }
      this.writeMovers(); this.writeBalls();
    }

    setParams(p) {
      if (p.amplitude !== undefined) this.amplitude = p.amplitude;
      if (p.frequency !== undefined) this.frequency = p.frequency;
      if (p.densities) { for (let g = 0; g < GROUPS; g++) if (p.densities[g] !== undefined) this.densities[g] = p.densities[g]; for (const b of this.balls) { b.rho = this.densities[b.group]; b.mass = b.rho * (4 / 3) * Math.PI * b.r * b.r * b.r; } }
      if (p.waveOn !== undefined) this.waveOn = p.waveOn;
    }

    updatePaddle(dt) {
      const target = this.waveOn ? 1 : 0;
      const rate = dt / 0.7;
      this.waveEnv += G.clamp(target - this.waveEnv, -rate, rate);
      const w = 2 * Math.PI * this.frequency;
      this.phase += w * dt;
      if (this.phase > 1e4) this.phase -= 2 * Math.PI * Math.floor(this.phase / (2 * Math.PI));
      const A = this.amplitude * this.waveEnv;
      const nx = PAD_X0 + A * Math.sin(this.phase);
      this.paddle.v = (nx - this.paddle.x) / dt;
      this.paddle.x = nx;
    }

    stepBalls(dt) {
      const balls = this.balls, g = 9.81;
      const px = O[0] + this.paddle.x;
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        const V = (4 / 3) * Math.PI * b.r * b.r * b.r;
        const meff = b.mass + 0.5 * RHO * V;
        let Fx = b.F[0], Fy = b.F[1], Fz = b.F[2];
        // 显式流固耦合的稳定化：流体压力在一个子步内最多把球与流体的相对速度改变一半（不会反向，静水浮力始终允许）
        const vrel = b.fcnt > 0 ? Math.hypot(b.vel[0] - b.fvel[0], b.vel[1] - b.fvel[1], b.vel[2] - b.fvel[2]) : Math.hypot(b.vel[0], b.vel[1], b.vel[2]);
        const fmax = meff * (0.5 * vrel / dt + 14.7);
        const fm = Math.hypot(Fx, Fy, Fz);
        if (fm > fmax) { const sc = fmax / fm; Fx *= sc; Fy *= sc; Fz *= sc; }
        let ax = Fx / meff, ay = Fy / meff - g, az = Fz / meff;
        if (b.fcnt > 0) {
          const rx = b.vel[0] - b.fvel[0], ry = b.vel[1] - b.fvel[1], rz = b.vel[2] - b.fvel[2];
          const sp = Math.hypot(rx, ry, rz);
          const k = (0.5 * RHO * 0.4 * Math.PI * b.r * b.r * sp + 0.02 * RHO * b.r * b.r) / meff;
          ax -= k * rx; ay -= k * ry; az -= k * rz;
        }
        b.vel[0] += ax * dt; b.vel[1] += ay * dt; b.vel[2] += az * dt;
        const sp = Math.hypot(b.vel[0], b.vel[1], b.vel[2]);
        if (sp > 5) { const s = 5 / sp; b.vel[0] *= s; b.vel[1] *= s; b.vel[2] *= s; }
        const py0 = b.pos[1];
        b.pos[0] += b.vel[0] * dt; b.pos[1] += b.vel[1] * dt; b.pos[2] += b.vel[2] * dt;
        b.age += dt;
        // 槽壁
        const r = b.r;
        if (b.pos[0] < O[0] + r) { b.pos[0] = O[0] + r; if (b.vel[0] < 0) b.vel[0] *= -0.3; }
        if (b.pos[0] > O[0] + LX - r) { b.pos[0] = O[0] + LX - r; if (b.vel[0] > 0) b.vel[0] *= -0.3; }
        if (b.pos[2] < O[2] + r) { b.pos[2] = O[2] + r; if (b.vel[2] < 0) b.vel[2] *= -0.3; }
        if (b.pos[2] > O[2] + LZ - r) { b.pos[2] = O[2] + LZ - r; if (b.vel[2] > 0) b.vel[2] *= -0.3; }
        if (b.pos[1] < O[1] + r) { b.pos[1] = O[1] + r; if (b.vel[1] < 0) b.vel[1] *= -0.3; }
        // 造浪板
        if (b.pos[0] - r < px && b.pos[0] > px - PAD_T - r) { b.pos[0] = px + r; if (b.vel[0] < this.paddle.v) b.vel[0] = this.paddle.v + (this.paddle.v - b.vel[0]) * 0.3; }
        // 地形
        const th = terrainH(b.pos[0], b.pos[2]);
        if (b.pos[1] - r < th) {
          const e = 0.004;
          const nx = -(terrainH(b.pos[0] + e, b.pos[2]) - terrainH(b.pos[0] - e, b.pos[2])) / (2 * e), nz = -(terrainH(b.pos[0], b.pos[2] + e) - terrainH(b.pos[0], b.pos[2] - e)) / (2 * e);
          const nl = Math.hypot(nx, 1, nz); const ux = nx / nl, uy = 1 / nl, uz = nz / nl;
          const pen = (th - (b.pos[1] - r)) * uy;
          b.pos[0] += ux * pen; b.pos[1] += uy * pen; b.pos[2] += uz * pen;
          const vn = b.vel[0] * ux + b.vel[1] * uy + b.vel[2] * uz;
          if (vn < 0) { const j = -(1 + 0.3) * vn; b.vel[0] += ux * j; b.vel[1] += uy * j; b.vel[2] += uz * j; if (-vn > 0.5) this.events.push({ type: 'clack', mag: Math.min(1, -vn * 0.5), x: b.pos[0] }); }
          const f = Math.max(0, 1 - 0.6 * dt); b.vel[0] *= f; b.vel[2] *= f;
        }
        // 入水
        const h = this.surfHeight(b.pos[0], b.pos[2]);
        const inW = b.pos[1] - r * 0.5 < h;
        if (inW && !b.wet && b.vel[1] < -0.35) this.events.push({ type: 'splash', mag: Math.min(1, -b.vel[1] * Math.sqrt(b.rho / 1000) * 0.45), x: b.pos[0], rho: b.rho });
        b.wet = inW;
        if (py0 - b.pos[1] > 0.2) b.age = 0;
      }
      // 球–球
      for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i], b = balls[j];
        const dx = b.pos[0] - a.pos[0], dy = b.pos[1] - a.pos[1], dz = b.pos[2] - a.pos[2];
        const rr = a.r + b.r; const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= rr * rr || d2 < 1e-12) continue;
        const dl = Math.sqrt(d2), nx = dx / dl, ny = dy / dl, nz = dz / dl;
        const pen = rr - dl; const ma = a.mass, mb = b.mass, mt = ma + mb;
        a.pos[0] -= nx * pen * mb / mt; a.pos[1] -= ny * pen * mb / mt; a.pos[2] -= nz * pen * mb / mt;
        b.pos[0] += nx * pen * ma / mt; b.pos[1] += ny * pen * ma / mt; b.pos[2] += nz * pen * ma / mt;
        const rv = (b.vel[0] - a.vel[0]) * nx + (b.vel[1] - a.vel[1]) * ny + (b.vel[2] - a.vel[2]) * nz;
        if (rv < 0) {
          const jimp = -(1 + 0.45) * rv / (1 / ma + 1 / mb);
          a.vel[0] -= nx * jimp / ma; a.vel[1] -= ny * jimp / ma; a.vel[2] -= nz * jimp / ma;
          b.vel[0] += nx * jimp / mb; b.vel[1] += ny * jimp / mb; b.vel[2] += nz * jimp / mb;
          if (-rv > 0.25) this.events.push({ type: 'clack', mag: Math.min(1, -rv * 0.8), x: a.pos[0] });
        }
      }
    }

    surfHeight(x, z) {
      const i = G.clamp(Math.floor((x - O[0]) / H), 0, NX - 1), k = G.clamp(Math.floor((z - O[2]) / H), 0, NZ - 1);
      return this.surf[i + NX * k];
    }

    writeMovers() {
      const m = this.moverData; m.fill(0);
      // 0: 造浪板（长方体）
      let o = 0;
      m[0] = O[0] + this.paddle.x - PAD_T / 2; m[1] = O[1] + LY / 2; m[2] = O[2] + LZ / 2; m[3] = 0;
      m[4] = this.paddle.v; m[5] = 0; m[6] = 0; m[7] = 1;
      m[8] = PAD_T / 2; m[9] = LY / 2 + 0.01; m[10] = LZ / 2 + 0.01; m[11] = 0;
      for (let i = 0; i < this.balls.length && i + 1 < MAX_MOVERS; i++) {
        const b = this.balls[i]; o = (i + 1) * 12;
        m[o] = b.pos[0]; m[o + 1] = b.pos[1]; m[o + 2] = b.pos[2]; m[o + 3] = b.r;
        m[o + 4] = b.vel[0]; m[o + 5] = b.vel[1]; m[o + 6] = b.vel[2]; m[o + 7] = 0;
        m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = 0; m[o + 11] = 0;
      }
      this.nMovers = Math.min(MAX_MOVERS, 1 + this.balls.length);
      G.write(this.bMovers, m);
    }

    writeBalls() {
      const d = this.ballData; d.fill(0);
      const COL = [[1.0, 0.86, 0.25], [1.0, 0.45, 0.12], [0.20, 0.86, 0.36], [0.16, 0.56, 1.0], [0.62, 0.22, 0.92]];
      for (let i = 0; i < this.balls.length; i++) {
        const b = this.balls[i], o = i * 40;
        d[o] = b.pos[0]; d[o + 1] = b.pos[1]; d[o + 2] = b.pos[2]; d[o + 3] = b.r;
        d[o + 4] = b.vel[0]; d[o + 5] = b.vel[1]; d[o + 6] = b.vel[2]; d[o + 7] = 1 / b.mass;
        d[o + 8] = 0; d[o + 9] = 0; d[o + 10] = 0; d[o + 11] = 1;
        d[o + 24] = 2; d[o + 25] = 1; d[o + 26] = b.rho; d[o + 27] = b.group;
        d[o + 28] = COL[b.group][0]; d[o + 29] = COL[b.group][1]; d[o + 30] = COL[b.group][2]; d[o + 31] = 1;
      }
      G.write(this.bBalls, d);
    }

    async stepFrame(dtFrame, sub) {
      const d = G.device;
      sub = sub || 2;
      const dt = dtFrame / sub;
      this.events = [];
      const wg = (n) => Math.max(1, Math.ceil(n / 64));
      const dx = Math.ceil(NX / 4), dy = Math.ceil(NY / 4), dz = Math.ceil(NZ / 4);
      for (let s = 0; s < sub; s++) {
        this.time += dt;
        this.updatePaddle(dt);
        this.stepBalls(dt);
        this.writeMovers();
        const pd = this.pd, pu = this.pu;
        pd[0] = O[0]; pd[1] = O[1]; pd[2] = O[2]; pd[3] = H;
        pd[4] = dt; pd[5] = 9.81; pd[6] = this.time; pd[7] = 4.0;
        pd[8] = this.flip; pd[9] = this.densK; pd[10] = 5.0; pd[11] = 0.55;
        pu[12] = NX; pu[13] = NY; pu[14] = NZ; pu[15] = this.nParticles;
        // 造浪时阻尼很小；停止造浪后加大阻尼，让水面在几秒内平复
        const dTarget = this.waveOn ? 0.02 : 0.24;
        this.dampCur = this.dampCur === undefined ? dTarget : this.dampCur + G.clamp(dTarget - this.dampCur, -dt * 0.4, dt * 0.4);
        pu[16] = this.nMovers; pu[17] = Math.round(this.dampCur * 10000); pu[18] = 0; pu[19] = 0;
        G.write(this.params, pd);
        if (Math.abs(dt - this.lastDt) > 1e-7) { G.write(this.bGrid, this.zeroP, G_P * 4); this.lastDt = dt; }
        const enc = d.createCommandEncoder();
        const pass = enc.beginComputePass();
        pass.setBindGroup(0, this.bg);
        const run = (name, x, y, z) => { pass.setPipeline(this.p[name]); pass.dispatchWorkgroups(x, y || 1, z || 1); };
        run('clearAccum', dx, dy, dz);
        run('resetSolid', dx, dy, dz);
        run('markMovers', this.nMovers);
        run('p2g', wg(this.nParticles));
        run('classify', dx, dy, dz);
        run('normalize', dx, dy, dz);
        run('divergence', dx, dy, dz);
        if (G.FluidMG) { G.FluidMG.vcycle(this, pass, dx, dy, dz, run); }
        else { for (let it = 0; it < this.iterations; it++) { run('rbRed', dx, dy, dz); run('rbBlack', dx, dy, dz); } }
        run('project', dx, dy, dz);
        for (let it = 0; it < 3; it++) run('extrapolate', dx, dy, dz);
        run('g2p', wg(this.nParticles));
        run('densityCorrect', wg(this.nParticles));
        run('surf', wg(this.nParticles));
        run('surfBlur', dx, dz);
        run('ballForces', this.nMovers);
        pass.setPipeline(this.p.surfWrite); pass.setBindGroup(1, this.bgT); pass.dispatchWorkgroups(dx, dz);
        pass.end();
        d.queue.submit([enc.finish()]);
      }
      this.writeBalls();
      // 回读：球受力 + 水面高度
      const enc = d.createCommandEncoder();
      enc.copyBufferToBuffer(this.bForces, 0, this.stage, 0, MAX_MOVERS * 32);
      enc.copyBufferToBuffer(this.bGrid, G_SURF * 4, this.stage, MAX_MOVERS * 32, NX * NZ * 4);
      d.queue.submit([enc.finish()]);
      await this.stage.mapAsync(GPUMapMode.READ);
      const f = new Float32Array(this.stage.getMappedRange().slice(0));
      this.stage.unmap();
      this.forceData.set(f.subarray(0, MAX_MOVERS * 8));
      this.surf.set(f.subarray(MAX_MOVERS * 8, MAX_MOVERS * 8 + NX * NZ));
      for (let i = 0; i < this.balls.length; i++) {
        const b = this.balls[i], o = (i + 1) * 8;
        b.F[0] = f[o]; b.F[1] = f[o + 1]; b.F[2] = f[o + 2]; b.fcnt = f[o + 3];
        b.fvel[0] = f[o + 4]; b.fvel[1] = f[o + 5]; b.fvel[2] = f[o + 6];
      }
      // 水面起伏统计（音效/界面）
      let sum = 0, sq = 0, mx = 0, cnt = 0;
      const wet = [];
      for (let q = 0; q < NX * NZ; q++) { const h = this.surf[q]; if (h > O[1] + terrainH(O[0] + (q % NX + 0.5) * H, O[2] + (Math.floor(q / NX) + 0.5) * H) + 0.06) { wet.push(h); sum += h; } }
      cnt = Math.max(1, wet.length);
      const mean = sum / cnt;
      for (const h0 of wet) { const h = h0 - mean; sq += h * h; if (Math.abs(h) > mx) mx = Math.abs(h); }
      this.surfRMS = Math.sqrt(sq / cnt); this.surfMax = mx; this.surfMean = mean;
      return this.surfRMS;
    }

    async readParticles() {
      const d = G.device;
      const st = G.buffer(this.nParticles * 32, G.U.MAP_READ | G.U.COPY_DST, 'fstage2');
      const enc = d.createCommandEncoder();
      enc.copyBufferToBuffer(this.bParts, 0, st, 0, this.nParticles * 32);
      d.queue.submit([enc.finish()]);
      await st.mapAsync(GPUMapMode.READ);
      const data = new Float32Array(st.getMappedRange().slice(0));
      st.unmap(); st.destroy();
      return data;
    }
  }

  G.FluidSim = FluidSim;
  G.FluidConst = { NX, NY, NZ, H, O, LX, LY, LZ, WATER, BALL_R, PAD_T, PAD_X0, GROUPS, PER_GROUP, MAX_MOVERS, G_P, G_DIV, terrainH, COLORS: [[1.0, 0.86, 0.25], [1.0, 0.45, 0.12], [0.20, 0.86, 0.36], [0.16, 0.56, 1.0], [0.62, 0.22, 0.92]] };
})();
