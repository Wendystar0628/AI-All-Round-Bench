// Scene 2 WebGPU Renderer:
// - Unified Studio Cyclorama + Dark Anodized Plinth + Mechanical Wavemaker Actuator
// - 3D Submerged Bathymetry Terrain with Real-Time Particle-Driven Underwater Caustics
// - 35 Multi-Density Instanced Spheres (rotating meridian rings via physics quaternions!)
// - Screen-Space Fluid Rendering (SSFR) with Bilateral Depth Smoothing, Beer-Lambert Refraction,
//   Backlit Wave Crest SSS, Fresnel Softbox Reflections & Sun Glints
// - Emergent Whitewater Diffuse Pass (Spray Droplets, Drifting Lacy Foam, Hollow Micro-Bubbles)
// - Low-Iron Optical Glass Tank with Green Beveled Edges & Level Graduation Ruler

import { createBuffer, createShaderModuleChecked, createTexture2D } from '../core/gpu.js';
import { mat4LookAt, mat4Mul, mat4Ortho } from '../core/math.js';
import { TANK_GRID, TANK_TERRAIN_WGSL } from './shaders.js';
import { evalTerrainHeightCPU, SPHERE_GROUPS } from './sim.js';

const STUDIO_ENV_WGSL = /* wgsl */`
fn rectSoftbox(d: vec3<f32>, centerDir: vec3<f32>, rightDir: vec3<f32>, upDir: vec3<f32>, hw: f32, hh: f32, soft: f32) -> f32 {
  let z = dot(d, centerDir);
  if (z <= 0.05) { return 0.0; }
  let x = dot(d, rightDir) / z;
  let y = dot(d, upDir) / z;
  return (1.0 - smoothstep(hw - soft, hw + soft, abs(x))) * (1.0 - smoothstep(hh - soft, hh + soft, abs(y)));
}

fn sampleStudioEnv(dir: vec3<f32>) -> vec3<f32> {
  let d = normalize(dir);
  let y = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  // Exact unified architectural gallery backdrop matching Scene 1!
  var col = mix(vec3<f32>(0.024, 0.030, 0.042), vec3<f32>(0.088, 0.114, 0.154), smoothstep(0.0, 0.48, y));
  col = mix(col, vec3<f32>(0.038, 0.054, 0.080), smoothstep(0.55, 1.0, y));

  // Clean side-angled feathered gallery scrims (soft broad studio dome matching Scene 1!)
  let overhead = rectSoftbox(d, normalize(vec3<f32>(0.0, 0.90, -0.44)), vec3<f32>(1.0, 0.0, 0.0), normalize(vec3<f32>(0.0, 0.44, 0.90)), 1.18, 0.44, 0.54);
  col += vec3<f32>(0.62, 0.63, 0.64) * overhead;

  let kC = normalize(vec3<f32>(0.82, 0.56, 0.22));
  let kR = normalize(cross(vec3<f32>(0.0, 1.0, 0.0), kC));
  let kU = cross(kC, kR);
  col += vec3<f32>(1.76, 1.66, 1.46) * rectSoftbox(d, kC, kR, kU, 0.24, 0.46, 0.30);
  col += vec3<f32>(0.24, 0.22, 0.18) * pow(max(dot(d, kC), 0.0), 8.0);

  let rC = normalize(vec3<f32>(-0.84, 0.44, -0.26));
  let rR = normalize(cross(vec3<f32>(0.0, 1.0, 0.0), rC));
  let rU = cross(rC, rR);
  col += vec3<f32>(0.62, 0.88, 1.25) * rectSoftbox(d, rC, rR, rU, 0.30, 0.52, 0.30);

  let bounce = smoothstep(0.05, -0.45, d.y);
  col += vec3<f32>(0.045, 0.052, 0.062) * bounce;
  return col;
}

fn ggxD(ndh: f32, rough: f32) -> f32 {
  let a = rough * rough;
  let a2 = a * a;
  let d = (ndh * ndh) * (a2 - 1.0) + 1.0;
  return a2 / (3.14159265 * d * d + 1e-5);
}

fn fresnelSchlick(cosTheta: f32, f0: f32) -> f32 {
  return f0 + (1.0 - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}
`;

const TANK_UNIFORMS_WGSL = /* wgsl */`
struct RenderUniforms {
  viewProj: mat4x4<f32>,
  view: mat4x4<f32>,
  proj: mat4x4<f32>,
  invViewProj: mat4x4<f32>,
  invProj: mat4x4<f32>,
  lightVP: mat4x4<f32>,
  camPos: vec4<f32>,
  lightDir: vec4<f32>,
  screenSize: vec4<f32>, // w, h, 1/w, 1/h
  tankDims: vec4<f32>,   // LX, LY, LZ, time
  paddle: vec4<f32>,     // paddleX, paddleTilt, waveAmp, 0
};
`;

