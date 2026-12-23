// VM 值模型：null / boolean / number / string / 数组 / 映射（无原型对象）
// 以及不透明对象 FnRef、Ctx（虚拟机上下文）、Disk（虚拟磁盘）。

export class VMError extends Error {
  constructor(msg, kind = 'error') { super(msg); this.kind = kind; }
}

export class FnRef {
  constructor(prog, fi) { this.prog = prog; this.fi = fi; }
}

export class Ctx {
  constructor(prog) {
    this.prog = prog;          // 程序（已载入的二进制）
    this.frames = [];          // 调用帧
    this.G = [];               // 全局变量
    this.status = 'ready';     // ready | halted | fault | dead
    this.waitSlot = -1;        // 等待 sys/vm_run 结果的寄存器
    this.waitKind = null;      // 'sys' | 'vm'
    this.childRun = null;      // 嵌套执行中被抢占的子上下文 {ctx, left, used}
    this.kids = [];            // 由本上下文创建且未结束的上下文
    this.parent = null;
    this.self = 0;             // 自身执行的指令单位
    this.nested = 0;           // 后代执行的指令单位
    this.own = 0;              // 堆占用估计（上次测量）
    this.since = 0;            // 上次测量后的分配量
    this.limit = Infinity;     // 内存配额（子树）
    this.disp = {};            // 显示设备资源占用 key → bytes
    this.dispTotal = 0;
    this.node = null;          // 若为子系统内核，指向系统节点
    this.error = null;
    this.result = null;
  }
}

export class Disk {
  constructor(quota) {
    this.map = new Map();
    this.quota = quota;
    this.used = 0;
    this.parent = null;
  }
}

export function sizeOfString(s) { return 16 + s.length * 2; }

// 估计一个值占用的字节数（不进入 Ctx / Disk）。
export function measureValue(v, seen) {
  if (v === null) return 8;
  switch (typeof v) {
    case 'number': case 'boolean': return 8;
    case 'string': return 16 + v.length * 2;
    case 'object': break;
    default: return 8;
  }
  if (v instanceof Ctx || v instanceof Disk || v instanceof FnRef) return 16;
  if (seen.has(v)) return 8;
  seen.add(v);
  let n;
  if (Array.isArray(v)) {
    n = 16 + v.length * 8;
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (typeof x === 'string') n += 16 + x.length * 2;
      else if (typeof x === 'object' && x !== null) n += measureValue(x, seen);
    }
  } else {
    n = 32;
    for (const k in v) {
      const x = v[k];
      n += 24 + k.length * 2;
      if (typeof x === 'string') n += 16 + x.length * 2;
      else if (typeof x === 'object' && x !== null) n += measureValue(x, seen);
    }
  }
  return n;
}

// 快速估计复制成本（节点数 + 字符串长度/8）
export function copyWeight(v, seen) {
  if (v === null || typeof v !== 'object') {
    return typeof v === 'string' ? (v.length >> 6) : 0;
  }
  if (v instanceof Ctx || v instanceof Disk || v instanceof FnRef) return 1;
  if (!seen) seen = new Set();
  if (seen.has(v)) return 0;
  seen.add(v);
  let n = 1;
  if (Array.isArray(v)) {
    n += v.length >> 3;
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (typeof x === 'object' && x !== null) n += copyWeight(x, seen);
      else if (typeof x === 'string') n += x.length >> 6;
    }
  } else {
    for (const k in v) {
      const x = v[k];
      n += 1;
      if (typeof x === 'object' && x !== null) n += copyWeight(x, seen);
      else if (typeof x === 'string') n += x.length >> 6;
    }
  }
  return n;
}

// 深拷贝（保留内部共享与环）。keepDisk 为真时磁盘按引用传递（vm_create 的启动参数）。
export function deepCopy(v, memo, keepDisk) {
  if (v === null || typeof v !== 'object') return v === undefined ? null : v;
  if (v instanceof Disk) return keepDisk ? v : null;
  if (v instanceof Ctx || v instanceof FnRef) return null;
  if (!memo) memo = new Map();
  const hit = memo.get(v);
  if (hit !== undefined) return hit;
  if (Array.isArray(v)) {
    const out = new Array(v.length);
    memo.set(v, out);
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      out[i] = (x === null || typeof x !== 'object') ? (x === undefined ? null : x) : deepCopy(x, memo, keepDisk);
    }
    return out;
  }
  const out = Object.create(null);
  memo.set(v, out);
  for (const k in v) {
    const x = v[k];
    out[k] = (x === null || typeof x !== 'object') ? (x === undefined ? null : x) : deepCopy(x, memo, keepDisk);
  }
  return out;
}

// 宿主对象（JSON.parse 结果等）转换为 VM 值
export function toVM(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object') return v;
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) v[i] = toVM(v[i]);
    return v;
  }
  const out = Object.create(null);
  for (const k in v) out[k] = toVM(v[k]);
  return out;
}

// 字符串哈希（53 位）
export function hashString(s) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
