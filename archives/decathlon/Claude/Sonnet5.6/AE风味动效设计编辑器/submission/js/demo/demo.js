// 内置示例「锻字」：全部由编辑器自身的图层、节点、关键帧、表达式、模拟与音色层搭成
import { newProject, addComp, newLayer, newShapeItem, newShapeOp, newEffect, newAnimator, newMask, newPin, newEmitter, uid } from '../core/project.js';
import { P, setKey } from '../core/anim.js';
import { createNode } from '../geom/nodes.js';
import { strokeGlyph } from '../text/fonts.js';
import { writingPlan } from '../text/text.js';
import { ellipsePath, makePath } from '../geom/path.js';

const FPS = 30;
const DUR = 15;
const GLYPH = 640; // 字形字号（像素）
const GROUND = 700; // 铁砧面高度（y 向下）
const HIT = [6.5, 8.1, 10.0]; // 三次落锤时刻
const DEPTH = [120, 104, 90, 74]; // 锻打前与每次锻打后的金属厚度
const HEAD_H = 200; // 锤头高度
const WRITE_END = 3.5;
const WRITE_FROM = 3; // 第 0 帧已写出的进度（%）

const at = (t) => Math.round(t * FPS) / FPS;
const NEXT = 2 / FPS; // 金属屈服历时两帧

function K(prop, t, v, ease) {
  const k = setKey(prop, at(t), v);
  if (ease === 'easy') Object.assign(k, { in: 'bezier', out: 'bezier', ei: { s: 0, f: 0.333 }, eo: { s: 0, f: 0.333 } });
  else if (ease === 'hold') k.out = 'hold';
  else if (ease) Object.assign(k, ease);
  return k;
}
const keys = (prop, list) => list.forEach(([t, v, e]) => K(prop, t, v, e));
const expr = (prop, src) => { prop.expr = src; prop.exprOn = true; };

// ---------- 落点：取离目标最近的笔画中线点，换字后仍能砸在笔画上 ----------
export function strikeSpots(ch) {
  const targets = [[-150, -150], [160, 165], [0, 10]];
  const g = strokeGlyph(ch);
  if (!g) return targets;
  const pts = [];
  for (const m of g.medians) {
    for (let i = 0; i + 1 < m.length; i++) {
      for (let k = 0; k <= 4; k++) {
        const u = k / 4;
        pts.push([(m[i][0] + (m[i + 1][0] - m[i][0]) * u) * GLYPH, (m[i][1] + (m[i + 1][1] - m[i][1]) * u) * GLYPH]);
      }
    }
  }
  return targets.map(([tx, ty]) => {
    let best = null, bd = Infinity;
    for (const p of pts) { const d = (p[0] - tx) ** 2 + (p[1] - ty) ** 2; if (d < bd) { bd = d; best = p; } }
    return best ? [Math.round(best[0]), Math.round(best[1])] : [tx, ty];
  });
}
// 字形局部坐标 (x,y) 平放在砧面后对应的世界 (x,z)
const worldXZ = (spot) => [960 + spot[0], -spot[1]];

