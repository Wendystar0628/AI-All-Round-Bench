/* 示例工程「锻字」：全部由普通图层、节点、关键帧、表达式、粒子与音色搭成，与空工程使用同一套编辑与渲染机制。
 * 换字：修改「字符源」文字图层的文字，字稿描线、字块、压痕与火星都会按新字重新生成。 */
(function () {
  'use strict';
  const AE = window.AE, M = AE.Model, N = AE.Nodes, P = AE.Path;
  const Demo = (AE.Demo = {});
  const HITS = [7.0, 8.2, 9.5];          // 三次锤击的时刻
  const HIT_X = 1040, HIT_Y = 560;       // 受击点（世界坐标）
  const HEAD = 820, HEAD_H = 150;        // 锤头到轴心的距离、锤头厚度
  const SWING = -10;                     // 锤柄在画面内的偏角
  Demo.HITS = HITS;

  // 关键帧写入：e 为进入/离开的插值设置
  const IO = { ti: 'bezier', to: 'bezier' };
  function key(pr, t, v, e) {
    if (!pr.keys) pr.keys = [];
    const k = M.newKey(t, v);
    if (e) Object.assign(k, e);
    pr.keys.push(k); M.sortKeys(pr);
    return k;
  }
  const keys = (pr, list) => { pr.keys = null; for (const q of list) key(pr, q[0], q[1], q[2]); };
  const hold = { to: 'hold' };
  // 关键帧的 si / so 是绝对速度（单位/秒）：按「平均速度的倍数」书写，k = 1 为匀速，>1 更快，0 为静止
  const sp = (k, dt, dv) => (k * dv) / dt;
  // 锤击瞬间：离开时全速（冲击 / 回弹），落定时速度归零
  const HIT = { to: 'bezier', io: 0.3, so: sp(2, 0.05, 16) };
  const DHIT = { to: 'bezier', io: 0.3, so: sp(2, 0.04, 24) };
  const LAND = { ti: 'bezier', ii: 0.6, si: 0, to: 'bezier', io: 0.5, so: 0 };

  Demo.build = (opts) => {
    opts = opts || {};
    const ch = opts.char || '锻';
    M.newProject();
    const proj = M.project();
    proj.name = '锻字';
    const comp = M.newComp({ name: '锻字', width: 1920, height: 1080, fps: 30, duration: 15 });
    comp.motionBlur = { enabled: true, angle: 180, phase: -90, samples: 96 };
    comp.env = { intensity: 0.9, rotation: 24 };
    comp.bg = [0.016, 0.016, 0.02, 1];
    const L = (type, o) => M.newLayer(type, comp, o);
    const CX = comp.width / 2, CY = comp.height / 2;

    /* ---------- 音色图层（最底层） ---------- */
    const sound = (name, voices, master) => { const s = L('sound', { name }); s.sound.voices = voices.map((v) => M.newVoice(v)); s.sound.master.v = master; return s; };
    sound('低鸣', [{ name: '低频铺底', wave: 'triangle', gain: 30, attack: 2.2, decay: 1, sustain: 0.85, release: 2.4, cutoff: 240, events: [{ t: 0, dur: 13.4, note: -24, vel: 0.8 }] }], 80);
    const pingT = [0.3, 0.62, 0.95, 1.28, 1.6, 1.92, 2.25, 2.58, 2.9], pingN = [0, 3, 5, 7, 10, 12, 15, 17, 19];
    sound('笔触', [{ name: '钟琴', wave: 'bell', gain: 36, decay: 0.5, sustain: 0, release: 0.7, cutoff: 7000, events: pingT.map((t, i) => ({ t, dur: 0.12, note: pingN[i], vel: 0.5 + i * 0.045 })) }], 80);
    const rise = [];
    for (let i = 0; i < 9; i++) rise.push({ t: 3.4 + i * 0.31, dur: 0.34, note: -12 + i * 1.5, vel: 0.5 + i * 0.05 });
    sound('升温', [{ name: '锯齿波', wave: 'sawtooth', gain: 20, attack: 0.08, decay: 0.1, sustain: 0.8, release: 0.25, cutoff: 650, events: rise }], 80);
    sound('锤击', [
      { name: '金属', wave: 'metal', gain: 80, attack: 0.001, decay: 0.35, sustain: 0, release: 0.6, cutoff: 9000, fm: 3.2, fmRatio: 1.41, noise: 70, events: HITS.map((t, i) => ({ t, dur: 0.1, note: [-12, -12, -9][i], vel: [0.8, 0.9, 1][i] })) },
      { name: '鼓', wave: 'drum', gain: 95, attack: 0.001, decay: 0.3, sustain: 0, release: 0.3, events: HITS.map((t, i) => ({ t, dur: 0.1, note: -17, vel: [0.8, 0.9, 1][i] })) },
      { name: '呼啸', wave: 'whoosh', gain: 44, attack: 0.2, decay: 0.05, sustain: 0.9, release: 0.08, events: HITS.map((t, i) => ({ t: t - 0.3, dur: 0.3, note: 0, vel: [0.6, 0.75, 0.95][i] })) },
    ], 90);
    sound('冷却', [
      { name: '嘶声', wave: 'noise', gain: 26, attack: 0.5, decay: 1.6, sustain: 0.25, release: 1.8, cutoff: 5200, events: [{ t: 10.6, dur: 2.4, note: 0, vel: 0.8 }] },
      { name: '和弦', wave: 'bell', gain: 30, attack: 0.02, decay: 1.2, sustain: 0.2, release: 2.2, cutoff: 6000, events: [0, 7, 12, 16].map((n, i) => ({ t: 11.2 + i * 0.09, dur: 2.2, note: n, vel: 0.5 })) },
    ], 80);

    /* ---------- 字符源：改这里的文字即可换字 ---------- */
    const src = L('text', { name: '字符源（改文字换字）', text: ch, fontSize: 640, align: 'center', valign: 'middle' });
    src.visible = false;

    /* ---------- 灯光 ---------- */
    const keyL = L('light', { name: '主光', kind: 'directional', castShadow: true, intensity: 300, color: [0.82, 0.9, 1, 1] });
    keyL.transform.position.v = [-500, -700, 1500]; keyL.light.poi.v = [CX, CY, 0];
    const rim = L('light', { name: '轮廓光', kind: 'directional', intensity: 130, color: [0.55, 0.7, 1, 1] });
    rim.transform.position.v = [2300, -300, 700]; rim.light.poi.v = [CX, CY, 60];
    const fire = L('light', { name: '炉火', kind: 'point', intensity: 500, color: [1, 0.42, 0.12, 1] });
    fire.transform.position.v = [CX, CY, 330]; fire.light.falloff.v = 1100;
    fire.light.intensity.expr = 'linear(thisComp.layer("火候").effect("热度")(1), 0, 100, 0, 520)'; fire.light.intensity.exprOn = true;

    /* ---------- 铁砧与地面 ---------- */
    const ground = L('geo', { name: '地面', source: { type: 'primitive', kind: 'box', size: [9000, 9000, 40] }, color: [0.085, 0.085, 0.095, 1], metallic: 0.2, roughness: 0.85 });
    ground.transform.position.v = [CX, CY, -52]; ground.geo.material.detail.v = 0.2; ground.geo.collider = true; ground.geo.castShadow = false;
    const anvil = L('geo', { name: '砧面', source: { type: 'path', path: P.rect(0, 0, 1700, 1250, 90) }, depth: 30, bevel: 8, color: [0.23, 0.23, 0.25, 1], metallic: 0.9, roughness: 0.45 });
    anvil.transform.position.v = [CX, CY, -30]; anvil.geo.material.detail.v = 0.2; anvil.geo.collider = true;

    /* ---------- 定位框：第 0 帧就成立的舞台 ---------- */
    const guide = L('shape', { name: '定位框', is3D: true });
    guide.transform.position.v = [CX, CY, 0.6];
    guide.shape.contents = [
      M.newShapeItem('path', { name: '外框', type: 'rect', center: [0, 0], size: [900, 900], round: 40 }),
      M.newShapeItem('stroke', { name: '框线', color: [0.5, 0.62, 0.8, 1], width: 2, opacity: 42 }),
      M.newShapeItem('path', { name: '十字横', type: 'rect', center: [0, 0], size: [70, 2] }),
      M.newShapeItem('path', { name: '十字竖', type: 'rect', center: [0, 0], size: [2, 70] }),
      M.newShapeItem('fill', { name: '十字', color: [0.5, 0.62, 0.8, 1], opacity: 34 }),
      M.newShapeItem('path', { name: '角标', type: 'rect', center: [0, 0], size: [980, 980], round: 60 }),
      M.newShapeItem('trim', { name: '描边修剪' }),
      M.newShapeItem('stroke', { name: '角标线', color: [0.5, 0.62, 0.8, 1], width: 3, opacity: 30 }),
    ];
    const gTrim = guide.shape.contents[6];
    keys(gTrim.end, [[0, 46, { to: 'bezier', io: 0.6, so: 0 }], [1.6, 100, { ti: 'linear' }]]);
    keys(guide.transform.opacity, [[10.8, 100, IO], [12.8, 0, IO]]);

    /* ---------- 写成：字稿描线（修剪路径逐笔写出，再填成炽热字形） ---------- */
    const line = L('shape', { name: '字稿描线', is3D: true });
    line.out = 5.8;
    line.transform.position.v = [CX, CY, 3];
    line.shape.contents = [
      M.newShapeItem('path', { name: '底稿轮廓', type: 'textOutline', layerId: src.id }),
      M.newShapeItem('stroke', { name: '底稿线', color: [0.66, 0.78, 1, 1], width: 3, opacity: 62 }),
      M.newShapeItem('path', { name: '字形轮廓', type: 'textOutline', layerId: src.id }),
      M.newShapeItem('trim', { name: '修剪路径' }),
      M.newShapeItem('stroke', { name: '描边', color: [1, 0.9, 0.7, 1], width: 6 }),
      M.newShapeItem('fill', { name: '填充', color: [1, 0.5, 0.14, 1], opacity: 0 }),
    ];
    const trim = line.shape.contents[3], fill = line.shape.contents[5], ghost = line.shape.contents[1];
    trim.stagger.v = 14;
    keys(trim.end, [[0, 3, IO], [3.0, 100, IO]]);
    keys(fill.opacity, [[2.7, 0, IO], [3.4, 100, IO]]);
    // 底稿：第 0 帧就能看清的字形，写成后隐去
    keys(ghost.opacity, [[0, 62, IO], [2.8, 62, IO], [3.4, 0, IO]]);
    keys(line.transform.opacity, [[4.7, 100, IO], [5.7, 0, IO]]);
    // 描线贴在字块顶面上
    line.transform.position.expr = '[value[0], value[1], thisComp.layer("字块").geometry.extrudeDepth * thisComp.layer("字块").transform.scale[2] / 100 + 2]'; line.transform.position.exprOn = true;
    line.effects.push(M.newEffect('glow', { params: { threshold: 0.12, radius: 28, intensity: 1.25, color: [1, 0.55, 0.2, 1] } }));

    /* ---------- 成块：节点图（文字输入 → 挤出 → 输出）生成金属字块 ---------- */
    const block = L('geo', { name: '字块', color: [0.6, 0.61, 0.65, 1], metallic: 0.92, roughness: 0.34 });
    block.in = 3.4;
    block.geo.source = { type: 'nodes' };
    block.nodes = N.newGraph();
    const nText = N.newNode(block.nodes, 'textIn', 0, 0), nExt = N.newNode(block.nodes, 'extrude', 0, 200), nOut = N.newNode(block.nodes, 'output', 0, 430);
    nText.params.layerId.v = src.id;
    nExt.params.depth.v = 110; nExt.params.bevel.v = 7; nExt.params.segs.v = 3; nExt.params.subdivide.v = 15;
    N.connect(block.nodes, nText, 'geo', nExt, 'geo'); N.connect(block.nodes, nExt, 'geo', nOut, 'geo');
    // 成块：厚度从薄片长到完整厚度；锤击时整体被压扁并略微摊开
    keys(block.transform.scale, [
      [3.4, [100, 100, 1.5], IO], [5.9, [100, 100, 100], IO],
      [7.0, [100, 100, 100], HIT], [7.05, [101.6, 101.6, 84], LAND], [7.45, [101, 101, 89], IO],
      [8.2, [101, 101, 89], HIT], [8.25, [102.9, 102.9, 74], LAND], [8.65, [102.3, 102.3, 79], IO],
      [9.5, [102.3, 102.3, 79], HIT], [9.55, [104.6, 104.6, 63], LAND], [10.0, [104, 104, 68], IO],
    ]);
    // 受击震动
    block.transform.position.expr = 'value + wiggle(26, 5) * thisComp.layer("火候").effect("冲击")(1)'; block.transform.position.exprOn = true;
    // 材质随热度变化：发光颜色/强度、粗糙度
    const heat = 'thisComp.layer("火候").effect("热度")(1)';
    block.geo.material.emissive.expr = 'h = ' + heat + '; h > 55 ? linear(h, 55, 100, [0.95, 0.16, 0.02, 1], [1, 0.42, 0.1, 1]) : linear(h, 0, 55, [0.05, 0, 0, 1], [0.95, 0.16, 0.02, 1])';
    block.geo.material.emissive.exprOn = true;
    block.geo.material.emissiveIntensity.expr = 'h = ' + heat + '; h > 55 ? linear(h, 55, 100, 0.5, 1.1) : linear(h, 0, 55, 0, 0.5)';
    block.geo.material.emissiveIntensity.exprOn = true;
    block.geo.material.roughness.expr = '0.3 + (100 - ' + heat + ') * 0.0016'; block.geo.material.roughness.exprOn = true;
    // 图钉压痕：受击点下陷，深度由「火候」的「压痕」滑块驱动（与锤头落点一致）
    const lx = HIT_X - CX, ly = HIT_Y - CY;
    const pin = M.newPin([lx, ly, 110], 125);
    pin.name = '压痕';
    pin.position.expr = '[value[0], value[1], value[2] - thisComp.layer("火候").effect("压痕")(1)]'; pin.position.exprOn = true;
    block.geo.deform.pins.push(pin);

    /* ---------- 锻打：锤子（空对象轴心 + 锤头 + 锤柄），带运动模糊 ---------- */
    const pivot = L('null', { name: '锤柄轴', is3D: true });
    pivot.transform.rotation.v = SWING;
    const px = HIT_X + HEAD * Math.cos(SWING * Math.PI / 180), py = HIT_Y + HEAD * Math.sin(SWING * Math.PI / 180), rest = px + 380;
    pivot.transform.position.v = [px, py, 200];
    pivot.transform.position.expr = 'top = thisComp.layer("字块").geometry.extrudeDepth * thisComp.layer("字块").transform.scale[2] / 100; [value[0], value[1], top - thisComp.layer("火候").effect("压痕")(1) * thisComp.layer("字块").transform.scale[2] / 100 + ' + (HEAD_H / 2 + 1) + ']';
    pivot.transform.position.exprOn = true;
    keys(pivot.transform.position, [
      [5.5, [rest + 1500, py, 200], { to: 'bezier', io: 0.7, so: 0 }], [6.2, [rest, py, 200], { ti: 'linear', to: 'bezier', io: 0.7, so: 0 }],
      [6.66, [rest + 75, py, 200], { ti: 'linear' }], [6.8, [rest + 62, py, 200], { to: 'linear' }], [7.0, [px, py, 200], { ti: 'bezier', ii: 0.7, si: sp(2.5, 0.2, 62), to: 'bezier', io: 0.3, so: sp(2, 0.09, 55) }], [7.09, [px + 55, py, 200], LAND], [7.4, [rest, py, 200], IO],
      [7.86, [rest + 75, py, 200], { to: 'linear' }], [8.0, [rest + 62, py, 200], { to: 'linear' }], [8.2, [px, py, 200], { ti: 'bezier', ii: 0.7, si: sp(2.5, 0.2, 62), to: 'bezier', io: 0.3, so: sp(2, 0.09, 55) }], [8.29, [px + 55, py, 200], LAND], [8.6, [rest, py, 200], IO],
      [9.16, [rest + 75, py, 200], { to: 'linear' }], [9.3, [rest + 62, py, 200], { to: 'linear' }], [9.5, [px, py, 200], { ti: 'bezier', ii: 0.7, si: sp(2.5, 0.2, 62), to: 'bezier', io: 0.3, so: sp(2, 0.09, 55) }], [9.59, [px + 55, py, 200], LAND], [9.95, [rest, py, 200], IO],
      [10.5, [rest, py, 200], { to: 'bezier', io: 0.75, so: 0 }], [11.7, [rest + 1600, py, 200], { ti: 'linear' }],
    ]);
    keys(pivot.transform.rotY, [
      [5.5, 12, { to: 'bezier', io: 0.7, so: 0 }], [6.2, 16, { ti: 'linear', to: 'bezier', io: 0.7, so: 0 }],
      [6.66, 44, { ti: 'linear' }], [6.8, 40, { to: 'linear' }], [7.0, 0, { ti: 'bezier', ii: 0.7, si: sp(2.5, 0.2, 40), to: 'bezier', io: 0.3, so: sp(2, 0.09, 10) }], [7.09, 10, LAND], [7.4, 16, IO],
      [7.86, 44, { to: 'linear' }], [8.0, 40, { to: 'linear' }], [8.2, 0, { ti: 'bezier', ii: 0.7, si: sp(2.5, 0.2, 40), to: 'bezier', io: 0.3, so: sp(2, 0.09, 10) }], [8.29, 10, LAND], [8.6, 16, IO],
      [9.16, 46, { to: 'linear' }], [9.3, 41, { to: 'linear' }], [9.5, 0, { ti: 'bezier', ii: 0.7, si: sp(2.5, 0.2, 41), to: 'bezier', io: 0.3, so: sp(2, 0.09, 11) }], [9.59, 11, LAND], [9.95, 16, IO],
      [10.5, 16, IO], [11.7, 30, IO],
    ]);
    const head = L('geo', { name: '锤头', source: { type: 'path', path: P.rect(0, 0, 250, 170, 26) }, depth: HEAD_H, bevel: 16, color: [0.42, 0.43, 0.46, 1], metallic: 1, roughness: 0.46 });
    head.parent = pivot.id; head.transform.position.v = [-HEAD, 0, -HEAD_H / 2]; head.motionBlur = true; head.in = 5.5; head.out = 11.7;
    const handle = L('geo', { name: '锤柄', source: { type: 'primitive', kind: 'cylinder', radius: 17, size: [0, 900, 0] }, color: [0.36, 0.22, 0.12, 1], metallic: 0, roughness: 0.7 });
    handle.parent = pivot.id; handle.transform.position.v = [-380, 0, 0]; handle.transform.rotation.v = 90; handle.motionBlur = true; handle.in = 5.5; handle.out = 11.7;

    /* ---------- 火星：锤击迸发（点发射 + 碰撞 + 次级发射 + 拖尾） ---------- */
    const sparks = L('particle', { name: '火星', trail: true });
    sparks.transform.position.v = [HIT_X, HIT_Y, 120];
    sparks.transform.position.expr = '[value[0], value[1], thisComp.layer("字块").geometry.extrudeDepth * thisComp.layer("字块").transform.scale[2] / 100 + 5]'; sparks.transform.position.exprOn = true;
    sparks.particle.render.gain.v = 8; sparks.particle.render.stretch.v = 1;
    sparks.particle.render.trail.length.v = 0.2; sparks.particle.render.trail.width.v = 3;
    const em = sparks.particle.emitters[0];
    em.name = '锤击火星';
    em.bursts = HITS.map((t, i) => ({ t, count: [320, 400, 560][i] }));
    em.speed.v = 1500; em.speedRandom.v = 0.75; em.spread.v = 86; em.direction.v = [0, 0, 1]; em.useNormal = false;
    em.lifetime.v = 0.75; em.lifeRandom.v = 0.6; em.gravity.v = 1; em.drag.v = 1.4; em.inherit.v = 0;
    em.size.v = [9, 1.5]; em.color.v = [1, 0.86, 0.56, 1]; em.color2.v = [1, 0.3, 0.05, 0];
    em.collide = true; em.bounce.v = 0.42; em.friction.v = 0.3;
    em.onHit.life.v = 0.6; em.onHit.secondary = 2; em.onHit.secSpeed.v = 220; em.onHit.secLife.v = 0.3;

    /* ---------- 余烬：从变形后的字块表面发射，受上升气流与噪声场影响 ---------- */
    const field = M.newField('noise', { name: '热浪', position: [CX, CY, 120], radius: 900, strength: 90, noiseScale: 0.004, noiseSpeed: 0.9, seed: 3 });
    field.strength.expr = 'linear(thisComp.layer("火候").effect("热度")(1), 0, 100, 0, 90)'; field.strength.exprOn = true;
    proj.fields.push(field);
    const embers = L('particle', { name: '余烬' });
    embers.particle.render.gain.v = 3.2; embers.particle.render.stretch.v = 0.6;
    embers.particle.forces = [M.newForce('directional', { direction: [0, 0, 1], strength: 13 }), M.newForce('field', { fieldId: field.id, strength: 1 })];
    const em2 = embers.particle.emitters[0];
    em2.name = '表面余烬'; em2.source = { type: 'surface', layerId: block.id };
    // 热度降到 30 以下停止发射，寿命 1.2 秒（最长 1.8 秒）：冷却段尾声的余烬在 14.3 秒前全部熄灭
    em2.rate.v = 0; em2.rate.expr = 'linear(thisComp.layer("火候").effect("热度")(1), 30, 100, 0, 30)'; em2.rate.exprOn = true;
    em2.speed.v = 70; em2.speedRandom.v = 0.6; em2.spread.v = 40; em2.useNormal = true; em2.inherit.v = 0;
    em2.lifetime.v = 1.2; em2.lifeRandom.v = 0.5; em2.gravity.v = 0; em2.drag.v = 0.8;
    em2.size.v = [4.5, 0.4]; em2.color.v = [1, 0.62, 0.22, 1]; em2.color2.v = [0.8, 0.1, 0, 0];

    /* ---------- 摄像机：俯视 → 四分之三视角 → 推近 → 回正 ---------- */
    const cam = L('camera', { name: '摄像机', fov: 40.5, focus: 2300, aperture: 9 });
    keys(cam.camera.poi, [[0, [CX, CY, 0], IO], [3.4, [CX, CY, 0], IO], [6.2, [CX, 520, 60], IO], [10.6, [CX, 520, 60], IO], [13.6, [CX, 530, 40], IO]]);
    keys(cam.transform.position, [[0, [CX, CY, 2600], IO], [3.4, [CX, CY, 2600], IO], [6.2, [800, 1960, 1760], IO], [10.6, [860, 1880, 1650], IO], [13.6, [CX, 1520, 2240], IO]]);
    cam.camera.focus.expr = 'length(thisComp.layer("字块").transform.position - thisLayer.transform.position) + 40'; cam.camera.focus.exprOn = true;
    cam.transform.position.expr = 'value + wiggle(28, 9) * thisComp.layer("火候").effect("冲击")(1)'; cam.transform.position.exprOn = true;

    /* ---------- 锤光：每次锤击瞬间的闪光 ---------- */
    const flash = L('light', { name: '锤光', kind: 'point', intensity: 0, color: [1, 0.8, 0.55, 1] });
    flash.transform.position.v = [HIT_X, HIT_Y, 260]; flash.light.falloff.v = 900;
    const fk = [];
    HITS.forEach((t, i) => { fk.push([t - 0.02, 0, hold], [t, [7000, 9000, 12000][i], { to: 'bezier', io: 0.3, so: sp(2, 0.2, 7000) }], [t + 0.2, 0, { ti: 'linear' }]); });
    keys(flash.light.intensity, fk);

    /* ---------- 控制器：火候（热度 / 冲击 / 压痕） ---------- */
    const ctl = L('null', { name: '火候' });
    ctl.transform.position.v = [CX, CY, 0];
    const slider = (name, v) => { const f = M.newEffect('slider', { params: { value: v } }); f.name = name; ctl.effects.push(f); return f.params.value; };
    const pHeat = slider('热度', 0), pImp = slider('冲击', 0), pDent = slider('压痕', 0);
    keys(pHeat, [[0, 0, IO], [2.7, 0, IO], [3.4, 30, IO], [6.0, 100, IO], [9.5, 100, IO], [10.6, 92, IO], [13.6, 5, IO]]);
    const ik = [];
    HITS.forEach((t, i) => { ik.push([t - 0.01, 0, hold], [t, [0.8, 0.95, 1.3][i], { to: 'bezier', io: 0.5, so: 0 }], [t + 0.12, 0.3, IO], [t + 0.5, 0, IO]); });
    keys(pImp, ik);
    keys(pDent, [[7.0, 0, DHIT], [7.04, 9, LAND], [7.45, 7, IO], [8.2, 7, DHIT], [8.24, 20, LAND], [8.65, 18, IO], [9.5, 18, DHIT], [9.54, 33, LAND], [10.0, 30, IO]]);

    /* ---------- 调色：调整层 ---------- */
    const grade = L('adjust', { name: '调色' });
    grade.effects.push(
      M.newEffect('glow', { params: { threshold: 1.0, radius: 46, intensity: 0.7, color: [1, 1, 1, 1] } }),
      M.newEffect('colorBalance', { params: { shadows: [-0.012, 0, 0.02, 1], midtones: [0, 0, 0, 1], highlights: [0.03, 0.01, -0.02, 1] } }),
      M.newEffect('vignette', { params: { amount: 55, radius: 72, softness: 70 } }),
      M.newEffect('grain', { params: { amount: 6, size: 1.6 } }),
    );

    /* ---------- 标记：链接到各阶段的代表图层 ---------- */
    comp.markers = [
      { t: 0, name: '写成', layerId: line.id },
      { t: 3.4, name: '成块', layerId: block.id },
      { t: 6.2, name: '锻打', layerId: pivot.id },
      { t: 10.6, name: '冷却', layerId: ctl.id },
    ];
    M.invalidate();
    return comp;
  };
})();
