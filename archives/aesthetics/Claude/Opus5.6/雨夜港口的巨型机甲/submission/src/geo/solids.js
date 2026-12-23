// 实体件：倒角多面体、车削件、管路、液压杆、格栅
import { add, mul, mad, dot, cross, norm, len, sub, mix3, mm, frameY, T, Rx, Ry, Rz, crv, DEG } from './math.js';
import { path } from './poly.js';
import { MAT } from './mesh.js';
import { plate, flatXY } from './plate.js';
import earcut from '../../vendor/earcut.js';

/** 任意闭合多面体 + 圆倒角。verts: [[x,y,z]], faces: [[i,j,k,...]] */
export function solid(K, verts, faces, b = 0.06, mat = MAT.GUN, o = {}) {
  const s = K[o.to || 'main'], M = K.M, tint = o.tint ?? 128, ex = (K.next() * 97) & 255;
  const c = mul(verts.reduce(add, [0, 0, 0]), 1 / verts.length), F = [];
  let el = 1e9; faces.forEach(f => f.forEach((a, i) => { el = Math.min(el, len(sub(verts[a], verts[f[(i + 1) % f.length]]))); }));
  b = Math.min(b, el * 0.32);
  faces.forEach((f0, fi) => {
    let f = f0.slice(), n = [0, 0, 0];
    for (let i = 0; i < f.length; i++) { const p = verts[f[i]], q = verts[f[(i + 1) % f.length]]; n = add(n, [(p[1] - q[1]) * (p[2] + q[2]), (p[2] - q[2]) * (p[0] + q[0]), (p[0] - q[0]) * (p[1] + q[1])]); }
    n = norm(n); const fc = mul(f.reduce((q, i) => add(q, verts[i]), [0, 0, 0]), 1 / f.length);
    if (dot(n, sub(fc, c)) < 0) { n = mul(n, -1); f.reverse(); }
    const m = o.mats?.[fi] ?? mat, idx = f.map((vi, i) => {
      const p = verts[vi], e1 = norm(sub(p, verts[f[(i + f.length - 1) % f.length]])), e2 = norm(sub(verts[f[(i + 1) % f.length]], p));
      const n1 = cross(n, e1), n2 = cross(n, e2), sn = dot(e2, n1); let d;
      if (Math.abs(sn) < 0.08) d = mul(norm(add(n1, n2)), b); else d = add(mul(e2, (b - b * dot(n2, n1)) / sn), mul(n2, b));
      return s.v(M, add(p, d), n, m, tint, 235, ex);
    });
    // 面内再收一圈，让磨边只出现在边缘
    const wd = o.wear ?? 0.14, inn = f.map((vi, i) => {
      const p = verts[vi], e1 = norm(sub(p, verts[f[(i + f.length - 1) % f.length]])), e2 = norm(sub(verts[f[(i + 1) % f.length]], p)), n1 = cross(n, e1), n2 = cross(n, e2), sn = dot(e2, n1), w = Math.min(b + wd, el * 0.42);
      return add(p, Math.abs(sn) < 0.08 ? mul(norm(add(n1, n2)), w) : add(mul(e2, (w - w * dot(n2, n1)) / sn), mul(n2, w)));
    });
    const ii = inn.map(p => s.v(M, p, n, m, tint, 0, ex));
    for (let i = 0; i < f.length; i++) { const k = (i + 1) % f.length; s.quad(idx[i], idx[k], ii[k], ii[i]); }
    if (f.length <= 4) for (let i = 1; i < f.length - 1; i++) s.tri(ii[0], ii[i], ii[i + 1]);
    else { const x = norm(sub(inn[1], inn[0])), y = cross(n, x), U = []; inn.forEach(p => U.push(dot(p, x), dot(p, y))); const t = earcut(U); for (let i = 0; i < t.length; i += 3) s.tri(ii[t[i]], ii[t[i + 1]], ii[t[i + 2]]); }
    F.push({ f, idx, n });
  });
  const em = new Map(), vm = verts.map(() => []);
  F.forEach((q, fi) => q.f.forEach((a, i) => {
    const b2 = q.f[(i + 1) % q.f.length], k = Math.min(a, b2) * 4096 + Math.max(a, b2), r = { a: q.idx[i], b: q.idx[(i + 1) % q.f.length], va: a };
    vm[a].push({ i: q.idx[i], n: q.n });
    if (em.has(k)) { const w = em.get(k); s.quad(w.a, w.b, w.va === r.va ? r.b : r.a, w.va === r.va ? r.a : r.b); } else em.set(k, r);
  }));
  vm.forEach((l, vi) => {
    if (l.length < 3) return; const av = norm(l.reduce((q, r) => add(q, r.n), [0, 0, 0]));
    let x = Math.abs(av[1]) < 0.9 ? cross(av, [0, 1, 0]) : cross(av, [1, 0, 0]); x = norm(x); const y = cross(av, x);
    const q = l.slice().sort((p, r) => Math.atan2(dot(p.n, y), dot(p.n, x)) - Math.atan2(dot(r.n, y), dot(r.n, x)));
    for (let i = 1; i < q.length - 1; i++) s.tri(q[0].i, q[i].i, q[i + 1].i);
  });
}
const BF = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
/** 中心 c、尺寸 s 的倒角盒；o.R 局部旋转 */
export function box(K, c, s, b = 0.05, mat = MAT.GUN, o = {}) {
  const [x, y, z] = [s[0] / 2, s[1] / 2, s[2] / 2], tx = o.taper ?? 1, tz = o.taperZ ?? tx;
  const v = [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z], [-x * tx, y, -z * tz], [x * tx, y, -z * tz], [x * tx, y, z * tz], [-x * tx, y, z * tz]];
  K.push(o.R ? mm(T(...c), o.R) : T(...c)); solid(K, v, BF, b, mat, o); K.pop();
}
/** 八点盒：底面 4 点 + 顶面 4 点（同序） */
export const hexa = (K, v, b, mat, o) => solid(K, v, BF, b, mat, o);
/** 两个同点数环之间的棱台 */
export function frustum(K, A, B, b = 0.06, mat = MAT.GUN, o = {}) {
  const n = A.length, f = [A.map((_, i) => i), B.map((_, i) => n + i)]; for (let i = 0; i < n; i++) f.push([i, (i + 1) % n, n + (i + 1) % n, n + i]);
  solid(K, [...A, ...B], f, b, mat, o);
}
/** 轮廓挤出（局部 xy 平面，z0→z1），带倒角 */
export function prism(K, ring, z0, z1, b = 0.05, mat = MAT.GUN, o = {}) {
  return plate(K, flatXY(0), ring, { h: z1, t: z1 - z0, b, bo: b, wear: 0.14, mat, under: true, underMat: mat, tol: 0.02, maxLen: 6, ...o });
}

