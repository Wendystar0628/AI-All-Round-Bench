/* NS 虚拟机：可序列化、可抢占、可嵌套的字节码解释器。
   程序（内核、窗口管理、应用）都由它按“逻辑执行预算”运行。*/
(function (G) {
'use strict';
const OP = { K:1, NIL:2, TRUE:3, FALSE:4, LL:5, SL:6, LG:7, SG:8, POP:9, ADD:10, SUB:11, MUL:12, DIV:13, MOD:14,
  NEG:15, NOT:16, EQ:17, NE:18, LT:19, LE:20, GT:21, GE:22, JMP:23, JF:24, JT:25, JFK:26, JTK:27, IDX:28, SIDX:29,
  ARR:30, MAP:31, CALL:32, CALLB:33, RET:34, RETN:35, DUP:36 };

class NSError extends Error {}
const BLOCK = { block: true };

function newMap() { return Object.create(null); }
function isMap(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Code); }

class Code {
  constructor(o) {
    this.code = (o.code instanceof Int32Array) ? o.code : Int32Array.from(o.code);
    this.consts = o.consts; this.funcs = o.funcs; this.ng = o.ng | 0; this.gn = o.gn || []; this.lines = o.lines || [];
    this.fidx = Object.create(null);
    for (let i = 0; i < this.funcs.length; i++) this.fidx[this.funcs[i][0]] = i;
    this._id = null;
  }
  get id() { if (!this._id) this._id = hashStr(JSON.stringify([Array.from(this.code), this.consts, this.funcs])); return this._id; }
  get size() { return this.code.length * 4 + JSON.stringify(this.consts).length * 2 + 64 * this.funcs.length; }
  toJSON() { return { code: Array.from(this.code), consts: this.consts, funcs: this.funcs, ng: this.ng, gn: this.gn, lines: this.lines }; }
}

function hashStr(s) { // FNV-1a 32 位 + 长度，十六进制
  let h = 0x811c9dc5 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0') + (s.length & 0xffff).toString(16).padStart(4, '0');
}

let vmCounter = 0;
class VM {
  constructor(code, args, opts) {
    opts = opts || {};
    this.vid = ++vmCounter;
    this.code = code; this.globals = new Array(code.ng).fill(null);
    this.stack = []; this.sp = 0; this.pc = 0; this.base = 0; this.fn = -1; this.frames = [];
    this.status = 'ready'; this.result = null; this.err = null; this.args = args === undefined ? null : args;
    this.kids = Object.create(null); this.nextKid = 1;
    this.rng = (opts.seed != null ? opts.seed : 0x9e3779b9) >>> 0;
    this.used = 0; this.debt = 0; this.work = null;
    this.mem = 0; this.alloc = 0; this.memLimit = opts.mem || 0; this.name = opts.name || '';
    this.waitRet = false; this.pend = null; this.ctl = null; this.bleft = 0; this.dev = null;
    this.tag = opts.tag || null;
  }
}

// ---------- 值工具 ----------
function tostr(v) {
  if (v === null || v === undefined) return 'nil';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toPrecision(12));
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (v instanceof Code) return '<code>';
  try { return JSON.stringify(v); } catch (e) { return '<obj>'; }
}
function typeOf(v) {
  if (v === null || v === undefined) return 'nil';
  const t = typeof v;
  if (t === 'number') return 'num'; if (t === 'string') return 'str'; if (t === 'boolean') return 'bool';
  if (Array.isArray(v)) return 'arr'; if (v instanceof Code) return 'code'; return 'map';
}
function truthy(v) { return v !== null && v !== false && v !== undefined; }

// 深拷贝（跨系统边界用）；返回 [副本, 单元数]
function deepcopy(v, cnt) {
  if (v === null || typeof v !== 'object') { cnt.n += (typeof v === 'string' && v.length > 64) ? 1 + (v.length >> 6) : 1; return v === undefined ? null : v; }
  if (v instanceof Code) { cnt.n++; return v; }
  if (Array.isArray(v)) {
    const r = new Array(v.length); cnt.n += 1;
    for (let i = 0; i < v.length; i++) { const x = v[i]; r[i] = (x !== null && typeof x === 'object') ? deepcopy(x, cnt) : (cnt.n++, x === undefined ? null : x); }
    return r;
  }
  const r = newMap(); cnt.n += 1;
  for (const k in v) { cnt.n += 1; const x = v[k]; r[k] = (x !== null && typeof x === 'object') ? deepcopy(x, cnt) : (cnt.n++, x === undefined ? null : x); }
  return r;
}
function copyVal(v) { const c = { n: 0 }; return [deepcopy(v, c), c.n]; }

