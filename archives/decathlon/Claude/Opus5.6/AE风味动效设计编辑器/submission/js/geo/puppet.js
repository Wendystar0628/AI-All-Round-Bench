// 图钉变形：ARAP（尽可能刚性）求解，带状 Cholesky；结果只由静止网格与图钉决定
import { D2R } from '../core/math.js';
import { normals } from './mesh.js';
const cache = new WeakMap();
function setup(m) { // 邻接与 cot 权
  let s = cache.get(m); if (s) return s; const n = m.pos.length / 3, P = m.pos, E = new Map(); const add = (a, b, w) => { const k = a < b ? a * n + b : b * n + a; E.set(k, (E.get(k) || 0) + w); };
  const cot = (a, b, c) => { const ux = P[a * 3] - P[c * 3], uy = P[a * 3 + 1] - P[c * 3 + 1], vx = P[b * 3] - P[c * 3], vy = P[b * 3 + 1] - P[c * 3 + 1]; return (ux * vx + uy * vy) / (Math.abs(ux * vy - uy * vx) + 1e-9); };
  for (let i = 0; i < m.idx.length; i += 3) { const a = m.idx[i], b = m.idx[i + 1], c = m.idx[i + 2]; add(a, b, cot(a, b, c) / 2); add(b, c, cot(b, c, a) / 2); add(c, a, cot(c, a, b) / 2); }
  const nb = Array.from({ length: n }, () => []); for (const [k, w] of E) { const a = Math.floor(k / n), b = k % n, q = Math.min(Math.max(w, .05), 10); nb[a].push([b, q]); nb[b].push([a, q]); }
  // 反向 Cuthill–McKee 降低带宽
  const ord = [], seen = new Uint8Array(n), comp = new Int32Array(n); let nc = 0; const deg = i => nb[i].length; const starts = [...Array(n).keys()].sort((a, b) => deg(a) - deg(b));
  for (const st of starts) { if (seen[st]) continue; let far = st; for (let r = 0; r < 2; r++) { const d = new Map([[far, 0]]), q = [far]; for (let h = 0; h < q.length; h++) for (const [j] of nb[q[h]]) if (!d.has(j)) { d.set(j, d.get(q[h]) + 1); q.push(j); } far = q[q.length - 1]; } const q = [far]; seen[far] = 1; for (let h = 0; h < q.length; h++) { ord.push(q[h]); comp[q[h]] = nc; nb[q[h]].map(x => x[0]).filter(j => !seen[j]).sort((a, b) => deg(a) - deg(b)).forEach(j => { seen[j] = 1; q.push(j); }); } nc++; }
  ord.reverse(); const inv = new Int32Array(n); ord.forEach((v, i) => inv[v] = i); let bw = 0; for (let i = 0; i < n; i++) for (const [j] of nb[i]) bw = Math.max(bw, Math.abs(inv[i] - inv[j])); s = { n, nb, ord, inv, bw, comp, fac: new Map() }; cache.set(m, s); return s;
}
export function puppet(m, pins, iters) { // pins: {rest:[x,y], pos:[x,y], adv, rot, scale, r}
  if (!pins.length) return m; const s = setup(m), { n, nb, inv, ord, bw } = s, P = m.pos, tx = new Float64Array(n), ty = new Float64Array(n), cw = new Float64Array(n);
  const put = (i, x, y, w) => { tx[i] = (tx[i] * cw[i] + x * w) / (cw[i] + w); ty[i] = (ty[i] * cw[i] + y * w) / (cw[i] + w); cw[i] += w; };
  let avg = 0; for (let i = 0; i < Math.min(n, 200); i++) for (const [j] of nb[i]) avg += Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1]) / nb[i].length / Math.min(n, 200);
  for (const p of pins) {
    const a = p.adv ? p.rot * D2R : 0, k = p.adv ? p.scale / 100 : 1, c = Math.cos(a) * k, d = Math.sin(a) * k; let bi = -1, bd = 1e18; const R = p.adv ? Math.max(p.r, avg * 1.2) : 0;
    for (let i = 0; i < n; i++) { const dx = P[i * 3] - p.rest[0], dy = P[i * 3 + 1] - p.rest[1], q = dx * dx + dy * dy; if (q < bd) { bd = q; bi = i; } if (R && q < R * R) put(i, p.pos[0] + dx * c - dy * d, p.pos[1] + dx * d + dy * c, 40); }
    const dx = P[bi * 3] - p.rest[0], dy = P[bi * 3 + 1] - p.rest[1]; put(bi, p.pos[0] + dx * c - dy * d, p.pos[1] + dx * d + dy * c, 1000);
  }
  // 初值：反距离加权的刚体平移（确定性）
  const x = new Float64Array(n), y = new Float64Array(n); for (let i = 0; i < n; i++) { let w = 0, sx = 0, sy = 0; for (const p of pins) { const q = 1 / ((P[i * 3] - p.rest[0]) ** 2 + (P[i * 3 + 1] - p.rest[1]) ** 2 + 1); w += q; sx += q * (p.pos[0] - p.rest[0]); sy += q * (p.pos[1] - p.rest[1]); } x[i] = P[i * 3] + sx / w; y[i] = P[i * 3 + 1] + sy / w; }
  const reg = 1e-5, key = Array.from(cw).map((w, i) => w ? i + ':' + w : '').filter(Boolean).join(); let L = s.fac.get(key); const W = bw + 1;
  if (!L) { L = new Float64Array(n * W); for (let i = 0; i < n; i++) { const r = inv[i]; let d = cw[i] + reg; for (const [j, w] of nb[i]) { d += w; const q = inv[j]; if (q < r) L[r * W + (r - q)] -= w; } L[r * W] += d; } for (let i = 0; i < n; i++) { const lo = Math.max(0, i - bw); for (let j = lo; j <= i; j++) { let v = L[i * W + i - j]; const kl = Math.max(lo, j - bw); for (let k = kl; k < j; k++) v -= L[i * W + i - k] * L[j * W + j - k]; if (i === j) L[i * W] = Math.sqrt(Math.max(v, 1e-12)); else L[i * W + i - j] = v / L[j * W]; } } if (s.fac.size > 6) s.fac.clear(); s.fac.set(key, L); }
  const x0 = x.slice(), y0 = y.slice(), cs = new Float64Array(n), sn = new Float64Array(n), b0 = new Float64Array(n), b1 = new Float64Array(n);
  const solve = (b, o) => { for (let i = 0; i < n; i++) { let v = b[i]; for (let k = Math.max(0, i - bw); k < i; k++) v -= L[i * W + i - k] * b[k]; b[i] = v / L[i * W]; } for (let i = n - 1; i >= 0; i--) { let v = b[i]; for (let k = i + 1; k <= Math.min(n - 1, i + bw); k++) v -= L[k * W + k - i] * b[k]; b[i] = v / L[i * W]; } for (let i = 0; i < n; i++) o[ord[i]] = b[i]; };
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) { let a = 0, b = 0; for (const [j, w] of nb[i]) { const ex = P[i * 3] - P[j * 3], ey = P[i * 3 + 1] - P[j * 3 + 1], fx = x[i] - x[j], fy = y[i] - y[j]; a += w * (ex * fx + ey * fy); b += w * (ex * fy - ey * fx); } const l = Math.hypot(a, b) || 1; cs[i] = a / l; sn[i] = b / l; }
    for (let i = 0; i < n; i++) { let bx = cw[i] * tx[i] + reg * x0[i], by = cw[i] * ty[i] + reg * y0[i]; for (const [j, w] of nb[i]) { const ex = P[i * 3] - P[j * 3], ey = P[i * 3 + 1] - P[j * 3 + 1], c = (cs[i] + cs[j]) / 2, d = (sn[i] + sn[j]) / 2; bx += w * (c * ex - d * ey); by += w * (d * ex + c * ey); } b0[inv[i]] = bx; b1[inv[i]] = by; }
    solve(b0, x); solve(b1, y);
  }
  const pos = new Float32Array(P.length); for (let i = 0; i < n; i++) { pos[i * 3] = x[i]; pos[i * 3 + 1] = y[i]; pos[i * 3 + 2] = P[i * 3 + 2]; } const r = { ...m, pos }; r.nrm = normals(r); return r;
}
