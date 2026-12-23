// 场景求值：图层矩阵、内容栈、节点图、摄像机、灯光、合成条目
import { M, V, LRU, D2R, clamp } from './math.js';
import { G, val, isAnim } from './anim.js';
import * as model from './model.js';
import { OPS, paramPort } from './schema.js';
import { EVAL, mergeGeo, bounds3, asShapes } from '../geo/ops.js';
import { EMPTY, boundsOf, mkGeo } from '../geo/path.js';
const memo = new LRU(260), oid = new WeakMap(); let oc = 1; const objId = o => { if (!o || typeof o !== 'object') return String(o); let i = oid.get(o); if (!i) oid.set(o, i = oc++); return '#' + i; };
export const clearMemo = () => memo.clear();
// ---------- 每版本缓存 ----------
let cRev = -1, mats = new Map(), nodes = new Map(), animC = new Map(), graphIx = new Map();
const fresh = () => { if (cRev !== G.rev || mats.size > 6000 || nodes.size > 6000) { cRev = G.rev; mats = new Map(); nodes = new Map(); animC = new Map(); graphIx = new Map(); } };
const tk = t => Math.round(t * 1e7);

// ---------- 变换 ----------
export function localMat(l, t) {
  const c = l.tr; if (!c) return M.id(); const pos = val(c.position, t);
  if (l.type === 'light') return M.T(pos[0], pos[1], pos[2]);
  if (l.type === 'camera') { const v = M.look(pos, val(l.opt.target, t), val(c.rotation, t)); return M.inv(v); }
  const an = val(c.anchor, t), s = val(c.scale, t), r = val(c.rotation, t);
  let m = l.threeD ? M.trs(pos, val(c.rotX, t), val(c.rotY, t), r, [s[0] / 100, s[1] / 100, s[2] / 100], an) : M.trs([pos[0], pos[1], 0], 0, 0, r, [s[0] / 100, s[1] / 100, 1], [an[0], an[1], 0]);
  return m;
}
export function parentMat(l, t) { let m = M.id(); if (l.parent) { const p = model.byId(l.parent); if (p) m = layerMat(p, t); } return l.pm ? M.mul(m, l.pm) : m; }
export function layerMat(l, t) {
  fresh(); const k = l.id + '@' + tk(t); let m = mats.get(k); if (m && !G.rec) return m;
  mats.set(k, M.id()); const loc = localMat(l, t); m = l.parent || l.pm ? M.mul(parentMat(l, t), loc) : loc; mats.set(k, m); return m;
}
// ---------- 节点图 ----------
function gindex(comp) { fresh(); let x = graphIx.get(comp.id); if (x) return x; x = { inn: new Map(), out: new Map(), graph: new Map(), owner: new Map(), disp: new Map() }; const walk = (g, owner) => { x.owner.set(g, owner); for (const n of g.nodes) { x.graph.set(n.id, g); if (n.graph) walk(n.graph, n); } for (const k of g.links) { const a = k.to[0] + '|' + k.to[1]; if (!x.inn.has(a)) x.inn.set(a, []); x.inn.get(a).push(k.from); if (!x.out.has(k.from[0])) x.out.set(k.from[0], []); x.out.get(k.from[0]).push(k.to); } }; walk(comp.graph, null); graphIx.set(comp.id, x); return x; }
export function displayLayer(comp, id) { // 某节点几何最终显示在哪个图层
  const x = gindex(comp); if (x.disp.has(id)) return x.disp.get(id); const seen = new Set(), q = [id]; let r = null; while (q.length) { const n = q.shift(); if (seen.has(n)) continue; seen.add(n); const l = comp.layers.find(a => a.id === n); if (l) { if (l.content) { r = l; break; } continue; } const node = model.byId(n); if (node?.type === 'gOut') { const o = x.owner.get(x.graph.get(n)); if (o) q.push(o.id); continue; } if (node?.type === 'group') { const gi = node.graph.nodes.find(a => a.type === 'gIn'); if (gi) q.push(gi.id); } (x.out.get(n) || []).forEach(k => q.push(k[0])); } x.disp.set(id, r); return r;
}
const conv = (v, type, def) => { if (v == null) return v; if (type === 'num') return Array.isArray(v) ? v[0] : +v; const n = def.type === 'vec2' ? 2 : 3; if (!Array.isArray(v)) v = [v, v, v]; return Array.from({ length: n }, (_, i) => v[i] ?? (def.def?.[i] || 0)); };
export function evalParams(comp, node, t, x) { const p = {}; const d = OPS[node.type].params; for (const q of d) { const pt = x && paramPort(q); const src = pt && x.inn.get(node.id + '|' + q.key); let v; if (src) v = conv(portOut(comp, src[0], t), pt, q); p[q.key] = v ?? val(node.p[q.key], t); } return p; }
export function portOut(comp, from, t) { return nodeOut(comp, from[0], t)?.[from[1]]; }
function inputs(comp, id, list, t, x, pre = '') { const o = {}; for (const i of list) { const s = x.inn.get(id + '|' + pre + i.k); if (!s) continue; if (i.multi) o[i.k] = s.map(f => portOut(comp, f, t)).filter(Boolean); else o[i.k] = portOut(comp, s[0], t); if (i.multi && !o[i.k].length) delete o[i.k]; } return o; }
const sigIn = v => !v ? '' : Array.isArray(v) ? '[' + v.map(sigIn).join() + ']' : v.field ? v.sig : v.id ? 'g' + v.id : JSON.stringify(v);
function runOp(it, p, ins, ctx) {
  const d = OPS[it.type]; let k = it.id + it.type; for (const q in p) { const v = p[q]; k += '|' + (v && typeof v === 'object' ? (typeof v[0] === 'number' ? v.join() : objId(v)) : v); } for (const q in ins) k += '|' + q + sigIn(ins[q]); const useF = Object.values(ins).some(v => v?.field); if (useF) k += '|W' + ctx.world().map(v => +v.toFixed(5)).join(); if (it.type === 'vTime' || it.type === 'vWave') k += '|t' + tk(ctx.t); if (ctx.stack) k += 's';
  let pins; if (it.pins) { pins = it.pins.filter(q => q.on).map(q => { const a = {}; for (const z in q.p) a[z] = val(q.p[z], ctx.t); return { rest: a.rest, pos: a.position, adv: a.kind === 'adv', rot: a.rot, scale: a.scale, r: a.r }; }); k += JSON.stringify(pins); }
  let r = memo.get(k); if (r !== undefined) return r; const c = { t: ctx.t, stack: ctx.stack, pins, world: useF ? ctx.world() : null, flatBase: 0 };
  try { r = EVAL[it.type] ? EVAL[it.type](p, ins, c) : ins.geo || EMPTY; } catch (e) { console.error('节点求值失败', it.name, e); r = ins.geo || EMPTY; } if (!r) r = EMPTY; if (!r.loading) memo.set(k, r); return r;
}
const visiting = new Set();
export function nodeOut(comp, id, t) {
  fresh(); const key = id + '@' + tk(t); if (!G.rec) { const c = nodes.get(key); if (c) return c; } if (visiting.has(id)) return {}; visiting.add(id); let r;
  try {
    const l = comp.layers.find(a => a.id === id); if (l) { const m = () => layerMat(l, t); r = { get geo() { return layerGeo(l, t); }, get pos() { return M.pt(m(), l.tr.anchor ? val(l.tr.anchor, t) : [0, 0, 0]); }, get rot() { return l.tr.rotation ? val(l.tr.rotation, t) : 0; } }; }
    else {
      const n = model.byId(id), x = gindex(comp); if (!n || !n.type) r = {};
      else if (n.type === 'group') { const go = n.graph.nodes.find(a => a.type === 'gOut'); r = {}; if (go) for (const p of go.ports || []) { const s = x.inn.get(go.id + '|' + p.k); if (s) r[p.k] = portOut(comp, s[0], t); } }
      else if (n.type === 'gIn') { const own = x.owner.get(x.graph.get(id)); r = {}; if (own) for (const p of n.ports || []) { const s = x.inn.get(own.id + '|' + p.k); if (s) r[p.k] = portOut(comp, s[0], t); } }
      else { const d = OPS[n.type], ins = inputs(comp, id, d.ins, t, x); if (!n.on && d.ins[0]) r = { [d.outs[0]?.k]: ins[d.ins[0].k] }; else { const p = evalParams(comp, n, t, x); if (d.ins.some(i => i.k === 'geo') && !ins.geo && !d.ins.find(i => i.k === 'geo').multi) ins.geo = EMPTY; const o = runOp(n, p, ins, { t, world: () => { const L = displayLayer(comp, id); return L ? layerMat(L, t) : M.id(); } }); r = o.shapes || o.mesh || o.pts ? { [d.outs[0].k]: o } : o; if (r !== o) for (const q of d.outs.slice(1)) r[q.k] = o[q.k]; } }
    }
  } finally { visiting.delete(id); } nodes.set(key, r); return r;
}
// ---------- 图层几何（内容栈） ----------
export function layerGeo(l, t, upto = Infinity) {
  if (!l.content) return EMPTY; fresh(); const key = 'G' + l.id + '@' + tk(t) + (upto < Infinity ? '#' + upto : ''); if (!G.rec) { const c = nodes.get(key); if (c) return c; } if (visiting.has(key)) return EMPTY; visiting.add(key); let cur = EMPTY;
  try { const c = l._c, x = gindex(c), s = x.inn.get(l.id + '|geo'); if (s) cur = portOut(c, s[0], t) || EMPTY; const ctx = { t, stack: true, world: () => layerMat(l, t) };
    l.content.forEach((it, i) => { if (!it.on || i >= upto) return; const d = OPS[it.type], p = {}; for (const q of d.params) p[q.key] = val(it.p[q.key], t); const ins = inputs(c, l.id, d.ins.filter(k => k.k !== 'geo'), t, x, it.id + ':'); if (d.src) { const o = runOp(it, p, ins, ctx); cur = cur === EMPTY || !hasGeo(cur) ? o : memoMerge(cur, o); } else { ins.geo = cur; cur = runOp(it, p, ins, ctx); } });
  } finally { visiting.delete(key); } nodes.set(key, cur); return cur;
}
const hasGeo = g => g.mesh || g.pts || g.shapes?.length; const memoMerge = (a, b) => { const k = 'mg' + a.id + ',' + b.id; let r = memo.get(k); if (!r) { r = mergeGeo([a, b]); if (!b.loading) memo.set(k, r); } return r; };
// 端口取几何 + 所在世界矩阵（发射、碰撞用）
export function linkedGeo(l, port, t) { const c = l._c, s = gindex(c).inn.get(l.id + '|' + port); if (!s) return null; const f = s[0], src = c.layers.find(a => a.id === f[0]); const g = portOut(c, f, t); if (!g) return null; const L = src || displayLayer(c, f[0]); return { geo: g, mat: L ? layerMat(L, t) : M.id(), layer: L }; }
export function linkedField(l, port, t) { const c = l._c, s = gindex(c).inn.get(l.id + '|' + port); return s ? portOut(c, s[0], t) : null; }
export const linksInto = (comp, id, port) => gindex(comp).inn.get(id + '|' + port);

