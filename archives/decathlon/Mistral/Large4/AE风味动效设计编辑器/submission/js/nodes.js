// nodes.js — visual node graph: creation, connection, evaluation (geometry / field / emitter ports)
import { uid } from './util.js';
import { makeProp } from './model.js';
import { boxMesh, planeMesh, cylinderMesh, sphereMesh, transformMesh, mergeMeshes, deformMesh, textPaths, extrudePaths } from './mesh3d.js';
import { makeField } from './fields.js';
import { evalProp, makeCtx } from './eval.js';
import { findLayer } from './model.js';
import { flattenPath } from './geom2d.js';

export const NODE_TYPES = {
  inputText: { name: '文字输入', ins: [], outs: [{ id: 'geo', type: 'geo', name: '几何' }] },
  inputShape: { name: '形状输入', ins: [], outs: [{ id: 'geo', type: 'geo', name: '几何' }] },
  primitive: { name: '图元', ins: [], outs: [{ id: 'geo', type: 'geo', name: '几何' }] },
  transform: { name: '变换', ins: [{ id: 'geo', type: 'geo', name: '几何' }], outs: [{ id: 'geo', type: 'geo', name: '几何' }] },
  merge: { name: '合并', ins: [{ id: 'geo', type: 'geo', name: '几何', multi: true }], outs: [{ id: 'geo', type: 'geo', name: '几何' }] },
  distribute: { name: '分布', ins: [{ id: 'geo', type: 'geo', name: '几何' }], outs: [{ id: 'points', type: 'geo', name: '点集' }] },
  field: { name: '空间场', ins: [], outs: [{ id: 'field', type: 'field', name: '场' }] },
  deform: { name: '变形', ins: [{ id: 'geo', type: 'geo', name: '几何' }, { id: 'field', type: 'field', name: '场', multi: true }], outs: [{ id: 'geo', type: 'geo', name: '几何' }] },
  emit: { name: '发射器', ins: [{ id: 'geo', type: 'geo', name: '几何' }], outs: [{ id: 'emit', type: 'geo', name: '发射源' }] },
  output: { name: '输出', ins: [{ id: 'geo', type: 'geo', name: '几何' }], outs: [] },
};

export function makeNode(type, x = 0, y = 0) {
  const def = NODE_TYPES[type];
  const params = {};
  switch (type) {
    case 'inputText': params.text = makeProp('锻'); params.fontSize = makeProp(300); break;
    case 'inputShape': params.layerId = ''; break;
    case 'primitive':
      params.kind = 'box';
      params.size = makeProp([200, 200, 200]); params.radius = makeProp(100); params.height = makeProp(200);
      params.segments = makeProp(16);
      break;
    case 'transform':
      params.position = makeProp([0, 0, 0]); params.rotation = makeProp([0, 0, 0]); params.scale = makeProp([100, 100, 100]);
      break;
    case 'distribute': params.count = makeProp(100); params.seed = makeProp(1); break;
    case 'field':
      params.fieldType = 'distance'; // distance | noise | vortex
      params.center = makeProp([0, 0, 0]); params.strength = makeProp(200); params.radius = makeProp(400);
      params.axis = makeProp([0, 1, 0]); params.seed = makeProp(1); params.freq = makeProp(0.01);
      break;
    case 'deform': params.strength = makeProp(1); break;
    case 'emit': params.rate = makeProp(30); params.life = makeProp(1); break;
    case 'output': break;
  }
  return { id: uid(), type, x, y, params, inputs: {} }; // inputs: portId -> {node, port}
}

export function makeGraph() { return { id: uid(), nodes: [] }; }

