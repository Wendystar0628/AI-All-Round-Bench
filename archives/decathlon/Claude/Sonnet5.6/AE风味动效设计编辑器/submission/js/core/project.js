// 工程数据模型与工厂函数
import { P } from './anim.js';

export const LAYER_TYPES = {
  shape: { name: '形状', color: '#5aa9e6' },
  text: { name: '文字', color: '#e6c15a' },
  solid: { name: '纯色', color: '#9aa0a8' },
  null: { name: '空对象', color: '#c96f6f' },
  adjustment: { name: '调整图层', color: '#b08be0' },
  precomp: { name: '预合成', color: '#7fb77e' },
  camera: { name: '摄像机', color: '#e08a5a' },
  light: { name: '灯光', color: '#f2d27a' },
  geo: { name: '三维几何', color: '#4fc1b0' },
  particles: { name: '粒子', color: '#ff8a4c' },
  audio: { name: '音色', color: '#7d86e8' },
  field: { name: '场', color: '#d678b8' },
};
export const BLEND_MODES = [['normal', '正常'], ['add', '相加'], ['screen', '滤色'], ['multiply', '正片叠底'], ['overlay', '叠加']];
export const MATTE_MODES = [['alpha', 'Alpha 遮罩'], ['alphaInv', 'Alpha 反转'], ['luma', '亮度遮罩'], ['lumaInv', '亮度反转']];

export function uid(project, prefix) {
  project.nextId = (project.nextId || 1) + 1;
  return `${prefix}${project.nextId}`;
}

export function newProject(name = '未命名工程') {
  const p = { format: 'ae-flavor-editor', version: 1, name, nextId: 1, comps: {}, compOrder: [], activeComp: null };
  const c = addComp(p, { name: '合成 1' });
  p.activeComp = c.id;
  return p;
}

export function addComp(project, opts = {}) {
  const id = uid(project, 'C');
  const c = {
    id, name: opts.name || `合成 ${project.compOrder.length + 1}`,
    width: opts.width || 1920, height: opts.height || 1080, fps: opts.fps || 30,
    duration: opts.duration || 10, workStart: 0, workEnd: opts.duration || 10,
    bg: opts.bg || [0.05, 0.05, 0.06], bgAlpha: opts.bgAlpha ?? 1,
    motionBlur: opts.motionBlur ?? true, shutterAngle: 180, shutterPhase: -90,
    env: { preset: opts.envPreset || 'studio', intensity: P('num', 100), rotation: P('num', 0) },
    layers: [],
    graph: { nodes: {} },
  };
  project.comps[id] = c;
  project.compOrder.push(id);
  return c;
}

export function defaultTransform(comp) {
  return {
    anchorPoint: P('vec3', [0, 0, 0]),
    position: P('vec3', [comp.width / 2, comp.height / 2, 0], { spatial: true }),
    scale: P('vec3', [100, 100, 100]),
    xRotation: P('num', 0),
    yRotation: P('num', 0),
    rotation: P('num', 0),
    opacity: P('num', 100),
  };
}

export function cameraZoom(comp) { return (comp.width * 50) / 36; }
export const fovFromZoom = (comp, zoom) => (2 * Math.atan(comp.width / 2 / zoom) * 180) / Math.PI;

export function defaultMaterial(opts = {}) {
  return {
    baseColor: P('color', opts.baseColor || [0.75, 0.73, 0.7]),
    metallic: P('num', opts.metallic ?? 0),
    roughness: P('num', opts.roughness ?? 45),
    emissiveColor: P('color', opts.emissiveColor || [1, 0.5, 0.15]),
    emissive: P('num', opts.emissive ?? 0),
    opacity: P('num', opts.opacity ?? 100),
    texture: P('num', opts.texture ?? 0),
    heatField: null,
    heatAmount: P('num', 60),
    sideCool: P('num', opts.sideCool ?? 0), // 侧壁发光衰减：挤出体侧面比正面冷，字形更清楚
  };
}

