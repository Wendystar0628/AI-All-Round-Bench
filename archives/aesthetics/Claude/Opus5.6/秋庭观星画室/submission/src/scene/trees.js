// 树：枝干用管状曲线，叶子是真实叶形的小片（银杏扇叶、枫叶、松针……）成团生长
import { THREE, leafMat } from '../core/materials.js';
import { PAT, Batch } from '../core/geo.js';
import { Rng, TAU, v3, hex, lerp, clamp, smooth, spline, mix3 } from '../core/util.js';
import { H, TERR, TX, TZ, inTerr } from './layout.js';

// ---- 叶形（根部在原点，朝 +y 长，法线 +z）----
function leafGeo(pts, center, bend = 0.12, tris = null) {
  const P = [center, ...pts], I = []; if (tris) I.push(...tris); else for (let i = 1; i < pts.length; i++) I.push(0, i, i + 1);
  const pos = [], uv = [], nor = [];
  for (const [x, y] of P) { pos.push(x, y, -bend * (x * x + (y - 0.5) * (y - 0.5))); uv.push(x, y); const n = v3.norm([2 * bend * x, 2 * bend * (y - 0.5), 1]); nor.push(...n); }
  return { pos, uv, nor, I };
}
export const SHAPES = {
  ginkgo: () => { const p = [[0.02, 0]]; const n = 9; for (let i = 0; i <= n; i++) { const a = lerp(-1.12, 1.12, i / n), k = 1 - 0.16 * Math.exp(-(a * a) / 0.02) - 0.05 * (i % 2); p.push([Math.sin(a) * 0.72 * k, 0.24 + Math.cos(a) * 0.72 * k]); } p.push([-0.02, 0]); return leafGeo(p.reverse(), [0, 0.22], 0.22); },
  maple: () => { const T = [[-2.35, 0.40], [-1.45, 0.70], [-0.72, 0.92], [0, 1.02], [0.72, 0.92], [1.45, 0.70], [2.35, 0.40]], p = [[0, 0.20]]; T.forEach(([a, r], i) => { p.push([Math.sin(a) * r * 0.62, 0.40 + Math.cos(a) * r * 0.62]); if (i < 6) { const b = (a + T[i + 1][0]) / 2; p.push([Math.sin(b) * 0.24, 0.40 + Math.cos(b) * 0.24]); } }); p.push([0, 0.20]); return leafGeo(p, [0, 0.40], 0.25); },
  oval: () => leafGeo([[0, 0], [0.24, 0.26], [0.27, 0.55], [0.14, 0.85], [0, 1], [-0.14, 0.85], [-0.27, 0.55], [-0.24, 0.26], [0, 0]], [0, 0.5], 0.3),
  bamboo: () => { const pos = [], uv = [], nor = [], I = []; for (const [a, l, z] of [[-0.75, 0.85, 0.05], [-0.25, 1.05, -0.06], [0.2, 1.0, 0.08], [0.7, 0.8, -0.03]]) { const b = pos.length / 3, c = Math.cos(a), s = Math.sin(a); for (const [x, y] of [[0, 0], [0.075, l * 0.35], [0, l], [-0.075, l * 0.35]]) { pos.push(x * c + y * s, -x * s + y * c, z * y - 0.18 * y * y); uv.push(x, y); nor.push(...v3.norm([0.4 * a, 0.2, 1])); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); } return { pos, uv, nor, I }; },
  pine: () => { const pos = [], uv = [], nor = [], I = [], r = new Rng(3); for (let i = 0; i < 22; i++) { const a = i * 2.399, f = 0.25 + 1.05 * Math.sqrt((i + 0.5) / 22), d = [Math.sin(f) * Math.cos(a), Math.cos(f), Math.sin(f) * Math.sin(a)], s = v3.norm(v3.cross(d, [0.3, 0.2, 1])), l = r.r(0.8, 1.05), b = pos.length / 3; pos.push(...v3.mul(s, 0.020), ...v3.mul(s, -0.020), ...v3.add(v3.mul(d, l), v3.mul(s, 0.006)), ...v3.add(v3.mul(d, l), v3.mul(s, -0.006))); for (let k = 0; k < 4; k++) { uv.push(0.5, k); nor.push(...v3.norm([d[0], d[1] + 0.4, d[2]])); } I.push(b, b + 1, b + 3, b, b + 3, b + 2); } return { pos, uv, nor, I }; },
  cedar: () => { const pos = [], uv = [], nor = [], I = []; for (let i = 0; i < 9; i++) { const t = i / 8, y = t * 0.95, w = (1 - t) * 0.42 + 0.07, sgn = i % 2 ? 1 : -1, b = pos.length / 3; for (const [x, dy] of [[0, -0.09], [0, 0.10], [sgn * w, 0.20 - 0.05 * t]]) { pos.push(x, y + dy, -0.45 * y * y - 0.25 * x * x + 0.03 * sgn); uv.push(0.5, y); nor.push(0, 0.35, 0.94); } I.push(b, b + 1, b + 2); } return { pos, uv, nor, I }; },
};
export function instanced(ctx, shape, mat, L, o = {}) {
  const s = typeof shape === 'string' ? SHAPES[shape]() : shape, g = new THREE.InstancedBufferGeometry(), n = L.length;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(s.nor), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(s.uv), 2)); g.setIndex(s.I);
  const A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 4), D = new Float32Array(n * 4);
  L.forEach((l, i) => { A.set([l.p[0], l.p[1], l.p[2], l.s], i * 4); B.set(l.q, i * 4); C.set([l.c[0], l.c[1], l.c[2], l.r], i * 4); D.set([l.n[0], l.n[1], l.n[2], l.f ?? 0.05], i * 4); });
  for (const [k, a] of [['iA', A], ['iB', B], ['iC', C], ['iD', D]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = n; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.reflect = o.reflect ?? 3; m.userData.solid = o.cast !== false; if (o.cast === false) m.userData.depth = false;
  ctx.scene.add(m); return m;
}
// 由叶尖方向 y 与法线 z 求四元数
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
export function orient(y, z) {
  _y.set(...y).normalize(); _z.set(...z); _x.crossVectors(_y, _z).normalize(); _z.crossVectors(_x, _y); _m.makeBasis(_x, _y, _z); _q.setFromRotationMatrix(_m); return [_q.x, _q.y, _q.z, _q.w];
}
// 在一组椭球团的外壳上长叶
export function puffLeaves(P, n, o) {
  const r = new Rng(o.seed), out = [], W = P.map((p) => p.r[0] * p.r[1] + p.r[1] * p.r[2] + p.r[0] * p.r[2]), tot = W.reduce((a, b) => a + b, 0), cols = o.colors.map(hex);
  const mid = o.center || P.reduce((a, p) => v3.add(a, v3.mul(p.c, 1 / P.length)), [0, 0, 0]);
  let guard = 0;
  while (out.length < n && guard++ < n * 6) {
    let w = r.r(tot), k = 0; while ((w -= W[k]) > 0 && k < P.length - 1) k++;
    const p = P[k]; let d = v3.norm([r.g(), r.g() + (o.up ?? 0.12), r.g()]); if (o.top && d[1] < o.top && r.chance(0.8)) d[1] = Math.abs(d[1]);
    const e = r.r(o.in ?? 0.74, 1.06), pos = [p.c[0] + d[0] * p.r[0] * e, p.c[1] + d[1] * p.r[1] * e, p.c[2] + d[2] * p.r[2] * e];
    let bury = false; for (const q of P) if (q !== p) { const u = (pos[0] - q.c[0]) / q.r[0], v = (pos[1] - q.c[1]) / q.r[1], t = (pos[2] - q.c[2]) / q.r[2]; if (u * u + v * v + t * t < 0.5) { bury = true; break; } }
    if (bury && r.chance(0.9)) continue; if (o.keep && !o.keep(pos)) continue;
    let N = v3.norm([d[0] / p.r[0], d[1] / p.r[1], d[2] / p.r[2]]); const g = v3.norm(v3.sub(pos, mid)); N = v3.norm(v3.add(v3.mul(N, 0.62), v3.mul(g, 0.38)));
    const tip = v3.norm([d[0] * 0.8 + r.s(0.7), (o.droop ?? -0.7) + r.s(0.5), d[2] * 0.8 + r.s(0.7)]), nn = v3.norm([N[0] + r.s(o.mess ?? 0.6), N[1] + r.s(o.mess ?? 0.6) + 0.1, N[2] + r.s(o.mess ?? 0.6)]);
    const inner = clamp((1.0 - e) * 2.4), hgt = clamp((pos[1] - (o.y0 ?? 0)) / ((o.y1 ?? 10) - (o.y0 ?? 0)));
    let c = cols[clamp(Math.floor(r.f() * cols.length * 0.72 + hgt * cols.length * 0.42 - inner * 1.2 + (p.k || 0)), 0, cols.length - 1)]; c = v3.mul(c, 1 + r.s(0.05) - inner * 0.16);
    out.push({ p: pos, s: (o.size * r.r(0.78, 1.25)), q: orient(tip, nn), c, r: r.f(), n: N, f: (o.flex ?? 0.10) * (0.5 + hgt * 0.8) });
  }
  return out;
}
function core(b, P, color, k = 0.76, line = 0.0) { P.forEach((p, i) => { b.mat(PAT.petal, color, { line, jit: 0.08 }); b.rock(p.c[0], p.c[1], p.c[2], p.r[0] * k, p.r[1] * k, p.r[2] * k, i + 5, { rough: 0.3, cuts: 0, detail: 2 }); }); }

// ---- 银杏：全场最高点，树根盘在石垣转角 ----
function ginkgo(ctx) {
  const b = ctx.batch('trees'), X = -0.6, Z = -5.6, r = new Rng(21);
  b.mat(PAT.bark, '#8b7261', { par: 0.35, line: 1, jit: 0.02 });
  const trunk = [[X, 2.75, Z], [X + 0.03, 3.3, Z], [X + 0.12, 4.2, Z + 0.05], [X + 0.05, 5.3, Z + 0.02], [X - 0.08, 6.4, Z - 0.05], [X + 0.02, 7.6, Z], [X + 0.1, 8.9, Z - 0.05], [X, 10.2, Z]];
  b.spl(trunk, 46, (t) => 0.66 * Math.pow(1 - t, 0.72) + 0.05 + 0.42 * Math.exp(-t * 17), 26, { wave: (t, a) => 1 + (0.10 * Math.sin(a * 7 + t * 3) + 0.07 * Math.sin(a * 11 - 1)) * (0.45 + Math.exp(-t * 9)) });
  // 气根（银杏的乳柱）
  for (const [a, y, l] of [[0.9, 5.2, 0.5], [1.7, 5.5, 0.7], [2.6, 5.0, 0.35], [-0.4, 5.6, 0.45]]) b.spl([[X + Math.cos(a) * 0.38, y, Z + Math.sin(a) * 0.38], [X + Math.cos(a) * 0.56, y - 0.12, Z + Math.sin(a) * 0.56], [X + Math.cos(a) * 0.58, y - l, Z + Math.sin(a) * 0.58]], 10, (t) => 0.09 * (1 - t * 0.75), 7);
  const P = [], limb = (from, to, rad, up) => { const m = v3.lerp(from, to, 0.5); m[1] += up; b.spl([from, m, to], 16, (t) => rad * (1 - t * 0.82), 9); return to; };
  const puff = (x, y, z, s, k = 0) => P.push({ c: [x, y, z], r: [s * r.r(0.96, 1.14), s * r.r(0.50, 0.62), s * r.r(0.96, 1.14)], k });
  // 斜上举的枝，每枝托两三片叶云；枝与枝之间留出能透光的空隙
  const tiers = [[5.30, 3.15, 6, 1.00], [6.25, 3.25, 7, 0.98], [7.25, 2.95, 7, 0.92], [8.20, 2.40, 6, 0.86], [9.10, 1.75, 5, 0.76], [9.90, 1.05, 3, 0.66]];
  tiers.forEach(([y, R, n, s], ti) => { for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + ti * 0.83 + r.s(0.20), rr = R * r.r(0.80, 1.02), x = X + Math.cos(a) * rr, z = Z + Math.sin(a) * rr * 0.97, yy = y + r.s(0.26) + 0.40;
    limb([X + Math.cos(a) * 0.12, y - 1.05, Z + Math.sin(a) * 0.12], [x, yy - 0.08, z], 0.165 - ti * 0.020, -0.10);
    puff(x, yy, z, s * r.r(0.82, 1.06)); puff(X + Math.cos(a + 0.10) * rr * 0.58, yy + r.r(0.10, 0.34), Z + Math.sin(a + 0.10) * rr * 0.58, s * r.r(0.66, 0.84));
    if (r.chance(0.55)) puff(X + Math.cos(a - 0.30) * rr * 0.90, yy - r.r(0.30, 0.52), Z + Math.sin(a - 0.30) * rr * 0.90, s * 0.52, -0.6);
  } });
  puff(X, 10.62, Z, 0.56, 0.6); puff(X + 0.1, 9.75, Z, 0.70, 0.3);
  const in1 = (p) => Math.abs(p[0] - X) < 3.95 && Math.abs(p[2] - Z) < 3.95;
  core(b, P, '#a9701f', 0.52);
  const L = puffLeaves(P, 30000, { seed: 4, size: 0.185, colors: ['#c9821f', '#dc9c22', '#eab22a', '#f4c534', '#fad64e', '#e9d055'], y0: 5, y1: 11, center: [X, 7.4, Z], droop: -0.55, keep: in1, flex: 0.13 });
  instanced(ctx, 'ginkgo', leafMat({ line: 0.45, cast: 0.62, dark: [0.74, 0.56, 0.52], high: [1.10, 1.08, 0.86] }), L);
  ctx.ginkgo = { P, X, Z };

  // 盘在石垣上的根
  b.mat(PAT.bark, '#8d7362', { par: 0.55, line: 1, jit: 0.03 });
  const surf = (x, z) => H(x, z);
  const roots = [[1.20, 2.6, 0.19], [0.72, 2.7, 0.17], [1.72, 2.6, 0.20], [2.25, 2.7, 0.18], [2.75, 2.5, 0.18], [3.35, 2.6, 0.17], [0.15, 2.6, 0.15], [-0.5, 2.3, 0.15], [-1.2, 2.0, 0.14], [3.95, 2.0, 0.15], [1.46, 2.2, 0.12], [2.02, 2.2, 0.13], [0.95, 2.0, 0.11], [3.05, 1.9, 0.11]];
  for (const [a0, len, rad] of roots) {
    let a = a0, x = X + Math.cos(a) * 0.62, z = Z + Math.sin(a) * 0.62, left = len, mode = 0, wob = r.r(6), y = 0;
    const p = [[X + Math.cos(a0) * 0.28, 3.70, Z + Math.sin(a0) * 0.28], [X + Math.cos(a0) * 0.46, 3.34, Z + Math.sin(a0) * 0.46], [x, H(x, z) + 0.10, z]];
    for (let i = 0; i < 30 && left > 0; i++) {
      const st = 0.20; left -= mode ? st * 0.7 : st; wob += 0.55;
      if (!mode) {
        a += r.s(0.26); x += Math.cos(a) * st; z += Math.sin(a) * st; y = H(clamp(x, TX + 0.01, 12), Math.min(z, TZ - 0.01)) + rad * 0.12;
        if (z > TZ - 0.02) { p.push([x, TERR + 0.13, TZ + 0.06], [x + Math.cos(a) * 0.05, TERR + 0.03, TZ + 0.27]); mode = 1; y = TERR - 0.10; z = TZ + 0.33; continue; }
        if (x < TX + 0.02) { p.push([TX - 0.06, TERR + 0.13, z], [TX - 0.27, TERR + 0.03, z]); mode = 2; y = TERR - 0.10; x = TX - 0.33; continue; }
      } else {
        y -= st * 0.92; const d = Math.sin(wob) * 0.085 + r.s(0.03), out = 0.31 - Math.max(0, y) * 0.045;
        if (mode === 1) { x += d; z = TZ + out; } else { z += d; x = TX - out; }
        if (y < 0.14) { const e = r.s(0.35); if (mode === 1) p.push([x, 0.06, z + 0.05], [x + e * 0.5, 0.02, z + 0.28], [x + e, -0.08, z + 0.62]); else p.push([x - 0.05, 0.06, z], [x - 0.28, 0.02, z + e * 0.5], [x - 0.55, -0.08, z + e]); break; }
      }
      p.push([x, y, z]);
    }
    b.spl(p, p.length * 4, (t) => rad * Math.pow(1.02 - t, 0.62) + 0.016, 9, { wave: (t, q) => 1 + 0.12 * Math.sin(q * 3 + t * 11) + 0.05 * Math.sin(q * 5 - t * 23) });
    for (let c = 0; c < 2; c++) if (p.length > 8) { const k = r.int(4, p.length - 3), q = p[k], u = r.s(0.5), v = q[1] < TERR - 0.05; b.spl(v ? [q, [q[0] + u * 0.35, q[1] - 0.22, q[2] + 0.02], [q[0] + u * 0.6, Math.max(q[1] - 0.62, 0.0), q[2] + 0.02]] : [q, [q[0] + 0.22 * Math.cos(a + u * 2), q[1], q[2] + 0.22 * Math.sin(a + u * 2)], [q[0] + 0.50 * Math.cos(a + u * 2.6), q[1] - 0.08, Math.min(q[2] + 0.50 * Math.sin(a + u * 2.6), TZ - 0.05)]], 12, (t) => rad * 0.42 * (1 - t) + 0.010, 6, { wave: (t, w) => 1 + 0.1 * Math.sin(w * 3 + t * 8) }); }
  }
  // 从石缝里钻出来的细根
  for (let i = 0; i < 9; i++) { const x = r.r(-2.0, 1.8), y = r.r(0.8, 2.3); b.spl([[x, y, TZ + 0.02], [x + r.s(0.1), y - 0.08, TZ + 0.28], [x + r.s(0.25), y - 0.42, TZ + 0.34], [x + r.s(0.35), y - 0.85, TZ + 0.38]], 12, (t) => 0.045 * (1 - t) + 0.008, 5); }
}

