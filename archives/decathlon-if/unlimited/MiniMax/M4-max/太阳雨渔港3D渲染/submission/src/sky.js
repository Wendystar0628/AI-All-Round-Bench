// sky.js — sky dome (pale cyan, thin cloud veil, sun), studio table under the plinth
import * as THREE from 'three';
import { U, LAYER, GLSL_COMMON, GLSL_FOG, lin, sharedUniforms } from './core.js';
import { L } from './layout.js';

const SKY_VS = /* glsl */`
varying vec3 vDir;
void main() { vDir = position; vec4 wp = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * wp; }`;
const SKY_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying vec3 vDir;
uniform vec3 uZenith; uniform vec3 uHorizon;
${GLSL_COMMON}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.8, h));
  float sd = max(dot(d, uSunDir), 0.0);
  float disc = smoothstep(0.9992, 0.9996, sd);
  float halo = pow(sd, 220.0) * 0.6 + pow(sd, 28.0) * 0.24 + pow(sd, 5.0) * 0.10;
  vec2 cp = d.xz / max(d.y + 0.14, 0.05) * 1.25 + uWindDir * uTime * 0.018;
  float cl = fbm(cp * 0.9);
  float cl2 = fbm(cp * 2.7 + 5.0);
  float cloud = smoothstep(0.40, 0.74, cl * 0.75 + cl2 * 0.35) * smoothstep(-0.02, 0.22, h);
  col = mix(col, vec3(1.0, 0.995, 0.98), cloud * 0.6);
  col += vec3(1.0, 0.94, 0.80) * (disc * 1.6 + halo) * (0.3 + 0.7 * uSunVis) * (1.0 - cloud * 0.35);
  col = mix(col, uFogCol, smoothstep(0.03, -0.04, h));
  gl_FragColor = vec4(col, 1.0);
  gNormal = vec4(0.5, 0.5, 1.0, 0.0);
}`;

const TABLE_VS = /* glsl */`
varying vec3 vWp; varying vec4 vSc;
uniform mat4 uShadowMatrix;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz;
  vSc = uShadowMatrix * vec4(wp.xyz + vec3(0.0, 0.06, 0.0), 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const TABLE_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying vec3 vWp; varying vec4 vSc;
uniform highp sampler2DShadow uShadowMap; uniform float uShadowTexel; uniform vec3 uTableCol;
${GLSL_COMMON}
${GLSL_FOG}
void main() {
  float sh = shadowPCF(uShadowMap, vSc, uShadowTexel * 1.6, 1.0);
  float cl = cloudShadow(vWp);
  float lit = sh * uSunVis * (1.0 - 0.6 * cl);
  vec3 col = uTableCol * mix(vec3(0.80, 0.90, 0.95), vec3(1.0), lit);
  col = applyAirFog(col, vWp, 1.0);
  gl_FragColor = vec4(col, 1.0);
  gNormal = vec4(0.5, 0.5, 1.0, 0.0);
}`;

export function buildSky(scene) {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(520, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: sharedUniforms({ uZenith: { value: lin(0xa6dcea) }, uHorizon: { value: lin(0xe9f7f5) } }),
      vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false,
    }));
  dome.layers.set(LAYER.NOREFL); dome.renderOrder = -100; dome.frustumCulled = false;
  scene.add(dome);

  const table = new THREE.Mesh(
    new THREE.CircleGeometry(500, 64),
    new THREE.ShaderMaterial({
      uniforms: sharedUniforms({ uTableCol: { value: lin(0xe4f2f1) } }),
      vertexShader: TABLE_VS, fragmentShader: TABLE_FS,
    }));
  table.rotation.x = -Math.PI / 2; table.position.y = L.PLINTH - 0.001;
  table.layers.set(LAYER.NOREFL); table.renderOrder = -90; table.frustumCulled = false;
  scene.add(table);
  return { dome, table };
}
