// Renderer for the impact scene.
// Passes: key-light shadow depth, coloured transmission shadow of the gel,
// top-down contact map, opaque scene, gel optical depth, gel front surface,
// composite (refraction + absorption + scattering + gloss), post.
import { FRAME_WGSL, FRAME_SIZE, ENV_WGSL, FULLSCREEN_WGSL } from './common.js';
import { shader, bufferFrom } from '../gpu.js';
import { icosphere, baryPatch, stageMesh } from './geometry.js';
import { STAGE, JELLIES } from '../jelly/world.js';
import { mulberry32 } from '../jelly/mesh.js';
import { ortho, lookAt, multiply } from '../math.js';

const MAX_BALLS = 12;
const MAX_TRIS = 40000;
const MAX_SEEDS = 512;

const COMMON = /* wgsl */ `
${FRAME_WGSL}
${ENV_WGSL}
struct Ball { centre: vec3f, radius: f32, quat: vec4f, info: vec4f }
struct Body { sigma: vec4f, tint: vec4f }
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> balls: array<Ball, ${MAX_BALLS}>;
@group(0) @binding(2) var<uniform> bodies: array<Body, 4>;
`;

const SHADOWING = /* wgsl */ `
@group(1) @binding(0) var shadowMap: texture_depth_2d;
@group(1) @binding(1) var shadowSamp: sampler_comparison;
@group(1) @binding(2) var gelShadow: texture_2d<f32>;
@group(1) @binding(3) var gelNear: texture_2d<f32>;
@group(1) @binding(4) var topMap: texture_2d<f32>;
@group(1) @binding(5) var linSamp: sampler;

fn lightCoord(p: vec3f) -> vec3f {
  let c = frame.lightViewProj * vec4f(p, 1.0);
  return vec3f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5, c.z);
}

fn hardShadow(p: vec3f, bias: f32) -> f32 {
  let c = lightCoord(p);
  if (any(c.xy < vec2f(0.0)) || any(c.xy > vec2f(1.0))) { return 1.0; }
  let t = 1.0 / vec2f(textureDimensions(shadowMap));
  var s = 0.0;
  for (var j = -2; j <= 2; j++) {
    for (var i = -2; i <= 2; i++) {
      s += textureSampleCompareLevel(shadowMap, shadowSamp, c.xy + vec2f(f32(i), f32(j)) * t * 1.6, c.z - bias);
    }
  }
  return s / 25.0;
}

// tinted light that made it through the gel
fn gelTransmission(p: vec3f) -> vec3f {
  let c = lightCoord(p);
  if (any(c.xy < vec2f(0.0)) || any(c.xy > vec2f(1.0))) { return vec3f(1.0); }
  let t = 1.0 / vec2f(textureDimensions(gelShadow));
  var od = vec3f(0.0);
  var cover = 0.0;
  for (var j = -2; j <= 2; j++) {
    for (var i = -2; i <= 2; i++) {
      let uv = c.xy + vec2f(f32(i), f32(j)) * t * 1.7;
      let near = textureSampleLevel(gelNear, linSamp, uv, 0.0).r;
      let inShade = select(0.0, 1.0, near < c.z - 0.004);
      od += max(textureSampleLevel(gelShadow, linSamp, uv, 0.0).rgb, vec3f(0.0)) * inShade;
      cover += inShade;
    }
  }
  od /= 25.0;
  cover /= 25.0;
  return mix(vec3f(1.0), vec3f(0.34), cover) * exp(-od * 0.22) + vec3f(0.05) * cover;
}

fn topUv(p: vec3f) -> vec2f {
  return vec2f(p.x / (STAGE_HALF.x * 2.0) + 0.5, p.z / (STAGE_HALF.y * 2.0) + 0.5);
}

// darkening where gel or balls come close to a surface point
fn contactAO(p: vec3f, n: vec3f, skip: i32) -> f32 {
  var occ = 0.0;
  if (n.y > 0.5) {
    for (var k = 0; k < 16; k++) {
      let a = f32(k) * 2.39996;
      let r = 0.052 * sqrt((f32(k) + 0.5) / 16.0);
      let h = textureSampleLevel(topMap, linSamp, topUv(p + vec3f(cos(a) * r, 0.0, sin(a) * r)), 0.0).r;
      let gap = h - p.y;
      occ += (1.0 - smoothstep(0.0, 0.05, gap)) * step(-0.01, gap);
    }
    occ = occ / 16.0 * 0.72;
  }
  var ao = 1.0 - occ;
  for (var i = 0; i < ${MAX_BALLS}; i++) {
    if (i == skip || balls[i].radius <= 0.0) { continue; }
    let d = balls[i].centre - p;
    let l2 = dot(d, d);
    let r = balls[i].radius;
    let k = max(dot(n, d / sqrt(l2)), 0.0) * r * r / max(l2, r * r);
    ao *= 1.0 - 0.85 * k;
  }
  return ao;
}
`;

