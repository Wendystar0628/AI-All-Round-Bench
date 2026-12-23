// 三渲二主材质（自带阴影、云影、阵风、水下、湿润反光等）
import * as THREE from 'three';
import { NOISE, ENV, SHADOW, RIPPLE, CAUSTIC } from './glsl.js';
import { SUN, WIND, QUAY_Y } from '../config.js';

export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(...SUN) },
  uWind: { value: new THREE.Vector2(...WIND) },
  uGust: { value: new THREE.Vector4(-100, 9, 4, 0) },
  uCloud: { value: new THREE.Vector4(-100, -110, 2.5, 0) },
  uCloudDir: { value: new THREE.Vector2(...WIND) },
  uDark: { value: 0 },
  uRain: { value: 0.65 },
  uShadowMap: { value: null },
  uShadowMatrix: { value: new THREE.Matrix4() },
  uShadowTexel: { value: 1 / 4096 },
  uShadowMapN: { value: null },
  uShadowMatrixN: { value: new THREE.Matrix4() },
  uShadowSpanN: { value: 12 },
  uClipY: { value: -1000 },
  uReflQuay: { value: null },
  uReflQuayMat: { value: new THREE.Matrix4() },
};

export const pickU = (...names) => Object.fromEntries(names.map((n) => [n, U[n]]));

