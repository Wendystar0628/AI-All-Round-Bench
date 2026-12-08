// WebGPU MLS-MPM 水体求解器（APIC 传输 + 弱可压缩状态方程）
// 网格单位：1 格 = dx 米；速度单位 格/秒；质量单位：每个粒子质量 1。
// 刚性小球与水双向耦合：球通过网格边界条件把水推开（凹坑、水冠、排水），
// 水通过球面采样得到的浸没比例（浮力）与局部流速（拖曳）作用回球。

export const FIX = 40000.0;

export function terrainHeightCells(cfg, x, z) {
  // 与 WGSL 中 terrainH 完全一致（单位：格）
  const t = cfg.terrain;
  let h = 2.0;
  for (const r of t) {
    const ax = (x - r.x) / r.sx, az = (z - r.z) / r.sz;
    const q = ax * ax + az * az;
    h += r.a * Math.exp(-Math.pow(q, r.p));
  }
  return h;
}

function terrainWGSL(cfg) {
  let s = 'fn terrainH(x: f32, z: f32) -> f32 {\n  var h = 2.0;\n';
  cfg.terrain.forEach((r, i) => {
    s += `  { let ax = (x - ${r.x.toFixed(4)}) / ${r.sx.toFixed(4)}; let az = (z - ${r.z.toFixed(4)}) / ${r.sz.toFixed(4)}; let q = ax*ax + az*az; h += ${r.a.toFixed(4)} * exp(-pow(max(q, 1e-6), ${r.p.toFixed(3)})); }\n`;
  });
  s += '  return h;\n}\n';
  return s;
}

