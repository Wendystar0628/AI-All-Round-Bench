'use strict';

// SysScript Bytecode VM — Deterministic, Serializable, Budget-Metered, Recursive-Safe

const OP = {
  PUSH_CONST: 1,
  PUSH_NULL: 2,
  PUSH_TRUE: 3,
  PUSH_FALSE: 4,
  POP: 5,
  DUP: 6,
  LOAD_LOCAL: 7,
  STORE_LOCAL: 8,
  LOAD_UP: 9,
  STORE_UP: 10,
  LOAD_GLOBAL: 11,
  STORE_GLOBAL: 12,
  DEF_GLOBAL: 13,
  ADD: 14,
  SUB: 15,
  MUL: 16,
  DIV: 17,
  MOD: 18,
  NEG: 19,
  NOT: 20,
  EQ: 21,
  NE: 22,
  LT: 23,
  LE: 24,
  GT: 25,
  GE: 26,
  JMP: 27,
  JMP_IF_FALSE: 28,
  JMP_IF_TRUE: 29,
  NEW_ARRAY: 30,
  NEW_OBJECT: 31,
  GET_PROP: 32,
  SET_PROP: 33,
  MAKE_CLOSURE: 34,
  CALL: 35,
  RET: 36,
  SYSCALL: 37,
  BUILTIN: 38,
  TRY: 39,
  END_TRY: 40,
  THROW: 41,
  DEL_PROP: 42,
  HAS_PROP: 43,
  SET_LOCAL_ENV: 44, // for closure capture sanity
  SWAP: 45,
};

const OP_NAMES = Object.fromEntries(Object.entries(OP).map(([k, v]) => [v, k]));

// Pure deterministic builtins available inside SysScript (no DOM, no host timers, no IO).
// Scale-dependent builtins charge ops proportional to input size.
const BUILTIN_NAMES = [
  'len', 'typeof', 'keys', 'push', 'pop', 'shift', 'splice', 'slice',
  'concat', 'indexOf', 'join', 'split', 'substr', 'charAt', 'charCodeAt',
  'fromCharCode', 'toLower', 'toUpper', 'trim', 'startsWith', 'endsWith',
  'replace', 'floor', 'ceil', 'round', 'abs', 'sqrt', 'sin', 'cos', 'tan',
  'asin', 'acos', 'atan2', 'pow', 'exp', 'log', 'min', 'max', 'clamp',
  'rand', 'toNum', 'toStr', 'isNaN', 'isFinite', 'isArray', 'parseInt',
  'jsonParse', 'jsonStringify', 'clone', 'deepEq', 'sortBy', 'hasKey',
  'formatNum', 'bitAnd', 'bitOr', 'bitXor', 'bitShl', 'bitShr',
  'arrayNew', 'objectMerge', 'strFind', 'strPad',
];

const BUILTIN_ID = Object.fromEntries(BUILTIN_NAMES.map((n, i) => [n, i]));

function isClosure(v) {
  return v !== null && typeof v === 'object' && v.__sysFn === true;
}

function nextRand(vm) {
  // mulberry32 — deterministic 32-bit PRNG
  let t = (vm.rngState = (vm.rngState + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function isTruthy(v) {
  return Boolean(v);
}

function toSysType(v) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return 'array';
  if (isClosure(v)) return 'function';
  return typeof v;
}

function sysToStr(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (isClosure(v)) return '[function]';
  if (Array.isArray(v)) return '[' + v.map(sysToStr).join(',') + ']';
  try {
    return JSON.stringify(v);
  } catch {
    return '[object]';
  }
}

function estimateBytes(val, seen = new Set(), budget = 2000) {
  if (budget <= 0) return 0;
  if (val === null || val === undefined) return 4;
  const t = typeof val;
  if (t === 'boolean') return 4;
  if (t === 'number') return 8;
  if (t === 'string') return 24 + val.length * 2;
  if (t !== 'object') return 8;
  if (seen.has(val)) return 8;
  seen.add(val);
  let total = 48;
  if (Array.isArray(val)) {
    const n = val.length;
    total += n * 8;
    const step = n > 200 ? Math.ceil(n / 200) : 1;
    let sampled = 0;
    let sampleCount = 0;
    for (let i = 0; i < n && budget > 0; i += step) {
      sampled += estimateBytes(val[i], seen, budget - 1);
      sampleCount++;
      budget--;
    }
    if (sampleCount > 0) {
      total += Math.round((sampled / sampleCount) * n);
    }
    return total;
  }
  const ks = Object.keys(val);
  total += ks.length * 24;
  for (let i = 0; i < ks.length && budget > 0; i++) {
    total += ks[i].length * 2 + estimateBytes(val[ks[i]], seen, budget - 1);
    budget--;
  }
  return total;
}

function deepCloneSafe(val, maxNodes = 200000, state = { nodes: 0, ops: 0, map: new WeakMap() }) {
  state.ops++;
  if (state.nodes++ > maxNodes) {
    throw new Error('数据克隆超出上限 (clone node limit exceeded)');
  }
  if (val === null || typeof val !== 'object') return val;
  if (state.map.has(val)) return state.map.get(val);
  if (Array.isArray(val)) {
    const out = new Array(val.length);
    state.map.set(val, out);
    for (let i = 0; i < val.length; i++) {
      out[i] = deepCloneSafe(val[i], maxNodes, state);
    }
    return out;
  }
  const out = {};
  state.map.set(val, out);
  const ks = Object.keys(val);
  for (let i = 0; i < ks.length; i++) {
    const k = ks[i];
    out[k] = deepCloneSafe(val[k], maxNodes, state);
  }
  return out;
}

function deepEqual(a, b, state = { ops: 0, seen: new WeakMap() }) {
  state.ops++;
  if (state.ops > 500000) return false;
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b);
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const prev = state.seen.get(a);
  if (prev === b) return true;
  state.seen.set(a, b);
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i], state)) return false;
    }
    return true;
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) {
    const k = ka[i];
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual(a[k], b[k], state)) return false;
  }
  return true;
}

