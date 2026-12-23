// 体素陨石：噪声岩体 + 断层层理 + 裂隙空洞；目标岩体预先按裂面分块
import { VoxelGrid } from '../voxel/grid.js';
import { MAT } from '../voxel/materials.js';
import { fbm, vnoise, mulberry32 } from '../core/math.js';

// 返回 {grid, radius}
export function buildRock(seed, rx, ry, rz, opts = {}) {
  const rnd = mulberry32(seed);
  const R = Math.ceil(Math.max(rx, ry, rz) * 1.45) + 2;
  const g = new VoxelGrid(-R, -R, -R, R, R, R);
  const freq = 2.2 / Math.max(rx, ry, rz);
  const holes = [];
  const nh = opts.holes ?? 3;
  for (let i = 0; i < nh; i++) {
    const a = rnd() * Math.PI * 2, b = Math.acos(2 * rnd() - 1);
    const d = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
    const r = (0.22 + rnd() * 0.22) * Math.min(rx, ry, rz);
    holes.push({ c: [d[0] * rx * 0.92, d[1] * ry * 0.92, d[2] * rz * 0.92], r });
  }
  // 贯通孔
  const tunnels = [];
  if (opts.tunnel) {
    const c = [(rnd() - 0.5) * rx * 0.8, (rnd() - 0.5) * ry * 0.6, 0];
    const d = [rnd() - 0.5, rnd() - 0.5, 1];
    const l = Math.hypot(...d); tunnels.push({ c, d: d.map((v) => v / l), r: Math.min(rx, ry) * 0.17 });
  }
  const off = [rnd() * 100, rnd() * 100, rnd() * 100];
  // 断层平面
  const cuts = [];
  for (let i = 0; i < (opts.cuts ?? 4); i++) {
    const a = rnd() * Math.PI * 2, b = Math.acos(2 * rnd() - 1);
    cuts.push({ n: [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)], d: 0.72 + rnd() * 0.22 });
  }
  const strat = [rnd() - 0.5, 1, rnd() - 0.5];
  const sl = Math.hypot(...strat); strat.forEach((v, i) => (strat[i] = v / sl));
  const big = Math.max(rx, ry, rz);
  // 分块粗判断：按 8³ 块先判定是否整块在内/外
  const shape = (x, y, z) => {
    const u = x / rx, v = y / ry, w = z / rz;
    let r = Math.sqrt(u * u + v * v + w * w);
    const n1 = fbm(x * freq + off[0], y * freq + off[1], z * freq + off[2], 3) - 0.45;
    const n2 = vnoise(x * freq * 4.5 + off[1], y * freq * 4.5 + off[2], z * freq * 4.5 + off[0]) - 0.5;
    r += -n1 * 0.85 - n2 * 0.14;
    let s = 1 - r;
    for (const c of cuts) s = Math.min(s, c.d - (u * c.n[0] + v * c.n[1] + w * c.n[2]) - n2 * 0.06);
    return s;
  };
  const B = 4;
  for (let bz = -R; bz < R; bz += B)
    for (let by = -R; by < R; by += B)
      for (let bx = -R; bx < R; bx += B) {
        const s = shape(bx + B / 2, by + B / 2, bz + B / 2);
        const margin = (B * 1.8) / Math.min(rx, ry, rz);
        if (s < -margin) continue;
        for (let z = bz; z < Math.min(R, bz + B); z++)
          for (let y = by; y < Math.min(R, by + B); y++)
            for (let x = bx; x < Math.min(R, bx + B); x++) {
              const cx = x + 0.5, cy = y + 0.5, cz = z + 0.5;
              const sv = s > margin ? s : shape(cx, cy, cz);
              if (sv <= 0) continue;
              let empty = false;
              for (const h of holes) {
                const dx = cx - h.c[0], dy = cy - h.c[1], dz = cz - h.c[2];
                if (dx * dx + dy * dy + dz * dz < h.r * h.r * (0.8 + 0.4 * vnoise(x * 0.09, y * 0.09, z * 0.09))) { empty = true; break; }
              }
              if (empty) continue;
              for (const t of tunnels) {
                const px = cx - t.c[0], py = cy - t.c[1], pz = cz - t.c[2];
                const k = px * t.d[0] + py * t.d[1] + pz * t.d[2];
                const qx = px - t.d[0] * k, qy = py - t.d[1] * k, qz = pz - t.d[2] * k;
                if (qx * qx + qy * qy + qz * qz < t.r * t.r) { empty = true; break; }
              }
              if (empty) continue;
              // 裂隙：脊状噪声窄缝
              if (big > 26 && sv < 0.3) {
                const rn = Math.abs(vnoise(x * freq * 2.6 + off[2], y * freq * 2.6, z * freq * 2.6 + off[0]) - 0.5);
                if (rn < 0.018) continue;
              }
              // 材质：层理条带与暗缝
              const lay = x * strat[0] + y * strat[1] + z * strat[2] + (vnoise(x * 0.04, y * 0.04, z * 0.04) - 0.5) * big * 0.35;
              const band = Math.floor(lay / Math.max(4, big * 0.11));
              let m = band % 3 === 0 ? MAT.ROCK2 : MAT.ROCK;
              const d = vnoise(x * 0.11 + off[0], y * 0.11, z * 0.11);
              if (d > 0.66) m = MAT.ROCKD;
              else if (d < 0.2) m = MAT.ROCK2;
              if (vnoise(x * 0.3, y * 0.3 + off[1], z * 0.3) > 0.8) m = MAT.ORE;
              g.set(x, y, z, m);
            }
      }
  return { grid: g, radius: big };
}

