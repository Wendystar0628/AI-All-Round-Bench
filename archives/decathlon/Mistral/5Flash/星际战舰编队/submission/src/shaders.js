// shaders.js — all GLSL for the film

export const FULLSCREEN_VS = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUV;
void main() { vUV = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

// ---------------- sky: nebula + sun + planet ----------------
export const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 outColor;
uniform vec3 uCamFwd, uCamRight, uCamUp;
uniform float uTanFov, uAspect, uTime;
uniform vec3 uSunDir;
uniform vec3 uPlanetDir;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i), n100 = hash13(i + vec3(1,0,0));
  float n010 = hash13(i + vec3(0,1,0)), n110 = hash13(i + vec3(1,1,0));
  float n001 = hash13(i + vec3(0,0,1)), n101 = hash13(i + vec3(1,0,1));
  float n011 = hash13(i + vec3(0,1,1)), n111 = hash13(i + vec3(1,1,1));
  return mix(mix(mix(n000,n100,f.x), mix(n010,n110,f.x), f.y),
             mix(mix(n001,n101,f.x), mix(n011,n111,f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec3(11.7, 5.3, 9.1); a *= 0.5; }
  return s;
}
void main() {
  vec2 ndc = vUV * 2.0 - 1.0;
  vec3 dir = normalize(uCamFwd + uCamRight * ndc.x * uTanFov * uAspect + uCamUp * ndc.y * uTanFov);
  // deep space base
  vec3 col = vec3(0.004, 0.007, 0.016);
  // galactic band
  vec3 bandN = normalize(vec3(0.35, 0.82, 0.45));
  float band = exp(-pow(dot(dir, bandN) * 2.2, 2.0));
  // nebula clouds
  float n1 = fbm(dir * 3.1 + vec3(0.0, 0.0, uTime * 0.002));
  float n2 = fbm(dir * 6.7 + vec3(4.2, 1.3, 8.8));
  float cloud = smoothstep(0.38, 0.9, n1 * 0.75 + n2 * 0.45) * (0.35 + 0.65 * band);
  vec3 nebCol = mix(vec3(0.05, 0.09, 0.22), vec3(0.16, 0.07, 0.24), n2);
  nebCol = mix(nebCol, vec3(0.05, 0.20, 0.26), smoothstep(0.5, 0.9, n1) * 0.6);
  col += nebCol * cloud * 0.30;
  // warm dust near sun side
  float sunAmt = max(dot(dir, uSunDir), 0.0);
  col += vec3(0.20, 0.10, 0.04) * pow(sunAmt, 6.0) * (0.4 + 0.6 * n2) * 0.5;
  // sun disc + glow
  float sd = dot(dir, uSunDir);
  col += vec3(1.0, 0.92, 0.78) * smoothstep(0.99935, 0.99975, sd) * 24.0;
  col += vec3(1.0, 0.80, 0.55) * pow(max(sd, 0.0), 900.0) * 3.0;
  col += vec3(1.0, 0.66, 0.38) * pow(max(sd, 0.0), 24.0) * 0.16;
  // distant planet with crescent lighting
  vec3 pd = normalize(uPlanetDir);
  float pang = acos(clamp(dot(dir, pd), -1.0, 1.0));
  float pr = 0.085;
  if (pang < pr * 1.35) {
    vec3 tangent = normalize(cross(pd, vec3(0.0, 1.0, 0.0)));
    vec3 bitan = cross(pd, tangent);
    vec2 off = vec2(dot(dir, tangent), dot(dir, bitan)) / pr;
    float r2 = dot(off, off);
    if (r2 < 1.0) {
      vec3 n = normalize(pd * sqrt(1.0 - r2) + tangent * off.x + bitan * off.y);
      float ndl = max(dot(n, uSunDir), 0.0);
      vec3 pcol = mix(vec3(0.06, 0.08, 0.13), vec3(0.30, 0.33, 0.40), ndl);
      pcol *= 0.55 + 0.45 * vnoise(n * 7.0);
      // atmosphere rim
      float rim = pow(1.0 - sqrt(1.0 - r2), 3.0);
      pcol += vec3(0.25, 0.45, 0.75) * rim * (0.25 + 0.75 * ndl) * 0.5;
      float edge = 1.0 - smoothstep(0.96, 1.0, r2);
      col = mix(col, pcol, edge);
    } else {
      float halo = exp(-(pang - pr) * 40.0) * 0.5;
      col += vec3(0.20, 0.38, 0.65) * halo * 0.22;
    }
  }
  outColor = vec4(col, 1.0);
}`;

// ---------------- stars (points) ----------------
export const STAR_VS = `#version 300 es
layout(location=0) in vec3 aDir;
layout(location=1) in vec4 aData; // size, brightness, phase, temperature
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
out vec4 vData;
void main() {
  vec3 wp = uCamPos + aDir * 90000.0;
  gl_Position = uViewProj * vec4(wp, 1.0);
  float tw = 0.75 + 0.25 * sin(uTime * (0.7 + aData.z * 2.0) + aData.z * 40.0);
  gl_PointSize = aData.x * (0.85 + 0.3 * tw);
  vData = vec4(aData.y * tw, aData.w, 0.0, 1.0);
}`;
export const STAR_FS = `#version 300 es
precision highp float;
in vec4 vData;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  float a = pow(max(1.0 - r, 0.0), 2.2) * vData.x;
  vec3 col = mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.85, 0.65), vData.y);
  col = mix(col, vec3(1.0), 0.35);
  outColor = vec4(col * a * 1.6, a);
}`;

// ---------------- voxel scene ----------------
export const VOXEL_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in uint aPacked;
layout(location=2) in vec3 iPos;
layout(location=3) in vec4 iQuat;
layout(location=4) in float iScale;
layout(location=5) in vec4 iParams;
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform int uInstanced;
out vec3 vLocal;
out vec3 vWorld;
out vec3 vNormal;
flat out uint vPacked;
out vec4 vIParams;
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 dirNormal(uint d) {
  if (d == 0u) return vec3(1.0, 0.0, 0.0);
  if (d == 1u) return vec3(-1.0, 0.0, 0.0);
  if (d == 2u) return vec3(0.0, 1.0, 0.0);
  if (d == 3u) return vec3(0.0, -1.0, 0.0);
  if (d == 4u) return vec3(0.0, 0.0, 1.0);
  return vec3(0.0, 0.0, -1.0);
}
void main() {
  vec3 pos = aPos;
  vec3 nrm = dirNormal(aPacked & 7u);
  vIParams = vec4(0.0, 1.0, 1.0, 1.0);
  if (uInstanced == 1) {
    pos = qrot(iQuat, aPos * iScale) + iPos;
    nrm = qrot(iQuat, nrm);
    vIParams = iParams;
  } else {
    pos = (uModel * vec4(aPos, 1.0)).xyz;
    nrm = mat3(uModel) * nrm;
  }
  vLocal = aPos;
  vWorld = pos;
  vNormal = nrm;
  vPacked = aPacked;
  gl_Position = uViewProj * vec4(pos, 1.0);
}`;

