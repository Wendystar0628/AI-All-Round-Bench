/* 15 秒默认示例工程「锻字」：全部由普通的图层、节点、关键帧、表达式、材质与模拟设置生成 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, A = FM.A, N = FM.N;
  const D = FM.Demo = {};

  D.T = { write: 3.6, block: 5.0, hits: [7.2, 8.6, 10.0], cool: 11.6, settle: 13.8, end: 15 };

  function K(prop, t, v, ease, inH, outH) {
    const k = M.key(t, v);
    if (ease === 'ease') A.easeInOut(k);
    else if (ease === 'hold') A.holdKey(k);
    if (inH) k.in = inH;
    if (outH) k.out = outH;
    prop.keys.push(k); prop.animated = true;
    return k;
  }
  const EASE = { type: 'bezier', x: 1 / 3, y: 0 };
  const FAST_IN = { type: 'bezier', x: 0.3, y: 0.04 };   // 加速（锤击）
  const HARD_IN = { type: 'bezier', x: 0.2, y: 0.12 };
  const OUT_EASE = { type: 'bezier', x: 0.25, y: 0.7 };  // 收势

  D.build = function () {
    const T = D.T, H = T.hits;
    const proj = M.project();
    proj.name = '锻字';
    const comp = proj.comps[0];
    proj.activeCompId = comp.id;
    comp.name = '锻字';
    comp.width = 1920; comp.height = 1080; comp.fps = 30; comp.duration = T.end;
    comp.workStart = 0; comp.workEnd = T.end;
    comp.bgColor = [0.02, 0.022, 0.03, 1];
    comp.motionBlur = { enabled: true, shutterAngle: 180, shutterPhase: -90, samples: 8 };
    comp.view = { zoom: 0.5, panX: 0, panY: 0 };
    const L = (type, name) => { const l = M.layer(type, name); comp.layers.push(l); return l; };
    const C = (l, x, y, z) => { l.transform.position.value = [x, y, z || 0]; return l; };
    const CX = 960, CY = 560, DEPTH = 130;

    // ---------------- 场 ----------------
    const fNoise = M.field('noise', '热浪'), fShock = M.field('falloff', '冲击'), fVortex = M.field('vortex', '旋涡');
    fNoise.position.value = [CX, CY, -DEPTH]; fNoise.radius.value = 900; fNoise.frequency.value = 0.0055; fNoise.octaves.value = 2; fNoise.seed.value = 3;
    K(fNoise.evolution, 0, 0, 'linear'); K(fNoise.evolution, T.end, 46, 'linear');
    K(fNoise.strength, 0, 0); K(fNoise.strength, T.write, 0); K(fNoise.strength, 5.6, 5, 'ease'); K(fNoise.strength, 6.8, 7, 'ease');
    K(fNoise.strength, H[0], 12, 'ease'); K(fNoise.strength, H[2] + 0.6, 9, 'ease'); K(fNoise.strength, T.cool, 5, 'ease'); K(fNoise.strength, 12.8, 0, 'ease');
    fShock.position.value = [CX, CY, -DEPTH]; fShock.radius.value = 210; fShock.direction.value = [0, 0, 1];
    K(fShock.strength, 0, 0);
    H.forEach((t) => { K(fShock.strength, t - 0.04, 0); K(fShock.strength, t, 10, 'linear'); K(fShock.strength, t + 0.28, 0, 'ease'); });
    fVortex.position.value = [CX, CY, -DEPTH - 60]; fVortex.radius.value = 520; fVortex.axis.value = [0, 0, -1]; fVortex.pull.value = 0.25;
    K(fVortex.strength, 0, 0); K(fVortex.strength, T.write, 0); K(fVortex.strength, 6.6, 30, 'ease'); K(fVortex.strength, H[2], 55, 'ease'); K(fVortex.strength, T.cool, 20, 'ease'); K(fVortex.strength, 13.0, 0, 'ease');
    comp.fields.push(fNoise, fShock, fVortex);

    // ---------------- 节点 ----------------
    const G = comp.nodeGraph;
    const nText = N.create(comp, 'text', 40, 80, '文字');
    nText.params.content.value = '火'; nText.params.font.value = 'Microsoft YaHei'; nText.params.weight.value = 700; nText.params.size.value = 600;
    const nExt = N.create(comp, 'extrude', 300, 80, '挤出');
    nExt.params.bevel.value = 14; nExt.params.bevelSegments.value = 3; nExt.params.maxEdge.value = 26;
    K(nExt.params.depth, 0, 0); K(nExt.params.depth, T.write, 0); K(nExt.params.depth, T.block, DEPTH, 'ease', { type: 'bezier', x: 0.2, y: 0.25 }, { type: 'bezier', x: 0.25, y: 0.6 });
    const nFNoise = N.create(comp, 'field', 300, 330, '场：热浪'); nFNoise.params.fieldId.value = fNoise.id;
    const nFShock = N.create(comp, 'field', 300, 470, '场：冲击'); nFShock.params.fieldId.value = fShock.id;
    const nFDef = N.create(comp, 'fieldDeform', 560, 80, '场变形');
    const nPin = N.create(comp, 'pin', 820, 80, '图钉');
    nPin.params.snap.value = true;
    const pinPos = [[-140, -52], [128, 152], [8, -22]], pinDent = [22, 26, 32];
    pinPos.forEach((pp, i) => {
      const pin = N.pin('图钉 ' + (i + 1));
      const z0 = -DEPTH, t = H[i], dn = pinDent[i];
      K(pin.position, t - 1.0, [pp[0], pp[1], z0], 'ease');
      K(pin.position, t - 0.03, [pp[0], pp[1], z0], 'ease', EASE, FAST_IN);
      K(pin.position, t, [pp[0], pp[1], z0 + dn], 'linear', HARD_IN, OUT_EASE);
      K(pin.position, t + 0.14, [pp[0], pp[1], z0 + dn * 0.5], 'ease');
      K(pin.position, t + 0.45, [pp[0], pp[1], z0 + dn * 0.62], 'ease');
      pin.radius.value = 135; pin.bulge.value = 0.3; pin.strength.value = 1;
      nPin.params.pins.value.push(pin);
    });
    N.connect(comp, nText, 'out', nExt, 'in');
    N.connect(comp, nFNoise, 'out', nFDef, 'field'); N.connect(comp, nFShock, 'out', nFDef, 'field2');
    N.connect(comp, nExt, 'out', nFDef, 'in');
    N.connect(comp, nFDef, 'out', nPin, 'in');

    // 铁砧：侧面轮廓挤出后立起来
    const nAnvilPath = N.create(comp, 'path', 40, 640, '铁砧轮廓');
    const prof = [[380, 0], [-380, 0], [-640, -58], [-400, -150], [-200, -190], [-170, -300], [-330, -380], [-360, -440], [360, -440], [330, -380], [170, -300], [200, -190], [420, -150]];
    nAnvilPath.params.path = M.prop({ contours: [{ closed: true, nodes: prof.map((p) => ({ p: p, i: [0, 0], o: [0, 0] })) }] });
    nAnvilPath.params.shape.value = 'custom';
    const nAnvilExt = N.create(comp, 'extrude', 300, 640, '铁砧挤出');
    nAnvilExt.params.depth.value = 660; nAnvilExt.params.bevel.value = 14; nAnvilExt.params.bevelSegments.value = 2;
    const nAnvilXf = N.create(comp, 'transform', 560, 640, '铁砧摆放');
    nAnvilXf.params.rotation.value = [-90, 0, 90]; nAnvilXf.params.position.value = [CX - 330, CY + 20, 0];
    N.connect(comp, nAnvilPath, 'out', nAnvilExt, 'in'); N.connect(comp, nAnvilExt, 'out', nAnvilXf, 'in');
    // 砧座
    const nBase = N.create(comp, 'solid', 40, 860, '砧座');
    nBase.params.shape.value = 'cylinder'; nBase.params.size.value = [1300, 150, 1300]; nBase.params.segments.value = 48;
    const nBaseXf = N.create(comp, 'transform', 300, 860, '砧座摆放');
    nBaseXf.params.position.value = [CX, CY + 20, 440 + 75];
    N.connect(comp, nBase, 'out', nBaseXf, 'in');
    // 锤
    const nHead = N.create(comp, 'solid', 40, 1080, '锤头');
    nHead.params.size.value = [300, 170, 170]; nHead.params.bevel.value = 18; nHead.params.segments.value = 32;
    const nHandle = N.create(comp, 'solid', 40, 1260, '锤柄');
    nHandle.params.shape.value = 'cylinder'; nHandle.params.size.value = [42, 700, 42]; nHandle.params.segments.value = 20;
    const nHandleXf = N.create(comp, 'transform', 300, 1260, '锤柄摆放');
    nHandleXf.params.rotation.value = [90, 0, 0]; nHandleXf.params.position.value = [0, -435, 0];
    N.connect(comp, nHandle, 'out', nHandleXf, 'in');

    // ---------------- 图层（自上而下） ----------------
    const adj = L('adjust', '调色');
    adj.effects.push(M.effect('glow')); adj.effects.push(M.effect('vignette')); adj.effects.push(M.effect('hsl'));
    adj.effects[0].params.threshold.value = 0.95; adj.effects[0].params.radius.value = 38; adj.effects[0].params.intensity.value = 0.85; adj.effects[0].params.color.value = [1, 0.78, 0.5, 1];
    adj.effects[1].params.amount.value = 0.55; adj.effects[1].params.radius.value = 0.5; adj.effects[1].params.feather.value = 0.65;
    adj.effects[2].params.saturation.value = 108;

    const cam = L('camera', '摄像机');
    cam.transform.position.spatial = true; cam.transform.target.spatial = true;
    cam.fov.value = 40; cam.aperture.value = 0;
    const camPos = cam.transform.position, camTgt = cam.transform.target;
    K(camPos, 0, [CX, 400, 1450], 'ease'); K(camPos, T.write, [CX, 372, 1330], 'ease');
    K(camPos, 6.5, [640, 70, 1240], 'ease'); K(camPos, H[0] - 0.3, [700, 120, 860], 'ease');
    K(camPos, H[1], [1210, 150, 800], 'ease'); K(camPos, H[2], [720, 110, 760], 'ease');
    K(camPos, T.cool, [800, 150, 980], 'ease'); K(camPos, T.settle, [CX, 250, 1400], 'ease'); K(camPos, T.end, [CX, 250, 1400], 'linear');
    K(camTgt, 0, [CX, CY, 0], 'ease'); K(camTgt, T.write, [CX, CY, -30], 'ease'); K(camTgt, 6.5, [CX, CY - 10, -70], 'ease');
    K(camTgt, H[2], [CX, CY - 10, -70], 'ease'); K(camTgt, T.settle, [CX, CY, -45], 'ease'); K(camTgt, T.end, [CX, CY, -45], 'linear');
    K(cam.aperture, 0, 0); K(cam.aperture, T.write, 0); K(cam.aperture, 5.6, 0.22, 'ease'); K(cam.aperture, H[0], 0.5, 'ease'); K(cam.aperture, H[2] + 0.5, 0.5); K(cam.aperture, T.cool + 0.6, 0.28, 'ease'); K(cam.aperture, T.settle, 0.12, 'ease');
    cam.focusDistance.expression = 'length(thisComp.layer("摄像机").transform.position - thisComp.layer("摄像机").transform.target)';
    camPos.expression = 'value + wiggle(15, thisComp.layer("控制器").effect("震动")("slider"))';

    const rim = L('light', '轮廓光');
    rim.light.type = 'directional'; rim.light.color.value = [0.42, 0.58, 1.0]; rim.light.intensity.value = 55; rim.light.castShadow = false;
    rim.direction.value = [0.55, 0.45, 0.4];
    const key = L('light', '主光');
    key.light.type = 'point'; key.light.color.value = [1.0, 0.8, 0.58]; key.light.castShadow = true;
    C(key, 560, 240, -980);
    key.light.intensity.expression = '85 + thisComp.layer("控制器").effect("闪光")("slider") * 2.4';
    K(key.light.color, 0, [1.0, 0.8, 0.58], 'ease'); K(key.light.color, T.write, [1.0, 0.72, 0.45], 'ease'); K(key.light.color, T.cool, [1.0, 0.74, 0.5], 'ease'); K(key.light.color, T.settle, [0.86, 0.9, 1.0], 'ease');

    const parts = L('particles', '火星');
    const P = parts.particles;
    P.maxParticles = 7000;
    const nEmit = N.create(comp, 'emit', 1090, 60, '发射：迸溅'), nEmit2 = N.create(comp, 'emit', 1090, 200, '发射：余烬'), nColl = N.create(comp, 'collide', 1090, 340, '碰撞：字块');
    nEmit.params.layerId.value = parts.id; nEmit2.params.layerId.value = parts.id; nColl.params.layerId.value = parts.id;
    N.connect(comp, nPin, 'out', nEmit, 'in'); N.connect(comp, nPin, 'out', nEmit2, 'in'); N.connect(comp, nPin, 'out', nColl, 'in');
    const em0 = P.emitters[0];
    em0.name = '迸溅'; em0.source.type = 'geo'; em0.source.nodeId = nEmit.id;
    em0.life.value = 0.95; em0.lifeRandom.value = 0.65; em0.speed.value = 980; em0.speedRandom.value = 0.75; em0.spread.value = 58; em0.inherit.value = 0.6; em0.drag.value = 0.9;
    em0.sizeStart.value = 9; em0.sizeEnd.value = 1.2; em0.seed.value = 7;
    em0.colorStart.value = [1, 0.95, 0.7, 1]; em0.colorMid.value = [1, 0.5, 0.1, 1]; em0.colorEnd.value = [0.55, 0.06, 0.02, 1];
    em0.region.enabled = true; em0.region.radius.value = 150;
    em0.region.center.expression = 'thisComp.layer("锤击点").transform.position';
    K(em0.rate, 0, 0);
    H.forEach((t, i) => {
      const peak = [9000, 11000, 15000][i];
      K(em0.rate, t - 0.035, 0, 'linear'); K(em0.rate, t, peak, 'linear'); K(em0.rate, t + 0.07, peak, 'linear'); K(em0.rate, t + 0.16, 900, 'ease'); K(em0.rate, t + 0.6, 0, 'ease');
    });
    const em1 = U.clone(em0); em1.id = U.uid('em'); em1.name = '余烬'; em1.source = U.clone(em0.source); em1.source.nodeId = nEmit2.id;
    em1.region.enabled = false; em1.life.value = 1.7; em1.lifeRandom.value = 0.5; em1.speed.value = 150; em1.speedRandom.value = 0.6; em1.spread.value = 28; em1.inherit.value = 0; em1.drag.value = 1.3;
    em1.sizeStart.value = 5; em1.sizeEnd.value = 0.6; em1.seed.value = 21;
    em1.colorStart.value = [1, 0.8, 0.4, 1]; em1.colorMid.value = [1, 0.4, 0.08, 1]; em1.colorEnd.value = [0.4, 0.04, 0.01, 1];
    em1.rate = M.prop(0); K(em1.rate, 0, 0); K(em1.rate, T.write, 0); K(em1.rate, 4.6, 70, 'ease'); K(em1.rate, 6.6, 46, 'ease'); K(em1.rate, T.cool, 34, 'ease'); K(em1.rate, 12.9, 0, 'ease');
    em1.startTime = M.prop(0); em1.endTime = M.prop(T.end);
    P.emitters.push(em1);
    P.gravity.value = [0, 0, 720];
    P.fields = [fNoise.id, fShock.id, fVortex.id];
    const col0 = { id: U.uid('cl'), name: '字块', nodeId: nColl.id, bounce: M.prop(0.38), friction: M.prop(0.22), hitColor: M.prop([1, 0.32, 0.06, 1]), hitColorMix: M.prop(0.4), hitLife: M.prop(0.8), secondary: { enabled: true, count: M.prop(2), speed: M.prop(420), life: M.prop(0.36), size: M.prop(0.55) } };
    const nCollAnvil = N.create(comp, 'collide', 820, 640, '碰撞：铁砧'), nCollBase = N.create(comp, 'collide', 560, 860, '碰撞：砧座');
    N.connect(comp, nAnvilXf, 'out', nCollAnvil, 'in'); N.connect(comp, nBaseXf, 'out', nCollBase, 'in');
    const col1 = U.clone(col0); col1.id = U.uid('cl'); col1.name = '铁砧'; col1.nodeId = nCollAnvil.id; col1.bounce = M.prop(0.45); col1.secondary = { enabled: true, count: M.prop(1), speed: M.prop(300), life: M.prop(0.3), size: M.prop(0.5) };
    const col2 = U.clone(col0); col2.id = U.uid('cl'); col2.name = '砧座'; col2.nodeId = nCollBase.id; col2.bounce = M.prop(0.3); col2.secondary = { enabled: false, count: M.prop(0), speed: M.prop(0), life: M.prop(0.3), size: M.prop(0.5) };
    P.colliders = [col0, col1, col2];
    P.trail.enabled = true; P.trail.length.value = 0.2; P.trail.width.value = 0.75; P.trail.color.value = [1, 0.58, 0.18, 1]; P.trail.fade.value = 1;

    const hitNull = L('null', '锤击点');
    C(hitNull, CX, CY, -DEPTH);
    hitNull.transform.position.expression = 'p = thisComp.layer("字块").node("图钉").pin(1).anchor;\nq = thisComp.layer("字块").node("图钉").pin(2).anchor;\nr = thisComp.layer("字块").node("图钉").pin(3).anchor;\no = thisComp.layer("字块").transform.position;\n[o[0] + (time < 7.9 ? p[0] : (time < 9.3 ? q[0] : r[0])), o[1] + (time < 7.9 ? p[1] : (time < 9.3 ? q[1] : r[1])), o[2] + (time < 7.9 ? p[2] : (time < 9.3 ? q[2] : r[2]))]';

    const pivot = L('null', '锤柄支点');
    pivot.transform.position.expression = 'h = thisComp.layer("锤击点").transform.position;\nd = thisComp.layer("字块").node("挤出")("depth");\n[h[0], h[1] - 785, -d - 85]';
    const rot = pivot.transform.rotation;
    const th = (px) => Math.asin(px / 785) / U.DEG;
    const imp = [th(pinDent[0] + 10), th(pinDent[1] + 10), th(pinDent[2] + 10)];
    K(rot, 0, [-62, 0, 0], 'ease');
    K(rot, 6.2, [-62, 0, 0], 'ease');
    K(rot, 6.95, [-72, 0, 0], 'ease');
    K(rot, H[0] - 0.065, [-70, 0, 0], 'ease', EASE, FAST_IN);
    K(rot, H[0], [imp[0], 0, 0], 'linear', HARD_IN, OUT_EASE);
    K(rot, H[0] + 0.11, [-13, 0, 0], 'ease');
    K(rot, H[0] + 0.5, [-36, 0, 0], 'ease');
    K(rot, H[1] - 0.34, [-73, 0, 0], 'ease');
    K(rot, H[1] - 0.065, [-71, 0, 0], 'ease', EASE, FAST_IN);
    K(rot, H[1], [imp[1], 0, 0], 'linear', HARD_IN, OUT_EASE);
    K(rot, H[1] + 0.11, [-12, 0, 0], 'ease');
    K(rot, H[1] + 0.5, [-40, 0, 0], 'ease');
    K(rot, H[2] - 0.4, [-78, 0, 0], 'ease');
    K(rot, H[2] - 0.065, [-76, 0, 0], 'ease', EASE, FAST_IN);
    K(rot, H[2], [imp[2], 0, 0], 'linear', HARD_IN, OUT_EASE);
    K(rot, H[2] + 0.12, [-10, 0, 0], 'ease');
    K(rot, H[2] + 0.6, [-30, 0, 0], 'ease');
    K(rot, T.cool + 0.4, [-70, 0, 0], 'ease');

    const head = L('geometry', '锤头');
    head.parentId = pivot.id; head.motionBlur = true;
    head.transform.anchor.value = [0, -785, 0];
    const hp = head.transform.position;
    K(hp, 0, [0, -1500, -700], 'ease'); K(hp, 5.6, [0, -1500, -700], 'ease'); K(hp, 6.4, [0, 0, 0], 'ease');
    K(hp, H[2] + 0.5, [0, 0, 0], 'ease'); K(hp, T.cool + 0.3, [0, -1700, -900], 'ease');
    head.material.baseColor.value = [0.3, 0.31, 0.34]; head.material.metalness.value = 0.92; head.material.roughness.value = 0.42;
    const nHeadDisp = N.create(comp, 'display', 300, 1080, '显示：锤头'); nHeadDisp.params.layerId.value = head.id; head.sourceNode = nHeadDisp.id;
    N.connect(comp, nHead, 'out', nHeadDisp, 'in');
    const handle = L('geometry', '锤柄');
    handle.parentId = head.id; handle.motionBlur = true;
    handle.transform.anchor.value = [0, -785, 0];
    handle.material.baseColor.value = [0.42, 0.24, 0.12]; handle.material.metalness.value = 0.0; handle.material.roughness.value = 0.7;
    const nHandleDisp = N.create(comp, 'display', 560, 1260, '显示：锤柄'); nHandleDisp.params.layerId.value = handle.id; handle.sourceNode = nHandleDisp.id;
    N.connect(comp, nHandleXf, 'out', nHandleDisp, 'in');

    const block = L('geometry', '字块');
    block.motionBlur = true;
    C(block, CX, CY, 0);
    block.material.metalness.value = 0.95; block.material.roughness.value = 0.4;
    block.material.baseColor.expression = 'h = thisComp.layer("控制器").effect("热度")("slider");\nlinear(h, 0, 1, [0.46, 0.48, 0.52], [0.2, 0.1, 0.08])';
    block.material.emissiveColor.expression = 'h = thisComp.layer("控制器").effect("热度")("滑块");\nlinear(h, 0, 0.3, [0, 0, 0], [0.5, 0.03, 0]) + linear(h, 0.3, 0.65, [0, 0, 0], [0.5, 0.17, 0]) + linear(h, 0.65, 1, [0, 0, 0], [0, 0.42, 0.28])';
    block.material.emissive.expression = 'h = thisComp.layer("控制器").effect("热度")("滑块");\npow(h, 1.6) * 3.2';
    const nBlockDisp = N.create(comp, 'display', 1090, 480, '显示：字块'); nBlockDisp.params.layerId.value = block.id; block.sourceNode = nBlockDisp.id;
    N.connect(comp, nPin, 'out', nBlockDisp, 'in');
    block.inPoint = T.write - 1 / 30;

    const glyph = L('text', '字形');
    glyph.threeD = true; glyph.outPoint = T.write;
    C(glyph, CX, CY, 0);
    glyph.text.content = '火'; glyph.text.size.value = 600; glyph.text.fill.value = [1, 0.62, 0.18, 1];
    glyph.writeOn.enabled = true; glyph.writeOn.mode = 'stroke';
    const wp = glyph.writeOn.progress;
    K(wp, 0, 0.035, 'ease'); K(wp, 0.75, 0.25, 'ease'); K(wp, 1.5, 0.5, 'ease'); K(wp, 2.35, 0.75, 'ease'); K(wp, 3.15, 1, 'ease');
    K(glyph.text.fill, 0, [1, 0.8, 0.36, 1], 'ease'); K(glyph.text.fill, 3.1, [1, 0.5, 0.12, 1], 'ease'); K(glyph.text.fill, T.write, [1, 0.32, 0.05, 1], 'ease');
    const ghost = L('text', '字稿');
    ghost.threeD = true; ghost.outPoint = T.write + 0.9;
    C(ghost, CX, CY, 0);
    ghost.text.content = '火'; ghost.text.size.value = 600; ghost.text.fill.value = [0.3, 0.5, 0.9, 0.0]; ghost.text.strokeWidth.value = 3; ghost.text.strokeColor.value = [0.42, 0.62, 1.0, 1];
    K(ghost.transform.opacity, 0, 55); K(ghost.transform.opacity, T.write - 0.2, 55); K(ghost.transform.opacity, T.write + 0.8, 0, 'ease');

    const ctl = L('null', '控制器');
    C(ctl, 300, 900, 0);
    const slider = (name, v) => { const fx = M.effect('slider', name); fx.params.slider.value = v; ctl.effects.push(fx); return fx.params.slider; };
    const heat = slider('热度', 0), shake = slider('震动', 0), flash = slider('闪光', 0);
    K(heat, 0, 0); K(heat, T.write, 0.6, 'ease'); K(heat, 5.8, 0.86, 'ease'); K(heat, 6.7, 1.0, 'ease');
    H.forEach((t, i) => { K(heat, t - 0.05, 0.93 - i * 0.02, 'ease'); K(heat, t + 0.02, 1.0, 'linear'); K(heat, t + 0.5, 0.9 - i * 0.03, 'ease'); });
    K(heat, T.cool, 0.84, 'ease'); K(heat, 13.2, 0.2, 'ease'); K(heat, T.settle, 0.03, 'ease'); K(heat, T.end, 0, 'linear');
    K(shake, 0, 0);
    H.forEach((t, i) => { K(shake, t - 0.03, 0, 'linear'); K(shake, t, [12, 16, 24][i], 'linear'); K(shake, t + 0.32, 0, 'ease'); });
    K(flash, 0, 0);
    H.forEach((t) => { K(flash, t - 0.03, 0, 'linear'); K(flash, t, 100, 'linear'); K(flash, t + 0.22, 0, 'ease'); });

    const anvil = L('geometry', '铁砧');
    anvil.material.baseColor.value = [0.2, 0.21, 0.24]; anvil.material.metalness.value = 0.9; anvil.material.roughness.value = 0.5;
    const nAnvilDisp = N.create(comp, 'display', 820, 760, '显示：铁砧'); nAnvilDisp.params.layerId.value = anvil.id; anvil.sourceNode = nAnvilDisp.id;
    N.connect(comp, nAnvilXf, 'out', nAnvilDisp, 'in');
    const base = L('geometry', '砧座');
    base.material.baseColor.value = [0.11, 0.115, 0.13]; base.material.metalness.value = 0.6; base.material.roughness.value = 0.75;
    const nBaseDisp = N.create(comp, 'display', 820, 900, '显示：砧座'); nBaseDisp.params.layerId.value = base.id; base.sourceNode = nBaseDisp.id;
    N.connect(comp, nBaseXf, 'out', nBaseDisp, 'in');

    // 背景预合成：渐变 + 网格（重复器），主合成中用时间重映射引用
    const bg = M.comp('背景', 1920, 1080, 30, T.end);
    bg.bgColor = [0.015, 0.017, 0.024, 1];
    proj.comps.push(bg);
    const bgl = M.layer('shape', '底色');
    bgl.contents = [
      Object.assign(M.shapeItem('rect', '底板'), { size: M.prop([1920, 1080]), position: M.prop([960, 540]) }),
      Object.assign(M.shapeItem('fill', '径向渐变'), { gradient: 'radial', color: M.prop([0.075, 0.085, 0.12, 1]), color2: M.prop([0.012, 0.013, 0.02, 1]), start: M.prop([960, 560]), end: M.prop([960, 1250]) }),
      Object.assign(M.shapeItem('rect', '竖线'), { size: M.prop([2, 1080]), position: M.prop([0, 540]) }),
      Object.assign(M.shapeItem('stroke', '竖线描边'), { color: M.prop([0.32, 0.42, 0.62, 0.22]), width: M.prop(2) }),
      Object.assign(M.shapeItem('repeater', '竖线重复'), { copies: M.prop(33), position: M.prop([60, 0, 0]) }),
      Object.assign(M.shapeItem('rect', '横线'), { size: M.prop([1920, 2]), position: M.prop([960, 0]) }),
      Object.assign(M.shapeItem('stroke', '横线描边'), { color: M.prop([0.32, 0.42, 0.62, 0.16]), width: M.prop(2) }),
      Object.assign(M.shapeItem('repeater', '横线重复'), { copies: M.prop(19), position: M.prop([0, 60, 0]) }),
    ];
    const glowL = M.layer('shape', '炉光');
    glowL.contents = [
      Object.assign(M.shapeItem('ellipse', '椭圆'), { size: M.prop([1500, 700]), position: M.prop([960, 640]) }),
      Object.assign(M.shapeItem('fill', '径向渐变'), { gradient: 'radial', color: M.prop([0.5, 0.16, 0.04, 0.3]), color2: M.prop([0.3, 0.06, 0.01, 0]), start: M.prop([960, 640]), end: M.prop([960, 990]) }),
    ];
    K(glowL.contents[0].size, 0, [1300, 560], 'ease'); K(glowL.contents[0].size, 7, [1700, 760], 'ease'); K(glowL.contents[0].size, T.end, [1200, 520], 'ease');
    bg.layers.push(bgl, glowL);
    const pre = L('precomp', '背景');
    pre.compId = bg.id; pre.startTime = 0; pre.remapEnabled = true;
    K(pre.timeRemap, 0, 0, 'linear'); K(pre.timeRemap, T.end, T.end, 'linear');

    // ---------------- 声音 ----------------
    const tone = (name, preset, notes, o) => {
      const t = L('tone', name);
      t.tone.preset = preset; t.tone.notes = notes;
      Object.assign(t.tone, o || {});
      return t;
    };
    tone('铁砧敲击', 'anvil', [
      { t: 0.12, d: 0.3, p: 74, v: 0.22 }, { t: 0.82, d: 0.3, p: 76, v: 0.2 }, { t: 1.56, d: 0.3, p: 72, v: 0.22 }, { t: 2.4, d: 0.3, p: 69, v: 0.24 },
      { t: H[0], d: 1.6, p: 50, v: 0.85 }, { t: H[1], d: 1.6, p: 48, v: 0.9 }, { t: H[2], d: 2.2, p: 45, v: 1.0 },
    ], { gain: M.prop(0.9) });
    tone('锤风', 'whoosh', H.map((t, i) => ({ t: t - 0.26, d: 0.3, p: 60 + i * 3, v: 0.5 + i * 0.12 })), { gain: M.prop(0.5) });
    tone('炉火铺底', 'pad', [
      { t: 0, d: 15, p: 33, v: 0.55 }, { t: T.write, d: 3.0, p: 45, v: 0.5 }, { t: 5.2, d: 1.6, p: 52, v: 0.55 }, { t: 6.3, d: 1.0, p: 57, v: 0.6 },
      { t: T.cool, d: 3.4, p: 40, v: 0.45 }, { t: T.cool + 0.2, d: 3.2, p: 52, v: 0.35 },
    ], { gain: M.prop(0.55), attack: M.prop(0.6), release: M.prop(1.4) });
    tone('火星嘶鸣', 'sizzle', [
      { t: T.write, d: 2.8, p: 60, v: 0.35 }, { t: H[0], d: 0.9, p: 64, v: 0.8 }, { t: H[1], d: 0.9, p: 64, v: 0.85 }, { t: H[2], d: 1.2, p: 67, v: 1.0 }, { t: T.cool, d: 1.6, p: 55, v: 0.3 },
    ], { gain: M.prop(0.4) });
    tone('冷却余音', 'bell', [{ t: 11.9, d: 2.6, p: 76, v: 0.5 }, { t: 13.1, d: 2.2, p: 81, v: 0.4 }], { gain: M.prop(0.5) });

    comp.layers.forEach((l) => { if (l.outPoint === null) l.outPoint = T.end; });
    M.revive(proj);
    return proj;
  };
})();
