// 共同网格：1 体素 = 1 世界单位。模型在整数坐标里用体块运算搭建，按 z 分段在多个 Worker 中并行生成。
import { M, IS_GLASS, EM_GROUP, EM_STR } from '../materials.js';
export class Grid {
  // 模型范围 [ox,ox+nx) 等；本实例只存 z∈[c0-1,c1+1)
  constructor(def, c0, c1) {
    const [x0, y0, z0, x1, y1, z1] = def.bounds;
    this.x0 = x0; this.y0 = y0; this.z0 = c0 - 1; this.nx = x1 - x0; this.ny = y1 - y0; this.nz = c1 - c0 + 2;
    this.x1 = x1; this.y1 = y1; this.z1 = c1 + 1; this.c0 = c0; this.c1 = c1; this.mz0 = z0; this.mz1 = z1; this.mirror = !!def.mirror;
    this.d = new Uint8Array(this.nx * this.ny * this.nz); this.sy = this.nx; this.sz = this.nx * this.ny;
  }
  i(x, y, z) { return (x - this.x0) + this.sy * (y - this.y0) + this.sz * (z - this.z0); }
  inside(x, y, z) { return x >= this.x0 && x < this.x1 && y >= this.y0 && y < this.y1 && z >= this.z0 && z < this.z1 && z >= this.mz0 && z < this.mz1; }
  set(x, y, z, m) { if (this.inside(x, y, z)) this.d[this.i(x, y, z)] = m; }
  get(x, y, z) { return this.inside(x, y, z) ? this.d[this.i(x, y, z)] : 0; }
  // 半开区间体块；坐标自动取整、排序、裁切
  box(x0, y0, z0, x1, y1, z1, m) {
    x0 = Math.max(Math.round(x0), this.x0); y0 = Math.max(Math.round(y0), this.y0); z0 = Math.max(Math.round(z0), this.z0, this.mz0);
    x1 = Math.min(Math.round(x1), this.x1); y1 = Math.min(Math.round(y1), this.y1); z1 = Math.min(Math.round(z1), this.z1, this.mz1);
    if (x1 <= x0) return;
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) { const a = this.i(x0, y, z); this.d.fill(m, a, a + x1 - x0); }
  }
  // 中心 + 半尺寸
  cbox(cx, cy, cz, hx, hy, hz, m) { this.box(cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz, m); }
  // 逐格函数：fn(x,y,z,old) → 材质，或 -1 保持
  fill(x0, y0, z0, x1, y1, z1, fn) {
    x0 = Math.max(Math.floor(x0), this.x0); y0 = Math.max(Math.floor(y0), this.y0); z0 = Math.max(Math.floor(z0), this.z0, this.mz0);
    x1 = Math.min(Math.ceil(x1), this.x1); y1 = Math.min(Math.ceil(y1), this.y1); z1 = Math.min(Math.ceil(z1), this.z1, this.mz1);
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) { let a = this.i(x0, y, z); for (let x = x0; x < x1; x++, a++) { const m = fn(x, y, z, this.d[a]); if (m >= 0) this.d[a] = m; } }
  }
  // 空心框（xy 截面）
  frame(x0, y0, z0, x1, y1, z1, t, m) { this.box(x0, y0, z0, x1, y0 + t, z1, m); this.box(x0, y1 - t, z0, x1, y1, z1, m); this.box(x0, y0, z0, x0 + t, y1, z1, m); this.box(x1 - t, y0, z0, x1, y1, z1, m); }
}
const AX = [[0, 1, 2], [1, 2, 0], [2, 0, 1]]; // 法线轴, u, v
export function mesh(g) {
  const { nx, ny, d } = g, dims = [nx, ny, g.nz], str = [1, g.sy, g.sz];
  const lo = [0, 0, 1], hi = [nx, ny, g.nz - 1];
  const zoff = g.z0 - g.mz0;
  let cap = 1 << 18, out = new Uint32Array(cap), n = 0; const gl = []; // 玻璃单独收集
  const emit = (axis, u, v, s, pos, a, b, w, h, m) => {
    const face = axis * 2 + (s > 0 ? 0 : 1), glass = IS_GLASS[m];
    const c = [0, 0, 0]; const pts = [];
    for (let k = 0; k < 4; k++) {
      const du = (k === 1 || k === 2) ? 1 : 0, dv = k >= 2 ? 1 : 0;
      c[axis] = pos; c[u] = a + du * w; c[v] = b + dv * h;
      pts.push((c[0] | (c[1] << 10) | ((c[2] + zoff) << 20)) >>> 0, (m | (face << 8) | (du << 11) | (dv << 12)) >>> 0);
    }
    const ord = s > 0 ? [0, 1, 2, 3] : [0, 3, 2, 1];
    if (glass) { for (const o of ord) gl.push(pts[o * 2], pts[o * 2 + 1]); return; }
    if (n + 8 > cap) { cap *= 2; const t = new Uint32Array(cap); t.set(out); out = t; }
    for (const o of ord) { out[n++] = pts[o * 2]; out[n++] = pts[o * 2 + 1]; }
  };
  for (let ax = 0; ax < 3; ax++) {
    const [w0, u, v] = AX[ax], nu = dims[u], nv = dims[v], su = str[u], sv = str[v], sw = str[w0], mask = new Uint8Array(nu * nv);
    for (let s = -1; s <= 1; s += 2) for (let p = lo[w0]; p < hi[w0]; p++) {
      const q = p + s, edge = q < 0 || q >= dims[w0];
      const mir = edge && w0 === 0 && q < 0 && g.mirror; if (mir) continue; // 镜像面相接，不出面
      let any = false; const ulo = lo[u], uhi = hi[u], vlo = lo[v], vhi = hi[v];
      for (let b = vlo; b < vhi; b++) {
        let i = p * sw + b * sv + ulo * su, mi = b * nu + ulo;
        for (let a = ulo; a < uhi; a++, i += su, mi++) {
          const m = d[i]; let r = 0;
          if (m) { const o = edge ? 0 : d[i + s * sw]; if (o === 0 || (IS_GLASS[o] && !IS_GLASS[m])) { r = m; any = true; } }
          mask[mi] = r;
        }
      }
      if (!any) continue;
      const pos = s > 0 ? p + 1 : p;
      for (let b = vlo; b < vhi; b++) for (let a = ulo; a < uhi;) {
        const m = mask[b * nu + a]; if (!m) { a++; continue; }
        let w = 1; while (a + w < uhi && mask[b * nu + a + w] === m) w++;
        let h = 1; outer: while (b + h < vhi) { const r = (b + h) * nu + a; for (let k = 0; k < w; k++) if (mask[r + k] !== m) break outer; h++; }
        for (let k = 0; k < h; k++) mask.fill(0, (b + k) * nu + a, (b + k) * nu + a + w);
        emit(w0, u, v, s, pos, a, b, w, h, m); a += w;
      }
    }
  }
  return { opaque: out.slice(0, n), glass: new Uint32Array(gl) };
}
// 光照体：f 倍降采样，rgb=三组发光占比，a=不透明度
export function volume(g, f) {
  const vx = Math.ceil(g.nx / f), vy = Math.ceil(g.ny / f), vz = Math.ceil((g.c1 - g.c0) / f), o = new Uint8Array(vx * vy * vz * 4);
  const cnt = new Uint16Array(vx * vy), em = [new Float32Array(vx * vy), new Float32Array(vx * vy), new Float32Array(vx * vy)], inv = 1 / (f * f * f);
  for (let k = 0; k < vz; k++) {
    cnt.fill(0); em[0].fill(0); em[1].fill(0); em[2].fill(0);
    for (let dz = 0; dz < f; dz++) {
      const z = k * f + dz + 1; if (z >= g.nz - 1) break;
      for (let y = 0; y < g.ny; y++) { let i = z * g.sz + y * g.sy; const r = ((y / f) | 0) * vx; for (let x = 0; x < g.nx; x++, i++) { const m = g.d[i]; if (!m) continue; const c = r + ((x / f) | 0); cnt[c] += IS_GLASS[m] ? 0 : 1; if (EM_STR[m] > 0) em[EM_GROUP[m]][c] += EM_STR[m]; } }
    }
    for (let c = 0; c < vx * vy; c++) {
      const a = cnt[c] * inv, t = (k * vx * vy + c) * 4;
      const e = q => Math.min(255, Math.round(255 * Math.sqrt(Math.min(1, em[q][c] * inv * 1.6))));
      o[t] = e(0); o[t + 1] = e(1); o[t + 2] = e(2); o[t + 3] = Math.round(255 * Math.min(1, Math.pow(a, 0.75)));
    }
  }
  return { vx, vy, vz, data: o };
}
