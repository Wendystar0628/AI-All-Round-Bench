// water.js — harbour water: surface (posterized planar reflection, ripples, sparkles, wake, foam),
// translucent cross-section walls, and the top-down land / bathymetry map the surface shader samples.
import * as THREE from 'three';
import { U, LAYER, GLSL_COMMON, GLSL_FOG, lin, sharedUniforms } from './core.js';
import { L, seabedY } from './layout.js';
import { profileStrip } from './world.js';

const RECT = { x0: L.PX, z0: -20, w: 31, h: 28 };

function sdBox(x, z, s) { const dx = Math.max(s.x0 - x, 0, x - s.x1), dz = Math.max(s.z0 - z, 0, z - s.z1); return Math.hypot(dx, dz); }

function sdPoly(x, z, s) {
  const dx = Math.max(s.bx0 - x, 0, x - s.bx1), dz = Math.max(s.bz0 - z, 0, z - s.bz1);
  const db = Math.hypot(dx, dz);
  if (db > 1.6) return db;
  const p = s.pts; let d2 = 1e18, inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const ax = p[i][0], az = p[i][1], bx = p[j][0], bz = p[j][1];
    const ex = bx - ax, ez = bz - az, wx = x - ax, wz = z - az;
    const t = Math.min(1, Math.max(0, (wx * ex + wz * ez) / (ex * ex + ez * ez + 1e-12)));
    const qx = wx - ex * t, qz = wz - ez * t; d2 = Math.min(d2, qx * qx + qz * qz);
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  const d = Math.sqrt(d2);
  return inside ? -d : d;
}

