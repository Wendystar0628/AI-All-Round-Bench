// Turns solver state into what the tank renderer samples: a smoothed water
// density volume (with whitewater), a surface height field, a caustic map and
// a list of loose droplets.
import { H, NX, NY, NZ, TANK, MAX_BALLS, WGSL_CONSTS } from '../water/params.js';
import { STRUCTS, MAX_WHITE, PARTICLE_STRIDE } from '../water/shaders.js';
import { shader } from '../gpu.js';

export const VX = NX * 2, VY = NY * 2, VZ = NZ * 2;
export const CAUSTIC_X = 600, CAUSTIC_Z = 152;
export const MAX_DROPS = 24000;
const VOXELS = VX * VY * VZ;
export const ISO = 0.46;

const COMPUTE = /* wgsl */ `
${WGSL_CONSTS}
${STRUCTS}
const VX: i32 = ${VX};
const VY: i32 = ${VY};
const VZ: i32 = ${VZ};
const DX: f32 = ${H / 2};
const CX: i32 = ${CAUSTIC_X};
const CZ: i32 = ${CAUSTIC_Z};
const DSCALE = 4096.0;

struct U { count: u32, balls: u32, paddleX: f32, time: f32, light: vec4f }
struct Drop { p: vec4f, v: vec4f }
struct Drops { vertices: u32, instances: atomic<u32>, firstVertex: u32, firstInstance: u32, list: array<Drop, ${MAX_DROPS}> }

@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> particles: array<Particle>;
@group(0) @binding(2) var<storage, read> balls: array<Ball>;
@group(0) @binding(3) var<storage, read> white: array<White>;
@group(0) @binding(4) var<storage, read_write> splatW: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> splatF: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> bufA: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> bufB: array<vec4f>;
@group(0) @binding(8) var<storage, read_write> heights: array<f32>;
@group(0) @binding(9) var<storage, read_write> caustic: array<atomic<u32>>;
@group(0) @binding(10) var<storage, read_write> drops: Drops;
@group(1) @binding(0) var volumeOut: texture_storage_3d<rgba16float, write>;
@group(1) @binding(1) var causticOut: texture_storage_2d<rgba16float, write>;

fn vindex(c: vec3i) -> i32 { return c.x + VX * (c.y + VY * c.z); }
fn inVolume(c: vec3i) -> bool { return all(c >= vec3i(0)) && c.x < VX && c.y < VY && c.z < VZ; }

@compute @workgroup_size(256) fn clear(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i < VX * VY * VZ) { atomicStore(&splatW[i], 0u); atomicStore(&splatF[i], 0u); }
  if (i < CX * CZ) { atomicStore(&caustic[i], 0u); }
  if (i == 0) { drops.vertices = 6u; atomicStore(&drops.instances, 0u); drops.firstVertex = 0u; drops.firstInstance = 0u; }
}

fn deposit(p: vec3f, weight: f32, foam: bool) {
  let q = p / DX - 0.5;
  let base = vec3i(floor(q));
  let f = q - vec3f(base);
  for (var n = 0; n < 8; n++) {
    let o = vec3i(n & 1, (n >> 1) & 1, (n >> 2) & 1);
    let c = base + o;
    if (!inVolume(c)) { continue; }
    let w3 = select(1.0 - f, f, o == vec3i(1));
    let w = u32(w3.x * w3.y * w3.z * weight * DSCALE + 0.5);
    if (foam) { atomicAdd(&splatF[vindex(c)], w); } else { atomicAdd(&splatW[vindex(c)], w); }
  }
}

fn addDrop(p: vec3f, size: f32, v: vec3f, kind: f32) {
  let slot = atomicAdd(&drops.instances, 1u);
  if (slot < ${MAX_DROPS}u) { drops.list[slot] = Drop(vec4f(p, size), vec4f(v, kind)); }
  else { atomicStore(&drops.instances, ${MAX_DROPS}u); }
}

@compute @workgroup_size(128) fn splatWater(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.count) { return; }
  let p = particles[g.x];
  deposit(p.pos, 1.0, false);
  // particles that left the body of water would fall below the iso level:
  // draw them as droplets (the height field is the one of the previous frame)
  if (p.near <= 5.0 && (p.id & 1u) == 0u && p.pos.y > heightAt(p.pos.x, p.pos.z) + 0.011) {
    addDrop(p.pos, 0.0032 + 0.0022 * f32((p.id >> 8u) & 255u) / 255.0, p.vel, 0.0);
  }
}

@compute @workgroup_size(128) fn splatWhite(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${MAX_WHITE}u) { return; }
  let w = white[g.x];
  if (w.life <= 0.0) { return; }
  let fade = clamp(w.life * 1.6, 0.0, 1.0);
  if (w.kind < 0.5) {
    addDrop(w.pos, (0.0019 + 0.0018 * fract(f32(g.x) * 0.618)) * (0.4 + 0.6 * fade), w.vel, 1.0);
    deposit(w.pos, 0.08 * fade, true);
  } else {
    deposit(w.pos, fade * select(1.0, 0.7, w.kind > 1.5), true);
    if (w.kind > 1.5 && (g.x % 3u) == 0u) { addDrop(w.pos, 0.0016 + 0.0024 * fract(f32(g.x) * 0.377), w.vel, 2.0); }
  }
}

// voxels inside solids take their value from the surrounding water, so that
// no film of air appears against balls, the bed or the walls
fn solidVoxel(p: vec3f) -> bool {
  if (p.y < terrain(p.x, p.z) || p.x < u.paddleX) { return true; }
  if (p.x > TANK.x - DX || p.z < DX || p.z > TANK.z - DX || p.y < DX) { return true; }
  for (var b = 0u; b < u.balls; b++) {
    if (balls[b].color.w < 0.5) { continue; }
    let d = p - balls[b].posR.xyz;
    let r = balls[b].posR.w + 0.6 * DX;
    if (dot(d, d) < r * r) { return true; }
  }
  return false;
}

@compute @workgroup_size(256) fn prepare(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i >= VX * VY * VZ) { return; }
  let c = vec3i(i % VX, (i / VX) % VY, i / (VX * VY));
  let m = select(1.0, 0.0, solidVoxel((vec3f(c) + 0.5) * DX));
  let w = f32(atomicLoad(&splatW[i])) / DSCALE;
  let f = f32(atomicLoad(&splatF[i])) / DSCALE;
  bufA[i] = vec4f(w * m, m, f, 0.0);
}

const K = array<f32, 5>(0.0625, 0.25, 0.375, 0.25, 0.0625);

@compute @workgroup_size(256) fn blurX(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i >= VX * VY * VZ) { return; }
  let x = i % VX;
  var s = vec4f(0.0);
  for (var k = -2; k <= 2; k++) { s += bufA[i + clamp(x + k, 0, VX - 1) - x] * K[k + 2]; }
  bufB[i] = s;
}
@compute @workgroup_size(256) fn blurY(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i >= VX * VY * VZ) { return; }
  let y = (i / VX) % VY;
  var s = vec4f(0.0);
  for (var k = -2; k <= 2; k++) { s += bufB[i + (clamp(y + k, 0, VY - 1) - y) * VX] * K[k + 2]; }
  bufA[i] = s;
}
@compute @workgroup_size(256) fn blurZ(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i >= VX * VY * VZ) { return; }
  let c = vec3i(i % VX, (i / VX) % VY, i / (VX * VY));
  var s = vec4f(0.0);
  for (var k = -2; k <= 2; k++) { s += bufA[i + (clamp(c.z + k, 0, VZ - 1) - c.z) * VX * VY] * K[k + 2]; }
  var d = 0.0;
  if (s.y > 0.02) { d = s.x / s.y; }
  bufB[i] = vec4f(d, 0.0, s.z, 0.0);
}

// second, narrower pass for a calm glassy surface
@compute @workgroup_size(256) fn smoothX(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i >= VX * VY * VZ) { return; }
  let x = i % VX;
  bufA[i] = bufB[i + max(x - 1, 0) - x] * 0.25 + bufB[i] * 0.5 + bufB[i + min(x + 1, VX - 1) - x] * 0.25;
}
@compute @workgroup_size(256) fn smoothY(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i >= VX * VY * VZ) { return; }
  let y = (i / VX) % VY;
  bufB[i] = bufA[i + (max(y - 1, 0) - y) * VX] * 0.25 + bufA[i] * 0.5 + bufA[i + (min(y + 1, VY - 1) - y) * VX] * 0.25;
}
@compute @workgroup_size(256) fn smoothZ(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i >= VX * VY * VZ) { return; }
  let c = vec3i(i % VX, (i / VX) % VY, i / (VX * VY));
  let s = bufB[i + (max(c.z - 1, 0) - c.z) * VX * VY] * 0.25 + bufB[i] * 0.5 + bufB[i + (min(c.z + 1, VZ - 1) - c.z) * VX * VY] * 0.25;
  bufA[i] = s;
  textureStore(volumeOut, c, vec4f(s.x, s.z, 0.0, 0.0));
}

// top of the connected body of water in each column (spray is ignored)
@compute @workgroup_size(64) fn surface(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i >= VX * VZ) { return; }
  let x = i % VX;
  let z = i / VX;
  var y = 0;
  let ground = terrain((f32(x) + 0.5) * DX, (f32(z) + 0.5) * DX);
  y = min(i32(ground / DX) + 1, VY - 1);
  var h = f32(y) * DX;
  var prev = bufA[x + VX * (y + VY * z)].x;
  if (prev >= ${ISO}) {
    for (var j = y + 1; j < VY; j++) {
      let d = bufA[x + VX * (j + VY * z)].x;
      if (d < ${ISO}) {
        h = (f32(j) - 0.5 + clamp((prev - ${ISO}) / max(prev - d, 1e-4), 0.0, 1.0)) * DX;
        break;
      }
      prev = d;
    }
  }
  heights[i] = h;
}

fn heightAt(x: f32, z: f32) -> f32 {
  let q = vec2f(x, z) / DX - 0.5;
  let c = clamp(vec2i(floor(q)), vec2i(0), vec2i(VX - 2, VZ - 2));
  let f = clamp(q - vec2f(c), vec2f(0.0), vec2f(1.0));
  let i = c.x + VX * c.y;
  return mix(mix(heights[i], heights[i + 1], f.x), mix(heights[i + VX], heights[i + VX + 1], f.x), f.y);
}

// forward light transport: refract a regular grid of rays at the surface and
// count where they land on the bed
@compute @workgroup_size(8, 8) fn photons(@builtin(global_invocation_id) g: vec3u) {
  let size = vec2u(u32(CX) * 2u, u32(CZ) * 2u);
  if (g.x >= size.x || g.y >= size.y) { return; }
  let x = (f32(g.x) + 0.5) / f32(size.x) * TANK.x;
  let z = (f32(g.y) + 0.5) / f32(size.y) * TANK.z;
  if (x < u.paddleX) { return; }
  let h = heightAt(x, z);
  let ground = terrain(x, z);
  if (h <= ground + 0.004) {
    return;
  }
  let e = 0.012;
  let n = normalize(vec3f(heightAt(x - e, z) - heightAt(x + e, z), 2.0 * e, heightAt(x, z - e) - heightAt(x, z + e)));
  let d = refract(-u.light.xyz, n, 0.75);
  if (d.y > -0.05) { return; }
  var t = (h - ground) / -d.y;
  var q = vec3f(x, h, z) + d * t;
  t += (q.y - terrain(q.x, q.z)) / -d.y;
  q = vec3f(x, h, z) + d * t;
  // light reflected off steep faces never reaches the bed
  let strength = clamp(n.y * 1.3 - 0.3, 0.0, 1.0);
  let cx = q.x / TANK.x * f32(CX) - 0.5;
  let cz = q.z / TANK.z * f32(CZ) - 0.5;
  let bx = i32(floor(cx)); let bz = i32(floor(cz));
  let fx = cx - f32(bx); let fz = cz - f32(bz);
  for (var k = 0; k < 4; k++) {
    let ox = k & 1; let oz = k >> 1;
    let px = bx + ox; let pz = bz + oz;
    if (px < 0 || pz < 0 || px >= CX || pz >= CZ) { continue; }
    let w = select(1.0 - fx, fx, ox == 1) * select(1.0 - fz, fz, oz == 1);
    atomicAdd(&caustic[px + CX * pz], u32(w * strength * 256.0));
  }
}

@compute @workgroup_size(8, 8) fn causticResolve(@builtin(global_invocation_id) g: vec3u) {
  let x = i32(g.x); let z = i32(g.y);
  if (x >= CX || z >= CZ) { return; }
  var s = 0.0;
  var wsum = 0.0;
  for (var j = -2; j <= 2; j++) {
    for (var i = -2; i <= 2; i++) {
      let px = clamp(x + i, 0, CX - 1); let pz = clamp(z + j, 0, CZ - 1);
      let w = K[i + 2] * K[j + 2];
      s += f32(atomicLoad(&caustic[px + CX * pz])) * w;
      wsum += w;
    }
  }
  // four photons per texel on flat water give exactly 1
  textureStore(causticOut, vec2i(x, z), vec4f(s / wsum / (256.0 * 4.0), 0.0, 0.0, 1.0));
}
`;