// Cycle-safe graph serialization for lossless snapshots
function serializeGraph(root) {
  const nodes = [];
  const objToId = new Map();

  function encode(v) {
    if (v === null || v === undefined) return null;
    const t = typeof v;
    if (t === 'boolean' || t === 'string') return v;
    if (t === 'number') {
      if (Number.isNaN(v)) return { $s: 'NaN' };
      if (v === Infinity) return { $s: 'Inf' };
      if (v === -Infinity) return { $s: '-Inf' };
      if (Object.is(v, -0)) return { $s: '-0' };
      return v;
    }
    if (t === 'object') {
      if (objToId.has(v)) return { $r: objToId.get(v) };
      const id = nodes.length;
      objToId.set(v, id);
      if (v instanceof Uint8Array || v instanceof ArrayBuffer) {
        const bytes = v instanceof Uint8Array ? v : new Uint8Array(v);
        nodes.push({ $t: 'u8', d: Buffer.from(bytes).toString('base64') });
        return { $r: id };
      }
      if (Array.isArray(v)) {
        const arr = new Array(v.length);
        nodes.push({ $t: 'a', d: arr });
        for (let i = 0; i < v.length; i++) arr[i] = encode(v[i]);
        return { $r: id };
      }
      const obj = {};
      nodes.push({ $t: 'o', d: obj });
      const ks = Object.keys(v);
      for (let i = 0; i < ks.length; i++) {
        const k = ks[i];
        obj[k] = encode(v[k]);
      }
      return { $r: id };
    }
    return null;
  }

  const rootRef = encode(root);
  return { v: 1, r: rootRef, n: nodes };
}

function deserializeGraph(pack) {
  if (!pack || pack.v !== 1) throw new Error('无效的快照序列化格式');
  const nodes = pack.n;
  const live = new Array(nodes.length);

  // First pass: allocate containers
  for (let i = 0; i < nodes.length; i++) {
    const item = nodes[i];
    if (item.$t === 'a') live[i] = new Array(item.d.length);
    else if (item.$t === 'o') live[i] = {};
    else if (item.$t === 'u8') {
      if (typeof Buffer !== 'undefined') {
        live[i] = new Uint8Array(Buffer.from(item.d, 'base64'));
      } else {
        const bin = atob(item.d);
        const u8 = new Uint8Array(bin.length);
        for (let j = 0; j < bin.length; j++) u8[j] = bin.charCodeAt(j);
        live[i] = u8;
      }
    }
  }

  function decode(v) {
    if (v === null || v === undefined || typeof v !== 'object') return v;
    if ('$r' in v && Object.keys(v).length === 1) return live[v.$r];
    if ('$s' in v && Object.keys(v).length === 1) {
      if (v.$s === 'NaN') return NaN;
      if (v.$s === 'Inf') return Infinity;
      if (v.$s === '-Inf') return -Infinity;
      if (v.$s === '-0') return -0;
    }
    return v;
  }

  // Second pass: populate containers
  for (let i = 0; i < nodes.length; i++) {
    const item = nodes[i];
    const target = live[i];
    if (item.$t === 'a') {
      for (let j = 0; j < item.d.length; j++) target[j] = decode(item.d[j]);
    } else if (item.$t === 'o') {
      const ks = Object.keys(item.d);
      for (let j = 0; j < ks.length; j++) target[ks[j]] = decode(item.d[ks[j]]);
    }
  }

  return decode(pack.r);
}

