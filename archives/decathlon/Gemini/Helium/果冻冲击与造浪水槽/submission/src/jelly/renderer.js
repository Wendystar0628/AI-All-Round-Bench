// Scene 1 WebGPU Renderer: Sunlit Architectural Studio + Terrazzo Lab Table + Colored Jelly Caustic Shadows
// + PBR Heavy Impact Spheres + Translucent Beer-Lambert SSS Jelly with Refraction, Fresnel, & Wet Fracture Sheen.

import { createBuffer, createShaderModuleChecked, createTexture2D } from '../core/gpu.js';
import { mat4LookAt, mat4Mul, mat4Ortho } from '../core/math.js';

const STUDIO_ENV_WGSL = /* wgsl */`
fn rectSoftbox(d: vec3<f32>, centerDir: vec3<f32>, rightDir: vec3<f32>, upDir: vec3<f32>, hw: f32, hh: f32, soft: f32) -> f32 {
  let z = dot(d, centerDir);
  if (z <= 0.05) { return 0.0; }
  let x = dot(d, rightDir) / z;
  let y = dot(d, upDir) / z;
  let mx = 1.0 - smoothstep(hw - soft, hw + soft, abs(x));
  let my = 1.0 - smoothstep(hh - soft, hh + soft, abs(y));
  return mx * my;
}

fn sampleStudioEnv(dir: vec3<f32>) -> vec3<f32> {
  let d = normalize(dir);
  let y = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  // Deep refined architectural gallery backdrop
  var col = mix(vec3<f32>(0.024, 0.030, 0.042), vec3<f32>(0.088, 0.114, 0.154), smoothstep(0.0, 0.48, y));
  col = mix(col, vec3<f32>(0.038, 0.054, 0.080), smoothstep(0.55, 1.0, y));

  // Clean side-angled feathered gallery scrims (soft broad studio dome — zero harsh crescent stripes!)
  let overhead = rectSoftbox(d, normalize(vec3<f32>(0.0, 0.90, -0.44)), vec3<f32>(1.0, 0.0, 0.0), normalize(vec3<f32>(0.0, 0.44, 0.90)), 1.18, 0.44, 0.54);
  col += vec3<f32>(0.62, 0.63, 0.64) * overhead;

  // Tall warm side studio window scrim
  let kC = normalize(vec3<f32>(0.82, 0.56, 0.22));
  let kR = normalize(cross(vec3<f32>(0.0, 1.0, 0.0), kC));
  let kU = cross(kC, kR);
  col += vec3<f32>(1.76, 1.66, 1.46) * rectSoftbox(d, kC, kR, kU, 0.24, 0.46, 0.30);
  col += vec3<f32>(0.24, 0.22, 0.18) * pow(max(dot(d, kC), 0.0), 8.0);

  // Subtle cool back-left architectural rim window
  let rC = normalize(vec3<f32>(-0.84, 0.44, -0.26));
  let rR = normalize(cross(vec3<f32>(0.0, 1.0, 0.0), rC));
  let rU = cross(rC, rR);
  col += vec3<f32>(0.62, 0.88, 1.25) * rectSoftbox(d, rC, rR, rU, 0.30, 0.52, 0.30);

  let bounce = smoothstep(0.05, -0.45, d.y);
  col += vec3<f32>(0.045, 0.050, 0.058) * bounce;
  return col;
}

fn ggxD(ndh: f32, rough: f32) -> f32 {
  let a = rough * rough;
  let a2 = a * a;
  let d = (ndh * ndh) * (a2 - 1.0) + 1.0;
  return a2 / (3.14159265 * d * d + 1e-5);
}

fn fresnelSchlick(cosTheta: f32, f0: vec3<f32>) -> vec3<f32> {
  return f0 + (vec3<f32>(1.0) - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}
`;

const JELLY_COMMON_WGSL = /* wgsl */`
struct Uniforms {
  viewProj: mat4x4<f32>,
  view: mat4x4<f32>,
  proj: mat4x4<f32>,
  invViewProj: mat4x4<f32>,
  lightVP: mat4x4<f32>,
  camPos: vec4<f32>,
  lightDir: vec4<f32>,
  screenSize: vec4<f32>, // w, h, 1/w, 1/h
  timeParams: vec4<f32>, // time, exposure, tableHalfX, tableHalfZ
};
`;