const OPAQUE_WGSL = /* wgsl */`
${TANK_UNIFORMS_WGSL}
${TANK_TERRAIN_WGSL}
${STUDIO_ENV_WGSL}

struct SphereBody {
  pos: vec4<f32>,
  vel: vec4<f32>,
  angVel: vec4<f32>,
  quat: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: RenderUniforms;
@group(0) @binding(1) var shadowTex: texture_depth_2d;
@group(0) @binding(2) var shadowSamp: sampler_comparison;
@group(0) @binding(3) var causticTex: texture_2d<f32>;
@group(0) @binding(4) var linearSamp: sampler;
@group(0) @binding(5) var<storage, read> spheres: array<SphereBody>;

struct VSIn {
  @location(0) pos: vec3<f32>,
  @location(1) norm: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) matId: f32, // 0=terrain, 1=plinth/frame, 2=stainless, 3=paddle, 4=actuator
};

struct VSOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) matId: f32,
  @location(4) color: vec3<f32>,
  @location(5) localDir: vec3<f32>,
};

fn hash21(p: vec2<f32>) -> f32 {
  var q = fract(p * vec2<f32>(127.1, 311.7));
  q += dot(q, q + 34.5);
  return fract(q.x * q.y);
}

fn valueNoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2<f32>(1.0, 0.0)), s.x),
    mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), s.x),
    s.y
  );
}

fn quatRot(q: vec4<f32>, v: vec3<f32>) -> vec3<f32> {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

fn groupColor(g: i32) -> vec3<f32> {
  if (g == 0) { return vec3<f32>(${SPHERE_GROUPS[0].color.join(',')}); }
  if (g == 1) { return vec3<f32>(${SPHERE_GROUPS[1].color.join(',')}); }
  if (g == 2) { return vec3<f32>(${SPHERE_GROUPS[2].color.join(',')}); }
  if (g == 3) { return vec3<f32>(${SPHERE_GROUPS[3].color.join(',')}); }
  return vec3<f32>(${SPHERE_GROUPS[4].color.join(',')});
}

@vertex
fn vsStatic(in: VSIn) -> VSOut {
  var out: VSOut;
  var p = in.pos;
  var n = in.norm;
  let m = i32(round(in.matId));
  // Move wavemaker paddle & linkage rod directly using live physics state!
  if (m == 3) {
    let py = clamp(p.y, 0.0, 2.2);
    let pxOff = paddlePosX(py, u.paddle.x, u.paddle.y);
    p.x = pxOff + (in.pos.x - 0.0); // in.pos.x encodes plate thickness offset [-0.045, 0]
    let slope = u.paddle.y;
    n = normalize(vec3<f32>(n.x - n.y * slope, n.y + n.x * slope, n.z));
  } else if (m == 5) {
    // Sliding push-rod connecting paddle back to actuator housing
    let midX = paddlePosX(0.95, u.paddle.x, u.paddle.y) - 0.045;
    if (in.pos.x > -0.1) { p.x = midX; }
  }
  out.clipPos = u.viewProj * vec4<f32>(p, 1.0);
  out.worldPos = p;
  out.normal = n;
  out.uv = in.uv;
  out.matId = in.matId;
  out.color = vec3<f32>(1.0);
  out.localDir = vec3<f32>(0.0, 1.0, 0.0);
  return out;
}

@vertex
fn vsStaticShadow(in: VSIn) -> @builtin(position) vec4<f32> {
  var p = in.pos;
  let m = i32(round(in.matId));
  if (m == 3) {
    p.x = paddlePosX(clamp(p.y, 0.0, 2.2), u.paddle.x, u.paddle.y) + in.pos.x;
  } else if (m == 5) {
    if (in.pos.x > -0.1) { p.x = paddlePosX(0.95, u.paddle.x, u.paddle.y) - 0.045; }
  }
  return u.lightVP * vec4<f32>(p, 1.0);
}

@vertex
fn vsSphere(@location(0) pos: vec3<f32>, @builtin(instance_index) inst: u32) -> VSOut {
  let sp = spheres[inst];
  let r = sp.pos.w;
  let rn = quatRot(sp.quat, pos);
  let wp = sp.pos.xyz + rn * r;
  var out: VSOut;
  out.clipPos = u.viewProj * vec4<f32>(wp, 1.0);
  out.worldPos = wp;
  out.normal = normalize(rn);
  out.uv = vec2<f32>(0.0);
  out.matId = 10.0; // sphere
  let g = i32(round(sp.angVel.w));
  out.color = groupColor(g);
  out.localDir = pos; // unrotated unit dir for crisp rotating meridian band!
  return out;
}

@vertex
fn vsSphereShadow(@location(0) pos: vec3<f32>, @builtin(instance_index) inst: u32) -> @builtin(position) vec4<f32> {
  let sp = spheres[inst];
  let wp = sp.pos.xyz + pos * sp.pos.w;
  return u.lightVP * vec4<f32>(wp, 1.0);
}

fn evalCaustics(worldPos: vec3<f32>) -> f32 {
  let lx = u.tankDims.x;
  let lz = u.tankDims.z;
  let uv = vec2<f32>(worldPos.x / lx, worldPos.z / lz);
  if (uv.x < 0.02 || uv.x > 0.99 || uv.y < 0.02 || uv.y > 0.98) { return 1.0; }
  let hSample = textureSampleLevel(causticTex, linearSamp, uv, 0.0);
  let surfaceY = hSample.r;
  // Only cast caustics below actual particle-driven water height!
  if (surfaceY < worldPos.y + 0.03) { return 1.0; }

  // Jacobian focusing from top-down particle height curvature (real waves + ball ripples!)
  let e = vec2<f32>(1.0 / 256.0, 1.0 / 72.0);
  let hL = textureSampleLevel(causticTex, linearSamp, uv - vec2<f32>(e.x, 0.0), 0.0).r;
  let hR = textureSampleLevel(causticTex, linearSamp, uv + vec2<f32>(e.x, 0.0), 0.0).r;
  let hD = textureSampleLevel(causticTex, linearSamp, uv - vec2<f32>(0.0, e.y), 0.0).r;
  let hU = textureSampleLevel(causticTex, linearSamp, uv + vec2<f32>(0.0, e.y), 0.0).r;
  let hC = hSample.r;

  // Approximate refracted light convergence (concave trough dims, convex crest focuses bright ribbons!)
  let lap = (hL + hR + hD + hU - 4.0 * hC) * 32.0;
  let gx = (hR - hL) * 14.0;
  let gz = (hU - hD) * 14.0;
  let depth = max(0.05, surfaceY - worldPos.y);

  // Fine shimmering caustic filaments coupled to real wave slope & time
  let q = worldPos.xz * 3.1 + vec2<f32>(gx, gz) * (depth * 0.85);
  let c1 = abs(sin(q.x * 2.4 + valueNoise(q * 1.4 + u.tankDims.w * 0.35) * 3.8));
  let c2 = abs(sin(q.y * 2.7 - valueNoise(q * 1.7 - u.tankDims.w * 0.28) * 3.5));
  let filament = pow(1.0 - min(c1, c2), 4.0);
  let waveEnergyBoost = clamp(0.18 + (abs(gx) + abs(gz)) * 0.65 + u.paddle.z * 0.55, 0.15, 1.15);
  let focus = clamp(1.0 - lap * (0.65 + depth * 0.35), 0.62, 1.95);
  return mix(1.0, focus + filament * 0.72 * waveEnergyBoost, 0.78);
}

fn sampleShadow(worldPos: vec3<f32>, N: vec3<f32>) -> f32 {
  let lp = u.lightVP * vec4<f32>(worldPos + N * 0.015, 1.0);
  let ndc = lp.xyz / lp.w;
  let uv = vec2<f32>(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || ndc.z > 1.0) { return 1.0; }
  let texel = 1.0 / 2048.0;
  var occ = 0.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      occ += textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2<f32>(f32(dx), f32(dy)) * texel * 1.5, ndc.z - 0.0014);
    }
  }
  return occ / 9.0;
}

@fragment
fn fsOpaque(in: VSOut) -> @location(0) vec4<f32> {
  let N = normalize(in.normal);
  let V = normalize(u.camPos.xyz - in.worldPos);
  let L = normalize(u.lightDir.xyz);
  let H = normalize(V + L);

  var albedo = vec3<f32>(0.72, 0.68, 0.61);
  var rough = 0.75;
  var metal = 0.0;
  var underWaterCaustics = 1.0;

  let m = i32(round(in.matId));
  if (m == 0) {
    // Rich warm limestone-sand seabed blending into sculpted dark coastal basalt reef!
    let p = in.worldPos.xz;
    let n1 = valueNoise(p * 4.5);
    let n2 = valueNoise(p * 18.0);
    let ripple = 0.5 + 0.5 * sin(p.x * 16.0 + n1 * 4.0);
    let sand = mix(vec3<f32>(0.36, 0.32, 0.25), vec3<f32>(0.48, 0.43, 0.34), n1 * 0.55 + n2 * 0.25 + ripple * 0.2);
    let rock = mix(vec3<f32>(0.11, 0.13, 0.16), vec3<f32>(0.21, 0.23, 0.26), n1 * 0.6 + n2 * 0.4);
    let rockMask = smoothstep(0.28, 0.56, in.worldPos.y) + smoothstep(0.86, 0.62, N.y) * 0.55;
    albedo = mix(sand, rock, clamp(rockMask, 0.0, 0.94));
    rough = mix(0.88, 0.72, clamp(rockMask, 0.0, 1.0));
    underWaterCaustics = evalCaustics(in.worldPos);
  } else if (m == 1) {
    // Dark anodized aluminum pedestal plinth
    let s = valueNoise(vec2<f32>(in.worldPos.x * 2.0 + in.worldPos.z * 2.0, in.worldPos.y * 40.0));
    albedo = mix(vec3<f32>(0.05, 0.06, 0.08), vec3<f32>(0.09, 0.11, 0.14), s);
    metal = 0.84; rough = 0.36;
  } else if (m == 2 || m == 5) {
    // Brushed stainless steel frame / actuator push-rod
    let s = valueNoise(vec2<f32>(in.worldPos.y * 30.0, in.worldPos.x * 8.0 + in.worldPos.z * 8.0));
    albedo = mix(vec3<f32>(0.46, 0.50, 0.55), vec3<f32>(0.64, 0.68, 0.72), s);
    metal = 0.92; rough = 0.26;
  } else if (m == 3) {
    // Wavemaker paddle plate with crisp amber laboratory level band
    let metalBase = vec3<f32>(0.24, 0.29, 0.34);
    let band = smoothstep(1.16, 1.19, in.worldPos.y) * (1.0 - smoothstep(1.26, 1.29, in.worldPos.y));
    albedo = mix(metalBase, vec3<f32>(0.92, 0.62, 0.10), band * 0.95);
    let rib = smoothstep(0.45, 0.48, abs(fract(in.worldPos.z * 3.0) - 0.5));
    albedo *= 1.0 - rib * 0.22;
    metal = 0.72; rough = 0.34;
  } else if (m == 4) {
    // Servo motor actuator housing
    albedo = vec3<f32>(0.09, 0.11, 0.14);
    metal = 0.68; rough = 0.40;
  } else if (m == 10) {
    // Multi-density rigid spheres — hyper-vivid saturated colors + crisp rotating meridian band!
    albedo = in.color;
    let isSteel = length(in.color - vec3<f32>(0.18, 0.21, 0.26)) < 0.06;
    let eq = 1.0 - smoothstep(0.04, 0.075, abs(in.localDir.y));
    let mer = 1.0 - smoothstep(0.035, 0.07, abs(in.localDir.x));
    let band = max(eq, mer * 0.65);
    let bandCol = select(vec3<f32>(0.96, 0.96, 0.94), vec3<f32>(0.68, 0.74, 0.80), isSteel);
    albedo = mix(albedo, bandCol, band * select(0.42, 0.62, isSteel));
    metal = select(0.04, 0.90, isSteel);
    rough = select(0.36, 0.24, isSteel);
    underWaterCaustics = mix(1.0, evalCaustics(in.worldPos), 0.55);
  }

  let sh = sampleShadow(in.worldPos, N);
  let ndl = max(dot(N, L), 0.0);
  let ndv = max(dot(N, V), 0.001);
  let ndh = max(dot(N, H), 0.0);

  let f0 = mix(0.032, 0.78, metal);
  let F = fresnelSchlick(max(dot(H, V), 0.0), f0);
  let D = ggxD(ndh, max(rough, 0.06));
  let spec = D * F * (0.25 / max(ndv, 0.08));

  let keyCol = vec3<f32>(2.45, 2.38, 2.22);
  let diff = (1.0 - metal) * albedo / 3.14159265;
  var col = (diff * keyCol + spec * keyCol * 0.62) * ndl * sh * underWaterCaustics;

  // Ambient studio IBL (restrained so all 5 sphere colors stay hyper-vivid!)
  col += sampleStudioEnv(N) * (1.0 - metal) * albedo * 0.24 + albedo * (1.0 - metal) * 0.06;
  col += sampleStudioEnv(reflect(-V, N)) * mix(vec3<f32>(1.0), albedo, metal) * fresnelSchlick(ndv, f0) * mix(0.32, 0.08, rough);
  if (underWaterCaustics > 1.05) {
    col += albedo * vec3<f32>(0.50, 0.94, 1.0) * (underWaterCaustics - 1.0) * 0.52;
  }
  return vec4<f32>(col, 1.0);
}

struct BgOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) ndc: vec2<f32>,
};

@vertex
fn vsBg(@builtin(vertex_index) vid: u32) -> BgOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var out: BgOut;
  out.pos = vec4<f32>(p[vid], 0.9999, 1.0);
  out.ndc = p[vid];
  return out;
}

@fragment
fn fsBg(in: BgOut) -> @location(0) vec4<f32> {
  let fw = u.invViewProj * vec4<f32>(in.ndc, 1.0, 1.0);
  let dir = normalize(fw.xyz / fw.w - u.camPos.xyz);
  var col = sampleStudioEnv(dir) * 0.95;
  let d = in.ndc * vec2<f32>(0.78, 1.35) - vec2<f32>(0.0, 0.04);
  col += vec3<f32>(0.09, 0.12, 0.17) * exp(-dot(d, d) * 1.65);
  return vec4<f32>(col, 1.0);
}
`;

