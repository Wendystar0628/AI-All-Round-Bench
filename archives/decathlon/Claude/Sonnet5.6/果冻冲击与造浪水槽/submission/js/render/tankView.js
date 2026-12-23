// Ray traced wave tank: analytic table, tank, bed, balls and wavemaker, with
// the water surface marched through the density volume (refraction, reflection,
// absorption, caustics, foam), then loose droplets and bubbles as sprites.
import { ENV_WGSL, FULLSCREEN_WGSL } from './common.js';
import { shader } from '../gpu.js';
import { H, OFFSET, REEF, ROCKS, WATER_DEPTH, WGSL_CONSTS } from '../water/params.js';
import { STRUCTS } from '../water/shaders.js';
import { TankCompute, VX, VZ, ISO } from './tankCompute.js';

export const GLASS_TOP = 0.52;
const LIGHT = (() => {
  const l = [-0.34, 0.86, 0.38];
  const n = Math.hypot(...l);
  return l.map((c) => c / n);
})();

const COMMON = /* wgsl */ `
${ENV_WGSL}
${WGSL_CONSTS}
${STRUCTS}
struct U {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  camSim: vec4f,     // camera in tank coordinates, time
  camWorld: vec4f,
  light: vec4f,      // towards the key light
  viewport: vec4f,
  paddle: vec4f,     // plate position, crank angle, crank radius, ball count
}
@group(0) @binding(0) var<uniform> u: U;
const OFF = vec3f(${OFFSET[0]}, ${OFFSET[1]}, ${OFFSET[2]});
`;

