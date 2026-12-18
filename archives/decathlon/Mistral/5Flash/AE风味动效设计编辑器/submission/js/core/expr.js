// 表达式引擎：词法分析、Pratt 解析、求值（time/value/wiggle/loopOut/linear/ease/跨图层引用/valueAtTime）
import { clamp, lerp, hashString, noise1 } from './util.js';

export class ExprError extends Error {}

// ---------- 词法 ----------
export function tokenize(src) {
  const tokens = [];
  let i = 0;
  const isDigit = c => c >= '0' && c <= '9';
  const isIdStart = c => /[A-Za-z_$\u4e00-\u9fa5]/.test(c);
  const isId = c => /[A-Za-z0-9_$\u4e00-\u9fa5]/.test(c);
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (isDigit(c) || (c === '.' && isDigit(src[i + 1]))) {
      let j = i;
      while (j < src.length && (isDigit(src[j]) || src[j] === '.')) j++;
      if (src[j] === 'e' || src[j] === 'E') { j++; if (src[j] === '-' || src[j] === '+') j++; while (isDigit(src[j])) j++; }
      tokens.push({ t: 'num', v: parseFloat(src.slice(i, j)) });
      i = j; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, s = '';
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') { s += src[j + 1]; j += 2; } else { s += src[j]; j++; } }
      tokens.push({ t: 'str', v: s });
      i = j + 1; continue;
    }
    if (isIdStart(c)) {
      let j = i;
      while (j < src.length && isId(src[j])) j++;
      tokens.push({ t: 'id', v: src.slice(i, j) });
      i = j; continue;
    }
    const three = src.substr(i, 3), two = src.substr(i, 2);
    if (['===', '!=='].includes(three)) { tokens.push({ t: 'op', v: three }); i += 3; continue; }
    if (['==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/='].includes(two)) { tokens.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/%<>!?:.,()[]{}'.includes(c)) { tokens.push({ t: 'op', v: c }); i++; continue; }
    throw new ExprError('无法识别的字符：' + c);
  }
  tokens.push({ t: 'eof', v: '' });
  return tokens;
}

// ---------- 解析（Pratt）----------
const PREC = { '||': 1, '&&': 2, '==': 3, '!=': 3, '===': 3, '!==': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };

export function parse(src) {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const expect = (v) => {
    const t = next();
    if (t.v !== v) throw new ExprError(`期望 '${v}'，得到 '${t.v}'`);
    return t;
  };
  function parseExpr(minPrec = 0) {
    let left = parseUnary();
    while (true) {
      const t = peek();
      if (t.t === 'op' && t.v === '?') {
        if (minPrec > 0) break;
        next();
        const a = parseExpr();
        expect(':');
        const b = parseExpr();
        left = { type: 'ternary', cond: left, a, b };
        continue;
      }
      if (t.t === 'op' && PREC[t.v] !== undefined && PREC[t.v] >= minPrec) {
        next();
        const right = parseExpr(PREC[t.v] + 1);
        left = { type: 'binary', op: t.v, left, right };
        continue;
      }
      break;
    }
    return left;
  }
  function parseUnary() {
    const t = peek();
    if (t.t === 'op' && (t.v === '-' || t.v === '!' || t.v === '+')) {
      next();
      return { type: 'unary', op: t.v, expr: parseUnary() };
    }
    return parsePostfix(parsePrimary());
  }
  function parsePostfix(expr) {
    while (true) {
      const t = peek();
      if (t.t === 'op' && t.v === '.') {
        next();
        const name = next();
        if (name.t !== 'id') throw new ExprError('期望属性名');
        expr = { type: 'member', obj: expr, name: name.v };
      } else if (t.t === 'op' && t.v === '[') {
        next();
        const index = parseExpr();
        expect(']');
        expr = { type: 'index', obj: expr, index };
      } else if (t.t === 'op' && t.v === '(') {
        next();
        const args = [];
        if (peek().v !== ')') {
          args.push(parseExpr());
          while (peek().v === ',') { next(); args.push(parseExpr()); }
        }
        expect(')');
        expr = { type: 'call', callee: expr, args };
      } else break;
    }
    return expr;
  }
  function parsePrimary() {
    const t = next();
    if (t.t === 'num') return { type: 'num', v: t.v };
    if (t.t === 'str') return { type: 'str', v: t.v };
    if (t.t === 'id') {
      if (t.v === 'true') return { type: 'bool', v: true };
      if (t.v === 'false') return { type: 'bool', v: false };
      return { type: 'ident', v: t.v };
    }
    if (t.t === 'op' && t.v === '(') {
      const e = parseExpr();
      expect(')');
      return parsePostfix(e);
    }
    if (t.t === 'op' && t.v === '[') {
      const items = [];
      if (peek().v !== ']') {
        items.push(parseExpr());
        while (peek().v === ',') { next(); items.push(parseExpr()); }
      }
      expect(']');
      return { type: 'array', items };
    }
    throw new ExprError('意外的记号：' + (t.v || t.t));
  }
  const ast = parseExpr();
  if (peek().t !== 'eof') throw new ExprError('表达式末尾有多余内容：' + peek().v);
  return ast;
}

