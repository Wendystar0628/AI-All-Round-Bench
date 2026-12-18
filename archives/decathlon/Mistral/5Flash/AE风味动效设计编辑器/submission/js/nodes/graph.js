// 程序节点图：类型注册、求值（路径/文字/实体几何输入，生成/分布/变换/处理几何）
import { evalProp } from '../core/eval.js';
import { createProp, getProp } from '../core/model.js';
import { uid, clamp, mulberry32, hashString, hexToRgba } from '../core/util.js';
import { rectPath, ellipsePath, flattenPath, transformPath, chaikin, pathBounds, resamplePolyline, polylineLength, pointAtLength } from '../geom/path.js';
import { extrudeContours } from '../geom/extrude.js';
import { triangulate } from '../geom/boolean.js';
import { evalFieldVectorRaw } from '../sim/fields.js';
import { textToContours, layoutText } from '../text/text.js';

export const PORT_TYPES = {
  geometry: { label: '几何', color: '#7fd4ff' },
  scalar: { label: '标量', color: '#ffd479' },
  vector: { label: '向量', color: '#9dff8a' },
  color: { label: '颜色', color: '#ff9d9d' },
  field: { label: '场', color: '#d79dff' },
};

// 端口定义：inputs/outputs: [{id, type, label}]
export const NODE_TYPES = {
  'source-shape': {
    title: '形状源', category: '源', inputs: [], outputs: [{ id: 'geo', type: 'geometry', label: '几何' }],
    params: {
      shape: { type: 'enum', label: '形状', options: [['rect', '矩形'], ['ellipse', '椭圆'], ['star', '星形']], default: 'rect' },
      w: { type: 'number', label: '宽', default: 200, min: 1, max: 5000 },
      h: { type: 'number', label: '高', default: 200, min: 1, max: 5000 },
      points: { type: 'number', label: '星角数', default: 5, min: 3, max: 24 },
    },
  },
  'source-path': {
    title: '路径源', category: '源', inputs: [], outputs: [{ id: 'geo', type: 'geometry', label: '几何' }],
    params: {
      layer: { type: 'string', label: '图层名', default: '' },
      index: { type: 'number', label: '路径序号', default: 0, min: 0, max: 50 },
    },
  },
  'source-text': {
    title: '文字源', category: '源', inputs: [], outputs: [{ id: 'geo', type: 'geometry', label: '几何' }],
    params: { layer: { type: 'string', label: '文字图层名', default: '' } },
  },
  'number': {
    title: '数值', category: '源', inputs: [], outputs: [{ id: 'out', type: 'scalar', label: '值' }],
    params: { value: { type: 'number', label: '值', default: 1 } },
  },
  'vector': {
    title: '向量', category: '源', inputs: [], outputs: [{ id: 'out', type: 'vector', label: '值' }],
    params: { value: { type: 'vector2', label: '值', default: [0, 0] } },
  },
  'color': {
    title: '颜色', category: '源', inputs: [], outputs: [{ id: 'out', type: 'color', label: '值' }],
    params: { value: { type: 'color', label: '值', default: '#7fd4ff' } },
  },
  'field': {
    title: '场', category: '源', inputs: [{ id: 'position', type: 'vector', label: '位置' }], outputs: [{ id: 'out', type: 'field', label: '场' }],
    params: {
      fieldType: { type: 'enum', label: '类型', options: [['falloff', '距离衰减'], ['pressure', '压力'], ['noise', '噪声'], ['vortex', '旋涡']], default: 'falloff' },
      radius: { type: 'number', label: '范围', default: 200, min: 1, max: 5000 },
      strength: { type: 'number', label: '强度', default: 1 },
      refField: { type: 'string', label: '引用合成内场（名称）', default: '' },
    },
  },
  'transform': {
    title: '变换', category: '处理', inputs: [
      { id: 'geo', type: 'geometry', label: '几何' },
      { id: 'translate', type: 'vector', label: '平移' },
      { id: 'rotate', type: 'scalar', label: '旋转' },
      { id: 'scale', type: 'vector', label: '缩放' },
    ], outputs: [{ id: 'geo', type: 'geometry', label: '几何' }],
    params: {
      translate: { type: 'vector2', label: '平移', default: [0, 0] },
      rotate: { type: 'number', label: '旋转', default: 0 },
      scale: { type: 'vector2', label: '缩放', default: [100, 100] },
    },
  },
  'distribute': {
    title: '分布', category: '生成', inputs: [
      { id: 'geo', type: 'geometry', label: '几何' },
      { id: 'density', type: 'scalar', label: '密度' },
    ], outputs: [{ id: 'geo', type: 'geometry', label: '点集' }],
    params: {
      density: { type: 'number', label: '密度/万像素²', default: 30, min: 0, max: 500 },
      seed: { type: 'number', label: '种子', default: 1, min: 0, max: 9999 },
      mode: { type: 'enum', label: '模式', options: [['surface', '表面'], ['outline', '轮廓']], default: 'surface' },
    },
  },
  'extrude': {
    title: '挤出', category: '处理', inputs: [
      { id: 'geo', type: 'geometry', label: '几何' },
      { id: 'depth', type: 'scalar', label: '深度' },
    ], outputs: [{ id: 'geo', type: 'geometry', label: '实体' }],
    params: {
      depth: { type: 'number', label: '深度', default: 50, min: 0, max: 2000 },
      bevel: { type: 'number', label: '倒角', default: 3, min: 0, max: 100 },
    },
  },
  'deform': {
    title: '场变形', category: '处理', inputs: [
      { id: 'geo', type: 'geometry', label: '几何' },
      { id: 'field', type: 'field', label: '场' },
    ], outputs: [{ id: 'geo', type: 'geometry', label: '几何' }],
    params: {},
  },
  'repeater': {
    title: '重复', category: '生成', inputs: [{ id: 'geo', type: 'geometry', label: '几何' }],
    outputs: [{ id: 'geo', type: 'geometry', label: '几何' }],
    params: {
      copies: { type: 'number', label: '副本数', default: 3, min: 1, max: 100 },
      offset: { type: 'vector2', label: '偏移', default: [60, 0] },
      rotation: { type: 'number', label: '旋转', default: 0 },
      scale: { type: 'vector2', label: '缩放', default: [100, 100] },
    },
  },
  'merge': {
    title: '合并', category: '处理', inputs: [
      { id: 'a', type: 'geometry', label: '几何 A' },
      { id: 'b', type: 'geometry', label: '几何 B' },
    ], outputs: [{ id: 'geo', type: 'geometry', label: '几何' }],
    params: {},
  },
  'smooth': {
    title: '平滑', category: '处理', inputs: [{ id: 'geo', type: 'geometry', label: '几何' }],
    outputs: [{ id: 'geo', type: 'geometry', label: '几何' }],
    params: { iterations: { type: 'number', label: '迭代', default: 2, min: 1, max: 6 } },
  },
  'output': {
    title: '输出', category: '输出', inputs: [{ id: 'geo', type: 'geometry', label: '几何' }], outputs: [],
    params: {},
  },
  'group-in': {
    title: '组输入', category: '组', inputs: [], outputs: [{ id: 'out', type: 'geometry', label: '值' }],
    params: { portType: { type: 'enum', label: '端口类型', options: [['geometry', '几何'], ['scalar', '标量'], ['vector', '向量'], ['color', '颜色'], ['field', '场']], default: 'geometry' }, name: { type: 'string', label: '名称', default: '输入' } },
  },
  'group-out': {
    title: '组输出', category: '组', inputs: [{ id: 'in', type: 'geometry', label: '值' }], outputs: [],
    params: { name: { type: 'string', label: '名称', default: '输出' } },
  },
};

