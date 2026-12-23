// 表达式：词法 → 语法树 → 解释执行（不使用 eval），支持向量运算与属性引用
import { noise1, hashStr, rand01, clamp, m4point } from './math.js';
import { isProp, interpKeys, hasKeys, cloneVal } from './anim.js';
import { EFFECTS } from './project.js';

export class ExprError extends Error {}
export class CycleError extends Error {
  constructor(key, msg) { super(msg || '循环引用'); this.key = key; }
}

// ---------- 词法 ----------
const PUNCT = ['===', '!==', '+=', '-=', '*=', '/=', '==', '!=', '<=', '>=', '&&', '||', '+', '-', '*', '/', '%', '<', '>', '!', '=', '(', ')', '[', ']', '{', '}', '.', ',', ';', '?', ':'];
function tokenize(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  let line = 1;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; out.push({ t: 'nl', line }); continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      const m = /^(\d+\.?\d*([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)/.exec(src.slice(i));
      out.push({ t: 'num', v: parseFloat(m[0]), line }); i += m[0].length; continue;
    }
    if (c === '"' || c === "'" || c === '“' || c === '”') {
      const close = c === '“' ? '”' : c;
      let j = i + 1, s = '';
      while (j < n && src[j] !== close) { if (src[j] === '\\') { j++; s += src[j] === 'n' ? '\n' : src[j]; } else s += src[j]; j++; }
      if (j >= n) throw new ExprError(`第 ${line} 行：字符串缺少引号`);
      out.push({ t: 'str', v: s, line }); i = j + 1; continue;
    }
    if (/[A-Za-z_$\u4e00-\u9fff]/.test(c)) {
      const m = /^[A-Za-z0-9_$\u4e00-\u9fff]+/.exec(src.slice(i));
      out.push({ t: 'id', v: m[0], line }); i += m[0].length; continue;
    }
    const p = PUNCT.find((q) => src.startsWith(q, i));
    if (!p) throw new ExprError(`第 ${line} 行：无法识别的字符 “${c}”`);
    out.push({ t: 'op', v: p, line }); i += p.length;
  }
  out.push({ t: 'eof', line });
  return out;
}

