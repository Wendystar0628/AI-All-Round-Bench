(function (global) {
  'use strict';

  const SF = (global.SF = global.SF || {});

  // -------------------------------------------------------
  // 1. 宽阔的舰桥（130 x 130 x 60 格）
  //    X: [-65..+65], Y: [-8..+54], Z: [-65..+65], +Z 朝向宽阔观景窗
  // -------------------------------------------------------
  function buildBridge() {
    const { VoxelVolume, Mat, buildGreedyMesh } = SF.Voxel;
    const vol = new VoxelVolume();

    // 主地板与下层凹槽（Z = -65..+65）
    vol.fillBox(-65, -8, -65, 65, -4, 65, Mat.FRAME_DEEP);
    vol.fillBox(-65, -3, -65, 65, -1, 65, Mat.HULL_SECONDARY);
    // 中央通道光带与阶梯中枢台基座
    vol.fillBox(-5, -1, -60, 5, -1, 56, Mat.FRAME_DARK);
    vol.fillBoxSymX(4, 5, -1, -1, -58, 56, Mat.GLOW_CYAN);

    // 侧层退让控制平台（两层挑台 + 侧廊）
    // 中层平台 y = 8 (X = ±26 .. ±64)
    vol.fillBoxSymX(28, 64, 5, 8, -58, 52, Mat.HULL_PRIMARY);
    vol.fillBoxSymX(27, 29, 8, 10, -56, 50, Mat.FRAME_DARK);
    vol.fillBoxSymX(27, 27, 10, 10, -56, 50, Mat.GLOW_CYAN); // 扶手微亮边缘
    // 高层侧廊 y = 22 (X = ±44 .. ±64)
    vol.fillBoxSymX(44, 64, 19, 22, -58, 44, Mat.HULL_SECONDARY);
    vol.fillBoxSymX(43, 45, 22, 24, -56, 42, Mat.FRAME_DARK);
    vol.fillBoxSymX(43, 43, 24, 24, -56, 42, Mat.GLOW_AMBER);

    // 后墙与两侧封闭围壁（Z = -65 封闭；X = ±65 封闭）
    vol.fillBox(-65, -4, -65, 65, 54, -62, Mat.FRAME_DARK);
    vol.fillBoxSymX(62, 65, -4, 54, -64, 64, Mat.FRAME_DARK);
    // 两侧壁纵向加强肋柱（每 24 格一根）
    for (let z = -54; z <= 48; z += 24) {
      vol.fillBoxSymX(58, 62, -1, 52, z, z + 5, Mat.HULL_SECONDARY);
      vol.fillBoxSymX(57, 58, 12, 36, z + 2, z + 3, Mat.GLOW_CYAN);
    }

    // 顶棚及 4 道跨空双叉梁架（Y = 48..54）
    vol.fillBox(-65, 51, -65, 65, 54, 65, Mat.FRAME_DEEP);
    for (let z = -44; z <= 46; z += 30) {
      vol.fillBox(-64, 44, z, 64, 51, z + 7, Mat.HULL_SECONDARY);
      vol.fillBox(-32, 41, z + 1, 32, 44, z + 6, Mat.FRAME_DARK);
      vol.fillBox(-26, 40, z + 3, 26, 41, z + 4, Mat.GLOW_CYAN);
      vol.fillBoxSymX(40, 56, 42, 44, z + 2, z + 5, Mat.TRIM_BRONZE);
    }

    // 前方宏伟“双叉环抱观景开口”（Z = +62..+65）
    // 保持中间 X=[-52..+52], Y=[4..43] 完全敞开直接看窗外宇宙舰队！
    vol.fillBox(-65, -1, 61, 65, 4, 65, Mat.HULL_PRIMARY);       // 下窗台护框
    vol.fillBox(-52, 4, 62, 52, 5, 64, Mat.TRIM_BRONZE);
    vol.fillBox(-65, 43, 61, 65, 52, 65, Mat.HULL_PRIMARY);      // 上窗檐
    vol.fillBoxSymX(52, 65, 4, 43, 61, 65, Mat.HULL_PRIMARY);    // 左右立框
    // 两根斜向分叉前景结构柱（靠近角落不挡中央视野，增强景深层次）
    vol.fillBoxSymX(42, 48, 4, 44, 58, 63, Mat.FRAME_DARK);
    vol.fillBoxSymX(46, 52, 16, 30, 59, 64, Mat.TRIM_BRONZE);

    // 两侧和底层成组控制台与悬置显示板（沿纵深排开多组）
    function placeConsole(cx, cy, cz, side) {
      vol.fillBox(cx - 4, cy, cz - 7, cx + 4, cy + 4, cz + 7, Mat.FRAME_DARK);
      vol.fillBox(cx - 3, cy + 4, cz - 6, cx + 3, cy + 5, cz + 6, Mat.HULL_SECONDARY);
      // 发光操作界面
      const screenX = cx - side * 2;
      vol.fillBox(screenX - 1, cy + 5, cz - 4, screenX + 1, cy + 5, cz + 4, Mat.GLOW_CYAN);
      // 上方悬置透明体素显示板（保留空隙，体素构建）
      vol.fillBox(cx - 1, cy + 8, cz - 6, cx, cy + 14, cz + 6, Mat.GLASS_TRANS);
      vol.fillBox(cx - 1, cy + 11, cz - 4, cx, cy + 12, cz + 4, Mat.GLASS_AMBER);
    }

    for (let z = -42; z <= 36; z += 26) {
      // 主层两排靠前操作台
      placeConsole(18, 0, z, 1);
      placeConsole(-18, 0, z, -1);
      // 中层平台操作台
      placeConsole(36, 9, z - 6, 1);
      placeConsole(-36, 9, z - 6, -1);
      // 高层侧廊操作台
      if (z <= 16) {
        placeConsole(52, 23, z, 1);
        placeConsole(-52, 23, z, -1);
      }
    }

    // 中央指挥中枢基座（Z = +4 .. +26, X = -14..+14）—— 暗色基座衬托上方立体投影！
    vol.fillHollowBox(-13, 0, 2, 13, 4, 24, 2, Mat.FRAME_DARK);
    vol.fillBox(-10, 4, 5, 10, 6, 21, Mat.FRAME_DEEP);
    vol.fillBox(-7, 6, 8, 7, 7, 18, Mat.TRIM_BRONZE);
    vol.fillBox(-5, 7, 10, 5, 7, 16, Mat.FRAME_DARK);
    vol.fillBox(-5, 7, 10, 5, 7, 10, Mat.GLOW_CYAN);
    vol.fillBox(-5, 7, 16, 5, 7, 16, Mat.GLOW_CYAN);

    // 独立悬浮体素全息沙盘（旗舰轮廓+护卫光点+轨道环+前方威胁陨石标记）
    const holoVol = new VoxelVolume();
    // 微缩体素旗舰剪影（约 22 格长，双叉舰首 + 侧翼母题）
    holoVol.fillBox(-1, -1, -9, 1, 1, 7, Mat.GLOW_BRIDGE_HOLO);
    holoVol.fillBox(0, 1, -4, 0, 2, 1, Mat.GLOW_BRIDGE_HOLO); // 上层舰桥剪影
    holoVol.fillBoxSymX(2, 3, 0, 0, -5, 4, Mat.GLOW_BRIDGE_HOLO); // 侧翼
    holoVol.fillBoxSymX(1, 2, 0, 0, 7, 11, Mat.GLASS_AMBER); // 双叉舰首微缩
    // 外围护卫编队微缩体素标记与航迹微粒
    holoVol.set(-8, 1, 5, Mat.GLOW_BRIDGE_HOLO);
    holoVol.set(8, -1, 4, Mat.GLOW_BRIDGE_HOLO);
    holoVol.set(-6, -1, -6, Mat.GLOW_BRIDGE_HOLO);
    holoVol.set(6, 1, -5, Mat.GLOW_BRIDGE_HOLO);
    holoVol.set(-10, 2, 9, Mat.GLOW_BRIDGE_HOLO);
    holoVol.set(10, 2, 9, Mat.GLOW_BRIDGE_HOLO);
    // 前方威胁陨石集群标记（保持 1 格体素粒度）
    holoVol.set(-2, 2, 14, Mat.GLASS_AMBER);
    holoVol.set(4, 1, 15, Mat.GLASS_AMBER);
    holoVol.set(3, 3, 17, Mat.GLASS_AMBER);
    // 环形投影标尺体素圈与投影光束基环
    for (let a = 0; a < 36; a++) {
      const ang = (a / 36) * Math.PI * 2;
      const hx = Math.round(Math.cos(ang) * 12);
      const hz = Math.round(Math.sin(ang) * 12);
      holoVol.set(hx, -4, hz, a % 6 === 0 ? Mat.GLASS_AMBER : Mat.GLOW_BRIDGE_HOLO);
    }
    for (let a = 0; a < 20; a++) {
      const ang = (a / 20) * Math.PI * 2;
      holoVol.set(Math.round(Math.cos(ang) * 6), -6, Math.round(Math.sin(ang) * 6), Mat.GLOW_BRIDGE_HOLO);
    }

    return {
      hallMeshData: buildGreedyMesh(vol, { freeAfter: true }),
      holoMeshData: buildGreedyMesh(holoVol, { freeAfter: true }),
      holoPos: [0, 14, 13]
    };
  }

  // -------------------------------------------------------
  // 2. 动力核心中庭（250 x 250 x 250 格）
  //    X, Y, Z: [-125 .. +125]
  // -------------------------------------------------------
  function buildReactorAtrium() {
    const { VoxelVolume, Mat, buildGreedyMesh } = SF.Voxel;
    const { lerp } = SF.Math;
    const hallVol = new VoxelVolume();

    // 外围巨大八边形垂直井壁（半径 ~120 格，高 250 格）
    for (let y = -124; y <= 124; y += 8) {
      const yEnd = Math.min(124, y + 7);
      // 上下端面收束封闭，中间 120 格半径
      const r = Math.abs(y) > 96 ? Math.round(lerp(120, 74, (Math.abs(y) - 96) / 28)) : 120;
      // 4 面主井壁
      hallVol.fillBox(-r, y, -r, r, yEnd, -r + 4, Mat.FRAME_DEEP);
      hallVol.fillBox(-r, y, r - 4, r, yEnd, r, Mat.FRAME_DEEP);
      hallVol.fillBox(-r, y, -r, -r + 4, yEnd, r, Mat.FRAME_DEEP);
      hallVol.fillBox(r - 4, y, -r, r, yEnd, r, Mat.FRAME_DEEP);

      // 井壁竖向承重柱与角落能量导管（丰富中景外壁层次，避免暗面空洞）
      for (const p of [-60, 0, 60]) {
        const dWall = r > 100 ? 12 : 8;
        hallVol.fillBox(p - 6, y, -r + 4, p + 6, yEnd, -r + dWall, Mat.HULL_SECONDARY);
        hallVol.fillBox(p - 6, y, r - dWall, p + 6, yEnd, r - 4, Mat.HULL_SECONDARY);
        hallVol.fillBox(-r + 4, y, p - 6, -r + dWall, yEnd, p + 6, Mat.HULL_SECONDARY);
        hallVol.fillBox(r - dWall, y, p - 6, r - 4, yEnd, p + 6, Mat.HULL_SECONDARY);
      }
      // 四角斜切竖井护板与微弱铜金/青光导管
      if (r >= 106) {
        const cIn = r - 18;
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            hallVol.fillBox(sx * cIn, y, sz * (r - 8), sx * (r - 4), yEnd, sz * (r - 4), Mat.FRAME_DARK);
            if ((y + 4) % 16 === 0) {
              hallVol.fillBox(sx * (r - 12), y + 2, sz * (r - 12), sx * (r - 10), y + 5, sz * (r - 10), Mat.TRIM_BRONZE);
            }
          }
        }
      }
      if ((y + 4) % 24 === 0 && Math.abs(y) < 100) {
        hallVol.fillBox(-r + 6, y + 3, -r + 5, r - 6, y + 5, -r + 6, Mat.GLOW_CYAN);
        hallVol.fillBox(-r + 6, y + 3, r - 6, r - 6, y + 5, r - 5, Mat.GLOW_CYAN);
        hallVol.fillBox(-r + 5, y + 3, -r + 6, -r + 6, y + 5, r - 6, Mat.GLOW_CYAN);
        hallVol.fillBox(r - 6, y + 3, -r + 6, r - 5, y + 5, r - 6, Mat.GLOW_CYAN);
      }
    }

    // 北侧上层（X=+30, Y=+51, Z=+114）通往导能走廊的深邃结构闸门（深腔透视而非平白发光板）
    hallVol.fillBox(14, 41, 110, 46, 61, 117, Mat.FRAME_DARK);
    hallVol.fillBox(17, 43, 111, 43, 59, 117, Mat.TRIM_BRONZE);
    hallVol.fillBox(19, 45, 110, 41, 57, 120, Mat.AIR); // 掏空门洞显露深腔走廊入口
    hallVol.fillBox(19, 45, 119, 41, 57, 121, Mat.FRAME_DEEP);
    hallVol.fillBox(20, 46, 113, 21, 56, 119, Mat.GLOW_CYAN);
    hallVol.fillBox(39, 46, 113, 40, 56, 119, Mat.GLOW_CYAN);
    hallVol.fillBox(22, 45, 114, 38, 46, 119, Mat.GLOW_AMBER);
    hallVol.fillBox(22, 56, 114, 38, 57, 119, Mat.GLOW_CYAN);

    // 顶盖与底盘（Y = ±122），中央留聚能口
    hallVol.fillBox(-80, -125, -80, 80, -120, 80, Mat.FRAME_DARK);
    hallVol.fillBox(-80, 120, -80, 80, 125, 80, Mat.FRAME_DARK);
    hallVol.fillBox(-26, -120, -26, 26, -108, 26, Mat.HULL_PRIMARY);
    hallVol.fillBox(-26, 108, -26, 26, 120, 26, Mat.HULL_PRIMARY);
    hallVol.fillBox(-16, -110, -16, 16, -102, 16, Mat.GLOW_CORE);
    hallVol.fillBox(-16, 102, -16, 16, 110, 16, Mat.GLOW_CORE);

    // 5 层环形/分叉悬挑平台（Y = -78, -39, 0, +39, +78）
    const deckLevels = [-78, -39, 0, 39, 78];
    for (let li = 0; li < deckLevels.length; li++) {
      const py = deckLevels[li];
      const innerR = (li % 2 === 0) ? 78 : 84;
      const outerR = 116;
      // 四向环形悬挑楼板
      hallVol.fillBox(-outerR, py - 3, -outerR, outerR, py, -innerR, Mat.HULL_PRIMARY);
      hallVol.fillBox(-outerR, py - 3, innerR, outerR, py, outerR, Mat.HULL_PRIMARY);
      hallVol.fillBox(-outerR, py - 3, -innerR, -innerR, py, innerR, Mat.HULL_PRIMARY);
      hallVol.fillBox(innerR, py - 3, -innerR, outerR, py, innerR, Mat.HULL_PRIMARY);
      // 平台底部肋架与受光铜金/微亮护栏边沿
      hallVol.fillBox(-innerR, py, -innerR, innerR, py + 2, -innerR + 2, Mat.TRIM_BRONZE);
      hallVol.fillBox(-innerR, py, innerR - 2, innerR, py + 2, innerR, Mat.TRIM_BRONZE);
      hallVol.fillBox(-innerR, py, -innerR, -innerR + 2, py + 2, innerR, Mat.TRIM_BRONZE);
      hallVol.fillBox(innerR - 2, py, -innerR, innerR, py + 2, innerR, Mat.TRIM_BRONZE);
      // 平台面小型体素控制/配电节点（无人物，纯抽象设备体量参照）
      for (const s of [-1, 1]) {
        hallVol.fillBox(s * (innerR + 8), py + 1, -18, s * (innerR + 14), py + 5, -10, Mat.FRAME_DARK);
        hallVol.fillBox(s * (innerR + 9), py + 5, -16, s * (innerR + 10), py + 5, -12, Mat.GLOW_AMBER);
        // 4 处向中央核心探出的导能桥舌（止步于半径 68，彻底避开 r=59 螺旋运镜通道）
        hallVol.fillBox(-10, py - 4, s * 68, 10, py, s * innerR, Mat.HULL_SECONDARY);
        hallVol.fillBox(-2, py, s * 68, 2, py + 1, s * innerR, Mat.GLOW_CYAN);
        hallVol.fillBox(s * 68, py - 4, -10, s * innerR, py, 10, Mat.HULL_SECONDARY);
        hallVol.fillBox(s * 68, py, -2, s * innerR, py + 1, 2, Mat.GLOW_CYAN);
      }
    }

    // 8 根巨大平滑“斜向抱合支撑臂”（高密度步进消除方块锯齿，嵌连流光导轨）
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        for (const sy of [-1, 1]) {
          for (let step = 0; step <= 84; step++) {
            const u = step / 84;
            const bx = Math.round(sx * lerp(112, 23, u));
            const by = Math.round(sy * lerp(92, 54, u));
            const bz = Math.round(sz * lerp(112, 23, u));
            const isCollar = (step % 14 === 0 || step % 14 === 1);
            const rBeam = isCollar ? 5 : 4;
            hallVol.fillBox(bx - rBeam, by - 4, bz - rBeam, bx + rBeam, by + 4, bz + rBeam, isCollar ? Mat.TRIM_BRONZE : Mat.FRAME_DARK);
            if (!isCollar) {
              hallVol.set(bx - sx * 3, by - sy * 4, bz - sz * 3, Mat.GLOW_CYAN);
            }
          }
        }
      }
    }

    // 中央核心静态柱体（发光内核 + 分段暗色约束环 + 透明包裹晶体体素 + 十字约束构架）
    const coreStaticVol = new VoxelVolume();
    coreStaticVol.fillBox(-14, -102, -14, 14, 102, 14, Mat.GLOW_CORE);
    // 半透明玻璃晶体套层（体现统一体素尺寸）
    coreStaticVol.fillHollowBox(-18, -66, -18, 18, 66, 18, 2, Mat.GLASS_TRANS);
    // 沿核心高度分段暗金约束环（防止堆芯大面积过曝，保留清晰体素尺度）
    for (const cy of [-34, 0, 34]) {
      coreStaticVol.fillHollowBox(-19, cy - 3, -19, 19, cy + 3, 19, 2, Mat.FRAME_DARK);
      coreStaticVol.fillBoxSymX(18, 20, cy - 1, cy + 1, -14, 14, Mat.TRIM_BRONZE);
      coreStaticVol.fillBox(-14, cy - 1, 18, 14, cy + 1, 20, Mat.TRIM_BRONZE);
      coreStaticVol.fillBox(-14, cy - 1, -20, 14, cy + 1, -18, Mat.TRIM_BRONZE);
    }
    // 上下极冠暗构架
    coreStaticVol.fillHollowBox(-24, 52, -24, 24, 72, 24, 4, Mat.HULL_PRIMARY);
    coreStaticVol.fillHollowBox(-24, -72, -24, 24, -52, 24, 4, Mat.HULL_PRIMARY);
    // 4 根纵向竖直约束肋框
    coreStaticVol.fillBoxSymX(18, 23, -64, 64, -4, 4, Mat.FRAME_DARK);
    coreStaticVol.fillBox(-4, -64, 18, 4, 64, 23, Mat.FRAME_DARK);
    coreStaticVol.fillBox(-4, -64, -23, 4, 64, -18, Mat.FRAME_DARK);

    // 3 组围绕核心旋转错位的体素环带（小/中/大，延续双瓣层片语言）
    function buildCoreRing(radius, thickness, height, matShell, matGlow, gapCount) {
      const rVol = new VoxelVolume();
      const rOut = radius;
      const rIn = radius - thickness;
      for (let z = -rOut; z <= rOut; z++) {
        for (let x = -rOut; x <= rOut; x++) {
          const d = Math.hypot(x, z);
          if (d >= rIn && d <= rOut) {
            const ang = Math.atan2(z, x);
            const seg = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * gapCount * 2);
            if (seg % 2 === 0) {
              // 主弧段（内外表面加嵌发光带与上下铜金收边，近看层次分明）
              rVol.fillBox(x, -height, z, x, height, z, matShell);
              if (d < rIn + 2) {
                rVol.fillBox(x, -1, z, x, 1, z, matGlow);
              } else if (d > rOut - 1.5) {
                rVol.set(x, -height, z, Mat.TRIM_BRONZE);
                rVol.set(x, height, z, Mat.TRIM_BRONZE);
                rVol.set(x, 0, z, matGlow);
              }
            } else if (d > (rIn + rOut) * 0.45 && d < (rIn + rOut) * 0.55) {
              // 空隙间连细肋环
              rVol.fillBox(x, -1, z, x, 1, z, Mat.FRAME_DARK);
            }
          }
        }
      }
      return buildGreedyMesh(rVol, { freeAfter: true });
    }

    const ringInner = buildCoreRing(29, 5, 6, Mat.HULL_LIGHT, Mat.GLOW_AMBER, 4);
    const ringMid = buildCoreRing(39, 6, 7, Mat.HULL_PRIMARY, Mat.GLOW_CYAN_HOT, 6);
    const ringOuter = buildCoreRing(48, 6, 7, Mat.HULL_SECONDARY, Mat.GLOW_CYAN, 4);

    return {
      hallMeshData: buildGreedyMesh(hallVol, { freeAfter: true }),
      coreStaticMeshData: buildGreedyMesh(coreStaticVol, { freeAfter: true }),
      ringInner,
      ringMid,
      ringOuter
    };
  }

  // -------------------------------------------------------
  // 3. 贯通式机库（长 370 格、宽 116 格、高 68 格）
  //    Z: [-185..+185], X: [-58..+58], Y: [-12..+56]
  // -------------------------------------------------------
  function buildHangar() {
    const { VoxelVolume, Mat, buildGreedyMesh } = SF.Voxel;
    const vol = new VoxelVolume();

    // 地板（Y = -12..-8）与中心导引停机坪
    vol.fillBox(-58, -12, -185, 58, -8, 185, Mat.HULL_SECONDARY);
    vol.fillBox(-14, -9, -185, 14, -8, 185, Mat.FRAME_DARK);
    // 跑道中心高亮导引线与两侧停泊界线
    for (let z = -175; z <= 175; z += 18) {
      vol.fillBox(-2, -8, z, 2, -8, z + 10, Mat.GLOW_CYAN);
      vol.fillBoxSymX(20, 21, -8, -8, z, z + 12, Mat.GLOW_AMBER);
    }

    // 顶部框架（Y = 48..56）与暗层梁架、局部发亮内壁
    vol.fillBox(-58, 50, -185, 58, 56, 185, Mat.FRAME_DEEP);
    vol.fillBoxSymX(26, 30, 46, 50, -180, 180, Mat.FRAME_DARK);
    for (let z = -165; z <= 165; z += 28) {
      vol.fillBox(-20, 48, z, 20, 50, z + 6, Mat.GLOW_CYAN);
    }

    // 两侧凹位内壁（X = ±55..±58 为次级装甲内壁，配合微亮维修框显出真实凹位纵深！）
    vol.fillBoxSymX(55, 59, -12, 56, -185, 185, Mat.HULL_SECONDARY);
    const parkedShuttleSlots = [];
    for (let z = -140; z <= 130; z += 54) {
      // 凹位之间粗大承重立柱
      vol.fillBoxSymX(40, 55, -8, 48, z - 26, z - 16, Mat.HULL_PRIMARY);
      vol.fillBoxSymX(39, 41, 0, 38, z - 24, z - 18, Mat.TRIM_BRONZE);
      // 停泊凹位内壁加强肋框与维修灯槽（让凹位壁清楚可读而不陷入纯黑空洞）
      vol.fillBoxSymX(52, 55, -8, 48, z - 15, z + 27, Mat.FRAME_DARK);
      vol.fillBoxSymX(51, 52, 18, 19, z - 11, z + 11, Mat.GLOW_AMBER);
      vol.fillBoxSymX(51, 52, 3, 4, z - 11, z + 11, Mat.GLOW_CYAN);
      // 每个泊位地面建起实体阶梯停泊台座（Y = -8..-5），使小艇稳稳停靠而非悬空！
      vol.fillBoxSymX(25, 44, -8, -6, z - 13, z + 13, Mat.FRAME_DARK);
      vol.fillBoxSymX(28, 40, -6, -5, z - 9, z + 9, Mat.HULL_PRIMARY);
      vol.fillBoxSymX(25, 26, -6, -5, z - 8, z + 8, Mat.TRIM_BRONZE);
      // 凹位内停泊小艇锚点（底面 Y = -4 恰好落在 Y = -5 停泊台座上！）
      parkedShuttleSlots.push({ pos: [34, -2, z], rotY: -Math.PI * 0.5 });
      parkedShuttleSlots.push({ pos: [-34, -2, z], rotY: Math.PI * 0.5 });

      // 上方横跨的“倒楔形跨舱天车桥架”（X = -54..+54, Y = 33..48）
      vol.fillBox(-54, 36, z - 24, 54, 48, z - 16, Mat.FRAME_DARK);
      vol.fillBox(-34, 33, z - 23, 34, 36, z - 17, Mat.HULL_SECONDARY);
      vol.fillBoxSymX(14, 28, 30, 33, z - 22, z - 18, Mat.TRIM_BRONZE);
      // 两侧伸出的抽象双叉维修机械吊臂构架（纯工业几何体，绝无人形）
      vol.fillBoxSymX(34, 48, 16, 20, z - 22, z - 18, Mat.HULL_PRIMARY);
      vol.fillBoxSymX(32, 35, 8, 17, z - 21, z - 19, Mat.FRAME_DARK);
      vol.fillBoxSymX(30, 33, 5, 9, z - 20, z - 20, Mat.TRIM_BRONZE);
      vol.set(31, 4, z - 20, Mat.GLOW_AMBER);
      vol.set(-31, 4, z - 20, Mat.GLOW_AMBER);
    }

    // 第二重退让内舱门框（Z = +48 .. +62，大幅缩窄再展开远端段）
    vol.fillBoxSymX(28, 56, -8, 50, 48, 62, Mat.HULL_PRIMARY);
    vol.fillBox(-28, 32, 48, 28, 50, 62, Mat.HULL_PRIMARY);
    vol.fillBoxSymX(26, 29, -8, 33, 50, 60, Mat.TRIM_BRONZE);
    vol.fillBox(-26, 30, 50, 26, 32, 60, Mat.GLOW_AMBER);

    // 远端尽头深邃反应堆对接闸门（Z = +166..+185，多层次暗框+深渊透视+克制引导光）
    vol.fillBox(-58, -12, 181, 58, 56, 185, Mat.FRAME_DEEP);
    vol.fillHollowBox(-30, -4, 170, 30, 32, 181, 3, Mat.HULL_PRIMARY);
    vol.fillBox(-23, 1, 170, 23, 27, 181, Mat.AIR);
    vol.fillHollowBox(-21, 2, 174, 21, 26, 181, 2, Mat.TRIM_BRONZE);
    vol.fillBox(-17, 5, 174, 17, 23, 182, Mat.AIR);
    vol.fillBox(-18, 4, 181, 18, 24, 183, Mat.FRAME_DEEP);
    vol.fillBoxSymX(16, 17, 6, 22, 175, 180, Mat.GLOW_CYAN);
    vol.fillBox(-15, 22, 175, 15, 23, 180, Mat.GLOW_CYAN);
    vol.fillBox(-15, 5, 175, 15, 6, 180, Mat.GLOW_AMBER);
    // 门框内两侧结构阻尼竖肋
    vol.fillBoxSymX(7, 9, 6, 22, 178, 180, Mat.FRAME_DARK);

    // 外入口门框加强双叉缘与对接青/琥珀导引灯条（Z = -185..-174）
    vol.fillBoxSymX(40, 58, -12, 56, -185, -174, Mat.HULL_PRIMARY);
    vol.fillBox(-58, 42, -185, 58, 56, -174, Mat.HULL_PRIMARY);
    vol.fillBoxSymX(39, 41, -6, 38, -184, -175, Mat.GLOW_AMBER);
    vol.fillBox(-38, 40, -184, 38, 42, -177, Mat.GLOW_CYAN);

    return {
      meshData: buildGreedyMesh(vol, { freeAfter: true }),
      parkedShuttleSlots
    };
  }

  // -------------------------------------------------------
  // 4. 能量装填与导能长廊（长 350、宽 112、高 80）
  //    Z: [-175..+175], X: [-56..+56], Y: [-16..+64]
  // -------------------------------------------------------
  function buildEnergyCorridor() {
    const { VoxelVolume, Mat, buildGreedyMesh } = SF.Voxel;
    const vol = new VoxelVolume();

    // 底层中央导轨（输送发光能量光块）与深色夹层底座
    vol.fillBox(-56, -16, -175, 56, -8, 175, Mat.FRAME_DEEP);
    vol.fillBox(-16, -8, -175, 16, -3, 175, Mat.FRAME_DARK);
    vol.fillBoxSymX(10, 14, -3, 0, -172, 172, Mat.HULL_SECONDARY);
    vol.fillBox(-3, -4, -172, 3, -3, 172, Mat.GLOW_CORE); // 导轨底 +Z 流动能量脉络
    vol.fillBoxSymX(7, 8, -2, -1, -172, 172, Mat.GLOW_CORE);

    // 顶棚结构与上层双路流光主干
    vol.fillBox(-56, 58, -175, 56, 64, 175, Mat.FRAME_DEEP);
    vol.fillBox(-18, 51, -172, 18, 58, 172, Mat.FRAME_DARK);
    vol.fillBox(-4, 49, -172, 4, 51, 172, Mat.GLOW_CORE);
    vol.fillBoxSymX(12, 13, 50, 51, -172, 172, Mat.GLOW_CYAN);

    // 两侧外墙
    vol.fillBoxSymX(53, 57, -16, 64, -175, 175, Mat.FRAME_DEEP);

    // 7 跨高大宽阔“双叉门形承重框架” + 两侧高大装填装置柱（间距 48 格）
    for (let z = -144; z <= 144; z += 48) {
      // 巨型跨框架（让中央挑高更开阔：左右退至 ±35，顶部 44..58）
      vol.fillBoxSymX(35, 54, -8, 58, z - 6, z + 6, Mat.HULL_PRIMARY);
      vol.fillBox(-54, 44, z - 6, 54, 58, z + 6, Mat.HULL_PRIMARY);
      // 框内层嵌铜金转折和深层骨架
      vol.fillBoxSymX(32, 35, 6, 40, z - 4, z + 4, Mat.FRAME_DARK);
      vol.fillBoxSymX(30, 32, 14, 30, z - 2, z + 2, Mat.TRIM_BRONZE);
      vol.fillBoxSymX(18, 30, 41, 44, z - 3, z + 3, Mat.TRIM_BRONZE);

      // 跨间之间的高大竖立装填槽列装置（位于 z+24）
      if (z < 140) {
        const az = z + 24;
        vol.fillBoxSymX(38, 52, -8, 52, az - 10, az + 10, Mat.HULL_SECONDARY);
        vol.fillBoxSymX(35, 38, 0, 44, az - 5, az + 5, Mat.FRAME_DARK);
        vol.fillBoxSymX(34, 35, 6, 38, az - 1, az + 1, Mat.GLOW_CORE);
        // 上方悬置导能斜块
        vol.fillBoxSymX(22, 34, 36, 48, az - 6, az + 6, Mat.HULL_PRIMARY);
        vol.fillBoxSymX(21, 23, 38, 40, az - 2, az + 2, Mat.GLOW_AMBER);
      }
    }

    // 远端（Z = +150..+175）逐层阶梯收束、深邃通透的主炮供能发光腔口（杜绝过曝泛白）
    vol.fillBox(-56, -16, 171, 56, 64, 175, Mat.FRAME_DEEP);
    // 第一重主装甲方框（掏空）
    vol.fillBox(-38, 0, 154, 38, 46, 161, Mat.HULL_PRIMARY);
    vol.fillBox(-28, 7, 154, 28, 39, 172, Mat.AIR);
    // 第二重铜金缩口（掏空）
    vol.fillBox(-28, 7, 160, 28, 39, 166, Mat.TRIM_BRONZE);
    vol.fillBox(-20, 12, 160, 20, 34, 172, Mat.AIR);
    // 第三重深邃炮膛导能室（深炭蓝暗腔 + 环形青光导流槽 + 前置交叉铜铁格栅）
    vol.fillBox(-20, 12, 166, 20, 34, 172, Mat.FRAME_DEEP);
    vol.fillBox(-14, 15, 166, 14, 31, 172, Mat.AIR);
    vol.fillBox(-14, 15, 171, 14, 31, 173, Mat.FRAME_DEEP);
    // 内壁环形导光槽（不堆白色中心块，保持青碧纵深层次）
    vol.fillBoxSymX(14, 15, 15, 31, 164, 170, Mat.GLOW_CYAN);
    vol.fillBox(-14, 14, 164, 14, 15, 170, Mat.GLOW_CYAN);
    vol.fillBox(-14, 31, 164, 14, 32, 170, Mat.GLOW_CYAN);
    vol.fillBox(-5, 18, 170, 5, 28, 172, Mat.GLOW_CORE);
    // 前置纵深结构格栅：垂直铜金/深铁约束肋与水平暗铁分流梁
    vol.fillBoxSymX(7, 9, 13, 33, 161, 164, Mat.FRAME_DARK);
    vol.fillBoxSymX(8, 9, 14, 32, 160, 162, Mat.TRIM_BRONZE);
    vol.fillBox(-18, 22, 161, 18, 24, 163, Mat.FRAME_DARK);
    vol.fillBox(-3, 20, 160, 3, 26, 164, Mat.HULL_SECONDARY);
    // 后端封堵墙（Z = -175）
    vol.fillBox(-56, -16, -175, 56, 64, -171, Mat.FRAME_DARK);

    // 动态分批前进的能量光块单元
    const podVol = new VoxelVolume();
    podVol.fillBox(-6, -3, -8, 6, 3, 8, Mat.GLOW_CYAN);
    podVol.fillBox(-3, -2, -5, 3, 3, 5, Mat.GLOW_CYAN_HOT);
    podVol.fillHollowBox(-8, -5, -10, 8, 5, 10, 2, Mat.FRAME_DARK);
    podVol.fillBox(-2, 4, -6, 2, 5, 6, Mat.GLOW_CYAN);
    podVol.fillBox(-1, 5, -4, 1, 5, 4, Mat.GLOW_CYAN_HOT);
    podVol.fillBoxSymX(3, 6, 4, 5, -8, 8, Mat.HULL_SECONDARY);
    podVol.fillBoxSymX(7, 9, -2, 2, -6, 6, Mat.TRIM_BRONZE);
    podVol.fillBoxSymX(7, 8, -1, 1, -4, 4, Mat.GLOW_CYAN);

    // 动态抽象合拢/分开的夹取机械臂（大型双叉多节工业机械爪，绝不形成实心阻塞块）
    const armVol = new VoxelVolume();
    armVol.fillBox(-20, 3, -2, 2, 6, 2, Mat.HULL_PRIMARY);
    armVol.fillBox(-20, -6, -2, 2, -3, 2, Mat.HULL_PRIMARY);
    armVol.fillBox(-12, -3, -2, -8, 3, 2, Mat.FRAME_DARK);
    armVol.fillBox(-25, -8, -3, -19, 8, 3, Mat.FRAME_DARK);
    armVol.fillBox(-28, -5, -1, -24, 5, 1, Mat.TRIM_BRONZE);
    armVol.fillBox(-28, -1, 0, -27, 1, 0, Mat.GLOW_AMBER);

    return {
      hallMeshData: buildGreedyMesh(vol, { freeAfter: true }),
      podMeshData: buildGreedyMesh(podVol, { freeAfter: true }),
      armMeshData: buildGreedyMesh(armVol, { freeAfter: true })
    };
  }

  SF.buildInteriors = function () {
    return {
      bridge: buildBridge(),
      reactor: buildReactorAtrium(),
      hangar: buildHangar(),
      corridor: buildEnergyCorridor()
    };
  };
})(window);
