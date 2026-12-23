// 虚拟机：宿主提供给所有系统的“执行环境”。
// 程序映像（编译器输出的字节码）在这里校验、翻译成 JS 函数并按指令计费执行。
// 每个上下文(Ctx)的变量、调用栈、执行位置都可以随时保存；内核程序用 vm_* 接口运行自己的进程，
// 上下文因此按“父系统内核 → 子系统内核 → 程序”自然嵌套，子上下文的消耗逐级计入父上下文。

export const OPS = ['CONST','LOADL','STOREL','LOADG','STOREG','POP','DUP','DUP2','ADD','SUB','MUL','DIV','MOD','NEG','NOT','BNOT',
  'LT','LE','GT','GE','EQ','NE','BAND','BOR','BXOR','SHL','SHR','USHR','JMP','JF','JFK','JTK','NEWA','NEWO','GETF','SETF','GETI','SETI',
  'CALL','CALLV','BI','SYS','RET','THROW','TRY','ENDTRY','FNREF','SYSV'];
const NOPER = { CONST:1,LOADL:1,STOREL:1,LOADG:1,STOREG:1,JMP:1,JF:1,JFK:1,JTK:1,NEWA:1,NEWO:1,GETF:1,SETF:1,CALL:2,CALLV:1,BI:2,SYS:1,TRY:1,ENDTRY:1,FNREF:1 };
const OPN = OPS.map(o => NOPER[o] || 0);
const O = Object.fromEntries(OPS.map((o, i) => [o, i]));

// 内建函数表：顺序即字节码中的编号，编译器程序里有同一张表。
export const BUILTINS = ['floor','ceil','round','abs','sqrt','sin','cos','tan','asin','acos','atan2','exp','log','pow','min','max','sign','trunc',
  'len','push','pop','shift','insert','remove','slice','concat','indexof','keys','has','del','copy','type','str','num','int','json','parse','pack','unpack',
  'substr','code','chr','split','join','replace','upper','lower','trim','starts','ends','repeat','fixed','hash','sort','sortby','fill','rand','tw','burn','used',
  'vm_new','vm_run','vm_args','vm_ret','vm_fail','vm_stat','vm_limit','vm_ext','vm_save','vm_load','vm_kill','vm_size','vm_debt',
  'disk_self','disk_sub','disk_get','disk_put','disk_del','disk_keys','disk_used','disk_limit','disk_drop','disk_size','disk_has','bsize','reverse','lastindexof','fuel_left','gfx_size','cells'];
const BIDX = Object.fromEntries(BUILTINS.map((b, i) => [b, i]));
const PRIV = new Set(BUILTINS.filter(b => b.startsWith('vm_') || b.startsWith('disk_')));

export class NLError extends Error {
  constructor(msg, value) { super(msg); this.value = value === undefined ? null : value; this.hasValue = value !== undefined; }
}
class FnRef { constructor(i) { this.i = i; } }
export class Blob { constructor(v, size) { this.v = v; this.size = size; } }
const BIG = 1e15;

// ---------------------------------------------------------------- 磁盘
const fileSize = (k, v) => v.length + k.length + 32;
export class Disk {
  constructor(parent, name, limit) { this.parent = parent; this.name = name; this.limit = limit; this.used = 0; this.files = new Map(); this.subs = new Map(); }
  room(delta) { for (let d = this; d; d = d.parent) if (delta > 0 && d.used + delta > d.limit) return d; return null; }
  add(delta) { for (let d = this; d; d = d.parent) d.used += delta; }
  put(k, v) {
    const old = this.files.get(k), delta = fileSize(k, v) - (old === undefined ? 0 : fileSize(k, old));
    if (this.room(delta)) return false;
    this.files.set(k, v); this.add(delta); this.onchange && this.onchange(k, v); return true;
  }
  del(k) { const old = this.files.get(k); if (old === undefined) return false; this.files.delete(k); this.add(-fileSize(k, old)); this.onchange && this.onchange(k, null); return true; }
  sub(name, limit) { let d = this.subs.get(name); if (!d) { d = new Disk(this, name, limit); this.subs.set(name, d); } return d; }
  drop(name) { const d = this.subs.get(name); if (d) { this.subs.delete(name); this.add(-d.used); d.parent = null; } }
  attach(name, d) { this.drop(name); d.name = name; if (this.room(d.used)) return false; d.parent = this; this.subs.set(name, d); this.add(d.used); return true; }
}

// ---------------------------------------------------------------- 上下文
let ctxSerial = 1;
export class Ctx {
  constructor(img, parent) {
    this.id = ctxSerial++; this.img = img; this.parent = parent; this.kids = new Set(); if (parent) parent.kids.add(this);
    this.g = new Array(img ? img.g : 0).fill(null); this.stack = img ? [{ f: 0, pc: 0, h: -1, r: [] }] : [];
    this.fuel = 0; this.carry = 0; this.y = 0; this.un = []; this.depth = 0; this.rem = -1; this.paying = false;
    this.st = 0; this.trap = null; this.result = null; this.err = null; this.errLine = 0; this.trace = null;
    this.live = 0; this.alloc = 0; this.trig = 262144; this.limit = Infinity; this.ext = 0; this.gc = false; this.priv = false;
    this.used = 0; this.sub = 0; this.last = 0; this.rnd = 12345; this.disk = null; this.args = null; this.sysc = 0;
  }
  own() { return (this.img ? this.img.text.length : 0) + this.live + this.alloc + this.ext; }
  treeMem() { let m = this.own(); for (const k of this.kids) m += k.treeMem(); return m; }
  kill() { for (const k of [...this.kids]) k.kill(); if (this.parent) this.parent.kids.delete(this); this.st = this.st === 3 ? 3 : 2; this.stack = []; this.g = []; this.un = []; this.trap = null; this.live = this.alloc = this.ext = 0; }
}

// ---------------------------------------------------------------- 内存计量
const strSize = s => 16 + s.length * 2;
export function measure(C) {
  const seen = new Set(), work = []; let sum = 0, n = 0;
  const visit = v => {
    if (typeof v === 'string') { if (v.length > 200) { if (seen.has(v)) return; seen.add(v); } sum += strSize(v); return; }
    if (v === null || typeof v !== 'object' || v instanceof FnRef || v instanceof Ctx || v instanceof Disk) return;
    if (seen.has(v)) return; seen.add(v);
    if (v instanceof Blob) { sum += v.size; return; }
    work.push(v);
  };
  for (const v of C.g) visit(v);
  for (const f of C.stack) for (const v of f.r) visit(v);
  visit(C.trap); visit(C.args); visit(C.result);
  while (work.length) {
    const v = work.pop(); n++;
    if (Array.isArray(v)) { sum += 24 + v.length * 8; for (let i = 0; i < v.length; i++) { const e = v[i]; if (typeof e !== 'number') visit(e); } }
    else { sum += 32; for (const k in v) { sum += 16; const e = v[k]; if (typeof e !== 'number') visit(e); } }
  }
  C.live = sum; C.alloc = 0; C.fuel -= n >> 2;
  return sum;
}
function memEvent(C) { if (!C.gc) { C.gc = true; C.fuel -= BIG; } }
function overLimit(C) {
  let first = true;
  for (let a = C; a; a = a.parent) {
    // 内核自身的分配留有余量，用户程序耗尽配额时内核仍能处理错误
    const lim = first && C.priv ? a.limit * 1.15 + 4e6 : a.limit;
    if (a.limit !== Infinity && a.treeMem() > lim) return a;
    first = false;
  }
  return null;
}
function setTrig(C) { const head = C.limit === Infinity ? 1e9 : Math.max(16384, (C.limit - C.treeMem()) / 2); C.trig = Math.max(16384, Math.min(Math.max(393216, C.live * 0.8), head)); }
const al = (C, n) => { if ((C.alloc += n) > C.trig) memEvent(C); };
const bigCheck = (C, n) => { if (n > 4e6) { for (let a = C; a; a = a.parent) if (a.limit !== Infinity && a.treeMem() + n > a.limit) throw new NLError('内存不足：需要 ' + n + ' 字节'); } };

