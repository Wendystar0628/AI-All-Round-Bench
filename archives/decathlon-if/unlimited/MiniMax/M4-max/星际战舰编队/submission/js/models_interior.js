'use strict';
/* 四处舰内空间：舰桥、动力核心中庭、贯通式机库、能量装填与导能长廊
   延续舰队语言：浅色甲片、深色夹层、琥珀缝光、青色能量；透明显示板与能量块仍为同尺寸体素。 */
SF.buildInteriors = function () {
  const R = {};
  const mk = (sx, sy, sz, ox, oy, oz) => {
    const V = new Vox(sx, sy, sz), T = new Vox(sx, sy, sz);
    const tgt = (m) => (m && PAL[m].a < 1 ? T : V);
    return {
      V, T,
      B: (x0, y0, z0, x1, y1, z1, m) => tgt(m).box(x0 - ox, y0 - oy, z0 - oz, x1 - ox, y1 - oy, z1 - oz, m),
      C: (x0, y0, z0, x1, y1, z1) => V.box(x0 - ox, y0 - oy, z0 - oz, x1 - ox, y1 - oy, z1 - oz, 0),
      CY: (y0, y1, cx, cz, r, m) => tgt(m).cylY(y0 - oy, y1 - oy, cx - ox, cz - oz, r, m),
      RY: (y0, y1, cx, cz, r0, r1, m) => tgt(m).ringY(y0 - oy, y1 - oy, cx - ox, cz - oz, r0, r1, m),
      EX: (x0, x1, y0, y1, z0, z1, f, m) => tgt(m).extrude(0, x0 - ox, x1 - ox, y0 - oy, y1 - oy, z0 - oz, z1 - oz, (i, j) => f(i + oy, j + oz), m),
      fin: (light) => {
        let hasT = false; const td = T.d;
        for (let i = 0; i < td.length; i++) if (td[i]) { hasT = true; break; }
        return { mesh: meshVox(V, { light, zone: 1, offset: [ox, oy, oz] }), meshT: hasT ? meshVox(T, { occ: V.d, zone: 1, offset: [ox, oy, oz] }) : null };
      },
    };
  };

  /* ================= 舰桥 ================= */
  (function buildBridge() {
    const g = mk(132, 62, 132, -66, -1, -66), B = g.B, C = g.C;
    B(-66, -1, -66, 66, 61, 66, M.PANEL_D);
    C(-64, 1, -64, 64, 59, 64);
    B(-64, -1, -64, 64, 8, 64, M.FLOOR);
    // 中庭下沉坑与台阶
    C(-30, 1, -30, 30, 8, 30);
    B(-30, 1, -30, 30, 2, 30, M.NAVY);
    B(27, 1, -26, 30, 5, 26, M.PANEL_D); B(24, 1, -26, 27, 3, 26, M.PANEL_D);
    B(-30, 1, -26, -27, 5, 26, M.PANEL_D); B(-27, 1, -26, -24, 3, 26, M.PANEL_D);
    B(-22, 2, -1, 22, 3, 1, M.E_AMBER_D); B(-1, 2, -22, 1, 3, 22, M.E_AMBER_D);
    g.RY(2, 3, 0, 0, 17, 19, M.E_CYAN_D);
    // 指挥中枢：层叠基座
    g.CY(1, 5, 0, 0, 13, M.SLATE); g.CY(5, 8, 0, 0, 10, M.PANEL);
    g.RY(8, 9, 0, 0, 7, 9.5, M.E_CYAN); g.CY(8, 10, 0, 0, 3, M.METAL); g.CY(10, 11, 0, 0, 2, M.E_WHITE);
    for (let k = 0; k < 8; k++) { const a = k * TAU / 8; B(Math.round(Math.cos(a) * 11) - 1, 5, Math.round(Math.sin(a) * 11) - 1, Math.round(Math.cos(a) * 11) + 1, 8, Math.round(Math.sin(a) * 11) + 1, M.E_AMBER_D); }
    // 坑沿
    B(-32, 8, -32, 32, 9, 32, M.PANEL); C(-30, 8, -30, 30, 9, 30);
    B(-30, 9, -30, 30, 10, -29, M.E_AMBER_D); B(-30, 9, 29, 30, 10, 30, M.E_AMBER_D); B(-30, 9, -29, -29, 10, 29, M.E_AMBER_D); B(29, 9, -29, 30, 10, 29, M.E_AMBER_D);
    // 两侧控制台列
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const x0 = -42 + i * 14;
        const za = s > 0 ? 36 : -43, zb = s > 0 ? 43 : -36;
        B(x0, 8, za, x0 + 12, 13, zb, M.PANEL_D);
        B(x0 + 1, 9, s > 0 ? 35 : -36, x0 + 11, 13, s > 0 ? 36 : -35, i % 2 ? M.E_SCREEN_C : M.E_SCREEN_A);
        B(x0 + 2, 13, s > 0 ? 38 : -41, x0 + 10, 14, s > 0 ? 41 : -38, i % 3 === 0 ? M.E_SCREEN_A : M.E_SCREEN_C);
        B(x0 + 1, 19, s > 0 ? 39 : -40, x0 + 11, 27, s > 0 ? 40 : -39, M.T_SCREEN);
        if (i % 2 === 0) B(x0 - 1, 21, s > 0 ? 44 : -45, x0 + 13, 31, s > 0 ? 45 : -44, M.T_SCREEN);
      }
      // 四角立柱
      // 侧层
      B(-64, 22, s > 0 ? 44 : -64, 40, 24, s > 0 ? 64 : -44, M.PANEL);
      B(-60, 21, s > 0 ? 46 : -48, 36, 22, s > 0 ? 48 : -46, M.E_AMBER_D);
      B(-64, 27, s > 0 ? 44 : -45, 40, 28, s > 0 ? 45 : -44, M.METAL);
      for (let x = -62; x < 40; x += 8) B(x, 24, s > 0 ? 44 : -45, x + 1, 27, s > 0 ? 45 : -44, M.METAL);
      for (const x of [-50, -20, 10, 38]) B(x - 2, 8, s > 0 ? 45 : -49, x + 2, 22, s > 0 ? 49 : -45, M.SLATE);
      for (let i = 0; i < 4; i++) {
        const x0 = -56 + i * 22;
        B(x0, 24, s > 0 ? 52 : -60, x0 + 14, 28, s > 0 ? 60 : -52, M.PANEL_D);
        B(x0 + 1, 26, s > 0 ? 51 : -52, x0 + 13, 29, s > 0 ? 52 : -51, i % 2 ? M.E_SCREEN_A : M.E_SCREEN_C);
        B(x0 + 2, 28, s > 0 ? 54 : -58, x0 + 12, 29, s > 0 ? 58 : -54, M.E_SCREEN_C);
        B(x0 + 2, 33, s > 0 ? 56 : -57, x0 + 12, 42, s > 0 ? 57 : -56, M.T_SCREEN);
      }
      // 侧墙：侧层上方光缝、下方壁龛
      for (let x = -56; x < 36; x += 13) B(x, 30, s > 0 ? 63 : -64, x + 2, 55, s > 0 ? 64 : -63, (x & 1) ? M.E_SCREEN_C : M.E_SCREEN_A);
      B(-60, 9, s > 0 ? 63 : -64, 36, 20, s > 0 ? 64 : -63, M.NAVY2);
      for (let x = -56; x < 34; x += 16) B(x, 12, s > 0 ? 62 : -63, x + 6, 14, s > 0 ? 63 : -62, M.E_AMBER_D);
      // 前方控制台与角撑
      B(46, 8, s > 0 ? 12 : -40, 58, 13, s > 0 ? 40 : -12, M.PANEL_D);
      B(45, 9, s > 0 ? 14 : -38, 46, 13, s > 0 ? 38 : -14, M.E_SCREEN_C);
      B(47, 13, s > 0 ? 14 : -38, 57, 14, s > 0 ? 38 : -14, M.E_SCREEN_A);
      B(40, 8, s > 0 ? 56 : -64, 64, 59, s > 0 ? 64 : -56, M.PANEL);
      B(39, 12, s > 0 ? 58 : -60, 40, 50, s > 0 ? 60 : -58, M.E_CYAN_D);
      B(48, 15, s > 0 ? 52 : -56, 49, 40, s > 0 ? 56 : -52, M.T_SCREEN);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      B(sx * 34 - 3, 8, sz * 34 - 3, sx * 34 + 3, 59, sz * 34 + 3, M.PANEL);
      for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) B(sx * 34 + dx - 1, 12, sz * 34 + dz - 1, sx * 34 + dx + 1, 54, sz * 34 + dz + 1, M.E_AMBER_D);
    }
    // 后部侧层与显示墙
    B(-64, 22, -44, -46, 24, 44, M.PANEL);
    B(-47, 27, -44, -46, 28, 44, M.METAL);
    for (let z = -42; z < 44; z += 8) B(-47, 24, z, -46, 27, z + 1, M.METAL);
    B(-64, 26, -40, -63, 54, 40, M.E_SCREEN_C);
    for (let z = -40; z <= 40; z += 10) B(-63, 26, z - 1, -62, 54, z, M.NAVY2);
    for (const y of [38, 46]) B(-63, y, -40, -62, y + 1, 40, M.NAVY2);
    B(-63, 28, 12, -62, 36, 28, M.E_SCREEN_A); B(-63, 40, -28, -62, 45, -12, M.E_SCREEN_W);
    B(-64, 8, -10, -63, 20, 10, M.NAVY2); B(-63, 8, -12, -62, 21, -10, M.E_AMBER_D); B(-63, 8, 10, -62, 21, 12, M.E_AMBER_D);
    B(-62, 8, -1, 62, 9, 1, M.E_AMBER_D); C(-32, 8, -1, 32, 9, 1);
    // 顶：梁、灯带、跨越构件、环形桁架
    for (const x of [-52, -27, -2, 23, 48]) {
      B(x, 51, -64, x + 5, 59, 64, M.NAVY);
      B(x + 9, 58, -50, x + 18, 59, -46, M.E_AMBER_D); B(x + 9, 58, 46, x + 18, 59, 50, M.E_AMBER_D); B(x + 9, 58, -2, x + 18, 59, 2, M.E_CYAN_D);
    }
    B(-14, 47, -64, -8, 51, 64, M.SLATE); B(16, 47, -64, 22, 51, 64, M.SLATE);
    B(-12, 46, -60, -10, 47, 60, M.E_AMBER_D); B(18, 46, -60, 20, 47, 60, M.E_AMBER_D);
    g.RY(40, 46, 0, 0, 19, 23, M.SLATE);
    g.RY(45, 46, 0, 0, 20, 22, M.E_CYAN_D);
    B(20, 30, -5, 21, 40, 5, M.T_SCREEN); B(-21, 30, -5, -20, 40, 5, M.T_SCREEN); B(-5, 30, 20, 5, 40, 21, M.T_SCREEN); B(-5, 30, -21, 5, 40, -20, M.T_SCREEN);
    for (const [x, z] of [[14, 14], [-18, 14], [14, -18], [-18, -18]]) B(x, 46, z, x + 4, 51, z + 4, M.METAL);
    // 观景开口
    C(60, 12, -52, 66, 48, 52);
    B(62, 12, -28, 66, 48, -24, M.PANEL); B(62, 12, 24, 66, 48, 28, M.PANEL); B(62, 39, -52, 66, 41, 52, M.PANEL);
    B(58, 10, -54, 60, 12, 54, M.METAL); B(58, 48, -54, 60, 50, 54, M.METAL);
    B(58, 12, -54, 60, 48, -52, M.METAL); B(58, 12, 52, 60, 48, 54, M.METAL);
    bakeLight(g.V, 1, 0.955);
    R.bridge = Object.assign(g.fin(true), { origin: [245, 76, 0], holo: [0, 24, 0] });
  })();

  /* ================= 动力核心中庭 ================= */
  (function buildReactor() {
    const g = mk(182, 246, 246, -91, -123, -123), B = g.B, C = g.C;
    B(-91, -123, -123, 91, 123, 123, M.NAVY);
    C(-89, -121, -121, 89, 121, 121);
    B(-89, -121, -121, 89, -119, 121, M.NAVY2); B(-89, 119, -121, 89, 121, 121, M.NAVY2);
    // 核心：发光内层 + 体素外构架
    g.CY(-101, 101, 0, 0, 13, M.E_CORE);
    for (let y = -90; y <= 90; y += 30) g.RY(y - 3, y + 3, 0, 0, 0, 16, M.NAVY2);
    for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + 0.39; const px = Math.round(Math.cos(a) * 22), pz = Math.round(Math.sin(a) * 22); B(px - 3, -104, pz - 3, px + 3, 104, pz + 3, M.SLATE); }
    for (let y = -100; y <= 100; y += 25) {
      g.RY(y - 2, y + 2, 0, 0, 17, 27, M.METAL);
      for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + 0.39; const px = Math.round(Math.cos(a) * 22), pz = Math.round(Math.sin(a) * 22); B(px - 2, y - 3, pz - 2, px + 2, y + 3, pz + 2, M.E_FRAME); }
    }
    for (let k = 0; k < 4; k++) {
      g.RY(101 + k * 4, 105 + k * 4, 0, 0, 0, 46 - k * 9, M.NAVY); g.RY(-105 - k * 4, -101 - k * 4, 0, 0, 0, 46 - k * 9, M.NAVY);
    }
    g.RY(105, 107, 0, 0, 38, 42, M.E_CYAN); g.RY(-107, -105, 0, 0, 38, 42, M.E_CYAN);
    g.RY(-120, -119, 0, 0, 52, 56, M.E_CYAN_D); g.RY(119, 120, 0, 0, 52, 56, M.E_CYAN_D);
    for (let k = 0; k < 8; k++) { const a = k * TAU / 8; const px = Math.cos(a), pz = Math.sin(a); B(Math.round(px * 60) - 1, -119, Math.round(pz * 60) - 1, Math.round(px * 60) + 1, -118, Math.round(pz * 60) + 1, M.E_AMBER_D); B(Math.round(px * 60) - 1, 118, Math.round(pz * 60) - 1, Math.round(px * 60) + 1, 119, Math.round(pz * 60) + 1, M.E_AMBER_D); }
    // 平台层
    for (const [L, yL] of [[1, -50], [2, 0], [3, 50]]) {
      B(-89, yL - 3, -89, 89, yL, -66, M.PANEL); B(-89, yL - 3, 66, 89, yL, 89, M.PANEL);
      B(-89, yL - 3, -66, -66, yL, 66, M.PANEL); B(66, yL - 3, -66, 89, yL, 66, M.PANEL);
      B(-66, yL + 4, -66, 66, yL + 5, -65, M.METAL); B(-66, yL + 4, 65, 66, yL + 5, 66, M.METAL); B(-66, yL + 4, -65, -65, yL + 5, 65, M.METAL); B(65, yL + 4, -65, 66, yL + 5, 65, M.METAL);
      for (let t = -64; t < 64; t += 8) { B(t, yL, -66, t + 1, yL + 4, -65, M.METAL); B(t, yL, 65, t + 1, yL + 4, 66, M.METAL); B(-66, yL, t, -65, yL + 4, t + 1, M.METAL); B(66, yL, t, 65, yL + 4, t + 1, M.METAL); }
      B(-66, yL - 4, -66, 66, yL - 3, -64, M.E_AMBER_D); B(-66, yL - 4, 64, 66, yL - 3, 66, M.E_AMBER_D); B(-66, yL - 4, -64, -64, yL - 3, 64, M.E_AMBER_D); B(64, yL - 4, -64, 66, yL - 3, 64, M.E_AMBER_D);
      // 叉臂
      for (const s of [-1, 1]) {
        if (L % 2 === 1) {
          const xa = s > 0 ? 40 : -66, xb = s > 0 ? 66 : -40, xc = s > 0 ? 33 : -40, xd = s > 0 ? 40 : -33;
          B(xa, yL - 4, -7, xb, yL, 7, M.PANEL); B(xc, yL - 4, -13, xd, yL, -5, M.PANEL_D); B(xc, yL - 4, 5, xd, yL, 13, M.PANEL_D);
          B(s > 0 ? 32 : -33, yL - 3, -12, s > 0 ? 33 : -32, yL - 1, -6, M.E_CYAN); B(s > 0 ? 32 : -33, yL - 3, 6, s > 0 ? 33 : -32, yL - 1, 12, M.E_CYAN);
          B(s > 0 ? 44 : -62, yL, -1, s > 0 ? 62 : -44, yL + 1, 1, M.E_AMBER_D);
          B(s > 0 ? 44 : -62, yL - 5, -4, s > 0 ? 62 : -44, yL - 4, 4, M.SLATE);
        } else {
          const za = s > 0 ? 40 : -66, zb = s > 0 ? 66 : -40, zc = s > 0 ? 33 : -40, zd = s > 0 ? 40 : -33;
          B(-7, yL - 4, za, 7, yL, zb, M.PANEL); B(-13, yL - 4, zc, -5, yL, zd, M.PANEL_D); B(5, yL - 4, zc, 13, yL, zd, M.PANEL_D);
          B(-12, yL - 3, s > 0 ? 32 : -33, -6, yL - 1, s > 0 ? 33 : -32, M.E_CYAN); B(6, yL - 3, s > 0 ? 32 : -33, 12, yL - 1, s > 0 ? 33 : -32, M.E_CYAN);
          B(-1, yL, s > 0 ? 44 : -62, 1, yL + 1, s > 0 ? 62 : -44, M.E_AMBER_D);
          B(-4, yL - 5, s > 0 ? 44 : -62, 4, yL - 4, s > 0 ? 62 : -44, M.SLATE);
        }
      }
    }
    // 支撑：从舱壁伸向核心
    const beam = (p0, p1, r, m) => { const n = Math.ceil(V3.dist(p0, p1) * 1.5); for (let i = 0; i <= n; i++) { const p = V3.lerp(p0, p1, i / n); B(Math.round(p[0]) - r, Math.round(p[1]) - r, Math.round(p[2]) - r, Math.round(p[0]) + r, Math.round(p[1]) + r, Math.round(p[2]) + r, m); } };
    for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
      beam([s1 * 89, s2 * 94, 0], [s1 * 27, s2 * 62, 0], 4, M.SLATE);
      beam([0, s2 * 94, s1 * 89], [0, s2 * 62, s1 * 27], 4, M.SLATE);
      beam([s1 * 62, s2 * 81, 0], [s1 * 54, s2 * 77, 0], 6, M.METAL); beam([0, s2 * 81, s1 * 62], [0, s2 * 77, s1 * 54], 6, M.METAL);
      beam([s1 * 84, s2 * 92, 0], [s1 * 80, s2 * 90, 0], 7, M.METAL); beam([0, s2 * 92, s1 * 84], [0, s2 * 90, s1 * 80], 7, M.METAL);
      B(s1 * 58 - 2, s2 * 79 - 2, -8, s1 * 58 + 2, s2 * 79 + 2, -7, M.E_FRAME); B(-8, s2 * 79 - 2, s1 * 58 - 2, -7, s2 * 79 + 2, s1 * 58 + 2, M.E_FRAME);
      B(s1 * 58 - 2, s2 * 79 - 2, 7, s1 * 58 + 2, s2 * 79 + 2, 8, M.E_FRAME); B(7, s2 * 79 - 2, s1 * 58 - 2, 8, s2 * 79 + 2, s1 * 58 + 2, M.E_FRAME);
    }
    // 角柱与舱壁
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const xa = sx > 0 ? 78 : -89, xb = sx > 0 ? 89 : -78, za = sz > 0 ? 78 : -89, zb = sz > 0 ? 89 : -78;
      B(xa, -121, za, xb, 121, zb, M.NAVY);
      const xi = sx > 0 ? 77 : -78, zi = sz > 0 ? 77 : -78;
      B(xi, -110, sz * 82, xi + 1, 110, sz * 86, M.E_AMBER_D); B(sx * 82, -110, zi, sx * 86, 110, zi + 1, M.E_AMBER_D);
    }
    for (const yL of [-50, 0, 50]) {
      for (const s of [-1, 1]) { B(-89, yL - 6, s > 0 ? 119 : -121, 89, yL - 3, s > 0 ? 121 : -119, M.SLATE); B(s > 0 ? 87 : -89, yL - 6, -89, s > 0 ? 89 : -87, yL - 3, 89, M.SLATE); }
    }
    for (const s of [-1, 1]) {
      for (let x = -60; x <= 60; x += 24) B(x, -108, s > 0 ? 120 : -121, x + 3, 108, s > 0 ? 121 : -120, M.E_CYAN_D);
      for (let z = -60; z <= 60; z += 24) B(s > 0 ? 88 : -89, -108, z, s > 0 ? 89 : -88, 108, z + 3, M.E_CYAN_D);
    }
    B(-89, -62, -16, -88, 62, 16, M.E_CORE_D);
    for (let y = -60; y < 60; y += 12) B(-88, y, -16, -87, y + 2, 16, M.NAVY2);
    bakeLight(g.V, 2, 0.945);
    R.reactor = Object.assign(g.fin(true), { origin: [-280, 0, 0] });
    // 旋转环带与套层（动态体素构件）
    const ringMesh = (R0, segs, thick, h) => {
      const S = 2 * (R0 + thick) + 4, o = S / 2;
      const V = new Vox(S, h + 2, S);
      V.ringY(0, h, o, o, R0, R0 + thick, M.METAL);
      V.ringY(h / 2 - 1, h / 2 + 1, o, o, R0 - 1, R0, M.E_RING);
      for (let k = 0; k < segs; k++) {
        const a = (k + 0.5) * TAU / segs, cx = o + Math.cos(a) * (R0 + thick / 2), cz = o + Math.sin(a) * (R0 + thick / 2);
        V.box(Math.round(cx) - 2, 0, Math.round(cz) - 2, Math.round(cx) + 2, h, Math.round(cz) + 2, 0);
        const b = k * TAU / segs, ex = o + Math.cos(b) * (R0 + thick), ez = o + Math.sin(b) * (R0 + thick);
        V.box(Math.round(ex) - 1, 0, Math.round(ez) - 1, Math.round(ex) + 1, h, Math.round(ez) + 1, M.E_FRAME);
      }
      return { mesh: meshVox(V, {}), c: [o, (h + 2) / 2, o] };
    };
    R.reactor.rings = [ringMesh(44, 12, 7, 6), ringMesh(52, 16, 7, 6), ringMesh(52, 16, 7, 6), ringMesh(44, 12, 7, 6)];
    const S = 70, o = 35;
    const Vs = new Vox(S, 16, S);
    Vs.ringY(0, 14, o, o, 27, 31, M.METAL);
    Vs.ringY(5, 9, o, o, 25, 27, M.E_CORE_D);
    for (let k = 0; k < 8; k++) { const a = k * TAU / 8, cx = o + Math.cos(a) * 29, cz = o + Math.sin(a) * 29; Vs.box(Math.round(cx) - 3, 3, Math.round(cz) - 3, Math.round(cx) + 3, 11, Math.round(cz) + 3, 0); }
    R.reactor.sleeve = { mesh: meshVox(Vs, {}), c: [o, 8, o] };
  })();

  /* ================= 贯通式机库 ================= */
  (function buildHangar() {
    const g = mk(397, 62, 131, -25, -1, -20), B = g.B, C = g.C;
    B(-2, -1, -2, 372, 61, 112, M.PANEL_D);
    C(0, 0, 0, 370, 60, 110);
    B(0, 0, 40, 370, 1, 70, M.PANEL_D);
    B(0, 1, 44, 370, 2, 46, M.E_GUIDE); B(0, 1, 64, 370, 2, 66, M.E_GUIDE);
    for (let x = 10; x < 370; x += 20) B(x, 1, 53, x + 8, 2, 57, M.E_AMBER_D);
    B(0, 0, 2, 370, 1, 4, M.E_AMBER_D); B(0, 0, 106, 370, 1, 108, M.E_AMBER_D);
    // 内侧墙：泊位凹位
    B(0, 0, -18, 370, 60, 0, M.PANEL_D);
    const alcoves = [];
    for (let i = 0; i < 8; i++) {
      const x0 = 14 + i * 42;
      C(x0, 6, -16, x0 + 32, 38, 0);
      B(x0, 4, -16, x0 + 32, 6, 0, M.PANEL_D);
      B(x0 + 4, 10, -16, x0 + 28, 34, -15, M.E_BERTH);
      B(x0 - 2, 6, -2, x0, 40, 0, M.SLATE); B(x0 + 32, 6, -2, x0 + 34, 40, 0, M.SLATE); B(x0 - 2, 38, -2, x0 + 34, 40, 0, M.SLATE);
      B(x0 + 3, 6, -1, x0 + 29, 7, 0, M.E_GUIDE);
      B(x0 + 2, 42, -16, x0 + 30, 44, -14, M.E_AMBER_D);
      alcoves.push([x0 + 16, 11, -8]);
    }
    // 侧墙走道
    B(0, 44, 0, 370, 46, 8, M.PANEL_D);
    B(0, 50, 7, 370, 51, 8, M.METAL);
    for (let x = 2; x < 370; x += 10) B(x, 46, 7, x + 1, 50, 8, M.METAL);
    for (let x = 10; x < 360; x += 42) { B(x, 43, 3, x + 22, 44, 5, M.E_AMBER_D); B(x + 6, 50, 0, x + 22, 54, 1, M.E_CYAN_D); }
    // 外侧墙：宽阔舱口 + 伸出式泊位构架
    C(100, 4, 108, 300, 54, 112);
    B(96, 2, 108, 98, 56, 110, M.SLATE); B(302, 2, 108, 304, 56, 110, M.SLATE); B(96, 56, 108, 304, 58, 110, M.SLATE);
    B(100, 54, 108, 300, 55, 110, M.E_AMBER_D); B(100, 3, 108, 300, 4, 110, M.E_AMBER_D);
    const cradles = [];
    for (const x0 of [14, 56, 324]) {
      B(x0 + 2, 10, 107, x0 + 30, 40, 110, M.PANEL);
      for (const xa of [x0 + 3, x0 + 27]) { B(xa, 20, 92, xa + 2, 22, 108, M.METAL); B(xa, 34, 92, xa + 2, 36, 108, M.METAL); }
      B(x0 + 6, 27, 106, x0 + 26, 29, 107, M.E_BERTH);
      B(x0 + 5, 22, 92, x0 + 25, 23, 93, M.E_CYAN_D);
      cradles.push([x0 + 16, 28, 100]);
    }
    for (let x = 110; x < 300; x += 38) B(x, 56, 108, x + 20, 59, 110, M.NAVY2);
    // 跨舱桥架与维修构架
    for (const x of [130, 220, 310]) {
      B(x, 50, 0, x + 6, 52, 110, M.SLATE); B(x, 44, 0, x + 6, 46, 110, M.SLATE);
      for (let z = 4; z < 106; z += 12) B(x + 1, 46, z, x + 5, 50, z + 2, M.SLATE);
      B(x + 2, 43, 10, x + 4, 44, 100, M.E_AMBER_D);
      for (const z of [30, 80]) {
        B(x + 2, 30, z, x + 4, 44, z + 2, M.METAL); B(x, 28, z - 4, x + 6, 30, z + 4, M.METAL);
        B(x, 24, z - 4, x + 2, 28, z - 2, M.METAL); B(x, 24, z + 2, x + 2, 28, z + 4, M.METAL);
        B(x + 2, 27, z - 1, x + 4, 28, z + 1, M.E_CYAN);
      }
    }
    // 顶部桁架与灯带
    for (let x = 20; x < 370; x += 40) {
      B(x, 52, 0, x + 6, 60, 110, M.NAVY);
      B(x + 12, 59, 26, x + 34, 60, 28, M.E_AMBER_D); B(x + 12, 59, 82, x + 34, 60, 84, M.E_AMBER_D);
    }
    B(0, 56, 50, 370, 58, 60, M.NAVY);
    // 深处第二重舱口
    const oct = (yy, zz, r) => Math.abs(yy - 22) <= r && Math.abs(zz - 55) <= r && (Math.abs(yy - 22) + Math.abs(zz - 55)) <= r * 1.6;
    B(-25, 0, 33, -2, 44, 77, M.NAVY);
    g.EX(-2, 0, 0, 44, 33, 77, (y, z) => oct(y, z, 19), 0);
    g.EX(-23, -2, 0, 44, 33, 77, (y, z) => oct(y, z, 18), 0);
    g.EX(-24, -23, 0, 44, 33, 77, (y, z) => oct(y, z, 18) && (Math.abs(y - 22) < 5 && Math.abs(z - 55) < 5), M.E_HATCH);
    for (const x of [-6, -12, -18]) g.EX(x, x + 2, 0, 44, 33, 77, (y, z) => oct(y, z, 19), M.E_HATCH);
    g.EX(0, 3, 0, 44, 33, 77, (y, z) => oct(y, z, 23) && !oct(y, z, 19), M.METAL);
    g.EX(3, 4, 0, 44, 33, 77, (y, z) => oct(y, z, 22) && !oct(y, z, 21), M.E_AMBER_D);
    // 前端：封闭舱门与控制廊窗
    B(368, 4, 40, 370, 30, 70, M.NAVY); B(367, 4, 38, 368, 32, 40, M.E_AMBER_D); B(367, 4, 70, 368, 32, 72, M.E_AMBER_D); B(367, 30, 38, 368, 32, 72, M.E_AMBER_D);
    B(366, 40, 30, 368, 54, 80, M.E_SCREEN_C);
    for (let z = 30; z <= 80; z += 10) B(365, 40, z - 1, 366, 54, z, M.NAVY2);
    B(0, 3, 2, 370, 4, 3, M.E_AMBER_D);
    bakeLight(g.V, 2, 0.95);
    R.hangar = Object.assign(g.fin(true), { origin: [-140, -22, 44], alcoves, cradles });
  })();

  /* ================= 能量装填与导能长廊 ================= */
  (function buildCorridor() {
    const g = mk(352, 62, 112, -1, -1, -1), B = g.B, C = g.C;
    B(-1, -1, -1, 351, 61, 111, M.PANEL_D);
    C(0, 0, 0, 350, 60, 110);
    B(0, 0, 45, 350, 1, 65, M.PANEL_D); B(0, 1, 54, 350, 2, 56, M.E_CYAN_D);
    for (let x = 4; x < 300; x += 16) { B(x, 1, 48, x + 6, 2, 50, M.E_AMBER_D); B(x, 1, 60, x + 6, 2, 62, M.E_AMBER_D); }
    // 装填装置
    for (let i = 0; i < 6; i++) {
      const x0 = 34 + i * 50;
      for (const side of [0, 1]) {
        const z0 = side ? 70 : 14, z1 = z0 + 26;
        B(x0, 1, z0, x0 + 30, 8, z1, M.SLATE);
        for (const [cx, cz] of [[0, 0], [26, 0], [0, 22], [26, 22]]) B(x0 + cx, 8, z0 + cz, x0 + cx + 4, 48, z0 + cz + 4, M.PANEL);
        B(x0, 48, z0, x0 + 30, 54, z1, M.PANEL); C(x0 + 9, 48, z0 + 9, x0 + 21, 54, z0 + 17);
        B(x0 + 9, 46, z0 + 9, x0 + 21, 48, z0 + 17, M.NAVY2);
        const zo = side ? z1 - 2 : z0;
        B(x0 + 4, 8, zo, x0 + 26, 48, zo + 2, M.NAVY);
        B(x0, 8, z0 + 4, x0 + 2, 48, z0 + 22, M.NAVY); B(x0 + 28, 8, z0 + 4, x0 + 30, 48, z0 + 22, M.NAVY);
        B(x0 + 11, 9, z0 + 9, x0 + 19, 46, z0 + 17, M.E_BLOCK);
        for (const yy of [18, 30, 42]) B(x0 + 10, yy, z0 + 8, x0 + 20, yy + 2, z0 + 18, M.NAVY2);
        const zi = side ? z0 : z1 - 2;
        B(x0 + 4, 8, zi, x0 + 26, 10, zi + 2, M.METAL); B(x0 + 4, 24, zi, x0 + 26, 26, zi + 2, M.METAL);
        B(x0 + 13, 8, zi, x0 + 17, 46, zi + 2, M.NAVY2);
        B(x0 + 5, 12, zi, x0 + 12, 22, zi + 1, M.E_AMBER_D); B(x0 + 18, 12, zi, x0 + 25, 22, zi + 1, M.E_AMBER_D);
        B(x0 + 5, 28, zi, x0 + 12, 40, zi + 1, M.E_AMBER_D); B(x0 + 18, 28, zi, x0 + 25, 40, zi + 1, M.E_AMBER_D);
        B(x0 + 2, 2, side ? z1 : z0 - 1, x0 + 28, 6, side ? z1 + 1 : z0, M.E_SEAM);
      }
      B(x0 + 20, 20, 0, x0 + 30, 24, 1, M.E_CYAN_D); B(x0 + 20, 20, 109, x0 + 30, 24, 110, M.E_CYAN_D);
    }
    // 槽列导轨
    for (const z of [40, 68]) {
      B(0, 11, z, 300, 13, z + 2, M.METAL); B(0, 33, z, 300, 35, z + 2, M.METAL);
      for (let x = 12; x < 300; x += 50) { B(x, 9, z, x + 4, 11, z + 2, M.SLATE); B(x, 35, z, x + 4, 37, z + 2, M.SLATE); }
    }
    // 门式框架
    for (const x of [6, 78, 150, 222, 294]) {
      B(x, 1, 2, x + 10, 59, 12, M.PANEL); B(x, 1, 98, x + 10, 59, 108, M.PANEL); B(x, 48, 2, x + 10, 58, 108, M.PANEL); B(x, 46, 12, x + 10, 48, 98, M.SLATE);
      B(x + 3, 8, 12, x + 7, 44, 13, M.E_SEAM); B(x + 3, 8, 97, x + 7, 44, 98, M.E_SEAM);
      B(x + 2, 46, 20, x + 8, 47, 90, M.E_AMBER_D);
      B(x, 1, 12, x + 10, 2, 98, M.SLATE); B(x + 3, 2, 46, x + 7, 3, 64, M.E_AMBER_D);
    }
    // 悬置导能构件
    for (const z of [48, 55, 62]) {
      B(0, 52, z - 1, 300, 54, z + 1, M.E_FLOW);
      for (let x = 12; x < 300; x += 25) B(x, 51, z - 2, x + 3, 55, z + 2, M.NAVY);
      for (let x = 20; x < 300; x += 50) B(x, 54, z - 1, x + 2, 59, z + 1, M.METAL);
    }
    B(0, 40, 4, 300, 42, 6, M.E_FLOW_A); B(0, 40, 104, 300, 42, 106, M.E_FLOW_A);
    for (let x = 10; x < 300; x += 50) { B(x, 38, 2, x + 4, 44, 7, M.SLATE); B(x, 38, 103, x + 4, 44, 108, M.SLATE); }
    // 远端发光腔口
    B(300, 1, 2, 350, 59, 108, M.NAVY);
    const oc = (sc) => (y, z) => { const dy = Math.abs(y - 30), dz = Math.abs(z - 55); return dy < 22 * sc && dz < 40 * sc && (dy / 22 + dz / 40) < 1.32 * sc; };
    g.EX(300, 304, 0, 60, 10, 100, oc(1.14), 0); g.EX(304, 308, 0, 60, 10, 100, oc(1.07), 0); g.EX(308, 340, 0, 60, 10, 100, oc(1.0), 0);
    g.EX(339, 340, 0, 60, 10, 100, oc(1.0), M.E_CAVITY);
    for (const x of [314, 324]) g.EX(x, x + 2, 0, 60, 10, 100, (y, z) => oc(1.0)(y, z) && !oc(0.84)(y, z), M.E_FLOW);
    g.EX(338, 339, 0, 60, 10, 100, (y, z) => oc(1.0)(y, z) && (Math.abs(y - 30) < 2 || Math.abs(z - 55) < 2), M.NAVY2);
    g.EX(297, 300, 0, 60, 10, 100, (y, z) => oc(1.26)(y, z) && !oc(1.14)(y, z), M.METAL);
    g.EX(296, 297, 0, 60, 10, 100, (y, z) => oc(1.22)(y, z) && !oc(1.18)(y, z), M.E_SEAM);
    // 近端舱门
    B(0, 4, 40, 1, 36, 70, M.NAVY2); B(1, 4, 38, 2, 38, 72, M.E_AMBER_D); B(1, 36, 38, 2, 38, 72, M.E_AMBER_D);
    bakeLight(g.V, 2, 0.94);
    R.corridor = Object.assign(g.fin(true), { origin: [-130, -22, -154], cavity: [330, 30, 55] });
    // 能量块（透明体素外壳 + 发光内核）与合拢夹具
    const Vt = new Vox(6, 6, 6); Vt.box(0, 0, 0, 6, 6, 6, M.T_ENERGY);
    const Vc = new Vox(6, 6, 6); Vc.box(2, 2, 2, 4, 4, 4, M.E_BLOCK);
    R.corridor.block = { meshT: meshVox(Vt, { zone: 1 }), mesh: meshVox(Vc, { zone: 1 }), c: [3, 3, 3] };
    const Vj = new Vox(16, 8, 10);
    Vj.box(0, 0, 0, 16, 6, 10, M.PANEL); Vj.box(0, 0, 0, 16, 1, 10, M.NAVY2);
    Vj.box(3, 0, 2, 13, 1, 8, M.E_CLAMP);
    Vj.box(0, 6, 0, 16, 7, 10, M.SLATE); Vj.box(6, 7, 3, 10, 8, 7, M.METAL);
    R.corridor.jaw = { mesh: meshVox(Vj, { zone: 1 }), c: [8, 0, 5] };
  })();

  return R;
};
