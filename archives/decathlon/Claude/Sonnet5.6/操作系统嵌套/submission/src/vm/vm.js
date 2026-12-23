// NovaScript 虚拟机：支持嵌套虚拟化（vm_run）、按指令计费的抢占、内存配额。
import { compileFunction } from './jit.js';
import { BI } from './builtins.js';
import { VMError, Ctx, Disk, FnRef, deepCopy, copyWeight, measureValue, sizeOfString, toVM, hashString } from './values.js';

export { VMError, Ctx, Disk, FnRef };

const MAX_FRAMES = 3000;
const GC_STEP = 4 * 1024 * 1024;

const programCache = new Map(); // hash → program

export function loadProgram(bin) {
  const text = JSON.stringify(bin);
  const hash = hashString(text);
  let p = programCache.get(hash);
  if (p) return p;
  if (!bin || !Array.isArray(bin.F) || !Array.isArray(bin.K)) throw new VMError('程序格式无效');
  p = { hash, bin: JSON.parse(text), funcs: null, fnrefs: [], G: bin.G || 0 };
  p.funcs = p.bin.F.map((f) => compileFunction(f, p.bin.K));
  programCache.set(hash, p);
  return p;
}

export function programByHash(hash) { return programCache.get(hash) || null; }

function makeFrame(prog, fi, ret) {
  const f = prog.funcs[fi];
  const r = new Array(f.size);
  for (let i = 0; i < r.length; i++) r[i] = null;
  return { fi, fn: f.fn, pc: 0, r, ret, paid: 0, need: 0 };
}

export function newContext(prog, args) {
  const c = new Ctx(prog);
  c.G = new Array(prog.G);
  for (let i = 0; i < c.G.length; i++) c.G[i] = null;
  const fr = makeFrame(prog, 0, -1);
  fr.r[0] = args === undefined ? null : args;
  c.frames.push(fr);
  c.since = measureValue(args ?? null, new Set());
  return c;
}

export function measureCtx(c) {
  const seen = new Set();
  let n = 256;
  for (const x of c.G) n += measureValue(x, seen);
  for (const fr of c.frames) {
    n += 64;
    for (const x of fr.r) n += measureValue(x, seen);
  }
  c.own = n;
  c.since = 0;
}

export function subtreeBytes(c) {
  let n = c.own + c.since + c.dispTotal;
  for (const k of c.kids) n += subtreeBytes(k);
  return n;
}

function measureTree(c) {
  if (c.since > 0) measureCtx(c);
  for (const k of c.kids) measureTree(k);
}

export function lineOf(ctx) {
  const fr = ctx.frames[ctx.frames.length - 1];
  if (!fr) return 0;
  const f = ctx.prog.funcs[fr.fi];
  const L = f.lines || [];
  return { func: f.name, line: L[Math.min(fr.pc, L.length - 1)] || 0 };
}

export class Machine {
  constructor(host) {
    this.host = host;
    this.B = Object.create(null);
    for (const [k, v] of BI) this.B[k] = v;
    this.fuel = 0;
    this.used = 0;
    this.G = null;
    this.ctx = null;
    this.levels = [];
    this.head = Infinity;
    this.req = null;
    this.trapInfo = null;
  }

  // —— 由 JIT 代码调用 ——
  pay(fr, cost) {
    const rest = cost - fr.paid;
    if (this.fuel > 0 && rest <= this.fuel) { this.fuel -= rest; fr.paid = 0; fr.need = 0; return true; }
    if (this.fuel > 0) { fr.paid += this.fuel; this.fuel = 0; }
    fr.need = cost;
    return false;
  }

  alloc(n) {
    this.ctx.since += n;
    this.head -= n;
    if (this.head < 0 || this.ctx.since > GC_STEP) this.memCheck();
  }

