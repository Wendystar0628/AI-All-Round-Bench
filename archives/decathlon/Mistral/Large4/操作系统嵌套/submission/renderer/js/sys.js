/* 宿主系统核心（纯逻辑，不依赖 DOM，可在 node 下测试）。
 * World 管理系统树；根系统由宿主直接实现，每个非根系统由父系统中的
 * "承载进程"运行内核程序（MiniLang 编写，存放在父系统文件系统里）。
 * 所有进程状态均为可 JSON 序列化数据，因此子树可整体快照/恢复/分叉。
 */
(function (root, factory) {
  const M = factory(typeof module !== 'undefined' && module.exports ? (function(){ try { return require('./vm.js'); } catch (e) { return require('./js/vm.js'); } })() : root.MiniLang);
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
  root.SysCore = M;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (MiniLang) {
  'use strict';

  const TICK_DT = 0.05;          // 每个逻辑步 0.05 虚拟秒
  const ROOT_BUDGET = 120000;     // 根系统每逻辑步总预算（逻辑单位）
  const DEFAULT_GRANT = 30000;   // 默认拨付给每个直属子系统承载进程的额度上限
  const DEFAULT_MEM = 64 * 1024 * 1024;
  const DEFAULT_STORAGE = 256 * 1024 * 1024;

  let UID = 1;
  const uid = (p) => p + (UID++);

  // ---------------- 虚拟文件系统 ----------------
  function fsNode(name, type, content) {
    return { name, type, content: content || '', children: type === 'dir' ? {} : null, mtime: 0 };
  }
  function fsGet(root, path) {
    const parts = path.split('/').filter(Boolean);
    let n = root;
    for (const p of parts) {
      if (!n || n.type !== 'dir' || !n.children[p]) return null;
      n = n.children[p];
    }
    return n;
  }
  function fsEnsureDir(root, path) {
    const parts = path.split('/').filter(Boolean);
    let n = root;
    for (const p of parts) {
      if (!n.children[p]) n.children[p] = fsNode(p, 'dir');
      n = n.children[p];
      if (n.type !== 'dir') return null;
    }
    return n;
  }
  function fsList(root, path) {
    const n = fsGet(root, path);
    if (!n || n.type !== 'dir') return null;
    return Object.values(n.children).map(c => ({ name: c.name, type: c.type, size: c.type === 'file' ? (c.content || '').length : 0 }));
  }
  function fsWrite(root, path, content) {
    const parts = path.split('/').filter(Boolean);
    const name = parts.pop();
    const dir = fsEnsureDir(root, '/' + parts.join('/'));
    if (!dir) return { ok: false, err: '目录不存在' };
    const old = dir.children[name];
    dir.children[name] = fsNode(name, 'file', String(content));
    dir.children[name].mtime = Date.now();
    return { ok: true, existed: !!old };
  }
  function fsRead(root, path) {
    const n = fsGet(root, path);
    if (!n) return { ok: false, err: '文件不存在: ' + path };
    if (n.type !== 'file') return { ok: false, err: '是目录: ' + path };
    return { ok: true, content: n.content };
  }
  function fsDelete(root, path) {
    const parts = path.split('/').filter(Boolean);
    const name = parts.pop();
    const dir = fsGet(root, '/' + parts.join('/'));
    if (!dir || dir.type !== 'dir' || !dir.children[name]) return { ok: false, err: '不存在: ' + path };
    const node = dir.children[name];
    if (node.type === 'dir' && Object.keys(node.children).length > 0) return { ok: false, err: '目录非空' };
    delete dir.children[name];
    return { ok: true };
  }
  function fsMkdir(root, path) { const n = fsEnsureDir(root, path); return n ? { ok: true } : { ok: false, err: '失败' }; }
  function fsRename(root, oldPath, newPath) {
    const parts = oldPath.split('/').filter(Boolean);
    const name = parts.pop();
    const dir = fsGet(root, '/' + parts.join('/'));
    if (!dir || !dir.children[name]) return { ok: false, err: '不存在' };
    const np = newPath.split('/').filter(Boolean);
    const nn = np.pop();
    const nd = fsEnsureDir(root, '/' + np.join('/'));
    if (!nd) return { ok: false, err: '目标目录不存在' };
    nd.children[nn] = dir.children[name];
    nd.children[nn].name = nn;
    delete dir.children[name];
    return { ok: true };
  }
  function fsCopy(srcRoot, srcPath, dstRoot, dstPath) {
    const n = fsGet(srcRoot, srcPath);
    if (!n) return { ok: false, err: '源不存在' };
    function clone(nn) {
      const c = fsNode(nn.name, nn.type, nn.content);
      if (nn.type === 'dir') { c.children = {}; for (const k of Object.keys(nn.children)) c.children[k] = clone(nn.children[k]); }
      return c;
    }
    const parts = dstPath.split('/').filter(Boolean);
    const name = parts.pop();
    const dir = fsEnsureDir(dstRoot, '/' + parts.join('/'));
    if (!dir) return { ok: false, err: '目标目录不存在' };
    dir.children[name] = clone(n);
    dir.children[name].name = name;
    return { ok: true, overwritten: true };
  }
  function fsSize(node) {
    if (node.type === 'file') return (node.content || '').length;
    let s = 0; for (const k of Object.keys(node.children)) s += fsSize(node.children[k]);
    return s;
  }

  // ---------------- 系统实例 ----------------
  class System {
    constructor(world, parent, name) {
      this.world = world;
      this.id = uid('sys');
      this.parent = parent;           // System 或 null（根）
      this.name = name;
      this.children = [];
      this.isRoot = !parent;
      this.state = 'running';         // running | paused | closed
      this.kernelError = null;
      this.clock = 0;
      this.rate = 1;
      this.budget = ROOT_BUDGET;      // 本系统每步总预算
      this.grant = DEFAULT_GRANT;     // 父系统拨付上限（承载进程额度）
      this.memQuota = DEFAULT_MEM;
      this.storageQuota = DEFAULT_STORAGE;
      this.memUsed = 0;
      this.usedOfParent = 0;          // 本步实际获得（读数）
      this.fs = fsNode('', 'dir');
      this.inbox = [];                // 宿主 -> 内核 的事件队列
      this.programs = {};             // progId -> compiled（宿主侧缓存，快照时按 id 序列化源码）
      this.programSrc = {};           // progId -> 源码（快照用）
      this.kernelProc = null;         // {state, progId} 承载进程（仅非根）
      this.display = { ops: {}, scene: {} };  // winKey -> 最近提交的绘制数据
      this.projections = [];          // 投送登记（宿主侧）
      this.subscriptions = [];        // 图表订阅
      this.notifications = [];
      this.settings = { wallpaper: 'aurora', accent: '#7c5cff', scale: 1, sysName: name };
      this.snapshots = {};            // name -> serialized
      this.counter = 0;               // 本系统内子系统命名由 world 全局计数
      this.createdAt = Date.now();
    }
    get path() {
      const parts = [];
      let s = this;
      while (s && !s.isRoot) { parts.unshift(s.name); s = s.parent; }
      return '/' + parts.join('/');
    }
    // 序列化（快照用）
    serialize() {
      const s = this;
      return JSON.parse(JSON.stringify({
        id: s.id, name: s.name, parentId: s.parent ? s.parent.id : null,
        state: s.state, clock: s.clock, rate: s.rate, budget: s.budget, grant: s.grant,
        memQuota: s.memQuota, storageQuota: s.storageQuota, memUsed: s.memUsed,
        fs: s.fs, inbox: s.inbox, programSrc: s.programSrc,
        kernelProc: s.kernelProc, display: s.display, settings: s.settings,
        kernelError: s.kernelError, subscriptions: s.subscriptions, notifications: s.notifications,
        snapshots: s.snapshots
      }));
    }
    static deserialize(world, data, parent) {
      const s = new System(world, parent, data.name);
      Object.assign(s, {
        id: data.id, state: data.state, clock: data.clock, rate: data.rate,
        budget: data.budget, grant: data.grant, memQuota: data.memQuota,
        storageQuota: data.storageQuota, memUsed: data.memUsed, fs: data.fs,
        inbox: data.inbox || [], programSrc: data.programSrc || {},
        kernelProc: data.kernelProc || null, display: data.display || { ops: {}, scene: {} },
        settings: data.settings || s.settings, kernelError: data.kernelError || null,
        subscriptions: data.subscriptions || [], notifications: data.notifications || [],
        snapshots: data.snapshots || {}
      });
      // 重新编译内核程序
      if (s.kernelProc) {
        try {
          const src = s.programSrc[s.kernelProc.progId];
          const prog = MiniLang.compile(src);
          s.programs[s.kernelProc.progId] = prog;
        } catch (e) { s.kernelError = '内核编译失败: ' + e.message; s.state = 'error'; }
      }
      return s;
    }
  }

  // ---------------- 世界 ----------------
  class World {
    constructor() {
      this.systems = new Map();
      this.root = new System(this, null, 'outer');
      this.root.id = 'outer';
      this.systems.set('outer', this.root);
      this.innerCounter = 0;
      this.listeners = {};
      this.tickCount = 0;
      this.chartSubs = [];   // {id, sysId, workbookId, range, labelCol, seriesCols, procPid}
    }
    on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
    off(ev, fn) { const l = this.listeners[ev]; if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } }
    emit(ev, ...a) { (this.listeners[ev] || []).forEach(f => { try { f(...a); } catch (e) { console.error(e); } }); }

    nextInnerName() { this.innerCounter++; return 'inner-' + this.innerCounter; }

    allSystems() { return [...this.systems.values()]; }
    get(id) { return this.systems.get(id); }

    // 创建子系统：内核源文件写入父系统文件系统
    createSubsystem(parent, kernelSrc, seedFiles) {
      const name = this.nextInnerName();
      const sys = new System(this, parent, name);
      this.systems.set(sys.id, sys);
      parent.children.push(sys);
      // 内核源文件放入父系统 FS
      const dirPath = '/System/' + name;
      fsMkdir(parent.fs, dirPath);
      fsWrite(parent.fs, dirPath + '/kernel.mos', kernelSrc);
      // 子系统自身 FS 预置文件
      for (const [p, c] of Object.entries(seedFiles || {})) {
        const parts = p.split('/').filter(Boolean);
        fsEnsureDir(sys.fs, '/' + parts.slice(0, -1).join('/'));
        fsWrite(sys.fs, p, c);
      }
      // 创建承载进程（父系统中的内核进程）；程序同时登记在父系统，便于父内核调度与快照
      const progId = uid('prog');
      sys.programSrc[progId] = kernelSrc;
      if (parent) { parent.programSrc[progId] = kernelSrc; }
      try {
        const prog = MiniLang.compile(kernelSrc);
        sys.programs[progId] = prog;
        if (parent) parent.programs[progId] = prog;
        sys.kernelProc = { progId, state: MiniLang.makeProcState(), sysId: sys.id, kind: 'kernel' };
        sys.kernelProc.state.globals.K = makeKernelSyscalls(this, sys);
        sys.kernelProc.state.globals.SYSID = sys.id;
        sys.inbox.push({ type: 'boot', budget: sys.budget, grant: sys.grant });
        // 登记进父内核进程表（父内核据此调度本承载进程）
        if (parent && parent.kernelProc && parent.kernelProc.state.globals.procs) {
          const g = parent.kernelProc.state.globals;
          const pid = g.nextPid || 1;
          g.nextPid = pid + 1;
          g.procs[String(pid)] = { pid, name: 'kernel:' + sys.name, progId, state: sys.kernelProc.state, msgs: [], quota: 0, status: 'ready', kind: 'kernel', sysId: sys.id, createdAt: 0, err: null, lastRun: 'ready' };
        }
      } catch (e) {
        sys.kernelError = '内核编译失败: ' + e.message;
        sys.state = 'error';
      }
      this.emit('change');
      return sys;
    }

    closeSystem(sys) {
      // 停止整棵子树
      const tree = this.subtree(sys);
      for (const s of tree) {
        s.state = 'closed';
        this.systems.delete(s.id);
        if (s.parent) {
          const i = s.parent.children.indexOf(s);
          if (i >= 0) s.parent.children.splice(i, 1);
        }
      }
      this.emit('change');
    }
    subtree(sys) {
      const out = [sys];
      for (const c of [...sys.children]) out.push(...this.subtree(c));
      return out;
    }
    pause(sys) { sys.state = 'paused'; this.emit('change'); }
    resume(sys) { if (sys.state === 'paused') sys.state = 'running'; this.emit('change'); }
    setRate(sys, r) { sys.rate = r; this.emit('change'); }
    setGrant(sys, g) { sys.grant = g; this.emit('change'); }
    setBudget(sys, b) { sys.budget = b; this.emit('change'); }

    restartSystem(sys) {
      // 重新载入父系统中的内核源文件，重置进程与显示，保留文件
      const parent = sys.parent;
      const kpath = '/System/' + sys.name + '/kernel.mos';
      const r = fsRead(parent.fs, kpath);
      const src = r.ok ? r.content : sys.programSrc[sys.kernelProc && sys.kernelProc.progId] || '';
      sys.kernelProc = null;
      sys.kernelError = null;
      sys.inbox = [];
      sys.display = { ops: {}, scene: {} };
      const progId = uid('prog');
      sys.programSrc[progId] = src;
      try {
        sys.programs[progId] = MiniLang.compile(src);
        sys.kernelProc = { progId, state: MiniLang.makeProcState() };
        sys.kernelProc.state.globals.K = makeKernelSyscalls(this, sys);
        sys.kernelProc.state.globals.SYSID = sys.id;
        sys.inbox.push({ type: 'boot', budget: sys.budget, grant: sys.grant });
        sys.state = 'running';
      } catch (e) {
        sys.kernelError = '内核编译失败: ' + e.message;
        sys.state = 'error';
      }
      this.emit('change');
    }

    // 为直属子系统创建快照（保存到父系统文件）
    createSnapshot(sys, name) {
      const data = this.subtree(sys).map(s => s.serialize());
      const snap = { name, at: sys.clock, tree: data };
      sys.snapshots[name] = JSON.parse(JSON.stringify(snap));
      fsWrite(sys.parent.fs, '/System/' + sys.name + '/snapshots/' + name + '.snap.json', JSON.stringify(snap));
      this.emit('change');
      return snap;
    }
    // 恢复到原实例
    restoreSnapshot(sys, name) {
      const snap = sys.snapshots[name];
      if (!snap) return false;
      this._loadTree(snap, sys.parent, sys);
      this.emit('change');
      return true;
    }
    // 从快照分叉出独立新子树
    forkSnapshot(parent, snapData) {
      const name = this.nextInnerName();
      const sys = this._buildFromSnap(parent, snapData, name);
      this.emit('change');
      return sys;
    }
    _loadTree(snap, parent, anchor) {
      // 移除现有子树
      this.closeSystem(anchor);
      this._buildFromSnap(parent, snap, anchor.name);
    }
    _buildFromSnap(parent, snap, forceName) {
      const rootData = snap.tree.find(d => d.parentId === (parent ? parent.id : null) && d.name === (forceName || snap.tree[0].name)) || snap.tree[0];
      const map = {};
      const resolveP = (d) => d.parentId ? (map[d.parentId] || (parent && d.parentId === parent.id ? parent : null)) : parent;
      for (const d of snap.tree) {
        const p = resolveP(d);
        const s = System.deserialize(this, d, p);
        if (d === rootData && forceName) s.name = forceName;
        map[d.id] = s;
        this.systems.set(s.id, s);
        if (p) p.children.push(s);
      }
      for (const d of snap.tree) {
        const s = map[d.id];
        s.parent = resolveP(d);
      }
      return map[rootData.id];
    }

    // 跨层投递消息到某系统内核 inbox
    deliver(sysId, msg) {
      const s = this.systems.get(sysId);
      if (!s) return false;
      s.inbox.push(msg);
      this.wakeKernel(s);
      return true;
    }
    wakeKernel(sys) {
      const kp = sys.kernelProc;
      if (kp && kp.state.status === 'blocked' && kp.state.wait && kp.state.wait.kind === 'idle') {
        kp.state.status = 'ready'; kp.state.wait = null;
      }
    }

    // 根时钟驱动：每个逻辑步
    tick() {
      this.tickCount++;
      const root = this.root;
      if (root.state !== 'running') return;
      root.clock += TICK_DT * root.rate;
      root.usedOfParent = 0;
      let remaining = root.budget;
      // 宿主根应用消费（电子表格重算、文件操作等由 UI 层申报）
      const hostCost = this.pendingHostCost || 0;
      this.pendingHostCost = 0;
      remaining -= hostCost;
      // 分配给直属子系统承载进程
      const kids = root.children.filter(c => c.state === 'running' || c.state === 'paused');
      for (const c of kids) {
        const g = Math.min(c.grant, Math.max(0, remaining));
        remaining -= g;
        this.runChild(c, g, TICK_DT * root.rate);
      }
      this.emit('tick');
    }

    // 运行某子系统的承载进程（内核）一个逻辑步
    runChild(sys, units, parentDt, force) {
      if (!force && (sys.state !== 'running' || sys.kernelError)) { sys.usedOfParent = 0; return; }
      const kp = sys.kernelProc;
      if (!kp) return;
      // 推送 tick 事件
      sys.inbox.push({ type: 'tick', dt: parentDt * sys.rate });
      this.wakeKernel(sys);
      const prog = sys.programs[kp.progId];
      if (!prog) { sys.kernelError = '内核程序丢失'; return; }
      const before = kp.state.ip;
      const r = MiniLang.run(kp.state, prog, units, makeKernelSyscallDispatcher(this, sys, kp));
      sys.usedOfParent = r.units;
      if (kp.state.globals && typeof kp.state.globals.clock === 'number') sys.clock = kp.state.globals.clock;
      if (r.status === 'error') {
        sys.kernelError = kp.state.err || '内核运行错误';
        sys.state = 'error';
        this.emit('kernelError', sys);
      }
      this.emit('tickSys', sys);
    }

    // 单步一个暂停的子系统
    stepSystem(sys) {
      if (sys.state !== 'paused') return;
      const parent = sys.parent;
      const pdt = TICK_DT * (parent ? parent.rate : 1);
      this.runChild(sys, Math.min(sys.grant, sys.budget || DEFAULT_GRANT), pdt, true);
      this.emit('tick');
    }

    chargeHost(cost) { this.pendingHostCost = (this.pendingHostCost || 0) + cost; }
  }

  // ---------------- 内核（承载进程）的宿主原语 hw_* ----------------
  function makeKernelSyscalls(world, sys) {
    const K = {};
    const reg = (name) => { K[name] = { __sys: 'hw_' + name }; };
    ['poll', 'run', 'wake', 'setwait', 'spawnFile', 'kill', 'takeSysreqs', 'clock', 'emit', 'emit3d',
      'fsRead', 'fsWrite', 'fsList', 'fsMkdir', 'fsDelete', 'fsExists', 'fsRename', 'fsCopy', 'fsSize',
      'yield', 'rand', 'charge', 'memUsed', 'log', 'bootInfo', 'setClock', 'sysctl', 'project', 'unproject', 'deliver', 'compileSrc'].forEach(reg);
    return K;
  }

  // 内核 syscall 分发：hw_ 前缀直接由宿主执行
  function makeKernelSyscallDispatcher(world, sys, kp) {
    return function (name, args) {
      if (!name.startsWith('hw_')) return { value: null, cost: 1 };
      const fn = HW[name.slice(3)];
      if (!fn) return { value: { ok: false, err: '未知宿主原语 ' + name }, cost: 1 };
      return fn(world, sys, kp, args);
    };
  }

  const HW = {
    poll(world, sys, kp) {
      const evs = sys.inbox.splice(0, sys.inbox.length);
      if (evs.length === 0) return { block: { kind: 'idle' }, cost: 1 };
      return { value: evs, cost: 2 + evs.length };
    },
    yield() { return { block: { kind: 'idle' }, cost: 1 }; },
    clock(world, sys) { return { value: sys.clock, cost: 1 }; },
    setClock(world, sys, kp, args) { sys.clock = Number(args[0]) || 0; return { value: true, cost: 1 }; },
    run(world, sys, kp, args) {
      const handle = args[0], units = Math.max(1, Math.floor(Number(args[1]) || 1));
      const progId = handle.progId;
      const prog = sys.programs[progId];
      if (!prog) { handle.state.status = 'error'; handle.state.err = '程序已丢失'; return { value: 'error', cost: units }; }
      if (handle.kind === 'kernel') {
        // 子系统承载进程：由父内核调度，宿主直接分发 hw_* 原语；推进其时钟事件
        const csys = world.get(handle.sysId);
        if (!csys) return { value: 'error', cost: 1 };
        if (csys.state !== 'running' && !args[2]) { handle.lastRun = csys.state; return { value: csys.state, cost: 1 }; }
        const tickDt = (kp.state.globals.tickDt || 0.05) * csys.rate;
        csys.inbox.push({ type: 'tick', dt: tickDt });
        world.wakeKernel(csys);
        const disp = makeKernelSyscallDispatcher(world, csys, { state: handle.state });
        const r = MiniLang.run(handle.state, prog, units, disp);
        handle.lastRun = r.status;
        csys.usedOfParent = r.units;
        if (typeof handle.state.globals.clock === 'number') csys.clock = handle.state.globals.clock;
        if (r.status === 'error') {
          handle.state.status = 'error';
          csys.kernelError = handle.state.err || '内核运行错误';
          csys.state = 'error';
          world.emit('kernelError', csys);
        }
        return { value: r.status, cost: r.units };
      }
      const disp = makeUserSyscallDispatcher(world, sys, handle);
      const r = MiniLang.run(handle.state, prog, units, disp);
      handle.lastRun = r.status;
      if (r.status === 'error') { handle.state.status = 'error'; }
      return { value: r.status, cost: r.units };
    },
    wake(world, sys, kp, args) {
      const handle = args[0], value = args[1];
      handle.state.status = 'ready';
      handle.state.wait = null;
      handle.state.stack.push(value === undefined ? null : value);
      return { value: true, cost: 2 };
    },
    spawnFile(world, sys, kp, args) {
      const path = String(args[0]);
      const r = fsRead(sys.fs, path);
      if (!r.ok) return { value: { ok: false, err: r.err }, cost: 5 + path.length };
      let prog;
      try { prog = MiniLang.compile(r.content); }
      catch (e) { return { value: { ok: false, err: '编译失败: ' + e.message }, cost: 10 + r.content.length }; }
      const progId = uid('prog');
      sys.programs[progId] = prog;
      sys.programSrc[progId] = r.content;
      const st = MiniLang.makeProcState();
      st.globals.K = makeUserSyscalls();
      const handle = { pid: 0, name: path, progId, state: st, msgs: [], quota: 0, memUsed: 0, status: 'ready', kind: 'user', createdAt: sys.clock, err: null, lastRun: 'ready' };
      // pid 由内核分配并写回 handle.pid；这里先给宿主侧句柄
      kp.state.globals.__pendingHandle = handle;
      return { value: { ok: true, handle, srcLen: r.content.length }, cost: 20 + Math.floor(r.content.length / 8) };
    },
    kill(world, sys, kp, args) {
      const handle = args[0];
      if (handle && handle.state) { handle.state.status = 'done'; handle.status = 'ended'; }
      return { value: true, cost: 3 };
    },
    takeSysreqs(world, sys, kp, args) {
      // 收集所有被阻塞在系统调用上的子进程请求
      const out = [];
      const procs = kp.state.globals.procs || {};
      for (const pid of Object.keys(procs)) {
        const h = procs[pid];
        if (h && h.state && h.state.status === 'blocked' && h.state.wait && h.state.wait.kind === 'sysreq') {
          out.push({ pid: h.pid, name: h.state.wait.name, args: h.state.wait.args, handle: h });
        }
      }
      return { value: out, cost: 2 + out.length * 2 };
    },
    emit(world, sys, kp, args) {
      const key = String(args[0]); const opsJson = String(args[1]);
      sys.display.ops[key] = JSON.parse(opsJson);
      sys.memUsed = recomputeMem(sys);
      world.emit('paint', sys.id, key);
      return { value: true, cost: 5 + Math.floor(opsJson.length / 16) };
    },
    emit3d(world, sys, kp, args) {
      const key = String(args[0]); const sceneJson = String(args[1]);
      sys.display.scene[key] = JSON.parse(sceneJson);
      sys.memUsed = recomputeMem(sys);
      world.emit('paint3d', sys.id, key);
      return { value: true, cost: 10 + Math.floor(sceneJson.length / 8) };
    },
    fsRead(world, sys, kp, args) {
      const r = fsRead(sys.fs, String(args[0]));
      return { value: r, cost: 3 + Math.floor((r.content || '').length / 32) };
    },
    fsWrite(world, sys, kp, args) {
      const r = fsWrite(sys.fs, String(args[0]), String(args[1]));
      sys.memUsed = recomputeMem(sys);
      return { value: r, cost: 3 + Math.floor(String(args[1]).length / 32) };
    },
    fsList(world, sys, kp, args) { return { value: fsList(sys.fs, String(args[0])) || { ok: false, err: '不存在' }, cost: 3 }; },
    fsMkdir(world, sys, kp, args) { return { value: fsMkdir(sys.fs, String(args[0])), cost: 3 }; },
    fsDelete(world, sys, kp, args) { return { value: fsDelete(sys.fs, String(args[0])), cost: 3 }; },
    fsExists(world, sys, kp, args) { return { value: !!fsGet(sys.fs, String(args[0])), cost: 2 }; },
    fsRename(world, sys, kp, args) { return { value: fsRename(sys.fs, String(args[0]), String(args[1])), cost: 4 }; },
    fsCopy(world, sys, kp, args) { return { value: fsCopy(sys.fs, String(args[0]), sys.fs, String(args[1])), cost: 8 }; },
    fsSize(world, sys, kp, args) { const n = fsGet(sys.fs, String(args[0])); return { value: n ? fsSize(n) : 0, cost: 3 }; },
    rand(world, sys, kp) {
      // 内核侧可快照的伪随机
      const g = kp.state.globals;
      g.__rng = (g.__rng === undefined ? 123456789 : g.__rng);
      g.__rng = (g.__rng * 1103515245 + 12345) % 2147483648;
      return { value: g.__rng / 2147483648, cost: 2 };
    },
    charge(world, sys, kp, args) { return { value: true, cost: Math.max(1, Math.floor(Number(args[0]) || 1)) }; },
    memUsed(world, sys) { return { value: sys.memUsed, cost: 1 }; },
    log(world, sys, kp, args) { world.emit('log', sys.id, String(args[0])); return { value: true, cost: 1 }; },
    bootInfo(world, sys, kp) { return { value: { sysId: sys.id, name: sys.name, parentId: sys.parent ? sys.parent.id : null }, cost: 1 }; },
    setwait(world, sys, kp, args) { if (args[0] && args[0].state) args[0].state.wait = args[1]; return { value: true, cost: 1 }; },
    sysctl(world, sys, kp, args) {
      const cmd = args[0] || {};
      const find = () => sys.children.find(c => c.id === cmd.target || c.name === cmd.target);
      let r = { ok: true };
      try {
        if (cmd.cmd === 'new') {
          const s = world.createSubsystem(sys, world.kernelTemplate, world.seedFiles);
          r.sysId = s.id; r.name = s.name;
        } else if (cmd.cmd === 'pause') { world.pause(find()); }
        else if (cmd.cmd === 'resume') { world.resume(find()); }
        else if (cmd.cmd === 'step') { world.stepSystem(find()); }
        else if (cmd.cmd === 'close') { world.closeSystem(find()); }
        else if (cmd.cmd === 'restart') { world.restartSystem(find()); }
        else if (cmd.cmd === 'rate') { world.setRate(find(), Number(cmd.value)); }
        else if (cmd.cmd === 'grant') { world.setGrant(find(), Number(cmd.value)); }
        else if (cmd.cmd === 'budget') { world.setBudget(sys, Number(cmd.value)); }
        else if (cmd.cmd === 'list') {
          r.children = sys.children.map(c => ({ id: c.id, name: c.name, state: c.state, clock: c.clock, rate: c.rate, grant: c.grant, used: c.usedOfParent, kernelError: c.kernelError, snaps: Object.keys(c.snapshots) }));
        }
        else if (cmd.cmd === 'snapshot') { world.createSnapshot(find(), String(cmd.value)); }
        else if (cmd.cmd === 'fork') { const s = world.forkSnapshot(sys, find().snapshots[String(cmd.value)]); r.sysId = s.id; }
        else { r = { ok: false, err: '未知命令 ' + cmd.cmd }; }
      } catch (e) { r = { ok: false, err: String(e.message || e) }; }
      return { value: r, cost: 10 };
    },
    project(world, sys, kp, args) {
      world.emit('project', sys.id, String(args[0]), String(args[1]));
      return { value: true, cost: 5 };
    },
    unproject(world, sys, kp, args) {
      world.emit('unproject', sys.id, String(args[0]));
      return { value: true, cost: 5 };
    },
    deliver(world, sys, kp, args) {
      // 内核向另一系统投递消息（跨层）
      const ok = world.deliver(String(args[0]), args[1]);
      return { value: ok, cost: 5 + Math.floor(JSON.stringify(args[1] || '').length / 64) };
    },
    compileSrc(world, sys, kp, args) {
      try { MiniLang.compile(String(args[0])); return { value: { ok: true }, cost: 10 + Math.floor(String(args[0]).length / 8) }; }
      catch (e) { return { value: { ok: false, err: String(e.message || e) }, cost: 10 }; }
    },
  };

  function recomputeMem(sys) {
    let m = fsSize(sys.fs) / 4;
    for (const k of Object.keys(sys.display.scene)) m += JSON.stringify(sys.display.scene[k]).length / 2;
    for (const k of Object.keys(sys.display.ops)) m += JSON.stringify(sys.display.ops[k]).length / 4;
    sys.memUsed = Math.floor(m);
    return sys.memUsed;
  }

  // ---------------- 子系统内用户程序的系统调用 K.* ----------------
  // 全部陷入内核：返回 block {kind:'sysreq'}
  function makeUserSyscalls() {
    const K = {};
    ['time', 'sleep', 'pid', 'spawn', 'kill', 'send', 'recv', 'fsRead', 'fsWrite', 'fsList',
      'fsMkdir', 'fsDelete', 'fsExists', 'fsRename', 'emit', 'emit3d', 'rand', 'log',
      'provide', 'call', 'sensors', 'control', 'registerWin', 'procList', 'sysInfo', 'notify',
      'sysctl', 'project', 'unproject', 'deliver', 'suspend', 'resume', 'setquota', 'compileSrc'].forEach(n => { K[n] = { __sys: n }; });
    return K;
  }
  function makeUserSyscallDispatcher(world, sys, handle) {
    return function (name, args) {
      return { block: { kind: 'sysreq', name, args, pid: handle.pid }, cost: 2 + JSON.stringify(args).length / 64 };
    };
  }

  return { World, System, TICK_DT, ROOT_BUDGET, DEFAULT_GRANT, fsGet, fsWrite, fsRead, fsList, fsMkdir, fsDelete, fsRename, fsCopy, fsSize, fsNode, recomputeMem };
});