export function createNode(type, x = 0, y = 0) {
  const def = NODE_TYPES[type];
  const params = {};
  for (const [k, p] of Object.entries(def.params)) {
    params[k] = createProp(p.type === 'enum' ? 'enum' : p.type, p.default, { name: p.label, min: p.min, max: p.max, options: p.options });
  }
  return { id: uid('node'), type, x, y, title: def.title, params };
}

export function createConnection(fromNode, fromPort, toNode, toPort) {
  return { id: uid('conn'), from: { node: fromNode, port: fromPort }, to: { node: toNode, port: toPort } };
}

export function emptyGeo() { return { contours: [], points: [], mesh: null }; }

function nodeIndex(graph, nodeId) { return graph.nodes.findIndex(n => n.id === nodeId); }

function evalNodeParam(ctx, comp, layer, graph, node, key, time) {
  const i = nodeIndex(graph, node.id);
  return evalProp(ctx, comp, layer, `nodeGraph.nodes.${i}.params.${key}`, time);
}

// 求输入端口值：优先连线，否则参数默认值
function inputValue(ctx, comp, layer, graph, node, portId, time, evalNodeFn, paramKey) {
  const conn = graph.connections.find(c => c.to.node === node.id && c.to.port === portId);
  if (conn) {
    const srcNode = graph.nodes.find(n => n.id === conn.from.node);
    if (srcNode) return evalNodeFn(srcNode, conn.from.port, time);
  }
  if (paramKey && node.params[paramKey]) return evalNodeParam(ctx, comp, layer, graph, node, paramKey, time);
  return undefined;
}