// ---------- 依赖落点的关键帧：锤子路径、变形场、冲击环、图钉 ----------
function placeStrikes(comp, spots) {
  const layer = (name) => comp.layers.find((l) => l.name === name);
  const hammer = layer('锤头');
  if (hammer) {
    const pos = hammer.transform.position, rot = hammer.transform.rotation;
    delete pos.keys; delete rot.keys;
    const [a, b, c] = spots.map(worldXZ);
    const press = (k) => GROUND - DEPTH[k + 1] - HEAD_H / 2 + 10;
    const touch = (k) => GROUND - DEPTH[k] - HEAD_H / 2;
    const line = { sm: 'linear' };
    const P3 = (t, x, y, z, r, extra, rextra) => {
      const k = K(pos, t, [x, y, z], extra && extra.ease);
      Object.assign(k, line, extra || {});
      delete k.ease;
      K(rot, t, r, rextra || 'easy');
      return k;
    };
    // 蓄力顶点：慢起；接触帧：高速切入；回弹：高速离开
    const peak = () => ({ in: 'bezier', out: 'bezier', ei: { s: 0, f: 0.4 }, eo: { s: 0, f: 0.6 }, sm: 'smooth', si: [50, 40, 0], so: [-80, -70, 0] });
    const impact = () => ({ in: 'bezier', out: 'linear', ei: { s: 5200, f: 0.08 }, sm: 'corner', si: [0, -150, 0], so: [0, 0, 0] });
    const release = () => ({ in: 'linear', out: 'bezier', eo: { s: 1700, f: 0.25 }, sm: 'corner', si: [0, 0, 0], so: [0, -90, 0] });
    const easy = { ease: 'easy' };
    const swingEase = { in: 'bezier', out: 'bezier', ei: { s: 0, f: 0.4 }, eo: { s: 0, f: 0.6 } };
    const hitEase = { in: 'bezier', out: 'linear', ei: { s: -320, f: 0.1 } };

    P3(5.2, 2350, 150, a[1], 30, easy);
    P3(5.93, a[0] + 270, 260, a[1], 24, easy);
    P3(6.27, a[0] + 215, 230, a[1], 44, peak(), swingEase);
    P3(HIT[0], a[0], touch(0), a[1], 0, impact(), hitEase);
    P3(HIT[0] + NEXT, a[0], press(0), a[1], -3, { in: 'linear', out: 'linear' }, 'easy');
    P3(HIT[0] + 0.17, a[0], press(0), a[1], -3, release());
    P3(6.97, a[0] + 140, 250, a[1], 22, easy);

    P3(7.5, b[0] + 260, 250, b[1], 28, easy);
    P3(7.87, b[0] + 220, 230, b[1], 46, peak(), swingEase);
    P3(HIT[1], b[0], touch(1), b[1], 0, impact(), hitEase);
    P3(HIT[1] + NEXT, b[0], press(1), b[1], -3, { in: 'linear', out: 'linear' }, 'easy');
    P3(HIT[1] + 0.17, b[0], press(1), b[1], -3, release());
    P3(8.57, b[0] + 160, 240, b[1], 22, easy);

    // 第三锤：最长的蓄力、最大的幅度
    P3(9.13, c[0] + 300, 300, c[1], 30, easy);
    P3(9.73, c[0] + 240, 185, c[1], 56, peak(), swingEase);
    P3(HIT[2], c[0], touch(2), c[1], 0, { ...impact(), ei: { s: 7200, f: 0.08 } }, hitEase);
    P3(HIT[2] + NEXT, c[0], press(2), c[1], -4, { in: 'linear', out: 'linear' }, 'easy');
    P3(HIT[2] + 0.2, c[0], press(2), c[1], -4, release());
    P3(10.6, c[0] + 120, 320, c[1], 16, easy);
    P3(11.3, 2500, 80, 0, 44, easy);
  }
  spots.forEach((spot, i) => {
    const [x, z] = worldXZ(spot);
    const f = layer(`落点场 ${i + 1}`);
    if (f) f.transform.position.value = [x, GROUND - DEPTH[i] - 55, z];
    const ring = layer(`冲击环 ${i + 1}`);
    if (ring) ring.transform.position.value = [x, GROUND - DEPTH[i + 1] - 5, z];
  });
  const pinsNode = Object.values(comp.graph.nodes).find((n) => n.name === '锻打铺展');
  if (pinsNode) {
    spots.forEach((spot, i) => {
      const pin = pinsNode.params.pins[i];
      if (!pin) return;
      pin.rest = [spot[0], spot[1]];
      delete pin.position.keys;
      pin.position.value = [spot[0], spot[1]];
      K(pin.position, HIT[i], [spot[0], spot[1]], 'easy');
      K(pin.position, HIT[i] + NEXT, [Math.round(spot[0] * 1.13), Math.round(spot[1] * 1.13)], 'easy');
    });
  }
}

// 运笔音：每一笔起笔时一个音
function brushNotes(ch) {
  const plan = writingPlan(ch, GLYPH);
  const n = plan.strokes.length;
  const list = n ? plan.strokes.map((s) => [s.start / plan.total, s.len / plan.total]) : Array.from({ length: 12 }, (_, i) => [i / 12, 1 / 14]);
  const span = WRITE_END / (100 - WRITE_FROM);
  return list.map(([s, len]) => {
    const t = Math.max(0, (s * 100 - WRITE_FROM) * span);
    const d = Math.max(0.09, len * 100 * span);
    return `${t.toFixed(2)}:x:0.8:${d.toFixed(2)}`;
  }).join(' ');
}

export function setDemoChar(store, ch) {
  const comp = Object.values(store.project.comps).find((c) => c.layers.some((l) => l.name.startsWith('字源') && l.text));
  if (!comp) return false;
  store.commit(`换字锻造「${ch}」`, () => {
    const src = comp.layers.find((l) => l.name.startsWith('字源') && l.text);
    delete src.text.source.keys;
    src.text.source.value = ch;
    placeStrikes(comp, strikeSpots(ch));
    const brush = comp.layers.find((l) => l.name === '运笔声' && l.audio);
    if (brush) brush.audio.notes = brushNotes(ch);
  });
  return true;
}