// ---------- 摄像机与灯光 ----------
export function defaultCam(c) { const z = c.w / (2 * Math.tan(39.6 * Math.PI / 360)); return mkCam(c, [c.w / 2, c.h / 2, -z], [c.w / 2, c.h / 2, 0], 0, 39.6, { dof: false }); }
export function mkCam(c, pos, target, roll, fov, o = {}) { const view = M.look(pos, target, roll); return { pos, target, view, f: c.w / 2 / Math.tan(fov * D2R / 2), fov, cx: c.w / 2, cy: c.h / 2, w: c.w, h: c.h, dof: false, focus: 1000, aperture: 0, ...o }; }
export function camLayer(c, t) { return c.layers.find(l => l.type === 'camera' && l.visible && t >= l.in - 1e-6 && t < l.out - 1e-6); }
export function cameraOf(l, t) { const c = l._c, P = parentMat(l, t), pos = M.pt(P, val(l.tr.position, t)), tg = M.pt(P, val(l.opt.target, t)); return mkCam(c, pos, tg, val(l.tr.rotation, t), val(l.opt.fov, t), { dof: val(l.opt.dof, t), focus: val(l.opt.focus, t), aperture: val(l.opt.aperture, t), layer: l }); }
export function cameraAt(c, t) { const l = camLayer(c, t); return l ? cameraOf(l, t) : defaultCam(c); }
export function project(cam, p) { const v = M.pt(cam.view, p); const z = v[2]; if (cam.ortho) return [cam.cx + v[0] * cam.f / cam.oz, cam.cy + v[1] * cam.f / cam.oz, 1000]; return [cam.cx + v[0] * cam.f / (Math.abs(z) < 1e-6 ? 1e-6 : z), cam.cy + v[1] * cam.f / (Math.abs(z) < 1e-6 ? 1e-6 : z), z]; }
export function ray(cam, x, y) { const I = cam.inv ??= M.inv(cam.view), d = V.norm(M.dir(I, [(x - cam.cx) / cam.f, (y - cam.cy) / cam.f, 1])); return { o: cam.ortho ? M.pt(I, [(x - cam.cx) / cam.f * cam.oz, (y - cam.cy) / cam.f * cam.oz, 0]) : cam.pos, d: cam.ortho ? V.norm(M.dir(I, [0, 0, 1])) : d }; }
export function lightsAt(c, t, pre) { return c.layers.filter(l => l.type === 'light' && l.visible && t >= l.in - 1e-6 && t < l.out).map(l => { const o = {}; for (const k in l.opt) o[k] = val(l.opt[k], t); let P = parentMat(l, t); if (pre) P = M.mul(pre, P); o.pos = M.pt(P, val(l.tr.position, t)); o.target = M.pt(P, o.target); o.layer = l; return o; }); }

