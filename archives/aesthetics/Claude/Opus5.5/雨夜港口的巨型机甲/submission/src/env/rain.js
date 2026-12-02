// Rain streaks (camera-wrapped volume), lit by searchlights / point lights; rain curtains.
import * as THREE from 'three';
import { GU } from '../core/globals.js';
import { mulberry32 } from '../materials/noise.js';

export const RAIN_LIGHTS = {
  uSpotP: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3(0, -999, 0)) },
  uSpotD: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3(0, -1, 0)) },
  uSpotC: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3(0, 0, 0)) },
  uSpotCos: { value: [0.99, 0.99, 0.99, 0.99, 0.99] },
  uPtP: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, -999, 0)) },
  uPtC: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, 0, 0)) },
  uWind: { value: new THREE.Vector3(2.5, 0, -1.2) },
};

const LIGHT_FN = /* glsl */`
uniform vec3 uSpotP[5]; uniform vec3 uSpotD[5]; uniform vec3 uSpotC[5]; uniform float uSpotCos[5];
uniform vec3 uPtP[4]; uniform vec3 uPtC[4];
vec3 rainLight(vec3 p) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    vec3 Lv = p - uSpotP[i]; float d = length(Lv);
    float c = dot(Lv / max(d, 1e-3), uSpotD[i]);
    float cone = smoothstep(uSpotCos[i] - 0.004, uSpotCos[i] + 0.012, c);
    acc += uSpotC[i] * cone / (1.0 + d * d * 0.0004);
  }
  for (int i = 0; i < 4; i++) {
    vec3 Lv = p - uPtP[i]; float d2 = dot(Lv, Lv);
    acc += uPtC[i] / (1.0 + d2 * 0.02);
  }
  return acc;
}
`;