// ---- 枫：一层层水平展开的叶盘 ----
export function maple(ctx, o) {
  const b = ctx.batch('trees'), r = new Rng(o.seed), [X, Z] = o.at, Y = H(clamp(X, -11.9, 11.9), clamp(Z, -11.9, 11.9)) - 0.05, h = o.h, lean = o.lean || [0, 0];
  b.mat(PAT.bark, '#6d5149', { par: 0.3, line: 1 });
  const top = [X + lean[0], Y + h * 0.80, Z + lean[1]], P = [];
  b.spl([[X, Y, Z], [X + lean[0] * 0.15 + 0.05, Y + h * 0.22, Z + lean[1] * 0.15], [X + lean[0] * 0.55 - 0.05, Y + h * 0.48, Z + lean[1] * 0.55], top], 22, (t) => 0.115 * (h / 3.4) * (1 - t * 0.78) + 0.09 * Math.exp(-t * 20), 10, { wave: (t, a) => 1 + 0.10 * Math.sin(a * 5) });
  for (let i = 0; i < 3; i++) { const a = r.r(TAU); b.spl([[X + Math.cos(a) * 0.05, Y + 0.15, Z + Math.sin(a) * 0.05], [X + Math.cos(a) * 0.25, Y + 0.03, Z + Math.sin(a) * 0.25], [X + Math.cos(a) * 0.55, Y - 0.05, Z + Math.sin(a) * 0.55]], 8, (t) => 0.06 * (1 - t) + 0.01, 6); }
  const n = o.pads || 11;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), y = Y + h * lerp(0.46, 0.98, t) + r.s(0.06), a = i * 2.4 + r.s(0.3), R = o.w * 0.5 * (0.34 + 0.62 * Math.sin(Math.PI * (0.22 + t * 0.70))) * r.r(0.72, 1);
    const k = lerp(0.42, 0.98, t), bx = lerp(X, top[0], k), bz = lerp(Z, top[2], k), c = [bx + Math.cos(a) * R * 0.72, y, bz + Math.sin(a) * R * 0.72], s = o.w * r.r(0.17, 0.235);
    b.spl([[bx, Y + h * 0.80 * k, bz], [lerp(bx, c[0], 0.5), y - 0.06, lerp(bz, c[2], 0.5)], [c[0], y - 0.02, c[2]]], 9, (q) => 0.045 * (1 - q * 0.8), 6);
    P.push({ c, r: [s * 1.18, s * 0.36, s * 1.18], k: (t - 0.4) * 1.2 }); if (r.chance(0.65)) P.push({ c: [c[0] + r.s(s), y + r.r(0.05, 0.2), c[2] + r.s(s)], r: [s * 0.8, s * 0.28, s * 0.8], k: 0.5 });
  }
  core(b, P, o.core || '#8f2f22', 0.44);
  const L = puffLeaves(P, o.n || 3600, { seed: o.seed + 1, size: o.size || 0.135, colors: o.colors, y0: Y + h * 0.4, y1: Y + h, droop: -0.25, mess: 0.55, up: 0.25, in: 0.55, flex: 0.11 });
  (ctx.mapleLeaves ||= []).push(...L); (ctx.mapleTrees ||= []).push({ P, at: [X, Y, Z], h });
}
export const REDS = { deep: ['#8e1f22', '#a92823', '#c23524', '#d44a2a', '#e06a35'], red: ['#a82a20', '#c63a22', '#dc5026', '#ea6d2e', '#f28f3e'], orange: ['#b8481d', '#d5621f', '#e97f28', '#f39c37', '#f8bb52'] };

