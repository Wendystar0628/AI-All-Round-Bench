// 底座：起伏的苔地、砂砾、白砂、土层剖面、石垣
import { THREE, shader, U, COMMON, ENV, POND } from '../core/materials.js';
import { PAT } from '../core/geo.js';
import { Rng, TAU, clamp, lerp, smooth, fbm2, noise2, spline, mix3, polyDist } from '../core/util.js';
import { HALF, BOTTOM, TERR, TX, TZ, H, inTerr, inPondHole, inNotch, STREAM, streamW, SAND, SLAB_PATH, STONE_PATH, BRANCH, BRANCH2, STAIR, stairY } from './layout.js';

const PX = 64, SW = HALF * 2 * PX;
function splat() {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = SW; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, SW, SW); g.setTransform(PX, 0, 0, PX, SW / 2, SW / 2); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineJoin = g.lineCap = 'round'; return g; };
  const poly = (g, p) => { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); };
  const sand = mk(); { const p = spline(SAND, 90, true); poly(sand, p); sand.fill(); }
  // 先画硬边，最后整张柔化一次
  const soft = (g, px) => { const o = mk(); o.setTransform(1, 0, 0, 1, 0, 0); o.filter = `blur(${px}px)`; o.drawImage(g.canvas, 0, 0); return o; };
  let grav = mk();
  grav.fillRect(-12, -9.7, 9.1, 10.5); grav.fillRect(6.78, 1.6, 2.44, 10.6);
  grav.fillRect(6.4, -12, 3.2, 8); grav.fillRect(5.2, -7.4, 5.0, 5); grav.fillRect(1.2, -6.9, 3.0, 2.6); grav.fillRect(10.5, -12, 1.2, 7.4); grav.fillRect(9, -6.0, 2.4, 1.0);
  let wet = mk();
  for (let i = 0; i < STREAM.length - 1; i++) { wet.lineWidth = 2 * (streamW(i / 64) + 0.10); wet.beginPath(); wet.moveTo(...STREAM[i]); wet.lineTo(...STREAM[i + 1]); wet.stroke(); }
  wet.fillRect(-12, -12, 8.6, 2.5); wet.fillRect(-1.8, -12, 11.6, 1.5);
  const lit = mk(); // 落叶色：银杏金与枫红
  const blob = (x, z, r, a, c) => { const k = lit.createRadialGradient(x, z, 0, x, z, r); k.addColorStop(0, `rgba(${c},${a})`); k.addColorStop(0.5, `rgba(${c},${a * 0.7})`); k.addColorStop(1, `rgba(${c},0)`); lit.fillStyle = k; lit.beginPath(); lit.arc(x, z, r, 0, TAU); lit.fill(); };
  lit.globalCompositeOperation = 'lighter'; blob(-0.4, -5.8, 5.0, 1, '255,0,0'); blob(0.2, -2.6, 3.4, 0.85, '255,0,0'); blob(-11.2, 10.4, 2.4, 0.5, '0,255,0'); blob(11.1, 10.6, 2.6, 0.6, '0,255,0'); blob(10.9, -1.5, 2.4, 0.5, '0,255,0'); blob(4.0, -8.6, 2.0, 0.4, '0,255,0');
  grav = soft(grav, 2); wet = soft(wet, 5);
  const R = sand.getImageData(0, 0, SW, SW).data, G = grav.getImageData(0, 0, SW, SW).data, B = wet.getImageData(0, 0, SW, SW).data, L = lit.getImageData(0, 0, SW, SW).data;
  const o = new Uint8Array(SW * SW * 4), o2 = new Uint8Array(SW * SW * 4);
  for (let i = 0; i < SW * SW * 4; i += 4) { o[i] = R[i]; o[i + 1] = G[i]; o[i + 2] = B[i]; o[i + 3] = 255; o2[i] = L[i]; o2[i + 1] = L[i + 1]; o2[i + 3] = 255; }
  const tx = (d) => { const t = new THREE.DataTexture(d, SW, SW, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  return [tx(o), tx(o2), o];
}

export const ROCKS = [[-6.35, 7.55, 0.52, 0.40, 0.95], [-5.75, 7.95, 0.40, 0.34, 0.55], [-6.15, 9.35, 0.36, 0.44, 0.42], [-5.35, 9.15, 0.26, 0.24, 0.26], [-6.75, 8.0, 0.24, 0.22, 0.24]];

const GROUND_FS = /* glsl */ `
${ENV}${COMMON}
in vec3 vP; in vec3 vN; flat in float vL;
layout(location=0) out vec4 oC; layout(location=1) out vec4 oG;
uniform sampler2D uSplat, uSplat2; uniform mat4 uViewM; uniform float uShell;
const vec4 RK[4] = vec4[4](vec4(-6.10,7.72,0.92,0.60), vec4(-6.15,9.35,0.42,0.48), vec4(-5.35,9.15,0.30,0.28), vec4(-6.75,8.0,0.2,0.2));
// 耙纹：石组周围同心，其余平行
float rake(vec2 p, out vec2 dir){
  float m = 1e3; dir = vec2(1.0, 0.0);
  float d1 = length((p - vec2(-6.12,7.78))/vec2(1.0,0.78)) - 0.62, d2 = length(p - vec2(-5.86,9.28)) - 0.62;
  float d = min(d1, d2);
  if (d < 0.82) { dir = d1 < d2 ? normalize((p - vec2(-6.12,7.78))/vec2(1.0,0.60)) : normalize(p - vec2(-5.86,9.28)); return d; }
  return p.x + 0.045*sin(p.y*1.3);
}
vec4 pebble(vec2 p, float s){          // 卵石格：返回 (到石缘, 随机, 朝向xy)
  vec2 q = p*s, c = floor(q); float a = 9.0, b = 9.0; vec2 bd = vec2(0.0); float id = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec2 g = c + vec2(i, j); vec3 h = fract(sin(vec3(dot(g, vec2(127.1,311.7)), dot(g, vec2(269.5,183.3)), dot(g, vec2(419.2,371.9))))*43758.5453);
    vec2 v = g + 0.5 + (h.xy - 0.5)*0.75 - q; float d = length(v*vec2(1.0, 0.8 + h.z*0.45)); if (d < a){ b = a; a = d; bd = -v; id = h.z; } else if (d < b) b = d; }
  return vec4(b - a, id, bd);
}
void main(){
  if (vP.y < uClipY) discard;
  vec2 uv = vP.xz/24.0 + 0.5; vec4 sp = texture(uSplat, uv), s2 = texture(uSplat2, uv);
  vec3 V = normalize(uEye - vP), N = normalize(vN); float D = distance(uEye, vP), px = max(length(dFdx(vP)), length(dFdy(vP)));
  vec4 b1 = texture(uBrush, vP.xz*0.31), b2 = texture(uBrush, vP.xz*1.13 + 0.3), b3 = texture(uBrush, vP.xz*3.3);
  float e = (b2.r - 0.5)*0.34 + (b3.r - 0.5)*0.16;
  float sand = smoothstep(0.46, 0.54, sp.r), grav = smoothstep(0.42, 0.58, sp.g + e), wet = smoothstep(0.40, 0.60, sp.b + e);
  float moss = (1.0 - sand)*(1.0 - grav)*(1.0 - wet);
  float lineW = 0.35, b = b2.r*0.6 + b1.r*0.4;
  if (uShell > 0.5){
    // 青苔的绒毛：一层层往上收的小丘
    float c = texture(uBrush, vP.xz*0.86 + b1.ra*0.10).a, f = texture(uBrush, vP.zx*2.3 + 0.4).r, th = (1.0 - c*1.2)*0.74 + (f - 0.5)*0.55;
    if (vL > 0.02 && (th*smoothstep(0.35, 0.9, moss) < vL || moss < 0.4)) discard;
  }
  vec3 a = mix(vec3(0.335,0.420,0.155), vec3(0.500,0.560,0.180), smoothstep(0.30, 0.58, b1.r*0.7 + b2.r*0.3));
  a = mix(a, vec3(0.690,0.680,0.260), smoothstep(0.58, 0.80, b1.r*0.35 + b2.r*0.65));
  a = mix(a, vec3(0.560,0.500,0.215), smoothstep(0.74, 0.82, b1.r)*0.6);
  a *= mix(0.76, 1.16, vL);
  // 土与溪边
  vec3 er = mix(vec3(0.42,0.33,0.25), vec3(0.55,0.44,0.31), smoothstep(0.40, 0.60, b2.r)); a = mix(a, er, wet);
  // 落叶把苔地染成金红
  float lg = smoothstep(0.42, 0.56, s2.r*0.95 + (b2.r - 0.5)*0.75 + (b3.g - 0.5)*0.35), lr = smoothstep(0.46, 0.60, s2.g*0.95 + (b2.r - 0.5)*0.7 + (b3.g - 0.5)*0.35);
  if (sand < 0.5) { a = mix(a, mix(vec3(0.90,0.66,0.20), vec3(1.0,0.80,0.28), step(0.5, b3.r)), lg*0.78); a = mix(a, mix(vec3(0.72,0.28,0.16), vec3(0.88,0.42,0.20), step(0.5, b3.r)), lr*0.55); }
  if (grav > 0.02 && uShell < 0.5){
    vec4 q = pebble(vP.xz, 13.0); float k = smoothstep(0.05, 0.016, px);
    vec3 g = mix(vec3(0.60,0.56,0.54), vec3(0.82,0.78,0.70), q.y); g = mix(g, vec3(0.70,0.55,0.44), step(0.86, q.y)); g *= 0.94 + 0.10*b1.r;
    g = mix(g*0.95, g*mix(vec3(0.52,0.48,0.56), vec3(1.0), smoothstep(0.02, 0.16, q.x)), k);
    a = mix(a, g, grav); N = normalize(mix(N, normalize(N + vec3(q.z, 0.0, q.w)*0.95), grav*k*0.8));
  }
  if (sand > 0.02 && uShell < 0.5){
    vec2 dr; float r = rake(vP.xz, dr), w = 0.108, k = smoothstep(0.045, 0.012, px), ph = r/w*6.28318;
    vec3 s = vec3(0.865,0.835,0.775)*(0.965 + 0.05*b1.r); float ht = cos(ph)*0.5 + 0.5;
    s *= mix(1.0, mix(0.74, 1.05, smoothstep(0.10, 0.62, ht)), k*0.88 + 0.12);
    N = normalize(mix(N, normalize(vec3(dr.x*sin(ph)*0.72, 1.0, dr.y*sin(ph)*0.72)), sand*k)); a = mix(a, s, sand); b = mix(b, 0.5, 0.6*sand);
  }
  vec4 t = toon(a, N, vP, V, b, moss*0.25, 1.35);
  vec3 c = t.rgb;
  if (moss > 0.5) c += vec3(0.16,0.15,0.03)*pow(1.0 - sat(dot(N, V)), 3.0)*vL;
  float m = mistAt(vP); c = mix(c, vec3(0.90,0.90,0.88), m);
  oC = vec4(c, 0.0); oG = vec4(octE(normalize(mat3(uViewM)*normalize(vN))), 0.004, lineW*(1.0 - m)*0.0 + 0.02);
}`;

function groundMesh(ctx, tex) {
  const mk = (x0, z0, x1, z1, st, keep) => {
    const nx = Math.round((x1 - x0) / st), nz = Math.round((z1 - z0) / st), P = [], id = new Int32Array((nx + 1) * (nz + 1)).fill(-1), I = [];
    const at = (i, j) => { const k = j * (nx + 1) + i; if (id[k] < 0) { const x = lerp(x0, x1, i / nx), z = lerp(z0, z1, j / nz); id[k] = P.length / 3; P.push(x, H(clamp(x, x0 + 1e-3, x1 - 1e-3), clamp(z, z0 + 1e-3, z1 - 1e-3)), z); } return id[k]; };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = lerp(x0, x1, (i + 0.5) / nx), z = lerp(z0, z1, (j + 0.5) / nz); if (!keep(x, z)) continue; const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1); I.push(a, d, b, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); g.computeVertexNormals(); return g;
  };
  const VS = `${ENV} uniform float uShell; out vec3 vP; out vec3 vN; flat out float vL; void main(){ vec3 p = position; vL = uShell > 0.5 ? (float(gl_InstanceID) + 1.0)/9.0 : 0.0; p += normalize(normal + vec3(0.0,0.6,0.0))*vL*0.075; vP = p; vN = normal; gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.0); }`;
  const u = (s) => ({ uSplat: { value: tex[0] }, uSplat2: { value: tex[1] }, uShell: { value: s } });
  const m0 = shader({ vertexShader: VS, fragmentShader: GROUND_FS, uniforms: u(0) }), m1 = shader({ vertexShader: VS, fragmentShader: GROUND_FS, uniforms: u(1) });
  const court = (x, z) => !inTerr(x, z) && !inPondHole(x, z) && !inNotch(x, z);
  const mossy = (x, z) => { const i = (Math.floor((z + 12) * PX) * SW + Math.floor((x + 12) * PX)) * 4; return tex[2][i] < 200 && tex[2][i + 1] < 200 && tex[2][i + 2] < 230; };
  for (const [g, m, n] of [[mk(-12, -12, 12, 12, 0.08, court), m0, 0], [mk(TX, -12, 12, TZ, 0.1, () => true), m0, 0], [mk(-12, -12, 12, 12, 0.12, (x, z) => court(x, z) && mossy(x, z)), m1, 8], [mk(TX, -12, 12, TZ, 0.13, mossy), m1, 8]]) {
    let geo = g;
    if (n) { geo = new THREE.InstancedBufferGeometry(); geo.setIndex(g.index); geo.setAttribute('position', g.attributes.position); geo.setAttribute('normal', g.attributes.normal); geo.instanceCount = n; }
    const mesh = new THREE.Mesh(geo, m); mesh.name = n ? 'fuzz' : 'ground'; mesh.frustumCulled = false; if (n) mesh.userData.depth = false;
    ctx.scene.add(mesh);
  }
}

