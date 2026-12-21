// WebGL2 着色器集合
export const FS_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main(){
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

export const COPY_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 oColor;
void main(){ oColor = texture(uTex, vUv); }`;

export const ACCUM_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform float uWeight;
in vec2 vUv;
out vec4 oColor;
void main(){ oColor = texture(uTex, vUv) * uWeight; }`;

export const T2D_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
layout(location=1) in vec4 aColor;
uniform mat3 uM;
uniform vec2 uSize;
out vec4 vColor;
void main(){
  vec3 p = uM * vec3(aPos, 1.0);
  vec2 clip = vec2(p.x / (uSize.x * 0.5), -p.y / (uSize.y * 0.5));
  gl_Position = vec4(clip, 0.0, 1.0);
  vColor = aColor;
}`;

export const T2D_FRAG = `#version 300 es
precision highp float;
uniform float uOpacity;
in vec4 vColor;
out vec4 oColor;
void main(){
  float a = vColor.a * uOpacity;
  oColor = vec4(vColor.rgb * a, a);
}`;

export const QUAD_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;
uniform mat3 uM;
uniform vec2 uSize;
out vec2 vUv;
void main(){
  vec2 local = vec2(aCorner.x * 0.5 * uSize.x, aCorner.y * 0.5 * uSize.y);
  vec2 p = (uM * vec3(local, 1.0)).xy;
  gl_Position = vec4(p.x / (uSize.x * 0.5), -p.y / (uSize.y * 0.5), 0.0, 1.0);
  vUv = vec2(aCorner.x * 0.5 + 0.5, 0.5 - aCorner.y * 0.5);
}`;

export const QUAD_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform float uOpacity;
in vec2 vUv;
out vec4 oColor;
void main(){
  vec4 c = texture(uTex, vUv);
  oColor = c * uOpacity;
}`;

export const PBR_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform mat4 uModel, uView, uProj;
uniform mat3 uNormalMat;
out vec3 vWorld;
out vec3 vNormal;
void main(){
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorld = wp.xyz;
  vNormal = uNormalMat * aNormal;
  gl_Position = uProj * uView * wp;
}`;

export const PBR_FRAG = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
uniform vec3 uCamPos, uBaseColor, uEmissiveColor, uGridColor, uFogColor;
uniform float uMetallic, uRoughness, uEmissive, uOpacity, uGrid, uGridGlow, uTime, uShadowStrength, uFogDensity;
uniform int uNumLights, uShadowLight;
uniform int uLightType[4];
uniform vec3 uLightPos[4];
uniform vec3 uLightColor[4];
uniform float uLightIntensity[4];
uniform mat4 uLightVP;
uniform sampler2D uShadowMap;
out vec4 oColor;

const float PI = 3.14159265;

vec3 envColor(vec3 dir, float rough){
  dir = normalize(dir);
  float up = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 sky = mix(vec3(0.018, 0.021, 0.032), vec3(0.085, 0.105, 0.15), smoothstep(0.05, 0.95, up));
  vec3 horizon = vec3(0.30, 0.15, 0.065) * pow(1.0 - abs(dir.y), 4.0);
  vec2 az = normalize(dir.xz + vec2(1e-5));
  vec3 base = sky + horizon;
  float soft = mix(1.0, 0.18, rough);
  // 三块自建影棚光：左前暖色主光、右后冷色轮廓、顶部柔光
  float l1 = pow(max(dot(dir, normalize(vec3(-0.62, 0.38, 0.62))), 0.0), mix(26.0, 3.0, rough));
  float l2 = pow(max(dot(dir, normalize(vec3(0.72, 0.45, 0.35))), 0.0), mix(34.0, 4.0, rough));
  float l3 = pow(max(dot(dir, normalize(vec3(0.10, 0.25, -0.95))), 0.0), mix(20.0, 2.5, rough));
  float top = pow(max(dir.y, 0.0), mix(12.0, 2.0, rough));
  base += vec3(1.0, 0.56, 0.24) * l1 * 1.9 * soft;
  base += vec3(0.32, 0.62, 1.0) * l2 * 1.2 * soft;
  base += vec3(0.95, 0.36, 0.10) * l3 * 0.8 * soft;
  base += vec3(0.55, 0.62, 0.75) * top * 0.42 * soft;
  return base;
}

float D_GGX(float NoH, float a){
  float a2 = a * a;
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d + 1e-5);
}
float G_Smith(float NoV, float NoL, float a){
  float k = (a + 1.0);
  k = k * k / 8.0;
  float gv = NoV / (NoV * (1.0 - k) + k);
  float gl = NoL / (NoL * (1.0 - k) + k);
  return gv * gl;
}
vec3 fresnel(vec3 F0, float u){ return F0 + (1.0 - F0) * pow(1.0 - u, 5.0); }