// 估算堆占用（字节）
function sizeOf(v, seen) {
  let total = 0; const stack = [v];
  while (stack.length) {
    const x = stack.pop();
    if (x === null || x === undefined) { total += 8; continue; }
    const t = typeof x;
    if (t === 'number' || t === 'boolean') { total += 8; continue; }
    if (t === 'string') { total += 16 + x.length * 2; continue; }
    if (x instanceof Code) { if (!seen.has(x)) { seen.add(x); total += x.size; } continue; }
    if (seen.has(x)) { total += 8; continue; }
    seen.add(x);
    if (Array.isArray(x)) { total += 24 + 8 * x.length; for (let i = 0; i < x.length; i++) { const e = x[i]; if (e !== null && typeof e === 'object') stack.push(e); else if (typeof e === 'string') total += 16 + e.length * 2; } }
    else { total += 32; for (const k in x) { total += 24 + k.length * 2; const e = x[k]; if (e !== null && typeof e === 'object') stack.push(e); else if (typeof e === 'string') total += 16 + e.length * 2; } }
  }
  return total;
}
function vmHeap(vm, seen) {
  seen = seen || new Set();
  let n = sizeOf(vm.globals, seen) + sizeOf(vm.stack.slice(0, vm.sp), seen) + sizeOf(vm.args, seen) + 256;
  if (!seen.has(vm.code)) { seen.add(vm.code); n += vm.code.size; }
  if (vm.dev && vm.dev.diskBytes) n += 0;
  return n;
}
function vmTotalMem(vm) { let n = vmHeap(vm); for (const h in vm.kids) n += vmTotalMem(vm.kids[h]); return n; }

function lineOf(code, pc) {
  const L = code.lines; let lo = 0, hi = (L.length >> 1) - 1, ans = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (L[mid * 2] <= pc) { ans = L[mid * 2 + 1]; lo = mid + 1; } else hi = mid - 1; }
  return ans;
}

