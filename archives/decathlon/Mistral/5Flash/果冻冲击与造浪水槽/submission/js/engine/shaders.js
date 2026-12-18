// WGSL shaders for the custom WebGPU renderer.

export const frameStructWGSL = /* wgsl */`
struct Frame {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  shadowMat: mat4x4f,
  camPos: vec4f,      // xyz, time
  camRight: vec4f,
  camUp: vec4f,
  lightDir: vec4f,    // xyz toward light, intensity
  lightColor: vec4f,
  ambient: vec4f,     // rgb, fogDensity
  screen: vec4f,      // w, h, 1/w, 1/h
  water: vec4f,       // level, waveEnergy, time, underwaterFogDensity
  misc: vec4f,        // reflStrength, causticStrength, exposure, clipEnabled
  skyHorizon: vec4f,
  skyZenith: vec4f,
  skyGround: vec4f,
  viewParams: vec4f,  // near, far, sunDisk, -
};
`;

export const drawStructWGSL = /* wgsl */`
struct Draw {
  model: mat4x4f,
  normalMat: mat4x4f,
  color: vec4f,       // rgb, alpha
  params: vec4f,      // roughness, metalness, emissive, alphaMul
  flags: vec4f,       // refraction, underwater, caustics, unlit
  extra: vec4f,       // refractStrength, fogMul, specBoost, rimPower
  extra2: vec4f,      // wrapLighting, shadowStrength, fresnelAlpha, -
  extra3: vec4f,      // filterMode, sizeScale, timeOffset, tintMix
  extra4: vec4f,      // tint2 rgb, -
};
`;

