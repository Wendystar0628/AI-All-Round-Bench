// 港湾水面（色块化倒影）与水体剖面
import * as THREE from 'three';
import { pickU } from '../core/materials.js';
import { NOISE, ENV, RIPPLE } from '../core/glsl.js';
import { HALF, inWater } from '../config.js';
import { seabedY } from './base.js';

export const WAVE = /* glsl */ `
float waveH(vec2 p, float t){
  return 0.018 * sin(dot(p, vec2(1.7, 1.1)) + t * 1.35)
       + 0.012 * sin(dot(p, vec2(-1.2, 2.9)) - t * 1.9)
       + 0.009 * sin(dot(p, vec2(3.7, -0.8)) + t * 2.4)
       + 0.014 * sin(dot(p, vec2(0.45, 0.62)) - t * 0.8);
}
vec2 waveSlope(vec2 p, float t){
  vec2 g = vec2(0.0);
  g += vec2(1.7, 1.1) * 0.018 * cos(dot(p, vec2(1.7, 1.1)) + t * 1.35);
  g += vec2(-1.2, 2.9) * 0.012 * cos(dot(p, vec2(-1.2, 2.9)) - t * 1.9);
  g += vec2(3.7, -0.8) * 0.009 * cos(dot(p, vec2(3.7, -0.8)) + t * 2.4);
  g += vec2(0.45, 0.62) * 0.014 * cos(dot(p, vec2(0.45, 0.62)) - t * 0.8);
  return g;
}
`;

