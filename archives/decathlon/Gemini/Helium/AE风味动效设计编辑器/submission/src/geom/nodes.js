// Visual Procedural Node Graph Engine
// Typed ports: scalar, vector, color, path, geometry, field
// Supports create/connect/disconnect/branch/fan-out/copy/encapsulated nodeGroups!

import { createId } from '../core/id.js';
import { m4 } from '../core/math.js';
import { makeRectContour, makeEllipseContour, makePolygonContour } from '../model/defaults.js';
import { flattenContours, trimContours, repeatContours, morphContourSets, transformPolylines } from './path2d.js';
import { booleanPolylines } from './boolean2d.js';
import { textToPolylines } from './font.js';
import { extrudePolylines, createPresetMesh, mergeMeshes, transformMesh, createEmptyMesh } from './extrude.js';
import { applyMeshDeformations } from './deform.js';
import { getLayerById } from '../model/schema.js';
import { evalProp, getLayerWorldMatrix } from '../anim/eval.js';

export const NODE_CATALOG = {
  // ---- Inputs ----
  scalar: {
    label: '标量常量',
    category: '输入',
    inputs: [],
    outputs: [{ id: 'out', label: '值', type: 'scalar' }],
    defaults: { value: 1 },
  },
  vector: {
    label: '向量常量',
    category: '输入',
    inputs: [],
    outputs: [{ id: 'out', label: '向量', type: 'vector' }],
    defaults: { x: 0, y: 0, z: 0 },
  },
  color: {
    label: '颜色常量',
    category: '输入',
    inputs: [],
    outputs: [{ id: 'out', label: '颜色', type: 'color' }],
    defaults: { hex: '#ff8a1f' },
  },
  textSource: {
    label: '文字轮廓',
    category: '几何源',
    inputs: [{ id: 'size', label: '字号', type: 'scalar' }],
    outputs: [{ id: 'path', label: '路径', type: 'path' }],
    defaults: { text: '铭', fontId: 'noto-serif-sc-black', fontSize: 440, tracking: 4, lineHeight: 1.2, linkLayerId: '' },
  },
  shapeSource: {
    label: '基本图形',
    category: '几何源',
    inputs: [
      { id: 'size', label: '尺寸', type: 'scalar' },
      { id: 'offset', label: '偏移', type: 'vector' },
    ],
    outputs: [{ id: 'path', label: '路径', type: 'path' }],
    defaults: { kind: 'rect', width: 260, height: 180, radius: 110, sides: 6 },
  },
  presetSolid: {
    label: '参数实体',
    category: '几何源',
    inputs: [{ id: 'scale', label: '缩放', type: 'scalar' }],
    outputs: [{ id: 'geo', label: '几何', type: 'geometry' }],
    defaults: { preset: 'ring', width: 260, height: 260, depth: 80 },
  },
  fieldNode: {
    label: '空间场',
    category: '场',
    inputs: [
      { id: 'strength', label: '强度', type: 'scalar' },
      { id: 'pos', label: '中心', type: 'vector' },
    ],
    outputs: [{ id: 'field', label: '场', type: 'field' }],
    defaults: { fieldType: 'noise', strength: 45, radius: 340, falloff: 1.5, frequency: 0.008, axis: [0, 1, 0], blendMode: 'add' },
  },

  // ---- Path Operators ----
  pathTrim: {
    label: '修剪路径',
    category: '路径操作',
    inputs: [
      { id: 'path', label: '路径', type: 'path' },
      { id: 'end', label: '终点%', type: 'scalar' },
    ],
    outputs: [{ id: 'path', label: '路径', type: 'path' }],
    defaults: { start: 0, end: 100, offset: 0 },
  },
  pathRepeater: {
    label: '重复分布',
    category: '路径操作',
    inputs: [
      { id: 'path', label: '路径', type: 'path' },
      { id: 'copies', label: '副本数', type: 'scalar' },
    ],
    outputs: [{ id: 'path', label: '路径', type: 'path' }],
    defaults: { copies: 4, offsetX: 80, offsetY: 0, rotation: 15, scale: 92 },
  },
  pathBoolean: {
    label: '路径布尔',
    category: '路径操作',
    inputs: [
      { id: 'a', label: '路径 A', type: 'path' },
      { id: 'b', label: '路径 B', type: 'path' },
    ],
    outputs: [{ id: 'path', label: '路径', type: 'path' }],
    defaults: { mode: 'union' }, // union | difference | intersect | xor
  },
  pathMorph: {
    label: '路径形变',
    category: '路径操作',
    inputs: [
      { id: 'a', label: '形状 A', type: 'path' },
      { id: 'b', label: '形状 B', type: 'path' },
      { id: 't', label: '进度', type: 'scalar' },
    ],
    outputs: [{ id: 'path', label: '路径', type: 'path' }],
    defaults: { t: 0.5 },
  },

  // ---- 3D Geometry Operators ----
  extrude: {
    label: '三维挤出',
    category: '三维几何',
    inputs: [
      { id: 'path', label: '路径', type: 'path' },
      { id: 'depth', label: '厚度', type: 'scalar' },
      { id: 'bevel', label: '倒角', type: 'scalar' },
    ],
    outputs: [{ id: 'geo', label: '几何', type: 'geometry' }],
    defaults: { depth: 96, bevelSize: 8, bevelThickness: 10, bevelSegments: 2, subdivide: 48 },
  },
  transformGeo: {
    label: '几何变换',
    category: '三维几何',
    inputs: [
      { id: 'geo', label: '几何', type: 'geometry' },
      { id: 'offset', label: '位移', type: 'vector' },
    ],
    outputs: [{ id: 'geo', label: '几何', type: 'geometry' }],
    defaults: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0, scale: 1 },
  },
  mergeGeo: {
    label: '合并几何',
    category: '三维几何',
    inputs: [
      { id: 'a', label: '几何 A', type: 'geometry' },
      { id: 'b', label: '几何 B', type: 'geometry' },
    ],
    outputs: [{ id: 'geo', label: '几何', type: 'geometry' }],
    defaults: {},
  },
  deformGeo: {
    label: '场/形变',
    category: '三维几何',
    inputs: [
      { id: 'geo', label: '几何', type: 'geometry' },
      { id: 'field', label: '空间场', type: 'field' },
      { id: 'bend', label: '弯曲', type: 'scalar' },
      { id: 'twist', label: '扭转', type: 'scalar' },
    ],
    outputs: [{ id: 'geo', label: '几何', type: 'geometry' }],
    defaults: { bend: 0, twist: 0, fieldStrength: 1 },
  },
  fieldBlend: {
    label: '场混合',
    category: '场',
    inputs: [
      { id: 'a', label: '场 A', type: 'field' },
      { id: 'b', label: '场 B', type: 'field' },
    ],
    outputs: [{ id: 'field', label: '混合场', type: 'field' }],
    defaults: { blendMode: 'add' },
  },
  geoOutput: {
    label: '几何输出',
    category: '输出',
    inputs: [{ id: 'geo', label: '几何', type: 'geometry' }],
    outputs: [{ id: 'geo', label: '几何分发', type: 'geometry' }],
    defaults: { role: '主体几何' },
  },
  group: {
    label: '节点组',
    category: '封装',
    inputs: [{ id: 'in0', label: '输入', type: 'geometry' }],
    outputs: [{ id: 'out0', label: '输出', type: 'geometry' }],
    defaults: { groupId: '' },
  },
};

