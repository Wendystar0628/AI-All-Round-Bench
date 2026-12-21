// 示例工程「锻字」与工程辅助函数
import { makeProp, makeKey, cloneVal, sortKeys } from './anim.js';
import { newNode, newEdge, NODE_DEFS } from './nodes.js';
import { uid } from './util.js';

const P = (v, opts = {}) => makeProp(v, opts);

export function keysFrom(prop, list, opts = {}) {
  prop.value = cloneVal(list[0][1]);
  prop.keys = list.map(([t, v]) => {
    const k = makeKey(t, v);
    if (opts.handle === 'flat') {
      k.in = { interp: 'bezier', dt: opts.dt ?? 0.33, dv: 0 };
      k.out = { interp: 'bezier', dt: opts.dt ?? 0.33, dv: 0 };
    } else if (opts.handle === 'soft') {
      const dv = opts.dv ?? 0.36;
      k.in = { interp: 'bezier', dt: opts.dt ?? 0.33, dv };
      k.out = { interp: 'bezier', dt: opts.dt ?? 0.33, dv };
    }
    if (opts.holdAt && opts.holdAt.includes(t)) k.out = { interp: 'hold', dt: 0.33, dv: 0 };
    if (opts.spatial) k.spatial = 'smooth';
    return k;
  });
  if (opts.spatial) {
    const ks = prop.keys;
    for (let i = 0; i < ks.length; i++) {
      const k = ks[i], prev = ks[i - 1], next = ks[i + 1];
      if (prev && next) {
        const tx = (next.v[0] - prev.v[0]) / 6, ty = (next.v[1] - prev.v[1]) / 6;
        k.sOut = [tx, ty]; k.sIn = [-tx, -ty];
      } else if (next) {
        k.sOut = [(next.v[0] - k.v[0]) / 3, (next.v[1] - k.v[1]) / 3]; k.sIn = [0, 0];
      } else if (prev) {
        k.sIn = [(prev.v[0] - k.v[0]) / 3, (prev.v[1] - k.v[1]) / 3]; k.sOut = [0, 0];
      }
      k.spatial = 'smooth';
    }
  }
  return prop;
}

function tr(opts = {}) {
  return {
    anchor: P(opts.anchor || [0, 0, 0], { spatial: false }),
    position: P(opts.position || [0, 0, 0]),
    scale: P(opts.scale || [100, 100, 100]),
    rotation: P(opts.rotation ?? 0),
    rotationX: P(opts.rotationX ?? 0),
    rotationY: P(opts.rotationY ?? 0),
    opacity: P(opts.opacity ?? 100),
  };
}

function baseLayer(id, name, type, extra = {}) {
  const { transform: tfIn = {}, opacity, label, ...rest } = extra;
  const tf = { ...tfIn };
  if (opacity !== undefined) tf.opacity = opacity;
  return {
    id, name, type,
    label: label || 'orange',
    enabled: true, locked: false, shy: false, solo: false,
    threeD: false, motionBlur: false,
    inPoint: 0, outPoint: 15,
    parentId: null,
    blendMode: 'normal',
    masks: [], effects: [],
    trackMatte: { layerId: null, type: 'alpha', invert: false },
    transform: tr(tf),
    ...rest,
  };
}

function fxBlur(id, radius) {
  return { id, type: 'gaussianBlur', name: '高斯模糊', enabled: true, radius: P(radius) };
}
function fxGlow(id, { threshold = 0.5, radius = 20, intensity = 0.7 } = {}) {
  return {
    id, type: 'glow', name: '辉光', enabled: true,
    threshold: P(threshold), radius: P(radius), intensity: P(intensity),
  };
}
function fxHsl(id, { hue = 0, saturation = 0, lightness = 0 } = {}) {
  return {
    id, type: 'hsl', name: '色相/饱和度/亮度', enabled: true,
    hue: P(hue), saturation: P(saturation), lightness: P(lightness),
  };
}
function fxShadow(id, { opacity = 55, distance = 14, direction = 135, softness = 10 } = {}) {
  return {
    id, type: 'dropShadow', name: '投影', enabled: true,
    opacity: P(opacity), distance: P(distance), direction: P(direction), softness: P(softness), color: '#000000',
  };
}

export function shapeDefaults() {
  return {
    kind: 'rect', width: 200, height: 140, radius: 12,
    offset: [0, 0],
    path: { closed: true, points: [] },
    fill: '#ff8a3d', fillEnabled: true,
    stroke: '#ffd2a6', strokeEnabled: false, strokeWidth: 2,
    ops: [],
  };
}
export function textDefaults(content = '字') {
  return {
    content, font: 'forge', size: 220, lineHeight: 1.1, align: 'center', tracking: 0,
    fill: '#ffb36b', fillEnabled: true, strokeEnabled: false, stroke: '#ffe0b8', strokeWidth: 3,
    writeProgress: P(100), animators: [],
  };
}
export function particlesDefaults() {
  return {
    seed: 73, simDt: 1 / 90,
    emitters: [
      {
        id: uid('em'), name: '发射器 1', kind: 'continuous', sourceNodeId: '', sourceLayerId: '',
        rate: 28, start: 0, end: 15, life: [0.8, 1.8], speed: [0.8, 2.2], direction: [0, 1, 0], spread: 0.7,
        anchorPoint: [0, 0, 0], nearRadius: 0, gravityScale: 1, dragScale: 1,
        sizeStart: 0.06, sizeEnd: 0.01, sizeMid: 0.05,
        colorStart: '#fff0b0', colorMid: '#ff8a2a', colorEnd: '#a32108', opacityEnd: 0,
        lifeEndScale: 0, collisions: true, trail: true, events: [],
      },
    ],
    forces: {
      gravity: [0, -3.8, 0], drag: 0.5, directional: [0, 0, 0],
      attractors: [],
    },
    collision: {
      enabled: true, floorY: -1.8, floorLayerId: '', restitution: 0.45, friction: 0.65,
      secondary: true, secondaryCount: 2, secondaryLife: 0.35, secondarySpeed: 0.9, secondaryChance: 0.62,
      meshCollision: true, meshNodeId: '', sourceLayerId: '', meshThreshold: 0.05,
    },
    trail: { enabled: true, length: 0.32, width: 0.03, fade: 0.8, color: '#ffb066' },
    maxParticles: 4000,
  };
}

function node(id, type, x, y, params = {}, extra = {}) {
  const n = newNode(type, x, y, params);
  n.id = id;
  n.name = extra.name || NODE_DEFS[type].title;
  for (const k of Object.keys(params)) {
    const pd = NODE_DEFS[type].params?.find((pp) => pp.key === k);
    const v = params[k];
    if (pd?.type === 'propNumber' && !(v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.keys))) n.params[k] = P(Number(v) || 0);
    else n.params[k] = v;
  }
  return n;
}

