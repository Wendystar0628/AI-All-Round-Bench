// 网格：约束三角化、挤出（倒角环）、旋转体、平滑分组法线、弯曲/扭转/场变形
import { Delaunator, Constrainautor } from '../../lib/vendor.js';
import { clamp, uniq, V, D2R } from '../core/math.js';
import { polygons, offPaths, fromC, densify, flat, CK, mkGeo } from './path.js';

// ---------- 多边形内外快速判定 ----------
export class PolyIndex {
  constructor(loops) { let y0 = 1e18, y1 = -1e18, n = 0; for (const p of loops) { n += p.length / 2; for (let i = 1; i < p.length; i += 2) { if (p[i] < y0) y0 = p[i]; if (p[i] > y1) y1 = p[i]; } } this.y0 = y0; this.y1 = y1; this.n = clamp(Math.ceil(Math.sqrt(n) * 2), 4, 600); this.h = (y1 - y0) / this.n || 1; this.b = Array.from({ length: this.n }, () => []); for (const p of loops) for (let i = 0, m = p.length, j = m - 2; i < m; j = i, i += 2) { const a = p[j + 1], b = p[i + 1]; if (a === b) continue; const s = clamp(Math.floor((Math.min(a, b) - y0) / this.h), 0, this.n - 1), e = clamp(Math.floor((Math.max(a, b) - y0) / this.h), 0, this.n - 1); for (let q = s; q <= e; q++) this.b[q].push(p[j], a, p[i], b); } }
  inside(x, y) { if (y < this.y0 || y > this.y1) return false; const b = this.b[clamp(Math.floor((y - this.y0) / this.h), 0, this.n - 1)]; let c = false; for (let i = 0; i < b.length; i += 4) { const ya = b[i + 1], yb = b[i + 3]; if (ya > y !== yb > y && x < b[i] + (y - ya) / (yb - ya) * (b[i + 2] - b[i])) c = !c; } return c; }
}
class PtGrid { constructor(h) { this.h = h; this.m = new Map(); } k(x, y) { return Math.floor(x / this.h) * 73856093 ^ Math.floor(y / this.h) * 19349663; } add(x, y) { const k = this.k(x, y); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(x, y); } near(x, y, r) { const r2 = r * r; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = this.m.get(this.k(x + i * this.h, y + j * this.h)); if (a) for (let q = 0; q < a.length; q += 2) if ((a[q] - x) ** 2 + (a[q + 1] - y) ** 2 < r2) return true; } return false; } }
// 约束 Delaunay：loops 为环（闭合），extra 为内点；返回 {pts, tris, loops:索引}
function cdt(loops, extra, boundary) {
  const pts = [], map = new Map(), lid = []; const add = (x, y) => { const k = Math.round(x * 200) + ',' + Math.round(y * 200); let i = map.get(k); if (i === undefined) { i = pts.length / 2; pts.push(x, y); map.set(k, i); } return i; };
  for (const p of loops) { const l = []; for (let i = 0; i < p.length; i += 2) { const q = add(p[i], p[i + 1]); if (q !== l[l.length - 1] && !(i + 2 >= p.length && q === l[0])) l.push(q); } lid.push(l); }
  for (let i = 0; i < extra.length; i += 2) add(extra[i], extra[i + 1]); const n = pts.length / 2; if (n < 3) return { pts, tris: [], lid };
  const co = Float64Array.from(pts), del = new Delaunator(co); if (!del.triangles.length) return { pts, tris: [], lid }; const con = new Constrainautor(del);
  for (const l of lid) if (l.length > 2) for (let i = 0; i < l.length; i++) { try { con.constrainOne(l[i], l[(i + 1) % l.length]); } catch { } }
  const T = del.triangles, idx = new PolyIndex(boundary), tris = []; for (let i = 0; i < T.length; i += 3) { const a = T[i], b = T[i + 1], c = T[i + 2], x = (co[a * 2] + co[b * 2] + co[c * 2]) / 3, y = (co[a * 2 + 1] + co[b * 2 + 1] + co[c * 2 + 1]) / 3; const ar = (co[b * 2] - co[a * 2]) * (co[c * 2 + 1] - co[a * 2 + 1]) - (co[c * 2] - co[a * 2]) * (co[b * 2 + 1] - co[a * 2 + 1]); if (Math.abs(ar) < 1e-7) continue; if (idx.inside(x, y)) { if (ar > 0) tris.push(a, b, c); else tris.push(a, c, b); } } // 统一为 (b-a)x(c-a) > 0
  return { pts, tris, lid };
}
function hexFill(loops, size, gap) { // 内部六角点
  const idx = new PolyIndex(loops), g = new PtGrid(gap), out = []; let x0 = 1e18, x1 = -1e18; for (const p of loops) for (let i = 0; i < p.length; i += 2) { g.add(p[i], p[i + 1]); const j = (i + 2) % p.length, l = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]), k = Math.floor(l / (gap * .5)); for (let q = 1; q < k; q++) g.add(p[i] + (p[j] - p[i]) * q / k, p[i + 1] + (p[j + 1] - p[i + 1]) * q / k); x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); }
  const dy = size * .866; let r = 0; const Y0 = Math.floor(idx.y0 / dy) * dy, X0 = Math.floor(x0 / size) * size; for (let y = Y0; y <= idx.y1; y += dy, r++) for (let x = X0 + (Math.round(y / dy) & 1 ? size / 2 : 0); x <= x1; x += size) if (idx.inside(x, y) && !g.near(x, y, gap)) out.push(x, y); return out;
}
const loopsOf = shapes => { const L = []; for (const p of polygons(shapes)) { L.push(fromC(p.outer)); p.holes.forEach(h => L.push(fromC(h))); } return L; };

