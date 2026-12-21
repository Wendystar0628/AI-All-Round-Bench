/* 宿主执行环境：虚拟机 + 机器（machine）。
 * 宿主只提供：执行程序的环境、显示设备（surface/screen）、原始输入事件、跨系统总线、块存储设备。
 * 进程表、调度、消息、文件、窗口次序与焦点、输入分发全部由各系统的内核程序决定。
 */
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ 操作码
  const OP = {
    PUSH: 1, LOAD: 2, STORE: 3, GLOAD: 4, GSTORE: 5, IDX: 6, SIDX: 7,
    ADD: 8, SUB: 9, MUL: 10, DIV: 11, MOD: 12, NEG: 13,
    EQ: 14, NE: 15, LT: 16, LE: 17, GT: 18, GE: 19, AND: 20, OR: 21, NOT: 22,
    JMP: 23, JZ: 24, JNZ: 25, CALL: 26, BUILTIN: 27, RET: 28, POP: 29, DUP: 30,
    NEWARR: 31, NEWOBJ: 32, SYSCALL: 33, HALT: 34
  };
  const OPNAME = {};
  Object.keys(OP).forEach(k => { OPNAME[OP[k]] = k; });

  // ------------------------------------------------------------------ 值工具
  function typeOf(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'number') return 'num';
    if (typeof v === 'string') return 'str';
    if (typeof v === 'boolean') return 'bool';
    if (Array.isArray(v)) return 'arr';
    if (v instanceof Map) return 'obj';
    return 'null';
  }
  function sizeOf(v) {
    switch (typeOf(v)) {
      case 'str': return 16 + v.length;
      case 'arr': return 16 + v.length * 8;
      case 'obj': return 16 + v.size * 16;
      default: return 8;
    }
  }
  function deepSize(v, depth) {
    if (depth > 6) return sizeOf(v);
    if (Array.isArray(v)) { let s = 16; for (let i = 0; i < v.length; i++) s += deepSize(v[i], depth + 1); return s; }
    if (v instanceof Map) { let s = 16; v.forEach((x, k) => { s += 16 + k.length + deepSize(x, depth + 1); }); return s; }
    return sizeOf(v);
  }
  function cloneVal(v) {
    if (Array.isArray(v)) { const a = new Array(v.length); for (let i = 0; i < v.length; i++) a[i] = cloneVal(v[i]); return a; }
    if (v instanceof Map) { const m = new Map(); v.forEach((x, k) => m.set(k, cloneVal(x))); return m; }
    return v;
  }
  function eqVal(a, b) {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!eqVal(a[i], b[i])) return false;
      return true;
    }
    if (a instanceof Map && b instanceof Map) {
      if (a.size !== b.size) return false;
      let ok = true;
      a.forEach((x, k) => { if (!b.has(k) || !eqVal(x, b.get(k))) ok = false; });
      return ok;
    }
    return false;
  }
  function toStr(v) {
    switch (typeOf(v)) {
      case 'null': return 'null';
      case 'str': return v;
      case 'num': return (Math.floor(v) === v && Math.abs(v) < 1e15) ? String(v) : String(Math.round(v * 1e6) / 1e6);
      case 'bool': return v ? 'true' : 'false';
      case 'arr': return '[' + v.map(toStr).join(',') + ']';
      case 'obj': { const p = []; v.forEach((x, k) => p.push(k + ':' + toStr(x))); return '{' + p.join(',') + '}'; }
    }
    return '';
  }
  function toNum(v) {
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') { const n = parseFloat(v); return isNaN(n) ? 0 : n; }
    return 0;
  }
  function truthy(v) {
    if (v === null || v === undefined || v === false) return false;
    if (v === 0 || v === '') return false;
    return true;
  }
  function obj(pairs) { const m = new Map(); for (const [k, v] of pairs) m.set(k, v); return m; }

  // 序列化：Map -> {__m:[[k,v],...]}
  function ser(v) {
    if (Array.isArray(v)) return v.map(ser);
    if (v instanceof Map) {
      const o = { __m: [] };
      v.forEach((x, k) => { o.__m.push([k, ser(x)]); });
      return o;
    }
    if (typeof v === 'number' && !isFinite(v)) return null;
    return v;
  }
  function deser(v) {
    if (Array.isArray(v)) return v.map(deser);
    if (v && typeof v === 'object' && v.__m) { const m = new Map(); for (const p of v.__m) m.set(p[0], deser(p[1])); return m; }
    return v;
  }
  // 语言内 json()/unjson()：对象映射为普通 JSON 对象
  function plain(v) {
    if (Array.isArray(v)) return v.map(plain);
    if (v instanceof Map) { const o = {}; v.forEach((x, k) => { o[k] = plain(x); }); return o; }
    if (typeof v === 'number' && !isFinite(v)) return null;
    return v;
  }
  function unplain(v) {
    if (Array.isArray(v)) return v.map(unplain);
    if (v && typeof v === 'object') { const m = new Map(); for (const k of Object.keys(v)) m.set(k, unplain(v[k])); return m; }
    return v;
  }
  function toJson(v) { return JSON.stringify(plain(v)); }
  function fromJson(s) { return unplain(JSON.parse(s)); }

  // ------------------------------------------------------------------ 程序载入
  function loadProgram(text) {
    let j;
    try { j = JSON.parse(text); } catch (e) { throw new Error('编译结果无法解析: ' + e.message); }
    if (!j || !Array.isArray(j.code) || !Array.isArray(j.funcs)) throw new Error('编译结果结构不正确');
    const code = new Array(j.code.length);
    for (let i = 0; i < j.code.length; i++) {
      const ins = j.code[i];
      const op = OP[ins[0]];
      if (!op) throw new Error('未知指令 ' + ins[0]);
      code[i] = { op: op, a: ins[1], b: ins[2], c: ins[3] };
    }
    const funcs = j.funcs.map(f => ({ name: f.name, nargs: f.args || 0, nlocals: f.locals || 0, start: f.start, end: f.end }));
    let main = funcs.findIndex(f => f.name === 'main');
    if (main < 0) main = 0;
    const byName = {};
    funcs.forEach((f, i) => { byName[f.name] = i; });
    return { src: j.src || '', codeText: text, code: code, funcs: funcs, main: main, byName: byName, nglobals: (j.globals || []).length, globals: j.globals || [] };
  }

  // ------------------------------------------------------------------ 预算栈
  const B = [];           // 预算帧栈
  let BILLM = null, BILLP = null;   // 设备调用数据成本的归属
  function charge(n) {
    for (let i = 0; i < B.length; i++) { B[i].rem -= n; B[i].used += n; }
  }
  function chargeData(n) {
    charge(n);
    if (BILLM) {
      const t = BILLM.billPid ? BILLM.procs.get(BILLM.billPid) : BILLP;
      if (t) { t.used += n; t.total += n; }
    }
  }
  // 内核进程在子机器上执行设备调用时，数据成本记入目标机器中被记账的进程
  function chargeDataTo(tm, n) {
    charge(n);
    if (tm) {
      const t = tm.billPid ? tm.procs.get(tm.billPid) : null;
      if (t) { t.used += n; t.total += n; }
    }
  }
  function budgetLeft() { return B.length ? B[B.length - 1].rem : Infinity; }

  // ------------------------------------------------------------------ 宿主
  const Host = {
    machines: new Map(),
    rootId: 'outer',
    hooks: { persist: null, log: null },
    stats: { steps: 0, instr: 0 }
  };

  function newMachine(cfg) {
    const m = {
      id: cfg.id, name: cfg.name || cfg.id, parent: cfg.parent || null,
      owner: cfg.owner || null,
      procs: new Map(), nextPid: 1,
      time: 0, rate: 1, paused: false, stepReq: false,
      memLimit: cfg.memLimit || (64 * 1024 * 1024),
      storageLimit: cfg.storageLimit || (32 * 1024 * 1024),
      storage: new Map(),
      surfaces: new Map(), nextSid: 1,
      screen: { ops: [], w: cfg.w || 1024, h: cfg.h || 640, dirty: true, rev: 0 },
      inputQ: [], busQ: [],
      rng: (cfg.seed === undefined ? 12345 : cfg.seed) >>> 0,
      billPid: 0,
      children: [],
      storageKey: cfg.storageKey || cfg.id,
      created: true,
      events: []   // 供宿主层观察
    };
    if (Host.hooks.loadAll) {
      try {
        const pre = Host.hooks.loadAll(m.storageKey);
        if (pre) pre.forEach((v, k) => { m.storage.set(k, v); });
      } catch (e) { }
    }
    Host.machines.set(m.id, m);
    if (m.parent && Host.machines.has(m.parent)) Host.machines.get(m.parent).children.push(m.id);
    return m;
  }

  function freeMachine(id) {
    const m = Host.machines.get(id);
    if (!m) return;
    if (m.parent && Host.machines.has(m.parent)) {
      const p = Host.machines.get(m.parent);
      p.children = p.children.filter(x => x !== id);
    }
    Host.machines.delete(id);
  }

  function rand(m) {
    let t = (m.rng = (m.rng + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // ------------------------------------------------------------------ 进程
  function newProc(m, prog, name, kernel, args) {
    const p = {
      id: m.nextPid++, mid: m.id, name: name || 'proc',
      prog: prog, code: prog.codeText,
      frames: null, globals: new Array(prog.nglobals).fill(null),
      status: 'ready', dead: false, err: null,
      mem: 0, memLimit: m.memLimit,
      used: 0, total: 0, slices: 0,
      kernel: !!kernel,
      trap: null
    };
    m.procs.set(p.id, p);
    startProc(p, args);
    return p;
  }
  function startProc(p, args) {
    const prog = p.prog;
    const f = prog.funcs[prog.main];
    const slots = new Array(f.nargs + f.nlocals).fill(null);
    if (args && Array.isArray(args)) for (let i = 0; i < f.nargs && i < args.length; i++) slots[i] = args[i];
    const mainFrame = { f: prog.main, pc: f.start, slots: slots, st: [] };
    const gi = prog.byName ? prog.byName.__globals : undefined;
    if (gi !== undefined && gi !== null) {
      const gf = prog.funcs[gi];
      mainFrame.boot = true;
      p.frames = [mainFrame, { f: gi, pc: gf.start, slots: new Array(gf.nargs + gf.nlocals).fill(null), st: [] }];
    } else {
      p.frames = [mainFrame];
    }
  }
  function memAdd(p, n) {
    p.mem += n;
    if (p.mem > p.memLimit) {
      const e = new Error('内存配额不足（需要 ' + n + ' 字节，已用 ' + p.mem + ' / 上限 ' + p.memLimit + '）');
      e.oom = true;
      throw e;
    }
  }
  function procMemDeep(p) {
    let s = 0;
    if (p.globals) for (const g of p.globals) s += deepSize(g, 0);
    if (p.frames) for (const f of p.frames) { for (const v of f.slots) s += deepSize(v, 0); for (const v of f.st) s += deepSize(v, 0); }
    return s;
  }

  // ------------------------------------------------------------------ 内建函数
  const BI = {};
  function def(name, fn, cost) { BI[name] = { fn: fn, cost: cost || 1 }; }
  const A = (a, i) => (a[i] === undefined ? null : a[i]);

  def('len', (p, a) => { const v = A(a, 0); const t = typeOf(v); if (t === 'str') return v.length; if (t === 'arr') return v.length; if (t === 'obj') return v.size; return 0; });
  def('push', (p, a) => { const v = A(a, 0); if (!Array.isArray(v)) throw new Error('push 需要数组'); v.push(A(a, 1)); memAdd(p, sizeOf(A(a, 1))); return v; });
  def('pop', (p, a) => { const v = A(a, 0); if (!Array.isArray(v) || !v.length) return null; return v.pop(); });
  def('insert', (p, a) => { const v = A(a, 0); const i = toNum(A(a, 1)); if (!Array.isArray(v)) throw new Error('insert 需要数组'); v.splice(i, 0, A(a, 2)); memAdd(p, 8); return v; });
  def('remove', (p, a) => { const v = A(a, 0); const i = toNum(A(a, 1)); if (!Array.isArray(v)) return null; if (i < 0 || i >= v.length) return null; return v.splice(i, 1)[0]; });
  def('slice', (p, a) => {
    const v = A(a, 0); const i = toNum(A(a, 1)); const j = A(a, 2) === null ? undefined : toNum(A(a, 2));
    if (typeof v === 'string') { const r = v.slice(i, j); memAdd(p, 16 + r.length); return r; }
    if (Array.isArray(v)) { const r = v.slice(i, j); memAdd(p, 16 + r.length * 8); return r; }
    return null;
  });
  def('keys', (p, a) => { const v = A(a, 0); if (v instanceof Map) { const r = []; v.forEach((x, k) => r.push(k)); memAdd(p, 16 + r.length * 8); return r; } if (Array.isArray(v)) return v.map((x, i) => i); return []; });
  def('values', (p, a) => { const v = A(a, 0); if (v instanceof Map) { const r = []; v.forEach(x => r.push(x)); return r; } if (Array.isArray(v)) return v.slice(); return []; });
  def('has', (p, a) => { const v = A(a, 0), k = A(a, 1); if (v instanceof Map) return v.has(String(k)); if (Array.isArray(v)) return v.indexOf(k) >= 0; if (typeof v === 'string') return v.indexOf(String(k)) >= 0; return false; });
  def('del', (p, a) => { const v = A(a, 0), k = A(a, 1); if (v instanceof Map) return v.delete(String(k)); if (Array.isArray(v)) { const i = toNum(k); if (i >= 0 && i < v.length) { v.splice(i, 1); return true; } } return false; });
  def('type', (p, a) => typeOf(A(a, 0)));
  def('str', (p, a) => { const s = toStr(A(a, 0)); memAdd(p, 16 + s.length); return s; });
  def('num', (p, a) => toNum(A(a, 0)));
  def('clone', (p, a) => { const r = cloneVal(A(a, 0)); memAdd(p, deepSize(r, 0)); return r; }, 1);
  def('floor', (p, a) => Math.floor(toNum(A(a, 0))));
  def('ceil', (p, a) => Math.ceil(toNum(A(a, 0))));
  def('round', (p, a) => Math.round(toNum(A(a, 0))));
  def('abs', (p, a) => Math.abs(toNum(A(a, 0))));
  def('min', (p, a) => Math.min(toNum(A(a, 0)), toNum(A(a, 1))));
  def('max', (p, a) => Math.max(toNum(A(a, 0)), toNum(A(a, 1))));
  def('sqrt', (p, a) => Math.sqrt(toNum(A(a, 0))));
  def('sin', (p, a) => Math.sin(toNum(A(a, 0))));
  def('cos', (p, a) => Math.cos(toNum(A(a, 0))));
  def('atan2', (p, a) => Math.atan2(toNum(A(a, 0)), toNum(A(a, 1))));
  def('pow', (p, a) => Math.pow(toNum(A(a, 0)), toNum(A(a, 1))));
  def('rand', (p, a) => rand(Host.machines.get(p.mid)));
  def('randint', (p, a) => { const m = Host.machines.get(p.mid); const lo = toNum(A(a, 0)), hi = toNum(A(a, 1)); return lo + Math.floor(rand(m) * (hi - lo + 1)); });
  def('sub', (p, a) => { const s = String(A(a, 0)); const i = toNum(A(a, 1)); const j = A(a, 2) === null ? undefined : toNum(A(a, 2)); const r = s.slice(i, j); memAdd(p, 16 + r.length); return r; });
  def('idx', (p, a) => { const s = String(A(a, 0)); const t = String(A(a, 1)); return s.indexOf(t); });
  def('ridx', (p, a) => { const s = String(A(a, 0)); const t = String(A(a, 1)); return s.lastIndexOf(t); });
  def('split', (p, a) => {
    const s = String(A(a, 0)); const sep = A(a, 1) === null ? '' : String(A(a, 1));
    const r = sep === '' ? s.split('') : s.split(sep);
    memAdd(p, 16 + r.length * 8 + s.length); return r;
  });
  def('join', (p, a) => { const v = A(a, 0); const sep = A(a, 1) === null ? '' : String(A(a, 1)); if (!Array.isArray(v)) return ''; const s = v.map(toStr).join(sep); memAdd(p, 16 + s.length); return s; });
  def('replace', (p, a) => { const s = String(A(a, 0)); const x = String(A(a, 1)); const y = String(A(a, 2)); const r = s.split(x).join(y); memAdd(p, 16 + r.length); return r; });
  def('upper', (p, a) => { const r = String(A(a, 0)).toUpperCase(); memAdd(p, 16 + r.length); return r; });
  def('lower', (p, a) => { const r = String(A(a, 0)).toLowerCase(); memAdd(p, 16 + r.length); return r; });
  def('trim', (p, a) => { const r = String(A(a, 0)).trim(); memAdd(p, 16 + r.length); return r; });
  def('char', (p, a) => String.fromCharCode(toNum(A(a, 0))));
  def('code', (p, a) => { const s = String(A(a, 0)); return s.length ? s.charCodeAt(0) : 0; });
  def('starts', (p, a) => String(A(a, 0)).startsWith(String(A(a, 1))));
  def('ends', (p, a) => String(A(a, 0)).endsWith(String(A(a, 1))));
  def('json', (p, a) => { const s = toJson(A(a, 0)); memAdd(p, 16 + s.length); return s; });
  def('unjson', (p, a) => { const v = fromJson(String(A(a, 0))); memAdd(p, deepSize(v, 0)); return v; });
  def('sort', (p, a) => { const v = A(a, 0); if (!Array.isArray(v)) return v; const r = v.slice(); r.sort((x, y) => { if (typeof x === 'number' && typeof y === 'number') return x - y; return toStr(x) < toStr(y) ? -1 : (toStr(x) > toStr(y) ? 1 : 0); }); memAdd(p, 16 + r.length * 8); return r; });
  def('reverse', (p, a) => { const v = A(a, 0); if (!Array.isArray(v)) return v; const r = v.slice().reverse(); memAdd(p, 16 + r.length * 8); return r; });
  def('concat', (p, a) => { const x = A(a, 0), y = A(a, 1); if (Array.isArray(x) && Array.isArray(y)) { const r = x.concat(y); memAdd(p, 16 + r.length * 8); return r; } const s = toStr(x) + toStr(y); memAdd(p, 16 + s.length); return s; });
  def('contains', (p, a) => { const v = A(a, 0), k = A(a, 1); if (Array.isArray(v)) return v.some(x => eqVal(x, k)); if (typeof v === 'string') return v.indexOf(String(k)) >= 0; return false; });
  def('find', (p, a) => { const v = A(a, 0), k = A(a, 1); if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) if (eqVal(v[i], k)) return i; } return -1; });
  def('range', (p, a) => { const n = toNum(A(a, 0)); const r = []; for (let i = 0; i < n; i++) r.push(i); memAdd(p, 16 + n * 8); return r; });
  def('sum', (p, a) => { const v = A(a, 0); if (!Array.isArray(v)) return 0; let s = 0; for (const x of v) s += toNum(x); return s; });
  def('obj', (p, a) => { const m = new Map(); for (let i = 0; i + 1 < a.length; i += 2) m.set(String(a[i]), a[i + 1]); memAdd(p, 16 + a.length * 8); return m; });
  def('arr', (p, a) => { const r = a.slice(); memAdd(p, 16 + r.length * 8); return r; });
  def('pad', (p, a) => { const s = String(A(a, 0)); const n = toNum(A(a, 1)); const c = A(a, 2) === null ? ' ' : String(A(a, 2)); let r = s; while (r.length < n) r = c + r; memAdd(p, 16 + r.length); return r; });
  def('fmt', (p, a) => { const n = toNum(A(a, 0)); const d = toNum(A(a, 1)); const s = n.toFixed(d); memAdd(p, 16 + s.length); return s; });

  // ------------------------------------------------------------------ 设备调用（dev_*）
  // 这些是宿主机器提供给内核程序的接口。普通程序没有 kernel 能力，调用任何 syscall 都必须由内核程序处理。
  function devCall(m, p, name, args) {
    switch (name) {
      case 'dev_budget': return budgetLeft();
      case 'dev_yield': return { __yield: true };
      case 'dev_charge': {
        const t = Host.machines.get(String(A(args, 0)));
        if (t) t.billPid = toNum(A(args, 1)) | 0;
        return null;
      }
      case 'dev_parent_time': {
        const t = Host.machines.get(String(A(args, 0)));
        const pm = t ? Host.machines.get(t.parent) : null;
        return pm ? pm.time : 0;
      }
      case 'dev_time': return m.time;
      case 'dev_time_set': { const t = Host.machines.get(String(A(args, 0))); if (t) t.time = toNum(A(args, 1)); return null; }
      case 'dev_time_advance': { const t = Host.machines.get(String(A(args, 0))); if (t) t.time += toNum(A(args, 1)); return null; }
      case 'dev_rand': return rand(m);
      case 'dev_reset_used': {
        const t = Host.machines.get(String(A(args, 0)));
        if (t) t.procs.forEach(q => { q.used = 0; });
        return null;
      }

      case 'dev_machine_create': {
        const cfg = A(args, 0) || new Map();
        const id = String(cfg.get ? cfg.get('id') : cfg.id);
        if (Host.machines.has(id)) throw new Error('系统标识已存在: ' + id);
        const mm = newMachine({
          id: id, name: String(cfg.get('name') || id), parent: m.id, owner: p ? p.id : 0,
          memLimit: toNum(cfg.get('mem')) || m.memLimit,
          storageLimit: toNum(cfg.get('storage')) || m.storageLimit,
          storageKey: String(cfg.get('storage') || id),
          w: toNum(cfg.get('w')) || 800, h: toNum(cfg.get('h')) || 500,
          seed: (toNum(cfg.get('seed')) || 1) >>> 0
        });
        return mm.id;
      }
      case 'dev_machine_get': {
        const t = Host.machines.get(String(A(args, 0)));
        if (!t) return null;
        return obj([['id', t.id], ['name', t.name], ['parent', t.parent], ['time', t.time], ['rate', t.rate],
        ['paused', t.paused], ['stepReq', t.stepReq], ['w', t.screen.w], ['h', t.screen.h],
        ['memLimit', t.memLimit], ['storageLimit', t.storageLimit], ['owner', t.owner],
        ['err', t.kernelErr || null], ['children', t.children.slice()]]);
      }
      case 'dev_machine_set': {
        const t = Host.machines.get(String(A(args, 0)));
        if (!t) return false;
        const cfg = A(args, 1);
        if (cfg && cfg.get) {
          if (cfg.has('paused')) t.paused = truthy(cfg.get('paused'));
          if (cfg.has('stepReq')) t.stepReq = truthy(cfg.get('stepReq'));
          if (cfg.has('rate')) t.rate = toNum(cfg.get('rate'));
          if (cfg.has('memLimit')) t.memLimit = toNum(cfg.get('memLimit'));
          if (cfg.has('storageLimit')) t.storageLimit = toNum(cfg.get('storageLimit'));
          if (cfg.has('name')) t.name = String(cfg.get('name'));
          if (cfg.has('err')) t.kernelErr = String(cfg.get('err'));
        }
        return true;
      }
      case 'dev_machine_free': {
        const id = String(A(args, 0));
        const t = Host.machines.get(id);
        if (!t) return false;
        t.procs.forEach(q => { q.dead = true; });
        freeMachine(id);
        return true;
      }
      case 'dev_machine_mem': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return 0;
        let s = 0; t.procs.forEach(q => { s += q.mem; }); return s;
      }
      case 'dev_machine_list': {
        const r = []; Host.machines.forEach(t => { if (t.parent === m.id) r.push(t.id); }); return r;
      }
      case 'dev_resize': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        t.screen.w = Math.max(16, toNum(A(args, 1)) | 0);
        t.screen.h = Math.max(16, toNum(A(args, 2)) | 0);
        t.screen.dirty = true;
        return true;
      }
      case 'dev_machine_save': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return null;
        const s = saveMachine(t);
        chargeDataTo(t, Math.ceil(s.length / 24));
        return s;
      }
      case 'dev_machine_load': {
        const text = String(A(args, 0));
        chargeDataTo(parentM, Math.ceil(text.length / 24));
        const cfg = A(args, 1);
        const id = cfg && cfg.get ? String(cfg.get('id') || '') : '';
        return loadMachine(text, m, p, id);
      }

      case 'dev_proc_create': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) throw new Error('目标系统不存在');
        const codeText = String(A(args, 1));
        chargeDataTo(t, Math.ceil(codeText.length / 24));
        let prog;
        try { prog = loadProgram(codeText); } catch (e) { return obj([['ok', false], ['err', e.message]]); }
        const q = newProc(t, prog, String(A(args, 2) || 'proc'), truthy(A(args, 3)), A(args, 4));
        return obj([['ok', true], ['pid', q.id]]);
      }
      case 'dev_proc_free': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const q = t.procs.get(toNum(A(args, 1)) | 0); if (!q) return false;
        q.dead = true; t.procs.delete(q.id); return true;
      }
      case 'dev_proc_kill': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const q = t.procs.get(toNum(A(args, 1)) | 0); if (!q) return false;
        q.dead = true; return true;
      }
      case 'dev_proc_setmem': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const q = t.procs.get(toNum(A(args, 1)) | 0); if (!q) return false;
        q.memLimit = toNum(A(args, 2)); return true;
      }
      case 'dev_proc_info': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return null;
        const q = t.procs.get(toNum(A(args, 1)) | 0); if (!q) return null;
        return obj([['id', q.id], ['name', q.name], ['mem', q.mem], ['memDeep', procMemDeep(q)], ['used', q.used],
        ['total', q.total], ['status', q.status], ['err', q.err], ['dead', q.dead], ['frames', q.frames ? q.frames.length : 0]]);
      }
      case 'dev_run': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return obj([['st', 'error'], ['msg', '目标系统不存在']]);
        const q = t.procs.get(toNum(A(args, 1)) | 0);
        if (!q) return obj([['st', 'error'], ['msg', '进程不存在']]);
        const lim = Math.max(0, toNum(A(args, 2)) | 0);
        const r = exec(t, q, lim);
        return r;
      }
      case 'dev_return': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const q = t.procs.get(toNum(A(args, 1)) | 0); if (!q || !q.frames || !q.frames.length) return false;
        const v = A(args, 2);
        const f = q.frames[q.frames.length - 1];
        f.st.push(v === undefined ? null : v);
        memAdd(q, sizeOf(v));
        return true;
      }

      case 'dev_surface_create': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return -1;
        const sid = t.nextSid++;
        t.surfaces.set(sid, { id: sid, w: toNum(A(args, 1)) | 0, h: toNum(A(args, 2)) | 0, ops: [], rev: 0, kind: '2d', scene: null, state: null, canvas: null });
        return sid;
      }
      case 'dev_surface_set': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const s = t.surfaces.get(toNum(A(args, 1)) | 0); if (!s) return false;
        const ops = A(args, 2);
        s.ops = Array.isArray(ops) ? ops : [];
        s.kind = '2d'; s.scene = null; s.state = null; s.rev++;
        chargeDataTo(t, Math.max(1, Math.ceil(s.ops.length / 4)));
        return true;
      }
      case 'dev_surface_3d': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const s = t.surfaces.get(toNum(A(args, 1)) | 0); if (!s) return false;
        const scene = A(args, 2), state = A(args, 3);
        s.kind = '3d'; s.scene = scene; s.state = state; s.rev++;
        chargeDataTo(t, Math.max(1, Math.ceil(deepSize(state, 0) / 64)));
        return true;
      }
      case 'dev_surface_resize': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const s = t.surfaces.get(toNum(A(args, 1)) | 0); if (!s) return false;
        s.w = Math.max(1, toNum(A(args, 2)) | 0); s.h = Math.max(1, toNum(A(args, 3)) | 0);
        s.rev++;
        return true;
      }
      case 'dev_ancestors': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return [];
        const r = []; let c = t.parent;
        while (c && Host.machines.has(c)) { r.push(c); c = Host.machines.get(c).parent; }
        return r;
      }
      case 'dev_surface_free': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const sid = toNum(A(args, 1)) | 0;
        const s = t.surfaces.get(sid);
        if (s && s.canvas && s.canvas.parentNode) s.canvas.parentNode.removeChild(s.canvas);
        t.surfaces.delete(sid); return true;
      }
      case 'dev_surface_info': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return null;
        const s = t.surfaces.get(toNum(A(args, 1)) | 0); if (!s) return null;
        return obj([['w', s.w], ['h', s.h], ['rev', s.rev], ['kind', s.kind]]);
      }
      case 'dev_screen_set': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const ops = A(args, 1);
        t.screen.ops = Array.isArray(ops) ? ops : [];
        t.screen.rev++;
        chargeDataTo(t, Math.max(1, Math.ceil(t.screen.ops.length / 4)));
        return true;
      }
      case 'dev_screen_size': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return [0, 0];
        return [t.screen.w, t.screen.h];
      }

      case 'dev_store_read': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return null;
        const nm = String(A(args, 1));
        const v = t.storage.has(nm) ? t.storage.get(nm) : null;
        if (v !== null) chargeDataTo(t, Math.ceil(v.length / 24));
        return v;
      }
      case 'dev_store_write': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const nm = String(A(args, 1)); const text = String(A(args, 2));
        let used = 0; t.storage.forEach(v => { used += v.length; });
        const old = t.storage.has(nm) ? t.storage.get(nm).length : 0;
        if (used - old + text.length > t.storageLimit) return false;
        chargeDataTo(t, Math.ceil(text.length / 24));
        t.storage.set(nm, text);
        if (Host.hooks.persist) Host.hooks.persist(t.storageKey, nm, text);
        return true;
      }
      case 'dev_store_used': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return 0;
        let used = 0; t.storage.forEach(v => { used += v.length; }); return used;
      }
      case 'dev_store_list': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return [];
        const r = []; t.storage.forEach((v, k) => r.push(k));
        chargeDataTo(t, Math.ceil(r.length / 4));
        return r;
      }
      case 'dev_store_delete': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const nm = String(A(args, 1));
        if (!t.storage.has(nm)) return false;
        t.storage.delete(nm);
        if (Host.hooks.persist) Host.hooks.persist(t.storageKey, nm, null);
        return true;
      }
      case 'dev_next_system_id': {
        Host.sysSeq = (Host.sysSeq || 0) + 1;
        return 'inner-' + Host.sysSeq;
      }

      case 'dev_input': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        t.inputQ.push(A(args, 1)); return true;
      }
      case 'dev_poll_input': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return null;
        return t.inputQ.length ? t.inputQ.shift() : null;
      }
      case 'dev_bus_send': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const target = Host.machines.get(String(A(args, 1)));
        if (!target) return false;
        const payload = A(args, 2);
        chargeDataTo(t, Math.max(1, Math.ceil(deepSize(payload, 0) / 48)));
        target.busQ.push(obj([['from', t.id], ['data', payload]]));
        return true;
      }
      case 'dev_poll_bus': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return null;
        return t.busQ.length ? t.busQ.shift() : null;
      }
      case 'dev_bus_len': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return 0;
        return t.busQ.length;
      }
      case 'dev_text_width': {
        const D = root.NSDisplay;
        const t = String(A(args, 0));
        const sz = toNum(A(args, 1)) || 13;
        const w = D ? D.measure(t, sz, truthy(A(args, 2)), truthy(A(args, 3))) : t.length * sz * 0.6;
        chargeData(Math.ceil(t.length / 16));
        return w;
      }
      case 'dev_bench_report': {
        const t = Host.machines.get(String(A(args, 0))); if (!t) return false;
        const kind = String(A(args, 1));
        t.views = t.views || new Map();
        t.views.set(kind, A(args, 2));
        return true;
      }
      case 'dev_pick3d': {
        const t = Host.machines.get(String(A(args, 0)));
        const s = t ? t.surfaces.get(toNum(A(args, 1)) | 0) : null;
        if (!s || !root.NSScene3D) return null;
        const r = root.NSScene3D.pick(t, s, toNum(A(args, 2)), toNum(A(args, 3)));
        if (!r) return null;
        return obj([['part', r.part], ['ground', r.ground], ['point', r.point]]);
      }
      case 'dev_notify': {
        const t = Host.machines.get(String(A(args, 0)));
        if (t) t.events.push(A(args, 1));
        return true;
      }
      default:
        throw new Error('未知的设备调用 ' + name);
    }
  }

  // ------------------------------------------------------------------ 执行器
  function exec(m, p, limit) {
    if (p.dead) return obj([['st', 'killed']]);
    if (!p.frames || !p.frames.length) return obj([['st', 'halt']]);
    const fr = { rem: limit, used: 0 };
    B.push(fr);
    let res;
    try {
      res = execInner(m, p, fr);
    } catch (e) {
      if (e && e.__yield) res = obj([['st', 'yield']]);
      else {
        let where = '';
        try {
          const f = p.frames && p.frames.length ? p.frames[p.frames.length - 1] : null;
          if (f) where = ' @' + p.prog.funcs[f.f].name + '+' + (f.pc - p.prog.funcs[f.f].start);
        } catch (x) { }
        p.err = String(e && e.message ? e.message : e) + where;
        p.status = 'error';
        res = obj([['st', 'error'], ['msg', p.err]]);
      }
    }
    B.pop();
    p.slices++;
    if (res && res.set) res.set('used', fr.used);
    return res;
  }

  function execInner(m, p, fr) {
    const prog = p.prog;
    const code = prog.code;
    let f = p.frames[p.frames.length - 1];
    let ins, op, a, b, c, st, slots;
    let n = 0;
    for (;;) {
      if (!(fr.rem > 0)) return obj([['st', 'budget']]);
      if (n > 40000000) throw new Error('单次执行超过指令上限');
      if (p.frames.length === 0) return obj([['st', 'halt']]);
      f = p.frames[p.frames.length - 1];
      if (f.pc >= prog.funcs[f.f].end) {
        // 函数体结束：隐式返回 null
        const v = f.st.length ? f.st.pop() : null;
        p.frames.pop();
        if (!p.frames.length) { p.status = 'ended'; return obj([['st', 'halt']]); }
        const top = p.frames[p.frames.length - 1];
        if (top.boot) top.boot = false; else top.st.push(v);
        continue;
      }
      ins = code[f.pc++];
      op = ins.op; a = ins.a; b = ins.b; c = ins.c;
      st = f.st;
      charge(1); n++; p.used++; p.total++;
      Host.stats.instr++;
      switch (op) {
        case OP.PUSH: st.push(a); break;
        case OP.LOAD: st.push(f.slots[a]); break;
        case OP.STORE: f.slots[a] = st.pop(); break;
        case OP.GLOAD: st.push(p.globals[a]); break;
        case OP.GSTORE: p.globals[a] = st.pop(); break;
        case OP.IDX: {
          const k = st.pop(); const o = st.pop();
          if (o === null || o === undefined) throw new Error('无法索引 null');
          if (Array.isArray(o)) {
            if (k === 'length') { st.push(o.length); break; }
            const i = typeof k === 'number' ? k : parseInt(k, 10);
            if (isNaN(i)) throw new Error('数组索引必须是数字');
            if (i < 0 || i >= o.length) { st.push(null); break; }
            st.push(o[i]);
          } else if (o instanceof Map) {
            st.push(o.has(String(k)) ? o.get(String(k)) : null);
          } else if (typeof o === 'string') {
            if (k === 'length') { st.push(o.length); break; }
            const i = typeof k === 'number' ? k : parseInt(k, 10);
            st.push((i >= 0 && i < o.length) ? o.charCodeAt(i) : null);
          } else throw new Error('无法索引的类型 ' + typeOf(o));
          break;
        }
        case OP.SIDX: {
          const v = st.pop(); const k = st.pop(); const o = st.pop();
          if (Array.isArray(o)) {
            const i = typeof k === 'number' ? k : parseInt(k, 10);
            if (isNaN(i) || i < 0) throw new Error('数组索引无效');
            if (i >= o.length) { for (let j = o.length; j < i; j++) o.push(null); }
            o[i] = v; memAdd(p, 8);
          } else if (o instanceof Map) {
            o.set(String(k), v); memAdd(p, 16);
          } else throw new Error('无法写入的类型 ' + typeOf(o));
          break;
        }
        case OP.ADD: {
          const y = st.pop(); const x = st.pop();
          if (typeof x === 'string' || typeof y === 'string') {
            const s = toStr(x) + toStr(y); memAdd(p, 16 + s.length); charge(Math.ceil(s.length / 32)); st.push(s);
          } else if (typeof x === 'number' && typeof y === 'number') st.push(x + y);
          else throw new Error('加法需要数字或字符串');
          break;
        }
        case OP.SUB: { const y = st.pop(); const x = st.pop(); st.push(toNum(x) - toNum(y)); break; }
        case OP.MUL: { const y = st.pop(); const x = st.pop(); st.push(toNum(x) * toNum(y)); break; }
        case OP.DIV: {
          const y = st.pop(); const x = st.pop();
          const yy = toNum(y), xx = toNum(x);
          if (yy === 0) throw new Error('除以零');
          st.push(xx / yy); break;
        }
        case OP.MOD: { const y = toNum(st.pop()); const x = toNum(st.pop()); if (y === 0) throw new Error('除以零'); st.push(x % y); break; }
        case OP.NEG: st.push(-toNum(st.pop())); break;
        case OP.EQ: { const y = st.pop(); const x = st.pop(); st.push(eqVal(x, y)); break; }
        case OP.NE: { const y = st.pop(); const x = st.pop(); st.push(!eqVal(x, y)); break; }
        case OP.LT: { const y = st.pop(); const x = st.pop(); st.push(cmpVal(x, y) < 0); break; }
        case OP.LE: { const y = st.pop(); const x = st.pop(); st.push(cmpVal(x, y) <= 0); break; }
        case OP.GT: { const y = st.pop(); const x = st.pop(); st.push(cmpVal(x, y) > 0); break; }
        case OP.GE: { const y = st.pop(); const x = st.pop(); st.push(cmpVal(x, y) >= 0); break; }
        case OP.AND: { const y = st.pop(); const x = st.pop(); st.push(truthy(x) ? y : x); break; }
        case OP.OR: { const y = st.pop(); const x = st.pop(); st.push(truthy(x) ? x : y); break; }
        case OP.NOT: st.push(!truthy(st.pop())); break;
        case OP.JMP: f.pc = a; break;
        case OP.JZ: { const v = st.pop(); if (!truthy(v)) f.pc = a; break; }
        case OP.JNZ: { const v = st.pop(); if (truthy(v)) f.pc = a; break; }
        case OP.NEWARR: {
          const nn = a; const r = new Array(nn);
          for (let i = nn - 1; i >= 0; i--) r[i] = st.pop();
          memAdd(p, 16 + nn * 8); st.push(r); break;
        }
        case OP.NEWOBJ: {
          const r = new Map();
          const ks = new Array(a), vs = new Array(a);
          for (let i = a - 1; i >= 0; i--) { vs[i] = st.pop(); ks[i] = st.pop(); }
          for (let i = 0; i < a; i++) r.set(String(ks[i]), vs[i]);
          memAdd(p, 16 + a * 16); st.push(r); break;
        }
        case OP.POP: st.pop(); break;
        case OP.DUP: st.push(st[st.length - 1]); break;
        case OP.CALL: {
          const fn = prog.funcs[a];
          if (!fn) throw new Error('调用了不存在的函数');
          if (p.frames.length > 200) throw new Error('调用层数过深');
          const ns = new Array(fn.nargs + fn.nlocals).fill(null);
          for (let i = b - 1; i >= 0; i--) ns[i] = st.pop();
          p.frames.push({ f: a, pc: fn.start, slots: ns, st: [] });
          memAdd(p, 32 + ns.length * 8);
          break;
        }
        case OP.RET: {
          const v = a ? (st.length ? st.pop() : null) : null;
          p.frames.pop();
          if (!p.frames.length) { p.status = 'ended'; return obj([['st', 'halt']]); }
          const top = p.frames[p.frames.length - 1];
          if (top.boot) top.boot = false; else top.st.push(v);
          break;
        }
        case OP.BUILTIN: {
          const bi = BI[a];
          if (!bi) throw new Error('未知的内建函数 ' + a);
          const nn = b; const args = new Array(nn);
          for (let i = nn - 1; i >= 0; i--) args[i] = st.pop();
          const r = bi.fn(p, args);
          charge(bi.cost - 1);
          st.push(r === undefined ? null : r);
          break;
        }
        case OP.SYSCALL: {
          const nn = b; const args = new Array(nn);
          for (let i = nn - 1; i >= 0; i--) args[i] = st.pop();
          if (p.kernel && a.charCodeAt(0) === 100 && a.startsWith('dev_')) {
            const pm = BILLM, pp = BILLP;
            BILLM = m; BILLP = p || null;
            let r;
            try { r = devCall(m, p, a, args); } finally { BILLM = pm; BILLP = pp; }
            if (r && r.__yield) { const e = new Error('yield'); e.__yield = true; throw e; }
            st.push(r === undefined ? null : r);
            break;
          }
          return obj([['st', 'syscall'], ['name', a], ['args', args]]);
        }
        case OP.HALT: p.status = 'ended'; return obj([['st', 'halt']]);
        default: throw new Error('未知指令');
      }
    }
  }
  function cmpVal(x, y) {
    if (typeof x === 'number' && typeof y === 'number') return x < y ? -1 : (x > y ? 1 : 0);
    if (typeof x === 'string' && typeof y === 'string') return x < y ? -1 : (x > y ? 1 : 0);
    return toStr(x) < toStr(y) ? -1 : (toStr(x) > toStr(y) ? 1 : 0);
  }

  // ------------------------------------------------------------------ 快照
  function saveProc(p) {
    return {
      id: p.id, name: p.name, code: p.code,
      globals: ser(p.globals),
      frames: p.frames ? p.frames.map(f => ({ f: f.f, pc: f.pc, slots: ser(f.slots), st: ser(f.st) })) : [],
      status: p.status, dead: p.dead, err: p.err, mem: p.mem, memLimit: p.memLimit,
      used: p.used, total: p.total, kernel: p.kernel
    };
  }
  function loadProc(m, d, newPid) {
    let prog = null;
    try { prog = loadProgram(d.code); } catch (e) { prog = null; }
    const p = {
      id: newPid || d.id, mid: m.id, name: d.name, prog: prog, code: d.code,
      frames: null, globals: deser(d.globals),
      status: d.status, dead: d.dead, err: d.err, mem: d.mem, memLimit: d.memLimit,
      used: d.used, total: d.total, slices: 0, kernel: d.kernel, trap: null
    };
    if (prog) {
      p.frames = d.frames.map(f => ({ f: f.f, pc: f.pc, slots: deser(f.slots), st: deser(f.st) }));
      if (!p.frames.length && !p.dead) startProc(p);
    } else { p.dead = true; p.err = '程序无法载入'; }
    m.procs.set(p.id, p);
    if (p.id >= m.nextPid) m.nextPid = p.id + 1;
    return p;
  }

  function collectSubtree(m, out) {
    out.push(m);
    for (const cid of m.children) { const c = Host.machines.get(cid); if (c) collectSubtree(c, out); }
    return out;
  }

  // 值级字符串改写：只替换“恰好等于标识”的字符串值，不破坏包含标识的路径等长字符串
  function remapValues(v, fn) {
    if (typeof v === 'string') return fn(v);
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = remapValues(v[i], fn); return v; }
    if (v && typeof v === 'object') { for (const k of Object.keys(v)) v[k] = remapValues(v[k], fn); return v; }
    return v;
  }

  function buildSnapshot(m) {
    const list = collectSubtree(m, []);
    const ids = list.map(x => x.id);
    const snap = {
      v: 2, root: m.id, ids: ids,
      machines: list.map(t => ({
        id: t.id, name: t.name, parent: t.parent, owner: t.owner, nextPid: t.nextPid,
        time: t.time, rate: t.rate, paused: t.paused, stepReq: t.stepReq,
        memLimit: t.memLimit, storageLimit: t.storageLimit, rng: t.rng,
        storageKey: t.storageKey, w: t.screen.w, h: t.screen.h,
        storage: Array.from(t.storage.entries()),
        inputQ: ser(t.inputQ), busQ: ser(t.busQ),
        nextSid: t.nextSid,
        surfaces: Array.from(t.surfaces.values()).map(s => ({ id: s.id, w: s.w, h: s.h, kind: s.kind, ops: ser(s.ops), scene: ser(s.scene), state: ser(s.state) })),
        procs: Array.from(t.procs.values()).map(saveProc),
        children: t.children.slice()
      }))
    };
    const pm = Host.machines.get(m.parent);
    if (pm && m.owner) {
      const cp = pm.procs.get(m.owner);
      if (cp) snap.carrier = saveProc(cp);
    }
    // 内部标识改写为占位符，便于分叉时重新映射
    const ph = {};
    ids.forEach((id, i) => { ph[id] = '@@M' + i + '@@'; });
    remapValues(snap, s => (Object.prototype.hasOwnProperty.call(ph, s) ? ph[s] : s));
    return snap;
  }

  function saveMachine(m) {
    return JSON.stringify(buildSnapshot(m));
  }

  function loadMachine(text, parentM, ownerProc, cfg) {
    let snap;
    try { snap = JSON.parse(text); } catch (e) { throw new Error('快照无法解析'); }
    cfg = cfg || new Map();
    const newId = cfg.get ? (cfg.get('id') ? String(cfg.get('id')) : '') : '';
    const suffix = cfg.get ? (cfg.get('suffix') ? String(cfg.get('suffix')) : '') : '';
    const ids = snap.ids;
    const map = {};
    if (newId) {
      map[ids[0]] = newId;
      for (let i = 1; i < ids.length; i++) map[ids[i]] = ids[i] + suffix;
    } else {
      ids.forEach(id => { map[id] = id; });
    }
    const rev = {};
    Object.keys(map).forEach(k => { rev['@@M' + ids.indexOf(k) + '@@'] = map[k]; });
    remapValues(snap, s => (Object.prototype.hasOwnProperty.call(rev, s) ? rev[s] : s));
    // 若目标标识已存在（恢复到原实例），先释放旧机器
    for (const id of ids) {
      const mid = map[id];
      if (Host.machines.has(mid)) { const old = Host.machines.get(mid); old.procs.forEach(q => { q.dead = true; }); freeMachine(mid); }
    }
    const created = [];
    for (const d of snap.machines) {
      const mid = map[d.id];
      const mm = newMachine({
        id: mid, name: d.name, parent: d.parent === snap.root ? parentM.id : map[d.parent],
        owner: d.owner, memLimit: d.memLimit, storageLimit: d.storageLimit,
        storageKey: (d.id === snap.root && cfg.get && cfg.get('storage')) ? String(cfg.get('storage')) : d.storageKey,
        w: d.w, h: d.h, seed: d.rng
      });
      mm.nextPid = d.nextPid; mm.time = d.time; mm.rate = d.rate; mm.paused = d.paused; mm.stepReq = d.stepReq;
      mm.storage = new Map(d.storage);
      mm.inputQ = deser(d.inputQ); mm.busQ = deser(d.busQ);
      mm.nextSid = d.nextSid;
      for (const s of d.surfaces) {
        mm.surfaces.set(s.id, { id: s.id, w: s.w, h: s.h, ops: deser(s.ops), rev: 0, kind: s.kind, scene: deser(s.scene), state: deser(s.state), canvas: null });
      }
      for (const pd of d.procs) loadProc(mm, pd);
      mm.children = d.children.map(c => map[c]).filter(x => x !== undefined);
      mm.restored = true;
      created.push(mm);
    }
    // 承载进程属于父系统：恢复到原实例时沿用原进程号，分叉时取新进程号
    let newOwner = null;
    if (snap.carrier) {
      const reuse = !newId && parentM.procs.has(snap.carrier.id);
      if (reuse) { const old = parentM.procs.get(snap.carrier.id); old.dead = true; parentM.procs.delete(old.id); }
      newOwner = loadProc(parentM, snap.carrier, reuse ? snap.carrier.id : parentM.nextPid++);
    }
    if (created.length && newOwner) created[0].owner = newOwner.id;
    if (created.length) created[0].inputQ.push(obj([['type', 'restored'], ['fork', !!newId]]));
    return created.length ? created[0].id : null;
  }

  root.NSVM = {
    OP, OPNAME, Host, typeOf, sizeOf, deepSize, cloneVal, eqVal, toStr, toNum, truthy, obj,
    toJson, fromJson, ser, deser, loadProgram, newMachine, freeMachine, newProc, exec, charge, budgetLeft,
    saveMachine: saveMachine, loadMachine, BI, memAdd, procMemDeep, rand, devCall: devCall
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.NSVM;
})(typeof window !== 'undefined' ? window : globalThis);