// ---- 松：横斜的干，云片般的针叶 ----
function pine(ctx) {
  const b = ctx.batch('trees'), r = new Rng(77), Y = H(-4.05, 6.0) - 0.05;
  b.mat(PAT.bark, '#7a5444', { par: 0.25, line: 1 });
  const main = spline([[-4.10, Y, 6.02], [-4.22, Y + 0.45, 6.12], [-3.92, Y + 0.95, 6.35], [-3.52, Y + 1.35, 6.62], [-3.40, Y + 1.80, 6.80], [-2.95, Y + 2.10, 7.10], [-2.25, Y + 2.14, 7.52], [-1.55, Y + 2.02, 7.95], [-0.85, Y + 2.06, 8.30]], 60);
  b.tube(main, (t) => 0.165 * (1 - t * 0.80) + 0.10 * Math.exp(-t * 16), 11, { wave: (t, a) => 1 + 0.12 * Math.sin(a * 4 + t * 22) + 0.06 * Math.sin(a * 9) });
  const P = [], pad = (x, y, z, s, k = 0) => { for (let i = 0; i < 4; i++) P.push({ c: [x + r.s(s * 0.62), y + r.r(0, 0.08), z + r.s(s * 0.52)], r: [s * 0.62, s * 0.20, s * 0.55], k }); };
  const arm = (t, to, rad, s) => { const p = main[Math.round(t * 60)]; const m = v3.lerp(p, to, 0.5); m[1] += 0.10; m[0] += r.s(0.1); b.spl([p, m, to], 12, (q) => rad * (1 - q * 0.78), 7); pad(to[0], to[1] + 0.07, to[2], s); };
  arm(0.36, [-4.35, Y + 1.72, 6.05], 0.07, 0.72); arm(0.46, [-3.20, Y + 1.42, 7.35], 0.06, 0.62); arm(0.50, [-3.85, Y + 2.42, 6.35], 0.07, 0.78); arm(0.62, [-3.05, Y + 2.75, 6.60], 0.06, 0.74); arm(0.72, [-2.35, Y + 1.72, 8.05], 0.045, 0.55); arm(0.76, [-2.05, Y + 2.62, 7.25], 0.045, 0.62); arm(0.88, [-1.25, Y + 2.42, 7.75], 0.035, 0.50); pad(-0.72, Y + 2.14, 8.36, 0.50); pad(-1.55, Y + 2.10, 8.25, 0.40);
  core(b, P, '#33513a', 0.62);
  const L = puffLeaves(P, 2500, { seed: 5, size: 0.155, colors: ['#2f5538', '#3d683c', '#4f7c40', '#6b9147', '#8aa550'], y0: Y + 1, y1: Y + 3, droop: 0.9, mess: 0.5, up: 0.7, top: 0.05, in: 0.6, flex: 0.05 });
  instanced(ctx, 'pine', leafMat({ line: 0.25, cast: 0.8, puff: 0.8, dark: [0.52, 0.62, 0.86], high: [1.22, 1.14, 0.80] }), L);
}