const OPAQUE_WGSL = /* wgsl */`
${JELLY_COMMON_WGSL}
${STUDIO_ENV_WGSL}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var shadowTex: texture_depth_2d;
@group(0) @binding(2) var shadowSamp: sampler_comparison;
@group(0) @binding(3) var jellyShadowTex: texture_2d<f32>;
@group(0) @binding(4) var linearSamp: sampler;

struct VSIn {
  @location(0) pos: vec3<f32>,
  @location(1) norm: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) matId: f32, // 0=table, 1=plinthSide, 2=brass, 3=iron, 4=granite, 5=chrome, 6=fleck
};

struct VSOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) matId: f32,
  @location(4) localPos: vec3<f32>,
};

@vertex
fn vsShadow(@location(0) pos: vec3<f32>) -> @builtin(position) vec4<f32> {
  return u.lightVP * vec4<f32>(pos, 1.0);
}

@vertex
fn vsMain(in: VSIn) -> VSOut {
  var out: VSOut;
  out.clipPos = u.viewProj * vec4<f32>(in.pos, 1.0);
  out.worldPos = in.pos;
  out.normal = in.norm;
  out.uv = in.uv;
  out.matId = in.matId;
  out.localPos = in.pos;
  return out;
}

// Procedural hash noise for terrazzo stone & granite
fn hash21(p: vec2<f32>) -> f32 {
  var q = fract(p * vec2<f32>(123.34, 456.21));
  q += dot(q, q + 45.32);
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

fn sampleShadow(worldPos: vec3<f32>, N: vec3<f32>, receiveJellyTint: bool) -> vec3<f32> {
  let biased = worldPos + N * 0.018;
  let lp = u.lightVP * vec4<f32>(biased, 1.0);
  let ndc = lp.xyz / lp.w;
  let uv = vec2<f32>(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || ndc.z > 1.0) {
    return vec3<f32>(1.0);
  }
  // 3x3 PCF soft opaque shadow
  let texel = 1.0 / 2048.0;
  var occ = 0.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      occ += textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2<f32>(f32(dx), f32(dy)) * texel * 1.4, ndc.z - 0.0012);
    }
  }
  occ /= 9.0;

  if (!receiveJellyTint) {
    return vec3<f32>(occ);
  }
  // Translucent stained-glass jelly shadow transmission (cast onto the tabletop beneath specimens)
  let js = textureSampleLevel(jellyShadowTex, linearSamp, uv, 0.0);
  let jsAbs = max(js.rgb, vec3<f32>(0.0));
  let trans = exp(-jsAbs * 2.85);
  // Subtle caustic focal highlight near thinner curved rim of jelly shadow
  let focusBoost = mix(1.0, 1.24, clamp(js.a * 1.6, 0.0, 1.0) * (1.0 - clamp(length(jsAbs) * 0.65, 0.0, 0.85)));
  return occ * trans * focusBoost;
}

@fragment
fn fsMain(in: VSOut) -> @location(0) vec4<f32> {
  let N = normalize(in.normal);
  let V = normalize(u.camPos.xyz - in.worldPos);
  let L = normalize(u.lightDir.xyz);
  let H = normalize(V + L);

  // Compute derivatives in uniform control flow for anti-aliased gridlines
  let pXZ = in.worldPos.xz;
  let fwMaj = fwidth(pXZ);
  let fwMin = fwidth(pXZ * 4.0);

  var albedo = vec3<f32>(0.76, 0.74, 0.70);
  var rough = 0.78;
  var metal = 0.0;

  let m = i32(round(in.matId));
  if (m == 0) {
    // Smooth organic honed limestone / subtle terrazzo tabletop (zero blocky pixels!)
    let p = pXZ;
    let n1 = valueNoise(p * 2.4);
    let n2 = valueNoise(p * 8.5 + vec2<f32>(4.1, 7.3));
    let n3 = valueNoise(p * 26.0 + vec2<f32>(11.2, 3.8));
    let fleck = smoothstep(0.74, 0.86, valueNoise(p * 34.0 + vec2<f32>(2.7, 9.1)));
    let lightFleck = smoothstep(0.76, 0.88, valueNoise(p * 29.0 + vec2<f32>(18.3, 5.4)));
    albedo = mix(vec3<f32>(0.33, 0.33, 0.32), vec3<f32>(0.42, 0.41, 0.39), n1 * 0.50 + n2 * 0.32 + n3 * 0.18);
    albedo = mix(albedo, vec3<f32>(0.22, 0.23, 0.24), fleck * 0.34);
    albedo = mix(albedo, vec3<f32>(0.52, 0.50, 0.46), lightFleck * 0.30);

    // Crisp inlaid laboratory millimeter gridlines
    let gridMajor = abs(fract(p + 0.5) - 0.5);
    let fw = fwMaj;
    let lineMaj = 1.0 - smoothstep(0.0, max(fw.x, 0.008) * 1.4, min(gridMajor.x, gridMajor.y));
    let subP = p * 4.0;
    let gridMin = abs(fract(subP + 0.5) - 0.5);
    let lineMin = 1.0 - smoothstep(0.0, max(fwMin.x, 0.025) * 1.3, min(gridMin.x, gridMin.y));
    albedo = mix(albedo, vec3<f32>(0.15, 0.17, 0.20), lineMin * 0.22 + lineMaj * 0.52);

    // Subtle darkened perimeter border bevel
    let ex = abs(p.x) / u.timeParams.z;
    let ez = abs(p.y) / u.timeParams.w;
    let border = smoothstep(0.94, 0.995, max(ex, ez));
    albedo = mix(albedo, vec3<f32>(0.12, 0.14, 0.17), border * 0.72);

    rough = 0.80 - lineMaj * 0.18;
    // Specimen placement calibration rings
    let r0 = 1.0 - smoothstep(0.0, 0.015, abs(length(p) - 0.98));
    let rL = 1.0 - smoothstep(0.0, 0.014, abs(length(p - vec2<f32>(-2.18, -0.22)) - 0.86));
    let rR = 1.0 - smoothstep(0.0, 0.014, abs(length(p - vec2<f32>(2.12, -0.05)) - 0.64));
    albedo = mix(albedo, vec3<f32>(0.16, 0.19, 0.23), max(r0, max(rL, rR)) * 0.52);
  } else if (m == 1) {
    // Dark brushed anodized aluminum plinth skirt
    let streak = valueNoise(vec2<f32>(in.worldPos.x * 2.5 + in.worldPos.z * 2.5, in.worldPos.y * 42.0));
    albedo = mix(vec3<f32>(0.05, 0.06, 0.08), vec3<f32>(0.09, 0.11, 0.14), streak);
    metal = 0.85;
    rough = 0.34;
  } else if (m == 2) {
    // Rich brushed machined brass heavy ball
    let ring = 0.5 + 0.5 * sin(in.uv.y * 110.0);
    albedo = mix(vec3<f32>(0.78, 0.49, 0.11), vec3<f32>(0.92, 0.64, 0.18), ring * 0.45);
    metal = 0.94;
    rough = 0.22 + ring * 0.06;
  } else if (m == 3) {
    // Forged dark cast iron wrecking ball
    let pit = valueNoise(in.uv * 48.0);
    albedo = mix(vec3<f32>(0.08, 0.09, 0.11), vec3<f32>(0.16, 0.18, 0.21), pit);
    metal = 0.85;
    rough = 0.48 + (1.0 - pit) * 0.18;
  } else if (m == 4) {
    // Smooth organic speckled granite stone sphere (zero square dots!)
    let n1 = valueNoise(in.uv * 16.0);
    let n2 = valueNoise(in.uv * 42.0 + vec2<f32>(5.2, 8.7));
    let micas = smoothstep(0.70, 0.85, valueNoise(in.uv * 68.0));
    albedo = mix(vec3<f32>(0.26, 0.26, 0.27), vec3<f32>(0.50, 0.48, 0.45), n1 * 0.58 + n2 * 0.42);
    albedo = mix(albedo, vec3<f32>(0.10, 0.10, 0.12), micas * 0.65);
    metal = 0.02;
    rough = 0.78;
  } else if (m == 5) {
    // Mirror chrome steel sphere
    albedo = vec3<f32>(0.84, 0.87, 0.90);
    metal = 1.0;
    rough = 0.08;
  }

  let sh = sampleShadow(in.worldPos, N, m == 0);
  let ndl = max(dot(N, L), 0.0);
  let ndv = max(dot(N, V), 0.001);
  let ndh = max(dot(N, H), 0.0);

  let f0 = mix(vec3<f32>(0.04), albedo, metal);
  let F = fresnelSchlick(max(dot(H, V), 0.0), f0);
  let D = ggxD(ndh, max(rough, 0.04));
  let spec = D * F * (0.25 / max(ndv, 0.08));

  let keyCol = vec3<f32>(3.05, 2.82, 2.48);
  let diff = (1.0 - metal) * albedo / 3.14159265;
  var color = (diff * keyCol + spec * keyCol * 0.72) * ndl * sh;

  // Roughness-attenuated ambient studio IBL (strong shadow contrast!)
  let envDiff = sampleStudioEnv(N) * (1.0 - metal) * albedo * 0.24;
  let R = reflect(-V, N);
  let envTint = mix(vec3<f32>(1.0), albedo, metal);
  let envSpec = sampleStudioEnv(R) * envTint * fresnelSchlick(ndv, f0) * (pow(clamp(1.0 - rough, 0.0, 1.0), 2.1) * 0.92 + 0.04);
  color += envDiff + envSpec;

  // Subtle cool back-rim fill
  let rimL = normalize(vec3<f32>(-0.7, 0.45, -0.55));
  color += diff * vec3<f32>(0.30, 0.44, 0.66) * max(dot(N, rimL), 0.0) * 0.36;

  return vec4<f32>(color, 1.0);
}

// Studio cyclorama background
struct BgOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) ndc: vec2<f32>,
};

@vertex
fn vsBg(@builtin(vertex_index) vid: u32) -> BgOut {
  var p = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0)
  );
  var out: BgOut;
  let xy = p[vid];
  out.pos = vec4<f32>(xy, 0.9999, 1.0);
  out.ndc = xy;
  return out;
}

@fragment
fn fsBg(in: BgOut) -> @location(0) vec4<f32> {
  let farW = u.invViewProj * vec4<f32>(in.ndc, 1.0, 1.0);
  let dir = normalize(farW.xyz / farW.w - u.camPos.xyz);
  var col = sampleStudioEnv(dir) * 0.95;
  // Soft gallery backdrop spotlight halo behind the specimens
  let d = in.ndc * vec2<f32>(0.85, 1.35) - vec2<f32>(0.0, 0.04);
  col += vec3<f32>(0.09, 0.12, 0.16) * exp(-dot(d, d) * 1.65);
  return vec4<f32>(col, 1.0);
}
`;

