// Water FX: rain impacts on armour, drips, edge streams, leg/quay spray, sea splashes.
import * as THREE from 'three';
import { GU } from '../core/globals.js';
import { RAIN_LIGHTS } from './rain.js';
import { WAVES, SEA_LEVEL } from './sea.js';
import { mulberry32 } from '../materials/noise.js';

const LIGHT_FN = /* glsl */`
uniform vec3 uSpotP[5]; uniform vec3 uSpotD[5]; uniform vec3 uSpotC[5]; uniform float uSpotCos[5];
uniform vec3 uPtP[4]; uniform vec3 uPtC[4];
vec3 fxLight(vec3 p) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    vec3 Lv = p - uSpotP[i]; float d = length(Lv);
    float c = dot(Lv / max(d, 1e-3), uSpotD[i]);
    float cone = smoothstep(uSpotCos[i] - 0.006, uSpotCos[i] + 0.012, c);
    acc += uSpotC[i] * cone / (1.0 + d * d * 0.0004);
  }
  for (int i = 0; i < 4; i++) { vec3 Lv = p - uPtP[i]; acc += uPtC[i] / (1.0 + dot(Lv, Lv) * 0.02); }
  return acc;
}
float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
`;
const WAVE_FN = /* glsl */`
uniform vec4 uWaves[7]; uniform vec2 uWaveQ[7]; uniform vec4 uBig;
float seaH(vec2 p, float t) {
  float y = ${SEA_LEVEL.toFixed(2)};
  for (int i = 0; i < 7; i++) {
    vec2 D = normalize(uWaves[i].zw); float k = 6.2831853 / uWaves[i].x; float w = sqrt(9.81 * k);
    y += uWaves[i].y * sin(k * dot(D, p) - w * t + uWaveQ[i].y);
  }
  float bz = (p.y - uBig.y) / (uBig.w * (p.y < uBig.y ? 0.62 : 1.35)); float s = 1.0 / cosh(bz);
  y += uBig.z * s * s * exp(-pow((p.x - uBig.x) / 90.0, 2.0));
  return y;
}
`;

function quadGeo(count, attrs) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  for (const [name, size, data] of attrs) g.setAttribute(name, new THREE.InstancedBufferAttribute(data, size));
  g.instanceCount = count;
  return g;
}

function sharedUniforms(extra = {}) {
  return {
    uTime: GU.uTime, uFlash: GU.uFlash, uGust: GU.uGust,
    uAmb: { value: new THREE.Color(0.05, 0.056, 0.066) },
    ...RAIN_LIGHTS,
    ...extra,
  };
}

// billboard sprite vertex helper (expands quad in view space)
const SPRITE_VERT = /* glsl */`
vec4 spriteClip(vec3 wp, float size, vec2 corner) {
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  mv.xy += (corner - 0.5) * size;
  return projectionMatrix * mv;
}
`;

