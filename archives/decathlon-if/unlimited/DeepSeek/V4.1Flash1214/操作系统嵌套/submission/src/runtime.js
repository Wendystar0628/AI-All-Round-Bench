// Recursive system runtime: VFS ownership, process tables, layered resource
// budgets, kernels-as-programs, messages, snapshots and forks.

import {
  VFS, normalizePath, joinPath, dirName, baseName, extName, byteLength,
  KERNEL_SOURCE, WM_SOURCE, FILEMGR_SOURCE, CHART_SOURCE, COMPILER_SOURCE,
  newChildVfs,
} from './vfs.js';
import {
  compileProgram, parseProgramSettings, VM, VMRuntimeError, executeProgramFunction, OPS_PER_UNIT,
} from './vm.js';

export const TICK_MS = 40;
export const TICK_DT = 0.04;
export const ROOT_BUDGET = 80;
export const CHILD_BUDGET = 80;
export const CHILD_GRANT = 80;
export const KERNEL_EVERY = 5;
export const SINGLE_STEP_SECONDS = 0.1;

const VALID_SCHEDULERS = new Set(['round-robin', 'priority', 'shortest-remaining', 'fifo', 'weighted']);
const VALID_MESSAGE_MODES = new Set(['fifo', 'lifo', 'priority']);
const VALID_FILE_SORTS = new Set(['name-asc', 'name-desc', 'size-desc', 'newest', 'extension']);
const VALID_STACKING = new Set(['focus', 'spawn']);
const VALID_FOCUS = new Set(['last-focused', 'first-opened']);
const VALID_HIT = new Set(['topmost', 'bottom-up']);

export function deepClone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}

function defaultChildConfig() {
  return {
    totalBudget: CHILD_BUDGET,
    parentGrant: CHILD_GRANT,
    memoryLimitMB: 256,
    storageLimitKB: 4096,
    processQuota: 48,
    timeRate: 1,
  };
}
function defaultRootConfig() {
  return {
    totalBudget: ROOT_BUDGET,
    parentGrant: ROOT_BUDGET,
    memoryLimitMB: 768,
    storageLimitKB: 32768,
    processQuota: 48,
    timeRate: 1,
  };
}
const DEFAULT_WM = { stacking: 'focus', focus: 'last-focused', hit: 'topmost', snap: true, double_click_maximize: true };
const DEFAULT_FILE = { sort: 'name-asc', show_hidden: false, delete_mode: 'trash', confirm_drop: true };
const DEFAULT_CHART = { aggregation: 'sum', animation_ms: 350, bar_gap: 0.26, palette: 'aurora', transition_curve: 'ease-out', grid: true, show_values: true };

export class SystemRuntime {
  constructor(os, data = {}) {
    this.os = os;
    this.id = data.id || 'outer';
    this.parentId = data.parentId ?? null;
    this.name = data.name || (this.id === 'outer' ? 'NEST 根系统' : '星环 ' + this.id);
    this.isRoot = !!data.isRoot;
    this.mode = data.mode || 'running';
    this.kernelPath = data.kernelPath || null;
    this.kernelSource = data.kernelSource || '';
    this.kernelError = data.kernelError || null;
    this.kernelSettings = data.kernelSettings || {
      scheduler: 'round-robin', message_mode: 'fifo', message_prefix: '', message_limit: 512,
      file_sort: 'name-asc', time_step: SINGLE_STEP_SECONDS, max_processes: 32,
    };
    this.kernelProgram = data.kernelProgram || null;
    this.kernelBootOutput = Array.isArray(data.kernelBootOutput) ? data.kernelBootOutput.slice() : [];
    this.config = data.config ? { ...data.config } : (this.isRoot ? defaultRootConfig() : defaultChildConfig());
    this.clock = data.clock || 0;
    this.tickCount = data.tickCount || 0;
    this.nextPid = data.nextPid || 1;
    this.children = Array.isArray(data.children) ? data.children.slice() : [];
    this.windows = Array.isArray(data.windows) ? data.windows : [];
    this.nextWindowSeq = data.nextWindowSeq || 1;
    this.zCounter = data.zCounter || 0;
    this.focusedWindowId = data.focusedWindowId || null;
    this.processes = [];
    if (Array.isArray(data.processes)) {
      for (const p of data.processes) this.processes.push(this._hydrateProc(p));
    }
    this.vfs = new VFS(data.vfsRoot || null);
    if (!data.vfsRoot) this.vfs = new VFS();
    this.schedulerState = data.schedulerState || { rr: 0 };
    this.rrCursor = data.rrCursor || 0;
    this.workTotal = data.workTotal || 0;
    this.kernelWorkTotal = data.kernelWorkTotal || 0;
    this.hostWorkTotal = data.hostWorkTotal || 0;
    this.tickWork = data.tickWork || 0;
    this.tickUsed = data.tickUsed || 0;
    this.hostPending = data.hostPending || 0;
    this.pendingServiceWork = data.pendingServiceWork || 0;
    this.wmSettings = data.wmSettings ? { ...DEFAULT_WM, ...data.wmSettings } : { ...DEFAULT_WM };
    this.fileSettings = data.fileSettings ? { ...DEFAULT_FILE, ...data.fileSettings } : { ...DEFAULT_FILE };
    this.chartSettings = data.chartSettings ? { ...DEFAULT_CHART, ...data.chartSettings } : { ...DEFAULT_CHART };
    this.appErrors = data.appErrors || {};
    this.compilerCache = data.compilerCache || {};
    this.compilerMeta = data.compilerMeta || null;
    this.snapshotSeq = data.snapshotSeq || 0;
    this.notifications = data.notifications || [];
    this.nextNotif = data.nextNotif || 1;
    this.ui = data.ui || {};
    this.endedNotice = data.endedNotice || null;
    this.endedCarrier = data.endedCarrier || null;
    this.carrierPid = data.carrierPid || null;
    this.rngState = data.rngState ?? 0x24c0ffee;
    this.hostAppCounter = data.hostAppCounter || 0;
    this.createdOrder = data.createdOrder || 0;
    this.extra = data.extra || {};
  }

  _hydrateProc(p) {
    const q = { ...p };
    q.messages = Array.isArray(p.messages) ? p.messages : [];
    q.output = Array.isArray(p.output) ? p.output : [];
    q.args = Array.isArray(p.args) ? p.args : [];
    q.vm = null;
    if (p.vmState && p.vmState.program) {
      try { q.vm = new VM(p.vmState.program, p.vmState); } catch (e) { q.vm = null; q.status = 'error'; q.error = { message: String(e.message || e) }; }
    }
    q.vmState = null;
    return q;
  }