// evaluate a graph at time t within comp context. Returns { outputs: Map nodeId->value, fields: [] }
export function evalGraph(graph, ctx) {
  const memo = new Map();
  const stack = new Set();
  const fields = [];
  function resolve(node) {
    if (memo.has(node.id)) return memo.get(node.id);
    if (stack.has(node.id)) throw new Error('节点循环引用');
    stack.add(node.id);
    const def = NODE_TYPES[node.type];
    const getIn = (portId) => {
      const c = node.inputs[portId];
      if (!c) return undefined;
      const src = graph.nodes.find(n => n.id === c.node);
      if (!src) return undefined;
      const v = resolve(src);
      return v ? v[c.port] : undefined;
    };
    const P = (name, t) => evalProp(ctx, node.params[name], t);
    const t = ctx.time;
    let out = {};
    switch (node.type) {
      case 'inputText': {
        const paths = textPaths(String(P('text', t) ?? ''), P('fontSize', t) || 100);
        out.geo = { kind: 'paths', contours: paths.map(p => flattenPath(p, 6)) };
        break;
      }
      case 'inputShape': {
        const lid = node.params.layerId;
        const layer = findLayer(ctx.comp, lid);
        if (layer && layer.type === 'shape') {
          const paths = [];
          (function walk(items) { for (const it of items) { if (it.type === 'path') { const v = evalProp(ctx, it.shape, t); if (v) paths.push(v); } else if (it.type === 'group') walk(it.items); } })(layer.content.items);
          out.geo = { kind: 'paths', contours: paths.map(p => flattenPath(p, 6)) };
        } else out.geo = { kind: 'paths', contours: [] };
        break;
      }
      case 'primitive': {
        const kind = node.params.kind;
        const s = P('size', t) || [100, 100, 100];
        let mesh;
        if (kind === 'box') mesh = boxMesh(s[0], s[1], s[2]);
        else if (kind === 'plane') mesh = planeMesh(s[0], s[1], 8);
        else if (kind === 'cylinder') mesh = cylinderMesh(P('radius', t) || 50, P('height', t) || 100, P('segments', t) | 0 || 16);
        else mesh = sphereMesh(P('radius', t) || 50, P('segments', t) | 0 || 16, 10);
        out.geo = { kind: 'mesh', mesh };
        break;
      }
      case 'transform': {
        const g = getIn('geo');
        if (!g) break;
        const pos = P('position', t) || [0, 0, 0], rot = (P('rotation', t) || [0, 0, 0]).map(x => x * Math.PI / 180), scl = (P('scale', t) || [100, 100, 100]).map(x => x / 100);
        const { m4translate, m4rotX, m4rotY, m4rotZ, m4scale, m4mul } = window.__m4 || {};
        // build matrix manually (avoid import cycle issues)
        let m = m4t(pos[0], pos[1], pos[2]);
        m = mm(m, m4rz(rot[2])); m = mm(m, m4ry(rot[1])); m = mm(m, m4rx(rot[0]));
        m = mm(m, m4s(scl[0], scl[1], scl[2]));
        if (g.kind === 'mesh') out.geo = { kind: 'mesh', mesh: transformMesh(g.mesh, m) };
        else if (g.kind === 'paths') out.geo = { kind: 'paths', contours: g.contours.map(c => c.map(([x, y]) => [m[0] * x + m[4] * y + m[12], m[1] * x + m[5] * y + m[13]])) };
        else if (g.kind === 'points') out.geo = { kind: 'points', pts: g.pts.map(pt => ({ p: [m[0]*pt.p[0]+m[4]*pt.p[1]+m[8]*pt.p[2]+m[12], m[1]*pt.p[0]+m[5]*pt.p[1]+m[9]*pt.p[2]+m[13], m[2]*pt.p[0]+m[6]*pt.p[1]+m[10]*pt.p[2]+m[14]], n: pt.n })) };
        break;
      }
      case 'merge': {
        const geos = [];
        for (const nid of Object.keys(node.inputs)) {
          const c = node.inputs[nid];
          const src = graph.nodes.find(n => n.id === c.node);
          if (src) { const v = resolve(src); if (v && v[c.port] && v[c.port].kind === 'mesh') geos.push(v[c.port].mesh); }
        }
        out.geo = { kind: 'mesh', mesh: mergeMeshes(geos) };
        break;
      }
      case 'distribute': {
        const g = getIn('geo');
        if (!g || g.kind !== 'mesh') { out.points = { kind: 'points', pts: [] }; break; }
        const count = Math.max(1, P('count', t) | 0);
        const mesh = g.mesh;
        const p = mesh.positions;
        const tris = []; let total = 0;
        for (let i = 0; i < mesh.indices.length; i += 3) {
          const a = mesh.indices[i] * 3, b = mesh.indices[i + 1] * 3, c = mesh.indices[i + 2] * 3;
          const A = [p[a], p[a + 1], p[a + 2]], B = [p[b], p[b + 1], p[b + 2]], C = [p[c], p[c + 1], p[c + 2]];
          const e1 = [B[0]-A[0], B[1]-A[1], B[2]-A[2]], e2 = [C[0]-A[0], C[1]-A[1], C[2]-A[2]];
          const ar = Math.hypot(e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0]) / 2;
          tris.push({ A, B, C, ar, acc: total }); total += ar;
        }
        const seed = Math.round(P('seed', t) || 1);
        let rs = seed * 2654435761 % 2147483647 / 2147483647;
        const rnd = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
        const pts = [];
        for (let i = 0; i < count; i++) {
          let r = rnd() * total, tri = tris[tris.length - 1];
          for (const t2 of tris) { if (r >= t2.acc && r < t2.acc + t2.ar) { tri = t2; break; } }
          const u = Math.sqrt(rnd()), v = rnd();
          const w0 = 1 - u, w1 = u * (1 - v), w2 = u * v;
          const P2 = [tri.A[0]*w0 + tri.B[0]*w1 + tri.C[0]*w2, tri.A[1]*w0 + tri.B[1]*w1 + tri.C[1]*w2, tri.A[2]*w0 + tri.B[2]*w1 + tri.C[2]*w2];
          const e1 = [tri.B[0]-tri.A[0], tri.B[1]-tri.A[1], tri.B[2]-tri.A[2]], e2 = [tri.C[0]-tri.A[0], tri.C[1]-tri.A[1], tri.C[2]-tri.A[2]];
          const n = [e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0]];
          const l = Math.hypot(...n) || 1;
          pts.push({ p: P2, n: [n[0]/l, n[1]/l, n[2]/l] });
        }
        out.points = { kind: 'points', pts };
        out.geo = out.points;
        break;
      }
      case 'field': {
        const f = makeField({
          type: node.params.fieldType,
          center: P('center', t), strength: P('strength', t), radius: P('radius', t),
          axis: P('axis', t), seed: P('seed', t), freq: P('freq', t),
        });
        out.field = f;
        fields.push(f);
        break;
      }
      case 'deform': {
        const g = getIn('geo');
        if (!g || g.kind !== 'mesh') { out.geo = g; break; }
        const fs = [];
        for (const pid of Object.keys(node.inputs)) {
          if (pid === 'geo') continue;
          const c = node.inputs[pid];
          const src = graph.nodes.find(n => n.id === c.node);
          if (src) { const v = resolve(src); if (v && v.field) fs.push(v.field); }
        }
        out.geo = { kind: 'mesh', mesh: deformMesh(g.mesh, [], fs, P('strength', t)) };
        break;
      }
      case 'emit': {
        const g = getIn('geo');
        out.emit = { kind: 'emitter', geo: g, rate: P('rate', t), life: P('life', t) };
        out.geo = out.emit;
        break;
      }
      case 'output': {
        out.geo = getIn('geo');
        break;
      }
    }
    stack.delete(node.id);
    memo.set(node.id, out);
    return out;
  }
  const outputs = new Map();
  for (const n of graph.nodes) {
    try { outputs.set(n.id, resolve(n)); } catch (e) { outputs.set(n.id, { error: e.message }); }
  }
  return { outputs, fields };
}
// small local matrix helpers (avoid circular imports)
function m4t(x, y, z) { return [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]; }
function m4s(x, y, z) { return [x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1]; }
function m4rx(a) { const c = Math.cos(a), s = Math.sin(a); return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; }
function m4ry(a) { const c = Math.cos(a), s = Math.sin(a); return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; }
function m4rz(a) { const c = Math.cos(a), s = Math.sin(a); return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; }
function mm(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3]; return o; }

// graph output geometry -> mesh for a geo3d layer
export function graphOutputMesh(graph, ctx) {
  const { outputs } = evalGraph(graph, ctx);
  const outNode = graph.nodes.find(n => n.type === 'output');
  if (!outNode) return null;
  const v = outputs.get(outNode.id);
  if (!v || !v.geo) return null;
  const g = v.geo;
  if (g.kind === 'mesh') return g.mesh;
  if (g.kind === 'paths') return extrudePaths(g.contours.map(c => ({ closed: true, pts: c.map(p => ({ p, si: [0, 0], so: [0, 0] })) })), ctx ? 50 : 50, 4, 1);
  return null;
}
// collect all field nodes from all graphs referenced in comp
export function collectFields(project, comp, t) {
  const fields = [];
  for (const layer of comp.layers) {
    if (layer.type === 'geo3d' && layer.content.source === 'node' && layer.content.graphId) {
      const g = project.graphs[layer.content.graphId];
      if (g) {
        const ctx = makeCtx(project, comp, layer, t);
        try { fields.push(...evalGraph(g, ctx).fields); } catch (e) { /* ignore */ }
      }
    }
  }
  return fields;
}
