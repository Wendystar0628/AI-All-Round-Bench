// 表达式引擎：acorn 解析 → 向量运算重载 → 沙箱求值；依赖循环检测与错误回退
import { acorn } from '../../lib/vendor.js';
import { clamp, hashStr, noise1, noise3, rnd, M, V, D2R, R2D, smooth } from './math.js';
import { G, keyVal, val, dims, layerTime, segSlope } from './anim.js';
import * as model from './model.js';
import { OPS } from './schema.js';

const cache = new Map();
export class ExprError extends Error { constructor(m, pos) { super(m); this.pos = pos; } }

// ---------- 编译 ----------
function zhSyntax(m) {
  m = m.replace(/\s*\(\d+:\d+\)$/, '');
  if (/Unexpected token/.test(m)) return '语法错误：出现了意外的符号'; if (/Unterminated string/.test(m)) return '语法错误：字符串没有结束引号';
  if (/Unterminated/.test(m)) return '语法错误：内容没有正常结束'; return '语法错误：' + m;
}
function compile(src) {
  let c = cache.get(src); if (c) { if (c.error) throw c.error; return c; }
  try {
    let ast; try { ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: 'script', allowReturnOutsideFunction: true }); }
    catch (e) { throw new ExprError(zhSyntax(e.message) + (e.loc ? `（第 ${e.loc.line} 行第 ${e.loc.column + 1} 列）` : ''), e.pos); }
    if (!ast.body.length) throw new ExprError('表达式为空');
    const code = gen(ast, src);
    c = { fn: new Function('__s', `with(__s){${code}\n}`) };
  } catch (e) { c = { error: e instanceof ExprError ? e : new ExprError('语法错误：' + e.message) }; }
  if (cache.size > 800) cache.clear(); cache.set(src, c); if (c.error) throw c.error; return c;
}
const OP = new Set(['+', '-', '*', '/', '%', '==', '===', '!=', '!==', '<', '>', '<=', '>=']);
// 由 AST 递归输出源码；未特别处理的节点拼接原文与子节点
function gen(ast, src) {
  const kids = n => { const a = []; for (const k in n) { if (k === 'type' || k === 'start' || k === 'end') continue; const v = n[k]; if (Array.isArray(v)) { for (const x of v) if (x && x.type) a.push(x); } else if (v && v.type) a.push(v); } return a.sort((x, y) => x.start - y.start); };
  const raw = (n, over) => { let o = '', p = n.start; const seen = []; for (const k of kids(n)) { if (k.start < p) continue; o += src.slice(p, k.start) + (over?.get(k) ?? g(k)); p = k.end; seen.push(k); } return o + src.slice(p, n.end); };
  const g = n => {
    switch (n.type) {
      case 'BinaryExpression': if (OP.has(n.operator)) return `__op(${JSON.stringify(n.operator)},${g(n.left)},${g(n.right)})`; return raw(n);
      case 'UnaryExpression': if (n.operator === '-') return `__neg(${g(n.argument)})`; if (n.operator === '!') return `!__t(${g(n.argument)})`; return raw(n);
      case 'AssignmentExpression': if (/^[+\-*/%]=$/.test(n.operator) && n.left.type === 'Identifier') return `${n.left.name}=__op(${JSON.stringify(n.operator[0])},${n.left.name},${g(n.right)})`; return raw(n);
      case 'LogicalExpression': return `(__t(${g(n.left)})${n.operator}${g(n.right)})`;
      case 'ConditionalExpression': return `(__t(${g(n.test)})?${g(n.consequent)}:${g(n.alternate)})`;
      case 'IfStatement': return `if(__t(${g(n.test)})) ${g(n.consequent)}${n.alternate ? ' else ' + g(n.alternate) : ''}`;
      case 'WhileStatement': case 'DoWhileStatement': case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': { const m = new Map(); m.set(n.body, `{__lim();${g(n.body)}}`); return raw(n, m); }
      case 'Property': if (n.shorthand) return src.slice(n.start, n.end); return raw(n);
      case 'TemplateLiteral': return src.slice(n.start, n.end);
      case 'ImportExpression': throw new ExprError('表达式中不能使用 import');
      default: return raw(n);
    }
  };
  const last = s => {
    if (!s) return '';
    if (s.type === 'ExpressionStatement') return `return (${g(s.expression)});`;
    if (s.type === 'BlockStatement') return '{' + stm(s.body) + '}';
    if (s.type === 'IfStatement') return `if(__t(${g(s.test)})) ${last(s.consequent)}${s.alternate ? ' else ' + last(s.alternate) : ''}`;
    return g(s);
  };
  const stm = b => { let e = b.length - 1; while (e > 0 && b[e].type === 'EmptyStatement') e--; return b.map((s, i) => i === e ? last(s) : g(s)).join('\n'); };
  return stm(ast.body);
}
// ---------- 向量运算 ----------
export const un = x => x && typeof x === 'object' ? (x.__ref ? x.value : x instanceof Number || x instanceof String ? x.valueOf() : x) : x;
const isV = Array.isArray;
export function vop(o, a, b) {
  a = un(a); b = un(b);
  if (isV(a) || isV(b)) {
    if (o === '+' || o === '-') { if (typeof a === 'string' || typeof b === 'string') return a + b; const A = isV(a) ? a : [a], B = isV(b) ? b : [b], n = Math.max(A.length, B.length); return Array.from({ length: n }, (_, i) => o === '+' ? (A[i] || 0) + (B[i] || 0) : (A[i] || 0) - (B[i] || 0)); }
    if (o === '*') { if (isV(a) && isV(b)) return a.map((x, i) => x * (b[i] ?? 1)); return isV(a) ? a.map(x => x * b) : b.map(x => x * a); }
    if (o === '/') { if (isV(a) && !isV(b)) return a.map(x => x / b); if (isV(a)) return a.map((x, i) => x / (b[i] ?? 1)); }
    if (o === '%') return isV(a) ? a.map(x => x % un(b)) : NaN;
  }
  switch (o) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b; case '%': return a % b; case '==': case '===': return a === b || (o === '==' && a == b); case '!=': case '!==': return o === '!=' ? a != b : a !== b; case '<': return a < b; case '>': return a > b; case '<=': return a <= b; case '>=': return a >= b; }
}
// ---------- 循环检测 ----------
const stack = [];
export function pathName(p) { const m = p._m; return (m.layer ? m.layer.name + ' › ' : '') + (m.item ? m.item.name + ' › ' : '') + m.def.label; }

