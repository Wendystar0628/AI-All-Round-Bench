/* 显式续延的树形虚拟机：
 * - 每个任务（程序实例）拥有自己的帧链、续延链、运行位置，可在任意节点边界挂起；
 * - 状态全部是普通数据，可整体序列化（快照）；
 * - 每个语法节点求值计 1 个逻辑工作单位，内置函数按结果规模加计；
 * - 调用 sys.* 会陷入（trap）并把控制权交还给所属内核，由内核程序分发。
 */
(function (root) {
  'use strict';
  var NOS = root.NOS = root.NOS || {};
  var VFrame = NOS.VFrame, VFn = NOS.VFn, VBi = NOS.VBi, VNs = NOS.VNs;
  var sizeOf = NOS.sizeOf;

  var K = {
    SEQ: 1, BIN1: 2, BIN2: 3, UN: 4, AND1: 5, AND2: 6, OR1: 7, OR2: 8, CND: 9, IF: 10,
    LOOPCOND: 11, LOOPBODY: 12, LOOPSTEP: 13, LOOPINIT: 14, ARR: 15, OBJ: 16, IDX1: 17, IDX2: 18,
    SID1: 19, SID2: 20, SID3: 21, DOT: 22, SDOT1: 23, SDOT2: 24, CALL1: 25, CALL2: 26, ASG: 27,
    RET: 28, FNRET: 29, VDC: 30, TRY: 31, END: 32, EXP: 33, THR: 34, FORIN: 35, INVOKE: 36, DEL1: 37, DEL2: 38, PINC1: 39, PINC2: 40
  };

  function terr(code, msg) { var e = new Error(msg); e.code = code; return e; }

  // ---------- 内存计量 ----------
  NOS.memAlloc = function (sys, n) { return true; };
  NOS.memFree = function (sys, n) { };
  NOS.chargeMem = function (task, n) {
    if (n <= 0) return;
    if (task.sys && !NOS.memAlloc(task.sys, n)) {
      task.mem += n;
      throw terr('ENOMEM', '内存配额不足：需要 ' + n + ' 字节');
    }
    task.mem += n;
  };

  // ---------- 取值 ----------
  function readVar(env, d, s) { while (d-- > 0) env = env.p; return env.s[s]; }
  function writeVar(env, d, s, v) { while (d-- > 0) env = env.p; env.s[s] = v; }

  function typeOf(v) {
    if (v === null) return 'object';
    if (v === undefined) return 'undefined';
    var t = typeof v;
    if (t === 'object') return (v instanceof VFn || v instanceof VBi) ? 'function' : 'object';
    return t;
  }
  function truthy(v) {
    if (v === null || v === undefined || v === false) return false;
    if (v === 0 || v === '') return false;
    if (typeof v === 'number' && v !== v) return false;
    return true;
  }
  function numOf(v) {
    if (typeof v === 'number') return v;
    if (v === null) return 0;
    if (v === undefined) return NaN;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') { var n = Number(v); return n; }
    return NaN;
  }
  function looseEq(a, b) {
    if (a === b) return true;
    if (a === null || a === undefined) return (b === null || b === undefined);
    if (typeof a === 'number' && typeof b === 'string') return a === Number(b);
    if (typeof a === 'string' && typeof b === 'number') return Number(a) === b;
    if (typeof a === 'boolean') return looseEq(Number(a), b);
    if (typeof b === 'boolean') return looseEq(a, Number(b));
    return false;
  }
  function binop(task, op, l, r) {
    switch (op) {
      case '+':
        if (typeof l === 'string' || typeof r === 'string') {
          var s = NOS.toStr(l) + NOS.toStr(r);
          NOS.chargeMem(task, 24 + s.length * 2);
          return s;
        }
        return numOf(l) + numOf(r);
      case '-': return numOf(l) - numOf(r);
      case '*': return numOf(l) * numOf(r);
      case '/': return numOf(l) / numOf(r);
      case '%': return numOf(l) % numOf(r);
      case '==': return looseEq(l, r);
      case '!=': return !looseEq(l, r);
      case '===': return l === r;
      case '!==': return l !== r;
      case '&': return (numOf(l) | 0) & (numOf(r) | 0);
      case '|': return (numOf(l) | 0) | (numOf(r) | 0);
      case '^': return (numOf(l) | 0) ^ (numOf(r) | 0);
      case '<<': return (numOf(l) | 0) << (numOf(r) | 0);
      case '>>': return (numOf(l) | 0) >> (numOf(r) | 0);
      case '<': return (typeof l === 'string' && typeof r === 'string') ? l < r : numOf(l) < numOf(r);
      case '>': return (typeof l === 'string' && typeof r === 'string') ? l > r : numOf(l) > numOf(r);
      case '<=': return (typeof l === 'string' && typeof r === 'string') ? l <= r : numOf(l) <= numOf(r);
      case '>=': return (typeof l === 'string' && typeof r === 'string') ? l >= r : numOf(l) >= numOf(r);
    }
    throw terr('EOP', '未知运算符 ' + op);
  }

  function bindMethod(m, recv) { return new VBi(m.n, m.f, true, recv); }

  function getProp(task, v, key) {
    if (v === null || v === undefined) throw terr('ENULL', '空值访问 .' + key);
    var t = typeof v;
    if (t === 'string') {
      if (key === 'length') return v.length;
      var m = NOS.getMethod(v, key); if (m) return bindMethod(m, v);
      return undefined;
    }
    if (t === 'number') { var m2 = NOS.getMethod(v, key); if (m2) return bindMethod(m2, v); return undefined; }
    if (t === 'boolean') return undefined;
    if (Array.isArray(v)) {
      if (key === 'length') return v.length;
      if (typeof key === 'number') return v[key];
      var m3 = NOS.getMethod(v, key); if (m3) return bindMethod(m3, v);
      return undefined;
    }
    if (v instanceof VNs) { var p = v.props[key]; return p; }
    if (v instanceof VBi || v instanceof VFn || v instanceof VFrame) return undefined;
    return v[key];
  }
  function setProp(task, v, key, val) {
    if (v === null || v === undefined) throw terr('ENULL', '空值赋值 .' + key);
    if (typeof v !== 'object') throw terr('ENOTOBJ', '不能给基本类型设置属性');
    if (Array.isArray(v)) {
      if (typeof key === 'number' && key >= v.length) NOS.chargeMem(task, (key - v.length + 1) * 16);
      v[key] = val; return val;
    }
    if (v instanceof VNs || v instanceof VBi || v instanceof VFn || v instanceof VFrame) throw terr('ENOTOBJ', '不能修改内置对象');
    if (!(key in v)) NOS.chargeMem(task, 32);
    v[key] = val; return val;
  }
  function getIdx(task, o, k) {
    if (o === null || o === undefined) throw terr('ENULL', '空值下标访问');
    if (Array.isArray(o)) {
      var i = k;
      if (typeof i === 'string') { var n = Number(i); if (n === Math.floor(n)) i = n; }
      return o[i];
    }
    if (typeof o === 'string') return o.charAt(numOf(k));
    if (typeof o === 'object') return o[k];
    return undefined;
  }

  // ---------- 快速路径（无系统调用、无用户函数调用的纯表达式子树） ----------
  function fastCheck(prog, id, calls, depth) {
    if (depth > 60) return false;
    var n = prog.nodes[id];
    switch (n.t) {
      case 'num': case 'str': case 'lit': case 'var': return true;
      case 'asg': return fastCheck(prog, n.v, calls, depth + 1);
      case 'un': return fastCheck(prog, n.e, calls, depth + 1);
      case 'bin': case 'and': case 'or':
        return fastCheck(prog, n.l, calls, depth + 1) && fastCheck(prog, n.r, calls, depth + 1);
      case 'cnd':
        return fastCheck(prog, n.c, calls, depth + 1) && fastCheck(prog, n.a, calls, depth + 1) && fastCheck(prog, n.b, calls, depth + 1);
      case 'idx': return fastCheck(prog, n.o, calls, depth + 1) && fastCheck(prog, n.k, calls, depth + 1);
      case 'sid': return fastCheck(prog, n.o, calls, depth + 1) && fastCheck(prog, n.k, calls, depth + 1) && fastCheck(prog, n.v, calls, depth + 1);
      case 'dot': return fastCheck(prog, n.o, calls, depth + 1);
      case 'sdot': return fastCheck(prog, n.o, calls, depth + 1) && fastCheck(prog, n.v, calls, depth + 1);
      case 'arr': case 'obj':
        for (var i = 0; i < n.e.length; i++) if (!fastCheck(prog, n.e[i], calls, depth + 1)) return false;
        return true;
      case 'call':
        if (n.f.t !== 'dot' && n.f.t !== 'var') return false;
        if (!fastCheck(prog, n.f, calls, depth + 1)) return false;
        for (var j = 0; j < n.a.length; j++) if (!fastCheck(prog, n.a[j], calls, depth + 1)) return false;
        calls.push(id);
        return true;
      default: return false;
    }
  }
  function computeFast(prog, id) {
    var n = prog.nodes[id];
    if (n.fx !== undefined) return n.fx;
    n.fx = null;
    var calls = [];
    var ok = fastCheck(prog, id, calls, 0);
    n.fx = ok ? { calls: calls } : null;
    return n.fx;
  }

  var BAIL = { bail: 1 };

  function fastEval(task, id, env) {
    var prog = task.prog, nodes = prog.nodes, n = nodes[id];
    task.fc++;
    switch (n.t) {
      case 'num': case 'str': case 'lit': return n.v;
      case 'var': return readVar(env, n.d, n.s);
      case 'asg': { var v = fastEval(task, n.v, env); if (v === BAIL) return BAIL; writeVar(env, n.d, n.s, v); return v; }
      case 'un': {
        var e = fastEval(task, n.e, env); if (e === BAIL) return BAIL;
        if (n.o === '!') return !truthy(e);
        if (n.o === '-') return -numOf(e);
        if (n.o === '+') return +numOf(e);
        return typeOf(e);
      }
      case 'bin': {
        var l = fastEval(task, n.l, env); if (l === BAIL) return BAIL;
        var r = fastEval(task, n.r, env); if (r === BAIL) return BAIL;
        return binop(task, n.o, l, r);
      }
      case 'and': { var a1 = fastEval(task, n.l, env); if (a1 === BAIL) return BAIL; if (!truthy(a1)) return a1; return fastEval(task, n.r, env); }
      case 'or': { var o1 = fastEval(task, n.l, env); if (o1 === BAIL) return BAIL; if (truthy(o1)) return o1; return fastEval(task, n.r, env); }
      case 'cnd': { var c = fastEval(task, n.c, env); if (c === BAIL) return BAIL; return fastEval(task, truthy(c) ? n.a : n.b, env); }
      case 'idx': { var o = fastEval(task, n.o, env); if (o === BAIL) return BAIL; var k = fastEval(task, n.k, env); if (k === BAIL) return BAIL; return getIdx(task, o, k); }
      case 'sid': { var o2 = fastEval(task, n.o, env); if (o2 === BAIL) return BAIL; var k2 = fastEval(task, n.k, env); if (k2 === BAIL) return BAIL; var v2 = fastEval(task, n.v, env); if (v2 === BAIL) return BAIL; return setProp(task, o2, k2, v2); }
      case 'dot': { var od = fastEval(task, n.o, env); if (od === BAIL) return BAIL; return getProp(task, od, n.k); }
      case 'sdot': { var os = fastEval(task, n.o, env); if (os === BAIL) return BAIL; var vs = fastEval(task, n.v, env); if (vs === BAIL) return BAIL; return setProp(task, os, n.k, vs); }
      case 'arr': {
        var arr = [];
        for (var i = 0; i < n.e.length; i++) { var it = fastEval(task, n.e[i], env); if (it === BAIL) return BAIL; arr.push(it); }
        NOS.chargeMem(task, 32 + arr.length * 16);
        return arr;
      }
      case 'obj': {
        var obj = {};
        for (var j = 0; j < n.e.length; j++) { var ov = fastEval(task, n.e[j], env); if (ov === BAIL) return BAIL; obj[n.k[j]] = ov; }
        NOS.chargeMem(task, 40 + n.e.length * 32);
        return obj;
      }
      case 'call': {
        var f = fastEval(task, n.f, env); if (f === BAIL) return BAIL;
        if (!(f instanceof VBi) || !f.pure) return BAIL;
        var args = [];
        for (var m = 0; m < n.a.length; m++) { var av = fastEval(task, n.a[m], env); if (av === BAIL) return BAIL; args.push(av); }
        return f.f(task, args, f.r);
      }
    }
    return BAIL;
  }

  function verifyCalls(task, fx, env) {
    var nodes = task.prog.nodes;
    for (var i = 0; i < fx.calls.length; i++) {
      var n = nodes[fx.calls[i]];
      var f = fastEval(task, n.f, env);
      if (f === BAIL || !(f instanceof VBi) || !f.pure) return false;
    }
    return true;
  }

  // ---------- 任务 ----------
  function declsOf(prog, fnIndex) {
    if (!prog.decls) prog.decls = {};
    if (prog.decls[fnIndex]) return prog.decls[fnIndex];
    var r = [];
    for (var i = 0; i < prog.fns.length; i++) if (prog.fns[i].owner === fnIndex && prog.fns[i].slot >= 0) r.push(i);
    prog.decls[fnIndex] = r;
    return r;
  }

  function newFrame(task, prog, fnIndex, parent) {
    var f = prog.fns[fnIndex];
    var frame = new VFrame(new Array(f.ns), parent);
    var d = declsOf(prog, fnIndex);
    for (var i = 0; i < d.length; i++) frame.s[prog.fns[d[i]].slot] = new VFn(d[i], frame, prog.fns[d[i]].name);
    return frame;
  }

  function createTask(sys, prog, name, args, tid) {
    var t = {
      sys: sys, prog: prog, name: name || prog.name, tid: tid || 0,
      node: prog.main, env: null, k: null, ret: undefined,
      status: 'ready', trap: null, err: null,
      mem: 0, steps: 0, fuel: 0, line: 0, fc: 0,
      args: args === undefined ? [] : args, result: undefined, isKernel: false, lastGC: 0
    };
    var g = new VFrame(new Array(prog.gs), null);
    var G = NOS.GLOBAL_BUILTINS;
    for (var i = 0; i < prog.globals.length; i++) {
      var nm = prog.globals[i];
      if (nm === 'ARGS' || nm === 'arguments') g.s[i] = t.args;
      else if (G[nm]) g.s[i] = G[nm];
      else if (nm === 'sys') g.s[i] = NOS.SYS_NS;
      else if (nm === 'exec') g.s[i] = NOS.EXEC_NS;
      else if (nm === 'console') g.s[i] = NOS.CONSOLE_NS;
      else g.s[i] = undefined;
    }
    var d = declsOf(prog, -1);
    for (var j = 0; j < d.length; j++) g.s[prog.fns[d[j]].slot] = new VFn(d[j], g, prog.fns[d[j]].name);
    t.env = g; t.gframe = g;
    t.k = { kind: K.END, k: null, env: g };
    return t;
  }

  function raise(task, value) {
    var v = value;
    if (v instanceof Error) v = { err: v.message, code: v.code || 'EERR' };
    task.ret = undefined;
    var k = task.k;
    while (k) {
      if (k.kind === K.TRY && k.c >= 0) {
        task.k = k.k; task.env = k.env; task.node = k.c;
        writeVar(task.env, 0, k.s, v);
        return;
      }
      k = k.k;
    }
    task.node = -1;
    task.status = 'error';
    task.err = v;
  }

  function findLoop(task) {
    var k = task.k;
    while (k) { if (k.loop) return k; k = k.k; }
    return null;
  }

  function applyFn(task, kc, fn, args) {
    if (fn instanceof VBi) {
      if (fn.trap) {
        task.k = kc.k; task.trap = { name: fn.n, args: args }; task.status = 'trap';
        return;
      }
      if (fn.exec) {
        if (!task.isKernel) { raise(task, terr('EACCES', 'exec.* 只能由内核程序调用')); return; }
        var r;
        try { r = fn.f(task, args); } catch (e) { raise(task, e); return; }
        task.k = kc.k; task.env = kc.env; task.node = -1; task.ret = r; return;
      }
      var r2;
      try { r2 = fn.f(task, args, fn.r); } catch (e) { raise(task, e); return; }
      task.k = kc.k; task.env = kc.env; task.node = -1; task.ret = r2;
      return;
    }
    if (fn instanceof VFn) {
      var prog = task.prog;
      var frame = newFrame(task, prog, fn.i, fn.e);
      var f = prog.fns[fn.i];
      frame.s[0] = args;
      for (var i = 0; i < f.ps.length; i++) frame.s[f.ps[i]] = args[i];
      NOS.chargeMem(task, 32 + f.ns * 16);
      task.k = { kind: K.FNRET, k: kc.k, env: kc.env };
      task.env = frame; task.node = f.body;
      return;
    }
    raise(task, terr('ENOTFN', '不是可调用的函数'));
  }

  function stepOnce(task) {
    var prog = task.prog, nodes = prog.nodes, guard = 0;
    for (;;) {
      if (++guard > 12) return;
      if (task.node >= 0) {
        var id = task.node, n = nodes[id], env = task.env;
        task.line = n.ln;
        var fx = computeFast(prog, id);
        if (fx) {
          task.fc = 0;
          if (verifyCalls(task, fx, env)) {
            var fv;
            try { fv = fastEval(task, id, env); } catch (e) { raise(task, e); return; }
            if (fv !== BAIL) {
              task.fuel -= (task.fc - 1);
              task.node = -1; task.ret = fv;
              continue;
            }
          } else {
            n.fx = null;
          }
        }
        switch (n.t) {
          case 'num': case 'str': case 'lit': task.node = -1; task.ret = n.v; continue;
          case 'var': task.node = -1; task.ret = readVar(env, n.d, n.s); continue;
          case 'asg': task.k = { kind: K.ASG, k: task.k, env: env, d: n.d, s: n.s }; task.node = n.v; return;
          case 'arr':
            if (n.e.length === 0) { NOS.chargeMem(task, 32); task.node = -1; task.ret = []; continue; }
            task.k = { kind: K.ARR, k: task.k, env: env, items: n.e, i: 1, vals: [] };
            task.node = n.e[0]; return;
          case 'obj':
            if (n.e.length === 0) { NOS.chargeMem(task, 40); task.node = -1; task.ret = {}; continue; }
            task.k = { kind: K.OBJ, k: task.k, env: env, keys: n.k, items: n.e, i: 1, vals: [] };
            task.node = n.e[0]; return;
          case 'idx': task.k = { kind: K.IDX1, k: task.k, env: env, nid: id }; task.node = n.o; return;
          case 'sid': task.k = { kind: K.SID1, k: task.k, env: env, nid: id }; task.node = n.o; return;
          case 'dot': task.k = { kind: K.DOT, k: task.k, env: env, key: n.k }; task.node = n.o; return;
          case 'sdot': task.k = { kind: K.SDOT1, k: task.k, env: env, nid: id, key: n.k }; task.node = n.o; return;
          case 'call': task.k = { kind: K.CALL1, k: task.k, env: env, nid: id, args: [], i: 0 }; task.node = n.f; return;
          case 'bin': task.k = { kind: K.BIN1, k: task.k, env: env, nid: id }; task.node = n.l; return;
          case 'un': task.k = { kind: K.UN, k: task.k, env: env, nid: id }; task.node = n.e; return;
          case 'and': task.k = { kind: K.AND1, k: task.k, env: env, nid: id }; task.node = n.l; return;
          case 'or': task.k = { kind: K.OR1, k: task.k, env: env, nid: id }; task.node = n.l; return;
          case 'cnd': task.k = { kind: K.CND, k: task.k, env: env, nid: id }; task.node = n.c; return;
          case 'if': task.k = { kind: K.IF, k: task.k, env: env, nid: id }; task.node = n.c; return;
          case 'whl':
            task.k = { kind: K.LOOPCOND, k: task.k, env: env, loop: { k: task.k, env: env, c: n.c, b: n.b, s: -1 } };
            task.node = n.c; return;
          case 'for':
            if (n.i >= 0) { task.k = { kind: K.LOOPINIT, k: task.k, env: env, nid: id }; task.node = n.i; return; }
            task.k = { kind: K.LOOPCOND, k: task.k, env: env, loop: { k: task.k, env: env, c: n.c, b: n.b, s: n.s } };
            if (n.c >= 0) { task.node = n.c; return; }
            task.node = -1; task.ret = undefined; continue;
          case 'forin':
            task.k = { kind: K.FORIN, k: task.k, env: env, nid: id }; task.node = n.o; return;
          case 'blk':
            if (n.e.length === 0) { task.node = -1; task.ret = undefined; continue; }
            task.k = { kind: K.SEQ, k: task.k, env: env, stmts: n.e, i: 1 };
            task.node = n.e[0]; return;
          case 'vdc': {
            var nextDecl = -1;
            for (var di = 0; di < n.d.length; di++) if (n.d[di].v >= 0) { nextDecl = di; break; }
            if (nextDecl < 0) { task.node = -1; task.ret = undefined; continue; }
            task.k = { kind: K.VDC, k: task.k, env: env, decls: n.d, i: nextDecl };
            task.node = n.d[nextDecl].v; return;
          }
          case 'ret':
            if (n.v >= 0) { task.k = { kind: K.RET, k: task.k, env: env }; task.node = n.v; return; }
            task.k = { kind: K.RET, k: task.k, env: env }; task.node = -1; task.ret = undefined; continue;
          case 'brk': {
            var lk = findLoop(task);
            if (!lk) { raise(task, terr('EBRK', 'break 不在循环内')); return; }
            task.k = lk.loop.k; task.env = lk.loop.env; task.node = -1; task.ret = undefined; continue;
          }
          case 'cnt': {
            var ck = findLoop(task);
            if (!ck) { raise(task, terr('ECNT', 'continue 不在循环内')); return; }
            var lp = ck.loop;
            task.env = lp.env;
            if (lp.fi) { task.k = { kind: K.LOOPCOND, k: lp.k, env: lp.env, loop: lp }; task.node = -1; task.ret = undefined; continue; }
            if (lp.s >= 0) { task.k = { kind: K.LOOPSTEP, k: lp.k, env: lp.env, loop: lp }; task.node = lp.s; return; }
            task.k = { kind: K.LOOPCOND, k: lp.k, env: lp.env, loop: lp };
            if (lp.c < 0) { task.node = -1; task.ret = undefined; continue; }
            task.node = lp.c; return;
          }
          case 'fn': task.node = -1; task.ret = new VFn(n.i, env, prog.fns[n.i].name); continue;
          case 'try':
            task.k = { kind: K.TRY, k: task.k, env: env, c: n.c, s: n.s };
            task.node = n.b; return;
          case 'thr': task.k = { kind: K.THR, k: task.k, env: env }; task.node = n.v; return;
          case 'exp': task.k = { kind: K.EXP, k: task.k, env: env }; task.node = n.e; return;
          case 'del': task.k = { kind: K.DEL1, k: task.k, env: env, nid: id }; task.node = n.o; return;
          case 'pinc':
            if (n.d !== undefined) {
              var pv = readVar(env, n.d, n.s);
              writeVar(env, n.d, n.s, binop(task, n.o, pv, 1));
              task.node = -1; task.ret = pv; continue;
            }
            task.k = { kind: K.PINC1, k: task.k, env: env, nid: id }; task.node = n.o; return;
        }
        raise(task, terr('ENODE', '未知节点类型 ' + n.t));
        return;
      } else {
        var k = task.k;
        if (k === null) { task.status = 'done'; task.result = task.ret; return; }
        var v = task.ret;
        switch (k.kind) {
          case K.END: task.status = 'done'; task.result = v; task.k = null; return;
          case K.INVOKE: task.status = 'invoked'; task.k = null; return;
          case K.SEQ:
            if (k.i < k.stmts.length) { task.env = k.env; task.node = k.stmts[k.i++]; return; }
            task.k = k.k; task.env = k.env; task.ret = undefined; continue;
          case K.EXP: task.k = k.k; task.env = k.env; task.ret = undefined; continue;
          case K.PINC1: task.k = { kind: K.PINC2, k: k.k, env: k.env, nid: k.nid, o: v }; task.node = nodes[k.nid].k; return;
          case K.PINC2: {
            task.k = k.k; task.env = k.env;
            try {
              var oldv = getIdx(task, k.o, v);
              setProp(task, k.o, v, binop(task, nodes[k.nid].p, oldv, 1));
              task.ret = oldv;
            } catch (e8) { raise(task, e8); return; }
            task.node = -1; continue;
          }
          case K.DEL1: task.k = { kind: K.DEL2, k: k.k, env: k.env, o: v }; task.node = nodes[k.nid].k; return;
          case K.DEL2: {
            task.k = k.k; task.env = k.env;
            var delOk = false;
            try {
              if (Array.isArray(k.o) && typeof v === 'number') { k.o.splice(v, 1); delOk = true; }
              else if (k.o && typeof k.o === 'object' && !(k.o instanceof VNs)) { if (v in k.o) { delete k.o[v]; delOk = true; } }
            } catch (e7) { raise(task, e7); return; }
            task.ret = delOk; task.node = -1; continue;
          }
          case K.BIN1:
            task.k = { kind: K.BIN2, k: k.k, env: k.env, nid: k.nid, left: v };
            task.node = nodes[k.nid].r; return;
          case K.BIN2:
            task.k = k.k; task.env = k.env;
            try { task.ret = binop(task, nodes[k.nid].o, k.left, v); } catch (e) { raise(task, e); return; }
            task.node = -1; continue;
          case K.UN:
            task.k = k.k; task.env = k.env;
            var uo = nodes[k.nid].o;
            try {
              task.ret = uo === '!' ? !truthy(v) : (uo === '-' ? -numOf(v) : (uo === '+' ? +numOf(v) : typeOf(v)));
            } catch (e2) { raise(task, e2); return; }
            task.node = -1; continue;
          case K.AND1:
            if (!truthy(v)) { task.k = k.k; task.env = k.env; task.ret = v; task.node = -1; continue; }
            task.k = { kind: K.AND2, k: k.k, env: k.env, nid: k.nid };
            task.node = nodes[k.nid].r; return;
          case K.AND2: task.k = k.k; task.env = k.env; task.ret = v; task.node = -1; continue;
          case K.OR1:
            if (truthy(v)) { task.k = k.k; task.env = k.env; task.ret = v; task.node = -1; continue; }
            task.k = { kind: K.OR2, k: k.k, env: k.env, nid: k.nid };
            task.node = nodes[k.nid].r; return;
          case K.OR2: task.k = k.k; task.env = k.env; task.ret = v; task.node = -1; continue;
          case K.CND:
            task.k = k.k; task.env = k.env;
            task.node = truthy(v) ? nodes[k.nid].a : nodes[k.nid].b; return;
          case K.IF: {
            var ifn = nodes[k.nid];
            task.k = k.k; task.env = k.env;
            var branch = truthy(v) ? ifn.a : ifn.b;
            if (branch < 0) { task.ret = undefined; task.node = -1; continue; }
            task.node = branch; return;
          }
          case K.LOOPCOND: {
            var loop = k.loop;
            if (loop.fi) {
              if (loop.fi.i < loop.fi.keys.length) {
                writeVar(loop.env, 0, loop.fi.s, loop.fi.keys[loop.fi.i++]);
                task.k = { kind: K.LOOPBODY, k: loop.k, env: loop.env, loop: loop };
                task.env = loop.env; task.node = loop.b; return;
              }
              task.k = loop.k; task.env = loop.env; task.ret = undefined; task.node = -1; continue;
            }
            if (loop.c < 0 || truthy(v)) {
              task.k = { kind: K.LOOPBODY, k: loop.k, env: loop.env, loop: loop };
              task.env = loop.env; task.node = loop.b; return;
            }
            task.k = loop.k; task.env = loop.env; task.ret = undefined; task.node = -1; continue;
          }
          case K.LOOPBODY: {
            var lp2 = k.loop;
            if (lp2.fi) {
              task.k = { kind: K.LOOPCOND, k: lp2.k, env: lp2.env, loop: lp2 };
              task.env = lp2.env; task.ret = undefined; task.node = -1; continue;
            }
            if (lp2.s >= 0) {
              task.k = { kind: K.LOOPSTEP, k: lp2.k, env: lp2.env, loop: lp2 };
              task.env = lp2.env; task.node = lp2.s; return;
            }
            task.k = { kind: K.LOOPCOND, k: lp2.k, env: lp2.env, loop: lp2 };
            task.env = lp2.env;
            if (lp2.c < 0) { task.node = -1; task.ret = undefined; continue; }
            task.node = lp2.c; return;
          }
          case K.LOOPSTEP: {
            var lp3 = k.loop;
            task.k = { kind: K.LOOPCOND, k: lp3.k, env: lp3.env, loop: lp3 };
            task.env = lp3.env;
            if (lp3.c < 0) { task.node = -1; task.ret = undefined; continue; }
            task.node = lp3.c; return;
          }
          case K.LOOPINIT: {
            var fn2 = nodes[k.nid];
            task.k = { kind: K.LOOPCOND, k: k.k, env: k.env, loop: { k: k.k, env: k.env, c: fn2.c, b: fn2.b, s: fn2.s } };
            task.env = k.env;
            if (fn2.c >= 0) { task.node = fn2.c; return; }
            task.node = -1; task.ret = undefined; continue;
          }
          case K.FORIN: {
            var fin = nodes[k.nid];
            var keys = [];
            if (Array.isArray(v)) { for (var fi = 0; fi < v.length; fi++) keys.push(fi); }
            else if (v && typeof v === 'object') { for (var kk in v) keys.push(kk); }
            NOS.chargeMem(task, 32 + keys.length * 16);
            var loop2 = { k: k.k, env: k.env, c: -1, b: fin.b, s: -1, fi: { keys: keys, i: 0, s: fin.s } };
            task.k = { kind: K.LOOPCOND, k: k.k, env: k.env, loop: loop2 };
            task.env = k.env; task.node = -1; task.ret = undefined; continue;
          }
          case K.ARR:
            k.vals.push(v);
            if (k.i < k.items.length) { task.env = k.env; task.node = k.items[k.i++]; return; }
            NOS.chargeMem(task, 32 + k.vals.length * 16);
            task.k = k.k; task.env = k.env; task.ret = k.vals; task.node = -1; continue;
          case K.OBJ: {
            k.vals.push(v);
            if (k.i < k.items.length) { task.env = k.env; task.node = k.items[k.i++]; return; }
            var o = {};
            for (var oi = 0; oi < k.keys.length; oi++) o[k.keys[oi]] = k.vals[oi];
            NOS.chargeMem(task, 40 + k.keys.length * 32);
            task.k = k.k; task.env = k.env; task.ret = o; task.node = -1; continue;
          }
          case K.IDX1:
            task.k = { kind: K.IDX2, k: k.k, env: k.env, o: v };
            task.node = nodes[k.nid].k; return;
          case K.IDX2:
            task.k = k.k; task.env = k.env;
            try { task.ret = getIdx(task, k.o, v); } catch (e3) { raise(task, e3); return; }
            task.node = -1; continue;
          case K.SID1:
            task.k = { kind: K.SID2, k: k.k, env: k.env, nid: k.nid, o: v };
            task.node = nodes[k.nid].k; return;
          case K.SID2:
            task.k = { kind: K.SID3, k: k.k, env: k.env, nid: k.nid, o: k.o, key: v };
            task.node = nodes[k.nid].v; return;
          case K.SID3:
            task.k = k.k; task.env = k.env;
            try { task.ret = setProp(task, k.o, k.key, v); } catch (e4) { raise(task, e4); return; }
            task.node = -1; continue;
          case K.DOT:
            task.k = k.k; task.env = k.env;
            try { task.ret = getProp(task, v, k.key); } catch (e5) { raise(task, e5); return; }
            task.node = -1; continue;
          case K.SDOT1:
            task.k = { kind: K.SDOT2, k: k.k, env: k.env, key: k.key, o: v };
            task.node = nodes[k.nid].v; return;
          case K.SDOT2:
            task.k = k.k; task.env = k.env;
            try { task.ret = setProp(task, k.o, k.key, v); } catch (e6) { raise(task, e6); return; }
            task.node = -1; continue;
          case K.CALL1:
            if (nodes[k.nid].a.length === 0) { applyFn(task, k, v, []); return; }
            task.k = { kind: K.CALL2, k: k.k, env: k.env, nid: k.nid, fn: v, args: [], i: 0 };
            task.node = nodes[k.nid].a[0]; return;
          case K.CALL2: {
            var cargs = nodes[k.nid].a;
            k.args.push(v);
            if (k.i + 1 < cargs.length) { k.i++; task.env = k.env; task.node = cargs[k.i]; return; }
            applyFn(task, k, k.fn, k.args);
            return;
          }
          case K.ASG:
            writeVar(k.env, k.d, k.s, v);
            task.k = k.k; task.env = k.env; task.ret = v; task.node = -1; continue;
          case K.VDC: {
            writeVar(k.env, 0, k.decls[k.i].s, v);
            var nd = -1;
            for (var vi = k.i + 1; vi < k.decls.length; vi++) if (k.decls[vi].v >= 0) { nd = vi; break; }
            if (nd < 0) { task.k = k.k; task.env = k.env; task.ret = undefined; task.node = -1; continue; }
            k.i = nd; task.env = k.env; task.node = k.decls[nd].v; return;
          }
          case K.RET: {
            var c = k.k;
            while (c && c.kind !== K.FNRET) c = c.k;
            if (!c) { task.status = 'done'; task.result = v; task.k = null; return; }
            task.k = c.k; task.env = c.env; task.ret = v; task.node = -1; continue;
          }
          case K.FNRET: task.k = k.k; task.env = k.env; task.ret = v; task.node = -1; continue;
          case K.TRY: task.k = k.k; task.env = k.env; task.ret = v; task.node = -1; continue;
          case K.THR: task.k = k.k; raise(task, v); return;
        }
        raise(task, terr('EKONT', '未知续延 ' + k.kind));
        return;
      }
    }
  }

  function reconcileMem(task) {
    var seen = [];
    var total = 0;
    function walk(v, depth) {
      if (v === null || v === undefined) return;
      var t = typeof v;
      if (t !== 'object') { total += (t === 'string') ? 24 + v.length * 2 : 8; return; }
      if (seen.indexOf(v) >= 0) return;
      seen.push(v);
      task.fuel -= 1;
      if (Array.isArray(v)) { total += 32 + v.length * 16; if (depth > 0) for (var i = 0; i < v.length; i++) walk(v[i], depth - 1); return; }
      if (v instanceof VFrame) { total += 32 + v.s.length * 16; if (depth > 0) for (var j = 0; j < v.s.length; j++) walk(v.s[j], depth - 1); return; }
      if (v instanceof VFn) { total += 32; walk(v.e, depth - 1); return; }
      if (v instanceof VBi || v instanceof VNs) { total += 32; return; }
      var keys = Object.keys(v);
      total += 40 + keys.length * 16;
      if (depth > 0) for (var k = 0; k < keys.length; k++) walk(v[keys[k]], depth - 1);
    }
    walk(task.gframe, 8);
    walk(task.env, 8);
    var k = task.k;
    var guard = 0;
    while (k && guard++ < 20000) { walk(k, 6); k = k.k; }
    var delta = total - task.mem;
    if (delta < 0 && task.sys) NOS.memFree(task.sys, -delta);
    task.mem = total < 0 ? 0 : total;
    task.lastGC = task.steps;
  }

  function run(task, budget) {
    if (task.status === 'done' || task.status === 'error') {
      return { status: task.status, used: 0, err: task.err, trap: null };
    }
    task.fuel = budget;
    task.status = 'running';
    var guard = 0;
    while (task.fuel > 0) {
      if (task.status !== 'running') break;
      stepOnce(task);
      task.fuel -= 1;
      task.steps += 1;
      if (++guard > budget * 4 + 100000) { task.status = 'error'; task.err = { err: '单次时间片过长', code: 'Eguard' }; break; }
      if (task.steps - task.lastGC > 30000 && task.mem > 200000) {
        try { reconcileMem(task); } catch (e) { /* 内存计量失败不影响执行 */ }
      }
    }
    var used = budget - (task.fuel > 0 ? task.fuel : 0);
    if (task.fuel < 0) task.fuel = 0;
    if (task.status === 'running') task.status = 'ready';
    return { status: task.status === 'ready' ? 'budget' : task.status, used: used, trap: task.trap, err: task.err };
  }

  function taskReturn(task, v) {
    task.trap = null; task.node = -1; task.ret = v; task.status = 'ready';
  }
  function taskFail(task, msg, code) {
    task.trap = null; task.node = -1; task.ret = undefined;
    raise(task, terr(code || 'EERR', msg));
  }
  function taskKill(task) { task.trap = null; task.status = 'done'; task.k = null; task.node = -1; }

  // 供快照使用：任务的全部运行状态
  function taskState(task) {
    return {
      tid: task.tid, name: task.name, prog: { __prog: task.prog.hash }, args: task.args,
      node: task.node, env: task.env, gframe: task.gframe, k: task.k, ret: task.ret,
      status: task.status, trap: task.trap, err: task.err, mem: task.mem, steps: task.steps,
      line: task.line, isKernel: task.isKernel, result: task.result, lastGC: task.lastGC,
      own: task.ownSys ? task.ownSys.id : null
    };
  }
  function restoreTaskState(task, st, prog) {
    task.prog = prog; task.name = st.name; task.args = st.args; task.tid = st.tid;
    task.node = st.node; task.env = st.env; task.gframe = st.gframe; task.k = st.k; task.ret = st.ret;
    task.status = st.status; task.trap = st.trap; task.err = st.err; task.mem = st.mem; task.steps = st.steps;
    task.line = st.line; task.isKernel = st.isKernel; task.result = st.result; task.lastGC = st.lastGC;
  }

  // 在当前任务里同步调用一个程序函数（数组的 map/forEach/filter 等内建方法用）。
  // 调用结束后恢复外层状态；回调消耗的额度计入当前时间片。
  function callSync(task, fn, args, budget) {
    args = args || [];
    if (fn instanceof VBi) return fn.f(task, args, fn.r);
    if (!(fn instanceof VFn)) throw terr('ENOTFN', '不是可调用的函数');
    var saved = { node: task.node, k: task.k, env: task.env, ret: task.ret, status: task.status, trap: task.trap, fuel: task.fuel };
    var f = task.prog.fns[fn.i];
    var frame = newFrame(task, task.prog, fn.i, fn.e);
    frame.s[0] = args;
    for (var j = 0; j < f.ps.length; j++) frame.s[f.ps[j]] = args[j];
    task.k = { kind: K.FNRET, k: { kind: K.INVOKE, k: null, env: fn.e }, env: fn.e };
    task.env = frame; task.node = f.body; task.ret = undefined;
    task.status = 'running'; task.trap = null;
    var b = Math.max(1, Math.min(budget || 20000, saved.fuel > 0 ? saved.fuel : 20000));
    task.fuel = b;
    var guard = 0;
    while (task.fuel > 0 && task.status === 'running' && guard++ < 1000000) {
      stepOnce(task);
      task.fuel -= 1;
      task.steps += 1;
    }
    var used = b - (task.fuel > 0 ? task.fuel : 0);
    var result = task.ret, err = null;
    if (task.status === 'error') err = task.err;
    else if (task.status === 'trap') err = { err: '回调函数不能发起系统调用', code: 'ETRAP' };
    else if (task.status === 'running') err = { err: '回调函数超出额度', code: 'EBUDGET' };
    task.node = saved.node; task.k = saved.k; task.env = saved.env; task.ret = saved.ret;
    task.status = (saved.status === 'running') ? 'ready' : saved.status;
    task.trap = saved.trap; task.fuel = Math.max(0, saved.fuel - used);
    if (err) { var e = new Error(err.err); e.code = err.code; throw e; }
    return result;
  }

  // 在挂起的任务上调用一个全局函数（宿主桥接内核用）
  function invoke(task, fnName, args, budget) {
    if (task.status === 'done' || task.status === 'error') throw new Error('内核任务已结束');
    var saved = { node: task.node, k: task.k, env: task.env, ret: task.ret, status: task.status, trap: task.trap, fuel: task.fuel };
    var g = task.gframe, fn = null;
    for (var i = 0; i < g.s.length; i++) { var v = g.s[i]; if (v instanceof VFn && v.n === fnName) { fn = v; break; } }
    if (!fn) throw new Error('内核函数不存在：' + fnName);
    var frame = newFrame(task, task.prog, fn.i, fn.e);
    var f = task.prog.fns[fn.i];
    frame.s[0] = args;
    for (var j = 0; j < f.ps.length; j++) frame.s[f.ps[j]] = args[j];
    task.k = { kind: K.FNRET, k: { kind: K.INVOKE, k: null, env: g }, env: g };
    task.env = frame; task.node = f.body; task.ret = undefined;
    task.status = 'running'; task.trap = null;
    task.fuel = budget || 200000;
    var startFuel = task.fuel;
    var guard = 0;
    while (task.fuel > 0 && task.status === 'running' && guard++ < 4000000) {
      stepOnce(task);
      task.fuel -= 1;
      task.steps += 1;
    }
    var result = task.ret;
    var err = null;
    if (task.status === 'error') err = task.err;
    else if (task.status === 'trap') err = { err: '内核函数不能发起系统调用：' + (task.trap ? task.trap.name : ''), code: 'ETRAP' };
    else if (task.status === 'running') err = { err: '内核函数超出额度', code: 'EBUDGET' };
    var used = startFuel - task.fuel;
    task.node = saved.node; task.k = saved.k; task.env = saved.env; task.ret = saved.ret;
    task.status = (saved.status === 'running') ? 'ready' : saved.status;
    task.trap = saved.trap; task.fuel = saved.fuel;
    if (err) { var e = new Error(err.err); e.code = err.code; throw e; }
    return { result: result, used: used };
  }

  NOS.vm = {
    K: K, createTask: createTask, run: run, taskReturn: taskReturn, taskFail: taskFail, taskKill: taskKill,
    taskState: taskState, restoreTaskState: restoreTaskState, raise: raise, invoke: invoke, callSync: callSync,
    typeOf: typeOf, truthy: truthy, numOf: numOf, getProp: getProp, binop: binop
  };
})(typeof window !== 'undefined' ? window : globalThis);