// ---------- 平面三角网格 ----------
export function triMesh(shapes, size) {
  const raw = loopsOf(shapes); if (!raw.length) return null; const tot = raw.reduce((a, p) => a + Math.abs(area(p)), 0); size = Math.max(size, Math.sqrt(tot / 24000)); const L = raw.map(p => densify(p, true, size, .12)); const r = cdt(L, hexFill(L, size, size * .55), L), n = r.pts.length / 2, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { pos[i * 3] = r.pts[i * 2]; pos[i * 3 + 1] = r.pts[i * 2 + 1]; }
  // 正面朝向观者（-z）：交换绕序
  const idx = new Uint32Array(r.tris.length); for (let i = 0; i < idx.length; i += 3) { idx[i] = r.tris[i]; idx[i + 1] = r.tris[i + 2]; idx[i + 2] = r.tris[i + 1]; }
  const m = { pos, idx, dim: 2, loops: r.lid.filter(l => l.length > 2), rest: pos, gid: uniq() }; m.nrm = normals(m); return m;
}
const area = p => { let s = 0; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1]; return s / 2; };
export function meshToShapes(m) { if (!m.loops) return []; return [{ eo: false, cs: m.loops.map(l => { const p = new Float64Array(l.length * 2); l.forEach((q, i) => { p[i * 2] = m.pos[q * 3]; p[i * 2 + 1] = m.pos[q * 3 + 1]; }); return { c: true, p }; }) }]; }