const TRACE = /* wgsl */ `
${COMMON}
${FULLSCREEN_WGSL}
@group(0) @binding(1) var<storage, read> balls: array<Ball>;
@group(0) @binding(2) var<storage, read> heights: array<f32>;
@group(0) @binding(3) var volume: texture_3d<f32>;
@group(0) @binding(4) var causticTex: texture_2d<f32>;
@group(0) @binding(5) var samp: sampler;

const VX: i32 = ${VX};
const VZ: i32 = ${VZ};
const DX: f32 = ${H / 2};
const ISO: f32 = ${ISO};
const GLASS_TOP: f32 = ${GLASS_TOP};
const ABSORB = vec3f(1.55, 0.40, 0.26);
const SCATTER = vec3f(0.011, 0.088, 0.115);
const FOAM = vec3f(0.82, 0.87, 0.9);

struct Hit { t: f32, n: vec3f, mat: i32, id: i32 }

const M_STONE = 0;
const M_BRASS = 1;
const M_FLOOR = 2;
const M_REEF = 3;
const M_ROCK = 4;
const M_BALL = 5;
const M_PADDLE = 6;
const M_FRAME = 7;
const M_MOTOR = 8;
const M_STEEL = 9;
const M_BOARD = 10;
const M_NONE = -1;

fn safeDir(d: vec3f) -> vec3f { return select(d, vec3f(1e-5), abs(d) < vec3f(1e-5)); }

fn testBox(ro: vec3f, inv: vec3f, bmin: vec3f, bmax: vec3f, mat: i32, hit: ptr<function, Hit>) {
  let t0 = (bmin - ro) * inv;
  let t1 = (bmax - ro) * inv;
  let lo = min(t0, t1);
  let hi = max(t0, t1);
  let tn = max(lo.x, max(lo.y, lo.z));
  let tf = min(hi.x, min(hi.y, hi.z));
  if (tn > tf || tn < 0.0 || tn >= (*hit).t) { return; }
  var n = vec3f(0.0);
  if (tn == lo.x) { n.x = -sign(inv.x); } else if (tn == lo.y) { n.y = -sign(inv.y); } else { n.z = -sign(inv.z); }
  (*hit) = Hit(tn, n, mat, -1);
}

fn testSphere(ro: vec3f, rd: vec3f, c: vec3f, r: f32, mat: i32, id: i32, hit: ptr<function, Hit>) {
  let oc = ro - c;
  let b = dot(oc, rd);
  let h = b * b - dot(oc, oc) + r * r;
  if (h < 0.0) { return; }
  let t = -b - sqrt(h);
  if (t < 0.0 || t >= (*hit).t) { return; }
  (*hit) = Hit(t, (oc + rd * t) / r, mat, id);
}

// sloping reef: intersection of half spaces
fn testReef(ro: vec3f, rd: vec3f, hit: ptr<function, Hit>) {
  let k = ${(REEF.height / (REEF.x1 - REEF.x0)).toFixed(6)};
  let slopeN = vec3f(-k, 1.0, 0.0) / sqrt(1.0 + k * k);
  var planes = array<vec4f, 7>(
    vec4f(1.0, 0.0, 0.0, TANK.x), vec4f(0.0, -1.0, 0.0, 0.0), vec4f(0.0, 0.0, -1.0, 0.0),
    vec4f(0.0, 0.0, 1.0, TANK.z), vec4f(0.0, 1.0, 0.0, ${REEF.height}),
    vec4f(slopeN, dot(slopeN, vec3f(${REEF.x0}, 0.0, 0.0))), vec4f(-1.0, 0.0, 0.0, ${-REEF.x0}));
  var tn = -1e9;
  var tf = 1e9;
  var n = vec3f(0.0);
  for (var i = 0; i < 7; i++) {
    let pl = planes[i];
    let den = dot(pl.xyz, rd);
    let dist = pl.w - dot(pl.xyz, ro);
    if (abs(den) < 1e-6) { if (dist < 0.0) { return; } continue; }
    let t = dist / den;
    if (den < 0.0) { if (t > tn) { tn = t; n = pl.xyz; } }
    else { tf = min(tf, t); }
  }
  if (tn > tf || tn < 0.0 || tn >= (*hit).t) { return; }
  (*hit) = Hit(tn, n, M_REEF, -1);
}

fn testRock(ro: vec3f, rd: vec3f, c: vec3f, radii: vec3f, hit: ptr<function, Hit>) {
  let o = (ro - c) / radii;
  let d = rd / radii;
  let a = dot(d, d);
  let b = dot(o, d);
  let h = b * b - a * (dot(o, o) - 1.0);
  if (h < 0.0) { return; }
  let t = (-b - sqrt(h)) / a;
  if (t < 0.0 || t >= (*hit).t || ro.y + rd.y * t < 0.0) { return; }
  (*hit) = Hit(t, normalize((o + d * t) / radii), M_ROCK, -1);
}

// disc with its axis along z
fn testDisc(ro: vec3f, rd: vec3f, c: vec3f, r: f32, hz: f32, mat: i32, hit: ptr<function, Hit>) {
  let o = ro - c;
  let a = dot(rd.xy, rd.xy);
  let b = dot(o.xy, rd.xy);
  let h = b * b - a * (dot(o.xy, o.xy) - r * r);
  if (h < 0.0 || a < 1e-8) { return; }
  var t0 = (-b - sqrt(h)) / a;
  var t1 = (-b + sqrt(h)) / a;
  let z0 = (-hz - o.z) / rd.z;
  let z1 = (hz - o.z) / rd.z;
  let tn = max(t0, min(z0, z1));
  let tf = min(t1, max(z0, z1));
  if (tn > tf || tn < 0.0 || tn >= (*hit).t) { return; }
  var n = vec3f(0.0, 0.0, -sign(rd.z));
  if (tn == t0) { n = vec3f((o.xy + rd.xy * tn) / r, 0.0); }
  (*hit) = Hit(tn, n, mat, -1);
}

fn testCapsule(ro: vec3f, rd: vec3f, pa: vec3f, pb: vec3f, r: f32, mat: i32, hit: ptr<function, Hit>) {
  let ba = pb - pa;
  let oa = ro - pa;
  let baba = dot(ba, ba);
  let bard = dot(ba, rd);
  let baoa = dot(ba, oa);
  let rdoa = dot(rd, oa);
  let oaoa = dot(oa, oa);
  let a = baba - bard * bard;
  var b = baba * rdoa - baoa * bard;
  var c = baba * oaoa - baoa * baoa - r * r * baba;
  var h = b * b - a * c;
  if (h < 0.0 || a < 1e-9) { return; }
  let t = (-b - sqrt(h)) / a;
  let y = baoa + t * bard;
  if (y > 0.0 && y < baba) {
    if (t > 0.0 && t < (*hit).t) { (*hit) = Hit(t, normalize(oa + rd * t - ba * (y / baba)), mat, -1); }
    return;
  }
}

fn crankPin() -> vec3f {
  return vec3f(-0.028 + u.paddle.z * sin(u.paddle.y), 0.6 + u.paddle.z * cos(u.paddle.y), TANK.z * 0.5 + 0.012);
}

fn traceScene(ro: vec3f, dir: vec3f, tmax: f32) -> Hit {
  let rd = safeDir(dir);
  let inv = 1.0 / rd;
  var hit = Hit(tmax, vec3f(0.0), M_NONE, -1);
  let L = TANK.x;
  let W = TANK.z;

  // balls
  for (var i = 0u; i < u32(u.paddle.w); i++) {
    if (balls[i].color.w < 0.5) { continue; }
    testSphere(ro, rd, balls[i].posR.xyz, balls[i].posR.w, M_BALL, i32(i), &hit);
  }
  // bed
  testBox(ro, inv, vec3f(-0.012, -0.036, -0.012), vec3f(L + 0.012, 0.0, W + 0.012), M_FLOOR, &hit);
  testReef(ro, rd, &hit);
${ROCKS.map((r) => `  testRock(ro, rd, vec3f(${r.x}, 0.0, ${r.z}), vec3f(${r.rx}, ${r.h}, ${r.rz}), &hit);`).join('\n')}

  // piston plate and its hanger
  let px = u.paddle.x;
  testBox(ro, inv, vec3f(px - 0.012, 0.004, 0.005), vec3f(px, 0.46, W - 0.005), M_PADDLE, &hit);
  testBox(ro, inv, vec3f(px - 0.022, 0.43, W * 0.5 - 0.03), vec3f(px - 0.002, 0.505, W * 0.5 + 0.03), M_STEEL, &hit);

  // frame: base rails, corner posts and top rim
  testBox(ro, inv, vec3f(-0.024, -0.036, -0.024), vec3f(L + 0.024, 0.008, -0.012), M_FRAME, &hit);
  testBox(ro, inv, vec3f(-0.024, -0.036, W + 0.012), vec3f(L + 0.024, 0.008, W + 0.024), M_FRAME, &hit);
  testBox(ro, inv, vec3f(-0.024, -0.036, -0.012), vec3f(-0.012, 0.008, W + 0.012), M_FRAME, &hit);
  testBox(ro, inv, vec3f(L + 0.012, -0.036, -0.012), vec3f(L + 0.024, 0.008, W + 0.012), M_FRAME, &hit);
  for (var i = 0; i < 4; i++) {
    let x = select(-0.011, L + 0.002, (i & 1) == 1);
    let z = select(-0.011, W + 0.002, (i & 2) == 2);
    testBox(ro, inv, vec3f(x, 0.0, z), vec3f(x + 0.009, GLASS_TOP, z + 0.009), M_FRAME, &hit);
  }
  testBox(ro, inv, vec3f(-0.012, GLASS_TOP - 0.008, -0.012), vec3f(L + 0.012, GLASS_TOP, -0.003), M_FRAME, &hit);
  testBox(ro, inv, vec3f(-0.012, GLASS_TOP - 0.008, W + 0.003), vec3f(L + 0.012, GLASS_TOP, W + 0.012), M_FRAME, &hit);
  testBox(ro, inv, vec3f(L + 0.003, GLASS_TOP - 0.008, -0.003), vec3f(L + 0.012, GLASS_TOP, W + 0.003), M_FRAME, &hit);

  // wavemaker drive: gantry, gear motor, crank disc and connecting rod
  testBox(ro, inv, vec3f(-0.085, -0.036, -0.062), vec3f(-0.062, 0.68, -0.04), M_FRAME, &hit);
  testBox(ro, inv, vec3f(-0.085, -0.036, W + 0.04), vec3f(-0.062, 0.68, W + 0.062), M_FRAME, &hit);
  testBox(ro, inv, vec3f(-0.09, 0.655, -0.062), vec3f(-0.056, 0.682, W + 0.062), M_FRAME, &hit);
  testBox(ro, inv, vec3f(-0.125, 0.56, W * 0.5 - 0.115), vec3f(-0.035, 0.652, W * 0.5 - 0.02), M_MOTOR, &hit);
  testDisc(ro, rd, vec3f(-0.028, 0.6, W * 0.5 - 0.004), 0.05, 0.008, M_BRASS, &hit);
  let pin = crankPin();
  testSphere(ro, rd, pin, 0.012, M_STEEL, -1, &hit);
  testCapsule(ro, rd, pin, vec3f(px - 0.012, 0.495, W * 0.5 + 0.012), 0.007, M_STEEL, &hit);

  // the work table
  testBox(ro, inv, vec3f(L * 0.5 - 1.46, -0.1, W * 0.5 - 0.56), vec3f(L * 0.5 + 1.46, -0.036, W * 0.5 + 0.56), M_STONE, &hit);
  // dim light board standing behind the tank (only seen from the front)
  if (rd.z < 0.0) {
    testBox(ro, inv, vec3f(-0.16, -0.036, -0.27), vec3f(L + 0.16, 0.6, -0.255), M_BOARD, &hit);
  }
  return hit;
}

fn heightAt(x: f32, z: f32) -> f32 {
  let q = vec2f(x, z) / DX - 0.5;
  let c = clamp(vec2i(floor(q)), vec2i(0), vec2i(VX - 2, VZ - 2));
  let f = clamp(q - vec2f(c), vec2f(0.0), vec2f(1.0));
  let i = c.x + VX * c.y;
  return mix(mix(heights[i], heights[i + 1], f.x), mix(heights[i + VX], heights[i + VX + 1], f.x), f.y);
}

fn inTankPlan(p: vec3f) -> bool {
  return p.x > u.paddle.x - 0.002 && p.x < TANK.x + 0.002 && p.z > -0.002 && p.z < TANK.z + 0.002;
}

fn waterDepthAbove(p: vec3f) -> f32 {
  if (!inTankPlan(p)) { return 0.0; }
  return max(heightAt(p.x, p.z) - p.y, 0.0);
}

fn sphShadow(ro: vec3f, rd: vec3f, c: vec3f, r: f32) -> f32 {
  let oc = ro - c;
  let b = dot(oc, rd);
  let h = b * b - dot(oc, oc) + r * r;
  let d = sqrt(max(0.0, r * r - h)) - r;
  let t = -b - sqrt(max(h, 0.0));
  if (t < 0.0) { return 1.0; }
  return smoothstep(0.0, 1.0, 9.0 * d / t + 0.25);
}

fn blocked(p: vec3f, l: vec3f) -> f32 {
  var h = Hit(3.0, vec3f(0.0), M_NONE, -1);
  let rd = safeDir(l);
  let inv = 1.0 / rd;
  let px = u.paddle.x;
  testReef(p, rd, &h);
${ROCKS.map((r) => `  testRock(p, rd, vec3f(${r.x}, 0.0, ${r.z}), vec3f(${r.rx}, ${r.h}, ${r.rz}), &h);`).join('\n')}
  testBox(p, inv, vec3f(px - 0.012, 0.004, 0.005), vec3f(px, 0.46, TANK.z - 0.005), M_PADDLE, &h);
  testBox(p, inv, vec3f(-0.09, 0.655, -0.062), vec3f(-0.056, 0.682, TANK.z + 0.062), M_FRAME, &h);
  testBox(p, inv, vec3f(-0.125, 0.56, TANK.z * 0.5 - 0.115), vec3f(-0.035, 0.652, TANK.z * 0.5 - 0.02), M_MOTOR, &h);
  testBox(p, inv, vec3f(-0.012, GLASS_TOP - 0.008, -0.012), vec3f(TANK.x + 0.012, GLASS_TOP, -0.003), M_FRAME, &h);
  testBox(p, inv, vec3f(-0.012, GLASS_TOP - 0.008, TANK.z + 0.003), vec3f(TANK.x + 0.012, GLASS_TOP, TANK.z + 0.012), M_FRAME, &h);
  return select(1.0, 0.0, h.mat != M_NONE);
}

fn keyVisibility(p: vec3f, l: vec3f, skip: i32) -> f32 {
  var s = blocked(p, l);
  for (var i = 0u; i < u32(u.paddle.w); i++) {
    if (i32(i) == skip || balls[i].color.w < 0.5) { continue; }
    s *= sphShadow(p, l, balls[i].posR.xyz, balls[i].posR.w);
  }
  return s;
}

fn ballOcclusion(p: vec3f, n: vec3f, skip: i32) -> f32 {
  var ao = 1.0;
  for (var i = 0u; i < u32(u.paddle.w); i++) {
    if (i32(i) == skip || balls[i].color.w < 0.5) { continue; }
    let d = balls[i].posR.xyz - p;
    let l2 = dot(d, d);
    let r = balls[i].posR.w;
    if (l2 > 0.04) { continue; }
    let k = max(dot(n, d / sqrt(l2)), 0.0) * r * r / max(l2, r * r);
    ao *= 1.0 - 0.9 * k;
  }
  return ao;
}

// sunlight focused and defocused by the surface above a submerged point
fn causticLight(p: vec3f, lw: vec3f, depth: f32, facing: f32) -> vec3f {
  let ground = terrain(p.x, p.z);
  let q = p - lw * ((p.y - ground) / max(lw.y, 0.2));
  let c = textureSampleLevel(causticTex, samp, q.xz / TANK.xz, 0.0).r;
  let gain = mix(1.0, clamp(c, 0.0, 3.2), 0.92 * smoothstep(0.0, 0.05, depth) * clamp(facing, 0.12, 1.0));
  return exp(-ABSORB * (depth / max(lw.y, 0.3))) * gain;
}

fn studioFloor(ro: vec3f, d: vec3f) -> vec3f {
  var col = backdrop(d);
  if (d.y < -0.02) {
    let w = ro + OFF;
    let t = (-0.8 - w.y) / d.y;
    let p = w + d * t;
    let shade = smoothstep(0.9, 2.2, length(p.xz / vec2f(1.9, 0.9)));
    let floorCol = vec3f(0.020, 0.021, 0.025) * (0.3 + 0.7 * shade) * (0.85 + 0.3 * fbm(p * 5.0));
    col = mix(floorCol, col, smoothstep(2.5, 6.0, t));
  }
  return col;
}

fn qrotInv(q: vec4f, v: vec3f) -> vec3f {
  let c = -q.xyz;
  return v + 2.0 * cross(c, cross(c, v) + q.w * v);
}

fn shade(hit: Hit, ro: vec3f, rd: vec3f) -> vec3f {
  if (hit.mat == M_NONE) { return studioFloor(ro, rd); }
  let p = ro + rd * hit.t;
  if (hit.mat == M_BOARD) {
    // graduated light panel with a 10 cm measuring grid
    var c = mix(vec3f(0.135, 0.17, 0.2), vec3f(0.028, 0.033, 0.046), smoothstep(0.0, 0.6, p.y));
    c *= 0.78 + 0.34 * exp(-pow((p.x - TANK.x * 0.45) / 1.1, 2.0));
    let g = abs(fract(p.xy * 10.0 + 0.5) - 0.5) / 10.0;
    let thin = 1.0 - smoothstep(0.0006, 0.0018, min(g.x, g.y));
    c *= 1.0 - 0.3 * thin;
    let level = 1.0 - smoothstep(0.0012, 0.003, abs(p.y - ${WATER_DEPTH}));
    c += vec3f(0.02, 0.09, 0.1) * level * step(fract(p.x * 25.0), 0.6);
    let rim = min(min(p.x + 0.16, TANK.x + 0.16 - p.x), 0.6 - p.y);
    if (rim < 0.008) { c = vec3f(0.012, 0.013, 0.015); }
    return c;
  }
  var n = hit.n;
  let v = -rd;
  var albedo = vec3f(0.1);
  var f0 = vec3f(0.04);
  var rough = 0.45;
  var metal = 0.0;
  let w = p + OFF;
  switch hit.mat {
    case 0: {                                   // table top with brass edge
      let e = min(min(p.x - (TANK.x * 0.5 - 1.46), TANK.x * 0.5 + 1.46 - p.x), min(p.z - (TANK.z * 0.5 - 0.56), TANK.z * 0.5 + 0.56 - p.z));
      if ((n.y > 0.5 && e < 0.014) || (n.y < 0.5 && p.y > -0.05)) {
        metal = 1.0; f0 = vec3f(0.80, 0.60, 0.30); rough = 0.34;
      } else {
        albedo = stoneAlbedo(w);
        rough = 0.34 + 0.14 * fbm(w * 23.0);
      }
    }
    case 1: { metal = 1.0; f0 = vec3f(0.86, 0.64, 0.32); rough = 0.24 + 0.1 * vnoise(p * 300.0); }
    case 2: {                                   // pale ceramic bed with a 10 cm grid
      let g = abs(fract(p.xz * 10.0 + 0.5) - 0.5) / 10.0;
      let grout = 1.0 - smoothstep(0.0012, 0.0026, min(g.x, g.y));
      let cell = floor(p.xz * 10.0 + 0.5);
      let tone = 0.9 + 0.2 * hash13(vec3f(cell, 1.0));
      albedo = mix(vec3f(0.40, 0.45, 0.47) * tone * (0.92 + 0.16 * fbm(p * 40.0)), vec3f(0.13, 0.16, 0.18), grout);
      rough = 0.4;
    }
    case 3: {                                   // cast stone reef
      let grain = vnoise(p * 260.0);
      albedo = vec3f(0.46, 0.34, 0.20) * (0.75 + 0.5 * fbm(p * 19.0)) * (0.85 + 0.3 * grain);
      let g = abs(fract(p.x * 10.0 + 0.5) - 0.5) / 10.0;
      albedo *= 1.0 - 0.3 * (1.0 - smoothstep(0.001, 0.003, g));
      rough = 0.72;
    }
    case 4: {
      let a = vnoise(p * 60.0);
      albedo = mix(vec3f(0.10, 0.095, 0.09), vec3f(0.27, 0.23, 0.2), smoothstep(0.45, 0.75, fbm(p * 26.0)));
      albedo = mix(albedo, vec3f(0.45, 0.42, 0.38), step(0.82, a) * 0.6);
      n = normalize(n + 0.55 * (vec3f(vnoise(p * 70.0), vnoise(p * 70.0 + 9.0), vnoise(p * 70.0 + 3.0)) - 0.5));
      rough = 0.55;
    }
    case 5: {
      let b = balls[hit.id];
      let o = qrotInv(b.quat, hit.n);
      let band = 1.0 - smoothstep(0.13, 0.17, abs(o.y));
      let dots = smoothstep(0.935, 0.95, abs(o.y));
      let mark = max(band, dots);
      if (b.misc.w > 2.5) {                     // heavy group: polished steel
        metal = 1.0; f0 = mix(vec3f(0.60, 0.62, 0.66), vec3f(0.10, 0.11, 0.13), mark); rough = 0.14;
      } else {
        albedo = mix(b.color.rgb, vec3f(0.86, 0.87, 0.86), mark);
        rough = 0.16;
      }
    }
    case 6: {                                   // anodised piston plate
      metal = 1.0;
      f0 = vec3f(0.30, 0.42, 0.55);
      rough = 0.32 + 0.12 * vnoise(vec3f(p.x * 80.0, p.y * 900.0, p.z * 20.0));
      if (p.y > 0.375 && p.y < 0.405) { f0 = vec3f(0.95, 0.38, 0.06); }
    }
    case 7: { metal = 1.0; f0 = vec3f(0.14, 0.145, 0.155); rough = 0.36; }
    case 8: { albedo = vec3f(0.035, 0.12, 0.16); rough = 0.3; if (abs(p.x + 0.08) < 0.006) { albedo = vec3f(0.55, 0.3, 0.04); } }
    default: { metal = 1.0; f0 = vec3f(0.62, 0.64, 0.66); rough = 0.22; }
  }

  let depth = waterDepthAbove(p + n * 0.004);
  let wet = depth > 0.004;
  var l = u.light.xyz;
  if (wet) { l = -refract(-l, vec3f(0.0, 1.0, 0.0), 0.75); }
  let vis = keyVisibility(p + n * 0.0025, l, hit.id);
  var light = KEY_COLOR * vis;
  var amb = mix(vec3f(0.05, 0.047, 0.045), vec3f(0.19, 0.205, 0.235), n.y * 0.5 + 0.5);
  if (wet) {
    light *= causticLight(p, l, depth, n.y);
    amb *= exp(-ABSORB * depth) * vec3f(0.85, 1.05, 1.1);
    amb += vec3f(0.004, 0.02, 0.028);
  }
  var ao = ballOcclusion(p, n, hit.id);
  if (hit.mat == M_FLOOR || hit.mat == M_REEF) {
    let edge = min(p.z, TANK.z - p.z);
    ao *= 0.65 + 0.35 * smoothstep(0.0, 0.05, edge);
  }
  let nl = max(dot(n, l), 0.0);
  let r = reflect(-v, n);
  var col = vec3f(0.0);
  if (metal > 0.5) {
    let fr = fresnel(max(dot(n, v), 0.0), f0);
    var env = envRefl(r, rough);
    env = mix(env, vec3f(0.035, 0.04, 0.045), smoothstep(0.02, -0.3, r.y));
    if (wet) {
      // under water a mirror sees the bright tiles of the bed below it
      env = mix(env, vec3f(0.30, 0.36, 0.38), smoothstep(0.05, -0.35, r.y));
      env = env * exp(-ABSORB * depth * 0.7) * 0.85 + SCATTER * 0.6;
    }
    col = fr * env * mix(1.0, ao, 0.7) + ggx(n, v, l, rough, f0) * light;
  } else {
    col = albedo * (amb * ao + light * nl / PI * (0.55 + 0.45 * ao));
    col += ggx(n, v, l, rough, f0) * light;
    if (!wet) {
      let fr = fresnel(max(dot(n, v), 0.0), f0);
      col += fr * envRefl(r, rough) * (1.0 - rough) * ao * 0.7;
    }
    // coloured balls stay readable in deep water
    if (hit.mat == M_BALL) { col += albedo * 0.035; }
  }
  return col;
}

fn density(p: vec3f) -> vec2f { return textureSampleLevel(volume, samp, p / TANK, 0.0).rg; }

fn waterNormal(p: vec3f) -> vec3f {
  let e = 2.0 * DX;
  let g = vec3f(
    density(p + vec3f(e, 0.0, 0.0)).x - density(p - vec3f(e, 0.0, 0.0)).x,
    density(p + vec3f(0.0, e, 0.0)).x - density(p - vec3f(0.0, e, 0.0)).x,
    density(p + vec3f(0.0, 0.0, e)).x - density(p - vec3f(0.0, 0.0, e)).x);
  return -normalize(g + vec3f(0.0, -1e-5, 0.0));
}

// entry and exit of the region the water can occupy; n = normal of the entry face
struct Span { t0: f32, t1: f32, n: vec3f }
fn waterSpan(ro: vec3f, dir: vec3f) -> Span {
  let rd = safeDir(dir);
  let inv = 1.0 / rd;
  let a = (vec3f(u.paddle.x, 0.0, 0.0) - ro) * inv;
  let b = (vec3f(TANK.x, GLASS_TOP, TANK.z) - ro) * inv;
  let lo = min(a, b);
  let hi = max(a, b);
  let tn = max(lo.x, max(lo.y, lo.z));
  let tf = min(hi.x, min(hi.y, hi.z));
  var n = vec3f(0.0);
  if (tn == lo.x) { n.x = -sign(rd.x); } else if (tn == lo.y) { n.y = -sign(rd.y); } else { n.z = -sign(rd.z); }
  return Span(tn, tf, n);
}

fn exitNormal(p: vec3f) -> vec3f {
  var best = abs(p.x - TANK.x); var n = vec3f(1.0, 0.0, 0.0);
  if (abs(p.x - u.paddle.x) < best) { best = abs(p.x - u.paddle.x); n = vec3f(-1.0, 0.0, 0.0); }
  if (abs(p.z) < best) { best = abs(p.z); n = vec3f(0.0, 0.0, -1.0); }
  if (abs(p.z - TANK.z) < best) { best = abs(p.z - TANK.z); n = vec3f(0.0, 0.0, 1.0); }
  if (abs(p.y - GLASS_TOP) < best) { n = vec3f(0.0, 1.0, 0.0); }
  return n;
}

// polished edges of the glass panes
fn glassEdge(p: vec3f, n: vec3f) -> f32 {
  var e = 1.0;
  if (abs(n.x) > 0.5) { e = min(min(p.z, TANK.z - p.z), GLASS_TOP - p.y); }
  else if (abs(n.z) > 0.5) { e = min(min(p.x - 0.002, TANK.x - p.x), GLASS_TOP - p.y); }
  return 1.0 - smoothstep(0.0015, 0.0055, e);
}

fn reflection(p: vec3f, r: vec3f) -> vec3f {
  let h = traceScene(p, r, 2.5);
  if (h.mat != M_NONE) { return shade(h, p, r); }
  return envRefl(r, 0.015);
}

struct Out { @location(0) color: vec4f, @location(1) dist: vec4f }

@fragment fn fsTrace(in: FsOut) -> Out {
  let ndc = vec4f(in.uv.x * 2.0 - 1.0, 1.0 - in.uv.y * 2.0, 0.5, 1.0);
  let q = u.invViewProj * ndc;
  let rd = normalize(q.xyz / q.w - u.camWorld.xyz);
  let ro = u.camSim.xyz;
  let noise = fract(52.9829189 * fract(dot(in.pos.xy, vec2f(0.06711056, 0.00583715))));

  var first = traceScene(ro, rd, 100.0);
  var out: Out;
  var color = vec3f(0.0);
  var thr = vec3f(1.0);
  var surfaceDist = 1000.0;
  let span = waterSpan(ro, rd);
  if (span.t1 <= max(span.t0, 0.0) || first.t <= span.t0) {
    out.color = vec4f(shade(first, ro, rd), 1.0);
    out.dist = vec4f(surfaceDist, first.t, 0.0, 0.0);
    return out;
  }

  let t0 = max(span.t0, 0.0);
  var p = ro + rd * t0;
  var d = rd;
  let sideGlass = span.t0 > 0.0 && span.n.y < 0.5 && p.y < GLASS_TOP;
  if (sideGlass) {
    let c = clamp(dot(-rd, span.n), 0.0, 1.0);
    let f = 0.04 + 0.96 * pow(1.0 - c, 5.0);
    color += f * envRefl(reflect(rd, span.n), 0.03) * 0.55;
    color += glassEdge(p, span.n) * vec3f(0.10, 0.2, 0.19);
    thr *= 1.0 - f * 0.7;
  }
  var inside = density(p + d * 0.006).x > ISO;
  if (inside && sideGlass) {
    d = refract(rd, span.n, 0.75);
    surfaceDist = t0;
  }

  var travelled = t0;
  var hit = first;
  var hitOrigin = ro;
  var crossings = 0;
  var closed = false;
  var steps = 0;
  loop {
    let sp = waterSpan(p, d);
    let exit = max(sp.t1, 0.0);
    hit = traceScene(p, d, exit + 0.002);
    hitOrigin = p;
    let end = min(exit, hit.t);
    var t = 0.0;
    var prevT = 0.0;
    var crossed = false;
    var stride = 0.0095;
    var next = stride * (0.3 + 0.7 * noise);
    loop {
      if (t >= end || steps > 520) { break; }
      prevT = t;
      t = min(next, end);
      next = t + stride;
      steps++;
      let pos = p + d * t;
      let s = density(pos);
      let ds = t - prevT;
      if (inside) {
        let below = max(heights[clamp(i32(pos.x / DX), 0, VX - 1) + VX * clamp(i32(pos.z / DX), 0, VZ - 1)] - pos.y, 0.0);
        let glow = exp(-ABSORB * below * 1.6);
        color += thr * (1.0 - exp(-2.1 * ds)) * SCATTER * (0.45 + 1.1 * glow);
        thr *= exp(-ABSORB * ds);
      }
      if (s.y > 0.05) {
        let a = 1.0 - exp(-(s.y - 0.05) * ds * select(14.0, 48.0, inside));
        color += thr * a * FOAM * select(0.66, 0.5, inside);
        thr *= 1.0 - a;
      }
      if (crossings < 4 && (s.x > ISO) != inside && t < end - 0.001) {
        crossed = true;
        break;
      }
    }
    if (!crossed) { break; }

    var a = prevT;
    var b = t;
    for (var k = 0; k < 5; k++) {
      let m = 0.5 * (a + b);
      if ((density(p + d * m).x > ISO) != inside) { b = m; } else { a = m; }
    }
    let ps = p + d * b;
    crossings++;
    travelled += b;
    surfaceDist = min(surfaceDist, travelled);
    var n = waterNormal(ps);
    if (inside) { n = -n; }
    if (dot(n, d) > 0.0) { n = normalize(n - 2.0 * dot(n, d) * d); }
    let cosi = clamp(dot(-d, n), 0.0, 1.0);
    // whitewater lying on the surface
    let foam = clamp((density(ps).y - 0.04) * 0.8, 0.0, 0.92);
    if (foam > 0.01) {
      let lit = FOAM * (vec3f(0.2, 0.23, 0.26) + KEY_COLOR * 0.17 * max(dot(n, u.light.xyz), 0.2));
      color += thr * foam * lit;
      thr *= 1.0 - foam;
    }
    if (!inside) {
      let f = 0.022 + 0.978 * pow(1.0 - cosi, 5.0);
      let r = reflect(d, n);
      var mirror = vec3f(0.0);
      if (crossings == 1) { mirror = reflection(ps + n * 0.006, r); }
      else { mirror = envRefl(r, 0.05); }
      color += thr * f * mirror;
      color += thr * KEY_COLOR * pow(max(dot(r, u.light.xyz), 0.0), 600.0) * 2.0;
      thr *= 1.0 - f;
      d = refract(d, n, 0.75);
      inside = true;
    } else {
      let out_ = refract(d, n, 1.333);
      if (dot(out_, out_) < 0.5) {
        d = reflect(d, n);
      } else {
        let cost = clamp(dot(-n, out_), 0.0, 1.0);
        let f = 0.022 + 0.978 * pow(1.0 - cost, 5.0);
        color += thr * f * SCATTER * 1.6;
        thr *= 1.0 - f;
        d = out_;
        inside = false;
      }
    }
    p = ps + d * 0.007;
    travelled += 0.007;
    if (dot(thr, vec3f(1.0)) < 0.05) { closed = true; break; }
  }

  if (!closed) {
    let sp = waterSpan(p, d);
    if (hit.t <= max(sp.t1, 0.0) + 0.0015) {
      color += thr * shade(hit, hitOrigin, d);
    } else {
      let pe = p + d * max(sp.t1, 0.0);
      let n = exitNormal(pe);
      var od = d;
      if (inside && n.y < 0.5) {
        od = refract(d, -n, 1.333);
        if (dot(od, od) < 0.5) { od = reflect(d, -n); }
      }
      color += thr * shade(traceScene(pe + od * 0.001, od, 100.0), pe + od * 0.001, od);
      color += glassEdge(pe, n) * vec3f(0.035, 0.075, 0.07);
    }
  }
  out.color = vec4f(color, 1.0);
  out.dist = vec4f(surfaceDist, first.t, 0.0, 0.0);
  return out;
}
`;

