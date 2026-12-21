'use strict';
// ---------- 舱内场景：装载、帧组装、镜头路径 ----------
function loadInteriors() { }
var ENV_INT = {
  sun: [0, 1, 0], sunCol: [0, 0, 0], skyAmb: [0.075, 0.115, 0.19], gndAmb: [0.035, 0.05, 0.085], ambK: 1.0,
  fog: 0.0024, fogCol: [0.015, 0.04, 0.075], emiK: 1.0, glowK: 1.0
};
var ENV_COR = Object.assign({}, ENV_INT, { skyAmb: [0.07, 0.11, 0.17], fog: 0.0018, fogCol: [0.01, 0.035, 0.07] });

function loadInteriorA(A) {
  // ---- 舰桥战术全息沙盘：同格距的透明发光体素（比例 0.02） ----
  // 旗舰缩影（裂首层片：双叉 + 叉间炮身 + 侧部层片 + 舰桥塔）
  var hb = new Grid(-14, 14, -2, 6, -8, 9);
  hb.box(-9, 5, 0, 1, -2, 2, M.XH);
  hb.box(-7, 3, 1, 2, -1, 1, M.XHW);
  hb.box(0, 3, 2, 4, -1, 1, M.XHW);
  hb.box(-6, -3, 2, 3, 0, 1, M.XH);
  hb.boxS(5, 11, 0, 1, 1, 3, M.XH);
  hb.box(5, 10, 0, 1, -1, 1, M.XHA);
  hb.boxS(-8, 0, 0, 1, 2, 6, M.XHD);
  hb.box(-12, -9, 0, 1, -1, 1, M.XHA);
  A.models.holoShip = meshOf(hb, {});
  // 近卫舰：紧凑飞镖
  var hc = new Grid(-5, 6, -1, 3, -4, 5);
  hc.box(-2, 3, 0, 1, -1, 1, M.XH); hc.box(3, 4, 0, 1, -1, 1, M.XHW);
  hc.boxS(-1, 2, 0, 1, 1, 3, M.XHD); hc.box(-3, -2, 0, 1, -1, 1, M.XHA);
  A.models.holoC = meshOf(hc, {});
  // 前卫舰：细长箭形，外伸吊舱
  var hv = new Grid(-6, 8, -1, 3, -5, 6);
  hv.box(-3, 4, 0, 1, -1, 1, M.XH); hv.boxS(4, 7, 0, 1, 1, 2, M.XHW);
  hv.boxS(-2, 3, 0, 1, 3, 4, M.XHD); hv.box(0, 1, 0, 1, -3, 3, M.XHD); hv.box(-4, -3, 0, 1, -1, 1, M.XHA);
  A.models.holoV = meshOf(hv, {});
  var oa = new Grid(-3, 4, -3, 4, -3, 4); oa.sphere(0, 0, 0, 1.25, M.XHA);
  A.models.holoRock = meshOf(oa, {});
  // 沙盘底盘：圆盘边框 + 同心虚线环 + 经纬格线
  var gp = new Grid(-32, 33, 0, 1, -32, 33);
  for (var z = -32; z < 33; z++) for (var x = -32; x < 33; x++) {
    var r = Math.sqrt((x + 0.5) * (x + 0.5) + (z + 0.5) * (z + 0.5));
    if (r > 29 && r <= 30.6) gp.box(x, x + 1, 0, 1, z, z + 1, M.XH);
    else if (r < 29 && ((r > 14.2 && r < 15.2) || (r > 21.6 && r < 22.6))) { if (((x + z) & 3) < 2) gp.box(x, x + 1, 0, 1, z, z + 1, M.XHD); }
    else if (r < 29 && (((x + 32) % 8 === 0) || ((z + 32) % 8 === 0)) && ((x + z) & 1) === 0) gp.box(x, x + 1, 0, 1, z, z + 1, M.XHD);
    if (r < 1.6 || (r < 4.2 && r > 3.2)) gp.box(x, x + 1, 0, 1, z, z + 1, M.XHW);
  }
  A.models.holoGrid = meshOf(gp, {});
  // 扫描扇面
  var sw = new Grid(-32, 33, 0, 2, -32, 33);
  for (var z2 = -32; z2 < 33; z2++) for (var x2 = -32; x2 < 33; x2++) {
    var r2 = Math.sqrt((x2 + 0.5) * (x2 + 0.5) + (z2 + 0.5) * (z2 + 0.5));
    if (r2 > 29 || r2 < 2) continue;
    var an = Math.atan2(z2 + 0.5, x2 + 0.5); if (an < 0) an += TAU;
    if (an < 0.07) { sw.box(x2, x2 + 1, 0, 2, z2, z2 + 1, M.XHW); continue; }
    var fall = Math.pow(Math.max(0, 1 - (an - 0.07) / 0.62), 1.6);
    if (an < 0.69 && hash3(x2, z2, 5) < fall * 0.8) sw.box(x2, x2 + 1, 0, 1, z2, z2 + 1, fall > 0.5 ? M.XH : M.XHD);
  }
  A.models.holoSweep = meshOf(sw, {});
  // 落线与航迹
  A.models.holoDrop = [];
  for (var n = 3; n <= 10; n++) {
    var dg = new Grid(-1, 2, -n - 2, 1, -1, 2);
    dg.box(0, 1, -n, 0, 0, 1, M.XHD); dg.box(-1, 2, -n - 1, -n, 0, 1, M.XH); dg.box(0, 1, -n - 1, -n, -1, 2, M.XH);
    A.models.holoDrop[n] = meshOf(dg, {});
  }
  var tg2 = new Grid(-14, 2, -1, 2, -1, 2);
  for (var tx = -12; tx < 0; tx++) if ((tx & 3) !== 3) tg2.box(tx, tx + 1, 0, 1, 0, 1, tx > -5 ? M.XH : M.XHD);
  A.models.holoTrail = meshOf(tg2, {});
}
function loadInteriorCore(A) {
  var c = buildCoreAtrium();
  A.models.core = meshOf(c.g, { bleed: true });
  A.meta.core = c.meta;
  A.models.ringA = meshOf(buildCoreRing(34, 42, 7, 11, 18), {});
  A.models.ringB = meshOf(buildCoreRing(46, 52, 5, 12, 14), {});
  A.models.ringC = meshOf(buildCoreRing(57, 63, 4, 13, 24), {});
  if (window.__KEEP_GRIDS) window.__GRID_CORE = c.g;
}
function loadInteriorCorridor(A) {
  var c = buildCorridor();
  A.models.cor = meshOf(c.g, { bleed: true });
  A.meta.cor = c.meta;
  A.models.clamp = meshOf(buildClamp(), {});
  A.models.eblock = meshOf(buildEnergyBlock(), {});
  if (window.__KEEP_GRIDS) window.__GRID_COR = c.g;
}

