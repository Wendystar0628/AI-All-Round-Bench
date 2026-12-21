// WGSL shaders for the studio renderer. All modules share FrameU layout.
export const FRAME_WGSL = /* wgsl */`
struct FrameU {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  view: mat4x4f,
  invView: mat4x4f,
  lightVP: mat4x4f,
  camPos: vec4f,      // xyz, time
  keyDir: vec4f,      // xyz to light, w intensity
  keyColor: vec4f,
  fillDir: vec4f,
  fillColor: vec4f,
  rimDir: vec4f,
  rimColor: vec4f,
  skyZenith: vec4f,
  skyHorizon: vec4f,
  skyGround: vec4f,
  res: vec4f,         // w, h, 1/w, 1/h
  extra: vec4f,       // sceneId, waterLine, near, far
  camRight: vec4f,
  camUp: vec4f,
};
`;

export const ENV_WGSL = /* wgsl */`
fn envColor(dirIn: vec3f) -> vec3f {
  let dir = normalize(dirIn);
  let y = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  var col = mix(F.skyGround.rgb, F.skyHorizon.rgb, smoothstep(0.34, 0.55, y));
  col = mix(col, F.skyZenith.rgb, smoothstep(0.52, 0.96, y));
  let kd = normalize(F.keyDir.xyz);
  let sd = max(dot(dir, kd), 0.0);
  col += F.keyColor.rgb * pow(sd, 42.0) * F.keyColor.a * 0.040;
  col += vec3f(1.0, 0.52, 0.26) * pow(sd, 5.0) * 0.014;
  let fd = normalize(F.fillDir.xyz);
  let sf = max(dot(dir, fd), 0.0);
  col += F.fillColor.rgb * pow(sf, 12.0) * F.fillColor.a * 0.022;
  let rd = max(dot(dir, normalize(F.rimDir.xyz)), 0.0);
  col += F.rimColor.rgb * pow(rd, 16.0) * F.rimColor.a * 0.018;
  let az = atan2(dir.z, dir.x);
  let band = pow(max(0.0, 1.0 - abs(dir.y) * 3.2), 3.0);
  col += vec3f(0.06, 0.24, 0.32) * band * (0.45 + 0.35 * sin(az * 2.0 + 0.7)) * 0.10;
  // large studio softboxes: gives metal, water and glass readable shapes to reflect
  let sb1 = max(dot(dir, normalize(vec3f(-0.48, 0.66, 0.58))), 0.0);
  col += vec3f(1.0, 0.88, 0.74) * pow(sb1, 14.0) * 0.30;
  let sb2 = max(dot(dir, normalize(vec3f(0.68, 0.38, 0.10))), 0.0);
  col += vec3f(0.36, 0.68, 1.0) * pow(sb2, 16.0) * 0.16;
  return max(col, vec3f(0.0));
}

fn linearDepth(d: f32, near: f32, far: f32) -> f32 {
  return (near * far) / max(far - d * (far - near), 0.00001);
}
`;

export const SIMPLE_VERTEX_LAYOUT_WGSL = /* wgsl */`
struct VIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
};
struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) wpos: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) lpos: vec3f,
};
`;

export const BACKGROUND_WGSL = FRAME_WGSL + /* wgsl */`
@group(0) @binding(0) var<uniform> F: FrameU;
` + ENV_WGSL + /* wgsl */`
struct BOut {
  @builtin(position) clip: vec4f,
};

@vertex fn vs(@builtin(vertex_index) vi: u32) -> BOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: BOut;
  o.clip = vec4f(p[vi], 0.9999, 1.0);
  return o;
}

@fragment fn fs(in: BOut) -> @location(0) vec4f {
  let ndc = vec4f(in.clip.x / F.res.x * 2.0 - 1.0, 1.0 - in.clip.y / F.res.y * 2.0, 0.0001, 1.0);
  let w = F.invViewProj * ndc;
  let dir = normalize(w.xyz / w.w - F.camPos.xyz);
  var col = envColor(dir);
  // soft studio halo so the center of the viewport reads a touch brighter
  let uv = in.clip.xy * F.res.zw;
  let c = vec2f(uv.x - 0.5, (uv.y - 0.46) * 1.45);
  col += vec3f(0.014, 0.025, 0.036) * exp(-dot(c, c) * 4.2);
  return vec4f(col, 1.0);
}
`;

export const SHADOW_WGSL = FRAME_WGSL + /* wgsl */`
@group(0) @binding(0) var<uniform> F: FrameU;
struct ObjU {
  model: mat4x4f,
  color: vec4f,
  material: vec4f,
  extra: vec4f,
};
@group(1) @binding(0) var<uniform> O: ObjU;

@vertex fn vs(@location(0) pos: vec3f) -> @builtin(position) vec4f {
  return F.lightVP * O.model * vec4f(pos, 1.0);
}
`;

