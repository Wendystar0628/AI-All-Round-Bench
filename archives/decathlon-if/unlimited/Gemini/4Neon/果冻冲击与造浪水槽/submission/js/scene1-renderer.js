// js/scene1-renderer.js — Unified WebGPU Studio Renderer for Scene 1
// Features: Exact Ray-Path Beer-Lambert Thickness, Chromatic Screen-Space Refraction,
// Deforming Volumetric Micro-Bubbles, Light-Space Colored Jelly Caustics & High-Contrast Studio PBR
(function (global) {
  'use strict';
  const App = (global.App = global.App || {});
  const { Mat4 } = App.Math;
  const { COMMON_STUDIO_WGSL, createBoxMesh, uploadMesh } = App.GPU;

  const MAX_JELLY_VERTS = 260000;
  const MAX_BALLS = 12;

  const SCENE1_COMMON_UNIFORMS_WGSL = /* wgsl */ `
struct FrameUniforms {
  viewProj: mat4x4<f32>,
  invViewProj: mat4x4<f32>,
  view: mat4x4<f32>,
  lightViewProj: mat4x4<f32>,
  camPos: vec4<f32>,      // xyz = eye, w = ballCount
  screenSize: vec4<f32>,  // w, h, 1/w, 1/h
  projParams: vec4<f32>,  // x = proj[10], y = proj[14], z = time, w = unused
  jellyCenters: array<vec4<f32>, 3>, // xyz = center, w = radius
  jellyTints: array<vec4<f32>, 3>,   // rgb = caustic tint, w = active
};

struct BallInstance {
  model: mat4x4<f32>,
  params: vec4<f32>, // x = materialId (0 steel, 1 stone, 2 brass), y = radius, z,w unused
};
`;

  // Pass 1a: Opaque Shadow Map (Bench + Heavy Rigid Balls)
  // Pass 1b: Light-Space Translucent Jelly Caustic / Transmittance Map (exact per-chunk deformed caustics!)
  const SHADOW_AND_CAUSTIC_WGSL = /* wgsl */ `
${COMMON_STUDIO_WGSL}
${SCENE1_COMMON_UNIFORMS_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var<storage, read> balls: array<BallInstance>;

@vertex
fn vsStatic(@location(0) pos: vec3<f32>) -> @builtin(position) vec4<f32> {
  return frame.lightViewProj * vec4<f32>(pos, 1.0);
}

@vertex
fn vsBall(@location(0) pos: vec3<f32>, @builtin(instance_index) inst: u32) -> @builtin(position) vec4<f32> {
  let wp = balls[inst].model * vec4<f32>(pos, 1.0);
  return frame.lightViewProj * wp;
}

struct JellyCaustOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) worldNorm: vec3<f32>,
  @location(1) @interpolate(flat) jellyId: u32,
};

@vertex
fn vsJellyCaustic(
  @location(0) pos: vec3<f32>,
  @location(1) norm: vec3<f32>,
  @location(2) restPos: vec3<f32>,
  @location(3) jMeta: vec3<f32>
) -> JellyCaustOut {
  var out: JellyCaustOut;
  out.pos = frame.lightViewProj * vec4<f32>(pos, 1.0);
  out.worldNorm = normalize(norm);
  out.jellyId = u32(jMeta.y + 0.5);
  return out;
}

@fragment
fn fsJellyCaustic(in: JellyCaustOut) -> @location(0) vec4<f32> {
  let jid = min(in.jellyId, 2u);
  let tint = frame.jellyTints[jid].rgb;
  let N = normalize(in.worldNorm);
  let ndl = abs(dot(N, KEY_DIR));
  // Curved gelatin dome focuses light into its interior core while attenuating grazing edges!
  let focus = 0.14 + 0.62 * pow(ndl, 1.35);
  let cover = 0.24 + 0.42 * ndl;
  return vec4<f32>(tint * focus, cover);
}
`;

  // Pass 2: Opaque Architectural Studio (Cyclorama + Honed Stone Bench with Exact Colored Jelly Caustics + PBR Balls)
  const OPAQUE_SHADER_WGSL = /* wgsl */ `
${COMMON_STUDIO_WGSL}
${SCENE1_COMMON_UNIFORMS_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var<storage, read> balls: array<BallInstance>;
@group(0) @binding(2) var shadowMap: texture_depth_2d;
@group(0) @binding(3) var shadowSamp: sampler_comparison;
@group(0) @binding(4) var jellyCaustTex: texture_2d<f32>;
@group(0) @binding(5) var linSamp: sampler;

struct BgOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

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
  let bg = evalStudioBackdrop(rayDir, in.uv);
  return vec4<f32>(bg, 1.0);
}

struct MeshOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNorm: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) localPos: vec3<f32>,
  @location(4) @interpolate(flat) matId: u32,
};

@vertex
fn vsBench(@location(0) pos: vec3<f32>, @location(1) norm: vec3<f32>, @location(2) uv: vec2<f32>) -> MeshOut {
  var out: MeshOut;
  out.pos = frame.viewProj * vec4<f32>(pos, 1.0);
  out.worldPos = pos; out.worldNorm = norm; out.uv = uv; out.localPos = pos; out.matId = 0u;
  return out;
}

@vertex
fn vsTrim(@location(0) pos: vec3<f32>, @location(1) norm: vec3<f32>, @location(2) uv: vec2<f32>) -> MeshOut {
  var out: MeshOut;
  out.pos = frame.viewProj * vec4<f32>(pos, 1.0);
  out.worldPos = pos; out.worldNorm = norm; out.uv = uv; out.localPos = pos; out.matId = 1u;
  return out;
}

fn sampleJellyCausticSoft(lightSpacePos: vec4<f32>) -> vec4<f32> {
  let ndc = lightSpacePos.xyz / lightSpacePos.w;
  let uv = vec2<f32>(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  let inB = uv.x > 0.01 && uv.x < 0.99 && uv.y > 0.01 && uv.y < 0.99;
  if (!inB) { return vec4<f32>(0.0); }
  let t = 1.0 / 512.0;
  var sum = textureSampleLevel(jellyCaustTex, linSamp, uv, 0.0) * 2.0;
  sum += textureSampleLevel(jellyCaustTex, linSamp, uv + vec2<f32>(t * 2.2, 0.0), 0.0);
  sum += textureSampleLevel(jellyCaustTex, linSamp, uv - vec2<f32>(t * 2.2, 0.0), 0.0);
  sum += textureSampleLevel(jellyCaustTex, linSamp, uv + vec2<f32>(0.0, t * 2.2), 0.0);
  sum += textureSampleLevel(jellyCaustTex, linSamp, uv - vec2<f32>(0.0, t * 2.2), 0.0);
  sum += textureSampleLevel(jellyCaustTex, linSamp, uv + vec2<f32>(t * 1.5, t * 1.5), 0.0) * 0.6;
  sum += textureSampleLevel(jellyCaustTex, linSamp, uv + vec2<f32>(-t * 1.5, -t * 1.5), 0.0) * 0.6;
  sum += textureSampleLevel(jellyCaustTex, linSamp, uv + vec2<f32>(t * 1.5, -t * 1.5), 0.0) * 0.6;
  sum += textureSampleLevel(jellyCaustTex, linSamp, uv + vec2<f32>(-t * 1.5, t * 1.5), 0.0) * 0.6;
  return sum / 8.4;
}

@fragment
fn fsBench(in: MeshOut) -> @location(0) vec4<f32> {
  let N = normalize(in.worldNorm);
  let V = normalize(frame.camPos.xyz - in.worldPos);
  let lightPos = frame.lightViewProj * vec4<f32>(in.worldPos + N * 0.005, 1.0);
  let opaqueShadow = sampleShadowPCF(shadowMap, shadowSamp, lightPos, 0.0018);

  if (in.matId == 1u) {
    // Sleek dark-anodized machined aluminum studio bench rim
    let grain = valueNoise3D(in.worldPos * vec3<f32>(4.0, 44.0, 4.0));
    let albedo = vec3<f32>(0.36, 0.40, 0.46) * (0.92 + 0.12 * grain);
    let col = evalStudioPBR(N, V, albedo, 0.86, 0.24, opaqueShadow, 1.0);
    return vec4<f32>(col, 1.0);
  }

  // Calibrated Honed Architectural Terrazzo / Mid-Slate Stone Bench:
  // Balanced luminance so dark opaque ball shadows, glowing colored jelly caustics & refracted grid lines all read crisply!
  let n1 = valueNoise3D(in.worldPos * 5.5);
  let n2 = valueNoise3D(in.worldPos * 24.0);
  let speck = smoothstep(0.75, 0.88, valueNoise3D(in.worldPos * 58.0));
  var albedo = vec3<f32>(0.185, 0.198, 0.220) * (0.93 + 0.10 * n1 + 0.04 * n2) - vec3<f32>(0.022) * speck;
  var rough = 0.54 + 0.10 * n2;

  // Crisp precision-engraved studio metric grid + center target rings (visibly refracts through translucent jellies!)
  if (N.y > 0.8) {
    let gx = abs(fract(in.worldPos.x * 2.0 + 0.5) - 0.5) * 2.0;
    let gz = abs(fract(in.worldPos.z * 2.0 + 0.5) - 0.5) * 2.0;
    let minorLine = 1.0 - smoothstep(0.012, 0.028, min(gx, gz));

    let mx = abs(fract(in.worldPos.x * 1.0 + 0.5) - 0.5) * 2.0;
    let mz = abs(fract(in.worldPos.z * 1.0 + 0.5) - 0.5) * 2.0;
    let majorLine = 1.0 - smoothstep(0.009, 0.022, min(mx, mz));

    let rCenter = length(in.worldPos.xz);
    let targetRing = (1.0 - smoothstep(0.008, 0.020, abs(rCenter - 1.00))) * 0.78;
    let innerRing = (1.0 - smoothstep(0.006, 0.016, abs(rCenter - 0.50))) * 0.42;

    let edgeFade = smoothstep(3.55, 3.05, abs(in.worldPos.x)) * smoothstep(2.25, 1.85, abs(in.worldPos.z));
    let lineMask = clamp((minorLine * 0.28 + majorLine * 0.52 + targetRing + innerRing) * edgeFade, 0.0, 1.0);
    albedo = mix(albedo, vec3<f32>(0.42, 0.47, 0.55), lineMask * 0.75);
    rough = mix(rough, 0.34, lineMask * 0.6);
  }

  // Soft physical contact AO under balls & jellies
  var ao = 1.0;
  if (N.y > 0.8) {
    for (var i = 0u; i < 3u; i++) {
      let jc = frame.jellyCenters[i];
      if (frame.jellyTints[i].w < 0.5) { continue; }
      let dFoot = length(in.worldPos.xz - jc.xz);
      let lift = smoothstep(0.22, 0.65, jc.y);
      ao *= mix(mix(0.62, 0.86, lift), 1.0, smoothstep(jc.w * 0.45, jc.w * 1.18, dFoot));
    }
    let bCount = u32(clamp(frame.camPos.w + 0.5, 0.0, 12.0));
    for (var bi = 0u; bi < bCount; bi++) {
      let bc = balls[bi].model[3].xyz;
      let br = balls[bi].params.y;
      let dXZ = length(in.worldPos.xz - bc.xz);
      let hClear = max(0.0, bc.y - br);
      let prox = exp(-hClear * 4.5);
      ao *= mix(1.0 - 0.52 * prox, 1.0, smoothstep(br * 0.15, br * 1.35, dXZ));
    }
  }

  // Exact Light-Space Colored Jelly Translucent Shadow + Focused Caustic Pool (follows squash, tilt & every shattered chunk!)
  let jc = sampleJellyCausticSoft(lightPos);
  let jellyCover = clamp(jc.a * 0.72, 0.0, 0.86);
  let shadowForDirect = opaqueShadow * (1.0 - jellyCover * 0.78);
  var col = evalStudioPBR(N, V, albedo, 0.03, rough, shadowForDirect, ao);

  if (jc.a > 0.02 && N.y > 0.5) {
    // Glowing focused transmitted jewel caustic inside the jelly's exact cast shadow!
    let causticFocus = pow(clamp(jc.a * 0.85, 0.0, 1.5), 1.30);
    let causticRGB = jc.rgb / max(jc.a, 0.15);
    col += causticRGB * causticFocus * opaqueShadow * 1.15 * albedo * 3.0;
  }

  return vec4<f32>(col, 1.0);
}

// --- Heavy Rigid Balls (Machined Dark Tungsten Steel / Basalt Granite / Burnished Brass) ---
@vertex
fn vsBall(@location(0) pos: vec3<f32>, @location(1) norm: vec3<f32>, @location(2) uv: vec2<f32>, @builtin(instance_index) inst: u32) -> MeshOut {
  let b = balls[inst];
  let wp = b.model * vec4<f32>(pos, 1.0);
  let wn = normalize((b.model * vec4<f32>(norm, 0.0)).xyz);
  var out: MeshOut;
  out.pos = frame.viewProj * wp;
  out.worldPos = wp.xyz; out.worldNorm = wn; out.uv = uv; out.localPos = pos;
  out.matId = u32(b.params.x + 0.5);
  return out;
}

@fragment
fn fsBall(in: MeshOut) -> @location(0) vec4<f32> {
  let N = normalize(in.worldNorm);
  let V = normalize(frame.camPos.xyz - in.worldPos);
  let lp = normalize(in.localPos);
  let lightPos = frame.lightViewProj * vec4<f32>(in.worldPos + N * 0.008, 1.0);
  let shadow = sampleShadowPCF(shadowMap, shadowSamp, lightPos, 0.0022);

  var albedo = vec3<f32>(0.5);
  var metallic = 0.0;
  var roughness = 0.4;

  // Machined equatorial + meridian calibration bands make 3D spin & rolling immediately readable!
  let eqBand = 1.0 - smoothstep(0.032, 0.062, abs(lp.y));
  let merBand = (1.0 - smoothstep(0.026, 0.052, abs(lp.x))) * smoothstep(0.24, 0.44, abs(lp.y));

  if (in.matId == 0u) {
    // Heavy Brushed Dark Tungsten-Steel Sphere (weighty, razor-sharp metallic sheen!)
    let latNoise = valueNoise3D(vec3<f32>(lp.y * 48.0, atan2(lp.z, lp.x) * 3.0, 1.0));
    albedo = mix(vec3<f32>(0.34, 0.38, 0.44), vec3<f32>(0.48, 0.52, 0.59), latNoise);
    metallic = 0.96;
    roughness = 0.15 + 0.07 * latNoise;
    albedo = mix(albedo, vec3<f32>(0.10, 0.12, 0.15), eqBand * 0.88 + merBand * 0.62);
    roughness = mix(roughness, 0.42, eqBand * 0.82 + merBand * 0.55);
  } else if (in.matId == 1u) {
    // Speckled Dark Basalt / Granite Stone Sphere
    let g1 = valueNoise3D(lp * 9.5);
    let g2 = valueNoise3D(lp * 30.0);
    let mica = smoothstep(0.74, 0.90, valueNoise3D(lp * 52.0));
    albedo = mix(vec3<f32>(0.14, 0.15, 0.17), vec3<f32>(0.33, 0.32, 0.30), g1 * 0.65 + g2 * 0.35);
    albedo += vec3<f32>(0.26, 0.25, 0.23) * mica;
    albedo = mix(albedo, vec3<f32>(0.54, 0.50, 0.44), eqBand * 0.52);
    metallic = 0.05;
    roughness = 0.76 - 0.26 * mica;
  } else {
    // Burnished Precision Brass / Gold-Bronze Sphere
    let brush = valueNoise3D(vec3<f32>(lp.y * 40.0, lp.x * 6.0, lp.z * 6.0));
    albedo = mix(vec3<f32>(0.84, 0.60, 0.24), vec3<f32>(0.96, 0.76, 0.36), brush);
    metallic = 0.93;
    roughness = 0.17 + 0.07 * brush;
    let twinRing = 1.0 - smoothstep(0.024, 0.046, abs(abs(lp.y) - 0.16));
    albedo = mix(albedo, vec3<f32>(0.22, 0.15, 0.08), twinRing * 0.88 + merBand * 0.50);
    roughness = mix(roughness, 0.44, twinRing * 0.82);
  }

  let floorAO = smoothstep(0.0, 0.24, in.worldPos.y) * 0.34 + 0.66;
  let col = evalStudioPBR(N, V, albedo, metallic, roughness, shadow, floorAO);
  return vec4<f32>(col, 1.0);
}
`;

  // Pass 3 (Exact Physical Ray-Path Optical Thickness) + Pass 4 (Crystal-Clear Jewel Translucent Gelatin!)
  const JELLY_SHADER_WGSL = /* wgsl */ `
${COMMON_STUDIO_WGSL}
${SCENE1_COMMON_UNIFORMS_WGSL}

struct JellyMatParams {
  absorption: array<vec4<f32>, 3>,
  scatter: array<vec4<f32>, 3>,
  tint: array<vec4<f32>, 3>,
};

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var<uniform> jellyMat: JellyMatParams;
@group(0) @binding(2) var bgColorTex: texture_2d<f32>;
@group(0) @binding(3) var thickTex: texture_2d<f32>;
@group(0) @binding(4) var linSamp: sampler;
@group(0) @binding(5) var shadowMap: texture_depth_2d;
@group(0) @binding(6) var shadowSamp: sampler_comparison;
@group(0) @binding(7) var<storage, read> balls: array<BallInstance>;

// Thickness pass bind group (reads opaqueDepthTex to clamp ray path at embedded balls!)
@group(1) @binding(0) var opaqueDepthTex: texture_depth_2d;

struct JellyVOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNorm: vec3<f32>,
  @location(2) viewNorm: vec3<f32>,
  @location(3) restPos: vec3<f32>,
  @location(4) viewDist: f32,
  @location(5) isFracture: f32,
  @location(6) @interpolate(flat) jellyId: u32,
};

@vertex
fn vsJelly(
  @location(0) pos: vec3<f32>,
  @location(1) norm: vec3<f32>,
  @location(2) restPos: vec3<f32>,
  @location(3) jMeta: vec3<f32> // x = isFracture, y = jellyId, z = damage
) -> JellyVOut {
  var out: JellyVOut;
  let vp = frame.view * vec4<f32>(pos, 1.0);
  out.pos = frame.viewProj * vec4<f32>(pos, 1.0);
  out.worldPos = pos;
  out.worldNorm = normalize(norm);
  out.viewNorm = normalize((frame.view * vec4<f32>(norm, 0.0)).xyz);
  out.restPos = restPos;
  out.viewDist = -vp.z;
  out.isFracture = jMeta.x;
  out.jellyId = u32(jMeta.y + 0.5);
  return out;
}

// Pass 3: Exact Physical Geometric Path-Length Optical Thickness in Meters!
// Evaluates sum(min(d_back, d_opaque)) - sum(min(d_front, d_opaque)) with additive blend ->
// exact physical ray path length through convex, concave, ball-cupped, OR multi-chunk fractured jellies!
@fragment
fn fsThickness(in: JellyVOut, @builtin(front_facing) isFront: bool) -> @location(0) vec4<f32> {
  let px = vec2<i32>(in.pos.xy);
  let bgNdc = textureLoad(opaqueDepthTex, px, 0);
  let bgDist = frame.projParams.y / max(abs(bgNdc + frame.projParams.x), 1e-5) * sign(bgNdc + frame.projParams.x);
  let safeBgDist = select(120.0, bgDist, bgNdc < 0.99995 && bgDist > 0.05);
  let clampedD = min(in.viewDist, safeBgDist);
  let signedD = select(clampedD, -clampedD, isFront);
  return vec4<f32>(signedD, 0.0, 0.0, 1.0);
}

// Procedural 3D suspended micro-bubbles in rest-material coordinates -> physically deform & jiggle inside the gelatin!
fn evalInternalMicroBubbles(rp: vec3<f32>, V: vec3<f32>, N: vec3<f32>) -> f32 {
  let cell = floor(rp * 13.5);
  let f = fract(rp * 13.5);
  let rnd = vec3<f32>(
    hash31(cell + vec3<f32>(1.7, 3.1, 7.3)),
    hash31(cell + vec3<f32>(5.3, 9.2, 2.4)),
    hash31(cell + vec3<f32>(8.1, 4.6, 6.9))
  );
  let keep = step(0.84, hash31(cell + vec3<f32>(13.0, 17.0, 23.0)));
  let d = length(f - (0.22 + 0.56 * rnd));
  let speck = (1.0 - smoothstep(0.03, 0.11, d)) * keep;
  return speck;
}

// Pass 4: Crystal-Clear Photorealistic Jewel Gelatin with Chromatic Refraction, Exact Beer-Lambert Depth & Wet Specular!
@fragment
fn fsJelly(in: JellyVOut, @builtin(front_facing) isFront: bool) -> @location(0) vec4<f32> {
  var N = normalize(select(-in.worldNorm, in.worldNorm, isFront));
  let V = normalize(frame.camPos.xyz - in.worldPos);

  // Subtle organic conchoidal ripple detail on freshly torn interior fracture walls (material-space -> moves with chunk!)
  if (in.isFracture > 0.5) {
    let eps = 0.015;
    let p = in.restPos * 16.0;
    let n0 = valueNoise3D(p);
    let gx = valueNoise3D(p + vec3<f32>(eps * 16.0, 0.0, 0.0)) - n0;
    let gy = valueNoise3D(p + vec3<f32>(0.0, eps * 16.0, 0.0)) - n0;
    let gz = valueNoise3D(p + vec3<f32>(0.0, 0.0, eps * 16.0)) - n0;
    N = normalize(N + vec3<f32>(gx, gy, gz) * 0.22);
  }

  let NdotV = max(dot(N, V), 0.001);
  let jid = min(in.jellyId, 2u);
  let sigmaA = jellyMat.absorption[jid].rgb;
  let scatterCol = jellyMat.scatter[jid].rgb;
  let baseTint = jellyMat.tint[jid].rgb;

  let uv = in.pos.xy * frame.screenSize.zw;
  // Exact physical thickness in meters (clamped safely against grazing numerical noise)
  let rawThick = textureSampleLevel(thickTex, linSamp, uv, 0.0).r;
  let thickness = clamp(abs(rawThick), 0.06, 2.6);

  // Chromatic Screen-Space Refraction (Gelatin IOR ~ 1.38 with subtle optical dispersion -> crisp bench grid & embedded ball!)
  let vN = normalize((frame.view * vec4<f32>(N, 0.0)).xyz);
  let refrMag = mix(0.032, 0.062, clamp(thickness * 0.65, 0.0, 1.0)) * (1.0 - 0.28 * in.isFracture);
  let refrOff = vec2<f32>(-vN.x, vN.y) * refrMag;
  let uvR = clamp(uv + refrOff * 0.94, vec2<f32>(0.002), vec2<f32>(0.998));
  let uvG = clamp(uv + refrOff * 1.00, vec2<f32>(0.002), vec2<f32>(0.998));
  let uvB = clamp(uv + refrOff * 1.07, vec2<f32>(0.002), vec2<f32>(0.998));
  let bgRefr = vec3<f32>(
    textureSampleLevel(bgColorTex, linSamp, uvR, 0.0).r,
    textureSampleLevel(bgColorTex, linSamp, uvG, 0.0).g,
    textureSampleLevel(bgColorTex, linSamp, uvB, 0.0).b
  );

  // Exact Beer-Lambert Volume Transmission: rich crystal ruby/amber/emerald edges -> deep jewel core!
  let optDepth = clamp(thickness * 1.38 + 0.14, 0.16, 3.0);
  let transmittance = exp(-sigmaA * optDepth);

  // Real 3D ball-in-crater contact occlusion (grounds embedded metal ball heavily inside deformed gelatin pocket!)
  var ballContactAO = 1.0;
  let bCount = u32(clamp(frame.camPos.w + 0.5, 0.0, 12.0));
  for (var bi = 0u; bi < bCount; bi++) {
    let bCenter = balls[bi].model[3].xyz;
    let bRad = balls[bi].params.y;
    let distToSurf = length(in.worldPos - bCenter) - bRad;
    let occ = smoothstep(0.0, 0.26, distToSurf);
    ballContactAO *= (0.34 + 0.66 * occ);
  }

  let lightPos = frame.lightViewProj * vec4<f32>(in.worldPos + N * 0.006, 1.0);
  let shadow = sampleShadowPCF(shadowMap, shadowSamp, lightPos, 0.0020) * ballContactAO;

  // Jewel Subsurface Transmission Glow (back-lit & internal caustic light transport — ZERO milky pastel washout!)
  let wrapKey = clamp((dot(N, KEY_DIR) + 0.42) / 1.42, 0.0, 1.0);
  let backLightKey = pow(clamp(dot(V, -KEY_DIR + N * 0.52), 0.0, 1.0), 2.5);
  let backLightRim = pow(clamp(dot(V, -RIM_DIR + N * 0.42), 0.0, 1.0), 2.2);
  let thinGlow = exp(-optDepth * 0.62);
  let thickCore = 1.0 - exp(-optDepth * 1.10);

  // Internal jewel luminance: bright glowing ruby/amber/emerald transmission + subtle internal caustic glow!
  let internalGlow = scatterCol * (
    wrapKey * KEY_COL * (0.20 + 0.80 * shadow) * 0.14 * thickCore +
    (backLightKey * 0.95 + backLightRim * 0.68) * thinGlow * 1.08 +
    vec3<f32>(0.045) * thickCore
  ) * ballContactAO;

  // Subtle internal trapped gelatin micro-bubbles glinting inside the volume (deform with restPos!)
  let bubble = evalInternalMicroBubbles(in.restPos, V, N);
  let bubbleGlow = mix(scatterCol, vec3<f32>(1.0, 0.96, 0.92), 0.55) * bubble * (0.35 + 0.65 * shadow) * thinGlow * 0.85;

  // Crisp Wet Gelatin Fresnel (IOR = 1.38 -> F0 = 0.026): high-contrast studio softbox reflections!
  let fresnel = 0.026 + 0.974 * pow(1.0 - NdotV, 4.8);
  let R = reflect(-V, N);
  let envRefl = sampleStudioEnv(R, mix(0.018, 0.075, in.isFracture));

  // Dual-lobe wet gelatin specular highlights (razor-sharp liquid highlight across flutes, dimples & ripples!)
  let Hk = normalize(V + KEY_DIR);
  let Hr = normalize(V + RIM_DIR);
  let specWide = pow(max(dot(N, Hk), 0.0), 68.0) * 0.22 * KEY_COL * (0.28 + 0.72 * shadow);
  let specSharp = pow(max(dot(N, Hk), 0.0), 420.0) * 3.8 * KEY_COL * (0.20 + 0.80 * shadow);
  let specRim = pow(max(dot(N, Hr), 0.0), 140.0) * 1.35 * RIM_COL * ballContactAO;

  // Freshly torn interior gelatin fracture walls catch luminous wet edge scatter & crisp internal reflection!
  var fracBoost = vec3<f32>(0.0);
  if (in.isFracture > 0.5) {
    let tearHighlight = pow(max(dot(N, Hk), 0.0), 96.0) * 1.65 + pow(1.0 - NdotV, 2.2) * 0.65;
    fracBoost = mix(scatterCol, vec3<f32>(1.0, 0.92, 0.94), 0.28) * (0.14 + tearHighlight * 0.52);
  }

  // Physically grounded combination: refracted bright/dark studio behind * Beer-Lambert jewel transmittance + internal glow + crisp glossy reflection!
  let refrBoost = 1.12;
  var color = bgRefr * transmittance * refrBoost * (0.64 + 0.36 * ballContactAO) + internalGlow + bubbleGlow + fracBoost;
  color = mix(color, envRefl, clamp(fresnel * 0.82, 0.0, 0.84));
  color += specWide + specSharp + specRim;

  // Deep luminous internal-reflection rim at grazing silhouettes (defines every wobble contour razor-sharply!)
  let silhouetteRim = pow(1.0 - NdotV, 3.0) * 0.48;
  color += baseTint * silhouetteRim * 0.55 * (0.45 + 0.55 * shadow);

  return vec4<f32>(color, 1.0);
}
`;

  const TONEMAP_SHADER_WGSL = /* wgsl */ `
${COMMON_STUDIO_WGSL}

@group(0) @binding(0) var hdrTex: texture_2d<f32>;
@group(0) @binding(1) var linSamp: sampler;

struct VOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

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

  class Scene1Renderer {
    constructor(gpuCore) {
      this.gpu = gpuCore;
      this.device = gpuCore.device;

      this._createStaticMeshes();
      this._createBuffers();
      this._createPipelines();
      this._createScreenTargets(gpuCore.width, gpuCore.height);

      gpuCore.onResize((w, h) => this._createScreenTargets(w, h));
    }

    _createStaticMeshes() {
      const dev = this.device;
      this.benchMesh = uploadMesh(dev, createBoxMesh(7.2, 0.26, 4.6, 0, -0.13, 0));
      const trimParts = [
        createBoxMesh(7.32, 0.08, 0.08, 0, 0.02, -2.30),
        createBoxMesh(7.32, 0.08, 0.08, 0, 0.02, 2.30),
        createBoxMesh(0.08, 0.08, 4.52, -3.62, 0.02, 0),
        createBoxMesh(0.08, 0.08, 4.52, 3.62, 0.02, 0)
      ];
      let vLen = 0, iLen = 0;
      for (const p of trimParts) { vLen += p.vertices.length; iLen += p.indices.length; }
      const verts = new Float32Array(vLen);
      const inds = new Uint32Array(iLen);
      let vOff = 0, iOff = 0, vBase = 0;
      for (const p of trimParts) {
        verts.set(p.vertices, vOff);
        for (let k = 0; k < p.indices.length; k++) inds[iOff + k] = p.indices[k] + vBase;
        vOff += p.vertices.length;
        iOff += p.indices.length;
        vBase += p.vertices.length / 8;
      }
      this.trimMesh = uploadMesh(dev, { vertices: verts, indices: inds });
    }

    _createBuffers() {
      const dev = this.device;
      // FrameUniforms: 4 mat4 (256) + 3 vec4 (48) + 6 vec4 (96) = 400 bytes -> 416
      this.frameUniformBuf = dev.createBuffer({
        size: 416,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      });
      this.frameUniformData = new Float32Array(104);

      this.jellyMatBuf = dev.createBuffer({
        size: 160,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      });

      this.ballBuf = dev.createBuffer({
        size: MAX_BALLS * 80,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      });
      this.ballData = new Float32Array(MAX_BALLS * 20);

      // Dynamic jelly vertex buffer (12 floats = 48 bytes per vertex: pos3, norm3, restPos3, meta3)
      this.jellyVB = dev.createBuffer({
        size: MAX_JELLY_VERTS * 12 * 4,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
      });

      // Dedicated 512x512 light-space translucent jelly caustic / shadow texture!
      this.jellyCaustTex = dev.createTexture({
        size: [512, 512],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      });
      this.jellyCaustView = this.jellyCaustTex.createView();
    }

    _createPipelines() {
      const dev = this.device;
      const meshLayout = [{
        arrayStride: 32,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' },
          { shaderLocation: 2, offset: 24, format: 'float32x2' }
        ]
      }];
      const jellyLayout = [{
        arrayStride: 48,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' },
          { shaderLocation: 2, offset: 24, format: 'float32x3' },
          { shaderLocation: 3, offset: 36, format: 'float32x3' }
        ]
      }];

      // --- Pass 1a & 1b: Shadow + Light-Space Jelly Caustic Map Pipelines ---
      const shadowMod = dev.createShaderModule({ code: SHADOW_AND_CAUSTIC_WGSL });
      const shadowBGL = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }
        ]
      });
      const shadowPL = dev.createPipelineLayout({ bindGroupLayouts: [shadowBGL] });
      this.shadowBG = dev.createBindGroup({
        layout: shadowBGL,
        entries: [
          { binding: 0, resource: { buffer: this.frameUniformBuf } },
          { binding: 1, resource: { buffer: this.ballBuf } }
        ]
      });
      const makeShadowPipe = (entry, vLayout) => dev.createRenderPipeline({
        layout: shadowPL,
        vertex: { module: shadowMod, entryPoint: entry, buffers: vLayout },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 1.5 }
      });
      this.shadowStaticPipe = makeShadowPipe('vsStatic', meshLayout);
      this.shadowBallPipe = makeShadowPipe('vsBall', meshLayout);

      this.jellyCaustPipe = dev.createRenderPipeline({
        layout: shadowPL,
        vertex: { module: shadowMod, entryPoint: 'vsJellyCaustic', buffers: jellyLayout },
        fragment: {
          module: shadowMod,
          entryPoint: 'fsJellyCaustic',
          targets: [{
            format: 'rgba16float',
            blend: {
              color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }
            }
          }]
        },
        primitive: { topology: 'triangle-list', cullMode: 'none' }
      });

      // --- Pass 2: Opaque Studio Scene Pipelines ---
      const opaqueMod = dev.createShaderModule({ code: OPAQUE_SHADER_WGSL });
      const opaqueBGL = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
          { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
          { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
          { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 5, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } }
        ]
      });
      const opaquePL = dev.createPipelineLayout({ bindGroupLayouts: [opaqueBGL] });
      this.opaqueBG = dev.createBindGroup({
        layout: opaqueBGL,
        entries: [
          { binding: 0, resource: { buffer: this.frameUniformBuf } },
          { binding: 1, resource: { buffer: this.ballBuf } },
          { binding: 2, resource: this.gpu.shadowView },
          { binding: 3, resource: this.gpu.shadowSampler },
          { binding: 4, resource: this.jellyCaustView },
          { binding: 5, resource: this.gpu.linearSampler }
        ]
      });

      this.backdropPipe = dev.createRenderPipeline({
        layout: opaquePL,
        vertex: { module: opaqueMod, entryPoint: 'vsBackdrop' },
        fragment: { module: opaqueMod, entryPoint: 'fsBackdrop', targets: [{ format: 'rgba16float' }] },
        primitive: { topology: 'triangle-list' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' }
      });

      const makeOpaqueMeshPipe = (vEntry, fEntry) => dev.createRenderPipeline({
        layout: opaquePL,
        vertex: { module: opaqueMod, entryPoint: vEntry, buffers: meshLayout },
        fragment: { module: opaqueMod, entryPoint: fEntry, targets: [{ format: 'rgba16float' }] },
        primitive: { topology: 'triangle-list', cullMode: 'back' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' }
      });
      this.benchPipe = makeOpaqueMeshPipe('vsBench', 'fsBench');
      this.trimPipe = makeOpaqueMeshPipe('vsTrim', 'fsBench');
      this.ballPipe = makeOpaqueMeshPipe('vsBall', 'fsBall');

      // --- Pass 3 & 4: Exact Path-Length Thickness + Jewel Translucent Jelly ---
      const jellyMod = dev.createShaderModule({ code: JELLY_SHADER_WGSL });
      this.jellyBGL0 = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
          { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 4, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
          { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
          { binding: 6, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
          { binding: 7, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } }
        ]
      });
      this.thickBGL1 = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } }
        ]
      });

      const thickPL = dev.createPipelineLayout({ bindGroupLayouts: [this.jellyBGL0, this.thickBGL1] });
      const jellyPL = dev.createPipelineLayout({ bindGroupLayouts: [this.jellyBGL0] });

      this.thickPipe = dev.createRenderPipeline({
        layout: thickPL,
        vertex: { module: jellyMod, entryPoint: 'vsJelly', buffers: jellyLayout },
        fragment: {
          module: jellyMod,
          entryPoint: 'fsThickness',
          targets: [{
            format: 'rgba16float',
            blend: {
              color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }
            }
          }]
        },
        primitive: { topology: 'triangle-list', cullMode: 'none' }
      });

      this.jellyPipe = dev.createRenderPipeline({
        layout: jellyPL,
        vertex: { module: jellyMod, entryPoint: 'vsJelly', buffers: jellyLayout },
        fragment: { module: jellyMod, entryPoint: 'fsJelly', targets: [{ format: 'rgba16float' }] },
        primitive: { topology: 'triangle-list', cullMode: 'back' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' }
      });

      // --- Pass 5: ACES Filmic Tonemap ---
      const tmMod = dev.createShaderModule({ code: TONEMAP_SHADER_WGSL });
      this.tonemapBGL = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } }
        ]
      });
      this.tonemapPipe = dev.createRenderPipeline({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [this.tonemapBGL] }),
        vertex: { module: tmMod, entryPoint: 'vsFull' },
        fragment: { module: tmMod, entryPoint: 'fsTonemap', targets: [{ format: this.gpu.format }] },
        primitive: { topology: 'triangle-list' }
      });
    }

    _createScreenTargets(w, h) {
      if (this.opaqueColorTex) this.opaqueColorTex.destroy();
      if (this.hdrFinalTex) this.hdrFinalTex.destroy();
      if (this.depthTex) this.depthTex.destroy();
      if (this.opaqueDepthCopyTex) this.opaqueDepthCopyTex.destroy();
      if (this.thickTex) this.thickTex.destroy();

      const dev = this.device;
      this.opaqueColorTex = dev.createTexture({
        size: [w, h],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC
      });
      this.hdrFinalTex = dev.createTexture({
        size: [w, h],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
      });
      this.depthTex = dev.createTexture({
        size: [w, h],
        format: 'depth32float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      });
      this.thickTex = dev.createTexture({
        size: [w, h],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      });

      this.opaqueColorView = this.opaqueColorTex.createView();
      this.hdrFinalView = this.hdrFinalTex.createView();
      this.depthView = this.depthTex.createView();
      this.thickView = this.thickTex.createView();

      this.jellyBG0 = dev.createBindGroup({
        layout: this.jellyBGL0,
        entries: [
          { binding: 0, resource: { buffer: this.frameUniformBuf } },
          { binding: 1, resource: { buffer: this.jellyMatBuf } },
          { binding: 2, resource: this.opaqueColorView },
          { binding: 3, resource: this.thickView },
          { binding: 4, resource: this.gpu.linearSampler },
          { binding: 5, resource: this.gpu.shadowView },
          { binding: 6, resource: this.gpu.shadowSampler },
          { binding: 7, resource: { buffer: this.ballBuf } }
        ]
      });
      // For Pass 3 (thickPipe): cannot bind thickView as texture while rendering to thickView!
      // Bind opaqueColorView as dummy binding 3 in Pass 3 (unused by fsThickness).
      this.thickBG0 = dev.createBindGroup({
        layout: this.jellyBGL0,
        entries: [
          { binding: 0, resource: { buffer: this.frameUniformBuf } },
          { binding: 1, resource: { buffer: this.jellyMatBuf } },
          { binding: 2, resource: this.opaqueColorView },
          { binding: 3, resource: this.opaqueColorView },
          { binding: 4, resource: this.gpu.linearSampler },
          { binding: 5, resource: this.gpu.shadowView },
          { binding: 6, resource: this.gpu.shadowSampler },
          { binding: 7, resource: { buffer: this.ballBuf } }
        ]
      });
      this.thickBG1 = dev.createBindGroup({
        layout: this.thickBGL1,
        entries: [
          { binding: 0, resource: this.depthView }
        ]
      });

      this.tonemapBG = dev.createBindGroup({
        layout: this.tonemapBGL,
        entries: [
          { binding: 0, resource: this.hdrFinalView },
          { binding: 1, resource: this.gpu.linearSampler }
        ]
      });
    }

    render(physics, camera) {
      const dev = this.device;
      const w = this.gpu.width, h = this.gpu.height;
      camera.updateMatrices(w / Math.max(1, h));

      const lView = Mat4.create();
      const lProj = Mat4.create();
      const lVP = Mat4.create();
      Mat4.lookAt(lView, [4.25, 8.18, 3.88], [0, 0.5, 0], [0, 1, 0]);
      Mat4.orthoZO(lProj, -4.8, 4.8, -3.8, 4.6, 1.0, 22.0);
      Mat4.multiply(lVP, lProj, lView);

      const ballCount = Math.min(physics.balls.length, MAX_BALLS);
      const fu = this.frameUniformData;
      fu.set(camera.viewProj, 0);
      fu.set(camera.invViewProj, 16);
      fu.set(camera.view, 32);
      fu.set(lVP, 48);
      fu[64] = camera.eye[0]; fu[65] = camera.eye[1]; fu[66] = camera.eye[2]; fu[67] = ballCount;
      fu[68] = w; fu[69] = h; fu[70] = 1 / w; fu[71] = 1 / h;
      fu[72] = camera.proj[10]; fu[73] = camera.proj[14]; fu[74] = physics.simTime; fu[75] = 0;

      const jm = new Float32Array(36);
      for (let i = 0; i < 3; i++) {
        const j = physics.jellies[i];
        if (j) {
          const b = j.computeBounds();
          fu[76 + i * 4] = b.cx;
          fu[76 + i * 4 + 1] = b.cy;
          fu[76 + i * 4 + 2] = b.cz;
          fu[76 + i * 4 + 3] = Math.max(b.rx, b.rz, 0.35);
          fu[88 + i * 4] = j.scatterColor[0];
          fu[88 + i * 4 + 1] = j.scatterColor[1];
          fu[88 + i * 4 + 2] = j.scatterColor[2];
          fu[88 + i * 4 + 3] = 1.0;

          jm[i * 4] = j.absorption[0]; jm[i * 4 + 1] = j.absorption[1]; jm[i * 4 + 2] = j.absorption[2];
          jm[12 + i * 4] = j.scatterColor[0]; jm[12 + i * 4 + 1] = j.scatterColor[1]; jm[12 + i * 4 + 2] = j.scatterColor[2];
          jm[24 + i * 4] = j.baseTint[0]; jm[24 + i * 4 + 1] = j.baseTint[1]; jm[24 + i * 4 + 2] = j.baseTint[2];
        } else {
          fu[88 + i * 4 + 3] = 0.0;
        }
      }
      dev.queue.writeBuffer(this.frameUniformBuf, 0, fu);
      dev.queue.writeBuffer(this.jellyMatBuf, 0, jm);

      const tmpMat = Mat4.create();
      for (let i = 0; i < ballCount; i++) {
        const b = physics.balls[i];
        Mat4.fromRotationTranslationScale(tmpMat, b.quat, b.pos, [b.radius, b.radius, b.radius]);
        this.ballData.set(tmpMat, i * 20);
        this.ballData[i * 20 + 16] = b.material;
        this.ballData[i * 20 + 17] = b.radius;
      }
      if (ballCount > 0) {
        dev.queue.writeBuffer(this.ballBuf, 0, this.ballData.subarray(0, ballCount * 20));
      }

      const jVertCount = Math.min(physics.renderVertCount, MAX_JELLY_VERTS);
      if (jVertCount > 0) {
        dev.queue.writeBuffer(this.jellyVB, 0, physics.renderVerts.subarray(0, jVertCount * 12));
      }

      const enc = dev.createCommandEncoder();

      // --- Pass 1a: Opaque Shadow Map (Bench + Heavy Rigid Balls) ---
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
        pass.setPipeline(this.shadowStaticPipe);
        pass.setVertexBuffer(0, this.benchMesh.vb);
        pass.setIndexBuffer(this.benchMesh.ib, 'uint32');
        pass.drawIndexed(this.benchMesh.indexCount);

        if (ballCount > 0) {
          pass.setPipeline(this.shadowBallPipe);
          pass.setVertexBuffer(0, this.gpu.sphereMesh.vb);
          pass.setIndexBuffer(this.gpu.sphereMesh.ib, 'uint32');
          pass.drawIndexed(this.gpu.sphereMesh.indexCount, ballCount);
        }
        pass.end();
      }

      // --- Pass 1b: Light-Space Translucent Colored Jelly Caustic & Shadow Map ---
      {
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: this.jellyCaustView,
            clearValue: { r: 0, g: 0, b: 0, a: 0 },
            loadOp: 'clear',
            storeOp: 'store'
          }]
        });
        if (jVertCount > 0) {
          pass.setBindGroup(0, this.shadowBG);
          pass.setPipeline(this.jellyCaustPipe);
          pass.setVertexBuffer(0, this.jellyVB);
          pass.draw(jVertCount);
        }
        pass.end();
      }

      // --- Pass 2: Opaque Studio Scene (Cyclorama + Honed Stone Bench with Live Caustics + Trim + Rigid Balls) ---
      {
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: this.opaqueColorView,
            clearValue: { r: 0.08, g: 0.10, b: 0.13, a: 1 },
            loadOp: 'clear',
            storeOp: 'store'
          }],
          depthStencilAttachment: {
            view: this.depthView,
            depthClearValue: 1.0,
            depthLoadOp: 'clear',
            depthStoreOp: 'store'
          }
        });
        pass.setBindGroup(0, this.opaqueBG);

        pass.setPipeline(this.backdropPipe);
        pass.draw(3);

        pass.setPipeline(this.benchPipe);
        pass.setVertexBuffer(0, this.benchMesh.vb);
        pass.setIndexBuffer(this.benchMesh.ib, 'uint32');
        pass.drawIndexed(this.benchMesh.indexCount);

        pass.setPipeline(this.trimPipe);
        pass.setVertexBuffer(0, this.trimMesh.vb);
        pass.setIndexBuffer(this.trimMesh.ib, 'uint32');
        pass.drawIndexed(this.trimMesh.indexCount);

        if (ballCount > 0) {
          pass.setPipeline(this.ballPipe);
          pass.setVertexBuffer(0, this.gpu.sphereMesh.vb);
          pass.setIndexBuffer(this.gpu.sphereMesh.ib, 'uint32');
          pass.drawIndexed(this.gpu.sphereMesh.indexCount, ballCount);
        }
        pass.end();
      }

      // --- Pass 3: Exact Physical Ray-Path Optical Thickness (clamped at opaqueDepthTex) ---
      if (jVertCount > 0) {
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: this.thickView,
            clearValue: { r: 0, g: 0, b: 0, a: 0 },
            loadOp: 'clear',
            storeOp: 'store'
          }]
        });
        pass.setBindGroup(0, this.thickBG0);
        pass.setBindGroup(1, this.thickBG1);
        pass.setPipeline(this.thickPipe);
        pass.setVertexBuffer(0, this.jellyVB);
        pass.draw(jVertCount);
        pass.end();
      }

      // Copy opaque HDR buffer to hdrFinalTex so Pass 4 can sample opaqueColorTex for chromatic refraction!
      enc.copyTextureToTexture(
        { texture: this.opaqueColorTex },
        { texture: this.hdrFinalTex },
        [w, h, 1]
      );

      // --- Pass 4: Crystal-Clear Jewel Translucent Gelatin onto hdrFinalTex ---
      if (jVertCount > 0) {
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: this.hdrFinalView,
            loadOp: 'load',
            storeOp: 'store'
          }],
          depthStencilAttachment: {
            view: this.depthView,
            depthLoadOp: 'load',
            depthStoreOp: 'store'
          }
        });
        pass.setBindGroup(0, this.jellyBG0);
        pass.setPipeline(this.jellyPipe);
        pass.setVertexBuffer(0, this.jellyVB);
        pass.draw(jVertCount);
        pass.end();
      }

      // --- Pass 5: ACES Filmic Tonemap -> Swapchain ---
      {
        const swapView = this.gpu.context.getCurrentTexture().createView();
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: swapView,
            clearValue: { r: 0.08, g: 0.10, b: 0.13, a: 1 },
            loadOp: 'clear',
            storeOp: 'store'
          }]
        });
        pass.setBindGroup(0, this.tonemapBG);
        pass.setPipeline(this.tonemapPipe);
        pass.draw(3);
        pass.end();
      }

      dev.queue.submit([enc.finish()]);
    }
  }

  App.Scene1Renderer = Scene1Renderer;
})(window);