export const VOXEL_FS = `#version 300 es
precision highp float;
in vec3 vLocal;
in vec3 vWorld;
in vec3 vNormal;
flat in uint vPacked;
in vec4 vIParams;
out vec4 outColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbColor;
uniform vec3 uRimDir;
uniform vec3 uRimColor;
uniform vec3 uCamPos;
uniform vec4 uMatColor[32];
uniform vec4 uMatEmis[32];
uniform vec4 uMatParams[32];
uniform vec4 uPLPos[12];
uniform vec4 uPLColor[12];
uniform int uPLCount;
uniform float uTime;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uEmisBoost;
uniform float uPattern;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
void main() {
  uint mat = (vPacked >> 3u) & 255u;
  uint flags = (vPacked >> 11u) & 255u;
  vec4 mc = uMatColor[mat];
  vec4 me = uMatEmis[mat];
  vec4 mp = uMatParams[mat];
  float indoor = mp.y;
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);

  // --- voxel cell pattern (same lattice everywhere) ---
  vec3 cell = floor(vLocal);
  float h = hash13(cell);
  float fw = max(fwidth(vLocal.x), max(fwidth(vLocal.y), fwidth(vLocal.z)));
  float patFade = clamp(1.0 - fw * 1.6, 0.0, 1.0) * uPattern;
  float variation = mix(1.0, 0.90 + 0.20 * h, patFade);
  vec3 d3 = min(fract(vLocal), 1.0 - fract(vLocal));
  vec3 an = abs(N);
  if (an.x > 0.5) d3.x = 1.0; else if (an.y > 0.5) d3.y = 1.0; else d3.z = 1.0;
  float bd = min(d3.x, min(d3.y, d3.z));
  float aa = fwidth(bd);
  float line = (1.0 - smoothstep(0.0, aa * 1.5 + 0.015, bd)) * clamp(1.0 - aa * 2.5, 0.0, 1.0) * patFade;

  // --- lighting ---
  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 sun = uSunColor * ndl * mix(1.0, 0.08, indoor);
  vec3 amb = uAmbColor * (0.65 + 0.35 * N.y) * mix(1.0, 0.7, indoor);
  vec3 pl = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    if (i >= uPLCount) break;
    vec3 d = uPLPos[i].xyz - vWorld;
    float dist2 = dot(d, d);
    float att = 1.0 / (1.0 + dist2 / (uPLPos[i].w * uPLPos[i].w));
    float ndl2 = max(dot(N, d * inversesqrt(max(dist2, 0.0001))), 0.0);
    pl += uPLColor[i].rgb * uPLColor[i].a * att * (0.3 + 0.7 * ndl2);
  }
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), mp.x) * me.a * ndl * mix(1.0, 0.1, indoor);
  vec3 albedo = mc.rgb * variation * vIParams.yzw;
  albedo *= 1.0 - 0.28 * line;
  vec3 col = albedo * (sun + amb + pl);
  col += uSunColor * spec * mix(1.0, 0.12, indoor);
  // rim light: separates the hull silhouette from deep space (warship readability)
  float rimF = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float rimL = max(dot(N, uRimDir), 0.0);
  col += uRimColor * rimF * (0.25 + 0.75 * rimL) * mix(1.0, 0.25, indoor);
  // emissive
  float emis = mc.a * uEmisBoost * (1.0 + vIParams.x);
  col += me.rgb * emis * (0.85 + 0.3 * h) * mix(1.0, 1.0, indoor);
  // hot fracture faces (flag bit 2): glow fades with per-instance heat
  if ((flags & 4u) != 0u) {
    col += vec3(1.0, 0.22, 0.04) * vIParams.x * (1.4 + 0.8 * h);
  }
  // fog into deep space
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  col = mix(col, uFogColor, clamp(fog, 0.0, 0.92));
  outColor = vec4(col, 1.0);
}`;