export const PBR_WGSL = FRAME_WGSL + ENV_WGSL + SIMPLE_VERTEX_LAYOUT_WGSL + /* wgsl */`
@group(0) @binding(0) var<uniform> F: FrameU;
@group(0) @binding(1) var shadowTex: texture_depth_2d;
@group(0) @binding(2) var shadowSamp: sampler_comparison;
struct ObjU {
  model: mat4x4f,
  color: vec4f,
  material: vec4f,
  extra: vec4f,
};
@group(1) @binding(0) var<uniform> O: ObjU;

@vertex fn vs(in: VIn) -> VOut {
  var out: VOut;
  let wp = O.model * vec4f(in.pos, 1.0);
  out.clip = F.viewProj * wp;
  out.wpos = wp.xyz;
  out.normal = mat3x3f(O.model[0].xyz, O.model[1].xyz, O.model[2].xyz) * in.normal;
  out.uv = in.uv;
  out.lpos = in.pos;
  return out;
}

fn shadowFactor(wpos: vec3f, N: vec3f, L: vec3f) -> f32 {
  let lc = F.lightVP * vec4f(wpos + N * 0.022, 1.0);
  let ndc = lc.xyz / lc.w;
  let uv = vec2f(ndc.x * 0.5 + 0.5, -ndc.y * 0.5 + 0.5);
  if (ndc.z > 1.0 || ndc.z < 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return 1.0;
  }
  let bias = 0.0015 + 0.0010 * (1.0 - max(dot(N, L), 0.0));
  let texel = 1.0 / 2048.0;
  var s = 0.0;
  for (var y = -1; y <= 1; y = y + 1) {
    for (var x = -1; x <= 1; x = x + 1) {
      s += textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(f32(x), f32(y)) * texel * 1.45, ndc.z - bias);
    }
  }
  return s / 9.0;
}

fn causticField(xz: vec2f, t: f32) -> f32 {
  let p = xz * 3.4;
  var v = 0.0;
  v += sin(p.x * 1.7 + t * 0.75 + sin(p.y * 2.1 - t * 0.55) * 1.25);
  v += sin(p.y * 2.2 - t * 0.95 + sin(p.x * 1.35 + t * 0.40) * 1.15);
  v += sin((p.x + p.y) * 1.55 + t * 0.65);
  let c = abs(v / 3.0);
  return pow(1.0 - clamp(c, 0.0, 1.0), 4.5);
}

fn ggxLight(N: vec3f, V: vec3f, L: vec3f, base: vec3f, metal: f32, rough: f32, lcol: vec3f, intensity: f32) -> vec3f {
  let ndl = max(dot(N, L), 0.0);
  if (ndl <= 0.0) { return vec3f(0.0); }
  let ndv = max(dot(N, V), 0.0001);
  let H = normalize(L + V);
  let ndh = max(dot(N, H), 0.0);
  let vdh = max(dot(V, H), 0.0);
  let a = max(rough * rough, 0.0015);
  let a2 = a * a;
  let denom = ndh * ndh * (a2 - 1.0) + 1.0;
  let D = a2 / (3.14159265 * denom * denom);
  let k = (rough + 1.0) * (rough + 1.0) / 8.0;
  let gv = ndv / (ndv * (1.0 - k) + k);
  let gl = ndl / (ndl * (1.0 - k) + k);
  let f0 = mix(vec3f(0.04), base, metal);
  let Fr = f0 + (vec3f(1.0) - f0) * pow(1.0 - vdh, 5.0);
  let spec = D * gv * gl * Fr / (4.0 * ndv * ndl + 0.0001);
  let diff = (1.0 - metal) * base / 3.14159265;
  return (diff + spec) * lcol * intensity * ndl;
}

@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let baseIn = O.color.rgb;
  let metallic = clamp(O.material.x, 0.0, 1.0);
  let rough = clamp(O.material.y, 0.04, 1.0);
  let kind = O.material.z;
  let emitStrength = O.material.w;

  var N = normalize(in.normal);
  let V = normalize(F.camPos.xyz - in.wpos);
  if (dot(N, V) < 0.0) { N = -N; }
  let L = normalize(F.keyDir.xyz);
  let sh = shadowFactor(in.wpos, N, L);

  var base = baseIn;
  var emission = vec3f(0.0);
  var localMetal = metallic;
  var localRough = rough;

  // kind 1: glowing station ring
  if (kind > 0.5 && kind < 1.5) {
    let r = length((in.uv - vec2f(0.5)) * 2.0);
    let ring = smoothstep(0.86, 0.92, r) * (1.0 - smoothstep(0.955, 0.995, r));
    let inner = smoothstep(0.55, 0.88, r) * (1.0 - smoothstep(0.86, 0.92, r));
    emission += baseIn * (ring * 2.8 + inner * 0.17) * emitStrength;
    base = baseIn * (0.30 + 0.55 * ring);
    localMetal = 0.25;
    localRough = 0.42;
  }
  // kind 2: wet bathymetry with animated caustics
  if (kind > 1.5 && kind < 2.5) {
    let c = causticField(in.wpos.xz, F.camPos.w);
    let c2 = causticField(in.wpos.xz * 1.7 + vec2f(0.3, 1.1), F.camPos.w * 1.3);
    let wet = smoothstep(0.0, 0.28, in.wpos.y);
    base = baseIn * (0.65 + 0.35 * wet);
    emission += vec3f(0.25, 0.72, 0.80) * (c * 0.34 + c2 * 0.12) * wet;
    localRough = min(localRough, 0.30);
  }
  // kind 3: resin/metal ball with rotating bands
  if (kind > 2.5 && kind < 3.5) {
    let bandY = abs(fract(in.uv.y * 3.0 + 0.08) - 0.5);
    let bandX = abs(fract(in.uv.x * 4.0 + 0.02) - 0.5);
    let stripe = (1.0 - smoothstep(0.030, 0.055, abs(bandY - 0.5))) * 0.0;
    let eq = 1.0 - smoothstep(0.030, 0.060, bandY);
    let mer = 1.0 - smoothstep(0.022, 0.045, bandX);
    let b = clamp(eq + mer * 0.45, 0.0, 1.0) * O.extra.x;
    let pale = mix(baseIn, vec3f(1.0, 0.96, 0.88), 0.72);
    base = mix(baseIn, pale, b * 0.72);
    emission += baseIn * b * 0.08;
    localRough = clamp(localRough - b * 0.08, 0.06, 1.0);
  }
  // kind 4: instrument table with concentric inlay rings
  if (kind > 3.5 && kind < 4.5) {
    let r = length((in.uv - vec2f(0.5)) * 2.0);
    let topMask = smoothstep(0.55, 0.85, N.y);
    let ring1 = smoothstep(0.905, 0.918, r) * (1.0 - smoothstep(0.952, 0.965, r));
    let ring2 = smoothstep(0.86, 0.866, r) * (1.0 - smoothstep(0.875, 0.881, r));
    let rings = smoothstep(0.25, 0.55, r) * (0.5 + 0.5 * sin(r * 42.0));
    let inlay = (ring1 * 1.4 + ring2 * 0.6) * topMask;
    emission += mix(baseIn, vec3f(0.95, 0.70, 0.36), 0.45) * inlay * 0.55;
    base = mix(baseIn, baseIn * (0.86 + 0.10 * rings), topMask * 0.5);
  }
  // kind 5: studio floor light pool
  if (kind > 4.5) {
    let d = length(in.wpos.xz);
    base = baseIn * (0.36 + 0.80 * exp(-d * d * 0.040));
    localRough = mix(0.62, 0.30, exp(-d * d * 0.028));
    localMetal = 0.0;
  }

  var col = vec3f(0.0);
  col += ggxLight(N, V, L, base, localMetal, localRough, F.keyColor.rgb, F.keyColor.a) * sh;
  col += ggxLight(N, V, normalize(F.fillDir.xyz), base, localMetal, localRough, F.fillColor.rgb, F.fillColor.a * 0.85);
  col += ggxLight(N, V, normalize(F.rimDir.xyz), base, localMetal, localRough, F.rimColor.rgb, F.rimColor.a * 0.70);

  // hemisphere diffuse + environment specular
  let hemi = mix(F.skyGround.rgb, F.skyZenith.rgb, N.y * 0.5 + 0.5);
  col += base * (1.0 - localMetal) * hemi * 0.72;
  let ndv = max(dot(N, V), 0.0);
  let R = reflect(-V, N);
  let fres = pow(1.0 - ndv, 5.0);
  let f0 = mix(vec3f(0.04), base, localMetal);
  let fenv = f0 + (max(vec3f(1.0 - localRough), f0) - f0) * fres;
  let env = envColor(mix(R, N, localRough * localRough * 0.55));
  col += env * fenv * (1.0 - localRough * 0.55) * 0.90;
  // soft rim
  col += F.rimColor.rgb * pow(1.0 - ndv, 3.0) * localRough * 0.15;

  col += emission;
  if (kind > 4.5) {
    let dist = length(in.wpos - F.camPos.xyz);
    let fog = smoothstep(8.0, 28.0, dist);
    col = mix(col, envColor(normalize(in.wpos - F.camPos.xyz)), fog);
    col *= vec3f(0.72, 0.80, 0.90);
  }
  return vec4f(col, O.color.a);
}
`;