float shadowFactor(vec3 wp, vec3 N, vec3 L){
  if (uShadowStrength <= 0.001) return 1.0;
  vec4 sp = uLightVP * vec4(wp + N * 0.03, 1.0);
  vec3 sc = sp.xyz / sp.w * 0.5 + 0.5;
  if (sc.x < 0.002 || sc.x > 0.998 || sc.y < 0.002 || sc.y > 0.998 || sc.z > 0.995) return 1.0;
  float bias = max(0.0022 * (1.0 - dot(N, L)), 0.0007);
  float sh = 0.0;
  vec2 texel = vec2(1.0 / 2048.0);
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float d = texture(uShadowMap, sc.xy + vec2(float(x), float(y)) * texel).r;
      sh += (sc.z - bias > d) ? 0.0 : 1.0;
    }
  }
  sh /= 9.0;
  return mix(1.0, sh, uShadowStrength);
}

vec3 aces(vec3 x){
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main(){
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorld);
  vec3 Ldir = V;
  vec3 Rv = reflect(-V, N);
  float NoV = max(dot(N, V), 1e-4);
  float rough = clamp(uRoughness, 0.055, 1.0);
  float a = rough * rough;
  vec3 F0 = mix(vec3(0.04), uBaseColor, uMetallic);
  vec3 diffuse = uBaseColor * (1.0 - uMetallic);
  vec3 Lo = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    if (i >= uNumLights) break;
    vec3 L;
    float atten = 1.0;
    if (uLightType[i] == 0) {
      L = normalize(-uLightPos[i]);
    } else {
      vec3 dv = uLightPos[i] - vWorld;
      float dist = length(dv);
      L = dv / max(dist, 1e-4);
      atten = 1.0 / (1.0 + 0.06 * dist * dist);
    }
    float NoL = max(dot(N, L), 0.0);
    if (NoL > 0.0) {
      vec3 radiance = uLightColor[i] * uLightIntensity[i] * atten;
      vec3 H = normalize(V + L);
      float NoH = max(dot(N, H), 0.0);
      float VoH = max(dot(V, H), 0.0);
      float D = D_GGX(NoH, a);
      float G = G_Smith(NoV, NoL, a);
      vec3 F = fresnel(F0, VoH);
      vec3 spec = D * G * F / (4.0 * NoV * NoL + 1e-4);
      vec3 kd = (1.0 - F);
      vec3 contrib = (kd * diffuse / PI + spec) * radiance * NoL;
      if (i == uShadowLight) contrib *= shadowFactor(vWorld, N, L);
      Lo += contrib;
    }
  }
  // 环境漫反射 + 自建环境反射
  vec3 Fenv = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - NoV, 5.0);
  vec3 ambient = envColor(N, 1.0) * diffuse * 0.72 + envColor(Rv, rough) * Fenv * (0.62 - rough * 0.14);
  // 金属的掠射边缘加强
  float fres = pow(1.0 - NoV, 4.0);
  ambient += envColor(reflect(-V, N), max(rough, 0.2)) * fres * 0.22 * mix(0.3, 1.0, uMetallic);
  vec3 color = Lo + ambient;

  // 炽热金属自发光
  float flick = 0.84 + 0.16 * sin(vWorld.x * 7.0 + sin(vWorld.y * 8.5 + uTime * 2.3) * 2.0 - vWorld.z * 4.0 + uTime * 1.5);
  vec3 hot = uEmissiveColor * uEmissive * flick;
  // 高温处颜色向黄白偏移
  hot = mix(hot, hot * vec3(1.2, 1.08, 0.82) + vec3(0.1, 0.06, 0.025) * uEmissive, clamp(uEmissive * 0.022, 0.0, 0.28));
  color += hot;

  float gridFade = 1.0;
  if (uGrid > 0.5) {
    vec2 g = vWorld.xz * 2.0;
    vec2 gw = fwidth(g);
    vec2 l = abs(fract(g - 0.5) - 0.5) / max(gw, vec2(1e-4));
    float line = 1.0 - min(min(l.x, l.y), 1.0);
    vec2 g2 = vWorld.xz * 0.5;
    vec2 l2 = abs(fract(g2 - 0.5) - 0.5) / max(fwidth(g2), vec2(1e-4));
    float major = 1.0 - min(min(l2.x, l2.y), 1.0);
    float dist = length(vWorld.xz);
    float distFade = 1.0 - smoothstep(3.2, 9.5, dist);
    float glow = uGridGlow * (0.35 + 0.9 * exp(-dist * dist * 0.035));
    vec3 gridCol = uGridColor * (line * 0.34 + major * 0.9) * glow * distFade;
    float ring = 1.0 - smoothstep(0.0, 0.035, abs(fract(dist * 0.85 + 0.5) - 0.5));
    ring *= smoothstep(0.9, 1.7, dist) * (1.0 - smoothstep(2.6, 5.8, dist));
    vec3 radial = uGridColor * ring * glow * 0.45;
    vec3 under = uGridColor * pow(max(0.0, 1.0 - dist / 5.2), 3.0) * glow * 0.14;
    color += (gridCol * 2.6 + radial * 2.0 + under);
    gridFade = 1.0 - smoothstep(5.4, 10.5, dist);
  }
  float camDist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-uFogDensity * max(0.0, camDist - 3.0));
  color = mix(color, uFogColor, clamp(fog, 0.0, 0.85));
  float alpha = clamp(uOpacity * gridFade, 0.0, 1.0);
  oColor = vec4(color * alpha, alpha);
}`;

export const DEPTH_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uModel, uLightVP;
void main(){ gl_Position = uLightVP * uModel * vec4(aPos, 1.0); }`;