// ---------- 舱内帧 ----------
function pulseFlow(t, i, n, speed) { var ph = fract(t * speed - i / n); return Math.pow(Math.max(0, Math.sin(ph * Math.PI)), 3); }

function motesFrame(ctx, N, BOX, col) {
  var sp = ctx.sp, cam = ctx.cam, t = ctx.t;
  for (var i = 0; i < N; i++) {
    var bx = hash1(i * 1.31) * BOX * 2, by = hash1(i * 2.17) * BOX * 2, bz = hash1(i * 3.11) * BOX * 2;
    var x = ((bx + t * (2 + hash1(i) * 5) - cam.pos[0]) % (BOX * 2) + BOX * 2) % (BOX * 2) - BOX + cam.pos[0];
    var y = ((by + t * 1.5 * hash1(i * 4.1) - cam.pos[1]) % (BOX * 2) + BOX * 2) % (BOX * 2) - BOX + cam.pos[1];
    var z = ((bz - cam.pos[2]) % (BOX * 2) + BOX * 2) % (BOX * 2) - BOX + cam.pos[2];
    var d = Math.sqrt(Math.pow(x - cam.pos[0], 2) + Math.pow(y - cam.pos[1], 2) + Math.pow(z - cam.pos[2], 2));
    var a = (0.2 + 0.5 * hash1(i * 5.3)) * Math.max(0, 1 - d / BOX);
    sp.add(8, x, y, z, 0.35, 0.35, 0, 0, 0, col[0], col[1], col[2], a * 1.4, 0, 0, 0);
  }
}

