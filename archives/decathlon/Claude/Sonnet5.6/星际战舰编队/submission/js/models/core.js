// 动力核心中庭：约 250×250 的纵向多层大厅（局部原点 = 核心中心）
import { VoxelGrid } from '../voxel/grid.js';
import { MAT } from '../voxel/materials.js';
import { hash3 } from '../core/math.js';

const { HULL: H, HULL2: H2, DARK: D, DEEP: K, METAL: M, ACCENT: A, CYAN: C, AMBER: W, LAMP: L, PANEL: P, SCREEN: S, FLOW: F, CORE, WHITEGLOW: G } = MAT;

export const CORE_LEVELS = [
  { y: -94, rin: 60, rout: 96, gaps: [0.0, 1], gapW: 0.34 },
  { y: -52, rin: 72, rout: 104, gaps: [0.5, 1.5], gapW: 0.42 },
  { y: -8, rin: 62, rout: 92, gaps: [0.25, 1.25], gapW: 0.36 },
  { y: 38, rin: 76, rout: 108, gaps: [0.75, 1.75], gapW: 0.46 },
  { y: 84, rin: 58, rout: 90, gaps: [0.0, 1.0], gapW: 0.30 },
];

const octDist = (x, z) => Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * 0.7071);
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return Math.abs(d); }