const VERT = /* glsl */ `
attribute vec4 aFx;
attribute vec2 aSway;
varying vec3 vW;
varying vec3 vN;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vFx;
${NOISE}
${ENV}
void main(){
  mat4 M = modelMatrix;
  #ifdef USE_INSTANCING
    M = modelMatrix * instanceMatrix;
  #endif
  vec4 wp = M * vec4(position, 1.0);
  #ifdef SWAY_WIND
    float w = aSway.x;
    if (w > 0.0) {
      float g = gustAt(wp.xz);
      float ph = aSway.y;
      float a = 0.040 * sin(uTime*1.6 + ph + dot(wp.xz, vec2(0.31,0.23))) + 0.016 * sin(uTime*3.3 + ph*2.0 + wp.x);
      float gg = g * (0.17 + 0.08 * sin(uTime*6.6 + ph + wp.x*1.3 + wp.z));
      wp.xz += uWind * w * (a + gg);
      wp.y += w * a * 0.35 - w * gg * 0.22;
    }
  #endif
  #ifdef SWAY_FISH
    {
      vec3 lp = position;
      float ph3 = float(gl_InstanceID) * 2.399;
      lp.z += sin(uTime * 9.5 + ph3 - position.x * 11.0) * aSway.x * 0.075;
      wp = M * vec4(lp, 1.0);
    }
  #endif
  #ifdef SWAY_WATER
    float w2 = aSway.x; float ph2 = aSway.y;
    wp.x += (sin(uTime*1.05 + ph2 + wp.y*2.1) * 0.13 + sin(uTime*0.55 + ph2*3.0) * 0.06) * w2;
    wp.z += cos(uTime*0.85 + ph2*1.7 + wp.y*1.6) * 0.10 * w2;
  #endif
  vW = wp.xyz;
  vN = normalize(mat3(M) * normal);
  vUv = uv;
  vColor = color;
  vFx = aFx;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
layout(location = 0) out highp vec4 oColor;
layout(location = 1) out highp vec4 oNormal;
varying vec3 vW;
varying vec3 vN;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vFx;
uniform float uClipY;
#ifdef USE_TEX
  uniform sampler2D uMap;
#endif
#ifdef GROUND
  uniform sampler2D uGroundTex;
  uniform sampler2D uMaskTex;
  uniform sampler2D uReflQuay;
  uniform mat4 uReflQuayMat;
#endif
${NOISE}
${ENV}
${SHADOW}
${CAUSTIC}
#ifdef GROUND
${RIPPLE}
#endif

void main(){
  if (vW.y < uClipY) discard;
  vec3 base = vColor;
  vec3 N = normalize(vN);
  #ifdef DOUBLE_SIDED
    N *= gl_FrontFacing ? 1.0 : -1.0;
  #endif
  vec3 V = normalize(cameraPosition - vW);
  vec4 fx = vFx;

  #ifdef USE_TEX
    vec4 tex = texture(uMap, vUv);
    if (tex.a < 0.5) discard;
    base *= tex.rgb;
  #endif

  #ifdef ROPE
    // 缆绳的绞纹与浸水变深
    float tw = fract(vUv.x * 9.0 + vUv.y * 3.0);
    base *= mix(0.74, 1.08, smoothstep(0.30, 0.42, tw) - smoothstep(0.86, 0.98, tw));
    float wetLine = 1.0 - smoothstep(0.18, 0.42, vW.y + (vnoise(vW.xz*6.0)-0.5)*0.12);
    base = mix(base, base * vec3(0.46, 0.40, 0.46), wetLine);
    fx.y = max(fx.y, wetLine * 0.6);
  #endif

  #ifdef WALL
    // 潮位线：由上至下 干混凝土 → 湿痕 → 盐渍线 → 藻带 → 水下
    float n1 = vnoise(vec2((vW.x + vW.z) * 1.7, vW.y * 5.0));
    float n2 = vnoise(vec2((vW.x - vW.z) * 5.0, vW.y * 2.0 + 4.0));
    float y = vW.y + (n1 - 0.5) * 0.14 + (n2 - 0.5) * 0.06;
    base = mix(base, base * vec3(0.84, 0.86, 0.87), 1.0 - smoothstep(0.80, 0.84, y));
    float salt = smoothstep(0.52, 0.55, y) * (1.0 - smoothstep(0.60, 0.63, y));
    base = mix(base, vec3(0.90, 0.90, 0.84), salt * 0.7);
    base = mix(base, base * vec3(0.68, 0.72, 0.72), 1.0 - smoothstep(0.40, 0.43, y));
    float algae = 1.0 - smoothstep(0.20, 0.24, y);
    base = mix(base, base * vec3(0.48, 0.60, 0.48), algae);
    base = mix(base, base * vec3(0.66, 0.72, 0.60), (1.0 - smoothstep(-0.06, -0.02, y)) * step(0.45, n2));
    base = mix(base, base * vec3(1.18, 1.10, 0.86), smoothstep(-0.9, -0.86, y) * (1.0 - smoothstep(-0.55, -0.5, y)) * step(0.62, n1) * 0.8);
    // 竖向流水渍
    float streak = smoothstep(0.62, 0.9, vnoise(vec2((vW.x + vW.z) * 9.0, vW.y * 0.7)));
    base = mix(base, base * vec3(0.8, 0.8, 0.78), streak * smoothstep(0.2, 1.2, vW.y) * 0.6);
    fx.y = max(fx.y, (1.0 - smoothstep(0.2, 0.7, y)) * 0.45);
    // 混凝土麻面与色斑
    vec2 wu = vec2(vW.x + vW.z, vW.y);
    base *= 1.0 - smoothstep(0.72, 0.80, vnoise(wu * 25.0)) * 0.11;
    base *= 1.0 + (vnoise(wu * 5.0 + 2.0) - 0.5) * 0.13;
    // 潮间带的藤壶斑：成簇、大小不一，少数带深色开口
    float zone = smoothstep(-0.12, 0.0, y) * (1.0 - smoothstep(0.30, 0.46, y + (vnoise(wu * 8.0) - 0.5) * 0.16));
    float clump = smoothstep(0.55, 0.68, vnoise(wu * 3.1 + 5.0)) * zone;
    vec2 wj = wu + (vec2(vnoise(wu * 17.0), vnoise(wu * 17.0 + 31.0)) - 0.5) * 0.05;
    vec2 cell = floor(wj * 27.0);
    vec2 f = fract(wj * 27.0) - 0.5 + (vec2(hash12(cell), hash12(cell + 7.3)) - 0.5) * 0.5;
    float hr = hash12(cell + 3.1);
    float rr = 0.18 + hr * hr * 0.34;
    float has = step(0.38, hash12(cell + 11.0)) * clump;
    float disc = (1.0 - smoothstep(rr - 0.08, rr, length(f))) * has;
    base = mix(base, mix(vec3(0.74, 0.75, 0.68), vec3(0.93, 0.91, 0.82), hash12(cell + 19.0)), disc);
    base = mix(base, vec3(0.34, 0.36, 0.33), (1.0 - smoothstep(rr * 0.16, rr * 0.34, length(f))) * has * step(0.55, hash12(cell + 23.0)));
  #endif

  float puddle = 0.0;
  float wetAmt = 0.0;
  #ifdef GROUND
    vec2 guv = (vW.xz + 18.0) / 36.0;
    vec3 gtex = texture(uGroundTex, guv).rgb;
    vec4 mask = texture(uMaskTex, guv);
    base = vColor * gtex * vec3(0.825, 0.858, 0.878);
    float up = step(0.9, N.y);
    wetAmt = mask.g * up;
    float pn = mask.r + (vnoise(vW.xz * 7.0) - 0.5) * 0.08;
    puddle = smoothstep(0.48, 0.52, pn) * up;
    // 水泥的粗颗粒与大块潮斑（色块边缘清楚，符合赛璐璐）
    float grain = vnoise(vW.xz * 12.0) - 0.5 + (vnoise(vW.xz * 29.0) - 0.5) * 0.7;
    float damp = smoothstep(0.545, 0.575, fbm2(vW.xz * 0.58 + vec2(3.1, 7.7)) + (vnoise(vW.xz * 3.6) - 0.5) * 0.09);
    float mott = fbm2(vW.xz * 1.9 + 11.0) - 0.5;
    base *= 1.0 + (grain * 0.075 + mott * 0.11) * up;
    base *= mix(vec3(1.0), vec3(0.855, 0.895, 0.920), damp * up);
    wetAmt = max(wetAmt, damp * 0.8 * up);
  #endif

  float ndl = dot(N, uSunDir);
  float sh = ndl > -0.05 ? shadowAt(vW, N) : 0.0;
  float vis = sunVis(vW.xz);
  float band = smoothstep(-0.02, 0.05, ndl) * 0.72 + smoothstep(0.52, 0.58, ndl) * 0.28;
  float L = band * sh;
  vec3 shadowMul = vec3(0.535, 0.695, 0.790);
  float upk = N.y * 0.5 + 0.5;
  shadowMul *= mix(vec3(0.84, 0.95, 0.97), vec3(1.06, 1.055, 1.05), upk);
  vec3 litMul = vec3(1.055, 1.020, 0.955);
  vec3 col = base * mix(shadowMul, litMul, L * vis);
  col *= mix(vec3(0.915, 0.945, 0.975), vec3(1.0), 1.0 - cloudShade(vW.xz));
  col *= mix(vec3(1.0), vec3(0.64, 0.71, 0.85), uDark);

  // 高光
  if (fx.x > 0.0) {
    vec3 H = normalize(uSunDir + V);
    float nh = max(dot(N, H), 0.0);
    float sp = smoothstep(0.48, 0.56, pow(nh, mix(14.0, 110.0, fx.x)));
    col += vec3(1.0, 0.93, 0.76) * sp * fx.x * sh * vis * 0.6;
  }
  // 湿润表面的天光反射
  if (fx.y > 0.0) {
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 R = reflect(-V, N);
    vec3 sky = mix(vec3(0.76, 0.88, 0.90), vec3(0.93, 0.98, 0.99), clamp(R.y * 1.5, 0.0, 1.0));
    sky *= mix(1.0, 0.72, uDark);
    col = mix(col, sky, clamp(fres * fx.y * 0.75, 0.0, 0.55));
  }
  // 朝阳边缘的暖色轮廓光
  float rim = smoothstep(0.60, 0.70, 1.0 - max(dot(N, V), 0.0));
  col += vec3(1.0, 0.84, 0.58) * rim * clamp(ndl * 1.6, 0.0, 1.0) * sh * vis * 0.15;

  #ifdef GROUND
  if (up > 0.5) {
    float fres = pow(1.0 - max(V.y, 0.0), 2.4);
    vec4 rc = uReflQuayMat * vec4(vW, 1.0);
    vec2 ruv = rc.xy / rc.w;
    vec3 skyR = mix(vec3(0.91, 0.97, 0.98), vec3(0.72, 0.87, 0.90), smoothstep(0.45, 0.55, vnoise(vW.xz * vec2(0.5, 0.8) + uTime * 0.03)));
    skyR *= mix(1.0, 0.7, uDark);
    if (puddle > 0.001) {
      vec3 rip = rainRings(vW.xz, 0.55, 3.0, uRain * 0.75);
      vec4 refl = texture(uReflQuay, ruv + rip.yz * 0.006);
      vec3 rcol = mix(skyR, refl.rgb * vec3(0.86, 0.93, 0.96) + vec3(0.03, 0.05, 0.06), refl.a);
      vec3 pc = mix(col * vec3(0.66, 0.74, 0.77), rcol, clamp(0.56 + fres * 0.4, 0.0, 0.95));
      pc += vec3(0.95, 0.98, 0.95) * rip.x * 0.34;
      col = mix(col, pc, puddle);
      // 水洼边缘亮线
      float edge = smoothstep(0.48, 0.52, pn) * (1.0 - smoothstep(0.53, 0.60, pn));
      col = mix(col, vec3(0.93, 0.98, 0.98), edge * 0.35);
    }
    if (puddle < 0.999) {
      // 湿地面：纵向拉长的柔和倒影
      float nz = vnoise(vW.xz * 11.0);
      vec2 j = vec2((nz - 0.5) * 0.006, 0.0);
      vec4 a = texture(uReflQuay, ruv + j);
      vec4 b = texture(uReflQuay, ruv + j + vec2(0.0, 0.012));
      vec4 c = texture(uReflQuay, ruv + j - vec2(0.0, 0.012));
      vec4 d = texture(uReflQuay, ruv + j + vec2(0.0, 0.028));
      vec4 e = texture(uReflQuay, ruv + j - vec2(0.0, 0.026));
      float wsum = (a.a + b.a + c.a + d.a * 0.6 + e.a * 0.6) / 4.2;
      vec3 rsum = (a.rgb * a.a + b.rgb * b.a + c.rgb * c.a + d.rgb * d.a * 0.6 + e.rgb * e.a * 0.6) / max(a.a + b.a + c.a + 0.6 * (d.a + e.a), 0.001);
      vec3 wetR = mix(skyR, rsum, wsum);
      float k = wetAmt * (0.11 + 0.40 * fres) * (1.0 - puddle) * mix(0.45, 1.0, sh);
      col = mix(col, wetR, k);
      // 湿面上的细碎天光
      float hg = hash12(floor(vW.xz * 22.0));
      float gl = step(0.993, hg) * (1.0 - smoothstep(0.16, 0.34, length(fract(vW.xz * 22.0) - 0.5))) * (0.5 + 0.5 * sin(uTime * 2.3 + hg * 800.0));
      col += vec3(1.0, 0.95, 0.8) * gl * wetAmt * vis * sh * 0.3;
    }
  }
  #endif

  // 自发光
  col = mix(col, base * 1.18, clamp(fx.w, 0.0, 1.0));
  if (fx.w > 1.0) col += base * (fx.w - 1.0);

  #ifdef CEILING
    if (N.y < 0.4) {
      // 顶棚全强度；内侧舱壁稍弱、花纹更细
      bool top = N.y < -0.5;
      vec2 cq = top ? vW.xz * 0.85 : vec2(vW.x + vW.z * 0.6, vW.y * 1.5) * 1.9;
      float c = caustic(cq, uTime * 0.8);
      float c2 = caustic(cq.yx * 0.65 + 3.0, uTime * 0.55);
      col += vec3(0.98, 1.0, 0.86) * (c * 0.30 + c2 * 0.16) * (0.35 + 0.65 * vis) * (top ? 1.0 : 0.85);
    }
  #endif

  // 水下：青色衰减与焦散
  if (vW.y < 0.02 && inWater(vW.xz)) {
    float depth = clamp(-vW.y / 3.4, 0.0, 1.0);
    vec3 tint = mix(vec3(0.70, 0.98, 0.96), vec3(0.28, 0.66, 0.74), depth);
    col *= tint;
    col = mix(col, vec3(0.13, 0.42, 0.50), depth * 0.30 + 0.05);
    float c = caustic(vW.xz + vW.y * 0.4, uTime);
    col += vec3(0.62, 0.96, 0.85) * c * max(N.y, 0.0) * (1.0 - depth * 0.6) * 0.30 * vis;
  }

  float mist = mistAt(vW);
  col = mix(col, MIST_COLOR * mix(1.0, 0.75, uDark), mist * 0.34);

  oColor = vec4(col, 1.0);
  oNormal = vec4(N * 0.5 + 0.5, fx.z * (1.0 - mist * 0.6) * (1.0 - puddle * 0.7));
}
`;

