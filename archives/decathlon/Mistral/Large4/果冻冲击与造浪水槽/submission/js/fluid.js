// ============================================================================
// 3D MPM（物质点法，PIC 粒子-网格混合）流体 —— 全部在 WebGPU 计算着色器中求解
// 水槽壁 / 右端楔形地形 / 造浪活塞板 / 刚性小球 都作为网格级边界条件，
// 小球所受流体力由网格压力与阻力积分得到（双向耦合）。
// ============================================================================

export const TANK = {
  minX: -1.3, maxX: 1.3, floorY: 0.0, topY: 1.12, minZ: -0.55, maxZ: 0.55,
  wedgeX0: 0.9, wedgeH: 0.26,            // 右端地形楔形坡
  paddleBaseX: -1.16, paddleMaxAmp: 0.30 // 造浪活塞
};

const FP = 4096; // 网格原子累加的定点倍率
const MAX_BALLS = 16;

const WGSL = /* wgsl */`
struct Params {
  domainMin : vec4f,   // xyz, dt
  domainMax : vec4f,   // xyz, gravityY
  gridDim   : vec4u,   // xyz, particleCount
  misc      : vec4f,   // cellSize, restDensity, bulk, particleMass
  misc2     : vec4f,   // viscosity, dragK, paddleX, paddleVel
  misc3     : vec4f,   // ballCount, foamRate, wedgeX0, wedgeH
};
struct Ball { pos : vec4f, vel : vec4f };   // pos.w = radius, vel.w = invMass
struct Particle { pos : vec4f, vel : vec4f }; // pos.w = 泡沫量
struct GridA { mass : atomic<i32>, vx : atomic<i32>, vy : atomic<i32>, vz : atomic<i32> };
struct GridB { vel : vec4f, mass : f32, pressure : f32, pad : vec2f };

@group(0) @binding(0) var<uniform> P : Params;
@group(0) @binding(1) var<storage, read_write> particles : array<Particle>;
@group(0) @binding(2) var<storage, read_write> gridA : array<GridA>;
@group(0) @binding(3) var<storage, read_write> gridB : array<GridB>;
@group(0) @binding(4) var<storage, read> balls : array<Ball>;
@group(0) @binding(5) var<storage, read_write> ballForce : array<vec4f>;

const FP : f32 = ${FP}.0;
const TMIN = vec3f(${TANK.minX}, ${TANK.floorY}, ${TANK.minZ});
const TMAX = vec3f(${TANK.maxX}, ${TANK.topY}, ${TANK.maxZ});

fn cellIndex(p : vec3u) -> u32 { return (p.y * P.gridDim.z + p.z) * P.gridDim.x + p.x; }
fn cellPos(i : u32) -> vec3f {
  let x = i % P.gridDim.x;
  let z = (i / P.gridDim.x) % P.gridDim.z;
  let y = i / (P.gridDim.x * P.gridDim.z);
  return P.domainMin.xyz + (vec3f(f32(x), f32(y), f32(z)) + vec3f(0.5)) * P.misc.x;
}
// 二次 B 样条基函数值与导数（f 为相对 base 的小数坐标，d=0,1,2）
fn wf(f : f32, d : u32) -> f32 {
  if (d == 0u) { return 0.5 * (1.5 - f) * (1.5 - f); }
  if (d == 1u) { return 0.75 - (f - 1.0) * (f - 1.0); }
  return 0.5 * (f - 0.5) * (f - 0.5);
}
fn dwf(f : f32, d : u32) -> f32 {
  if (d == 0u) { return -(1.5 - f); }
  if (d == 1u) { return -2.0 * (f - 1.0); }
  return (f - 0.5);
}
fn inWedge(c : vec3f) -> bool {
  if (c.x <= P.misc3.z) { return false; }
  return c.y < P.misc3.w * (c.x - P.misc3.z) / 0.4;
}
fn outsideTank(c : vec3f) -> bool {
  return c.x < TMIN.x || c.x > TMAX.x || c.y < TMIN.y || c.z < TMIN.z || c.z > TMAX.z;
}

// ---- 1. 清空网格 ----
@compute @workgroup_size(128)
fn clearGrid(@builtin(global_invocation_id) id : vec3u) {
  let i = id.x;
  if (i >= arrayLength(&gridA)) { return; }
  atomicStore(&gridA[i].mass, 0);
  atomicStore(&gridA[i].vx, 0);
  atomicStore(&gridA[i].vy, 0);
  atomicStore(&gridA[i].vz, 0);
}

// ---- 2. P2G：粒子 -> 网格（定点原子累加 质量/动量）----
@compute @workgroup_size(128)
fn p2g(@builtin(global_invocation_id) id : vec3u) {
  let i = id.x;
  if (i >= P.gridDim.w) { return; }
  let p = particles[i];
  let h = P.misc.x;
  let xix = (p.pos.xyz - P.domainMin.xyz) / h;
  let base = vec3i(floor(xix - vec3f(0.5)));
  let fx = xix - vec3f(base);
  let m = P.misc.w;
  for (var dz = 0u; dz < 3u; dz++) {
    for (var dy = 0u; dy < 3u; dy++) {
      for (var dx = 0u; dx < 3u; dx++) {
        let node = base + vec3i(i32(dx), i32(dy), i32(dz));
        if (node.x < 0 || node.y < 0 || node.z < 0 ||
            node.x >= i32(P.gridDim.x) || node.y >= i32(P.gridDim.y) || node.z >= i32(P.gridDim.z)) { continue; }
        let w = vec3f(wf(fx.x, dx), wf(fx.y, dy), wf(fx.z, dz));
        let weight = w.x * w.y * w.z;
        let ci = cellIndex(vec3u(node));
        atomicAdd(&gridA[ci].mass, i32(m * weight * FP));
        atomicAdd(&gridA[ci].vx, i32(p.vel.x * m * weight * FP));
        atomicAdd(&gridA[ci].vy, i32(p.vel.y * m * weight * FP));
        atomicAdd(&gridA[ci].vz, i32(p.vel.z * m * weight * FP));
      }
    }
  }
}

// ---- 3. 网格求解：压力(EOS) + 重力 + 粘性 + 边界(槽壁/地形/活塞/小球) ----
fn pressureOf(mass : f32) -> f32 {
  let h = P.misc.x;
  let rho = mass / (h * h * h);
  let p = P.misc.z * (rho / P.misc.y - 1.0);
  return clamp(p, -0.10 * P.misc.z, 4.0 * P.misc.z);
}

@compute @workgroup_size(64)
fn gridSolve(@builtin(global_invocation_id) id : vec3u) {
  let i = id.x;
  if (i >= arrayLength(&gridA)) { return; }
  let h = P.misc.x;
  let dt = P.domainMin.w;
  let c = cellPos(i);
  let x = i % P.gridDim.x;
  let z = (i / P.gridDim.x) % P.gridDim.z;
  let y = i / (P.gridDim.x * P.gridDim.z);
  let mass = f32(atomicLoad(&gridA[i].mass)) / FP;
  var vel = vec3f(0.0);
  if (mass > 1e-6) {
    vel = vec3f(f32(atomicLoad(&gridA[i].vx)) / (mass * FP), f32(atomicLoad(&gridA[i].vy)) / (mass * FP), f32(atomicLoad(&gridA[i].vz)) / (mass * FP));
  }
  if (outsideTank(c) || inWedge(c)) {
    gridB[i] = GridB(vec4f(0.0), 0.0, 0.0, vec2f(0.0));
    return;
  }
  // 压力梯度（中心差分，邻居压力由其累计质量算出）
  let pC = pressureOf(mass);
  var gradP = vec3f(0.0);
  if (x > 0u && x + 1u < P.gridDim.x) {
    let pm = f32(atomicLoad(&gridA[i - 1u].mass)) / FP;
    let pp = f32(atomicLoad(&gridA[i + 1u].mass)) / FP;
    gradP.x = (pressureOf(pp) - pressureOf(pm)) / (2.0 * h);
  }
  let row = P.gridDim.x;
  if (z > 0u && z + 1u < P.gridDim.z) {
    let pm = f32(atomicLoad(&gridA[i - row].mass)) / FP;
    let pp = f32(atomicLoad(&gridA[i + row].mass)) / FP;
    gradP.z = (pressureOf(pp) - pressureOf(pm)) / (2.0 * h);
  }
  let slice = P.gridDim.x * P.gridDim.z;
  if (y > 0u && y + 1u < P.gridDim.y) {
    let pm = f32(atomicLoad(&gridA[i - slice].mass)) / FP;
    let pp = f32(atomicLoad(&gridA[i + slice].mass)) / FP;
    gradP.y = (pressureOf(pp) - pressureOf(pm)) / (2.0 * h);
  }
  // 粘性（速度拉普拉斯）
  var lap = vec3f(0.0);
  if (mass > 1e-6) {
    var acc = vec3f(0.0);
    var cnt = 0.0;
    if (x > 0u) { let mm = f32(atomicLoad(&gridA[i - 1u].mass)) / FP; if (mm > 1e-6) { acc += vec3f(f32(atomicLoad(&gridA[i - 1u].vx)) / (mm * FP), f32(atomicLoad(&gridA[i - 1u].vy)) / (mm * FP), f32(atomicLoad(&gridA[i - 1u].vz)) / (mm * FP)); cnt += 1.0; } }
    if (x + 1u < P.gridDim.x) { let mm = f32(atomicLoad(&gridA[i + 1u].mass)) / FP; if (mm > 1e-6) { acc += vec3f(f32(atomicLoad(&gridA[i + 1u].vx)) / (mm * FP), f32(atomicLoad(&gridA[i + 1u].vy)) / (mm * FP), f32(atomicLoad(&gridA[i + 1u].vz)) / (mm * FP)); cnt += 1.0; } }
    if (z > 0u) { let mm = f32(atomicLoad(&gridA[i - row].mass)) / FP; if (mm > 1e-6) { acc += vec3f(f32(atomicLoad(&gridA[i - row].vx)) / (mm * FP), f32(atomicLoad(&gridA[i - row].vy)) / (mm * FP), f32(atomicLoad(&gridA[i - row].vz)) / (mm * FP)); cnt += 1.0; } }
    if (z + 1u < P.gridDim.z) { let mm = f32(atomicLoad(&gridA[i + row].mass)) / FP; if (mm > 1e-6) { acc += vec3f(f32(atomicLoad(&gridA[i + row].vx)) / (mm * FP), f32(atomicLoad(&gridA[i + row].vy)) / (mm * FP), f32(atomicLoad(&gridA[i + row].vz)) / (mm * FP)); cnt += 1.0; } }
    if (y > 0u) { let mm = f32(atomicLoad(&gridA[i - slice].mass)) / FP; if (mm > 1e-6) { acc += vec3f(f32(atomicLoad(&gridA[i - slice].vx)) / (mm * FP), f32(atomicLoad(&gridA[i - slice].vy)) / (mm * FP), f32(atomicLoad(&gridA[i - slice].vz)) / (mm * FP)); cnt += 1.0; } }
    if (y + 1u < P.gridDim.y) { let mm = f32(atomicLoad(&gridA[i + slice].mass)) / FP; if (mm > 1e-6) { acc += vec3f(f32(atomicLoad(&gridA[i + slice].vx)) / (mm * FP), f32(atomicLoad(&gridA[i + slice].vy)) / (mm * FP), f32(atomicLoad(&gridA[i + slice].vz)) / (mm * FP)); cnt += 1.0; } }
    if (cnt > 0.0) { lap = (acc / cnt - vel) / (h * h); }
  }
  let rho = max(mass / (h * h * h), 1.0);
  var a = vec3f(0.0, P.domainMax.w, 0.0) - gradP / rho + P.misc2.x * lap;
  vel += a * dt;
  // 槽壁：自由滑移（法向速度置零）
  if (c.x < TMIN.x + h) { vel.x = max(vel.x, 0.0); }
  if (c.x > TMAX.x - h) { vel.x = min(vel.x, 0.0); }
  if (c.y < TMIN.y + h) { vel.y = max(vel.y, 0.0); }
  if (c.z < TMIN.z + h) { vel.z = max(vel.z, 0.0); }
  if (c.z > TMAX.z - h) { vel.z = min(vel.z, 0.0); }
  // 造浪活塞（左端 Dirichlet）
  if (c.x < P.misc2.z) { vel = vec3f(P.misc2.w, 0.0, 0.0); }
  // 刚性小球（Dirichlet）
  for (var b = 0u; b < u32(P.misc3.x); b++) {
    let bp = balls[b].pos.xyz;
    let br = balls[b].pos.w + 0.5 * h;
    if (length(c - bp) < br) { vel = balls[b].vel.xyz; }
  }
  gridB[i] = GridB(vec4f(vel, 0.0), mass, pC, vec2f(0.0));
}

// ---- 4. 小球受力：网格压力 + 阻力积分 ----
@compute @workgroup_size(32)
fn ballForces(@builtin(global_invocation_id) id : vec3u) {
  let b = id.x;
  if (b >= u32(P.misc3.x)) { return; }
  let ball = balls[b];
  let h = P.misc.x;
  let bp = ball.pos.xyz;
  let br = ball.pos.w + h;
  let lo = vec3i(floor((bp - vec3f(br) - P.domainMin.xyz) / h - vec3f(0.5)));
  let hi = vec3i(ceil((bp + vec3f(br) - P.domainMin.xyz) / h - vec3f(0.5)));
  var F = vec3f(0.0);
  let h3 = h * h * h;
  for (var z = lo.z; z <= hi.z; z++) {
    for (var y = lo.y; y <= hi.y; y++) {
      for (var x = lo.x; x <= hi.x; x++) {
        if (x < 0 || y < 0 || z < 0 || x >= i32(P.gridDim.x) || y >= i32(P.gridDim.y) || z >= i32(P.gridDim.z)) { continue; }
        let ci = cellIndex(vec3u(u32(x), u32(y), u32(z)));
        let c = cellPos(ci);
        let d = c - bp;
        let dist = length(d);
        if (dist > br) { continue; }
        let g = gridB[ci];
        let xix = (c - P.domainMin.xyz) / h;
        let base = vec3i(floor(xix - vec3f(0.5)));
        let fx = xix - vec3f(base);
        // 该网格点相对小球中心的梯度（世界坐标）
        var grad = vec3f(0.0);
        let dd = (bp - P.domainMin.xyz) / h;
        let bd = vec3i(floor(dd - vec3f(0.5)));
        let fd = dd - vec3f(bd);
        let dx = i32(x) - bd.x; let dy = i32(y) - bd.y; let dz = i32(z) - bd.z;
        if (dx >= 0 && dx < 3 && dy >= 0 && dy < 3 && dz >= 0 && dz < 3) {
          grad = vec3f(dwf(fd.x, u32(dx)), dwf(fd.y, u32(dy)), dwf(fd.z, u32(dz))) / h;
        }
        F += -g.pressure * grad * h3;                    // 压力
        F += P.misc2.y * g.mass * (ball.vel.xyz - g.vel.xyz); // 阻力
      }
    }
  }
  ballForce[b] = vec4f(F, 0.0);
}

// ---- 5. G2P：网格 -> 粒子，更新位置/速度/泡沫，粒子级碰撞 ----
@compute @workgroup_size(128)
fn g2p(@builtin(global_invocation_id) id : vec3u) {
  let i = id.x;
  if (i >= P.gridDim.w) { return; }
  var p = particles[i];
  let h = P.misc.x;
  let dt = P.domainMin.w;
  let xix = (p.pos.xyz - P.domainMin.xyz) / h;
  let base = vec3i(floor(xix - vec3f(0.5)));
  let fx = xix - vec3f(base);
  var vNew = vec3f(0.0);
  for (var dz = 0u; dz < 3u; dz++) {
    for (var dy = 0u; dy < 3u; dy++) {
      for (var dx = 0u; dx < 3u; dx++) {
        let node = base + vec3i(i32(dx), i32(dy), i32(dz));
        if (node.x < 0 || node.y < 0 || node.z < 0 ||
            node.x >= i32(P.gridDim.x) || node.y >= i32(P.gridDim.y) || node.z >= i32(P.gridDim.z)) { continue; }
        let w = vec3f(wf(fx.x, dx), wf(fx.y, dy), wf(fx.z, dz));
        let weight = w.x * w.y * w.z;
        vNew += weight * gridB[cellIndex(vec3u(node))].vel.xyz;
      }
    }
  }
  p.vel = vec4f(vNew, 0.0);
  p.pos = vec4f(p.pos.xyz + p.vel.xyz * dt, p.pos.w);
  // 泡沫：高速与活塞附近生沫，缓慢消散
  let speed = length(p.vel.xyz);
  var foam = p.pos.w + dt * P.misc3.y * max(speed - 2.2, 0.0);
  if (p.pos.x < P.misc2.z + 0.15) { foam += dt * 0.4 * abs(P.misc2.w); }
  foam *= exp(-dt * 0.35);
  p.pos.w = clamp(foam, 0.0, 1.0);
  // 粒子级边界
  let r = 0.45 * h;
  if (p.pos.x < TMIN.x + r) { p.pos.x = TMIN.x + r; if (p.vel.x < 0.0) { p.vel.x = -p.vel.x * 0.2; } }
  if (p.pos.x > TMAX.x - r) { p.pos.x = TMAX.x - r; if (p.vel.x > 0.0) { p.vel.x = -p.vel.x * 0.2; } }
  if (p.pos.y < TMIN.y + r) { p.pos.y = TMIN.y + r; if (p.vel.y < 0.0) { p.vel.y = -p.vel.y * 0.15; p.vel.x *= 0.9; p.vel.z *= 0.9; } }
  if (p.pos.z < TMIN.z + r) { p.pos.z = TMIN.z + r; if (p.vel.z < 0.0) { p.vel.z = -p.vel.z * 0.2; } }
  if (p.pos.z > TMAX.z - r) { p.pos.z = TMAX.z - r; if (p.vel.z > 0.0) { p.vel.z = -p.vel.z * 0.2; } }
  // 活塞
  if (p.pos.x < P.misc2.z + r) { p.pos.x = P.misc2.z + r; if (p.vel.x < P.misc2.w) { p.vel.x = P.misc2.w; } }
  // 楔形地形
  if (p.pos.x > P.misc3.z) {
    let wh = P.misc3.w * (p.pos.x - P.misc3.z) / 0.4;
    if (p.pos.y < wh + r) {
      p.pos.y = wh + r;
      if (p.vel.y < 0.0) { p.vel.y = -p.vel.y * 0.1; }
      p.vel.x *= 0.92; p.vel.z *= 0.92;
    }
  }
  // 小球
  for (var b = 0u; b < u32(P.misc3.x); b++) {
    let bp = balls[b].pos.xyz;
    let br = balls[b].pos.w + 0.35 * h;
    let d = p.pos.xyz - bp;
    let dist = length(d);
    if (dist < br && dist > 1e-5) {
      let n = d / dist;
      p.pos = vec4f(bp + n * br, p.pos.w);
      let vn = dot(p.vel.xyz - balls[b].vel.xyz, n);
      if (vn < 0.0) { p.vel = vec4f(p.vel.xyz - n * vn * 1.2, 0.0); }
      p.vel = vec4f(mix(p.vel.xyz, balls[b].vel.xyz, 0.25), 0.0);
    }
  }
  particles[i] = p;
}
`;

