/* 宿主系统层：系统实例注册表、exec.* 原语实现、内存/存储配额链、跨系统消息、快照/恢复/分叉。
 * 宿主只提供执行环境、显示设备与原始输入；调度、消息、文件、窗口次序都由各系统的内核程序决定。
 */
(function (root) {
  'use strict';
  var NOS = root.NOS = root.NOS || {};
  var vm = NOS.vm;
  var VTaskRef = NOS.VTaskRef;

  var Host = NOS.Host = {
    systems: {}, list: [], root: null, counter: 0, progCache: new Map(), log: [],
    uidCounter: 1
  };

  var STEP = 1 / 60;   // 逻辑步长（秒）
  Host.STEP = STEP;

  function newSystemId() {
    Host.counter++;
    return 'inner-' + Host.counter;
  }

  function System(parent, opts) {
    this.uid = Host.uidCounter++;
    this.id = opts.id || newSystemId();
    this.name = opts.name || this.id;
    this.parent = parent || null;
    this.parentId = parent ? parent.id : null;
    this.depth = parent ? parent.depth + 1 : 0;
    this.children = [];
    this.kernelTask = null;
    this.kernelTid = 0;
    this.carrierPid = 0;
    this.surface = null;
    this.frame = null;
    this.views = {};
    this.scenes = {};
    this.inputQ = [];
    this.xQ = [];
    this.xHold = [];
    this.tasks = {};
    this.nextTid = 1;
    this.progs = {};
    this.time = 0;
    this.rate = 1;
    this.paused = false;
    this.state = 'running';
    this.budget = opts.budget || 20000;
    this.grant = opts.grant || 0;
    this.memLimit = opts.memLimit || (64 * 1024 * 1024);
    this.memGrant = opts.memGrant || 0;
    this.storageLimit = opts.storageLimit || (64 * 1024 * 1024);
    this.storageUsed = 0;
    this.memUsed = 0;
    this.stats = {};
    this.dirty = true;
    this.closing = false;
    this.epoch = 0;
  }
  Host.System = System;

  // ---------- 配额链 ----------
  function memAlloc(sys, n) {
    var s = sys;
    while (s) {
      var lim = s.memLimit;
      if (s.memGrant > 0 && s.memGrant < lim) lim = s.memGrant;
      if (s.memUsed + n > lim) return false;
      s = s.parent;
    }
    s = sys;
    while (s) { s.memUsed += n; s = s.parent; }
    return true;
  }
  function memFree(sys, n) {
    var s = sys;
    while (s) { s.memUsed = Math.max(0, s.memUsed - n); s = s.parent; }
  }
  function storageAlloc(sys, n) {
    var s = sys;
    while (s) {
      var lim = s.storageLimit;
      if (s.storageGrant > 0 && s.storageGrant < lim) lim = s.storageGrant;
      if (s.storageUsed + n > lim) return false;
      s = s.parent;
    }
    s = sys;
    while (s) { s.storageUsed += n; s = s.parent; }
    return true;
  }
  function storageFree(sys, n) {
    var s = sys;
    while (s) { s.storageUsed = Math.max(0, s.storageUsed - n); s = s.parent; }
  }
  NOS.memAlloc = memAlloc;
  NOS.memFree = memFree;
  Host.storageAlloc = storageAlloc;
  Host.storageFree = storageFree;

  // ---------- 程序缓存 ----------
  function loadProg(text, name) {
    if (text.charCodeAt(0) === 72 && text.substring(0, 5) === 'HASH:') {
      var nl = text.indexOf('\n');
      text = text.substring(nl + 1);
    }
    var key = text.length + ':' + (text.length > 40 ? text.substring(text.length - 40) : text);
    var p = Host.progCache.get(key);
    if (p) return p;
    p = JSON.parse(text);
    if (!p || p.v !== 1 || !p.nodes) throw new Error('可执行形式无效');
    Host.progCache.set(key, p);
    return p;
  }
  Host.loadProg = loadProg;

  function ownSysOf(task) { return task.ownSys || task.sys; }
  Host.ownSysOf = ownSysOf;

  // 任务句柄可能指向已经销毁的系统：返回 null，由调用方按“任务已结束”处理，
  // 这样父内核会正常结束对应的承载进程，而不是整个内核出错。
  function resolveTask(ref) {
    if (!ref || !(ref instanceof VTaskRef)) throw new Error('无效的任务句柄');
    var sys = Host.systems[ref.sys];
    if (!sys) return null;
    return sys.tasks[ref.tid] || null;
  }

  function deepCopy(v, seen) {
    if (v === null || typeof v !== 'object') return v;
    seen = seen || [];
    if (seen.indexOf(v) >= 0) return null;
    seen.push(v);
    if (Array.isArray(v)) { var r = []; for (var i = 0; i < v.length; i++) r.push(deepCopy(v[i], seen)); return r; }
    if (v instanceof NOS.VFn || v instanceof NOS.VBi || v instanceof NOS.VNs || v instanceof NOS.VFrame || v instanceof VTaskRef) return null;
    var o = {};
    for (var k in v) o[k] = deepCopy(v[k], seen);
    return o;
  }
  Host.deepCopy = deepCopy;

  function isPausedChain(sys) {
    var s = sys;
    while (s) { if (s.paused) return true; s = s.parent; }
    return false;
  }
  Host.isPausedChain = isPausedChain;

  // ---------- exec.* 实现 ----------
  var X = NOS.EXEC_IMPL;

  X.taskCreate = function (task, args) {
    var sys = ownSysOf(task);
    var text = args[0];
    if (typeof text !== 'string') throw new Error('taskCreate 需要可执行文本');
    var prog;
    try { prog = loadProg(text); } catch (e) { throw new Error('载入可执行形式失败：' + e.message); }
    var tid = sys.nextTid++;
    var t = vm.createTask(sys, prog, args[2] || prog.name, args[1] === undefined ? [] : args[1], tid);
    t.isKernel = !!args[3];
    t.ptime = sys.time;
    t.ownSys = null;
    sys.tasks[tid] = t;
    NOS.chargeMem(task, 64 + text.length);
    return new VTaskRef(tid, sys.id);
  };

  X.taskRun = function (task, args) {
    var t = resolveTask(args[0]);
    if (!t) return { status: 'done', used: 0, trap: null, err: null };
    var budget = Math.max(0, Math.floor(args[1]));
    var now = args[2];
    if (typeof now === 'number') t.ptime = now;
    // 预留额度：子任务的消耗计入本任务的拨付
    var fuel = task.fuel;
    if (fuel - budget < 0) budget = Math.max(0, fuel);
    if (budget <= 0) return { status: 'budget', used: 0, trap: null };
    var st = vm.run(t, budget);
    task.fuel -= st.used;
    task.steps += st.used;
    if (st.status === 'error' && t.isKernel) {
      var os = ownSysOf(t);
      Host.log.push({ sys: os.id, t: os.time, msg: '[' + os.name + '] 内核任务出错：' + (st.err ? (st.err.err + '（' + (st.err.code || '') + '）') : '') + ' 第 ' + t.line + ' 行' });
      if (Host.log.length > 400) Host.log.shift();
    }
    return st;
  };

  X.taskReturn = function (task, args) { var tr = resolveTask(args[0]); if (tr) vm.taskReturn(tr, args[1]); return 1; };
  X.taskFail = function (task, args) { var tf = resolveTask(args[0]); if (tf) vm.taskFail(tf, args[1], args[2]); return 1; };
  X.taskKill = function (task, args) {
    var t = resolveTask(args[0]);
    if (!t) return 1;
    vm.taskKill(t);
    var sys = t.sys;
    if (sys.tasks[t.tid]) {
      memFree(sys, t.mem);
      t.mem = 0;
      delete sys.tasks[t.tid];
    }
    return 1;
  };
  X.taskInfo = function (task, args) {
    var t = resolveTask(args[0]);
    if (!t) return { tid: args[0].tid, name: '', status: 'done', mem: 0, steps: 0, line: 0, isKernel: false, prog: '' };
    return { tid: t.tid, name: t.name, status: t.status, mem: t.mem, steps: t.steps, line: t.line, isKernel: t.isKernel, prog: t.prog.name };
  };
  X.fuel = function (task) { return task.fuel; };

  X.parentTime = function (task) { return task.ptime; };
  X.storageAlloc = function (task, args) { return storageAlloc(ownSysOf(task), args[0]) ? 1 : 0; };
  X.storageFree = function (task, args) { storageFree(ownSysOf(task), args[0]); return 1; };
  X.stepWait = function (task) {
    if (!X.isRoot(task)) {
      task.k = task.k; // 陷入父内核
      task.trap = { name: 'waitStep', args: [] };
      task.status = 'trap';
      return undefined;
    }
    task.status = 'yield';
    return undefined;
  };
  X.isRoot = function (task) { return (task.ownSys && task.ownSys === task.sys && !task.sys.parent) ? 1 : 0; };

  X.systemCreate = function (task, args) {
    var parent = ownSysOf(task);
    var opts = args[0] || {};
    var sys = new System(parent, {
      id: opts.id, name: opts.name,
      budget: opts.budget, grant: opts.grant,
      memLimit: opts.memLimit, memGrant: opts.memGrant,
      storageLimit: opts.storageLimit
    });
    if (parent) parent.children.push(sys);
    Host.systems[sys.id] = sys;
    Host.list.push(sys);
    sys.chain = opts.chain || 0;
    sys.kernelTask = task;
    sys.kernelTid = task.tid;
    task.ownSys = sys;
    task.carrierPid = opts.carrierPid || 0;
    if (NOS.Device && NOS.Device.createSurface) NOS.Device.createSurface(sys, opts.w || 1280, opts.h || 720);
    NOS.chargeMem(task, 256);
    return sys.id;
  };

  X.nextSystemId = function () { return newSystemId(); };

  X.systemInfo = function (task, args) {
    var id = args[0];
    var sys = (id === 0 || id === undefined || id === null) ? ownSysOf(task) : Host.systems[id];
    if (!sys) return null;
    return {
      id: sys.id, name: sys.name, parentId: sys.parentId, depth: sys.depth, uid: sys.uid,
      state: sys.state, paused: sys.paused, rate: sys.rate, time: sys.time,
      budget: sys.budget, grant: sys.grant, memUsed: sys.memUsed, memLimit: sys.memLimit,
      memGrant: sys.memGrant, storageUsed: sys.storageUsed, storageLimit: sys.storageLimit,
      storageGrant: sys.storageGrant || 0,
      children: sys.children.map(function (c) { return c.id; }),
      kernelUnits: sys.stats.kernelUnits || 0, innerUnits: sys.stats.innerUnits || 0,
      procCount: sys.stats.procCount || 0, err: sys.stats.err || null
    };
  };
  X.systemOf = function (task, args) {
    var t = resolveTask(args[0]);
    if (!t) return '';
    if (t.isKernel && !t.ownSys) return '';
    return ownSysOf(t).id;
  };
  X.setName = function (task, args) { task.sys.name = String(args[0]); return 1; };

  X.stat = function (task, args) {
    var sys = ownSysOf(task);
    var o = args[0];
    if (!o || typeof o !== 'object') return 0;
    for (var k in o) {
      if (k === 'time') { if (sys.parent) sys.time = o[k]; }
      else if (k === 'rate') sys.rate = o[k];
      else if (k === 'paused') sys.paused = !!o[k];
      else if (k === 'state') sys.state = o[k];
      else if (k === 'budget') sys.budget = o[k];
      else if (k === 'storageUsed') { /* 由宿主计量 */ }
      else sys.stats[k] = o[k];
    }
    return 1;
  };

  // 把输入事件直接送进某个子系统的输入队列（父桌面里的“子系统窗口”用）
  X.inputTo = function (task, args) {
    var dst = Host.systems[args[0]];
    if (!dst) return 0;
    if (isPausedChain(dst)) return 1;          // 暂停的系统不接收输入
    var q = dst.inputQ;
    if (q.length > 256) q.shift();
    q.push(deepCopy(args[1]));
    return 1;
  };
  X.hostDrag = function (task, args) {
    var os = ownSysOf(task);
    if (NOS.RootApps && NOS.RootApps.startDrag) { NOS.RootApps.startDrag(os, deepCopy(args[0])); return 1; }
    return 0;
  };

  X.input = function (task) {
    var q = ownSysOf(task).inputQ;
    if (!q.length) return null;
    var ev = q.shift();
    NOS.chargeMem(task, 48);
    return ev;
  };

  X.xrecv = function (task) {
    var sys = ownSysOf(task);
    flushHold(sys);
    var q = sys.xQ;
    if (!q.length) return null;
    NOS.chargeMem(task, 64 + (q[0].size || 0));
    return q.shift();
  };

  X.xsend = function (task, args) {
    var dst = Host.systems[args[0]];
    if (!dst) return 0;
    var msg = deepCopy(args[2]);
    var size = NOS.sizeOf(msg, 2);
    var env = { from: ownSysOf(task).id, pid: args[1], msg: msg, size: size };
    if (isPausedChain(dst)) {
      if (dst.xHold.length < 256) dst.xHold.push(env);
      return 1;
    }
    dst.xQ.push(env);
    return 1;
  };

  function flushHold(sys) {
    if (!sys.xHold.length) return;
    if (isPausedChain(sys)) return;
    while (sys.xHold.length) sys.xQ.push(sys.xHold.shift());
  }
  Host.flushHold = flushHold;

  X.sendInput = function (task, args) {
    var t = resolveTask(args[0]);
    if (!t) return 0;
    var ev = deepCopy(args[1]);
    var q = ownSysOf(t).inputQ;
    if (q.length > 256) q.shift();
    q.push(ev);
    return 1;
  };

  X.compile = function (task, args) {
    var src = String(args[0]);
    var prog = NOS.compile(src, args[1] || 'program');
    var text = JSON.stringify(prog);
    NOS.chargeMem(task, 64 + text.length * 2);
    return text;
  };

  X.log = function (task, args) {
    var os = ownSysOf(task);
    Host.log.push({ sys: os.id, t: os.time, msg: String(args[0]) });
    if (Host.log.length > 400) Host.log.shift();
    return 1;
  };

  X.hostSave = function (task, args) {
    if (NOS.HostUI && NOS.HostUI.saveFile) NOS.HostUI.saveFile(ownSysOf(task).id, args[0], args[1]);
    return 1;
  };
  X.hostLoad = function (task, args) {
    if (NOS.HostUI && NOS.HostUI.loadFile) NOS.HostUI.loadFile(ownSysOf(task).id, args[0]);
    return 1;
  };
  X.hostWindow = function (task, args) {
    if (NOS.HostUI && NOS.HostUI.programWindow) return NOS.HostUI.programWindow(ownSysOf(task), args[0], args[1], args[2], args[3]);
    return 0;
  };
  X.device = function (task, args) {
    if (NOS.Device && NOS.Device.query) return NOS.Device.query(ownSysOf(task), args[0], args[1]);
    return null;
  };

  // ---------- 显示设备与投送 ----------
  X.submit2d = function (task, args) {
    var sys = ownSysOf(task);
    if (NOS.Device && NOS.Device.submit2d) NOS.Device.submit2d(sys, args[0], args[1]);
    return 1;
  };
  X.submit3d = function (task, args) {
    var sys = ownSysOf(task);
    if (NOS.Device && NOS.Device.submit3d) NOS.Device.submit3d(sys, args[0], args[1], args[2]);
    return 1;
  };
  X.loadScene = function (task, args) {
    var sys = ownSysOf(task);
    if (NOS.Device && NOS.Device.loadScene) return NOS.Device.loadScene(sys, args[0], args[1]);
    return 0;
  };
  X.pick = function (task, args) {
    var sys = ownSysOf(task);
    if (NOS.Device && NOS.Device.pick) return NOS.Device.pick(sys, args[0], args[1], args[2]);
    return null;
  };

  Host.projs = {};
  var projSeq = 1;
  // 参数：目标系统、源视图、标题、宽、高、源进程 pid
  X.proj = function (task, args) {
    var src = ownSysOf(task);
    var dst = Host.systems[args[0]];
    if (!dst) return null;
    var id = 'pj-' + (projSeq++);
    var pw = args[3] || 640, ph = args[4] || 360;
    Host.projs[id] = {
      id: id, srcSys: src.id, srcPid: args[5], srcView: args[1],
      dstSys: dst.id, title: args[2] || '投送', w: pw, h: ph,
      state: 'open', created: src.time
    };
    if (dst === Host.root) {
      // 投送到根桌面：根桌面由宿主实现，由宿主开一个窗口
      if (NOS.RootApps && NOS.RootApps.openProjection) NOS.RootApps.openProjection(id, Host.projs[id]);
      return id;
    }
    dst.xQ.push({ from: src.id, pid: 0, msg: {
      type: 'projOpen', id: id, title: Host.projs[id].title, w: pw, h: ph,
      srcSys: src.id, srcPid: args[5], srcView: args[1], srcName: src.name
    }, size: 128 });
    return id;
  };
  // 投送窗口的输入：转交给源系统的源进程（源系统暂停时不接收）
  Host.projInput = function (id, ev) {
    var r = Host.projs[id];
    if (!r) return 0;
    var dst = Host.systems[r.srcSys];
    if (!dst || isPausedChain(dst)) return 0;
    dst.xQ.push({ from: r.dstSys, pid: r.srcPid, msg: { type: 'projInput', projId: id, ev: deepCopy(ev) }, size: 64 });
    return 1;
  };
  Host.projResize = function (id, w, h) {
    var r = Host.projs[id];
    if (!r) return 0;
    r.w = w; r.h = h;
    var dst = Host.systems[r.srcSys];
    if (!dst) return 0;
    dst.xQ.push({ from: r.dstSys, pid: r.srcPid, msg: { type: 'projResize', projId: id, w: w, h: h }, size: 48 });
    return 1;
  };
  X.projInfo = function (task, args) {
    var r = Host.projs[args[0]];
    if (!r) return null;
    var src = Host.systems[r.srcSys];
    var frozen = src ? isPausedChain(src) : false;
    return {
      id: r.id, srcSys: r.srcSys, srcPid: r.srcPid, srcView: r.srcView, dstSys: r.dstSys,
      title: r.title, w: r.w, h: r.h, state: r.state, frozen: frozen
    };
  };
  X.projClose = function (task, args) {
    var r = Host.projs[args[0]];
    if (!r) return 0;
    r.state = 'closed';
    var dst = Host.systems[r.dstSys];
    if (dst === Host.root) {
      if (NOS.RootApps && NOS.RootApps.closeProjection) NOS.RootApps.closeProjection(r.id, false);
    } else if (dst) {
      dst.xQ.push({ from: r.srcSys, pid: 0, msg: { type: 'projClose', id: r.id }, size: 32 });
    }
    delete Host.projs[args[0]];
    return 1;
  };
  X.projSetSize = function (task, args) {
    var r = Host.projs[args[0]];
    if (!r) return 0;
    r.w = args[1]; r.h = args[2];
    return 1;
  };
  Host.closeProjsOf = function (sys, notify) {
    var all = collectSubtree(sys, []);
    var ids = {};
    for (var i = 0; i < all.length; i++) ids[all[i].id] = 1;
    for (var id in Host.projs) {
      var r = Host.projs[id];
      if (ids[r.srcSys]) {
        if (notify) {
          var dst = Host.systems[r.dstSys];
          if (dst) dst.xQ.push({ from: r.srcSys, pid: 0, msg: { type: 'projEnded', id: id, srcSys: r.srcSys }, size: 32 });
        }
        delete Host.projs[id];
      }
    }
  };

  Host.onRestore = function (sys, isFork) {
    // 恢复/分叉后：范围内的投送按逻辑身份重建；分叉出的新子树不继承范围外的投送与数据连接
    var all = collectSubtree(sys, []);
    if (isFork) {
      Host.closeProjsOf(sys, true);
    }
    for (var i = 0; i < all.length; i++) {
      var s = all[i];
      if (s.kernelTask) {
        try { s.inputQ.push({ type: 'ctl', cmd: 'connReset', arg: 0 }); } catch (e) { }
      }
    }
    if (NOS.Device && NOS.Device.invalidate) NOS.Device.invalidate(sys);
  };

  // ---------- 快照 ----------
  function snapSystem(sys) {
    var progs = {}, seen = {};
    var tasks = [];
    function addTask(t) {
      if (!t) return;
      if (!seen[t.prog.hash]) { seen[t.prog.hash] = 1; progs[t.prog.hash] = t.prog; }
      tasks.push(NOS.serialize(vm.taskState(t)));
    }
    var kernelState = null;
    if (sys.kernelTask) {
      var kt = sys.kernelTask;
      if (!seen[kt.prog.hash]) { seen[kt.prog.hash] = 1; progs[kt.prog.hash] = kt.prog; }
      kernelState = NOS.serialize(vm.taskState(kt));
    }
    var order = Object.keys(sys.tasks);
    for (var i = 0; i < order.length; i++) addTask(sys.tasks[order[i]]);
    var snap = {
      v: 1, kind: 'nested-os-snapshot',
      sys: {
        id: sys.id, name: sys.name, parentId: sys.parentId, depth: sys.depth,
        time: sys.time, rate: sys.rate, paused: sys.paused, state: sys.state,
        budget: sys.budget, grant: sys.grant, memLimit: sys.memLimit, memGrant: sys.memGrant,
        storageLimit: sys.storageLimit, storageUsed: sys.storageUsed, memUsed: sys.memUsed,
        stats: deepCopy(sys.stats), nextTid: sys.nextTid, kernelTid: sys.kernelTid,
        carrierPid: sys.carrierPid
      },
      progs: progs,
      kernel: kernelState,
      tasks: tasks,
      device: (NOS.Device && NOS.Device.snapshotState) ? NOS.Device.snapshotState(sys) : null,
      children: []
    };
    for (var c = 0; c < sys.children.length; c++) snap.children.push(snapSystem(sys.children[c]));
    return snap;
  }

  X.snapshot = function (task, args) {
    var sys = Host.systems[args[0]];
    if (!sys) throw new Error('快照目标系统不存在');
    var snap = snapSystem(sys);
    var text = JSON.stringify(snap);
    NOS.chargeMem(task, text.length);
    return text;
  };

  function progFor(progs, hash) {
    var p = progs[hash];
    if (!p) throw new Error('快照缺少程序 ' + hash);
    return p;
  }

  function makeCtx(mapSys, remap) {
    return {
      task: function (tid, sysId) {
        var id = mapSys ? mapSys(sysId) : sysId;
        if (remap && remap.tid !== undefined && id === remap.sys && tid === remap.from) return new VTaskRef(remap.tid, id);
        return new VTaskRef(tid, id);
      },
      builtin: function (n) { return (NOS.SYS_NS.props[n]) || (NOS.EXEC_NS.props[n]) || null; },
      ns: function (n) { return NOS.NS[n] || null; }
    };
  }

  // 分叉后，新系统内部记录的旧系统标识（窗口管理程序保存的子系统窗口、内核进程表里的承载进程、
  // 文件系统镜像目录名）要改成新标识。只改写“恰好等于某个旧系统号”的字符串与对象键。
  function remapStrings(root, mapSys) {
    var seen = new Set();
    function fix(v) {
      if (typeof v !== 'string') return v;
      var m = mapSys(v);
      return m === v ? v : m;
    }
    function walk(v) {
      if (v === null || typeof v !== 'object') return;
      if (seen.has(v)) return;
      seen.add(v);
      if (Array.isArray(v)) {
        for (var i = 0; i < v.length; i++) {
          if (typeof v[i] === 'string') v[i] = fix(v[i]); else walk(v[i]);
        }
        return;
      }
      if (v instanceof NOS.VFrame) { walk(v.s); if (v.p) walk(v.p); return; }
      if (v instanceof NOS.VFn || v instanceof NOS.VBi || v instanceof NOS.VNs || v instanceof VTaskRef) return;
      var keys = Object.keys(v);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        var nk = fix(key);
        var val = v[key];
        if (typeof val === 'string') val = fix(val);
        else walk(val);
        if (nk !== key) { delete v[key]; v[nk] = val; }
        else v[key] = val;
      }
    }
    walk(root);
    return root;
  }

  // 还原一个系统的状态。内核任务在“拥有它的系统”的任务表里：
  // 根系统拥有自己的内核任务，子系统的内核任务在父系统的任务表里（承载进程）。
  function restoreInto(sys, snap, progs, mapSys, parentForKernel, remap) {
    var i;
    var owner = parentForKernel || sys.parent || sys;
    var ktid = snap.sys.kernelTid;
    var kt = owner.tasks[ktid] || null;
    if (kt && kt.ownSys !== sys) kt = null;             // 这个槽位属于别的系统（分叉时原系统还在）
    if (!kt) {
      // 新建内核任务：分叉出来的新系统在父系统里另取一个任务号
      var ntid = ktid;
      if (owner.tasks[ntid] || ntid < owner.nextTid) ntid = owner.nextTid;
      remap = { sys: owner.id, from: ktid, tid: ntid };
    }
    var ctx = makeCtx(mapSys, remap);
    var kst = snap.kernel ? NOS.deserialize(snap.kernel, ctx) : null;
    if (kst && mapSys) remapStrings(kst, mapSys);
    if (kst) {
      var kprog = progFor(progs, kst.prog.__prog);
      if (!kt) {
        kt = vm.createTask(owner, kprog, kst.name, [], remap.tid);
        owner.tasks[remap.tid] = kt;
        if (remap.tid >= owner.nextTid) owner.nextTid = remap.tid + 1;
        kst.tid = remap.tid;
      }
      vm.restoreTaskState(kt, kst, kprog);
      kt.ownSys = sys;
      kt.isKernel = true;
      sys.kernelTask = kt;
      sys.kernelTid = kst.tid;
    }
    var keep = {};
    if (sys.kernelTask && sys.tasks[sys.kernelTask.tid] === sys.kernelTask) keep[sys.kernelTask.tid] = 1;
    for (var t0 in sys.tasks) {
      if (keep[t0]) continue;
      try { vm.taskKill(sys.tasks[t0]); } catch (e) { }
      delete sys.tasks[t0];
    }
    var shells = {};
    var objs = [];
    for (i = 0; i < snap.tasks.length; i++) {
      var st = NOS.deserialize(snap.tasks[i], ctx);
      if (mapSys) remapStrings(st, mapSys);
      if (keep[st.tid]) continue;
      var prog = progFor(progs, st.prog.__prog);
      var t = vm.createTask(sys, prog, st.name, [], st.tid);
      shells[st.tid] = t;
      sys.tasks[st.tid] = t;
      objs.push(st);
    }
    for (i = 0; i < objs.length; i++) {
      var s2 = objs[i];
      var sh = shells[s2.tid];
      vm.restoreTaskState(sh, s2, progFor(progs, s2.prog.__prog));
      var ownId = s2.own ? (mapSys ? mapSys(s2.own) : s2.own) : null;
      sh.ownSys = ownId ? (Host.systems[ownId] || null) : null;
      if (sh.ownSys) sh.isKernel = true;
    }
    var m = snap.sys;
    sys.time = m.time; sys.rate = m.rate; sys.paused = m.paused; sys.state = m.state;
    sys.budget = m.budget; sys.grant = m.grant; sys.memLimit = m.memLimit; sys.memGrant = m.memGrant;
    sys.storageLimit = m.storageLimit; sys.stats = deepCopy(m.stats) || {};
    sys.nextTid = m.nextTid; sys.carrierPid = m.carrierPid;
    sys.memUsed = 0;
    for (var t2 in sys.tasks) sys.memUsed += sys.tasks[t2].mem;
    if (NOS.Device && NOS.Device.restoreState) NOS.Device.restoreState(sys, snap.device);
    sys.dirty = true;
    sys.epoch++;
    return sys;
  }

  function collectSubtree(sys, out) {
    out.push(sys);
    for (var i = 0; i < sys.children.length; i++) collectSubtree(sys.children[i], out);
    return out;
  }
  Host.collectSubtree = collectSubtree;

  X.restore = function (task, args) {
    var sys = Host.systems[args[0]];
    if (!sys) throw new Error('恢复目标系统不存在');
    var snap = JSON.parse(args[1]);
    var progs = snap.progs;
    var gone = [];
    // 第一遍：把快照里的系统树对齐到现有系统（缺的先建出来），这样还原任务时能找到各自的归属
    function prepare(snode, parentSys, olds) {
      var target = null;
      for (var j = 0; j < olds.length; j++) if (olds[j].id === snode.sys.id) { target = olds[j]; break; }
      if (!target) {
        target = new System(parentSys, { id: snode.sys.id, name: snode.sys.name });
        Host.systems[target.id] = target;
        Host.list.push(target);
      }
      var mine = target.children.slice();
      target.children = [];
      target.parent = parentSys; target.parentId = parentSys.id;
      for (var i = 0; i < snode.children.length; i++) target.children.push(prepare(snode.children[i], target, mine));
      for (var k = 0; k < mine.length; k++) if (target.children.indexOf(mine[k]) < 0) gone.push(mine[k]);
      return target;
    }
    prepare(snap, sys.parent || sys, sys.children.slice());
    // 第二遍：自上而下还原状态
    function restoreNode(node) {
      restoreInto(node.sys, node, progs, null, node.sys.parent || node.sys, null);
      for (var i = 0; i < node.children.length; i++) restoreNode(node.children[i]);
    }
    restoreNode(snap);
    for (var g = 0; g < gone.length; g++) destroySystem(gone[g]);
    var all = collectSubtree(sys, []);
    for (var a = 0; a < all.length; a++) { all[a].xHold = []; all[a].inputQ = []; }
    if (Host.onRestore) Host.onRestore(sys, false);
    return 1;
  };

  X.fork = function (task, args) {
    var snap = JSON.parse(args[0]);
    var parent = ownSysOf(task);
    var sys = new System(parent, { name: args[1] || snap.sys.name });
    sys.name = sys.id;                 // 分叉出来的新系统沿用全局创建顺序的名字 inner-N
    parent.children.push(sys);
    Host.systems[sys.id] = sys;
    Host.list.push(sys);
    var map = {};
    var nodes = [];
    function assign(s, node, parentSys) {
      map[node.sys.id] = s.id;
      nodes.push({ s: s, node: node, parent: parentSys });
      s.children = [];
      for (var i = 0; i < node.children.length; i++) {
        var c = new System(s, { name: node.children[i].sys.name });
        c.name = c.id;
        Host.systems[c.id] = c;
        Host.list.push(c);
        s.children.push(c);
        assign(c, node.children[i], s);
      }
    }
    assign(sys, snap, parent);
    var mapSys = function (id) { return map[id] || id; };
    for (var i = 0; i < nodes.length; i++) {
      restoreInto(nodes[i].s, nodes[i].node, snap.progs, mapSys, nodes[i].parent, null);
    }
    for (var j = 0; j < nodes.length; j++) {
      var n = nodes[j];
      n.s.xHold = []; n.s.inputQ = [];
      if (NOS.Device && NOS.Device.createSurface && !n.s.surface) NOS.Device.createSurface(n.s, 1280, 720);
    }
    if (Host.onRestore) Host.onRestore(sys, true);
    return { id: sys.id, task: new VTaskRef(sys.kernelTid, parent.id) };
  };

  function destroySystem(sys) {
    for (var i = sys.children.length - 1; i >= 0; i--) destroySystem(sys.children[i]);
    sys.children = [];
    // 内核任务（承载进程）一并结束并从父系统的任务表里摘掉；
    // 父内核下次再运行这个句柄时得到“已结束”，于是正常结束对应的承载进程。
    var kt = sys.kernelTask;
    if (kt) {
      try { vm.taskKill(kt); } catch (e) { }
      var owner = kt.sys;
      if (owner && owner.tasks && owner.tasks[kt.tid] === kt) {
        memFree(owner, kt.mem);
        kt.mem = 0;
        delete owner.tasks[kt.tid];
      }
      sys.kernelTask = null;
    }
    for (var tid in sys.tasks) {
      var t = sys.tasks[tid];
      if (t === sys.kernelTask) continue;
      try { vm.taskKill(t); } catch (e) { }
    }
    sys.tasks = {};
    if (NOS.Device && NOS.Device.destroy) NOS.Device.destroy(sys);
    var s = sys;
    while (s) { s.memUsed = Math.max(0, s.memUsed - sys.memUsed); s = s.parent; }
    if (Host.systems[sys.id] === sys) delete Host.systems[sys.id];
    var idx = Host.list.indexOf(sys);
    if (idx >= 0) Host.list.splice(idx, 1);
    if (sys.parent) {
      var j = sys.parent.children.indexOf(sys);
      if (j >= 0) sys.parent.children.splice(j, 1);
    }
    sys.state = 'stopped';
  }
  Host.destroySystem = destroySystem;

  X.systemCtl = function (task, args) {
    var sys = Host.systems[args[0]];
    if (!sys) return 0;
    var cmd = args[1];
    if (cmd === 'pause') sys.paused = true;
    else if (cmd === 'resume') { sys.paused = false; flushHold(sys); }
    else if (cmd === 'rate') sys.rate = Math.max(0.1, Math.min(16, Number(args[2]) || 1));
    else if (cmd === 'close') { destroySystem(sys); }
    return 1;
  };

  // ---------- 根系统 ----------
  Host.createRoot = function (seed, opts) {
    opts = opts || {};
    var sys = new System(null, { id: 'outer', name: opts.name || 'outer' });
    sys.budget = opts.budget || 30000;
    sys.memLimit = opts.memLimit || (256 * 1024 * 1024);
    sys.storageLimit = opts.storageLimit || (256 * 1024 * 1024);
    Host.systems[sys.id] = sys;
    Host.list.push(sys);
    Host.root = sys;
    var kernelSrc = null;
    for (var i = 0; i < seed.length; i++) if (seed[i].path === '/System/kernel.prog') kernelSrc = seed[i].data;
    if (!kernelSrc) throw new Error('种子文件系统缺少 /System/kernel.prog');
    var prog = NOS.compile(kernelSrc, 'kernel');
    var t = vm.createTask(sys, prog, 'kernel', [{ name: sys.name, seed: seed, pid: 1, root: 1, chain: opts.chain || 0, budget: sys.budget }], 1);
    t.isKernel = true;
    t.ownSys = sys;
    t.ptime = 0;
    sys.tasks[1] = t;
    sys.nextTid = 2;
    sys.kernelTask = t;
    sys.kernelTid = 1;
    return sys;
  };

  Host.stepRoot = function () {
    var sys = Host.root;
    if (!sys || sys.paused) return;
    sys.time += STEP * sys.rate;
    var t = sys.kernelTask;
    if (!t) return;
    t.ptime = sys.time;
    if (t.status === 'yield' || t.status === 'ready' || t.status === 'budget' || t.status === 'trap') t.status = 'ready';
    if (t.status === 'done' || t.status === 'error') return;
    var budget = Math.max(200, sys.budget);
    vm.run(t, budget);
  };

  Host.reset = function () {
    // 连同根系统一起销毁：之后由调用方重新创建根系统
    for (var i = Host.list.length - 1; i >= 0; i--) destroySystem(Host.list[i]);
    Host.root = null;
    Host.projs = {};
    Host.counter = 0;
  };
})(typeof window !== 'undefined' ? window : globalThis);
