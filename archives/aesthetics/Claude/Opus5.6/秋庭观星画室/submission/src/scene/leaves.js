// 落叶：地面、屋檐、石阶上的积叶；随时飘落的叶；阵风里的叶雨；溪上与池上的浮叶
// 每片叶子的位置都是时间的闭式函数，跳到任意时刻结果一致
import { THREE, U, POND, leafMat } from '../core/materials.js';
import { Rng, TAU, lerp, clamp, smooth, mod, hex, v3 } from '../core/util.js';
import { STREAM, SAND } from './layout.js';
import { SHAPES, REDS, instanced, orient } from './trees.js';
import { WIND } from '../core/env.js';
import { inWater } from './pond.js';

const GOLD = ['#dd9f24', '#ecb42c', '#f5c83c', '#f9d95c', '#e8a92a'].map(hex), REDC = [...REDS.red, ...REDS.orange.slice(1, 4), REDS.deep[2]].map(hex), WY = POND.y;
const CARPET = { flex: 0, cast: 1, flutter: 0, line: 0.55, puff: 0.55 };

// ---- 俯视高度图：叶子落在任何东西的顶面上都有准确的高度 ----
export function survey(ctx) {
  const N = 1024, r = ctx.pipe.r, keep = new Set(['ground', 'base', 'garden', 'shrine', 'sando', 'roof', 'studio', 'porch', 'pond', 'floor']);
  const rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: true });
  const cam = new THREE.OrthographicCamera(-12, 12, 12, -12, 0.1, 40); cam.position.set(0, 20, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: 'out float y; void main(){ vec4 w = modelMatrix*vec4(position,1.0); y = w.y; gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: 'in float y; layout(location=0) out vec4 o; void main(){ o = vec4(y,0.0,0.0,1.0); }' }), S = [];
  ctx.scene.traverse((o) => { if (o.isMesh) { S.push([o, o.visible, o.material]); o.visible = keep.has(o.name); if (o.visible) o.material = mat; } });
  r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(true, true, false); r.render(ctx.scene, cam); const px = new Float32Array(N * N * 4); r.readRenderTargetPixels(rt, 0, 0, N, N, px); r.setRenderTarget(null); for (const [o, v, m] of S) { o.visible = v; o.material = m; } rt.dispose(); mat.dispose();
  const D = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = ((N - 1 - j) * N + i) * 4; D[j * N + i] = px[k + 3] > 0.5 ? px[k] : -99; }
  const at = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? -99 : D[j * N + i]), I = (v) => Math.floor(((v + 12) / 24) * N), st = 24 / N;
  return {
    h: (x, z) => at(I(x), I(z)),
    // 局部法线；周围高差过大（边缘、细杆）时返回 null
    n(x, z, tol = 0.075) { const i = I(x), j = I(z), c = at(i, j), a = at(i - 2, j), b = at(i + 2, j), d = at(i, j - 2), e = at(i, j + 2); if (Math.max(Math.abs(a - c), Math.abs(b - c), Math.abs(d - c), Math.abs(e - c)) > tol) return null; return v3.norm([(a - b) / (4 * st), 1, (d - e) / (4 * st)]); },
  };
}
const indoor = (x, z, y) => x > -11.95 && x < -5.2 && z > -8.4 && z < -1.66 && y < 3.0;

