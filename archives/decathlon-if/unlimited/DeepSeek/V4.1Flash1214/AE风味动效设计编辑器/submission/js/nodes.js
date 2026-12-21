// 可视化程序节点：定义、求值与几何生成
import {
  extrudeLoops, extrudeLoops as extrude, transformMesh, mergeMeshes, deformMesh, evalFieldDisplacement,
  booleanLoops, trimLoops, morphLoops, sampleTriangleSurface, sampleLoopsLength,
  rectLoop, roundedRectLoop, ellipseLoop, starLoop, planeMesh, cylinderMesh, boxMesh, polyArea,
} from './geometry.js';
import { evaluateProp, findLayer, makeProp } from './anim.js';
import { textToGlyphLoops } from './font.js';
import { evalShapeGeometry } from './shapes.js';
import { mulberry32, clamp } from './math.js';

export const PORT_COLORS = {
  geometry: '#ff9a52', scalar: '#9ed36a', vector: '#6fb8ff', color: '#ff6f9c', field: '#b48cff', any: '#aab3c2',
};

const textLayoutCache = new Map();
const extrudeBaseCache = new WeakMap();
function loopsHash(loops) {
  let h = loops.length * 7919;
  for (const lp of loops) {
    const pts = lp.pts || lp;
    h = (h * 31 + pts.length) | 0;
    const step = Math.max(1, Math.floor(pts.length / 17));
    for (let i = 0; i < pts.length; i += step) {
      h = (h * 33 + Math.round(pts[i][0] * 1000) + Math.round(pts[i][1] * 1000) * 131) | 0;
    }
  }
  return h;
}

