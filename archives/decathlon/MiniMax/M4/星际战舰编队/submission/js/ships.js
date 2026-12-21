'use strict';
/* 舰船体素建模：旗舰外壳、两种护卫、小艇、炮台、导弹、护盾包络 */
(function (VS) {
  const M = VS.M, MAT = VS.MAT;

  function beam(g, x0, y0, z0, x1, y1, z1, th, m) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)));
    const h = Math.floor(th / 2);
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 0;
      const x = Math.round(x0 + dx * t), y = Math.round(y0 + dy * t), z = Math.round(z0 + dz * t);
      g.box(x - h, y - h, z - h, x + h, y + h, z + h, m);
    }
  }
  VS.beam = beam;
  function cbox(g, x0, y0, z0, x1, y1, z1, m, ch) {
    for (let y = y0; y <= y1; y++) { const dy = y1 - y; const mx = dy >= ch ? 0 : (ch - dy); g.box(x0 + mx, y, z0, x1 - mx, y, z1, m); }
  }
  VS.cbox = cbox;

  // =====================================================================
  // 旗舰（外壳部分；舰内空间在 interiors.js 中继续填充同一网格）
  // =====================================================================
  VS.buildFlagship = function () {
    const g = new VS.VoxGrid(-256, -200, -640, 512, 424, 1280);
    const rnd = M.rng(20241202);
    const H = MAT.HULL, HL = MAT.HULL_L, HS = MAT.HULL_S, DK = MAT.DARK, D2 = MAT.DARK2, PA = MAT.PAINT, MT = MAT.METAL;
    const SC = MAT.SEAM_C, SA = MAT.SEAM_A, WA = MAT.WIN_A, WC = MAT.WIN_C, CN = MAT.CANNON, EN = MAT.ENGINE;
    const info = { engines: [], turrets: [], berths: [], lights: [] };

    // 母题：向前延伸的分叉 + 层叠壳片。主壳剖面沿舰身变化。
    const PTS = [[-596, 138, -78, 78, 20], [-590, 150, -86, 86, 24], [-452, 160, -90, 90, 25], [-440, 186, -150, 150, 40],
    [-192, 186, -150, 150, 40], [-180, 165, -95, 95, 28], [370, 165, -95, 95, 28], [380, 150, -86, 86, 25], [400, 150, -86, 86, 25]];
    function sec(z) {
      if (z <= PTS[0][0]) return { hw: PTS[0][1], y0: PTS[0][2], y1: PTS[0][3], ch: PTS[0][4] };
      for (let i = 0; i < PTS.length - 1; i++) {
        const a = PTS[i], b = PTS[i + 1];
        if (z <= b[0]) { const t = (z - a[0]) / (b[0] - a[0]); return { hw: M.lerp(a[1], b[1], t), y0: M.lerp(a[2], b[2], t), y1: M.lerp(a[3], b[3], t), ch: M.lerp(a[4], b[4], t) }; }
      }
      const l = PTS[PTS.length - 1]; return { hw: l[1], y0: l[2], y1: l[3], ch: l[4] };
    }
    info.sec = sec;

    // 暗色内核（槽带与嵌入构件的底色）—— 壳体，内部不填满
    g.prism(-596, 400, z => { const s = sec(z); return { hw: s.hw, y0: s.y0, y1: s.y1, ch: s.ch }; }, DK, 8);
    g.prism(-596, -588, z => { const s = sec(z); return { hw: s.hw, y0: s.y0, y1: s.y1, ch: s.ch }; }, D2);
    g.prism(392, 400, z => { const s = sec(z); return { hw: s.hw, y0: s.y0, y1: s.y1, ch: s.ch }; }, D2);

    // 成片装甲区段（之间留出深槽）
    const BANDS = [[-596, -560, 0, 0, 0, HS], [-556, -500, 4, 3, 3, H], [-496, -442, 8, 6, 6, HL],
    [-438, -380, 0, 0, 0, H], [-376, -310, 5, 4, 4, HL], [-306, -250, 0, 0, 0, H], [-246, -190, 5, 4, 4, HS],
    [-182, -120, 0, 0, 0, HL], [-116, -40, 4, 3, 3, H], [-36, 40, 0, 0, 0, HL], [44, 120, 4, 3, 3, H],
    [124, 200, 0, 0, 0, HS], [204, 280, 4, 3, 3, HL], [284, 370, 0, 0, 0, H], [374, 400, 0, 0, 0, HL]];
    for (const b of BANDS) {
      g.prism(b[0], b[1], z => { const s = sec(z); return { hw: s.hw + b[2], y0: s.y0 - b[4], y1: s.y1 + b[3], ch: s.ch }; }, b[5], 4);
    }
    // 槽带中的连接梁与嵌入构件
    for (let i = 0; i < BANDS.length - 1; i++) {
      const z = BANDS[i][1] + 1, s = sec(z);
      for (const y of [-s.y1 * 0.55, -s.y1 * 0.2, s.y1 * 0.2, s.y1 * 0.55]) {
        const yy = Math.round(y);
        g.box(-s.hw + 2, yy - 2, z, -s.hw + 14, yy + 2, z + 2, D2);
        g.box(s.hw - 14, yy - 2, z, s.hw - 2, yy + 2, z + 2, D2);
        g.box(-s.hw * 0.5, s.y1 - 14, z, -s.hw * 0.5 + 16, s.y1 - 2, z + 2, D2);
        g.box(s.hw * 0.5 - 16, s.y1 - 14, z, s.hw * 0.5, s.y1 - 2, z + 2, D2);
      }
      g.box(-s.hw + 1, -4, z, -s.hw + 12, 4, z + 2, i % 2 ? SC : SA);
      g.box(s.hw - 12, -4, z, s.hw - 1, 4, z + 2, i % 2 ? SC : SA);
    }

    // ---------------- 上层建筑 ----------------
    g.cshell(-80, 95, -150, 80, 150, 360, H, 6, 10);
    g.cshell(-62, 150, -140, 62, 176, 220, HL, 6, 8);
    g.cshell(-80, 150, 220, 80, 176, 360, H, 6, 10);
    g.cshell(-42, 176, -120, 42, 206, -20, HS, 6, 8);
    g.cshell(-22, 206, -92, 22, 224, -58, H, 5, 5);
    g.box(-3, 224, -80, 3, 250, -74, MT);          // 桅杆
    g.box(-9, 240, -78, 9, 242, -76, MT);
    g.box(-2, 250, -78, 2, 252, -76, WC);
    // 上层侧面凹槽与识别色带
    for (const s of [-1, 1]) {
      g.box(s > 0 ? 78 : -82, 118, -140, s > 0 ? 82 : -78, 124, 200, PA);
      g.box(s > 0 ? 78 : -82, 132, -130, s > 0 ? 82 : -78, 135, 190, DK);
      g.box(s > 0 ? 79 : -81, 133, -128, s > 0 ? 81 : -79, 134, 188, SC);
    }
    // 顶部散热格栅
    for (let i = 0; i < 7; i++) { g.box(-54 + i * 16, 176, -130, -44 + i * 16, 178, 40, D2); g.box(-50 + i * 16, 178, -126, -48 + i * 16, 178, 36, SC); }
    for (let i = 0; i < 5; i++) { g.box(-48 + i * 20, 206, -112, -40 + i * 20, 208, -30, D2); g.box(-45 + i * 20, 208, -108, -43 + i * 20, 208, -34, SC); }

    // ---------------- 反应堆鼓包 ----------------
    g.cshell(-70, 150, -424, 70, 188, -204, H, 6, 12);
    for (let i = 0; i < 6; i++) { g.box(-55 + i * 20, 188, -412, -45 + i * 20, 190, -216, D2); g.box(-51 + i * 20, 190, -408, -49 + i * 20, 190, -220, SC); }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const z = -432 + i * 50;
        g.box(s > 0 ? 184 : -208, -112, z, s > 0 ? 208 : -184, 112, z + 30, HL);
        g.box(s > 0 ? 186 : -204, -100, z + 34, s > 0 ? 204 : -186, 100, z + 44, SC);
        g.box(s > 0 ? 186 : -206, -112, z - 4, s > 0 ? 206 : -186, 112, z - 1, D2);
      }
      // 鼓包上下斜面
      g.box(s > 0 ? 150 : -190, 150, -430, s > 0 ? 190 : -150, 156, -200, D2);
      g.box(s > 0 ? 150 : -190, -156, -430, s > 0 ? 190 : -150, -150, -200, D2);
    }

    // ---------------- 侧部（外伸的侧舱） ----------------
    for (const s of [-1, 1]) {
      g.prism(182, 366, z => {
        const t = (z - 182) / 184;
        const k = t < 0.12 ? 0.55 + t / 0.12 * 0.45 : (t > 0.82 ? 1 - (t - 0.82) / 0.18 * 0.6 : 1);
        return { cx: s * 198, hw: 34 * k, y0: -38, y1: 58 * (0.7 + 0.3 * k), ch: 14 };
      }, H, 5);
      g.prism(200, 340, z => { const t = (z - 200) / 140; return { cx: s * 200, hw: 26 - 8 * t, y0: 58, y1: 74 - 10 * t, ch: 6 }; }, HL);
      g.box(s > 0 ? 160 : -172, -20, 200, s > 0 ? 172 : -160, 40, 340, D2);
      g.box(s > 0 ? 226 : -232, -10, 230, s > 0 ? 232 : -226, 30, 320, PA);
      g.box(s > 0 ? 228 : -234, 6, 240, s > 0 ? 234 : -228, 10, 310, SC);
      // 侧舱前端炮座
      g.box(s * 198 - 12, -20, 350, s * 198 + 12, 10, 372, D2);
    }

    // ---------------- 腹部 ----------------
    g.prism(-120, 300, z => { const t = (z + 120) / 420; return { hw: 46 - 20 * t, y0: -136 + 22 * t, y1: -94, ch: 10 }; }, HS, 5);
    for (let z = -160; z <= 360; z += 30) {
      g.box(-142, -104, z - 3, 142, -95, z + 3, D2);
      g.box(-100, -106, z - 1, 100, -104, z + 1, SA);
    }
    g.box(-9, -124, 384, 9, -62, 470, HS);       // 舰首腹鳍
    g.prism(384, 470, z => { const t = (z - 384) / 86; return { hw: 9, y0: -124 + 40 * t, y1: -62, ch: 3 }; }, HS);

    // ---------------- 舰首分叉 ----------------
    for (const s of [-1, 1]) {
      g.prism(400, 600, z => {
        const t = (z - 400) / 200;
        return { cx: s * (101 - 7 * t), hw: 49 - 25 * t, y0: -62 + 26 * t, y1: 62 - 26 * t, ch: 16 - 6 * t };
      }, HL, 7);
      g.prism(594, 600, z => {
        const t = (z - 400) / 200;
        return { cx: s * (101 - 7 * t), hw: 49 - 25 * t, y0: -62 + 26 * t, y1: 62 - 26 * t, ch: 16 - 6 * t };
      }, HL);
      // 背脊
      g.prism(420, 592, z => { const t = (z - 420) / 172; return { cx: s * (101 - 7 * t), hw: 20 - 9 * t, y0: 0, y1: 74 - 26 * t, ch: 6 }; }, HS);
      // 腹脊
      g.prism(420, 560, z => { const t = (z - 420) / 140; return { cx: s * (101 - 7 * t), hw: 16 - 7 * t, y0: -74 + 26 * t, y1: 0, ch: 5 }; }, H);
      // 内侧发光导槽
      g.prism(404, 596, z => { const t = (z - 400) / 200; return { cx: s * (53 - 7 * t), hw: 2, y0: -8 + 3 * t, y1: 8 - 3 * t, ch: 0 }; }, SC);
      // 外侧装甲片
      for (let z = 410; z < 580; z += 34) {
        const t = (z - 400) / 200;
        g.box(s * (150 - 25 * t) - 2 * (s > 0 ? 1 : -1), -30 + 14 * t, z, s * (150 - 25 * t) + 3 * (s > 0 ? 1 : -1), 30 - 14 * t, z + 26, PA);
      }
      // 尖端
      g.box(s * 94 - 2, -3, 600, s * 94 + 2, 3, 618, MT);
      g.box(s * 94 - 1, -1, 618, s * 94 + 1, 1, 626, WC);
    }
    // 舰首主体顶部的阶梯
    g.cshell(-40, 86, 360, 40, 104, 400, HL, 5, 6);
    g.box(-26, 104, 366, 26, 110, 396, HS);

    // ---------------- 光束主炮 ----------------
    g.cyl(2, 0, 0, 372, 470, 54, 46, HS);
    g.cyl(2, 0, 0, 372, 380, 58, 58, D2);
    g.cyl(2, 0, 0, 440, 452, 52, 52, MT);
    g.cyl(2, 0, 0, 470, 600, 34, 26, D2);
    for (const z of [474, 498, 522, 546, 570]) {
      g.ring(2, 0, 0, z, z + 4, 0, 39 - (z - 470) * 0.04, MT);
      g.ring(2, 0, 0, z + 8, z + 10, 0, 36 - (z - 470) * 0.04, CN);
    }
    for (let i = 0; i < 4; i++) {              // 炮身纵向导能轨
      const a = i * Math.PI / 2 + Math.PI / 4;
      for (let z = 480; z < 590; z++) {
        const r = 35 - (z - 470) * 0.062;
        g.s(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r), z, CN);
      }
    }
    g.cyl(2, 0, 0, 584, 600, 19, 19, 0);        // 发射口内腔
    g.ring(2, 0, 0, 596, 600, 19, 28, MT);
    g.cyl(2, 0, 0, 582, 583, 19, 19, CN);       // 深处发亮的发射口
    info.muzzle = [0, 0, 602];

    // ---------------- 舰尾推进 ----------------
    const NOZ = [[0, 0, 46, 62], [90, 50, 30, 46], [-90, 50, 30, 46], [90, -50, 30, 46], [-90, -50, 30, 46], [0, 76, 20, 34], [0, -76, 20, 34]];
    for (const [x, y, r, dep] of NOZ) {
      g.cyl(2, x, y, -600, -596 + dep, r, r * 0.5, 0);
      g.ring(2, x, y, -600, -592, r, r + 7, MT);
      g.ring(2, x, y, -588, -584, r * 0.78, r * 0.78 + 6, D2);
      g.cyl(2, x, y, -597 + dep, -596 + dep, r * 0.5, r * 0.5, EN);
      info.engines.push({ pos: [x, y, -598], r: r, k: r / 46 });
    }
    for (const s of [-1, 1]) {
      g.prism(-596, -452, z => { const t = (z + 596) / 144; return { cx: s * 203, hw: 31, y0: -56, y1: 36 - 12 * t, ch: 12 }; }, H, 6);
      g.prism(-596, -588, z => { const t = (z + 596) / 144; return { cx: s * 203, hw: 31, y0: -56, y1: 36 - 12 * t, ch: 12 }; }, D2);
      g.box(s > 0 ? 150 : -176, -30, -580, s > 0 ? 176 : -150, 12, -470, D2);
      g.cyl(2, s * 203, -10, -600, -558, 24, 13, 0);
      g.ring(2, s * 203, -10, -600, -593, 24, 31, MT);
      g.cyl(2, s * 203, -10, -559, -558, 13, 13, EN);
      info.engines.push({ pos: [s * 203, -10, -598], r: 24, k: 0.55 });
      // 尾翼
      g.prism(-590, -470, z => { const t = (z + 590) / 120; return { cx: s * 234, hw: 4, y0: -30 + 10 * t, y1: 30 - 10 * t, ch: 0 }; }, HL);
    }

    // ---------------- 细节：舷窗灯、装甲片、凹槽 ----------------
    function surfX(z, y, s) { for (let x = 250; x > 0; x--) if (g.g(x * s, y, z)) return x * s; return 0; }
    function surfY(x, z) { for (let y = 260; y > -200; y--) if (g.g(x, y, z)) return y; return 0; }
    // 舷侧灯列（尺度参照）
    for (let z = -170; z <= 360; z += 6) {
      for (const s of [-1, 1]) {
        if (s < 0 && z > -110 && z < 180) continue;      // 机库口
        if (z > 176 && z < 370) continue;                  // 侧舱
        for (const y of [-52, -34, 34, 52]) {
          if (rnd() < 0.42) continue;
          const x = surfX(z, y, s);
          if (x) g.s(x, y, z, rnd() < 0.7 ? WA : WC);
        }
      }
    }
    // 上层建筑灯列
    for (let z = -140; z <= 210; z += 5) for (const s of [-1, 1]) for (const y of [104, 110, 128, 140, 146]) {
      if (rnd() < 0.35) continue;
      g.s(s * 80, y, z, rnd() < 0.75 ? WA : WC);
    }
    for (let z = -130; z <= 210; z += 5) for (const x of [-56, -48, 48, 56]) for (const y of [156, 164, 170]) {
      if (rnd() < 0.4) continue;
      g.s(x, y, z, rnd() < 0.75 ? WA : WC);
    }
    // 顶部装甲片（两肩）
    for (let z = -172; z <= 352; z += 42) for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
      const x0 = s * (92 + k * 30), x1 = s * (118 + k * 30);
      const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
      const y = surfY(Math.round((xa + xb) / 2), z + 16);
      if (y > 40) g.box(xa, y + 1, z, xb, y + 2, z + 34, k ? H : HL);
    }
    // 舷侧装甲片
    for (let z = -172; z <= 360; z += 46) for (const s of [-1, 1]) {
      if (s < 0 && z > -120 && z < 190) continue;
      if (z > 170 && z < 372) continue;
      for (const y of [-70, 62]) {
        const x = surfX(z + 20, y, s);
        if (x) g.box(Math.min(x, x + s * 2), y - 12, z, Math.max(x, x + s * 2), y + 12, z + 36, y > 0 ? HL : H);
      }
    }
    // 装甲接缝：舷侧竖缝与横缝、顶部肩部竖缝
    for (let z = -580; z <= 390; z += 20) {
      const s = sec(z);
      for (const sx of [-1, 1]) {
        if (z > 176 && z < 372) continue;
        for (let y = Math.round(s.y0 + s.ch + 3); y <= Math.round(s.y1 - s.ch - 3); y++) {
          if (sx < 0 && z > -112 && z < 182 && y > -62 && y < 32) continue;
          const x = surfX(z, y, sx);
          if (!x) continue;
          g.box(Math.min(x, x - sx * 3), y, z, Math.max(x, x - sx * 3), y, z, 0);
        }
      }
      // 顶部肩部
      for (const sx of [-1, 1]) for (let x = 86; x < s.hw - 12; x++) {
        if (z > -432 && z < -180) continue;
        const y = surfY(sx * x, z);
        if (y > 60) g.box(sx * x, y - 2, z, sx * x, y, z, 0);
      }
    }
    for (const y of [-44, 44]) for (const sx of [-1, 1]) for (let z = -580; z <= 390; z++) {
      if (z > 176 && z < 372) continue;
      if (sx < 0 && z > -112 && z < 182 && y > -62 && y < 32) continue;
      if (z % 20 === 0) continue;
      const x = surfX(z, y, sx);
      if (x) g.box(Math.min(x, x - sx * 2), y, z, Math.max(x, x - sx * 2), y, z, 0);
    }
    // 舷侧凹槽 + 发光缝
    for (let z = -176; z <= 366; z++) for (const s of [-1, 1]) {
      if (s < 0 && z > -108 && z < 178) continue;
      if (z > 176 && z < 370) continue;
      const x = surfX(z, 0, s);
      if (!x) continue;
      const xa = Math.min(x, x - s * 4), xb = Math.max(x, x - s * 4);
      g.box(xa, -9, z, xb, 9, z, 0);
      const xc = x - s * 4;
      g.box(Math.min(xc, xc - s * 2), -9, z, Math.max(xc, xc - s * 2), 9, z, DK);
      if (z % 1 === 0) g.s(xc - s, 0, z, (Math.floor(z / 14) % 4 === 0) ? SA : SC);
      if (z % 16 === 0) g.box(Math.min(x, x - s * 4), -9, z, Math.max(x, x - s * 4), 9, z + 1, D2);
    }
    // 随机小构件
    for (let i = 0; i < 260; i++) {
      const z = -170 + Math.floor(rnd() * 530);
      const s = rnd() < 0.5 ? -1 : 1;
      if (s < 0 && z > -115 && z < 185) continue;
      if (z > 170 && z < 372) continue;
      const y = -80 + Math.floor(rnd() * 160);
      const x = surfX(z, y, s);
      if (!x) continue;
      const w = 2 + Math.floor(rnd() * 7), h = 2 + Math.floor(rnd() * 6), d = 2 + Math.floor(rnd() * 9);
      const m = [D2, HS, MT, HL, D2][Math.floor(rnd() * 5)];
      g.box(Math.min(x, x + s * w), y, z, Math.max(x, x + s * w), y + h, z + d, m);
    }
    for (let i = 0; i < 200; i++) {
      const z = -420 + Math.floor(rnd() * 780);
      const x = (rnd() < 0.5 ? -1 : 1) * (84 + Math.floor(rnd() * 70));
      const y = surfY(x, z);
      if (y < 60) continue;
      const w = 2 + Math.floor(rnd() * 8), h = 1 + Math.floor(rnd() * 5), d = 2 + Math.floor(rnd() * 10);
      g.box(x, y + 1, z, x + w, y + h, z + d, [D2, HS, MT, HL][Math.floor(rnd() * 4)]);
    }
    // 悬浮脉冲炮台锚点（沿两舷上层与舰首）
    for (let i = 0; i < 9; i++) {
      const z = -150 + i * 72, s = sec(z);
      info.turrets.push({ pos: [-(s.hw + 46), 78, z], out: [-1, 0.25, 0] });
      info.turrets.push({ pos: [s.hw + 46, 78, z], out: [1, 0.25, 0] });
    }
    for (let i = 0; i < 3; i++) {
      const z = 430 + i * 62, t = (z - 400) / 200;
      info.turrets.push({ pos: [-(150 - 32 * t + 42), 62 - 26 * t + 44, z], out: [-0.8, 0.6, 0] });
      info.turrets.push({ pos: [150 - 32 * t + 42, 62 - 26 * t + 44, z], out: [0.8, 0.6, 0] });
    }
    return { grid: g, info };
  };

  // =====================================================================
  // 近卫舰：紧凑厚实，短翼叠层，成组近防炮
  // =====================================================================
  VS.buildGuard = function () {
    const g = new VS.VoxGrid(-128, -64, -128, 256, 128, 256);
    const H = MAT.HULL, HL = MAT.HULL_L, HS = MAT.HULL_S, DK = MAT.DARK, D2 = MAT.DARK2, PA = MAT.PAINT, MT = MAT.METAL;
    const SC = MAT.SEAM_C, SA = MAT.SEAM_A, WA = MAT.WIN_A, WC = MAT.WIN_C, EN = MAT.ENGINE;
    const info = { engines: [], ciws: [] };
    g.box(-30, -18, -66, 30, 18, 46, DK);
    g.box(-38, -24, -70, 38, 24, -26, H);
    g.box(-44, -26, -22, 44, 26, 18, HL);
    g.box(-34, -20, 22, 34, 20, 48, HS);
    g.box(-45, -27, -24, 45, -25, 20, D2);
    g.box(-45, 25, -24, 45, 27, 20, D2);
    for (const s of [-1, 1]) {
      g.prism(48, 92, z => { const t = (z - 48) / 44; return { cx: s * (22 - 5 * t), hw: 13 - 6 * t, y0: -15 + 6 * t, y1: 15 - 6 * t, ch: 4 }; }, HL);
      g.box(Math.min(s * 9, s * 11), -3, 54, Math.max(s * 9, s * 11), 3, 84, SC);
      g.box(s * 22 - 6, 15, 52, s * 22 + 6, 19, 74, HS);
      // 短翼 + 叠层壳片
      g.box(Math.min(s * 44, s * 74), -8, -44, Math.max(s * 44, s * 74), 8, 14, H);
      g.box(Math.min(s * 46, s * 70), 8, -38, Math.max(s * 46, s * 70), 12, 6, HL);
      g.box(Math.min(s * 50, s * 66), 12, -32, Math.max(s * 50, s * 66), 15, 0, HS);
      g.box(Math.min(s * 48, s * 70), -12, -36, Math.max(s * 48, s * 70), -8, 4, HS);
      g.box(Math.min(s * 46, s * 72), -2, 14, Math.max(s * 46, s * 72), 2, 16, SC);
      // 翼尖炮座
      g.box(Math.min(s * 70, s * 86), -14, -52, Math.max(s * 70, s * 86), 13, 22, D2);
      g.box(Math.min(s * 72, s * 84), 13, -48, Math.max(s * 72, s * 84), 17, 18, MT);
      g.box(Math.min(s * 74, s * 82), 17, -44, Math.max(s * 74, s * 82), 19, -32, MT);
      g.box(Math.min(s * 86, s * 88), -6, -46, Math.max(s * 86, s * 88), 6, 12, PA);
      g.box(Math.min(s * 88, s * 89), -1, -40, Math.max(s * 88, s * 89), 1, 6, SC);
      info.ciws.push({ pos: [s * 78, 19, -38] }, { pos: [s * 78, 19, -12] }, { pos: [s * 78, -15, -25] });
      // 舷侧凹槽
      g.box(Math.min(s * 44, s * 41), -6, -16, Math.max(s * 44, s * 41), 6, 12, DK);
      g.box(Math.min(s * 42, s * 41), -1, -14, Math.max(s * 42, s * 41), 1, 10, SC);
    }
    // 背脊与舰桥
    g.box(-18, 24, -42, 18, 38, 12, H);
    g.box(-14, 38, -36, 14, 45, -4, HL);
    g.box(-15, 30, -8, 15, 33, -6, WC);
    g.box(-10, 45, -30, 10, 48, -14, HS);
    info.ciws.push({ pos: [-9, 48, -22] }, { pos: [9, 48, -22] });
    // 腹部
    g.box(-13, -35, -52, 13, -24, 22, HS);
    g.box(-20, -30, -40, 20, -27, 10, D2);
    for (let z = -44; z <= 16; z += 12) g.box(-30, -27, z, 30, -24, z + 3, D2);
    // 舰尾
    g.box(-36, -23, -92, 36, 23, -70, D2);
    g.box(-40, -26, -78, 40, 26, -72, MT);
    const NOZ = [[0, 0, 16, 26], [25, 0, 12, 22], [-25, 0, 12, 22]];
    for (const [x, y, r, dep] of NOZ) {
      g.cyl(2, x, y, -96, -92 + dep, r, r * 0.5, 0);
      g.ring(2, x, y, -96, -90, r, r + 4, MT);
      g.cyl(2, x, y, -93 + dep, -92 + dep, r * 0.5, r * 0.5, EN);
      info.engines.push({ pos: [x, y, -95], r: r, k: r / 16 });
    }
    // 灯
    for (let z = -60; z <= 40; z += 7) for (const s of [-1, 1]) {
      g.s(s * 38, 14, z, WA); g.s(s * 44, -16, z + 3, WA);
    }
    return { grid: g, info };
  };

  // =====================================================================
  // 前卫舰：舒展延伸，长分叉 + 外伸导弹发射部
  // =====================================================================
  VS.buildVanguard = function () {
    const g = new VS.VoxGrid(-128, -64, -160, 256, 128, 320);
    const H = MAT.HULL, HL = MAT.HULL_L, HS = MAT.HULL_S, DK = MAT.DARK, D2 = MAT.DARK2, PA = MAT.PAINT, MT = MAT.METAL;
    const SC = MAT.SEAM_C, SA = MAT.SEAM_A, WA = MAT.WIN_A, WC = MAT.WIN_C, EN = MAT.ENGINE;
    const info = { engines: [], pods: [] };
    g.box(-15, -11, -84, 15, 11, 54, DK);
    g.box(-21, -15, -86, 21, 15, -42, H);
    g.box(-25, -17, -38, 25, 17, 8, HL);
    g.box(-17, -13, 12, 17, 13, 54, HS);
    for (const s of [-1, 1]) {
      g.prism(54, 112, z => { const t = (z - 54) / 58; return { cx: s * (17 - 4 * t), hw: 9 - 6 * t, y0: -8 + 4 * t, y1: 8 - 4 * t, ch: 3 }; }, HL);
      g.box(Math.min(s * 7, s * 9), -1, 60, Math.max(s * 7, s * 9), 1, 100, SC);
      // 挂架
      g.box(Math.min(s * 25, s * 38), -4, -58, Math.max(s * 25, s * 38), 4, -46, D2);
      g.box(Math.min(s * 25, s * 38), -4, -10, Math.max(s * 25, s * 38), 4, 2, D2);
      // 导弹发射舱
      g.box(Math.min(s * 38, s * 76), -9, -74, Math.max(s * 38, s * 76), 9, 14, H);
      g.box(Math.min(s * 40, s * 74), -11, -70, Math.max(s * 40, s * 74), -9, 10, HS);
      g.box(Math.min(s * 76, s * 78), -5, -66, Math.max(s * 76, s * 78), 5, 6, PA);
      // 前掠外缘
      g.prism(14, 46, z => { const t = (z - 14) / 32; return { cx: s * (57 + 3 * t), hw: 19 - 16 * t, y0: -6 + 3 * t, y1: 6 - 3 * t, ch: 2 }; }, HL);
      g.box(Math.min(s * 40, s * 74), -1, 14, Math.max(s * 40, s * 74), 1, 16, SC);
      // 导弹槽列
      for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
        const x = s * (46 + r * 10), z = -66 + c * 15;
        g.box(x - 3, 9, z - 4, x + 3, 11, z + 4, DK);
        g.box(x - 2, 10, z - 3, x + 2, 12, z + 3, D2);
        g.box(x - 1, 12, z - 2, x + 1, 13, z + 2, SA);
      }
      info.pods.push({ pos: [s * 56, 12, -66], s: s });
      // 发射舱喷口
      g.cyl(2, s * 57, 0, -80, -66, 8, 5, 0);
      g.ring(2, s * 57, 0, -80, -76, 8, 11, MT);
      g.cyl(2, s * 57, 0, -67, -66, 5, 5, EN);
      info.engines.push({ pos: [s * 57, 0, -79], r: 8, k: 0.5 });
    }
    // 背脊与舰桥
    g.box(-5, 15, -62, 5, 21, 34, H);
    g.box(-9, 21, -34, 9, 27, -8, HL);
    g.box(-10, 22, -12, 10, 25, -10, WC);
    g.box(-3, 27, -28, 3, 32, -20, MT);
    // 腹鳍
    g.box(-3, -32, -72, 3, -15, -24, HS);
    g.box(-8, -19, -60, 8, -17, -30, D2);
    // 舰尾
    g.box(-19, -13, -104, 19, 13, -86, D2);
    g.box(-22, -15, -92, 22, 15, -88, MT);
    for (const s of [-1, 1]) {
      g.cyl(2, s * 10, 0, -108, -100, 9, 5, 0);
      g.ring(2, s * 10, 0, -108, -103, 9, 12, MT);
      g.cyl(2, s * 10, 0, -101, -100, 5, 5, EN);
      info.engines.push({ pos: [s * 10, 0, -107], r: 9, k: 0.6 });
    }
    for (let z = -80; z <= 46; z += 8) for (const s of [-1, 1]) g.s(s * 21, 9, z, WA);
    return { grid: g, info };
  };

  // =====================================================================
  // 小艇 / 炮台 / 导弹 / 近防炮管
  // =====================================================================
  VS.buildShuttle = function () {
    const g = new VS.VoxGrid(-16, -16, -24, 32, 32, 48);
    const HL = MAT.HULL_L, HS = MAT.HULL_S, H = MAT.HULL, EN = MAT.ENGINE, WC = MAT.WIN_C, SC = MAT.SEAM_C, D2 = MAT.DARK2;
    g.box(-5, -3, -10, 5, 3, 6, HL);
    g.box(-4, -4, -8, 4, -3, 4, HS);
    g.box(-6, -3, -9, -5, 3, 4, H); g.box(5, -3, -9, 6, 3, 4, H);
    for (const s of [-1, 1]) {
      g.box(Math.min(s * 2, s * 5), -2, 6, Math.max(s * 2, s * 5), 2, 16, HL);
      g.box(Math.min(s * 6, s * 9), -1, -8, Math.max(s * 6, s * 9), 1, 0, H);
      g.box(s * 3 - 1, -2, -12, s * 3 + 1, 2, -10, D2);
      g.box(s * 3 - 1, -1, -13, s * 3 + 1, 1, -12, EN);
    }
    g.box(-2, 3, 0, 2, 4, 5, WC);
    g.box(-1, -1, 7, 1, 1, 8, SC);
    g.box(-2, 4, -9, 2, 5, -6, HS);
    return { grid: g, info: { engines: [{ pos: [-3, 0, -13], r: 1.6, k: 0.12 }, { pos: [3, 0, -13], r: 1.6, k: 0.12 }] } };
  };
  VS.buildTurretBase = function () {
    const g = new VS.VoxGrid(-24, -24, -24, 48, 48, 48);
    const D2 = MAT.DARK2, H = MAT.HULL, MT = MAT.METAL, SC = MAT.SEAM_C, HS = MAT.HULL_S;
    g.cyl(1, 0, 0, -8, -2, 7, 12, D2);
    g.cyl(1, 0, 0, -1, 4, 13, 11, H);
    g.cyl(1, 0, 0, 5, 7, 9, 7, HS);
    g.ring(1, 0, 0, -9, -8, 5, 8, SC);
    g.ring(1, 0, 0, -3, -2, 12, 14, SC);
    g.cyl(1, 0, 0, 8, 10, 5, 5, MT);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; g.box(Math.round(Math.cos(a) * 12) - 2, -6, Math.round(Math.sin(a) * 12) - 2, Math.round(Math.cos(a) * 12) + 2, 4, Math.round(Math.sin(a) * 12) + 2, D2); }
    return { grid: g, info: {} };
  };
  VS.buildTurretBarrel = function () {
    const g = new VS.VoxGrid(-16, -16, -8, 32, 32, 48);
    const D2 = MAT.DARK2, MT = MAT.METAL, SC = MAT.SEAM_C, H = MAT.HULL;
    g.box(-7, -5, 0, 7, 5, 9, D2);
    g.box(-8, -6, 2, 8, -5, 7, H);
    g.box(-3, 5, 1, 3, 7, 6, H);
    for (const s of [-1, 1]) {
      g.cyl(2, s * 4, 0, 9, 30, 3, 3, MT);
      g.ring(2, s * 4, 0, 15, 18, 3, 5, H);
      g.ring(2, s * 4, 0, 24, 26, 3, 4, SC);
      g.cyl(2, s * 4, 0, 30, 32, 2, 2, SC);
      g.cyl(2, s * 4, 0, 29, 30, 2, 2, 0);
    }
    return { grid: g, info: { muzzles: [[-4, 0, 31], [4, 0, 31]] } };
  };
  VS.buildCIWS = function () {
    const g = new VS.VoxGrid(-8, -8, -8, 16, 16, 32);
    const D2 = MAT.DARK2, MT = MAT.METAL, SC = MAT.SEAM_C, H = MAT.HULL;
    g.box(-3, -3, 0, 3, 3, 5, D2);
    g.box(-4, -4, 1, 4, -3, 4, H);
    for (const [x, y] of [[0, 2], [-2, -1], [2, -1]]) {
      g.box(x - 1, y - 1, 5, x + 1, y + 1, 17, MT);
      g.box(x - 1, y - 1, 16, x + 1, y + 1, 17, SC);
    }
    g.ring(2, 0, 0, 9, 11, 3, 4, H);
    return { grid: g, info: { muzzles: [[0, 2, 18], [-2, -1, 18], [2, -1, 18]] } };
  };
  VS.buildMissile = function () {
    const g = new VS.VoxGrid(-6, -6, -14, 12, 12, 28);
    const HL = MAT.HULL_L, HS = MAT.HULL_S, SA = MAT.SEAM_A, EN = MAT.ENGINE, D2 = MAT.DARK2;
    g.box(-1, -1, -8, 1, 1, 7, HL);
    g.box(-2, -2, 7, 2, 2, 9, HS);
    g.box(-1, -1, 10, 1, 1, 11, SA);
    g.box(-4, -1, -8, 4, 1, -6, D2); g.box(-1, -4, -8, 1, 4, -6, D2);
    g.box(-1, -1, -9, 1, 1, -8, EN);
    return { grid: g, info: {} };
  };

  // =====================================================================
  // 护盾包络：由体素模型求径向包络，生成星形曲面
  // =====================================================================
  function icosphere(level) {
    const t = (1 + Math.sqrt(5)) / 2;
    let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
      .map(p => M.v3.norm(p));
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let l = 0; l < level; l++) {
      const cache = new Map(), nf = [];
      const mid = (a, b) => {
        const k = a < b ? a * 100000 + b : b * 100000 + a;
        if (cache.has(k)) return cache.get(k);
        v.push(M.v3.norm([v[a][0] + v[b][0], v[a][1] + v[b][1], v[a][2] + v[b][2]]));
        cache.set(k, v.length - 1); return v.length - 1;
      };
      for (const [a, b, c] of f) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
      f = nf;
    }
    return { v, f };
  }
  VS.buildShield = function (grid, level, margin) {
    // 采样体素
    const pts = [];
    grid.forEach((x, y, z) => { if (((x & 3) === 0 && (y & 3) === 0 && (z & 3) === 0) || ((x + 2) & 3) === 0 && ((y + 2) & 3) === 0 && ((z + 2) & 3) === 0) pts.push([x, y, z]); });
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; cz += p[2]; n++; }
    cx /= n; cy /= n; cz /= n;
    const NB = 48, NM = 24;
    const bins = new Float32Array(NB * NM).fill(0);
    for (const p of pts) {
      const dx = p[0] - cx, dy = p[1] - cy, dz = p[2] - cz;
      const r = Math.hypot(dx, dy, dz);
      const lon = Math.atan2(dy, dx), lat = Math.asin(M.clamp(dz / (r || 1), -1, 1));
      const bi = Math.floor((lon / (2 * Math.PI) + 0.5) * NB) % NB, bj = Math.min(NM - 1, Math.floor((lat / Math.PI + 0.5) * NM));
      const k = bi + bj * NB;
      if (r > bins[k]) bins[k] = r;
    }
    // 膨胀 + 平滑
    const tmp = new Float32Array(NB * NM);
    for (let it = 0; it < 2; it++) {
      for (let j = 0; j < NM; j++) for (let i = 0; i < NB; i++) {
        let m = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = (i + di + NB) % NB, jj = M.clamp(j + dj, 0, NM - 1);
          const v = bins[ii + jj * NB]; if (v > m) m = v;
        }
        tmp[i + j * NB] = m;
      }
      bins.set(tmp);
    }
    for (let it = 0; it < 2; it++) {
      for (let j = 0; j < NM; j++) for (let i = 0; i < NB; i++) {
        let s = 0, c = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = (i + di + NB) % NB, jj = M.clamp(j + dj, 0, NM - 1);
          s += bins[ii + jj * NB]; c++;
        }
        tmp[i + j * NB] = s / c;
      }
      bins.set(tmp);
    }
    const ico = icosphere(level);
    const rads = ico.v.map(d => {
      const lon = Math.atan2(d[1], d[0]), lat = Math.asin(M.clamp(d[2], -1, 1));
      const fi = (lon / (2 * Math.PI) + 0.5) * NB - 0.5, fj = M.clamp((lat / Math.PI + 0.5) * NM - 0.5, 0, NM - 1.001);
      const i0 = Math.floor(fi), j0 = Math.floor(fj), tx = fi - i0, ty = fj - j0;
      const a = bins[((i0 % NB + NB) % NB) + j0 * NB], b = bins[(((i0 + 1) % NB + NB) % NB) + j0 * NB];
      const c = bins[((i0 % NB + NB) % NB) + (j0 + 1) * NB], e = bins[(((i0 + 1) % NB + NB) % NB) + (j0 + 1) * NB];
      return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + e * tx) * ty + margin;
    });
    const idx = [];
    for (const t of ico.f) idx.push(t[0], t[1], t[2]);
    let maxZ = 0;
    for (const r of rads) maxZ = Math.max(maxZ, r);
    return { dirs: ico.v, rads, idx, center: [cx, cy, cz], halfLen: maxZ * 0.9 };
  };
})(window.VS);