// ---- 积叶 ----
function carpet(ctx, top) {
  const r = new Rng(1201), L = { ginkgo: [], maple: [] };
  const put = (k, x, z, s, o = {}) => { if (Math.abs(x) > 11.93 || Math.abs(z) > 11.93) return false; if (inWater(x, z, -0.45)) return false; const y = top.h(x, z); if (y < -0.12 || indoor(x, z, y)) return false; if (z > -4 && z < -0.6 && Math.abs(x - 0.75) < 1.9 && y > 0.36 && r.f() > (y > 1 ? 0.13 : 0.07)) return false; const n = top.n(x, z, o.tol); if (!n) return false; const c = k === 'ginkgo' ? r.pick(GOLD) : r.pick(REDC), nn = v3.norm([n[0] + r.s(0.30), n[1], n[2] + r.s(0.30)]), a = r.r(TAU); L[k].push({ p: [x, y + r.r(0.008, 0.030), z], s: s * r.r(0.80, 1.20), q: orient([Math.cos(a), r.s(0.15), Math.sin(a)], nn), c: v3.mul(c, 1 + r.s(0.07)), r: r.f(), n, f: 0 }); return true; };
  const disc = (k, cx, cz, R, n, s, p = 0.6, o) => { for (let i = 0; i < n; i++) { const a = r.r(TAU), q = R * Math.pow(r.f(), p); put(typeof k === 'function' ? k() : k, cx + Math.cos(a) * q, cz + Math.sin(a) * q, s, o); } }, mix = (g) => () => (r.f() < g ? 'ginkgo' : 'maple');
  // 御神木下与红毡长凳一带：厚厚一层银杏
  disc('ginkgo', -0.5, -5.8, 4.3, 2900, 0.150, 0.62); disc('ginkgo', 0.2, -2.55, 2.7, 1150, 0.145, 0.70); disc('ginkgo', 2.6, 0.2, 3.2, 210, 0.135, 0.6);
  // 各棵枫树脚下
  for (const { at } of ctx.mapleTrees) disc('maple', at[0] + (at[0] > 10 ? -0.9 : at[0] < -10 ? 0.9 : 0), at[2] + (at[2] > 10 ? -0.9 : 0), 2.3, 210, 0.140, 0.7);
  // 石阶：踩过的中间少，两边和角落多
  for (let i = 0; i < 420; i++) { const e = Math.pow(r.f(), 0.55), x = 8 + (r.chance(0.5) ? 1 : -1) * e * 1.16, z = r.r(-4.0, 1.9); put(mix(0.45)(), x, z, 0.120, { tol: 0.05 }); }
  // 参道、石板路、檐廊、神社前庭
  for (let i = 0; i < 230; i++) { const s = r.chance(0.5) ? 1 : -1; put(mix(0.3)(), 8 + s * r.r(0.35, 1.15), r.r(2, 11.8), 0.125); } for (let i = 0; i < 70; i++) put(mix(0.35)(), r.r(-9.3, -7.9), r.r(6.4, 11.8), 0.125); for (let i = 0; i < 26; i++) put(mix(0.5)(), r.r(-11.7, -4.1), r.r(-1.6, -0.45), 0.115); for (let i = 0; i < 26; i++) put(mix(0.5)(), r.r(-5.1, -4.1), r.r(-8, -1.7), 0.115); for (let i = 0; i < 260; i++) put(mix(0.6)(), r.r(5.4, 10.6), r.r(-7.6, -3.9), 0.125);
  // 屋面与檐口
  for (let i = 0; i < 1500; i++) { const x = r.r(-11.95, -3.5), z = r.r(-8.6, 0.1); if (top.h(x, z) > 2.4 && r.f() < 0.30 + 0.35 * smooth(-9, -4, x)) put(mix(0.72)(), x, z, 0.135, { tol: 0.12 }); } for (const [x0, x1, z0, z1, n] of [[5.95, 10.05, -10.5, -6.5, 170], [1.2, 4.0, -7.1, -4.7, 130], [-9.9, -7.3, 10.2, 11.7, 70], [-11.5, -10, 7.7, 9.2, 30]]) for (let i = 0; i < n; i++) { const x = r.r(x0, x1), z = r.r(z0, z1); if (top.h(x, z) > (z < -4 ? 4.5 : 1.7)) put(mix(0.5)(), x, z, 0.130, { tol: 0.12 }); }
  // 白砂上只有几片红叶
  for (const [x, z] of [[-6.9, 6.55], [-5.15, 6.75], [-7.05, 9.0], [-4.98, 8.35], [-6.6, 10.1], [-5.6, 10.15], [-7.2, 7.4]]) put('maple', x, z, 0.150); void SAND;
  // 苔地上零星几片，池岸一圈略多
  for (let i = 0; i < 420; i++) put(mix(0.45)(), r.s(11.7), r.r(-0.3, 11.7), 0.130); for (let i = 0; i < 200; i++) { const a = r.r(TAU), q = r.r(3.95, 4.9); put(mix(0.35)(), POND.x + Math.cos(a) * q, POND.z + Math.sin(a) * q, 0.130, { tol: 0.05 }); }
  for (const l of ctx.litter || []) L[l.k].push({ p: l.p, s: l.s, q: orient([r.s(), 0.1, r.s()], l.n), c: Array.isArray(l.c) ? l.c : hex(l.c), r: r.f(), n: l.n, f: 0 });
  const mg = leafMat({ ...CARPET, dark: [0.74, 0.56, 0.56], high: [1.10, 1.08, 0.86] }), mm = leafMat({ ...CARPET, dark: [0.72, 0.42, 0.56], high: [1.14, 1.06, 0.86] }); instanced(ctx, 'ginkgo', mg, L.ginkgo, { reflect: 1, cast: false }); instanced(ctx, 'maple', mm, L.maple, { reflect: 1, cast: false }); return [mg, mm];
}