// ---------------------------------------------------------------- 值的复制
let cpCost = 0;
export function cp(v, depth = 0) {
  if (typeof v !== 'object' || v === null) { if (typeof v === 'string') cpCost += 1 + (v.length >> 4); else cpCost++; return v === undefined ? null : v; }
  if (v instanceof Blob) { cpCost += 2 + (v.size >> 6); return v; }
  if (depth > 60) throw new NLError('数据嵌套过深，无法复制');
  if (Array.isArray(v)) {
    cpCost += 2; const n = v.length, a = new Array(n);
    for (let i = 0; i < n; i++) { const e = v[i]; if (typeof e === 'number') { a[i] = e; } else a[i] = cp(e, depth + 1); }
    cpCost += n >> 2; return a;
  }
  if (v instanceof FnRef) throw new NLError('函数引用不能传给其他进程');
  if (v instanceof Ctx || v instanceof Disk) throw new NLError('系统句柄不能传递');
  const o = {}; cpCost += 2; for (const k in v) { cpCost++; o[k] = cp(v[k], depth + 1); } return o;
}
export function copyInto(C, v) { cpCost = 0; const r = cp(v); C.fuel -= cpCost; al(C, 24 + cpCost * 8); return r; }
function sizeOf(v) {
  if (typeof v === 'string') return strSize(v); if (v === null || typeof v !== 'object') return 8;
  if (v instanceof Blob) return v.size; let s = 24;
  if (Array.isArray(v)) { s += v.length * 8; for (const e of v) if (typeof e === 'object' || typeof e === 'string') s += sizeOf(e); return s; }
  for (const k in v) s += 16 + sizeOf(v[k]); return s;
}
export { sizeOf };
// 宿主 JS 值 <-> 程序值（记录的键在内部带 $ 前缀，避免触及宿主原型）
export function toNL(v) {
  if (v === undefined || v === null) return null; if (typeof v !== 'object') return typeof v === 'function' ? null : v;
  if (v instanceof Blob) return v;
  if (Array.isArray(v)) return v.map(toNL); const o = {}; for (const k of Object.keys(v)) o['$' + k] = toNL(v[k]); return o;
}
export function toJS(v) {
  if (v === null || v === undefined || typeof v !== 'object') return v === undefined ? null : v;
  if (v instanceof Blob) return toJS(v.v);
  if (Array.isArray(v)) return v.map(toJS); if (v instanceof FnRef || v instanceof Ctx || v instanceof Disk) return null;
  const o = {}; for (const k in v) o[k.slice(1)] = toJS(v[k]); return o;
}

// ---------------------------------------------------------------- 内建函数
const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof FnRef) && !(v instanceof Blob) && !(v instanceof Ctx) && !(v instanceof Disk);
const typeName = v => v === null ? 'null' : typeof v === 'number' ? 'number' : typeof v === 'string' ? 'string' : typeof v === 'boolean' ? 'bool' : Array.isArray(v) ? 'array' : v instanceof FnRef ? 'function' : v instanceof Blob ? 'blob' : v instanceof Ctx ? 'vm' : v instanceof Disk ? 'disk' : 'record';
const TN = { null: '空值', number: '数值', string: '文本', bool: '布尔', array: '数组', function: '函数', blob: '数据块', vm: '上下文', disk: '磁盘', record: '记录' };
const need = (v, t, fn) => { if (typeName(v) !== t) throw new NLError(fn + ' 需要' + TN[t] + '，得到' + TN[typeName(v)]); };
function tostr(v, d = 0) {
  if (typeof v === 'string') return v; if (v === null || v === undefined) return 'null'; if (typeof v !== 'object') return String(v);
  if (d > 6) return '…'; if (Array.isArray(v)) return '[' + v.map(e => typeof e === 'string' ? JSON.stringify(e) : tostr(e, d + 1)).join(', ') + ']';
  if (isRec(v)) return '{' + Object.keys(v).map(k => k.slice(1) + ': ' + (typeof v[k] === 'string' ? JSON.stringify(v[k]) : tostr(v[k], d + 1))).join(', ') + '}';
  return '<' + TN[typeName(v)] + '>';
}
function add(C, a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a + b;
  if (typeof a === 'string' || typeof b === 'string') {
    const x = typeof a === 'string' ? a : tostr(a), y = typeof b === 'string' ? b : tostr(b), n = x.length + y.length;
    if (n > 1e6) bigCheck(C, n * 2); C.fuel -= n >> 4; al(C, 16 + n * 2); return x + y;
  }
  if (typeof a === 'boolean' || typeof b === 'boolean') return a + b;
  throw new NLError('不能把' + TN[typeName(a)] + '与' + TN[typeName(b)] + '相加');
}
const eqs = (C, a, b) => { if (typeof b === 'string') C.fuel -= Math.min(a.length, b.length) >> 4; return a === b; };
const wrapB = v => v === undefined ? null : (v !== null && typeof v === 'object' && !(v instanceof Blob)) ? new Blob(v, 64) : v;
function geti(C, a, i) {
  if (Array.isArray(a)) { return null; }
  if (typeof a === 'string') { if (typeof i !== 'number') return null; const c = a[i]; return c === undefined ? null : c; }
  if (a === null) throw new NLError('空值不能用下标 [' + tostr(i) + '] 访问');
  if (a instanceof Blob) { if (Array.isArray(a.v)) return typeof i === 'number' ? wrapB(a.v[i]) : null; return wrapB(a.v['$' + i]); }
  if (isRec(a)) { const v = a['$' + i]; return v === undefined ? null : v; }
  throw new NLError(TN[typeName(a)] + '不能用下标访问');
}
function getb(o, k) { if (o === null) throw new NLError('空值没有字段 ' + k.slice(1)); if (o instanceof Blob && !Array.isArray(o.v)) return wrapB(o.v[k]); return null; }
function seti(C, a, i, v) {
  if (Array.isArray(a)) {
    if (typeof i !== 'number' || i < 0 || (i | 0) !== i || i > a.length) throw new NLError('数组下标越界：' + tostr(i) + '（长度 ' + a.length + '）');
    if (i === a.length) { a.push(v); al(C, 8); } else a[i] = v; return;
  }
  if (isRec(a)) { const k = '$' + i; if (a[k] === undefined) al(C, 16 + k.length * 2); a[k] = v; return; }
  if (a === null) throw new NLError('空值不能写入 [' + tostr(i) + ']');
  throw new NLError(TN[typeName(a)] + '不能写入下标');
}
function setn(C, o, k, v) { if (!isRec(o)) throw new NLError((o === null ? '空值' : TN[typeName(o)]) + '不能写入字段 ' + k.slice(1)); al(C, 16); o[k] = v; }
const cmp = (a, b) => typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : (typeof a < typeof b ? -1 : 1);
const COLL = typeof Intl !== 'undefined' ? new Intl.Collator('zh-CN', { numeric: true }) : null;
const cmpS = (a, b) => typeof a === 'string' && typeof b === 'string' && COLL ? COLL.compare(a, b) : cmp(a, b);
export let metrics = { reg: null, bold: null, mono: 0.6 };
export function setMetrics(m) { metrics = m; }
export function textWidth(s, size, w) {
  const t = w >= 600 ? metrics.bold : metrics.reg; let x = 0;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 127) x += t ? t[c - 32] || 0.5 : 0.55; else if (c >= 0xD800 && c < 0xDC00) { x += 1; i++; } else if (c < 0x2e80) x += c === 0xb7 ? 0.35 : 0.6; else x += 1; }
  return x * size;
}
function jsonOut(v) {
  if (v === null || v === undefined) return 'null'; if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'null';
  if (typeof v !== 'object') return JSON.stringify(v); if (v instanceof Blob) return jsonOut(v.v);
  if (Array.isArray(v)) return '[' + v.map(jsonOut).join(',') + ']';
  return '{' + Object.keys(v).map(k => JSON.stringify(k.slice(1)) + ':' + jsonOut(v[k])).join(',') + '}';
}
export { jsonOut };
export function hashStr(s) { let h1 = 0x811c9dc5, h2 = 0x1b873593; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 + c, 0x5bd1e995) ^ (h2 >>> 15); } return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'); }