// ---- 土层剖面 ----
const L0 = '#54392a', L1 = '#7a5539', L2 = '#b5834f', L3 = '#a08566', L4 = '#8f8686';
function layer(d, n, n2) {
  const w = (n - 0.5) * 0.36 + (n2 - 0.5) * 0.10;
  if (d < 0.10 + w * 0.2) return mix3(L0, '#6b5a2c', n2);
  if (d < 0.52 + w) return mix3(L0, L1, smooth(0.3, 0.7, n));
  if (d < 1.42 + w * 1.4) return mix3(L1, L2, 0.62 + 0.5 * (n2 - 0.5));
  if (d < 2.15 + w * 1.6) return mix3(L3, '#b0966f', n2 * 0.8);
  return mix3(L4, '#a89c92', n2);
}
const tartR = (y) => lerp(3.42, POND.R - 0.02, smooth(-1.4, 0.2, y) * 0.6 + clamp((y + 1.4) / 1.6) * 0.4);
function sides(b) {
  const dz = 12 - POND.z, cutTop = (x) => { const dx = Math.abs(x - POND.x); if (dx * dx + dz * dz < tartR(-1.38) ** 2) return -1.38; for (let y = -1.38; y < 0.2; y += 0.02) if (dx * dx + dz * dz < tartR(y) ** 2) return y; return 9; };
  b.mat(PAT.soil, '#ffffff', { line: 0.7, jit: 0 });
  const face = (P, u0, u1, nrm, top) => {
    const n = Math.round((u1 - u0) / 0.12), m = 34;
    b.surf(n, m, (s, t) => {
      const u = lerp(u0, u1, s), y1 = top(u), y = lerp(y1, BOTTOM, t), q = fbm2(u * 0.9 + nrm[0] * 31 + nrm[1] * 17, y * 1.6, 3);
      const o = -0.02 - 0.10 * (1 - q) * smooth(0, 0.08, t) * smooth(1, 0.97, t), [x, z] = P(u); return [x + nrm[0] * o, y, z + nrm[1] * o];
    }, { col: (s, t, p) => { const u = lerp(u0, u1, s), y1 = Math.max(top(u), 0); const d = y1 - p[1]; return layer(d, fbm2(u * 0.55 + nrm[0] * 9, p[1] * 0.4 + 5, 3), noise2(u * 3.1, p[1] * 5.2 + nrm[1] * 7)); }, flip: nrm[0] > 0 || nrm[1] < 0 });
  };
  const e = 0.004, gt = (x, z) => H(x, z);
  face((u) => [u, 12], -12, 12, [0, 1], (x) => Math.min(gt(x, 12 - e), cutTop(x)));
  face((u) => [u, -12], -12, TX, [0, -1], (x) => gt(x, -12 + e)); face((u) => [u, -12], TX, 12, [0, -1], (x) => gt(Math.max(x, TX + e), -12 + e));
  face((u) => [-12, u], -12, 12, [-1, 0], (z) => gt(-12 + e, z));
  face((u) => [12, u], -12, TZ, [1, 0], (z) => gt(12 - e, Math.min(z, TZ - e))); face((u) => [12, u], TZ, 12, [1, 0], (z) => gt(12 - e, z));
  b.mat(PAT.soil, '#5b4a48', { line: 0.4 }); b.quad([-12, BOTTOM, -12], [12, BOTTOM, -12], [12, BOTTOM, 12], [-12, BOTTOM, 12]);

  // 嵌在剖面里的岩块与碎石
  const r = new Rng(31), F = [[(u) => [u, 11.97], [0, 1]], [(u) => [u, -11.97], [0, -1]], [(u) => [-11.97, u], [-1, 0]], [(u) => [11.97, u], [1, 0]]];
  F.forEach(([P, n], fi) => {
    const free = (u, y, k) => { if (fi !== 0) return true; const dx = Math.abs(u - POND.x); return !(dx - k < Math.sqrt(Math.max(0, tartR(y + k) ** 2 - dz * dz)) && y + k > -1.42); };
    for (let i = 0; i < 46; i++) {
      const u = r.r(-11.7, 11.7), k = r.r(0.22, 0.62), y = r.r(BOTTOM + 0.25, -2.25), [x, z] = P(u); if (!free(u, y, k)) continue;
      b.mat(PAT.stone, r.pick(['#8b8590', '#9a918f', '#7d7a88', '#a29a90']), { par: 0, line: 0.8 }); b.rock(x - n[0] * k * 0.35, y, z - n[1] * k * 0.35, n[0] ? k * 0.55 : k * r.r(0.9, 1.4), k * r.r(0.55, 0.85), n[1] ? k * 0.55 : k * r.r(0.9, 1.4), fi * 100 + i, { rough: 0.25, cuts: 8 });
    }
    for (let i = 0; i < 150; i++) {
      const u = r.r(-11.8, 11.8), up = r.chance(0.72), k = up ? r.r(0.05, 0.15) : r.r(0.03, 0.08), y = up ? r.r(-2.15, -1.35) : r.r(-1.3, -0.3), [x, z] = P(u); if (!free(u, y, k)) continue;
      b.mat(PAT.stone, r.pick(['#b7aa9a', '#9d8f86', '#c6b69a', '#86808a']), { par: 0, line: 0.6 }); b.rock(x - n[0] * 0.02, y, z - n[1] * 0.02, k, k * 0.75, k, fi * 700 + i, { detail: 1, cuts: 4 });
    }
    // 右侧与后侧：高台的夯土里也有碎石
    if (fi === 1 || fi === 3) for (let i = 0; i < 70; i++) { const u = fi === 1 ? r.r(TX + 0.3, 11.7) : r.r(-11.7, TZ - 0.7), k = r.r(0.04, 0.16), y = r.r(0.1, 1.9), [x, z] = P(u); b.mat(PAT.stone, r.pick(['#b7aa9a', '#9d8f86', '#8a8590']), { par: 0, line: 0.6 }); b.rock(x, y, z, k, k * 0.8, k, fi * 900 + i, { detail: 1, cuts: 4 }); }
  });
  // 根系：从上往下分叉、贴着剖面游走
  const root = (P, n, u, y, dir, len, rad, d = 0) => {
    const pts = [], us = [], m = 9; let a = dir, x = u, h = y;
    for (let i = 0; i <= m; i++) { h = Math.max(h, BOTTOM + 0.12); const [px, pz] = P(clamp(x, -11.95, 11.95)); us.push(x); pts.push([px + n[0] * 0.02, h, pz + n[1] * 0.02]); x += Math.cos(a) * len / m; h += Math.sin(a) * len / m; a += r.s(0.42); if (h > y) a = -Math.abs(a) * 0.6; }
    b.spl(pts, m * 3, (t) => rad * Math.pow(1 - t, 0.75) + 0.006, d ? 5 : 7);
    if (d < 2) for (let i = 0; i < 4 - d; i++) { const k = r.int(2, 6); root(P, n, us[k], pts[k][1], dir + r.s(1.0), len * r.r(0.4, 0.65), rad * 0.5, d + 1); }
  };
  b.mat(PAT.bark, '#8d6546', { par: 0, line: 0.9 });
  root(F[0][0], F[0][1], -10.6, -0.12, -0.75, 3.6, 0.11); root(F[0][0], F[0][1], -10.9, -0.1, -1.7, 2.2, 0.09); root(F[0][0], F[0][1], -4.6, -0.15, -2.0, 2.4, 0.10); root(F[0][0], F[0][1], 10.8, -0.12, -2.3, 3.6, 0.12); root(F[0][0], F[0][1], 5.2, -0.3, -0.9, 3.0, 0.08); root(F[0][0], F[0][1], 3.4, -0.5, -1.4, 2.0, 0.06);
  root(F[1][0], F[1][1], 0.8, 2.5, -1.2, 5.2, 0.20); root(F[1][0], F[1][1], -0.6, 2.4, -2.0, 4.6, 0.17); root(F[1][0], F[1][1], 2.6, 2.3, -0.8, 4.0, 0.13); root(F[1][0], F[1][1], -7, -0.1, -1.2, 1.8, 0.05); root(F[1][0], F[1][1], -9, -0.1, -1.9, 1.8, 0.05);
  root(F[3][0], F[3][1], 9.6, -0.15, -1.2, 3.0, 0.11); root(F[3][0], F[3][1], -1.4, 0.1, -1.0, 3.2, 0.10); root(F[3][0], F[3][1], -9.4, 2.4, -1.2, 3.4, 0.12); root(F[2][0], F[2][1], 10.2, -0.1, -1.9, 2.6, 0.09);
  // 旧陶片与古钱
  const bury = (P, n, u, y, fn) => { const [x, z] = P(u); b.save().T(x + n[0] * 0.015, y, z + n[1] * 0.015).RY(n[0] ? n[0] * Math.PI / 2 : n[1] > 0 ? 0 : Math.PI); fn(); b.restore(); };
  const coin = (s) => { b.mat(PAT.metal, '#b08a4a', { par: 0.4 }); b.save().RZ(r.r(3)).RX(r.s(0.5)); b.save().RX(Math.PI / 2).lathe([[0.026, -0.006], [0.074, -0.006], [0.080, 0.006], [0.070, 0.012], [0.026, 0.008]], 22).restore(); b.mat(PAT.plain, '#4b3524'); b.box(0, 0, 0.004, 0.046, 0.046, 0.012); b.restore(); };
  const shard = (c) => { b.save().RZ(r.s(1.4)).RX(0.3); b.mat(PAT.glaze, c, { par: 0.4 }); const a = r.r(0.7, 1.1), R = 0.24; b.surf(8, 5, (s, t) => { const f = (s - 0.5) * a * (1 - 0.22 * Math.sin(t * 5 + 1)), y = (t - 0.5) * 0.24 * (1 + 0.2 * Math.sin(s * 7)); return [Math.sin(f) * R, y, Math.cos(f) * R - R + 0.03]; }); b.mat(PAT.glaze, '#3f6c9a', { par: 0.4 }); for (const y of [-0.04, 0.03]) b.surf(8, 1, (s, t) => { const f = (s - 0.5) * a * 0.85; return [Math.sin(f) * (R + 0.003), y + t * 0.014, Math.cos(f) * (R + 0.003) - R + 0.03]; }); b.restore(); };
  const [f0, , f2, f3] = F;
  bury(f0[0], f0[1], -7.6, -0.95, () => shard('#e9e2d0')); bury(f0[0], f0[1], -7.15, -1.12, () => shard('#cfd8cc')); bury(f0[0], f0[1], -5.6, -0.78, coin); bury(f0[0], f0[1], -5.42, -0.86, coin); bury(f0[0], f0[1], -5.75, -0.92, coin);
  bury(f0[0], f0[1], 6.6, -0.9, coin); bury(f0[0], f0[1], 6.85, -1.0, coin); bury(f0[0], f0[1], 8.7, -1.05, () => shard('#e7ddc4')); bury(f0[0], f0[1], 4.4, -1.6, () => shard('#d9c7a8')); bury(f3[0], f3[1], 6.4, -0.9, coin); bury(f3[0], f3[1], 5.4, -1.1, () => shard('#e9e2d0')); bury(f2[0], f2[1], 6.0, -0.9, () => shard('#e9e2d0')); bury(f2[0], f2[1], 4.2, -0.8, coin);
  // 半埋的小陶壶
  bury(f0[0], f0[1], 9.9, -0.95, () => { b.mat(PAT.glaze, '#a65f3c', { par: 0.35 }); b.save().RZ(0.7).T(0, -0.16, -0.04).lathe([[0.0, 0], [0.10, 0.01], [0.17, 0.10], [0.16, 0.20], [0.08, 0.28], [0.075, 0.33], [0.10, 0.35]], 20).restore(); });
}