function shaderCode(cfg) {
  const { GX, GY, GZ, MAXB } = cfg;
  return /* wgsl */`
const GX: i32 = ${GX};
const GY: i32 = ${GY};
const GZ: i32 = ${GZ};
const MAXB: u32 = ${MAXB}u;
const FIXP: f32 = ${FIX.toFixed(1)};
const XR: f32 = ${(GX - 2).toFixed(1)};

struct U {
  dt: f32, g: f32, K: f32, rho0: f32,
  gamma: f32, visc: f32, paddleX: f32, paddleV: f32,
  nBalls: u32, np: u32, time: f32, foamDecay: f32,
  maxV: f32, foamGain: f32, drag: f32, frameFlag: f32,
};

struct Ball { pos: vec4f, vel: vec4f, omg: vec4f, quat: vec4f };

@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> pos: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> st: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> grid: array<atomic<i32>>;
@group(0) @binding(4) var<storage, read_write> gridV: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> balls: array<Ball>;
@group(0) @binding(6) var<storage, read_write> bparam: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> btmp: array<Ball>;
@group(0) @binding(8) var<storage, read_write> heights: array<f32>;

${terrainWGSL(cfg)}

fn terrainN(x: f32, z: f32) -> vec3f {
  let e = 0.5;
  let hx = (terrainH(x + e, z) - terrainH(x - e, z)) / (2.0 * e);
  let hz = (terrainH(x, z + e) - terrainH(x, z - e)) / (2.0 * e);
  return normalize(vec3f(-hx, 1.0, -hz));
}

fn cidx(c: vec3i) -> i32 { return (c.z * GY + c.y) * GX + c.x; }
fn inGrid(c: vec3i) -> bool { return c.x >= 0 && c.y >= 0 && c.z >= 0 && c.x < GX && c.y < GY && c.z < GZ; }

fn wts(fx: vec3f) -> array<vec3f, 3> {
  return array<vec3f, 3>(0.5 * (1.5 - fx) * (1.5 - fx), 0.75 - (fx - 1.0) * (fx - 1.0), 0.5 * (fx - 0.5) * (fx - 0.5));
}

@compute @workgroup_size(256)
fn p2g1(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x; if (p >= u.np) { return; }
  let x = pos[p].xyz;
  let v = st[p * 4u].xyz;
  let c0 = st[p * 4u + 1u].xyz; let c1 = st[p * 4u + 2u].xyz; let c2 = st[p * 4u + 3u].xyz;
  let base = vec3i(floor(x - 0.5));
  let fx = x - vec3f(base);
  let w = wts(fx);
  for (var i = 0; i < 3; i++) { for (var j = 0; j < 3; j++) { for (var k = 0; k < 3; k++) {
    let c = base + vec3i(i, j, k);
    if (!inGrid(c)) { continue; }
    let d = vec3f(c) - x;
    let wt = w[i].x * w[j].y * w[k].z;
    let q = (v + c0 * d.x + c1 * d.y + c2 * d.z) * wt;
    let id = cidx(c) * 4;
    atomicAdd(&grid[id], i32(round(q.x * FIXP)));
    atomicAdd(&grid[id + 1], i32(round(q.y * FIXP)));
    atomicAdd(&grid[id + 2], i32(round(q.z * FIXP)));
    atomicAdd(&grid[id + 3], i32(round(wt * FIXP)));
  }}}
}

@compute @workgroup_size(256)
fn p2g2(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x; if (p >= u.np) { return; }
  let x = pos[p].xyz;
  let c0 = st[p * 4u + 1u].xyz; let c1 = st[p * 4u + 2u].xyz; let c2 = st[p * 4u + 3u].xyz;
  let base = vec3i(floor(x - 0.5));
  let fx = x - vec3f(base);
  let w = wts(fx);
  var dens = 0.0;
  for (var i = 0; i < 3; i++) { for (var j = 0; j < 3; j++) { for (var k = 0; k < 3; k++) {
    let c = base + vec3i(i, j, k);
    if (!inGrid(c)) { continue; }
    let wt = w[i].x * w[j].y * w[k].z;
    dens += wt * f32(atomicLoad(&grid[cidx(c) * 4 + 3])) / FIXP;
  }}}
  dens = max(dens, 0.05 * u.rho0);
  let vol = 1.0 / dens;
  let pr = max(0.0, u.K * (pow(dens / u.rho0, u.gamma) - 1.0));
  // 应力 = -p I + 粘性 (C + C^T)
  let s0 = vec3f(-pr, 0.0, 0.0) + u.visc * (c0 + vec3f(c0.x, c1.x, c2.x));
  let s1 = vec3f(0.0, -pr, 0.0) + u.visc * (c1 + vec3f(c0.y, c1.y, c2.y));
  let s2 = vec3f(0.0, 0.0, -pr) + u.visc * (c2 + vec3f(c0.z, c1.z, c2.z));
  let f = -vol * 4.0 * u.dt;
  for (var i = 0; i < 3; i++) { for (var j = 0; j < 3; j++) { for (var k = 0; k < 3; k++) {
    let c = base + vec3i(i, j, k);
    if (!inGrid(c)) { continue; }
    let d = vec3f(c) - x;
    let wt = w[i].x * w[j].y * w[k].z;
    let m = (s0 * d.x + s1 * d.y + s2 * d.z) * (f * wt);
    let id = cidx(c) * 4;
    atomicAdd(&grid[id], i32(round(m.x * FIXP)));
    atomicAdd(&grid[id + 1], i32(round(m.y * FIXP)));
    atomicAdd(&grid[id + 2], i32(round(m.z * FIXP)));
  }}}
}

@compute @workgroup_size(256)
fn gridUpdate(@builtin(global_invocation_id) gid: vec3u) {
  let idx = i32(gid.x);
  if (idx >= GX * GY * GZ) { return; }
  let ix = idx % GX; let iy = (idx / GX) % GY; let iz = idx / (GX * GY);
  let m = f32(atomicLoad(&grid[idx * 4 + 3])) / FIXP;
  var v = vec3f(0.0);
  if (m > 1e-6) {
    v = vec3f(f32(atomicLoad(&grid[idx * 4])), f32(atomicLoad(&grid[idx * 4 + 1])), f32(atomicLoad(&grid[idx * 4 + 2]))) / FIXP / m;
    v.y -= u.g * u.dt;
    v *= 1.0 / (1.0 + u.frameFlag * u.dt);
    let fx = f32(ix); let fy = f32(iy); let fz = f32(iz);
    // 造浪板（活塞式）
    if (fx < u.paddleX + 0.5 && v.x < u.paddleV) { v.x = u.paddleV; }
    if (fx > XR - 0.5 && v.x > 0.0) { v.x = 0.0; }
    if (fz < 2.5 && v.z < 0.0) { v.z = 0.0; }
    if (fz > f32(GZ) - 2.5 && v.z > 0.0) { v.z = 0.0; }
    if (fy > f32(GY) - 2.5 && v.y > 0.0) { v.y = 0.0; }
    // 槽底地形（滑移 + 轻微摩擦）
    let th = terrainH(fx, fz);
    if (fy < th + 0.5) {
      let n = terrainN(fx, fz);
      let vn = dot(v, n);
      if (vn < 0.0) {
        v -= vn * n;
        v *= 0.97;
      }
    }
    // 刚性小球边界
    for (var b = 0u; b < u.nBalls; b++) {
      let bp = bparam[b];
      if (bp.z < 0.5) { continue; }
      let bc = balls[b].pos.xyz;
      let d = vec3f(fx, fy, fz) - bc;
      let dl = length(d);
      let r = bp.x + 0.35;
      if (dl < r && dl > 1e-4) {
        let n = d / dl;
        let rel = v - balls[b].vel.xyz;
        let vn = dot(rel, n);
        if (vn < 0.0) { v -= vn * n; }
      }
    }
    let sp = length(v);
    if (sp > u.maxV) { v *= u.maxV / sp; }
  }
  gridV[idx] = vec4f(v, m);
  atomicStore(&grid[idx * 4], 0);
  atomicStore(&grid[idx * 4 + 1], 0);
  atomicStore(&grid[idx * 4 + 2], 0);
  atomicStore(&grid[idx * 4 + 3], 0);
}

@compute @workgroup_size(256)
fn g2p(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x; if (p >= u.np) { return; }
  var x = pos[p].xyz;
  var foam = pos[p].w;
  let base = vec3i(floor(x - 0.5));
  let fx = x - vec3f(base);
  let w = wts(fx);
  var v = vec3f(0.0);
  var c0 = vec3f(0.0); var c1 = vec3f(0.0); var c2 = vec3f(0.0);
  var dens = 0.0;
  for (var i = 0; i < 3; i++) { for (var j = 0; j < 3; j++) { for (var k = 0; k < 3; k++) {
    let c = base + vec3i(i, j, k);
    if (!inGrid(c)) { continue; }
    let d = vec3f(c) - x;
    let wt = w[i].x * w[j].y * w[k].z;
    let gv = gridV[cidx(c)];
    v += wt * gv.xyz;
    dens += wt * gv.w;
    let s = 4.0 * wt;
    c0 += s * gv.xyz * d.x; c1 += s * gv.xyz * d.y; c2 += s * gv.xyz * d.z;
  }}}
  x += v * u.dt;
  // 边界夹持
  x.x = clamp(x.x, u.paddleX + 0.3, XR - 0.3);
  x.y = clamp(x.y, 2.2, f32(GY) - 2.5);
  x.z = clamp(x.z, 2.3, f32(GZ) - 2.3);
  let th = terrainH(x.x, x.z);
  if (x.y < th + 0.15) {
    let n = terrainN(x.x, x.z);
    x += n * (th + 0.15 - x.y) * n.y;
  }
  for (var b = 0u; b < u.nBalls; b++) {
    let bp = bparam[b];
    if (bp.z < 0.5) { continue; }
    let d = x - balls[b].pos.xyz;
    let dl = length(d);
    if (dl < bp.x && dl > 1e-4) { x = balls[b].pos.xyz + d / dl * bp.x; }
  }
  // 白水 / 气泡：由速度、涡量和低密度（夹气、飞沫）生成，随时间衰减
  let sp = length(v);
  let vort = length(vec3f(c1.z - c2.y, c2.x - c0.z, c0.y - c1.x));
  let air = clamp((0.85 * u.rho0 - dens) / (0.5 * u.rho0), 0.0, 1.0);
  let ke = clamp((sp - 26.0) / 36.0, 0.0, 1.0);
  let vo = clamp((vort - 10.0) / 25.0, 0.0, 1.0);
  let gen = u.foamGain * ke * (0.35 * vo + air);
  let decay = select(u.foamDecay * 2.2, u.foamDecay, air > 0.05);
  foam = clamp(foam * exp(-decay * u.dt) + gen * u.dt, 0.0, 1.0);
  pos[p] = vec4f(x, foam);
  st[p * 4u] = vec4f(v, dens);
  st[p * 4u + 1u] = vec4f(c0, 0.0);
  st[p * 4u + 2u] = vec4f(c1, 0.0);
  st[p * 4u + 3u] = vec4f(c2, 0.0);
}

fn sampleGrid(q: vec3f) -> vec4f {
  let b = vec3i(floor(q));
  let f = q - vec3f(b);
  var acc = vec4f(0.0);
  for (var i = 0; i < 2; i++) { for (var j = 0; j < 2; j++) { for (var k = 0; k < 2; k++) {
    let c = b + vec3i(i, j, k);
    if (!inGrid(c)) { continue; }
    let wx = select(1.0 - f.x, f.x, i == 1);
    let wy = select(1.0 - f.y, f.y, j == 1);
    let wz = select(1.0 - f.z, f.z, k == 1);
    acc += gridV[cidx(c)] * (wx * wy * wz);
  }}}
  return acc;
}

fn quatMul(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}

@compute @workgroup_size(64)
fn ballStep(@builtin(global_invocation_id) gid: vec3u) {
  let b = gid.x; if (b >= u.nBalls) { return; }
  var B = balls[b];
  let bp = bparam[b];
  if (bp.z < 0.5) { btmp[b] = B; return; }
  let r = bp.x;
  let V = 4.18879 * r * r * r;
  let mass = bp.y * u.rho0 * V;
  var c = B.pos.xyz; var v = B.vel.xyz; var w = B.omg.xyz;
  // 球面采样：浸没面积比例 → 水位 → 浸没体积比例；同时取局部水流速度
  var wetSum = 0.0; var uSum = vec3f(0.0); var validN = 0.0;
  let NS = 48;
  let rs = r + 0.75;
  for (var s = 0; s < NS; s++) {
    let yy = 1.0 - (f32(s) + 0.5) / f32(NS) * 2.0;
    let rr = sqrt(max(0.0, 1.0 - yy * yy));
    let th = f32(s) * 2.39996323;
    let dir = vec3f(cos(th) * rr, yy, sin(th) * rr);
    let q = c + dir * rs;
    // 落在地形或槽壁里的采样点不参与统计（贴底的球仍按周围水位计算浮力）
    if (q.y < terrainH(q.x, q.z) + 0.4 || q.x < u.paddleX + 0.5 || q.x > XR - 0.5 || q.z < 2.5 || q.z > f32(GZ) - 2.5) { continue; }
    var inOther = false;
    for (var j = 0u; j < u.nBalls; j++) {
      if (j == b || bparam[j].z < 0.5) { continue; }
      let dq = q - balls[j].pos.xyz;
      let rj = bparam[j].x + 0.6;
      if (dot(dq, dq) < rj * rj) { inOther = true; break; }
    }
    if (inOther) { continue; }
    let g = sampleGrid(q);
    let wet = clamp(g.w / (0.55 * u.rho0), 0.0, 1.0);
    wetSum += wet;
    uSum += wet * g.xyz;
    validN += 1.0;
  }
  let a = wetSum / max(validN, 1.0);
  let hl = clamp(r * (2.0 * a - 1.0), -r, r);
  let volFrac = (hl + r) * (hl + r) * (2.0 * r - hl) / (4.0 * r * r * r);
  var uf = v;
  if (wetSum > 0.01) { uf = uSum / wetSum; }
  let added = 0.5 * u.rho0 * V * volFrac;
  let meff = mass + added;
  // 重力 + 浮力
  let fy = -mass * u.g + u.rho0 * V * volFrac * u.g;
  var acc = vec3f(0.0, fy / meff, 0.0);
  // 二次拖曳（隐式），浸没比例加权
  let rel = uf - v;
  let kd = (0.5 * u.rho0 * u.drag * 3.14159 * r * r * length(rel) + 2.0 * u.rho0 * r) * a / meff;
  v = (v + u.dt * acc + u.dt * kd * uf) / (1.0 + u.dt * kd);
  w *= 1.0 / (1.0 + u.dt * (0.3 + 3.0 * a));
  c += v * u.dt;
  // 碰撞：球-球
  for (var j = 0u; j < u.nBalls; j++) {
    if (j == b) { continue; }
    let pj = bparam[j];
    if (pj.z < 0.5) { continue; }
    let d = c - balls[j].pos.xyz;
    let dl = length(d);
    let rr = r + pj.x;
    if (dl < rr && dl > 1e-4) {
      let n = d / dl;
      let mj = pj.y * 4.18879 * pj.x * pj.x * pj.x;
      let mi = bp.y * V;
      let wi = 1.0 / mi; let wj = 1.0 / mj;
      c += n * (rr - dl) * (wi / (wi + wj));
      let vn = dot(v - balls[j].vel.xyz, n);
      if (vn < 0.0) { v -= n * (1.35 * vn) * (wi / (wi + wj)); }
    }
  }
  // 地形与槽壁
  var contactN = vec3f(0.0);
  let th = terrainH(c.x, c.z);
  let tn = terrainN(c.x, c.z);
  let dist = (c.y - th) * tn.y;
  if (dist < r) {
    c += tn * (r - dist);
    let vn = dot(v, tn);
    if (vn < 0.0) { v -= tn * vn * (1.0 + 0.25 * select(1.0, 0.0, -vn < 6.0)); }
    contactN = tn;
  }
  let xl = u.paddleX + r;
  if (c.x < xl) { c.x = xl; if (v.x < u.paddleV) { v.x = u.paddleV + 0.3 * (u.paddleV - v.x); } contactN = vec3f(1.0, 0.0, 0.0); }
  if (c.x > XR - r) { c.x = XR - r; if (v.x > 0.0) { v.x *= -0.4; } contactN = vec3f(-1.0, 0.0, 0.0); }
  if (c.z < 2.0 + r) { c.z = 2.0 + r; if (v.z < 0.0) { v.z *= -0.4; } contactN = vec3f(0.0, 0.0, 1.0); }
  if (c.z > f32(GZ) - 2.0 - r) { c.z = f32(GZ) - 2.0 - r; if (v.z > 0.0) { v.z *= -0.4; } contactN = vec3f(0.0, 0.0, -1.0); }
  if (c.y > f32(GY) - 2.0 - r) { c.y = f32(GY) - 2.0 - r; if (v.y > 0.0) { v.y = 0.0; } }
  // 滚动：接触处摩擦让角速度趋向纯滚动
  if (dot(contactN, contactN) > 0.5) {
    let vt = v - contactN * dot(v, contactN);
    let wroll = cross(contactN, vt) / r;
    w += (wroll - w) * min(1.0, 40.0 * u.dt);
    v -= vt * min(1.0, 0.6 * u.dt);
  }
  // 姿态四元数积分
  var q = B.quat;
  let dq = quatMul(vec4f(w * 0.5 * u.dt, 0.0), q);
  q = normalize(q + dq);
  btmp[b] = Ball(vec4f(c, B.pos.w), vec4f(v, volFrac), vec4f(w, a), q);
}

@compute @workgroup_size(64)
fn ballCopy(@builtin(global_invocation_id) gid: vec3u) {
  let b = gid.x; if (b >= u.nBalls) { return; }
  balls[b] = btmp[b];
}

@compute @workgroup_size(64)
fn heightPass(@builtin(global_invocation_id) gid: vec3u) {
  let col = i32(gid.x);
  if (col >= GX * GZ) { return; }
  let ix = col % GX; let iz = col / GX;
  var h = 0.0;
  for (var iy = GY - 1; iy >= 0; iy--) {
    let m = gridV[cidx(vec3i(ix, iy, iz))].w;
    if (m > 0.45 * u.rho0) {
      let m2 = gridV[cidx(vec3i(ix, min(iy + 1, GY - 1), iz))].w;
      h = f32(iy) + clamp((m - 0.45 * u.rho0) / max(m - m2, 1e-3), 0.0, 1.0);
      break;
    }
  }
  heights[col] = h;
}
`;
}