const SOLID = /* wgsl */ `
${COMMON}
${SHADOWING}
struct SOut {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) obj: vec3f,
  @location(3) @interpolate(flat) mat: f32,
  @location(4) @interpolate(flat) index: i32,
}
struct Target { @location(0) color: vec4f, @location(1) dist: vec4f }

@vertex fn vsStage(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) m: f32) -> SOut {
  var o: SOut;
  o.pos = frame.viewProj * vec4f(p, 1.0);
  o.world = p; o.normal = n; o.obj = p; o.mat = m; o.index = -1;
  return o;
}

fn qrot(q: vec4f, v: vec3f) -> vec3f {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

@vertex fn vsBall(@location(0) p: vec3f, @builtin(instance_index) i: u32) -> SOut {
  var o: SOut;
  let b = balls[i];
  let n = qrot(b.quat, p);
  let w = b.centre + n * b.radius;
  o.pos = frame.viewProj * vec4f(w, 1.0);
  o.world = w; o.normal = n; o.obj = p; o.mat = 10.0 + b.info.x; o.index = i32(i);
  return o;
}

@vertex fn vsShadowBall(@location(0) p: vec3f, @builtin(instance_index) i: u32) -> @builtin(position) vec4f {
  let b = balls[i];
  return frame.lightViewProj * vec4f(b.centre + p * b.radius, 1.0);
}
@vertex fn vsShadowStage(@location(0) p: vec3f) -> @builtin(position) vec4f {
  return frame.lightViewProj * vec4f(p, 1.0);
}

@fragment fn fsSolid(in: SOut) -> Target {
  var n = normalize(in.normal);
  let v = normalize(frame.camPos.xyz - in.world);
  let l = frame.lightDir.xyz;
  var albedo = vec3f(0.1);
  var f0 = vec3f(0.04);
  var rough = 0.45;
  var metal = 0.0;
  let id = i32(in.mat + 0.5);
  if (id == 0) {
    albedo = stoneAlbedo(in.world);
    rough = 0.34 + 0.14 * fbm(in.world * 23.0);
  } else if (id == 1) {
    metal = 1.0;
    f0 = vec3f(0.80, 0.60, 0.30);
    rough = 0.3 + 0.12 * vnoise(in.world * vec3f(60.0, 700.0, 60.0));
  } else {
    let p = in.obj;
    let band = smoothstep(0.075, 0.055, abs(p.y));
    if (id == 10) {            // polished steel
      metal = 1.0; f0 = vec3f(0.66, 0.68, 0.71);
      rough = 0.09 + 0.1 * smoothstep(0.55, 0.8, fbm(p * 7.0));
      f0 *= 1.0 - 0.45 * band;
    } else if (id == 11) {     // granite
      let a = vnoise(p * 17.0);
      let b = vnoise(p * 31.0 + 4.0);
      albedo = vec3f(0.33, 0.31, 0.29);
      albedo = mix(albedo, vec3f(0.62, 0.55, 0.50), step(0.66, a));
      albedo = mix(albedo, vec3f(0.06, 0.06, 0.065), step(0.68, b));
      albedo *= 0.75 + 0.5 * fbm(p * 5.0);
      albedo *= 1.0 - 0.3 * band;
      rough = 0.5;
      n = normalize(n + 0.12 * (vec3f(vnoise(p * 45.0), vnoise(p * 45.0 + 9.0), vnoise(p * 45.0 + 3.0)) - 0.5));
    } else if (id == 12) {     // brass
      metal = 1.0; f0 = vec3f(0.89, 0.68, 0.36);
      rough = 0.18 + 0.2 * smoothstep(0.5, 0.75, fbm(p * 5.0));
      f0 *= 1.0 - 0.5 * band;
    } else {                   // cast iron
      metal = 1.0; f0 = vec3f(0.27, 0.255, 0.25) * (0.75 + 0.5 * fbm(p * 9.0));
      rough = 0.34;
      n = normalize(n + 0.1 * (vec3f(vnoise(p * 28.0), vnoise(p * 28.0 + 7.0), vnoise(p * 28.0 + 2.0)) - 0.5));
      f0 = mix(f0, vec3f(0.75, 0.42, 0.12), band);
    }
  }

  let shadow = hardShadow(in.world + n * 0.003, 0.0015);
  let gel = gelTransmission(in.world);
  let ao = contactAO(in.world, n, in.index);
  let light = KEY_COLOR * shadow * gel;
  let nl = max(dot(n, l), 0.0);
  let r = reflect(-v, n);
  var col = vec3f(0.0);
  if (metal > 0.5) {
    let fr = fresnel(max(dot(n, v), 0.0), f0);
    var env = envRefl(r, rough);
    // the table occludes and tints the lower hemisphere
    env = mix(env, stoneAlbedo(in.world * 0.5) * 0.9 + vec3f(0.012), smoothstep(0.02, -0.3, r.y));
    col = fr * env * mix(1.0, ao, 0.7) + ggx(n, v, l, rough, f0) * light;
  } else {
    let amb = mix(vec3f(0.05, 0.047, 0.045), vec3f(0.17, 0.185, 0.215), n.y * 0.5 + 0.5);
    col = albedo * (amb * ao + light * nl / PI * (0.55 + 0.45 * ao));
    col += ggx(n, v, l, rough, f0) * light;
    let fr = fresnel(max(dot(n, v), 0.0), f0);
    col += fr * envRefl(r, rough) * (1.0 - rough) * ao * 0.7;
  }
  // the table melts into the backdrop at distance
  var t: Target;
  t.color = vec4f(col, 1.0);
  t.dist = vec4f(distance(frame.camPos.xyz, in.world), 0.0, 0.0, 0.0);
  return t;
}
`;

const BACKDROP = /* wgsl */ `
${COMMON}
${SHADOWING}
${FULLSCREEN_WGSL}
struct Target { @location(0) color: vec4f, @location(1) dist: vec4f }
@fragment fn fsBackdrop(in: FsOut) -> Target {
  let ndc = vec4f(in.uv.x * 2.0 - 1.0, 1.0 - in.uv.y * 2.0, 1.0, 1.0);
  let far = frame.invViewProj * ndc;
  let d = normalize(far.xyz / far.w - frame.camPos.xyz);
  var col = backdrop(d);
  // studio floor far below the table
  if (d.y < -0.02) {
    let t = (-0.75 - frame.camPos.y) / d.y;
    let p = frame.camPos.xyz + d * t;
    let shade = smoothstep(0.55, 1.5, length(p.xz / vec2f(1.0, 0.8)));
    let floorCol = vec3f(0.020, 0.021, 0.025) * (0.3 + 0.7 * shade) * (0.85 + 0.3 * fbm(p * 6.0));
    col = mix(floorCol, col, smoothstep(1.5, 4.5, t));
  }
  var o: Target;
  o.color = vec4f(col, 1.0);
  o.dist = vec4f(100.0, 0.0, 0.0, 0.0);
  return o;
}
`;

