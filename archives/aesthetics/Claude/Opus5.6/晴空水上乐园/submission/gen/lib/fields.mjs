// 距离场：水岸距离图（泡沫/湿边/焦散用）与镜头避障用的三维距离场
import { ISGLASS } from '../../shared/palette.js';
import { PARK } from '../../shared/layout.js';
function edt1(f, n, d, v, z) { let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20; for (let q = 1; q < n; q++) { let s; do { const r = v[k]; s = ((f[q] + q * q) - (f[r] + r * r)) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = 1e20; } k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = v[k]; d[q] = (q - r) * (q - r) + f[r]; } }
export function edt(mask, dims) { // mask!=0 处距离为 0；返回到最近 mask 的距离（格）
  const n = mask.length, g = new Float32Array(n); for (let i = 0; i < n; i++) g[i] = mask[i] ? 0 : 1e12; const mx = Math.max(...dims), f = new Float32Array(mx), d = new Float32Array(mx), v = new Int32Array(mx), z = new Float32Array(mx + 1); let st = 1;
  for (let a = 0; a < dims.length; a++) { const m = dims[a], block = st * m; for (let b = 0; b < n; b += block) for (let s = 0; s < st; s++) { for (let q = 0; q < m; q++) f[q] = g[b + s + q * st]; edt1(f, m, d, v, z); for (let q = 0; q < m; q++) g[b + s + q * st] = d[q]; } st = block; }
  for (let i = 0; i < n; i++) g[i] = Math.sqrt(g[i]); return g;
}
export function waterMaps(ctx) {
  const G = ctx.G, S = 0.25, nx = (PARK.x1 - PARK.x0) / S, nz = (PARK.z1 - PARK.z0) / S, wet = new Uint8Array(nx * nz), lev = new Float32Array(nx * nz), A = new Uint8Array(nx * nz * 4), B = new Uint8Array(nx * nz * 4);
  const gk = (i, j) => (i + Math.round((PARK.x0 - G.x0) / S)) + (j + Math.round((PARK.z0 - G.z0) / S)) * G.nx;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = gk(i, j), o = i + j * nx; lev[o] = G.lev[k]; wet[o] = G.lev[k] > -50 && G.h[k] < G.lev[k] - 0.01 ? 1 : 0; }
  const dry = wet.map(v => 1 - v), dIn = edt(dry, [nx, nz]), dOut = edt(wet, [nx, nz]);
  // 陆地格也写上最近水面的高度（湿边、溅水高度判断）
  const near = lev.slice(); for (let it = 0; it < 6; it++) { const c = near.slice(); for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = i + j * nx; if (c[o] < -50) near[o] = Math.max(c[o - 1], c[o + 1], c[o - nx], c[o + nx]); } }
  const src = new Float32Array(nx * nz), fx = new Float32Array(nx * nz), fz = new Float32Array(nx * nz);
  const riv = ctx.river, L = riv.length - 1;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = gk(i, j), o = i + j * nx; if (G.body[k] === 2) { const s = G.rs[k], a = riv[(s + L - 3) % L], b = riv[(s + 3) % L], l = Math.hypot(b[0] - a[0], b[2] - a[2]); fx[o] = (b[0] - a[0]) / l * 1.35; fz[o] = (b[2] - a[2]) / l * 1.35; } }
  for (const e of ctx.foamSrc) { const r = e.r * 1.6 + (e.len || 0); for (let j = Math.max(0, Math.floor((e.z - r - PARK.z0) / S)); j < Math.min(nz, (e.z + r - PARK.z0) / S); j++) for (let i = Math.max(0, Math.floor((e.x - r - PARK.x0) / S)); i < Math.min(nx, (e.x + r - PARK.x0) / S); i++) { const x = PARK.x0 + (i + 0.5) * S - e.x, z = PARK.z0 + (j + 0.5) * S - e.z, dx = e.dx || 0, dz = e.dz || 0; let al = x * dx + z * dz, la = Math.hypot(x - al * dx, z - al * dz); if (e.len && al > 0) al = Math.max(0, al - e.len * 0.7) * 1.5 ; const d = Math.hypot(al, la) / e.r, w = Math.max(0, 1 - d / 1.5), o = i + j * nx; if (w <= 0 || !wet[o]) continue; src[o] = Math.max(src[o], w * (e.w ?? 1)); if (e.v) { const rr = Math.hypot(x, z) || 1; fx[o] += (dx * 0.8 + x / rr * 0.35) * e.v * w; fz[o] += (dz * 0.8 + z / rr * 0.35) * e.v * w; } } }
  const c8 = v => Math.max(0, Math.min(255, Math.round(v)));
  for (let o = 0; o < nx * nz; o++) { const d = wet[o] ? (dIn[o] - 0.5) * S : -(dOut[o] - 0.5) * S; A[o * 4] = c8(128 + d * 16); A[o * 4 + 1] = near[o] > -50 ? c8((near[o] + 4) * 14) : 0; A[o * 4 + 2] = c8(src[o] * 255); A[o * 4 + 3] = wet[o] ? 255 : 0; B[o * 4] = c8(128 + fx[o] * 32); B[o * 4 + 1] = c8(128 + fz[o] * 32); B[o * 4 + 2] = ctx.aoMap ? ctx.aoMap[o] : 255; B[o * 4 + 3] = 255; }
  return { nx, nz, A, B };
}
export function collision(W, F) {
  const c = 1, nx = PARK.x1 - PARK.x0, ny = PARK.y1 - PARK.y0, nz = PARK.z1 - PARK.z0, m = new Uint8Array(nx * ny * nz);
  for (const g of [W, F]) { const q = Math.round(c / g.vs); for (let ci = 0; ci < g.table.length; ci++) { const t = g.table[ci]; if (t === -1) continue; const X = g.o[0] + (ci % g.n[0]) * 16, Y = g.o[1] + (Math.floor(ci / g.n[0]) % g.n[1]) * 16, Z = g.o[2] + Math.floor(ci / (g.n[0] * g.n[1])) * 16; for (let z = 0; z < 16; z++) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { if (t >= 0 && !g.data[t * 4096 + (x | (y << 4) | (z << 8))]) continue; const a = Math.floor((X + x) / q) - PARK.x0, b = Math.floor((Y + y) / q) - PARK.y0, d = Math.floor((Z + z) / q) - PARK.z0; if (a >= 0 && b >= 0 && d >= 0 && a < nx && b < ny && d < nz) m[a + nx * (b + ny * d)] = 1; } } }
  const d = edt(m, [nx, ny, nz]), o = new Uint8Array(m.length); for (let i = 0; i < o.length; i++) o[i] = m[i] ? 0 : Math.min(255, Math.round((d[i] - 0.5) * 24)); return { nx, ny, nz, data: o };
}
