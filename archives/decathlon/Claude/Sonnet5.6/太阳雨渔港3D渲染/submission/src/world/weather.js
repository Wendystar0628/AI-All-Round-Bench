// 太阳雨与光效：雨丝、雨花、滴水、雨珠、光柱、浮尘、彩虹、雾带、浪花
import * as THREE from 'three';
import { pickU } from '../core/materials.js';
import { NOISE, ENV } from '../core/glsl.js';
import { rng, TAU, clamp, fract, smooth } from '../core/util.js';
import { QUAY_Y, HALF, SUN, BUILDINGS, inWater } from '../config.js';
import { wakeArrivals, wakeSignal } from '../director/voyage.js';
import { WAVE } from './water.js';

const envU = () => pickU('uTime', 'uSunDir', 'uWind', 'uGust', 'uCloud', 'uCloudDir', 'uDark', 'uRain');

function transparent(vertexShader, fragmentShader, uniforms = {}, o = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...envU(), ...uniforms },
    vertexShader,
    fragmentShader: 'layout(location = 0) out highp vec4 oColor;\n' + fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

function instanced(base, count, attrs) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.getAttribute('position'));
  g.setAttribute('uv', base.getAttribute('uv'));
  for (const [name, [arr, size]] of Object.entries(attrs)) g.setAttribute(name, new THREE.InstancedBufferAttribute(arr, size));
  g.instanceCount = count;
  return g;
}

function addT(scene, geo, mat, order) {
  const m = new THREE.Mesh(geo, mat);
  m.layers.set(1);
  m.renderOrder = order;
  m.frustumCulled = false;
  scene.add(m);
  return m;
}

const MAX_BOX = 14;
const SHAFT_N = 4;

// ───────── 雨丝 ─────────
function buildRain(scene, shared) {
  const N = 7600;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N * 2);
  const r = rng(5101);
  for (let i = 0; i < N; i++) {
    pos.set([r.range(-HALF, HALF), r(), r.range(-HALF, HALF)], i * 3);
    seed.set([r(), r()], i * 2);
  }
  const base = new THREE.PlaneGeometry(1, 1);
  base.translate(0, 0.5, 0);
  const geo = instanced(base, N, { iPos: [pos, 3], iSeed: [seed, 2] });
  const mat = transparent(
    /* glsl */ `
    attribute vec3 iPos; attribute vec2 iSeed;
    uniform float uPx;
    uniform vec4 uBox[${MAX_BOX}]; uniform float uBoxTop[${MAX_BOX}];
    uniform vec4 uShaft[${SHAFT_N}];
    varying vec2 vUv; varying float vA; varying vec3 vC;
    ${NOISE}
    ${ENV}
    void main(){
      vUv = uv;
      float H = 14.5;
      float speed = 7.6 + iSeed.x * 2.6;
      float y = H - mod(uTime * speed + iPos.y * H, H);
      float g = gustAt(iPos.xz);
      float slant = 0.17 + g * 0.36 + 0.04 * sin(uTime * 0.37 + iSeed.x * 3.0);
      vec3 p;
      p.y = y;
      p.xz = mod(iPos.xz + uWind * (0.17 * (H - y) + g * 1.6) + ${HALF.toFixed(1)}, ${(HALF * 2).toFixed(1)}) - ${HALF.toFixed(1)};
      vec3 dir = normalize(vec3(uWind.x * slant, -1.0, uWind.y * slant));
      float show = step(iSeed.y, uRain);
      float ground = inWater(p.xz) ? 0.02 : ${QUAY_Y.toFixed(2)};
      if (p.x < -5.0 && p.z < -11.0) ground = 3.6;
      if (p.y < ground) show = 0.0;
      for (int i = 0; i < ${MAX_BOX}; i++) {
        vec4 b = uBox[i];
        if (p.x > b.x && p.x < b.y && p.z > b.z && p.z < b.w && p.y < uBoxTop[i]) show = 0.0;
      }
      // 光柱里的雨丝更亮更暖
      float inShaft = 0.0;
      for (int i = 0; i < ${SHAFT_N}; i++) {
        vec3 o = vec3(uShaft[i].x, 0.0, uShaft[i].y);
        vec3 axis = uSunDir;
        vec3 d = p - o;
        float dist = length(d - axis * dot(d, axis));
        inShaft = max(inShaft, (1.0 - smoothstep(uShaft[i].z * 0.5, uShaft[i].z, dist)) * uShaft[i].w);
      }
      float len = 0.34 + iSeed.x * 0.24 + inShaft * 0.12;
      vec3 q = p - dir * len * position.y;
      vec3 toCam = cameraPosition - q;
      float dist = length(toCam);
      vec3 side = normalize(cross(dir, toCam));
      float w = max(0.0075, dist * uPx * 1.25) * (1.0 + inShaft * 0.5);
      q += side * position.x * w;
      float vis = sunVis(p.xz);
      float tw = 0.65 + 0.35 * sin(uTime * (3.0 + iSeed.x * 4.0) + iSeed.y * 40.0);
      vec3 cool = vec3(0.86, 0.95, 1.0);
      vec3 warm = mix(vec3(1.0, 0.93, 0.72), vec3(1.0, 0.82, 0.42), iSeed.x);
      vC = mix(cool, warm, clamp(vis * (0.55 + 0.45 * tw) + inShaft, 0.0, 1.0));
      vA = show * (0.34 + 0.22 * tw * vis + inShaft * 0.4 * vis) * smoothstep(0.6, 3.0, dist);
      vA *= 1.0 + g * 0.25;
      gl_Position = vA > 0.001 ? projectionMatrix * viewMatrix * vec4(q, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
    }`,
    /* glsl */ `
    varying vec2 vUv; varying float vA; varying vec3 vC;
    void main(){
      float e = 1.0 - abs(vUv.x - 0.5) * 2.0;
      float a = vA * smoothstep(0.0, 0.45, e) * (1.0 - smoothstep(0.35, 1.0, vUv.y)) * smoothstep(0.0, 0.06, vUv.y);
      oColor = vec4(vC * (1.0 + (1.0 - vUv.y) * 0.08), a);
    }`,
    { uPx: shared.uPx, uBox: shared.uBox, uBoxTop: shared.uBoxTop, uShaft: shared.uShaft }
  );
  addT(scene, geo, mat, 10);
}

