'use strict';
/* 舰队造型：旗舰、近卫舰、前卫舰、小艇、导弹、悬浮炮台、主炮炮身
   形态母题：「双叉舰首 + 阶梯叠片装甲」。舰首分叉成两臂，主炮从叉槽中生长；
   外壳由一片片错开台阶的甲片叠成，甲片之间露出深色槽带与琥珀色缝光。 */
/* only: 'flag' 只建旗舰，'escort' 只建其余舰艇，省略则全部构建（并行构建用） */
SF.buildFleet = function (only) {
  const R = {};
  const HULLS = [M.HULL, M.HULL_B, M.HULL_C];

  /* ================= 旗舰 ================= */
  if (!only || only === 'flag') (function buildFlagship() {
    const OX = -560, OY = -164, OZ = -162;
    const V = new Vox(1120, 344, 324);
    const B = (x0, y0, z0, x1, y1, z1, m) => V.box(x0 - OX, y0 - OY, z0 - OZ, x1 - OX, y1 - OY, z1 - OZ, m);
    const C = (x0, y0, z0, x1, y1, z1) => V.box(x0 - OX, y0 - OY, z0 - OZ, x1 - OX, y1 - OY, z1 - OZ, 0);
    const RX = (x0, x1, cy, cz, r0, r1, m) => V.ringX(x0 - OX, x1 - OX, cy - OY, cz - OZ, r0, r1, m);
    const CX = (x0, x1, cy, cz, r, m) => V.cylX(x0 - OX, x1 - OX, cy - OY, cz - OZ, r, m);
    const chamX = (x0, x1, y0, y1, z0, z1, c, m, ins) => {
      ins = ins || 0;
      for (let k = 0; k <= c; k++) { const a = k * 2 + ins, b = (c - k) * 2 + ins; B(x0, y0 + a, z0 + b, x1, y1 - a, z1 - b, m); }
    };
    const core = (x0, x1, y0, y1, z0, z1, c) => { chamX(x0, x1, y0, y1, z0, z1, c, M.HULL_D); chamX(x0 + 1, x1 - 1, y0, y1, z0, z1, c, M.NAVY, 1); };
    const nozzles = [], turrets = [];
    const rng = mulberry32(20251);

    /* ---- 中段：脊梁 + 两侧吊舱（机库 / 导能长廊） ---- */
    core(-160, 175, -70, 86, -40, 40, 3);
    const sb = [-156, -110, -64, -18, 28, 74, 120];
    for (let i = 0; i < sb.length; i++) {
      const x0 = sb[i] + 3, x1 = sb[i] + 43, t = 2 + (i % 2);
      for (const s of [-1, 1]) {
        B(x0, 50, s * 40, x1, 82, s * (40 + t), HULLS[i % 3]);
        B(x0, -66, s * 40, x1, -34, s * (40 + t), [M.HULL_D, M.HULL_B, M.HULL][i % 3]);
        C(x0 + 6, 62, s > 0 ? 40 + t - 1 : -(40 + t), x1 - 6, 64, s > 0 ? 40 + t : -(40 + t - 1));
        B(x0 + 6, 62, s > 0 ? 40 + t - 1 : -(40 + t), x1 - 6, 64, s > 0 ? 40 + t : -(40 + t - 1), M.NAVY);
      }
      B(x0, 86, -34, x1, 89, 34, i % 2 ? M.HULL : M.HULL_B);
      B(x0, -73, -34, x1, -70, 34, M.HULL_D);
      if (i > 0) { C(x0 - 3, 86, -34, x0, 87, 34); C(x0 - 3, -72, -34, x0, -71, 34); }
    }
    B(-150, 89, -24, 165, 96, 24, M.HULL_B);
    B(-140, 96, -12, 150, 102, 12, M.HULL);
    B(-112, 102, -5, 112, 106, 5, M.SLATE);
    B(-150, -78, -24, 165, -73, 24, M.SLATE);
    B(-130, -90, -14, 140, -78, 14, M.HULL_D);
    for (let x = -136; x < 150; x += 28) B(x, -96, -4, x + 5, -90, 4, M.METAL);
    for (const s of [-1, 1]) { B(-150, 46, s * 40, 240, 58, s * 56, M.HULL_C); B(-150, 58, s * 40, 232, 72, s * 48, M.HULL_B); B(-150, 72, s * 40, 224, 80, s * 44, M.HULL); }

    for (const s of [-1, 1]) {
      const zi = s > 0 ? 40 : -158, zo = s > 0 ? 158 : -40;
      core(-150, 240, -30, 46, zi, zo, 4);
      const za = s > 0 ? 52 : -150, zb = s > 0 ? 150 : -52;
      for (let i = 0; i < 9; i++) {
        const x0 = -146 + i * 42, x1 = x0 + 39, t = 2 + (i * 5 % 3);
        B(x0, 46, za, x1, 49, zb, i % 2 ? M.HULL : M.HULL_B);
        B(x0, -33, za, x1, -30, zb, M.HULL_D);
        const c0 = s > 0 ? 158 : -(158 + t), c1 = s > 0 ? 158 + t : -158;
        B(x0, -20, c0, x1, 36, c1, [M.HULL_C, M.HULL, M.HULL_B][i % 3]);
        const g0 = s > 0 ? 158 + t - 1 : -(158 + t), g1 = s > 0 ? 158 + t : -(158 + t - 1);
        C(x0 + 8, 6, g0, x1 - 8, 8, g1); B(x0 + 8, 6, g0, x1 - 8, 8, g1, M.NAVY);
        C(x0 + 8, -8, g0, x1 - 8, -6, g1); B(x0 + 8, -8, g0, x1 - 8, -6, g1, M.NAVY);
        if (i > 0) {
          C(x0 - 3, 46, za, x0, 47, zb); C(x0 - 3, -32, za, x0, -31, zb);
          const e0 = s > 0 ? 158 : -159, e1 = s > 0 ? 159 : -158;
          B(x0 - 3, -2, e0, x0, 14, e1, M.E_SEAM);
          B(x0 - 2, 44, s > 0 ? 60 : -62, x0, 45, s > 0 ? 62 : -60, M.E_SEAM);
        }
        // 护盾发射节点
        const n0 = s > 0 ? 158 + t : -(158 + t + 1), n1 = s > 0 ? 158 + t + 1 : -(158 + t);
        B(x0 + 17, 20, n0, x0 + 22, 24, n1, M.E_NODE);
      }
      for (let x = -140; x < 230; x += 30) B(x, -39, s > 0 ? 54 : -154, x + 6, -33, s > 0 ? 154 : -54, M.SLATE);
      for (let x = -146; x < 236; x += 42) B(x, -20, s > 0 ? 158 : -161, x + 3, 36, s > 0 ? 161 : -158, M.SLATE);
      // 吊舱顶面管线与通风槽
      B(-140, 49, s > 0 ? 68 : -70, 232, 51, s > 0 ? 70 : -68, M.METAL);
      B(-140, 49, s > 0 ? 100 : -102, 232, 51, s > 0 ? 102 : -100, M.METAL);
      for (let x = -128; x < 220; x += 56) { C(x, 48, s > 0 ? 80 : -92, x + 22, 50, s > 0 ? 92 : -80); B(x, 48, s > 0 ? 80 : -92, x + 22, 49, s > 0 ? 92 : -80, M.NAVY2); B(x + 2, 48, s > 0 ? 82 : -90, x + 20, 49, s > 0 ? 84 : -88, M.E_AMBER_D); B(x + 2, 48, s > 0 ? 88 : -84, x + 20, 49, s > 0 ? 90 : -82, M.E_AMBER_D); }
      // 吊舱前端退台
      B(242, -26, s > 0 ? 40 : -144, 256, 42, s > 0 ? 144 : -40, M.HULL_B);
      B(258, -22, s > 0 ? 40 : -126, 272, 36, s > 0 ? 126 : -40, M.HULL);
      B(274, -16, s > 0 ? 40 : -106, 286, 28, s > 0 ? 106 : -40, M.HULL_D);
      B(256, -24, s > 0 ? 44 : -140, 258, 40, s > 0 ? 140 : -44, M.NAVY);
      B(272, -20, s > 0 ? 44 : -122, 274, 34, s > 0 ? 122 : -44, M.NAVY);
      B(286, -12, s > 0 ? 48 : -60, 288, 26, s > 0 ? 60 : -48, M.E_SEAM);
      // 前端通透构架
      B(286, -10, s > 0 ? 50 : -58, 334, -4, s > 0 ? 58 : -50, M.SLATE);
      B(286, 12, s > 0 ? 50 : -58, 334, 18, s > 0 ? 58 : -50, M.SLATE);
      for (const x of [298, 314, 330]) B(x, -4, s > 0 ? 51 : -57, x + 4, 12, s > 0 ? 57 : -51, M.METAL);
      B(286, -6, s > 0 ? 70 : -100, 330, 0, s > 0 ? 100 : -70, M.HULL_D);
      B(286, -6, s > 0 ? 96 : -100, 330, 6, s > 0 ? 100 : -96, M.SLATE);
    }

    /* ---- 颈部与舰桥塔 ---- */
    core(175, 250, -62, 76, -84, 84, 4);
    for (let i = 0; i < 2; i++) {
      const x0 = 178 + i * 36, x1 = x0 + 33;
      for (const s of [-1, 1]) B(x0, -48, s * 84, x1, 62, s * (86 + (i % 2)), HULLS[i]);
    }
    B(190, -76, -50, 244, -62, 50, M.HULL_D);
    for (let x = 194; x < 240; x += 12) B(x, -80, -40, x + 4, -76, 40, M.SLATE);
    // 叉根
    core(250, 350, -40, 40, -80, 80, 4);
    B(250, 40, -60, 318, 70, 60, M.HULL_D);
    B(254, 44, -56, 314, 72, 56, M.HULL);
    B(300, 46, -52, 318, 68, 52, M.HULL_B);
    for (const s of [-1, 1]) { B(252, -30, s * 80, 348, 30, s * 82, M.HULL_B); B(256, -22, s * 82, 344, 22, s * 83, M.HULL); }
    // 炮座凹槽与炮座
    C(262, -34, -36, 351, 38, 36);
    core(262, 300, -32, 36, -34, 34, 2);
    core(300, 346, -28, 32, -30, 30, 2);
    RX(338, 352, 0, 0, 0, 20, M.METAL);
    for (let i = 0; i < 3; i++) {
      B(266 + i * 12, 36, -5, 274 + i * 12, 37, 5, M.E_GUN0);
      for (const s of [-1, 1]) B(266 + i * 12, -6, s > 0 ? 34 : -35, 274 + i * 12, 6, s > 0 ? 35 : -34, M.E_GUN0);
    }
    for (let i = 0; i < 3; i++) B(304 + i * 12, 32, -4, 312 + i * 12, 33, 4, M.E_GUN1);
    // 舰桥塔
    B(170, 70, -74, 318, 100, 74, M.HULL);
    B(174, 100, -70, 314, 140, 70, M.HULL_B);
    B(170, 140, -74, 318, 144, 74, M.HULL);
    for (const sx of [168, 314]) for (const sz of [-76, 72]) B(sx, 70, sz, sx + 4, 146, sz + 4, M.HULL_C);
    B(314, 82, -58, 320, 130, 58, M.HULL_C);
    for (const s of [-1, 1]) {
      B(186, 104, s > 0 ? 70 : -78, 252, 128, s > 0 ? 78 : -70, M.HULL_D);
      B(190, 108, s > 0 ? 78 : -79, 248, 110, s > 0 ? 79 : -78, M.E_SEAM);
      B(190, 124, s > 0 ? 78 : -79, 248, 126, s > 0 ? 79 : -78, M.E_SEAM);
      for (let x = 200; x < 250; x += 14) { C(x, 76, s > 0 ? 73 : -75, x + 8, 86, s > 0 ? 75 : -73); B(x, 76, s > 0 ? 73 : -75, x + 8, 86, s > 0 ? 74 : -74, M.NAVY2); B(x + 1, 78, s > 0 ? 73 : -74, x + 7, 80, s > 0 ? 74 : -73, M.E_AMBER_D); }
    }
    B(178, 144, -62, 306, 151, 62, M.HULL_C);
    B(196, 151, -44, 286, 158, 44, M.HULL_B);
    B(214, 158, -26, 268, 164, 26, M.HULL);
    B(236, 164, -4, 244, 176, 4, M.SLATE);
    B(228, 169, -14, 252, 171, 14, M.SLATE);
    B(180, 151, -50, 200, 153, 50, M.NAVY2);
    B(268, 151, -40, 284, 153, 40, M.NAVY2);
    B(176, 72, -72, 178, 98, 72, M.E_SEAM);
    // 舰桥塔后方（与背脊衔接）
    B(160, 89, -30, 172, 132, 30, M.HULL_D);
    B(150, 96, -22, 162, 120, 22, M.HULL_B);

    /* ---- 舰首双叉 ---- */
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const x0 = 350 + i * 35, x1 = x0 + 35;
        const y0 = -36 + i * 4, y1 = 36 - i * 4;
        const zi = 38 + (i > 2 ? (i - 2) * 2 : 0), zo = 80 - i * 3;
        const za = s > 0 ? zi : -zo, zb = s > 0 ? zo : -zi;
        B(x0, y0, za, x1, y1, zb, i % 2 ? M.HULL : M.HULL_B);
        B(x1 - 2, y0 + 2, za + (s > 0 ? 2 : -2), x1, y1 - 2, zb - (s > 0 ? 2 : -2), M.NAVY);
        const t = 2 + (i % 2);
        const c0 = s > 0 ? zo : -(zo + t), c1 = s > 0 ? zo + t : -zo;
        B(x0 + 3, y0 + 6, c0, x1 - 4, y1 - 6, c1, i % 3 === 0 ? M.HULL_C : M.HULL);
        C(x0 + 8, -4, s > 0 ? zo + t - 1 : -(zo + t), x1 - 9, -2, s > 0 ? zo + t : -(zo + t - 1));
        B(x0 + 8, -4, s > 0 ? zo + t - 1 : -(zo + t), x1 - 9, -2, s > 0 ? zo + t : -(zo + t - 1), M.NAVY);
        B(x0 + 3, y1, za + (s > 0 ? 4 : -4), x1 - 4, y1 + 2, zb - (s > 0 ? 6 : -6), M.HULL_C);
        B(x0 + 3, y0 - 2, za + (s > 0 ? 4 : -4), x1 - 4, y0, zb - (s > 0 ? 6 : -6), M.HULL_D);
        const e0 = s > 0 ? zo : -(zo + 1), e1 = s > 0 ? zo + 1 : -zo;
        B(x0 + 1, y0 + 10, e0, x0 + 3, y1 - 10, e1, M.E_SEAM);
        B(x0 + 14, y1 + 2, s > 0 ? zi + 8 : -(zi + 12), x0 + 20, y1 + 3, s > 0 ? zi + 12 : -(zi + 8), M.E_NODE);
      }
      C(540, -16, s > 0 ? 50 : -56, 560, 16, s > 0 ? 56 : -50);
      B(360, -44, s > 0 ? 46 : -66, 486, -30, s > 0 ? 66 : -46, M.SLATE);
      B(366, -48, s > 0 ? 50 : -62, 450, -44, s > 0 ? 62 : -50, M.HULL_D);
      B(352, 36, s > 0 ? 44 : -72, 420, 44, s > 0 ? 72 : -44, M.SLATE);
    }
    B(392, -30, -38, 404, -22, 38, M.SLATE);
    B(462, -26, -38, 472, -20, 38, M.SLATE);
    B(394, -22, -38, 402, -18, 38, M.METAL);
    B(340, -44, -60, 350, -40, 60, M.SLATE);

    /* ---- 反应堆块（动力中庭所在） ---- */
    core(-390, -160, -136, 136, -142, 142, 6);
    for (let i = 0; i < 4; i++) {
      const x0 = -388 + i * 57, x1 = x0 + 54, t = 3 + (i % 2);
      B(x0, 136, -128, x1, 139, 128, i % 2 ? M.HULL : M.HULL_B);
      B(x0, -139, -128, x1, -136, 128, M.HULL_D);
      for (const s of [-1, 1]) {
        const c0 = s > 0 ? 142 : -(142 + t), c1 = s > 0 ? 142 + t : -142;
        B(x0, -120, c0, x1, 120, c1, [M.HULL, M.HULL_C, M.HULL_B][i % 3]);
        const g0 = s > 0 ? 142 + t - 1 : -(142 + t), g1 = s > 0 ? 142 + t : -(142 + t - 1);
        for (const yy of [-44, 40]) { C(x0 + 6, yy, g0, x1 - 6, yy + 2, g1); B(x0 + 6, yy, g0, x1 - 6, yy + 2, g1, M.NAVY); }
        B(x0 + 24, 100, s > 0 ? 142 + t : -(142 + t + 1), x0 + 30, 106, s > 0 ? 142 + t + 1 : -(142 + t), M.E_NODE);
      }
      if (i > 0) { C(x0 - 3, 136, -128, x0, 137, 128); C(x0 - 3, -138, -128, x0, -137, 128); }
    }
    for (let x = -386; x < -170; x += 57) for (const s of [-1, 1]) { B(x, -124, s > 0 ? 142 : -150, x + 7, 124, s > 0 ? 150 : -142, M.SLATE); B(x + 2, -30, s > 0 ? 150 : -151, x + 5, 30, s > 0 ? 151 : -150, M.E_SEAM); }
    // 顶部上层建筑
    B(-384, 139, -84, -166, 152, 84, M.HULL_B);
    B(-380, 152, -78, -170, 155, 78, M.HULL);
    B(-366, 155, -56, -214, 163, 56, M.HULL_C);
    B(-340, 163, -30, -250, 170, 30, M.HULL);
    B(-322, 170, -5, -300, 178, 5, M.SLATE);
    B(-272, 170, -5, -258, 176, 5, M.SLATE);
    for (const x of [-350, -300, -240]) { B(x, 152, -70, x + 26, 154, -50, M.NAVY2); B(x, 152, 50, x + 26, 154, 70, M.NAVY2); B(x + 3, 152, -66, x + 23, 153, -62, M.E_AMBER_D); B(x + 3, 152, 62, x + 23, 153, 66, M.E_AMBER_D); }
    B(-384, 139, -86, -382, 150, 86, M.E_SEAM);
    B(-168, 139, -86, -166, 150, 86, M.E_SEAM);
    // 底部龙骨
    B(-384, -150, -74, -166, -139, 74, M.HULL_D);
    B(-356, -160, -44, -200, -150, 44, M.SLATE);
    for (let x = -370; x < -180; x += 38) B(x, -154, -70, x + 6, -150, 70, M.METAL);
    // 前后端环
    B(-162, -130, -120, -158, 130, 120, M.SLATE);
    B(-392, -130, -120, -388, 130, 120, M.SLATE);

    /* ---- 舰尾：逐层退让 + 喷口 ---- */
    core(-440, -390, -116, 116, -124, 124, 5);
    core(-490, -440, -92, 92, -100, 100, 4);
    core(-530, -490, -70, 70, -76, 76, 3);
    for (let i = 0; i < 2; i++) {
      const x0 = -438 + i * 24, x1 = x0 + 22;
      for (const s of [-1, 1]) { B(x0, -100, s > 0 ? 124 : -127, x1, 100, s > 0 ? 127 : -124, i ? M.HULL_B : M.HULL); B(x0, -84, s > 0 ? 100 : -103, x1, 84, s > 0 ? 103 : -100, i ? M.HULL : M.HULL_C); }
      B(x0, 116, -104, x1, 119, 104, M.HULL_B); B(x0, -119, -104, x1, -116, 104, M.HULL_D);
    }
    for (const s of [-1, 1]) {
      B(-488, -78, s > 0 ? 100 : -103, -442, 78, s > 0 ? 103 : -100, M.HULL);
      B(-488, 92, s > 0 ? 80 : -82, -442, 95, s > 0 ? 82 : -80, M.HULL_C);
      B(-488, -95, s > 0 ? 80 : -82, -442, -92, s > 0 ? 82 : -80, M.HULL_D);
      B(-528, -58, s > 0 ? 76 : -79, -492, 58, s > 0 ? 79 : -76, M.HULL_B);
    }
    B(-488, 70, -62, -442, 73, 62, M.HULL); B(-488, -73, -62, -442, -70, 62, M.HULL_D);
    B(-528, 70, -62, -492, 72, 62, M.HULL_C); B(-528, -72, -62, -492, -70, 62, M.HULL_D);
    for (const s of [-1, 1]) { B(-441, -40, s > 0 ? 127 : -128, -439, 40, s > 0 ? 128 : -127, M.E_SEAM); B(-491, -30, s > 0 ? 103 : -104, -489, 30, s > 0 ? 104 : -103, M.E_SEAM); }
    const mainNoz = (y, z) => {
      RX(-560, -530, y, z, 0, 27, M.METAL);
      RX(-548, -540, y, z, 27, 30, M.HULL);
      RX(-562, -556, y, z, 24, 27, M.HULL_B);
      CX(-562, -516, y, z, 21, 0);
      CX(-519, -516, y, z, 20, M.E_ENGINE);
      RX(-532, -527, y, z, 19, 21, M.E_ENGINE);
      RX(-546, -543, y, z, 19, 21, M.E_AMBER_D);
      for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + 0.39; B(-558, y + Math.round(Math.cos(a) * 23) - 1, z + Math.round(Math.sin(a) * 23) - 1, -554, y + Math.round(Math.cos(a) * 23) + 1, z + Math.round(Math.sin(a) * 23) + 1, M.HULL_C); }
      nozzles.push({ p: [-562, y, z], r: 20, main: true });
    };
    for (const y of [-34, 34]) for (const z of [-50, 0, 50]) mainNoz(y, z);
    for (const s of [-1, 1]) {
      RX(-502, -490, 0, s * 88, 0, 13, M.METAL); CX(-503, -476, 0, s * 88, 10, 0); CX(-478, -476, 0, s * 88, 9.5, M.E_ENGINE);
      nozzles.push({ p: [-503, 0, s * 88], r: 10, main: false });
      for (const yy of [-81, 81]) for (const zz of [-36, 36]) {
        RX(-502, -490, yy, zz, 0, 10, M.METAL); CX(-503, -479, yy, zz, 7.5, 0); CX(-481, -479, yy, zz, 7, M.E_ENGINE);
        nozzles.push({ p: [-503, yy, zz], r: 7.5, main: false });
      }
    }
    B(-530, -6, -6, -528, 6, 6, M.E_NODE);

    /* ---- 脉冲炮台 ---- */
    const turret = (x, y, z) => {
      B(x - 6, y, z - 6, x + 6, y + 3, z + 6, M.SLATE);
      B(x - 4, y + 3, z - 4, x + 4, y + 8, z + 4, M.HULL);
      B(x - 4, y + 8, z - 4, x + 2, y + 10, z + 4, M.HULL_B);
      B(x + 4, y + 4, z - 3, x + 13, y + 6, z - 1, M.METAL); B(x + 4, y + 4, z + 1, x + 13, y + 6, z + 3, M.METAL);
      B(x + 13, y + 4, z - 3, x + 14, y + 6, z - 1, M.E_MUZZLE); B(x + 13, y + 4, z + 1, x + 14, y + 6, z + 3, M.E_MUZZLE);
      B(x - 5, y + 1, z - 1, x - 4, y + 3, z + 1, M.E_CYAN_D);
      turrets.push([x + 14, y + 5, z]);
    };
    for (const x of [-100, -40, 20, 80, 140]) { turret(x, 96, 17); turret(x, 96, -17); }
    for (const s of [-1, 1]) {
      for (const x of [-120, -30, 60, 150, 215]) turret(x, 49, s * 122);
      for (const x of [-330, -270, -210]) turret(x, 139, s * 104);
      turret(218, 128, s * 74);
    }

    /* ---- 细部：小体块、舱口、天线 ---- */
    for (let k = 0; k < 90; k++) {
      const x = -380 + Math.floor(rng() * 220), y = -110 + Math.floor(rng() * 220), s = rng() < 0.5 ? -1 : 1;
      const w = 3 + Math.floor(rng() * 9), h = 2 + Math.floor(rng() * 6);
      if (Math.abs(y) > 100) continue;
      B(x, y, s > 0 ? 142 + 3 : -146, x + w, y + h, s > 0 ? 146 : -145, rng() < 0.5 ? M.SLATE : M.HULL_D);
    }
    for (let k = 0; k < 70; k++) {
      const x = -140 + Math.floor(rng() * 360), y = -18 + Math.floor(rng() * 50), s = rng() < 0.5 ? -1 : 1;
      if (s > 0 && x > -50 && x < 170 && y > -22 && y < 36) continue;
      const w = 3 + Math.floor(rng() * 8), h = 2 + Math.floor(rng() * 5);
      B(x, y, s > 0 ? 160 : -163, x + w, y + h, s > 0 ? 163 : -160, rng() < 0.6 ? M.SLATE : M.HULL_D);
    }
    for (const x of [-100, 60, 200]) { B(x, 96, -22, x + 2, 112, -20, M.METAL); B(x, 96, 20, x + 2, 112, 22, M.METAL); }
    for (const x of [-360, -200]) { B(x, 163, -40, x + 3, 176, -38, M.METAL); B(x, 163, 38, x + 3, 176, 40, M.METAL); }

    /* ---- 舱室空腔 ---- */
    C(179, 75, -66, 311, 137, 66);          // 舰桥
    C(308, 88, -52, 320, 124, 52);          // 观景窗
    C(-141, -23, 24, 231, 39, 155);         // 机库
    C(-40, -18, 150, 160, 32, 165);         // 机库口
    C(-166, -21, 78, -140, 23, 120);        // 机库深处第二重舱口后的通道
    C(-131, -23, -155, 221, 39, -43);       // 导能长廊
    C(-371, -122, -122, -189, 122, 122);    // 动力中庭

    bakeLight(V, 4, 0.86);
    R.flag = { mesh: meshVox(V, { light: true, offset: [OX, OY, OZ] }), nozzles, turrets, pivot: [350, 0, 0] };
    V.d = null;
  })();

  if (!only || only === 'escort') {
  /* ================= 主炮炮身（绕耳轴转动） ================= */
  (function buildBarrel() {
    const V = new Vox(200, 40, 40), OY = -20, OZ = -20;
    const CX = (x0, x1, r, m) => V.cylX(x0, x1, -OY, -OZ, r, m);
    const RX = (x0, x1, r0, r1, m) => V.ringX(x0, x1, -OY, -OZ, r0, r1, m);
    const B = (x0, y0, z0, x1, y1, z1, m) => V.box(x0, y0 - OY, z0 - OZ, x1, y1 - OY, z1 - OZ, m);
    RX(0, 24, 0, 15, M.METAL);
    B(4, 15, -3, 40, 21, 3, M.SLATE); B(10, 21, -2, 34, 24, 2, M.HULL);
    for (let k = 0; k < 5; k++) {
      const x0 = 24 + k * 28, x1 = x0 + 28, r = 12.5 - k * 0.6;
      RX(x0, x1, 0, r, k % 2 ? M.NAVY : M.NAVY2);
      RX(x1 - 4, x1, 0, r + 2, M.HULL);
      // 四面发光槽
      const m = M.E_GUN1 + k;
      B(x0 + 3, Math.floor(r) - 1, -2, x1 - 6, Math.floor(r) + 1, 2, m);
      B(x0 + 3, -Math.floor(r) - 1, -2, x1 - 6, -Math.floor(r) + 1, 2, m);
      B(x0 + 3, -2, Math.floor(r) - 1, x1 - 6, 2, Math.floor(r) + 1, m);
      B(x0 + 3, -2, -Math.floor(r) - 1, x1 - 6, 2, -Math.floor(r) + 1, m);
    }
    RX(164, 195, 0, 13.5, M.HULL);
    RX(170, 174, 0, 15.5, M.METAL);
    RX(188, 195, 0, 15.5, M.HULL_C);
    RX(172, 196, 0, 8, 0);
    RX(171, 173, 0, 8, M.E_WHITE);
    RX(180, 183, 0, 8.5, M.E_GUN6);
    for (const s of [-1, 1]) { B(176, -4, s > 0 ? 13 : -15, 186, 4, s > 0 ? 15 : -13, M.NAVY2); B(176, 13, -4, 186, 15, 4, M.NAVY2); }
    bakeLight(V, 2, 0.85);
    R.barrel = { mesh: meshVox(V, { light: true, offset: [0, OY, OZ] }), muzzle: [196, 0, 0] };
  })();

  /* ================= 近卫舰 ================= */
  (function buildGuard() {
    const V = new Vox(190, 60, 76), OX = -94, OY = -30, OZ = -38;
    const B = (x0, y0, z0, x1, y1, z1, m) => V.box(x0 - OX, y0 - OY, z0 - OZ, x1 - OX, y1 - OY, z1 - OZ, m);
    const RX = (x0, x1, cy, cz, r0, r1, m) => V.ringX(x0 - OX, x1 - OX, cy - OY, cz - OZ, r0, r1, m);
    const CX = (x0, x1, cy, cz, r, m) => V.cylX(x0 - OX, x1 - OX, cy - OY, cz - OZ, r, m);
    const guns = [], nozzles = [];
    // 三层叠片主体
    B(-70, -15, -20, -30, 15, 20, M.HULL_B);
    B(-28, -17, -22, 20, 17, 22, M.HULL);
    B(22, -13, -16, 60, 13, 16, M.HULL_C);
    B(-30, -14, -19, -28, 14, 19, M.NAVY); B(20, -12, -15, 22, 12, 15, M.NAVY);
    for (const s of [-1, 1]) {
      B(-29, -6, s > 0 ? 19 : -20, -28, 6, s > 0 ? 20 : -19, M.E_SEAM);
      B(20, -5, s > 0 ? 15 : -16, 21, 5, s > 0 ? 16 : -15, M.E_SEAM);
      // 侧面凹带与叠片
      B(-24, -5, s > 0 ? 22 : -24, 16, 1, s > 0 ? 24 : -22, M.HULL_D);
      B(-20, -3, s > 0 ? 24 : -25, 12, -1, s > 0 ? 25 : -24, M.NAVY);
      B(-18, 5, s > 0 ? 22 : -24, 14, 13, s > 0 ? 24 : -22, M.HULL_C);
      B(-66, -11, s > 0 ? 20 : -22, -34, 11, s > 0 ? 22 : -20, M.HULL);
      // 舰首双叉
      B(60, -9, s > 0 ? 5 : -15, 84, 9, s > 0 ? 15 : -5, M.HULL_B);
      B(80, -6, s > 0 ? 6 : -12, 90, 6, s > 0 ? 12 : -6, M.HULL_C);
      B(62, 9, s > 0 ? 6 : -14, 78, 11, s > 0 ? 14 : -6, M.HULL);
      B(64, -4, s > 0 ? 5 : -6, 70, 4, s > 0 ? 6 : -5, M.E_SEAM);
      // 短翼
      B(-30, -5, s > 0 ? 20 : -32, 12, 3, s > 0 ? 32 : -20, M.HULL_D);
      B(-26, -9, s > 0 ? 22 : -30, 6, -5, s > 0 ? 30 : -22, M.SLATE);
      B(-36, -7, s > 0 ? 30 : -37, 16, 5, s > 0 ? 37 : -30, M.HULL);
      B(-30, 5, s > 0 ? 31 : -36, 10, 8, s > 0 ? 36 : -31, M.HULL_B);
      // 翼尖近防炮座
      B(-14, 8, s > 0 ? 31 : -36, 2, 10, s > 0 ? 36 : -31, M.SLATE);
      for (let k = 0; k < 3; k++) { const z = s * (32 + k * 1.5); B(2, 8, z - 0.5, 13, 10, z + 0.5, M.METAL); B(13, 8, z - 0.5, 14, 10, z + 0.5, M.E_CIWS); }
      guns.push([14, 9, s * 33.5]);
      // 垂尾
      B(-64, 15, s > 0 ? 14 : -18, -34, 22, s > 0 ? 18 : -14, M.HULL_D);
    }
    B(60, -4, -5, 64, 4, 5, M.NAVY); B(64, -2, -3, 66, 2, 3, M.E_AMBER);
    // 背部炮座与背鳍
    B(-8, 17, -6, 8, 20, 6, M.SLATE); B(-5, 20, -4, 5, 23, 4, M.HULL);
    for (const z of [-2.5, 1.5]) { B(5, 20, z, 16, 22, z + 1, M.METAL); B(16, 20, z, 17, 22, z + 1, M.E_CIWS); }
    guns.push([17, 21, 0]);
    B(-64, 15, -2, -30, 25, 2, M.HULL_D); B(-58, 25, -1, -44, 29, 1, M.SLATE);
    // 腹部
    B(-60, -20, -6, 20, -17, 6, M.SLATE); B(-50, -24, -3, -10, -20, 3, M.HULL_D);
    B(46, 13, -4, 54, 14, 4, M.E_CYAN_D);
    // 舰尾喷口
    B(-76, -12, -17, -70, 12, 17, M.NAVY);
    RX(-90, -70, 0, 0, 0, 13, M.METAL); RX(-86, -82, 0, 0, 13, 15, M.HULL);
    CX(-91, -70, 0, 0, 9.5, 0); CX(-73, -70, 0, 0, 9, M.E_ENGINE);
    nozzles.push({ p: [-91, 0, 0], r: 9, main: true });
    for (const s of [-1, 1]) { RX(-82, -70, 0, s * 15, 0, 5.5, M.METAL); CX(-83, -70, 0, s * 15, 3.8, 0); CX(-73, -71, 0, s * 15, 3.5, M.E_ENGINE); nozzles.push({ p: [-83, 0, s * 15], r: 3.6, main: false }); }
    B(-70, -9, -20, -68, 9, 20, M.E_SEAM);
    bakeLight(V, 2, 0.86);
    R.guard = { mesh: meshVox(V, { light: true, offset: [OX, OY, OZ] }), guns, nozzles, len: 181 };
  })();

  /* ================= 前卫舰 ================= */
  (function buildVanguard() {
    const V = new Vox(214, 40, 102), OX = -107, OY = -20, OZ = -51;
    const B = (x0, y0, z0, x1, y1, z1, m) => V.box(x0 - OX, y0 - OY, z0 - OZ, x1 - OX, y1 - OY, z1 - OZ, m);
    const C = (x0, y0, z0, x1, y1, z1) => V.box(x0 - OX, y0 - OY, z0 - OZ, x1 - OX, y1 - OY, z1 - OZ, 0);
    const RX = (x0, x1, cy, cz, r0, r1, m) => V.ringX(x0 - OX, x1 - OX, cy - OY, cz - OZ, r0, r1, m);
    const CX = (x0, x1, cy, cz, r, m) => V.cylX(x0 - OX, x1 - OX, cy - OY, cz - OZ, r, m);
    const slots = [], nozzles = [];
    // 中央长梁
    B(-90, -7, -9, 70, 7, 9, M.HULL);
    B(-90, -8, -10, -40, 8, 10, M.HULL_B);
    B(-40, -10, -16, 30, 10, 16, M.HULL_C);
    B(-36, 10, -12, 26, 12, 12, M.HULL);
    B(-34, -12, -12, 24, -10, 12, M.HULL_D);
    B(-40, -8, -17, -38, 8, 17, M.NAVY); B(28, -8, -17, 30, 8, 17, M.NAVY);
    for (const s of [-1, 1]) {
      B(-39, -4, s > 0 ? 17 : -18, -38, 4, s > 0 ? 18 : -17, M.E_SEAM);
      // 细长双叉
      B(70, -5, s > 0 ? 3 : -9, 100, 5, s > 0 ? 9 : -3, M.HULL_B);
      B(96, -3, s > 0 ? 4 : -7, 106, 3, s > 0 ? 7 : -4, M.HULL_C);
      B(72, 5, s > 0 ? 4 : -8, 92, 7, s > 0 ? 8 : -4, M.HULL);
      B(74, -2, s > 0 ? 3 : -4, 84, 2, s > 0 ? 4 : -3, M.E_SEAM);
      // 外伸挂架
      B(-54, -3, s > 0 ? 16 : -32, -12, 3, s > 0 ? 32 : -16, M.SLATE);
      B(-50, 3, s > 0 ? 17 : -31, -16, 5, s > 0 ? 31 : -17, M.HULL_D);
      B(-46, -6, s > 0 ? 18 : -30, -20, -3, s > 0 ? 30 : -18, M.HULL_D);
      // 导弹发射舱
      const z0 = s > 0 ? 30 : -48, z1 = s > 0 ? 48 : -30;
      B(-74, -9, z0, 50, 9, z1, M.NAVY);
      B(-74, -10, s > 0 ? 31 : -47, 50, -8, s > 0 ? 47 : -31, M.HULL_D);
      B(-74, 8, s > 0 ? 31 : -47, 50, 10, s > 0 ? 47 : -31, M.HULL);
      B(-74, -8, s > 0 ? 31 : -33, -72, 8, s > 0 ? 33 : -31, M.HULL_B);
      B(48, -8, s > 0 ? 31 : -33, 50, 8, s > 0 ? 33 : -31, M.HULL_B);
      B(-74, -8, s > 0 ? 30 : -32, 50, 8, s > 0 ? 32 : -30, M.HULL);
      for (let i = 0; i < 7; i++) {
        const x0 = -64 + i * 16;
        for (let j = 0; j < 2; j++) {
          const y0 = j ? 2 : -7;
          const zo0 = s > 0 ? 46 : -48, zo1 = s > 0 ? 48 : -46;
          if (i > 0) B(x0 - 2, -8, zo0, x0, 8, zo1, i % 2 ? M.HULL : M.HULL_B);
          // 弹头
          const zi0 = s > 0 ? 43 : -46, zi1 = s > 0 ? 46 : -43;
          B(x0 + 1, y0 + 1, zi0, x0 + 5, y0 + 4, zi1, M.E_RACK);
          slots.push([x0 + 3, y0 + 2.5, s * 48]);
        }
      }
      B(62, -8, s > 0 ? 46 : -48, 64, 8, s > 0 ? 48 : -46, M.HULL);
      // 尾翼
      B(-106, -3, s > 0 ? 9 : -32, -84, 3, s > 0 ? 32 : -9, M.HULL_D);
      B(-106, -13, s > 0 ? 28 : -31, -90, 13, s > 0 ? 31 : -28, M.HULL_B);
      B(-100, 3, s > 0 ? 12 : -28, -88, 5, s > 0 ? 28 : -12, M.HULL);
    }
    B(70, -3, -3, 76, 3, 3, M.NAVY);
    // 背鳍与腹鳍
    B(-72, 7, -2, -30, 13, 2, M.SLATE); B(-66, 13, -1, -50, 17, 1, M.HULL_D);
    B(-60, -13, -2, -20, -8, 2, M.SLATE);
    B(40, 7, -4, 56, 8, 4, M.E_CYAN_D);
    // 喷口
    for (const z of [-20, 0, 20]) { RX(-106, -90, 0, z, 0, 5.6, M.METAL); CX(-107, -90, 0, z, 3.9, 0); CX(-93, -91, 0, z, 3.6, M.E_ENGINE); nozzles.push({ p: [-107, 0, z], r: 3.7, main: true }); }
    B(-90, -6, -9, -88, 6, 9, M.E_SEAM);
    bakeLight(V, 2, 0.86);
    R.vanguard = { mesh: meshVox(V, { light: true, offset: [OX, OY, OZ] }), slots, nozzles, len: 213 };
  })();

  /* ================= 小艇 ================= */
  (function buildShuttle() {
    const V = new Vox(30, 14, 16), OX = -15, OY = -5, OZ = -8;
    const B = (x0, y0, z0, x1, y1, z1, m) => V.box(x0 - OX, y0 - OY, z0 - OZ, x1 - OX, y1 - OY, z1 - OZ, m);
    B(-10, -3, -5, 8, 3, 5, M.HULL);
    B(8, -2, -3, 12, 2, 3, M.HULL_C);
    B(12, -1, -2, 14, 1, 2, M.HULL_B);
    B(3, 3, -3, 9, 4, 3, M.E_SHUT_COCK);
    B(-10, -4, -4, 6, -3, 4, M.NAVY);
    B(-11, -3, -5, -10, 3, 5, M.NAVY);
    for (const s of [-1, 1]) {
      B(-12, -1, s > 0 ? 5 : -7, 2, 0, s > 0 ? 7 : -5, M.HULL_B);
      B(-14, 3, s > 0 ? 4 : -6, -9, 7, s > 0 ? 6 : -4, M.HULL_D);
      B(-14, -2, s > 0 ? 2 : -4, -11, 1, s > 0 ? 4 : -2, M.E_SHUT_ENG);
    }
    R.shuttle = { mesh: meshVox(V, { offset: [OX, OY, OZ] }), nozzles: [{ p: [-14, -0.5, 3], r: 1.3 }, { p: [-14, -0.5, -3], r: 1.3 }], len: 28 };
  })();

  /* ================= 导弹 ================= */
  (function buildMissile() {
    const V = new Vox(18, 8, 10), OX = -9, OY = -4, OZ = -5;
    const B = (x0, y0, z0, x1, y1, z1, m) => V.box(x0 - OX, y0 - OY, z0 - OZ, x1 - OX, y1 - OY, z1 - OZ, m);
    B(-7, -2, -2, 5, 2, 2, M.HULL_C);
    B(5, -1, -1, 8, 1, 1, M.NAVY);
    B(2, 2, -1, 4, 3, 1, M.TEAL);
    for (const s of [-1, 1]) { B(-8, -1, s > 0 ? 2 : -4, -5, 1, s > 0 ? 4 : -2, M.HULL_D); B(-8, -1, -1, -7, 1, 1, M.E_MISSILE); }
    B(-8, -3, -1, -5, -2, 1, M.HULL_D); B(-8, 2, -1, -5, 3, 1, M.HULL_D);
    R.missile = { mesh: meshVox(V, { offset: [OX, OY, OZ] }) };
  })();

  /* ================= 悬浮脉冲炮台 ================= */
  (function buildTurret() {
    const V = new Vox(26, 18, 16), OX = -10, OY = -9, OZ = -8;
    const B = (x0, y0, z0, x1, y1, z1, m) => V.box(x0 - OX, y0 - OY, z0 - OZ, x1 - OX, y1 - OY, z1 - OZ, m);
    B(-8, -3, -8, 8, 0, 8, M.SLATE);
    B(-6, -6, -6, 6, -3, 6, M.NAVY);
    B(-3, -8, -3, 3, -6, 3, M.E_CYAN_D);
    B(-5, 0, -5, 5, 5, 5, M.HULL);
    B(-5, 5, -5, 3, 7, 5, M.HULL_B);
    B(-8, -2, -1, -5, 2, 1, M.E_CYAN_D);
    for (const z of [-3, 1]) { B(5, 1, z, 14, 3, z + 2, M.METAL); B(14, 1, z, 15, 3, z + 2, M.E_MUZZLE); }
    R.turret = { mesh: meshVox(V, { offset: [OX, OY, OZ] }), muzzle: [15, 2, 0] };
  })();
  }

  return R;
};
