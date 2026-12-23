// 工程文档：创建、索引、撤销、图层与节点图操作
import * as S from './schema.js';
import { M, D2R, R2D, clamp } from './math.js';
import { G, bump, keyVal, val, layerTime } from './anim.js';

export const hooks = { scene: null, changed: () => { }, project: () => { } };
const ids = new Map();
export const byId = id => ids.get(id);
export const compOf = l => l._c;
const nid = () => { const p = G.project; p.nid = (p.nid || 0) + 1; return p.nid.toString(36); };
export const newId = pre => pre + nid();
const clone = v => v && typeof v === 'object' ? structuredClone(v) : v;
const hide = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: false, configurable: true, writable: true });
export const mkProps = (defs, over = {}) => { const o = {}; for (const d of defs) o[d.key] = { v: clone(over[d.key] !== undefined ? over[d.key] : d.def) }; return o; };
export function mkItem(type, over = {}, name) { const d = S.itemDef(type); const it = { id: newId('i'), type, name: name || d.label, on: true, p: mkProps(d.params, over) }; if (d.pins) it.pins = []; return it; }

export function newProject() { G.project = { app: 'forge-motion', ver: 1, name: '未命名工程', nid: 0, comps: [], main: null }; ids.clear(); return G.project; }
export function mkComp(o = {}) {
  const c = { id: newId('c'), name: '合成 1', w: 1920, h: 1080, fps: 30, dur: 10, wa: [0, o.dur || 10], bg: [0.055, 0.058, 0.065], mb: { on: true, angle: 180, phase: -90, n: 16 }, layers: [], graph: { nodes: [], links: [], pos: {} }, markers: [], ...o };
  c.name = uniqName(c.name, G.project.comps); G.project.comps.push(c); hydrate(); return c;
}
export function uniqName(n, list) { if (!list.some(x => x.name === n)) return n; const m = n.match(/^(.*?)\s*(\d+)$/); let b = m ? m[1] : n, i = m ? +m[2] : 1; do { i++; } while (list.some(x => x.name === `${b} ${i}`)); return `${b} ${i}`; }
const LISTS = { content: '内容', masks: '蒙版', fx: '效果', emitters: '发射器', colliders: '碰撞体', forces: '力' };
export const listLabel = LISTS;
export function mkLayer(comp, type, o = {}) {
  const l = { id: newId('L'), type, name: o.name || S.TYPES[type].label, color: S.TYPES[type].color, visible: true, solo: false, locked: false, mb: false, threeD: ['camera', 'light', 'geo3d', 'particle'].includes(type), start: 0, in: 0, out: comp.dur, parent: null, blend: 'normal', matte: null };
  const cx = comp.w / 2, cy = comp.h / 2;
  if (type === 'camera') { const z = comp.w / (2 * Math.tan(39.6 * Math.PI / 360)); l.tr = mkProps(S.CAM_TR, { position: [cx, cy, -z] }); l.opt = mkProps(S.CAM, { target: [cx, cy, 0], focus: z }); }
  else if (type === 'light') { l.tr = mkProps(S.LIGHT_TR, { position: [cx - 500, cy - 600, -900] }); l.opt = mkProps(S.LIGHT, { target: [cx, cy, 0] }); }
  else if (type === 'audio') { l.opt = mkProps(S.AUD); l.notes = [[0, 60, .5, 1]]; }
  else l.tr = mkProps(S.TR, { position: type === 'adjust' || type === 'particle' ? [0, 0, 0] : [cx, cy, 0] });
  if (['shape', 'text', 'geo3d'].includes(type)) l.content = [];
  if (type === 'shape' || type === 'text') { l.style = mkProps(S.STYLE); l.mat = mkProps(S.MATP); }
  if (type === 'text') l.content.push(mkItem('text'));
  if (type === 'geo3d') l.mat = mkProps(S.MAT3);
  if (type === 'precomp') { l.src = o.src; l.collapse = false; l.remap = null; l.mat = mkProps(S.MATP); const s = byId(o.src); if (s) { l.tr.anchor.v = [s.w / 2, s.h / 2, 0]; l.out = Math.min(comp.dur, s.dur); } }
  if (type === 'particle') { l.opt = mkProps(S.PART); l.emitters = [mkItem('emitter', { position: [cx, cy, 0] })]; l.forces = [mkItem('gravity')]; l.colliders = []; }
  if (!['camera', 'light', 'audio'].includes(type)) { if (type !== 'particle' && type !== 'null') l.masks = []; l.fx = []; }
  Object.assign(l, o); l.name = uniqName(l.name, comp.layers);
  return l;
}
export function addLayer(comp, type, o = {}, at = 0) { const l = mkLayer(comp, type, o); comp.layers.splice(at, 0, l); hydrate(); return l; }