export const NODE_DEFS = {
  text: {
    title: '文字轮廓', cat: '输入', color: '#d98a3d',
    outputs: [{ id: 'out', label: '几何', type: 'geometry' }],
    inputs: [],
    params: [
      { key: 'text', label: '文本（绑定图层时以图层为准）', type: 'text', def: '火' },
      { key: 'textLayerId', label: '绑定文字图层', type: 'layer', filter: ['text'], def: '' },
      { key: 'size', label: '字高（世界）', type: 'propNumber', def: 2.9, step: 0.05, min: 0.2, max: 12 },
      { key: 'tracking', label: '字距', type: 'propNumber', def: 0, step: 1, min: -30, max: 80 },
    ],
  },
  shape: {
    title: '参数形状', cat: '输入', color: '#d98a3d',
    outputs: [{ id: 'out', label: '轮廓', type: 'geometry' }],
    inputs: [],
    params: [
      { key: 'kind', label: '形状', type: 'select', options: [['rect', '矩形'], ['ellipse', '椭圆'], ['ring', '圆环（带孔）'], ['star', '星形']], def: 'rect' },
      { key: 'width', label: '宽', type: 'propNumber', def: 1.6, step: 0.05, min: 0.05, max: 20 },
      { key: 'height', label: '高', type: 'propNumber', def: 1.6, step: 0.05, min: 0.05, max: 20 },
      { key: 'radius', label: '圆角 / 环厚', type: 'propNumber', def: 0.12, step: 0.02, min: 0, max: 5 },
      { key: 'points', label: '星角数', type: 'propNumber', def: 5, step: 1, min: 3, max: 16 },
    ],
  },
  shapeLayer: {
    title: '形状图层路径', cat: '输入', color: '#d98a3d',
    outputs: [{ id: 'out', label: '轮廓', type: 'geometry' }],
    inputs: [],
    params: [{ key: 'layerId', label: '形状图层（可实时编辑）', type: 'layer', filter: ['shape'], def: '' }],
  },
  solid: {
    title: '实体原型', cat: '输入', color: '#d98a3d',
    outputs: [{ id: 'out', label: '网格', type: 'geometry' }],
    inputs: [],
    params: [
      { key: 'kind', label: '类型', type: 'select', options: [['plane', '平面'], ['roundBox', '倒角方块'], ['cylinder', '圆柱'], ['box', '方块']], def: 'roundBox' },
      { key: 'width', label: '宽 / 直径', type: 'propNumber', def: 1.4, step: 0.05, min: 0.02, max: 40 },
      { key: 'height', label: '高', type: 'propNumber', def: 1.0, step: 0.05, min: 0.02, max: 40 },
      { key: 'depth', label: '深 / 厚', type: 'propNumber', def: 0.6, step: 0.05, min: 0.02, max: 40 },
      { key: 'bevel', label: '倒角', type: 'propNumber', def: 0.05, step: 0.01, min: 0, max: 0.2 },
      { key: 'radius', label: '圆角', type: 'propNumber', def: 0.12, step: 0.02, min: 0, max: 2 },
      { key: 'centerY', label: '中心高度', type: 'propNumber', def: 0, step: 0.05, min: -20, max: 20 },
      { key: 'segments', label: '圆柱分段', type: 'propNumber', def: 24, step: 1, min: 6, max: 48 },
    ],
  },
  scalar: {
    title: '数值', cat: '数值', color: '#6f9d45',
    outputs: [{ id: 'out', label: '标量', type: 'scalar' }],
    inputs: [],
    params: [{ key: 'value', label: '数值', type: 'propNumber', def: 1, step: 0.05 }],
  },
  vector: {
    title: '向量', cat: '数值', color: '#3c7fbf',
    outputs: [{ id: 'out', label: '向量', type: 'vector' }],
    inputs: [],
    params: [
      { key: 'x', label: 'X', type: 'propNumber', def: 0, step: 0.05 },
      { key: 'y', label: 'Y', type: 'propNumber', def: 0, step: 0.05 },
      { key: 'z', label: 'Z', type: 'propNumber', def: 0, step: 0.05 },
    ],
  },
  color: {
    title: '颜色', cat: '数值', color: '#b34d70',
    outputs: [{ id: 'out', label: '颜色', type: 'color' }],
    inputs: [],
    params: [{ key: 'hex', label: '十六进制', type: 'color', def: '#ff8a3d' }],
  },
  field: {
    title: '空间场引用', cat: '场', color: '#7957bd',
    outputs: [{ id: 'out', label: '场', type: 'field' }],
    inputs: [],
    params: [{ key: 'fieldId', label: '空间场', type: 'field', def: '' }],
  },
  fieldMix: {
    title: '场混合', cat: '场', color: '#7957bd',
    outputs: [{ id: 'out', label: '混合场', type: 'field' }],
    inputs: [
      { id: 'a', label: '场 A', type: 'field' },
      { id: 'b', label: '场 B', type: 'field' },
    ],
    params: [],
  },
  extrude: {
    title: '挤出', cat: '几何', color: '#3a7b9e',
    outputs: [{ id: 'out', label: '网格', type: 'geometry' }],
    inputs: [
      { id: 'geom', label: '轮廓', type: 'geometry' },
      { id: 'depth', label: '深度（标量）', type: 'scalar' },
      { id: 'bevel', label: '倒角（标量）', type: 'scalar' },
    ],
    params: [
      { key: 'depth', label: '挤出深度', type: 'propNumber', def: 0.38, step: 0.02, min: 0.004, max: 4 },
      { key: 'bevel', label: '倒角', type: 'propNumber', def: 0.035, step: 0.01, min: 0, max: 0.3 },
    ],
  },
  deform: {
    title: '场变形 + 图钉', cat: '变形', color: '#7a4eb5',
    outputs: [{ id: 'out', label: '变形网格', type: 'geometry' }],
    inputs: [
      { id: 'geom', label: '网格', type: 'geometry' },
      { id: 'field', label: '空间场', type: 'field' },
      { id: 'bend', label: '弯曲（标量）', type: 'scalar' },
      { id: 'twist', label: '扭转（标量）', type: 'scalar' },
    ],
    params: [
      { key: 'pinLayerId', label: '图钉层', type: 'layer', filter: ['geometry'], def: '' },
      { key: 'bend', label: '弯曲', type: 'propNumber', def: 0, step: 0.02, min: -2, max: 2 },
      { key: 'twist', label: '扭转（弧度）', type: 'propNumber', def: 0, step: 0.05, min: -3, max: 3 },
    ],
  },
  boolean: {
    title: '布尔运算', cat: '几何', color: '#3a7b9e',
    outputs: [{ id: 'out', label: '轮廓', type: 'geometry' }],
    inputs: [
      { id: 'a', label: '轮廓 A', type: 'geometry' },
      { id: 'b', label: '轮廓 B', type: 'geometry' },
    ],
    params: [{ key: 'mode', label: '运算', type: 'select', options: [['union', '并集'], ['subtract', '差集 A−B'], ['intersect', '交集']], def: 'union' }],
  },
  repeater: {
    title: '重复器', cat: '几何', color: '#3a7b9e',
    outputs: [{ id: 'out', label: '几何', type: 'geometry' }],
    inputs: [{ id: 'geom', label: '几何', type: 'geometry' }],
    params: [
      { key: 'copies', label: '份数', type: 'propNumber', def: 4, step: 1, min: 1, max: 64 },
      { key: 'offsetX', label: '偏移 X', type: 'propNumber', def: 0.3, step: 0.02 },
      { key: 'offsetY', label: '偏移 Y', type: 'propNumber', def: 0, step: 0.02 },
      { key: 'rotation', label: '旋转（度）', type: 'propNumber', def: 0, step: 2 },
      { key: 'scale', label: '缩放', type: 'propNumber', def: 1, step: 0.02, min: 0.05, max: 4 },
    ],
  },
  trim: {
    title: '修剪轮廓', cat: '几何', color: '#3a7b9e',
    outputs: [{ id: 'out', label: '轮廓', type: 'geometry' }],
    inputs: [{ id: 'geom', label: '轮廓', type: 'geometry' }],
    params: [
      { key: 'start', label: '起点', type: 'propNumber', def: 0, step: 0.02, min: 0, max: 1 },
      { key: 'end', label: '终点', type: 'propNumber', def: 1, step: 0.02, min: 0, max: 1 },
      { key: 'offset', label: '偏移', type: 'propNumber', def: 0, step: 0.02 },
    ],
  },
  morph: {
    title: '路径形变', cat: '几何', color: '#3a7b9e',
    outputs: [{ id: 'out', label: '轮廓', type: 'geometry' }],
    inputs: [
      { id: 'a', label: '轮廓 A', type: 'geometry' },
      { id: 'b', label: '轮廓 B', type: 'geometry' },
    ],
    params: [{ key: 't', label: '形变 0–1', type: 'propNumber', def: 0.5, step: 0.02, min: 0, max: 1 }],
  },
  transform: {
    title: '几何变换', cat: '几何', color: '#3a7b9e',
    outputs: [{ id: 'out', label: '几何', type: 'geometry' }],
    inputs: [{ id: 'geom', label: '几何', type: 'geometry' }],
    params: [
      { key: 'tx', label: '平移 X', type: 'propNumber', def: 0, step: 0.05 },
      { key: 'ty', label: '平移 Y', type: 'propNumber', def: 0, step: 0.05 },
      { key: 'tz', label: '平移 Z', type: 'propNumber', def: 0, step: 0.05 },
      { key: 'rotateZ', label: '旋转 Z（度）', type: 'propNumber', def: 0, step: 2 },
      { key: 'scale', label: '缩放', type: 'propNumber', def: 1, step: 0.02, min: 0.05, max: 6 },
    ],
  },
  scatter: {
    title: '表面散布', cat: '几何', color: '#3a7b9e',
    outputs: [{ id: 'out', label: '点集', type: 'geometry' }],
    inputs: [{ id: 'geom', label: '几何', type: 'geometry' }],
    params: [
      { key: 'count', label: '点数', type: 'propNumber', def: 24, step: 1, min: 1, max: 2000 },
      { key: 'seed', label: '随机种子', type: 'number', def: 7, step: 1, min: 1, max: 99999 },
    ],
  },
  display: {
    title: '显示输出', cat: '使用端', color: '#2d8c84',
    outputs: [{ id: 'out', label: '几何', type: 'geometry' }],
    inputs: [{ id: 'geom', label: '几何', type: 'geometry' }],
    params: [{ key: 'targetLayerId', label: '绑定三维图层', type: 'layer', filter: ['geometry'], def: '' }],
  },
  emit: {
    title: '发射源', cat: '使用端', color: '#2d8c84',
    outputs: [{ id: 'out', label: '几何', type: 'geometry' }],
    inputs: [{ id: 'geom', label: '几何', type: 'geometry' }],
    params: [{ key: 'targetLayerId', label: '绑定粒子图层', type: 'layer', filter: ['particles'], def: '' }],
  },
  collide: {
    title: '碰撞体', cat: '使用端', color: '#2d8c84',
    outputs: [{ id: 'out', label: '几何', type: 'geometry' }],
    inputs: [{ id: 'geom', label: '几何', type: 'geometry' }],
    params: [{ key: 'targetLayerId', label: '绑定粒子图层', type: 'layer', filter: ['particles'], def: '' }],
  },
};