  // ---------------------------------------------------------------------
  // Serialization
  // ---------------------------------------------------------------------
  _procToJSON(p) {
    const q = {};
    for (const k of Object.keys(p)) {
      if (k === 'vm' || k === 'vmState' || k.startsWith('_')) continue;
      q[k] = p[k];
    }
    q.vmState = p.vm ? p.vm.serialize() : null;
    return deepClone(q);
  }
  toJSON() {
    return {
      id: this.id, parentId: this.parentId, name: this.name, isRoot: this.isRoot, mode: this.mode,
      kernelPath: this.kernelPath, kernelSource: this.kernelSource, kernelError: this.kernelError,
      kernelSettings: this.kernelSettings, kernelProgram: this.kernelProgram,
      kernelBootOutput: this.kernelBootOutput,
      config: this.config, clock: this.clock, tickCount: this.tickCount, nextPid: this.nextPid,
      children: this.children, processes: this.processes.map((p) => this._procToJSON(p)),
      vfsRoot: deepClone(this.vfs.root), windows: deepClone(this.windows),
      nextWindowSeq: this.nextWindowSeq, zCounter: this.zCounter, focusedWindowId: this.focusedWindowId,
      schedulerState: this.schedulerState, rrCursor: this.rrCursor,
      workTotal: this.workTotal, kernelWorkTotal: this.kernelWorkTotal, hostWorkTotal: this.hostWorkTotal,
      tickWork: this.tickWork, tickUsed: this.tickUsed, hostPending: this.hostPending, pendingServiceWork: this.pendingServiceWork,
      wmSettings: this.wmSettings, fileSettings: this.fileSettings, chartSettings: this.chartSettings,
      appErrors: this.appErrors, compilerCache: this.compilerCache, compilerMeta: this.compilerMeta,
      snapshotSeq: this.snapshotSeq, notifications: this.notifications, nextNotif: this.nextNotif,
      ui: this.ui, endedNotice: this.endedNotice, endedCarrier: this.endedCarrier, carrierPid: this.carrierPid,
      rngState: this.rngState, hostAppCounter: this.hostAppCounter, createdOrder: this.createdOrder, extra: this.extra,
    };
  }
  cloneJSON() { return deepClone(this.toJSON()); }