  memCheck() {
    if (this.ctx.since > GC_STEP) measureCtx(this.ctx);
    let head = Infinity;
    for (const lv of this.levels) {
      const c = lv.ctx;
      if (c.limit === Infinity) continue;
      let s = subtreeBytes(c);
      if (s > c.limit) {
        measureTree(c);
        s = subtreeBytes(c);
        if (s > c.limit) throw new VMError('内存配额不足（需要 ' + Math.ceil(s / 1024) + ' KB，配额 ' + Math.ceil(c.limit / 1024) + ' KB）', 'memory');
        // 重新测量后仍有余量，但避免每次分配都重新测量
      }
      head = Math.min(head, Math.max(c.limit - s, 16 * 1024));
    }
    this.head = head;
  }

  headroom() {
    let head = Infinity;
    for (const lv of this.levels) {
      const c = lv.ctx;
      if (c.limit !== Infinity) head = Math.min(head, c.limit - subtreeBytes(c));
    }
    this.head = head;
  }

  track(v) { this.alloc(measureValue(v, new Set())); return v; }
  trackStr(s) { this.alloc(sizeOfString(s)); this.fuel -= s.length >> 8; return s; }

  str(v) {
    if (typeof v === 'string') return v;
    if (v === null) return 'null';
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (v instanceof FnRef) return '[函数]';
    if (v instanceof Ctx) return '[上下文]';
    if (v instanceof Disk) return '[磁盘]';
    return JSON.stringify(v);
  }

  add(a, b) {
    if (typeof a === 'string' || typeof b === 'string') {
      const sa = typeof a === 'string' ? a : this.str(a);
      const sb = typeof b === 'string' ? b : this.str(b);
      const s = sa + sb;
      if (s.length > 2000000) throw new VMError('字符串过长', 'memory');
      this.fuel -= s.length >> 9;
      this.alloc(16 + 2 * Math.min(sa.length, sb.length));
      return s;
    }
    return a + b;
  }

  newarr(a) { this.alloc(16 + a.length * 8); return a; }

  newobj(kv) {
    const o = Object.create(null);
    for (let i = 0; i < kv.length; i += 2) o[this.str(kv[i])] = kv[i + 1];
    this.alloc(32 + kv.length * 16);
    return o;
  }

  typeofv(v) {
    if (v === null) return 'object';
    if (v instanceof FnRef) return 'function';
    return typeof v;
  }

  fnref(fi) {
    const p = this.ctx.prog;
    return p.fnrefs[fi] || (p.fnrefs[fi] = new FnRef(p.hash, fi));
  }

  getp(o, name) {
    if (o === null) throw new VMError('读取 null 的属性 "' + name + '"');
    if (typeof o === 'object') {
      if (Array.isArray(o)) return name === 'length' ? o.length : null;
      if (o instanceof Ctx || o instanceof Disk || o instanceof FnRef) return null;
      const v = o[name];
      return v === undefined ? null : v;
    }
    if (typeof o === 'string' && name === 'length') return o.length;
    return null;
  }

  setp(o, name, v) {
    if (o !== null && typeof o === 'object' && !(o instanceof Ctx) && !(o instanceof Disk) && !(o instanceof FnRef)) {
      if (Array.isArray(o)) {
        if (name === 'length' && typeof v === 'number' && v >= 0 && v <= o.length) { o.length = v; return; }
        throw new VMError('不能设置数组属性 ' + name);
      }
      if (!(name in o)) this.alloc(32 + name.length * 2);
      o[name] = v;
      return;
    }
    throw new VMError('无法给 ' + this.str(o) + ' 设置属性 "' + name + '"');
  }

  geti(o, k) {
    if (o === null) throw new VMError('对 null 取下标');
    if (Array.isArray(o)) {
      if (typeof k === 'number') return o[k] ?? null;
      return k === 'length' ? o.length : null;
    }
    if (typeof o === 'string') {
      if (typeof k === 'number') return k >= 0 && k < o.length ? o[k] : null;
      return k === 'length' ? o.length : null;
    }
    if (typeof o === 'object') {
      if (o instanceof Ctx || o instanceof Disk || o instanceof FnRef) return null;
      const v = o[typeof k === 'string' ? k : this.str(k)];
      return v === undefined ? null : v;
    }
    return null;
  }

