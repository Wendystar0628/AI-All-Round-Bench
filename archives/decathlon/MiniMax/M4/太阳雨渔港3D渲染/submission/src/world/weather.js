// 天气与光照：天空、太阳/环境光、太阳雨、光柱、云影、彩虹、海雾、滴水、灯塔灯光
import * as THREE from 'three';
import { B, WATER_Y, WAREHOUSE, WAITROOM, LIGHTHOUSE } from './layout.js';
import { M, quad, merge, register, mesh as mkMesh } from '../core/geo.js';
import { U, GLSL_CLOUD, GLSL_WIND, MAT, ctex, toon } from '../core/toon.js';
import { cloudNoiseTex, glowTex } from '../core/textures.js';
import { RNG, TAU, lerp, hash1 } from '../core/util.js';
import { WIND } from './story.js';

const NOISE_GLSL = /* glsl */`
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){ return vn(p) * 0.5 + vn(p * 2.03 + 7.1) * 0.25 + vn(p * 4.1 + 3.3) * 0.125 + vn(p * 8.2 + 1.7) * 0.0625; }
`;

export const SUN = new THREE.Vector3(-0.657, 0.669, 0.345).normalize();
const LIGHT_DIR = SUN.clone().negate();

const CAUSTIC_GLSL = /* glsl */`
float caustic(vec2 uv, float time){
  vec2 p = mod(uv * 6.28318530718, 6.28318530718) - 250.0;
  vec2 i = vec2(p);
  float c = 1.0; float inten = 0.005;
  for (int n = 0; n < 5; n++) {
    float t = time * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
  }
  c /= 5.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}`;
