// 两个场景共用的影棚：相机、灯箱环境、背景纸、石台、噪声与球体材质
export const studioWGSL = /* wgsl */`
struct Cam { eye: vec4f, right: vec4f, up: vec4f, fwd: vec4f, res: vec4f, vp: mat4x4f, ex: vec4f };
const PI: f32 = 3.14159265;
const KEY: vec3f = vec3f(-0.4368, 0.8037, -0.4019);       // 主灯方向（左后上方的大灯箱）
const KEYC: vec3f = vec3f(2.02, 1.88, 1.68);

fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn hash33(p: vec3f) -> vec3f { var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
fn hash13(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn vnoise(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3f(1,0,0)), u.x), mix(hash13(i + vec3f(0,1,0)), hash13(i + vec3f(1,1,0)), u.x), u.y),
             mix(mix(hash13(i + vec3f(0,0,1)), hash13(i + vec3f(1,0,1)), u.x), mix(hash13(i + vec3f(0,1,1)), hash13(i + vec3f(1,1,1)), u.x), u.y), u.z);
}
fn fbm(p: vec3f) -> f32 { return vnoise(p) * 0.55 + vnoise(p * 2.03 + 7.1) * 0.28 + vnoise(p * 4.1 + 3.7) * 0.17; }
fn fresnel(c: f32, f0: f32) -> f32 { return f0 + (1.0 - f0) * pow(1.0 - sat(c), 5.0); }
// 介质界面的精确菲涅尔（ci 为入射余弦，eta = n1/n2）
fn fresnelD(ci: f32, eta: f32) -> f32 {
  let s2 = eta * eta * (1.0 - ci * ci); if (s2 >= 1.0) { return 1.0; }
  let ct = sqrt(1.0 - s2); let rs = (eta * ci - ct) / (eta * ci + ct); let rp = (ci - eta * ct) / (ci + eta * ct); return 0.5 * (rs * rs + rp * rp);
}
fn camRay(c: Cam, px: vec2f) -> vec3f {
  let uv = (px + c.res.zw) / c.res.xy * 2.0 - 1.0;
  return normalize(c.fwd.xyz + c.right.xyz * uv.x * c.right.w * c.eye.w - c.up.xyz * uv.y * c.eye.w);
}
fn project(c: Cam, p: vec3f) -> vec3f { let q = c.vp * vec4f(p, 1.0); return vec3f(q.xy / q.w * vec2f(0.5, -0.5) + 0.5, q.w); }

fn backdrop(d: vec3f) -> vec3f {
  let y = d.y;
  var c = mix(vec3f(0.098, 0.128, 0.150), vec3f(0.018, 0.026, 0.035), smoothstep(-0.05, 0.62, y));
  let h = dot(normalize(vec3f(d.x, d.y * 1.5, d.z)), normalize(vec3f(0.16, 0.10, -1.0)));
  c += vec3f(0.155, 0.185, 0.195) * pow(max(h, 0.0), 7.0) * smoothstep(-0.3, 0.12, y);
  return c;
}
fn boxLight(d: vec3f, c: vec3f, u: vec3f, v: vec3f, hs: vec2f, soft: f32) -> f32 {
  let t = dot(d, c); if (t <= 0.02) { return 0.0; }
  let q = vec2f(dot(d, u), dot(d, v)) / t; let e = abs(q) - hs;
  return smoothstep(soft, -soft, e.x) * smoothstep(soft, -soft, e.y);
}
// 反射用环境：背景 + 灯箱；rough 控制灯箱边缘的柔化
fn env(d: vec3f, rough: f32) -> vec3f {
  var c = backdrop(d);
  let s = 0.02 + rough * 0.9; let dim = 1.0 / (1.0 + rough * rough * 14.0);
  let ku = normalize(cross(vec3f(0, 1, 0), KEY)); let kv = cross(KEY, ku);
  c += vec3f(1.0, 0.955, 0.88) * 11.0 * dim * boxLight(d, KEY, ku, kv, vec2f(0.52, 0.34), s);
  let r = normalize(vec3f(0.93, 0.40, 0.05)); let ru = normalize(cross(vec3f(0, 1, 0), r)); let rv = cross(r, ru);
  c += vec3f(0.80, 0.90, 1.0) * 4.6 * dim * boxLight(d, r, ru, rv, vec2f(0.11, 0.62), s);
  let f = normalize(vec3f(-0.55, 0.62, 0.78)); let fu = normalize(cross(vec3f(0, 1, 0), f)); let fv = cross(f, fu);
  c += vec3f(0.92, 0.96, 1.0) * 1.35 * dim * boxLight(d, f, fu, fv, vec2f(0.55, 0.30), s + 0.04);
  if (d.y < 0.0) { c = mix(c, vec3f(0.215, 0.212, 0.205), smoothstep(0.0, -0.10 - rough * 0.3, d.y)); }
  return c;
}
fn ambient(n: vec3f) -> vec3f {
  let up = n.y * 0.5 + 0.5;
  return mix(vec3f(0.085, 0.082, 0.078), vec3f(0.235, 0.262, 0.295), up) + vec3f(0.105, 0.110, 0.115) * pow(sat(n.z * 0.7 + 0.3), 2.0) + vec3f(0.115, 0.135, 0.150) * pow(sat(n.x), 2.0);
}
// 浅灰水磨石台面
fn tableAlbedo(p: vec2f, s: f32) -> vec3f {
  let q = vec3f(p.x, 0.0, p.y) / s; let cl = fbm(q * 5.0 + 2.0);
  var a = mix(vec3f(0.176, 0.182, 0.188), vec3f(0.238, 0.240, 0.238), cl);
  let c = q * 120.0 + (vec3f(vnoise(q * 90.0), 0.0, vnoise(q * 90.0 + 9.0)) - 0.5) * 0.9; let i = floor(c); var best = 9.0; var id = 0.0;
  for (var k = -1; k <= 1; k++) { for (var m = -1; m <= 1; m++) { let g = i + vec3f(f32(k), 0.0, f32(m)); let h = hash33(g + 3.0); let o = g + vec3f(h.x, 0.0, h.z); let r = c - o; let an = h.y * 6.28; let e = vec2f(r.x * cos(an) + r.z * sin(an), (r.z * cos(an) - r.x * sin(an)) * 1.5); let d = length(e) / (0.18 + 0.62 * h.y * h.y); if (d < best) { best = d; id = hash13(g + 17.0); } } }
  let chip = smoothstep(0.85, 0.60, best) * step(0.42, id);
  let col = select(select(vec3f(0.095, 0.102, 0.112), vec3f(0.370, 0.365, 0.350), id > 0.66), vec3f(0.235, 0.165, 0.125), id > 0.94);
  return mix(a, col, chip * 0.42);
}
fn fogTable(col: vec3f, p: vec3f, eye: vec3f, d: vec3f, s: f32) -> vec3f {
  let r = length(p.xz) / s; let f = smoothstep(1.5, 4.6, r);
  return mix(col, backdrop(vec3f(d.x, max(d.y, 0.0) + 0.002, d.z)), f);
}
fn qrot(q: vec4f, v: vec3f) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
fn qinv(q: vec4f) -> vec4f { return vec4f(-q.xyz, q.w); }
fn isect(ro: vec3f, rd: vec3f, c: vec3f, r: f32) -> f32 { let o = ro - c; let b = dot(o, rd); let h = b * b - dot(o, o) + r * r; if (h < 0.0) { return -1.0; } let s = sqrt(h); if (-b - s > 1e-4) { return -b - s; } return -1.0; }
// 球对方向光（有面积）的柔和遮挡
fn sphShadow(p: vec3f, l: vec3f, c: vec3f, r: f32, w: f32) -> f32 {
  let o = c - p; let t = dot(o, l); if (t <= 0.0) { return 1.0; }
  let d = length(o - l * t); let pen = w * t + 0.0012; return smoothstep(-pen, pen, d - r);
}
fn sphAO(p: vec3f, n: vec3f, c: vec3f, r: f32) -> f32 { let d = c - p; let l = length(d); return 1.0 - sat(dot(n, d / l) * 0.5 + 0.5) * sat(r * r / (l * l)) * 0.92; }
`;