// Instanced resin balls in the tank, read directly from the GPU simulation buffer.
export const BALL_INSTANCED_WGSL = FRAME_WGSL + ENV_WGSL + SIMPLE_VERTEX_LAYOUT_WGSL + /* wgsl */`
@group(0) @binding(0) var<uniform> F: FrameU;
@group(0) @binding(1) var shadowTex: texture_depth_2d;
@group(0) @binding(2) var shadowSamp: sampler_comparison;
struct BallGpu {
  pos: vec4f,
  vel: vec4f,
  quat: vec4f,
  angVel: vec4f,
};
struct BallPropGpu {
  a: vec4f, // density, invMass, releaseAt, radius
  b: vec4f, // restitution, group, pad, pad
};
@group(1) @binding(0) var<storage, read> balls: array<BallGpu>;
@group(1) @binding(1) var<storage, read> props: array<BallPropGpu>;

struct BallVOut {
  @builtin(position) clip: vec4f,
  @location(0) wpos: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat) groupId: f32,
};

fn quatRotate(qIn: vec4f, v: vec3f) -> vec3f {
  var q = qIn;
  if (dot(q, q) < 0.001) { q = vec4f(0.0, 0.0, 0.0, 1.0); }
  let u = q.xyz;
  let s = q.w;
  return v + 2.0 * cross(u, cross(u, v) + s * v);
}

@vertex fn vs(in: VIn, @builtin(instance_index) ii: u32) -> BallVOut {
  let b = balls[ii];
  let pr = props[ii];
  let r = b.pos.w;
  let wp = b.pos.xyz + quatRotate(b.quat, in.pos * r);
  var out: BallVOut;
  out.clip = F.viewProj * vec4f(wp, 1.0);
  out.wpos = wp;
  out.normal = quatRotate(b.quat, in.normal);
  out.uv = in.uv;
  out.groupId = pr.b.y;
  return out;
}

fn palette(g: f32) -> vec3f {
  if (g < 0.5) { return vec3f(1.00, 0.62, 0.16); }
  if (g < 1.5) { return vec3f(1.00, 0.28, 0.48); }
  if (g < 2.5) { return vec3f(0.16, 0.82, 0.86); }
  return vec3f(0.28, 0.38, 1.00);
}

fn shadowFactor(wpos: vec3f, N: vec3f, L: vec3f) -> f32 {
  let lc = F.lightVP * vec4f(wpos + N * 0.022, 1.0);
  let ndc = lc.xyz / lc.w;
  let uv = vec2f(ndc.x * 0.5 + 0.5, -ndc.y * 0.5 + 0.5);
  if (ndc.z > 1.0 || ndc.z < 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return 1.0;
  }
  let bias = 0.0015 + 0.0010 * (1.0 - max(dot(N, L), 0.0));
  let texel = 1.0 / 2048.0;
  var s = 0.0;
  for (var y = -1; y <= 1; y = y + 1) {
    for (var x = -1; x <= 1; x = x + 1) {
      s += textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(f32(x), f32(y)) * texel * 1.45, ndc.z - bias);
    }
  }
  return s / 9.0;
}

fn ggxLight(N: vec3f, V: vec3f, L: vec3f, base: vec3f, metal: f32, rough: f32, lcol: vec3f, intensity: f32) -> vec3f {
  let ndl = max(dot(N, L), 0.0);
  if (ndl <= 0.0) { return vec3f(0.0); }
  let ndv = max(dot(N, V), 0.0001);
  let H = normalize(L + V);
  let ndh = max(dot(N, H), 0.0);
  let vdh = max(dot(V, H), 0.0);
  let a = max(rough * rough, 0.0015);
  let a2 = a * a;
  let denom = ndh * ndh * (a2 - 1.0) + 1.0;
  let D = a2 / (3.14159265 * denom * denom);
  let k = (rough + 1.0) * (rough + 1.0) / 8.0;
  let gv = ndv / (ndv * (1.0 - k) + k);
  let gl = ndl / (ndl * (1.0 - k) + k);
  let f0 = mix(vec3f(0.04), base, metal);
  let Fr = f0 + (vec3f(1.0) - f0) * pow(1.0 - vdh, 5.0);
  let spec = D * gv * gl * Fr / (4.0 * ndv * ndl + 0.0001);
  let diff = (1.0 - metal) * base / 3.14159265;
  return (diff + spec) * lcol * intensity * ndl;
}

@fragment fn fs(in: BallVOut) -> @location(0) vec4f {
  var N = normalize(in.normal);
  let V = normalize(F.camPos.xyz - in.wpos);
  if (dot(N, V) < 0.0) { N = -N; }
  let L = normalize(F.keyDir.xyz);
  let sh = shadowFactor(in.wpos, N, L);
  var base = palette(in.groupId);
  let bandY = abs(fract(in.uv.y * 3.0 + 0.08) - 0.5);
  let bandX = abs(fract(in.uv.x * 4.0 + 0.02) - 0.5);
  let eq = 1.0 - smoothstep(0.035, 0.070, bandY);
  let mer = 1.0 - smoothstep(0.025, 0.050, bandX);
  let b = clamp(eq + mer * 0.40, 0.0, 1.0);
  base = mix(base, vec3f(1.0, 0.95, 0.86), b * 0.62);
  let metal = 0.18 + 0.15 * b;
  let rough = 0.24 - 0.06 * b;
  var col = vec3f(0.0);
  col += ggxLight(N, V, L, base, metal, rough, F.keyColor.rgb, F.keyColor.a) * sh;
  col += ggxLight(N, V, normalize(F.fillDir.xyz), base, metal, rough, F.fillColor.rgb, F.fillColor.a * 0.9);
  col += ggxLight(N, V, normalize(F.rimDir.xyz), base, metal, rough, F.rimColor.rgb, F.rimColor.a * 0.8);
  let hemi = mix(F.skyGround.rgb, F.skyZenith.rgb, N.y * 0.5 + 0.5);
  col += base * hemi * 0.75;
  let ndv = max(dot(N, V), 0.0);
  let R = reflect(-V, N);
  let fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
  let env = envColor(mix(R, N, rough * rough * 0.4));
  col += env * (0.15 + base * 0.85) * fres * 1.3;
  col += base * pow(1.0 - ndv, 2.5) * 0.14;
  return vec4f(col, 1.0);
}
`;

