// 各着色器共用的 GLSL 片段

export const NOISE = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x), mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x), f.y); }
float fbm2(vec2 p){ return vnoise(p)*0.55 + vnoise(p*2.1+3.7)*0.3 + vnoise(p*4.3+9.1)*0.15; }
`;

// 环境状态：阵风、云影、天色
export const ENV = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec4 uGust;       // x 起始, y 传播速度, z 持续, w 强度
uniform vec2 uWind;
uniform vec4 uCloud;      // x 前沿, y 后沿, z 柔边, w 强度
uniform vec2 uCloudDir;
uniform float uDark;
uniform float uRain;

float gustAt(vec2 p){
  float s = dot(p, uWind) + 26.0;
  float tau = (uTime - uGust.x) - s / uGust.y;
  float edge = vnoise(p*0.35 + 11.0) * 0.6 - 0.3;
  tau += edge;
  return uGust.w * smoothstep(0.0, 1.0, tau) * (1.0 - smoothstep(uGust.z, uGust.z + 2.4, tau));
}
float cloudShade(vec2 p){
  float s = dot(p, uCloudDir) + (vnoise(p*0.13 + 7.0) - 0.5) * 5.0;
  return uCloud.w * smoothstep(-uCloud.z, uCloud.z, s - uCloud.y) * (1.0 - smoothstep(-uCloud.z, uCloud.z, s - uCloud.x));
}
float sunVis(vec2 p){ return (1.0 - cloudShade(p)) * (1.0 - uDark); }

bool inWater(vec2 p){ return (p.x > -5.02 && p.y < 4.02) || p.x > 10.98; }

float mistAt(vec3 w){
  return smoothstep(-12.6, -17.8, w.z) * smoothstep(-9.0, -1.0, w.x);
}
const vec3 MIST_COLOR = vec3(0.855, 0.937, 0.937);
`;

// 两级阴影：全景图覆盖整个底座，近景图跟随视线焦点
export const SHADOW = /* glsl */ `
uniform highp sampler2DShadow uShadowMap;
uniform highp sampler2DShadow uShadowMapN;
uniform mat4 uShadowMatrix;
uniform mat4 uShadowMatrixN;
uniform float uShadowTexel;
uniform float uShadowSpanN;
float shadowTaps(highp sampler2DShadow map, vec3 p, float ref, float radius){
  float s = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996;
    float r = sqrt((float(i) + 0.5) / 12.0) * radius;
    s += textureGrad(map, vec3(p.xy + vec2(cos(a), sin(a)) * r, ref), vec2(0.0), vec2(0.0));
  }
  return s / 12.0;
}
float shadowAt(vec3 wp, vec3 N){
  float graze = 1.0 - clamp(dot(N, uSunDir), 0.0, 1.0);
  float soft = smoothstep(0.35, 0.8, graze) * 0.24;
  float s = 1.0;
  vec3 pn = (uShadowMatrixN * vec4(wp + N * (0.008 + 0.018 * graze), 1.0)).xyz;
  if (pn.x > 0.015 && pn.x < 0.985 && pn.y > 0.015 && pn.y < 0.985 && pn.z < 1.0) {
    float radius = clamp(0.014 * (1.0 + 2.0 * graze) / uShadowSpanN, 1.6 / 2048.0, 7.0 / 2048.0);
    s = shadowTaps(uShadowMapN, pn, pn.z - (0.00016 + 0.0004 * graze), radius);
  } else {
    vec3 p = (uShadowMatrix * vec4(wp + N * (0.022 + 0.040 * graze), 1.0)).xyz;
    if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0 && p.z < 1.0)
      s = shadowTaps(uShadowMap, p, p.z - (0.0004 + 0.0007 * graze), (2.2 + 1.6 * graze) * uShadowTexel);
  }
  return smoothstep(0.34 - soft, 0.66 + soft, s);
}
`;

// 雨滴涟漪（水面与水洼共用）。返回 x=亮环强度, yz=法线扰动
export const RIPPLE = /* glsl */ `
vec3 rainRings(vec2 p, float scale, float seedOff, float density){
  vec2 gp = p / scale;
  vec2 cell = floor(gp);
  vec3 acc = vec3(0.0);
  // 像素覆盖范围在循环外求一次（循环内不能取导数）
  float px = max(length(fwidth(p)) * 0.7, 0.004);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = cell + vec2(float(i), float(j));
    vec2 h = hash22(c + seedOff);
    float period = 1.15 + h.x * 0.9;
    float tt = uTime / period + h.y * 7.0;
    float age = fract(tt);
    vec2 h2 = hash22(c * 1.7 + mod(floor(tt), 97.0) + seedOff * 3.0);
    if (h2.x > density) continue;
    vec2 center = (c + 0.15 + 0.7 * hash22(c * 3.1 + mod(floor(tt), 53.0))) * scale;
    vec2 d = p - center;
    float r = length(d);
    float R = 0.02 + age * scale * 0.52;
    float w = 0.008 + 0.014 * smoothstep(0.0, 0.3, age) * (1.0 - age * 0.5);
    // 新生的涟漪先淡入，避免出现实心白点
    float fade = (1.0 - age) * (1.0 - age * 0.3) * smoothstep(0.03, 0.22, age);
    float ring = (1.0 - smoothstep(w, w + px, abs(r - R))) * fade;
    float ring2 = (1.0 - smoothstep(w * 0.7, w * 0.7 + px, abs(r - R * 0.55))) * fade * step(0.12, age) * 0.6;
    acc.x += max(ring, ring2);
    acc.yz += d / (r + 1e-4) * (ring - ring2);
  }
  return acc;
}
`;

export const CAUSTIC = /* glsl */ `
float caustic(vec2 p, float t){
  vec2 q = p * 2.1;
  q += 0.45 * vec2(vnoise(q*0.8 + t*0.21), vnoise(q*0.8 - t*0.17 + 5.0));
  float a = vnoise(q + vec2(t*0.33, t*0.21));
  float b = vnoise(q*1.31 - vec2(t*0.27, -t*0.30) + 17.0);
  float v = 1.0 - abs(a - b) * 2.2;
  return smoothstep(0.80, 0.97, v);
}
`;