// ---------- 运行时值包装 ----------
export function isRef(v) { return v && typeof v === 'object' && v.__propref; }
export function isCompRef(v) { return v && typeof v === 'object' && v.__compref; }
export function isLayerRef(v) { return v && typeof v === 'object' && v.__layerref; }
export function isTransformRef(v) { return v && typeof v === 'object' && v.__transformref; }
export function isCompRefObj(v) { return v && typeof v === 'object' && v.__componentref; }

// ---------- 求值 ----------
export function evalAST(node, env) {
  switch (node.type) {
    case 'num': return node.v;
    case 'str': return node.v;
    case 'bool': return node.v;
    case 'array': return node.items.map(it => toPlain(evalAST(it, env), env));
    case 'ident': return evalIdent(node.v, env);
    case 'unary': {
      const v = evalAST(node.expr, env);
      if (node.op === '-') return negate(v, env);
      if (node.op === '+') return toNum(v, env);
      if (node.op === '!') return !toBool(v, env);
      throw new ExprError('未知一元运算符 ' + node.op);
    }
    case 'binary': return evalBinary(node, env);
    case 'ternary': return toBool(evalAST(node.cond, env), env) ? evalAST(node.a, env) : evalAST(node.b, env);
    case 'member': return evalMember(node, env);
    case 'index': return evalIndex(node, env);
    case 'call': return evalCall(node, env);
    default: throw new ExprError('未知节点 ' + node.type);
  }
}

function evalIdent(name, env) {
  if (name === 'time') return env.time;
  if (name === 'value') return env.value;
  if (name === 'thisComp') return env.thisComp;
  if (name === 'thisLayer') return env.thisLayer;
  if (name === 'thisProperty') return env.thisProperty;
  if (env.functions[name]) return { __fn: name };
  throw new ExprError('未知标识符：' + name);
}

function toPlain(v, env) {
  if (isRef(v)) return env.evalRefAt(v, env.time);
  if (isCompRefObj(v)) return env.evalRefAt(v.ref, env.time)[v.index];
  return v;
}

export function toNum(v, env) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (isRef(v)) return toNum(env.evalRefAt(v, env.time), env);
  if (isCompRefObj(v)) return toNum(env.evalRefAt(v.ref, env.time)[v.index], env);
  if (Array.isArray(v)) throw new ExprError('向量不能直接用于数值运算，请用 [0] 等分量访问');
  if (v && v.__fn) throw new ExprError('函数需要调用');
  const n = Number(v);
  if (Number.isNaN(n)) throw new ExprError('无法转换为数值：' + JSON.stringify(v));
  return n;
}

function toVec(v, env, dim = 0) {
  if (isRef(v)) return toVec(env.evalRefAt(v, env.time), env, dim);
  if (isCompRefObj(v)) return toVec(env.evalRefAt(v.ref, env.time)[v.index], env, dim);
  if (typeof v === 'number') return dim > 0 ? Array.from({ length: dim }, () => v) : [v];
  if (Array.isArray(v)) return v.map(x => toNum(x, env));
  throw new ExprError('无法转换为向量：' + JSON.stringify(v));
}

function toBool(v, env) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (isRef(v)) return toBool(env.evalRefAt(v, env.time), env);
  return !!v;
}