/** 水面粼光（卡通化）：用于仓库天花板、船舱顶棚 */
export function makeCausticMat(op = 0.6, scale = 0.35) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uOp: { value: op }, uScale: { value: scale }, uCloudTex: U.uCloudTex, uCloud: U.uCloud, uBand: U.uBand, uSunDirW: U.uSunDirW, uDim: U.uDim, uMid: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */`varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`
      varying vec3 vWorld; uniform float uTime; uniform float uOp; uniform float uScale; uniform vec3 uMid;
      ${GLSL_CLOUD}
      ${CAUSTIC_GLSL}
      void main(){
        float c = caustic(vWorld.xz * uScale + vec2(vWorld.y * 0.2), uTime * 0.32);
        float a = (step(0.22, c) * 0.55 + step(0.5, c) * 0.45) * uOp * cloudShade(uMid);
        gl_FragColor = vec4(0.80, 0.97, 1.0, a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  return mat;
}

export function buildWeather(scene, base) {
  const out = { causticMat: makeCausticMat(), shaftMat: null };
  const rng = new RNG(404);
  U.uCloudTex.value = cloudNoiseTex();
  U.uSunDirW.value.copy(SUN);

  // ---- 光照 ----
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.955, 0.86), 0.52);
  sun.position.copy(SUN).multiplyScalar(70);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -33; sc.right = 33; sc.top = 33; sc.bottom = -33; sc.near = 20; sc.far = 130;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = 1.6;
  scene.add(sun); scene.add(sun.target);
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.92, 0.97, 1.0), new THREE.Color(0.46, 0.68, 0.78), 0.60);
  out.hemiBase = 0.60;
  scene.add(hemi);
  scene.add(new THREE.AmbientLight(new THREE.Color(0.85, 0.95, 1.0), 0.05));
  out.sun = sun; out.hemi = hemi;

  // ---- 天空 ----
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: SUN }, uTime: U.uTime, uDim: { value: 0 }, uVeil: { value: 0 } },
    vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir; uniform vec3 uSun; uniform float uTime; uniform float uDim; uniform float uVeil;
      ${NOISE_GLSL}
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 zen = vec3(0.56, 0.81, 0.92), hor = vec3(0.86, 0.955, 0.975), low = vec3(0.90, 0.955, 0.955);
        vec3 col = mix(hor, zen, pow(clamp(h, 0.0, 1.0), 0.5));
        col = mix(col, low, smoothstep(0.02, -0.3, h));
        vec2 cp = d.xz / (abs(d.y) + 0.25);
        float n = fbm(cp * 0.85 + vec2(uTime * 0.006, uTime * 0.0045));
        float c1 = smoothstep(0.50, 0.53, n), c2 = smoothstep(0.60, 0.63, n);
        float fade = smoothstep(-0.02, 0.16, h);
        col = mix(col, vec3(1.0), (c1 * 0.30 + c2 * 0.45) * fade);
        float sd = dot(d, uSun);
        float halo = pow(max(sd, 0.0), 90.0) * 0.55 + pow(max(sd, 0.0), 10.0) * 0.20;
        float disc = smoothstep(0.99905, 0.99935, sd);
        float veil = clamp(uVeil + c2 * 0.6, 0.0, 1.0);
        col += vec3(1.0, 0.94, 0.78) * halo * (1.0 - veil * 0.85);
        col = mix(col, vec3(1.0, 0.99, 0.93), disc * (1.0 - veil));
        col = mix(col, col * vec3(0.74, 0.82, 0.90), uDim);
        gl_FragColor = vec4(col, 0.0);
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: true,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), skyMat);
  sky.frustumCulled = false; sky.layers.set(3); sky.renderOrder = -10;
  scene.add(sky);
  out.sky = sky; out.skyMat = skyMat;

  // ---- 太阳雨 ----
  const NR = 9000;
  const rg = new THREE.InstancedBufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  rg.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(NR * 4);
  for (let i = 0; i < NR * 4; i++) seed[i] = rng.next();
  rg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  rg.instanceCount = NR;
  const rainMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uRain: { value: 0.7 }, uFall: { value: new THREE.Vector3(0.22, -1, 0.14) },
      uCloudTex: U.uCloudTex, uCloud: U.uCloud, uBand: U.uBand, uSunDirW: U.uSunDirW, uDim: U.uDim,
      uBoxMin: { value: new THREE.Vector3(-21, WATER_Y, -21) }, uBoxSize: { value: new THREE.Vector3(42, 21, 42) },
    },
    vertexShader: /* glsl */`
      attribute vec4 aSeed;
      uniform float uTime; uniform float uRain; uniform vec3 uFall; uniform vec3 uBoxMin; uniform vec3 uBoxSize;
      uniform sampler2D uCloudTex; uniform vec3 uCloud; uniform vec4 uBand; uniform vec3 uSunDirW; uniform float uDim;
      varying float vA; varying float vV;
      float hash11(float n){ return fract(sin(n * 91.345) * 47453.5453); }
      void main(){
        vec3 dirv = normalize(uFall);
        float speed = 13.0 + 6.0 * aSeed.w;
        float span = uBoxSize.y / -dirv.y;
        float cyc = fract(aSeed.y + uTime * speed / span);
        vec3 p = vec3(uBoxMin.x + aSeed.x * uBoxSize.x, uBoxMin.y + uBoxSize.y, uBoxMin.z + aSeed.z * uBoxSize.z) + dirv * (cyc * span);
        p.xz = uBoxMin.xz + mod(p.xz - uBoxMin.xz, uBoxSize.xz);
        float len = 0.45 + 0.5 * aSeed.w;
        vec3 a = p, b = p - dirv * len;
        vec3 toCam = cameraPosition - p;
        float dist = length(toCam);
        vec3 side = normalize(cross(dirv, toCam));
        float width = max(0.011, dist * 0.00075);
        vec3 wp = mix(a, b, position.y) + side * position.x * width;
        // 建筑内不下雨
        bool roof = (wp.x > ${WAREHOUSE.x0.toFixed(1)} && wp.x < ${WAREHOUSE.x1.toFixed(1)} && wp.z > ${WAREHOUSE.z0.toFixed(1)} && wp.z < ${WAREHOUSE.z1.toFixed(1)} && wp.y < 5.2)
          || (wp.x > ${WAITROOM.x0.toFixed(1)} && wp.x < ${WAITROOM.x1.toFixed(1)} && wp.z > ${WAITROOM.z0.toFixed(1)} && wp.z < ${WAITROOM.z1.toFixed(1)} && wp.y < 3.4);
        float on = step(aSeed.w * 0.999, uRain);
        float tw = hash11(floor(uTime * 7.0) + aSeed.x * 311.0 + aSeed.z * 97.0);
        vec2 cp = p.xz - p.y * uSunDirW.xz / max(uSunDirW.y, 0.25);
        float n = texture2D(uCloudTex, cp * 0.0105 + uCloud.xy).r;
        float d = dot(cp, uBand.xy) - uBand.z + (n - 0.5) * 18.0;
        float cover = max(smoothstep(0.615, 0.64, n) * uCloud.z, smoothstep(-13.0, -12.0, d) * (1.0 - smoothstep(12.0, 13.0, d)) * uBand.w);
        float lit = (1.0 - cover * 0.8) * uDim;
        vA = on * (roof ? 0.0 : 1.0) * (0.38 + 0.5 * lit) * (0.55 + 0.45 * tw) * smoothstep(1.0, 3.5, dist);
        vV = position.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying float vA; varying float vV;
      void main(){
        float a = vA * smoothstep(0.0, 0.25, vV) * smoothstep(1.0, 0.6, vV);
        gl_FragColor = vec4(1.0, 0.93, 0.70, a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const rain = new THREE.Mesh(rg, rainMat);
  rain.frustumCulled = false; rain.layers.set(1); rain.renderOrder = 8;
  scene.add(rain);
  out.rain = rain; out.rainMat = rainMat;

  // ---- 光柱材质 ----
  const shaftMat = (opacity) => new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uOp: { value: opacity }, uCloudTex: U.uCloudTex, uCloud: U.uCloud, uBand: U.uBand, uSunDirW: U.uSunDirW, uDim: U.uDim, uMid: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */`attribute float aT; varying float vT; varying vec3 vWorld; void main(){ vT = aT; vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`
      varying float vT; varying vec3 vWorld; uniform float uOp; uniform vec3 uMid;
      ${GLSL_CLOUD}
      void main(){
        float cs = cloudShade(uMid);
        float a = uOp * cs * (1.0 - 0.45 * vT) * smoothstep(0.0, 0.04, vT);
        gl_FragColor = vec4(1.0, 0.92, 0.66, a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });

  // ---- 仓库高窗光柱 ----
  {
    const W = WAREHOUSE, zs = W.highZ;
    const geos = [], mids = [];
    const beam = (x, y0, y1, zc, zw, floorY, mat) => {
      const k = (y) => (y - floorY) / -LIGHT_DIR.y;
      const mk = (y, z) => { const s = k(y); return [x + LIGHT_DIR.x * s, floorY, z + LIGHT_DIR.z * s]; };
      const n = [[x, y0, zc - zw], [x, y0, zc + zw], [x, y1, zc + zw], [x, y1, zc - zw]];
      const f = [mk(y0, zc - zw), mk(y0, zc + zw), mk(y1, zc + zw), mk(y1, zc - zw)];
      const pos = [], at = [];
      const face = (a, b, c, d) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); };
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face(n[i], n[j], f[j], f[i]); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const at2 = new Float32Array(pos.length / 3);
      for (let i = 0; i < 4; i++) { at2.set([0, 0, 1, 0, 1, 1], i * 6); }
      g.setAttribute('aT', new THREE.BufferAttribute(at2, 1));
      return g;
    };
    const mat = shaftMat(0.16);
    for (const zc of zs) {
      const g = beam(W.x0 + 0.06, 3.74, 4.22, zc, 0.4, 0.02);
      const m = new THREE.Mesh(g, mat); m.layers.set(1); m.renderOrder = 6; m.frustumCulled = false;
      scene.add(m);
    }
    mat.uniforms.uMid.value.set(W.x0 + 3.5, 2.0, (W.z0 + W.z1) / 2 - 1.5);
    out.shaftMat = mat;
    out.shaftMatFn = shaftMat;
    // 南墙高窗光柱
    const mat2 = shaftMat(0.13);
    for (const xc of [W.x0 + 2.2, W.x0 + 4.6, W.x0 + 6.8]) {
      const z = W.z1 - 0.06, y0 = 3.35, y1 = 3.85, xw = 0.42;
      const k = (y) => y / -LIGHT_DIR.y;
      const mk = (y, x) => { const s = k(y); return [x + LIGHT_DIR.x * s, 0.02, z + LIGHT_DIR.z * s]; };
      const n = [[xc - xw, y0, z], [xc + xw, y0, z], [xc + xw, y1, z], [xc - xw, y1, z]];
      const f = [mk(y0, xc - xw), mk(y0, xc + xw), mk(y1, xc + xw), mk(y1, xc - xw)];
      const pos = [], at2 = [];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; pos.push(...n[i], ...n[j], ...f[j], ...n[i], ...f[j], ...f[i]); at2.push(0, 0, 1, 0, 1, 1); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aT', new THREE.Float32BufferAttribute(at2, 1));
      const m = new THREE.Mesh(g, mat2); m.layers.set(1); m.renderOrder = 6; m.frustumCulled = false;
      scene.add(m);
    }
    mat2.uniforms.uMid.value.set(W.x0 + 4.5, 2.0, W.z1 - 2.0);
    // 光柱中闪亮的雨丝
    const NM = 150;
    const mg = new THREE.InstancedBufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    mg.setIndex([0, 1, 2, 0, 2, 3]);
    const ms = new Float32Array(NM * 4);
    for (let i = 0; i < NM * 4; i++) ms[i] = rng.next();
    mg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(ms, 4));
    mg.instanceCount = NM;
    const motes = new THREE.Mesh(mg, new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uOp: { value: 1 }, uCloudTex: U.uCloudTex, uCloud: U.uCloud, uBand: U.uBand, uSunDirW: U.uSunDirW, uDim: U.uDim, uMid: mat.uniforms.uMid },
      vertexShader: /* glsl */`
        attribute vec4 aSeed; uniform float uTime; varying float vA;
        float hash11(float n){ return fract(sin(n * 91.345) * 47453.5453); }
        void main(){
          float idx = floor(aSeed.x * 7.0);
          float zc = idx < 3.5 ? ${WAREHOUSE.z0.toFixed(2)} + 1.05 + idx * 1.7 : ${WAREHOUSE.x0.toFixed(2)} + 2.2 + (idx - 4.0) * 2.3;
          vec3 start = idx < 3.5 ? vec3(${(WAREHOUSE.x0 + 0.06).toFixed(2)}, mix(3.74, 4.22, aSeed.y), zc + (aSeed.z - 0.5) * 0.8) : vec3(zc + (aSeed.z - 0.5) * 0.84, mix(3.35, 3.85, aSeed.y), ${(WAREHOUSE.z1 - 0.06).toFixed(2)});
          float span = start.y / 0.669;
          float cyc = fract(aSeed.w + uTime * (0.30 + 0.2 * aSeed.y));
          vec3 p = start + vec3(${LIGHT_DIR.x.toFixed(4)}, ${LIGHT_DIR.y.toFixed(4)}, ${LIGHT_DIR.z.toFixed(4)}) * (cyc * span);
          vec3 dirv = vec3(${LIGHT_DIR.x.toFixed(4)}, ${LIGHT_DIR.y.toFixed(4)}, ${LIGHT_DIR.z.toFixed(4)});
          vec3 toCam = cameraPosition - p;
          vec3 side = normalize(cross(dirv, toCam));
          float len = 0.16 + 0.14 * aSeed.z;
          vec3 wp = mix(p, p - dirv * len, position.y) + side * position.x * 0.014;
          float tw = step(0.45, hash11(floor(uTime * 5.0) + aSeed.x * 517.0));
          vA = tw * smoothstep(0.0, 0.08, cyc) * smoothstep(1.0, 0.85, cyc);
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
          if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */`varying float vA; void main(){ gl_FragColor = vec4(1.0, 0.95, 0.75, vA * 0.95); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    motes.frustumCulled = false; motes.layers.set(1); motes.renderOrder = 7;
    scene.add(motes);
    out.motes = motes;
  }

  // ---- 天空云隙光柱（丁达尔光） ----
  {
    const N = 6, mat = shaftMat(0.085);
    const pos = [], at = [], sid = [];
    const rays = [[-17, -14, 3.2], [-11, -9, 4.6], [-5, -15, 2.6], [-14, -3, 3.6], [1, -12, 3.0], [-8, 2, 2.4]];
    rays.forEach(([x, z, w], i) => {
      const top = new THREE.Vector3(x + LIGHT_DIR.x * -48, 40, z + LIGHT_DIR.z * -48);
      const bot = top.clone().addScaledVector(LIGHT_DIR, 62);
      const o = pos.length / 3;
      pos.push(top.x, top.y, top.z, top.x, top.y, top.z, bot.x, bot.y, bot.z, bot.x, bot.y, bot.z);
      at.push(0, 0, 1, 1); sid.push(-w, w, w, -w);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos.slice(o * 3), 3));
      g.setAttribute('aT', new THREE.Float32BufferAttribute(at.slice(o), 1));
      g.setAttribute('aSide', new THREE.Float32BufferAttribute(sid.slice(o), 1));
      const m = new THREE.Mesh(g, mat.clone());
      m.material.uniforms.uCloudTex = U.uCloudTex; m.material.uniforms.uCloud = U.uCloud; m.material.uniforms.uBand = U.uBand; m.material.uniforms.uSunDirW = U.uSunDirW; m.material.uniforms.uDim = U.uDim; m.material.uniforms.uTime = U.uTime;
      m.material.uniforms.uMid.value.set(x + LIGHT_DIR.x * 20, 12, z + LIGHT_DIR.z * 20);
      m.material.uniforms.uOp.value = 0.05 + 0.035 * hash1(i * 3.3);
      m.layers.set(1); m.renderOrder = 5; m.frustumCulled = false;
      m.userData.base = m.material.uniforms.uOp.value; m.userData.ph = i * 1.9;
      // 轴向公告板
      m.material.vertexShader = /* glsl */`
        attribute float aT; attribute float aSide; varying float vT; varying vec3 vWorld; uniform float uTime;
        void main(){
          vT = aT;
          vec3 L = vec3(${LIGHT_DIR.x.toFixed(4)}, ${LIGHT_DIR.y.toFixed(4)}, ${LIGHT_DIR.z.toFixed(4)});
          vec3 c = position;
          vec3 toCam = normalize(cameraPosition - c);
          vec3 side = normalize(cross(L, toCam));
          vec3 wp = c + side * aSide * 0.5 * mix(0.8, 1.5, aT);
          vWorld = wp;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`;
      scene.add(m);
      (out.godRays || (out.godRays = [])).push(m);
    });
  }

  // ---- 彩虹 ----
  {
    const R = 46, cx = -16, cy = -40, cz = -78;
    const g = new THREE.RingGeometry(R - 3.2, R, 96, 1, Math.PI * 0.12, Math.PI * 0.76);
    const rb = new THREE.ShaderMaterial({
      uniforms: { uOp: { value: 0 }, uTime: U.uTime },
      vertexShader: /* glsl */`varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        varying vec2 vP; uniform float uOp;
        void main(){
          float r = length(vP);
          float t = (r - ${(R - 3.2).toFixed(1)}) / 3.2;
          vec3 c = t < 0.17 ? vec3(0.62, 0.56, 0.90) : t < 0.34 ? vec3(0.45, 0.70, 0.95) : t < 0.52 ? vec3(0.50, 0.88, 0.66) : t < 0.70 ? vec3(0.98, 0.93, 0.52) : t < 0.86 ? vec3(0.99, 0.74, 0.45) : vec3(0.97, 0.52, 0.52);
          float ang = atan(vP.y, vP.x);
          float fade = smoothstep(0.38, 0.75, ang) * smoothstep(${Math.PI.toFixed(4)} - 0.38, ${Math.PI.toFixed(4)} - 0.75, ang);
          float a = uOp * fade * (0.55 + 0.45 * smoothstep(0.0, 0.6, t));
          gl_FragColor = vec4(mix(c, vec3(1.0), 0.25), a);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(g, rb);
    m.position.set(cx, cy, cz); m.layers.set(1); m.renderOrder = -5; m.frustumCulled = false;
    scene.add(m);
    out.rainbow = m; out.rainbowMat = rb;
  }

  // ---- 海雾（色块化薄雾带） ----
  {
    const tex = ctex(512, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const r2 = new RNG(9);
      const layer = (alpha, n, ymin, ymax, rmin, rmax) => {
        g.fillStyle = `rgba(255,255,255,${alpha})`;
        for (let i = 0; i < n; i++) { g.beginPath(); g.ellipse(r2.range(40, w - 40), r2.range(ymin, ymax), r2.range(rmin, rmax), r2.range(8, 18), 0, 0, TAU); g.fill(); }
      };
      layer(0.35, 16, 52, 84, 50, 110);
      layer(0.45, 12, 56, 78, 36, 80);
      g.globalCompositeOperation = 'destination-in';
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.18, 'rgba(0,0,0,1)'); gr.addColorStop(0.82, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
    }, { srgb: false });
    out.mist = [];
    for (const [x, z, s, ph] of [[-14, -16.8, 15, 0], [-4, -17.4, 13, 1.7], [3.5, -16.4, 10, 3.1], [-9, -14.6, 11, 4.4]]) {
      const sm = new THREE.SpriteMaterial({ map: tex, color: 0xf2fbfb, transparent: true, opacity: 0.3, depthWrite: false, fog: false });
      const sp = new THREE.Sprite(sm);
      sp.position.set(x, 0.5, z); sp.scale.set(s, s * 0.22, 1);
      sp.layers.set(1); sp.renderOrder = 7;
      sp.userData = { x, ph, base: 0.3 };
      scene.add(sp); out.mist.push(sp);
    }
  }

  // ---- 灯塔灯光 ----
  {
    const lh = base.lighthouse;
    const gm = new THREE.SpriteMaterial({ map: glowTex('rgba(255,244,200,1)'), color: 0xfff0c0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const glow = new THREE.Sprite(gm); glow.position.set(lh.x, lh.y, lh.z); glow.scale.set(3.2, 3.2, 1);
    glow.layers.set(1); glow.renderOrder = 9; scene.add(glow);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 14, 1.3, 0, 14, -1.3, 0, 0, 0, 0, 14, -1.3, 0, 14, 1.3, 0], 3));
    bg.setAttribute('aT', new THREE.Float32BufferAttribute([0, 1, 1, 0, 1, 1], 1));
    const bm = new THREE.ShaderMaterial({
      uniforms: { uOp: { value: 0 } },
      vertexShader: `attribute float aT; varying float vT; void main(){ vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vT; uniform float uOp; void main(){ gl_FragColor = vec4(1.0, 0.94, 0.72, uOp * (1.0 - vT) * 0.5); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const beams = new THREE.Group();
    const b1 = new THREE.Mesh(bg, bm), b2 = new THREE.Mesh(bg, bm); b2.rotation.y = Math.PI;
    b1.layers.set(1); b2.layers.set(1); b1.renderOrder = 9; b2.renderOrder = 9; b1.frustumCulled = false; b2.frustumCulled = false;
    beams.add(b1, b2); beams.position.set(lh.x, lh.y, lh.z); scene.add(beams);
    out.lighthouseGlow = { glow, beams, bm, lampMat: lh.lampMat };
  }

  // ---- 滴水 ----
  {
    const N = 40;
    const im = register(new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), toon({ color: 0xeafcff, spec: 1.0, specT: 0.3, shin: 60, edge: 0.5 }), N));
    im.layers.set(0); im.frustumCulled = false; im.castShadow = false;
    scene.add(im);
    const list = [];
    const m = new THREE.Matrix4();
    const G = 9.0;
    out.drips = {
      im, list, N,
      add(x, y, z, period, phase, landY = 0, size = 0.034) {
        const fall = Math.sqrt(Math.max(0.02, 2 * (y - landY) / G));
        const i = list.length % N;
        list.push({ x, y, z, period, phase, size, landY, fall, i });
        return { x, z, landY, period, phase, fall, i };
      },
      update(t) {
        for (let i = 0; i < N; i++) {
          const d = list[i];
          let s = 0, py = -50, px = 0, pz = 0;
          if (d) {
            const tl = (((t - d.phase) % d.period) + d.period) % d.period;
            const grow = 1.5, tDetach = d.period - d.fall;
            if (tl > tDetach - grow && tl <= tDetach) { s = d.size * (0.25 + 0.75 * (tl - (tDetach - grow)) / grow); py = d.y - s * 0.8; px = d.x; pz = d.z; }
            else if (tl > tDetach) { const tf = tl - tDetach; const yy = d.y - 0.5 * G * tf * tf; if (yy > d.landY) { s = d.size * 0.9; py = yy; px = d.x; pz = d.z; } }
          }
          m.makeScale(s || 1e-4, (s || 1e-4) * 1.25, s || 1e-4); m.setPosition(px, py, pz);
          im.setMatrixAt(i, m);
        }
        im.instanceMatrix.needsUpdate = true;
      },
    };
  }

  out.update = (st, t) => {
    // 云影
    U.uCloud.value.set(t * 0.0014 * WIND.dx, t * 0.0014 * WIND.dz, 0.42);
    U.uBand.value.set(WIND.dx, WIND.dz, st.bandPos, st.bandAmt);
    U.uDim.value = 1 - st.dim * 0.62;
    U.uGustT.value = st.gustT;
    U.uFogColor.value.setRGB(lerp(0.90, 0.80, st.dim), lerp(0.96, 0.87, st.dim), lerp(0.97, 0.92, st.dim));
    U.uSkyColor.value.setRGB(lerp(0.93, 0.84, st.dim), lerp(0.97, 0.90, st.dim), lerp(0.98, 0.95, st.dim));
    skyMat.uniforms.uDim.value = st.dim * 0.75;
    skyMat.uniforms.uVeil.value = Math.max(st.dim * 0.9, st.bandAmt * 0.0);
    hemi.intensity = out.hemiBase * (1 - st.dim * 0.12);
    // 雨
    rainMat.uniforms.uRain.value = st.rain;
    const slant = 0.16 + 0.34 * Math.min(1, Math.max(0, (st.gustT + 2) / 6)) * (st.gustT > -2 && st.gustT < 14 ? 1 : 0) * (st.gustAmp || 0);
    const sl = 0.17 + 0.05 * Math.sin(t * 0.21) + slant;
    rainMat.uniforms.uFall.value.set(WIND.dx * sl, -1, WIND.dz * sl);
    // 彩虹
    out.rainbowMat.uniforms.uOp.value = st.rainbow * 0.34;
    out.rainbow.visible = st.rainbow > 0.005;
    // 云隙光柱随时间明灭
    for (const m of out.godRays) m.material.uniforms.uOp.value = m.userData.base * (0.55 + 0.45 * Math.sin(t * 0.11 + m.userData.ph));
    // 海雾
    for (const sp of out.mist) {
      const u = sp.userData;
      sp.position.x = u.x + Math.sin(t * 0.035 + u.ph) * 2.2;
      sp.material.opacity = u.base * (0.75 + 0.25 * Math.sin(t * 0.07 + u.ph * 2));
    }
    // 灯塔
    const L = out.lighthouseGlow;
    L.glow.material.opacity = st.lamp * 0.95; L.glow.visible = st.lamp > 0.01;
    L.bm.uniforms.uOp.value = st.lamp; L.beams.visible = st.lamp > 0.01;
    L.beams.rotation.y = t * 1.1;
    L.lampMat.uniforms.uOn.value = st.lamp;
    out.drips.update(t);
  };
  return out;
}