  // ---------------------------------------------------------------------
  // Hierarchy helpers
  // ---------------------------------------------------------------------
  parent() { return this.parentId ? this.os.systems.get(this.parentId) : null; }
  ancestors() {
    const out = [];
    let p = this.parent();
    while (p) { out.unshift(p); p = p.parent(); }
    return out;
  }
  childrenSystems() { return this.children.map((id) => this.os.systems.get(id)).filter(Boolean); }
  isActive() {
    if (this._singleStepForce) return !this.kernelError;
    if (this.mode !== 'running' || this.kernelError) return false;
    if (this.isRoot) return true;
    const p = this.parent();
    return !!p && p.isActive();
  }
  effectiveState() {
    if (this.kernelError || this.mode === 'error') return 'error';
    if (this.mode === 'stopped') return 'stopped';
    if (this.isRoot) return 'running';
    const p = this.parent();
    if (!p) return 'stopped';
    const ps = p.effectiveState();
    if (ps === 'stopped' || ps === 'error') return 'stopped';
    if (this.mode === 'paused' || ps === 'paused') return 'paused';
    return 'running';
  }
  depth() { return this.isRoot ? 0 : this.ancestors().length; }
  descendants() {
    const out = [];
    const walk = (s) => { for (const c of s.childrenSystems()) { out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  subtreeSystems() { return [this, ...this.descendants()]; }

  // ---------------------------------------------------------------------
  // Memory / storage accounting
  // ---------------------------------------------------------------------
  procMemoryKb(p) {
    if (p.kind === 'carrier') {
      const c = this.os.systems.get(p.targetSystemId);
      return c ? c.totalMemoryKb() : 0;
    }
    const base = p.baseMemoryKb ?? 128;
    const extra = p.extraMemoryKb || 0;
    const msgs = (p.messages ? p.messages.length : 0) * 0.25;
    const vmExtra = p.vm ? Math.min(64, (p.vm.stack.length + p.vm.frames.length * 4) * 0.125) : 0;
    const displayExtra = p.displayMemoryKb || 0;
    return Math.round(base + extra + msgs + vmExtra + displayExtra);
  }
  ownMemoryKb() {
    let n = 0;
    for (const p of this.processes) {
      if (p.kind === 'carrier' || p.status === 'ended' || p.status === 'error') continue;
      n += this.procMemoryKb(p);
    }
    return n;
  }
  totalMemoryKb() {
    let n = this.ownMemoryKb();
    for (const c of this.childrenSystems()) n += c.totalMemoryKb();
    return n;
  }
  storageUsedKb() {
    let n = this.vfs.du('/') / 1024;
    for (const c of this.childrenSystems()) n += c.storageUsedKb();
    return n;
  }
  canAllocateMemory(deltaKb) {
    let s = this;
    const chain = [...this.ancestors(), this];
    for (const sys of chain) {
      if (sys.totalMemoryKb() + deltaKb > sys.config.memoryLimitMB * 1024) return false;
    }
    return true;
  }
  canStoreKb(deltaKb) {
    if (deltaKb <= 0) return true;
    for (const sys of [...this.ancestors(), this]) {
      if (sys.storageUsedKb() + deltaKb > sys.config.storageLimitKB) return false;
    }
    return true;
  }
  chargeAppWork(typeOrUnits, unitsMaybe) {
    let appId = null, units = 0;
    if (typeof typeOrUnits === 'number') units = typeOrUnits; else { appId = typeOrUnits; units = unitsMaybe || 0; }
    units = Math.max(0, Math.round(units));
    if (!units) return;
    const p = appId ? this.processes.find((q) => q.kind === 'app' && q.appId === appId && q.status !== 'ended') : null;
    if (p) { p.cpuTotal += units; p.workDone += units; }
    if (this.isRoot) this.hostPending += units;
    else this.pendingServiceWork += units;
  }

  // ---------------------------------------------------------------------
  // Kernel / compiler / app program settings
  // ---------------------------------------------------------------------
  _readSettings(path, defaults, label) {
    try {
      if (!this.vfs.exists(path)) return { ...defaults };
      const src = this.vfs.readFile(path);
      const s = parseProgramSettings(src);
      return { ...defaults, ...s };
    } catch (e) {
      this.appErrors[label || path] = `程序错误：${e.message}`;
      return { ...defaults };
    }
  }
  getCompilerInfo() {
    const defaultSrc = COMPILER_SOURCE;
    let src = defaultSrc;
    try { if (this.vfs.exists('/System/compiler.nprog')) src = this.vfs.readFile('/System/compiler.nprog'); } catch (e) { /* default */ }
    const hash = fnv1a(src);
    if (this.compilerMeta && this.compilerMeta.hash === hash && this.compilerMeta.options) return this.compilerMeta;
    let settings;
    try { settings = parseProgramSettings(src); }
    catch (e) { throw new Error(`编译器程序错误：${e.message}`); }
    const options = {
      optimize_constants: settings.optimize_constants === true,
      strict: settings.strict === true,
      cache_dir: settings.cache_dir || '/System/cache',
      emitted_tag: settings.emitted_tag || 'nbyte',
    };
    this.compilerMeta = { hash, options, source: src };
    return this.compilerMeta;
  }
  compileSource(source, path = '', opts = {}) {
    const info = this.getCompilerInfo();
    const cacheKey = fnv1a(info.hash + '|' + source + '|' + JSON.stringify(info.options));
    if (!opts.noCache && this.compilerCache[cacheKey]) return this.compilerCache[cacheKey];
    const program = compileProgram(source, { foldConstants: info.options.optimize_constants, strict: info.options.strict });
    program.compilerHash = info.hash;
    program.cacheKey = cacheKey;
    program.sourcePath = path;
    this.compilerCache[cacheKey] = program;
    // Bound the bytecode cache size in memory; it is also serialized in snapshots.
    const keys = Object.keys(this.compilerCache);
    if (keys.length > 24) delete this.compilerCache[keys[0]];
    return program;
  }
  compileSourceToCache(source, path) {
    const program = this.compileSource(source, path, { noCache: false });
    const info = this.getCompilerInfo();
    let cacheDir = '/System/cache';
    try { cacheDir = info.options.cache_dir || '/System/cache'; this.vfs.mkdirp(cacheDir); } catch (e) { cacheDir = '/System/cache'; this.vfs.mkdirp(cacheDir); }
    const out = JSON.stringify({
      compiler: info.hash, options: info.options, sourcePath: path, opCount: program.opCount,
      functions: Object.keys(program.functions), syscalls: Object.keys(program.syscalls),
      settings: program.settings, bytecode: program.functions,
    });
    const cachePath = joinPath(cacheDir, baseName(path).replace(/[^\w.\-\u4e00-\u9fa5]/g, '_') + '.' + (info.options.emitted_tag || 'nbyte'));
    try { this.vfs.writeFile(cachePath, out, { overwrite: true }); } catch (e) { /* cache write is best effort */ }
    return { program, cachePath };
  }
  validateKernelSettings(settings) {
    if (settings.scheduler !== undefined && !VALID_SCHEDULERS.has(settings.scheduler)) {
      throw new Error(`内核配置 scheduler 无效：“${settings.scheduler}”（支持 round-robin / priority / shortest-remaining / fifo / weighted）`);
    }
    if (settings.message_mode !== undefined && !VALID_MESSAGE_MODES.has(settings.message_mode)) {
      throw new Error(`内核配置 message_mode 无效：“${settings.message_mode}”`);
    }
    if (settings.message_prefix !== undefined && typeof settings.message_prefix !== 'string') {
      throw new Error('内核配置 message_prefix 必须是字符串');
    }
    if (settings.file_sort !== undefined && !VALID_FILE_SORTS.has(settings.file_sort)) {
      throw new Error(`内核配置 file_sort 无效：“${settings.file_sort}”`);
    }
    if (settings.time_step !== undefined && !(typeof settings.time_step === 'number' && settings.time_step > 0 && settings.time_step <= 5)) {
      throw new Error('内核配置 time_step 必须是 0~5 秒之间的数字');
    }
    if (settings.max_processes !== undefined && !(typeof settings.max_processes === 'number' && settings.max_processes >= 1)) {
      throw new Error('内核配置 max_processes 必须是正整数');
    }
  }
  loadKernel() {
    this.kernelError = null;
    try {
      const parent = this.parent();
      if (!parent) throw new Error('根系统不加载子系统内核');
      if (!this.kernelPath) throw new Error('缺少内核源文件路径');
      if (!parent.vfs.exists(this.kernelPath)) throw new Error(`父系统文件不存在：${this.kernelPath}`);
      const src = parent.vfs.readFile(this.kernelPath);
      this.kernelSource = src;
      const info = this.getCompilerInfo();
      const program = compileProgram(src, { foldConstants: info.options.optimize_constants, strict: false });
      this.validateKernelSettings(program.settings);
      this.kernelProgram = program;
      this.kernelSettings = {
        scheduler: 'round-robin', message_mode: 'fifo', message_prefix: '', message_limit: 512,
        file_sort: 'name-asc', time_step: SINGLE_STEP_SECONDS, max_processes: 32,
        ...program.settings,
      };
      this.appErrors = {};
      // Window manager program
      let wm = { ...DEFAULT_WM };
      if (this.vfs.exists('/System/window-manager.nprog')) {
        try {
          const parsed = { ...DEFAULT_WM, ...parseProgramSettings(this.vfs.readFile('/System/window-manager.nprog')) };
          if (parsed.stacking !== undefined && !VALID_STACKING.has(parsed.stacking)) throw new Error(`stacking 无效：${parsed.stacking}`);
          if (parsed.focus !== undefined && !VALID_FOCUS.has(parsed.focus)) throw new Error(`focus 无效：${parsed.focus}`);
          if (parsed.hit !== undefined && !VALID_HIT.has(parsed.hit)) throw new Error(`hit 无效：${parsed.hit}`);
          wm = parsed;
        } catch (e) { this.appErrors['/System/window-manager.nprog'] = '窗口管理程序错误：' + e.message; }
      }
      this.wmSettings = wm;
      this.fileSettings = this._readSettings('/Programs/file-manager.nprog', DEFAULT_FILE, 'file-manager');
      if (!VALID_FILE_SORTS.has(this.fileSettings.sort)) this.fileSettings.sort = 'name-asc';
      if (!['trash', 'purge'].includes(this.fileSettings.delete_mode)) this.fileSettings.delete_mode = 'trash';
      this.chartSettings = this._readSettings('/Programs/chart-workbench.nprog', DEFAULT_CHART, 'chart-workbench');
      if (!['sum', 'avg', 'max', 'count'].includes(this.chartSettings.aggregation)) this.chartSettings.aggregation = 'sum';
      // The kernel starts the system's own window-manager and file-manager
      // rule programs as scheduled service processes. They receive messages
      // for window and file actions, consume real work units when dispatched,
      // and are observable in this system's process table.
      if (!this.processes.some((p) => p.kind === 'service' && (p.serviceRole === 'sys.window-manager' || p.serviceRole === 'sys.file-manager') && !['ended', 'error'].includes(p.status))) {
        const wm = this.addService({ role: 'sys.window-manager', name: '窗口管理 · 规则程序', memoryKb: 160, priority: 8, quota: 16, appId: null });
        const fm = this.addService({ role: 'sys.file-manager', name: '文件管理 · 规则程序', memoryKb: 128, priority: 3, quota: 8, appId: null });
        this.systemServices = {
          windowManagerPid: wm.ok ? wm.pid : null,
          fileManagerPid: fm.ok ? fm.pid : null,
        };
      }
      this._runKernelEntry();
    } catch (e) {
      this.kernelError = { message: String(e.message || e), at: Date.now() };
      this.kernelProgram = null;
    }
  }
  _runKernelEntry() {
    // Execute the kernel program's main entry once when the kernel is loaded.
    // The entry is a normal interpreted .nprog function; its stdout is kept in
    // the system's process-manager view as evidence of the boot run.
    this.kernelBootOutput = [];
    if (!this.kernelProgram || !this.kernelProgram.functions || !this.kernelProgram.functions.main) return;
    const probe = {
      pid: 0, kind: 'kernel', name: '内核入口', appWindowId: null, appId: null,
      args: [], messages: [], output: [], wait: null, lastError: null, status: 'running',
      extraMemoryKb: 0, baseMemoryKb: 0, priority: 0, quota: 0, cpuTotal: 0, workDone: 0, suspended: false,
    };
    try {
      executeProgramFunction(this, probe, this.kernelProgram, 'main', [], 4000);
    } catch (e) {
      this.appErrors['kernel.main'] = '内核入口错误：' + (e.message || e);
    }
    if (probe.output.length) this.kernelBootOutput = probe.output.slice(-12);
  }
  reloadRuntimePrograms() {
    // Programs are read on launch; this updates settings objects for UI use.
    this.fileSettings = this._readSettings('/Programs/file-manager.nprog', DEFAULT_FILE, 'file-manager');
    this.chartSettings = this._readSettings('/Programs/chart-workbench.nprog', DEFAULT_CHART, 'chart-workbench');
    try {
      const wm = { ...DEFAULT_WM, ...parseProgramSettings(this.vfs.readFile('/System/window-manager.nprog')) };
      if (VALID_STACKING.has(wm.stacking) && VALID_FOCUS.has(wm.focus) && VALID_HIT.has(wm.hit)) this.wmSettings = wm;
    } catch (e) { /* keep previous */ }
  }

  // ---------------------------------------------------------------------
  // Process table
  // ---------------------------------------------------------------------
  findProc(pid) { return this.processes.find((p) => p.pid === pid) || null; }
  carrierFor(childId) {
    return this.processes.find((p) => p.kind === 'carrier' && p.targetSystemId === childId && p.status !== 'ended') || null;
  }
  aliveProcCount() { return this.processes.filter((p) => p.status !== 'ended' && p.status !== 'error').length; }
  _baseProc(fields) {
    return {
      pid: this.nextPid++, name: fields.name || 'process', kind: fields.kind || 'user', role: fields.role || null,
      appId: fields.appId || null, appWindowId: fields.appWindowId || null, parentPid: fields.parentPid || 0,
      priority: fields.priority ?? 2, quota: fields.quota ?? 48, baseMemoryKb: fields.baseMemoryKb ?? 96,
      extraMemoryKb: 0, status: fields.status || 'ready', suspended: false, suspendedFrom: null,
      cpuTotal: 0, cpuTick: 0, workDone: 0, remaining: fields.remaining ?? -1, messages: [],
      programPath: fields.programPath || null, args: fields.args || [], error: null, exitCode: null, exitReason: null,
      output: [], vmState: null, vm: null, targetSystemId: fields.targetSystemId || null,
      kernelWork: 0, internalWork: 0, carrierCalls: 0, serviceRole: fields.serviceRole || null,
      createdAt: this.clock, synthetic: !!fields.synthetic, appQueueId: fields.appQueueId || null,
    };
  }
  addCarrier(child) {
    const old = this.processes.find((p) => p.kind === 'carrier' && p.targetSystemId === child.id && p.status !== 'ended');
    if (old) { child.carrierPid = old.pid; return old; }
    const p = this._baseProc({
      kind: 'carrier', name: '承载 · ' + child.id, targetSystemId: child.id, priority: 5,
      quota: Math.floor(Math.min(child.config.parentGrant, child.config.totalBudget)),
      baseMemoryKb: 0, status: 'ready',
    });
    p.memoryNote = '子系统全部内存';
    this.processes.push(p);
    child.carrierPid = p.pid;
    return p;
  }
  addService({ appWindowId, role, name, memoryKb = 256, priority = 4, quota = 32, appId = null }) {
    const used = this.aliveProcCount();
    if (used >= (this.config.processQuota || 48)) return { ok: false, error: '进程额度不足' };
    if (!this.canAllocateMemory(memoryKb)) return { ok: false, error: '内存配额不足' };
    const p = this._baseProc({
      kind: 'service', serviceRole: role, name, appId, appWindowId, priority, quota,
      baseMemoryKb: memoryKb, status: 'waiting',
    });
    this.processes.push(p);
    return { ok: true, pid: p.pid, proc: p };
  }
  addSyntheticApp({ appId, name, memoryKb = 512, windowId = null }) {
    // Applications are listed in task/process tables even when their host UI
    // work is synchronous; their measured work is charged via chargeAppWork().
    let p = this.processes.find((q) => q.kind === 'app' && q.appId === appId && q.status !== 'ended');
    if (p) {
      if (windowId) p.appWindowId = windowId;
      return p;
    }
    if (!this.canAllocateMemory(memoryKb)) return null;
    p = this._baseProc({
      kind: 'app', name, appId, appWindowId: windowId, priority: 2, quota: 8,
      baseMemoryKb: memoryKb, status: 'running', remaining: 0, synthetic: true,
    });
    this.processes.push(p);
    return p;
  }
  endSyntheticApp(appId, windowId = null) {
    for (const p of this.processes) {
      if (p.kind === 'app' && p.appId === appId && p.status !== 'ended') {
        if (!windowId || !p.appWindowId || p.appWindowId === windowId || p.syntheticGlobal) {
          p.status = 'ended'; p.exitReason = 'closed';
        }
      }
    }
  }
  spawnProgram(programPath, opts = {}) {
    try {
      const path = normalizePath(programPath, opts.cwd || '/');
      const source = this.vfs.readFile(path);
      const program = this.compileSource(source, path);
      const settings = program.settings || {};
      const kind = opts.kind || 'user';
      const name = opts.name || baseName(path);
      const used = this.aliveProcCount();
      if (used >= Math.min(this.config.processQuota || 48, this.kernelSettings.max_processes || 32)) {
        return { ok: false, error: `进程额度不足（上限 ${this.config.processQuota}）` };
      }
      const baseMemoryKb = opts.baseMemoryKb ?? (kind === 'flight' ? 128 : 96);
      if (!this.canAllocateMemory(baseMemoryKb)) return { ok: false, error: '内存配额不足' };
      const priority = opts.priority ?? (typeof settings.priority === 'number' ? settings.priority : (kind === 'flight' ? 6 : 2));
      const quota = opts.quota ?? (typeof settings.quota === 'number' ? settings.quota : (kind === 'flight' ? 24 : 48));
      const p = this._baseProc({
        kind, name, priority, quota, baseMemoryKb, programPath: path, parentPid: opts.parentPid || 0,
        appWindowId: opts.appWindowId || null, appId: opts.appId || null, args: opts.args || [],
      });
      p.vm = new VM(program, null);
      p.status = 'ready';
      this.processes.push(p);
      return { ok: true, pid: p.pid, proc: p, program };
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  }
  killProcess(pid, reason = 'killed') {
    const p = this.findProc(pid);
    if (!p) return { ok: false, error: '进程不存在' };
    if (p.status === 'ended' || p.status === 'error') return { ok: true };
    if (p.kind === 'carrier') {
      const child = this.os.systems.get(p.targetSystemId);
      if (child) this.os.stopSystem(child, 'carrier-ended');
      return { ok: true };
    }
    p.status = 'ended'; p.exitReason = reason; p.exitCode = p.exitCode ?? -1;
    p.suspended = false; p.wait = null;
    if (p.vm) { p.vm.halted = true; p.vm.wait = null; }
    p.messages = [];
    this._afterProcessEnded(p, reason);
    return { ok: true };
  }
  _afterProcessEnded(p, reason) {
    if (this.os && typeof this.os.onProcessEnded === 'function') {
      try { this.os.onProcessEnded(this, p, reason); } catch (e) { console.warn('onProcessEnded', e); }
    }
  }
  suspendProcess(pid) {
    const p = this.findProc(pid);
    if (!p || ['ended', 'error', 'suspended'].includes(p.status)) return { ok: false };
    if (p.kind === 'carrier') {
      const child = this.os.systems.get(p.targetSystemId);
      if (child) this.os.pauseSystem(child, 'carrier');
      return { ok: true };
    }
    p.suspendedFrom = p.status; p.status = 'suspended'; p.suspended = true;
    return { ok: true };
  }
  resumeProcess(pid) {
    const p = this.findProc(pid);
    if (!p) return { ok: false };
    if (p.kind === 'carrier') {
      const child = this.os.systems.get(p.targetSystemId);
      if (child) this.os.resumeSystem(child, 'carrier');
      return { ok: true };
    }
    if (p.status !== 'suspended') return { ok: false };
    p.suspended = false; p.status = 'ready';
    if (p.kind === 'service') {
      p.status = p.messages.length ? 'ready' : (p.serviceRole && p.serviceRole.endsWith('.timeline') ? 'ready' : 'waiting');
      p.resumeSkipClock = true;
    } else if (p.vm && p.vm.wait) {
      const w = p.vm.wait;
      if (w.kind === 'sleep' || w.kind === 'yield') {
        if (w.until <= this.clock + 1e-9) { p.vm.resumeWith(null); p.status = 'ready'; }
        else p.status = 'waiting';
      } else if (w.kind === 'recv') {
        this.wakeTimersForProc(p, true);
      }
    }
    return { ok: true };
  }

  // ---------------------------------------------------------------------
  // Messages
  // ---------------------------------------------------------------------
  _applyPrefix(value) {
    const pre = this.kernelSettings.message_prefix;
    if (!pre) return value;
    if (typeof value === 'string') return pre + value;
    if (value && typeof value === 'object' && !Array.isArray(value)) return { ...value, __prefix: pre };
    return value;
  }
  _enqueueMessage(target, msg) {
    // Enqueue in arrival order; popMessage selects the receive order
    // (fifo / lifo / priority) at dequeue time.
    target.messages.push(msg);
    const limit = Math.max(1, this.kernelSettings.message_limit || 512);
    if (target.messages.length > limit) target.messages.splice(0, target.messages.length - limit);
    if (target.status === 'waiting' && !target.suspended) {
      if (target.vm) {
        if (target.vm.wait && target.vm.wait.kind === 'recv') {
          const m = this.popMessage(target.pid);
          if (m) { target.vm.resumeWith(m.value); target.status = 'ready'; target.pid && (target.wait = null); }
        }
      } else if (target.kind === 'service') {
        target.status = 'ready';
      }
    }
  }
  popMessage(pid) {
    const p = this.findProc(pid);
    if (!p || !p.messages.length) return null;
    const mode = this.kernelSettings.message_mode || 'fifo';
    let idx = 0;
    if (mode === 'lifo') idx = p.messages.length - 1;
    else if (mode === 'priority') {
      let best = -Infinity;
      for (let i = 0; i < p.messages.length; i++) {
        const pr = p.messages[i].priority || 0;
        if (pr > best) { best = pr; idx = i; }
      }
    }
    return p.messages.splice(idx, 1)[0];
  }
  sendUserMessage(fromPid, toPid, value) {
    const target = this.findProc(Number(toPid));
    if (!target || ['ended', 'error'].includes(target.status)) return false;
    const msg = { kind: 'value', from: fromPid, to: target.pid, value: this._applyPrefix(value), sentAt: this.clock, seq: (target.msgSeq = (target.msgSeq || 0) + 1) };
    this._enqueueMessage(target, msg);
    return true;
  }
  sendServiceMessage(fromPid, toPid, type, payload = null, opts = {}) {
    const target = this.findProc(Number(toPid));
    if (!target || ['ended', 'error'].includes(target.status)) return false;
    const msg = {
      kind: 'service', type, payload, from: fromPid || null, to: target.pid,
      sentAt: this.clock, seq: (target.msgSeq = (target.msgSeq || 0) + 1), priority: opts.priority || 0,
    };
    if (this.kernelSettings.message_prefix) msg.prefix = this.kernelSettings.message_prefix;
    this._enqueueMessage(target, msg);
    return true;
  }
  wakeTimersForProc(p, force = false) {
    if (!p || p.suspended || ['ended', 'error'].includes(p.status)) return;
    if (p.vm && p.vm.wait) {
      const w = p.vm.wait;
      if ((w.kind === 'sleep' || w.kind === 'yield') && (w.until <= this.clock + 1e-9 || force && w.kind === 'yield')) {
        p.vm.resumeWith(null); p.status = 'ready';
      } else if (w.kind === 'recv' && p.messages.length) {
        const m = this.popMessage(p.pid);
        if (m) { p.vm.resumeWith(m.value); p.status = 'ready'; }
      }
    }
  }
  wakeTimers() {
    for (const p of this.processes) {
      if (p.kind === 'carrier') continue;
      this.wakeTimersForProc(p, false);
      if (p.kind === 'service' && p.status === 'waiting' && p.messages.length) p.status = 'ready';
    }
  }

  // ---------------------------------------------------------------------
  // Native calls exposed to .nprog programs
  // ---------------------------------------------------------------------
  nativeCall(vm, proc, method, args) {
    const wait = (w) => ({ __nestedWait: w });
    const a = args || [];
    switch (method) {
      case 'print': case 'emit': {
        const line = a.map((v) => (v === null || v === undefined) ? 'null' : (typeof v === 'object' ? JSON.stringify(v) : String(v))).join(' ');
        proc.output.push(line);
        if (proc.output.length > 300) proc.output.splice(0, proc.output.length - 300);
        if (this.os && this.os.onProgramOutput) this.os.onProgramOutput(this, proc, line);
        return true;
      }
      case 'pid': return proc.pid;
      case 'time': return this.clock;
      case 'clockMs': return Math.round(this.clock * 1000);
      case 'arg': {
        const i = Math.trunc(Number(a[0]) || 0);
        return proc.args && i >= 0 && i < proc.args.length ? proc.args[i] : null;
      }
      case 'sleep': {
        const ms = Math.max(0, Number(a[0]) || 0);
        return wait({ kind: 'sleep', until: this.clock + ms / 1000 });
      }
      case 'yield': return wait({ kind: 'yield', until: this.clock + TICK_DT });
      case 'send': {
        if (a.length < 2) throw new VMRuntimeError('sys.send(pid, value) 需要两个参数');
        const ok = this.sendUserMessage(proc.pid, a[0], a[1]);
        if (!ok) proc.lastError = `发送失败：目标进程 ${a[0]} 不存在`;
        return ok;
      }
      case 'recv': {
        if (proc.messages.length) {
          const m = this.popMessage(proc.pid);
          return m ? m.value : null;
        }
        return wait({ kind: 'recv' });
      }
      case 'tryRecv': {
        if (!proc.messages.length) return null;
        const m = this.popMessage(proc.pid);
        return m ? m.value : null;
      }
      case 'read': {
        const path = normalizePath(String(a[0] || '/'));
        try { return this.vfs.readFile(path); }
        catch (e) { proc.lastError = e.message; return null; }
      }
      case 'write': {
        const path = normalizePath(String(a[0] || '/'));
        const content = String(a[1] ?? '');
        try {
          const oldSize = this.vfs.exists(path) && !this.vfs.isDir(path) ? byteLength(this.vfs.readFile(path)) : 0;
          const deltaKb = Math.max(0, (byteLength(content) - oldSize) / 1024);
          if (!this.canStoreKb(deltaKb)) { proc.lastError = '存储配额不足'; return false; }
          this.vfs.writeFile(path, content, { overwrite: true });
          if (this.os && this.os.onFileChanged) this.os.onFileChanged(this, path);
          return true;
        } catch (e) { proc.lastError = e.message; return false; }
      }
      case 'append': {
        const path = normalizePath(String(a[0] || '/'));
        const extra = String(a[1] ?? '');
        try {
          const old = this.vfs.exists(path) && !this.vfs.isDir(path) ? this.vfs.readFile(path) : '';
          const content = old + extra;
          if (!this.canStoreKb(Math.max(0, byteLength(extra) / 1024))) { proc.lastError = '存储配额不足'; return false; }
          this.vfs.writeFile(path, content, { overwrite: true });
          return true;
        } catch (e) { proc.lastError = e.message; return false; }
      }
      case 'exists': return this.vfs.exists(normalizePath(String(a[0] || '/')));
      case 'list': {
        try { return this.vfs.list(normalizePath(String(a[0] || '/'))).map((e) => e.name); }
        catch (e) { proc.lastError = e.message; return []; }
      }
      case 'spawn': {
        const res = this.spawnProgram(String(a[0] || ''), { parentPid: proc.pid, args: a.slice(1), cwd: '/' });
        if (!res.ok) { proc.lastError = res.error; return -1; }
        return res.pid;
      }
      case 'kill': {
        const target = this.findProc(Number(a[0]));
        if (!target || ['ended', 'error'].includes(target.status) || target.kind === 'carrier') return false;
        this.killProcess(target.pid, 'killed-by-' + proc.pid);
        return true;
      }
      case 'alloc': {
        const kb = Math.max(0, Number(a[0]) || 0);
        if (!this.canAllocateMemory(kb)) { proc.lastError = '内存配额不足'; return false; }
        proc.extraMemoryKb = (proc.extraMemoryKb || 0) + kb;
        return true;
      }
      case 'free': {
        const kb = Math.max(0, Number(a[0]) || 0);
        proc.extraMemoryKb = Math.max(0, (proc.extraMemoryKb || 0) - kb);
        return true;
      }
      case 'setPriority': {
        const v = Math.trunc(Number(a[0]) || 0);
        proc.priority = Math.max(0, Math.min(20, v));
        return proc.priority;
      }
      case 'exit': return { __nestedExit: true, code: Math.trunc(Number(a[0]) || 0) };
      case 'call': case 'syscall': {
        const name = String(a[0] || '');
        if (!name) throw new VMRuntimeError('sys.call(name, ...args) 缺少系统调用名');
        if (!this.kernelProgram) throw new VMRuntimeError('内核未运行，无法分发系统调用');
        try {
          return executeProgramFunction(this, proc, this.kernelProgram, name, a.slice(1), 4000);
        } catch (e) {
          throw new VMRuntimeError(e.message || String(e), vm.currentLine || 0);
        }
      }
      case 'sensors': {
        if (this.os && this.os.getFlightSensors) {
          const s = this.os.getFlightSensors(this, proc);
          if (s === null) throw new VMRuntimeError('飞控进程所属播放器已关闭');
          return s;
        }
        throw new VMRuntimeError('当前系统没有飞行传感器服务');
      }
      case 'control': {
        if (this.os && this.os.setFlightControl) {
          const ok = this.os.setFlightControl(this, proc, { c: Number(a[0]) || 0, roll: Number(a[1]) || 0, pitch: Number(a[2]) || 0, yaw: Number(a[3]) || 0 });
          if (!ok) throw new VMRuntimeError('飞控进程所属播放器已关闭');
          return true;
        }
        throw new VMRuntimeError('当前系统没有飞行控制服务');
      }
      case 'draw': {
        // Submit a self-contained 2D display list.  The display device copies
        // the data; the program never receives host canvas objects.
        const raw = a[0];
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new VMRuntimeError('sys.draw(spec) 需要一个图形描述对象');
        let spec;
        try { spec = deepClone(raw); } catch (e) { throw new VMRuntimeError('sys.draw 的图形数据无法复制'); }
        if (spec.shapes !== undefined && !Array.isArray(spec.shapes)) throw new VMRuntimeError('sys.draw 的 shapes 必须是数组');
        if (Array.isArray(spec.shapes) && spec.shapes.length > 128) spec.shapes = spec.shapes.slice(0, 128);
        spec.width = Math.max(64, Math.min(1920, Math.round(Number(spec.width) || 640)));
        const defaultH = Math.round(spec.width * 9 / 16);
        spec.height = Math.max(48, Math.min(1080, Math.round(Number(spec.height) || defaultH)));
        this._setProgramDisplay(proc, { kind: '2d', spec });
        return true;
      }
      case 'scene': {
        // Submit a copyable 3D scene resource (object or path in this system)
        // plus optional state overrides for the display device.
        let resource = a[0];
        const state = a[1] && typeof a[1] === 'object' && !Array.isArray(a[1]) ? deepClone(a[1]) : {};
        try {
          if (typeof resource === 'string') {
            const path = normalizePath(resource);
            resource = JSON.parse(this.vfs.readFile(path));
          } else {
            resource = deepClone(resource);
          }
        } catch (e) { throw new VMRuntimeError('sys.scene 无法读取场景资源：' + (e.message || e)); }
        if (!resource || typeof resource !== 'object' || resource.format !== 'nested-scene-v1') {
          throw new VMRuntimeError('sys.scene 需要 nested-scene-v1 场景资源或本系统场景文件路径');
        }
        this._setProgramDisplay(proc, { kind: '3d', resource, state });
        return true;
      }
      case 'clearDisplay': {
        if (proc.display) {
          proc.display = null;
          delete proc.displayMemoryKb;
        }
        return true;
      }
      default:
        throw new VMRuntimeError(`未知系统接口 sys.${method}(...)`);
    }
  }
  _setProgramDisplay(proc, display) {
    let sizeKb = 1;
    try { sizeKb = Math.max(1, Math.min(4096, Math.ceil(byteLength(JSON.stringify(display)) / 1024))); } catch (e) { /* fallback */ }
    const delta = sizeKb - (proc.displayMemoryKb || 0);
    if (delta > 0 && !this.canAllocateMemory(delta)) {
      proc.lastError = '内存配额不足，无法提交显示内容';
      throw new VMRuntimeError('内存配额不足，无法提交显示内容');
    }
    display.seq = ((proc.display && proc.display.seq) || 0) + 1;
    display.at = Number((this.clock || 0).toFixed(3));
    proc.display = display;
    proc.displayMemoryKb = sizeKb;
    // Submitting a frame is real display work charged to the owning system.
    this.chargeAppWork(display.kind === '3d' ? 2 : 1);
  }

  // ---------------------------------------------------------------------
  // Tick / scheduler
  // ---------------------------------------------------------------------
  _procCap(p) {
    if (p.kind === 'carrier') {
      const c = this.os.systems.get(p.targetSystemId);
      if (!c) return 0;
      return Math.max(0, Math.floor(Math.min(p.quota || 80, c.config.totalBudget, c.config.parentGrant)));
    }
    const sysCap = this.config.processQuota || 48;
    return Math.max(1, Math.floor(Math.min(p.quota || 48, sysCap)));
  }
  _eligibleEntities() {
    const list = [];
    for (const p of this.processes) {
      if (p.status === 'ended' || p.status === 'error' || p.suspended || p.status === 'suspended') continue;
      if (p.kind === 'app') continue;
      if (p.kind === 'carrier') {
        if (p.status !== 'ready' && p.status !== 'running') continue;
        const c = this.os.systems.get(p.targetSystemId);
        if (!c || !c.isActive() || !c.hasRunnable()) continue;
      } else if (p.status !== 'ready' && p.status !== 'running') continue;
      if (p.cpuTick >= this._procCap(p)) continue;
      list.push(p);
    }
    list.sort((a, b) => a.pid - b.pid);
    return list;
  }
  hasRunnable() {
    if (!this.isActive()) return false;
    if (this.pendingServiceWork > 0) return true;
    if (this._eligibleEntities().length > 0) return true;
    return false;
  }
  _pickEntity() {
    const eligible = this._eligibleEntities();
    if (!eligible.length) return null;
    const policy = this.isRoot ? 'round-robin' : (this.kernelSettings.scheduler || 'round-robin');
    let chosen = null;
    if (policy === 'fifo') {
      chosen = eligible[0];
    } else if (policy === 'priority') {
      let best = -Infinity;
      for (const p of eligible) best = Math.max(best, p.priority || 0);
      const top = eligible.filter((p) => (p.priority || 0) === best);
      chosen = top[this.rrCursor % top.length];
      this.rrCursor = (this.rrCursor + 1) % Math.max(1, top.length);
      return chosen;
    } else if (policy === 'shortest-remaining') {
      const key = (p) => (p.remaining >= 0 ? p.remaining : 999999);
      let best = Infinity;
      for (const p of eligible) best = Math.min(best, key(p));
      const top = eligible.filter((p) => key(p) === best);
      chosen = top[this.rrCursor % top.length];
      this.rrCursor = (this.rrCursor + 1) % Math.max(1, top.length);
      return chosen;
    } else if (policy === 'weighted') {
      // Weighted round-robin: higher priority gets extra consecutive turns
      // while still respecting the per-process quota cap.
      const sorted = eligible.slice().sort((a, b) => (b.priority - a.priority) || (a.pid - b.pid));
      const start = this.rrCursor % sorted.length;
      chosen = sorted[start];
      const w = Math.max(1, Math.min(4, chosen.priority || 1));
      this.rrWeight = (this.rrWeight || 0) + 1;
      if (this.rrWeight >= w) { this.rrWeight = 0; this.rrCursor = (start + 1) % sorted.length; }
      return chosen;
    } else {
      // round-robin
      const n = eligible.length;
      const start = this.rrCursor % n;
      for (let i = 0; i < n; i++) {
        const idx = (start + i) % n;
        if (eligible[idx]) { chosen = eligible[idx]; this.rrCursor = (idx + 1) % n; break; }
      }
    }
    return chosen;
  }
  beginTick(wakeTimeline = true) {
    this.tickUsed = 0;
    this.tickWork = 0;
    for (const p of this.processes) p.cpuTick = 0;
    if (wakeTimeline) {
      for (const p of this.processes) {
        if (p.kind === 'service' && p.serviceRole && p.serviceRole.endsWith('.timeline') && !p.suspended && p.status === 'waiting' && this.isActive()) {
          p.status = 'ready';
        }
      }
    }
  }
  advanceClock(dtReal, parentActive = true) {
    if (!parentActive) return;
    if (!this.isRoot) {
      if (this.mode !== 'running' || this.kernelError) return;
    }
    const rate = this.isRoot ? 1 : (Number(this.config.timeRate) || 1);
    this.clock += dtReal * rate;
    this.tickCount += 1;
    this.wakeTimers();
    for (const c of this.childrenSystems()) c.advanceClock(dtReal * rate, true);
  }
  spendOne() {
    if (!this.isActive()) return false;
    if (this.pendingServiceWork > 0) {
      this.pendingServiceWork -= 1;
      this.workTotal += 1; this.tickUsed += 1; this.tickWork += 1;
      return true;
    }
    const p = this._pickEntity();
    if (!p) return false;
    p.cpuTick += 1;
    p.cpuTotal += 1;
    p.workDone += 1;
    this.workTotal += 1; this.tickUsed += 1; this.tickWork += 1;
    if (p.kind === 'carrier') {
      const child = this.os.systems.get(p.targetSystemId);
      if (!child || !child.isActive()) return true;
      p.carrierCalls = (p.carrierCalls || 0) + 1;
      if (p.carrierCalls % KERNEL_EVERY === 0) {
        p.kernelWork += 1;
        child.kernelWorkTotal += 1;
      } else {
        const before = child.workTotal;
        const consumed = child.spendOne();
        if (consumed) p.internalWork += (child.workTotal - before);
      }
      return true;
    }
    this._runProcUnit(p);
    return true;
  }
  spendUnits(n) {
    let used = 0;
    for (let i = 0; i < n; i++) {
      if (!this.spendOne()) break;
      used++;
    }
    return used;
  }
  _runProcUnit(p) {
    const sys = this;
    if (p.vm) {
      p.status = 'running';
      const res = p.vm.runOps(sys, p, OPS_PER_UNIT);
      if (res.status === 'waiting') {
        p.status = 'waiting'; p.wait = res.wait; p.remaining = -1;
      } else if (res.status === 'error') {
        p.status = 'error'; p.error = res.error; p.exitReason = 'error'; p.messages = [];
        this._afterProcessEnded(p, 'error');
      } else if (res.status === 'halted') {
        p.status = 'ended'; p.exitCode = res.exitCode || 0; p.exitReason = 'exit'; p.remaining = 0;
        p.messages = [];
        this._afterProcessEnded(p, 'exit');
      } else {
        p.status = 'ready';
      }
      return;
    }
    // Service process: host/app work handler.
    let keep = false;
    try {
      keep = this.os.serviceUnit(sys, p);
    } catch (e) {
      p.status = 'error'; p.error = { message: String(e && e.message ? e.message : e), line: 0 };
      p.exitReason = 'error'; p.messages = [];
      this._afterProcessEnded(p, 'error');
      return;
    }
    if (p.status === 'suspended' || p.status === 'ended' || p.status === 'error') return;
    if (keep || p.messages.length) p.status = 'ready'; else p.status = 'waiting';
  }
  // System-level tick: called once per logic step for root.
  tick(dtReal = TICK_DT) {
    // 1. reset per-step quotas for the whole tree and wake periodic timelines
    const resetTree = (sys) => {
      sys.beginTick(true);
      for (const c of sys.childrenSystems()) resetTree(c);
    };
    resetTree(this);
    // 2. advance logical time through every active branch
    this.advanceClock(dtReal, true);
    // 3. apply root host work accumulated since the previous step
    const budget = Math.max(0, Math.floor(this.config.totalBudget));
    let hostSpent = Math.min(this.hostPending, budget);
    if (hostSpent > 0) {
      this.hostPending -= hostSpent;
      this.hostWorkTotal += hostSpent;
      this.tickUsed += hostSpent;
      this.tickWork += hostSpent;
      this.workTotal += hostSpent;
    }
    // 4. spend the remaining budget down the tree
    this.spendUnits(Math.max(0, budget - hostSpent));
  }
  singleStepChild(child) {
    const parent = this;
    if (!parent.isActive()) return { ok: false, error: '父系统当前不可运行' };
    if (!child || child.parentId !== parent.id) return { ok: false, error: '不是直属子系统' };
    if (child.mode !== 'paused') return { ok: false, error: '只有暂停的子系统可以单步' };
    if (child.kernelError) return { ok: false, error: '内核错误，需先修复并重启' };
    const step = Math.max(0.01, Number(child.kernelSettings.time_step) || SINGLE_STEP_SECONDS);
    // Reset per-step counters for this subtree only and temporarily allow the
    // paused instance (and its running descendants) to execute one step.
    child._singleStepForce = true;
    try {
      for (const s of child.subtreeSystems()) s.beginTick(true);
      // Advance exactly one logical time step, honoring descendant pause/rates.
      const advance = (sys, dt, active) => {
        if (!active) return;
        if (sys.mode !== 'running' || sys.kernelError) return;
        const rate = sys.isRoot ? 1 : (Number(sys.config.timeRate) || 1);
        sys.clock += dt * rate;
        sys.tickCount += 1;
        sys.wakeTimers();
        for (const c of sys.childrenSystems()) advance(c, dt * rate, true);
      };
      child.clock += step * (Number(child.config.timeRate) || 1);
      child.tickCount += 1;
      child.wakeTimers();
      for (const c of child.childrenSystems()) advance(c, step * (Number(child.config.timeRate) || 1), true);
      const total = Math.max(0, Math.floor(Math.min(child.config.totalBudget, child.config.parentGrant)));
      const kernelReserve = Math.floor(total / KERNEL_EVERY);
      child.kernelWorkTotal += kernelReserve;
      child.spendUnits(total - kernelReserve);
      return { ok: true, step, units: total, kernelReserve };
    } finally {
      child._singleStepForce = false;
    }
  }
  // Deterministic PRNG for runtime events that need randomness.
  nextRandom() {
    let s = (this.rngState + 0x6D2B79F5) >>> 0;
    this.rngState = s;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

// ---------------------------------------------------------------------------
// Top-level tree constructors
// ---------------------------------------------------------------------------
export function createRootSystem(os, vfs) {
  const sys = new SystemRuntime(os, {
    id: 'outer', parentId: null, name: 'NEST 根系统', isRoot: true, mode: 'running',
    config: defaultRootConfig(),
    kernelSettings: {
      scheduler: 'round-robin', message_mode: 'fifo', message_prefix: '', message_limit: 512,
      file_sort: 'name-asc', time_step: SINGLE_STEP_SECONDS, max_processes: 64,
    },
    wmSettings: { ...DEFAULT_WM },
  });
  sys.vfs = vfs;
  sys.mode = 'running';
  return sys;
}

export function createChildSystem(os, parent, id, assets) {
  const sys = new SystemRuntime(os, {
    id, parentId: parent.id, name: `星环 ${id}`, isRoot: false, mode: 'running',
    config: defaultChildConfig(),
    kernelPath: `/Kernels/${id}.kernel`,
    kernelSettings: {
      scheduler: 'round-robin', message_mode: 'fifo', message_prefix: '', message_limit: 512,
      file_sort: 'name-asc', time_step: SINGLE_STEP_SECONDS, max_processes: 32,
    },
    wmSettings: { ...DEFAULT_WM },
    createdOrder: os.nextOrder ? os.nextOrder() : 0,
  });
  const vfs = newChildVfs(assets);
  sys.vfs = vfs;
  // Kernel source lives in the parent's file system.
  parent.vfs.mkdirp('/Kernels');
  if (!parent.vfs.exists(sys.kernelPath)) parent.vfs.writeFile(sys.kernelPath, KERNEL_SOURCE, { overwrite: true });
  parent.children.push(id);
  parent.addCarrier(sys);
  sys.loadKernel();
  return sys;
}

export function resetNodeForBoot(sys) {
  sys.processes = [];
  sys.nextPid = 1;
  sys.windows = [];
  sys.nextWindowSeq = 1;
  sys.zCounter = 0;
  sys.focusedWindowId = null;
  sys.clock = 0;
  sys.tickCount = 0;
  sys.workTotal = 0;
  sys.kernelWorkTotal = 0;
  sys.hostWorkTotal = 0;
  sys.tickWork = 0;
  sys.tickUsed = 0;
  sys.hostPending = 0;
  sys.pendingServiceWork = 0;
  sys.schedulerState = { rr: 0 };
  sys.rrCursor = 0;
  sys.rrWeight = 0;
  sys.carrierPid = null;
  sys.endedCarrier = null;
  sys.endedNotice = null;
  sys.mode = 'running';
  sys.kernelError = null;
  sys.appErrors = {};
  sys.notifications = [];
  sys.nextNotif = 1;
  sys.wmSettings = { ...DEFAULT_WM };
  sys.fileSettings = { ...DEFAULT_FILE };
  sys.chartSettings = { ...DEFAULT_CHART };
  if (!sys.isRoot) sys.loadKernel();
}