export function createNode(type, x = 80, y = 80, overrides = {}) {
  const def = NODE_CATALOG[type] || NODE_CATALOG.scalar;
  return {
    id: overrides.id || createId('node'),
    type,
    name: overrides.name || def.label,
    x,
    y,
    params: { ...structuredClone(def.defaults), ...(overrides.params || {}) },
  };
}

export function getNodePorts(node, project = null) {
  if (node.type === 'group' && project?.nodeGroups) {
    const grp = project.nodeGroups.find((g) => g.id === node.params?.groupId);
    if (grp) {
      return {
        inputs: grp.inputs || [],
        outputs: grp.outputs || [],
      };
    }
  }
  const def = NODE_CATALOG[node.type] || NODE_CATALOG.scalar;
  return { inputs: def.inputs, outputs: def.outputs };
}

export function describeNodeResult(val) {
  if (val === undefined || val === null) return '空';
  if (typeof val === 'number') return val.toFixed(2);
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    if (val.length === 0) return '空列表';
    if (val[0] && typeof val[0] === 'object' && 'pts' in val[0]) {
      const pts = val.reduce((s, p) => s + p.pts.length, 0);
      return `${val.length} 轮廓 / ${pts} 点`;
    }
    if (typeof val[0] === 'number') return `(${val.map((n) => n.toFixed(1)).join(', ')})`;
    return `${val.length} 项`;
  }
  if (val && typeof val === 'object') {
    if ('triangleCount' in val && 'vertexCount' in val) {
      return `${val.vertexCount} 顶点 / ${val.triangleCount} 三角面`;
    }
    if ('fieldType' in val) {
      return `${val.fieldType} 场 (强度 ${Number(val.strength || 0).toFixed(1)})`;
    }
    if (Array.isArray(val._fields)) {
      return `混合场 (${val._fields.length})`;
    }
  }
  return '已计算';
}

