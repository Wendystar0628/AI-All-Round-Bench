// 全场共用的 uniform 与材质工厂。所有材质引用同一组 uniform 对象，每帧只更新一次。
import * as THREE from '../../vendor/three.module.js';
import { ENV, COMMON, SURFACE, UBER_VS, UBER_FS, DEPTH_FS, LEAF_VS, LEAF_FS, LAMPS, RIPPLES } from './shaders.js';

const V = (value) => ({ value });
export const POND = { x: -0.3, z: 9.6, r: 3.62, R: 3.95, y: -0.05, bottom: -1.12, wd: [0.9397, -0.342], half: 0.33, pull: 1.18, lift: 0.80 };

export const U = {
  uTime: V(0), uSun: V(new THREE.Vector3(-0.30, 0.52, -0.80).normalize()), uGust: V(new THREE.Vector4(-100, 0, 7, 0)), uCloud: V(new THREE.Vector4(-100, 7, 4, 0)), uBrush: V(null),
  uEye: V(new THREE.Vector3()), uShM: V(new THREE.Matrix4()), uShExt: V(new THREE.Vector3(1, 1, 1)), uShX: V(new THREE.Vector3()), uShY: V(new THREE.Vector3()),
  uShMap: V(null), uShDep: V(null),
  uSunCol: V(new THREE.Vector3(1.13, 1.045, 0.86)), uShadeLo: V(new THREE.Vector3(0.69, 0.60, 0.73)), uShadeHi: V(new THREE.Vector3(0.69, 0.755, 0.94)),
  uLampP: V(Array.from({ length: LAMPS }, () => new THREE.Vector4())), uLampC: V(Array.from({ length: LAMPS }, () => new THREE.Vector4())),
  uGlobe: V(new THREE.Vector4(-8.6, 2.4, -4.7, 0.9)), uStarM: V(new THREE.Matrix3()), uStarI: V(new THREE.Vector2(0.4, 0)), uStarTex: V(null),
  uPond: V(new THREE.Vector4(POND.x, POND.z, POND.r, POND.y)),
  uWedge: V(new THREE.Vector4(POND.wd[0], POND.wd[1], Math.cos(POND.half), Math.sin(POND.half))),
  uSlice: V(new THREE.Vector3(POND.wd[0] * POND.pull, POND.lift, POND.wd[1] * POND.pull)), uClipY: V(-1000), uRipple: V(Array.from({ length: RIPPLES }, () => new THREE.Vector4())),
  uAtlas: V(null), uViewM: V(new THREE.Matrix4()),
};

const mats = [];
export function shader(o) {
  const { uniforms = {}, defines = {}, ...rest } = o;
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { ...U, ...uniforms }, defines, ...rest });
  mats.push(m);
  return m;
}
const uberCache = new Map();
// 通用材质。opt.sway 顶点随风；opt.inst 实例化；opt.own 需要独立 uniform（发光强度、淡入）
export function uber(opt = {}) {
  const key = `${!!opt.sway}|${!!opt.inst}|${!!opt.bend}`;
  if (!opt.own && uberCache.has(key)) return uberCache.get(key);
  const defines = {}; if (opt.sway) defines.SWAY = 1; if (opt.inst) defines.INST = 1; if (opt.bend) defines.BEND = 1;
  const m = shader({ vertexShader: UBER_VS, fragmentShader: UBER_FS, defines, uniforms: { uGlow: V(1), uFade: V(1), uTint: V(new THREE.Vector3(1, 1, 1)) } });
  m.userData.kind = 'uber';
  if (!opt.own) uberCache.set(key, m);
  return m;
}
const depthCache = new Map();
export function depthMat(m) {
  let d = depthCache.get(m);
  if (!d) {
    d = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: m.uniforms, defines: { ...m.defines, CASTER: 1 }, vertexShader: m.vertexShader, fragmentShader: DEPTH_FS });
    depthCache.set(m, d);
  }
  return d;
}
export function leafMat(o = {}) {
  const m = shader({
    vertexShader: LEAF_VS, fragmentShader: LEAF_FS,
    uniforms: {
      uFlex: V(o.flex ?? 1), uCast: V(o.cast ?? 1), uFlut: V(o.flutter ?? 1), uLine: V(o.line ?? 0.5), uPuff: V(o.puff ?? 0.7),
      uLeafDk: V(new THREE.Vector3(...(o.dark || [0.66, 0.50, 0.62]))), uLeafHi: V(new THREE.Vector3(...(o.high || [1.18, 1.10, 0.84]))),
    },
  });
  return m;
}
// 加法叠光：不看源 alpha，也不改动目标 alpha
// 光晕类特效用“滤色”叠加：越亮的底色加得越少，不会糊成一片白
export const ADD = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
export const FXHEAD = /* glsl */ `
${ENV}${COMMON}
uniform sampler2D tD; uniform mat4 uIP; uniform vec2 uRes; uniform float uPx;
layout(location = 0) out vec4 o;
float sceneZ(){ vec2 uv = gl_FragCoord.xy/uRes; float d = textureLod(tD, uv, 0.0).r; vec4 p = uIP*vec4(vec3(uv, d)*2.0 - 1.0, 1.0); return -p.z/p.w; }
`;
export { ENV, COMMON, SURFACE, THREE };
