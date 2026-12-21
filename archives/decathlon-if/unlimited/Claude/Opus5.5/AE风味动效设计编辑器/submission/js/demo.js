'use strict';
// ============ 默认示例：「锻字」（15 秒） ============
// 全部由普通图层、关键帧、表达式、节点与模拟设置构成，可在编辑器中定位与修改。
// 分镜：0–3.4 写成（米字格上逐笔书写）→ 3.4–5.6 成块（字形挤出为炽热字块，翻倒落在铁砧上）
//      → 5.6–10.6 锻打（三次锤击，第三击为高潮：受击处凹陷、火星迸出）→ 10.6–15 冷却（褪色定型，俯视收尾）
const Demo = {
  CHAR: '永',
  // 关键帧助手：list = [[t, v, mode]]；mode：e 缓动 / eo 缓出 / ei 缓入 / h 定格 / l 线性 / {in,out,sp}
  K(p, list, spatial) {
    p.k = [];
    for (const [t, v, m] of list) {
      const k = Anim.addKey(p, t, v, spatial); k.ii = k.oi = 'linear';
      if (m === 'e') Anim.easyEase(p, k, 'both');
      else if (m === 'eo') Anim.easyEase(p, k, 'out');
      else if (m === 'ei') Anim.easyEase(p, k, 'in');
      else if (m === 'h') k.oi = 'hold';
      else if (m && typeof m === 'object') { if (m.in) { k.ii = 'bezier'; k.ei = m.in; } if (m.out) { k.oi = 'bezier'; k.eo = m.out; } if (m.sp) k.sp = m.sp; if (m.hold) k.oi = 'hold'; }
    }
    return p;
  },
  // 铁砧侧面轮廓（y 向下，顶面 y=0，水平居中）
  anvilPath() {
    const v = [[-330, 0], [360, 0], [360, 115], [235, 145], [195, 265], [330, 365], [330, 405], [-310, 405], [-310, 365], [-165, 265], [-215, 145], [-660, 22]];
    const i = [[-170, 0], [0, 0], [0, 0], [0, 0], [-12, -55], [-80, -18], [0, 0], [0, 0], [0, 0], [-16, 55], [26, 34], [170, 52]];
    const o = [[0, 0], [0, 0], [0, 0], [-26, 34], [16, 55], [0, 0], [0, 0], [0, 0], [80, -18], [12, -55], [-170, -26], [60, -16]];
    return { c: [{ closed: true, v, i, o }] };
  },
  build() {
    Model._id = 1;
    const P = { version: 1, name: '锻字', comps: [], activeComp: null };
    const W = 1920, H = 1080, D = 15;
    // ---------- 预合成：米字格 ----------
    const grid = Model.newComp('米字格', W, H, 30, D); grid.bg = [0, 0, 0];
    {
      const S = Model.newLayer('shape', grid, '格线'); S.tr.position.v = [960, 540, 0];
      const g = Model.newShapeItem('group', { name: '格' }); const s = 360; const lines = [];
      lines.push(Geo2D.rect(0, 0, s * 2, s * 2));
      lines.push(Geo2D.contour([[-s, 0], [s, 0]], false), Geo2D.contour([[0, -s], [0, s]], false), Geo2D.contour([[-s, -s], [s, s]], false), Geo2D.contour([[s, -s], [-s, s]], false));
      lines.forEach((c, i) => g.items.push(Model.newShapeItem('path', { name: '线 ' + (i + 1), path: { c: [c] } })));
      const st = Model.newShapeItem('stroke', { width: 2.2, color: [0.62, 0.16, 0.09] }); st.cap = 'butt';
      const tr = Model.newShapeItem('trim'); tr.mode = 'indiv'; this.K(tr.end, [[0, 22, 'eo'], [1.1, 100, 'e']]);
      g.items.push(tr, st); S.contents.push(g);
      const out = Model.newShapeItem('group', { name: '外框' }); out.items.push(Model.newShapeItem('rect', { size: [s * 2 + 26, s * 2 + 26] })); const st2 = Model.newShapeItem('stroke', { width: 5, color: [0.7, 0.2, 0.1] }); out.items.push(st2); S.contents.push(out);
      this.K(S.tr.scale, [[0, [104, 104, 100], 'eo'], [1.2, [100, 100, 100], 'e']]);
      grid.layers.push(S);
    }
    // ---------- 主合成 ----------
    const C = Model.newComp('锻字 · 主合成', W, H, 30, D); C.bg = [0.03, 0.028, 0.03];
    C.mb = { on: true, angle: 200, phase: -100, samples: 8 }; C.env = { preset: 'forge', intensity: 1.0, rotation: 0, fog: { on: true, near: 2700, far: 5600 } };
    const L = {}; const add = (type, name) => { const l = Model.newLayer(type, C, name); l.inPoint = 0; l.outPoint = D; C.layers.push(l); L[name] = l; return l; };
    // 场景尺度
    const G0 = [960, 540, 0];                 // 竖立字块中心（与二维书写重合）
    const AT = 900, AZ = 450;                 // 铁砧顶面高度与纵深中心
    const DEPTH = 150;
    const G1 = [960, AT - DEPTH / 2, AZ];      // 平躺字块中心
    const TOPY = AT - DEPTH;                   // 平躺字块上表面
    const FLOOR = AT + 405;
    const T1 = 7.0, T2 = 8.3, T3 = 9.6;        // 三次锤击（第三击为高潮）

    // 1 暗角
    { const l = add('shape', '暗角'); l.tr.position.v = [0, 0, 0]; l.blendMode = 'multiply'; const g = Model.newShapeItem('group', { name: '暗角' }); g.items.push(Model.newShapeItem('rect', { size: [W, H], pos: [W / 2, H / 2] })); const gf = Model.newShapeItem('gfill', { gtype: 'radial', start: [960, 560], end: [960 + 1150, 560], c1: [1, 1, 1], c2: [0.16, 0.14, 0.13] }); g.items.push(gf); l.contents.push(g); }
    // 2 辉光（调整图层）
    { const l = add('adjustment', '辉光'); const e = Model.newEffect('glow'); e.p.threshold.v = 74; e.p.radius.v = 44; e.p.intensity.v = 0.6; e.p.tint.v = [1, 0.78, 0.55]; l.effects.push(e); }
    // 3 控制器（温度、震动）
    const ctl = add('null', '控制器'); ctl.tr.position.v = [120, 120, 0];
    { const e = Model.newEffect('slider'); e.name = '温度'; this.K(e.p.value, [[0, 0.85], [3.3, 0.85, 'e'], [4.4, 1, 'e'], [10.6, 1, 'e'], [12.4, 0.4, { in: { s: -0.3, f: 40 }, out: { s: -0.3, f: 40 } }], [14.1, 0, 'e']]); ctl.effects.push(e); }
    { const e = Model.newEffect('slider'); e.name = '震动'; const ks = [[0, 0]]; ks.push([5.44, 0, 'h'], [5.46, 0.35, 'eo'], [5.75, 0, 'e']); for (const [T, a] of [[T1, 0.6], [T2, 0.8], [T3, 1.3]]) ks.push([T - 0.01, 0, 'h'], [T, a, 'eo'], [T + (T === T3 ? 0.6 : 0.38), 0, 'e']); this.K(e.p.value, ks); ctl.effects.push(e); }
    // 4 摄像机
    const cam = add('camera', '主摄像机'); cam.cam.dof = true; cam.motionBlur = true;
    const orbit = (yaw, pitch, R, poi) => [poi[0] + R * Math.sin(U.rad(yaw)) * Math.cos(U.rad(pitch)), poi[1] - R * Math.sin(U.rad(pitch)), poi[2] - R * Math.cos(U.rad(yaw)) * Math.cos(U.rad(pitch))];
    const Z0 = 2666.7;
    // 锤击点：字形上靠近中心的实体处（换字后锤击场仍落在字块中部）
    const tx = add('text', '字源');
    Object.assign(tx.text, { font: 'duan', align: 'center', fillOn: true });
    tx.text.source.v = this.CHAR; tx.text.size.v = 620; tx.text.fill.v = [1, 0.6, 0.22];
    // 锚点用表达式对准字形包围盒中心：换字后二维字与三维字块仍在画面中心重合
    tx.tr.position.v = [960, 540, 0];
    tx.tr.anchor.x = 'var r = sourceRectAtTime(0);\n[r.left + r.width / 2, r.top + r.height / 2, 0]'; tx.tr.anchor.xOn = true;
    let polys = TextL.polys(C, tx, 0, { noAnim: true }); let bb = polys.length ? Geo2D.bbox(polys) : [-300, -560, 300, 0];
    const loc = this.strikeLocal(polys, bb);
    const S = [G1[0] + loc[0], TOPY, G1[2] - loc[1]];   // 世界坐标（字块平躺：字形 y → 世界 -z）
    const poiS = [S[0], S[1] + 20, S[2]];
    this.K(cam.tr.position, [
      [0, [960, 540, -Z0]], [3.45, [960, 540, -Z0], { out: { s: 0, f: 40 } }],
      [4.3, orbit(-9, 4, Z0 - 60, G0), { in: { s: 120, f: 40 }, out: { s: 120, f: 30 } }],
      [5.0, orbit(-13, 22, 2750, [960, 640, 220])],
      [5.6, orbit(-16, 40, 2250, G1), 'e'],
      [6.5, orbit(-20, 50, 2000, poiS)], [8.3, orbit(-24, 54, 1760, poiS)], [9.6, orbit(-21, 57, 1580, poiS), 'e'],
      [10.8, orbit(-18, 58, 1660, poiS), 'e'], [12.6, orbit(-8, 66, 1950, G1)], [14.1, orbit(0, 74, 2080, G1), 'e'],
    ], true);
    this.K(cam.cam.poi, [[0, [960, 540, 0]], [3.45, [960, 540, 0]], [4.3, G0, 'e'], [5.0, [960, 640, 220]], [5.6, G1, 'e'], [6.5, poiS, 'e'], [10.8, poiS, 'e'], [12.8, G1, 'e'], [14.1, G1, 'e']], true);
    cam.tr.position.x = 'var s = thisComp.layer("控制器").effect("震动")("滑块");\nadd(value, [Math.sin(time*97)*s*14, Math.cos(time*83)*s*11, Math.sin(time*61)*s*7])'; cam.tr.position.xOn = true;
    cam.cam.focus.x = 'length(thisLayer.transform.position, thisLayer.cameraOption.pointOfInterest)'; cam.cam.focus.xOn = true;
    this.K(cam.cam.aperture, [[0, 0], [5.2, 0, 'e'], [6.5, 9, 'e'], [10.8, 10, 'e'], [12.6, 5, 'e'], [14.1, 3, 'e']]);
    // 5 灯光
    const key = add('light', '主光'); key.light.kind = 'parallel'; key.light.color.v = [1, 0.92, 0.82]; key.tr.position.v = [280, -700, -500]; key.light.poi.v = [1000, 820, 420]; key.light.darkness.v = 85; key.light.softness.v = 2.5;
    this.K(key.light.intensity, [[0, 30], [3.3, 30, 'e'], [4.6, 105, 'e'], [11.0, 105, 'e'], [13.5, 125, 'e']]);
    this.K(key.light.color, [[0, [1, 0.9, 0.78]], [11.0, [1, 0.9, 0.78], 'e'], [13.8, [0.88, 0.93, 1], 'e']]);
    const fire = add('light', '炉火光'); fire.light.kind = 'point'; fire.light.shadows = false; fire.light.color.v = [1, 0.46, 0.15]; fire.tr.position.v = [260, 1150, 80];
    // 关键帧作为总调光（%），表达式叠加温度、锤击闪光与火焰抖动
    this.K(fire.light.intensity, [[0, 30], [3.3, 30, 'e'], [4.6, 100, 'e']]);
    fire.light.intensity.x = 'var c = thisComp.layer("控制器");\nvar T = c.effect("温度")("滑块");\nvar s = c.effect("震动")("滑块");\nvar k = value / 100;\nk * (10 + T*48 + s*70) + (wiggle(7, 4) - value) * T * k * 2'; fire.light.intensity.xOn = true;
    const rim = add('light', '冷色轮廓光'); rim.light.kind = 'point'; rim.light.shadows = false; rim.light.color.v = [0.62, 0.78, 1]; rim.tr.position.v = [380, 200, 1500];
    this.K(rim.light.intensity, [[0, 0], [10.8, 0, 'e'], [13.6, 55, 'e']]);
    // 6 锤（空对象 + 锤头 + 锤柄，父级）
    const ham = add('null', '锤'); ham.threeD = true; ham.motionBlur = true; ham.inPoint = 5.9; ham.outPoint = 11.3;
    const HB = 105; // 锤头半高
    const Hc = (dent) => [S[0], S[1] - HB + dent, S[2]];
    const top = (h, dent) => V3.add(Hc(dent), [120 + 70 * h, -(400 + 190 * h), 30]);
    const reb = (h, dent) => V3.add(Hc(dent), [35, -120 - 40 * h, 0]);
    const enter = V3.add(Hc(0), [900, -950, 120]);
    const sw = (s) => ({ in: { s, f: 18 }, out: { s: 900, f: 30 } });
    const hold = { in: { s: 0, f: 45 }, out: { s: 0, f: 78 } };
    this.K(ham.tr.position, [
      [5.9, enter], [6.45, top(0, 0), 'e'], [6.52, top(0.15, 0), hold], [T1, Hc(6), sw(3600)], [T1 + 0.2, reb(0, 6), 'e'],
      [7.72, top(0.35, 6), 'e'], [7.82, top(0.5, 6), hold], [T2, Hc(16), sw(4200)], [T2 + 0.2, reb(0.3, 16), 'e'],
      [8.95, top(0.9, 16), 'e'], [9.12, top(1.1, 16), hold], [T3, Hc(30), sw(5600)], [T3 + 0.3, reb(1, 30), 'e'],
      [10.3, top(0.6, 30), 'e'], [11.25, enter, 'e'],
    ], true);
    this.K(ham.tr.rotation, [[5.9, 70], [6.45, 40, 'e'], [6.52, 44, hold], [T1, 0, { in: { s: 300, f: 18 } }], [T1 + 0.2, 10, 'e'], [7.72, 46, 'e'], [7.82, 50, hold], [T2, 0, { in: { s: 340, f: 18 } }], [T2 + 0.2, 12, 'e'], [8.95, 58, 'e'], [9.12, 64, hold], [T3, 0, { in: { s: 420, f: 18 } }], [T3 + 0.3, 16, 'e'], [10.3, 40, 'e'], [11.25, 70, 'e']]);
    this.K(ham.tr.rotY, [[5.9, -24], [T1, -10, 'e'], [T3, -6, 'e'], [11.25, -24, 'e']]);
    // 锤头：圆角矩形轮廓经节点挤出、倒角（见节点网络），锤面朝下
    const head = add('geo', '锤头'); head.parent = ham.id; head.inPoint = ham.inPoint; head.outPoint = ham.outPoint; head.geo.src = 'nodes'; head.tr.position.v = [0, 0, 0]; head.motionBlur = true;
    const headShape = Model.newLayer('shape', C, '锤头轮廓'); headShape.visible = false; headShape.tr.position.v = [1500, 200, 0]; headShape.inPoint = 0; headShape.outPoint = D;
    { const g = Model.newShapeItem('group', { name: '锤头侧面' }); g.items.push(Model.newShapeItem('rect', { name: '侧面', size: [168, 2 * HB], round: 30 }), Model.newShapeItem('fill', { color: [0.3, 0.3, 0.32] })); headShape.contents.push(g); }
    C.layers.push(headShape); L['锤头轮廓'] = headShape;
    Object.assign(head.mat, { base: Model.P([0.2, 0.195, 0.19]), metal: Model.P(1), rough: Model.P(0.38), emit: Model.P([1, 0.4, 0.1]), emitStr: Model.P(0), opacity: Model.P(100) });
    const handle = add('geo', '锤柄'); handle.parent = ham.id; handle.inPoint = ham.inPoint; handle.outPoint = ham.outPoint; handle.geo.src = 'cylinder'; handle.geo.dims.v = [40, 820, 40]; handle.tr.position.v = [440, -10, 0]; handle.tr.rotation.v = 90; handle.motionBlur = true;
    Object.assign(handle.mat, { base: Model.P([0.085, 0.05, 0.028]), metal: Model.P(0), rough: Model.P(0.78), emit: Model.P([0, 0, 0]), emitStr: Model.P(0), opacity: Model.P(100) });
    // 7 粒子：火星（从受击处的变形几何表面发射）
    const sp = add('particles', '火星'); sp.inPoint = 5.9;
    { const Ps = sp.ps; Ps.seed = 11; Ps.max = 3200; const em = Ps.emitters[0]; em.kind = 'geometry'; em.name = '锤击点'; em.useNormal = true;
      const rk = [[0, 0, 'h']]; for (const [T, r] of [[T1, 5200], [T2, 6800], [T3, 11000]]) rk.push([T - 0.001, 0, 'h'], [T, r, 'h'], [T + 0.05, r * 0.25, 'h'], [T + 0.1, 0, 'h']);
      this.K(em.rate, rk); em.speed.v = 1050; em.speedRand.v = 45; em.spread.v = 78; em.dir.v = [0.15, -0.25, -0.35]; em.life.v = 1.1; em.lifeRand.v = 45; em.sizeRand.v = 55; em.inherit.v = 0;
      Ps.gravity.v = [0, 1700, 0]; Ps.drag.v = 0.5; Ps.fieldStrength.v = 0;
      Ps.collide.ground = true; Ps.collide.groundY.v = FLOOR; Ps.collide.bounce.v = 0.42; Ps.collide.friction.v = 0.35; Ps.collide.onHit = 'both'; Ps.collide.hitColor.v = [1, 0.95, 0.75]; Ps.collide.hitLife.v = 55; Ps.collide.subCount = 1; Ps.collide.subSpeed.v = 240;
      Ps.look.size.v = 8.5; Ps.look.sizeEnd.v = 1.5; Ps.look.c0.v = [1, 0.93, 0.66]; Ps.look.c1.v = [1, 0.3, 0.04]; Ps.look.op0.v = 100; Ps.look.op1.v = 0; Ps.look.glow.v = 2.4;
      Ps.trail.on = true; Ps.trail.length.v = 0.1; Ps.trail.width.v = 3; Ps.trail.color.v = [1, 0.62, 0.25]; Ps.trail.fade.v = 100; }
    // 8 余烬（背景微粒，受噪声场影响）
    const emb = add('particles', '余烬');
    { const Ps = emb.ps; Ps.seed = 3; Ps.max = 400; const em = Ps.emitters[0]; em.name = '炉底'; em.pos.v = [980, 1250, 1100]; em.dir.v = [0, -1, 0]; em.spread.v = 75; em.speed.v = 140; em.speedRand.v = 60; em.life.v = 4.6; em.lifeRand.v = 35; em.sizeRand.v = 60;
      this.K(em.rate, [[0, 8], [6, 10, 'e'], [9.8, 16, 'e'], [11.5, 3, 'e'], [12.4, 0, 'e']]);
      Ps.gravity.v = [0, -55, 0]; Ps.drag.v = 0.25; Ps.collide.ground = false;
      Ps.look.size.v = 5; Ps.look.sizeEnd.v = 0.5; Ps.look.c0.v = [1, 0.72, 0.35]; Ps.look.c1.v = [0.9, 0.22, 0.04]; Ps.look.op1.v = 0; Ps.look.glow.v = 1.5;
      this.K(Ps.look.op0, [[0, 55], [12.2, 55, 'e'], [13.9, 0, 'e']]); // 收尾时余烬整体淡出，最后几帧完全静止
      emb.inPoint = 0; emb.startTime = 0; Ps.prewarm = 3; }
    // 9 字块（节点网络生成的三维几何）：竖立 → 翻倒落砧
    const blk = add('geo', '字块'); blk.geo.src = 'nodes'; blk.inPoint = 3.45;
    const mid = [960, 540, 240];
    this.K(blk.tr.position, [[3.45, G0], [4.35, G0, { out: { s: 0, f: 50 } }], [4.62, [960, 520, -10], { in: { s: 0, f: 50 } }], [5.05, mid], [5.45, G1, { in: { s: 1900, f: 30 }, out: { s: 300, f: 30 } }], [5.58, V3.add(G1, [0, -14, 0]), 'e'], [5.72, G1, 'e']], true);
    this.K(blk.tr.rotX, [[3.45, 0], [4.35, 0, { out: { s: 0, f: 50 } }], [4.62, 7, 'e'], [5.45, -90, { in: { s: 260, f: 30 }, out: { s: 40, f: 30 } }], [5.58, -86, 'e'], [5.72, -90, 'e']]);
    // 炽热：氧化皮暗而粗糙、自发光为主；冷却：钢的本色、较光滑的金属反射
    blk.mat.base.x = 'var T = thisComp.layer("控制器").effect("温度")("滑块");\nlinear(T, 0, 1, [0.64, 0.62, 0.6], [0.15, 0.12, 0.11])'; blk.mat.base.xOn = true; blk.mat.base.v = [0.3, 0.28, 0.27];
    blk.mat.metal.v = 1;
    blk.mat.rough.x = 'linear(thisComp.layer("控制器").effect("温度")("滑块"), 0, 1, 0.28, 0.64)'; blk.mat.rough.xOn = true;
    this.K(blk.mat.emit, [[0, [1, 0.4, 0.09]], [10.6, [1, 0.4, 0.09], 'e'], [12.6, [0.95, 0.16, 0.03], 'e'], [14.1, [0.6, 0.05, 0.02], 'e']]);
    blk.mat.emitStr.x = 'var c = thisComp.layer("控制器");\nvar T = c.effect("温度")("滑块");\nT*T*0.42 + c.effect("震动")("滑块")*0.3'; blk.mat.emitStr.xOn = true;
    // 10 铁砧（形状轮廓 → 节点挤出）
    const anv = add('geo', '铁砧'); anv.geo.src = 'nodes'; anv.tr.position.v = [960, AT, AZ];
    Object.assign(anv.mat, { base: Model.P([0.075, 0.072, 0.07]), metal: Model.P(0.6), rough: Model.P(0.64), emit: Model.P([0, 0, 0]), emitStr: Model.P(0), opacity: Model.P(100) });
    const anvShape = Model.newLayer('shape', C, '铁砧轮廓'); anvShape.visible = false; anvShape.tr.position.v = [960, AT, 0]; anvShape.inPoint = 0; anvShape.outPoint = D;
    { const g = Model.newShapeItem('group', { name: '侧面轮廓' }); g.items.push(Model.newShapeItem('path', { name: '轮廓', path: this.anvilPath() }), Model.newShapeItem('fill', { color: [0.3, 0.3, 0.32] })); anvShape.contents.push(g); }
    C.layers.push(anvShape); L['铁砧轮廓'] = anvShape;
    // 11 地面
    const gnd = add('geo', '地面'); gnd.geo.src = 'ground'; gnd.geo.dims.v = [7000, 1, 7000]; gnd.tr.position.v = [960, FLOOR, 1200]; gnd.castShadow = false;
    Object.assign(gnd.mat, { base: Model.P([0.05, 0.045, 0.04]), metal: Model.P(0.4), rough: Model.P(0.62), emit: Model.P([0, 0, 0]), emitStr: Model.P(0), opacity: Model.P(100) });
    sp.ps.collide.layers = [anv.id];
    // 12 场
    const hf = add('field', '锤击场'); hf.field.kind = 'radial'; hf.tr.position.v = S.slice(); hf.field.radius.v = 150; hf.field.falloff.v = 80; hf.field.strength.v = 100;
    const heatF = add('field', '热浪'); heatF.field.kind = 'noise'; heatF.tr.position.v = [960, 800, 900]; heatF.field.radius.v = 900; heatF.field.scale.v = 260; heatF.field.speed.v = 0.6; heatF.field.strength.v = 100;
    // 13 文字（书写）
    tx.outPoint = 4.2;
    tx.text.write.on = true; this.K(tx.text.write.progress, [[0, 5], [3.25, 100]]); this.K(tx.text.write.brush, [[0, 1.12], [3.2, 1.0, 'e']]);
    this.K(tx.tr.opacity, [[3.45, 100], [3.95, 0, 'e']]);
    { const e = Model.newEffect('glow'); e.p.threshold.v = 20; e.p.radius.v = 26; e.p.intensity.v = 0.9; e.p.tint.v = [1, 0.7, 0.4]; tx.effects.push(e); }
    // 14 米字格（预合成引用）
    const gl = add('precomp', '米字格'); gl.pre.compId = grid.id; gl.tr.anchor.v = [960, 540, 0]; gl.tr.position.v = [960, 540, 0]; gl.outPoint = 4.4;
    this.K(gl.tr.opacity, [[0, 70], [3.2, 60, 'e'], [4.2, 0, 'e']]);
    // 15 背景
    { const l = add('shape', '背景'); l.tr.position.v = [0, 0, 0]; const g = Model.newShapeItem('group', { name: '炉膛' }); g.items.push(Model.newShapeItem('rect', { size: [W, H], pos: [W / 2, H / 2] })); g.items.push(Model.newShapeItem('gfill', { gtype: 'radial', start: [960, 700], end: [960, 700 + 1250], c1: [0.13, 0.075, 0.05], c2: [0.012, 0.012, 0.016] })); l.contents.push(g); }
    // 图层顺序（上 → 下）：二维文字与格线在三维组之上，背景在最下
    const order = ['暗角', '辉光', '控制器', '主摄像机', '主光', '炉火光', '冷色轮廓光', '字源', '米字格', '锤', '锤头', '锤柄', '火星', '余烬', '字块', '铁砧', '地面', '锤击场', '热浪', '铁砧轮廓', '锤头轮廓', '背景'];
    C.layers = order.map(n => L[n]);
    // ---------- 节点网络 ----------
    const Gr = C.graph; const N = (type, x, y, p = {}) => { const n = NodeEval.newNode(type, x, y); for (const k in p) n.p[k] = p[k]; Gr.nodes.push(n); return n; };
    const link = (a, ao, b, bi) => Gr.links.push({ id: Model.nid(), from: a.id, fo: ao, to: b.id, ti: bi });
    const nText = N('textOutline', 20, 30, { layer: tx.id, center: true });
    const nEx = N('extrude', 250, 20); this.K(nEx.p.depth, [[3.45, 1.5], [3.7, 10, { out: { s: 30, f: 40 } }], [4.6, DEPTH, 'e']]); this.K(nEx.p.bevel, [[3.45, 0], [3.9, 3, 'e'], [4.8, 11, 'e']]); nEx.p.segs = 3; nEx.p.spacing = 9;
    const nHF = N('fieldLayer', 250, 250, { layer: hf.id });
    const nDef = N('fieldDeform', 500, 20, { mode: 'axis', space: blk.id }); nDef.p.axis.v = [0, 0, 1];
    this.K(nDef.p.amount, [[0, 0, 'h'], [T1 - 0.005, 0], [T1 + 0.04, 16, 'eo'], [T2 - 0.005, 16], [T2 + 0.04, 34, 'eo'], [T3 - 0.005, 34], [T3 + 0.05, 58, 'eo']]);
    const nHeat = N('heat', 760, 20, { space: blk.id, base: 1 });
    this.K(nHeat.p.amount, [[0, 0, 'h'], [T1 - 0.005, 0], [T1 + 0.03, 2.6, 'eo'], [T2 - 0.005, 0.9, 'e'], [T2 + 0.03, 3.2, 'eo'], [T3 - 0.005, 1.2, 'e'], [T3 + 0.03, 4.4, 'eo'], [11.5, 1.4, 'e'], [13.6, 0, 'e']]);
    const nShow = N('display', 1020, 20, { layer: blk.id });
    const nEm = N('emitter', 760, 220, { layer: sp.id, em: 0, space: blk.id });
    const nCol = N('collider', 1020, 220, { layer: sp.id, space: blk.id });
    const nPF = N('particleField', 500, 270, { layer: sp.id }); { const ks = [[0, 0, 'h']]; for (const T of [T1, T2, T3]) ks.push([T - 0.001, 0, 'h'], [T, 2400, 'eo'], [T + 0.16, 0]); this.K(nPF.p.strength, ks); }
    const nNoise = N('fieldLayer', 250, 400, { layer: heatF.id });
    const nPF2 = N('particleField', 500, 420, { layer: emb.id }); nPF2.p.strength.v = 140;
    const nAnv = N('shapePath', 20, 560, { layer: anvShape.id, center: false });
    const nAnvEx = N('extrude', 250, 550); nAnvEx.p.depth.v = 520; nAnvEx.p.bevel.v = 12; nAnvEx.p.segs = 3; nAnvEx.p.spacing = 14;
    const nAnvShow = N('display', 500, 570, { layer: anv.id });
    link(nText, 'geo', nEx, 'geo'); link(nEx, 'geo', nDef, 'geo'); link(nHF, 'field', nDef, 'field'); link(nDef, 'geo', nHeat, 'geo'); link(nHF, 'field', nHeat, 'field'); link(nHeat, 'geo', nShow, 'geo');
    link(nDef, 'geo', nEm, 'geo'); link(nHF, 'field', nEm, 'field'); link(nDef, 'geo', nCol, 'geo'); link(nHF, 'field', nPF, 'field'); link(nNoise, 'field', nPF2, 'field');
    link(nAnv, 'geo', nAnvEx, 'geo'); link(nAnvEx, 'geo', nAnvShow, 'geo');
    const nHead = N('shapePath', 20, 760, { layer: headShape.id, center: true });
    const nHeadEx = N('extrude', 250, 750); nHeadEx.p.depth.v = 168; nHeadEx.p.bevel.v = 14; nHeadEx.p.segs = 3; nHeadEx.p.spacing = 10;
    const nHeadShow = N('display', 500, 770, { layer: head.id });
    link(nHead, 'geo', nHeadEx, 'geo'); link(nHeadEx, 'geo', nHeadShow, 'geo');
    // ---------- 音色图层（配乐与音效） ----------
    const syn = (name, preset, notes, o = {}) => { const l = Model.newLayer('synth', C, name); l.synth.preset = preset; l.synth.notes = notes; if (o.vol !== undefined) l.synth.vol.v = o.vol; if (o.decay) l.synth.decay.v = o.decay; if (o.bright !== undefined) l.synth.bright.v = o.bright; if (o.pitch) l.synth.pitch.v = o.pitch; C.layers.push(l); return l; };
    // 书写音：每一笔起笔处一声（五声音阶）
    const strokeTimes = this.strokeStarts(tx, C);
    const scale = [62, 64, 67, 69, 72, 74, 76, 79];
    syn('书写·清钟', 'bell', strokeTimes.map((t, i) => ({ t: +t.toFixed(3), n: scale[i % scale.length], v: 0.55, d: 1.2 })), { vol: -8, decay: 1.2, bright: 35 });
    syn('炉火低鸣', 'drone', [{ t: 0, n: 38, v: 0.7, d: 6.4 }, { t: 6.0, n: 38, v: 1, d: 5.0 }, { t: 10.8, n: 33, v: 0.85, d: 4.2 }], { vol: -6, bright: 30 });
    syn('成形·大鼓', 'drum', [{ t: 3.5, n: 40, v: 0.8 }, { t: 5.45, n: 36, v: 1.1 }], { vol: -2, decay: 1.4 });
    syn('挥锤风声', 'whoosh', [{ t: T1 - 0.34, n: 60, v: 0.6, d: 0.32 }, { t: T2 - 0.34, n: 60, v: 0.7, d: 0.32 }, { t: T3 - 0.42, n: 60, v: 0.95, d: 0.4 }], { vol: -6, bright: 40 });
    syn('锻锤重击', 'hammer', [{ t: T1, n: 40, v: 0.75 }, { t: T2, n: 40, v: 0.85 }, { t: T3, n: 37, v: 1.2 }], { vol: 0, decay: 1.2, bright: 60 });
    syn('铁砧鸣响', 'anvil', [{ t: 5.45, n: 71, v: 0.4 }, { t: T1, n: 76, v: 0.5 }, { t: T2, n: 76, v: 0.6 }, { t: T3, n: 74, v: 0.9 }], { vol: -4, decay: 1.3, bright: 55 });
    syn('火星噼啪', 'spark', [{ t: T1 + 0.02, n: 60, v: 0.5, d: 0.9 }, { t: T2 + 0.02, n: 60, v: 0.6, d: 0.9 }, { t: T3 + 0.02, n: 60, v: 0.95, d: 1.5 }], { vol: -6, bright: 60 });
    syn('淬火嘶声', 'hiss', [{ t: 10.9, n: 60, v: 0.6, d: 2.8 }], { vol: -9, decay: 2.2, bright: 40 });
    syn('冷却·拨弦', 'pluck', [{ t: 11.3, n: 74, v: 0.5 }, { t: 11.75, n: 69, v: 0.45 }, { t: 12.2, n: 67, v: 0.42 }, { t: 12.65, n: 64, v: 0.4 }, { t: 13.1, n: 62, v: 0.38 }], { vol: -10, decay: 1.6, bright: 35 });
    syn('定型·余音', 'bell', [{ t: 13.7, n: 50, v: 0.7, d: 3 }, { t: 13.72, n: 57, v: 0.45, d: 3 }, { t: 13.74, n: 62, v: 0.3, d: 3 }], { vol: -8, decay: 2.2, bright: 25 });
    P.comps.push(C, grid); P.activeComp = C.id;
    return P;
  },
  // 锤击点（字形居中后的局部坐标）：取中心偏右上处最近的实体点
  strikeLocal(polys, bb) {
    const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2; const P = polys.map(p => p.map(q => [q[0] - cx, q[1] - cy]));
    const regs = Geo2D.regions(P);
    const inside = q => regs.some(r => Geo2D.inside(q, r.outer) && !r.holes.some(h => Geo2D.inside(q, h)));
    const target = [30, -90]; let best = null, bd = 1e18;
    for (let y = -300; y <= 300; y += 8) for (let x = -300; x <= 300; x += 8) { const q = [x, y]; if (!inside(q)) continue; let depthOK = [[16, 0], [-16, 0], [0, 16], [0, -16]].every(d => inside([x + d[0], y + d[1]])); if (!depthOK) continue; const d = (x - target[0]) ** 2 + (y - target[1]) ** 2; if (d < bd) { bd = d; best = q; } }
    return best || [0, 0];
  },
  // 依据书写进度关键帧推算每笔起笔时间
  strokeStarts(tx, comp) {
    const out = [];
    const L = TextL.layout(comp, tx, 0); const list = [];
    for (const c of L.chars) { if (c.space) continue; if (c.g.strokes) c.g.strokes.forEach(s => { const b = DuanFont.brush(s); list.push(b.len + 140); }); else list.push(900); }
    const tot = list.reduce((a, b) => a + b, 0) || 1; let acc = 0;
    const k = tx.text.write.progress.k; const p0 = k[0].v / 100, p1 = k[k.length - 1].v / 100, t0 = k[0].t, t1 = k[k.length - 1].t;
    for (const w of list) { const a = acc / tot; acc += w; const t = a <= p0 ? 0.05 : t0 + (a - p0) / (p1 - p0) * (t1 - t0); out.push(Math.max(0.05, t)); }
    return out;
  },
};
