// 三渲二材质系统：自定义卡通着色器（阶梯光、阴影、云影、水下色、湿润高光、阵风摆动）
import * as THREE from 'three';

export const WATER_Y = -1.1;

/** 全局共享 uniform（所有材质引用同一对象） */
export const U = {
  uTime: { value: 0 },
  uWaterY: { value: WATER_Y },
  uWaterTint: { value: new THREE.Color(0.50, 0.86, 0.84) },
  uCloudTex: { value: null },
  uCloud: { value: new THREE.Vector3(0, 0, 0) },        // xy 偏移, z 环境云影强度
  uBand: { value: new THREE.Vector4(0.8, 0.6, -100, 0) }, // xy 方向, z 位置, w 强度
  uSunDirW: { value: new THREE.Vector3(-0.657, 0.669, 0.345) },
  uDim: { value: 1 },
  uFogColor: { value: new THREE.Color(0.90, 0.96, 0.97) },
  uFog: { value: new THREE.Vector3(42, 165, 0.6) },    // near, far, max
  uSkyColor: { value: new THREE.Color(0.93, 0.97, 0.98) },
  uGust: { value: new THREE.Vector4(0.8, 0.6, 4.5, 0) }, // xy 风向, z 速度
  uGustT: { value: -100 },
  uWindDir: { value: new THREE.Vector2(0.8, 0.6) },
  uReflGround: { value: null },
  uReflGroundM: { value: new THREE.Matrix4() },
};

export const GLSL_CLOUD = /* glsl */`
uniform sampler2D uCloudTex; uniform vec3 uCloud; uniform vec4 uBand; uniform vec3 uSunDirW; uniform float uDim;
float cloudCover(vec3 wp){
  vec2 p = wp.xz - wp.y * uSunDirW.xz / max(uSunDirW.y, 0.25);
  float n = texture2D(uCloudTex, p * 0.0105 + uCloud.xy).r;
  float a = smoothstep(0.615, 0.64, n) * uCloud.z;
  float d = dot(p, uBand.xy) - uBand.z + (n - 0.5) * 18.0;
  float band = smoothstep(-13.0, -12.0, d) * (1.0 - smoothstep(12.0, 13.0, d)) * uBand.w;
  return max(a, band);
}
float cloudShade(vec3 wp){ return (1.0 - cloudCover(wp) * 0.8) * uDim; }
`;
export const GLSL_WIND = /* glsl */`
uniform vec4 uGust; uniform float uGustT; uniform vec2 uWindDir;
float gustAt(vec3 wp){
  float x = uGustT - (dot(wp.xz, uGust.xy) + 30.0) / uGust.z;
  return smoothstep(0.0, 0.7, x) * (1.0 - smoothstep(3.2, 9.0, x));
}
`;
/** JS 版阵风函数（与着色器一致） */
export function gustAt(x, z, gustT, speed = 4.5, dx = 0.8, dz = 0.6) {
  const t = gustT - (x * dx + z * dz + 30) / speed;
  const a = Math.min(1, Math.max(0, t / 0.7)), b = Math.min(1, Math.max(0, (t - 3.2) / 5.8));
  return a * a * (3 - 2 * a) * (1 - b * b * (3 - 2 * b));
}