// =================== 示例工程 ===================
export function createDemoProject() {
  const compId = 'comp_main';
  const ringCompId = 'comp_rings';

  // ---------- 预合成：炉纹 ----------
  const ringArc = baseLayer('ring_arc', '环·弧光', 'shape', {
    label: 'amber',
    transform: { position: [0, 0] },
    shape: {
      ...shapeDefaults(), kind: 'ellipse', width: 600, height: 600, radius: 0,
      fillEnabled: false, fill: '#00000000',
      strokeEnabled: true, stroke: '#ff9a4f', strokeWidth: 2.6,
      ops: [
        {
          id: 'op_arc_trim', type: 'trim', enabled: true,
          start: P(14), end: P(92), offset: P(0),
        },
      ],
    },
    opacity: 92,
  });
  keysFrom(ringArc.shape.ops[0].end, [[0, 6], [2.0, 58], [3.6, 92]]);
  ringArc.shape.ops[0].end.expr = 'loopOut("pingpong")';
  ringArc.shape.ops[0].end.exprEnabled = true;

  const ringArc2 = baseLayer('ring_arc2', '环·副弧', 'shape', {
    label: 'amber',
    transform: { position: [0, 0], rotation: 120 },
    shape: {
      ...shapeDefaults(), kind: 'ellipse', width: 552, height: 552, radius: 0,
      fillEnabled: false, fill: '#00000000',
      strokeEnabled: true, stroke: '#ffd3a0', strokeWidth: 1.3,
      ops: [
        { id: 'op_arc2_trim', type: 'trim', enabled: true, start: P(52), end: P(78), offset: P(0) },
      ],
    },
    opacity: 58,
  });
  keysFrom(ringArc2.shape.ops[0].end, [[0, 30], [2.4, 74], [4.2, 96]]);
  ringArc2.shape.ops[0].end.expr = 'loopOut("cycle")';
  ringArc2.shape.ops[0].end.exprEnabled = true;
  const ringArc3 = baseLayer('ring_arc3', '环·短弧', 'shape', {
    label: 'amber',
    transform: { position: [0, 0], rotation: 236 },
    shape: {
      ...shapeDefaults(), kind: 'ellipse', width: 508, height: 508, radius: 0,
      fillEnabled: false, fill: '#00000000',
      strokeEnabled: true, stroke: '#ff8a3d', strokeWidth: 4.2,
      ops: [
        { id: 'op_arc3_trim', type: 'trim', enabled: true, start: P(18), end: P(30), offset: P(0) },
      ],
    },
    opacity: 72,
  });
  keysFrom(ringArc3.shape.ops[0].end, [[0, 12], [2.6, 34], [4.0, 46]]);
  ringArc3.shape.ops[0].end.expr = 'loopOut("pingpong")';
  ringArc3.shape.ops[0].end.exprEnabled = true;

  const ringTicks = baseLayer('ring_ticks', '刻度·重复器', 'shape', {
    label: 'amber',
    transform: { position: [0, 0] },
    shape: {
      ...shapeDefaults(), kind: 'rect', width: 2.6, height: 18, radius: 0,
      offset: [0, 300], fillEnabled: true, fill: '#ffb777', strokeEnabled: false,
      ops: [
        {
          id: 'op_tick_rep', type: 'repeater', enabled: true,
          copies: P(48), offsetX: P(0), offsetY: P(0), rotation: P(7.5), scale: P(100),
        },
      ],
    },
    opacity: 62,
  });
  keysFrom(ringTicks.transform.rotation, [[0, 0], [15, 42]]);

  const ringCore = baseLayer('ring_core', '环·芯点', 'shape', {
    label: 'amber',
    transform: { position: [0, 0] },
    shape: {
      ...shapeDefaults(), kind: 'ellipse', width: 10, height: 10, radius: 0,
      offset: [0, -560], fillEnabled: true, fill: '#ffe1b0', strokeEnabled: false,
      ops: [
        { id: 'op_core_rep', type: 'repeater', enabled: true, copies: P(4), offsetX: P(0), offsetY: P(0), rotation: P(90), scale: P(92) },
      ],
    },
    opacity: 80,
    effects: [fxGlow('fx_core_glow', { threshold: 0.3, radius: 10, intensity: 0.8 })],
  });

  const ringsComp = {
    id: ringCompId, name: '炉纹', width: 1280, height: 720, fps: 30, duration: 15,
    workStart: 0, workEnd: 15, isMain: false, transparent: true, background: '#000000',
    motionBlur: { enabled: false, shutterAngle: 180, phase: 0, samples: 4 },
    layers: [ringArc, ringArc2, ringArc3, ringTicks, ringCore],
    fields: [],
    nodes: { nodes: [], edges: [], groups: [] },
  };

  // ---------- 主合成图层 ----------
  const bg = baseLayer('layer_bg', '背景·炉膛', 'shape', {
    label: 'gray',
    transform: { position: [0, 0] },
    shape: {
      ...shapeDefaults(), kind: 'rect', width: 1500, height: 860, radius: 0,
      fillEnabled: true, fill: '#07080b', strokeEnabled: false,
    },
    locked: true,
  });

  const fogWarm = baseLayer('layer_fog_warm', '背景·暖雾', 'shape', {
    label: 'orange',
    transform: { position: [-80, 150], opacity: 62 },
    shape: {
      ...shapeDefaults(), kind: 'ellipse', width: 820, height: 470, radius: 0,
      fillEnabled: true, fill: '#5b200b', strokeEnabled: false,
    },
    blendMode: 'screen',
    effects: [fxBlur('fx_fogw_blur', 150)],
  });
  fogWarm.transform.position.spatial = true;
  keysFrom(fogWarm.transform.position, [[0, [-110, 165]], [4.0, [10, 185]], [8.6, [110, 140]], [12.0, [-20, 165]], [14.0, [-36, 162]], [15, [-36, 162]]], { spatial: true, handle: 'soft', dv: 0.34 });
  for (const k of fogWarm.transform.position.keys.slice(-2)) { k.spatial = 'linear'; k.sIn = [0, 0]; k.sOut = [0, 0]; }
  keysFrom(fogWarm.transform.scale, [[0, [86, 86, 100]], [4.2, [108, 108, 100]], [9.0, [120, 112, 100]], [13.2, [104, 102, 100]], [14.0, [102, 102, 100]], [15, [102, 102, 100]]], { handle: 'soft', dv: 0.35 });
  keysFrom(fogWarm.transform.opacity, [[0, 58], [4.2, 66], [9.0, 72], [11.2, 44], [13.8, 30], [14.2, 26], [15, 26]], { handle: 'soft', dv: 0.35 });

  const fogCool = baseLayer('layer_fog_cool', '背景·冷雾', 'shape', {
    label: 'blue',
    transform: { position: [360, -190], opacity: 44 },
    shape: {
      ...shapeDefaults(), kind: 'ellipse', width: 560, height: 300, radius: 0,
      fillEnabled: true, fill: '#143a52', strokeEnabled: false,
    },
    blendMode: 'screen',
    effects: [fxBlur('fx_fogc_blur', 130)],
  });
  keysFrom(fogCool.transform.opacity, [[0, 34], [4.2, 48], [9.0, 56], [13.0, 40], [15, 40]], { handle: 'soft', dv: 0.35 });
  fogCool.transform.opacity.expr = 'value * (0.82 + 0.18 * ease(time, 0, 4.5, 0, 1))';
  fogCool.transform.opacity.exprEnabled = true;

  const ringOuter = baseLayer('layer_ring_outer', '炉纹·外环', 'precomp', {
    label: 'amber',
    transform: {
      position: [0, 6], scale: [122, 122, 100],
      rotation: 0, opacity: 44,
    },
    blendMode: 'screen',
    precomp: { compId: ringCompId, startTime: 0, timeRemapEnabled: true, timeRemap: P(0) },
  });
  keysFrom(ringOuter.precomp.timeRemap, [[0, 0], [14.2, 14.2], [15, 14.2]]);
  ringOuter.transform.rotation.expr = '(thisComp.layer("镜头·锻造").transform.position.x * 9 + thisComp.layer("镜头·锻造").transform.position.valueAtTime(time - 0.45).x * 7) * ease(time, 13.4, 14.2, 1, 0)';
  ringOuter.transform.rotation.exprEnabled = true;
  ringOuter.motionBlur = true;

  const ringInner = baseLayer('layer_ring_inner', '炉纹·内环', 'precomp', {
    label: 'amber',
    transform: { position: [-8, 10], scale: [77, 77, 100], rotation: 0, opacity: 37 },
    blendMode: 'screen',
    precomp: { compId: ringCompId, startTime: 0, timeRemapEnabled: true, timeRemap: P(14) },
  });
  // 自定义时间重映射：倒放 → 慢放 → 定格 → 快速倒放
  keysFrom(ringInner.precomp.timeRemap, [[0, 14], [4.5, 7], [9, 12], [12, 12], [14.2, 3], [15, 3]], { holdAt: [9] });
  keysFrom(ringInner.transform.rotation, [[0, 0], [5, -8], [10, 4], [13.8, 12], [15, 12]], { handle: 'soft', dv: 0.35 });
  ringInner.transform.opacity.expr = 'value + linear(time, 0, 14, 0, 3)';
  ringInner.transform.opacity.exprEnabled = true;

  // 2D 文字层：逐笔书写
  const textFire = baseLayer('layer_text_fire', '字·火（书写）', 'text', {
    label: 'orange',
    transform: { position: [0, -5], scale: [100, 100, 100], opacity: 100 },
    text: {
      ...textDefaults('火'),
      size: 330, lineHeight: 1.0, align: 'center', tracking: 0,
      fill: '#ff9c4e', fillEnabled: true, strokeEnabled: false,
      stroke: '#ffe2bd', strokeWidth: 2.5,
    },
    effects: [fxGlow('fx_text_glow', { threshold: 0.42, radius: 18, intensity: 0.42 }), fxShadow('fx_text_shadow', { opacity: 32, distance: 10, direction: 120, softness: 16 })],
  });
  keysFrom(textFire.text.writeProgress, [[0, 30], [0.45, 46], [0.95, 65], [1.45, 80], [1.95, 91], [2.5, 97], [3.0, 100]]);
  keysFrom(textFire.transform.position, [[0, [0, -4]], [3.55, [-18, -3]]], { spatial: true, handle: 'soft', dv: 0.35 });
  keysFrom(textFire.transform.scale, [[0, [100, 100, 100]], [3.55, [107, 107, 100]]], { handle: 'soft', dv: 0.35 });
  keysFrom(textFire.transform.opacity, [[0, 100], [3.62, 100], [3.92, 62], [4.28, 0]]);
  textFire.inPoint = 0; textFire.outPoint = 4.35;
  textFire.motionBlur = false;

  // 描红字格：首帧即给出「火」的淡描轮廓，书写光迹叠在其上
  const textGuide = baseLayer('layer_text_guide', '描红·字格', 'text', {
    label: 'orange',
    transform: { position: [0, -5], scale: [100, 100, 100], opacity: 100 },
    text: {
      ...textDefaults('火'),
      size: 330, lineHeight: 1.0, align: 'center', tracking: 0,
      fill: '#ff9c4e', fillEnabled: false, strokeEnabled: true,
      stroke: '#ffb27a', strokeWidth: 2.2,
    },
  });
  textGuide.text.writeProgress.value = 100;
  keysFrom(textGuide.transform.opacity, [[0, 18], [2.6, 24], [3.5, 34], [3.82, 14], [4.05, 0], [15, 0]], { handle: 'soft', dv: 0.3 });
  textGuide.inPoint = 0; textGuide.outPoint = 4.2;
  textGuide.motionBlur = false;

  // ---------- 3D 与节点 ----------
  const nFieldSwirl = node('n_field_swirl', 'field', 20, 16, { fieldId: 'field_swirl' }, { name: '场·炉心旋涡' });
  const nFieldHeat = node('n_field_heat', 'field', 20, 96, { fieldId: 'field_heat' }, { name: '场·热浪噪声' });
  const nFieldMix = node('n_field_mix', 'fieldMix', 196, 46, {}, { name: '双场混合' });
  const nTextFire = node('n_text_fire', 'text', 20, 190, { text: '火', textLayerId: 'layer_text_fire', size: 3.3, tracking: 0 }, { name: '字形·火' });
  const nExtrudeFire = node('n_extrude_fire', 'extrude', 200, 190, { depth: P(0.38), bevel: P(0.035) }, { name: '挤出·字块' });
  keysFrom(nExtrudeFire.params.depth, [[0, 0.005], [3.55, 0.005], [4.22, 0.34], [4.7, 0.4], [5.05, 0.36], [6.0, 0.37], [8.5, 0.35], [15, 0.35]], { handle: 'soft', dv: 0.36 });
  keysFrom(nExtrudeFire.params.bevel, [[0, 0.002], [3.55, 0.002], [4.25, 0.032], [4.7, 0.044], [12.5, 0.04], [15, 0.04]], { handle: 'soft', dv: 0.35 });
  const nDeform = node('n_deform_fire', 'deform', 388, 172, { pinLayerId: 'layer_fire', bend: P(0), twist: P(0) }, { name: '图钉与场变形' });
  keysFrom(nDeform.params.twist, [[0, 0], [4.3, 0.08], [5.2, 0.04], [6.0, 0.1], [7.2, 0.05], [8.5, 0.11], [10.4, 0.02], [13.0, 0]], { handle: 'soft', dv: 0.36 });
  keysFrom(nDeform.params.bend, [[0, 0], [4.3, 0.05], [8.5, 0.08], [11.5, 0.015], [13.5, 0]], { handle: 'soft', dv: 0.36 });
  const nDisplayFire = node('n_display_fire', 'display', 592, 46, { targetLayerId: 'layer_fire' }, { name: '显示·字块' });
  const nEmitFire = node('n_emit_fire', 'emit', 592, 150, { targetLayerId: 'layer_sparks' }, { name: '发射·火星' });
  const nCollideFire = node('n_collide_fire', 'collide', 592, 254, { targetLayerId: 'layer_sparks' }, { name: '碰撞·字块' });

  const nSolidFloor = node('n_solid_floor', 'solid', 804, 16, { kind: 'plane', width: 26, height: 26, depth: 0.05, bevel: 0, radius: 0, centerY: 0, segments: 16 }, { name: '实体·锻台' });
  const nDisplayFloor = node('n_display_floor', 'display', 994, 16, { targetLayerId: 'layer_floor' }, { name: '显示·锻台' });
  const nSolidHandle = node('n_solid_handle', 'solid', 804, 122, { kind: 'cylinder', width: 0.15, height: 2.36, depth: 0.15, bevel: 0, radius: 0.075, centerY: 1.19, segments: 24 }, { name: '实体·锤柄' });
  const nDisplayHandle = node('n_display_handle', 'display', 994, 122, { targetLayerId: 'layer_hammer_handle' }, { name: '显示·锤柄' });
  const nSolidHead = node('n_solid_head', 'solid', 804, 228, { kind: 'roundBox', width: 1.48, height: 0.58, depth: 0.64, bevel: 0.07, radius: 0.12, centerY: 2.52, segments: 24 }, { name: '实体·锤头' });
  const nDisplayHead = node('n_display_head', 'display', 994, 228, { targetLayerId: 'layer_hammer_head' }, { name: '显示·锤头' });

  const edges = [
    newEdge('n_field_swirl', 'out', 'n_field_mix', 'a'),
    newEdge('n_field_heat', 'out', 'n_field_mix', 'b'),
    newEdge('n_text_fire', 'out', 'n_extrude_fire', 'geom'),
    newEdge('n_extrude_fire', 'out', 'n_deform_fire', 'geom'),
    newEdge('n_field_mix', 'out', 'n_deform_fire', 'field'),
    newEdge('n_deform_fire', 'out', 'n_display_fire', 'geom'),
    newEdge('n_deform_fire', 'out', 'n_emit_fire', 'geom'),
    newEdge('n_deform_fire', 'out', 'n_collide_fire', 'geom'),
    newEdge('n_solid_floor', 'out', 'n_display_floor', 'geom'),
    newEdge('n_solid_handle', 'out', 'n_display_handle', 'geom'),
    newEdge('n_solid_head', 'out', 'n_display_head', 'geom'),
  ];

  // 空间场
  const fieldSwirl = {
    id: 'field_swirl', name: '炉心·旋涡', type: 'swirl', enabled: true,
    position: P([0.25, 0.7, 0.15]), radius: P(2.6), strength: P(0), falloff: 1.4,
    seed: 5, frequency: 1.2, axis: [0, 1, 0],
  };
  keysFrom(fieldSwirl.strength, [[0, 0], [3.8, 0], [4.9, 0.14], [6.0, 0.3], [7.2, 0.34], [8.5, 0.42], [9.8, 0.2], [11.4, 0.04], [13.0, 0]], { handle: 'soft', dv: 0.35 });
  keysFrom(fieldSwirl.position, [[0, [0.25, 0.7, 0.15]], [5.2, [0.3, 0.86, 0.2]], [8.5, [0.45, 0.82, 0.25]], [11.5, [0.1, 0.5, 0.1]]], { handle: 'soft', dv: 0.35 });
  const fieldHeat = {
    id: 'field_heat', name: '热浪·噪声', type: 'noise', enabled: true,
    position: P([0, 0.45, 0]), radius: P(3.1), strength: P(0), falloff: 1.2,
    seed: 23, frequency: 1.15, axis: [0, 1, 0],
  };
  keysFrom(fieldHeat.strength, [[0, 0], [3.6, 0], [4.6, 0.055], [7.2, 0.085], [8.5, 0.11], [10.2, 0.06], [12.2, 0.015], [13.5, 0]], { handle: 'soft', dv: 0.35 });

  // 地面
  const floor = baseLayer('layer_floor', '锻台·地面', 'geometry', {
    label: 'blue', threeD: true, nodeId: 'n_display_floor',
    transform: { position: [0, -1.8, 0], anchor: [0, 0, 0], scale: [100, 100, 100] },
    inPoint: 3.55, outPoint: 15,
    material: {
      baseColor: '#12151b', metallic: P(0.4), roughness: P(0.56),
      emissiveColor: '#ff6f28', emissiveIntensity: P(0), opacity: P(0),
      grid: true, gridColor: '#ff8a45', gridGlow: P(0.28),
      castShadow: false, receiveShadow: true,
    },
  });
  keysFrom(floor.material.opacity, [[0, 0], [3.6, 0], [4.35, 100], [15, 100]]);
  keysFrom(floor.material.gridGlow, [[0, 0.05], [3.7, 0.05], [4.6, 0.3], [6.0, 0.46], [8.5, 0.62], [10.4, 0.24], [12.6, 0.1], [14.0, 0.06], [14.2, 0.055], [15, 0.055]], { handle: 'soft', dv: 0.35 });

  // 三维字块
  const fire = baseLayer('layer_fire', '字块·火', 'geometry', {
    label: 'orange', threeD: true, nodeId: 'n_display_fire', motionBlur: true,
    transform: { position: [0, 0.45, 0], anchor: [0, 0, 0], scale: [100, 100, 100] },
    inPoint: 3.55, outPoint: 15,
    material: {
      baseColor: '#d9be92', metallic: P(0.97), roughness: P(0.32),
      emissiveColor: '#ff4a12', emissiveIntensity: P(0), opacity: P(100),
      grid: false, gridColor: '#ff8a45', gridGlow: P(0),
      castShadow: true, receiveShadow: true,
    },
    pins: [
      {
        id: 'pin_top', name: '落锤·上', enabled: true, radius: P(1.35), strength: P(1),
        position: P([0.45, 0.9, 0.05]), rotation: P(0), scale: P(1), offset: P([0, 0, 0]),
      },
      {
        id: 'pin_left', name: '余震·左', enabled: true, radius: P(1.2), strength: P(0.82),
        position: P([-0.55, -0.35, 0]), rotation: P(0), scale: P(1), offset: P([0, 0, 0]),
      },
      {
        id: 'pin_right', name: '回弹·右', enabled: true, radius: P(1.0), strength: P(0.68),
        position: P([0.72, -0.62, 0]), rotation: P(0), scale: P(1), offset: P([0, 0, 0]),
      },
    ],
  });
  keysFrom(fire.transform.scale, [[3.55, [74, 74, 74]], [4.18, [104, 104, 104]], [4.65, [100, 100, 100]], [15, [100, 100, 100]]], { handle: 'soft', dv: 0.35 });
  keysFrom(fire.material.opacity, [[3.55, 0], [4.12, 100], [15, 100]], { handle: 'soft', dv: 0.36 });
  keysFrom(fire.material.roughness, [[0, 0.46], [4.4, 0.4], [8.6, 0.36], [11.2, 0.28], [13.8, 0.22], [14.2, 0.21], [15, 0.21]], { handle: 'soft', dv: 0.35 });
  fire.material.metallic.expr = 'value + 0.02 * Math.sin(time * 1.6) * ease(time, 13.2, 14.2, 1, 0)';
  fire.material.metallic.exprEnabled = true;
  keysFrom(fire.material.emissiveIntensity, [
    [0, 0.2], [3.5, 0.2], [4.2, 0.85], [4.8, 1.4], [5.4, 1.55],
    [5.9, 1.5], [6.02, 2.9], [6.22, 1.7], [6.72, 1.58],
    [7.14, 1.62], [7.22, 3.2], [7.46, 1.8], [7.9, 1.65],
    [8.4, 1.78], [8.52, 3.75], [8.82, 1.9], [9.4, 1.5],
    [10.3, 1.0], [11.2, 0.55], [12.2, 0.22], [13.4, 0.06], [14.2, 0.004], [14.3, 0], [15, 0],
  ]);
  fire.material.emissiveIntensity.expr = 'value + (value > 0.25 ? value * 0.06 * Math.sin(time * 11.0) * Math.sin(time * 4.3) : 0)';
  fire.material.emissiveIntensity.exprEnabled = true;

  // 图钉关键帧：三次锤击
  const pinTop = fire.pins[0], pinLeft = fire.pins[1], pinRight = fire.pins[2];
  keysFrom(pinTop.rotation, [[5.9, 0], [6.02, 9], [6.3, 2.2], [6.75, 0], [7.14, 0], [7.22, 12], [7.5, 2.8], [7.92, 0], [8.42, 0], [8.52, 15.5], [8.86, 3.6], [9.42, 0], [15, 0]]);
  keysFrom(pinTop.scale, [[5.9, 1], [6.02, 0.81], [6.3, 0.94], [6.75, 1], [7.14, 1], [7.22, 0.77], [7.5, 0.92], [7.92, 1], [8.42, 1], [8.52, 0.7], [8.86, 0.9], [9.42, 1], [15, 1]]);
  keysFrom(pinTop.position, [[5.9, [0.45, 0.9, 0.05]], [6.02, [0.47, 0.74, 0.02]], [6.3, [0.45, 0.85, 0.05]], [6.75, [0.45, 0.9, 0.05]], [7.14, [0.45, 0.9, 0.05]], [7.22, [0.48, 0.72, 0.01]], [7.5, [0.45, 0.84, 0.05]], [7.92, [0.45, 0.9, 0.05]], [8.42, [0.45, 0.9, 0.05]], [8.52, [0.49, 0.67, 0]], [8.86, [0.46, 0.82, 0.05]], [9.42, [0.45, 0.9, 0.05]], [15, [0.45, 0.9, 0.05]]]);
  keysFrom(pinLeft.rotation, [[5.9, 0], [6.04, -5], [6.35, -1.4], [6.8, 0], [7.15, 0], [7.24, -6.4], [7.55, -1.6], [7.95, 0], [8.44, 0], [8.54, -8], [8.9, -2], [9.5, 0], [15, 0]]);
  keysFrom(pinLeft.scale, [[5.9, 1], [6.04, 1.045], [6.35, 1.012], [6.8, 1], [7.15, 1], [7.24, 1.055], [7.55, 1.014], [7.95, 1], [8.44, 1], [8.54, 1.07], [8.9, 1.02], [9.5, 1], [15, 1]]);
  keysFrom(pinLeft.position, [[5.9, [-0.55, -0.35, 0]], [6.04, [-0.61, -0.39, 0.02]], [6.35, [-0.56, -0.36, 0]], [6.8, [-0.55, -0.35, 0]], [7.15, [-0.55, -0.35, 0]], [7.24, [-0.63, -0.4, 0.02]], [7.55, [-0.56, -0.36, 0]], [7.95, [-0.55, -0.35, 0]], [8.44, [-0.55, -0.35, 0]], [8.54, [-0.65, -0.42, 0.03]], [8.9, [-0.57, -0.36, 0]], [9.5, [-0.55, -0.35, 0]], [15, [-0.55, -0.35, 0]]]);
  keysFrom(pinRight.rotation, [[5.9, 0], [6.05, 4], [6.4, 1], [6.85, 0], [7.15, 0], [7.25, 5], [7.58, 1.2], [8.0, 0], [8.45, 0], [8.56, 6.5], [8.94, 1.6], [9.55, 0], [15, 0]]);
  keysFrom(pinRight.scale, [[5.9, 1], [6.05, 0.97], [6.4, 0.994], [6.85, 1], [7.15, 1], [7.25, 0.962], [7.58, 0.99], [8.0, 1], [8.45, 1], [8.56, 0.95], [8.94, 0.986], [9.55, 1], [15, 1]]);

  // 锻锤控制空对象
  const hammerNull = baseLayer('layer_hammer_null', '锻锤·控制', 'null', {
    label: 'yellow', threeD: true, motionBlur: true,
    transform: { position: [5.8, 2.6, 0.55], anchor: [0, 0, 0], rotation: 68 },
    inPoint: 4.3, outPoint: 10.75,
  });
  hammerNull.transform.position.spatial = false;
  const hammerPose = [
    [4.3, [5.8, 2.6, 0.55], 68],
    [4.85, [3.65, 3.36, 0.55], 84],
    [5.32, [2.98, 3.68, 0.55], 94],
    [5.7, [2.79, 3.86, 0.55], 102],
    [5.82, [2.63, 3.73, 0.55], 110],
    [5.9, [2.47, 3.53, 0.55], 122],
    [5.955, [2.33, 3.33, 0.55], 136],
    [6.0, [2.25, 3.22, 0.55], 143],
    [6.08, [2.24, 3.29, 0.55], 145.5],
    [6.28, [2.35, 3.58, 0.55], 128],
    [6.62, [2.66, 3.78, 0.55], 104],
    [6.88, [2.79, 3.88, 0.55], 108],
    [7.02, [2.56, 3.62, 0.55], 121],
    [7.13, [2.36, 3.38, 0.55], 136],
    [7.2, [2.22, 3.22, 0.55], 144],
    [7.28, [2.21, 3.29, 0.55], 147],
    [7.5, [2.34, 3.58, 0.55], 130],
    [7.82, [2.64, 3.78, 0.55], 104],
    [8.16, [2.76, 3.9, 0.55], 108],
    [8.28, [2.58, 3.66, 0.55], 120],
    [8.38, [2.38, 3.42, 0.55], 134],
    [8.46, [2.24, 3.26, 0.55], 144],
    [8.5, [2.17, 3.16, 0.55], 147],
    [8.58, [2.16, 3.25, 0.55], 151],
    [8.8, [2.29, 3.58, 0.55], 131],
    [9.18, [2.68, 3.8, 0.55], 101],
    [9.62, [3.25, 3.55, 0.8], 88],
    [10.35, [5.9, 3.2, 1.4], 72],
  ];
  keysFrom(hammerNull.transform.position, hammerPose.map(([t, p]) => [t, p]), { handle: 'soft', dv: 0.36 });
  keysFrom(hammerNull.transform.rotation, hammerPose.map(([t, , r]) => [t, r]), { handle: 'soft', dv: 0.36 });
  // 让击打瞬间保持线性加速冲击
  for (const k of hammerNull.transform.position.keys) {
    if ([5.9, 5.955, 6.0, 7.13, 7.2, 8.38, 8.46, 8.5].includes(k.t)) {
      k.in = { interp: 'bezier', dt: 0.28, dv: 0.36 }; k.out = { interp: 'bezier', dt: 0.25, dv: 0.4 };
    }
  }
  for (const k of hammerNull.transform.rotation.keys) {
    if ([5.9, 5.955, 6.0, 7.13, 7.2, 8.38, 8.46, 8.5].includes(k.t)) {
      k.in = { interp: 'bezier', dt: 0.28, dv: 0.36 }; k.out = { interp: 'bezier', dt: 0.25, dv: 0.4 };
    }
  }

  const hammerHandle = baseLayer('layer_hammer_handle', '锻锤·锤柄', 'geometry', {
    label: 'yellow', threeD: true, nodeId: 'n_display_handle', parentId: 'layer_hammer_null', motionBlur: true,
    transform: { position: [0, 0, 0], anchor: [0, 0, 0] },
    inPoint: 4.3, outPoint: 10.75,
    material: {
      baseColor: '#3c2312', metallic: P(0.38), roughness: P(0.48), emissiveColor: '#ff5b1b', emissiveIntensity: P(0.012),
      opacity: P(100), grid: false, gridColor: '#ff8a45', gridGlow: P(0), castShadow: true, receiveShadow: true,
    },
  });
  const hammerHead = baseLayer('layer_hammer_head', '锻锤·锤头', 'geometry', {
    label: 'yellow', threeD: true, nodeId: 'n_display_head', parentId: 'layer_hammer_null', motionBlur: true,
    transform: { position: [0, 0, 0], anchor: [0, 0, 0] },
    inPoint: 4.3, outPoint: 10.75,
    material: {
      baseColor: '#4b5460', metallic: P(1), roughness: P(0.28), emissiveColor: '#ff6a25', emissiveIntensity: P(0.015),
      opacity: P(100), grid: false, gridColor: '#ff8a45', gridGlow: P(0), castShadow: true, receiveShadow: true,
    },
  });

  // 灯光
  const lightKey = baseLayer('layer_light_key', '主光·炉火', 'light', {
    label: 'yellow', threeD: true,
    transform: { position: [-3.5, 4.2, 4.5], anchor: [0, 0, 0] },
    light: {
      kind: 'directional', color: '#ffd2a4', intensity: P(1.8),
      direction: P([0.48, -0.82, -0.55]), radius: 20, castsShadow: true, shadowStrength: 0.72,
    },
  });
  keysFrom(lightKey.light.intensity, [[0, 1.5], [3.6, 1.5], [4.5, 1.8], [6.0, 2.0], [8.5, 2.15], [10.6, 1.85], [13.5, 2.25], [14.2, 2.35], [15, 2.35]], { handle: 'soft', dv: 0.35 });

  const lightWarm = baseLayer('layer_light_warm', '点光·炉心', 'light', {
    label: 'yellow', threeD: true,
    transform: { position: [0.2, 0.8, 1.65], anchor: [0, 0, 0] },
    light: {
      kind: 'point', color: '#ff7a36', intensity: P(2.4),
      direction: P([0, -1, 0]), radius: 14, castsShadow: false, shadowStrength: 0,
    },
  });
  keysFrom(lightWarm.light.intensity, [
    [0, 0.8], [3.5, 0.8], [4.3, 2.2], [5.4, 2.6], [6.0, 3.8], [6.25, 2.7],
    [7.2, 4.3], [7.5, 2.9], [8.5, 5.0], [8.9, 3.0], [10.5, 1.6], [12.2, 0.6], [13.8, 0.3], [14.3, 0.22], [15, 0.22],
  ]);
  const lightRim = baseLayer('layer_light_rim', '轮廓光·冷青', 'light', {
    label: 'blue', threeD: true,
    transform: { position: [-2.9, 2.4, -2.2], anchor: [0, 0, 0] },
    light: {
      kind: 'point', color: '#5caeff', intensity: P(2.4),
      direction: P([0, -1, 0]), radius: 16, castsShadow: false, shadowStrength: 0,
    },
  });
  keysFrom(lightRim.light.intensity, [[0, 2.2], [4.4, 2.7], [8.5, 3.2], [11.0, 2.8], [13.6, 3.2], [14.3, 3.25], [15, 3.25]], { handle: 'soft', dv: 0.35 });
  const lightFill = baseLayer('layer_light_fill', '辅光·炉边', 'light', {
    label: 'yellow', threeD: true,
    transform: { position: [2.7, 0.5, 2.6], anchor: [0, 0, 0] },
    light: {
      kind: 'point', color: '#ffb070', intensity: P(0.8),
      direction: P([0, -1, 0]), radius: 12, castsShadow: false, shadowStrength: 0,
    },
  });

  // 摄像机
  const camera = baseLayer('layer_camera', '镜头·锻造', 'camera', {
    label: 'teal', threeD: true, motionBlur: true, locked: false,
    transform: { position: [0, 0.45, 11.8], anchor: [0, 0, 0] },
    camera: {
      fov: P(34), near: 0.12, far: 90,
      target: P([0, 0.4, 0]), focusDistance: P(11.8), aperture: P(0.012), dofEnabled: true,
    },
  });
  const camPose = [
    [0, [0.0, 0.45, 11.8], [0.0, 0.4, 0.0], 34, 11.8, 0.012],
    [3.55, [0.15, 0.5, 11.0], [0.0, 0.42, 0.0], 34, 11.0, 0.014],
    [4.4, [2.65, 1.15, 7.7], [0.05, 0.45, 0.05], 33, 7.7, 0.018],
    [5.3, [2.3, 1.05, 7.1], [0.34, 0.86, 0.2], 31, 6.85, 0.022],
    [6.0, [2.15, 0.98, 6.6], [0.5, 0.95, 0.28], 30, 6.1, 0.028],
    [6.3, [2.28, 1.05, 6.75], [0.45, 0.9, 0.25], 30, 6.25, 0.026],
    [6.7, [2.4, 1.0, 6.45], [0.45, 0.93, 0.28], 29.5, 5.95, 0.028],
    [7.2, [2.42, 0.95, 6.12], [0.42, 0.95, 0.3], 29, 5.55, 0.032],
    [7.5, [2.3, 1.0, 6.3], [0.4, 0.93, 0.28], 29, 5.75, 0.03],
    [8.15, [2.18, 0.9, 5.9], [0.35, 0.96, 0.3], 28.5, 5.3, 0.034],
    [8.5, [2.0, 0.85, 5.55], [0.32, 0.92, 0.32], 28.5, 4.95, 0.038],
    [8.9, [2.12, 0.94, 6.05], [0.3, 0.86, 0.3], 29, 5.45, 0.032],
    [10.0, [1.45, 0.82, 7.7], [0.0, 0.45, 0.05], 32, 7.5, 0.02],
    [11.6, [-1.55, 0.82, 8.2], [0.0, 0.42, 0.0], 34, 8.15, 0.016],
    [13.6, [-0.32, 0.47, 8.82], [0.0, 0.42, 0.0], 36, 8.82, 0.012],
    [14.25, [-0.22, 0.44, 8.68], [0.0, 0.42, 0.0], 36, 8.68, 0.012],
    [15, [-0.22, 0.44, 8.68], [0.0, 0.42, 0.0], 36, 8.68, 0.012],
  ];
  keysFrom(camera.transform.position, camPose.map((p) => [p[0], p[1]]), { handle: 'soft', dv: 0.36 });
  camera.transform.position.expr = '[value.x + wiggle(0.45, 0.022)[0] * ease(time, 13.0, 14.2, 1, 0), value.y + wiggle(0.45, 0.018)[1] * ease(time, 13.0, 14.2, 1, 0), value.z + wiggle(0.45, 0.03)[2] * ease(time, 13.0, 14.2, 1, 0)]';
  camera.transform.position.exprEnabled = true;
  keysFrom(camera.camera.target, camPose.map((p) => [p[0], p[2]]), { handle: 'soft', dv: 0.36 });
  keysFrom(camera.camera.fov, camPose.map((p) => [p[0], p[3]]), { handle: 'soft', dv: 0.36 });
  keysFrom(camera.camera.focusDistance, camPose.map((p) => [p[0], p[4]]), { handle: 'soft', dv: 0.36 });
  keysFrom(camera.camera.aperture, camPose.map((p) => [p[0], p[5]]), { handle: 'soft', dv: 0.36 });

  // 粒子层
  const sparks = baseLayer('layer_sparks', '火星·余烬与锤花', 'particles', {
    label: 'red', threeD: true,
    transform: { position: [0, 0, 0] },
    inPoint: 3.55, outPoint: 14.3,
    particles: particlesDefaults(),
  });
  sparks.particles.seed = 7321;
  sparks.particles.emitters = [
    {
      id: 'em_embers', name: '余烬·字面', kind: 'continuous',
      sourceNodeId: 'n_emit_fire', sourceLayerId: 'layer_fire',
      rate: 15, start: 3.85, end: 12.6,
      life: [1.3, 2.7], speed: [0.18, 0.58], direction: [0.05, 1.0, 0.2], spread: 1.05,
      anchorPoint: [0, 0, 0], nearRadius: 0,
      gravityScale: 0.22, dragScale: 1, sizeStart: 0.045, sizeEnd: 0.004, sizeMid: 0.035,
      colorStart: '#ffd18c', colorMid: '#ff7f38', colorEnd: '#8a250b', opacityEnd: 0,
      collisions: false, trail: true, events: [],
    },
    {
      id: 'em_strikes', name: '锤花·冲击', kind: 'events',
      sourceNodeId: 'n_emit_fire', sourceLayerId: 'layer_fire',
      rate: 0, start: 0, end: 15,
      life: [0.58, 1.3], speed: [1.55, 4.3], direction: [0.42, 0.82, 0.48], spread: 0.9,
      anchorPoint: [0.58, 0.76, 0.12], nearRadius: 1.05,
      gravityScale: 1, dragScale: 1, sizeStart: 0.088, sizeEnd: 0.009, sizeMid: 0.07,
      colorStart: '#fff4c4', colorMid: '#ff932e', colorEnd: '#c02e08', opacityEnd: 0,
      collisions: true, trail: true,
      events: [{ t: 6.0, count: 64 }, { t: 7.2, count: 84 }, { t: 8.5, count: 112 }],
    },
  ];
  sparks.particles.forces = {
    gravity: [0, -5.0, 0], drag: 0.52, directional: [0, 0.12, 0],
    attractors: [],
  };
  sparks.particles.collision = {
    enabled: true, floorY: -1.80, floorLayerId: 'layer_floor', restitution: 0.45, friction: 0.66,
    secondary: true, secondaryCount: 2, secondaryLife: 0.32, secondarySpeed: 0.85, secondaryChance: 0.66,
    meshCollision: true, meshNodeId: 'n_collide_fire', sourceLayerId: 'layer_fire', meshThreshold: 0.045,
  };
  sparks.particles.trail = { enabled: true, length: 0.24, width: 0.03, fade: 0.78, color: '#ffb066' };

  // 调整层
  const adjust = baseLayer('layer_adjust', '炉色调·辉光', 'adjustment', {
    label: 'purple',
    transform: { opacity: 72 },
    effects: [
      fxGlow('fx_adj_glow', { threshold: 0.68, radius: 18, intensity: 0.2 }),
      fxHsl('fx_adj_hsl', { hue: 0, saturation: 4, lightness: 0 }),
    ],
    masks: [
      {
        id: 'mask_adj', name: '炉心·柔边', type: 'ellipse', mode: 'add', inverted: false,
        feather: P(150), expansion: P(40), position: P([0, -6]), size: P([920, 690]),
      },
    ],
  });

  // 音频层
  const music = baseLayer('layer_audio_music', '配乐·炉心', 'audio', {
    label: 'green',
    audio: {
      kind: 'forgeScore', volume: P(68), startTime: 0, duration: 15,
      tempo: 86, key: 'D', mood: 'forge',
    },
    transform: { position: [0, 0] },
  });
  const sfx = baseLayer('layer_audio_sfx', '音效·锻锤', 'audio', {
    label: 'green',
    audio: {
      kind: 'forgeSFX', volume: P(84), startTime: 0, duration: 15,
      impactTimes: [6.0, 7.2, 8.5], writeStart: 0, writeEnd: 3.0,
      coolStart: 10.55, coolEnd: 13.4,
    },
    transform: { position: [0, 0] },
  });

  const layers = [
    bg, fogWarm, fogCool, ringOuter, ringInner, textGuide, textFire,
    floor, fire, hammerNull, hammerHandle, hammerHead, sparks,
    lightKey, lightWarm, lightRim, lightFill, camera,
    adjust, music, sfx,
  ];

  const mainComp = {
    id: compId, name: '主合成·锻字', width: 1280, height: 720, fps: 30, duration: 15,
    workStart: 0, workEnd: 15, isMain: true, transparent: false, background: '#07080b',
    motionBlur: { enabled: true, shutterAngle: 180, phase: 0, samples: 5 },
    layers, fields: [fieldSwirl, fieldHeat],
    nodes: {
      nodes: [
        nFieldSwirl, nFieldHeat, nFieldMix, nTextFire, nExtrudeFire, nDeform,
        nDisplayFire, nEmitFire, nCollideFire,
        nSolidFloor, nDisplayFloor, nSolidHandle, nDisplayHandle, nSolidHead, nDisplayHead,
      ],
      edges, groups: [],
    },
  };

  return {
    format: 'forge-motion', version: 1,
    name: '锻字 · 十五秒示例',
    activeCompId: compId,
    comps: [mainComp, ringsComp],
    demo: true,
  };
}

