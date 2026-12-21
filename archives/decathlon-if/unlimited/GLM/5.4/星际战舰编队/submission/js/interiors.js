'use strict';
/* ==================================================================
   舰内空间：动力核心中庭 / 舰桥 / 全息舰队
   ================================================================== */

/* ---------------- 动力核心中庭 ----------------
   直径 248 的圆形中庭：中央核心 r≈40，五层环形平台贴着外壁（r 92..118），
   核心与平台之间留出约 50 格的宽阔空隙；四组巨大支撑从舱壁伸向核心。 */
function buildReactor() {
  const S = 270, H = S / 2 | 0;
  const g = new VoxGrid(S, S, S, -H, -H, -H);
  const R = 124, CR = 17;
  /* 地板 / 顶板 */
  for (let y = -R; y <= -R + 10; y++) for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    if (x * x + z * z <= R * R) g.set(x, y, z, y > -R + 6 ? C.FLOOR : C.FLOOR_DARK);
  }
  for (let y = R - 10; y <= R; y++) for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    if (x * x + z * z <= R * R) g.set(x, y, z, C.WALL_DARK);
  }
  /* 外壁 + 竖向肋 + 环形发光带 */
  for (let y = -R + 10; y <= R - 10; y++) {
    for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
      const q = x * x + z * z;
      if (q <= R * R && q >= (R - 9) * (R - 9)) {
        const ang = Math.atan2(z, x);
        let c = C.WALL;
        if (Math.floor((ang + Math.PI) / (TAU / 32)) % 2 === 0) c = C.WALL_DARK;
        g.set(x, y, z, c);
      }
    }
  }
  for (let a = 0; a < 32; a++) {
    const th = a / 32 * TAU, ca = Math.cos(th), sa = Math.sin(th);
    for (let y = -R + 12; y <= R - 12; y++) {
      for (let k = -2; k <= 2; k++) {
        const rr = R - 12;
        const x = Math.round(ca * rr - sa * k * 1.4), z = Math.round(sa * rr + ca * k * 1.4);
        g.set(x, y, z, C.GUNMETAL);
      }
    }
  }
  for (let y = -R + 34; y < R - 24; y += 28) {
    for (let a = 0; a < 360; a += 2) {
      const th = a / 180 * Math.PI;
      const x = Math.round(Math.cos(th) * (R - 11)), z = Math.round(Math.sin(th) * (R - 11));
      g.set(x, y, z, C.GLOW_CYAN_D);
      g.set(x, y + 1, z, C.GLOW_CYAN);
    }
  }
  /* 五层环形平台（贴壁，留出中央空隙） */
  const levels = [-84, -42, 0, 42, 84];
  for (const ly of levels) {
    for (let y = ly - 4; y <= ly + 4; y++) {
      for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
        const q = Math.sqrt(x * x + z * z);
        if (q <= R - 10 && q >= 92) {
          let c = C.FLOOR_DARK;
          if (q < 98) c = C.GUNMETAL;
          else if (q > 112) c = C.HULL_DARK;
          else if (((Math.atan2(z, x) * 57.29) | 0) % 9 === 0) c = C.FLOOR;
          g.set(x, y, z, c);
        }
      }
    }
    // 平台内外缘发光 + 护栏
    for (let a = 0; a < 360; a += 2) {
      const th = a / 180 * Math.PI;
      for (const rr of [92, R - 11]) {
        const x = Math.round(Math.cos(th) * rr), z = Math.round(Math.sin(th) * rr);
        g.set(x, ly + 5, z, C.GLOW_AMBER);
      }
      // 内缘栏杆
      for (let h = 1; h <= 3; h++) {
        const x = Math.round(Math.cos(th) * 93), z = Math.round(Math.sin(th) * 93);
        g.set(x, ly + 5 + h, z, C.STEEL);
      }
    }
  }
  /* 中央核心：外构架 + 发光内层 */
  for (let y = -R + 12; y <= R - 12; y++) {
    for (let z = -CR; z <= CR; z++) for (let x = -CR; x <= CR; x++) {
      const q = Math.sqrt(x * x + z * z);
      if (q > CR) continue;
      const ang = Math.atan2(z, x);
      const rib = ((ang + Math.PI) / (TAU / 16)) % 1;
      const bandY = ((y % 14) + 14) % 14;
      let c = 0;
      if (q >= CR - 3) {
        // 深色外构架 + 竖向亮肋 + 横向亮缝
        if (rib < 0.11) c = C.STEEL;
        else if (bandY < 2) c = C.GLOW_CYAN;
        else c = C.HULL_DARK;
      } else if (q >= CR - 7) {
        c = (bandY < 2) ? C.GLOW_CYAN : C.GLOW_CYAN_D;
      } else if (q >= 10) {
        c = C.GLOW_TEAL;
      } else {
        c = C.GLOW_WHITE;
      }
      g.set(x, y, z, c);
    }
  }
  // 核心竖向导光
  for (let a = 0; a < 10; a++) {
    const th = a / 10 * TAU;
    for (let y = -R + 14; y <= R - 14; y++) {
      const x = Math.round(Math.cos(th) * (CR - 8)), z = Math.round(Math.sin(th) * (CR - 8));
      g.set(x, y, z, C.GLOW_WHITE);
    }
  }
  /* 巨大支撑：从舱壁伸向核心（四层高度 × 八个方位） */
  for (const ly of [-96, -32, 32, 96]) {
    for (let a = 0; a < 8; a++) {
      const th = a / 8 * TAU + 0.18;
      const ca = Math.cos(th), sa = Math.sin(th);
      for (let t = 0; t <= 1; t += 0.0035) {
        const rr = CR - 5 + t * (R - 16 - CR);
        const yy = Math.round(ly + Math.sin(t * Math.PI) * 7);
        for (let dz = -4; dz <= 4; dz++) for (let dy = -3; dy <= 3; dy++) {
          const xx = Math.round(ca * rr - sa * dz), zz = Math.round(sa * rr + ca * dz);
          const edge = Math.abs(dz) === 4 || Math.abs(dy) === 3;
          g.set(xx, yy + dy, zz, edge ? C.GUNMETAL : C.HULL_DARK);
        }
      }
      // 支撑上的发光节点
      const rr2 = CR + (R - 16 - CR) * 0.55;
      const nx = Math.round(ca * rr2), nz = Math.round(sa * rr2);
      g.fill(nx - 1, ly - 1, nz - 1, nx + 1, ly + 1, nz + 1, C.GLOW_AMBER);
    }
  }
  /* 底部 / 顶部核心基座 */
  for (let y = -R + 12; y <= -R + 34; y++) for (let z = -58; z <= 58; z++) for (let x = -58; x <= 58; x++) {
    const q = x * x + z * z;
    if (q <= 58 * 58 && q >= (CR + 4) * (CR + 4)) g.set(x, y, z, y < -R + 22 ? C.GUNMETAL : C.HULL_DARK);
  }
  for (let y = R - 34; y <= R - 12; y++) for (let z = -58; z <= 58; z++) for (let x = -58; x <= 58; x++) {
    const q = x * x + z * z;
    if (q <= 58 * 58 && q >= (CR + 4) * (CR + 4)) g.set(x, y, z, y > R - 22 ? C.GUNMETAL : C.HULL_DARK);
  }
  /* 灯光（烘焙） */
  for (let y = -104; y <= 104; y += 30) {
    g.addLight(0, y, 0, 0.55, 1.15, 1.55, 150);
  }
  g.addLight(0, -112, 0, 0.45, 0.95, 1.35, 120);
  g.addLight(0, 112, 0, 0.45, 0.95, 1.35, 120);
  for (const ly of levels) {
    g.addLight(0, ly + 12, 100, 1.0, 0.62, 0.32, 95);
  }
  const model = new VoxModel(g, 'reactor');
  /* 旋转环（独立模型） */
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const rr = 46 + i * 8, th = 4 + i * 2;
    const rg = new VoxGrid(2 * (rr + th) + 8, 2 * th + 8, 2 * (rr + th) + 8, -(rr + th + 4), -(th + 4), -(rr + th + 4));
    for (let y = -th; y <= th; y++) for (let z = -rr - th; z <= rr + th; z++) for (let x = -rr - th; x <= rr + th; x++) {
      const q = Math.sqrt(x * x + z * z);
      if (q < rr - th || q > rr + th) continue;
      const a = Math.atan2(z, x);
      const seg = Math.floor((a + Math.PI) / (TAU / 12));
      let c = C.GUNMETAL;
      if (q > rr + th - 3) c = C.GLOW_CYAN_D;
      if (seg % 3 === 0 && q < rr + th - 3) c = C.HULL_DARK;
      if (Math.abs(y) === th) c = C.STEEL;
      rg.set(x, y, z, c);
    }
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * TAU;
      const x = Math.round(Math.cos(a) * rr), z = Math.round(Math.sin(a) * rr);
      rg.fill(x - 5, -th - 5, z - 5, x + 5, -th - 1, z + 5, C.GUNMETAL);
      rg.fill(x - 2, -th - 8, z - 2, x + 2, -th - 5, z + 2, C.GLOW_CYAN);
      rg.fill(x - 5, th + 1, z - 5, x + 5, th + 5, z + 5, C.GUNMETAL);
      rg.fill(x - 2, th + 5, z - 2, x + 2, th + 8, z + 2, C.GLOW_AMBER);
    }
    rings.push({ model: new VoxModel(rg, 'ring' + i), y: -70 + i * 70, speed: (i % 2 ? -1 : 1) * (0.12 + i * 0.05) });
  }
  return { model, rings, levels };
}