// ───────── 地面雨花 ─────────
function buildSplashes(scene, shared) {
  const N = 620;
  const seed = new Float32Array(N * 4);
  const r = rng(5201);
  for (let i = 0; i < N; i++) seed.set([r(), r(), r(), r()], i * 4);
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = instanced(base, N, { iSeed: [seed, 4] });
  const mat = transparent(
    /* glsl */ `
    attribute vec4 iSeed;
    uniform vec4 uBox[${MAX_BOX}]; uniform float uBoxTop[${MAX_BOX}];
    varying vec2 vUv; varying float vAge; varying float vA;
    ${NOISE}
    ${ENV}
    void main(){
      vUv = uv;
      float period = 0.55 + iSeed.z * 0.5;
      float tt = uTime / period + iSeed.w * 17.0;
      float age = fract(tt);
      float cyc = mod(floor(tt), 191.0);
      vec2 h = hash22(iSeed.xy * 317.0 + cyc * vec2(1.7, 3.1));
      vec2 xz;
      // 只落在混凝土码头上
      if (iSeed.x < 0.7) xz = vec2(mix(-17.6, 10.7, h.x), mix(4.4, 17.7, h.y));
      else xz = vec2(mix(-17.6, -5.2, h.x), mix(-10.8, 4.0, h.y));
      float show = step(iSeed.y, uRain * 0.9) * step(age, 0.6);
      for (int i = 0; i < ${MAX_BOX}; i++) {
        vec4 b = uBox[i];
        if (xz.x > b.x && xz.x < b.y && xz.y > b.z && xz.y < b.w) show = 0.0;
      }
      if (xz.x > 6.6 && xz.y > 10.2 && xz.y < 14.4) show = 0.0;
      vAge = age / 0.6;
      vA = show * (0.45 + 0.4 * sunVis(xz));
      float size = 0.06 + vAge * 0.17;
      vec3 p = vec3(xz.x, ${(QUAY_Y + 0.012).toFixed(3)}, xz.y);
      // 前半段同时溅起小水珠（竖直小片）
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      p += right * position.x * size;
      p += vec3(0.0, 1.0, 0.0) * max(position.y + 0.5, 0.0) * size * 0.75;
      gl_Position = vA > 0.001 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
    }`,
    /* glsl */ `
    varying vec2 vUv; varying float vAge; varying float vA;
    void main(){
      vec2 p = vUv - vec2(0.5, 0.0);
      float a = 0.0;
      // 冠状水花：几滴沿抛物线飞起
      for (int i = 0; i < 4; i++) {
        float k = float(i) - 1.5;
        vec2 c = vec2(k * 0.27 * vAge, 0.08 + (1.9 - abs(k) * 0.35) * vAge * (1.0 - vAge));
        float d = length((p - c) * vec2(1.0, 0.75));
        a = max(a, 1.0 - smoothstep(0.035, 0.06, d));
      }
      float ring = abs(length(p * vec2(1.0, 4.2)) - (0.1 + vAge * 0.36));
      a = max(a, (1.0 - smoothstep(0.02, 0.05, ring)) * 0.8);
      a *= vA * (1.0 - vAge * vAge);
      if (a < 0.03) discard;
      oColor = vec4(0.96, 0.99, 1.0, a);
    }`,
    { uBox: shared.uBox, uBoxTop: shared.uBoxTop }
  );
  addT(scene, geo, mat, 5);
}

// ───────── 滴水与雨珠 ─────────
const SPRITE_VERT = /* glsl */ `
  attribute vec3 iPos; attribute vec4 iData;
  uniform float uPx;
  varying vec2 vUv; varying vec4 vData; varying float vVis;
  ${NOISE}
  ${ENV}
  void main(){
    vUv = uv; vData = iData; vVis = sunVis(iPos.xz);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float dist = length(cameraPosition - iPos);
    float s = max(iData.x, dist * uPx * 2.2);
    vec3 p = iPos + right * (position.x * s) + up * (position.y * s * iData.y);
    // 略微朝镜头提前，避免嵌入表面
    p += normalize(cameraPosition - iPos) * 0.035;
    gl_Position = iData.x > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  }`;

