// js/scene2-renderer.js — High-Res 7-Pass WebGPU SSFR Crystal Water, Optical Flat-Glass Fix,
// Chromatic Underwater Caustics, Multi-Scale Whitewater/Bubbles & Precision Glass Wave Flume
(function (global) {
  'use strict';
  const App = (global.App = global.App || {});
  const { Mat4 } = App.Math;
  const { COMMON_STUDIO_WGSL, createBoxMesh, createCylinderXMesh, uploadMesh } = App.GPU;
  const { SCENE2_DOMAIN_WGSL, FLUID_STRUCTS_WGSL } = App.Scene2WGSL;

  const SCENE2_FRAME_UNIFORM_WGSL = /* wgsl */ `
struct Frame2Uniforms {
  viewProj: mat4x4<f32>,
  invViewProj: mat4x4<f32>,
  view: mat4x4<f32>,
  proj: mat4x4<f32>,
  invProj: mat4x4<f32>,
  invView: mat4x4<f32>,
  lightViewProj: mat4x4<f32>,
  camPos: vec4<f32>,
  screenSize: vec4<f32>,   // w, h, 1/w, 1/h
  tankOffset: vec4<f32>,   // (-TANK_L/2, 0.0, -TANK_W/2, paddleX)
  filterParams: vec4<f32>, // x = dirX, y = dirY, z = radiusPx, w = simTime
};
`;

  // Shader 1: Shadow Map (Bench + Terrain + Wavemaker Paddle + 32 Rigid Spheres)
  const S2_SHADOW_WGSL = /* wgsl */ `
${SCENE2_DOMAIN_WGSL}
${FLUID_STRUCTS_WGSL}
${SCENE2_FRAME_UNIFORM_WGSL}

@group(0) @binding(0) var<uniform> frame: Frame2Uniforms;
@group(0) @binding(1) var<storage, read> spheres: array<RigidSphere>;

fn rotateByQuat(v: vec3<f32>, q: vec4<f32>) -> vec3<f32> {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

@vertex
fn vsStatic(@location(0) pos: vec3<f32>) -> @builtin(position) vec4<f32> {
  return frame.lightViewProj * vec4<f32>(pos, 1.0);
}

@vertex
fn vsPaddle(@location(0) pos: vec3<f32>) -> @builtin(position) vec4<f32> {
  let wp = pos + vec3<f32>(frame.tankOffset.x + frame.tankOffset.w, 0.0, 0.0);
  return frame.lightViewProj * vec4<f32>(wp, 1.0);
}

@vertex
fn vsSphere(@location(0) pos: vec3<f32>, @builtin(instance_index) inst: u32) -> @builtin(position) vec4<f32> {
  let sp = spheres[inst];
  let lp = rotateByQuat(pos * sp.posRad.w, sp.quat);
  let wp = lp + sp.posRad.xyz + frame.tankOffset.xyz;
  return frame.lightViewProj * vec4<f32>(wp, 1.0);
}
`;

  // Shader 2: Opaque Scene (Unified Studio Cyclorama + Bench + Sculpted Reef with Chromatic Caustics + Mechanical Wavemaker + 32 Spheres)
  const S2_OPAQUE_WGSL = /* wgsl */ `
${COMMON_STUDIO_WGSL}
${SCENE2_DOMAIN_WGSL}
${FLUID_STRUCTS_WGSL}
${SCENE2_FRAME_UNIFORM_WGSL}

@group(0) @binding(0) var<uniform> frame: Frame2Uniforms;
@group(0) @binding(1) var<storage, read> spheres: array<RigidSphere>;
@group(0) @binding(2) var<storage, read> causticMap: array<f32>;
@group(0) @binding(3) var<storage, read> surfHeight: array<f32>;
@group(0) @binding(4) var shadowMap: texture_depth_2d;
@group(0) @binding(5) var shadowSamp: sampler_comparison;

fn rotateByQuat(v: vec3<f32>, q: vec4<f32>) -> vec3<f32> {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

fn sampleCausticBilinear(tankX: f32, tankZ: f32) -> f32 {
  let fx = clamp((tankX / TANK_L) * f32(CAUST_W) - 0.5, 0.0, f32(CAUST_W) - 1.001);
  let fz = clamp((tankZ / TANK_W) * f32(CAUST_H) - 0.5, 0.0, f32(CAUST_H) - 1.001);
  let x0 = u32(floor(fx)); let z0 = u32(floor(fz));
  let x1 = min(x0 + 1u, CAUST_W - 1u); let z1 = min(z0 + 1u, CAUST_H - 1u);
  let tx = fx - f32(x0); let tz = fz - f32(z0);
  let c00 = causticMap[z0 * CAUST_W + x0];
  let c10 = causticMap[z0 * CAUST_W + x1];
  let c01 = causticMap[z1 * CAUST_W + x0];
  let c11 = causticMap[z1 * CAUST_W + x1];
  return mix(mix(c00, c10, tx), mix(c01, c11, tx), tz);
}

// Prismatic RGB chromatic dispersion sampling for realistic optical sunlight caustics!
fn sampleChromaticCaustic(tankX: f32, tankZ: f32) -> vec3<f32> {
  let disp = vec2<f32>(0.015, 0.012);
  let cr = sampleCausticBilinear(tankX - disp.x, tankZ - disp.y);
  let cg = sampleCausticBilinear(tankX, tankZ);
  let cb = sampleCausticBilinear(tankX + disp.x, tankZ + disp.y);
  return vec3<f32>(cr, cg, cb);
}

fn sampleWaterSurfH(tankX: f32, tankZ: f32) -> f32 {
  let ix = u32(clamp(i32(tankX * INV_H), 0, i32(NX) - 1));
  let iz = u32(clamp(i32(tankZ * INV_H), 0, i32(NZ) - 1));
  return surfHeight[iz * NX + ix];
}

struct BgOut { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex
fn vsBackdrop(@builtin(vertex_index) vid: u32) -> BgOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var out: BgOut;
  out.pos = vec4<f32>(p[vid], 0.99999, 1.0);
  out.uv = vec2<f32>(p[vid].x * 0.5 + 0.5, 0.5 - p[vid].y * 0.5);
  return out;
}

@fragment
fn fsBackdrop(in: BgOut) -> @location(0) vec4<f32> {
  let ndc = vec4<f32>(in.uv.x * 2.0 - 1.0, 1.0 - in.uv.y * 2.0, 1.0, 1.0);
  let wp = frame.invViewProj * ndc;
  let rayDir = normalize(wp.xyz / wp.w - frame.camPos.xyz);
  return vec4<f32>(evalStudioBackdrop(rayDir, in.uv), 1.0);
}

struct MeshOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNorm: vec3<f32>,
  @location(2) localPos: vec3<f32>,
  @location(3) @interpolate(flat) matId: u32,
};

@vertex
fn vsBench(@location(0) pos: vec3<f32>, @location(1) norm: vec3<f32>) -> MeshOut {
  var out: MeshOut;
  out.pos = frame.viewProj * vec4<f32>(pos, 1.0);
  out.worldPos = pos; out.worldNorm = norm; out.localPos = pos; out.matId = 0u;
  return out;
}

@vertex
fn vsFrameMetal(@location(0) pos: vec3<f32>, @location(1) norm: vec3<f32>) -> MeshOut {
  var out: MeshOut;
  out.pos = frame.viewProj * vec4<f32>(pos, 1.0);
  out.worldPos = pos; out.worldNorm = norm; out.localPos = pos; out.matId = 1u;
  return out;
}

@vertex
fn vsTerrain(@location(0) pos: vec3<f32>, @location(1) norm: vec3<f32>) -> MeshOut {
  var out: MeshOut;
  out.pos = frame.viewProj * vec4<f32>(pos, 1.0);
  out.worldPos = pos; out.worldNorm = norm; out.localPos = pos - frame.tankOffset.xyz; out.matId = 2u;
  return out;
}

@vertex
fn vsPaddleBoard(@location(0) pos: vec3<f32>, @location(1) norm: vec3<f32>) -> MeshOut {
  let wp = pos + vec3<f32>(frame.tankOffset.x + frame.tankOffset.w, 0.0, 0.0);
  var out: MeshOut;
  out.pos = frame.viewProj * vec4<f32>(wp, 1.0);
  out.worldPos = wp; out.worldNorm = norm; out.localPos = pos; out.matId = 3u;
  return out;
}

@vertex
fn vsPaddleRod(@location(0) pos: vec3<f32>, @location(1) norm: vec3<f32>) -> MeshOut {
  let wp = pos + vec3<f32>(frame.tankOffset.x + frame.tankOffset.w, 0.0, 0.0);
  var out: MeshOut;
  out.pos = frame.viewProj * vec4<f32>(wp, 1.0);
  out.worldPos = wp; out.worldNorm = norm; out.localPos = pos; out.matId = 4u;
  return out;
}

@fragment
fn fsOpaque(in: MeshOut) -> @location(0) vec4<f32> {
  let N = normalize(in.worldNorm);
  let V = normalize(frame.camPos.xyz - in.worldPos);
  let lightPos = frame.lightViewProj * vec4<f32>(in.worldPos + N * 0.008, 1.0);
  let shadow = sampleShadowPCF(shadowMap, shadowSamp, lightPos, 0.0020);

  if (in.matId == 0u) {
    // Unified Honed Architectural Slate-Limestone Studio Bench (exact visual twin of Scene 1!)
    let n1 = valueNoise3D(in.worldPos * 5.5);
    let n2 = valueNoise3D(in.worldPos * 24.0);
    let speck = smoothstep(0.75, 0.88, valueNoise3D(in.worldPos * 58.0));
    var albedo = vec3<f32>(0.185, 0.198, 0.220) * (0.93 + 0.10 * n1 + 0.04 * n2) - vec3<f32>(0.022) * speck;
    if (N.y > 0.8) {
      let gx = abs(fract(in.worldPos.x * 2.0 + 0.5) - 0.5) * 2.0;
      let gz = abs(fract(in.worldPos.z * 2.0 + 0.5) - 0.5) * 2.0;
      let grid = 1.0 - smoothstep(0.011, 0.025, min(gx, gz));
      albedo = mix(albedo, vec3<f32>(0.34, 0.39, 0.46), grid * 0.36);
    }
    let col = evalStudioPBR(N, V, albedo, 0.03, 0.56, shadow, 1.0);
    return vec4<f32>(col, 1.0);
  }

  if (in.matId == 1u) {
    // Machined dark-anodized brushed aluminum tank cradle & external actuator frame
    let br = valueNoise3D(in.worldPos * vec3<f32>(8.0, 44.0, 8.0));
    let albedo = vec3<f32>(0.22, 0.25, 0.30) * (0.90 + 0.14 * br);
    return vec4<f32>(evalStudioPBR(N, V, albedo, 0.86, 0.26, shadow, 1.0), 1.0);
  }

  if (in.matId == 3u) {
    // Precision Ribbed Slate-Aluminum Mechanical Wavemaker Board with Waterline Calibration Stripe
    let rib = smoothstep(0.44, 0.56, sin(in.localPos.y * 28.0) * 0.5 + 0.5);
    let stripe = 1.0 - smoothstep(0.032, 0.058, abs(in.localPos.y - 1.00));
    var albedo = mix(vec3<f32>(0.22, 0.26, 0.31), vec3<f32>(0.36, 0.41, 0.47), rib);
    albedo = mix(albedo, vec3<f32>(0.94, 0.42, 0.14), stripe * 0.90);
    let col = evalStudioPBR(N, V, albedo, 0.80, 0.28, shadow, 1.0);
    return vec4<f32>(col, 1.0);
  }

  if (in.matId == 4u) {
    // Gleaming Chrome Hydraulic Actuator Push-Rods
    let col = evalStudioPBR(N, V, vec3<f32>(0.86, 0.89, 0.93), 0.96, 0.11, shadow, 1.0);
    return vec4<f32>(col, 1.0);
  }

  // matId == 2u: Sculpted Underwater Travertine / Coastal Sandstone Reef Terrain + LIVE CHROMATIC CAUSTICS!
  let tp = in.localPos;
  let n1 = valueNoise3D(tp * 5.2);
  let n2 = valueNoise3D(tp * 22.0);
  let contour = 1.0 - smoothstep(0.028, 0.075, abs(fract(tp.y * 8.0) - 0.5) * 2.0);
  // Calibrated mid-tone travertine sandstone so dancing bright underwater caustics pop dramatically!
  let sandLow = vec3<f32>(0.40, 0.42, 0.43);
  let rockHigh = vec3<f32>(0.29, 0.33, 0.37);
  var albedo = mix(sandLow, rockHigh, smoothstep(0.06, 0.50, tp.y)) * (0.92 + 0.12 * n1 + 0.05 * n2);
  albedo = mix(albedo, vec3<f32>(0.22, 0.26, 0.31), contour * 0.26 * smoothstep(0.03, 0.10, tp.y));

  // Crisp subtle meter ticks along tank bed
  let xTick = (1.0 - smoothstep(0.010, 0.022, abs(fract(tp.x) - 0.5) * 2.0)) * smoothstep(0.16, 0.04, tp.y);
  albedo = mix(albedo, vec3<f32>(0.52, 0.58, 0.64), xTick * 0.32);

  var col = evalStudioPBR(N, V, albedo, 0.02, 0.68, shadow, 1.0);

  // Project live 3D-surface-derived ray-traced prismatic underwater caustics onto submerged tank bed & reef!
  let surfH = sampleWaterSurfH(tp.x, tp.z);
  let isUnderwater = smoothstep(tp.y - 0.02, tp.y + 0.08, surfH);
  if (isUnderwater > 0.01 && tp.x > frame.tankOffset.w + 0.02) {
    let cRGB = clamp(sampleChromaticCaustic(tp.x, tp.z), vec3<f32>(0.0), vec3<f32>(3.8));
    let cAvg = (cRGB.r + cRGB.g + cRGB.b) * 0.3333;
    // Deep caustic troughs + dazzling focused sun ribbons with subtle optical RGB prism shimmer!
    let darkMod = mix(0.62, 1.0, smoothstep(0.22, 0.95, cAvg));
    let brightRGB = max(vec3<f32>(0.0), cRGB - vec3<f32>(0.78)) * 0.88;
    let sunTint = vec3<f32>(0.76, 0.98, 1.08);
    let caustCol = brightRGB * sunTint * max(dot(N, KEY_DIR), 0.18) * (0.28 + 0.72 * shadow);
    col = col * mix(1.0, darkMod, isUnderwater) + caustCol * isUnderwater;
  }

  return vec4<f32>(col, 1.0);
}

// --- 32 Same-Size Multi-Density Rigid Spheres (4 vivid distinct studio groups + rolling bands + chromatic underwater caustics!) ---
struct SphereOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNorm: vec3<f32>,
  @location(2) localPos: vec3<f32>,
  @location(3) tankPos: vec3<f32>,
  @location(4) @interpolate(flat) groupId: u32,
  @location(5) fSub: f32,
};

@vertex
fn vsSphere(
  @location(0) pos: vec3<f32>,
  @location(1) norm: vec3<f32>,
  @builtin(instance_index) inst: u32
) -> SphereOut {
  let sp = spheres[inst];
  let rp = rotateByQuat(pos * sp.posRad.w, sp.quat);
  let rn = normalize(rotateByQuat(norm, sp.quat));
  let tp = rp + sp.posRad.xyz;
  let wp = tp + frame.tankOffset.xyz;
  var out: SphereOut;
  out.pos = frame.viewProj * vec4<f32>(wp, 1.0);
  out.worldPos = wp; out.worldNorm = rn; out.localPos = pos; out.tankPos = tp;
  out.groupId = u32(clamp(sp.velGroup.w + 0.5, 0.0, 3.0));
  out.fSub = sp.angSub.w;
  return out;
}

@fragment
fn fsSphere(in: SphereOut) -> @location(0) vec4<f32> {
  let N = normalize(in.worldNorm);
  let V = normalize(frame.camPos.xyz - in.worldPos);
  let lp = normalize(in.localPos);
  let lightPos = frame.lightViewProj * vec4<f32>(in.worldPos + N * 0.008, 1.0);
  let shadow = sampleShadowPCF(shadowMap, shadowSamp, lightPos, 0.0022);

  let eqBand = 1.0 - smoothstep(0.052, 0.088, abs(lp.y));
  let merBand = (1.0 - smoothstep(0.045, 0.078, abs(lp.x))) * smoothstep(0.20, 0.40, abs(lp.y));
  let stripe = clamp(eqBand + merBand * 0.85, 0.0, 1.0);

  var baseCol = vec3<f32>(0.96, 0.24, 0.12);
  var stripeCol = vec3<f32>(0.98, 0.96, 0.92);
  var metallic = 0.06;
  var rough = 0.22;

  if (in.groupId == 0u) {
    // Group 0: Low Density (0.35) — Vivid Coral-Vermilion Floater
    baseCol = vec3<f32>(0.96, 0.21, 0.10);
    stripeCol = vec3<f32>(0.99, 0.96, 0.92);
    rough = 0.24;
  } else if (in.groupId == 1u) {
    // Group 1: Light Buoyant (0.72) — Radiant Sunburst Gold-Amber
    baseCol = vec3<f32>(0.96, 0.70, 0.05);
    stripeCol = vec3<f32>(0.18, 0.15, 0.11);
    rough = 0.20;
  } else if (in.groupId == 2u) {
    // Group 2: Neutral Buoyancy (1.00) — Vivid Electric Cobalt-Sapphire
    baseCol = vec3<f32>(0.14, 0.38, 0.96);
    stripeCol = vec3<f32>(0.92, 0.97, 1.0);
    rough = 0.18;
  } else {
    // Group 3: High Density (2.40) — Machined Obsidian-Slate Metallic with Gleaming Burnished Copper Band
    baseCol = vec3<f32>(0.12, 0.14, 0.18);
    stripeCol = vec3<f32>(0.94, 0.62, 0.28);
    metallic = 0.76;
    rough = 0.22;
  }

  let albedo = mix(baseCol, stripeCol, stripe);
  let finMetal = select(metallic, 0.90, in.groupId == 3u && stripe > 0.5);
  var col = evalStudioPBR(N, V, albedo, finMetal, rough, shadow, 1.0);

  // Live chromatic underwater caustics dancing across submerged spheres!
  let surfH = sampleWaterSurfH(in.tankPos.x, in.tankPos.z);
  let under = smoothstep(in.tankPos.y - 0.02, in.tankPos.y + 0.06, surfH);
  if (under > 0.01) {
    let cRGB = clamp(sampleChromaticCaustic(in.tankPos.x, in.tankPos.z), vec3<f32>(0.0), vec3<f32>(3.6));
    let boost = max(vec3<f32>(0.0), cRGB - vec3<f32>(0.82)) * 0.62 * max(dot(N, KEY_DIR), 0.0);
    col += boost * vec3<f32>(0.74, 0.96, 1.06) * under;
  }

  return vec4<f32>(col, 1.0);
}
`;

  // Shader 3: Fine-Grained Screen-Space Fluid Particle Splatting (Depth + Foam + Optical Thickness for 5cm APIC/FLIP grid!)
  const S2_FLUID_SPLAT_WGSL = /* wgsl */ `
${SCENE2_DOMAIN_WGSL}
${FLUID_STRUCTS_WGSL}
${SCENE2_FRAME_UNIFORM_WGSL}

@group(0) @binding(0) var<uniform> frame: Frame2Uniforms;
@group(0) @binding(1) var<storage, read> particles: array<FluidParticle>;
@group(0) @binding(2) var bgDepthTex: texture_depth_2d;

struct SplatOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) localUV: vec2<f32>,
  @location(1) viewCenter: vec3<f32>,
  @location(2) radFoam: vec2<f32>,
};

const QUAD_OFFS = array<vec2<f32>, 6>(
  vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0),
  vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, 1.0), vec2<f32>(-1.0, 1.0)
);

fn splatVert(vid: u32, inst: u32, baseRadius: f32, isDepthPass: bool) -> SplatOut {
  let pt = particles[inst];
  var out: SplatOut;
  if (pt.vel.w < 0.5) {
    out.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    out.localUV = vec2<f32>(0.0);
    out.viewCenter = vec3<f32>(0.0);
    out.radFoam = vec2<f32>(0.0);
    return out;
  }
  // Density-adaptive particle splat radius: bulk liquid stays solid & seamless while isolated
  // airborne splash droplets shrink cleanly into crisp fine glistening water beads (ZERO big white snowballs!)
  let dens = pt.c0.w;
  let radius = select(
    baseRadius * mix(0.45, 1.0, smoothstep(0.18, 1.6, dens)),
    mix(0.015, baseRadius, smoothstep(0.20, 1.55, dens)),
    isDepthPass
  );
  let wp = pt.pos.xyz + frame.tankOffset.xyz;
  let vp = (frame.view * vec4<f32>(wp, 1.0)).xyz;
  let q = QUAD_OFFS[vid];
  let cornerView = vp + vec3<f32>(q * radius, 0.0);
  out.pos = frame.proj * vec4<f32>(cornerView, 1.0);
  out.localUV = q;
  out.viewCenter = vp;
  // Suppress foam tint on tiny isolated airborne beads so splash droplets stay translucent crystal water!
  let foamOut = pt.pos.w * smoothstep(0.35, 1.65, dens);
  out.radFoam = vec2<f32>(radius, foamOut);
  return out;
}

@vertex
fn vsDepth(@builtin(vertex_index) vid: u32, @builtin(instance_index) inst: u32) -> SplatOut {
  return splatVert(vid, inst, 0.048, true);
}

@vertex
fn vsThick(@builtin(vertex_index) vid: u32, @builtin(instance_index) inst: u32) -> SplatOut {
  return splatVert(vid, inst, 0.058, false);
}

struct DepthFragOut {
  @builtin(frag_depth) fragDepth: f32,
  @location(0) linDepth: vec4<f32>,
  @location(1) foam: vec4<f32>,
};

@fragment
fn fsDepth(in: SplatOut) -> DepthFragOut {
  let r2 = dot(in.localUV, in.localUV);
  if (r2 > 1.0) { discard; }
  let zOff = sqrt(1.0 - r2) * in.radFoam.x;
  let sphereView = vec3<f32>(in.viewCenter.xy + in.localUV * in.radFoam.x, in.viewCenter.z + zOff);
  let clip = frame.proj * vec4<f32>(sphereView, 1.0);
  let ndcZ = clip.z / clip.w;
  if (ndcZ < 0.0 || ndcZ > 1.0) { discard; }

  let px = vec2<i32>(in.pos.xy);
  let bgZ = textureLoad(bgDepthTex, px, 0);
  if (ndcZ >= bgZ) { discard; }

  var out: DepthFragOut;
  out.fragDepth = ndcZ;
  out.linDepth = vec4<f32>(-sphereView.z, 0.0, 0.0, 1.0);
  out.foam = vec4<f32>(in.radFoam.y, 0.0, 0.0, 1.0);
  return out;
}

@fragment
fn fsThick(in: SplatOut) -> @location(0) vec4<f32> {
  let r2 = dot(in.localUV, in.localUV);
  if (r2 > 1.0) { discard; }
  let sphereView = vec3<f32>(in.viewCenter.xy + in.localUV * in.radFoam.x, in.viewCenter.z);
  let clip = frame.proj * vec4<f32>(sphereView, 1.0);
  let ndcZ = clip.z / clip.w;
  let px = vec2<i32>(in.pos.xy);
  let bgZ = textureLoad(bgDepthTex, px, 0);
  if (ndcZ >= bgZ) { discard; }
  let w = (1.0 - r2);
  return vec4<f32>(w * w * 0.036, 0.0, 0.0, 1.0);
}
`;

  // Shader 4: 4K-Capable Separable Narrow-Range Bilateral Depth Filter (Truong & Yuksel 2018)
  const S2_FILTER_AND_COMPOSITE_WGSL = /* wgsl */ `
${COMMON_STUDIO_WGSL}
${SCENE2_DOMAIN_WGSL}
${SCENE2_FRAME_UNIFORM_WGSL}

@group(0) @binding(0) var<uniform> frame: Frame2Uniforms;
@group(0) @binding(1) var depthInTex: texture_2d<f32>;

struct VOut { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex
fn vsFull(@builtin(vertex_index) vid: u32) -> VOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var out: VOut;
  out.pos = vec4<f32>(p[vid], 0.0, 1.0);
  out.uv = vec2<f32>(p[vid].x * 0.5 + 0.5, 0.5 - p[vid].y * 0.5);
  return out;
}

@fragment
fn fsNarrowRangeFilter(in: VOut) -> @location(0) vec4<f32> {
  let dims = vec2<i32>(i32(frame.screenSize.x), i32(frame.screenSize.y));
  let p = vec2<i32>(in.pos.xy);
  let dC = textureLoad(depthInTex, p, 0).r;
  if (dC > 500.0) { return vec4<f32>(dC, 0.0, 0.0, 1.0); }

  let dir = vec2<i32>(i32(round(frame.filterParams.x)), i32(round(frame.filterParams.y)));
  let rad = i32(clamp(frame.filterParams.z, 2.0, 24.0));
  let sigmaS = f32(rad) * 0.54;
  let inv2SS = 1.0 / (2.0 * sigmaS * sigmaS);

  let thresh = 0.080 + 0.010 * dC;
  var lower = dC - thresh;
  var upper = dC + thresh;
  var sum = dC;
  var wSum = 1.0;

  for (var k = 1; k <= 24; k++) {
    if (k > rad) { break; }
    let wS = exp(-f32(k * k) * inv2SS);

    let p1 = clamp(p + dir * k, vec2<i32>(0), dims - vec2<i32>(1));
    let d1 = textureLoad(depthInTex, p1, 0).r;
    if (d1 < 500.0) {
      if (d1 >= lower && d1 <= upper) {
        sum += d1 * wS;
        wSum += wS;
        upper = max(upper, d1 + thresh * 0.35);
        lower = min(lower, d1 - thresh * 0.35);
      } else if (d1 > upper && d1 < dC + thresh * 2.4) {
        sum += upper * wS * 0.35;
        wSum += wS * 0.35;
      }
    }

    let p2 = clamp(p - dir * k, vec2<i32>(0), dims - vec2<i32>(1));
    let d2 = textureLoad(depthInTex, p2, 0).r;
    if (d2 < 500.0) {
      if (d2 >= lower && d2 <= upper) {
        sum += d2 * wS;
        wSum += wS;
        upper = max(upper, d2 + thresh * 0.35);
        lower = min(lower, d2 - thresh * 0.35);
      } else if (d2 > upper && d2 < dC + thresh * 2.4) {
        sum += upper * wS * 0.35;
        wSum += wS * 0.35;
      }
    }
  }

  return vec4<f32>(sum / wSum, 0.0, 0.0, 1.0);
}
`;

  // Shader 5: Crystal-Clear Optical Water Composite with FLAT-GLASS INTERFACE NORMAL FIX!
  // Eliminates all bumpy particle-refraction distortion through flat glass walls while keeping 100% rich
  // wave refraction, sky reflections & sun-glints on the undulating 3D free water surface!
  const S2_WATER_COMPOSITE_WGSL = /* wgsl */ `
${COMMON_STUDIO_WGSL}
${SCENE2_DOMAIN_WGSL}
${SCENE2_FRAME_UNIFORM_WGSL}

@group(0) @binding(0) var<uniform> frame: Frame2Uniforms;
@group(0) @binding(1) var bgColorTex: texture_2d<f32>;
@group(0) @binding(2) var bgDepthTex: texture_depth_2d;
@group(0) @binding(3) var fluidDepthTex: texture_2d<f32>;
@group(0) @binding(4) var fluidThickTex: texture_2d<f32>;
@group(0) @binding(5) var fluidFoamTex: texture_2d<f32>;
@group(0) @binding(6) var linSamp: sampler;
@group(0) @binding(7) var shadowMap: texture_depth_2d;
@group(0) @binding(8) var shadowSamp: sampler_comparison;
@group(0) @binding(9) var<storage, read> surfHeight: array<f32>;

struct VOut { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex
fn vsFull(@builtin(vertex_index) vid: u32) -> VOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var out: VOut;
  out.pos = vec4<f32>(p[vid], 0.0, 1.0);
  out.uv = vec2<f32>(p[vid].x * 0.5 + 0.5, 0.5 - p[vid].y * 0.5);
  return out;
}

fn viewPosFromLinearDepth(uv: vec2<f32>, linD: f32) -> vec3<f32> {
  let ndc = vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0, 1.0);
  let ray = frame.invProj * ndc;
  let dir = ray.xyz / ray.w;
  return dir * (linD / max(-dir.z, 1e-4));
}

fn sampleSurfHBilinear(tx: f32, tz: f32) -> f32 {
  let safeX = clamp(tx, CELL_H * 1.5, TANK_L - CELL_H * 1.5);
  let safeZ = clamp(tz, CELL_H * 1.5, TANK_W - CELL_H * 1.5);
  let fx = clamp(safeX * INV_H - 0.5, 1.0, f32(NX) - 2.001);
  let fz = clamp(safeZ * INV_H - 0.5, 1.0, f32(NZ) - 2.001);
  let x0 = u32(floor(fx)); let z0 = u32(floor(fz));
  let x1 = min(x0 + 1u, NX - 2u); let z1 = min(z0 + 1u, NZ - 2u);
  let ux = fx - f32(x0); let uz = fz - f32(z0);
  let h00 = max(surfHeight[z0 * NX + x0], 0.0);
  let h10 = max(surfHeight[z0 * NX + x1], 0.0);
  let h01 = max(surfHeight[z1 * NX + x0], 0.0);
  let h11 = max(surfHeight[z1 * NX + x1], 0.0);
  return mix(mix(h00, h10, ux), mix(h01, h11, ux), uz);
}

@fragment
fn fsWaterComposite(in: VOut) -> @location(0) vec4<f32> {
  let dims = vec2<i32>(i32(frame.screenSize.x), i32(frame.screenSize.y));
  let px = vec2<i32>(in.pos.xy);
  let bgBase = textureSampleLevel(bgColorTex, linSamp, in.uv, 0.0).rgb;

  let dC = textureLoad(fluidDepthTex, px, 0).r;
  if (dC > 500.0) {
    return vec4<f32>(bgBase, 1.0);
  }

  let vpC = viewPosFromLinearDepth(in.uv, dC);
  let texel = frame.screenSize.zw;

  // Edge-aware finite differences for crisp 3D free-surface wave normals
  let dR = textureLoad(fluidDepthTex, clamp(px + vec2<i32>(1, 0), vec2<i32>(0), dims - 1), 0).r;
  let dL = textureLoad(fluidDepthTex, clamp(px - vec2<i32>(1, 0), vec2<i32>(0), dims - 1), 0).r;
  let dU = textureLoad(fluidDepthTex, clamp(px - vec2<i32>(0, 1), vec2<i32>(0), dims - 1), 0).r;
  let dD = textureLoad(fluidDepthTex, clamp(px + vec2<i32>(0, 1), vec2<i32>(0), dims - 1), 0).r;

  var ddx = vec3<f32>(1.0, 0.0, 0.0);
  let diffR = abs(dR - dC); let diffL = abs(dL - dC);
  if (diffR < diffL && dR < 500.0 && diffR < 0.14) {
    ddx = viewPosFromLinearDepth(in.uv + vec2<f32>(texel.x, 0.0), dR) - vpC;
  } else if (dL < 500.0 && diffL < 0.14) {
    ddx = vpC - viewPosFromLinearDepth(in.uv - vec2<f32>(texel.x, 0.0), dL);
  } else {
    ddx = viewPosFromLinearDepth(in.uv + vec2<f32>(texel.x, 0.0), dC) - vpC;
  }

  var ddy = vec3<f32>(0.0, 1.0, 0.0);
  let diffU = abs(dU - dC); let diffD = abs(dD - dC);
  if (diffU < diffD && dU < 500.0 && diffU < 0.14) {
    ddy = viewPosFromLinearDepth(in.uv - vec2<f32>(0.0, texel.y), dU) - vpC;
  } else if (dD < 500.0 && diffD < 0.14) {
    ddy = vpC - viewPosFromLinearDepth(in.uv + vec2<f32>(0.0, texel.y), dD);
  } else {
    ddy = viewPosFromLinearDepth(in.uv - vec2<f32>(0.0, texel.y), dC) - vpC;
  }

  var viewN = cross(ddx, ddy);
  if (length(viewN) < 1e-7) { viewN = vec3<f32>(0.0, 0.0, 1.0); }
  else { viewN = normalize(viewN); }
  if (viewN.z < 0.0) { viewN = -viewN; }

  let worldPos = (frame.invView * vec4<f32>(vpC, 1.0)).xyz;
  let rawWorldN = normalize((frame.invView * vec4<f32>(viewN, 0.0)).xyz);
  var worldN = rawWorldN;
  let tankPos = worldPos - frame.tankOffset.xyz;

  // --- OPTICAL FLAT-GLASS INTERFACE NORMAL FIX ---
  // Water pressing against the flat transparent glass walls conforms to an optically flat plane!
  // Blending to the exact flat glass normal strictly below the 3D free water surface completely eliminates
  // lumpy particle-refraction warping of underwater spheres, reef & paddle while keeping 100% rich 3D
  // wave refraction & specular glints on the free air-water surface (waves, splash crowns, crests, droplets)!
  let localSurfH = sampleSurfHBilinear(tankPos.x, tankPos.z) + 0.025;
  let belowFreeSurf = select(0.0, smoothstep(localSurfH - 0.005, localSurfH - 0.055, tankPos.y), localSurfH > 0.08);

  let frontWall = smoothstep(TANK_W - 0.135, TANK_W - 0.068, tankPos.z) * smoothstep(0.18, 0.52, rawWorldN.z);
  let backWall  = smoothstep(0.135, 0.068, tankPos.z) * smoothstep(0.18, 0.52, -rawWorldN.z);
  let rightWall = smoothstep(TANK_L - 0.135, TANK_L - 0.068, tankPos.x) * smoothstep(0.18, 0.52, rawWorldN.x);
  let flatGlassMask = clamp(max(max(frontWall, backWall), rightWall) * belowFreeSurf, 0.0, 1.0);

  var wallNormal = vec3<f32>(0.0, 0.0, 1.0);
  if (backWall > frontWall && backWall > rightWall) { wallNormal = vec3<f32>(0.0, 0.0, -1.0); }
  else if (rightWall > frontWall && rightWall > backWall) { wallNormal = vec3<f32>(1.0, 0.0, 0.0); }

  worldN = normalize(mix(worldN, wallNormal, flatGlassMask));
  let smoothViewN = normalize((frame.view * vec4<f32>(worldN, 0.0)).xyz);

  let V = normalize(frame.camPos.xyz - worldPos);
  let NdotV = max(dot(worldN, V), 0.001);

  // Smooth optical thickness sampling
  let thick = 0.25 * (
    textureSampleLevel(fluidThickTex, linSamp, in.uv + vec2<f32>(texel.x * 2.0, 0.0), 0.0).r +
    textureSampleLevel(fluidThickTex, linSamp, in.uv - vec2<f32>(texel.x * 2.0, 0.0), 0.0).r +
    textureSampleLevel(fluidThickTex, linSamp, in.uv + vec2<f32>(0.0, texel.y * 2.0), 0.0).r +
    textureSampleLevel(fluidThickTex, linSamp, in.uv - vec2<f32>(0.0, texel.y * 2.0), 0.0).r
  );

  // Smooth 9-tap lacy blur of fluidFoamTex -> silky photographic sea-foam lace on crests & wall slaps
  var foamSum = 0.0;
  for (var fy = -1; fy <= 1; fy++) {
    for (var fx = -1; fx <= 1; fx++) {
      foamSum += textureSampleLevel(fluidFoamTex, linSamp, in.uv + vec2<f32>(f32(fx), f32(fy)) * texel * 4.0, 0.0).r;
    }
  }
  let foamAmt = clamp(foamSum / 9.0, 0.0, 1.0);

  // Screen-space optical water refraction:
  // Crystal sharp (near-zero distortion) through flat glass wall, rich undulating wave refraction on 3D free water surface!
  let wallSafe = smoothstep(0.04, 0.18, tankPos.y) * smoothstep(0.04, 0.18, TANK_L - tankPos.x);
  let freeSurfRefr = 0.030 * clamp(thick * 0.55 + 0.22, 0.0, 1.0) * (0.28 + 0.72 * wallSafe);
  let refrStrength = mix(freeSurfRefr, 0.0018, flatGlassMask);
  let refrUV = clamp(in.uv + vec2<f32>(-smoothViewN.x, smoothViewN.y) * refrStrength, vec2<f32>(0.002), vec2<f32>(0.998));
  let refrPx = clamp(vec2<i32>(refrUV * frame.screenSize.xy), vec2<i32>(0), dims - 1);
  let refrBgZ = textureLoad(bgDepthTex, refrPx, 0);
  let clipC = frame.proj * vec4<f32>(vpC, 1.0);
  let waterNdcZ = clipC.z / clipC.w;
  let safeUV = select(in.uv, refrUV, refrBgZ >= waterNdcZ - 0.001);
  let refrCol = textureSampleLevel(bgColorTex, linSamp, safeUV, 0.0).rgb;

  // Crystal-clear architectural laboratory water Beer-Lambert optical tint (subtle aquamarine clarity, keeps all 4 sphere colors vivid!)
  let sigmaWater = vec3<f32>(0.46, 0.14, 0.085);
  let optD = clamp(thick * 0.58, 0.04, 2.3);
  let transmit = exp(-sigmaWater * optD);
  let waterScatter = vec3<f32>(0.025, 0.145, 0.205) * (1.0 - exp(-optD * 0.72)) * 0.55;

  // Schlick Fresnel (IOR = 1.333 -> F0 = 0.02): crisp mirror sky reflection on undulating free surface, crystal clarity through flat glass wall!
  let topSurf = smoothstep(0.28, 0.82, worldN.y);
  let rawFresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 4.6);
  // Keep flat front glass pane super clear so underwater spheres are never obscured by reflection glare
  let fresnel = clamp(rawFresnel * mix(0.88 + 0.28 * topSurf, 0.16, flatGlassMask), 0.0, 0.92);
  let R = reflect(-V, worldN);
  let envRefl = sampleStudioEnv(R, 0.018);

  // Crisp studio key & rim sun glints on curling wave crests, splash crowns & surface ripples
  let lightPos = frame.lightViewProj * vec4<f32>(worldPos + worldN * 0.01, 1.0);
  let shadow = sampleShadowPCF(shadowMap, shadowSamp, lightPos, 0.0025);
  let Hk = normalize(V + KEY_DIR);
  let Hr = normalize(V + RIM_DIR);
  let freeMask = 1.0 - flatGlassMask * 0.88;
  let specKey = pow(max(dot(worldN, Hk), 0.0), 360.0) * 3.2 * KEY_COL * (0.35 + 0.65 * shadow) * freeMask;
  let specBroad = pow(max(dot(worldN, Hk), 0.0), 48.0) * 0.18 * KEY_COL * (0.4 + 0.6 * shadow) * freeMask;
  let specRim = pow(max(dot(worldN, Hr), 0.0), 110.0) * 0.85 * RIM_COL * freeMask;

  // Translucent crystalline splash columns + lacy frothy whitewater cresting along breaking wave lips!
  let lacyN1 = valueNoise3D(worldPos * 15.0 + vec3<f32>(frame.filterParams.w * 0.40, 0.0, 0.0));
  let lacyN2 = valueNoise3D(worldPos * 36.0 - vec3<f32>(0.0, frame.filterParams.w * 0.28, 0.0));
  let lacy = lacyN1 * 0.60 + lacyN2 * 0.40;
  let bulkFoamGate = smoothstep(0.14, 0.52, thick);
  let surfFoam = smoothstep(0.28, 0.88, foamAmt * (0.48 + 0.88 * lacy)) * bulkFoamGate * (1.0 - flatGlassMask * 0.72);
  let foamCol = vec3<f32>(1.08, 1.14, 1.20) * (0.72 + 0.36 * max(dot(worldN, KEY_DIR), 0.15));

  var col = refrCol * transmit + waterScatter;
  col = mix(col, envRefl, clamp(fresnel * 0.90, 0.0, 0.90));
  col += specKey + specBroad + specRim;
  col = mix(col, foamCol, surfFoam * 0.56);

  // Subtle geometric 3D contact meniscus rim where the top free surface meets the front glass pane (ZERO grid artifacts!)
  let nearFront = smoothstep(TANK_W - 0.12, TANK_W - 0.045, tankPos.z);
  let meniscusEdge = smoothstep(0.22, 0.70, rawWorldN.y) * smoothstep(0.16, 0.62, rawWorldN.z);
  col += vec3<f32>(0.55, 0.85, 0.96) * nearFront * meniscusEdge * 0.26;

  return vec4<f32>(col, 1.0);
}
`;

  // Shader 6: Multi-Scale Velocity-Stretched Spray, Lacy Whitewater Foam & Sparkling Refractive Underwater Bubbles!
  const S2_DIFFUSE_WGSL = /* wgsl */ `
${COMMON_STUDIO_WGSL}
${SCENE2_DOMAIN_WGSL}
${FLUID_STRUCTS_WGSL}
${SCENE2_FRAME_UNIFORM_WGSL}

@group(0) @binding(0) var<uniform> frame: Frame2Uniforms;
@group(0) @binding(1) var<storage, read> diffuse: array<DiffuseParticle>;
@group(0) @binding(2) var bgDepthTex: texture_depth_2d;
@group(0) @binding(3) var fluidDepthTex: texture_2d<f32>;

const QUAD_OFFS = array<vec2<f32>, 6>(
  vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0),
  vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, 1.0), vec2<f32>(-1.0, 1.0)
);

struct DiffOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) localUV: vec2<f32>,
  @location(1) viewDepth: f32,
  @location(2) clipDepth: f32,
  @location(3) lifeKind: vec3<f32>, // x = life, y = kind, z = seed
};

fn instRand(i: u32) -> f32 {
  var s = i * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return f32((w >> 22u) ^ w) / 4294967296.0;
}

@vertex
fn vsDiffuse(@builtin(vertex_index) vid: u32, @builtin(instance_index) inst: u32) -> DiffOut {
  let d = diffuse[inst];
  var out: DiffOut;
  let life = d.posLife.w;
  if (life <= 0.01) {
    out.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    out.localUV = vec2<f32>(0.0);
    out.viewDepth = 1000.0;
    out.clipDepth = 1.0;
    out.lifeKind = vec3<f32>(0.0);
    return out;
  }

  let kind = d.velType.w;
  let rnd = instRand(inst);
  let baseR = select(
    select(0.008 + rnd * 0.007, 0.016 + rnd * 0.018, kind > 0.5 && kind < 1.5),
    0.007 + rnd * 0.009,
    kind >= 1.5
  );
  let r = baseR * clamp(life * 0.9, 0.35, 1.15);

  let wp = d.posLife.xyz + frame.tankOffset.xyz;
  let vp = (frame.view * vec4<f32>(wp, 1.0)).xyz;
  let q = QUAD_OFFS[vid];

  // Subtle motion-streak stretch on fast airborne spray droplets (kind < 0.5)!
  var offset2 = q * r;
  if (kind < 0.5) {
    let viewVel = (frame.view * vec4<f32>(d.velType.xyz, 0.0)).xy;
    let spd = length(viewVel);
    if (spd > 0.4) {
      let dir = viewVel / spd;
      let perp = vec2<f32>(-dir.y, dir.x);
      let stretch = clamp(1.0 + spd * 0.22, 1.0, 2.2);
      offset2 = dir * (q.y * r * stretch) + perp * (q.x * r * 0.85);
    }
  }

  let corner = vp + vec3<f32>(offset2, 0.0);
  let clip = frame.proj * vec4<f32>(corner, 1.0);

  out.pos = clip;
  out.localUV = q;
  out.viewDepth = -vp.z;
  out.clipDepth = clip.z / clip.w;
  out.lifeKind = vec3<f32>(life, kind, rnd);
  return out;
}

@fragment
fn fsDiffuse(in: DiffOut) -> @location(0) vec4<f32> {
  let r2 = dot(in.localUV, in.localUV);
  if (r2 > 1.0) { discard; }

  let px = vec2<i32>(in.pos.xy);
  let bgZ = textureLoad(bgDepthTex, px, 0);
  if (in.clipDepth >= bgZ) { discard; }

  let life = in.lifeKind.x;
  let kind = in.lifeKind.y;
  let seed = in.lifeKind.z;
  let fade = clamp(life * 1.15, 0.0, 1.0);
  let r = sqrt(r2);

  if (kind < 0.5) {
    // 0: Airborne glistening water spray droplet (crisp sunlit bead gleaming against dark gallery!)
    let spec = pow(clamp(1.0 - length(in.localUV - vec2<f32>(-0.26, 0.30)) * 1.7, 0.0, 1.0), 3.0);
    let col = mix(vec3<f32>(0.92, 1.02, 1.10), vec3<f32>(2.4, 2.5, 2.6), spec);
    let alpha = pow(1.0 - r2, 1.35) * 0.82 * fade;
    return vec4<f32>(col, alpha);
  }

  if (kind < 1.5) {
    // 1: Organic wispy ocean whitewater foam lace (soft feathery aerated clusters, ZERO polka dots!)
    let waterLinD = textureLoad(fluidDepthTex, px, 0).r;
    if (in.viewDepth > waterLinD + 0.16) { discard; }
    let ang = seed * 6.283;
    let ca = cos(ang); let sa = sin(ang);
    let rotUV = vec2<f32>(ca * in.localUV.x - sa * in.localUV.y, sa * in.localUV.x + ca * in.localUV.y);
    let wisp = 0.60 + 0.40 * sin(rotUV.x * 5.2 + seed * 12.0) * cos(rotUV.y * 5.6 - seed * 9.0);
    let soft = pow(max(0.0, 1.0 - r), 2.2) * wisp;
    let col = vec3<f32>(1.10, 1.17, 1.24);
    let alpha = clamp(soft * 0.34 * fade, 0.0, 0.48);
    return vec4<f32>(col, alpha);
  }

  // 2: Sparkling refractive underwater air bubble (bright silvery-cyan rim + jewel pinpoint highlight!)
  let rim = smoothstep(0.40, 0.84, r) * (1.0 - smoothstep(0.84, 1.0, r));
  let glint = pow(clamp(1.0 - length(in.localUV - vec2<f32>(-0.30, 0.34)) * 2.3, 0.0, 1.0), 3.2);
  let col = vec3<f32>(0.82, 1.04, 1.18) * (0.42 + 0.95 * rim) + vec3<f32>(2.4, 2.5, 2.65) * glint;
  let alpha = clamp((0.16 + 0.60 * rim + 0.92 * glint) * (1.0 - r2 * 0.30) * fade, 0.0, 0.84);
  return vec4<f32>(col, alpha);
}
`;

  // Shader 7: Optical Low-Iron Glass Tank Panels + Bright Specular Chamfered Edges + Subtle Waterline Scale Ticks!
  const S2_GLASS_WGSL = /* wgsl */ `
${COMMON_STUDIO_WGSL}
${SCENE2_DOMAIN_WGSL}
${SCENE2_FRAME_UNIFORM_WGSL}

@group(0) @binding(0) var<uniform> frame: Frame2Uniforms;

struct GlassOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNorm: vec3<f32>,
  @location(2) @interpolate(flat) isEdge: u32,
};

@vertex
fn vsGlassPane(@location(0) pos: vec3<f32>, @location(1) norm: vec3<f32>) -> GlassOut {
  var out: GlassOut;
  out.pos = frame.viewProj * vec4<f32>(pos, 1.0);
  out.worldPos = pos; out.worldNorm = norm; out.isEdge = 0u;
  return out;
}

@vertex
fn vsGlassEdge(@location(0) pos: vec3<f32>, @location(1) norm: vec3<f32>) -> GlassOut {
  var out: GlassOut;
  out.pos = frame.viewProj * vec4<f32>(pos, 1.0);
  out.worldPos = pos; out.worldNorm = norm; out.isEdge = 1u;
  return out;
}

@fragment
fn fsGlass(in: GlassOut, @builtin(front_facing) frontFacing: bool) -> @location(0) vec4<f32> {
  let N = normalize(select(-in.worldNorm, in.worldNorm, frontFacing));
  let V = normalize(frame.camPos.xyz - in.worldPos);
  let NdotV = max(dot(N, V), 0.001);
  let R = reflect(-V, N);
  let env = sampleStudioEnv(R, 0.015);
  let Hk = normalize(V + KEY_DIR);
  let Hr = normalize(V + RIM_DIR);

  if (in.isEdge == 1u) {
    // Low-iron optical architectural glass chamfered edges: crisp emerald-aqua rim + razor-sharp studio specular gleam!
    let spec = pow(max(dot(N, Hk), 0.0), 110.0) * 3.4 * KEY_COL + pow(max(dot(N, Hr), 0.0), 72.0) * 1.8 * RIM_COL;
    let edgeTint = vec3<f32>(0.58, 0.88, 0.86);
    let col = mix(edgeTint * 0.72, env * 1.15, 0.48) + spec;
    return vec4<f32>(col, 0.80);
  }

  // Transparent optical glass panes: ultra-clear center so interior movement is NEVER blocked, crisp grazing Fresnel!
  let fresnel = 0.015 + 0.36 * pow(1.0 - NdotV, 4.6);
  let spec = pow(max(dot(N, Hk), 0.0), 320.0) * 1.05 * KEY_COL;
  var col = env * 0.78 + spec + vec3<f32>(0.02, 0.06, 0.07);
  var alpha = clamp(fresnel * 0.38 + length(spec) * 0.08, 0.012, 0.22);

  // Clean subtle laser-etched laboratory elevation scale on front-right glass edge (makes water-level rise & wave height legible!)
  let tp = in.worldPos - frame.tankOffset.xyz;
  if (N.z > 0.7 && tp.x > TANK_L - 0.24 && tp.x < TANK_L - 0.05 && tp.y > 0.18 && tp.y < 2.22) {
    let major = 1.0 - smoothstep(0.004, 0.010, abs(fract(tp.y * 2.0 + 0.5) - 0.5) * 2.0);
    let minor = 1.0 - smoothstep(0.004, 0.012, abs(fract(tp.y * 10.0 + 0.5) - 0.5) * 2.0);
    let inMajX = smoothstep(TANK_L - 0.20, TANK_L - 0.18, tp.x) * smoothstep(TANK_L - 0.06, TANK_L - 0.07, tp.x);
    let inMinX = smoothstep(TANK_L - 0.14, TANK_L - 0.12, tp.x) * smoothstep(TANK_L - 0.06, TANK_L - 0.07, tp.x);
    let stillLine = (1.0 - smoothstep(0.004, 0.010, abs(tp.y - 1.00))) * inMajX;
    let tick = clamp(major * inMajX * 0.65 + minor * inMinX * 0.35 + stillLine * 0.85, 0.0, 1.0);
    if (tick > 0.02) {
      let tickCol = mix(vec3<f32>(0.85, 0.94, 1.0), vec3<f32>(1.25, 0.72, 0.32), stillLine);
      col = mix(col, tickCol, tick);
      alpha = max(alpha, tick * 0.58);
    }
  }

  return vec4<f32>(col, alpha);
}
`;

  const S2_TONEMAP_WGSL = /* wgsl */ `
${COMMON_STUDIO_WGSL}

@group(0) @binding(0) var hdrTex: texture_2d<f32>;
@group(0) @binding(1) var linSamp: sampler;

struct VOut { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex
fn vsFull(@builtin(vertex_index) vid: u32) -> VOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var out: VOut;
  out.pos = vec4<f32>(p[vid], 0.0, 1.0);
  out.uv = vec2<f32>(p[vid].x * 0.5 + 0.5, 0.5 - p[vid].y * 0.5);
  return out;
}

@fragment
fn fsTonemap(in: VOut) -> @location(0) vec4<f32> {
  let hdr = textureSample(hdrTex, linSamp, in.uv).rgb;
  let mapped = acesTonemap(hdr * 1.08);
  return vec4<f32>(linearToSrgb(mapped), 1.0);
}
`;

  function mergeMeshes(list) {
    let vLen = 0, iLen = 0;
    for (const m of list) { vLen += m.vertices.length; iLen += m.indices.length; }
    const vertices = new Float32Array(vLen);
    const indices = new Uint32Array(iLen);
    let vOff = 0, iOff = 0, vBase = 0;
    for (const m of list) {
      vertices.set(m.vertices, vOff);
      for (let k = 0; k < m.indices.length; k++) indices[iOff + k] = m.indices[k] + vBase;
      vOff += m.vertices.length;
      iOff += m.indices.length;
      vBase += m.vertices.length / 8;
    }
    return { vertices, indices };
  }

  // Smooth analytical sculpted reef terrain matching terrainHeightJS(x, z) and flush with bottom water particles!
  function buildTerrainMesh(tankL, tankW, offX, offZ) {
    const segX = 130, segZ = 34;
    const verts = [];
    const inds = [];
    const th = App.terrainHeightJS;
    const eps = 0.025;
    const floorThick = 0.036; // Meets bottom water particles (CELL_H * 0.62 = 0.031) seamlessly!

    for (let iz = 0; iz <= segZ; iz++) {
      const z = (iz / segZ) * tankW;
      for (let ix = 0; ix <= segX; ix++) {
        const x = (ix / segX) * tankL;
        const y = th(x, z) + floorThick;
        const hx0 = th(Math.max(0, x - eps), z), hx1 = th(Math.min(tankL, x + eps), z);
        const hz0 = th(x, Math.max(0, z - eps)), hz1 = th(x, Math.min(tankW, z + eps));
        let nx = -(hx1 - hx0) / (2 * eps), ny = 1.0, nz = -(hz1 - hz0) / (2 * eps);
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        verts.push(x + offX, y, z + offZ, nx, ny, nz, ix / segX, iz / segZ);
      }
    }
    const stride = segX + 1;
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * stride + ix;
        const b = a + stride;
        inds.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }

    const addSkirt = (isFront) => {
      const z = isFront ? tankW : 0;
      const nz = isFront ? 1 : -1;
      const base = verts.length / 8;
      for (let ix = 0; ix <= segX; ix++) {
        const x = (ix / segX) * tankL;
        const yTop = th(x, z) + floorThick;
        verts.push(x + offX, 0.0, z + offZ, 0, 0, nz, ix / segX, 0);
        verts.push(x + offX, yTop, z + offZ, 0, 0, nz, ix / segX, 1);
      }
      for (let ix = 0; ix < segX; ix++) {
        const b = base + ix * 2;
        if (isFront) inds.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        else inds.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    };
    addSkirt(true);
    addSkirt(false);

    return { vertices: new Float32Array(verts), indices: new Uint32Array(inds) };
  }

  class Scene2Renderer {
    constructor(gpuCore, sim) {
      this.gpu = gpuCore;
      this.device = gpuCore.device;
      this.sim = sim;
      this.tankOffX = -sim.TANK_L * 0.5;
      this.tankOffZ = -sim.TANK_W * 0.5;

      this._createStaticMeshes();
      this._createBuffers();
      this._createPipelines();
      this._createScreenTargets(gpuCore.width, gpuCore.height);

      gpuCore.onResize((w, h) => this._createScreenTargets(w, h));
    }

    _createStaticMeshes() {
      const dev = this.device;
      const L = this.sim.TANK_L; // 6.50
      const H = this.sim.TANK_H; // 2.50
      const W = this.sim.TANK_W; // 1.70
      const ox = this.tankOffX;
      const oz = this.tankOffZ;

      this.benchMesh = uploadMesh(dev, createBoxMesh(8.8, 0.28, 3.6, 0, -0.14, 0));
      this.terrainMesh = uploadMesh(dev, buildTerrainMesh(L, W, ox, oz));

      const frameParts = [
        createBoxMesh(L + 0.14, 0.08, 0.08, 0, 0.025, oz - 0.04),
        createBoxMesh(L + 0.14, 0.08, 0.08, 0, 0.025, -oz + 0.04),
        createBoxMesh(0.08, 0.08, W + 0.04, ox - 0.04, 0.025, 0),
        createBoxMesh(0.08, 0.08, W + 0.04, -ox + 0.04, 0.025, 0),
        // External precision wavemaker actuator motor & guide brackets
        createBoxMesh(0.42, 0.48, 1.24, ox - 0.28, 1.15, 0),
        createBoxMesh(0.16, 2.38, 0.09, ox - 0.08, 1.20, -0.56),
        createBoxMesh(0.16, 2.38, 0.09, ox - 0.08, 1.20, 0.56),
        createBoxMesh(1.30, 0.052, 0.055, ox + 0.56, H + 0.04, oz - 0.025),
        createBoxMesh(1.30, 0.052, 0.055, ox + 0.56, H + 0.04, -oz + 0.025)
      ];
      this.frameMetalMesh = uploadMesh(dev, mergeMeshes(frameParts));

      const paddleParts = [
        createBoxMesh(0.062, H - 0.08, W - 0.055, -0.032, H * 0.5 + 0.02, 0),
        createBoxMesh(0.13, 0.068, W + 0.10, -0.04, H + 0.042, 0),
        createBoxMesh(0.13, 1.55, 0.055, -0.10, 1.15, -0.44),
        createBoxMesh(0.13, 1.55, 0.055, -0.10, 1.15, 0.44)
      ];
      this.paddleBoardMesh = uploadMesh(dev, mergeMeshes(paddleParts));

      const rod1 = createCylinderXMesh(0.038, 1.22, 20);
      const rod2 = createCylinderXMesh(0.038, 1.22, 20);
      for (let i = 0; i < rod1.vertices.length; i += 8) {
        rod1.vertices[i] -= 0.66; rod1.vertices[i + 1] += 1.15; rod1.vertices[i + 2] -= 0.44;
        rod2.vertices[i] -= 0.66; rod2.vertices[i + 1] += 1.15; rod2.vertices[i + 2] += 0.44;
      }
      this.paddleRodMesh = uploadMesh(dev, mergeMeshes([rod1, rod2]));

      // Tightly fitted optical clear glass tank panels (zero gap against water boundary!)
      const gThick = 0.024;
      const glassPanes = [
        createBoxMesh(L, H, gThick, 0, H * 0.5 + 0.015, -oz + gThick * 0.3),
        createBoxMesh(L, H, gThick, 0, H * 0.5 + 0.015, oz - gThick * 0.3),
        createBoxMesh(gThick, H, W, -ox + gThick * 0.3, H * 0.5 + 0.015, 0),
        createBoxMesh(gThick, H, W, ox - gThick * 0.3, H * 0.5 + 0.015, 0)
      ];
      this.glassPaneMesh = uploadMesh(dev, mergeMeshes(glassPanes));

      const eW = 0.032;
      const glassEdges = [
        createBoxMesh(L + 0.04, 0.032, eW, 0, H + 0.018, -oz + 0.008),
        createBoxMesh(L + 0.04, 0.032, eW, 0, H + 0.018, oz - 0.008),
        createBoxMesh(eW, 0.032, W + 0.04, -ox + 0.008, H + 0.018, 0),
        createBoxMesh(eW, 0.032, W + 0.04, ox - 0.008, H + 0.018, 0),
        createBoxMesh(eW, H + 0.03, eW, -ox + 0.008, H * 0.5 + 0.015, -oz + 0.008),
        createBoxMesh(eW, H + 0.03, eW, ox - 0.008, H * 0.5 + 0.015, -oz + 0.008),
        createBoxMesh(eW, H + 0.03, eW, -ox + 0.008, H * 0.5 + 0.015, oz - 0.008),
        createBoxMesh(eW, H + 0.03, eW, ox - 0.008, H * 0.5 + 0.015, oz - 0.008)
      ];
      this.glassEdgeMesh = uploadMesh(dev, mergeMeshes(glassEdges));
    }

    _createBuffers() {
      const dev = this.device;
      this.uniformStride = 512;
      this.frameUniformBuf = dev.createBuffer({
        size: this.uniformStride * 7,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      });
      this.frameUniformAll = new Float32Array((this.uniformStride / 4) * 7);
    }

    _createPipelines() {
      const dev = this.device;
      const meshLayout = [{
        arrayStride: 32,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' }
        ]
      }];

      // --- 1. Shadow Pipelines ---
      const shMod = dev.createShaderModule({ code: S2_SHADOW_WGSL });
      const shBGL = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }
        ]
      });
      const shPL = dev.createPipelineLayout({ bindGroupLayouts: [shBGL] });
      this.shadowBG = dev.createBindGroup({
        layout: shBGL,
        entries: [
          { binding: 0, resource: { buffer: this.frameUniformBuf, offset: 0, size: 512 } },
          { binding: 1, resource: { buffer: this.sim.sphereBuf } }
        ]
      });
      const mkSh = (entry) => dev.createRenderPipeline({
        layout: shPL,
        vertex: { module: shMod, entryPoint: entry, buffers: meshLayout },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 1.5 }
      });
      this.shStaticPipe = mkSh('vsStatic');
      this.shPaddlePipe = mkSh('vsPaddle');
      this.shSpherePipe = mkSh('vsSphere');

      // --- 2. Opaque Studio + Reef + Paddle + 32 Spheres Pipelines ---
      const opMod = dev.createShaderModule({ code: S2_OPAQUE_WGSL });
      const opBGL = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
          { binding: 2, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
          { binding: 3, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
          { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
          { binding: 5, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } }
        ]
      });
      const opPL = dev.createPipelineLayout({ bindGroupLayouts: [opBGL] });
      this.opaqueBG = dev.createBindGroup({
        layout: opBGL,
        entries: [
          { binding: 0, resource: { buffer: this.frameUniformBuf, offset: 0, size: 512 } },
          { binding: 1, resource: { buffer: this.sim.sphereBuf } },
          { binding: 2, resource: { buffer: this.sim.causticOutBuf } },
          { binding: 3, resource: { buffer: this.sim.surfHeightBuf } },
          { binding: 4, resource: this.gpu.shadowView },
          { binding: 5, resource: this.gpu.shadowSampler }
        ]
      });

      this.backdropPipe = dev.createRenderPipeline({
        layout: opPL,
        vertex: { module: opMod, entryPoint: 'vsBackdrop' },
        fragment: { module: opMod, entryPoint: 'fsBackdrop', targets: [{ format: 'rgba16float' }] },
        primitive: { topology: 'triangle-list' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' }
      });
      const mkOp = (vEntry, fEntry, cull) => dev.createRenderPipeline({
        layout: opPL,
        vertex: { module: opMod, entryPoint: vEntry, buffers: meshLayout },
        fragment: { module: opMod, entryPoint: fEntry, targets: [{ format: 'rgba16float' }] },
        primitive: { topology: 'triangle-list', cullMode: cull || 'back' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' }
      });
      this.benchPipe = mkOp('vsBench', 'fsOpaque', 'back');
      this.frameMetalPipe = mkOp('vsFrameMetal', 'fsOpaque', 'back');
      this.terrainPipe = mkOp('vsTerrain', 'fsOpaque', 'none');
      this.paddleBoardPipe = mkOp('vsPaddleBoard', 'fsOpaque', 'back');
      this.paddleRodPipe = mkOp('vsPaddleRod', 'fsOpaque', 'none');
      this.spherePipe = mkOp('vsSphere', 'fsSphere', 'back');

      // --- 3. Fluid Particle Splatting ---
      const splatMod = dev.createShaderModule({ code: S2_FLUID_SPLAT_WGSL });
      this.splatBGL = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
          { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } }
        ]
      });
      const splatPL = dev.createPipelineLayout({ bindGroupLayouts: [this.splatBGL] });

      this.fluidDepthPipe = dev.createRenderPipeline({
        layout: splatPL,
        vertex: { module: splatMod, entryPoint: 'vsDepth' },
        fragment: {
          module: splatMod,
          entryPoint: 'fsDepth',
          targets: [{ format: 'r32float' }, { format: 'r16float' }]
        },
        primitive: { topology: 'triangle-list' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' }
      });

      this.fluidThickPipe = dev.createRenderPipeline({
        layout: splatPL,
        vertex: { module: splatMod, entryPoint: 'vsThick' },
        fragment: {
          module: splatMod,
          entryPoint: 'fsThick',
          targets: [{
            format: 'r16float',
            blend: {
              color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }
            }
          }]
        },
        primitive: { topology: 'triangle-list' }
      });

      // --- 4. Narrow-Range Bilateral Filter ---
      const filtMod = dev.createShaderModule({ code: S2_FILTER_AND_COMPOSITE_WGSL });
      this.filtBGL = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform', hasDynamicOffset: true } },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } }
        ]
      });
      this.filtPipe = dev.createRenderPipeline({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [this.filtBGL] }),
        vertex: { module: filtMod, entryPoint: 'vsFull' },
        fragment: { module: filtMod, entryPoint: 'fsNarrowRangeFilter', targets: [{ format: 'r32float' }] },
        primitive: { topology: 'triangle-list' }
      });

      // --- 5. Water Composite (now reads surfHeight at binding 9 for flat-glass interface normal fix!) ---
      const compMod = dev.createShaderModule({ code: S2_WATER_COMPOSITE_WGSL });
      this.compBGL = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
          { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
          { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 6, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
          { binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
          { binding: 8, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
          { binding: 9, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } }
        ]
      });
      this.compPipe = dev.createRenderPipeline({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [this.compBGL] }),
        vertex: { module: compMod, entryPoint: 'vsFull' },
        fragment: { module: compMod, entryPoint: 'fsWaterComposite', targets: [{ format: 'rgba16float' }] },
        primitive: { topology: 'triangle-list' }
      });

      // --- 6. Diffuse Spray / Foam / Underwater Bubbles ---
      const diffMod = dev.createShaderModule({ code: S2_DIFFUSE_WGSL });
      this.diffBGL = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
          { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
          { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } }
        ]
      });
      this.diffPipe = dev.createRenderPipeline({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [this.diffBGL] }),
        vertex: { module: diffMod, entryPoint: 'vsDiffuse' },
        fragment: {
          module: diffMod,
          entryPoint: 'fsDiffuse',
          targets: [{
            format: 'rgba16float',
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
            }
          }]
        },
        primitive: { topology: 'triangle-list' }
      });

      // --- 7. Optical Clear Glass Tank Panels & Specular Edges ---
      const glMod = dev.createShaderModule({ code: S2_GLASS_WGSL });
      const glBGL = dev.createBindGroupLayout({
        entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }]
      });
      const glPL = dev.createPipelineLayout({ bindGroupLayouts: [glBGL] });
      this.glassBG = dev.createBindGroup({
        layout: glBGL,
        entries: [{ binding: 0, resource: { buffer: this.frameUniformBuf, offset: 0, size: 512 } }]
      });
      const mkGlass = (entry, cull) => dev.createRenderPipeline({
        layout: glPL,
        vertex: { module: glMod, entryPoint: entry, buffers: meshLayout },
        fragment: {
          module: glMod,
          entryPoint: 'fsGlass',
          targets: [{
            format: 'rgba16float',
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
            }
          }]
        },
        primitive: { topology: 'triangle-list', cullMode: cull },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' }
      });
      this.glassPanePipe = mkGlass('vsGlassPane', 'back');
      this.glassEdgePipe = mkGlass('vsGlassEdge', 'back');

      // --- 8. ACES Filmic Tonemap ---
      const tmMod = dev.createShaderModule({ code: S2_TONEMAP_WGSL });
      this.tmBGL = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } }
        ]
      });
      this.tmPipe = dev.createRenderPipeline({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [this.tmBGL] }),
        vertex: { module: tmMod, entryPoint: 'vsFull' },
        fragment: { module: tmMod, entryPoint: 'fsTonemap', targets: [{ format: this.gpu.format }] },
        primitive: { topology: 'triangle-list' }
      });
    }

    _createScreenTargets(w, h) {
      const destroy = (t) => { if (t) t.destroy(); };
      destroy(this.bgColorTex); destroy(this.bgDepthTex);
      destroy(this.fluidDepthATex); destroy(this.fluidDepthBTex); destroy(this.fluidDepthDSTex);
      destroy(this.fluidFoamTex); destroy(this.fluidThickTex); destroy(this.hdrFinalTex);

      const dev = this.device;
      const mkTex = (format, usage) => dev.createTexture({ size: [w, h], format, usage });

      this.bgColorTex = mkTex('rgba16float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);
      this.bgDepthTex = mkTex('depth32float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);
      this.fluidDepthATex = mkTex('r32float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);
      this.fluidDepthBTex = mkTex('r32float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);
      this.fluidDepthDSTex = mkTex('depth32float', GPUTextureUsage.RENDER_ATTACHMENT);
      this.fluidFoamTex = mkTex('r16float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);
      this.fluidThickTex = mkTex('r16float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);
      this.hdrFinalTex = mkTex('rgba16float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);

      this.bgColorView = this.bgColorTex.createView();
      this.bgDepthView = this.bgDepthTex.createView();
      this.fluidDepthAView = this.fluidDepthATex.createView();
      this.fluidDepthBView = this.fluidDepthBTex.createView();
      this.fluidDepthDSView = this.fluidDepthDSTex.createView();
      this.fluidFoamView = this.fluidFoamTex.createView();
      this.fluidThickView = this.fluidThickTex.createView();
      this.hdrFinalView = this.hdrFinalTex.createView();

      this.splatBG = dev.createBindGroup({
        layout: this.splatBGL,
        entries: [
          { binding: 0, resource: { buffer: this.frameUniformBuf, offset: 0, size: 512 } },
          { binding: 1, resource: { buffer: this.sim.particleBuf } },
          { binding: 2, resource: this.bgDepthView }
        ]
      });

      this.filtBGA = dev.createBindGroup({
        layout: this.filtBGL,
        entries: [
          { binding: 0, resource: { buffer: this.frameUniformBuf, offset: 0, size: 512 } },
          { binding: 1, resource: this.fluidDepthAView }
        ]
      });
      this.filtBGB = dev.createBindGroup({
        layout: this.filtBGL,
        entries: [
          { binding: 0, resource: { buffer: this.frameUniformBuf, offset: 0, size: 512 } },
          { binding: 1, resource: this.fluidDepthBView }
        ]
      });

      this.compBG = dev.createBindGroup({
        layout: this.compBGL,
        entries: [
          { binding: 0, resource: { buffer: this.frameUniformBuf, offset: 0, size: 512 } },
          { binding: 1, resource: this.bgColorView },
          { binding: 2, resource: this.bgDepthView },
          { binding: 3, resource: this.fluidDepthAView },
          { binding: 4, resource: this.fluidThickView },
          { binding: 5, resource: this.fluidFoamView },
          { binding: 6, resource: this.gpu.linearSampler },
          { binding: 7, resource: this.gpu.shadowView },
          { binding: 8, resource: this.gpu.shadowSampler },
          { binding: 9, resource: { buffer: this.sim.surfHeightBuf } }
        ]
      });

      this.diffBG = dev.createBindGroup({
        layout: this.diffBGL,
        entries: [
          { binding: 0, resource: { buffer: this.frameUniformBuf, offset: 0, size: 512 } },
          { binding: 1, resource: { buffer: this.sim.diffuseBuf } },
          { binding: 2, resource: this.bgDepthView },
          { binding: 3, resource: this.fluidDepthAView }
        ]
      });

      this.tmBG = dev.createBindGroup({
        layout: this.tmBGL,
        entries: [
          { binding: 0, resource: this.hdrFinalView },
          { binding: 1, resource: this.gpu.linearSampler }
        ]
      });
    }

    render(camera) {
      const dev = this.device;
      const w = this.gpu.width, h = this.gpu.height;
      camera.updateMatrices(w / Math.max(1, h));

      const lView = Mat4.create();
      const lProj = Mat4.create();
      const lVP = Mat4.create();
      Mat4.lookAt(lView, [4.25, 8.18, 3.88], [0, 0.8, 0], [0, 1, 0]);
      Mat4.orthoZO(lProj, -5.6, 5.6, -3.5, 4.2, 1.0, 24.0);
      Mat4.multiply(lVP, lProj, lView);

      // Scales cleanly all the way up to 3840x2160 (4K)!
      const resScale = Math.max(0.85, Math.min(3.0, h / 720));
      const filterPasses = [
        [0, 0, 0],
        [1, 0, Math.min(24, Math.round(7 * resScale))],
        [0, 1, Math.min(24, Math.round(7 * resScale))],
        [1, 0, Math.min(20, Math.round(5 * resScale))],
        [0, 1, Math.min(20, Math.round(5 * resScale))],
        [1, 0, Math.min(14, Math.round(3 * resScale))],
        [0, 1, Math.min(14, Math.round(3 * resScale))]
      ];

      for (let s = 0; s < 7; s++) {
        const o = s * 128;
        const buf = this.frameUniformAll;
        buf.set(camera.viewProj, o + 0);
        buf.set(camera.invViewProj, o + 16);
        buf.set(camera.view, o + 32);
        buf.set(camera.proj, o + 48);
        buf.set(camera.invProj, o + 64);
        buf.set(camera.invView, o + 80);
        buf.set(lVP, o + 96);
        buf[o + 112] = camera.eye[0]; buf[o + 113] = camera.eye[1]; buf[o + 114] = camera.eye[2]; buf[o + 115] = 1;
        buf[o + 116] = w; buf[o + 117] = h; buf[o + 118] = 1 / w; buf[o + 119] = 1 / h;
        buf[o + 120] = this.tankOffX; buf[o + 121] = 0.0; buf[o + 122] = this.tankOffZ; buf[o + 123] = this.sim.paddleX;
        buf[o + 124] = filterPasses[s][0];
        buf[o + 125] = filterPasses[s][1];
        buf[o + 126] = filterPasses[s][2];
        buf[o + 127] = this.sim.simTime;
      }
      dev.queue.writeBuffer(this.frameUniformBuf, 0, this.frameUniformAll);

      const enc = dev.createCommandEncoder();

      // --- Pass 1: Shadow Map ---
      {
        const pass = enc.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: {
            view: this.gpu.shadowView,
            depthClearValue: 1.0,
            depthLoadOp: 'clear',
            depthStoreOp: 'store'
          }
        });
        pass.setBindGroup(0, this.shadowBG);
        pass.setPipeline(this.shStaticPipe);
        for (const m of [this.benchMesh, this.terrainMesh, this.frameMetalMesh]) {
          pass.setVertexBuffer(0, m.vb);
          pass.setIndexBuffer(m.ib, 'uint32');
          pass.drawIndexed(m.indexCount);
        }
        pass.setPipeline(this.shPaddlePipe);
        pass.setVertexBuffer(0, this.paddleBoardMesh.vb);
        pass.setIndexBuffer(this.paddleBoardMesh.ib, 'uint32');
        pass.drawIndexed(this.paddleBoardMesh.indexCount);

        pass.setPipeline(this.shSpherePipe);
        pass.setVertexBuffer(0, this.gpu.sphereMesh.vb);
        pass.setIndexBuffer(this.gpu.sphereMesh.ib, 'uint32');
        pass.drawIndexed(this.gpu.sphereMesh.indexCount, this.sim.sphereActiveCount);
        pass.end();
      }

      // --- Pass 2: Opaque Scene ---
      {
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: this.bgColorView,
            clearValue: { r: 0.08, g: 0.10, b: 0.13, a: 1 },
            loadOp: 'clear',
            storeOp: 'store'
          }],
          depthStencilAttachment: {
            view: this.bgDepthView,
            depthClearValue: 1.0,
            depthLoadOp: 'clear',
            depthStoreOp: 'store'
          }
        });
        pass.setBindGroup(0, this.opaqueBG);
        pass.setPipeline(this.backdropPipe);
        pass.draw(3);

        const drawM = (pipe, m) => {
          pass.setPipeline(pipe);
          pass.setVertexBuffer(0, m.vb);
          pass.setIndexBuffer(m.ib, 'uint32');
          pass.drawIndexed(m.indexCount);
        };
        drawM(this.benchPipe, this.benchMesh);
        drawM(this.frameMetalPipe, this.frameMetalMesh);
        drawM(this.terrainPipe, this.terrainMesh);
        drawM(this.paddleBoardPipe, this.paddleBoardMesh);
        drawM(this.paddleRodPipe, this.paddleRodMesh);

        pass.setPipeline(this.spherePipe);
        pass.setVertexBuffer(0, this.gpu.sphereMesh.vb);
        pass.setIndexBuffer(this.gpu.sphereMesh.ib, 'uint32');
        pass.drawIndexed(this.gpu.sphereMesh.indexCount, this.sim.sphereActiveCount);
        pass.end();
      }

      // --- Pass 3a: Fluid Particle Sphere-Impostor Depth + Foam ---
      {
        const pass = enc.beginRenderPass({
          colorAttachments: [
            { view: this.fluidDepthAView, clearValue: { r: 1000.0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' },
            { view: this.fluidFoamView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }
          ],
          depthStencilAttachment: {
            view: this.fluidDepthDSView,
            depthClearValue: 1.0,
            depthLoadOp: 'clear',
            depthStoreOp: 'store'
          }
        });
        pass.setBindGroup(0, this.splatBG);
        pass.setPipeline(this.fluidDepthPipe);
        pass.draw(6, this.sim.particleCount);
        pass.end();
      }

      // --- Pass 3b: 6-Pass Separable Narrow-Range Bilateral Depth Filter ---
      for (let s = 1; s <= 6; s++) {
        const readA = (s & 1) === 1;
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: readA ? this.fluidDepthBView : this.fluidDepthAView,
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r: 1000.0, g: 0, b: 0, a: 1 }
          }]
        });
        pass.setPipeline(this.filtPipe);
        pass.setBindGroup(0, readA ? this.filtBGA : this.filtBGB, [s * this.uniformStride]);
        pass.draw(3);
        pass.end();
      }

      // --- Pass 3c: Fluid Additive Optical Thickness ---
      {
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: this.fluidThickView,
            clearValue: { r: 0, g: 0, b: 0, a: 0 },
            loadOp: 'clear',
            storeOp: 'store'
          }]
        });
        pass.setBindGroup(0, this.splatBG);
        pass.setPipeline(this.fluidThickPipe);
        pass.draw(6, this.sim.particleCount);
        pass.end();
      }

      // --- Pass 4: Crystal Water Composite -> hdrFinalTex ---
      {
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: this.hdrFinalView,
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r: 0.08, g: 0.10, b: 0.13, a: 1 }
          }]
        });
        pass.setBindGroup(0, this.compBG);
        pass.setPipeline(this.compPipe);
        pass.draw(3);
        pass.end();
      }

      // --- Pass 5: Multi-Scale Spray, Whitewater Foam & Sparkling Underwater Bubbles -> hdrFinalTex ---
      {
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: this.hdrFinalView,
            loadOp: 'load',
            storeOp: 'store'
          }]
        });
        pass.setBindGroup(0, this.diffBG);
        pass.setPipeline(this.diffPipe);
        pass.draw(6, this.sim.MAX_DIFFUSE);
        pass.end();
      }

      // --- Pass 6: Optical Clear Glass Tank Panels, Etched Elevation Scale & Specular Edges -> hdrFinalTex ---
      {
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: this.hdrFinalView,
            loadOp: 'load',
            storeOp: 'store'
          }],
          depthStencilAttachment: {
            view: this.bgDepthView,
            depthLoadOp: 'load',
            depthStoreOp: 'store'
          }
        });
        pass.setBindGroup(0, this.glassBG);
        pass.setPipeline(this.glassPanePipe);
        pass.setVertexBuffer(0, this.glassPaneMesh.vb);
        pass.setIndexBuffer(this.glassPaneMesh.ib, 'uint32');
        pass.drawIndexed(this.glassPaneMesh.indexCount);

        pass.setPipeline(this.glassEdgePipe);
        pass.setVertexBuffer(0, this.glassEdgeMesh.vb);
        pass.setIndexBuffer(this.glassEdgeMesh.ib, 'uint32');
        pass.drawIndexed(this.glassEdgeMesh.indexCount);
        pass.end();
      }

      // --- Pass 7: ACES Filmic Tonemap -> Swapchain ---
      {
        const swapView = this.gpu.context.getCurrentTexture().createView();
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: swapView,
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r: 0.08, g: 0.10, b: 0.13, a: 1 }
          }]
        });
        pass.setBindGroup(0, this.tmBG);
        pass.setPipeline(this.tmPipe);
        pass.draw(3);
        pass.end();
      }

      dev.queue.submit([enc.finish()]);
    }
  }

  App.Scene2Renderer = Scene2Renderer;
})(window);