export function createEmptyProject() {
  const comp = {
    id: 'comp_main', name: '主合成', width: 1280, height: 720, fps: 30, duration: 10,
    workStart: 0, workEnd: 10, isMain: true, transparent: false, background: '#0a0b0e',
    motionBlur: { enabled: false, shutterAngle: 180, phase: 0, samples: 4 },
    layers: [], fields: [], nodes: { nodes: [], edges: [], groups: [] },
  };
  return {
    format: 'forge-motion', version: 1, name: '未命名工程', activeCompId: comp.id,
    comps: [comp], demo: false,
  };
}

export function getActiveComp(project) {
  return project.comps.find((c) => c.id === project.activeCompId) || project.comps[0];
}
export function getComp(project, id) {
  return project.comps.find((c) => c.id === id) || null;
}
export function findLayerById(comp, id) {
  return comp.layers.find((l) => l.id === id) || null;
}
export function cloneProject(project) {
  return JSON.parse(JSON.stringify(project));
}

export function createShapeLayer(comp, kind = 'rect', center = [0, 0], extra = {}) {
  const id = uid('layer');
  const base = baseLayer(id, kind === 'ellipse' ? '椭圆 1' : '矩形 1', 'shape', {
    label: kind === 'ellipse' ? 'orange' : 'orange',
    transform: { position: [center[0], center[1]] },
    shape: { ...shapeDefaults(), kind, width: 240, height: 160, radius: 14, fill: '#ff8a3d' },
  });
  return Object.assign(base, extra);
}
export function createTextLayer(comp, content = '火', pos = [0, 0]) {
  return baseLayer(uid('layer'), `字·${content}`, 'text', {
    label: 'orange',
    transform: { position: [pos[0], pos[1]] },
    text: { ...textDefaults(content), size: 220 },
    effects: [],
  });
}
export function createNullLayer(comp, pos = [0, 0, 0], threeD = false) {
  return baseLayer(uid('layer'), '空对象', 'null', {
    label: 'yellow', threeD,
    transform: { position: pos },
  });
}
export function createAdjustmentLayer(comp) {
  return baseLayer(uid('layer'), '调整层', 'adjustment', {
    label: 'purple', effects: [], masks: [],
  });
}
export function createCameraLayer(comp) {
  return baseLayer(uid('layer'), '摄像机', 'camera', {
    label: 'teal', threeD: true, motionBlur: true,
    transform: { position: [0, 0.4, 11] },
    camera: { fov: P(34), near: 0.12, far: 90, target: P([0, 0.4, 0]), focusDistance: P(11), aperture: P(0.016), dofEnabled: true },
  });
}
export function createLightLayer(comp, kind = 'point') {
  return baseLayer(uid('layer'), kind === 'point' ? '点光源' : '平行光', 'light', {
    label: 'yellow', threeD: true,
    transform: { position: [2.2, 3.0, 2.5] },
    light: {
      kind, color: '#ffd2a4', intensity: P(kind === 'point' ? 3.2 : 2.4),
      direction: P([0.45, -0.82, -0.55]), radius: 14, castsShadow: kind === 'directional', shadowStrength: 0.65,
    },
  });
}
export function createParticleLayer(comp, pos = [0, 0, 0]) {
  return baseLayer(uid('layer'), '粒子系统', 'particles', {
    label: 'red', threeD: true, transform: { position: pos },
    particles: particlesDefaults(),
  });
}
export function createAudioLayer(comp, kind = 'forgeScore') {
  return baseLayer(uid('layer'), kind === 'forgeScore' ? '音色·配乐' : '音色·音效', 'audio', {
    label: 'green',
    audio: { kind, volume: P(72), startTime: 0, duration: comp.duration, tempo: 86, key: 'D', impactTimes: [2, 4, 6], writeStart: 0, writeEnd: 2, coolStart: 7, coolEnd: 9 },
  });
}
export function createPrecompLayer(comp, name, compId) {
  return baseLayer(uid('layer'), name || '预合成', 'precomp', {
    label: 'purple',
    precomp: { compId, startTime: 0, timeRemapEnabled: false, timeRemap: P(0) },
    transform: { position: [0, 0] },
  });
}
export function createEmptyComp(project, name = '新合成') {
  const id = uid('comp');
  const comp = {
    id, name, width: 1280, height: 720, fps: 30, duration: 10,
    workStart: 0, workEnd: 10, isMain: false, transparent: true, background: '#07080b',
    motionBlur: { enabled: false, shutterAngle: 180, phase: 0, samples: 4 },
    layers: [], fields: [], nodes: { nodes: [], edges: [], groups: [] },
  };
  project.comps.push(comp);
  return comp;
}