function interiorFrame(ctx) {
  var t = ctx.t, sp = ctx.sp, A = ASSET;
  ctx.sky = { k: 0, tint: [1, 1, 1] };
  ctx.post = { bloom: 0.32, exposure: 1.0, vig: 0.4 };
  if (ctx.scene === 'corridor') { var ek = sstep(36.4, 38.7, t); ctx.post.exposure = 1.0 - 0.5 * ek; ctx.post.bloom = 0.32 - 0.16 * ek; }
  if (ctx.scene === 'core') coreFrame(ctx);
  else corridorFrame(ctx);
}

function coreFrame(ctx) {
  var t = ctx.t, sp = ctx.sp, A = ASSET, objs = ctx.objs;
  ctx.env = ENV_INT;
  var breath = 0.5 + 0.5 * Math.sin(t * 1.6);
  var grp = { 1: 0.9 + 0.9 * breath };
  for (var g = 2; g <= 7; g++) grp[g] = 0.35 + 1.5 * pulseFlow(t, g - 2, 6, 0.55);
  var lights = [
    { p: [0, 128, 0], c: [0.55 * (1.2 + 0.9 * breath), 1.0 * (1.2 + 0.9 * breath), 1.4 * (1.2 + 0.9 * breath)], r: 360 },
    { p: [0, 40, 0], c: [0.25, 0.7, 0.9], r: 160 }, { p: [0, 220, 0], c: [0.25, 0.7, 0.9], r: 160 },
    { p: [-150, 126, 0], c: [0.35, 0.8, 1.0], r: 90 }, { p: [160, 221, 0], c: [0.35, 0.8, 1.0], r: 90 }
  ];
  objs.push({ model: A.models.core, R: m3ident(), pos: [0, 0, 0], groups: grp, lights: lights, glowK: 1.0 + 0.5 * breath });
  var c = [0, 128, 0];
  objs.push({ model: A.models.ringA, R: m3rotY(t * 0.42), pos: c, groups: { 1: 0.6 + 0.8 * breath }, lights: lights });
  objs.push({ model: A.models.ringB, R: m3mul(m3rotZ(0.62), m3rotY(-t * 0.31)), pos: c, groups: { 1: 0.7 + 0.6 * breath }, lights: lights });
  objs.push({ model: A.models.ringC, R: m3mul(m3rotX(-0.9), m3mul(m3rotZ(0.25), m3rotY(t * 0.2))), pos: c, groups: { 1: 0.5 + 0.7 * breath }, lights: lights });
  // 核心辉光与向核心汇聚的光屑
  var gs = 70 + 22 * breath;
  sp.add(0, c[0], c[1], c[2], gs, gs, 0, 0, 0, 0.45, 0.95, 1.3, 0.85 + 0.4 * breath, 0, 0, 0);
  sp.add(3, c[0], c[1], c[2], gs * 2.2, gs * 2.2, 0, 0, 0, 0.5, 0.95, 1.3, 0.28 + 0.15 * breath, 0, 1.6, 0);
  for (var k = 0; k < 70; k++) {
    var ph = fract(t * (0.3 + hash1(k) * 0.3) + hash1(k * 3.3));
    var a1 = hash1(k * 5.1) * 6.283, a2 = (hash1(k * 7.7) - 0.5) * 2.6;
    var rad = 110 * (1 - ph) + 26;
    sp.add(8, c[0] + Math.cos(a1) * Math.cos(a2) * rad, c[1] + Math.sin(a2) * rad * 0.9, c[2] + Math.sin(a1) * Math.cos(a2) * rad, 1.5, 1.5, 0, 0, 0, 0.5, 1.0, 1.3, ph * 1.1, 0, 0, 0);
  }
  motesFrame(ctx, 90, 70, [0.55, 0.85, 1.0]);
}

