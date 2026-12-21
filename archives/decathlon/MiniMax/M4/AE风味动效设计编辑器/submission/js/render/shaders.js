/* GLSL 着色器（WebGL 2） */
(function () {
  'use strict';
  const FM = window.FM;
  const SH = FM.SH = {};
  const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';

  SH.fsVS = HEAD + `
layout(location=0) in vec2 aPos;
out vec2 vUV;
void main(){ vUV = aPos*0.5+0.5; gl_Position = vec4(aPos,0.0,1.0); }`;

  // ---------- 2D 填充 ----------
  SH.fillVS = HEAD + `
layout(location=0) in vec2 aPos;
uniform mat4 uMVP;
out vec2 vL;
void main(){ vL = aPos; gl_Position = uMVP * vec4(aPos, 0.0, 1.0); }`;
  SH.fillFS = HEAD + `
in vec2 vL;
uniform vec4 uColor; uniform vec4 uColor2; uniform vec2 uGradA; uniform vec2 uGradB; uniform int uGrad; uniform float uOpacity;
out vec4 o;
void main(){
  vec4 c = uColor;
  if (uGrad == 1) { vec2 d = uGradB - uGradA; float t = clamp(dot(vL - uGradA, d) / max(dot(d,d), 1e-6), 0.0, 1.0); c = mix(uColor, uColor2, t); }
  else if (uGrad == 2) { float t = clamp(length(vL - uGradA) / max(length(uGradB - uGradA), 1e-6), 0.0, 1.0); c = mix(uColor, uColor2, t); }
  float a = c.a * uOpacity;
  if (a <= 0.0) discard;
  o = vec4(c.rgb * a, a);
}`;

  // ---------- 2D 描边（胶囊距离场，圆头圆角） ----------
  SH.strokeVS = HEAD + `
layout(location=0) in vec2 aPos;
layout(location=1) in vec2 aA;
layout(location=2) in vec2 aB;
layout(location=3) in float aH;
uniform mat4 uMVP;
out vec2 vL; out vec2 vA; out vec2 vB; out float vH;
void main(){ vL = aPos; vA = aA; vB = aB; vH = aH; gl_Position = uMVP * vec4(aPos, 0.0, 1.0); }`;
  SH.strokeFS = HEAD + `
in vec2 vL; in vec2 vA; in vec2 vB; in float vH;
uniform vec4 uColor; uniform float uOpacity;
out vec4 o;
void main(){
  vec2 pa = vL - vA, ba = vB - vA;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
  float d = length(pa - ba * h) - vH;
  float aa = max(fwidth(d), 1e-5);
  float a = clamp(0.5 - d / aa, 0.0, 1.0) * uColor.a * uOpacity;
  if (a <= 0.0) discard;
  o = vec4(uColor.rgb * a, a);
}`;

  // ---------- 贴图四边形（预合成等） ----------
  SH.texVS = HEAD + `
layout(location=0) in vec2 aPos;
layout(location=1) in vec2 aUV;
uniform mat4 uMVP;
out vec2 vUV;
void main(){ vUV = aUV; gl_Position = uMVP * vec4(aPos, 0.0, 1.0); }`;
  SH.texFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform float uOpacity; uniform int uSolid; uniform vec4 uColor;
out vec4 o;
void main(){
  if (uSolid == 1) { float a = uColor.a * uOpacity; o = vec4(uColor.rgb * a, a); return; }
  vec4 c = texture(uTex, vUV);
  if (c.a < 0.004) discard;
  o = c * uOpacity;
}`;

  // ---------- 深度（阴影） ----------
  SH.depthVS = HEAD + `
layout(location=0) in vec3 aPos;
uniform mat4 uMVP;
void main(){ gl_Position = uMVP * vec4(aPos, 1.0); }`;
  SH.depthFS = HEAD + `out vec4 o; void main(){ o = vec4(1.0); }`;

  // ---------- 三维实体：PBR + 环境反射 + 阴影 ----------
  SH.meshVS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
uniform mat4 uMVP;
out vec3 vPos; out vec3 vNrm;
void main(){ vPos = aPos; vNrm = aNrm; gl_Position = uMVP * vec4(aPos, 1.0); }`;
  SH.meshFS = HEAD + `
in vec3 vPos; in vec3 vNrm;
uniform vec3 uCam; uniform vec4 uBase; uniform float uMetal; uniform float uRough; uniform vec3 uEmisCol; uniform float uEmis; uniform float uOpacity;
uniform int uNumL; uniform vec4 uLPos[4]; uniform vec4 uLDir[4]; uniform vec3 uLCol[4];
uniform mat4 uShadowMat; uniform highp sampler2DShadow uShadow; uniform float uShadowOn; uniform float uReceive; uniform float uEnv;
out vec4 o;
const float PI = 3.14159265;
vec3 env(vec3 d, float r){
  float up = -d.z;
  vec3 col = mix(vec3(0.010,0.012,0.018), vec3(0.075,0.09,0.13), smoothstep(-0.3, 1.0, up));
  float w = 0.22 + r * 0.9;
  col += vec3(1.0,0.40,0.11) * 0.42 * exp(-pow((up - 0.05) / w, 2.0));
  vec3 b1 = normalize(vec3(-0.55,-0.45,-0.70)), b2 = normalize(vec3(0.72,0.22,-0.66));
  float s1 = smoothstep(0.93 - r * 0.55, 0.985, dot(d, b1));
  float s2 = smoothstep(0.95 - r * 0.55, 0.99, dot(d, b2));
  col += (vec3(1.0,0.88,0.75) * 2.6 * s1 + vec3(0.5,0.68,1.0) * 1.6 * s2) / (1.0 + r * 7.0);
  return col * uEnv;
}
float shadow(vec3 p, vec3 n){
  vec4 sc = uShadowMat * vec4(p + n * 2.5, 1.0);
  vec3 q = sc.xyz / sc.w * 0.5 + 0.5;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || q.z > 1.0) return 1.0;
  float s = 0.0; float tx = 1.0 / 2048.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture(uShadow, vec3(q.xy + vec2(float(x), float(y)) * tx * 1.4, q.z - 0.0012));
  return s / 9.0;
}
void main(){
  vec3 N = normalize(vNrm); vec3 V = normalize(uCam - vPos);
  if (dot(N, V) < 0.0) N = -N;
  float rough = clamp(uRough, 0.045, 1.0), metal = clamp(uMetal, 0.0, 1.0);
  vec3 F0 = mix(vec3(0.04), uBase.rgb, metal), diff = uBase.rgb * (1.0 - metal);
  float NV = max(dot(N, V), 1e-3);
  vec3 R = reflect(-V, N);
  vec3 Fenv = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - NV, 5.0);
  vec3 col = env(R, rough) * Fenv + env(N, 1.0) * diff;
  for (int i = 0; i < 4; i++) {
    if (i >= uNumL) break;
    vec3 L; float att = 1.0;
    if (uLPos[i].w > 0.5) { vec3 d = uLPos[i].xyz - vPos; float dist = length(d); L = d / max(dist, 1e-3); att = 1.0 / (1.0 + (dist / 900.0) * (dist / 900.0)); }
    else L = normalize(-uLDir[i].xyz);
    float NL = max(dot(N, L), 0.0);
    if (NL <= 0.0) continue;
    float sh = 1.0;
    if (uShadowOn > 0.5 && uLDir[i].w < 0.0 && uReceive > 0.5) sh = shadow(vPos, N);
    vec3 H = normalize(L + V);
    float NH = max(dot(N, H), 0.0), VH = max(dot(V, H), 0.0);
    float a = rough * rough, a2 = a * a, dd = NH * NH * (a2 - 1.0) + 1.0;
    float D = a2 / (PI * dd * dd);
    float k = (rough + 1.0); k = k * k / 8.0;
    float G = (NL / (NL * (1.0 - k) + k)) * (NV / (NV * (1.0 - k) + k));
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - VH, 5.0);
    vec3 spec = D * G * F / (4.0 * NL * NV + 1e-4);
    vec3 rad = uLCol[i] * abs(uLDir[i].w) * att * sh;
    col += (diff / PI + spec) * rad * NL;
  }
  col += uEmisCol * uEmis;
  o = vec4(col * uOpacity, uOpacity);
}`;

  // ---------- 粒子（实例化公告板） ----------
  SH.partVS = HEAD + `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iPosSize;
layout(location=2) in vec4 iCol;
uniform mat4 uView; uniform mat4 uProj;
out vec2 vC; out vec4 vCol;
void main(){ vec4 v = uView * vec4(iPosSize.xyz, 1.0); v.xy += aCorner * iPosSize.w; gl_Position = uProj * v; vC = aCorner; vCol = iCol; }`;
  SH.partFS = HEAD + `
in vec2 vC; in vec4 vCol; uniform float uGain;
out vec4 o;
void main(){
  float r = length(vC);
  if (r > 1.0) discard;
  float a = 1.0 - r; a = a * a;
  float core = pow(max(0.0, 1.0 - r * 2.2), 2.0);
  vec3 c = vCol.rgb * (a * 1.4 + core * 3.0) * vCol.a * uGain;
  o = vec4(c, 0.0);
}`;
  SH.trailVS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aCol;
uniform mat4 uVP;
out vec4 vCol;
void main(){ gl_Position = uVP * vec4(aPos, 1.0); vCol = aCol; }`;
  SH.trailFS = HEAD + `
in vec4 vCol; uniform float uGain;
out vec4 o;
void main(){ o = vec4(vCol.rgb * vCol.a * uGain, 0.0); }`;

  // ---------- 全屏后处理 ----------
  SH.copyFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform float uMul; out vec4 o;
void main(){ o = texture(uTex, vUV) * uMul; }`;
  SH.blendFS = HEAD + `
in vec2 vUV; uniform sampler2D uSrc; uniform sampler2D uDst; uniform int uMode; uniform float uOpacity; out vec4 o;
void main(){
  vec4 s = texture(uSrc, vUV) * uOpacity, d = texture(uDst, vUV);
  float sa = s.a, da = d.a;
  vec3 sc = sa > 1e-5 ? s.rgb / sa : vec3(0.0), dc = da > 1e-5 ? d.rgb / da : vec3(0.0);
  vec3 bc = sc;
  if (uMode == 1) bc = sc + dc;
  else if (uMode == 2) bc = sc + dc - sc * dc;
  else if (uMode == 3) bc = sc * dc;
  else if (uMode == 4) bc = mix(2.0 * sc * dc, 1.0 - 2.0 * (1.0 - sc) * (1.0 - dc), step(0.5, dc));
  vec3 c = (1.0 - da) * s.rgb + (1.0 - sa) * d.rgb + sa * da * bc;
  o = vec4(clamp(c, 0.0, 64.0), clamp(sa + da - sa * da, 0.0, 1.0));
}`;
  SH.maskMulFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform sampler2D uMask; uniform float uInvert; uniform int uMode; out vec4 o;
void main(){
  vec4 c = texture(uTex, vUV); vec4 mk = texture(uMask, vUV);
  float m = uMode == 1 ? mk.a : (uMode == 2 ? dot(mk.rgb, vec3(0.3, 0.59, 0.11)) : mk.r);
  m = mix(m, 1.0 - m, uInvert); o = c * m;
}`;
  SH.blurFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform vec2 uDir; uniform float uSigma; out vec4 o;
void main(){
  int R = int(min(28.0, ceil(uSigma * 2.6)));
  vec4 acc = texture(uTex, vUV); float ws = 1.0;
  float s2 = 2.0 * uSigma * uSigma;
  for (int i = 1; i <= 28; i++) {
    if (i > R) break;
    float w = exp(-float(i * i) / s2);
    acc += (texture(uTex, vUV + uDir * float(i)) + texture(uTex, vUV - uDir * float(i))) * w; ws += 2.0 * w;
  }
  o = acc / ws;
}`;
  SH.threshFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform float uThreshold; out vec4 o;
void main(){ vec4 c = texture(uTex, vUV); float l = max(c.r, max(c.g, c.b)); float k = max(l - uThreshold, 0.0) / max(l, 1e-4); o = vec4(c.rgb * k, 1.0); }`;
  SH.glowFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform sampler2D uG1; uniform sampler2D uG2; uniform vec4 uColor; uniform float uIntensity; out vec4 o;
void main(){ vec4 c = texture(uTex, vUV); vec3 g = texture(uG1, vUV).rgb + texture(uG2, vUV).rgb * 0.75; o = vec4(c.rgb + g * uColor.rgb * uIntensity, c.a); }`;
  SH.shadowFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform sampler2D uSh; uniform vec2 uOff; uniform vec4 uColor; uniform float uOpacity; out vec4 o;
void main(){ vec4 c = texture(uTex, vUV); float a = texture(uSh, vUV - uOff).a * uOpacity; vec4 s = vec4(uColor.rgb * a, a); o = vec4(c.rgb + s.rgb * (1.0 - c.a), c.a + s.a * (1.0 - c.a)); }`;
  SH.hslFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform float uHue; uniform float uSat; uniform float uLight; out vec4 o;
vec3 rgb2hsl(vec3 c){ float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); float h = 0.0, s = 0.0, l = (mx + mn) * 0.5; if (mx != mn) { float d = mx - mn; s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn); h = mx == c.r ? (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0) : mx == c.g ? (c.b - c.r) / d + 2.0 : (c.r - c.g) / d + 4.0; h /= 6.0; } return vec3(h, s, l); }
vec3 hsl2rgb(vec3 c){ vec3 q = c.y < 0.5 ? vec3(c.z * (1.0 + c.y)) : vec3(c.z + c.y - c.z * c.y); vec3 p = 2.0 * c.z - q; vec3 r = vec3(c.x + 1.0/3.0, c.x, c.x - 1.0/3.0); vec3 o3; for (int i = 0; i < 3; i++) { float t = fract(r[i]); o3[i] = t < 1.0/6.0 ? p[i] + (q[i] - p[i]) * 6.0 * t : t < 0.5 ? q[i] : t < 2.0/3.0 ? p[i] + (q[i] - p[i]) * (2.0/3.0 - t) * 6.0 : p[i]; } return o3; }
void main(){
  vec4 c = texture(uTex, vUV); if (c.a < 1e-5) { o = c; return; }
  vec3 s = c.rgb / c.a; vec3 h = rgb2hsl(s);
  h.x = fract(h.x + uHue / 360.0 + 1.0); h.y = clamp(h.y * uSat, 0.0, 1.0);
  h.z = uLight >= 0.0 ? h.z + (1.0 - h.z) * uLight : h.z * (1.0 + uLight);
  vec3 r = hsl2rgb(h); o = vec4(r * c.a, c.a);
}`;
  SH.vigFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform float uAmount; uniform float uRadius; uniform float uFeather; uniform float uAspect; out vec4 o;
void main(){ vec4 c = texture(uTex, vUV); vec2 d = (vUV - 0.5) * vec2(uAspect, 1.0); float r = length(d); float f = smoothstep(uRadius, uRadius + uFeather, r); o = vec4(c.rgb * (1.0 - f * uAmount), c.a); }`;
  SH.grainFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform float uAmount; uniform float uSize; uniform float uSeed; uniform vec2 uRes; out vec4 o;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){ vec4 c = texture(uTex, vUV); vec2 g = floor(vUV * uRes / max(uSize, 0.5)); float n = hash(g + uSeed * 17.0) - 0.5; float l = dot(c.rgb, vec3(0.3, 0.6, 0.1)); o = vec4(max(c.rgb + n * uAmount * (0.25 + l), 0.0), c.a); }`;
  SH.dofFS = HEAD + `
in vec2 vUV; uniform sampler2D uColor; uniform highp sampler2D uDepth; uniform vec2 uTexel; uniform float uNear; uniform float uFar; uniform float uFocus; uniform float uAperture; uniform float uMaxCoc; uniform float uK; out vec4 o;
float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
float coc(float z){ return clamp(uAperture * abs(z - uFocus) / max(z, 1.0) * uK, 0.0, uMaxCoc); }
void main(){
  float z0 = lin(texture(uDepth, vUV).r), c0 = coc(z0);
  vec4 c = texture(uColor, vUV);
  vec3 acc = c.rgb; float ws = 1.0;
  for (int i = 1; i <= 26; i++) {
    float r = sqrt(float(i) / 26.0), ang = float(i) * 2.39996323;
    vec2 uv = vUV + vec2(cos(ang), sin(ang)) * r * uMaxCoc * uTexel;
    float z = lin(texture(uDepth, uv).r), cc = coc(z);
    float w = smoothstep(r * uMaxCoc - 1.0, r * uMaxCoc + 1.0, cc);
    if (z > z0) w *= smoothstep(0.0, 1.5, c0);
    acc += texture(uColor, uv).rgb * w; ws += w;
  }
  o = vec4(acc / ws, c.a);
}`;
  SH.presentFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform vec2 uCenter; uniform vec2 uSize; uniform float uExposure; uniform int uChecker; out vec4 o;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main(){
  vec2 uv = (gl_FragCoord.xy - uCenter) / uSize + 0.5;
  vec3 bg = vec3(0.055, 0.058, 0.066);
  if (uChecker == 1) { vec2 g = floor(gl_FragCoord.xy / 14.0); bg = mod(g.x + g.y, 2.0) < 0.5 ? vec3(0.11) : vec3(0.15); }
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { o = vec4(bg, 1.0); return; }
  vec4 c = texture(uTex, uv);
  vec3 rgb = pow(aces(max(c.rgb, 0.0) * uExposure), vec3(1.0 / 2.2));
  o = vec4(mix(bg, rgb, clamp(c.a, 0.0, 1.0)), 1.0);
}`;
})();