const SEEDS = /* wgsl */ `
${COMMON}
struct Seed { p: vec3f, radius: f32, color: vec4f }
@group(1) @binding(0) var<storage, read> seeds: array<Seed>;
struct SOut { @builtin(position) pos: vec4f, @location(0) world: vec3f, @location(1) n: vec3f, @location(2) @interpolate(flat) i: u32 }
struct Target { @location(0) color: vec4f, @location(1) dist: vec4f }
@vertex fn vs(@location(0) p: vec3f, @builtin(instance_index) i: u32) -> SOut {
  var o: SOut;
  let s = seeds[i];
  let w = s.p + p * s.radius;
  o.pos = frame.viewProj * vec4f(w, 1.0);
  o.world = w; o.n = p; o.i = i;
  return o;
}
@fragment fn fs(in: SOut) -> Target {
  let s = seeds[in.i];
  let n = normalize(in.n);
  let v = normalize(frame.camPos.xyz - in.world);
  let l = frame.lightDir.xyz;
  var col = s.color.rgb * (0.35 + 0.9 * max(dot(n, l), 0.0));
  if (s.color.a > 0.5) {
    // air bubble: bright rim and a sharp glint
    let rim = pow(1.0 - max(dot(n, v), 0.0), 2.0);
    col = s.color.rgb * (0.08 + 0.9 * rim) + vec3f(1.4) * pow(max(dot(reflect(-v, n), l), 0.0), 24.0);
  }
  var t: Target;
  t.color = vec4f(col, 1.0);
  t.dist = vec4f(distance(frame.camPos.xyz, in.world), 0.0, 0.0, 0.0);
  return t;
}
`;

const GEL = /* wgsl */ `
${COMMON}
struct Tri { p0: vec4f, g0: vec4f, s0: vec4f, p1: vec4f, g1: vec4f, s1: vec4f, p2: vec4f, g2: vec4f, s2: vec4f }
@group(1) @binding(0) var<storage, read> tris: array<Tri>;

struct GOut {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) @interpolate(flat) body: u32,
  @location(3) @interpolate(flat) crack: f32,
}

fn pnEdge(a: vec3f, na: vec3f, b: vec3f) -> vec3f {
  return (2.0 * a + b - dot(b - a, na) * na * 0.85) / 3.0;
}

// curved PN triangle so the coarse simulation surface renders smooth
fn gelVertex(t: Tri, b: vec3f) -> GOut {
  let p0 = t.p0.xyz; let p1 = t.p1.xyz; let p2 = t.p2.xyz;
  let n0 = t.g0.xyz; let n1 = t.g1.xyz; let n2 = t.g2.xyz;
  let b210 = pnEdge(p0, n0, p1); let b120 = pnEdge(p1, n1, p0);
  let b021 = pnEdge(p1, n1, p2); let b012 = pnEdge(p2, n2, p1);
  let b102 = pnEdge(p2, n2, p0); let b201 = pnEdge(p0, n0, p2);
  let e = (b210 + b120 + b021 + b012 + b102 + b201) / 6.0;
  let c = (p0 + p1 + p2) / 3.0;
  let b111 = e + (e - c) * 0.5;
  let u = b.x; let v = b.y; let w = b.z;
  let pos = p0 * u * u * u + p1 * v * v * v + p2 * w * w * w
    + 3.0 * (b210 * u * u * v + b120 * u * v * v + b201 * u * u * w + b021 * v * v * w + b102 * u * w * w + b012 * v * w * w)
    + 6.0 * b111 * u * v * w;
  var o: GOut;
  o.world = pos;
  o.normal = t.s0.xyz * u + t.s1.xyz * v + t.s2.xyz * w;
  o.body = u32(t.p0.w + 0.5);
  o.crack = t.g0.w;
  return o;
}

@vertex fn vsCam(@location(0) b: vec3f, @builtin(instance_index) i: u32) -> GOut {
  var o = gelVertex(tris[i], b);
  o.pos = frame.viewProj * vec4f(o.world, 1.0);
  return o;
}
@vertex fn vsLight(@location(0) b: vec3f, @builtin(instance_index) i: u32) -> GOut {
  var o = gelVertex(tris[i], b);
  o.pos = frame.lightViewProj * vec4f(o.world, 1.0);
  return o;
}
@vertex fn vsTop(@location(0) b: vec3f, @builtin(instance_index) i: u32) -> GOut {
  var o = gelVertex(tris[i], b);
  o.pos = vec4f(o.world.x / STAGE_HALF.x, -o.world.z / STAGE_HALF.y, 0.5, 1.0);
  return o;
}

struct LightOut { @location(0) od: vec4f, @location(1) near: vec4f }
@fragment fn fsLight(in: GOut, @builtin(front_facing) front: bool) -> LightOut {
  var o: LightOut;
  // light-space distance in metres (ortho depth range is 4 m)
  let d = (in.pos.z - 0.5) * 4.0;
  o.od = vec4f(bodies[in.body].sigma.rgb * d * select(1.0, -1.0, front), 0.0);
  o.near = vec4f(in.pos.z, 0.0, 0.0, 0.0);
  return o;
}

@fragment fn fsTop(in: GOut) -> @location(0) vec4f {
  return vec4f(in.world.y, 0.0, 0.0, 0.0);
}

@group(2) @binding(0) var opaqueDist: texture_2d<f32>;

// signed path length: entering faces subtract, leaving faces add
@fragment fn fsThickness(in: GOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let limit = textureLoad(opaqueDist, vec2i(in.pos.xy), 0).r;
  let ref0 = length(frame.camPos.xyz - vec3f(0.0, 0.1, 0.0));
  let d = min(distance(frame.camPos.xyz, in.world), limit) - ref0;
  let s = select(1.0, -1.0, front);
  // alpha keeps the plain geometric thickness
  return vec4f(bodies[in.body].sigma.rgb * d * s, d * s);
}

struct FrontOut { @location(0) normal: vec4f, @location(1) dist: vec4f }
@fragment fn fsFront(in: GOut) -> FrontOut {
  let limit = textureLoad(opaqueDist, vec2i(in.pos.xy), 0).r;
  let d = distance(frame.camPos.xyz, in.world);
  if (d > limit + 0.0005) { discard; }
  var o: FrontOut;
  o.normal = vec4f(normalize(in.normal), f32(in.body) + 4.0 * step(0.5, in.crack));
  o.dist = vec4f(d, 0.0, 0.0, 0.0);
  return o;
}
`;

