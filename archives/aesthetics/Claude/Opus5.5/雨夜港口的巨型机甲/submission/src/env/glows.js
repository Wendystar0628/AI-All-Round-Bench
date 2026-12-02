// Light glow sprites (instanced camera-facing quads) with optional blinking; HDR additive.
import * as THREE from 'three';
import { GU } from '../core/globals.js';

export function createGlows() {
  const items = [];
  const api = {
    add(p, color, intensity, size, blink = null) {
      const c = new THREE.Color(color);
      items.push({ p: p.clone(), c: [c.r * intensity, c.g * intensity, c.b * intensity], size, blink: blink || [0, 0, 1] });
    },
    build() {
      const n = items.length;
      const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), bl = new Float32Array(n * 3);
      items.forEach((it, i) => {
        pos.set([it.p.x, it.p.y, it.p.z], i * 3); col.set(it.c, i * 3); size[i] = it.size; bl.set(it.blink, i * 3);
      });
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
      g.setIndex([0, 1, 2, 2, 1, 3]);
      g.setAttribute('aP', new THREE.InstancedBufferAttribute(pos, 3));
      g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3));
      g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 1));
      g.setAttribute('aBlink', new THREE.InstancedBufferAttribute(bl, 3));
      g.instanceCount = n;
      const m = new THREE.ShaderMaterial({
        uniforms: { uTime: GU.uTime, uScale: { value: 800 }, uRes: { value: new THREE.Vector2(1920, 1080) }, fogDensity: { value: 0 } },
        vertexShader: /* glsl */`
          attribute vec3 aP; attribute vec3 aCol; attribute float aSize; attribute vec3 aBlink;
          uniform float uTime; uniform float uScale; uniform float fogDensity; uniform vec2 uRes;
          varying vec3 vCol; varying vec2 vUv; varying float vSharp;
          void main() {
            vec4 mv = viewMatrix * vec4(aP, 1.0);
            float d = max(-mv.z, 0.5);
            float on = 1.0;
            if (aBlink.y > 0.0) { float ph = fract(uTime * aBlink.y + aBlink.x); on = smoothstep(0.0, 0.04, ph) * (1.0 - smoothstep(aBlink.z, aBlink.z + 0.05, ph)); }
            float fogF = exp(-fogDensity * d * 0.55);
            float px = aSize * uScale / d;
            float pxc = clamp(px, 3.0, 58.0);
            vSharp = clamp(px / 6.0, 0.0, 1.0);
            float energy = px < 3.0 ? max(px / 3.0, 0.25) : 1.0;
            vCol = aCol * on * fogF * energy;
            vUv = position.xy;
            vec4 clip = projectionMatrix * mv;
            clip.xy += (position.xy - 0.5) * pxc / uRes * 2.0 * clip.w;
            gl_Position = mv.z < -0.1 ? clip : vec4(0.0, 0.0, 2.0, 1.0);
          }`,
        fragmentShader: /* glsl */`
          varying vec3 vCol; varying vec2 vUv; varying float vSharp;
          void main() {
            vec2 q = vUv * 2.0 - 1.0;
            float r = length(q);
            float core = exp(-r * r * 26.0);
            float halo = exp(-r * r * 5.0) * 0.1 + exp(-r * 3.5) * 0.035;
            float f = (core * (1.4 + vSharp) + halo) * (1.0 - smoothstep(0.85, 1.0, r));
            gl_FragColor = vec4(vCol * f, 1.0);
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const pts = new THREE.Mesh(g, m);
      pts.frustumCulled = false;
      pts.renderOrder = 5;
      api.points = pts;
      api.material = m;
      return pts;
    },
    items,
  };
  return api;
}

// Rain lit by lamps: vertical streak sheets hanging below each lamp (camera-facing horizontally).
export function createRainHalos(lamps) {
  const n = lamps.length;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), dim = new Float32Array(n * 3);
  lamps.forEach((l, i) => {
    pos.set([l.p.x, l.p.y, l.p.z], i * 3);
    const c = new THREE.Color(l.color);
    col.set([c.r * l.k, c.g * l.k, c.b * l.k], i * 3);
    dim.set([l.w, l.h, ((i * 0.6180339) % 1)], i * 3);
  });
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(pos, 3));
  g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3));
  g.setAttribute('aDim', new THREE.InstancedBufferAttribute(dim, 3));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: GU.uTime, uNoise: GU.uNoise, uGust: GU.uGust, fogDensity: { value: 0 } },
    vertexShader: /* glsl */`
      attribute vec3 aP; attribute vec3 aCol; attribute vec3 aDim;
      uniform float fogDensity; uniform float uGust;
      varying vec3 vCol; varying vec2 vUv; varying vec2 vW; varying float vSeed;
      void main() {
        vec3 toCam = cameraPosition - aP; float dist = length(toCam); toCam.y = 0.0; toCam = normalize(toCam + 1e-4);
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
        float w = aDim.x, h = aDim.y;
        float slant = 0.18 + uGust * 0.5;
        vec3 p = aP + side * (position.x - 0.5) * w * (0.35 + 0.65 * position.y) + vec3(0.0, 1.5 - position.y * h, 0.0) + side * position.y * h * slant * 0.3;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        float fogF = exp(-fogDensity * dist * 0.7);
        float nearFade = smoothstep(6.0, 30.0, dist);
        vCol = aCol * fogF * nearFade;
        vUv = position.xy;
        vW = vec2((position.x - 0.5) * w, position.y * h);
        vSeed = aDim.z;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform sampler3D uNoise;
      varying vec3 vCol; varying vec2 vUv; varying vec2 vW; varying float vSeed;
      void main() {
        float s1 = texture(uNoise, vec3(vW.x * 0.35 + vSeed * 9.0, (vW.y - uTime * 11.0) * 0.018, vSeed * 3.0)).a;
        float s2 = texture(uNoise, vec3(vW.x * 0.8 + vSeed * 4.0, (vW.y - uTime * 13.0) * 0.03, vSeed * 5.0 + 0.5)).a;
        float streak = smoothstep(0.55, 0.85, s1) * 0.7 + smoothstep(0.6, 0.9, s2) * 0.5;
        float x = abs(vUv.x - 0.5) * 2.0;
        float fall = exp(-vUv.y * 2.4) * (1.0 - x * x);
        float core = exp(-vUv.y * 9.0) * (1.0 - x) * 0.35;
        gl_FragColor = vec4(vCol * (streak * fall + core * 0.4), 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return { mesh, material: m };
}