export function buildMap(shapes) {
  const N = 512, data = new Uint8Array(N * N * 4);
  for (const s of shapes) if (s.type === 'poly') {
    s.bx0 = Math.min(...s.pts.map(p => p[0])); s.bx1 = Math.max(...s.pts.map(p => p[0]));
    s.bz0 = Math.min(...s.pts.map(p => p[1])); s.bz1 = Math.max(...s.pts.map(p => p[1]));
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = RECT.x0 + RECT.w * i / (N - 1), z = RECT.z0 + RECT.h * j / (N - 1);
    let d = 1e9, fz = 0;
    for (const s of shapes) {
      let ds;
      if (s.type === 'circle') ds = Math.hypot(x - s.x, z - s.z) - s.r;
      else if (s.type === 'poly') ds = sdPoly(x, z, s);
      else ds = sdBox(x, z, s);
      if (s.foam) fz = Math.max(fz, Math.max(0, 1 - ds / (s.foamR || 1.6)));
      d = Math.min(d, ds);
    }
    const k = (j * N + i) * 4;
    const shore = Math.max(0, 1 - Math.max(d, 0) / 1.5);
    data[k] = Math.round(255 * shore * shore * (3 - 2 * shore));
    data[k + 1] = Math.round(255 * Math.min(1, Math.max(0, -seabedY(x, z) / 5.0)));
    data[k + 2] = Math.round(255 * fz);
    data[k + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const WATER_VS = /* glsl */`
varying vec3 vWp; varying vec4 vRc; varying vec4 vSc;
uniform mat4 uReflMatrix; uniform mat4 uShadowMatrix;
${GLSL_COMMON}
float waveH(vec2 p, float t) {
  return sin(dot(p, vec2(0.8, 0.35)) * 0.9 + t * 1.0) * 0.5 + sin(dot(p, vec2(-0.4, 0.9)) * 1.5 - t * 1.3) * 0.3 + sin(dot(p, vec2(0.2, -1.0)) * 2.6 + t * 1.9) * 0.15;
}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y += waveH(wp.xz, uTime) * 0.05;
  vWp = wp.xyz;
  vRc = uReflMatrix * vec4(wp.x, 0.0, wp.z, 1.0);
  vSc = uShadowMatrix * vec4(wp.x, 0.03, wp.z, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const WATER_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying vec3 vWp; varying vec4 vRc; varying vec4 vSc;
uniform highp sampler2DShadow uShadowMap; uniform float uShadowTexel;
uniform sampler2D tRefl; uniform sampler2D tMap; uniform vec4 uMapRect; uniform vec3 uSkyRefl;
uniform vec4 uWake[16]; uniform vec3 uShallow; uniform vec3 uMid; uniform vec3 uDeep; uniform float uFoamBoost;
${GLSL_COMMON}
${GLSL_FOG}
vec2 waveSlope(vec2 p, float t) {
  vec2 s = vec2(0.0);
  s += vec2(0.8, 0.35) * cos(dot(p, vec2(0.8, 0.35)) * 0.9 + t * 1.0) * 0.5;
  s += vec2(-0.4, 0.9) * cos(dot(p, vec2(-0.4, 0.9)) * 1.5 - t * 1.3) * 0.3;
  s += vec2(0.2, -1.0) * cos(dot(p, vec2(0.2, -1.0)) * 2.6 + t * 1.9) * 0.15;
  s += vec2(1.0, 0.2) * cos(dot(p, vec2(1.0, 0.2)) * 5.3 + t * 2.6) * 0.07;
  return s;
}
void main() {
  vec2 p = vWp.xz;
  vec3 V = normalize(cameraPosition - vWp);
  float dist = length(cameraPosition - vWp);
  float g = gustAt(vWp);
  vec2 sl = waveSlope(p, uTime);
  float n1 = vnoise(p * 3.1 + vec2(uTime * 0.6, uTime * 0.35));
  float n2 = vnoise(p * 6.7 - vec2(uTime * 0.8, -uTime * 0.5) + 3.0);
  vec2 slope = sl + vec2(n1 - 0.5, n2 - 0.5) * (0.45 + 1.5 * g);
  vec4 mp = texture2D(tMap, (p - uMapRect.xy) / uMapRect.zw);
  float depth = mp.g * 5.0;
  float shore = mp.r, foamZone = mp.b;
  float dfac = clamp(depth / 3.4, 0.0, 1.0);

  // water body: posterized depth bands with slowly wobbling borders
  float bn = fbm(p * 0.33 + vec2(uTime * 0.03, 0.0));
  float band = dfac + (bn - 0.5) * 0.28 + (n1 - 0.5) * 0.07;
  vec3 body = band < 0.30 ? uShallow : (band < 0.55 ? uMid : (band < 0.82 ? uDeep : uDeep * 0.84));
  body = mix(uShallow * 1.08, body, smoothstep(0.0, 0.3, dfac + 0.25 * (1.0 - shore)));
  float wsh = shadowPCF(uShadowMap, vSc, uShadowTexel * 1.5, 1.0) * uSunVis * (1.0 - 0.6 * cloudShadow(vWp));
  body *= mix(vec3(0.66, 0.82, 0.88), vec3(1.0), wsh);

  // reflection: posterized slope -> crisp, shifting blocks
  vec2 q = floor(slope * 4.0 + 0.5) / 4.0;
  float persp = clamp(42.0 / dist, 0.22, 1.5);
  vec2 ruv = vRc.xy / vRc.w + vec2(q.x * 0.5 + q.y * 0.3, q.y) * 0.05 * persp;
  vec4 rf = texture2D(tRefl, clamp(ruv, 0.002, 0.998));
  float fres = pow(1.0 - max(V.y, 0.0), 2.2);
  float streak = smoothstep(0.52, 0.56, vnoise(vec2(p.x * 0.45 + uTime * 0.12, p.y * 2.4 - uTime * 0.2)) + sl.y * 0.28 + g * 0.22);
  vec3 skyR = mix(uSkyRefl * 0.88, vec3(1.0), fres * 0.5);
  vec3 col = body;
  col = mix(col, skyR, streak * (0.20 + 0.45 * fres) * (0.45 + 0.55 * wsh));
  float lum = dot(rf.rgb, vec3(0.3, 0.6, 0.1));
  vec3 hue = rf.rgb / max(lum, 0.03);
  float ql = lum > 0.80 ? 0.97 : (lum > 0.50 ? 0.66 : (lum > 0.24 ? 0.36 : 0.17));
  vec3 obj = mix(hue * ql, body * (0.5 + ql * 0.95), 0.40);
  float oa = smoothstep(0.03, 0.12, rf.a);
  col = mix(col, obj, oa * 0.88);

  // sparkles
  vec2 cp = p * 3.0; vec2 ci = floor(cp); vec2 cf = fract(cp) - 0.5;
  float h = hash21(ci);
  vec2 cc = (hash22(ci + 1.7) - 0.5) * 0.6;
  float tw = sin(uTime * (1.5 + h * 3.0) + h * 40.0);
  float dd = abs(cf.x - cc.x) + abs(cf.y - cc.y);
  float spk = smoothstep(0.09, 0.0, dd) * smoothstep(0.78, 0.95, tw) * step(0.42, h);
  spk *= (0.45 + g) * (0.35 + 0.65 * fres) * (0.25 + 0.75 * uSunVis);
  col += vec3(1.0, 0.93, 0.72) * spk * 1.5;

  // rain ripples
  float rip = ripple(p, uTime, 1.5, 1.0) + ripple(p + 3.1, uTime * 1.17, 2.4, 2.0) + ripple(p + 7.7, uTime * 0.9, 3.7, 3.0);
  rip *= uRain;
  col = mix(col, vec3(0.96, 1.0, 0.99), clamp(rip, 0.0, 1.0) * 0.40);

  // shore foam (walls, tetrapods, hulls)
  float fn = vnoise(p * 2.3 + vec2(uTime * 0.25, -uTime * 0.2)) * 0.5 + vnoise(p * 5.1 - uTime * 0.3) * 0.5;
  float lap = sin(uTime * 0.9 + (p.x + p.y) * 0.7) * 0.5 + 0.5;
  float sd = (1.0 - shore) * 1.5;
  float fo = sd - lap * 0.05 - (fn - 0.5) * 0.10 - uFoamBoost;
  float foam = smoothstep(0.115, 0.085, fo);
  foam = max(foam, smoothstep(0.36, 0.32, fo) * step(0.50, vnoise(p * 4.3 + vec2(uTime * 0.21, -uTime * 0.17)) * 0.65 + fn * 0.45));
  foam = max(foam, smoothstep(0.50, 0.58, foamZone * (0.72 + 0.3 * lap) + (fn - 0.5) * 0.5 + uFoamBoost * 0.6));
  col = mix(col, vec3(0.97, 0.99, 0.98), foam);

  // wake of the boat that left its berth
  float wk = 0.0, wkFoam = 0.0;
  for (int i = 0; i < 16; i++) {
    vec4 w = uWake[i];
    float d = length(p - w.xy);
    float rad = w.z * 1.9;
    wk = max(wk, smoothstep(0.42, 0.0, abs(d - rad - 0.25)) * w.w);
    wkFoam = max(wkFoam, smoothstep(1.3, 0.25, d) * smoothstep(5.0, 0.4, w.z) * w.w);
  }
  col = mix(col, vec3(0.90, 0.98, 0.97), wk * 0.5);
  float wfn = step(0.40, vnoise(p * 4.0 + uTime * 0.5) * 0.6 + wkFoam * 0.85) * step(0.04, wkFoam);
  col = mix(col, vec3(0.98, 1.0, 0.99), wfn);

  float alpha = mix(0.46, 0.78, smoothstep(0.0, 1.0, dfac));
  alpha = max(alpha, max(oa * 0.82, foam * 0.95));
  alpha = max(alpha, max(wfn, spk));

  if (!gl_FrontFacing) {
    // underside seen through the cross-section wall
    vec3 uc = mix(uShallow * 1.12, vec3(0.96, 1.0, 1.0), causticPattern(p * 0.9, uTime) * 0.8 + streak * 0.3);
    col = uc; alpha = 0.5;
  }
  col = applyAirFog(col, vWp, 1.0);
  gl_FragColor = vec4(col, alpha);
  gNormal = vec4(0.0);
}`;

const WALL_VS = /* glsl */`
varying vec3 vWp; varying vec2 vUv;
void main() { vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const WALL_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying vec3 vWp; varying vec2 vUv;
uniform vec3 uShallow; uniform vec3 uDeep;
${GLSL_COMMON}
${GLSL_FOG}
void main() {
  float h = vWp.y;
  float t = clamp(1.0 + h / 4.2, 0.0, 1.0);
  vec3 col = mix(uDeep * 0.92, uShallow, t * t);
  float along = vWp.x + vWp.z;
  float sh = causticPattern(vec2(along * 0.5 + h * 0.3, h * 0.22 + uTime * 0.05), uTime * 0.8);
  col += vec3(0.55, 0.85, 0.80) * sh * 0.22 * t;
  float a = mix(0.46, 0.20, t);
  float top = smoothstep(-0.07, -0.02, h);
  col = mix(col, vec3(0.97, 1.0, 1.0), top); a = mix(a, 0.92, top);
  gl_FragColor = vec4(col, a);
  gNormal = vec4(0.0);
}`;

export function buildWater(scene, shapes) {
  const map = buildMap(shapes);
  const nx = 62, nz = 56;
  const pos = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) pos.push(RECT.x0 + RECT.w * i / nx, 0, RECT.z0 + RECT.h * j / nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const cols = { uShallow: { value: lin(0x86e0cf) }, uMid: { value: lin(0x4fc2bf) }, uDeep: { value: lin(0x2a9aa6) } };
  const uniforms = sharedUniforms({
    tRefl: { value: null }, tMap: { value: map }, uMapRect: { value: new THREE.Vector4(RECT.x0, RECT.z0, RECT.w, RECT.h) },
    uReflMatrix: { value: new THREE.Matrix4() }, uFoamBoost: { value: 0 }, ...cols,
  });
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: WATER_VS, fragmentShader: WATER_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, mat);
  mesh.layers.set(LAYER.NOREFL); mesh.renderOrder = 2; mesh.frustumCulled = false; mesh.name = 'water';
  scene.add(mesh);

  const wmat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms(cols), vertexShader: WALL_VS, fragmentShader: WALL_FS, transparent: true, depthWrite: false, side: THREE.FrontSide,
  });
  const n = [], e = [];
  for (let x = L.PX; x <= 20.001; x += 0.5) n.push([x, 0, -20]);
  for (let z = -20; z <= L.EZ + 0.001; z += 0.5) e.push([20, 0, z]);
  const walls = new THREE.Group();
  for (const pts of [n, e]) {
    const m = new THREE.Mesh(profileStrip(pts, -6, true, pts.map(q => seabedY(q[0], q[2]) - 0.02)), wmat);
    m.layers.set(LAYER.NOREFL); m.renderOrder = 1; m.frustumCulled = false;
    walls.add(m);
  }
  scene.add(walls);
  return { mesh, mat, map, walls };
}