// 求图输出几何（带缓存）
const graphCache = new Map();
export function evalNodeGraph(ctx, comp, layer, time) {
  const graph = layer.nodeGraph;
  if (!graph || !graph.nodes.length) return emptyGeo();
  const version = ctx.store.version;
  const key = version + '|' + comp.id + '|' + layer.id + '|' + time.toFixed(3);
  if (graphCache.has(key)) return graphCache.get(key);
  const result = evalGraphRaw(ctx, comp, layer, graph, time);
  if (graphCache.size > 400) graphCache.clear();
  graphCache.set(key, result);
  return result;
}

export function clearGraphCache() { graphCache.clear(); }

function evalGraphRaw(ctx, comp, layer, graph, time, env = null) {
  const evalNode = makeEvaluator(ctx, comp, layer, graph, env);
  // 找输出节点
  const outNode = graph.nodes.find(n => n.type === 'output') || graph.nodes.find(n => n.type === 'group-out');
  if (!outNode) {
    // 无输出节点时返回最后一个有几何输出的节点
    const last = [...graph.nodes].reverse().find(n => (NODE_TYPES[n.type]?.outputs || []).some(o => o.type === 'geometry'));
    if (!last) return emptyGeo();
    return evalNode(last, 'geo', time) || emptyGeo();
  }
  const conn = graph.connections.find(c => c.to.node === outNode.id);
  if (!conn) return emptyGeo();
  const srcNode = graph.nodes.find(n => n.id === conn.from.node);
  if (!srcNode) return emptyGeo();
  return evalNode(srcNode, conn.from.port, time) || emptyGeo();
}

function makeEvaluator(ctx, comp, layer, graph, env) {
  const memo = new Map();
  const visiting = new Set();
  const evalNode = (node, outPort, t) => {
    const mk = node.id + '|' + outPort + '|' + t.toFixed(3);
    if (memo.has(mk)) return memo.get(mk);
    if (visiting.has(node.id)) throw new Error('节点存在循环连接：' + node.title);
    visiting.add(node.id);
    let result;
    try {
      result = computeNode(ctx, comp, layer, graph, node, outPort, t, evalNode, env);
    } finally {
      visiting.delete(node.id);
    }
    memo.set(mk, result);
    return result;
  };
  return evalNode;
}