const cache = new Map();

export function toonMaterial(o = {}) {
  const key = JSON.stringify({ ...o, map: o.map ? o.map.uuid : 0, groundTex: o.groundTex ? o.groundTex.uuid : 0, maskTex: 0 });
  if (cache.has(key)) return cache.get(key);
  const defines = {};
  if (o.map) defines.USE_TEX = 1;
  if (o.ground) defines.GROUND = 1;
  if (o.wall) defines.WALL = 1;
  if (o.rope) defines.ROPE = 1;
  if (o.ceiling) defines.CEILING = 1;
  if (o.sway === 'wind') defines.SWAY_WIND = 1;
  if (o.sway === 'water') defines.SWAY_WATER = 1;
  if (o.sway === 'fish') defines.SWAY_FISH = 1;
  if (o.double) defines.DOUBLE_SIDED_N = 1;

  const uniforms = pickU(
    'uTime', 'uSunDir', 'uWind', 'uGust', 'uCloud', 'uCloudDir', 'uDark', 'uRain',
    'uShadowMap', 'uShadowMatrix', 'uShadowTexel', 'uShadowMapN', 'uShadowMatrixN', 'uShadowSpanN', 'uClipY'
  );
  if (o.map) uniforms.uMap = { value: o.map };
  if (o.ground) {
    uniforms.uGroundTex = { value: o.groundTex };
    uniforms.uMaskTex = { value: o.maskTex };
    uniforms.uReflQuay = U.uReflQuay;
    uniforms.uReflQuayMat = U.uReflQuayMat;
  }
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms,
    defines,
    vertexColors: true,
    side: o.double ? THREE.DoubleSide : THREE.FrontSide,
  });
  cache.set(key, mat);
  return mat;
}

export { QUAY_Y };