// ---- 逐帧改写的叶片组 ----
class Leaves {
  constructor(ctx, shape, n, mat, reflect = 0) {
    const s = SHAPES[shape](), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(s.nor), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(s.uv), 2)); g.setIndex(s.I);
    this.A = new Float32Array(n * 4); this.B = new Float32Array(n * 4); this.C = new Float32Array(n * 4); this.D = new Float32Array(n * 4); this.at = [['iA', this.A], ['iB', this.B], ['iC', this.C], ['iD', this.D]].map(([k, a]) => { const t = new THREE.InstancedBufferAttribute(a, 4); t.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, t); return t; });
    for (let i = 0; i < n; i++) this.B[i * 4 + 3] = 1; g.instanceCount = n; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.reflect = reflect; m.userData.depth = false; ctx.scene.add(m); this.dirty = true;
  }
  color(i, c, r) { this.C.set([c[0], c[1], c[2], r], i * 4); }
  put(i, x, y, z, s, q, n, air = 0) { const k = i * 4; this.A[k] = x; this.A[k + 1] = y; this.A[k + 2] = z; this.A[k + 3] = s; if (q) this.B.set(q, k); if (n) { this.D[k] = n[0]; this.D[k + 1] = n[1]; this.D[k + 2] = n[2]; } this.D[k + 3] = air; this.dirty = true; }
  hide(i) { if (this.A[i * 4 + 3] !== 0) { this.A[i * 4 + 3] = 0; this.dirty = true; } }
  done() { if (this.dirty) for (const a of this.at) a.needsUpdate = true; this.dirty = false; }
}
const nlerp = (a, b, t) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = [0, 1, 2, 3].map((i) => a[i] * (1 - t) + b[i] * t * s), l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
// 一片叶子的一次飘落：算好起点、历时与落点
function plan(env, top, kind, r, p0, t0, o = {}) {
  const g = kind === 'ginkgo', v = (g ? r.r(0.62, 0.90) : r.r(0.80, 1.15)) * (o.fast || 1), K = (o.gust ?? 1) * (g ? 1.05 : 1.2), th = r.r(TAU), w = g ? r.r(1.7, 2.5) : r.r(2.6, 3.8), A = g ? r.r(0.20, 0.40) : r.r(0.10, 0.20), ph = r.r(TAU), dr = r.r(0.05, 0.24) + (o.drift || 0), dx = WIND[0] * dr + r.s(0.07), dz = WIND[1] * dr + r.s(0.07), W0 = env.windSum(p0[0], p0[2], t0), sp = (r.chance(0.5) ? 1 : -1) * r.r(4.5, 7.5), D = o.dir || WIND, up = o.lift || 0;
  const P = { t0, p0, kind, th, w, ph, sp, v, tw: r.r(TAU) };
  P.xz = (u) => { const G = (env.windSum(p0[0], p0[2], t0 + u) - W0) * K, q = A * Math.min(1, u * 1.2); return g ? [p0[0] + dx * u + D[0] * G + Math.cos(th) * q * Math.sin(w * u + ph), p0[2] + dz * u + D[1] * G + Math.sin(th) * q * Math.sin(w * u + ph)] : [p0[0] + dx * u + D[0] * G + q * Math.cos(w * u + ph), p0[2] + dz * u + D[1] * G + q * Math.sin(w * u + ph)]; };
  P.y = (u) => p0[1] - v * (u - 0.5 * (1 - Math.exp(-2 * u))) + (g ? 0.05 * Math.cos(2 * (w * u + ph)) : 0) + (up ? up * smooth(0, 1.4, u) * (1 - smooth(1.4, 3.6, u)) : 0); const T = (y) => Math.max(0.3, (p0[1] - y) / v + 0.5);
  const H = (x, z) => { if (Math.abs(x) > 11.98 || Math.abs(z) > 11.98) return -3.4; if (inWater(x, z, 0)) { let y = WY + 0.014; for (const f of o.floats || []) if (f.kind === 'lime' && Math.hypot(f.x - x, f.z - z) < f.R) y = WY + 0.045; return y; } return top.h(x, z); };
  let y = o.y1 ?? 0.1, d = T(y), q = P.xz(d); for (let i = 0; i < 3; i++) { y = H(q[0], q[1]); if (y < -4) y = -3.4; d = T(y); q = P.xz(d); } const yf = H(q[0], q[1]); if (Math.abs(yf - y) > 0.09 || indoor(q[0], q[1], yf)) return null; if (yf > -3 && !inWater(q[0], q[1], 0) && (yf < -0.3 || !top.n(q[0], q[1], 0.13))) return null;
  P.dur = d; P.x1 = q[0]; P.z1 = q[1]; P.y1 = yf; P.pond = inWater(q[0], q[1], 0); P.out = yf < -3; const n = P.pond || P.out ? [0, 1, 0] : top.n(q[0], q[1], 0.13); P.n = n; const a = r.r(TAU); P.q1 = orient([Math.cos(a), 0, Math.sin(a)], v3.norm([n[0] + r.s(0.2), 1, n[2] + r.s(0.2)])); return P;
}
function pose(P, u) { // 飞行中的朝向
  if (P.kind === 'ginkgo') { const yaw = P.th + 0.6 * Math.sin(0.7 * u + P.tw) + u * 0.35, tl = 0.95 * Math.cos(P.w * u + P.ph), c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tl), st = Math.sin(tl); return orient([c * ct, -st, s * ct], [c * st, ct, s * st]); }
  const a = P.tw + P.sp * u, b = P.th + 0.8 * u; return orient([Math.cos(a), -0.28, Math.sin(a)], v3.norm([0.42 * Math.cos(b), 1, 0.42 * Math.sin(b)]));
}
// 落进水里的叶子随水慢慢漂向池心与切口
function afloat(P, a) { const k = 1 - Math.exp(-a / 60), cx = POND.x - 0.5, cz = POND.z + 0.6; return [lerp(P.x1, cx, 0.35 * k) + 0.05 * Math.sin(a * 0.23 + P.ph), lerp(P.z1, cz, 0.35 * k) + 0.05 * Math.cos(a * 0.19 + P.tw)]; }