/** 车削件。prof: [[r, y]...] 自下而上、轮廓外侧为正；自动给硬棱加小倒角 */
export function lathe(K, prof, o = {}) {
  const { seg = 32, mat = MAT.GUN, b = 0.035, a0 = 0, a1 = 360, crease = 28, tint = 128, to = 'main', smoothAll = false } = o, s = K[to], M = K.M, ex = (K.next() * 53) & 255;
  const P = [], push = (r, y, m) => P.push([Math.max(0, r), y, m]);
  const matAt = i => prof[i][2] ?? mat;
  for (let i = 0; i < prof.length; i++) {
    const p = prof[i]; if (i === 0 || i === prof.length - 1 || smoothAll) { push(p[0], p[1], matAt(i)); continue; }
    const a = prof[i - 1], c = prof[i + 1], d1 = [p[0] - a[0], p[1] - a[1]], d2 = [c[0] - p[0], c[1] - p[1]], l1 = Math.hypot(...d1), l2 = Math.hypot(...d2);
    const ca = (d1[0] * d2[0] + d1[1] * d2[1]) / (l1 * l2 || 1);
    if (ca > Math.cos(crease * DEG)) { push(p[0], p[1], matAt(i)); continue; }
    const q = Math.min(b, l1 * 0.35, l2 * 0.35); push(p[0] - d1[0] / l1 * q, p[1] - d1[1] / l1 * q, matAt(i - 1)); P[P.length - 1].e = 1; push(p[0] + d2[0] / l2 * q, p[1] + d2[1] / l2 * q, matAt(i)); P[P.length - 1].e = 2;
  }
  const segN = []; for (let i = 0; i < P.length - 1; i++) { const dr = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = Math.hypot(dr, dy) || 1; segN.push([dy / l, -dr / l]); }
  const nrm = P.map((p, i) => { // 倒角两端各取邻面法线；光滑点取平均
    if (p.e === 1) return segN[i - 1]; if (p.e === 2) return segN[Math.min(i, segN.length - 1)];
    const a = segN[i - 1] || segN[i], c = segN[i] || a; const x = a[0] + c[0], y = a[1] + c[1], l = Math.hypot(x, y) || 1; return [x / l, y / l];
  });
  const full = Math.abs(a1 - a0) >= 359.9, rows = [];
  for (let i = 0; i < P.length; i++) { const row = []; for (let k = 0; k <= seg; k++) { const t = (a0 + (a1 - a0) * k / seg) * DEG, c = Math.cos(t), q = Math.sin(t); row.push(s.v(M, [P[i][0] * q, P[i][1], P[i][0] * c], [nrm[i][0] * q, nrm[i][1], nrm[i][0] * c], P[i][2], tint, P[i].e ? 230 : 20, ex)); } rows.push(row); }
  for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < seg; k++) s.quad(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]);
  if (!full && o.caps !== false) for (const [k, sg] of [[0, -1], [seg, 1]]) { // 扇形端面
    const t = (a0 + (a1 - a0) * k / seg) * DEG, n = [Math.cos(t) * sg, 0, -Math.sin(t) * sg], U = [], id = []; P.forEach(p => { U.push(p[0], p[1]); id.push(s.v(M, [p[0] * Math.sin(t), p[1], p[0] * Math.cos(t)], n, p[2], tint, 60, ex)); });
    const q = earcut(U); for (let i = 0; i < q.length; i += 3) s.tri(id[q[i]], id[q[i + 1]], id[q[i + 2]]);
  }
}
/** 在 a→b 方向上放车削件（局部 y 轴 = a→b，原点 a） */
export function latheAB(K, a, b, prof, o = {}) { K.push(frameY(a, sub(b, a), o.xh)); lathe(K, prof, o); K.pop(); }
/** 实心圆柱 a→b */
export function rod(K, a, b, r, mat = MAT.STEEL, o = {}) { const L = len(sub(b, a)); latheAB(K, a, b, [[0, 0], [r, 0], [o.r1 ?? r, L], [0, L]], { mat, seg: o.seg ?? 16, b: Math.min(0.04, r * 0.3), ...o }); }
/** 圆环（截面圆） */
export function torus(K, c, axis, R, r, mat = MAT.STEEL, o = {}) {
  const n = 10, prof = []; for (let i = 0; i <= n; i++) { const t = (i / n) * 6.2831853 - 1.5708; prof.push([R + r * Math.cos(t), r * Math.sin(t)]); }
  latheAB(K, c, add(c, axis), prof, { mat, smoothAll: true, seg: o.seg ?? 36, caps: false, ...o });
}

