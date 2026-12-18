// 工程数据模型：工程 / 合成 / 图层 / 属性 / 关键帧
import { uid, deepClone, hexToRgba } from './util.js';

export const LAYER_TYPES = {
  shape:      { label: '形状图层', icon: '◆' },
  text:       { label: '文字图层', icon: 'T' },
  null:       { label: '空对象',   icon: '○' },
  adjustment: { label: '调整图层', icon: '◐' },
  precomp:    { label: '预合成',   icon: '▣' },
  camera:     { label: '摄像机',   icon: '摄' },
  light:      { label: '灯光',     icon: '灯' },
  solid3d:    { label: '三维实体', icon: '体' },
  particle:   { label: '粒子图层', icon: '粒' },
  audio:      { label: '音色图层', icon: '音' },
  node:       { label: '节点图层', icon: '节' },
};

export const BLEND_MODES = [
  ['normal', '正常'], ['add', '相加'], ['screen', '滤色'], ['multiply', '正片叠底'], ['overlay', '叠加'],
];

let propSeq = 0;
export function createProp(type, value, opts = {}) {
  return {
    id: 'prop_' + (++propSeq) + '_' + Math.floor(Math.random() * 1e6).toString(36),
    name: opts.name || '',
    type,                      // number | vector2 | vector3 | color | path | string | bool | enum
    value: deepClone(value),
    animated: false,
    keys: [],
    expr: '', exprOn: false,
    min: opts.min, max: opts.max, step: opts.step,
    options: opts.options,     // enum 选项
    unit: opts.unit || '',
  };
}

export function createKey(time, value, opts = {}) {
  return {
    id: uid('key'),
    time, value: deepClone(value),
    outI: opts.outI || 'bezier', inI: opts.inI || 'bezier',
    // 时间缓动控制点（归一化段空间中的偏移）
    tOut: opts.tOut || { x: 0.33, y: 0.33 },
    tIn: opts.tIn || { x: 0.33, y: 0.33 },
    // 空间切线（值空间中的偏移向量）；null 表示自动
    sOut: opts.sOut ?? null, sIn: opts.sIn ?? null,
    spatial: opts.spatial || 'auto',   // auto | corner
  };
}

export function createTransform(is3D = false) {
  return {
    anchor: createProp('vector2', [0, 0], { name: '锚点' }),
    anchorZ: createProp('number', 0, { name: '锚点 Z' }),
    position: Object.assign(createProp('vector2', [0, 0], { name: '位置' }), { spatial: true }),
    positionZ: createProp('number', 0, { name: 'Z 位置' }),
    scale: createProp('vector2', [100, 100], { name: '缩放', min: -500, max: 500 }),
    scaleZ: createProp('number', 100, { name: 'Z 缩放' }),
    rotation: createProp('number', 0, { name: '旋转' }),
    rotationX: createProp('number', 0, { name: 'X 旋转' }),
    rotationY: createProp('number', 0, { name: 'Y 旋转' }),
    opacity: createProp('number', 100, { name: '不透明度', min: 0, max: 100 }),
  };
}

export function createMask(name = '蒙版') {
  return {
    id: uid('mask'), name, visible: true, inverted: false,
    feather: createProp('number', 0, { name: '羽化', min: 0, max: 500 }),
    opacity: createProp('number', 100, { name: '不透明度', min: 0, max: 100 }),
    path: createProp('path', { contours: [] }, { name: '蒙版路径' }),
    mode: 'add', // add | subtract
  };
}

export const EFFECT_TYPES = {
  blur:   { label: '高斯模糊', params: [['radius', '半径', 20, 0, 500]] },
  glow:   { label: '发光',     params: [['threshold', '阈值', 0.6, 0, 1], ['radius', '半径', 30, 0, 300], ['intensity', '强度', 1.2, 0, 5], ['color', '颜色', '#ffb35c', 'color']] },
  shadow: { label: '投影',     params: [['offsetX', '偏移 X', 12, -500, 500], ['offsetY', '偏移 Y', 12, -500, 500], ['radius', '柔和', 16, 0, 300], ['opacity', '不透明度', 0.6, 0, 1], ['color', '颜色', '#000000', 'color']] },
  hsb:    { label: '色相/饱和度/亮度', params: [['hue', '色相', 0, -180, 180], ['saturation', '饱和度', 0, -100, 100], ['brightness', '亮度', 0, -100, 100], ['contrast', '对比度', 0, -100, 100]] },
};

