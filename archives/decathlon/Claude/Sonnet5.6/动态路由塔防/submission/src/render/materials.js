// The shared "uber" material (vertex colour / emissive / metal-rough with rim,
// hit flash, grime and dissolve) plus a few special shaders.
import * as THREE from 'three';

/** Global animation clock shared by every time-driven shader. */
export const clock = { value: 0 };

const NOISE = /* glsl */`
float hash31(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1,0.2,0.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash31(i+vec3(0,0,0)),hash31(i+vec3(1,0,0)),f.x), mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x), mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y), f.z); }
`;

export function makeUber({ rim = 0x000000, rimPower = 0, grime = 0, emBoost = 2.2, transparent = false, opacity = 1, envIntensity = 1 } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1, transparent, opacity });
  mat.envMapIntensity = envIntensity;
  const u = {
    uRim: { value: new THREE.Color(rim) },
    uRimPow: { value: rimPower },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(0xffffff) },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uDissolve: { value: 0 },
    uDissolveColor: { value: new THREE.Color(0x40e0ff) },
    uEmBoost: { value: emBoost * 0.6 },
    uGrime: { value: grime },
    uEmPulse: { value: 0 },
    uTime: clock,
  };
  mat.userData.u = u;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aEm; attribute vec2 aMR;
varying float vEm; varying vec2 vMR; varying vec3 vLocal; varying vec3 vWorldP;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vEm = aEm; vMR = aMR; vLocal = position;
{
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  vWorldP = (modelMatrix * wp).xyz;
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uRim; uniform float uRimPow; uniform float uFlash; uniform vec3 uFlashColor; uniform vec3 uTint;
uniform float uDissolve; uniform vec3 uDissolveColor; uniform float uEmBoost; uniform float uGrime; uniform float uTime; uniform float uEmPulse;
varying float vEm; varying vec2 vMR; varying vec3 vLocal; varying vec3 vWorldP;
${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= uTint;
float grimeN = 0.0;
if (uGrime > 0.0) {
  grimeN = vnoise(vWorldP * 3.1) * 0.6 + vnoise(vWorldP * 11.0) * 0.4;
  diffuseColor.rgb *= 1.0 - uGrime * (grimeN - 0.5);
}
float dn = 0.0;
if (uDissolve > 0.0) {
  dn = vnoise(vLocal * 9.0) * 0.75 + vnoise(vLocal * 23.0) * 0.25;
  if (dn < uDissolve * 1.04) discard;
}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(vMR.y + (uGrime > 0.0 ? (grimeN - 0.5) * 0.35 : 0.0), 0.04, 1.0);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vMR.x;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += vColor.rgb * uTint * vEm * uEmBoost * (1.0 + uEmPulse * (0.5 + 0.5 * sin(uTime * 9.0)));`)
      .replace('#include <opaque_fragment>', `
{
  float fres = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.6);
  outgoingLight += uRim * fres * uRimPow;
  outgoingLight = mix(outgoingLight, uFlashColor * 1.6, clamp(uFlash, 0.0, 1.0) * 0.75);
  if (uDissolve > 0.0) outgoingLight += uDissolveColor * (1.0 - smoothstep(uDissolve * 1.04, uDissolve * 1.04 + 0.09, dn)) * 4.0;
}
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'uber-v1';
  return mat;
}

/** Unlit additive-style glow material for beams, rings and markers. */
export function makeGlow(color, { opacity = 1, additive = true, depthWrite = false, side = THREE.DoubleSide, depthTest = true } = {}) {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite, side, depthTest,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false,
  });
}

/** Hex-lattice energy surface used by firewalls, shields and packer shells. */
export function makeHexShield(color, { opacity = 0.8, scale = 9, fill = 0.08, planar = false } = {}) {
  const u = {
    uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uScale: { value: scale },
    uFill: { value: fill }, uTime: clock, uHit: { value: 0 }, uPlanar: { value: planar ? 1 : 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vUv = uv; vP = position; vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position,1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uOpacity, uScale, uFill, uTime, uHit, uPlanar;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      float hexDist(vec2 p){ p = abs(p); return max(dot(p, vec2(0.5, 0.866025)), p.x); }
      vec2 hexCell(vec2 uv){ vec2 r = vec2(1.0, 1.732); vec2 h = r*0.5;
        vec2 a = mod(uv, r) - h, b = mod(uv - h, r) - h; return dot(a,a) < dot(b,b) ? a : b; }
      void main(){
        vec2 q = uPlanar > 0.5 ? vUv * uScale : vec2(atan(vP.x, vP.z) * 1.6, vP.y * 1.8) * uScale * 0.5;
        float d = 0.5 - hexDist(hexCell(q));
        float line = 1.0 - smoothstep(0.02, 0.09, d);
        float fres = uPlanar > 0.5 ? 0.3 : pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        float sweep = 0.5 + 0.5 * sin(vUv.y * 9.0 - uTime * 3.0);
        float edge = uPlanar > 0.5 ? smoothstep(0.34, 0.5, abs(vUv.x - 0.5)) + smoothstep(0.36, 0.5, abs(vUv.y - 0.5)) : 0.0;
        float a = (line * (0.35 + 0.45 * sweep) + uFill + fres * 0.55 + edge * 0.35) * uOpacity;
        a += uHit * (line + 0.25);
        gl_FragColor = vec4(uColor * (1.0 + uHit * 2.0), clamp(a, 0.0, 1.0));
      }`,
  });
  mat.toneMapped = false;
  return mat;
}
