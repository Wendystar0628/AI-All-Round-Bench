// 环境光体积：每个 2m 网格点向四周投射光线，得到天空可见度与一次反弹光（L1 球谐）。
import { MATS, ISGLASS, hex2rgb, T } from '../../shared/palette.js';
import { SUN, PARK } from '../../shared/layout.js';
const lin = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
const ALB = new Float32Array(1024 * 3), GLOW = new Uint8Array(1024);
for (const m of MATS) { const c = hex2rgb(m.color).map(lin); ALB.set(c, m.id * 3); GLOW[m.id] = m.t === T.glow ? 1 : 0; }
export const AMB = { cell: 2, nx: (PARK.x1 - PARK.x0) / 2, ny: (PARK.y1 - PARK.y0) / 2, nz: (PARK.z1 - PARK.z0) / 2 };
export const E_SUN = [0.64, 0.60, 0.53], NR = 96, SCALE = 1.4;
const DIRS = []; for (let i = 0; i < NR; i++) { const y = 1 - 2 * (i + 0.5) / NR, r = Math.sqrt(1 - y * y), a = i * 2.399963229728653; DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
export const skyRad = y => { const t = Math.pow(Math.max(0, y), 0.55); return [0.80 - 0.36 * t, 0.92 - 0.27 * t, 1.04 - 0.08 * t]; };

// 在粗网格里走体素（DDA，空区块整块跳过）；返回材质，命中信息写入 hit
export const hit = { x: 0, y: 0, z: 0, ax: 0, sg: 0, t: 0 };
export function trace(g, ox, oy, oz, dx, dy, dz, maxT) {
  const s = g.vs; let x = ox / s, y = oy / s, z = oz / s, t = 0; const mt = maxT / s;
  const ix = dx !== 0 ? 1 / dx : 1e9, iy = dy !== 0 ? 1 / dy : 1e9, iz = dz !== 0 ? 1 / dz : 1e9; let ax = 1; const E = 1e-4;
  for (let k = 0; k < 400 && t < mt; k++) {
    const px = x + dx * t, py = y + dy * t, pz = z + dz * t, vx = Math.floor(px), vy = Math.floor(py), vz = Math.floor(pz);
    const ci = g.ci(vx, vy, vz); let lo, hi, S = 1, bx = vx, by = vy, bz = vz;
    if (ci < 0) return 0; const c = g.table[ci];
    if (c === -2) { hit.x = px * s; hit.y = py * s; hit.z = pz * s; hit.ax = ax; hit.t = t * s; return g.solid; }
    if (c === -1) { S = 16; bx = Math.floor((vx - g.o[0]) / 16) * 16 + g.o[0]; by = Math.floor((vy - g.o[1]) / 16) * 16 + g.o[1]; bz = Math.floor((vz - g.o[2]) / 16) * 16 + g.o[2]; }
    else { const m = g.data[c * 4096 + (((vx - g.o[0]) & 15) | (((vy - g.o[1]) & 15) << 4) | (((vz - g.o[2]) & 15) << 8))]; if (m && !ISGLASS[m]) { hit.x = px * s; hit.y = py * s; hit.z = pz * s; hit.ax = ax; hit.t = t * s; return m; } }
    const tx = ((dx > 0 ? bx + S : bx) - x) * ix, ty = ((dy > 0 ? by + S : by) - y) * iy, tz = ((dz > 0 ? bz + S : bz) - z) * iz;
    let nt; if (tx < ty && tx < tz) { nt = tx; ax = 0; } else if (ty < tz) { nt = ty; ax = 1; } else { nt = tz; ax = 2; } t = Math.max(t + E, nt + E);
  } return 0;
}
export function ambientSlab(g, zi0, zi1) {
  const { nx, ny, nz, cell } = AMB, out = new Float32Array(nx * ny * (zi1 - zi0) * 9); let o = 0;
  const off = [[0, 0, 0], [0, 0.7, 0], [0.7, 0, 0], [-0.7, 0, 0], [0, 0, 0.7], [0, 0, -0.7], [0, -0.7, 0]];
  for (let k = zi0; k < zi1; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, o += 9) {
    let px = PARK.x0 + (i + 0.5) * cell, py = PARK.y0 + (j + 0.5) * cell, pz = PARK.z0 + (k + 0.5) * cell, ok = false;
    for (const q of off) { const m = g.at(px + q[0], py + q[1], pz + q[2]); if (!m || ISGLASS[m]) { px += q[0]; py += q[1]; pz += q[2]; ok = true; break; } }
    if (!ok) { out[o] = -1; continue; }
    let r = 0, G = 0, b = 0, xl = 0, zl = 0, yr = 0, yg = 0, yb = 0, sv = 0;
    for (const d of DIRS) {
      const m = trace(g, px, py, pz, d[0], d[1], d[2], 70); let lr, lg, lb;
      if (!m) { if (d[1] > 0) { const c = skyRad(d[1]); lr = c[0]; lg = c[1]; lb = c[2]; sv++; } else { lr = 0.42; lg = 0.62; lb = 0.66; } }
      else {
        const hx = hit.x, hy = hit.y, hz = hit.z, ax = hit.ax, sg = -Math.sign(d[ax]) || 1, nl = SUN[ax] * sg; let e = 0;
        if (nl > 0) { const q = [hx, hy, hz]; q[ax] += sg * 0.06; if (!trace(g, q[0], q[1], q[2], SUN[0], SUN[1], SUN[2], 90)) e = nl; }
        const amb = 0.36 + (ax === 1 && sg > 0 ? 0.16 : 0), a = m * 3, gl = !GLOW[m] ? 0 : hx > -84 && hx < -48 && hz > -32 && hz < -20 && hy < 4.5 ? 5 : 1.2; // 隧道里的水晶把岩壁照亮
        lr = ALB[a] * (E_SUN[0] * e + amb * 0.92 + gl); lg = ALB[a + 1] * (E_SUN[1] * e + amb + gl); lb = ALB[a + 2] * (E_SUN[2] * e + amb * 1.12 + gl);
      }
      r += lr; G += lg; b += lb; const l = 0.3 * lr + 0.55 * lg + 0.15 * lb; xl += l * d[0]; zl += l * d[2]; yr += lr * d[1]; yg += lg * d[1]; yb += lb * d[1];
    }
    const f = 1 / NR; out[o] = r * f; out[o + 1] = G * f; out[o + 2] = b * f; out[o + 3] = 2 * xl * f; out[o + 4] = 2 * yr * f; out[o + 5] = 2 * yg * f; out[o + 6] = 2 * yb * f; out[o + 7] = 2 * zl * f; out[o + 8] = sv / (NR / 2);
  } return out;
}
export function encodeAmbient(v) { // 无效格扩散填充后编码为两张 RGBA8 体纹理
  const { nx, ny, nz } = AMB, n = nx * ny * nz, bad = new Uint8Array(n); for (let i = 0; i < n; i++) bad[i] = v[i * 9] < 0 ? 1 : 0;
  for (let it = 0; it < 4; it++) { const fix = []; for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let x = 0; x < nx; x++, i++) if (bad[i]) { const s = new Float32Array(9); let c = 0; for (const [a, b, d] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const X = x + a, Y = j + b, Z = k + d; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue; const q = X + nx * (Y + ny * Z); if (!bad[q]) { const w = b > 0 ? 3 : 1; for (let e = 0; e < 9; e++) s[e] += v[q * 9 + e] * w; c += w; } } if (c) fix.push([i, s, c]); } for (const [i, s, c] of fix) { for (let e = 0; e < 9; e++) v[i * 9 + e] = s[e] / c; bad[i] = 0; } }
  const A = new Uint8Array(n * 4), B = new Uint8Array(n * 4), u = x => Math.max(0, Math.min(255, Math.round(x * 255)));
  for (let i = 0; i < n; i++) { const o = i * 9; if (bad[i]) { for (let e = 0; e < 9; e++) v[o + e] = [0.3, 0.34, 0.4, 0, 0, 0, 0, 0, 0][e]; } A[i * 4] = u(v[o] / SCALE); A[i * 4 + 1] = u(v[o + 1] / SCALE); A[i * 4 + 2] = u(v[o + 2] / SCALE); A[i * 4 + 3] = u(v[o + 3] / SCALE * 0.5 + 0.5); B[i * 4] = u(v[o + 4] / SCALE * 0.5 + 0.5); B[i * 4 + 1] = u(v[o + 5] / SCALE * 0.5 + 0.5); B[i * 4 + 2] = u(v[o + 6] / SCALE * 0.5 + 0.5); B[i * 4 + 3] = u(v[o + 7] / SCALE * 0.5 + 0.5); }
  return [A, B];
}