// Translucent Jelly Vertex format: pos(3), norm(3), color(3), meta(3: isFracture, damage, restHash) = 12 floats = 48 bytes
const JELLY_STRIDE = 48;

const JELLY_WGSL = /* wgsl */`
${JELLY_COMMON_WGSL}
${STUDIO_ENV_WGSL}

struct JVSIn {
  @location(0) pos: vec3<f32>,
  @location(1) norm: vec3<f32>,
  @location(2) color: vec3<f32>,
  @location(3) jInfo: vec3<f32>, // x: isFracture, y: damage, z: seed
};

struct JVSOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color: vec3<f32>,
  @location(3) jInfo: vec3<f32>,
  @location(4) viewZ: f32,
};

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var opaqueTex: texture_2d<f32>;
@group(0) @binding(2) var opaqueDepthTex: texture_depth_2d;
@group(0) @binding(3) var thickTex: texture_2d<f32>;
@group(0) @binding(4) var linearSamp: sampler;
@group(0) @binding(5) var shadowTex: texture_depth_2d;
@group(0) @binding(6) var shadowSamp: sampler_comparison;

@vertex
fn vsJelly(in: JVSIn) -> JVSOut {
  var out: JVSOut;
  let vp = u.view * vec4<f32>(in.pos, 1.0);
  out.clipPos = u.proj * vp;
  out.worldPos = in.pos;
  out.normal = in.norm;
  out.color = in.color;
  out.jInfo = in.jInfo;
  out.viewZ = -vp.z;
  return out;
}

@vertex
fn vsJellyShadow(in: JVSIn) -> JVSOut {
  var out: JVSOut;
  let lp = u.lightVP * vec4<f32>(in.pos, 1.0);
  out.clipPos = lp;
  out.worldPos = in.pos;
  out.normal = in.norm;
  out.color = in.color;
  out.jInfo = in.jInfo;
  out.viewZ = lp.z;
  return out;
}

// Signed thickness accumulation into light/camera texture
@fragment
fn fsThickness(in: JVSOut, @builtin(front_facing) isFront: bool) -> @location(0) vec4<f32> {
  // Back faces add +z, front faces subtract -z -> true optical ray path length through volume!
  let s = select(1.0, -1.0, isFront);
  let d = clamp(in.viewZ, 0.0, 40.0);
  // Subtle boost on damaged regions for optical clouding
  let absColor = (vec3<f32>(1.0) - in.color * 0.92);
  return vec4<f32>(absColor * s * d * 0.35, s * d);
}

@fragment
fn fsJellyShadow(in: JVSOut, @builtin(front_facing) isFront: bool) -> @location(0) vec4<f32> {
  let s = select(1.0, -1.0, isFront);
  let d = clamp(in.viewZ, 0.0, 1.0) * 10.5;
  let absCol = (vec3<f32>(1.04) - in.color * 0.96) * 1.45;
  return vec4<f32>(absCol * s * d, select(0.0, 1.0, isFront) * 0.6);
}

fn hash31(p: vec3<f32>) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn jellyShadowTest(worldPos: vec3<f32>, N: vec3<f32>) -> f32 {
  let lp = u.lightVP * vec4<f32>(worldPos + N * 0.03, 1.0);
  let ndc = lp.xyz / lp.w;
  let suv = vec2<f32>(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  let ok = suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0;
  let sc = textureSampleCompareLevel(shadowTex, shadowSamp, clamp(suv, vec2<f32>(0.0), vec2<f32>(1.0)), ndc.z - 0.002);
  return select(1.0, sc, ok);
}

@fragment
fn fsJelly(in: JVSOut, @builtin(front_facing) isFront: bool) -> @location(0) vec4<f32> {
  var N = normalize(in.normal);
  if (!isFront) { N = -N; }
  let V = normalize(u.camPos.xyz - in.worldPos);
  let L = normalize(u.lightDir.xyz);

  let isCrack = in.jInfo.x;
  let damage = in.jInfo.y;

  // Procedural crystalline micro-facet tear bump on newly fractured interior faces!
  if (isCrack > 0.5) {
    let p = in.worldPos * 24.0;
    let bx = hash31(floor(p) + vec3<f32>(1.7, 0.0, 0.0)) - 0.5;
    let by = hash31(floor(p) + vec3<f32>(0.0, 2.3, 0.0)) - 0.5;
    let bz = hash31(floor(p) + vec3<f32>(0.0, 0.0, 3.1)) - 0.5;
    N = normalize(N + vec3<f32>(bx, by, bz) * 0.24);
  }

  let uv = in.clipPos.xy * u.screenSize.zw;
  let thickRaw = textureSampleLevel(thickTex, linearSamp, uv, 0.0).a;
  // Clamp thickness to sensible volumetric range (0.08..2.6m)
  let thickness = clamp(abs(thickRaw), 0.10, 2.4);

  // View-space normal for crisp optical refraction distortion
  let vNorm = (u.view * vec4<f32>(N, 0.0)).xyz;
  let refrStr = (0.026 + thickness * 0.018) * (1.0 - isCrack * 0.35);
  var refrUV = clamp(uv + vNorm.xy * refrStr, vec2<f32>(0.002), vec2<f32>(0.998));

  // Prevent refraction halos from foreground unoccluded objects
  let bgDepthRefr = textureLoad(opaqueDepthTex, vec2<i32>(refrUV * u.screenSize.xy), 0);
  if (bgDepthRefr < in.clipPos.z) {
    refrUV = uv;
  }
  let bgCol = textureSampleLevel(opaqueTex, linearSamp, refrUV, 0.0).rgb;

  // Deep jewel-like Beer-Lambert optical color absorption (vivid translucent fruit gelatin!)
  let absCoeff = (vec3<f32>(1.12) - in.color * 1.02) * 3.45;
  let thickEff = clamp(thickness, 0.18, 2.2) * select(0.74, 0.56, isCrack > 0.5);
  let transmit = exp(-absCoeff * thickEff);
  var bodyCol = bgCol * transmit * 1.22;

  // Subtle internal scattering + luminous backlit glow (vivid through thin ridges & flutes!)
  let shadowCheck = jellyShadowTest(in.worldPos, N);
  let backLight = pow(clamp(dot(V, -L + N * 0.42), 0.0, 1.0), 2.8);
  let wrapDiff = max(0.0, (dot(N, L) + 0.38) / 1.38);
  let coreTint = in.color * (0.18 + 0.48 * wrapDiff * (0.28 + 0.72 * shadowCheck));
  let sssRim = in.color * (1.32 * backLight * exp(-thickness * 0.46));
  bodyCol += coreTint * 0.66 + sssRim * 0.58;

  // Delicate internal stress-crazing glimmer right near incipient cracks (no flat paint!)
  let craze = smoothstep(0.48, 0.98, damage) * (1.0 - isCrack * 0.90);
  bodyCol = mix(bodyCol, in.color * 0.82 + vec3<f32>(0.24, 0.22, 0.24), craze * 0.07);

  // Fresnel glossy reflections (wet molded gelatin IOR ~ 1.43 => crisp edge gleam, clear core!)
  let ndv = max(dot(N, V), 0.001);
  let f0 = select(vec3<f32>(0.026), vec3<f32>(0.055), isCrack > 0.5);
  let F = fresnelSchlick(ndv, f0);
  let R = reflect(-V, N);
  let envR = sampleStudioEnv(R);

  // Crisp mirror-wet specular highlights
  let H = normalize(V + L);
  let ndh = max(dot(N, H), 0.0);
  let rough = select(0.044, 0.105, isCrack > 0.5);
  let specKey = ggxD(ndh, rough) * F * max(dot(N, L), 0.0) * vec3<f32>(3.4, 3.1, 2.75) * 0.46 * (0.25 + 0.75 * shadowCheck);

  let L2 = normalize(vec3<f32>(-0.74, 0.50, -0.46));
  let H2 = normalize(V + L2);
  let specRim = ggxD(max(dot(N, H2), 0.0), 0.08) * F * vec3<f32>(1.3, 1.7, 2.2) * 0.32;

  var col = mix(bodyCol, envR * 1.08, clamp(F * 0.98, vec3<f32>(0.0), vec3<f32>(0.76))) + specKey + specRim;
  if (isCrack > 0.5) {
    // Gleaming wet translucent cut-gelatin facet edge (deep jewel depth + razor wet rim glint, zero milky pink!)
    let edge = pow(1.0 - ndv, 4.2);
    col = col * 0.78 + in.color * (0.04 + 0.10 * wrapDiff) + vec3<f32>(1.0, 0.88, 0.90) * edge * 0.28;
  }

  // Rich silhouette contour framing for unmistakable 3D volume
  let contour = mix(0.62, 1.0, smoothstep(0.0, 0.34, ndv));
  col *= select(contour, 0.52, !isFront);

  return vec4<f32>(col, select(1.0, 0.28, !isFront));
}
`;

