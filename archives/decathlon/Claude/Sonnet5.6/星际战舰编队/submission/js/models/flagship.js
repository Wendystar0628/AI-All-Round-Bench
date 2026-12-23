// 旗舰：以“分锋”母题铺展的 1120 格巨舰
import { VoxelGrid } from '../voxel/grid.js';
import { MAT } from '../voxel/materials.js';
import { FLAG } from '../layout.js';
import { hash3, mulberry32 } from '../core/math.js';

export function buildFlagship() {
  const g = new VoxelGrid(-224, -80, -580, 224, 176, 576);
  const { HULL: H, HULL2: H2, DARK: D, DEEP: K, METAL: M, ACCENT: A, CYAN: C, AMBER: W, ENGINE: E, CHARGE: Q, MUZZLE: MZ, FLOW: F, LAMP: L } = MAT;

  // ───────── 中央脊体：深色骨架 + 三叠阶片外壳 ─────────
  const coreHW = (z) => (z < -200 ? 52 : z < 60 ? 48 : 54);
  g.loft(-440, 202, (z) => ({ hw: coreHW(z), y0: -28, y1: 30, ct: 8, cb: 8 }), D);
  const segs = [[-440, -356], [-348, -266], [-258, -172], [-164, -62], [-54, 58], [66, 196]];
  segs.forEach(([z0, z1], i) => {
    const hw = coreHW((z0 + z1) / 2);
    // 顶甲板：两级阶面
    g.loft(z0, z1, (z) => ({ hw: hw - 2, y0: 30, y1: 37, ct: 4 }), H);
    g.chamferXZ(-hw + 14, 37, z0 + 8, hw - 14, 40, z1 - 10, 6, H);
    // 上层侧片
    g.chamferXZ(hw - 6, 12, z0, hw + 9, 30, z1 - 10, 8, H, true);
    g.chamferXZ(hw + 2, 17, z0 + 10, hw + 13, 25, z1 - 26, 6, H, true);
    // 中层侧片（最外）
    g.chamferXZ(hw - 4, -9, z0 + 8, hw + 16, 7, z1, 10, H, true);
    g.chamferXZ(hw + 16, -5, z0 + 24, hw + 21, 3, z1 - 22, 5, i % 2 ? H2 : H, true);
    // 下层侧片
    g.chamferXZ(hw - 10, -30, z0 + 16, hw + 7, -14, z1 - 18, 9, H, true);
    // 腹甲
    g.loft(z0 + 4, z1 - 4, () => ({ hw: hw - 14, y0: -37, y1: -28, cb: 6 }), H);
    // 阶片缝内的离子缝线
    for (const s of [1, -1]) {
      const x = s > 0 ? hw - 1 : -hw;
      g.box(x, 9, z0 + 16, x + 1, 10, z0 + 46, C);
      if (i % 2 === 0) g.box(x, -12, z1 - 52, x + 1, -11, z1 - 22, C);
    }
  });
  // 段间连接梁（横跨深槽）
  for (const [z0, z1] of segs) {
    g.mbox(coreHW(z1) - 6, -4, z1 + 1, coreHW(z1) + 6, 2, z1 + 6, M);
    g.box(-18, 30, z1 + 2, 18, 34, z1 + 6, D);
  }

  // ───────── 舰首分叉双刃（上刃 / 下刃 + 中央光束通道） ─────────
  const prong = (z) => {
    let xi = 34, xo = 86;
    if (z > 250) { xi = 36; xo = 80; }
    if (z > 340) { xi = 38; xo = 74; }
    if (z > 420) { xi = 40; xo = 68; }
    if (z > 480) { xi = 42; xo = 62; }
    if (z > 512) { xi = 43; xo = 57; }
    if (z > 540) { xi = 44; xo = 52; }
    return [xi, xo];
  };
  for (let z = 96; z < 562; z++) {
    const [xi, xo] = prong(z);
    const up1 = z < 420 ? 34 : z < 500 ? 28 : z < 536 ? 22 : 16;
    const up0 = z < 500 ? 3 : 6;
    for (const s of [1, -1]) {
      const X0 = s > 0 ? xi : -xo, X1 = s > 0 ? xo : -xi;
      // 上刃
      for (let y = up0; y < up1; y++) {
        const ch = Math.max(0, 8 - (up1 - 1 - y), 6 - (y - up0));
        const a = s > 0 ? X0 : X0 + ch, b = s > 0 ? X1 - ch : X1;
        g.box(a, y, z, b, y + 1, z + 1, H);
      }
      // 下刃（稍短）
      if (z < 524) {
        const lo0 = z < 360 ? -38 : z < 450 ? -32 : z < 500 ? -26 : -20;
        const lo1 = -11;
        for (let y = lo0; y < lo1; y++) {
          const ch = Math.max(0, 10 - (y - lo0), 4 - (lo1 - 1 - y));
          const a = s > 0 ? X0 : X0 + ch, b = s > 0 ? X1 - ch : X1;
          g.box(a, y, z, b, y + 1, z + 1, H);
        }
      }
    }
  }
  // 刃间连接体与叉隙流光
  for (const z0 of [132, 214, 300, 392]) {
    const [xi, xo] = prong(z0);
    g.mbox(xi + 4, -11, z0, xo - 16, 3, z0 + 18, D);
    g.mbox(xo - 22, -9, z0 + 4, xo - 18, 1, z0 + 14, M);
  }
  g.mbox(46, -5, 112, 49, -3, 490, F);
  // 刃面分段深槽
  for (const z of [186, 268, 356, 444]) {
    const [xi, xo] = prong(z);
    g.mbox(xi - 1, 24, z, xo + 2, 40, z + 5, 0);
    g.mbox(xi, 3, z, xo - 4, 24, z + 5, D);
    g.mbox(xi, -40, z + 3, xo + 2, -28, z + 8, 0);
    g.mbox(xi, -28, z + 3, xo - 5, -11, z + 8, D);
  }
  // 上刃顶部三叠阶面
  g.chamferXZ(44, 34, 104, 80, 38, 300, 14, H, true);
  g.chamferXZ(50, 38, 118, 70, 42, 244, 8, H, true);
  g.chamferXZ(56, 42, 130, 66, 45, 196, 5, H2, true);
  // 外侧阶片
  g.chamferXZ(84, 8, 104, 92, 28, 244, 10, H, true);
  g.chamferXZ(92, 13, 118, 97, 23, 214, 5, H2, true);
  g.chamferXZ(82, -32, 110, 90, -15, 250, 10, H, true);
  g.chamferXZ(72, 10, 260, 79, 26, 338, 8, H, true);
  // 舰首内侧面与蓄能槽（朝向主炮）
  for (let z = 176; z < 430; z += 30) {
    const [xi] = prong(z);
    g.mbox(xi, 8, z, xi + 1, 24, z + 18, D);
    g.mbox(xi, 14, z + 3, xi + 1, 17, z + 15, Q);
    g.mbox(xi, -30, z + 6, xi + 1, -20, z + 22, D);
    g.mbox(xi, -26, z + 9, xi + 1, -24, z + 19, Q);
  }
  // 舰首尖端灯
  g.mbox(46, 9, 560, 48, 12, 562, C);
  g.mbox(46, -16, 522, 48, -13, 524, C);
  // 涂装线带
  for (const [z0, z1] of [[452, 462], [470, 474], [222, 236]]) {
    g.skin(1, 1, 36, 96, z0, z1, 46, 20, (x, y, z) => g.set(x, y, z, A));
    g.skin(1, 1, -96, -36, z0, z1, 46, 20, (x, y, z) => g.set(x, y, z, A));
  }

  // ───────── 光束主炮 ─────────
  g.chamfer(-30, -32, 56, 30, 30, 178, 12, D);
  g.chamfer(-22, 30, 70, 22, 38, 164, 5, H);
  g.chamfer(-14, 38, 86, 14, 43, 150, 3, H2);
  g.chamfer(-22, -39, 74, 22, -32, 160, 5, H);
  for (const z of [60, 88, 116, 144]) {
    g.chamfer(-33, -30, z, 33, 28, z + 12, 13, H);
    g.mbox(33, -8, z + 3, 34, 4, z + 9, C);
  }
  g.cylZ(0, -2, 15, 176, 400, D);
  g.cylZ(0, -2, 22, 170, 186, H);
  let ri = 0;
  for (let z = 196; z < 392; z += 30, ri++) {
    g.cylZ(0, -2, 20.5, z, z + 8, ri % 2 ? M : H);
    g.cylZ(0, -2, 22, z + 2, z + 6, ri % 2 ? M : H);
    // 环间蓄能槽（四面）
    g.box(-16, -5, z + 11, -14, 1, z + 27, Q); g.box(14, -5, z + 11, 16, 1, z + 27, Q);
    g.box(-3, 12, z + 11, 3, 14, z + 27, Q); g.box(-3, -18, z + 11, 3, -16, z + 27, Q);
  }
  // 上下导轨（叉形截面）
  g.mbox(4, 15, 178, 9, 24, 398, H);
  g.mbox(4, -28, 178, 9, -19, 398, H);
  for (let z = 190; z < 396; z += 14) g.mbox(5, 24, z, 8, 25, z + 6, C);
  // 炮口
  g.cylZ(0, -2, 25, 394, 420, D, 12);
  g.cylZ(0, -2, 27, 404, 412, H, 15);
  g.cylZ(0, -2, 25, 420, 426, M, 14);
  g.cylZ(0, -2, 12.5, 404, 408, C, 9.5);
  g.cylZ(0, -2, 12.5, 394, 398, MZ);
  g.cylZ(0, -2, 6, 398, 400, MZ);
  // 炮口四叉爪
  for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    for (let z = 410; z < 452; z++) {
      const r = z < 432 ? 22 : 21 - Math.floor((z - 432) / 10);
      const half = z < 432 ? 4 : z < 444 ? 3 : 2;
      const cx = dx * r, cy = -2 + dy * r;
      if (dx === 0) g.box(cx - half, cy - 3, z, cx + half, cy + 3, z + 1, H);
      else g.box(cx - 3, cy - half, z, cx + 3, cy + half, z + 1, H);
    }
    g.box(dx * 17 - 1, -2 + dy * 17 - 1, 426, dx * 17 + 1, -2 + dy * 17 + 1, 440, C);
  }

  // ───────── 上层建筑与舰桥塔 ─────────
  g.chamferXZ(-44, 37, -316, 44, 47, 132, 16, H);
  g.chamferXZ(-33, 47, -262, 33, 58, -108, 10, H);
  g.chamfer(-20, 58, -240, 20, 66, -120, 5, H);
  // 脊背鳍列
  for (let z = -296; z < -124; z += 22) {
    g.box(-3, 60, z, 3, 76, z + 9, H);
    g.box(-3, 76, z + 2, 3, 82, z + 6, H2);
    g.box(-1, 82, z + 3, 1, 84, z + 5, W);
  }
  // 塔基与主塔（俯视八边形）
  g.chamferXZ(-72, 44, -124, 72, 56, 66, 18, H);
  g.chamferXZ(-76, 56, -108, 76, 70, 54, 16, H);
  g.chamferXZ(-73, 70, -104, 73, 108, 52, 18, H);
  g.chamferXZ(-78, 96, -96, 78, 104, 40, 14, H);
  g.chamferXZ(-66, 108, -98, 66, 114, 44, 16, H);
  g.chamferXZ(-50, 114, -88, 50, 119, 28, 12, H);
  g.chamferXZ(-30, 119, -74, 30, 124, 8, 8, H2);
  // 塔侧深槽
  g.mbox(72, 74, -84, 79, 80, 24, 0);
  g.mbox(68, 74, -84, 72, 80, 24, D);
  g.mbox(71, 76, -76, 72, 77, 16, C);
  // 塔顶分叉双鳍
  for (let y = 118; y < 162; y++) {
    const z0 = -84 - Math.floor((y - 118) * 0.45), z1 = -26 - Math.floor((y - 118) * 1.15);
    if (z1 <= z0 + 2) continue;
    const half = y < 140 ? 4 : 3;
    g.mbox(36 - half + Math.floor((y - 118) / 12), y, z0, 36 + half + Math.floor((y - 118) / 12), y + 1, z1, H);
  }
  g.mbox(37, 162, -104, 40, 165, -100, W);
  // 侧翼导缘
  g.chamfer(74, 62, -70, 92, 68, 10, 2, H, true);
  g.mbox(88, 64, 10, 92, 66, 24, M);
  g.mbox(90, 65, 24, 92, 66, 26, C);

  // ───────── 舷舱（两侧外伸机库翼） ─────────
  const sp = [[-440, -350], [-342, -252], [-244, -154], [-146, -56], [-48, 40]];
  g.mbox(90, -44, -440, 178, 22, 40, D);
  sp.forEach(([z0, z1], i) => {
    // 顶甲
    g.chamfer(86, 22, z0, 182, 30, z1, 4, H, true);
    g.chamferXZ(108, 30, z0 + 10, 162, 34, z1 - 10, 10, i % 2 ? H2 : H, true);
    // 外舷阶片
    g.chamferXZ(178, 2, z0 + 4, 188, 20, z1 - 2, 6, H, true);
    g.chamferXZ(186, 7, z0 + 18, 192, 15, z1 - 20, 4, H, true);
    g.chamferXZ(178, -38, z0 + 12, 186, -20, z1 - 10, 7, H, true);
    // 内舷甲
    g.chamferXZ(82, -20, z0 + 8, 90, 14, z1 - 6, 6, H, true);
    // 底甲
    g.chamfer(98, -52, z0 + 6, 170, -44, z1 - 8, 6, H, true);
    // 中腰阶面：横向台沿 + 成组退叠嵌块，打破舷侧平墙
    g.mbox(178, -20, z0 + 3, 183, -17, z1 - 3, H);
    g.mbox(178, 0, z0 + 8, 182, 2, z1 - 6, M);
    for (let z = z0 + 8, k = 0; z < z1 - 16; z += 21, k++) {
      g.mbox(178, -15, z, 181, -2, z + 14, k % 3 === 1 ? H : H2);
      g.mbox(181, -12, z + 3, 182, -5, z + 11, k % 3 === 1 ? D : H);
    }
    // 缝线
    g.mbox(182, -10, z0 + 20, 183, -9, z0 + 30, C);
    g.mbox(184, 30, z0 + 22, 186, 31, z0 + 40, C);
  });
  // 舷舱前端分叉
  for (let z = 40; z < 182; z++) {
    const t = z - 40;
    const x0 = 100 + Math.floor(t / 14) * 3, x1 = 176 - Math.floor(t / 14) * 4;
    if (x1 - x0 < 8) continue;
    g.chamfer(x0, 3, z, x1, z < 120 ? 24 : 18, z + 1, 5, H, true);
    if (z < 146) g.chamfer(x0, -42, z, x1, -20, z + 1, 8, H, true);
  }
  for (const z of [62, 108]) g.mbox(118, -20, z, 150, 3, z + 10, D);
  g.mbox(130, -10, 42, 133, -8, 150, F);
  g.mbox(132, 9, 182, 135, 12, 184, C);
  // 前端侧面炮座底（装饰凸台）
  g.chamfer(110, 24, 54, 150, 30, 100, 3, H2, true);

  // 舷舱底面：散热鳍排与分叉龙骨刃交替，仰视时露出新的层次
  sp.forEach(([z0, z1], i) => {
    if (i % 2 === 0) {
      // 两列散热鳍，中间一道带灯的总管
      for (let z = z0 + 14; z < z1 - 18; z += 8) {
        g.mbox(106, -60, z, 127, -52, z + 3, H2);
        g.mbox(141, -59, z, 162, -52, z + 3, H2);
        g.mbox(108, -61, z, 125, -60, z + 3, M);
      }
      g.mbox(130, -57, z0 + 10, 138, -52, z1 - 14, M);
      for (let z = z0 + 18; z < z1 - 22; z += 16) g.mbox(132, -58, z, 136, -57, z + 4, C);
      g.mbox(102, -55, z0 + 9, 166, -52, z0 + 13, D);
      g.mbox(102, -55, z1 - 17, 166, -52, z1 - 13, D);
    } else {
      // 分叉双刃：两道退叠龙骨夹一条离子缝
      for (const [x0, x1] of [[108, 123], [145, 160]]) {
        g.chamfer(x0, -60, z0 + 14, x1, -52, z1 - 16, 4, H, true);
        g.chamfer(x0 + 3, -66, z0 + 22, x1 - 3, -60, z1 - 32, 3, H, true);
        g.chamfer(x0 + 5, -70, z0 + 30, x1 - 5, -66, z1 - 52, 2, H2, true);
        g.mbox(x0 + 6, -64, z1 - 32, x1 - 6, -61, z1 - 22, M);
        g.mbox(x0 + 6, -64, z1 - 22, x1 - 6, -61, z1 - 21, C);
      }
      g.mbox(123, -53, z0 + 18, 145, -52, z1 - 20, D);
      g.mbox(133, -54, z0 + 24, 135, -53, z1 - 26, C);
      for (let z = z0 + 24; z < z1 - 30; z += 18) g.mbox(123, -58, z, 145, -55, z + 4, M);
    }
  });

  // ───────── 脊体与舷舱之间的连接梁（贯通空腔） ─────────
  for (const z of [-414, -322, -228, -132, -30]) {
    g.chamfer(50, -14, z, 92, 8, z + 18, 4, H, true);
    g.mbox(60, 8, z + 5, 90, 12, z + 13, D);
    g.line([60, -14, z + 9], [90, -34, z + 9], 2, M);
    g.line([-61, -14, z + 9], [-91, -34, z + 9], 2, M);
    g.mbox(74, -14, z + 7, 76, -13, z + 11, C);
  }
  g.mbox(70, 14, -440, 73, 17, 40, M);
  g.mbox(76, -28, -440, 78, -26, 40, D);
  g.mbox(82, -34, -420, 85, -31, 20, M);

  // ───────── 机库空腔与舱口 ─────────
  const hg = FLAG.hangar;
  g.mbox(hg.x0 - 2, hg.y0 - 2, hg.z0, hg.x1 + 2, hg.y1 + 2, hg.z1 + 2, D);
  g.mbox(hg.x0, hg.y0, hg.z0 - 40, hg.x1, hg.y1, hg.z1, 0);
  // 舷侧长开口（可望见内部泊位）
  for (const [z0, z1] of [[-408, -362], [-326, -280], [-236, -190], [-148, -104]]) {
    g.mbox(hg.x1, -28, z0, 194, 4, z1, 0);
    // 框
    g.mbox(176, 4, z0 - 4, 188, 8, z1 + 4, M);
    g.mbox(176, -32, z0 - 4, 188, -28, z1 + 4, M);
    g.mbox(176, -28, z0 - 4, 188, 4, z0, M);
    g.mbox(176, -28, z1, 188, 4, z1 + 4, M);
    g.mbox(182, 8, z0, 183, 9, z1, C);
    g.mbox(hg.x1 + 1, -30, (z0 + z1) / 2 - 1, 180, 6, (z0 + z1) / 2 + 1, D);
  }
  // 艉部机库口：层层退让的门框
  const ring = (x0, y0, x1, y1, t, z0, z1, m) => {
    g.mbox(x0, y1 - t, z0, x1, y1, z1, m); g.mbox(x0, y0, z0, x1, y0 + t, z1, m);
    g.mbox(x0, y0, z0, x0 + t, y1, z1, m); g.mbox(x1 - t, y0, z0, x1, y1, z1, m);
  };
  ring(84, -52, 184, 32, 10, -450, -440, H);
  ring(88, -47, 180, 27, 6, -462, -450, H);
  ring(91, -44, 177, 24, 2, -468, -462, M);
  ring(93, -43, 175, 23, 1, -469, -468, C);
  for (let x = 98; x < 172; x += 12) g.mbox(x, 24, -463, x + 4, 25, -461, L);
  g.mbox(108, 32, -452, 160, 38, -420, H);
  g.mbox(120, 38, -446, 148, 42, -428, H2);

  // ───────── 艉部动力段 ─────────
  g.loft(-502, -440, (z) => {
    const hw = z < -484 ? 76 : z < -464 ? 84 : 88;
    const h = z < -484 ? 36 : z < -464 ? 42 : 46;
    return { hw, y0: -h, y1: h, ct: 16, cb: 16 };
  }, D);
  // 退让甲片
  g.chamfer(-84, 40, -470, 84, 50, -438, 6, H);
  g.chamfer(-70, 36, -494, 70, 44, -468, 5, H);
  g.chamfer(-84, -50, -470, 84, -40, -438, 6, H);
  g.chamfer(-64, -44, -496, 64, -36, -468, 5, H);
  g.chamfer(84, -28, -466, 94, 28, -438, 5, H, true);
  g.chamfer(76, -20, -490, 86, 20, -466, 4, H, true);
  g.mbox(6, 50, -500, 14, 62, -440, H);
  g.mbox(8, 62, -492, 12, 68, -470, H2);
  g.box(-2, 44, -496, 2, 46, -440, C);
  for (let x = -60; x < 60; x += 20) g.box(x + 6, -46, -497, x + 14, -44, -495, C);
  // 喷口
  const nozzle = (cx, cy, R, z0, z1) => {
    const len = z1 - z0;
    g.cylZ(cx, cy, R + 3, z0, z0 + 6, M, R - 3);
    g.cylZ(cx, cy, R + 1, z0 + 6, z0 + Math.floor(len * 0.35), H, R - 5);
    g.cylZ(cx, cy, R + 4, z0 + Math.floor(len * 0.35), z0 + Math.floor(len * 0.5), D, R - 6);
    g.cylZ(cx, cy, R + 1, z0 + Math.floor(len * 0.5), z1, H, R - 7);
    // 内层层叠口沿
    g.cylZ(cx, cy, R - 3, z0 + 8, z0 + 12, K, R - 6);
    g.cylZ(cx, cy, R - 5, z0 + Math.floor(len * 0.4), z0 + Math.floor(len * 0.4) + 4, D, R - 9);
    g.cylZ(cx, cy, R - 7, z0 + Math.floor(len * 0.62), z0 + Math.floor(len * 0.62) + 3, C, R - 9);
    g.cylZ(cx, cy, R - 7, z1 - 10, z1 - 6, E);
    g.cylZ(cx, cy, R * 0.45, z1 - 14, z1 - 10, E);
    // 小喷口腔体浅一些，发光盘放在中段，口部不至于一片漆黑
    if (R < 20) g.cylZ(cx, cy, 6.5, z0 + Math.floor(len * 0.55), z0 + Math.floor(len * 0.55) + 2, E);
    // 喷口内十字支架
    g.box(cx - 1, cy - R + 6, z1 - 18, cx + 1, cy + R - 6, z1 - 16, K);
    g.box(cx - R + 6, cy - 1, z1 - 18, cx + R - 6, cy + 1, z1 - 16, K);
  };
  nozzle(-32, 0, 28, -550, -498);
  nozzle(32, 0, 28, -550, -498);
  for (const sx of [-66, 66]) for (const sy of [-21, 21]) nozzle(sx, sy, 13, -524, -496);
  // 喷口外支架
  for (const sx of [-32, 32]) for (const [dx, dy] of [[0, 1], [0, -1]]) g.box(sx + dx * 30 - 4, dy * 31 - 3, -528, sx + dx * 30 + 4, dy * 31 + 3, -498, H);
  // 舷舱下方小喷口舱
  for (const s of [1, -1]) {
    g.chamfer(s > 0 ? 122 : -146, -66, -448, s > 0 ? 146 : -122, -50, -396, 4, H);
    g.cylZ(s * 134, -58, 8.5, -458, -448, M, 5);
    g.cylZ(s * 134, -58, 5.5, -450, -446, E);
  }

  // ───────── 腹部龙骨与肋架 ─────────
  g.chamfer(-10, -64, -300, 10, -36, 220, 5, H);
  g.chamfer(-16, -52, -240, 16, -44, 150, 3, D);
  g.chamferXZ(-6, -72, -120, 6, -64, 80, 6, H);
  for (let z = -418; z < 180; z += 30) {
    g.chamfer(12, -52, z, 46, -36, z + 8, 7, H, true);
    g.mbox(46, -44, z + 2, 62, -40, z + 6, M);
    g.mbox(20, -53, z + 3, 24, -52, z + 5, C);
    g.mbox(18, -40, z + 16, 34, -36, z + 22, D);
  }
  // 腹部传感阵列
  g.chamfer(-26, -60, 160, 26, -44, 214, 8, H);
  g.chamfer(-18, -68, 172, 18, -60, 204, 6, D);
  g.box(-8, -70, 184, 8, -68, 194, C);

  // ───────── 炮座底盘 ─────────
  for (const [x, y, z] of FLAG.turretMounts) {
    g.chamferXZ(x - 17, y - 8, z - 17, x + 17, y - 2, z + 17, 8, D);
    g.chamferXZ(x - 14, y - 2, z - 14, x + 14, y, z + 14, 6, M);
    g.box(x - 14, y - 7, z + 17, x + 14, y - 6, z + 18, C);
  }

  // ───────── 表面细节 ─────────
  g.panels([1, 1], [-200, 200, -520, 560, 175, -60], { cell: [34, 44], alt: { from: H, to: H2 }, chance: 0.2, groove: true, grooveMat: D, seed: 3 });
  g.panels([1, -1], [-200, 200, -500, 560, -79, 60], { cell: [30, 36], alt: { from: H, to: H2 }, chance: 0.16, groove: true, grooveMat: D, seed: 11 });
  for (const s of [1, -1]) {
    g.panels([0, s], [-64, 162, -520, 560, s * 222, 0], { cell: [13, 38], alt: { from: H, to: H2 }, chance: 0.18, groove: true, grooveMat: D, seed: 21 + s });
  }

  // ───────── 深靛青嵌入层：下沉一格的大块嵌板，形成第二色调 ─────────
  const inlay = (axis, sign, u0, u1, v0, v1, from, to, mat = D, recess = true) => {
    g.skin(axis, sign, u0, u1, v0, v1, from, to, (x, y, z, m) => {
      if (m !== H && m !== H2) return;
      const p = [x, y, z];
      p[axis] -= sign;
      if (recess && g.get(p[0], p[1], p[2])) { g.set(x, y, z, 0); g.set(p[0], p[1], p[2], mat); } else g.set(x, y, z, mat);
    });
  };
  for (const s of [1, -1]) {
    const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    // 舰首上刃：纵向长嵌槽 + 外舷腰带
    for (const [z0, z1] of [[124, 182], [194, 262], [276, 350], [364, 438], [452, 492]]) {
      inlay(1, 1, ...X(46, z1 > 440 ? 52 : 57), z0, z1, 175, -60);
      inlay(0, s, 9, 21, z0 + 66, Math.min(z1 + 66, 500), s * 110, s * 30);
      inlay(0, s, -28, -17, z0 + 70, Math.min(z1 + 62, 470), s * 110, s * 30);
    }
    // 舷舱：顶面深色舱盖、外舷深色腰线与下部大嵌板
    for (const [z0, z1] of sp) {
      inlay(1, 1, ...X(120, 150), z0 + 20, z1 - 18, 175, 0);
      inlay(1, 1, ...X(168, 176), z0 + 10, z1 - 8, 175, 0);
      inlay(0, s, -17, -10, z0 + 4, z1 - 4, s * 222, s * 60);
      inlay(0, s, -36, -23, z0 + 26, z1 - 30, s * 222, s * 60);
      inlay(0, s, 23, 29, z0 + 12, z1 - 14, s * 222, s * 60);
    }
    // 舰脊甲板中线两侧
    for (const [z0, z1] of [[-430, -372], [-330, -304], [84, 130], [146, 188]]) inlay(1, 1, ...X(8, 22), z0, z1, 175, 0);
    // 塔身腰带与舷窗暗带
    inlay(0, s, 76, 82, -96, 40, s * 100, s * 30);
    inlay(0, s, 98, 103, -86, 30, s * 100, s * 30);
    for (const [y, z0, z1] of [[22, -430, 30], [-2, -430, 180], [-23, -420, 180], [84, -100, 36], [90, -100, 36], [62, -96, 44], [50, -250, -112]]) {
      inlay(0, s, y - 2, y + 3, z0, z1, s * 222, 0, D, false);
    }
    // 艉部甲片
    inlay(1, 1, ...X(20, 58), -488, -446, 175, -20);
  }

  // ───────── 舰首双刃的近景壳层：分缝、下凹检修格、凸起盖板、内侧肋条与舱灯 ─────────
  const cut = (axis, sign, x, y, z, deep) => {
    g.set(x, y, z, 0);
    const q = [x, y, z]; q[axis] -= sign;
    if (g.get(q[0], q[1], q[2])) g.set(q[0], q[1], q[2], deep);
  };
  for (const s of [1, -1]) {
    // 顶面
    g.skin(1, 1, s > 0 ? 36 : -88, s > 0 ? 88 : -36, 100, 540, 175, -10, (x, y, z, m) => {
      if (m !== H && m !== H2) return;
      const ax = s > 0 ? x : -x - 1;
      const cz = Math.floor((z + 5) / 17), lz = (z + 5) % 17, lx = ax % 9, r = hash3(Math.floor(ax / 9), cz, 31 + s);
      if (lz === 0 || ((ax === 53 || ax === 71) && hash3(cz >> 1, ax, 5) < 0.8)) cut(1, 1, x, y, z, D);
      else if (r < 0.2 && lz >= 4 && lz < 13 && lx >= 2 && lx < 7) cut(1, 1, x, y, z, lz === 8 && lx === 4 ? C : (lz & 1 ? D : M));
      else if (r > 0.86 && lz >= 5 && lz < 11 && lx >= 2 && lx < 6) { g.set(x, y + 1, z, H2); if (lz === 5 && lx === 2) g.set(x, y + 2, z, W); }
    });
    // 朝主炮的内侧面
    g.skin(0, -s, -36, 34, 104, 500, s > 0 ? 33 : -34, s * 60, (x, y, z, m) => {
      if (m !== H && m !== H2) return;
      if (z % 22 === 0 || y === 28 || y === -15) cut(0, -s, x, y, z, D);
      else if (y >= 30 && y < 32 && z % 11 < 4) g.set(x - s, y, z, M);
      else if (y === 4 && z % 13 < 2) g.set(x, y, z, W);
      else if (hash3(z >> 3, y >> 2, 47 + s) < 0.14) g.set(x, y, z, H2);
    });
    // 外舷面
    g.skin(0, s, -36, 32, 100, 520, s * 110, s * 30, (x, y, z, m) => {
      if (m !== H && m !== H2) return;
      if ((z + 9) % 25 === 0 || y === 20 || y === -22) cut(0, s, x, y, z, D);
      else if (hash3(z >> 3, y >> 2, 53 + s) < 0.12) g.set(x, y, z, H2);
    });
  }

  // 舷窗灯带（琥珀色小灯，强化尺度感）
  const windows = (s, y, z0, z1, seed) => {
    g.skin(0, s, y, y + 1, z0, z1, s * 220, 0, (x, yy, z, m) => {
      if (m !== H && m !== H2 && m !== D) return;
      const run = Math.floor(z / 9);
      if (hash3(run, y, seed) < 0.45 && z % 3 !== 0) g.set(x, yy, z, W);
    });
  };
  for (const s of [1, -1]) {
    windows(s, 22, -430, 30, 4); windows(s, -2, -430, 180, 5); windows(s, -23, -420, 180, 6);
    windows(s, 84, -100, 36, 7); windows(s, 90, -100, 36, 8); windows(s, 62, -96, 44, 9);
    windows(s, 50, -250, -112, 10); windows(s, 14, 112, 236, 11); windows(s, -28, 116, 240, 12);
  }
  // 天线与小构件
  const rnd = mulberry32(77);
  const topY = (x, z) => { for (let y = 170; y > -60; y--) if (g.get(x, y, z)) return y + 1; return null; };
  for (let i = 0; i < 260; i++) {
    const x = Math.floor((rnd() - 0.5) * 360), z = Math.floor(-480 + rnd() * 1000);
    if (Math.abs(x) < 26 && z > 50) continue;
    const y = topY(x, z); if (y === null || y > 130) continue;
    if (FLAG.turretMounts.some((t) => Math.abs(t[0] - x) < 20 && Math.abs(t[2] - z) < 20)) continue;
    const kind = rnd();
    if (kind < 0.16) {
      const h = 6 + Math.floor(rnd() * 14);
      g.box(x, y, z, x + 1, y + h, z + 1, M); g.box(x - 1, y, z - 1, x + 2, y + 2, z + 2, D);
      if (rnd() < 0.5) g.box(x, y + h, z, x + 1, y + h + 1, z + 1, rnd() < 0.5 ? C : W);
    } else {
      const w = 2 + Math.floor(rnd() * 5), d = 2 + Math.floor(rnd() * 8), h = 1 + Math.floor(rnd() * 3);
      // 仅放置在平整处
      if (topY(x + w - 1, z + d - 1) === y && topY(x, z + d - 1) === y && topY(x + w - 1, z) === y) {
        g.box(x, y, z, x + w, y + h, z + d, rnd() < 0.6 ? H2 : D);
      }
    }
  }

  // ───────── 舰桥空腔与观景开口 ─────────
  const [bx, by, bz] = FLAG.bridgeOrigin;
  g.box(bx - 67, by - 2, bz - 67, bx + 67, by + 62, bz + 67, D);
  g.box(bx - 65, by, bz - 65, bx + 65, by + 60, bz + 65, 0);
  g.box(-52, 62, 44, 52, 102, 80, 0);
  // 观景口外框
  g.box(-56, 102, 50, 56, 106, 56, M);
  g.box(-56, 58, 50, 56, 62, 58, M);
  g.mbox(52, 62, 50, 56, 102, 56, M);
  g.box(-48, 58, 58, 48, 59, 59, C);
  return g;
}
