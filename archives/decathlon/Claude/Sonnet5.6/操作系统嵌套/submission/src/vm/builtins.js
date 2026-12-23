// 内建函数。cost(M, ...args) 返回按数据规模计费的工作量（先付费、后产生结果）。
import { VMError, Ctx, Disk, FnRef, deepCopy, copyWeight, toVM, hashString } from './values.js';
import { diskPut, diskDel } from './disk.js';

export const BI = new Map();

function def(name, fn, cost) { BI.set(name, { fn, cost: cost || null }); }

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Ctx) && !(v instanceof Disk) && !(v instanceof FnRef);

def('len', (M, v) => {
  if (typeof v === 'string' || Array.isArray(v)) return v.length;
  if (isMap(v)) return Object.keys(v).length;
  return 0;
});
def('keys', (M, m) => (isMap(m) ? M.newarr(Object.keys(m)) : M.newarr([])), (M, m) => (isMap(m) ? (Object.keys(m).length >> 2) : 0));
def('has', (M, m, k) => (isMap(m) ? (k in m) : false));
def('remove', (M, m, k) => { if (isMap(m)) delete m[k]; return null; });
def('clone', (M, v) => M.track(deepCopy(v)), (M, v) => 1 + copyWeight(v));
def('type', (M, v) => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (v instanceof FnRef) return 'function';
  if (v instanceof Ctx) return 'context';
  if (v instanceof Disk) return 'disk';
  if (typeof v === 'object') return 'map';
  return typeof v;
});
def('str', (M, v) => M.str(v));
def('num', (M, v) => { if (typeof v === 'number') return v; const n = Number(v); return Number.isNaN(n) ? null : n; });
def('int', (M, v) => Math.trunc(v) || 0);
def('fail', (M, msg) => { throw new VMError(String(msg), 'fail'); });
def('isArray', (M, v) => Array.isArray(v));
def('isNaN', (M, v) => Number.isNaN(Number(v)));
def('isFinite', (M, v) => Number.isFinite(v));
def('parseInt', (M, v, r) => { const n = parseInt(v, r ?? 10); return Number.isNaN(n) ? null : n; });
def('parseFloat', (M, v) => { const n = parseFloat(v); return Number.isNaN(n) ? null : n; });
def('chr', (M, c) => String.fromCharCode(c));
def('hash', (M, s) => hashString(String(s)), (M, s) => (String(s).length >> 4));

for (const f of ['floor', 'ceil', 'round', 'abs', 'sqrt', 'sin', 'cos', 'tan', 'atan2', 'asin', 'acos', 'atan', 'exp', 'log', 'pow', 'sign', 'trunc', 'fround', 'tanh', 'imul']) {
  const m = Math[f];
  def('Math.' + f, (M, a, b) => m(a, b));
}
def('Math.min', (M, ...a) => Math.min(...a));
def('Math.max', (M, ...a) => Math.max(...a));
def('Math.hypot', (M, ...a) => Math.hypot(...a));
def('String.fromCharCode', (M, ...a) => String.fromCharCode(...a));
def('Object.keys', (M, m) => (isMap(m) ? M.newarr(Object.keys(m)) : M.newarr([])), (M, m) => (isMap(m) ? (Object.keys(m).length >> 2) : 0));
def('Array.isArray', (M, v) => Array.isArray(v));

def('JSON.parse', (M, s) => {
  try { return M.track(toVM(JSON.parse(s))); } catch (e) { return null; }
}, (M, s) => (typeof s === 'string' ? (s.length >> 2) : 0));
function stringifyVM(v, indent) {
  return JSON.stringify(v, (k, x) => (x instanceof Ctx || x instanceof Disk || x instanceof FnRef) ? null : x, indent);
}
def('JSON.stringify', (M, v, _r, indent) => M.trackStr(stringifyVM(v, indent) ?? 'null'), (M, v) => 1 + copyWeight(v) * 2);

// —— 系统调用与虚拟化 ——
def('sys', null, (M, ...args) => 2 + copyWeight(args));
def('vm_run', null);

def('vm_create', (M, bin, args) => M.vmCreate(bin, args), (M, bin, args) => 200 + (copyWeight(bin) >> 1) + copyWeight(args));
def('vm_kill', (M, h) => M.vmKill(h));
def('vm_info', (M, h) => M.vmInfo(h));
def('vm_self', (M) => M.vmSelf());
def('vm_limit', (M, h, bytes) => { if (h instanceof Ctx) h.limit = bytes > 0 ? bytes : Infinity; return null; });
def('vm_bind', (M, h, key) => { if (!(h instanceof Ctx)) throw new VMError('vm_bind 需要上下文'); return M.host.bind(M, h, String(key)); });
def('vm_capture', (M, h, meta) => M.trackStr(M.host.capture(M, h, meta)), (M, h) => (h instanceof Ctx ? Math.ceil(M.subtreeBytes(h) / 64) + 200 : 0));
def('vm_restore', (M, blob, key) => M.host.restore(M, blob, key === undefined ? null : key), (M, blob) => (typeof blob === 'string' ? (blob.length >> 4) + 200 : 0));
def('disp_set', (M, h, key, bytes) => M.dispSet(h, String(key), bytes));
def('res_bytes', (M, res) => M.host.resourceBytes(res), (M, res) => (copyWeight(res) >> 2));
def('mem_info', (M) => M.memInfo());

// —— 虚拟磁盘 ——
const needDisk = (d) => { if (!(d instanceof Disk)) throw new VMError('需要磁盘对象'); return d; };
def('disk_new', (M, quota) => new Disk(quota));
def('disk_get', (M, d, k) => {
  const v = needDisk(d).map.get(k);
  if (v === undefined) return null;
  if (v instanceof Disk) return v;
  return typeof v === 'object' && v !== null ? M.track(deepCopy(v)) : v;
}, (M, d, k) => { const v = d instanceof Disk ? d.map.get(k) : null; return typeof v === 'string' ? (v.length >> 6) : copyWeight(v); });
def('disk_put', (M, d, k, v) => diskPut(needDisk(d), String(k), v instanceof Disk ? v : deepCopy(v)), (M, d, k, v) => (typeof v === 'string' ? (v.length >> 6) : copyWeight(v)) + 4);
def('disk_del', (M, d, k) => diskDel(needDisk(d), String(k)));
def('disk_has', (M, d, k) => needDisk(d).map.has(k));
def('disk_keys', (M, d, prefix) => {
  const out = [];
  for (const k of needDisk(d).map.keys()) if (!prefix || k.startsWith(prefix)) out.push(k);
  out.sort();
  return M.newarr(out);
}, (M, d) => (d instanceof Disk ? (d.map.size >> 1) : 0));
def('disk_size', (M, d, k) => { const v = needDisk(d).map.get(k); return typeof v === 'string' ? v.length * 2 : (v instanceof Disk ? v.used : 0); });
def('disk_used', (M, d) => needDisk(d).used);
def('disk_quota', (M, d, q) => { needDisk(d); if (typeof q === 'number') d.quota = q; return d.quota; });

def('text_width', (M, s, size, fam) => M.host.textWidth(String(s), size, fam));

def('Number', (M, v) => { const n = Number(v); return Number.isNaN(n) ? null : n; });
def('String', (M, v) => M.str(v));