// Helper: build sphere mesh [pos(3), norm(3), uv(2), matId(1)]
function buildSphereMesh(radius, matId, segs = 28, rings = 20) {
  const verts = [];
  const idx = [];
  for (let r = 0; r <= rings; r++) {
    const v = r / rings;
    const phi = v * Math.PI;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const theta = u * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      verts.push(nx * radius, ny * radius, nz * radius, nx, ny, nz, u, v, matId);
    }
  }
  const stride = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  return { verts: new Float32Array(verts), idx: new Uint16Array(idx) };
}

function buildBoxTable(halfX, halfZ, height) {
  const v = [];
  const i = [];
  const pushQuad = (p0, p1, p2, p3, n, matId) => {
    const base = v.length / 9;
    v.push(...p0, ...n, 0, 0, matId);
    v.push(...p1, ...n, 1, 0, matId);
    v.push(...p2, ...n, 1, 1, matId);
    v.push(...p3, ...n, 0, 1, matId);
    i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  // Top matte limestone surface (y = 0)
  pushQuad([-halfX, 0, halfZ], [halfX, 0, halfZ], [halfX, 0, -halfZ], [-halfX, 0, -halfZ], [0, 1, 0], 0);
  // Chamfered plinth sides (dark anodized aluminum)
  pushQuad([-halfX, -height, halfZ], [halfX, -height, halfZ], [halfX, 0, halfZ], [-halfX, 0, halfZ], [0, 0, 1], 1);
  pushQuad([halfX, -height, -halfZ], [-halfX, -height, -halfZ], [-halfX, 0, -halfZ], [halfX, 0, -halfZ], [0, 0, -1], 1);
  pushQuad([-halfX, -height, -halfZ], [-halfX, -height, halfZ], [-halfX, 0, halfZ], [-halfX, 0, -halfZ], [-1, 0, 0], 1);
  pushQuad([halfX, -height, halfZ], [halfX, -height, -halfZ], [halfX, 0, -halfZ], [halfX, 0, halfZ], [1, 0, 0], 1);
  // Subtle lower recessed architectural pedestal base
  const bx = halfX - 0.55, bz = halfZ - 0.45, y0 = -height, y1 = -4.2;
  pushQuad([-bx, y1, bz], [bx, y1, bz], [bx, y0, bz], [-bx, y0, bz], [0, 0, 1], 1);
  pushQuad([bx, y1, -bz], [-bx, y1, -bz], [-bx, y0, -bz], [bx, y0, -bz], [0, 0, -1], 1);
  pushQuad([-bx, y1, -bz], [-bx, y1, bz], [-bx, y0, bz], [-bx, y0, -bz], [-1, 0, 0], 1);
  pushQuad([bx, y1, bz], [bx, y1, -bz], [bx, y0, -bz], [bx, y0, bz], [1, 0, 0], 1);
  return { verts: new Float32Array(v), idx: new Uint16Array(i) };
}

function rotateByQuat(v, q) {
  const x = v[0], y = v[1], z = v[2];
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  return [
    x + qw * tx + (qy * tz - qz * ty),
    y + qw * ty + (qz * tx - qx * tz),
    z + qw * tz + (qx * ty - qy * tx),
  ];
}

export class JellyRenderer {
  constructor(device) {
    this.device = device;
    this.width = 0;
    this.height = 0;

    this.uBuf = device.createBuffer({
      size: 400, // 5 mat4 (320) + 4 vec4 (64) = 384 -> align 400
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // Dynamic buffers for balls & table & jelly triangles
    this.tableMesh = buildBoxTable(4.75, 2.75, 0.28);
    this.tableVB = createBuffer(device, this.tableMesh.verts.byteLength, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, this.tableMesh.verts);
    this.tableIB = createBuffer(device, this.tableMesh.idx.byteLength, GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, this.tableMesh.idx);

    this.unitSphere = buildSphereMesh(1.0, 2, 26, 18);
    this.maxBalls = 24;
    this.maxBallsVerts = this.maxBalls * (this.unitSphere.verts.length / 9);
    this.maxBallsIdx = this.maxBalls * this.unitSphere.idx.length;
    this.ballsVBData = new Float32Array(this.maxBallsVerts * 9);
    this.ballsIBData = new Uint16Array(this.maxBallsIdx);
    this.ballsVB = device.createBuffer({ size: this.ballsVBData.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    this.ballsIB = device.createBuffer({ size: this.ballsIBData.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });

    // Generous dynamic jelly vertex buffer (up to 48,000 vertices = 16,000 triangles!)
    this.maxJellyVerts = 48000;
    this.jellyData = new Float32Array(this.maxJellyVerts * 12);
    this.jellyVB = device.createBuffer({ size: this.jellyData.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });

    // Flecks (rendered using tiny jelly vertex triangles — simple tetra/octahedral gems inside jellyVB!)
    this.lightView = new Float32Array(16);
    this.lightProj = new Float32Array(16);
    this.lightVP = new Float32Array(16);
    this._uData = new Float32Array(96);
    this.lightDir = [0.58, 0.72, 0.38];

    this.shadowTex = createTexture2D(
      device, 2048, 2048, 'depth32float',
      GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, 1, 'jShadow',
    );
    this.shadowView = this.shadowTex.createView();
    this.shadowSamp = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
    this.linearSamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });

    this.jellyShadowTex = createTexture2D(
      device, 512, 512, 'rgba16float',
      GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, 1, 'jColorShadow',
    );
    this.jellyShadowView = this.jellyShadowTex.createView();
  }

  async init() {
    const opMod = await createShaderModuleChecked(this.device, OPAQUE_WGSL, 'jelly-opaque');
    const jMod = await createShaderModuleChecked(this.device, JELLY_WGSL, 'jelly-trans');

    const opaqueVBL = {
      arrayStride: 36,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x3' },
        { shaderLocation: 2, offset: 24, format: 'float32x2' },
        { shaderLocation: 3, offset: 32, format: 'float32' },
      ],
    };

    this.pShadow = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: opMod, entryPoint: 'vsShadow', buffers: [{ arrayStride: 36, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 1, depthBiasSlopeScale: 1.5 },
    });

    this.pBg = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: opMod, entryPoint: 'vsBg' },
      fragment: { module: opMod, entryPoint: 'fsBg', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' },
    });

    this.pOpaque = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: opMod, entryPoint: 'vsMain', buffers: [opaqueVBL] },
      fragment: { module: opMod, entryPoint: 'fsMain', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    const jellyVBL = {
      arrayStride: JELLY_STRIDE,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x3' },
        { shaderLocation: 2, offset: 24, format: 'float32x3' },
        { shaderLocation: 3, offset: 36, format: 'float32x3' },
      ],
    };

    this.pJellyShadow = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: jMod, entryPoint: 'vsJellyShadow', buffers: [jellyVBL] },
      fragment: {
        module: jMod,
        entryPoint: 'fsJellyShadow',
        targets: [{
          format: 'rgba16float',
          blend: {
            color: { operation: 'add', srcFactor: 'one', dstFactor: 'one' },
            alpha: { operation: 'add', srcFactor: 'one', dstFactor: 'one' },
          },
        }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
    });

    this.pThickness = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: jMod, entryPoint: 'vsJelly', buffers: [jellyVBL] },
      fragment: {
        module: jMod,
        entryPoint: 'fsThickness',
        targets: [{
          format: 'rgba16float',
          blend: {
            color: { operation: 'add', srcFactor: 'one', dstFactor: 'one' },
            alpha: { operation: 'add', srcFactor: 'one', dstFactor: 'one' },
          },
        }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' },
    });

    this.pJellyBack = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: jMod, entryPoint: 'vsJelly', buffers: [jellyVBL] },
      fragment: {
        module: jMod,
        entryPoint: 'fsJelly',
        targets: [{
          format: 'rgba16float',
          blend: {
            color: { operation: 'add', srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
            alpha: { operation: 'add', srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
          },
        }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'front' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' },
    });

    this.pJelly = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: jMod, entryPoint: 'vsJelly', buffers: [jellyVBL] },
      fragment: { module: jMod, entryPoint: 'fsJelly', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    this.bgShadow = this.device.createBindGroup({
      layout: this.pShadow.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uBuf } }],
    });
    this.bgBg = this.device.createBindGroup({
      layout: this.pBg.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uBuf } }],
    });
    this.bgOpaque = this.device.createBindGroup({
      layout: this.pOpaque.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uBuf } },
        { binding: 1, resource: this.shadowView },
        { binding: 2, resource: this.shadowSamp },
        { binding: 3, resource: this.jellyShadowView },
        { binding: 4, resource: this.linearSamp },
      ],
    });
    this.bgJellyShadow = this.device.createBindGroup({
      layout: this.pJellyShadow.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uBuf } }],
    });
  }

  ensureSize(width, height) {
    if (this.width === width && this.height === height && this.opaqueTex) return;
    this.width = width;
    this.height = height;
    if (this.opaqueTex) this.opaqueTex.destroy();
    if (this.depthTex) this.depthTex.destroy();
    if (this.thickTex) this.thickTex.destroy();
    if (this.jellyDepthTex) this.jellyDepthTex.destroy();

    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC;
    this.opaqueTex = createTexture2D(this.device, width, height, 'rgba16float', usage, 1, 'jOpaque');
    this.depthTex = createTexture2D(this.device, width, height, 'depth32float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC, 1, 'jDepth');
    this.thickTex = createTexture2D(this.device, width, height, 'rgba16float', usage, 1, 'jThick');
    this.jellyDepthTex = createTexture2D(this.device, width, height, 'depth32float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST, 1, 'jDepth2');

    this.opaqueView = this.opaqueTex.createView();
    this.depthView = this.depthTex.createView();
    this.thickView = this.thickTex.createView();
    this.jellyDepthView = this.jellyDepthTex.createView();

    this.bgThickness = this.device.createBindGroup({
      layout: this.pThickness.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uBuf } }],
    });
    this.bgJelly = this.device.createBindGroup({
      layout: this.pJelly.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uBuf } },
        { binding: 1, resource: this.opaqueView },
        { binding: 2, resource: this.depthView },
        { binding: 3, resource: this.thickView },
        { binding: 4, resource: this.linearSamp },
        { binding: 5, resource: this.shadowView },
        { binding: 6, resource: this.shadowSamp },
      ],
    });
    this.bgJellyBack = this.device.createBindGroup({
      layout: this.pJellyBack.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uBuf } },
        { binding: 1, resource: this.opaqueView },
        { binding: 2, resource: this.depthView },
        { binding: 3, resource: this.thickView },
        { binding: 4, resource: this.linearSamp },
        { binding: 5, resource: this.shadowView },
        { binding: 6, resource: this.shadowSamp },
      ],
    });
  }

  _uploadDynamicGeometry(world) {
    // 1. Pack all rigid balls
    const uV = this.unitSphere.verts;
    const uI = this.unitSphere.idx;
    const vPerSphere = uV.length / 9;
    let vOff = 0, iOff = 0, vertBase = 0;

    const matMap = { brass: 2, iron: 3, granite: 4, chrome: 5 };
    const ballCount = Math.min(this.maxBalls, world.balls.length);
    for (let bi = 0; bi < ballCount; bi++) {
      const b = world.balls[bi];
      if (!b.active && b.pos[1] < -5.0) continue;
      const matId = matMap[b.material] ?? 2;
      const r = b.radius;
      const px = b.pos[0], py = b.pos[1], pz = b.pos[2];
      const q = b.quat;

      for (let k = 0; k < vPerSphere; k++) {
        const s = k * 9;
        const rn = rotateByQuat([uV[s + 3], uV[s + 4], uV[s + 5]], q);
        this.ballsVBData[vOff++] = px + rn[0] * r;
        this.ballsVBData[vOff++] = py + rn[1] * r;
        this.ballsVBData[vOff++] = pz + rn[2] * r;
        this.ballsVBData[vOff++] = rn[0];
        this.ballsVBData[vOff++] = rn[1];
        this.ballsVBData[vOff++] = rn[2];
        this.ballsVBData[vOff++] = uV[s + 6];
        this.ballsVBData[vOff++] = uV[s + 7];
        this.ballsVBData[vOff++] = matId;
      }
      for (let k = 0; k < uI.length; k++) {
        this.ballsIBData[iOff++] = uI[k] + vertBase;
      }
      vertBase += vPerSphere;
    }
    this.activeBallsIndexCount = iOff;
    if (iOff > 0) {
      this.device.queue.writeBuffer(this.ballsVB, 0, this.ballsVBData.subarray(0, vOff));
      this.device.queue.writeBuffer(this.ballsIB, 0, this.ballsIBData.subarray(0, iOff));
    }

    // 2. Pack all jelly surface triangles (smooth normals on intact, crisp flat normals on fractured!)
    let jVerts = 0;
    const dst = this.jellyData;
    const pushTri = (p0, p1, p2, n0, n1, n2, col, isFrac, dmg, seed) => {
      if (jVerts + 3 > this.maxJellyVerts) return;
      const pts = [[p0, n0], [p1, n1], [p2, n2]];
      for (let k = 0; k < 3; k++) {
        const o = jVerts * 12;
        dst[o] = pts[k][0][0]; dst[o + 1] = pts[k][0][1]; dst[o + 2] = pts[k][0][2];
        dst[o + 3] = pts[k][1][0]; dst[o + 4] = pts[k][1][1]; dst[o + 5] = pts[k][1][2];
        dst[o + 6] = col[0]; dst[o + 7] = col[1]; dst[o + 8] = col[2];
        dst[o + 9] = isFrac; dst[o + 10] = dmg; dst[o + 11] = seed;
        jVerts++;
      }
    };

    for (let ji = 0; ji < world.jellies.length; ji++) {
      const j = world.jellies[ji];
      const pos = j.pos, nrm = j.normals, vd = j.vertDamage, col = j.color;
      for (let si = 0; si < j.surfaceTris.length; si++) {
        const tri = j.surfaceTris[si];
        const a = tri.a, b = tri.b, c = tri.c;
        // Tiny visual lift (+0.004) prevents z-fighting on flat bottom faces resting on y=0 tabletop!
        const p0 = [pos[a * 3], Math.max(0.004, pos[a * 3 + 1]), pos[a * 3 + 2]];
        const p1 = [pos[b * 3], Math.max(0.004, pos[b * 3 + 1]), pos[b * 3 + 2]];
        const p2 = [pos[c * 3], Math.max(0.004, pos[c * 3 + 1]), pos[c * 3 + 2]];
        let n0, n1, n2;
        if (tri.isFracture) {
          const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
          const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
          let nx = e1y * e2z - e1z * e2y;
          let ny = e1z * e2x - e1x * e2z;
          let nz = e1x * e2y - e1y * e2x;
          const len = Math.hypot(nx, ny, nz) || 1;
          n0 = n1 = n2 = [nx / len, ny / len, nz / len];
        } else {
          n0 = [nrm[a * 3], nrm[a * 3 + 1], nrm[a * 3 + 2]];
          n1 = [nrm[b * 3], nrm[b * 3 + 1], nrm[b * 3 + 2]];
          n2 = [nrm[c * 3], nrm[c * 3 + 1], nrm[c * 3 + 2]];
        }
        const dmg = Math.max(vd[a], vd[b], vd[c]);
        pushTri(p0, p1, p2, n0, n1, n2, col, tri.isFracture ? 1 : 0, dmg, (si * 0.618) % 1);
      }
    }

    // 3. Add tiny glossy jelly flecks as octahedra
    for (let fi = 0; fi < world.flecks.length; fi++) {
      const f = world.flecks[fi];
      const r = f.r * (1.0 - Math.max(0, (f.life - f.maxLife * 0.7) / (f.maxLife * 0.3)));
      if (r < 0.004) continue;
      const top = [f.x, f.y + r, f.z], bot = [f.x, f.y - r, f.z];
      const pX = [f.x + r, f.y, f.z], nX = [f.x - r, f.y, f.z];
      const pZ = [f.x, f.y, f.z + r], nZ = [f.x, f.y, f.z - r];
      // Deeper ruby translucent droplets so flecks read as glistening fruit juice beads, not white confetti
      const fCol = [f.color[0] * 0.85, f.color[1] * 0.65, f.color[2] * 0.72];
      pushTri(top, pZ, pX, [0.5, 0.7, 0.5], [0.5, 0.7, 0.5], [0.5, 0.7, 0.5], fCol, 0, 0, fi);
      pushTri(top, pX, nZ, [0.5, 0.7, -0.5], [0.5, 0.7, -0.5], [0.5, 0.7, -0.5], fCol, 0, 0, fi);
      pushTri(top, nZ, nX, [-0.5, 0.7, -0.5], [-0.5, 0.7, -0.5], [-0.5, 0.7, -0.5], fCol, 0, 0, fi);
      pushTri(top, nX, pZ, [-0.5, 0.7, 0.5], [-0.5, 0.7, 0.5], [-0.5, 0.7, 0.5], fCol, 0, 0, fi);
      pushTri(bot, pX, pZ, [0.5, -0.7, 0.5], [0.5, -0.7, 0.5], [0.5, -0.7, 0.5], fCol, 0, 0, fi);
      pushTri(bot, nZ, pX, [0.5, -0.7, -0.5], [0.5, -0.7, -0.5], [0.5, -0.7, -0.5], fCol, 0, 0, fi);
      pushTri(bot, nX, nZ, [-0.5, -0.7, -0.5], [-0.5, -0.7, -0.5], [-0.5, -0.7, -0.5], fCol, 0, 0, fi);
      pushTri(bot, pZ, nX, [-0.5, -0.7, 0.5], [-0.5, -0.7, 0.5], [-0.5, -0.7, 0.5], fCol, 0, 0, fi);
    }

    this.jellyVertCount = jVerts;
    if (jVerts > 0) {
      this.device.queue.writeBuffer(this.jellyVB, 0, dst.subarray(0, jVerts * 12));
    }
  }

  renderToHDR(encoder, camera, world, hdrTex, hdrView) {
    this._uploadDynamicGeometry(world);

    const ld = this.lightDir;
    const len = Math.hypot(ld[0], ld[1], ld[2]);
    const eye = [ld[0] / len * 12, ld[1] / len * 12, ld[2] / len * 12];
    mat4LookAt(this.lightView, eye, [0, 0.35, 0], [0, 1, 0]);
    mat4Ortho(this.lightProj, -5.6, 5.6, -4.6, 4.6, 1.5, 28);
    mat4Mul(this.lightVP, this.lightProj, this.lightView);

    const uData = this._uData;
    uData.set(camera.viewProj, 0);
    uData.set(camera.view, 16);
    uData.set(camera.proj, 32);
    uData.set(camera.invViewProj, 48);
    uData.set(this.lightVP, 64);
    uData.set([camera.eye[0], camera.eye[1], camera.eye[2], 1.0], 80);
    uData.set([ld[0] / len, ld[1] / len, ld[2] / len, 0.0], 84);
    uData.set([this.width, this.height, 1 / this.width, 1 / this.height], 88);
    uData.set([world.simTime, 1.0, 4.75, 2.75], 92);
    this.device.queue.writeBuffer(this.uBuf, 0, uData);

    // 1. Opaque shadow
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: this.shadowView,
          depthClearValue: 1.0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      pass.setPipeline(this.pShadow);
      pass.setBindGroup(0, this.bgShadow);
      pass.setVertexBuffer(0, this.tableVB);
      pass.setIndexBuffer(this.tableIB, 'uint16');
      pass.drawIndexed(this.tableMesh.idx.length);
      if (this.activeBallsIndexCount > 0) {
        pass.setVertexBuffer(0, this.ballsVB);
        pass.setIndexBuffer(this.ballsIB, 'uint16');
        pass.drawIndexed(this.activeBallsIndexCount);
      }
      pass.end();
    }

    // 2. Colored translucent jelly shadow accumulation
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: this.jellyShadowView,
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: 'clear',
          storeOp: 'store',
        }],
      });
      if (this.jellyVertCount > 0) {
        pass.setPipeline(this.pJellyShadow);
        pass.setBindGroup(0, this.bgJellyShadow);
        pass.setVertexBuffer(0, this.jellyVB);
        pass.draw(this.jellyVertCount);
      }
      pass.end();
    }

    // 3. Opaque scene pass
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: this.opaqueView,
          clearValue: { r: 0.14, g: 0.18, b: 0.24, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        }],
        depthStencilAttachment: {
          view: this.depthView,
          depthClearValue: 1.0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      pass.setPipeline(this.pBg);
      pass.setBindGroup(0, this.bgBg);
      pass.draw(3);
      pass.setPipeline(this.pOpaque);
      pass.setBindGroup(0, this.bgOpaque);
      pass.setVertexBuffer(0, this.tableVB);
      pass.setIndexBuffer(this.tableIB, 'uint16');
      pass.drawIndexed(this.tableMesh.idx.length);
      if (this.activeBallsIndexCount > 0) {
        pass.setVertexBuffer(0, this.ballsVB);
        pass.setIndexBuffer(this.ballsIB, 'uint16');
        pass.drawIndexed(this.activeBallsIndexCount);
      }
      pass.end();
    }

    // 4. Copy opaque HDR + depth to target & thickness depth
    encoder.copyTextureToTexture({ texture: this.opaqueTex }, { texture: hdrTex }, [this.width, this.height, 1]);
    encoder.copyTextureToTexture({ texture: this.depthTex }, { texture: this.jellyDepthTex }, [this.width, this.height, 1]);

    // 5. Thickness pass (front/back signed viewZ, clipped against opaque depth!)
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: this.thickView,
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: 'clear',
          storeOp: 'store',
        }],
        depthStencilAttachment: {
          view: this.jellyDepthView,
          depthLoadOp: 'load',
          depthStoreOp: 'store',
        },
      });
      if (this.jellyVertCount > 0) {
        pass.setPipeline(this.pThickness);
        pass.setBindGroup(0, this.bgThickness);
        pass.setVertexBuffer(0, this.jellyVB);
        pass.draw(this.jellyVertCount);
      }
      pass.end();
    }

    // 6. Optical Jelly pass (interior back walls first so gaping cracks reveal wet translucent cavity!)
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: hdrView,
          loadOp: 'load',
          storeOp: 'store',
        }],
        depthStencilAttachment: {
          view: this.jellyDepthView,
          depthLoadOp: 'load',
          depthStoreOp: 'store',
        },
      });
      if (this.jellyVertCount > 0) {
        pass.setVertexBuffer(0, this.jellyVB);
        pass.setPipeline(this.pJellyBack);
        pass.setBindGroup(0, this.bgJellyBack);
        pass.draw(this.jellyVertCount);
        pass.setPipeline(this.pJelly);
        pass.setBindGroup(0, this.bgJelly);
        pass.draw(this.jellyVertCount);
      }
      pass.end();
    }
  }
}
