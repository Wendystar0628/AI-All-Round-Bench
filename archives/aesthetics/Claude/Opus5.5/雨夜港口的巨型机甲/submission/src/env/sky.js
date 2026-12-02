// Night sky: low storm cloud deck lit from below by the port, lightning glow + bolt.
import * as THREE from 'three';
import { GU } from '../core/globals.js';
import { mulberry32 } from '../materials/noise.js';

const vert = /* glsl */`
varying vec3 vDir;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vDir = w.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * w;
  gl_Position.z = gl_Position.w * 0.99999;
}
`;
const frag = /* glsl */`
uniform float uTime;
uniform float uFlash;
uniform vec3 uFlashPos;
uniform float uGust;
uniform sampler3D uNoise;
uniform vec3 uFogColor;
uniform float uEnvMode;
varying vec3 vDir;
float fbm2(vec2 p, float z) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += texture(uNoise, vec3(p, z)).r * a; p *= 2.03; z += 0.17; a *= 0.5; }
  return s / 0.9375;
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 zen = vec3(0.0022, 0.0029, 0.0042);
  vec3 hor = uFogColor * 0.85;
  vec3 col = mix(hor, zen, smoothstep(-0.02, 0.3, h));
  float cy = max(cameraPosition.y, 0.0);
  if (h > 0.0) {
    float t = (520.0 - cy) / max(h, 0.015);
    vec3 p = cameraPosition + d * t;
    vec2 q = p.xz / 2600.0 + vec2(uTime * 0.0032, uTime * 0.0011) * (1.0 + uGust * 1.5);
    float c = fbm2(q, uTime * 0.002);
    float c2 = fbm2(q * 3.3 + 0.3, 0.4 + uTime * 0.004);
    float c3 = fbm2(q * 9.0 + 1.7, 0.8);
    float dens = smoothstep(0.34, 0.74, c * 0.72 + c2 * 0.33 + c3 * 0.08);
    vec2 pc = p.xz - vec2(-60.0, -330.0);
    float portGlow = exp(-length(pc * vec2(0.75, 1.0)) / 1150.0);
    float cityGlow = exp(-length(p.xz - vec2(250.0, -2600.0)) / 2300.0);
    vec3 under = vec3(0.30, 0.125, 0.04) * (portGlow * 0.16 + cityGlow * 0.06) + vec3(0.006, 0.0075, 0.011);
    // thicker cloud bodies catch more light from below; gaps are dark
    vec3 cloud = under * (0.25 + 1.35 * dens) * (0.65 + 0.7 * c2);
    float hf = smoothstep(0.0, 0.09, h);
    col = mix(col, cloud, hf * (0.55 + 0.45 * dens));
    float fd = length(p.xz - uFlashPos.xz);
    float lit = exp(-fd / 850.0) * 1.2 + 0.18;
    col += uFlash * vec3(0.5, 0.58, 0.82) * lit * (0.25 + dens * 1.3) * (0.55 + 0.9 * c2);
  }
  float toPort = smoothstep(-0.2, 0.9, dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), vec3(0.0, 0.0, -1.0)));
  float horizon = 1.0 - smoothstep(0.0, 0.16, abs(h));
  col = mix(col, uFogColor * vec3(2.1, 1.35, 0.85), toPort * horizon * horizon * 0.75);
  col += uFlash * 0.04 * vec3(0.5, 0.6, 0.9);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createSky(noiseTex, fogColor) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: GU.uTime, uFlash: { value: 0 }, uGust: GU.uGust,
      uFlashPos: { value: new THREE.Vector3(-300, 520, -900) },
      uNoise: { value: noiseTex },
      uFogColor: { value: fogColor },
      uEnvMode: { value: 0 },
    },
    vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.name = 'sky';
  return { mesh, uniforms: mat.uniforms, update(camera) { mesh.position.copy(camera.position); } };
}

// Lightning bolt: branching ribbons generated deterministically from a seed
export function createBolt() {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.82, 1.0).multiplyScalar(30), transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  const group = new THREE.Group();
  group.name = 'bolt';
  let mesh = null;
  function build(seed, from, to) {
    if (mesh) { group.remove(mesh); mesh.geometry.dispose(); }
    const rnd = mulberry32(seed);
    const segs = [];
    const branch = (a, b, width, depth) => {
      const pts = [a.clone()];
      const n = 14;
      const dir = b.clone().sub(a);
      const len = dir.length();
      for (let i = 1; i < n; i++) {
        const p = a.clone().addScaledVector(dir, i / n);
        p.x += (rnd() - 0.5) * len * 0.09; p.z += (rnd() - 0.5) * len * 0.09; p.y += (rnd() - 0.5) * len * 0.02;
        pts.push(p);
      }
      pts.push(b.clone());
      for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i], pts[i + 1], width * (1 - i / pts.length * 0.6)]);
      if (depth < 2) {
        for (let k = 0; k < 3; k++) {
          const i = 2 + Math.floor(rnd() * (pts.length - 4));
          const s = pts[i];
          const e = s.clone().add(new THREE.Vector3((rnd() - 0.5) * len * 0.5, -len * (0.15 + rnd() * 0.25), (rnd() - 0.5) * len * 0.5));
          branch(s, e, width * 0.45, depth + 1);
        }
      }
    };
    branch(from, to, 6, 0);
    // build camera-agnostic crossed ribbons
    const pos = [];
    for (const [a, b, w] of segs) {
      for (const off of [new THREE.Vector3(w, 0, 0), new THREE.Vector3(0, 0, w)]) {
        const a1 = a.clone().add(off), a2 = a.clone().sub(off), b1 = b.clone().add(off), b2 = b.clone().sub(off);
        pos.push(a1.x, a1.y, a1.z, a2.x, a2.y, a2.z, b1.x, b1.y, b1.z, a2.x, a2.y, a2.z, b2.x, b2.y, b2.z, b1.x, b1.y, b1.z);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return { group, mat, build };
}