const commonWGSL = /* wgsl */`
${frameStructWGSL}
${drawStructWGSL}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var shadowSampler: sampler_comparison;
@group(0) @binding(3) var sceneCopyTex: texture_2d<f32>;
@group(0) @binding(4) var sceneDepthTex: texture_2d<f32>;
@group(0) @binding(5) var reflTex: texture_2d<f32>;
@group(0) @binding(6) var linSampler: sampler;
@group(1) @binding(0) var<uniform> draw: Draw;

fn linearizeDepth(d: f32) -> f32 {
  let n = frame.viewParams.x;
  let f = frame.viewParams.y;
  return (n * f) / (f - d * (f - n));
}

fn hash21(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.xyx) * 0.1031);
  p3 = p3 + dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

fn noise2(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2f(1.0, 0.0)), u.x),
             mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), u.x), u.y);
}

fn fbm2(p: vec2f) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var q = p;
  for (var i = 0; i < 4; i++) {
    v = v + a * noise2(q);
    q = q * 2.03 + vec2f(17.1, 9.2);
    a = a * 0.5;
  }
  return v;
}

fn sampleShadow(worldPos: vec3f, normal: vec3f) -> f32 {
  let offsetPos = worldPos + normal * 0.025;
  let sp = frame.shadowMat * vec4f(offsetPos, 1.0);
  let proj = sp.xyz / sp.w;
  let uv = vec2f(proj.x * 0.5 + 0.5, 0.5 - proj.y * 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || proj.z > 1.0) { return 1.0; }
  let texel = 1.0 / 2048.0;
  let bias = 0.0012 * max(draw.extra2.w, 0.2);
  var sum = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      sum = sum + textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(f32(x), f32(y)) * texel, proj.z - bias);
    }
  }
  return sum / 9.0;
}

fn causticPattern(p: vec2f, t: f32) -> f32 {
  let q = p * 2.2;
  var c = 0.0;
  c = c + sin(q.x * 1.7 + t * 1.3) * sin(q.y * 1.9 - t * 1.1);
  c = c + sin(q.x * 2.3 - t * 0.9 + 1.7) * sin(q.y * 1.3 + t * 1.5 + 0.6);
  c = c + sin((q.x + q.y) * 1.1 + t * 0.7);
  c = abs(c) / 3.0;
  return pow(1.0 - c, 6.0);
}

fn skyColor(dir: vec3f) -> vec3f {
  let up = clamp(dir.y, 0.0, 1.0);
  var col = mix(frame.skyHorizon.rgb, frame.skyZenith.rgb, pow(up, 0.55));
  let sd = max(dot(dir, normalize(frame.lightDir.xyz)), 0.0);
  col = col + frame.lightColor.rgb * (pow(sd, 900.0) * 6.0 + pow(sd, 24.0) * 0.22) * frame.viewParams.z;
  if (dir.y < 0.0) {
    col = mix(frame.skyHorizon.rgb, frame.skyGround.rgb, clamp(-dir.y * 2.5, 0.0, 1.0));
  }
  return col;
}

fn shadeSurface(fragCoord: vec4f, worldPos: vec3f, N: vec3f, V: vec3f, albedo: vec3f, rough: f32, metal: f32, emissive: f32) -> vec3f {
  let L = normalize(frame.lightDir.xyz);
  let H = normalize(L + V);
  let NdL = max(dot(N, L), 0.0);
  let NdV = max(dot(N, V), 1e-4);
  let NdH = max(dot(N, H), 0.0);
  let VdH = max(dot(V, H), 0.0);
  var shadow = sampleShadow(worldPos, N);
  shadow = mix(1.0, shadow, draw.extra2.y);
  // wrapped diffuse (subsurface feel for jelly)
  let wrap = draw.extra2.x;
  let NdLw = max(0.0, (dot(N, L) + wrap) / (1.0 + wrap));
  let shininess = mix(8.0, 220.0, pow(1.0 - rough, 2.0));
  let specStrength = mix(0.04, 1.0, metal) * draw.extra.z;
  let spec = pow(NdH, shininess) * specStrength * (0.25 + 0.75 * VdH);
  let Fres = 0.04 + 0.96 * pow(1.0 - NdV, 5.0);
  let diffuseCol = albedo * (1.0 - metal);
  let specCol = mix(vec3f(1.0), albedo, metal);
  var color = diffuseCol * (NdLw * shadow * frame.lightColor.rgb * frame.lightDir.w + frame.ambient.rgb);
  color = color + specCol * spec * shadow * frame.lightColor.rgb * frame.lightDir.w;
  color = color + specCol * Fres * frame.ambient.rgb * (0.4 + 0.6 * metal);
  // environment reflection (metals & glossy dielectrics)
  let R = reflect(-V, N);
  let env = skyColor(R);
  let gloss = pow(1.0 - rough, 2.0);
  color = color + specCol * env * (metal * (0.30 + 0.70 * Fres) + gloss * 0.06 * (1.0 - metal));
  color = color + albedo * emissive;
  // underwater fog + caustics
  if (draw.flags.y > 0.5 && worldPos.y < frame.water.x) {
    let depth = frame.water.x - worldPos.y;
    let fogAmt = 1.0 - exp(-depth * frame.water.w);
    let deepCol = vec3f(0.016, 0.075, 0.098);
    color = mix(color, deepCol * (frame.ambient.rgb + 0.25), clamp(fogAmt, 0.0, 0.92));
    if (draw.flags.z > 0.5) {
      let caus = causticPattern(worldPos.xz, frame.water.z) * max(0.0, N.y);
      let energy = 0.35 + 0.65 * frame.water.y;
      color = color + frame.lightColor.rgb * caus * energy * 0.55 * shadow * exp(-depth * 0.8);
    }
  }
  // distance fog
  let dist = length(frame.camPos.xyz - worldPos);
  let fogAmt = 1.0 - exp(-dist * frame.ambient.w * draw.extra.y);
  color = mix(color, frame.skyHorizon.rgb, clamp(fogAmt, 0.0, 1.0));
  return color;
}
`;

// ---------------- sky ----------------
export const skyWGSL = /* wgsl */`
${commonWGSL}
struct SkyOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };

@vertex fn vsSky(@builtin(vertex_index) vi: u32) -> SkyOut {
  var pos = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var out: SkyOut;
  out.pos = vec4f(pos[vi], 0.9999, 1.0);
  out.uv = pos[vi] * 0.5 + 0.5;
  return out;
}

@fragment fn fsSky(in: SkyOut) -> @location(0) vec4f {
  let ndc = vec2f(in.uv.x * 2.0 - 1.0, 1.0 - in.uv.y * 2.0);
  let p = frame.invViewProj * vec4f(ndc, 1.0, 1.0);
  let dir = normalize(p.xyz / p.w - frame.camPos.xyz);
  var col = skyColor(dir);
  // soft cloud bands
  if (dir.y > 0.02) {
    let cp = dir.xz / (dir.y + 0.15) * 1.2 + vec2f(frame.camPos.w * 0.004, 0.0);
    let cl = fbm2(cp * 1.5);
    col = mix(col, vec3f(0.92, 0.94, 0.97), smoothstep(0.55, 0.85, cl) * 0.35 * smoothstep(0.02, 0.25, dir.y));
  }
  return vec4f(col, 1.0);
}
`;