export function createRain(count = 70000) {
  const rnd = mulberry32(42);
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
  quad.setIndex([0, 1, 2, 2, 1, 3]);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) seeds[i] = rnd();
  quad.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  quad.instanceCount = count;
  const box = new THREE.Vector3(110, 80, 110);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: GU.uTime, uFlash: GU.uFlash, uGust: GU.uGust, uRain: GU.uRain,
      uBox: { value: box }, uCam: { value: new THREE.Vector3() },
      uRes: { value: new THREE.Vector2(1920, 1080) },
      uAmbient: { value: new THREE.Color(0.17, 0.18, 0.2) },
      ...RAIN_LIGHTS,
    },
    vertexShader: /* glsl */`
      attribute vec4 aSeed;
      uniform float uTime; uniform float uGust; uniform float uRain; uniform vec3 uBox; uniform vec3 uCam; uniform vec2 uRes;
      uniform vec3 uWind; uniform vec3 uAmbient; uniform float uFlash;
      varying float vA; varying vec3 vCol; varying float vU;
      ${LIGHT_FN}
      void main() {
        float speed = 9.0 + aSeed.w * 3.5;
        vec3 wind = uWind * (1.0 + uGust * 2.6);
        vec3 vel = vec3(wind.x, -speed, wind.z);
        vec3 p0 = aSeed.xyz * uBox;
        vec3 p = p0 + vel * uTime;
        // wrap around camera
        vec3 base = uCam - uBox * 0.5;
        p = base + mod(p - base, uBox);
        float streakT = 0.035 + 0.02 * uGust;
        vec3 pa = p, pb = p - vel * streakT;
        vec4 ca = viewMatrix * vec4(pa, 1.0), cb = viewMatrix * vec4(pb, 1.0);
        vec4 sa = projectionMatrix * ca, sb = projectionMatrix * cb;
        vec2 na = sa.xy / sa.w, nb = sb.xy / sb.w;
        vec2 dir = nb - na; vec2 dpx = dir * uRes * 0.5;
        float len = length(dpx);
        vec2 perp = len > 1e-4 ? normalize(vec2(-dpx.y, dpx.x)) : vec2(1.0, 0.0);
        float depth = -ca.z;
        float wpx = max(1.15, 0.014 * uRes.y / max(depth, 0.5) * 1.2);
        vec2 off = perp * wpx / uRes * 2.0 * (position.x - 0.5);
        vec4 s = mix(sa, sb, position.y);
        s.xy += off * s.w;
        gl_Position = s;
        // visibility
        float near = smoothstep(0.6, 3.0, depth);
        float far = 1.0 - smoothstep(uBox.x * 0.38, uBox.x * 0.5, length(p - uCam));
        float inView = step(0.0, -ca.z) * step(0.0, -cb.z);
        vec3 lit = rainLight(p);
        vec3 col = uAmbient * (0.6 + 0.8 * aSeed.y) + lit * 1.8 + uFlash * vec3(0.6, 0.65, 0.8) * 1.2;
        float thin = clamp(wpx / 1.6, 0.25, 1.0);
        vA = near * far * inView * (0.25 + 0.75 * aSeed.z) * uRain * thin / max(1.0, wpx * 0.35);
        // keep keep fraction per rain intensity (gust adds density)
        vA *= step(aSeed.w, 0.62 + 0.38 * uGust) * (1.0 + 0.8 * uGust);
        vCol = col;
        vU = position.x;
      }`,
    fragmentShader: /* glsl */`
      varying float vA; varying vec3 vCol; varying float vU;
      void main() {
        float x = abs(vU - 0.5) * 2.0;
        float a = vA * (1.0 - x * x);
        gl_FragColor = vec4(vCol * a, 1.0);
      }`,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(quad, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.name = 'rain';

  // ---------------- rain curtains (cylinders around camera)
  const curtMat = new THREE.ShaderMaterial({
    uniforms: { uTime: GU.uTime, uGust: GU.uGust, uFlash: GU.uFlash, uNoise: GU.uNoise, uCam: { value: new THREE.Vector3() }, uWarm: { value: new THREE.Color(0.42, 0.26, 0.14) }, uCool: { value: new THREE.Color(0.05, 0.06, 0.075) }, ...RAIN_LIGHTS },
    vertexShader: /* glsl */`
      varying vec3 vW; varying vec2 vUv;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uGust; uniform float uFlash; uniform sampler3D uNoise; uniform vec3 uCam; uniform vec3 uWarm; uniform vec3 uCool;
      varying vec3 vW; varying vec2 vUv;
      ${LIGHT_FN}
      void main() {
        vec3 d = vW - uCam;
        float ang = atan(d.x, d.z);
        float slant = 0.25 + uGust * 0.9;
        vec2 q = vec2(ang * 60.0 + vW.y * slant * 0.08 - uTime * (0.4 + uGust * 3.0), vW.y * 0.012 + uTime * 0.42);
        float s1 = texture(uNoise, vec3(q.x * 0.11, q.y, 0.2)).a;
        float s2 = texture(uNoise, vec3(q.x * 0.23 + 0.5, q.y * 1.7 + 0.3, 0.6)).a;
        float streak = smoothstep(0.55, 0.85, s1) * 0.6 + smoothstep(0.6, 0.9, s2) * 0.4;
        float sheet = 0.55 + 0.45 * texture(uNoise, vec3(ang * 0.6 + uTime * 0.01 * (1.0 + uGust * 4.0), vW.y * 0.004, uTime * 0.01)).r;
        vec3 dir = normalize(d);
        float toPort = smoothstep(-0.3, 0.9, dot(normalize(vec3(dir.x, 0.0, dir.z)), vec3(0.0, 0.0, -1.0)));
        vec3 col = mix(uCool, uWarm, toPort) * (0.75 + 0.45 * streak) * sheet;
        col += rainLight(vW) * 0.06 * streak;
        col += uFlash * vec3(0.5, 0.55, 0.7) * 0.5 * sheet;
        float hf = smoothstep(12.0, 18.0, vW.y) * (1.0 - smoothstep(110.0, 220.0, vW.y));
        float edge = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.85, 1.0, vUv.y));
        float sweep = texture(uNoise, vec3(ang * 1.1 - uTime * (0.015 + uGust * 0.11) + vW.y * 0.0015 * uGust, vW.y * 0.0025, uTime * 0.004 + 0.31)).r;
        float bands = smoothstep(0.42, 0.72, sweep);
        float amt = 0.012 + uGust * (0.06 + 0.5 * bands);
        gl_FragColor = vec4(col * hf * edge * amt, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const curtains = new THREE.Group();
  for (const [r, h] of [[140, 230], [330, 260], [700, 300]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 64, 1, true), curtMat);
    c.position.y = h / 2 + 4;
    c.frustumCulled = false;
    c.renderOrder = 8;
    curtains.add(c);
  }
  return {
    mesh, curtains, material: mat,
    update(camera, renderer) {
      mat.uniforms.uCam.value.copy(camera.position);
      const s = renderer.getDrawingBufferSize(new THREE.Vector2());
      mat.uniforms.uRes.value.copy(s);
      curtains.position.set(camera.position.x, 0, camera.position.z);
      curtMat.uniforms.uCam.value.copy(camera.position);
    },
  };
}
