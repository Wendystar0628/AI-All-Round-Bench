// core.js — shared uniforms, GLSL library, toon material factory
import * as THREE from 'three';

export const LAYER = { MAIN: 0, NOREFL: 1, PUDDLE: 2, SHADOW: 3 };

export function lin(hex) { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); }
export function linRGB(r, g, b) { const c = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace); return new THREE.Vector3(c.r, c.g, c.b); }

// ---------------- shared uniforms ----------------
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(-0.44, 0.74, 0.51).normalize() },
  uSunCol: { value: new THREE.Vector3(0.56, 0.42, 0.27) },
  uAmbSky: { value: new THREE.Vector3(0.50, 0.66, 0.76) },
  uAmbGnd: { value: new THREE.Vector3(0.30, 0.47, 0.57) },
  uFogCol: { value: lin(0xe6f4f3) },
  uFogDensity: { value: 0.0030 },
  uSunVis: { value: 1.0 },
  uCloud: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] },
  uShadowMap: { value: null },
  uShadowMatrix: { value: new THREE.Matrix4() },
  uShadowTexel: { value: 1 / 3072 },
  uShadowBias: { value: 0.035 },
  uWindDir: { value: new THREE.Vector2(-0.5, 0.87).normalize() },
  uWindBase: { value: 0.22 },
  uGust: { value: new THREE.Vector4(-0.5, 0.87, -200, 0) },
  uRain: { value: 0.7 },
  uWaterFog: { value: lin(0x2a9aa0) },
  uWaterFogK: { value: 0.055 },
  uCaustic: { value: 1.0 },
  uSkyRefl: { value: lin(0xdff3f4) },
  uPudRefl: { value: null },
  uPudMatrix: { value: new THREE.Matrix4() },
  uPuddle: { value: [] },
  uWake: { value: [] },
  uBoat: { value: new THREE.Vector4(0, 0, 0, 0) }, // x, z, speed, heading
};

export function sharedUniforms(extra) {
  const u = {};
  for (const k in U) u[k] = U[k];
  if (extra) Object.assign(u, extra);
  return u;
}

// ---------------- GLSL common ----------------
export const GLSL_COMMON = /* glsl */`
#define PI 3.141592653589793
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbSky;
uniform vec3 uAmbGnd;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform float uSunVis;
uniform vec4 uCloud[4];
uniform vec4 uGust;
uniform float uWindBase;
uniform vec2 uWindDir;
uniform float uRain;
uniform vec3 uWaterFog;
uniform float uWaterFogK;
uniform float uCaustic;

float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }
vec3 S(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }

// cloud shadow field (0 = clear, 1 = fully shaded)
float cloudShadow(vec3 wp) {
  vec2 p = wp.xz - uSunDir.xz / max(uSunDir.y, 0.2) * (wp.y - 1.6);
  float s = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 c = uCloud[i];
    float d = length(p - c.xy) / c.z + (vnoise(p * 0.13 + uTime * 0.02) - 0.5) * 0.45;
    s = max(s, c.w * smoothstep(1.0, 0.5, d));
  }
  return s;
}
// gust: returns 0..1 strength at world position
float gustAt(vec3 wp) {
  float along = dot(wp.xz, uGust.xy);
  float d = uGust.z - along;
  return uGust.w * smoothstep(-1.5, 2.0, d) * smoothstep(42.0, 9.0, d);
}
// expanding rain ring in a jittered grid cell
float ripple(vec2 p, float t, float scale, float seed) {
  p *= scale; vec2 cell = floor(p); vec2 f = fract(p) - 0.5;
  float h = hash21(cell + seed);
  float period = 1.1 + h * 1.5;
  float tt = fract(t / period + h * 7.31);
  vec2 c = (hash22(cell + seed + 3.7) - 0.5) * 0.55;
  float d = length(f - c);
  float r = tt * 0.42;
  return smoothstep(0.045, 0.0, abs(d - r)) * (1.0 - tt) * (1.0 - tt);
}
// animated caustic lines (posterized)
float causticPattern(vec2 p, float t) {
  vec2 q = p * 1.15;
  float a = vnoise(q + vec2(t * 0.31, t * 0.19));
  float b = vnoise(q * 1.63 - vec2(t * 0.23, -t * 0.29) + 4.2);
  float c = 1.0 - abs(a - b) * 3.4;
  return smoothstep(0.66, 0.74, c);
}
float shadowPCF(highp sampler2DShadow sm, vec4 sc, float texel, float ndl) {
  vec3 p = sc.xyz / sc.w;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float bias = 0.00035 + 0.0009 * (1.0 - clamp(ndl, 0.0, 1.0));
  // 3x3 taps, written out (a loop around a shadow lookup makes the HLSL compiler warn about gradients)
  float z = p.z - bias, t = texel * 1.25;
  float s = textureLod(sm, vec3(p.xy + vec2(-t, -t), z), 0.0) + textureLod(sm, vec3(p.xy + vec2(0.0, -t), z), 0.0) + textureLod(sm, vec3(p.xy + vec2(t, -t), z), 0.0)
          + textureLod(sm, vec3(p.xy + vec2(-t, 0.0), z), 0.0) + textureLod(sm, vec3(p.xy, z), 0.0) + textureLod(sm, vec3(p.xy + vec2(t, 0.0), z), 0.0)
          + textureLod(sm, vec3(p.xy + vec2(-t, t), z), 0.0) + textureLod(sm, vec3(p.xy + vec2(0.0, t), z), 0.0) + textureLod(sm, vec3(p.xy + vec2(t, t), z), 0.0);
  return s / 9.0;
}
`;