  seti(o, k, v) {
    if (Array.isArray(o)) {
      if (typeof k !== 'number' || k < 0 || k !== Math.floor(k) || k > o.length + 100000) throw new VMError('数组下标无效 ' + this.str(k));
      if (k >= o.length) {
        this.alloc((k - o.length + 1) * 8);
        while (o.length < k) o.push(null);
      }
      o[k] = v;
      return;
    }
    if (o !== null && typeof o === 'object' && !(o instanceof Ctx) && !(o instanceof Disk) && !(o instanceof FnRef)) {
      const key = typeof k === 'string' ? k : this.str(k);
      if (!(key in o)) this.alloc(32 + key.length * 2);
      o[key] = v;
      return;
    }
    throw new VMError('无法对 ' + this.str(o) + ' 赋下标');
  }

  call(fi, r, argStart, n) {
    const ctx = this.ctx;
    if (ctx.frames.length >= MAX_FRAMES) throw new VMError('调用层数过深');
    const f = ctx.prog.funcs[fi];
    const fr = makeFrame(ctx.prog, fi, argStart);
    const m = Math.min(n, f.params);
    for (let i = 0; i < m; i++) fr.r[i] = r[argStart + i];
    ctx.frames.push(fr);
    this.alloc(f.size * 8 + 64);
  }

  callv(r, calleeSlot, n) {
    const fnv = r[calleeSlot];
    if (!(fnv instanceof FnRef) || fnv.prog !== this.ctx.prog.hash) throw new VMError('调用了不是函数的值 ' + this.str(fnv));
    const ctx = this.ctx;
    if (ctx.frames.length >= MAX_FRAMES) throw new VMError('调用层数过深');
    const f = ctx.prog.funcs[fnv.fi];
    const fr = makeFrame(ctx.prog, fnv.fi, calleeSlot);
    const m = Math.min(n, f.params);
    for (let i = 0; i < m; i++) fr.r[i] = r[calleeSlot + 1 + i];
    ctx.frames.push(fr);
    this.alloc(f.size * 8 + 64);
  }

  ret(v) {
    const ctx = this.ctx;
    const fr = ctx.frames.pop();
    if (ctx.frames.length === 0) {
      ctx.status = 'halted';
      ctx.result = v;
      return;
    }
    ctx.frames[ctx.frames.length - 1].r[fr.ret] = v;
  }

  methodCost(o, name, r, slot, n) {
    if (typeof o === 'string') {
      switch (name) {
        case 'split': return o.length >> 2;
        case 'slice': case 'substring': case 'toUpperCase': case 'toLowerCase': case 'trim': return o.length >> 6;
        case 'indexOf': case 'lastIndexOf': case 'includes': case 'replace': return o.length >> 5;
        case 'replaceAll': return o.length >> 3;
        case 'repeat': return ((o.length * (r[slot + 1] || 0)) >> 5);
        default: return 0;
      }
    }
    if (Array.isArray(o)) {
      switch (name) {
        case 'slice': case 'indexOf': case 'lastIndexOf': case 'includes': case 'reverse': case 'shift': case 'unshift': case 'splice': return o.length >> 3;
        case 'concat': return (o.length + n) >> 2;
        case 'join': return o.length;
        case 'sort': return o.length * Math.ceil(Math.log2(o.length + 2));
        default: return 0;
      }
    }
    return 0;
  }

