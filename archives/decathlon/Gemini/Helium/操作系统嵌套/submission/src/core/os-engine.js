'use strict';

// Nested OS Host Engine:
// - Owns Outer (root) desktop state, VFS, Workbooks, Settings, Widgets, Notifications, Browser tabs meta
// - Runs the recursive kernel.sys trampoline for every non-root subsystem (inner-1, inner-2, ...)
// - Manages LiveDataBroker (spreadsheet -> subsystem charts), ProjectionBroker (cross-layer windows),
//   cross-layer VFS drag-copy, and lossless subtree Snapshot / Restore / Fork.

const fs = require('fs');
const path = require('path');
const {
  createVMState,
  vmStep,
  estimateBytes,
  deepCloneSafe,
  serializeGraph,
  deserializeGraph,
  hashSource,
} = require('./bytecode');
const { compileSysScript } = require('./bootstrap-compiler');
const {
  createInitialFlightState,
  stepFlightPhysics,
  stateToFramePacket,
  sampleRecording,
  cloneState,
} = require('./flight-physics');
const { buildHelicopter24Scene, buildMinimalScene } = require('./scene-generator');
const { WorkbookDoc, createSampleWorkbookJSON } = require('./spreadsheet-engine');

const TICK_MS = 40; // Fixed logical tick = 40ms (25 Hz)
const SYS_DIR = path.resolve(__dirname, '..', 'sys');

function loadSysSources() {
  const names = [
    'kernel.sys', 'compiler.sys', 'wm.sys', 'files.sys',
    'player_timeline.sys', 'player_scene.sys', 'player_fx.sys',
    'flight_ctrl.sys', 'flight_ctrl_naive.sys',
    'chart_recv.sys', 'chart_render.sys',
    'sum_calc.sys', 'msg_sender.sys', 'msg_receiver.sys',
    'busy_loop.sys', 'hello_syscall.sys',
  ];
  const map = {};
  for (const n of names) {
    map[n] = fs.readFileSync(path.join(SYS_DIR, n), 'utf8');
  }
  return map;
}

function normPath(p) {
  if (!p || p === '') return '/';
  let s = String(p).replace(/\\/g, '/');
  if (!s.startsWith('/')) s = '/' + s;
  const parts = s.split('/');
  const out = [];
  for (const seg of parts) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return '/' + out.join('/');
}

function parentDir(p) {
  const np = normPath(p);
  if (np === '/') return '/';
  const parts = np.split('/');
  parts.pop();
  return parts.join('/') || '/';
}

function baseName(p) {
  const np = normPath(p);
  if (np === '/') return '/';
  const parts = np.split('/');
  return parts[parts.length - 1];
}

// Pure host VFS helper (used only by outer root system)
function makeHostFS() {
  return {
    '/': { type: 'dir', mtime: Date.now() },
    '/Documents': { type: 'dir', mtime: Date.now() },
    '/Downloads': { type: 'dir', mtime: Date.now() },
    '/Demo': { type: 'dir', mtime: Date.now() },
    '/Trash': { type: 'dir', mtime: Date.now() },
    '/Subsystems': { type: 'dir', mtime: Date.now() },
  };
}

class NestedOSEngine {
  constructor(opts = {}) {
    this.sysSources = loadSysSources();
    this.defaultHeliSceneJson = JSON.stringify(buildHelicopter24Scene());
    this.defaultMinimalSceneJson = JSON.stringify(buildMinimalScene());
    this.onChange = opts.onChange || (() => {});
    this.onNotify = opts.onNotify || (() => {});
    this.onOuterStateDirty = opts.onOuterStateDirty || (() => {});

    this.bootCompilerCache = new Map(); // hash -> bc
    this.reset();
  }

  getBootCompiled(src, name) {
    const h = hashSource(src);
    if (this.bootCompilerCache.has(h)) return this.bootCompilerCache.get(h);
    const bc = compileSysScript(src, name);
    this.bootCompilerCache.set(h, bc);
    return bc;
  }

  reset() {
    this.nextSysNum = 1;
    this.nextDocNum = 1;
    this.nextProjNum = 1;
    this.nextSubNum = 1;
    this.nextNotifNum = 1;
    this.nextTickSeq = 0;

    // Root (outer) state
    this.outer = {
      id: 'outer',
      parentId: null,
      depth: 0,
      name: '层域根系统 (outer)',
      totalBudget: 360000,
      memQuota: 128 * 1024 * 1024,
      storageQuota: 64 * 1024 * 1024,
      maxProcs: 64,
      paused: false,
      settings: {
        systemName: '层域根系统',
        wallpaper: 'outer-dawn.png',
        accent: '#3B6CF6',
        scale: 1.0,
        dnd: false,
      },
      fs: makeHostFS(),
      trashMeta: {}, // trashPath -> { origPath, deletedAt }
      childGrants: {}, // childId -> { budgetGrant, memGrant, storageGrant }
      lastStats: { tickUsed: 0, kernelSelfOps: 0, userOps: 0, childOps: 0, remaining: 360000, granted: 360000 },
      widgets: {
        noteText: '待办事项：\n- 检查 A1:D4 示例工作簿公式\n- 打开子系统体验 24 号直升机演出\n- 尝试修改 kernel.sys 并重启',
        timerSeconds: 5,
        timerRunning: false,
        timerRemain: 5,
        stopwatchRunning: false,
        stopwatchMs: 0,
        stopwatchLaps: [],
        calendarOffsetMonths: 0,
      },
      clipboardHistory: [],
      notifications: [],
      workbooks: {}, // docId -> WorkbookDoc
      openWorkbookIds: [],
      windows: [], // outer window records managed by UI
      browsers: [], // browser tab metadata reported from renderer/main
      storageUsed: 0,
    };

    // Seed outer fixtures
    this.outerWriteFile('/Demo/sample.sheet', JSON.stringify(createSampleWorkbookJSON(), null, 2));
    this.outerWriteFile('/Demo/helicopter-24.scene', this.defaultHeliSceneJson);
    this.outerWriteFile('/Demo/minimal.scene', this.defaultMinimalSceneJson);
    this.outerWriteFile('/Demo/flight_ctrl.sys', this.sysSources['flight_ctrl.sys']);
    this.outerWriteFile('/Documents/readme.txt', '欢迎使用 Nested OS（层域）。\n双击桌面图标打开应用，或点击“新建子系统”启动多层虚拟操作系统。\n根系统示例工作簿位于 /Demo/sample.sheet，直升机场景位于 /Demo/helicopter-24.scene。\n');
    this.outerWriteFile('/Documents/notes.txt', '系统测试笔记：\n1. 各子系统内核源文件存放在父系统 /Subsystems/<id>/kernel.sys\n2. 可使用编辑器修改并保存后重启子系统验证行为变化。\n');
    this.outerWriteFile('/Downloads/sum_calc.sys', this.sysSources['sum_calc.sys']);
    this.outerWriteFile('/Downloads/welcome.txt', '下载目录示例文件。');

    // All non-root systems map: sysId -> runtime node
    this.systems = new Map();
    // Live spreadsheet subscriptions: subId -> { subId, targetSystemId, windowId, docId, range, labelCol, seriesCols, active }
    this.subscriptions = new Map();
    // Pending backlog per subscription when target subtree is paused
    this.subBacklog = new Map(); // subId -> [chart_data packets]
    // Cross-layer projections: projId -> { projId, targetSystemId, targetWindowId, sourceSystemId, sourceWindowId, sourceAppId, state }
    this.projections = new Map();
    // UI event queue (projection updates, closed notifications, etc.)
    this.uiEvents = [];
    this.onOuterStateDirty();
  }

  // ---- Outer VFS Operations ----
  calcOuterStorage() {
    let total = 0;
    for (const k of Object.keys(this.outer.fs)) {
      const nd = this.outer.fs[k];
      if (nd.type === 'file' && nd.content != null) total += nd.content.length;
    }
    this.outer.storageUsed = total;
    return total;
  }

  outerEnsureDir(dirPath) {
    const np = normPath(dirPath);
    if (np === '/') {
      if (!this.outer.fs['/']) this.outer.fs['/'] = { type: 'dir', mtime: Date.now() };
      return true;
    }
    const parts = np.split('/');
    let cur = '';
    for (let i = 1; i < parts.length; i++) {
      cur += '/' + parts[i];
      if (!this.outer.fs[cur]) this.outer.fs[cur] = { type: 'dir', mtime: Date.now() };
      else if (this.outer.fs[cur].type !== 'dir') return false;
    }
    return true;
  }

  outerList(dirPath) {
    const np = normPath(dirPath);
    if (!this.outer.fs[np] || this.outer.fs[np].type !== 'dir') {
      return { ok: false, error: '目录不存在: ' + np };
    }
    const prefix = np === '/' ? '/' : np + '/';
    const entries = [];
    for (const k of Object.keys(this.outer.fs)) {
      if (k !== np && k.startsWith(prefix)) {
        const rest = k.slice(prefix.length);
        if (!rest.includes('/')) {
          const nd = this.outer.fs[k];
          entries.push({
            name: rest,
            path: k,
            type: nd.type,
            size: nd.type === 'file' && nd.content != null ? nd.content.length : 0,
            mtime: nd.mtime || 0,
          });
        }
      }
    }
    entries.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    return { ok: true, entries };
  }

  outerReadFile(filePath) {
    const np = normPath(filePath);
    const nd = this.outer.fs[np];
    if (!nd || nd.type !== 'file') return { ok: false, error: '文件不存在: ' + np };
    return { ok: true, content: nd.content, path: np };
  }

  outerWriteFile(filePath, content) {
    const np = normPath(filePath);
    const str = String(content ?? '');
    const oldSize = this.outer.fs[np] && this.outer.fs[np].type === 'file' ? this.outer.fs[np].content.length : 0;
    const delta = str.length - oldSize;
    this.calcOuterStorage();
    if (this.outer.storageUsed + delta > this.outer.storageQuota) {
      return { ok: false, error: `存储配额不足 (${this.outer.storageUsed + delta} / ${this.outer.storageQuota} 字节)` };
    }
    if (!this.outerEnsureDir(parentDir(np))) return { ok: false, error: '父目录无效' };
    this.outer.fs[np] = { type: 'file', content: str, mtime: Date.now() };
    this.outer.storageUsed += delta;
    return { ok: true, path: np, size: str.length };
  }

