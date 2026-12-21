// model.js — project / composition / layer / property data model, undo, serialization
import { uid, deepClone } from './util.js';

export const LAYER_TYPES = ['shape', 'text', 'null', 'adjustment', 'precomp', 'camera', 'light', 'geo3d', 'particle', 'audio'];
export const BLEND_MODES = ['normal', 'add', 'screen', 'multiply', 'overlay'];
export const BLEND_NAMES = { normal: '正常', add: '相加', screen: '滤色', multiply: '正片叠底', overlay: '叠加' };

// ---------- animatable property ----------
// { v: baseValue, k: null | [ {t, val, it:{type,x,y}, ot:{type,x,y}} ], ex: '' }
export function makeProp(v) { return { v, k: null, ex: '' }; }
export function propValue(p) { return p.k && p.k.length ? p.k[0].val : p.v; }
export function propAnimated(p) { return !!(p.k && p.k.length); }
export function setKeyframe(p, t, val) {
  if (!p.k) p.k = [];
  const k = p.k.find(k => Math.abs(k.t - t) < 1e-6);
  if (k) { k.val = val; return k; }
  const nk = { t, val: deepClone(val), it: { type: 'linear', x: 0.667, y: 1 }, ot: { type: 'linear', x: 0.333, y: 0 } };
  p.k.push(nk); p.k.sort((a, b) => a.t - b.t);
  return nk;
}
export function removeKeyframe(p, t) { if (p.k) p.k = p.k.filter(k => Math.abs(k.t - t) > 1e-6); if (p.k && !p.k.length) p.k = null; }

// ---------- transform ----------
export function makeTransform(is3d) {
  return {
    anchor: makeProp([0, 0, 0]),
    position: makeProp([0, 0, 0]),
    scale: makeProp([100, 100, 100]),
    rotation: makeProp(is3d ? [0, 0, 0] : [0, 0, 0]), // 2D uses [2]
    opacity: makeProp(100),
  };
}

// ---------- layer factories ----------
function baseLayer(type, name) {
  return {
    id: uid(), name, type,
    enabled: true, locked: false, solo: false,
    parentId: null,
    inPoint: 0, outPoint: 1e9, startTime: 0, stretch: 100,
    timeRemap: makeProp(0), // seconds source time offset mapping; value = source time
    blendMode: 'normal',
    trackMatteId: null, trackMatteMode: 'alpha', // alpha|luma|alphaInv|lumaInv
    motionBlur: true,
    masks: [],
    effects: [],
    transform: makeTransform(false),
    content: {},
  };
}

export function makeLayer(type, name) {
  const l = baseLayer(type, name || defaultName(type));
  switch (type) {
    case 'shape':
      l.content = { items: [] };
      break;
    case 'text':
      l.content = {
        text: '文字', fontSize: makeProp(120), leading: makeProp(140), tracking: makeProp(0),
        align: 'center', color: [1, 1, 1, 1], fontFamily: 'Noto Sans SC',
        animators: [],
      };
      break;
    case 'geo3d': {
      l.transform = makeTransform(true);
      l.content = {
        source: 'text',            // text | shape | node
        text: '锻', fontSize: makeProp(300),
        shapeRefId: null,          // shape layer id when source=shape
        graphId: null,             // node graph id when source=node
        extrude: makeProp(60), bevel: makeProp(8), bevelSegments: 2,
        material: {
          baseColor: makeProp([0.75, 0.76, 0.8, 1]), metallic: makeProp(0.9),
          roughness: makeProp(0.35), emissive: makeProp([0, 0, 0, 1]), emissiveStrength: makeProp(0),
          opacity: makeProp(100),
        },
        castShadow: true, receiveShadow: true,
      };
      break;
    }
    case 'particle':
      l.transform = makeTransform(true);
      l.content = {
        source: 'point', // point | curve | surface
        sourceRefId: null,       // geo3d/shape layer for surface/curve
        rate: makeProp(30),      // particles per second
        life: makeProp(1.2),     // seconds
        seed: makeProp(1),
        speed: makeProp(300), dirSpread: makeProp(15), // deg
        gravity: makeProp([0, -600, 0]),
        drag: makeProp(0.5),
        sizeStart: makeProp(6), sizeEnd: makeProp(2),
        colorStart: makeProp([1, 0.7, 0.2, 1]), colorEnd: makeProp([0.4, 0.1, 0.02, 1]),
        opacityStart: makeProp(100), opacityEnd: makeProp(0),
        collide: true, restitution: makeProp(0.35), friction: makeProp(0.2),
        trail: makeProp(0),       // 0..1 trail length
        trailWidth: makeProp(3),
        onCollide: 'bounce',     // bounce | die | color
      };
      break;
    case 'audio':
      l.content = {
        kind: 'drone', // drone | hit | whoosh | pluck | noise
        baseFreq: makeProp(55), dur: makeProp(1.5), gain: makeProp(0.5),
        // events: list of {t, kind?, gain?} scheduled hits
        events: [],
      };
      break;
    case 'precomp':
      l.content = { compId: null };
      break;
    case 'camera':
      l.transform = makeTransform(true);
      l.content = {
        fov: makeProp(50),           // degrees vertical-ish (zoom)
        pointOfInterest: makeProp([0, 0, 0]),
        focusDistance: makeProp(1000),
        aperture: makeProp(4),       // f-number; bigger = less blur
      };
      break;
    case 'light':
      l.transform = makeTransform(true);
      l.content = {
        lightType: 'directional', // directional | point
        color: makeProp([1, 1, 1, 1]), intensity: makeProp(1),
        castShadow: true, shadowSoftness: makeProp(4),
      };
      break;
    case 'null':
      l.content = { controls: {} }; // named control props (expressions targets)
      break;
    case 'adjustment':
      break;
  }
  return l;
}
function defaultName(t) {
  const m = { shape: '形状图层', text: '文字图层', null: '空对象', adjustment: '调整层', precomp: '预合成', camera: '摄像机', light: '灯光', geo3d: '三维几何', particle: '粒子', audio: '音色' };
  return m[t] || t;
}