// Top-down orthographic caustic height splat shader
const CAUSTIC_WGSL = /* wgsl */`
struct WaterParticle {
  pos: vec4<f32>,
  vel: vec4<f32>,
};
struct CUniforms {
  tankDims: vec4<f32>, // LX, LY, LZ, radius
};

@group(0) @binding(0) var<uniform> cu: CUniforms;
@group(0) @binding(1) var<storage, read> water: array<WaterParticle>;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) height: f32,
};

@vertex
fn vsCaustic(@builtin(vertex_index) vid: u32, @builtin(instance_index) inst: u32) -> VSOut {
  var q = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0, 1.0),
    vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0)
  );
  let wp = water[inst].pos;
  let off = q[vid] * cu.tankDims.w;
  let x = (wp.x + off.x) / cu.tankDims.x;
  let z = (wp.z + off.y) / cu.tankDims.z;
  var out: VSOut;
  // Map height into depth so hardware depth test keeps MAX height (closest to sun!)
  let d = clamp(1.0 - wp.y / cu.tankDims.y, 0.0, 1.0);
  out.pos = vec4<f32>(x * 2.0 - 1.0, 1.0 - z * 2.0, d, 1.0);
  out.uv = q[vid];
  out.height = wp.y;
  return out;
}

@fragment
fn fsCaustic(in: VSOut) -> @location(0) vec4<f32> {
  if (dot(in.uv, in.uv) > 1.0) { discard; }
  return vec4<f32>(in.height, 0.0, 0.0, 1.0);
}
`;

// SSFR Water Particle Depth + Foam + Additive Thickness Shaders
const SSFR_PARTICLE_WGSL = /* wgsl */`
${TANK_UNIFORMS_WGSL}

struct WaterParticle {
  pos: vec4<f32>,
  vel: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: RenderUniforms;
@group(0) @binding(1) var<storage, read> water: array<WaterParticle>;

struct VSOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) viewCenter: vec3<f32>,
  @location(2) radius: f32,
  @location(3) foam: f32,
  @location(4) speed: f32,
};

@vertex
fn vsWater(@builtin(vertex_index) vid: u32, @builtin(instance_index) inst: u32) -> VSOut {
  var q = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0, 1.0),
    vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0)
  );
  let wp = water[inst];
  let vc = (u.view * vec4<f32>(wp.pos.xyz, 1.0)).xyz;
  // Particle radius slightly larger than half spacing so calm surface is seamless yet splash fingers stay crisp!
  let r = 0.056;
  let vp = vc + vec3<f32>(q[vid] * r, 0.0);
  var out: VSOut;
  out.clipPos = u.proj * vec4<f32>(vp, 1.0);
  out.uv = q[vid];
  out.viewCenter = vc;
  out.radius = r;
  out.foam = wp.pos.w;
  out.speed = wp.vel.w;
  return out;
}

struct DepthOut {
  @builtin(frag_depth) depth: f32,
  @location(0) viewZAndFoam: vec4<f32>, // r = positive viewZ, g = foam, b = speed
};

@fragment
fn fsWaterDepth(in: VSOut) -> DepthOut {
  let r2 = dot(in.uv, in.uv);
  if (r2 > 1.0) { discard; }
  let zOff = sqrt(1.0 - r2);
  let vp = in.viewCenter + vec3<f32>(in.uv * in.radius, zOff * in.radius);
  let cp = u.proj * vec4<f32>(vp, 1.0);
  var out: DepthOut;
  out.depth = cp.z / cp.w;
  out.viewZAndFoam = vec4<f32>(-vp.z, in.foam, in.speed, 1.0);
  return out;
}

@fragment
fn fsWaterThick(in: VSOut) -> @location(0) vec4<f32> {
  let r2 = dot(in.uv, in.uv);
  if (r2 > 1.0) { discard; }
  let t = sqrt(1.0 - r2) * 0.052;
  return vec4<f32>(t, in.foam * t * 1.4, 0.0, t);
}
`;

// Narrow-Range Separable Bilateral Depth Smoothing Compute Shader (core portable WebGPU!)
const BILATERAL_WGSL = /* wgsl */`
struct SmoothParams {
  size: vec2<i32>,
  dir: vec2<i32>,
  radius: i32,
  sigmaDepth: f32,
  sigmaSpatial: f32,
  pad: f32,
};

@group(0) @binding(0) var<uniform> sp: SmoothParams;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var dstTex: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(16, 16)
fn csSmooth(@builtin(global_invocation_id) gid: vec3<u32>) {
  let coord = vec2<i32>(gid.xy);
  if (coord.x >= sp.size.x || coord.y >= sp.size.y) { return; }

  let c = textureLoad(srcTex, coord, 0);
  if (c.r <= 0.001) {
    textureStore(dstTex, coord, vec4<f32>(0.0));
    return;
  }

  let centerZ = c.r;
  let invS2 = 1.0 / (2.0 * sp.sigmaSpatial * sp.sigmaSpatial);
  let invD2 = 1.0 / (2.0 * sp.sigmaDepth * sp.sigmaDepth);

  var sumZ = 0.0;
  var sumF = 0.0;
  var sumSp = 0.0;
  var wSum = 0.0;

  let maxCoord = sp.size - vec2<i32>(1, 1);
  for (var i = -sp.radius; i <= sp.radius; i++) {
    let sc = clamp(coord + sp.dir * i, vec2<i32>(0), maxCoord);
    let s = textureLoad(srcTex, sc, 0);
    if (s.r <= 0.001) { continue; }
    let dz = s.r - centerZ;
    let wS = exp(-f32(i * i) * invS2);
    let wD = exp(-(dz * dz) * invD2);
    let w = wS * wD;
    sumZ += s.r * w;
    sumF += s.g * w;
    sumSp += s.b * w;
    wSum += w;
  }

  if (wSum > 0.0) {
    textureStore(dstTex, coord, vec4<f32>(sumZ / wSum, sumF / wSum, sumSp / wSum, 1.0));
  } else {
    textureStore(dstTex, coord, c);
  }
}
`;