export const BALL_SHADOW_WGSL = FRAME_WGSL + SIMPLE_VERTEX_LAYOUT_WGSL + /* wgsl */`
@group(0) @binding(0) var<uniform> F: FrameU;
struct BallGpu {
  pos: vec4f,
  vel: vec4f,
  quat: vec4f,
  angVel: vec4f,
};
struct BallPropGpu {
  a: vec4f,
  b: vec4f,
};
@group(1) @binding(0) var<storage, read> balls: array<BallGpu>;
@group(1) @binding(1) var<storage, read> props: array<BallPropGpu>;

fn quatRotate(qIn: vec4f, v: vec3f) -> vec3f {
  var q = qIn;
  if (dot(q, q) < 0.001) { q = vec4f(0.0, 0.0, 0.0, 1.0); }
  let u = q.xyz;
  let s = q.w;
  return v + 2.0 * cross(u, cross(u, v) + s * v);
}

@vertex fn vs(in: VIn, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let b = balls[ii];
  let wp = b.pos.xyz + quatRotate(b.quat, in.pos * b.pos.w);
  return F.lightVP * vec4f(wp, 1.0);
}
`;

export const JELLY_WGSL = FRAME_WGSL + ENV_WGSL + SIMPLE_VERTEX_LAYOUT_WGSL + /* wgsl */`
@group(0) @binding(0) var<uniform> F: FrameU;
@group(0) @binding(1) var shadowTex: texture_depth_2d;
@group(0) @binding(2) var shadowSamp: sampler_comparison;
struct ObjU {
  model: mat4x4f,
  color: vec4f,
  material: vec4f,
  extra: vec4f,
};
@group(1) @binding(0) var<uniform> O: ObjU;

@vertex fn vs(in: VIn) -> VOut {
  var out: VOut;
  out.clip = F.viewProj * O.model * vec4f(in.pos, 1.0);
  out.wpos = in.pos;
  out.normal = normalize(in.normal);
  out.uv = in.uv;
  out.lpos = in.pos;
  return out;
}

@fragment fn fsFront(in: VOut) -> @location(0) vec4f {
  let N = normalize(in.normal);
  let V = normalize(F.camPos.xyz - in.wpos);
  let base = O.color.rgb;
  let ndv = clamp(dot(N, V), 0.0, 1.0);
  let keyL = normalize(F.keyDir.xyz);
  let wrap = clamp((dot(N, keyL) + 0.55) / 1.55, 0.0, 1.0);
  let center = pow(ndv, 1.55);
  let fres = pow(1.0 - ndv, 2.8);

  let core = base * (0.44 + 0.42 * wrap) + base * base * 0.38 + vec3f(0.02, 0.035, 0.03);
  var col = mix(base * 0.26, core, 0.48 + 0.46 * center);
  // transmitted key light: gives the molded jelly an inner glow
  let trans = pow(clamp(dot(N, -keyL), 0.0, 1.0), 1.35);
  col += base * F.keyColor.rgb * trans * 0.72;
  let trans2 = pow(clamp(dot(N, -normalize(F.fillDir.xyz)), 0.0, 1.0), 1.8);
  col += base * F.fillColor.rgb * trans2 * 0.35;
  // wet highlights
  let H = normalize(keyL + V);
  let spec = pow(max(dot(N, H), 0.0), 120.0) * 2.8 + pow(max(dot(N, H), 0.0), 22.0) * 0.24;
  col += F.keyColor.rgb * spec * F.keyColor.a * 0.42;
  let Hf = normalize(normalize(F.fillDir.xyz) + V);
  col += F.fillColor.rgb * pow(max(dot(N, Hf), 0.0), 70.0) * F.fillColor.a * 0.32;
  let Hr = normalize(normalize(F.rimDir.xyz) + V);
  col += F.rimColor.rgb * pow(max(dot(N, Hr), 0.0), 38.0) * 0.75;
  // scattering rim + faint surface gel texture
  col += mix(base, vec3f(1.0, 0.96, 0.90), 0.45) * fres * 0.85;
  let grain = sin(in.wpos.x * 34.0 + in.wpos.y * 29.0 + in.wpos.z * 31.0) * sin(in.wpos.y * 53.0 - in.wpos.z * 19.0);
  col += base * (0.018 * grain);
  let selected = O.extra.w;
  col += vec3f(1.0, 0.74, 0.38) * fres * selected * 0.45;

  let alpha = clamp(0.54 + 0.27 * fres + 0.11 * center, 0.0, 0.95);
  return vec4f(col, alpha);
}

@fragment fn fsBack(in: VOut) -> @location(0) vec4f {
  let N = -normalize(in.normal);
  let V = normalize(F.camPos.xyz - in.wpos);
  let base = O.color.rgb;
  let ndv = max(dot(N, V), 0.0);
  let glow = pow(ndv, 2.0);
  let col = base * (0.35 + 0.5 * glow) + base * base * 0.5 + base * F.fillColor.rgb * 0.35;
  return vec4f(col, 0.28);
}
`;