export const DEPTH_FRAG = `#version 300 es
precision highp float;
out vec4 oColor;
void main(){ oColor = vec4(1.0); }`;

export const PARTICLE_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aCenter;
layout(location=1) in vec2 aCorner;
layout(location=2) in vec3 aColor;
layout(location=3) in vec2 aData; // size, alpha
uniform mat4 uViewProj;
uniform vec3 uCamRight, uCamUp;
out vec2 vCorner;
out vec3 vColor;
out float vAlpha;
void main(){
  vec3 wp = aCenter + (uCamRight * aCorner.x + uCamUp * aCorner.y) * aData.x;
  gl_Position = uViewProj * vec4(wp, 1.0);
  vCorner = aCorner;
  vColor = aColor;
  vAlpha = aData.y;
}`;

export const PARTICLE_FRAG = `#version 300 es
precision highp float;
in vec2 vCorner;
in vec3 vColor;
in float vAlpha;
out vec4 oColor;
void main(){
  float r = length(vCorner);
  if (r > 1.0) discard;
  float halo = exp(-r * r * 5.0) * (1.0 - smoothstep(0.72, 1.0, r));
  float core = exp(-r * r * 26.0);
  vec3 col = vColor * (halo * 0.9 + core * 1.8);
  float a = clamp(vAlpha * (halo * 1.3 + core), 0.0, 1.0);
  vec3 outc = min(col * a * 2.2, vec3(6.0));
  float alpha = clamp(max(outc.r, max(outc.g, outc.b)) * 0.7, 0.0, 1.0);
  oColor = vec4(outc, alpha);
}`;

export const TRAIL_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aColor;
layout(location=2) in vec2 aData; // alpha, side
uniform mat4 uViewProj;
out vec3 vColor;
out vec2 vData;
void main(){
  gl_Position = uViewProj * vec4(aPos, 1.0);
  vColor = aColor;
  vData = aData;
}`;

