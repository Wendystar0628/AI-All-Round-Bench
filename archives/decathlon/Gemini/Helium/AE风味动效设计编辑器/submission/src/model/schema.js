// Schema helpers, prop builders, type constants, and Chinese labels

export const LAYER_TYPE_LABELS = {
  shape: '形状',
  text: '文字',
  null: '空对象',
  adjustment: '调整层',
  precomp: '预合成',
  camera: '摄像机',
  light: '灯光',
  solid3d: '三维实体',
  particle: '粒子',
  field: '空间场',
  audio: '音色',
};

export const LAYER_TYPE_COLORS = {
  shape: '#38bdf8',
  text: '#fbbf24',
  null: '#94a3b8',
  adjustment: '#a78bfa',
  precomp: '#2dd4bf',
  camera: '#fb7185',
  light: '#fde047',
  solid3d: '#fb923c',
  particle: '#f472b6',
  field: '#34d399',
  audio: '#4ade80',
};

export const BLEND_MODES = [
  { id: 'normal', label: '正常' },
  { id: 'add', label: '相加' },
  { id: 'screen', label: '滤色' },
  { id: 'multiply', label: '正片叠底' },
  { id: 'overlay', label: '叠加' },
];

export const TRACK_MATTE_TYPES = [
  { id: 'none', label: '无' },
  { id: 'alpha', label: 'Alpha 遮罩' },
  { id: 'alphaInverted', label: 'Alpha 反转遮罩' },
  { id: 'luma', label: '亮度遮罩' },
  { id: 'lumaInverted', label: '亮度反转遮罩' },
];

export const PORT_TYPES = {
  scalar: { label: '标量', color: '#94a3b8' },
  vector: { label: '向量', color: '#38bdf8' },
  color: { label: '颜色', color: '#f472b6' },
  path: { label: '路径', color: '#fbbf24' },
  geometry: { label: '几何', color: '#fb923c' },
  field: { label: '场', color: '#34d399' },
};

export function isAnimProp(obj) {
  return !!obj && typeof obj === 'object' && ('value' in obj) && Array.isArray(obj.keyframes);
}

export function prop(value, options = {}) {
  return {
    value: Array.isArray(value) ? value.slice() : value,
    animated: !!options.animated,
    keyframes: Array.isArray(options.keyframes) ? options.keyframes : [],
    expression: {
      enabled: !!options.expression?.enabled,
      code: options.expression?.code || '',
    },
    ...(options.isSpatial ? { isSpatial: true } : {}),
    ...(options.kind ? { kind: options.kind } : {}),
  };
}

export function keyframe(time, value, opts = {}) {
  return {
    id: opts.id || `kf_${Math.random().toString(36).slice(2, 9)}`,
    time,
    value: Array.isArray(value) ? value.slice() : value,
    interpIn: opts.interpIn || opts.interp || 'linear',
    interpOut: opts.interpOut || opts.interp || 'linear',
    // Influence (%) in [0.1..100], speed in units/sec (optional, computed/stored)
    inInfluence: opts.inInfluence ?? 33.33,
    inSpeed: opts.inSpeed ?? 0,
    outInfluence: opts.outInfluence ?? 33.33,
    outSpeed: opts.outSpeed ?? 0,
    // Spatial tangents relative to value (for spatial props like position)
    spatialType: opts.spatialType || 'linear', // 'linear' | 'bezier' | 'corner'
    spatialIn: opts.spatialIn ? opts.spatialIn.slice() : [0, 0, 0],
    spatialOut: opts.spatialOut ? opts.spatialOut.slice() : [0, 0, 0],
    spatialBroken: !!opts.spatialBroken,
  };
}

export function makeEasyEaseKeyframe(kf, mode = 'both') {
  if (mode === 'both' || mode === 'in') {
    kf.interpIn = 'bezier';
    kf.inInfluence = 38;
    kf.inSpeed = 0;
  }
  if (mode === 'both' || mode === 'out') {
    kf.interpOut = 'bezier';
    kf.outInfluence = 38;
    kf.outSpeed = 0;
  }
  return kf;
}

export function defaultCompCameraDistance(height, fovDeg = 45) {
  return (height * 0.5) / Math.tan((fovDeg * Math.PI) / 360);
}

export function getActiveComp(project) {
  if (!project || !Array.isArray(project.comps)) return null;
  return project.comps.find((c) => c.id === project.activeCompId) || project.comps[0] || null;
}

export function getCompById(project, compId) {
  return project?.comps?.find((c) => c.id === compId) || null;
}

export function getLayerById(comp, layerId) {
  return comp?.layers?.find((l) => l.id === layerId) || null;
}

export function getLayerByName(comp, name) {
  return comp?.layers?.find((l) => l.name === name) || null;
}

// Generic dotted property path lookup on a layer, e.g. 'transform.rotationZ' or 'material.roughness'
const PROP_ALIASES = {
  'transform.rotation': 'transform.rotationZ',
  'transform.rotZ': 'transform.rotationZ',
  'transform.rotX': 'transform.rotationX',
  'transform.rotY': 'transform.rotationY',
  'position': 'transform.position',
  'scale': 'transform.scale',
  'rotation': 'transform.rotationZ',
  'opacity': 'transform.opacity',
  'anchor': 'transform.anchor',
};

export function resolvePropByPath(layer, rawPath) {
  if (!layer || !rawPath) return null;
  const path = PROP_ALIASES[rawPath] || rawPath;
  const parts = path.split('.');
  let cur = layer;
  for (const part of parts) {
    if (cur == null) return null;
    if (Array.isArray(cur)) {
      const idx = Number(part);
      if (Number.isInteger(idx) && idx >= 0 && idx < cur.length) {
        cur = cur[idx];
      } else {
        // Search by id or name inside arrays (e.g. effects, masks, emitters)
        cur = cur.find((it) => it && (it.name === part || it.id === part || it.type === part));
      }
    } else {
      cur = cur[part];
    }
  }
  return isAnimProp(cur) ? cur : null;
}

export function getPropAtPathParent(layer, rawPath) {
  const path = PROP_ALIASES[rawPath] || rawPath;
  const parts = path.split('.');
  const last = parts.pop();
  let cur = layer;
  for (const part of parts) {
    if (cur == null) return null;
    if (Array.isArray(cur)) {
      const idx = Number(part);
      cur = Number.isInteger(idx) ? cur[idx] : cur.find((it) => it && (it.name === part || it.id === part || it.type === part));
    } else {
      cur = cur[part];
    }
  }
  return { parent: cur, key: last, normalizedPath: path };
}