// ---------- comp / project ----------
export function makeComp(name, w = 1280, h = 720, fps = 30, duration = 15) {
  return {
    id: uid(), name, width: w, height: h, fps, duration,
    workStart: 0, workEnd: duration,
    bg: [0.05, 0.055, 0.07],
    motionBlur: { enabled: true, shutterAngle: 180, shutterPhase: 0 },
    layers: [],
  };
}
export function makeProject(name = '未命名工程') {
  return { id: uid(), name, comps: [], graphs: {}, activeCompId: null };
}

// ---------- lookups ----------
export function findComp(project, id) { return project.comps.find(c => c.id === id); }
export function findLayer(comp, id) { return comp.layers.find(l => l.id === id); }
export function layerByName(comp, name) { return comp.layers.find(l => l.name === name); }
export function compByName(project, name) { return project.comps.find(c => c.name === name); }
// layer local time: comp time -> layer time (handles startTime/stretch/in-out)
export function layerLocalTime(layer, compTime) {
  return (compTime - layer.startTime) * (100 / (layer.stretch || 100));
}
export function layerVisibleAt(comp, layer, compTime) {
  const lt = layerLocalTime(layer, compTime);
  return layer.enabled && compTime >= layer.inPoint && compTime < layer.outPoint && lt >= 0 && lt < (layer._dur ?? Infinity);
}
// parent chain (world transform helpers live in anim.js)
export function parentOf(comp, layer) { return layer.parentId ? findLayer(comp, layer.parentId) : null; }
export function childrenOf(comp, id) { return comp.layers.filter(l => l.parentId === id); }

// ---------- undo ----------
export class Undo {
  constructor(getState, setState) {
    this.get = getState; this.set = setState;
    this.past = []; this.future = []; this.coalesce = 0; this.lastKey = null;
  }
  push(key = null) {
    if (this.coalesce > 0 && key && key === this.lastKey) return; // coalesced drag
    this.past.push(this.get());
    if (this.past.length > 100) this.past.shift();
    this.future = [];
    this.lastKey = key;
  }
  beginDrag(key) { this.coalesce++; this.push(key); }
  endDrag() { this.coalesce = Math.max(0, this.coalesce - 1); }
  undo() {
    if (!this.past.length) return false;
    this.future.push(this.get());
    this.set(this.past.pop());
    return true;
  }
  redo() {
    if (!this.future.length) return false;
    this.past.push(this.get());
    this.set(this.future.pop());
    return true;
  }
}

// ---------- serialization ----------
export function serialize(project) { return JSON.stringify(project, null, 1); }
export function deserialize(json) {
  const p = typeof json === 'string' ? JSON.parse(json) : json;
  if (!p || !Array.isArray(p.comps)) throw new Error('无效的工程文件');
  return p;
}