// ---- 竹林与杉林：只沿后缘一排 ----
function bamboo(ctx) {
  const b = ctx.batch('trees'), r = new Rng(41), L = [], cols = ['#5d7d3a', '#74913f', '#8fa548', '#a9b553', '#c3bf5e'].map(hex);
  for (let i = 0; i < 46; i++) {
    const x = lerp(-11.75, -3.7, (i + r.r(0.1, 0.9)) / 46), z = r.r(-11.75, -9.75), h = r.r(5.6, 7.6), rad = r.r(0.036, 0.055), dx = r.s(0.6), dz = r.s(0.35) + 0.2, y0 = 0, n = Math.round(h / 0.36);
    const at = (t) => [x + dx * t * t, y0 + h * t - 0.35 * t * t * t, z + dz * t * t];
    b.mat(PAT.plain, r.pick(['#8fa852', '#9db35c', '#7f9c4c', '#b0b565']), { par: 0.55, line: 0.9 }); b.sway(0.10, r.f(), (px, py) => clamp(py / 7) ** 2);
    b.one(() => { for (let k = 0; k < n; k++) { const p = at(k / n), q = at((k + 1) / n), rr = rad * (1 - 0.5 * k / n); b.rod(p, v3.lerp(p, q, 0.965), rr, rr * 0.985, 8, false); b.rod(v3.lerp(p, q, 0.965), q, rr * 1.12, rr * 1.12, 8, false); } });
    b.sway(0);
    for (let k = Math.floor(n * 0.42); k < n; k++) {
      const p = at((k + 0.98) / n), t = k / n; for (let j = 0; j < 2; j++) {
        const a = r.r(TAU), l = r.r(0.35, 0.85) * (1.2 - t * 0.5), e = [p[0] + Math.cos(a) * l, p[1] + l * 0.38, p[2] + Math.sin(a) * l];
        b.mat(PAT.plain, '#8ea04e', { par: 0.2, line: 0.3 }); b.rod(p, e, 0.007, 0.004, 4, false);
        for (let m = 0; m < 5; m++) { const f = r.r(0.25, 1.05), q = v3.add(v3.lerp(p, e, f), [r.s(0.08), r.s(0.06), r.s(0.08)]), N = v3.norm([Math.cos(a) + r.s(0.5), 0.6 + r.s(0.3), Math.sin(a) + r.s(0.5)]); L.push({ p: q, s: r.r(0.20, 0.33), q: orient([Math.cos(a) + r.s(0.8), -0.75 + r.s(0.3), Math.sin(a) + r.s(0.8)], N), c: v3.mul(cols[clamp(Math.floor(r.f() * 3.4 + t * 1.9), 0, 4)], 1 + r.s(0.05)), r: r.f(), n: N, f: 0.16 * t }); }
      }
    }
  }
  instanced(ctx, 'bamboo', leafMat({ line: 0.3, cast: 0.55, puff: 0.5, dark: [0.58, 0.68, 0.80], high: [1.18, 1.12, 0.78] }), L);
}
function cedars(ctx) {
  const b = ctx.batch('trees'), r = new Rng(51), L = [], cols = ['#27463b', '#325845', '#40694a', '#54794f', '#6f8c56'].map(hex);
  const spots = [[-1.35, -11.45, 5.7], [0.15, -11.25, 6.6], [1.7, -11.5, 6.1], [3.2, -11.25, 6.9], [4.75, -11.5, 6.3], [6.2, -11.3, 7.0], [7.75, -11.5, 6.5], [9.25, -11.35, 6.8]];
  for (const [x, z, h] of spots) {
    const Y = TERR; b.mat(PAT.bark, '#80594a', { par: 0.1, line: 0.9 }); b.spl([[x, Y - 0.1, z], [x + 0.03, Y + h * 0.5, z], [x, Y + h, z]], 14, (t) => 0.17 * (1 - t * 0.92) + 0.06 * Math.exp(-t * 20), 9);
    const n = Math.round(h * 5.2);
    for (let i = 0; i < n; i++) {
      const t = i / n, y = Y + lerp(1.55, h, t), R = lerp(1.02, 0.08, Math.pow(t, 0.92)) * r.r(0.85, 1.1), m = Math.round(lerp(11, 4, t));
      for (let j = 0; j < m; j++) { const a = (j / m) * TAU + i * 1.3 + r.s(0.2), d = [Math.cos(a), 0, Math.sin(a)], q = R * r.r(0.42, 0.72), N = v3.norm([d[0], 0.42, d[2]]); L.push({ p: [x + d[0] * q, y + r.s(0.08), z + d[2] * q], s: R * r.r(0.55, 0.75) + 0.10, q: orient([d[0], -0.42 + r.s(0.2), d[2]], [d[0] * 0.45 + r.s(0.2), 1, d[2] * 0.45 + r.s(0.2)]), c: v3.mul(cols[clamp(Math.floor(r.f() * 3 + t * 2.4), 0, 4)], 1 + r.s(0.06)), r: r.f(), n: N, f: 0.05 * t }); }
    }
    b.mat(PAT.petal, '#24443a', { line: 0 }); b.save().T(x, Y + 1.45, z).lathe([[0.02, 0.10], [0.30, 0.75], [0.36, 1.10], [0.24, h * 0.42], [0.02, h - 1.7]], 9, { crease: -1 }).restore();
  }
  instanced(ctx, 'cedar', leafMat({ line: 0.3, cast: 0.7, puff: 0.7, dark: [0.60, 0.70, 0.92], high: [1.25, 1.12, 0.74] }), L);
}