// ---------- 语法 ----------
function parse(src) {
  const toks = tokenize(src);
  let pos = 0, depth = 0;
  const skipNl = () => { while (toks[pos].t === 'nl') pos++; };
  const peek = () => { if (depth > 0) skipNl(); return toks[pos]; };
  const next = () => { const t = peek(); pos++; return t; };
  const isOp = (v) => { const t = peek(); return t.t === 'op' && t.v === v; };
  const eat = (v) => { if (isOp(v)) { pos++; return true; } return false; };
  const expect = (v) => { skipNl(); if (!eat(v)) throw new ExprError(`第 ${toks[pos].line} 行：缺少 “${v}”`); };
  const open = () => { depth++; };
  const close = (v) => { expect(v); depth--; };

  function statement() {
    skipNl();
    const t = toks[pos];
    if (t.t === 'id' && (t.v === 'var' || t.v === 'let' || t.v === 'const')) {
      pos++;
      const decls = [];
      do {
        skipNl();
        const name = toks[pos++];
        if (name.t !== 'id') throw new ExprError('变量声明缺少名称');
        let init = ['num', 0];
        if (eat('=')) { skipNl(); init = assign(); }
        decls.push(['var', name.v, init]);
      } while (eat(','));
      end();
      return ['block', decls];
    }
    if (t.t === 'id' && t.v === 'if') {
      pos++; expect('('); open(); const c = assign(); close(')');
      const a = statement();
      skipNl();
      let b = null;
      if (toks[pos].t === 'id' && toks[pos].v === 'else') { pos++; b = statement(); }
      return ['if', c, a, b];
    }
    if (t.t === 'op' && t.v === '{') {
      pos++;
      const list = [];
      for (;;) { skipNl(); if (eat('}')) break; if (toks[pos].t === 'eof') throw new ExprError('缺少 “}”'); list.push(statement()); }
      return ['block', list];
    }
    if (t.t === 'id' && t.v === 'return') { pos++; const e = assign(); end(); return ['ret', e]; }
    const e = assign();
    end();
    return ['expr', e];
  }
  function end() {
    if (eat(';')) return;
    const t = toks[pos];
    if (t.t === 'nl' || t.t === 'eof' || (t.t === 'op' && t.v === '}') || (t.t === 'id' && t.v === 'else')) return;
    throw new ExprError(`第 ${t.line} 行：语句结尾处有多余内容 “${t.v}”`);
  }
  function assign() {
    const left = ternary();
    const t = toks[pos];
    if (t.t === 'op' && ['=', '+=', '-=', '*=', '/='].includes(t.v)) {
      pos++; skipNl();
      if (left[0] !== 'id') throw new ExprError('只能给变量赋值');
      const right = assign();
      return ['assign', left[1], t.v === '=' ? right : ['bin', t.v[0], left, right]];
    }
    return left;
  }
  function ternary() {
    const c = binary(0);
    if (isOp('?')) {
      pos++; skipNl(); const a = assign(); skipNl(); expect(':'); skipNl(); const b = assign();
      return ['tern', c, a, b];
    }
    return c;
  }
  const LEVELS = [['||'], ['&&'], ['==', '!=', '===', '!=='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
  function binary(l) {
    if (l === LEVELS.length) return unary();
    let a = binary(l + 1);
    for (;;) {
      const t = peek();
      if (t.t === 'op' && LEVELS[l].includes(t.v)) { pos++; skipNl(); a = ['bin', t.v, a, binary(l + 1)]; } else return a;
    }
  }
  function unary() {
    const t = peek();
    if (t.t === 'op' && (t.v === '-' || t.v === '!' || t.v === '+')) { pos++; return ['un', t.v, unary()]; }
    return postfix();
  }
  function postfix() {
    let e = primary();
    for (;;) {
      const t = peek();
      if (t.t === 'op' && t.v === '.') {
        pos++; skipNl();
        const name = toks[pos++];
        if (name.t !== 'id') throw new ExprError('“.” 之后需要属性名');
        e = ['mem', e, name.v];
      } else if (t.t === 'op' && t.v === '(') {
        pos++; open();
        const args = [];
        skipNl();
        if (!isOp(')')) do { args.push(assign()); } while (eat(','));
        close(')');
        e = ['call', e, args];
      } else if (t.t === 'op' && t.v === '[') {
        pos++; open(); const i = assign(); close(']');
        e = ['idx', e, i];
      } else return e;
    }
  }
  function primary() {
    skipNl();
    const t = toks[pos++];
    if (t.t === 'num') return ['num', t.v];
    if (t.t === 'str') return ['str', t.v];
    if (t.t === 'id') {
      if (t.v === 'true' || t.v === 'false') return ['num', t.v === 'true'];
      return ['id', t.v];
    }
    if (t.t === 'op' && t.v === '(') { open(); const e = assign(); close(')'); return e; }
    if (t.t === 'op' && t.v === '[') {
      open();
      const items = [];
      skipNl();
      if (!isOp(']')) do { skipNl(); items.push(assign()); } while (eat(','));
      close(']');
      return ['arr', items];
    }
    throw new ExprError(`第 ${t.line} 行：语法错误${t.v !== undefined ? ` “${t.v}”` : '（表达式不完整）'}`);
  }
  const stmts = [];
  for (;;) {
    skipNl();
    if (toks[pos].t === 'eof') break;
    if (eat(';')) continue;
    stmts.push(statement());
  }
  if (!stmts.length) throw new ExprError('表达式为空');
  return stmts;
}

const astCache = new Map();
export function compileExpr(src) {
  let c = astCache.get(src);
  if (!c) {
    try { c = { ast: parse(src) }; } catch (e) { c = { error: e.message }; }
    if (astCache.size > 500) astCache.clear();
    astCache.set(src, c);
  }
  if (c.error) throw new ExprError(c.error);
  return c.ast;
}

// ---------- 引用对象 ----------
export class PropRef {
  constructor(ctx, comp, owner, path, prop) { this.ctx = ctx; this.comp = comp; this.owner = owner; this.path = path; this.prop = prop; }
  at(t) {
    const { scene } = this.ctx;
    const key = `${this.comp.id}|${this.owner}|${this.path}`;
    // 自身引用取表达式之前的值
    if (key === this.ctx.key) return hasKeys(this.prop) ? interpKeys(this.prop, t) : cloneVal(this.prop.value);
    return scene.value(this.comp, this.owner, this.path, t);
  }
  get() { return this.at(this.ctx.t); }
  member(name) {
    if (name === 'valueAtTime') return (t) => this.at(num(t, 'valueAtTime 的时间'));
    if (name === 'value') return this.get();
    if (name === 'numKeys') return this.prop.keys ? this.prop.keys.length : 0;
    if (name === 'key') return (i) => {
      const k = this.prop.keys && this.prop.keys[num(i) - 1];
      if (!k) throw new ExprError(`关键帧 ${num(i)} 不存在`);
      return new Bag({ time: k.t, value: cloneVal(k.v) });
    };
    if (name === 'velocity' || name === 'speed') return this.velocity(this.ctx.t, name === 'speed');
    if (name === 'velocityAtTime') return (t) => this.velocity(num(t), false);
    if (name === 'speedAtTime') return (t) => this.velocity(num(t), true);
    if (name === 'length') return this.get().length;
    if (name === 'wiggle') return (...a) => wiggleFn(this.ctx, this.get(), `${this.owner}|${this.path}`, ...a);
    throw new ExprError(`属性上没有 “${name}”`);
  }
  velocity(t, speed) {
    const h = 0.001, a = this.at(t - h), b = this.at(t + h);
    const v = Array.isArray(a) ? a.map((x, i) => (b[i] - x) / (2 * h)) : (b - a) / (2 * h);
    return speed ? (Array.isArray(v) ? Math.hypot(...v) : Math.abs(v)) : v;
  }
}
class Bag { constructor(o) { this.o = o; } member(n) { if (Object.prototype.hasOwnProperty.call(this.o, n)) return this.o[n]; throw new ExprError(`没有 “${n}”`); } }

const ALIASES = { anchor: 'anchorPoint', zRotation: 'rotation', rotationZ: 'rotation', rotationX: 'xRotation', rotationY: 'yRotation', sourceText: 'source', 位置: 'position', 缩放: 'scale', 旋转: 'rotation', 不透明度: 'opacity', 锚点: 'anchorPoint' };
const TRANSFORM_KEYS = ['anchorPoint', 'position', 'scale', 'rotation', 'xRotation', 'yRotation', 'opacity'];

class GroupRef {
  constructor(ctx, comp, owner, path, obj) { this.ctx = ctx; this.comp = comp; this.owner = owner; this.path = path; this.obj = obj; }
  member(name) {
    name = ALIASES[name] || name;
    let child, seg = name;
    if (Array.isArray(this.obj)) {
      child = this.obj.find((x) => x.name === name || x.id === name);
      if (child) seg = child.id;
    } else if (Object.prototype.hasOwnProperty.call(this.obj, name)) child = this.obj[name];
    const path = this.path ? `${this.path}.${seg}` : seg;
    if (isProp(child)) return new PropRef(this.ctx, this.comp, this.owner, path, child);
    if (child && typeof child === 'object') return new GroupRef(this.ctx, this.comp, this.owner, path, child);
    if (typeof child === 'number' || typeof child === 'string' || typeof child === 'boolean') return child;
    throw new ExprError(`找不到属性 “${name}”`);
  }
}

class LayerRef {
  constructor(ctx, comp, layer) { this.ctx = ctx; this.comp = comp; this.layer = layer; }
  group(path, obj) { return new GroupRef(this.ctx, this.comp, this.layer.id, path, obj); }
  member(name) {
    const L = this.layer;
    const n = ALIASES[name] || name;
    if (TRANSFORM_KEYS.includes(n)) return new PropRef(this.ctx, this.comp, L.id, `transform.${n}`, L.transform[n]);
    switch (name) {
      case 'transform': return this.group('transform', L.transform);
      case 'name': return L.name;
      case 'index': return this.comp.layers.indexOf(L) + 1;
      case 'inPoint': return L.inPoint;
      case 'outPoint': return L.outPoint;
      case 'startTime': return L.startTime;
      case 'width': return L.solid ? L.solid.width : this.comp.width;
      case 'height': return L.solid ? L.solid.height : this.comp.height;
      case 'effect': return (which) => effectRef(this.ctx, this.comp, L, which);
      case 'mask': return (which) => {
        const m = typeof which === 'number' ? L.masks[which - 1] : L.masks.find((x) => x.name === which);
        if (!m) throw new ExprError(`图层 “${L.name}” 没有蒙版 “${which}”`);
        return this.group(`masks.${m.id}`, m);
      };
      case 'parent': {
        const p = L.parent && this.comp.layers.find((x) => x.id === L.parent);
        if (!p) throw new ExprError(`图层 “${L.name}” 没有父级`);
        return new LayerRef(this.ctx, this.comp, p);
      }
      case 'toComp':
      case 'toWorld': return (pt = [0, 0, 0]) => m4point(this.ctx.scene.world(this.comp, L, this.ctx.t), vec(pt));
      default: break;
    }
    if (name === 'material' && L.geo) return this.group('geo.material', L.geo.material);
    if (name === 'extrude' && L.geo) return this.group('geo.extrude', L.geo.extrude);
    if (name === 'cameraOption' && L.camera) return this.group('camera', L.camera);
    if (name === 'lightOption' && L.light) return this.group('light', L.light);
    if (L[name] && typeof L[name] === 'object') return this.group(name, L[name]);
    if (L.camera && n in L.camera) return this.group('camera', L.camera).member(n);
    if (L.light && n in L.light) return this.group('light', L.light).member(n);
    if (L.field && n in L.field) return this.group('field', L.field).member(n);
    if (L.text && n in L.text) return this.group('text', L.text).member(n);
    throw new ExprError(`图层 “${L.name}” 上没有 “${name}”`);
  }
}

function effectRef(ctx, comp, layer, which) {
  const e = typeof which === 'number' ? layer.effects[which - 1] : layer.effects.find((x) => x.name === which);
  if (!e) throw new ExprError(`图层 “${layer.name}” 没有效果 “${which}”`);
  const param = (p) => {
    const def = EFFECTS[e.type].params;
    let key = p === undefined ? Object.keys(def)[0] : typeof p === 'number' ? Object.keys(def)[p - 1] : p;
    if (!def[key]) key = Object.keys(def).find((k) => def[k][2] === p || def[k][2].startsWith(String(p)));
    if (!key) throw new ExprError(`效果 “${e.name}” 没有参数 “${p}”`);
    return new PropRef(ctx, comp, layer.id, `effects.${e.id}.${key}`, e[key]);
  };
  param.__callable = true;
  return param;
}

class NodeRef {
  constructor(ctx, comp, node) { this.ctx = ctx; this.comp = comp; this.node = node; }
  member(name) {
    if (name === 'param') return (p) => {
      const prop = this.node.params[p];
      if (!isProp(prop)) throw new ExprError(`节点 “${this.node.name}” 没有参数 “${p}”`);
      return new PropRef(this.ctx, this.comp, this.node.id, `params.${p}`, prop);
    };
    if (name === 'output') return (port) => {
      const hook = this.ctx.scene.nodeOutput;
      const v = hook && hook(this.comp, this.node.id, port, this.ctx.t);
      if (v === undefined || v === null) throw new ExprError(`节点 “${this.node.name}” 没有数值输出 “${port}”`);
      return v;
    };
    if (name === 'name') return this.node.name;
    const prop = this.node.params[name];
    if (isProp(prop)) return new PropRef(this.ctx, this.comp, this.node.id, `params.${name}`, prop);
    throw new ExprError(`节点上没有 “${name}”`);
  }
}

class CompRef {
  constructor(ctx, comp) { this.ctx = ctx; this.comp = comp; }
  member(name) {
    const c = this.comp;
    switch (name) {
      case 'layer': return (which) => {
        const l = typeof which === 'number' ? c.layers[which - 1] : c.layers.find((x) => x.name === which);
        if (!l) throw new ExprError(`合成 “${c.name}” 中没有图层 “${which}”`);
        return new LayerRef(this.ctx, c, l);
      };
      case 'node': return (which) => {
        const n = findNodeByName(c.graph, which);
        if (!n) throw new ExprError(`合成 “${c.name}” 中没有节点 “${which}”`);
        return new NodeRef(this.ctx, c, n);
      };
      case 'numLayers': return c.layers.length;
      case 'duration': return c.duration;
      case 'width': return c.width;
      case 'height': return c.height;
      case 'frameDuration': return 1 / c.fps;
      case 'name': return c.name;
      default: throw new ExprError(`合成上没有 “${name}”`);
    }
  }
}
function findNodeByName(graph, name) {
  for (const n of Object.values(graph.nodes)) {
    if (n.name === name || n.id === name) return n;
    if (n.subgraph) { const f = findNodeByName(n.subgraph, name); if (f) return f; }
  }
  return null;
}

// ---------- 运算 ----------
const unwrap = (v) => (v instanceof PropRef ? v.get() : v);
function num(v, what = '参数') {
  v = unwrap(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v !== 'number') throw new ExprError(`${what}应为数值`);
  return v;
}
function vec(v) {
  v = unwrap(v);
  if (!Array.isArray(v)) throw new ExprError('参数应为数组');
  return v.map((x) => num(x, '数组分量'));
}
function arith(op, a, b) {
  a = unwrap(a); b = unwrap(b);
  if (op === '+' && (typeof a === 'string' || typeof b === 'string')) return String(a) + String(b);
  const f = { '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y, '/': (x, y) => x / y, '%': (x, y) => x % y }[op];
  const A = Array.isArray(a), B = Array.isArray(b);
  if (A || B) {
    const n = Math.max(A ? a.length : 0, B ? b.length : 0);
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const x = A ? (i < a.length ? num(a[i]) : (op === '*' || op === '/' ? 1 : 0)) : num(a);
      const y = B ? (i < b.length ? num(b[i]) : (op === '*' || op === '/' ? 1 : 0)) : num(b);
      out[i] = f(x, y);
    }
    return out;
  }
  return f(num(a, `运算 ${op} 左侧`), num(b, `运算 ${op} 右侧`));
}
const mix = (a, b, u) => {
  a = unwrap(a); b = unwrap(b);
  if (Array.isArray(a)) return a.map((x, i) => num(x) + (num(b[i] ?? x) - num(x)) * u);
  return num(a) + (num(b) - num(a)) * u;
};
function remapFn(shape) {
  return (...args) => {
    if (args.length !== 3 && args.length !== 5) throw new ExprError('linear/ease 需要 3 个或 5 个参数');
    const t = num(args[0], '时间参数');
    let tMin = 0, tMax = 1, v1, v2;
    if (args.length === 5) [, tMin, tMax, v1, v2] = [0, num(args[1]), num(args[2]), args[3], args[4]];
    else [, v1, v2] = args;
    let u = tMax === tMin ? (t >= tMax ? 1 : 0) : clamp((t - tMin) / (tMax - tMin), 0, 1);
    u = shape(u);
    return mix(v1, v2, u);
  };
}
function wiggleFn(ctx, base, seedKey, freq, amp, octaves = 1, ampMult = 0.5, t = ctx.t) {
  freq = num(freq, 'wiggle 频率'); amp = num(amp, 'wiggle 幅度');
  const oct = clamp(Math.round(num(octaves)), 1, 6);
  const am = num(ampMult), tt = num(t);
  const seed = hashStr(seedKey);
  const n = (d) => {
    let s = 0, a = 1, f = freq;
    for (let o = 0; o < oct; o++) { s += noise1(tt * f, seed + d * 101 + o * 7919) * a; a *= am; f *= 2; }
    return s * amp;
  };
  base = unwrap(base);
  return Array.isArray(base) ? base.map((v, d) => v + n(d)) : num(base) + n(0);
}

function loopFn(ctx, dir, type = 'cycle', numKeys = 0) {
  const prop = ctx.prop;
  if (!hasKeys(prop) || prop.keys.length < 2) return cloneVal(ctx.base);
  const keys = prop.keys, n = keys.length;
  numKeys = Math.round(num(numKeys));
  let first = keys[0].t, last = keys[n - 1].t;
  if (numKeys > 0) { if (dir === 'out') first = keys[Math.max(0, n - 1 - numKeys)].t; else last = keys[Math.min(n - 1, numKeys)].t; }
  const t = ctx.t, dur = last - first;
  if (dur <= 0 || (dir === 'out' ? t <= last : t >= first)) return cloneVal(ctx.base);
  if (type === 'continue') {
    const edge = dir === 'out' ? last : first, h = 0.001;
    const a = interpKeys(prop, edge - h), b = interpKeys(prop, edge + h), v = interpKeys(prop, edge);
    const probe = dir === 'out' ? interpKeys(prop, edge - h) : interpKeys(prop, edge + h);
    const slope = Array.isArray(v) ? v.map((x, i) => (dir === 'out' ? x - probe[i] : probe[i] - x) / h) : (dir === 'out' ? v - probe : probe - v) / h;
    void a; void b;
    return Array.isArray(v) ? v.map((x, i) => x + slope[i] * (t - edge)) : v + slope * (t - edge);
  }
  if (!['cycle', 'pingpong', 'offset'].includes(type)) throw new ExprError(`不支持的循环类型 “${type}”（可用 cycle / pingpong / offset / continue）`);
  const x = t - first;
  const count = Math.floor(x / dur);
  let m = x - count * dur;
  if (type === 'pingpong' && ((count % 2) + 2) % 2 === 1) m = dur - m;
  const v = interpKeys(prop, first + m);
  if (type === 'offset') {
    const a = interpKeys(prop, first), b = interpKeys(prop, last);
    return Array.isArray(v) ? v.map((q, i) => q + (b[i] - a[i]) * count) : v + (b - a) * count;
  }
  return v;
}

const MATH_NAMES = ['abs', 'acos', 'asin', 'atan', 'atan2', 'ceil', 'cos', 'exp', 'floor', 'log', 'max', 'min', 'pow', 'round', 'sign', 'sin', 'sqrt', 'tan', 'trunc', 'hypot'];
const MATH_CONST = { PI: Math.PI, E: Math.E };
const mathObj = new Bag(Object.assign(Object.create(null), MATH_CONST));
mathObj.member = (n) => {
  if (n in MATH_CONST) return MATH_CONST[n];
  if (MATH_NAMES.includes(n)) return (...a) => Math[n](...a.map((x) => num(x, `Math.${n} 参数`)));
  if (n === 'random') throw new ExprError('请使用 random()，Math.random 不可复现');
  throw new ExprError(`Math 上没有 “${n}”`);
};

function lookup(ctx, name) {
  if (ctx.vars.has(name)) return ctx.vars.get(name);
  const L = ctx.layer;
  switch (name) {
    case 'time': return ctx.t;
    case 'value': return cloneVal(ctx.base);
    case 'thisComp': return new CompRef(ctx, ctx.comp);
    case 'thisLayer': if (!L) throw new ExprError('节点参数中没有 thisLayer'); return new LayerRef(ctx, ctx.comp, L);
    case 'thisProperty': return new PropRef(ctx, ctx.comp, ctx.owner, ctx.path, ctx.prop);
    case 'Math': return mathObj;
    case 'PI': return Math.PI;
    case 'comp': return (n) => {
      const c = Object.values(ctx.scene.project.comps).find((x) => x.name === n);
      if (!c) throw new ExprError(`没有名为 “${n}” 的合成`);
      return new CompRef(ctx, c);
    };
    case 'index': return L ? ctx.comp.layers.indexOf(L) + 1 : 0;
    case 'valueAtTime': return (t) => new PropRef(ctx, ctx.comp, ctx.owner, ctx.path, ctx.prop).at(num(t, 'valueAtTime 的时间'));
    case 'numKeys': return ctx.prop.keys ? ctx.prop.keys.length : 0;
    case 'wiggle':return (f, a, o, m, t) => wiggleFn(ctx, ctx.base, `${ctx.owner}|${ctx.path}`, f, a, o ?? 1, m ?? 0.5, t ?? ctx.t);
    case 'loopOut': return (type, n) => loopFn(ctx, 'out', type, n);
    case 'loopIn': return (type, n) => loopFn(ctx, 'in', type, n);
    case 'linear': return remapFn((u) => u);
    case 'ease': return remapFn((u) => u * u * (3 - 2 * u));
    case 'easeIn': return remapFn((u) => u * u);
    case 'easeOut': return remapFn((u) => 1 - (1 - u) * (1 - u));
    case 'clamp': return (v, lo, hi) => { v = unwrap(v); return Array.isArray(v) ? v.map((x, i) => clamp(num(x), num(Array.isArray(lo) ? lo[i] : lo), num(Array.isArray(hi) ? hi[i] : hi))) : clamp(num(v), num(lo), num(hi)); };
    case 'add': return (a, b) => arith('+', a, b);
    case 'sub': return (a, b) => arith('-', a, b);
    case 'mul': return (a, b) => arith('*', a, b);
    case 'div': return (a, b) => arith('/', a, b);
    case 'length': return (a, b) => (b === undefined ? Math.hypot(...vec(a)) : Math.hypot(...vec(arith('-', a, b))));
    case 'normalize': return (a) => { const v = vec(a); const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
    case 'dot': return (a, b) => { const x = vec(a), y = vec(b); return x.reduce((s, v, i) => s + v * (y[i] || 0), 0); };
    case 'degreesToRadians': return (d) => (num(d) * Math.PI) / 180;
    case 'radiansToDegrees': return (r) => (num(r) * 180) / Math.PI;
    case 'timeToFrames': return (t) => Math.floor(num(t ?? ctx.t) * ctx.comp.fps + 1e-6);
    case 'framesToTime': return (f) => num(f) / ctx.comp.fps;
    case 'noise': return (x) => (Array.isArray(unwrap(x)) ? noise1(vec(x)[0] + vec(x)[1] * 57.3, 11) : noise1(num(x), 11));
    case 'seedRandom': return (s, timeless) => { ctx.seed = num(s); ctx.timeless = !!unwrap(timeless); return 0; };
    case 'random': return (a, b) => {
      const frame = ctx.timeless ? 0 : Math.floor(ctx.t * ctx.comp.fps + 1e-6);
      const r = (d) => rand01(hashStr(`${ctx.owner}|${ctx.path}`) + Math.floor((ctx.seed || 0) * 131), frame, ctx.rn * 17 + d);
      ctx.rn++;
      a = unwrap(a); b = unwrap(b);
      if (a === undefined) return r(0);
      if (b === undefined) return Array.isArray(a) ? a.map((v, d) => r(d) * v) : r(0) * num(a);
      return Array.isArray(a) ? a.map((v, d) => v + r(d) * (b[d] - v)) : num(a) + r(0) * (num(b) - num(a));
    };
    default: break;
  }
  if (L) {
    const n = ALIASES[name] || name;
    if (TRANSFORM_KEYS.includes(n) || n === 'transform' || n === 'effect') return new LayerRef(ctx, ctx.comp, L).member(n);
  }
  throw new ExprError(`未定义的名称 “${name}”`);
}

function evalNode(node, ctx) {
  if (++ctx.steps > 5000) throw new ExprError('表达式执行步数过多');
  switch (node[0]) {
    case 'num': return node[1];
    case 'str': return node[1];
    case 'id': return lookup(ctx, node[1]);
    case 'arr': return node[1].map((e) => unwrap(evalNode(e, ctx)));
    case 'un': {
      const v = unwrap(evalNode(node[2], ctx));
      if (node[1] === '!') return !v;
      if (node[1] === '+') return v;
      return Array.isArray(v) ? v.map((x) => -num(x)) : -num(v);
    }
    case 'bin': {
      const op = node[1];
      if (op === '&&') { const a = unwrap(evalNode(node[2], ctx)); return a ? unwrap(evalNode(node[3], ctx)) : a; }
      if (op === '||') { const a = unwrap(evalNode(node[2], ctx)); return a ? a : unwrap(evalNode(node[3], ctx)); }
      const a = evalNode(node[2], ctx), b = evalNode(node[3], ctx);
      if (op === '+' || op === '-' || op === '*' || op === '/' || op === '%') return arith(op, a, b);
      const x = unwrap(a), y = unwrap(b);
      switch (op) {
        case '==': case '===': return x === y;
        case '!=': case '!==': return x !== y;
        case '<': return x < y;
        case '>': return x > y;
        case '<=': return x <= y;
        case '>=': return x >= y;
        default: throw new ExprError(`未知运算 ${op}`);
      }
    }
    case 'tern': return unwrap(evalNode(node[1], ctx)) ? evalNode(node[2], ctx) : evalNode(node[3], ctx);
    case 'mem': {
      const obj = evalNode(node[1], ctx);
      const name = node[2];
      if (name === '__proto__' || name === 'constructor' || name === 'prototype') throw new ExprError(`不允许访问 “${name}”`);
      if (obj && typeof obj.member === 'function') return obj.member(name);
      if (typeof obj === 'function' && obj.__callable) return obj(name);
      if ((Array.isArray(obj) || typeof obj === 'string') && name === 'length') return obj.length;
      throw new ExprError(`无法读取 “.${name}”`);
    }
    case 'idx': {
      const obj = unwrap(evalNode(node[1], ctx));
      const i = num(evalNode(node[2], ctx), '下标');
      if (!Array.isArray(obj)) throw new ExprError('只有数组（向量）可以用下标取分量');
      if (!(i in obj)) throw new ExprError(`下标 ${i} 越界（长度 ${obj.length}）`);
      return obj[i];
    }
    case 'call': {
      const f = evalNode(node[1], ctx);
      if (typeof f !== 'function') throw new ExprError('这里调用的不是函数');
      const args = node[2].map((a) => evalNode(a, ctx));
      return f(...args.map((a) => (a instanceof PropRef ? a.get() : a)));
    }
    case 'var': case 'assign': { const v = unwrap(evalNode(node[2], ctx)); ctx.vars.set(node[1], v); return v; }
    case 'expr': { const v = unwrap(evalNode(node[1], ctx)); ctx.last = v; return v; }
    case 'block': for (const s of node[1]) { evalNode(s, ctx); if (ctx.returned) break; } return ctx.last;
    case 'if': if (unwrap(evalNode(node[1], ctx))) evalNode(node[2], ctx); else if (node[3]) evalNode(node[3], ctx); return ctx.last;
    case 'ret': ctx.last = unwrap(evalNode(node[1], ctx)); ctx.returned = true; return ctx.last;
    default: throw new ExprError('无法执行');
  }
}

export function runExpr(src, info) {
  const ast = compileExpr(src);
  const ctx = { ...info, vars: new Map(), steps: 0, last: undefined, returned: false, rn: 0 };
  for (const s of ast) { evalNode(s, ctx); if (ctx.returned) break; }
  if (ctx.last === undefined) throw new ExprError('表达式没有产生结果');
  return unwrap(ctx.last);
}

// 检查结果类型与属性类型一致
export function coerceResult(kind, result, base) {
  const fin = (x) => typeof x === 'number' && isFinite(x);
  if (kind === 'num') {
    if (typeof result === 'boolean') result = result ? 1 : 0;
    if (!fin(result)) throw new ExprError(Array.isArray(result) ? '结果应为单个数值，实际得到数组（可用 [0] 取分量）' : '结果不是有限数值');
    return result;
  }
  if (kind === 'vec2' || kind === 'vec3' || kind === 'color') {
    if (!Array.isArray(result)) throw new ExprError(`结果应为数组（长度 ${base.length}），实际得到 ${typeof result === 'number' ? '单个数值' : typeof result}`);
    if (result.length < 2 || result.length > 4 || !result.every(fin)) throw new ExprError('数组结果维度或数值不正确');
    if (kind === 'color' && result.length < 3) throw new ExprError('颜色应为 [r, g, b]');
    return base.map((b, i) => (result[i] !== undefined ? result[i] : b));
  }
  if (kind === 'str') { if (result === null || typeof result === 'object') throw new ExprError('结果应为文字'); return String(result); }
  if (kind === 'bool') return !!result;
  if (kind === 'path') { if (!Array.isArray(result) || !result.every((p) => p && p.v)) throw new ExprError('结果应为路径'); return result; }
  return result;
}
