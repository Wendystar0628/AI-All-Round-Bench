/* 水体：WebGPU 计算着色器上的 FLIP（粒子—网格混合）求解器 + 屏幕空间流体渲染的 WGSL 源码 */
(function (root) {
  'use strict';
  const W = {};

  W.build = function (C) {
    const CX = C.CX, CY = C.CY, CZ = C.CZ, DX = C.DX, LX = C.LX, LY = C.LY, LZ = C.LZ, RHO = C.RHO;
    const NX = CX + 1, NY = CY + 1, NZ = CZ + 1, NN = NX * NY * NZ, NC = CX * CY * CZ;
    const FS = 16777216.0;
    const PMASS = RHO * DX * DX * DX / 8;
    const PILLAR = C.pillar;
    const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

    const common = /* wgsl */`
const CX: u32 = ${CX}u; const CY: u32 = ${CY}u; const CZ: u32 = ${CZ}u;
const NX: u32 = ${NX}u; const NY: u32 = ${NY}u; const NZ: u32 = ${NZ}u;
const NN: u32 = ${NN}u; const NC: u32 = ${NC}u;
const DX: f32 = ${f(DX)}; const LX: f32 = ${f(LX)}; const LY: f32 = ${f(LY)}; const LZ: f32 = ${f(LZ)};
const RHO: f32 = ${f(RHO)}; const FS: f32 = ${f(FS)}; const PMASS: f32 = ${PMASS};
const PILLAR_C: vec2f = vec2f(${f(PILLAR.x)}, ${f(PILLAR.z)}); const PILLAR_R: f32 = ${f(PILLAR.r)}; const PILLAR_TOP: f32 = ${f(PILLAR.top)};
const REST: f32 = ${f(C.rest)};

struct Particle {
  pos: vec3f, kind: u32,      // 0 水, 1 气泡, 2 刚体球粒子
  vel: vec3f, foam: f32,
  local: vec3f, ball: f32,    // 刚体粒子：球心局部坐标、所属球序号
};
struct Ball {
  c: vec3f, r: f32,
  q: vec4f,
  v: vec3f, mass: f32,
  w: vec3f, flags: u32,       // bit0 在场
  start: u32, count: u32, group: u32, pad: u32,
};
struct Sim {
  dims: vec4u,     // cx, cy, cz, 水粒子数
  prm: vec4f,      // dx, dt, 重力, FLIP 比例
  pad: vec4f,      // 推板位置, 推板速度, 时间, 子步序号
  info: vec4f,     // 球数, 球半径, 静止水位, 阻尼
};
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read_write> P: array<Particle>;
@group(0) @binding(2) var<storage, read_write> PP: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> B: array<Ball>;
@group(0) @binding(4) var<storage, read_write> BF: array<Ball>;

@group(1) @binding(0) var<storage, read_write> gAcc: array<atomic<i32>>;    // 每节点 5 个：水质、刚体质量、动量 xyz；其后是每单元的水粒子计数
@group(1) @binding(1) var<storage, read_write> cData: array<vec4f>;         // 散度, 密度, 类型(0 气 1 水 2 固)
@group(1) @binding(2) var<storage, read_write> gVel: array<vec4f>;          // 每节点 2 个：当前速度、旧速度（w 为节点密度）
@group(1) @binding(3) var<storage, read_write> press: array<f32>;           // 每单元 2 个：压力 A、B

fn terrainH(x: f32, z: f32) -> f32 {
  let a = (x - 1.22) / 0.20;
  let b = (z - 0.2) / 0.2;
  return 0.115 * exp(-a * a) * (1.0 - 0.35 * b * b) + 0.005 * sin(x * 38.0) * smoothstep(0.25, 0.6, x);
}
fn inPillar(p: vec3f) -> bool { return p.y < PILLAR_TOP && length(p.xz - PILLAR_C) < PILLAR_R; }
fn solidNode(p: vec3f) -> bool {
  if (p.x < 0.5 * DX || p.x > LX - 0.5 * DX || p.y < 0.5 * DX || p.z < 0.5 * DX || p.z > LZ - 0.5 * DX) { return true; }
  if (p.y < DX + terrainH(p.x, p.z)) { return true; }
  if (inPillar(p)) { return true; }
  if (p.x < S.pad.x) { return true; }
  return false;
}
fn solidCell(p: vec3f) -> bool {
  if (p.x < DX || p.x > LX - DX || p.y < DX || p.z < DX || p.z > LZ - DX) { return true; }
  if (p.y < DX + terrainH(p.x, p.z)) { return true; }
  if (inPillar(p)) { return true; }
  if (p.x < S.pad.x) { return true; }
  return false;
}
fn solidVel(p: vec3f) -> vec3f {
  if (p.x < S.pad.x && p.x > 0.5 * DX && p.x < LX - 0.5 * DX && p.z > 0.5 * DX && p.z < LZ - 0.5 * DX && p.y > 0.5 * DX) { return vec3f(S.pad.y, 0.0, 0.0); }
  return vec3f(0.0);
}
fn hash2(a: u32, b: u32) -> f32 {
  var h = a * 374761393u + b * 668265263u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return f32(h ^ (h >> 16u)) / 4294967295.0;
}
fn qrot(q: vec4f, v: vec3f) -> vec3f {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}
fn qint(q: vec4f, w: vec3f, dt: f32) -> vec4f {
  let h = w * dt * 0.5;
  let d = vec4f(h.x * q.w + h.y * q.z - h.z * q.y, h.y * q.w + h.z * q.x - h.x * q.z, h.z * q.w + h.x * q.y - h.y * q.x, -h.x * q.x - h.y * q.y - h.z * q.z);
  return normalize(q + d);
}
`;

    const sim = common + /* wgsl */`
@compute @workgroup_size(64)
fn clearGrid(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid.x;
  if (id < NN) {
    atomicStore(&gAcc[id * 5u], 0); atomicStore(&gAcc[id * 5u + 1u], 0);
    atomicStore(&gAcc[id * 5u + 2u], 0); atomicStore(&gAcc[id * 5u + 3u], 0); atomicStore(&gAcc[id * 5u + 4u], 0);
  }
  if (id < NC) { atomicStore(&gAcc[NN * 5u + (id)], 0); }
}

@compute @workgroup_size(64)
fn p2g(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid.x;
  if (id >= arrayLength(&P)) { return; }
  let p = P[id];
  if (p.kind == 1u) { return; }
  var m = PMASS; var isF = 1u;
  if (p.kind == 2u) {
    let b = B[u32(p.ball)];
    if ((b.flags & 1u) == 0u) { return; }
    m = b.mass / f32(b.count); isF = 0u;
  }
  let g = p.pos / DX;
  let b0 = vec3u(clamp(floor(g), vec3f(0.0), vec3f(f32(CX), f32(CY), f32(CZ)) - 1.0));
  let fr = g - vec3f(b0);
  let mv = m * p.vel;
  for (var k = 0u; k < 2u; k++) { for (var j = 0u; j < 2u; j++) { for (var i = 0u; i < 2u; i++) {
    let w = select(1.0 - fr.x, fr.x, i == 1u) * select(1.0 - fr.y, fr.y, j == 1u) * select(1.0 - fr.z, fr.z, k == 1u);
    let n = (b0.x + i) + (b0.y + j) * NX + (b0.z + k) * NX * NY;
    atomicAdd(&gAcc[n * 5u + isF], i32(m * w * FS));
    atomicAdd(&gAcc[n * 5u + 2u], i32(mv.x * w * FS));
    atomicAdd(&gAcc[n * 5u + 3u], i32(mv.y * w * FS));
    atomicAdd(&gAcc[n * 5u + 4u], i32(mv.z * w * FS));
  }}}
  if (isF == 1u) { atomicAdd(&gAcc[NN * 5u + (b0.x + b0.y * CX + b0.z * CX * CY)], 1); }
}

@compute @workgroup_size(64)
fn gridPrep(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid.x;
  if (id >= NN) { return; }
  let i = id % NX; let j = (id / NX) % NY; let k = id / (NX * NY);
  let pos = vec3f(f32(i), f32(j), f32(k)) * DX;
  let mf = f32(atomicLoad(&gAcc[id * 5u])) / FS; let mr = f32(atomicLoad(&gAcc[id * 5u + 1u])) / FS;
  let m = mf + mr;
  var v = vec3f(0.0);
  if (m > 1e-9) { v = vec3f(f32(atomicLoad(&gAcc[id * 5u + 2u])), f32(atomicLoad(&gAcc[id * 5u + 3u])), f32(atomicLoad(&gAcc[id * 5u + 4u]))) / FS / m; }
  gVel[2u * (2u * (id) + 1u)] = vec4f(v, m / (DX * DX * DX));
  if (solidNode(pos)) { v = solidVel(pos); }
  else { v.y -= S.prm.z * S.prm.y; }
  gVel[2u * (id)] = vec4f(v, m / (DX * DX * DX));
}

@compute @workgroup_size(64)
fn cellPrep(@builtin(global_invocation_id) gid: vec3u) {
  let c = gid.x;
  if (c >= NC) { return; }
  let i = c % CX; let j = (c / CX) % CY; let k = c / (CX * CY);
  let ctr = (vec3f(f32(i), f32(j), f32(k)) + 0.5) * DX;
  var ty = 0.0;
  if (solidCell(ctr)) { ty = 2.0; } else if (atomicLoad(&gAcc[NN * 5u + (c)]) > 0) { ty = 1.0; }
  var msum = 0.0; var div = 0.0;
  for (var dz = 0u; dz < 2u; dz++) { for (var dy = 0u; dy < 2u; dy++) { for (var dx = 0u; dx < 2u; dx++) {
    let n = (i + dx) + (j + dy) * NX + (k + dz) * NX * NY;
    let gv = gVel[2u * (n)];
    msum += gv.w;
    div += (select(-1.0, 1.0, dx == 1u) * gv.x + select(-1.0, 1.0, dy == 1u) * gv.y + select(-1.0, 1.0, dz == 1u) * gv.z);
  }}}
  let rho = clamp(msum / 8.0, 0.1 * RHO, 8.0 * RHO);
  cData[c] = vec4f(div / (4.0 * DX), rho, ty, 0.0);
  press[2u * (c)] = select(0.0, press[2u * (c)] * 0.85, ty > 0.5 && ty < 1.5);
}

fn jacobiStep(c: u32, src: ptr<function, array<f32, 1>>) -> f32 { return 0.0; }

@compute @workgroup_size(64)
fn jacobiAB(@builtin(global_invocation_id) gid: vec3u) {
  let c = gid.x;
  if (c >= NC) { return; }
  let cd = cData[c];
  if (cd.z < 0.5 || cd.z > 1.5) { press[2u * (c) + 1u] = 0.0; return; }
  let i = c % CX; let j = (c / CX) % CY; let k = c / (CX * CY);
  let rho = cd.y;
  var num = -cd.x * DX * DX / S.prm.y;
  var den = 0.0;
  if (i > 0u) { let nd = cData[c - 1u]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c - 1u)]; den += a; } }
  if (i < CX - 1u) { let nd = cData[c + 1u]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c + 1u)]; den += a; } }
  if (j > 0u) { let nd = cData[c - CX]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c - CX)]; den += a; } }
  if (j < CY - 1u) { let nd = cData[c + CX]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c + CX)]; den += a; } }
  if (k > 0u) { let nd = cData[c - CX * CY]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c - CX * CY)]; den += a; } }
  if (k < CZ - 1u) { let nd = cData[c + CX * CY]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c + CX * CY)]; den += a; } }
  press[2u * (c) + 1u] = select(0.0, num / den, den > 0.0);
}

@compute @workgroup_size(64)
fn jacobiBA(@builtin(global_invocation_id) gid: vec3u) {
  let c = gid.x;
  if (c >= NC) { return; }
  let cd = cData[c];
  if (cd.z < 0.5 || cd.z > 1.5) { press[2u * (c)] = 0.0; return; }
  let i = c % CX; let j = (c / CX) % CY; let k = c / (CX * CY);
  let rho = cd.y;
  var num = -cd.x * DX * DX / S.prm.y;
  var den = 0.0;
  if (i > 0u) { let nd = cData[c - 1u]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c - 1u) + 1u]; den += a; } }
  if (i < CX - 1u) { let nd = cData[c + 1u]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c + 1u) + 1u]; den += a; } }
  if (j > 0u) { let nd = cData[c - CX]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c - CX) + 1u]; den += a; } }
  if (j < CY - 1u) { let nd = cData[c + CX]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c + CX) + 1u]; den += a; } }
  if (k > 0u) { let nd = cData[c - CX * CY]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c - CX * CY) + 1u]; den += a; } }
  if (k < CZ - 1u) { let nd = cData[c + CX * CY]; if (nd.z < 0.5) { den += 1.0 / rho; } else if (nd.z < 1.5) { let a = 2.0 / (rho + nd.y); num += a * press[2u * (c + CX * CY) + 1u]; den += a; } }
  press[2u * (c)] = select(0.0, num / den, den > 0.0);
}

// 压力梯度：节点速度 = 相邻 4 个面通量的平均；面系数 1/ρ 取两侧单元密度的平均
fn faceGrad(a: u32, b: u32, srcA: bool) -> f32 {
  let da = cData[a]; let db = cData[b];
  if (da.z > 1.5 || db.z > 1.5) { return 0.0; }
  if (da.z > 0.5 && db.z > 0.5) {
    let a2 = 2.0 / (da.y + db.y);
    return a2 * (select(press[2u * (b) + 1u], press[2u * (b)], srcA) - select(press[2u * (a) + 1u], press[2u * (a)], srcA));
  }
  if (da.z > 0.5) { return -select(press[2u * (a) + 1u], press[2u * (a)], srcA) / da.y; }
  if (db.z > 0.5) { return select(press[2u * (b) + 1u], press[2u * (b)], srcA) / db.y; }
  return 0.0;
}

@compute @workgroup_size(64)
fn projectA(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid.x;
  if (id >= NN) { return; }
  let i = id % NX; let j = (id / NX) % NY; let k = id / (NX * NY);
  let pos = vec3f(f32(i), f32(j), f32(k)) * DX;
  let gv = gVel[2u * (id)];
  if (solidNode(pos)) { gVel[2u * (id)] = vec4f(solidVel(pos), gv.w); return; }
  if (gv.w < 1e-3) { return; }
  let rho = clamp(gv.w, 0.2 * RHO, 8.0 * RHO);
  var g = vec3f(0.0);
  for (var dk = 0u; dk < 2u; dk++) { for (var dj = 0u; dj < 2u; dj++) {
    let a = (i - 1u) + (j - 1u + dj) * CX + (k - 1u + dk) * CX * CY;
    g.x += faceGrad(a, a + 1u, true);
    let b = (i - 1u + dj) + (j - 1u) * CX + (k - 1u + dk) * CX * CY;
    g.y += faceGrad(b, b + CX, true);
    let d = (i - 1u + dj) + (j - 1u + dk) * CX + (k - 1u) * CX * CY;
    g.z += faceGrad(d, d + CX * CY, true);
  }}
  var v = gv.xyz - S.prm.y / rho * g / (4.0 * DX);
  let sp = length(v);
  if (sp > 12.0) { v *= 12.0 / sp; }
  gVel[2u * (id)] = vec4f(v, gv.w);
}

fn pushOut(pos: ptr<function, vec3f>) {
  var p = *pos;
  let e = 0.02 * DX;
  let xp = S.pad.x + 0.25 * DX;
  if (p.x < xp) { p.x = xp; }
  if (p.x > LX - DX - e) { p.x = LX - DX - e; }
  if (p.z < DX + e) { p.z = DX + e; }
  if (p.z > LZ - DX - e) { p.z = LZ - DX - e; }
  let fy = DX + terrainH(p.x, p.z) + e;
  if (p.y < fy) { p.y = fy; }
  if (p.y > LY - 0.5 * DX) { p.y = LY - 0.5 * DX; }
  let d = p.xz - PILLAR_C; let l = length(d);
  if (l < PILLAR_R + 0.3 * DX && p.y < PILLAR_TOP) { p.xz = PILLAR_C + d / max(l, 1e-5) * (PILLAR_R + 0.3 * DX); }
  *pos = p;
}

@compute @workgroup_size(64)
fn g2p(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid.x;
  if (id >= arrayLength(&P)) { return; }
  var p = P[id];
  if (S.pad.w < 0.5) { PP[id] = vec4f(p.pos, p.foam); }
  let g = p.pos / DX;
  let b0 = vec3u(clamp(floor(g), vec3f(0.0), vec3f(f32(CX), f32(CY), f32(CZ)) - 1.0));
  let fr = g - vec3f(b0);
  var vn = vec3f(0.0); var vo = vec3f(0.0);
  for (var k = 0u; k < 2u; k++) { for (var j = 0u; j < 2u; j++) { for (var i = 0u; i < 2u; i++) {
    let w = select(1.0 - fr.x, fr.x, i == 1u) * select(1.0 - fr.y, fr.y, j == 1u) * select(1.0 - fr.z, fr.z, k == 1u);
    let n = (b0.x + i) + (b0.y + j) * NX + (b0.z + k) * NX * NY;
    vn += w * gVel[2u * (n)].xyz; vo += w * gVel[2u * (2u * (n) + 1u)].xyz;
  }}}
  let dt = S.prm.y;
  let cell = b0.x + b0.y * CX + b0.z * CX * CY;
  if (p.kind == 0u) {
    var v = mix(vn, p.vel + (vn - vo), S.prm.w) * S.info.w;
    let cnt = f32(atomicLoad(&gAcc[NN * 5u + (cell)]));
    let cd = cData[cell];
    let speed = length(v);
    var surf = b0.y + 1u >= CY;
    if (b0.x > 0u && cData[cell - 1u].z < 0.5) { surf = true; }
    if (b0.x < CX - 1u && cData[cell + 1u].z < 0.5) { surf = true; }
    if (b0.y > 0u && cData[cell - CX].z < 0.5) { surf = true; }
    if (b0.y < CY - 1u && cData[cell + CX].z < 0.5) { surf = true; }
    if (b0.z > 0u && cData[cell - CX * CY].z < 0.5) { surf = true; }
    if (b0.z < CZ - 1u && cData[cell + CX * CY].z < 0.5) { surf = true; }
    var src = 0.0;
    if (cnt < 3.0) { src = clamp(0.3 + speed * 0.45, 0.0, 1.0); }
    if (surf) {
      if (cd.x < -2.5) { src = max(src, clamp(-cd.x / 12.0, 0.0, 1.0)); }
      if (speed > 1.2) { src = max(src, clamp((speed - 1.2) / 2.0, 0.0, 0.85)); }
    }
    p.foam = max(p.foam * exp(-dt / 1.1), src);
    p.vel = v;
    p.pos += v * dt;
    pushOut(&p.pos);
  } else if (p.kind == 1u) {
    let wob = sin(S.pad.z * 23.0 + f32(id) * 1.7);
    let v = vn + vec3f(0.03 * wob, 0.22 + 0.05 * wob, 0.0);
    p.vel = v;
    p.pos += v * dt;
    pushOut(&p.pos);
    let g2 = p.pos / DX;
    let c2 = vec3u(clamp(floor(g2), vec3f(0.0), vec3f(f32(CX), f32(CY), f32(CZ)) - 1.0));
    let cnt = atomicLoad(&gAcc[NN * 5u + (c2.x + c2.y * CX + c2.z * CX * CY)]);
    if (cnt < 3 || p.pos.y > REST + 0.16) { p.kind = 0u; p.foam = 1.0; p.vel = vn; }
  } else {
    p.vel = vn;
  }
  P[id] = p;
}

@compute @workgroup_size(32)
fn rigidFit(@builtin(global_invocation_id) gid: vec3u) {
  let bi = gid.x;
  if (bi >= u32(S.info.x)) { return; }
  var b = B[bi];
  if ((b.flags & 1u) == 0u) { BF[bi] = b; return; }
  var vs = vec3f(0.0); var ls = vec3f(0.0);
  for (var i = 0u; i < b.count; i++) {
    let p = P[b.start + i];
    let r = p.pos - b.c;
    vs += p.vel; ls += cross(r, p.vel);
  }
  let inv = 1.0 / f32(b.count);
  b.v = vs * inv;
  b.w = ls * inv / (0.4 * b.r * b.r);
  BF[bi] = b;
}

@compute @workgroup_size(32)
fn rigidMove(@builtin(global_invocation_id) gid: vec3u) {
  let bi = gid.x;
  if (bi >= u32(S.info.x)) { return; }
  var b = B[bi];
  if ((b.flags & 1u) == 0u) { return; }
  let dt = S.prm.y;
  var v = BF[bi].v; var w = BF[bi].w;
  var c = b.c + v * dt;
  let invM = 1.0 / b.mass;
  let I = 0.4 * b.mass * b.r * b.r;
  var contact = false;
  let e = 0.45;
  let nb = u32(S.info.x);
  for (var j = 0u; j < nb; j++) {
    if (j == bi) { continue; }
    let o = B[j];
    if ((o.flags & 1u) == 0u) { continue; }
    let d = c - o.c; let R = b.r + o.r; let d2 = dot(d, d);
    if (d2 < R * R && d2 > 1e-10) {
      let dist = sqrt(d2); let n = d / dist; let pen = R - dist;
      let ws = invM + 1.0 / o.mass;
      c += n * pen * invM / ws;
      let ov = BF[j].v;
      let rv = dot(v - ov, n);
      if (rv < 0.0) {
        let jn = -(1.0 + 0.5) * rv / ws;
        v += n * jn * invM;
        let ut = (v - ov) - n * dot(v - ov, n);
        let ul = length(ut);
        if (ul > 1e-5) { v -= ut / ul * min(ul / ws, 0.3 * jn) * invM; }
      }
      contact = true;
    }
  }
  let xmin = S.pad.x + b.r;
  if (c.x < xmin) { c.x = xmin; let rv = v.x - S.pad.y; if (rv < 0.0) { v.x = S.pad.y - e * rv; } contact = true; }
  let xmax = LX - DX - b.r;
  if (c.x > xmax) { c.x = xmax; if (v.x > 0.0) { v.x = -e * v.x; } contact = true; }
  let zmin = DX + b.r;
  if (c.z < zmin) { c.z = zmin; if (v.z < 0.0) { v.z = -e * v.z; } contact = true; }
  let zmax = LZ - DX - b.r;
  if (c.z > zmax) { c.z = zmax; if (v.z > 0.0) { v.z = -e * v.z; } contact = true; }
  let ymax = LY - b.r;
  if (c.y > ymax) { c.y = ymax; if (v.y > 0.0) { v.y = -e * v.y; } }
  // 槽底与地形
  let h = terrainH(c.x, c.z);
  let hx = (terrainH(c.x + 0.01, c.z) - terrainH(c.x - 0.01, c.z)) / 0.02;
  let hz = (terrainH(c.x, c.z + 0.01) - terrainH(c.x, c.z - 0.01)) / 0.02;
  let n = normalize(vec3f(-hx, 1.0, -hz));
  let dist = (c.y - (DX + h)) * n.y;
  if (dist < b.r) {
    c += n * (b.r - dist);
    contact = true;
    let vn = dot(v, n);
    var jn = b.mass * 9.81 * dt;
    if (vn < 0.0) {
      let ee = select(0.0, e, -vn > 0.3);
      jn = b.mass * (1.0 + ee) * (-vn);
      v -= n * (1.0 + ee) * vn;
    }
    let r = -n * b.r;
    let u = v + cross(w, r);
    let ut = u - n * dot(u, n);
    let ul = length(ut);
    if (ul > 1e-5) {
      let jt = min(ul * b.mass / 3.5, 0.5 * jn);
      let J = -ut / ul * jt;
      v += J * invM; w += cross(r, J) / I;
    }
  }
  // 岩石柱
  let dp = c.xz - PILLAR_C; let lp = length(dp);
  if (lp < PILLAR_R + b.r && c.y < PILLAR_TOP + b.r) {
    let n2 = vec3f(dp.x, 0.0, dp.y) / max(lp, 1e-5);
    c += n2 * (PILLAR_R + b.r - lp);
    contact = true;
    let vn = dot(v, n2);
    if (vn < 0.0) { v -= n2 * (1.0 + e) * vn; }
  }
  if (contact) { let rr = 1.0 - 0.9 * dt; v *= rr; w *= rr; }
  b.c = c; b.v = v; b.w = w;
  b.q = qint(b.q, w, dt);
  B[bi] = b;
}

@compute @workgroup_size(64)
fn rigidParticles(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid.x + S.dims.w;
  if (id >= arrayLength(&P)) { return; }
  var p = P[id];
  let b = B[u32(p.ball)];
  if ((b.flags & 1u) == 0u) { p.pos = vec3f(0.0, -10.0, 0.0); P[id] = p; return; }
  let r = qrot(b.q, p.local);
  p.pos = b.c + r;
  p.vel = b.v + cross(b.w, r);
  P[id] = p;
}

// 把水粒子推到球面之外；球猛扎入水时在球后把一部分水粒子转为气泡
@compute @workgroup_size(64)
fn fluidOut(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid.x;
  if (id >= S.dims.w) { return; }
  var p = P[id];
  let nb = u32(S.info.x);
  let R0 = S.info.y;
  for (var j = 0u; j < nb; j++) {
    let b = B[j];
    if ((b.flags & 1u) == 0u) { continue; }
    let d = p.pos - b.c;
    let R = b.r + 0.55 * DX;
    let d2 = dot(d, d);
    if (d2 < R * R) {
      let l = sqrt(max(d2, 1e-10));
      let n = d / l;
      p.pos = b.c + n * R;
      let vs = b.v + cross(b.w, n * b.r);
      let vn = dot(p.vel - vs, n);
      if (vn < 0.0) { p.vel -= n * vn; }
    } else if (p.kind == 0u && b.v.y < -0.7 && d2 < (b.r + 1.6 * DX) * (b.r + 1.6 * DX) && p.pos.y > b.c.y) {
      let g2 = p.pos / DX;
      let c2 = vec3u(clamp(floor(g2), vec3f(0.0), vec3f(f32(CX), f32(CY), f32(CZ)) - 1.0));
      if (atomicLoad(&gAcc[NN * 5u + (c2.x + c2.y * CX + c2.z * CX * CY)]) >= 4 && hash2(id, u32(S.pad.w) + j * 7919u) < 0.035) {
        p.kind = 1u; p.foam = 0.7;
      }
    }
    let _unused = R0;
  }
  P[id] = p;
}
`;
    // 去掉占位函数
    const simClean = sim.replace("fn jacobiStep(c: u32, src: ptr<function, array<f32, 1>>) -> f32 { return 0.0; }\n", "")
      .replace("    let _unused = R0;\n", "");

    // ---------------- 渲染 ----------------
    const S = root.RShaders;
    const partBind = /* wgsl */`
struct Particle {
  pos: vec3f, kind: u32,
  vel: vec3f, foam: f32,
  local: vec3f, ball: f32,
};
@group(1) @binding(0) var<storage, read> P: array<Particle>;
@group(1) @binding(1) var<storage, read> PP: array<vec4f>;
@group(1) @binding(2) var<uniform> PRM: vec4f;   // 插值系数, 粒子渲染半径, 厚度系数, 时间
`;
    const fluidDepth = S.frame + partBind + /* wgsl */`
struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) vz: f32,
  @location(2) foam: f32,
  @location(3) pa: f32,
  @location(4) pb: f32,
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let p = P[ii]; let pp = PP[ii];
  var o: VOut;
  if (p.kind == 1u) { o.clip = vec4f(0.0, 0.0, -2.0, 1.0); o.uv = vec2f(0.0); o.vz = 0.0; o.foam = 0.0; o.pa = 0.0; o.pb = 0.0; return o; }
  let pos = mix(pp.xyz, p.pos, PRM.x);
  let vp = F.view * vec4f(pos, 1.0);
  var q = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let rad = PRM.y;
  let vpos = vp.xyz + vec3f(q[vi] * rad, 0.0);
  o.clip = F.proj * vec4f(vpos, 1.0);
  o.uv = q[vi];
  o.vz = vpos.z;
  o.foam = mix(pp.w, p.foam, PRM.x);
  o.pa = F.proj[2][2]; o.pb = F.proj[3][2];
  return o;
}
struct FOut { @location(0) thick: vec4f, @builtin(frag_depth) depth: f32 };
@fragment fn fs(i: VOut) -> FOut {
  let r2 = dot(i.uv, i.uv);
  if (r2 > 1.0) { discard; }
  let h = sqrt(1.0 - r2);
  let z = i.vz + h * PRM.y;
  var o: FOut;
  o.depth = (i.pa * z + i.pb) / (-z);
  let th = (1.0 - r2) * PRM.z;
  o.thick = vec4f(th, i.foam * (1.0 - r2) * 0.6, 0.0, 0.0);
  return o;
}
`;

    const blur = /* wgsl */`
struct B { dir: vec4f };   // xy 方向(像素), z 半径, w 阈值
@group(0) @binding(0) var<uniform> U: B;
@group(0) @binding(1) var src: texture_2d<f32>;
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VOut;
  o.clip = vec4f(p[vi], 0.0, 1.0);
  o.uv = vec2f(p[vi].x * 0.5 + 0.5, 0.5 - p[vi].y * 0.5);
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(src));
  let c = vec2i(i.clip.xy);
  let d0 = textureLoad(src, c, 0).x;
  if (d0 <= 0.0) { return vec4f(0.0); }
  var sum = d0; var wsum = 1.0;
  let R = i32(U.dir.z);
  for (var k = -R; k <= R; k++) {
    if (k == 0) { continue; }
    let q = clamp(c + vec2i(U.dir.xy * f32(k)), vec2i(0), vec2i(dims) - 1);
    let d = textureLoad(src, q, 0).x;
    if (d <= 0.0) { continue; }
    let g = exp(-f32(k * k) / (0.45 * f32(R * R)));
    let w = g * exp(-pow((d - d0) / (U.dir.w * d0), 2.0));
    sum += d * w; wsum += w;
  }
  return vec4f(sum / wsum, 0.0, 0.0, 1.0);
}
`;
    // 深度纹理 → 线性深度（供模糊第一遍使用）
    const linDepth = S.frame + S.mainBind + S.common + /* wgsl */`
@group(1) @binding(0) var srcD: texture_depth_2d;
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VOut;
  o.clip = vec4f(p[vi], 0.0, 1.0);
  o.uv = vec2f(p[vi].x * 0.5 + 0.5, 0.5 - p[vi].y * 0.5);
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let d = textureLoad(srcD, vec2i(i.clip.xy), 0);
  if (d >= 0.99999) { return vec4f(0.0); }
  return vec4f(linearDepth(d), 0.0, 0.0, 1.0);
}
`;

    const composite = S.frame + S.mainBind + S.common + /* wgsl */`
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VOut;
  o.clip = vec4f(p[vi], 0.0, 1.0);
  o.uv = vec2f(p[vi].x * 0.5 + 0.5, 0.5 - p[vi].y * 0.5);
  return o;
}
fn fd(c: vec2i, dims: vec2i) -> f32 {
  let d = textureLoad(aux3Tex, clamp(c, vec2i(0), dims - 1), 0).x;
  return d;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let dims = vec2i(F.res.xy);
  let c = vec2i(i.clip.xy);
  let d = fd(c, dims);
  if (d <= 0.0) { discard; }
  let sd = linearDepth(textureLoad(auxDepth, c, 0));
  if (sd < d - 0.0005) { discard; }
  let uv = i.uv;
  let p = viewPosFromDepth(uv, d);
  // 法线：取两侧深度差较小的一边，避免跨越轮廓
  let dp = fd(c + vec2i(1, 0), dims); let dm = fd(c - vec2i(1, 0), dims);
  let up = fd(c + vec2i(0, 1), dims); let dn = fd(c - vec2i(0, 1), dims);
  let px = F.res.zw;
  var dxv = vec3f(0.0); var dyv = vec3f(0.0);
  if (dp > 0.0 && (dm <= 0.0 || abs(dp - d) < abs(dm - d))) { dxv = viewPosFromDepth(uv + vec2f(px.x, 0.0), dp) - p; }
  else if (dm > 0.0) { dxv = p - viewPosFromDepth(uv - vec2f(px.x, 0.0), dm); }
  if (up > 0.0 && (dn <= 0.0 || abs(up - d) < abs(dn - d))) { dyv = viewPosFromDepth(uv - vec2f(0.0, px.y), up) - p; }
  else if (dn > 0.0) { dyv = p - viewPosFromDepth(uv + vec2f(0.0, px.y), dn); }
  var n = vec3f(0.0, 0.0, 1.0);
  if (dot(dxv, dxv) > 1e-12 && dot(dyv, dyv) > 1e-12) { n = normalize(cross(dxv, dyv)); }
  let V = normalize(-p);
  if (dot(n, V) < 0.0) { n = -n; }
  let th = textureLoad(auxTex, c, 0);
  let thick = clamp(th.r, 0.0, 0.9);
  // 折射
  let off = n.xy * vec2f(1.0, -1.0) * (0.012 + 0.10 * thick) / max(d, 0.4);
  var uvR = clamp(uv + off, vec2f(0.002), vec2f(0.998));
  let sdR = linearDepth(textureLoad(auxDepth, vec2i(uvR * F.res.xy), 0));
  if (sdR < d) { uvR = uv; }
  let bg = textureSampleLevel(sceneTex, linSmp, uvR, 0.0).rgb;
  let absorb = exp(-thick * vec3f(5.2, 1.25, 0.75));
  let scatter = vec3f(0.012, 0.085, 0.115) * F.lightColor.rgb * (1.0 - exp(-thick * 3.2));
  var col = bg * absorb + scatter;
  // 反射（世界空间）
  let nw = normalize((F.invViewProj * vec4f(n, 0.0)).xyz);
  let vw = normalize((F.invViewProj * vec4f(V, 0.0)).xyz);
  let Rw = reflect(-vw, nw);
  let fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  let env = envColor(Rw, 0.03);
  let L = normalize(F.lightDir.xyz);
  let H = normalize(L + vw);
  let spec = ggx(nw, H, 0.07) * 0.25 * F.lightColor.rgb * max(dot(nw, L), 0.0) * PI;
  col = mix(col, env, fres) + spec * 0.8;
  // 白水
  let wp = (F.invViewProj * vec4f(p, 1.0)).xyz;
  let fnz = vnoise(vec3f(wp.x * 55.0, wp.z * 55.0, wp.y * 30.0 + F.camPos.w * 0.6));
  let fm = smoothstep(0.10, 0.75, th.g * (0.55 + 0.9 * fnz));
  let fcol = vec3f(0.86, 0.93, 0.97) * (0.28 + 0.62 * clamp(dot(nw, L) * 0.6 + 0.4, 0.0, 1.0)) * F.lightColor.rgb;
  col = mix(col, fcol, fm);
  return vec4f(col, 1.0);
}
`;

    const bubble = S.frame + partBind + /* wgsl */`
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let p = P[ii]; let pp = PP[ii];
  var o: VOut;
  if (p.kind != 1u) { o.clip = vec4f(0.0, 0.0, -2.0, 1.0); o.uv = vec2f(0.0); return o; }
  let pos = mix(pp.xyz, p.pos, PRM.x);
  let vp = F.view * vec4f(pos, 1.0);
  var q = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let rad = PRM.y * (0.34 + 0.16 * fract(f32(ii) * 0.618));
  o.clip = F.proj * vec4f(vp.xyz + vec3f(q[vi] * rad, 0.0), 1.0);
  o.uv = q[vi];
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let r = length(i.uv);
  if (r > 1.0) { discard; }
  let rim = smoothstep(0.45, 0.95, r) * (1.0 - smoothstep(0.95, 1.0, r));
  let hl = smoothstep(0.35, 0.0, length(i.uv - vec2f(-0.35, 0.35)));
  let a = clamp(rim * 0.75 + hl * 0.8 + 0.08, 0.0, 1.0);
  return vec4f(vec3f(0.82, 0.95, 1.0) * (0.55 + hl), a);
}
`;

    const caustic = S.frame + partBind + /* wgsl */`
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) y: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let p = P[ii]; let pp = PP[ii];
  var o: VOut;
  if (p.kind == 1u) { o.clip = vec4f(0.0, 0.0, -2.0, 1.0); o.uv = vec2f(0.0); o.y = 0.0; return o; }
  let pos = mix(pp.xyz, p.pos, PRM.x);
  var q = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let r = PRM.y * 1.6;
  let xz = pos.xz + q[vi] * r;
  o.clip = vec4f((xz.x - F.misc.x) / (F.misc.y - F.misc.x) * 2.0 - 1.0, (xz.y - F.misc.z) / (F.misc.w - F.misc.z) * 2.0 - 1.0, 0.0, 1.0);
  o.uv = q[vi];
  o.y = pos.y;
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let w = max(1.0 - dot(i.uv, i.uv), 0.0);
  return vec4f(i.y * w, w, 0.0, 0.0);
}
`;
    const cblur = /* wgsl */`
struct B { dir: vec4f };
@group(0) @binding(0) var<uniform> U: B;
@group(0) @binding(1) var src: texture_2d<f32>;
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VOut;
  o.clip = vec4f(p[vi], 0.0, 1.0);
  o.uv = vec2f(p[vi].x * 0.5 + 0.5, 0.5 - p[vi].y * 0.5);
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  var s = vec4f(0.0);
  for (var k = -4; k <= 4; k++) {
    let w = exp(-f32(k * k) / 6.0);
    let q = clamp(vec2i((i.uv + U.dir.xy * f32(k)) * vec2f(textureDimensions(src))), vec2i(0), vec2i(textureDimensions(src)) - 1);
    s += textureLoad(src, q, 0) * w;
  }
  return s / 3.86;
}
`;

    // 球：用 GPU 上的球状态缓冲做实例化
    const ballBind = /* wgsl */`
struct Ball {
  c: vec3f, r: f32,
  q: vec4f,
  v: vec3f, mass: f32,
  w: vec3f, flags: u32,
  start: u32, count: u32, group: u32, pad: u32,
};
@group(1) @binding(0) var<storage, read> B: array<Ball>;
@group(1) @binding(1) var<storage, read> BP: array<Ball>;
fn ballState(i: u32) -> Ball {
  let a = BP[i]; let b = B[i];
  var o = b;
  o.c = mix(a.c, b.c, F.misc2.x);
  let d = dot(a.q, b.q);
  let s = select(-1.0, 1.0, d >= 0.0);
  o.q = normalize(mix(a.q, b.q * s, F.misc2.x));
  return o;
}
struct VInB {
  @location(0) pos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) uv: vec2f,
};
fn qrot(q: vec4f, v: vec3f) -> vec3f {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}
fn groupColor(g: u32) -> vec4f {
  if (g == 0u) { return vec4f(1.0, 0.62, 0.12, 1.0); }
  if (g == 1u) { return vec4f(0.20, 0.84, 0.46, 1.0); }
  if (g == 2u) { return vec4f(0.93, 0.95, 0.98, 1.0); }
  return vec4f(0.26, 0.40, 1.0, 1.0);
}
`;
    const opaqueBall = S.opaque.replace("struct VOut {\n  @builtin(position) clip: vec4f,\n  @location(0) wpos: vec3f,", ballBind + "\nstruct VOut {\n  @builtin(position) clip: vec4f,\n  @location(0) wpos: vec3f,") + /* wgsl */`
@vertex fn vsBall(v: VInB, @builtin(instance_index) ii: u32) -> VOut {
  let b = ballState(ii);
  var o: VOut;
  if ((b.flags & 1u) == 0u) { o.clip = vec4f(0.0, 0.0, -2.0, 1.0); o.wpos = vec3f(0.0); o.wnrm = vec3f(0.0, 1.0, 0.0); o.lpos = vec3f(0.0); o.color = vec4f(0.0); o.mat = vec4f(0.0); o.uv = vec2f(0.0); return o; }
  let wp = b.c + qrot(b.q, v.pos * b.r);
  o.clip = F.viewProj * vec4f(wp, 1.0);
  o.wpos = wp;
  o.wnrm = qrot(b.q, v.nrm);
  o.lpos = v.pos;
  o.color = groupColor(b.group);
  // 材质：低密度组是亮面塑料，中性组是珍珠白，高密度组是金属
  if (b.group == 3u) { o.mat = vec4f(1.0, 0.22, 0.85, 0.0); } else if (b.group == 2u) { o.mat = vec4f(1.0, 0.30, 0.15, 0.0); } else { o.mat = vec4f(1.0, 0.18, 0.0, 0.0); }
  o.uv = v.uv;
  return o;
}
`;
    const shadowBall = S.shadow.replace("struct SOut { @builtin(position) clip: vec4f, @location(0) color: vec4f, @location(1) mat: vec4f };", ballBind + "\nstruct SOut { @builtin(position) clip: vec4f, @location(0) color: vec4f, @location(1) mat: vec4f };") + /* wgsl */`
@vertex fn vsBall(v: VInB, @builtin(instance_index) ii: u32) -> SOut {
  let b = ballState(ii);
  var o: SOut;
  if ((b.flags & 1u) == 0u) { o.clip = vec4f(0.0, 0.0, -2.0, 1.0); o.color = vec4f(0.0); o.mat = vec4f(10.0); return o; }
  o.clip = F.lightViewProj * vec4f(b.c + qrot(b.q, v.pos * b.r), 1.0);
  o.color = vec4f(0.0, 0.0, 0.0, 1.0);
  o.mat = vec4f(10.0, 0.0, 0.0, 0.0);
  return o;
}
`;

    return { sim: simClean, fluidDepth, blur, linDepth, composite, bubble, caustic, cblur, opaqueBall, shadowBall, NX, NY, NZ, NN, NC, PMASS };
  };

  root.WaterWGSL = W;
})(typeof window !== 'undefined' ? window : globalThis);
