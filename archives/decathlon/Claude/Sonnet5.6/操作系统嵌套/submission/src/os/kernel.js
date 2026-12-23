// 根系统内核（宿主实现）：进程与调度、预算、定时与消息、程序编译与载入、
// 直属子系统承载（与子系统内核 kernel.ns 同一套协议）、快照恢复分叉。
import { Machine, newContext, loadProgram, subtreeBytes } from '../vm/vm.js';
import { Disk, deepCopy, toVM, hashString, copyWeight } from '../vm/values.js';
import { serializeGraph, deserializeGraph } from '../vm/serialize.js';
import { diskPut, diskDel } from '../vm/disk.js';
import { baseName, parentPath } from './fs.js';

export const STEP_MS = 1000 / 30;
const SLICE = 8000;
const CHILD_SLICE = 30000;
const LOG_LIMIT = 200;

export const DEFAULT_CONFIG = {
  budget: 1500000,
  memory: 320 * 1024 * 1024,
  storage: 512 * 1024 * 1024,
  procMem: 32 * 1024 * 1024,
  childCap: 640000,
  childMem: 128 * 1024 * 1024,
  childDisk: 64 * 1024 * 1024,
};

const vmObj = (o) => Object.assign(Object.create(null), o);

export class Kernel {
  constructor(os) {
    this.os = os;
    this.config = { ...DEFAULT_CONFIG };
    this.machine = new Machine(this.hooks());
    this.reset();
  }

  reset() {
    this.procs = new Map();
    this.nextPid = 1;
    this.cursor = 0;
    const d = new Date();
    this.now = d.getTime() - d.getTimezoneOffset() * 60000;
    this.step = 0;
    this.nextKey = 1;
    this.compileJobs = new Map();
    this.ccBin = null;
    this.ccHash = '';
    this.sensors = new Map();
    this.controls = new Map();
    this.stepUsed = 0;
    this.kernelWork = 0;
    this.kernelLast = 0;
  }

  get fs() { return this.os.fs; }
  get nodes() { return this.os.nodes; }

  // ———————————— VM 宿主钩子 ————————————
  hooks() {
    return {
      textWidth: (s, size, fam) => this.os.display.textWidth(s, size, fam),
      bind: (M, h, key) => {
        const cur = this.currentNode(M);
        const node = this.nodes.child(cur, key);
        h.node = node;
        const o = vmObj({ id: node.id });
        return o;
      },
      release: () => {},
      resourceBytes: (res) => this.os.display.resourceBytes(res),
      capture: (M, h, meta) => this.capture(h, meta),
      restore: (M, blob, key) => this.restoreInto(M, blob, key),
    };
  }

  currentNode(M) {
    for (let i = M.levels.length - 1; i >= 0; i--) if (M.levels[i].ctx.node) return M.levels[i].ctx.node;
    return this.nodes.root;
  }

  capture(h, meta) {
    const node = h.node;
    const graph = serializeGraph(vmObj({ ctx: h, meta }));
    return JSON.stringify({ format: 'nos-snapshot-1', tree: node ? this.nodes.saveTree(node) : null, graph });
  }

  restoreInto(M, blob, key) {
    let data;
    try { data = JSON.parse(blob); } catch { return vmObj({ err: '快照文件已损坏' }); }
    if (!data || data.format !== 'nos-snapshot-1') return vmObj({ err: '不是系统快照文件' });
    let g;
    try { g = deserializeGraph(data.graph); } catch (e) { return vmObj({ err: '快照无法载入: ' + e.message }); }
    const ctx = g.value.ctx;
    const meta = g.value.meta;
    const parent = M ? this.currentNode(M) : this.nodes.root;
    const node = this.nodes.child(parent, key);
    const keyOf = new Map(g.contexts.map((c) => [c.ctx, c.nodeKey]));
    const bind = (c, at) => {
      for (const k of c.kids) {
        const nk = keyOf.get(k);
        const nn = nk !== undefined ? this.nodes.child(at, nk) : at;
        if (nk !== undefined) k.node = nn;
        bind(k, nn);
      }
    };
    ctx.node = node;
    bind(ctx, node);
    if (data.tree) this.nodes.loadTree(node, data.tree);
    if (M) {
      ctx.parent = M.ctx;
      M.ctx.kids.push(ctx);
      M.headroom();
    } else {
      ctx.parent = null;
    }
    this.os.display.invalidate();
    return vmObj({ ctx, meta, err: null });
  }

  // ———————————— 进程 ————————————
  newProc(opts) {
    const pid = this.nextPid++;
    const p = {
      pid, name: opts.name || '进程', kind: opts.kind || 'app', state: opts.state || 'ready', path: opts.path || '',
      ctx: null, resume: null, wake: 0, mailbox: [], quota: 0, used: 0, last: 0, total: 0,
      mem: this.config.procMem, error: null, out: [], args: opts.args ?? null, prev: null, progress: null,
      watchers: [], jobs: [], parent: opts.parent || 0, appId: opts.appId || null, winId: opts.winId || null,
      started: this.now,
    };
    this.procs.set(pid, p);
    this.changed();
    return p;
  }