export function createEffect(type) {
  const def = EFFECT_TYPES[type];
  const params = {};
  for (const [key, label, defaultVal, min, max] of def.params) {
    const isColor = max === 'color';
    params[key] = createProp(isColor ? 'color' : 'number', defaultVal, { name: label, min: isColor ? undefined : min, max: isColor ? undefined : max });
  }
  return { id: uid('fx'), type, name: def.label, visible: true, params };
}

export function createLayer(type, name, comp) {
  const layer = {
    id: uid('layer'), type, name: name || LAYER_TYPES[type].label,
    visible: true, locked: false, collapsed: false,
    inPoint: 0, outPoint: comp ? comp.duration : 10,
    parent: null, is3D: false, screenSpace: false,
    blend: 'normal',
    transform: createTransform(false),
    masks: [], effects: [], motionBlur: true,
    trackMatte: null, // { layerId, mode: 'alpha'|'alphaInv'|'luma'|'lumaInv' }
  };
  const t = layer.transform;
  switch (type) {
    case 'shape':
      layer.content = { groups: [] };
      break;
    case 'text':
      layer.text = {
        content: createProp('string', '文本', { name: '文字' }),
        fontFamily: createProp('enum', '"Microsoft YaHei","SimHei",sans-serif', { name: '字体', options: [
          ['"Microsoft YaHei","SimHei",sans-serif', '微软雅黑 / 黑体'],
          ['"SimHei",sans-serif', '黑体'],
          ['"SimSun",serif', '宋体'],
          ['"KaiTi",serif', '楷体'],
          ['"Arial Black",sans-serif', 'Arial Black'],
          ['Georgia,serif', 'Georgia'],
          ['"Courier New",monospace', 'Courier New'],
        ] }),
        fontSize: createProp('number', 120, { name: '字号', min: 1, max: 2000 }),
        fontWeight: createProp('enum', '700', { name: '字重', options: [['400', '常规'], ['700', '粗体'], ['900', '特粗']] }),
        lineHeight: createProp('number', 1.25, { name: '行距', min: 0.5, max: 4, step: 0.05 }),
        letterSpacing: createProp('number', 0, { name: '字距', min: -100, max: 500 }),
        align: createProp('enum', 'center', { name: '对齐', options: [['left', '左'], ['center', '中'], ['right', '右']] }),
        color: createProp('color', '#f5e9d8', { name: '颜色' }),
        animators: [],
      };
      t.position.value = comp ? [comp.width / 2, comp.height / 2] : [0, 0];
      t.anchor.value = [0, 0];
      break;
    case 'precomp':
      layer.refComp = null;
      layer.timeRemap = createProp('number', 0, { name: '时间重映射' });
      layer.startOffset = 0;
      break;
    case 'camera':
      layer.is3D = true;
      layer.camera = {
        pointOfInterest: createProp('vector3', comp ? [comp.width / 2, comp.height / 2, 0] : [0, 0, 0], { name: '目标点' }),
        fov: createProp('number', 40, { name: '视角', min: 5, max: 120 }),
        focusDistance: createProp('number', 1000, { name: '对焦距离', min: 1, max: 20000 }),
        aperture: createProp('number', 4, { name: '光圈', min: 0.4, max: 64 }),
      };
      t.position.value = comp ? [comp.width / 2, comp.height / 2] : [0, 0];
      t.positionZ.value = comp ? -((comp.height / 2) / Math.tan(20 * Math.PI / 180)) : -1000;
      break;
    case 'light':
      layer.is3D = true;
      layer.light = {
        lightType: createProp('enum', 'directional', { name: '类型', options: [['directional', '平行光'], ['point', '点光源']] }),
        color: createProp('color', '#ffffff', { name: '颜色' }),
        intensity: createProp('number', 1.5, { name: '强度', min: 0, max: 50 }),
        direction: createProp('vector3', [-0.4, -0.7, -0.6], { name: '方向' }),
        range: createProp('number', 1200, { name: '范围', min: 1, max: 20000 }),
        castShadow: createProp('bool', true, { name: '投射阴影' }),
      };
      t.position.value = comp ? [comp.width * 0.3, comp.height * 0.25] : [0, 0];
      t.positionZ.value = -400;
      break;
    case 'solid3d':
      layer.is3D = true;
      layer.solid = {
        sourceType: createProp('enum', 'text', { name: '源', options: [['text', '文字图层'], ['shape', '形状图层'], ['self', '自绘路径']] }),
        sourceLayer: createProp('string', '', { name: '源图层' }),
        selfPath: createProp('path', { contours: [] }, { name: '路径' }),
        depth: createProp('number', 60, { name: '挤出深度', min: 0, max: 2000 }),
        bevelSize: createProp('number', 4, { name: '倒角大小', min: 0, max: 200 }),
        bevelThickness: createProp('number', 4, { name: '倒角厚度', min: 0, max: 200 }),
        curveSegments: 24,
        bend: createProp('number', 0, { name: '弯曲', min: -180, max: 180 }),
        twist: createProp('number', 0, { name: '扭转', min: -360, max: 360 }),
      };
      layer.material = {
        baseColor: createProp('color', '#8a8f98', { name: '基础色' }),
        metalness: createProp('number', 0.8, { name: '金属度', min: 0, max: 1, step: 0.01 }),
        roughness: createProp('number', 0.35, { name: '粗糙度', min: 0.02, max: 1, step: 0.01 }),
        emissionColor: createProp('color', '#ff7a1f', { name: '发光颜色' }),
        emissionIntensity: createProp('number', 0, { name: '发光强度', min: 0, max: 20, step: 0.1 }),
        opacity: createProp('number', 1, { name: '不透明度', min: 0, max: 1, step: 0.01 }),
      };
      layer.castShadow = true; layer.receiveShadow = true;
      layer.pins = [];   // 图钉
      layer.fields = []; // 影响本层的场引用 {fieldLayerId}
      break;
    case 'particle':
      layer.is3D = true;
      layer.particles = {
        emitters: [],
        gravity: createProp('vector3', [0, 900, 0], { name: '重力' }),
        drag: createProp('number', 0.4, { name: '阻力', min: 0, max: 10, step: 0.05 }),
        seed: createProp('number', 1, { name: '随机种子', min: 0, max: 99999 }),
        lifetime: createProp('vector2', [0.6, 1.4], { name: '寿命范围' }),
        sizeOverLife: createProp('vector2', [4, 0.5], { name: '大小 起/终' }),
        colorOverLife: createProp('color', '#fff3d6', { name: '颜色（起）' }),
        colorOverLifeEnd: createProp('color', '#ff3b1f', { name: '颜色（终）' }),
        opacityOverLife: createProp('vector2', [1, 0], { name: '透明度 起/终' }),
        additive: true,
        collision: { enabled: true, targets: [], restitution: 0.35, friction: 0.35, secondary: 2, secondaryChance: 0.25, colorShift: true },
        trails: { enabled: true, length: 10, width: 2.5, color: '#ffb35c', fade: true },
        fields: [],
      };
      break;
    case 'audio':
      layer.audio = {
        synth: createProp('enum', 'pad', { name: '音色', options: [['pad', '低鸣铺底'], ['clang', '金属锤击'], ['whoosh', '风声'], ['crackle', '火星滋滋'], ['hiss', '冷却嘶声'], ['pluck', '笔触轻响']] }),
        freq: createProp('number', 220, { name: '频率', min: 20, max: 8000 }),
        gain: createProp('number', 0.4, { name: '增益', min: 0, max: 2, step: 0.01 }),
        attack: createProp('number', 0.01, { name: '起音', min: 0, max: 5, step: 0.01 }),
        decay: createProp('number', 0.4, { name: '衰减', min: 0.02, max: 10, step: 0.01 }),
        filterFreq: createProp('number', 1200, { name: '滤波频率', min: 40, max: 16000 }),
        triggers: createProp('string', '', { name: '触发时刻（秒，逗号分隔）' }),
      };
      break;
    case 'node':
      layer.nodeGraph = { nodes: [], connections: [], groups: [] };
      layer.nodeDisplay = {
        mode: createProp('enum', 'fill', { name: '显示', options: [['fill', '填充'], ['stroke', '描边'], ['points', '点'], ['mesh', '网格']] }),
        color: createProp('color', '#7fd4ff', { name: '颜色' }),
        lineWidth: createProp('number', 2, { name: '线宽', min: 0.5, max: 50 }),
      };
      break;
    case 'adjustment':
      break;
    case 'null':
      break;
  }
  return layer;
}