export function buildLeaves(ctx) {
  const top = (ctx.top = survey(ctx)), r = new Rng(77), [mg, mm] = carpet(ctx, top);
  const src = { ginkgo: ctx.ginkgo.P, maple: ctx.mapleTrees.map((m) => m.P) }, from = (kind, q) => { const L = kind === 'ginkgo' ? src.ginkgo : src.maple[Math.floor(q.f() * src.maple.length)], p = L[Math.floor(q.f() * L.length)], a = q.r(TAU), e = q.r(0.2, 0.95); return [p.c[0] + Math.cos(a) * p.r[0] * e, p.c[1] - p.r[1] * q.r(0.2, 0.9), p.c[2] + Math.sin(a) * p.r[2] * e]; };
  // 树冠迎风的一面（右前方）的外缘：风绕着树冠走，叶子成片从正面掠过
  const face = src.ginkgo.filter((p) => (p.c[0] - ctx.ginkgo.X) * 0.55 + (p.c[2] - ctx.ginkgo.Z) * 0.84 > 0.9), rim = (q) => { const p = face[Math.floor(q.f() * face.length)], a = q.r(-0.5, 1.9), e = q.r(0.85, 1.04), y = q.r(-0.55, 0.45), k = Math.sqrt(1 - y * y); return [p.c[0] + Math.cos(a) * p.r[0] * e * k, p.c[1] + p.r[1] * y, p.c[2] + Math.sin(a) * p.r[2] * e * k]; }, sweep = (d) => { const z = d.r < 0.24 ? 0.45 + d.r * 1.9 : (d.r - 0.24) * 0.62 - 0.16, l = Math.hypot(1, z); return [-1 / l, z / l]; };
  const flyM = { ginkgo: leafMat({ flex: 0, flutter: 0, line: 0.6, puff: 0.25, dark: [0.80, 0.62, 0.52], high: [1.16, 1.12, 0.88] }), maple: leafMat({ flex: 0, flutter: 0, line: 0.6, puff: 0.25, dark: [0.76, 0.46, 0.54], high: [1.18, 1.08, 0.86] }) }; void mg; void mm;
  // 三个池子：终日飘落、阵风叶雨、专落水面
  const defs = []; const LIFE = 236; for (let i = 0; i < 640; i++) defs.push({ kind: 'ginkgo', mode: 0 }); for (let i = 0; i < 330; i++) defs.push({ kind: 'maple', mode: 0 }); for (let i = 0; i < 520; i++) defs.push({ kind: 'ginkgo', mode: 1 }); for (let i = 0; i < 130; i++) defs.push({ kind: 'maple', mode: 1 }); for (let i = 0; i < 420; i++) defs.push({ kind: 'ginkgo', mode: 3 }); for (let i = 0; i < 26; i++) defs.push({ kind: i % 3 ? 'maple' : 'ginkgo', mode: 2, k: i });
  const cnt = { ginkgo: 0, maple: 0 }; defs.forEach((d, i) => { d.id = i; d.i = cnt[d.kind]++; d.s = r.r(0.115, 0.165); d.c = v3.mul(r.pick(d.kind === 'ginkgo' ? GOLD : REDC), 1 + r.s(0.06)); d.r = r.f(); }); const order = defs.filter((d) => d.mode === 0); order.forEach((d, i) => { d.T = ((i * 0.618034) % 1) * LIFE; });
  const set = { ginkgo: new Leaves(ctx, 'ginkgo', cnt.ginkgo, flyM.ginkgo, 1), maple: new Leaves(ctx, 'maple', cnt.maple, flyM.maple, 1) }; for (const d of defs) { set[d.kind].color(d.i, d.c, d.r); d.key = null; d.P = null; d.state = -1; }
  const gaps = []; { const q = new Rng(5); for (let i = 0; i < 900 && gaps.length < 40; i++) { const a = q.r(TAU), e = 3.2 * Math.sqrt(q.f()), x = POND.x + Math.cos(a) * e, z = POND.z + Math.sin(a) * e; if (inWater(x, z, 0.35) && ctx.floaters.every((f) => Math.hypot(f.x - x, f.z - z) > f.R + 0.09) && gaps.every((g) => Math.hypot(g[0] - x, g[1] - z) > 0.35)) gaps.push([x, z]); } }
  const PER = 78; ctx.pondHits = [];
  ctx.anim.push((t, env) => {
    const epoch = env.mode === 'live' ? 0 : 1; if (ctx._leafEpoch !== epoch) { ctx._leafEpoch = epoch; for (const d of defs) d.key = null; }
    const hits = [];
    for (const d of defs) {
      const S = set[d.kind]; let key, t0, life, seed;
      if (d.mode === 0) { const k = Math.floor((t - d.T) / LIFE); t0 = d.T + k * LIFE; life = LIFE; key = k; seed = d.id * 7919 + (k + 50) * 104729; if (k < 0 && d.r > 0.42) { S.hide(d.i); continue; } }
      else if (d.mode === 1 || d.mode === 3) { // 叶雨：最近一阵吹到这棵树的风
        let g = null, q = null, p0 = null; for (let i = env.gusts.length - 1; i >= 0; i--) { const [s, a] = env.gusts[i]; if (t < s) continue; q = new Rng((d.id * 31 + Math.round(s * 10) * 7) >>> 0); p0 = d.mode === 3 ? rim(q) : from(d.kind, q); const rel = s + ((p0[0] - 11) * WIND[0] + (p0[2] - 11) * WIND[1]) / 6.5 + (d.mode === 3 ? 0.2 + 3.3 * Math.pow(q.f(), 1.1) : 0.35 + 3.6 * Math.pow(q.f(), 1.15)); if (t < rel || q.f() > a) continue; g = [rel, Math.round(s * 10)]; break; }
        if (!g) { S.hide(d.i); continue; } t0 = g[0]; key = g[1]; life = 30 + 14 * d.r; seed = d.id * 31 + g[1] * 7; if (t > t0 + life) { S.hide(d.i); continue; }
      } else { const T = ((d.k + 0.5) / 26) * PER, k = Math.floor((t - T) / PER); t0 = T + k * PER; life = PER; key = k; seed = d.id * 577 + (k + 9) * 3571; }
      if (d.key !== key) { d.key = key; d.state = -1; d.P = null; const q = new Rng(seed >>> 0 || 1);
        if (d.mode === 2) { const g = gaps[Math.floor(q.f() * gaps.length)] || [POND.x, POND.z]; const s2 = q.f() * 1e6, y0 = q.r(4.6, 6.0); let P = plan(env, top, d.kind, new Rng(s2 | 0), [g[0], y0, g[1]], t0, { floats: ctx.floaters }); const probe = (px, pz) => plan(env, top, d.kind, new Rng(s2 | 0), [px, y0, pz], t0, { floats: ctx.floaters, y1: WY }); let px = g[0], pz = g[1]; for (let i = 0; i < 3; i++) { if (!P) { px += (g[0] - px) * 0.2 + 0.4; pz += 0.2; P = probe(px, pz); continue; } px += g[0] - P.x1; pz += g[1] - P.z1; P = probe(px, pz); } d.P = P; }
        else for (let i = 0; i < 6 && !d.P; i++) { const g = d.mode === 3 ? rim : (q) => from(d.kind, q), p0 = d.mode && i === 0 ? g(new Rng((d.id * 31 + key * 7) >>> 0)) : g(q); d.P = plan(env, top, d.kind, q, p0, t0, d.mode === 3 ? { fast: 1.12, gust: 0.95, drift: 0.10, dir: sweep(d), lift: q.r(0.15, 0.85), floats: ctx.floaters } : d.mode === 1 ? { fast: 1.25, gust: 1.15, drift: 0.15, floats: ctx.floaters } : { floats: ctx.floaters }); } }
      const P = d.P; if (!P) { S.hide(d.i); continue; } const u = t - t0, end = smooth(life, life - 2.5, u), s = d.s * end;
      if (u < P.dur) { const [x, z] = P.xz(u); S.put(d.i, x, Math.max(P.y(u), P.y1), z, s * smooth(0, d.mode === 2 ? 1.6 : 0.5, u) * (P.out ? smooth(0, 1.2, P.dur - u) : 1), u > P.dur - 0.35 ? nlerp(pose(P, u), P.q1, smooth(P.dur - 0.35, P.dur, u)) : pose(P, u), [0, 1, 0], (d.mode === 3 ? 1 : d.mode === 1 ? 0.8 : 0.45) * smooth(P.dur, P.dur - 0.8, u)); d.state = 0; }
      else if (P.out) S.hide(d.i);
      else if (P.pond) { const a = u - P.dur, [x, z] = afloat(P, a), b = 0.010 * Math.sin(t * 1.1 + P.ph); S.put(d.i, x, P.y1 + b, z, s, P.q1, [0, 1, 0]); d.state = 2; if (a < 9) hits.push({ x: P.x1, z: P.z1, X: x, Z: z, a, id: d.id * 16 + (key & 15), own: d.mode === 2 ? d.k : -1 }); }
      else if (d.state !== 1 || end < 1) { S.put(d.i, P.x1, P.y1 + 0.012 + d.r * 0.015, P.z1, s, P.q1, P.n); d.state = end < 1 ? -1 : 1; }
    }
    set.ginkgo.done(); set.maple.done(); hits.sort((a, b) => a.a - b.a); ctx.pondHits = hits;
  });
  streamLeaves(ctx, r); pondLeaves(ctx, gaps);
}
// ---- 涟漪：落叶为主，其余由动物补充。要在动物之后登记，每一帧都用当帧的数据 ----
export function buildRipples(ctx) {
  ctx.anim.push((t) => { const R = U.uRipple.value, X = (ctx.moreRipples || []).slice(0, 4), L = ctx.pondHits.filter((h) => h.a < 5).slice(0, 10 - X.length); let i = 0; for (const h of X) R[i++].set(h[0], h[1], h[2], h[3]); for (const h of L) R[i++].set(h.x, h.z, h.a, 1); for (; i < 10; i++) R[i].set(0, 0, 0, 0); void t; });
}
// ---- 溪水带走的叶子：绕过石头、漂过桥下，流进池里 ----
function streamLeaves(ctx, r) {
  const n = 11, kinds = Array.from({ length: n }, (_, i) => (i % 3 ? 'maple' : 'ginkgo')), S = { ginkgo: new Leaves(ctx, 'ginkgo', 4, leafMat({ flex: 0, flutter: 0, line: 0.6, puff: 0.6 })), maple: new Leaves(ctx, 'maple', 8, leafMat({ flex: 0, flutter: 0, line: 0.6, puff: 0.6 })) }, c = { ginkgo: 0, maple: 0 }, L = kinds.map((k, i) => { const o = { k, i: c[k]++, ph: i / n, w: r.r(TAU), s: r.r(0.12, 0.16), e: r.r(0.25, 0.75), v: r.s(0.35) }; S[k].color(o.i, i === 1 ? hex('#e4482b') : r.pick(k === 'ginkgo' ? GOLD : REDC), r.f()); return o; }); void STREAM;
  // 第 s 段路程（0–1 在溪里，1–1.42 漂进池中）对应的位置
  const way = (o, s) => { if (s < 1) { const a = ctx.streamAt(Math.max(0.03, s)), q = a.w * 0.55 * Math.sin(s * 11 + o.w) * o.e; return [a.x - a.dz * q, a.y + 0.016, a.z + a.dx * q]; } const a = ctx.streamAt(1), k = (s - 1) / 0.42, e = 1 - Math.pow(1 - k, 2); return [lerp(a.x, POND.x + 0.55 + o.v * 2.2, e) + 0.10 * Math.sin(k * 6 + o.w) * k, lerp(a.y, WY, smooth(0, 0.18, k)) + 0.014, lerp(a.z, 8.35 + o.v, e)]; }; ctx.leadWay = (s) => way(L[1], s);
  ctx.anim.push((t, env) => { const lead = env.mode !== 'live' ? ctx.tourLeaf : null; const on = lead && t >= lead.t0 && t < lead.t1, hs = on ? lead.at(t) : -9; for (const o of L) { const own = on && o === L[1], f = own ? clamp(hs / 1.42, 0, 0.93) : mod(t / 34 + o.ph, 1), s = f * 1.42; const [x, y, z] = way(o, s), a = o.w + t * 0.25 * (o.v > 0 ? 1 : -1) + Math.sin(s * 9 + o.w) * 0.8; S[o.k].put(o.i, x, y, z, (own ? 0.17 : on ? o.s * smooth(0.10, 0.22, Math.abs(s - hs)) : o.s) * smooth(0, 0.03, f) * smooth(1, 0.94, f), orient([Math.cos(a), 0, Math.sin(a)], [0.08 * Math.sin(t * 2 + o.w), 1, 0.08 * Math.cos(t * 1.7 + o.w)]), [0, 1, 0]); } S.ginkgo.done(); S.maple.done(); });
}
// ---- 一直漂在池面与水盆里的叶子 ----
function pondLeaves(ctx, gaps) {
  const r = new Rng(91), n = Math.min(24, gaps.length), S = { ginkgo: new Leaves(ctx, 'ginkgo', n, leafMat({ flex: 0, flutter: 0, line: 0.6, puff: 0.6 }), 0), maple: new Leaves(ctx, 'maple', n, leafMat({ flex: 0, flutter: 0, line: 0.6, puff: 0.6 }), 0) }, L = gaps.slice(0, n).map(([x, z], i) => { const k = r.chance(0.4) ? 'ginkgo' : 'maple'; S[k].color(i, r.pick(k === 'ginkgo' ? GOLD : REDC), r.f()); return { k, i, x: x + r.s(0.08), z: z + r.s(0.08), s: r.r(0.12, 0.165), ph: r.r(TAU), ry: r.r(TAU) }; });
  if (ctx.vat) for (let i = 0; i < 3; i++) { const a = r.r(TAU), q = r.r(0.12, 0.33), k = 'maple', j = n - 1 - i; if (L[j]) { L[j].k = k; S.ginkgo.hide(j); S[k].color(j, r.pick(REDC), r.f()); L[j].x = ctx.vat[0] + Math.cos(a) * q; L[j].z = ctx.vat[2] + Math.sin(a) * q; L[j].y = ctx.vat[1] + 0.016; L[j].s = 0.11; } }
  ctx.anim.push((t, env) => { const g = env.gustAt(POND.x, POND.z); for (const o of L) { const k = o.y ? 0.35 : 1, x = o.x + k * (0.06 * Math.sin(t * 0.11 + o.ph) - 0.05 * g), z = o.z + k * (0.06 * Math.cos(t * 0.093 + o.ph * 1.6) - 0.03 * g), a = o.ry + 0.4 * Math.sin(t * 0.06 + o.ph); S[o.k].put(o.i, x, (o.y ?? WY + 0.014) + 0.008 * Math.sin(t * 1.0 + o.ph), z, o.s, orient([Math.cos(a), 0, Math.sin(a)], [0.05 * Math.sin(t + o.ph), 1, 0.05 * Math.cos(t * 0.9 + o.ph)]), [0, 1, 0]); } S.ginkgo.done(); S.maple.done(); });
}