export class TankCompute {
  constructor(device, sim) {
    this.device = device;
    this.sim = sim;
    const S = GPUBufferUsage.STORAGE, D = GPUBufferUsage.COPY_DST;
    const make = (size, usage = S) => device.createBuffer({ size, usage });
    this.uniform = make(32, GPUBufferUsage.UNIFORM | D);
    this.splatW = make(VOXELS * 4);
    this.splatF = make(VOXELS * 4);
    this.bufA = make(VOXELS * 16);
    this.bufB = make(VOXELS * 16);
    this.heights = make(VX * VZ * 4, S);
    this.caustic = make(CAUSTIC_X * CAUSTIC_Z * 4);
    this.drops = make(16 + MAX_DROPS * 32, S | GPUBufferUsage.INDIRECT);
    // the indirect arguments live in a copy: a buffer cannot be bound for writing and used as indirect in one scope
    this.volume = device.createTexture({ size: [VX, VY, VZ], dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    this.causticMap = device.createTexture({ size: [CAUSTIC_X, CAUSTIC_Z], format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });

    const C = GPUShaderStage.COMPUTE;
    const buf = (binding, type) => ({ binding, visibility: C, buffer: { type } });
    const layout0 = device.createBindGroupLayout({
      entries: [
        buf(0, 'uniform'), buf(1, 'read-only-storage'), buf(2, 'read-only-storage'), buf(3, 'read-only-storage'),
        ...[4, 5, 6, 7, 8, 9, 10].map((b) => buf(b, 'storage')),
      ],
    });
    const layout1 = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } },
        { binding: 1, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '2d' } },
      ],
    });
    const list = [this.uniform, sim.buffers.particles, sim.buffers.balls, sim.buffers.white, this.splatW, this.splatF, this.bufA, this.bufB, this.heights, this.caustic, this.drops];
    this.bind0 = device.createBindGroup({ layout: layout0, entries: list.map((buffer, binding) => ({ binding, resource: { buffer } })) });
    this.bind1 = device.createBindGroup({ layout: layout1, entries: [{ binding: 0, resource: this.volume.createView() }, { binding: 1, resource: this.causticMap.createView() }] });
    const module = shader(device, COMPUTE, 'tank-compute');
    const pl = device.createPipelineLayout({ bindGroupLayouts: [layout0, layout1] });
    this.pipelines = {};
    for (const entryPoint of ['clear', 'splatWater', 'splatWhite', 'prepare', 'blurX', 'blurY', 'blurZ', 'smoothX', 'smoothY', 'smoothZ', 'surface', 'photons', 'causticResolve']) {
      this.pipelines[entryPoint] = device.createComputePipeline({ layout: pl, compute: { module, entryPoint } });
    }
  }

  run(encoder, { paddleX, time, light }) {
    const data = new ArrayBuffer(32);
    new Uint32Array(data, 0, 2).set([this.sim.count, this.sim.balls]);
    new Float32Array(data, 8, 2).set([paddleX, time]);
    new Float32Array(data, 16, 4).set([light[0], light[1], light[2], 0]);
    this.device.queue.writeBuffer(this.uniform, 0, data);
    const pass = encoder.beginComputePass();
    pass.setBindGroup(0, this.bind0);
    pass.setBindGroup(1, this.bind1);
    const run = (name, x, y = 1) => {
      pass.setPipeline(this.pipelines[name]);
      pass.dispatchWorkgroups(x, y);
    };
    const vox = Math.ceil(VOXELS / 256);
    // dispatches are limited to 65535 groups per axis
    const big = (name) => run(name, vox);
    run('clear', vox);
    run('splatWater', Math.ceil(this.sim.count / 128));
    run('splatWhite', Math.ceil(MAX_WHITE / 128));
    big('prepare');
    big('blurX');
    big('blurY');
    big('blurZ');
    big('smoothX');
    big('smoothY');
    big('smoothZ');
    run('surface', Math.ceil((VX * VZ) / 64));
    run('photons', Math.ceil((CAUSTIC_X * 2) / 8), Math.ceil((CAUSTIC_Z * 2) / 8));
    run('causticResolve', Math.ceil(CAUSTIC_X / 8), Math.ceil(CAUSTIC_Z / 8));
    pass.end();
  }
}