function negate(v, env) {
  if (Array.isArray(v)) return v.map(x => -toNum(x, env));
  return -toNum(v, env);
}

function evalBinary(node, env) {
  const op = node.op;
  if (op === '&&') return toBool(evalAST(node.left, env), env) && toBool(evalAST(node.right, env), env);
  if (op === '||') return toBool(evalAST(node.left, env), env) || toBool(evalAST(node.right, env), env);
  let a = evalAST(node.left, env);
  let b = evalAST(node.right, env);
  if (op === '==' || op === '===' || op === '!=' || op === '!==') {
    const ea = toPlain(a, env), eb = toPlain(b, env);
    const eq = JSON.stringify(ea) === JSON.stringify(eb);
    return op.startsWith('!') ? !eq : eq;
  }
  // 向量化运算
  const aArr = Array.isArray(toPlain(a, env)) || isRef(a) && Array.isArray(env.evalRefAt(a, env.time));
  const bArr = Array.isArray(toPlain(b, env)) || isRef(b) && Array.isArray(env.evalRefAt(b, env.time));
  if (aArr || bArr) {
    const va = toVec(a, env), vb = toVec(b, env);
    const n = Math.max(va.length, vb.length);
    const out = [];
    for (let i = 0; i < n; i++) {
      const x = va[i] ?? va[va.length - 1] ?? 0;
      const y = vb[i] ?? vb[vb.length - 1] ?? 0;
      out.push(applyOp(op, x, y));
    }
    return out;
  }
  return applyOp(op, toNum(a, env), toNum(b, env));
}

function applyOp(op, a, b) {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return a / b;
    case '%': return a % b;
    case '<': return a < b ? 1 : 0;
    case '>': return a > b ? 1 : 0;
    case '<=': return a <= b ? 1 : 0;
    case '>=': return a >= b ? 1 : 0;
    default: throw new ExprError('未知运算符 ' + op);
  }
}

function evalMember(node, env) {
  const obj = evalAST(node.obj, env);
  const name = node.name;
  if (isCompRef(obj)) {
    if (name === 'width') return obj.comp.width;
    if (name === 'height') return obj.comp.height;
    if (name === 'duration') return obj.comp.duration;
    if (name === 'frameDuration') return 1 / obj.comp.fps;
    if (name === 'name') return obj.comp.name;
    throw new ExprError('合成没有属性：' + name);
  }
  if (isLayerRef(obj)) {
    if (name === 'transform') return { __transformref: true, comp: obj.comp, layer: obj.layer };
    if (name === 'name') return obj.layer.name;
    if (name === 'index') return obj.comp.layers.indexOf(obj.layer) + 1;
    if (name === 'enabled') return obj.layer.visible ? 1 : 0;
    if (name === 'anchorPoint') return makePropRef(env, obj.comp, obj.layer, 'transform.anchor');
    throw new ExprError('图层没有属性：' + name + '（可访问 transform.position/rotation/scale/opacity 等）');
  }
  if (isTransformRef(obj)) {
    const map = {
      position: 'transform.position', rotation: 'transform.rotation', scale: 'transform.scale',
      opacity: 'transform.opacity', anchorPoint: 'transform.anchor', anchor: 'transform.anchor',
      positionZ: 'transform.positionZ', rotationX: 'transform.rotationX', rotationY: 'transform.rotationY',
      zPosition: 'transform.positionZ',
    };
    if (map[name]) return makePropRef(env, obj.comp, obj.layer, map[name]);
    throw new ExprError('变换没有属性：' + name);
  }
  if (isRef(obj)) {
    if (name === 'value') return env.evalRefAt(obj, env.time);
    throw new ExprError('属性引用仅支持 valueAtTime(t) 与 [i] 分量访问');
  }
  if (isCompRefObj(obj)) throw new ExprError('分量引用仅支持 valueAtTime(t)');
  if (obj && obj.__fn) throw new ExprError('函数需要调用');
  if (typeof obj === 'string' && name === 'length') return obj.length;
  if (Array.isArray(obj)) {
    if (name === 'length') return obj.length;
    throw new ExprError('向量请用 [i] 访问分量');
  }
  throw new ExprError('无法访问属性：' + name);
}

