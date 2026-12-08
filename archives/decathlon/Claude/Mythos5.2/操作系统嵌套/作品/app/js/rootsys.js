/* 根系统运行时：宿主直接实现的根系统（进程表、调度、磁盘、设备），托管第一层子系统内核。
   与 nos/System/kernel.ns 对同一套“设备接口”（dev_*）说话。可在 Node 中无界面运行以便测试。*/
(function (G) {
'use strict';
const NS = G.NS;
const M = (o) => { const m = NS.newMap(); for (const k in o) m[k] = o[k]; return m; };
function toNS(v) {
  if (v === null || v === undefined || typeof v !== 'object') return v === undefined ? null : v;
  if (Array.isArray(v)) return v.map(toNS);
  if (v instanceof NS.Code) return v;
  const m = NS.newMap(); for (const k in v) m[k] = toNS(v[k]); return m;
}
const TICK = 1000 / 60;

// ---------------------------------------------------------------- 磁盘
class Disk {
  constructor(id) { this.id = id; this.files = new Map(); this.used = 0; this.quota = 0; this.files.set('/', { t: 'd', m: 0 }); }
  static norm(p) {
    const parts = String(p).split('/'); const out = [];
    for (const s of parts) { if (s === '' || s === '.') continue; if (s === '..') { out.pop(); continue; } out.push(s); }
    return '/' + out.join('/');
  }
  get(path) { const f = this.files.get(Disk.norm(path)); return f && f.t === 'f' ? f.d : null; }
  stat(path) { const p = Disk.norm(path); const f = this.files.get(p); if (!f) return null; return { t: f.t, s: f.t === 'f' ? f.d.length : 0, m: f.m }; }
  mkdir(path, m) {
    const p = Disk.norm(path); const parts = p.split('/').filter(Boolean); let cur = '';
    for (const s of parts) { cur += '/' + s; if (!this.files.has(cur)) this.files.set(cur, { t: 'd', m: m || 0 }); }
  }
  put(path, data, m) {
    const p = Disk.norm(path); const old = this.files.get(p);
    if (old && old.t === 'd') return false;
    const idx = p.lastIndexOf('/'); if (idx > 0) this.mkdir(p.substring(0, idx), m);
    const oldSize = old ? old.d.length : 0; this.files.set(p, { t: 'f', d: data, m: m || 0 });
    this.used += data.length - oldSize + (old ? 0 : p.length); return true;
  }
  del(path) {
    const p = Disk.norm(path); if (p === '/') return false; const f = this.files.get(p); if (!f) return false;
    const pre = p + '/'; const rm = [p];
    if (f.t === 'd') for (const k of this.files.keys()) if (k.startsWith(pre)) rm.push(k);
    for (const k of rm) { const e = this.files.get(k); if (e.t === 'f') this.used -= e.d.length + k.length; this.files.delete(k); }
    return true;
  }
  list(dir) {
    const p = Disk.norm(dir); const pre = p === '/' ? '/' : p + '/'; const out = [];
    for (const [k, f] of this.files) {
      if (k === p || !k.startsWith(pre)) continue; const rest = k.substring(pre.length); if (rest.indexOf('/') >= 0) continue;
      out.push({ n: rest, t: f.t, s: f.t === 'f' ? f.d.length : 0, m: f.m });
    }
    out.sort((a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : 0)); return out;
  }
  rename(a, b, m) {
    const pa = Disk.norm(a), pb = Disk.norm(b); const f = this.files.get(pa); if (!f || this.files.has(pb) || pb.startsWith(pa + '/')) return false;
    const idx = pb.lastIndexOf('/'); if (idx > 0) this.mkdir(pb.substring(0, idx), m);
    const mv = [[pa, pb]]; if (f.t === 'd') for (const k of this.files.keys()) if (k.startsWith(pa + '/')) mv.push([k, pb + k.substring(pa.length)]);
    for (const [x, y] of mv) { const e = this.files.get(x); this.files.delete(x); this.files.set(y, e); if (e.t === 'f') this.used += y.length - x.length; }
    return true;
  }
  copy(a, b, m) {
    const pa = Disk.norm(a), pb = Disk.norm(b); const f = this.files.get(pa); if (!f) return false; let bytes = 0;
    if (f.t === 'f') { this.put(pb, f.d, m); return f.d.length; }
    if (pb.startsWith(pa + '/') || pb === pa) return false;
    this.mkdir(pb, m);
    for (const [k, e] of Array.from(this.files)) if (k.startsWith(pa + '/')) { const dst = pb + k.substring(pa.length); if (e.t === 'd') this.mkdir(dst, m); else { this.put(dst, e.d, m); bytes += e.d.length; } }
    return bytes;
  }
  toJSON() { const arr = []; for (const [k, f] of this.files) arr.push(f.t === 'f' ? [k, 'f', f.d, f.m] : [k, 'd', 0, f.m]); return { id: this.id, quota: this.quota, files: arr }; }
  static fromJSON(o) { const d = new Disk(o.id); d.quota = o.quota; for (const e of o.files) { if (e[0] === '/') continue; if (e[1] === 'f') { d.files.set(e[0], { t: 'f', d: e[2], m: e[3] }); d.used += e[2].length + e[0].length; } else d.files.set(e[0], { t: 'd', m: e[3] }); } return d; }
}

// ---------------------------------------------------------------- 系统设备（每个系统一份：磁盘、显示存储、巡检信息）
class SysDev {
  constructor(id) { this.id = id; this.parent = null; this.name = ''; this.state = 'starting'; this.extra = {}; this.disk = new Disk(id);
    this.frame = null; this.surfaces = new Map(); this.sver = new Map(); this.frameVer = 0; this.scenes = new Map(); this.meta = {}; this.fver = 0; }
  resetDisplay() { for (const k of this.surfaces.keys()) this.sver.set(k, ++this.fver); this.frame = null; this.frameVer = ++this.fver; this.surfaces = new Map(); this.scenes = new Map(); this.meta = {}; }
  toJSON() {
    const sf = {}; for (const [k, v] of this.surfaces) sf[k] = v;
    const sc = {}; for (const [k, v] of this.scenes) sc[k] = { res: v.res, comps: v.comps, bytes: v.bytes };
    return { id: this.id, parent: this.parent, name: this.name, state: this.state, extra: this.extra, disk: this.disk.toJSON(), frame: this.frame, surfaces: sf, scenes: sc, meta: this.meta };
  }
  static fromJSON(o) {
    const d = new SysDev(o.id); d.parent = o.parent; d.name = o.name; d.state = o.state; d.extra = o.extra || {}; d.disk = Disk.fromJSON(o.disk);
    d.frame = o.frame; d.frameVer = ++d.fver; for (const k in o.surfaces) { d.surfaces.set(k, o.surfaces[k]); d.sver.set(k, ++d.fver); }
    for (const k in o.scenes) d.scenes.set(k, { res: o.scenes[k].res, comps: o.scenes[k].comps || {}, bytes: o.scenes[k].bytes, ver: 1 });
    d.meta = o.meta || {}; d.fver = 1; return d;
  }
}
NS.devs = new Map();
NS.hooks = {};
NS.makeDev = (o) => { // 内核 VM 创建/重启：保留磁盘，清空显示残留
  let d = NS.devs.get(o.id);
  if (!d) { d = new SysDev(o.id); NS.devs.set(o.id, d); } else d.resetDisplay();
  return d;
};
NS.devToJSON = (d) => d.toJSON();
NS.devFromJSON = (o) => { const d = SysDev.fromJSON(o); return d; };
NS.onRestore = (vm) => { // 快照恢复后，把整棵子树的设备登记回注册表
  (function walk(v) { if (v.dev) { const old = NS.devs.get(v.dev.id); if (old) v.dev.fver = Math.max(v.dev.fver, old.fver) + 1; v.dev.frameVer = ++v.dev.fver; for (const k of v.dev.surfaces.keys()) v.dev.sver.set(k, ++v.dev.fver); NS.devs.set(v.dev.id, v.dev); } for (const h in v.kids) walk(v.kids[h]); })(vm);
  if (NS.hooks.restored) NS.hooks.restored(vm);
};
NS.onKill = (vm) => { if (vm.dev && NS.hooks.vmKilled) NS.hooks.vmKilled(vm); };

// ---------------------------------------------------------------- 根系统
const SQ = 12000, UQ = 3000;
class Root {
  constructor(opts) {
    opts = opts || {};
    this.id = 'outer'; this.clock = 0; this.tickn = -1; this.budget = opts.budget || 1000000; this.debt = 0; this.appDebt = 0;
    this.procs = new Map(); this.nextPid = 1; this.kids = new Map(); this.idc = 0; this.rr = 0;
    this.dev = new SysDev('outer'); this.dev.state = 'running'; this.dev.name = '根系统'; NS.devs.set('outer', this.dev);
    this.disk = this.dev.disk; this.disk.quota = 256 * 1024 * 1024; this.names = new Map(); this.dead = [];
    this.lastSpent = 0; this.listeners = {}; this.compiler = null; this.compid = ''; this.kmemq = 134217728; this.kstorq = 33554432;
    this.subs = new Map(); this.projs = new Map(); this.hostEvents = []; this.stepCount = 0; this.sheetHost = null;
    NS.hooks.restored = (vm) => this.afterRestore(vm); NS.hooks.dropped = (id) => this.dropLinks(id);
  }
  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  emit(ev, a, b) { const l = this.listeners[ev]; if (l) for (const f of l) f(a, b); }
  vdate() { return Date.now(); }

  // ---- 编译（在系统内运行 /System/compiler.nsc；缓存 .nsc）
  ensureCompiler() {
    if (this.compiler) return true;
    const t = this.disk.get('/System/compiler.nsc'); if (!t) return false;
    const nl = t.indexOf('\n'); this.compiler = new NS.Code(JSON.parse(t.substring(nl + 1))); this.compid = this.compiler.id; return true;
  }
  compileSource(path, src) { // 同步运行编译器程序，费用计入根系统（欠款）
    if (!this.ensureCompiler()) return { ok: false, err: '没有编译器 /System/compiler.nsc' };
    const vm = new NS.VM(this.compiler, M({ src, path }), { mem: 64 << 20, name: 'nsc' });
    let used = 0;
    for (let guard = 0; guard < 100000; guard++) {
      const r = NS.run(vm, 50000000); used += r.used;
      if (r.st === 'sys') {
        vm.waitRet = false; const nm = vm.pend.name, a = vm.pend.args;
        vm.stack[vm.sp++] = nm === 'readfile' ? (this.disk.get(a[0]) ?? M({ err: 'ENOENT' })) : null; continue;
      }
      this.debt += used;
      if (r.st === 'done') {
        const res = vm.result; if (!res.ok) return { ok: false, err: res.err, used };
        return { ok: true, code: new NS.Code(res.obj), deps: res.deps, used };
      }
      return { ok: false, err: vm.err || r.st, used };
    }
  }
  codeFor(path, forceCompile) { // 返回 {code} 或 {err}
    const src = this.disk.get(path); if (src == null) return { err: '文件不存在: ' + path };
    if (!this.ensureCompiler()) return { err: '缺少编译器' };
    const h = NS.hashStr(src); const cf = this.disk.get(path + 'c');
    if (cf && !forceCompile) {
      const nl = cf.indexOf('\n'); const head = cf.substring(0, nl).split('\t');
      if (head[0] === 'NSC1' && head[1] === h && head[2] === this.compid) {
        let ok = true; const deps = JSON.parse(head[3] || '[]') || [];
        for (const d of deps) { const t = this.disk.get(d[0]); if (t == null || NS.hashStr(t) !== d[1]) ok = false; }
        if (ok) return { code: new NS.Code(JSON.parse(cf.substring(nl + 1))) };
      }
    }
    const r = this.compileSource(path, src); if (!r.ok) return { err: r.err, compile: true };
    const hdr = 'NSC1\t' + h + '\t' + this.compid + '\t' + JSON.stringify(r.deps || []);
    this.disk.put(path + 'c', hdr + '\n' + JSON.stringify(r.code.toJSON()), this.vdate());
    if (path === '/System/compiler.ns') { this.compiler = r.code; this.compid = r.code.id; }
    return { code: r.code, compiled: true, used: r.used };
  }

  // ---- 进程
  mkproc(kind, name, vm, extra) {
    const p = Object.assign({ pid: this.nextPid++, kind, name, vm, state: 'ready', wait: '', wake: null, ret: undefined, hasRet: false, inbox: [], cap: 0, used: 0, tused: 0,
      skip: -1, err: null, out: [], born: this.clock, rec: null, path: '', exitcode: null, parent: 0 }, extra || {});
    this.procs.set(p.pid, p); return p;
  }
  runProgram(path, args, opts) { // 根系统里的自定义程序（编辑器「运行」）
    const r = this.codeFor(path); if (r.err) return { err: r.err };
    const vm = new NS.VM(r.code, toNS(args || {}), { mem: (opts && opts.mem) || (8 << 20), name: path });
    const p = this.mkproc('prog', (opts && opts.name) || path.split('/').pop(), vm, { path }); this.emit('procs'); return { pid: p.pid };
  }
  killProc(pid, why) {
    const p = this.procs.get(pid); if (!p) return false;
    if (p.kind === 'host') return this.closeChild(p.rec.id);
    this.endProc(p, 'err', why || '被结束'); return true;
  }
  endProc(p, st, info) {
    if (p.state === 'done' || p.state === 'err') return;
    p.state = st === 'done' ? 'done' : 'err'; if (st === 'done') p.exitcode = info; else p.err = info;
    if (p.vm) NS.killVM(p.vm); p.vm = null;
    for (const [k, v] of this.names) if (v === p.pid) this.names.delete(k);
    this.procs.delete(p.pid); this.dead.push(p); if (this.dead.length > 16) this.dead.shift();
    this.emit('procs');
  }
  deliver(p, msg) {
    if (p.state === 'wait' && p.wait === 'msg') { p.ret = msg; p.hasRet = true; p.state = 'ready'; p.wait = ''; p.wake = null; return true; }
    if (p.inbox.length >= 4000) return false; p.inbox.push(msg); return true;
  }
  appWork(units) { this.appDebt += units; } // 根系统 JS 应用的计量工作
  setBudget(n) { this.budget = Math.max(1000, n | 0); }

  // ---- 一个逻辑步
  step() {
    this.clock += TICK; this.stepCount++;
    const tn = Math.floor(this.clock / TICK); this.tickn = tn;
    for (const p of this.procs.values()) p.tused = 0;
    for (const r of this.kids.values()) if (r.state === 'running') r.clock += TICK * r.rate;
    for (const p of this.procs.values()) if (p.state === 'wait' && p.wake != null && this.clock >= p.wake) { p.state = 'ready'; p.hasRet = true; p.ret = p.wait === 'msg' ? null : true; p.wait = ''; p.wake = null; }
    let budget = this.budget; const pay = Math.min(budget, this.debt + this.appDebt); budget -= pay;
    if (this.debt >= pay) this.debt -= pay; else { this.appDebt -= (pay - this.debt); this.debt = 0; }
    const start = budget;
    const order = Array.from(this.procs.values());
    const n = order.length; if (n) {
      for (let round = 0; round < 400 && budget > 40; round++) {
        let prog = false;
        for (let i = 0; i < n && budget > 40; i++) {
          const p = order[(this.rr + i) % n]; if (!this.procs.has(p.pid)) continue;
          const used = this.runSlot(p, budget); if (used >= 0) { budget -= used; prog = true; }
        }
        if (!prog) break;
      }
      this.rr++;
    }
    this.lastSpent = start - budget; this.spentPerStep = this.lastSpent;
    return this.lastSpent;
  }
  runSlot(p, budget) { // 返回消耗；-1 表示没有运行
    let rec = p.rec, stepping = false, slice = p.kind === 'host' ? SQ : UQ, cap = p.cap;
    if (p.kind === 'host') {
      cap = rec.grant;
      if (rec.paused) { if (!rec.stepreq) return -1; stepping = true; } else if (p.state !== 'ready') return -1;
    } else if (p.state !== 'ready') return -1;
    if (p.skip === this.tickn && !stepping) return -1;
    if (stepping) { if (!rec.stepstarted) { rec.stepstarted = true; rec.clock += TICK * rec.rate; } slice = cap > 0 ? cap : 200000; }
    else if (cap > 0) { const left = cap - p.tused; if (left <= 0) return -1; slice = Math.min(slice, left); }
    slice = Math.min(slice, budget); if (slice < 1) return -1;
    const vm = p.vm; let total = 0;
    for (let guard = 0; guard < 5000; guard++) {
      if (p.hasRet && vm.waitRet) { vm.waitRet = false; vm.stack[vm.sp++] = p.ret === undefined ? null : p.ret; }
      p.hasRet = false; p.ret = undefined;
      const r = NS.run(vm, slice - total); total += r.used; p.used += r.used; p.tused += r.used;
      if (r.st === 'sys') {
        const v = p.kind === 'host' ? this.devCall(p, vm.pend.name, vm.pend.args) : this.userCall(p, vm.pend.name, vm.pend.args);
        if (v !== WAITV) { if (this.procs.has(p.pid) && p.vm) { p.ret = v; p.hasRet = true; } }
        if (!this.procs.has(p.pid) || !p.vm || (p.state !== 'ready' && !(rec && rec.paused))) break; if (total >= slice - 40) break; continue;
      }
      if (r.st === 'yield') { p.skip = this.tickn; if (stepping) { rec.stepreq = false; rec.stepstarted = false; } }
      else if (r.st === 'done') this.endProc(p, 'done', vm.result);
      else if (r.st === 'err' || r.st === 'oom' || r.st === 'dead') this.procError(p, r.st === 'oom' ? vm.err : vm.err || r.st);
      else if (r.st === 'budget' && stepping) { rec.stepreq = false; rec.stepstarted = false; }
      break;
    }
    return total;
  }
  procError(p, msg) {
    if (p.kind === 'host') { const rec = p.rec; rec.state = 'error'; rec.kerr = msg; rec.pid = 0; rec.proc = null; this.procs.delete(p.pid); p.state = 'err'; p.err = msg; this.dead.push(p); this.regChild(rec); this.emit('procs'); this.emit('systems'); }
    else this.endProc(p, 'err', msg);
  }

  // ---- 用户程序系统调用（根系统里运行的自定义程序）
  userCall(p, name, a) {
    const fp = (x) => Disk.norm(x); const E = (e, m) => M({ err: e, msg: m });
    switch (name) {
      case 'pid': return p.pid;
      case 'sysid': return 'outer';
      case 'now': return this.clock;
      case 'sleep': { const ms = a[0]; if (!(ms > 0)) return true; p.state = 'wait'; p.wait = 'sleep'; p.wake = this.clock + ms; return WAITV; }
      case 'print': p.out.push(NS.tostr(a[0])); if (p.out.length > 80) p.out.shift(); return true;
      case 'send': { const q = typeof a[0] === 'number' ? this.procs.get(a[0]) : this.procs.get(this.names.get(a[0])); if (!q) return E('ESRCH', '目标进程不存在'); if (!NS.isMap(a[1])) return E('EINVAL', '消息必须是映射'); a[1].from = p.pid; return this.deliver(q, a[1]) ? true : E('EFULL', '目标消息队列已满'); }
      case 'recv': { if (p.inbox.length) return p.inbox.shift(); const t = a[0]; if (t === 0) return null; p.state = 'wait'; p.wait = 'msg'; p.wake = t > 0 ? this.clock + t : null; return WAITV; }
      case 'register': this.names.set(String(a[0]), p.pid); return true;
      case 'lookup': return this.names.has(a[0]) ? this.names.get(a[0]) : E('ENOENT');
      case 'spawn': { const r = this.runProgram(fp(a[0]), a[1], { name: a[2] && a[2].name }); return r.err ? E('ESPAWN', r.err) : r.pid; }
      case 'kill': return this.procs.has(a[0]) ? (this.killProc(a[0]), true) : E('ESRCH');
      case 'readfile': { const d = this.disk.get(a[0]); return d == null ? E('ENOENT') : d; }
      case 'writefile': return this.disk.put(a[0], String(a[1]), this.vdate()) ? true : E('EISDIR');
      case 'listdir': { const l = this.disk.list(a[0]); return l.map((e) => M({ name: e.n, type: e.t, size: e.s, mtime: e.m })); }
      case 'mkdir': this.disk.mkdir(a[0]); return true;
      case 'rm': return this.disk.del(a[0]) ? true : E('ENOENT');
      case 'rename': return this.disk.rename(a[0], a[1]) ? true : E('ENOENT');
      case 'copy': return this.disk.copy(a[0], a[1]) !== false ? true : E('ENOENT');
      case 'stat': { const s = this.disk.stat(a[0]); return s ? M({ type: s.t, size: s.s, mtime: s.m }) : E('ENOENT'); }
      default: return E('ENOSYS', '根系统里的程序没有这个系统调用: ' + name);
    }
  }

  // ---- 子系统：创建与管理（与 kernel.ns 中父系统的实现语义一致）
  regChild(rec) {
    const d = this.getDev(rec.id); d.parent = 'outer'; d.name = rec.name; d.state = rec.state; d.extra = { grant: rec.grant, rate: rec.rate, kerr: rec.kerr };
  }
  getDev(id) { let d = NS.devs.get(id); if (!d) { d = new SysDev(id); NS.devs.set(id, d); } return d; }
  treeSave() {
    const arr = []; for (const r of this.kids.values()) arr.push({ id: r.id, name: r.name, grant: r.grant, rate: r.rate, memq: r.memq, storq: r.storq });
    this.disk.put('/System/tree.json', JSON.stringify(arr), this.vdate());
  }
  newChild(name) {
    const id = 'inner-' + (++this.idc);
    const rec = { id, name: name || ('子系统 ' + id), state: 'starting', grant: 600000, rate: 1, clock: 0, inbox: [], memq: this.kmemq, storq: this.kstorq, kerr: null, pid: 0, proc: null, paused: false, stepreq: false, snaps: 0 };
    this.kids.set(id, rec);
    this.disk.mkdir('/System/Kernels'); this.disk.put('/System/Kernels/' + id + '.kernel.ns', this.disk.get('/System/kernel.ns'), this.vdate());
    const dev = this.getDev(id); dev.parent = 'outer'; dev.disk.quota = rec.storq;
    this.cloneImage(this.disk, dev.disk); dev.disk.mkdir('/Documents');
    this.treeSave(); this.regChild(rec); this.startChild(rec); this.emit('systems'); return rec;
  }
  cloneImage(src, dst, roots) {
    let bytes = 0; for (const r of (roots || ['/System', '/Apps', '/Lib', '/Programs', '/Demo'])) {
      const st = src.stat(r); if (!st) continue; dst.mkdir(r, 0);
      for (const [k, f] of src.files) if (k === r || k.startsWith(r + '/')) { if (f.t === 'd') dst.mkdir(k, 0); else { dst.put(k, f.d, 0); bytes += f.d.length; } }
    }
    return bytes;
  }
  startChild(rec) {
    rec.state = 'starting'; rec.kerr = null; this.regChild(rec); this.emit('systems');
    const kp = '/System/Kernels/' + rec.id + '.kernel.ns';
    const r = this.codeFor(kp); if (r.err) { rec.state = 'error'; rec.kerr = '内核编译失败: ' + r.err; this.regChild(rec); this.emit('systems'); return; }
    const vm = new NS.VM(r.code, M({ id: rec.id, name: rec.name, depth: 1, memq: rec.memq, storq: rec.storq, parent: 'outer' }), { mem: rec.memq, name: '内核 ' + rec.id });
    vm.dev = NS.makeDev({ id: rec.id }); vm.dev.parent = 'outer';
    const p = this.mkproc('host', '内核 ' + rec.id + ' · ' + rec.name, vm, { rec, path: kp });
    rec.pid = p.pid; rec.proc = p; rec.state = rec.paused ? 'paused' : 'running'; rec.stepstarted = false; this.regChild(rec); this.emit('procs'); this.emit('systems');
  }
  loadTree() {
    const t = this.disk.get('/System/tree.json'); if (!t) return;
    for (const r of JSON.parse(t)) {
      const rec = { id: r.id, name: r.name, state: 'starting', grant: r.grant, rate: r.rate, clock: 0, inbox: [], memq: r.memq, storq: r.storq, kerr: null, pid: 0, proc: null, paused: false, stepreq: false, snaps: 0 };
      this.kids.set(r.id, rec); const n = parseInt(r.id.split('-')[1], 10); if (n > this.idc) this.idc = n; this.startChild(rec);
    }
  }
  closeChild(id) {
    const rec = this.kids.get(id); if (!rec) return false;
    if (rec.proc) { const p = rec.proc; this.procs.delete(p.pid); if (p.vm) NS.killVM(p.vm); p.vm = null; }
    this.kids.delete(id); this.dropSubtree(id); this.treeSave(); this.disk.del('/System/Kernels/' + id + '.kernel.ns'); this.disk.del('/System/Kernels/' + id + '.kernel.nsc');
    this.emit('procs'); this.emit('systems'); return true;
  }
  subtree(id) { const out = [id]; for (let i = 0; i < out.length; i++) for (const d of NS.devs.values()) if (d.parent === out[i] && !out.includes(d.id)) out.push(d.id); return out; }
  dropSubtree(id) {
    for (const x of this.subtree(id)) { NS.devs.delete(x); this.dropLinks(x); }
  }
  dropSubs(sysid) { for (const [k, s] of this.subs) if (s.sys === sysid) { this.subs.delete(k); } }
  dropProjs(sysid) { for (const [k, p] of Array.from(this.projs)) if (p.src === sysid || p.target === sysid) { this.projs.delete(k); if (p.src === sysid) this.notifyProj('close', p); } this.emit('projections'); }
  dropLinks(sysid) { this.dropSubs(sysid); this.dropProjs(sysid); }
  notifyProj(op, o) { if (o.target === 'outer') this.emit('proj_' + op, o); else this.sendTo(o.target, 'wm', { t: 'proj_' + op, o: { src: o.src, srcwin: o.srcwin, srcpid: o.srcpid, target: o.target, title: o.title, appid: o.appid, sid: o.sid, w: o.w, h: o.h } }); }
  sysFrozen(id) { const d = NS.devs.get(id); if (!d) return { frozen: true, state: 'closed', by: id }; let cur = d; while (cur) { if (cur.state === 'paused' || cur.state === 'error' || cur.state === 'closed') return { frozen: true, state: d.state, by: cur.id }; cur = cur.parent ? NS.devs.get(cur.parent) : null; } return { frozen: false, state: d.state }; }
  ancestorsOf(id) { const out = []; let cur = NS.devs.get(id); while (cur && cur.parent) { out.push(cur.parent); cur = NS.devs.get(cur.parent); } return out; }
  reopenSnapshot(path) { // 实例已不存在（例如作品重启后导入的快照）：按快照里的原编号重新建立整棵子树；编号被占用则分叉
    const s = this.readSnap(path); if (s.err) return s; if (s.head.ids.some((x) => NS.devs.has(x))) return this.forkChild(path);
    const m = /inner-(\d+)/.exec(s.head.id); const rec = { id: s.head.id, name: s.head.name, state: 'running', grant: s.head.grant, rate: s.head.rate, clock: s.head.clock, inbox: [], memq: s.head.memq, storq: s.head.storq, kerr: null, pid: 0, proc: null, paused: false, stepreq: false, snaps: 0 }; this.kids.set(rec.id, rec);
    for (const x of s.head.ids) { const n = parseInt(x.split('-')[1], 10); if (n > this.idc) this.idc = n; }
    const ks = this.disk.get('/System/Kernels/' + s.head.id + '.kernel.ns') || this.disk.get('/System/kernel.ns'); this.disk.put('/System/Kernels/' + rec.id + '.kernel.ns', ks, this.vdate());
    const vm = NS.deserializeVM(JSON.parse(s.body)); NS.onRestore(vm); const p = this.mkproc('host', '内核 ' + rec.id + ' · ' + rec.name, vm, { rec, path: '/System/Kernels/' + rec.id + '.kernel.ns' }); rec.pid = p.pid; rec.proc = p;
    const d = this.getDev(rec.id); d.parent = 'outer'; this.regChild(rec); rec.inbox.push(toNS({ path: [], to: 'kernel', msg: { t: 'restored', from: 0 } })); this.treeSave(); this.emit('procs'); this.emit('systems'); return rec.id;
  }
  ctl(id, op, arg) {
    if (op === 'restore' && !this.kids.has(id)) return this.reopenSnapshot(arg);
    const rec = this.kids.get(id); if (!rec) return { err: '没有这个直属子系统' };
    switch (op) {
      case 'pause': rec.paused = true; if (rec.state === 'running') rec.state = 'paused'; this.regChild(rec); this.emit('systems'); return true;
      case 'resume': rec.paused = false; if (rec.state === 'paused') rec.state = 'running'; this.regChild(rec); this.emit('systems'); return true;
      case 'step': if (rec.paused && rec.proc) { rec.stepreq = true; return true; } return { err: '只有暂停的子系统才能单步' };
      case 'rate': rec.rate = Math.min(16, Math.max(0.05, +arg || 1)); this.treeSave(); this.regChild(rec); this.emit('systems'); return rec.rate;
      case 'grant': rec.grant = Math.max(0, Math.floor(+arg || 0)); this.treeSave(); this.regChild(rec); this.emit('systems'); return rec.grant;
      case 'memq': rec.memq = Math.max(65536, +arg | 0); this.treeSave(); this.emit('systems'); return rec.memq;
      case 'storq': rec.storq = Math.max(16384, +arg | 0); this.getDev(id).disk.quota = rec.storq; this.treeSave(); this.emit('systems'); return rec.storq;
      case 'rename': rec.name = String(arg); this.treeSave(); this.regChild(rec); this.emit('systems'); return true;
      case 'restart': return this.restartChild(rec);
      case 'close': return this.closeChild(id);
      case 'snapshot': return this.snapshotChild(rec);
      case 'restore': return this.restoreChild(rec, arg);
      case 'fork': return this.forkChild(arg);
    }
    return { err: '未知操作 ' + op };
  }
  restartChild(rec) {
    if (rec.proc) { const p = rec.proc; this.procs.delete(p.pid); if (p.vm) NS.killVM(p.vm); p.vm = null; rec.proc = null; rec.pid = 0; }
    for (const x of this.subtree(rec.id)) this.dropLinks(x); for (const x of this.subtree(rec.id)) { const d = NS.devs.get(x); if (d && x !== rec.id) d.resetDisplay(); }
    rec.clock = 0; rec.inbox = []; rec.stepreq = false; this.startChild(rec); return true;
  }
  resetSubtreeLinks(id) { for (const x of this.subtree(id)) this.dropSubs(x); }
  snapshotChild(rec) {
    if (!rec.proc || !rec.proc.vm) return { err: '子系统没有运行的内核，无法快照' };
    const pp = rec.proc; if (pp.vm.waitRet) { pp.vm.waitRet = false; pp.vm.stack[pp.vm.sp++] = pp.hasRet && pp.ret !== undefined ? pp.ret : null; } pp.hasRet = false; pp.ret = undefined;
    const body = NS.serializeVM(rec.proc.vm); const ids = this.subtree(rec.id);
    const head = JSON.stringify({ v: 1, id: rec.id, name: rec.name, grant: rec.grant, rate: rec.rate, clock: rec.clock, memq: rec.memq, storq: rec.storq, ids, paused: !!rec.paused, t: this.clock });
    const fname = '/Snapshots/' + rec.id + '-' + Math.floor(this.clock) + '.snap'; this.disk.mkdir('/Snapshots');
    this.disk.put(fname, head + '\n' + body, this.vdate()); this.appDebt += Math.floor(body.length / 24); rec.snaps++; return fname;
  }
  readSnap(path) { const f = this.disk.get(path); if (f == null) return { err: '快照文件不存在' }; const nl = f.indexOf('\n'); try { return { head: JSON.parse(f.substring(0, nl)), body: f.substring(nl + 1) }; } catch (e) { return { err: '快照格式无效' }; } }
  restoreChild(rec, path) {
    const s = this.readSnap(path); if (s.err) return s; if (s.head.id !== rec.id) return { err: '这份快照属于 ' + s.head.id + '，请用「分叉」启动新的子系统' };
    if (!rec.proc || !rec.proc.vm) return { err: '子系统内核未运行，请先重启' };
    this.resetSubtreeLinks(rec.id);
    const oldIds = this.subtree(rec.id); const vm = NS.deserializeVM(JSON.parse(s.body)); NS.killVM(rec.proc.vm); rec.proc.vm = vm; NS.onRestore(vm);
    const nw = new Set(); (function w(v) { if (v.dev) nw.add(v.dev.id); for (const h in v.kids) w(v.kids[h]); })(vm); for (const id of oldIds) if (!nw.has(id)) { NS.devs.delete(id); this.dropLinks(id); }
    rec.proc.hasRet = false; rec.proc.skip = -1; rec.clock = s.head.clock; rec.grant = s.head.grant; rec.rate = s.head.rate; rec.inbox = [];
    rec.inbox.push(toNS({ path: [], to: 'kernel', msg: { t: 'restored', from: 0 } })); this.appDebt += Math.floor(s.body.length / 24);
    this.treeSave(); this.regChild(rec); this.emit('systems'); return true;
  }
  forkChild(path) {
    const s = this.readSnap(path); if (s.err) return s; const remap = {};
    for (const id of s.head.ids) remap[id] = 'inner-' + (++this.idc);
    const nid = remap[s.head.id];
    const rec = { id: nid, name: s.head.name + '（分叉）', state: 'running', grant: s.head.grant, rate: s.head.rate, clock: s.head.clock, inbox: [], memq: s.head.memq, storq: s.head.storq, kerr: null, pid: 0, proc: null, paused: false, stepreq: false, snaps: 0 };
    this.kids.set(nid, rec);
    const ks = this.disk.get('/System/Kernels/' + s.head.id + '.kernel.ns') || this.disk.get('/System/kernel.ns'); this.disk.put('/System/Kernels/' + nid + '.kernel.ns', ks, this.vdate());
    const vm = NS.deserializeVM(JSON.parse(NS.remapIds(s.body, remap))); NS.onRestore(vm);
    const p = this.mkproc('host', '内核 ' + nid + ' · ' + rec.name, vm, { rec, path: '/System/Kernels/' + nid + '.kernel.ns' }); rec.pid = p.pid; rec.proc = p;
    const d = this.getDev(nid); d.parent = 'outer'; this.regChild(rec); rec.inbox.push(toNS({ path: [], to: 'kernel', msg: { t: 'restored', from: 0 } }));
    this.appDebt += Math.floor(s.body.length / 24); this.treeSave(); this.emit('procs'); this.emit('systems'); return nid;
  }
  afterRestore(vm) { this.emit('restored'); }

  // ---- 事件：向某个后代系统里的进程/服务投递消息（按系统树逐层向下转发）
  chain(id) { const out = []; let cur = id; while (cur && cur !== 'outer') { out.unshift(cur); const d = NS.devs.get(cur); if (!d) return null; cur = d.parent; } return cur === 'outer' ? out : null; }
  sendTo(sysid, to, msg) {
    const ch = this.chain(sysid); if (!ch || !ch.length) return false;
    const rec = this.kids.get(ch[0]); if (!rec) return false;
    if (rec.inbox.length > 6000) return false;
    rec.inbox.push(toNS({ path: ch.slice(1), to, msg }));
    return true;
  }
  pushInput(sysid, to, msg, coalesce) {
    const ch = this.chain(sysid); if (!ch || !ch.length) return false; const rec = this.kids.get(ch[0]); if (!rec) return false;
    if (coalesce && rec.inbox.length) { const last = rec.inbox[rec.inbox.length - 1]; if (last.coal === coalesce && last.to === to) { last.msg = toNS(msg); return true; } }
    const e = toNS({ path: ch.slice(1), to, msg }); if (coalesce) e.coal = coalesce; rec.inbox.push(e); return true;
  }

  // ---- 设备调用（来自第一层内核；更深层的请求由各层内核转发到这里）
  diskOp(sysid, op, a) {
    const dev = this.getDev(sysid); const dk = dev.disk;
    switch (op) {
      case 'get': return dk.get(a[0]);
      case 'stat': { const s = dk.stat(a[0]); return s ? M({ t: s.t, s: s.s, m: s.m }) : null; }
      case 'list': return dk.list(a[0]).map((e) => M({ n: e.n, t: e.t, s: e.s, m: e.m }));
      case 'mkdir': dk.mkdir(a[0], a[1]); return true;
      case 'put': {
        const old = dk.get(a[0]); const delta = a[1].length - (old ? old.length : -a[0].length);
        if (!this.quotaOk(sysid, delta)) return M({ err: 'ENOSPC', msg: '存储配额不足（' + sysid + '）' });
        return dk.put(a[0], a[1], a[2]) ? true : M({ err: 'EISDIR' });
      }
      case 'del': return dk.del(a[0]);
      case 'rename': return dk.rename(a[0], a[1], a[2]);
      case 'copy': { const f = dk.stat(a[0]); const sz = f ? (f.t === 'f' ? f.s : this.dirBytes(dk, a[0])) : 0; if (!this.quotaOk(sysid, sz)) return M({ err: 'ENOSPC', msg: '存储配额不足' }); return dk.copy(a[0], a[1], a[2]); }
      case 'usage': return M({ used: dk.used, quota: dk.quota, sub: this.subUsed(sysid) });
      case 'quota': { const t = this.getDev(a[0]); t.disk.quota = a[1] | 0; return true; }
      case 'clone': { const dst = this.getDev(a[0]); dst.parent = sysid; const bytes = this.cloneImage(dk, dst.disk, a[1]); return M({ bytes }); }
    }
    return M({ err: 'EINVAL' });
  }
  dirBytes(dk, p) { let n = 0; for (const [k, f] of dk.files) if (k.startsWith(p + '/') && f.t === 'f') n += f.d.length; return n; }
  subUsed(id) { let n = 0; for (const x of this.subtree(id)) { const d = NS.devs.get(x); if (d) n += d.disk.used; } return n; }
  quotaOk(id, delta) {
    if (delta <= 0) return true;
    let cur = id; for (let g = 0; g < 16 && cur && cur !== 'outer'; g++) {
      const d = NS.devs.get(cur); if (!d) break; if (d.disk.quota && this.subUsed(cur) + delta > d.disk.quota) return false; cur = d.parent;
    }
    return true;
  }
  devCall(p, name, a) {
    const dv = (id) => this.getDev(id);
    switch (name) {
      case 'dev_clock': { const r = this.kids.get(a[0]) || p.rec; return M({ t: r.clock, grant: r.grant, rate: r.rate, used: p.vm.used, paused: !!r.paused }); }
      case 'dev_poll': { const r = this.kids.get(a[0]) || p.rec; const e = r.inbox; r.inbox = []; for (const x of e) delete x.coal; return e; }
      case 'dev_newid': return 'inner-' + (++this.idc);
      case 'dev_sysreg': { const d = dv(a[0]); d.parent = a[1]; d.name = a[2]; d.state = a[3]; d.extra = a[4] || {}; this.emit('systems'); return true; }
      case 'dev_sysdrop': this.dropSubtree(a[0]); this.emit('systems'); return true;
      case 'dev_subtree': return this.subtree(a[0]);
      case 'dev_path': { const ch = this.chain(a[1]); if (!ch) return null; const i = ch.indexOf(a[0]); return i < 0 ? null : ch.slice(i + 1); }
      case 'dev_disk': return this.diskOp(a[0], a[1], a.slice(2));
      case 'dev_present': { const d = dv(a[0]); d.surfaces.set(a[1], a[2]); d.sver.set(a[1], ++d.fver); return true; }
      case 'dev_frame': { const d = dv(a[0]); d.frame = a[1]; d.frameVer = ++d.fver; return true; }
      case 'dev_drop': { const d = dv(a[0]); for (const k of Array.from(d.surfaces.keys())) if (a[1] === '' || k === a[1] || k.startsWith(a[1] + '.')) { d.surfaces.delete(k); d.sver.set(k, ++d.fver); } return true; }
      case 'dev_reset': for (const x of this.subtree(a[0])) { const d = NS.devs.get(x); if (d) d.resetDisplay(); } for (const x of this.subtree(a[0])) this.dropLinks(x); return true;
      case 'dev_restored': if (a[1]) { for (const x of this.subtree(a[0])) this.dropLinks(x); } else this.resetSubtreeLinks(a[0]); return true;
      case 'dev_scene': return NS.hooks.scene ? NS.hooks.scene(this, a) : M({ err: 'ENODEV' });
      case 'dev_meta': { const d = dv(a[0]); const k = a[1]; d.meta[k] = d.meta[k] || {}; if (a[3] == null) delete d.meta[k][a[2]]; else d.meta[k][a[2]] = a[3]; return true; }
      case 'dev_getmeta': { const d = NS.devs.get(a[0]); const m = d && d.meta[a[1]] && d.meta[a[1]][a[2]]; return m ? NS.copyVal(m)[0] : null; }
      case 'dev_anc': { const out = []; let cur = NS.devs.get(a[0]); while (cur && cur.parent) { out.push(cur.parent); cur = NS.devs.get(cur.parent); } return out; }
      case 'dev_sysstate': { const d = NS.devs.get(a[0]); if (!d) return M({ state: 'closed', frozen: true }); let cur = d; while (cur) { if (cur.state === 'paused' || cur.state === 'error' || cur.state === 'closed') return M({ state: d.state, frozen: true, by: cur.id }); cur = cur.parent ? NS.devs.get(cur.parent) : null; } return M({ state: d.state, frozen: false }); }
      case 'dev_filedrag': return NS.hooks.filedrag ? NS.hooks.filedrag(this, a) : M({ err: 'ENODEV' });
      case 'dev_sheet': return this.sheetCall(a);
      case 'dev_proj': return this.projCall(a);
      case 'dev_hostfile': return NS.hooks.hostfile ? NS.hooks.hostfile(a) : M({ err: 'ENODEV' });
    }
    return M({ err: 'ENOSYS', msg: '设备不支持 ' + name });
  }
  dropScenesOf(d, sidPrefix) { if (!d.scenes.size) return; /* 场景随显示面一起保留，直到显式卸载或系统关闭 */ }
  sheetCall(a) { return this.sheetHost ? this.sheetHost(a) : M({ err: 'ENODEV', msg: '没有工作簿服务' }); }
  projCall(a) { // a = [srcsys, op, o]
    const op = a[1], o = a[2]; const key = o.src + '|' + o.srcwin;
    if (op === 'open') {
      if (!this.ancestorsOf(o.src).includes(o.target)) return M({ err: 'EINVAL', msg: '投送目标必须是源窗口所在系统的祖先桌面' });
      const ex = this.projs.get(key); if (ex && ex.target !== o.target) { this.projs.delete(key); this.notifyProj('close', ex); }
      this.projs.set(key, JSON.parse(JSON.stringify(o))); this.notifyProj('open', o); this.emit('projections'); return true;
    }
    if (op === 'close') { const ex = this.projs.get(key); if (ex) { this.projs.delete(key); this.notifyProj('close', ex); this.emit('projections'); } return true; }
    if (op === 'sync') { const ex = this.projs.get(key); if (!o.target) { if (ex) { this.projs.delete(key); this.notifyProj('close', ex); } } else if (!ex) { return this.projCall([a[0], 'open', o]); } return true; }
    return M({ err: 'EINVAL' });
  }

  // ---- 巡检信息
  listProcs() {
    const out = [];
    for (const p of this.procs.values()) out.push({ pid: p.pid, name: p.name, kind: p.kind, state: p.state === 'wait' ? 'wait:' + p.wait : p.state, used: p.used, tused: p.tused, cap: p.kind === 'host' ? p.rec.grant : p.cap, err: p.err,
      mem: p.vm ? NS.vmTotalMem(p.vm) : 0, rem: p.vm && p.vm.work ? Math.max(0, p.vm.work.total - p.vm.work.paid) : 0, sys: p.rec ? p.rec.id : null, st2: p.rec ? p.rec.state : null, path: p.path, qlen: p.inbox.length, out: p.out });
    for (const p of this.dead) out.push({ pid: p.pid, name: p.name, kind: p.kind, state: p.state, used: p.used, tused: 0, cap: 0, err: p.err, mem: 0, rem: 0, sys: null, path: p.path, qlen: 0, dead: true, out: p.out });
    return out;
  }
  kernelStats() { let hosted = 0; for (const p of this.procs.values()) if (p.kind === 'host') hosted += p.used; return { budget: this.budget, spent: this.lastSpent, hosted }; }
}
const WAITV = { wait: true };
G.NOSRoot = { Root, Disk, SysDev, M, toNS, TICK };
if (typeof module !== 'undefined' && module.exports) module.exports = G.NOSRoot;
})(typeof globalThis !== 'undefined' ? globalThis : window);