export const NODE_GROUPS = ['输入', '数值', '场', '几何', '变形', '使用端'];

export function isProp(v) {
  return !!(v && typeof v === 'object' && !Array.isArray(v) && 'value' in v && Array.isArray(v.keys));
}
export function nodeParam(node, key) {
  const v = node.params?.[key];
  if (v !== undefined) return v;
  const def = NODE_DEFS[node.type]?.params.find((p) => p.key === key)?.def;
  return def;
}
export function evalNodeParam(node, key, ctx) {
  let v = nodeParam(node, key);
  if (isProp(v)) v = evaluateProp(v, ctx.time, ctx, { node, comp: ctx.comp, layer: null });
  return v;
}

export function evaluateField(field, time, ctx) {
  const owner = { field, comp: ctx.comp };
  const vals = {
    type: field.type,
    position: evaluateProp(field.position, time, ctx, owner),
    radius: evaluateProp(field.radius, time, ctx, owner),
    strength: evaluateProp(field.strength, time, ctx, owner),
    falloff: field.falloff ?? 1.5,
    seed: field.seed ?? 1,
    frequency: field.frequency ?? 1.2,
    axis: field.axis || [0, 1, 0],
    enabled: field.enabled !== false,
  };
  return { field, vals };
}
export function evaluateAllFields(comp, time, ctx, ids = null) {
  const out = [];
  for (const f of comp.fields || []) {
    if (f.enabled === false) continue;
    if (ids && !ids.includes(f.id)) continue;
    out.push(evaluateField(f, time, ctx));
  }
  return out;
}

