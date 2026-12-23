// WGSL shared by both scenes so that backdrop, lights, stage and grading match.

export const FRAME_WGSL = /* wgsl */ `
struct Frame {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  lightViewProj: mat4x4f,
  camPos: vec4f,    // xyz, time
  lightDir: vec4f,  // towards the key light, w = exposure
  viewport: vec4f,  // width, height, 1/width, 1/height
  camRight: vec4f,
  camUp: vec4f,
}
`;

export const FRAME_SIZE = 272;

export const ENV_WGSL = /* wgsl */ `
const PI = 3.14159265;
const KEY_COLOR = vec3f(3.1, 2.9, 2.62);
const STAGE_HALF = vec2f(0.79, 0.55);

fn hash13(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}

fn vnoise(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(hash13(i), hash13(i + vec3f(1.0, 0.0, 0.0)), u.x);
  let b = mix(hash13(i + vec3f(0.0, 1.0, 0.0)), hash13(i + vec3f(1.0, 1.0, 0.0)), u.x);
  let c = mix(hash13(i + vec3f(0.0, 0.0, 1.0)), hash13(i + vec3f(1.0, 0.0, 1.0)), u.x);
  let d = mix(hash13(i + vec3f(0.0, 1.0, 1.0)), hash13(i + vec3f(1.0, 1.0, 1.0)), u.x);
  return mix(mix(a, b, u.y), mix(c, d, u.y), u.z);
}

fn fbm(p: vec3f) -> f32 {
  return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.13) + 0.15 * vnoise(p * 4.57);
}

// seamless studio backdrop seen by primary rays
fn backdrop(d: vec3f) -> vec3f {
  let up = clamp(d.y, -1.0, 1.0);
  var c = mix(vec3f(0.030, 0.034, 0.043), vec3f(0.010, 0.012, 0.018), smoothstep(0.0, 0.55, up));
  c = mix(c, vec3f(0.012, 0.012, 0.014), smoothstep(0.0, -0.5, up));
  // pool of light on the sweep behind the stage
  let g = dot(d, normalize(vec3f(-0.12, -0.08, -1.0)));
  c += vec3f(0.050, 0.047, 0.052) * pow(max(g, 0.0), 5.0);
  return c;
}

fn softbox(d: vec3f, centre: vec3f, ax: vec3f, ay: vec3f, half: vec2f, soft: f32) -> f32 {
  let n = normalize(centre);
  let z = dot(d, n);
  if (z <= 0.05) { return 0.0; }
  let p = vec2f(dot(d, ax), dot(d, ay)) / z;
  let q = abs(p) - half;
  let dist = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0);
  return 1.0 - smoothstep(-soft, soft, dist);
}

// environment seen by reflections: backdrop plus the studio lamps
fn envRefl(d: vec3f, rough: f32) -> vec3f {
  let soft = 0.04 + rough * 0.7;
  var c = backdrop(d) * 1.6 + vec3f(0.02, 0.021, 0.024);
  let a = softbox(d, vec3f(-0.25, 1.0, 0.2), vec3f(1.0, 0.25, 0.0), vec3f(0.0, -0.2, 1.0), vec2f(0.55, 0.36), soft);
  c += vec3f(2.3, 2.25, 2.15) * a;
  let b = softbox(d, vec3f(-1.0, 0.42, 0.45), vec3f(0.41, 0.0, 0.91), vec3f(0.0, 1.0, -0.3), vec2f(0.12, 0.52), soft);
  c += vec3f(2.0, 1.72, 1.4) * b;
  let r = softbox(d, vec3f(0.95, 0.35, -0.55), vec3f(0.5, 0.0, 0.86), vec3f(-0.2, 1.0, 0.1), vec2f(0.07, 0.6), soft);
  c += vec3f(0.75, 1.05, 1.7) * r;
  let back = softbox(d, vec3f(0.1, 0.45, -1.0), vec3f(1.0, 0.0, 0.1), vec3f(0.0, 1.0, -0.45), vec2f(0.7, 0.07), soft);
  c += vec3f(0.9, 0.95, 1.1) * back;
  return c;
}

fn fresnel(cosv: f32, f0: vec3f) -> vec3f {
  return f0 + (vec3f(1.0) - f0) * pow(clamp(1.0 - cosv, 0.0, 1.0), 5.0);
}

fn ggx(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l);
  let nl = max(dot(n, l), 0.0);
  let nv = max(dot(n, v), 1e-3);
  let nh = max(dot(n, h), 0.0);
  let a = max(rough * rough, 0.002);
  let a2 = a * a;
  let dd = nh * nh * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * dd * dd);
  let k = a * 0.5;
  let G = nl / (nl * (1.0 - k) + k) * nv / (nv * (1.0 - k) + k);
  return D * G * fresnel(max(dot(h, v), 0.0), f0) / (4.0 * nv + 1e-4);
}

// dark honed stone of the work table, returns albedo
fn stoneAlbedo(p: vec3f) -> vec3f {
  let base = vec3f(0.050, 0.052, 0.058);
  let cloud = fbm(p * 9.0);
  let vein = smoothstep(0.035, 0.0, abs(fbm(p * 3.1 + vec3f(7.0, 1.0, 3.0)) - 0.5)) ;
  let fleck = step(0.84, vnoise(p * 420.0)) * 0.6 + step(0.9, vnoise(p * 233.0 + 5.0)) * 0.5;
  return base * (0.7 + 0.75 * cloud) + vec3f(0.009, 0.010, 0.012) * vein * vnoise(p * 14.0) + vec3f(0.05) * fleck * vnoise(p * 57.0);
}

fn aces(x: vec3f) -> vec3f {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}

fn linearToSrgb(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}
`;

export const FULLSCREEN_WGSL = /* wgsl */ `
struct FsOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn fsMain(@builtin(vertex_index) i: u32) -> FsOut {
  var o: FsOut;
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(p.x, 1.0 - p.y);
  return o;
}
`;