function evalIndex(node, env) {
  const obj = evalAST(node.obj, env);
  const idx = toNum(evalAST(node.index, env), env);
  if (isRef(obj)) {
    return { __componentref: true, ref: obj, index: Math.floor(idx) };
  }
  const plain = toPlain(obj, env);
  if (Array.isArray(plain)) {
    const v = plain[Math.floor(idx)];
    if (v === undefined) throw new ExprError('分量越界：[' + idx + ']');
    return v;
  }
  if (typeof plain === 'string') return plain[Math.floor(idx)] ?? '';
  throw new ExprError('该值不支持下标访问');
}

function makePropRef(env, comp, layer, path) {
  return { __propref: true, comp, layer, path, key: comp.id + ':' + layer.id + ':' + path };
}

function evalCall(node, env) {
  const callee = node.callee;
  const args = node.args.map(a => evalAST(a, env));
  // 方法调用：ref.valueAtTime(t) / thisComp.layer(name) / loopOut(...)
  if (callee.type === 'member') {
    const obj = evalAST(callee.obj, env);
    const name = callee.name;
    if (isRef(obj) && name === 'valueAtTime') {
      const t = args.length ? toNum(args[0], env) : env.time;
      return env.evalRefAt(obj, t);
    }
    if (isCompRefObj(obj) && name === 'valueAtTime') {
      const t = args.length ? toNum(args[0], env) : env.time;
      return env.evalRefAt(obj.ref, t)[obj.index];
    }
    if (isCompRef(obj) && name === 'layer') {
      const ident = args[0];
      let layer = null;
      if (typeof ident === 'number') layer = obj.comp.layers[obj.comp.layers.length - 1 - Math.floor(ident)] || obj.comp.layers[Math.floor(ident)];
      else layer = obj.comp.layers.find(l => l.name === String(toPlain(ident, env)));
      if (!layer) throw new ExprError('找不到图层：' + JSON.stringify(toPlain(ident, env)));
      return { __layerref: true, comp: obj.comp, layer };
    }
    if (isLayerRef(obj) && name === 'content') {
      throw new ExprError('content() 暂未支持，请使用 transform 下的属性');
    }
    throw new ExprError('未知方法：' + name);
  }
  if (callee.type === 'ident') {
    const fn = callee.v;
    return callFunction(fn, args, env);
  }
  const f = evalAST(callee, env);
  if (f && f.__fn) return callFunction(f.__fn, args, env);
  throw new ExprError('表达式不是可调用的函数');
}