  procOf(pid) {
    const p = this.procs.get(pid);
    return !p || p.state === 'exited' || p.state === 'error' ? null : p;
  }

  changed() { this.os.bus.emit('procs'); }

  // 根应用的工作按预算分步完成：付费完成后提交结果
  job(proc, cost, fn, label) {
    if (!proc || proc.state === 'exited') { fn(); return; }
    proc.jobs.push({ left: Math.max(1, Math.round(cost)), total: Math.max(1, Math.round(cost)), fn, label });
  }

  // ———————————— 编译与载入 ————————————
  loadCompiler() {
    const text = this.fs.read('/System/bin/compiler.nsb');
    if (!text) throw new Error('缺少编译器');
    this.ccHash = hashString(text);
    this.ccBin = toVM(JSON.parse(text));
  }

  collectSources(path, seen, read) {
    if (seen.has(path)) return '';
    seen.add(path);
    const src = read(path);
    if (src === null) return '?' + path;
    let all = src;
    let i = src.indexOf('import "');
    while (i >= 0) {
      if (i === 0 || src.charCodeAt(i - 1) === 10) {
        const j = src.indexOf('"', i + 8);
        all += this.collectSources(src.slice(i + 8, j), seen, read);
      }
      i = src.indexOf('import "', i + 8);
    }
    return all;
  }

  cacheKey(path, read = (p) => this.fs.read(p), ccHash = this.ccHash) {
    const all = this.collectSources(path, new Set(), read);
    return '/System/bin/' + baseName(path).replace('.ns', '') + '.' + hashString(ccHash + '|' + path + '|' + all) + '.nsb';
  }

  startProgram(path, args, opts = {}) {
    if (this.fs.read(path) === null) return vmObj({ err: '找不到程序 ' + path });
    const p = this.newProc({ name: opts.name || baseName(path).replace('.ns', ''), kind: opts.kind || 'program', path, args, parent: opts.parent, state: 'compiling' });
    p.quota = opts.quota || 0;
    this.loadBinary(p, path);
    return p.pid;
  }

  loadBinary(p, path) {
    const key = this.cacheKey(path);
    const text = this.fs.read(key);
    if (text !== null) { this.instantiate(p, toVM(JSON.parse(text))); return; }
    p.state = 'compiling';
    let job = this.compileJobs.get(key);
    if (job) { job.waiters.push(p.pid); return; }
    job = { waiters: [p.pid], key };
    this.compileJobs.set(key, job);
    const cp = this.newProc({ name: '编译器(' + baseName(path) + ')', kind: 'compiler', path: '/System/compiler.ns', parent: p.pid });
    cp.args = vmObj({ path });
    cp.job = key;
    this.instantiate(cp, this.ccBin);
  }

  instantiate(p, bin) {
    if (p.kind === 'system') { this.bootChild(p, bin); return; }
    let prog;
    try { prog = loadProgram(bin); } catch (e) { p.state = 'error'; p.error = '程序无法载入: ' + e.message; return; }
    p.ctx = newContext(prog, p.args === null ? null : deepCopy(p.args, null, true));
    p.ctx.limit = p.mem;
    p.state = 'ready';
    this.changed();
  }

  compileDone(cp, bin, error) {
    if (cp.stage) { this.installStep(cp, bin, error); return; }
    const job = this.compileJobs.get(cp.job);
    if (!job) return;
    this.compileJobs.delete(cp.job);
    if (bin) {
      if (!this.fs.isDir('/System/bin')) this.fs.mkdir('/System/bin');
      this.fs.write(job.key, JSON.stringify(bin));
      for (const pid of job.waiters) {
        const p = this.procs.get(pid);
        if (p && p.state === 'compiling') this.instantiate(p, bin);
      }
    } else {
      for (const pid of job.waiters) {
        const q = this.procs.get(pid);
        if (!q) continue;
        if (q.kind === 'system') this.kernelFault(q, error);
        else this.finish(q, 'error', error);
      }
    }
  }

  compileCheck(path, done) {
    const cp = this.newProc({ name: '编译器(' + baseName(path) + ')', kind: 'compiler', path: '/System/compiler.ns' });
    cp.args = vmObj({ path });
    cp.job = 'check:' + cp.pid;
    this.compileJobs.set(cp.job, { waiters: [], key: this.cacheKey(path) });
    cp.onExit = done;
    this.instantiate(cp, this.ccBin);
  }