// ---------------- mesh (uber) ----------------
export const meshWGSL = /* wgsl */`
${commonWGSL}
struct VIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec3f,
};
struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec4f,
  @location(3) matParams: vec4f,
};

@vertex fn vsMesh(in: VIn) -> VOut {
  var out: VOut;
  let wp = draw.model * vec4f(in.pos, 1.0);
  out.worldPos = wp.xyz;
  out.normal = (draw.normalMat * vec4f(in.normal, 0.0)).xyz;
  out.clip = frame.viewProj * wp;
  out.color = draw.color;
  out.matParams = draw.params;
  return out;
}

@fragment fn fsMesh(in: VOut) -> @location(0) vec4f {
  if (frame.misc.w > 0.5 && in.worldPos.y < frame.water.x - 0.02) { discard; }
  var N = normalize(in.normal);
  let V = normalize(frame.camPos.xyz - in.worldPos);
  if (dot(N, V) < 0.0 && draw.extra4.w > 0.5) { N = -N; }
  let albedo = in.color.rgb;
  var color = shadeSurface(in.clip, in.worldPos, N, V, albedo, in.matParams.x, in.matParams.y, in.matParams.z);
  var alpha = in.color.a * in.matParams.w;
  // fresnel-boosted alpha (glass / jelly rims)
  if (draw.extra2.z > 0.0) {
    let NdV = max(dot(N, V), 0.0);
    let rim = pow(1.0 - NdV, draw.extra.w);
    alpha = clamp(alpha + rim * draw.extra2.z, 0.0, 1.0);
    color = color + frame.lightColor.rgb * rim * 0.35 * draw.extra2.z;
  }
  // refraction: sample scene copy behind the surface (jelly)
  if (draw.flags.x > 0.5) {
    let uv = in.clip.xy * frame.screen.zw;
    let offset = N.xy * draw.extra.x;
    let refr = textureSampleLevel(sceneCopyTex, linSampler, uv + offset, 0.0).rgb;
    let tint = mix(vec3f(1.0), albedo * 1.6 + 0.15, draw.extra3.w);
    color = mix(color, refr * tint + albedo * 0.25, clamp(draw.extra.x * 6.0, 0.15, 0.75));
  }
  if (draw.flags.w > 0.5) { return vec4f(albedo * in.matParams.z, alpha); }
  return vec4f(color, alpha);
}
`;

// ---------------- shadow ----------------
export const shadowWGSL = /* wgsl */`
struct ShadowFrame { lightViewProj: mat4x4f, params: vec4f };
@group(0) @binding(0) var<uniform> sframe: ShadowFrame;
${drawStructWGSL}
@group(1) @binding(0) var<uniform> draw: Draw;
struct VIn { @location(0) pos: vec3f, @location(1) normal: vec3f };
@vertex fn vsShadow(in: VIn) -> @builtin(position) vec4f {
  let wp = draw.model * vec4f(in.pos, 1.0);
  return sframe.lightViewProj * wp;
}
`;

// ---------------- balls (instanced from storage) ----------------
export const ballWGSL = /* wgsl */`
${commonWGSL}
struct Ball {
  pos: vec4f,    // xyz center, w radius
  vel: vec4f,    // xyz velocity, w density
  color: vec4f,  // rgb, w active flag
  params: vec4f, // x group, y mass, z roughness, w metalness
};
@group(2) @binding(0) var<storage, read> balls: array<Ball>;
struct VIn { @location(0) pos: vec3f, @location(1) normal: vec3f };
struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec4f,
  @location(3) matParams: vec4f,
};
@vertex fn vsBall(in: VIn, @builtin(instance_index) ii: u32) -> VOut {
  let b = balls[ii];
  var out: VOut;
  if (b.color.w < 0.5) {
    out.clip = vec4f(2.0, 2.0, 2.0, 1.0);
    out.worldPos = vec3f(0.0); out.normal = vec3f(0.0, 1.0, 0.0);
    out.color = vec4f(0.0); out.matParams = vec4f(0.5, 0.0, 0.0, 1.0);
    return out;
  }
  let r = b.pos.w;
  let wp = vec4f(b.pos.xyz + in.pos * r, 1.0);
  out.worldPos = wp.xyz;
  out.normal = in.normal;
  out.clip = frame.viewProj * wp;
  out.color = vec4f(b.color.rgb, 1.0);
  out.matParams = vec4f(b.params.z, b.params.w, 0.0, 1.0);
  return out;
}
@fragment fn fsBall(in: VOut) -> @location(0) vec4f {
  if (frame.misc.w > 0.5 && in.worldPos.y < frame.water.x - 0.02) { discard; }
  let N = normalize(in.normal);
  let V = normalize(frame.camPos.xyz - in.worldPos);
  let color = shadeSurface(in.clip, in.worldPos, N, V, in.color.rgb, in.matParams.x, in.matParams.y, in.matParams.z);
  return vec4f(color, 1.0);
}
`;