export function runExpr(p, t) {
  const m = p._m, id = m.id;
  if (G.cyc.has(id)) return keyVal(p, t);
  const at = stack.findIndex(s => s === p);
  if (at >= 0) { const mem = stack.slice(at), msg = '循环引用：' + [...mem, p].map(pathName).join(' → '); for (const q of mem) { G.cyc.add(q._m.id); G.errors.set(q._m.id, msg); } return keyVal(p, t); }
  if (stack.length > 60) { G.errors.set(id, '引用层级过深'); return keyVal(p, t); }
  stack.push(p); let r;
  try { const c = compile(p.x); r = norm(p, c.fn.call(undefined, makeScope(p, t)), t); if (G.cyc.has(id)) r = keyVal(p, t); else if (G.errors.has(id) && !G.cyc.has(id)) G.errors.delete(id); }
  catch (e) { let ms = e.message; if (e instanceof RangeError) ms = '调用层级过深'; if (e instanceof TypeError && !(e instanceof ExprError)) ms = '类型错误：' + ms.replace(/Cannot read properties of (undefined|null) \(reading '(.+)'\)/, '无法读取空值的 “$2”').replace(/(.+) is not a function/, '“$1” 不是函数'); if (!G.cyc.has(id)) G.errors.set(id, ms); r = keyVal(p, t); }
  finally { stack.pop(); }
  return r;
}
function norm(p, r, t) {
  r = un(r); const ty = p._m.def.type;
  if (r === undefined || r === null) throw new ExprError('表达式没有得到结果');
  if (ty === 'num') { if (isV(r)) throw new ExprError(`结果应为 1 个数值，得到 ${r.length} 维向量`); if (typeof r === 'boolean') r = +r; r = Number(r); if (!isFinite(r)) throw new ExprError('结果不是有限数值'); return r; }
  if (ty === 'vec2' || ty === 'vec3' || ty === 'color') { const n = ty === 'vec2' ? 2 : 3; if (!isV(r)) throw new ExprError(`结果应为 ${n} 维向量，得到单个数值`); const b = keyVal(p, t); r = Array.from({ length: n }, (_, i) => Number(un(r[i] ?? b[i]))); if (r.some(x => !isFinite(x))) throw new ExprError('向量分量不是有限数值'); return r; }
  if (ty === 'bool') return !!r; if (ty === 'text' || ty === 'str') return String(r); return r;
}
// ---------- 属性引用 ----------
export function propRef(p, t, self) {
  if (!p) throw new ExprError('引用的属性不存在');
  const n = dims(p), get = tt => (self ? keyVal : val)(p, tt), vec = Array.isArray(p.v) && p._m.def.type !== 'path';
  const api = {
    __ref: true, get value() { return get(t); }, valueAtTime: tt => get(+un(tt)), 
    velocityAtTime: tt => { tt = +un(tt); const h = 1 / 240, a = get(tt - h), b = get(tt + h); return isV(a) ? a.map((x, i) => (b[i] - x) / (2 * h)) : (b - a) / (2 * h); },
    speedAtTime: tt => { const v = api.velocityAtTime(tt); return isV(v) ? Math.hypot(...v) : Math.abs(v); }, get velocity() { return api.velocityAtTime(t); }, get speed() { return api.speedAtTime(t); },
    get numKeys() { return p.k?.length || 0; }, key: i => { const k = p.k?.[un(i) - 1]; if (!k) throw new ExprError(`没有第 ${un(i)} 个关键帧`); return { time: k.t + (p._m.layer?.start || 0), value: k.v, index: un(i) }; },
    nearestKey: tt => { if (!p.k?.length) throw new ExprError('属性没有关键帧'); const l = layerTime(p, +un(tt)); let b = 0; p.k.forEach((k, i) => { if (Math.abs(k.t - l) < Math.abs(p.k[b].t - l)) b = i; }); return api.key(b + 1); },
    loopOut: (a, b) => loop(p, t, a, b, false), loopIn: (a, b) => loop(p, t, a, b, true), wiggle: (f, a, o, m, tt) => wig(p, t, get, f, a, o, m, tt), smooth: (w = .2, s = 5, tt = t) => smoothV(get, w, s, tt), name: p._m.def.label,
    toString() { return String(get(t)); }, valueOf() { return get(t); },
  };
  return new Proxy(vec ? [] : {}, {
    get(_, k) {
      if (k === Symbol.toPrimitive) return h => { const v = get(t); return isV(v) ? String(v) : h === 'string' ? String(v) : v; };
      if (vec && typeof k === 'string' && /^\d+$/.test(k)) return get(t)[+k]; if (vec && k === 'length') return n;
      if (k in api) return api[k]; if (vec) { const v = get(t); const f = v[k]; return typeof f === 'function' ? f.bind(v) : f; }
      const v = get(t); if (v != null && v[k] !== undefined) return typeof v[k] === 'function' ? v[k].bind(v) : v[k]; return undefined;
    }, has: (_, k) => k in api || (vec && /^\d+$/.test(String(k)) && +k < n), ownKeys: () => vec ? ['length'] : [],
  });
}
function smoothV(get, w, s, t) { w = un(w); s = Math.max(1, Math.round(un(s))); t = un(t); let a = null, i; for (i = 0; i < s; i++) { const v = get(t - w / 2 + (s > 1 ? i / (s - 1) : .5) * w); a = a === null ? v : vop('+', a, v); } return vop('/', a, s); }
export function wig(p, t, get, f, a, o = 1, m = .5, tt = t) {
  f = +un(f); a = un(a); o = Math.max(1, Math.round(un(o))); m = un(m); tt = +un(tt); if (!isFinite(f) || (!isV(a) && !isFinite(a))) throw new ExprError('wiggle(频率, 幅度) 需要数值参数');
  const base = get(t), sd = hashStr(p._m.id); const one = d => { let s = 0, am = 1, fr = f; for (let i = 0; i < o; i++) { s += noise1(sd + d * 101 + i * 977, tt * fr + 0.37 * d) * am; am *= m; fr *= 2; } return s; };
  return isV(base) ? base.map((x, d) => d === 2 && p._m.def.spatial && !(p._m.layer?.threeD) ? x : x + one(d) * (isV(a) ? a[d] ?? 0 : a)) : base + one(0) * (isV(a) ? a[0] : a);
}
export function loop(p, t, type = 'cycle', num = 0, isIn) {
  type = String(un(type)).toLowerCase(); num = un(num) || 0; const k = p.k; if (!k || k.length < 2) return keyVal(p, t);
  const st = p._m.layer?.start || 0, tl = t - st, n = k.length;
  let a = isIn ? k[0].t : k[num > 0 ? Math.max(0, n - 1 - num) : 0].t, b = isIn ? k[num > 0 ? Math.min(n - 1, num) : n - 1].t : k[n - 1].t;
  if (isIn ? tl >= a : tl <= b) return keyVal(p, t); const D = b - a; if (D < 1e-9) return keyVal(p, t);
  if (type === 'continue') { const e = isIn ? a : b, h = 1 / 240, v0 = keyVal(p, e + st), v1 = keyVal(p, e + st + (isIn ? h : -h)); const sp = vop('/', vop('-', v0, v1), isIn ? -h : h); return vop('+', v0, vop('*', sp, tl - e)); }
  const x = isIn ? (a - tl) / D : (tl - b) / D; let c = Math.floor(x), f = x - c;
  if (type === 'pingpong') { const ph = (c % 2 === 0) ? f : 1 - f; return keyVal(p, st + (isIn ? a + ph * D : b - ph * D)); }
  if (type !== 'cycle' && type !== 'offset') throw new ExprError(`未知循环类型 “${type}”，可用 cycle / pingpong / offset / continue`);
  const q = keyVal(p, st + (isIn ? b - f * D : a + f * D)); if (type === 'cycle') return q;
  const dlt = vop('-', keyVal(p, b + st), keyVal(p, a + st)); return vop(isIn ? '-' : '+', q, vop('*', dlt, c + 1));
}
// ---------- 作用域 ----------
const ALIAS = { anchorPoint: 'anchor', rotationZ: 'rotation', zRotation: 'rotation', xRotation: 'rotX', rotationX: 'rotX', yRotation: 'rotY', rotationY: 'rotY', sourceText: 'text', pointOfInterest: 'target', focusDistance: 'focus', slider: 'v', angle: 'v', color: 'v', point: 'v', timeRemap: 'remap' };
function pick(group, k) { if (!group) return; const a = ALIAS[k] || k; if (group[a]?._m) return group[a]; for (const q in group) if (group[q]?._m && (group[q]._m.def.label === k || q === k)) return group[q]; }
function itemProxy(it, t, cur) {
  const get = k => { if (typeof k === 'number') { const l = Object.values(it.p); if (l[k - 1]) return propRef(l[k - 1], t, l[k - 1] === cur); } const q = pick(it.p, String(k)); if (q) return propRef(q, t, q === cur); const s = it.pins?.find(x => x.name === k); if (s) return itemProxy(s, t, cur); throw new ExprError(`“${it.name}” 中没有属性 “${String(k)}”`); };
  return new Proxy(function () { }, { apply: (_, __, a) => get(un(a[0])), get: (_, k) => k === 'param' ? get : k === 'out' && it._ctx?.node ? (q, tt = t) => { const c = it._ctx.comp, ps = OPS[it.type]?.outs || [], o = ps.find(x => x.k === un(q) || x.label === un(q)); if (!o || !['num', 'vec', 'color'].includes(o.t)) throw new ExprError(`节点 “${it.name}” 没有数值输出 “${un(q)}”`); const v = model.hooks.scene.portOut(c, [it.id, o.k], +un(tt)); if (v == null) throw new ExprError(`节点 “${it.name}” 的输出为空`); return v; } : k === 'name' ? it.name : k === Symbol.toPrimitive ? undefined : k === 'active' || k === 'enabled' ? it.on : typeof k === 'symbol' ? undefined : get(k) });
}
const find = (list, k, what) => { k = un(k); const x = typeof k === 'number' ? list?.[k - 1] : list?.find(i => i.name === k) || list?.find(i => i.type === k); if (!x) throw new ExprError(`找不到${what} “${k}”`); return x; };
export function layerProxy(l, t, cur) {
  if (!l) return null; const comp = model.compOf(l);
  const tr = new Proxy({}, { get: (_, k) => { if (typeof k === 'symbol') return; const q = pick(l.tr, k); if (!q) throw new ExprError(`变换中没有属性 “${k}”`); return propRef(q, t, q === cur); } });
  const sc = () => model.hooks.scene;
  const api = {
    transform: tr, name: l.name, get index() { return comp.layers.indexOf(l) + 1; }, inPoint: l.in, outPoint: l.out, startTime: l.start, active: t >= l.in && t < l.out && l.visible, hasParent: !!l.parent,
    get parent() { const q = comp.layers.find(x => x.id === l.parent); if (!q) throw new ExprError(`“${l.name}” 没有父级`); return layerProxy(q, t, cur); },
    effect: k => itemProxy(find(l.fx, k, '效果'), t, cur), mask: k => itemProxy(find(l.masks, k, '蒙版'), t, cur), content: k => itemProxy(find(l.content, k, '内容'), t, cur),
    emitter: k => itemProxy(find(l.emitters, k, '发射器'), t, cur), force: k => itemProxy(find(l.forces, k, '力场'), t, cur), collider: k => itemProxy(find(l.colliders, k, '碰撞体'), t, cur),
    toComp: (p, tt = t) => M.pt(sc().layerMat(l, +un(tt)), un(p)), toWorld: (p, tt = t) => M.pt(sc().layerMat(l, +un(tt)), un(p)), fromComp: (p, tt = t) => M.pt(M.inv(sc().layerMat(l, +un(tt))), un(p)), fromWorld: (p, tt = t) => M.pt(M.inv(sc().layerMat(l, +un(tt))), un(p)),
    sourceRectAtTime: (tt = t) => { const b = sc().layerBounds(l, +un(tt)); return { left: b[0], top: b[1], width: b[2] - b[0], height: b[3] - b[1] }; }, get text() { return new Proxy({}, { get: (_, k) => propRef(pick(l.content?.[0]?.p, k), t) }); },
    get width() { return l.type === 'precomp' ? model.byId(l.src)?.w : comp.w; }, get height() { return l.type === 'precomp' ? model.byId(l.src)?.h : comp.h; },
  };
  return new Proxy({}, { get(_, k) {
    if (typeof k === 'symbol') return; if (k in api) return api[k]; for (const g of [l.tr, l.opt, l.style, l.mat]) { const q = pick(g, k); if (q) return propRef(q, t, q === cur); }
    if (k === 'remap' || k === 'timeRemap') if (l.remap) return propRef(l.remap, t, l.remap === cur); throw new ExprError(`图层 “${l.name}” 没有属性 “${k}”`);
  }, has: (_, k) => typeof k === 'string' && (k in api || [l.tr, l.opt, l.style, l.mat].some(g => pick(g, k))) });
}
export function compProxy(c, t, cur) {
  return { name: c.name, width: c.w, height: c.h, duration: c.dur, frameDuration: 1 / c.fps, numLayers: c.layers.length, workAreaStart: c.wa[0], workAreaEnd: c.wa[1], layer: (k, rel) => {
      k = un(k); if (k && k.__isLayer) k = k.index + un(rel); const l = typeof k === 'number' ? c.layers[k - 1] : c.layers.find(x => x.name === k); if (!l) throw new ExprError(`合成 “${c.name}” 中找不到图层 “${k}”`); return layerProxy(l, t, cur); },
    node: k => itemProxy(find(model.allNodes(c), k, '节点'), t, cur) };
}
const interp = f => (t, a, b, c, d) => { t = un(t); a = un(a); b = un(b); if (c === undefined) { c = a; d = b; a = 0; b = 1; } c = un(c); d = un(d); let x = b === a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)); if (isNaN(x)) throw new ExprError('linear/ease 的参数不是数值'); x = f(x); return vop('+', vop('*', c, 1 - x), vop('*', d, x)); };
const eas = x => { const u = x; return u * u * (3 - 2 * u); };
const GLOB = { Array, Object, Number, String, Boolean, JSON, parseFloat, parseInt, isNaN, isFinite, NaN, Infinity, undefined };
function makeScope(p, t) {
  const m = p._m, l = m.layer, c = m.comp, get = tt => keyVal(p, tt); let seed = hashStr(m.id), cnt = 0, timeless = false, lim = 0;
  const rand = () => rnd(seed + (timeless ? 0 : Math.round(t * 1000)), cnt++);
  const ranged = (f, a, b) => { a = un(a); b = un(b); if (a === undefined) return f(); if (b === undefined) { b = a; a = isV(b) ? b.map(() => 0) : 0; } return isV(b) ? b.map((x, i) => (isV(a) ? a[i] : a) + ((x - (isV(a) ? a[i] : a)) * f())) : a + (b - a) * f(); };
  const Mth = new Proxy(Math, { get: (o, k) => k === 'random' ? rand : typeof o[k] === 'function' ? (...a) => o[k](...a.map(un)) : o[k] });
  const self = propRef(p, t, true), lp = l ? layerProxy(l, t, p) : null;
  const S = {
    time: t, get value() { return get(t); }, Math: Mth, thisComp: compProxy(c, t, p), thisProperty: self, thisLayer: lp, comp: n => { n = un(n); const q = G.project.comps.find(x => x.name === n); if (!q) throw new ExprError(`找不到合成 “${n}”`); return compProxy(q, t, p); },
    wiggle: (f, a, o, mm, tt) => wig(p, t, get, f, a, o, mm, tt), loopOut: (a, b) => loop(p, t, a, b, false), loopIn: (a, b) => loop(p, t, a, b, true), valueAtTime: tt => get(+un(tt)), smooth: (w, s, tt) => smoothV(get, w ?? .2, s ?? 5, tt ?? t),
    linear: interp(x => x), ease: interp(eas), easeIn: interp(x => x * x), easeOut: interp(x => 1 - (1 - x) * (1 - x)), clamp: (x, a, b) => { x = un(x); a = un(a); b = un(b); return isV(x) ? x.map(v => clamp(v, a, b)) : clamp(x, a, b); },
    add: (a, b) => vop('+', a, b), sub: (a, b) => vop('-', a, b), mul: (a, b) => vop('*', a, b), div: (a, b) => vop('/', a, b), mod: (a, b) => { a = un(a); b = un(b); return ((a % b) + b) % b; },
    length: (a, b) => { a = un(a); if (b !== undefined) a = vop('-', a, b); return isV(a) ? Math.hypot(...a) : Math.abs(a); }, normalize: a => { a = un(a); return vop('/', a, Math.hypot(...a) || 1); }, dot: (a, b) => { a = un(a); b = un(b); return a.reduce((s, x, i) => s + x * (b[i] || 0), 0); }, cross: (a, b) => V.cross([...un(a), 0], [...un(b), 0]),
    lookAt: (a, b) => { const d = V.norm(vop('-', b, a)); return [Math.asin(clamp(-d[1], -1, 1)) * R2D, Math.atan2(d[0], d[2]) * R2D, 0]; }, degreesToRadians: x => un(x) * D2R, radiansToDegrees: x => un(x) * R2D,
    random: (a, b) => ranged(rand, a, b), gaussRandom: (a, b) => ranged(() => { const u = Math.max(rand(), 1e-9), v = rand(); return clamp(.5 + Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * v) / 6, -.5, 1.5); }, a, b), seedRandom: (s, tl = false) => { seed = hashStr(m.id) ^ (un(s) * 7919 | 0); timeless = !!tl; cnt = 0; },
    noise: v => { v = un(v); if (!isV(v)) v = [v]; return noise3(v[0] || 0, v[1] || 0, v[2] || 0); }, posterizeTime: f => { S.time = Math.floor(t * un(f)) / un(f); return S.time; }, timeToFrames: (x = t) => Math.round(un(x) * c.fps), framesToTime: f => un(f) / c.fps, smoothstep: (a, b, x) => smooth(un(a), un(b), un(x)),
    velocity: undefined, node: k => S.thisComp.node(k), PI: Math.PI,
    __op: vop, __neg: a => { a = un(a); return isV(a) ? a.map(x => -x) : -a; }, __t: a => un(a), __lim: () => { if (++lim > 200000) throw new ExprError('循环次数过多，已中止'); },
  };
  Object.defineProperty(S, 'velocity', { get: () => self.velocity }); Object.defineProperty(S, 'speed', { get: () => self.speed }); Object.defineProperty(S, 'numKeys', { get: () => self.numKeys }); S.key = i => self.key(i); S.nearestKey = tt => self.nearestKey(tt);
  if (m.item) S.thisItem = itemProxy(m.item, t, p);
  const loc = Object.create(null);
  return new Proxy(loc, {
    has: (_, k) => typeof k === 'string',
    get(_, k) { if (typeof k === 'symbol') return undefined; if (k in loc) return loc[k]; if (k in S) return S[k]; if (k in GLOB) return GLOB[k]; if (lp && k in lp) return lp[k]; throw new ExprError(`未定义的名称 “${k}”`); },
    set(_, k, v) { loc[k] = v; return true; },
  });
}
export function checkSyntax(src) { try { compile(src); return null; } catch (e) { return e.message; } }