// ---------------- additive billboards (glows, streaks, particles, lines) ----------------
export const BILLBOARD_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUV;
layout(location=2) in vec4 aColor;
layout(location=3) in float aMode;
uniform mat4 uViewProj;
out vec2 vUV;
out vec4 vColor;
out vec3 vWorld;
flat out int vMode;
void main() {
  vUV = aUV; vColor = aColor; vWorld = aPos; vMode = int(aMode + 0.5);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;
export const BILLBOARD_FS = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
in vec3 vWorld;
flat in int vMode;
out vec4 outColor;
uniform vec3 uCamPos;
uniform float uFogDensity;
void main() {
  float a;
  if (vMode == 2) {
    float across = abs(vUV.y);
    a = pow(max(1.0 - across, 0.0), 1.8) * pow(max(1.0 - abs(vUV.x), 0.0), 0.6);
  } else if (vMode == 1) {
    float r = length(vUV);
    a = 1.0 - smoothstep(0.25, 1.0, r);
  } else if (vMode == 3) {
    float r = length(vUV);
    a = smoothstep(0.45, 0.72, r) * (1.0 - smoothstep(0.82, 1.0, r));
  } else if (vMode == 4) {
    float r = length(vUV);
    a = pow(max(1.0 - r, 0.0), 3.0) + pow(max(1.0 - abs(vUV.x) * 6.0, 0.0), 3.0) * pow(max(1.0 - abs(vUV.y), 0.0), 3.0) * 0.6 + pow(max(1.0 - abs(vUV.y) * 6.0, 0.0), 3.0) * pow(max(1.0 - abs(vUV.x), 0.0), 3.0) * 0.6;
  } else if (vMode == 6) {
    // ribbon: soft across-falloff, no along-fade (continuous trails/beams)
    float across = abs(vUV.y);
    a = pow(max(1.0 - across, 0.0), 1.6);
  } else {
    float r = length(vUV);
    a = pow(max(1.0 - r, 0.0), 2.0);
  }
  a *= vColor.a;
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  a *= 1.0 - fog * 0.85;
  outColor = vec4(vColor.rgb * a, a);
}`;

// ---------------- beam (unit cylinder along +Z) ----------------
export const BEAM_VS = `#version 300 es
layout(location=0) in vec3 aPos; // x,y in [-1,1] circle, z in [0,1]
uniform mat4 uViewProj;
uniform vec3 uStart, uEnd;
uniform float uRadius;
uniform vec3 uRight, uUp;
out vec3 vLocal;
out vec3 vWorld;
void main() {
  vec3 dir = uEnd - uStart;
  float len = length(dir);
  vec3 w = uStart + dir * aPos.z + (uRight * aPos.x + uUp * aPos.y) * uRadius;
  vLocal = aPos;
  vWorld = w;
  gl_Position = uViewProj * vec4(w, 1.0);
}`;
export const BEAM_FS = `#version 300 es
precision highp float;
in vec3 vLocal;
in vec3 vWorld;
out vec4 outColor;
uniform vec3 uColorCore;
uniform vec3 uColorGlow;
uniform float uTime, uIntensity, uFlow, uSeed;
uniform vec3 uCamPos;
uniform float uFogDensity;
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float vnoise1(float x) {
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash11(i), hash11(i + 1.0), f);
}
void main() {
  // volumetric look: brightness peaks where the view ray passes through the
  // cylinder axis (normal facing camera), fades at the silhouette
  vec3 nrm = normalize(vec3(vLocal.xy, 0.0001));
  vec3 V = normalize(uCamPos - vWorld);
  float ndv = abs(dot(nrm, V));
  float core = pow(ndv, 6.0);
  float glow = pow(ndv, 1.6);
  float z = vLocal.z;
  float flow = vnoise1(z * 14.0 - uTime * uFlow + uSeed) * 0.6 + vnoise1(z * 31.0 - uTime * uFlow * 1.7 + uSeed * 3.0) * 0.4;
  float pulse = 0.85 + 0.15 * sin(uTime * 22.0 + z * 8.0 + uSeed);
  float endFade = smoothstep(0.0, 0.06, z) * (1.0 - smoothstep(0.90, 1.0, z));
  float edgeSoft = smoothstep(0.0, 0.30, ndv);
  float a = (core * 1.8 + glow * 0.5) * (0.35 + 1.1 * flow) * pulse * uIntensity * endFade * edgeSoft;
  vec3 col = mix(uColorGlow, uColorCore, core);
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  a *= 1.0 - fog * 0.85;
  outColor = vec4(col * a, a);
}`;

// ---------------- shield (unit sphere, instanced) ----------------
export const SHIELD_VS = `#version 300 es
layout(location=0) in vec3 aPos; // unit sphere
layout(location=1) in vec3 iCenter;
layout(location=2) in vec3 iRadii;
layout(location=3) in vec4 iParams; // actTime, intensity, seed, waveSpeed
uniform mat4 uViewProj;
uniform float uTime;
out vec3 vLocal;
out vec3 vWorld;
out vec3 vNormal;
out vec4 vParams;
void main() {
  float age = uTime - iParams.x;
  // spec 2.9: light arcs first hug the hull, then expand outward into a full bubble
  float expand = mix(0.78, 1.0, smoothstep(0.0, 0.7, age));
  vec3 w = iCenter + aPos * iRadii * expand;
  vLocal = aPos;
  vWorld = w;
  vNormal = normalize(aPos / (iRadii * iRadii));
  vParams = iParams;
  gl_Position = uViewProj * vec4(w, 1.0);
}`;
export const SHIELD_FS = `#version 300 es
precision highp float;
in vec3 vLocal;
in vec3 vWorld;
in vec3 vNormal;
in vec4 vParams;
out vec4 outColor;
uniform vec3 uCamPos;
uniform float uTime, uFogDensity;
void main() {
  float age = uTime - vParams.x;
  if (age < 0.0 || vParams.y <= 0.001) discard;
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  float fres = pow(1.0 - abs(dot(N, V)), 4.0);
  vec3 lp = vLocal;
  float t = uTime + vParams.z * 10.0;
  // flowing chevron lines toward the bow (-z)
  float flow = sin(lp.z * 16.0 + t * 2.2 + sin(lp.x * 4.0 + t * 0.9) * 1.6 + sin(lp.y * 5.0 - t * 0.7) * 1.2);
  float lines = smoothstep(0.55, 1.0, flow);
  float flow2 = sin(lp.z * 34.0 - t * 3.4 + lp.y * 6.0);
  lines += smoothstep(0.85, 1.0, flow2) * 0.5;
  // activation wave bow -> stern
  float front = -1.15 + age * vParams.w;
  float wave = exp(-pow((lp.z - front) * 5.0, 2.0)) * smoothstep(0.0, 0.15, age);
  float base = smoothstep(0.0, 0.35, age) * vParams.y;
  float a = (fres * 0.30 + lines * 0.26 + 0.015) * base + wave * 1.3;
  vec3 col = mix(vec3(0.30, 0.75, 1.0), vec3(0.85, 0.95, 1.0), clamp(wave * 1.4, 0.0, 1.0));
  col += vec3(0.2, 0.5, 0.8) * lines * 0.4;
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  a *= 1.0 - fog * 0.85;
  outColor = vec4(col * a, a);
}`;

// ---------------- engine trail (unit cylinder z in [0,1], instanced) ----------------
export const TRAIL_VS = `#version 300 es
layout(location=0) in vec3 aPos; // circle xy, z in [0,1]
layout(location=1) in vec3 iPos;
layout(location=2) in vec4 iQuat;
layout(location=3) in vec4 iParams; // radius, length, intensity, seed
uniform mat4 uViewProj;
out vec3 vLocal;
out vec3 vWorld;
out vec4 vParams;
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  float z = aPos.z;
  float taper = 1.0 - 0.55 * z;
  vec3 lp = vec3(aPos.xy * iParams.x * taper, z * iParams.y);
  vec3 w = iPos + qrot(iQuat, lp);
  vLocal = vec3(aPos.xy, z);
  vWorld = w;
  vParams = iParams;
  gl_Position = uViewProj * vec4(w, 1.0);
}`;
export const TRAIL_FS = `#version 300 es
precision highp float;
in vec3 vLocal;
in vec3 vWorld;
in vec4 vParams;
out vec4 outColor;
uniform float uTime, uFogDensity;
uniform vec3 uCamPos;
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float vnoise1(float x) {
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash11(i), hash11(i + 1.0), f);
}
void main() {
  float z = vLocal.z;
  vec3 nrm = normalize(vec3(vLocal.xy, 0.0001));
  vec3 V = normalize(uCamPos - vWorld);
  float ndv = abs(dot(nrm, V));
  float core = pow(ndv, 4.0);
  float flow = vnoise1(z * 2.5 - uTime * 3.0 + vParams.w * 20.0) * 0.55 + vnoise1(z * 6.0 - uTime * 5.5 + vParams.w * 7.0) * 0.45;
  float fade = pow(max(1.0 - z, 0.0), 3.0) * smoothstep(0.0, 0.04, z);
  float flick = 0.8 + 0.2 * sin(uTime * 30.0 + vParams.w * 50.0 + z * 10.0);
  float a = (core * 1.2 + 0.15) * fade * (0.25 + 1.3 * flow * flow) * flick * vParams.z;
  // looking straight into the nozzle is blinding — attenuate end-on view
  a *= mix(1.0, 0.30, ndv * ndv);
  vec3 col = mix(vec3(1.0, 0.30, 0.08), vec3(1.0, 0.82, 0.55), core);
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  a *= 1.0 - fog * 0.85;
  outColor = vec4(col * a, a);
}`;

// ---------------- post ----------------
export const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 outColor;
uniform sampler2D uTex;
uniform float uThreshold, uKnee;
void main() {
  vec3 c = texture(uTex, vUV).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float f = smoothstep(uThreshold, uThreshold + uKnee, l);
  outColor = vec4(c * f, 1.0);
}`;
export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  vec3 c = texture(uTex, vUV).rgb * 0.227027;
  c += texture(uTex, vUV + uDir * 1.3846).rgb * 0.316216;
  c += texture(uTex, vUV - uDir * 1.3846).rgb * 0.316216;
  c += texture(uTex, vUV + uDir * 3.2308).rgb * 0.070270;
  c += texture(uTex, vUV - uDir * 3.2308).rgb * 0.070270;
  outColor = vec4(c, 1.0);
}`;
export const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 outColor;
uniform sampler2D uScene, uBloom1, uBloom2;
uniform float uBloomStrength, uExposure, uTime;
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec3 c = texture(uScene, vUV).rgb;
  c += texture(uBloom1, vUV).rgb * uBloomStrength;
  c += texture(uBloom2, vUV).rgb * uBloomStrength * 0.85;
  c *= uExposure;
  c = aces(c);
  c = pow(c, vec3(1.0 / 2.2));
  // subtle dither against banding
  c += (hash12(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5) / 255.0;
  outColor = vec4(c, 1.0);
}`;