  installCompiler(done) {
    const cp = this.newProc({ name: '编译器(自编译)', kind: 'compiler', path: '/System/compiler.ns' });
    cp.args = vmObj({ path: '/System/compiler.ns' });
    cp.stage = 1;
    cp.done = done;
    this.instantiate(cp, this.ccBin);
  }

  installStep(cp, bin, error) {
    if (!bin) { cp.done({ ok: false, error }); return; }
    if (cp.stage === 1) {
      const next = this.newProc({ name: '编译器(第二遍)', kind: 'compiler', path: '/System/compiler.ns' });
      next.args = vmObj({ path: '/System/compiler.ns' });
      next.stage = 2;
      next.done = cp.done;
      this.instantiate(next, bin);
      if (!next.ctx) cp.done({ ok: false, error: '新编译器无法载入' });
      return;
    }
    const text = JSON.stringify(bin);
    this.fs.write('/System/bin/compiler.nsb', text);
    this.ccHash = hashString(text);
    this.ccBin = bin;
    cp.done({ ok: true });
  }

  // ———————————— 结束、挂起 ————————————
  finish(p, state, error, value) {
    if (p.ctx) { p.ctx = null; }
    p.state = state;
    p.error = error || null;
    p.jobs = [];
    if (error) this.logTo(p, '错误: ' + error);
    if (p.kind === 'compiler') this.compileDone(p, value, error);
    for (const w of p.watchers) this.deliver(0, w, vmObj({ type: 'exit', pid: p.pid, state, error: p.error }));
    if (p.onExit) p.onExit({ state, error: p.error, value });
    this.os.services.procGone(p);
    this.views(p.pid);
    if (state === 'exited') this.trimExited();
    this.changed();
  }

  views() {}

  trimExited() {
    const ex = [...this.procs.values()].filter((p) => p.state === 'exited');
    while (ex.length > 6) this.procs.delete(ex.shift().pid);
  }

  kill(pid) {
    const p = this.procs.get(pid);
    if (!p) return vmObj({ err: '进程不存在' });
    if (p.kind === 'system') { this.childControl(p.key, 'stop'); return true; }
    if (p.kind === 'app') {
      this.os.wm.closeByPid(pid);
      this.procs.delete(pid);
      this.os.services.procGone(p);
      this.changed();
      return true;
    }
    if (p.state !== 'exited' && p.state !== 'error') this.finish(p, 'exited', null);
    this.procs.delete(pid);
    this.changed();
    return true;
  }

  suspend(pid) {
    const p = this.procs.get(pid);
    if (!p) return false;
    if (p.kind === 'system') { this.childControl(p.key, 'pause'); return true; }
    if (['exited', 'error', 'suspended'].includes(p.state)) return false;
    p.prev = p.state;
    p.state = 'suspended';
    this.changed();
    return true;
  }

  resume(pid) {
    const p = this.procs.get(pid);
    if (!p) return false;
    if (p.kind === 'system') { this.childControl(p.key, 'resume'); return true; }
    if (p.state !== 'suspended') return false;
    p.state = p.prev || 'ready';
    p.prev = null;
    this.checkRecv(p);
    this.changed();
    return true;
  }

  logTo(p, line) {
    p.out.push(line);
    if (p.out.length > LOG_LIMIT) p.out.shift();
    for (const w of p.watchers) this.deliver(0, w, vmObj({ type: 'out', pid: p.pid, line }));
    this.os.bus.emit('log', p);
  }

  deliver(from, to, data) {
    const q = this.procOf(to);
    if (!q) return vmObj({ err: '目标进程 ' + to + ' 不存在' });
    if (q.mailbox.length >= 2000) return vmObj({ err: '目标进程消息队列已满' });
    q.mailbox.push(vmObj({ from, data }));
    this.checkRecv(q);
    return true;
  }

  checkRecv(q) {
    if (q.state === 'recv' && q.mailbox.length) {
      q.resume = q.mailbox.shift();
      q.state = 'ready';
      q.wake = 0;
    }
  }

  // ———————————— 逻辑步与调度 ————————————
  tick() {
    this.step += 1;
    this.now += STEP_MS;
    this.kernelLast = this.kernelWork;
    this.kernelWork = 0;
    const procs = [...this.procs.values()];
    for (const p of procs) {
      p.last = p.used;
      p.used = 0;
      if (p.kind === 'system') this.childTick(p, STEP_MS);
      if (p.state === 'sleep' && this.now >= p.wake) { p.state = 'ready'; p.resume = true; }
      if (p.state === 'recv' && p.wake > 0 && this.now >= p.wake) { p.state = 'ready'; p.resume = null; }
    }
    this.schedule();
  }

