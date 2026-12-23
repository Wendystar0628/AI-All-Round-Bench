// 全场共用的 GLSL：哈希、天空、环境光体积、日光阴影、云影、焦散、空气透视。
import { SUN, PARK, SEA } from '../shared/layout.js';
import { M } from '../shared/palette.js';
const f = x => { const s = String(+x.toFixed(6)); return /[.e]/.test(s) ? s : s + '.0'; };
export const v3 = a => `vec3(${a.map(f).join(',')})`;

export const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DShadow;
#define PI 3.14159265
const vec3 SUN = ${v3(SUN)};
const vec3 SUN_E = vec3(0.60, 0.555, 0.475);
uniform float uTime; uniform vec2 uRes; uniform float uPx;      // uPx：1080p 为 1 的像素比例
uniform sampler3D uAmb0, uAmb1; uniform sampler2D uWaterA, uWaterB, uNoise, uCaustic, uSkyTex;
uniform sampler2DShadow uShS, uShD; uniform mat4 uShSM, uShDM; uniform vec4 uShInfo; // x 静态纹素 y 动态纹素 z 动态开关
uniform float uFogK;
uint uhash(ivec3 p){ uvec3 v = uvec3(p) * uvec3(73856093u, 19349663u, 83492791u); uint n = v.x ^ v.y ^ v.z; n ^= n >> 13; n *= 0x85ebca6bu; n ^= n >> 16; n *= 0xc2b2ae35u; n ^= n >> 13; return n; }
float hash(ivec3 p){ return float(uhash(p) >> 8) / 16777215.0; }
vec3 hash3(ivec3 p){ uint n = uhash(p); return vec3(float(n & 1023u), float((n >> 10) & 1023u), float((n >> 20) & 1023u)) / 1023.0; }
float hashf(vec2 p){ return hash(ivec3(floor(p), 17)); }
float lum(vec3 c){ return dot(c, vec3(0.3, 0.55, 0.15)); }
float sat(float x){ return clamp(x, 0.0, 1.0); }