  method(name, r, slot, n) {
    const o = r[slot];
    const a = n > 0 ? r[slot + 1] : undefined;
    const b = n > 1 ? r[slot + 2] : undefined;
    const c = n > 2 ? r[slot + 3] : undefined;
    let res;
    if (typeof o === 'string') {
      switch (name) {
        case 'charCodeAt': res = o.charCodeAt(a ?? 0); if (res !== res) res = null; break;
        case 'charAt': res = o.charAt(a ?? 0); break;
        case 'slice': res = o.slice(a ?? 0, b ?? undefined); break;
        case 'substring': res = o.substring(a ?? 0, b ?? undefined); break;
        case 'indexOf': res = o.indexOf(a, b ?? 0); break;
        case 'lastIndexOf': res = b === undefined ? o.lastIndexOf(a) : o.lastIndexOf(a, b); break;
        case 'split': res = this.track(o.split(a)); break;
        case 'toUpperCase': res = o.toUpperCase(); break;
        case 'toLowerCase': res = o.toLowerCase(); break;
        case 'trim': res = o.trim(); break;
        case 'startsWith': res = o.startsWith(a, b ?? 0); break;
        case 'endsWith': res = o.endsWith(a); break;
        case 'includes': res = o.includes(a); break;
        case 'replace': res = this.trackStr(o.replace(String(a), () => this.str(b))); break;
        case 'replaceAll': res = this.trackStr(o.split(String(a)).join(this.str(b))); break;
        case 'repeat': res = this.trackStr(o.repeat(Math.max(0, Math.min(a, 100000)))); break;
        case 'padStart': res = o.padStart(a, b ?? ' '); break;
        case 'padEnd': res = o.padEnd(a, b ?? ' '); break;
        case 'at': res = o.at(a) ?? null; break;
        case 'toString': res = o; break;
        default: throw new VMError('字符串没有方法 ' + name);
      }
    } else if (Array.isArray(o)) {
      switch (name) {
        case 'push': this.alloc(8 * n); for (let i = 0; i < n; i++) o.push(r[slot + 1 + i]); res = o.length; break;
        case 'pop': res = o.length ? o.pop() : null; break;
        case 'shift': res = o.length ? o.shift() : null; break;
        case 'unshift': this.alloc(8 * n); o.unshift(...r.slice(slot + 1, slot + 1 + n)); res = o.length; break;
        case 'splice': {
          const args = r.slice(slot + 1, slot + 1 + n);
          this.alloc(8 * Math.max(0, n - 2));
          res = this.newarr(args.length === 1 ? o.splice(args[0]) : o.splice(...args));
          break;
        }
        case 'slice': res = this.newarr(o.slice(a ?? 0, b ?? undefined)); break;
        case 'concat': res = this.newarr(o.concat(...r.slice(slot + 1, slot + 1 + n))); break;
        case 'indexOf': res = o.indexOf(a, b ?? 0); break;
        case 'lastIndexOf': res = o.lastIndexOf(a); break;
        case 'includes': res = o.includes(a); break;
        case 'reverse': o.reverse(); res = o; break;
        case 'join': res = this.trackStr(o.map((x) => (x === null ? '' : this.str(x))).join(a ?? ',')); break;
        case 'fill': o.fill(a, b ?? 0, c ?? undefined); res = o; break;
        case 'sort':
          o.sort((x, y) => (typeof x === 'number' && typeof y === 'number') ? x - y : (this.str(x) < this.str(y) ? -1 : this.str(x) > this.str(y) ? 1 : 0));
          res = o;
          break;
        case 'at': res = o.at(a) ?? null; break;
        default: throw new VMError('数组没有方法 ' + name);
      }
    } else if (typeof o === 'number') {
      switch (name) {
        case 'toFixed': res = o.toFixed(a ?? 0); break;
        case 'toString': res = o.toString(a ?? 10); break;
        case 'toPrecision': res = o.toPrecision(a); break;
        default: throw new VMError('数字没有方法 ' + name);
      }
    } else if (o !== null && typeof o === 'object' && o[name] instanceof FnRef) {
      // 映射里保存的函数
      r[slot] = o[name];
      this.callv(r, slot, n);
      return true;
    } else {
      throw new VMError('无法在 ' + this.str(o) + ' 上调用 ' + name);
    }
    r[slot] = res;
    return false;
  }