  runnable(p) {
    if (p.kind === 'system') {
      if (!p.ctx) return false;
      const room = p.quota === 0 || p.used < p.quota;
      if (p.state === 'paused') return p.stepping && !p.waiting && room;
      return p.state === 'running' && !p.waiting && room;
    }
    if (p.state !== 'ready') return false;
    if (p.quota && p.used >= p.quota) return false;
    return !!p.ctx || p.jobs.length > 0;
  }

  schedule() {
    let used = 0;
    const budget = this.config.budget;
    let guard = 0;
    while (used < budget && guard++ < 100000) {
      const list = [...this.procs.values()];
      const n = list.length;
      let p = null;
      for (let i = 0; i < n; i++) {
        const k = (this.cursor + i) % n;
        if (this.runnable(list[k])) { p = list[k]; this.cursor = (k + 1) % n; break; }
      }
      if (!p) break;
      let slice = p.kind === 'system' ? CHILD_SLICE : SLICE;
      if (p.quota) slice = Math.min(slice, p.quota - p.used);
      slice = Math.min(slice, budget - used);
      if (slice <= 0) break;
      const u = this.runProc(p, slice);
      p.used += u;
      p.total += u;
      used += Math.max(u, 1);
    }
    this.stepUsed = used;
  }

  runProc(p, slice) {
    if (p.jobs.length) {
      const job = p.jobs[0];
      const u = Math.min(slice, job.left);
      job.left -= u;
      if (job.left <= 0) {
        p.jobs.shift();
        try { job.fn(); } catch (e) { console.error(e); this.os.notify('应用错误', e.message, 'error'); }
      }
      return u;
    }
    if (!p.ctx) return 0;
    let resume = p.resume;
    p.resume = null;
    if (p.kind === 'system' && p.wantPoll) {
      p.wantPoll = false;
      resume = this.childPoll(p);
    }
    const before = this.machine.used;
    const ev = this.machine.run(p.ctx, slice, resume);
    const u = this.machine.used - before;
    if (ev.type === 'preempt') return u;
    if (ev.type === 'syscall') {
      if (p.kind === 'system') this.hostCall(p, ev.name, ev.args);
      else this.syscall(p, ev.name, ev.args);
      return u;
    }
    if (p.kind === 'system') {
      this.kernelFault(p, ev.type === 'fault' ? ev.error + '（' + ev.func + ' 第 ' + ev.line + ' 行）' : '内核意外退出');
      return u;
    }
    if (ev.type === 'exit') this.finish(p, 'exited', null, ev.value);
    else this.finish(p, 'error', ev.error + '（' + ev.func + ' 第 ' + ev.line + ' 行）', null);
    return u;
  }

  // ———————————— 根程序的系统调用 ————————————
  syscall(p, name, a) {
    const fs = this.fs;
    const r = (v) => { p.resume = v === undefined ? null : v; };
    const wrap = (v) => toVM(v);
    this.kernelWork += 20;
    switch (name) {
      case 'time': return r(vmObj({ t: this.now, step: this.step, dt: STEP_MS }));
      case 'sleep': p.state = 'sleep'; p.wake = this.now + Number(a[0]); return;
      case 'yield': return r(true);
      case 'exit': return this.finish(p, 'exited', null, a[0]);
      case 'self': return r(p.pid);
      case 'wm': return r(0);
      case 'recv':
        if (p.mailbox.length) return r(p.mailbox.shift());
        if (a[0] === 0) return r(null);
        p.state = 'recv';
        p.wake = a[0] === undefined || a[0] === null ? 0 : this.now + a[0];
        return;
      case 'peek': return r(p.mailbox.length);
      case 'send': return r(this.deliver(p.pid, a[0], a[1] ?? null));
      case 'spawn': {
        const res = this.startProgram(String(a[0]), a[1] ?? null, { parent: p.pid });
        if (typeof res === 'number' && a[2] === true) this.procs.get(res).watchers.push(p.pid);
        return r(res);
      }
      case 'kill': return r(this.kill(a[0]));
      case 'suspend': return r(this.suspend(a[0]));
      case 'resume': return r(this.resume(a[0]));
      case 'watch': {
        const q = this.procs.get(a[0]);
        if (q) { q.watchers.push(p.pid); return r(q.out.slice()); }
        return r([]);
      }
      case 'log': this.logTo(p, a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); return r(true);
      case 'progress': p.progress = a[0]; return r(true);
      case 'fs.read': return r(fs.read(a[0]));
      case 'fs.write': return r(wrap(fs.write(a[0], a[1])));
      case 'fs.list': return r(wrap(fs.list(a[0])));
      case 'fs.stat': return r(wrap(fs.stat(a[0])));
      case 'fs.mkdir': return r(wrap(fs.mkdir(a[0])));
      case 'fs.remove': return r(wrap(fs.remove(a[0], a[1] === true)));
      case 'fs.rename': return r(wrap(fs.move(a[0], a[1], false)));
      case 'fs.copy': return r(wrap(fs.move(a[0], a[1], true)));
      case 'clip.set': this.os.services.clipboardSet(String(a[0]), '文本'); return r(true);
      case 'clip.get': return r(this.os.services.clipboardGet());
      case 'sysinfo': return r(vmObj({ name: this.os.settings.name, level: 0 }));
      case 'screen': return r(vmObj({ w: 480, h: 320 }));
      case 'present': {
        const node = this.nodes.root;
        const id = 'prog' + p.pid;
        this.os.display.apply(node, { op: 'surf', id, draw: a[1] });
        this.os.wm.programWindow(p, id);
        return r(true);
      }
      case 'sensor.publish': this.sensors.set(String(a[0]), a[1]); return r(true);
      case 'sensor.read': return r(this.sensors.get(String(a[0])) ?? null);
      case 'control.write': {
        const k = String(a[0]);
        if (!this.controls.has(k)) this.controls.set(k, []);
        this.controls.get(k).push(vmObj({ t: this.now, u: a[1], pid: p.pid }));
        return r(true);
      }
      case 'control.poll': { const q = this.controls.get(String(a[0])) || []; this.controls.set(String(a[0]), []); return r(q); }
      default: return r(vmObj({ err: '根系统不提供系统调用 ' + name }));
    }
  }