// Create a fresh VM state from compiled bytecode module
function createVMState(codeId, code, args = [], opts = {}) {
  const entryFn = code.funcs[0];
  const entryEnv = { p: null, v: new Array(entryFn.numLocals).fill(null) };
  for (let i = 0; i < Math.min(args.length, entryFn.numParams); i++) {
    entryEnv.v[i] = args[i];
  }
  const globals = Object.assign({}, opts.globals || {});
  return {
    codeId,
    frames: [{ fnIdx: 0, ip: 0, env: entryEnv, tryStack: [], baseSp: 0 }],
    stack: [],
    globals,
    rngState: (opts.seed >>> 0) || 0x12345678,
    status: 'ready', // ready | running | waiting | suspended | exited | error
    error: null,
    exitValue: null,
    wait: null, // { kind: 'time'|'msg'|'yield', wakeAt? }
    pendingSyscall: null, // { name, args }
    pendingWork: null, // { kind, progress, total, payload, result? }
    syscallResultPending: false,
    syscallResult: null,
    workDone: 0,
    workRemaining: 0,
    memBytes: 512,
    memLimit: opts.memLimit || (8 * 1024 * 1024),
    lastMemCheckOp: 0,
    opsSinceYield: 0,
  };
}

function getLine(fn, ip) {
  if (!fn.lines || !fn.lines.length) return 0;
  return fn.lines[Math.min(ip, fn.lines.length - 1)] || 0;
}

function makeError(vm, code, message) {
  const f = vm.frames[vm.frames.length - 1];
  const fn = f ? code.funcs[f.fnIdx] : null;
  const line = f && fn ? getLine(fn, Math.max(0, f.ip - 1)) : 0;
  return {
    message: String(message),
    fn: fn ? fn.name : '<top>',
    line,
  };
}

function raiseRuntimeError(vm, code, errVal) {
  // Check nearest try handler across frames
  while (vm.frames.length > 0) {
    const f = vm.frames[vm.frames.length - 1];
    if (f.tryStack && f.tryStack.length > 0) {
      const handler = f.tryStack.pop();
      vm.stack.length = handler.sp;
      vm.stack.push(typeof errVal === 'object' && errVal !== null ? (errVal.message || sysToStr(errVal)) : errVal);
      f.ip = handler.ip;
      return true;
    }
    vm.frames.pop();
  }
  vm.status = 'error';
  vm.error = typeof errVal === 'object' && errVal !== null && 'message' in errVal
    ? errVal
    : makeError(vm, code, sysToStr(errVal));
  return false;
}