function callFunction(fn, args, env) {
  const num = (i, def = 0) => args[i] === undefined ? def : toNum(args[i], env);
  switch (fn) {
    case 'wiggle': {
      const freq = num(0, 5);
      const ampRaw = args[1] === undefined ? 10 : args[1];
      const base = env.value;
      const seedBase = hashString(env.propKey + '|' + freq + '|' + JSON.stringify(toPlain(ampRaw, env)));
      const wave = (t, seed) =>
        noise1(t * freq, seed) * 0.55 + noise1(t * freq * 2.13 + 11.7, seed + 77) * 0.3 + noise1(t * freq * 4.37 + 31.1, seed + 191) * 0.15;
      if (Array.isArray(base)) {
        const amp = Array.isArray(toPlain(ampRaw, env)) ? toVec(ampRaw, env) : null;
        return base.map((v, d) => {
          const a = amp ? (amp[d] ?? amp[amp.length - 1]) : toNum(ampRaw, env);
          return v + a * wave(env.time + d * 0.37, seedBase + d * 1013);
        });
      }
      const amp = Array.isArray(toPlain(ampRaw, env)) ? toVec(ampRaw, env)[0] : toNum(ampRaw, env);
      return toNum(base, env) + amp * wave(env.time, seedBase);
    }
    case 'loopOut':
    case 'loopIn': {
      const type = args[0] !== undefined ? String(toPlain(args[0], env)) : 'cycle';
      return env.loopExtend(fn === 'loopOut' ? 'out' : 'in', type);
    }
    case 'linear': {
      let t, a, b, c, d;
      if (args.length >= 5) { t = num(0); a = num(1); b = num(2); c = args[3]; d = args[4]; }
      else if (args.length === 4) { t = env.time; a = num(0); b = num(1); c = args[2]; d = args[3]; }
      else throw new ExprError('linear 需要 4 或 5 个参数');
      let f = clamp((t - a) / ((b - a) || 1e-9), 0, 1);
      return mapRange(c, d, f, env);
    }
    case 'ease': {
      let t, a, b, c, d;
      if (args.length >= 5) { t = num(0); a = num(1); b = num(2); c = args[3]; d = args[4]; }
      else if (args.length === 4) { t = env.time; a = num(0); b = num(1); c = args[2]; d = args[3]; }
      else throw new ExprError('ease 需要 4 或 5 个参数');
      let f = clamp((t - a) / ((b - a) || 1e-9), 0, 1);
      f = f * f * (3 - 2 * f);
      return mapRange(c, d, f, env);
    }
    case 'clamp': {
      const v = args[0], lo = num(1, 0), hi = num(2, 1);
      if (Array.isArray(toPlain(v, env))) return toVec(v, env).map(x => clamp(x, lo, hi));
      return clamp(toNum(v, env), lo, hi);
    }
    case 'min': return Math.min(...args.map(a => toNum(a, env)));
    case 'max': return Math.max(...args.map(a => toNum(a, env)));
    case 'abs': { const v = args[0]; return Array.isArray(toPlain(v, env)) ? toVec(v, env).map(Math.abs) : Math.abs(toNum(v, env)); }
    case 'sin': return Math.sin(toNum(args[0], env));
    case 'cos': return Math.cos(toNum(args[0], env));
    case 'tan': return Math.tan(toNum(args[0], env));
    case 'asin': return Math.asin(clamp(toNum(args[0], env), -1, 1));
    case 'acos': return Math.acos(clamp(toNum(args[0], env), -1, 1));
    case 'atan': return Math.atan(toNum(args[0], env));
    case 'atan2': return Math.atan2(toNum(args[0], env), toNum(args[1], env));
    case 'sqrt': return Math.sqrt(Math.max(0, toNum(args[0], env)));
    case 'pow': return Math.pow(toNum(args[0], env), toNum(args[1], env));
    case 'exp': return Math.exp(toNum(args[0], env));
    case 'log': return Math.log(Math.max(1e-9, toNum(args[0], env)));
    case 'floor': return Math.floor(toNum(args[0], env));
    case 'ceil': return Math.ceil(toNum(args[0], env));
    case 'round': return Math.round(toNum(args[0], env));
    case 'sign': return Math.sign(toNum(args[0], env));
    case 'radians': return toNum(args[0], env) * Math.PI / 180;
    case 'degrees': return toNum(args[0], env) * 180 / Math.PI;
    case 'length': { const v = toVec(args[0], env); return Math.hypot(...v); }
    case 'normalize': { const v = toVec(args[0], env); const l = Math.hypot(...v) || 1; return v.map(x => x / l); }
    case 'dot': { const a = toVec(args[0], env), b = toVec(args[1], env); return a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0); }
    case 'cross': { const a = toVec(args[0], env), b = toVec(args[1], env); return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    case 'lerp': { const a = args[0], b = args[1], t = num(2); return mapRange(a, b, t, env); }
    default: throw new ExprError('未知函数：' + fn + '()');
  }
}

function mapRange(c, d, f, env) {
  const cp = toPlain(c, env), dp = toPlain(d, env);
  if (Array.isArray(cp) || Array.isArray(dp)) {
    const cv = toVec(c, env), dv = toVec(d, env);
    const n = Math.max(cv.length, dv.length);
    const out = [];
    for (let i = 0; i < n; i++) out.push(lerp(cv[i] ?? 0, dv[i] ?? cv[cv.length - 1] ?? 0, f));
    return out;
  }
  return lerp(toNum(c, env), toNum(d, env), f);
}

export const EXPR_FUNCTIONS = ['wiggle', 'loopOut', 'loopIn', 'linear', 'ease', 'clamp', 'min', 'max', 'abs', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sqrt', 'pow', 'exp', 'log', 'floor', 'ceil', 'round', 'sign', 'radians', 'degrees', 'length', 'normalize', 'dot', 'cross', 'lerp'];