// ---------- 冲击环预合成 ----------
function buildRing(project) {
  const c = addComp(project, { name: '冲击环', width: 800, height: 800, fps: FPS, duration: 1.2, bgAlpha: 0, motionBlur: false });
  const ring = newLayer(project, c, 'shape', { name: '扩散圈', fillOn: false, strokeOn: true, stroke: [1, 0.72, 0.36], strokeWidth: 30 });
  const circle = newShapeItem(project, 'ellipse', { size: [80, 80] });
  keys(circle.size, [[0, [90, 90], { out: 'bezier', eo: { s: 2600, f: 0.2 } }], [0.8, [760, 760], 'easy']]);
  ring.shape.items.push(circle);
  keys(ring.shape.stroke.width, [[0, 34, 'easy'], [0.8, 2, 'easy']]);
  keys(ring.transform.opacity, [[0, 100], [0.2, 80], [0.9, 0]]);

  const rays = newLayer(project, c, 'shape', { name: '飞散射线', fillOn: false, strokeOn: true, stroke: [1, 0.55, 0.18], strokeWidth: 9 });
  rays.shape.items.push(newShapeItem(project, 'path', { path: [makePath([[0, -110], [0, -230]], false)] }));
  const trim = newShapeOp(project, 'trim');
  keys(trim.end, [[0, 0, 'easy'], [0.27, 100, 'easy']]);
  keys(trim.start, [[0.07, 0, 'easy'], [0.5, 100, 'easy']]);
  const rep = newShapeOp(project, 'repeater');
  rep.copies.value = 14;
  rep.position.value = [0, 0];
  rep.rotation.value = 360 / 14;
  rays.shape.ops.push(trim, rep);
  keys(rays.transform.scale, [[0, [70, 70, 100], 'easy'], [0.6, [165, 165, 100], 'easy']]);
  c.layers.push(ring, rays);
  return c;
}