/* ---------------- 舰桥 ---------------- */
function buildBridge() {
  const g = new VoxGrid(150, 84, 150, 0, 0, -75);
  const X0 = 0, X1 = 130, Y0 = 0, Y1 = 60, Z = 65;
  /* 地板 */
  g.fill(X0, Y0 - 8, -Z, X1, Y0, Z, C.FLOOR_DARK);
  g.fill(X0, Y0, -Z, X1, Y0 + 1, Z, C.FLOOR);
  for (let x = 6; x < X1 - 4; x += 16) g.fill(x, Y0 + 1, -Z + 4, x + 6, Y0 + 2, Z - 4, C.GLOW_CYAN_D);
  for (let z = -Z + 10; z < Z - 6; z += 16) g.fill(X0 + 4, Y0 + 1, z, X1 - 4, Y0 + 2, z + 6, C.GLOW_CYAN_D);
  /* 顶板 */
  g.fill(X0, Y1, -Z, X1, Y1 + 8, Z, C.WALL_DARK);
  g.fill(X0, Y1 - 1, -Z, X1, Y1, Z, C.WALL);
  for (let x = 10; x < X1; x += 30) {
    g.fill(x, Y1 - 3, -Z, x + 6, Y1, Z, C.GUNMETAL);
    g.fill(x + 2, Y1 - 3, -Z + 10, x + 4, Y1 - 2, Z - 10, C.GLOW_GOLD);
  }
  // 顶部横向灯带
  for (let z = -Z + 12; z < Z - 8; z += 26) {
    g.fill(X0 + 8, Y1 - 2, z, X1 - 8, Y1 - 1, z + 5, C.GLOW_CYAN_D);
  }
  /* 侧壁 + 侧层平台 + 控制台 */
  for (const side of [-1, 1]) {
    g.fill(X0, Y0, side * Z, X1, Y1, side * (Z + 8), C.WALL);
    for (let y = 12; y < Y1 - 8; y += 14) {
      g.fill(X0 + 6, y, side * (Z - 1), X1 - 6, y + 2, side * Z, C.GLOW_CYAN_D);
    }
    // 侧层平台
    g.fill(X0 + 10, 18, side * (Z - 24), X1 - 20, 22, side * (Z - 2), C.FLOOR);
    g.fill(X0 + 10, 22, side * (Z - 24), X1 - 20, 23, side * (Z - 22), C.GLOW_AMBER);
    for (let x = X0 + 16; x < X1 - 24; x += 28) {
      g.fill(x, 22, side * (Z - 22), x + 5, 36, side * (Z - 18), C.GUNMETAL);
    }
    for (let x = X0 + 18; x < X1 - 26; x += 24) {
      g.fill(x, 23, side * (Z - 19), x + 16, 27, side * (Z - 7), C.CONSOLE);
      g.fill(x + 1, 27, side * (Z - 18), x + 15, 28, side * (Z - 8), C.SCREEN_CYAN);
      g.fill(x + 2, 28, side * (Z - 16), x + 8, 31, side * (Z - 10), C.GLASS_CYAN);
    }
  }
  /* 后壁 */
  g.fill(X0 - 8, Y0 - 8, -Z, X0, Y1 + 8, Z, C.WALL);
  g.fill(X0, 20, -30, X0 + 1, 44, 30, C.GLOW_AMBER);
  for (let z = -30; z <= 30; z += 10) g.fill(X0 - 1, 18, z - 1, X0 + 1, 20, z + 1, C.GUNMETAL);
  /* 前壁 + 观景开口 */
  g.fill(X1, Y0 - 8, -Z, X1 + 8, Y1 + 8, Z, C.WALL);
  g.carve(X1 - 1, 6, -60, X1 + 9, 54, 60);
  for (let z = -60; z <= 60; z += 20) g.fill(X1 - 2, 4, z - 1, X1 + 6, 56, z + 1, C.STEEL);
  g.fill(X1 - 2, 4, -64, X1 + 6, 7, 64, C.STEEL);
  g.fill(X1 - 2, 53, -64, X1 + 6, 56, 64, C.STEEL);
  g.fill(X1 - 2, 6, -64, X1 + 1, 54, -60, C.GLASS);
  g.fill(X1 - 2, 6, 60, X1 + 1, 54, 64, C.GLASS);
  // 观景开口上下沿的灯槽
  g.fill(X1 - 3, 6, -60, X1 - 1, 8, 60, C.GLOW_CYAN_D);
  g.fill(X1 - 3, 52, -60, X1 - 1, 54, 60, C.GLOW_CYAN_D);
  /* 中央指挥中枢：层叠基座 */
  const CX = 62, CZ = 0;
  for (let y = 2; y <= 10; y++) for (let z = -30; z <= 30; z++) for (let x = -30; x <= 30; x++) {
    const q = x * x + z * z;
    const rr = y < 6 ? 30 : y < 9 ? 26 : 20;
    if (q <= rr * rr) g.set(CX + x, y, CZ + z, y === 10 ? C.HULL_DARK : (y < 5 ? C.GUNMETAL : C.HULL_DARK));
  }
  for (let a = 0; a < 360; a += 3) {
    const th = a / 180 * Math.PI;
    for (const rr of [20, 26, 30]) {
      g.set(CX + Math.round(Math.cos(th) * rr), 10, CZ + Math.round(Math.sin(th) * rr), C.GLOW_CYAN);
    }
  }
  // 台面细放射线
  for (let a = 0; a < 360; a += 12) {
    const th = a / 180 * Math.PI;
    for (let rr = 6; rr < 20; rr += 2) {
      g.set(CX + Math.round(Math.cos(th) * rr), 10, CZ + Math.round(Math.sin(th) * rr), C.GLOW_CYAN_D);
    }
  }
  /* 悬置显示结构 */
  for (let a = 0; a < 360; a += 2) {
    const th = a / 180 * Math.PI;
    const x = CX + Math.round(Math.cos(th) * 26), z = CZ + Math.round(Math.sin(th) * 26);
    g.fill(x, 24, z, x, 26, z, C.GUNMETAL);
    g.fill(x, 27, z, x, 28, z, C.GLOW_CYAN);
  }
  for (let i = 0; i < 6; i++) {
    const th = i / 6 * TAU + 0.3;
    const x = CX + Math.round(Math.cos(th) * 20), z = CZ + Math.round(Math.sin(th) * 20);
    g.fill(x - 7, 30, z - 1, x + 7, 42, z + 1, C.GLASS_CYAN);
    g.fill(x - 8, 29, z - 2, x + 8, 30, z + 2, C.GUNMETAL);
    g.fill(x - 6, 33, z - 2, x + 6, 35, z + 2, C.GLOW_WHITE);
  }
  /* 控制台群 */
  for (const side of [-1, 1]) {
    for (let x = 16; x < 110; x += 22) {
      if (Math.abs(x - CX) < 34) continue;
      const z = side * 34;
      g.fill(x, 2, z - 8, x + 16, 8, z + 8, C.CONSOLE);
      g.fill(x + 1, 8, z - 7, x + 15, 9, z + 7, C.SCREEN_CYAN);
      g.fill(x + 2, 9, z - 5, x + 8, 12, z - 1, C.GLASS_CYAN);
      g.fill(x + 2, 9, z + 1, x + 8, 12, z + 5, C.SCREEN_AMBER);
    }
    for (let x = 24; x < 108; x += 26) {
      const z = side * 48;
      g.fill(x, 2, z - 7, x + 18, 10, z + 7, C.CONSOLE);
      g.fill(x + 1, 10, z - 6, x + 17, 11, z + 6, C.SCREEN_AMBER);
      g.fill(x + 2, 11, z - 4, x + 7, 14, z + 4, C.GLASS_CYAN);
    }
  }
  /* 悬置投影层 */
  for (let a = 0; a < 360; a += 4) {
    const th = a / 180 * Math.PI;
    const x = CX + Math.round(Math.cos(th) * 40), z = CZ + Math.round(Math.sin(th) * 40);
    g.fill(x, 44, z, x, 45, z, C.GLOW_CYAN_D);
  }
  /* 灯光 */
  g.addLight(CX, 34, CZ, 0.5, 0.9, 1.2, 85);
  g.addLight(CX, 16, CZ, 0.55, 0.95, 1.25, 65);
  g.addLight(X1 - 10, 30, 0, 1.1, 0.78, 0.46, 95);
  g.addLight(30, 30, -40, 1.0, 0.65, 0.35, 75);
  g.addLight(30, 30, 40, 1.0, 0.65, 0.35, 75);
  g.addLight(100, 30, -40, 1.0, 0.65, 0.35, 75);
  g.addLight(100, 30, 40, 1.0, 0.65, 0.35, 75);
  return { model: new VoxModel(g, 'bridge'), center: [65, 30, 0], windowX: X1 };
}

/* ---------------- 全息舰队中的小舰 ---------------- */
function buildHoloShip() {
  const g = new VoxGrid(26, 12, 20, 0, 0, -10);
  g.fill(0, 3, -3, 18, 7, 3, C.GLOW_CYAN);
  g.fill(18, 4, -2, 24, 6, 2, C.GLOW_WHITE);
  g.fill(2, 7, -6, 12, 8, 6, C.GLOW_CYAN_D);
  g.fill(2, 2, -5, 10, 3, 5, C.GLOW_CYAN_D);
  return { model: new VoxModel(g, 'holoship'), center: [12, 5, 0] };
}