export const ballShadowWGSL = /* wgsl */`
struct ShadowFrame { lightViewProj: mat4x4f, params: vec4f };
@group(0) @binding(0) var<uniform> sframe: ShadowFrame;
struct Ball {
  pos: vec4f, vel: vec4f, color: vec4f, params: vec4f,
};
@group(2) @binding(0) var<storage, read> balls: array<Ball>;
struct VIn { @location(0) pos: vec3f, @location(1) normal: vec3f };
@vertex fn vsBallShadow(in: VIn, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let b = balls[ii];
  if (b.color.w < 0.5) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  let wp = vec4f(b.pos.xyz + in.pos * b.pos.w, 1.0);
  return sframe.lightViewProj * wp;
}
`;

// ---------------- water surface ----------------
export const waterWGSL = /* wgsl */`
${commonWGSL}
struct WIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec3f,
  @location(2) foam: f32,
};
struct WOut {
  @builtin(position) clip: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) normal: vec3f,
  @location(2) foam: f32,
};
@vertex fn vsWater(in: WIn) -> WOut {
  var out: WOut;
  out.worldPos = in.pos;
  out.normal = in.normal;
  out.foam = in.foam;
  out.clip = frame.viewProj * vec4f(in.pos, 1.0);
  return out;
}
@fragment fn fsWater(in: WOut) -> @location(0) vec4f {
  let t = frame.camPos.w;
  var N = normalize(in.normal);
  // procedural ripple detail
  let p = in.worldPos.xz;
  let e = 0.06;
  let n1 = fbm2(p * 3.1 + vec2f(t * 0.35, t * 0.22));
  let n2 = fbm2(p * 3.1 + vec2f(e, 0.0) + vec2f(t * 0.35, t * 0.22));
  let n3 = fbm2(p * 3.1 + vec2f(0.0, e) + vec2f(t * 0.35, t * 0.22));
  let rippleStrength = 0.25 + 0.75 * frame.water.y;
  N = normalize(N + vec3f((n1 - n2) * rippleStrength * 2.2, 0.0, (n1 - n3) * rippleStrength * 2.2));
  let V = normalize(frame.camPos.xyz - in.worldPos);
  let NdV = max(dot(N, V), 0.0);
  let fresnel = 0.025 + 0.975 * pow(1.0 - NdV, 5.0);
  let uv = in.clip.xy * frame.screen.zw;
  // planar reflection
  let reflUV = uv + N.xz * 0.05;
  let refl = textureSampleLevel(reflTex, linSampler, clamp(reflUV, vec2f(0.001), vec2f(0.999)), 0.0).rgb;
  // refraction through scene copy
  let depthRaw = textureLoad(sceneDepthTex, vec2i(in.clip.xy), 0).r;
  let sceneDist = linearizeDepth(depthRaw);
  let waterDist = length(frame.camPos.xyz - in.worldPos);
  let thick = clamp(sceneDist - waterDist, 0.0, 4.0);
  let refrUV = uv + N.xz * (0.015 + 0.05 / (1.0 + thick * 3.0));
  var refr = textureSampleLevel(sceneCopyTex, linSampler, clamp(refrUV, vec2f(0.001), vec2f(0.999)), 0.0).rgb;
  let deepCol = vec3f(0.010, 0.055, 0.075);
  let shallowCol = vec3f(0.03, 0.16, 0.19);
  let tint = mix(shallowCol, deepCol, clamp(thick / 1.2, 0.0, 1.0));
  refr = refr * mix(vec3f(1.0), tint * 2.0 + 0.25, clamp(thick * 1.6, 0.0, 0.75));
  // sun specular
  let L = normalize(frame.lightDir.xyz);
  let H = normalize(L + V);
  let spec = pow(max(dot(N, H), 0.0), 420.0) * 4.0;
  var color = mix(refr, refl * frame.misc.x, fresnel) + spec * frame.lightColor.rgb * frame.lightDir.w;
  // foam / whitewater
  let foamNoise = fbm2(p * 9.0 + vec2f(t * 0.6, -t * 0.4));
  let foam = clamp(in.foam * (0.6 + 0.8 * foamNoise) * 1.6, 0.0, 1.0);
  color = mix(color, vec3f(0.90, 0.94, 0.96), foam * 0.6);
  // distance fog
  let dist = length(frame.camPos.xyz - in.worldPos);
  let fogAmt = 1.0 - exp(-dist * frame.ambient.w);
  color = mix(color, frame.skyHorizon.rgb, clamp(fogAmt, 0.0, 1.0));
  return vec4f(color, 1.0);
}
`;