export const TRAIL_FRAG = `#version 300 es
precision highp float;
in vec3 vColor;
in vec2 vData;
out vec4 oColor;
void main(){
  float edge = 1.0 - smoothstep(0.35, 1.0, abs(vData.y));
  float a = clamp(vData.x * edge, 0.0, 1.0);
  vec3 outc = min(vColor * a * 1.6, vec3(3.6));
  float alpha = clamp(max(outc.r, max(outc.g, outc.b)) * 0.55, 0.0, 1.0);
  oColor = vec4(outc, alpha);
}`;

export const BRIGHT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uThreshold;
in vec2 vUv;
out vec4 oColor;
vec3 fetch(vec2 uv){
  vec3 c = min(texture(uTex, uv).rgb, vec3(24.0));
  return c;
}
void main(){
  vec3 c = fetch(vUv + uTexel * vec2(-0.5, -0.5)) + fetch(vUv + uTexel * vec2(0.5, -0.5))
         + fetch(vUv + uTexel * vec2(-0.5, 0.5)) + fetch(vUv + uTexel * vec2(0.5, 0.5));
  c *= 0.25;
  float br = max(c.r, max(c.g, c.b));
  float w = smoothstep(uThreshold, uThreshold + 0.4, br);
  oColor = vec4(c * w, 1.0);
}`;

export const BLUR_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uDir;
in vec2 vUv;
out vec4 oColor;
void main(){
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += (texture(uTex, vUv + uDir * 1.384615).rgb + texture(uTex, vUv - uDir * 1.384615).rgb) * 0.316216;
  c += (texture(uTex, vUv + uDir * 3.230769).rgb + texture(uTex, vUv - uDir * 3.230769).rgb) * 0.070270;
  oColor = vec4(c, 1.0);
}`;

export const POST_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uScene, uDepth, uBloom;
uniform vec2 uTexel;
uniform float uNear, uFar, uFocus, uAperture, uMaxCoc, uBloomStrength, uExposure, uDof;
in vec2 vUv;
out vec4 oColor;
float linearize(float d){
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}
vec3 aces(vec3 x){
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
void main(){
  vec2 uv = vUv;
  float dRaw = texture(uDepth, uv).r;
  float z = linearize(dRaw);
  vec4 sceneC = texture(uScene, uv);
  sceneC.rgb = min(max(sceneC.rgb, vec3(0.0)), vec3(24.0));
  vec3 col = sceneC.rgb;
  float sceneA = sceneC.a;
  if (uDof > 0.5) {
    float coc01 = clamp(abs(1.0 / uFocus - 1.0 / z) * uAperture * 5.2, 0.0, 1.0);
    float coc = pow(coc01, 0.8) * uMaxCoc;
    if (coc > 0.55 && (sceneA > 0.004 || dRaw < 0.9999)) {
      vec3 acc = col * 0.75;
      float wsum = 0.75;
      const int N = 12;
      const float GA = 2.39996323;
      for (int i = 0; i < N; i++) {
        float fi = float(i) + 0.5;
        float rad = sqrt(fi / float(N)) * coc;
        float ang = fi * GA;
        vec2 off = vec2(cos(ang), sin(ang)) * rad * uTexel;
        vec4 sc = texture(uScene, uv + off);
        sc.rgb = min(max(sc.rgb, vec3(0.0)), vec3(24.0));
        // 景深遮挡加权：背景（更远）圆斑不应大量覆盖清晰近景
        float sz = linearize(texture(uDepth, uv + off).r);
        float w = (sz < z - 0.25 && coc > 2.0) ? 0.35 : 1.0;
        acc += sc.rgb * w;
        wsum += w;
      }
      col = acc / wsum;
    }
  }
  vec3 bloom = min(max(texture(uBloom, uv).rgb, vec3(0.0)), vec3(24.0));
  col += bloom * uBloomStrength;
  col *= uExposure;
  col = aces(col);
  // 电影调色：轻微冷暗部、暖高光、对比
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(lum), col, 1.08);
  col += vec3(-0.006, 0.0, 0.014) * (1.0 - smoothstep(0.0, 0.45, lum));
  col += vec3(0.035, 0.012, -0.02) * smoothstep(0.55, 1.0, lum);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  vec2 p = uv * 2.0 - 1.0;
  float vig = 1.0 - 0.24 * smoothstep(0.35, 1.45, length(p * vec2(0.9, 0.82)));
  col *= vig;
  float bloomLum = dot(bloom, vec3(0.25, 0.5, 0.25));
  float alpha = clamp(sceneA + bloomLum * 0.55 * (1.0 - sceneA), 0.0, 1.0);
  oColor = vec4(col, alpha);
}`;

export const FULLSCREEN_COPY_WITH_MASK_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex, uMask;
in vec2 vUv;
out vec4 oColor;
void main(){
  vec4 c = texture(uTex, vUv);
  float m = texture(uMask, vUv).r;
  oColor = c * m;
}`;