export const GLASS_WGSL = FRAME_WGSL + ENV_WGSL + SIMPLE_VERTEX_LAYOUT_WGSL + /* wgsl */`
@group(0) @binding(0) var<uniform> F: FrameU;
@group(0) @binding(1) var shadowTex: texture_depth_2d;
@group(0) @binding(2) var shadowSamp: sampler_comparison;
struct ObjU {
  model: mat4x4f,
  color: vec4f,
  material: vec4f,
  extra: vec4f,
};
@group(1) @binding(0) var<uniform> O: ObjU;

@vertex fn vs(in: VIn) -> VOut {
  var out: VOut;
  let wp = O.model * vec4f(in.pos, 1.0);
  out.clip = F.viewProj * wp;
  out.wpos = wp.xyz;
  out.normal = mat3x3f(O.model[0].xyz, O.model[1].xyz, O.model[2].xyz) * in.normal;
  out.uv = in.uv;
  out.lpos = in.pos;
  return out;
}

@fragment fn fs(in: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  var N = normalize(in.normal);
  if (!front) { N = -N; }
  let V = normalize(F.camPos.xyz - in.wpos);
  let ndv = clamp(dot(N, V), 0.0, 1.0);
  let fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
  let R = reflect(-V, N);
  let env = envColor(R);
  let keyL = normalize(F.keyDir.xyz);
  let H = normalize(keyL + V);
  let streak = pow(max(dot(N, H), 0.0), 180.0) * 2.4 + pow(max(dot(N, H), 0.0), 18.0) * 0.12;
  // pane edges: uv is local to each panel
  let edgeD = min(min(in.uv.x, 1.0 - in.uv.x), min(in.uv.y, 1.0 - in.uv.y));
  let edge = 1.0 - smoothstep(0.0, 0.026, edgeD);
  let rimSoft = 1.0 - smoothstep(0.0, 0.09, edgeD);
  // faint vertical wipe highlights
  let wipe = pow(max(0.0, sin((in.uv.x * 1.9 + in.uv.y * 0.45) * 6.2831 + 0.8)), 18.0) * 0.035;

  var col = env * (0.32 + 0.68 * fres);
  col += F.keyColor.rgb * streak * 0.45;
  col += vec3f(0.42, 0.84, 0.96) * edge * 0.85 + vec3f(0.14, 0.38, 0.48) * rimSoft * 0.22;
  col += vec3f(0.55, 0.92, 1.0) * wipe;
  let alpha = clamp(0.028 + fres * 0.40 + streak * 0.20 + edge * 0.45 + rimSoft * 0.07 + wipe * 0.45, 0.0, 0.86);
  return vec4f(col, alpha);
}
`;

