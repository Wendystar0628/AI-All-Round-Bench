/* 表达式：词法 / 语法分析 / 求值。支持 time、value、wiggle、loopOut、linear、ease、
   跨图层属性引用、向量分量、valueAtTime 等；循环引用与错误给出提示并退回关键帧值。 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, A = FM.A;
  const X = FM.X = {};

  // ---------------- 词法 ----------------
  function tokenize(src) {
    const toks = []; let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        const m = /^(0x[0-9a-fA-F]+|\d*\.?\d+(?:[eE][+-]?\d+)?)/.exec(src.slice(i));
        toks.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue;
      }
      if (c === '"' || c === "'") {
        let s = ''; i++;
        while (i < src.length && src[i] !== c) { if (src[i] === '\\') { i++; s += src[i] === 'n' ? '\n' : src[i]; } else s += src[i]; i++; }
        i++; toks.push({ t: 'str', v: s }); continue;
      }
      if (/[A-Za-z_$]/.test(c)) { const m = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(src.slice(i)); toks.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
      const two = src.substr(i, 2);
      if (['==', '!=', '<=', '>=', '&&', '||', '===', '!=='].indexOf(two) >= 0) { toks.push({ t: 'op', v: two }); i += 2; continue; }
      if ('+-*/%<>!?:.,()[];='.indexOf(c) >= 0) { toks.push({ t: 'op', v: c }); i++; continue; }
      throw new Error('无法识别的字符 "' + c + '"（第 ' + (i + 1) + ' 个字符）');
    }
    toks.push({ t: 'eof' });
    return toks;
  }

  // ---------------- 语法 ----------------
  function parse(src) {
    const toks = tokenize(src); let p = 0;
    const peek = () => toks[p], next = () => toks[p++];
    const isOp = (v) => peek().t === 'op' && peek().v === v;
    const expect = (v) => { const t = next(); if (t.t !== 'op' || t.v !== v) throw new Error('语法错误：此处应为 "' + v + '"'); return t; };
    function program() {
      const stmts = [];
      while (peek().t !== 'eof') { stmts.push(stmt()); if (isOp(';')) next(); else break; }
      if (peek().t !== 'eof') throw new Error('语法错误：多余的 "' + (peek().v || '') + '"');
      if (!stmts.length) throw new Error('表达式为空');
      return stmts;
    }
    function stmt() {
      if (peek().t === 'id' && toks[p + 1] && toks[p + 1].t === 'op' && toks[p + 1].v === '=') { const name = next().v; next(); return { k: 'assign', name: name, e: expr() }; }
      return expr();
    }
    function expr() { return cond(); }
    function cond() {
      const c = or();
      if (isOp('?')) { next(); const a = expr(); expect(':'); const b = cond(); return { k: 'cond', c: c, a: a, b: b }; }
      return c;
    }
    function bin(level) {
      const levels = [['||'], ['&&'], ['==', '!=', '===', '!=='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
      if (level >= levels.length) return unary();
      let e = bin(level + 1);
      for (;;) { const o = levels[level].find((x) => isOp(x)); if (!o) break; next(); e = { k: 'bin', op: o, a: e, b: bin(level + 1) }; }
      return e;
    }
    function or() { return bin(0); }
    function unary() {
      if (isOp('-') || isOp('!') || isOp('+')) { const o = next().v; return { k: 'un', op: o, e: unary() }; }
      return postfix();
    }
    function postfix() {
      let e = primary();
      for (;;) {
        if (isOp('.')) { next(); const id = next(); if (id.t !== 'id') throw new Error('语法错误："." 之后应为属性名'); e = { k: 'member', o: e, name: id.v }; }
        else if (isOp('[')) { next(); const ix = expr(); expect(']'); e = { k: 'index', o: e, ix: ix }; }
        else if (isOp('(')) {
          next(); const args = [];
          if (!isOp(')')) { args.push(expr()); while (isOp(',')) { next(); args.push(expr()); } }
          expect(')'); e = { k: 'call', o: e, args: args };
        } else break;
      }
      return e;
    }
    function primary() {
      const t = next();
      if (t.t === 'num') return { k: 'num', v: t.v };
      if (t.t === 'str') return { k: 'str', v: t.v };
      if (t.t === 'id') return { k: 'id', name: t.v };
      if (t.t === 'op' && t.v === '(') { const e = expr(); expect(')'); return e; }
      if (t.t === 'op' && t.v === '[') { const items = []; if (!isOp(']')) { items.push(expr()); while (isOp(',')) { next(); items.push(expr()); } } expect(']'); return { k: 'arr', items: items }; }
      throw new Error('语法错误：意外的 "' + (t.v || '结尾') + '"');
    }
    return program();
  }
  X.parse = parse;
  const astCache = new Map();
  X.compile = function (src) {
    let a = astCache.get(src);
    if (!a) { a = parse(src); if (astCache.size > 400) astCache.clear(); astCache.set(src, a); }
    return a;
  };

  // ---------------- 引用对象 ----------------
  function ref(o) { o.__ref = true; return o; }

  function PropRef(prop, layerRef, ctx, pre) { this.prop = prop; this.layerRef = layerRef; this.ctx = ctx; this.pre = !!pre; }
  PropRef.prototype.value = function () { return FM.E.propValue(this.ctx, this.layerRef.layer, this.prop, this.ctx.time); };
  PropRef.prototype.valueAtTime = function (t) {
    if (this.pre) return A.keyValueAt(this.prop, t);
    return FM.E.propValue(this.ctx, this.layerRef.layer, this.prop, t, true);
  };
  PropRef.prototype.get = function (name) {
    const v = this.value();
    if (Array.isArray(v)) {
      const i = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 }[name];
      if (i !== undefined) return v[i] === undefined ? 0 : v[i];
      if (name === 'length') return v.length;
    }
    if (name === 'value') return v;
    throw new Error('属性没有分量 "' + name + '"');
  };
  PropRef.prototype.call = function (args) {
    const name = args[0];
    if (name === 'valueAtTime') return this.valueAtTime(+args[1] || 0);
    if (name === 'velocity') return A.speedAt(this.prop, this.ctx.time, this.ctx);
    if (name === 'numKeys') return this.prop.keys.length;
    if (name === 'key') { const k = this.prop.keys[Math.round(+args[1] || 1) - 1]; if (!k) throw new Error('没有第 ' + args[1] + ' 个关键帧'); return { time: k.t, value: k.v }; }
    if (name === 'loopOut') return loopOut(this.prop, this.ctx.time, args[1] || 'cycle', args[2] || 0, false);
    if (name === 'loopIn') return loopOut(this.prop, this.ctx.time, args[1] || 'cycle', args[2] || 0, true);
    return this.get(name);
  };
  function propRef(prop, layerRef, ctx, pre) { return ref(new PropRef(prop, layerRef, ctx, pre)); }

  function GroupRef(obj, layerRef, ctx, kind, node) { this.obj = obj; this.layerRef = layerRef; this.ctx = ctx; this.kind = kind; this.node = node; }
  GroupRef.prototype.get = function (name) {
    const o = this.obj;
    if (this.kind === 'transform') {
      if (name === 'anchorPoint') return propRef(o.anchor, this.layerRef, this.ctx);
      if (o[name]) return propRef(o[name], this.layerRef, this.ctx);
    } else if (this.kind === 'material') {
      if (o[name]) return propRef(o[name], this.layerRef, this.ctx);
    } else {
      if (o[name] && M.isProp(o[name])) return propRef(o[name], this.layerRef, this.ctx);
      if (name === 'pin' || name === 'pins') return ref({ call: (a) => { const pins = o.pins || []; const i = Math.round(+a[0] || 1) - 1, p = pins[i]; if (!p) throw new Error('没有第 ' + a[0] + ' 个图钉'); return ref(new PinRef(p, this.layerRef, this.ctx, this.node, i)); } });
      if (name === 'anchor') return o._anchor || [0, 0, 0];
    }
    throw new Error('"' + this.kind + '" 中没有 "' + name + '"');
  };
  GroupRef.prototype.call = function (args) { return this.get(String(args[0])); };
  function PinRef(pin, layerRef, ctx, node, index) { this.pin = pin; this.layerRef = layerRef; this.ctx = ctx; this.node = node; this.index = index; }
  PinRef.prototype.get = function (name) {
    if (name === 'anchor') return FM.N.pinAnchor(this.ctx, this.layerRef ? this.layerRef.comp : this.ctx.comp, this.node, this.index);
    if (name === 'position' || name === 'radius' || name === 'strength' || name === 'bulge') return propRef(this.pin[name], this.layerRef, this.ctx);
    throw new Error('图钉没有 "' + name + '"');
  };
  PinRef.prototype.call = function (args) { return this.get(String(args[0])); };

  function LayerRef(comp, layer, ctx) { this.comp = comp; this.layer = layer; this.ctx = ctx; }
  LayerRef.prototype.value = function () { throw new Error('"' + this.layer.name + '" 是图层，不能直接当作数值'); };
  LayerRef.prototype.get = function (name) {
    const L = this.layer, ctx = this.ctx;
    switch (name) {
      case 'name': return L.name;
      case 'index': return this.comp.layers.indexOf(L) + 1;
      case 'time': return ctx.time;
      case 'inPoint': return L.inPoint || 0;
      case 'outPoint': return L.outPoint === null ? this.comp.duration : L.outPoint;
      case 'width': return this.comp.width; case 'height': return this.comp.height;
      case 'enabled': return !!L.enabled;
      case 'transform': return ref(new GroupRef(L.transform, this, ctx, 'transform', L));
      case 'position': return propRef(L.transform.position, this, ctx);
      case 'anchorPoint': return propRef(L.transform.anchor, this, ctx);
      case 'rotation': return propRef(L.transform.rotation, this, ctx);
      case 'scale': return propRef(L.transform.scale, this, ctx);
      case 'opacity': return propRef(L.transform.opacity, this, ctx);
      case 'material': if (!L.material) throw new Error('图层没有材质'); return ref(new GroupRef(L.material, this, ctx, 'material', L));
      case 'parent': { const p = M.layerById(this.comp, L.parentId); if (!p) throw new Error('图层没有父级'); return ref(new LayerRef(this.comp, p, ctx)); }
      case 'hasParent': return !!M.layerById(this.comp, L.parentId);
      case 'effect': return ref({ call: (a) => { const fx = findByNameOrIndex(L.effects, a[0]); if (!fx) throw new Error('找不到效果 "' + a[0] + '"'); return ref(new GroupRef(fx.params, this, ctx, 'effect', fx)); } });
      case 'mask': return ref({ call: (a) => { const mk = findByNameOrIndex(L.masks, a[0]); if (!mk) throw new Error('找不到蒙版 "' + a[0] + '"'); return ref(new GroupRef(mk, this, ctx, 'mask', mk)); } });
      case 'content': return ref({ call: (a) => { const it = findByNameOrIndex(L.contents || [], a[0]); if (!it) throw new Error('找不到形状内容 "' + a[0] + '"'); return ref(new GroupRef(it, this, ctx, 'content', it)); } });
      case 'node': return ref({ call: (a) => { const nd = findByNameOrIndex(this.comp.nodeGraph.nodes, a[0]); if (!nd) throw new Error('找不到节点 "' + a[0] + '"'); return ref(new GroupRef(nd.params, this, ctx, 'node', nd)); } });
      case 'text': return ref(new GroupRef(L.text || {}, this, ctx, 'text', L));
      case 'light': return ref(new GroupRef(L.light || {}, this, ctx, 'light', L));
      case 'fov': case 'focusDistance': case 'aperture': case 'direction':
        if (L[name]) return propRef(L[name], this, ctx); break;
    }
    if (L[name] && M.isProp(L[name])) return propRef(L[name], this, ctx);
    throw new Error('图层 "' + L.name + '" 没有属性 "' + name + '"');
  };
  LayerRef.prototype.call = function (args) { return this.get(String(args[0])); };
  function findByNameOrIndex(arr, key) {
    if (typeof key === 'number') return arr[key - 1] || arr[key] || null;
    return arr.find((x) => x.name === key) || null;
  }

  function CompRef(comp, ctx) { this.comp = comp; this.ctx = ctx; }
  CompRef.prototype.get = function (name) {
    if (name === 'layer') return ref({ call: (a) => { const L = findByNameOrIndex(this.comp.layers, a[0]); if (!L) throw new Error('找不到图层 "' + a[0] + '"'); return ref(new LayerRef(this.comp, L, this.ctx)); } });
    if (name === 'width') return this.comp.width;
    if (name === 'height') return this.comp.height;
    if (name === 'duration') return this.comp.duration;
    if (name === 'frameDuration') return 1 / this.comp.fps;
    if (name === 'time') return this.ctx.time;
    if (name === 'numLayers') return this.comp.layers.length;
    if (name === 'field') return ref({ call: (a) => { const f = findByNameOrIndex(this.comp.fields, a[0]); if (!f) throw new Error('找不到场 "' + a[0] + '"'); return ref(new GroupRef(f, null, this.ctx, 'field', f)); } });
    throw new Error('合成没有 "' + name + '"');
  };
  CompRef.prototype.call = function (args) { return this.get(String(args[0])); };
  CompRef.prototype.value = function () { throw new Error('合成不能当作数值'); };

  // ---------------- 内置函数 ----------------
  function toArr(v, n) { return Array.isArray(v) ? v : new Array(n || 1).fill(v); }
  function arith(op, a, b) {
    if (Array.isArray(a) || Array.isArray(b)) {
      const n = Math.max(Array.isArray(a) ? a.length : 0, Array.isArray(b) ? b.length : 0), x = toArr(a, n), y = toArr(b, n), o = new Array(n);
      for (let i = 0; i < n; i++) o[i] = op(x[i] === undefined ? 0 : x[i], y[i] === undefined ? 0 : y[i]);
      return o;
    }
    return op(a, b);
  }
  const ADD = (a, b) => a + b, SUB = (a, b) => a - b, MUL = (a, b) => a * b, DIV = (a, b) => a / b;
  function loopOut(prop, t, type, n, isIn) {
    const ks = prop.keys;
    if (!ks || ks.length < 2) return A.keyValueAt(prop, t);
    const end = ks.length - 1, start = n > 0 ? Math.max(0, end - n) : 0;
    const t0 = ks[start].t, t1 = ks[end].t, span = t1 - t0;
    if (span <= 0) return A.keyValueAt(prop, t);
    if (type === 'continue') {
      if (isIn ? t >= t0 : t <= t1) return A.keyValueAt(prop, t);
      const h = 1e-3, tt = isIn ? t0 + h : t1 - h;
      const a = A.keyValueAt(prop, tt), b = A.keyValueAt(prop, isIn ? t0 : t1), s = (t - (isIn ? t0 : t1)) / h;
      return A.lerpValue(a, b, 1 + s);
    }
    if (isIn) {
      if (t >= t0) return A.keyValueAt(prop, t);
      const k = Math.ceil((t0 - t) / span), r = k * span - (t0 - t);
      if (type === 'pingpong') return A.keyValueAt(prop, k % 2 === 0 ? t0 + r : t1 - r);
      if (type === 'offset') return A.lerpValue(A.keyValueAt(prop, t0 + r), A.keyValueAt(prop, t1), k);
      return A.keyValueAt(prop, t0 + r);
    }
    if (t <= t1) return A.keyValueAt(prop, t);
    const k = Math.floor((t - t0) / span), r = (t - t0) - k * span;
    if (type === 'pingpong') return A.keyValueAt(prop, k % 2 === 0 ? t0 + r : t1 - r);
    if (type === 'offset') return A.lerpValue(A.keyValueAt(prop, t0 + r), A.keyValueAt(prop, t1), k);
    return A.keyValueAt(prop, t0 + r);
  }
  X.loopOut = loopOut;

  function makeEnv(ctx, prop, t, base, layerRef) {
    const seed0 = U.strHash((prop && prop._pid) || 'prop');
    const env = { vars: {}, seed: seed0, rnd: U.rng(seed0), ctx: ctx, prop: prop, t: t, base: base, layerRef: layerRef };
    const P = prop ? propRef(prop, layerRef, ctx, true) : null;
    const num = (v, d) => (typeof v === 'number' ? v : Array.isArray(v) ? v[0] : d);
    const env2 = {
      time: t, value: base,
      thisComp: ref(new CompRef(ctx.comp, ctx)), thisLayer: layerRef, thisProperty: P, thisProject: { name: ctx.project.name },
      Math: {
        abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, min: Math.min, max: Math.max, pow: Math.pow,
        sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, atan: Math.atan, atan2: Math.atan2, exp: Math.exp,
        log: Math.log, sign: Math.sign, hypot: Math.hypot, trunc: Math.trunc, PI: Math.PI, E: Math.E,
        random: () => env.rnd(),
      },
      wiggle: function (freq, amp, oct, mult, tt) {
        oct = num(oct, 1) || 1; mult = num(mult, 0.5); tt = num(tt, t);
        const dim = Array.isArray(amp) ? amp.length : (Array.isArray(base) ? base.length : 1);
        const out = new Array(dim);
        for (let d = 0; d < dim; d++) {
          const a0 = Array.isArray(amp) ? (amp[d] === undefined ? amp[0] : amp[d]) : amp;
          let s = 0, a = 1, f = freq;
          for (let o = 0; o < oct; o++) { s += a * U.noise1(tt * f + d * 17.31 + o * 5.7, env.seed + d * 101 + o * 13); a *= mult; f *= 2; }
          out[d] = a0 * s;
        }
        return dim === 1 ? out[0] : out;
      },
      loopOut: (type, n) => loopOut(prop, t, type || 'cycle', n || 0, false),
      loopIn: (type, n) => loopOut(prop, t, type || 'cycle', n || 0, true),
      linear: (tt, a, b, c, d) => { const u = U.clamp((num(tt, t) - a) / ((b - a) || 1e-9), 0, 1); return arith((x, y) => x + (y - x) * u, c, d); },
      ease: (tt, a, b, c, d) => { const u = U.smooth((num(tt, t) - a) / ((b - a) || 1e-9)); return arith((x, y) => x + (y - x) * u, c, d); },
      easeIn: (tt, a, b, c, d) => { const u = U.clamp((num(tt, t) - a) / ((b - a) || 1e-9), 0, 1); return arith((x, y) => x + (y - x) * u * u, c, d); },
      easeOut: (tt, a, b, c, d) => { const u = U.clamp((num(tt, t) - a) / ((b - a) || 1e-9), 0, 1); return arith((x, y) => x + (y - x) * (1 - (1 - u) * (1 - u)), c, d); },
      clamp: (x, a, b) => arith((p, q, r) => U.clamp(p, q, r), x, [a, b]),
      smooth: (x, w) => { if (!prop) return x; w = num(w, 0.2); const n = 5; let s = 0; for (let i = 0; i < n; i++) s += A.keyValueAt(prop, t - w + (2 * w * i) / (n - 1)); return arith((p) => p / n, s); },
      noise: (x, y, z) => (y === undefined ? U.noise1(x, env.seed) : U.noise3(x, y, z || 0, env.seed)),
      random: (a, b) => { const r = env.rnd(); if (a === undefined) return r; if (Array.isArray(a)) return a[Math.min(a.length - 1, Math.floor(r * a.length))]; return a + ((b === undefined ? 1 : b) - a) * r; },
      seedRandom: (s) => { env.seed = (U.strHash((prop && prop._pid) || 'p') ^ Math.round(num(s, 0) * 1000)) | 0; env.rnd = U.rng(env.seed); return 0; },
      length: (v) => (typeof v === 'number' ? Math.abs(v) : U.v3.len(v)),
      add: (a, b) => arith(ADD, a, b), sub: (a, b) => arith(SUB, a, b), mul: (a, b) => arith(MUL, a, b), div: (a, b) => arith(DIV, a, b),
      dot: (a, b) => U.v3.dot(a, b), cross: (a, b) => U.v3.cross(a, b), normalize: (a) => (typeof a === 'number' ? Math.sign(a) : U.v3.norm(a)),
      toFixed: (v, d) => arith((x) => +x.toFixed(d || 0), v),
      valueAtTime: (tt) => (P ? P.valueAtTime(tt) : base),
      velocity: () => (prop ? A.speedAt(prop, t, ctx) : 0),
      numKeys: () => (prop ? prop.keys.length : 0),
      radiansToDegrees: (r) => r / U.DEG, degreesToRadians: (d) => d * U.DEG,
      comp: (name) => { const c = ctx.project.comps.find((x) => x.name === name); if (!c) throw new Error('找不到合成 "' + name + '"'); return ref(new CompRef(c, FM.E.context(ctx.project, c.id, t))); },
    };
    env.fns = env2;
    return env;
  }

  function val(x) {
    if (x && x.__ref) { if (x.value) return x.value(); throw new Error('引用对象不能作为数值'); }
    return x;
  }
  function member(o, name) {
    if (o && o.__ref) return o.get(name);
    if (Array.isArray(o)) {
      const i = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 }[name];
      if (i !== undefined) return o[i] === undefined ? 0 : o[i];
      if (name === 'length') return o.length;
      throw new Error('数组没有分量 "' + name + '"');
    }
    if (o && typeof o === 'object') { if (name in o) return o[name]; throw new Error('对象没有属性 "' + name + '"'); }
    if (typeof o === 'number' && name === 'x') return o;
    throw new Error('无法读取 "' + name + '"');
  }
  function ev(n, env) {
    switch (n.k) {
      case 'num': return n.v;
      case 'str': return n.v;
      case 'arr': return n.items.map((x) => val(ev(x, env)));
      case 'id': {
        if (Object.prototype.hasOwnProperty.call(env.vars, n.name)) return env.vars[n.name];
        if (n.name in env.fns) return env.fns[n.name];
        throw new Error('未定义的标识符 "' + n.name + '"');
      }
      case 'assign': { const v = ev(n.e, env); env.vars[n.name] = v; return v; }
      case 'member': return member(ev(n.o, env), n.name);
      case 'index': { const o = ev(n.o, env), ix = val(ev(n.ix, env)); if (o && o.__ref && o.call) return o.call([ix]); if (Array.isArray(o)) { const v = o[Math.round(ix)]; return v === undefined ? 0 : v; } if (o && typeof o === 'object') return member(o, String(ix)); throw new Error('无法索引'); }
      case 'call': {
        const o = ev(n.o, env), args = n.args.map((x) => ev(x, env));
        if (o && o.__ref && o.call) return o.call(args.map(val));
        if (typeof o === 'function') return o.apply(null, args.map(val));
        throw new Error('该值不可调用');
      }
      case 'bin': {
        const op = n.op;
        if (op === '&&') return val(ev(n.a, env)) ? val(ev(n.b, env)) : 0;
        if (op === '||') { const a = val(ev(n.a, env)); return a ? a : val(ev(n.b, env)); }
        const a = val(ev(n.a, env)), b = val(ev(n.b, env));
        switch (op) {
          case '+': return arith(ADD, a, b); case '-': return arith(SUB, a, b);
          case '*': return arith(MUL, a, b); case '/': return arith(DIV, a, b);
          case '%': return arith((x, y) => x % y, a, b);
          case '==': case '===': return a === b || (typeof a === 'number' && typeof b === 'number' && a === b) ? 1 : 0;
          case '!=': case '!==': return a !== b ? 1 : 0;
          case '<': return a < b ? 1 : 0; case '>': return a > b ? 1 : 0;
          case '<=': return a <= b ? 1 : 0; case '>=': return a >= b ? 1 : 0;
        }
        throw new Error('未知运算符 ' + op);
      }
      case 'un': { const a = val(ev(n.e, env)); if (n.op === '-') return arith((x) => -x, a); if (n.op === '!') return a ? 0 : 1; return a; }
      case 'cond': return val(ev(n.c, env)) ? ev(n.a, env) : ev(n.b, env);
    }
    throw new Error('无法求值');
  }

  // 求值入口：出错时记录到 prop._err 并退回关键帧值
  X.evaluate = function (src, ctx, prop, t, base) {
    try {
      if (!ctx || !ctx.comp) throw new Error('缺少求值上下文');
      const ast = X.compile(src);
      const layerRef = ref(new LayerRef(ctx.comp, ctx.layer, ctx));
      const env = makeEnv(ctx, prop, t, base, layerRef);
      let r = ev(ast[ast.length - 1], env);
      r = val(r);
      if (Array.isArray(base)) {
        if (typeof r === 'number') r = base.map(() => r);
        else if (Array.isArray(r)) { if (r.length < base.length) { const o = base.slice(); for (let i = 0; i < r.length; i++) o[i] = r[i]; r = o; } }
        else throw new Error('表达式结果类型与属性不符');
      } else if (typeof base === 'number') {
        if (Array.isArray(r)) r = r[0];
        if (typeof r !== 'number' || !isFinite(r)) throw new Error('表达式结果不是有限数值');
      }
      prop._err = null;
      return r;
    } catch (e) {
      if (e && e.cycle) { if (e.props.indexOf(prop) < 0) e.props.push(prop); e.props.forEach((p) => { p._err = e.message; }); throw e; }
      prop._err = (e && e.message) || String(e);
      return base;
    }
  };
  X.check = function (src) { try { X.compile(src); return null; } catch (e) { return e.message; } };
})();
