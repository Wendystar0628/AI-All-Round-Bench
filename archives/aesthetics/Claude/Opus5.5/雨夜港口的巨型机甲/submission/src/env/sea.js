// Storm sea: Gerstner swell toward the quay, foam, rain ripples, light glints.
import * as THREE from 'three';
import { GU } from '../core/globals.js';
import { LAMPS, MAX_LAMPS } from './portLighting.js';

export const SEA_LEVEL = 12.0;
export const QUAY_Z = -60;

// wave set: [wavelength, amplitude, dirX, dirZ, steepness, phase]
export const WAVES = [
  [82, 1.05, -0.12, -1, 0.5, 0.0],
  [47, 0.72, 0.28, -1, 0.55, 1.7],
  [29, 0.46, -0.42, -1, 0.6, 4.1],
  [17, 0.27, 0.55, -0.85, 0.62, 2.3],
  [10.5, 0.15, -0.7, -0.72, 0.65, 5.2],
  [6.2, 0.075, 0.15, -1, 0.6, 0.9],
  [3.7, 0.04, -0.3, -0.95, 0.5, 3.3],
];

// CPU evaluation of the sea height at (x,z,t) (approx; ignores horizontal displacement)
export function seaHeight(x, z, t, bigWave = null) {
  let y = SEA_LEVEL;
  for (const [L, A, dx, dz, , ph] of WAVES) {
    const l = Math.hypot(dx, dz), Dx = dx / l, Dz = dz / l;
    const k = 2 * Math.PI / L, w = Math.sqrt(9.81 * k);
    y += A * Math.sin(k * (Dx * x + Dz * z) - w * t + ph);
  }
  if (bigWave) y += bigWaveHeight(x, z, bigWave);
  return y;
}
export function bigWaveHeight(x, z, bw) {
  // bw: {z, amp, width}
  if (!bw || bw.amp <= 0) return 0;
  const d = (z - bw.z) / (bw.width * (z < bw.z ? 0.62 : 1.35));
  const s = 1 / Math.cosh(d);
  const lateral = Math.exp(-Math.pow((x - bw.x) / 90, 2));
  return bw.amp * s * s * lateral;
}