// SSFR Optical Water Composite Shader (Refraction + Beer-Lambert + Fresnel + Crest SSS + Foam Lace!)
const WATER_COMP_WGSL = /* wgsl */`
${TANK_UNIFORMS_WGSL}
${STUDIO_ENV_WGSL}

@group(0) @binding(0) var<uniform> u: RenderUniforms;
@group(0) @binding(1) var opaqueTex: texture_2d<f32>;
@group(0) @binding(2) var opaqueDepthTex: texture_depth_2d;
@group(0) @binding(3) var waterSmoothTex: texture_2d<f32>;
@group(0) @binding(4) var waterThickTex: texture_2d<f32>;
@group(0) @binding(5) var linearSamp: sampler;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vsFull(@builtin(vertex_index) vid: u32) -> VSOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var out: VSOut;
  out.pos = vec4<f32>(p[vid], 0.0, 1.0);
  out.uv = vec2<f32>(p[vid].x * 0.5 + 0.5, 0.5 - p[vid].y * 0.5);
  return out;
}

fn viewPosFromZ(uv: vec2<f32>, viewZ: f32) -> vec3<f32> {
  let ndc = vec2<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let p = u.invProj * vec4<f32>(ndc, 0.5, 1.0);
  let ray = p.xyz / p.w;
  return ray * (viewZ / max(-ray.z, 0.001));
}

fn linearizeOpaqueDepth(coord: vec2<i32>) -> f32 {
  let d = textureLoad(opaqueDepthTex, coord, 0);
  let ndc = vec4<f32>(0.0, 0.0, d, 1.0);
  let vp = u.invProj * ndc;
  return -vp.z / vp.w;
}

@fragment
fn fsWaterComp(in: VSOut) -> @location(0) vec4<f32> {
  let dims = vec2<i32>(u.screenSize.xy);
  let ic = clamp(vec2<i32>(in.uv * u.screenSize.xy), vec2<i32>(0), dims - vec2<i32>(1));
  let bg = textureSampleLevel(opaqueTex, linearSamp, in.uv, 0.0).rgb;

  let ws = textureLoad(waterSmoothTex, ic, 0);
  let wz = ws.r;
  if (wz <= 0.001) {
    return vec4<f32>(bg, 1.0);
  }

  let opZ = linearizeOpaqueDepth(ic);
  if (opZ + 0.01 < wz) {
    // Opaque sphere or frame sits in front of water!
    return vec4<f32>(bg, 1.0);
  }

  // Reconstruct smooth view-space normal using minimum-depth finite differences (zero edge artifacts!)
  let invS = u.screenSize.zw;
  let P = viewPosFromZ(in.uv, wz);

  let zL = textureLoad(waterSmoothTex, clamp(ic + vec2<i32>(-1, 0), vec2<i32>(0), dims - 1), 0).r;
  let zR = textureLoad(waterSmoothTex, clamp(ic + vec2<i32>(1, 0), vec2<i32>(0), dims - 1), 0).r;
  let zU = textureLoad(waterSmoothTex, clamp(ic + vec2<i32>(0, -1), vec2<i32>(0), dims - 1), 0).r;
  let zD = textureLoad(waterSmoothTex, clamp(ic + vec2<i32>(0, 1), vec2<i32>(0), dims - 1), 0).r;

  var ddx = vec3<f32>(1.0, 0.0, 0.0);
  if (zR > 0.001 && (zL <= 0.001 || abs(zR - wz) < abs(wz - zL))) {
    ddx = viewPosFromZ(in.uv + vec2<f32>(invS.x, 0.0), zR) - P;
  } else if (zL > 0.001) {
    ddx = P - viewPosFromZ(in.uv - vec2<f32>(invS.x, 0.0), zL);
  }

  var ddy = vec3<f32>(0.0, -1.0, 0.0);
  if (zU > 0.001 && (zD <= 0.001 || abs(zU - wz) < abs(wz - zD))) {
    ddy = viewPosFromZ(in.uv - vec2<f32>(0.0, invS.y), zU) - P;
  } else if (zD > 0.001) {
    ddy = P - viewPosFromZ(in.uv + vec2<f32>(0.0, invS.y), zD);
  }

  let NvRaw = cross(ddx, ddy);
  let Nv = select(vec3<f32>(0.0, 0.0, 1.0), normalize(NvRaw), length(NvRaw) > 1e-6);
  // Clamp refraction distortion smoothly across sharp silhouette transitions (zero sphere fringe!)
  let refrLimit = 0.032;
  // Transform view normal back to world space using view rotation transpose
  let N = normalize(vec3<f32>(
    u.view[0][0] * Nv.x + u.view[0][1] * Nv.y + u.view[0][2] * Nv.z,
    u.view[1][0] * Nv.x + u.view[1][1] * Nv.y + u.view[1][2] * Nv.z,
    u.view[2][0] * Nv.x + u.view[2][1] * Nv.y + u.view[2][2] * Nv.z
  ));
  let Vv = normalize(-P);
  let V = normalize(vec3<f32>(
    u.view[0][0] * Vv.x + u.view[0][1] * Vv.y + u.view[0][2] * Vv.z,
    u.view[1][0] * Vv.x + u.view[1][1] * Vv.y + u.view[1][2] * Vv.z,
    u.view[2][0] * Vv.x + u.view[2][1] * Vv.y + u.view[2][2] * Vv.z
  ));
  let L = normalize(u.lightDir.xyz);

  // Smooth optical path thickness clamped cleanly by distance to opaque surface behind!
  let thickRaw = textureSampleLevel(waterThickTex, linearSamp, in.uv, 0.0).r;
  let opticalDepth = clamp(min(thickRaw * 2.2, max(0.0, opZ - wz) * 1.15), 0.02, 2.8);

  // Crisp optical refraction distortion with foreground occlusion guard
  var refrUV = clamp(in.uv + Nv.xy * clamp(opticalDepth * 0.022, 0.003, refrLimit), vec2<f32>(0.002), vec2<f32>(0.998));
  let refrOpZ = linearizeOpaqueDepth(vec2<i32>(refrUV * u.screenSize.xy));
  if (refrOpZ + 0.01 < wz || abs(refrOpZ - opZ) > 0.35) { refrUV = in.uv; }
  let refrBg = textureSampleLevel(opaqueTex, linearSamp, refrUV, 0.0).rgb;

  // Crystal-clear Mediterranean aqua Beer-Lambert optical absorption
  let absCoeff = vec3<f32>(0.42, 0.14, 0.08);
  let transmittance = exp(-absCoeff * opticalDepth * 0.95);
  var waterCol = refrBg * transmittance;

  // Subtle luminous interior turquoise scatter (crystal clear so all 5 sphere colors shine right through!)
  let scatter = vec3<f32>(0.02, 0.16, 0.22) * (1.0 - transmittance.r) * 0.42;
  waterCol += scatter;

  // Backlit subsurface scattering glow through thin wave crests & plunging splash tongues!
  let thinCrest = exp(-opticalDepth * 1.25);
  let sssDir = pow(clamp(dot(V, -L + N * 0.52), 0.0, 1.0), 2.5);
  waterCol += vec3<f32>(0.16, 0.78, 0.84) * thinCrest * (0.18 + sssDir * 0.75) * 0.46;

  // Physical Fresnel reflection (water IOR 1.333 => crisp reflection on top surface, ultra-clear front glass cross-section!)
  let ndv = max(dot(N, V), 0.001);
  let F = fresnelSchlick(ndv, 0.020);
  let envR = sampleStudioEnv(reflect(-V, N));

  // Sparkling sun specular glint on steep breaking faces & meniscus
  let H = normalize(V + L);
  let spec = ggxD(max(dot(N, H), 0.0), 0.042) * max(dot(N, L), 0.0) * 0.35 * vec3<f32>(3.1, 2.95, 2.70);

  var col = mix(waterCol, envR * 1.08, clamp(F * 0.82, 0.0, 0.65)) + spec;

  // Keep rising splash crowns crystal-clear translucent aqua with lacy white froth strictly on turbulent tips!
  let foamAmt = smoothstep(0.50, 1.0, ws.g);
  let foamCol = vec3<f32>(0.90, 0.97, 1.0) * (0.70 + 0.40 * max(dot(N, L), 0.2));
  col = mix(col, foamCol, foamAmt * 0.26);

  return vec4<f32>(col, 1.0);
}
`;