export const GLSL_FOG = /* glsl */`
vec3 applyAirFog(vec3 col, vec3 wp, float amt) {
  float dist = length(cameraPosition - wp);
  float f = 1.0 - exp(-pow(dist * uFogDensity, 1.5));
  return mix(col, uFogCol, clamp(f, 0.0, 1.0) * amt);
}
vec3 applyWaterFog(vec3 col, vec3 wp) {
  float a = min(cameraPosition.y, 0.0), b = min(wp.y, 0.0);
  float path = max(length(cameraPosition - wp) * (a - b) / max(cameraPosition.y - wp.y, 0.001), 0.0);
  col *= exp(-path * vec3(0.11, 0.028, 0.024));
  float f = 1.0 - exp(-path * uWaterFogK);
  vec3 fc = mix(uWaterFog, uWaterFog * 1.5 + 0.04, smoothstep(-4.0, 0.0, wp.y) * 0.6);
  return mix(col, fc, f);
}
`;

// ---------------- toon material ----------------
const TOON_VS = /* glsl */`
varying vec3 vWp; varying vec3 vNw; varying vec3 vLp; varying vec2 vUv; varying vec4 vSc;
#if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
varying vec3 vCol;
#endif
uniform mat4 uShadowMatrix; uniform float uShadowBias;
uniform vec4 uSway;
${GLSL_COMMON}
void main() {
  vec3 pos = position; vec3 nrm = normal;
  vLp = position; vUv = uv;
  #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
    vCol = vec3(1.0);
    #ifdef USE_COLOR
      vCol *= color;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vCol *= instanceColor;
    #endif
  #endif
  #ifdef FISHWIG
    pos.z += sin(uTime * 8.0 + float(gl_InstanceID) * 1.7 + position.x * 12.0) * 0.03 * smoothstep(0.05, -0.15, position.x);
  #endif
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
    m = modelMatrix * instanceMatrix;
  #endif
  vec4 wp = m * vec4(pos, 1.0);
  mat3 nm = mat3(m);
  vec3 nw = normalize(nm * (nrm / vec3(dot(nm[0], nm[0]), dot(nm[1], nm[1]), dot(nm[2], nm[2]))));
  #ifdef WIND
    float wgt = uv.x;
    float g = gustAt(wp.xyz);
    float w = uWindBase + g * 2.4;
    float ph = uTime * uSway.y + uv.y * 6.283 + wp.x * 0.6 + wp.z * 0.8;
    float fl = sin(ph) * 0.6 + sin(ph * 2.3 + 1.3) * 0.4;
    vec3 wd = vec3(uWindDir.x, 0.0, uWindDir.y);
    wp.xyz += wd * (wgt * w * uSway.x * (0.55 + 0.45 * fl));
    wp.y += wgt * w * uSway.x * 0.30 * sin(ph * 1.7 + 0.5);
    wp.xyz += normalize(cross(wd, vec3(0.0, 1.0, 0.0))) * (wgt * w * uSway.x * 0.35 * sin(ph * 0.8 + 2.0));
  #endif
  #ifdef SEAWEED
    float sw = uv.x;
    float ph = uTime * 1.1 + uv.y * 6.283;
    wp.x += sin(ph) * 0.22 * sw * sw + sin(ph * 0.53 + 1.0) * 0.12 * sw;
    wp.z += cos(ph * 0.8 + 0.7) * 0.18 * sw * sw;
  #endif
  vWp = wp.xyz; vNw = nw;
  vSc = uShadowMatrix * vec4(wp.xyz + nw * uShadowBias, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const TOON_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying vec3 vWp; varying vec3 vNw; varying vec3 vLp; varying vec2 vUv; varying vec4 vSc;
#if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
varying vec3 vCol;
#endif
uniform vec3 uColor; uniform float uSpec; uniform float uShin; uniform float uLine; uniform float uFill;
uniform vec3 uEmissive; uniform float uOpacity; uniform float uFogAmt; uniform float uSheen; uniform float uWet;
uniform highp sampler2DShadow uShadowMap; uniform float uShadowTexel;
uniform vec3 uStainCol; uniform float uStainAmt; uniform float uCausticLocal; uniform float uLocalCaustic;
#ifdef HULLPAINT
uniform vec3 uBootCol; uniform vec3 uStripeCol; uniform vec2 uBootY;
#endif
#ifdef USE_MAP
uniform sampler2D map;
#endif
#ifdef EMISSIVE_MAP
uniform sampler2D emissiveMap; uniform float uEmissiveAmt;
#endif
#ifdef GROUND
uniform sampler2D uPudRefl; uniform mat4 uPudMatrix; uniform vec4 uPuddle[NUM_PUDDLES]; uniform vec3 uSkyRefl;
#endif
${GLSL_COMMON}
${GLSL_FOG}
void main() {
  vec3 base = uColor;
  #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
    base *= vCol;
  #endif
  #if defined(USE_MAP) && !defined(NET)
    vec4 tex = texture2D(map, vUv);
    #ifdef ALPHATEST
      if (tex.a < 0.45) discard;
    #endif
    base *= tex.rgb;
  #endif
  vec3 N = normalize(vNw);
  #ifdef DOUBLE_SIDED
    if (!gl_FrontFacing) N = -N;
  #endif
  vec3 V = normalize(cameraPosition - vWp);
  vec3 emi = uEmissive;
  float alpha = uOpacity;
  #ifdef NET
    vec4 nt = texture2D(map, vLp.xy * 3.2 + vLp.z * 3.2);
    base *= mix(vec3(0.6), nt.rgb, nt.a);
    alpha = mix(0.36, 0.97, smoothstep(0.08, 0.4, nt.a)) * uOpacity;
  #endif
  #ifdef GLASS
    float gfr = pow(1.0 - abs(dot(N, V)), 2.4);
    float gs = fract((vWp.x * 0.8 + vWp.z * 0.8 + vWp.y * 1.15) * 0.5);
    float gb = smoothstep(0.0, 0.015, gs - 0.40) * smoothstep(0.0, 0.015, 0.50 - gs) + 0.6 * smoothstep(0.0, 0.012, gs - 0.55) * smoothstep(0.0, 0.012, 0.59 - gs);
    alpha = clamp(uOpacity + gfr * 0.40 + gb * 0.07, 0.0, 1.0);
    emi += vec3(1.0) * (gb * 0.13 + gfr * 0.20);
  #endif
  float specK = uSpec;
  float extraSun = 1.0;

  // subtle painterly wash (posterized)
  #ifdef WASH
    float wn = fbm(vWp.xz * 0.31 + vWp.y * 0.27);
    base *= 1.0 + (step(0.5, wn) - 0.5) * 0.045;
  #endif

  #ifdef HULLPAINT
    if (vLp.y < uBootY.x) base = uBootCol; else if (vLp.y < uBootY.y) base = uStripeCol;
  #endif

  #ifdef STAIN
    float sn = fbm(vLp.xz * 1.6 + vLp.y * 2.1 + 5.0);
    float sn2 = fbm(vec2(vLp.x * 4.5 + vLp.z * 4.5, vLp.y * 1.1) + 9.0);
    float low = smoothstep(0.95, 0.05, vLp.y);
    float rr = smoothstep(0.60, 0.66, sn * 0.72 + sn2 * 0.42 + low * 0.2);
    base = mix(base, uStainCol, rr * uStainAmt);
  #endif

  #ifdef CONCRETE
    float ch = vWp.y;
    float cn = fbm(vec2(vWp.x + vWp.z, vWp.y * 1.3) * 0.8);
    float streak = vnoise(vec2((vWp.x + vWp.z) * 2.6, vWp.y * 0.3));
    base *= mix(0.93, 1.03, step(0.5, cn));
    base = mix(base, base * vec3(0.80, 0.87, 0.89), smoothstep(0.58, 0.72, streak) * 0.55);
    #ifdef TIDE
      float t1 = smoothstep(0.11, 0.0, abs(ch - (0.98 + (cn - 0.5) * 0.3)));
      float t2 = smoothstep(0.08, 0.0, abs(ch - (0.48 + (cn - 0.5) * 0.24)));
      base = mix(base, base * vec3(0.60, 0.72, 0.73), max(t1, t2 * 0.75));
      float damp = smoothstep(1.08, 0.25, ch);
      base = mix(base, base * vec3(0.76, 0.87, 0.88), damp * 0.65);
      float alg = smoothstep(0.36, 0.06, ch) * (0.55 + 0.45 * step(0.5, cn));
      base = mix(base, S(0.20, 0.42, 0.36), alg * 0.8);
    #endif
  #endif

  #ifdef CURB
    float cal = CURB_ALONG + vWp.y * 1.0 + CURB_CROSS * 1.0;
    float cst = step(0.5, fract(cal / 0.72));
    float cwear = fbm(vec2(cal * 1.9, vWp.y * 3.0 + 2.0));
    float cworn = smoothstep(0.50, 0.60, cwear + (1.0 - smoothstep(1.62, 1.86, vWp.y)) * 0.10);
    vec3 cpaint = mix(S(0.12, 0.13, 0.15), S(0.99, 0.80, 0.10), cst);
    cpaint = mix(cpaint, cpaint * 0.82, step(0.62, vnoise(vec2(cal * 9.0, vWp.y * 9.0))) * 0.6);
    base = mix(cpaint, S(0.78, 0.82, 0.81), cworn * 0.9);
  #endif

  #ifdef SECTION
    float sy = vWp.y + (vnoise(vec2((vWp.x + vWp.z) * 0.35, 1.0)) - 0.5) * 0.5;
    float sn = vnoise(vec2((vWp.x + vWp.z) * 2.2, vWp.y * 2.2));
    float sn2 = vnoise(vec2((vWp.x + vWp.z) * 6.0, vWp.y * 6.0));
    vec3 cSlab = base * 1.04;
    vec3 cWall = base * 0.96;
    vec3 cFill = mix(S(0.68, 0.70, 0.66), S(0.61, 0.65, 0.62), step(0.5, sn));
    cFill = mix(cFill, S(0.79, 0.81, 0.77), step(0.84, sn2) * 0.7);
    vec3 cRock = mix(S(0.34, 0.42, 0.45), S(0.28, 0.36, 0.40), step(0.5, sn));
    vec3 sec = cRock;
    sec = mix(sec, cFill, smoothstep(-3.9, -3.7, sy));
    sec = mix(sec, cWall, smoothstep(0.1, 0.2, sy));
    sec = mix(sec, cSlab, smoothstep(1.12, 1.16, sy));
    float jl = smoothstep(0.03, 0.0, abs(sy - 1.14)) + smoothstep(0.03, 0.0, abs(sy - 0.15));
    base = sec * (1.0 - 0.25 * clamp(jl, 0.0, 1.0));
    base *= mix(0.96, 1.02, step(0.5, sn2));
  #endif

  #ifdef STRATA
    // uv.y = depth below the local surface
    float dp = vUv.y + (vnoise(vec2(vUv.x * 0.7, 3.0)) - 0.5) * 0.25;
    float sn = vnoise(vec2(vUv.x * 2.4, vUv.y * 2.4));
    float sn2 = vnoise(vec2(vUv.x * 7.0, vUv.y * 7.0));
    vec3 cTop = uColor * mix(0.92, 1.05, step(0.5, sn));
    vec3 cMid = mix(S(0.72, 0.62, 0.45), S(0.62, 0.53, 0.40), step(0.5, sn));
    cMid = mix(cMid, S(0.84, 0.80, 0.70), step(0.76, sn2) * 0.8);
    vec3 cLow = mix(S(0.42, 0.47, 0.47), S(0.35, 0.41, 0.43), step(0.5, sn));
    vec3 st = cLow;
    st = mix(st, cMid, smoothstep(1.7, 1.5, dp));
    st = mix(st, cTop, smoothstep(0.34, 0.28, dp));
    st = mix(st, S(0.27, 0.34, 0.37), smoothstep(-4.0, -4.3, vWp.y));
    base = st;
  #endif

  #ifdef GROUND
    vec2 gp = vWp.xz;
    float gn1 = fbm(gp * 0.21 + 3.1);
    float gn2 = fbm(gp * 1.25 + 11.7);
    float gn3 = vnoise(gp * 7.0);
    float tone = step(0.47, gn1) * 0.5 + step(0.60, gn2) * 0.5;
    base *= mix(0.925, 1.035, tone);
    #ifndef FLOOR
      base *= vec3(0.93, 0.925, 0.905);
    #endif
    vec2 jg = abs(fract(gp / 4.0 + 0.5) - 0.5) * 4.0;
    float joint = 1.0 - smoothstep(0.03, 0.055, min(jg.x, jg.y));
    base = mix(base, base * vec3(0.60, 0.69, 0.73), joint * 0.85);
    float stn = smoothstep(0.55, 0.59, fbm(gp * 0.43 + 21.0));
    base = mix(base, base * vec3(0.80, 0.88, 0.91), stn * 0.75);
    float pd = 0.0, rim = 0.0;
    for (int i = 0; i < NUM_PUDDLES; i++) {
      vec4 pu = uPuddle[i];
      vec2 d = (gp - pu.xy) / pu.z;
      float r = length(d) + (gn2 - 0.5) * 0.6 + (gn1 - 0.5) * 0.5;
      float m = smoothstep(1.0, 0.86, r) * pu.w;
      rim = max(rim, smoothstep(1.22, 1.0, r) * pu.w);
      pd = max(pd, m);
    }
    rim = clamp(rim - pd, 0.0, 1.0);
    base = mix(base, base * vec3(0.74, 0.85, 0.90), pd);
    base *= 1.0 - 0.20 * rim;
    #ifdef FLOOR
      float rip = 0.0;
    #else
      float rip = ripple(gp, uTime, 2.3, 1.0) + ripple(gp + 5.3, uTime * 1.13, 3.3, 2.0);
      rip *= uRain;
    #endif
  #endif

  // ---- lighting ----
  float ndl = dot(N, uSunDir);
  float ramp = smoothstep(-0.03, 0.05, ndl) * 0.5 + smoothstep(0.36, 0.44, ndl) * 0.5;
  float sh = shadowPCF(uShadowMap, vSc, uShadowTexel, ndl);
  #ifdef NOCLOUD
    float cl = 0.0;
  #else
    float cl = cloudShadow(vWp);
  #endif
  float sunF = ramp * sh * uSunVis * (1.0 - 0.6 * cl);
  float sunOpen = sh * uSunVis * (1.0 - 0.6 * cl);
  vec3 amb = mix(uAmbGnd, uAmbSky, N.y * 0.5 + 0.5);
  #ifdef NOCLOUD
    amb *= vec3(0.80, 0.77, 0.72);
  #endif
  // damp darkening just above the waterline
  float wet = smoothstep(0.32, 0.02, vWp.y) * uWet;
  base *= mix(vec3(1.0), vec3(0.78, 0.88, 0.91), wet);
  vec3 col = base * (amb + uSunCol * sunF + uFill * vec3(1.0, 0.95, 0.86));

  // caustics: light bounced off the water onto undersides / walls near the water
  float cm = causticPattern(vWp.xz * 0.9 + vWp.y * 0.35, uTime);
  float inBase = step(abs(vWp.x), 19.9) * step(abs(vWp.z), 19.9);
  float nearW = smoothstep(3.6, 1.2, vWp.y) * smoothstep(0.05, 0.5, vWp.y) * inBase;
  // vertical faces only below the quay level (no light-bounce patterns on building walls), undersides anywhere
  float facing = max(smoothstep(0.55, -0.25, N.y) * smoothstep(1.9, 1.5, vWp.y), smoothstep(-0.1, -0.5, N.y));
  col += base * vec3(0.75, 0.95, 0.92) * cm * nearW * facing * uCaustic * (0.35 + 0.65 * uSunVis) * 0.42;
  #ifdef CAUSTIC
    float cm2 = causticPattern(vWp.xz * 1.5 + vWp.y * 0.2 + 3.0, uTime * 1.2);
    col += vec3(0.95, 1.0, 0.92) * cm2 * uLocalCaustic * (0.4 + 0.6 * uSunVis) * base;
  #endif

  if (uSpec > 0.0) {
    vec3 H = normalize(V + uSunDir);
    float sp = pow(max(dot(N, H), 0.0), uShin);
    sp = smoothstep(0.42, 0.52, sp);
    col += uSunCol * 2.4 * sp * uSpec * sunOpen;
  }
  if (uSheen > 0.0) {
    float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    col += uAmbSky * fr * uSheen * (0.5 + 0.5 * uSunVis);
  }

  #ifdef GROUND
    float ndv = max(dot(N, V), 0.0);
    vec3 R = reflect(-V, N);
    // sun glint on wet concrete (stepped, broken up by surface roughness)
    float sp = pow(max(dot(R, uSunDir), 0.0), 70.0);
    sp = smoothstep(0.30, 0.42, sp + (gn3 - 0.5) * 0.22);
    col += uSunCol * 2.0 * sp * sunOpen * (1.0 - pd * 0.4);
    // sky sheen at grazing angles
    float sheen = pow(1.0 - ndv, 3.5);
    sheen = smoothstep(0.30, 0.62, sheen + (gn2 - 0.5) * 0.25);
    col = mix(col, uSkyRefl * 0.97, sheen * 0.34 * (1.0 - pd) * (0.55 + 0.45 * uSunVis));
    // puddles
    if (pd > 0.001) {
      vec4 pc = uPudMatrix * vec4(vWp.x, 1.6, vWp.z, 1.0);
      vec2 puv = pc.xy / pc.w + vec2(rip * 0.012, rip * 0.008) + (gn3 - 0.5) * 0.0015;
      vec4 pr = texture2D(uPudRefl, puv);
      vec3 rc = mix(uSkyRefl * vec3(0.52, 0.76, 0.84), pr.rgb * 0.96, pr.a);
      float fr = 0.70 + 0.30 * pow(1.0 - ndv, 3.0);
      vec3 pcol = mix(col * vec3(0.74, 0.87, 0.93), rc, fr);
      pcol += vec3(1.0, 0.97, 0.9) * rip * 0.30 * (0.4 + 0.6 * uSunVis);
      col = mix(col, pcol, pd);
    }
    col += vec3(1.0, 0.98, 0.92) * rip * 0.16 * (1.0 - pd) * (0.4 + 0.6 * uSunVis);
  #endif

  #ifdef EMISSIVE_MAP
    vec4 et = texture2D(emissiveMap, vUv);
    emi += et.rgb * uEmissiveAmt;
  #endif
  col += emi;

  #ifndef DRY
  if (vWp.y < 0.0) {
    // underwater: refracted sunlight caustics + water absorption
    float uc = causticPattern(vWp.xz * 0.75 + 1.7, uTime);
    col += base * uc * 0.55 * exp(vWp.y * 0.22) * (0.3 + 0.7 * uSunVis) * max(N.y * 0.6 + 0.4, 0.0);
    col = applyWaterFog(col, vWp);
  }
  #endif
  col = applyAirFog(col, vWp, uFogAmt);

  gl_FragColor = vec4(col, alpha);
  #ifdef TRANSPARENT
    gNormal = vec4(0.0);
  #else
    gNormal = vec4(N * 0.5 + 0.5, uLine * (vWp.y < 0.0 ? 0.3 : 1.0));
  #endif
}`;

