// weather.js — sun-shower choreography: rain streaks, drips, cloud shadows, gust front, sea light shafts,
// far mist, rainbow, lighthouse lamp. Everything is a pure function of world time (plus tiny trigger state).
import * as THREE from 'three';
import { U, LAYER, GLSL_COMMON, sharedUniforms, lin } from './core.js';
import { L } from './layout.js';
import { Beam } from './buildings.js';

export const LOOP = 300;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// rain intensity 0.3 .. 0.96: light around w=4, 34, 64 ... ; heavier around w=19, 49 ...
export const rainAt = (w) => 0.60 + 0.30 * Math.cos(2 * Math.PI * (w - 19) / 30) + 0.06 * Math.sin(2 * Math.PI * w / 11);
const CLOUDS = [{ t: 9, r: 17, s: 0.85 }, { t: 57, r: 19, s: 1.0, lamp: true }, { t: 100, r: 16, s: 0.8 }, { t: 143, r: 18, s: 0.9 }, { t: 190, r: 16, s: 0.8 }, { t: 232, r: 19, s: 1.0, lamp: true }, { t: 275, r: 17, s: 0.85 }];
const GUSTS = [33.2, 79, 123, 168, 210, 256];
const CLOUD_SPEED = 5.5;

const QUAD = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

const RAIN_VS = /* glsl */`
attribute vec4 aSeed;
uniform vec3 uBoxMin; uniform vec3 uBoxSize; uniform vec3 uFall; uniform float uPixel; uniform float uRainAmt;
uniform vec4 uShaft[3];
varying float vAlpha; varying vec2 vUv; varying float vBack; varying float vShaft;
${GLSL_COMMON}
void main() {
  vec3 p = aSeed.xyz * uBoxSize + uFall * uTime;
  p = mod(p, uBoxSize) + uBoxMin;
  float g = gustAt(p);
  vec3 dir = normalize(uFall + vec3(uWindDir.x, 0.0, uWindDir.y) * g * 8.0);
  float len = 0.5 + fract(aSeed.w * 7.31) * 0.55;
  vec3 toCam = cameraPosition - p; float dist = length(toCam); vec3 vdir = toCam / dist;
  vec3 side = normalize(cross(dir, vdir));
  float w = max(0.014, dist * uPixel * 1.2);
  vec3 wp = p + dir * ((uv.y - 0.5) * len) + side * ((uv.x - 0.5) * w);
  float vis = smoothstep(aSeed.w - 0.05, aSeed.w + 0.02, uRainAmt);
  float ground = ((p.x < -11.0 && p.z > -10.0) || p.z > 8.0) ? 1.6 : 0.0;
  vis *= step(ground + 0.05, p.y);
  // not inside the two buildings
  if ((p.x > -19.9 && p.x < -13.5 && p.z > 8.0 && p.z < 15.0 && p.y < 6.6) || (p.x > -19.9 && p.x < -15.5 && p.z > -1.0 && p.z < 6.0 && p.y < 4.7)) vis = 0.0;
  float edge = smoothstep(0.0, 2.5, min(min(p.x - uBoxMin.x, uBoxMin.x + uBoxSize.x - p.x), min(p.z - uBoxMin.z, uBoxMin.z + uBoxSize.z - p.z)));
  float sh = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 q = p.xz - uSunDir.xz * (p.y / max(uSunDir.y, 0.2)) - uShaft[i].xy;
    sh = max(sh, smoothstep(uShaft[i].z, uShaft[i].z * 0.55, length(q)));
  }
  vShaft = sh;
  vAlpha = vis * edge * (0.45 + 0.55 * fract(aSeed.w * 13.7)) * (1.0 + sh * 1.6);
  vBack = pow(max(dot(-vdir, uSunDir), 0.0), 3.0);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const RAIN_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying float vAlpha; varying vec2 vUv; varying float vBack; varying float vShaft;
uniform vec3 uColor; uniform float uAmt;
${GLSL_COMMON}
void main() {
  float a = vAlpha * smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.55, vUv.y) * (1.0 - abs(vUv.x - 0.5) * 1.5);
  a *= uAmt * (0.55 + 0.45 * uSunVis) * (1.0 + vBack * 1.4);
  vec3 col = mix(uColor, vec3(1.0, 0.95, 0.78), clamp(vShaft + vBack * 0.5, 0.0, 1.0));
  gl_FragColor = vec4(col * a, 1.0);
  gNormal = vec4(0.0);
}`;