  // ———————————— 直属子系统 ————————————
  childByKey(key) {
    for (const p of this.procs.values()) if (p.kind === 'system' && p.key === key) return p;
    return null;
  }

  childById(id) {
    for (const p of this.procs.values()) if (p.kind === 'system' && p.sysName === id) return p;
    return null;
  }

  children() { return [...this.procs.values()].filter((p) => p.kind === 'system'); }

  childrenChanged() { this.os.bus.emit('children'); this.changed(); }

  newChildProc(key, rate, cap) {
    const p = this.newProc({ name: key, kind: 'system', state: 'compiling' });
    Object.assign(p, {
      key, sysName: key, rate, quota: cap, vt: this.now, stepNo: 0, queue: [], waiting: false, idle: false,
      wantPoll: false, stepping: false, stepRequest: 0, stepDt: STEP_MS, screen: { w: 900, h: 560 }, seen: -1,
      snapshots: 0,
    });
    return p;
  }

  populate(disk) {
    for (const d of ['/System/', '/Demo/', '/Programs/', '/Documents/', '/Desktop/', '/Snapshots/', '/Trash/']) diskPut(disk, d, '');
    for (const [k, v] of this.fs.disk.map) {
      if (!(k.startsWith('/System/') || k.startsWith('/Demo/') || k.startsWith('/Programs/') || k === '/Documents/说明.txt')) continue;
      if (k.startsWith('/System/kernels/') || k === '/System/config.json' || k === '/System/children.json') continue;
      if (typeof v !== 'string') continue;
      if (!diskPut(disk, k, v)) return false;
    }
    return true;
  }

  createChild() {
    const key = 'c' + this.nextKey++;
    const disk = new Disk(this.config.childDisk);
    if (!diskPut(this.fs.disk, '@sys/' + key, disk)) return vmObj({ err: '存储配额不足，无法创建子系统' });
    if (!this.populate(disk)) { diskDel(this.fs.disk, '@sys/' + key); return vmObj({ err: '存储配额不足' }); }
    if (!this.fs.isDir('/System/kernels')) this.fs.mkdir('/System/kernels');
    const p = this.newChildProc(key, 1, this.config.childCap);
    const node = this.nodes.child(this.nodes.root, key);
    p.sysName = node.id;
    p.name = '子系统 ' + node.id;
    const kpath = '/System/kernels/' + node.id + '.ns';
    const w = this.fs.write(kpath, this.fs.read('/System/kernel.ns'));
    if (w !== true) { this.procs.delete(p.pid); diskDel(this.fs.disk, '@sys/' + key); return vmObj(w); }
    p.path = kpath;
    this.childrenChanged();
    this.loadBinary(p, kpath);
    return vmObj({ key, name: node.id });
  }

  bootChild(p, bin) {
    const disk = this.fs.disk.map.get('@sys/' + p.key);
    if (!disk) { this.kernelFault(p, '磁盘丢失'); return; }
    let prog;
    try { prog = loadProgram(bin); } catch (e) { this.kernelFault(p, '内核程序无法载入: ' + e.message); return; }
    const node = this.nodes.child(this.nodes.root, p.key);
    const args = vmObj({
      disk, name: p.sysName, level: 1, w: p.screen.w, h: p.screen.h,
      budget: p.quota, memory: this.config.childMem, storage: this.config.childDisk,
    });
    const ctx = newContext(prog, deepCopy(args, null, true));
    ctx.node = node;
    ctx.limit = this.config.childMem;
    Object.assign(p, {
      ctx, state: 'running', error: null, waiting: false, idle: false, wantPoll: false, queue: [], vt: this.now,
      stepNo: 0, resume: null, stepping: false, stepRequest: 0,
    });
    node.state = 'running';
    this.notifyNodeState(p);
    this.childrenChanged();
  }

