/* gallery.js — 功能示例库：一个多合成工程，逐项演示形状/文字/程序几何/场/粒子/预合成/蒙版/效果；全部由普通图层、关键帧、表达式与节点构成 */
(function () {
  const AE = globalThis.AE = globalThis.AE || {};
  const U = AE.U, G = AE.G, Model = AE.Model, Nodes = AE.Nodes;
  const Gal = AE.Gallery = {};
  const K = (L, key, list, o) => { const p = L.props[key]; const info = Model.propInfo(L, key); p.k = list.map(it => { const k = Model.defKey(it[0], Array.isArray(it[1]) ? it[1].slice() : (it[1] && typeof it[1] === 'object' ? JSON.parse(JSON.stringify(it[1])) : it[1]), info.spatial); if (it[2] === 'E') { k.ii = 'bezier'; k.oi = 'bezier'; k.ie = { x: 0.33, y: 0 }; k.oe = { x: 0.33, y: 0 }; } else if (it[2] === 'H') k.oi = 'hold'; if (o && o.sm && info.spatial) k.sm = o.sm; return k; }); Model.normalizeProp(p, info); };

  Gal.build = () => {
    const p = Model.newProject(); p.name = '功能示例库'; p.comps = []; const W = 1280, H = 720;
    const mkComp = (name, bg) => { const c = Model.newComp({ name, w: W, h: H, fps: 30, dur: 6, bg: bg || [0.07, 0.08, 0.11] }); c.work = [0, 6]; p.comps.push(c); return c; };
    const mk = (c, type, name, o) => { const L = Model.newLayer(type, c, Object.assign({ name, out: c.dur }, o || {})); c.layers.unshift(L); return L; };
    const caption = (c, txt, y = 56) => { const L = mk(c, 'text', '说明：' + txt.slice(0, 8)); L.text.text = txt; L.props['text.size'].v = Math.max(18, Math.min(30, Math.floor(1120 / txt.length))); L.props['text.fill'].v = [0.82, 0.85, 0.92, 1]; L.props['transform.position'].v = [W / 2, y, 0]; return L; };
    const shape = (c, name, items, pos) => { const L = mk(c, 'shape', name); const g = Model.addShapeItem(L, 'group', null, { name: '形状组' }); for (const [type, params, st] of items) Model.addShapeItem(L, type, g, { index: g.items.length, params, statics: st }); L.props['transform.position'].v = [pos[0], pos[1], 0]; return L; };
    const item = (L, type) => L.shape.items[0].items.find(i => i.type === type);

    // ================= 1 形状与路径 =================
    { const c = mkComp('1 形状与路径');
      const tr = shape(c, '修剪路径', [['path', {}], ['stroke', { color: [1, 0.7, 0.3, 1], width: 10 }], ['trim', { start: 0, end: 100 }]], [330, 220]);
      tr.props[`sh.${item(tr, 'path').id}.path`].v = { contours: [{ closed: false, v: [[-220, 70], [-80, -90], [60, 70], [220, -70]], i: [[0, 0], [-60, 0], [-60, 0], [-60, 20]], o: [[40, -60], [60, 0], [60, 0], [0, 0]] }] };
      K(tr, `sh.${item(tr, 'trim').id}.end`, [[0.3, 0], [2.5, 100, 'E'], [4.5, 100], [5.5, 0, 'E']]); item(tr, 'stroke').cap = 'round';
      const rp = shape(c, '重复器（星形）', [['star', { points: 5, outer: 46, inner: 20 }], ['repeater', { copies: 7, position: [0, 0], rotation: 17, scale: [92, 92], opStart: 100, opEnd: 25 }], ['fill', { color: [0.4, 0.8, 1, 1] }]], [940, 220]);
      K(rp, `sh.${item(rp, 'repeater').id}.rotation`, [[0, 6], [3, 34, 'E'], [6, 6, 'E']]); K(rp, `sh.${item(rp, 'repeater').id}.position`, [[0, [70, 0]], [3, [10, 40], 'E'], [6, [70, 0], 'E']]);
      const bl = shape(c, '布尔运算（差集）', [['rect', { size: [150, 150], pos: [-40, 0] }], ['ellipse', { size: [150, 150], pos: [40, 0] }], ['merge', {}, { op: 'diff' }], ['fill', { color: [0.5, 0.9, 0.5, 1] }]], [330, 520]);
      K(bl, `sh.${bl.shape.items[0].items[1].id}.pos`, [[0, [90, 0]], [3, [-10, 30], 'E'], [6, [90, 0], 'E']]);
      const mo = shape(c, '路径形变（含孔洞）', [['path', {}], ['fill', { color: [1, 0.55, 0.3, 1] }]], [940, 520]);
      const sqH = (s, h) => ({ contours: [G.contourFromPts([[-s, -s], [s, -s], [s, s], [-s, s]]), G.contourFromPts([[-h, -h], [-h, h], [h, h], [h, -h]])] });
      const star = (R, r, hole) => { const pts = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 ? r : R; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); } return { contours: [G.contourFromPts(pts), G.contourFromPts([[-hole, -hole], [-hole, hole], [hole, hole], [hole, -hole]])] }; };
      K(mo, `sh.${item(mo, 'path').id}.path`, [[0, sqH(90, 40)], [3, star(120, 50, 22), 'E'], [6, sqH(90, 40), 'E']]);
      const dot = shape(c, '运动路径（空间插值）', [['ellipse', { size: [26, 26] }], ['fill', { color: [1, 1, 1, 1] }]], [0, 0]);
      K(dot, 'transform.position', [[0, [80, 360, 0]], [1.5, [300, 330, 0]], [3, [520, 400, 0]], [4.5, [760, 330, 0]], [6, [1150, 360, 0]]], { sm: 'auto' });
      dot.props['transform.position'].k.forEach((k, i) => { k.ii = 'linear'; k.oi = 'linear'; });
      caption(c, '修剪路径 · 重复器 · 布尔运算 · 路径形变（含孔洞）· 空间贝塞尔运动路径'); }

    // ================= 2 文字动画 =================
    { const c = mkComp('2 文字动画', [0.09, 0.07, 0.1]);
      const T = mk(c, 'text', '多行文字'); T.text.text = '锻造动效\nForge Motion\n字符 · 单词 · 逐行'; T.props['text.size'].v = 96; T.props['text.leading'].v = 1.25; T.props['text.fill'].v = [1, 0.82, 0.55, 1]; T.props['transform.position'].v = [W / 2, 360, 0];
      const a1 = Model.addAnimator(T, { name: '逐字：弹出', basedOn: 'char' }); T.props[`an.${a1}.pos`].v = [0, 120]; T.props[`an.${a1}.scale`].v = [30, 30]; T.props[`an.${a1}.rot`].v = -40; T.props[`an.${a1}.opacity`].v = 0; T.props[`an.${a1}.soft`].v = 30;
      K(T, `an.${a1}.start`, [[0.2, 0], [2.6, 100, 'E']]); T.props[`an.${a1}.end`].v = 100;
      const a2 = Model.addAnimator(T, { name: '逐行：摆动', basedOn: 'line' }); T.props[`an.${a2}.rot`].v = 6; T.props[`an.${a2}.pos`].v = [30, 0]; T.props[`an.${a2}.opacity`].v = 100;
      K(T, `an.${a2}.offset`, [[3, -40], [5.6, 105, 'E']]); T.props[`an.${a2}.start`].v = 0; T.props[`an.${a2}.end`].v = 34; T.props[`an.${a2}.soft`].v = 60;
      caption(c, '中文多行 · 字号/行距/对齐/字距 · 按字/词/行选择范围的动画制作工具（起点/终点/偏移/软边）'); }

    // ================= 3 程序几何与场 =================
    { const c = mkComp('3 程序几何·场·粒子', [0.05, 0.06, 0.09]);
      const T = mk(c, 'text', '源文字'); T.text.text = '火'; T.visible = false; T.props['text.size'].v = 380; T.props['transform.position'].v = [W / 2, 330, 0];
      const N = (t, x, y, d) => Nodes.create(p, t, x, y, d);
      const nSrc = N('src.text', 20, 40, { layer: T.id, center: true }); nSrc.name = '文字源'; const nTess = N('tess', 240, 40); nTess.props.spacing.v = 14; nTess.name = '三角网格化';
      const nPin = N('pin', 460, 40); nPin.name = '图钉变形'; nPin.props.radius.v = 90; const nExt = N('extrude', 680, 40); nExt.props.depth.v = 90; nExt.props.bevel.v = 6; nExt.name = '挤出';
      const nTw = N('twist', 900, 40, { axis: 'y' }); nTw.name = '扭转'; const nOut = N('output', 1120, 40); nOut.name = '显示：火';
      Nodes.link(p, nTess, 'in', nSrc); Nodes.link(p, nPin, 'in', nTess); Nodes.link(p, nExt, 'in', nPin); Nodes.link(p, nTw, 'in', nExt); Nodes.link(p, nOut, 'in', nTw);
      for (const [x, y] of [[-170, -170], [170, -170], [-170, 170], [170, 170]]) Nodes.addPin(nPin, [x, y]); const pm = Nodes.addPin(nPin, [0, 60]);
      K(nPin, `pin.${pm}.pos`, [[0, [0, 0]], [1.5, [-60, 90], 'E'], [3, [60, -50], 'E'], [4.5, [0, 70], 'E'], [6, [0, 0], 'E']]); K(nPin, `pin.${pm}.rot`, [[0, 0], [3, 25, 'E'], [6, 0, 'E']]); K(nPin, `pin.${pm}.scale`, [[0, 100], [3, 140, 'E'], [6, 100, 'E']]);
      K(nTw, 'angle', [[0, 0], [3, 80, 'E'], [6, 0, 'E']]);
      const nSw = N('field.swirl', 20, 300); nSw.name = '旋涡场'; nSw.props.pos.v = [W / 2, 330, 40]; nSw.props.radius.v = 520; nSw.props.strength.v = 1; K(nSw, 'pos', [[0, [W / 2 - 250, 330, 40]], [3, [W / 2 + 250, 330, 40], 'E'], [6, [W / 2 - 250, 330, 40], 'E']], { sm: 'lin' });
      const nNz = N('field.noise', 20, 480); nNz.name = '噪声场'; nNz.props.radius.v = 0; nNz.props.scale.v = 160; nNz.props.strength.v = 0.7; const nMix = N('field.mix', 260, 400, { op: 'add' }); nMix.name = '场混合'; Nodes.link(p, nMix, 'a', nSw); Nodes.link(p, nMix, 'b', nNz);
      const nEm = N('emitter', 1340, 40, { part: 'all', space: null }); nEm.name = '发射源'; Nodes.link(p, nEm, 'in', nOut);
      const geo = mk(c, 'geo', '火 · 三维实体'); geo.geo.node = nOut.id; geo.props['transform.position'].v = [W / 2, 330, 0]; geo.props['mat.base'].v = [1, 0.75, 0.45, 1]; geo.props['mat.metal'].v = 0.9; geo.props['mat.rough'].v = 0.32;
      K(geo, 'transform.rotY', [[0, -25], [3, 25, 'E'], [6, -25, 'E']]); nEm.data.space = geo.id;
      const dField = N('field.falloff', 260, 580); dField.name = '凹陷场（顶点变形）'; dField.props.radius.v = 150; dField.props.power.v = 1.6; dField.props.strength.v = -26; dField.props.pos.v = [W / 2, 300, -10]; K(dField, 'pos', [[0, [W / 2 - 100, 260, -10]], [3, [W / 2 + 100, 380, -10], 'E'], [6, [W / 2 - 100, 260, -10], 'E']], { sm: 'lin' });
      const nDef = N('fielddeform', 900, 300, { mode: 'normal' }); nDef.name = '场变形'; nDef.props.strength.v = 1; nDef.data.space = geo.id; Nodes.link(p, nDef, 'in', nExt); Nodes.link(p, nDef, 'field', dField); Nodes.link(p, nTw, 'in', nDef);
      const ps = mk(c, 'particles', '场驱动粒子'); ps.props['transform.position'].v = [0, 0, 0]; ps.ps.seed = 5; ps.ps.max = 2500; ps.ps.blend = 'add';
      const em = Model.addEmitter(ps, { name: '实体表面', speed: 60, spread: 70, rate: 90 }); ps.ps.emitters[0].kind = 'node'; ps.ps.emitters[0].node = nEm.id;
      Model.addForce(ps, 'field', { node: nMix.id, strength: 700 }); ps.props['ps.gravity'].v = [0, -80, 0]; ps.props['ps.life'].v = 2.6; ps.props['ps.sizeStart'].v = 4.5; ps.props['ps.sizeEnd'].v = 1; ps.props['ps.drag'].v = 0.5; ps.props['ps.trailLen'].v = 10; ps.props['ps.trailW'].v = 2.2;
      ps.props['ps.colorStart'].v = [1, 0.9, 0.5, 1]; ps.props['ps.colorEnd'].v = [1, 0.3, 0.1, 1];
      const key = mk(c, 'light', '主光'); key.props['transform.position'].v = [W / 2 - 500, 80, -800]; key.props['light.target'].v = [W / 2, 330, 0]; key.props['light.intensity'].v = 3.2;
      const cam = mk(c, 'camera', '摄像机'); cam.props['transform.position'].v = [W / 2, 330, -1150]; cam.props['cam.target'].v = [W / 2, 330, 0]; cam.props['cam.fov'].v = 32;
      c.layers.sort((a, b) => ['摄像机', '主光', '场驱动粒子', '火 · 三维实体', '源文字'].indexOf(a.name) - ['摄像机', '主光', '场驱动粒子', '火 · 三维实体', '源文字'].indexOf(b.name));
      caption(c, '节点：文字→网格→图钉→挤出→场变形→扭转 · 一份几何同时显示/发射 · 旋涡+噪声场驱动粒子', 40); }

    // ================= 4 预合成·重映射·运动模糊 =================
    const inner = (() => { const c = mkComp('4a 被引用的合成（旋转的杆）', [0.12, 0.1, 0.16]); c.w = 400; c.h = 400; c.dur = 3; c.work = [0, 3];
      const bar = shape(c, '杆', [['rect', { size: [300, 40] }], ['fill', { color: [1, 0.6, 0.25, 1] }]], [200, 200]); K(bar, 'transform.rotation', [[0, 0], [3, 360]]); bar.props['transform.rotation'].k.forEach(k => { k.ii = 'linear'; k.oi = 'linear'; });
      const hub = shape(c, '轴', [['ellipse', { size: [60, 60] }], ['fill', { color: [1, 1, 1, 1] }]], [200, 200]); hub.out = 3; bar.out = 3; return c; })();
    { const c = mkComp('4 预合成·重映射·运动模糊'); c.mb = { on: true, angle: 270, phase: -135, samples: 12 };
      const mkRef = (name, x, setup) => { const L = mk(c, 'precomp', name, { comp: inner.id }); L.props['transform.anchor'].v = [200, 200, 0]; L.props['transform.position'].v = [x, 380, 0]; L.props['transform.scale'].v = [60, 60, 100]; L.mb = true; setup && setup(L); return L; };
      mkRef('引用 A · 正常', 180); mkRef('引用 B · 2 倍速', 430, L => { L.stretch = 200; }); mkRef('引用 C · 倒放', 680, L => { L.stretch = -100; });
      mkRef('引用 D · 时间重映射（定格）', 930, L => { L.remap = { on: true }; L.props['remap.t'].k = [Model.defKey(0, 0), Model.defKey(1.5, 1.5), Model.defKey(2, 1.5), Model.defKey(4, 3)]; L.props['remap.t'].k[1].oi = 'hold'; L.props['remap.t'].k[2].oi = 'linear'; });
      mkRef('引用 E · 起始时间 +1.5s', 1130, L => { L.start = 1.5; L.props['transform.scale'].v = [45, 45, 100]; });
      const fast = shape(c, '快速移动（运动模糊）', [['rect', { size: [70, 70] }], ['fill', { color: [0.4, 0.85, 1, 1] }]], [0, 0]); fast.mb = true; K(fast, 'transform.position', [[0, [100, 150, 0]], [1, [1180, 150, 0]], [2, [100, 150, 0]], [3, [1180, 150, 0]], [4, [100, 150, 0]], [5, [1180, 150, 0]], [6, [100, 150, 0]]], { sm: 'lin' }); K(fast, 'transform.rotation', [[0, 0], [6, 720]]);
      const still = shape(c, '静止参照（保持清晰）', [['rect', { size: [70, 70] }], ['fill', { color: [1, 0.9, 0.4, 1] }]], [640, 590]); still.mb = true;
      caption(c, '同一合成多次引用：各自起始时间/变换/重映射 · 变速 · 倒放 · 定格 · 运动模糊按快门区间取样', 40); }

    // ================= 5 蒙版·遮罩·效果·混合 =================
    { const c = mkComp('5 蒙版·遮罩·效果·混合');
      const base = shape(c, '蒙版演示', [['rect', { size: [360, 220] }], ['fill', { color: [1, 0.55, 0.3, 1] }]], [220, 230]);
      const mkMask = (L, shp, o) => Model.addMask(L, shp, o); const m1 = mkMask(base, G.ellipseShape(260, 160, 0, 0), { mode: 'add' });
      K(base, `mk.${m1}.path`, [[0, G.ellipseShape(120, 80, 0, -60)], [3, G.ellipseShape(300, 190, 40, 10), 'E'], [6, G.ellipseShape(120, 80, 0, -60), 'E']]); K(base, `mk.${m1}.feather`, [[0, 4], [3, 50, 'E'], [6, 4, 'E']]);
      const mat = shape(c, '遮罩层（亮度）', [['rect', { size: [420, 260] }], ['fill', { color: [1, 1, 1, 1] }]], [680, 230]); mat.visible = false;
      const gradient = shape(c, '亮度遮罩源', [['rect', { size: [420, 260] }], ['fill', { color: [1, 1, 1, 1] }]], [680, 230]); item(gradient, 'fill').gradient = { type: 'linear', p0: [-210, 0], p1: [210, 0], stops: [[0, [0, 0, 0, 1]], [1, [1, 1, 1, 1]]] }; K(gradient, 'transform.rotation', [[0, 0], [6, 360]]);
      const img = shape(c, '被遮罩内容', [['star', { points: 8, outer: 150, inner: 80 }], ['fill', { color: [0.5, 0.9, 1, 1] }]], [680, 230]); img.matte = { mode: 'luma', layer: gradient.id, inv: false }; mat.out = 0.1;
      c.layers = c.layers.filter(l => l !== mat);
      const fx = shape(c, '效果：发光+投影', [['ellipse', { size: [120, 120] }], ['fill', { color: [1, 0.9, 0.5, 1] }]], [1060, 230]); Model.addEffect(fx, 'shadow', { color: [0, 0, 0, 1], opacity: 80, direction: 135, distance: 40, softness: 18 }); const gf = Model.addEffect(fx, 'glow', { threshold: 40, radius: 60, intensity: 1.4, tint: [1, 0.6, 0.2, 1] }); K(fx, `fx.${gf}.radius`, [[0, 10], [3, 90, 'E'], [6, 10, 'E']]);
      const modes = ['normal', 'add', 'screen', 'multiply', 'overlay']; const names = ['正常', '相加', '滤色', '正片叠底', '叠加'];
      const under = shape(c, '底色条', [['rect', { size: [1100, 150] }], ['fill', { color: [0.55, 0.45, 0.3, 1] }]], [W / 2, 560]); item(under, 'fill').gradient = { type: 'linear', p0: [-550, 0], p1: [550, 0], stops: [[0, [0.15, 0.2, 0.5, 1]], [0.5, [0.8, 0.5, 0.3, 1]], [1, [0.2, 0.7, 0.4, 1]]] };
      modes.forEach((m, i) => { const L = shape(c, '混合：' + names[i], [['rect', { size: [150, 150] }], ['fill', { color: [0.9, 0.55, 0.3, 0.8] }]], [190 + i * 225, 560]); L.blend = m; });
      const adj = mk(c, 'adjust', '调整层：色相'); Model.addEffect(adj, 'hsl', { hue: 0, sat: 10, light: 0 }); const hs = adj.effects[0]; K(adj, `fx.${hs.id}.hue`, [[0, 0], [6, 180]]); adj.props['transform.opacity'].v = 60; adj.in = 3; adj.out = 6;
      c.layers.sort((a, b) => (a.type === 'adjust' ? -1 : 0) - (b.type === 'adjust' ? -1 : 0));
      caption(c, '蒙版（羽化/路径动画）· 轨道遮罩（亮度）· 发光/投影超出边界 · 五种混合模式 · 调整层（3 秒后生效）', 40); }

    // ================= 6 三维：材质 · 灯光 · 阴影 · 景深 =================
    { const c = mkComp('6 三维·材质·灯光·景深', [0.04, 0.045, 0.07]);
      const N = (t, x, y, d) => Nodes.create(p, t, x, y, d);
      const mkSolid = (name, prim, setup, x, y) => { const a = N(prim, x, y); setup(a); const t = N('tess', x + 200, y); t.props.spacing.v = 12; Nodes.link(p, t, 'in', a); return t; };
      const nFloor = N('prim.rect', 20, 700); nFloor.props.size.v = [3000, 3000]; nFloor.name = '地面轮廓'; const nFx = N('extrude', 240, 700); nFx.props.depth.v = 30; nFx.props.bevel.v = 0; nFx.props.bevelSeg.v = 0; nFx.props.spacing.v = 400; Nodes.link(p, nFx, 'in', nFloor); const nFo = N('output', 460, 700); Nodes.link(p, nFo, 'in', nFx); nFo.name = '显示：地面';
      const nStar = N('prim.star', 20, 400); nStar.props.points.v = 8; nStar.props.outer.v = 120; nStar.props.inner.v = 84; nStar.name = '八角星'; const nSt = N('tess', 240, 400); nSt.props.spacing.v = 12; Nodes.link(p, nSt, 'in', nStar); const nSx = N('extrude', 460, 400); nSx.props.depth.v = 70; nSx.props.bevel.v = 26; nSx.props.bevelSeg.v = 6; nSx.name = '星体挤出'; Nodes.link(p, nSx, 'in', nSt); const nSo = N('output', 680, 400); Nodes.link(p, nSo, 'in', nSx); nSo.name = '显示：星体';
      const FY = 560, FZ = 300;
      const floor = mk(c, 'geo', '地面'); floor.geo.node = nFo.id; floor.geo.cast = false; floor.props['transform.rotX'].v = -90; floor.props['transform.position'].v = [W / 2, FY, FZ]; floor.props['mat.base'].v = [0.3, 0.32, 0.38, 1]; floor.props['mat.metal'].v = 0.25; floor.props['mat.rough'].v = 0.5;
      const mats = [['粗糙金属', [0.95, 0.72, 0.3, 1], 1, 0.5], ['光滑镜面', [0.9, 0.92, 0.97, 1], 1, 0.06], ['光泽塑料', [0.85, 0.12, 0.12, 1], 0, 0.1], ['自发光', [0.2, 0.6, 0.9, 1], 0, 0.4]];
      const stars = mats.map((m, i) => { const L = mk(c, 'geo', '星 · ' + m[0]); L.geo.node = nSo.id; L.props['transform.rotX'].v = -90; L.props['transform.anchor'].v = [0, 0, 70]; L.props['transform.position'].v = [260 + i * 250, FY, FZ + (i % 2 ? 40 : -40)]; L.props['mat.base'].v = m[1]; L.props['mat.metal'].v = m[2]; L.props['mat.rough'].v = m[3]; return L; });
      stars[3].props['mat.emit'].v = [0.2, 0.7, 1, 1]; K(stars[3], 'mat.emitI', [[0, 0.2], [2, 3.2, 'E'], [4, 0.2, 'E'], [6, 0.2]]); K(stars[0], 'transform.rotY', [[0, 0], [6, 360]]); stars[0].props['transform.rotY'].k.forEach(k => { k.ii = 'linear'; k.oi = 'linear'; });
      const glass = mk(c, 'geo', '星 · 半透明玻璃'); glass.geo.node = nSo.id; glass.props['transform.rotX'].v = -90; glass.props['transform.anchor'].v = [0, 0, 70]; glass.props['transform.position'].v = [760, FY, FZ - 190]; glass.props['transform.scale'].v = [70, 70, 70]; glass.props['mat.base'].v = [0.7, 0.92, 1, 1]; glass.props['mat.metal'].v = 0; glass.props['mat.rough'].v = 0.05; glass.props['mat.opacity'].v = 0.4;
      const key = mk(c, 'light', '主光（平行光 · 投影）'); key.props['transform.position'].v = [200, -500, -900]; key.props['light.target'].v = [W / 2, FY, FZ]; key.props['light.intensity'].v = 2.6; key.props['light.color'].v = [1, 0.95, 0.88, 1];
      const pt = mk(c, 'light', '移动点光源（青）', { lightType: 'point' }); pt.light.type = 'point'; pt.props['light.color'].v = [0.35, 0.8, 1, 1]; pt.props['light.radius'].v = 900; pt.props['light.intensity'].v = 3; K(pt, 'transform.position', [[0, [140, 330, FZ - 140]], [3, [1140, 330, FZ - 140], 'E'], [6, [140, 330, FZ - 140], 'E']], { sm: 'lin' });
      const cam = mk(c, 'camera', '摄像机（对焦转移）'); cam.cam.dof = true; cam.props['cam.fov'].v = 28; cam.props['cam.aperture'].v = 34; cam.props['cam.focus'].x = 'length(thisLayer.transform.position, thisLayer.cameraOption.pointOfInterest)';
      K(cam, 'transform.position', [[0, [250, 120, -1350]], [3, [W / 2, 90, -1450], 'E'], [6, [1030, 120, -1350], 'E']], { sm: 'lin' }); K(cam, 'cam.target', [[0, [260, 500, FZ - 40]], [3, [W / 2, 500, FZ]], [6, [1010, 500, FZ + 40], 'E']], { sm: 'lin' });
      cam.props['cam.target'].k.forEach(k => { k.ii = 'linear'; k.oi = 'linear'; });
      c.layers.sort((a, b) => ['摄像机（对焦转移）', '主光（平行光 · 投影）', '移动点光源（青）'].indexOf(b.name) - ['摄像机（对焦转移）', '主光（平行光 · 投影）', '移动点光源（青）'].indexOf(a.name));
      caption(c, '金属度/粗糙度/发光/半透明 · 平行光阴影 · 移动点光源 · 景深：对焦距离随目标点转移', 40); }

    // ================= 7 粒子 · 碰撞 · 曲线发射 =================
    { const c = mkComp('7 粒子·碰撞·曲线发射', [0.05, 0.05, 0.08]);
      const N = (t, x, y, d) => Nodes.create(p, t, x, y, d);
      const nPl = N('prim.rect', 20, 1000); nPl.props.size.v = [760, 240]; nPl.props.round.v = 20; nPl.name = '斜板轮廓'; const nPx = N('extrude', 240, 1000); nPx.props.depth.v = 40; nPx.props.bevel.v = 8; nPx.props.bevelSeg.v = 2; nPx.props.spacing.v = 60; Nodes.link(p, nPx, 'in', nPl); const nPo = N('output', 460, 1000); Nodes.link(p, nPo, 'in', nPx); nPo.name = '显示：斜板';
      const plate = mk(c, 'geo', '斜板（运动碰撞体）'); plate.geo.node = nPo.id; plate.props['transform.rotX'].v = -90; plate.props['transform.anchor'].v = [0, 0, 40]; plate.props['transform.position'].v = [W / 2, 560, 300]; plate.props['mat.base'].v = [0.5, 0.55, 0.65, 1]; plate.props['mat.metal'].v = 0.6; plate.props['mat.rough'].v = 0.35;
      K(plate, 'transform.rotation', [[0, -16], [3, 16, 'E'], [6, -16, 'E']]); K(plate, 'transform.position', [[0, [W / 2, 560, 300]], [1.5, [W / 2, 520, 300], 'E'], [3, [W / 2, 560, 300], 'E'], [4.5, [W / 2, 520, 300], 'E'], [6, [W / 2, 560, 300], 'E']], { sm: 'lin' });
      const ring = mk(c, 'shape', '发射曲线（形状路径）'); ring.is3D = true; { const g = Model.addShapeItem(ring, 'group', null, { name: '环' }); Model.addShapeItem(ring, 'ellipse', g, { index: 0, params: { size: [260, 120] } }); const st = Model.addShapeItem(ring, 'stroke', g, { index: 1 }); ring.props[`sh.${st.id}.width`].v = 3; ring.props[`sh.${st.id}.color`].v = [0.5, 0.9, 1, 0.6]; }
      ring.props['transform.position'].v = [W / 2, 150, 300]; K(ring, 'transform.position', [[0, [W / 2 - 220, 150, 300]], [3, [W / 2 + 220, 150, 300], 'E'], [6, [W / 2 - 220, 150, 300], 'E']], { sm: 'lin' }); K(ring, 'transform.scale', [[0, [100, 100, 100]], [1.5, [170, 100, 100], 'E'], [3, [100, 100, 100], 'E'], [4.5, [170, 100, 100], 'E'], [6, [100, 100, 100], 'E']]);
      const ps = mk(c, 'particles', '碰撞粒子'); ps.props['transform.position'].v = [0, 0, 0]; ps.ps.seed = 21; ps.ps.max = 2600; ps.ps.blend = 'add';
      const em = Model.addEmitter(ps, { name: '曲线发射', speed: 90, spread: 40, rate: 160 }); ps.ps.emitters[0].kind = 'curve'; ps.ps.emitters[0].layer = ring.id;
      Model.addCollider(ps, { kind: 'layer', layer: plate.id, name: '斜板' });
      ps.props['ps.gravity'].v = [0, 820, 0]; ps.props['ps.life'].v = 3.2; ps.props['ps.lifeVar'].v = 30; ps.props['ps.drag'].v = 0.1; ps.props['ps.bounce'].v = 0.62; ps.props['ps.friction'].v = 0.2; ps.props['ps.sizeStart'].v = 6.5; ps.props['ps.sizeEnd'].v = 3; ps.props['ps.colorStart'].v = [0.6, 0.95, 1, 1]; ps.props['ps.colorEnd'].v = [0.2, 0.4, 1, 1]; ps.props['ps.hitColor'].v = [1, 0.9, 0.4, 1]; ps.props['ps.hitLife'].v = 0.7; ps.props['ps.subRate'].v = 2; ps.props['ps.trailLen'].v = 10; ps.props['ps.trailW'].v = 3; ps.props['ps.alphaEnd'].v = 0.1;
      const key = mk(c, 'light', '主光'); key.props['transform.position'].v = [W / 2 - 400, -300, -700]; key.props['light.target'].v = [W / 2, 560, 300]; key.props['light.intensity'].v = 3;
      const cam = mk(c, 'camera', '摄像机'); cam.props['transform.position'].v = [W / 2, 250, -1250]; cam.props['cam.target'].v = [W / 2, 430, 300]; cam.props['cam.fov'].v = 30;
      c.layers.sort((a, b) => ['摄像机', '主光', '碰撞粒子', '斜板（运动碰撞体）', '发射曲线（形状路径）'].indexOf(a.name) - ['摄像机', '主光', '碰撞粒子', '斜板（运动碰撞体）', '发射曲线（形状路径）'].indexOf(b.name));
      caption(c, '曲线（形状路径）发射 · 与运动/倾斜的实体碰撞：按当前表面/法线/相对运动反弹摩擦 · 碰撞变色与次级发射 · 拖尾', 40); }

    p.active = p.comps[0].id; p.gallery = true; return p;
  };
})();