export function createShapeGroup(name = '组') {
  return { id: uid('grp'), name, visible: true, items: [], transform: { anchor: [0, 0], position: [0, 0], scale: [100, 100], rotation: 0 } };
}
export function createPathItem(path, name = '路径') {
  return { id: uid('item'), kind: 'path', name, path: createProp('path', path || { contours: [] }, { name }) };
}
export function createFillItem(color = '#ffb35c') {
  return { id: uid('item'), kind: 'fill', name: '填充', color: createProp('color', color, { name: '颜色' }), opacity: createProp('number', 100, { name: '不透明度', min: 0, max: 100 }) };
}
export function createStrokeItem(color = '#ffe9c8', width = 8) {
  return { id: uid('item'), kind: 'stroke', name: '描边', color: createProp('color', color, { name: '颜色' }), width: createProp('number', width, { name: '宽度', min: 0.1, max: 500 }), opacity: createProp('number', 100, { name: '不透明度', min: 0, max: 100 }), cap: 'round' };
}
export function createTrimItem() {
  return { id: uid('item'), kind: 'trim', name: '修剪路径',
    start: createProp('number', 0, { name: '起点', min: 0, max: 100 }),
    end: createProp('number', 100, { name: '终点', min: 0, max: 100 }),
    offset: createProp('number', 0, { name: '偏移', min: -360, max: 360 }) };
}
export function createRepeaterItem() {
  return { id: uid('item'), kind: 'repeater', name: '重复器',
    copies: createProp('number', 3, { name: '副本数', min: 1, max: 200 }),
    offset: createProp('vector2', [40, 0], { name: '偏移' }),
    rotation: createProp('number', 0, { name: '旋转' }),
    scale: createProp('vector2', [100, 100], { name: '缩放' }) };
}
export function createMergeItem(op = 'union') {
  return { id: uid('item'), kind: 'merge', name: '合并路径', op: createProp('enum', op, { name: '运算', options: [['union', '并集'], ['subtract', '差集'], ['intersect', '交集'], ['exclude', '排除']] }) };
}