const DRIP_VS = /* glsl */`
attribute vec3 aPos; attribute vec4 aParam;
uniform float uPixel; uniform float uRainAmt; uniform float uTime;
varying vec2 vUv; varying float vA;
void main() {
  float tau = mod(uTime + aParam.x, aParam.y);
  float fallT = sqrt(2.0 * max(aParam.z - aPos.y, 0.01) / 9.8);
  float hang = 0.45;
  float vis = step(aParam.w, uRainAmt);
  vec3 p = aPos; float sy = 0.035; float sx = 0.022;
  if (tau < hang) { sy *= 0.4 + 0.6 * tau / hang; sx *= 0.5 + 0.5 * tau / hang; }
  else if (tau < hang + fallT) { float t2 = tau - hang; p.y -= 4.9 * t2 * t2; sy = 0.11; sx = 0.02; }
  else vis = 0.0;
  vec3 toCam = cameraPosition - p; float dist = length(toCam); vec3 vdir = toCam / dist;
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), vdir));
  float w = max(sx, dist * uPixel * 1.3);
  vec3 wp = p + vec3(0.0, (uv.y - 0.5) * sy, 0.0) + side * ((uv.x - 0.5) * w);
  vA = vis; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const DRIP_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying vec2 vUv; varying float vA;
uniform vec3 uColor; uniform float uAmt;
void main() {
  vec2 c = vUv - 0.5; float d = length(c * vec2(1.0, 0.7));
  float a = smoothstep(0.5, 0.25, d) * vA * uAmt;
  gl_FragColor = vec4(uColor * a, 1.0);
  gNormal = vec4(0.0);
}`;
const RING_VS = /* glsl */`
attribute vec3 aPos; attribute vec4 aParam;
uniform float uPixel; uniform float uRainAmt; uniform float uTime;
varying vec2 vUv; varying float vA; varying float vT;
void main() {
  float tau = mod(uTime + aParam.x, aParam.y);
  float fallT = sqrt(2.0 * max(aParam.z - aPos.y, 0.01) / 9.8) + 0.45;
  float t = (tau - fallT) / 0.55;
  float vis = step(aParam.w, uRainAmt) * step(0.0, t) * step(t, 1.0);
  float r = 0.05 + t * 0.3;
  vec3 wp = vec3(aPos.x + (uv.x - 0.5) * 2.0 * r, aParam.z + 0.012, aPos.z + (uv.y - 0.5) * 2.0 * r);
  vA = vis * (1.0 - t); vT = t; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const RING_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying vec2 vUv; varying float vA; varying float vT;
uniform vec3 uColor; uniform float uAmt;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float ring = smoothstep(0.62, 0.72, d) * smoothstep(1.0, 0.88, d);
  gl_FragColor = vec4(uColor * ring * vA * uAmt, 1.0);
  gNormal = vec4(0.0);
}`;

const MIST_VS = /* glsl */`
varying vec2 vUv; varying vec3 vWp;
void main() { vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const MIST_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying vec2 vUv; varying vec3 vWp;
uniform float uAmt; uniform vec3 uColor; uniform float uSeed;
${GLSL_COMMON}
void main() {
  vec2 q = vec2(vWp.x * 0.09 + vWp.z * 0.05 + uTime * 0.012 + uSeed, vUv.y * 1.6 + uSeed * 3.0);
  float n = fbm(q) * 0.75 + vnoise(q * 2.3 + 4.0) * 0.25;
  float band = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.45, vUv.y) * smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
  float m = smoothstep(0.36, 0.42, n * band + band * 0.22) * 0.6 + smoothstep(0.52, 0.57, n * band + band * 0.22) * 0.4;
  gl_FragColor = vec4(uColor, m * uAmt);
  gNormal = vec4(0.0);
}`;

