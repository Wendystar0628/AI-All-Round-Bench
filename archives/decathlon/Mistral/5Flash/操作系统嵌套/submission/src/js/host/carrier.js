/* Nested OS — 承载进程管理 / 根调度器 / 根系统 Nexus 程序监督 / 跨层路由 / 投送 / 文件传输 */
(function () {
'use strict';
const Host = window.Host;
const { Icons, FS, WM, Notifications, UI, Settings } = Host;
const Nexus = window.Nexus;

// ---------- 宿主 JS 值 <-> Nexus Lisp 值转换 ----------
// j2l: 宿主普通对象 -> Lisp 值（dict）；幂等（已带 $t 标记的值原样返回）
function j2l(v) {
  if (v === null || typeof v !== 'object') return v;
  if (v.$t !== undefined) return v;
  if (Array.isArray(v)) return v.map(j2l);
  const m = {};
  for (const k of Object.keys(v)) m[k] = j2l(v[k]);
  return Nexus.dict(m);
}
// l2j: Lisp 值 -> 宿主普通对象（sym->string, dict->object）；机器/闭包原样返回
function l2j(v) {
  if (v === null || typeof v !== 'object') return v;
  if (v.$t === 'sym') return v.v;
  if (v.$t === 'dict') {
    const o = {};
    for (const k of Object.keys(v.m)) o[k] = l2j(v.m[k]);
    return o;
  }
  if (Array.isArray(v)) return v.map(l2j);
  return v; // machine / closure 等保持原样
}
Host.j2l = j2l;
Host.l2j = l2j;

// ================= 根系统 Nexus 程序监督 =================
const RootPrograms = Host.RootPrograms = {
  processes: [], // {pid, name, machine, inbox, state, waiting, console, stepsLastTick, memUsed, path}
  _pidCounter: 500,
  _corrCounter: 1,
  _pending: {}, // corrId -> {resolve, timer}

  list() { return this.processes.map(p => ({ pid: p.pid, name: p.name, state: p.state, stepsLastTick: p.stepsLastTick, memUsed: p.memUsed })); },
  get(pid) { return this.processes.find(p => p.pid === pid); },

  runFile(path, args) {
    const src = FS.read(path);
    if (src === null) { UI.toast('运行失败', '文件不存在: ' + path); return null; }
    return this.runSource(src, FS.baseName(path), { path, args });
  },

  runSource(src, name, opts) {
    opts = opts || {};
    let machine;
    try {
      machine = Nexus.createMachine(src, Nexus.dict({ 'args': opts.args || [] }));
    } catch (e) {
      UI.toast('程序加载失败', String(e.message || e));
      return null;
    }
    const pid = this._pidCounter++;
    const consoleUI = Host.Apps.launch('console', { title: name + ' (pid ' + pid + ')' });
    const proc = {
      pid, name, machine, inbox: [], state: 'running', waiting: null,
      console: consoleUI, stepsLastTick: 0, memUsed: machine.memUsed,
      path: opts.path || null, result: null, error: null
    };
    this.processes.push(proc);
    consoleUI.logLine('程序已启动: ' + name + ' (pid ' + pid + ')', 'dim');
    if (opts.path) consoleUI.logLine('源文件: ' + opts.path, 'dim');
    return proc;
  },

  deliver(pid, msg) {
    const p = this.get(pid);
    if (!p) return false;
    p.inbox.push(Nexus.deserialize(JSON.parse(JSON.stringify(Nexus.serialize(j2l(msg))))));
    if (p.waiting && p.waiting.type === 'recv') p.waiting = null; // 下一轮调度时唤醒
    return true;
  },

  suspendResume(pid) {
    const p = this.get(pid);
    if (!p) return;
    if (p.state === 'suspended') { p.state = 'running'; p.console && p.console.logLine('— 已继续 —', 'dim'); }
    else if (p.state === 'running' || p.state === 'waiting') { p.state = 'suspended'; p.console && p.console.logLine('— 已挂起 —', 'dim'); }
  },

  kill(pid) {
    const p = this.get(pid);
    if (!p) return;
    p.state = 'terminated';
    p.console && p.console.logLine('— 进程已结束 —', 'err');
    p.console && p.console.setStatus('已结束');
    this.processes = this.processes.filter(x => x.pid !== pid);
  },

  // 调度一轮：每个运行中的程序分得预算片
  schedule(pool) {
    const running = this.processes.filter(p => p.state === 'running' || p.state === 'waiting');
    if (!running.length) return 0;
    let used = 0;
    const share = Math.max(200, Math.floor(pool / running.length));
    for (const p of running) {
      if (pool - used <= 0) break;
      const grant = Math.min(share, pool - used);
      used += this._runProc(p, grant);
    }
    return used;
  },

  _runProc(p, grant) {
    const ctx = { remaining: grant, log: (s) => { p.console && p.console.logLine(s); } };
    const before = p.machine.steps.self + p.machine.steps.child;
    let guard = 0;
    while (ctx.remaining > 0 && guard++ < 200) {
      const r = Nexus.runMachine(p.machine, ctx, ctx.remaining);
      if (r.status === 'syscall') {
        const resolved = this._resolveSyscall(p, r.event);
        if (resolved.blocked) { p.state = 'waiting'; p.waiting = { type: r.event.name, args: r.event.args }; break; }
        Nexus.resumeFromTrap(p.machine, resolved.value);
        continue;
      }
      if (r.status === 'done') {
        p.state = 'terminated';
        p.result = p.machine.result;
        p.console && p.console.logLine('程序结束，返回值: ' + Nexus.print(p.machine.result), 'ok');
        p.console && p.console.setStatus('已结束');
        break;
      }
      if (r.status === 'error') {
        p.state = 'error';
        p.error = p.machine.error.message;
        p.console && p.console.logLine('程序异常: ' + p.machine.error.message, 'err');
        p.console && p.console.setStatus('异常');
        Notifications.notify({ title: '程序异常', body: p.name + ': ' + p.machine.error.message, source: 'outer' });
        break;
      }
      break; // budget / ok
    }
    const after = p.machine.steps.self + p.machine.steps.child;
    p.stepsLastTick = after - before;
    p.memUsed = p.machine.memUsed;
    if (p.state === 'waiting' && p.waiting) {
      // 检查等待条件
      if (p.waiting.type === 'sys-sleep') {
        if (Host.rootClock() >= p.waiting.until) {
          p.waiting = null; p.state = 'running';
          Nexus.resumeFromTrap(p.machine, null);
        }
      } else if (p.waiting.type === 'sys-recv') {
        if (p.inbox.length) {
          const msg = p.inbox.shift();
          p.waiting = null; p.state = 'running';
          Nexus.resumeFromTrap(p.machine, msg);
        }
      }
    }
    return after - before;
  },

  _resolveSyscall(p, event) {
    const args = event.args;
    const name = event.name;
    switch (name) {
      case 'sys-time': return { value: Host.rootClock() };
      case 'sys-sleep': {
        const ms = Number(args[0]) || 0;
        p.waiting = { type: 'sys-sleep', until: Host.rootClock() + ms };
        return { blocked: true };
      }
      case 'sys-self': return { value: p.pid };
      case 'sys-recv': {
        if (p.inbox.length) return { value: p.inbox.shift() };
        p.waiting = { type: 'sys-recv' };
        return { blocked: true };
      }
      case 'sys-try-recv': return { value: p.inbox.length ? p.inbox.shift() : null };
      case 'sys-send': {
        const target = l2j(args[0]), body = l2j(args[1]);
        const r = Host.routeMessage({ sys: 'outer', pid: p.pid }, target, body);
        return { value: Nexus.dict({ ok: r.ok, error: r.error || null }) };
      }
      case 'sys-read': {
        const content = FS.read(String(args[0]));
        return { value: content === null ? null : content };
      }
      case 'sys-write': {
        const r = FS.write(String(args[0]), String(args[1] === undefined ? '' : args[1]));
        return { value: Nexus.dict({ ok: r.ok, error: r.error || null }) };
      }
      case 'sys-list': {
        const items = FS.list(String(args[0]));
        if (!items) return { value: null };
        return { value: items.map(it => Nexus.dict({ name: it.name, path: it.path, type: it.type })) };
      }
      case 'sys-del': { const r = FS.del(String(args[0])); return { value: Nexus.dict({ ok: r.ok, error: r.error || null }) }; }
      case 'sys-mkdir': { const r = FS.mkdir(String(args[0])); return { value: Nexus.dict({ ok: r.ok, error: r.error || null }) }; }
      case 'sys-stat': {
        const st = FS.stat(String(args[0]));
        return { value: st ? Nexus.dict({ type: st.type, size: st.size }) : null };
      }
      case 'sys-spawn': {
        const path = String(args[0]);
        const src = FS.read(path);
        if (src === null) return { value: Nexus.dict({ ok: false, error: '文件不存在: ' + path }) };
        const child = this.runSource(src, FS.baseName(path), { path, args: args[1] });
        return { value: child ? Nexus.dict({ ok: true, pid: child.pid }) : Nexus.dict({ ok: false, error: '启动失败' }) };
      }
      case 'sys-kill': {
        const pid = Number(args[0]);
        if (pid === p.pid) { p.state = 'terminated'; return { value: Nexus.dict({ ok: true }) }; }
        this.kill(pid);
        return { value: Nexus.dict({ ok: true }) };
      }
      case 'sys-log': {
        p.console && p.console.logLine(args.map(a => typeof a === 'string' ? a : Nexus.print(a)).join(' '));
        return { value: null };
      }
      case 'sys-load': {
        const path = String(args[0]);
        const src = FS.read(path);
        if (src === null) return { value: Nexus.dict({ error: '文件不存在: ' + path }) };
        try {
          const forms = Nexus.parse(src);
          return { value: Nexus.dict({ '__eval': [Nexus.sym('begin')].concat(forms) }) };
        } catch (e) {
          return { value: Nexus.dict({ error: String(e.message || e) }) };
        }
      }
      case 'sys-parse': {
        try {
          return { value: Nexus.parse(String(args[0])) };
        } catch (e) {
          return { value: Nexus.dict({ error: String(e.message || e) }) };
        }
      }
      case 'sys-budget-info': {
        return { value: Nexus.dict({ rootBudget: Settings.data.rootBudget, clock: Host.rootClock() }) };
      }
      case 'sys-quota-info': {
        return { value: Nexus.dict({ memQuota: Settings.data.memQuota, storageQuota: Settings.data.storageQuota, storageUsed: FS.usage(), memUsed: p.machine.memUsed }) };
      }
      case 'sys-proc-info': {
        return { value: Nexus.dict({ pid: p.pid, name: p.name, state: p.state, memUsed: p.machine.memUsed, steps: p.machine.steps.self + p.machine.steps.child }) };
      }
      default:
        return { value: Nexus.dict({ error: '根系统不支持的系统调用: ' + name }) };
    }
  },

  // 供编译器等服务使用的请求/响应
  request(pid, msg, timeoutMs) {
    return new Promise((resolve) => {
      const corrId = 'corr-' + (this._corrCounter++);
      const timer = setTimeout(() => {
        delete this._pending[corrId];
        resolve(null);
      }, timeoutMs || 5000);
      this._pending[corrId] = { resolve, timer };
      msg = Object.assign({}, msg, { corrId });
      this.deliver(pid, msg);
    });
  },
  resolvePending(corrId, body) {
    const p = this._pending[corrId];
    if (p) {
      clearTimeout(p.timer);
      delete this._pending[corrId];
      p.resolve(body);
      return true;
    }
    return false;
  }
};

// ================= 消息路由（根系统） =================
Host.routeMessage = function (from, to, body) {
  // to: {sys, pid} | {sys, service} | pid数字（同系统）
  if (typeof to === 'number') to = { sys: from.sys, pid: to };
  if (!to || !to.sys) return { ok: false, error: '无效地址' };
  if (to.sys === 'outer') {
    if (to.service) return Host.handleServiceMessage(from, to.service, body);
    if (to.pid !== undefined) {
      // 根系统程序
      if (RootPrograms.deliver(to.pid, body)) return { ok: true };
      // 承载进程
      const c = Carriers.carriers.find(c => c.pid === to.pid);
      if (c) { Carriers.deliver(c.id, body); return { ok: true }; }
      return { ok: false, error: '目标进程不存在: ' + to.pid };
    }
    return { ok: false, error: '无效地址' };
  }
  // 跨系统：路由到承载进程
  return Carriers.sendToSystem(to.sys, {
    type: 'xmsg', from, to, body
  });
};

Host.handleServiceMessage = function (from, service, body) {
  body = l2j(body); // 统一转换为宿主普通对象
  if (service === 'router') {
    // 内核转发来的跨层消息信封（已 l2j 转换）
    const b = l2j(body);
    if (!b || b.type !== 'xmsg') return { ok: false, error: '无效路由信封' };
    // 学习路由：b.from.sys 经由 from.sys（直接发送方承载进程）可达
    if (b.from && b.from.sys && from && from.sys && b.from.sys !== from.sys) {
      Carriers.learnRoute(b.from.sys, from.sys);
    }
    const to = b.to;
    if (!to) return { ok: false, error: '信封缺少目标' };
    if (to.sys === 'outer') {
      if (to.service) return Host.handleServiceMessage(b.from, to.service, j2l(b.body));
      if (to.pid !== undefined) {
        if (RootPrograms.deliver(to.pid, b.body)) return { ok: true };
        const c = Carriers.carriers.find(c => c.pid === to.pid);
        if (c) { Carriers.deliver(c.id, { type: 'xmsg', from: b.from, to: b.to, body: b.body }); return { ok: true }; }
        return { ok: false, error: '目标进程不存在: ' + to.pid };
      }
      return { ok: false, error: '无效地址' };
    }
    return Carriers.sendToSystem(to.sys, { type: 'xmsg', from: b.from, to: b.to, body: b.body });
  }
  if (service === 'id-hub') {
    const b = l2j(body);
    if (b && b.type === 'id-request') {
      const count = Math.max(1, Math.min(100, b.count || 1));
      const ids = [];
      for (let i = 0; i < count; i++) ids.push('inner-' + (Host.nextGlobalId++));
      Host.routeMessage({ sys: 'outer', service: 'id-hub' }, from, {
        type: 'id-reply', corrId: b.corrId, ids
      });
      return { ok: true };
    }
    return { ok: false, error: '未知 id-hub 请求' };
  }
  if (service === 'sheet-hub') {
    if (body && body.type === 'sheet-subscribe') {
      const r = Host.SheetHub.subscribe({
        docPath: body.docPath, range: body.range, labelCol: body.labelCol,
        valueCols: body.valueCols, subscriber: from, corrId: body.corrId
      });
      Host.routeMessage({ sys: 'outer', service: 'sheet-hub' }, from, {
        type: 'sheet-subscribed', connId: r.connId, state: r.state, docPath: body.docPath,
        corrId: body.corrId
      });
      return { ok: true };
    }
    if (body && body.type === 'sheet-unsubscribe') {
      Host.SheetHub.unsubscribe(body.connId, from);
      return { ok: true };
    }
    if (body && body.type === 'sheet-reconnect') {
      const r = Host.SheetHub.reconnect(body.connId);
      return { ok: r.ok, error: r.error };
    }
    if (body && body.type === 'sheet-list-workbooks') {
      const list = Object.keys(Host.SheetHub.workbooks).map(p => ({ path: p, name: Host.SheetHub.workbooks[p].name }));
      Host.routeMessage({ sys: 'outer', service: 'sheet-hub' }, from, { type: 'sheet-workbooks', workbooks: list });
      return { ok: true };
    }
    return { ok: false, error: '未知的表格中心请求' };
  }
  if (service === 'projection-hub') {
    return Carriers.handleProjectionMessage(from, body);
  }
  if (service === 'file-hub') {
    return Carriers.handleFileHubMessage(from, body);
  }
  if (service === 'root-program') {
    // 发给根系统程序的消息（按 pid 在 body.replyTo 或 from 中）
    if (body && body.corrId && RootPrograms.resolvePending(body.corrId, body)) return { ok: true };
    return { ok: false, error: '无法投递' };
  }
  return { ok: false, error: '未知服务: ' + service };
};

// ================= 承载进程管理 =================
const Carriers = Host.Carriers = {
  carriers: [], // 仅根系统直属（深度 1）
  _counter: 1,
  _routes: {}, // sysId -> carrierId（从收到的消息中学习）
  _pendingRequests: {}, // corrId -> {resolve, timer}
  _corrCounter: 1,
  _rrIndex: 0,

  list() { return this.carriers.map(c => ({ id: c.id, name: c.id, state: c.state, grantCap: c.grantCap, rate: c.rate, pid: c.pid, depth: 1, parentId: 'outer' })); },
  listDeep() {
    // 根已知的只有直属；更深层级由 inspect 聚合
    return this.list();
  },
  get(id) { return this.carriers.find(c => c.id === id); },
  stats(id) {
    const c = this.get(id);
    if (!c) return {};
    return {
      lastTick: c.stepsLastTick, kernelSelf: c.machine.steps.self, kernelChild: c.machine.steps.child,
      memUsed: c.machine.memUsed, clock: c.clock, error: c.error || null
    };
  },

  nextId() { return 'inner-' + (Host.nextGlobalId++); },
  peekNextId() { return 'inner-' + Host.nextGlobalId; },
  resetCounter() { Host.nextGlobalId = 1; },

  async createDialog() {
    const id = this.peekNextId();
    const r = await UI.confirm('新建子系统', '将在根系统中创建子系统 ' + id + '：\n· 内核程序复制到 /System/' + id + '/kernel.nx\n· 子系统文件系统初始化为 /System/' + id + '.disk\n· 在桌面打开独立的系统窗口', { okLabel: '创建' });
    if (r !== 'ok') return null;
    return this.create();
  },

  async create(opts) {
    opts = opts || {};
    const id = opts.id || this.nextId();
    if (this.get(id)) return null;
    // 1. 内核源文件复制到根文件系统
    const kernelSrc = opts.kernelSource || await Host.resRead('kernel/kernel.nx');
    if (!kernelSrc) { UI.toast('创建失败', '无法读取内核程序模板'); return null; }
    FS.ensureDir('/System/' + id);
    FS.write('/System/' + id + '/kernel.nx', kernelSrc);
    // 2. 初始化子系统磁盘文件
    const diskContent = opts.diskContent || await Host.buildInitialDisk(id);
    FS.write('/System/' + id + '.disk', diskContent);
    // 3. 编译内核源文件（通过根系统编译器程序）
    const compiled = await Host.compileSource(kernelSrc);
    if (!compiled) {
      UI.toast('创建失败', '内核程序编译失败');
      return null;
    }
    // 4. 创建承载进程
    const pid = 100 + this._counter;
    let machine;
    try {
      machine = Nexus.createMachine(compiled, Nexus.dict({
        'my-id': id, 'parent-id': 'outer', 'tick-ms': 50, 'my-pid': pid,
        'kernel-path': '/System/' + id + '/kernel.nx', 'disk-path': '/System/' + id + '.disk'
      }));
    } catch (e) {
      UI.toast('创建失败', '内核启动失败: ' + (e.message || e));
      return null;
    }
    const carrier = {
      id, pid, parentId: 'outer', machine,
      state: 'running', grantCap: opts.grantCap || 120000, rate: opts.rate || 1,
      inbox: [], waiting: null, clock: 0, stepsLastTick: 0,
      kernelPath: '/System/' + id + '/kernel.nx', diskPath: '/System/' + id + '.disk',
      error: null, logs: [], window: null, canvas: null, ctx: null,
      lastTickDelivered: false, wasPaused: false,
      projections: {}, // viewId -> {window, canvas, ctx, sourceSys, sourcePid, appId}
      createdAt: Date.now()
    };
    this.carriers.push(carrier);
    this._createSystemWindow(carrier);
    Host.Shell.setSystemIndicator(this.carriers.length);
    Notifications.notify({ title: '子系统已创建', body: id + ' 正在启动，内核程序：' + carrier.kernelPath, source: 'outer' });
    return carrier;
  },

  _createSystemWindow(carrier) {
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;flex-direction:column;height:100%;';
    // 工具栏
    const toolbar = document.createElement('div');
    toolbar.className = 'system-toolbar';
    const mkBtn = (label, testid, fn, title) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (testid) { b.dataset.testid = testid; b.dataset.targetSystemId = carrier.id; }
      if (title) b.title = title;
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      return b;
    };
    const stateLabel = document.createElement('span');
    stateLabel.style.cssText = 'font-size:11px;min-width:52px;';
    const pauseBtn = mkBtn('暂停', 'system-pause', () => this.pauseResume(carrier.id));
    const stepBtn = mkBtn('单步', 'system-step', () => this.singleStep(carrier.id), '执行一个 50ms 逻辑步');
    const rateSelect = document.createElement('select');
    rateSelect.dataset.testid = 'system-rate';
    rateSelect.dataset.targetSystemId = carrier.id;
    rateSelect.style.cssText = 'font-size:11px;padding:1px 4px;background:rgba(0,0,0,0.35);color:var(--text);border:1px solid var(--border);border-radius:4px;';
    for (const r of [0.5, 1, 2, 4]) {
      const o = document.createElement('option');
      o.value = String(r); o.textContent = r + '×';
      if (r === carrier.rate) o.selected = true;
      rateSelect.appendChild(o);
    }
    rateSelect.addEventListener('change', () => this.setRate(carrier.id, parseFloat(rateSelect.value)));
    const restartBtn = mkBtn('重启', 'system-restart', () => this.restart(carrier.id), '重新载入内核源文件');
    const kernelBtn = mkBtn('内核源码', 'kernel-open', () => {
      Host.Apps.launch('editor', { path: carrier.kernelPath });
    }, '在编辑器中打开内核源文件');
    const snapBtn = mkBtn('快照', 'system-snapshot', () => this.snapshot(carrier.id));
    const forkBtn = mkBtn('分叉', 'system-fork', () => this.fork(carrier.id));
    const closeBtn = mkBtn('关闭', 'system-close', () => this.closeDialog(carrier.id));
    toolbar.appendChild(stateLabel);
    toolbar.appendChild(pauseBtn);
    toolbar.appendChild(stepBtn);
    toolbar.appendChild(rateSelect);
    toolbar.appendChild(restartBtn);
    toolbar.appendChild(kernelBtn);
    toolbar.appendChild(snapBtn);
    toolbar.appendChild(forkBtn);
    toolbar.appendChild(closeBtn);
    const grantLabel = document.createElement('span');
    grantLabel.className = 'dim';
    grantLabel.style.fontSize = '10.5px';
    toolbar.appendChild(grantLabel);
    carrier._toolbar = { stateLabel, pauseBtn, grantLabel, rateSelect };
    content.appendChild(toolbar);
    // 画布
    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'system-canvas-wrap';
    const canvas = document.createElement('canvas');
    canvasWrap.appendChild(canvas);
    const pausedOverlay = document.createElement('div');
    pausedOverlay.className = 'system-paused-overlay';
    pausedOverlay.style.display = 'none';
    pausedOverlay.textContent = '已暂停';
    canvasWrap.appendChild(pausedOverlay);
    content.appendChild(canvasWrap);
    carrier.canvas = canvas;
    carrier.canvasWrap = canvasWrap;
    carrier.pausedOverlay = pausedOverlay;

    const win = WM.createWindow({
      appId: 'system', title: carrier.id + ' — 子系统', icon: Icons.get('system', '#c792ea'),
      badge: '深度 1', badgeColor: '#c792ea',
      w: 720, h: 520, contentEl: content, className: 'system-window',
      data: { carrierId: carrier.id },
      onClose: () => { this.closeDialog(carrier.id); return false; },
      onResize: () => this._resizeCanvas(carrier),
      onFocus: () => this._focusCarrier(carrier, true),
      onBlur: () => this._focusCarrier(carrier, false)
    });
    carrier.window = win;
    this._resizeCanvas(carrier);
    this._bindCanvasInput(carrier);
    // 注册为拖放目标
    Host.registerDropTarget && Host.registerDropTarget({
      el: canvasWrap,
      systemId: carrier.id,
      isSystemCanvas: true,
      carrierId: carrier.id,
      onDrop: (paths, sourceSystem, x, y) => {
        this.deliver(carrier.id, {
          type: 'drop-files', sourceSys: sourceSystem,
          files: paths.map(p => ({ path: p.path, name: p.name, type: p.type })),
          x, y
        });
      },
      onHover: (x, y, paths, sourceSystem) => {
        this.deliver(carrier.id, { type: 'drag-hover', sourceSys: sourceSystem, x, y, files: paths.map(p => ({ path: p.path, name: p.name })) });
      }
    });
  },

  _resizeCanvas(carrier) {
    const wrap = carrier.canvasWrap;
    if (!wrap || !carrier.canvas) return;
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;
    if (carrier.canvas.width !== w * dpr || carrier.canvas.height !== h * dpr) {
      carrier.canvas.width = w * dpr;
      carrier.canvas.height = h * dpr;
      carrier.canvas.style.width = w + 'px';
      carrier.canvas.style.height = h + 'px';
      carrier.ctx = carrier.canvas.getContext('2d');
      carrier.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      carrier.desktopW = w;
      carrier.desktopH = h;
      // 通知内核桌面尺寸变化
      this.deliver(carrier.id, { type: 'rect', w, h });
      if (Host.DisplayDevice) Host.DisplayDevice.markDirty(carrier.id);
    }
  },

  _bindCanvasInput(carrier) {
    const canvas = carrier.canvas;
    const toLocal = (e) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const send = (msg) => {
      if (carrier.state === 'paused' || carrier.state === 'error' || carrier.state === 'closed') return;
      this.deliver(carrier.id, msg);
    };
    canvas.addEventListener('mousedown', (e) => {
      const p = toLocal(e);
      send({ type: 'input', kind: 'mouse', event: 'down', x: p.x, y: p.y, button: e.button });
      try { if (e.button === 0 && canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    canvas.addEventListener('mousemove', (e) => {
      const p = toLocal(e);
      send({ type: 'input', kind: 'mouse', event: 'move', x: p.x, y: p.y, button: e.button, buttons: e.buttons });
    });
    canvas.addEventListener('mouseup', (e) => {
      const p = toLocal(e);
      send({ type: 'input', kind: 'mouse', event: 'up', x: p.x, y: p.y, button: e.button });
    });
    canvas.addEventListener('click', (e) => {
      const p = toLocal(e);
      send({ type: 'input', kind: 'mouse', event: 'click', x: p.x, y: p.y, button: e.button });
    });
    canvas.addEventListener('dblclick', (e) => {
      const p = toLocal(e);
      send({ type: 'input', kind: 'mouse', event: 'dblclick', x: p.x, y: p.y, button: e.button });
    });
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const p = toLocal(e);
      send({ type: 'input', kind: 'mouse', event: 'contextmenu', x: p.x, y: p.y, button: 2 });
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = toLocal(e);
      send({ type: 'input', kind: 'wheel', x: p.x, y: p.y, dx: e.deltaX, dy: e.deltaY });
    }, { passive: false });
    // 键盘：通过隐藏输入框捕获（支持中文输入法）
    canvas.addEventListener('mousedown', () => {
      const ime = document.getElementById('ime-capture');
      if (ime) { ime.focus(); carrier._imeActive = true; }
    });
  },

  _focusCarrier(carrier, focused) {
    this.deliver(carrier.id, { type: 'focus', focused });
    const ime = document.getElementById('ime-capture');
    if (ime) {
      if (focused) { ime.focus(); carrier._imeActive = true; }
      else if (carrier._imeActive) { ime.blur(); carrier._imeActive = false; }
    }
  },

  deliver(id, msg) {
    const c = this.get(id);
    if (!c) return false;
    // 消息体深拷贝（接收方得到发送时的值），并转换为 Lisp 值
    let copy;
    try { copy = Nexus.deserialize(JSON.parse(JSON.stringify(Nexus.serialize(j2l(msg))))); }
    catch (e) { copy = j2l(msg); }
    c.inbox.push(copy);
    if (c.waiting && c.waiting.type === 'sys-recv') c.waiting = null;
    return true;
  },

  // ---------- 跨系统路由 ----------
  sendToSystem(sysId, xmsg) {
    // 学习路由
    if (xmsg.from && xmsg.from.sys && xmsg.from.sys !== 'outer') {
      // 从哪个承载进程收到的由调用方保证；这里按已知路由发送
    }
    const carrierId = this._routes[sysId] || (this.get(sysId) ? sysId : null);
    if (!carrierId) return { ok: false, error: '未知系统: ' + sysId };
    const c = this.get(carrierId);
    if (!c) return { ok: false, error: '系统不存在: ' + sysId };
    this.deliver(carrierId, xmsg);
    return { ok: true };
  },

  learnRoute(sysId, carrierId) {
    if (sysId && sysId !== 'outer') this._routes[sysId] = carrierId;
  },

  // ---------- 生命周期控制 ----------
  pauseResume(id) {
    const c = this.get(id);
    if (!c) return;
    if (c.state === 'paused') {
      c.state = 'running';
      c.wasPaused = true; // 下一个 tick 的 dt 置 0
      if (c.pausedOverlay) c.pausedOverlay.style.display = 'none';
      Notifications.notify({ title: '子系统已继续', body: id, source: 'outer' });
    } else if (c.state === 'running') {
      c.state = 'paused';
      if (c.pausedOverlay) c.pausedOverlay.style.display = 'flex';
      Notifications.notify({ title: '子系统已暂停', body: id + ' 的整棵子树停止推进', source: 'outer' });
    }
    this._updateToolbar(c);
  },

  singleStep(id) {
    const c = this.get(id);
    if (!c || c.state !== 'paused') { UI.toast('单步', '请先暂停子系统'); return; }
    // 执行一个固定逻辑步（50ms × 速率）
    this.deliver(id, { type: 'tick', time: Host.rootClock(), dt: 50 * c.rate, step: true });
    this._runCarrier(c, c.grantCap);
    if (Host.DisplayDevice) Host.DisplayDevice.markDirty(id);
  },

  setRate(id, rate) {
    const c = this.get(id);
    if (!c) return;
    c.rate = rate;
    Notifications.notify({ title: '时间速率已调整', body: id + ' → ' + rate + '×（不增加执行预算）', source: 'outer' });
  },

  setGrant(id, cap) {
    const c = this.get(id);
    if (!c) return;
    c.grantCap = Math.max(500, cap);
    this._updateToolbar(c);
  },

  async restart(id) {
    const c = this.get(id);
    if (!c) return;
    const r = await UI.confirm('重启子系统', '将结束 ' + id + ' 整棵子树的原有进程，重新载入内核源文件 ' + c.kernelPath + '，从初始状态重新启动。\n已保存的文件（磁盘文件）会保留。', { okLabel: '重启' });
    if (r !== 'ok') return;
    const kernelSrc = FS.read(c.kernelPath);
    if (kernelSrc === null) { UI.toast('重启失败', '内核源文件不存在: ' + c.kernelPath); return; }
    const compiled = await Host.compileSource(kernelSrc);
    if (!compiled) {
      c.state = 'error';
      c.error = '内核编译失败';
      this._updateToolbar(c);
      UI.toast('重启失败', '内核程序编译失败，子系统进入内核错误状态');
      return;
    }
    try {
      c.machine = Nexus.createMachine(compiled, Nexus.dict({
        'my-id': c.id, 'parent-id': 'outer', 'tick-ms': 50, 'my-pid': c.pid,
        'kernel-path': c.kernelPath, 'disk-path': c.diskPath
      }));
    } catch (e) {
      c.state = 'error';
      c.error = String(e.message || e);
      this._updateToolbar(c);
      return;
    }
    c.state = 'running';
    c.error = null;
    c.inbox = [];
    c.waiting = null;
    c.clock = 0;
    c.wasPaused = true;
    if (c.pausedOverlay) c.pausedOverlay.style.display = 'none';
    this._updateToolbar(c);
    Notifications.notify({ title: '子系统已重启', body: id + ' 按新内核程序重新启动', source: 'outer' });
  },

  async closeDialog(id) {
    const c = this.get(id);
    if (!c) return true;
    const r = await UI.confirm('关闭子系统', '关闭 ' + id + ' 将停止其中全部程序（整棵子树）。\n已保存的快照仍可重新打开。确定关闭？', { okLabel: '关闭子系统', yesNo: false });
    if (r !== 'ok') return false;
    this.close(id);
    return true;
  },

  close(id) {
    const c = this.get(id);
    if (!c) return;
    c.state = 'closed';
    // 通知内核关闭（尽力而为）
    this.deliver(id, { type: 'shutdown' });
    this._runCarrier(c, 2000);
    if (c.window) {
      c.window.onClose = null;
      WM._removeWindow(c.window);
    }
    Host.unregisterDropTarget && Host.unregisterDropTarget(c.canvasWrap);
    this.carriers = this.carriers.filter(x => x.id !== id);
    // 清理路由
    for (const k of Object.keys(this._routes)) if (this._routes[k] === id) delete this._routes[k];
    Host.Shell.setSystemIndicator(this.carriers.length);
    Notifications.notify({ title: '子系统已关闭', body: id + ' 的全部程序已停止', source: 'outer' });
  },

  focusSystem(id) {
    const c = this.get(id);
    if (c && c.window) {
      if (c.window.minimized) WM.restore(c.window);
      WM.focusWindow(c.window);
    }
  },

  // ---------- 快照 / 分叉 ----------
  async snapshot(id) {
    const c = this.get(id);
    if (!c) return;
    const name = await UI.prompt('创建快照', '快照文件名（保存为根系统文件）', id + '-snapshot-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.snap');
    if (!name) return;
    const snap = this._captureSnapshot(c);
    const path = FS.join('/System', name.endsWith('.snap') ? name : name + '.snap');
    FS.ensureDir('/System');
    const r = FS.write(path, JSON.stringify(snap));
    if (r.ok) Notifications.notify({ title: '快照已保存', body: path + '（' + Host.formatSize(JSON.stringify(snap).length) + '）', source: 'outer' });
    else UI.toast('快照失败', r.error);
  },

  _captureSnapshot(c) {
    return {
      format: 'nested-snapshot', version: 1,
      id: c.id, parentId: c.parentId, savedAt: Date.now(),
      grantCap: c.grantCap, rate: c.rate, clock: c.clock,
      machine: Nexus.serialize(c.machine),
      inbox: Nexus.serialize(c.inbox),
      waiting: c.waiting,
      desktopW: c.desktopW, desktopH: c.desktopH
    };
  },

  async restoreDialog() {
    // 从文件恢复：列出 /System 下的 .snap 文件
    const items = (FS.list('/System') || []).filter(i => i.name.endsWith('.snap'));
    if (!items.length) { UI.toast('恢复快照', '/System 下没有快照文件'); return; }
    // 简单选择：使用 prompt 输入文件名
    const name = await UI.prompt('恢复快照', '输入快照文件名（/System 下）', items[0].name);
    if (!name) return;
    await this.restoreFromFile(FS.join('/System', name), null);
  },

  async restoreFromFile(path, targetId) {
    const text = FS.read(path);
    if (text === null) { UI.toast('恢复失败', '文件不存在: ' + path); return null; }
    let snap;
    try { snap = JSON.parse(text); } catch (e) { UI.toast('恢复失败', '快照格式错误'); return null; }
    if (snap.format !== 'nested-snapshot') { UI.toast('恢复失败', '不是快照文件'); return null; }
    let c = targetId ? this.get(targetId) : this.get(snap.id);
    if (!c) {
      // 原实例不存在：以快照 id 重新创建
      c = await this.create({ id: snap.id, skipConfirm: true });
      if (!c) return null;
    }
    try {
      c.machine = Nexus.deserialize(snap.machine);
      c.inbox = Nexus.deserialize(snap.inbox) || [];
      c.waiting = snap.waiting || null;
      c.grantCap = snap.grantCap || c.grantCap;
      c.rate = snap.rate || c.rate;
      c.clock = snap.clock || 0;
      c.state = 'running';
      c.error = null;
      c.wasPaused = true;
      if (c.pausedOverlay) c.pausedOverlay.style.display = 'none';
      this._updateToolbar(c);
      if (Host.DisplayDevice) Host.DisplayDevice.markDirty(c.id);
      Notifications.notify({ title: '快照已恢复', body: c.id + ' 从 ' + path + ' 恢复，从保存时刻续行', source: 'outer' });
      return c;
    } catch (e) {
      UI.toast('恢复失败', String(e.message || e));
      return null;
    }
  },

  async fork(id) {
    const c = this.get(id);
    if (!c) return;
    const snap = this._captureSnapshot(c);
    const newId = this.nextId();
    // 分叉：新实例身份，内部关系指向分叉内节点（内核程序在启动时通过 my-id 识别）
    snap.id = newId;
    const tempPath = '/System/.fork-' + newId + '.snap';
    FS.write(tempPath, JSON.stringify(snap));
    const created = await this.create({ id: newId });
    if (!created) { FS.del(tempPath, { recycle: false }); return null; }
    try {
      created.machine = Nexus.deserialize(snap.machine);
      created.inbox = Nexus.deserialize(snap.inbox) || [];
      created.waiting = snap.waiting || null;
      created.clock = snap.clock || 0;
      created.wasPaused = true;
      // 通知内核自己是分叉实例（新身份）
      this.deliver(newId, { type: 'forked', newId, originalId: id });
      Notifications.notify({ title: '子树已分叉', body: id + ' → ' + newId + '，两者此后独立运行', source: 'outer' });
      return created;
    } catch (e) {
      UI.toast('分叉失败', String(e.message || e));
      return null;
    } finally {
      FS.del(tempPath, { recycle: false });
    }
  },

  // ---------- 投送 ----------
  handleProjectionMessage(from, body) {
    if (!body || !body.type) return { ok: false, error: '空消息' };
    if (body.type === 'project-request') {
      // from: {sys, pid} 源应用；body: {viewId, appId, title, width, height, sourceWindowId, kind}
      const sourceSys = from.sys;
      const viewId = body.viewId;
      // 每个源窗口至多一个投送窗口：再次投送聚焦已有窗口
      for (const c of this.carriers) {
        for (const vid of Object.keys(c.projections)) {
          const p = c.projections[vid];
          if (p.sourceSys === sourceSys && p.sourceWindowId === body.sourceWindowId) {
            if (p.window.minimized) WM.restore(p.window);
            WM.focusWindow(p.window);
            this._replyProjection(from, { type: 'project-created', viewId: vid, width: p.width, height: p.height, windowId: p.window.id, existing: true });
            return { ok: true };
          }
        }
      }
      const content = document.createElement('div');
      content.style.cssText = 'display:flex;flex-direction:column;height:100%;';
      const srcBar = document.createElement('div');
      srcBar.className = 'projection-src';
      srcBar.innerHTML = '<span>投送自</span><b></b><span class="dim"></span>';
      srcBar.querySelector('b').textContent = body.title || body.appId;
      srcBar.querySelector('.dim').textContent = sourceSys + ' · 源窗口 ' + (body.sourceWindowId || '?');
      content.appendChild(srcBar);
      const canvasWrap = document.createElement('div');
      canvasWrap.style.cssText = 'flex:1;position:relative;overflow:hidden;background:#05070c;';
      const canvas = document.createElement('canvas');
      canvasWrap.appendChild(canvas);
      content.appendChild(canvasWrap);
      const proj = {
        viewId, sourceSys, sourcePid: from.pid, sourceWindowId: body.sourceWindowId,
        appId: body.appId, kind: body.kind, width: 0, height: 0,
        canvas, canvasWrap, ctx: null, window: null, carrier: null
      };
      const win = WM.createWindow({
        appId: 'projection', title: '投送 — ' + (body.title || body.appId) + '（来自 ' + sourceSys + '）',
        icon: Icons.get('projection', '#f2c230'),
        w: body.width || 640, h: (body.height || 420) + 26,
        contentEl: content, className: 'projection-window',
        sourceSystemId: sourceSys, sourceWindowId: body.sourceWindowId, sourceAppId: body.appId,
        onClose: () => {
          // 关闭投送只取消视图
          this._removeProjection(proj);
          this._replyProjection({ sys: sourceSys, pid: from.pid }, { type: 'project-closed', viewId });
          return true;
        },
        onResize: () => this._resizeProjection(proj),
        onFocus: () => this._focusProjection(proj, true),
        onBlur: () => this._focusProjection(proj, false)
      });
      proj.window = win;
      // 挂到来源的顶层承载进程上管理
      const carrierId = this._routes[sourceSys] || (this.get(sourceSys) ? sourceSys : null);
      const carrier = carrierId ? this.get(carrierId) : null;
      if (carrier) { carrier.projections[viewId] = proj; proj.carrier = carrier; }
      else { this._orphanProjections = this._orphanProjections || {}; this._orphanProjections[viewId] = proj; }
      this._resizeProjection(proj);
      this._bindProjectionInput(proj);
      this._replyProjection(from, {
        type: 'project-created', viewId, windowId: win.id,
        width: proj.width, height: proj.height
      });
      Notifications.notify({ title: '投送已创建', body: (body.title || body.appId) + ' → 根桌面（来自 ' + sourceSys + '）', source: 'outer' });
      return { ok: true };
    }
    if (body.type === 'project-close') {
      const proj = this._findProjection(body.viewId);
      if (proj) {
        proj.window.onClose = null;
        WM._removeWindow(proj.window);
        this._removeProjection(proj);
      }
      return { ok: true };
    }
    return { ok: false, error: '未知投送消息' };
  },

  _replyProjection(to, msg) {
    Host.routeMessage({ sys: 'outer', service: 'projection-hub' }, to, msg);
  },

  _findProjection(viewId) {
    for (const c of this.carriers) {
      if (c.projections[viewId]) return c.projections[viewId];
    }
    if (this._orphanProjections && this._orphanProjections[viewId]) return this._orphanProjections[viewId];
    return null;
  },

  _removeProjection(proj) {
    if (proj.carrier) delete proj.carrier.projections[proj.viewId];
    if (this._orphanProjections) delete this._orphanProjections[proj.viewId];
    if (Host.DisplayDevice) Host.DisplayDevice.removeView(proj.viewId);
  },

  _resizeProjection(proj) {
    const rect = proj.canvasWrap.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;
    proj.canvas.width = w * dpr;
    proj.canvas.height = h * dpr;
    proj.canvas.style.width = w + 'px';
    proj.canvas.style.height = h + 'px';
    proj.ctx = proj.canvas.getContext('2d');
    proj.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const changed = (proj.width !== w || proj.height !== h);
    proj.width = w; proj.height = h;
    if (changed) {
      // 通知源应用视图尺寸变化（重新布局）
      Host.routeMessage({ sys: 'outer', service: 'projection-hub' }, { sys: proj.sourceSys, pid: proj.sourcePid }, {
        type: 'project-resized', viewId: proj.viewId, width: w, height: h
      });
      if (Host.DisplayDevice) Host.DisplayDevice.markViewDirty(proj.viewId);
    }
  },

  _bindProjectionInput(proj) {
    const canvas = proj.canvas;
    const toLocal = (e) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const send = (msg) => {
      Host.routeMessage({ sys: 'outer', service: 'projection-hub' }, { sys: proj.sourceSys, pid: proj.sourcePid }, Object.assign({ type: 'proj-input', viewId: proj.viewId }, msg));
    };
    canvas.addEventListener('mousedown', (e) => { const p = toLocal(e); send({ kind: 'mouse', event: 'down', x: p.x, y: p.y, button: e.button }); e.preventDefault(); });
    canvas.addEventListener('mousemove', (e) => { const p = toLocal(e); send({ kind: 'mouse', event: 'move', x: p.x, y: p.y, button: e.button, buttons: e.buttons }); });
    canvas.addEventListener('mouseup', (e) => { const p = toLocal(e); send({ kind: 'mouse', event: 'up', x: p.x, y: p.y, button: e.button }); });
    canvas.addEventListener('click', (e) => { const p = toLocal(e); send({ kind: 'mouse', event: 'click', x: p.x, y: p.y, button: e.button }); });
    canvas.addEventListener('dblclick', (e) => { const p = toLocal(e); send({ kind: 'mouse', event: 'dblclick', x: p.x, y: p.y, button: e.button }); });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); const p = toLocal(e); send({ kind: 'wheel', x: p.x, y: p.y, dx: e.deltaX, dy: e.deltaY }); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); const p = toLocal(e); send({ kind: 'mouse', event: 'contextmenu', x: p.x, y: p.y, button: 2 }); });
    canvas.addEventListener('mousedown', () => {
      const ime = document.getElementById('ime-capture');
      if (ime) { ime.focus(); proj._imeActive = true; proj._imeTarget = { sys: proj.sourceSys, pid: proj.sourcePid, viewId: proj.viewId }; }
    });
  },

  _focusProjection(proj, focused) {
    Host.routeMessage({ sys: 'outer', service: 'projection-hub' }, { sys: proj.sourceSys, pid: proj.sourcePid }, {
      type: 'proj-focus', viewId: proj.viewId, focused
    });
    const ime = document.getElementById('ime-capture');
    if (ime) {
      if (focused) { ime.focus(); proj._imeActive = true; proj._imeTarget = { sys: proj.sourceSys, pid: proj.sourcePid, viewId: proj.viewId }; }
      else if (proj._imeActive) { ime.blur(); proj._imeActive = false; }
    }
  },

  // ---------- 文件传输 ----------
  handleFileHubMessage(from, body) {
    if (!body || !body.type) return { ok: false, error: '空消息' };
    if (body.type === 'file-read-request') {
      // 读取根系统文件，回复请求方
      const content = FS.read(body.path);
      const stat = FS.stat(body.path);
      Host.routeMessage({ sys: 'outer', service: 'file-hub' }, from, {
        type: 'file-read-reply', corrId: body.corrId, path: body.path,
        content: content, ok: content !== null,
        isDir: stat ? stat.type === 'dir' : false,
        error: content === null ? '文件不存在' : null
      });
      return { ok: true };
    }
    if (body.type === 'file-read-reply') {
      // 来自子系统的回复（转发给等待中的请求方）
      this._resolveFileRequest(body.corrId, body);
      return { ok: true };
    }
    return { ok: false, error: '未知文件中心消息' };
  },

  _fileRequests: {},
  _fileCorrCounter: 1,

  fetchRemoteFile(sysId, path, timeoutMs) {
    // 从指定系统读取文件内容（Promise）
    if (sysId === 'outer') return Promise.resolve(FS.read(path));
    return new Promise((resolve) => {
      const corrId = 'file-' + (this._fileCorrCounter++);
      const timer = setTimeout(() => {
        delete this._fileRequests[corrId];
        resolve(null);
      }, timeoutMs || 8000);
      this._fileRequests[corrId] = { resolve, timer };
      this.sendToSystem(sysId, {
        type: 'xmsg',
        from: { sys: 'outer', service: 'file-hub' },
        to: { sys: sysId, service: 'file-hub' },
        body: { type: 'file-read-request', corrId, path, replyTo: { sys: 'outer', service: 'file-hub' } }
      });
    });
  },

  _resolveFileRequest(corrId, body) {
    const r = this._fileRequests[corrId];
    if (r) {
      clearTimeout(r.timer);
      delete this._fileRequests[corrId];
      r.resolve(body.ok ? body.content : null);
    }
  },

  // 收到来自承载进程的跨层消息
  handleXmsg(carrier, xmsg) {
    // 学习路由
    if (xmsg.from && xmsg.from.sys) this.learnRoute(xmsg.from.sys, carrier.id);
    const to = xmsg.to;
    if (!to) return;
    if (to.sys === 'outer') {
      if (to.service) {
        Host.handleServiceMessage(xmsg.from, to.service, xmsg.body);
      } else if (to.pid !== undefined) {
        if (!RootPrograms.deliver(to.pid, xmsg.body)) {
          // 回复发送方目标不存在
          Host.routeMessage({ sys: 'outer', pid: to.pid }, xmsg.from, { type: 'delivery-failed', originalTo: to });
        }
      }
      return;
    }
    // 转发给其他系统
    this.sendToSystem(to.sys, xmsg);
  },

  // ---------- 调度 ----------
  schedule(pool) {
    const running = this.carriers.filter(c => c.state === 'running');
    if (!running.length) return 0;
    let used = 0;
    const n = running.length;
    for (let i = 0; i < n; i++) {
      const idx = (this._rrIndex + i) % n;
      const c = running[idx];
      if (pool - used <= 0) break;
      const fairShare = Math.floor((pool - used) / (n - i));
      const grant = Math.min(c.grantCap, Math.max(500, fairShare));
      // 投递 tick 消息
      const dt = c.wasPaused ? 0 : 50 * c.rate;
      c.wasPaused = false;
      this.deliver(c.id, { type: 'tick', time: Host.rootClock(), dt });
      used += this._runCarrier(c, grant);
    }
    this._rrIndex = (this._rrIndex + 1) % Math.max(n, 1);
    return used;
  },

  _runCarrier(c, grant) {
    if (c.state !== 'running' && c.state !== 'paused') return 0;
    const ctx = {
      remaining: grant,
      log: (s) => { c.logs.push(s); if (c.logs.length > 200) c.logs.shift(); }
    };
    const before = c.machine.steps.self + c.machine.steps.child;
    let guard = 0;
    while (ctx.remaining > 0 && guard++ < 500) {
      const r = Nexus.runMachine(c.machine, ctx, ctx.remaining);
      if (r.status === 'syscall') {
        const resolved = this._resolveCarrierSyscall(c, r.event);
        if (resolved.blocked) {
          c.waiting = { type: r.event.name, args: r.event.args, until: resolved.until };
          break;
        }
        Nexus.resumeFromTrap(c.machine, resolved.value);
        continue;
      }
      if (r.status === 'done') {
        c.state = 'closed';
        c.error = null;
        Notifications.notify({ title: '内核程序结束', body: c.id + ' 的内核程序已执行完毕', source: 'outer' });
        break;
      }
      if (r.status === 'error') {
        c.state = 'error';
        c.error = c.machine.error.message;
        Notifications.notify({ title: '内核错误', body: c.id + ': ' + c.machine.error.message + '（父系统与兄弟系统不受影响）', source: 'outer' });
        break;
      }
      break;
    }
    // 唤醒检查
    if (c.waiting) {
      if (c.waiting.type === 'sys-sleep' && Host.rootClock() >= (c.waiting.until || 0)) {
        c.waiting = null;
        Nexus.resumeFromTrap(c.machine, null);
      } else if (c.waiting.type === 'sys-recv' && c.inbox.length) {
        const msg = c.inbox.shift();
        c.waiting = null;
        Nexus.resumeFromTrap(c.machine, msg);
      }
    }
    const after = c.machine.steps.self + c.machine.steps.child;
    c.stepsLastTick = after - before;
    this._updateToolbar(c);
    return after - before;
  },

  _resolveCarrierSyscall(c, event) {
    const args = event.args;
    const name = event.name;
    const D = Nexus.dict;
    switch (name) {
      case 'sys-time': return { value: Host.rootClock() };
      case 'sys-sleep': {
        const ms = Number(args[0]) || 0;
        return { blocked: true, until: Host.rootClock() + ms };
      }
      case 'sys-self': return { value: c.pid };
      case 'sys-recv': {
        if (c.inbox.length) return { value: c.inbox.shift() };
        return { blocked: true };
      }
      case 'sys-try-recv': return { value: c.inbox.length ? c.inbox.shift() : null };
      case 'sys-send': {
        const target = l2j(args[0]), body = l2j(args[1]);
        let to = target;
        if (typeof to === 'number') to = { sys: c.id, pid: to };
        const r = Host.routeMessage({ sys: c.id, pid: c.pid }, to, body);
        return { value: D({ ok: r.ok, error: r.error || null }) };
      }
      case 'sys-read': {
        const content = FS.read(String(args[0]));
        return { value: content === null ? null : content };
      }
      case 'sys-write': {
        const r = FS.write(String(args[0]), args[1] === undefined || args[1] === null ? '' : (typeof args[1] === 'string' ? args[1] : Nexus.print(args[1])));
        return { value: D({ ok: r.ok, error: r.error || null }) };
      }
      case 'sys-list': {
        const items = FS.list(String(args[0]));
        if (!items) return { value: D({ ok: false, error: '目录不存在' }) };
        return { value: D({ ok: true, items: items.map(it => D({ name: it.name, path: it.path, type: it.type, size: (FS.stat(it.path) || {}).size || 0 })) }) };
      }
      case 'sys-del': { const r = FS.del(String(args[0]), { recycle: false }); return { value: D({ ok: r.ok, error: r.error || null }) }; }
      case 'sys-mkdir': { const r = FS.mkdir(String(args[0])); return { value: D({ ok: r.ok, error: r.error || null }) }; }
      case 'sys-copy': { const r = FS.copy(String(args[0]), String(args[1])); return { value: D({ ok: r.ok, error: r.error || null }) }; }
      case 'sys-move': { const r = FS.move(String(args[0]), String(args[1])); return { value: D({ ok: r.ok, error: r.error || null }) }; }
      case 'sys-stat': {
        const st = FS.stat(String(args[0]));
        return { value: st ? D({ ok: true, type: st.type, size: st.size }) : D({ ok: false, error: '不存在' }) };
      }
      case 'sys-draw': {
        // args: (target, cmds)
        const target = args[0], cmds = args[1];
        if (Host.DisplayDevice) Host.DisplayDevice.submitDraw(c, target, cmds);
        return { value: D({ ok: true }) };
      }
      case 'sys-scene': {
        if (Host.DisplayDevice) Host.DisplayDevice.submitScene(c, args[0]);
        return { value: D({ ok: true }) };
      }
      case 'sys-load': {
        const path = String(args[0]);
        const src = FS.read(path);
        if (src === null) return { value: D({ error: '文件不存在: ' + path }) };
        try {
          const forms = Nexus.parse(src);
          return { value: D({ '__eval': [Nexus.sym('begin')].concat(forms) }) };
        } catch (e) {
          return { value: D({ error: String(e.message || e) }) };
        }
      }
      case 'sys-parse': {
        try {
          return { value: Nexus.parse(typeof args[0] === 'string' ? args[0] : Nexus.print(args[0])) };
        } catch (e) {
          return { value: D({ error: String(e.message || e) }) };
        }
      }
      case 'sys-log': {
        c.logs.push(args.map(a => typeof a === 'string' ? a : Nexus.print(a)).join(' '));
        if (c.logs.length > 200) c.logs.shift();
        return { value: null };
      }
      case 'sys-budget-info': {
        return { value: D({ grantCap: c.grantCap, lastTick: c.stepsLastTick, rootBudget: Settings.data.rootBudget, clock: Host.rootClock() }) };
      }
      case 'sys-quota-info': {
        return { value: D({ memUsed: c.machine.memUsed, memQuota: Settings.data.memQuota, storageUsed: FS.usage(), storageQuota: Settings.data.storageQuota }) };
      }
      case 'sys-proc-info': {
        return { value: D({ pid: c.pid, id: c.id, state: c.state, memUsed: c.machine.memUsed, stepsSelf: c.machine.steps.self, stepsChild: c.machine.steps.child, clock: c.clock }) };
      }
      case 'sys-input-focus': {
        return { value: D({ focused: WM.focusedId === (c.window && c.window.id) }) };
      }
      default:
        return { value: D({ error: '根系统不支持的系统调用: ' + name }) };
    }
  },

  _updateToolbar(c) {
    if (!c._toolbar) return;
    const t = c._toolbar;
    t.stateLabel.textContent = c.state === 'running' ? '● 运行' : c.state === 'paused' ? '❚❚ 暂停' : c.state === 'error' ? '✕ 错误' : c.state;
    t.stateLabel.style.color = c.state === 'running' ? 'var(--ok)' : c.state === 'paused' ? 'var(--warn)' : 'var(--danger)';
    t.pauseBtn.textContent = c.state === 'paused' ? '继续' : '暂停';
    let kclock = c.clock || 0;
    try {
      const r = Nexus.lookupEnv(c.machine, 1, '*clock*');
      if (r.found && typeof r.value === 'number') kclock = r.value;
    } catch (e) {}
    c.clock = kclock;
    t.grantLabel.textContent = '拨付上限 ' + c.grantCap + ' · 本步 ' + (c.stepsLastTick || 0) + ' · 时钟 ' + (kclock / 1000).toFixed(1) + 's' + (c.error ? ' · ' + c.error : '');
  },

  // ---------- 检查接口聚合 ----------
  async inspectSubtree() {
    // 向每个直属承载进程请求其子树信息
    const results = [];
    for (const c of this.carriers) {
      const corrId = 'inspect-' + (this._corrCounter++);
      const p = new Promise((resolve) => {
        const timer = setTimeout(() => { delete this._pendingRequests[corrId]; resolve(null); }, 3000);
        this._pendingRequests[corrId] = { resolve, timer };
      });
      this.deliver(c.id, { type: 'inspect-request', corrId, replyTo: { sys: 'outer', service: 'root-program' } });
      const r = await p;
      if (r) results.push(r);
    }
    return results;
  },

  resolveInspect(corrId, body) {
    const r = this._pendingRequests[corrId];
    if (r) {
      clearTimeout(r.timer);
      delete this._pendingRequests[corrId];
      r.resolve(body);
      return true;
    }
    return false;
  }
};