// 按种子点（Voronoi，含扰动）分块，返回 parts 网格（值=块号+1）
export function fracture(grid, seeds, jitterScale = 0.05, jitter = 14) {
  const parts = new VoxelGrid(grid.ox, grid.oy, grid.oz, grid.ox + grid.nx, grid.oy + grid.ny, grid.oz + grid.nz);
  const centers = seeds.map(() => [0, 0, 0, 0]);
  for (let z = 0; z < grid.nz; z++)
    for (let y = 0; y < grid.ny; y++)
      for (let x = 0; x < grid.nx; x++) {
        if (!grid.getL(x, y, z)) continue;
        const wx = x + grid.ox + 0.5, wy = y + grid.oy + 0.5, wz = z + grid.oz + 0.5;
        const jx = (vnoise(wx * jitterScale, wy * jitterScale, wz * jitterScale) - 0.5) * jitter * 2;
        const jy = (vnoise(wx * jitterScale + 31, wy * jitterScale, wz * jitterScale) - 0.5) * jitter * 2;
        const jz = (vnoise(wx * jitterScale, wy * jitterScale + 57, wz * jitterScale) - 0.5) * jitter * 2;
        let best = 0, bd = 1e18;
        for (let i = 0; i < seeds.length; i++) {
          const s = seeds[i];
          const dx = wx + jx - s[0], dy = wy + jy - s[1], dz = wz + jz - s[2];
          const d = (dx * dx + dy * dy + dz * dz) * (s[3] || 1);
          if (d < bd) { bd = d; best = i; }
        }
        parts.set(wx - 0.5, wy - 0.5, wz - 0.5, best + 1);
        const c = centers[best]; c[0] += wx; c[1] += wy; c[2] += wz; c[3]++;
      }
  return { parts, centers: centers.map((c) => (c[3] ? [c[0] / c[3], c[1] / c[3], c[2] / c[3], c[3]] : [0, 0, 0, 0])) };
}

// 射线与体素求交（用于确定命中点）
export function raycast(grid, from, to) {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const L = Math.hypot(...d);
  for (let t = 0; t < L * 1.6; t += 0.7) {
    const p = [from[0] + (d[0] / L) * t, from[1] + (d[1] / L) * t, from[2] + (d[2] / L) * t];
    if (grid.get(p[0], p[1], p[2])) return p;
  }
  return to;
}