export function toonMat(o = {}) {
  const defines = Object.assign({}, o.defines || {});
  const uniforms = sharedUniforms({
    uColor: { value: o.color !== undefined ? lin(o.color) : new THREE.Vector3(1, 1, 1) },
    uSpec: { value: o.spec ?? 0 },
    uShin: { value: o.shin ?? 60 },
    uLine: { value: o.line ?? 1 },
    uFill: { value: o.fill ?? 0 },
    uEmissive: { value: o.emissive !== undefined ? lin(o.emissive) : new THREE.Vector3(0, 0, 0) },
    uOpacity: { value: o.opacity ?? 1 },
    uFogAmt: { value: o.fog ?? 1 },
    uSheen: { value: o.sheen ?? 0 },
    uWet: { value: o.wet ?? 1 },
    uStainCol: { value: lin(o.stainCol ?? 0xa8623a) },
    uStainAmt: { value: o.stain ?? 0.8 },
    uCausticLocal: { value: o.causticLocal ?? 0 },
    uLocalCaustic: { value: o.localCaustic ?? 0 },
    uSway: { value: new THREE.Vector4(o.swayAmp ?? 0.3, o.swayFreq ?? 2.2, 0, 0) },
    uBootCol: { value: new THREE.Vector3(1, 1, 1) }, uStripeCol: { value: new THREE.Vector3(1, 1, 1) }, uBootY: { value: new THREE.Vector2(0.07, 0.17) },
  });
  if (o.map) { uniforms.map = { value: o.map }; defines.USE_MAP = 1; }
  if (o.emissiveMap) { uniforms.emissiveMap = { value: o.emissiveMap }; defines.EMISSIVE_MAP = 1; uniforms.uEmissiveAmt = { value: o.emissiveAmt ?? 1 }; }
  if (o.transparent) defines.TRANSPARENT = 1;
  if (o.noCloud) defines.NOCLOUD = 1;
  const m = new THREE.ShaderMaterial({
    uniforms, defines,
    vertexShader: TOON_VS, fragmentShader: TOON_FS,
    vertexColors: !!o.vertexColors,
    side: o.side ?? THREE.FrontSide,
    transparent: !!o.transparent,
    depthWrite: o.depthWrite ?? !o.transparent,
    depthTest: o.depthTest ?? true,
  });
  if (o.polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; }
  return m;
}