// Per-time cache for node graph evaluation (invalidated when graph revision increments)
const _evalCache = new Map();
let _graphVersion = 1;

export function invalidateNodeCache() {
  _graphVersion++;
  _evalCache.clear();
}

export function getGraphVersion() {
  return _graphVersion;
}

// Evaluate an entire comp's node graph at time `time`
// Also passes optional override map (e.g. linked layer props evaluated at `time`!)
export function evaluateNodeGraph(graph, project, comp, time, externalInputs = null, depth = 0) {
  if (!graph || !Array.isArray(graph.nodes) || depth > 5) {
    return { outputs: new Map(), errors: new Map(), summaries: new Map() };
  }
  const cacheKey = depth === 0 ? `${comp?.id || 'g'}:${_graphVersion}:${Math.round(time * 200)}` : null;
  if (cacheKey && !externalInputs && _evalCache.has(cacheKey)) {
    return _evalCache.get(cacheKey);
  }

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const incoming = new Map(); // `${nodeId}:${portId}` -> edge
  for (const e of graph.edges || []) {
    incoming.set(`${e.toNode}:${e.toPort}`, e);
  }

  const outputs = new Map(); // nodeId -> { [portId]: value }
  const errors = new Map();
  const summaries = new Map();
  const visiting = new Set();

  const evalNode = (nodeId) => {
    if (outputs.has(nodeId)) return outputs.get(nodeId);
    if (visiting.has(nodeId)) {
      errors.set(nodeId, '检测到节点循环连线');
      return {};
    }
    const node = nodeMap.get(nodeId);
    if (!node) return {};
    visiting.add(nodeId);

    const readIn = (portId, fallback) => {
      const edge = incoming.get(`${nodeId}:${portId}`);
      if (edge) {
        const up = evalNode(edge.fromNode);
        const val = up[edge.fromPort];
        if (val !== undefined && val !== null) return val;
      }
      if (externalInputs) {
        const specificKey = `${nodeId}:${portId}`;
        if (externalInputs.has(specificKey)) return externalInputs.get(specificKey);
        if (externalInputs.has(portId)) return externalInputs.get(portId);
      }
      return fallback;
    };

    const p = node.params || {};
    let res = {};

    try {
      switch (node.type) {
        case 'scalar':
          res = { out: Number(p.value) || 0 };
          break;
        case 'vector':
          res = { out: [Number(p.x) || 0, Number(p.y) || 0, Number(p.z) || 0] };
          break;
        case 'color':
          res = { out: p.hex || '#ff8a1f' };
          break;
        case 'textSource': {
          let txt = p.text ?? '铭';
          let fontId = p.fontId || 'noto-serif-sc-black';
          let size = Number(readIn('size', p.fontSize ?? 440));
          let tracking = p.tracking ?? 4;
          let lineHeight = p.lineHeight ?? 1.2;
          let align = p.align || 'center';
          if (p.linkLayerId && comp) {
            const linked = getLayerById(comp, p.linkLayerId);
            if (linked?.type === 'text') {
              txt = linked.textData.text;
              fontId = linked.textData.fontId;
              size = evalProp(comp, linked, 'textData.fontSize', linked.textData.fontSize, time);
              tracking = evalProp(comp, linked, 'textData.tracking', linked.textData.tracking, time);
              lineHeight = evalProp(comp, linked, 'textData.lineHeight', linked.textData.lineHeight, time);
              align = linked.textData.align || 'center';
            } else if (linked?.type === 'solid3d' && linked.solid3dData?.source?.text !== undefined) {
              txt = linked.solid3dData.source.text;
              fontId = linked.solid3dData.source.fontId || fontId;
              size = linked.solid3dData.source.fontSize || size;
            }
          }
          const polys = textToPolylines(txt, fontId, size, {
            tracking, lineHeight, align, centerBounds: true, clean: true, curveSegments: 5,
          });
          res = { path: polys };
          break;
        }
        case 'shapeSource': {
          const szScale = Number(readIn('size', 1)) || 1;
          const off = readIn('offset', [0, 0, 0]);
          const cx = off[0] || 0, cy = off[1] || 0;
          let c;
          if (p.kind === 'ellipse') c = makeEllipseContour((p.radius ?? 110) * szScale, (p.radius ?? 110) * szScale, cx, cy);
          else if (p.kind === 'polygon') c = makePolygonContour(Math.max(3, Math.round(p.sides ?? 6)), (p.radius ?? 120) * szScale, cx, cy);
          else c = makeRectContour((p.width ?? 260) * szScale, (p.height ?? 180) * szScale, cx, cy, 0);
          res = { path: flattenContours([c], 8) };
          break;
        }
        case 'presetSolid': {
          const sc = Number(readIn('scale', 1)) || 1;
          res = { geo: createPresetMesh(p.preset || 'ring', [(p.width ?? 260) * sc, (p.height ?? 260) * sc, (p.depth ?? 80) * sc]) };
          break;
        }
        case 'fieldNode': {
          const str = Number(readIn('strength', p.strength ?? 45));
          const pos = readIn('pos', p.pos || [0, 0, 0]);
          res = {
            field: {
              id: node.id,
              name: node.name,
              fieldType: p.fieldType || 'noise',
              worldPos: pos,
              strength: str,
              radius: Number(p.radius ?? 340),
              falloff: Number(p.falloff ?? 1.5),
              frequency: Number(p.frequency ?? 0.008),
              axis: p.axis || [0, 1, 0],
              blendMode: p.blendMode || 'add',
            },
          };
          break;
        }
        case 'fieldBlend': {
          const fa = readIn('a', null);
          const fb = readIn('b', null);
          const list = [];
          const pushF = (f) => {
            if (!f) return;
            if (Array.isArray(f._fields)) list.push(...f._fields);
            else list.push(f);
          };
          pushF(fa); pushF(fb);
          res = { field: { _fields: list, blendMode: p.blendMode || 'add' } };
          break;
        }
        case 'pathTrim': {
          const src = readIn('path', []);
          const end = Number(readIn('end', p.end ?? 100));
          res = { path: trimContours(src, p.start ?? 0, end, p.offset ?? 0) };
          break;
        }
        case 'pathRepeater': {
          const src = readIn('path', []);
          const copies = Number(readIn('copies', p.copies ?? 3));
          res = { path: repeatContours(src, copies, p.offsetX ?? 80, p.offsetY ?? 0, p.rotation ?? 0, p.scale ?? 100) };
          break;
        }
        case 'pathBoolean': {
          const a = readIn('a', []);
          const b = readIn('b', []);
          res = { path: booleanPolylines(a, b, p.mode || 'union') };
          break;
        }
        case 'pathMorph': {
          const a = readIn('a', []);
          const b = readIn('b', []);
          const t = Number(readIn('t', p.t ?? 0.5));
          res = { path: morphContourSets(a, b, t) };
          break;
        }
        case 'extrude': {
          const path = readIn('path', []);
          const depth = Math.max(0.5, Number(readIn('depth', p.depth ?? 96)));
          const bevel = Math.max(0, Number(readIn('bevel', p.bevelSize ?? 8)));
          const mesh = extrudePolylines(path, {
            depth,
            bevelSize: bevel,
            bevelThickness: bevel > 0 ? Math.max(bevel * 1.15, p.bevelThickness ?? 10) : 0,
            bevelSegments: p.bevelSegments ?? 2,
            subdivide: p.subdivide ?? 48,
          });
          res = { geo: mesh };
          break;
        }
        case 'transformGeo': {
          const geo = readIn('geo', createEmptyMesh());
          const off = readIn('offset', [p.tx ?? 0, p.ty ?? 0, p.tz ?? 0]);
          const mat = m4.composeAE(off, [0, 0, 0], [p.scale ?? 1, p.scale ?? 1, p.scale ?? 1], [p.rx ?? 0, p.ry ?? 0, p.rz ?? 0]);
          res = { geo: transformMesh(geo, mat) };
          break;
        }
        case 'mergeGeo': {
          const a = readIn('a', createEmptyMesh());
          const b = readIn('b', createEmptyMesh());
          res = { geo: mergeMeshes([a, b]) };
          break;
        }
        case 'deformGeo': {
          const geo = readIn('geo', createEmptyMesh());
          const fIn = readIn('field', null);
          const fields = [];
          if (fIn) {
            if (Array.isArray(fIn._fields)) fields.push(...fIn._fields);
            else fields.push(fIn);
          }
          const bend = Number(readIn('bend', p.bend ?? 0));
          const twist = Number(readIn('twist', p.twist ?? 0));
          res = {
            geo: applyMeshDeformations(geo, {
              bend, twist, fields, fieldStrength: p.fieldStrength ?? 1, time,
            }),
          };
          break;
        }
        case 'geoOutput': {
          const geo = readIn('geo', createEmptyMesh());
          res = { geo };
          break;
        }
        case 'group': {
          const grp = project?.nodeGroups?.find((g) => g.id === p.groupId);
          if (!grp) {
            res = {};
            break;
          }
          const innerInputs = new Map();
          for (const inp of grp.inputs || []) {
            const val = readIn(inp.id, null);
            if (inp.targetNode && inp.targetPort) {
              innerInputs.set(`${inp.targetNode}:${inp.targetPort}`, val);
            } else {
              innerInputs.set(inp.id, val);
            }
          }
          const subRes = evaluateNodeGraph(grp.graph, project, comp, time, innerInputs, depth + 1);
          res = {};
          for (const out of grp.outputs || []) {
            const mapped = out.sourceNode ? subRes.outputs.get(out.sourceNode)?.[out.sourcePort] : null;
            res[out.id] = mapped;
          }
          break;
        }
        default:
          res = {};
      }
    } catch (err) {
      errors.set(nodeId, err?.message || String(err));
      res = {};
    }

    visiting.delete(nodeId);
    outputs.set(nodeId, res);
    const firstKey = Object.keys(res)[0];
    summaries.set(nodeId, firstKey ? describeNodeResult(res[firstKey]) : '无输出');
    return res;
  };

  for (const n of graph.nodes) {
    evalNode(n.id);
  }

  const outPack = { outputs, errors, summaries };
  if (cacheKey && !externalInputs) {
    if (_evalCache.size > 20) _evalCache.clear();
    _evalCache.set(cacheKey, outPack);
  }
  return outPack;
}