const TOON_VS = /* glsl */`
#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vWorldPos; varying vec3 vNormal; varying vec3 vViewPosition; varying vec2 vUv;
#if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
varying vec3 vColor;
#endif
uniform float uTime;
${GLSL_WIND}
#if defined(USE_SWAY) || defined(USE_WIGGLE)
attribute float aSway;
#endif
#ifdef USE_SWAY
uniform vec4 uSway; uniform vec4 uSway2; uniform vec3 uSwayDir;
#endif
void main(){
  vUv = uv;
  #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
  vColor = vec3(1.0);
  #endif
  #ifdef USE_COLOR
  vColor = color;
  #endif
  #ifdef USE_INSTANCING_COLOR
  vColor *= instanceColor;
  #endif
  vec3 objectNormal = normal;
  vec4 wp = vec4(position, 1.0);
  #ifdef USE_WIGGLE
    float wph = uTime * 13.0 + position.x * 8.0;
    #ifdef USE_INSTANCING
    wph += instanceMatrix[3].x * 2.7 + instanceMatrix[3].z * 1.9;
    #endif
    wp.z += sin(wph) * 0.045 * aSway;
    wp.y += cos(wph * 0.5) * 0.012 * aSway;
  #endif
  #ifdef USE_INSTANCING
    mat3 im = mat3(instanceMatrix);
    objectNormal /= vec3(dot(im[0],im[0]), dot(im[1],im[1]), dot(im[2],im[2]));
    objectNormal = im * objectNormal;
    wp = instanceMatrix * wp;
  #endif
  vec3 transformedNormal = normalize(normalMatrix * objectNormal);
  vNormal = transformedNormal;
  wp = modelMatrix * wp;
  #ifdef USE_SWAY
    float g = gustAt(wp.xyz);
    float ph = uTime * uSway.y + dot(wp.xz, vec2(0.31, 0.47)) * uSway.z;
    float osc = sin(ph) * 0.55 + sin(ph * 2.17 + 1.3) * 0.3 + sin(ph * 5.3 + 0.7) * 0.15 * uSway2.z;
    float w = osc * (uSway2.x + uSway2.y * g) * uSway.x * aSway;
    wp.xyz += uSwayDir * w;
    wp.xz += uWindDir * (g * uSway.x * aSway * 1.3);
    wp.y += abs(w) * uSway2.z * 0.25;
  #endif
  vWorldPos = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  vViewPosition = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  vec4 worldPosition = wp;
  #include <shadowmap_vertex>
}
`;

