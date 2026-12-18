// 15 秒示例动画「锻字」：全部由编辑器相同机制（图层/关键帧/表达式/节点/材质/模拟/音色）构建
import {
  createProject, createComp, createLayer, createProp, createKey,
  createShapeGroup, createPathItem, createFillItem, createStrokeItem, createTrimItem,
  createEffect, createMask,
} from '../core/model.js';
import { createField, createPin } from '../sim/fields.js';
import { createEmitter } from '../sim/particles.js';
import { createNode, createConnection, NODE_TYPES } from '../nodes/graph.js';
import { rectPath, ellipsePath, splitIntoChunks, pathFromPoints } from '../geom/path.js';
import { layoutText, textToContours } from '../text/text.js';
import { setKeyAt, sortKeys } from '../core/props.js';
import { m2compose, m2mul, m2invert, m2decompose, hexToRgba, uid, deepClone } from '../core/util.js';

// ---- 关键帧辅助 ----
function key(prop, time, value, opts = {}) {
  const k = createKey(time, value, opts);
  prop.keys.push(k);
  prop.animated = true;
  sortKeys(prop);
  return k;
}
function keys(prop, list) {
  for (const [t, v, opts] of list) key(prop, t, v, opts || {});
  sortKeys(prop);
}
const EASE = { tOut: { x: 0.3, y: 0 }, tIn: { x: 0.3, y: 0 } };
const EASE_OUT = { tOut: { x: 0.2, y: 0.6 }, tIn: { x: 0.3, y: 1 } };
const HOLD = { outI: 'hold', inI: 'hold' };
const LINEAR = { outI: 'linear', inI: 'linear' };

// 保持当前画面地设置父级
export function parentKeepWorld(comp, child, parent, time, evalFn) {
  const pw = evalFn(parent);
  const cw = evalFn(child);
  const local = m2mul(m2invert(pw), cw);
  const dec = m2decompose(local);
  child.transform.position.value = dec.position;
  child.transform.rotation.value = dec.rotation;
  child.transform.scale.value = dec.scale;
  child.parent = parent.id;
}

