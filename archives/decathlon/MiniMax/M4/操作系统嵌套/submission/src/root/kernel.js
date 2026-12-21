/* 根系统内核（由宿主直接实现）。
 * 与子系统内核程序 kernel.k 提供同一套系统调用接口：
 * 进程表、调度、消息、文件、跨系统总线、子系统承载进程与快照。
 * 根系统的应用是宿主原生应用（DOM），它们同样出现在进程表中并可被挂起、结束。
 */
(function (root) {
  'use strict';
  const VM = root.NSVM;
  const O = VM.obj;

  function normPath(p) {
    const parts = String(p).split('/');
    const out = [];
    for (const s of parts) {
      if (s === '' || s === '.') continue;
      if (s === '..') { if (out.length) out.pop(); continue; }
      out.push(s);
    }
    return '/' + out.join('/');
  }
  function parentOf(p) { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); }
  function baseOf(p) { return p.slice(p.lastIndexOf('/') + 1); }

  class RootKernel {
    constructor(machine) {
      this.m = machine;
      this.id = machine.id;
      this.procs = new Map();
      this.order = [];
      this.rr = 0;
      this.fs = new Map();
      this.apps = new Map();
      this.systems = new Map();
      this.sysOrder = [];
      this.jobs = new Map();
      this.jobSeq = 1;
      this.kq = [];
      this.compileCache = new Map();
      this.compilerSrc = '';
      this.compilerPid = 0;
      this.wmPid = 0;
      this.budget = 120000;
      this.defaultQuota = 12000;
      this.memLimit = 512 * 1024 * 1024;
      this.storageLimit = 256 * 1024 * 1024;
      this.time = 0;
      this.rate = 1;
      this.clipboard = '';
      this.stepCount = 0;
      this.kernelErr = null;
      this.depth = 0;
      this.listeners = [];
      this.native = new Map();   // pid -> 原生应用对象
      this.paused = false;
      this.stepReq = false;
      this.onEvent = null;
    }

    // ---------------------------------------------------------- 文件系统
    fsLoad() {
      const names = VM.devCall(this.m, null, 'dev_store_list', [this.id]);
      for (const nm of names) {
        if (nm.endsWith('/')) this.fs.set(nm.slice(0, -1), { t: 'd', d: null });
        else this.fs.set(nm, { t: 'f', d: VM.devCall(this.m, null, 'dev_store_read', [this.id, nm]) });
      }
      if (!this.fs.has('/')) this.fs.set('/', { t: 'd', d: null });
    }
    isDir(p) { const e = this.fs.get(p); return !!e && e.t === 'd'; }
    read(p) { const e = this.fs.get(normPath(p)); return (e && e.t === 'f') ? e.d : null; }
    mkdir(p) {
      const np = normPath(p);
      if (np === '/') return true;
      if (this.fs.has(np)) return this.isDir(np);
      if (!this.isDir(parentOf(np)) && !this.mkdir(parentOf(np))) return false;
      this.fs.set(np, { t: 'd', d: null });
      VM.devCall(this.m, null, 'dev_store_write', [this.id, np + '/', '']);
      return true;
    }
    write(p, data) {
      const np = normPath(p);
      if (data === null || data === undefined) data = '';
      if (typeof data !== 'string') data = String(data);
      if (!this.isDir(parentOf(np)) && !this.mkdir(parentOf(np))) return false;
      const old = this.fs.get(np);
      const oldLen = (old && old.t === 'f' && typeof old.d === 'string') ? old.d.length : 0;
      const used = VM.devCall(this.m, null, 'dev_store_used', [this.id]);
      if (used - oldLen + data.length > this.storageLimit) return false;
      if (!VM.devCall(this.m, null, 'dev_store_write', [this.id, np, data])) return false;
      this.fs.set(np, { t: 'f', d: data });
      return true;
    }
    remove(p) {
      const np = normPath(p);
      if (!this.fs.has(np)) return false;
      if (this.isDir(np)) { for (const it of this.list(np)) this.remove(it.path); }
      this.fs.delete(np);
      VM.devCall(this.m, null, 'dev_store_delete', [this.id, np]);
      VM.devCall(this.m, null, 'dev_store_delete', [this.id, np + '/']);
      return true;
    }
    rename(a, b) {
      const na = normPath(a), nb = normPath(b);
      if (!this.fs.has(na)) return false;
      if (this.isDir(na)) {
        for (const it of this.list(na)) this.rename(it.path, nb + '/' + it.name);
        this.remove(na);
        return true;
      }
      if (!this.write(nb, this.read(na))) return false;
      this.remove(na);
      return true;
    }
    list(p) {
      const np = normPath(p);
      const out = [];
      this.fs.forEach((e, k) => {
        if (k !== np && parentOf(k) === np) out.push({ name: baseOf(k), path: k, type: e.t, size: e.d ? e.d.length : 0 });
      });
      return out;
    }

    // ---------------------------------------------------------- 进程
    addProc(pid, name, path, kind, ppid) {
      const p = { pid, name, path, state: 'ready', quota: this.defaultQuota, used: 0, own: 0, inner: 0, total: 0,
        queue: [], wait: null, wake: 0, timeout: false, pending: null, err: null, result: null,
        done: 0, work: 0, kind, born: this.time, stepDone: false, suspended: false, msgs: 0, ppid: ppid || 0, sys: null };
      this.procs.set(pid, p);
      this.order.push(pid);
      return p;
    }
    addNative(name, obj, kind) {
      const pid = this.m.nextPid++;
      const p = this.addProc(pid, name, obj.path || '', kind || 'app', 0);
      p.native = obj;
      this.native.set(pid, obj);
      obj.pid = pid;
      return p;
    }
    removeProc(p) {
      this.procs.delete(p.pid);
      const i = this.order.indexOf(p.pid);
      if (i >= 0) this.order.splice(i, 1);
    }
    ret(p, v) { VM.devCall(this.m, null, 'dev_return', [this.id, p.pid, toVM(v)]); }
    deliver(pid, data, from) {
      if (pid === 0) { this.kq.push({ from, data: VM.cloneVal(data) }); return true; }
      const p = this.procs.get(pid);
      if (!p) return false;
      if (p.native) {
        const msg = { from, data: VM.cloneVal(data), t: this.time };
        p.queue.push(msg); p.msgs++;
        if (p.native.onMessage) p.native.onMessage(msg);
        return true;
      }
      const msg = toVM({ from, data: VM.cloneVal(data), t: this.time });
      p.queue.push(msg); p.msgs++;
      if (p.state === 'waiting' && p.wait === 'msg') {
        p.state = 'ready'; p.wait = null; p.timeout = false;
        this.ret(p, p.queue.shift());
      }
      return true;
    }
    finish(p, state, msg) {
      p.state = state;
      if (msg) p.err = msg;
      if (!p.native) VM.devCall(this.m, null, 'dev_proc_free', [this.id, p.pid]);
      else if (p.native.onEnd) p.native.onEnd(state, msg);
      if (this.wmPid && this.wmPid !== p.pid) this.deliver(this.wmPid, { type: 'proc_exit', pid: p.pid, state, err: p.err, name: p.name }, 0);
    }
    killTree(pid) {
      let n = 0;
      for (const q of this.order.slice()) {
        const t = this.procs.get(q);
        if (t && t.ppid === pid && t.state !== 'ended' && t.state !== 'error') n += this.killTree(t.pid);
      }
      const t = this.procs.get(pid);
      if (t && t.state !== 'ended' && t.state !== 'error') { this.finish(t, 'ended', null); n++; }
      return n;
    }
    wakeTimers() {
      for (const pid of this.order) {
        const p = this.procs.get(pid);
        if (p.native) continue;
        if (p.state === 'waiting' && p.wait === 'sleep' && this.time >= p.wake) { p.state = 'ready'; p.wait = null; this.ret(p, null); }
        if (p.state === 'waiting' && p.wait === 'msg' && p.timeout && this.time >= p.wake && !p.queue.length) {
          p.state = 'ready'; p.wait = null; p.timeout = false; this.ret(p, null);
        }
      }
    }

    procCtl(pid, cmd) {
      const t = this.procs.get(pid);
      if (!t) return false;
      if (cmd === 'suspend') { if (t.state === 'ready' || t.state === 'waiting') { t.suspended = true; t.state = 'suspended'; if (t.native && t.native.suspend) t.native.suspend(); } return true; }
      if (cmd === 'resume') {
        if (t.state === 'suspended') {
          t.suspended = false;
          if (t.native && t.native.resume) t.native.resume();
          if (t.wait === 'msg' && t.queue.length) { t.state = 'ready'; t.wait = null; this.ret(t, t.queue.shift()); }
          else t.state = 'ready';
        }
        return true;
      }
      if (cmd === 'kill') { this.killTree(pid); return true; }
      return false;
    }

    // ---------------------------------------------------------- 编译与启动
    cacheName(path) { return path.replace(/\//g, '_'); }
    loadSource(path) {
      let src = this.read(path);
      if (src === null) return null;
      if (src.startsWith('//#include lib')) {
        const lib = this.read('/sys/lib.k');
        if (lib !== null) src = lib + String.fromCharCode(10) + src;
      }
      return src;
    }
    startFromCode(code, name, path, args, kind, ppid) {
      const r = VM.devCall(this.m, null, 'dev_proc_create', [this.id, code, name, false, args || []]);
      if (!r.get('ok')) return null;
      return this.addProc(r.get('pid'), name, path, kind, ppid);
    }
    requestCompile(path, name, args, requester, kind) {
      const src = this.loadSource(path);
      if (src === null) return { ok: false, err: '找不到程序文件 ' + path };
      const c = this.compileCache.get(path);
      if (c && c.src === src) {
        const p = this.startFromCode(c.code, name, path, args, kind, requester);
        return p ? { ok: true, pid: p.pid, now: true } : { ok: false, err: '无法创建进程' };
      }
      const cn = this.cacheName(path);
      const csrc = this.read('/sys/cache/' + cn + '.src');
      const ccode = this.read('/sys/cache/' + cn + '.kc');
      const stamp = this.read('/sys/cache/compiler.stamp');
      if (csrc === src && ccode !== null && stamp === this.compilerSrc) {
        this.compileCache.set(path, { src, code: ccode });
        const p = this.startFromCode(ccode, name, path, args, kind, requester);
        return p ? { ok: true, pid: p.pid, now: true } : { ok: false, err: '无法创建进程' };
      }
      const cp = this.procs.get(this.compilerPid);
      if (!cp || cp.state === 'ended' || cp.state === 'error') return { ok: false, err: '编译器进程不可用' };
      const job = { id: this.jobSeq++, kind, path, name, args: args || [], requester, src, out: '/sys/cache/' + cn + '.kc' };
      this.jobs.set(job.id, job);
      this.deliver(this.compilerPid, { cmd: 'compile', src, out: job.out, job: job.id }, 0);
      return { ok: true, pending: job.id };
    }
    handleCompileReply(d) {
      const job = this.jobs.get(d.job);
      if (!job) return;
      this.jobs.delete(d.job);
      if (!d.ok) {
        const p = this.procs.get(job.requester);
        if (p) { p.state = 'ready'; p.wait = null; this.ret(p, { ok: false, err: '编译失败：' + d.err }); }
        if (this.onEvent) this.onEvent({ type: 'compile_error', path: job.path, err: d.err });
        return;
      }
      const code = this.read(job.out);
      if (code === null) return;
      this.compileCache.set(job.path, { src: job.src, code });
      this.write('/sys/cache/' + this.cacheName(job.path) + '.src', job.src);
      if (job.kind === 'compiler') {
        this.write('/sys/compiler.kc', code);
        this.write('/sys/compiler.src', job.src);
        this.compilerSrc = job.src;
        this.write('/sys/cache/compiler.stamp', this.compilerSrc);
        this.compileCache.clear();
        const cp = this.procs.get(this.compilerPid);
        if (cp) this.finish(cp, 'ended', null);
        this.compilerPid = 0;
        this.startCompiler();
        return;
      }
      if (job.kind === 'carrier') { this.handleCarrierJob(job, code); return; }
      const p = this.startFromCode(code, job.name, job.path, job.args, job.kind, job.requester);
      if (!p) return;
      if (!job.requester && this.onEvent) this.onEvent({ type: 'spawned', pid: p.pid, path: job.path });
      if (job.requester) {
        const q = this.procs.get(job.requester);
        if (q) { q.state = 'ready'; q.wait = null; this.ret(q, { ok: true, pid: p.pid }); }
      }
    }
    startCompiler() {
      const code = this.read('/sys/compiler.kc');
      if (code === null) { this.kernelErr = '缺少 /sys/compiler.kc'; return false; }
      const p = this.startFromCode(code, 'compiler', '/sys/compiler.k', [], 'compiler', 0);
      if (!p) { this.kernelErr = '无法启动编译器'; return false; }
      this.compilerPid = p.pid;
      p.quota = this.defaultQuota * 6;
      return true;
    }

    // ---------------------------------------------------------- 系统调用
    handleSyscall(p, name, args) {
      const A = (i) => (args[i] === undefined ? null : args[i]);
      switch (name) {
        case 'self': return this.ret(p, p.pid);
        case 'machine_id': return this.ret(p, this.id);
        case 'system_name': return this.ret(p, this.m.name);
        case 'time': return this.ret(p, this.time);
        case 'sleep': p.state = 'waiting'; p.wait = 'sleep'; p.wake = this.time + VM.toNum(A(0)); return;
        case 'yield': p.stepDone = true; return this.ret(p, null);
        case 'spawn': case 'exec': {
          const path = A(0), nm = A(1) || baseOf(A(0)), a = A(2) || [];
          const r = this.requestCompile(path, nm, a, p.pid, 'program');
          if (r.now || !r.ok) return this.ret(p, r);
          p.state = 'waiting'; p.wait = 'spawn';
          return;
        }
        case 'kill': { const t = this.procs.get(A(0)); if (!t) return this.ret(p, false); this.finish(t, 'ended', null); return this.ret(p, true); }
        case 'kill_tree': return this.ret(p, this.killTree(A(0)));
        case 'proc_ctl': {
          const t = this.procs.get(A(0)), cmd = A(1);
          if (!t) return this.ret(p, false);
          if (cmd === 'suspend') { if (t.state === 'ready' || t.state === 'waiting') { t.suspended = true; t.state = 'suspended'; } return this.ret(p, true); }
          if (cmd === 'resume') {
            if (t.state === 'suspended') {
              t.suspended = false;
              if (t.wait === 'msg' && t.queue.length) { t.state = 'ready'; t.wait = null; this.ret(t, t.queue.shift()); }
              else t.state = 'ready';
            }
            return this.ret(p, true);
          }
          if (cmd === 'kill') { this.finish(t, 'ended', null); return this.ret(p, true); }
          return this.ret(p, false);
        }
        case 'set_quota': { const t = this.procs.get(A(0)); if (!t) return this.ret(p, false); t.quota = Math.max(1, VM.toNum(A(1))); return this.ret(p, true); }
        case 'proc_info': {
          const t = this.procs.get(A(0));
          if (!t) return this.ret(p, null);
          const info = t.native ? { mem: t.native.mem ? t.native.mem() : 0 } : VM.devCall(this.m, null, 'dev_proc_info', [this.id, t.pid]);
          return this.ret(p, { pid: t.pid, name: t.name, path: t.path, state: t.state, quota: t.quota, used: t.used, total: t.total,
            mem: info ? info.get('mem') : 0, err: t.err, result: t.result, done: t.done, work: t.work, queue: t.queue.length, kind: t.kind, wait: t.wait });
        }
        case 'tasks': {
          const out = [];
          for (const pid of this.order) {
            const t = this.procs.get(pid);
            const info = t.native ? { mem: t.native.mem ? t.native.mem() : 0, used: 0 } : VM.devCall(this.m, null, 'dev_proc_info', [this.id, t.pid]);
            out.push({ pid: t.pid, name: t.name, path: t.path, state: t.state, quota: t.quota, used: t.used, own: t.own, inner: t.inner,
              total: t.total, mem: info ? info.get('mem') : 0, err: t.err, result: t.result, done: t.done, work: t.work,
              queue: t.queue.length, kind: t.kind, wait: t.wait, sys: t.sys });
          }
          return this.ret(p, out);
        }
        case 'send': return this.ret(p, this.deliver(VM.toNum(A(0)), A(1), p.pid));
        case 'recv': {
          if (p.queue.length) return this.ret(p, p.queue.shift());
          p.state = 'waiting'; p.wait = 'msg'; return;
        }
        case 'recv_timeout': {
          if (p.queue.length) return this.ret(p, p.queue.shift());
          p.state = 'waiting'; p.wait = 'msg'; p.wake = this.time + VM.toNum(A(0)); p.timeout = true; return;
        }
        case 'recv_nowait': return this.ret(p, p.queue.length ? p.queue.shift() : null);
        case 'file_read': return this.ret(p, this.read(A(0)));
        case 'file_write': return this.ret(p, this.write(A(0), String(A(1))));
        case 'file_list': return this.ret(p, this.list(A(0)));
        case 'file_delete': return this.ret(p, this.remove(A(0)));
        case 'file_mkdir': return this.ret(p, this.mkdir(A(0)));
        case 'file_exists': return this.ret(p, this.fs.has(normPath(A(0))));
        case 'file_rename': return this.ret(p, this.rename(A(0), A(1)));
        case 'file_stat': {
          const np = normPath(A(0));
          const e = this.fs.get(np);
          if (!e) return this.ret(p, null);
          return this.ret(p, { path: np, type: e.t, size: e.d ? e.d.length : 0, name: baseOf(np) });
        }
        case 'surface_create': return this.ret(p, VM.devCall(this.m, null, 'dev_surface_create', [this.id, VM.toNum(A(0)), VM.toNum(A(1))]));
        case 'surface_set': {
          VM.devCall(this.m, null, 'dev_charge', [this.id, p.pid]);
          const ok = VM.devCall(this.m, null, 'dev_surface_set', [this.id, VM.toNum(A(0)), A(1)]);
          VM.devCall(this.m, null, 'dev_charge', [this.id, 0]);
          return this.ret(p, ok);
        }
        case 'surface_3d': {
          VM.devCall(this.m, null, 'dev_charge', [this.id, p.pid]);
          const ok = VM.devCall(this.m, null, 'dev_surface_3d', [this.id, VM.toNum(A(0)), A(1), A(2)]);
          VM.devCall(this.m, null, 'dev_charge', [this.id, 0]);
          return this.ret(p, ok);
        }
        case 'surface_resize': return this.ret(p, VM.devCall(this.m, null, 'dev_surface_resize', [this.id, VM.toNum(A(0)), VM.toNum(A(1)), VM.toNum(A(2))]));
        case 'surface_free': return this.ret(p, VM.devCall(this.m, null, 'dev_surface_free', [this.id, VM.toNum(A(0))]));
        case 'screen_size': return this.ret(p, [this.m.screen.w, this.m.screen.h]);
        case 'text_width': return this.ret(p, VM.devCall(this.m, null, 'dev_text_width', [String(A(0)), VM.toNum(A(1)) || 13, A(2), A(3)]));
        case 'register_app': this.apps.set(String(A(0)), p.pid); return this.ret(p, true);
        case 'app_pid': return this.ret(p, this.apps.get(String(A(0))) || 0);
        case 'report': p.result = A(0); p.err = A(1); return this.ret(p, true);
        case 'progress': p.done = VM.toNum(A(0)); p.work = VM.toNum(A(1)); return this.ret(p, true);
        case 'notify': if (this.onEvent) this.onEvent({ type: 'notify', title: String(A(0)), text: String(A(1)) }); return this.ret(p, true);
        case 'clipboard_set': this.clipboard = String(A(0)); return this.ret(p, true);
        case 'clipboard_get': return this.ret(p, this.clipboard);
        case 'bus_send': {
          const payload = { from: this.id, data: VM.cloneVal(A(1)) };
          VM.devCall(this.m, null, 'dev_charge', [this.id, p.pid]);
          const ok = VM.devCall(this.m, null, 'dev_bus_send', [this.id, String(A(0)), payload]);
          VM.devCall(this.m, null, 'dev_charge', [this.id, 0]);
          return this.ret(p, ok);
        }
        case 'set_budget': this.budget = Math.max(100, VM.toNum(A(0))); return this.ret(p, true);
        case 'set_rate': this.rate = Math.max(0.05, VM.toNum(A(0))); return this.ret(p, true);
        case 'set_limits': return this.ret(p, true);
        case 'config': return this.ret(p, this.config());
        case 'system_create': return this.ret(p, this.systemCreate(String(A(0)), A(1) || O([])));
        case 'system_list': return this.ret(p, this.sysOrder.map(id => this.systems.get(id)));
        case 'system_ctl': return this.ret(p, this.systemCtl(String(A(0)), String(A(1)), A(2)));
        case 'system_resize': return this.ret(p, VM.devCall(this.m, null, 'dev_resize', [String(A(0)), VM.toNum(A(1)), VM.toNum(A(2))]));
        case 'system_input': return this.ret(p, VM.devCall(this.m, null, 'dev_input', [String(A(0)), A(1)]));
        case 'system_info': return this.ret(p, VM.devCall(this.m, null, 'dev_machine_get', [String(A(0))]));
        case 'kernel_path': return this.ret(p, '/Systems/' + String(A(0)) + '/kernel.k');
        case 'ancestors': return this.ret(p, []);
        case 'set_grant': {
          const s = this.systems.get(String(A(0)));
          if (!s) return this.ret(p, false);
          s.grant = Math.max(100, VM.toNum(A(1)));
          const cp = this.procs.get(s.pid);
          if (cp) cp.quota = s.grant;
          return this.ret(p, true);
        }
        default:
          p.err = '未知的系统调用 ' + name;
          return this.ret(p, null);
      }
    }

    config() {
      const kids = this.sysOrder.map(id => this.systems.get(id));
      return { id: this.id, name: this.m.name, parent: null, time: this.time, rate: this.rate, budget: this.budget,
        memLimit: this.memLimit, memUsed: VM.devCall(this.m, null, 'dev_machine_mem', [this.id]),
        storageLimit: this.storageLimit, storageUsed: VM.devCall(this.m, null, 'dev_store_used', [this.id]),
        defaultQuota: this.defaultQuota, systems: kids, procs: this.order.length, kernelErr: this.kernelErr,
        step: this.stepCount, depth: 0 };
    }

    // ---------------------------------------------------------- 子系统
    seedChild(cid) {
      let n = 0;
      this.fs.forEach((e, k) => {
        if (k.startsWith('/sys/') || k.startsWith('/Demo/') || k.startsWith('/Documents/')) {
          if (e.t === 'f') { if (VM.devCall(this.m, null, 'dev_store_write', [cid, k, e.d])) n++; }
          else VM.devCall(this.m, null, 'dev_store_write', [cid, k + '/', '']);
        }
      });
      return n;
    }
    systemCreate(nm, opts) {
      const get = (k, d) => (opts && opts.get && opts.get(k) !== undefined && opts.get(k) !== null ? VM.toNum(opts.get(k)) : d);
      const cid = VM.devCall(this.m, null, 'dev_next_system_id', []);
      const w = get('w', 900), h = get('h', 560);
      const grant = get('grant', Math.floor(this.budget / 2));
      const mem = get('mem', Math.floor(this.memLimit / 4));
      const stor = get('storage', Math.floor(this.storageLimit / 4));
      VM.devCall(this.m, null, 'dev_machine_create', [O([['id', cid], ['name', nm], ['storage', 'sys/' + cid], ['mem', mem], ['storage', stor], ['w', w], ['h', h], ['seed', this.stepCount + 7]])]);
      this.seedChild(cid);
      const ksrc = this.read('/sys/kernel.k');
      if (ksrc === null) return { ok: false, err: '缺少内核源文件 /sys/kernel.k' };
      this.mkdir('/Systems/' + cid);
      this.write('/Systems/' + cid + '/system.json', VM.toJson({ id: cid, name: nm, grant, mem, storage: stor, w, h, created: this.time }));
      this.write('/Systems/' + cid + '/kernel.k', ksrc);
      const r = this.startCarrier(cid, nm, grant, mem, stor, w, h);
      if (!r.ok) return r;
      return { ok: true, id: cid, pid: r.pid };
    }
    startCarrier(cid, nm, grant, mem, stor, w, h) {
      const path = '/Systems/' + cid + '/kernel.k';
      const src = this.read(path);
      if (src === null) return { ok: false, err: '缺少内核源文件 ' + path };
      let code = null;
      const c = this.compileCache.get(path);
      if (c && c.src === src) code = c.code;
      const cn = this.cacheName(path);
      if (!code && this.read('/sys/cache/' + cn + '.src') === src && this.read('/sys/cache/' + cn + '.kc') !== null
        && this.read('/sys/cache/compiler.stamp') === this.compilerSrc) {
        code = this.read('/sys/cache/' + cn + '.kc');
        this.compileCache.set(path, { src, code });
      }
      if (!code) {
        if (!this.compilerPid) return { ok: false, err: '编译器不可用' };
        const job = { id: this.jobSeq++, kind: 'carrier', path, name: 'carrier:' + cid, args: [], requester: 0, src,
          out: '/sys/cache/' + cn + '.kc', sys: cid, grant, mem, storage: stor, w, h, sysname: nm };
        this.jobs.set(job.id, job);
        this.deliver(this.compilerPid, { cmd: 'compile', src, out: job.out, job: job.id }, 0);
        this.systems.set(cid, { id: cid, name: nm, pid: 0, state: 'starting', grant, mem, storage: stor, w, h, kernel: path, err: null });
        this.sysOrder.push(cid);
        return { ok: true, pending: true };
      }
      const ccfg = { id: cid, name: nm, parent: this.id, grant, budget: grant, mem, storage: stor, w, h, depth: 1 };
      const r = VM.devCall(this.m, null, 'dev_proc_create', [this.id, code, 'carrier:' + cid, true, [objFrom(ccfg)]]);
      if (!r.get('ok')) {
        this.systems.set(cid, { id: cid, name: nm, pid: 0, state: 'error', grant, mem, storage: stor, w, h, kernel: path, err: r.get('err') });
        if (!this.sysOrder.includes(cid)) this.sysOrder.push(cid);
        return { ok: false, err: r.get('err') };
      }
      const pid = r.get('pid');
      const p = this.addProc(pid, 'carrier:' + cid, path, 'carrier', 0);
      p.quota = grant; p.sys = cid;
      this.systems.set(cid, { id: cid, name: nm, pid, state: 'running', grant, mem, storage: stor, w, h, kernel: path, err: null });
      if (!this.sysOrder.includes(cid)) this.sysOrder.push(cid);
      return { ok: true, pid };
    }
    handleCarrierJob(job, code) {
      const cid = job.sys;
      const ccfg = objFrom({ id: cid, name: job.sysname, parent: this.id, grant: job.grant, budget: job.grant,
        mem: job.mem, storage: job.storage, w: job.w, h: job.h, depth: 1 });
      const r = VM.devCall(this.m, null, 'dev_proc_create', [this.id, code, 'carrier:' + cid, true, [ccfg]]);
      const s = this.systems.get(cid);
      if (!r.get('ok')) { if (s) { s.state = 'error'; s.err = r.get('err'); } return; }
      const p = this.addProc(r.get('pid'), 'carrier:' + cid, job.path, 'carrier', 0);
      p.quota = job.grant; p.sys = cid;
      if (s) { s.pid = p.pid; s.state = 'running'; s.err = null; }
    }
    killSystem(sid) {
      const s = this.systems.get(sid);
      if (!s) return;
      const cp = this.procs.get(s.pid);
      if (cp) { cp.state = 'ended'; VM.devCall(this.m, null, 'dev_proc_free', [this.id, cp.pid]); }
      VM.devCall(this.m, null, 'dev_machine_free', [sid]);
    }
    systemCtl(sid, cmd, arg) {
      const s = this.systems.get(sid);
      if (!s) return { ok: false, err: '没有这个子系统' };
      if (cmd === 'pause') { VM.devCall(this.m, null, 'dev_machine_set', [sid, O([['paused', true]])]); s.state = 'paused'; return { ok: true }; }
      if (cmd === 'resume') { VM.devCall(this.m, null, 'dev_machine_set', [sid, O([['paused', false]])]); s.state = 'running'; return { ok: true }; }
      if (cmd === 'step') {
        const info = VM.devCall(this.m, null, 'dev_machine_get', [sid]);
        if (!info || !info.get('paused')) return { ok: false, err: '只能单步已暂停的子系统' };
        VM.devCall(this.m, null, 'dev_machine_set', [sid, O([['stepReq', true]])]);
        return { ok: true };
      }
      if (cmd === 'rate') { VM.devCall(this.m, null, 'dev_machine_set', [sid, O([['rate', Math.max(0.05, VM.toNum(arg))]])]); return { ok: true }; }
      if (cmd === 'grant') {
        s.grant = Math.max(100, VM.toNum(arg));
        const cp = this.procs.get(s.pid);
        if (cp) cp.quota = s.grant;
        return { ok: true };
      }
      if (cmd === 'stop' || cmd === 'shutdown') {
        this.killSystem(sid); this.systems.delete(sid);
        this.sysOrder = this.sysOrder.filter(x => x !== sid);
        return { ok: true };
      }
      if (cmd === 'restart') {
        this.killSystem(sid);
        const { name: nm, grant, mem, storage: stor, w, h } = s;
        this.systems.delete(sid);
        this.sysOrder = this.sysOrder.filter(x => x !== sid);
        VM.devCall(this.m, null, 'dev_machine_create', [O([['id', sid], ['name', nm], ['storage', 'sys/' + sid], ['mem', mem], ['storage', stor], ['w', w], ['h', h], ['seed', this.stepCount + 11]])]);
        this.fs.forEach((e, k) => {
          if (k.startsWith('/Systems/' + sid + '/')) {
            if (e.t === 'f') VM.devCall(this.m, null, 'dev_store_write', [sid, k, e.d]);
            else VM.devCall(this.m, null, 'dev_store_write', [sid, k + '/', '']);
          }
        });
        return this.startCarrier(sid, nm, grant, mem, stor, w, h);
      }
      if (cmd === 'snapshot') {
        const text = VM.devCall(this.m, null, 'dev_machine_save', [sid]);
        if (text === null) return { ok: false, err: '无法保存快照' };
        const path = arg ? String(arg) : '/Snapshots/' + sid + '-' + this.stepCount + '.snap';
        if (!this.write(path, text)) return { ok: false, err: '存储配额不足，无法写入快照' };
        return { ok: true, path, size: text.length };
      }
      if (cmd === 'restore') {
        const text = this.read(String(arg));
        if (text === null) return { ok: false, err: '找不到快照文件 ' + arg };
        this.killSystem(sid);
        const r = VM.devCall(this.m, null, 'dev_machine_load', [text, this.m, null, O([['id', sid], ['storage', 'sys/' + sid]])]);
        if (r === null) return { ok: false, err: '快照无法恢复' };
        this.rebind(sid, s);
        return { ok: true };
      }
      if (cmd === 'fork') {
        const text = this.read(String(arg));
        if (text === null) return { ok: false, err: '找不到快照文件 ' + arg };
        const nid = VM.devCall(this.m, null, 'dev_next_system_id', []);
        const r = VM.devCall(this.m, null, 'dev_machine_load', [text, this.m, null, O([['id', nid], ['suffix', '@' + nid], ['storage', 'sys/' + nid]])]);
        if (r === null) return { ok: false, err: '快照无法分叉' };
        const info = VM.devCall(this.m, null, 'dev_machine_get', [nid]);
        const carrier = info ? info.get('owner') : 0;
        const p = this.addProc(carrier, 'carrier:' + nid, '/Systems/' + sid + '/kernel.k', 'carrier', 0);
        p.quota = s.grant; p.sys = nid;
        const nm = s.name + '（分叉）';
        this.systems.set(nid, { id: nid, name: nm, pid: carrier, state: 'running', grant: s.grant, mem: s.mem,
          storage: s.storage, w: s.w, h: s.h, kernel: '/Systems/' + sid + '/kernel.k', err: null });
        this.sysOrder.push(nid);
        this.mkdir('/Systems/' + nid);
        this.write('/Systems/' + nid + '/kernel.k', this.read('/Systems/' + sid + '/kernel.k'));
        this.write('/Systems/' + nid + '/system.json', VM.toJson({ id: nid, name: nm, grant: s.grant, mem: s.mem, storage: s.storage, w: s.w, h: s.h, created: this.time, forkOf: sid }));
        return { ok: true, id: nid };
      }
      return { ok: false, err: '未知命令 ' + cmd };
    }
    rebind(sid, s) {
      const info = VM.devCall(this.m, null, 'dev_machine_get', [sid]);
      if (!info) return;
      const owner = info.get('owner');
      if (owner && !this.procs.has(owner)) {
        const p = this.addProc(owner, 'carrier:' + sid, '/Systems/' + sid + '/kernel.k', 'carrier', 0);
        p.sys = sid;
      }
      const cp = this.procs.get(owner);
      if (cp) cp.quota = s.grant;
      s.pid = owner; s.state = 'running'; s.err = null;
    }

    // ---------------------------------------------------------- 输入与总线
    pollInput() {
      let n = 0;
      while (n < 64) {
        const ev = VM.devCall(this.m, null, 'dev_poll_input', [this.id]);
        if (ev === null) break;
        if (this.onInput) this.onInput(ev);
        n++;
      }
    }
    pollBus() {
      let n = 0;
      while (n < 64) {
        const m = VM.devCall(this.m, null, 'dev_poll_bus', [this.id]);
        if (m === null) break;
        this.routeBus(m);
        n++;
      }
    }
    routeBus(m) {
      const d = m.get('data');
      if (!d) return;
      const payload = d.get('data');
      const from = d.get('from');
      if (!payload) return;
      if (payload.get && payload.get('pid') !== undefined && payload.get('pid') !== null) {
        const pid = VM.toNum(payload.get('pid'));
        if (this.procs.has(pid)) { this.deliver(pid, payload.get('body'), 0); return; }
      }
      if (payload.get && payload.get('app')) {
        const ap = this.apps.get(String(payload.get('app')));
        if (ap && this.procs.has(ap)) { this.deliver(ap, payload.get('body'), 0); return; }
      }
      if (this.onBus) this.onBus(from, payload);
    }
    drainQueue() {
      let n = 0;
      while (n < 64 && this.kq.length) {
        const m = this.kq.shift();
        const d = m.data;
        if (!d) continue;
        const job = d.get ? d.get('job') : d.job;
        if (job !== undefined && job !== null) this.handleCompileReply({ job, ok: d.get ? d.get('ok') : d.ok, err: d.get ? d.get('err') : d.err });
        n++;
      }
    }

    // ---------------------------------------------------------- 调度
    nextReady() {
      const n = this.order.length;
      if (!n) return null;
      for (let s = 0; s < n; s++) {
        const idx = this.rr % n;
        this.rr++;
        const p = this.procs.get(this.order[idx]);
        if (p && p.state === 'ready' && !p.stepDone) return p;
      }
      return null;
    }
    runProcess(p, left) {
      const q = Math.min(p.quota - p.used, left);
      if (q <= 0) { p.stepDone = true; return; }
      if (p.native) {
        if (p.native.slice) { const used = p.native.slice(q); p.used += used || 0; p.total += used || 0; p.own += used || 0; }
        p.stepDone = true;
        return;
      }
      const before = VM.devCall(this.m, null, 'dev_proc_info', [this.id, p.pid]);
      const usedBefore = before ? before.get('used') : 0;
      const r = VM.devCall(this.m, null, 'dev_run', [this.id, p.pid, q]);
      const after = VM.devCall(this.m, null, 'dev_proc_info', [this.id, p.pid]);
      if (after) {
        const own = after.get('used') - usedBefore;
        p.own += own; p.used += own; p.total = after.get('total');
        const inner = Math.max(0, (r.get('used') || 0) - own);
        p.inner += inner; p.used += inner;
      }
      const st = r.get('st');
      if (st === 'budget') { if (p.used >= p.quota) p.stepDone = true; return; }
      if (st === 'syscall') { this.handleSyscall(p, r.get('name'), r.get('args')); return; }
      if (st === 'halt') { this.finish(p, 'ended', null); return; }
      if (st === 'error') { this.finish(p, 'error', r.get('msg')); return; }
      if (st === 'killed') { this.finish(p, 'ended', null); return; }
      if (st === 'yield') { p.stepDone = true; return; }
    }
    step(dt) {
      if (this.paused) {
        if (!this.stepReq) return;
        this.stepReq = false;
      }
      this.time += dt * this.rate;
      this.m.time = this.time;
      this.stepCount++;
      VM.devCall(this.m, null, 'dev_reset_used', [this.id]);
      this.drainQueue();
      this.pollInput();
      this.pollBus();
      this.wakeTimers();
      for (const pid of this.order) { const p = this.procs.get(pid); p.used = 0; p.stepDone = false; }
      let guard = 0;
      while (guard++ < 1024) {
        const left = Math.min(this.budget, VM.budgetLeft());
        if (left <= 0) break;
        const p = this.nextReady();
        if (!p) break;
        this.runProcess(p, left);
      }
      if (this.order.length > 40) {
        let removed = 0;
        for (let i = 0; i < this.order.length && removed < 10; ) {
          const p = this.procs.get(this.order[i]);
          if (p && p.state === 'ended' && !p.native) { this.procs.delete(p.pid); this.order.splice(i, 1); removed++; }
          else i++;
        }
      }
    }
    // 原生应用把自己的工作记入逻辑预算
    chargeWork(pid, units) {
      const p = this.procs.get(pid);
      VM.charge(units);
      if (p) { p.used += units; p.total += units; p.own += units; }
    }
  }

  // 宿主对象 -> 语言值（普通对象转为 Map），保证 K 语言程序可以按名字访问
  function toVM(v) {
    if (Array.isArray(v)) return v.map(toVM);
    if (v instanceof Map) return v;
    if (v && typeof v === 'object') { const m = new Map(); for (const k of Object.keys(v)) m.set(k, toVM(v[k])); return m; }
    return v;
  }

  function objFrom(o) {
    const m = new Map();
    for (const k of Object.keys(o)) m.set(k, o[k]);
    return m;
  }

  root.RootKernel = RootKernel;
  root.RootKernel.normPath = normPath;
  root.RootKernel.parentOf = parentOf;
  root.RootKernel.baseOf = baseOf;
  root.RootKernel.objFrom = objFrom;
  root.RootKernel.toVM = toVM;
  if (typeof module !== 'undefined' && module.exports) module.exports = RootKernel;
})(typeof window !== 'undefined' ? window : globalThis);