export function newShapeItem(project, type, opts = {}) {
  const base = { id: uid(project, 'i'), type, name: { rect: '矩形', ellipse: '椭圆', path: '路径', polygon: '多边形', star: '星形' }[type] };
  if (type === 'path') base.path = P('path', opts.path || []);
  else {
    base.position = P('vec2', opts.position || [0, 0]);
    if (type === 'rect' || type === 'ellipse') base.size = P('vec2', opts.size || [300, 200]);
    if (type === 'rect') base.roundness = P('num', opts.roundness || 0);
    if (type === 'polygon' || type === 'star') {
      base.points = P('num', opts.points || (type === 'star' ? 5 : 6));
      base.radius = P('num', opts.radius || 160);
      base.rotation = P('num', 0);
    }
    if (type === 'star') base.inner = P('num', opts.inner || 70);
  }
  return base;
}
export const SHAPE_OPS = {
  trim: '修剪路径', repeater: '重复器', merge: '合并路径', offset: '偏移路径', round: '圆角', wiggle: '摆动路径',
};
export function newShapeOp(project, type) {
  const op = { id: uid(project, 'o'), type, on: true };
  if (type === 'trim') Object.assign(op, { start: P('num', 0), end: P('num', 100), offset: P('num', 0), mode: P('enum', 'simultaneous') });
  if (type === 'repeater') Object.assign(op, {
    copies: P('num', 3), offset: P('num', 0), position: P('vec2', [120, 0]), rotation: P('num', 0), scale: P('num', 100),
    anchor: P('vec2', [0, 0]), startOpacity: P('num', 100), endOpacity: P('num', 100),
  });
  if (type === 'merge') Object.assign(op, { mode: P('enum', 'union') });
  if (type === 'offset') Object.assign(op, { amount: P('num', 10), join: P('enum', 'round') });
  if (type === 'round') Object.assign(op, { radius: P('num', 20) });
  if (type === 'wiggle') Object.assign(op, { amount: P('num', 10), size: P('num', 30), speed: P('num', 2) });
  return op;
}
export function defaultShape(opts = {}) {
  return {
    items: [], ops: [],
    fill: { on: opts.fillOn ?? true, color: P('color', opts.fill || [0.36, 0.66, 0.9]), opacity: P('num', 100), rule: 'evenodd', gradientOn: false, color2: P('color', [0.1, 0.1, 0.2]), gradientAngle: P('num', 90) },
    stroke: { on: opts.strokeOn ?? false, color: P('color', opts.stroke || [1, 1, 1]), opacity: P('num', 100), width: P('num', opts.strokeWidth || 6), cap: 'round', join: 'round' },
  };
}
export function defaultText(opts = {}) {
  return {
    source: P('str', opts.text ?? '文字'),
    font: opts.font || 'sans',
    size: P('num', opts.size || 120),
    lineHeight: P('num', 130),
    align: opts.align || 'center',
    tracking: P('num', 0),
    fillOn: true,
    fill: P('color', opts.fill || [0.95, 0.94, 0.9]),
    strokeOn: false,
    strokeColor: P('color', [0, 0, 0]),
    strokeWidth: P('num', 4),
    animators: [],
  };
}
export function newAnimator(project) {
  return {
    id: uid(project, 'a'), name: '动画器', basedOn: 'char',
    start: P('num', 0), end: P('num', 100), offset: P('num', 0), smoothness: P('num', 50), shape: 'smooth',
    position: P('vec2', [0, 0]), rotation: P('num', 0), scale: P('num', 100), opacity: P('num', 100),
  };
}
export function newMask(project, path, i = 1) {
  return { id: uid(project, 'm'), name: `蒙版 ${i}`, mode: 'add', inverted: false, path: P('path', path), feather: P('num', 0), opacity: P('num', 100), expansion: P('num', 0) };
}
export function newPin(project, pos, type = 'position') {
  return {
    id: uid(project, 'p'), name: '图钉', type, rest: [pos[0], pos[1]],
    position: P('vec2', [pos[0], pos[1]]), rotation: P('num', 0), scale: P('num', 100), radius: 60,
  };
}