  outerDeleteToTrash(filePath) {
    const np = normPath(filePath);
    if (np === '/' || !this.outer.fs[np]) return { ok: false, error: '路径不存在' };
    if (np.startsWith('/Trash/')) {
      return this.outerDeletePermanent(np);
    }
    const name = baseName(np);
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    let trashPath = '/Trash/' + name;
    let idx = 1;
    while (this.outer.fs[trashPath]) {
      trashPath = '/Trash/' + stem + ' (' + idx++ + ')' + ext;
    }
    this.outerEnsureDir('/Trash');
    const res = this.outerMove(np, trashPath);
    if (res.ok) {
      this.outer.trashMeta[trashPath] = { origPath: np, deletedAt: Date.now() };
      this.pushNotification('文件已移入回收站', `${name} 已移至回收站，可随时恢复。`, 'file');
    }
    return res;
  }

  outerRestoreFromTrash(trashPath) {
    const np = normPath(trashPath);
    const meta = this.outer.trashMeta[np];
    const target = meta ? meta.origPath : '/Documents/' + baseName(np);
    const pd = parentDir(target);
    const prefix = pd === '/' ? '/' : pd + '/';
    const name = baseName(target);
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    let finalDest = target;
    let i = 1;
    while (this.outer.fs[finalDest]) {
      finalDest = prefix + stem + ' (' + i++ + ')' + ext;
    }
    const r = this.outerMove(np, finalDest);
    if (r.ok) {
      delete this.outer.trashMeta[np];
      this.pushNotification('文件已恢复', `${baseName(finalDest)} 已恢复到 ${finalDest}`, 'file');
    }
    return r;
  }

  outerDeletePermanent(filePath) {
    const np = normPath(filePath);
    if (np === '/') return { ok: false, error: '无法删除根目录' };
    const prefix = np + '/';
    for (const k of Object.keys(this.outer.fs)) {
      if (k === np || k.startsWith(prefix)) {
        delete this.outer.fs[k];
        delete this.outer.trashMeta[k];
      }
    }
    this.calcOuterStorage();
    return { ok: true };
  }

  outerEmptyTrash() {
    for (const k of Object.keys(this.outer.fs)) {
      if (k.startsWith('/Trash/')) {
        delete this.outer.fs[k];
        delete this.outer.trashMeta[k];
      }
    }
    this.calcOuterStorage();
    this.pushNotification('回收站已清空', '所有回收站文件已永久删除。', 'file');
    return { ok: true };
  }

  outerMove(oldPath, newPath) {
    const op = normPath(oldPath);
    const np = normPath(newPath);
    if (!this.outer.fs[op]) return { ok: false, error: '源路径不存在' };
    if (op === np) return { ok: true };
    if (np.startsWith(op + '/')) return { ok: false, error: '无法将目录移动到自身子目录' };
    if (this.outer.fs[np]) return { ok: false, error: '目标已存在: ' + np };
    const prefix = op + '/';
    const keysToMove = Object.keys(this.outer.fs).filter((k) => k === op || k.startsWith(prefix));
    for (const k of keysToMove) {
      const dest = k === op ? np : np + k.slice(op.length);
      this.outer.fs[dest] = { ...this.outer.fs[k], mtime: Date.now() };
      delete this.outer.fs[k];
    }
    return { ok: true };
  }

  outerCopy(srcPath, dstPath) {
    const sp = normPath(srcPath);
    const dp = normPath(dstPath);
    const nd = this.outer.fs[sp];
    if (!nd) return { ok: false, error: '源路径不存在' };
    if (nd.type === 'file') return this.outerWriteFile(dp, nd.content);
    this.outerEnsureDir(dp);
    const prefix = sp + '/';
    for (const k of Object.keys(this.outer.fs)) {
      if (k.startsWith(prefix)) {
        const sub = dp + k.slice(sp.length);
        if (this.outer.fs[k].type === 'dir') this.outerEnsureDir(sub);
        else {
          const r = this.outerWriteFile(sub, this.outer.fs[k].content);
          if (!r.ok) return r;
        }
      }
    }
    return { ok: true };
  }

  // ---- Notifications & Clipboard ----
  pushNotification(title, body, kind = 'info') {
    const notif = {
      id: 'n-' + (this.nextNotifNum++),
      title,
      body,
      kind,
      time: Date.now(),
      read: false,
      suppressed: this.outer.settings.dnd,
    };
    this.outer.notifications.unshift(notif);
    if (this.outer.notifications.length > 50) this.outer.notifications.length = 50;
    this.onNotify(notif);
    return notif;
  }