// Emergent Diffuse Whitewater Particle Renderer (Spray, Foam, Hollow Bubbles)
const DIFFUSE_WGSL = /* wgsl */`
${TANK_UNIFORMS_WGSL}

struct DiffuseParticle {
  pos: vec4<f32>, // xyz, w = age (0 means dead)
  vel: vec4<f32>, // xyz, w = floor(type) + frac(maxLife/10)
};

@group(0) @binding(0) var<uniform> u: RenderUniforms;
@group(0) @binding(1) var<storage, read> diffuse: array<DiffuseParticle>;

struct VSOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) dType: f32,
  @location(2) alpha: f32,
};

@vertex
fn vsDiff(@builtin(vertex_index) vid: u32, @builtin(instance_index) inst: u32) -> VSOut {
  var q = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0, 1.0),
    vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0)
  );
  let d = diffuse[inst];
  var out: VSOut;
  if (d.pos.w <= 0.0) {
    out.clipPos = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    out.uv = vec2<f32>(0.0);
    out.dType = 0.0;
    out.alpha = 0.0;
    return out;
  }
  let dType = floor(d.vel.w);
  let maxLife = max(0.5, fract(d.vel.w) * 10.0);
  let lifeFrac = clamp(d.pos.w / maxLife, 0.0, 1.0);
  let fade = (1.0 - smoothstep(0.55, 1.0, lifeFrac)) * smoothstep(0.0, 0.08, lifeFrac);

  // Organic per-particle size jitter + velocity stretching for shutter-realistic spray droplets!
  let seed = f32((inst * 2654435761u) & 1023u) / 1023.0;
  let sizeScale = 0.45 + seed * 0.65;
  let baseSize = select(select(0.022, 0.008, dType > 1.5), 0.011, dType < 0.5) * sizeScale;
  let vc = (u.view * vec4<f32>(d.pos.xyz, 1.0)).xyz;
  let vView = (u.view * vec4<f32>(d.vel.xyz, 0.0)).xyz;
  var corner = q[vid] * baseSize;
  if (dType < 0.5 && length(vView.xy) > 0.4) {
    // Stretch fast airborne spray droplets delicately along motion direction
    let dir = normalize(vView.xy);
    let perp = vec2<f32>(-dir.y, dir.x);
    let stretch = clamp(length(vView.xy) * 0.45, 1.0, 2.8);
    corner = dir * (q[vid].x * baseSize * stretch) + perp * (q[vid].y * baseSize * 0.72);
  }
  out.clipPos = u.proj * vec4<f32>(vc + vec3<f32>(corner, 0.0), 1.0);
  out.uv = q[vid];
  out.dType = dType;
  out.alpha = fade * (0.68 + seed * 0.32);
  return out;
}

@fragment
fn fsDiff(in: VSOut) -> @location(0) vec4<f32> {
  let r = length(in.uv);
  if (r > 1.0 || in.alpha <= 0.01) { discard; }

  if (in.dType < 0.5) {
    // SPRAY: crisp feathered sunlit mist & shimmering droplet glints (no flat polka dots!)
    let core = pow(1.0 - r, 2.4);
    let a = core * in.alpha * 0.74;
    return vec4<f32>(vec3<f32>(0.96, 0.99, 1.0) * 1.35 * a, a);
  } else if (in.dType < 1.5) {
    // FOAM: wispy lacy translucent whitewater patches merging organically on wave crests
    let a = pow(1.0 - r, 2.1) * in.alpha * 0.21;
    return vec4<f32>(vec3<f32>(0.91, 0.97, 1.0) * a, a);
  }
  // BUBBLE: tiny delicate hollow micro-bubble ring with soft glint
  let rim = smoothstep(0.48, 0.86, r) * (1.0 - smoothstep(0.88, 1.0, r));
  let glint = exp(-dot(in.uv - vec2<f32>(-0.32, 0.32), in.uv - vec2<f32>(-0.32, 0.32)) * 24.0);
  let a = (rim * 0.30 + glint * 0.58) * in.alpha * 0.30;
  return vec4<f32>(vec3<f32>(0.78, 0.97, 1.0) * 1.15 * a, a);
}
`;

// Low-Iron Optical Glass Tank Walls + Beveled Emerald Glass Edges + Ruler Graduation Ticks
const GLASS_WGSL = /* wgsl */`
${TANK_UNIFORMS_WGSL}
${STUDIO_ENV_WGSL}

@group(0) @binding(0) var<uniform> u: RenderUniforms;

struct VSIn {
  @location(0) pos: vec3<f32>,
  @location(1) norm: vec3<f32>,
  @location(2) edgeFlag: f32, // 0=glassPane, 1=greenBevelEdge, 2=rulerTick
};

struct VSOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) edgeFlag: f32,
};

@vertex
fn vsGlass(in: VSIn) -> VSOut {
  var out: VSOut;
  out.clipPos = u.viewProj * vec4<f32>(in.pos, 1.0);
  out.worldPos = in.pos;
  out.normal = in.norm;
  out.edgeFlag = in.edgeFlag;
  return out;
}

@fragment
fn fsGlass(in: VSOut, @builtin(front_facing) isFront: bool) -> @location(0) vec4<f32> {
  let N = select(-normalize(in.normal), normalize(in.normal), isFront);
  let V = normalize(u.camPos.xyz - in.worldPos);
  let ndv = max(dot(N, V), 0.001);

  if (in.edgeFlag > 1.5) {
    // Crisp etched measurement graduation tick on front glass corner rail
    return vec4<f32>(0.88, 0.94, 0.96, 0.55);
  }
  if (in.edgeFlag > 0.5) {
    // Polished low-iron glass chamfered emerald-tinted rim highlight
    let F = fresnelSchlick(ndv, 0.16);
    let col = mix(vec3<f32>(0.28, 0.62, 0.56), vec3<f32>(0.86, 0.98, 0.96), F) + sampleStudioEnv(reflect(-V, N)) * 0.35;
    return vec4<f32>(col, 0.64);
  }

  // Transparent glass pane: crystal clear straight-on, crisp specular softbox reflection at grazing angles!
  let F = fresnelSchlick(ndv, 0.015);
  let envR = sampleStudioEnv(reflect(-V, N));
  let alpha = clamp(F * 0.34, 0.012, 0.24);
  return vec4<f32>(envR * 0.92 + vec3<f32>(0.02, 0.05, 0.05), alpha);
}
`;