// ---------- 索引：给每个属性挂上定义、归属与稳定 id ----------
export function hydrate() {
  ids.clear(); const P = G.project;
  const reg = (obj, defs, pre, ctx) => { for (const d of defs) { let p = obj[d.key]; if (!p) p = obj[d.key] = { v: clone(d.def) }; const id = pre + '/' + d.key; const m = p._m || {}; hide(p, '_m', Object.assign(m, { id, def: d, ...ctx, c: new Map(), rev: 0 })); ids.set(id, p); } };
  const item = (it, ctx) => { const d = S.itemDef(it.type); if (!d) return; ids.set(it.id, it); hide(it, '_ctx', ctx); reg(it.p, d.params, it.id, { ...ctx, item: it }); it.pins?.forEach(q => item(q, { ...ctx, host: it })); };
  const graph = (g, c, group) => { for (const n of g.nodes) { hide(n, '_g', g); item(n, { comp: c, layer: null, node: n }); if (n.graph) graph(n.graph, c, n); } };
  for (const c of P.comps) {
    ids.set(c.id, c); c.graph ??= { nodes: [], links: [], pos: {} }; c.graph.pos ??= {}; c.markers ??= []; graph(c.graph, c);
    for (const l of c.layers) {
      ids.set(l.id, l); hide(l, '_c', c); const ctx = { comp: c, layer: l };
      if (l.tr) reg(l.tr, l.type === 'camera' ? S.CAM_TR : l.type === 'light' ? S.LIGHT_TR : S.TR, l.id + '/tr', ctx);
      const od = { camera: S.CAM, light: S.LIGHT, particle: S.PART, audio: S.AUD }[l.type]; if (od) reg(l.opt, od, l.id + '/opt', ctx);
      if (l.style) reg(l.style, S.STYLE, l.id + '/style', ctx); if (l.mat) reg(l.mat, l.type === 'geo3d' ? S.MAT3 : S.MATP, l.id + '/mat', ctx);
      if (l.remap) reg(l, [{ key: 'remap', label: '时间重映射', type: 'num', def: 0, unit: 's', step: .01 }], l.id, ctx);
      for (const k in LISTS) l[k]?.forEach(it => item(it, ctx));
    }
  }
  bump();
}
// ---------- 描述树（时间轴、属性面板、曲线共用） ----------
const pn = (p, l) => ({ id: p._m.id, kind: 'prop', label: p._m.def.label, prop: p, def: p._m.def, layer: l });
const defsOf = o => Object.values(o).filter(p => p?._m);
export function itemTree(it, l, list) { const kids = defsOf(it.p).filter(p => !p._m.def.when || p._m.def.when(it)).map(p => pn(p, l)); if (it.pins) kids.push(...it.pins.map(q => itemTree(q, l, 'pins'))); return { id: it.id, kind: 'item', label: it.name, item: it, layer: l, list, children: kids }; }
export function describe(l) {
  const g = (key, label, kids, x = {}) => ({ id: l.id + ':' + key, kind: 'group', label, layer: l, key, children: kids, ...x }); const out = [];
  const props = (o, f = () => true) => defsOf(o).filter(p => f(p._m.def) && (!p._m.def.when || p._m.def.when(l))).map(p => pn(p, l));
  if (l.remap) out.push(pn(l.remap, l));
  if (l.opt) out.push(g('opt', { camera: '摄像机选项', light: '灯光选项', particle: '粒子外观', audio: '音色' }[l.type], props(l.opt)));
  for (const k of ['content', 'emitters', 'forces', 'colliders']) if (l[k]) out.push(g(k, l.type === 'text' && k === 'content' ? '文字与内容' : LISTS[k], l[k].map(it => itemTree(it, l, k)), { list: k }));
  if (l.style) out.push(g('style', '填充与描边', props(l.style)));
  if (l.masks) out.push(g('masks', LISTS.masks, l.masks.map(it => itemTree(it, l, 'masks')), { list: 'masks' }));
  if (l.fx) out.push(g('fx', LISTS.fx, l.fx.map(it => itemTree(it, l, 'fx')), { list: 'fx' }));
  if (l.tr) out.push(g('tr', '变换', props(l.tr, d => !d.d3 || l.threeD)));
  if (l.mat && l.threeD) out.push(g('mat', '材质', props(l.mat)));
  return out;
}
export function eachProp(nodes, f) { for (const n of nodes) { if (n.kind === 'prop') f(n.prop, n); if (n.children) eachProp(n.children, f); } }
export function layerProps(l) { const a = []; eachProp(describe(l), p => a.push(p)); return a; }
export function allNodes(c) { const a = []; const w = g => g.nodes.forEach(n => { a.push(n); if (n.graph) w(n.graph); }); w(c.graph); return a; }
export function nodeProps(n) { return defsOf(n.p); }