export class FluidSim {
  // device: GPUDevice；opts: {cellSize, waterLevel, fillBox}
  static async create(opts = {}) {
    if (!navigator.gpu) throw new Error('浏览器不支持 WebGPU');
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('无法取得 WebGPU 适配器');
    const device = await adapter.requestDevice();
    const sim = new FluidSim(device, opts);
    await sim.init();
    return sim;
  }

  constructor(device, opts) {
    this.device = device;
    this.h = opts.cellSize || 0.034;
    const pad = 2 * this.h;
    this.min = [TANK.minX - pad, -pad, TANK.minZ - pad];
    this.max = [TANK.maxX + pad, TANK.topY + pad, TANK.maxZ + pad];
    this.nx = Math.ceil((this.max[0] - this.min[0]) / this.h);
    this.ny = Math.ceil((this.max[1] - this.min[1]) / this.h);
    this.nz = Math.ceil((this.max[2] - this.min[2]) / this.h);
    this.gridCount = this.nx * this.ny * this.nz;
    this.waterLevel = opts.waterLevel ?? 0.55;
    this.params = {
      restDensity: 1000, bulk: 60000, particleMass: 0, viscosity: 0.012, dragK: 6.0,
      foamRate: 0.9, gravity: -9.8
    };
    this.paddle = { x: TANK.paddleBaseX, vel: 0, enabled: false, amp: 0, freq: 1.2, t: 0 };
    this.balls = []; // {x,y,z,r,vx,vy,vz,invMass}
    this._ballBufData = new Float32Array(MAX_BALLS * 8);
    this._paramData = new Float32Array(16 * 4);
  }