// Build static tank geometry (bathymetry terrain, plinth, stainless rails, movable paddle, actuator, push-rod)
function buildTankStaticGeometry() {
  const { LX, LZ } = TANK_GRID;
  const v = [];
  const idx = [];
  const pushV = (p, n, uv, matId) => { v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], matId); };
  const pushQuad = (p0, p1, p2, p3, n, matId) => {
    const b = v.length / 9;
    pushV(p0, n, [0, 0], matId);
    pushV(p1, n, [1, 0], matId);
    pushV(p2, n, [1, 1], matId);
    pushV(p3, n, [0, 1], matId);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const addBox = (x0, y0, z0, x1, y1, z1, matId) => {
    pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], matId);
    pushQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], matId);
    pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], matId);
    pushQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], matId);
    pushQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], matId);
    pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], matId);
  };

  // 1. 3D Submerged Bathymetry Terrain (112 x 32 grid + vertical front/back/side aprons down to y = 0!)
  const sx = 112, sz = 32;
  const baseV = v.length / 9;
  for (let iz = 0; iz <= sz; iz++) {
    const z = (iz / sz) * LZ;
    for (let ix = 0; ix <= sx; ix++) {
      const x = (ix / sx) * LX;
      const y = evalTerrainHeightCPU(x, z);
      const e = 0.025;
      const hx = evalTerrainHeightCPU(Math.min(LX, x + e), z) - evalTerrainHeightCPU(Math.max(0, x - e), z);
      const hz = evalTerrainHeightCPU(x, Math.min(LZ, z + e)) - evalTerrainHeightCPU(x, Math.max(0, z - e));
      const nl = Math.hypot(-hx, 2 * e, -hz) || 1;
      pushV([x, y, z], [-hx / nl, (2 * e) / nl, -hz / nl], [ix / sx, iz / sz], 0);
    }
  }
  const stride = sx + 1;
  for (let iz = 0; iz < sz; iz++) {
    for (let ix = 0; ix < sx; ix++) {
      const a = baseV + iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  // Vertical seabed skirts (so cross-section through front & back glass looks like sculpted limestone strata!)
  for (let ix = 0; ix < sx; ix++) {
    const x0 = (ix / sx) * LX, x1 = ((ix + 1) / sx) * LX;
    pushQuad([x0, 0, LZ], [x1, 0, LZ], [x1, evalTerrainHeightCPU(x1, LZ), LZ], [x0, evalTerrainHeightCPU(x0, LZ), LZ], [0, 0, 1], 0);
    pushQuad([x1, 0, 0], [x0, 0, 0], [x0, evalTerrainHeightCPU(x0, 0), 0], [x1, evalTerrainHeightCPU(x1, 0), 0], [0, 0, -1], 0);
  }
  for (let iz = 0; iz < sz; iz++) {
    const z0 = (iz / sz) * LZ, z1 = ((iz + 1) / sz) * LZ;
    pushQuad([LX, 0, z1], [LX, 0, z0], [LX, evalTerrainHeightCPU(LX, z0), z0], [LX, evalTerrainHeightCPU(LX, z1), z1], [1, 0, 0], 0);
    pushQuad([0, 0, z0], [0, 0, z1], [0, evalTerrainHeightCPU(0, z1), z1], [0, evalTerrainHeightCPU(0, z0), z0], [-1, 0, 0], 0);
  }

  // 2. Dark brushed-anodized pedestal plinth supporting the wave tank (matches Scene 1 studio language!)
  addBox(-0.68, -0.34, -0.18, LX + 0.22, 0.0, LZ + 0.18, 1);
  addBox(-0.35, -3.6, 0.12, LX - 0.15, -0.34, LZ - 0.12, 1);

  // 3. Slim stainless lower & upper side frame trims (subtle, zero view obstruction!)
  addBox(-0.04, -0.02, -0.04, LX + 0.04, 0.04, 0.0, 2);
  addBox(-0.04, -0.02, LZ, LX + 0.04, 0.04, LZ + 0.04, 2);
  addBox(LX, -0.02, -0.04, LX + 0.04, 0.04, LZ + 0.04, 2);
  addBox(-0.04, -0.02, -0.04, 0.0, 0.04, LZ + 0.04, 2);
  // Subtle vertical corner clamps at far end
  addBox(LX - 0.01, 0.0, -0.04, LX + 0.04, 2.02, 0.0, 2);
  addBox(LX - 0.01, 0.0, LZ, LX + 0.04, 2.02, LZ + 0.04, 2);
  addBox(-0.04, 0.0, -0.04, 0.0, 2.02, 0.0, 2);
  addBox(-0.04, 0.0, LZ, 0.0, 2.02, LZ + 0.04, 2);

  // 4. Mechanical wavemaker servo actuator housing (mounted cleanly on left plinth deck!)
  addBox(-0.62, 0.0, 0.28, -0.18, 1.32, LZ - 0.28, 4);
  addBox(-0.22, 0.80, 0.42, -0.12, 1.12, 0.62, 2);
  addBox(-0.22, 0.80, LZ - 0.62, -0.12, 1.12, LZ - 0.42, 2);

  // 5. Movable wavemaker paddle plate (matId=3: X is offset relative to live paddlePosX!)
  addBox(-0.048, 0.04, 0.015, 0.0, 1.88, LZ - 0.015, 3);

  // 6. Twin sliding stainless push-rods (matId=5: right end tracks live paddle position!)
  addBox(-0.22, 0.91, 0.48, 0.0, 1.00, 0.56, 5);
  addBox(-0.22, 0.91, LZ - 0.56, 0.0, 1.00, LZ - 0.48, 5);

  return { verts: new Float32Array(v), idx: new Uint32Array(idx) };
}

function buildGlassGeometry() {
  const { LX, LZ } = TANK_GRID;
  const GH = 2.02;
  const t = 0.032; // beveled optical glass thickness
  const v = [];
  const pushQ = (p0, p1, p2, p3, n, flag) => {
    for (const p of [p0, p1, p2, p0, p2, p3]) {
      v.push(p[0], p[1], p[2], n[0], n[1], n[2], flag);
    }
  };
  // Transparent glass panes (flag = 0)
  pushQ([0, 0, LZ], [LX, 0, LZ], [LX, GH, LZ], [0, GH, LZ], [0, 0, 1], 0);   // front
  pushQ([LX, 0, 0], [0, 0, 0], [0, GH, 0], [LX, GH, 0], [0, 0, -1], 0);      // back
  pushQ([LX, 0, LZ], [LX, 0, 0], [LX, GH, 0], [LX, GH, LZ], [1, 0, 0], 0);   // right end
  pushQ([0, 0, 0], [0, 0, LZ], [0, GH, LZ], [0, GH, 0], [-1, 0, 0], 0);      // left end

  // Polished chamfered green-tinted top & vertical optical glass edge rails (flag = 1)
  pushQ([0, GH, LZ], [LX, GH, LZ], [LX, GH + 0.015, LZ - t], [0, GH + 0.015, LZ - t], [0, 1, 0], 1);
  pushQ([0, GH, 0], [LX, GH, 0], [LX, GH + 0.015, t], [0, GH + 0.015, t], [0, 1, 0], 1);
  pushQ([LX - t, GH, 0], [LX, GH, 0], [LX, GH, LZ], [LX - t, GH, LZ], [0, 1, 0], 1);
  pushQ([0, GH, 0], [t, GH, 0], [t, GH, LZ], [0, GH, LZ], [0, 1, 0], 1);
  // Subtle front-corner vertical glass edge highlight bars
  pushQ([LX - 0.025, 0, LZ + 0.002], [LX, 0, LZ + 0.002], [LX, GH, LZ + 0.002], [LX - 0.025, GH, LZ + 0.002], [0, 0, 1], 1);
  pushQ([0, 0, LZ + 0.002], [0.025, 0, LZ + 0.002], [0.025, GH, LZ + 0.002], [0, GH, LZ + 0.002], [0, 0, 1], 1);

  // Subtle etched graduation ticks on front right glass edge (flag = 2)
  for (let y = 0.2; y < GH - 0.1; y += 0.2) {
    const w = Math.abs(y - 1.12) < 0.06 ? 0.13 : (Math.round(y * 10) % 4 === 0 ? 0.09 : 0.055);
    pushQ([LX - 0.03 - w, y, LZ + 0.004], [LX - 0.03, y, LZ + 0.004], [LX - 0.03, y + 0.010, LZ + 0.004], [LX - 0.03 - w, y + 0.010, LZ + 0.004], [0, 0, 1], 2);
  }
  return new Float32Array(v);
}

function buildUnitSphereIndexed(segs = 28, rings = 20) {
  const verts = [];
  const idx = [];
  for (let r = 0; r <= rings; r++) {
    const phi = (r / rings) * Math.PI;
    for (let s = 0; s <= segs; s++) {
      const theta = (s / segs) * Math.PI * 2;
      verts.push(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta));
    }
  }
  const st = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * st + s;
      idx.push(a, a + st, a + 1, a + 1, a + st, a + st + 1);
    }
  }
  return { verts: new Float32Array(verts), idx: new Uint16Array(idx) };
}