export function buildDemoProject() {
  const project = createProject('锻字 · 示例工程');
  project.settings.demoChar = '火';

  // ================= 铁锤预合成 =================
  const hammer = createComp('铁锤预合成', 900, 900, 30, 1.6);
  hammer.transparentBg = true;
  hammer.bg = '#000000';
  const hNull = createLayer('null', '挥锤', hammer);
  hNull.transform.position.value = [450, 300];
  keys(hNull.transform.rotation, [
    [0, 95, EASE], [0.35, 80, EASE], [0.55, 155, { tOut: { x: 0.15, y: 0.7 }, tIn: { x: 0.2, y: 1 } }],
    [0.7, 138, EASE_OUT], [1.0, 100, EASE], [1.6, 95, EASE],
  ]);
  hammer.layers.unshift(hNull);

  const hHandle = createLayer('solid3d', '锤柄', hammer);
  hHandle.solid.sourceType.value = 'self';
  hHandle.solid.selfPath.value = rectPath(435, 60, 30, 240);
  hHandle.solid.depth.value = 30;
  hHandle.solid.bevelSize.value = 3;
  hHandle.solid.bevelThickness.value = 3;
  hHandle.material.baseColor.value = '#7a5535';
  hHandle.material.metalness.value = 0.0;
  hHandle.material.roughness.value = 0.85;
  hHandle.transform.position.value = [0, 0];
  hammer.layers.unshift(hHandle);

  const hHead = createLayer('solid3d', '锤头', hammer);
  hHead.solid.sourceType.value = 'self';
  hHead.solid.selfPath.value = rectPath(330, 20, 240, 110);
  hHead.solid.depth.value = 110;
  hHead.solid.bevelSize.value = 6;
  hHead.solid.bevelThickness.value = 6;
  hHead.material.baseColor.value = '#c8ccd4';
  hHead.material.metalness.value = 0.92;
  hHead.material.roughness.value = 0.25;
  hHead.transform.position.value = [0, 0];
  hammer.layers.unshift(hHead);

  // 父级（保持画面）：子层跟随「挥锤」空对象旋转
  const propVal = (p) => (p.animated && p.keys.length ? p.keys[0].value : p.value);
  const evalM2 = (layer) => m2compose(
    propVal(layer.transform.anchor), propVal(layer.transform.position),
    propVal(layer.transform.scale), propVal(layer.transform.rotation));
  parentKeepWorld(hammer, hHandle, hNull, 0, evalM2);
  parentKeepWorld(hammer, hHead, hNull, 0, evalM2);
  project.comps.push(hammer);

  // ================= 主合成 =================
  const comp = createComp('锻字·主合成', 1920, 1080, 30, 15);
  comp.bg = '#0d0a08';
  comp.motionBlur = { on: true, shutterAngle: 170, shutterPhase: 0 };
  comp.workStart = 0; comp.workEnd = 15; comp.loop = true;
  project.comps.push(comp);
  project.activeComp = comp.id;

  const L = {}; // 图层引用
  const add = (layer, top = true) => {
    if (top) comp.layers.unshift(layer); else comp.layers.push(layer);
    L[layer.name] = layer;
    return layer;
  };

  // ---- 空对象：温度控制 ----
  const temp = createLayer('null', '温度控制', comp);
  temp.transform.rotation.exprOn = true;
  temp.transform.rotation.expr = '100 * linear(time, 3.8, 4.8, 0, 1) * (1 - ease(time, 11.2, 14.0, 0, 1))';
  add(temp, false);

  // ---- 文字源（隐藏，驱动字形/字块/笔画/节点）----
  const src = createLayer('text', '字源', comp);
  src.text.content.value = '火';
  src.text.fontSize.value = 620;
  src.text.fontWeight.value = '900';
  src.text.fontFamily.value = '"SimHei","Microsoft YaHei",sans-serif';
  src.text.align.value = 'center';
  src.text.color.value = '#ffffff';
  src.transform.position.value = [960, 110];
  src.visible = false;
  src.motionBlur = false;
  add(src, false);

  // 字形轮廓（用于笔画分块）
  const srcVals = {
    content: '火', fontFamily: src.text.fontFamily.value, fontSize: 620, fontWeight: '900',
    lineHeight: 1.25, letterSpacing: 0, align: 'center',
  };
  const srcLayout = layoutText(srcVals);
  const glyphPath = textToContours(srcVals, srcLayout);

  // ---- 形状层：笔画（写成阶段；笔画分块由「字源」文字动态派生，换字自动重生成）----
  const strokes = createLayer('shape', '笔画', comp);
  strokes.transform.position.value = [960, 110];
  strokes.strokeFromText = {
    sourceLayer: '字源',
    chunkCount: 7,
    trims: [],
    strokeColor: createProp('color', '#ffd9a0', { name: '颜色' }),
    strokeWidth: createProp('number', 12, { name: '宽度', min: 0.1, max: 500 }),
    strokeOpacity: createProp('number', 100, { name: '不透明度', min: 0, max: 100 }),
  };
  for (let i = 0; i < 7; i++) {
    const trim = {
      start: createProp('number', 0, { name: '起点', min: 0, max: 100 }),
      end: createProp('number', 0, { name: '终点', min: 0, max: 100 }),
      offset: createProp('number', 0, { name: '偏移' }),
    };
    if (i === 0) keys(trim.end, [[0, 55, EASE_OUT], [0.5, 100, EASE_OUT]]);
    else if (i === 1) keys(trim.end, [[0, 20, LINEAR], [0.45, 100, EASE_OUT]]);
    else { const startT = i * 0.40; keys(trim.end, [[startT, 0, LINEAR], [startT + 0.55, 100, EASE_OUT]]); }
    strokes.strokeFromText.trims.push(trim);
  }
  keys(strokes.transform.opacity, [[0, 100], [3.6, 100, EASE], [4.4, 0, EASE], [15, 0]]);
  const strokeGlow = createEffect('glow');
  strokeGlow.params.threshold.value = 0.45;
  strokeGlow.params.radius.value = 26;
  strokeGlow.params.intensity.value = 1.1;
  strokeGlow.params.color.value = '#ff9a3c';
  strokes.effects.push(strokeGlow);
  strokes.motionBlur = false;
  add(strokes, false);

  // ---- 形状层：炉火背景光 ----
  const fire = createLayer('shape', '炉火', comp);
  const fg = createShapeGroup('光晕');
  fg.items.push(createPathItem(ellipsePath(960, 520, 900, 560), '椭圆'));
  const fFill = createFillItem('#331a0c');
  keys(fFill.opacity, [[0, 55], [6.4, 55, EASE], [7.0, 80, EASE], [11.0, 80, EASE], [14.0, 62, EASE], [15, 62]]);
  fg.items.push(fFill);
  fire.content.groups.push(fg);
  const fireBlur = createEffect('blur');
  fireBlur.params.radius.value = 160;
  fire.effects.push(fireBlur);
  fire.motionBlur = false;
  add(fire, false);

  // ---- 节点层：发射面 ----
  const nodeLayer = createLayer('node', '发射面', comp);
  nodeLayer.transform.position.value = [960, 110];
  nodeLayer.visible = false;
  nodeLayer.motionBlur = false;
  {
    const g = nodeLayer.nodeGraph;
    const nSrc = createNode('source-text', 40, 80);
    nSrc.params.layer.value = '字源';
    const nDist = createNode('distribute', 260, 80);
    nDist.params.density.value = 25;
    nDist.params.seed.value = 7;
    nDist.params.mode.value = 'surface';
    const nField = createNode('field', 260, 260);
    nField.params.refField.value = '锤击场';
    const nDeform = createNode('deform', 480, 80);
    const nOut = createNode('output', 700, 80);
    g.nodes.push(nSrc, nDist, nField, nDeform, nOut);
    g.connections.push(
      createConnection(nSrc.id, 'geo', nDist.id, 'geo'),
      createConnection(nDist.id, 'geo', nDeform.id, 'geo'),
      createConnection(nField.id, 'out', nDeform.id, 'field'),
      createConnection(nDeform.id, 'geo', nOut.id, 'geo'),
    );
  }
  add(nodeLayer, false);

  // ---- 三维实体：地面 ----
  const ground = createLayer('solid3d', '地面', comp);
  ground.solid.sourceType.value = 'self';
  ground.solid.selfPath.value = rectPath(-2500, 1000, 7000, 80);
  ground.solid.depth.value = 3200;
  ground.solid.bevelSize.value = 0;
  ground.material.baseColor.value = '#14151a';
  ground.material.metalness.value = 0.05;
  ground.material.roughness.value = 0.95;
  ground.transform.positionZ.value = -1200;
  ground.castShadow = false;
  ground.receiveShadow = true;
  add(ground, false);

  // ---- 三维实体：铁砧 ----
  const anvil = createLayer('solid3d', '铁砧', comp);
  anvil.solid.sourceType.value = 'self';
  anvil.solid.selfPath.value = pathFromPoints([
    { x: 620, y: 1000 }, { x: 1300, y: 1000 }, { x: 1300, y: 940 }, { x: 1150, y: 940 },
    { x: 1080, y: 860 }, { x: 1050, y: 780 }, { x: 1180, y: 762 }, { x: 1180, y: 720 },
    { x: 740, y: 720 }, { x: 740, y: 762 }, { x: 870, y: 780 }, { x: 840, y: 860 },
    { x: 770, y: 940 }, { x: 620, y: 940 },
  ], true);
  anvil.solid.depth.value = 260;
  anvil.solid.bevelSize.value = 8;
  anvil.solid.bevelThickness.value = 8;
  anvil.material.baseColor.value = '#4a4e55';
  anvil.material.metalness.value = 0.75;
  anvil.material.roughness.value = 0.5;
  anvil.transform.positionZ.value = 60;
  anvil.castShadow = true;
  anvil.receiveShadow = true;
  add(anvil, false);

  // ---- 三维实体：字块 ----
  const block = createLayer('solid3d', '字块', comp);
  block.solid.sourceType.value = 'text';
  block.solid.sourceLayer.value = '字源';
  block.transform.position.value = [960, 110];
  keys(block.solid.depth, [[0, 0.5], [3.7, 0.5, EASE], [5.2, 90, EASE], [15, 90]]);
  block.solid.bevelSize.value = 5;
  block.solid.bevelThickness.value = 5;
  block.material.baseColor.value = '#6a6f78';
  block.material.metalness.value = 0.85;
  block.material.roughness.exprOn = true;
  block.material.roughness.expr = '0.3 + 0.25 * linear(thisComp.layer("温度控制").transform.rotation.valueAtTime(time - 0.6), 0, 100, 1, 0)';
  keys(block.material.emissionColor, [
    [0, '#ffcf8a'], [4.5, '#ff9a3c', EASE], [6.5, '#ff5a08', EASE], [11.0, '#ff5a1f', EASE], [14.0, '#ff3b1f', EASE], [15, '#ff3b1f'],
  ]);
  block.material.emissionIntensity.exprOn = true;
  block.material.emissionIntensity.expr = 'linear(thisComp.layer("温度控制").transform.rotation, 0, 100, 0, 3.2)';
  keys(block.material.opacity, [[0, 0], [3.5, 0, EASE], [4.3, 1, EASE], [15, 1]]);
  block.castShadow = true;
  block.receiveShadow = true;
  // 图钉：锤击挤压
  const pin = createPin('锤击挤压');
  keys(pin.position, [[0, [880, 270], HOLD], [8.39, [1040, 290], HOLD], [9.99, [960, 250], HOLD]]);
  keys(pin.scale, [
    [0, [100, 100]], [6.79, [100, 100], LINEAR], [6.84, [90, 97], EASE_OUT], [7.2, [100, 100], EASE],
    [8.39, [100, 100], LINEAR], [8.44, [90, 97], EASE_OUT], [8.8, [100, 100], EASE],
    [9.99, [100, 100], LINEAR], [10.04, [90, 97], EASE_OUT], [10.4, [100, 100], EASE], [15, [100, 100]],
  ]);
  pin.radius.value = 220;
  block.pins.push(pin);
  add(block, false);

  // ---- 预合成实例：铁锤 ----
  const mkHammer = (name, inP, outP, pos, scale, remap) => {
    const h = createLayer('precomp', name, comp);
    h.refComp = hammer.id;
    h.inPoint = inP; h.outPoint = outP;
    h.transform.position.value = pos;
    h.transform.scale.value = scale;
    h.is3D = true;
    h.transform.positionZ.value = 30;
    if (remap) keys(h.timeRemap, remap);
    h.motionBlur = true;
    add(h, false);
    return h;
  };
  mkHammer('铁锤A·一', 6.25, 7.85, [581, -7], [55, 55], null);
  mkHammer('铁锤B', 7.85, 9.45, [1340, 13], [-55, 55], null);
  mkHammer('铁锤A·二', 9.45, 11.15, [660, -27], [55, 55], [
    [9.45, 0, LINEAR], [9.85, 0.38, EASE], [10.0, 0.55, LINEAR], [10.3, 0.66, EASE_OUT], [11.15, 1.6, EASE],
  ]);

  // ---- 粒子：火星 ----
  const sparks = createLayer('particle', '火星', comp);
  const em = createEmitter('表面发射');
  em.type.value = 'surface';
  em.sourceLayer.value = '发射面';
  keys(em.rate, [
    [0, 0], [6.4, 0, LINEAR], [6.78, 0, LINEAR], [6.82, 900, EASE_OUT], [7.1, 90, EASE],
    [8.38, 90, LINEAR], [8.42, 900, EASE_OUT], [8.7, 90, EASE],
    [9.98, 90, LINEAR], [10.02, 900, EASE_OUT], [10.3, 70, EASE], [11.0, 0, EASE], [15, 0],
  ]);
  em.velocity.value = [0, -320, -220];
  em.spread.value = 340;
  em.motionFactor.value = 1;
  sparks.particles.emitters.push(em);
  sparks.particles.gravity.value = [0, 980, 0];
  sparks.particles.drag.value = 0.5;
  sparks.particles.seed.value = 7;
  sparks.particles.lifetime.value = [0.5, 1.3];
  sparks.particles.sizeOverLife.value = [3.5, 0.4];
  sparks.particles.colorOverLife.value = '#ffd28a';
  sparks.particles.colorOverLifeEnd.value = '#ff3b1f';
  sparks.particles.opacityOverLife.value = [1, 0];
  sparks.particles.additive = true;
  sparks.particles.collision = {
    enabled: true,
    targets: [ground.id, block.id, anvil.id],
    restitution: 0.35, friction: 0.4,
    secondary: 2, secondaryChance: 0.3, colorShift: true,
  };
  sparks.particles.trails = { enabled: true, length: 16, width: 2.2, color: '#ffb35c', fade: true };
  add(sparks, false);

  // ---- 合成内空间场 ----
  const hitField = createField('pressure', '锤击场');
  keys(hitField.position, [[0, [880, 270], HOLD], [8.39, [1040, 290], HOLD], [9.99, [960, 250], HOLD]]);
  hitField.positionZ.value = 0;
  hitField.radius.value = 200;
  keys(hitField.strength, [
    [0, 0], [6.79, 0, LINEAR], [6.84, 45, EASE_OUT], [7.35, 0, EASE],
    [8.39, 0, LINEAR], [8.44, 45, EASE_OUT], [8.95, 0, EASE],
    [9.99, 0, LINEAR], [10.04, 45, EASE_OUT], [10.55, 0, EASE], [15, 0],
  ]);
  hitField.direction.value = 'in';
  comp.fields.push(hitField);
  const noiseField = createField('noise', '火星扰动');
  noiseField.position.value = [960, 450];
  noiseField.radius.value = 700;
  noiseField.strength.value = 26;
  noiseField.frequency.value = 0.008;
  noiseField.seed.value = 3;
  comp.fields.push(noiseField);
  block.fields = [hitField.id];
  sparks.particles.fields = [hitField.id, noiseField.id];

  // ---- 灯光 ----
  const keyLight = createLayer('light', '主光', comp);
  keyLight.light.lightType.value = 'directional';
  keyLight.light.direction.value = [-0.45, -0.75, -0.5];
  keyLight.light.color.value = '#ffcf9e';
  keys(keyLight.light.intensity, [
    [0, 1.3], [6.79, 1.3, LINEAR], [6.83, 2.8, EASE_OUT], [7.1, 1.3, EASE],
    [8.39, 1.3, LINEAR], [8.43, 2.8, EASE_OUT], [8.7, 1.3, EASE],
    [9.99, 1.3, LINEAR], [10.03, 2.8, EASE_OUT], [10.3, 1.3, EASE], [11.5, 1.3, EASE], [13.2, 2.6, EASE_OUT], [15, 2.6],
  ]);
  keyLight.light.castShadow.value = true;
  add(keyLight, false);

  const rimLight = createLayer('light', '轮廓光', comp);
  rimLight.light.lightType.value = 'point';
  rimLight.transform.position.value = [1520, 260];
  rimLight.transform.positionZ.value = 520;
  rimLight.light.color.value = '#7fb0ff';
  keys(rimLight.light.intensity, [[0, 16], [11.5, 16, EASE], [13.2, 26, EASE_OUT], [15, 26]]);
  rimLight.light.range.value = 1700;
  rimLight.light.castShadow.value = false;
  add(rimLight, false);

  const flashLight = createLayer('light', '锤击闪光', comp);
  flashLight.light.lightType.value = 'point';
  keys(flashLight.transform.position, [[0, [880, 270], HOLD], [8.39, [1040, 290], HOLD], [9.99, [960, 250], HOLD]]);
  flashLight.transform.positionZ.value = -150;
  flashLight.light.color.value = '#ffb060';
  keys(flashLight.light.intensity, [
    [0, 0], [6.79, 0, LINEAR], [6.82, 26, EASE_OUT], [7.0, 0, EASE],
    [8.39, 0, LINEAR], [8.42, 26, EASE_OUT], [8.6, 0, EASE],
    [9.99, 0, LINEAR], [10.02, 26, EASE_OUT], [10.2, 0, EASE], [15, 0],
  ]);
  flashLight.light.range.value = 950;
  flashLight.light.castShadow.value = false;
  add(flashLight, false);

  const emberLight = createLayer('light', '余烬', comp);
  emberLight.light.lightType.value = 'point';
  emberLight.transform.position.value = [960, 860];
  emberLight.transform.positionZ.value = 260;
  emberLight.light.color.value = '#ff7a2a';
  keys(emberLight.light.intensity, [[0, 2.5, EASE], [0.5, 4.2, EASE]]);
  emberLight.light.intensity.exprOn = true;
  emberLight.light.intensity.expr = 'loopOut("pingpong")';
  emberLight.light.range.value = 750;
  emberLight.light.castShadow.value = false;
  add(emberLight, false);

  // ---- 摄像机 ----
  const cam = createLayer('camera', '摄影机', comp);
  keys(cam.transform.position, [
    [0, [900, 430], EASE], [3.4, [920, 420], EASE], [5.6, [960, 430], EASE],
    [6.4, [985, 415], EASE], [11.0, [975, 430], EASE], [13.8, [960, 420], EASE_OUT], [15, [960, 420]],
  ]);
  keys(cam.transform.positionZ, [
    [0, -1080, EASE], [3.4, -950, EASE], [5.6, -1250, EASE],
    [6.4, -1320, EASE], [11.0, -1220, EASE], [13.8, -1450, EASE_OUT], [15, -1450],
  ]);
  keys(cam.camera.pointOfInterest, [
    [0, [930, 470, 20], EASE], [3.4, [935, 450, 10], EASE], [5.6, [960, 450, 40], EASE],
    [6.4, [965, 430, 40], EASE], [11.0, [960, 440, 40], EASE], [13.8, [960, 480, 60], EASE_OUT], [15, [960, 480, 60]],
  ]);
  keys(cam.camera.fov, [[0, 40, EASE], [5.6, 40, EASE], [13.8, 42, EASE_OUT], [15, 42]]);
  keys(cam.camera.focusDistance, [[0, 1100, EASE], [5.6, 1200, EASE], [11.0, 1050, EASE], [13.8, 1500, EASE_OUT], [15, 1500]]);
  keys(cam.camera.aperture, [[0, 2.2, EASE], [5.6, 4.0, EASE], [13.8, 5.6, EASE_OUT], [15, 5.6]]);
  cam.transform.position.exprOn = true;
  cam.transform.position.expr = 'value + (wiggle(7, 22) - value) * (linear(time, 6.5, 6.8, 0, 1) - linear(time, 10.2, 10.6, 0, 1))';
  add(cam, false);

  // ---- 字幕 ----
  const mkCaption = (name, text, inP, outP, startOpacity = 0) => {
    const c = createLayer('text', name, comp);
    c.text.content.value = text;
    c.text.fontSize.value = 42;
    c.text.fontWeight.value = '700';
    c.text.letterSpacing.value = 8;
    c.text.align.value = 'left';
    c.text.color.value = '#c9b08a';
    c.transform.position.value = [150, 962];
    c.screenSpace = true;
    c.inPoint = inP; c.outPoint = outP;
    c.motionBlur = false;
    // 文字动画器：逐字浮现
    const anim = {
      id: uid('anim'), name: '逐字浮现', enabled: true, unit: 'char',
      start: createProp('number', 0, { name: '起点' }),
      end: createProp('number', 99, { name: '终点' }),
      offset: createProp('number', 0, { name: '偏移' }),
      softness: createProp('number', 2.5, { name: '软边' }),
      properties: {
        opacity: { on: true, amount: createProp('number', 100, { name: '不透明度', min: 0, max: 100 }) },
        position: { on: true, amount: createProp('vector2', [0, 0], { name: '位移' }) },
        rotation: { on: false, amount: createProp('number', 0, { name: '旋转' }) },
        scale: { on: false, amount: createProp('number', 100, { name: '缩放' }) },
      },
    };
    keys(anim.properties.opacity.amount, [[inP, startOpacity, EASE_OUT], [inP + 0.55, 100, EASE_OUT]]);
    keys(anim.properties.position.amount, [[inP, [0, 26], EASE_OUT], [inP + 0.65, [0, 0], EASE_OUT]]);
    c.text.animators.push(anim);
    keys(c.transform.opacity, [[inP, 100], [outP - 0.35, 100, EASE], [outP, 0, EASE]]);
    add(c, false);
    return c;
  };
  mkCaption('字幕·壹', '壹 · 写成', 0, 3.5, 55);
  mkCaption('字幕·贰', '贰 · 成块', 3.6, 6.3);
  mkCaption('字幕·叁', '叁 · 锻打', 6.4, 11.1);
  mkCaption('字幕·肆', '肆 · 冷却', 11.3, 14.1);

  // ---- 角标 ----
  const mark = createLayer('text', '角标', comp);
  mark.text.content.value = '锻字 · 火';
  mark.text.fontSize.value = 30;
  mark.text.align.value = 'right';
  mark.text.color.value = '#7a6a58';
  mark.text.letterSpacing.value = 4;
  mark.transform.position.value = [1790, 1002];
  mark.screenSpace = true;
  mark.motionBlur = false;
  keys(mark.transform.opacity, [[0, 0], [13.0, 0, EASE], [13.9, 75, EASE_OUT], [15, 75]]);
  add(mark, false);

  // ---- 调整层：暗角 ----
  const vig = createLayer('adjustment', '暗角', comp);
  const vm = createMask('暗角蒙版');
  vm.path.value = ellipsePath(960, 540, 1260, 840);
  vm.inverted = true;
  vm.feather.value = 300;
  vig.masks.push(vm);
  const vigHsb = createEffect('hsb');
  vigHsb.params.brightness.value = -30;
  vig.effects.push(vigHsb);
  vig.motionBlur = false;
  add(vig); // 置顶

  // ---- 音色图层 ----
  const mkAudio = (name, synth, inP, outP, params) => {
    const a = createLayer('audio', name, comp);
    a.audio.synth.value = synth;
    a.inPoint = inP; a.outPoint = outP;
    for (const [k, v] of Object.entries(params)) {
      if (a.audio[k]) a.audio[k].value = v;
    }
    add(a, false);
    return a;
  };
  mkAudio('环境低鸣', 'pad', 0, 15, { freq: 55, gain: 0.22, attack: 1.5, decay: 15, filterFreq: 320 });
  mkAudio('笔触', 'pluck', 0, 3.6, { freq: 920, gain: 0.12, decay: 0.12, triggers: '0.15,0.57,0.99,1.41,1.83,2.25,2.67' });
  mkAudio('成块风声', 'whoosh', 3.6, 4.8, { freq: 500, gain: 0.3, attack: 0.3, decay: 0.8, filterFreq: 900 });
  mkAudio('定型闷响', 'clang', 4.3, 5.5, { freq: 98, gain: 0.5, decay: 0.5, triggers: '4.4', filterFreq: 500 });
  mkAudio('挥锤风声', 'whoosh', 6.2, 10.6, { freq: 700, gain: 0.32, attack: 0.05, decay: 0.25, triggers: '6.55,8.15,9.75', filterFreq: 1400 });
  mkAudio('锤击金属声', 'clang', 6.7, 10.6, { freq: 320, gain: 0.85, decay: 0.5, triggers: '6.8,8.4,10.0', filterFreq: 2400 });
  mkAudio('火星滋滋', 'crackle', 6.4, 11.4, { gain: 0.2, filterFreq: 3200 });
  mkAudio('冷却嘶声', 'hiss', 11.2, 14.4, { gain: 0.28, attack: 0.2, decay: 3.0, filterFreq: 2600 });

    // 规范图层顺序（索引 0 为最顶层）
  const order = ['暗角','角标','字幕·肆','字幕·叁','字幕·贰','字幕·壹','火星','字块','铁锤A·二','铁锤B','铁锤A·一','铁砧','地面','发射面','笔画','炉火','字源','温度控制','摄影机','主光','轮廓光','锤击闪光','余烬','环境低鸣','笔触','成块风声','定型闷响','挥锤风声','锤击金属声','火星滋滋','冷却嘶声'];
  comp.layers.sort((a, b) => {
    const ia = order.indexOf(a.name), ib = order.indexOf(b.name);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
  return project;
}