function corridorFrame(ctx) {
  var t = ctx.t, sp = ctx.sp, A = ASSET, objs = ctx.objs, meta = A.meta.cor;
  ctx.env = ENV_COR;
  var grp = {};
  for (var g = 1; g <= 6; g++) grp[g] = 0.25 + 1.6 * pulseFlow(t, g - 1, 6, 0.9);
  grp[7] = 1.4 + 0.5 * Math.sin(t * 5);
  var lights = [];
  var cam = ctx.cam;
  // 沿廊灯光：只取镜头附近的几盏
  for (var lx = 0; lx <= meta.L + 20; lx += 50) if (Math.abs(lx - cam.pos[0]) < 170) lights.push({ p: [lx + 12, 52, 0], c: [0.4, 0.9, 1.1], r: 110 });
  var endk = sstep(300, 360, cam.pos[0]);
  lights.push({ p: [meta.endX - 10, 38, 0], c: [1.0 * (0.4 + endk * 1.1), 1.5 * (0.4 + endk * 1.1), 1.7 * (0.4 + endk * 1.1)], r: 380 });
  lights.push({ p: [-46, 18, 0], c: [0.35, 0.8, 1.0], r: 90 });
  objs.push({ model: A.models.cor, R: m3ident(), pos: [0, 0, 0], groups: grp, lights: lights, glowK: 1.1 });
  // 抽象机械：夹臂合拢/分开
  meta.frames.forEach(function (fx, fi) {
    var open = 0.5 + 0.5 * Math.sin(t * 0.9 + fi * 0.8);
    [-1, 1].forEach(function (s) {
      var zc = s * (30 + 14 * open);
      var R = s > 0 ? m3ident() : m3rotY(Math.PI);
      objs.push({ model: A.models.clamp, R: R, pos: [fx + 4, 2, zc - s * 10], lights: lights });
    });
  });
  // 能量光块：分批沿轨道前进
  var L = meta.L;
  for (var k = 0; k < 12; k++) {
    var ph = fract(t * 0.11 + k / 12 + (k % 3) * 0.013);
    var x = -10 + ph * (L - 20);
    var z = (k % 2 ? 24 : -24);
    objs.push({ model: A.models.eblock, R: m3rotY(t * 1.5 + k), pos: [x, 7, z], groups: {}, lights: lights, emiK: 1 });
    sp.add(0, x, 7, z, 9, 9, 0, 0, 0, 0.45, 0.95, 1.3, 0.5, 0, 0, 0);
    sp.add(1, x - 10, 7, z, 10, 1.4, 1, 0, 0, 0.4, 0.9, 1.3, 0.8, 0, 2.0, 0);
  }
  for (var k2 = 0; k2 < 5; k2++) {
    var ph2 = fract(t * 0.16 + k2 / 5);
    var x2 = -10 + ph2 * (L - 20);
    objs.push({ model: A.models.eblock, R: m3rotY(-t * 1.2 + k2), pos: [x2, 3, 0], groups: {}, lights: lights });
    sp.add(0, x2, 4, 0, 8, 8, 0, 0, 0, 0.5, 1.0, 1.3, 0.6, 0, 0, 0);
  }
  // 尽头腔口的辉光
  var ex = meta.endX;
  var pul = 0.85 + 0.15 * Math.sin(t * 4);
  sp.add(0, ex - 6, 38, 0, 80 * pul, 80 * pul, 0, 0, 0, 0.55, 1.0, 1.4, 0.55 * (0.35 + 0.65 * endk), 0, 0, 0);
  sp.add(3, ex - 6, 38, 0, 170, 170, 0, 0, 0, 0.55, 1.0, 1.4, 0.22 * (0.35 + 0.65 * endk), 0, 1.5, 0);
  motesFrame(ctx, 100, 60, [0.5, 0.85, 1.0]);
}