function computeNode(ctx, comp, layer, graph, node, outPort, time, evalNode, env) {
  const def = NODE_TYPES[node.type];
  if (!def) return emptyGeo();
  const P = (key) => evalNodeParam(ctx, comp, layer, graph, node, key, time);
  const input = (portId, paramKey) => inputValue(ctx, comp, layer, graph, node, portId, time, evalNode, paramKey);
  switch (node.type) {
    case 'source-shape': {
      const shape = P('shape') || 'rect';
      const w = P('w') ?? 200, h = P('h') ?? 200;
      let path;
      if (shape === 'ellipse') path = ellipsePath(0, 0, w / 2, h / 2);
      else if (shape === 'star') {
        const n = Math.round(P('points') ?? 5);
        const pts = [];
        for (let i = 0; i < n * 2; i++) {
          const r = i % 2 === 0 ? Math.min(w, h) / 2 : Math.min(w, h) / 4;
          const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
          pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, in: null, out: null });
        }
        path = { contours: [{ closed: true, pts }] };
      } else path = rectPath(-w / 2, -h / 2, w, h);
      return { contours: flattenPath(path).map(c => ({ points: c.points, closed: c.closed })), points: [], mesh: null };
    }
    case 'source-path': {
      const name = P('layer');
      const src = comp.layers.find(l => l.name === name);
      const idx = Math.round(P('index') ?? 0);
      if (!src || src.type !== 'shape') return emptyGeo();
      const groups = src.content?.groups || [];
      let count = 0;
      for (const g of groups) {
        for (const item of g.items) {
          if (item.kind === 'path') {
            if (count === idx) {
              const gi = groups.indexOf(g), ii = g.items.indexOf(item);
              const p = evalProp(ctx, comp, src, `content.groups.${gi}.items.${ii}.path`, time);
              if (p) return { contours: flattenPath(p).map(c => ({ points: c.points, closed: c.closed })), points: [], mesh: null };
            }
            count++;
          }
        }
      }
      return emptyGeo();
    }
    case 'source-text': {
      const name = P('layer');
      const src = comp.layers.find(l => l.name === name);
      if (!src || src.type !== 'text') return emptyGeo();
      const gi = comp.layers.indexOf(src);
      const vals = {
        content: evalProp(ctx, comp, src, 'text.content', time),
        fontFamily: evalProp(ctx, comp, src, 'text.fontFamily', time),
        fontSize: evalProp(ctx, comp, src, 'text.fontSize', time),
        fontWeight: evalProp(ctx, comp, src, 'text.fontWeight', time),
        lineHeight: evalProp(ctx, comp, src, 'text.lineHeight', time),
        letterSpacing: evalProp(ctx, comp, src, 'text.letterSpacing', time),
        align: evalProp(ctx, comp, src, 'text.align', time),
      };
      const layout = layoutText(vals);
      const path = textToContours(vals, layout);
      return { contours: flattenPath(path).map(c => ({ points: c.points, closed: c.closed })), points: [], mesh: null };
    }
    case 'number': return P('value') ?? 0;
    case 'vector': return P('value') ?? [0, 0];
    case 'color': return P('value') ?? [1, 1, 1, 1];
    case 'field': {
      const refName = P('refField');
      if (refName) {
        const cf = (comp.fields || []).find(f => f.name === refName);
        if (cf) return cf;
      }
      const pos = input('position', null) || [0, 0];
      return {
        __nodeField: true,
        id: node.id,
        type: P('fieldType') || 'falloff',
        position: Array.isArray(pos) ? pos : [0, 0],
        radius: P('radius') ?? 200,
        strength: P('strength') ?? 1,
        direction: 'out', falloff: 'smooth', frequency: 0.01, seed: 1,
      };
    }
    case 'transform': {
      const geo = input('geo', null) || emptyGeo();
      const translate = input('translate', 'translate') || [0, 0];
      const rotate = input('rotate', 'rotate') ?? 0;
      const scale = input('scale', 'scale') || [100, 100];
      const rad = rotate * Math.PI / 180;
      const c = Math.cos(rad), s = Math.sin(rad);
      const tx = (p) => ({
        x: (p.x * c - p.y * s) * scale[0] / 100 + translate[0],
        y: (p.x * s + p.y * c) * scale[1] / 100 + translate[1],
        z: p.z || 0,
      });
      return mapGeo(geo, tx);
    }
    case 'distribute': {
      const geo = input('geo', null) || emptyGeo();
      const density = input('density', 'density') ?? 30;
      const seed = P('seed') ?? 1;
      const mode = P('mode') || 'surface';
      const rng = mulberry32(hashString(node.id) + seed * 7919);
      const points = [];
      if (mode === 'outline') {
        for (const c of geo.contours) {
          const L = polylineLength(c.points, c.closed);
          const n = Math.max(1, Math.round(L / 40 * (density / 30)));
          for (let i = 0; i < n; i++) {
            const p = pointAtLength(c.points, c.closed, rng() * L);
            points.push({ x: p.x, y: p.y, z: 0 });
          }
        }
      } else {
        // 表面采样：三角化后按面积加权随机取点
        const tris = triangulate(geo.contours.filter(c => c.points.length >= 3).map(c => ({ points: c.points, closed: true })));
        const pos = tris.positions, idx = tris.indices;
        const areas = [];
        let total = 0;
        for (let i = 0; i < idx.length; i += 3) {
          const ax = pos[idx[i] * 2], ay = pos[idx[i] * 2 + 1];
          const bx = pos[idx[i + 1] * 2], by = pos[idx[i + 1] * 2 + 1];
          const cx = pos[idx[i + 2] * 2], cy = pos[idx[i + 2] * 2 + 1];
          const a = Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2;
          areas.push(a); total += a;
        }
        const count = clamp(Math.round(total / 10000 * density), 0, 4000);
        for (let i = 0; i < count; i++) {
          let r = rng() * total, ti = 0;
          while (ti < areas.length - 1 && r > areas[ti]) { r -= areas[ti]; ti++; }
          const i0 = idx[ti * 3], i1 = idx[ti * 3 + 1], i2 = idx[ti * 3 + 2];
          let u = rng(), v = rng();
          if (u + v > 1) { u = 1 - u; v = 1 - v; }
          const ax = pos[i0 * 2], ay = pos[i0 * 2 + 1];
          const bx = pos[i1 * 2], by = pos[i1 * 2 + 1];
          const cx = pos[i2 * 2], cy = pos[i2 * 2 + 1];
          points.push({
            x: ax + (bx - ax) * u + (cx - ax) * v,
            y: ay + (by - ay) * u + (cy - ay) * v,
            z: 0,
          });
        }
      }
      return { contours: [], points, mesh: null };
    }
    case 'extrude': {
      const geo = input('geo', null) || emptyGeo();
      const depth = input('depth', 'depth') ?? 50;
      const bevel = P('bevel') ?? 3;
      const mesh = extrudeContours(geo.contours, { depth, bevelSize: bevel, bevelThickness: bevel });
      return { contours: geo.contours, points: geo.points, mesh };
    }
    case 'deform': {
      const geo = input('geo', null) || emptyGeo();
      const field = input('field', null);
      if (!field) return geo;
      const applyF = (p) => {
        const f = field.__nodeField
          ? evalNodeFieldVector(field, time, [p.x, p.y, p.z || 0])
          : evalFieldVectorRaw(ctx, comp, field, time, [p.x, p.y, p.z || 0]);
        return { x: p.x + f[0], y: p.y + f[1], z: (p.z || 0) + f[2] };
      };
      return mapGeo(geo, applyF);
    }
    case 'repeater': {
      const geo = input('geo', null) || emptyGeo();
      const copies = clamp(Math.round(P('copies') ?? 3), 1, 100);
      const offset = P('offset') || [60, 0];
      const rotation = P('rotation') ?? 0;
      const scale = P('scale') || [100, 100];
      const out = emptyGeo();
      for (let i = 0; i < copies; i++) {
        const rad = rotation * i * Math.PI / 180;
        const c = Math.cos(rad), s = Math.sin(rad);
        const sx = Math.pow(scale[0] / 100, i), sy = Math.pow(scale[1] / 100, i);
        const tx = (p) => ({
          x: (p.x * c - p.y * s) * sx + offset[0] * i,
          y: (p.x * s + p.y * c) * sy + offset[1] * i,
          z: p.z || 0,
        });
        const g = mapGeo(geo, tx);
        out.contours.push(...g.contours);
        out.points.push(...g.points);
      }
      return out;
    }
    case 'merge': {
      const a = input('a', null) || emptyGeo();
      const b = input('b', null) || emptyGeo();
      return {
        contours: [...a.contours, ...b.contours],
        points: [...a.points, ...b.points],
        mesh: a.mesh || b.mesh || null,
      };
    }
    case 'smooth': {
      const geo = input('geo', null) || emptyGeo();
      const it = clamp(Math.round(P('iterations') ?? 2), 1, 6);
      return {
        contours: geo.contours.map(c => ({ points: chaikin(c.points, it, c.closed), closed: c.closed })),
        points: geo.points, mesh: geo.mesh,
      };
    }
    case 'group': {
      // 组节点：在子图中求值，端口经 inputMap/outputMap 映射
      const sub = node.subGraph;
      if (!sub) return emptyGeo();
      const subEnv = { inputs: {} };
      for (const conn of graph.connections.filter(c => c.to.node === node.id)) {
        const srcNode = graph.nodes.find(n => n.id === conn.from.node);
        const targetNodeId = node.inputMap?.[conn.to.port];
        if (srcNode && targetNodeId) subEnv.inputs[targetNodeId] = evalNode(srcNode, conn.from.port, time);
      }
      const subEval = makeEvaluator(ctx, comp, layer, sub, subEnv);
      const outNodeId = node.outputMap?.[outPort] || sub.nodes.find(n => n.type === 'group-out')?.id;
      const outNode = sub.nodes.find(n => n.id === outNodeId);
      if (!outNode) return emptyGeo();
      const conn = sub.connections.find(c => c.to.node === outNode.id);
      if (!conn) return emptyGeo();
      const srcNode = sub.nodes.find(n => n.id === conn.from.node);
      if (!srcNode) return emptyGeo();
      return subEval(srcNode, conn.from.port, time) || emptyGeo();
    }
    case 'group-in': {
      if (env && env.inputs && env.inputs[node.id] !== undefined) return env.inputs[node.id];
      return emptyGeo();
    }
    default:
      return emptyGeo();
  }
}

