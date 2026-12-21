// expr.js — expression tokenizer / parser / evaluator (AE subset)
import { clamp, lerp, smoothNoise } from './util.js';

export class ExprError extends Error { constructor(msg, cycle = false) { super(msg); this.cycle = cycle; } }

// ---------- tokenizer ----------
const TT = { num: 'num', str: 'str', id: 'id', op: 'op', punct: 'punct' };
function tokenize(src) {
  const toks = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i; while (j < src.length && /[0-9.eE+-]/.test(src[j]) && (src[j] !== '+' && src[j] !== '-' || /[eE]/.test(src[j - 1]))) j++;
      const s = src.slice(i, j); const n = parseFloat(s);
      if (isNaN(n)) throw new ExprError('数字解析失败: ' + s);
      toks.push({ t: TT.num, v: n }); i = j; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, s = '';
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') { s += src[j + 1]; j += 2; } else { s += src[j]; j++; } }
      toks.push({ t: TT.str, v: s }); i = j + 1; continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i; while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++;
      toks.push({ t: TT.id, v: src.slice(i, j) }); i = j; continue;
    }
    const three = src.slice(i, i + 3), two = src.slice(i, i + 2);
    if (['===', '!=='].includes(three)) { toks.push({ t: TT.op, v: three }); i += 3; continue; }
    if (['==', '!=', '<=', '>=', '&&', '||', '++', '--'].includes(two)) { toks.push({ t: TT.op, v: two }); i += 2; continue; }
    if ('+-*/%<>?:.,()[]{}'.includes(c)) { toks.push({ t: TT.punct, v: c }); i++; continue; }
    throw new ExprError('无法识别的字符: ' + c);
  }
  toks.push({ t: 'eof', v: null });
  return toks;
}

// ---------- parser (Pratt) ----------
export function parse(src) {
  const toks = tokenize(src); let pos = 0;
  const peek = () => toks[pos], next = () => toks[pos++];
  function parseExpr() { return parseTernary(); }
  function parseTernary() {
    let c = parseOr();
    if (peek().v === '?') { next(); const a = parseExpr(); if (next().v !== ':') throw new ExprError('缺少 :'); const b = parseExpr(); c = { k: '?:', c, a, b }; }
    return c;
  }
  function bin(name, sub, ops) {
    return function () {
      let l = sub();
      while (ops.includes(peek().v)) { const op = next().v; const r = sub(); l = { k: name, op, l, r }; }
      return l;
    };
  }
  const parseMul = bin('mul', parseUnary, ['*', '/', '%']);
  const parseAdd = bin('add', parseMul, ['+', '-']);
  const parseRel = bin('rel', parseAdd, ['<', '<=', '>', '>=']);
  const parseEq = bin('eq', parseRel, ['==', '===', '!=', '!==']);
  const parseAnd = bin('and', parseEq, ['&&']);
  const parseOr = bin('or', parseAnd, ['||']);
  function parseUnary() {
    if (peek().v === '-') { next(); return { k: 'neg', e: parseUnary() }; }
    if (peek().v === '!') { next(); return { k: 'not', e: parseUnary() }; }
    return parsePostfix();
  }
  function parsePostfix() {
    let e = parsePrimary();
    for (;;) {
      const t = peek();
      if (t.v === '.') { next(); const id = next(); if (id.t !== TT.id) throw new ExprError('缺少属性名'); e = { k: 'member', o: e, m: id.v }; }
      else if (t.v === '[') { next(); const idx = parseExpr(); if (next().v !== ']') throw new ExprError('缺少 ]'); e = { k: 'index', o: e, i: idx }; }
      else if (t.v === '(') { next(); const args = []; if (peek().v !== ')') { for (;;) { args.push(parseExpr()); if (peek().v === ',') { next(); continue; } break; } } if (next().v !== ')') throw new ExprError('缺少 )'); e = { k: 'call', f: e, args }; }
      else break;
    }
    return e;
  }
  function parsePrimary() {
    const t = next();
    if (t.t === TT.num) return { k: 'num', v: t.v };
    if (t.t === TT.str) return { k: 'str', v: t.v };
    if (t.v === '(') { const e = parseExpr(); if (next().v !== ')') throw new ExprError('缺少 )'); return e; }
    if (t.v === '[') { const arr = []; if (peek().v !== ']') { for (;;) { arr.push(parseExpr()); if (peek().v === ',') { next(); continue; } break; } } if (next().v !== ']') throw new ExprError('缺少 ]'); return { k: 'arr', arr }; }
    if (t.t === TT.id) return { k: 'id', v: t.v };
    throw new ExprError('意外的记号: ' + t.v);
  }
  const ast = parseExpr();
  if (peek().t !== 'eof') throw new ExprError('表达式末尾有多余内容');
  return ast;
}