const SPRITES = /* wgsl */ `
${COMMON}
struct Drop { p: vec4f, v: vec4f }
struct Drops { vertices: u32, instances: u32, firstVertex: u32, firstInstance: u32, list: array<Drop> }
@group(0) @binding(1) var<storage, read> drops: Drops;
@group(0) @binding(2) var distTex: texture_2d<f32>;
struct VOut { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) world: vec3f, @location(2) @interpolate(flat) kind: f32, @location(3) @interpolate(flat) size: f32 }

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var corners = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let d = drops.list[ii];
  let c = d.p.xyz + OFF;
  let view = normalize(u.camWorld.xyz - c);
  let vel = d.v.xyz - view * dot(d.v.xyz, view);
  let speed = length(vel);
  var axis = normalize(cross(vec3f(0.0, 1.0, 0.0), view));
  if (speed > 0.05 && d.v.w < 1.5) { axis = vel / speed; }
  let side = cross(view, axis);
  // keep sub-pixel droplets from flickering away
  let px = distance(u.camWorld.xyz, c) * u.viewport.z * 1.2;
  let size = max(d.p.w, px * 0.6);
  var long_ = size;
  if (d.v.w < 1.5) { long_ = size + min(speed * 0.0045, 0.012); }
  let q = corners[vi];
  let w = c + axis * q.x * long_ + side * q.y * size;
  var o: VOut;
  o.pos = u.viewProj * vec4f(w, 1.0);
  o.q = q; o.world = w; o.kind = d.v.w; o.size = d.p.w / size;
  return o;
}

@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let r2 = dot(in.q, in.q);
  if (r2 > 1.0) { discard; }
  let dist = distance(u.camWorld.xyz, in.world);
  let sd = textureLoad(distTex, vec2i(in.pos.xy), 0).xy;
  if (dist > sd.y + 0.006) { discard; }
  var col: vec3f;
  var alpha: f32;
  if (in.kind > 1.5) {                       // bubble: bright rim
    alpha = (0.12 + 0.75 * smoothstep(0.45, 0.95, r2)) * 0.8;
    col = vec3f(0.55, 0.75, 0.82);
    if (dot(in.q - vec2f(-0.3, -0.35), in.q - vec2f(-0.3, -0.35)) < 0.07) { col = vec3f(1.5); alpha = 0.9; }
  } else {
    let z = sqrt(1.0 - r2);
    alpha = (0.30 + 0.5 * z) * select(0.85, 0.75, in.kind > 0.5);
    let glint = pow(max(z * 0.6 - in.q.x * 0.4 - in.q.y * 0.55, 0.0), 8.0);
    col = select(vec3f(0.36, 0.52, 0.62), vec3f(0.66, 0.72, 0.76), in.kind > 0.5) + vec3f(1.3) * glint;
  }
  alpha *= in.size;
  if (dist > sd.x + 0.012) { alpha *= 0.5; col *= vec3f(0.6, 0.9, 1.0); }
  return vec4f(col * alpha, alpha);
}
`;

