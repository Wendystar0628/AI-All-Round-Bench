import { m4, v3 } from '../core/math.js';
import { sampleKeyframesOnly, setPropValueAtTime } from './keyframes.js';
import { evaluateExpression } from './expressions.js';
import { getLayerById, defaultCompCameraDistance } from '../model/schema.js';

// Global live expression errors map: key = `${layerId}:${propPath}` -> message
export const expressionErrors = new Map();

const _EVAL_ALIASES = {
  'transform.rotation': 'transform.rotationZ',
  'transform.rotZ': 'transform.rotationZ',
  'transform.rotX': 'transform.rotationX',
  'transform.rotY': 'transform.rotationY',
};

// Active evaluation call stack to detect cyclic cross-layer expression references
const _evalStack = new Set();
let _cycleOccurred = false;

export function evalProp(comp, layer, propPath, propObj, time) {
  if (!propObj) return 0;
  const normPath = _EVAL_ALIASES[propPath] || propPath;
  const baseVal = sampleKeyframesOnly(propObj, time);
  if (!propObj.expression?.enabled || !propObj.expression?.code?.trim()) {
    if (layer && normPath) expressionErrors.delete(`${layer.id}:${normPath}`);
    return baseVal;
  }
  const key = `${comp?.id || ''}:${layer?.id || ''}:${normPath}`;
  if (_evalStack.has(key)) {
    expressionErrors.set(`${layer?.id}:${normPath}`, `检测到循环引用：${normPath} 依赖自身`);
    _cycleOccurred = true;
    return baseVal;
  }
  const isRoot = _evalStack.size === 0;
  if (isRoot) _cycleOccurred = false;
  _evalStack.add(key);
  try {
    return evaluateExpression(
      comp,
      layer,
      normPath,
      propObj,
      time,
      baseVal,
      (c, l, pp, po, t) => evalProp(c, l, pp, po, t),
      expressionErrors,
      () => _cycleOccurred
    );
  } finally {
    _evalStack.delete(key);
    if (isRoot) _cycleOccurred = false;
  }
}

export function evalLayerTransform(comp, layer, time) {
  const tr = layer.transform;
  const anchor = evalProp(comp, layer, 'transform.anchor', tr.anchor, time);
  const position = evalProp(comp, layer, 'transform.position', tr.position, time);
  const scalePct = evalProp(comp, layer, 'transform.scale', tr.scale, time);
  const rx = evalProp(comp, layer, 'transform.rotationX', tr.rotationX, time);
  const ry = evalProp(comp, layer, 'transform.rotationY', tr.rotationY, time);
  const rz = evalProp(comp, layer, 'transform.rotationZ', tr.rotationZ, time);
  const opacity = evalProp(comp, layer, 'transform.opacity', tr.opacity, time);
  const scale = [
    (scalePct[0] ?? 100) / 100,
    (scalePct[1] ?? 100) / 100,
    (scalePct[2] ?? 100) / 100,
  ];
  return {
    anchor: [anchor[0] ?? 0, anchor[1] ?? 0, anchor[2] ?? 0],
    position: [position[0] ?? 0, position[1] ?? 0, position[2] ?? 0],
    scalePct: [scalePct[0] ?? 100, scalePct[1] ?? 100, scalePct[2] ?? 100],
    scale,
    rotDeg: [rx ?? 0, ry ?? 0, rz ?? 0],
    opacity: Math.max(0, Math.min(1, (opacity ?? 100) / 100)),
  };
}

// Compute local matrix (T(pos) * Rz * Ry * Rx * S(scale) * T(-anchor))
export function getLayerLocalMatrix(comp, layer, time) {
  const t = evalLayerTransform(comp, layer, time);
  return m4.composeAE(t.position, t.anchor, t.scale, t.rotDeg);
}

// Compute world matrix following multi-level parent chain (NEVER inherits opacity!)
export function getLayerWorldMatrix(comp, layer, time, visited = new Set()) {
  if (!layer) return m4.identity();
  if (visited.has(layer.id)) return m4.identity();
  visited.add(layer.id);
  const local = getLayerLocalMatrix(comp, layer, time);
  if (layer.parentId) {
    const parent = getLayerById(comp, layer.parentId);
    if (parent) {
      const parentWorld = getLayerWorldMatrix(comp, parent, time, visited);
      return m4.mul(parentWorld, local);
    }
  }
  return local;
}

export function getLayerParentWorldMatrix(comp, layer, time) {
  if (!layer?.parentId) return m4.identity();
  const parent = getLayerById(comp, layer.parentId);
  if (!parent) return m4.identity();
  return getLayerWorldMatrix(comp, parent, time);
}