export function buildCore() {
  const g = new VoxelGrid(-132, -140, -132, 132, 138, 132);
  // 外壁（八边形）与肋架
  for (let z = -128; z < 128; z++)
    for (let x = -128; x < 128; x++) {
      const d = octDist(x + 0.5, z + 0.5);
      if (d < 116 || d > 127) continue;
      const a = Math.atan2(x + 0.5, z + 0.5);
      const sect = ((a / (Math.PI / 8)) % 2 + 2) % 2;
      const along = Math.floor(a * 118 / 1);
      const rib = angDiff(a % (Math.PI / 4), Math.PI / 8 * 0) < 0.04 || angDiff(((a % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4), 0) < 0.035;
      if (rib && d < 122) g.box(x, -132, z, x + 1, 132, z + 1, d < 118 ? H2 : P);
      else if (d >= 121) g.box(x, -132, z, x + 1, 132, z + 1, D);
    }
  // 外壁层间腰线、凹格与灯缝
  const wallRing = (y0, y1, r0, r1, m) => {
    for (let z = -128; z < 128; z++) for (let x = -128; x < 128; x++) {
      const d = octDist(x + 0.5, z + 0.5);
      if (d >= r0 && d < r1) g.box(x, y0, z, x + 1, y1, z + 1, m);
    }
  };
  for (let y = -130; y < 130; y += 22) {
    wallRing(y, y + 3, 117, 122, P);
    wallRing(y + 3, y + 4, 118, 119, (y / 22) % 2 === 0 ? C : D);
  }
  // 壁面细节：竖向光槽与小窗
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2 + Math.PI / 16;
    const sa = Math.sin(a), ca = Math.cos(a);
    for (let y = -126; y < 126; y++) {
      const seg = Math.floor((y + 130) / 22);
      const phase = ((y + 130) % 22);
      if (phase < 5 || phase > 19) continue;
      for (let t = -9; t <= 9; t++) {
        const r = 120;
        const x = Math.round(sa * r + ca * t), z = Math.round(ca * r - sa * t);
        if (hash3(k, seg, 3) < 0.4 && Math.abs(t) < 1) g.set(x, y, z, k % 4 === 1 ? W : F);
        else if (hash3(t, Math.floor(y / 3), k) < 0.045) g.set(x, y, z, W);
        else if (Math.abs(t) === 8) g.set(x, y, z, P);
      }
    }
  }
  // 底部反应池与顶盖
  g.cylY(0, 0, 126, -140, -128, D);
  for (const [r0, r1, m] of [[20, 28, F], [44, 47, C], [70, 80, P], [96, 99, F]]) g.cylY(0, 0, r1, -128, -126, m, r0);
  g.cylY(0, 0, 14, -128, -124, F);
  g.cylY(0, 0, 126, 128, 138, D);
  for (const [r0, r1, m] of [[30, 34, C], [60, 66, P], [88, 90, L]]) g.cylY(0, 0, r1, 126, 128, m, r0);

  // 多层分叉环形平台
  CORE_LEVELS.forEach((lv, li) => {
    const { y, rin, rout, gaps, gapW } = lv;
    for (let z = -rout - 2; z <= rout + 2; z++)
      for (let x = -rout - 2; x <= rout + 2; x++) {
        const r = Math.hypot(x + 0.5, z + 0.5);
        if (r < rin - 1 || r > rout) continue;
        const a = Math.atan2(x + 0.5, z + 0.5);
        let gd = 10;
        for (const gp of gaps) gd = Math.min(gd, angDiff(a, gp * Math.PI));
        // 分叉端部：缺口中央伸出两支叉齿
        const inGap = gd < gapW;
        const fork = inGap && gd > gapW * 0.55 && gd < gapW * 0.8 && r > rin + 4 && r < rin + 20;
        if (inGap && !fork) continue;
        const edgeIn = r < rin + 2.5, edgeOut = r > rout - 3;
        if (r < rin) { if (!fork) g.set(x, y - 1, z, C); continue; }
        g.box(x, y, z, x + 1, y + 3, z + 1, edgeIn || edgeOut ? H : (Math.floor(r / 6) % 2 ? P : H2));
        if (edgeIn) g.box(x, y - 2, z, x + 1, y, z + 1, D);
        if (edgeOut) g.box(x, y + 3, z, x + 1, y + 5, z + 1, P);
        // 下部肋与灯
        const ray = Math.abs(((a / (Math.PI / 18)) % 1 + 1) % 1 - 0.5);
        if (ray < 0.12 && r > rin + 3) g.box(x, y - 4, z, x + 1, y, z + 1, D);
        if (r > rin + 2.5 && r < rin + 3.5) g.set(x, y - 1, z, li % 2 ? C : F);
        if (gd < gapW + 0.04 && !inGap) g.box(x, y + 3, z, x + 1, y + 4, z + 1, W);
      }
    // 栏杆与控制台
    const n = Math.floor((rin + 1) * Math.PI * 2 / 5);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      let gd = 10; for (const gp of gaps) gd = Math.min(gd, angDiff(a, gp * Math.PI));
      if (gd < gapW + 0.03) continue;
      const x = Math.round(Math.sin(a) * (rin + 1) - 0.5), z = Math.round(Math.cos(a) * (rin + 1) - 0.5);
      g.box(x, y + 3, z, x + 1, y + 7, z + 1, M);
    }
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2;
      let gd = 10; for (const gp of gaps) gd = Math.min(gd, angDiff(a, gp * Math.PI));
      if (gd < gapW + 0.03) continue;
      g.set(Math.sin(a) * (rin + 1) - 0.5, y + 7, Math.cos(a) * (rin + 1) - 0.5, M);
    }
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2 + li * 0.11;
      let gd = 10; for (const gp of gaps) gd = Math.min(gd, angDiff(a, gp * Math.PI));
      if (gd < gapW + 0.1) continue;
      const r = rout - 9;
      const x = Math.round(Math.sin(a) * r), z = Math.round(Math.cos(a) * r);
      g.box(x - 2, y + 3, z - 2, x + 3, y + 6, z + 3, k % 3 === 0 ? H2 : P);
      g.box(x - 1, y + 6, z - 1, x + 2, y + 7, z + 2, k % 2 ? S : D);
      if (k % 4 === 0) g.box(x, y + 7, z, x + 1, y + 11, z + 1, M), g.set(x, y + 11, z, W);
    }
    // 与外壁相连的径向托架
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + (li % 2 ? Math.PI / 8 : 0);
      let gd = 10; for (const gp of gaps) gd = Math.min(gd, angDiff(a, gp * Math.PI));
      if (gd < gapW) continue;
      const s = Math.sin(a), c = Math.cos(a);
      g.line([s * (rout - 4), y - 1, c * (rout - 4)], [s * 119, y - 1, c * 119], 2.5, P);
      g.line([s * (rout - 8), y - 4, c * (rout - 8)], [s * 119, y - 20, c * 119], 1.8, D);
      g.line([s * (rout + 2), y + 2, c * (rout + 2)], [s * 116, y + 2, c * 116], 0.8, F);
    }
  });

  // 从外壁伸向核心的四组巨大支撑（交替高度）
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const s = Math.sin(a), c = Math.cos(a);
    const y = k % 2 ? -30 : 62;
    const beam = (r0, r1, hw, hh, m, yy = y) => {
      for (let r = r0; r < r1; r += 1) {
        const px = s * r, pz = c * r;
        for (let t = -hw; t <= hw; t++) {
          g.box(Math.round(px + c * t) - 1, yy - hh, Math.round(pz - s * t) - 1, Math.round(px + c * t) + 1, yy + hh, Math.round(pz - s * t) + 1, m);
        }
      }
    };
    beam(46, 120, 4, 5, H);
    beam(46, 120, 2, 7, D);
    beam(60, 72, 7, 8, P);
    beam(88, 98, 6, 9, H2);
    beam(108, 122, 9, 12, P);
    // 端部叉形夹具
    for (const side of [-1, 1]) {
      for (let r = 27; r < 48; r++) {
        const t = side * (r < 40 ? 9 : 6);
        const px = s * r + c * t, pz = c * r - s * t;
        g.box(Math.round(px) - 2, y - 4, Math.round(pz) - 2, Math.round(px) + 2, y + 4, Math.round(pz) + 2, H);
        if (r < 30) g.box(Math.round(px) - 1, y - 1, Math.round(pz) - 1, Math.round(px) + 1, y + 1, Math.round(pz) + 1, C);
      }
    }
    for (let r = 48; r < 118; r++) g.box(Math.round(s * r) - 1, y - 9, Math.round(c * r) - 1, Math.round(s * r) + 1, y - 8, Math.round(c * r) + 1, F);
  }

  // 核心内层发光柱（体素）
  g.cylY(0, 0, 11, -124, 124, CORE);
  for (let y = -120; y < 120; y += 8) g.cylY(0, 0, 11.6, y, y + 1.5, K, 9);
  // 外构架：八条立肋
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const s = Math.sin(a), c = Math.cos(a);
    for (let y = -118; y < 118; y++) {
      const bulge = Math.abs(y) < 40 ? Math.sin((1 - Math.abs(y) / 40) * Math.PI / 2) * 6 : 0;
      const r = 19 + Math.round(bulge);
      for (let t = -2; t <= 1; t++) {
        g.box(Math.round(s * r + c * t) - 1, y, Math.round(c * r - s * t) - 1, Math.round(s * r + c * t) + 1, y + 1, Math.round(c * r - s * t) + 1, (y + 200) % 26 < 3 ? D : H);
      }
    }
  }
  // 节环
  for (let y = -104; y <= 104; y += 26) {
    if (Math.abs(y) < 30) continue;
    g.cylY(0, 0, 25, y - 3, y + 3, (Math.abs(y) / 26) % 2 === 0 ? M : H, 17);
    g.cylY(0, 0, 26, y - 1, y + 1, C, 24);
    g.cylY(0, 0, 28, y - 2, y + 2, D, 26);
  }
  // 中段叉形花瓣壳
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const s = Math.sin(a), c = Math.cos(a);
    for (let y = -36; y <= 36; y++) {
      const f = 1 - Math.abs(y) / 38;
      const r = 24 + Math.round(10 * Math.sin(f * Math.PI / 2));
      const half = Math.max(2, Math.round(2 + 7 * f));
      // 花瓣上下端分叉
      for (let t = -half; t <= half; t++) {
        if (Math.abs(y) > 18 && Math.abs(t) < half - 3) continue;
        const px = s * r + c * t, pz = c * r - s * t;
        g.box(Math.round(px) - 1, y, Math.round(pz) - 1, Math.round(px) + 1, y + 1, Math.round(pz) + 1, Math.abs(y) % 12 === 0 ? H2 : H);
        if (Math.abs(t) === half && Math.abs(y) < 30) g.set(Math.round(s * (r + 1.6) + c * t), y, Math.round(c * (r + 1.6) - s * t), C);
      }
    }
    for (let y = -2; y <= 2; y++) g.box(Math.round(s * 36) - 2, y, Math.round(c * 36) - 2, Math.round(s * 36) + 2, y + 1, Math.round(c * 36) + 2, D);
    g.box(Math.round(s * 37.5) - 1, -1, Math.round(c * 37.5) - 1, Math.round(s * 37.5) + 1, 1, Math.round(c * 37.5) + 1, G);
  }
  // 上下发射极
  for (const sgn of [1, -1]) {
    for (let i = 0; i < 6; i++) {
      const y0 = sgn > 0 ? 100 + i * 5 : -105 - i * 5;
      g.cylY(0, 0, 20 + i * 4.5, y0, y0 + 5, i % 2 ? P : H, i < 5 ? 13 : 0);
    }
    g.cylY(0, 0, 30, sgn > 0 ? 114 : -115, sgn > 0 ? 115 : -114, C, 27);
  }
  return g;
}