// Water particle sphere-splat depth pass. Draws billboarded sphere impostors and writes
// ray-sphere front depth; this is the screen-space fluid surface reconstruction input.
export const FLUID_DEPTH_WGSL = FRAME_WGSL + ENV_WGSL + /* wgsl */`
@group(0) @binding(0) var<uniform> F: FrameU;
struct Particle {
  pos: vec4f,
  vel: vec4f,
};
@group(0) @binding(1) var<storage, read> particles: array<Particle>;
@group(0) @binding(2) var sceneDepth: texture_depth_2d;

struct BOut {
  @builtin(position) clip: vec4f,
  @location(0) center: vec3f,
  @location(1) uv: vec2f,
  @location(2) radius: f32,
};
struct FragOut {
  @location(0) color: vec4f,
  @builtin(frag_depth) depth: f32,
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BOut {
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0)
  );
  let c = corners[vi];
  let P = particles[ii];
  let rad = 0.060;
  let wp = P.pos.xyz + F.camRight.xyz * (c.x * rad * 1.32) + F.camUp.xyz * (c.y * rad * 1.32);
  var out: BOut;
  out.clip = F.viewProj * vec4f(wp, 1.0);
  out.center = P.pos.xyz;
  out.uv = c;
  out.radius = rad;
  return out;
}

@fragment fn fs(in: BOut) -> FragOut {
  var out: FragOut;
  let px = vec2i(in.clip.xy);
  let pixNdc = vec4f(in.clip.x / F.res.x * 2.0 - 1.0, 1.0 - in.clip.y / F.res.y * 2.0, 0.0001, 1.0);
  let farW = F.invViewProj * pixNdc;
  let farPos = farW.xyz / farW.w;
  let ro = F.camPos.xyz;
  let rd = normalize(farPos - ro);
  let oc = ro - in.center;
  let b = dot(oc, rd);
  let c = dot(oc, oc) - in.radius * in.radius;
  let disc = b * b - c;
  if (disc < 0.0) { discard; }
  let t = -b - sqrt(disc);
  if (t < 0.0) { discard; }
  let hit = ro + rd * t;
  let clip = F.viewProj * vec4f(hit, 1.0);
  let depth = clip.z / clip.w;
  if (depth <= 0.0 || depth >= 0.99999) { discard; }
  let sceneD = textureLoad(sceneDepth, px, 0);
  if (depth >= sceneD - 0.00035) { discard; }
  out.color = vec4f(linearDepth(depth, F.extra.z, F.extra.w), 0.0, 0.0, 1.0);
  out.depth = depth;
  return out;
}
`;

// Additive thickness / foam / coverage accumulation for the fluid composite.
export const FLUID_THICK_WGSL = FRAME_WGSL + ENV_WGSL + /* wgsl */`
@group(0) @binding(0) var<uniform> F: FrameU;
struct Particle {
  pos: vec4f,
  vel: vec4f, // xyz, foam in w
};
@group(0) @binding(1) var<storage, read> particles: array<Particle>;
@group(0) @binding(2) var sceneDepth: texture_depth_2d;

struct BOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) foam: f32,
  @location(2) viewDepth: f32,
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BOut {
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0)
  );
  let c = corners[vi];
  let P = particles[ii];
  let rad = 0.080;
  let wp = P.pos.xyz + F.camRight.xyz * (c.x * rad) + F.camUp.xyz * (c.y * rad);
  var out: BOut;
  out.clip = F.viewProj * vec4f(wp, 1.0);
  out.uv = c;
  out.foam = clamp(P.vel.w, 0.0, 1.0);
  let vp = F.view * vec4f(P.pos.xyz, 1.0);
  out.viewDepth = -vp.z;
  return out;
}

@fragment fn fs(in: BOut) -> @location(0) vec4f {
  let r2 = dot(in.uv, in.uv);
  if (r2 >= 1.0) { discard; }
  let px = vec2i(in.clip.xy);
  let sd = textureLoad(sceneDepth, px, 0);
  let sceneLin = linearDepth(sd, F.extra.z, F.extra.w);
  if (in.viewDepth - 0.085 > sceneLin) { discard; }
  let k = pow(1.0 - r2, 1.6);
  let thick = k * 0.050;
  let foam = k * in.foam * 0.68;
  let cov = k * 0.68;
  return vec4f(thick, foam, cov, 0.0);
}
`;