// ---------- 内建函数 ----------
const BI = Object.create(null);
function def(name, fn) { BI[name] = fn; }
function cost(vm, n) { vm.bleft -= n; }
function num(x, d) { return typeof x === 'number' ? x : (d === undefined ? 0 : d); }
function chk(vm, bytes) {
  vm.alloc += bytes;
}
def('len', (vm, a) => { const x = a[0]; if (typeof x === 'string' || Array.isArray(x)) return x.length; if (isMap(x)) return Object.keys(x).length; return 0; });
def('push', (vm, a) => { const arr = a[0]; if (!Array.isArray(arr)) throw new NSError('push: 需要数组'); arr.push(a[1] === undefined ? null : a[1]); chk(vm, 8); return arr.length; });
def('pop', (vm, a) => { const r = a[0].pop(); return r === undefined ? null : r; });
def('shift', (vm, a) => { const r = a[0].shift(); cost(vm, a[0].length >> 4); return r === undefined ? null : r; });
def('unshift', (vm, a) => { a[0].unshift(a[1]); cost(vm, a[0].length >> 4); chk(vm, 8); return a[0].length; });
def('insert', (vm, a) => { a[0].splice(num(a[1]), 0, a[2]); cost(vm, a[0].length >> 4); chk(vm, 8); return a[0].length; });
def('remove', (vm, a) => { const r = a[0].splice(num(a[1]), 1); cost(vm, a[0].length >> 4); return r.length ? r[0] : null; });
def('slice', (vm, a) => { const x = a[0]; const i = num(a[1]), j = a[2] == null ? undefined : num(a[2]); const r = x.slice(i, j); cost(vm, r.length >> 4); chk(vm, 8 * (r.length || 0)); return r; });
def('concat', (vm, a) => { const r = a[0].concat(a[1]); cost(vm, r.length >> 4); chk(vm, 8 * r.length); return r; });
def('keys', (vm, a) => { const r = isMap(a[0]) ? Object.keys(a[0]) : []; cost(vm, r.length >> 3); chk(vm, 16 * r.length); return r; });
def('values', (vm, a) => { const r = isMap(a[0]) ? Object.values(a[0]) : []; cost(vm, r.length >> 3); chk(vm, 8 * r.length); return r; });
def('has', (vm, a) => { const m = a[0]; if (isMap(m)) return a[1] in m; if (Array.isArray(m)) return num(a[1], -1) >= 0 && a[1] < m.length; return false; });
def('del', (vm, a) => { if (isMap(a[0])) { const had = a[1] in a[0]; delete a[0][a[1]]; return had; } return false; });
def('sort', (vm, a) => { const x = a[0]; cost(vm, (x.length * Math.log2(x.length + 2)) | 0); x.sort((p, q) => (p < q ? -1 : p > q ? 1 : 0)); return x; });
def('sortby', (vm, a) => { const x = a[0], k = a[1]; cost(vm, (x.length * Math.log2(x.length + 2)) | 0); x.sort((p, q) => { const u = p[k], v = q[k]; return u < v ? -1 : u > v ? 1 : 0; }); return x; });
def('reverse', (vm, a) => { a[0].reverse(); return a[0]; });
def('indexof', (vm, a) => { const x = a[0]; cost(vm, (x.length >> 4)); const r = x.indexOf(a[1], a[2] == null ? 0 : a[2]); return r; });
def('join', (vm, a) => { const x = a[0]; cost(vm, x.length >> 3); chk(vm, 16 * x.length); return x.map(tostr).join(a[1] == null ? '' : a[1]); });
def('split', (vm, a) => { const r = String(a[0]).split(a[1]); cost(vm, r.length >> 3); chk(vm, 16 * r.length); return r; });
def('substr', (vm, a) => { const s = String(a[0]); const i = num(a[1]); return a[2] == null ? s.substring(i) : s.substr(i, num(a[2])); });
def('upper', (vm, a) => String(a[0]).toUpperCase());
def('lower', (vm, a) => String(a[0]).toLowerCase());
def('trim', (vm, a) => String(a[0]).trim());
def('startswith', (vm, a) => String(a[0]).startsWith(a[1]));
def('endswith', (vm, a) => String(a[0]).endsWith(a[1]));
def('contains', (vm, a) => { const x = a[0]; cost(vm, (x.length >> 4)); return x.indexOf(a[1]) >= 0; });
def('replace', (vm, a) => { const s = String(a[0]); cost(vm, s.length >> 4); return s.split(a[1]).join(a[2]); });
def('charcode', (vm, a) => { const c = String(a[0]).charCodeAt(num(a[1])); return Number.isNaN(c) ? -1 : c; });
def('chr', (vm, a) => String.fromCharCode(num(a[0])));
def('str', (vm, a) => tostr(a[0]));
def('num', (vm, a) => { const x = a[0]; if (typeof x === 'number') return x; const n = parseFloat(x); return Number.isNaN(n) ? null : n; });
def('int', (vm, a) => { const n = typeof a[0] === 'number' ? a[0] : parseFloat(a[0]); return Number.isNaN(n) ? 0 : Math.trunc(n); });
def('floor', (vm, a) => Math.floor(num(a[0]))); def('ceil', (vm, a) => Math.ceil(num(a[0]))); def('round', (vm, a) => Math.round(num(a[0])));
def('abs', (vm, a) => Math.abs(num(a[0]))); def('sqrt', (vm, a) => Math.sqrt(num(a[0])));
def('sin', (vm, a) => Math.sin(num(a[0]))); def('cos', (vm, a) => Math.cos(num(a[0]))); def('tan', (vm, a) => Math.tan(num(a[0])));
def('atan2', (vm, a) => Math.atan2(num(a[0]), num(a[1]))); def('pow', (vm, a) => Math.pow(num(a[0]), num(a[1])));
def('exp', (vm, a) => Math.exp(num(a[0]))); def('log', (vm, a) => Math.log(num(a[0])));
def('min', (vm, a) => Math.min(num(a[0]), num(a[1]))); def('max', (vm, a) => Math.max(num(a[0]), num(a[1])));
def('sign', (vm, a) => Math.sign(num(a[0])));
def('fmt', (vm, a) => num(a[0]).toFixed(num(a[1], 2)));
def('type', (vm, a) => typeOf(a[0]));
def('copy', (vm, a) => { const [r, n] = copyVal(a[0]); cost(vm, n >> 4); chk(vm, n * 8); return r; });
def('json', (vm, a) => { const s = JSON.stringify(a[0]); cost(vm, s.length >> 5); return s === undefined ? 'null' : s; });
def('unjson', (vm, a) => { try { const o = JSON.parse(a[0], function (k, v) { if (v && typeof v === 'object' && !Array.isArray(v)) { const m = newMap(); for (const kk in v) m[kk] = v[kk]; return m; } return v; }); cost(vm, String(a[0]).length >> 5); return o; } catch (e) { return null; } });
def('hash', (vm, a) => { const s = tostr(a[0]); cost(vm, s.length >> 5); return hashStr(s); });
def('rand', (vm) => { let t = (vm.rng += 0x6D2B79F5) >>> 0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); vm.rng = vm.rng >>> 0; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; });
def('srand', (vm, a) => { vm.rng = num(a[0], 1) >>> 0; return null; });
def('callf', () => { throw new NSError('callf 只能直接调用'); });
def('budget', (vm) => vm.bleft);
def('args', (vm) => vm.args);
def('hasfn', (vm, a) => a[0] in vm.code.fidx);
def('yield', (vm) => { vm.ctl = 'yield'; return null; });
def('exit', (vm, a) => { vm.ctl = 'exit'; vm.result = a[0] === undefined ? null : a[0]; return null; });
def('sys', (vm, a) => { vm.ctl = 'sys'; vm.pend = { name: String(a[0]), args: a.slice(1) }; return null; });
def('sysv', (vm, a) => { vm.ctl = 'sys'; vm.pend = { name: String(a[0]), args: Array.isArray(a[1]) ? a[1] : [] }; return null; });
def('burn', (vm, a) => { vm.bleft -= Math.max(0, num(a[0])); return null; });
def('sizeof', (vm, a) => { const n = sizeOf(a[0], new Set()); vm.bleft -= n >> 9; return n; });
def('vm_used', (vm, a) => { const k = vm.kids[a[0]]; return k ? k.used : 0; });
def('textwidth', (vm, a) => textWidth(String(a[0]), num(a[1], 14), !!a[2]));
def('now_ms', () => 0); // 占位：程序不能读宿主时钟
function textWidth(s, size, bold) {
  let w = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c > 0x2e80) w += 1;
    else if (c === 32) w += 0.3;
    else if ('iljI.,;:!\'|`'.indexOf(s[i]) >= 0) w += 0.28;
    else if ('mwMW@%'.indexOf(s[i]) >= 0) w += 0.86;
    else if (c >= 65 && c <= 90) w += 0.64;
    else if (c >= 48 && c <= 57) w += 0.56;
    else w += 0.54;
  }
  return Math.round(w * size * (bold ? 1.05 : 1) * 10) / 10;
}

