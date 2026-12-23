// 贪心网格化：每个面输出为一个实例化四边形（12 字节）
// 布局: u16 x, y, z, (法线 | 材质<<8), (宽 | 高<<8), (角AO | 标志<<8)
// 标志: bit0..3 凸棱边, bit4 断裂面, bit5 邻近裂线
import { CS } from './grid.js';

const P = CS + 2;
const DC = 96; // 绘制分块尺寸

class QuadList {
  constructor() { this.data = new Uint16Array(6 * 256); this.n = 0; this.min = [1e9, 1e9, 1e9]; this.max = [-1e9, -1e9, -1e9]; }
  push(x, y, z, nm, wh, af) {
    if ((this.n + 1) * 6 > this.data.length) { const d = new Uint16Array(this.data.length * 2); d.set(this.data); this.data = d; }
    const o = this.n * 6, d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = nm; d[o + 4] = wh; d[o + 5] = af;
    this.n++;
  }
}

export function meshGrid(grid, parts = null) {
  const groups = new Map(); // key -> {part, list}
  const buf = new Uint8Array(P * P * P);
  const pbuf = parts ? new Uint8Array(P * P * P) : null;
  const mask = new Int32Array(CS * CS);
  const strides = [1, P, P * P];

  const chunkAt = (g, cx, cy, cz) => (cx < 0 || cy < 0 || cz < 0 || cx >= g.cx || cy >= g.cy || cz >= g.cz) ? 0 : g.chunks[cx + g.cx * (cy + g.cy * cz)];

  function fillPadded(g, out, cx, cy, cz) {
    out.fill(0);
    const bx = cx * CS - 1, by = cy * CS - 1, bz = cz * CS - 1;
    const c = chunkAt(g, cx, cy, cz);
    for (let z = 0; z < P; z++) {
      const inz = z > 0 && z < P - 1;
      for (let y = 0; y < P; y++) {
        const iny = y > 0 && y < P - 1;
        const row = P * (y + P * z);
        if (inz && iny) {
          if (typeof c === 'number') { if (c) out.fill(c, row + 1, row + 1 + CS); }
          else { const s = CS * ((y - 1) + CS * (z - 1)); out.set(c.subarray(s, s + CS), row + 1); }
          out[row] = g.getL(bx, by + y, bz + z);
          out[row + P - 1] = g.getL(bx + P - 1, by + y, bz + z);
        } else {
          for (let x = 0; x < P; x++) out[row + x] = g.getL(bx + x, by + y, bz + z);
        }
      }
    }
  }

  for (let cz = 0; cz < grid.cz; cz++)
    for (let cy = 0; cy < grid.cy; cy++)
      for (let cx = 0; cx < grid.cx; cx++) {
        const c = chunkAt(grid, cx, cy, cz);
        if (c === 0) continue;
        if (typeof c === 'number' && !parts) {
          const n = [chunkAt(grid, cx - 1, cy, cz), chunkAt(grid, cx + 1, cy, cz), chunkAt(grid, cx, cy - 1, cz), chunkAt(grid, cx, cy + 1, cz), chunkAt(grid, cx, cy, cz - 1), chunkAt(grid, cx, cy, cz + 1)];
          if (n.every((v) => typeof v === 'number' && v > 0)) continue;
        }
        fillPadded(grid, buf, cx, cy, cz);
        if (parts) fillPadded(parts, pbuf, cx, cy, cz);
        const base = [cx * CS, cy * CS, cz * CS];
        const gkey = ((base[0] / DC) | 0) + 64 * (((base[1] / DC) | 0) + 64 * ((base[2] / DC) | 0));

        for (let dir = 0; dir < 6; dir++) {
          const a = dir >> 1, sign = (dir & 1) ? -1 : 1;
          const ua = (a + 1) % 3, va = (a + 2) % 3;
          const sa = strides[a], su = strides[ua], sv = strides[va];
          const ns = sign * sa;
          for (let k = 0; k < CS; k++) {
            let any = false;
            for (let v = 0; v < CS; v++) {
              for (let u = 0; u < CS; u++) {
                const idx = (k + 1) * sa + (u + 1) * su + (v + 1) * sv;
                const m = buf[idx];
                let key = 0;
                if (m) {
                  const q = idx + ns;
                  const pid = pbuf ? pbuf[idx] : 0;
                  const nm = buf[q];
                  const diff = pbuf && nm && pbuf[q] !== pid;
                  if (!nm || diff) {
                    const solid = pbuf ? (i) => (buf[i] && pbuf[i] === pid ? 1 : 0) : null;
                    let l, r, d, t, ld, rd, lt, rt;
                    if (!solid) {
                      l = buf[q - su] ? 1 : 0; r = buf[q + su] ? 1 : 0; d = buf[q - sv] ? 1 : 0; t = buf[q + sv] ? 1 : 0;
                      ld = buf[q - su - sv] ? 1 : 0; rd = buf[q + su - sv] ? 1 : 0; lt = buf[q - su + sv] ? 1 : 0; rt = buf[q + su + sv] ? 1 : 0;
                    } else {
                      l = solid(q - su); r = solid(q + su); d = solid(q - sv); t = solid(q + sv);
                      ld = solid(q - su - sv); rd = solid(q + su - sv); lt = solid(q - su + sv); rt = solid(q + su + sv);
                    }
                    const c00 = (l && d) ? 0 : 3 - (l + d + ld);
                    const c10 = (r && d) ? 0 : 3 - (r + d + rd);
                    const c01 = (l && t) ? 0 : 3 - (l + t + lt);
                    const c11 = (r && t) ? 0 : 3 - (r + t + rt);
                    let flags = 0;
                    if (!diff) {
                      if (!l && !buf[idx - su]) flags |= 1;
                      if (!r && !buf[idx + su]) flags |= 2;
                      if (!d && !buf[idx - sv]) flags |= 4;
                      if (!t && !buf[idx + sv]) flags |= 8;
                      if (pbuf) {
                        if ((buf[idx - su] && pbuf[idx - su] !== pid) || (buf[idx + su] && pbuf[idx + su] !== pid) ||
                          (buf[idx - sv] && pbuf[idx - sv] !== pid) || (buf[idx + sv] && pbuf[idx + sv] !== pid)) flags |= 32;
                      }
                    } else flags |= 16;
                    key = 0x1000000 | m | ((c00 | (c10 << 2) | (c01 << 4) | (c11 << 6)) << 8) | (flags << 16);
                    any = true;
                  }
                }
                mask[u + CS * v] = key;
              }
            }
            if (!any) continue;
            for (let v = 0; v < CS; v++) {
              for (let u = 0; u < CS;) {
                const key = mask[u + CS * v];
                if (!key) { u++; continue; }
                const ao = (key >> 8) & 255;
                const c00 = ao & 3, c10 = (ao >> 2) & 3, c01 = (ao >> 4) & 3, c11 = (ao >> 6) & 3;
                const canU = c00 === c10 && c01 === c11, canV = c00 === c01 && c10 === c11;
                let pid = 0;
                if (pbuf) pid = pbuf[(k + 1) * sa + (u + 1) * su + (v + 1) * sv];
                let w = 1;
                if (canU) while (u + w < CS && mask[u + w + CS * v] === key && (!pbuf || pbuf[(k + 1) * sa + (u + w + 1) * su + (v + 1) * sv] === pid)) w++;
                let h = 1;
                if (canV) {
                  outer: while (v + h < CS) {
                    for (let i = 0; i < w; i++) {
                      if (mask[u + i + CS * (v + h)] !== key) break outer;
                      if (pbuf && pbuf[(k + 1) * sa + (u + i + 1) * su + (v + h + 1) * sv] !== pid) break outer;
                    }
                    h++;
                  }
                }
                for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) mask[u + i + CS * (v + j)] = 0;
                const pos = [0, 0, 0];
                pos[a] = base[a] + k; pos[ua] = base[ua] + u; pos[va] = base[va] + v;
                const gk = gkey * 256 + pid;
                let g = groups.get(gk);
                if (!g) { g = { part: pid, list: new QuadList() }; groups.set(gk, g); }
                const L = g.list;
                L.push(pos[0], pos[1], pos[2], dir | ((key & 255) << 8), w | (h << 8), ao | (((key >> 16) & 255) << 8));
                const ext = [0, 0, 0]; ext[a] = 1; ext[ua] = w; ext[va] = h;
                for (let q = 0; q < 3; q++) { L.min[q] = Math.min(L.min[q], pos[q]); L.max[q] = Math.max(L.max[q], pos[q] + ext[q]); }
                u += w;
              }
            }
          }
        }
      }

  const out = [];
  for (const g of groups.values()) {
    const L = g.list;
    out.push({ part: g.part, data: L.data.slice(0, L.n * 6), count: L.n, min: L.min, max: L.max });
  }
  return out;
}