const COMPOSITE = /* wgsl */ `
${COMMON}
${SHADOWING}
${FULLSCREEN_WGSL}
@group(2) @binding(0) var opaqueColor: texture_2d<f32>;
@group(2) @binding(1) var opaqueDist: texture_2d<f32>;
@group(2) @binding(2) var thickness: texture_2d<f32>;
@group(2) @binding(3) var gNormal: texture_2d<f32>;
@group(2) @binding(4) var gDist: texture_2d<f32>;

@fragment fn fs(in: FsOut) -> @location(0) vec4f {
  let px = vec2i(in.pos.xy);
  let back = textureLoad(opaqueColor, px, 0).rgb;
  let dist = textureLoad(gDist, px, 0).r;
  if (dist <= 0.0) { return vec4f(back, 1.0); }
  let g = textureLoad(gNormal, px, 0);
  let id = i32(g.w + 0.5);
  let body = bodies[id % 4];
  let crack = id >= 4;
  var n = normalize(g.xyz);
  let ndc = vec4f(in.uv.x * 2.0 - 1.0, 1.0 - in.uv.y * 2.0, 0.5, 1.0);
  let h = frame.invViewProj * ndc;
  let ray = normalize(h.xyz / h.w - frame.camPos.xyz);
  let world = frame.camPos.xyz + ray * dist;
  let v = -ray;
  if (crack) {
    let q = world * 70.0;
    n = normalize(n + 0.07 * (vec3f(vnoise(q), vnoise(q + 11.0), vnoise(q + 23.0)) - 0.5));
  }
  if (dot(n, v) < 0.04) { n = normalize(n + v * (0.08 - dot(n, v))); }

  let tk = textureLoad(thickness, px, 0);
  let od = max(tk.rgb, vec3f(0.0));
  let thick = max(tk.a, 0.0);

  // refraction: bend the view through the front surface and look up the scene
  let dims = vec2f(textureDimensions(opaqueColor));
  let bent = refract(ray, n, 1.0 / 1.34);
  let exit = world + bent * min(thick, 0.09);
  let clip = frame.viewProj * vec4f(exit, 1.0);
  var uv = vec2f(clip.x / clip.w * 0.5 + 0.5, 0.5 - clip.y / clip.w * 0.5);
  var suv = clamp(vec2i(uv * dims), vec2i(0), vec2i(dims) - 1);
  if (textureLoad(opaqueDist, suv, 0).r < dist - 0.01) { suv = px; }
  // frosted look through thick parts
  var seen = textureLoad(opaqueColor, suv, 0).rgb * 0.4;
  let blur = 1.0 + thick * 45.0;
  for (var k = 0; k < 6; k++) {
    let a = f32(k) * 1.0472 + 0.4;
    let o = vec2i(vec2f(cos(a), sin(a)) * blur * dims.y / 1080.0);
    seen += textureLoad(opaqueColor, clamp(suv + o, vec2i(0), vec2i(dims) - 1), 0).rgb * 0.1;
  }

  let T = exp(-od);
  let l = frame.lightDir.xyz;
  let shadow = hardShadow(world + n * 0.006, 0.004);
  let ndl = dot(n, l);
  let wrap = clamp((ndl + 0.55) / 1.55, 0.0, 1.0);
  let tint = body.tint.rgb;

  // light scattered inside the gel: depends on how much body the ray crosses
  let density = 1.0 - exp(-thick * 12.5);
  let amb = mix(vec3f(0.10, 0.09, 0.09), vec3f(0.34, 0.36, 0.40), n.y * 0.5 + 0.5);
  var inscatter = tint * (amb * 0.55 + KEY_COLOR * (0.13 * wrap * shadow + 0.035)) * density;
  // glow where the key light shines through towards the eye
  let through = pow(clamp(dot(v, -normalize(l + n * 0.6)), 0.0, 1.0), 3.0);
  inscatter += tint * KEY_COLOR * (through * 0.42 + 0.05 * (1.0 - wrap)) * exp(-thick * 9.0);

  var col = seen * T * 0.96 + inscatter;

  let rough = select(0.055, 0.2, crack);
  let f0 = vec3f(0.024);
  let fr = fresnel(max(dot(n, v), 0.0), f0);
  let r = reflect(-v, n);
  var env = envRefl(r, rough);
  env = mix(env, vec3f(0.02, 0.02, 0.022), smoothstep(0.0, -0.35, r.y));
  col = col * (vec3f(1.0) - fr) + env * fr;
  col += ggx(n, v, l, rough, f0) * KEY_COLOR * shadow;
  // a second, broader highlight from the fill side keeps the form readable
  col += ggx(n, v, normalize(vec3f(0.85, 0.35, 0.4)), 0.22, f0) * vec3f(0.5, 0.7, 1.0) * 0.6;
  return vec4f(col, 1.0);
}
`;

const HDR = 'rgba16float';