/** 扫掠管：pts 折线（先过 Catmull-Rom），ribs 环纹间距 */
export function tube(K, pts, r, o = {}) {
  const { mat = MAT.RUBBER, seg = 10, n = 8, ribs = 0, amp = 0.16, caps = true, to = 'main', tint = 128 } = o, s = K[to], M = K.M, ex = (K.next() * 71) & 255;
  let C = o.raw ? pts : crv(pts, n);
  if (ribs) { // 重采样成均匀步长，保证环纹规则
    const L = [0]; for (let i = 1; i < C.length; i++) L.push(L[i - 1] + len(sub(C[i], C[i - 1])));
    const tot = L[L.length - 1], cnt = Math.max(4, Math.round(tot / ribs) * 4), Q = []; let j = 0;
    for (let i = 0; i <= cnt; i++) { const d = tot * i / cnt; while (j < C.length - 2 && L[j + 1] < d) j++; Q.push(mix3(C[j], C[j + 1], (d - L[j]) / (L[j + 1] - L[j] || 1))); } C = Q;
  }
  let x = null; const rows = [];
  for (let i = 0; i < C.length; i++) {
    const t = norm(sub(C[Math.min(i + 1, C.length - 1)], C[Math.max(i - 1, 0)]));
    if (!x) x = norm(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); x = norm(mad(x, t, -dot(x, t))); const y = cross(t, x);
    let R = typeof r === 'function' ? r(i / (C.length - 1)) : r, sl = 0; if (ribs) { const ph = i % 4; R *= ph === 0 ? 1 - amp : ph === 2 ? 1 + amp * 0.4 : 1; sl = ph === 1 ? -0.55 : ph === 3 ? 0.55 : 0; }
    const row = []; for (let k = 0; k <= seg; k++) { const a = k / seg * 6.2831853, d = add(mul(x, Math.cos(a)), mul(y, Math.sin(a))); row.push(s.v(M, mad(C[i], d, R), add(d, mul(t, sl)), mat, tint, ribs && i % 4 === 2 ? 120 : 30, ex)); } rows.push(row);
    if (caps && (i === 0 || i === C.length - 1)) { const nn = mul(t, i ? 1 : -1), c = s.v(M, C[i], nn, mat, tint, 0, ex), rr = []; for (let k = 0; k <= seg; k++) { const a = k / seg * 6.2831853; rr.push(s.v(M, mad(C[i], add(mul(x, Math.cos(a)), mul(y, Math.sin(a))), R), nn, mat, tint, 120, ex)); } for (let k = 0; k < seg; k++) s.tri(c, rr[k], rr[k + 1]); }
  }
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < seg; k++) s.quad(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]);
  return C;
}
/** 带卡箍的软管 */
export function hose(K, pts, r, o = {}) {
  const C = tube(K, pts, r, { ribs: r * 0.9, amp: 0.14, ...o }), nC = o.clamps ?? 2;
  for (let i = 0; i < nC; i++) { const f = nC === 1 ? 0.5 : 0.04 + 0.92 * i / (nC - 1), j = Math.round(f * (C.length - 2)), a = C[j], d = norm(sub(C[j + 1], a)); latheAB(K, mad(a, d, -r * 0.35), mad(a, d, r * 0.35), [[r * 0.8, 0], [r * 1.22, 0], [r * 1.22, r * 0.7], [r * 0.8, r * 0.7]], { mat: MAT.STEEL, seg: 12, b: 0.02 }); }
}
/** 液压杆 a→b：暗套筒 + 亮银活塞杆 + 两端耳环。k = 套筒占比 */
export function piston(K, a, b, r, o = {}) {
  const { k = 0.58, rod: rr = 0.62, eye = true, mat = MAT.GUN, bands = 2, rodMat = MAT.STEEL, seg = 18 } = o, L = len(sub(b, a)), d = norm(sub(b, a)), B = L * k, prof = [[0, 0], [r * 0.7, 0], [r, r * 0.35]];
  for (let i = 0; i < bands; i++) { const y = B * (0.18 + 0.62 * i / Math.max(1, bands - 1)); prof.push([r, y - r * 0.32], [r * 1.14, y - r * 0.26], [r * 1.14, y + r * 0.26], [r, y + r * 0.32]); }
  prof.push([r, B - r * 0.75], [r * 1.18, B - r * 0.6], [r * 1.18, B - r * 0.1], [r * 0.86, B], [rr * r, B]);
  latheAB(K, a, b, prof, { mat, seg, xh: o.xh });
  latheAB(K, mad(a, d, B - 0.05), b, [[rr * r, 0], [rr * r, L - B - r * 0.3], [rr * r * 1.25, L - B - r * 0.25], [rr * r * 1.25, L - B], [0, L - B + 0.02]], { mat: rodMat, seg, xh: o.xh });
  if (eye) for (const [p, s] of [[a, 1], [b, 0.86]]) { const ax = o.pin || [1, 0, 0], q = r * s; latheAB(K, mad(p, ax, -q * 0.95), mad(p, ax, q * 0.95), [[0, 0], [q * 0.55, 0], [q * 0.55, q * 0.2], [q * 1.12, q * 0.25], [q * 1.12, q * 1.65], [q * 0.55, q * 1.7], [q * 0.55, q * 1.9], [0, q * 1.9]], { mat, seg: 16 }); }
}
/** 同心轴盖：局部 y 轴朝外。R 半径，d 总厚 */
export function hubCap(K, c, axis, R, d, o = {}) {
  const m = o.mat ?? MAT.GUN, m2 = o.mat2 ?? MAT.STEEL, prof = [[R * 0.98, 0], [R, d * 0.12], [R, d * 0.5, m], [R * 0.9, d * 0.62], [R * 0.86, d * 0.62, m2], [R * 0.84, d * 0.78], [R * 0.66, d * 0.8, m], [R * 0.62, d * 0.55], [R * 0.44, d * 0.55, m2], [R * 0.42, d * 0.92], [R * 0.3, d], [0, d]];
  latheAB(K, c, add(c, axis), o.prof ? o.prof.map(p => [p[0] * R, p[1] * d, p[2]]) : prof, { mat: m, seg: o.seg ?? 40, xh: o.xh });
  if (o.bolts) for (let i = 0; i < o.bolts; i++) { const f = frameY(c, axis, o.xh), t = i / o.bolts * 6.2831853, r = R * (o.boltR ?? 0.75), p = [f[3] + (f[0] * Math.cos(t) + f[2] * Math.sin(t)) * r + f[1] * d * 0.76, f[7] + (f[4] * Math.cos(t) + f[6] * Math.sin(t)) * r + f[5] * d * 0.76, f[11] + (f[8] * Math.cos(t) + f[10] * Math.sin(t)) * r + f[9] * d * 0.76]; rod(K, p, mad(p, norm(axis), d * 0.14), R * 0.06, MAT.STEEL, { seg: 6, to: 'detail' }); }
}
/** 长圆形散热格栅：局部 xy 平面，朝 +z。w×h，n 片横（或竖）百叶 */
export function grille(K, w, h, n, o = {}) {
  const { depth = 0.5, frame = 0.16, fm = MAT.GUN, sm = MAT.BRASS, vertical = false, r = w / 2, lift = 0.12, tilt = 32 } = o;
  const out = path([[-w / 2, -h / 2, r], [w / 2, -h / 2, r], [w / 2, h / 2, r], [-w / 2, h / 2, r]]), iw = w - frame * 2, ih = h - frame * 2, ri = Math.max(0.02, r - frame);
  const inn = path([[-iw / 2, -ih / 2, ri], [iw / 2, -ih / 2, ri], [iw / 2, ih / 2, ri], [-iw / 2, ih / 2, ri]]);
  plate(K, flatXY(0), out, { holes: [inn], h: lift, t: depth + lift, b: 0.03, bo: 0.05, wear: 0.05, mat: fm, tol: 0.02, maxLen: 6 });
  plate(K, flatXY(-depth), out, { t: 0.05, mat: MAT.INNER, tol: 0.05, maxLen: 9, wear: 0 });
  // 内壁衬圈
  const L = vertical ? iw : ih, W = vertical ? ih : iw, st = L / n;
  for (let i = 0; i < n; i++) {
    const c = -L / 2 + st * (i + 0.5); let hw = W / 2; const e = L / 2 - Math.abs(c); if (e < ri) hw = W / 2 - ri + Math.sqrt(Math.max(0, ri * ri - (ri - e) ** 2)); hw = Math.max(0.05, hw - 0.01);
    if (vertical) box(K, [c, 0, -depth * 0.42], [st * 0.34, hw * 2, depth * 0.62], 0.012, sm, { R: Ry(tilt), wear: 0.03, to: o.to });
    else box(K, [0, c, -depth * 0.42], [hw * 2, st * 0.34, depth * 0.62], 0.012, sm, { R: Rx(tilt), wear: 0.03, to: o.to });
  }
}
export { mm, T, Rx, Ry, Rz };

