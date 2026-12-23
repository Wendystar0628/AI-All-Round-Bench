// 镜头的活动空间：机甲外形的距离场 + 港口与货轮的包围盒 + 海面高度。镜头碰到就顺着表面滑开，不会钻进去
import { QUAY_Z, QUAY_Y, SHIP, HELIS, heli, seaH } from '../env/world.js';

const H = 0.8, O = [-38, -7, -28], N = [96, 92, 74], CLEAR = 1.35;
const id = (x, y, z) => (z * N[1] + y) * N[0] + x;

/** 一维平方距离变换（Felzenszwalb） */
function edt1(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) { let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); while (s <= z[k]) { k--; s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); } k++; v[k] = q; z[k] = s; z[k + 1] = 1e20; }
  k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const a = q - v[k]; d[q] = a * a + f[v[k]]; }
}
function edt(occ) {
  const g = new Float32Array(occ.length); for (let i = 0; i < g.length; i++) g[i] = occ[i] ? 0 : 1e6; const m = Math.max(...N), f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1), st = [1, N[0], N[0] * N[1]];
  for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (let i = 0; i < N[b]; i++) for (let j = 0; j < N[c]; j++) { const o = i * st[b] + j * st[c]; for (let q = 0; q < N[a]; q++) f[q] = g[o + q * st[a]]; edt1(f, N[a], d, v, z); for (let q = 0; q < N[a]; q++) g[o + q * st[a]] = d[q]; } }
  for (let i = 0; i < g.length; i++) g[i] = Math.sqrt(g[i]) * H; return g;
}

/** 由机甲网格烘出“镜头可达区域”的距离场 */
export function buildField(pos, index) {
  const occ = new Uint8Array(N[0] * N[1] * N[2]), put = (x, y, z) => { const i = Math.round((x - O[0]) / H), j = Math.round((y - O[1]) / H), k = Math.round((z - O[2]) / H); if (i >= 0 && j >= 0 && k >= 0 && i < N[0] && j < N[1] && k < N[2]) occ[id(i, j, k)] = 1; };
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3; const e = Math.max(Math.abs(pos[a] - pos[b]) + Math.abs(pos[a + 1] - pos[b + 1]) + Math.abs(pos[a + 2] - pos[b + 2]), Math.abs(pos[a] - pos[c]) + Math.abs(pos[a + 1] - pos[c + 1]) + Math.abs(pos[a + 2] - pos[c + 2]), Math.abs(pos[c] - pos[b]) + Math.abs(pos[c + 1] - pos[b + 1]) + Math.abs(pos[c + 2] - pos[b + 2]));
    const n = Math.ceil(e / 0.7); if (n <= 1) { put(pos[a], pos[a + 1], pos[a + 2]); continue; }
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v; put(pos[a] * w + pos[b] * u + pos[c] * v, pos[a + 1] * w + pos[b + 1] * u + pos[c + 1] * v, pos[a + 2] * w + pos[b + 2] * u + pos[c + 2] * v); }
  }
  // 从外面灌水：离表面不足 CLEAR 的格子当墙，灌不到的地方（胸腔内部等）一律算实心
  const d0 = edt(occ), free = new Uint8Array(occ.length), st = [id(0, N[1] - 1, 0)]; free[st[0]] = 1; const sx = 1, sy = N[0], sz = N[0] * N[1];
  while (st.length) { const i = st.pop(), x = i % sy, y = ((i / sy) | 0) % N[1], z = (i / sz) | 0; const go = j => { if (!free[j] && d0[j] > CLEAR) { free[j] = 1; st.push(j); } }; if (x > 0) go(i - sx); if (x < N[0] - 1) go(i + sx); if (y > 0) go(i - sy); if (y < N[1] - 1) go(i + sy); if (z > 0) go(i - sz); if (z < N[2] - 1) go(i + sz); }
  for (let i = 0; i < occ.length; i++) occ[i] = free[i] ? 0 : 1; const D = edt(occ), I = edt(free); for (let i = 0; i < D.length; i++) D[i] -= I[i]; // 带符号：外为正、内为负
  return (x, y, z) => { // 三线性插值；网格外给出保守的正距离
    let ex = 0; const c = [(x - O[0]) / H, (y - O[1]) / H, (z - O[2]) / H], f = [0, 0, 0], q = [0, 0, 0]; for (let a = 0; a < 3; a++) { const m = N[a] - 1.001, v = Math.min(m, Math.max(0, c[a])); ex += (c[a] - v) ** 2; q[a] = Math.floor(v); f[a] = v - q[a]; }
    const g = (i, j, k) => D[id(q[0] + i, q[1] + j, q[2] + k)], l = (a, b, t) => a + (b - a) * t; const r = l(l(l(g(0, 0, 0), g(1, 0, 0), f[0]), l(g(0, 1, 0), g(1, 1, 0), f[0]), f[1]), l(l(g(0, 0, 1), g(1, 0, 1), f[0]), l(g(0, 1, 1), g(1, 1, 1), f[0]), f[1]), f[2]); return ex > 0 ? Math.hypot(r, Math.sqrt(ex) * H) : r;
  };
}