export class TankRenderer {
  constructor(device) {
    this.device = device;
    this.width = 0;
    this.height = 0;

    this.uRender = device.createBuffer({ size: 464, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.uCaustic = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.uSmoothH = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.uSmoothV = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    this.staticMesh = buildTankStaticGeometry();
    this.staticVB = createBuffer(device, this.staticMesh.verts.byteLength, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, this.staticMesh.verts);
    this.staticIB = createBuffer(device, this.staticMesh.idx.byteLength, GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, this.staticMesh.idx);

    this.sphereMesh = buildUnitSphereIndexed(26, 18);
    this.sphereVB = createBuffer(device, this.sphereMesh.verts.byteLength, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, this.sphereMesh.verts);
    this.sphereIB = createBuffer(device, this.sphereMesh.idx.byteLength, GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, this.sphereMesh.idx);

    this.glassData = buildGlassGeometry();
    this.glassVB = createBuffer(device, this.glassData.byteLength, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, this.glassData);
    this.glassVertCount = this.glassData.length / 7;

    this.shadowTex = createTexture2D(device, 2048, 2048, 'depth32float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, 1, 'tShadow');
    this.shadowView = this.shadowTex.createView();
    this.shadowSamp = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
    this.linearSamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });

    // Top-down orthographic caustic surface height map
    this.causticTex = createTexture2D(device, 256, 72, 'rgba16float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, 1, 'tCaustic');
    this.causticView = this.causticTex.createView();
    this.causticDepth = createTexture2D(device, 256, 72, 'depth32float', GPUTextureUsage.RENDER_ATTACHMENT, 1, 'tCausticD');
    this.causticDepthView = this.causticDepth.createView();

    device.queue.writeBuffer(this.uCaustic, 0, new Float32Array([TANK_GRID.LX, TANK_GRID.LY, TANK_GRID.LZ, 0.095]));

    this.lightDir = [0.38, 0.80, 0.45];
    this.lightView = new Float32Array(16);
    this.lightProj = new Float32Array(16);
    this.lightVP = new Float32Array(16);
    this._uData = new Float32Array(116);
  }

  async init(sim) {
    this.sim = sim;
    const opMod = await createShaderModuleChecked(this.device, OPAQUE_WGSL, 'tank-opaque');
    const cMod = await createShaderModuleChecked(this.device, CAUSTIC_WGSL, 'tank-caustic');
    const spMod = await createShaderModuleChecked(this.device, SSFR_PARTICLE_WGSL, 'tank-ssfr-p');
    const blMod = await createShaderModuleChecked(this.device, BILATERAL_WGSL, 'tank-bilateral');
    const wcMod = await createShaderModuleChecked(this.device, WATER_COMP_WGSL, 'tank-water-comp');
    const dfMod = await createShaderModuleChecked(this.device, DIFFUSE_WGSL, 'tank-diffuse');
    const glMod = await createShaderModuleChecked(this.device, GLASS_WGSL, 'tank-glass');

    const staticVBL = {
      arrayStride: 36,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x3' },
        { shaderLocation: 2, offset: 24, format: 'float32x2' },
        { shaderLocation: 3, offset: 32, format: 'float32' },
      ],
    };

    this.pBg = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: opMod, entryPoint: 'vsBg' },
      fragment: { module: opMod, entryPoint: 'fsBg', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' },
    });