export class MPMSim {
  static async create(cfg) {
    if (!navigator.gpu) throw new Error('浏览器不支持 WebGPU');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('没有可用的 WebGPU 适配器');
    const device = await adapter.requestDevice({
      requiredLimits: {
        maxStorageBuffersPerShaderStage: Math.min(10, adapter.limits.maxStorageBuffersPerShaderStage),
        maxStorageBufferBindingSize: Math.min(adapter.limits.maxStorageBufferBindingSize, 512 * 1024 * 1024),
        maxBufferSize: Math.min(adapter.limits.maxBufferSize, 512 * 1024 * 1024),
      },
    });
    return new MPMSim(device, cfg);
  }

  constructor(device, cfg) {
    this.device = device;
    this.cfg = cfg;
    const { GX, GY, GZ, MAXB, MAXP } = cfg;
    this.cells = GX * GY * GZ;
    const S = GPUBufferUsage.STORAGE, CS = GPUBufferUsage.COPY_SRC, CD = GPUBufferUsage.COPY_DST;
    this.posBuf = device.createBuffer({ size: MAXP * 16, usage: S | CS | CD });
    this.stBuf = device.createBuffer({ size: MAXP * 64, usage: S | CD });
    this.gridBuf = device.createBuffer({ size: this.cells * 16, usage: S | CD });
    this.gridVBuf = device.createBuffer({ size: this.cells * 16, usage: S | CD | CS });
    this.ballBuf = device.createBuffer({ size: MAXB * 64, usage: S | CS | CD });
    this.bparamBuf = device.createBuffer({ size: MAXB * 16, usage: S | CD });
    this.btmpBuf = device.createBuffer({ size: MAXB * 64, usage: S | CD });
    this.heightBuf = device.createBuffer({ size: GX * GZ * 4, usage: S | CS | CD });
    this.readSize = MAXP * 16 + MAXB * 64 + GX * GZ * 4;
    this.staging = [0, 1].map(() => device.createBuffer({ size: this.readSize, usage: GPUBufferUsage.MAP_READ | CD }));
    this.stagingBusy = [false, false];
    this.stIdx = 0;

    const module = device.createShaderModule({ code: shaderCode(cfg) });
    this.module = module;
    const entries = [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } }];
    for (let i = 1; i <= 8; i++) entries.push({ binding: i, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } });
    this.bgl = device.createBindGroupLayout({ entries });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.bgl] });
    const mk = (entryPoint) => device.createComputePipeline({ layout, compute: { module, entryPoint } });
    this.pipes = {};
    for (const e of ['p2g1', 'p2g2', 'gridUpdate', 'g2p', 'ballStep', 'ballCopy', 'heightPass']) this.pipes[e] = mk(e);

    this.RING = 96;
    this.ubufs = []; this.bgs = [];
    for (let i = 0; i < this.RING; i++) {
      const ub = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | CD });
      this.ubufs.push(ub);
      this.bgs.push(device.createBindGroup({
        layout: this.bgl, entries: [
          { binding: 0, resource: { buffer: ub } },
          { binding: 1, resource: { buffer: this.posBuf } },
          { binding: 2, resource: { buffer: this.stBuf } },
          { binding: 3, resource: { buffer: this.gridBuf } },
          { binding: 4, resource: { buffer: this.gridVBuf } },
          { binding: 5, resource: { buffer: this.ballBuf } },
          { binding: 6, resource: { buffer: this.bparamBuf } },
          { binding: 7, resource: { buffer: this.btmpBuf } },
          { binding: 8, resource: { buffer: this.heightBuf } },
        ],
      }));
    }
    this.uData = new ArrayBuffer(64);
    this.uF = new Float32Array(this.uData);
    this.uU = new Uint32Array(this.uData);
    this.np = 0;
    this.nBalls = 0;
    this.out = {
      pos: new Float32Array(MAXP * 4),
      balls: new Float32Array(MAXB * 16),
      heights: new Float32Array(GX * GZ),
    };
  }

  uploadParticles(posArr, np) {
    this.np = np;
    const d = this.device;
    d.queue.writeBuffer(this.posBuf, 0, posArr.buffer, posArr.byteOffset, np * 16);
    const z = new Float32Array(np * 16);
    d.queue.writeBuffer(this.stBuf, 0, z);
    d.queue.writeBuffer(this.gridBuf, 0, new Int32Array(this.cells * 4));
    // 高度场和网格速度也清零：重置后第一次回读不会拿到上一段残留的水面
    d.queue.writeBuffer(this.gridVBuf, 0, new Float32Array(this.cells * 4));
    d.queue.writeBuffer(this.heightBuf, 0, new Float32Array(this.cfg.GX * this.cfg.GZ));
    this.out.pos.set(posArr.subarray(0, np * 4));
  }

  uploadBalls(state, params, n) {
    this.nBalls = n;
    this.device.queue.writeBuffer(this.ballBuf, 0, state.buffer, state.byteOffset, Math.max(1, n) * 64);
    this.device.queue.writeBuffer(this.bparamBuf, 0, params.buffer, params.byteOffset, Math.max(1, n) * 16);
    this.out.balls.set(state.subarray(0, n * 16));
  }

  uploadBallParams(params, n) {
    this.device.queue.writeBuffer(this.bparamBuf, 0, params.buffer, params.byteOffset, Math.max(1, n) * 16);
  }

  // steps: [{dt, paddleX, paddleV, time}]，sp: 全局物理参数
  encodeSteps(steps, sp) {
    const d = this.device;
    const enc = d.createCommandEncoder();
    const pass = enc.beginComputePass();
    const pg = Math.ceil(this.np / 256), gg = Math.ceil(this.cells / 256);
    for (let k = 0; k < steps.length; k++) {
      const s = steps[k];
      const slot = (this.ringPos = ((this.ringPos || 0) + 1) % this.RING);
      const F = this.uF, Ui = this.uU;
      F[0] = s.dt; F[1] = sp.g; F[2] = sp.K; F[3] = sp.rho0;
      F[4] = sp.gamma; F[5] = sp.visc; F[6] = s.paddleX; F[7] = s.paddleV;
      Ui[8] = this.nBalls; Ui[9] = this.np; F[10] = s.time; F[11] = sp.foamDecay;
      F[12] = sp.maxV; F[13] = sp.foamGain; F[14] = sp.drag; F[15] = s.damp || 0;
      d.queue.writeBuffer(this.ubufs[slot], 0, this.uData);
      pass.setBindGroup(0, this.bgs[slot]);
      pass.setPipeline(this.pipes.p2g1); pass.dispatchWorkgroups(pg);
      pass.setPipeline(this.pipes.p2g2); pass.dispatchWorkgroups(pg);
      pass.setPipeline(this.pipes.gridUpdate); pass.dispatchWorkgroups(gg);
      pass.setPipeline(this.pipes.g2p); pass.dispatchWorkgroups(pg);
      if (this.nBalls > 0) {
        pass.setPipeline(this.pipes.ballStep); pass.dispatchWorkgroups(1);
        pass.setPipeline(this.pipes.ballCopy); pass.dispatchWorkgroups(1);
      }
    }
    if (steps.length) {
      pass.setPipeline(this.pipes.heightPass);
      pass.dispatchWorkgroups(Math.ceil(this.cfg.GX * this.cfg.GZ / 64));
    }
    pass.end();
    return enc;
  }

  // GPU 推进与回读串行执行，避免同一暂存缓冲区被重复映射
  _enqueue(fn) {
    const p = (this._q || Promise.resolve()).then(fn, fn);
    this._q = p.catch(() => {});
    return p;
  }

  run(steps, sp) { return this._enqueue(() => this._run(steps, sp)); }

  readback() { return this._enqueue(() => this._readback()); }

  // 推进若干子步并回读结果（返回 Promise）
  async _run(steps, sp) {
    const d = this.device;
    if (this.uData == null) return;
    // 每个子步各用一个 uniform 槽，因此一次最多 RING-1 个子步
    let off = 0;
    const encs = [];
    while (off < steps.length) {
      const chunk = steps.slice(off, off + this.RING - 4);
      encs.push(this.encodeSteps(chunk, sp).finish());
      d.queue.submit([encs.pop()]);
      off += chunk.length;
    }
    if (steps.length === 0) return;
    await this._readback();
  }

  async _readback() {
    const d = this.device;
    const { MAXB, GX, GZ } = this.cfg;
    const sb = this.staging[0];
    const enc = d.createCommandEncoder();
    const np = this.np;
    enc.copyBufferToBuffer(this.posBuf, 0, sb, 0, np * 16);
    const o1 = this.cfg.MAXP * 16;
    enc.copyBufferToBuffer(this.ballBuf, 0, sb, o1, MAXB * 64);
    enc.copyBufferToBuffer(this.heightBuf, 0, sb, o1 + MAXB * 64, GX * GZ * 4);
    d.queue.submit([enc.finish()]);
    await sb.mapAsync(GPUMapMode.READ);
    const ab = sb.getMappedRange();
    this.out.pos.set(new Float32Array(ab, 0, np * 4));
    this.out.balls.set(new Float32Array(ab, o1, MAXB * 16));
    this.out.heights.set(new Float32Array(ab, o1 + MAXB * 64, GX * GZ));
    sb.unmap();
  }
}