export function buildDemo(ch = '器') {
  const project = newProject('锻字');
  const comp = project.comps[project.activeComp];
  Object.assign(comp, { name: '锻字 主合成', width: 1920, height: 1080, fps: FPS, duration: DUR, workStart: 0, workEnd: DUR, bg: [0.022, 0.017, 0.018], motionBlur: true });
  comp.env.preset = 'forge';
  const ringComp = buildRing(project);

  const add = (type, name, opts = {}) => {
    const l = newLayer(project, comp, type, { ...opts, name });
    comp.layers.push(l);
    return l;
  };
  const place = (l, p) => { l.transform.position.value = [p[0], p[1], p[2] || 0]; return l; };
  const flat = (l) => { l.threeD = true; l.transform.xRotation.value = -90; return l; };
  const slider = (name, value = 0) => { const e = newEffect(project, 'slider'); e.name = name; e.value.value = value; return e; };
  const heat = 'thisComp.layer("控制器").effect("热度")(1)';

  // ===== 画面层（自上而下） =====
  const caption = add('text', '题字「百炼成器」', { text: '百炼成器', font: 'serif', size: 78, fill: [0.95, 0.87, 0.72], inPoint: at(12.1) });
  caption.text.tracking.value = 520;
  place(caption, [960, 985]);
  const anim = newAnimator(project);
  anim.name = '逐字浮现';
  anim.opacity.value = 0;
  anim.position.value = [0, 34];
  anim.scale.value = 128;
  anim.smoothness.value = 70;
  keys(anim.start, [[12.1, 0], [13.4, 100]]);
  caption.text.animators.push(anim);
  const capShadow = newEffect(project, 'shadow');
  Object.assign(capShadow.opacity, { value: 85 });
  capShadow.distance.value = 4; capShadow.softness.value = 22;
  caption.effects.push(capShadow);

  const vig = add('solid', '暗角', { color: [0.008, 0.005, 0.006], width: 1920, height: 1080 });
  const vm = newMask(project, [ellipsePath(2080, 1240)], 1);
  vm.inverted = true;
  vm.feather.value = 430;
  vig.masks.push(vm);
  vig.transform.opacity.value = 80;

  const warm = add('shape', '炉火映照', { fill: [0.62, 0.2, 0.04] });
  warm.shape.items.push(newShapeItem(project, 'ellipse', { size: [760, 520] }));
  place(warm, [40, 930]);
  warm.blend = 'screen';
  const warmBlur = newEffect(project, 'blur');
  warmBlur.radius.value = 300;
  warm.effects.push(warmBlur);
  expr(warm.transform.opacity, `wiggle(2.5, linear(time, 11, 13.6, 4, 0))`);
  keys(warm.transform.opacity, [[0, 30], [3.6, 30], [5.4, 44, 'easy'], [11, 40], [13.6, 20, 'easy']]);

  const glowAdj = add('adjustment', '辉光（调整图层）');
  const glow = newEffect(project, 'glow');
  glow.threshold.value = 80; glow.radius.value = 30; glow.intensity.value = 46;
  keys(glow.intensity, [[0, 58], [3.6, 58], [5.4, 40], [6.47, 40], [6.57, 95], [6.97, 42], [8.07, 42], [8.17, 100], [8.6, 42], [9.97, 42], [10.07, 150], [10.8, 42], [13.6, 24, 'easy']]);
  glowAdj.effects.push(glow);

  // ===== 粒子 =====
  const particleLayer = (name) => {
    const l = add('particles', name);
    l.transform.position.value = [0, 0, 0];
    l.transform.anchorPoint.value = [0, 0, 0];
    l.particles.emitters = [];
    return l;
  };
  const steam = particleLayer('淬火蒸汽');
  const sparks = particleLayer('锻打火星');
  const brushSpark = particleLayer('笔尖火花');
  const embers = particleLayer('炉火余烬');

  // ===== 冲击环（同一预合成三次引用，第三次时间重映射） =====
  [2, 1, 0].forEach((i) => {
    const l = add('precomp', `冲击环 ${i + 1}`, { compId: ringComp.id, inPoint: at(HIT[i]), outPoint: at(HIT[i] + (i === 2 ? 1.6 : 1.1)), startTime: at(HIT[i]) });
    flat(l);
    l.blend = 'add';
    l.transform.anchorPoint.value = [0, 0, 0];
    const s = [62, 72, 122][i];
    l.transform.scale.value = [s, s, s];
    if (i === 2) {
      l.precomp.timeRemapOn = true;
      keys(l.precomp.timeRemap, [[HIT[2], 0.02], [HIT[2] + 0.13, 0.3], [HIT[2] + 1.55, 1.15, 'easy']]);
    }
    l.transform.opacity.value = i === 2 ? 72 : 60;
  });

  // ===== 摄像机 =====
  const camera = add('camera', '摄像机');
  const CAM = [
    // 时刻, 俯角, 距离, 水平角, 注视点
    [0, 75, 2160, 0, [960, 688, -18]],
    [3.6, 68, 2040, -5, [960, 688, -8]],
    [5.6, 47, 2300, -16, [975, 640, 0]],
    [6.47, 42, 2230, -13, [950, 628, 22]],
    [8.07, 42, 2220, 9, [995, 628, -18]],
    [9.93, 38, 1990, 0, [960, 618, 0]],
    [11.2, 43, 2140, 3, [960, 634, 0]],
    [13.8, 57, 2080, 11, [960, 668, -16]],
  ];
  for (const [t, el, D, yaw, poi] of CAM) {
    const e = (el * Math.PI) / 180, y = (yaw * Math.PI) / 180;
    K(camera.transform.position, t, [poi[0] + D * Math.cos(e) * Math.sin(y), poi[1] - D * Math.sin(e), poi[2] - D * Math.cos(e) * Math.cos(y)], 'easy');
    K(camera.camera.pointOfInterest, t, poi, 'easy');
  }
  expr(camera.transform.position, 's = thisComp.layer("控制器").effect("震动")(1);\ns > 0.05 ? wiggle(19, s) : value');
  camera.camera.dofOn = true;
  keys(camera.camera.aperture, [[0, 12], [3.6, 12, 'easy'], [5.6, 34, 'easy'], [10.6, 34, 'easy'], [13.8, 9, 'easy']]);
  expr(camera.camera.focusDistance, 'length(thisLayer.transform.position, thisLayer.cameraOption.pointOfInterest)');

  // ===== 灯光 =====
  const light = (name, type, pos, color, intensity, range) => {
    const l = add('light', name, { lightType: type });
    place(l, pos);
    l.light.color.value = color;
    l.light.intensity.value = intensity;
    if (range) l.light.range.value = range;
    l.light.target.value = [960, 690, 0];
    return l;
  };
  const key = light('主光（投影）', 'directional', [300, -700, -520], [1, 0.93, 0.85], 62);
  key.light.softness.value = 2.2;
  keys(key.light.intensity, [[0, 34], [3.6, 34], [5.6, 58, 'easy'], [11, 58], [13.6, 86, 'easy']]);
  light('冷色轮廓光', 'point', [1760, 300, 700], [0.56, 0.68, 1], 42, 1400);
  const furnace = light('炉火暖光', 'point', [60, 360, 160], [1, 0.46, 0.14], 62, 1350);
  expr(furnace.light.intensity, 'wiggle(5, linear(time, 11, 13.6, 9, 0))');
  const hot = light('锻件热辐射光', 'point', [960, 500, -30], [1, 0.4, 0.08], 40, 620);
  expr(hot.light.intensity, `linear(${heat}, 0, 100, 0, linear(time, 3.4, 5.2, 14, 34))`);
  const tipLight = light('笔尖光', 'point', [960, 640, 0], [1, 0.62, 0.22], 0, 420);
  expr(tipLight.transform.position, 'p = thisComp.node("笔画书写").output("tip");\n[960 + p[0], 630, -p[1]]');
  expr(tipLight.light.intensity, 'thisComp.node("笔画书写").output("drawing") * 46');
  tipLight.outPoint = at(3.7);

  // ===== 控制器与场 =====
  const ctl = add('null', '控制器');
  place(ctl, [200, 120]);
  const hv = slider('热度', 100), shake = slider('震动', 0);
  keys(hv.value, [[0, 100], [3.6, 100], [5.6, 90], [6.43, 82], [6.57, 100], [7.4, 82], [8.03, 80], [8.17, 100], [9.0, 80], [9.93, 76], [10.07, 100], [11.0, 80, 'easy'], [13.6, 0, 'easy']]);
  keys(shake.value, [[0, 0], [6.47, 0], [6.53, 17], [6.93, 0], [8.07, 0], [8.13, 20], [8.57, 0], [9.97, 0], [10.03, 42], [10.77, 0]]);
  ctl.effects.push(hv, shake);

  const fieldIds = [0, 1, 2].map((i) => {
    const f = add('field', `落点场 ${i + 1}`, { fieldType: 'falloff' });
    f.field.radius.value = i === 2 ? 270 : 230;
    f.field.inner.value = 18;
    f.inPoint = at(5.2);
    f.outPoint = DUR;
    return f.id;
  });
  const noiseField = add('field', '热噪场', { fieldType: 'noise' });
  noiseField.field.radius.value = 0;
  noiseField.field.frequency.value = 9;
  keys(noiseField.field.evolution, [[0, 0], [13.6, 3.2]]);
  place(noiseField, [960, 640, 0]);

  // ===== 铁锤（父子层级 + 运动模糊） =====
  const metal = (l, base, metallic, rough, tex) => {
    const m = l.geo.material;
    m.baseColor.value = base; m.metallic.value = metallic; m.roughness.value = rough; m.texture.value = tex;
    return l;
  };
  const prim = (name, shape, dims, pos, bevel = 16) => {
    const l = add('geo', name, { primitive: shape });
    const p = l.geo.primitive;
    if (shape === 'cylinder') { p.radius.value = dims[0]; p.height.value = dims[1]; }
    else { p.width.value = dims[0]; p.height.value = dims[1]; p.depth.value = dims[2] ?? 100; }
    p.bevel.value = bevel;
    return place(l, pos);
  };
  const hammer = metal(prim('锤头', 'rounded', [300, HEAD_H, 224], [2350, 150, 0], 22), [0.27, 0.26, 0.27], 90, 34, 34);
  const band = metal(prim('锤头箍', 'box', [58, HEAD_H + 12, 236], [0, 0, 0], 6), [0.62, 0.45, 0.24], 95, 30, 26);
  const handle = metal(prim('锤柄', 'cylinder', [29, 640], [465, -6, 0]), [0.3, 0.165, 0.075], 0, 58, 85);
  handle.transform.rotation.value = 90;
  band.parent = hammer.id;
  handle.parent = hammer.id;
  for (const l of [hammer, band, handle]) { l.inPoint = at(5.2); l.outPoint = at(11.4); l.motionBlur = true; }

  // ===== 锻件（节点图输出的几何） =====
  const block = add('geo', '锻件字块');
  block.transform.xRotation.value = -90;
  expr(block.transform.position, `[960, ${GROUND} - thisComp.node("挤出").param("depth") / 2, 0]`);
  block.geo.material.heatField = noiseField.id;
  block.geo.material.heatAmount.value = 80;
  block.geo.material.sideCool.value = 92;
  block.geo.material.metallic.value = 92;
  block.geo.material.texture.value = 46;
  expr(block.geo.material.emissive, `h = ${heat};\nh > 45 ? linear(h, 45, 100, 24, 96) : linear(h, 0, 45, 0, 24)`);
  expr(block.geo.material.emissiveColor, `linear(${heat}, 30, 100, [0.7, 0.08, 0.01], [1, 0.42, 0.07])`);
  expr(block.geo.material.baseColor, `h = ${heat};\nh > 40 ? linear(h, 40, 100, [0.36, 0.24, 0.22], [0.34, 0.12, 0.05]) : linear(h, 0, 40, [0.68, 0.69, 0.72], [0.36, 0.24, 0.22])`);
  expr(block.geo.material.roughness, `linear(${heat}, 0, 100, 27, 52)`);

  // ===== 米字格 =====
  const grid = add('shape', '米字格', { fillOn: false, strokeOn: true, stroke: [0.85, 0.36, 0.12], strokeWidth: 3 });
  const R = 372;
  grid.shape.items.push(newShapeItem(project, 'rect', { size: [R * 2, R * 2] }));
  for (const seg of [[[-R, -R], [R, R]], [[R, -R], [-R, R]], [[-R, 0], [R, 0]], [[0, -R], [0, R]]]) grid.shape.items.push(newShapeItem(project, 'path', { path: [makePath(seg, false)] }));
  flat(grid);
  place(grid, [960, GROUND - 1.5, 0]);
  grid.outPoint = at(4.8);
  keys(grid.transform.opacity, [[0, 62], [3.5, 62, 'easy'], [4.7, 0, 'easy']]);

  // ===== 铁砧 =====
  const horn = prim('砧角', 'box', [100, 100, 100], [414, 800, 0]);
  const face = metal(prim('铁砧面', 'rounded', [1160, 200, 820], [990, GROUND + 100, 0], 18), [0.2, 0.18, 0.175], 72, 52, 38);
  metal(prim('铁砧腰', 'box', [600, 210, 520], [990, 1005, 0], 24), [0.12, 0.105, 0.1], 70, 60, 50);
  metal(prim('铁砧座', 'box', [940, 130, 700], [990, 1170, 0], 24), [0.11, 0.095, 0.09], 66, 64, 50);
  const floor = metal(prim('地面', 'plane', [5600, 4400], [960, 1236, 0]), [0.075, 0.055, 0.045], 0, 86, 55);
  floor.transform.xRotation.value = -90;
  floor.castShadow = false;
  metal(horn, [0.19, 0.17, 0.165], 72, 50, 38);

  // ===== 隐藏的源数据层 =====
  const source = add('text', '字源（改这里换字）', { text: ch, font: 'stroke', size: 300 });
  source.visible = false;
  const hornPath = add('shape', '砧角轮廓', {});
  hornPath.shape.items.push(newShapeItem(project, 'path', {
    path: [{
      v: [[8, -100], [-250, -90], [-392, -52], [-262, -18], [-90, 40], [8, 92]],
      i: [[0, 0], [110, -4], [6, -24], [-72, 2], [-40, -30], [0, 0]],
      o: [[-110, 0], [-84, 6], [-6, 22], [76, 4], [30, 24], [0, 0]],
      c: true,
    }],
  }));
  hornPath.visible = false;
  horn.geo.source = { type: 'layer', layerId: hornPath.id };
  horn.geo.extrude.depth.value = 330;
  horn.geo.extrude.bevel.value = 56;

  // ===== 节点图 =====
  const g = comp.graph;
  const node = (type, name, x, y, inputs = {}) => {
    const n = createNode(project, type, x, y);
    n.name = name;
    n.inputs = inputs;
    g.nodes[n.id] = n;
    return n;
  };
  const link = (n, port) => ({ node: n.id, port });
  const textIn = node('textIn', '文字输入', 0, 0);
  textIn.params.layer = source.id;
  const writing = node('writing', '笔画书写', 220, 0, { text: link(textIn, 'text') });
  writing.params.size.value = GLYPH;
  keys(writing.params.progress, [[0, WRITE_FROM], [WRITE_END, 100]]);
  const offset = node('offset', '笔画加厚', 440, 0, { geo: link(writing, 'geo') });
  offset.params.amount.value = 0;
  keys(offset.params.amount, [[3.6, 0, 'easy'], [4.8, 8, 'easy']]);
  const extrude = node('extrude', '挤出', 660, 0, { geo: link(offset, 'geo') });
  keys(extrude.params.depth, [[0, 7], [3.6, 7, 'easy'], [5.2, DEPTH[0], 'easy']]);
  keys(extrude.params.bevel, [[0, 2.5], [3.6, 2.5, 'easy'], [5.2, 11, 'easy']]);
  HIT.forEach((t, i) => {
    K(extrude.params.depth, t, DEPTH[i]);
    K(extrude.params.depth, t + NEXT, DEPTH[i + 1], 'hold');
  });
  extrude.params.segments.value = 3;
  const pinsNode = node('pins', '锻打铺展', 880, 0, { geo: link(extrude, 'geo') });
  const pinList = pinsNode.params.pins;
  HIT.forEach((t, i) => {
    const pin = newPin(project, [0, 0]);
    pin.name = `落点图钉 ${i + 1}`;
    pin.radius = 96;
    keys(pin.scale, [[t, 100, 'easy'], [t + NEXT, i === 2 ? 146 : 134, 'easy']]);
    keys(pin.rotation, [[t, 0, 'easy'], [t + NEXT, [3, -4, 2][i], 'easy']]);
    pinList.push(pin);
  });
  for (const [x, y] of [[-330, -330], [330, -330], [-330, 330], [330, 330]]) {
    const pin = newPin(project, [x, y]);
    pin.name = '固定图钉';
    pinList.push(pin);
  }
  let prev = pinsNode;
  HIT.forEach((t, i) => {
    const fin = node('fieldIn', `落点场输入 ${i + 1}`, 990 + i * 220, 320);
    fin.params.layer = fieldIds[i];
    const def = node('fieldDeform', `落点凹陷 ${i + 1}`, 1100 + i * 220, 0, { geo: link(prev, 'geo'), field: link(fin, 'field') });
    def.params.vector.value = [0, 1, 0];
    def.params.strength.value = 0;
    keys(def.params.strength, [[t, 0], [t + NEXT, i === 2 ? 26 : 18]]);
    keys(def.params.squash, [[t, 0], [t + NEXT, i === 2 ? 52 : 42]]);
    prev = def;
  });
  const out = node('output', '几何输出', 1780, 0, { geo: link(prev, 'geo') });
  block.geo.source = { type: 'node', nodeId: out.id };

  // ===== 粒子参数 =====
  const emitter = (layer, type, name, cfg) => {
    const e = newEmitter(project, type);
    e.name = name;
    for (const [k, v] of Object.entries(cfg)) {
      if (e[k] && typeof e[k] === 'object' && 'k' in e[k]) e[k].value = v;
      else e[k] = v;
    }
    layer.particles.emitters.push(e);
    return e;
  };
  const tune = (layer, cfg) => {
    const p = layer.particles;
    for (const [k, v] of Object.entries(cfg)) {
      if (p[k] && typeof p[k] === 'object' && 'k' in p[k]) p[k].value = v;
      else p[k] = v;
    }
  };

  // 锻打火星：从当前变形后的锻件表面发射，撞击锤头与铁砧反弹并二次飞溅
  [260, 320, 640].forEach((count, i) => {
    emitter(sparks, 'surface', `第${'一二三'[i]}锤迸溅`, {
      source: block.id, weightField: fieldIds[i], rate: 0, bursts: [{ t: at(HIT[i] + 0.07), count }],
      speed: i === 2 ? 940 : 760, speedVar: 62, spread: 78, life: i === 2 ? 1 : 0.75, lifeVar: 50, size: i === 2 ? 7 : 6, useNormal: true,
    });
  });
  tune(sparks, {
    gravity: [0, 1700, 0], drag: 1.3, shape: 'streak', intensity: 330, streak: 1.5, sizeEnd: 30, maxParticles: 2600, seed: 11,
    colorStart: [1, 0.95, 0.74], colorMid: [1, 0.56, 0.1], colorEnd: [0.6, 0.08, 0.01],
  });
  sparks.particles.trail.length.value = 0.06;
  sparks.particles.trail.width.value = 52;
  const col = sparks.particles.collision;
  col.on = true;
  col.colliders = [block.id, face.id, hammer.id];
  col.restitution.value = 36;
  col.friction.value = 32;
  col.secondary = true;
  col.secondaryCount.value = 2;
  col.secondarySpeed.value = 34;
  col.secondaryLife.value = 46;
  sparks.inPoint = at(6.4);

  // 笔尖火花：发射点跟随节点图输出的笔尖位置
  const tipE = emitter(brushSpark, 'point', '笔尖', { rate: 150, speed: 230, speedVar: 60, spread: 74, life: 0.36, lifeVar: 50, size: 4.2, direction: [0, -1, 0], endTime: at(3.55) });
  expr(tipE.position, 'p = thisComp.node("笔画书写").output("tip");\n[960 + p[0], 688, -p[1]]');
  expr(tipE.rate, 'thisComp.node("笔画书写").output("drawing") * 170');
  tune(brushSpark, { gravity: [0, 760, 0], drag: 1.4, intensity: 280, maxParticles: 500, seed: 3 });
  brushSpark.particles.trail.length.value = 0.05;
  brushSpark.outPoint = at(4.2);

  // 炉火余烬：受热噪场扰动缓慢上升
  emitter(embers, 'point', '左侧余烬', { position: [330, 900, 120], direction: [0.2, -1, 0], rate: 9, speed: 110, speedVar: 50, spread: 42, life: 2.8, lifeVar: 30, size: 3.6, endTime: at(10.2) });
  emitter(embers, 'point', '右侧余烬', { position: [1660, 920, 260], direction: [-0.25, -1, 0], rate: 7, speed: 95, speedVar: 50, spread: 42, life: 2.8, lifeVar: 30, size: 3.2, endTime: at(10.2) });
  tune(embers, { gravity: [0, -55, 0], drag: 0.8, intensity: 165, shape: 'streak', streak: 1.4, maxParticles: 300, seed: 5, colorStart: [1, 0.7, 0.3], colorMid: [1, 0.4, 0.08], colorEnd: [0.4, 0.05, 0.01] });
  embers.particles.trail.on = false;
  embers.particles.fields = [{ id: uid(project, 'pf'), layer: noiseField.id, strength: P('num', 230) }];
  embers.outPoint = at(13.8);

  // 淬火蒸汽
  const steamE = emitter(steam, 'surface', '锻件表面', { source: block.id, rate: 0, speed: 70, speedVar: 50, spread: 34, life: 1.35, lifeVar: 30, size: 26, useNormal: true });
  keys(steamE.rate, [[11.0, 0], [11.3, 110], [12.1, 0]]);
  tune(steam, { gravity: [0, -130, 0], drag: 1.1, blend: 'normal', shape: 'dot', intensity: 72, sizeEnd: 330, opacityStart: 9, opacityEnd: 0, maxParticles: 400, seed: 9, colorStart: [0.78, 0.74, 0.72], colorMid: [0.6, 0.62, 0.68], colorEnd: [0.42, 0.45, 0.52] });
  steam.particles.trail.on = false;
  steam.inPoint = at(11.0);
  steam.outPoint = at(13.9);

  // ===== 落点相关关键帧 =====
  placeStrikes(comp, strikeSpots(ch));

  // ===== 音色层 =====
  const audio = (name, instrument, notes, cfg = {}) => {
    const l = add('audio', name, { instrument });
    l.audio.notes = notes;
    for (const [k, v] of Object.entries(cfg)) l.audio[k].value = v;
    return l;
  };
  audio('弦垫铺底', 'pad', '0:D3:0.7:4.9 5.2:C3:0.6:4.4 10.2:D3:0.85:3.6', { attack: 0.6, release: 1.0, gain: 62, brightness: 42 });
  audio('运笔声', 'brush', brushNotes(ch), { gain: 78, reverb: 12 });
  audio('起句拨弦', 'pluck', '0:D4:0.55 1.15:A4:0.45 2.3:F4:0.5 3.45:D5:0.55 12.2:D4:0.5 12.5:F4:0.45 12.8:A4:0.5 13.1:D5:0.55', { gain: 58, reverb: 40 });
  audio('炉风', 'whoosh', '3.5:x:0.85:1.9', { gain: 70 });
  audio('蓄力鼓', 'taiko', '3.6:A1:0.7 5.93:D2:0.3 6.2:D2:0.45 7.6:D2:0.35 7.84:D2:0.55 9.2:D2:0.35 9.45:D2:0.5 9.67:D2:0.65 9.83:D2:0.75', { gain: 76 });
  audio('铁砧锤击', 'anvil', `${at(HIT[0]).toFixed(3)}:A4:0.8:0.9 ${at(HIT[1]).toFixed(3)}:G4:0.9:1.0 ${at(HIT[2]).toFixed(3)}:D4:1:1.8`, { gain: 92, brightness: 62, reverb: 34 });
  audio('落锤重低音', 'boom', `${at(HIT[0]).toFixed(3)}:D1:0.75:0.9 ${at(HIT[1]).toFixed(3)}:D1:0.85:1.0 ${at(HIT[2]).toFixed(3)}:C1:1:2.2`, { gain: 92 });
  audio('火星迸溅声', 'spark', '6.57:x:0.7:0.5 8.17:x:0.8:0.6 10.07:x:1:0.95', { gain: 66 });
  audio('淬火嘶声', 'hiss', '11.05:x:0.8:2.1', { gain: 66 });
  audio('收束磬音', 'bell', '12.1:D5:0.6:2.6 13.05:A5:0.32:1.8', { gain: 60, reverb: 48, attack: 0.01 });

  return project;
}