function allLoops(res) {
  if (!res) return [];
  if (res.kind === 'loops' || res.kind === 'mesh') return res.loops || [];
  return [];
}
function resolveInput(node, portId, ctx) {
  const edges = ctx.comp.nodes?.edges || [];
  const e = edges.find((ed) => ed.toNode === node.id && ed.toPort === portId);
  if (!e) return null;
  const res = evalNodeInternal(e.fromNode, e.fromPort, ctx);
  return { edge: e, res };
}
function scalarInput(node, portId, paramKey, ctx) {
  const inp = resolveInput(node, portId, ctx);
  if (inp && inp.res?.kind === 'scalar') return Number(inp.res.value);
  return Number(evalNodeParam(node, paramKey, ctx));
}

function nodeFromType(type, params = {}) {
  return NODE_DEFS[type];
}

function evalNodeInternal(nodeId, outPort, ctx) {
  const comp = ctx.comp;
  const graph = comp.nodes;
  if (!graph) return null;
  const node = graph.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const def = NODE_DEFS[node.type];
  if (!def) return null;
  const cache = ctx.nodeCache;
  const ckey = nodeId + ':' + outPort;
  if (cache.has(ckey)) return cache.get(ckey);
  const st = ctx._nodeStack || (ctx._nodeStack = []);
  if (st.some((s) => s.nodeId === nodeId)) {
    ctx._nodeCycle = true;
    return null;
  }
  st.push({ nodeId, outPort });
  try {
    const res = computeNode(node, def, ctx);
    cache.set(ckey, res);
    return res;
  } finally {
    st.pop();
  }
}

