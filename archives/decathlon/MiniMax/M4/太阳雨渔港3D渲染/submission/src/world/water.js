// 港湾水体：色块化倒影水面、半透明剖面、岸线泡沫、涟漪、航迹
import * as THREE from 'three';
import { B, WATER_Y, FRONT_Z, ARM_X, BW, TETRAPODS, PUDDLES, FAR_BW } from './layout.js';
import { seabedY } from './base.js';
import { M, quad, merge, register } from '../core/geo.js';
import { U, GLSL_CLOUD, GLSL_WIND } from '../core/toon.js';
import { RNG, TAU, lerp } from '../core/util.js';
import { boatTrip, wakeEnv, TRIP_T0, TRIP_T1 } from './story.js';

const NOISE_GLSL = /* glsl */`
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash22(vec2 p){ float n = hash21(p); return vec2(n, hash21(p + n + 17.3)); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

export function buildWater(scene) {
  const out = {};
  const rng = new RNG(303);

  // ---- 泡沫源 ----
  const foam = [];
  for (const t of TETRAPODS) foam.push([t.x, t.z, 0.95 * t.s, 1.0]);
  for (let x = -19; x < 6.0; x += 1.25) foam.push([x, FRONT_Z - 0.1, 0.5, 0.8]);
  for (let z = -10.6; z < 5.0; z += 1.25) foam.push([ARM_X - 0.1, z, 0.5, 0.8]);
  for (let x = BW.x0 + 0.4; x < BW.x1; x += 1.3) foam.push([x, BW.z1 + 0.1, 0.45, 0.75]);
  for (let x = -19; x < 5; x += 1.6) foam.push([x, FAR_BW.z1 + 0.05, 0.4, 0.6]);
  const FOAM_N = foam.length;
  const foamBase = foam.map((f) => new THREE.Vector4(f[0], f[1], f[2], f[3]));
  const foamArr = foam.map((f) => new THREE.Vector4(f[0], f[1], f[2], f[3]));

  // ---- 水面 ----
  const wm = new THREE.ShaderMaterial({
    uniforms: {
      tRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uTime: U.uTime,
      uShallow: { value: new THREE.Color(0x7fd0c8) }, uMid: { value: new THREE.Color(0x4fb5b0) }, uDeep: { value: new THREE.Color(0x2f9a9c) },
      uReflDark: { value: new THREE.Color(0x1f5573) }, uReflMid: { value: new THREE.Color(0x3f8f8c) }, uReflLight: { value: new THREE.Color(0xf2fbfa) },
      uSkyA: { value: new THREE.Color(0x9fdcd6) }, uSkyB: { value: new THREE.Color(0xc4ebe6) },
      uRain: { value: 0.7 }, uFoam: { value: foamArr },
      uCloudTex: U.uCloudTex, uCloud: U.uCloud, uBand: U.uBand, uSunDirW: U.uSunDirW, uDim: U.uDim,
      uGust: U.uGust, uGustT: U.uGustT, uWindDir: U.uWindDir, uFogColor: U.uFogColor, uFog: U.uFog, uBoat: { value: new THREE.Vector4(0, 0, 0, 0) },
    },
    defines: { FOAM_N },
    vertexShader: /* glsl */`
      varying vec3 vWorld; varying vec4 vRefl; uniform mat4 uReflM;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vRefl = uReflM * wp; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`
      varying vec3 vWorld; varying vec4 vRefl;
      uniform sampler2D tRefl; uniform float uTime; uniform vec3 uShallow; uniform vec3 uMid; uniform vec3 uDeep;
      uniform vec3 uReflDark; uniform vec3 uReflMid; uniform vec3 uReflLight; uniform vec3 uSkyA; uniform vec3 uSkyB;
      uniform float uRain; uniform vec4 uFoam[FOAM_N]; uniform vec4 uBoat; uniform vec3 uFogColor; uniform vec3 uFog;
      ${NOISE_GLSL}
      ${GLSL_CLOUD}
      ${GLSL_WIND}
      float stq(float f){ float aa = fwidth(f) * 0.9 + 0.0001; return (floor(f) + smoothstep(0.5 - aa, 0.5 + aa, fract(f))) ; }
      void main(){
        vec2 p = vWorld.xz; float t = uTime;
        float n1 = vn(p * 0.42 + vec2(t * 0.11, t * 0.07));
        float n2 = vn(p * 0.95 + vec2(-t * 0.13, t * 0.16));
        float n3 = vn(p * 2.3 + vec2(t * 0.21, -t * 0.17));
        float w = n1 * 0.55 + n2 * 0.33 + n3 * 0.12;
        // 阵风：沿风向推进的细碎波纹带
        float g = gustAt(vWorld);
        float rip = vn(vec2(dot(p, uGust.xy) * 3.4 - t * 2.4, dot(p, vec2(-uGust.y, uGust.x)) * 1.3));
        float gw = w + g * 0.30 * (rip - 0.45);
        float dWall = min(9.0 - p.x, 8.0 - p.y);
        float shallow = 1.0 - smoothstep(0.0, 4.5, dWall);
        float q = stq(gw * 6.0 + shallow * 1.2) / 6.0;
        // 色块化倒影
        vec2 uv = vRefl.xy / vRefl.w;
        vec2 off = vec2((q - 0.5) * 0.060, (stq(n3 * 4.0) / 4.0 - 0.5) * 0.026);
        off.y += (stq(n2 * 5.0) / 5.0 - 0.5) * 0.03;
        vec4 rc = texture2D(tRefl, uv + off);
        float lum = dot(rc.rgb, vec3(0.299, 0.587, 0.114));
        float obj = step(0.5, rc.a);
        float cs = cloudShade(vWorld);
        vec3 block = lum < 0.26 ? uReflDark : (lum < 0.60 ? uReflMid : uReflLight);
        block = mix(block * 0.82 + uDeep * 0.18, block, 0.35 + 0.65 * cs);
        // 水体本色（阶梯）
        vec3 body = q < 0.34 ? uDeep : (q < 0.67 ? uMid : uShallow);
        body = mix(body, uShallow, shallow * 0.5);
        vec3 sky = mix(uSkyA, uSkyB, step(0.5, q));
        vec3 col = mix(body, sky, 0.25);
        float alpha = 0.50 + shallow * 0.12;
        col = mix(col, block, obj * 0.94);
        alpha = mix(alpha, 0.90, obj);
        // 细碎粼光
        vec2 cell = floor(p * 4.2);
        float h = hash21(cell);
        float tw = fract(t * 0.33 + h * 9.0);
        float spark = step(0.955, h) * step(tw, 0.24) * step(0.30, q) * (0.35 + 0.65 * cs);
        col = mix(col, vec3(1.0, 0.99, 0.93), spark);
        alpha = max(alpha, spark * 0.95);
        // 岸线与消波块泡沫
        float fm = 0.0;
        for (int i = 0; i < FOAM_N; i++) {
          vec4 f = uFoam[i];
          float d = length(p - f.xy) - f.z;
          float v = (1.0 - smoothstep(-0.2, 0.5, d)) * f.w;
          fm = max(fm, v);
        }
        float fn = vn(p * 3.0 + vec2(t * 0.20, -t * 0.16)) * 0.7 + vn(p * 7.5 - vec2(t * 0.31, t * 0.12)) * 0.3;
        float fo = step(0.60, fm * (0.50 + 0.85 * fn));
        col = mix(col, vec3(0.97, 0.99, 0.98), fo);
        alpha = max(alpha, fo * 0.92);
        // 出港船周围的碎浪
        float db = length((p - uBoat.xy) * vec2(1.0, 1.0)) - uBoat.z;
        float bw = step(0.55, (1.0 - smoothstep(-0.3, 0.7, db)) * uBoat.w * (0.5 + 0.9 * fn));
        col = mix(col, vec3(0.97, 0.99, 0.98), bw); alpha = max(alpha, bw * 0.9);
        // 水下看水面（背面）：明亮的波纹顶面
        if (!gl_FrontFacing) {
          col = mix(uShallow, vec3(0.96, 1.0, 0.99), 0.35 + 0.3 * step(0.5, q));
          alpha = 0.42;
        }
        float fd = distance(cameraPosition, vWorld);
        col = mix(col, uFogColor, smoothstep(uFog.x, uFog.y, fd) * uFog.z);
        gl_FragColor = vec4(col, alpha);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const surf = new THREE.Mesh(quad([-B, WATER_Y, -B], [-B, WATER_Y, FRONT_Z], [ARM_X, WATER_Y, FRONT_Z], [ARM_X, WATER_Y, -B]), wm);
  surf.layers.set(1); surf.renderOrder = 1;
  scene.add(surf);
  out.surface = surf; out.mat = wm;

  // ---- 水体剖面（半透明青绿） ----
  const pm = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uShallow: { value: new THREE.Color(0x8fe0d2) }, uDeep: { value: new THREE.Color(0x2c8f96) }, uTop: { value: WATER_Y } },
    vertexShader: /* glsl */`varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`
      varying vec3 vWorld; uniform float uTime; uniform vec3 uShallow; uniform vec3 uDeep; uniform float uTop;
      ${NOISE_GLSL}
      void main(){
        float t = clamp((vWorld.y + 6.4) / 5.3, 0.0, 1.0);
        vec3 col = mix(uDeep, uShallow, t);
        // 阶梯光带
        float ray = vn(vec2((vWorld.x + vWorld.z) * 0.55 + vWorld.y * 0.22, uTime * 0.12));
        float band = step(0.62, ray) * (0.25 + 0.75 * t);
        col = mix(col, vec3(0.86, 0.98, 0.95), band * 0.16);
        float a = mix(0.42, 0.14, t);
        float line = smoothstep(0.07, 0.0, uTop - vWorld.y);
        col = mix(col, vec3(0.95, 1.0, 0.99), line);
        a = mix(a, 0.92, line);
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  {
    const geos = [], n = 60;
    for (let i = 0; i < n; i++) {
      const z0 = lerp(-B, FRONT_Z, i / n), z1 = lerp(-B, FRONT_Z, (i + 1) / n);
      geos.push(quad([-B, seabedY(-B, z0), z0], [-B, seabedY(-B, z1), z1], [-B, WATER_Y, z1], [-B, WATER_Y, z0]));
      const x0 = lerp(-B, ARM_X, i / n), x1 = lerp(-B, ARM_X, (i + 1) / n);
      geos.push(quad([x0, seabedY(x0, -B), -B], [x1, seabedY(x1, -B), -B], [x1, WATER_Y, -B], [x0, WATER_Y, -B]));
    }
    const panel = new THREE.Mesh(merge(geos), pm);
    panel.layers.set(1); panel.renderOrder = 2;
    scene.add(panel);
    out.panel = panel;
  }

  // ---- 涟漪（雨点、水洼、滴水） ----
  const rip = buildRipples(scene, rng);
  out.ripples = rip;

  // ---- 航迹 ----
  out.wake = buildWake(scene);

  out.bind = (pipeline) => {
    wm.uniforms.tRefl.value = pipeline.reflWater.rt.texture;
    wm.uniforms.uReflM.value = pipeline.reflWater.matrix;
  };
  out.update = (st, t) => {
    wm.uniforms.uRain.value = st.rain;
    const tau = st.tau;
    for (let i = 0; i < FOAM_N; i++) {
      const f = foamBase[i];
      const wk = wakeEnv('foam' + i, f.x, f.y, tau);
      const g = 0.85 + 0.25 * Math.sin(t * 0.9 + i * 1.7);
      foamArr[i].w = f.w * (g + wk * 0.9);
    }
    const bp = boatTrip(tau);
    wm.uniforms.uBoat.value.set(bp.x, bp.z, 1.5, Math.min(1, bp.speed / 1.5));
    rip.update(st, t);
    out.wake.update(tau, t);
  };
  return out;
}

function buildRipples(scene, rng) {
  const N_RAIN = 260, N_PUD = 46, N_DRIP = 40;
  const N = N_RAIN + N_PUD + N_DRIP;
  const base = new THREE.PlaneGeometry(2, 2); base.rotateX(-Math.PI / 2);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.attributes.position);
  const aPos = new Float32Array(N * 3), aPar = new Float32Array(N * 4), aKind = new Float32Array(N * 2);
  let k = 0;
  for (let i = 0; i < N_RAIN; i++, k++) { aPar[k * 4] = rng.next() * 3; aPar[k * 4 + 1] = rng.range(1.6, 3.2); aPar[k * 4 + 2] = rng.range(0.22, 0.5); aPar[k * 4 + 3] = 0; aKind[k * 2] = 0; aKind[k * 2 + 1] = rng.next(); }
  PUDDLES.forEach((p) => {
    for (let i = 0; i < 7; i++, k++) {
      const a = rng.next() * TAU, r = Math.sqrt(rng.next()) * 0.75;
      const lx = Math.cos(a) * r * p.rx, lz = Math.sin(a) * r * p.rz;
      aPos[k * 3] = p.x + lx * Math.cos(p.rot) - lz * Math.sin(p.rot); aPos[k * 3 + 1] = 0.022; aPos[k * 3 + 2] = p.z + lx * Math.sin(p.rot) + lz * Math.cos(p.rot);
      aPar[k * 4] = rng.next() * 3; aPar[k * 4 + 1] = rng.range(1.3, 2.6); aPar[k * 4 + 2] = rng.range(0.1, 0.22); aPar[k * 4 + 3] = 0; aKind[k * 2] = 1; aKind[k * 2 + 1] = rng.next();
    }
  });
  const dripStart = k;
  for (let i = 0; i < N_DRIP; i++, k++) { aPar[k * 4] = 0; aPar[k * 4 + 1] = 1; aPar[k * 4 + 2] = 0.3; aPar[k * 4 + 3] = 0; aKind[k * 2] = 2; aKind[k * 2 + 1] = rng.next(); }
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3));
  g.setAttribute('aPar', new THREE.InstancedBufferAttribute(aPar, 4));
  g.setAttribute('aKind', new THREE.InstancedBufferAttribute(aKind, 2));
  g.instanceCount = N;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uRain: { value: 0.7 } },
    vertexShader: /* glsl */`
      attribute vec3 aPos; attribute vec4 aPar; attribute vec2 aKind;
      uniform float uTime; uniform float uRain;
      varying vec2 vP; varying float vA; varying float vR;
      ${NOISE_GLSL}
      void main(){
        float life = 1.15;
        float cyc = floor((uTime - aPar.x) / aPar.y);
        float age = uTime - aPar.x - cyc * aPar.y - aPar.w;
        float u = age / life;
        vec3 c = aPos;
        float size = aPar.z;
        if (aKind.x < 0.5) {
          vec2 h = hash22(vec2(aKind.y * 91.7 + 3.1, cyc * 1.37 + aKind.y * 13.0));
          c = vec3(mix(-19.4, 8.4, h.x), ${WATER_Y.toFixed(2)} + 0.02, mix(-19.4, 7.4, h.y));
          bool land = (c.x > ${BW.x0.toFixed(2)} && c.x < 9.0 && c.z < ${BW.z1.toFixed(2)} && c.z > ${BW.z0.toFixed(2)}) || (c.x > 8.7 && c.z < -11.0) || (c.z < ${FAR_BW.z1.toFixed(2)} && c.x < ${FAR_BW.x1.toFixed(2)});
          if (land || aKind.y > uRain * 1.05) u = 2.0;
        } else if (aKind.x < 1.5) {
          if (aKind.y > uRain * 1.1) u = 2.0;
        } else {
          if (age < 0.0) u = 2.0;
        }
        float r = size * (0.15 + 0.85 * sqrt(clamp(u, 0.0, 1.0)));
        vA = (u > 0.0 && u < 1.0) ? (1.0 - u) : 0.0;
        vR = r;
        vP = position.xz;
        vec3 wp = c + vec3(position.x, 0.0, position.z) * (r + 0.05);
        if (vA <= 0.0) wp = vec3(0.0, -50.0, 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vP; varying float vA; varying float vR;
      void main(){
        float d = length(vP) * (vR + 0.05);
        float w = 0.018 + 0.012 * vA;
        float ring = smoothstep(w, w * 0.4, abs(d - vR)) + 0.55 * smoothstep(w, w * 0.4, abs(d - vR * 0.55)) * step(0.35, vA);
        float a = clamp(ring, 0.0, 1.0) * (0.35 + 0.65 * vA);
        if (a < 0.02) discard;
        gl_FragColor = vec4(1.0, 1.0, 0.98, a * 0.85);
      }`,
    transparent: true, depthWrite: false,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false; mesh.layers.set(1); mesh.renderOrder = 3;
  scene.add(mesh);
  return {
    mesh, mat, dripStart, N_DRIP, aPos, aPar,
    /** 设置滴水涟漪：x,y,z, 周期, 相位, 落差时间, 大小 */
    setDrip(i, x, y, z, period, phase, fall, size) {
      const k = dripStart + i;
      aPos[k * 3] = x; aPos[k * 3 + 1] = y; aPos[k * 3 + 2] = z;
      aPar[k * 4] = phase; aPar[k * 4 + 1] = period; aPar[k * 4 + 2] = size; aPar[k * 4 + 3] = fall;
      g.attributes.aPos.needsUpdate = true; g.attributes.aPar.needsUpdate = true;
    },
    update(st) { mat.uniforms.uRain.value = st.rain; },
  };
}

/** 出港渔船的白色航迹（色块化泡沫带） */
function buildWake(scene) {
  const N = 72, pos = new Float32Array(N * 2 * 3), al = new Float32Array(N * 2), idx = [];
  for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aA', new THREE.BufferAttribute(al, 1));
  g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime },
    vertexShader: /* glsl */`attribute float aA; varying float vA; varying vec3 vW; void main(){ vA = aA; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying float vA; varying vec3 vW; uniform float uTime;
      ${NOISE_GLSL}
      void main(){
        float n = vn(vW.xz * 2.6 + vec2(uTime * 0.25, 0.0)) * 0.65 + vn(vW.xz * 6.5 - vec2(0.0, uTime * 0.4)) * 0.35;
        float f = step(0.56, vA * 1.25 + n * 0.62 - 0.22);
        if (f < 0.5 || vA < 0.01) discard;
        gl_FragColor = vec4(0.97, 0.995, 0.985, 0.9);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false; mesh.layers.set(1); mesh.renderOrder = 3;
  scene.add(mesh);
  const dt = 0.13;
  function update(tau, t) {
    const active = tau > TRIP_T0 - 0.5 && tau < TRIP_T1 + 14;
    mesh.visible = active;
    if (!active) return;
    for (let i = 0; i < N; i++) {
      const tt = tau - i * dt;
      const p = boatTrip(tt), p2 = boatTrip(tt + 0.1);
      let dx = p2.x - p.x, dz = p2.z - p.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      const age = i * dt;
      const sp = Math.min(1, p.speed / 1.4);
      // 船尾位置（沿运动方向后退）
      const bx = p.x - dx * 2.4, bz = p.z - dz * 2.4;
      const wdt = (0.5 + age * 0.34) * (0.4 + 0.6 * sp);
      const a = (1 - i / N) * sp * (i < 2 ? i / 2 : 1);
      const o = i * 6;
      pos[o] = bx - dz * wdt; pos[o + 1] = WATER_Y + 0.035; pos[o + 2] = bz + dx * wdt;
      pos[o + 3] = bx + dz * wdt; pos[o + 4] = WATER_Y + 0.035; pos[o + 5] = bz - dx * wdt;
      al[i * 2] = a; al[i * 2 + 1] = a;
    }
    g.attributes.position.needsUpdate = true; g.attributes.aA.needsUpdate = true;
  }
  return { mesh, update };
}