// ---------- evaluator ----------
// scope: { vars: Map, call(name,args), getVar(name), hooks }
export function evaluate(ast, scope) {
  switch (ast.k) {
    case 'num': return ast.v;
    case 'str': return ast.v;
    case 'arr': return ast.arr.map(a => evaluate(a, scope));
    case 'id': {
      if (ast.v in Math && typeof Math[ast.v] === 'number') return Math[ast.v];
      const v = scope.getVar(ast.v);
      if (v === undefined) throw new ExprError('未知标识符: ' + ast.v);
      return v;
    }
    case 'member': {
      const o = evaluate(ast.o, scope);
      return getMember(o, ast.m, scope);
    }
    case 'index': {
      const o = evaluate(ast.o, scope);
      const i = evaluate(ast.i, scope);
      if (Array.isArray(o)) {
        if (typeof i === 'string') return getMember(o, i, scope);
        return o[Math.floor(i)];
      }
      if (o && typeof o === 'object' && !(o instanceof PropRef)) return o[i];
      throw new ExprError('无法索引该值');
    }
    case 'call': {
      if (ast.f.k === 'id') return scope.call(ast.f.v, ast.args.map(a => evaluate(a, scope)), ast.args, scope);
      if (ast.f.k === 'member') {
        const o = evaluate(ast.f.o, scope);
        const m = ast.f.m;
        const args = ast.args.map(a => evaluate(a, scope));
        if (o && o.__isLayerRef) return o.callProp(m, args, scope);
        if (o && o.__isCompRef) { const fn = o.get(m, scope); if (typeof fn === 'function') return fn(...args); throw new ExprError('合成没有方法: ' + m); }
        if (typeof o === 'object' && o !== null && typeof o[m] === 'function') return o[m](...args);
        throw new ExprError('对象没有方法: ' + m);
      }
      throw new ExprError('无法调用该值');
    }
    case 'neg': { const v = evaluate(ast.e, scope); return isArr(v) ? v.map(x => -x) : -v; }
    case 'not': return !evaluate(ast.e, scope);
    case 'or': return evaluate(ast.l, scope) || evaluate(ast.r, scope);
    case 'and': return evaluate(ast.l, scope) && evaluate(ast.r, scope);
    case 'eq': { const l = evaluate(ast.l, scope), r = evaluate(ast.r, scope); return ast.op === '==' || ast.op === '===' ? eqv(l, r) : !eqv(l, r); }
    case 'rel': { const l = num(evaluate(ast.l, scope)), r = num(evaluate(ast.r, scope)); return ast.op === '<' ? l < r : ast.op === '<=' ? l <= r : ast.op === '>' ? l > r : l >= r; }
    case 'add': case 'mul': {
      const l = evaluate(ast.l, scope), r = evaluate(ast.r, scope);
      return arith(ast.op, l, r);
    }
    case '?:': return evaluate(ast.c, scope) ? evaluate(ast.a, scope) : evaluate(ast.b, scope);
  }
  throw new ExprError('未知语法节点');
}
function isArr(v) { return Array.isArray(v); }
function num(v) { if (Array.isArray(v)) return v[0] || 0; return v; }
function eqv(a, b) { if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => x === b[i]); return a === b; }
function arith(op, l, r) {
  if (Array.isArray(l) || Array.isArray(r)) {
    const a = Array.isArray(l) ? l : [l], b = Array.isArray(r) ? r : [r];
    const n = Math.max(a.length, b.length);
    const o = new Array(n);
    for (let i = 0; i < n; i++) {
      const x = a[Math.min(i, a.length - 1)], y = b[Math.min(i, b.length - 1)];
      o[i] = op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : op === '/' ? x / y : x % y;
    }
    return o;
  }
  return op === '+' ? l + r : op === '-' ? l - r : op === '*' ? l * r : op === '/' ? l / r : l % r;
}
function getMember(o, m, scope) {
  if (o === null || o === undefined) throw new ExprError('对空值取属性 .' + m);
  if (Array.isArray(o)) {
    if (m === 'length') return o.length;
    if (m === 'x' || m === '0') return o[0]; if (m === 'y' || m === '1') return o[1];
    if (m === 'z' || m === '2') return o[2]; if (m === 'w' || m === '3') return o[3];
    if (m === 'value') return o;
    throw new ExprError('数组没有属性: ' + m);
  }
  if (o instanceof PropRef) return o.get(m, scope);
  if (o.__isLayerRef) return o.get(m, scope);
  if (o.__isCompRef) return o.get(m, scope);
  if (typeof o === 'object') {
    if (m in o) return o[m];
    throw new ExprError('对象没有属性: ' + m);
  }
  if (typeof o === 'number') { if (m === 'toFixed') return o.toFixed.bind(o); }
  throw new ExprError('无法对值取属性: ' + m);
}

// ---------- refs ----------
export class PropRef {
  // wraps a model property; reads evaluate at scope time
  constructor(evalFn) { this.evalFn = evalFn; }
  get(m, scope) {
    if (m === 'value') return this.evalFn(scope.time);
    if (m === 'valueAtTime') return (t) => this.evalFn(t);
    throw new ExprError('属性不支持 .' + m);
  }
}