  trap(r, base, n) {
    const name = String(r[base]);
    const args = [];
    for (let i = 1; i < n; i++) args.push(r[base + i]);
    this.trapInfo = { name, args: deepCopy(args) };
    this.ctx.waitSlot = base;
    this.ctx.waitKind = 'sys';
  }

  vmrun(slot, h, fuel, value) {
    this.req = { h, fuel, value };
    this.ctx.waitSlot = slot;
    this.ctx.waitKind = 'vm';
  }

  vmCreate(bin, args) {
    let prog;
    try { prog = loadProgram(bin); } catch (e) { return null; }
    const c = newContext(prog, deepCopy(args ?? null, null, true));
    c.parent = this.ctx;
    this.ctx.kids.push(c);
    this.head -= c.since;
    if (this.head < 0) this.memCheck();
    return c;
  }

  vmKill(h) {
    if (!(h instanceof Ctx) || h.parent !== this.ctx) return false;
    const i = this.ctx.kids.indexOf(h);
    if (i >= 0) this.ctx.kids.splice(i, 1);
    this.destroy(h);
    return true;
  }

  destroy(c) {
    for (const k of c.kids) this.destroy(k);
    c.kids = [];
    c.status = 'dead';
    c.frames = [];
    c.G = [];
    c.childRun = null;
    c.own = 0; c.since = 0; c.disp = {}; c.dispTotal = 0;
    if (c.node && this.host.release) this.host.release(c);
  }

  vmInfo(h) {
    if (!(h instanceof Ctx)) return null;
    if (h.since > 65536) measureTree(h);
    const fr = h.frames[h.frames.length - 1];
    const o = Object.create(null);
    o.self = h.self;
    o.total = h.self + h.nested;
    o.mem = subtreeBytes(h);
    o.own = h.own + h.since + h.dispTotal;
    o.status = h.status;
    o.pending = fr && fr.need ? fr.need - fr.paid : 0;
    o.display = h.dispTotal;
    return o;
  }

  vmSelf() {
    const c = this.ctx;
    const o = Object.create(null);
    const run = this.sliceStart - this.fuel;
    o.self = c.self + run;
    o.total = c.self + c.nested + run;
    o.mem = subtreeBytes(c);
    o.limit = c.limit === Infinity ? null : c.limit;
    return o;
  }

  memInfo() {
    const o = Object.create(null);
    o.used = subtreeBytes(this.ctx);
    o.limit = this.ctx.limit === Infinity ? null : this.ctx.limit;
    return o;
  }

  dispSet(h, key, bytes) {
    if (!(h instanceof Ctx)) return false;
    const old = h.disp[key] || 0;
    const delta = (bytes || 0) - old;
    if (delta > 0) {
      for (let c = h; c; c = c.parent) {
        if (c.limit !== Infinity && subtreeBytes(c) + delta > c.limit) {
          measureTree(c);
          if (subtreeBytes(c) + delta > c.limit) return false;
        }
      }
    }
    if (bytes > 0) h.disp[key] = bytes; else delete h.disp[key];
    h.dispTotal += delta;
    this.head -= delta;
    return true;
  }

  // —— 执行 ——
  deliver(ctx, value) {
    const fr = ctx.frames[ctx.frames.length - 1];
    if (fr) fr.r[ctx.waitSlot] = value;
    ctx.waitKind = null;
  }

  event(type, used, extra) {
    const o = Object.create(null);
    o.type = type;
    o.used = used;
    if (extra) Object.assign(o, extra);
    return o;
  }