// ---- 柿子树：叶落尽，枝头挂满果 ----
function persimmon(ctx) {
  const b = ctx.batch('trees'), r = new Rng(61), X = -3.15, Z = -9.0, tips = [];
  b.mat(PAT.bark, '#6b5a57', { par: 0.25, line: 1 });
  const grow = (p, d, len, rad, lv) => {
    const n = 5, pts = [p]; let q = p, e = d; for (let i = 0; i < n; i++) { e = v3.norm([e[0] + r.s(0.30), e[1] + r.s(0.16) + 0.05, e[2] + r.s(0.30)]); q = v3.mad(q, e, len / n); pts.push(q); if (lv >= 1 && i > 1) tips.push([q, lv]); }
    b.spl(pts, 14, (t) => rad * (1 - t * 0.55), lv > 1 ? 5 : 8);
    if (lv < 3) { const m = lv === 0 ? 5 : 3; for (let i = 0; i < m; i++) { const k = 2 + Math.floor((i / m) * 4), a = i * 2.4 + r.s(0.5), s = lv === 0 ? 0.95 : 0.8; grow(pts[Math.min(k, 5)], v3.norm([e[0] * 0.4 + Math.cos(a) * s, 0.55 + r.s(0.2), e[2] * 0.4 + Math.sin(a) * s]), len * r.r(0.52, 0.72), rad * 0.52, lv + 1); } }
  };
  grow([X, -0.05, Z], [0.06, 1, 0.05], 2.35, 0.15, 0);
  for (const [p] of tips) if (r.chance(0.42)) { const x = p[0] + r.s(0.03), y = p[1] - 0.05, z = p[2] + r.s(0.03), s = r.r(0.058, 0.078); persimmonFruit(b, x, y - s, z, s, r); }
}
export function persimmonFruit(b, x, y, z, s, r) {
  b.mat(PAT.fruit, r.pick(['#ee7a1f', '#f28a26', '#e56a1c', '#f59a33']), { par: 0.7, line: 0.9 });
  b.sph(x, y, z, s, s * 0.80, s, 12); b.mat(PAT.plain, '#6f7a3c', { par: 0.1, line: 0.6 }); b.save().T(x, y + s * 0.74, z); for (let i = 0; i < 4; i++) { b.save().RY(i * 1.571 + 0.4).T(s * 0.32, 0, 0).RZ(-0.25); b.box(0, 0, 0, s * 0.62, s * 0.05, s * 0.42); b.restore(); } b.rod([0, 0, 0], [0, s * 0.32, 0], s * 0.07, s * 0.05, 5); b.restore();
}

