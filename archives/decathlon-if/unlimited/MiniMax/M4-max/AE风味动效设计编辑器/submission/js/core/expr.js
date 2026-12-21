/* 表达式：词法/语法分析 + 求值。
 * 支持：数值、字符串、数组、算术/比较/逻辑/三元、成员访问、下标、函数调用；
 * time / value / wiggle / loopOut / loopIn / linear / ease / valueAtTime / 图层与属性引用等。
 */
(function () {
  'use strict';
  const AE = window.AE, U = AE.U;
  const E = (AE.Expr = {});

  /* ---------------- 词法 ---------------- */
  const PUNCT = ['<=', '>=', '==', '!=', '&&', '||', '+', '-', '*', '/', '%', '^', '(', ')', '[', ']', ',', '.', '?', ':', '<', '>', '!', ';', '='];
  function tokenize(src) {
    const toks = [];
    let i = 0;
    const n = src.length;
    while (i < n) {
      const c = src[i];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        let j = i;
        while (j < n && /[0-9.]/.test(src[j])) j++;
        if (j < n && (src[j] === 'e' || src[j] === 'E')) { let k = j + 1; if (src[k] === '+' || src[k] === '-') k++; if (/[0-9]/.test(src[k] || '')) { j = k; while (j < n && /[0-9]/.test(src[j])) j++; } }
        const v = parseFloat(src.slice(i, j));
        if (!isFinite(v)) throw new Error('第 ' + (i + 1) + ' 列：无效数字');
        toks.push({ t: 'num', v, p: i }); i = j; continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1, s = '';
        while (j < n && src[j] !== c) { if (src[j] === '\\') { s += src[j + 1]; j += 2; } else s += src[j++]; }
        if (j >= n) throw new Error('第 ' + (i + 1) + ' 列：字符串未闭合');
        toks.push({ t: 'str', v: s, p: i }); i = j + 1; continue;
      }
      if (/[A-Za-z_$]/.test(c)) {
        let j = i;
        while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++;
        toks.push({ t: 'id', v: src.slice(i, j), p: i }); i = j; continue;
      }
      let found = null;
      for (const p of PUNCT) if (src.startsWith(p, i)) { found = p; break; }
      if (!found) throw new Error('第 ' + (i + 1) + ' 列：无法识别的字符 "' + c + '"');
      toks.push({ t: 'op', v: found, p: i }); i += found.length;
    }
    toks.push({ t: 'eof', v: '', p: n });
    return toks;
  }

  /* ---------------- 语法（Pratt） ---------------- */
  const BIN = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6, '^': 8 };
  function parse(src) {
    const toks = tokenize(src);
    let pos = 0;
    const peek = () => toks[pos], next = () => toks[pos++];
    const expect = (v) => { const t = next(); if (t.t !== 'op' || t.v !== v) throw new Error('第 ' + (t.p + 1) + ' 列：此处应为 "' + v + '"'); return t; };
    function expr(minPrec) {
      let left = unary();
      for (;;) {
        const t = peek();
        if (t.t === 'op' && t.v === '?' && minPrec <= 0) {
          next();
          const a = expr(0);
          expect(':');
          const b = expr(0);
          left = { k: 'ternary', c: left, a, b };
          continue;
        }
        if (t.t !== 'op' || !(t.v in BIN) || BIN[t.v] < minPrec) break;
        next();
        const right = expr(t.v === '^' ? BIN[t.v] : BIN[t.v] + 1);
        left = { k: 'bin', op: t.v, a: left, b: right };
      }
      return left;
    }
    function unary() {
      const t = peek();
      if (t.t === 'op' && (t.v === '-' || t.v === '!')) { next(); return { k: 'un', op: t.v, a: unary() }; }
      if (t.t === 'op' && t.v === '+') { next(); return unary(); }
      return postfix();
    }
    function postfix() {
      let e = primary();
      for (;;) {
        const t = peek();
        if (t.t === 'op' && t.v === '.') { next(); const id = next(); if (id.t !== 'id') throw new Error('第 ' + (id.p + 1) + ' 列：属性名应为标识符'); e = { k: 'member', o: e, name: id.v }; }
        else if (t.t === 'op' && t.v === '[') { next(); const idx = expr(0); expect(']'); e = { k: 'index', o: e, i: idx }; }
        else if (t.t === 'op' && t.v === '(') { next(); const args = []; if (!(peek().t === 'op' && peek().v === ')')) { for (;;) { args.push(expr(0)); if (peek().t === 'op' && peek().v === ',') { next(); continue; } break; } } expect(')'); e = { k: 'call', f: e, args }; }
        else break;
      }
      return e;
    }
    function primary() {
      const t = next();
      if (t.t === 'num') return { k: 'num', v: t.v };
      if (t.t === 'str') return { k: 'str', v: t.v };
      if (t.t === 'id') return { k: 'id', v: t.v };
      if (t.t === 'op' && t.v === '(') { const e = expr(0); expect(')'); return e; }
      if (t.t === 'op' && t.v === '[') { const items = []; if (!(peek().t === 'op' && peek().v === ']')) { for (;;) { items.push(expr(0)); if (peek().t === 'op' && peek().v === ',') { next(); continue; } break; } } expect(']'); return { k: 'array', items }; }
      throw new Error('第 ' + (t.p + 1) + ' 列：意外的 "' + (t.v || '结尾') + '"');
    }
    // 多条语句用分号分隔；"名字 = 表达式" 为局部变量赋值，最后一条语句的值是结果
    const stmts = [];
    for (;;) {
      let e = expr(0);
      if (peek().t === 'op' && peek().v === '=') {
        const eq = next();
        if (e.k !== 'id') throw new Error('第 ' + (eq.p + 1) + ' 列：赋值号左边应为变量名');
        e = { k: 'assign', name: e.v, v: expr(0) };
      }
      stmts.push(e);
      if (peek().t === 'op' && peek().v === ';') { next(); continue; }
      break;
    }
    if (peek().t !== 'eof') throw new Error('第 ' + (peek().p + 1) + ' 列：多余的内容 "' + peek().v + '"');
    return stmts.length === 1 ? stmts[0] : { k: 'seq', items: stmts };
  }
  const cache = new Map();
  E.parse = (src) => {
    let a = cache.get(src);
    if (!a) { a = parse(src); if (cache.size > 400) cache.clear(); cache.set(src, a); }
    return a;
  };
  E.check = (src) => { try { E.parse(src); return null; } catch (e) { return e.message; } };

  /* ---------------- 求值 ---------------- */
  const isArr = Array.isArray;
  const map2 = (a, b, f) => { const n = Math.max(a.length, b.length), o = new Array(n); for (let i = 0; i < n; i++) o[i] = f(a[i] === undefined ? 0 : a[i], b[i] === undefined ? 0 : b[i]); return o; };
  const map1 = (a, f) => a.map(f);
  function binop(op, a, b) {
    if (typeof a === 'string' || typeof b === 'string') {
      if (op === '+') return String(a) + String(b);
      if (op === '==') return a === b;
      if (op === '!=') return a !== b;
      throw new Error('字符串不支持运算符 ' + op);
    }
    if (typeof a === 'boolean') a = a ? 1 : 0;
    if (typeof b === 'boolean') b = b ? 1 : 0;
    const aa = isArr(a), ba = isArr(b);
    if (aa && ba) {
      if (op === '+') return map2(a, b, (x, y) => x + y);
      if (op === '-') return map2(a, b, (x, y) => x - y);
      if (op === '*') return map2(a, b, (x, y) => x * y);
      if (op === '/') return map2(a, b, (x, y) => x / y);
      if (op === '^') return map2(a, b, (x, y) => Math.pow(x, y));
      if (op === '%') return map2(a, b, (x, y) => x % y);
      if (op === '==') return a.length === b.length && a.every((x, i) => x === b[i]);
      if (op === '!=') return !(a.length === b.length && a.every((x, i) => x === b[i]));
      return map2(a, b, (x, y) => (binop(op, x, y) ? 1 : 0));
    }
    if (aa || ba) {
      const arr = aa ? a : b, s = aa ? b : a;
      if (op === '+') return map1(arr, (x) => x + s);
      if (op === '-') return aa ? map1(arr, (x) => x - s) : map1(arr, (x) => s - x);
      if (op === '*') return map1(arr, (x) => x * s);
      if (op === '/') return aa ? map1(arr, (x) => x / s) : map1(arr, (x) => s / x);
      if (op === '^') return aa ? map1(arr, (x) => Math.pow(x, s)) : map1(arr, (x) => Math.pow(s, x));
      if (op === '%') return aa ? map1(arr, (x) => x % s) : map1(arr, (x) => s % x);
      return map1(arr, (x) => (binop(op, aa ? x : s, aa ? s : x) ? 1 : 0));
    }
    switch (op) {
      case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b;
      case '%': return a % b; case '^': return Math.pow(a, b);
      case '<': return a < b; case '>': return a > b; case '<=': return a <= b; case '>=': return a >= b;
      case '==': return a === b; case '!=': return a !== b;
      case '&&': return a && b ? 1 : 0; case '||': return a || b ? 1 : 0;
    }
    throw new Error('未知运算符 ' + op);
  }
  const truthy = (v) => (isArr(v) ? v.some((x) => x) : !!v && v !== 0);
  // 属性引用在需要值的地方自动取当前时刻的值
  const val = (v) => (v instanceof PropRef ? v._get(null) : v);

  // 属性引用：参与运算时取当前时刻的最终值
  class PropRef {
    constructor(get, name) { this._get = get; this._at = null; this.name = name || ''; }
    get value() { return this._get(null); }
    valueAtTime(t) { return this._get(t); }
    get numKeys() { return this._info ? this._info().numKeys : 0; }
    key(i) { const inf = this._info ? this._info() : null; if (!inf) return 0; const k = inf.keys[Math.round(i) - 1]; return k ? inf.valueAt(k.t) : 0; }
    velocity(t) { const h = 1 / 120, a = this._get(t === undefined ? null : t - h), b = this._get(t === undefined ? null : t + h); return isArr(a) ? map2(a, b, (x, y) => (y - x) / (2 * h)) : (b - a) / (2 * h); }
  }
  E.PropRef = PropRef;

  function evalNode(n, env) {
    switch (n.k) {
      case 'num': return n.v;
      case 'assign': { const v = val(evalNode(n.v, env)); env.vars[n.name] = v; return v; }
      case 'seq': { let r; for (const it of n.items) r = evalNode(it, env); return r; }
      case 'str': return n.v;
      case 'array': return n.items.map((x) => { const v = val(evalNode(x, env)); if (typeof v !== 'number') throw new Error('数组元素必须是数值'); return v; });
      case 'id': {
        if (n.v === 'time') return env.time;
        if (n.v === 'value') return env.value;
        if (n.v === 'index') return env.index;
        if (n.v === 'thisLayer') return env.thisLayer;
        if (n.v === 'thisComp') return env.thisComp;
        if (n.v === 'thisProperty') return env.thisProperty;
        if (n.v in env.vars) return env.vars[n.v];
        if (n.v in env.funcs) return env.funcs[n.v];
        if (typeof Math[n.v] === 'number') return Math[n.v];
        throw new Error('未定义的标识符 "' + n.v + '"');
      }
      case 'un': { const v = val(evalNode(n.a, env)); return n.op === '-' ? (isArr(v) ? map1(v, (x) => -x) : -v) : (truthy(v) ? 0 : 1); }
      case 'bin': return binop(n.op, val(evalNode(n.a, env)), val(evalNode(n.b, env)));
      case 'ternary': return val(truthy(evalNode(n.c, env)) ? evalNode(n.a, env) : evalNode(n.b, env));
      case 'index': { const o = val(evalNode(n.o, env)), i = val(evalNode(n.i, env)); if (isArr(o)) { const k = Math.round(i); if (k < 0 || k >= o.length) throw new Error('下标 ' + k + ' 超出范围'); return o[k]; } if (o && o._index) return o._index(i); throw new Error('该值不支持下标'); }
      case 'member': {
        const o = evalNode(n.o, env), name = n.name;
        if (o instanceof PropRef) return o._member ? o._member(name) : o[name];
        if (isArr(o)) {
          if (name === 'length') return o.length;
          if (name === 'x') return o[0]; if (name === 'y') return o[1]; if (name === 'z') return o[2];
          throw new Error('数组没有属性 "' + name + '"');
        }
        if (o === null || o === undefined) throw new Error('无法读取空值的属性 "' + name + '"');
        if (typeof o === 'object' || typeof o === 'function') { if (name in o) return o[name]; if (o._member) return o._member(name); }
        if (typeof o === 'string' && name === 'length') return o.length;
        throw new Error('没有属性 "' + name + '"');
      }
      case 'call': {
        const f = evalNode(n.f, env);
        const args = n.args.map((a) => val(evalNode(a, env)));
        if (f instanceof PropRef) return f._get(null);
        if (typeof f === 'function') return f.apply(null, args);
        if (f && typeof f._call === 'function') return f._call(args);
        throw new Error('该值不可调用');
      }
    }
    throw new Error('未知语法节点');
  }
  E.eval = (src, env) => val(evalNode(E.parse(src), env));
  // 把结果规整为属性类型
  E.coerce = (v, type) => {
    if (type === 'num' || type === 'int') { if (typeof v === 'boolean') return v ? 1 : 0; if (isArr(v)) v = v[0]; const n = Number(v); if (!isFinite(n)) throw new Error('表达式结果不是有效数值'); return type === 'int' ? Math.round(n) : n; }
    if (type === 'bool') return truthy(v);
    if (type === 'str') return String(v);
    if (type === 'vec2' || type === 'vec3' || type === 'color') {
      const n = type === 'vec2' ? 2 : type === 'vec3' ? 3 : 4;
      if (typeof v === 'number') v = [v, v, v, v];
      if (!isArr(v)) throw new Error('表达式结果应为数组');
      const o = [];
      for (let i = 0; i < n; i++) { const x = Number(v[i] === undefined ? (i === 3 ? 1 : v[v.length - 1] || 0) : v[i]); if (!isFinite(x)) throw new Error('表达式结果含无效数值'); o.push(x); }
      if (type === 'color') o[3] = U.clamp(o[3], 0, 1);
      return o;
    }
    return v;
  };
})();