const BOW_VS = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BOW_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying vec2 vUv;
uniform float uAmt;
${GLSL_COMMON}
void main() {
  vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y * 1.25);
  float r = length(p);
  float t = (r - 0.78) / 0.2;                 // 0 inner (violet) .. 1 outer (red)
  vec3 col = mix(vec3(0.45, 0.35, 0.95), vec3(0.25, 0.75, 0.95), smoothstep(0.0, 0.3, t));
  col = mix(col, vec3(0.35, 0.95, 0.45), smoothstep(0.3, 0.5, t));
  col = mix(col, vec3(1.0, 0.92, 0.3), smoothstep(0.5, 0.72, t));
  col = mix(col, vec3(1.0, 0.38, 0.3), smoothstep(0.72, 1.0, t));
  float a = smoothstep(0.0, 0.14, t) * smoothstep(1.0, 0.86, t) * smoothstep(0.0, 0.16, p.y);
  a *= 0.75 + 0.25 * step(0.5, fract(t * 6.0));
  gl_FragColor = vec4(col, a * uAmt);
  gNormal = vec4(0.0);
}`;

const GLOW_VS = /* glsl */`
uniform float uSize;
varying vec2 vUv;
void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += (uv - 0.5) * uSize; gl_Position = projectionMatrix * mv; }`;
const GLOW_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying vec2 vUv; uniform vec3 uColor; uniform float uAmt;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = (smoothstep(1.0, 0.0, d) * 0.5 + smoothstep(0.42, 0.0, d)) * uAmt;
  float star = smoothstep(0.06, 0.0, abs(vUv.x - 0.5)) * smoothstep(1.0, 0.2, d) + smoothstep(0.06, 0.0, abs(vUv.y - 0.5)) * smoothstep(1.0, 0.2, d);
  gl_FragColor = vec4(uColor * (a + star * 0.6 * uAmt), 1.0);
  gNormal = vec4(0.0);
}`;