export const FLUID_BLUR_WGSL = /* wgsl */`
struct BlurU {
  step: vec4f,
};
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> B: BlurU;

struct BOut { @builtin(position) clip: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> BOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: BOut;
  o.clip = vec4f(p[vi], 0.0, 1.0);
  return o;
}
@fragment fn fs(in: BOut) -> @location(0) vec4f {
  let dims = vec2i(textureDimensions(src));
  let p = vec2i(in.clip.xy);
  let step = vec2i(B.step.xy);
  var sum = 0.0;
  var wsum = 0.0;
  for (var i = -4; i <= 4; i = i + 1) {
    let fi = f32(i);
    let w = exp(-(fi * fi) / 9.6);
    let q = clamp(p + step * i, vec2i(0), dims - vec2i(1));
    let v = textureLoad(src, q, 0).r;
    if (v > 0.0001) {
      sum += v * w;
      wsum += w;
    }
  }
  let outV = select(0.0, sum / wsum, wsum > 0.0001);
  return vec4f(outV, 0.0, 0.0, 1.0);
}
`;

export const FLUID_COMPOSITE_WGSL = FRAME_WGSL + ENV_WGSL + /* wgsl */`
@group(0) @binding(0) var<uniform> F: FrameU;
@group(0) @binding(1) var sceneColor: texture_2d<f32>;
@group(0) @binding(2) var sceneDepth: texture_depth_2d;
@group(0) @binding(3) var smoothTex: texture_2d<f32>;
@group(0) @binding(4) var rawTex: texture_2d<f32>;
@group(0) @binding(5) var thickFoam: texture_2d<f32>;
@group(0) @binding(6) var linSamp: sampler;

struct BOut { @builtin(position) clip: vec4f };

@vertex fn vs(@builtin(vertex_index) vi: u32) -> BOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: BOut;
  o.clip = vec4f(p[vi], 0.0, 1.0);
  return o;
}

fn viewPosAt(p: vec2i, lin: f32) -> vec3f {
  let dims = vec2i(textureDimensions(smoothTex));
  let q = clamp(p, vec2i(0), dims - vec2i(1));
  let d = linearDepth(0.0, F.extra.z, F.extra.w); // unused placeholder to keep function shape
  let uv = (vec2f(q) + vec2f(0.5)) * F.res.zw;
  // Reconstruct the view-space ray direction from the inverse view-projection.
  let ndc = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0001, 1.0);
  let w = F.invViewProj * ndc;
  let worldFar = w.xyz / w.w;
  let vdir = normalize((F.view * vec4f(worldFar, 1.0)).xyz);
  return vdir * lin;
}

@fragment fn fs(in: BOut) -> @location(0) vec4f {
  let px = vec2i(in.clip.xy);
  let dims = vec2i(textureDimensions(smoothTex));
  let sceneCol = textureLoad(sceneColor, px, 0).rgb;
  let sceneD = textureLoad(sceneDepth, px, 0);
  let rawLin = textureLoad(rawTex, px, 0).r;
  let smoothLin = textureLoad(smoothTex, px, 0).r;
  let tf = textureLoad(thickFoam, px, 0).rgb;
  let cov = clamp(tf.b * 1.25, 0.0, 1.0);
  if (smoothLin <= 0.0001 || rawLin <= 0.0001 || cov <= 0.001) {
    return vec4f(sceneCol, 1.0);
  }
  let sceneLin = linearDepth(sceneD, F.extra.z, F.extra.w);
  if (smoothLin > sceneLin + 0.02) {
    return vec4f(sceneCol, 1.0);
  }
  let c = viewPosAt(px, smoothLin);
  var linR = textureLoad(smoothTex, clamp(px + vec2i(2, 0), vec2i(0), dims - vec2i(1)), 0).r;
  var linD = textureLoad(smoothTex, clamp(px + vec2i(0, 2), vec2i(0), dims - vec2i(1)), 0).r;
  if (linR <= 0.0001) { linR = smoothLin; }
  if (linD <= 0.0001) { linD = smoothLin; }
  let cr = viewPosAt(px + vec2i(2, 0), linR);
  let cd = viewPosAt(px + vec2i(0, 2), linD);
  var dx = cr - c;
  var dy = cd - c;
  if (length(dx) > 0.6) { dx = vec3f(0.02, 0.0, 0.0); }
  if (length(dy) > 0.6) { dy = vec3f(0.0, -0.02, 0.0); }
  var Nv = normalize(cross(dy, dx));
  let Vv = normalize(-c);
  if (dot(Nv, Vv) < 0.0) { Nv = -Nv; }
  let ndv0 = clamp(dot(Nv, Vv), 0.0, 1.0);
  let ripple = vec3f(
    sin(c.x * 46.0 + c.z * 19.0 + F.camPos.w * 2.3),
    sin(c.z * 41.0 - c.x * 15.0 - F.camPos.w * 1.7),
    0.0
  );
  Nv = normalize(Nv + ripple * (0.028 + 0.045 * (1.0 - ndv0)));
  let Nw = normalize((F.invView * vec4f(Nv, 0.0)).xyz);
  let Vw = normalize(-c);
  let Vworld = normalize(F.invView * vec4f(Vv, 0.0)).xyz;
  let wpos = (F.invView * vec4f(c, 1.0)).xyz;
  let wallFade = 1.0 - 0.92 * smoothstep(0.66, 0.82, abs(wpos.z));

  let ndv = clamp(dot(Nv, Vv), 0.0, 1.0);
  let fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  let R = reflect(-Vworld, Nw);
  var refl = envColor(R);
  let L = normalize(F.keyDir.xyz);
  let H = normalize(L + Vworld);
  let spec = (pow(max(dot(Nw, H), 0.0), 110.0) * 1.9 + pow(max(dot(Nw, H), 0.0), 22.0) * 0.16);
  refl += F.keyColor.rgb * spec * F.keyColor.a * 0.55;
  let H2 = normalize(normalize(F.fillDir.xyz) + Vworld);
  refl += F.fillColor.rgb * pow(max(dot(Nw, H2), 0.0), 80.0) * 0.6;

  // refraction offset in screen space
  let uvBase = in.clip.xy * F.res.zw;
  let refrOff = vec2f(Nv.x, -Nv.y) * (0.048 / max(0.55, smoothLin * 0.55));
  let uvRefr = clamp(uvBase + refrOff, vec2f(0.002), vec2f(0.998));
  var refrCol = textureSampleLevel(sceneColor, linSamp, uvRefr, 0.0).rgb;
  // shoreline foam / bubbles should not drag the whole floor into the surface
  let absorb = clamp(tf.r * 1.75, 0.0, 1.0);
  let waterDeep = vec3f(0.022, 0.175, 0.245);
  var waterCol = mix(refrCol, waterDeep, 0.25 + 0.26 * absorb);
  waterCol *= mix(vec3f(1.0), vec3f(0.64, 0.88, 0.94), absorb * 0.50);
  waterCol += vec3f(0.025, 0.145, 0.19) * absorb * 0.20;

  // soft caustic light spilling on the surface
  let ca = sin(c.x * 19.0 + c.y * 13.0 + F.camPos.w * 1.1) * sin(c.y * 17.0 - c.z * 11.0 - F.camPos.w * 0.7 + c.x * 8.0);
  waterCol += vec3f(0.08, 0.28, 0.33) * pow(max(ca, 0.0), 4.0) * 0.14;

  // white water from particle foam
  let f0 = 1.0 - exp(-tf.g * 1.55);
  var f = smoothstep(0.06, 0.82, f0);
  let lace = 0.82 + 0.18 * sin(c.x * 35.0 + c.z * 23.0 + F.camPos.w * 2.4) * sin(c.y * 39.0 - c.x * 17.0 - F.camPos.w * 1.6);
  f *= clamp(lace, 0.60, 1.0);
  let nDotL = clamp(dot(Nw, L) * 0.5 + 0.65, 0.0, 1.0);
  let foamCol = mix(vec3f(0.76, 0.87, 0.91) * (0.50 + 0.58 * nDotL) + F.fillColor.rgb * 0.14, waterCol, 0.20);
  var col = mix(waterCol, foamCol, clamp(f, 0.0, 0.86));
  col = mix(col, refl, clamp(fres * 0.82 + 0.05 * (1.0 - f), 0.0, 0.86));
  // bright specular glints
  col += F.keyColor.rgb * spec * 0.48 * wallFade;
  col += vec3f(0.55, 0.92, 1.0) * pow(1.0 - ndv, 4.0) * 0.10;

  let alpha = smoothstep(0.02, 0.82, cov);
  return vec4f(mix(sceneCol, col, alpha), 1.0);
}
`;