function buildBeads(scene, reg, shared) {
  const statics = [];
  const tmp = new THREE.Vector3();
  for (const b of reg.beads) {
    if (Array.isArray(b)) statics.push(b);
    else {
      tmp.set(...b.local).applyMatrix4(b.m);
      statics.push([tmp.x, tmp.y, tmp.z]);
    }
  }
  const moving = reg.boatBeads;
  const total = statics.length + moving.reduce((s, m) => s + m.pts.length, 0);
  const pos = new Float32Array(total * 3), data = new Float32Array(total * 4);
  const r = rng(5301);
  for (let i = 0; i < total; i++) data.set([r.range(0.032, 0.056), 1, r(), 0], i * 4);
  statics.forEach((p, i) => pos.set(p, i * 3));
  const geo = instanced(new THREE.PlaneGeometry(1, 1), total, { iPos: [pos, 3], iData: [data, 4] });
  const mat = transparent(
    SPRITE_VERT,
    /* glsl */ `
    varying vec2 vUv; varying vec4 vData; varying float vVis;
    uniform float uTime;
    void main(){
      vec2 p = (vUv - 0.5) * 2.0;
      float r = length(p * 1.9);
      float body = 1.0 - smoothstep(0.82, 1.0, r);
      float rim = smoothstep(0.55, 0.85, r) * body;
      vec3 col = mix(vec3(0.80, 0.93, 0.95), vec3(0.34, 0.56, 0.62), rim);
      float hi = 1.0 - smoothstep(0.16, 0.26, length(p * 1.9 - vec2(-0.34, 0.36)));
      col = mix(col, vec3(1.0, 0.97, 0.86), hi);
      float a = body * (0.5 + rim * 0.2) + hi * 0.5;
      // 偶发的暖色星芒
      float ph = fract(uTime * (0.13 + vData.z * 0.19) + vData.z * 29.0);
      float fl = (1.0 - smoothstep(0.0, 0.09, abs(ph - 0.1))) * vVis;
      float star = max(1.0 - smoothstep(0.0, 0.09, abs(p.x) + abs(p.y) * 0.12), 1.0 - smoothstep(0.0, 0.09, abs(p.y) + abs(p.x) * 0.12));
      star *= fl * (1.0 - smoothstep(0.5, 1.0, length(p)));
      col = mix(col, vec3(1.0, 0.9, 0.56), star);
      a = max(a, star);
      if (a < 0.03) discard;
      oColor = vec4(col, a);
    }`,
    { uPx: shared.uPx }
  );
  addT(scene, geo, mat, 8);
  return {
    update() {
      let k = statics.length;
      for (const m of moving) {
        const mw = m.boat.group.matrixWorld;
        for (const p of m.pts) {
          tmp.set(p[0], p[1], p[2]).applyMatrix4(mw);
          pos[k * 3] = tmp.x;
          pos[k * 3 + 1] = tmp.y;
          pos[k * 3 + 2] = tmp.z;
          k++;
        }
      }
      geo.attributes.iPos.needsUpdate = true;
    },
  };
}