function execBuiltin(id, args, vm) {
  let extraOps = 0;
  const a0 = args[0];
  const a1 = args[1];
  const a2 = args[2];
  let res = null;
  switch (id) {
    case BUILTIN_ID.len:
      res = a0 == null ? 0 : (Array.isArray(a0) || typeof a0 === 'string') ? a0.length : (typeof a0 === 'object' ? Object.keys(a0).length : 0);
      if (typeof a0 === 'object' && a0 && !Array.isArray(a0)) extraOps = Math.ceil(res / 16);
      break;
    case BUILTIN_ID.typeof:
      res = toSysType(a0);
      break;
    case BUILTIN_ID.keys:
      res = (a0 && typeof a0 === 'object' && !Array.isArray(a0)) ? Object.keys(a0) : [];
      extraOps = Math.ceil(res.length / 4);
      break;
    case BUILTIN_ID.push:
      if (Array.isArray(a0)) {
        for (let i = 1; i < args.length; i++) a0.push(args[i]);
        res = a0.length;
        extraOps = args.length - 1;
      } else {
        throw new Error('push() 需要数组参数');
      }
      break;
    case BUILTIN_ID.pop:
      if (Array.isArray(a0)) res = a0.length ? a0.pop() : null;
      else throw new Error('pop() 需要数组参数');
      break;
    case BUILTIN_ID.shift:
      if (Array.isArray(a0)) {
        extraOps = Math.ceil(a0.length / 16);
        res = a0.length ? a0.shift() : null;
      } else throw new Error('shift() 需要数组参数');
      break;
    case BUILTIN_ID.splice:
      if (Array.isArray(a0)) {
        const start = a1 | 0;
        const del = a2 !== undefined ? (a2 | 0) : (a0.length - start);
        const ins = args.slice(3);
        res = a0.splice(start, del, ...ins);
        extraOps = Math.ceil((Math.abs(del) + ins.length + a0.length) / 8);
      } else throw new Error('splice() 需要数组参数');
      break;
    case BUILTIN_ID.slice:
      if (Array.isArray(a0)) {
        res = a0.slice(a1 === undefined ? 0 : a1, a2 === undefined ? undefined : a2);
        extraOps = Math.ceil(res.length / 4);
      } else if (typeof a0 === 'string') {
        res = a0.slice(a1 === undefined ? 0 : a1, a2 === undefined ? undefined : a2);
        extraOps = Math.ceil(res.length / 16);
      } else res = [];
      break;
    case BUILTIN_ID.concat:
      if (Array.isArray(a0)) {
        res = a0.slice();
        for (let i = 1; i < args.length; i++) {
          if (Array.isArray(args[i])) for (let j = 0; j < args[i].length; j++) res.push(args[i][j]);
          else res.push(args[i]);
        }
        extraOps = Math.ceil(res.length / 4);
      } else {
        res = args.map(sysToStr).join('');
        extraOps = Math.ceil(res.length / 16);
      }
      break;
    case BUILTIN_ID.indexOf:
      if (Array.isArray(a0)) {
        res = a0.indexOf(a1, a2 || 0);
        extraOps = Math.ceil((res >= 0 ? res + 1 : a0.length) / 8);
      } else if (typeof a0 === 'string') {
        res = a0.indexOf(sysToStr(a1), a2 || 0);
        extraOps = Math.ceil(a0.length / 32);
      } else res = -1;
      break;
    case BUILTIN_ID.join:
      if (Array.isArray(a0)) {
        const sep = a1 === undefined ? ',' : sysToStr(a1);
        res = a0.map(sysToStr).join(sep);
        extraOps = Math.ceil((a0.length + res.length / 8) / 2);
      } else res = '';
      break;
    case BUILTIN_ID.split:
      if (typeof a0 === 'string') {
        res = a0.split(a1 === undefined ? '' : sysToStr(a1));
        extraOps = Math.ceil((a0.length / 8) + res.length / 2);
      } else res = [];
      break;
    case BUILTIN_ID.substr:
      res = typeof a0 === 'string' ? a0.slice(a1 | 0, a2 === undefined ? undefined : ((a1 | 0) + (a2 | 0))) : '';
      extraOps = Math.ceil(res.length / 24);
      break;
    case BUILTIN_ID.charAt:
      res = typeof a0 === 'string' ? (a0.charAt(a1 | 0) || '') : '';
      break;
    case BUILTIN_ID.charCodeAt:
      res = typeof a0 === 'string' && (a1 | 0) >= 0 && (a1 | 0) < a0.length ? a0.charCodeAt(a1 | 0) : -1;
      break;
    case BUILTIN_ID.fromCharCode:
      res = String.fromCharCode(a0 | 0);
      break;
    case BUILTIN_ID.toLower:
      res = sysToStr(a0).toLowerCase();
      extraOps = Math.ceil(res.length / 24);
      break;
    case BUILTIN_ID.toUpper:
      res = sysToStr(a0).toUpperCase();
      extraOps = Math.ceil(res.length / 24);
      break;
    case BUILTIN_ID.trim:
      res = sysToStr(a0).trim();
      extraOps = Math.ceil(res.length / 32);
      break;
    case BUILTIN_ID.startsWith:
      res = sysToStr(a0).startsWith(sysToStr(a1));
      extraOps = Math.ceil(sysToStr(a1).length / 16);
      break;
    case BUILTIN_ID.endsWith:
      res = sysToStr(a0).endsWith(sysToStr(a1));
      extraOps = Math.ceil(sysToStr(a1).length / 16);
      break;
    case BUILTIN_ID.replace: {
      const s = sysToStr(a0);
      const from = sysToStr(a1);
      const to = sysToStr(a2);
      res = a3Truthy(args[3]) ? s.split(from).join(to) : s.replace(from, to);
      extraOps = Math.ceil((s.length + res.length) / 16);
      break;
    }
    case BUILTIN_ID.floor: res = Math.floor(Number(a0) || 0); break;
    case BUILTIN_ID.ceil: res = Math.ceil(Number(a0) || 0); break;
    case BUILTIN_ID.round: res = Math.round(Number(a0) || 0); break;
    case BUILTIN_ID.abs: res = Math.abs(Number(a0) || 0); break;
    case BUILTIN_ID.sqrt: res = Math.sqrt(Math.max(0, Number(a0) || 0)); break;
    case BUILTIN_ID.sin: res = Math.sin(Number(a0) || 0); break;
    case BUILTIN_ID.cos: res = Math.cos(Number(a0) || 0); break;
    case BUILTIN_ID.tan: res = Math.tan(Number(a0) || 0); break;
    case BUILTIN_ID.asin: res = Math.asin(Math.max(-1, Math.min(1, Number(a0) || 0))); break;
    case BUILTIN_ID.acos: res = Math.acos(Math.max(-1, Math.min(1, Number(a0) || 0))); break;
    case BUILTIN_ID.atan2: res = Math.atan2(Number(a0) || 0, Number(a1) || 0); break;
    case BUILTIN_ID.pow: res = Math.pow(Number(a0) || 0, Number(a1) || 0); break;
    case BUILTIN_ID.exp: res = Math.exp(Number(a0) || 0); break;
    case BUILTIN_ID.log: res = Math.log(Math.max(1e-12, Number(a0) || 0)); break;
    case BUILTIN_ID.min: res = Math.min(...args.map((x) => Number(x))); break;
    case BUILTIN_ID.max: res = Math.max(...args.map((x) => Number(x))); break;
    case BUILTIN_ID.clamp: {
      const x = Number(a0) || 0;
      const lo = Number(a1) || 0;
      const hi = Number(a2) || 0;
      res = x < lo ? lo : (x > hi ? hi : x);
      break;
    }
    case BUILTIN_ID.rand: res = nextRand(vm); break;
    case BUILTIN_ID.toNum: res = Number(a0); break;
    case BUILTIN_ID.toStr: res = sysToStr(a0); extraOps = Math.ceil(res.length / 24); break;
    case BUILTIN_ID.isNaN: res = Number.isNaN(Number(a0)); break;
    case BUILTIN_ID.isFinite: res = Number.isFinite(Number(a0)); break;
    case BUILTIN_ID.isArray: res = Array.isArray(a0); break;
    case BUILTIN_ID.parseInt: res = parseInt(sysToStr(a0), a1 || 10); break;
    case BUILTIN_ID.jsonParse: {
      const s = sysToStr(a0);
      res = JSON.parse(s);
      extraOps = Math.ceil(s.length / 8);
      break;
    }
    case BUILTIN_ID.jsonStringify: {
      res = JSON.stringify(a0);
      if (res === undefined) res = 'null';
      extraOps = Math.ceil(res.length / 8);
      break;
    }
    case BUILTIN_ID.clone: {
      const st = { nodes: 0, ops: 0, map: new WeakMap() };
      res = deepCloneSafe(a0, 150000, st);
      extraOps = Math.ceil(st.ops / 2);
      break;
    }
    case BUILTIN_ID.deepEq: {
      const st = { ops: 0, seen: new WeakMap() };
      res = deepEqual(a0, a1, st);
      extraOps = Math.ceil(st.ops / 4);
      break;
    }
    case BUILTIN_ID.sortBy: {
      if (Array.isArray(a0)) {
        const key = a1;
        const dir = a2 === 'desc' ? -1 : 1;
        res = a0.slice().sort((x, y) => {
          const vx = key ? (x ? x[key] : null) : x;
          const vy = key ? (y ? y[key] : null) : y;
          if (vx === vy) return 0;
          if (vx == null) return -1 * dir;
          if (vy == null) return 1 * dir;
          if (typeof vx === 'number' && typeof vy === 'number') return (vx - vy) * dir;
          return String(vx).localeCompare(String(vy), 'zh-CN') * dir;
        });
        extraOps = Math.ceil(res.length * Math.log2(Math.max(2, res.length)));
      } else res = [];
      break;
    }
    case BUILTIN_ID.hasKey:
      res = a0 !== null && typeof a0 === 'object' && Object.prototype.hasOwnProperty.call(a0, sysToStr(a1));
      break;
    case BUILTIN_ID.formatNum: {
      const n = Number(a0);
      res = Number.isFinite(n) ? n.toFixed(Math.max(0, Math.min(8, a1 | 0))) : 'NaN';
      break;
    }
    case BUILTIN_ID.bitAnd: res = (a0 | 0) & (a1 | 0); break;
    case BUILTIN_ID.bitOr: res = (a0 | 0) | (a1 | 0); break;
    case BUILTIN_ID.bitXor: res = (a0 | 0) ^ (a1 | 0); break;
    case BUILTIN_ID.bitShl: res = (a0 | 0) << (a1 | 0); break;
    case BUILTIN_ID.bitShr: res = (a0 | 0) >> (a1 | 0); break;
    case BUILTIN_ID.arrayNew: {
      const n = Math.max(0, Math.min(100000, a0 | 0));
      res = new Array(n).fill(a1 === undefined ? null : a1);
      extraOps = Math.ceil(n / 4);
      break;
    }
    case BUILTIN_ID.objectMerge: {
      const out = {};
      for (let i = 0; i < args.length; i++) {
        const src = args[i];
        if (src && typeof src === 'object' && !Array.isArray(src)) {
          const ks = Object.keys(src);
          for (let j = 0; j < ks.length; j++) out[ks[j]] = src[ks[j]];
          extraOps += Math.ceil(ks.length / 4);
        }
      }
      res = out;
      break;
    }
    case BUILTIN_ID.strFind:
      res = typeof a0 === 'string' ? a0.indexOf(sysToStr(a1), a2 | 0) : -1;
      extraOps = typeof a0 === 'string' ? Math.ceil(a0.length / 32) : 0;
      break;
    case BUILTIN_ID.strPad: {
      const s = sysToStr(a0);
      const len = Math.max(0, Math.min(256, a1 | 0));
      const ch = a2 === undefined ? ' ' : sysToStr(a2);
      res = s.padStart(len, ch);
      extraOps = Math.ceil(res.length / 24);
      break;
    }
    default:
      throw new Error(`未知内建函数 id=${id}`);
  }
  return { value: res, extraOps };
}