// 大尺度环境遮蔽用的下采样占据体（每格 = scale³ 体素）
export function occupancy(grid, scale = 4) {
  const dx = Math.ceil(grid.nx / scale) + 2, dy = Math.ceil(grid.ny / scale) + 2, dz = Math.ceil(grid.nz / scale) + 2;
  const cnt = new Uint16Array(dx * dy * dz);
  for (let cz = 0; cz < grid.cz; cz++)
    for (let cy = 0; cy < grid.cy; cy++)
      for (let cx = 0; cx < grid.cx; cx++) {
        const c = grid.chunks[cx + grid.cx * (cy + grid.cy * cz)];
        if (c === 0) continue;
        for (let z = 0; z < CS; z++)
          for (let y = 0; y < CS; y++)
            for (let x = 0; x < CS; x++) {
              if (typeof c !== 'number' && !c[x + CS * (y + CS * z)]) continue;
              const gx = ((cx * CS + x) / scale | 0) + 1, gy = ((cy * CS + y) / scale | 0) + 1, gz = ((cz * CS + z) / scale | 0) + 1;
              if (gx < dx && gy < dy && gz < dz) cnt[gx + dx * (gy + dy * gz)]++;
            }
      }
  const out = new Uint8Array(dx * dy * dz);
  const full = scale * scale * scale;
  for (let i = 0; i < out.length; i++) out[i] = Math.min(255, Math.round(cnt[i] * 255 / full));
  return { data: out, dims: [dx, dy, dz], scale };
}