// Helper: active camera data (either topmost visible camera layer in time range, or default AE comp camera)
export function getActiveCameraState(comp, time) {
  const w = comp.width || 1920;
  const h = comp.height || 1080;
  const aspect = w / h;
  const camLayer = comp.layers.find(
    (l) => l.type === 'camera' && l.enabled && time >= l.inPoint - 1e-4 && time <= l.outPoint + 1e-4
  );

  if (!camLayer) {
    const dist = defaultCompCameraDistance(h, 45);
    const eye = [0, 0, dist];
    const target = [0, 0, 0];
    const fov = 45;
    const view = m4.lookAt(eye, target, [0, 1, 0]);
    const proj = m4.perspective(fov, aspect, 10, 16000);
    const vp = m4.mul(proj, view);
    return {
      layer: null,
      eye,
      target,
      fov,
      focusDistance: dist,
      aperture: 0,
      near: 10,
      far: 16000,
      view,
      proj,
      vp,
      invVP: m4.invert(vp),
    };
  }

  const wm = getLayerWorldMatrix(comp, camLayer, time);
  const eye = m4.transformPoint(wm, [0, 0, 0]);
  const cd = camLayer.cameraData;
  const fov = Math.max(8, Math.min(130, evalProp(comp, camLayer, 'cameraData.fov', cd.fov, time)));
  const focusDistance = Math.max(10, evalProp(comp, camLayer, 'cameraData.focusDistance', cd.focusDistance, time));
  const aperture = Math.max(0, evalProp(comp, camLayer, 'cameraData.aperture', cd.aperture, time));

  let target;
  let up = [0, 1, 0];
  if (cd.useTarget) {
    target = evalProp(comp, camLayer, 'cameraData.target', cd.target, time);
    // Optional roll from parent? apply local Z rotation as bank if desired
    const rz = evalProp(comp, camLayer, 'transform.rotationZ', camLayer.transform.rotationZ, time);
    if (Math.abs(rz) > 1e-3) {
      const r = (rz * Math.PI) / 180;
      up = [Math.sin(r), Math.cos(r), 0];
    }
  } else {
    target = m4.transformPoint(wm, [0, 0, -500]);
    up = v3.norm(m4.transformVec(wm, [0, 1, 0]));
  }

  const view = m4.lookAt(eye, target, up);
  const proj = m4.perspective(fov, aspect, 10, 16000);
  const vp = m4.mul(proj, view);
  return {
    layer: camLayer,
    eye,
    target: [target[0] ?? 0, target[1] ?? 0, target[2] ?? 0],
    fov,
    focusDistance,
    aperture,
    near: 10,
    far: 16000,
    view,
    proj,
    vp,
    invVP: m4.invert(vp),
  };
}

export function getActiveLights(comp, time) {
  const lights = [];
  for (const l of comp.layers) {
    if (l.type !== 'light' || !l.enabled) continue;
    if (time < l.inPoint - 1e-4 || time > l.outPoint + 1e-4) continue;
    const wm = getLayerWorldMatrix(comp, l, time);
    const pos = m4.transformPoint(wm, [0, 0, 0]);
    const ld = l.lightData;
    const color = evalProp(comp, l, 'lightData.color', ld.color, time);
    const intensity = Math.max(0, evalProp(comp, l, 'lightData.intensity', ld.intensity, time));
    const target = evalProp(comp, l, 'lightData.target', ld.target, time);
    const dir = v3.norm(v3.sub(pos, target)); // direction FROM scene TO light
    lights.push({
      id: l.id,
      name: l.name,
      layer: l,
      type: ld.lightType || 'directional',
      pos,
      target,
      dir,
      color,
      intensity,
      castShadow: !!ld.castShadow,
      shadowBias: ld.shadowBias ?? 0.0025,
      decay: ld.decay ?? 650,
    });
  }
  return lights;
}

export function isLayerActiveAtTime(layer, time) {
  return !!layer && layer.enabled && time >= layer.inPoint - 1e-4 && time <= layer.outPoint + 1e-4;
}

// Safely re-parent a layer preserving its exact world visual transform at time `t`
export function reparentLayerPreserveWorld(comp, layer, newParentId, time) {
  if (!layer || layer.id === newParentId) return false;
  // Prevent cycles
  if (newParentId) {
    let p = getLayerById(comp, newParentId);
    while (p) {
      if (p.id === layer.id) return false;
      p = p.parentId ? getLayerById(comp, p.parentId) : null;
    }
  }
  const curWorld = getLayerWorldMatrix(comp, layer, time);
  const tr = evalLayerTransform(comp, layer, time);
  layer.parentId = newParentId || null;
  const newParentWorld = newParentId ? getLayerWorldMatrix(comp, getLayerById(comp, newParentId), time) : m4.identity();
  const invParent = m4.invert(newParentWorld);
  const newLocal = m4.mul(invParent, curWorld);
  // Undo T(-anchor) so position/scale/rot match newLocal
  const anc = tr.anchor;
  const decomp = m4.decomposeTRS(m4.mul(newLocal, m4.translate(anc[0], anc[1], anc[2])));
  setPropValueAtTime(layer.transform.position, time, decomp.pos);
  setPropValueAtTime(layer.transform.scale, time, [decomp.scale[0] * 100, decomp.scale[1] * 100, decomp.scale[2] * 100]);
  setPropValueAtTime(layer.transform.rotationX, time, decomp.rotDeg[0]);
  setPropValueAtTime(layer.transform.rotationY, time, decomp.rotDeg[1]);
  setPropValueAtTime(layer.transform.rotationZ, time, decomp.rotDeg[2]);
  return true;
}

// Move anchor point WITHOUT shifting the layer visually on screen at time `t`
export function moveAnchorPreserveVisual(comp, layer, newAnchor, time) {
  const tr = evalLayerTransform(comp, layer, time);
  const oldAnc = tr.anchor;
  const dx = (newAnchor[0] ?? 0) - oldAnc[0];
  const dy = (newAnchor[1] ?? 0) - oldAnc[1];
  const dz = (newAnchor[2] ?? 0) - oldAnc[2];
  // Compute displacement of anchor under R * S
  const rsMat = m4.composeAE([0, 0, 0], [0, 0, 0], tr.scale, tr.rotDeg);
  const deltaPos = m4.transformVec(rsMat, [dx, dy, dz]);
  const newPos = [tr.position[0] + deltaPos[0], tr.position[1] + deltaPos[1], tr.position[2] + deltaPos[2]];
  const clampedAnc = [newAnchor[0] ?? 0, newAnchor[1] ?? 0, newAnchor[2] ?? 0];
  setPropValueAtTime(layer.transform.anchor, time, clampedAnc);
  setPropValueAtTime(layer.transform.position, time, newPos);
  return { anchor: clampedAnc, position: newPos };
}