const vert = /* glsl */`
uniform float uTime;
uniform vec4 uWaves[7];   // L, A, dirx, dirz
uniform vec2 uWaveQ[7];   // steepness, phase
uniform vec4 uBig;        // x, z, amp, width
uniform vec4 uLegs[2];    // x, z, radius, 0
uniform vec3 uCam;
varying vec3 vW;
varying vec3 vN;
varying float vCrest;
varying float vFoamPile;
#include <fog_pars_vertex>
void main() {
  vec3 p = position + vec3(uCam.x, 0.0, uCam.z);
  float dist = length(p.xz - uCam.xz);
  vec3 disp = vec3(0.0);
  vec3 dPdx = vec3(1.0, 0.0, 0.0), dPdz = vec3(0.0, 0.0, 1.0);
  float crest = 0.0;
  for (int i = 0; i < 7; i++) {
    float L = uWaves[i].x, A = uWaves[i].y;
    vec2 D = normalize(uWaves[i].zw);
    float k = 6.2831853 / L, w = sqrt(9.81 * k);
    // LOD fade of short waves with distance
    float fade = 1.0 - smoothstep(L * 6.0, L * 18.0, dist);
    A *= fade;
    float Q = uWaveQ[i].x / (k * max(A, 1e-4) * 7.0 + 1e-4);
    Q = min(Q, 1.0);
    float th = k * dot(D, p.xz) - w * uTime + uWaveQ[i].y;
    float c = cos(th), s = sin(th);
    disp.x += Q * A * D.x * c;
    disp.z += Q * A * D.y * c;
    disp.y += A * s;
    dPdx += vec3(-Q * A * D.x * D.x * k * s, A * k * D.x * c, -Q * A * D.x * D.y * k * s);
    dPdz += vec3(-Q * A * D.x * D.y * k * s, A * k * D.y * c, -Q * A * D.y * D.y * k * s);
    crest += max(0.0, s) * A * k * Q;
  }
  // big wave packet
  float bwid = uBig.w * (p.z < uBig.y ? 0.62 : 1.35);
  float bz = (p.z - uBig.y) / bwid;
  float sech = 1.0 / cosh(bz);
  float lat = exp(-pow((p.x - uBig.x) / 90.0, 2.0));
  float bh = uBig.z * sech * sech * lat;
  disp.y += bh;
  float dbh = -2.0 * uBig.z * sech * sech * tanh(bz) / bwid * lat;
  dPdz.y += dbh;
  crest += smoothstep(0.7, 1.0, bh / max(uBig.z, 0.01)) * step(0.5, uBig.z) * 0.35;
  // water piling against the legs (upstream side = +z)
  float pile = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 rel = p.xz - uLegs[i].xy;
    float r = length(rel);
    float R = uLegs[i].z;
    float ring = exp(-pow(max(r - R, 0.0) / 3.5, 2.0));
    float up = smoothstep(-0.3, 0.8, rel.y / max(r, 0.01));
    float pulse = 0.55 + 0.45 * sin(uTime * 1.3 + uLegs[i].x * 0.3 + rel.y * 0.2);
    pile += ring * (up * 0.9 * pulse + 0.25) * step(R * 0.6, r);
  }
  disp.y += pile;
  vFoamPile = pile;
  vec3 wp = p + disp;
  wp.y += ${SEA_LEVEL.toFixed(1)};
  vW = wp;
  vN = normalize(cross(dPdz, dPdx));
  vCrest = crest;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const frag = /* glsl */`
uniform float uTime;
uniform sampler3D uNoise;
uniform samplerCube uEnv;
uniform vec4 uLegs[2];
uniform vec4 uBig;
uniform float uFlash;
uniform float uGust;
uniform vec3 uSunDir; uniform vec3 uSunCol;
uniform vec3 uSpotP[4]; uniform vec3 uSpotD[4]; uniform vec3 uSpotC[4]; uniform float uSpotCos[4];
uniform vec3 uPtP[4]; uniform vec3 uPtC[4];
uniform vec3 uLampP[${MAX_LAMPS}]; uniform vec4 uLampC[${MAX_LAMPS}]; uniform int uLampN;
varying vec3 vW;
varying vec3 vN;
varying float vCrest;
varying float vFoamPile;
#include <fog_pars_fragment>

