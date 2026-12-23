// 透明玻璃 / 透明伞面材质，与雷达屏、鱼探仪材质
import * as THREE from 'three';
import { NOISE, ENV } from './glsl.js';
import { pickU } from './materials.js';

const glassCache = new Map();

// 动画式玻璃：几乎透明，带斜向高光条、边缘反光与雨珠
export function glassMaterial(o = {}) {
  const key = JSON.stringify(o);
  if (glassCache.has(key)) return glassCache.get(key);
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      ...pickU('uTime', 'uSunDir', 'uWind', 'uGust', 'uCloud', 'uCloudDir', 'uDark', 'uRain'),
      uTint: { value: new THREE.Color().setHex(o.tint ?? 0xcdeef0, THREE.LinearSRGBColorSpace) },
      uAlpha: { value: o.alpha ?? 0.10 },
      uBeads: { value: o.beads ?? 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      layout(location = 0) out highp vec4 oColor;
      varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      uniform vec3 uTint; uniform float uAlpha; uniform float uBeads;
      ${NOISE}
      ${ENV}
      void main(){
        vec3 N = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - abs(dot(N, V)), 3.0);
        float vis = sunVis(vW.xz);
        float along = (vW.x + vW.z) * 0.9 + vW.y * 1.15;
        // 斜向高光条随视角略微滑动
        float slide = dot(V, vec3(0.7, 0.2, -0.6)) * 0.9;
        float s = fract(along * 0.55 + slide);
        float streak = smoothstep(0.08, 0.10, s) * (1.0 - smoothstep(0.20, 0.22, s))
                     + 0.55 * smoothstep(0.27, 0.28, s) * (1.0 - smoothstep(0.31, 0.32, s));
        vec3 col = uTint;
        float a = uAlpha + fres * 0.34;
        col = mix(col, vec3(1.0), streak);
        a += streak * 0.17 * (0.5 + 0.5 * vis);
        // 雨珠与下滑的水痕
        if (uBeads > 0.0 && abs(N.y) < 0.8) {
          vec2 p = vec2(dot(vW.xz, vec2(-N.z, N.x)), vW.y);
          vec2 cell = floor(p * 17.0);
          vec2 h = hash22(cell);
          vec2 c = (cell + 0.25 + 0.5 * h) / 17.0;
          float d = length((p - c) * vec2(1.0, 0.8));
          float r = 0.006 + 0.008 * h.y;
          if (hash12(cell + 5.0) < 0.20) {
            float bead = 1.0 - smoothstep(r, r + 0.003, d);
            float hi = 1.0 - smoothstep(0.0025, 0.004, length(p - c - vec2(-0.003, 0.004)));
            col = mix(col, vec3(0.78, 0.92, 0.95), bead);
            col = mix(col, vec3(1.0, 0.95, 0.78), hi);
            a = max(a, bead * 0.45 + hi * 0.8);
          }
          float colx = floor(p.x * 7.0);
          float hh = hash12(vec2(colx, 3.0));
          if (hh < 0.25) {
            float head = 1.0 - fract(uTime * (0.07 + hh * 0.3) + hh * 13.0);
            float y = fract(p.y * 0.8);
            float trail = step(head, y) * (1.0 - smoothstep(head, head + 0.35, y));
            float xx = abs(fract(p.x * 7.0) - 0.5 + (vnoise(vec2(colx, p.y * 14.0)) - 0.5) * 0.25);
            float line = (1.0 - smoothstep(0.03, 0.06, xx)) * trail;
            float drop = 1.0 - smoothstep(0.012, 0.016, length(vec2(xx / 7.0, (y - head) * 1.25)));
            col = mix(col, vec3(0.95, 1.0, 1.0), max(line, drop));
            a = max(a, line * 0.28 + drop * 0.6);
          }
        }
        col *= mix(vec3(1.0), vec3(0.66, 0.74, 0.9), uDark);
        oColor = vec4(col, clamp(a * uBeads + a * (1.0 - uBeads), 0.0, 0.92));
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  glassCache.set(key, m);
  return m;
}

const screenCache = new Map();

// type: 0 雷达, 1 鱼探仪
export function screenMaterial(type, seed = 0) {
  const key = type + ':' + seed;
  if (screenCache.has(key)) return screenCache.get(key);
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...pickU('uTime'), uSeed: { value: seed } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      layout(location = 0) out highp vec4 oColor;
      layout(location = 1) out highp vec4 oNormal;
      varying vec2 vUv;
      uniform float uTime; uniform float uSeed;
      ${NOISE}
      void main(){
        vec3 col;
        ${type === 0 ? /* glsl */ `
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float ang = atan(p.y, p.x);
          col = vec3(0.02, 0.17, 0.15);
          float rings = smoothstep(0.03, 0.0, abs(fract(r * 3.0 + 0.5) - 0.5) / 3.0 - 0.004);
          col += vec3(0.10, 0.45, 0.34) * rings;
          col += vec3(0.08, 0.35, 0.28) * (step(abs(p.x), 0.012) + step(abs(p.y), 0.012));
          float sweep = fract((uTime * 0.9 + uSeed - ang) / 6.2831853);
          col += vec3(0.25, 0.95, 0.60) * pow(1.0 - sweep, 5.0) * 0.75;
          col += vec3(0.55, 1.0, 0.75) * step(sweep, 0.012);
          // 岸线与船影
          float land = step(0.56, fbm2(p * 2.3 + uSeed)) * step(p.x, -0.12) * step(r, 0.93);
          col += vec3(0.75, 0.85, 0.30) * land * (0.35 + 0.65 * pow(1.0 - sweep, 1.5));
          for (int i = 0; i < 4; i++) {
            vec2 h = hash22(vec2(float(i), uSeed + 2.0));
            vec2 q = vec2(0.15 + 0.65 * h.x, (h.y - 0.5) * 1.3) + 0.03 * vec2(sin(uTime * 0.2 + float(i)), cos(uTime * 0.17));
            col += vec3(0.9, 1.0, 0.5) * (1.0 - smoothstep(0.035, 0.055, length(p - q))) * (0.4 + 0.6 * pow(1.0 - sweep, 1.2));
          }
          col *= step(r, 0.96);
          col = mix(col, vec3(0.30, 0.62, 0.55), step(0.93, r) * step(r, 0.96));
        ` : /* glsl */ `
          vec2 p = vUv;
          float scroll = p.x + uTime * 0.045 + uSeed;
          col = mix(vec3(0.02, 0.10, 0.34), vec3(0.04, 0.22, 0.55), p.y);
          float bed = 0.24 + 0.14 * vnoise(vec2(scroll * 4.0, 1.0)) + 0.05 * vnoise(vec2(scroll * 17.0, 3.0));
          if (p.y < bed) col = vec3(0.92, 0.25, 0.16);
          if (p.y < bed - 0.055) col = vec3(0.98, 0.78, 0.18);
          if (p.y < bed - 0.12) col = vec3(0.20, 0.62, 0.30);
          vec2 c = floor(vec2(scroll * 9.0, p.y * 7.0));
          if (hash12(c) < 0.11 && p.y > bed + 0.08 && p.y < 0.86) {
            vec2 q = fract(vec2(scroll * 9.0, p.y * 7.0)) - 0.5;
            float arc = abs(q.y + q.x * q.x * 1.6 - 0.12);
            if (arc < 0.14 && abs(q.x) < 0.42) col = arc < 0.06 ? vec3(1.0, 0.86, 0.3) : vec3(0.3, 0.9, 0.6);
          }
          col += vec3(0.5, 0.8, 1.0) * step(0.9, p.y) * step(0.55, vnoise(vec2(scroll * 40.0, p.y * 30.0))) * 0.5;
          col = mix(col, vec3(0.85, 0.95, 1.0), step(0.87, p.y) * step(p.y, 0.99) * step(0.72, p.x) * step(p.x, 0.97) * step(0.45, vnoise(p * vec2(60.0, 40.0))));
          col = mix(col, vec3(1.0), step(0.985, p.x) * 0.6);
        `}
        oColor = vec4(col * 1.12, 1.0);
        oNormal = vec4(0.5, 0.5, 1.0, 0.0);
      }`,
  });
  screenCache.set(key, m);
  return m;
}
