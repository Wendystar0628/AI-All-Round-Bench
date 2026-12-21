'use strict';
/* 四处舰内空间：舰桥 / 动力核心中庭 / 贯通式机库 / 能量装填与导能长廊
   全部填充进旗舰同一体素网格（同一格距）。 */
(function (VS) {
  const M = VS.M, MAT = VS.MAT;
  const beam = VS.beam, cbox = VS.cbox;

  VS.buildInteriors = function (g, info) {
    const FL = MAT.I_FLOOR, WL = MAT.I_WALL, PN = MAT.I_PANEL, TR = MAT.I_TRIM, MT = MAT.I_METAL, DK = MAT.I_DARK, D2 = MAT.DARK2;
    const SCN = MAT.SCR_C, SCA = MAT.SCR_A, SCW = MAT.SCR_W, SCM = MAT.SCR_M, SCG = MAT.SCR_G, GD = MAT.GUIDE,
      CD = MAT.CONDUIT, CH = MAT.CHAMBER, CG = MAT.CORE_G, CI = MAT.CORE_I, GATE = MAT.GATE, CC = MAT.CORR_C;
    const rnd = M.rng(977);
    const L = info.zoneLights = { bridge: [], reactor: [], hangar: [], corridor: [] };
    const CY = [0.35, 1.5, 2.0], AM = [2.0, 1.1, 0.4], WH = [1.4, 1.7, 2.0];

    // ================= 挖出腔体 =================
    g.box(-160, -70, -160, 30, 40, 240, 0);        // 机库
    g.box(-170, -55, -100, -156, 25, 170, 0);      // 机库口
    g.box(-65, 100, 230, 65, 160, 360, 0);         // 舰桥
    g.box(-55, 105, 352, 55, 155, 366, 0);         // 观景开口
    g.box(-14, 158, 238, 14, 182, 262, 0);         // 舰桥顶部竖井
    g.box(-125, -125, -415, 125, 125, -195, 0);    // 动力中庭
    g.box(55, -40, 60, 155, 30, 380, 0);           // 能量长廊
    g.box(30, -55, 330, 160, 45, 380, 0);          // 长廊尽头腔口室

    // ================= 舰桥 =================
    {
      const Y0 = 100, Y1 = 160;
      g.box(-65, Y0, 230, 65, Y0, 360, FL);
      g.box(-65, Y1, 230, 65, Y1, 360, DK);
      g.box(-65, Y0, 230, -65, Y1, 360, WL); g.box(65, Y0, 230, 65, Y1, 360, WL);
      g.box(-65, Y0, 230, 65, Y1, 230, WL); g.box(-65, Y0, 360, 65, Y1, 360, WL);
      // 竖井内壁
      g.box(-14, 160, 238, -14, 176, 262, MT); g.box(14, 160, 238, 14, 176, 262, MT);
      g.box(-14, 160, 238, 14, 176, 238, MT); g.box(-14, 160, 262, 14, 176, 262, MT);
      // 观景开口（重新挖开被衬层覆盖的部分）与顶部竖井
      g.box(-55, 105, 352, 55, 155, 366, 0);
      g.box(-13, 158, 239, 13, 182, 261, 0);
      // 竖井导引光环与角标
      for (let y = 163; y <= 175; y += 4) {
        g.box(-13, y, 239, 13, y, 239, CD); g.box(-13, y, 261, 13, y, 261, CD);
        g.box(-13, y, 239, -13, y, 261, CD); g.box(13, y, 239, 13, y, 261, CD);
      }
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.box(sx * 13, 160, 250 + sz * 11, sx * 13, 176, 250 + sz * 11, GD);
      // 舱顶入口围框与引导灯带
      g.box(-19, 177, 233, 19, 179, 267, MT);
      g.box(-13, 177, 239, 13, 182, 261, 0);
      g.box(-14, 180, 237, 14, 180, 237, GD); g.box(-14, 180, 263, 14, 180, 263, GD);
      g.box(-15, 180, 238, -15, 180, 262, GD); g.box(15, 180, 238, 15, 180, 262, GD);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(sx * 17, 180, 250 + sz * 15, sx * 17, 180, 250 + sz * 15, GD);
      for (let x = 26; x <= 66; x += 10) { g.box(x, 177, 249, x + 5, 177, 251, GD); g.box(-x - 5, 177, 249, -x, 177, 251, GD); }
      for (let z = 274; z <= 334; z += 10) { g.box(-1, 177, z, 1, 177, z + 5, GD); }
      // 观景开口窗框
      g.box(-22, 105, 359, -20, 155, 360, MT); g.box(20, 105, 359, 22, 155, 360, MT);
      g.box(-55, 105, 359, 55, 107, 360, MT); g.box(-55, 153, 359, 55, 155, 360, MT);
      g.box(-56, 104, 358, 56, 104, 361, TR);
      // 指挥中枢
      const cx = 0, cz = 296;
      g.cyl(1, cx, cz, 101, 104, 27, 27, PN);
      g.cyl(1, cx, cz, 105, 108, 20, 20, TR);
      g.cyl(1, cx, cz, 109, 112, 13, 13, PN);
      g.cyl(1, cx, cz, 113, 121, 5, 5, MT);
      g.ring(1, cx, cz, 105, 105, 22, 25, SCN);
      g.ring(1, cx, cz, 109, 109, 15, 18, SCA);
      g.cyl(1, cx, cz, 122, 123, 4, 4, SCW);
      // 悬置显示结构
      g.ring(1, cx, cz, 130, 133, 21, 25, MT);
      g.ring(1, cx, cz, 129, 129, 22, 24, SCN);
      g.ring(1, cx, cz, 134, 135, 12, 14, MT);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        g.box(cx + dx * 23 - 1, 133, cz + dz * 23 - 1, cx + dx * 23 + 1, 152, cz + dz * 23 + 1, MT);
        g.box(cx + dx * 18 - 1, 135, cz + dz * 18 - 1, cx + dx * 18 + 1, 137, cz + dz * 18 + 1, MT);
      }
      // 地面导引线
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (let r = 30; r < 60; r++) g.s(cx + dx * r, Y0, cz + dz * r, GD);
      }
      g.ring(1, cx, cz, Y0, Y0, 30, 31, GD);
      // 两侧平台（下层控制台 + 上层平台）
      for (const s of [-1, 1]) {
        const xi = s * 40, xw = s * 65;
        const xa = Math.min(xi, xw), xb = Math.max(xi, xw);
        // 上层平台
        g.box(xa, 126, 242, xb, 128, 350, PN);
        g.box(xa, 129, 242, xb, 129, 350, TR);
        g.box(Math.min(xi, xi + s * 2), 130, 242, Math.max(xi, xi + s * 2), 134, 350, MT);
        for (let z = 246; z <= 346; z += 25) {
          g.box(Math.min(xi + s * 3, xi + s * 7), Y0 + 1, z, Math.max(xi + s * 3, xi + s * 7), 125, z + 4, MT);
          g.box(Math.min(xi + s * 3, xi + s * 7), 130, z, Math.max(xi + s * 3, xi + s * 7), 145, z + 3, D2);
        }
        // 下层控制台
        for (let z = 246; z <= 340; z += 16) {
          const x0 = Math.min(s * 44, s * 52), x1 = Math.max(s * 44, s * 52);
          g.box(x0, Y0 + 1, z, x1, Y0 + 5, z + 11, PN);
          g.box(Math.min(s * 44, s * 46), Y0 + 6, z, Math.max(s * 44, s * 46), Y0 + 9, z + 11, SCN);
          g.box(Math.min(s * 48, s * 52), Y0 + 6, z + 1, Math.max(s * 48, s * 52), Y0 + 6, z + 10, SCA);
          // 上层控制台
          const x2 = Math.min(s * 46, s * 53), x3 = Math.max(s * 46, s * 53);
          g.box(x2, 130, z, x3, 134, z + 11, PN);
          g.box(Math.min(s * 46, s * 48), 135, z, Math.max(s * 46, s * 48), 138, z + 11, rnd() < 0.5 ? SCN : SCM);
        }
        // 墙面显示板
        for (let z = 244; z <= 346; z += 34) {
          const m = [SCN, SCA, SCW, SCG, SCM][Math.floor(rnd() * 5)];
          g.box(Math.min(s * 63, s * 64), 138, z, Math.max(s * 63, s * 64), 152, z + 26, m);
          g.box(Math.min(s * 62, s * 63), 136, z - 1, Math.max(s * 62, s * 63), 154, z + 27, MT);
        }
        // 阶梯
        for (let k = 0; k < 8; k++) g.box(Math.min(s * 40, s * 47), Y0 + 1 + k * 3, 232 + k * 2, Math.max(s * 40, s * 47), Y0 + 3 + k * 3, 248, PN);
        L.bridge.push({ pos: [s * 52, 118, 296], col: [0.2, 0.75, 1.0], r: 90 });
      }
      // 顶部横梁与纵向梁 + 顶灯
      for (const z of [268, 300, 332]) {
        g.box(-65, 152, z, 65, 158, z + 5, MT);
        g.box(-65, 151, z + 2, 65, 151, z + 3, CD);
      }
      for (let z = 244; z <= 350; z += 16) {
        for (const x of [-58, -22, 22, 58]) g.box(x - 6, 159, z, x + 6, 159, z + 9, SCW);
      }
      for (const x of [-52, 52]) g.box(x - 1, 127, 244, x + 1, 127, 348, GD);
      for (const x of [-34, 34]) g.box(x - 2, 153, 230, x + 2, 157, 360, MT);
      // 悬置显示板
      const panels = [[-6, 140, 276, 26, 12, 0], [26, 140, 276, 30, 12, 0], [0, 143, 320, 40, 10, 0], [30, 138, 316, 18, 16, 1],
      [44, 146, 300, 16, 8, 1], [0, 146, 268, 24, 8, 0], [22, 146, 342, 20, 8, 0], [-20, 146, 340, 14, 8, 0]];
      panels.forEach((p, i) => {
        const [x, y, z, w, h, ax] = p;
        const m = [SCN, SCW, SCA, SCM, SCG][i % 5];
        if (ax === 0) { g.box(x - w / 2, y, z, x + w / 2, y + h, z, m); g.box(x - w / 2 - 1, y - 1, z - 1, x + w / 2 + 1, y + h + 1, z - 1, MT); g.box(x - 1, y + h + 1, z - 1, x + 1, 152, z, D2); }
        else { g.box(x, y, z - w / 2, x, y + h, z + w / 2, m); g.box(x - 1, y - 1, z - w / 2 - 1, x - 1, y + h + 1, z + w / 2 + 1, MT); g.box(x - 1, y + h + 1, z - 1, x, 152, z + 1, D2); }
      });
      // 后墙大屏与门
      g.box(-52, 112, 231, -22, 150, 231, SCN); g.box(22, 112, 231, 52, 150, 231, SCN);
      g.box(-53, 111, 231, -21, 151, 232, MT); g.box(21, 111, 231, 53, 151, 232, MT);
      g.box(-16, 102, 229, 16, 142, 231, 0);
      g.box(-16, 102, 231, 16, 142, 231, DK);
      g.box(-18, 100, 231, -17, 144, 232, TR); g.box(17, 100, 231, 18, 144, 232, TR); g.box(-18, 144, 231, 18, 145, 232, TR);
      g.box(-14, 118, 232, 14, 119, 232, SCA);
      // 窗前控制台
      for (let x = -52; x <= 40; x += 14) {
        g.box(x, Y0 + 1, 352, x + 10, Y0 + 4, 358, PN);
        g.box(x, Y0 + 5, 356, x + 10, Y0 + 8, 357, rnd() < 0.5 ? SCN : SCW);
      }
      // 近景设备（遮住画面边缘的构架）
      g.box(-30, Y0 + 1, 262, -22, Y0 + 11, 270, PN);
      g.box(-29, Y0 + 12, 263, -23, Y0 + 14, 269, MT);
      g.box(-22, Y0 + 4, 263, -21, Y0 + 9, 269, SCN);
      L.bridge.push({ pos: [0, 118, 296], col: [0.3, 1.1, 1.4], r: 120 });
      L.bridge.push({ pos: [0, 130, 350], col: [0.5, 0.65, 0.85], r: 110 });
      L.bridge.push({ pos: [0, 146, 250], col: [0.25, 0.9, 1.2], r: 90 });
      L.bridge.push({ pos: [45, 125, 250], col: [0.2, 0.7, 0.95], r: 95 });
      L.bridge.push({ pos: [-45, 125, 335], col: [0.2, 0.7, 0.95], r: 95 });
      L.bridge.push({ pos: [45, 125, 335], col: [0.2, 0.7, 0.95], r: 95 });
    }

    // ================= 动力核心中庭 =================
    {
      const cx = 0, cz = -305;
      g.box(-125, -125, -415, 125, -125, -195, FL);
      g.box(-125, 125, -415, 125, 125, -195, DK);
      g.box(-125, -125, -415, -125, 125, -195, WL); g.box(125, -125, -415, 125, 125, -195, WL);
      g.box(-125, -125, -415, 125, 125, -415, WL); g.box(-125, -125, -195, 125, 125, -195, WL);
      // 壁面肋
      for (let z = -405; z <= -205; z += 25) { g.box(-125, -125, z, -120, 125, z + 6, PN); g.box(120, -125, z, 125, 125, z + 6, PN); }
      for (let x = -115; x <= 115; x += 25) { g.box(x, -125, -415, x + 6, 125, -410, PN); g.box(x, -125, -200, x + 6, 125, -195, PN); }
      // 四角巨柱
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const x0 = sx < 0 ? -125 : 104, z0 = sz < 0 ? -415 : -216;
        g.box(x0, -125, z0, x0 + 21, 125, z0 + 21, DK);
        g.box(x0 + 6, -125, z0 + 6, x0 + 15, 125, z0 + 15, MT);
        g.box(x0 + 10, -125, z0 + 10, x0 + 11, 125, z0 + 11, CD);
      }
      // 核心
      g.cyl(1, cx, cz, -125, 125, 13, 13, CI);
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + 0.26, x = Math.round(cx + 25 * Math.cos(a)), z = Math.round(cz + 25 * Math.sin(a));
        g.box(x - 1, -125, z - 1, x + 1, 125, z + 1, CG);
      }
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + 0.39, x = Math.round(cx + 37 * Math.cos(a)), z = Math.round(cz + 37 * Math.sin(a));
        g.box(x - 2, -125, z - 2, x + 2, 125, z + 2, MT);
      }
      for (let y = -120; y <= 120; y += 30) {
        g.ring(1, cx, cz, y, y + 5, 31, 41, DK);
        g.ring(1, cx, cz, y + 2, y + 3, 41, 42, CD);
      }
      g.ring(1, cx, cz, -125, -120, 30, 46, MT);
      g.ring(1, cx, cz, 120, 125, 30, 46, MT);
      // 多层平台
      const LV = [-105, -55, -5, 45, 95];
      LV.forEach((y, li) => {
        g.box(-125, y, -415, 125, y + 2, -195, FL);
        for (let x = -100; x <= 100; x++) for (let z = -100; z <= 100; z++) {
          if (x * x + z * z < 100 * 100) g.box(cx + x, y, cz + z, cx + x, y + 2, cz + z, 0);
        }
        g.ring(1, cx, cz, y + 3, y + 4, 99, 101, MT);
        for (let a = 0; a < 360; a += 15) {
          const x = Math.round(cx + 100 * Math.cos(a * Math.PI / 180)), z = Math.round(cz + 100 * Math.sin(a * Math.PI / 180));
          g.box(x - 1, y + 5, z - 1, x + 1, y + 8, z + 1, MT);
        }
        // 平台底面梁与流光
        g.ring(1, cx, cz, y - 1, y - 1, 100, 104, DK);
        g.ring(1, cx, cz, y - 2, y - 2, 102, 103, CD);
        // 分叉栈桥
        const dirs = li % 2 ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]];
        for (const [dx, dz] of dirs) {
          const a0 = 42, a1 = 100;
          if (dx) {
            const xa = Math.min(cx + dx * a0, cx + dx * a1), xb = Math.max(cx + dx * a0, cx + dx * a1);
            g.box(xa, y, cz - 6, xb, y + 2, cz + 6, PN);
            g.box(xa, y + 3, cz - 6, xb, y + 5, cz - 5, MT); g.box(xa, y + 3, cz + 5, xb, y + 5, cz + 6, MT);
            g.box(xa, y + 3, cz - 1, xb, y + 3, cz + 1, GD);
            g.box(xa, y - 2, cz - 2, xb, y - 1, cz + 2, MT);
          } else {
            const za = Math.min(cz + dz * a0, cz + dz * a1), zb = Math.max(cz + dz * a0, cz + dz * a1);
            g.box(cx - 6, y, za, cx + 6, y + 2, zb, PN);
            g.box(cx - 6, y + 3, za, cx - 5, y + 5, zb, MT); g.box(cx + 5, y + 3, za, cx + 6, y + 5, zb, MT);
            g.box(cx - 1, y + 3, za, cx + 1, y + 3, zb, GD);
            g.box(cx - 2, y - 2, za, cx + 2, y - 1, zb, MT);
          }
        }
        // 壁面流光带
        g.box(-124, y + 10, -414, -123, y + 12, -196, CD); g.box(123, y + 10, -414, 124, y + 12, -196, CD);
        g.box(-124, y + 10, -414, 124, y + 12, -413, CD); g.box(-124, y + 10, -197, 124, y + 12, -196, CD);
        L.reactor.push({ pos: [0, y + 14, cz], col: [0.05, 0.18, 0.24], r: 120 });
      });
      // 巨支撑：舱壁伸向核心
      for (const [sx, sz, y] of [[1, 1, -80], [-1, 1, -80], [1, -1, 80], [-1, -1, 80], [1, 1, 20], [-1, -1, -20]]) {
        beam(g, sx * 120, y, cz + sz * 100, sx * 40, y, cz + sz * 34, 11, MT);
        beam(g, sx * 120, y, cz + sz * 100, sx * 40, y, cz + sz * 34, 5, DK);
        g.box(sx * 40 - 5, y - 6, cz + sz * 34 - 5, sx * 40 + 5, y + 6, cz + sz * 34 + 5, MT);
      }
      L.reactor.push({ pos: [0, 0, cz], col: [0.22, 0.8, 1.0], r: 170 });
      L.reactor.push({ pos: [0, 100, cz], col: [0.12, 0.4, 0.5], r: 130 });
      L.reactor.push({ pos: [0, -100, cz], col: [0.12, 0.4, 0.5], r: 130 });
    }

    // ================= 贯通式机库 =================
    {
      g.box(-160, -70, -160, 30, -70, 240, FL);
      g.box(-160, 40, -160, 30, 40, 240, DK);
      g.box(30, -70, -160, 30, 40, 240, WL); g.box(-160, -70, -160, -160, 40, 240, WL);
      g.box(-160, -70, -160, 30, 40, -160, WL); g.box(-160, -70, 240, 30, 40, 240, WL);
      // 机库口（重新挖开被内壁衬层覆盖的部分）
      g.box(-172, -55, -100, -155, 25, 170, 0);
      // 机库口框与导引灯
      g.box(-170, -62, -107, -158, -55, 177, MT); g.box(-170, 25, -107, -158, 32, 177, MT);
      g.box(-170, -62, -107, -158, 32, -100, MT); g.box(-170, -62, 170, -158, 32, 177, MT);
      for (let z = -96; z <= 166; z += 12) {
        g.box(-169, -56, z, -166, -55, z + 4, GD); g.box(-169, 25, z, -166, 26, z + 4, GD);
      }
      for (let y = -50; y <= 20; y += 14) { g.box(-169, y, -101, -166, y + 4, -100, GD); g.box(-169, y, 170, -166, y + 4, 171, GD); }
      // 地面导引光与停机坪
      for (const x of [-128, -66, -4]) g.box(x - 1, -70, -150, x + 1, -70, 232, GD);
      for (const [x, z] of [[-100, -110], [-100, 60], [-100, 200], [-30, -110], [-30, 60]]) {
        g.ring(1, x, z, -70, -70, 15, 17, GD);
        g.box(x - 1, -70, z - 15, x + 1, -70, z + 15, CD);
      }
      // 顶部梁
      for (let z = -152; z <= 232; z += 40) g.box(-160, 34, z, 30, 40, z + 6, MT);
      for (const x of [-110, -40]) g.box(x - 3, 36, -160, x + 3, 40, 240, MT);
      // 跨舱桥架 + 抽象维修构架
      for (const z of [-88, 12, 112]) {
        g.box(-160, 6, z, 30, 14, z + 12, PN);
        g.box(-160, 15, z, 30, 16, z + 12, TR);
        g.box(-160, 5, z - 1, 30, 5, z + 13, MT);
        g.box(-160, 17, z, 30, 19, z + 1, MT); g.box(-160, 17, z + 11, 30, 19, z + 12, MT);
        for (let x = -150; x <= 20; x += 22) g.box(x, 4, z + 5, x + 5, 5, z + 7, GD);
        for (const x of [-124, -44]) {
          g.box(x - 4, -4, z + 3, x + 4, 5, z + 9, MT);
          g.box(x - 2, -18, z + 5, x + 2, -4, z + 7, PN);
          g.box(x - 5, -20, z + 2, x + 5, -18, z + 10, MT);
          g.box(x - 1, -23, z + 5, x + 1, -20, z + 7, GD);
        }
      }
      // 泊位凹位（内侧墙）
      for (let i = 0; i < 9; i++) {
        const z0 = -146 + i * 42;
        if (z0 + 34 > 236) break;
        g.box(30, -68, z0, 50, -44, z0 + 34, 0);
        g.box(30, -69, z0, 50, -68, z0 + 34, FL);
        g.box(50, -68, z0, 51, -44, z0 + 34, DK);
        g.box(30, -45, z0, 50, -44, z0 + 34, PN);
        g.box(31, -46, z0 + 2, 49, -46, z0 + 4, GD); g.box(31, -46, z0 + 30, 49, -46, z0 + 32, GD);
        g.box(34, -45, z0 + 6, 46, -45, z0 + 28, SCW);
        g.box(49, -62, z0 + 15, 50, -56, z0 + 19, SCW);
        g.box(31, -68, z0, 32, -45, z0 + 1, MT); g.box(31, -68, z0 + 33, 32, -45, z0 + 34, MT);
        info.berths.push({ pos: [40, -64, z0 + 17], yaw: 0 });
        // 上层凹位（装饰）
        g.box(30, -34, z0 + 4, 31, -22, z0 + 30, PN);
        g.box(30, -30, z0 + 6, 31, -28, z0 + 28, CD);
        g.box(30, -14, z0 + 8, 31, -4, z0 + 26, i % 2 ? SCN : SCA);
      }
      // 远端第二重舱口
      g.box(-112, -60, 240, -22, 22, 270, 0);
      g.box(-112, -60, 270, -22, 22, 270, GATE);
      g.box(-114, -62, 238, -20, -60, 272, MT); g.box(-114, 22, 238, -20, 24, 272, MT);
      g.box(-114, -62, 238, -112, 24, 272, MT); g.box(-22, -62, 238, -20, 24, 272, MT);
      for (let x = -108; x <= -26; x += 14) g.box(x, -60, 268, x + 3, 22, 269, MT);
      for (let y = -50; y <= 14; y += 16) g.box(-111, y, 240, -23, y + 2, 241, CD);
      // 近端墙：控制室窗与管路
      g.box(-140, -26, -160, -30, -6, -160, SCN);
      g.box(-142, -28, -161, -28, -4, -160, MT);
      g.box(-150, -69, -159, -146, 30, -157, D2); g.box(-18, -69, -159, -14, 30, -157, D2);
      for (let y = -60; y <= 24; y += 12) { g.box(-151, y, -160, -145, y + 2, -156, MT); g.box(-19, y, -160, -13, y + 2, -156, MT); }
      // 舷侧墙面凹槽
      for (let z = -150; z <= 230; z += 30) {
        if (z > -110 && z < 180) continue;
        g.box(-160, -50, z, -157, 20, z + 18, PN);
        g.box(-157, -20, z + 4, -156, -16, z + 14, CD);
      }
      L.hangar.push({ pos: [-60, -10, -60], col: [0.45, 0.55, 0.7], r: 150 });
      L.hangar.push({ pos: [-60, -10, 60], col: [0.45, 0.55, 0.7], r: 150 });
      L.hangar.push({ pos: [-60, -10, 170], col: [0.45, 0.55, 0.7], r: 150 });
      L.hangar.push({ pos: [-67, -19, 232], col: [0.38, 1.05, 1.35], r: 150 });
      L.hangar.push({ pos: [-170, -15, 35], col: [0.3, 0.5, 0.75], r: 120 });
      L.hangar.push({ pos: [10, -50, -60], col: [0.5, 0.75, 0.95], r: 90 });
      L.hangar.push({ pos: [10, -50, 120], col: [0.5, 0.75, 0.95], r: 90 });
    }

    // ================= 能量装填与导能长廊 =================
    {
      const cx = 105;
      g.box(55, -40, 60, 155, -40, 330, FL);
      g.box(55, 30, 60, 155, 30, 330, DK);
      g.box(55, -40, 60, 55, 30, 330, WL); g.box(155, -40, 60, 155, 30, 330, WL);
      g.box(55, -40, 60, 155, 30, 60, WL);
      // 尽头腔口室（壳体 + 挖空）
      g.box(30, -55, 330, 160, 45, 380, WL);
      g.box(31, -54, 331, 159, 44, 379, 0);
      g.box(30, -55, 330, 160, -55, 380, FL); g.box(30, 45, 330, 160, 45, 380, DK);
      g.box(55, -40, 329, 155, 30, 333, 0);
      g.box(55, -41, 329, 155, -40, 332, MT); g.box(55, 30, 329, 155, 31, 332, MT);
      // 中央沟槽
      g.box(cx - 14, -41, 66, cx + 14, -40, 326, DK);
      g.box(cx - 2, -40, 66, cx + 2, -40, 326, GD);
      g.box(cx - 15, -40, 66, cx - 14, -40, 326, MT); g.box(cx + 14, -40, 66, cx + 15, -40, 326, MT);
      // 装填装置
      for (let i = 0; i < 8; i++) {
        const z0 = 66 + i * 36;
        for (const s of [-1, 1]) {
          const wx = s < 0 ? 55 : 155, xa = Math.min(wx, wx - s * 28), xb = Math.max(wx, wx - s * 28);
          const face = s < 0 ? xb : xa;
          g.box(xa, -38, z0, xb, 26, z0 + 24, MT);
          g.box(xa + 4, -32, z0 + 4, xb - 4, 20, z0 + 20, DK);
          const fa = Math.min(face, face - s * 8), fb = Math.max(face, face - s * 8);
          g.box(fa, -26, z0 + 8, fb, 14, z0 + 16, 0);
          g.box(Math.min(face - s * 6, face - s * 9), -26, z0 + 8, Math.max(face - s * 6, face - s * 9), 14, z0 + 16, CC);
          g.box(Math.min(face, face - s * 2), -34, z0 + 2, Math.max(face, face - s * 2), 22, z0 + 4, CD);
          g.box(Math.min(face, face - s * 2), -34, z0 + 20, Math.max(face, face - s * 2), 22, z0 + 22, CD);
          g.box(Math.min(face, face - s * 3), -6, z0 + 5, Math.max(face, face - s * 3), -4, z0 + 19, GD);
          // 上下夹持座
          g.box(Math.min(face, face - s * 6), -38, z0 + 6, Math.max(face, face - s * 6), -30, z0 + 18, PN);
          g.box(Math.min(face, face - s * 6), 18, z0 + 6, Math.max(face, face - s * 6), 26, z0 + 18, PN);
          info.clamps = info.clamps || [];
          info.clamps.push({ pos: [face + s * 4, -6, z0 + 12], s: s, i: i });
        }
        if (i % 2 === 0) L.corridor.push({ pos: [cx, -6, z0 + 12], col: [0.07, 0.26, 0.36], r: 90 });
      }
      // 槽列导轨
      for (const s of [-1, 1]) {
        const xr = s < 0 ? 83 : 127;
        for (const y of [-24, 4]) {
          g.box(xr - 2, y, 66, xr + 2, y + 6, 326, DK);
          g.box(xr - 3, y - 1, 66, xr + 3, y, 326, MT); g.box(xr - 3, y + 6, 66, xr + 3, y + 7, 326, MT);
        }
      }
      // 框架跨间
      for (const z of [92, 128, 164, 200, 236, 272, 308]) {
        g.box(55, -40, z, 68, 30, z + 8, MT); g.box(142, -40, z, 155, 30, z + 8, MT);
        g.box(55, 14, z, 155, 26, z + 8, MT);
        g.box(68, 13, z + 3, 142, 14, z + 5, CD);
        g.box(69, -40, z + 3, 141, -39, z + 5, CD);
        g.box(68, -40, z, 69, 14, z + 8, PN); g.box(141, -40, z, 142, 14, z + 8, PN);
      }
      // 悬置导能构件
      for (const x of [cx - 22, cx + 22]) {
        for (let z = 68; z < 326; z += 12) {
          g.box(x - 3, 6, z, x + 3, 12, z + 6, MT);
          g.box(x - 1, 8, z + 6, x + 1, 10, z + 12, CD);
          g.box(x - 1, 12, z + 2, x + 1, 30, z + 3, D2);
        }
      }
      // 腔口：更宽阔的发光腔口
      g.cyl(2, cx, -5, 378, 404, 36, 20, 0);
      g.cyl(2, cx, -5, 403, 404, 20, 20, CH);
      g.cyl(2, cx, -5, 396, 397, 26, 26, CH);
      g.ring(2, cx, -5, 374, 380, 36, 46, MT);
      g.ring(2, cx, -5, 372, 374, 48, 50, CD);
      g.ring(2, cx, -5, 368, 370, 56, 58, CD);
      g.ring(2, cx, -5, 380, 381, 36, 37, CH);
      for (const [x, z] of [[46, 346], [146, 346], [46, 372], [146, 372]]) {
        g.cyl(1, x, z, -55, 45, 9, 9, MT);
        for (let y = -45; y <= 35; y += 20) g.ring(1, x, z, y, y + 3, 9, 11, CD);
      }
      for (let x = 36; x <= 154; x += 12) { g.box(x, -55, 331, x + 6, -53, 333, MT); g.box(x, 43, 331, x + 6, 45, 333, MT); }
      L.corridor.push({ pos: [cx, -5, 372], col: [0.24, 0.80, 1.05], r: 150 });
      L.corridor.push({ pos: [cx, -5, 340], col: [0.15, 0.50, 0.68], r: 100 });
    }
    info.mouth = [-165, -15, 35];
    info.shaft = [0, 170, 250];
    info.bridgeWindow = [0, 130, 360];
    return info;
  };

  // 反应堆旋转环（独立网格）
  VS.buildReactorRing = function (r, th, h, seed) {
    const g = new VS.VoxGrid(-128, -16, -128, 256, 32, 256);
    const MT = MAT.I_METAL, DK = MAT.I_DARK, CD = MAT.CONDUIT, CG = MAT.CORE_G;
    g.ring(1, 0, 0, -h, h, r, r + th, MT);
    g.ring(1, 0, 0, -h - 1, -h, r + 1, r + th - 1, DK);
    g.ring(1, 0, 0, h, h + 1, r + 1, r + th - 1, DK);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a0 = i * 2 * Math.PI / n, a1 = a0 + 2 * Math.PI / n * 0.55;
      for (let a = a0; a < a1; a += 0.01) {
        const x = Math.round((r + th + 1) * Math.cos(a)), z = Math.round((r + th + 1) * Math.sin(a));
        g.box(x - 1, -h + 1, z - 1, x + 1, h - 1, z + 1, i % 2 ? CD : CG);
      }
      const am = (a0 + a1) / 2;
      const x = Math.round((r - 2) * Math.cos(am)), z = Math.round((r - 2) * Math.sin(am));
      g.box(x - 3, -h - 2, z - 3, x + 3, h + 2, z + 3, DK);
    }
    return g;
  };
  // 长廊夹持机械（独立网格，沿 X 开合）
  VS.buildClamp = function () {
    const g = new VS.VoxGrid(-16, -16, -16, 32, 32, 32);
    const MT = MAT.I_METAL, PN = MAT.I_PANEL, CH = MAT.CHAMBER, DK = MAT.I_DARK;
    g.box(-8, -3, -5, 6, 3, 5, MT);
    g.box(-4, -8, -3, 2, 8, 3, PN);
    g.box(2, -9, -2, 8, -6, 2, MT); g.box(2, 6, -2, 8, 9, 2, MT);
    g.box(-2, -1, -6, 0, 1, 6, CH);
    g.box(-10, -4, -6, -8, 4, 6, DK);
    return g;
  };
  // 能量光块（槽列中前进）
  VS.buildEnergyBlock = function () {
    const g = new VS.VoxGrid(-6, -6, -12, 12, 12, 24);
    g.box(-2, -2, -6, 2, 2, 6, MAT.CHAMBER);
    g.box(-3, -3, -7, 3, 3, -6, MAT.I_METAL); g.box(-3, -3, 6, 3, 3, 7, MAT.I_METAL);
    return g;
  };
})(window.VS);