// ---------- 撤销 ----------
export const H = { past: [], future: [], cur: null, saved: null };
const NAN = JSON.stringify;
export function resetHistory() { H.past = []; H.future = []; H.cur = NAN(G.project); H.saved = H.cur; }
export function commit(label = '编辑') { const j = NAN(G.project); if (j === H.cur) { return false; } H.past.push({ label, json: H.cur }); if (H.past.length > 200) H.past.shift(); H.cur = j; H.future = []; bump(); hooks.changed(label); return true; }
function restore(j) { G.project = JSON.parse(j); H.cur = j; hydrate(); hooks.project(); }
export function undo() { const e = H.past.pop(); if (!e) return null; H.future.push({ label: e.label, json: H.cur }); restore(e.json); return e.label; }
export function redo() { const e = H.future.pop(); if (!e) return null; H.past.push({ label: e.label, json: H.cur }); restore(e.json); return e.label; }
export function cancel() { if (H.cur && NAN(G.project) !== H.cur) restore(H.cur); }
export function load(json) { const p = typeof json === 'string' ? JSON.parse(json) : json; if (p.app !== 'forge-motion' || !Array.isArray(p.comps)) throw new Error('不是有效的工程文件'); G.project = p; hydrate(); resetHistory(); hooks.project(); }