export const EFFECTS = {
  blur: { name: '高斯模糊', params: { radius: ['num', 20, '半径', { min: 0, max: 600 }] } },
  glow: { name: '发光', params: { threshold: ['num', 60, '阈值 %', { min: 0, max: 100 }], radius: ['num', 30, '半径', { min: 0, max: 500 }], intensity: ['num', 100, '强度 %', { min: 0, max: 500 }], tint: ['color', [1, 1, 1], '着色'] } },
  shadow: { name: '投影', params: { color: ['color', [0, 0, 0], '颜色'], opacity: ['num', 60, '不透明度 %', { min: 0, max: 100 }], angle: ['num', 135, '方向 °'], distance: ['num', 24, '距离'], softness: ['num', 16, '柔和度', { min: 0, max: 400 }] } },
  hsl: { name: '色相／饱和度／亮度', params: { hue: ['num', 0, '色相 °'], saturation: ['num', 0, '饱和度', { min: -100, max: 100 }], lightness: ['num', 0, '亮度', { min: -100, max: 100 }] } },
  brightness: { name: '亮度与对比度', params: { brightness: ['num', 0, '亮度', { min: -100, max: 100 }], contrast: ['num', 0, '对比度', { min: -100, max: 100 }] } },
  fill: { name: '填充', params: { color: ['color', [1, 0.6, 0.2], '颜色'], amount: ['num', 100, '混合 %', { min: 0, max: 100 }] } },
  noise: { name: '颗粒', params: { amount: ['num', 8, '数量 %', { min: 0, max: 100 }] } },
  slider: { name: '滑块控制', control: true, params: { value: ['num', 0, '滑块'] } },
  angle: { name: '角度控制', control: true, params: { value: ['num', 0, '角度'] } },
  colorctl: { name: '颜色控制', control: true, params: { value: ['color', [1, 1, 1], '颜色'] } },
  point: { name: '点控制', control: true, params: { value: ['vec2', [0, 0], '点'] } },
  checkbox: { name: '复选框控制', control: true, params: { value: ['bool', false, '复选框'] } },
};
export function newEffect(project, type) {
  const def = EFFECTS[type];
  const e = { id: uid(project, 'e'), type, name: def.name, on: true };
  for (const [k, [kind, val]] of Object.entries(def.params)) e[k] = P(kind, Array.isArray(val) ? val.slice() : val);
  return e;
}

export function newEmitter(project, type = 'point') {
  return {
    id: uid(project, 'em'), name: { point: '点发射器', surface: '表面发射器', path: '曲线发射器' }[type], type, on: true,
    source: null, position: P('vec3', [0, 0, 0]), direction: P('vec3', [0, -1, 0]), spread: P('num', 30),
    rate: P('num', 120), speed: P('num', 420), speedVar: P('num', 30), life: P('num', 1.6), lifeVar: P('num', 30),
    size: P('num', 8), bursts: [], useNormal: true, weightField: null, inheritVelocity: P('num', 0),
    startTime: 0, endTime: null,
  };
}
export function defaultParticles(project) {
  return {
    emitters: [newEmitter(project, 'point')],
    gravity: P('vec3', [0, 500, 0]), wind: P('vec3', [0, 0, 0]), drag: P('num', 0.4),
    attractors: [], fields: [],
    collision: {
      on: false, colliders: [], restitution: P('num', 45), friction: P('num', 20),
      colorOn: false, hitColor: P('color', [1, 0.85, 0.4]), lifeScale: P('num', 100),
      secondary: false, secondaryCount: P('num', 2), secondarySpeed: P('num', 40), secondaryLife: P('num', 35),
    },
    blend: 'add', shape: 'streak',
    colorStart: P('color', [1, 0.93, 0.7]), colorMid: P('color', [1, 0.55, 0.12]), colorEnd: P('color', [0.55, 0.08, 0.01]),
    opacityStart: P('num', 100), opacityEnd: P('num', 0), sizeEnd: P('num', 30), intensity: P('num', 200), streak: P('num', 1.2),
    trail: { on: true, length: P('num', 0.08), width: P('num', 60), opacity: P('num', 70), color: P('color', [1, 0.45, 0.1]) },
    maxParticles: 3000, seed: 7,
  };
}
export function newAttractor(project) {
  return { id: uid(project, 'at'), position: P('vec3', [960, 540, 0]), strength: P('num', 400), radius: P('num', 600) };
}
export function defaultField(type = 'falloff') {
  return {
    type, shape: 'sphere', direction: 'radial',
    radius: P('num', 220), inner: P('num', 20), strength: P('num', 100),
    frequency: P('num', 8), evolution: P('num', 0), vector: P('vec3', [0, 0, 1]), pull: P('num', 0), lift: P('num', 0), seed: 3,
  };
}

export function defaultAudio(instrument = 'taiko') {
  return {
    instrument, gain: P('num', 80), pan: P('num', 0), pitch: P('num', 0),
    notes: '0:D2', attack: P('num', 0.005), release: P('num', 0.8), brightness: P('num', 50), reverb: P('num', 25),
  };
}