/** 放样：若干同点数的三维环 → 光滑外皮（内部骨架、异形罩壳） */
export function loft(K, rings, o = {}) {
  const { mat = MAT.GUN, caps = true, to = 'main', tint = 128, sharp = false, edge = 0 } = o, s = K[to], M = K.M, n = rings[0].length, m = rings.length, ex = (K.next() * 61) & 255;
  const cen = rings.map(r => mul(r.reduce(add, [0, 0, 0]), 1 / n));
  if (sharp) { // 每个面独立法线（折面）
    for (let i = 0; i < m - 1; i++) for (let k = 0; k < n; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % n], c = rings[i + 1][(k + 1) % n], d = rings[i + 1][k]; let N = norm(cross(sub(c, a), sub(d, b))); if (dot(N, sub(mul(add(a, c), 0.5), mul(add(cen[i], cen[i + 1]), 0.5))) < 0) N = mul(N, -1);
      const id = [a, b, c, d].map(p => s.v(M, p, N, mat, tint, edge, ex)); s.quad(id[0], id[1], id[2], id[3]);
    }
  } else {
    const V = rings.map((r, i) => r.map((p, k) => {
      const du = sub(r[(k + 1) % n], r[(k + n - 1) % n]), dv = sub(rings[Math.min(i + 1, m - 1)][k], rings[Math.max(i - 1, 0)][k]); let N = norm(cross(du, dv)); if (dot(N, sub(p, cen[i])) < 0) N = mul(N, -1);
      return s.v(M, p, N, mat, tint, edge, ex);
    }));
    for (let i = 0; i < m - 1; i++) for (let k = 0; k < n; k++) s.quad(V[i][k], V[i][(k + 1) % n], V[i + 1][(k + 1) % n], V[i + 1][k]);
  }
  if (caps) for (const [i, j] of [[0, 1], [m - 1, m - 2]]) { const N = norm(sub(cen[i], cen[j])), c = s.v(M, cen[i], N, mat, tint, 0, ex), r = rings[i].map(p => s.v(M, p, N, mat, tint, 60, ex)); for (let k = 0; k < n; k++) s.tri(c, r[k], r[(k + 1) % n]); }
}
/** 超椭圆截面环：水平面内，中心 (cx, y, cz)，半轴 rx rz，方度 e（1 椭圆，越小越方） */
export function sring(cx, y, cz, rx, rz, e = 1, n = 28) {
  const o = []; for (let i = 0; i < n; i++) { const t = i / n * 6.2831853, c = Math.cos(t), s = Math.sin(t); o.push([cx + rx * Math.sign(s) * Math.abs(s) ** e, y, cz + rz * Math.sign(c) * Math.abs(c) ** e]); } return o;
}