  pushClipboard(text, source = 'text') {
    const s = String(text ?? '');
    if (!s) return;
    if (this.outer.clipboardHistory[0] && this.outer.clipboardHistory[0].text === s) return;
    this.outer.clipboardHistory.unshift({ id: 'cb-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), text: s, source, time: Date.now() });
    if (this.outer.clipboardHistory.length > 30) this.outer.clipboardHistory.length = 30;
  }

  // ---- Workbooks & Live Data Broker (2.16) ----
  openWorkbook(filePath, createIfMissing = false) {
    const np = filePath ? normPath(filePath) : null;
    if (np) {
      for (const doc of Object.values(this.outer.workbooks)) {
        if (doc.filePath === np) return doc;
      }
    }
    const docId = 'wb-' + (this.nextDocNum++);
    let doc;
    if (np) {
      const rd = this.outerReadFile(np);
      if (rd.ok) {
        try {
          doc = new WorkbookDoc(docId, np, JSON.parse(rd.content));
        } catch {
          doc = new WorkbookDoc(docId, np, null);
        }
      } else if (createIfMissing) {
        doc = new WorkbookDoc(docId, np, null);
        this.outerWriteFile(np, doc.serialize());
      } else {
        throw new Error('工作簿不存在: ' + np);
      }
    } else {
      doc = new WorkbookDoc(docId, `/Documents/workbook-${docId}.sheet`, null);
    }
    this.outer.workbooks[docId] = doc;
    if (!this.outer.openWorkbookIds.includes(docId)) this.outer.openWorkbookIds.push(docId);
    return doc;
  }

  saveWorkbook(docId, targetPath = null) {
    const doc = this.outer.workbooks[docId];
    if (!doc) return { ok: false, error: '工作簿未打开' };
    const np = targetPath ? normPath(targetPath) : doc.filePath;
    const res = this.outerWriteFile(np, doc.serialize());
    if (res.ok) {
      doc.filePath = np;
      doc.title = baseName(np);
      doc.dirty = false;
      this.pushNotification('工作簿已保存', `${doc.title} 已保存至 ${np}`, 'file');
    }
    return res;
  }

  closeWorkbook(docId) {
    const doc = this.outer.workbooks[docId];
    if (!doc) return;
    // Notify all active chart subscriptions that source workbook closed
    for (const sub of this.subscriptions.values()) {
      if (sub.docId === docId && sub.active) {
        sub.active = false;
        this.deliverToSystemOrBacklog(sub.targetSystemId, {
          type: 'app_msg',
          appId: 'chart_recv',
          windowId: sub.windowId,
          payload: { type: 'source_closed' },
        }, sub.subId);
      }
    }
    delete this.outer.workbooks[docId];
    this.outer.openWorkbookIds = this.outer.openWorkbookIds.filter((id) => id !== docId);
  }

  publishWorkbookUpdate(docId) {
    const doc = this.outer.workbooks[docId];
    if (!doc) return;
    for (const sub of this.subscriptions.values()) {
      if (sub.docId === docId && sub.active) {
        const snapshot = doc.extractRangeSnapshot(sub.range);
        const packet = {
          type: 'chart_data',
          subId: sub.subId,
          windowId: sub.windowId,
          version: doc.version,
          sourceTitle: doc.title,
          range: sub.range,
          dataset: deepCloneSafe(snapshot),
        };
        this.deliverToSystemOrBacklog(sub.targetSystemId, packet, sub.subId);
      }
    }
  }

  deliverToSystemOrBacklog(sysId, packet, subId) {
    const sys = this.systems.get(sysId);
    if (!sys || sys.status === 'stopped' || sys.status === 'error') return;
    if (this.isEffectivelyPaused(sysId)) {
      if (!this.subBacklog.has(subId)) this.subBacklog.set(subId, []);
      this.subBacklog.get(subId).push(packet);
    } else {
      sys.eventQueue.push(packet);
    }
  }

  flushBacklogForSystem(sysId) {
    const sys = this.systems.get(sysId);
    if (!sys || this.isEffectivelyPaused(sysId)) return;
    for (const [subId, queue] of this.subBacklog.entries()) {
      const sub = this.subscriptions.get(subId);
      if (sub && sub.targetSystemId === sysId && queue.length > 0) {
        while (queue.length > 0) {
          sys.eventQueue.push(queue.shift());
        }
      }
    }
  }

  subscribeChart(sysId, windowId, docId, range, labelCol, seriesCols) {
    // Cancel previous subscription for this window
    this.unsubscribeChart(sysId, windowId);
    const doc = this.outer.workbooks[docId];
    if (!doc) {
      const sys = this.systems.get(sysId);
      if (sys) {
        sys.eventQueue.push({
          type: 'app_msg',
          appId: 'chart_recv',
          windowId,
          payload: { type: 'source_closed' },
        });
      }
      return null;
    }
    const subId = 'sub-' + (this.nextSubNum++);
    const sub = {
      subId,
      targetSystemId: sysId,
      windowId,
      docId,
      range: range || 'A1:D4',
      labelCol: (labelCol || 'A').toUpperCase(),
      seriesCols: Array.isArray(seriesCols) && seriesCols.length ? seriesCols.map((c) => c.toUpperCase()) : ['D'],
      active: true,
    };
    this.subscriptions.set(subId, sub);
    // Initial full snapshot immediately
    const snapshot = doc.extractRangeSnapshot(sub.range);
    const packet = {
      type: 'chart_data',
      subId,
      windowId,
      version: doc.version,
      sourceTitle: doc.title,
      range: sub.range,
      dataset: deepCloneSafe(snapshot),
    };
    this.deliverToSystemOrBacklog(sysId, packet, subId);
    return sub;
  }

  unsubscribeChart(sysId, windowId) {
    for (const [subId, sub] of this.subscriptions.entries()) {
      if (sub.targetSystemId === sysId && sub.windowId === windowId) {
        this.subscriptions.delete(subId);
        this.subBacklog.delete(subId);
      }
    }
  }

  // ---- Cross-Layer Projections (2.15) ----
  getAncestors(sysId) {
    const out = [];
    let cur = this.systems.get(sysId);
    while (cur) {
      out.push(cur.parentId);
      if (cur.parentId === 'outer') break;
      cur = this.systems.get(cur.parentId);
    }
    return out; // immediate parent first -> 'outer' last
  }

  createProjection(sourceSystemId, sourceWindowId, sourceAppId, targetSystemId) {
    // One source window -> at most one projection window
    for (const p of this.projections.values()) {
      if (p.sourceSystemId === sourceSystemId && p.sourceWindowId === sourceWindowId) {
        if (p.targetSystemId === targetSystemId) {
          this.uiEvents.push({ type: 'focus_projection', proj: { ...p } });
          return p;
        }
        // Replace target
        this.removeProjection(p.projId, 'target_replaced');
        break;
      }
    }
    const projId = 'proj-' + (this.nextProjNum++);
    const targetWindowId = targetSystemId + '-proj-' + projId;
    const proj = {
      projId,
      targetSystemId,
      targetWindowId,
      sourceSystemId,
      sourceWindowId,
      sourceAppId,
      state: 'normal',
      title: `[投送 ${sourceSystemId}] ${sourceAppId === 'player' ? '三维场景播放器' : '图表工作台'}`,
    };
    this.projections.set(projId, proj);
    this.uiEvents.push({ type: 'open_projection', proj: { ...proj } });
    // Ask source window to refresh display immediately so projection starts full!
    this.sendAppMsg(sourceSystemId, sourceAppId === 'player' ? 'player_scene' : 'chart_render', sourceWindowId, { type: 'refresh' });
    return proj;
  }

  removeProjection(projId, reason = 'closed') {
    const p = this.projections.get(projId);
    if (!p) return;
    this.projections.delete(projId);
    this.uiEvents.push({ type: 'close_projection', proj: { ...p }, reason });
  }

  removeProjectionsForSourceSubtree(rootSysId) {
    const ids = new Set(this.collectSubtreeIds(rootSysId));
    for (const p of Array.from(this.projections.values())) {
      if (ids.has(p.sourceSystemId) || ids.has(p.targetSystemId)) {
        this.removeProjection(p.projId, 'subtree_stopped');
      }
    }
  }

  forwardProjectionInput(projId, appId, payload) {
    const proj = this.projections.get(projId);
    if (!proj) return { ok: false, error: '投送窗口已失效' };
    if (this.isEffectivelyPaused(proj.sourceSystemId)) {
      return { ok: false, error: '源系统或祖先已暂停，恢复后可操作' };
    }
    const sys = this.systems.get(proj.sourceSystemId);
    if (!sys || sys.status !== 'running') {
      return { ok: false, error: '源系统未运行' };
    }
    sys.eventQueue.push({
      type: 'projection_input',
      appId,
      windowId: proj.sourceWindowId,
      payload: deepCloneSafe(payload),
    });
    return { ok: true };
  }

  // ---- Subsystem Lifecycle & Kernel Creation ----
  buildInitialSubsystemFs(sysId) {
    const fsMap = {
      '/': { type: 'dir', mtime: 0 },
      '/system': { type: 'dir', mtime: 0 },
      '/apps': { type: 'dir', mtime: 0 },
      '/programs': { type: 'dir', mtime: 0 },
      '/Demo': { type: 'dir', mtime: 0 },
      '/Documents': { type: 'dir', mtime: 0 },
      '/Subsystems': { type: 'dir', mtime: 0 },
    };
    const put = (p, content) => {
      fsMap[p] = { type: 'file', content: String(content), mtime: 0 };
    };
    put('/system/kernel.sys', this.sysSources['kernel.sys']);
    put('/system/compiler.sys', this.sysSources['compiler.sys']);
    put('/system/wm.sys', this.sysSources['wm.sys']);

    put('/apps/files.sys', this.sysSources['files.sys']);
    put('/apps/player_timeline.sys', this.sysSources['player_timeline.sys']);
    put('/apps/player_scene.sys', this.sysSources['player_scene.sys']);
    put('/apps/player_fx.sys', this.sysSources['player_fx.sys']);
    put('/apps/chart_recv.sys', this.sysSources['chart_recv.sys']);
    put('/apps/chart_render.sys', this.sysSources['chart_render.sys']);

    put('/programs/flight_ctrl.sys', this.sysSources['flight_ctrl.sys']);
    put('/programs/flight_ctrl_naive.sys', this.sysSources['flight_ctrl_naive.sys']);
    put('/programs/sum_calc.sys', this.sysSources['sum_calc.sys']);
    put('/programs/msg_sender.sys', this.sysSources['msg_sender.sys']);
    put('/programs/msg_receiver.sys', this.sysSources['msg_receiver.sys']);
    put('/programs/busy_loop.sys', this.sysSources['busy_loop.sys']);
    put('/programs/hello_syscall.sys', this.sysSources['hello_syscall.sys']);

    put('/Demo/helicopter-24.scene', this.defaultHeliSceneJson);
    put('/Demo/minimal.scene', this.defaultMinimalSceneJson);
    put('/Documents/readme.txt', `欢迎来到子系统 ${sysId}！\n内核与全部应用均作为本系统/父系统中的 .sys 程序真实运行。\n`);
    return fsMap;
  }

  getParentFsFile(parentId, filePath) {
    if (parentId === 'outer') return this.outerReadFile(filePath);
    const parent = this.systems.get(parentId);
    if (!parent) return { ok: false, error: '父系统不存在' };
    const fsNodes = parent.kernelVM && parent.kernelVM.globals && parent.kernelVM.globals.fsNodes;
    if (!fsNodes || !fsNodes[filePath] || fsNodes[filePath].type !== 'file') {
      return { ok: false, error: '父系统内核源文件不存在: ' + filePath };
    }
    return { ok: true, content: fsNodes[filePath].content };
  }

  putParentFsFile(parentId, filePath, content) {
    if (parentId === 'outer') return this.outerWriteFile(filePath, content);
    const parent = this.systems.get(parentId);
    if (!parent) return { ok: false, error: '父系统不存在' };
    const fsNodes = parent.kernelVM && parent.kernelVM.globals && parent.kernelVM.globals.fsNodes;
    if (fsNodes) {
      const dir = parentDir(filePath);
      if (!fsNodes[dir]) fsNodes[dir] = { type: 'dir', mtime: parent.virtualTime || 0 };
      fsNodes[filePath] = { type: 'file', content: String(content), mtime: parent.virtualTime || 0 };
    }
    return { ok: true };
  }

  defaultBudgetForDepth(depth) {
    // Generous hierarchical defaults so L4 runs smoothly AND deeper layers strictly get smaller shares
    if (depth === 1) return { budget: 260000, mem: 64 * 1024 * 1024, storage: 32 * 1024 * 1024 };
    if (depth === 2) return { budget: 195000, mem: 48 * 1024 * 1024, storage: 24 * 1024 * 1024 };
    if (depth === 3) return { budget: 140000, mem: 36 * 1024 * 1024, storage: 18 * 1024 * 1024 };
    return { budget: 90000, mem: 24 * 1024 * 1024, storage: 12 * 1024 * 1024 };
  }

  createSubsystem(parentId = 'outer', opts = {}) {
    if (parentId !== 'outer' && !this.systems.has(parentId)) {
      throw new Error('父系统不存在: ' + parentId);
    }
    const depth = parentId === 'outer' ? 1 : (this.systems.get(parentId).depth + 1);
    const sysId = 'inner-' + (this.nextSysNum++);
    const name = opts.name || `子系统 ${sysId}`;
    const defaults = this.defaultBudgetForDepth(depth);
    const budgetGrant = opts.budgetGrant != null ? opts.budgetGrant : defaults.budget;
    const memQuota = opts.memQuota != null ? opts.memQuota : defaults.mem;
    const storageQuota = opts.storageQuota != null ? opts.storageQuota : defaults.storage;

    // Store this subsystem's kernel source file in its PARENT's filesystem!
    const kernelFilePath = `/Subsystems/${sysId}/kernel.sys`;
    this.putParentFsFile(parentId, kernelFilePath, this.sysSources['kernel.sys']);

    // Build subsystem's independent VFS
    const initialFs = opts.initialFs || this.buildInitialSubsystemFs(sysId);

    const sys = {
      id: sysId,
      parentId,
      depth,
      name,
      kernelFilePath,
      status: 'running', // running | paused | stopped | error
      kernelError: null,
      paused: false,
      virtualTime: 0,
      timeRate: 1.0,
      totalBudget: budgetGrant,
      memQuota,
      storageQuota,
      maxProcs: 48,
      memUsed: 0,
      storageUsed: 0,
      scheduler: 'round-robin',
      msgFifo: true,
      compilerTag: 'sys-compiler-v1',
      compilerGen: 0,
      activeCompilerBc: null, // populated when user self-compiles /system/compiler.sys
      codeCache: new Map(), // hash -> compiled bc
      kernelCode: null,
      kernelVM: null,
      vmPool: {}, // pid -> vmState
      vmCodeIds: {}, // pid -> codeHash
      childIds: [],
      eventQueue: [],
      sceneStore: {}, // windowId -> { scene, recording, recCache, scenePath, hash }
      displayState: {
        wm: null,
        apps: {},     // windowId -> files state
        charts: {},   // windowId -> chart2d state
        players: {},  // windowId -> scene3d state
        fx: {},       // windowId -> fx3d state
      },
      lastSummary: null,
      stats: { tickUsed: 0, kernelSelfOps: 0, userOps: 0, childOps: 0, remaining: budgetGrant, granted: budgetGrant },
      kernelSelfOpsAccum: 0,
      waitingTickEnd: false,
      bootInfo: {
        sysId, parentId, depth, name,
        virtualTime: 0, timeRate: 1.0, paused: false,
        totalBudget: budgetGrant, memQuota, storageQuota, maxProcs: 48,
        initialFs,
      },
      pendingGrant: { budgetGrant, memGrant: memQuota, storageGrant: storageQuota },
    };

    this.systems.set(sysId, sys);
    if (parentId === 'outer') {
      this.outer.childGrants[sysId] = { budgetGrant, memGrant: memQuota, storageGrant: storageQuota };
    } else {
      const parent = this.systems.get(parentId);
      parent.childIds.push(sysId);
      parent.eventQueue.push({
        type: 'child_register',
        childId: sysId,
        name,
        budgetGrant,
        memGrant: memQuota,
        storageGrant: storageQuota,
      });
    }

    this.bootKernelVM(sys);

    // Run 2 quick bootstrap ticks so wm.sys spawns and submits clean initial desktop immediately
    this.stepSingleTickInternal(sys, budgetGrant, 0, true);
    this.stepSingleTickInternal(sys, budgetGrant, 0, true);
    sys.bootInfo.initialFs = null; // Owned by kernelVM.globals.fsNodes now (halves snapshot size!)

    return sys;
  }

  bootKernelVM(sys) {
    const kRes = this.getParentFsFile(sys.parentId, sys.kernelFilePath);
    if (!kRes.ok) {
      sys.status = 'error';
      sys.kernelError = { message: kRes.error, line: 0, fn: 'boot' };
      return false;
    }
    try {
      const kBc = compileSysScript(kRes.content, sys.kernelFilePath);
      sys.kernelCode = kBc;
      sys.kernelVM = createVMState(sys.kernelFilePath, kBc, [], {
        memLimit: Math.max(8 * 1024 * 1024, sys.memQuota),
        seed: 0x240000 + this.nextSysNum * 131,
      });
      sys.vmPool = {};
      sys.vmCodeIds = {};
      sys.status = 'running';
      sys.kernelError = null;
      sys.waitingTickEnd = false;
      return true;
    } catch (err) {
      sys.status = 'error';
      sys.kernelError = { message: '内核编译错误: ' + err.message, line: 0, fn: 'compiler' };
      return false;
    }
  }

  restartSubsystem(sysId) {
    const sys = this.systems.get(sysId);
    if (!sys) return { ok: false, error: '子系统不存在' };

    // Preserve saved filesystem & child structure while reloading kernel source from parent!
    const savedFs = (sys.kernelVM && sys.kernelVM.globals && sys.kernelVM.globals.fsNodes)
      ? deepCloneSafe(sys.kernelVM.globals.fsNodes)
      : (sys.bootInfo.initialFs || this.buildInitialSubsystemFs(sysId));
    const savedChildren = [...sys.childIds];

    // Cancel projections originating from old windows of this subsystem
    for (const p of Array.from(this.projections.values())) {
      if (p.sourceSystemId === sysId) this.removeProjection(p.projId, 'source_restarted');
    }

    sys.bootInfo = {
      ...sys.bootInfo,
      initialFs: savedFs,
      virtualTime: 0,
      paused: false,
    };
    sys.paused = false;
    sys.virtualTime = 0;
    sys.eventQueue = [];
    sys.sceneStore = {};
    sys.activeCompilerBc = null;
    sys.codeCache = new Map();
    sys.displayState = { wm: null, apps: {}, charts: {}, players: {}, fx: {} };

    const ok = this.bootKernelVM(sys);
    if (!ok) return { ok: false, error: sys.kernelError.message };

    // Warm boot + re-register preserved child subsystems
    for (const cid of savedChildren) {
      const child = this.systems.get(cid);
      if (child) {
        sys.eventQueue.push({
          type: 'child_register',
          childId: cid,
          name: child.name,
          budgetGrant: child.pendingGrant.budgetGrant,
          memGrant: child.pendingGrant.memGrant,
          storageGrant: child.pendingGrant.storageGrant,
        });
      }
    }
    this.stepSingleTickInternal(sys, sys.totalBudget, 0, true);
    this.stepSingleTickInternal(sys, sys.totalBudget, 0, true);
    sys.bootInfo.initialFs = null;

    // Recursively restart direct children preserving saved files
    for (const cid of savedChildren) {
      this.restartSubsystem(cid);
    }
    return { ok: true };
  }

  collectSubtreeIds(rootId) {
    const out = [rootId];
    const sys = this.systems.get(rootId);
    if (!sys) return out;
    for (const cid of sys.childIds) {
      out.push(...this.collectSubtreeIds(cid));
    }
    return out;
  }

  stopSubsystem(sysId) {
    const sys = this.systems.get(sysId);
    if (!sys) return { ok: false, error: '子系统不存在' };
    this.removeProjectionsForSourceSubtree(sysId);

    const ids = this.collectSubtreeIds(sysId);
    for (const id of ids) {
      const s = this.systems.get(id);
      if (s) {
        s.status = 'stopped';
        s.vmPool = {};
        s.eventQueue = [];
        for (const [subId, sub] of Array.from(this.subscriptions.entries())) {
          if (sub.targetSystemId === id) {
            this.subscriptions.delete(subId);
            this.subBacklog.delete(subId);
          }
        }
      }
    }
    // Notify parent to unregister carrier
    if (sys.parentId === 'outer') {
      delete this.outer.childGrants[sysId];
    } else {
      const parent = this.systems.get(sys.parentId);
      if (parent) {
        parent.childIds = parent.childIds.filter((c) => c !== sysId);
        parent.eventQueue.push({ type: 'child_unregister', childId: sysId });
      }
    }
    for (const id of ids) {
      this.systems.delete(id);
    }
    this.uiEvents.push({ type: 'subtree_stopped', rootId: sysId, ids });
    return { ok: true };
  }

  isEffectivelyPaused(sysId) {
    let cur = this.systems.get(sysId);
    while (cur) {
      if (cur.paused) return true;
      if (cur.parentId === 'outer') return this.outer.paused;
      cur = this.systems.get(cur.parentId);
    }
    return false;
  }

  isAncestorPaused(sysId) {
    const sys = this.systems.get(sysId);
    if (!sys) return false;
    if (sys.parentId === 'outer') return this.outer.paused;
    return this.isEffectivelyPaused(sys.parentId);
  }

  pauseSubsystem(sysId) {
    const sys = this.systems.get(sysId);
    if (!sys) return;
    sys.paused = true;
    sys.eventQueue.push({ type: 'set_paused', paused: true });
  }

  resumeSubsystem(sysId) {
    const sys = this.systems.get(sysId);
    if (!sys) return;
    sys.paused = false;
    sys.eventQueue.push({ type: 'set_paused', paused: false });
    this.flushBacklogForSystem(sysId);
  }

  setSubsystemRate(sysId, rate) {
    const sys = this.systems.get(sysId);
    if (!sys) return;
    const clamped = Math.max(0.1, Math.min(8.0, Number(rate) || 1.0));
    sys.timeRate = clamped;
    sys.eventQueue.push({ type: 'set_rate', rate: clamped });
  }

  setSubsystemBudget(sysId, budget) {
    if (sysId === 'outer') {
      this.outer.totalBudget = Math.max(2000, Math.floor(Number(budget) || 240000));
      return;
    }
    const sys = this.systems.get(sysId);
    if (!sys) return;
    sys.totalBudget = Math.max(1000, Math.floor(Number(budget) || 50000));
    sys.eventQueue.push({ type: 'set_budget', totalBudget: sys.totalBudget });
  }

  setChildGrant(parentId, childId, grants) {
    const child = this.systems.get(childId);
    if (!child) return;
    const g = {
      budgetGrant: grants.budgetGrant != null ? Math.max(0, Math.floor(Number(grants.budgetGrant))) : child.pendingGrant.budgetGrant,
      memGrant: grants.memGrant != null ? Math.max(262144, Math.floor(Number(grants.memGrant))) : child.pendingGrant.memGrant,
      storageGrant: grants.storageGrant != null ? Math.max(65536, Math.floor(Number(grants.storageGrant))) : child.pendingGrant.storageGrant,
    };
    child.pendingGrant = g;
    if (parentId === 'outer') {
      this.outer.childGrants[childId] = g;
    } else {
      const parent = this.systems.get(parentId);
      if (parent) {
        parent.eventQueue.push({ type: 'child_grant', childId, ...g });
      }
    }
  }

  stepSubsystemOnce(sysId) {
    const sys = this.systems.get(sysId);
    if (!sys) return { ok: false, error: '子系统不存在' };
    if (sys.status !== 'running') return { ok: false, error: '子系统未处于运行状态' };
    if (this.isAncestorPaused(sysId)) return { ok: false, error: '父系统或祖先处于暂停状态，无法单步' };
    const parentBudget = sys.parentId === 'outer'
      ? Math.min(this.outer.totalBudget, sys.pendingGrant.budgetGrant)
      : Math.min(this.systems.get(sys.parentId).totalBudget, sys.pendingGrant.budgetGrant);
    this.stepSingleTickInternal(sys, parentBudget, TICK_MS, true);
    return { ok: true, virtualTime: sys.virtualTime };
  }

  // ---- Convenience Helpers to Message Subsystem Processes ----
  sendWmMsg(sysId, payload) {
    const sys = this.systems.get(sysId);
    if (!sys) return;
    sys.eventQueue.push({ type: 'app_msg', appId: 'wm', windowId: null, payload });
  }

  sendRawInput(sysId, raw) {
    const sys = this.systems.get(sysId);
    if (!sys) return;
    sys.eventQueue.push({ type: 'raw_input', ...raw });
  }

  sendAppMsg(sysId, appId, windowId, payload) {
    const sys = this.systems.get(sysId);
    if (!sys) return;
    sys.eventQueue.push({ type: 'app_msg', appId, windowId, payload });
  }

  spawnInSubsystem(sysId, programPath, name, args = [], opts = {}) {
    const sys = this.systems.get(sysId);
    if (!sys) return;
    sys.eventQueue.push({ type: 'spawn', program: programPath, name, args, opts });
  }

  // ---- Direct VFS Read/Write helper for Editor/File Manager UI viewing kernel.fsNodes ----
  readSysFile(sysId, filePath) {
    if (sysId === 'outer') return this.outerReadFile(filePath);
    const sys = this.systems.get(sysId);
    if (!sys || !sys.kernelVM || !sys.kernelVM.globals) return { ok: false, error: '子系统不可用' };
    const fsNodes = sys.kernelVM.globals.fsNodes;
    const np = normPath(filePath);
    const nd = fsNodes && fsNodes[np];
    if (!nd || nd.type !== 'file') return { ok: false, error: '文件不存在: ' + np };
    return { ok: true, content: nd.content, path: np };
  }

  writeSysFile(sysId, filePath, content) {
    if (sysId === 'outer') return this.outerWriteFile(filePath, content);
    const sys = this.systems.get(sysId);
    if (!sys) return { ok: false, error: '子系统不可用' };
    const np = normPath(filePath);
    const str = String(content ?? '');
    const fsNodes = sys.kernelVM.globals.fsNodes;
    const oldSize = fsNodes && fsNodes[np] && fsNodes[np].type === 'file' ? fsNodes[np].content.length : 0;
    const delta = str.length - oldSize;
    if ((sys.storageUsed || 0) + delta > sys.storageQuota) {
      return { ok: false, error: `目标系统存储配额不足 (${(sys.storageUsed || 0) + delta} / ${sys.storageQuota} 字节)` };
    }
    sys.eventQueue.push({ type: 'fs_put', path: np, content: str });
    // Also mirror immediately into live fsNodes only if paused so editor save works immediately?
    // Wait: respect paused semantics! If running, next tick handles fs_put via kernel.sys.
    // For direct parent editing child's kernel.sys while child is paused, parent IS running!
    return { ok: true, path: np, size: str.length };
  }

  listSysDir(sysId, dirPath) {
    if (sysId === 'outer') return this.outerList(dirPath);
    const sys = this.systems.get(sysId);
    if (!sys || !sys.kernelVM || !sys.kernelVM.globals) return { ok: false, error: '子系统不可用' };
    const fsNodes = sys.kernelVM.globals.fsNodes;
    const np = normPath(dirPath);
    if (!fsNodes[np] || fsNodes[np].type !== 'dir') return { ok: false, error: '目录不存在' };
    const prefix = np === '/' ? '/' : np + '/';
    const entries = [];
    for (const k of Object.keys(fsNodes)) {
      if (k !== np && k.startsWith(prefix)) {
        const rest = k.slice(prefix.length);
        if (!rest.includes('/')) {
          const nd = fsNodes[k];
          entries.push({ name: rest, path: k, type: nd.type, size: nd.type === 'file' && nd.content ? nd.content.length : 0, mtime: nd.mtime || 0 });
        }
      }
    }
    return { ok: true, entries };
  }

  // ---- Cross-Layer File Copy (2.11 drag-and-drop) ----
  crossLayerCopyFile(srcSysId, srcPath, dstSysId, dstDir, overwrite = false) {
    const rd = this.readSysFile(srcSysId, srcPath);
    if (!rd.ok) return rd;
    const fname = baseName(srcPath);
    const dstPath = normPath((dstDir === '/' ? '/' : dstDir + '/') + fname);
    const existsCheck = this.readSysFile(dstSysId, dstPath);
    if (existsCheck.ok && !overwrite) {
      return { ok: false, conflict: true, dstPath, message: `目标已存在同名文件: ${dstPath}` };
    }
    const wr = this.writeSysFile(dstSysId, dstPath, rd.content);
    if (wr.ok) {
      this.pushNotification('跨层文件复制成功', `${srcSysId}:${fname} → ${dstSysId}:${dstPath}`, 'file');
    }
    return { ...wr, dstPath };
  }

  // ---- Recursive Host Trampoline Tick Execution ----
  tick(dtMs = TICK_MS) {
    this.nextTickSeq++;
    // Update outer widgets countdown & stopwatch on real wall clock (outer belongs to host)
    const w = this.outer.widgets;
    if (w.timerRunning) {
      w.timerRemain = Math.max(0, w.timerRemain - dtMs / 1000);
      if (w.timerRemain <= 0) {
        w.timerRunning = false;
        w.timerRemain = 0;
        this.pushNotification('倒计时结束', `设定的 ${w.timerSeconds} 秒倒计时已到时！`, 'timer');
      }
    }
    if (w.stopwatchRunning) {
      w.stopwatchMs += dtMs;
    }

    if (this.outer.paused) return;

    // Schedule outer's direct children fairly within outer.totalBudget
    const directChildren = Array.from(this.systems.values()).filter((s) => s.parentId === 'outer' && s.status === 'running');
    let remaining = this.outer.totalBudget;
    let totalChildOps = 0;

    for (const child of directChildren) {
      if (remaining <= 0) break;
      const grant = Math.min(remaining, child.pendingGrant.budgetGrant);
      const res = this.stepSingleTickInternal(child, grant, dtMs, false);
      remaining -= res.opsUsed;
      totalChildOps += res.opsUsed;
    }

    this.outer.lastStats = {
      tickUsed: totalChildOps,
      kernelSelfOps: 0,
      userOps: 0,
      childOps: totalChildOps,
      remaining: Math.max(0, remaining),
      granted: this.outer.totalBudget,
    };
  }

  // Executes one logical tick of `sys.kernelVM` within `budgetLimit` ops
  stepSingleTickInternal(sys, budgetLimit, dtVirtualMs, forceStep) {
    if (!sys || sys.status !== 'running' || !sys.kernelVM || !sys.kernelCode) {
      return { opsUsed: 0, childStatus: sys ? sys.status : 'stopped', idle: true };
    }
    if (!forceStep && sys.paused) {
      return { opsUsed: 0, childStatus: 'paused', idle: true };
    }

    // Flush backlog if resuming
    if (!forceStep && !this.isEffectivelyPaused(sys.id)) {
      this.flushBacklogForSystem(sys.id);
    }

    let budgetLeft = Math.max(0, Math.floor(budgetLimit));
    let totalOps = 0;
    let kernelSelfOps = 0;
    let userOps = 0;
    let childOps = 0;
    const maxSyscallTurns = 320;
    let turns = 0;

    while (budgetLeft > 0 && turns < maxSyscallTurns) {
      turns++;
      const step = vmStep(sys.kernelVM, sys.kernelCode, Math.min(budgetLeft, 12000));
      kernelSelfOps += step.opsUsed;
      totalOps += step.opsUsed;
      budgetLeft -= step.opsUsed;

      if (step.event === 'budget') {
        continue;
      }
      if (step.event === 'error') {
        sys.status = 'error';
        sys.kernelError = step.error;
        this.pushNotification(`内核错误 (${sys.id})`, step.error ? step.error.message : '未知错误', 'error');
        return { opsUsed: totalOps, childStatus: 'error', error: step.error };
      }
      if (step.event === 'exited') {
        sys.status = 'stopped';
        return { opsUsed: totalOps, childStatus: 'stopped', idle: true };
      }
      if (step.event === 'syscall') {
        const res = this.handleKernelSyscall(sys, step.name, step.args || [], budgetLeft, dtVirtualMs, forceStep);
        if (res.extraOps) {
          totalOps += res.extraOps;
          budgetLeft = Math.max(0, budgetLeft - res.extraOps);
          if (res.chargeKind === 'child') childOps += res.extraOps;
          else userOps += res.extraOps;
        }
        sys.kernelVM.syscallResult = res.reply;
        sys.kernelVM.syscallResultPending = true;
        if (res.endTick) {
          break;
        }
      }
    }

    sys.kernelSelfOpsAccum = kernelSelfOps;
    sys.stats = {
      tickUsed: totalOps,
      kernelSelfOps,
      userOps,
      childOps,
      remaining: Math.max(0, budgetLeft),
      granted: Math.floor(budgetLimit),
    };
    return { opsUsed: totalOps, childStatus: sys.status, idle: false };
  }

  compileWithSystemCompiler(sys, progPath, source) {
    const hash = hashSource(source) + ':g' + (sys.compilerGen || 0);
    if (sys.codeCache.has(hash)) return { ok: true, code: sys.codeCache.get(hash), hash };

    // If user self-compiled a custom compiler.sys, ACTUALLY run it inside VM to compile new programs!
    if (sys.activeCompilerBc && progPath !== '/system/compiler.sys') {
      const cvm = createVMState('compile-job', sys.activeCompilerBc, [], { memLimit: 32 * 1024 * 1024 });
      let guard = 0;
      let ev;
      while (guard++ < 240) {
        ev = vmStep(cvm, sys.activeCompilerBc, 200000);
        if (ev.event === 'syscall' && ev.name === 'get_args') {
          cvm.syscallResult = [{ source, name: progPath }];
          cvm.syscallResultPending = true;
          continue;
        }
        if (ev.event === 'budget') continue;
        break;
      }
      if (ev.event !== 'exited' || !ev.exitValue || ev.exitValue.format !== 'sysbc-v1') {
        return { ok: false, error: '自定义编译器编译失败: ' + (ev.error ? ev.error.message : '无效输出') };
      }
      sys.codeCache.set(hash, ev.exitValue);
      return { ok: true, code: ev.exitValue, hash };
    }

    try {
      const code = this.getBootCompiled(source, progPath);
      sys.codeCache.set(hash, code);
      return { ok: true, code, hash };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  handleKernelSyscall(sys, name, args, budgetLeft, dtVirtualMs, forceStep) {
    switch (name) {
      case 'host_boot_info':
        return { reply: deepCloneSafe(sys.bootInfo) };

      case 'host_tick_begin': {
        const hostEvents = sys.eventQueue.splice(0, sys.eventQueue.length);
        return {
          reply: {
            dtVirtualMs: forceStep && dtVirtualMs === 0 ? 0 : dtVirtualMs,
            tickBudget: Math.min(sys.totalBudget, budgetLeft),
            parentPaused: false,
            forceStep: Boolean(forceStep),
            parentOverrideRun: false,
            hostEvents,
          },
        };
      }

      case 'host_tick_end': {
        const summary = args[0] || {};
        sys.virtualTime = summary.virtualTime != null ? summary.virtualTime : sys.virtualTime;
        sys.timeRate = summary.timeRate != null ? summary.timeRate : sys.timeRate;
        sys.paused = summary.paused != null ? summary.paused : sys.paused;
        sys.totalBudget = summary.totalBudget != null ? summary.totalBudget : sys.totalBudget;
        sys.memQuota = summary.memQuota != null ? summary.memQuota : sys.memQuota;
        sys.storageQuota = summary.storageQuota != null ? summary.storageQuota : sys.storageQuota;
        sys.maxProcs = summary.maxProcs != null ? summary.maxProcs : sys.maxProcs;
        sys.memUsed = summary.memUsed != null ? summary.memUsed : 0;
        sys.storageUsed = summary.storageUsed != null ? summary.storageUsed : 0;
        sys.scheduler = summary.scheduler || sys.scheduler;
        sys.msgFifo = summary.msgFifo != null ? summary.msgFifo : sys.msgFifo;
        sys.compilerTag = summary.compilerTag || sys.compilerTag;
        sys.lastSummary = summary;
        return { reply: true, endTick: true };
      }

      case 'host_vm_create': {
        const [pid, progPath, source, progArgs, memLimit] = args;
        const cRes = this.compileWithSystemCompiler(sys, progPath, String(source || ''));
        if (!cRes.ok) return { reply: { ok: false, error: cRes.error } };
        const vm = createVMState(cRes.hash, cRes.code, [], {
          memLimit: memLimit || Math.floor(sys.memQuota * 0.45),
          seed: (hashSource(sys.id + ':' + pid).split('-')[0] ? parseInt(hashSource(sys.id + ':' + pid).split('-')[0], 16) : 12345),
        });
        sys.vmPool[pid] = vm;
        sys.vmCodeIds[pid] = cRes.hash;
        return { reply: { ok: true, memBytes: vm.memBytes } };
      }

      case 'host_exec_vm': {
        const [pid, slice] = args;
        const vm = sys.vmPool[pid];
        const codeId = sys.vmCodeIds[pid];
        const code = sys.codeCache.get(codeId);
        if (!vm || !code) {
          return { reply: { event: 'error', opsUsed: 0, error: { message: 'VM 或字节码不存在' } } };
        }
        const safeSlice = Math.max(0, Math.min(slice | 0, budgetLeft));
        const res = vmStep(vm, code, safeSlice);
        return {
          reply: {
            event: res.event,
            opsUsed: res.opsUsed,
            name: res.name,
            args: res.args,
            error: res.error,
            exitValue: res.exitValue,
            memBytes: vm.memBytes,
          },
          extraOps: res.opsUsed,
          chargeKind: 'user',
        };
      }

      case 'host_vm_reply': {
        const [pid, value] = args;
        const vm = sys.vmPool[pid];
        if (vm) {
          vm.syscallResult = value;
          vm.syscallResultPending = true;
        }
        return { reply: true };
      }

      case 'host_vm_drop': {
        const [pid] = args;
        delete sys.vmPool[pid];
        delete sys.vmCodeIds[pid];
        return { reply: true };
      }

      case 'host_child_step': {
        const [childId, slice, dtMs, pForce] = args;
        const child = this.systems.get(childId);
        if (!child || child.status !== 'running') {
          return { reply: { opsUsed: 0, childStatus: child ? child.status : 'stopped', idle: true, error: child ? child.kernelError : null } };
        }
        if (child.paused && !pForce) {
          return { reply: { opsUsed: 0, childStatus: 'paused', idle: true } };
        }
        const cSlice = Math.min(slice | 0, budgetLeft);
        const res = this.stepSingleTickInternal(child, cSlice, dtMs, Boolean(pForce));
        return {
          reply: res,
          extraOps: res.opsUsed,
          chargeKind: 'child',
        };
      }

      case 'host_child_stop': {
        const [childId] = args;
        if (this.systems.has(childId)) {
          this.stopSubsystem(childId);
        }
        return { reply: true };
      }

      case 'host_child_grant': {
        const [childId, g] = args;
        const child = this.systems.get(childId);
        if (child && g) {
          if (g.budgetGrant != null) child.pendingGrant.budgetGrant = g.budgetGrant;
          if (g.memGrant != null) child.pendingGrant.memGrant = g.memGrant;
          if (g.storageGrant != null) child.pendingGrant.storageGrant = g.storageGrant;
        }
        return { reply: true };
      }

      case 'host_compile_self': {
        const [source, srcPath] = args;
        try {
          // Run existing active compiler (or bootstrap compiler) to compile the modified compiler.sys!
          const active = sys.activeCompilerBc || this.getBootCompiled(this.sysSources['compiler.sys'], '/system/compiler.sys');
          const cvm = createVMState('self-compile', active, [], { memLimit: 32 * 1024 * 1024 });
          let guard = 0;
          let ev;
          while (guard++ < 220) {
            ev = vmStep(cvm, active, 250000);
            if (ev.event === 'syscall' && ev.name === 'get_args') {
              cvm.syscallResult = [{ source, name: srcPath || '/system/compiler.sys' }];
              cvm.syscallResultPending = true;
              continue;
            }
            if (ev.event === 'budget') continue;
            break;
          }
          if (ev.event !== 'exited' || !ev.exitValue || ev.exitValue.format !== 'sysbc-v1') {
            return { reply: { ok: false, error: '自编译失败: ' + (ev.error ? ev.error.message : '编译器未返回有效字节码') } };
          }
          sys.activeCompilerBc = ev.exitValue;
          sys.compilerGen = (sys.compilerGen || 0) + 1;
          // Run a tiny probe through the NEW active compiler to obtain its actual emitted compilerTag!
          let newTag = ev.exitValue.compilerTag || 'self-compiled';
          try {
            const pvm = createVMState('probe', sys.activeCompilerBc, [], { memLimit: 8 * 1024 * 1024 });
            let pev;
            for (let pg = 0; pg < 20; pg++) {
              pev = vmStep(pvm, sys.activeCompilerBc, 100000);
              if (pev.event === 'syscall' && pev.name === 'get_args') {
                pvm.syscallResult = [{ source: 'let _p = 1;', name: '<probe>' }];
                pvm.syscallResultPending = true;
                continue;
              }
              if (pev.event === 'budget') continue;
              break;
            }
            if (pev && pev.event === 'exited' && pev.exitValue && pev.exitValue.compilerTag) {
              newTag = pev.exitValue.compilerTag;
            }
          } catch {}
          sys.compilerTag = newTag;
          // Keep existing codeCache entries so already-running processes (wm.sys, etc.) keep executing uninterrupted!
          return { reply: { ok: true, compilerTag: sys.compilerTag, compilerGen: sys.compilerGen, funcs: ev.exitValue.funcs.length, ops: cvm.workDone } };
        } catch (err) {
          return { reply: { ok: false, error: err.message } };
        }
      }

      case 'host_display': {
        const [kind, payload] = args;
        const copy = deepCloneSafe(payload);
        if (kind === 'wm') {
          sys.displayState.wm = copy;
        } else if (kind === 'app' && copy && copy.windowId) {
          sys.displayState.apps[copy.windowId] = copy;
        } else if (kind === 'chart2d' && copy && copy.windowId) {
          sys.displayState.charts[copy.windowId] = copy;
        } else if (kind === 'scene3d' && copy && copy.windowId) {
          sys.displayState.players[copy.windowId] = copy;
        } else if (kind === 'fx3d' && copy && copy.windowId) {
          sys.displayState.fx[copy.windowId] = copy;
        }
        return { reply: true };
      }

      case 'host_flight_step': {
        const req = args[0] || {};
        const wid = req.windowId;
        if (req.action === 'register_scene') {
          try {
            const scene = JSON.parse(req.sceneJson);
            const rec = req.recJson ? JSON.parse(req.recJson) : scene.defaultRecording;
            // Charge memory quota proportionally to scene size
            const sceneBytes = estimateBytes(scene);
            let curDevBytes = 0;
            for (const [k, v] of Object.entries(sys.sceneStore)) {
              if (k !== wid) curDevBytes += (v.bytes || 0);
            }
            if ((sys.memUsed || 0) + curDevBytes + sceneBytes > sys.memQuota) {
              return { reply: { error: `场景载入失败：内存配额不足 (${sceneBytes} 字节)` } };
            }
            sys.sceneStore[wid] = {
              scenePath: req.scenePath,
              scene,
              sceneJson: req.sceneJson,
              recording: rec,
              recCache: new Map(),
              bytes: sceneBytes,
              hash: hashSource(req.sceneJson),
            };
            return { reply: { ok: true, bytes: sceneBytes } };
          } catch (err) {
            return { reply: { error: '场景解析失败: ' + err.message } };
          }
        }
        const entry = sys.sceneStore[wid];
        if (!entry) return { reply: { error: '场景未加载' } };
        if (req.action === 'sample') {
          if (entry.scene.meta && entry.scene.meta.kind === 'generic') {
            // Minimal generic scene evaluation
            return {
              reply: {
                state: { t: req.time, pos: { x: 0, y: 1.5, z: 0 }, vel: { x: 0, y: 0, z: 0 }, att: { pitch: 0, roll: 0, yaw: 0 }, rotorRPM: 0, damage: {}, tailHealth: 1, crashed: false, landed: true },
                frame: { t: req.time, kind: 'generic' },
              },
            };
          }
          if (!entry.recording) {
            const st = createInitialFlightState(entry.scene);
            return { reply: { state: st, frame: stateToFramePacket(st, entry.scene) } };
          }
          const out = sampleRecording(entry.scene, entry.recording, req.time || 0, entry.recCache);
          return { reply: out };
        }
        if (req.action === 'begin_rehearsal') {
          if (entry.scene.meta && entry.scene.meta.kind === 'generic') {
            return { reply: { error: '当前通用场景不含飞行载具，请打开 helicopter-24.scene 进入排演' } };
          }
          let st;
          if (req.state && req.state.pos) {
            st = cloneState(req.state);
          } else if (entry.recording) {
            st = sampleRecording(entry.scene, entry.recording, req.fromTime || 0, entry.recCache).state;
          } else {
            st = createInitialFlightState(entry.scene);
          }
          return { reply: { state: st, initialState: cloneState(st), control: st.lastControl } };
        }
        if (req.action === 'step_rehearsal') {
          const next = stepFlightPhysics(entry.scene, req.state || createInitialFlightState(entry.scene), req.control, req.wind, req.dtSec || 0.04, Boolean(req.faultActive));
          return { reply: { state: next, frame: stateToFramePacket(next, entry.scene) } };
        }
        return { reply: { ok: false } };
      }

      case 'host_outbox': {
        const pkt = args[0];
        if (!pkt) return { reply: true };
        if (pkt.type === 'chart_subscribe') {
          this.subscribeChart(sys.id, pkt.windowId, pkt.docId, pkt.range, pkt.labelCol, pkt.seriesCols);
        } else if (pkt.type === 'chart_unsubscribe') {
          this.unsubscribeChart(sys.id, pkt.windowId);
        } else if (pkt.type === 'wm_event' && pkt.action === 'closed') {
          // Close projections & chart subscriptions owned by closed source window!
          this.unsubscribeChart(sys.id, pkt.winId);
          for (const p of Array.from(this.projections.values())) {
            if (p.sourceSystemId === sys.id && p.sourceWindowId === pkt.winId) {
              this.removeProjection(p.projId, 'source_closed');
            }
          }
          delete sys.sceneStore[pkt.winId];
          delete sys.displayState.apps[pkt.winId];
          delete sys.displayState.charts[pkt.winId];
          delete sys.displayState.players[pkt.winId];
          delete sys.displayState.fx[pkt.winId];
        } else if (pkt.type === 'wm_msg') {
          this.sendWmMsg(sys.id, pkt.payload);
        }
        return { reply: true };
      }

      case 'host_noop_del': {
        const [obj, key] = args;
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          delete obj[key];
        }
        return { reply: true };
      }

      default:
        return { reply: null };
    }
  }

  // ---- Subtree Snapshot, Restore & Fork (2.12) ----
  serializeSubtreeNode(sysId) {
    const sys = this.systems.get(sysId);
    if (!sys) throw new Error('子系统不存在: ' + sysId);
    const serializedSceneStore = {};
    for (const [wid, entry] of Object.entries(sys.sceneStore)) {
      serializedSceneStore[wid] = {
        scenePath: entry.scenePath,
        sceneJson: entry.sceneJson,
        recording: entry.recording,
        bytes: entry.bytes,
        hash: entry.hash,
      };
    }
    const children = sys.childIds.map((cid) => this.serializeSubtreeNode(cid));
    return {
      id: sys.id,
      name: sys.name,
      depth: sys.depth,
      status: sys.status,
      paused: sys.paused,
      virtualTime: sys.virtualTime,
      timeRate: sys.timeRate,
      totalBudget: sys.totalBudget,
      memQuota: sys.memQuota,
      storageQuota: sys.storageQuota,
      maxProcs: sys.maxProcs,
      pendingGrant: { ...sys.pendingGrant },
      compilerTag: sys.compilerTag,
      compilerGen: sys.compilerGen || 0,
      kernelError: sys.kernelError,
      kernelCode: sys.kernelCode,
      activeCompilerBc: sys.activeCompilerBc,
      codeCacheEntries: Array.from(sys.codeCache.entries()),
      kernelVM: sys.kernelVM,
      vmPool: sys.vmPool,
      vmCodeIds: sys.vmCodeIds,
      eventQueue: sys.eventQueue,
      displayState: sys.displayState,
      sceneStore: serializedSceneStore,
      lastSummary: sys.lastSummary,
      stats: sys.stats,
      bootInfo: sys.bootInfo,
      children,
      // Save internal projections strictly inside this subtree
      internalProjections: Array.from(this.projections.values()).filter(
        (p) => this.isInSubtree(p.sourceSystemId, sysId) && this.isInSubtree(p.targetSystemId, sysId)
      ),
    };
  }

  isInSubtree(candidateId, rootId) {
    let cur = this.systems.get(candidateId);
    while (cur) {
      if (cur.id === rootId) return true;
      if (cur.parentId === 'outer') return false;
      cur = this.systems.get(cur.parentId);
    }
    return false;
  }

  createSnapshot(sysId, saveToParentPath = null) {
    const sys = this.systems.get(sysId);
    if (!sys) return { ok: false, error: '子系统不存在' };
    const snapObj = {
      format: 'nestedos-snap-v1',
      createdAt: Date.now(),
      rootId: sysId,
      rootParentId: sys.parentId,
      tree: this.serializeSubtreeNode(sysId),
    };
    const encoded = JSON.stringify(serializeGraph(snapObj));
    const snapPath = saveToParentPath || `/Documents/${sysId}-${Math.floor(sys.virtualTime)}.snap`;
    const wr = this.writeSysFile(sys.parentId, snapPath, encoded);
    if (!wr.ok) return wr;
    this.pushNotification('快照已保存', `${sysId} 子树快照已写入 ${sys.parentId}:${snapPath}`, 'system');
    return { ok: true, path: snapPath, size: encoded.length, data: encoded };
  }

  materializeSubtree(node, parentId, idRemap, isFork) {
    const oldId = node.id;
    const newId = isFork ? ('inner-' + (this.nextSysNum++)) : oldId;
    idRemap.set(oldId, newId);

    const depth = parentId === 'outer' ? 1 : (this.systems.get(parentId).depth + 1);
    const sceneStore = {};
    for (const [wid, ent] of Object.entries(node.sceneStore || {})) {
      const scene = JSON.parse(ent.sceneJson);
      sceneStore[wid] = {
        scenePath: ent.scenePath,
        scene,
        sceneJson: ent.sceneJson,
        recording: ent.recording,
        recCache: new Map(),
        bytes: ent.bytes,
        hash: ent.hash,
      };
    }

    const kernelVM = deepCloneSafe(node.kernelVM);
    if (isFork && kernelVM && kernelVM.globals) {
      kernelVM.globals.SYS_ID = newId;
      kernelVM.globals.PARENT_ID = parentId;
      kernelVM.globals.DEPTH = depth;
    }

    const displayState = deepCloneSafe(node.displayState);
    if (isFork && displayState && displayState.wm) {
      displayState.wm.sysId = newId;
      displayState.wm.depth = depth;
    }

    const sys = {
      id: newId,
      parentId,
      depth,
      name: isFork ? `${node.name} (分叉)` : node.name,
      kernelFilePath: `/Subsystems/${newId}/kernel.sys`,
      status: node.status === 'error' ? 'error' : 'running',
      kernelError: node.status === 'error' ? deepCloneSafe(node.kernelError) : null,
      paused: Boolean(node.paused),
      virtualTime: node.virtualTime,
      timeRate: node.timeRate,
      totalBudget: node.totalBudget,
      memQuota: node.memQuota,
      storageQuota: node.storageQuota,
      maxProcs: node.maxProcs,
      memUsed: 0,
      storageUsed: 0,
      scheduler: node.lastSummary ? node.lastSummary.scheduler : 'round-robin',
      msgFifo: node.lastSummary ? node.lastSummary.msgFifo : true,
      compilerTag: node.compilerTag || 'sys-compiler-v1',
      compilerGen: node.compilerGen || 0,
      activeCompilerBc: node.activeCompilerBc || null,
      codeCache: new Map(node.codeCacheEntries || []),
      kernelCode: node.kernelCode,
      kernelVM,
      vmPool: deepCloneSafe(node.vmPool || {}),
      vmCodeIds: deepCloneSafe(node.vmCodeIds || {}),
      childIds: [],
      eventQueue: deepCloneSafe(node.eventQueue || []),
      sceneStore,
      displayState,
      lastSummary: deepCloneSafe(node.lastSummary),
      stats: deepCloneSafe(node.stats),
      kernelSelfOpsAccum: 0,
      waitingTickEnd: false,
      bootInfo: deepCloneSafe(node.bootInfo),
      pendingGrant: { ...node.pendingGrant },
    };

    // Ensure kernel source exists in parent VFS when restoring after restart or missing entry
    if (isFork) {
      const kRes = this.getParentFsFile(parentId, `/Subsystems/${oldId}/kernel.sys`);
      this.putParentFsFile(parentId, sys.kernelFilePath, kRes.ok ? kRes.content : this.sysSources['kernel.sys']);
    } else {
      const curK = this.getParentFsFile(parentId, sys.kernelFilePath);
      if (!curK.ok) {
        this.putParentFsFile(parentId, sys.kernelFilePath, this.sysSources['kernel.sys']);
      }
    }

    // Mark restored live charts as "reconnected_pending" (2.12 & 2.16)
    for (const [wid, ch] of Object.entries(sys.displayState.charts || {})) {
      if (ch && ch.connectionState === 'connected') {
        ch.connectionState = 'reconnected_pending';
        sys.eventQueue.push({
          type: 'app_msg',
          appId: 'chart_recv',
          windowId: wid,
          payload: { type: 'restored_snapshot' },
        });
      }
    }

    this.systems.set(newId, sys);

    // Recurse children
    const remappedChildMap = {};
    for (const childNode of node.children || []) {
      const childSys = this.materializeSubtree(childNode, newId, idRemap, isFork);
      sys.childIds.push(childSys.id);
      if (isFork && kernelVM && kernelVM.globals && kernelVM.globals.childSystems) {
        const oldEntry = kernelVM.globals.childSystems[childNode.id];
        if (oldEntry) {
          remappedChildMap[childSys.id] = { ...oldEntry, id: childSys.id };
        }
      }
    }
    if (isFork && kernelVM && kernelVM.globals && kernelVM.globals.childSystems) {
      kernelVM.globals.childSystems = remappedChildMap;
      if (kernelVM.globals.procs) {
        for (const p of Object.values(kernelVM.globals.procs)) {
          if (p && p.kind === 'child' && p.childId && idRemap.has(p.childId)) {
            p.childId = idRemap.get(p.childId);
          }
        }
      }
    }

    return sys;
  }

  restoreSnapshot(targetSysId, snapshotDataStr) {
    let snap;
    try {
      snap = deserializeGraph(JSON.parse(snapshotDataStr));
      if (!snap || snap.format !== 'nestedos-snap-v1') throw new Error('快照格式不兼容');
    } catch (err) {
      return { ok: false, error: '快照解析失败: ' + err.message };
    }
    const existing = this.systems.get(targetSysId);
    const parentId = existing ? existing.parentId : (snap.rootParentId === 'outer' || this.systems.has(snap.rootParentId) ? snap.rootParentId : 'outer');

    // Keep outside projections alive where target window still exists!
    const outsideProjs = [];
    if (existing) {
      const oldIds = new Set(this.collectSubtreeIds(targetSysId));
      for (const p of this.projections.values()) {
        if (oldIds.has(p.sourceSystemId) && !oldIds.has(p.targetSystemId)) {
          outsideProjs.push({ ...p });
        }
      }
      // Clear old subscriptions & internal state without killing outside projection frames yet
      for (const id of oldIds) {
        for (const [subId, sub] of Array.from(this.subscriptions.entries())) {
          if (sub.targetSystemId === id) {
            this.subscriptions.delete(subId);
            this.subBacklog.delete(subId);
          }
        }
        this.systems.delete(id);
      }
    }

    const idRemap = new Map();
    const restoredNode = deepCloneSafe(snap.tree);
    restoredNode.id = targetSysId;
    const restored = this.materializeSubtree(restoredNode, parentId, idRemap, false);

    // Advance nextSysNum past any restored inner-N ids so future creates never collide!
    for (const rid of idRemap.values()) {
      const m = /^inner-(\d+)$/.exec(rid);
      if (m) this.nextSysNum = Math.max(this.nextSysNum, parseInt(m[1], 10) + 1);
    }
    // Register back into parent if target didn't exist before restore (e.g. after full restart)
    if (!existing) {
      if (parentId === 'outer') {
        this.outer.childGrants[restored.id] = { ...restored.pendingGrant };
      } else {
        const parent = this.systems.get(parentId);
        if (parent) {
          if (!parent.childIds.includes(restored.id)) parent.childIds.push(restored.id);
          parent.eventQueue.push({
            type: 'child_register',
            childId: restored.id,
            name: restored.name,
            ...restored.pendingGrant,
          });
        }
      }
    }

    // Restore internal projections captured inside the snapshot subtree (2.12.2)
    for (const ip of (snap.tree.internalProjections || [])) {
      const src = idRemap.get(ip.sourceSystemId) || ip.sourceSystemId;
      const dst = idRemap.get(ip.targetSystemId) || ip.targetSystemId;
      if (this.systems.has(src) && this.systems.has(dst)) {
        const pm = /^proj-(\d+)$/.exec(ip.projId);
        if (pm) this.nextProjNum = Math.max(this.nextProjNum, parseInt(pm[1], 10) + 1);
        this.projections.set(ip.projId, { ...deepCloneSafe(ip), sourceSystemId: src, targetSystemId: dst });
      }
    }

    // Re-attach outside projections whose source window still exists in restored snapshot; close stale ones!
    for (const op of outsideProjs) {
      const src = this.systems.get(op.sourceSystemId);
      const stillOpen = src && src.displayState.wm && src.displayState.wm.windows.some((w) => w.id === op.sourceWindowId && w.appId === op.sourceAppId);
      if (!stillOpen) {
        this.removeProjection(op.projId, 'snapshot_restored');
      }
    }

    this.pushNotification('快照已恢复', `已从快照恢复 ${targetSysId}（虚拟时间 ${(restored.virtualTime / 1000).toFixed(2)}s）`, 'system');
    return { ok: true, sysId: restored.id };
  }

  forkFromSnapshot(parentId, snapshotDataStr) {
    let snap;
    try {
      snap = deserializeGraph(JSON.parse(snapshotDataStr));
      if (!snap || snap.format !== 'nestedos-snap-v1') throw new Error('快照格式不兼容');
    } catch (err) {
      return { ok: false, error: '快照解析失败: ' + err.message };
    }
    const idRemap = new Map();
    const forked = this.materializeSubtree(deepCloneSafe(snap.tree), parentId, idRemap, true);
    // Remap internal projections so forked projections point strictly inside the fork!
    for (const ip of (snap.tree.internalProjections || [])) {
      const newSrc = idRemap.get(ip.sourceSystemId);
      const newDst = idRemap.get(ip.targetSystemId);
      if (!newSrc || !newDst) continue;
      const newProjId = 'proj-' + (this.nextProjNum++);
      const newTitle = String(ip.title || '').replace(ip.sourceSystemId, newSrc);
      const remappedProj = { ...deepCloneSafe(ip), projId: newProjId, sourceSystemId: newSrc, targetSystemId: newDst, title: newTitle };
      this.projections.set(newProjId, remappedProj);
      const dstSys = this.systems.get(newDst);
      if (dstSys && dstSys.displayState.wm && Array.isArray(dstSys.displayState.wm.windows)) {
        for (const w of dstSys.displayState.wm.windows) {
          if (w.appId === 'projection' && w.meta && w.meta.projId === ip.projId) {
            w.meta.projId = newProjId;
            w.meta.sourceSystemId = newSrc;
            w.title = newTitle;
          }
        }
      }
      // Also update wm.sys VM window table so submitted frames retain remapped projection metadata
      const dstWmVm = dstSys && Object.values(dstSys.vmPool || {}).find((v) => v && v.globals && v.globals.windows);
      if (dstWmVm && dstWmVm.globals && dstWmVm.globals.windows) {
        for (const w of Object.values(dstWmVm.globals.windows)) {
          if (w && w.appId === 'projection' && w.meta && w.meta.projId === ip.projId) {
            w.meta.projId = newProjId;
            w.meta.sourceSystemId = newSrc;
            w.title = newTitle;
          }
        }
      }
    }
    if (parentId === 'outer') {
      this.outer.childGrants[forked.id] = { ...forked.pendingGrant };
    } else {
      const parent = this.systems.get(parentId);
      if (parent) {
        parent.childIds.push(forked.id);
        parent.eventQueue.push({
          type: 'child_register',
          childId: forked.id,
          name: forked.name,
          ...forked.pendingGrant,
        });
      }
    }
    this.pushNotification('子树分叉成功', `已从快照创建独立分支 ${forked.id}`, 'system');
    return { ok: true, sysId: forked.id };
  }

  // ---- Inspection API for Renderer & window.bench.inspect() ----
  getBenchInspect() {
    const systems = [
      {
        id: 'outer',
        parentId: null,
        name: this.outer.settings.systemName,
        state: this.outer.paused ? 'paused' : 'running',
      },
    ];
    const windows = this.outer.windows.map((w) => ({
      id: w.id,
      systemId: 'outer',
      appId: w.appId,
      title: w.title,
      state: w.state,
    }));
    const players = [];
    const charts = [];

    for (const sys of this.systems.values()) {
      systems.push({
        id: sys.id,
        parentId: sys.parentId,
        name: sys.name,
        state: sys.status === 'running' ? (this.isEffectivelyPaused(sys.id) ? 'paused' : 'running') : sys.status,
      });
      if (sys.displayState.wm && Array.isArray(sys.displayState.wm.windows)) {
        for (const w of sys.displayState.wm.windows) {
          windows.push({
            id: w.id,
            systemId: sys.id,
            appId: w.appId,
            title: w.title,
            state: w.state,
          });
        }
      }
      for (const [wid, pl] of Object.entries(sys.displayState.players || {})) {
        players.push({
          windowId: wid,
          systemId: sys.id,
          state: pl.playState || 'paused',
          position: Number((pl.position || 0).toFixed(3)),
          duration: Number((pl.duration || 15).toFixed(3)),
          rate: pl.rate || 1,
          scene: pl.scenePath || '',
          frameTime: Number((pl.frameTime || 0).toFixed(3)),
        });
      }
      for (const [wid, ch] of Object.entries(sys.displayState.charts || {})) {
        charts.push({
          windowId: wid,
          systemId: sys.id,
          sourceTitle: ch.sourceTitle || '',
          range: ch.range || 'A1:D4',
          chartType: ch.chartType || 'bar',
          connectionState: ch.connectionState || 'disconnected',
        });
      }
    }

    const projections = Array.from(this.projections.values()).map((p) => ({
      windowId: p.targetWindowId,
      systemId: p.targetSystemId,
      sourceSystemId: p.sourceSystemId,
      sourceWindowId: p.sourceWindowId,
      sourceAppId: p.sourceAppId,
      state: p.state,
    }));

    return {
      systems,
      windows,
      browsers: this.outer.browsers.map((b) => ({ ...b })),
      players,
      charts,
      projections,
    };
  }
}

module.exports = { NestedOSEngine, TICK_MS, normPath, parentDir, baseName };
