/* 通用 WGSL 着色器片段：帧参数、环境光、阴影、PBR 不透明物体、果冻、后期 */
(function (root) {
  'use strict';
  const S = {};

  S.frame = /* wgsl */`
struct Frame {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  view: mat4x4f,
  proj: mat4x4f,
  lightViewProj: mat4x4f,
  camPos: vec4f,      // xyz 相机位置, w 时间
  lightDir: vec4f,    // xyz 指向光源, w 阴影强度
  lightColor: vec4f,  // rgb 主光, w 环境光强度
  res: vec4f,         // 宽, 高, 1/宽, 1/高
  scene: vec4f,       // x 水位(无水时为 -100), y 焦散强度, z near, w far
  misc: vec4f,        // 水槽 x0, x1, z0, z1
  misc2: vec4f,       // x 插值系数, y 帧号, z 曝光, w 备用
};
@group(0) @binding(0) var<uniform> F: Frame;
`;

  S.mainBind = /* wgsl */`
@group(0) @binding(1) var shadowTex: texture_depth_2d;
@group(0) @binding(2) var shadowSmp: sampler_comparison;
@group(0) @binding(3) var shadowTint: texture_2d<f32>;
@group(0) @binding(4) var linSmp: sampler;
@group(0) @binding(5) var sceneTex: texture_2d<f32>;
@group(0) @binding(6) var auxDepth: texture_depth_2d;
@group(0) @binding(7) var auxTex: texture_2d<f32>;
@group(0) @binding(8) var aux2Tex: texture_2d<f32>;
@group(0) @binding(9) var aux3Tex: texture_2d<f32>;
`;

  S.common = /* wgsl */`
const PI: f32 = 3.14159265;

fn hash31(p: vec3f) -> f32 {
  var p3 = fract(p * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
fn vnoise(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash31(i); let b = hash31(i + vec3f(1.0, 0.0, 0.0));
  let c = hash31(i + vec3f(0.0, 1.0, 0.0)); let d = hash31(i + vec3f(1.0, 1.0, 0.0));
  let e = hash31(i + vec3f(0.0, 0.0, 1.0)); let g = hash31(i + vec3f(1.0, 0.0, 1.0));
  let h = hash31(i + vec3f(0.0, 1.0, 1.0)); let k = hash31(i + vec3f(1.0, 1.0, 1.0));
  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z);
}

// 影棚环境：深色渐变 + 主柔光箱 + 侧逆光带
fn envColor(d: vec3f, rough: f32) -> vec3f {
  let up = d.y;
  var c = mix(vec3f(0.035, 0.042, 0.062), vec3f(0.11, 0.135, 0.19), smoothstep(-0.25, 0.75, up));
  // 下方是浅色台面的反光（misc2.w 为地面亮度）
  c = mix(c, vec3f(0.30, 0.29, 0.28) * F.misc2.w, smoothstep(0.02, -0.45, up));
  let l = normalize(F.lightDir.xyz);
  let s = dot(d, l);
  let w = 0.06 + rough * 0.35;
  c += F.lightColor.rgb * smoothstep(0.86 - w, 0.93, s) * (3.2 - 2.2 * rough);
  let l2 = normalize(vec3f(-l.x, 0.45, -l.z));
  c += vec3f(0.42, 0.55, 0.85) * smoothstep(0.90 - w, 0.96, dot(d, l2)) * (1.3 - 0.8 * rough);
  let l3 = normalize(vec3f(l.z, 0.25, -l.x));
  c += vec3f(0.9, 0.62, 0.4) * smoothstep(0.93 - w, 0.97, dot(d, l3)) * (0.8 - 0.5 * rough);
  return c;
}

fn linearDepth(d: f32) -> f32 {
  let n = F.scene.z; let f = F.scene.w;
  return n * f / (f - d * (f - n));
}

fn viewPosFromDepth(uv: vec2f, lin: f32) -> vec3f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  // proj[0][0] = f/aspect, proj[1][1] = f
  let vx = ndc.x * lin / F.proj[0][0];
  let vy = ndc.y * lin / F.proj[1][1];
  return vec3f(vx, vy, -lin);
}

// 阴影：返回 (阴影颜色, 遮挡度)
fn sampleShadow(wpos: vec3f, nrm: vec3f) -> vec4f {
  let lp = F.lightViewProj * vec4f(wpos + nrm * 0.004, 1.0);
  let ndc = lp.xyz / lp.w;
  let uv = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || ndc.z > 1.0) { return vec4f(1.0, 1.0, 1.0, 0.0); }
  let zref = ndc.z - 0.0016;
  let px = 1.0 / 2048.0;
  var occ = 0.0;
  occ += textureSampleCompareLevel(shadowTex, shadowSmp, uv + vec2f(-px, -px), zref);
  occ += textureSampleCompareLevel(shadowTex, shadowSmp, uv + vec2f(px, -px), zref);
  occ += textureSampleCompareLevel(shadowTex, shadowSmp, uv + vec2f(-px, px), zref);
  occ += textureSampleCompareLevel(shadowTex, shadowSmp, uv + vec2f(px, px), zref);
  occ += textureSampleCompareLevel(shadowTex, shadowSmp, uv + vec2f(0.0, 0.0), zref) * 2.0;
  occ = 1.0 - occ / 6.0;
  let tint = textureSampleLevel(shadowTint, linSmp, uv, 0.0);
  return vec4f(tint.rgb, occ * tint.a);
}

fn ggx(N: vec3f, H: vec3f, rough: f32) -> f32 {
  let a = rough * rough;
  let a2 = a * a;
  let nh = max(dot(N, H), 0.0);
  let d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d + 1e-6);
}
fn fresnel(cosT: f32, f0: vec3f) -> vec3f {
  return f0 + (vec3f(1.0) - f0) * pow(clamp(1.0 - cosT, 0.0, 1.0), 5.0);
}
`;

  // ---------- 顶点输入（不透明物体 / 果冻 / 玻璃 通用） ----------
  S.vin = /* wgsl */`
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) uv: vec2f,
  @location(3) m0: vec4f,
  @location(4) m1: vec4f,
  @location(5) m2: vec4f,
  @location(6) m3: vec4f,
  @location(7) color: vec4f,
  @location(8) mat: vec4f,
};
`;

  S.shadow = S.frame + S.vin + /* wgsl */`
struct SOut { @builtin(position) clip: vec4f, @location(0) color: vec4f, @location(1) mat: vec4f };
@vertex fn vs(v: VIn) -> SOut {
  let m = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  var o: SOut;
  o.clip = F.lightViewProj * (m * vec4f(v.pos, 1.0));
  o.color = v.color;
  o.mat = v.mat;
  return o;
}
@fragment fn fs(i: SOut) -> @location(0) vec4f {
  // 材质号 ≥ 9.5 的是不透明投影体：全黑阴影；果冻：带颜色的半透明阴影
  if (i.mat.x > 9.5) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  return vec4f(i.color.rgb, i.color.a);
}
`;

  S.background = S.frame + S.mainBind + S.common + /* wgsl */`
struct BOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> BOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: BOut;
  o.clip = vec4f(p[vi], 1.0, 1.0);
  o.uv = vec2f(p[vi].x * 0.5 + 0.5, 0.5 - p[vi].y * 0.5);
  return o;
}
@fragment fn fs(i: BOut) -> @location(0) vec4f {
  let ndc = vec4f(i.uv.x * 2.0 - 1.0, 1.0 - i.uv.y * 2.0, 1.0, 1.0);
  let wp = F.invViewProj * ndc;
  let d = normalize(wp.xyz / wp.w - F.camPos.xyz);
  // 影棚背景：深色渐变 + 地平线处一圈柔和的冷光，让主体轮廓从背景里分离出来
  let up = d.y;
  var c = mix(vec3f(0.034, 0.041, 0.060), vec3f(0.012, 0.015, 0.025), smoothstep(0.0, 0.75, up));
  c = mix(c, vec3f(0.008, 0.009, 0.014), smoothstep(0.0, -0.45, up));
  c += vec3f(0.050, 0.066, 0.100) * exp(-pow((up - 0.03) * 5.5, 2.0));
  return vec4f(c, 1.0);
}
`;

  // ---------- 不透明物体 ----------
  S.opaque = S.frame + S.mainBind + S.common + S.vin + /* wgsl */`
struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) wpos: vec3f,
  @location(1) wnrm: vec3f,
  @location(2) lpos: vec3f,
  @location(3) color: vec4f,
  @location(4) mat: vec4f,
  @location(5) uv: vec2f,
};
@vertex fn vs(v: VIn) -> VOut {
  let m = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  let wp = m * vec4f(v.pos, 1.0);
  var o: VOut;
  o.clip = F.viewProj * wp;
  o.wpos = wp.xyz;
  o.wnrm = normalize((m * vec4f(v.nrm, 0.0)).xyz);
  o.lpos = v.pos;
  o.color = v.color;
  o.mat = v.mat;
  o.uv = v.uv;
  return o;
}

// 水下焦散：由水面粒子高度图（aux2Tex）的拉普拉斯得到聚光强度
fn caustic(wpos: vec3f) -> f32 {
  let uv = vec2f((wpos.x - F.misc.x) / (F.misc.y - F.misc.x), (wpos.z - F.misc.z) / (F.misc.w - F.misc.z));
  let e = vec2f(2.0 / 512.0, 2.0 / 128.0);
  let c0 = textureSampleLevel(aux2Tex, linSmp, uv, 0.0);
  let cx1 = textureSampleLevel(aux2Tex, linSmp, uv + vec2f(e.x, 0.0), 0.0);
  let cx0 = textureSampleLevel(aux2Tex, linSmp, uv - vec2f(e.x, 0.0), 0.0);
  let cz1 = textureSampleLevel(aux2Tex, linSmp, uv + vec2f(0.0, e.y), 0.0);
  let cz0 = textureSampleLevel(aux2Tex, linSmp, uv - vec2f(0.0, e.y), 0.0);
  let h = (c0.r + cx1.r + cx0.r + cz1.r + cz0.r) / max(c0.g + cx1.g + cx0.g + cz1.g + cz0.g, 1e-5);
  let lap = (cx1.r + cx0.r + cz1.r + cz0.r - 4.0 * c0.r) / max(c0.g, 1e-5) * 2.0;
  let surf = h * 2.0;
  let depth = max(surf - wpos.y, 0.0);
  let dxm = 2.0 * e.x * (F.misc.y - F.misc.x);
  let focus = clamp(1.0 - lap / (dxm * dxm) * 0.012 * (0.25 + depth), 0.3, 3.2);
  return focus;
}

@fragment fn fs(i: VOut, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  var N = normalize(i.wnrm);
  if (!ff) { N = -N; }
  let V = normalize(F.camPos.xyz - i.wpos);
  let L = normalize(F.lightDir.xyz);
  var albedo = i.color.rgb;
  var rough = i.mat.y;
  var metal = i.mat.z;
  let kind = i.mat.x;
  if (kind < 0.5) {
    // 台面：浅色哑光 + 细密的同心环与刻度线，便于看出滑移
    let r = length(i.wpos.xz);
    let ring = smoothstep(0.004, 0.0, abs(fract(r / 0.1) - 0.5) - 0.485);
    let ang = atan2(i.wpos.z, i.wpos.x);
    let spoke = smoothstep(0.012, 0.0, abs(fract(ang / (PI / 12.0)) - 0.5) - 0.47) * step(0.05, r);
    let line = max(ring, spoke);
    albedo = mix(albedo, albedo * 0.74, line * 0.55);
    albedo *= 0.96 + 0.04 * vnoise(i.wpos * 60.0);
    let edge = smoothstep(i.color.a - 0.012, i.color.a, r);
    albedo = mix(albedo, albedo * 0.8, edge);
  } else if (kind < 1.5) {
    // 抛光金属：轻微拉丝
    let n = vnoise(vec3f(i.lpos.x * 90.0, i.lpos.y * 6.0, i.lpos.z * 90.0));
    rough = clamp(rough + (n - 0.5) * 0.08, 0.04, 1.0);
  } else if (kind < 2.5) {
    // 石质：颗粒斑点
    let p = i.lpos * 9.0;
    let n1 = vnoise(p * 2.0); let n2 = vnoise(p * 7.0); let n3 = vnoise(p * 19.0);
    albedo = albedo * (0.72 + 0.35 * n1) * (0.86 + 0.28 * n2);
    albedo = mix(albedo, vec3f(0.07, 0.07, 0.08), smoothstep(0.78, 0.86, n3) * 0.8);
    albedo = mix(albedo, vec3f(0.9, 0.88, 0.84), smoothstep(0.80, 0.9, vnoise(p * 13.0 + 7.0)) * 0.6);
    rough = clamp(rough + (n2 - 0.5) * 0.25, 0.2, 1.0);
  } else if (kind < 3.5) {
    // 槽底沙石
    let p = i.wpos * 22.0;
    let n1 = vnoise(p); let n2 = vnoise(p * 3.7 + 3.0);
    albedo = albedo * (0.78 + 0.3 * n1) * (0.9 + 0.2 * n2);
    rough = 0.9;
  } else if (kind < 4.5) {
    // 造浪板：带横向刻线的硬质板
    let stripe = smoothstep(0.42, 0.5, abs(fract(i.lpos.y / 0.06) - 0.5));
    albedo = mix(albedo, albedo * 0.7, stripe * 0.5);
  } else if (kind < 5.5) {
    // 岩石柱
    let p = i.wpos * 16.0;
    let n1 = vnoise(p); let n2 = vnoise(p * 3.1);
    albedo = albedo * (0.6 + 0.5 * n1) * (0.85 + 0.3 * n2);
    rough = 0.85;
  } else if (kind < 6.5) {
    // 深色地面：向外渐隐到背景
    let r = length(i.wpos.xz);
    albedo = albedo * (1.0 - smoothstep(1.2, 6.0, r));
  }
  let f0 = mix(vec3f(0.04), albedo, metal);
  let diff = albedo * (1.0 - metal);
  let sh = sampleShadow(i.wpos, N);
  var shadowCol = mix(vec3f(1.0), sh.rgb, sh.a * F.lightDir.w);
  var ndl = max(dot(N, L), 0.0);
  if (F.scene.x > -50.0 && i.wpos.y < F.scene.x + 0.06 && i.wpos.x > F.misc.x && i.wpos.x < F.misc.y && i.wpos.z > F.misc.z && i.wpos.z < F.misc.w) {
    let c = caustic(i.wpos);
    shadowCol *= mix(1.0, c, F.scene.y);
  }
  let H = normalize(L + V);
  let spec = ggx(N, H, rough) * fresnel(max(dot(H, V), 0.0), f0) * 0.25;
  let direct = (diff / PI + spec) * F.lightColor.rgb * ndl * shadowCol * PI;
  // 环境：半球漫反射 + 镜面反射
  let amb = mix(vec3f(0.045, 0.05, 0.065), vec3f(0.16, 0.19, 0.25), N.y * 0.5 + 0.5) * F.lightColor.w;
  var col = diff * amb * mix(1.0, 0.55, sh.a * F.lightDir.w) + direct;
  let R = reflect(-V, N);
  let fr = fresnel(max(dot(N, V), 0.0), f0);
  let env = envColor(R, rough) * fr * (1.0 - rough * 0.55) * mix(1.0, 0.5, sh.a * F.lightDir.w * (1.0 - metal));
  col += env;
  return vec4f(col, 1.0);
}
`;

  // ---------- 果冻 ----------
  S.jellyBack = S.frame + S.vin + /* wgsl */`
@vertex fn vs(v: VIn) -> @builtin(position) vec4f {
  let m = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  return F.viewProj * (m * vec4f(v.pos, 1.0));
}
`;

  S.jelly = S.frame + S.mainBind + S.common + S.vin + /* wgsl */`
struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) wpos: vec3f,
  @location(1) wnrm: vec3f,
  @location(2) color: vec4f,
  @location(3) attr: vec2f,   // x 裂口面, y 应力
  @location(4) vdepth: f32,
};
@vertex fn vs(v: VIn) -> VOut {
  let m = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  let wp = m * vec4f(v.pos, 1.0);
  var o: VOut;
  o.clip = F.viewProj * wp;
  o.wpos = wp.xyz;
  o.wnrm = normalize((m * vec4f(v.nrm, 0.0)).xyz);
  o.color = v.color;
  o.attr = v.uv;
  o.vdepth = -(F.view * wp).z;
  return o;
}
@fragment fn fs(i: VOut, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  var N = normalize(i.wnrm);
  if (!ff) { N = -N; }
  let V = normalize(F.camPos.xyz - i.wpos);
  let L = normalize(F.lightDir.xyz);
  let base = i.color.rgb;
  let res = F.res.xy;
  let uv = i.clip.xy / res;
  // 厚度：背面深度 - 正面深度
  let backD = linearDepth(textureLoad(auxDepth, vec2i(i.clip.xy), 0));
  let thick = clamp(backD - i.vdepth, 0.004, 0.4);
  let ndv = max(dot(N, V), 0.0);
  let fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
  // 折射背景
  let vn = (F.view * vec4f(N, 0.0)).xyz;
  let off = vn.xy * (0.012 + 0.22 * thick) * vec2f(1.0, -1.0);
  let uvR = clamp(uv + off, vec2f(0.002), vec2f(0.998));
  let bg = textureSampleLevel(sceneTex, linSmp, uvR, 0.0).rgb;
  // 体吸收 + 体散射
  let dens = i.color.a;
  let absorb = (vec3f(1.0) - base) * dens;
  let trans = exp(-absorb * thick * 14.0);
  let alpha = 1.0 - exp(-thick * dens * 11.0);
  let wrap = clamp(dot(N, L) * 0.6 + 0.4, 0.0, 1.0);
  let amb = mix(vec3f(0.05, 0.055, 0.07), vec3f(0.2, 0.23, 0.3), N.y * 0.5 + 0.5) * F.lightColor.w;
  var body = base * (amb * 1.5 + F.lightColor.rgb * wrap * 0.42);
  // 透光：背光侧边缘发亮
  let back = pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 3.0);
  body += base * F.lightColor.rgb * back * 0.28;
  // 内散射的柔和辉光
  body += base * 0.10;
  var col = mix(bg * trans, body, alpha);
  // 应力发白
  let st = smoothstep(0.55, 1.0, i.attr.y);
  col = mix(col, mix(col, vec3f(1.0), 0.35) + base * 0.15, st * 0.6);
  // 裂口面：更亮、更粗糙的湿润断面
  if (i.attr.x > 0.5) {
    let cw = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
    col = mix(col, base * 0.55 + vec3f(0.42) * cw, 0.55);
  }
  // 表面反射
  let R = reflect(-V, N);
  let env = envColor(R, 0.06);
  let H = normalize(L + V);
  let spec = ggx(N, H, 0.09) * 0.25 * F.lightColor.rgb * max(dot(N, L), 0.0) * PI;
  col = mix(col, env, fres) + spec * 0.9;
  // 轮廓处轻微提亮，交代体积
  col += base * pow(1.0 - ndv, 3.0) * 0.22;
  return vec4f(col, 1.0);
}
`;

  // ---------- 玻璃 ----------
  S.glass = S.frame + S.mainBind + S.common + S.vin + /* wgsl */`
struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) wpos: vec3f,
  @location(1) wnrm: vec3f,
  @location(2) uv: vec2f,
  @location(3) color: vec4f,
};
@vertex fn vs(v: VIn) -> VOut {
  let m = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  let wp = m * vec4f(v.pos, 1.0);
  var o: VOut;
  o.clip = F.viewProj * wp;
  o.wpos = wp.xyz;
  o.wnrm = normalize((m * vec4f(v.nrm, 0.0)).xyz);
  o.uv = v.uv;
  o.color = v.color;
  return o;
}
@fragment fn fs(i: VOut, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  var N = normalize(i.wnrm);
  if (!ff) { N = -N; }
  let V = normalize(F.camPos.xyz - i.wpos);
  let ndv = max(dot(N, V), 0.0);
  let fres = 0.03 + 0.5 * pow(1.0 - ndv, 4.0);
  let R = reflect(-V, N);
  var refl = envColor(R, 0.03);
  // 玻璃边缘：uv 贴近面板四周时给出高光棱线
  let e = min(min(i.uv.x, 1.0 - i.uv.x), min(i.uv.y, 1.0 - i.uv.y));
  let edge = smoothstep(0.022, 0.004, e);
  let edge2 = smoothstep(0.05, 0.03, e) * 0.25;
  // 一道斜向的柔和反光带
  let streak = smoothstep(0.46, 0.5, i.uv.x * 0.7 + i.uv.y * 0.5) * smoothstep(0.60, 0.55, i.uv.x * 0.7 + i.uv.y * 0.5);
  let H = normalize(normalize(F.lightDir.xyz) + V);
  let spec = pow(max(dot(N, H), 0.0), 600.0) * 3.0;
  let a = clamp(fres * i.color.a + edge * 0.75 + edge2 * i.color.a + streak * 0.05 * i.color.a + spec, 0.0, 1.0);
  var col = refl * (fres + streak * 0.05) * i.color.a + vec3f(0.75, 0.9, 1.0) * (edge * 0.8 + edge2 * 0.5 * i.color.a) + spec;
  return vec4f(col, a);
}
`;

  // ---------- 后期 ----------
  S.post = /* wgsl */`
struct P { exposure: f32, pad0: f32, pad1: f32, pad2: f32 };
@group(0) @binding(0) var<uniform> P0: P;
@group(0) @binding(1) var tex: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VOut;
  o.clip = vec4f(p[vi], 0.0, 1.0);
  o.uv = vec2f(p[vi].x * 0.5 + 0.5, 0.5 - p[vi].y * 0.5);
  return o;
}
fn aces(x: vec3f) -> vec3f {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  var c = textureSampleLevel(tex, smp, i.uv, 0.0).rgb * P0.exposure;
  let q = i.uv - vec2f(0.5);
  c *= 1.0 - dot(q, q) * 0.55;
  c = aces(c);
  c = pow(c, vec3f(1.0 / 2.2));
  return vec4f(c, 1.0);
}
`;

  S.fxaa = /* wgsl */`
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VOut;
  o.clip = vec4f(p[vi], 0.0, 1.0);
  o.uv = vec2f(p[vi].x * 0.5 + 0.5, 0.5 - p[vi].y * 0.5);
  return o;
}
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.299, 0.587, 0.114)); }
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(tex));
  let m = textureSampleLevel(tex, smp, i.uv, 0.0).rgb;
  let nw = textureSampleLevel(tex, smp, i.uv + vec2f(-1.0, -1.0) * px, 0.0).rgb;
  let ne = textureSampleLevel(tex, smp, i.uv + vec2f(1.0, -1.0) * px, 0.0).rgb;
  let sw = textureSampleLevel(tex, smp, i.uv + vec2f(-1.0, 1.0) * px, 0.0).rgb;
  let se = textureSampleLevel(tex, smp, i.uv + vec2f(1.0, 1.0) * px, 0.0).rgb;
  let lm = luma(m); let lnw = luma(nw); let lne = luma(ne); let lsw = luma(sw); let lse = luma(se);
  let lmin = min(lm, min(min(lnw, lne), min(lsw, lse)));
  let lmax = max(lm, max(max(lnw, lne), max(lsw, lse)));
  if (lmax - lmin < max(0.03, lmax * 0.1)) { return vec4f(m, 1.0); }
  var dir = vec2f(-((lnw + lne) - (lsw + lse)), ((lnw + lsw) - (lne + lse)));
  let red = max((lnw + lne + lsw + lse) * 0.03125, 0.0078125);
  let rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + red);
  dir = clamp(dir * rcp, vec2f(-8.0), vec2f(8.0)) * px;
  let a = 0.5 * (textureSampleLevel(tex, smp, i.uv + dir * (1.0 / 3.0 - 0.5), 0.0).rgb + textureSampleLevel(tex, smp, i.uv + dir * (2.0 / 3.0 - 0.5), 0.0).rgb);
  let b = a * 0.5 + 0.25 * (textureSampleLevel(tex, smp, i.uv + dir * -0.5, 0.0).rgb + textureSampleLevel(tex, smp, i.uv + dir * 0.5, 0.0).rgb);
  let lb = luma(b);
  if (lb < lmin || lb > lmax) { return vec4f(a, 1.0); }
  return vec4f(b, 1.0);
}
`;

  root.RShaders = S;
})(typeof window !== 'undefined' ? window : globalThis);