function a3Truthy(v) {
  return Boolean(v);
}

// Step a VM up to `maxOps` logical operations.
// Returns { event: 'budget'|'syscall'|'exited'|'error'|'suspended', opsUsed, name?, args?, error?, exitValue? }
function vmStep(vm, code, maxOps) {
  if (!vm || !code) return { event: 'error', opsUsed: 0, error: { message: 'Missing VM or bytecode' } };
  if (vm.status === 'exited') return { event: 'exited', opsUsed: 0, exitValue: vm.exitValue };
  if (vm.status === 'error') return { event: 'error', opsUsed: 0, error: vm.error };
  if (vm.status === 'suspended') return { event: 'suspended', opsUsed: 0 };

  if (vm.syscallResultPending) {
    vm.stack.push(vm.syscallResult);
    vm.syscallResult = null;
    vm.syscallResultPending = false;
    vm.pendingSyscall = null;
  }

  let opsUsed = 0;
  const limit = Math.max(0, maxOps | 0);
  if (limit === 0) return { event: 'budget', opsUsed: 0 };

  vm.status = 'running';
  const funcs = code.funcs;
  const consts = code.consts;
  const stack = vm.stack;
  const frames = vm.frames;
  const globals = vm.globals;

  // Guard against runaway JS recursion/memory
  let memTick = 0;

  while (opsUsed < limit && frames.length > 0) {
    const frame = frames[frames.length - 1];
    const fn = funcs[frame.fnIdx];
    const ins = fn.code[frame.ip++];
    if (!ins) {
      // Implicit return null
      frames.pop();
      if (frames.length === 0) {
        vm.status = 'exited';
        vm.exitValue = null;
        vm.workDone += opsUsed;
        return { event: 'exited', opsUsed, exitValue: null };
      }
      stack.length = frame.baseSp;
      stack.push(null);
      continue;
    }

    opsUsed++;
    memTick++;
    if (memTick >= 2048) {
      memTick = 0;
      const bytes = estimateBytes(globals, new Set(), 500) + estimateBytes(stack, new Set(), 300) + frames.length * 160;
      // Add env estimate sampled across active frames
      let envBytes = 0;
      for (let i = 0; i < Math.min(frames.length, 16); i++) {
        envBytes += estimateBytes(frames[i].env.v, new Set(), 200);
      }
      vm.memBytes = bytes + envBytes;
      if (vm.memBytes > vm.memLimit) {
        vm.workDone += opsUsed;
        vm.status = 'error';
        vm.error = makeError(vm, code, `内存配额不足 (${vm.memBytes} / ${vm.memLimit} 字节)`);
        return { event: 'error', opsUsed, error: vm.error };
      }
    }

    const op = ins[0];
    try {
      switch (op) {
        case OP.PUSH_CONST:
          stack.push(consts[ins[1]]);
          break;
        case OP.PUSH_NULL:
          stack.push(null);
          break;
        case OP.PUSH_TRUE:
          stack.push(true);
          break;
        case OP.PUSH_FALSE:
          stack.push(false);
          break;
        case OP.POP:
          stack.pop();
          break;
        case OP.DUP:
          stack.push(stack[stack.length - 1]);
          break;
        case OP.SWAP: {
          const n = stack.length;
          const t = stack[n - 1];
          stack[n - 1] = stack[n - 2];
          stack[n - 2] = t;
          break;
        }
        case OP.LOAD_LOCAL:
          stack.push(frame.env.v[ins[1]]);
          break;
        case OP.STORE_LOCAL:
          frame.env.v[ins[1]] = stack[stack.length - 1];
          break;
        case OP.LOAD_UP: {
          let e = frame.env;
          for (let d = 0; d < ins[1]; d++) e = e.p;
          stack.push(e.v[ins[2]]);
          break;
        }
        case OP.STORE_UP: {
          let e = frame.env;
          for (let d = 0; d < ins[1]; d++) e = e.p;
          e.v[ins[2]] = stack[stack.length - 1];
          break;
        }
        case OP.LOAD_GLOBAL: {
          const name = consts[ins[1]];
          stack.push(Object.prototype.hasOwnProperty.call(globals, name) ? globals[name] : null);
          break;
        }
        case OP.STORE_GLOBAL:
        case OP.DEF_GLOBAL: {
          const name = consts[ins[1]];
          globals[name] = stack[stack.length - 1];
          break;
        }
        case OP.ADD: {
          const b = stack.pop();
          const a = stack.pop();
          if (typeof a === 'string' || typeof b === 'string') {
            const sa = sysToStr(a);
            const sb = sysToStr(b);
            const outLen = sa.length + sb.length;
            if (outLen > 2097152) throw new Error('字符串长度超过内存安全上限 (2MB)');
            opsUsed += Math.ceil(outLen / 64);
            stack.push(sa + sb);
          } else {
            stack.push((Number(a) || 0) + (Number(b) || 0));
          }
          break;
        }
        case OP.SUB: { const b = stack.pop(); const a = stack.pop(); stack.push(a - b); break; }
        case OP.MUL: { const b = stack.pop(); const a = stack.pop(); stack.push(a * b); break; }
        case OP.DIV: { const b = stack.pop(); const a = stack.pop(); stack.push(b === 0 ? NaN : a / b); break; }
        case OP.MOD: { const b = stack.pop(); const a = stack.pop(); stack.push(b === 0 ? NaN : a % b); break; }
        case OP.NEG: stack.push(-stack.pop()); break;
        case OP.NOT: stack.push(!isTruthy(stack.pop())); break;
        case OP.EQ: {
          const b = stack.pop();
          const a = stack.pop();
          if (typeof a === 'string' && typeof b === 'string') {
            opsUsed += Math.ceil(Math.min(a.length, b.length) / 64);
          }
          stack.push(a === b);
          break;
        }
        case OP.NE: {
          const b = stack.pop();
          const a = stack.pop();
          if (typeof a === 'string' && typeof b === 'string') {
            opsUsed += Math.ceil(Math.min(a.length, b.length) / 64);
          }
          stack.push(a !== b);
          break;
        }
        case OP.LT: { const b = stack.pop(); const a = stack.pop(); stack.push(a < b); break; }
        case OP.LE: { const b = stack.pop(); const a = stack.pop(); stack.push(a <= b); break; }
        case OP.GT: { const b = stack.pop(); const a = stack.pop(); stack.push(a > b); break; }
        case OP.GE: { const b = stack.pop(); const a = stack.pop(); stack.push(a >= b); break; }
        case OP.JMP: frame.ip = ins[1]; break;
        case OP.JMP_IF_FALSE: {
          const v = stack.pop();
          if (!isTruthy(v)) frame.ip = ins[1];
          break;
        }
        case OP.JMP_IF_TRUE: {
          const v = stack.pop();
          if (isTruthy(v)) frame.ip = ins[1];
          break;
        }
        case OP.NEW_ARRAY: {
          const count = ins[1];
          const arr = new Array(count);
          for (let i = count - 1; i >= 0; i--) arr[i] = stack.pop();
          opsUsed += Math.ceil(count / 8);
          stack.push(arr);
          break;
        }
        case OP.NEW_OBJECT: {
          const count = ins[1];
          const obj = {};
          const keys = new Array(count);
          const vals = new Array(count);
          for (let i = count - 1; i >= 0; i--) {
            vals[i] = stack.pop();
            keys[i] = sysToStr(stack.pop());
          }
          for (let i = 0; i < count; i++) {
            const k = keys[i];
            if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
            obj[k] = vals[i];
          }
          opsUsed += Math.ceil(count / 4);
          stack.push(obj);
          break;
        }
        case OP.GET_PROP: {
          const key = stack.pop();
          const target = stack.pop();
          if (target === null || target === undefined) {
            stack.push(null);
          } else if (Array.isArray(target)) {
            if (key === 'length') stack.push(target.length);
            else stack.push(target[key] !== undefined ? target[key] : null);
          } else if (typeof target === 'string') {
            if (key === 'length') stack.push(target.length);
            else {
              const idx = key | 0;
              stack.push(idx >= 0 && idx < target.length ? target[idx] : null);
            }
          } else if (typeof target === 'object') {
            const k = typeof key === 'string' ? key : sysToStr(key);
            if (k === '__proto__' || k === 'constructor' || k === 'prototype') stack.push(null);
            else stack.push(Object.prototype.hasOwnProperty.call(target, k) ? target[k] : null);
          } else {
            stack.push(null);
          }
          break;
        }
        case OP.SET_PROP: {
          const val = stack.pop();
          const key = stack.pop();
          const target = stack.pop();
          if (target === null || target === undefined || typeof target !== 'object') {
            throw new Error(`无法对 ${toSysType(target)} 设置属性 ${sysToStr(key)}`);
          }
          if (Array.isArray(target)) {
            const idx = key | 0;
            if (idx < 0 || idx > 200000) throw new Error(`数组索引越界: ${idx}`);
            target[idx] = val;
          } else {
            const k = typeof key === 'string' ? key : sysToStr(key);
            if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') {
              target[k] = val;
            }
          }
          stack.push(val);
          break;
        }
        case OP.DEL_PROP: {
          const key = stack.pop();
          const target = stack.pop();
          if (target && typeof target === 'object' && !Array.isArray(target)) {
            delete target[sysToStr(key)];
          }
          stack.push(true);
          break;
        }
        case OP.HAS_PROP: {
          const key = stack.pop();
          const target = stack.pop();
          stack.push(Boolean(target && typeof target === 'object' && Object.prototype.hasOwnProperty.call(target, sysToStr(key))));
          break;
        }
        case OP.MAKE_CLOSURE: {
          const fnIdx = ins[1];
          stack.push({ __sysFn: true, fnIdx, env: frame.env });
          break;
        }
        case OP.CALL: {
          const argc = ins[1];
          const args = new Array(argc);
          for (let i = argc - 1; i >= 0; i--) args[i] = stack.pop();
          const callee = stack.pop();
          if (!isClosure(callee)) {
            throw new Error(`尝试调用非函数值: ${toSysType(callee)}`);
          }
          if (frames.length >= 128) {
            throw new Error('调用栈溢出 (stack overflow)');
          }
          const cfn = funcs[callee.fnIdx];
          const cenv = { p: callee.env, v: new Array(cfn.numLocals).fill(null) };
          for (let i = 0; i < Math.min(argc, cfn.numParams); i++) cenv.v[i] = args[i];
          frames.push({ fnIdx: callee.fnIdx, ip: 0, env: cenv, tryStack: [], baseSp: stack.length });
          break;
        }
        case OP.RET: {
          const retVal = stack.pop();
          frames.pop();
          if (frames.length === 0) {
            vm.status = 'exited';
            vm.exitValue = retVal;
            vm.workDone += opsUsed;
            return { event: 'exited', opsUsed, exitValue: retVal };
          }
          stack.length = frame.baseSp;
          stack.push(retVal);
          break;
        }
        case OP.SYSCALL: {
          const argc = ins[1];
          const args = new Array(argc);
          for (let i = argc - 1; i >= 0; i--) args[i] = stack.pop();
          const name = sysToStr(stack.pop());
          vm.pendingSyscall = { name, args };
          vm.workDone += opsUsed;
          return { event: 'syscall', opsUsed, name, args };
        }
        case OP.BUILTIN: {
          const bid = ins[1];
          const argc = ins[2];
          const args = new Array(argc);
          for (let i = argc - 1; i >= 0; i--) args[i] = stack.pop();
          const { value, extraOps } = execBuiltin(bid, args, vm);
          opsUsed += extraOps;
          memTick += extraOps;
          stack.push(value);
          break;
        }
        case OP.TRY:
          frame.tryStack.push({ ip: ins[1], sp: stack.length });
          break;
        case OP.END_TRY:
          frame.tryStack.pop();
          break;
        case OP.THROW: {
          const val = stack.pop();
          if (!raiseRuntimeError(vm, code, val)) {
            vm.workDone += opsUsed;
            return { event: 'error', opsUsed, error: vm.error };
          }
          break;
        }
        default:
          throw new Error(`未知字节码指令: ${op}`);
      }
    } catch (err) {
      if (!raiseRuntimeError(vm, code, makeError(vm, code, err.message || String(err)))) {
        vm.workDone += opsUsed;
        return { event: 'error', opsUsed, error: vm.error };
      }
    }
  }

  vm.workDone += opsUsed;
  if (frames.length === 0) {
    vm.status = 'exited';
    vm.exitValue = stack.length ? stack[stack.length - 1] : null;
    return { event: 'exited', opsUsed, exitValue: vm.exitValue };
  }
  vm.status = 'ready';
  return { event: 'budget', opsUsed };
}

function hashSource(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0') + '-' + str.length;
}

module.exports = {
  OP,
  OP_NAMES,
  BUILTIN_NAMES,
  BUILTIN_ID,
  isClosure,
  createVMState,
  vmStep,
  estimateBytes,
  deepCloneSafe,
  deepEqual,
  serializeGraph,
  deserializeGraph,
  hashSource,
  sysToStr,
};