function evalNodeFieldVector(field, time, p) {
  const dx = p[0] - (field.position?.[0] || 0), dy = p[1] - (field.position?.[1] || 0);
  const d = Math.hypot(dx, dy, (p[2] || 0)) || 1e-9;
  const w = clamp(1 - d / Math.max(1e-6, field.radius), 0, 1);
  const s = field.strength * w * w * (3 - 2 * w);
  switch (field.type) {
    case 'pressure': return [0, 0, s];
    case 'vortex': return [-dy / d * s, dx / d * s, 0];
    case 'noise': return [Math.sin(p[0] * 0.01 + time) * s, Math.cos(p[1] * 0.01 + time) * s, 0];
    default: return [dx / d * s, dy / d * s, 0];
  }
}

function mapGeo(geo, fn) {
  const out = { contours: [], points: [], mesh: null };
  for (const c of geo.contours) {
    out.contours.push({ points: c.points.map(p => { const q = fn(p); return { x: q.x, y: q.y, z: q.z }; }), closed: c.closed });
  }
  for (const p of geo.points) {
    const q = fn(p);
    out.points.push({ x: q.x, y: q.y, z: q.z, size: p.size, color: p.color });
  }
  if (geo.mesh) {
    // 顶点变换（法线近似重算略）
    const pos = geo.mesh.positions;
    const newPos = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) {
      const q = fn({ x: pos[i], y: pos[i + 1], z: pos[i + 2] });
      newPos[i] = q.x; newPos[i + 1] = q.y; newPos[i + 2] = q.z;
    }
    out.mesh = { positions: newPos, normals: geo.mesh.normals, indices: geo.mesh.indices };
  }
  return out;
}