export class JellyView {
  constructor(device, world) {
    this.device = device;
    const d = device;
    this.frameData = new Float32Array(FRAME_SIZE / 4);
    this.frameBuf = d.createBuffer({ size: FRAME_SIZE, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.ballData = new Float32Array(MAX_BALLS * 12);
    this.ballBuf = d.createBuffer({ size: this.ballData.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.bodyData = new Float32Array(32);
    this.bodyBuf = d.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.triData = new Float32Array(MAX_TRIS * 36);
    this.triBuf = d.createBuffer({ size: this.triData.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.seedData = new Float32Array(MAX_SEEDS * 8);
    this.seedBuf = d.createBuffer({ size: this.seedData.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });

    const sphere = icosphere(4);
    this.sphereV = bufferFrom(d, sphere.positions, GPUBufferUsage.VERTEX);
    this.sphereI = bufferFrom(d, sphere.indices, GPUBufferUsage.INDEX);
    this.sphereCount = sphere.indices.length;
    const small = icosphere(1);
    this.smallV = bufferFrom(d, small.positions, GPUBufferUsage.VERTEX);
    this.smallI = bufferFrom(d, small.indices, GPUBufferUsage.INDEX);
    this.smallCount = small.indices.length;
    const patch = baryPatch(3);
    this.patchV = bufferFrom(d, patch, GPUBufferUsage.VERTEX);
    this.patchCount = patch.length / 3;
    const stage = stageMesh(STAGE.rim, STAGE.half);
    this.stageV = bufferFrom(d, stage, GPUBufferUsage.VERTEX);
    this.stageCount = stage.length / 7;

    this._initPipelines();
    this._initStatic();
    this.setWorld(world);
  }

  setWorld(world) {
    this.world = world;
    this._scatterSeeds();
    JELLIES.forEach((j, i) => {
      const c = j.color;
      for (let k = 0; k < 3; k++) {
        this.bodyData[i * 8 + k] = -Math.log(Math.max(0.012, Math.min(0.97, c[k] * 0.92))) * 4.6;
        this.bodyData[i * 8 + 4 + k] = c[k];
      }
    });
    this.device.queue.writeBuffer(this.bodyBuf, 0, this.bodyData);
    this.normalsOuter = new Float32Array(world.soft.vertexCapacity * 3);
    this.normalsCrack = new Float32Array(world.soft.vertexCapacity * 3);
    this.renderPos = new Float32Array(world.soft.vertexCapacity * 4);
    this.smoothPos = new Float32Array(world.soft.vertexCapacity * 4);
    this.surfaceVersion = -1;
  }

  // Cracks follow element faces, which would look like broken crystal. For
  // drawing, the fracture surfaces (and the rim where they meet the skin) are
  // relaxed; both sides of a crack relax identically.
  _buildCrackGraph() {
    const soft = this.world.soft;
    const { tri, triCrack, ntri } = soft;
    this.surfaceVersion = soft.surfaceVersion;
    const onOuter = new Uint8Array(soft.nv), onCrack = new Uint8Array(soft.nv);
    for (let t = 0; t < ntri; t++) {
      const mark = triCrack[t] ? onCrack : onOuter;
      for (let k = 0; k < 3; k++) mark[tri[t * 3 + k]] = 1;
    }
    const sets = new Map();
    for (let t = 0; t < ntri; t++) {
      if (!triCrack[t]) continue;
      for (let k = 0; k < 3; k++) {
        const a = tri[t * 3 + k], b = tri[t * 3 + ((k + 1) % 3)];
        if (!sets.has(a)) sets.set(a, new Set());
        if (!sets.has(b)) sets.set(b, new Set());
        sets.get(a).add(b);
        sets.get(b).add(a);
      }
    }
    const verts = [], start = [], nbr = [];
    for (const [v, set] of sets) {
      let list = [...set];
      // rim vertices slide only along the rim
      if (onOuter[v]) list = list.filter((u) => onOuter[u]);
      if (list.length < 2) continue;
      verts.push(v);
      start.push(nbr.length);
      for (const u of list) nbr.push(u);
    }
    start.push(nbr.length);
    this.crackGraph = { verts: Int32Array.from(verts), start: Int32Array.from(start), nbr: Int32Array.from(nbr) };
  }

  _renderPositions() {
    const soft = this.world.soft;
    if (soft.surfaceVersion !== this.surfaceVersion) this._buildCrackGraph();
    const { verts, start, nbr } = this.crackGraph;
    if (!verts.length) return soft.x;
    const out = this.renderPos, tmp = this.smoothPos;
    out.set(soft.x.subarray(0, soft.nv * 4));
    for (let it = 0; it < 4; it++) {
      for (let i = 0; i < verts.length; i++) {
        let px = 0, py = 0, pz = 0;
        for (let j = start[i]; j < start[i + 1]; j++) {
          const u = nbr[j] * 4;
          px += out[u]; py += out[u + 1]; pz += out[u + 2];
        }
        const n = start[i + 1] - start[i], v = verts[i] * 4;
        tmp[v] = out[v] + (px / n - out[v]) * 0.62;
        tmp[v + 1] = out[v + 1] + (py / n - out[v + 1]) * 0.62;
        tmp[v + 2] = out[v + 2] + (pz / n - out[v + 2]) * 0.62;
      }
      for (let i = 0; i < verts.length; i++) {
        const v = verts[i] * 4;
        out[v] = tmp[v]; out[v + 1] = tmp[v + 1]; out[v + 2] = tmp[v + 2];
      }
    }
    return out;
  }

  // bits of fruit and trapped bubbles, fixed in the material of each jelly
  _scatterSeeds() {
    const soft = this.world.soft;
    const rand = mulberry32(4242);
    this.seeds = [];
    const styles = [
      { count: 95, size: [0.0026, 0.0044], color: [0.20, 0.004, 0.02, 0] },
      { count: 70, size: [0.0032, 0.0062], color: [0.95, 0.36, 0.01, 0] },
      { count: 60, size: [0.0016, 0.0042], color: [0.75, 0.95, 0.6, 1] },
    ];
    soft.bodies.forEach((body, bi) => {
      const st = styles[bi];
      for (let n = 0; n < st.count; n++) {
        const t = body.tStart + Math.floor(rand() * body.tCount);
        let a = rand(), b = rand(), c = rand(), d = rand();
        const s = a + b + c + d;
        this.seeds.push({ t, b: [a / s, b / s, c / s, d / s], r: st.size[0] + rand() * (st.size[1] - st.size[0]), color: st.color });
      }
    });
  }

  _initPipelines() {
    const d = this.device;
    const modules = {
      solid: shader(d, SOLID, 'solid'), backdrop: shader(d, BACKDROP, 'backdrop'), seeds: shader(d, SEEDS, 'seeds'),
      gel: shader(d, GEL, 'gel'), composite: shader(d, COMPOSITE, 'composite'),
    };
    const F = GPUShaderStage.FRAGMENT, V = GPUShaderStage.VERTEX;
    const bgl = (entries) => d.createBindGroupLayout({ entries });
    this.layout0 = bgl([
      { binding: 0, visibility: V | F, buffer: { type: 'uniform' } },
      { binding: 1, visibility: V | F, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: V | F, buffer: { type: 'uniform' } },
    ]);
    this.layoutShadow = bgl([
      { binding: 0, visibility: F, texture: { sampleType: 'depth' } },
      { binding: 1, visibility: F, sampler: { type: 'comparison' } },
      { binding: 2, visibility: F, texture: {} },
      { binding: 3, visibility: F, texture: {} },
      { binding: 4, visibility: F, texture: {} },
      { binding: 5, visibility: F, sampler: {} },
    ]);
    this.layoutStorage = bgl([{ binding: 0, visibility: V | F, buffer: { type: 'read-only-storage' } }]);
    this.layoutDist = bgl([{ binding: 0, visibility: F, texture: { sampleType: 'unfilterable-float' } }]);
    this.layoutComposite = bgl([0, 1, 2, 3, 4].map((b) => ({ binding: b, visibility: F, texture: { sampleType: 'unfilterable-float' } })));
    this.layoutEmpty = bgl([]);

    const pl = (...l) => d.createPipelineLayout({ bindGroupLayouts: l });
    const stageBuffers = [{ arrayStride: 28, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32' }] }];
    const sphereBuffers = [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }];
    const depth = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' };
    const solidTargets = [{ format: HDR }, { format: 'r32float' }];
    const add = { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' } };
    const min = { color: { srcFactor: 'one', dstFactor: 'one', operation: 'min' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'min' } };

    const solidLayout = pl(this.layout0, this.layoutShadow);
    this.pStage = d.createRenderPipeline({ layout: solidLayout, vertex: { module: modules.solid, entryPoint: 'vsStage', buffers: stageBuffers }, fragment: { module: modules.solid, entryPoint: 'fsSolid', targets: solidTargets }, primitive: { cullMode: 'back' }, depthStencil: depth });
    this.pBall = d.createRenderPipeline({ layout: solidLayout, vertex: { module: modules.solid, entryPoint: 'vsBall', buffers: sphereBuffers }, fragment: { module: modules.solid, entryPoint: 'fsSolid', targets: solidTargets }, primitive: { cullMode: 'back' }, depthStencil: depth });
    const shadowLayout = pl(this.layout0);
    this.pShadowBall = d.createRenderPipeline({ layout: shadowLayout, vertex: { module: modules.solid, entryPoint: 'vsShadowBall', buffers: sphereBuffers }, depthStencil: depth });
    this.pShadowStage = d.createRenderPipeline({ layout: shadowLayout, vertex: { module: modules.solid, entryPoint: 'vsShadowStage', buffers: stageBuffers }, depthStencil: depth });
    this.pBackdrop = d.createRenderPipeline({ layout: solidLayout, vertex: { module: modules.backdrop, entryPoint: 'fsMain' }, fragment: { module: modules.backdrop, entryPoint: 'fsBackdrop', targets: solidTargets }, depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' } });
    this.pSeeds = d.createRenderPipeline({ layout: pl(this.layout0, this.layoutStorage), vertex: { module: modules.seeds, entryPoint: 'vs', buffers: sphereBuffers }, fragment: { module: modules.seeds, entryPoint: 'fs', targets: solidTargets }, primitive: { cullMode: 'back' }, depthStencil: depth });

    const patchBuffers = sphereBuffers;
    const gel = modules.gel;
    this.pGelLight = d.createRenderPipeline({ layout: pl(this.layout0, this.layoutStorage), vertex: { module: gel, entryPoint: 'vsLight', buffers: patchBuffers }, fragment: { module: gel, entryPoint: 'fsLight', targets: [{ format: HDR, blend: add }, { format: 'r16float', blend: min }] } });
    this.pGelTop = d.createRenderPipeline({ layout: pl(this.layout0, this.layoutStorage), vertex: { module: gel, entryPoint: 'vsTop', buffers: patchBuffers }, fragment: { module: gel, entryPoint: 'fsTop', targets: [{ format: 'r16float', blend: min }] } });
    this.pGelThick = d.createRenderPipeline({ layout: pl(this.layout0, this.layoutStorage, this.layoutDist), vertex: { module: gel, entryPoint: 'vsCam', buffers: patchBuffers }, fragment: { module: gel, entryPoint: 'fsThickness', targets: [{ format: HDR, blend: add }] } });
    this.pGelFront = d.createRenderPipeline({ layout: pl(this.layout0, this.layoutStorage, this.layoutDist), vertex: { module: gel, entryPoint: 'vsCam', buffers: patchBuffers }, fragment: { module: gel, entryPoint: 'fsFront', targets: [{ format: HDR }, { format: 'r32float' }] }, primitive: { cullMode: 'back' }, depthStencil: depth });
    this.pComposite = d.createRenderPipeline({ layout: pl(this.layout0, this.layoutShadow, this.layoutComposite), vertex: { module: modules.composite, entryPoint: 'fsMain' }, fragment: { module: modules.composite, entryPoint: 'fs', targets: [{ format: HDR }] } });
  }

  _tex(w, h, format, extra = 0) {
    return this.device.createTexture({ size: [w, h], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | extra });
  }

  _initStatic() {
    const d = this.device;
    this.shadowDepth = this._tex(2048, 2048, 'depth32float');
    this.gelShadow = this._tex(1024, 1024, HDR);
    this.gelNear = this._tex(1024, 1024, 'r16float');
    this.topMap = this._tex(640, 448, 'r16float');
    this.cmpSampler = d.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
    this.linSampler = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.bind0 = d.createBindGroup({ layout: this.layout0, entries: [this.frameBuf, this.ballBuf, this.bodyBuf].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    this.bindShadow = d.createBindGroup({ layout: this.layoutShadow, entries: [this.shadowDepth.createView(), this.cmpSampler, this.gelShadow.createView(), this.gelNear.createView(), this.topMap.createView(), this.linSampler].map((resource, binding) => ({ binding, resource })) });
    this.bindTris = d.createBindGroup({ layout: this.layoutStorage, entries: [{ binding: 0, resource: { buffer: this.triBuf } }] });
    this.bindSeeds = d.createBindGroup({ layout: this.layoutStorage, entries: [{ binding: 0, resource: { buffer: this.seedBuf } }] });
  }

  resize(w, h) {
    if (this.w === w && this.h === h) return;
    this.w = w;
    this.h = h;
    for (const t of [this.color, this.dist, this.depth, this.thick, this.gNormal, this.gDist, this.frontDepth, this.out]) t?.destroy();
    this.color = this._tex(w, h, HDR);
    this.dist = this._tex(w, h, 'r32float');
    this.depth = this._tex(w, h, 'depth32float');
    this.thick = this._tex(w, h, HDR);
    this.gNormal = this._tex(w, h, HDR);
    this.gDist = this._tex(w, h, 'r32float');
    this.frontDepth = this._tex(w, h, 'depth32float');
    this.out = this._tex(w, h, HDR);
    const d = this.device;
    this.bindDist = d.createBindGroup({ layout: this.layoutDist, entries: [{ binding: 0, resource: this.dist.createView() }] });
    this.bindComposite = d.createBindGroup({ layout: this.layoutComposite, entries: [this.color, this.dist, this.thick, this.gNormal, this.gDist].map((t, binding) => ({ binding, resource: t.createView() })) });
  }

  get output() {
    return this.out;
  }

  _updateFrame(camera, time) {
    const f = this.frameData;
    f.set(camera.viewProj, 0);
    f.set(camera.invViewProj, 16);
    const light = [-0.42, 0.84, 0.34];
    const len = Math.hypot(...light);
    const L = light.map((c) => c / len);
    const view = new Float32Array(16), proj = new Float32Array(16), vp = new Float32Array(16);
    lookAt(view, [L[0] * 2, L[1] * 2, L[2] * 2], [0, 0, 0], [0, 1, 0]);
    ortho(proj, -1.0, 1.0, -0.85, 0.85, 0.0, 4.0);
    multiply(vp, proj, view);
    f.set(vp, 32);
    f.set([camera.eye[0], camera.eye[1], camera.eye[2], time], 48);
    f.set([L[0], L[1], L[2], 1], 52);
    f.set([this.w, this.h, 1 / this.w, 1 / this.h], 56);
    this.device.queue.writeBuffer(this.frameBuf, 0, f);
  }

  _updateGeometry() {
    const world = this.world;
    const soft = world.soft;
    const { tri, triCrack, triBody, ntri } = soft;
    const x = this._renderPositions();
    const no = this.normalsOuter, nc = this.normalsCrack;
    no.fill(0, 0, soft.nv * 3);
    nc.fill(0, 0, soft.nv * 3);
    const n = Math.min(ntri, MAX_TRIS);
    const faceN = this.faceN && this.faceN.length >= n * 3 ? this.faceN : (this.faceN = new Float32Array((n + 4000) * 3));
    for (let t = 0; t < n; t++) {
      const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2];
      const a4 = a * 4, b4 = b * 4, c4 = c * 4;
      const ux = x[b4] - x[a4], uy = x[b4 + 1] - x[a4 + 1], uz = x[b4 + 2] - x[a4 + 2];
      const vx = x[c4] - x[a4], vy = x[c4 + 1] - x[a4 + 1], vz = x[c4 + 2] - x[a4 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      faceN[t * 3] = nx; faceN[t * 3 + 1] = ny; faceN[t * 3 + 2] = nz;
      const target = triCrack[t] ? nc : no;
      for (const v of [a, b, c]) { target[v * 3] += nx; target[v * 3 + 1] += ny; target[v * 3 + 2] += nz; }
    }
    const out = this.triData;
    for (let t = 0; t < n; t++) {
      const crack = triCrack[t];
      let fx = faceN[t * 3], fy = faceN[t * 3 + 1], fz = faceN[t * 3 + 2];
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;
      for (let k = 0; k < 3; k++) {
        const v = tri[t * 3 + k];
        const o = t * 36 + k * 12;
        out[o] = x[v * 4]; out[o + 1] = x[v * 4 + 1]; out[o + 2] = x[v * 4 + 2]; out[o + 3] = triBody[t];
        // geometric normal: the outer skin wins so shared edges stay watertight
        let gx = no[v * 3], gy = no[v * 3 + 1], gz = no[v * 3 + 2];
        if (gx === 0 && gy === 0 && gz === 0) { gx = nc[v * 3]; gy = nc[v * 3 + 1]; gz = nc[v * 3 + 2]; }
        const gl = Math.hypot(gx, gy, gz) || 1;
        out[o + 4] = gx / gl; out[o + 5] = gy / gl; out[o + 6] = gz / gl; out[o + 7] = crack;
        if (crack) {
          const cx = nc[v * 3], cy = nc[v * 3 + 1], cz = nc[v * 3 + 2];
          const cl = Math.hypot(cx, cy, cz) || 1;
          out[o + 8] = fx * 0.18 + (cx / cl) * 0.82; out[o + 9] = fy * 0.18 + (cy / cl) * 0.82; out[o + 10] = fz * 0.18 + (cz / cl) * 0.82;
        } else {
          out[o + 8] = gx / gl; out[o + 9] = gy / gl; out[o + 10] = gz / gl;
        }
        out[o + 11] = 0;
      }
    }
    this.triCount = n;
    this.device.queue.writeBuffer(this.triBuf, 0, out, 0, n * 36);

    const tets = soft.tets;
    const sx = soft.x;
    const sd = this.seedData;
    let ns = 0;
    for (const s of this.seeds) {
      if (ns >= MAX_SEEDS) break;
      let px = 0, py = 0, pz = 0;
      for (let k = 0; k < 4; k++) {
        const v = tets[s.t * 4 + k] * 4;
        px += sx[v] * s.b[k]; py += sx[v + 1] * s.b[k]; pz += sx[v + 2] * s.b[k];
      }
      sd.set([px, py, pz, s.r, s.color[0], s.color[1], s.color[2], s.color[3]], ns * 8);
      ns++;
    }
    this.seedCount = ns;
    this.device.queue.writeBuffer(this.seedBuf, 0, sd, 0, ns * 8);

    const bd = this.ballData;
    bd.fill(0);
    const balls = world.balls;
    for (let i = 0; i < Math.min(balls.length, MAX_BALLS); i++) {
      const b = balls[i];
      bd.set([b.x, b.y, b.z, b.radius, b.q[0], b.q[1], b.q[2], b.q[3], b.material, 0, 0, 0], i * 12);
    }
    this.ballCount = Math.min(balls.length, MAX_BALLS);
    this.device.queue.writeBuffer(this.ballBuf, 0, bd);
  }

  render(encoder, camera, time) {
    this._updateFrame(camera, time);
    this._updateGeometry();
    const clear = (view, v = [0, 0, 0, 0]) => ({ view, clearValue: v, loadOp: 'clear', storeOp: 'store' });
    const depthAtt = (tex) => ({ view: tex.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' });
    const sphere = (p, count, small) => {
      p.setVertexBuffer(0, small ? this.smallV : this.sphereV);
      p.setIndexBuffer(small ? this.smallI : this.sphereI, 'uint32');
      p.drawIndexed(small ? this.smallCount : this.sphereCount, count);
    };
    const gel = (p, pipe, dist) => {
      p.setPipeline(pipe);
      p.setBindGroup(0, this.bind0);
      p.setBindGroup(1, this.bindTris);
      if (dist) p.setBindGroup(2, this.bindDist);
      p.setVertexBuffer(0, this.patchV);
      p.draw(this.patchCount, this.triCount);
    };

    let p = encoder.beginRenderPass({ colorAttachments: [], depthStencilAttachment: depthAtt(this.shadowDepth) });
    p.setBindGroup(0, this.bind0);
    p.setPipeline(this.pShadowStage);
    p.setVertexBuffer(0, this.stageV);
    p.draw(this.stageCount);
    if (this.ballCount) { p.setPipeline(this.pShadowBall); sphere(p, this.ballCount); }
    p.end();

    p = encoder.beginRenderPass({ colorAttachments: [clear(this.gelShadow.createView()), clear(this.gelNear.createView(), [1, 0, 0, 0])] });
    gel(p, this.pGelLight);
    p.end();

    p = encoder.beginRenderPass({ colorAttachments: [clear(this.topMap.createView(), [1, 0, 0, 0])] });
    gel(p, this.pGelTop);
    p.end();

    p = encoder.beginRenderPass({ colorAttachments: [clear(this.color.createView()), clear(this.dist.createView())], depthStencilAttachment: depthAtt(this.depth) });
    p.setPipeline(this.pBackdrop);
    p.setBindGroup(0, this.bind0);
    p.setBindGroup(1, this.bindShadow);
    p.draw(3);
    p.setPipeline(this.pStage);
    p.setVertexBuffer(0, this.stageV);
    p.draw(this.stageCount);
    if (this.ballCount) { p.setPipeline(this.pBall); sphere(p, this.ballCount); }
    if (this.seedCount) {
      p.setPipeline(this.pSeeds);
      p.setBindGroup(0, this.bind0);
      p.setBindGroup(1, this.bindSeeds);
      sphere(p, this.seedCount, true);
    }
    p.end();

    p = encoder.beginRenderPass({ colorAttachments: [clear(this.thick.createView())] });
    gel(p, this.pGelThick, true);
    p.end();

    p = encoder.beginRenderPass({ colorAttachments: [clear(this.gNormal.createView()), clear(this.gDist.createView())], depthStencilAttachment: depthAtt(this.frontDepth) });
    gel(p, this.pGelFront, true);
    p.end();

    p = encoder.beginRenderPass({ colorAttachments: [clear(this.out.createView())] });
    p.setPipeline(this.pComposite);
    p.setBindGroup(0, this.bind0);
    p.setBindGroup(1, this.bindShadow);
    p.setBindGroup(2, this.bindComposite);
    p.draw(3);
    p.end();
  }
}