const TOON_FS = /* glsl */`
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
varying vec3 vWorldPos; varying vec3 vNormal; varying vec3 vViewPosition; varying vec2 vUv;
#if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
varying vec3 vColor;
#endif
uniform vec3 diffuse; uniform float opacity; uniform vec3 emissive; uniform vec3 uSpecColor;
uniform float uSpecI; uniform float uSpecT; uniform float uShin; uniform float uSheen; uniform vec3 uRamp;
uniform vec3 uFogColor; uniform vec3 uFog; uniform vec3 uSkyColor; uniform float uWaterY; uniform vec3 uWaterTint; uniform float uTime;
#ifdef USE_MAP
uniform sampler2D map;
#endif
#ifdef USE_EMISSIVEMAP
uniform sampler2D emissiveMap; uniform float uEmissiveK;
#endif
#ifdef USE_STAIN
uniform sampler2D uStainMap; uniform sampler2D uWetMap; uniform vec4 uStainRect;
#endif
#ifdef USE_GROUNDREFL
uniform sampler2D uReflGround; uniform mat4 uReflGroundM;
#endif
${GLSL_CLOUD}
float toonRamp(float ndl){
  float w = fwidth(ndl) * 0.8 + 0.003;
  float a = smoothstep(0.02 - w, 0.02 + w, ndl);
  float b = smoothstep(uRamp.z - w, uRamp.z + w, ndl);
  return a * uRamp.x + b * (uRamp.y - uRamp.x);
}
void main(){
  vec3 N = normalize(vNormal);
  #ifdef FLAT_SHADED
    N = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  #endif
  #ifdef DOUBLE_SIDED
    N *= gl_FrontFacing ? 1.0 : -1.0;
  #endif
  vec3 V = normalize(vViewPosition);
  vec3 albedo = diffuse;
  #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
  albedo *= vColor;
  #endif
  float alpha = opacity;
  #ifdef USE_MAP
  vec4 tex = texture2D(map, vUv);
  albedo *= tex.rgb;
  #ifdef USE_ALPHATEST
    if (tex.a < 0.5) discard;
  #endif
  #endif
  #ifdef USE_STAIN
  vec2 suv = (vWorldPos.xz - uStainRect.xy) * uStainRect.zw;
  albedo *= texture2D(uStainMap, suv).rgb;
  float wetness = texture2D(uWetMap, suv).r;
  #endif
  vec3 L = vec3(0.0, 1.0, 0.0);
  vec3 direct = vec3(0.0);
  float sh = 1.0;
  #if NUM_DIR_LIGHTS > 0
    L = directionalLights[0].direction;
    direct = directionalLights[0].color;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      if (receiveShadow) {
        DirectionalLightShadow dls = directionalLightShadows[0];
        sh = getShadow(directionalShadowMap[0], dls.shadowMapSize, dls.shadowIntensity, dls.shadowBias, dls.shadowRadius, vDirectionalShadowCoord[0]);
        sh = smoothstep(0.32, 0.68, sh);
      }
    #endif
  #endif
  float cs = cloudShade(vWorldPos);
  direct *= sh * cs;
  float ndl = dot(N, L);
  float ramp = toonRamp(ndl);
  vec3 indirect = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    indirect += getHemisphereLightIrradiance(hemisphereLights[0], N);
  #endif
  vec3 col = albedo * (direct * ramp + indirect);
  // 卡通高光
  if (uSpecI > 0.0) {
    vec3 H = normalize(L + V);
    float sp = pow(max(dot(N, H), 0.0), uShin);
    float w = fwidth(sp) + 0.002;
    float spec = smoothstep(uSpecT - w, uSpecT + w, sp) * step(0.0, ndl);
    col += uSpecColor * (spec * uSpecI * sh * cs);
  }
  // 湿润表面的天光反射
  if (uSheen > 0.0) {
    float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    col = mix(col, uSkyColor, clamp(uSheen * fr * (0.4 + 0.6 * cs), 0.0, 0.8));
  }
  #ifdef USE_GROUNDREFL
  {
    vec4 rc = uReflGroundM * vec4(vWorldPos, 1.0);
    vec3 rf = texture2D(uReflGround, rc.xy / rc.w).rgb;
    rf = floor(rf * 7.0 + 0.5) / 7.0;
    float fr = pow(1.0 - max(dot(N, V), 0.0), 2.2);
    float wet = wetness;
    float k = clamp(fr * 0.75 + 0.05, 0.0, 0.7) * wet * (0.45 + 0.55 * cs);
    col = mix(col, rf, k);
    col = mix(col, col * vec3(0.80, 0.86, 0.90), wet * 0.5 * (1.0 - k));
  }
  #endif
  // 水下：越深越偏青绿
  if (vWorldPos.y < uWaterY) {
    float d = uWaterY - vWorldPos.y;
    col = mix(col, col * uWaterTint, clamp(d * 0.2, 0.0, 0.78));
  }
  #ifdef USE_EMISSIVEMAP
  // 自发光贴图：只叠加贴图内容（不再额外加一份纯色，否则整块发白）
  col += texture2D(emissiveMap, vUv).rgb * emissive * uEmissiveK;
  #else
  col += emissive;
  #endif
  float fd = length(vViewPosition);
  col = mix(col, uFogColor, smoothstep(uFog.x, uFog.y, fd) * uFog.z);
  gl_FragColor = vec4(col, alpha);
}
`;

const NORMAL_FS = /* glsl */`
varying vec3 vNormal; varying vec3 vViewPosition;
uniform float uEdge;
void main(){
  vec3 N = normalize(vNormal);
  #ifdef FLAT_SHADED
    N = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  #endif
  #ifdef DOUBLE_SIDED
    N *= gl_FrontFacing ? 1.0 : -1.0;
  #endif
  gl_FragColor = vec4(N * 0.5 + 0.5, uEdge);
}
`;
const DEPTH_FS = /* glsl */`
#include <common>
#include <packing>
varying vec2 vUv;
#ifdef USE_ALPHATEST
uniform sampler2D map;
#endif
void main(){
  #ifdef USE_ALPHATEST
  if (texture2D(map, vUv).a < 0.5) discard;
  #endif
  gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
}
`;

/** 所有参与描边通道的网格（法线通道时临时替换材质） */
export const MESHES = [];
export function register(mesh) { MESHES.push(mesh); return mesh; }

const DEFAULT_NV = new THREE.ShaderMaterial({
  uniforms: { uEdge: { value: 1 } }, vertexShader: TOON_VS, fragmentShader: NORMAL_FS,
});
DEFAULT_NV.userData.isNV = true;

/**
 * 卡通材质
 * opts: color, map, vertexColors, emissive, emissiveMap, spec, specT, shin, specColor, sheen,
 *       side, transparent, opacity, alphaTest, flatShading, sway:{amp,freq,phase,dir,osc,gustOsc,lift,lean},
 *       stain:{map,rect}, groundRefl, edge, ramp:[mid, light, threshold]
 */