// 缓慢旋转的分段环带（叉形端头）
export function buildCoreRing(rin, rout, h, arcs, gap) {
  const R = Math.ceil(rout + 8);
  const g = new VoxelGrid(-R, -10, -R, R, 10, R);
  for (let z = -R; z < R; z++)
    for (let x = -R; x < R; x++) {
      const r = Math.hypot(x + 0.5, z + 0.5);
      if (r < rin - 1 || r > rout + 5) continue;
      let a = Math.atan2(x + 0.5, z + 0.5); if (a < 0) a += Math.PI * 2;
      const u = (a / (Math.PI * 2)) * arcs;
      const f = u - Math.floor(u);
      if (f > 1 - gap) continue;
      const end = f < 0.07 || f > 1 - gap - 0.07;
      const node = Math.abs(f - (1 - gap) / 2) < 0.06;
      if (end) {
        // 分叉端头：上下两齿
        if (r >= rin && r <= rout + 1) { g.box(x, h / 2 - 1, z, x + 1, h / 2 + 2, z + 1, H); g.box(x, -h / 2 - 2, z, x + 1, -h / 2 + 1, z + 1, H); }
        if (r >= rin + 2 && r <= rin + 3) g.set(x, 0, z, C);
        continue;
      }
      if (r >= rin && r <= rout) g.box(x, -h / 2, z, x + 1, h / 2, z + 1, node ? P : H);
      if (r >= rin - 1 && r < rin) g.set(x, 0, z, F);
      if (node && r > rout && r <= rout + 4) g.box(x, -h / 2 - 1, z, x + 1, h / 2 + 1, z + 1, D);
      if (node && r > rout + 4 && r <= rout + 5) g.set(x, 0, z, C);
      if (r > rout && r <= rout + 1 && !node) g.set(x, 0, z, M);
    }
  return g;
}

// 抽象自动机械（漂浮工作单元）
export function buildDrone() {
  const g = new VoxelGrid(-7, -6, -7, 7, 6, 7);
  g.chamfer(-3, -2, -3, 3, 2, 3, 1, P);
  g.box(-1, 2, -1, 1, 4, 1, M); g.box(-1, 4, -1, 1, 5, 1, W);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1]]) {
    g.box(dx * 3 - 1, -1, dz * 3 - 1, dx * 5 + 1, 0, dz * 5 + 1, D);
    g.box(dx * 5 - 1, -3, dz * 5 - 1, dx * 5 + 1, 1, dz * 5 + 1, H2);
  }
  g.box(-2, -3, 2, 2, -2, 4, C);
  return g;
}