const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm: (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); },
};
export { V };

// 写入 Cam 结构：cam = { eye, at, fov(度, 竖直), roll }
export function writeCam(block, cam, w, h, jx = 0, jy = 0, ex = [0, 0, 0, 0]) {
  const f = V.norm(V.sub(cam.at, cam.eye)); let r = V.norm(V.cross(f, [0, 1, 0])); let u = V.cross(r, f);
  if (cam.roll) { const c = Math.cos(cam.roll), s = Math.sin(cam.roll); const r2 = r.map((x, i) => x * c + u[i] * s); u = u.map((x, i) => x * c - r[i] * s); r = r2; }
  const asp = w / h; let tan = Math.tan(cam.fov * Math.PI / 360);
  if (asp < 1.6) tan *= 1.6 / asp;                 // 窄画面时保持水平取景
  const b = block.f;
  b.set([...cam.eye, tan, ...r, asp, ...u, 0, ...f, 0, w, h, jx, jy], 0);
  const n = 0.02, fa = 60, e = cam.eye;
  const sx = 1 / (tan * asp), sy = 1 / tan, ox = -2 * jx / w, oy = 2 * jy / h;   // 与 camRay 的抖动一致
  const A = fa / (n - fa), B = n * fa / (n - fa);
  const d = [-V.dot(r, e), -V.dot(u, e), -V.dot(f, e)];   // 视空间：x=r, y=u, 深度=+f
  // clip.x = sx*x + ox*z', w = z'（z' 为沿 f 的深度）
  const M = new Float32Array(16);
  for (let c = 0; c < 3; c++) { M[c * 4] = sx * r[c] + ox * f[c]; M[c * 4 + 1] = sy * u[c] + oy * f[c]; M[c * 4 + 2] = -A * f[c]; M[c * 4 + 3] = f[c]; }
  M[12] = sx * d[0] + ox * d[2]; M[13] = sy * d[1] + oy * d[2]; M[14] = -A * d[2] + B; M[15] = d[2];
  b.set(M, 20); b.set(ex, 36);
  block.flush();
}
export const CAM_FLOATS = 40;
// Halton 抖动
export const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