// 虚拟机管理（内核通过它托管下层进程/子系统）
def('vm_new', (vm, a) => {
  const code = a[0]; if (!(code instanceof Code)) throw new NSError('vm_new: 需要代码对象');
  const o = isMap(a[2]) ? a[2] : {};
  const kid = new VM(code, copyVal(a[1] === undefined ? null : a[1])[0], { mem: o.mem, name: o.name, seed: o.seed });
  if (o.dev) { kid.dev = G.NS.makeDev ? G.NS.makeDev(o) : { id: o.id }; }
  kid.mem = vmHeap(kid);
  const h = vm.nextKid++; vm.kids[h] = kid; cost(vm, 40); return h;
});
def('vm_run', (vm, a) => {
  const kid = vm.kids[a[0]];
  if (!kid) return mapOf({ st: 'dead', used: 0 });
  let n = a[1] == null ? vm.bleft : Math.min(num(a[1]), vm.bleft);
  if (kid.waitRet) {
    kid.waitRet = false;
    const [v, c] = copyVal(a.length > 2 ? a[2] : null); cost(vm, c >> 4);
    kid.stack[kid.sp++] = v === undefined ? null : v;
  }
  const r = run(kid, n);
  vm.bleft -= Math.max(1, r.used);
  const out = mapOf({ st: r.st, used: r.used });
  if (r.st === 'sys') { const [cp, c] = copyVal(kid.pend.args); out.name = kid.pend.name; out.args = cp; cost(vm, 20 + (c >> 4)); }
  else if (r.st === 'done') { const [cp, c] = copyVal(kid.result); out.val = cp; cost(vm, c >> 4); }
  else if (r.st === 'err' || r.st === 'oom') { out.err = kid.err || r.st; }
  return out;
});
def('vm_kill', (vm, a) => { const k = vm.kids[a[0]]; if (k) { killVM(k); delete vm.kids[a[0]]; } return null; });
def('vm_stat', (vm, a) => {
  const k = vm.kids[a[0]]; if (!k) return null;
  const mem = vmTotalMem(k); cost(vm, mem >> 9); k.mem = mem;
  const own = vmHeap(k);
  return mapOf({ st: k.status, used: k.used, mem: mem, own: own, fn: k.fn >= 0 ? k.code.funcs[k.fn][0] : 'main', line: lineOf(k.code, k.pc), err: k.err, rem: k.work ? Math.max(0, k.work.total - k.work.paid) : 0, kids: Object.keys(k.kids).length, cid: k.code.id });
});
def('vm_flush', (vm, a) => { const k = vm.kids[a[0]]; if (k && k.waitRet) { k.waitRet = false; const [x, c] = copyVal(a.length > 1 ? a[1] : null); k.stack[k.sp++] = x === undefined ? null : x; } return null; });
def('vm_setmem', (vm, a) => { const k = vm.kids[a[0]]; if (k) k.memLimit = num(a[1]); return null; });
def('vm_snap', (vm, a) => {
  const k = vm.kids[a[0]]; if (!k) return null;
  const s = serializeVM(k); const need = Math.ceil(s.length / 24);
  if (!charge(vm, need)) return BLOCK; return s;
});
def('vm_unsnap', (vm, a) => { // (text, remap) -> handle
  const need = Math.ceil(String(a[0]).length / 24); if (!charge(vm, need)) return BLOCK;
  let text = String(a[0]);
  if (isMap(a[1])) text = remapIds(text, a[1]);
  const k = deserializeVM(JSON.parse(text)); const h = vm.nextKid++; vm.kids[h] = k; if (G.NS.onRestore) G.NS.onRestore(k); return h;
});
def('vm_replace', (vm, a) => { // (handle, text) 原位恢复
  const need = Math.ceil(String(a[1]).length / 24); if (!charge(vm, need)) return BLOCK;
  const old = vm.kids[a[0]]; const k = deserializeVM(JSON.parse(String(a[1])));
  const ids = (v, s) => { if (v.dev) s.add(v.dev.id); for (const h in v.kids) ids(v.kids[h], s); return s; }; const oldIds = old ? ids(old, new Set()) : new Set(), newIds = ids(k, new Set());
  if (old) killVM(old); vm.kids[a[0]] = k; if (G.NS.onRestore) G.NS.onRestore(k);
  for (const id of oldIds) if (!newIds.has(id) && G.NS.devs) { G.NS.devs.delete(id); if (G.NS.hooks && G.NS.hooks.dropped) G.NS.hooks.dropped(id); }
  return a[0];
});
def('vm_dev', (vm, a) => { const k = vm.kids[a[0]]; return k && k.dev ? k.dev.id : null; });
def('code_make', (vm, a) => { try { const o = a[0]; cost(vm, (o.code.length >> 4)); return new Code({ code: o.code, consts: o.consts, funcs: o.funcs, ng: o.ng, gn: o.gn, lines: o.lines }); } catch (e) { throw new NSError('code_make 失败: ' + e.message); } });
def('code_dump', (vm, a) => { const s = JSON.stringify(a[0]); cost(vm, s.length >> 5); return s; });
def('code_load', (vm, a) => { try { const o = JSON.parse(a[0]); cost(vm, o.code.length >> 4); return new Code(o); } catch (e) { return null; } });
def('code_id', (vm, a) => a[0].id);
def('code_size', (vm, a) => a[0].size);