export function createWeather(scene, M, ctx) {
  const W = { pixel: 0.0005 };
  const sunTravel = U.uSunDir.value.clone().multiplyScalar(-1);
  const add = (mesh, order) => { mesh.layers.set(LAYER.NOREFL); mesh.renderOrder = order; mesh.frustumCulled = false; scene.add(mesh); return mesh; };

  // ---- rain ----
  const NR = 6500;
  const rg = QUAD();
  const seeds = new Float32Array(NR * 4);
  let s = 12345; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < NR * 4; i++) seeds[i] = rnd();
  rg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  rg.instanceCount = NR;
  const wind = U.uWindDir.value;
  const rainMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms({
      uBoxMin: { value: new THREE.Vector3(-21.5, -0.4, -21.5) }, uBoxSize: { value: new THREE.Vector3(43, 25, 43) },
      uFall: { value: new THREE.Vector3(wind.x * 2.6, -11.5, wind.y * 2.6) }, uPixel: { value: 0.0005 }, uRainAmt: { value: 0.6 },
      uColor: { value: lin(0xfff0cc) }, uAmt: { value: 0.5 }, uShaft: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    }),
    vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  W.rain = add(new THREE.Mesh(rg, rainMat), 6);

  // ---- drips ----
  const emitters = ctx.drips.slice();
  const ND = emitters.length;
  const dg = QUAD(), ringG = QUAD();
  const aPos = new Float32Array(ND * 3), aParam = new Float32Array(ND * 4);
  emitters.forEach((e, i) => {
    aPos[i * 3] = e.p[0]; aPos[i * 3 + 1] = e.p[1]; aPos[i * 3 + 2] = e.p[2];
    aParam[i * 4] = rnd() * 10; aParam[i * 4 + 1] = 2.4 + rnd() * 3.6; aParam[i * 4 + 2] = e.ground; aParam[i * 4 + 3] = 0.25 + rnd() * 0.75;
  });
  dg.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3)); dg.setAttribute('aParam', new THREE.InstancedBufferAttribute(aParam, 4)); dg.instanceCount = ND;
  ringG.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3)); ringG.setAttribute('aParam', new THREE.InstancedBufferAttribute(aParam, 4)); ringG.instanceCount = ND;
  const dripMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uPixel: { value: 0.0005 }, uRainAmt: rainMat.uniforms.uRainAmt, uColor: { value: lin(0xfff4d6) }, uAmt: { value: 0.95 } },
    vertexShader: DRIP_VS, fragmentShader: DRIP_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const ringMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uPixel: { value: 0.0005 }, uRainAmt: rainMat.uniforms.uRainAmt, uColor: { value: lin(0xffffff) }, uAmt: { value: 0.5 } },
    vertexShader: RING_VS, fragmentShader: RING_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  W.drips = add(new THREE.Mesh(dg, dripMat), 6);
  W.rings = add(new THREE.Mesh(ringG, ringMat), 5);
  W.addDrips = (list) => {
    // extend the emitter list at runtime (boat gunwales etc.)
    const n = ND + list.length, p2 = new Float32Array(n * 3), q2 = new Float32Array(n * 4);
    p2.set(aPos); q2.set(aParam);
    list.forEach((e, i) => { const k = ND + i; p2[k * 3] = e.p[0]; p2[k * 3 + 1] = e.p[1]; p2[k * 3 + 2] = e.p[2]; q2[k * 4] = rnd() * 10; q2[k * 4 + 1] = 2.4 + rnd() * 3.6; q2[k * 4 + 2] = e.ground; q2[k * 4 + 3] = 0.25 + rnd() * 0.75; });
    dg.setAttribute('aPos', new THREE.InstancedBufferAttribute(p2, 3)); dg.setAttribute('aParam', new THREE.InstancedBufferAttribute(q2, 4)); dg.instanceCount = n;
    ringG.setAttribute('aPos', new THREE.InstancedBufferAttribute(p2, 3)); ringG.setAttribute('aParam', new THREE.InstancedBufferAttribute(q2, 4)); ringG.instanceCount = n;
  };

  // ---- sea light shafts (crepuscular rays through cloud gaps) ----
  const SHAFTS = [{ x: 12.5, z: -15.5, r: 1.7 }, { x: 3.0, z: -4.5, r: 1.3 }, { x: 15.5, z: -3.0, r: 1.5 }];
  W.shafts = SHAFTS.map((sh) => {
    const c = [[sh.x - sh.r, 17, sh.z - sh.r], [sh.x + sh.r, 17, sh.z - sh.r], [sh.x + sh.r, 17, sh.z + sh.r], [sh.x - sh.r, 17, sh.z + sh.r]];
    const b = new Beam(c, sunTravel, 0.0, 0.016, 0xfff0c4);
    add(b.mesh, 4);
    return { beam: b, base: sh };
  });

  // ---- far mist ----
  W.mist = [];
  for (const [x, y, z, w, h, seed, amt] of [[4, 1.1, -18.6, 34, 3.0, 1.0, 0.5], [12, 1.6, -16.6, 22, 3.4, 4.0, 0.34], [-2, 1.3, -19.6, 26, 2.6, 7.0, 0.4]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      uniforms: sharedUniforms({ uAmt: { value: amt }, uColor: { value: lin(0xf2fbfa) }, uSeed: { value: seed } }),
      vertexShader: MIST_VS, fragmentShader: MIST_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    m.position.set(x, y, z); add(m, 3); W.mist.push(m);
  }

  // ---- rainbow over the far sea (anti-solar side) ----
  const bow = new THREE.Mesh(new THREE.PlaneGeometry(40, 19), new THREE.ShaderMaterial({
    uniforms: sharedUniforms({ uAmt: { value: 0 } }), vertexShader: BOW_VS, fragmentShader: BOW_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  bow.position.set(6, 7.6, -21.6); add(bow, 3);
  W.bow = bow;

  // ---- lighthouse lamp glow + rotating beams ----
  const lh = ctx.lh;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { uSize: { value: 3.2 }, uColor: { value: lin(0xffe9a8) }, uAmt: { value: 0 } }, vertexShader: GLOW_VS, fragmentShader: GLOW_FS,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  }));
  glow.position.set(lh.x, lh.lampY, lh.z); add(glow, 7);
  const beamG = new THREE.Group(); beamG.position.set(lh.x, lh.lampY, lh.z);
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: lin(0xfff0c0) }, uAmt: { value: 0 } },
    vertexShader: BOW_VS,
    fragmentShader: /* glsl */`layout(location = 1) out highp vec4 gNormal; varying vec2 vUv; uniform vec3 uColor; uniform float uAmt;
      void main() { float a = smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.75, vUv.y) * (1.0 - abs(vUv.x - 0.5) * 2.0); gl_FragColor = vec4(uColor * a * uAmt, 1.0); gNormal = vec4(0.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  for (const sgn of [1, -1]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.12, 0, 0, 0.12, 0, 11 * sgn, 1.0, 0, 0, -0.12, 0, 11 * sgn, 1.0, 0, 11 * sgn, -1.0, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 0, 0.5, 0, 0.5, 1, 0.5, 0, 0.5, 1, 0.5, 1], 2));
    const m = new THREE.Mesh(g, beamMat); m.layers.set(LAYER.NOREFL); m.renderOrder = 7; m.frustumCulled = false; beamG.add(m);
  }
  scene.add(beamG);
  W.lamp = { glow, beamG, beamMat, lit: 0 };

  const tmp = new THREE.Vector3();
  W.update = (w, camera, height) => {
    const wl = ((w % LOOP) + LOOP) % LOOP;
    const R = rainAt(wl);
    U.uRain.value = R;
    rainMat.uniforms.uRainAmt.value = R;
    // clouds
    const dir = U.uWindDir.value;
    let sc = 0, lamp = 0;
    let slot = 0;
    for (const cw of CLOUDS) {
      let dt = wl - cw.t; if (dt > LOOP / 2) dt -= LOOP; if (dt < -LOOP / 2) dt += LOOP;
      if (Math.abs(dt) >= 18 || slot >= 4) continue;
      const cx = dir.x * CLOUD_SPEED * dt, cz = dir.y * CLOUD_SPEED * dt;
      U.uCloud.value[slot++].set(cx, cz, cw.r, cw.s);
      const d = Math.hypot(cx, cz) / cw.r;
      const v = cw.s * sstep(1.0, 0.5, d);
      sc = Math.max(sc, v);
      if (cw.lamp) lamp = Math.max(lamp, sstep(0.35, 0.8, v));
    }
    for (; slot < 4; slot++) U.uCloud.value[slot].w = 0;
    U.uSunVis.value = 1 - 0.36 * sc - 0.22 * lamp;
    // gust
    let gs = 0, gf = -200;
    for (const tk of GUSTS) { let dt = wl - tk; if (dt < -LOOP / 2) dt += LOOP; if (dt >= 0 && dt < 15) { gs = 1; gf = -30 + 7.0 * dt; } }
    U.uGust.value.set(dir.x, dir.y, gf, gs);
    U.uWindBase.value = 0.22 + 0.05 * Math.sin(w * 0.7) + 0.03 * Math.sin(w * 1.9);
    // shafts: drift with the clouds, fade at the ends of their travel and under cloud shadow
    W.shafts.forEach((sh, i) => {
      const ph = ((w * 0.022 + i * 0.37) % 1);
      const off = (ph - 0.5) * 16;
      const x = sh.base.x + dir.x * off, z = sh.base.z + dir.y * off;
      const fade = sstep(0, 0.12, ph) * sstep(1, 0.88, ph);
      sh.beam.mat.uniforms.uFadeIn.value = fade;
      sh.beam.mesh.position.set(x - sh.base.x, 0, z - sh.base.z);
      rainMat.uniforms.uShaft.value[i].set(x, z, sh.base.r, 1);
    });
    // rainbow when the rain thins
    bow.material.uniforms.uAmt.value = 0.27 * sstep(0.47, 0.37, R);
    bow.visible = bow.material.uniforms.uAmt.value > 0.003;
    // lighthouse
    const lit = lamp;
    W.lamp.lit = lit;
    M.lhLamp.uniforms.uEmissive.value.set(4.2 * lit, 3.4 * lit, 1.7 * lit);
    glow.material.uniforms.uAmt.value = lit * (0.85 + 0.15 * Math.sin(w * 9.0));
    glow.visible = lit > 0.01;
    beamMat.uniforms.uAmt.value = 0.32 * lit;
    beamG.visible = lit > 0.01;
    beamG.rotation.y = w * 1.5;
    // pixel size for thin streaks
    const px = 2 * Math.tan(camera.fov * Math.PI / 360) / height;
    rainMat.uniforms.uPixel.value = px; dripMat.uniforms.uPixel.value = px; ringMat.uniforms.uPixel.value = px;
    // mist billboards
    for (const m of W.mist) { tmp.copy(camera.position); m.rotation.y = Math.atan2(tmp.x - m.position.x, tmp.z - m.position.z); }
  };
  return W;
}