// ---------- 激活、时间、动画判断 ----------
export function isActive(l, t) { if (!(t >= l.in - 1e-6 && t < l.out - 1e-6)) return false; return true; }
export function isShown(l, t) { if (!l.visible || !isActive(l, t)) return false; const c = l._c; return !c.layers.some(x => x.solo) || l.solo || l.type === 'camera' || l.type === 'light'; }
export function srcTime(l, t) { const s = model.byId(l.src); if (l.remap) return clamp(val(l.remap, t), 0, (s?.dur || 1) - 5e-4); return t - l.start; }
export function animated(l, keys = ['content', 'style', 'masks', 'fx', 'mat', 'opt', 'tr']) { fresh(); const k = l.id + keys.join(); let r = animC.get(k); if (r !== undefined) return r; r = false; const walk = o => { if (r || !o || typeof o !== 'object') return; if (o._m) { if (isAnim(o)) r = true; return; } for (const q in o) if (typeof o[q] === 'object') walk(o[q]); }; keys.forEach(q => walk(l[q])); if (!r && keys.includes('content') && l.content) { const st = [...gindex(l._c).inn.keys()].filter(q => q.startsWith(l.id + '|')).flatMap(q => gindex(l._c).inn.get(q).map(f => f[0])), seen = new Set(); while (st.length && !r) { const id = st.pop(); if (seen.has(id)) continue; seen.add(id); const n = model.byId(id); if (!n) continue; if (n.tr) { if (animated(n)) r = true; } else { if (n.type === 'vTime' || n.type === 'vWave') r = true; walk(n.p); n.pins?.forEach(q => walk(q.p)); if (n.graph) n.graph.nodes.forEach(q => st.push(q.id)); for (const [q, fs] of gindex(l._c).inn) if (q.startsWith(id + '|')) fs.forEach(f => st.push(f[0])); } } }
  if (!r && keys.includes('content')) l.content?.forEach(it => it.pins?.forEach(q => walk(q.p))); if (!r && l.parent && keys.includes('tr')) r = animated(model.byId(l.parent), ['tr', ...(model.byId(l.parent).type === 'camera' ? ['opt'] : [])]); if (!r && l.type === 'precomp' && keys.includes('content')) { const s = model.byId(l.src); r = !!l.remap || !!s?.layers.some(q => q.type === 'particle' || animated(q)); } animC.set(k, r); return r; }