function mapOf(o) { const m = newMap(); for (const k in o) m[k] = o[k]; return m; }
function charge(vm, cost0) { // 付费完成后才提交；预算不足时保留进度
  let w = vm.work; if (!w) w = vm.work = { total: cost0, paid: 0 };
  const pay = Math.min(vm.bleft, w.total - w.paid); w.paid += pay; vm.bleft -= pay;
  if (w.paid >= w.total) { vm.work = null; return true; }
  return false;
}
function killVM(vm) { vm.status = 'dead'; for (const h in vm.kids) killVM(vm.kids[h]); vm.kids = Object.create(null); if (G.NS.onKill) G.NS.onKill(vm); }

// ---------- 主循环 ----------
const MAXFRAMES = 6000;
function run(vm, budget) {
  const st0 = vm.status;
  if (st0 === 'done' || st0 === 'err' || st0 === 'oom' || st0 === 'dead') return { st: st0, used: 0 };
  let b = budget; if (!(b > 0)) return { st: 'budget', used: 0 };
  const start = b;
  if (vm.debt > 0) { const p = Math.min(vm.debt, b); vm.debt -= p; b -= p; vm.used += p; if (b <= 0) return { st: 'budget', used: p }; }
  const C = vm.code, code = C.code, K = C.consts, FN = C.funcs;
  const stk = vm.stack, gl = vm.globals, fr = vm.frames;
  let sp = vm.sp, pc = vm.pc, base = vm.base;
  vm.status = 'running';
  if (vm.waitRet) { vm.waitRet = false; stk[sp++] = null; }
  let result = null;
  try {
    for (;;) {
      if (--b < 0) { b = 0; vm.status = 'ready'; result = { st: 'budget' }; break; }
      const op = code[pc++];
      switch (op) {
        case 1: stk[sp++] = K[code[pc++]]; break;
        case 2: stk[sp++] = null; break;
        case 3: stk[sp++] = true; break;
        case 4: stk[sp++] = false; break;
        case 5: stk[sp++] = stk[base + code[pc++]]; break;
        case 6: stk[base + code[pc++]] = stk[--sp]; break;
        case 7: stk[sp++] = gl[code[pc++]]; break;
        case 8: gl[code[pc++]] = stk[--sp]; break;
        case 9: sp--; break;
        case 10: { const y = stk[--sp], x = stk[sp - 1];
          if (typeof x === 'number' && typeof y === 'number') stk[sp - 1] = x + y;
          else if (typeof x === 'string' || typeof y === 'string') { const s = tostr(x) + tostr(y); stk[sp - 1] = s; vm.alloc += s.length * 2; b -= s.length >> 6; }
          else throw new NSError('无法相加: ' + typeOf(x) + ' + ' + typeOf(y));
          break; }
        case 11: { const y = stk[--sp], x = stk[sp - 1]; if (typeof x !== 'number' || typeof y !== 'number') throw new NSError('减法需要数值'); stk[sp - 1] = x - y; break; }
        case 12: { const y = stk[--sp], x = stk[sp - 1]; if (typeof x !== 'number' || typeof y !== 'number') throw new NSError('乘法需要数值'); stk[sp - 1] = x * y; break; }
        case 13: { const y = stk[--sp], x = stk[sp - 1]; if (typeof x !== 'number' || typeof y !== 'number') throw new NSError('除法需要数值'); if (y === 0) throw new NSError('除零'); stk[sp - 1] = x / y; break; }
        case 14: { const y = stk[--sp], x = stk[sp - 1]; if (typeof x !== 'number' || typeof y !== 'number') throw new NSError('取模需要数值'); if (y === 0) throw new NSError('除零'); stk[sp - 1] = x % y; break; }
        case 15: { const x = stk[sp - 1]; if (typeof x !== 'number') throw new NSError('取负需要数值'); stk[sp - 1] = -x; break; }
        case 16: { const x = stk[sp - 1]; stk[sp - 1] = (x === null || x === false || x === undefined); break; }
        case 17: { const y = stk[--sp], x = stk[sp - 1]; stk[sp - 1] = (x === y) || (x == null && y == null); break; }
        case 18: { const y = stk[--sp], x = stk[sp - 1]; stk[sp - 1] = !((x === y) || (x == null && y == null)); break; }
        case 19: { const y = stk[--sp], x = stk[sp - 1]; stk[sp - 1] = x < y; break; }
        case 20: { const y = stk[--sp], x = stk[sp - 1]; stk[sp - 1] = x <= y; break; }
        case 21: { const y = stk[--sp], x = stk[sp - 1]; stk[sp - 1] = x > y; break; }
        case 22: { const y = stk[--sp], x = stk[sp - 1]; stk[sp - 1] = x >= y; break; }
        case 23: { const o = code[pc++]; pc += o; break; }
        case 24: { const o = code[pc++]; const v = stk[--sp]; if (v === null || v === false || v === undefined) pc += o; break; }
        case 25: { const o = code[pc++]; const v = stk[--sp]; if (!(v === null || v === false || v === undefined)) pc += o; break; }
        case 26: { const o = code[pc++]; const v = stk[sp - 1]; if (v === null || v === false || v === undefined) pc += o; else sp--; break; }
        case 27: { const o = code[pc++]; const v = stk[sp - 1]; if (!(v === null || v === false || v === undefined)) pc += o; else sp--; break; }
        case 28: { const i = stk[--sp], o = stk[sp - 1]; let r;
          if (Array.isArray(o)) { r = typeof i === 'number' ? o[i] : undefined; }
          else if (typeof o === 'string') { r = typeof i === 'number' ? o[i] : undefined; }
          else if (o !== null && typeof o === 'object' && !(o instanceof Code)) { r = o[i]; }
          else throw new NSError('不能索引 ' + typeOf(o) + '（键 ' + tostr(i) + '）');
          stk[sp - 1] = r === undefined ? null : r; break; }
        case 29: { const v = stk[--sp], i = stk[--sp], o = stk[--sp];
          if (Array.isArray(o)) { if (typeof i !== 'number' || i < 0 || i > o.length + 100000) throw new NSError('数组下标无效 ' + tostr(i)); o[i] = v; vm.alloc += 8; }
          else if (o !== null && typeof o === 'object' && !(o instanceof Code)) { if (!(i in o)) vm.alloc += 40; o[i] = v; }
          else throw new NSError('不能给 ' + typeOf(o) + ' 赋值索引');
          break; }
        case 30: { const n = code[pc++]; const a = stk.slice(sp - n, sp); sp -= n; stk[sp++] = a; vm.alloc += 24 + 8 * n; b -= n >> 3; break; }
        case 31: { const n = code[pc++]; const m = newMap(); const s0 = sp - 2 * n; for (let i = 0; i < n; i++) m[stk[s0 + 2 * i]] = stk[s0 + 2 * i + 1]; sp = s0; stk[sp++] = m; vm.alloc += 32 + 40 * n; b -= n >> 3; break; }
        case 32: { const f = code[pc++]; let argc = code[pc++]; const fn = FN[f]; const nargs = fn[2], nl = fn[3];
          if (fr.length >= MAXFRAMES) throw new NSError('调用栈溢出');
          const nb = sp - argc; if (argc > nargs) argc = nargs;
          fr.push(pc, base, vm.fn); vm.fn = f; base = nb;
          for (let i = argc; i < nl; i++) stk[nb + i] = null;
          sp = nb + nl; pc = fn[1]; break; }
        case 33: { const k = code[pc++]; let argc = code[pc++]; const name = K[k]; const opstart = pc - 3;
          if (name === 'callf') {
            const fnm = stk[sp - argc]; const f = C.fidx[fnm]; if (f === undefined) throw new NSError('callf: 没有函数 ' + tostr(fnm));
            for (let i = sp - argc; i < sp - 1; i++) stk[i] = stk[i + 1]; sp--; argc--;
            const fn = FN[f]; const nargs = fn[2], nl = fn[3];
            if (fr.length >= MAXFRAMES) throw new NSError('调用栈溢出');
            const nb = sp - argc; if (argc > nargs) argc = nargs;
            fr.push(pc, base, vm.fn); vm.fn = f; base = nb;
            for (let i = argc; i < nl; i++) stk[nb + i] = null;
            sp = nb + nl; pc = fn[1]; break;
          }
          const bi = BI[name]; let f2 = C.fidx[name];
          if (bi === undefined) throw new NSError('未定义的函数: ' + name);
          const args = argc === 0 ? [] : stk.slice(sp - argc, sp);
          vm.bleft = b;
          const r = bi(vm, args);
          b = vm.bleft;
          if (r === BLOCK) { pc = opstart; vm.status = 'ready'; b = 0; result = { st: 'budget' }; break; }
          sp -= argc;
          if (vm.ctl !== null) {
            const c = vm.ctl; vm.ctl = null;
            if (c === 'sys') { vm.waitRet = true; vm.status = 'sys'; b -= 20; result = { st: 'sys' }; break; }
            if (c === 'yield') { vm.waitRet = true; vm.status = 'ready'; result = { st: 'yield' }; break; }
            if (c === 'exit') { vm.status = 'done'; result = { st: 'done' }; break; }
          }
          stk[sp++] = r === undefined ? null : r;
          if (vm.alloc > 65536) { b -= checkMem(vm, sp); if (vm.status === 'oom') { result = { st: 'oom' }; break; } }
          break; }
        case 34: { const v = stk[--sp];
          if (fr.length === 0) { vm.status = 'done'; vm.result = v; result = { st: 'done' }; break; }
          const nb = base; vm.fn = fr.pop(); base = fr.pop(); pc = fr.pop(); sp = nb; stk[sp++] = v; break; }
        case 35: {
          if (fr.length === 0) { vm.status = 'done'; vm.result = null; result = { st: 'done' }; break; }
          const nb = base; vm.fn = fr.pop(); base = fr.pop(); pc = fr.pop(); sp = nb; stk[sp++] = null; break; }
        case 36: stk[sp] = stk[sp - 1]; sp++; break;
        default: throw new NSError('非法指令 ' + op + ' @' + (pc - 1));
      }
      if (result) break;
    }
  } catch (e) {
    if (!(e instanceof NSError)) { if (e instanceof RangeError || e instanceof TypeError) { /* JS 内部错误当作程序错误 */ } else throw e; }
    vm.status = 'err';
    const fnn = vm.fn >= 0 ? FN[vm.fn][0] : '(主程序)';
    vm.err = e.message + '  [' + fnn + ' 第' + lineOf(C, pc - 1) + '行]';
    result = { st: 'err' };
  }
  vm.sp = sp; vm.pc = pc; vm.base = base;
  if (result.st === 'budget' || result.st === 'yield' || result.st === 'sys') {
    if (vm.memLimit && vm.alloc > 0) { const s = checkMem(vm, sp); b -= s; if (vm.status === 'oom') result = { st: 'oom' }; }
  }
  const used = Math.max(0, start - b); vm.used += used;
  result.used = used; return result;
}
function checkMem(vm, sp) {
  vm.sp = sp;
  const own = vmHeap(vm); vm.alloc = 0; vm.mem = own;
  let tot = own; for (const h in vm.kids) tot += vm.kids[h].mem;
  if (vm.memLimit && tot > vm.memLimit) { vm.status = 'oom'; vm.err = '内存配额不足（' + tot + ' > ' + vm.memLimit + '）'; }
  return (own >> 8);
}