// Encapsulate a selection of nodes into a reusable Project Node Group!
export function encapsulateNodesAsGroup(comp, project, selectedNodeIds, groupName = '自定义节点组') {
  const selSet = new Set(selectedNodeIds);
  const subNodes = comp.nodeGraph.nodes.filter((n) => selSet.has(n.id));
  if (subNodes.length === 0) return null;

  const subEdges = comp.nodeGraph.edges.filter((e) => selSet.has(e.fromNode) && selSet.has(e.toNode));
  const extInEdges = comp.nodeGraph.edges.filter((e) => !selSet.has(e.fromNode) && selSet.has(e.toNode));
  const extOutEdges = comp.nodeGraph.edges.filter((e) => selSet.has(e.fromNode) && !selSet.has(e.toNode));

  const avgX = subNodes.reduce((s, n) => s + n.x, 0) / subNodes.length;
  const avgY = subNodes.reduce((s, n) => s + n.y, 0) / subNodes.length;

  const inputs = extInEdges.map((e, i) => {
    const targetNode = subNodes.find((n) => n.id === e.toNode);
    const tPorts = targetNode ? getNodePorts(targetNode, project) : { inputs: [] };
    const portMeta = tPorts.inputs.find((p) => p.id === e.toPort);
    return {
      id: `in_${i}`,
      label: portMeta?.label || `输入 ${i + 1}`,
      type: portMeta?.type || 'geometry',
      targetNode: e.toNode,
      targetPort: e.toPort,
    };
  });

  // Deduplicate external output sources so fan-out edges share a single output port
  const outSources = [];
  const outPortIndexByKey = new Map();
  for (const e of extOutEdges) {
    const key = `${e.fromNode}:${e.fromPort}`;
    if (!outPortIndexByKey.has(key)) {
      outPortIndexByKey.set(key, outSources.length);
      outSources.push({ fromNode: e.fromNode, fromPort: e.fromPort });
    }
  }
  if (outSources.length === 0) {
    const lastNode = subNodes[subNodes.length - 1];
    const lastOuts = getNodePorts(lastNode, project).outputs;
    const firstOut = lastOuts[0];
    outSources.push({ fromNode: lastNode.id, fromPort: firstOut?.id || 'geo' });
  }
  const outputs = outSources.map((src, i) => {
    const srcNode = subNodes.find((n) => n.id === src.fromNode);
    const sPorts = srcNode ? getNodePorts(srcNode, project) : { outputs: [] };
    const portMeta = sPorts.outputs.find((p) => p.id === src.fromPort) || sPorts.outputs[0];
    return {
      id: `out_${i}`,
      label: portMeta?.label || `输出 ${i + 1}`,
      type: portMeta?.type || 'geometry',
      sourceNode: src.fromNode,
      sourcePort: src.fromPort || portMeta?.id || 'geo',
    };
  });

  const groupId = createId('ngrp');
  const groupDef = {
    id: groupId,
    name: groupName,
    inputs: inputs.map(({ id, label, type, targetNode, targetPort }) => ({ id, label, type, targetNode, targetPort })),
    outputs: outputs.map(({ id, label, type, sourceNode, sourcePort }) => ({ id, label, type, sourceNode, sourcePort })),
    graph: {
      nodes: structuredClone(subNodes),
      edges: structuredClone(subEdges),
    },
  };
  if (!Array.isArray(project.nodeGroups)) project.nodeGroups = [];
  project.nodeGroups.push(groupDef);

  const grpNode = createNode('group', avgX, avgY, { name: groupName, params: { groupId } });
  comp.nodeGraph.nodes = comp.nodeGraph.nodes.filter((n) => !selSet.has(n.id));
  comp.nodeGraph.nodes.push(grpNode);
  comp.nodeGraph.edges = comp.nodeGraph.edges.filter((e) => !selSet.has(e.fromNode) && !selSet.has(e.toNode));
  extInEdges.forEach((e, i) => {
    comp.nodeGraph.edges.push({ id: createId('edge'), fromNode: e.fromNode, fromPort: e.fromPort, toNode: grpNode.id, toPort: `in_${i}` });
  });
  extOutEdges.forEach((e) => {
    const outIdx = outPortIndexByKey.get(`${e.fromNode}:${e.fromPort}`) ?? 0;
    comp.nodeGraph.edges.push({ id: createId('edge'), fromNode: grpNode.id, fromPort: `out_${outIdx}`, toNode: e.toNode, toPort: e.toPort });
  });
  // Keep scene layer references pointing at any encapsulated node connected to the new group node
  for (const l of comp.layers || []) {
    if (l.solid3dData?.source?.nodeId && selSet.has(l.solid3dData.source.nodeId)) {
      l.solid3dData.source.nodeId = grpNode.id;
    }
    if (l.shapeData?.linkTextNodeId && selSet.has(l.shapeData.linkTextNodeId)) {
      l.shapeData.linkTextNodeId = grpNode.id;
    }
    for (const em of l.particleData?.emitters || []) {
      if (em.sourceNodeId && selSet.has(em.sourceNodeId)) {
        em.sourceNodeId = grpNode.id;
      }
    }
  }
  invalidateNodeCache();
  return grpNode;
}