export const waterShadowWGSL = /* wgsl */`
struct ShadowFrame { lightViewProj: mat4x4f, params: vec4f };
@group(0) @binding(0) var<uniform> sframe: ShadowFrame;
struct WIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec3f,
  @location(2) foam: f32,
};
@vertex fn vsWaterShadow(in: WIn) -> @builtin(position) vec4f {
  return sframe.lightViewProj * vec4f(in.pos, 1.0);
}
`;

// ---------------- billboards (spray / bubbles / foam bits) ----------------
export const billboardWGSL = /* wgsl */`
${commonWGSL}
struct Particle { pos: vec4f };  // xyz, w = aeration
@group(2) @binding(1) var<storage, read> particles: array<Particle>;
struct BOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) alpha: f32,
  @location(2) worldPos: vec3f,
};
@vertex fn vsBillboard(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BOut {
  let p = particles[ii];
  var out: BOut;
  let mode = draw.extra3.x;
  let above = p.pos.y > frame.water.x + 0.01;
  var show = false;
  var alpha = 0.0;
  if (mode < 0.5) {
    show = true; alpha = 1.0;
  } else if (mode < 1.5) {
    // spray: aerated particles above water
    show = above && p.pos.w > 0.45;
    alpha = clamp((p.pos.w - 0.45) * 2.2, 0.0, 1.0);
  } else {
    // bubbles: aerated particles below water
    show = !above && p.pos.w > 0.5;
    alpha = clamp((p.pos.w - 0.5) * 2.0, 0.0, 0.8);
  }
  if (!show) {
    out.clip = vec4f(2.0, 2.0, 2.0, 1.0);
    out.uv = vec2f(0.0); out.alpha = 0.0; out.worldPos = vec3f(0.0);
    return out;
  }
  var corners = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
                                vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  let c = corners[vi];
  let seed = fract(f32(ii) * 0.6180339887);
  let size = draw.extra3.y * (0.6 + 0.8 * seed);
  let wp = p.pos.xyz + (frame.camRight.xyz * c.x + frame.camUp.xyz * c.y) * size;
  out.clip = frame.viewProj * vec4f(wp, 1.0);
  out.uv = c;
  out.alpha = alpha;
  out.worldPos = p.pos.xyz;
  return out;
}
@fragment fn fsBillboard(in: BOut) -> @location(0) vec4f {
  let r = length(in.uv);
  if (r > 1.0) { discard; }
  var a = smoothstep(1.0, 0.35, r) * in.alpha * draw.color.a;
  var col = draw.color.rgb;
  if (draw.extra3.x > 1.5) {
    // bubble: bright rim ring
    let ring = smoothstep(0.55, 0.85, r) * smoothstep(1.0, 0.9, r);
    col = col + vec3f(0.5) * ring;
    a = a * (0.25 + 0.75 * ring);
  }
  // underwater fade for bubbles
  if (in.worldPos.y < frame.water.x) {
    let depth = frame.water.x - in.worldPos.y;
    a = a * exp(-depth * frame.water.w * 0.7);
  }
  let dist = length(frame.camPos.xyz - in.worldPos);
  a = a * exp(-dist * frame.ambient.w * 0.5);
  if (a < 0.004) { discard; }
  return vec4f(col, a);
}
`;

// ---------------- blit (offscreen -> swapchain) ----------------
export const blitWGSL = /* wgsl */`
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var linSampler: sampler;
struct BOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsBlit(@builtin(vertex_index) vi: u32) -> BOut {
  var pos = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var out: BOut;
  out.pos = vec4f(pos[vi], 0.0, 1.0);
  out.uv = vec2f(pos[vi].x * 0.5 + 0.5, 0.5 - pos[vi].y * 0.5);
  return out;
}
fn acesFilm(x: vec3f) -> vec3f {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}
@fragment fn fsBlit(in: BOut) -> @location(0) vec4f {
  var c = textureSampleLevel(srcTex, linSampler, in.uv, 0.0).rgb;
  c = acesFilm(c * 1.08);
  let d = distance(in.uv, vec2f(0.5, 0.5));
  c = c * (1.0 - 0.16 * smoothstep(0.45, 0.95, d));
  return vec4f(c, 1.0);
}
`;