export class TankView {
  constructor(device, sim) {
    this.device = device;
    this.sim = sim;
    this.compute = new TankCompute(device, sim);
    this.uniform = device.createBuffer({ size: 224, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.data = new Float32Array(56);
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const trace = shader(device, TRACE, 'tank-trace');
    const sprites = shader(device, SPRITES, 'tank-sprites');
    this.pTrace = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: trace, entryPoint: 'fsMain' },
      fragment: { module: trace, entryPoint: 'fsTrace', targets: [{ format: 'rgba16float' }, { format: 'rg32float' }] },
    });
    const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
    this.pSprites = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: sprites, entryPoint: 'vs' },
      fragment: { module: sprites, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend: { color: blend, alpha: blend } }] },
    });
    this.traceBind = device.createBindGroup({
      layout: this.pTrace.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: { buffer: sim.buffers.balls } },
        { binding: 2, resource: { buffer: this.compute.heights } },
        { binding: 3, resource: this.compute.volume.createView() },
        { binding: 4, resource: this.compute.causticMap.createView() },
        { binding: 5, resource: this.sampler },
      ],
    });
    this.w = 0;
    this.h = 0;
  }

  resize(w, h) {
    if (this.w === w && this.h === h) return;
    this.w = w;
    this.h = h;
    this.out?.destroy();
    this.dist?.destroy();
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    this.out = this.device.createTexture({ size: [w, h], format: 'rgba16float', usage });
    this.dist = this.device.createTexture({ size: [w, h], format: 'rg32float', usage });
    this.spriteBind = this.device.createBindGroup({
      layout: this.pSprites.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: { buffer: this.compute.drops } },
        { binding: 2, resource: this.dist.createView() },
      ],
    });
  }

  get output() {
    return this.out;
  }

  render(encoder, camera, state) {
    const f = this.data;
    f.set(camera.viewProj, 0);
    f.set(camera.invViewProj, 16);
    f.set([camera.eye[0] - OFFSET[0], camera.eye[1] - OFFSET[1], camera.eye[2] - OFFSET[2], state.time], 32);
    f.set([camera.eye[0], camera.eye[1], camera.eye[2], 0], 36);
    f.set([LIGHT[0], LIGHT[1], LIGHT[2], 0], 40);
    f.set([this.w, this.h, 1 / this.w, 1 / this.h], 44);
    f.set([state.paddleX, state.crankAngle, state.crankRadius, this.sim.balls], 48);
    this.device.queue.writeBuffer(this.uniform, 0, f);

    this.compute.run(encoder, { paddleX: state.paddleX, time: state.time, light: LIGHT });

    const trace = encoder.beginRenderPass({
      colorAttachments: [
        { view: this.out.createView(), loadOp: 'clear', storeOp: 'store' },
        { view: this.dist.createView(), loadOp: 'clear', storeOp: 'store' },
      ],
    });
    trace.setPipeline(this.pTrace);
    trace.setBindGroup(0, this.traceBind);
    trace.draw(3);
    trace.end();

    const sprites = encoder.beginRenderPass({ colorAttachments: [{ view: this.out.createView(), loadOp: 'load', storeOp: 'store' }] });
    sprites.setPipeline(this.pSprites);
    sprites.setBindGroup(0, this.spriteBind);
    sprites.drawIndirect(this.compute.drops, 0);
    sprites.end();
  }
}
