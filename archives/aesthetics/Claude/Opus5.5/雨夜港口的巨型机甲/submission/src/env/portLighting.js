// Cheap many-lamp lighting for port surfaces (injected into MeshStandardMaterial).
import * as THREE from 'three';
import { GU } from '../core/globals.js';

export const MAX_LAMPS = 40;
export const LAMPS = {
  uLampP: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3(0, -9999, 0)) },
  uLampC: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4(0, 0, 0, 0)) }, // rgb, range
  uLampN: { value: 0 },
};
let count = 0;
export function addLamp(p, color, intensity, range = 90) {
  if (count >= MAX_LAMPS) return;
  LAMPS.uLampP.value[count].copy(p);
  const c = new THREE.Color(color);
  LAMPS.uLampC.value[count].set(c.r * intensity, c.g * intensity, c.b * intensity, range);
  count++;
  LAMPS.uLampN.value = count;
}

const PARS = /* glsl */`
uniform vec3 uLampP[${MAX_LAMPS}];
uniform vec4 uLampC[${MAX_LAMPS}];
uniform int uLampN;
uniform float uFlash;
varying vec3 vPW;
varying vec3 vPN;
`;

// opts: { wetFloor: bool, extraFrag: string, extraVertPars, extraVertMain, extraFragPars }
export function patchPort(mat, opts = {}) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uLampP = LAMPS.uLampP; sh.uniforms.uLampC = LAMPS.uLampC; sh.uniforms.uLampN = LAMPS.uLampN;
    sh.uniforms.uFlash = GU.uFlash; sh.uniforms.uTime = GU.uTime; sh.uniforms.uNoise = GU.uNoise;
    if (opts.uniforms) Object.assign(sh.uniforms, opts.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPW;\nvarying vec3 vPN;\n' + (opts.vertPars || ''))
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        {
          vec4 pw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            pw = instanceMatrix * pw;
          #endif
          pw = modelMatrix * pw;
          vPW = pw.xyz;
          vec3 pn = objectNormal;
          #ifdef USE_INSTANCING
            pn = mat3(instanceMatrix) * pn;
          #endif
          vPN = normalize(mat3(modelMatrix) * pn);
        }
        ${opts.vertMain || ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS + '\nuniform float uTime;\nuniform sampler3D uNoise;\n' + (opts.fragPars || ''))
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (opts.fragColor || ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (opts.fragRough || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (opts.fragNormal || ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (opts.fragEmissive || ''))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          vec3 nW = normalize(vPN);
          #ifdef PORT_NORMAL_FROM_VIEW
            nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          #endif
          vec3 irr = vec3(0.0);
          vec3 vdir = normalize(cameraPosition - vPW);
          vec3 specAcc = vec3(0.0);
          for (int i = 0; i < ${MAX_LAMPS}; i++) {
            if (i >= uLampN) break;
            vec3 Lv = uLampP[i] - vPW; float d2 = dot(Lv, Lv);
            float range = uLampC[i].w;
            if (d2 > range * range * 9.0) continue;
            vec3 L = Lv * inversesqrt(d2);
            float att = 1.0 / (1.0 + d2 / (range * range));
            float ndl = max(dot(nW, L), 0.0);
            float down = smoothstep(-0.2, 0.35, L.y);
            irr += uLampC[i].rgb * ndl * att * down;
            vec3 H = normalize(L + vdir);
            float sp = pow(max(dot(nW, H), 0.0), 2.0 / max(pow(material.roughness, 4.0), 0.002));
            specAcc += uLampC[i].rgb * att * down * sp * (1.0 - material.roughness) * 0.25;
          }
          reflectedLight.directDiffuse += irr * BRDF_Lambert(material.diffuseColor);
          reflectedLight.directSpecular += specAcc * material.specularColor;
          reflectedLight.directDiffuse += uFlash * 0.25 * material.diffuseColor * (0.4 + 0.6 * max(nW.y, 0.0));
        }`);
    mat.userData.shader = sh;
  };
  mat.customProgramCacheKey = () => 'port_' + (opts.key || 'std');
  return mat;
}
