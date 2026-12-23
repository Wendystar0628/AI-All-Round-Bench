// 天空、云、全景反射图，以及噪声/焦散基础纹理
import * as THREE from '../vendor/three/three.module.js';
import { COMMON } from './glsl.js';
import { tex2D } from './assets.js';

function rng(s) { return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function noiseTexture(n = 256) { // 四通道可平铺 fbm
  const d = new Uint8Array(n * n * 4); for (let c = 0; c < 4; c++) { const f = new Float32Array(n * n), r = rng(91 + c * 77); let amp = 1, tot = 0; for (let o = 0, g = 4; o < 6; o++, g *= 2, amp *= 0.52) { const t = new Float32Array(g * g).map(() => r()); tot += amp; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * g, v = y / n * g, i = Math.floor(u), j = Math.floor(v); let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const p = t[(i % g) + (j % g) * g], q = t[((i + 1) % g) + (j % g) * g], s = t[(i % g) + ((j + 1) % g) * g], w = t[((i + 1) % g) + ((j + 1) % g) * g]; f[x + y * n] += amp * ((p * (1 - a) + q * a) * (1 - b) + (s * (1 - a) + w * a) * b); } } for (let i = 0; i < n * n; i++) d[i * 4 + c] = Math.max(0, Math.min(255, (f[i] / tot - 0.5) * 1.55 * 255 + 127.5)); }
  const t = tex2D(d, n, n, THREE.RGBAFormat, { repeat: true, mip: true }); t.anisotropy = 4; return t;
}
export function causticTexture(n = 384) { // 让光线穿过可平铺的波面折射到池底，累积成光纹
  const r = rng(7), W = []; for (let i = 0; i < 26; i++) { let a, b; do { a = Math.round((r() * 2 - 1) * 7); b = Math.round((r() * 2 - 1) * 7); } while (a * a + b * b < 5 || a * a + b * b > 52); W.push([a, b, r() * 6.283, 1 / Math.pow(a * a + b * b, 0.62)]); }
  const N = 1100, acc = new Float32Array(n * n), T = Math.PI * 2; const K = 0.0135;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i + 0.5) / N, v = (j + 0.5) / N; let gx = 0, gy = 0; for (const [a, b, p, w] of W) { const s = Math.cos(T * (a * u + b * v) + p) * w; gx += a * s; gy += b * s; } let x = (u - gx * K) * n, y = (v - gy * K) * n; x = ((x % n) + n) % n; y = ((y % n) + n) % n; const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, jx = (ix + 1) % n, jy = (iy + 1) % n; acc[ix + iy * n] += (1 - fx) * (1 - fy); acc[jx + iy * n] += fx * (1 - fy); acc[ix + jy * n] += (1 - fx) * fy; acc[jx + jy * n] += fx * fy; }
  const m = N * N / (n * n), d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const v = Math.min(1, Math.pow(acc[i] / m / 3.2, 0.8)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v * 255; d[i * 4 + 3] = 255; }
  const t = tex2D(d, n, n, THREE.RGBAFormat, { repeat: true, mip: true }); t.anisotropy = 8; return t;
}