// 封装选中节点为组
export function encapsulateNodes(graph, nodeIds) {
  const selected = graph.nodes.filter(n => nodeIds.includes(n.id));
  if (selected.length === 0) return null;
  const selSet = new Set(nodeIds);
  const subGraph = { nodes: [], connections: [], groups: [] };
  const idMap = new Map();
  for (const n of selected) {
    const copy = JSON.parse(JSON.stringify(n));
    copy.id = uid('node');
    idMap.set(n.id, copy.id);
    subGraph.nodes.push(copy);
  }
  // 内部连线
  for (const c of graph.connections) {
    if (selSet.has(c.from.node) && selSet.has(c.to.node)) {
      subGraph.connections.push({ id: uid('conn'), from: { node: idMap.get(c.from.node), port: c.from.port }, to: { node: idMap.get(c.to.node), port: c.to.port } });
    }
  }
  // 外部输入 → group-in 节点
  const groupNode = { id: uid('node'), type: 'group', x: 0, y: 0, title: '节点组', params: {}, subGraph, interface: { inputs: [], outputs: [] } };
  let inCount = 0, outCount = 0;
  for (const c of graph.connections) {
    if (!selSet.has(c.from.node) && selSet.has(c.to.node)) {
      const targetIn = selected.find(n => n.id === c.to.node);
      const portDef = (NODE_TYPES[targetIn.type]?.inputs || []).find(p => p.id === c.to.port);
      const inNode = createNode('group-in', -300, inCount * 120);
      inNode.params.name.value = (portDef?.label || '输入') + (inCount + 1);
      inNode.params.portType.value = portDef?.type || 'geometry';
      subGraph.nodes.push(inNode);
      subGraph.connections.push({ id: uid('conn'), from: { node: inNode.id, port: 'out' }, to: { node: idMap.get(c.to.node), port: c.to.port } });
      groupNode.interface.inputs.push({ id: 'in' + (inCount++), type: portDef?.type || 'geometry', label: inNode.params.name.value, nodeId: inNode.id });
    }
    if (selSet.has(c.from.node) && !selSet.has(c.to.node)) {
      const srcOut = selected.find(n => n.id === c.from.node);
      const portDef = (NODE_TYPES[srcOut.type]?.outputs || []).find(p => p.id === c.from.port);
      const outNode = createNode('group-out', 400, outCount * 120);
      outNode.params.name.value = (portDef?.label || '输出') + (outCount + 1);
      subGraph.nodes.push(outNode);
      subGraph.connections.push({ id: uid('conn'), from: { node: idMap.get(c.from.node), port: c.from.port }, to: { node: outNode.id, port: 'in' } });
      groupNode.interface.outputs.push({ id: 'out' + (outCount++), type: portDef?.type || 'geometry', label: outNode.params.name.value, nodeId: outNode.id });
    }
  }
  // 组内若没有输出节点，补充一个
  if (!subGraph.nodes.some(n => n.type === 'group-out' || n.type === 'output')) {
    const lastGeo = selected.filter(n => (NODE_TYPES[n.type]?.outputs || []).some(o => o.type === 'geometry')).pop();
    if (lastGeo) {
      const outNode = createNode('group-out', 400, 0);
      subGraph.nodes.push(outNode);
      subGraph.connections.push({ id: uid('conn'), from: { node: idMap.get(lastGeo.id), port: 'geo' }, to: { node: outNode.id, port: 'in' } });
      groupNode.interface.outputs.push({ id: 'out' + (outCount++), type: 'geometry', label: '几何', nodeId: outNode.id });
    }
  }
  // 替换原图中的选中节点
  graph.nodes = graph.nodes.filter(n => !selSet.has(n.id));
  // 组输入端口重映射：group-in 节点 id 作为端口 id
  groupNode.interface.inputs.forEach((p, i) => { p.id = 'in' + i; });
  // 外部连线重接到组节点
  const newConns = [];
  for (const c of graph.connections) {
    const fromIn = selSet.has(c.from.node), toIn = selSet.has(c.to.node);
    if (fromIn && toIn) continue;
    if (!fromIn && toIn) {
      const iface = groupNode.interface.inputs.find(p => p.nodeId && subGraph.connections.some(sc => sc.to.node === idMap.get(c.to.node) && sc.to.port === c.to.port && sc.from.node === p.nodeId));
      newConns.push({ id: uid('conn'), from: c.from, to: { node: groupNode.id, port: iface ? iface.id : 'in0' } });
    } else if (fromIn && !toIn) {
      const iface = groupNode.interface.outputs[0];
      newConns.push({ id: uid('conn'), from: { node: groupNode.id, port: iface ? iface.id : 'out0' }, to: c.to });
    } else {
      newConns.push(c);
    }
  }
  graph.connections = newConns;
  // 组节点端口运行时按 interface 查找；求值时 group-in 通过 env.inputs[节点id]
  // 调整 computeNode('group') 读取 interface 映射
  graph.nodes.push(groupNode);
  // 记录组输入映射（端口id → group-in节点id）
  groupNode.inputMap = Object.fromEntries(groupNode.interface.inputs.map(p => [p.id, p.nodeId]));
  groupNode.outputMap = Object.fromEntries(groupNode.interface.outputs.map(p => [p.id, p.nodeId]));
  return groupNode;
}