function computeNode(node, def, ctx) {
  const comp = ctx.comp;
  const P = (k) => evalNodeParam(node, k, ctx);
  const N = (k) => Number(evalNodeParam(node, k, ctx));
  switch (node.type) {
    case 'scalar': return { kind: 'scalar', value: N('value') };
    case 'vector': return { kind: 'vector', value: [N('x'), N('y'), N('z')] };
    case 'color': return { kind: 'color', value: String(evalNodeParam(node, 'hex', ctx) || '#ffffff') };
    case 'field': {
      const field = (comp.fields || []).find((f) => f.id === evalNodeParam(node, 'fieldId', ctx));
      return field ? { kind: 'field', field, fieldId: field.id } : null;
    }
    case 'fieldMix': {
      const a = resolveInput(node, 'a', ctx)?.res, b = resolveInput(node, 'b', ctx)?.res;
      const fields = [];
      const collect = (r) => {
        if (!r) return;
        if (r.kind === 'field' && r.field) fields.push(r.field);
        if (r.kind === 'fieldMix') fields.push(...r.fields);
      };
      collect(a); collect(b);
      return fields.length ? { kind: 'fieldMix', fields, field: fields[0] } : null;
    }
    case 'text': {
      const layer = evalNodeParam(node, 'textLayerId', ctx) ? findLayer(comp, evalNodeParam(node, 'textLayerId', ctx)) : null;
      const text = layer?.type === 'text' ? layer.text.content : String(evalNodeParam(node, 'text', ctx) ?? '火');
      const size = Math.max(0.05, N('size'));
      const tracking = N('tracking');
      const tkey = `${text}|${size}|${tracking}`;
      if (textLayoutCache.has(tkey)) {
        const g = textLayoutCache.get(tkey);
        return { kind: 'loops', loops: g.loops, centerlines: g.centerlines, layout: g.layout, bounds: g.bounds, loopsClosed: true };
      }
      const g = textToGlyphLoops(text, { size, tracking, lineHeight: 1.0, align: 'center' });
      textLayoutCache.set(tkey, g);
      if (textLayoutCache.size > 80) textLayoutCache.delete(textLayoutCache.keys().next().value);
      return { kind: 'loops', loops: g.loops, centerlines: g.centerlines, layout: g.layout, bounds: g.bounds, loopsClosed: true };
    }
    case 'shape': {
      const kind = String(evalNodeParam(node, 'kind', ctx) || 'rect');
      const w = Math.max(0.01, N('width')), h = Math.max(0.01, N('height')), r = N('radius'), pts = Math.round(N('points'));
      let loops;
      if (kind === 'ellipse') loops = [ellipseLoop(w / 2, h / 2)];
      else if (kind === 'ring') {
        const t = clamp(r > 0 ? r : Math.min(w, h) * 0.15, 0.01, Math.min(w, h) / 2 - 0.005);
        loops = [ellipseLoop(w / 2, h / 2), ellipseLoop(Math.max(0.01, w / 2 - t), Math.max(0.01, h / 2 - t))];
      } else if (kind === 'star') loops = [starLoop(w / 2, Math.max(0.02, h / 2), Math.max(3, pts))];
      else loops = [roundedRectLoop(w, h, r)];
      return { kind: 'loops', loops };
    }
    case 'solid': {
      const kind = String(evalNodeParam(node, 'kind', ctx) || 'roundBox');
      const w = Math.max(0.01, N('width')), h = Math.max(0.01, N('height')), d = Math.max(0.01, N('depth')), r = N('radius'), cy = N('centerY'), bv = N('bevel');
      let mesh;
      if (kind === 'plane') mesh = planeMesh(w, cy);
      else if (kind === 'cylinder') mesh = cylinderMesh(w / 2, h, Math.round(clamp(N('segments'), 6, 48)), [0, cy, 0]);
      else if (kind === 'box') mesh = transformMesh(boxMesh(w, h, d), { translate: [0, cy, 0] });
      else mesh = transformMesh(extrude([roundedRectLoop(w, h, r)], d, bv), { translate: [0, cy, 0] });
      return { kind: 'mesh', mesh };
    }
    case 'extrude': {
      const inp = resolveInput(node, 'geom', ctx)?.res;
      if (!inp) return null;
      if (inp.kind === 'mesh') return inp;
      const loops = allLoops(inp);
      if (!loops.length) return null;
      const depth = scalarInput(node, 'depth', 'depth', ctx);
      const bevel = scalarInput(node, 'bevel', 'bevel', ctx);
      const key = `${depth.toFixed(5)}|${bevel.toFixed(5)}|${loopsHash(loops)}`;
      let cached = extrudeBaseCache.get(node);
      if (!cached || cached.key !== key) {
        cached = { key, mesh: extrudeLoops(loops, depth, bevel), loops };
        extrudeBaseCache.set(node, cached);
      }
      return { kind: 'mesh', mesh: cached.mesh, loops: cached.loops, source: inp };
    }
    case 'deform': {
      const inp = resolveInput(node, 'geom', ctx)?.res;
      if (!inp) return null;
      if (inp.kind !== 'mesh') return inp;
      let fields = [];
      const finp = resolveInput(node, 'field', ctx)?.res;
      const collect = (r) => {
        if (!r) return;
        if (r.kind === 'field' && r.field) fields.push(r.field);
        if (r.kind === 'fieldMix') fields.push(...r.fields);
      };
      collect(finp);
      // also pick up any fieldIds stored on the node (optional extension)
      if (Array.isArray(node.params?.fieldIds)) {
        for (const fid of node.params.fieldIds) {
          const f = (comp.fields || []).find((ff) => ff.id === fid);
          if (f && !fields.includes(f)) fields.push(f);
        }
      }
      const evaluatedFields = fields.filter((f) => f.enabled !== false).map((f) => evaluateField(f, ctx.time, ctx));
      const pinLayerId = evalNodeParam(node, 'pinLayerId', ctx);
      const pinLayer = pinLayerId ? findLayer(comp, pinLayerId) : null;
      let pins = [];
      if (pinLayer && Array.isArray(pinLayer.pins)) {
        pins = pinLayer.pins.map((pin) => {
          const owner = { layer: pinLayer, comp };
          const ev = (v) => (isProp(v) ? evaluateProp(v, ctx.time, ctx, owner) : (v === undefined ? 0 : v));
          return {
            position: ev(pin.position) || [0, 0, 0],
            radius: ev(pin.radius) ?? 1,
            rotation: ev(pin.rotation) ?? 0,
            scale: ev(pin.scale) ?? [1, 1, 1],
            offset: ev(pin.offset) || [0, 0, 0],
            strength: ev(pin.strength) ?? 1,
            enabled: pin.enabled !== false,
          };
        });
      }
      const bend = scalarInput(node, 'bend', 'bend', ctx);
      const twist = scalarInput(node, 'twist', 'twist', ctx);
      const mesh = deformMesh(inp.mesh, { fields: evaluatedFields, pins, bend, twist, time: ctx.time, positionsOnly: !!ctx.fastDeform });
      return { kind: 'mesh', mesh, loops: inp.loops, source: inp.source, deformedFields: fields.length };
    }
    case 'boolean': {
      const a = allLoops(resolveInput(node, 'a', ctx)?.res);
      const b = allLoops(resolveInput(node, 'b', ctx)?.res);
      if (!a.length && !b.length) return null;
      const mode = String(evalNodeParam(node, 'mode', ctx) || 'union');
      const loops = booleanLoops(a, b, mode, 150);
      return { kind: 'loops', loops, loopsClosed: true };
    }
    case 'shapeLayer': {
      const layer = findLayer(comp, evalNodeParam(node, 'layerId', ctx));
      if (!layer || layer.type !== 'shape') return null;
      try {
        const geom = evalShapeGeometry(layer, comp, ctx.time, ctx);
        if (!geom || !geom.loops || !geom.loops.length) return null;
        return { kind: 'loops', loops: geom.loops, loopsClosed: geom.closed !== false };
      } catch (e) { return null; }
    }
    case 'trim': {
      const inp = resolveInput(node, 'geom', ctx)?.res;
      const lo = allLoops(inp);
      if (!lo.length) return null;
      const start = clamp(N('start'), 0, 1), end = clamp(N('end'), 0, 1), off = N('offset');
      const loops = trimLoops(lo, start, end, off).map((pts) => ({ pts, closed: false }));
      return { kind: 'loops', loops, trimmed: true };
    }
    case 'morph': {
      const a = allLoops(resolveInput(node, 'a', ctx)?.res);
      const b = allLoops(resolveInput(node, 'b', ctx)?.res);
      if (!a.length && !b.length) return null;
      const t = clamp(N('t'), 0, 1);
      return { kind: 'loops', loops: morphLoops(a, b, t), loopsClosed: true };
    }
    case 'repeater': {
      const inp = resolveInput(node, 'geom', ctx)?.res;
      if (!inp) return null;
      const copies = Math.round(clamp(N('copies'), 1, 64));
      const ox = N('offsetX'), oy = N('offsetY'), rot = N('rotation'), sc = clamp(N('scale'), 0.05, 4);
      if (inp.kind === 'mesh') {
        const meshes = [];
        let acc = [0, 0];
        for (let i = 0; i < copies; i++) {
          if (i > 0) {
            const c = Math.cos((rot * Math.PI) / 180), s = Math.sin((rot * Math.PI) / 180);
            // orbit offset and rotate
            const nxp = acc[0] + ox * Math.pow(sc, i), nyp = acc[1] + oy * Math.pow(sc, i);
            acc = [nxp, nyp];
          }
          const m = transformMesh(inp.mesh, { translate: [acc[0], acc[1], 0], rotate: [0, 0, rot * i], scale: [Math.pow(sc, i), Math.pow(sc, i), Math.pow(sc, i)] });
          meshes.push(m);
        }
        return { kind: 'mesh', mesh: mergeMeshes(meshes), loops: inp.loops };
      }
      const loops = [];
      for (let i = 0; i < copies; i++) {
        const ang = (rot * i * Math.PI) / 180, c = Math.cos(ang), s = Math.sin(ang), k = Math.pow(sc, i);
        const cosStep = Math.cos((rot * Math.PI) / 180), sinStep = Math.sin((rot * Math.PI) / 180);
        for (const lp of allLoops(inp)) {
          const pts = (lp.pts || lp).map(([x, y]) => {
            let px = x * k, py = y * k;
            return [c * px - s * py + ox * i, s * px + c * py + oy * i];
          });
          loops.push(pts);
        }
      }
      return { kind: 'loops', loops, loopsClosed: inp.loopsClosed !== false };
    }
    case 'transform': {
      const inp = resolveInput(node, 'geom', ctx)?.res;
      if (!inp) return null;
      const tx = N('tx'), ty = N('ty'), tz = N('tz'), rot = N('rotateZ'), sc = N('scale');
      if (inp.kind === 'mesh') {
        return { kind: 'mesh', mesh: transformMesh(inp.mesh, { translate: [tx, ty, tz], rotate: [0, 0, rot], scale: [sc, sc, sc] }), loops: inp.loops };
      }
      const ang = (rot * Math.PI) / 180, c = Math.cos(ang), s = Math.sin(ang);
      const loops = allLoops(inp).map((lp) => (lp.pts || lp).map(([x, y]) => [tx + (x * c - y * s) * sc, ty + (x * s + y * c) * sc]));
      return { kind: 'loops', loops, loopsClosed: inp.loopsClosed };
    }
    case 'scatter': {
      const inp = resolveInput(node, 'geom', ctx)?.res;
      if (!inp) return null;
      const count = Math.round(clamp(N('count'), 1, 2000));
      const rng = mulberry32(Math.round(N('seed')) || 1);
      let points = [];
      if (inp.kind === 'mesh') {
        points = sampleTriangleSurface(inp.mesh, count, rng).map((s) => ({ p: s.p, n: s.n }));
      } else {
        points = sampleLoopsLength(allLoops(inp), count, rng).map((s) => ({ p: [s.p[0], s.p[1], 0], n: [0, 0, 1], t: s.t }));
      }
      return { kind: 'points', points };
    }
    case 'display':
    case 'emit':
    case 'collide': {
      return resolveInput(node, 'geom', ctx)?.res || null;
    }
    default:
      return null;
  }
}