  kernelFault(p, message) {
    p.ctx = null;
    p.state = 'error';
    p.error = message;
    this.logTo(p, '内核错误: ' + message);
    const node = this.nodes.child(this.nodes.root, p.key);
    this.os.display.apply(node, { op: 'clear' });
    this.notifyNodeState(p);
    this.childrenChanged();
    this.os.notify(p.sysName + ' 内核错误', message, 'error');
  }

  childTick(c, dt) {
    c.stepping = false;
    if (c.stepRequest > 0 && c.state === 'paused') {
      c.stepRequest = 0;
      c.stepping = true;
      c.vt += c.stepDt;
      c.stepNo += 1;
      this.wakeChild(c);
      return;
    }
    if (c.state !== 'running') return;
    c.vt += dt * c.rate;
    c.stepNo += 1;
    this.wakeChild(c);
  }

  wakeChild(c) {
    c.waiting = false;
    c.wantPoll = c.wantPoll || c.idle;
    c.idle = false;
  }

  childPoll(c) {
    const r = vmObj({ time: c.vt, step: c.stepNo, events: c.queue, grant: c.quota });
    c.queue = [];
    c.seen = c.stepNo;
    return r;
  }

  hostCall(c, name, a) {
    this.kernelWork += 10;
    switch (name) {
      case 'k.poll': c.resume = this.childPoll(c); return;
      case 'k.idle':
        if (c.queue.length > 0 || c.stepNo !== c.seen) { c.resume = this.childPoll(c); return; }
        c.waiting = true;
        c.idle = true;
        c.stepping = false;
        return;
      case 'k.display': this.displayFromChild(c, a[0]); c.resume = true; return;
      case 'k.up': {
        const req = a[0];
        req.path = [c.key, ...req.path];
        this.handleUp(req);
        c.resume = true;
        return;
      }
      case 'up.node': {
        const path = [c.key, ...(Array.isArray(a[0]) ? a[0] : [a[0]])];
        c.resume = this.nodes.resolve(this.nodes.root, path).id;
        return;
      }
      case 'up.release': {
        const path = [c.key, ...(Array.isArray(a[0]) ? a[0] : [a[0]])];
        const key = path.pop();
        const parent = this.nodes.find(this.nodes.root, path);
        if (parent) this.nodes.release(parent, key);
        this.os.services.removeUnder([...path, key]);
        this.os.display.invalidate();
        this.childrenChanged();
        c.resume = true;
        return;
      }
      default: c.resume = vmObj({ err: '内核调用无效 ' + name });
    }
  }

  displayFromChild(c, msg) {
    const view = msg.view ?? msg.id ?? null;
    const full = [c.key, ...msg.path];
    const pj = view === null ? null : this.os.services.projections.get(view);
    let node;
    if (pj) {
      if (full.join('/') !== pj.path.join('/')) return;
      node = this.nodes.root;
    } else {
      node = this.nodes.resolve(this.nodes.root, full);
    }
    this.os.display.apply(node, msg);
  }

  handleUp(req) {
    const op = req.op;
    const svc = this.os.services;
    if (op === 'window.minimize' && req.path.length === 1) { this.os.wm.minimizeChild(req.path[0]); return; }
    if (op === 'project.open' || op === 'project.focus') {
      if (req.path.length > 0) req.args.up -= 1;
      if (req.args.up <= 0) { svc.projectionRequest(req); return; }
      this.replyDown(req, vmObj({ err: '目标桌面不存在' }));
      return;
    }
    switch (op) {
      case 'view.closed': {
        const pj = svc.projections.get(req.args.view);
        if (pj && pj.path.join('/') === req.path.join('/')) svc.closeProjection(req.args.view, false);
        return;
      }
      case 'proc.gone':
        for (const [view, pj] of svc.projections) if (pj.pid === req.args.pid && pj.path.join('/') === req.path.join('/')) svc.closeProjection(view, false);
        svc.procGoneAt(req.path, req.args.pid);
        return;
      case 'node.state': {
        const node = this.nodes.find(this.nodes.root, req.path);
        if (node) node.state = req.args.state;
        svc.updateProjections(req.path, req.args.state);
        if (req.args.state === 'stopped' || req.args.state === 'error') svc.removeUnder(req.path, true);
        this.os.bus.emit('children');
        return;
      }
      case 'subtree.reset': svc.subtreeReset(req.path); return;
      case 'sysinfo': {
        const node = this.nodes.find(this.nodes.root, req.path);
        if (!node) return this.replyDown(req, null);
        const targets = [];
        let up = 1;
        for (let n = node.parent; n; n = n.parent) targets.push(vmObj({ up: up++, name: n.id === 'outer' ? 'outer' : n.id }));
        return this.replyDown(req, vmObj({ name: node.id, level: node.level, targets }));
      }
      case 'data.sources': return this.replyDown(req, svc.dataSources());
      case 'data.connect': return svc.dataConnect(req);
      case 'data.disconnect': return svc.dataDisconnect(req);
      case 'dnd.begin': return svc.dndBegin(req);
      case 'dnd.target': return svc.dndTarget(req.args.text, req.args.ok);
      case 'bench.report': return svc.benchReport(req);
      case 'notify': this.os.notify(req.args.title, req.args.text, req.args.level); return;
      default: this.replyDown(req, vmObj({ err: '未知请求 ' + op }));
    }
  }