// ---------- 舱内镜头 ----------
var CAM_CORE = [
  K(24.0, [172, 221, 0], [110, 214, 0], 1.12),
  K(25.3, [134, 221, 0], [60, 176, 0], 1.12),
  K(26.0, [81, 214, 11], [0, 150, 0], 1.06),
  K(27.2, [63, 196, 53], [0, 140, 0], 1.04),
  K(27.9, [50, 176, 52], [0, 134, 0], 1.04),
  K(28.6, [30, 152, 76], [0, 128, 0], 1.04),
  K(30.0, [-50, 153, 62], [0, 128, 0], 1.06),
  K(30.7, [-72, 150, 28], [-20, 128, 0], 1.05),
  K(31.3, [-81, 134, 13], [-100, 126, 0], 1.06),
  K(31.9, [-102, 126, 3], [-170, 126, 0], 1.1),
  K(32.4, [-120, 126, 0], [-180, 126, 0], 1.12),
  K(33.0, [-152, 126, 0], [-210, 126, 0], 1.12)
];
var CAM_COR = [
  K(33.0, [-54, 18, 0], [30, 18, 0], 1.12),
  K(34.0, [8, 21, 5], [100, 25, 0], 1.1),
  K(35.1, [98, 26, -14], [190, 30, 0], 1.04),
  K(36.2, [186, 30, 12], [270, 32, 0], 1.02),
  K(37.3, [266, 34, -6], [340, 36, 0], 1.02),
  K(38.2, [294, 36, 0], [380, 38, 0], 1.04),
  K(39.0, [312, 38, 0], [420, 38, 0], 1.08)
];
var _KS_CORE = null, _KS_COR = null;
function camCore(t) {
  if (!_KS_CORE) _KS_CORE = CAM_CORE.map(function (k) { return { t: k.t, v: k.p.concat(k.g, [k.f]) }; });
  var v = splineEval(_KS_CORE, t); return { p: v.slice(0, 3), g: v.slice(3, 6), f: v[6] };
}
function camCorridor(t) {
  if (!_KS_COR) _KS_COR = CAM_COR.map(function (k) { return { t: k.t, v: k.p.concat(k.g, [k.f]) }; });
  var v = splineEval(_KS_COR, t); return { p: v.slice(0, 3), g: v.slice(3, 6), f: v[6] };
}

// ---------- 小艇（舰外/机库） ----------
var CRAFT_PARK = [];
(function () {
  // 机库内泊位：+z 侧内壁与外壁的停放位
  var inner = [-286, -246, -206, -126, -86, -46];
  inner.forEach(function (px, i) { CRAFT_PARK.push({ p: [px + 15, -29, 15], R: 0, v: i % 2 }); });
  [-286, -246, -206].forEach(function (px, i) { CRAFT_PARK.push({ p: [px + 15, -29, 119], R: 0, v: (i + 1) % 2 }); });
})();
var CRAFT_PATROL = [
  { v: 0, z: 128, y: 12, x0: -460, x1: 420, per: 3, ph: 0.0 },
  { v: 1, z: 152, y: 34, x0: -380, x1: 500, per: 2, ph: 1.3 },
  { v: 0, z: -140, y: 20, x0: -420, x1: 460, per: 3, ph: 2.2 },
  { v: 1, z: -170, y: -6, x0: -300, x1: 520, per: 2, ph: 4.0 }
];