float n3(vec3 p) { return texture(uNoise, p).r; }
vec2 ripple(vec2 p, float t) {
  // rain ripples: one random ring per cell
  vec2 g = floor(p), f = fract(p);
  vec2 acc = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j));
    vec2 id = g + o;
    vec2 h = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5453);
    float ph = fract(t * 1.6 + h.x * 7.3);
    vec2 d = o + h - f;
    float r = length(d);
    float rad = ph * 0.9;
    float ring = sin((r - rad) * 25.0) * exp(-pow((r - rad) * 7.0, 2.0)) * (1.0 - ph) * (1.0 - ph);
    acc += normalize(d + 1e-4) * ring;
  }
  return acc;
}
void main() {
  vec3 V = normalize(cameraPosition - vW);
  float dist = length(cameraPosition - vW);
  vec3 N = normalize(vN);
  // detail normals (animated noise), faded with distance
  float df = 1.0 - smoothstep(60.0, 700.0, dist);
  vec2 q = vW.xz;
  float t = uTime;
  float e = 0.35;
  vec3 s1 = vec3(q * 0.045 + vec2(0.0, t * 0.05), t * 0.02);
  float h0 = n3(s1), hx = n3(s1 + vec3(e * 0.045, 0, 0)), hz = n3(s1 + vec3(0, e * 0.045, 0));
  vec3 s2 = vec3(q * 0.16 + vec2(t * 0.03, t * 0.11), t * 0.05 + 0.5);
  float g0 = n3(s2), gx = n3(s2 + vec3(e * 0.16, 0, 0)), gz = n3(s2 + vec3(0, e * 0.16, 0));
  vec2 dn = vec2(hx - h0, hz - h0) * 5.0 + vec2(gx - g0, gz - g0) * 3.2;
  vec2 rp = ripple(q * 1.1, t) * 0.55 + ripple(q * 2.3 + 17.0, t * 1.3) * 0.35;
  float rdf = 1.0 - smoothstep(15.0, 120.0, dist);
  dn += rp * rdf * (1.0 + uGust * 0.8);
  N = normalize(N + vec3(-dn.x, 0.0, -dn.y) * df);
  // ---- foam: accumulate an "amount" from all sources, then threshold a lacy pattern
  float lace;
  {
    float la = texture(uNoise, vec3(q * 0.105 + vec2(0.0, -t * 0.11), t * 0.021)).g;
    float lb = texture(uNoise, vec3(q * 0.34 + vec2(t * 0.04, -t * 0.22), t * 0.047 + 0.4)).r;
    float lc = texture(uNoise, vec3(q * 1.05 + vec2(0.0, -t * 0.35), t * 0.09 + 0.7)).a;
    lace = la * 0.5 + lb * 0.38 + lc * 0.22; // ~0.2..0.85, marbled
  }
  float foamN = texture(uNoise, vec3(q * 0.09 + vec2(0.0, -t * 0.12), t * 0.03)).g;
  float crestA = smoothstep(0.26, 0.68, vCrest + (foamN - 0.5) * 0.45);
  // wind-blown foam streaks along the swell direction + lingering patches
  vec2 sdir = normalize(vec2(-0.12, -1.0));
  vec2 sq = vec2(dot(q, vec2(-sdir.y, sdir.x)), dot(q, sdir));
  float streakN = texture(uNoise, vec3(sq.x * 0.22, sq.y * 0.018 + t * 0.05, t * 0.01 + 0.7)).a;
  float streakA = smoothstep(0.64, 0.8, streakN) * (0.4 + 0.6 * smoothstep(0.1, 0.4, vCrest + foamN * 0.3)) * 0.6;
  float patchA = smoothstep(0.66, 0.84, texture(uNoise, vec3(q * 0.03 + vec2(0.0, t * 0.02), t * 0.004 + 0.2)).g) * 0.45;
  float legA = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 rel = q - uLegs[i].xy;
    float r = length(rel);
    float R = uLegs[i].z;
    float ring = exp(-pow(max(r - R, 0.0) / 5.5, 1.4));
    float behind = smoothstep(0.0, 1.0, -rel.y / max(r, 0.01));
    float wake = exp(-abs(rel.x) / (2.5 + max(-rel.y, 0.0) * 0.2)) * smoothstep(0.0, 6.0, -rel.y) * exp(max(rel.y, -70.0) / 45.0);
    float rings = 0.5 + 0.5 * sin(r * 1.1 - t * 2.6);
    legA += ring * (0.8 + 0.25 * rings) + wake * 0.75 * behind * (0.55 + 0.45 * rings);
  }
  float quayA = exp(-max(q.y - (${QUAY_Z.toFixed(1)}), 0.0) / 8.0) * 0.95;
  float bigA;
  {
    float bzF = (q.y - uBig.y) / (uBig.w * (q.y < uBig.y ? 0.62 : 1.35));
    float bs = 1.0 / cosh(bzF);
    float latF = exp(-pow((q.x - uBig.x) / 90.0, 2.0));
    float hrel = bs * bs * latF;
    float on = step(0.5, uBig.z);
    float crestB = smoothstep(0.7, 0.96, hrel) * smoothstep(-0.7, 0.1, bzF);
    float trailB = smoothstep(0.2, 1.0, bzF) * exp(-max(bzF - 1.0, 0.0) * 0.4) * latF * 0.55;
    bigA = (crestB * 1.1 + trailB) * on;
  }
  float amount = clamp(crestA * 0.75 + streakA + patchA + legA + quayA + bigA + vFoamPile * 0.35, 0.0, 1.35);
  float thr = 1.0 - amount * 0.72;
  float foam = smoothstep(thr, thr + 0.16, lace) * smoothstep(0.02, 0.15, amount);
  foam = max(foam, smoothstep(0.95, 1.3, amount) * 0.85);
  // reflection
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  float NoV = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
  vec3 refl = textureLod(uEnv, R, 0.6 + (1.0 - df) * 2.2).rgb;
  vec3 deep = vec3(0.004, 0.012, 0.016);
  vec3 scatter = vec3(0.01, 0.05, 0.05) * (0.4 + vCrest * 2.0);
  vec3 col = mix(deep + scatter * 0.4, refl, F);
  // analytic lights: spots (searchlights) & points (reactor, visor)
  vec3 spec = vec3(0.0); vec3 diff = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 Lv = uSpotP[i] - vW; float d = length(Lv); vec3 L = Lv / d;
    float cone = smoothstep(uSpotCos[i], uSpotCos[i] + 0.02, dot(-L, uSpotD[i]));
    float att = 1.0 / (1.0 + d * d * 0.00008);
    vec3 H = normalize(L + V);
    float sp = pow(max(dot(N, H), 0.0), 220.0) * 18.0 + pow(max(dot(N, H), 0.0), 30.0) * 0.6;
    spec += uSpotC[i] * cone * att * sp;
    diff += uSpotC[i] * cone * att * max(dot(N, L), 0.0) * 0.03;
  }
  for (int i = 0; i < 4; i++) {
    vec3 Lv = uPtP[i] - vW; float d = length(Lv); vec3 L = Lv / d;
    float att = 1.0 / (1.0 + d * d * 0.004);
    vec3 H = normalize(L + V);
    float sp = pow(max(dot(N, H), 0.0), 160.0) * 4.0 + pow(max(dot(N, H), 0.0), 24.0) * 0.06;
    spec += uPtC[i] * att * sp;
    diff += uPtC[i] * att * max(dot(N, L), 0.0) * 0.05;
  }
  // mirror-like reflections of the port lamps: wave normals break them into vertical streaks
  {
    vec3 Rl = reflect(-V, N);
    for (int i = 0; i < ${MAX_LAMPS}; i++) {
      if (i >= uLampN) break;
      vec3 Ld = uLampP[i] - vW; float dl = length(Ld); Ld /= dl;
      float c = max(dot(Rl, Ld), 0.0);
      float g = pow(c, 3000.0) * 3.2;
      spec += uLampC[i].rgb * g * F * (0.4 + 0.6 * smoothstep(900.0, 80.0, dl));
    }
  }
  {
    vec3 H = normalize(uSunDir + V);
    spec += uSunCol * pow(max(dot(N, H), 0.0), 90.0) * 2.0;
  }
  col += spec * (1.0 - foam * 0.7) + diff;
  // foam colour, lit softly by ambient + lights
  vec3 foamCol = vec3(0.4, 0.44, 0.48) + diff * 9.0 + refl * 0.4 + uFlash * vec3(0.5, 0.55, 0.65);
  col = mix(col, foamCol, foam * 0.92);
  col += uFlash * 0.06 * vec3(0.6, 0.7, 0.9) * (F + 0.2);
  gl_FragColor = vec4(col, 1.0);
  #include <fog_fragment>
}
`;

export function makeSeaGeometry(N = 420, L0 = 46, L1 = 640) {
  // nonuniform grid: x = sign(u)*(L0*|u| + (L1-L0)*|u|^3)
  const f = (u) => Math.sign(u) * (L0 * Math.abs(u) + (L1 - L0) * Math.pow(Math.abs(u), 3));
  const pos = new Float32Array((N + 1) * (N + 1) * 3);
  let o = 0;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const u = i / N * 2 - 1, v = j / N * 2 - 1;
    pos[o++] = f(u); pos[o++] = 0; pos[o++] = f(v);
  }
  const idx = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return g;
}

export function createSea(envCube, noiseTex) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uWaves: { value: WAVES.map(w => new THREE.Vector4(w[0], w[1], w[2], w[3])) },
    uWaveQ: { value: WAVES.map(w => new THREE.Vector2(w[4], w[5])) },
    uBig: { value: new THREE.Vector4(0, 400, 0, 18) },
    uLegs: { value: [new THREE.Vector4(12, 2, 3.4, 0), new THREE.Vector4(-12, 0, 3.4, 0)] },
    uCam: { value: new THREE.Vector3() },
    uSunDir: { value: new THREE.Vector3(-0.3, 0.5, -0.8).normalize() },
    uSunCol: { value: new THREE.Color(0.25, 0.2, 0.15) },
    uSpotP: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, -1000, 0)) },
    uSpotD: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, -1, 0)) },
    uSpotC: { value: [0, 1, 2, 3].map(() => new THREE.Color(0, 0, 0)) },
    uSpotCos: { value: [0.99, 0.99, 0.99, 0.99] },
    uPtP: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, -1000, 0)) },
    uPtC: { value: [0, 1, 2, 3].map(() => new THREE.Color(0, 0, 0)) },
  }]);
  uniforms.uTime = GU.uTime;
  uniforms.uLampP = LAMPS.uLampP; uniforms.uLampC = LAMPS.uLampC; uniforms.uLampN = LAMPS.uLampN;
  uniforms.uEnv = { value: envCube };
  uniforms.uNoise = { value: noiseTex };
  uniforms.uFlash = GU.uFlash;
  uniforms.uGust = GU.uGust;
  // share arrays by reference after merge clone
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, fog: true });
  const mesh = new THREE.Mesh(makeSeaGeometry(), mat);
  mesh.frustumCulled = false;
  mesh.name = 'sea';
  mesh.renderOrder = -1;
  // far skirt to the horizon
  const far = new THREE.Mesh(new THREE.RingGeometry(600, 9000, 64, 1), new THREE.ShaderMaterial({
    uniforms: Object.assign(THREE.UniformsUtils.merge([THREE.UniformsLib.fog]), { uEnv: { value: envCube }, uFlash: GU.uFlash }),
    vertexShader: `varying vec3 vW;
#include <fog_pars_vertex>
void main(){
  vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
  vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform samplerCube uEnv; uniform float uFlash; varying vec3 vW;
#include <fog_pars_fragment>
void main(){
  vec3 V = normalize(cameraPosition - vW); vec3 R = reflect(-V, vec3(0.0,1.0,0.0));
  float F = 0.02 + 0.98*pow(1.0-max(V.y,0.0),5.0);
  vec3 col = mix(vec3(0.004,0.01,0.014), textureLod(uEnv, R, 3.0).rgb, F); col += uFlash*0.05;
  gl_FragColor = vec4(col,1.0);
#include <fog_fragment>
}`,
    fog: true,
  }));
  far.rotation.x = -Math.PI / 2;
  far.position.y = SEA_LEVEL - 0.3;
  far.name = 'seaFar';
  far.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh, far);
  return {
    group, mesh, far, uniforms,
    update(camera) {
      // snap to grid spacing near centre
      const step = 0.25;
      uniforms.uCam.value.set(Math.round(camera.position.x / step) * step, 0, Math.round(camera.position.z / step) * step);
      far.position.x = uniforms.uCam.value.x; far.position.z = uniforms.uCam.value.z;
    },
  };
}