// ---------- 序列化（快照） ----------
function serializeVM(vm) {
  const codes = Object.create(null), objs = [], ids = new Map();
  function enc(v) {
    if (v === null || v === undefined) return null;
    const t = typeof v;
    if (t === 'string' || t === 'boolean') return v;
    if (t === 'number') { return Number.isFinite(v) ? v : { $f: String(v) }; }
    if (v instanceof Code) { const id = v.id; if (!codes[id]) codes[id] = v.toJSON(); return { $c: id }; }
    let id = ids.get(v);
    if (id !== undefined) return { $: id };
    id = objs.length; ids.set(v, id); const slot = { }; objs.push(slot);
    if (Array.isArray(v)) { slot.a = v.map(enc); }
    else { const m = {}; for (const k in v) m[k] = enc(v[k]); slot.m = m; }
    return { $: id };
  }
  function ser(vm) {
    const o = { name: vm.name, code: enc(vm.code), globals: vm.globals.map(enc), stack: vm.stack.slice(0, vm.sp).map(enc), sp: vm.sp, pc: vm.pc, base: vm.base,
      fn: vm.fn, frames: vm.frames.slice(), status: vm.status === 'running' ? 'ready' : vm.status, result: enc(vm.result), err: vm.err, args: enc(vm.args),
      rng: vm.rng, used: vm.used, debt: vm.debt, work: vm.work, mem: vm.mem, memLimit: vm.memLimit, waitRet: vm.waitRet, pend: vm.pend ? { name: vm.pend.name, args: enc(vm.pend.args) } : null,
      nextKid: vm.nextKid, dev: vm.dev ? G.NS.devToJSON(vm.dev) : null, tag: vm.tag, kids: {} };
    for (const h in vm.kids) o.kids[h] = ser(vm.kids[h]);
    return o;
  }
  const tree = ser(vm);
  return JSON.stringify({ v: 1, codes, objs, tree });
}
function deserializeVM(data) {
  const codes = Object.create(null); for (const id in data.codes) codes[id] = new Code(data.codes[id]);
  const objs = new Array(data.objs.length);
  for (let i = 0; i < objs.length; i++) objs[i] = data.objs[i].a ? [] : newMap();
  function dec(v) {
    if (v === null || typeof v !== 'object') return v;
    if ('$' in v) return objs[v.$];
    if ('$c' in v) return codes[v.$c];
    if ('$f' in v) return Number(v.$f);
    return v;
  }
  for (let i = 0; i < objs.length; i++) {
    const s = data.objs[i];
    if (s.a) { for (let j = 0; j < s.a.length; j++) objs[i][j] = dec(s.a[j]); }
    else for (const k in s.m) objs[i][k] = dec(s.m[k]);
  }
  function des(o) {
    const vm = new VM(dec(o.code), dec(o.args), { name: o.name });
    vm.globals = o.globals.map(dec); vm.stack = o.stack.map(dec); vm.sp = o.sp; vm.pc = o.pc; vm.base = o.base; vm.fn = o.fn; vm.frames = o.frames.slice();
    vm.status = o.status; vm.result = dec(o.result); vm.err = o.err; vm.rng = o.rng; vm.used = o.used; vm.debt = o.debt; vm.work = o.work;
    vm.mem = o.mem; vm.memLimit = o.memLimit; vm.waitRet = o.waitRet; vm.pend = o.pend ? { name: o.pend.name, args: dec(o.pend.args) } : null;
    vm.nextKid = o.nextKid; vm.tag = o.tag; if (o.dev) vm.dev = G.NS.devFromJSON(o.dev);
    for (const h in o.kids) vm.kids[h] = des(o.kids[h]);
    return vm;
  }
  return des(data.tree);
}
function remapIds(text, map) { // 分叉时系统标识替换：{ "inner-3": "inner-9" }
  return text.replace(/inner-\d+/g, (m) => (m in map ? map[m] : m));
}

const NS = { OP, Code, VM, run, BI, def, BLOCK, NSError, tostr, typeOf, truthy, copyVal, deepcopy, sizeOf, vmHeap, vmTotalMem, hashStr, mapOf, newMap, isMap,
  serializeVM, deserializeVM, textWidth, lineOf, killVM, charge, remapIds, makeDev: null, devToJSON: null, devFromJSON: null, onRestore: null, onKill: null };
G.NS = NS;
if (typeof module !== 'undefined' && module.exports) module.exports = NS;
})(typeof globalThis !== 'undefined' ? globalThis : window);