// ---- 石垣 ----
let this_n = 0;
export function stoneWall(b, len, h, seed, o = {}) {
  // 局部坐标：沿 +x 铺 len，朝 +z，墙脚 z=0，往上略收
  const r = new Rng(seed), bat = o.batter ?? 0.10; let y = 0, row = 0;
  b.mat(PAT.stone, '#4a4550', { par: 0, line: 0.2 }); b.quad([0, 0, -0.16], [len, 0, -0.16], [len, h, -0.16 - bat * h], [0, h, -0.16 - bat * h]);
  while (y < h - 0.05) {
    let rh = r.r(0.30, 0.50) * (1 - 0.25 * (y / h)); if (h - y - rh < 0.22) rh = h - y; let x = 0; const top = y + rh > h - 0.02;
    while (x < len - 0.02) {
      let w = r.r(0.34, 0.86); if (row % 2 === 0 && x === 0) w = 0.95; if (len - x - w < 0.3) w = len - x;
      const s = r.chance(0.16) && !top ? 0.5 : 1; const cz = -bat * (y + rh / 2);
      const put = (cx, cy, ww, hh) => { if (o.skip && o.skip(cx, cy)) return; b.mat(PAT.stone, r.pick(['#a29ca2', '#8f8b97', '#b1a89f', '#97939a', '#a8a098', '#86838f']), { par: r.chance(0.55) ? r.r(0.30, 0.58) : 0.18, line: 1 }); b.rock(cx, cy, cz - 0.12, ww / 2 + 0.012, hh / 2 + 0.012, 0.24 + r.r(0.06), seed * 53 + (this_n += 1), { block: true, rough: 0.16, cuts: 4, detail: 2 }); };
      if (s === 1) put(x + w / 2, y + rh / 2, w - 0.025, rh - 0.02); else { put(x + w / 2, y + rh * 0.27, w - 0.025, rh * 0.52); put(x + w / 2, y + rh * 0.77, w - 0.025, rh * 0.44); }
      x += w;
    }
    y += rh; row++;
  }
}