function buildDrips(scene, reg, shared) {
  const list = [...reg.drips.map((d) => ({ ...d })), ...reg.boatDrips.map((d) => ({ ...d }))];
  const n = list.length;
  const pos = new Float32Array(n * 3), data = new Float32Array(n * 4);
  const ringPos = new Float32Array(n * 3), ringData = new Float32Array(n * 2);
  const geo = instanced(new THREE.PlaneGeometry(1, 1), n, { iPos: [pos, 3], iData: [data, 4] });
  const mat = transparent(
    SPRITE_VERT,
    /* glsl */ `
    varying vec2 vUv; varying vec4 vData; varying float vVis;
    void main(){
      vec2 p = (vUv - 0.5) * 2.0;
      // 水滴形：下圆上尖
      float w = p.y > -0.2 ? mix(0.72, 0.0, clamp((p.y + 0.2) / 1.2, 0.0, 1.0)) : sqrt(max(0.52 - (p.y + 0.2) * (p.y + 0.2) * 0.9, 0.0));
      float body = 1.0 - smoothstep(w - 0.08, w, abs(p.x));
      vec3 col = mix(vec3(0.42, 0.66, 0.72), vec3(0.93, 0.99, 1.0), smoothstep(0.7, 0.2, abs(p.x) / max(w, 0.01)));
      float hi = 1.0 - smoothstep(0.1, 0.2, length(p - vec2(-0.18, -0.28)));
      col = mix(col, vec3(1.0, 0.93, 0.68), hi);
      if (body < 0.05) discard;
      oColor = vec4(col, body * 0.9);
    }`,
    { uPx: shared.uPx }
  );
  addT(scene, geo, mat, 9);
  const rgeo = instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), n, { iPos: [ringPos, 3], iData: [ringData, 2] });
  const rmat = transparent(
    /* glsl */ `
    attribute vec3 iPos; attribute vec2 iData; varying vec2 vUv; varying vec2 vData;
    void main(){ vUv = uv; vData = iData; vec3 p = iPos + position * iData.x;
      gl_Position = iData.x > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0,2.0,2.0,1.0); }`,
    /* glsl */ `
    varying vec2 vUv; varying vec2 vData;
    void main(){
      float r = length(vUv - 0.5) * 2.0;
      float a = (1.0 - smoothstep(0.06, 0.12, abs(r - 0.82))) + (1.0 - smoothstep(0.04, 0.09, abs(r - 0.42))) * 0.6;
      a *= vData.y;
      if (a < 0.03) discard;
      oColor = vec4(0.97, 1.0, 1.0, a);
    }`
  );
  addT(scene, rgeo, rmat, 5);
  const tmp = new THREE.Vector3();
  return {
    update(t) {
      for (let i = 0; i < n; i++) {
        const d = list[i];
        if (d.boat) tmp.copy(d.local).applyMatrix4(d.boat.group.matrixWorld);
        else tmp.set(...d.p);
        const floor = d.boat ? (d.floor === 0 ? 0.02 : tmp.y - 1.6) : Math.max(d.floor, 0.02);
        const fall = Math.sqrt((2 * Math.max(tmp.y - floor, 0.05)) / 9.8);
        const u = (((t + d.phase) % d.period) + d.period) % d.period;
        const form = d.period - fall - 0.45;
        let y = tmp.y, size = 0, stretch = 1.4, ring = 0, ra = 0;
        if (u < form) {
          const k = u / form;
          size = 0.012 + 0.03 * smooth(0.25, 1.0, k);
          stretch = 1.0 + 0.5 * smooth(0.85, 1.0, k);
          y = tmp.y - 0.02 * k;
        } else if (u < form + fall) {
          const tau = u - form;
          y = tmp.y - 0.02 - 4.9 * tau * tau;
          size = 0.04;
          stretch = 1.4 + Math.min(tau * 3, 1.1);
        } else {
          const k = (u - form - fall) / 0.45;
          if (k < 1) {
            ring = 0.08 + k * 0.38;
            ra = (1 - k) * 0.85;
          }
        }
        pos[i * 3] = tmp.x;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = tmp.z;
        data[i * 4] = size;
        data[i * 4 + 1] = stretch;
        ringPos[i * 3] = tmp.x;
        ringPos[i * 3 + 1] = floor + 0.014;
        ringPos[i * 3 + 2] = tmp.z;
        ringData[i * 2] = ring;
        ringData[i * 2 + 1] = ra;
      }
      geo.attributes.iPos.needsUpdate = true;
      geo.attributes.iData.needsUpdate = true;
      rgeo.attributes.iPos.needsUpdate = true;
      rgeo.attributes.iData.needsUpdate = true;
    },
  };
}

// ───────── 光柱 ─────────
// min：室内光柱的西 / 北内墙面 [x, z]，光束到墙即止，不穿出屋外
function shaftGeometry(pts, dir, floor, maxLen, min) {
  const pos = [], uv = [], idx = [];
  const ends = pts.map((p) => {
    let L = maxLen;
    if (dir.y < -0.01) L = Math.min(L, (floor - p[1]) / dir.y);
    if (min && dir.x < -0.01) L = Math.min(L, (min[0] - p[0]) / dir.x);
    if (min && dir.z < -0.01) L = Math.min(L, (min[1] - p[2]) / dir.z);
    return [p[0] + dir.x * L, p[1] + dir.y * L, p[2] + dir.z * L];
  });
  for (let i = 0; i < 4; i++) {
    const a = pts[i], b = pts[(i + 1) % 4], c = ends[(i + 1) % 4], d = ends[i];
    const k = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, ends };
}

function shaftMaterial(strength, o = {}) {
  return transparent(
    /* glsl */ `
    varying vec2 vUv; varying vec3 vW; varying vec3 vN;
    void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp; }`,
    /* glsl */ `
    varying vec2 vUv; varying vec3 vW; varying vec3 vN;
    uniform float uStrength;
    ${NOISE}
    ${ENV}
    void main(){
      float across = sin(vUv.x * 3.14159);
      float along = smoothstep(0.0, 0.10, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
      float bands = 0.65 + 0.35 * smoothstep(0.35, 0.65, vnoise(vec2(vUv.x * 7.0 + uTime * 0.05, uTime * 0.03)));
      vec3 V = normalize(cameraPosition - vW);
      float facing = 0.35 + 0.65 * abs(dot(normalize(vN), V));
      float vis = sunVis(vW.xz);
      float a = uStrength * across * along * bands * facing * vis;
      // 轻微分层，保持卡通感
      a = mix(a, floor(a * 16.0 + 0.5) / 16.0, 0.5);
      oColor = vec4(vec3(1.0, 0.80, 0.40) * a, 1.0);
    }`,
    { uStrength: { value: strength } },
    { additive: true }
  );
}