  // 运行上下文至多 fuel 个单位。返回事件对象（给宿主）。
  run(ctx, fuel, value) {
    if (ctx.status !== 'ready') return this.statusEvent(ctx, 0);
    if (ctx.waitKind === 'sys') this.deliver(ctx, value === undefined ? null : deepCopy(value));
    const L = this.levels = [{ ctx, stop: this.used + fuel, start: this.used, prior: 0 }];
    for (;;) {
      let eff = Infinity;
      for (let i = 0; i < L.length; i++) {
        const rem = L[i].stop - this.used;
        if (rem < eff) eff = rem;
      }
      if (eff <= 0) {
        let i = 0;
        while (L[i].stop > this.used) i++;
        for (let j = L.length - 1; j > i; j--) {
          const lv = L[j];
          L[j - 1].ctx.childRun = { ctx: lv.ctx, left: lv.stop - this.used, used: lv.prior + (this.used - lv.start) };
        }
        L.length = i + 1;
        const lv = L.pop();
        const u = lv.prior + (this.used - lv.start);
        if (L.length === 0) return { type: 'preempt', used: this.used - lv.start };
        this.deliver(L[L.length - 1].ctx, this.event('preempt', u));
        continue;
      }
      const top = L[L.length - 1];
      const c = top.ctx;
      if (c.childRun) {
        const cr = c.childRun;
        c.childRun = null;
        if (cr.ctx.status === 'dead') {
          this.deliver(c, this.event('fault', cr.used, { error: '上下文已结束' }));
          continue;
        }
        L.push({ ctx: cr.ctx, stop: this.used + cr.left, start: this.used, prior: cr.used });
        continue;
      }
      if (c.status !== 'ready') {
        L.pop();
        const u = top.prior + (this.used - top.start);
        const ev = this.statusEvent(c, u);
        if (L.length === 0) return ev;
        this.deliver(L[L.length - 1].ctx, ev);
        continue;
      }
      const code = this.exec(c, eff);
      if (code === 3) {
        const u = top.prior + (this.used - top.start);
        L.pop();
        const ev = this.event('syscall', u, { name: this.trapInfo.name, args: this.trapInfo.args });
        this.trapInfo = null;
        if (L.length === 0) return ev;
        this.deliver(L[L.length - 1].ctx, ev);
      } else if (code === 4) {
        const { h, fuel: f, value: v } = this.req;
        this.req = null;
        if (!(h instanceof Ctx) || h.parent !== c) {
          this.deliver(c, this.event('fault', 0, { error: '无效的上下文句柄' }));
          continue;
        }
        if (h.childRun === null && h.waitKind === 'sys') {
          const copied = deepCopy(v ?? null);
          const w = copyWeight(copied);
          this.used += w;
          c.self += w;
          this.deliver(h, copied);
        }
        const grant = Math.max(0, Math.floor(f) || 0);
        if (grant <= 0) {
          this.deliver(c, this.event('preempt', 0));
          continue;
        }
        L.push({ ctx: h, stop: this.used + grant, start: this.used, prior: 0 });
      }
    }
  }

  statusEvent(c, used) {
    if (c.status === 'halted') return this.event('exit', used, { value: deepCopy(c.result) });
    if (c.status === 'fault') return this.event('fault', used, { error: c.error.msg, line: c.error.line, func: c.error.func, kind: c.error.kind });
    return this.event('fault', used, { error: '上下文已结束' });
  }

  exec(c, eff) {
    this.ctx = c;
    this.G = c.G;
    this.fuel = eff;
    this.sliceStart = eff;
    this.headroom();
    let code = 2;
    try {
      while (code === 2) {
        const fr = c.frames[c.frames.length - 1];
        if (!fr) { code = 0; break; }
        code = fr.fn(this, fr);
        if (code === 2 && c.status !== 'ready') break;
      }
    } catch (e) {
      const where = lineOf(c);
      c.status = 'fault';
      c.error = {
        msg: e instanceof VMError ? e.message : (e && e.message ? '运行错误: ' + e.message : String(e)),
        line: where.line, func: where.func,
        kind: e instanceof VMError ? e.kind : 'error',
      };
      code = -1;
    }
    const delta = eff - this.fuel;
    this.used += delta;
    c.self += delta;
    for (let j = 0; j < this.levels.length - 1; j++) this.levels[j].ctx.nested += delta;
    return code;
  }
}