export function evaluateNode(comp, nodeId, outPort = null, ctx = null, time = 0) {
  let useCtx = ctx;
  if (!useCtx) {
    // lazy create without importing anim createEvalContext (avoid cycle)
    useCtx = { comp, time, nodeCache: new Map(), nodeErrors: [], _nodeStack: [] };
  }
  const node = comp.nodes?.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const port = outPort || NODE_DEFS[node.type]?.outputs?.[0]?.id || 'out';
  try {
    return evalNodeInternal(nodeId, port, useCtx);
  } catch (e) {
    useCtx.nodeErrors = useCtx.nodeErrors || [];
    useCtx.nodeErrors.push({ nodeId, message: e.message || String(e) });
    return null;
  }
}

export function nodeResultSummary(res) {
  if (!res) return '未连接 / 无结果';
  if (res.kind === 'mesh') return `网格 · ${Math.round(res.mesh.vertexCount / 3)} 三角面`;
  if (res.kind === 'loops') {
    const tr = res.loops.reduce((n, l) => n + Math.max(0, (l.pts || l).length - 2), 0);
    return `轮廓 · ${res.loops.length} 条 / ${tr} 三角面`;
  }
  if (res.kind === 'points') return `点集 · ${res.points.length} 点`;
  if (res.kind === 'field' || res.kind === 'fieldMix') return res.kind === 'field' ? '空间场' : `混合场 · ${res.fields.length} 个`;
  if (res.kind === 'scalar') return `标量 · ${res.value}`;
  if (res.kind === 'vector') return `向量 · ${res.value.map((v) => v.toFixed(2)).join(', ')}`;
  if (res.kind === 'color') return `颜色 · ${res.value}`;
  return '';
}