  replyDown(req, value) {
    if (!req.rid) return;
    if (req.path.length === 0) return;
    this.sendDown(req.path, vmObj({ type: 'reply', rid: req.rid, value: value === undefined ? null : value }));
  }

  // 事件下行：path[0] 是直属子系统键
  sendDown(path, ev) {
    const c = this.childByKey(path[0]);
    if (!c || !c.ctx) return false;
    if (ev.type === 'viewinput' && c.state !== 'running') return false;
    ev.path = path.slice(1);
    c.queue.push(ev);
    this.wakeChild(c);
    return true;
  }

  notifyNodeState(c) {
    const node = this.nodes.child(this.nodes.root, c.key);
    node.state = c.state;
    this.os.services.updateProjections([c.key], c.state);
    if (c.state === 'stopped' || c.state === 'error') this.os.services.removeUnder([c.key], true);
  }

  // 根桌面对直属子系统的控制
  childControl(key, op, arg) {
    const c = this.childByKey(key);
    if (!c) return { err: '子系统不存在' };
    const node = this.nodes.child(this.nodes.root, key);
    if (op === 'pause') {
      if (c.state === 'running') { c.state = 'paused'; this.notifyNodeState(c); }
    } else if (op === 'resume') {
      if (c.state === 'paused') { c.state = 'running'; this.wakeChild(c); this.notifyNodeState(c); }
    } else if (op === 'step') {
      if (c.state !== 'paused') return { err: '只有暂停的子系统才能单步' };
      c.stepRequest = 1;
      c.stepDt = arg ?? STEP_MS;
    } else if (op === 'rate') {
      c.rate = Math.max(0, Number(arg));
    } else if (op === 'cap') {
      c.quota = Math.max(0, Math.round(Number(arg)));
    } else if (op === 'stop' || op === 'restart' || op === 'close') {
      c.ctx = null;
      c.state = 'stopped';
      c.queue = [];
      c.error = null;
      this.os.display.apply(node, { op: 'clear' });
      this.notifyNodeState(c);
      if (op === 'restart') {
        c.state = 'compiling';
        this.loadBinary(c, c.path);
      } else if (op === 'close') {
        this.procs.delete(c.pid);
        diskDel(this.fs.disk, '@sys/' + key);
        this.nodes.release(this.nodes.root, key);
        this.os.services.removeUnder([key]);
        this.os.display.invalidate();
      }
    } else if (op === 'start') {
      if (c.state === 'stopped' || c.state === 'error') { c.state = 'compiling'; c.error = null; this.loadBinary(c, c.path); }
    } else {
      return { err: '未知操作' };
    }
    this.childrenChanged();
    return true;
  }

  resizeChild(key, w, h) {
    const c = this.childByKey(key);
    if (!c || (c.screen.w === w && c.screen.h === h)) return;
    c.screen = { w, h };
    if (c.ctx) { c.queue.push(vmObj({ type: 'screen', w, h })); this.wakeChild(c); }
  }

  childInput(key, ev) {
    const c = this.childByKey(key);
    if (!c || !c.ctx || c.state !== 'running') return false;
    const q = c.queue;
    const o = toVM(ev);
    const last = q.length ? q[q.length - 1] : null;
    if (o.kind === 'move' && last && last.type === 'input' && last.ev.kind === 'move') last.ev = o;
    else q.push(vmObj({ type: 'input', ev: o }));
    this.wakeChild(c);
    return true;
  }

  // ———————————— 快照 ————————————
  snapshotPath(c) {
    if (!this.fs.isDir('/Snapshots')) this.fs.mkdir('/Snapshots');
    let n = 1;
    while (this.fs.exists('/Snapshots/' + c.sysName + '-' + n + '.snap')) n += 1;
    return '/Snapshots/' + c.sysName + '-' + n + '.snap';
  }