// 天空：天顶饱和蓝 → 地平线浅青白
vec3 skyGrad(vec3 d){
  float h = max(d.y, 0.0);
  vec3 zen = vec3(0.040, 0.215, 0.74), mid = vec3(0.120, 0.445, 0.92), low = vec3(0.37, 0.72, 0.975), hor = vec3(0.72, 0.915, 0.985);
  vec3 c = mix(hor, low, smoothstep(0.0, 0.10, h)); c = mix(c, mid, smoothstep(0.05, 0.34, h)); c = mix(c, zen, smoothstep(0.26, 0.95, h));
  float s = max(dot(d, SUN), 0.0); c += vec3(1.0, 0.93, 0.78) * (0.10 * pow(s, 6.0) + 0.22 * pow(s, 48.0));
  return c;
}
vec2 dirUV(vec3 d){ return vec2(atan(d.x, -d.z) / (2.0 * PI) + 0.5, asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5); }
vec3 skyReflect(vec3 d, float lod){ d.y = abs(d.y) + 0.012; return textureLod(uSkyTex, dirUV(normalize(d)), lod).rgb; }
// 空气透视：越远越浅蓝
vec3 aerial(vec3 col, vec3 wp, vec3 cam){
  vec3 v = wp - cam; float dist = length(v); vec3 d = v / dist;
  float k = 1.0 - exp(-max(0.0, dist - 190.0) * uFogK * 0.00027); k *= 0.88;
  vec3 fogc = mix(vec3(0.52, 0.80, 0.985), vec3(0.68, 0.88, 0.985), smoothstep(0.0, 3000.0, dist));
  fogc += vec3(0.10, 0.08, 0.04) * pow(max(dot(d, SUN), 0.0), 4.0);
  return mix(col, fogc, k);
}
// 环境光体积（天空可见度 + 一次反弹）
const vec3 AMIN = ${v3([PARK.x0, PARK.y0, PARK.z0])}, ASIZE = ${v3([PARK.x1 - PARK.x0, PARK.y1 - PARK.y0, PARK.z1 - PARK.z0])}; const float ASC = 1.4;
vec3 ambientAt(vec3 p, vec3 n){
  vec3 q = (p + n * 1.15 - AMIN) / ASIZE;
  vec3 open = mix(vec3(0.50, 0.64, 0.72), vec3(0.58, 0.72, 0.90), n.y * 0.5 + 0.5) + vec3(0.03) * n.x + vec3(0.03) * n.z;
  vec3 e = min(q, 1.0 - q) * ASIZE; float inside = smoothstep(0.0, 6.0, min(e.x, e.z)) * step(0.0, q.y) * (1.0 - smoothstep(0.93, 1.0, q.y));
  vec3 r = open;
  if (inside > 0.0) {
    vec4 a = texture(uAmb0, q), b = texture(uAmb1, q); vec3 c0 = a.rgb * ASC, cy = (b.rgb * 2.0 - 1.0) * ASC; float cx = (a.a * 2.0 - 1.0) * ASC, cz = (b.a * 2.0 - 1.0) * ASC;
    vec3 v = c0 + cy * n.y + c0 / max(lum(c0), 0.05) * (cx * n.x + cz * n.z); v = max(v, c0 * 0.35);
    r = mix(open, v, inside);
  }
  // 抬亮暗部，阴影保持淡淡的蓝紫
  float l = lum(r); r = mix(r, vec3(0.50, 0.56, 0.74), 0.34 * (1.0 - smoothstep(0.12, 0.62, l)));
  return r * vec3(0.80, 0.785, 0.80);
}
// 积云投下的大片柔和云影
float cloudShadow(vec3 p){
  vec2 q = p.xz + SUN.xz / SUN.y * (30.0 - p.y) - vec2(1.9, 0.55) * uTime;
  float a = texture(uNoise, q / 620.0).r * 0.62 + texture(uNoise, q / 260.0 + 0.37).g * 0.38;
  return 1.0 - 0.60 * smoothstep(0.575, 0.70, a) * (1.0 - 0.75 * smoothstep(260.0, 700.0, length(p.xz)));
}
float pcf(sampler2DShadow m, vec3 c, float tx){ // 5×5 高斯权重，双线性硬件比较，画面稳定不抖
  float s = 0.0; vec2 o = vec2(tx);
  s += texture(m, vec3(c.xy + o * vec2(-1.8, -1.8), c.z)) * 0.06; s += texture(m, vec3(c.xy + o * vec2(0.0, -1.8), c.z)) * 0.12; s += texture(m, vec3(c.xy + o * vec2(1.8, -1.8), c.z)) * 0.06;
  s += texture(m, vec3(c.xy + o * vec2(-1.8, 0.0), c.z)) * 0.12; s += texture(m, vec3(c.xy, c.z)) * 0.28; s += texture(m, vec3(c.xy + o * vec2(1.8, 0.0), c.z)) * 0.12;
  s += texture(m, vec3(c.xy + o * vec2(-1.8, 1.8), c.z)) * 0.06; s += texture(m, vec3(c.xy + o * vec2(0.0, 1.8), c.z)) * 0.12; s += texture(m, vec3(c.xy + o * vec2(1.8, 1.8), c.z)) * 0.06; return s;
}
float sunVis(vec3 p, vec3 n){
  vec3 q = p + n * 0.09; vec4 c = uShSM * vec4(q, 1.0); vec3 s = c.xyz * 0.5 + 0.5; float v = 1.0;
  if (all(greaterThan(s, vec3(0.002))) && all(lessThan(s, vec3(0.998)))) v = pcf(uShS, vec3(s.xy, s.z - 0.00016), uShInfo.x);
  if (uShInfo.z > 0.5) { c = uShDM * vec4(q, 1.0); s = c.xyz * 0.5 + 0.5; if (all(greaterThan(s, vec3(0.004))) && all(lessThan(s, vec3(0.996)))) v = min(v, pcf(uShD, vec3(s.xy, s.z - 0.0002), uShInfo.y)); }
  return v;
}
// 水岸图：x=到岸距离(米，水里为正) y=水面高度 z=泡沫源 w=是否水面
const vec2 WMIN = vec2(${f(PARK.x0)}, ${f(PARK.z0)}), WSIZE = vec2(${f(PARK.x1 - PARK.x0)}, ${f(PARK.z1 - PARK.z0)});
vec4 waterInfo(vec2 xz){ vec2 uv = (xz - WMIN) / WSIZE; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(-8.0, -99.0, 0.0, 0.0); vec4 a = texture(uWaterA, uv); vec4 b = texelFetch(uWaterA, ivec2(uv * vec2(textureSize(uWaterA, 0))), 0); return vec4((a.r * 255.0 - 128.0) / 16.0, b.g > 0.0 ? b.g * 255.0 / 14.0 - 4.0 : -99.0, a.b, b.a); }
vec2 waterFlow(vec2 xz){ vec2 uv = (xz - WMIN) / WSIZE; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec2(0.0); return (texture(uWaterB, uv).rg * 255.0 - 128.0) / 32.0; }
// 池底焦散
float caustic(vec2 p, float depth){ float s = 0.175; vec2 a = p * s + vec2(0.021, 0.013) * uTime, b = p * s * 1.27 + vec2(-0.017, 0.019) * uTime + 0.37; float d = sat(depth * 0.55); 
  float c = min(texture(uCaustic, a).r, texture(uCaustic, vec2(b.y, -b.x)).r); return pow(c, 1.35) * 3.4 * d; }
