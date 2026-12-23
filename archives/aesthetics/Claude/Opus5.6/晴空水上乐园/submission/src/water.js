// 水面：池子/河（按水岸图裁切的平面）、造浪池（扇形位移网格）、海面。颜色随水深过渡，泡沫是贴水的方块。
import * as THREE from '../vendor/three/three.module.js';
import { COMMON, SEA_Y } from './glsl.js';
import { WAVE_GLSL } from '../shared/wave.js';
import { tex2D } from './assets.js';
import { WAVE, POOLS, RIVER, SEA } from '../shared/layout.js';

export function rippleTexture(n = 256) { // 可平铺的波面斜率图
  const W = [], r = (() => { let s = 99; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })(); for (let i = 0; i < 40; i++) { let a, b; do { a = Math.round((r() * 2 - 1) * 11); b = Math.round((r() * 2 - 1) * 11); } while (a * a + b * b < 6 || a * a + b * b > 125); W.push([a, b, r() * 6.283, 1 / Math.pow(a * a + b * b, 0.60)]); }
  const g = new Float32Array(n * n * 2); let mx = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let x = 0, y = 0; for (const [a, b, p, w] of W) { const c = Math.cos(2 * Math.PI * (a * i + b * j) / n + p) * w; x += a * c; y += b * c; } g[(i + j * n) * 2] = x; g[(i + j * n) * 2 + 1] = y; mx = Math.max(mx, Math.abs(x), Math.abs(y)); }
  const d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { d[i * 4] = 127.5 + g[i * 2] / mx * 127; d[i * 4 + 1] = 127.5 + g[i * 2 + 1] / mx * 127; d[i * 4 + 3] = 255; } const t = tex2D(d, n, n, THREE.RGBAFormat, { repeat: true, mip: true }); t.anisotropy = 8; return t;
}
const HEAD = /* glsl */`${COMMON} ${WAVE_GLSL}`;
const VERT = /* glsl */`${HEAD}
in vec4 aW; out vec3 vP; out vec3 vG; flat out int vKind; out vec2 vPol; flat out float vLev;
void main(){
  vKind = int(aW.w + 0.5); vP = aW.xyz; vG = vec3(0.0, 1.0, 0.0); vPol = vec2(0.0); vLev = aW.y;
  if (vKind == 2) { // aW.xy = 半径, 角度
    float r = aW.x, a = aW.y, f; vec2 d = vec2(sin(a), cos(a)); vec2 c = vec2(${WAVE.ax.toFixed(1)}, ${WAVE.az.toFixed(1)}); vec2 p = c + d * r; vPol = vec2(r, a); float lev = ${WAVE.level.toFixed(3)};
    float tip = W_RS + swashTip(a, uTime); float h0 = lev + waveH(r, a, p, uTime, f), h1 = lev + waveH(r + 0.3, a, c + d * (r + 0.3), uTime, f), h2 = lev + waveH(r - 0.3, a, c + d * (r - 0.3), uTime, f);
    float beach = (r - W_RS) * 0.055 - 0.25; float film = beach + 0.17 * smoothstep(0.0, 1.6, tip - r); float y = h0; float k = smoothstep(W_RS - 5.0, W_RS + 0.5, r); y = mix(h0, max(film, mix(h0, lev, k)), k); if (r > tip + 0.2 && r > W_RS) y = beach - 0.35;
    float sl = (h1 - h2) / 0.6 * (1.0 - k); vG = normalize(vec3(-sl * d.x, 1.0, -sl * d.y)); vP = vec3(p.x, y, p.y); vLev = lev;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;
const FRAG = /* glsl */`${HEAD}
uniform mat4 projectionMatrix;
in vec3 vP; in vec3 vG; flat in int vKind; in vec2 vPol; flat in float vLev; uniform sampler2D uSceneC, uSceneD, uRip; out vec4 oCol;
vec2 rip(vec2 p){ return texture(uRip, p).rg * 2.0 - 1.0; }
float waveFoamAt(vec2 xz){ vec2 q = xz - vec2(${WAVE.ax.toFixed(1)}, ${WAVE.az.toFixed(1)}); float r = length(q), a = atan(q.x, q.y), f = 0.0, o = 0.0; bool deep = r < W_RS; waveH(deep ? r : W_RS - 0.4, a, xz, uTime, f); if (deep) o = f; else { float tip = W_RS + swashTip(a, uTime); if (r <= tip) o = max(f * 0.75, 0.0) + 1.0 * (1.0 - smoothstep(0.15, 2.2, tip - r)) + 0.30; } return o; }
// 某点的泡沫密度
float foamDensity(vec2 xz, out float inside){ inside = 1.0; float d = 0.0;
  if (vKind != 3) {
    vec4 w = waterInfo(xz); inside = vKind == 2 ? 1.0 : step(0.5, w.w);
    float n = texture(uNoise, xz / 9.0 + vec2(0.013, 0.007) * uTime).r, n2 = texture(uNoise, xz / 3.1 - vec2(0.017, 0.011) * uTime).g;
    float band = 0.28 + 1.1 * smoothstep(0.45, 0.75, n); d = (1.0 - smoothstep(0.05, band, w.x)) * (0.35 + 0.75 * n2);
    d += w.z * (0.45 + 0.9 * n2) * 1.35; if (vKind == 1) d += smoothstep(0.60, 0.80, texture(uNoise, xz / 15.0).b) * 0.22; if (vKind == 2) d = (vPol.x > W_RS - 3.0 ? 0.0 : d * 0.8) + waveFoamAt(xz) * (0.55 + 0.6 * n2);
  } return d;
}
float boxAA(vec2 d, float hs, float px){ vec2 a = smoothstep(vec2(hs + px), vec2(hs - px), abs(d)); return a.x * a.y; }
// 一层随水漂移的泡沫方块：同层共用相位，每格各自的阈值决定何时出现、缩小、消失
vec2 foamLayer(vec2 p, float sz, vec2 flow, float T, float ph0, int seed, float px){
  float q = uTime / T + ph0, ph = fract(q); int cyc = int(floor(q)); float age = ph * T; vec2 p0 = p - flow * age, c = floor(p0 / sz); ivec3 id = ivec3(c, seed + cyc * 13); vec3 h = hash3(id); vec2 pc = (c + 0.5) * sz + flow * age; float ins, d = foamDensity(pc, ins);
  float env = smoothstep(0.0, 0.22, ph) * (1.0 - smoothstep(0.55, 1.0, ph)); float s = smoothstep(h.x * 0.92 + 0.06, h.x * 0.92 + 0.42, d * env * 1.25) * ins; s *= 1.0 - 0.72 * smoothstep(0.70, 0.86, h.y); return vec2(boxAA(p - pc, sz * 0.5 * (0.30 + 0.66 * s), px) * min(1.0, s * 2.4), h.z);
}
float shoreLayer(vec2 p, float px){ // 紧贴池壁的一圈静态方块
  if (vKind == 3 || (vKind == 2 && vPol.x > W_RS - 4.0)) return 0.0; float sz = 0.25; vec2 c = floor(p / sz), pc = (c + 0.5) * sz; vec4 w = waterInfo(pc); if (w.w < 0.5 || w.x > 0.62) return 0.0; float h = hash(ivec3(c, 4)), h2 = hash(ivec3(c, 11)); float n = texture(uNoise, pc / 6.0 + uTime * 0.012).r; float on = w.x < 0.2 ? 1.0 : smoothstep(0.40, 0.62, n + h2 * 0.25); float s = on * (0.62 + 0.38 * sin(uTime * (0.7 + h * 0.8) + h * 6.283)); s = smoothstep(0.18, 0.62, s); return boxAA(p - pc, sz * 0.5 * (0.35 + 0.62 * s), px) * s;
}
vec2 foamAt(vec2 p, float px, vec2 flow){ vec2 a = vec2(shoreLayer(p, px), hash(ivec3(floor(p / 0.25), 9))), b; vec2 dr = flow + vec2(0.05, 0.03); float fast = vKind == 2 ? 2.2 : 5.0; b = foamLayer(p, 0.25, dr, fast, 0.0, 21, px); if (b.x > a.x) a = b; b = foamLayer(p + 0.125, 0.25, dr, fast, 0.5, 57, px); if (b.x > a.x) a = b; b = foamLayer(p, 0.125, dr * 1.05, fast * 0.7, 0.27, 93, px); b.x *= 0.9; if (b.x > a.x) a = b; return a; }
void main(){
  if (vKind < 2) { vec4 w0 = texelFetch(uWaterA, ivec2((vP.xz - WMIN) / WSIZE * vec2(textureSize(uWaterA, 0))), 0); if (w0.a < 0.5 || abs(w0.g * 255.0 / 14.0 - 4.0 - vLev) > 0.14) discard; }
  vec3 toC = cameraPosition - vP; float dist = length(toC); vec3 V = toC / dist; float fz = -(viewMatrix * vec4(vP, 1.0)).z, ratio = dist / fz; ivec2 ip = ivec2(gl_FragCoord.xy); vec2 suv = gl_FragCoord.xy / uRes; float sz = texelFetch(uSceneD, ip, 0).r;
  float px = max(length(dFdx(vP.xz)), length(dFdy(vP.xz))); vec2 p = vP.xz; vec2 flow = vKind == 1 || vKind == 0 ? waterFlow(p) : vec2(0.0); float t = uTime;
  // 波纹法线
  vec2 g = vec2(0.0); float lodF = 1.0 / (1.0 + px * 1.6);
  if (vKind == 3) { float fd = 1.0 / (1.0 + dist * 0.0022); g = rip(p / 47.0 + vec2(0.010, 0.006) * t) * 0.10 + rip(p / 19.0 + vec2(-0.013, 0.017) * t) * 0.10 * fd + rip(p / 7.3 + vec2(0.03, -0.024) * t) * 0.09 * fd * fd; }
  else if (vKind == 1) { float T = 3.0, a = fract(t / T), b = fract(t / T + 0.5), w = abs(a - 0.5) * 2.0; vec2 p1 = p - flow * a * T, p2 = p - flow * b * T + 3.7; g = mix(rip(p1 / 5.5), rip(p2 / 5.5), w) * 0.12 + mix(rip(p1 / 2.1 + 0.3), rip(p2 / 2.1 + 0.3), w) * 0.09 * lodF; }
  else { float amp = 1.0; vec4 w = waterInfo(p); amp += w.z * 3.0; if (vKind == 2) amp = 1.25; g = (rip(p / 6.7 + vec2(0.021, 0.013) * t) * 0.075 + rip(p / 3.3 + vec2(-0.026, 0.031) * t) * 0.06 + rip(p / 1.35 + vec2(0.05, -0.037) * t) * 0.045 * lodF) * amp; }
  vec3 N = normalize(vec3(vG.x - g.x, vG.y, vG.z - g.y)); float cosv = max(dot(N, V), 0.02);
  float len = max((sz - fz) * ratio, 0.0), vd = len * abs(V.y); if (vKind == 3) { float off = max(max(p.x - 214.0, (-146.0 - p.y) * step(-262.0, p.x)), 0.0); vd += smoothstep(0.0, 22.0, off) * 9.0; len = max(len, vd); }
  // 折射
  vec2 off = N.xz * min(len, 2.2) * 0.20 * 0.5 * projectionMatrix[1][1] / fz * vec2(uRes.y / uRes.x, 1.0); vec2 ruv = clamp(suv + off * vec2(1.0, -1.0), 0.001, 0.999); if (texelFetch(uSceneD, ivec2(ruv * uRes), 0).r < fz) ruv = suv; vec3 under = texture(uSceneC, ruv).rgb;
  float vis = sunVis(vP + vec3(0.0, 0.05, 0.0), vec3(0.0, 1.0, 0.0)) * cloudShadow(vP); vec3 amb = ambientAt(vP + vec3(0.0, 0.3, 0.0), vec3(0.0, 1.0, 0.0)); float li = 0.42 * lum(amb) / 0.55 + 0.60 * vis;
  float path = vd * 1.35 + min(len, 6.0) * 0.30; vec3 ab = vKind == 3 ? vec3(0.62, 0.13, 0.075) : vec3(0.52, 0.066, 0.034); vec3 trn = exp(-ab * path);
  vec3 sh = vec3(0.10, 0.70, 0.86), dp = vKind == 3 ? vec3(0.018, 0.30, 0.66) : vec3(0.015, 0.355, 0.84); if (vKind == 3) { sh = vec3(0.10, 0.66, 0.74); float fdp = smoothstep(150.0, 1500.0, length(p)); dp = mix(vec3(0.030, 0.46, 0.70), dp, fdp); }
  vec3 scat = mix(sh, dp, smoothstep(0.4, vKind == 3 ? 7.0 : 3.0, vd)) * li; vec3 body = under * trn + scat * (1.0 - exp(-path * (vKind == 3 ? 0.55 : 0.36)));
  // 浪体：迎着观看者的浪壁更厚更蓝，浪尖透光发亮
  if (vKind == 2) { float e = clamp((vP.y - vLev) / 1.25, 0.0, 1.0), fc = clamp(dot(vG.xz, normalize(V.xz + vec2(1e-4))) * 1.9, 0.0, 1.0); body = mix(body, vec3(0.012, 0.40, 0.86) * li, fc * 0.62 * (1.0 - 0.55 * e)); body = mix(body, vec3(0.26, 0.93, 0.95) * li * 1.06, e * e * 0.42 * (0.4 + 0.6 * fc)); }
  // 反射：天空 + 屏幕空间
  float F = 0.02 + 0.98 * pow(1.0 - cosv, 5.0); vec3 R = reflect(-V, N); if (vKind == 3) { R.y = max(R.y, 0.20); F = min(F, 0.44); } if (R.y < 0.02) R.y = 0.02; R = normalize(R); vec3 refl = skyReflect(R, 1.0 + min(3.0, px * 2.0));
  #ifdef SSR
  if (F > 0.03 && dist < 260.0) { vec3 o = vP + N * 0.05; float st = 0.35, a = 0.0; for (int i = 0; i < 26; i++) { a += st; st *= 1.17; vec3 q = o + R * a; vec4 c = projectionMatrix * viewMatrix * vec4(q, 1.0); if (c.w <= 0.0) break; vec2 uv = c.xy / c.w * 0.5 + 0.5; if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break; float d = texelFetch(uSceneD, ivec2(uv * uRes), 0).r, df = c.w - d; if (df > 0.0 && df < st * 1.6 + 0.4) { float ed = smoothstep(0.0, 0.08, uv.x) * smoothstep(0.0, 0.08, 1.0 - uv.x) * smoothstep(0.0, 0.06, 1.0 - uv.y); refl = mix(refl, texture(uSceneC, uv).rgb, ed * 0.92); break; } } }
  #endif
  vec3 col = mix(body, refl, min(F, 0.88));
  // 波峰闪光：细小方格各自一闪
  float shd = vis; vec3 Hh = normalize(V + SUN); float broad = pow(max(dot(N, Hh), 0.0), 220.0); vec2 gc = floor(p / 0.125 + g * 6.0); float gd = 1.0 - smoothstep(0.05, 0.22, px); vec3 h3 = hash3(ivec3(gc, int(floor(t * 5.0 + hashf(gc) * 5.0)))); vec3 N2 = normalize(N + vec3(h3.x - 0.5, 0.0, h3.y - 0.5) * 0.42); float gl = smoothstep(0.985, 0.998, dot(N2, Hh)) * step(0.55, h3.z); 
  col += SUN_E * shd * (broad * (vKind == 3 ? 1.6 : 1.9) + gl * gd * 2.6);
  { vec2 gs = floor(p / 1.0 + 0.5 * g); float sp = pow(max(dot(normalize(N + vec3(rip(p / 2.3 + t * 0.06), 0.0).xzy * 0.22), Hh), 0.0), 420.0); col += SUN_E * shd * sp * 2.4 * (1.0 - gd * 0.5); }
  // 泡沫方块：顶面、侧面与水上的小影子
  if (vKind != 3 && px < 1.2) {
    float fpx = px * 0.6, th = vKind == 2 ? 0.10 : 0.055; float near = 1.0 - smoothstep(0.03, 0.075, px); vec2 back = V.xz / max(V.y, 0.18) * th; vec2 tp = foamAt(p + back * near, fpx, flow); float top = tp.x, side = 0.0, sha = 0.0; if (near > 0.0) { side = max(foamAt(p, fpx, flow).x, foamAt(p + back * 0.5, fpx, flow).x); sha = foamAt(p + SUN.xz / SUN.y * th * 1.6, fpx, flow).x; }
    vec3 lit = vec3(0.90, 0.985, 1.0) * (SUN_E * 0.92 * vis + amb * 1.02); col *= 1.0 - 0.22 * sha * near * (1.0 - max(top, side)); col = mix(col, lit * vec3(0.70, 0.86, 0.94), side * near * 0.92); float fade = 1.0 - smoothstep(0.55, 1.2, px); col = mix(col, lit * mix(vec3(0.93, 0.975, 1.0), vec3(1.05), tp.y), top * 0.93 * fade);
  }
  if (vKind == 3) { float shore = 1.0 - smoothstep(0.0, 0.85, vd); vec2 c = floor(p / 0.5); float n = texture(uNoise, p / 13.0 + vec2(0.02, 0.01) * t).r; float f = shore * smoothstep(0.35, 0.6, n + hash(ivec3(c, 3)) * 0.25 + 0.12 * sin(t * 0.7 + p.y * 0.08)); col = mix(col, vec3(0.93, 1.0, 1.0) * (SUN_E * vis + amb), f * 0.85); }
  col = aerial(col, vP, cameraPosition); oCol = vec4(min(col, vec3(6.0)), 1.0);
}`;
export function makeWater(shared) {
  const u = { ...shared, uRip: { value: rippleTexture() } }; const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: u, defines: { SSR: 1 }, side: THREE.DoubleSide });
  const mk = (arr, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('aW', new THREE.BufferAttribute(new Float32Array(arr), 4)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(arr.length / 4 * 3), 3)); g.setIndex(idx); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m; };
  const g = new THREE.Group(), a = [], ix = [], quad = (x0, z0, x1, z1, y, k) => { const b = a.length / 4; a.push(x0, y, z0, k, x1, y, z0, k, x0, y, z1, k, x1, y, z1, k); ix.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); };
  for (const p of POOLS) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z, r] of p.c || []) { x0 = Math.min(x0, x - r - 2); z0 = Math.min(z0, z - r - 2); x1 = Math.max(x1, x + r + 2); z1 = Math.max(z1, z + r + 2); } for (const b of p.b || []) { x0 = Math.min(x0, b[0]); z0 = Math.min(z0, b[1]); x1 = Math.max(x1, b[2]); z1 = Math.max(z1, b[3]); } quad(x0, z0, x1, z1, p.level, 0); }
  quad(-160, -40, 160, 74, RIVER.level, 1); g.add(mk(a, ix));
  const w = [], wi = [], NR = 230, NA = 110; for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) { const r = WAVE.r0 - 0.4 + (WAVE.rb - 7 - WAVE.r0) * i / NR, an = (j / NA * 2 - 1) * (WAVE.ang + 0.004); w.push(r, an, 0, 2); if (i < NR && j < NA) { const b = i * (NA + 1) + j; wi.push(b, b + 1, b + NA + 1, b + 1, b + NA + 2, b + NA + 1); } } const wave = mk(w, wi); g.add(wave);
  const s = [], si = [], R = [0, 120, 260, 520, 1100, 2400, 5200, 8800], K = 48; for (let i = 0; i < R.length; i++) for (let k = 0; k <= K; k++) { const q = k / K * Math.PI * 2; s.push(Math.cos(q) * R[i], SEA, Math.sin(q) * R[i], 3); if (i < R.length - 1 && k < K) { const b = i * (K + 1) + k; si.push(b, b + 1, b + K + 1, b + 1, b + K + 2, b + K + 1); } } const sea = mk(s, si); g.add(sea);
  return { group: g, mat, wave, sea };
}