export function newLayer(project, comp, type, opts = {}) {
  const id = uid(project, 'L');
  const layer = {
    id, type, name: opts.name || `${LAYER_TYPES[type].name} ${comp.layers.filter((l) => l.type === type).length + 1}`,
    label: LAYER_TYPES[type].color,
    inPoint: opts.inPoint ?? 0, outPoint: opts.outPoint ?? comp.duration, startTime: opts.startTime ?? 0,
    visible: true, locked: false, solo: false, motionBlur: false,
    threeD: opts.threeD ?? ['camera', 'light', 'geo', 'field', 'particles'].includes(type),
    parent: null, parentOffset: null, blend: 'normal', matte: null,
    transform: defaultTransform(comp), masks: [], effects: [], pins: [],
    lit: false, castShadow: false, receiveShadow: true,
  };
  if (['camera', 'light'].includes(type)) layer.castShadow = false;
  if (type === 'solid') layer.solid = { color: P('color', opts.color || [0.2, 0.2, 0.25]), width: opts.width || comp.width, height: opts.height || comp.height };
  if (type === 'shape') layer.shape = defaultShape(opts);
  if (type === 'text') layer.text = defaultText(opts);
  if (type === 'precomp') layer.precomp = { compId: opts.compId, timeRemapOn: false, timeRemap: P('num', 0), stretch: 100, collapse: false };
  if (type === 'camera') {
    const z = cameraZoom(comp);
    layer.transform.position.value = [comp.width / 2, comp.height / 2, -z];
    layer.camera = {
      pointOfInterest: P('vec3', [comp.width / 2, comp.height / 2, 0], { spatial: true }),
      fov: P('num', Math.round(fovFromZoom(comp, z) * 10) / 10), focusDistance: P('num', Math.round(z)), aperture: P('num', 0), dofOn: false,
    };
  }
  if (type === 'light') {
    const lt = opts.lightType || 'directional';
    layer.transform.position.value = [comp.width / 2 - 500, comp.height / 2 - 600, -900];
    layer.light = {
      type: lt, color: P('color', [1, 0.96, 0.9]), intensity: P('num', 100),
      target: P('vec3', [comp.width / 2, comp.height / 2, 0]), castShadow: lt === 'directional', softness: P('num', 3), range: P('num', 1500),
    };
  }
  if (type === 'geo') {
    layer.geo = {
      source: opts.source || { type: 'primitive' },
      primitive: { shape: opts.primitive || 'box', width: P('num', 300), height: P('num', 300), depth: P('num', 300), radius: P('num', 150), bevel: P('num', 12) },
      extrude: { depth: P('num', 80), bevel: P('num', 6), segments: 3 },
      material: defaultMaterial(opts.material || {}),
      deformers: [],
    };
    layer.castShadow = true;
  }
  if (type === 'particles') { layer.particles = defaultParticles(project); layer.motionBlur = true; }
  if (type === 'field') { layer.field = defaultField(opts.fieldType || 'falloff'); layer.name = opts.name || { falloff: '衰减场', noise: '噪声场', vortex: '旋涡场' }[opts.fieldType || 'falloff']; }
  if (type === 'audio') { layer.audio = defaultAudio(opts.instrument || 'taiko'); }
  return layer;
}

export function newDeformer(project, type) {
  const d = { id: uid(project, 'd'), type, on: true };
  if (type === 'bend') Object.assign(d, { axis: P('enum', 'x'), angle: P('num', 45), length: P('num', 600) });
  if (type === 'twist') Object.assign(d, { axis: P('enum', 'y'), angle: P('num', 45), length: P('num', 600) });
  if (type === 'field') Object.assign(d, { field: null, mode: P('enum', 'field'), strength: P('num', 40), vector: P('vec3', [0, 0, 1]) });
  if (type === 'squash') Object.assign(d, { field: null, amount: P('num', 20), axis: P('enum', 'z') });
  if (type === 'noise') Object.assign(d, { amount: P('num', 6), frequency: P('num', 10), evolution: P('num', 0) });
  return d;
}
export const DEFORMERS = { bend: '弯曲', twist: '扭转', field: '场驱动位移', squash: '场驱动挤压', noise: '噪声起伏' };

export function getComp(project, id) { return project.comps[id]; }
export function getLayer(comp, id) { return comp.layers.find((l) => l.id === id) || null; }
export const layerIndex = (comp, id) => comp.layers.findIndex((l) => l.id === id);

// 深拷贝图层并重新分配内部 id
export function cloneLayer(project, layer) {
  const l = JSON.parse(JSON.stringify(layer));
  l.id = uid(project, 'L');
  return l;
}
