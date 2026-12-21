import * as THREE from '../vendor/three/three.module.min.js';
import { mulberry32 } from './utils.js';

/**
 * Sun-shower rain: camera-facing long thin streaks with a warm golden glint.
 * Entirely GPU animated using the shared deterministic time uniform.
 */
export function buildRain(S, count = 1700) {
  const basePos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  const params = new Float32Array(count * 3); // length, speed, gold
  const rng = mulberry32(4242);
  for (let i = 0; i < count; i++) {
    // denser over the diorama but some outside for wide shots
    const inBase = rng() < 0.8;
    const x = inBase ? (rng() * 24 - 12) : (rng() * 42 - 21);
    const z = inBase ? (rng() * 24 - 12) : (rng() * 42 - 21);
    basePos[i * 3] = x;
    basePos[i * 3 + 1] = rng() * 17.0;
    basePos[i * 3 + 2] = z;
    seed[i * 4] = rng(); // density threshold
    seed[i * 4 + 1] = rng();
    seed[i * 4 + 2] = rng();
    seed[i * 4 + 3] = rng();
    params[i * 3] = 0.42 + rng() * 0.62; // length
    params[i * 3 + 1] = 6.0 + rng() * 4.2; // fall speed
    params[i * 3 + 2] = rng(); // gold amount
  }
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1, 1, 1);
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(basePos, 3));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 3));
  geo.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, fog: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: S.U.time, uSun: S.U.sun, uRain: S.U.rain, uWind: S.U.wind, uGust: S.U.gust, uCloud: S.U.cloud,
    },
    vertexShader: /* glsl */`
      attribute vec3 aBase; attribute vec4 aSeed; attribute vec3 aParams;
      uniform float uTime, uRain, uWind, uGust, uSun, uCloud;
      varying vec2 vUv; varying float vGold; varying float vFade; varying float vRain;
      void main(){
        vUv = uv;
        // density: thin in light rain, denser in heavier rain
        float density = clamp(0.22 + 0.86 * uRain, 0.0, 1.0);
        float alive = step(aSeed.x, density);
        float range = 17.0;
        float fall = uTime * aParams.y * (0.78 + 0.34 * uRain + 0.18 * uGust);
        float y = mod(aBase.y - fall + 100.0, range) - 0.7;
        vec3 dir = normalize(vec3(-(0.20 + 0.46 * uWind + 0.42 * uGust), -1.0, 0.08 + 0.14 * uWind + 0.05 * uGust));
        // slight horizontal drift matching the slant
        vec3 mid = vec3(aBase.x + dir.x * (y + 0.7) * 0.35, y, aBase.z + dir.z * (y + 0.7) * 0.35);
        float len = aParams.x * (0.8 + 0.35 * uRain + 0.15 * uGust);
        vec4 mv = viewMatrix * vec4(mid, 1.0);
        vec4 mv2 = viewMatrix * vec4(mid + dir, 1.0);
        vec3 dirView = normalize(mv2.xyz - mv.xyz);
        vec3 toCam = normalize(-mv.xyz);
        vec3 side = normalize(cross(dirView, toCam));
        float width = (0.014 + 0.012 * aSeed.y) * (1.0 + 0.35 * uRain);
        mv.xyz += side * (position.x * width * 2.4) + dirView * ((position.y - 0.5) * len);
        if (alive < 0.5) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        } else {
          gl_Position = projectionMatrix * mv;
        }
        // fade near the ground & at the top wrap
        float lowEdge = smoothstep(-0.4, 0.35, y);
        float topEdge = smoothstep(range - 0.6, range - 2.2, y);
        vFade = lowEdge * topEdge * alive;
        // twinkle: golden highlight on a fraction of drops
        float tw = 0.55 + 0.45 * sin(uTime * (2.0 + 3.0 * aSeed.z) + aSeed.w * 40.0);
        vGold = clamp(aParams.z * 0.78 + aSeed.y * 0.38 + 0.06, 0.0, 1.0) * (0.55 + 0.45 * tw);
        vRain = uRain;
      }`,
    fragmentShader: /* glsl */`
      uniform float uSun, uCloud, uTime, uRain;
      varying vec2 vUv; varying float vGold; varying float vFade; varying float vRain;
      void main(){
        float across = abs(vUv.x - 0.5) * 2.0;
        float edge = smoothstep(1.0, 0.15, across);
        float along = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
        // brighter head (lower end, vUv.y ~ 0) and softer tail
        float head = smoothstep(0.45, 0.0, vUv.y) * 0.45 + 0.6;
        vec3 cool = vec3(0.84, 0.95, 0.93);
        vec3 gold = vec3(1.0, 0.80, 0.46);
        vec3 col = mix(cool, gold, smoothstep(0.35, 0.9, vGold));
        col = mix(col, vec3(1.0, 0.95, 0.80), smoothstep(0.55, 1.0, vGold) * 0.5);
        float bright = 0.75 + 0.55 * vGold;
        bright *= (0.62 + 0.38 * uSun) * (1.0 - 0.22 * uCloud);
        float a = edge * along * head * vFade * (0.42 + 0.32 * uRain) * bright;
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 22;
  mesh.layers.set(0);
  S.scene.add(mesh);
  S.rain = { mesh, mat, count };
}
