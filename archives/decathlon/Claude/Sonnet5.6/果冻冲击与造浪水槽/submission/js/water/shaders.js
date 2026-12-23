// WGSL compute kernels of the wave tank: an APIC particle / MAC grid solver with a
// red-black SOR pressure projection, two-way coupled rigid balls and whitewater.
import { WGSL_CONSTS } from './params.js';

export const PARTICLE_STRIDE = 80;
export const BALL_STRIDE = 96;
export const WHITE_STRIDE = 32;
export const MAX_WHITE = 1 << 17;
export const MAX_EVENTS = 64;
export const BRICK = 4;

export const STRUCTS = /* wgsl */ `
struct Particle { pos: vec3f, id: u32, vel: vec3f, near: f32, c0: vec3f, p0: f32, c1: vec3f, p1: f32, c2: vec3f, p2: f32 }
struct Ball {
  posR: vec4f,    // position, radius
  velD: vec4f,    // velocity, density relative to water
  omg: vec4f,     // angular velocity, submerged fraction
  quat: vec4f,
  color: vec4f,   // colour, active flag
  misc: vec4f,    // entry strength, local water level, hit cooldown, group
}
struct White { pos: vec3f, life: f32, vel: vec3f, kind: f32 }
`;

export const SIM_WGSL = /* wgsl */ `
${WGSL_CONSTS}
${STRUCTS}
struct Params {
  dt: f32, time: f32, count: u32, balls: u32,
  paddleX: f32, paddleV: f32, stiffness: f32, damping: f32,
  stepIndex: u32, seed: u32, splash: f32, foamRate: f32,
}
struct Event { kind: f32, speed: f32, x: f32, ball: f32 }
struct Events { count: atomic<u32>, pad0: u32, pad1: u32, pad2: u32, data: array<Event, ${MAX_EVENTS}> }

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(2) var<storage, read_write> sorted: array<Particle>;
@group(0) @binding(3) var<storage, read_write> acc: array<atomic<i32>>;
@group(0) @binding(4) var<storage, read_write> vel: array<f32>;
@group(0) @binding(5) var<storage, read_write> pressure: array<f32>;
@group(0) @binding(6) var<storage, read_write> rhs: array<f32>;
@group(0) @binding(7) var<storage, read_write> cellType: array<u32>;
@group(0) @binding(8) var<storage, read_write> cellCount: array<atomic<u32>>;
@group(0) @binding(9) var<storage, read_write> bricks: array<atomic<u32>>;
@group(0) @binding(10) var<storage, read_write> balls: array<Ball>;
@group(0) @binding(11) var<storage, read_write> events: Events;
@group(0) @binding(12) var<storage, read_write> white: array<White>;
@group(0) @binding(13) var<storage, read_write> whiteHead: atomic<u32>;
@group(0) @binding(14) var<storage, read_write> ext: array<vec2f>;
@group(0) @binding(15) var<storage, read_write> solidVel: array<vec4f>;

const AIR = 0u;
const FLUID = 1u;
const SOLID = 2u;
const SCALE = 262144.0;
const FN: i32 = (NX + 1) * (NY + 1) * (NZ + 1);
const CN: i32 = NX * NY * NZ;
const BX: i32 = (NX + ${BRICK - 1}) / ${BRICK};
const BY: i32 = (NY + ${BRICK - 1}) / ${BRICK};
const BZ: i32 = (NZ + ${BRICK - 1}) / ${BRICK};

fn faceIndex(i: i32, j: i32, k: i32) -> i32 { return i + (NX + 1) * (j + (NY + 1) * k); }
fn cellIndex(i: i32, j: i32, k: i32) -> i32 { return i + NX * (j + NY * k); }
fn inCells(c: vec3i) -> bool { return all(c >= vec3i(0)) && c.x < NX && c.y < NY && c.z < NZ; }
fn cellOf(p: vec3f) -> vec3i { return clamp(vec3i(floor(p / H)), vec3i(0), vec3i(NX - 1, NY - 1, NZ - 1)); }
fn typeAt(c: vec3i) -> u32 {
  if (!inCells(c)) { return SOLID; }
  return cellType[cellIndex(c.x, c.y, c.z)];
}
fn countAt(c: vec3i) -> u32 {
  if (!inCells(c)) { return 0u; }
  return atomicLoad(&cellCount[cellIndex(c.x, c.y, c.z)]);
}
fn faceMax(axis: i32) -> vec3i {
  var m = vec3i(NX - 1, NY - 1, NZ - 1);
  m[axis] += 1;
  return m;
}
fn faceOffset(axis: i32) -> vec3f {
  var o = vec3f(0.5);
  o[axis] = 0.0;
  return o;
}

fn hashU(x: u32) -> u32 {
  var v = x * 747796405u + 2891336453u;
  v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (v >> 22u) ^ v;
}
fn rand(a: u32, b: u32) -> f32 { return f32(hashU(a ^ hashU(b + 0x9e3779b9u))) / 4294967295.0; }

// ------------------------------------------------------------------ clear
@compute @workgroup_size(256) fn clearGrid(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i < FN * 6) { atomicStore(&acc[i], 0); }
  if (i < CN) { atomicStore(&cellCount[i], 0u); }
}

// ------------------------------------------------------------------ particle to grid
@compute @workgroup_size(128) fn p2g(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= P.count) { return; }
  let p = particles[g.x];
  let c = cellOf(p.pos);
  atomicAdd(&cellCount[cellIndex(c.x, c.y, c.z)], 1u);
  for (var axis = 0; axis < 3; axis++) {
    let q = p.pos / H - faceOffset(axis);
    let base = vec3i(floor(q));
    let fr = q - vec3f(base);
    let limit = faceMax(axis);
    var grad = p.c0;
    if (axis == 1) { grad = p.c1; } else if (axis == 2) { grad = p.c2; }
    for (var n = 0; n < 8; n++) {
      let o = vec3i(n & 1, (n >> 1) & 1, (n >> 2) & 1);
      let node = base + o;
      if (any(node < vec3i(0)) || any(node > limit)) { continue; }
      let w3 = select(1.0 - fr, fr, o == vec3i(1));
      let w = w3.x * w3.y * w3.z;
      let d = (vec3f(o) - fr) * H;
      let value = p.vel[axis] + dot(grad, d);
      let slot = faceIndex(node.x, node.y, node.z) * 6 + axis * 2;
      atomicAdd(&acc[slot], i32(round(value * w * SCALE)));
      atomicAdd(&acc[slot + 1], i32(round(w * SCALE)));
    }
  }
}

@compute @workgroup_size(256) fn gridUpdate(@builtin(global_invocation_id) g: vec3u) {
  let f = i32(g.x);
  if (f >= FN) { return; }
  for (var axis = 0; axis < 3; axis++) {
    let m = atomicLoad(&acc[f * 6 + axis * 2 + 1]);
    var v = 0.0;
    if (m > 0) {
      v = f32(atomicLoad(&acc[f * 6 + axis * 2])) / f32(m);
      if (axis == 1) { v -= 9.81 * P.dt; }
      v *= 1.0 - P.damping;
    }
    vel[f * 3 + axis] = v;
  }
}

// ------------------------------------------------------------------ cell types and solids
@compute @workgroup_size(256) fn classify(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i >= CN) { return; }
  let c = vec3i(i % NX, (i / NX) % NY, i / (NX * NY));
  let p = (vec3f(c) + 0.5) * H;
  var t = AIR;
  var sv = vec3f(0.0);
  if (atomicLoad(&cellCount[i]) > 0u) { t = FLUID; }
  if (p.y < terrain(p.x, p.z)) { t = SOLID; }
  if (p.x < P.paddleX) { t = SOLID; sv = vec3f(P.paddleV, 0.0, 0.0); }
  for (var b = 0u; b < P.balls; b++) {
    if (balls[b].color.w < 0.5) { continue; }
    let d = p - balls[b].posR.xyz;
    let r = balls[b].posR.w * 0.97;
    if (dot(d, d) < r * r) { t = SOLID; sv = balls[b].velD.xyz; break; }
  }
  cellType[i] = t;
  solidVel[i] = vec4f(sv, 0.0);
}

fn faceVelocity(f: i32, axis: i32, neighbour: vec3i) -> f32 {
  if (!inCells(neighbour)) { return 0.0; }
  let n = cellIndex(neighbour.x, neighbour.y, neighbour.z);
  if (cellType[n] == SOLID) { return solidVel[n][axis]; }
  return vel[f * 3 + axis];
}

@compute @workgroup_size(256) fn divergence(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x);
  if (i >= CN) { return; }
  if (cellType[i] != FLUID) { rhs[i] = 0.0; pressure[i] = 0.0; return; }
  let c = vec3i(i % NX, (i / NX) % NY, i / (NX * NY));
  var flux = 0.0;
  var airNear = false;
  for (var axis = 0; axis < 3; axis++) {
    var e = vec3i(0);
    e[axis] = 1;
    let lo = faceIndex(c.x, c.y, c.z);
    let hi = faceIndex(c.x + e.x, c.y + e.y, c.z + e.z);
    flux += faceVelocity(hi, axis, c + e) - faceVelocity(lo, axis, c - e);
    airNear = airNear || typeAt(c + e) == AIR || typeAt(c - e) == AIR;
  }
  // drift correction keeps the particle density, and so the volume, constant
  let n = f32(atomicLoad(&cellCount[i]));
  var target_ = clamp(n / 8.0 - 1.0, 0.0, 1.0);
  if (!airNear && n < 7.0) { target_ = -(1.0 - n / 8.0) * 0.35; }
  rhs[i] = -flux + P.stiffness * target_ * H / P.dt;
}

fn relax(c: vec3i) {
  let i = cellIndex(c.x, c.y, c.z);
  if (cellType[i] != FLUID) { return; }
  var sum = 0.0;
  var n = 0.0;
  if (c.x > 0) { let t = cellType[i - 1]; if (t != SOLID) { n += 1.0; if (t == FLUID) { sum += pressure[i - 1]; } } }
  if (c.x < NX - 1) { let t = cellType[i + 1]; if (t != SOLID) { n += 1.0; if (t == FLUID) { sum += pressure[i + 1]; } } }
  if (c.y > 0) { let t = cellType[i - NX]; if (t != SOLID) { n += 1.0; if (t == FLUID) { sum += pressure[i - NX]; } } }
  if (c.y < NY - 1) { let t = cellType[i + NX]; if (t != SOLID) { n += 1.0; if (t == FLUID) { sum += pressure[i + NX]; } } }
  if (c.z > 0) { let t = cellType[i - NX * NY]; if (t != SOLID) { n += 1.0; if (t == FLUID) { sum += pressure[i - NX * NY]; } } }
  if (c.z < NZ - 1) { let t = cellType[i + NX * NY]; if (t != SOLID) { n += 1.0; if (t == FLUID) { sum += pressure[i + NX * NY]; } } }
  if (n == 0.0) { return; }
  let q = (sum + rhs[i]) / n;
  pressure[i] += 1.82 * (q - pressure[i]);
}

@compute @workgroup_size(8, 8, 1) fn sorRed(@builtin(global_invocation_id) g: vec3u) {
  let j = i32(g.y); let k = i32(g.z);
  let i = i32(g.x) * 2 + ((j + k) & 1);
  if (i < NX && j < NY && k < NZ) { relax(vec3i(i, j, k)); }
}
@compute @workgroup_size(8, 8, 1) fn sorBlack(@builtin(global_invocation_id) g: vec3u) {
  let j = i32(g.y); let k = i32(g.z);
  let i = i32(g.x) * 2 + ((j + k + 1) & 1);
  if (i < NX && j < NY && k < NZ) { relax(vec3i(i, j, k)); }
}

// ------------------------------------------------------------------ projection and extrapolation
@compute @workgroup_size(256) fn project(@builtin(global_invocation_id) g: vec3u) {
  let f = i32(g.x);
  if (f >= FN) { return; }
  let c = vec3i(f % (NX + 1), (f / (NX + 1)) % (NY + 1), f / ((NX + 1) * (NY + 1)));
  for (var axis = 0; axis < 3; axis++) {
    if (any(c > faceMax(axis))) { ext[f * 3 + axis] = vec2f(0.0); continue; }
    var e = vec3i(0);
    e[axis] = 1;
    let l = c - e;
    let tl = typeAt(l);
    let tr = typeAt(c);
    var v = vel[f * 3 + axis];
    var valid = 0.0;
    if (tl == SOLID || tr == SOLID) {
      var sv = 0.0;
      if (tr == SOLID && inCells(c)) { sv = solidVel[cellIndex(c.x, c.y, c.z)][axis]; }
      else if (tl == SOLID && inCells(l)) { sv = solidVel[cellIndex(l.x, l.y, l.z)][axis]; }
      v = sv;
      valid = select(0.0, 1.0, tl == FLUID || tr == FLUID);
    } else if (tl == FLUID || tr == FLUID) {
      var pl = 0.0; var pr = 0.0;
      if (tl == FLUID) { pl = pressure[cellIndex(l.x, l.y, l.z)]; }
      if (tr == FLUID) { pr = pressure[cellIndex(c.x, c.y, c.z)]; }
      v -= pr - pl;
      valid = 1.0;
    }
    vel[f * 3 + axis] = v;
    ext[f * 3 + axis] = vec2f(v, valid);
  }
}

fn gather(f: i32, axis: i32, c: vec3i) -> vec2f {
  let limit = faceMax(axis);
  var sum = 0.0;
  var n = 0.0;
  for (var d = 0; d < 6; d++) {
    var o = vec3i(0);
    o[d / 2] = select(-1, 1, (d & 1) == 1);
    let q = c + o;
    if (any(q < vec3i(0)) || any(q > limit)) { continue; }
    let s = ext[faceIndex(q.x, q.y, q.z) * 3 + axis];
    if (s.y > 0.5) { sum += s.x; n += 1.0; }
  }
  if (n == 0.0) { return vec2f(0.0); }
  return vec2f(sum / n, 1.0);
}

// push velocities one layer into the air so surface particles sample sane values
@compute @workgroup_size(256) fn extrapolate(@builtin(global_invocation_id) g: vec3u) {
  let f = i32(g.x);
  if (f >= FN) { return; }
  let c = vec3i(f % (NX + 1), (f / (NX + 1)) % (NY + 1), f / ((NX + 1) * (NY + 1)));
  for (var axis = 0; axis < 3; axis++) {
    if (any(c > faceMax(axis))) { continue; }
    let s = ext[f * 3 + axis];
    if (s.y > 0.5) { continue; }
    let n = gather(f, axis, c);
    if (n.y > 0.5) { vel[f * 3 + axis] = n.x; }
  }
}

// ------------------------------------------------------------------ grid to particle
fn sampleVel(p: vec3f) -> vec3f {
  var out = vec3f(0.0);
  for (var axis = 0; axis < 3; axis++) {
    let limit = faceMax(axis);
    let q = clamp(p / H - faceOffset(axis), vec3f(0.0), vec3f(limit) - 0.001);
    let base = vec3i(floor(q));
    let fr = q - vec3f(base);
    var s = 0.0;
    for (var n = 0; n < 8; n++) {
      let o = vec3i(n & 1, (n >> 1) & 1, (n >> 2) & 1);
      let node = base + o;
      let w3 = select(1.0 - fr, fr, o == vec3i(1));
      s += w3.x * w3.y * w3.z * vel[faceIndex(node.x, node.y, node.z) * 3 + axis];
    }
    out[axis] = s;
  }
  return out;
}

@compute @workgroup_size(128) fn g2p(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= P.count) { return; }
  var p = particles[g.x];
  var v = vec3f(0.0);
  for (var axis = 0; axis < 3; axis++) {
    let limit = faceMax(axis);
    let q = clamp(p.pos / H - faceOffset(axis), vec3f(0.0), vec3f(limit) - 0.001);
    let base = vec3i(floor(q));
    let fr = q - vec3f(base);
    var s = 0.0;
    var grad = vec3f(0.0);
    for (var n = 0; n < 8; n++) {
      let o = vec3i(n & 1, (n >> 1) & 1, (n >> 2) & 1);
      let node = base + o;
      let w3 = select(1.0 - fr, fr, o == vec3i(1));
      let dw = select(vec3f(-1.0), vec3f(1.0), o == vec3i(1));
      let value = vel[faceIndex(node.x, node.y, node.z) * 3 + axis];
      s += w3.x * w3.y * w3.z * value;
      grad += vec3f(dw.x * w3.y * w3.z, w3.x * dw.y * w3.z, w3.x * w3.y * dw.z) * value;
    }
    v[axis] = s;
    grad /= H;
    if (axis == 0) { p.c0 = grad; } else if (axis == 1) { p.c1 = grad; } else { p.c2 = grad; }
  }

  // second order advection through the grid field
  let mid = p.pos + v * (0.5 * P.dt);
  var x = p.pos + sampleVel(mid) * P.dt;
  let near = countAt(cellOf(p.pos));
  // isolated droplets fly ballistically
  if (near <= 1u) {
    v = p.vel + vec3f(0.0, -9.81 * P.dt, 0.0);
    x = p.pos + v * P.dt;
    p.c0 = vec3f(0.0); p.c1 = vec3f(0.0); p.c2 = vec3f(0.0);
  }

  // balls push water out of their volume (this is what makes the splash)
  for (var b = 0u; b < P.balls; b++) {
    if (balls[b].color.w < 0.5) { continue; }
    let c = balls[b].posR.xyz;
    let r = balls[b].posR.w + 0.2 * H;
    let d = x - c;
    let l2 = dot(d, d);
    let entry = balls[b].misc.x;
    if (l2 < r * r) {
      let l = sqrt(l2);
      let n = select(vec3f(0.0, 1.0, 0.0), d / l, l > 1e-5);
      x = c + n * r;
      let rel = dot(v - balls[b].velD.xyz, n);
      if (rel < 0.0) { v -= n * rel; }
    }
    // an entering ball throws a crown of water outward and up
    if (entry > 0.05) {
      let outer = balls[b].posR.w + 2.2 * H;
      let level = balls[b].misc.y;
      if (l2 < outer * outer && abs(x.y - level) < 2.0 * H && d.y > -balls[b].posR.w) {
        let radial = normalize(vec3f(d.x, 0.0, d.z) + vec3f(1e-5, 0.0, 0.0));
        let k = entry * P.splash * P.dt * (0.6 + 0.8 * rand(p.id, P.stepIndex));
        v += (radial * 9.0 + vec3f(0.0, 17.0, 0.0)) * k;
      }
    }
  }

  // tank walls, floor relief and the piston
  let m = 0.22 * H;
  if (x.x < P.paddleX + m) { x.x = P.paddleX + m; v.x = max(v.x, P.paddleV); }
  if (x.x > TANK.x - m) { x.x = TANK.x - m; v.x = min(v.x, 0.0); }
  if (x.z < m) { x.z = m; v.z = max(v.z, 0.0); }
  if (x.z > TANK.z - m) { x.z = TANK.z - m; v.z = min(v.z, 0.0); }
  if (x.y < m) { x.y = m; v.y = max(v.y, 0.0); }
  if (x.y > TANK.y - m) { x.y = TANK.y - m; v.y = min(v.y, 0.0); }
  let ground = terrain(x.x, x.z);
  if (x.y < ground + m) {
    let n = terrainNormal(x.x, x.z);
    x += n * ((ground + m - x.y) * n.y);
    x.y = max(x.y, terrain(x.x, x.z) + m);
    let vn = dot(v, n);
    if (vn < 0.0) { v -= n * vn; }
  }
  x = clamp(x, vec3f(m), TANK - vec3f(m));

  let speed = length(v);
  if (speed > 4.5) { v *= 4.5 / speed; }
  p.pos = x;
  p.vel = v;
  p.near = f32(near);
  particles[g.x] = p;
}

// ------------------------------------------------------------------ reordering for locality
fn brickOf(p: vec3f) -> i32 {
  let c = cellOf(p) / ${BRICK};
  return c.x + BX * (c.y + BY * c.z);
}
@compute @workgroup_size(256) fn sortClear(@builtin(global_invocation_id) g: vec3u) {
  if (i32(g.x) < BX * BY * BZ) { atomicStore(&bricks[g.x], 0u); }
}
@compute @workgroup_size(128) fn sortCount(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= P.count) { return; }
  atomicAdd(&bricks[brickOf(particles[g.x].pos)], 1u);
}
@compute @workgroup_size(1) fn sortScan() {
  var sum = 0u;
  for (var b = 0; b < BX * BY * BZ; b++) {
    let n = atomicLoad(&bricks[b]);
    atomicStore(&bricks[b], sum);
    sum += n;
  }
}
@compute @workgroup_size(128) fn sortMove(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= P.count) { return; }
  let p = particles[g.x];
  sorted[atomicAdd(&bricks[brickOf(p.pos)], 1u)] = p;
}

// ------------------------------------------------------------------ rigid balls
fn report(kind: f32, speed: f32, x: f32, ball: f32) {
  let slot = atomicAdd(&events.count, 1u);
  if (slot < ${MAX_EVENTS}u) { events.data[slot] = Event(kind, speed, x, ball); }
}

// height of the water surface in one column near a ball
fn columnLevel(x: f32, z: f32, y: f32, r: f32) -> f32 {
  let i = i32(floor(x / H));
  let k = i32(floor(z / H));
  let top = min(i32(floor((y + r + 2.0 * H) / H)), NY - 1);
  let bottom = max(i32(floor((y - r - 2.0 * H) / H)), 0);
  for (var j = top; j >= bottom; j--) {
    let c = vec3i(i, j, k);
    let n = countAt(c);
    if (n >= 3u && typeAt(c) == FLUID) {
      let below = typeAt(c - vec3i(0, 1, 0));
      if (below == AIR) { continue; }  // flying spray
      if (j == top) { return y + 3.0 * r; }
      return (f32(j) + min(f32(n) / 8.0, 1.0)) * H;
    }
    if (typeAt(c) == SOLID && f32(j + 1) * H <= terrain(x, z) + H) { return f32(j) * H; }
  }
  return y - 3.0 * r;
}

@compute @workgroup_size(1) fn ballForces(@builtin(global_invocation_id) g: vec3u) {
  let index = g.x;
  if (index >= P.balls) { return; }
  var b = balls[index];
  if (b.color.w < 0.5) { return; }
  let r = b.posR.w;
  var x = b.posR.xyz;
  var v = b.velD.xyz;
  let dt = P.dt;

  // water level in a ring around the ball
  var levels: array<f32, 8>;
  var valid: array<f32, 8>;
  var sum = 0.0;
  var num = 0.0;
  let ring = r + 1.3 * H;
  for (var k = 0; k < 8; k++) {
    let a = f32(k) * 0.785398;
    let sx = x.x + cos(a) * ring;
    let sz = x.z + sin(a) * ring;
    valid[k] = 0.0;
    if (sx < P.paddleX || sx > TANK.x || sz < 0.0 || sz > TANK.z || terrain(sx, sz) > x.y + r) { continue; }
    var y = columnLevel(sx, sz, x.y, r);
    levels[k] = clamp(y, x.y - r - H, x.y + r + H);
    valid[k] = 1.0;
    sum += levels[k];
    num += 1.0;
  }
  var level = x.y - 2.0 * r;
  if (num > 0.0) { level = sum / num; }
  let depth = clamp(level - (x.y - r), 0.0, 2.0 * r);
  let frac = depth * depth * (3.0 * r - depth) / (4.0 * r * r * r);
  var slope = vec2f(0.0);
  var sn = vec2f(0.0);
  for (var k = 0; k < 4; k++) {
    if (valid[k] * valid[k + 4] > 0.5) {
      let a = f32(k) * 0.785398;
      let d = (levels[k] - levels[k + 4]) / (2.0 * ring);
      slope += vec2f(cos(a), sin(a)) * d;
      sn += vec2f(cos(a) * cos(a), sin(a) * sin(a));
    }
  }
  slope = clamp(slope / max(sn, vec2f(1.0)), vec2f(-0.8), vec2f(0.8));

  // water velocity around the ball
  var u = vec3f(0.0);
  var un = 0.0;
  let shell = r + 1.2 * H;
  for (var k = 0; k < 26; k++) {
    let f = (f32(k) + 0.5) / 26.0;
    let cy = 1.0 - 2.0 * f;
    let sy = sqrt(max(0.0, 1.0 - cy * cy));
    let a = f32(k) * 2.399963;
    let q = x + vec3f(cos(a) * sy, cy, sin(a) * sy) * shell;
    let c = vec3i(floor(q / H));
    if (typeAt(c) == FLUID) {
      u += sampleVel(q);
      un += 1.0;
    }
  }
  if (un > 0.0) { u /= un; }

  // forces per unit mass of the ball, added mass included
  let rho = b.velD.w;
  let inertia = rho + 0.5 * frac;
  var a = vec3f(0.0, -9.81 * rho, 0.0);
  a.y += 9.81 * frac;
  a.x -= 9.81 * frac * slope.x * 1.25;
  a.z -= 9.81 * frac * slope.y * 1.25;
  a /= inertia;
  v += a * dt;

  // drag towards the local flow (implicit, stable for light balls)
  let rel = length(u - v);
  let wet = max(frac, 0.0) * min(un / 8.0, 1.0);
  let k = dt * wet * (0.5 * 0.75 * 3.14159 * r * r * rel / (4.19 * r * r * r) + 1.6) / inertia;
  v = (v + k * u) / (1.0 + k);
  // water slows a plunging ball and damps bobbing
  v.y *= 1.0 - dt * wet * 2.2 / inertia;

  // lift from fast flow over the bed lets heavy balls hop in big surf
  let ground = terrain(x.x, x.z);
  if (rho > 1.3 && x.y - r - ground < 0.02) {
    let flow = length(u.xz);
    if (flow > 0.28) { v.y += dt * wet * (flow - 0.28) * (flow) * 46.0 / inertia; }
  }

  let speed = length(v);
  if (speed > 5.0) { v *= 5.0 / speed; }
  x += v * dt;

  // bed contact with rolling
  var w = b.omg.xyz;
  let n = terrainNormal(x.x, x.z);
  let gap = (x.y - terrain(x.x, x.z)) * n.y;
  if (gap < r) {
    x += n * (r - gap);
    let vn = dot(v, n);
    if (vn < 0.0) {
      if (vn < -0.45) { report(2.0, -vn, x.x, f32(index)); }
      v -= n * vn * (1.0 + select(0.0, 0.35, vn < -0.35));
    }
    v *= 1.0 - dt * 0.9;
    w = mix(w, cross(n, v) / r, min(1.0, dt * 30.0));
  }
  // walls and piston
  var hit = 0.0;
  if (x.x < P.paddleX + r) { x.x = P.paddleX + r; v.x = max(v.x, P.paddleV * 1.15); }
  if (x.x > TANK.x - r) { x.x = TANK.x - r; if (v.x > 0.0) { hit = v.x; v.x *= -0.45; } }
  if (x.z < r) { x.z = r; if (v.z < 0.0) { hit = -v.z; v.z *= -0.45; } }
  if (x.z > TANK.z - r) { x.z = TANK.z - r; if (v.z > 0.0) { hit = v.z; v.z *= -0.45; } }
  if (x.y > TANK.y + 0.25) { x.y = TANK.y + 0.25; v.y = min(v.y, 0.0); }
  if (hit > 0.3 && b.misc.z <= 0.0) { report(3.0, hit, x.x, f32(index)); b.misc.z = 0.15; }

  // water entry
  var entry = b.misc.x * exp(-dt / 0.07);
  if (b.omg.w < 0.08 && frac >= 0.08 && v.y < -0.45) {
    entry = -v.y;
    report(0.0, -v.y, x.x, f32(index));
  }

  w *= 1.0 - dt * (0.4 + 2.5 * wet);
  var q = b.quat;
  let h = 0.5 * dt * w;
  q += vec4f(h * q.w + cross(h, q.xyz), -dot(h, q.xyz));
  q = normalize(q);

  b.posR = vec4f(x, r);
  b.velD = vec4f(v, rho);
  b.omg = vec4f(w, frac);
  b.quat = q;
  b.misc.x = entry;
  b.misc.y = level;
  b.misc.z = max(0.0, b.misc.z - dt);
  balls[index] = b;
}

@compute @workgroup_size(1) fn ballPairs() {
  for (var i = 0u; i < P.balls; i++) {
    if (balls[i].color.w < 0.5) { continue; }
    for (var j = i + 1u; j < P.balls; j++) {
      if (balls[j].color.w < 0.5) { continue; }
      let d = balls[j].posR.xyz - balls[i].posR.xyz;
      let rr = balls[i].posR.w + balls[j].posR.w;
      let l = length(d);
      if (l >= rr || l < 1e-6) { continue; }
      let n = d / l;
      let wa = 1.0 / (balls[i].velD.w + 0.25);
      let wb = 1.0 / (balls[j].velD.w + 0.25);
      let push = (rr - l) / (wa + wb);
      balls[i].posR = vec4f(balls[i].posR.xyz - n * push * wa, balls[i].posR.w);
      balls[j].posR = vec4f(balls[j].posR.xyz + n * push * wb, balls[j].posR.w);
      let vn = dot(balls[j].velD.xyz - balls[i].velD.xyz, n);
      if (vn < 0.0) {
        let imp = -(1.0 + 0.55) * vn / (wa + wb);
        balls[i].velD = vec4f(balls[i].velD.xyz - n * imp * wa, balls[i].velD.w);
        balls[j].velD = vec4f(balls[j].velD.xyz + n * imp * wb, balls[j].velD.w);
        if (vn < -0.22) { report(1.0, -vn, balls[i].posR.x, f32(i)); }
      }
    }
  }
}

// ------------------------------------------------------------------ whitewater
fn spawn(pos: vec3f, v: vec3f, life: f32, kind: f32) {
  let slot = atomicAdd(&whiteHead, 1u) % ${MAX_WHITE}u;
  white[slot] = White(pos, life, v, kind);
}

@compute @workgroup_size(128) fn emitWhite(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= P.count) { return; }
  let p = particles[g.x];
  let speed = length(p.vel);
  if (speed < 0.45 || P.foamRate <= 0.0) { return; }
  let c = cellOf(p.pos);
  let above = countAt(c + vec3i(0, 2, 0));
  if (above > 5u) { return; }
  // strong straining, as in a plunging crest or a wall slap, traps air
  let sxy = p.c0.y + p.c1.x; let sxz = p.c0.z + p.c2.x; let syz = p.c1.z + p.c2.y;
  let strain = sqrt(p.c0.x * p.c0.x + p.c1.y * p.c1.y + p.c2.z * p.c2.z + 0.5 * (sxy * sxy + sxz * sxz + syz * syz));
  let chance = smoothstep(7.0, 22.0, strain) * smoothstep(0.45, 1.3, speed) * P.foamRate * P.dt;
  if (rand(p.id, P.stepIndex * 7u + 1u) >= chance) { return; }
  let j = vec3f(rand(p.id, P.stepIndex + 11u), rand(p.id, P.stepIndex + 23u), rand(p.id, P.stepIndex + 37u)) - 0.5;
  let life = 0.6 + 2.2 * rand(p.id, P.stepIndex + 51u);
  spawn(p.pos + j * H, p.vel + j * speed * 0.55 + vec3f(0.0, speed * 0.12, 0.0), life, 0.0);
}

// bubbles dragged down behind entering balls
@compute @workgroup_size(32) fn emitWake(@builtin(global_invocation_id) g: vec3u) {
  let b = g.x / 32u;
  if (b >= P.balls || balls[b].color.w < 0.5) { return; }
  let entry = balls[b].misc.x;
  let sub = balls[b].omg.w;
  if (entry < 0.12 || sub < 0.3) { return; }
  let seed = g.x * 131u + P.stepIndex;
  if (rand(seed, 3u) > entry * 0.55) { return; }
  let a = rand(seed, 5u) * 6.2832;
  let h = rand(seed, 7u);
  let s = sqrt(1.0 - h * h);
  let r = balls[b].posR.w;
  let dir = vec3f(cos(a) * s, h, sin(a) * s);
  let pos = balls[b].posR.xyz + dir * (r * (1.05 + 0.5 * rand(seed, 9u)));
  if (typeAt(cellOf(pos)) != FLUID) { return; }
  spawn(pos, balls[b].velD.xyz * 0.55 + dir * 0.12, 0.5 + rand(seed, 13u), 2.0);
}

@compute @workgroup_size(128) fn updateWhite(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${MAX_WHITE}u) { return; }
  var w = white[g.x];
  if (w.life <= 0.0) { return; }
  let c = cellOf(w.pos);
  let n = countAt(c);
  let above = countAt(c + vec3i(0, 1, 0));
  let dt = P.dt;
  var fade = 1.0;
  if (n < 3u) {
    w.kind = 0.0;                       // spray
    w.vel.y -= 9.81 * dt;
    w.vel *= 1.0 - 0.6 * dt;
  } else if (above < 4u) {
    w.kind = 1.0;                       // foam rides the surface
    let u = sampleVel(w.pos);
    w.vel = mix(w.vel, u, min(1.0, dt * 25.0));
    w.vel.y = mix(w.vel.y, 0.05, min(1.0, dt * 12.0));
    fade = 0.85;
  } else {
    w.kind = 2.0;                       // bubble
    let u = sampleVel(w.pos);
    w.vel = mix(w.vel, u + vec3f(0.0, 0.3, 0.0), min(1.0, dt * 14.0));
    fade = 0.7;
  }
  w.pos += w.vel * dt;
  w.life -= dt * fade;
  let m = 0.004;
  if (w.pos.x < P.paddleX || w.pos.x > TANK.x - m) { w.pos.x = clamp(w.pos.x, P.paddleX, TANK.x - m); w.vel.x *= -0.3; }
  if (w.pos.z < m || w.pos.z > TANK.z - m) { w.pos.z = clamp(w.pos.z, m, TANK.z - m); w.vel.z *= -0.3; }
  let ground = terrain(w.pos.x, w.pos.z);
  if (w.pos.y < ground) { w.pos.y = ground; if (w.kind == 0.0) { w.life -= 0.6; } w.vel.y = 0.0; }
  if (w.pos.y > TANK.y + 0.2) { w.life = 0.0; }
  white[g.x] = w;
}
`;