// 三维图层工厂：自动创建节点与显示输出
export function createGeometryLayer(comp, kind = 'roundBox', opts = {}) {
  const id = uid('layer');
  const nid = uid('node'), did = uid('node');
  let outNode;
  if (kind === 'glyph') {
    const tNode = newNode('text', 20, 80, { text: opts.text || '火', textLayerId: opts.textLayerId || '', size: opts.size || 2.6, tracking: 0 });
    tNode.id = nid;
    const eid = uid('node');
    const ext = newNode('extrude', 200, 80, { depth: makeProp(0.4), bevel: makeProp(0.04) });
    ext.id = eid;
    const disp = newNode('display', 380, 80, { targetLayerId: id });
    disp.id = did;
    comp.nodes.nodes.push(tNode, ext, disp);
    comp.nodes.edges.push(newEdge(nid, 'out', eid, 'geom'), newEdge(eid, 'out', did, 'geom'));
    outNode = disp;
  } else {
    const solid = newNode('solid', 40, 80, { kind: kind === 'glyph' ? 'roundBox' : kind, width: 1.6, height: 1.6, depth: 0.5, bevel: 0.06, radius: 0.16, centerY: 0 });
    solid.id = nid;
    const disp = newNode('display', 260, 80, { targetLayerId: id });
    disp.id = did;
    comp.nodes.nodes.push(solid, disp);
    comp.nodes.edges.push(newEdge(nid, 'out', did, 'geom'));
    outNode = disp;
  }
  return baseLayer(id, kind === 'glyph' ? '三维字块' : '三维几何', 'geometry', {
    label: 'orange', threeD: true, nodeId: did,
    transform: { position: [0, 0.4, 0] },
    material: {
      baseColor: '#c9b28d', metallic: P(0.9), roughness: P(0.3), emissiveColor: '#ff6a25', emissiveIntensity: P(0.2),
      opacity: P(100), grid: false, gridColor: '#ff8a45', gridGlow: P(0), castShadow: true, receiveShadow: true,
    },
    pins: [],
  });
}