export function toon(opts = {}) {
  const o = {
    color: 0xffffff, map: null, vertexColors: false, emissive: 0x000000, emissiveMap: null, emissiveK: 1,
    spec: 0, specT: 0.5, shin: 40, specColor: 0xfff1cc, sheen: 0,
    side: THREE.FrontSide, transparent: false, opacity: 1, alphaTest: false, flatShading: false,
    sway: null, wiggle: false, stain: null, groundRefl: false, edge: 1, ramp: [0.72, 1.0, 0.42], depthWrite: true, noShadow: false,
    ...opts,
  };
  const defines = {};
  if (o.map) defines.USE_MAP = '';
  if (o.emissiveMap) defines.USE_EMISSIVEMAP = '';
  if (o.alphaTest) defines.USE_ALPHATEST = '';
  if (o.stain) defines.USE_STAIN = '';
  if (o.groundRefl) defines.USE_GROUNDREFL = '';
  if (o.sway) defines.USE_SWAY = '';
  if (o.wiggle) defines.USE_WIGGLE = '';
  if (o.side === THREE.DoubleSide) defines.DOUBLE_SIDED = '';
  if (o.flatShading) defines.FLAT_SHADED = '';
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, {
    diffuse: { value: new THREE.Color(o.color) }, opacity: { value: o.opacity }, emissive: { value: new THREE.Color(o.emissive) },
    uSpecColor: { value: new THREE.Color(o.specColor) }, uSpecI: { value: o.spec }, uSpecT: { value: o.specT }, uShin: { value: o.shin },
    uSheen: { value: o.sheen }, uRamp: { value: new THREE.Vector3(o.ramp[0], o.ramp[1], o.ramp[2]) }, uEdge: { value: o.edge },
  }]);
  for (const k of ['uTime', 'uWaterY', 'uWaterTint', 'uCloudTex', 'uCloud', 'uBand', 'uSunDirW', 'uDim', 'uFogColor', 'uFog', 'uSkyColor', 'uGust', 'uGustT', 'uWindDir']) uniforms[k] = U[k];
  if (o.map) uniforms.map = { value: o.map };
  if (o.emissiveMap) { uniforms.emissiveMap = { value: o.emissiveMap }; uniforms.uEmissiveK = { value: o.emissiveK }; }
  if (o.stain) { uniforms.uStainMap = { value: o.stain.map }; uniforms.uWetMap = { value: o.stain.wet }; uniforms.uStainRect = { value: new THREE.Vector4(...o.stain.rect) }; }
  if (o.groundRefl) { uniforms.uReflGround = U.uReflGround; uniforms.uReflGroundM = U.uReflGroundM; }
  if (o.sway) {
    const s = o.sway;
    uniforms.uSway = { value: new THREE.Vector4(s.amp ?? 0.1, s.freq ?? 1.5, s.phase ?? 0.8, 0) };
    uniforms.uSway2 = { value: new THREE.Vector4(s.osc ?? 0.3, s.gustOsc ?? 1.7, s.lift ?? 0, s.lean ?? 1.3) };
    uniforms.uSwayDir = { value: new THREE.Vector3(...(s.dir || [0.8, 0, 0.6])) };
  }
  const mat = new THREE.ShaderMaterial({
    uniforms, defines, vertexShader: TOON_VS, fragmentShader: TOON_FS, lights: true,
    vertexColors: o.vertexColors, side: o.side, transparent: o.transparent, depthWrite: o.depthWrite,
  });
  mat.userData.noShadow = o.noShadow;
  mat.userData.nv = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uGust: U.uGust, uGustT: U.uGustT, uWindDir: U.uWindDir, uEdge: { value: o.edge }, ...(o.sway ? { uSway: uniforms.uSway, uSway2: uniforms.uSway2, uSwayDir: uniforms.uSwayDir } : {}) },
    defines: { ...(o.sway ? { USE_SWAY: '' } : {}), ...(o.side === THREE.DoubleSide ? { DOUBLE_SIDED: '' } : {}), ...(o.flatShading ? { FLAT_SHADED: '' } : {}) },
    vertexShader: TOON_VS, fragmentShader: NORMAL_FS, side: o.side,
  });
  mat.userData.nv.userData.isNV = true;
  if (o.sway || (o.alphaTest && o.map)) {
    const du = { uTime: U.uTime, uGust: U.uGust, uGustT: U.uGustT, uWindDir: U.uWindDir };
    if (o.sway) { du.uSway = uniforms.uSway; du.uSway2 = uniforms.uSway2; du.uSwayDir = uniforms.uSwayDir; }
    const dd = {}; if (o.sway) dd.USE_SWAY = ''; if (o.alphaTest) dd.USE_ALPHATEST = '';
    if (o.alphaTest) du.map = { value: o.map };
    mat.userData.depth = new THREE.ShaderMaterial({ uniforms: du, defines: dd, vertexShader: TOON_VS, fragmentShader: DEPTH_FS, side: o.side });
  }
  return mat;
}