export function newNode(type, x = 100, y = 100, params = {}) {
  const def = NODE_DEFS[type];
  const id = 'n_' + type + '_' + Math.random().toString(36).slice(2, 8);
  const p = {};
  for (const pd of def.params || []) {
    if (pd.key in params) p[pd.key] = params[pd.key];
    else if (pd.type === 'propNumber') p[pd.key] = makeProp(pd.def);
    else p[pd.key] = pd.def;
  }
  for (const pd of def.params || []) {
    if (pd.type === 'propNumber' && pd.key in params && !isProp(p[pd.key])) p[pd.key] = makeProp(Number(p[pd.key]) || 0);
  }
  if (!p.Field) for (const k of Object.keys(params)) if (!(k in p)) p[k] = params[k];
  return { id, type, name: def.title, x, y, params: p, collapsed: false };
}
export function newEdge(fromNode, fromPort, toNode, toPort) {
  return { id: 'e_' + Math.random().toString(36).slice(2, 9), fromNode, fromPort, toNode, toPort };
}
export function portType(node, portId, isOut) {
  const def = NODE_DEFS[node.type];
  if (!def) return 'any';
  const arr = isOut ? def.outputs : def.inputs;
  return arr.find((p) => p.id === portId)?.type || 'any';
}
export function canConnect(comp, fromNodeId, fromPort, toNodeId, toPort) {
  if (fromNodeId === toNodeId) return false;
  const a = comp.nodes.nodes.find((n) => n.id === fromNodeId), b = comp.nodes.nodes.find((n) => n.id === toNodeId);
  if (!a || !b) return false;
  const ta = portType(a, fromPort, true), tb = portType(b, toPort, false);
  return ta === tb || ta === 'any' || tb === 'any';
}