function buildShafts(scene, reg, boats, shared) {
  const dir = new THREE.Vector3(-SUN[0], -SUN[1], -SUN[2]);
  const volumes = [];
  for (const s of reg.shafts) {
    const { geo, ends } = shaftGeometry(s.pts, dir, s.floor, s.maxLen, s.min);
    addT(scene, geo, shaftMaterial(0.46 * s.strength), 8);
    volumes.push({ pts: s.pts, ends });
  }
  // 船舱玻璃透入的光柱（随船）
  for (const boat of boats.boats) {
    const h = boat.spec.house;
    if (!h) continue;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -boat.spec.ry);
    const local = dir.clone().applyQuaternion(q);
    const y0 = boat.deckY + 0.84, y1 = boat.deckY + 1.55;
    for (const [a, c] of [[-h.l / 2 + 0.14, -0.06], [0.06, h.l / 2 - 0.14]]) {
      const pts = [[h.cx + a, y0, h.w / 2 - 0.02], [h.cx + c, y0, h.w / 2 - 0.02], [h.cx + c, y1, h.w / 2 - 0.02], [h.cx + a, y1, h.w / 2 - 0.02]];
      const { geo } = shaftGeometry(pts, local, boat.deckY + 0.04, 1.7);
      const m = new THREE.Mesh(geo, shaftMaterial(0.2));
      m.layers.set(1);
      m.renderOrder = 5;
      boat.group.add(m);
    }
    // 穿过舱室、从背光一侧的门窗透出去的光束
    const xF = h.cx + h.l / 2, xB = h.cx - h.l / 2, hw = h.w / 2;
    const quadX = (x, z0, z1, a, c) => [[x, a, z0], [x, a, z1], [x, c, z1], [x, c, z0]];
    const quadZ = (z, x0, x1) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
    const exits = [];
    if (local.x < -0.2) exits.push(quadX(xB, 0.04, hw - 0.14, boat.deckY + 0.55, boat.deckY + 1.6), quadX(xB, -hw + 0.14, -0.19, y0, y1));
    if (local.x > 0.2) exits.push(quadX(xF, -hw + 0.12, -0.14, y0, y1), quadX(xF, 0.14, hw - 0.12, y0, y1));
    if (local.z < -0.15) exits.push(quadZ(-hw, h.cx + 0.05, xF - 0.14));
    if (local.z > 0.15) exits.push(quadZ(hw, h.cx + 0.08, xF - 0.14));
    for (const pts of exits) {
      const { geo } = shaftGeometry(pts, local, boat.deckY + 0.03, 1.9);
      const m = new THREE.Mesh(geo, shaftMaterial(0.27));
      m.layers.set(1);
      m.renderOrder = 8;
      boat.group.add(m);
    }
  }
  // 云隙洒下的天光束
  const sky = [
    { x: 2.5, z: -3.0, r: 1.5, s: 0.095, ph: 0.0 },
    { x: 8.0, z: -7.5, r: 2.2, s: 0.072, ph: 2.1 },
    { x: -1.5, z: 7.5, r: 1.1, s: 0.06, ph: 4.0 },
    { x: 13.0, z: 5.0, r: 1.8, s: 0.062, ph: 5.3 },
  ];
  const beams = sky.map((b) => {
    const L = 19;
    const geo = new THREE.CylinderGeometry(b.r * 0.62, b.r, L, 40, 1, true);
    geo.translate(0, L / 2, 0);
    const mat = transparent(
      /* glsl */ `
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
      /* glsl */ `
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      uniform float uStrength; uniform float uPhase;
      ${NOISE}
      ${ENV}
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float soft = pow(abs(dot(normalize(vN), V)), 2.2);
        float streaks = 0.55 + 0.45 * vnoise(vec2(vUv.x * 26.0 + uPhase * 7.0, uTime * 0.11));
        float along = smoothstep(0.0, 0.05, vUv.y) * (1.0 - smoothstep(0.35, 0.95, vUv.y));
        float breathe = 0.78 + 0.22 * sin(uTime * 0.23 + uPhase);
        float a = uStrength * soft * streaks * along * breathe * sunVis(vW.xz);
        a = mix(a, floor(a * 40.0 + 0.5) / 40.0, 0.5);
        float camFade = smoothstep(1.0, 6.0, length(cameraPosition - vW));
        oColor = vec4(vec3(1.0, 0.88, 0.56) * a * camFade, 1.0);
      }`,
      { uStrength: { value: b.s }, uPhase: { value: b.ph } },
      { additive: true }
    );
    const m = addT(scene, geo, mat, 11);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...SUN));
    m.position.set(b.x, 0, b.z);
    return { m, b };
  });
  // 室内浮尘
  const N = 170;
  const pos = new Float32Array(N * 3), data = new Float32Array(N * 4);
  const r = rng(5401);
  const motes = [];
  for (let i = 0; i < N; i++) {
    const v = volumes[i % Math.max(volumes.length, 1)];
    if (!v) break;
    const a = r(), c = r(), k = r.range(0.05, 0.85);
    const lerp3 = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    const p0 = lerp3(lerp3(v.pts[0], v.pts[1], a), lerp3(v.pts[3], v.pts[2], a), c);
    const p1 = lerp3(lerp3(v.ends[0], v.ends[1], a), lerp3(v.ends[3], v.ends[2], a), c);
    motes.push({ p: lerp3(p0, p1, k), ph: r() * TAU });
    data.set([r.range(0.016, 0.032), 1, r(), 0], i * 4);
  }
  const mgeo = instanced(new THREE.PlaneGeometry(1, 1), motes.length, { iPos: [pos, 3], iData: [data, 4] });
  const mmat = transparent(
    SPRITE_VERT,
    /* glsl */ `
    varying vec2 vUv; varying vec4 vData; varying float vVis;
    uniform float uTime;
    void main(){
      float r = length(vUv - 0.5) * 2.0;
      float tw = 0.45 + 0.55 * sin(uTime * (0.7 + vData.z) + vData.z * 50.0);
      float a = (1.0 - smoothstep(0.3, 1.0, r)) * tw * vVis;
      if (a < 0.03) discard;
      oColor = vec4(vec3(1.0, 0.9, 0.6) * a * 0.85, 1.0);
    }`,
    { uPx: shared.uPx },
    { additive: true }
  );
  addT(scene, mgeo, mmat, 9);
  return {
    update(t) {
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        pos[i * 3] = m.p[0] + Math.sin(t * 0.23 + m.ph) * 0.16;
        pos[i * 3 + 1] = m.p[1] + Math.sin(t * 0.17 + m.ph * 2) * 0.12;
        pos[i * 3 + 2] = m.p[2] + Math.cos(t * 0.19 + m.ph) * 0.16;
      }
      mgeo.attributes.iPos.needsUpdate = true;
      beams.forEach(({ m, b }, i) => {
        const x = b.x + Math.sin(t * 0.07 + b.ph) * 1.4, z = b.z + Math.cos(t * 0.053 + b.ph) * 0.9;
        m.position.set(x, 0, z);
        shared.uShaft.value[i].set(x, z, b.r * 1.15, 1);
      });
    },
  };
}

// ───────── 彩虹与雾 ─────────
function buildSkyFx(scene) {
  const uRainbow = { value: 0 };
  const R = 15.5, W = 1.9;
  const geo = new THREE.RingGeometry(R - W, R, 128, 6, 0, Math.PI);
  const mat = transparent(
    /* glsl */ `
    varying vec2 vP; varying vec3 vW;
    void main(){ vP = position.xy; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    /* glsl */ `
    varying vec2 vP; varying vec3 vW; uniform float uRainbow;
    void main(){
      float k = (length(vP) - ${(R - W).toFixed(2)}) / ${W.toFixed(2)};
      // 由内向外：紫 蓝 青 绿 黄 橙 红，平涂色带
      float i = floor(k * 7.0);
      vec3 c = i < 1.0 ? vec3(0.70, 0.62, 0.95) : i < 2.0 ? vec3(0.52, 0.70, 0.98) : i < 3.0 ? vec3(0.52, 0.90, 0.95) :
               i < 4.0 ? vec3(0.62, 0.94, 0.66) : i < 5.0 ? vec3(1.0, 0.95, 0.55) : i < 6.0 ? vec3(1.0, 0.74, 0.45) : vec3(1.0, 0.55, 0.52);
      float a = uRainbow * 0.18 * smoothstep(0.0, 0.1, k) * (1.0 - smoothstep(0.9, 1.0, k));
      a *= smoothstep(-0.2, 4.5, vW.y);
      if (a < 0.004) discard;
      oColor = vec4(c, a);
    }`,
    { uRainbow }
  );
  const bow = addT(scene, geo, mat, 1);
  bow.position.set(3.0, -2.2, -19.5);

  // 卡通雾带
  const mistMat = (seed, alpha) =>
    transparent(
      /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      /* glsl */ `
      varying vec2 vUv; varying vec3 vW; uniform float uSeed; uniform float uAlpha;
      ${NOISE}
      ${ENV}
      void main(){
        vec2 p = vec2(vUv.x * 16.0 - uTime * 0.11 + uSeed, vUv.y * 2.2);
        float n = vnoise(p) * 0.65 + vnoise(p * 2.4 + 5.0) * 0.35;
        float shape = n - abs(vUv.y - 0.42) * 0.95;
        float a = smoothstep(0.20, 0.23, shape) * 0.55 + smoothstep(0.38, 0.41, shape) * 0.45;
        a *= uAlpha * smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
        a *= smoothstep(0.6, 3.0, length(cameraPosition - vW));
        if (a < 0.01) discard;
        oColor = vec4(vec3(0.925, 0.975, 0.975) * mix(1.0, 0.75, uDark), a);
      }`,
      { uSeed: { value: seed }, uAlpha: { value: alpha } }
    );
  for (const [z, y, h, a, seed, w, x] of [[-15.5, 0.5, 1.1, 0.26, 1.0, 23, 6.4], [-17.3, 1.05, 1.8, 0.46, 7.3, 24, 6], [-14.2, 0.28, 0.7, 0.18, 13.1, 16, 9]]) {
    const m = addT(scene, new THREE.PlaneGeometry(w, h), mistMat(seed, a), 2);
    m.position.set(x, y, z);
  }
  return {
    update(env) {
      uRainbow.value = env.rainbow;
      bow.visible = env.rainbow > 0.005;
    },
  };
}

// ───────── 浪花 ─────────
// 主体是贴着水面、边缘破碎的卡通泡沫圈，拍击时向外扩开再散掉；另有少量细小水珠
function buildFoam(scene, reg, shared) {
  const pts = reg.foam.map(([x, z]) => ({ x, z, base: 1 }));
  // 岸壁与防波堤边：平时很弱，航迹浪到来时拍岸
  for (let x = -4.5; x <= 10.6; x += 1.1) pts.push({ x, z: 3.86, base: 0.14 });
  for (let z = -9; z <= 3; z += 1.2) pts.push({ x: -4.86, z, base: 0.14 });
  for (let z = 4.8; z <= 17; z += 1.4) pts.push({ x: 11.14, z, base: 0.18 });
  for (let x = -4; x <= 4; x += 1.0) pts.push({ x, z: -9.5, base: 0.12 });
  const r = rng(5501);
  const arr = pts.map((p) => ({ ...p, arrivals: wakeArrivals(p.x, p.z), ph: r() * 10, period: r.range(2.6, 4.6) }));

  // 泡沫斑：每个点两片，相位错开
  const NP = arr.length * 2;
  const pPos = new Float32Array(NP * 3), pData = new Float32Array(NP * 4);
  const patches = [];
  for (let i = 0; i < arr.length; i++) {
    for (let k = 0; k < 2; k++) patches.push({ i, off: k * 0.5 + r.range(-0.08, 0.08), dx: r.range(-0.2, 0.2), dz: r.range(-0.2, 0.2), seed: r() * 50 });
  }
  const plane = new THREE.PlaneGeometry(2, 2, 6, 6);
  const pGeo = instanced(plane, NP, { iPos: [pPos, 3], iData: [pData, 4] });
  const pMat = transparent(
    /* glsl */ `
    attribute vec3 iPos; attribute vec4 iData;
    uniform float uTime;
    varying vec2 vP; varying vec4 vData; varying vec2 vW;
    ${WAVE}
    void main(){
      vP = position.xy; vData = iData;
      vec3 p = vec3(iPos.x + position.x * iData.x, 0.0, iPos.z - position.y * iData.x);
      p.y = waveH(p.xz, uTime) + 0.014 + iPos.y;
      vW = p.xz;
      gl_Position = iData.x > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
    }`,
    /* glsl */ `
    varying vec2 vP; varying vec4 vData; varying vec2 vW;
    uniform float uTime; uniform float uDark;
    ${NOISE}
    void main(){
      float k = vData.y;
      vec2 q = vP + (vec2(vnoise(vP * 2.3 + vData.z), vnoise(vP * 2.3 - vData.z)) - 0.5) * 0.42;
      float r = length(q);
      float ang = atan(q.y, q.x);
      // 向外扩开的破碎圈
      float R = 0.32 + 0.55 * k;
      float w = 0.2 * (1.0 - k) + 0.035;
      float n = vnoise(q * 5.5 + vData.z + uTime * 0.12);
      float n2 = vnoise(q * 12.0 - vData.z - uTime * 0.2);
      float ring = 1.0 - smoothstep(w * 0.75, w, abs(r - R));
      ring *= step(0.36 + 0.3 * k, n * 0.7 + n2 * 0.3 + 0.1 * sin(ang * 3.0 + vData.z));
      // 拍击瞬间中心的一团
      float core = step(r, 0.36 * (1.0 - k * 1.4)) * step(0.34, n2 * 0.5 + n * 0.5);
      // 稀疏的小泡点
      vec2 cell = floor(q * 7.0 + vData.z);
      vec2 f = fract(q * 7.0 + vData.z) - 0.5;
      float dots = step(length(f), 0.2) * step(0.8, hash12(cell)) * step(r, R + 0.18) * step(R - 0.45, r);
      float m = max(max(ring, core), dots);
      if (m < 0.5) discard;
      vec3 col = mix(vec3(0.985, 1.0, 1.0), vec3(0.74, 0.92, 0.93), step(0.56, n2) * (1.0 - core));
      col *= mix(vec3(1.0), vec3(0.65, 0.73, 0.9), uDark);
      oColor = vec4(col, vData.w);
    }`
  );
  addT(scene, pGeo, pMat, 4);

  // 细小水珠：只在拍得够猛时出现
  const PER = 3;
  const n = arr.length * PER;
  const pos = new Float32Array(n * 3), data = new Float32Array(n * 4);
  const parts = [];
  for (let i = 0; i < arr.length; i++) {
    for (let k = 0; k < PER; k++) parts.push({ i, a: r() * TAU, sp: r.range(0.2, 1.0), up: r.range(0.35, 1.0), size: r.range(0.028, 0.055), delay: r.range(0, 0.22) });
  }
  const geo = instanced(new THREE.PlaneGeometry(1, 1), n, { iPos: [pos, 3], iData: [data, 4] });
  const mat = transparent(
    SPRITE_VERT,
    /* glsl */ `
    varying vec2 vUv; varying vec4 vData; varying float vVis;
    void main(){
      vec2 p = (vUv - 0.5) * 2.0;
      float r = length(p);
      if (r > 0.92) discard;
      vec3 col = mix(vec3(0.99, 1.0, 1.0), vec3(0.72, 0.91, 0.92), step(0.1, -p.y - p.x * 0.3));
      oColor = vec4(col, vData.w);
    }`,
    { uPx: shared.uPx }
  );
  addT(scene, geo, mat, 5);

  return {
    update(t, env) {
      const amp = arr.map((p) => {
        const wk = Math.abs(wakeSignal(p.arrivals, env.voyages, t));
        // 灯塔堤头一带浪更大
        const head = p.x > 3 && p.x < 6.8 && p.z < -9 && p.z > -12.4 ? 1.35 : 1;
        return { wk, strength: p.base * (0.75 + 0.25 * Math.sin(t * 0.6 + p.ph)) * head + wk * 3.2 };
      });
      for (let j = 0; j < patches.length; j++) {
        const P = patches[j];
        const s = arr[P.i];
        const A = amp[P.i];
        const k = fract((t + s.ph) / s.period + P.off);
        const g = Math.min(A.strength, 1.7);
        const quiet = s.base < 0.5;
        pPos[j * 3] = s.x + P.dx;
        pPos[j * 3 + 1] = j % 2 ? 0.004 : 0;
        pPos[j * 3 + 2] = s.z + P.dz;
        pData[j * 4] = g > 0.02 ? (quiet ? 0.34 : 0.5) + 0.34 * Math.min(g, 1.5) : 0;
        pData[j * 4 + 1] = k;
        pData[j * 4 + 2] = P.seed;
        pData[j * 4 + 3] = smooth(0, 0.12, k) * (1 - smooth(0.55, 1.0, k)) * clamp(g * 1.9, 0, 0.95);
      }
      for (let j = 0; j < parts.length; j++) {
        const P = parts[j];
        const s = arr[P.i];
        const A = amp[P.i];
        const u = fract((t + s.ph) / s.period - P.delay * 0.2);
        let k = (u * s.period) / 0.8;
        // 航迹浪到达时加快翻涌
        if (A.wk > 0.05) k = fract(t * 1.6 + P.delay * 2 + P.a);
        let size = 0, x = s.x, y = 0.03, z = s.z, alpha = 0;
        if (k < 1 && A.strength > 0.45) {
          const g = Math.min(A.strength, 1.7);
          const spread = 0.1 + k * 0.4 * P.sp;
          x = s.x + Math.cos(P.a) * spread;
          z = s.z + Math.sin(P.a) * spread;
          y = 0.04 + 4 * k * (1 - k) * 0.24 * P.up * g;
          size = P.size * (1 - k * 0.55) * (0.45 + 0.55 * Math.min(g, 1.3));
          alpha = (1 - smooth(0.6, 1.0, k)) * Math.min(1, g);
        }
        pos[j * 3] = x;
        pos[j * 3 + 1] = y;
        pos[j * 3 + 2] = z;
        data[j * 4] = size;
        data[j * 4 + 1] = 1;
        data[j * 4 + 2] = P.a;
        data[j * 4 + 3] = alpha;
      }
      pGeo.attributes.iPos.needsUpdate = true;
      pGeo.attributes.iData.needsUpdate = true;
      geo.attributes.iPos.needsUpdate = true;
      geo.attributes.iData.needsUpdate = true;
    },
  };
}

export function buildWeather(scene, reg, boats) {
  const boxes = [];
  const tops = [];
  for (let i = 0; i < MAX_BOX; i++) {
    boxes.push(new THREE.Vector4(1000, 1000, 1000, 1000));
    tops.push(0);
  }
  const W = BUILDINGS.warehouse, R = BUILDINGS.waiting;
  const fixed = [
    [W.x0 - 0.45, W.x1 + 0.45, W.z0 - 0.4, W.z1 + 0.4, QUAY_Y + W.h + 0.9],
    [R.x0 - 0.45, R.x1 + 0.65, R.z0 - 0.45, R.z1 + 0.65, QUAY_Y + R.h + 0.55],
    [-18.0, -15.2, 1.9, 6.2, QUAY_Y + 2.9],
    [7.3, 10.3, 11.6, 13.1, QUAY_Y + 0.25],
    [-9.85, -8.4, 5.1, 6.4, QUAY_Y + 2.1],
  ];
  fixed.forEach((b, i) => {
    boxes[i].set(b[0], b[1], b[2], b[3]);
    tops[i] = b[4];
  });
  const shared = {
    uPx: { value: 0.0006 },
    uBox: { value: boxes },
    uBoxTop: { value: tops },
    uShaft: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1, 0)) },
  };
  buildRain(scene, shared);
  buildSplashes(scene, shared);
  const beads = buildBeads(scene, reg, shared);
  const drips = buildDrips(scene, reg, shared);
  const shafts = buildShafts(scene, reg, boats, shared);
  const skyfx = buildSkyFx(scene);
  const foam = buildFoam(scene, reg, shared);
  const corner = new THREE.Vector3();
  return {
    shared,
    update(t, env) {
      // 船舱顶下不落雨
      let k = fixed.length;
      for (const { boat, roof } of boats.roofs()) {
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (const sx of [roof.x0, roof.x1]) {
          for (const sz of [-roof.w, roof.w]) {
            corner.set(sx, roof.y, sz).applyMatrix4(boat.group.matrixWorld);
            x0 = Math.min(x0, corner.x);
            x1 = Math.max(x1, corner.x);
            z0 = Math.min(z0, corner.z);
            z1 = Math.max(z1, corner.z);
          }
        }
        if (k < MAX_BOX) {
          boxes[k].set(x0, x1, z0, z1);
          tops[k] = corner.y;
          k++;
        }
      }
      beads.update();
      drips.update(t);
      shafts.update(t);
      skyfx.update(env);
      foam.update(t, env);
    },
  };
}

export { inWater, clamp };