function craftFrame(ctx) {
  var t = ctx.t, sp = ctx.sp, objs = ctx.objs, fp = ctx.poses ? ctx.poses[0] : flagPose(t);
  var A = ASSET;
  function putCraft(lp, dirLocal, v, thr, seed, scaleFlame) {
    var w = xfPoint(fp, lp);
    var dir = m3vec(fp.R, vnorm(dirLocal));
    var R = m3look(dir, [0, 1, 0]);
    objs.push({ model: A.models.craft[v], R: R, pos: w, lights: [], groups: { 7: 0.6 + thr * 0.8 } });
    var pose = { pos: w, R: R };
    addFlame(sp, pose, { x: -17, y: 0, z: 0, r: 2.2 }, thr, seed, t, 1);
  }
  // 停放
  CRAFT_PARK.forEach(function (c, i) {
    var w = xfPoint(fp, c.p);
    objs.push({ model: A.models.craft[c.v], R: fp.R, pos: w, lights: [], groups: { 7: 0.4 } });
    sp.add(0, w[0], w[1], w[2], 4, 4, 0, 0, 0, 0.3, 0.85, 1.0, 0.5, 0, 0, 0);
  });
  // 巡航伴飞：沿舷侧往返
  CRAFT_PATROL.forEach(function (cp, i) {
    var u = 0.5 + 0.5 * Math.sin(TAU2 * cp.per * t / TL.T + cp.ph);
    var du = Math.cos(TAU2 * cp.per * t / TL.T + cp.ph);
    var x = cp.x0 + (cp.x1 - cp.x0) * u;
    var y = cp.y + 6 * Math.sin(TAU2 * 4 * t / TL.T + i);
    putCraft([x, y, cp.z + 5 * Math.sin(TAU2 * 3 * t / TL.T + i)], [du >= 0 ? 1 : -1, 0.0, 0.05 * Math.sin(t)], cp.v, 0.9, 40 + i, 1);
  });
  // 领航艇：39–51 在镜头前方引路，穿过机库口飞向舰首
  if (t >= 38.6 && t < 60) {
    var ahead = strikeEval(Math.min(t + 3.0, 62.39), t).p;
    var behind = strikeEval(Math.min(t + 2.9, 62.39), t).p;
    var d = vnorm(vsub(ahead, behind));
    if (t > 51.5) { // 离队：向前上方爬升，加速远去
      var k = t - 51.5; ahead = vadd(ahead, [k * 90, k * 12, k * 9]);
      d = vnorm([1, 0.14, 0.1]);
    }
    var lp = [ahead[0], ahead[1] - 4, ahead[2] - 0.0];
    putCraft(lp, d, 0, 1.2, 77, 1);
  }
  // 返航艇：沿入口返回机库口（舰桥镜头窗外与机库飞出镜头都可见）
  var tr = t;
  if (tr >= 43 && tr < 49.5) {
    var k2 = (tr - 43) / 6.5;
    var p0 = [220, 40, 280], p1 = [90, 10, 190], p2 = [-10, -10, 122], p3 = [-110, -14, 84];
    var pos = catmull(p0, p0, p1, p2, Math.min(1, k2 * 3)); // 起段
    if (k2 > 0.33) pos = catmull(p0, p1, p2, p3, (k2 - 0.33) / 0.67);
    var pos2 = catmull(p0, p1, p2, p3, Math.min(1, (k2 + 0.02 - 0.33) / 0.67));
    var dd = vnorm(vsub(pos2, pos)); if (vlen(vsub(pos2, pos)) < 1e-3) dd = [-1, 0, -0.5];
    putCraft(pos, dd, 1, 0.5, 91, 1);
  }
  // 窗外横穿的小艇（接近舰桥与舰桥镜头）
  if (t >= 12 && t < 24) {
    var kk = (t - 12) / 12;
    putCraft([330 + kk * 20, 96 + 6 * Math.sin(kk * 4), 260 - kk * 420], [0.15, 0.0, -1], 1, 0.9, 61, 1);
    putCraft([360 + kk * 30, 112 + 5 * Math.sin(kk * 3), 240 - kk * 430], [0.1, 0.0, -1], 0, 0.9, 62, 1);
  }
  // 驶出机库的小艇（开头可见）
  if (t < 12 || t > 70) {
    var te = t < 12 ? t + 7 : t - 70;
    var kq = clamp(te / 14, 0, 1);
    var p = [catmull([-120, -8, 90], [-60, -6, 100], [40, -2, 150], [180, 14, 210], kq)];
    var pp = p[0], pq = catmull([-120, -8, 90], [-60, -6, 100], [40, -2, 150], [180, 14, 210], Math.min(1, kq + 0.03));
    putCraft(pp, vnorm(vsub(pq, pp)), 0, 1.0, 55, 1);
  }
  // 舰桥全息：中枢上方的舰队立体图形与光点
  if (t > 10 && t < 25) holoFrame(ctx, fp);
}