function rnd(C) { let t = (C.rnd = (C.rnd + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const S = (C, s) => { al(C, 16 + s.length * 2); C.fuel -= s.length >> 4; return s; };

const B = {
  len(C, a) { if (typeof a === 'string' || Array.isArray(a)) return a.length; if (a instanceof Blob) return Array.isArray(a.v) ? a.v.length : Object.keys(a.v).length; if (isRec(a)) { const n = Object.keys(a).length; C.fuel -= n >> 3; return n; } throw new NLError('len 不能用于' + TN[typeName(a)]); },
  push(C, a, v) { if (!Array.isArray(a)) need(a, 'array', 'push'); a.push(v); if ((C.alloc += 8) > C.trig) memEvent(C); return a.length; },
  pop(C, a) { need(a, 'array', 'pop'); return a.length ? a.pop() : null; },
  shift(C, a) { need(a, 'array', 'shift'); C.fuel -= a.length >> 5; return a.length ? a.shift() : null; },
  insert(C, a, i, v) { need(a, 'array', 'insert'); C.fuel -= a.length >> 5; a.splice(i, 0, v); al(C, 8); return null; },
  remove(C, a, i, n) { need(a, 'array', 'remove'); C.fuel -= a.length >> 5; const r = a.splice(i, n === null ? 1 : n); return r.length ? r[0] : null; },
  slice(C, a, i, j) { if (typeof a === 'string') return S(C, a.slice(i ?? 0, j ?? undefined)); need(a, 'array', 'slice'); const r = a.slice(i ?? 0, j ?? undefined); C.fuel -= r.length >> 3; al(C, 24 + r.length * 8); return r; },
  concat(C, a, b) { need(a, 'array', 'concat'); need(b, 'array', 'concat'); const r = a.concat(b); C.fuel -= r.length >> 3; al(C, 24 + r.length * 8); return r; },
  indexof(C, a, x, f) { let r; if (typeof a === 'string') r = a.indexOf(tostr(x), f ?? 0); else { need(a, 'array', 'indexof'); r = a.indexOf(x, f ?? 0); } C.fuel -= ((r < 0 ? a.length : r) - (f ?? 0)) >> (typeof a === 'string' ? 4 : 2); return r; },
  lastindexof(C, a, x) { const r = typeof a === 'string' ? a.lastIndexOf(tostr(x)) : (need(a, 'array', 'lastindexof'), a.lastIndexOf(x)); C.fuel -= a.length >> 4; return r; },
  keys(C, o) { if (o instanceof Blob) o = o.v; else need(o, 'record', 'keys'); const r = Object.keys(o); for (let i = 0; i < r.length; i++) r[i] = r[i].slice(1); C.fuel -= r.length; al(C, 24 + r.length * 24); return r; },
  has(C, o, k) { if (o instanceof Blob) o = o.v; else need(o, 'record', 'has'); return o['$' + k] !== undefined; },
  del(C, o, k) { need(o, 'record', 'del'); k = '$' + k; if (o[k] === undefined) return false; delete o[k]; return true; },
  copy(C, v) { return copyInto(C, v); },
  type(C, v) { return typeName(v); },
  str(C, v) { const s = tostr(v); if (typeof v === 'object') C.fuel -= s.length >> 1; return S(C, s); },
  num(C, v) { if (typeof v === 'number') return v; if (typeof v === 'boolean') return v ? 1 : 0; if (typeof v !== 'string') return null; const t = v.trim(); if (t === '') return null; const n = Number(t); return Number.isNaN(n) ? null : n; },
  int(C, v) { return typeof v === 'number' ? Math.trunc(v) || 0 : (parseInt(v, 10) || 0); },
  json(C, v) { const s = jsonOut(v); C.fuel -= s.length >> 2; al(C, 16 + s.length * 2); return s; },
  parse(C, s) { need(s, 'string', 'parse'); C.fuel -= s.length >> 2; let v; try { v = JSON.parse(s); } catch (e) { const m = /position (\d+)/.exec(e.message); let w = ''; if (m) { const p = +m[1]; w = '（第 ' + (s.slice(0, p).split('\n').length) + ' 行）'; } throw new NLError('数据格式错误' + w); } v = toNL(v); al(C, s.length * 3); return v; },
  pack(C, v) { if (v instanceof Blob) return v; cpCost = 0; const c = cp(v); C.fuel -= cpCost; const n = sizeOf(c); al(C, n); return new Blob(c, n); },
  unpack(C, b) { if (!(b instanceof Blob)) return b; return copyInto(C, b.v); },
  gfx_size(C, v) { C.fuel -= 20; return gfxSize(v instanceof Blob ? v.v : v); },
  cells(C, s) { let n = s.length; for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) >= 0x2e80) n++; C.fuel -= s.length >> 3; return n; }, // 等宽网格中占的格数，汉字占两格
  bsize(C, v) { const n = sizeOf(v); C.fuel -= 1; return n; },
  substr(C, s, i, j) { need(s, 'string', 'substr'); const r = s.substring(i, j ?? s.length); if (r.length > 16) { C.fuel -= r.length >> 4; } al(C, 16 + r.length * 2); return r; },
  code(C, s, i) { const c = s.charCodeAt(i ?? 0); return c === c ? c : -1; },
  chr(C, n) { return String.fromCharCode(n); },
  split(C, s, d) { need(s, 'string', 'split'); const r = s.split(d ?? ''); C.fuel -= (s.length >> 3) + r.length; al(C, s.length * 2 + r.length * 24); return r; },
  join(C, a, d) { need(a, 'array', 'join'); for (let i = 0; i < a.length; i++) if (typeof a[i] !== 'string') { a = a.map(v => tostr(v)); break; } const s = a.join(d ?? ''); C.fuel -= (s.length >> 4) + (a.length >> 1); al(C, 16 + s.length * 2); return s; },
  replace(C, s, a, b) { need(s, 'string', 'replace'); const r = a === '' ? s : s.split(tostr(a)).join(tostr(b)); C.fuel -= s.length >> 2; al(C, r.length * 2); return r; },
  upper(C, s) { return S(C, tostr(s).toUpperCase()); }, lower(C, s) { return S(C, tostr(s).toLowerCase()); }, trim(C, s) { return S(C, tostr(s).trim()); },
  starts(C, s, p) { return typeof s === 'string' && s.startsWith(p); }, ends(C, s, p) { return typeof s === 'string' && s.endsWith(p); },
  repeat(C, s, n) { n = Math.max(0, n | 0); bigCheck(C, s.length * n * 2); if (s.length * n > 2e8) throw new NLError('内存不足：文本过长'); return S(C, s.repeat(n)); },
  fixed(C, n, d) { return Number(n).toFixed(Math.max(0, Math.min(12, d ?? 0))); },
  hash(C, s) { need(s, 'string', 'hash'); C.fuel -= s.length >> 4; return hashStr(s); },
  sort(C, a) { need(a, 'array', 'sort'); C.fuel -= Math.ceil(a.length * Math.log2(a.length + 1)); return a.sort(cmpS); },
  sortby(C, a, k, desc) { need(a, 'array', 'sortby'); C.fuel -= Math.ceil(2 * a.length * Math.log2(a.length + 1)); const f = '$' + k; const m = desc ? -1 : 1; return a.sort((x, y) => m * cmpS(x[f] ?? null, y[f] ?? null)); },
  reverse(C, a) { need(a, 'array', 'reverse'); C.fuel -= a.length >> 3; return a.reverse(); },
  fill(C, n, v) { n = n | 0; bigCheck(C, n * 8); if (n > 3e7) throw new NLError('内存不足：数组过大'); if (v !== null && typeof v === 'object') throw new NLError('fill 只能填充数值或文本'); C.fuel -= n >> 2; al(C, 24 + n * 8); return new Array(n).fill(v); },
  rand(C) { return rnd(C); },
  tw(C, s, size, w) { s = tostr(s); C.fuel -= s.length >> 2; return textWidth(s, size, w ?? 400); },
  burn(C, n) { C.fuel -= Math.max(0, Math.floor(n)); return null; },
  used(C) { return C.used + Math.max(0, C.start - C.fuel - (C.gc ? BIG : 0)); },
  fuel_left(C) { return C.fuel + (C.gc ? BIG : 0); },

  vm_new(C, text, args, limit, disk) {
    need(text, 'string', 'vm_new'); const img = loadImage(text); C.fuel -= 50 + (text.length >> 6);
    for (let a = C; a; a = a.parent) if (a.limit !== Infinity && a.treeMem() + text.length + 20000 > a.limit) throw new NLError('内存不足：无法载入程序');
    const c = new Ctx(img, C); c.args = copyInto(C, args); c.limit = limit ?? Infinity; c.rnd = (Math.floor(rnd(C) * 4294967296)) | 0;
    if (disk !== null) { need(disk, 'disk', 'vm_new'); c.disk = disk; c.priv = true; }
    setTrig(c); return c;
  },
  vm_args(C, c) { need(c, 'vm', 'vm_args'); return copyInto(C, c.st === 2 ? c.result : c.trap); },
  vm_ret(C, c, v) { need(c, 'vm', 'vm_ret'); if (c.st !== 1) return false; const r = copyInto(C, v); c.alloc += 16; c.stack[c.stack.length - 1].r.push(r); c.trap = null; c.st = 0; return true; },
  vm_fail(C, c, msg) { need(c, 'vm', 'vm_fail'); if (c.st !== 1) return false; c.trap = null; c.st = 0; raise(c, new NLError(tostr(msg))); return true; },
  vm_debt(C, c, n) { c.carry -= Math.max(0, Math.floor(n)); c.paying = true; return null; },
  vm_stat(C, c) {
    need(c, 'vm', 'vm_stat'); al(C, 200); C.fuel -= 4;
    return { $used: c.used, $sub: c.sub, $self: c.used - c.sub, $last: c.last, $mem: c.treeMem(), $own: c.own(), $ext: c.ext, $limit: c.limit === Infinity ? null : c.limit, $debt: Math.max(0, -c.carry), $err: c.err, $line: c.errLine, $trace: c.trace, $st: c.st, $sys: c.sysc, $result: null };
  },
  vm_limit(C, c, n) { c.limit = n ?? Infinity; setTrig(c); return null; },
  vm_ext(C, c, n) { const old = c.ext; c.ext = n; for (let a = c; a; a = a.parent) if (n > old && a.limit !== Infinity && a.treeMem() > a.limit) { c.ext = old; return false; } return true; },
  vm_size(C, c) { let n = 0; const f = x => { n += x.own() + (x.disk && (!x.parent || x === c) ? x.disk.used : 0); for (const k of x.kids) f(k); }; f(c); return n; },
  vm_save(C, c) { need(c, 'vm', 'vm_save'); const s = saveVM(c); al(C, 16); C.fuel -= 100; return s; },
  vm_load(C, s, limit, disk, name, repl) { // repl：被替换的旧上下文，载入成功后才结束它
    const c = loadVM(s, C); c.limit = limit ?? Infinity; C.fuel -= 100; const od = disk ? disk.subs.get(name) : null;
    if (repl instanceof Ctx) C.kids.delete(repl);
    const undo = m => { c.kill(); if (disk) { disk.drop(name); if (od) disk.attach(name, od); } if (repl instanceof Ctx) C.kids.add(repl); throw new NLError(m); };
    if (disk && c.disk && !disk.attach(name, c.disk)) undo('存储配额不足：无法恢复快照');
    if (overLimit(c)) undo('内存配额不足：无法恢复快照');
    if (repl instanceof Ctx) { C.kids.add(repl); repl.kill(); }
    setTrig(c); return c;
  },
  vm_kill(C, c) { if (c instanceof Ctx) c.kill(); return null; },
  disk_self(C) { return C.disk; },
  disk_sub(C, d, name, limit) { need(d, 'disk', 'disk_sub'); return d.sub(name, limit ?? Infinity); },
  disk_get(C, d, k) { const v = d.files.get(k); return v === undefined ? null : v; },
  disk_has(C, d, k) { return d.files.has(k); },
  disk_size(C, d, k) { const v = d.files.get(k); return v === undefined ? -1 : v.length; },
  disk_put(C, d, k, v) { need(d, 'disk', 'disk_put'); need(v, 'string', 'disk_put'); return d.put(k, v); },
  disk_del(C, d, k) { return d.del(k); },
  disk_keys(C, d) { const r = [...d.files.keys()]; C.fuel -= r.length; al(C, r.length * 8); return r; },
  disk_used(C, d) { return d.used; },
  disk_limit(C, d, n) { if (n !== null) d.limit = n; return d.limit === Infinity ? null : d.limit; },
  disk_drop(C, d, name) { d.drop(name); return null; }
};
// 显示资源占用的设备内存（几何、贴图、实例、粒子），由提交的描述按固定公式计算
function gfxSize(r) {
  let n = 0; const num = v => typeof v === 'number' && v > 0 ? v : 0; if (!r || typeof r !== 'object' || Array.isArray(r)) return 0;
  const T = r.$textures; if (T) for (const k in T) n += (num(T[k].$w) || 256) * (num(T[k].$h) || num(T[k].$w) || 256) * 16 / 3;
  const g = o => { if (!o) return 0; if (Array.isArray(o)) return o.reduce((a, x) => a + g(x), 0); const s = num(o.$seg) || 24;
    if (o.$v) return o.$v.length * 12 + (o.$i ? o.$i.length * 4 : 0); switch (o.$type) { case 'box': return 1200; case 'loft': return ((o.$sections || []).length * 4 + 1) * (s * 2 + 1) * 56; case 'lathe': return ((o.$points || []).length) * (s + 1) * 56; case 'sphere': return s * s * 28; case 'tube': return ((o.$path || []).length * 4 + 1) * 13 * 56; default: return (s + 1) * 4 * 56; } };
  for (const x of r.$nodes || []) n += g(x.$geo) * (x.$at ? x.$at.length : 1); const t = r.$terrain; if (t && t.$n) n += t.$n * t.$n * 56 * 4;
  for (const s of r.$scatter || []) n += num(s.$count) * 48 + 20000; return Math.round(n);
}
const INLINE = {
  floor: a => `Math.floor(${a})`, ceil: a => `Math.ceil(${a})`, round: a => `Math.round(${a})`, abs: a => `Math.abs(${a})`, sqrt: a => `Math.sqrt(${a})`, sin: a => `Math.sin(${a})`, cos: a => `Math.cos(${a})`,
  tan: a => `Math.tan(${a})`, asin: a => `Math.asin(${a})`, acos: a => `Math.acos(${a})`, atan2: (a, b) => `Math.atan2(${a},${b})`, exp: a => `Math.exp(${a})`, log: a => `Math.log(${a})`, pow: (a, b) => `Math.pow(${a},${b})`,
  min: (a, b) => `Math.min(${a},${b})`, max: (a, b) => `Math.max(${a},${b})`, sign: a => `Math.sign(${a})`, trunc: a => `Math.trunc(${a})`
};
// 嵌套运行：子上下文消耗的预算直接从调用者（内核）的预算里扣
function vmRun(C, c, n) {
  if (!(c instanceof Ctx)) throw new NLError('vm_run 需要上下文');
  n = Math.max(0, Math.floor(n)); if (C.rem < 0) C.rem = n;
  const give = Math.min(C.rem, C.fuel); if (give <= 0) { if (C.rem > 0) { C.y = 1; return; } C.rem = -1; return 0; }
  const r = run(c, give), u = c.last;
  C.fuel -= u; C.rem -= u; C.sub += u;
  if (r === 0 && C.rem > 0) { C.y = 1; return; }
  const tot = n - C.rem; C.rem = -1; return tot * 8 + r; // 返回值 = 实际消耗×8 + 停止原因
}

// ---------------------------------------------------------------- 映像载入与翻译
const imgCache = new Map(); let imgSerial = 1; export const imgById = new Map();
export function loadImage(text) {
  let img = imgCache.get(text); if (img) return img;
  let d; try { d = JSON.parse(text); } catch { throw new NLError('映像损坏：不是有效的程序映像'); }
  if (!d || d.nl !== 1 || !Array.isArray(d.fn) || !Array.isArray(d.k)) throw new NLError('映像损坏：缺少程序头');
  img = { text, id: imgSerial++, name: String(d.name || ''), fn: d.fn, k: d.k, g: d.g | 0, files: d.files || [], map: [], js: null, refs: null };
  img.k = d.k.map(v => Array.isArray(v) ? v.map(String) : v);
  build(img); if (imgCache.size > 400) { const k = imgCache.keys().next().value; imgCache.delete(k); }
  imgCache.set(text, img); imgById.set(img.id, img); return img;
}
const lit = v => v === null ? 'null' : typeof v === 'string' ? JSON.stringify(v).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') : typeof v === 'number' || typeof v === 'boolean' ? (Object.is(v, -0) ? '-0' : v < 0 ? `(${v})` : String(v)) : 'null';
const key = k => { const s = '$' + k; return /^[$\w]+$/.test(s) ? '.' + s : '[' + JSON.stringify(s) + ']'; };
const keyQ = k => JSON.stringify('$' + k);
const bad = m => { throw new NLError('映像损坏：' + m); };
function build(img) {
  const out = []; img.map = [null, null]; // JS 行号 → [函数, 源行]
  const emit = (s, fi, ln) => { out.push(s); img.map.push([fi, ln]); };
  for (let fi = 0; fi < img.fn.length; fi++) genFn(img, fi, emit);
  const src = `"use strict";const {B,NLError,FnRef,add,eqs,geti,getb,seti,setn,al,vmRun,Y,sysTrap,R,K,noPriv}=E;\n${out.join('\n')}\nreturn [${img.fn.map((_, i) => 'f' + i).join(',')}];\n//# sourceURL=nl${img.id}.js`;
  img.refs = img.fn.map((_, i) => new FnRef(i));
  img.js = new Function('E', src)({ B, NLError, FnRef, add, eqs, geti, getb, seti, setn, al, vmRun, Y, sysTrap, R: img.refs, K: img.k, noPriv });
}
function noPriv(C) { if (!C.priv) throw new NLError('没有权限：vm_/disk_ 接口只供内核使用'); }
// 预算不足：保存执行位置与变量，已付的部分（或欠账）留在 carry 里
function Y(C, f, pc, cost, h, r) { C.fuel += cost; C.y = 1; C.un.push({ f, pc, h, r }); C.depth--; }
function sysTrap(C, args) { C.trap = args; C.y = 2; C.sysc++; }
function genFn(img, fi, emit) {
  const F = img.fn[fi]; if (!F || !Array.isArray(F.c)) bad('函数表');
  const code = F.c, nl = F.l | 0, na = F.a | 0, nk = img.k.length; if (nl > 4000 || na > nl) bad('局部变量数');
  for (const c of code) if (!Number.isInteger(c)) bad('指令');
  const at = new Map(), ins = []; // 解码
  for (let i = 0; i < code.length;) { const op = code[i]; if (op < 0 || op >= OPS.length) bad('未知指令 ' + op); at.set(i, ins.length); const x = { op, at: i, a: code[i + 1], b: code[i + 2], next: i + 1 + OPN[op] }; ins.push(x); i = x.next; }
  if (!ins.length) bad('空函数');
  const last = ins[ins.length - 1].op; if (last !== O.RET && last !== O.JMP && last !== O.THROW) bad('函数没有结尾');
  const idx = t => { const j = at.get(t); if (j === undefined) bad('跳转目标'); return j; };
  const lead = new Set([0]); let hasTry = false;
  const isRun = x => x.op === O.BI && x.a === BIDX.vm_run;
  ins.forEach((x, i) => {
    switch (x.op) {
      case O.JMP: case O.JF: case O.JFK: case O.JTK: lead.add(idx(x.a)); if (i + 1 < ins.length) lead.add(i + 1); break;
      case O.TRY: hasTry = true; lead.add(idx(x.a)); break; case O.ENDTRY: if (x.a >= 0) idx(x.a); break;
      case O.CALL: case O.CALLV: lead.add(i + 1); break; case O.SYS: case O.SYSV: lead.add(i); lead.add(i + 1); break;
      case O.BI: if (isRun(x)) { lead.add(i); lead.add(i + 1); } break;
      case O.RET: case O.THROW: if (i + 1 < ins.length) lead.add(i + 1); break;
    }
  });
  // 栈深度分析
  const dep = new Array(ins.length).fill(-1), q = [[0, 0]]; let maxS = 1;
  const eff = x => { const a = x.a, b = x.b; switch (x.op) {
    case O.CONST: if (!(a >= 0 && a < nk) || Array.isArray(img.k[a])) bad('常量'); return [0, 1]; case O.LOADL: if (!(a >= 0 && a < nl)) bad('变量'); return [0, 1]; case O.LOADG: if (!(a >= 0 && a < img.g)) bad('全局量'); return [0, 1];
    case O.FNREF: if (!(a >= 0 && a < img.fn.length)) bad('函数引用'); return [0, 1];
    case O.STOREL: if (!(a >= 0 && a < nl)) bad('变量'); return [1, 0]; case O.STOREG: if (!(a >= 0 && a < img.g)) bad('全局量'); return [1, 0]; case O.POP: case O.JF: case O.RET: case O.THROW: return [1, 0]; case O.DUP: return [1, 2]; case O.DUP2: return [2, 4];
    case O.NEG: case O.NOT: case O.BNOT: return [1, 1]; case O.GETF: if (typeof img.k[a] !== 'string') bad('字段名'); return [1, 1]; case O.SETF: if (typeof img.k[a] !== 'string') bad('字段名'); return [2, 0]; case O.GETI: return [2, 1]; case O.SETI: return [3, 0];
    case O.NEWA: if (!(a >= 0 && a < 1e5)) bad('数组'); return [a, 1]; case O.NEWO: if (!Array.isArray(img.k[a])) bad('记录'); return [img.k[a].length, 1];
    case O.CALL: if (!(a > 0 && a < img.fn.length) || b < 0) bad('调用'); return [b, 1]; case O.CALLV: if (!(a >= 0 && a < 64)) bad('调用'); return [a + 1, 1]; case O.BI: if (!(a >= 0 && a < BUILTINS.length) || !(b >= 0 && b < 16)) bad('内建函数'); return [b, 1]; case O.SYS: if (!(a >= 1 && a < 64)) bad('系统调用'); return [a, 1]; case O.SYSV: return [1, 1];
    case O.JMP: case O.TRY: case O.ENDTRY: return [0, 0]; case O.JFK: case O.JTK: return [1, 1]; default: return [2, 1]; } };
  while (q.length) {
    let [i, d] = q.pop();
    for (;;) {
      if (i >= ins.length) bad('越过函数结尾'); if (dep[i] >= 0) { if (dep[i] !== d) bad('栈不平衡'); break; } dep[i] = d;
      const x = ins[i], [p, u] = eff(x); if (d < p) bad('栈下溢'); const nd = d - p + u; maxS = Math.max(maxS, nd, d);
      if (x.op === O.JMP) { i = idx(x.a); d = nd; continue; } if (x.op === O.RET || x.op === O.THROW) break;
      if (x.op === O.JF) q.push([idx(x.a), nd]); if (x.op === O.JFK || x.op === O.JTK) { q.push([idx(x.a), d]); d = d - 1; i++; continue; }
      if (x.op === O.TRY) q.push([idx(x.a), 1]); d = nd; i++;
    }
  }
  const lines = F.ln || []; let lp = 0, cur = 0;
  const L = Array.from({ length: nl }, (_, i) => 'l' + i), SL = Array.from({ length: maxS + 1 }, (_, i) => 's' + i);
  const E = s => emit(s, fi, cur);
  const save = d => `[${L.concat(SL.slice(0, d)).join(',')}]`;
  E(`function f${fi}(C,fr${Array.from({ length: na }, (_, i) => ',a' + i).join('')}){`);
  E(`let pc=0,h=-1,t${L.map((l, i) => `,${l}=${i < na ? `a${i}===undefined?null:a${i}` : 'null'}`).join('')},${SL.join(',')};const G=C.g;`);
  E(`if(fr!==null){const r=fr.r;pc=fr.pc;h=fr.h;${L.map((l, i) => `${l}=r[${i}];`).join('')}${SL.map((s, i) => `${s}=r[${nl + i}];`).join('')}}`);
  E(`if(++C.depth>240)throw new NLError("调用层数过深");`);
  if (hasTry) E(`const d0=C.depth;for(;;)try{`);
  E(`for(;;)switch(pc){`);
  const leads = [...lead].filter(i => i < ins.length && dep[i] >= 0).sort((a, b) => a - b);
  for (let bi = 0; bi < leads.length; bi++) {
    const s0 = leads[bi], e0 = bi + 1 < leads.length ? leads[bi + 1] : ins.length; let cost = 0; for (let i = s0; i < e0; i++) if (dep[i] >= 0) cost++;
    let d = dep[s0]; while (lp < lines.length && lines[lp] <= ins[s0].at) { cur = lines[lp + 1]; lp += 2; }
    E(`case ${s0}:if((C.fuel-=${cost})<0)return Y(C,${fi},${s0},${cost},h,${save(d)});`);
    const vs = []; for (let i = 0; i < d; i++) vs.push({ s: 1 }); // 惰性栈：常量与局部变量直接内联
    const ex = i => vs[i].s ? 's' + i : vs[i].e;
    const flush = () => { let o = ''; for (let i = 0; i < vs.length; i++) if (!vs[i].s) { o += `s${i}=${vs[i].e};`; vs[i] = { s: 1 }; } if (o) E(o); };
    const pop = n => { const r = []; for (let i = vs.length - n; i < vs.length; i++) r.push(ex(i)); const k = vs.slice(vs.length - n); vs.length -= n; r.k = k; return r; };
    const res = e => { E(`s${vs.length}=${e};`); vs.push({ s: 1 }); };
    let dead = false;
    for (let i = s0; i < e0; i++) {
      if (dep[i] < 0) { dead = true; continue; }
      const x = ins[i]; while (lp < lines.length && lines[lp] <= x.at) { cur = lines[lp + 1]; lp += 2; }
      const a = x.a, b = x.b; let p;
      switch (x.op) {
        case O.CONST: vs.push({ e: lit(img.k[a]), c: img.k[a], isC: 1 }); break;
        case O.LOADL: vs.push({ e: 'l' + a, l: a }); break;
        case O.LOADG: res(`G[${a}]`); break;
        case O.FNREF: res(`R[${a}]`); break;
        case O.STOREL: { p = pop(1); let o = ''; vs.forEach((v, j) => { if (v.l === a) { o += `s${j}=l${a};`; vs[j] = { s: 1 }; } }); E(`${o}l${a}=${p[0]};`); break; }
        case O.STOREG: p = pop(1); E(`G[${a}]=${p[0]};`); break;
        case O.POP: pop(1); break;
        case O.DUP: { const t = vs[vs.length - 1]; if (t.s) res('s' + (vs.length - 1)); else vs.push({ ...t }); break; }
        case O.DUP2: { const n = vs.length; for (const j of [n - 2, n - 1]) { const t = vs[j]; if (t.s) res('s' + j); else vs.push({ ...t }); } break; }
        case O.ADD: { p = pop(2); const [u, v] = p.k, [m, n] = p; const nu = u.isC && typeof u.c === 'number', nv = v.isC && typeof v.c === 'number'; if (nu && nv) res(`${m}+${n}`); else if (nu) res(`typeof ${n}==='number'?${m}+${n}:add(C,${m},${n})`); else if (nv) res(`typeof ${m}==='number'?${m}+${n}:add(C,${m},${n})`); else if ((u.isC && typeof u.c === 'string') || (v.isC && typeof v.c === 'string')) res(`add(C,${m},${n})`); else res(`typeof ${m}==='number'&&typeof ${n}==='number'?${m}+${n}:add(C,${m},${n})`); break; }
        case O.SUB: p = pop(2); res(`${p[0]}-${p[1]}`); break; case O.MUL: p = pop(2); res(`${p[0]}*${p[1]}`); break; case O.DIV: p = pop(2); res(`${p[0]}/${p[1]}`); break; case O.MOD: p = pop(2); res(`${p[0]}%${p[1]}`); break;
        case O.NEG: p = pop(1); res(`-${p[0]}`); break; case O.NOT: p = pop(1); res(`!${p[0]}`); break; case O.BNOT: p = pop(1); res(`~${p[0]}`); break;
        case O.LT: p = pop(2); res(`${p[0]}<${p[1]}`); break; case O.LE: p = pop(2); res(`${p[0]}<=${p[1]}`); break; case O.GT: p = pop(2); res(`${p[0]}>${p[1]}`); break; case O.GE: p = pop(2); res(`${p[0]}>=${p[1]}`); break;
        case O.EQ: case O.NE: { p = pop(2); const n = x.op === O.NE, simple = p.k.some(v => v.isC && !(typeof v.c === 'string' && v.c.length > 64)); res((n ? '!' : '') + (simple ? `(${p[0]}===${p[1]})` : `(typeof ${p[0]}==='string'&&${p[0]}.length>64?eqs(C,${p[0]},${p[1]}):${p[0]}===${p[1]})`)); break; }
        case O.BAND: p = pop(2); res(`${p[0]}&${p[1]}`); break; case O.BOR: p = pop(2); res(`${p[0]}|${p[1]}`); break; case O.BXOR: p = pop(2); res(`${p[0]}^${p[1]}`); break; case O.SHL: p = pop(2); res(`${p[0]}<<${p[1]}`); break; case O.SHR: p = pop(2); res(`${p[0]}>>${p[1]}`); break; case O.USHR: p = pop(2); res(`${p[0]}>>>${p[1]}`); break;
        case O.JMP: flush(); E(`pc=${idx(a)};continue;`); dead = true; break;
        case O.JF: { p = pop(1); flush(); E(`if(!${p[0]}){pc=${idx(a)};continue;}`); break; }
        case O.JFK: { flush(); const j = vs.length - 1; E(`if(!s${j}){pc=${idx(a)};continue;}`); vs.length--; break; }
        case O.JTK: { flush(); const j = vs.length - 1; E(`if(s${j}){pc=${idx(a)};continue;}`); vs.length--; break; }
        case O.NEWA: p = pop(a); E(`al(C,${24 + a * 8});`); res(`[${p.join(',')}]`); break;
        case O.NEWO: { const ks = img.k[a]; p = pop(ks.length); E(`al(C,${32 + ks.length * 16});`); res(`{${ks.map((k, j) => keyQ(k) + ':' + p[j]).join(',')}}`); break; }
        case O.GETF: { p = pop(1); const K = img.k[a]; let o = p[0]; if (p.k[0].isC) bad('字段对象'); res(`(t=${o}${key(K)})===undefined?getb(${o},${keyQ(K)}):t`); break; }
        case O.SETF: { p = pop(2); const K = img.k[a]; if (p.k[0].isC) bad('字段对象'); E(`if(${p[0]}${key(K)}===undefined)setn(C,${p[0]},${keyQ(K)},${p[1]});else ${p[0]}${key(K)}=${p[1]};`); break; }
        case O.GETI: { p = pop(2); if (p.k[0].isC) { res(`geti(C,${p[0]},${p[1]})`); break; } res(p.k[1].isC && typeof p.k[1].c === 'number' ? `Array.isArray(${p[0]})?((t=${p[0]}[${p[1]}])===undefined?null:t):geti(C,${p[0]},${p[1]})` : `typeof ${p[1]}==='number'&&Array.isArray(${p[0]})?((t=${p[0]}[${p[1]}])===undefined?null:t):geti(C,${p[0]},${p[1]})`); break; }
        case O.SETI: { p = pop(3); if (p.k[0].isC) bad('下标对象'); E(`if(Array.isArray(${p[0]})&&${p[1]}>=0&&${p[1]}<${p[0]}.length&&(${p[1]}|0)===${p[1]})${p[0]}[${p[1]}]=${p[2]};else seti(C,${p[0]},${p[1]},${p[2]});`); break; }
        case O.CALL: { p = pop(b); flush(); const n = vs.length; E(`s${n}=f${a}(C,null${p.slice(0, img.fn[a].a | 0).map(v => ',' + v).join('')});if(C.y!==0){C.un.push({f:${fi},pc:${i + 1},h,r:${save(n)}});C.depth--;return;}`); vs.push({ s: 1 }); break; }
        case O.CALLV: { p = pop(a + 1); flush(); const n = vs.length; E(`t=${p[0]};if(!(t instanceof FnRef))throw new NLError("调用的不是函数");s${n}=C.img.js[t.i](C,null${p.slice(1).map(v => ',' + v).join('')});if(C.y!==0){C.un.push({f:${fi},pc:${i + 1},h,r:${save(n)}});C.depth--;return;}`); vs.push({ s: 1 }); break; }
        case O.BI: {
          const nm = BUILTINS[a];
          if (isRun(x)) { const n0 = vs.length; p = pop(2); const n = vs.length; E(`noPriv(C);t=vmRun(C,${p[0]},${p[1]});if(C.y!==0){C.un.push({f:${fi},pc:${i},h,r:${save(n0)}});C.depth--;return;}`); res('t'); break; }
          p = pop(b);
          if (INLINE[nm]) { const n = INLINE[nm].length; if ((nm === 'min' || nm === 'max') && b > 2) { res(`Math.${nm}(${p.join(',')})`); break; } while (p.length < n) p.push('null'); res(INLINE[nm](...p)); break; }
          const n = B[nm].length - 1; while (p.length < n) p.push('null'); if (PRIV.has(nm)) E('noPriv(C);');
          res(`B.${nm}(C${p.map(v => ',' + v).join('')})`); break;
        }
        case O.SYS: case O.SYSV: { p = pop(x.op === O.SYS ? a : 1); const n = vs.length; E(`sysTrap(C,${x.op === O.SYS ? `[${p.join(',')}]` : p[0]});C.un.push({f:${fi},pc:${i + 1},h,r:${save(n)}});C.depth--;return;`); dead = true; break; }
        case O.RET: p = pop(1); E(`t=${p[0]};C.depth--;return t;`); dead = true; break;
        case O.THROW: p = pop(1); E(`throw new NLError(B.str(C,${p[0]}),${p[0]});`); dead = true; break;
        case O.TRY: E(`h=${idx(a)};`); break; case O.ENDTRY: E(`h=${a < 0 ? -1 : idx(a)};`); break;
        default: bad('指令 ' + x.op);
      }
      if (dead) break;
    }
    if (!dead) flush();
  }
  E('default:throw new NLError("执行位置无效");}');
  if (hasTry) E(`}catch(e){if(h<0||C.y!==0)throw e;C.depth=d0;s0=E_(C,e);pc=h;h=-1;}`.replace('E_', 'B.$err'));
  E('}');
}
// 错误换成程序里的错误记录，附源文件行号
function locate(e) {
  const st = String(e.stack || ''); const tr = [];
  for (const m of st.matchAll(/nl(\d+)\.js:(\d+)/g)) { const img = imgById.get(+m[1]); if (!img) continue; const x = img.map[+m[2] - 0] || img.map[+m[2] - 1]; if (!x) continue; tr.push({ img, fn: img.fn[x[0]].n, ln: x[1] }); if (tr.length > 8) break; }
  return tr;
}
const fmtLn = (img, ln) => { const f = Math.floor(ln / 100000), n = ln % 100000; const nm = img.files[f]; return (nm ? String(nm).split('/').pop() + ' ' : '') + '第 ' + n + ' 行'; };
function msgOf(e) {
  if (e instanceof NLError) return e.message; const m = String(e && e.message || e); let r;
  if ((r = /Cannot (?:read|set) properties of (?:null|undefined) \((?:reading|setting) '\$?(.*?)'\)/.exec(m))) return '空值没有字段 ' + r[1];
  if (/Invalid array length|Invalid string length/.test(m)) return '内存不足'; if (/call stack/.test(m)) return '调用层数过深'; if (/read only|not extensible/.test(m)) return '数据块是只读的'; return m;
}
B.$err = (C, e) => { const tr = locate(e); al(C, 100); if (e instanceof NLError && e.hasValue && typeof e.value === 'object') return e.value; return { $msg: msgOf(e), $line: tr.length ? tr[0].ln % 100000 : 0 }; };
// 在上下文里抛出错误：先找已保存调用栈中的 catch，没有则进程异常结束
function raise(C, e) {
  const tr = locate(e);
  while (C.stack.length) {
    const fr = C.stack.pop();
    if (fr.h >= 0) { fr.r.length = C.img.fn[fr.f].l | 0; fr.r.push(e instanceof NLError && e.hasValue && typeof e.value === 'object' ? e.value : { $msg: msgOf(e), $line: tr.length ? tr[0].ln % 100000 : 0 }); fr.pc = fr.h; fr.h = -1; C.stack.push(fr); return true; }
    const F = C.img.fn[fr.f]; if (!tr.some(t => t.fn === F.n)) { const ln = lineAt(F, fr.pc); tr.push({ img: C.img, fn: F.n, ln }); }
  }
  C.st = 3; C.err = msgOf(e) + (tr.length ? '（' + fmtLn(tr[0].img, tr[0].ln) + '）' : ''); C.errLine = tr.length ? tr[0].ln % 100000 : 0;
  C.trace = tr.slice(0, 6).map(t => t.fn + ' ' + fmtLn(t.img, t.ln)).join(' ← '); return false;
}
function lineAt(F, pc) { // pc 是指令序号
  let i = 0, n = 0; while (n < pc && i < F.c.length) { i += 1 + OPN[F.c[i]]; n++; } let ln = 0; const L = F.ln || []; for (let j = 0; j < L.length; j += 2) { if (L[j] > i) break; ln = L[j + 1]; } return ln;
}

// ---------------------------------------------------------------- 运行
// 返回 0 预算用完 1 系统调用 2 正常结束 3 异常 4 欠账付清
export function run(C, n) {
  C.last = 0; if (C.st !== 0) { if (C.st === 1 && C.paying) { /* 等待系统服务完成付费 */ } else return C.st; }
  C.fuel = n + C.carry; C.start = C.fuel; C.carry = 0;
  const fin = code => { let f = C.fuel; if (C.gc) { C.gc = false; f += BIG; measure(C); setTrig(C); } let u; if (code === 0 || f < 0) { u = n; C.carry = code === 0 ? f : f; } else { u = n - Math.min(n, f); C.carry = Math.max(0, f - n); } C.used += u; C.last = u; C.fuel = 0; C.start = 0; return code; };
  if (C.fuel <= 0) return fin(0);
  if (C.paying) { C.paying = false; return fin(4); }
  const js = C.img.js;
  for (;;) {
    if (!C.stack.length) { C.st = 2; return fin(2); }
    const fr = C.stack.pop(); let v;
    try { C.depth = C.stack.length; v = js[fr.f](C, fr); }
    catch (e) {
      C.y = 0; if (C.un.length) { for (let i = C.un.length - 1; i >= 0; i--) C.stack.push(C.un[i]); C.un.length = 0; }
      if (fr.h >= 0 && fr.pc < 0) { /* 不会发生 */ }
      if (raise(C, e)) continue; return fin(3);
    }
    if (C.y === 0) { if (C.stack.length) { C.stack[C.stack.length - 1].r.push(v === undefined ? null : v); continue; } C.result = v === undefined ? null : v; C.st = 2; return fin(2); }
    const y = C.y; C.y = 0; for (let i = C.un.length - 1; i >= 0; i--) C.stack.push(C.un[i]); C.un.length = 0;
    if (y === 2) { C.st = 1; return fin(1); }
    if (C.gc) {
      C.gc = false; C.fuel += BIG; measure(C); const o = overLimit(C); setTrig(C);
      if (o) { const e = new NLError('内存不足：' + (o === C ? '进程' : '系统') + '配额 ' + Math.round(o.limit / 1024) + ' KB 已用尽'); C.live = Math.max(0, C.live); if (!raise(C, e)) { C.live = 0; C.g = []; return fin(3); } C.oom = (C.oom || 0) + 1; }
      if (C.fuel > 0) continue;
    }
    return fin(0);
  }
}

// ---------------------------------------------------------------- 快照
export function saveVM(root) {
  const strs = [], sidx = new Map(), objs = [], oidx = new Map(), ctxs = [], cidx = new Map(), disks = [], didx = new Map();
  const st = s => { let i = sidx.get(s); if (i === undefined) { i = strs.length; strs.push(s); sidx.set(s, i); } return i; };
  const V = v => {
    if (v === null || v === undefined) return null; const t = typeof v; if (t === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : ['n', Object.is(v, -0) ? '-0' : String(v)];
    if (t === 'boolean') return v; if (t === 'string') return v.length > 60 ? ['s', st(v)] : v;
    if (v instanceof FnRef) return ['f', v.i]; if (v instanceof Ctx) return ['v', X(v)]; if (v instanceof Disk) return ['d', D(v)];
    let i = oidx.get(v); if (i !== undefined) return [i]; i = objs.length; oidx.set(v, i); objs.push(null);
    if (v instanceof Blob) objs[i] = ['b', v.size, V(v.v)]; else if (Array.isArray(v)) { const a = new Array(v.length + 1); a[0] = 'a'; for (let j = 0; j < v.length; j++) a[j + 1] = V(v[j]); objs[i] = a; }
    else { const a = ['o', null]; const ks = []; for (const k in v) { ks.push(k.slice(1)); a.push(V(v[k])); } a[1] = st(ks.join('\u0001')); if (!ks.length) a[1] = -1; objs[i] = a; }
    return [i];
  };
  const D = d => { let i = didx.get(d); if (i !== undefined) return i; i = disks.length; didx.set(d, i); disks.push(null); disks[i] = { n: d.name, l: d.limit === Infinity ? null : d.limit, u: d.used, f: [...d.files].map(([k, v]) => [k, st(v)]), s: [...d.subs].map(([k, v]) => [k, D(v)]) }; return i; };
  const X = c => { let i = cidx.get(c); if (i !== undefined) return i; i = ctxs.length; cidx.set(c, i); ctxs.push(null);
    ctxs[i] = { im: st(c.img.text), g: c.g.map(V), k: c.stack.map(f => [f.f, f.pc, f.h, f.r.map(V)]), y: c.carry, r: c.rem, p: c.paying, st: c.st, tr: V(c.trap), rs: V(c.result), e: c.err, el: c.errLine, tc: c.trace, lv: c.live, al: c.alloc, tg: c.trig, li: c.limit === Infinity ? null : c.limit, ex: c.ext, pr: c.priv, us: c.used, sb: c.sub, rn: c.rnd, a: V(c.args), sy: c.sysc, d: c.disk ? D(c.disk) : -1, kids: [...c.kids].map(X) }; return i; };
  X(root); return JSON.stringify({ snap: 1, strs, objs, ctxs, disks });
}
export function loadVM(text, parent) {
  let d; try { d = JSON.parse(text); } catch { throw new NLError('快照损坏'); } if (!d || d.snap !== 1) throw new NLError('不是系统快照');
  const objs = d.objs.map(o => o[0] === 'a' ? new Array(o.length - 1) : o[0] === 'b' ? new Blob(null, o[1]) : {}), disks = d.disks.map(x => new Disk(null, x.n, x.l ?? Infinity));
  const ctxs = d.ctxs.map(x => { const c = new Ctx(null, null); c.img = loadImage(d.strs[x.im]); return c; });
  const V = v => { if (!Array.isArray(v)) return v; const t = v[0]; if (typeof t === 'number') return objs[t]; if (t === 's') return d.strs[v[1]]; if (t === 'n') return v[1] === '-0' ? -0 : Number(v[1]); if (t === 'v') return ctxs[v[1]]; if (t === 'd') return disks[v[1]]; return null; };
  d.objs.forEach((o, i) => { const r = objs[i]; if (o[0] === 'a') for (let j = 1; j < o.length; j++) r[j - 1] = V(o[j]); else if (o[0] === 'b') r.v = V(o[2]); else if (o[1] >= 0) d.strs[o[1]].split('\u0001').forEach((k, j) => { r['$' + k] = V(o[j + 2]); }); });
  d.disks.forEach((x, i) => { const r = disks[i]; r.used = x.u; for (const [k, s] of x.f) r.files.set(k, d.strs[s]); for (const [k, j] of x.s) { r.subs.set(k, disks[j]); disks[j].parent = r; } });
  d.ctxs.forEach((x, i) => { const c = ctxs[i], FR = v => Array.isArray(v) && v[0] === 'f' ? c.img.refs[v[1]] : V(v);
    c.g = x.g.map(FR); c.stack = x.k.map(f => ({ f: f[0], pc: f[1], h: f[2], r: f[3].map(FR) })); c.carry = x.y; c.rem = x.r; c.paying = x.p; c.st = x.st; c.trap = V(x.tr); c.result = V(x.rs); c.err = x.e; c.errLine = x.el; c.trace = x.tc; c.live = x.lv; c.alloc = x.al; c.trig = x.tg; c.limit = x.li ?? Infinity; c.ext = x.ex; c.priv = x.pr; c.used = x.us; c.sub = x.sb; c.rnd = x.rn; c.args = V(x.a); c.sysc = x.sy; if (x.d >= 0) c.disk = disks[x.d];
    for (const k of x.kids) { ctxs[k].parent = c; c.kids.add(ctxs[k]); } });
  // 函数引用也可能藏在数组/记录里：按所属上下文的映像修复
  d.ctxs.forEach((x, i) => { const c = ctxs[i], seen = new Set(), fix = (raw, set) => { if (!Array.isArray(raw)) return; if (raw[0] === 'f') set(c.img.refs[raw[1]]); else if (typeof raw[0] === 'number' && !seen.has(raw[0])) { seen.add(raw[0]); const o = d.objs[raw[0]], r = objs[raw[0]]; if (o[0] === 'a') for (let j = 1; j < o.length; j++) fix(o[j], v => { r[j - 1] = v; }); else if (o[0] === 'o' && o[1] >= 0) { const ks = d.strs[o[1]].split('\u0001'); ks.forEach((k, j) => fix(o[j + 2], v => { r['$' + k] = v; })); } } };
    x.g.forEach((v, j) => fix(v, w => { c.g[j] = w; })); x.k.forEach((f, a) => f[3].forEach((v, j) => fix(v, w => { c.stack[a].r[j] = w; }))); });
  const c = ctxs[0]; c.parent = parent; if (parent) parent.kids.add(c); return c;
}
export function newRoot(text, limit, disk) { const c = new Ctx(loadImage(text), null); c.limit = limit; c.disk = disk; c.priv = true; setTrig(c); return c; }
export { Disk as DiskDevice, raise, setTrig };
