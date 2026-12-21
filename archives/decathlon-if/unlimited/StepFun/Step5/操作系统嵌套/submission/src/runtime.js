import { compile, VM, installBuiltins } from './compiler.js';
import { VFS, seedVFS, KERNEL_SOURCE, DEFAULT_SCENE } from './fixtures.js';
import { clone, uid, clamp } from './utils.js';

const SERVICE_DEFS = [
  ['kernel', '系统内核', 96 * 1024, 80],
  ['wm', '窗口管理', 72 * 1024, 40],
  ['files', '文件服务', 48 * 1024, 60],
  ['scene', '飞行场景', 192 * 1024, 120],
  ['effects', '环境特效', 96 * 1024, 80],
  ['flight-physics', '飞行动力学', 128 * 1024, 180],
  ['chart-receiver', '图表数据接收', 64 * 1024, 80],
  ['chart-renderer', '图表绘制', 96 * 1024, 100],
  ['compiler', '编译器', 128 * 1024, 100]
];

export class SystemRuntime {
  constructor(host, options = {}) {
    this.host = host;
    this.id = options.id || 'outer';
    this.parent = options.parent || null;
    this.parentId = this.parent?.id || null;
    this.name = options.name || (this.isRoot ? '根系统' : this.id);
    this.depth = this.parent ? this.parent.depth + 1 : 0;
    this.isRoot = !this.parent;
    this.state = 'running';
    this.paused = false;
    this.rate = options.rate || 1;
    this.budget = options.budget || (this.isRoot ? 3000 : Math.max(360, Math.floor((this.parent?.budget || 1200) * 0.52)));
    this.granted = 0;
    this.memoryLimit = options.memoryLimit || (this.isRoot ? 256 * 1024 * 1024 : Math.max(24 * 1024 * 1024, Math.floor((this.parent?.memoryLimit || 96 * 1024 * 1024) * 0.55)));
    this.storageLimit = options.storageLimit || (this.isRoot ? 12 * 1024 * 1024 : Math.max(2 * 1024 * 1024, Math.floor((this.parent?.storageLimit || 6 * 1024 * 1024) * 0.58)));
    this.kernelPath = options.kernelPath || `/System/kernels/${this.id}.kernel`;
    this.kernelSource = options.kernelSource || KERNEL_SOURCE;
    this.time = 0;
    this.tickCount = 0;
    this.processes = new Map();
    this.aliases = new Map();
    this.windows = new Map();
    this.children = [];
    this.focusWindowId = null;
    this.zCounter = 20;
    this.config = { quantum: 18, scheduler: 'round-robin', grantRatio: 0.58, messageRule: 'fifo', fileSort: 'name', windowRule: 'focus', hitRule: 'topmost', chartRule: 'grouped' };
    this.tickRemaining = 0;
    this.tickAllocation = 0;
    this.currentRealDt = .1;
    this.kernelDriven = false;
    this.customSyscalls = new Map();
    this.customSyscallDefs = new Map();
    this.notifications = [];
    this.fileClipboard = null;
    this.pendingFileOps = [];
    this.workCompleted = 0;
    this.rngState = (24 + this.depth * 7919) >>> 0;
    this.vfs = new VFS(this.id, this.storageLimit);
    seedVFS(this.vfs, this.isRoot);
    this.storageLimit = this.vfs.storageLimit;
    this.initProcesses();
  }
  get ancestors() { const out = []; let p = this.parent; while (p) { out.push(p); p = p.parent; } return out; }
  get effectivelyPaused() { return this.paused || this.ancestors.some((a) => a.paused || a.state === 'stopped'); }
  get displayState() {
    if (this.state === 'error') return 'error';
    if (this.state === 'stopped') return 'stopped';
    if (this.effectivelyPaused) return 'paused';
    return 'running';
  }
  random() {
    this.rngState = (1664525 * this.rngState + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }
  initProcesses() {
    if (this.isRoot) {
      this.addProcess({ id: `${this.id}:root-kernel`, name: '根系统内核', kind: 'kernel', memory: 160 * 1024, quota: 100, native: true });
    } else {
      try {
        const program = compile(this.kernelSource);
        const p = this.addProcess({ id: `${this.id}:kernel`, name: `${this.name} 内核程序`, kind: 'kernel', source: this.kernelPath, memory: 160 * 1024, quota: 100 });
        p.program = program;
        p.vm = new VM(program, this, p);
        installBuiltins(p.vm);
        this.kernelDriven = /kernel\.ready/.test(this.kernelSource);
        if (p.state === 'error') this.state = 'error';
      } catch (e) {
        this.state = 'error'; this.error = e.message;
        this.host?.onKernelError?.(this, e);
      }
    }
    for (const [kind, name, memory, quota] of SERVICE_DEFS) {
      if (kind === 'kernel') continue;
      this.addProcess({ id: `${this.id}:${kind}`, alias: kind === 'flight-physics' ? 'physics' : kind, name, kind, memory, quota, native: true, serviceState: {} });
    }
    this.addProcess({ id: `${this.id}:spreadsheet`, name: '电子表格服务', kind: 'spreadsheet', memory: 128 * 1024, quota: 120, native: true });
    this.addProcess({ id: `${this.id}:widgets`, name: '小组件服务', kind: 'widgets', memory: 48 * 1024, quota: 40, native: true });
    this.startBuiltinProgram('/System/window-manager.os', '窗口管理程序', 'wm-program');
    this.startBuiltinProgram('/System/files-service.os', '文件服务程序', 'files-program');
    this.startBuiltinProgram('/System/player-service.os', '播放器服务程序', 'player-program');
    this.startBuiltinProgram('/System/chart-service.os', '图表服务程序', 'chart-program');
    this.startBuiltinProgram('/System/timing.os', '演出时序程序', 'timing-program');
    this.startBuiltinProgram('/Programs/compiler.os', '编译器程序', 'compiler-program');
  }
  startBuiltinProgram(source, name, kind) {
    try { this.startProgram(source, { name, kind, quota: 70 }); } catch {}
  }
  addProcess(options) {
    const p = {
      id: options.id || `${this.id}:p-${this.processes.size + 1}`,
      name: options.name || options.source || '程序',
      kind: options.kind || 'user',
      source: options.source || '',
      state: 'ready', quota: options.quota ?? 80, memory: options.memory ?? 64 * 1024,
      consumed: 0, totalWork: 0, remainingWork: 0, error: '', messages: [], waitUntil: 0,
      native: !!options.native, program: options.program || null, vm: null, serviceState: options.serviceState || {},
      caller: options.caller || null, exitCode: null, steps: 0, workProgress: 0, childId: options.childId || null,
      waitType: null, hasPendingValue: false
    };
    this.processes.set(p.id, p);
    if (options.alias) this.aliases.set(options.alias, p.id);
    return p;
  }
  removeProcess(id) { const p = this.processes.get(id); if (!p) return false; p.state = 'ended'; this.processes.delete(id); for (const [k, v] of this.aliases) if (v === id) this.aliases.delete(k); return true; }
  resolveProcess(target) {
    if (this.processes.has(target)) return target;
    if (this.aliases.has(target)) return this.aliases.get(target);
    const found = [...this.processes.values()].find((p) => p.name === target || p.source === target);
    return found?.id || null;
  }
  startProgram(source, options = {}) {
    try {
      const path = source.startsWith('/') ? source : `/Programs/${source}`;
      const text = this.vfs.read(path);
      const program = compile(text);
      if (this.memoryUsed() + 96 * 1024 > this.memoryLimit) throw new Error('内存配额不足，无法启动程序');
      const p = this.addProcess({ id: `${this.id}:user-${uid('p').slice(-7)}`, name: options.name || path.split('/').pop(), kind: options.kind || 'user', source: path, quota: options.quota || 100, memory: 96 * 1024, caller: options.caller, serviceState: options.serviceState || {} });
      p.program = program; p.vm = new VM(program, this, p); installBuiltins(p.vm);
      this.host?.onProcessChange?.(this);
      return p.id;
    } catch (e) {
      this.host?.toast?.(this, `程序启动失败：${e.message}`, 'bad');
      return null;
    }
  }
  endProcess(id) {
    const p = this.processes.get(id); if (!p) return false;
    p.state = 'ended'; p.messages.length = 0; p.remainingWork = 0;
    if (p.kind === 'carrier' && p.childId) {
      const child = this.children.find((c) => c.id === p.childId);
      if (child) { child.stop(false); this.host?.onSystemStopped?.(child); }
      this.processes.delete(id);
      this.host?.onProcessChange?.(this);
      return true;
    }
    if (p.kind === 'flight') for (const w of this.windows.values()) if (w.appId === 'player' && w.data?.flightControllerPid === p.id) w.data.flightControllerPid = null;
    p.memory = 0;
    this.host?.onProcessChange?.(this);
    return true;
  }
  suspendProcess(id) { const p = this.processes.get(id); if (!p || ['ended', 'error'].includes(p.state)) return false; p.state = 'suspended'; this.host?.onProcessChange?.(this); return true; }
  resumeProcess(id) { const p = this.processes.get(id); if (!p || ['ended', 'error'].includes(p.state)) return false; p.state = 'ready'; this.host?.onProcessChange?.(this); return true; }
  sendMessage(target, message, sender = 'system') {
    const id = this.resolveProcess(target);
    if (!id) return { ok: false, error: `目标进程不存在：${target}` };
    const p = this.processes.get(id);
    if (p.state === 'waiting' && p.waitType === 'recv') {
      p.pendingValue = clone(message); p.hasPendingValue = true; p.state = 'ready';
    } else if (this.config.messageRule === 'drop' && p.messages.length >= 8) {
      p.messages.shift();
    } else if (this.config.messageRule === 'lifo') p.messages.unshift({ from: sender, value: clone(message), at: this.time });
    else p.messages.push({ from: sender, value: clone(message), at: this.time });
    this.host?.onProcessChange?.(this);
    return { ok: true, target: id, queued: p.messages.length };
  }
  report(p, message) {
    p.output = String(p.output || '') + message + '\n';
    if (p.output.length > 12000) p.output = p.output.slice(-12000);
    this.host?.onProgramOutput?.(this, p, message);
  }
  reportProcessError(p, error) {
    p.error = error.message; p.state = 'error'; p.remainingWork = 0;
    this.host?.toast?.(this, `${p.name} 异常：${error.message}`, 'bad');
    this.host?.onProcessChange?.(this);
  }
  registerSyscall(name, fn, functionName = '') { this.customSyscalls.set(name, fn); if (functionName) this.customSyscallDefs.set(name, functionName); }
  syscall(p, name, args) {
    if (name === 'register') { this.registerSyscall(args[0], p.vm.globals.get(args[1]), args[1]); return { ok: true }; }
    if (name === 'wm.config') { Object.assign(this.config, clone(args[0] || {})); return { ok: true }; }
    if (name === 'files.config') { this.config.fileSort = args[0]?.sort || this.config.fileSort; return { ok: true }; }
    if (name === 'player.config') { this.config.playerFps = args[0]?.fps || 30; this.config.playerCamera = args[0]?.camera || 'show'; return { ok: true }; }
    if (name === 'player.op') { this.applyPlayerOp(this.windows.get(args[0]?.windowId), args[0]?.op || {}); return { ok: true }; }
    if (name === 'chart.config') { this.config.chartRule = args[0]?.rule || this.config.chartRule; return { ok: true }; }
    if (name === 'chart.op') { if (args[0]?.type === 'update') this.sendMessage('chart-receiver', args[0].update, p.id); return { ok: true }; }
    if (name === 'kernel.config') { Object.assign(this.config, clone(args[0] || {})); return { ok: true, config: this.config }; }
    if (name === 'kernel.remaining') return { ok: true, remaining: this.tickRemaining };
    if (name === 'kernel.ready') {
      const jobs = [...this.processes.values()].filter((x) => x.id !== p.id && x.kind !== 'kernel' && ['ready', 'running'].includes(x.state)).map((x) => ({ id: x.id, kind: x.kind, quota: x.quota, childBudget: x.childId ? this.children.find((c) => c.id === x.childId)?.budget || 0 : 0 }));
      return { ok: true, jobs };
    }
    if (name === 'kernel.run') {
      const target = this.resolveProcess(args[0]); const process = this.processes.get(target);
      if (!process || !['ready', 'running'].includes(process.state)) return { ok: false, error: '进程不可运行' };
      const amount = clamp(Number(args[1]) || 1, 1, Math.max(1, this.tickRemaining));
      const used = this.executeProcess(process, amount);
      this.tickRemaining = Math.max(0, this.tickRemaining - used);
      return { ok: true, used, remaining: this.tickRemaining };
    }
    if (name === 'kernel.tick') { p.totalWork++; return { ok: true, time: this.time }; }
    if (name === 'compiler.compile') {
      try { const result = compile(args[0]); return { ok: true, instructionCount: result.instructionCount }; }
      catch (e) { return { ok: false, error: e.message }; }
    }
    if (name === 'wm.input') { this.handleWMInput(args[0]); return { ok: true }; }
    if (name === 'files.op') { return this.fileOperation(args[0]); }
    if (name === 'scene.time' || name === 'effects.time') return { ok: true };
    if (this.customSyscalls.has(name)) {
      try { return clone(this.customSyscalls.get(name)(...clone(args))); }
      catch (e) { throw new Error(`系统调用 ${name} 失败：${e.message}`); }
    }
    throw new Error(`未知系统调用：${name}`);
  }
  submitDisplay(p, data) { p.display = clone(data); p.totalWork += Math.max(1, Math.ceil(JSON.stringify(data).length / 512)); return { ok: true }; }
  charge(amount) { this.workCompleted += amount; }
  fileOperation(op) {
    try {
      const { action, path, nextPath, content, overwrite } = op;
      if (action === 'write') this.vfs.write(path, content, { overwrite: overwrite !== false });
      else if (action === 'mkdir') this.vfs.mkdir(path);
      else if (action === 'rename') this.vfs.rename(path, nextPath);
      else if (action === 'copy') this.vfs.copy(path, nextPath);
      else if (action === 'move') this.vfs.move(path, nextPath);
      else if (action === 'delete') this.vfs.remove(path, true);
      else return { ok: false, error: '未知文件操作' };
      this.charge(Math.max(2, Math.ceil((content?.length || 128) / 256)));
      this.host?.onVFSChange?.(this);
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  }
  queueFileOp(op) { this.pendingFileOps.push(op); }
  handleWMInput(input) {
    if (!input) return;
    if (input.type === 'focus') this.focusWindow(input.windowId);
    if (input.type === 'close') this.closeWindow(input.windowId);
    if (input.type === 'minimize') this.minimizeWindow(input.windowId);
  }
  memoryUsed() {
    let total = 0;
    for (const p of this.processes.values()) total += p.memory;
    for (const w of this.windows.values()) total += w.memory || 0;
    return total;
  }
  storageUsed() { return this.vfs.used(); }
  createWindow(appId, title, options = {}) {
    const id = options.id || uid('win');
    const memory = options.memory ?? (appId === 'player' ? 3 * 1024 * 1024 : appId === 'browser' ? 5 * 1024 * 1024 : appId === 'spreadsheet' ? 768 * 1024 : 256 * 1024);
    if (this.memoryUsed() + memory > this.memoryLimit) {
      this.host?.toast?.(this, '内存配额不足，无法打开应用', 'bad'); return null;
    }
    const w = {
      id, systemId: this.id, appId, title, state: 'normal', x: options.x ?? 80, y: options.y ?? 60,
      w: options.w ?? 720, h: options.h ?? 480, z: ++this.zCounter, minimized: false, maximized: false,
      prev: null, data: options.data || {}, memory, projection: options.projection || null
    };
    this.windows.set(id, w);
    this.focusWindow(id);
    this.host?.onWindowChange?.(this);
    return w;
  }
  focusWindow(id) {
    const w = this.windows.get(id);
    if (!w || w.minimized) return false;
    if (this.config.windowRule === 'locked' && this.focusWindowId && this.windows.has(this.focusWindowId)) return false;
    this.focusWindowId = id; w.z = ++this.zCounter;
    this.host?.onWindowChange?.(this);
    return true;
  }
  minimizeWindow(id) { const w = this.windows.get(id); if (!w) return; w.minimized = true; if (this.focusWindowId === id) this.focusNext(); this.host?.onWindowChange?.(this); }
  restoreWindow(id) { const w = this.windows.get(id); if (!w) return; w.minimized = false; this.focusWindow(id); this.host?.onWindowChange?.(this); }
  maximizeWindow(id) { const w = this.windows.get(id); if (!w) return; if (!w.maximized) w.prev = { x: w.x, y: w.y, w: w.w, h: w.h }; w.maximized = true; this.host?.onWindowChange?.(this); }
  restoreMaximized(id) { const w = this.windows.get(id); if (!w) return; w.maximized = false; if (w.prev) Object.assign(w, w.prev); this.host?.onWindowChange?.(this); }
  focusNext() {
    const visible = [...this.windows.values()].filter((w) => !w.minimized).sort((a, b) => b.z - a.z);
    this.focusWindowId = visible[0]?.id || null; this.host?.onWindowChange?.(this);
  }
  closeWindow(id, { force = false } = {}) {
    const w = this.windows.get(id); if (!w) return false;
    if (w.appId === 'system' && !force) return false;
    this.host?.closeProjectionsFor?.(this.id, id, w.appId);
    if (w.appId === 'player') {
      const pid = w.data?.flightControllerPid;
      if (pid) this.endProcess(pid);
    }
    this.windows.delete(id);
    if (this.focusWindowId === id) this.focusNext();
    this.host?.onWindowChange?.(this);
    return true;
  }
  getPlayerWindows() { return [...this.windows.values()].filter((w) => w.appId === 'player'); }
  getChartWindows() { return [...this.windows.values()].filter((w) => w.appId === 'charts'); }
  tick(realDt, allocation = this.budget) {
    if (this.state === 'stopped' || this.state === 'error') return 0;
    if (this.effectivelyPaused) return 0;
    const dt = clamp(realDt, 0, 0.25) * this.rate;
    this.time += dt; this.tickCount++; this.granted = Math.max(0, allocation);
    this.currentRealDt = realDt;
    for (const p of this.processes.values()) if (p.state === 'waiting' && p.waitUntil && p.waitUntil <= this.time + 1e-9) p.state = 'ready';
    this.tickAllocation = Math.max(0, allocation);
    this.tickRemaining = this.tickAllocation;
    const kernel = this.processes.get(`${this.id}:kernel`) || this.processes.get(`${this.id}:root-kernel`);
    if (!this.isRoot && this.kernelDriven && kernel?.vm) {
      const used = this.pumpVM(kernel, this.tickAllocation, true, true);
      if (kernel.state === 'error') this.state = 'error';
      this.granted = Math.max(0, this.tickAllocation - this.tickRemaining);
      if (this.tickCount % 10 === 0) this.host?.onTick?.(this);
      return this.granted;
    }
    let remaining = Math.max(0, allocation);
    const quantum = Math.max(2, Number(this.config.quantum) || 18);
    if (kernel && ['ready', 'running'].includes(kernel.state)) {
      const used = this.pumpVM(kernel, Math.min(kernel.quota, Math.max(12, Math.floor(remaining * 0.06))));
      remaining -= used;
    }
    const normals = [...this.processes.values()].filter((p) => p.kind !== 'carrier' && p.id !== kernel?.id);
    if (this.config.scheduler === 'fifo') normals.sort((a, b) => a.id.localeCompare(b.id));
    else if (this.config.scheduler === 'priority') normals.sort((a, b) => (b.quota || 0) - (a.quota || 0));
    for (const p of normals) {
      if (remaining <= 0) break;
      if (!['ready', 'running'].includes(p.state)) continue;
      const sliceLimit = p.kind === 'flight-physics' ? Math.max(quantum, p.quota) : quantum;
      const slice = Math.min(remaining, sliceLimit, Math.max(4, p.quota));
      remaining -= this.executeProcess(p, slice);
    }
    for (const child of this.children) {
      if (remaining <= 2) break;
      const carrier = [...this.processes.values()].find((p) => p.kind === 'carrier' && p.childId === child.id);
      if (!carrier || carrier.state !== 'ready' || child.state === 'stopped') continue;
      const ratio = clamp(Number(this.config.grantRatio) || 0.58, 0.05, 0.95);
      const grant = Math.min(child.budget, carrier.quota, Math.max(8, Math.floor(remaining * ratio)));
      remaining -= this.executeProcess(carrier, grant);
    }
    this.tickRemaining = remaining;
    this.granted = Math.max(0, allocation - remaining);
    if (this.tickCount % 10 === 0) this.host?.onTick?.(this);
    return this.granted;
  }
  executeProcess(p, allocation) {
    if (!p || !['ready', 'running'].includes(p.state)) return 0;
    if (p.kind === 'carrier') {
      const child = this.children.find((c) => c.id === p.childId);
      if (!child || child.state === 'stopped') return 0;
      const grant = Math.min(allocation, child.budget, p.quota);
      const used = child.tick(this.currentRealDt, grant);
      p.consumed += used; p.totalWork += used; p.memory = child.memoryUsed();
      p.remainingWork = child.remainingWork(); this.charge(used);
      return used;
    }
    const used = p.native ? this.stepNative(p, allocation) : this.pumpVM(p, allocation);
    p.consumed += used; p.totalWork += used; this.charge(used);
    return used;
  }
  pumpVM(p, budget, charge = true, tickAccount = false) {
    if (!p.vm || p.vm.done || !['ready', 'running'].includes(p.state)) return 0;
    if (p.waitType === 'recv' && p.messages.length && !p.hasPendingValue) { p.pendingValue = p.messages.shift().value; p.hasPendingValue = true; p.waitType = null; }
    let used = 0;
    p.state = 'running';
    while (used < budget && !p.vm.done && (!tickAccount || this.tickRemaining > 0)) {
      const resumingRecv = p.hasPendingValue;
      const result = p.vm.next(resumingRecv ? p.pendingValue : undefined);
      p.pendingValue = undefined; p.hasPendingValue = false;
      const extra = p.vm.pendingWork || 0; p.vm.pendingWork = 0;
      used += 1 + extra;
      if (tickAccount) this.tickRemaining = Math.max(0, this.tickRemaining - 1 - extra);
      if (result.done) break;
      const signal = result.signal;
      if (signal?.type === 'quantum') continue;
      if (signal?.type === 'sleep') { p.waitUntil = this.time + signal.duration; p.waitType = 'sleep'; p.state = 'waiting'; break; }
      if (signal?.type === 'recv') {
        p.waitType = 'recv';
        if (p.messages.length) { p.pendingValue = p.messages.shift().value; p.hasPendingValue = true; p.waitType = null; p.state = 'running'; }
        else { p.state = 'waiting'; break; }
      }
    }
    if (p.vm.done) { p.state = p.vm.process.state === 'error' ? 'error' : 'ended'; p.memory = 0; }
    else if (p.state === 'running') p.state = 'ready';
    if (p.state === 'waiting' && p.waitType === 'sleep' && p.waitUntil && p.waitUntil <= this.time + 1e-9) p.state = 'ready';
    if (charge) { p.consumed += used; p.totalWork += used; this.charge(used); }
    return used;
  }
  stepNative(p, allocation) {
    let cost = 1;
    switch (p.kind) {
      case 'timing': {
        cost = 2;
        if (allocation >= cost) {
          this.sendMessage('scene', { type: 'time', time: this.time }, p.id);
          this.sendMessage('effects', { type: 'time', time: this.time }, p.id);
          p.serviceState.lastTime = this.time;
        }
        break;
      }
      case 'scene': cost = this.sceneStep(p, allocation); break;
      case 'effects': cost = this.effectsStep(p, allocation); break;
      case 'flight-physics': cost = this.physicsStep(p, allocation); break;
      case 'chart-receiver': cost = this.chartReceiveStep(p, allocation); break;
      case 'chart-renderer': cost = this.chartRenderStep(p, allocation); break;
      case 'wm': cost = 1; if (p.messages.length && allocation >= 1) { const m = p.messages.shift(); this.handleWMInput(m.value); } break;
      case 'files': cost = 2; if (this.pendingFileOps.length && allocation >= cost) { const op = this.pendingFileOps.shift(); this.fileOperation(op); } break;
      case 'compiler': cost = 1; if (p.messages.length && allocation >= 1) p.messages.shift(); break;
      case 'spreadsheet': cost = 1; break;
      case 'widgets': cost = 1; break;
      case 'carrier': cost = 0; break;
      default: cost = 1;
    }
    p.remainingWork = cost > allocation ? cost - allocation : 0;
    return Math.min(allocation, cost);
  }
  sceneStep(p, allocation) {
    const players = this.getPlayerWindows();
    if (!players.length) return 1;
    let totalCost = 0;
    for (const w of players) totalCost += 5 + Math.ceil((w.data.scene?.terrain?.size || 120) / 40);
    const progress = (p.workProgress || 0) + allocation;
    if (progress < totalCost) { p.workProgress = progress; p.remainingWork = totalCost - progress; return allocation; }
    p.workProgress = 0;
    const message = p.messages.shift();
    if (message?.value?.type === 'time') {
      const now = message.value.time;
      for (const w of players) {
        const d = w.data;
        if (!d.initialized) continue;
        if (d.mode !== 'rehearsal' && d.playing) {
          const delta = Math.max(0, now - (d.lastTickTime ?? now));
          d.position += delta * d.rate;
          if (d.position >= d.duration) {
            if (d.loop) d.position %= d.duration;
            else { d.position = d.duration; d.playing = false; }
          }
        }
        d.lastTickTime = now;
        d.frameTime = d.position;
        d.frame = this.samplePlayer(w);
        d.sampleVersion = (d.sampleVersion || 0) + 1;
      }
    }
    return totalCost;
  }
  effectsStep(p, allocation) {
    const players = this.getPlayerWindows();
    const cost = 2 + players.length * 2;
    if (allocation < cost) { p.workProgress = (p.workProgress || 0) + allocation; return allocation; }
    p.workProgress = 0;
    const message = p.messages.shift();
    if (message?.value?.type === 'time') {
      const now = message.value.time;
      for (const w of players) {
        const d = w.data;
        d.effectsTime = d.playing ? (d.position || 0) + Math.max(0, now - (d.lastTickTime ?? now)) * d.rate : (d.effectsTime ?? d.position ?? 0);
      }
    }
    return cost;
  }
  physicsStep(p, allocation) {
    const players = this.getPlayerWindows().filter((w) => w.data.mode === 'rehearsal' && w.data.playing && w.data.flight && !w.data.flight.crashed);
    if (!players.length) return 1;
    let budget = allocation, cost = 0;
    for (const w of players) {
      const d = w.data, f = d.flight;
      const target = Math.max(0, this.time - (d.lastPhysicsTime ?? this.time));
      let advanced = 0;
      while (advanced + 1 / 60 <= target + 1e-6 && budget >= 5) {
        this.advanceRehearsal(w, 1 / 60, (d.lastPhysicsTime ?? this.time) + advanced);
        advanced += 1 / 60; budget -= 5; cost += 5;
        if (f.crashed) break;
      }
      d.lastPhysicsTime = this.time - (target - advanced);
      d.position = d.rehearsalElapsed;
      d.frameTime = d.rehearsalElapsed;
      d.frame = clone(f);
    }
    return Math.max(1, cost);
  }
  advanceRehearsal(w, dt, simTime = null) {
    const d = w.data, f = d.flight;
    if (!f || f.crashed) return;
    const at = simTime ?? d.lastPhysicsTime ?? this.time;
    this.stepFlight(f, dt, d, at);
    d.rehearsalElapsed += dt;
    f.t = d.rehearsalElapsed;
    if (d.record) d.record.samples.push({ t: d.rehearsalElapsed, state: clone(f), controls: clone(f.controls), inputs: clone(d.rehearsalInputs) });
    d.position = d.rehearsalElapsed; d.frameTime = d.rehearsalElapsed; d.frame = clone(f);
  }
  stepFlight(f, dt, d, simTime = this.time) {
    if (f.crashed) return;
    const inputs = d.rehearsalInputs || { wind: 0, heading: 0, faultTime: 999 };
    if (d.rehearsalElapsed >= inputs.faultTime) f.faulted = true;
    const efficiency = f.faulted ? 0.18 : 1;
    let event = null;
    for (const candidate of f.controlEvents || []) if (candidate.time <= simTime + 1e-9 && (!event || candidate.time >= event.time)) event = candidate;
    if (!event && !f.controlEvents?.length) event = { time: f.controlsTimestamp ?? simTime, controls: f.controls };
    const c = event?.controls || f.controls || { collective: 0, pitch: 0, roll: 0, yaw: 0 };
    const staleControl = !event || simTime - event.time > 0.12;
    const wind = Number(inputs.wind) || 0;
    f.rotor += ((f.faulted ? 8 : 24) - f.rotor) * Math.min(1, dt * 2.4);
    const attitudeLift = clamp(1 - Math.max(Math.abs(f.rot.pitch), Math.abs(f.rot.roll)) * .22, .18, 1);
    const lift = Math.max(0, c.collective) * 19.5 * efficiency * attitudeLift * (staleControl ? .2 : 1);
    f.vel.y += (lift - 9.81) * dt;
    f.vel.x += (Math.sin(f.rot.roll) * 11 + Math.sin(f.rot.yaw) * Math.max(0, c.collective) * 5 + wind * 0.6) * dt;
    f.vel.z += (-Math.cos(f.rot.roll) * Math.sin(f.rot.pitch) * 11 + wind * 0.25) * dt;
    f.vel.x *= 1 - dt * 0.22; f.vel.z *= 1 - dt * 0.22;
    f.pos.x += f.vel.x * dt; f.pos.y += f.vel.y * dt; f.pos.z += f.vel.z * dt;
    const instability = (f.faulted ? 2.8 : 0.18) + (staleControl ? 12 : 0);
    f.angVel.pitch += (c.pitch * 5.2 - f.rot.pitch * 0.8 + Math.sin(simTime * 7.3) * instability) * dt;
    f.angVel.roll += (c.roll * 5.2 - f.rot.roll * 0.8 + Math.cos(simTime * 8.1) * instability) * dt;
    f.angVel.yaw += (c.yaw * 2.4 - f.rot.yaw * 0.6) * dt;
    f.angVel.pitch *= 1 - dt * 0.32; f.angVel.roll *= 1 - dt * 0.32; f.angVel.yaw *= 1 - dt * 0.5;
    f.rot.pitch += f.angVel.pitch * dt; f.rot.roll += f.angVel.roll * dt; f.rot.yaw += f.angVel.yaw * dt;
    f.heading = f.rot.yaw;
    const ground = this.terrainHeight(f.pos.x, f.pos.z, d.scene) + 1.25;
    let obstacleHit = false;
    for (const ob of d.scene?.obstacles || []) {
      const base = this.terrainHeight(ob.x, ob.z, d.scene);
      if (ob.type === 'tower' && Math.hypot(f.pos.x - ob.x, f.pos.z - ob.z) < 1.1 && f.pos.y < base + ob.h + 1) obstacleHit = true;
      if (ob.type !== 'tower' && Math.abs(f.pos.x - ob.x) < ob.w / 2 + .7 && Math.abs(f.pos.z - ob.z) < ob.d / 2 + .7 && f.pos.y < base + ob.h + 1) obstacleHit = true;
    }
    if (f.pos.y <= ground || obstacleHit) {
      const impact = Math.abs(f.vel.y) + Math.hypot(f.vel.x, f.vel.z) * 0.4;
      if (obstacleHit && f.pos.y > ground) f.pos.y = Math.max(ground, f.pos.y - .5);
      f.pos.y = Math.max(f.pos.y, ground); f.crashed = true; f.impact = clone(f.pos); f.impactSpeed = impact; f.crashTime = d.rehearsalElapsed;
      f.damage = clamp(impact / 16, 0.25, 1); f.rot.roll = clamp(f.rot.roll + impact * 0.08, -1.5, 1.5); f.rot.pitch = clamp(f.rot.pitch + impact * 0.05, -1.2, 1.2);
      f.vel = { x: 0, y: 0, z: 0 };
      this.host?.toast?.(this, '飞行排演：机体接触地形，记录已保存撞击状态', 'warn');
    }
  }
  terrainHeight(x, z, scene = DEFAULT_SCENE) {
    const amp = scene?.terrain?.amplitude ?? 2.2;
    return Math.sin(x * 0.075) * amp * 0.55 + Math.cos(z * 0.09) * amp * 0.35 + Math.sin((x + z) * 0.045) * amp * 0.3 - 0.8;
  }
  flightSensor(p) {
    const w = p?.serviceState?.playerWindowId ? this.windows.get(p.serviceState.playerWindowId) : this.getPlayerWindows().find((x) => x.data.mode === 'rehearsal');
    if (!w?.data.flight) return { timestamp: this.time, altitude: 0, x: 0, z: 0, pitch: 0, roll: 0, pitchRate: 0, rollRate: 0, yawRate: 0, heading: 0, targetHeading: 0, targetX: -18, targetZ: 8 };
    const f = w.data.flight, d = w.data;
    const targetX = Number.isFinite(d.rehearsalInputs?.targetX) ? d.rehearsalInputs.targetX : f.pos.x;
    const targetZ = Number.isFinite(d.rehearsalInputs?.targetZ) ? d.rehearsalInputs.targetZ : f.pos.z;
    return { timestamp: this.time, altitude: f.pos.y, x: f.pos.x, z: f.pos.z, vx: f.vel.x, vy: f.vel.y, vz: f.vel.z, pitch: f.rot.pitch, roll: f.rot.roll, pitchRate: f.angVel.pitch, rollRate: f.angVel.roll, yawRate: f.angVel.yaw, heading: f.heading, rotor: f.rotor, faulted: f.faulted, targetHeading: Number(d.rehearsalInputs?.heading) || 0, targetX, targetZ };
  }
  flightControl(value, p) {
    const w = p?.serviceState?.playerWindowId ? this.windows.get(p.serviceState.playerWindowId) : this.getPlayerWindows().find((x) => x.data.mode === 'rehearsal');
    if (!w?.data.flight) return false;
    const f = w.data.flight;
    f.controls = { collective: clamp(Number(value.collective) || 0, 0, 1.4), pitch: clamp(Number(value.pitch) || 0, -1.5, 1.5), roll: clamp(Number(value.roll) || 0, -1.5, 1.5), yaw: clamp(Number(value.yaw) || 0, -2, 2) };
    f.controlsTimestamp = this.time;
    f.controlEvents = f.controlEvents || [];
    f.controlEvents.push({ time: this.time, controls: clone(f.controls) });
    if (f.controlEvents.length > 240) f.controlEvents.shift();
    return true;
  }
  applyPlayerOp(win, op) {
    if (!win || win.appId !== 'player') return false;
    const d = win.data;
    if (op.type === 'play' || op.type === 'pause') {
      d.playing = op.type === 'play' ? true : false;
      if (d.mode === 'rehearsal') { d.lastPhysicsTime = this.time; if (d.playing && !d.flightControllerPid) d.flightControllerPid = this.startProgram('/System/flight-control.os', { kind: 'flight', name: '飞控程序', serviceState: { playerWindowId: win.id } }); }
    } else if (op.type === 'stop') {
      d.playing = false; d.position = 0; d.frameTime = 0; d.effectsTime = 0;
      if (d.mode === 'rehearsal') { d.rehearsalElapsed = 0; d.flight = clone(d.record?.initial || d.flight); if (d.flightControllerPid) this.endProcess(d.flightControllerPid); d.flightControllerPid = null; }
    } else if (op.type === 'step') {
      d.playing = false; if (d.mode === 'rehearsal') { d.lastPhysicsTime = this.time; this.advanceRehearsal(win, 1 / 30, this.time); } else d.position = clamp(d.position + 1 / 30, 0, d.duration);
      d.frameTime = d.position; d.effectsTime = d.position;
    } else if (op.type === 'seek') {
      d.position = clamp(Number(op.value) || 0, 0, d.duration); d.frameTime = d.position; d.effectsTime = d.position;
      if (d.mode === 'rehearsal' && d.record?.samples?.length) { d.flight = this.sampleRecord(d.record, d.position); d.rehearsalElapsed = d.position; d.lastPhysicsTime = this.time; d.flight.controlsTimestamp = this.time; d.flight.controlEvents = [{ time: this.time, controls: clone(d.flight.controls || { collective: .52, pitch: 0, roll: 0, yaw: 0 }) }]; }
    } else if (op.type === 'rate') d.rate = clamp(Number(op.value) || 1, .05, 16);
    else if (op.type === 'camera') d.cameraMode = op.value;
    else if (op.type === 'loop') d.loop = !!op.value;
    else return false;
    d.frame = this.samplePlayer(win); return true;
  }
  samplePlayer(w) {
    const d = w.data;
    if (d.mode === 'rehearsal') return clone(d.flight);
    if (d.mode === 'record' && d.record) return this.sampleRecord(d.record, d.position);
    return this.sampleShow(d.position, d.scene, d);
  }
  sampleShow(t, scene, d) {
    const path = scene?.flightPath || [{ t: 0, x: 0, y: 2, z: 0, yaw: 0 }, { t: scene?.duration || 15, x: 0, y: 2, z: 0, yaw: 0 }];
    let a = path[0], b = path[path.length - 1];
    for (let i = 0; i < path.length - 1; i++) if (t >= path[i].t && t <= path[i + 1].t) { a = path[i]; b = path[i + 1]; break; }
    const span = Math.max(0.001, b.t - a.t), k = clamp((t - a.t) / span, 0, 1), ease = k * k * (3 - 2 * k);
    const crash = scene?.crashTime ?? 11.25;
    const crashed = t >= crash;
    const impact = path[path.length - 1];
    const warning = t > crash - 1.7 && !crashed;
    return {
      t, pos: { x: a.x + (b.x - a.x) * ease, y: a.y + (b.y - a.y) * ease, z: a.z + (b.z - a.z) * ease },
      vel: { x: 0, y: 0, z: 0 }, rot: { pitch: (a.pitch || 0) + ((b.pitch || 0) - (a.pitch || 0)) * ease, roll: (a.roll || 0) + ((b.roll || 0) - (a.roll || 0)) * ease, yaw: (a.yaw || 0) + ((b.yaw || 0) - (a.yaw || 0)) * ease },
      rotor: t < 2 ? t * 12 : t < crash ? 30 : Math.max(0, 30 - (t - crash) * 15), crashed, faulted: warning || crashed,
      warning, damage: crashed ? clamp((t - crash) * 0.8, 0.15, 1) : warning ? 0.08 : 0,
      impact: crashed ? { x: impact.x, y: impact.y, z: impact.z } : null, crashTime: crashed ? crash : null,
      controls: { collective: 0.55, pitch: 0, roll: 0, yaw: 0 }, effectsTime: d?.effectsTime ?? t
    };
  }
  sampleRecord(record, t) {
    const samples = record.samples || [];
    if (!samples.length) return this.sampleShow(0, record.scene, {});
    if (t <= samples[0].t) return clone(samples[0].state);
    if (t >= samples[samples.length - 1].t) return clone(samples[samples.length - 1].state);
    let lo = 0, hi = samples.length - 1;
    while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (samples[mid].t <= t) lo = mid; else hi = mid; }
    const a = samples[lo], b = samples[hi], k = (t - a.t) / Math.max(0.0001, b.t - a.t);
    const out = clone(a.state);
    for (const key of ['x', 'y', 'z']) out.pos[key] = a.state.pos[key] + (b.state.pos[key] - a.state.pos[key]) * k;
    for (const key of ['pitch', 'roll', 'yaw']) out.rot[key] = a.state.rot[key] + (b.state.rot[key] - a.state.rot[key]) * k;
    for (const key of ['x', 'y', 'z']) if (a.state.vel && b.state.vel) out.vel[key] = a.state.vel[key] + (b.state.vel[key] - a.state.vel[key]) * k;
    for (const key of ['pitch', 'roll', 'yaw']) if (a.state.angVel && b.state.angVel) out.angVel[key] = a.state.angVel[key] + (b.state.angVel[key] - a.state.angVel[key]) * k;
    out.rotor = (a.state.rotor || 0) + ((b.state.rotor || 0) - (a.state.rotor || 0)) * k;
    out.damage = (a.state.damage || 0) + ((b.state.damage || 0) - (a.state.damage || 0)) * k;
    out.crashed = !!a.state.crashed || (!!b.state.crashed && t >= b.t);
    out.impact = out.crashed ? clone(b.state.impact || a.state.impact) : null;
    out.crashTime = out.crashed ? (b.state.crashTime ?? a.state.crashTime) : null;
    out.controls = clone(k < .5 ? a.state.controls : b.state.controls);
    out.t = t; return out;
  }
  chartReceiveStep(p, allocation) {
    if (!p.messages.length) return 1;
    const message = p.messages[0].value;
    const cost = Math.max(3, Math.ceil((message.values?.length || 4) / 3));
    p.workProgress = (p.workProgress || 0) + allocation;
    if (p.workProgress < cost) { p.remainingWork = cost - p.workProgress; return allocation; }
    p.workProgress = 0; p.messages.shift();
    const chart = this.windows.get(message.windowId);
    if (chart?.appId === 'charts' && ['connecting', 'connected'].includes(chart.data.connectionState) && message.connectionId === chart.data.connectionId) {
      chart.data.pendingUpdates = chart.data.pendingUpdates || [];
      chart.data.pendingUpdates.push(clone(message));
      chart.data.connectionState = 'connected';
    }
    return cost;
  }
  chartRenderStep(p, allocation) {
    const charts = this.getChartWindows().filter((w) => w.data.pendingUpdates?.length || w.data.transitioning);
    if (!charts.length) return 1;
    let budget = allocation, cost = 0;
    for (const w of charts) {
      const d = w.data;
      if (d.pendingUpdates?.length) {
        const update = d.pendingUpdates[0];
        const work = Math.max(4, (update.values?.length || 4) * Math.max(1, d.seriesColumns?.length || 1));
        p.workProgress = (p.workProgress || 0) + budget;
        if (p.workProgress < work) { p.remainingWork = work - p.workProgress; return allocation; }
        p.workProgress = 0; budget -= work; cost += work;
        if (update.version > (d.processedVersion || 0) || update.initial) {
          d.previousData = clone(d.data); d.data = clone(update); d.processedVersion = update.version;
          d.transitionStart = this.time; d.transitioning = true;
        }
        d.pendingUpdates.shift();
      }
      if (d.transitioning && this.time - d.transitionStart >= 0.35) d.transitioning = false;
    }
    return Math.max(1, cost);
  }
  remainingWork() {
    let total = 0;
    for (const p of this.processes.values()) total += p.remainingWork || 0;
    for (const c of this.children) total += c.remainingWork();
    return total;
  }
  pause() { this.paused = true; this.host?.onSystemChange?.(this); }
  resume() { this.paused = false; this.host?.flushPendingUpdates?.(this); this.host?.onSystemChange?.(this); }
  singleStep(dt = 0.1) {
    if (!this.parent || this.parent.effectivelyPaused || this.parent.state !== 'running') return false;
    const was = this.paused; this.paused = false;
    const used = this.tick(dt, Math.min(this.budget, 360));
    this.paused = was;
    if (this.parent) { this.parent.charge(used); const carrier = [...this.parent.processes.values()].find((p) => p.kind === 'carrier' && p.childId === this.id); if (carrier) carrier.consumed += used; }
    this.host?.onSystemChange?.(this); this.host?.onTick?.(this);
    return used;
  }
  restart() {
    const vfs = this.vfs;
    this.stop(false);
    this.vfs = vfs; this.time = 0; this.tickCount = 0; this.state = 'running'; this.paused = false; this.workCompleted = 0;
    this.processes.clear(); this.aliases.clear(); this.windows.clear(); this.customSyscalls.clear(); this.customSyscallDefs.clear(); this.focusWindowId = null;
    this.config = { quantum: 18, scheduler: 'round-robin', grantRatio: 0.58, messageRule: 'fifo', fileSort: 'name', windowRule: 'focus', hitRule: 'topmost', chartRule: 'grouped' };
    if (!this.isRoot) {
      try {
        this.kernelSource = this.parent.vfs.read(this.kernelPath);
        this.vfs.write('/System/kernel.os', this.kernelSource);
      } catch (e) { this.state = 'error'; this.error = e.message; this.host?.onKernelError?.(this, e); }
    }
    this.initProcesses();
    for (const child of this.children) {
      child.restart();
      this.addProcess({ id: `${this.id}:carrier-${child.id}`, name: `${child.name} 承载进程`, kind: 'carrier', childId: child.id, memory: child.memoryUsed(), quota: child.budget, native: true });
    }
    this.host?.onSystemRestart?.(this);
  }
  stop(notify = true) {
    for (const child of this.children) child.stop(false);
    for (const p of this.processes.values()) { p.state = 'ended'; p.messages.length = 0; }
    this.state = 'stopped';
    if (notify) this.host?.onSystemStopped?.(this);
  }
  serialize() {
    return {
      version: 1, id: this.id, name: this.name, time: this.time, rate: this.rate, paused: this.paused,
      state: this.state, budget: this.budget, granted: this.granted, tickCount: this.tickCount, workCompleted: this.workCompleted,
      memoryLimit: this.memoryLimit, storageLimit: this.storageLimit,
      kernelPath: this.kernelPath, kernelSource: this.kernelSource, kernelDriven: this.kernelDriven, config: clone(this.config), rngState: this.rngState,
      customSyscallDefs: [...this.customSyscallDefs.entries()],
      vfs: this.vfs.serialize(), focusWindowId: this.focusWindowId, zCounter: this.zCounter,
      pendingFileOps: clone(this.pendingFileOps), fileClipboard: clone(this.fileClipboard), notifications: clone(this.notifications),
      workbooks: [...(this.workbooks || new Map()).entries()].map(([path, doc]) => ({ path, data: doc.model.serialize(), dirty: doc.dirty, history: doc.history, historyIndex: doc.historyIndex })),
      windows: [...this.windows.values()].map((w) => clone(w)),
      processes: [...this.processes.values()].map((p) => ({ id: p.id, name: p.name, kind: p.kind, source: p.source, alias: p.alias, state: p.state === 'running' ? 'ready' : p.state, quota: p.quota, memory: p.memory, consumed: p.consumed, totalWork: p.totalWork, remainingWork: p.remainingWork, error: p.error, messages: clone(p.messages), waitUntil: p.waitUntil, waitType: p.waitType, pendingValue: clone(p.pendingValue), hasPendingValue: p.hasPendingValue, native: p.native, serviceState: clone(p.serviceState), steps: p.vm?.steps || p.steps || 0, trace: clone(p.vm?.trace || []), returnTrace: clone(p.vm?.returnTrace || []), traceTruncated: p.vm?.traceTruncated || false, output: p.output, globals: p.vm?.globals.snapshot() || {}, childId: p.childId, caller: p.caller, exitCode: p.exitCode, workProgress: p.workProgress })),
      children: this.children.map((c) => c.serialize())
    };
  }
  applySnapshot(snap) {
    this.name = snap.name; this.time = snap.time; this.rate = snap.rate; this.paused = snap.paused; this.state = snap.state === 'stopped' ? 'running' : snap.state;
    this.budget = snap.budget; this.granted = snap.granted || 0; this.tickCount = snap.tickCount || 0; this.workCompleted = snap.workCompleted || 0;
    this.memoryLimit = snap.memoryLimit; this.storageLimit = snap.storageLimit; this.kernelPath = snap.kernelPath; this.kernelSource = snap.kernelSource;
    this.kernelDriven = snap.kernelDriven ?? /kernel\.ready/.test(this.kernelSource);
    this.config = clone(snap.config); this.rngState = snap.rngState; this.vfs.load(snap.vfs); this.focusWindowId = snap.focusWindowId; this.zCounter = snap.zCounter || 20;
    this.pendingFileOps = clone(snap.pendingFileOps || []); this.fileClipboard = clone(snap.fileClipboard || null); this.notifications = clone(snap.notifications || []);
    this.workbookData = snap.workbooks || [];
    this.workbooks = new Map();
    this.windows = new Map(snap.windows.map((w) => [w.id, clone(w)]));
    this.processes.clear(); this.aliases.clear(); this.customSyscalls.clear(); this.customSyscallDefs.clear();
    for (const data of snap.processes) {
      const p = this.addProcess({ ...data, id: data.id, memory: data.memory, quota: data.quota, native: data.native });
      Object.assign(p, clone(data));
      if (data.alias) this.aliases.set(data.alias, p.id);
      if (!p.native && p.source && p.state !== 'ended' && p.state !== 'error') {
        try {
          const source = p.kind === 'kernel' ? this.kernelSource : this.vfs.read(p.source);
          p.program = compile(source); p.vm = new VM(p.program, this, p); installBuiltins(p.vm);
          for (const [k, v] of Object.entries(data.globals || {})) if (typeof v !== 'function') p.vm.globals.define(k, clone(v));
          p.vm.replaying = true;
          p.vm.replayReturns = clone(data.returnTrace || []);
          if (data.traceTruncated) throw new Error('快照执行轨迹超过安全上限');
          if (data.trace?.length) {
            for (const entry of data.trace) {
              const result = p.vm.next(entry.input === null ? undefined : clone(entry.input));
              if (result.error) throw result.error;
            }
          } else {
            for (let i = 0; i < Math.min(20000, data.steps || 0) && !p.vm.done; i++) p.vm.next();
          }
          p.vm.replaying = false;
          p.vm.trace = clone(data.trace || []); p.vm.returnTrace = clone(data.returnTrace || []); p.vm.traceTruncated = !!data.traceTruncated;
          p.state = data.state; p.waitType = data.waitType || null; p.pendingValue = clone(data.pendingValue); p.hasPendingValue = !!data.hasPendingValue;
        } catch (e) { p.state = 'error'; p.error = e.message; }
      }
    }
    const kernelProcess = this.processes.get(`${this.id}:kernel`);
    for (const [name, functionName] of snap.customSyscallDefs || []) {
      const fn = kernelProcess?.vm?.globals.get(functionName);
      if (typeof fn === 'function') this.registerSyscall(name, fn, functionName);
    }
    this.children = [];
    for (const childSnap of snap.children || []) {
      const child = new SystemRuntime(this.host, { id: childSnap.id, parent: this, name: childSnap.name });
      child.applySnapshot(childSnap); this.children.push(child);
      this.addProcess({ id: `${this.id}:carrier-${child.id}`, name: `${child.name} 承载进程`, kind: 'carrier', childId: child.id, memory: child.memoryUsed(), quota: child.budget, native: true });
    }
  }
}