/** 描边通道默认材质 */
export function nvOf(mat) { return (mat && mat.userData && mat.userData.nv) || DEFAULT_NV; }

// 常用共享材质
export const MAT = {};
export function initMaterials() {
  MAT.paint = toon({ vertexColors: true });                         // 通用平涂
  MAT.wet = toon({ vertexColors: true, spec: 0.55, specT: 0.55, shin: 60, sheen: 0.35 }); // 湿润/金属
  MAT.gloss = toon({ vertexColors: true, spec: 0.9, specT: 0.45, shin: 90, sheen: 0.25 }); // 亮漆/玻璃钢
  MAT.matte = toon({ vertexColors: true, spec: 0, sheen: 0 });
  MAT.double = toon({ vertexColors: true, side: THREE.DoubleSide });
  MAT.under = toon({ vertexColors: true });                         // 水下物体
}

/** 卡通玻璃：通透 + 斜向高光条 */
export function glassMat(opts = {}) {
  const o = { color: 0xbfe6ea, opacity: 0.10, glint: 0.22, freq: 0.42, ...opts };
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(o.color) }, uOpacity: { value: o.opacity }, uGlint: { value: o.glint }, uFreq: { value: o.freq },
      uFogColor: U.uFogColor, uFog: U.uFog, uTime: U.uTime,
    },
    vertexShader: /* glsl */`
      varying vec3 vWorldPos; varying vec3 vNormal; varying vec3 vViewPosition;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz; vNormal = normalize(normalMatrix * normal);
        vec4 mv = viewMatrix * wp; vViewPosition = -mv.xyz; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vWorldPos; varying vec3 vNormal; varying vec3 vViewPosition;
      uniform vec3 uColor; uniform float uOpacity; uniform float uGlint; uniform float uFreq; uniform vec3 uFogColor; uniform vec3 uFog;
      void main(){
        vec3 N = normalize(vNormal); if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vViewPosition);
        float fr = pow(1.0 - abs(dot(N, V)), 2.0);
        float d = (vWorldPos.x * 0.55 + vWorldPos.y * 1.0 + vWorldPos.z * 0.45) * uFreq;
        float f = fract(d);
        float gl = step(0.80, f) * step(f, 0.86) + step(0.90, f) * step(f, 0.925) * 0.7;
        vec3 col = mix(uColor, vec3(1.0), clamp(fr * 0.5 + gl, 0.0, 1.0));
        float a = uOpacity + fr * 0.22 + gl * uGlint;
        float fd = length(vViewPosition);
        col = mix(col, uFogColor, smoothstep(uFog.x, uFog.y, fd) * uFog.z);
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  mat.userData.noShadow = true;
  return mat;
}

/** 画布贴图 */
export function ctex(w, h, draw, { repeat = null, srgb = true, aniso = 8, wrap = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat || wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (repeat) t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

/** 字体栈（日文/中文衬线、黑体） */
export const FONT_SERIF = '"Georgia","Times New Roman","Yu Gothic","MS Gothic","Meiryo","Microsoft YaHei",serif';
export const FONT_SANS = '"Yu Gothic","MS Gothic","Meiryo","Microsoft YaHei","Hiragino Sans GB",sans-serif';
export const FONT_MONO = '"Consolas","Courier New",monospace';