  async init() {
    const dev = this.device;
    // 粒子初始化：水体区域内 4 粒子/格
    const pts = [];
    const h = this.h;
    const y0 = 0.035, y1 = this.waterLevel;
    const x0 = TANK.minX + 0.03, x1 = TANK.maxX - 0.03;
    const z0 = TANK.minZ + 0.03, z1 = TANK.maxZ - 0.03;
    const offs = [[0.3, 0.3, 0.5], [0.7, 0.7, 0.5]];
    for (let x = x0; x < x1; x += h / 2)
      for (let y = y0; y < y1; y += h / 2)
        for (let z = z0; z < z1; z += h)
          for (const o of offs) {
            pts.push(x + o[0] * h * 0.5 + (Math.random() - 0.5) * 0.004,
                     y + o[1] * h * 0.5 + (Math.random() - 0.5) * 0.004,
                     z + o[2] * h + (Math.random() - 0.5) * 0.004, 0);
          }
    this.particleCount = pts.length / 4;
    const pm = (this.params.restDensity * h ** 3) / 8; // 填充为每 h³ 约 8 粒子
    this.params.particleMass = pm;
    const pData = new Float32Array(this.particleCount * 8);
    for (let i = 0; i < this.particleCount; i++) {
      pData[i * 8 + 0] = pts[i * 4 + 0];
      pData[i * 8 + 1] = pts[i * 4 + 1];
      pData[i * 8 + 2] = pts[i * 4 + 2];
      pData[i * 8 + 3] = 0;
    }
    this._initialParticles = pData;
    this.particleBuf = dev.createBuffer({ size: pData.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    dev.queue.writeBuffer(this.particleBuf, 0, pData);
    this.gridABuf = dev.createBuffer({ size: this.gridCount * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.gridBBuf = dev.createBuffer({ size: this.gridCount * 32, usage: GPUBufferUsage.STORAGE });
    this.ballBuf = dev.createBuffer({ size: MAX_BALLS * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.ballForceBuf = dev.createBuffer({ size: MAX_BALLS * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    this.paramBuf = dev.createBuffer({ size: 16 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    // 读回
    this.stagingBuf = dev.createBuffer({ size: pData.byteLength, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    this.ballStagingBuf = dev.createBuffer({ size: MAX_BALLS * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    // 管线（显式布局，所有 pass 共用同一组绑定）
    const mod = dev.createShaderModule({ code: WGSL });
    const bgl = dev.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ]
    });
    const pl = dev.createPipelineLayout({ bindGroupLayouts: [bgl] });
    const mk = (entry) => dev.createComputePipeline({ layout: pl, compute: { module: mod, entryPoint: entry } });
    this.pipes = { clearGrid: mk('clearGrid'), p2g: mk('p2g'), gridSolve: mk('gridSolve'), ballForces: mk('ballForces'), g2p: mk('g2p') };
    this.bgs = {};
    for (const k of Object.keys(this.pipes)) {
      this.bgs[k] = dev.createBindGroup({
        layout: bgl,
        entries: [
          { binding: 0, resource: { buffer: this.paramBuf } },
          { binding: 1, resource: { buffer: this.particleBuf } },
          { binding: 2, resource: { buffer: this.gridABuf } },
          { binding: 3, resource: { buffer: this.gridBBuf } },
          { binding: 4, resource: { buffer: this.ballBuf } },
          { binding: 5, resource: { buffer: this.ballForceBuf } },
        ]
      });
    }
    this._writeParams(1 / 240);
  }

  _writeParams(dt) {
    const d = this._paramData;
    d.set(this.min, 0); d[3] = dt;
    d.set(this.max, 4); d[7] = this.params.gravity;
    d[8] = this.nx; d[9] = this.ny; d[10] = this.nz; d[11] = this.particleCount;
    d[12] = this.h; d[13] = this.params.restDensity; d[14] = this.params.bulk; d[15] = this.params.particleMass;
    d[16] = this.params.viscosity; d[17] = this.params.dragK; d[18] = this.paddle.x; d[19] = this.paddle.vel;
    d[20] = Math.min(this.balls.length, MAX_BALLS); d[21] = this.params.foamRate; d[22] = TANK.wedgeX0; d[23] = TANK.wedgeH;
    this.device.queue.writeBuffer(this.paramBuf, 0, d);
  }

  _writeBalls() {
    const d = this._ballBufData;
    d.fill(0);
    for (let i = 0; i < Math.min(this.balls.length, MAX_BALLS); i++) {
      const b = this.balls[i];
      d[i * 8 + 0] = b.x; d[i * 8 + 1] = b.y; d[i * 8 + 2] = b.z; d[i * 8 + 3] = b.r;
      d[i * 8 + 4] = b.vx; d[i * 8 + 5] = b.vy; d[i * 8 + 6] = b.vz; d[i * 8 + 7] = b.invMass;
    }
    this.device.queue.writeBuffer(this.ballBuf, 0, d);
  }

  // 推进一个子步
  step(dt) {
    const dev = this.device;
    this._writeParams(dt);
    this._writeBalls();
    const enc = dev.createCommandEncoder();
    const wg = (n) => Math.ceil(n / 128);
    let p = enc.beginComputePass();
    p.setPipeline(this.pipes.clearGrid); p.setBindGroup(0, this.bgs.clearGrid);
    p.dispatchWorkgroups(Math.ceil(this.gridCount / 128)); 
    p.setPipeline(this.pipes.p2g); p.setBindGroup(0, this.bgs.p2g);
    p.dispatchWorkgroups(wg(this.particleCount));
    p.setPipeline(this.pipes.gridSolve); p.setBindGroup(0, this.bgs.gridSolve);
    p.dispatchWorkgroups(Math.ceil(this.gridCount / 64));
    p.setPipeline(this.pipes.ballForces); p.setBindGroup(0, this.bgs.ballForces);
    p.dispatchWorkgroups(Math.max(1, Math.min(this.balls.length, MAX_BALLS)), 1, 1);
    p.setPipeline(this.pipes.g2p); p.setBindGroup(0, this.bgs.g2p);
    p.dispatchWorkgroups(wg(this.particleCount));
    p.end();
    dev.queue.submit([enc.finish()]);
  }

  // 读回粒子位置/泡沫 与 小球受力（每渲染帧一次）
  async readback() {
    const dev = this.device;
    const enc = dev.createCommandEncoder();
    enc.copyBufferToBuffer(this.particleBuf, 0, this.stagingBuf, 0, this.particleCount * 32);
    enc.copyBufferToBuffer(this.ballForceBuf, 0, this.ballStagingBuf, 0, MAX_BALLS * 16);
    dev.queue.submit([enc.finish()]);
    await Promise.all([
      this.stagingBuf.mapAsync(GPUMapMode.READ),
      this.ballStagingBuf.mapAsync(GPUMapMode.READ)
    ]);
    const pos = new Float32Array(this.stagingBuf.getMappedRange().slice(0));
    const bf = new Float32Array(this.ballStagingBuf.getMappedRange().slice(0));
    this.stagingBuf.unmap();
    this.ballStagingBuf.unmap();
    return { pos, ballForce: bf };
  }

  // 重置水体粒子到初始静水状态
  reinitWater() {
    this.device.queue.writeBuffer(this.particleBuf, 0, this._initialParticles);
    this.paddle.x = TANK.paddleBaseX; this.paddle.vel = 0;
  }

  // 调试：读回某高度层的网格压力与速度
  async debugGrid(yCell) {
    const dev = this.device;
    const bytes = this.gridCount * 32;
    const st = dev.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = dev.createCommandEncoder();
    enc.copyBufferToBuffer(this.gridBBuf, 0, st, 0, bytes);
    dev.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const d = new Float32Array(st.getMappedRange().slice(0));
    st.unmap(); st.destroy();
    const out = [];
    for (let z = 0; z < this.nz; z += 8) {
      const row = [];
      for (let x = 0; x < this.nx; x += 8) {
        const i = (yCell * this.nz + z) * this.nx + x;
        row.push(+d[i * 8 + 5].toFixed(0)); // vel(0-3), mass(4), pressure(5)
      }
      out.push(row);
    }
    return out;
  }

  dispose() {
    for (const k of ['particleBuf', 'gridABuf', 'gridBBuf', 'ballBuf', 'ballForceBuf', 'paramBuf', 'stagingBuf', 'ballStagingBuf'])
      this[k]?.destroy();
  }
}