function surfaceGeometry() {
  const pos = [], idx = [];
  const step = 0.4;
  const xs = [], zs = [];
  const fill = (arr, a, b) => {
    const n = Math.max(1, Math.round((b - a) / step));
    for (let i = 0; i < n; i++) arr.push(a + ((b - a) * i) / n);
  };
  fill(xs, -5, 11);
  fill(xs, 11, HALF);
  xs.push(HALF);
  fill(zs, -HALF, 4);
  fill(zs, 4, HALF);
  zs.push(HALF);
  const nx = xs.length, nz = zs.length;
  for (const z of zs) for (const x of xs) pos.push(x, 0, z);
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
      if (!inWater(cx, cz)) continue;
      const a = j * nx + i, b = a + 1, c = a + nx + 1, d = a + nx;
      idx.push(a, d, c, a, c, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export function buildWater(scene) {
  const uniforms = {
    ...pickU('uTime', 'uSunDir', 'uWind', 'uGust', 'uCloud', 'uCloudDir', 'uDark', 'uRain'),
    uRefl: { value: null },
    uReflMat: { value: new THREE.Matrix4() },
    uBoatA: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(100, 100, 1, 0)) },
    uBoatB: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(1, 1, 0, 0)) },
    uBuoy: { value: [0, 1, 2].map(() => new THREE.Vector4(100, 100, 0.4, 0)) },
    uPass: { value: [0, 1].map(() => new THREE.Vector4(100, 100, 1, 0)) },
  };
  const surface = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vW;
      ${WAVE}
      void main(){
        vec3 p = position;
        p.y = waveH(p.xz, uTime);
        vW = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      layout(location = 0) out highp vec4 oColor;
      varying vec3 vW;
      uniform sampler2D uRefl; uniform mat4 uReflMat;
      uniform vec4 uBoatA[4]; uniform vec4 uBoatB[4];
      uniform vec4 uBuoy[3]; uniform vec4 uPass[2];
      ${NOISE}
      ${ENV}
      ${WAVE}
      ${RIPPLE}
      float boxDist(vec2 p, vec2 a, vec2 b){ vec2 d = max(max(a - p, p - b), 0.0); return length(d); }
      void main(){
        vec2 p = vW.xz;
        float t = uTime;
        vec3 V = normalize(cameraPosition - vW);
        float gust = gustAt(p);
        vec2 slope = waveSlope(p, t);
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
        float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.0);
        float vis = sunVis(p);

        // 以视线方向排布的坐标：波纹条带始终“横卧”在画面里
        vec2 camF = normalize(vec2(-viewMatrix[0][2], -viewMatrix[2][2]) + 1e-5);
        vec2 camR = vec2(-camF.y, camF.x);
        vec2 q = vec2(dot(p, camR), dot(p, camF));

        float n1 = vnoise(vec2(q.x * 0.85 + t * 0.21, q.y * 3.3 - t * 0.55));
        float n2 = vnoise(vec2(q.x * 2.1 - t * 0.33, q.y * 7.2 + t * 0.42));
        // 卡通水面倒影：横向摆动为主，过渡收窄但不做硬切，避免碎方块
        float offX = (smoothstep(0.56, 0.66, n1) - (1.0 - smoothstep(0.34, 0.44, n1))) * 0.0072
                   + (smoothstep(0.58, 0.70, n2) - (1.0 - smoothstep(0.30, 0.42, n2))) * 0.0030
                   + sin(q.y * 11.0 - t * 1.7 + n1 * 5.0) * 0.0022;
        float offY = (smoothstep(0.54, 0.64, n2) - (1.0 - smoothstep(0.36, 0.46, n2))) * 0.0030;
        float amp = 1.0 + gust * 1.8;

        vec4 rc = uReflMat * vec4(vW, 1.0);
        vec2 ruv = rc.xy / rc.w;
        vec2 duv = ruv + vec2(offX, offY) * amp + slope * 0.022;
        // 先把细节揉成大色块，再做色阶化
        vec2 px = 1.0 / vec2(textureSize(uRefl, 0));
        vec4 R = texture(uRefl, duv) * 0.28;
        R += (texture(uRefl, duv + px * vec2(3.2, 0.0)) + texture(uRefl, duv - px * vec2(3.2, 0.0))) * 0.16;
        R += (texture(uRefl, duv + px * vec2(1.2, 1.6)) + texture(uRefl, duv - px * vec2(1.2, 1.6))
            + texture(uRefl, duv + px * vec2(-1.2, 1.6)) + texture(uRefl, duv - px * vec2(-1.2, 1.6))) * 0.10;

        // —— 天光底色：平涂色带 ——
        vec3 deepC = vec3(0.200, 0.560, 0.640);
        vec3 midC  = vec3(0.385, 0.735, 0.750);
        vec3 paleC = vec3(0.665, 0.895, 0.885);
        vec3 skyC  = vec3(0.855, 0.955, 0.950);
        float band = vnoise(vec2(q.x * 0.30 + t * 0.04, q.y * 1.15 - t * 0.13)) + (vnoise(q * vec2(1.1, 3.6) + vec2(0.0, t * 0.3)) - 0.5) * 0.35;
        vec3 base = mix(deepC, midC, smoothstep(0.34, 0.36, band));
        base = mix(base, paleC, smoothstep(0.66, 0.68, band) * (0.45 + 0.55 * fres));
        base = mix(base, skyC, fres * 0.55 * smoothstep(0.50, 0.53, band));
        base = mix(base, paleC, fres * 0.35);

        // —— 倒影色块化 ——
        vec3 col = base;
        float cut = step(0.73, vnoise(vec2(q.x * 0.8 - t * 0.19, q.y * 5.3 + t * 0.85)));
        float obj = step(0.45, R.a) * (1.0 - cut);
        if (obj > 0.5) {
          vec3 r = R.rgb / max(R.a, 0.001);
          float lum = dot(r, vec3(0.30, 0.59, 0.11));
          float sat = max(r.r, max(r.g, r.b)) - min(r.r, min(r.g, r.b));
          vec3 pc;
          bool warm = r.r > r.b * 1.18;
          if (warm && sat > 0.24) pc = mix(floor(r * 3.5 + 0.5) / 3.5, midC, 0.26);
          else if (lum > 0.83) pc = vec3(0.925, 0.980, 0.975);
          else if (lum > 0.68) pc = vec3(0.690, 0.900, 0.895);
          else if (lum > 0.52) pc = vec3(0.340, 0.690, 0.715);
          else if (lum > 0.34) pc = vec3(0.170, 0.505, 0.610);
          else pc = vec3(0.090, 0.320, 0.500);
          col = pc;
        }

        // —— 阵风：细碎波纹向岸推进 ——
        if (gust > 0.01) {
          vec2 perp = vec2(-uWind.y, uWind.x);
          float gn = vnoise(vec2(dot(p, uWind) * 6.5 - t * 9.0, dot(p, perp) * 2.3));
          float gm = vnoise(p * 0.9 - uWind * t * 2.0);
          float k = gust * smoothstep(0.25, 0.7, gm);
          col = mix(col, vec3(0.155, 0.455, 0.600), step(0.60, gn) * k * 0.85);
          col = mix(col, vec3(0.88, 0.97, 0.97), step(0.80, gn) * k * 0.8);
          col = mix(col, vec3(0.25, 0.58, 0.68), k * 0.18);
        }

        float alpha = obj > 0.5 ? mix(0.78, 0.96, fres) : mix(0.48, 0.93, fres);

        // 离岸壁近处更清透，看得见水下
        float dW = min(min(boxDist(p, vec2(-5.0, 4.0), vec2(11.0, 20.0)), boxDist(p, vec2(-30.0, -30.0), vec2(-5.0, 4.0))), boxDist(p, vec2(-5.0, -11.4), vec2(4.55, -9.6)));
        alpha *= mix(0.80, 1.0, smoothstep(0.0, 1.6, dW));

        // 岸边细泡沫线
        float fw = 0.055 + 0.04 * sin(t * 1.7 + p.x * 2.3 + p.y * 1.9) + gust * 0.04;
        float fn = vnoise(p * 7.0 + vec2(t * 0.5, -t * 0.4));
        float foam = (1.0 - smoothstep(fw, fw + 0.02, dW)) * step(0.34, fn);
        float foam2 = (1.0 - smoothstep(0.012, 0.028, abs(dW - 0.2 - 0.09 * sin(t * 1.1 + p.x * 1.3 + p.y)))) * step(0.60, vnoise(p * 3.1 - t * 0.3));

        // 船体周围：接触泡沫与扩散涟漪
        float shade = 0.0;
        for (int i = 0; i < 4; i++) {
          vec4 A = uBoatA[i], B = uBoatB[i];
          vec2 d = p - A.xy;
          if (dot(d, d) > 30.0) continue;
          vec2 l = vec2(d.x * A.z - d.y * A.w, d.x * A.w + d.y * A.z);
          float e = length(vec2(l.x / (B.x * 1.01), l.y / (B.y * 0.98)));
          float rd = (e - 1.0) * B.y * 1.15;
          float ang = atan(l.y, l.x);
          // 系泊时只有一线断续的接触白沫，行驶时才加宽
          float w = 0.022 + 0.026 * sin(t * 2.1 + ang * 7.0 + float(i)) + B.z * 0.16;
          foam = max(foam, step(-0.02, rd) * (1.0 - smoothstep(w, w + 0.02, rd)) * step(mix(0.47, 0.28, B.z), fn) * mix(0.82, 1.0, B.z));
          float k = fract(t * 0.38 + float(i) * 0.27);
          float ring = 1.0 - smoothstep(0.012, 0.03, abs(rd - 0.14 - k * 0.55));
          foam2 = max(foam2, ring * (1.0 - k) * step(0.42, vnoise(vec2(ang * 5.0, float(i)) + t * 0.2)));
          shade = max(shade, (1.0 - smoothstep(0.0, 0.35, rd)) * 0.8);
        }
        for (int i = 0; i < 3; i++) {
          vec4 B = uBuoy[i];
          float d = length(p - B.xy) - B.z;
          foam = max(foam, step(-0.02, d) * (1.0 - smoothstep(0.05, 0.075, d)) * step(0.32, fn));
          float k = fract(t * 0.45 + float(i) * 0.4);
          foam2 = max(foam2, (1.0 - smoothstep(0.012, 0.03, abs(d - k * 0.6))) * (1.0 - k) * (0.6 + B.w));
        }
        // 远处渔船的航迹
        for (int i = 0; i < 2; i++) {
          vec4 S = uPass[i];
          float back = -(p.x - S.x) * S.z - 0.6;
          float lat = abs(p.y - S.y);
          if (back > 0.0 && back < 5.0) {
            float arm = 1.0 - smoothstep(0.04, 0.09, abs(lat - 0.16 - back * 0.16));
            float core = (1.0 - smoothstep(0.08, 0.2, lat)) * step(0.45 + back * 0.08, fn);
            foam = max(foam, max(arm * step(0.35, fn), core) * (1.0 - back / 5.0) * S.w);
          }
        }
        col = mix(col, col * vec3(0.55, 0.75, 0.82), shade * (obj > 0.5 ? 0.25 : 0.55));

        // 雨滴涟漪
        vec3 rip = rainRings(p, 0.78, 1.0, uRain * 0.72);
        vec3 rip2 = rainRings(p + vec2(3.37, 1.91), 1.3, 7.0, uRain * 0.45);
        float ring = max(rip.x, rip2.x * 0.85);
        vec2 rn = rip.yz + rip2.yz;
        col = mix(col, vec3(0.90, 0.98, 0.98), ring * 0.55);
        col = mix(col, vec3(0.13, 0.42, 0.55), clamp(dot(rn, camF) * 0.55, 0.0, 1.0) * 0.5);
        alpha = max(alpha, ring * 0.8);

        col = mix(col, vec3(0.97, 1.0, 1.0), foam);
        col = mix(col, vec3(0.86, 0.97, 0.97), foam2 * 0.75);
        alpha = max(alpha, max(foam * 0.96, foam2 * 0.8));

        // 间歇闪烁的粼光
        vec3 refl = reflect(-V, N);
        float path = pow(max(dot(normalize(refl.xz + 1e-4), normalize(uSunDir.xz)), 0.0), 6.0);
        float spark = 0.0;
        for (int k = 0; k < 2; k++) {
          float cs = k == 0 ? 0.46 : 0.83;
          vec2 c = floor(p / cs + float(k) * 17.0);
          vec2 h = hash22(c + 3.1);
          if (hash12(c + 11.0) > 0.10 + path * 0.30) continue;
          float ph = fract(t * (0.28 + h.x * 0.42) + h.y * 9.0);
          float on = smoothstep(0.0, 0.07, ph) * (1.0 - smoothstep(0.09, 0.22, ph));
          vec2 ctr = (c - float(k) * 17.0 + 0.2 + 0.6 * hash22(c + 7.7)) * cs;
          vec2 d = p - ctr;
          vec2 dq = vec2(dot(d, camR), dot(d, camF));
          float sz = (k == 0 ? 0.085 : 0.15) * (0.6 + 0.6 * on);
          float star = max(1.0 - smoothstep(sz * 0.7, sz, abs(dq.x) + abs(dq.y) * 7.0), 1.0 - smoothstep(sz * 0.4, sz * 0.6, abs(dq.x) * 6.0 + abs(dq.y)));
          spark = max(spark, star * on);
        }
        spark *= vis;
        col = mix(col, vec3(1.0, 0.97, 0.82), spark);
        col += vec3(0.25, 0.18, 0.04) * spark;
        alpha = max(alpha, spark);

        // 云影与天色
        float cs = cloudShade(p);
        col *= mix(vec3(1.0), vec3(0.84, 0.90, 0.95), cs);
        col *= mix(vec3(1.0), vec3(0.54, 0.64, 0.80), uDark);
        float mist = mistAt(vW);
        col = mix(col, MIST_COLOR * mix(1.0, 0.75, uDark), mist * 0.55);

        oColor = vec4(col, alpha);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(surfaceGeometry(), surface);
  mesh.layers.set(1);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  scene.add(mesh);

  // ── 剖面侧壁 ──
  const sideMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: pickU('uTime', 'uSunDir', 'uWind', 'uGust', 'uCloud', 'uCloudDir', 'uDark', 'uRain'),
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec2 aSide;   // x: 沿边坐标, y: 1 顶边
      varying vec3 vW; varying vec2 vSide; varying float vTop;
      ${WAVE}
      void main(){
        vec3 p = position;
        float top = waveH(p.xz, uTime);
        if (aSide.y > 0.5) p.y = top;
        vTop = top;
        vW = p; vSide = aSide;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      layout(location = 0) out highp vec4 oColor;
      varying vec3 vW; varying vec2 vSide; varying float vTop;
      ${NOISE}
      ${ENV}
      void main(){
        float t = uTime;
        float s = vSide.x;
        float depth = clamp((vTop - vW.y) / 3.4, 0.0, 1.0);
        float vis = sunVis(vW.xz);
        vec3 col = mix(vec3(0.56, 0.92, 0.89), vec3(0.075, 0.33, 0.48), smoothstep(0.0, 1.0, depth));
        // 轻微的水层分带
        float layer = vnoise(vec2(s * 0.35 + t * 0.03, vW.y * 2.3));
        col = mix(col, col * 1.12, step(0.62, layer) * (1.0 - depth));
        float a = mix(0.16, 0.50, depth);
        // 斜射入水的光束
        float sx = s + vW.y * 0.55;
        float ray = smoothstep(0.56, 0.60, vnoise(vec2(sx * 1.35 + t * 0.13, 0.5))) * 0.6 + smoothstep(0.66, 0.70, vnoise(vec2(sx * 3.1 - t * 0.19, 4.5))) * 0.4;
        float rf = ray * pow(1.0 - depth, 1.4) * vis;
        col = mix(col, vec3(0.86, 1.0, 0.94), rf * 0.75);
        a += rf * 0.17;
        // 上浮的小气泡与悬浮微粒
        vec2 bp = vec2(s * 2.2, vW.y * 2.2 - t * 0.22);
        vec2 c = floor(bp);
        vec2 h = hash22(c + 2.0);
        if (h.x < 0.085) {
          vec2 f = fract(bp) - (0.3 + 0.4 * hash22(c + 9.0));
          f.x += sin(t * 1.3 + h.y * 20.0 + bp.y * 3.0) * 0.06;
          float r = 0.04 + 0.05 * h.y;
          float d = length(f);
          float bub = (1.0 - smoothstep(0.012, 0.028, abs(d - r)));
          col = mix(col, vec3(0.90, 1.0, 1.0), bub);
          a = max(a, bub * 0.7);
        }
        // 水面线
        float d = vTop - vW.y;
        float line = 1.0 - smoothstep(0.045, 0.06, d);
        float wob = 0.14 + 0.035 * sin(s * 3.0 + t * 1.6) + 0.02 * sin(s * 7.0 - t * 2.3);
        float line2 = (1.0 - smoothstep(0.01, 0.024, abs(d - wob))) * step(0.30, vnoise(vec2(s * 2.6 - t * 0.2, 1.0)));
        col = mix(col, vec3(0.93, 1.0, 1.0), max(line, line2 * 0.85));
        a = max(a, max(line * 0.95, line2 * 0.7));
        // 剖面的玻璃高光
        float gl = fract((s + vW.y * 0.9) * 0.085);
        float streak = smoothstep(0.02, 0.025, gl) * (1.0 - smoothstep(0.07, 0.075, gl)) + 0.5 * smoothstep(0.10, 0.104, gl) * (1.0 - smoothstep(0.118, 0.122, gl));
        col = mix(col, vec3(1.0), streak * 0.45);
        a += streak * 0.08;
        col *= mix(vec3(1.0), vec3(0.6, 0.7, 0.85), uDark);
        col *= mix(1.0, 0.92, cloudShade(vW.xz));
        oColor = vec4(col, a);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const sides = [
    { from: [11, HALF], to: [HALF, HALF], n: [0, 1] },
    { from: [HALF, HALF], to: [HALF, -HALF], n: [1, 0] },
    { from: [HALF, -HALF], to: [-5, -HALF], n: [0, -1] },
  ];
  let sOff = 0;
  for (const sd of sides) {
    const len = Math.hypot(sd.to[0] - sd.from[0], sd.to[1] - sd.from[1]);
    const n = Math.ceil(len / 0.4);
    const pos = [], aside = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const x = sd.from[0] + (sd.to[0] - sd.from[0]) * u, z = sd.from[1] + (sd.to[1] - sd.from[1]) * u;
      pos.push(x, seabedY(x, z), z, x, 0, z);
      aside.push(sOff + len * u, 0, sOff + len * u, 1);
      if (i < n) {
        const k = i * 2;
        idx.push(k, k + 2, k + 3, k, k + 3, k + 1);
      }
    }
    sOff += len;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(aside, 2));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, sideMat);
    m.layers.set(1);
    m.renderOrder = 4;
    m.frustumCulled = false;
    scene.add(m);
  }

  return {
    uniforms,
    update(boats, harbor) {
      boats.state.forEach((s, i) => {
        uniforms.uBoatA.value[i].set(s.x, s.z, Math.cos(s.heading), Math.sin(s.heading));
        uniforms.uBoatB.value[i].set(s.hl, s.hw, s.moving || 0, 0);
      });
      harbor.buoys.list.forEach((b, i) => {
        uniforms.uBuoy.value[i].set(b.g.position.x, b.g.position.z, 0.34, Math.min(1, Math.abs(b.g.position.y) * 5));
      });
      harbor.passing.positions.forEach((p, i) => {
        uniforms.uPass.value[i].set(p[0], p[1], Math.sign(p[2]) || 1, p[3] * 0.62);
      });
    },
  };
}