  snapshotChild(key, done) {
    const c = this.childByKey(key);
    if (!c || !c.ctx) { done({ err: '子系统未在运行' }); return; }
    const meta = vmObj({
      disk: this.fs.disk.map.get('@sys/' + key), vt: c.vt, stepNo: c.stepNo, rate: c.rate, state: c.state,
      waiting: c.waiting, idle: c.idle, wantPoll: c.wantPoll, seen: c.seen, resume: c.resume, name: c.sysName,
      screen: vmObj(c.screen), queue: c.queue, parentNow: this.now, cap: c.quota,
    });
    // 在同一时刻取得全部状态，再按规模计费写入
    const blob = this.capture(c.ctx, meta);
    const worker = this.newProc({ name: '快照 ' + c.sysName, kind: 'job' });
    this.job(worker, (subtreeBytes(c.ctx) >> 6) + (blob.length >> 5), () => {
      const path = this.snapshotPath(c);
      const w = this.fs.write(path, blob);
      this.procs.delete(worker.pid);
      done(w === true ? { path } : w);
    }, '写入快照');
  }

  applySnapshot(c, blob, fresh) {
    c.ctx = null;
    const r = this.restoreInto(null, blob, c.key);
    if (r.err) { c.state = 'error'; c.error = r.err; return { err: r.err }; }
    const m = r.meta;
    if (!diskPut(this.fs.disk, '@sys/' + c.key, m.disk)) { c.state = 'stopped'; return { err: '存储配额不足，无法恢复快照' }; }
    Object.assign(c, {
      ctx: r.ctx, vt: m.vt, stepNo: m.stepNo, rate: m.rate, state: m.state === 'paused' ? 'paused' : 'running',
      waiting: m.waiting, idle: m.idle, wantPoll: m.wantPoll, seen: m.seen, resume: m.resume,
      screen: { w: m.screen.w, h: m.screen.h }, stepping: false, stepRequest: 0, error: null,
    });
    r.ctx.limit = this.config.childMem;
    if (fresh) c.quota = this.config.childCap;
    c.queue = [vmObj({ type: 'restored', depth: 0, path: [] }), ...m.queue];
    this.wakeChild(c);
    return true;
  }

  restoreChild(key, path) {
    const c = this.childByKey(key);
    const blob = this.fs.read(path);
    if (!c) return { err: '子系统不存在' };
    if (blob === null) return { err: '找不到快照文件' };
    const r = this.applySnapshot(c, blob, false);
    if (r === true) {
      this.os.services.reattach(c);
      this.os.services.subtreeReset([c.key], true);
      this.notifyNodeState(c);
      const node = this.nodes.child(this.nodes.root, c.key);
      node.state = c.state;
    }
    this.childrenChanged();
    return r;
  }

  forkChild(path) {
    const blob = this.fs.read(path);
    if (blob === null) return { err: '找不到快照文件' };
    const key = 'c' + this.nextKey++;
    const c = this.newChildProc(key, 1, this.config.childCap);
    const node = this.nodes.child(this.nodes.root, key);
    c.sysName = node.id;
    c.name = '子系统 ' + node.id;
    const r = this.applySnapshot(c, blob, true);
    if (r !== true) { this.procs.delete(c.pid); this.nodes.release(this.nodes.root, key); return r; }
    if (!this.fs.isDir('/System/kernels')) this.fs.mkdir('/System/kernels');
    c.path = '/System/kernels/' + node.id + '.ns';
    this.fs.write(c.path, this.fs.read('/System/kernel.ns'));
    this.notifyNodeState(c);
    this.childrenChanged();
    return { key, name: node.id };
  }

  // ———————————— 统计 ————————————
  procRows() {
    const rows = [];
    for (const p of this.procs.values()) {
      const info = p.ctx ? this.machine.vmInfo(p.ctx) : null;
      const row = {
        pid: p.pid, name: p.name, kind: p.kind, state: p.state, last: p.last, total: p.total,
        mem: info ? info.mem : p.memEstimate || 0, quota: p.quota, msgs: p.kind === 'system' ? p.queue.length : p.mailbox.length,
        error: p.error, progress: p.progress, pending: p.jobs.reduce((s, j) => s + j.left, 0) + (info ? info.pending : 0),
        parent: p.parent, memLimit: p.mem, path: p.path,
      };
      if (p.kind === 'system') {
        row.key = p.key;
        row.sysName = p.sysName;
        row.self = info ? info.self : 0;
        row.inner = info ? info.total - info.self : 0;
        const disk = this.fs.disk.map.get('@sys/' + p.key);
        row.storage = disk ? disk.used : 0;
      }
      rows.push(row);
    }
    return rows;
  }

  memoryUsed() {
    let n = this.fs.memEstimate || 0;
    for (const p of this.procs.values()) if (p.ctx) n += subtreeBytes(p.ctx); else n += p.memEstimate || 0;
    return n;
  }
}

export { copyWeight, vmObj };
