// 镜头活动空间：把全场几何体素化成距离场
// 用来保证镜头不穿进地面和物件，并在切换观景点时绕开屋顶、树冠找一条空路
import { v3, clamp, lerp } from '../core/util.js';
import { POND } from '../core/materials.js';
import { H, HALF, BOTTOM } from '../scene/layout.js';

const S = 0.2, OX = -13.6, OY = -3.8, OZ = -13.6, NX = 136, NY = 100, NZ = 136, XY = NX * NZ;

export class Space {
  constructor(ctx) {
    const D = (this.D = new Uint8Array(XY * NY).fill(240)), mark = (x, y, z) => { const i = Math.floor((x - OX) / S), j = Math.floor((y - OY) / S), k = Math.floor((z - OZ) / S); if (i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ) D[j * XY + k * NX + i] = 0; };
    const skip = new Set(['shadowProxy', 'fuzz']), P = new Float32Array(9);
    ctx.scene.traverse((o) => {
      if (!o.isMesh || skip.has(o.name) || o.userData.castOnly || o.userData.move) return; const g = o.geometry, p = g.attributes.position, A = g.attributes.iA; if (!p || p.count < 4) return;
      if (A) { if (o.userData.solid) for (let i = 0; i < A.count * 4; i += 4) mark(A.array[i], A.array[i + 1], A.array[i + 2]); return; } if (g.attributes.iM) return;
      const a = p.array, I = g.index && g.index.array, n = I ? I.length : p.count; o.updateMatrixWorld(); const e = o.matrixWorld.elements, id = o.matrixAutoUpdate === false;
      for (let t = 0; t < n; t += 3) {
        for (let q = 0; q < 3; q++) { const v = (I ? I[t + q] : t + q) * 3, x = a[v], y = a[v + 1], z = a[v + 2]; if (id) { P[q * 3] = x; P[q * 3 + 1] = y; P[q * 3 + 2] = z; } else { P[q * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[q * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[q * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } }
        const ux = P[3] - P[0], uy = P[4] - P[1], uz = P[5] - P[2], wx = P[6] - P[0], wy = P[7] - P[1], wz = P[8] - P[2], L = Math.max(ux * ux + uy * uy + uz * uz, wx * wx + wy * wy + wz * wz, (ux - wx) ** 2 + (uy - wy) ** 2 + (uz - wz) ** 2);
        if (L < 0.05) { mark(P[0] + (ux + wx) / 3, P[1] + (uy + wy) / 3, P[2] + (uz + wz) / 3); continue; }
        const m = Math.min(160, Math.ceil(Math.sqrt(L) / 0.16)); for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, w = j / m; mark(P[0] + ux * u + wx * w, P[1] + uy * u + wy * w, P[2] + uz * u + wz * w); }
      }
    });
    // 地下与水下一律实心
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) { const x = OX + (i + 0.5) * S, z = OZ + (k + 0.5) * S; if (Math.abs(x) > HALF || Math.abs(z) > HALF) continue; const top = Math.hypot(x - POND.x, z - POND.z) < POND.R ? POND.y : H(x, z); for (let j = Math.floor((BOTTOM - OY) / S); OY + (j + 0.5) * S < top; j++) D[j * XY + k * NX + i] = 0; }
    // 两遍倒角距离变换，单位 1/3 格
    const N = []; for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (let i = -1; i <= 1; i++) { const o = j * XY + k * NX + i; if (o < 0) N.push([o, Math.abs(i) + Math.abs(j) + Math.abs(k) + 2]); }
    const O = N.map((q) => q[0]), W = N.map((q) => q[1]), pass = (s) => { for (let jj = 1; jj < NY - 1; jj++) { const j = s > 0 ? jj : NY - 1 - jj; for (let kk = 1; kk < NZ - 1; kk++) { const k = s > 0 ? kk : NZ - 1 - kk; let c = j * XY + k * NX + (s > 0 ? 1 : NX - 2); for (let ii = 1; ii < NX - 1; ii++, c += s) { let d = D[c]; if (d === 0) continue; for (let q = 0; q < 13; q++) { const v = D[c + s * O[q]] + W[q]; if (v < d) d = v; } D[c] = d; } } } }; pass(1); pass(-1);
  }
  // 到最近物体的距离（米），场外按自由空间处理
  dist(x, y, z) {
    const fx = (x - OX) / S - 0.5, fy = (y - OY) / S - 0.5, fz = (z - OZ) / S - 0.5; if (fx < 1 || fy < 1 || fz < 1 || fx > NX - 3 || fy > NY - 3 || fz > NZ - 3) return 1.5;
    const i = fx | 0, j = fy | 0, k = fz | 0, a = fx - i, b = fy - j, c = fz - k, D = this.D, o = j * XY + k * NX + i, p = o + NX, q = o + XY, r = q + NX;
    return (lerp(lerp(lerp(D[o], D[o + 1], a), lerp(D[p], D[p + 1], a), c), lerp(lerp(D[q], D[q + 1], a), lerp(D[r], D[r + 1], a), c), b) / 3 - 0.5) * S;
  }
  grad(x, y, z, e = 0.12) { return v3.norm([this.dist(x + e, y, z) - this.dist(x - e, y, z), this.dist(x, y + e, z) - this.dist(x, y - e, z), this.dist(x, y, z + e) - this.dist(x, y, z - e)]); }
  // 沿距离场梯度把点推到离物体 r 以外；推不出去返回 null
  push(p, r) { let q = p.slice(); for (let i = 0; i < 10; i++) { const d = this.dist(...q); if (d >= r - 0.004) return q; const g = this.grad(...q); if (!(v3.len(g) > 0.5)) return null; q = v3.mad(q, g, r - d + 0.004); } return this.dist(...q) >= r * 0.7 ? q : null; }
  clear(a, b, r) { const L = v3.dist(a, b), n = Math.max(1, Math.ceil(L / 0.12)); for (let i = 0; i <= n; i++) if (this.dist(...v3.lerp(a, b, i / n)) < r) return false; return true; }
  // 视线落点：沿方向走到第一处物体
  hit(o, d, far = 60) { let t = 0.05; for (let i = 0; i < 260 && t < far; i++) { const p = v3.mad(o, d, t), q = this.dist(...p); if (q < 0.03) return t; t += Math.max(0.05, q * 0.9); } return null; }

  // 从 a 到 b 的平滑空路：能直飞就直飞，否则走 A*，再拉直、磨圆
  path(a, b) {
    const r = 0.36, L = v3.dist(a, b), m = Math.min(0.45 / (L || 1), 0.45); if (this.clear(v3.lerp(a, b, m), v3.lerp(a, b, 1 - m), 0.30) && this.clear(a, b, 0.10)) return smoothPath(this, [a, b], r);
    const G = 0.4, n = [68, 50, 68], N0 = n[0] * n[2], O = [OX, OY, OZ], pos = (c) => [OX + ((c % n[0]) + 0.5) * G, OY + (Math.floor(c / N0) + 0.5) * G, OZ + ((Math.floor(c / n[0]) % n[2]) + 0.5) * G], inside = (p) => p.every((v, i) => v > O[i] + 0.5 && v < O[i] + n[i] * G - 0.5);
    // 场外的端点先走到场边
    const enter = (p, q) => { if (inside(p)) return p; let t = 0; for (let i = 0; i < 3; i++) { const lo = O[i] + 0.7, hi = O[i] + n[i] * G - 0.7, d = q[i] - p[i]; if (p[i] < lo && d > 0) t = Math.max(t, (lo - p[i]) / d); if (p[i] > hi && d < 0) t = Math.max(t, (hi - p[i]) / d); } const e = v3.lerp(p, q, clamp(t)); return e.map((v, i) => clamp(v, O[i] + 0.7, O[i] + n[i] * G - 0.7)); };
    const A = enter(a, b), B = enter(b, a), near = (p) => { let best = -1, bd = 1e9; const c = p.map((v, i) => Math.floor((v - O[i]) / G)); for (let R = 0; R <= 5 && best < 0; R++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) for (let i = -R; i <= R; i++) { if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== R) continue; const x = c[0] + i, y = c[1] + j, z = c[2] + k; if (x < 1 || y < 1 || z < 1 || x > n[0] - 2 || y > n[1] - 2 || z > n[2] - 2) continue; const id = y * N0 + z * n[0] + x, q = pos(id), d = v3.dist(p, q); if (this.dist(...q) >= 0.40 && d < bd && this.clear(p, q, 0.12)) { bd = d; best = id; } } return best; };
    const s = near(A), e = near(B); if (s < 0 || e < 0) return smoothPath(this, [a, b], 0); const T = pos(e), cost = new Float32Array(N0 * n[1]).fill(1e9), from = new Int32Array(N0 * n[1]).fill(-1), heap = new Heap(); cost[s] = 0; heap.push(s, 0); let ok = false;
    const nb = []; for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (let i = -1; i <= 1; i++) if (i || j || k) nb.push([j * N0 + k * n[0] + i, Math.hypot(i, j, k) * G]);
    for (let it = 0; it < 260000 && heap.n; it++) { const c = heap.pop(); if (c === e) { ok = true; break; } const p = pos(c), g0 = cost[c]; for (const [o, l] of nb) { const m = c + o, x = m % n[0], y = Math.floor(m / N0), z = Math.floor(m / n[0]) % n[2]; if (x < 1 || y < 1 || z < 1 || x > n[0] - 2 || y > n[1] - 2 || z > n[2] - 2) continue; const q = pos(m); if (Math.abs(q[0] - p[0]) > 1 || Math.abs(q[2] - p[2]) > 1) continue; const d = this.dist(...q); if (d < 0.40) continue; const g = g0 + l * (1 + 0.55 / (d + 0.1)); if (g < cost[m] - 1e-4) { cost[m] = g; from[m] = c; heap.push(m, g + v3.dist(q, T) * 1.5); } } }
    if (!ok) return smoothPath(this, [a, b], 0); const R = [B]; for (let c = e; c >= 0; c = from[c]) R.push(pos(c)); R.push(A); R.reverse(); const Q = [a]; let i = 0; while (i < R.length - 1) { let j = R.length - 1; while (j > i + 1 && !this.clear(R[i], R[j], 0.38)) j--; Q.push(R[i]); i = j; } Q.push(R[R.length - 1], b); return smoothPath(this, Q.filter((p, k) => !k || v3.dist(p, Q[k - 1]) > 0.02), r);
  }
}
class Heap { constructor() { this.k = []; this.v = []; this.n = 0; } push(v, k) { let i = this.n++; const K = this.k, V = this.v; while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; } pop() { const K = this.k, V = this.v, r = V[0], k = K[--this.n], v = V[this.n], n = this.n; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; return r; } }
// 等距重采样后反复磨圆；磨圆不许离物体更近
function smoothPath(sp, P, r) {
  const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + v3.dist(P[i], P[i - 1])); const T = L[L.length - 1], n = clamp(Math.ceil(T / 0.25), 8, 220), at = (s) => { let i = 1; while (i < L.length - 1 && L[i] < s) i++; return v3.lerp(P[i - 1], P[i], clamp((s - L[i - 1]) / (L[i] - L[i - 1] || 1))); };
  let Q = Array.from({ length: n + 1 }, (_, i) => at((i / n) * T)); if (P.length > 2) for (let it = 0; it < 90; it++) { const R = Q.slice(); for (let i = 1; i < n; i++) { const m = v3.lerp(Q[i], v3.lerp(Q[i - 1], Q[i + 1], 0.5), 0.7), d = sp.dist(...m); if (d >= r || d >= sp.dist(...Q[i])) R[i] = m; } Q = R; }
  const D = [0]; for (let i = 1; i <= n; i++) D.push(D[i - 1] + v3.dist(Q[i], Q[i - 1])); const len = D[n]; return { len, at(u) { const s = clamp(u) * len; let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (D[m] <= s) a = m; else b = m; } return v3.lerp(Q[a], Q[b], clamp((s - D[a]) / (D[b] - D[a] || 1))); } };
}