// ---------- 复制（重新分配 id） ----------
export function reId(obj, map = new Map()) {
  const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) { o.forEach(walk); return; } if (typeof o.id === 'string' && !('v' in o && 'k' in o)) { const n = newId(o.id[0]); map.set(o.id, n); o.id = n; } for (const k in o) if (k !== 'v' && k !== 'k') walk(o[k]); };
  walk(obj); return map;
}
const remapStr = (o, map) => JSON.parse(JSON.stringify(o), (k, v) => typeof v === 'string' && map.has(v) ? map.get(v) : v);
export function cloneLayer(l) { const c = JSON.parse(JSON.stringify(l)); const map = reId(c); return [remapStr(c, map), map]; }
export function layerLinks(g, id) { return g.links.filter(k => k.to[0] === id || k.from[0] === id); }
export function duplicateLayers(comp, layers, to = comp) {
  const out = [], map = new Map(); const sorted = comp.layers.filter(l => layers.includes(l));
  for (const l of sorted) { const [c, m] = cloneLayer(l); m.forEach((v, k) => map.set(k, v)); out.push([l, c]); }
  for (const [l, c] of out) {
    if (map.has(c.parent)) c.parent = map.get(c.parent); if (c.matte && map.has(c.matte.layer)) c.matte.layer = map.get(c.matte.layer);
    c.name = uniqName(l.name, to.layers); const i = to === comp ? to.layers.indexOf(l) : to.layers.length; to.layers.splice(i < 0 ? 0 : i, 0, c);
    if (to === comp) for (const k of comp.graph.links.filter(k => k.to[0] === l.id)) comp.graph.links.push({ id: newId('k'), from: map.has(k.from[0]) ? [map.get(k.from[0]), k.from[1]] : [...k.from], to: [c.id, k.to[1].split(':').map(s => map.get(s) || s).join(':')] });
    const ps = comp.graph.pos[l.id]; if (ps) to.graph.pos[c.id] = [ps[0] + 30, ps[1] + 40];
  }
  hydrate(); return out.map(o => o[1]);
}
export function deleteLayers(comp, layers, t = 0) {
  const set = new Set(layers.map(l => l.id));
  for (const l of comp.layers) if (!set.has(l.id)) { if (set.has(l.parent)) { let p = l.parent; while (p && set.has(p)) p = byId(p)?.parent; setParent(l, p || null, t); } if (l.matte && set.has(l.matte.layer)) l.matte = null; }
  comp.layers = comp.layers.filter(l => !set.has(l.id)); comp.graph.links = comp.graph.links.filter(k => !set.has(k.from[0]) && !set.has(k.to[0])); for (const id of set) delete comp.graph.pos[id]; hydrate();
}
// ---------- 父级：保持画面 ----------
export function isAncestor(a, l) { let p = byId(l.parent), n = 0; while (p && n++ < 100) { if (p === a) return true; p = byId(p.parent); } return false; }
const linOf = (m, i) => [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]];
export function setParent(l, pid, t) {
  if (pid === l.id || (pid && isAncestor(l, byId(pid)))) return false; if ((l.parent || null) === (pid || null)) return false;
  const sc = hooks.scene, oldP = l.parent ? sc.layerMat(byId(l.parent), t) : M.id(), newP = pid ? sc.layerMat(byId(pid), t) : M.id();
  let D = M.mul(M.inv(newP), M.mul(oldP, l.pm || M.id())); // 新父空间 ← 旧父空间
  if (!l.threeD) { D = [D[0], D[1], 0, 0, D[4], D[5], 0, 0, 0, 0, 1, 0, D[12], D[13], 0, 1]; }
  l.parent = pid || null; delete l.pm; const c = l.tr;
  const X = linOf(D, 0), Y = linOf(D, 1), Z = linOf(D, 2), sx = Math.hypot(...X), sy = Math.hypot(...Y), sz = Math.hypot(...Z), uni = Math.abs(sx - sy) < 1e-6 * sx && (!l.threeD || Math.abs(sx - sz) < 1e-6 * sx), ortho = Math.abs(X[0] * Y[0] + X[1] * Y[1] + X[2] * Y[2]) < 1e-6 * sx * sy;
  const zrot = Math.abs(X[2]) + Math.abs(Y[2]) + Math.abs(Z[0]) + Math.abs(Z[1]) < 1e-7, ang = Math.atan2(X[1], X[0]) * R2D, noRot = Math.abs(ang) < 1e-7, det = X[0] * Y[1] - X[1] * Y[0];
  const has = p => p && (p.k || (p.x && !p.xo)), childFlat = !c.rotX || (!has(c.rotX) && !has(c.rotY) && !c.rotX.v && !c.rotY.v), childNoRot = !c.rotation || (!has(c.rotation) && !c.rotation.v && childFlat);
  const expr = ['position', 'rotation', 'scale'].some(k => c[k]?.x && !c[k].xo);
  if (!expr && det > 0 && zrot && ((uni && ortho && (childFlat || noRot)) || (ortho && childNoRot && noRot && c.scale))) {
    const mapP = v => M.pt(D, v), mapD = v => M.dir(D, v);
    const P = c.position; P.v = mapP(P.v); P.k?.forEach(k => { k.v = mapP(k.v); if (k.si) k.si = mapD(k.si); if (k.so) k.so = mapD(k.so); k.oe?.forEach(e => e[0] *= sx); k.ie?.forEach(e => e[0] *= sx); });
    if (l.type === 'camera' || l.type === 'light') { const T = l.opt.target; T.v = mapP(T.v); T.k?.forEach(k => { k.v = mapP(k.v); if (k.si) k.si = mapD(k.si); if (k.so) k.so = mapD(k.so); }); }
    if (c.rotation && !noRot) { c.rotation.v += ang; c.rotation.k?.forEach(k => k.v += ang); }
    if (c.scale) { const f = [sx, sy, l.threeD ? sz : 1], m = v => v.map((x, i) => x * f[i]); c.scale.v = m(c.scale.v); c.scale.k?.forEach(k => { k.v = m(k.v); k.oe?.forEach((e, i) => e[0] *= f[i] ?? 1); k.ie?.forEach((e, i) => e[0] *= f[i] ?? 1); }); }
  } else if (!M.isId(D)) l.pm = D; // 含斜切或复合旋转：保留残差矩阵
  bump(); return true;
}
// ---------- 节点图 ----------
export function graphAdd(g, type, x, y, over, name) { const n = mkItem(type, over, name); n.x = x; n.y = y; if (type === 'group') { n.graph = { nodes: [], links: [], pos: {} }; } g.nodes.push(n); hydrate(); return n; }
export function layerPorts(l) {
  const ins = [], outs = [];
  if (l.content) { ins.push({ k: 'geo', label: '几何', t: 'geo' }); outs.push({ k: 'geo', label: '最终几何', t: 'geo' }); }
  if (l.type === 'particle') { l.emitters.forEach(e => { ins.push({ k: `${e.id}:src`, label: e.name + ' · 几何', t: 'geo' }, { k: `${e.id}:mask`, label: e.name + ' · 权重', t: 'field' }); }); l.colliders.forEach(e => ins.push({ k: `${e.id}:src`, label: e.name + ' · 碰撞', t: 'geo' })); l.forces.filter(f => f.type === 'fforce').forEach(e => ins.push({ k: `${e.id}:field`, label: e.name, t: 'field' })); }
  l.content?.forEach(it => { for (const p of S.OPS[it.type].ins) if (p.k !== 'geo') ins.push({ k: `${it.id}:${p.k}`, label: `${it.name} · ${p.label}`, t: p.t, multi: p.multi }); });
  if (l.tr && l.type !== 'audio') { outs.push({ k: 'pos', label: '世界位置', t: 'vec' }); if (l.tr.rotation) outs.push({ k: 'rot', label: '旋转', t: 'num' }); }
  return { ins, outs };
}
export function nodePorts(n) {
  const d = S.OPS[n.type]; if (n.type === 'group') { const gi = n.graph.nodes.find(x => x.type === 'gIn'), go = n.graph.nodes.find(x => x.type === 'gOut'); return { ins: gi?.ports || [], outs: go?.ports || [] }; }
  if (n.type === 'gIn') return { ins: [], outs: n.ports || [] }; if (n.type === 'gOut') return { ins: n.ports || [], outs: [] };
  return { ins: d.ins, outs: d.outs, params: d.params.filter(p => S.paramPort(p)).map(p => ({ k: p.key, label: p.label, t: S.paramPort(p), param: true })) };
}
export function endPorts(c, g, id) { const l = c.layers.find(x => x.id === id); if (l) return layerPorts(l); const n = g.nodes.find(x => x.id === id); return n ? nodePorts(n) : { ins: [], outs: [] }; }
export const compatible = (a, b) => a === b || a === 'any' || b === 'any' || (['num', 'vec', 'color'].includes(a) && ['num', 'vec', 'color'].includes(b));
export function wouldCycle(g, from, to) { const seen = new Set(), st = [to]; while (st.length) { const n = st.pop(); if (n === from) return true; if (seen.has(n)) continue; seen.add(n); g.links.filter(k => k.from[0] === n).forEach(k => st.push(k.to[0])); } return false; }
export function connect(c, g, from, to) {
  const o = endPorts(c, g, from[0]).outs.find(p => p.k === from[1]), e = endPorts(c, g, to[0]), i = [...e.ins, ...(e.params || [])].find(p => p.k === to[1]);
  if (!o || !i) return '端口不存在'; if (!compatible(o.t, i.t)) return `类型不匹配：${S.PORT_NAME[o.t]} → ${S.PORT_NAME[i.t]}`; if (from[0] === to[0] || wouldCycle(g, from[0], to[0])) return '不能形成循环连线';
  if (g.links.some(k => k.from[0] === from[0] && k.from[1] === from[1] && k.to[0] === to[0] && k.to[1] === to[1])) return null;
  if (!i.multi) g.links = g.links.filter(k => !(k.to[0] === to[0] && k.to[1] === to[1])); g.links.push({ id: newId('k'), from: [...from], to: [...to] }); bump(); return null;
}
export function deleteNodes(g, nodes) { const s = new Set(nodes.map(n => n.id)); g.nodes = g.nodes.filter(n => !s.has(n.id)); g.links = g.links.filter(k => !s.has(k.from[0]) && !s.has(k.to[0])); hydrate(); }
export function cloneNodes(g, nodes, dx = 40, dy = 40) {
  const map = new Map(); const cs = nodes.map(n => { const c = JSON.parse(JSON.stringify(n)); reId(c, map); return c; }).map(c => remapStr(c, map)); cs.forEach(c => { c.x += dx; c.y += dy; }); g.nodes.push(...cs);
  for (const k of [...g.links]) if (map.has(k.to[0])) g.links.push({ id: newId('k'), from: [map.get(k.from[0]) || k.from[0], k.from[1]], to: [map.get(k.to[0]), k.to[1]] }); hydrate(); return cs;
}
export function groupNodes(c, g, nodes, name = '节点组') {
  const s = new Set(nodes.map(n => n.id)), cx = nodes.reduce((a, n) => a + n.x, 0) / nodes.length, cy = nodes.reduce((a, n) => a + n.y, 0) / nodes.length;
  const n = mkItem('group', {}, name); n.x = cx; n.y = cy; const inner = { nodes: [...nodes], links: [], pos: {} }; n.graph = inner;
  const gi = mkItem('gIn'), go = mkItem('gOut'); gi.ports = []; go.ports = []; gi.x = Math.min(...nodes.map(q => q.x)) - 240; gi.y = cy; go.x = Math.max(...nodes.map(q => q.x)) + 260; go.y = cy; inner.nodes.push(gi, go);
  const outer = []; const inKey = new Map(), outKey = new Map();
  for (const k of g.links) {
    const a = s.has(k.from[0]), b = s.has(k.to[0]);
    if (a && b) inner.links.push(k); else if (!a && !b) outer.push(k);
    else if (b) { const src = k.from.join('|'); let pk = inKey.get(src); const p = endPorts(c, g, k.to[0]), q = [...p.ins, ...(p.params || [])].find(x => x.k === k.to[1]); if (!pk) { pk = 'i' + (gi.ports.length + 1); inKey.set(src, pk); gi.ports.push({ k: pk, label: q?.label || '输入', t: q?.t || 'any' }); outer.push({ id: newId('k'), from: k.from, to: [n.id, pk] }); } inner.links.push({ id: newId('k'), from: [gi.id, pk], to: k.to }); }
    else { const src = k.from.join('|'); let pk = outKey.get(src); const q = endPorts(c, g, k.from[0]).outs.find(x => x.k === k.from[1]); if (!pk) { pk = 'o' + (go.ports.length + 1); outKey.set(src, pk); go.ports.push({ k: pk, label: q?.label || '输出', t: q?.t || 'any' }); inner.links.push({ id: newId('k'), from: k.from, to: [go.id, pk] }); } outer.push({ id: newId('k'), from: [n.id, pk], to: k.to }); }
  }
  g.nodes = g.nodes.filter(q => !s.has(q.id)); g.nodes.push(n); g.links = outer; hydrate(); return n;
}
export function ungroup(c, g, n) {
  const I = n.graph, gi = I.nodes.find(x => x.type === 'gIn'), go = I.nodes.find(x => x.type === 'gOut'); const inner = I.nodes.filter(x => x !== gi && x !== go), add = [];
  for (const k of I.links) { if (k.from[0] === gi?.id) { g.links.filter(q => q.to[0] === n.id && q.to[1] === k.from[1]).forEach(q => { if (k.to[0] !== go?.id) add.push({ id: newId('k'), from: q.from, to: k.to }); }); } else if (k.to[0] === go?.id) g.links.filter(q => q.from[0] === n.id && q.from[1] === k.to[1]).forEach(q => add.push({ id: newId('k'), from: k.from, to: q.to })); else add.push(k); }
  g.links = g.links.filter(k => k.from[0] !== n.id && k.to[0] !== n.id).concat(add); g.nodes = g.nodes.filter(x => x !== n).concat(inner); hydrate(); return inner;
}
// ---------- 预合成 ----------
export function usesComp(c, target) { return c === target || c.layers.some(l => l.type === 'precomp' && byId(l.src) && usesComp(byId(l.src), target)); }
export function precompose(comp, layers, name, t = 0) {
  const sel = comp.layers.filter(l => layers.includes(l)); if (!sel.length) return null; const set = new Set(sel.map(l => l.id)), at = comp.layers.indexOf(sel[0]);
  const nc = mkComp({ name: name || '预合成 1', w: comp.w, h: comp.h, fps: comp.fps, dur: comp.dur, wa: [...comp.wa], bg: [...comp.bg], mb: { ...comp.mb } });
  // 选中层依赖、但未被选中的父链与节点源：在新合成中保留隐藏副本；反向同理
  const need = new Set(), addDep = (l, inside) => { for (const d of deps(comp, l)) if (inside(d)) { if (!need.has(d)) { need.add(d); addDep(d, inside); } } };
  sel.forEach(l => addDep(l, d => !set.has(d.id))); const inCopies = [...need];
  need.clear(); comp.layers.filter(l => !set.has(l.id)).forEach(l => addDep(l, d => set.has(d.id))); const outCopies = [...need];
  const copyTo = (list, hidden) => { const map = new Map(), res = []; for (const l of list) { const c = JSON.parse(JSON.stringify(l)); reId(c, map); res.push(c); } return [res.map(c => { c = remapStr(c, map); c.visible = false; c.name = c.name; if (hidden) c.guide = true; return c; }), map]; };
  const [ci, mi] = copyTo(inCopies, true), [co, mo] = copyTo(outCopies, true);
  // 节点图：两边各保留完整一份，再清除不可达部分
  const g0 = JSON.stringify(comp.graph); const gm = new Map(); let g1 = JSON.parse(g0); reId({ nodes: g1.nodes, links: g1.links }, gm); g1 = remapStr(g1, new Map([...gm, ...mi])); nc.graph = g1; comp.graph = remapStr(JSON.parse(g0), mo);
  nc.layers = comp.layers.filter(l => set.has(l.id) || inCopies.includes(l)).map(l => { const i = inCopies.indexOf(l); return i >= 0 ? ci[i] : l; }); nc.layers = nc.layers.map(l => remapRefs(l, new Map([...mi, ...gm])));
  comp.layers = comp.layers.map(l => { const i = outCopies.indexOf(l); if (i >= 0) return co[i]; return set.has(l.id) ? null : remapRefs(l, mo); }).filter(Boolean);
  // 表达式跨合成引用
  const names = new Set(sel.map(l => l.name)), here = new Set(inCopies.map(l => l.name)), left = new Set(outCopies.map(l => l.name));
  const fix = (l, test, cn) => layerPropsRaw(l, p => { if (p.x) p.x = p.x.replace(/thisComp\s*\.\s*layer\(\s*(["'])(.+?)\1\s*\)/g, (s, q, n) => test(n) ? `comp("${cn}").layer("${n}")` : s); });
  nc.layers.forEach(l => fix(l, n => !names.has(n) && !here.has(n), comp.name)); comp.layers.forEach(l => fix(l, n => names.has(n) && !left.has(n), nc.name));
  hydrate(); pruneGraph(nc); pruneGraph(comp);
  const pl = mkLayer(comp, 'precomp', { name: nc.name, src: nc.id }); pl.name = uniqName(nc.name, comp.layers); pl.tr.position.v = [comp.w / 2, comp.h / 2, 0]; pl.out = comp.dur; pl.threeD = false;
  if (sel.some(l => l.threeD && !['camera', 'light', 'audio'].includes(l.type))) pl.collapse = true; const rest = sel.filter(l => l.type === 'camera' || l.type === 'light');
  comp.layers.splice(Math.min(at, comp.layers.length), 0, pl); void rest; hydrate(); return [nc, pl];
}
function layerPropsRaw(o, f) { if (!o || typeof o !== 'object') return; if (!Array.isArray(o) && 'v' in o && !('id' in o)) { f(o); return; } for (const k in o) layerPropsRaw(o[k], f); }
const remapRefs = (l, map) => { const s = remapStr({ ...l, _: 0 }, map); delete s._; return s; };
function deps(c, l) { // 该层依赖的其他图层
  const out = new Set(); if (l.parent) out.add(byId(l.parent)); if (l.matte) out.add(byId(l.matte.layer));
  const seen = new Set(), st = [l.id]; while (st.length) { const n = st.pop(); if (seen.has(n)) continue; seen.add(n); if (n !== l.id) { const q = c.layers.find(x => x.id === n); if (q) { out.add(q); continue; } } c.graph.links.filter(k => k.to[0] === n).forEach(k => st.push(k.from[0])); }
  out.delete(undefined); out.delete(l); return [...out];
}
export function pruneGraph(c) { // 只保留能到达某图层的节点，以及没有外部依赖的独立节点
  const has = id => c.layers.some(l => l.id === id) || c.graph.nodes.some(n => n.id === id); c.graph.links = c.graph.links.filter(k => has(k.from[0]) && has(k.to[0]));
  const keep = new Set(c.layers.map(l => l.id)), st = [...keep]; while (st.length) { const n = st.pop(); c.graph.links.filter(k => k.to[0] === n).forEach(k => { if (!keep.has(k.from[0])) { keep.add(k.from[0]); st.push(k.from[0]); } }); }
  c.graph.nodes = c.graph.nodes.filter(n => keep.has(n.id)); c.graph.links = c.graph.links.filter(k => keep.has(k.from[0]) && keep.has(k.to[0])); for (const id in c.graph.pos) if (!keep.has(id)) delete c.graph.pos[id]; hydrate();
}
export function removeComp(c) { const P = G.project; if (P.comps.length < 2) return false; P.comps = P.comps.filter(x => x !== c); P.comps.forEach(x => { x.layers = x.layers.filter(l => l.src !== c.id); }); if (P.main === c.id) P.main = P.comps[0].id; hydrate(); return true; }
export const compDur = c => c.dur; export { clamp, D2R, val, keyVal, layerTime };