export function createFX({ scene, baked, M }) {
  const group = new THREE.Group(); group.name = 'fx';
  scene.add(group);
  const rnd = mulberry32(4242);
  const systems = [];

  // ---------------------------------------------------------------- sample upward-facing exposed points on mech
  const ups = [], lows = [];
  {
    const cell = 0.5, minX = -60, minZ = -30, NX = 240, NZ = 120;
    const hm = new Float32Array(NX * NZ).fill(-1e9);
    const meshes = baked.group.children.filter(m => ['paint', 'metal', 'chrome', 'blade', 'hose'].includes(m.userData.matKey));
    for (const m of meshes) {
      const p = m.geometry.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        const ix = Math.floor((p[i] - minX) / cell), iz = Math.floor((p[i + 2] - minZ) / cell);
        if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ) continue;
        const k = ix + iz * NX; if (p[i + 1] > hm[k]) hm[k] = p[i + 1];
      }
    }
    const H = (x, z) => { const ix = Math.floor((x - minX) / cell), iz = Math.floor((z - minZ) / cell); if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ) return -1e9; return hm[ix + iz * NX]; };
    const tri = [];
    let total = 0;
    const meshes2 = baked.group.children.filter(m => m.userData.matKey === 'paint' || m.userData.matKey === 'metal');
    for (const m of meshes2) {
      const p = m.geometry.attributes.position.array, e = m.geometry.attributes.aEdge.array;
      for (let i = 0; i < p.length; i += 9) {
        const ax = p[i], ay = p[i + 1], az = p[i + 2], bx = p[i + 3], by = p[i + 4], bz = p[i + 5], cx = p[i + 6], cy = p[i + 7], cz = p[i + 8];
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz); if (l < 1e-6) continue;
        nx /= l; ny /= l; nz /= l;
        const area = l * 0.5;
        const cyy = (ay + by + cy) / 3;
        if (ny > 0.5 && cyy > 13.5) { total += area * ny; tri.push([total, ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz]); }
        if (ny < -0.55 && cyy > 14 && (e[i / 3] + e[i / 3 + 1] + e[i / 3 + 2]) > 0.6 && rnd() < 0.08) lows.push(new THREE.Vector3((ax + bx + cx) / 3, cyy, (az + bz + cz) / 3));
      }
    }
    const pick = (r) => { let lo = 0, hi = tri.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (tri[mid][0] < r) lo = mid + 1; else hi = mid; } return tri[lo]; };
    let tries = 0;
    while (ups.length < 2200 && tries < 20000 && tri.length) {
      tries++;
      const t = pick(rnd() * total);
      let a = rnd(), b = rnd(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
      const x = t[1] + (t[4] - t[1]) * a + (t[7] - t[1]) * b, y = t[2] + (t[5] - t[2]) * a + (t[8] - t[2]) * b, z = t[3] + (t[6] - t[3]) * a + (t[9] - t[3]) * b;
      if (y < H(x, z) - 0.35) continue;
      ups.push([x, y, z, t[10], t[11], t[12]]);
    }
  }

  // ---------------------------------------------------------------- 1. rain impacts on armour (droplets + mist)
  {
    const PER = 5;
    const n = ups.length * PER;
    const a0 = new Float32Array(n * 3), a1 = new Float32Array(n * 3), a2 = new Float32Array(n * 4);
    let k = 0;
    for (const u of ups) {
      const period = 0.45 + rnd() * 1.1, phase = rnd();
      for (let j = 0; j < PER; j++, k++) {
        a0.set([u[0], u[1] + 0.05, u[2]], k * 3);
        a1.set([u[3], u[4], u[5]], k * 3);
        a2.set([period, phase, rnd(), j === 0 ? 1 : 0], k * 4);
      }
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: sharedUniforms(),
      vertexShader: /* glsl */`
        attribute vec3 aP; attribute vec3 aN; attribute vec4 aR;
        uniform float uTime; uniform float uFlash; uniform vec3 uAmb;
        varying vec3 vCol; varying vec2 vUv; varying float vMist;
        ${LIGHT_FN}
        ${SPRITE_VERT}
        void main() {
          float cyc = uTime / aR.x + aR.y;
          float id = floor(cyc);
          float tau = fract(cyc) * aR.x;
          float r1 = h11(id * 1.7 + aR.z * 13.0), r2 = h11(id * 3.1 + aR.z * 7.0), r3 = h11(id + aR.z * 31.0);
          vec3 t1 = normalize(cross(aN, vec3(0.31, 0.0, 0.95)));
          vec3 t2 = cross(aN, t1);
          float ang = r1 * 6.2831;
          vec3 jitter = (t1 * (r2 - 0.5) + t2 * (r3 - 0.5)) * 0.9;
          vec3 base = aP + jitter;
          float isMist = aR.w;
          vec3 p; float size; float a;
          if (isMist > 0.5) {
            float life = 0.55;
            float u = clamp(tau / life, 0.0, 1.0);
            p = base + aN * (0.15 + u * 0.5) + vec3(0.0, u * 0.2, 0.0);
            size = 0.25 + u * 0.9;
            a = (1.0 - u) * smoothstep(0.0, 0.1, u) * 0.09 * step(tau, life);
          } else {
            float life = 0.34;
            vec3 v = aN * (1.4 + r2 * 1.8) + (t1 * cos(ang) + t2 * sin(ang)) * (0.8 + r3 * 1.4);
            p = base + v * tau + vec3(0.0, -4.9, 0.0) * tau * tau;
            size = 0.05 + r1 * 0.05;
            a = step(tau, life) * (1.0 - tau / life) * 0.9;
          }
          vCol = (uAmb * 2.0 + fxLight(p) * 1.4 + uFlash * vec3(0.6, 0.65, 0.8)) * a;
          vMist = isMist;
          vUv = position.xy;
          gl_Position = spriteClip(p, size, position.xy);
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vCol; varying vec2 vUv; varying float vMist;
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          float f = vMist > 0.5 ? exp(-r * r * 3.0) : smoothstep(1.0, 0.4, r);
          gl_FragColor = vec4(vCol * f, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(quadGeo(n, [['aP', 3, a0], ['aN', 3, a1], ['aR', 4, a2]]), mat);
    mesh.frustumCulled = false; mesh.renderOrder = 11;
    group.add(mesh);
  }

  // ---------------------------------------------------------------- 2. drips (falling streak drops)
  {
    const em = [];
    for (const p of M.fingertips) for (let j = 0; j < 3; j++) em.push([p, 0.5 + rnd() * 0.6]);
    for (let j = 0; j < 6; j++) em.push([M.swordTip, 0.45 + rnd() * 0.4]);
    for (const p of M.drips) for (let j = 0; j < 3; j++) em.push([p, 0.7 + rnd() * 0.8]);
    for (const p of (M.browDrips || [])) for (let j = 0; j < 3; j++) em.push([p, 0.5 + rnd() * 0.6]);
    if (M.crestFront) for (let j = 0; j < 4; j++) em.push([M.crestFront, 0.4 + rnd() * 0.4]);
    for (const p of lows) em.push([p, 0.9 + rnd() * 1.6]);
    const n = em.length;
    const a0 = new Float32Array(n * 3), a1 = new Float32Array(n * 4);
    em.forEach(([p, per], i) => { a0.set([p.x + (rnd() - 0.5) * 0.25, p.y, p.z + (rnd() - 0.5) * 0.25], i * 3); a1.set([per, rnd(), Math.max(0.5, p.y - SEA_LEVEL + 0.5), rnd()], i * 4); });
    const mat = new THREE.ShaderMaterial({
      uniforms: sharedUniforms({ uRes: { value: new THREE.Vector2(1920, 1080) } }),
      vertexShader: /* glsl */`
        attribute vec3 aP; attribute vec4 aR;
        uniform float uTime; uniform float uFlash; uniform vec3 uAmb; uniform vec2 uRes;
        varying vec3 vCol; varying float vU; varying float vV;
        ${LIGHT_FN}
        void main() {
          float cyc = uTime / aR.x + aR.y;
          float tau = fract(cyc) * aR.x;
          float hang = aR.x * 0.35;
          float tf = max(tau - hang, 0.0);
          float fall = 4.905 * tf * tf;
          float vis = step(fall, aR.z);
          vec3 p = aP - vec3(0.0, fall, 0.0);
          vec3 vel = vec3(0.0, -9.81 * tf, 0.0);
          vec3 pb = p - vel * 0.035 - vec3(0.0, 0.16, 0.0);
          vec4 ca = viewMatrix * vec4(p, 1.0), cb = viewMatrix * vec4(pb, 1.0);
          vec4 sa = projectionMatrix * ca, sb = projectionMatrix * cb;
          vec2 dpx = (sb.xy / sb.w - sa.xy / sa.w) * uRes * 0.5;
          vec2 perp = length(dpx) > 1e-4 ? normalize(vec2(-dpx.y, dpx.x)) : vec2(1.0, 0.0);
          float depth = -ca.z;
          float wpx = clamp(0.045 * uRes.y / max(depth, 0.5), 1.1, 3.2);
          vec4 s = mix(sa, sb, position.y);
          s.xy += perp * wpx / uRes * 2.0 * (position.x - 0.5) * s.w;
          gl_Position = s;
          float grow = tau < hang ? tau / hang : 1.0;
          vCol = (uAmb * 2.2 + fxLight(p) * 0.9 + uFlash * vec3(0.6, 0.65, 0.8)) * vis * (tau < hang ? 0.25 * grow : 1.0) * step(0.0, -ca.z) * (1.0 - smoothstep(4.0, 1.5, depth));
          vU = position.x; vV = position.y;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vCol; varying float vU; varying float vV;
        void main() { float x = abs(vU - 0.5) * 2.0; float y = abs(vV - 0.5) * 2.0; gl_FragColor = vec4(vCol * (1.0 - x * x) * (1.0 - y * y * y), 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(quadGeo(n, [['aP', 3, a0], ['aR', 4, a1]]), mat);
    mesh.frustumCulled = false; mesh.renderOrder = 11;
    group.add(mesh);
    systems.push({ mat, res: true });
  }

  // ---------------------------------------------------------------- 3. edge streams (thin water threads pouring off edges)
  {
    const em = [];
    const pick = (arr, cnt) => { for (let i = 0; i < cnt && arr.length; i++) em.push(arr[Math.floor(rnd() * arr.length)]); };
    const highLows = lows.filter(p => p.y > 30);
    pick(highLows, Math.min(140, highLows.length));
    for (const p of M.fingertips) em.push(p);
    for (const p of (M.browDrips || [])) em.push(p);
    if (M.crestFront) { em.push(M.crestFront); em.push(M.crestFront.clone().add(new THREE.Vector3(0.25, 0, 0))); }
    const n = em.length;
    const a0 = new Float32Array(n * 3), a1 = new Float32Array(n * 4);
    em.forEach((p, i) => { a0.set([p.x, p.y, p.z], i * 3); a1.set([1.5 + rnd() * 4.5, 0.05 + rnd() * 0.12, rnd(), 0.6 + rnd() * 0.8], i * 4); });
    const mat = new THREE.ShaderMaterial({
      uniforms: sharedUniforms({ uNoise: GU.uNoise }),
      vertexShader: /* glsl */`
        attribute vec3 aP; attribute vec4 aR;
        uniform float uTime; uniform float uFlash; uniform vec3 uAmb;
        varying vec3 vCol; varying vec2 vUv; varying float vSeed;
        ${LIGHT_FN}
        void main() {
          // vertical ribbon facing the camera horizontally
          vec3 toCam = cameraPosition - aP; toCam.y = 0.0; toCam = normalize(toCam + 1e-4);
          vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
          float len = aR.x;
          vec3 p = aP + side * (position.x - 0.5) * aR.y - vec3(0.0, position.y * len, 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          vCol = (uAmb * 2.4 + fxLight(p) * 1.2 + uFlash * vec3(0.6, 0.65, 0.8)) * aR.w;
          vUv = vec2(position.x, position.y * len);
          vSeed = aR.z;
        }`,
      fragmentShader: /* glsl */`
        uniform float uTime; uniform sampler3D uNoise;
        varying vec3 vCol; varying vec2 vUv; varying float vSeed;
        void main() {
          float x = abs(vUv.x - 0.5) * 2.0;
          float n = texture(uNoise, vec3(vSeed * 7.0 + vUv.x * 0.2, vUv.y * 0.09 - uTime * 0.55, vSeed)).a;
          float n2 = texture(uNoise, vec3(vSeed * 3.0, vUv.y * 0.25 - uTime * 1.2, 0.5)).r;
          float broken = smoothstep(0.35, 0.65, n * 0.7 + n2 * 0.5);
          float fade = exp(-vUv.y * 0.35);
          gl_FragColor = vec4(vCol * (1.0 - x * x) * broken * fade * 0.5, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(quadGeo(n, [['aP', 3, a0], ['aR', 4, a1]]), mat);
    mesh.frustumCulled = false; mesh.renderOrder = 11;
    group.add(mesh);
  }

  // ---------------------------------------------------------------- 4. spray (legs, big wave, quay)
  const waveUniforms = {
    uWaves: { value: WAVES.map(w => new THREE.Vector4(w[0], w[1], w[2], w[3])) },
    uWaveQ: { value: WAVES.map(w => new THREE.Vector2(w[4], w[5])) },
    uBig: { value: new THREE.Vector4(0, 400, 0, 18) },
  };
  const sprayU = sharedUniforms({ ...waveUniforms, uNoise: GU.uNoise, uWaveHit: { value: -1e9 }, uQuayHit: { value: -1e9 }, uRes: { value: new THREE.Vector2(1920, 1080) } });
  {
    // emitters: [x, z, kind(0 leg,1 big-leg,2 quay,3 big-quay), radius]
    const parts = [];
    const legs = [M.legL, M.legR];
    for (const L of legs) {
      for (let i = 0; i < 700; i++) parts.push([L.x, L.z, 0, rnd(), rnd(), rnd(), rnd()]);
      for (let i = 0; i < 1300; i++) parts.push([L.x, L.z, 1, rnd(), rnd(), rnd(), rnd()]);
    }
    for (let i = 0; i < 2600; i++) parts.push([-420 + rnd() * 840, -60, 2, rnd(), rnd(), rnd(), rnd()]);
    for (let i = 0; i < 2200; i++) parts.push([-110 + rnd() * 220, -60, 3, rnd(), rnd(), rnd(), rnd()]);
    const n = parts.length;
    const a0 = new Float32Array(n * 3), a1 = new Float32Array(n * 4);
    parts.forEach((p, i) => { a0.set([p[0], p[1], p[2]], i * 3); a1.set([p[3], p[4], p[5], p[6]], i * 4); });
    const mat = new THREE.ShaderMaterial({
      uniforms: sprayU,
      vertexShader: /* glsl */`
        attribute vec3 aE; attribute vec4 aR;
        uniform float uTime; uniform float uFlash; uniform vec3 uAmb; uniform float uWaveHit; uniform float uQuayHit;
        uniform vec2 uRes;
        varying vec3 vCol; varying vec2 vUv; varying float vA; varying float vSeed; varying float vDrop;
        vec3 vLife; vec3 vLifeStart; vec3 vLifeDir;
        ${LIGHT_FN}
        ${WAVE_FN}
        ${SPRITE_VERT}
        void main() {
          float kind = aE.z;
          vec3 p = vec3(0.0); float size = 1.0; float a = 0.0;
          vec2 e = aE.xy;
          if (kind < 1.5) {
            float big = step(0.5, kind);
            float tau, life, vUp, vOut, burstId;
            if (big < 0.5) {
              // periodic bursts on the wave-facing (front) side of the shin
              float T = 3.6 + h11(floor(uTime / 4.2 + aR.w * 0.0) + e.x) * 2.2;
              float cyc = uTime / 4.2 + e.x * 0.13;
              burstId = floor(cyc);
              float strength = 0.55 + 0.45 * h11(burstId * 5.3 + e.x);
              tau = fract(cyc) * 4.2 - aR.x * 0.35;
              life = 1.4 + aR.y * 1.0;
              vUp = (4.5 + pow(aR.z, 0.8) * 9.5) * strength;
              vOut = 1.0 + aR.w * 3.0;
            } else {
              tau = uTime - uWaveHit - aR.x * 0.7;
              life = 2.2 + aR.y * 1.8;
              vUp = 7.0 + pow(aR.z, 0.7) * 16.0;
              vOut = 2.0 + aR.w * 7.0;
              burstId = 0.0;
            }
            float ang = (h11(aR.x * 91.0 + burstId) - 0.5) * 3.4; // spread around front (+z)
            vec3 dir = vec3(sin(ang), 0.0, cos(ang));
            vec3 start = vec3(e.x, 0.0, e.y) + dir * 3.3;
            start.y = seaH(start.xz, uTime) - 0.2;
            float tt = max(tau, 0.0);
            p = start + dir * vOut * tt + vec3(0.0, vUp * tt - 4.6 * tt * tt, 0.0);
            vLife = vec3(tt, vOut, vUp); vLifeStart = start; vLifeDir = dir;
            p.y = max(p.y, seaH(p.xz, uTime) - 0.5);
            float u = clamp(tau / life, 0.0, 1.0);
            size = (big > 0.5 ? 2.2 : 1.2) + u * (big > 0.5 ? 6.0 : 3.5);
            a = step(0.0, tau) * step(tau, life) * (1.0 - u) * (1.0 - u) * smoothstep(0.0, 0.06, u) * (big > 0.5 ? 0.6 : 0.55);
          } else {
            float big = step(2.5, kind);
            float tau, life, vUp, vOut;
            if (big < 0.5) {
              float slot = floor(e.x / 18.0);
              float per = 5.0 + h11(slot) * 4.0;
              float cyc = uTime / per + h11(slot * 3.3);
              float burstId = floor(cyc);
              float on = step(0.45, h11(burstId * 1.37 + slot));
              tau = fract(cyc) * per - aR.x * 0.4;
              life = 1.6 + aR.y * 1.2;
              vUp = (4.0 + aR.z * 8.0) * on;
              vOut = 1.0 + aR.w * 3.0;
              e.x = slot * 18.0 + aR.w * 14.0;
            } else {
              tau = uTime - uQuayHit - aR.x * 0.9;
              life = 2.6 + aR.y * 2.0;
              vUp = 8.0 + pow(aR.z, 0.7) * 14.0;
              vOut = 2.0 + aR.w * 6.0;
            }
            vec3 start = vec3(e.x, 0.0, -59.3);
            start.y = 15.5;
            vec3 dir = normalize(vec3((aR.w - 0.5) * 0.8, 0.0, 1.0));
            float tt = max(tau, 0.0);
            p = start + dir * vOut * tt + vec3(0.0, vUp * tt - 4.6 * tt * tt, 0.0);
            vLife = vec3(tt, vOut, vUp); vLifeStart = start; vLifeDir = dir;
            float u = clamp(tau / life, 0.0, 1.0);
            size = 1.6 + u * (big > 0.5 ? 7.0 : 4.0);
            a = step(0.0, tau) * step(tau, life) * (1.0 - u) * (1.0 - u) * smoothstep(0.0, 0.05, u) * (vUp > 0.1 ? 0.35 : 0.0);
          }
          vec3 lit = uAmb * 4.4 + fxLight(p) * 1.1 + uFlash * vec3(0.5, 0.55, 0.7);
          vCol = lit;
          vA = a;
          vSeed = aR.y;
          vUv = position.xy;
          float droplet = step(aR.y, 0.62);
          vDrop = droplet;
          if (droplet > 0.5) {
            // velocity-aligned streak (recompute previous position 0.05s earlier)
            vec3 pPrev = p - vec3(0.0, 0.0, 0.0);
            float ttp = max(vLife.x - 0.05, 0.0);
            pPrev = vLifeStart + vLifeDir * vLife.y * ttp + vec3(0.0, vLife.z * ttp - 4.6 * ttp * ttp, 0.0);
            vec4 ca = viewMatrix * vec4(p, 1.0), cb = viewMatrix * vec4(pPrev, 1.0);
            vec4 sa = projectionMatrix * ca, sb = projectionMatrix * cb;
            vec2 dpx = (sb.xy / sb.w - sa.xy / sa.w) * uRes * 0.5;
            vec2 perp = length(dpx) > 1e-3 ? normalize(vec2(-dpx.y, dpx.x)) : vec2(1.0, 0.0);
            float depth = max(-ca.z, 0.5);
            float wpx = clamp(size * 0.09 * uRes.y / depth, 1.2, 9.0);
            vec4 sp = mix(sa, sb, position.y);
            sp.xy += perp * wpx / uRes * 2.0 * (position.x - 0.5) * sp.w;
            gl_Position = sp;
            vA = a * 1.6;
          } else {
            gl_Position = spriteClip(p, size * 1.15, position.xy);
            vA = a * 0.55;
          }
        }`,
      fragmentShader: /* glsl */`
        uniform sampler3D uNoise; uniform float uTime;
        varying vec3 vCol; varying vec2 vUv; varying float vA; varying float vSeed; varying float vDrop;
        void main() {
          if (vDrop > 0.5) {
            float x = abs(vUv.x - 0.5) * 2.0;
            float al = vA * (1.0 - x * x) * (0.4 + 0.6 * vUv.y);
            gl_FragColor = vec4(vCol * al * 1.4, al * 0.75);
            return;
          }
          vec2 q = vUv - 0.5;
          float r = length(q) * 2.0;
          float n = texture(uNoise, vec3(vUv * 0.35 + vSeed, vSeed * 3.0 + uTime * 0.05)).g;
          float n2 = texture(uNoise, vec3(vUv * 0.9 + vSeed * 2.0, vSeed)).a;
          float f = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.8) * (0.4 + 1.1 * n2 * n2);
          float al = f * vA;
          float dots = smoothstep(0.78, 0.95, texture(uNoise, vec3(vUv * 2.6 + vSeed * 5.0, vSeed + uTime * 0.2)).a) * f;
          gl_FragColor = vec4(vCol * (al + dots * vA * 1.5), al * 0.7);
        }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const mesh = new THREE.Mesh(quadGeo(n, [['aE', 3, a0], ['aR', 4, a1]]), mat);
    mesh.frustumCulled = false; mesh.renderOrder = 12;
    group.add(mesh);
  }

  // ---------------------------------------------------------------- 5. sea rain splashes around the camera
  const seaU = sharedUniforms({ ...waveUniforms, uCam: { value: new THREE.Vector3() } });
  seaU.uBig = sprayU.uBig;
  {
    const n = 9000;
    const a0 = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) a0[i] = rnd();
    const mat = new THREE.ShaderMaterial({
      uniforms: seaU,
      vertexShader: /* glsl */`
        attribute vec4 aR;
        uniform float uTime; uniform float uFlash; uniform vec3 uAmb; uniform vec3 uCam; uniform float uGust;
        varying vec3 vCol; varying vec2 vUv;
        ${LIGHT_FN}
        ${WAVE_FN}
        void main() {
          float per = 0.35 + aR.w * 0.5;
          float cyc = uTime / per + aR.z * 7.0;
          float id = floor(cyc);
          float tau = fract(cyc) * per;
          vec2 rr = vec2(h11(id * 1.3 + aR.x * 17.0), h11(id * 2.7 + aR.y * 11.0));
          float R = 70.0;
          vec2 xz = uCam.xz + (rr - 0.5) * 2.0 * R;
          float life = 0.16;
          float u = clamp(tau / life, 0.0, 1.0);
          vec3 p = vec3(xz.x, seaH(xz, uTime) + 0.05, xz.y);
          float h = 0.12 + aR.x * 0.25;
          // crown: thin vertical sprite (camera facing horizontally)
          vec3 toCam = cameraPosition - p; float dist = length(toCam); toCam.y = 0.0; toCam = normalize(toCam + 1e-4);
          vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
          float w = 0.12 + u * 0.35;
          vec3 wp = p + side * (position.x - 0.5) * w + vec3(0.0, position.y * h * (0.4 + u), 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
          float a = step(tau, life) * (1.0 - u) * (1.0 - smoothstep(25.0, 70.0, dist)) * step(p.z, -59.0 + 1e5) * step(-59.0, p.z);
          vCol = (uAmb * 3.0 + fxLight(p) * 1.4 + uFlash * vec3(0.6, 0.65, 0.8)) * a * 0.8 * (1.0 + uGust * 0.5);
          vUv = position.xy;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vCol; varying vec2 vUv;
        void main() { float x = abs(vUv.x - 0.5) * 2.0; float f = (1.0 - x) * (1.0 - vUv.y); gl_FragColor = vec4(vCol * f, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(quadGeo(n, [['aR', 4, a0]]), mat);
    mesh.frustumCulled = false; mesh.renderOrder = 11;
    group.add(mesh);
  }

  return {
    group, ups, lows,
    setCamera(camera) { seaU.uCam.value.copy(camera.position); },
    update(t, events, camera, renderer) {
      sprayU.uWaveHit.value = events.waveHit;
      sprayU.uQuayHit.value = events.quayHit;
      const bw = events.bigWave;
      sprayU.uBig.value.set(bw.x, bw.z, bw.amp, bw.width);
      if (camera) seaU.uCam.value.copy(camera.position);
      if (renderer) {
        const s = renderer.getDrawingBufferSize(new THREE.Vector2());
        sprayU.uRes.value.copy(s);
        for (const sy of systems) if (sy.res) sy.mat.uniforms.uRes.value.copy(s);
      }
    },
  };
}