// ---------- 条目（折叠变换的预合成就地展开） ----------
export function entries(c, t, o = {}, out = []) {
  const { pre = null, op = 1, path = '', mb = true, depth = 0 } = o; if (depth > 12) return out;
  for (let i = c.layers.length - 1; i >= 0; i--) { const l = c.layers[i]; if (!isShown(l, t) || ['camera', 'light', 'null', 'audio'].includes(l.type)) continue;
    if (l.type === 'precomp' && l.collapse && !l.matte) { const s = model.byId(l.src); if (!s) continue; const m = layerMat(l, t), P = pre ? M.mul(pre, m) : m, st = srcTime(l, t); if (st < -1e-6 || st >= s.dur) continue; entries(s, st, { pre: P, op: op * val(l.tr.opacity, t) / 100, path: path + l.id + '/', mb, depth: depth + 1, preF: dt => { const q = layerMat(l, t + dt); return o.preF ? M.mul(o.preF(dt), q) : q; } }, out); continue; }
    out.push({ l, c, t, pre, preF: o.preF, op: op * (l.tr?.opacity ? clamp(val(l.tr.opacity, t) / 100) : 1), key: path + l.id, d3: l.threeD || (!!pre && !is2D(pre)) }); }
  return out;
}
const is2D = m => Math.abs(m[2]) + Math.abs(m[6]) + Math.abs(m[14]) < 1e-9;
export const entryMat = (e, t = e.t) => { const m = layerMat(e.l, t); return e.pre ? M.mul(t === e.t ? e.pre : e.preF(t - e.t), m) : m; };
// ---------- 边界 ----------
export function layerBounds(l, t, geoOnly) { // 局部 2D 边界 [x0,y0,x1,y1]
  if (l.type === 'precomp') { const s = model.byId(l.src); return s ? [0, 0, s.w, s.h] : [0, 0, 100, 100]; } if (l.type === 'adjust') return [0, 0, l._c.w, l._c.h]; if (l.type === 'null') return [-50, -50, 50, 50]; if (!l.content) return [0, 0, 0, 0];
  const g = layerGeo(l, t); let b; if (g.mesh || g.pts) { const q = bounds3(g); b = [q[0], q[1], q[3], q[4]]; } else { b = boundsOf(g.shapes); if (b[0] > b[2]) b = [0, 0, 0, 0]; } if (l.style && !geoOnly && val(l.style.strokeOn, t)) { const w = val(l.style.strokeW, t) / 2; b = [b[0] - w, b[1] - w, b[2] + w, b[3] + w]; } return b;
}
export function layerBounds3(l, t) { if (l.type === 'geo3d') return bounds3(layerGeo(l, t)); const b = layerBounds(l, t); return [b[0], b[1], 0, b[2], b[3], 0]; }
export { asShapes, bounds3, mkGeo };
model.hooks.scene = { layerMat, layerBounds, localMat, portOut };