// —— 港口里不能进的盒子：[中心, 半尺寸] ——
const box = (x0, x1, y0, y1, z0, z1) => [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
const BOX = [box(SHIP.x0 - 2, SHIP.x0 + SHIP.len + 6, -9, 17, SHIP.z - 20, SHIP.z + 20), box(SHIP.x0 + 27, SHIP.x0 + 278, 10, 34, SHIP.z - 18, SHIP.z + 18), box(SHIP.x0 + 207, SHIP.x0 + 234, 10, 50, SHIP.z - 21, SHIP.z + 21)];
for (const cx of [-56, 92, 170]) {
  for (const s of [-1, 1]) for (const z of [-64, -94]) BOX.push(box(cx + s * 11 - 1.2, cx + s * 11 + 1.2, 4, 52, z - 1.3, z + 1.3));
  for (const z of [-64, -94]) BOX.push(box(cx - 14.5, cx + 14.5, 4, 8.2, z - 1.2, z + 1.2), box(cx - 12, cx + 12, 19.6, 23.2, z - 1.2, z + 1.2), box(cx - 12, cx + 12, 49, 52.4, z - 1.2, z + 1.2));
  for (const s of [-1, 1]) BOX.push(box(cx + s * 11 - 1, cx + s * 11 + 1, 20, 23, -94, -64)); BOX.push(box(cx - 6.5, cx + 6.5, 44, 57, -118, -9.5), box(cx - 5, cx + 5, 55, 63, -113, -97), box(cx - 4.5, cx + 4.5, 57, 82, -72, -62));
}
for (let b = 0; b < 5; b++) BOX.push(box(-485, 520, 4, b < 1 ? 13 : 15.6, -114 - b * 60 - 46, -114 - b * 60)); // 堆场各区
const bd = (b, x, y, z) => { const qx = Math.abs(x - b[0]) - b[3], qy = Math.abs(y - b[1]) - b[4], qz = Math.abs(z - b[2]) - b[5]; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0); };

const soft = (y, f, k) => (y - f > 24 * k ? y : f + k * Math.log1p(Math.exp((y - f) / k)));
/** 把镜头位置推到可停留的地方。p：{x,y,z}，就地修改 */
export function makeResolver(mech) {
  return function resolve(p, t) {
    const hs = []; for (let i = 0; i < HELIS; i++) hs.push(heli(i, t).pos);
    const F = (x, y, z) => { let d = mech(x, y, z) - 0.25; for (const b of BOX) d = Math.min(d, bd(b, x, y, z) - 1.6); for (const h of hs) d = Math.min(d, Math.hypot(x - h[0], (y - h[1]) * 1.6, z - h[2]) - 13.5); return d; };
    for (let k = 0; k < 24; k++) { const d = F(p.x, p.y, p.z); if (d >= -.01) break; const e = 0.45; let gx = F(p.x + e, p.y, p.z) - F(p.x - e, p.y, p.z), gy = F(p.x, p.y + e, p.z) - F(p.x, p.y - e, p.z), gz = F(p.x, p.y, p.z + e) - F(p.x, p.y, p.z - e), L = Math.hypot(gx, gy, gz); if (L < 1e-3) { gx = p.x; gy = 0.2; gz = p.z + 0.01; L = Math.hypot(gx, gy, gz) || 1; } const s = Math.max(0.12, -d) / L; p.x += gx * s; p.y += gy * s; p.z += gz * s; }
    const land = Math.min(1, Math.max(0, (QUAY_Z + 5 - p.z) / 3.4)), sea = seaH(p.x, p.z, t) + 1.25; p.y = soft(p.y, sea + (QUAY_Y + 1.5 - sea) * land, 0.45); return p;
  };
}