/** 沿三维路径扫掠一个带倒角的矩形截面（厚翻边、梁、导轨）。up(i,t) 给出截面高度方向；cuts 为 0..1 的分段位置 */
export function beam(K, pts, up, w, h, o = {}) {
  const { mat = MAT.RIM, b = 0.06, cuts = [], gap = 0.07, to = 'main', n = 0, wear = 60 } = o, s = K[to], M = K.M, C = n ? crv(pts, n) : pts;
  const L = [0]; for (let i = 1; i < C.length; i++) L.push(L[i - 1] + len(sub(C[i], C[i - 1]))); const tot = L[L.length - 1];
  const atL = d => { let i = 0; while (i < C.length - 2 && L[i + 1] < d) i++; const f = Math.min(1, Math.max(0, (d - L[i]) / (L[i + 1] - L[i] || 1))); return { p: mix3(C[i], C[i + 1], f), t: norm(sub(C[Math.min(C.length - 1, i + 1 + (f > 0.5 ? 1 : 0))], C[Math.max(0, i - (f < 0.5 ? 1 : 0))])), i }; };
  const cs = [0, ...cuts, 1], W = typeof w === 'function' ? w : () => w, Hh = typeof h === 'function' ? h : () => h;
  for (let q = 0; q < cs.length - 1; q++) {
    const d0 = cs[q] * tot + (q ? gap / 2 : 0), d1 = cs[q + 1] * tot - (q < cs.length - 2 ? gap / 2 : 0), ds = [d0]; for (let i = 0; i < L.length; i++) if (L[i] > d0 + 0.03 && L[i] < d1 - 0.03) ds.push(L[i]); ds.push(d1);
    const tint = 100 + ((K.next() * 37) % 60), ex = (K.next() * 97) & 255, rows = [];
    for (const d of ds) {
      const { p, t } = atL(d), f = d / tot; let u = typeof up === 'function' ? up(f, p, t) : up; u = norm(mad(u, t, -dot(u, t))); const sd = cross(t, u), a = W(f) / 2, c = Hh(f) / 2, bb = Math.min(b, a * 0.6, c * 0.6);
      const X = [[a, -c + bb, 1, 0], [a, c - bb, 1, 0], [a - bb, c, 0, 1], [-a + bb, c, 0, 1], [-a, c - bb, -1, 0], [-a, -c + bb, -1, 0], [-a + bb, -c, 0, -1], [a - bb, -c, 0, -1]];
      rows.push({ c: p, t, v: X.map(x => s.v(M, mad(mad(p, sd, x[0]), u, x[1]), add(mul(sd, x[2]), mul(u, x[3])), mat, tint, 190, ex)), X, sd, u });
    }
    for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < 8; k++) s.quad(rows[i].v[k], rows[i].v[(k + 1) % 8], rows[i + 1].v[(k + 1) % 8], rows[i + 1].v[k]);
    for (const [r, sg] of [[rows[0], -1], [rows[rows.length - 1], 1]]) { const N = mul(r.t, sg), v = r.X.map(x => s.v(M, mad(mad(r.c, r.sd, x[0]), r.u, x[1]), N, mat, tint, 120, ex)); for (let k = 1; k < 7; k++) s.tri(v[0], v[k], v[k + 1]); }
  }
}