// unlit material (sky-ish things, glows); writes zero to the normal buffer
export function unlitMat(o = {}) {
  const uniforms = sharedUniforms({
    uColor: { value: o.color !== undefined ? lin(o.color) : new THREE.Vector3(1, 1, 1) },
    uOpacity: { value: o.opacity ?? 1 },
    uFogAmt: { value: o.fog ?? 0 },
    uEmissive: { value: o.emissive !== undefined ? lin(o.emissive) : new THREE.Vector3(0, 0, 0) },
  });
  const defines = Object.assign({}, o.defines || {});
  if (o.map) { uniforms.map = { value: o.map }; defines.USE_MAP = 1; }
  if (o.transparent) defines.TRANSPARENT = 1;
  return new THREE.ShaderMaterial({
    uniforms, defines,
    vertexShader: /* glsl */`
      varying vec3 vWp; varying vec2 vUv; varying vec3 vLp;
      void main() {
        vUv = uv; vLp = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWp = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      layout(location = 1) out highp vec4 gNormal;
      varying vec3 vWp; varying vec2 vUv; varying vec3 vLp;
      uniform vec3 uColor; uniform float uOpacity; uniform float uFogAmt; uniform vec3 uEmissive;
      #ifdef USE_MAP
      uniform sampler2D map;
      #endif
      ${GLSL_COMMON}
      ${GLSL_FOG}
      void main() {
        vec3 col = uColor + uEmissive; float a = uOpacity;
        #ifdef USE_MAP
          vec4 t = texture2D(map, vUv); col *= t.rgb; a *= t.a;
        #endif
        #ifdef FRESNEL
          vec3 N = normalize(cross(dFdx(vWp), dFdy(vWp)));
          vec3 V = normalize(cameraPosition - vWp);
          float fr = pow(1.0 - abs(dot(N, V)), 3.0);
          col += vec3(1.0) * fr * 0.5; a = mix(a, 1.0, fr * 0.6);
        #endif
        col = applyAirFog(col, vWp, uFogAmt);
        gl_FragColor = vec4(col, a);
        gNormal = vec4(0.0);
      }`,
    side: o.side ?? THREE.FrontSide,
    transparent: !!o.transparent,
    depthWrite: o.depthWrite ?? !o.transparent,
    blending: o.blending ?? THREE.NormalBlending,
  });
}