// ---------- 法线 ----------
export function normals(m) { const { pos, idx } = m, n = new Float32Array(pos.length); for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; n[a] += x; n[a + 1] += y; n[a + 2] += z; n[b] += x; n[b + 1] += y; n[b + 2] += z; n[c] += x; n[c + 1] += y; n[c + 2] += z; } for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } return n; }
// 焊接网格 → 按折痕角拆分平滑组
export function smoothSplit(pos, idx, crease = 38, extra = {}) {
  const nt = idx.length / 3, fn = new Float32Array(nt * 3), cosc = Math.cos(crease * D2R); for (let t = 0; t < nt; t++) { const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; fn[t * 3] = x / l; fn[t * 3 + 1] = y / l; fn[t * 3 + 2] = z / l; }
  const par = new Int32Array(idx.length); for (let i = 0; i < par.length; i++) par[i] = i; const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const edges = new Map(); for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const i = t * 3 + e, j = t * 3 + (e + 1) % 3, a = idx[i], b = idx[j], k = a < b ? a * 4294967 + b : b * 4294967 + a, o = edges.get(k); if (o === undefined) edges.set(k, i * 3 + e); else { const oi = (o - o % 3) / 3, ot = (oi - oi % 3) / 3, oe = o % 3, oj = ot * 3 + (oe + 1) % 3; if (fn[t * 3] * fn[ot * 3] + fn[t * 3 + 1] * fn[ot * 3 + 1] + fn[t * 3 + 2] * fn[ot * 3 + 2] > cosc) { const same = idx[oi] === a; par[find(i)] = find(same ? oi : oj); par[find(j)] = find(same ? oj : oi); } } }
  const vm = new Map(), nI = new Uint32Array(idx.length), np = []; const src = []; for (let i = 0; i < idx.length; i++) { const r = find(i); let v = vm.get(r); if (v === undefined) { v = np.length / 3; vm.set(r, v); const q = idx[i] * 3; np.push(pos[q], pos[q + 1], pos[q + 2]); src.push(idx[i]); } nI[i] = v; }
  const P = Float32Array.from(np), m = { pos: P, rest: P, idx: nI, dim: 3, gid: uniq(), ...extra }; m.nrm = normals(m); return m;
}
// ---------- 挤出 ----------
export function extrude(shapes, o) {
  const raw = loopsOf(shapes); if (!raw.length) return null; let { depth, bevel, bevelD, bseg, size, dseg, align } = o; const D = Math.max(depth, 0), BD = Math.min(bevel * bevelD / 100, D / 2), nb = bevel > .01 && BD > .01 ? bseg : 0;
  const tot = raw.reduce((a, p) => a + Math.abs(area(p)), 0); size = Math.max(size, Math.sqrt(tot / 14000));
  const L0 = raw.map(p => densify(p, true, size, .15)), rings = [L0], lev = []; const base = raw.map(p => p.length ? Array.from({ length: p.length / 2 }, (_, i) => ({ X: Math.round(p[i * 2] * CK), Y: Math.round(p[i * 2 + 1] * CK) })) : []);
  let last = L0; for (let k = 1; k <= nb; k++) { const th = k / nb * Math.PI / 2, d = bevel * (nb === 1 ? 1 : 1 - Math.cos(th)); const r = offPaths(base, -d, 'round', .1).filter(p => p.length > 2).map(p => densify(fromC(p), true, size, .12)).filter(p => p.length > 4 && Math.abs(area(p)) > .5); rings.push(r); }
  const hOf = k => nb ? BD * (nb === 1 ? k : Math.sin(k / nb * Math.PI / 2)) : 0; for (let k = nb; k >= 0; k--) if (rings[k].length) { last = rings[k]; break; }
  const all = [], lv = []; rings.forEach((r, k) => r.forEach(p => { all.push(p); lv.push(k); })); const inner = last.length ? hexFill(last, size, size * .55) : [];
  const r = cdt(all, inner, L0), n = r.pts.length / 2, H = new Float32Array(n).fill(hOf(nb)); for (let i = r.lid.length - 1; i >= 0; i--) for (const q of r.lid[i]) H[q] = hOf(lv[i]); void lev;
  const z0 = align === 'front' ? 0 : align === 'back' ? -D : -D / 2, z1 = z0 + D, thin = D < .02; const pos = []; for (let i = 0; i < n; i++) pos.push(r.pts[i * 2], r.pts[i * 2 + 1], z0 + BD - H[i]); const idx = []; const T = r.tris; for (let i = 0; i < T.length; i += 3) idx.push(T[i], T[i + 2], T[i + 1]);
  if (!thin) {
    for (let i = 0; i < n; i++) pos.push(r.pts[i * 2], r.pts[i * 2 + 1], z1 - BD + H[i]); for (let i = 0; i < T.length; i += 3) idx.push(T[i] + n, T[i + 1] + n, T[i + 2] + n);
    const nl = L0.length, zf = z0 + BD, zb = z1 - BD; for (let li = 0; li < nl; li++) { const l = r.lid[li], m = l.length; if (m < 3) continue; let prev = l; const pts = l.map(q => [r.pts[q * 2], r.pts[q * 2 + 1]]); const ds = zb - zf < 1e-4 ? 0 : dseg; let s = 0; for (let i = 0, j = m - 1; i < m; j = i, i++) s += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; const nest = L0.some((p, q) => q !== li && Math.abs(area(p)) > Math.abs(area(L0[li])) && new PolyIndex([p]).inside(pts[0][0], pts[0][1])); void nest;
      const flip = ringFlip(l, r); for (let k = 1; k <= ds; k++) { let cur; if (k === ds) cur = l.map(q => q + n); else { const b = pos.length / 3; cur = l.map((_, i) => b + i); const z = zf + (zb - zf) * k / ds; pts.forEach(p => pos.push(p[0], p[1], z)); } for (let i = 0; i < m; i++) { const j = (i + 1) % m; if (flip) idx.push(prev[i], cur[i], prev[j], prev[j], cur[i], cur[j]); else idx.push(prev[i], prev[j], cur[i], prev[j], cur[j], cur[i]); } prev = cur; } }
  }
  if (idx.length === 0) return null; return smoothSplit(pos, idx, 38);
}
function ringFlip(l, r) { // 找到环首边所在三角形，决定侧壁朝外
  const key = (l._e ??= null); void key; if (!r.em) { r.em = new Map(); for (let i = 0; i < r.tris.length; i += 3) for (let e = 0; e < 3; e++) r.em.set(r.tris[i + e] + '_' + r.tris[i + (e + 1) % 3], 1); } for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; if (r.em.has(a + '_' + b)) return false; if (r.em.has(b + '_' + a)) return true; } return false;
}
// ---------- 旋转体：轮廓点 [r, y]，y 沿轴 ----------
export function lathe(prof, seg, axis = 'y', off = [0, 0, 0], closed = false, crease = 38) {
  const pos = [], idx = [], rows = []; const P = (r, y, a) => { const c = Math.cos(a) * r, s = Math.sin(a) * r; return axis === 'y' ? [c, y, s] : axis === 'x' ? [y, s, c] : [s, c, y]; }; const add = p => { pos.push(p[0] + off[0], p[1] + off[1], p[2] + off[2]); return pos.length / 3 - 1; };
  for (const [r, y] of prof) { if (r < 1e-5) { const i = add(P(0, y, 0)); rows.push(Array(seg).fill(i)); } else rows.push(Array.from({ length: seg }, (_, i) => add(P(r, y, i / seg * Math.PI * 2)))); }
  const m = closed ? rows.length : rows.length - 1; for (let k = 0; k < m; k++) { const A = rows[k], B = rows[(k + 1) % rows.length]; for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; if (A[i] !== A[j]) idx.push(A[i], A[j], B[i]); if (B[i] !== B[j]) idx.push(A[j], B[j], B[i]); } }
  // 朝外校正
  let vol = 0; for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3; vol += (pos[a] - off[0]) * ((pos[b + 1] - off[1]) * (pos[c + 2] - off[2]) - (pos[b + 2] - off[2]) * (pos[c + 1] - off[1])) + (pos[a + 1] - off[1]) * ((pos[b + 2] - off[2]) * (pos[c] - off[0]) - (pos[b] - off[0]) * (pos[c + 2] - off[2])) + (pos[a + 2] - off[2]) * ((pos[b] - off[0]) * (pos[c + 1] - off[1]) - (pos[b + 1] - off[1]) * (pos[c] - off[0])); } if (vol < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  return smoothSplit(pos, idx, crease);
}
export function planeMesh(w, h, seg, off) { const pos = [], idx = [], nx = seg, ny = Math.max(1, Math.round(seg * h / Math.max(w, 1))); for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pos.push(off[0] - w / 2 + w * i / nx, off[1] - h / 2 + h * j / ny, off[2]); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, c, b, b, c, d); } const p = Float32Array.from(pos), m = { pos: p, rest: p, idx: Uint32Array.from(idx), dim: 3, gid: uniq(), open: true }; m.nrm = normals(m); return m; }
// ---------- 变形 ----------
export function mapMesh(m, f, extra) { const n = m.pos.length, pos = new Float32Array(n), q = [0, 0, 0]; for (let i = 0; i < n; i += 3) { f(m.pos[i], m.pos[i + 1], m.pos[i + 2], q, i); pos[i] = q[0]; pos[i + 1] = q[1]; pos[i + 2] = q[2]; } const r = { ...m, pos, ...extra }; r.nrm = normals(r); return r; }
export function xfMesh(m, M4) { const r = mapMesh(m, (x, y, z, o) => { o[0] = M4[0] * x + M4[4] * y + M4[8] * z + M4[12]; o[1] = M4[1] * x + M4[5] * y + M4[9] * z + M4[13]; o[2] = M4[2] * x + M4[6] * y + M4[10] * z + M4[14]; }); const det = M4[0] * (M4[5] * M4[10] - M4[6] * M4[9]) - M4[4] * (M4[1] * M4[10] - M4[2] * M4[9]) + M4[8] * (M4[1] * M4[6] - M4[2] * M4[5]); if (det < 0) { r.idx = m.idx.slice(); for (let i = 0; i < r.idx.length; i += 3) { const t = r.idx[i + 1]; r.idx[i + 1] = r.idx[i + 2]; r.idx[i + 2] = t; } r.nrm = normals(r); r.gid = uniq(); } return r; }
export function meshBounds(m, b = [1e18, 1e18, 1e18, -1e18, -1e18, -1e18]) { const p = m.pos; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { if (p[i + k] < b[k]) b[k] = p[i + k]; if (p[i + k] > b[k + 3]) b[k + 3] = p[i + k]; } return b; }
const AI = { x: 0, y: 1, z: 2 };
export function bend(m, ang, axis, to, c, len) { let a = AI[axis], t = AI[to]; if (a === t) t = (a + 2) % 3; const b = meshBounds(m), L = len > 0 ? len : (b[a + 3] - b[a]) || 1, th = ang * D2R; if (Math.abs(th) < 1e-6) return m; const R = L / th, h = L / 2; return mapMesh(m, (x, y, z, o) => { o[0] = x; o[1] = y; o[2] = z; const s = o[a] - c, d = o[t], u = clamp(s, -h, h), f = u / R, ex = s - u, sn = Math.sin(f), cs = Math.cos(f); o[a] = c + sn * (R - d) + ex * cs; o[t] = R - cs * (R - d) + ex * sn; }); }
export function twist(m, ang, axis, c, len) { const a = AI[axis], u = (a + 1) % 3, v = (a + 2) % 3, b = meshBounds(m), L = len > 0 ? len : (b[a + 3] - b[a]) || 1; return mapMesh(m, (x, y, z, o) => { o[0] = x; o[1] = y; o[2] = z; const s = clamp((o[a] - c[a]) / L, -.5, .5) * ang * D2R, cs = Math.cos(s), sn = Math.sin(s), p = o[u] - c[u], q = o[v] - c[v]; o[u] = c[u] + p * cs - q * sn; o[v] = c[v] + p * sn + q * cs; }); }
export function taper(m, amt, axis) { const a = AI[axis], u = (a + 1) % 3, v = (a + 2) % 3, b = meshBounds(m), L = (b[a + 3] - b[a]) || 1, cu = (b[u] + b[u + 3]) / 2, cv = (b[v] + b[v + 3]) / 2; return mapMesh(m, (x, y, z, o) => { o[0] = x; o[1] = y; o[2] = z; const k = 1 - amt / 100 * (b[a + 3] - o[a]) / L; o[u] = cu + (o[u] - cu) * k; o[v] = cv + (o[v] - cv) * k; }); }
export function mergeMesh(list) { list = list.filter(Boolean); if (list.length === 1) return list[0]; let np = 0, ni = 0; for (const m of list) { np += m.pos.length; ni += m.idx.length; } const pos = new Float32Array(np), rest = new Float32Array(np), nrm = new Float32Array(np), idx = new Uint32Array(ni), heat = list.some(m => m.heat) ? new Float32Array(np / 3).fill(1) : null, col = list.some(m => m.col) ? new Float32Array(np).fill(-1) : null; let a = 0, b = 0; const loops = []; let flat2 = true; for (const m of list) { pos.set(m.pos, a); rest.set(m.rest || m.pos, a); nrm.set(m.nrm, a); if (heat && m.heat) heat.set(m.heat, a / 3); if (col && m.col) col.set(m.col, a); for (let i = 0; i < m.idx.length; i++) idx[b + i] = m.idx[i] + a / 3; if (m.loops && m.dim === 2) m.loops.forEach(l => loops.push(l.map(q => q + a / 3))); else flat2 = false; a += m.pos.length; b += m.idx.length; } return { pos, rest, nrm, idx, heat, col, dim: flat2 ? 2 : 3, loops: flat2 ? loops : undefined, gid: uniq() }; }
export const meshGeo = m => m ? mkGeo({ mesh: m }) : mkGeo({ shapes: [] });
export { flat, V };