export const TONEMAP_WGSL = /* wgsl */`
struct PostU {
  params: vec4f, // exposure, bloom, vignette, time
  outRes: vec4f, // output framebuffer width, height, 1/w, 1/h
};
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> P: PostU;

struct BOut { @builtin(position) clip: vec4f };

@vertex fn vs(@builtin(vertex_index) vi: u32) -> BOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: BOut;
  o.clip = vec4f(p[vi], 0.0, 1.0);
  return o;
}

fn aces(x: vec3f) -> vec3f {
  let a = 2.51; let b = 0.03; let c = 2.43; let d = 0.59; let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
}

@fragment fn fs(in: BOut) -> @location(0) vec4f {
  let dims = P.outRes.xy;
  let uv = in.clip.xy / dims;
  // resolve: gentle 4-tap reconstruction for a clean, anti-aliased image
  let px = 1.0 / dims;
  var col = textureSampleLevel(src, samp, uv, 0.0).rgb * 0.40;
  col += textureSampleLevel(src, samp, uv + vec2f(px.x, px.y) * 0.75, 0.0).rgb * 0.15;
  col += textureSampleLevel(src, samp, uv + vec2f(-px.x, px.y) * 0.75, 0.0).rgb * 0.15;
  col += textureSampleLevel(src, samp, uv + vec2f(px.x, -px.y) * 0.75, 0.0).rgb * 0.15;
  col += textureSampleLevel(src, samp, uv + vec2f(-px.x, -px.y) * 0.75, 0.0).rgb * 0.15;

  // cheap bloom from bright regions
  var bloom = vec3f(0.0);
  let n = 8;
  for (var i = 0; i < 8; i = i + 1) {
    let a = f32(i) * 0.785398;
    let off = vec2f(cos(a), sin(a)) * px * 14.0;
    let s = textureSampleLevel(src, samp, uv + off, 0.0).rgb;
    bloom += max(s - vec3f(0.85), vec3f(0.0));
  }
  bloom /= 8.0;
  col += bloom * P.params.y;

  col *= P.params.x;
  col = aces(col);
  // filmic grade
  let luma = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  col = mix(vec3f(luma), col, 1.08);
  col = clamp(col, vec3f(0.0), vec3f(1.0));
  col = pow(col, vec3f(1.0 / 2.2));

  // vignette + tiny warm/cool split tone
  let p = uv * 2.0 - 1.0;
  let vig = 1.0 - P.params.z * smoothstep(0.35, 1.38, length(p * vec2(0.88, 1.0)));
  col *= vig;
  col += vec3f(0.010, 0.004, -0.004) * (0.5 - uv.y) * 0.6;
  // subtle grain
  let gr = fract(sin(dot(in.clip.xy + P.params.w * 31.0, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5;
  col += gr * 0.010;
  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;