`;

export const VOXEL_DECODE = /* glsl */`
uniform float uVS;
struct Quad { vec3 pos; vec3 cell; vec3 n; vec3 ns; int mat; vec4 ao; vec2 st; };
vec3 octN(uint p){ if (p == 0u) return vec3(0.0); vec2 e = (vec2(float((p >> 8) & 255u), float(p & 255u)) - 128.0) / 127.0; vec3 v = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y); if (v.y < 0.0) v.xz = (1.0 - abs(v.zx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.z >= 0.0 ? 1.0 : -1.0); return normalize(v); }
// 解开打包的四边形；c 为角点(0/1)，grow 让相邻面微微重叠以盖住 T 形接缝
Quad unpackQuad(uvec3 q, vec2 c, float grow){
  Quad o; float x = float(q.x & 511u), z = float((q.x >> 9) & 511u), y = float((q.x >> 18) & 1023u); int d = int((q.x >> 28) & 7u);
  float w = float((q.y & 15u) + 1u), h = float(((q.y >> 4) & 15u) + 1u); o.mat = int((q.y >> 8) & 1023u); uint a = (q.y >> 18) & 255u; o.ao = vec4(float(a & 3u), float((a >> 2) & 3u), float((a >> 4) & 3u), float(a >> 6)) / 3.0;
  if (d == 0 || d == 2 || d == 5) c.x = 1.0 - c.x; o.st = c;
  vec2 e = c * vec2(w, h) + (c * 2.0 - 1.0) * grow; vec3 b = vec3(x, y, z);
  if (d < 2) { o.pos = b + vec3(d == 0 ? 1.0 : 0.0, e.y, e.x); o.n = vec3(d == 0 ? 1.0 : -1.0, 0.0, 0.0); }
  else if (d < 4) { o.pos = b + vec3(e.x, d == 2 ? 1.0 : 0.0, e.y); o.n = vec3(0.0, d == 2 ? 1.0 : -1.0, 0.0); }
  else { o.pos = b + vec3(e.x, e.y, d == 4 ? 1.0 : 0.0); o.n = vec3(0.0, 0.0, d == 4 ? 1.0 : -1.0); }
  o.cell = o.pos; o.ns = octN(q.z & 65535u); if (o.ns == vec3(0.0)) o.ns = o.n; else if (dot(o.ns, o.n) < 0.0) o.ns = -o.ns; return o;
}
`;
export const MATID = Object.entries(M).filter(([k]) => /^(slot|grass|moss|night$|sand|pool|coping|tile|road|curb|wood|trunk|screen|sandWet)/.test(k)).map(([k, v]) => `#define M_${k} ${v}`).join('\n');
export const SEA_Y = f(SEA);