// 积云：每朵云在图集里占一格，按方位角/仰角贴在天上，缓慢横移
// 图集 12 格：每格 [烘焙时所在方位角, 宽高比]，光照方向随方位不同
export const CELLS = [[-46, 2.1], [-14, 2.0], [19, 2.5], [52, 2.1], [-84, 2.4], [96, 2.6], [-124, 2.2], [140, 2.35], [178, 2.4], [-30, 2.9], [34, 3.0], [-68, 3.2]];
export const CLOUDS = [ // [方位角(北 0 东正), 底仰角, 宽(度), 图集格]
  [-9, 0.9, 25, 1], [-37, 0.8, 21, 0], [17, 0.7, 21, 2], [-61, 1.0, 26, 4], [44, 1.0, 30, 3], [-23, 0.25, 11, 9], [5, 0.3, 10, 10], [29, 0.3, 12, 2], [-49, 0.3, 12, 11],
  [80, 0.9, 38, 5], [-98, 1.0, 40, 4], [-128, 1.2, 44, 6], [118, 1.0, 40, 5], [150, 1.0, 42, 7], [-168, 1.3, 46, 8],
  [-28, 19, 24, 9], [22, 23, 21, 10], [62, 17, 30, 3], [-74, 20, 26, 11], [-140, 22, 28, 6],
];
export async function loadClouds(url) { const t = await new THREE.TextureLoader().loadAsync(url); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; }
const SKY = /* glsl */`
uniform sampler2D uClouds; uniform vec4 uCl[${CLOUDS.length}]; uniform float uClC[${CLOUDS.length}]; uniform vec2 uClAtlas; uniform float uClOn;
vec3 skyFull(vec3 d, float lod){
  vec3 c = skyGrad(d); float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1.0, 1.0));
  if (d.y > 0.02) { // 卷云
    vec2 p = d.xz / (d.y + 0.22); p = mat2(0.86, 0.5, -0.5, 0.86) * p + vec2(0.0016, 0.0004) * uTime; vec2 w = (textureLod(uNoise, p * 0.11, 1.0).rg - 0.5) * 0.5;
    float s = textureLod(uNoise, vec2(p.x * 0.055, p.y * 0.42) + w * vec2(0.25, 0.7), 0.0).b, m = textureLod(uNoise, p * 0.07 + 0.31, 1.0).a; float a = smoothstep(0.50, 0.86, s) * smoothstep(0.46, 0.66, m) * smoothstep(0.03, 0.22, d.y); c = mix(c, vec3(1.0, 1.0, 1.0), a * 0.55);
  }
  if (uClOn > 0.5) for (int i = ${CLOUDS.length - 1}; i >= 0; i--) {
    vec4 k = uCl[i]; float dr = uTime * (k.y > 0.2 ? 0.00034 : k.w < 0.09 ? 0.00008 : 0.00016); float da = az - k.x - dr; da -= 6.2831853 * floor(da / 6.2831853 + 0.5); vec2 q = vec2(da / k.z + 0.5, (el - k.y) / k.w);
    if (q.x <= 0.0 || q.x >= 1.0 || q.y <= 0.0 || q.y >= 1.0) continue; float cx = mod(uClC[i], uClAtlas.x), cy = floor(uClC[i] / uClAtlas.x); vec2 u = (vec2(cx, uClAtlas.y - 1.0 - cy) + vec2(q.x, q.y) * 0.996 + 0.002) / uClAtlas;
    vec4 t = textureLod(uClouds, u, lod); vec3 cc = t.rgb / max(t.a, 0.004); cc = pow(cc, vec3(2.2)) * 1.12; float haze = exp(-max(el, 0.0) * 17.0); cc = mix(cc, vec3(0.74, 0.915, 0.985), haze * 0.62); c = mix(c, cc, t.a * (1.0 - haze * 0.18));
  }
  return c;
}`;
const FSV = /* glsl */`out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }`;
export const FULLTRI = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g; })();
export function makeSky(shared, cloudTex) {
  const D = Math.PI / 180, u = { ...shared, uClouds: { value: cloudTex }, uClOn: { value: cloudTex ? 1 : 0 }, uClAtlas: { value: new THREE.Vector2(4, 3) }, uCl: { value: CLOUDS.map(c => new THREE.Vector4(c[0] * D, c[1] * D, c[2] * D, c[2] / CELLS[c[3]][1] * D)) }, uClC: { value: CLOUDS.map(c => c[3]) } };
  const dome = new THREE.Mesh(FULLTRI, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthWrite: false, depthFunc: THREE.LessEqualDepth, uniforms: { ...u, uInv: { value: new THREE.Matrix4() } }, vertexShader: `uniform mat4 uInv; out vec3 vD; void main(){ vec4 a = uInv * vec4(position.xy, 1.0, 1.0); vD = a.xyz / a.w - cameraPosition; gl_Position = vec4(position.xy, 1.0, 1.0); }`, fragmentShader: `${COMMON} ${SKY} in vec3 vD; out vec4 o; void main(){ o = vec4(skyFull(normalize(vD), 0.0), 1.0); }` }));
  dome.frustumCulled = false; dome.renderOrder = 100;
  dome.onBeforeRender = (r, s, cam) => { dome.material.uniforms.uInv.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); };
  const pano = new THREE.WebGLRenderTarget(1024, 512, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, wrapS: THREE.RepeatWrapping });
  const pm = new THREE.Mesh(FULLTRI, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: u, vertexShader: FSV, fragmentShader: `${COMMON.replace('uniform float uFogK;', 'uniform float uFogK;')} ${SKY} in vec2 vUv; out vec4 o; void main(){ float a = (vUv.x - 0.5) * 2.0 * PI, e = (vUv.y - 0.5) * PI; vec3 d = vec3(sin(a) * cos(e), abs(sin(e)), -cos(a) * cos(e)); o = vec4(skyFull(d, 1.5), 1.0); }` })); pm.frustumCulled = false;
  const ps = new THREE.Scene(); ps.add(pm); return { dome, pano, panoScene: ps };
}