export function buildTerrain(ctx) {
  const tex = splat(); ctx.splat = tex;
  groundMesh(ctx, tex);
  const b = ctx.batch('base');
  sides(b);
  // 石垣正面（避开石阶）与左侧转角
  b.save().T(TX, 0, TZ + 0.26); stoneWall(b, 6.55 - TX, TERR + 0.02, 3); b.restore();
  b.save().T(9.45, 0, TZ + 0.26); stoneWall(b, 2.52, TERR + 0.02, 5); b.restore();
  b.save().T(TX - 0.26, 0, -12).RY(-Math.PI / 2); stoneWall(b, 8.05, TERR + 0.02, 7); b.restore();
  // 墙顶压石
  const r = new Rng(8);
  const cap = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 0.8), dx = (x1 - x0) / L, dz = (z1 - z0) / L; for (let i = 0; i < n; i++) { const c = (i + 0.5) / n * L, w = L / n - 0.02; b.mat(PAT.stone, r.pick(['#b3aba4', '#a59fa4', '#bab1a6']), { par: 0.42 }); b.save().T(x0 + dx * c, TERR - 0.02, z0 + dz * c).RY(-Math.atan2(dz, dx)); b.rock(0, 0.03, 0, w / 2, 0.10, 0.26, 900 + i + x0 * 10, { block: true, rough: 0.12, cuts: 3 }); b.restore(); } };
  cap(TX, TZ - 0.1, 6.5, TZ - 0.1); cap(9.5, TZ - 0.1, 12, TZ - 0.1); cap(TX + 0.05, TZ - 0.3, TX + 0.05, -12);
  // 石垣横断面（右缘）
  b.mat(PAT.stone, '#a59fa4', { par: 0.2 }); for (let i = 0; i < 7; i++) b.rock(11.93, 0.2 + i * 0.4, TZ + 0.04 - i * 0.04, 0.16, 0.20, 0.30, 640 + i, { block: true, rough: 0.14, cuts: 3 });
  for (let i = 0; i < 40; i++) { b.mat(PAT.stone, r.pick(['#8d8791', '#a59a90']), { par: 0 }); b.rock(11.96, r.r(0.05, 2.6), TZ - r.r(0.35, 0.85), 0.07, r.r(0.06, 0.12), r.r(0.06, 0.13), 660 + i, { detail: 1 }); }
}