// combine masks: acc (uA) plus single (uB), invert single, mode 0 add/union, 1 subtract, 2 intersect, first flag
export const MASK_COMBINE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uA, uB;
uniform int uMode, uFirst, uInvertB, uHasA;
in vec2 vUv;
out vec4 oColor;
void main(){
  float b = texture(uB, vUv).r;
  if (uInvertB == 1) b = 1.0 - b;
  float a = texture(uA, vUv).r;
  float v;
  if (uFirst == 1) {
    v = b;
  } else if (uMode == 0) {
    v = clamp(a + b - a * b, 0.0, 1.0);
  } else if (uMode == 1) {
    v = clamp(a - b, 0.0, 1.0);
  } else {
    v = a * b;
  }
  oColor = vec4(v, v, v, 1.0);
}`;

export const MATTE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex, uMatte;
uniform int uType, uInvert;
in vec2 vUv;
out vec4 oColor;
void main(){
  vec4 c = texture(uTex, vUv);
  vec4 m = texture(uMatte, vUv);
  float f = (uType == 0) ? m.a : dot(m.rgb, vec3(0.2126, 0.7152, 0.0722));
  if (uInvert == 1) f = 1.0 - f;
  oColor = c * clamp(f, 0.0, 1.0);
}`;

export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uSrc, uDst;
uniform float uOpacity;
uniform int uMode;
in vec2 vUv;
out vec4 oColor;
void main(){
  vec4 s = texture(uSrc, vUv);
  vec4 d = texture(uDst, vUv);
  float sa = clamp(s.a * uOpacity, 0.0, 1.0);
  vec3 sPre = s.rgb * uOpacity;
  float da = d.a;
  vec3 sUn = sPre / max(sa, 1e-5);
  vec3 dUn = d.rgb / max(da, 1e-5);
  vec3 B;
  if (uMode == 0) B = sUn;
  else if (uMode == 1) B = min(sUn + dUn, vec3(1.0));
  else if (uMode == 2) B = sUn + dUn - sUn * dUn;
  else if (uMode == 3) B = sUn * dUn;
  else B = mix(2.0 * sUn * dUn, 1.0 - 2.0 * (1.0 - sUn) * (1.0 - dUn), step(vec3(0.5), dUn));
  vec3 rgb = sPre * (1.0 - da) + d.rgb * (1.0 - sa) + B * sa * da;
  float a = sa + da * (1.0 - sa);
  oColor = vec4(rgb, a);
}`;

export const ADJUST_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uSrc, uDst, uMask;
uniform float uOpacity;
uniform int uUseMask;
in vec2 vUv;
out vec4 oColor;
void main(){
  vec4 s = texture(uSrc, vUv);
  vec4 d = texture(uDst, vUv);
  float m = (uUseMask == 1) ? texture(uMask, vUv).r : 1.0;
  float w = clamp(m * uOpacity, 0.0, 1.0);
  oColor = vec4(mix(d.rgb, s.rgb, w), d.a);
}`;