// ================= 根调度器 =================
const Scheduler = Host.Scheduler = {
  _timer: null,
  _clock: 0,
  _debt: 0,
  _carryover: 0,
  _lastRealTime: 0,

  start() {
    this._lastRealTime = performance.now();
    this._timer = setInterval(() => this._tick(), 50);
    // IME 输入捕获
    this._bindIME();
  },

  _bindIME() {
    const ime = document.getElementById('ime-capture');
    if (!ime) return;
    ime.addEventListener('keydown', (e) => {
      // 只转发非打印键；打印字符由 input 事件携带（支持中文输入法）
      const printable = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (printable) return;
      const target = this._imeTarget();
      if (!target) return;
      e.preventDefault();
      this._sendKey(target, {
        kind: 'key', key: e.key, code: e.code,
        ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey
      });
    });
    ime.addEventListener('input', (e) => {
      const target = this._imeTarget();
      if (!target) return;
      const text = ime.value;
      if (text) {
        this._sendKey(target, { kind: 'text', text });
        ime.value = '';
      }
    });
    ime.addEventListener('compositionend', (e) => {
      const target = this._imeTarget();
      if (!target) return;
      if (e.data) this._sendKey(target, { kind: 'text', text: e.data });
      ime.value = '';
    });
  },

  _imeTarget() {
    // 当前聚焦的系统窗口或投送窗口
    const win = WM.getWindow(WM.focusedId);
    if (!win) return null;
    if (win.appId === 'system' && win.data && win.data.carrierId) {
      const c = Carriers.get(win.data.carrierId);
      if (c && c.state === 'running') return { type: 'carrier', id: c.id };
      return null;
    }
    if (win.appId === 'projection') {
      // 找到对应的 projection
      for (const c of Carriers.carriers) {
        for (const vid of Object.keys(c.projections)) {
          if (c.projections[vid].window === win) {
            const p = c.projections[vid];
            return { type: 'projection', sys: p.sourceSys, pid: p.sourcePid, viewId: vid };
          }
        }
      }
    }
    return null;
  },

  _sendKey(target, msg) {
    if (target.type === 'carrier') {
      Carriers.deliver(target.id, Object.assign({ type: 'input' }, msg));
    } else if (target.type === 'projection') {
      Host.routeMessage({ sys: 'outer', service: 'projection-hub' }, { sys: target.sys, pid: target.pid }, Object.assign({ type: 'proj-input', viewId: target.viewId }, msg));
    }
  },

  _tick() {
    const now = performance.now();
    const realDelta = now - this._lastRealTime;
    this._lastRealTime = now;
    // 根系统虚拟时钟：每个逻辑步 50ms（真实时间漂移过大时追赶，但不无限累积）
    this._clock += 50;
    Host._rootClock = this._clock;

    // 预算池
    let pool = Settings.data.rootBudget + this._carryover - this._debt;
    this._debt = 0;
    this._carryover = 0;
    if (pool < 0) pool = 0;

    const usedByCarriers = Carriers.schedule(pool);
    pool -= usedByCarriers;
    const usedByPrograms = RootPrograms.schedule(Math.max(0, pool));
    pool -= usedByPrograms;
    this._carryover = Math.min(Math.max(0, pool), Settings.data.rootBudget * 0.5);

    // 显示设备重绘
    if (Host.DisplayDevice) Host.DisplayDevice.renderDirty();

    // 更新工具栏读数
    for (const c of Carriers.carriers) Carriers._updateToolbar(c);
  }
};

Host.rootClock = () => Host._rootClock || 0;
Host.charge = function (n) {
  // 原生应用工作计费：记入下一逻辑步的债务
  Scheduler._debt += n;
};
Host.memUsage = function () {
  let total = 0;
  for (const c of Carriers.carriers) total += c.machine.memUsed;
  for (const p of RootPrograms.processes) total += p.machine.memUsed;
  return total;
};

})();