function holoFrame(ctx, fp) {
  var t = ctx.t, sp = ctx.sp, A = ASSET, objs = ctx.objs;
  var hub = [124, 101, 0], planeY = 94, sc = 0.02, cx0 = 80;
  function put(model, lp, R, extra) {
    var o = { model: model, R: R || fp.R, pos: xfPoint(fp, lp), lights: [] };
    if (extra) for (var k in extra) o[k] = extra[k];
    objs.push(o); return o;
  }
  // 底盘与扫描扇面
  put(A.models.holoGrid, [hub[0], planeY, hub[2]], null, { emiK: 1.0 });
  put(A.models.holoSweep, [hub[0], planeY + 1, hub[2]], m3mul(fp.R, m3rotY(t * 0.95)), { emiK: 1.0 });
  // 舰队：缩影、落线、航迹
  LAYOUT.forEach(function (s, i) {
    var ps = ctx.poses ? ctx.poses[i] : shipPose(s, t);
    var yy = Math.round(ps.pos[1] * 0.012) + (s.kind === 'F' ? 0 : 0);
    var lp = [hub[0] + (ps.pos[0] - cx0) * sc, hub[1] + yy, hub[2] + ps.pos[2] * sc];
    var mdl = s.kind === 'F' ? A.models.holoShip : (s.kind === 'C' ? A.models.holoC : A.models.holoV);
    put(mdl, lp, null, { emiK: s.kind === 'F' ? 1.15 : 1.0 });
    if (s.kind !== 'F') put(A.models.holoTrail, [lp[0] - (s.kind === 'C' ? 3 : 5), lp[1], lp[2]], null, { emiK: 0.9 });
    else put(A.models.holoTrail, [lp[0] - 12, lp[1], lp[2]], null, { emiK: 1.1 });
    var dn = Math.max(3, Math.min(10, Math.round(lp[1] - (planeY + 1))));
    put(A.models.holoDrop[dn], lp, null, { emiK: 0.8 });
    var w = xfPoint(fp, lp);
    sp.add(0, w[0], w[1], w[2], s.kind === 'F' ? 5 : 1.8, s.kind === 'F' ? 5 : 1.8, 0, 0, 0, 0.3, 0.8, 1.15, s.kind === 'F' ? 0.3 : 0.16, 0, 0, 0);
  });
  // 前方陨石群光点（压缩映射到舰队前方）
  var nr = 0;
  for (var k = 0; k < METS.length && nr < 9; k++) {
    var m = METS[k];
    if (!m || m.kind !== 'bg' || m.copy) continue;
    if (k % 3 !== 0) continue;
    var wp = metWorld(m, t).pos;
    var lx = hub[0] + 28 + clamp((wp[0] - 1500) * 0.006, -2, 12), lz = hub[2] + wp[2] * 0.02 * 0.6, ly = hub[1] + Math.round(wp[1] * 0.012);
    if (Math.abs(lz) > 22) continue;
    put(A.models.holoRock, [lx, ly, lz], m3axis([0, 1, 0], t * 0.7 + k), { emiK: 1.0 });
    nr++;
  }
  // 中枢上方的投影光柱与扫描光晕
  var lens = xfPoint(fp, [hub[0], 113, hub[2]]);
  sp.add(0, lens[0], lens[1], lens[2], 13, 13, 0, 0, 0, 0.35, 0.85, 1.2, 0.55, 0, 0, 0);
  for (var cq = 0; cq < 4; cq++) { var cyq = 110 - cq * 5, cwq = 7 + cq * 5; var cp2 = xfPoint(fp, [hub[0], cyq, hub[2]]); sp.add(0, cp2[0], cp2[1], cp2[2], cwq, cwq, 0, 0, 0, 0.25, 0.7, 1.1, 0.07, 0, 0, 0); }
  var hc = xfPoint(fp, [hub[0], planeY + 2, hub[2]]);
  sp.add(0, hc[0], hc[1], hc[2], 30, 30, 0, 0, 0, 0.2, 0.6, 1.0, 0.07 + 0.02 * Math.sin(t * 3), 0, 0, 0);
}