export const EFFECT_BLUR_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uRadius;
in vec2 vUv;
out vec4 oColor;
void main(){
  float stepPx = max(uRadius, 0.01) * 1.75 / 7.0;
  vec4 acc = texture(uTex, vUv) * 0.196;
  float wsum = 0.196;
  for (int i = 1; i <= 7; i++) {
    float fi = float(i);
    float w = exp(-fi * fi * 0.27);
    vec2 off = vec2(fi * stepPx) * uTexel;
    acc += (texture(uTex, vUv + off) + texture(uTex, vUv - off)) * w;
    wsum += 2.0 * w;
  }
  oColor = acc / wsum;
}`;

export const EFFECT_BRIGHT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform float uThreshold;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 oColor;
void main(){
  vec4 c = texture(uTex, vUv);
  vec4 c2 = texture(uTex, vUv + uTexel * vec2(0.6, 0.4));
  vec4 c3 = texture(uTex, vUv + uTexel * vec2(-0.6, -0.4));
  vec4 a = (c + c2 + c3) / 3.0;
  vec3 un = a.rgb / max(a.a, 1e-4);
  float l = dot(un, vec3(0.2126, 0.7152, 0.0722));
  float w = smoothstep(uThreshold * 0.45, uThreshold, l);
  oColor = vec4(un * w * a.a, a.a);
}`;

export const EFFECT_GLOW_ADD_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uBase, uGlow;
uniform float uIntensity;
in vec2 vUv;
out vec4 oColor;
void main(){
  vec3 base = texture(uBase, vUv).rgb;
  vec4 g = texture(uGlow, vUv);
  vec3 un = g.rgb / max(g.a, 1e-4);
  vec3 rgb = base + un * g.a * uIntensity;
  float a = clamp(max(texture(uBase, vUv).a, g.a * uIntensity * 0.6), 0.0, 1.0);
  oColor = vec4(rgb, a);
}`;

export const EFFECT_SHADOW_EXTRACT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uOffset;
uniform float uOpacity;
in vec2 vUv;
out vec4 oColor;
void main(){
  float a = texture(uTex, vUv - uOffset).a;
  oColor = vec4(0.0, 0.0, 0.0, a * uOpacity);
}`;

export const EFFECT_SHADOW_COMP_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uBase, uShadow;
uniform float uStrength;
in vec2 vUv;
out vec4 oColor;
void main(){
  vec4 b = texture(uBase, vUv);
  vec4 s = texture(uShadow, vUv);
  float sa = clamp(s.a * uStrength, 0.0, 1.0);
  vec3 rgb = b.rgb + vec3(0.0) * (1.0 - b.a) ;
  float a = b.a + sa * (1.0 - b.a);
  oColor = vec4(rgb + vec3(0.0), a);
  // 黑色半透明阴影在预乘表示中 rgb 为 0
}`;

export const EFFECT_HSL_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform float uHue, uSat, uLight;
in vec2 vUv;
out vec4 oColor;
vec3 rgb2hsl(vec3 c){
  float mx = max(max(c.r, c.g), c.b), mn = min(min(c.r, c.g), c.b);
  float h = 0.0, s = 0.0, l = (mx + mn) * 0.5;
  if (mx != mn) {
    float d = mx - mn;
    s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
    if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}
float hue2rgb(float p, float q, float t){
  if (t < 0.0) t += 1.0; if (t > 1.0) t -= 1.0;
  if (t < 1.0/6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0/3.0) return p + (q - p) * (2.0/3.0 - t) * 6.0;
  return p;
}
vec3 hsl2rgb(vec3 hsl){
  float h = hsl.x, s = hsl.y, l = hsl.z;
  if (s <= 0.0) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(hue2rgb(p, q, h + 1.0/3.0), hue2rgb(p, q, h), hue2rgb(p, q, h - 1.0/3.0));
}
void main(){
  vec4 c = texture(uTex, vUv);
  vec3 un = c.rgb / max(c.a, 1e-4);
  vec3 hsl = rgb2hsl(clamp(un, 0.0, 1.0));
  hsl.x = fract(hsl.x + uHue / 360.0);
  hsl.y = clamp(hsl.y * (1.0 + uSat / 100.0), 0.0, 1.0);
  hsl.z = clamp(hsl.z + uLight / 100.0, 0.0, 1.0);
  oColor = vec4(hsl2rgb(hsl) * c.a, c.a);
}`;