export function buildTrees(ctx) {
  ginkgo(ctx); pine(ctx); bamboo(ctx); cedars(ctx); persimmon(ctx);
  maple(ctx, { seed: 101, at: [-11.25, 10.9], h: 3.5, w: 3.0, lean: [0.15, 0.05], colors: REDS.orange, core: '#a84a1c', n: 4200 });
  maple(ctx, { seed: 102, at: [11.2, 11.0], h: 3.7, w: 3.1, lean: [-0.1, 0.0], colors: REDS.deep, core: '#7d2320', n: 4200 });
  maple(ctx, { seed: 103, at: [11.1, -1.7], h: 3.9, w: 3.0, lean: [-0.25, 0.3], colors: REDS.red, core: '#94301f', n: 4200 });
  maple(ctx, { seed: 104, at: [4.15, -9.6], h: 3.4, w: 2.7, lean: [-0.1, 0.2], colors: REDS.red, core: '#94301f', n: 3000 });
  maple(ctx, { seed: 105, at: [4.95, 0.1], h: 2.9, w: 2.2, lean: [-0.20, 0.35], colors: REDS.orange, core: '#a84a1c', n: 2200, pads: 9 });
  instanced(ctx, 'maple', leafMat({ line: 0.45, cast: 0.75, puff: 0.6, dark: [0.72, 0.42, 0.56], high: [1.14, 1.06, 0.86] }), ctx.mapleLeaves);
}
