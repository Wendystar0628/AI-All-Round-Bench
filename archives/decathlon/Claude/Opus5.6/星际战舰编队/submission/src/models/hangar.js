// 贯通式机库：位于舷外舱体内，首尾两口相通，两层泊位、跨舱桥架、二重舱框、维修构架。
import { M } from '../materials.js';
export const HANGAR = { x: 212, z0: 216, z1: 622, hw: 50, y0: -30, y1: 34 };
export const BERTH_Z = []; for (let z = 240; z < 600; z += 44) BERTH_Z.push(z + 22);
export function hangar(g) {
  const H = HANGAR, cx = H.x, { z0, z1, hw, y0, y1 } = H;
  // 掏空，内壁自带壳层
  g.fill(cx - hw - 6, y0 - 6, z0 - 40, cx + hw + 6, y1 + 6, z1 + 20, (x, y, z) => {
    const X = Math.abs(x + 0.5 - cx), dy = Math.max(y0 - y, y - y1 + 1), ch = X + Math.max(0, y - y1 + 13) - hw; const d = Math.max(X - hw, dy, y > y1 - 13 ? ch : -99);
    if (d < 0) return 0; if (z < z0 || z >= z1) return -1; if (d < 5) return d < 1 ? ((z - z0) % 44 < 6 ? M.WALL : M.WALL2) : M.DEEP; return -1;
  });
  // 地面：中央航道、导引灯、横缝
  g.fill(cx - hw, y0 - 2, z0 - 6, cx + hw, y0 + 1, z1 + 6, (x, y, z) => {
    const X = Math.abs(x + 0.5 - cx); const bay = Math.abs(((z - z0 - 24 + 440) % 44) - 22); if (y === y0) { if (X > 26 && X < 29) return z % 3 === 0 ? -1 : M.BRONZE; if (X > 22 && X < 25) return z % 11 < 7 ? (X > 23 && X < 24.6 ? M.GUIDE : M.GRAPH) : M.GRAPH; return -1; }
    if (X < 2) return z % 22 < 13 ? M.GUIDE : M.FLOOR2; if (X > 6 && X < 22 && bay > 12 && bay < 14.5 && ((X + 100) | 0) % 5 < 3) return M.ICE_DIM; if (X > 6 && X < 9 && z % 44 < 2) return M.GUIDE; if (z % 22 === 0) return M.DEEP; if (X > 10 && X < 12) return M.DEEP2; return X < 23 ? ((z - z0) % 44 < 22 ? M.FLOOR2 : M.FLOOR) : M.FLOOR;
  });
  // 两层泊位
  for (const zc of BERTH_Z) for (const s of [-1, 1]) {
    const bx = (a, b, y, yy, za, zb, m) => s > 0 ? g.box(cx + a, y, za, cx + b, yy, zb, m) : g.box(cx - b, y, za, cx - a, yy, zb, m);
    const a = zc - 22, b = zc + 22;
    g.fill(s > 0 ? cx + 29 : cx - hw, y0, a - 3, s > 0 ? cx + hw : cx - 29, y1 - 10, a + 3, (x, y, z) => { // 隔框：两层叉拱开口，泊位之间前后贯通
      const X = Math.abs(x + .5 - cx), Yb = y - y0 < 30 ? y - y0 : y - y0 - 30, dz = Math.abs(z + .5 - a), e = Math.max(Math.abs(X - 40.5) - 6.5, Yb - 20, (Math.abs(X - 40.5) + (Yb - 20) * .9) - 3.5), up = y - y0 >= 30; if (y - y0 >= 28 && y - y0 < 30) return -1;
      if (e < 0) return -1; if (e < 1) return dz < 1 ? (up ? M.ICE_DIM : M.GOLD_DIM) : dz < 2.2 ? M.STEEL : M.GRAPH; if (dz > 2) return e < 2 ? M.SHELL2 : -1; if (dz > 1 && (Math.floor(y / 5) % 2 === 0 || X > 48)) return M.GRAPH; return M.WALL; }); bx(27, 31, y0, y1 - 6, a - 3, a + 3, M.GRAPH); bx(28, 32, y0, y1 - 6, a - 4, a - 3, M.BRONZE); bx(28, 32, y0, y1 - 6, a + 3, a + 4, M.BRONZE); bx(26, 27, y0 + 4, y0 + 22, a, a + 1, M.GOLD_DIM); bx(26, 27, y0 + 34, y0 + 48, a, a + 1, M.GOLD_DIM); // 隔框
    bx(29, hw, y0 + 28, y0 + 30, a, b, M.WALL2); bx(28, 30, y0 + 27, y0 + 30, a, b, M.GRAPH); bx(28, 29, y0 + 29, y0 + 30, a, b, M.STEEL); bx(29, 30, y0 + 26, y0 + 27, a + 6, b - 6, M.GOLD_DIM); bx(36, 44, y0 + 27, y0 + 28, a + 10, b - 10, M.ICE_DIM); // 上层甲板
    bx(28, hw, y0 + 53, y0 + 55, a, b, M.WALL2); bx(36, 44, y0 + 52, y0 + 53, a + 10, b - 10, M.ICE_DIM);
    for (const yb of [y0, y0 + 30]) { // 泊位内
      bx(33, 47, yb, yb + 1, zc - 17, zc + 17, M.FLOOR2); bx(34, 36, yb + 1, yb + 3, zc - 12, zc - 6, M.BRONZE); bx(44, 46, yb + 1, yb + 3, zc - 12, zc - 6, M.BRONZE); bx(34, 36, yb + 1, yb + 3, zc + 5, zc + 11, M.BRONZE); bx(44, 46, yb + 1, yb + 3, zc + 5, zc + 11, M.BRONZE);
      bx(hw - 1, hw, yb + 8, yb + 10, zc - 16, zc + 16, yb > y0 ? M.ICE : M.ICE_DIM); bx(hw - 2, hw, yb + 4, yb + 6, zc - 18, zc + 18, M.DEEP2);
      for (let k = -2; k <= 2; k++) { bx(hw - 2, hw, yb + 3, yb + 25, zc + k * 8 - 1, zc + k * 8 + 1, M.GRAPH); if (k < 2) { bx(hw - 1, hw, yb + 12, yb + 23, zc + k * 8 + 1, zc + k * 8 + 7, M.DEEP2); const lit = (k + (yb > y0 ? 1 : 0) + Math.round(zc / 44)) % 3; bx(hw - 1, hw, yb + 14, yb + 21, zc + k * 8 + 2, zc + k * 8 + 6, lit === 0 ? M.WIN : lit === 1 ? M.DEEP : M.WALL2); if (lit === 1) for (let q = 0; q < 3; q++) bx(hw - 2, hw, yb + 15 + q * 2, yb + 16 + q * 2, zc + k * 8 + 2, zc + k * 8 + 6, M.STEEL); } }
      bx(hw - 5, hw - 2, yb + 23, yb + 25, a + 3, b - 3, M.BRONZE); bx(hw - 4, hw - 2, yb + 11, yb + 12, a + 4, b - 4, M.STEEL); bx(hw - 7, hw - 1, yb + 1, yb + 7, b - 9, b - 5, M.WALL); bx(hw - 8, hw - 7, yb + 3, yb + 5, b - 9, b - 5, M.GOLD); bx(hw - 6, hw - 1, yb + 1, yb + 11, a + 4, a + 7, M.WALL2); // 贴墙管路与储能柜
      // 抽象维修臂：折臂由隔框伸向泊位
      const up = yb + 23; for (const [az, dz] of yb > y0 ? [[a + 4, 1], [b - 4, -1]] : [[a + 4, 1]]) { const bz = (p, q) => dz > 0 ? [az + p, az + q] : [az - q, az - p]; const B = (x0, x1, ya, yc, p, q, m) => { const [u, v] = bz(p, q); bx(x0, x1, ya, yc, u, v, m); };
        B(28, 31, yb + 1, up + 2, 0, 3, M.GRAPH); B(27, 32, yb + 1, yb + 4, -1, 3, M.WALL2); B(27, 32, up - 3, up + 2, -1, 4, M.SHELL2); B(32, 40, up - 1, up + 1, 0, 3, M.BRONZE); B(38, 42, up - 3, up + 2, -1, 5, M.SHELL2); // 立柱、肩节、横臂
        B(39, 41, up - 2, up, 5, 10, M.BRONZE); B(38, 42, up - 4, up + 1, 9, 13, M.SHELL2); B(39, 41, up - 5, up - 4, 10, 12, M.STEEL); B(38, 42, up - 6, up - 5, 9, 13, yb > y0 ? M.ICE : M.GOLD); }
    }
  }
  // 侧壁通空长窗（上层泊位之间）
  for (let i = 0; i < 4; i++) { const zc = BERTH_Z[1 + i * 2]; for (const s of [-1, 1]) g.fill(s > 0 ? cx + hw - 2 : cx - hw - 24, y0 + 33, zc - 16, s > 0 ? cx + hw + 24 : cx - hw + 2, y0 + 47, zc + 16, (x, y, z, o) => { const e = Math.min(z - zc + 16, zc + 15 - z, y - y0 - 33, y0 + 46 - y); return e < 2 ? (o ? M.BRONZE : -1) : 0; }); }
  // 二重舱框：两道厚门，把机库分为三段
  for (const zc of [350, 482]) g.fill(cx - hw, y0, zc - 11, cx + hw, y1, zc + 11, (x, y, z) => {
    const X = Math.abs(x + 0.5 - cx), Y = y + 0.5 - 2, dz = Math.abs(z + 0.5 - zc), ix = 33 + (dz > 8 ? 5 : dz > 4 ? 2 : 0), iy = 25 + (dz > 8 ? 4 : dz > 4 ? 2 : 0); const d = Math.max(X - ix, Math.abs(Y) - iy, X + Math.abs(Y) - ix - iy + 13);
    if (y < y0 + 4 && X < 33) return y < y0 + 1 ? -1 : (dz < 6 && y < y0 + 2 ? M.DEEP2 : 0); if (d < 0) return 0; if (d < 2 && dz < 1.5) return M.GOLD; if (d < 2.5) return M.BRONZE; if (dz > 8) return d < 7 ? M.SHELL2 : M.WALL; return (Math.floor(Y + 100) % 7 < 2) && dz > 6 ? M.DEEP2 : M.WALL;
  });
  // 顶部纵梁与跨舱桥架
  for (const x of [-20, 14]) { g.box(cx + x, y1 - 5, z0 + 4, cx + x + 6, y1 - 2, z1 - 4, M.DEEP2); g.box(cx + x + 2, y1 - 6, z0 + 4, cx + x + 4, y1 - 5, z1 - 4, M.GOLD_DIM); }
  for (let z = z0 + 8; z < z1 - 8; z += 22) { g.box(cx - 40, y1 - 4, z, cx + 40, y1, z + 4, M.WALL2); }
  for (const zc of [272, 404, 440, 548]) { // 桥架：双弦桁架 + 走台灯
    g.box(cx - 30, 14, zc - 5, cx + 30, 16, zc + 5, M.WALL); g.box(cx - 30, 22, zc - 5, cx + 30, 24, zc - 3, M.STEEL); g.box(cx - 30, 22, zc + 3, cx + 30, 24, zc + 5, M.STEEL);
    for (let k = -30; k < 30; k += 10) { g.box(cx + k, 16, zc - 5, cx + k + 2, 22, zc - 3, M.BRONZE); g.box(cx + k, 16, zc + 3, cx + k + 2, 22, zc + 5, M.BRONZE); }
    g.box(cx - 28, 13, zc - 1, cx + 28, 14, zc + 1, M.GUIDE); g.box(cx - 5, 9, zc - 3, cx + 5, 14, zc + 3, M.DEEP2); g.box(cx - 3, 8, zc - 2, cx + 3, 9, zc + 2, M.ICE); // 悬吊工位
  }
  // 门口灯环
  for (const zc of [z0 + 2, z1 - 4]) g.fill(cx - hw, y0, zc, cx + hw, y1, zc + 2, (x, y, z) => { const X = Math.abs(x + 0.5 - cx), Y = Math.abs(y + 0.5 - 2), d = Math.max(X - hw, Y - 32, X + Y - 70); return d > -2 ? M.GOLD : -1; });
}