export function createComp(name, width = 1920, height = 1080, fps = 30, duration = 15) {
  return {
    id: uid('comp'), name, width, height, fps, duration,
    bg: '#0d0a08',
    transparentBg: false,
    workStart: 0, workEnd: duration, loop: true,
    motionBlur: { on: false, shutterAngle: 180, shutterPhase: 0 },
    layers: [],
    fields: [],
  };
}

export function createProject(name = '未命名工程') {
  return { id: uid('proj'), name, version: 1, comps: [], activeComp: null, settings: {} };
}

// ---- 属性路径存取 ----
export function getProp(layer, path) {
  const parts = path.split('.');
  let obj = layer;
  for (let i = 0; i < parts.length; i++) {
    if (obj == null) return null;
    obj = obj[parts[i]];
  }
  return obj && obj.type && obj.keys ? obj : null;
}

export function listAnimatableProps(layer, prefix = '', out = []) {
  for (const [k, v] of Object.entries(layer)) {
    if (k === 'id' || k === 'type') continue;
    const path = prefix ? prefix + '.' + k : k;
    if (v && typeof v === 'object') {
      if (v.type && Array.isArray(v.keys)) out.push({ path, prop: v, label: v.name || k });
      else if (k === 'transform' || k === 'material' || k === 'camera' || k === 'light' || k === 'solid' || k === 'text' || k === 'particles' || k === 'audio' || k === 'nodeDisplay') {
        listAnimatableProps(v, path, out);
      }
    }
  }
  // 效果参数
  (layer.effects || []).forEach((fx, i) => {
    for (const [k, p] of Object.entries(fx.params || {})) out.push({ path: `effects.${i}.params.${k}`, prop: p, label: fx.name + '·' + (p.name || k) });
  });
  (layer.masks || []).forEach((m, i) => {
    out.push({ path: `masks.${i}.path`, prop: m.path, label: m.name + '·路径' });
    out.push({ path: `masks.${i}.feather`, prop: m.feather, label: m.name + '·羽化' });
    out.push({ path: `masks.${i}.opacity`, prop: m.opacity, label: m.name + '·不透明度' });
  });
  return out;
}

export function findLayer(comp, id) { return comp.layers.find(l => l.id === id) || null; }
export function layerIndex(comp, id) { return comp.layers.findIndex(l => l.id === id); }