    this.pStaticShadow = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: opMod, entryPoint: 'vsStaticShadow', buffers: [staticVBL] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 1, depthBiasSlopeScale: 1.5 },
    });

    this.pSphereShadow = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: opMod, entryPoint: 'vsSphereShadow', buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 1, depthBiasSlopeScale: 1.5 },
    });

    this.pStatic = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: opMod, entryPoint: 'vsStatic', buffers: [staticVBL] },
      fragment: { module: opMod, entryPoint: 'fsOpaque', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    this.pSphere = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: opMod, entryPoint: 'vsSphere', buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }] },
      fragment: { module: opMod, entryPoint: 'fsOpaque', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    this.pCaustic = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: cMod, entryPoint: 'vsCaustic' },
      fragment: { module: cMod, entryPoint: 'fsCaustic', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    this.pWaterDepth = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: spMod, entryPoint: 'vsWater' },
      fragment: { module: spMod, entryPoint: 'fsWaterDepth', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    this.pWaterThick = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: spMod, entryPoint: 'vsWater' },
      fragment: {
        module: spMod,
        entryPoint: 'fsWaterThick',
        targets: [{
          format: 'rgba16float',
          blend: {
            color: { operation: 'add', srcFactor: 'one', dstFactor: 'one' },
            alpha: { operation: 'add', srcFactor: 'one', dstFactor: 'one' },
          },
        }],
      },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' },
    });

    this.pSmooth = this.device.createComputePipeline({
      layout: 'auto',
      compute: { module: blMod, entryPoint: 'csSmooth' },
    });

    this.pWaterComp = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: wcMod, entryPoint: 'vsFull' },
      fragment: { module: wcMod, entryPoint: 'fsWaterComp', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' },
    });

    this.pDiffuse = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: dfMod, entryPoint: 'vsDiff' },
      fragment: {
        module: dfMod,
        entryPoint: 'fsDiff',
        targets: [{
          format: 'rgba16float',
          blend: {
            color: { operation: 'add', srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
            alpha: { operation: 'add', srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
          },
        }],
      },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' },
    });

    this.pGlass = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: {
        module: glMod,
        entryPoint: 'vsGlass',
        buffers: [{
          arrayStride: 28,
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'float32x3' },
            { shaderLocation: 2, offset: 24, format: 'float32' },
          ],
        }],
      },
      fragment: {
        module: glMod,
        entryPoint: 'fsGlass',
        targets: [{
          format: 'rgba16float',
          blend: {
            color: { operation: 'add', srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
            alpha: { operation: 'add', srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
          },
        }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' },
    });

    // Static bind groups
    this.bgBg = this.device.createBindGroup({
      layout: this.pBg.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uRender } }],
    });
    this.bgStaticShadow = this.device.createBindGroup({
      layout: this.pStaticShadow.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uRender } }],
    });
    this.bgSphereShadow = this.device.createBindGroup({
      layout: this.pSphereShadow.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uRender } },
        { binding: 5, resource: { buffer: sim.sphereBuf } },
      ],
    });
    const opaqueEntries = [
      { binding: 0, resource: { buffer: this.uRender } },
      { binding: 1, resource: this.shadowView },
      { binding: 2, resource: this.shadowSamp },
      { binding: 3, resource: this.causticView },
      { binding: 4, resource: this.linearSamp },
    ];
    this.bgStatic = this.device.createBindGroup({
      layout: this.pStatic.getBindGroupLayout(0),
      entries: opaqueEntries,
    });
    this.bgSphere = this.device.createBindGroup({
      layout: this.pSphere.getBindGroupLayout(0),
      entries: [...opaqueEntries, { binding: 5, resource: { buffer: sim.sphereBuf } }],
    });
    this.bgCaustic = this.device.createBindGroup({
      layout: this.pCaustic.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uCaustic } },
        { binding: 1, resource: { buffer: sim.waterBuf } },
      ],
    });
    this.bgWaterP = this.device.createBindGroup({
      layout: this.pWaterDepth.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uRender } },
        { binding: 1, resource: { buffer: sim.waterBuf } },
      ],
    });
    this.bgWaterT = this.device.createBindGroup({
      layout: this.pWaterThick.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uRender } },
        { binding: 1, resource: { buffer: sim.waterBuf } },
      ],
    });
    this.bgDiffuse = this.device.createBindGroup({
      layout: this.pDiffuse.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uRender } },
        { binding: 1, resource: { buffer: sim.diffuseBuf } },
      ],
    });
    this.bgGlass = this.device.createBindGroup({
      layout: this.pGlass.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uRender } }],
    });
  }

  ensureSize(width, height) {
    if (this.width === width && this.height === height && this.opaqueTex) return;
    this.width = width;
    this.height = height;

    const old = [this.opaqueTex, this.opaqueDepth, this.waterDepthHW, this.waterA, this.waterB, this.waterThick];
    for (const t of old) if (t) t.destroy();

    const rtBind = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC;
    const stBind = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING;

    this.opaqueTex = createTexture2D(this.device, width, height, 'rgba16float', rtBind, 1, 'tOpaque');
    this.opaqueDepth = createTexture2D(this.device, width, height, 'depth32float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC, 1, 'tOpDepth');
    this.waterDepthHW = createTexture2D(this.device, width, height, 'depth32float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST, 1, 'tWaterDHW');
    this.waterA = createTexture2D(this.device, width, height, 'rgba16float', stBind, 1, 'tWaterA');
    this.waterB = createTexture2D(this.device, width, height, 'rgba16float', stBind, 1, 'tWaterB');
    this.waterThick = createTexture2D(this.device, width, height, 'rgba16float', rtBind, 1, 'tWaterThick');

    this.opaqueView = this.opaqueTex.createView();
    this.opaqueDepthView = this.opaqueDepth.createView();
    this.waterDepthHWView = this.waterDepthHW.createView();
    this.waterAView = this.waterA.createView();
    this.waterBView = this.waterB.createView();
    this.waterThickView = this.waterThick.createView();

    const radius = Math.max(4, Math.min(10, Math.round(height / 145)));
    this.device.queue.writeBuffer(this.uSmoothH, 0, new Int32Array([width, height, 1, 0, radius, 0, 0, 0]));
    this.device.queue.writeBuffer(this.uSmoothV, 0, new Int32Array([width, height, 0, 1, radius, 0, 0, 0]));
    // Patch float fields (sigmaDepth, sigmaSpatial)
    this.device.queue.writeBuffer(this.uSmoothH, 20, new Float32Array([0.16, radius * 0.55]));
    this.device.queue.writeBuffer(this.uSmoothV, 20, new Float32Array([0.16, radius * 0.55]));

    this.bgSmoothH = this.device.createBindGroup({
      layout: this.pSmooth.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uSmoothH } },
        { binding: 1, resource: this.waterAView },
        { binding: 2, resource: this.waterBView },
      ],
    });
    this.bgSmoothV = this.device.createBindGroup({
      layout: this.pSmooth.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uSmoothV } },
        { binding: 1, resource: this.waterBView },
        { binding: 2, resource: this.waterAView },
      ],
    });

    this.bgWaterComp = this.device.createBindGroup({
      layout: this.pWaterComp.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uRender } },
        { binding: 1, resource: this.opaqueView },
        { binding: 2, resource: this.opaqueDepthView },
        { binding: 3, resource: this.waterAView },
        { binding: 4, resource: this.waterThickView },
        { binding: 5, resource: this.linearSamp },
      ],
    });
  }

  renderToHDR(encoder, camera, sim, hdrTex, hdrView) {
    void hdrTex;
    // Update directional light matrix centered on the wave flume
    const ld = this.lightDir;
    const len = Math.hypot(ld[0], ld[1], ld[2]);
    const center = [TANK_GRID.LX * 0.5, 0.75, TANK_GRID.LZ * 0.5];
    const eye = [center[0] + ld[0] / len * 14, center[1] + ld[1] / len * 14, center[2] + ld[2] / len * 14];
    mat4LookAt(this.lightView, eye, center, [0, 1, 0]);
    mat4Ortho(this.lightProj, -4.8, 4.8, -3.2, 3.2, 2.0, 28.0);
    mat4Mul(this.lightVP, this.lightProj, this.lightView);

    const uData = this._uData;
    uData.set(camera.viewProj, 0);
    uData.set(camera.view, 16);
    uData.set(camera.proj, 32);
    uData.set(camera.invViewProj, 48);
    uData.set(camera.invProj, 64);
    uData.set(this.lightVP, 80);
    uData.set([camera.eye[0], camera.eye[1], camera.eye[2], 1.0], 96);
    uData.set([ld[0] / len, ld[1] / len, ld[2] / len, 0.0], 100);
    uData.set([this.width, this.height, 1 / this.width, 1 / this.height], 104);
    uData.set([TANK_GRID.LX, TANK_GRID.LY, TANK_GRID.LZ, sim.simTime], 108);
    uData.set([sim.paddleX, sim.paddleTilt, sim.ampSmoothed, 0], 112);
    this.device.queue.writeBuffer(this.uRender, 0, uData);

    // 1. Directional Shadow Map (terrain + paddle + plinth + 35 spheres)
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: this.shadowView, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      pass.setPipeline(this.pStaticShadow);
      pass.setBindGroup(0, this.bgStaticShadow);
      pass.setVertexBuffer(0, this.staticVB);
      pass.setIndexBuffer(this.staticIB, 'uint32');
      pass.drawIndexed(this.staticMesh.idx.length);

      if (sim.sphereCount > 0) {
        pass.setPipeline(this.pSphereShadow);
        pass.setBindGroup(0, this.bgSphereShadow);
        pass.setVertexBuffer(0, this.sphereVB);
        pass.setIndexBuffer(this.sphereIB, 'uint16');
        pass.drawIndexed(this.sphereMesh.idx.length, sim.sphereCount);
      }
      pass.end();
    }

    // 2. Top-Down Particle Height Map for Real-Time Underwater Caustics
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: this.causticView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: this.causticDepthView, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      pass.setPipeline(this.pCaustic);
      pass.setBindGroup(0, this.bgCaustic);
      pass.draw(6, sim.waterCount);
      pass.end();
    }

    // 3. Opaque Scene Pass (Studio Cyclorama + Reef Terrain w/ Caustics + Mechanical Wavemaker + 35 Spheres)
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: this.opaqueView, clearValue: { r: 0.14, g: 0.18, b: 0.24, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: this.opaqueDepthView, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      pass.setPipeline(this.pBg);
      pass.setBindGroup(0, this.bgBg);
      pass.draw(3);

      pass.setPipeline(this.pStatic);
      pass.setBindGroup(0, this.bgStatic);
      pass.setVertexBuffer(0, this.staticVB);
      pass.setIndexBuffer(this.staticIB, 'uint32');
      pass.drawIndexed(this.staticMesh.idx.length);

      if (sim.sphereCount > 0) {
        pass.setPipeline(this.pSphere);
        pass.setBindGroup(0, this.bgSphere);
        pass.setVertexBuffer(0, this.sphereVB);
        pass.setIndexBuffer(this.sphereIB, 'uint16');
        pass.drawIndexed(this.sphereMesh.idx.length, sim.sphereCount);
      }
      pass.end();
    }

    // 4. Water Particle Depth + Foam Pass (clipped against opaque depth!)
    encoder.copyTextureToTexture({ texture: this.opaqueDepth }, { texture: this.waterDepthHW }, [this.width, this.height, 1]);
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: this.waterAView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: this.waterDepthHWView, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      pass.setPipeline(this.pWaterDepth);
      pass.setBindGroup(0, this.bgWaterP);
      pass.draw(6, sim.waterCount);
      pass.end();
    }

    // 5. Additive Water Thickness Pass (clipped strictly closer than opaque spheres behind!)
    encoder.copyTextureToTexture({ texture: this.opaqueDepth }, { texture: this.waterDepthHW }, [this.width, this.height, 1]);
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: this.waterThickView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: this.waterDepthHWView, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      pass.setPipeline(this.pWaterThick);
      pass.setBindGroup(0, this.bgWaterT);
      pass.draw(6, sim.waterCount);
      pass.end();
    }

    // 6. Bilateral Depth Smoothing (3 separable H+V passes -> silky continuous liquid surface!)
    {
      const gx = Math.ceil(this.width / 16);
      const gy = Math.ceil(this.height / 16);
      const cPass = encoder.beginComputePass();
      cPass.setPipeline(this.pSmooth);
      for (let it = 0; it < 4; it++) {
        cPass.setBindGroup(0, this.bgSmoothH);
        cPass.dispatchWorkgroups(gx, gy, 1);
        cPass.setBindGroup(0, this.bgSmoothV);
        cPass.dispatchWorkgroups(gx, gy, 1);
      }
      cPass.end();
    }

    // 7. Composite SSFR Water into HDR target
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: hdrView, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
      });
      pass.setPipeline(this.pWaterComp);
      pass.setBindGroup(0, this.bgWaterComp);
      pass.draw(3);
      pass.end();
    }

    // 8. Diffuse Whitewater Pass (Spray, Foam, Bubbles) + Optical Glass Tank Pass (depth-tested against opaqueDepth!)
    encoder.copyTextureToTexture({ texture: this.opaqueDepth }, { texture: this.waterDepthHW }, [this.width, this.height, 1]);
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: hdrView, loadOp: 'load', storeOp: 'store' }],
        depthStencilAttachment: { view: this.waterDepthHWView, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      pass.setPipeline(this.pDiffuse);
      pass.setBindGroup(0, this.bgDiffuse);
      pass.draw(6, TANK_GRID.MAX_DIFFUSE);

      pass.setPipeline(this.pGlass);
      pass.setBindGroup(0, this.bgGlass);
      pass.setVertexBuffer(0, this.glassVB);
      pass.draw(this.glassVertCount);
      pass.end();
    }
  }
}
