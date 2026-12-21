// Nested OS — root desktop shell, recursive system views, windows, data
// service, projections, snapshots and the benchmark bridge.

import {
  VFS, normalizePath, joinPath, dirName, baseName, extName, byteLength,
  createRootVfs, newChildVfs, seedChildVfs, sampleWorkbookText, KERNEL_SOURCE,
} from './vfs.js';
import {
  SystemRuntime, createRootSystem, createChildSystem, resetNodeForBoot,
  TICK_MS, TICK_DT, SINGLE_STEP_SECONDS, deepClone, CHILD_BUDGET, CHILD_GRANT,
} from './runtime.js';
import {
  h, clear, icon, iconEl, APP_META, fileIconName, fmtTime, fmtBytes, fmtKB, fmtDate, fmtClock,
  clamp, uid, button as uiButton, elFromHTML, esc,
} from './ui.js';
import { colName, rangeText } from './sheet.js';
import { parseRange } from './chart.js';
import { createAppView } from './apps.js';
import { ACCENTS, WALLPAPERS, CHILD_WALLPAPERS } from './theme.js';

const TASKBAR_ROOT = 54;
const TASKBAR_CHILD = 42;

const DEFAULT_SETTINGS = {
  systemName: 'NEST 根系统', wallpaper: 'aurora-lake.svg', accent: 'violet', scale: 1,
  dnd: false, quick: { wifi: true, volume: 68, brightness: 82, nightLight: false },
};
const ROOT_APPS = ['files', 'spreadsheet', 'browser', 'widgets', 'tasks', 'settings', 'editor', 'manual'];
const CHILD_APPS = ['files', 'editor', 'tasks', 'player', 'charts', 'manual'];
const SINGLETON_APPS = new Set(['settings', 'widgets', 'browser', 'spreadsheet', 'tasks', 'manual']);

function nowMs() { return Date.now(); }
function waitPaint(fallbackMs = 45) {
  // Prefer two animation frames, but never stall boot/reset when the host
  // window is not currently composited (rAF can be paused when occluded).
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (done) return; done = true; resolve(); };
    try {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => { try { requestAnimationFrame(finish); } catch (e) { finish(); } });
      }
    } catch (e) { /* fall through to timer */ }
    setTimeout(finish, fallbackMs);
  });
}

// ---------------------------------------------------------------------------
// DataService: explicit cross-layer real-time connections to root workbooks
// ---------------------------------------------------------------------------
class DataService {
  constructor(os) {
    this.os = os;
    this.subs = new Map();
    this.closedNotices = [];
    this.seq = 1;
    this.eventSeq = 0;
  }
  listSources() { return this.os.getOpenWorkbookSources(); }
  subscribe(config) {
    const sys = this.os.systems.get(config.systemId);
    if (!sys) return { ok: false, error: '目标系统不存在' };
    const src = this.os.getOpenWorkbookSource(config.docId);
    if (!src) return { ok: false, error: '根系统中没有打开该工作簿' };
    const range = this.os.normalizeChartRange(config.range);
    if (!range) return { ok: false, error: '区域格式无效，应为 A1:D4' };
    const snap = this.os.readWorkbookRange(config.docId, range.parsed);
    if (!snap) return { ok: false, error: '数据源工作簿已关闭' };
    const id = 'sub-' + (this.seq++);
    const sub = {
      id, systemId: config.systemId, windowId: config.windowId, receiverPid: config.receiverPid,
      docId: config.docId, title: src.title, range: range.label, version: 1, pending: [],
      sourceClosed: false, createdAt: nowMs(),
    };
    this.subs.set(id, sub);
    this._deliver(sub, this._makePayload(sub, snap, 1, config));
    return { ok: true, subscriptionId: id, range: range.label, title: src.title };
  }
  _makePayload(sub, snap, version, config) {
    return {
      subscriptionId: sub.id, version, docId: sub.docId, title: sub.title, range: sub.range,
      startCol: snap.startCol, startRow: snap.startRow, values: deepClone(snap.values),
      ts: nowMs(), config: config ? {
        labelColumn: config.labelColumn, series: config.series, chartType: config.chartType,
        range: sub.range,
      } : null,
    };
  }
  _deliver(sub, payload) {
    const sys = this.os.systems.get(sub.systemId);
    if (!sys) return false;
    if (!sys.isActive()) { sub.pending.push(payload); return true; }
    const proc = sys.findProc(sub.receiverPid);
    if (!proc || proc.status === 'ended' || proc.status === 'error') return false;
    const ok = sys.sendServiceMessage(null, proc.pid, 'chart.data', payload);
    if (!ok) sub.pending.push(payload);
    return ok;
  }
  publish(docId) {
    let count = 0;
    for (const sub of [...this.subs.values()]) {
      if (sub.sourceClosed || sub.docId !== docId) continue;
      const src = this.os.getOpenWorkbookSource(docId);
      if (!src) continue;
      const range = this.os.normalizeChartRange(sub.range);
      if (!range) continue;
      const snap = this.os.readWorkbookRange(docId, range.parsed);
      if (!snap) continue;
      sub.version += 1;
      this._deliver(sub, this._makePayload(sub, snap, sub.version, null));
      count++;
    }
    return count;
  }
  flushPending() {
    if (this.closedNotices.length) {
      const keep = [];
      for (const n of this.closedNotices) {
        const sys = this.os.systems.get(n.systemId);
        if (!sys) continue;
        if (!sys.isActive()) { keep.push(n); continue; }
        const proc = sys.findProc(n.receiverPid);
        if (!proc || proc.status === 'ended' || proc.status === 'error') continue;
        sys.sendServiceMessage(null, proc.pid, 'chart.source-closed', { docId: n.docId, title: n.title });
      }
      this.closedNotices = keep;
    }
    for (const sub of [...this.subs.values()]) {
      if (sub.sourceClosed || !sub.pending.length) continue;
      const sys = this.os.systems.get(sub.systemId);
      if (!sys) { this.subs.delete(sub.id); continue; }
      if (!sys.isActive()) continue;
      const proc = sys.findProc(sub.receiverPid);
      if (!proc || proc.status === 'ended' || proc.status === 'error') { this.subs.delete(sub.id); continue; }
      while (sub.pending.length) {
        const payload = sub.pending.shift();
        const ok = sys.sendServiceMessage(null, proc.pid, 'chart.data', payload);
        if (!ok) { sub.pending.unshift(payload); break; }
      }
    }
  }
  unsubscribe(id) {
    if (id && this.subs.has(id)) { this.subs.delete(id); return true; }
    return false;
  }
  unsubscribeWindow(systemId, windowId) {
    for (const [id, sub] of [...this.subs.entries()]) {
      if (sub.systemId === systemId && sub.windowId === windowId) this.subs.delete(id);
    }
  }
  unsubscribeSubtree(rootId) {
    for (const [id, sub] of [...this.subs.entries()]) {
      if (this.os.isSystemInSubtree(sub.systemId, rootId)) this.subs.delete(id);
    }
  }
  sourceClosed(docId) {
    let changed = false;
    for (const [id, sub] of [...this.subs.entries()]) {
      if (sub.docId !== docId) continue;
      changed = true;
      sub.sourceClosed = true;
      sub.pending = [];
      this.subs.delete(id);
      const sys = this.os.systems.get(sub.systemId);
      if (!sys) continue;
      const proc = sys.findProc(sub.receiverPid);
      if (!sys.isActive() || !proc || proc.status === 'ended' || proc.status === 'error') {
        // Deliver the closure notice once the target subtree resumes.
        this.closedNotices.push({ systemId: sub.systemId, receiverPid: sub.receiverPid, docId, title: sub.title });
        continue;
      }
      if (proc) {
        sys.sendServiceMessage(null, proc.pid, 'chart.source-closed', { docId, title: sub.title });
      }
    }
    return changed;
  }
  status() {
    return {
      subs: this.subs.size,
      pending: [...this.subs.values()].reduce((n, s) => n + s.pending.length, 0),
    };
  }
}

// ---------------------------------------------------------------------------
// OS core
// ---------------------------------------------------------------------------
class OS {
  constructor() {
    this.systems = new Map();
    this.views = new Map();
    this.windows = new Map();
    this.root = null;
    this.rootView = null;
    this.dataService = new DataService(this);
    this.settings = deepClone(DEFAULT_SETTINGS);
    this.assets = null;
    this.systemsSerial = 0;
    this.orderSerial = 0;
    this.uiScale = 1;
    this.tickTimer = null;
    this.saveTimer = null;
    this.uiTimer = 0;
    this.lastFrameAt = 0;
    this.resetting = false;
    this.activePopup = null;
    this.dragShield = null;
    this.sheetView = null;
    this.browserTabs = new Map();
    this.activeBrowserWindowId = null;
    this.closingWindows = new Set();
    this.loaded = false;
    this.hostInfo = null;
    this._tickCount = 0;
    this._lastUiSlow = 0;
    this._pendingFileRefresh = false;
    this._snapshotCounter = 0;
    this.widgetState = null;
  }

  nextOrder() { return ++this.orderSerial; }

  async init() {
    this.installBench();
    this.hostInfo = await window.nestedHost.getInfo();
    await this.loadAssets();
    this.dragShield = h('div', { class: 'drag-shield', id: 'drag-shield' });
    document.getElementById('viewport').appendChild(this.dragShield);
    this._bindGlobalEvents();
    await this.buildFromPersistedOrSeed(true);
    this.loaded = true;
    window.addEventListener('resize', () => this.applyRootSettings(false));
    this.applyRootSettings(true);
    this.startTick();
    await waitPaint(60);
    setTimeout(() => {
      const boot = document.getElementById('boot-screen');
      if (boot) boot.classList.add('hidden');
    }, 120);
  }

  async loadAssets() {
    const fetchText = async (url) => {
      try { const r = await fetch(url); return r.ok ? await r.text() : ''; } catch (e) { return ''; }
    };
    const [manualText, sceneText, minimalText] = await Promise.all([
      fetchText('/assets/manual.md'),
      fetchText('/assets/scenes/helicopter-24.scene'),
      fetchText('/assets/scenes/minimal.scene'),
    ]);
    this.assets = {
      manualText: manualText || '# 操作说明\n\n操作说明文件缺失。',
      sceneText: sceneText || '{}',
      minimalText: minimalText || '{}',
      workbookText: sampleWorkbookText(),
    };
  }

  _bindGlobalEvents() {
    document.addEventListener('pointerdown', (e) => {
      // Close popups when clicking outside of them.  Views also manage their
      // own desktop context menus; this handles cross-system click-away.
      const t = e.target;
      const insidePopup = t.closest && t.closest('.start-menu, .tray-panel, .context-menu, .project-menu, .popover');
      const isPopupToggle = t.closest && t.closest('.start-toggle, .notifications-btn, .tray-quick-btn, .tray-clock, .widget-toggle');
      if (!insidePopup && !isPopupToggle) this.closeAllPopups();
      const winEl = t.closest && t.closest('.app-window');
      if (winEl) {
        const wv = this.windows.get(winEl.dataset.windowId);
        if (wv && !this.closingWindows.has(wv.win.id)) {
          if (wv.win.systemId && this.systems.get(wv.win.systemId)?.effectiveState() !== 'paused') {
            // Focus follows actual click; controls inside handle themselves.
            this.activateWindow(wv.win, { focusDom: false, fromPointer: true });
          }
        }
      } else if (!insidePopup) {
        const ae = document.activeElement;
        if (ae && ae !== document.body && ae.closest && ae.closest('.app-window')) {
          try { ae.blur(); } catch (err) { /* ignore */ }
        }
      }
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.activePopup) { this.closeAllPopups(); e.preventDefault(); }
      }
    });
    window.nestedHost.onBrowserNewTab(({ url }) => {
      this.handleBrowserNewTab(url);
    });
  }

  async buildFromPersistedOrSeed(initial = false) {
    let persisted = null;
    try {
      const text = await window.nestedHost.loadState();
      if (text) persisted = JSON.parse(text);
    } catch (e) { persisted = null; }
    let vfs;
    if (persisted && persisted.vfsRoot) {
      vfs = new VFS(persisted.vfsRoot);
      this._ensureEssentialFiles(vfs);
      this.settings = { ...deepClone(DEFAULT_SETTINGS), ...(persisted.settings || {}) };
      this.settings.quick = { ...DEFAULT_SETTINGS.quick, ...(persisted.settings?.quick || {}) };
      // Old remembered system name overridden by settings below
      this.systemsSerial = persisted.systemsSerial || 0;
      this.orderSerial = persisted.orderSerial || 0;
    } else {
      vfs = createRootVfs(this.assets);
      this.settings = deepClone(DEFAULT_SETTINGS);
      this.systemsSerial = 0;
      this.orderSerial = 0;
    }
    this.settings.systemName = persisted?.settings?.systemName || this.settings.systemName || 'NEST 根系统';
    // Rebuild root DOM from scratch
    if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
    this.destroyAllForReset();
    const surface = document.getElementById('root-surface');
    clear(surface);
    this.root = createRootSystem(this, vfs);
    this.root.name = this.settings.systemName;
    this.root.notifications = Array.isArray(persisted?.rootNotifications) ? persisted.rootNotifications : [];
    this.root.nextNotif = persisted?.nextNotif || (this.root.notifications.length + 1);
    this.systems.set('outer', this.root);
    this.rootView = new SystemView(this, this.root, { container: surface, isRoot: true });
    this.views.set('outer', this.rootView);
    this.rootView.mount();
    this.widgetState = null;
    this.ensureWidgetState();
    this.uiScale = Number(this.settings.scale) || 1;
    this.applyRootSettings(false);
    this.startTick();
    if (!initial) this.saveStateDebounced();
  }

  _ensureEssentialFiles(vfs) {
    const ensure = (path, text) => {
      if (!vfs.exists(path)) {
        try { vfs.mkdirp(dirName(path)); vfs.writeFile(path, text, { overwrite: true }); } catch (e) { /* ignore */ }
      }
    };
    for (const d of ['/Demo', '/Documents', '/Downloads', '/Trash', '/Programs', '/Rehearsals', '/Snapshots', '/System', '/System/cache', '/Kernels']) vfs.mkdirp(d);
    // Refresh documentation and missing stock programs when the project ships updates.
    try { vfs.writeFile('/Documents/操作说明.md', this.assets.manualText, { overwrite: true }); } catch (e) { /* quota */ }
    ensure('/Demo/helicopter-24.scene', this.assets.sceneText);
    ensure('/Demo/minimal.scene', this.assets.minimalText);
    ensure('/Programs/flight-control.nprog', this._stockProgram('/Programs/flight-control.nprog'));
    ensure('/System/compiler.nprog', this._stockProgram('/System/compiler.nprog'));
    ensure('/Kernels/template.kernel', KERNEL_SOURCE);
  }
  _stockProgram(path) {
    try {
      const fresh = createRootVfs(this.assets);
      return fresh.readFile(path);
    } catch (e) { return ''; }
  }

  destroyAllForReset() {
    // Close every window view without callbacks; data subscriptions and
    // runtime objects will be discarded.
    for (const wv of [...this.windows.values()]) {
      try { wv.destroy(true); } catch (e) { /* ignore */ }
    }
    this.windows.clear();
    for (const v of this.views.values()) { try { v.destroy(); } catch (e) { /* ignore */ } }
    this.views.clear();
    this.systems.clear();
    this.dataService = new DataService(this);
    this.sheetView = null;
    this.browserTabs.clear();
    this.activePopup = null;
    this.closingWindows.clear();
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
    if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
    this.root = null; this.rootView = null;
    this.widgetState = null;
  }

  destroyAllAppsKeepSystems() {
    // Used by reset before root recreation; equivalent low-level cleanup.
    for (const wv of [...this.windows.values()]) { try { wv.destroy(true); } catch (e) { /* ignore */ } }
  }

  // ---------------------------------------------------------------------
  // Persistence
  // ---------------------------------------------------------------------
  saveStateDebounced() {
    if (this.resetting || !this.root) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this.saveStateNow(); }, 260);
  }
  saveStateNow() {
    if (!this.root || this.resetting) return;
    try {
      const data = {
        version: 1, vfsRoot: this.root.vfs.root, settings: this.settings,
        systemsSerial: this.systemsSerial, orderSerial: this.orderSerial,
        rootNotifications: this.root.notifications, nextNotif: this.root.nextNotif,
      };
      window.nestedHost.saveState(JSON.stringify(data)).catch(() => {});
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------------
  // Settings & scale
  // ---------------------------------------------------------------------
  applyRootSettings(save = true) {
    const st = this.settings;
    const acc = ACCENTS[st.accent] || ACCENTS.violet;
    const surface = document.getElementById('root-surface');
    const scale = clamp(Number(st.scale) || 1, 0.8, 1.35);
    this.uiScale = scale;
    const lw = Math.max(800, window.innerWidth / scale);
    const lh = Math.max(520, window.innerHeight / scale);
    surface.style.width = lw + 'px';
    surface.style.height = lh + 'px';
    surface.style.transform = `scale(${scale})`;
    surface.style.setProperty('--accent', acc.color);
    surface.style.setProperty('--accent-rgb', acc.rgb);
    surface.style.setProperty('--accent-2', acc.second);
    surface.style.setProperty('--accent-soft', `rgba(${acc.rgb}, .18)`);
    document.documentElement.style.setProperty('--ui-scale', String(scale));
    if (this.root) this.root.name = st.systemName || 'NEST 根系统';
    if (this.rootView) {
      this.rootView.applyWallpaper();
      this.rootView.refreshPinned();
      this.rootView.refreshStartMenu();
      this.rootView.updateSystemChrome();
      this.onRootResized();
      setTimeout(() => this.onRootResized(), 30);
    }
    if (save) this.saveStateDebounced();
  }
  updateSettings(patch) {
    if (patch.systemName !== undefined) { this.settings.systemName = String(patch.systemName || 'NEST 根系统').slice(0, 40); }
    if (patch.wallpaper !== undefined) this.settings.wallpaper = patch.wallpaper;
    if (patch.accent !== undefined) this.settings.accent = patch.accent;
    if (patch.scale !== undefined) this.settings.scale = clamp(Number(patch.scale) || 1, 0.8, 1.35);
    if (patch.dnd !== undefined) this.settings.dnd = !!patch.dnd;
    if (patch.quick) this.settings.quick = { ...this.settings.quick, ...patch.quick };
    this.applyRootSettings(true);
    // Keep already-open settings/widgets views in sync.
    for (const wv of this.windows.values()) {
      if (wv.win.appId === 'settings') wv.appView?.syncFromOS?.();
      if (wv.win.appId === 'widgets') wv.appView?.syncFromOS?.();
    }
    if (this.rootView) this.rootView.refreshTrayPanel();
  }
  rootWorkspaceSize() {
    const surface = document.getElementById('root-surface');
    return { w: surface.clientWidth || window.innerWidth, h: (surface.clientHeight || window.innerHeight) - TASKBAR_ROOT };
  }
  onRootResized() {
    if (!this.rootView) return;
    const { w, h: wh } = this.rootWorkspaceSize();
    // Root windows must remain reachable after scale/viewport changes.
    for (const win of this.root.windows) {
      if (win.state === 'minimized') continue;
      if (win.state === 'maximized') { win.x = 0; win.y = 0; win.w = w; win.h = wh; }
      else {
        win.w = Math.min(win.w, Math.max(240, w - 8));
        win.h = Math.min(win.h, Math.max(180, wh - 8));
        win.x = clamp(win.x, 0, Math.max(0, w - win.w));
        win.y = clamp(win.y, 0, Math.max(0, wh - win.h));
      }
      const wv = this.windows.get(win.id);
      if (wv) wv.applyBounds(false);
    }
    this.rootView.applyWallpaper();
    // Browser webviews live in DOM and scale with the surface; notify browser
    // apps to re-check layout if needed.
    for (const wv of this.windows.values()) wv.appView?.onHostResize?.();
  }
  onSystemWorkspaceResize(sys) {
    const sv = this.views.get(sys.id);
    if (!sv) return;
    const W = sv.wsEl.clientWidth, H = sv.wsEl.clientHeight;
    if (W < 10 || H < 10) return;
    for (const win of sys.windows) {
      if (win.state === 'minimized') continue;
      if (win.state === 'maximized') { win.x = 0; win.y = 0; win.w = W; win.h = H; }
      else {
        win.w = Math.min(win.w, Math.max(200, W - 2));
        win.h = Math.min(win.h, Math.max(120, H - 2));
        win.x = clamp(win.x, 0, Math.max(0, W - win.w));
        win.y = clamp(win.y, 0, Math.max(0, H - win.h));
      }
      const wv = this.windows.get(win.id);
      if (wv) wv.applyBounds(false);
    }
    sv.refreshTaskbar();
  }

  // ---------------------------------------------------------------------
  // Helpers: system membership
  // ---------------------------------------------------------------------
  isSystemInSubtree(sysId, rootId) {
    if (sysId === rootId) return true;
    let s = this.systems.get(sysId);
    while (s) {
      if (s.id === rootId) return true;
      s = s.parentId ? this.systems.get(s.parentId) : null;
    }
    return false;
  }
  descendantIds(rootId) {
    const root = this.systems.get(rootId);
    return root ? root.descendants().map((s) => s.id) : [];
  }
  allSystemsOrdered() {
    const out = [];
    const walk = (s) => { out.push(s); for (const c of s.childrenSystems()) walk(c); };
    if (this.systems.get('outer')) walk(this.systems.get('outer'));
    return out;
  }
  systemLabel(sys) {
    return sys.isRoot ? (this.settings.systemName || 'NEST 根系统') : sys.name;
  }

  // ---------------------------------------------------------------------
  // Notifications
  // ---------------------------------------------------------------------
  notify(sys, { title, body = '', type = 'info', icon = null, silent = false, save = true }) {
    if (!sys) return null;
    const dnd = sys.isRoot ? !!this.settings.dnd : !!sys.ui?.dnd;
    const n = {
      id: sys.nextNotif++, title, body, type, time: nowMs(),
      virtualTime: sys.clock, read: !!dnd, dnd,
    };
    sys.notifications.unshift(n);
    if (sys.notifications.length > 60) sys.notifications.length = 60;
    const sv = this.views.get(sys.id);
    if (sv) {
      if (!dnd && !silent) sv.toast(title, type, body, icon);
      sv.updateNotificationBadge();
      sv.refreshTrayPanel?.();
    }
    for (const wv of this.windows.values()) {
      if (wv.win.appId === 'widgets' && wv.win.systemId === sys.id) wv.appView?.onNotification?.(n);
    }
    if (save) this.saveStateDebounced();
    return n;
  }
  markNotificationsRead(sys) {
    let changed = false;
    for (const n of sys.notifications) if (!n.read) { n.read = true; changed = true; }
    const sv = this.views.get(sys.id);
    if (sv) { sv.updateNotificationBadge(); sv.refreshTrayPanel?.(); }
    if (changed) this.saveStateDebounced();
  }
  clearNotifications(sys) {
    sys.notifications = [];
    const sv = this.views.get(sys.id);
    if (sv) { sv.updateNotificationBadge(); sv.refreshTrayPanel?.(); }
    for (const wv of this.windows.values()) if (wv.win.appId === 'widgets' && wv.win.systemId === sys.id) wv.appView?.refreshNotifications?.();
    this.saveStateDebounced();
  }

  // ---------------------------------------------------------------------
  // Root workbook source hooks (used by DataService)
  // ---------------------------------------------------------------------
  getOpenWorkbookSources() {
    if (this.sheetView && this.sheetView.win && this.sheetView.isOpen()) {
      const s = this.sheetView.sourceInfo();
      if (s) return [s];
    }
    return [];
  }
  getOpenWorkbookSource(docId) {
    return this.getOpenWorkbookSources().find((s) => s.docId === docId) || null;
  }
  normalizeChartRange(range) {
    const parsed = parseRange(String(range || '').trim());
    if (!parsed) return null;
    return { parsed, label: rangeText(parsed.c1, parsed.r1, parsed.c2, parsed.r2) };
  }
  readWorkbookRange(docId, parsed) {
    if (!this.sheetView || !this.sheetView.isOpen()) return null;
    if (this.sheetView.sourceInfo()?.docId !== docId) return null;
    return this.sheetView.readRange(parsed);
  }

  // ---------------------------------------------------------------------
  // Root widgets state (persisted in the root file system, continues while
  // the widgets window is closed or minimized)
  // ---------------------------------------------------------------------
  _defaultWidgetState() {
    return {
      note: '', clipboard: [],
      timer: { inputSec: 5, durationMs: 5000, remainingMs: 5000, running: false, endEpoch: 0, expired: false },
      stopwatch: { running: false, startEpoch: 0, elapsedMs: 0 },
      calendar: { offsetMonths: 0 },
    };
  }
  ensureWidgetState() {
    if (this.widgetState) return this.widgetState;
    let st = null;
    try {
      if (this.root?.vfs.exists('/Widgets/widgets.json')) st = JSON.parse(this.root.vfs.readFile('/Widgets/widgets.json'));
    } catch (e) { st = null; }
    const def = this._defaultWidgetState();
    this.widgetState = {
      ...def, ...(st || {}),
      timer: { ...def.timer, ...(st?.timer || {}) },
      stopwatch: { ...def.stopwatch, ...(st?.stopwatch || {}) },
      calendar: { ...def.calendar, ...(st?.calendar || {}) },
      clipboard: Array.isArray(st?.clipboard) ? st.clipboard : [],
    };
    return this.widgetState;
  }
  saveWidgetState() {
    if (!this.root) return;
    try {
      this.root.vfs.mkdirp('/Widgets');
      const data = JSON.stringify(this.ensureWidgetState());
      this.root.vfs.writeFile('/Widgets/widgets.json', data, { overwrite: true });
    } catch (e) { /* storage quota — the in-memory state still works */ }
    this.saveStateDebounced();
  }
  writeSystemClipboard(text, meta = {}) {
    const s = String(text ?? '');
    try { navigator.clipboard.writeText(s).catch(() => {}); } catch (e) { /* ignore */ }
    if (meta.record !== false && s !== '') this.recordClipboard(s, meta);
  }
  recordClipboard(text, meta = {}) {
    const s = String(text ?? '');
    if (!s) return;
    const st = this.ensureWidgetState();
    if (st.clipboard.length && st.clipboard[0].text === s) {
      st.clipboard[0].time = nowMs(); st.clipboard[0].source = meta.source || st.clipboard[0].source;
    } else {
      st.clipboard.unshift({
        id: 'clip-' + nowMs() + '-' + Math.random().toString(36).slice(2, 5),
        text: s, preview: s.length > 240 ? s.slice(0, 240) + '…' : s,
        kind: meta.kind || (s.includes('\t') || s.includes('\n') ? 'table' : 'text'),
        source: meta.source || '系统剪贴板', time: nowMs(),
      });
      if (st.clipboard.length > 30) st.clipboard.length = 30;
    }
    this.saveWidgetState();
    for (const wv of this.windows.values()) if (wv.win.appId === 'widgets') wv.appView?.refreshClipboard?.();
  }
  tickWidgets() {
    const st = this.ensureWidgetState();
    const t = st.timer;
    if (t.running && Date.now() >= t.endEpoch) {
      t.remainingMs = 0; t.running = false; t.expired = true; t.endEpoch = 0;
      this.notify(this.root, {
        title: '倒计时结束', body: `${Math.max(1, Math.round((t.durationMs || 0) / 1000))} 秒倒计时已完成。`,
        type: 'success', icon: 'clock',
      });
      this.saveWidgetState();
      for (const wv of this.windows.values()) if (wv.win.appId === 'widgets') wv.appView?.refreshTimerFromOS?.();
    }
  }

  // ---------------------------------------------------------------------
  // Tree operations: create / pause / resume / stop / restart / close
  // ---------------------------------------------------------------------
  createChild(parent) {
    if (!parent || !parent.isActive()) {
      this.notify(parent || this.root, { title: '无法创建子系统', body: '所属系统当前已暂停、停止或处于内核错误状态。', type: 'warning' });
      return null;
    }
    const id = 'inner-' + (++this.systemsSerial);
    this.ensureOrderSeed();
    const child = createChildSystem(this, parent, id, this.assets);
    child.ui = { ...(child.ui || {}), wallpaper: CHILD_WALLPAPERS[(child.createdOrder || this.systemsSerial) % CHILD_WALLPAPERS.length] };
    this.systems.set(id, child);
    const parentView = this.views.get(parent.id);
    if (!parentView) return child;
    // Writes to parent VFS kernel file also count against its storage.
    this.createSystemHostWindow(parent, child);
    this.refreshAllTasks();
    if (child.kernelError) {
      this.notify(parent, { title: `创建 ${id} 时内核错误`, body: child.kernelError.message, type: 'error' });
    } else {
      this.openApp(child, 'player', { defaultScene: true, layout: 'default', silent: true });
    }
    this.saveStateDebounced();
    return child;
  }
  ensureOrderSeed() {
    // createdOrder is assigned in createChildSystem through os.nextOrder()
  }
  createSystemHostWindow(parent, child, opts = {}) {
    const sv = this.views.get(parent.id);
    const W = sv.wsEl.clientWidth || 1000, H = sv.wsEl.clientHeight || 650;
    const insetX = Math.min(86, Math.max(12, Math.round(W * 0.08)));
    const bounds = opts.bounds || { x: insetX, y: 14, w: Math.max(360, W - insetX - 18), h: Math.max(220, H - 62) };
    return this.createWindow(parent, 'system', {
      childSystemId: child.id,
      bounds,
      state: opts.state || 'normal',
      winId: opts.winId || `sys:${child.id}`,
      title: `${child.id} · ${child.name}`,
      silent: opts.silent,
      noTaskbarNotify: true,
    });
  }
  pauseSystem(child, source = 'ui') {
    if (!child || child.isRoot) return { ok: false, error: '根系统不能暂停' };
    const parent = child.parent();
    if (!parent || !parent.isActive()) return { ok: false, error: '父系统当前不可操作' };
    if (child.mode === 'stopped' || child.kernelError) return { ok: false, error: '只有运行中的子系统可以暂停' };
    if (child.mode === 'paused') return { ok: true };
    child.mode = 'paused';
    const carrier = parent.carrierFor(child.id);
    if (carrier) {
      carrier.suspendedFrom = carrier.status;
      carrier.status = 'suspended'; carrier.suspended = true;
    }
    this._updateSystemStateUI(child);
    this.refreshAllTasks();
    this.notify(parent, { title: `已暂停 ${child.id}`, body: '整棵子树停止推进，后代保留各自暂停状态。', type: 'info', silent: source !== 'ui' });
    this.saveStateDebounced();
    return { ok: true };
  }
  resumeSystem(child, source = 'ui') {
    if (!child || child.isRoot) return { ok: false, error: '根系统不能继续' };
    const parent = child.parent();
    if (!parent || !parent.isActive()) return { ok: false, error: '父系统当前不可操作' };
    if (child.mode !== 'paused') return { ok: false, error: child.kernelError ? '请先修复内核并重启' : '子系统没有处于暂停状态' };
    child.mode = 'running';
    const carrier = parent.carrierFor(child.id);
    if (carrier) {
      carrier.suspended = false; carrier.suspendedFrom = null;
      carrier.status = 'ready';
    }
    this._updateSystemStateUI(child);
    this.refreshAllTasks();
    this.dataService.flushPending();
    this.notify(parent, { title: `已继续 ${child.id}`, body: '后代仍保留各自原有的暂停或挂起状态。', type: 'success', silent: source !== 'ui' });
    this.saveStateDebounced();
    return { ok: true };
  }
  singleStepChild(child) {
    const parent = child?.parent();
    if (!parent || !parent.isActive() || child.mode !== 'paused') {
      return { ok: false, error: '仅当父系统运行且直属子系统暂停时可以单步' };
    }
    const res = parent.singleStepChild(child);
    if (!res.ok) {
      this.notify(parent, { title: '单步失败', body: res.error || '无法执行单步', type: 'warning' });
    } else {
      this.notify(parent, { title: `已单步 ${child.id}`, body: `推进 ${res.step.toFixed(2)} 虚拟秒（固定逻辑时间步）。`, type: 'info' });
      this.refreshAllTasks();
      this.updateStateUIAll();
      this.saveStateDebounced();
    }
    return res;
  }
  stopSystem(child, reason = 'stopped') {
    if (!child || child.isRoot) return;
    const parent = child.parent();
    child.mode = 'stopped';
    const carrier = parent?.carrierFor(child.id);
    if (carrier) {
      carrier.status = 'ended'; carrier.suspended = false; carrier.exitReason = reason;
      carrier.messages = [];
    }
    // Stopping an instance releases real-time data subscriptions and ends
    // projections whose source lives in the stopped subtree.
    this.dataService.unsubscribeSubtree(child.id);
    this.endProjectionsFromSubtree(child.id, '源系统已停止');
    this._updateSystemStateUI(child, true);
    this.refreshAllTasks();
    if (reason !== 'closing' && reason !== 'carrier-ended' && parent) {
      this.notify(parent, { title: `已停止 ${child.id}`, body: '整棵子树停止推进；兄弟子树与祖先仍可使用。', type: 'warning', silent: true });
    }
    this.saveStateDebounced();
  }
  closeSystem(child, opts = {}) {
    if (!child || child.isRoot) return;
    const parent = child.parent();
    if (!parent) return;
    const ids = child.subtreeSystems().map((s) => s.id);
    this.dataService.unsubscribeSubtree(child.id);
    this.endProjectionsFromSubtree(child.id, '源系统已关闭');
    // Destroy UI / apps in this subtree (host window in parent included).
    const hostWin = parent.windows.find((w) => w.isSystemHost && w.childSystemId === child.id);
    if (hostWin) {
      const wv = this.windows.get(hostWin.id);
      if (wv) wv.destroy(true);
      parent.windows = parent.windows.filter((w) => w.id !== hostWin.id);
    }
    // Remove window views belonging to the subtree if any remain.
    for (const id of ids) {
      const s = this.systems.get(id);
      if (s) for (const win of s.windows) {
        const wv = this.windows.get(win.id);
        if (wv) wv.destroy(true);
      }
    }
    // Remove runtime systems and parent references.
    for (const id of ids) this.systems.delete(id);
    this.views.delete(child.id);
    for (const id of ids) this.views.delete(id);
    parent.children = parent.children.filter((id) => id !== child.id);
    // Remove active carriers in parent for this subtree root.
    const carrier = parent.processes.find((p) => p.kind === 'carrier' && p.targetSystemId === child.id);
    if (carrier) parent.processes = parent.processes.filter((p) => p !== carrier);
    this.setFocusAfterRemoval(parent, hostWin?.id);
    this.refreshAllTasks();
    const pv = this.views.get(parent.id);
    if (pv) { pv.refreshTaskbar(); pv.refreshIcons(); }
    if (!opts.silent) this.notify(parent, { title: `已关闭 ${child.id}`, body: '快照文件仍保存在 /Snapshots 中，可随时重新打开或分叉。', type: 'info' });
    this.saveStateDebounced();
  }
  restartSystem(child) {
    if (!child || child.isRoot) return { ok: false, error: '根系统不提供重启' };
    const parent = child.parent();
    if (!parent || !parent.isActive()) {
      if (parent) this.notify(parent, { title: '无法重启', body: '父系统当前不可操作。', type: 'warning' });
      return { ok: false, error: '父系统当前不可操作' };
    }
    const subtree = child.subtreeSystems();
    const order = subtree.map((s) => s.id);
    const oldHostWin = parent.windows.find((w) => w.isSystemHost && w.childSystemId === child.id);
    const oldBounds = oldHostWin ? { x: oldHostWin.x, y: oldHostWin.y, w: oldHostWin.w, h: oldHostWin.h } : null;
    const oldState = oldHostWin?.state === 'maximized' ? 'maximized' : 'normal';
    // Cancel data connections and projections coming from the old subtree.
    this.dataService.unsubscribeSubtree(child.id);
    this.endProjectionsFromSubtree(child.id, '源系统已重启');
    // Destroy old target host window and all contained views.
    if (oldHostWin) {
      const wv = this.windows.get(oldHostWin.id);
      if (wv) wv.destroy(true);
      parent.windows = parent.windows.filter((w) => w.id !== oldHostWin.id);
    }
    // Remove the parent's old carrier for this child.
    parent.processes = parent.processes.filter((p) => !(p.kind === 'carrier' && p.targetSystemId === child.id));
    // Reset runtime nodes in the preserved tree.
    for (const s of subtree) resetNodeForBoot(s);
    // Re-create carriers for every parent→child edge inside the subtree.
    for (const s of subtree) {
      for (const c of s.childrenSystems()) s.addCarrier(c);
    }
    parent.addCarrier(child);
    // Rebuild host window and descendants' windows according to initial state.
    this.createSystemHostWindow(parent, child, { bounds: oldBounds, state: oldState });
    this._rebuildInitialChildLayout(child, oldBounds);
    // Notify
    if (child.kernelError) {
      this.notify(parent, { title: `${child.id} 内核错误`, body: child.kernelError.message, type: 'error' });
    } else {
      this.notify(parent, { title: `已重启 ${child.id}`, body: '内核源文件已重新载入，子树从各自初始状态启动，文件与快照保留。', type: 'success' });
    }
    this._updateSystemStateUI(child, true);
    this.refreshAllTasks();
    this.saveStateDebounced();
    return { ok: true, kernelError: child.kernelError };
  }
  _rebuildInitialChildLayout(rootChild, savedBounds = null) {
    // For every node in the subtree (including rootChild), open its default
    // player and create host windows for its direct children recursively.
    const visit = (sys) => {
      const sv = this.views.get(sys.id);
      if (!sv) return;
      if (!sys.kernelError && sys.isActive()) {
        this.openApp(sys, 'player', { defaultScene: true, layout: 'default', silent: true });
      }
      for (const c of sys.childrenSystems()) {
        if (!this.windows.has(`sys:${c.id}`)) {
          this.createSystemHostWindow(sys, c);
        }
        visit(c);
      }
    };
    visit(rootChild);
  }
  _updateSystemStateUI(sys, force = false) {
    for (const s of [sys, ...sys.descendants()]) {
      const sv = this.views.get(s.id);
      if (sv) sv.refreshLive(true);
    }
  }
  updateStateUIAll() {
    for (const v of this.views.values()) v.refreshLive(true);
  }
  setFocusAfterRemoval(sys, removedId) {
    if (sys.focusedWindowId === removedId || !sys.windows.some((w) => w.id === sys.focusedWindowId && w.state !== 'minimized')) {
      const candidates = sys.windows.filter((w) => w.state !== 'minimized');
      if ((sys.wmSettings?.focus || 'last-focused') === 'first-opened') {
        candidates.sort((a, b) => (a.createdSeq || 0) - (b.createdSeq || 0));
      } else {
        candidates.sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0) || b.z - a.z);
      }
      const next = candidates[0] || null;
      if (next) this.activateWindow(next, { focusDom: false }); else { sys.focusedWindowId = null; this._refreshSysFocusUI(sys); }
    }
    this._refreshSysFocusUI(sys);
  }
  _refreshSysFocusUI(sys) {
    const sv = this.views.get(sys.id);
    if (sv) sv.refreshFocus();
    for (const win of sys.windows) {
      const wv = this.windows.get(win.id);
      if (wv) wv.updateFocus();
    }
    for (const c of sys.childrenSystems()) {
      if (this.views.has(c.id)) this._refreshSysFocusUI(c);
    }
  }

  // ---------------------------------------------------------------------
  // Window management API
  // ---------------------------------------------------------------------
  wsSize(sys) {
    const sv = this.views.get(sys.id);
    if (sv) return { W: sv.wsEl.clientWidth || 800, H: sv.wsEl.clientHeight || 500 };
    return { W: 1000, H: 640 };
  }
  defaultBounds(sys, appId, opts = {}) {
    const { W, H } = this.wsSize(sys);
    const k = clamp(Math.min(W / 1500, H / 900), 0.85, 2.15);
    const cx = (w, h, dx = 0, dy = 0) => ({
      x: clamp(Math.round((W - w) / 2 + dx), 0, Math.max(0, W - w)),
      y: clamp(Math.round((H - h) / 2 + dy), 0, Math.max(0, H - h)), w, h,
    });
    if (opts.layout === 'default' && appId === 'player') {
      const x = Math.min(92, Math.max(8, W * 0.08));
      return { x, y: 6, w: Math.max(300, W - x - 10), h: Math.max(180, H - 14) };
    }
    switch (appId) {
      case 'browser': { const w = Math.min(Math.round(900 * k), Math.max(520, W - 56)), h = Math.min(Math.round(610 * k), Math.max(320, H - 42)); return { ...cx(w, h), x: clamp(Math.round((W - w) / 2), 10, Math.max(10, W - w - 10)) }; }
      case 'spreadsheet': { const w = Math.min(Math.round(860 * k), Math.max(520, W - 70)), h = Math.min(Math.round(540 * k), Math.max(320, H - 42)); return { ...cx(w, h, 24, 0) }; }
      case 'player': { const w = Math.min(Math.round(980 * k), Math.max(500, W * 0.88)), h = Math.min(Math.round(650 * k), Math.max(340, H * 0.9)); return { ...cx(w, h, 20, 0) }; }
      case 'charts': { const w = Math.min(Math.round(790 * k), Math.max(480, W * 0.72)), h = Math.min(Math.round(560 * k), Math.max(320, H * 0.82)); return { ...cx(w, h, 40, 0) }; }
      case 'files': { const w = Math.min(Math.round(790 * k), Math.max(480, W - 90)), h = Math.min(Math.round(520 * k), Math.max(300, H - 54)); return { ...cx(w, h, 10, 12) }; }
      case 'editor': { const w = Math.min(Math.round(780 * k), Math.max(480, W - 84)), h = Math.min(Math.round(540 * k), Math.max(320, H - 46)); return { ...cx(w, h, -10, 0) }; }
      case 'tasks': { const w = Math.min(Math.round(880 * k), Math.max(520, W - 62)), h = Math.min(Math.round(600 * k), Math.max(340, H - 34)); return { ...cx(w, h, 0, 0) }; }
      case 'settings': { const w = Math.min(Math.round(680 * k), Math.max(460, W - 100)), h = Math.min(Math.round(560 * k), Math.max(320, H - 60)); return { ...cx(w, h, 0, 0) }; }
      case 'widgets': { const w = Math.min(Math.round(560 * k), Math.max(420, W - 130)), h = Math.min(Math.round(640 * k), Math.max(340, H - 50)); return { ...cx(w, h, 30, 0) }; }
      case 'manual': { const w = Math.min(Math.round(820 * k), Math.max(480, W - 80)), h = Math.min(Math.round(620 * k), Math.max(320, H - 42)); return { ...cx(w, h, 0, 0) }; }
      default: { const w = Math.min(700, Math.max(400, W - 100)), h = Math.min(480, Math.max(280, H - 60)); return { ...cx(w, h) }; }
    }
  }
  findWindow(winId) {
    for (const sys of this.systems.values()) {
      const win = sys.windows.find((w) => w.id === winId);
      if (win) return { win, sys };
    }
    return null;
  }
  createWindow(sys, appId, opts = {}) {
    const sv = this.views.get(sys.id);
    if (!sv) return null;
    const meta = APP_META[appId] || { name: appId, icon: 'file' };
    const isSystem = appId === 'system';
    const isProjection = appId === 'projection';
    let winId = opts.winId || `w-${sys.id}-${sys.nextWindowSeq++}`;
    if (isProjection) {
      opts.bounds = opts.bounds || this.defaultBounds(sys, 'player', {});
    }
    if (isSystem) {
      // system windows use a stable id so snapshots/taskbars stay predictable
      winId = opts.winId || `sys:${opts.childSystemId}`;
      if (!sys.windows.some((w) => w.id === winId)) sys.nextWindowSeq = Math.max(sys.nextWindowSeq, 1);
    }
    let bounds = opts.bounds || this.defaultBounds(sys, appId, opts);
    if (opts.state === 'maximized') bounds = { x: 0, y: 0, w: this.wsSize(sys).W, h: this.wsSize(sys).H };
    const win = {
      id: winId, systemId: sys.id, appId, title: opts.title || (isProjection ? '跨层投送' : meta.name),
      state: opts.state === 'maximized' ? 'maximized' : (opts.state === 'minimized' ? 'minimized' : 'normal'),
      x: Math.round(bounds.x), y: Math.round(bounds.y), w: Math.max(120, Math.round(bounds.w)), h: Math.max(90, Math.round(bounds.h)),
      prevBounds: opts.prevBounds || null, prevState: opts.prevState || null,
      z: 0, createdSeq: ++sv.winSeq, appState: opts.appState || {},
      isSystemHost: isSystem, childSystemId: opts.childSystemId || null,
      isProjection,
      sourceSystemId: opts.sourceSystemId || null, sourceWindowId: opts.sourceWindowId || null, sourceAppId: opts.sourceAppId || null,
      sourceTitle: opts.sourceTitle || null,
      projection: null,
      closing: false,
    };
    // New windows come to the top of their system's stacking order.
    win.z = ++sys.zCounter;
    sys.windows.push(win);
    const wv = new WindowView(this, sv, win, { mount: opts.mount !== false, silent: opts.silent });
    this.windows.set(win.id, wv);
    if (!opts.silent && !isSystem) {
      // subtle lightweight entry motion handled by CSS
    }
    const raise = sys.wmSettings.stacking === 'focus' || true;
    if (!opts.noFocus && sys.isActive()) {
      this.activateWindow(win, { focusDom: opts.focusDom !== false, raise: true });
    } else {
      this._refreshSysFocusUI(sys);
    }
    sv.refreshTaskbar();
    if (!isSystem) this.notifyWindowManager(sys, 'spawn', { windowId: win.id, appId, state: win.state });
    if (!isSystem) this._updateAppSynthetic(sys, appId, true, win);
    this.saveStateDebounced();
    return win;
  }
  _updateAppSynthetic(sys, appId, opening, win = null) {
    // Service-backed apps have real scheduled processes.  Other apps get a
    // lightweight synthetic process row for the task manager.
    if (['player', 'charts', 'projection'].includes(appId)) return;
    const meta = APP_META[appId] || { name: appId };
    if (opening) {
      const openCount = sys.windows.filter((w) => w.appId === appId).length;
      if (openCount <= 1) sys.addSyntheticApp({ appId, name: meta.name, memoryKb: 420 + (appId === 'browser' ? 600 : 0) });
    } else {
      const still = sys.windows.some((w) => w.appId === appId && !w.closing);
      if (!still) sys.endSyntheticApp(appId);
    }
  }
  activateWindow(win, opts = {}) {
    if (!win) return;
    const sys = this.systems.get(win.systemId);
    if (!sys) return;
    if (win.isClosing) return;
    win.lastActiveAt = Date.now();
    if (win.appId === 'browser') { this.activeBrowserWindowId = win.id; }
    if (win.state === 'minimized' && opts.unminimize) this.restoreMinimized(win, opts);
    const sv = this.views.get(sys.id);
    const oldFocus = sys.focusedWindowId;
    if (oldFocus !== win.id) {
      const ae = document.activeElement;
      const wvNew = this.windows.get(win.id);
      if (ae && ae !== document.body && wvNew && !wvNew.el.contains(ae) && ae.closest && ae.closest('.app-window')) {
        // Only one application at a time may own keyboard focus.
        try { ae.blur(); } catch (e) { /* ignore */ }
      }
    }
    if (oldFocus !== win.id) sys.focusedWindowId = win.id;
    if (oldFocus !== win.id) this.notifyWindowManager(sys, 'focus', { windowId: win.id, from: oldFocus || null });
    if (opts.raise !== false && sys.wmSettings.stacking === 'focus') {
      const topZ = ++sys.zCounter;
      if (win.z !== topZ) { win.z = topZ; const wv = this.windows.get(win.id); if (wv) wv.el.style.zIndex = String(win.z + 10); }
    }
    // Focus the host window chain so nested windows visibly belong to the
    // focused branch, without stealing DOM focus from clicked inputs.
    if (!sys.isRoot) {
      const hostWin = sys.parent()?.windows.find((w) => w.isSystemHost && w.childSystemId === sys.id);
      if (hostWin) {
        const already = sys.parent().focusedWindowId === hostWin.id;
        if (!already) this.activateWindow(hostWin, { focusDom: false, raise: opts.raise });
      }
    }
    this._refreshSysFocusUI(sys);
    if (opts.focusDom) {
      const wv = this.windows.get(win.id);
      const active = document.activeElement;
      if (wv && !wv.el.contains(active)) {
        try { wv.el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      }
    }
  }
  _hostSystemWindow(sys) {
    if (!sys || sys.isRoot) return null;
    const parent = sys.parent();
    return parent ? parent.windows.find((w) => w.isSystemHost && w.childSystemId === sys.id) || null : null;
  }
  requestCloseWindow(win) {
    return this._closeWindowInteractive(win);
  }
  async _closeWindowInteractive(win) {
    if (!win || this.closingWindows.has(win.id)) return;
    const sys = this.systems.get(win.systemId);
    if (!sys) return;
    const wv = this.windows.get(win.id);
    if (!wv) return;
    if (win.isSystemHost) {
      const child = this.systems.get(win.childSystemId);
      if (!child) { this.removeWindow(win, { silent: true, skipProjection: true }); return; }
      const descendantCount = child.descendants().length;
      const sv = this.views.get(sys.id);
      const ans = await sv.modal({
        title: `停止并关闭 ${child.id}？`,
        message: `这会停止整棵子树中的 ${descendantCount + 1} 个系统、全部程序与窗口。已保存的文件和快照仍会保留在 ${sys.id} 中，之后可以从快照重新打开。`,
        icon: 'warning', danger: true,
        buttons: [{ label: '取消', value: null }, { label: '停止并关闭', value: 'close', primary: true, danger: true }],
      });
      if (ans === 'close') this.closeSystem(child);
      return;
    }
    if (win.isProjection) {
      this.cancelProjection(win, 'user');
      return;
    }
    this.closingWindows.add(win.id);
    let ok = true;
    try {
      if (wv.appView?.beforeClose) ok = await wv.appView.beforeClose('user');
    } catch (e) { console.warn(e); ok = true; }
    this.closingWindows.delete(win.id);
    if (!ok) return;
    if (this.windows.has(win.id)) this.removeWindow(win, { source: 'user-close' });
  }
  removeWindow(win, opts = {}) {
    if (!win) return;
    if (win.isProjection && !opts.skipProjection) {
      // Closing a projected frame only cancels that view; the source window
      // and its application processes keep running untouched.
      this.cancelProjection(win, opts.cancelReason || 'user');
      return;
    }
    const sys = this.systems.get(win.systemId);
    const wv = this.windows.get(win.id);
    const appView = wv?.appView;
    const appId = win.appId;
    if (win.projection && !opts.skipProjection) {
      // Source window went away: close its projection too.
      this.endProjectionForSource(win, opts.reason || '来源窗口已关闭，投送结束');
    }
    win.closing = true;
    if (wv) {
      try { wv.destroy(true); } catch (e) { console.warn(e); }
    }
    this.windows.delete(win.id);
    if (sys) {
      sys.windows = sys.windows.filter((w) => w.id !== win.id);
      if (sys.focusedWindowId === win.id) sys.focusedWindowId = null;
      const sv = this.views.get(sys.id);
      if (sv && !opts.silent) sv.refreshTaskbar();
      if (!['player', 'charts', 'projection'].includes(appId)) this._updateAppSynthetic(sys, appId, false);
    }
    if (sys) {
      if (sys.focusedWindowId === null) this.setFocusAfterRemoval(sys, win.id);
      else this._refreshSysFocusUI(sys);
    }
    if (sys) this.notifyWindowManager(sys, 'close', { windowId: win.id, appId });
    if (appId === 'browser' && this.activeBrowserWindowId === win.id) this.activeBrowserWindowId = null;
    for (const w of this.windows.values()) w.appView?.onExternalWindowClosed?.(win);
    this.refreshAllTasks();
    this.saveStateDebounced();
  }
  minimizeWindow(win) {
    if (!win || win.state === 'minimized') return;
    const sys = this.systems.get(win.systemId);
    win.prevState = win.state === 'maximized' ? 'maximized' : 'normal';
    win.state = 'minimized';
    if (sys) this.notifyWindowManager(sys, 'minimize', { windowId: win.id });
    const wv = this.windows.get(win.id);
    if (wv && document.activeElement && wv.el.contains(document.activeElement)) { try { document.activeElement.blur(); } catch (e) { /* ignore */ } }
    if (wv) wv.applyBounds(false);
    if (sys?.focusedWindowId === win.id) { sys.focusedWindowId = null; this.setFocusAfterRemoval(sys, win.id); }
    this.views.get(sys?.id)?.refreshTaskbar();
    this.saveStateDebounced();
  }
  restoreMinimized(win, opts = {}) {
    if (!win || win.state !== 'minimized') return;
    const sys = this.systems.get(win.systemId);
    const wasMax = win.prevState === 'maximized';
    win.state = wasMax ? 'maximized' : 'normal';
    if (sys) this.notifyWindowManager(sys, 'restore', { windowId: win.id });
    if (wasMax) { const { W, H } = this.wsSize(sys); win.x = 0; win.y = 0; win.w = W; win.h = H; }
    else if (win.prevBounds) { Object.assign(win, win.prevBounds); win.prevBounds = null; }
    win.prevState = null;
    const wv = this.windows.get(win.id);
    if (wv) { wv.applyBounds(false); wv.appView?.onRestored?.(); }
    this.activateWindow(win, { focusDom: !!opts.focusDom, raise: true, unminimize: false });
    this.views.get(sys?.id)?.refreshTaskbar();
    this.saveStateDebounced();
  }
  toggleMaximize(win) {
    if (!win || win.state === 'minimized') return;
    const sys = this.systems.get(win.systemId);
    if (!sys) return;
    if (win.state === 'maximized') {
      win.state = 'normal';
      if (win.prevBounds) { win.x = win.prevBounds.x; win.y = win.prevBounds.y; win.w = win.prevBounds.w; win.h = win.prevBounds.h; win.prevBounds = null; }
    } else {
      win.prevBounds = { x: win.x, y: win.y, w: win.w, h: win.h };
      const { W, H } = this.wsSize(sys);
      win.state = 'maximized'; win.x = 0; win.y = 0; win.w = W; win.h = H;
    }
    const wv = this.windows.get(win.id);
    if (wv) wv.applyBounds(true);
    this.notifyWindowManager(sys, 'state', { windowId: win.id, state: win.state });
    this.views.get(sys.id)?.refreshTaskbar();
    this.saveStateDebounced();
  }
  snapWindow(win, mode) {
    if (!win) return;
    const sys = this.systems.get(win.systemId);
    if (!sys) return;
    const { W, H } = this.wsSize(sys);
    if (mode === 'max') { if (win.state !== 'maximized') this.toggleMaximize(win); return; }
    if (!win.prevBounds) win.prevBounds = { x: win.x, y: win.y, w: win.w, h: win.h };
    if (win.state === 'maximized') win.state = 'normal';
    const gap = 4;
    if (mode === 'left') { win.x = gap; win.y = gap; win.w = Math.round((W - gap * 3) / 2); win.h = H - gap * 2; }
    else if (mode === 'right') { win.w = Math.round((W - gap * 3) / 2); win.x = W - win.w - gap; win.y = gap; win.h = H - gap * 2; }
    else if (mode === 'top') { win.state = 'maximized'; win.x = 0; win.y = 0; win.w = W; win.h = H; }
    const wv = this.windows.get(win.id);
    if (wv) wv.applyBounds(true);
    this.views.get(sys.id)?.refreshTaskbar();
    this.notify(sys, { title: `窗口已贴靠`, body: mode === 'left' ? '左半屏' : mode === 'right' ? '右半屏' : '最大化', type: 'info', silent: true });
    this.saveStateDebounced();
  }
  taskbarItemClick(win) {
    if (!win) return;
    const sys = this.systems.get(win.systemId);
    if (!sys) return;
    if (win.state === 'minimized') {
      this.restoreMinimized(win, { focusDom: true });
    } else if (sys.focusedWindowId === win.id) {
      this.minimizeWindow(win);
    } else {
      this.activateWindow(win, { focusDom: true, raise: true });
    }
  }
  updateWindowTitle(win, title) {
    if (!win) return;
    win.title = title;
    const wv = this.windows.get(win.id);
    if (wv) wv.setTitle(title);
    this.views.get(win.systemId)?.refreshTaskbar();
  }
  isWindowFocused(win) {
    if (!win || win.closing || win.state === 'minimized') return false;
    const sys = this.systems.get(win.systemId);
    if (!sys || sys.effectiveState() !== 'running' || sys.focusedWindowId !== win.id) return false;
    let cur = sys;
    while (cur && !cur.isRoot) {
      const parent = cur.parent();
      if (!parent || parent.effectiveState() !== 'running') return false;
      const host = parent.windows.find((w) => w.isSystemHost && w.childSystemId === cur.id);
      if (!host || host.closing || host.state === 'minimized' || parent.focusedWindowId !== host.id) return false;
      cur = parent;
    }
    return true;
  }
  focusWindowByDomClick(win) {
    if (win && win.state !== 'minimized' && !win.isClosing) this.activateWindow(win, { focusDom: false });
  }

  // ---------------------------------------------------------------------
  // Opening apps & files
  // ---------------------------------------------------------------------
  openApp(sys, appId, opts = {}) {
    if (!sys) return null;
    if (!sys.isActive() && !opts.force) {
      if (sys.kernelError) this.notify(sys.parent() || sys, { title: '无法启动应用', body: `${sys.id} 处于内核错误状态，请修复并重启。`, type: 'warning' });
      else this.notify(sys.parent() || sys, { title: '无法启动应用', body: `${sys.id} 当前已暂停或停止。`, type: 'warning' });
      return null;
    }
    if (appId === 'system-new') { this.createChild(sys); return null; }
    const allowed = sys.isRoot ? [...ROOT_APPS, 'player', 'charts'] : CHILD_APPS;
    if (!allowed.includes(appId)) {
      this.notify(sys, { title: '应用不可用', body: `当前系统没有提供 ${APP_META[appId]?.name || appId}。`, type: 'warning' });
      return null;
    }
    if (appId === 'spreadsheet') {
      return this.openSpreadsheet(sys, opts.filePath || null);
    }
    if (SINGLETON_APPS.has(appId)) {
      const existing = sys.windows.find((w) => w.appId === appId && !w.isProjection);
      if (existing) {
        if (existing.state === 'minimized') this.restoreMinimized(existing, { focusDom: true });
        else this.activateWindow(existing, { focusDom: true });
        if (appId === 'editor' && opts.filePath) existing && this.windows.get(existing.id)?.appView?.openFileInteractive?.(opts.filePath);
        if (appId === 'files' && opts.dir) this.openApp(sys, 'files', { ...opts, forceNew: true });
        return existing;
      }
    }
    if (appId === 'browser') return this.openBrowser(sys, opts);
    if (appId === 'player') return this.openPlayer(sys, opts);
    if (appId === 'charts') return this.openChart(sys, opts);
    if (appId === 'editor') return this.openEditor(sys, opts);
    if (appId === 'files') return this.openFiles(sys, opts);
    if (appId === 'tasks') return this.openTasks(sys, opts);
    if (appId === 'settings') return this.openSettings(sys, opts);
    if (appId === 'widgets') return this.openWidgets(sys, opts);
    if (appId === 'manual') return this.openManual(sys, opts);
    return null;
  }
  openFiles(sys, opts = {}) {
    return this.createWindow(sys, 'files', { appState: { path: normalizePath(opts.dir || '/Documents') }, ...opts, appIdOverride: undefined });
  }
  openEditor(sys, opts = {}) {
    return this.createWindow(sys, 'editor', { appState: { path: opts.filePath ? normalizePath(opts.filePath) : null, kernelFor: opts.kernelFor || null }, ...opts });
  }
  openTasks(sys, opts = {}) {
    return this.createWindow(sys, 'tasks', { appState: {}, ...opts });
  }
  openSettings(sys, opts = {}) {
    return this.createWindow(sys, 'settings', { appState: {}, ...opts });
  }
  openWidgets(sys, opts = {}) {
    return this.createWindow(sys, 'widgets', { appState: {}, ...opts });
  }
  openManual(sys, opts = {}) {
    return this.createWindow(sys, 'manual', { appState: { scroll: 0 }, ...opts });
  }
  openBrowser(sys, opts = {}) {
    return this.createWindow(sys, 'browser', { appState: { tabSeedUrl: opts.url || null }, ...opts });
  }
  handleBrowserNewTab(url) {
    // window.open / target=_blank inside a guest webview is routed here and
    // opens as a tab in the browser that most recently had focus.
    let wv = this.activeBrowserWindowId ? this.windows.get(this.activeBrowserWindowId) : null;
    if (!wv || wv.win?.appId !== 'browser' || wv.win?.isClosing) {
      wv = null;
      const candidates = [...this.windows.values()].filter((w) => w.win?.appId === 'browser' && !w.win?.isClosing);
      const sorted = candidates.sort((a, b) => (b.win.lastActiveAt || b.win.createdAt || 0) - (a.win.lastActiveAt || a.win.createdAt || 0));
      wv = sorted[0] || null;
    }
    if (wv?.appView?.openNewTabFromSite) {
      wv.appView.openNewTabFromSite(url);
      this.activeBrowserWindowId = wv.win.id;
      return wv.win.id;
    }
    const sys = this.root;
    if (!sys) return null;
    const win = this.openBrowser(sys, { url });
    return win ? win.id : null;
  }
  openPlayer(sys, opts = {}) {
    const appState = {
      scenePath: opts.scenePath ? normalizePath(opts.scenePath) : null,
      rehearsalPath: null, mode: opts.mode || 'show',
      defaultScene: !!opts.defaultScene,
    };
    if (opts.rehearsalPath) { appState.rehearsalPath = normalizePath(opts.rehearsalPath); appState.mode = 'replay'; }
    return this.createWindow(sys, 'player', {
      title: APP_META.player.name, appState, ...opts, layout: opts.layout || 'normal',
      focusDom: opts.focusDom !== false,
    });
  }
  openChart(sys, opts = {}) {
    return this.createWindow(sys, 'charts', { appState: {}, ...opts, focusDom: opts.focusDom !== false });
  }
  openSpreadsheet(sys, filePath) {
    if (!sys.isRoot) { this.notify(sys, { title: '仅根系统提供电子表格', body: '子系统请使用图表工作台从根系统工作簿读取数据。', type: 'info' }); return null; }
    const existing = sys.windows.find((w) => w.appId === 'spreadsheet');
    if (existing) {
      if (existing.state === 'minimized') this.restoreMinimized(existing, { focusDom: true });
      else this.activateWindow(existing, { focusDom: true });
      const wv = this.windows.get(existing.id);
      if (filePath && wv?.appView?.openPathInteractive) wv.appView.openPathInteractive(filePath, 'open');
      return existing;
    }
    return this.createWindow(sys, 'spreadsheet', { appState: { openPath: filePath || null }, focusDom: true });
  }
  openPath(sys, path, opts = {}) {
    const norm = normalizePath(path, opts.cwd || '/');
    if (!sys.vfs.exists(norm)) {
      this.notify(sys, { title: '无法打开', body: `路径不存在：${norm}`, type: 'warning' });
      return null;
    }
    const stat = sys.vfs.stat(norm);
    if (stat.type === 'dir') return this.openFiles(sys, { dir: norm });
    const ext = extName(norm);
    if (ext === '.sheet') return sys.isRoot ? this.openSpreadsheet(sys, norm) : this.notify(sys, { title: '没有关联应用', body: '电子表格仅由根系统提供。', type: 'info' });
    if (ext === '.scene') return this.openPlayer(sys, { scenePath: norm, mode: 'show' });
    if (ext === '.rehearsal') return this.openPlayer(sys, { rehearsalPath: norm, mode: 'replay' });
    if (ext === '.snapshot') {
      const win = this.openTasks(sys);
      this.notify(sys, { title: '快照文件', body: '在进程管理器的“快照与恢复”区域中恢复或分叉此快照。', type: 'info' });
      return win;
    }
    if (['.nprog', '.kernel', '.txt', '.md', '.json', '.log', '.nbyte'].includes(ext)) return this.openEditor(sys, { filePath: norm });
    return this.openEditor(sys, { filePath: norm });
  }
  openKernelEditor(childSys) {
    if (!childSys || childSys.isRoot) return null;
    const parent = childSys.parent();
    if (!parent || !parent.isActive()) {
      this.notify(parent || this.root, { title: '无法打开内核', body: '父系统当前不可操作。', type: 'warning' });
      return null;
    }
    const existing = parent.windows.find((w) => w.appId === 'editor');
    if (existing) {
      if (existing.state === 'minimized') this.restoreMinimized(existing, { focusDom: true });
      else this.activateWindow(existing, { focusDom: true });
      const wv = this.windows.get(existing.id);
      if (wv?.appView?.openFileInteractive) wv.appView.openFileInteractive(childSys.kernelPath, 'kernel');
      return existing;
    }
    return this.openEditor(parent, { filePath: childSys.kernelPath, kernelFor: childSys.id });
  }
  async openDesktopItem(sys, item) {
    if (!sys.isActive()) { this.notify(sys, { title: '系统未运行', body: '请先在父系统进程中继续或重启此系统。', type: 'warning' }); return; }
    if (item.app) await this.openApp(sys, item.app);
    else if (item.file) this.openPath(sys, item.file);
  }
  _cloneNodeIntoVfs(targetSys, srcNode, destPath, overwrite = false) {
    if (srcNode.type === 'file') {
      targetSys.vfs.writeFile(destPath, srcNode.content ?? '', { overwrite, meta: { mime: srcNode.mime, originalPath: srcNode.originalPath, trashedAt: srcNode.trashedAt } });
      return;
    }
    targetSys.vfs.mkdirp(destPath);
    for (const [name, child] of Object.entries(srcNode.children || {})) {
      this._cloneNodeIntoVfs(targetSys, child, joinPath(destPath, name), true);
    }
  }
  async copyFileAcrossSystems(srcSysId, srcPath, targetSys, destDir, opts = {}) {
    const srcSys = this.systems.get(srcSysId);
    if (!srcSys || !targetSys) return { ok: false, error: '系统不存在' };
    if (!srcSys.vfs.exists(srcPath)) { this.notify(targetSys, { title: '复制失败', body: `来源不存在：${srcPath}`, type: 'error' }); return { ok: false }; }
    const srcNode = srcSys.vfs.getNode(srcPath);
    const srcStat = srcSys.vfs.stat(srcPath);
    const sizeKb = srcStat.size / 1024;
    const destDirNorm = normalizePath(destDir || '/Documents');
    if (!targetSys.vfs.isDir(destDirNorm)) targetSys.vfs.mkdirp(destDirNorm);
    const base = baseName(srcPath);
    const ext = srcNode.type === 'file' ? extName(base) : '';
    const stem = srcNode.type === 'file' && ext ? base.slice(0, -ext.length) : base;
    let destPath = joinPath(destDirNorm, base);
    if (!targetSys.canStoreKb(sizeKb + 0.5)) {
      const msg = `目标系统 ${targetSys.id} 的存储配额不足（需要 ${fmtKB(sizeKb)}，剩余 ${fmtKB(Math.max(0, targetSys.config.storageLimitKB - targetSys.storageUsedKb()))}）。`;
      this.notify(targetSys, { title: '跨层复制失败', body: msg, type: 'error' });
      if (opts.interactive) targetSys.id && this.views.get(targetSys.id)?.toast('跨层复制失败', 'error', msg);
      return { ok: false, error: '存储配额不足' };
    }
    if (srcSys.id === targetSys.id && srcPath === destPath) {
      destPath = joinPath(destDirNorm, `副本 - ${base}`);
    }
    if (targetSys.vfs.exists(destPath)) {
      const sv = this.views.get(targetSys.id);
      const autoOverwrite = targetSys.fileSettings?.confirm_drop === false;
      const choice = autoOverwrite ? 'overwrite' : await sv.modal({
        title: '目标已存在同名项目', icon: 'warning',
        message: `将 ${srcSys.id}:${srcPath} 复制到 ${targetSys.id}:${destDirNorm}\n“${base}” 已存在。请选择取消、保留两者或确认覆盖。`,
        buttons: [{ label: '取消', value: null }, { label: '保留两者', value: 'rename' }, { label: '覆盖', value: 'overwrite', primary: true, danger: true }],
      });
      if (choice === null) return { ok: false, canceled: true };
      if (choice === 'rename') {
        let i = 2, name = `${stem} (${i})${ext}`;
        while (targetSys.vfs.exists(joinPath(destDirNorm, name))) name = `${stem} (${++i})${ext}`;
        destPath = joinPath(destDirNorm, name);
      } else if (choice === 'overwrite') {
        try { targetSys.vfs.remove(destPath); } catch (e) { /* ignore */ }
      }
    }
    try {
      this._cloneNodeIntoVfs(targetSys, deepClone(srcNode), destPath, true);
      targetSys.chargeAppWork('files', Math.max(1, Math.ceil(sizeKb / 2)));
      const destName = baseName(destPath);
      this.notify(targetSys, { title: '跨层文件传递完成', body: `${srcSys.id}:${srcPath} → ${targetSys.id}:${destPath}（独立副本，${fmtKB(sizeKb)}）`, type: 'success' });
      this.onFileChanged(targetSys, destPath);
      for (const wv of this.windows.values()) if (wv.win.systemId === targetSys.id && wv.win.appId === 'files') wv.appView?.refresh();
      this.refreshAllTasks();
      this.saveStateDebounced();
      return { ok: true, path: destPath };
    } catch (e) {
      this.notify(targetSys, { title: '跨层复制失败', body: String(e.message || e), type: 'error' });
      return { ok: false, error: String(e.message || e) };
    }
  }

  // ---------------------------------------------------------------------
  // Cross-layer projection
  // ---------------------------------------------------------------------
  projectWindow(sourceWin, targetSysId) {
    const srcSys = this.systems.get(sourceWin?.systemId);
    const target = this.systems.get(targetSysId);
    if (!srcSys || !target) return { ok: false, error: '系统不存在' };
    if (!['player', 'charts'].includes(sourceWin.appId)) return { ok: false, error: '只有播放器与图表工作台可以投送' };
    const ancestors = srcSys.ancestors();
    if (!ancestors.includes(target)) return { ok: false, error: '只能投送到祖先桌面' };
    if (!target.isActive()) {
      this.notify(srcSys, { title: '投送失败', body: `${target.id} 当前已暂停或停止。`, type: 'warning' });
      return { ok: false, error: '目标桌面不可操作' };
    }
    if (sourceWin.projection) {
      const { win } = this.findWindow(sourceWin.projection.windowId) || {};
      if (win) {
        const tSys = this.systems.get(win.systemId);
        if (win.state === 'minimized') this.restoreMinimized(win, { focusDom: true });
        else this.activateWindow(win, { focusDom: true });
        this.notify(tSys || target, { title: '投送已存在', body: '每个源窗口至多对应一个投送窗口，已聚焦现有投送。', type: 'info', silent: true });
        return { ok: true, existing: true, win };
      }
      sourceWin.projection = null;
    }
    if (!srcSys.isActive()) {
      this.notify(srcSys, { title: '投送失败', body: '源系统当前已暂停或停止。', type: 'warning' });
      return { ok: false, error: '源系统未运行' };
    }
    const srcMeta = APP_META[sourceWin.appId];
    const title = `投送 · ${srcMeta.name} · ${srcSys.id}`;
    const appState = {};
    if (sourceWin.appId === 'player') appState.kind = 'player';
    if (sourceWin.appId === 'charts') appState.kind = 'charts';
    const win = this.createWindow(target, 'projection', {
      title, appState,
      sourceSystemId: srcSys.id, sourceWindowId: sourceWin.id, sourceAppId: sourceWin.appId, sourceTitle: sourceWin.title,
      bounds: {
        x: clamp(80 + (target.windows.filter((w) => w.appId === 'projection').length * 26), 10, Math.max(10, this.wsSize(target).W - 520)),
        y: clamp(56 + (target.windows.filter((w) => w.appId === 'projection').length * 22), 10, Math.max(10, this.wsSize(target).H - 380)),
        w: clamp(Math.round(this.wsSize(target).W * 0.56), 420, 1900),
        h: clamp(Math.round(this.wsSize(target).H * 0.68), 300, 1350),
      },
      focusDom: true,
    });
    sourceWin.projection = { targetSystemId: target.id, windowId: win.id };
    this.notify(target, { title: '收到跨层投送', body: `来自 ${srcSys.id} 的${srcMeta.name}；内容计算仍归属源系统。`, type: 'success', silent: true });
    this.refreshAllTasks();
    this.saveStateDebounced();
    // The source view needs its project button refreshed if needed
    this.windows.get(sourceWin.id)?.refreshChrome?.();
    return { ok: true, win };
  }
  forwardProjectionInput(projWin, action, payload) {
    if (!projWin || !projWin.isProjection) return false;
    const srcSys = this.systems.get(projWin.sourceSystemId);
    const srcWin = srcSys?.windows.find((w) => w.id === projWin.sourceWindowId);
    if (!srcSys || !srcWin) {
      this.cancelProjection(projWin, 'source-gone');
      return false;
    }
    if (!srcSys.isActive()) {
      this.notify(this.systems.get(projWin.systemId), { title: '投送内容已冻结', body: '源系统或其祖先已暂停，外框仍可操作。', type: 'info', silent: true });
      return false;
    }
    const wv = this.windows.get(srcWin.id);
    if (!wv?.appView?.forwardInput) return false;
    return wv.appView.forwardInput(action, payload, 'projection');
  }
  cancelProjection(projWin, reason = 'user') {
    if (!projWin || !projWin.isProjection) return;
    const targetSys = this.systems.get(projWin.systemId);
    const srcSys = this.systems.get(projWin.sourceSystemId);
    const srcWin = srcSys?.windows.find((w) => w.id === projWin.sourceWindowId);
    if (srcWin && srcWin.projection && srcWin.projection.windowId === projWin.id) srcWin.projection = null;
    if (this.windows.has(projWin.id)) {
      const wv = this.windows.get(projWin.id);
      if (wv) { projWin.closing = true; try { wv.destroy(true); } catch (e) { /* ignore */ } }
      this.windows.delete(projWin.id);
    }
    if (targetSys) targetSys.windows = targetSys.windows.filter((w) => w.id !== projWin.id);
    if (targetSys) {
      const sv = this.views.get(targetSys.id);
      if (sv) sv.refreshTaskbar();
      this.setFocusAfterRemoval(targetSys, projWin.id);
      if (reason === 'user') this.notify(targetSys, { title: '已取消投送', body: '源应用与源窗口继续运行，可再次投送。', type: 'info' });
      else if (reason === 'source-closed') this.notify(targetSys, { title: '投送已结束', body: '来源窗口已关闭或源应用已结束。', type: 'warning' });
      else if (reason === 'source-paused') this.notify(targetSys, { title: '投送已结束', body: '源系统已停止。', type: 'warning' });
    }
    if (srcWin) this.windows.get(srcWin.id)?.refreshChrome?.();
    this.refreshAllTasks();
    this.saveStateDebounced();
  }
  endProjectionForSource(sourceWin, message = '来源窗口已关闭，投送结束') {
    if (!sourceWin?.projection) return;
    const projId = sourceWin.projection.windowId;
    sourceWin.projection = null;
    const found = this.findWindow(projId);
    if (!found) return;
    const projWin = found.win;
    const targetSys = this.systems.get(projWin.systemId);
    const wv = this.windows.get(projWin.id);
    if (wv) { projWin.closing = true; try { wv.destroy(true); } catch (e) { /* ignore */ } }
    this.windows.delete(projWin.id);
    if (targetSys) {
      targetSys.windows = targetSys.windows.filter((w) => w.id !== projWin.id);
      const sv = this.views.get(targetSys.id);
      if (sv) sv.refreshTaskbar();
      this.setFocusAfterRemoval(targetSys, projWin.id);
      this.notify(targetSys, { title: '投送已结束', body: message, type: 'warning' });
    }
    this.refreshAllTasks();
    this.saveStateDebounced();
  }
  endProjectionsFromSubtree(rootId, message = '源系统已停止，投送结束') {
    const ids = new Set([rootId, ...this.descendantIds(rootId)]);
    const projWins = [];
    for (const sys of this.systems.values()) {
      for (const w of sys.windows) if (w.isProjection && ids.has(w.sourceSystemId)) projWins.push(w);
    }
    for (const p of projWins) {
      const srcSys = this.systems.get(p.sourceSystemId);
      const srcWin = srcSys?.windows.find((w) => w.id === p.sourceWindowId);
      if (srcWin && srcWin.projection?.windowId === p.id) srcWin.projection = null;
      this.cancelProjection(p, 'source-paused');
    }
  }
  reconcileProjections() {
    // Drop links to dead windows and re-link frames whose source exists again
    // after a snapshot restore (logical window identity is preserved).
    const projectionByKey = new Map();
    for (const sys of this.systems.values()) {
      for (const w of sys.windows) {
        if (!w.isProjection) continue;
        const src = this.systems.get(w.sourceSystemId)?.windows.find((sw) => sw.id === w.sourceWindowId);
        if (!src) { this.cancelProjection(w, 'source-gone'); continue; }
        projectionByKey.set(w.sourceWindowId, w);
      }
    }
    for (const sys of this.systems.values()) {
      for (const w of sys.windows) {
        if (!w.isProjection && ['player', 'charts'].includes(w.appId)) {
          const p = projectionByKey.get(w.id);
          if (p && (!w.projection || w.projection.windowId === p.id)) w.projection = { targetSystemId: p.systemId, windowId: p.id };
          else if (!p) w.projection = null;
        }
      }
    }
  }
  // ---------------------------------------------------------------------
  // Snapshot API
  // ---------------------------------------------------------------------
  snapshotData(child) {
    const systems = {};
    const order = [];
    for (const s of child.subtreeSystems()) {
      systems[s.id] = s.toJSON();
      order.push(s.id);
    }
    return {
      format: 'nested-snapshot-v1', version: 1,
      meta: {
        rootId: child.id, parentId: child.parentId, rootName: child.name,
        createdAt: nowMs(), virtualTime: child.clock, order,
        counts: { systems: order.length, processes: Object.values(systems).reduce((n, s) => n + s.processes.length, 0), windows: Object.values(systems).reduce((n, s) => n + s.windows.length, 0) },
      },
      systems, order,
    };
  }
  async createSnapshot(child) {
    const parent = child?.parent();
    if (!parent) return { ok: false, error: '根系统不能创建快照' };
    if (!parent.isActive()) return { ok: false, error: '父系统当前不可操作' };
    const data = this.snapshotData(child);
    const text = JSON.stringify(data);
    const sizeKb = byteLength(text) / 1024;
    if (!parent.canStoreKb(sizeKb + 4)) {
      this.notify(parent, { title: '快照失败', body: '父系统存储配额不足。', type: 'error' });
      return { ok: false, error: '存储配额不足' };
    }
    const seq = (parent.snapshotSeq || 0) + 1;
    parent.snapshotSeq = seq;
    const fileName = `${child.id}-${String(seq).padStart(3, '0')}.snapshot`;
    const path = `/Snapshots/${fileName}`;
    parent.vfs.mkdirp('/Snapshots');
    parent.vfs.writeFile(path, text, { overwrite: true });
    parent.chargeAppWork(Math.ceil(sizeKb / 3) + 3);
    this.notify(parent, { title: '快照已保存', body: `${path} · ${data.meta.counts.systems} 个系统 · ${sizeKb.toFixed(1)} KB`, type: 'success' });
    this.saveStateDebounced();
    this.refreshAllTasks();
    for (const wv of this.windows.values()) if (wv.win.systemId === parent.id && wv.win.appId === 'tasks') wv.appView?.refreshSnapshots?.();
    return { ok: true, path, data, sizeKb };
  }
  listSnapshots(parent) {
    const out = [];
    try {
      if (!parent.vfs.exists('/Snapshots')) return out;
      for (const e of parent.vfs.list('/Snapshots')) {
        if (e.type !== 'file' || !e.name.endsWith('.snapshot')) continue;
        try {
          const data = JSON.parse(parent.vfs.readFile(e.path));
          if (data.format !== 'nested-snapshot-v1') continue;
          out.push({ path: e.path, name: e.name, size: e.size, modifiedAt: e.modifiedAt, meta: data.meta || {}, data });
        } catch (err) { /* skip corrupt */ }
      }
    } catch (e) { /* ignore */ }
    out.sort((a, b) => (b.modifiedAt || 0) - (a.modifiedAt || 0));
    return out;
  }
  async loadSnapshotForRestore(parent, filePath) {
    try {
      const text = parent.vfs.readFile(filePath);
      const data = JSON.parse(text);
      if (data.format !== 'nested-snapshot-v1' || !data.systems || !data.order) throw new Error('不是合法的 NestedOS 快照');
      return data;
    } catch (e) {
      this.notify(parent, { title: '快照损坏', body: String(e.message || e), type: 'error' });
      return null;
    }
  }
  // Remap a snapshot for a fork with fresh system identities.
  remapForkSnapshot(snap, parent) {
    const map = {};
    const oldOrder = snap.order.slice();
    for (const oldId of oldOrder) map[oldId] = 'inner-' + (++this.systemsSerial);
    const newOrder = oldOrder.map((id) => map[id]);
    const systems = {};
    // window id maps per old system
    const winMapBySys = {};
    for (const oldId of oldOrder) {
      const src = deepClone(snap.systems[oldId]);
      const newId = map[oldId];
      const isRootOfFork = oldId === snap.meta.rootId;
      src.id = newId;
      src.parentId = isRootOfFork ? parent.id : map[src.parentId];
      src.name = `星环 ${newId}`;
      src.children = (src.children || []).map((c) => map[c] || c);
      src.isRoot = false;
      // New window identities for the cloned instance.
      const winMap = {};
      const oldWins = src.windows || [];
      const newWins = [];
      oldWins.forEach((w, i) => {
        const nid = `w-${newId}-${i + 1}`;
        winMap[w.id] = nid;
        w.id = nid;
        w.systemId = newId;
        newWins.push(w);
      });
      src.windows = newWins;
      src.nextWindowSeq = newWins.length + 1;
      src.carrierPid = null;
      winMapBySys[oldId] = winMap;
      systems[newId] = src;
    }
    // Now remap all references using maps.
    for (const oldId of oldOrder) {
      const newId = map[oldId];
      const s = systems[newId];
      // procs
      for (const p of s.processes) {
        if (p.kind === 'carrier' && p.targetSystemId) p.targetSystemId = map[p.targetSystemId] || p.targetSystemId;
        if (p.appWindowId && winMapBySys[oldId]?.[p.appWindowId]) p.appWindowId = winMapBySys[oldId][p.appWindowId];
      }
      // windows
      for (const w of s.windows) {
        if (w.isProjection) {
          if (map[w.sourceSystemId]) {
            const oldSrc = w.sourceSystemId;
            w.sourceSystemId = map[oldSrc];
            if (w.sourceWindowId && winMapBySys[oldSrc]?.[w.sourceWindowId]) w.sourceWindowId = winMapBySys[oldSrc][w.sourceWindowId];
          } else {
            // external source outside fork: invalid for an internal projection; drop it
            w._dropProjection = true;
          }
          if (w.appState) delete w.appState.kind;
        }
        if (w.isSystemHost && w.childSystemId) {
          const newChild = map[w.childSystemId] || w.childSystemId;
          w.childSystemId = newChild;
          w.title = `${newChild} · 星环 ${newChild}`;
        }
        if (w.projection) {
          if (map[w.projection.targetSystemId] && w.projection.windowId) {
            const oldTarget = w.projection.targetSystemId;
            w.projection.targetSystemId = map[oldTarget];
            // projection window id was remapped in target system
            const oldProjWinId = w.projection.windowId;
            const targetSrc = deepClone(snap.systems[oldTarget]);
            // find old projection window index by matching id in cloned? Use reverse lookup:
            // We recorded winMapBySys[oldTarget][oldWinId]; but we mutated copied windows, not original. Recompute from snap order.
            const targetWinMap = this._winMapFor(oldOrder, oldTarget, map, snap);
            if (targetWinMap[oldProjWinId]) w.projection.windowId = targetWinMap[oldProjWinId];
            else w.projection = null;
          } else {
            // external projection target: fork starts without projection
            w.projection = null;
          }
        }
      }
      if (s.focusedWindowId && winMapBySys[oldId]?.[s.focusedWindowId]) s.focusedWindowId = winMapBySys[oldId][s.focusedWindowId];
      // remove dropped projections
      s.windows = s.windows.filter((w) => !w._dropProjection);
    }
    return { systems, order: newOrder, rootNewId: map[snap.meta.rootId], oldToNew: map };
  }
  _winMapFor(oldOrder, oldTargetId, sysMap, snap) {
    if (this._forkWinMaps && this._forkWinMaps[oldTargetId]) return this._forkWinMaps[oldTargetId];
    const map = {};
    (snap.systems[oldTargetId]?.windows || []).forEach((w, i) => { map[w.id] = `w-${sysMap[oldTargetId]}-${i + 1}`; });
    return map;
  }

  async restoreSnapshot(parent, filePath, mode = 'restore') {
    const snap = await this.loadSnapshotForRestore(parent, filePath);
    if (!snap) return { ok: false };
    if (!parent.isActive()) {
      this.notify(parent, { title: '无法恢复快照', body: '当前系统不可操作。', type: 'warning' });
      return { ok: false };
    }
    const oldRootId = snap.meta.rootId;
    const existing = this.systems.get(oldRootId);
    const canRestoreOriginal = mode === 'restore' && existing && existing.parentId === parent.id;
    try {
      if (canRestoreOriginal) {
        return this._restoreSnapshotInPlace(parent, existing, snap, filePath);
      }
      return this._forkSnapshot(parent, snap, filePath, mode);
    } catch (e) {
      console.error('restoreSnapshot', e);
      this.notify(parent, { title: '恢复快照失败', body: String(e.message || e), type: 'error' });
      return { ok: false, error: String(e.message || e) };
    }
  }
  _notifyChartsRestored(systems) {
    for (const sData of Object.values(systems)) {
      const restoredSubs = new Map();
      for (const w of sData.windows || []) {
        if (w.appId === 'charts' && w.appState) {
          const a = w.appState;
          const oldSub = a.subscriptionId || a.restoredSubscriptionId || a.rawData?.subscriptionId || null;
          if (oldSub) restoredSubs.set(w.id, oldSub);
          a.restoredSubscriptionId = oldSub;
          w.appState.connectionState = 'restored';
          w.appState.subscriptionId = null;
          w.appState.pendingConnect = null;
          if (a.dataJob && a.dataJob.kind === 'receive') {
            a.dataJob.restored = true;
            if (!a.dataJob.payload.subscriptionId && oldSub) a.dataJob.payload.subscriptionId = oldSub;
          } else a.dataJob = null;
          if (a.viewJob && a.viewJob.kind === 'update') {
            a.viewJob.restored = true;
            if (a.viewJob.payload) {
              a.viewJob.payload.restoredFromSnapshot = true;
              if (!a.viewJob.payload.subscriptionId && oldSub) a.viewJob.payload.subscriptionId = oldSub;
            }
          } else a.viewJob = null;
          w.appState.connectionNotice = '已恢复，待重新连接';
        }
      }
      for (const p of sData.processes || []) {
        if (p.kind === 'service' && p.serviceRole === 'chart.data') {
          const oldSub = restoredSubs.get(p.appWindowId);
          // Keep complete data versions already delivered to this subsystem
          // (they resume computing the cached chart after restore); drop
          // transient control commands tied to the old root connection.
          p.messages = (p.messages || []).filter((m) => m.type === 'chart.data' && m.payload && (!oldSub || m.payload.subscriptionId === oldSub));
        }
      }
    }
  }
  _detachOldSubtree(oldRoot, parent, opts = {}) {
    const ids = new Set(oldRoot.subtreeSystems().map((s) => s.id));
    // Subscriptions originating in the old subtree must be released.
    this.dataService.unsubscribeSubtree(oldRoot.id);
    // End projections whose *target* is in the old subtree but source outside?
    // Target ancestor projections live outside; source windows inside may return.
    if (opts.endExternalFromSubtree) this.endProjectionsFromSubtree(oldRoot.id, '源系统已恢复为快照');
    const oldHostWin = parent.windows.find((w) => w.isSystemHost && w.childSystemId === oldRoot.id);
    const oldBounds = oldHostWin ? { x: oldHostWin.x, y: oldHostWin.y, w: oldHostWin.w, h: oldHostWin.h } : null;
    const oldState = oldHostWin?.state === 'minimized' ? 'minimized' : oldHostWin?.state || 'normal';
    const oldPrev = oldHostWin ? { prevBounds: oldHostWin.prevBounds, prevState: oldHostWin.prevState } : {};
    if (oldHostWin) {
      const wv = this.windows.get(oldHostWin.id);
      if (wv) wv.destroy(true);
      parent.windows = parent.windows.filter((w) => w.id !== oldHostWin.id);
    }
    // destroy any other window views in the subtree
    for (const id of ids) {
      const s = this.systems.get(id);
      if (!s) continue;
      for (const win of [...s.windows]) {
        const wv = this.windows.get(win.id);
        if (wv) wv.destroy(true);
        this.windows.delete(win.id);
      }
    }
    // remove systems and carriers
    for (const id of ids) this.systems.delete(id);
    parent.children = parent.children.filter((id) => !ids.has(id));
    parent.processes = parent.processes.filter((p) => !(p.kind === 'carrier' && ids.has(p.targetSystemId)));
    return { oldBounds, oldState, oldPrev, oldHostWin };
  }
  async _restoreSnapshotInPlace(parent, oldRoot, snap, filePath) {
    // Snapshot relationships refer to the old parent.  For an imported snapshot
    // restored under a new parent, remap root's parentId to this parent.
    const old = this._detachOldSubtree(oldRoot, parent, { endExternalFromSubtree: false });
    this._notifyChartsRestored(snap.systems);
    const systems = {};
    for (const id of snap.order) {
      const data = deepClone(snap.systems[id]);
      if (id === snap.meta.rootId) data.parentId = parent.id;
      const sys = new SystemRuntime(this, data);
      systems[id] = sys;
      this.systems.set(id, sys);
    }
    const newRoot = systems[snap.meta.rootId];
    newRoot.parentId = parent.id;
    parent.children.push(newRoot.id);
    parent.addCarrier(newRoot);
    // Rebuild UI
    const bounds = old.oldBounds || this._defaultHostBounds(parent);
    const state = old.oldBounds ? (old.oldState === 'minimized' ? 'normal' : old.oldState) : 'normal';
    this._attachSubtreeViews(parent, newRoot, { bounds, state, prevBounds: old.oldPrev?.prevBounds || null, prevState: old.oldPrev?.prevState || null });
    // Mark system root mode etc.; charts restored message
    for (const id of snap.order) this._updateSystemStateUI(systems[id], true);
    this.reconcileProjections();
    this._markRestoredChartsViews(newRoot);
    this.refreshAllTasks();
    // Remove snapshot's dataChart pending messages copied into new processes
    this.saveStateDebounced();
    this.notify(parent, { title: '已恢复快照', body: `${newRoot.id} 恢复到 ${snap.meta.createdAt ? new Date(snap.meta.createdAt).toLocaleString('zh-CN') : '保存时点'}；图表连接需重新建立。`, type: 'success' });
    for (const wv of this.windows.values()) if (wv.win.appId === 'tasks' && wv.win.systemId === parent.id) wv.appView?.refreshSnapshots?.();
    return { ok: true, rootId: newRoot.id, mode: 'restore' };
  }
  _defaultHostBounds(parent) {
    const sv = this.views.get(parent.id);
    const W = sv?.wsEl.clientWidth || 1000, H = sv?.wsEl.clientHeight || 650;
    const insetX = Math.min(86, Math.max(12, Math.round(W * 0.08)));
    return { x: insetX, y: 14, w: Math.max(360, W - insetX - 18), h: Math.max(220, H - 62) };
  }
  async _forkSnapshot(parent, snap, filePath, mode) {
    const remapped = this.remapForkSnapshot(snap, parent);
    const map = remapped.oldToNew;
    this._notifyChartsRestored(remapped.systems);
    const systems = {};
    for (const newId of remapped.order) {
      const data = remapped.systems[newId];
      const sys = new SystemRuntime(this, data);
      systems[newId] = sys;
      this.systems.set(newId, sys);
    }
    // Kernel source files inside cloned parents and the parent FS for root.
    const newRoot = systems[remapped.rootNewId];
    const rootSrc = snap.systems[snap.meta.rootId].kernelSource || KERNEL_SOURCE;
    parent.vfs.mkdirp('/Kernels');
    const rootSrcPath = `/Kernels/${newRoot.id}.kernel`;
    parent.vfs.writeFile(rootSrcPath, rootSrc, { overwrite: true });
    newRoot.kernelPath = rootSrcPath;
    for (const oldId of snap.order) {
      const newId = map[oldId];
      const sys = systems[newId];
      for (const cid of sys.children) {
        const child = systems[cid];
        if (!child) continue;
        const srcOld = snap.systems[oldId].children?.findIndex((x) => map[x] === cid);
        // Find old child id by reverse map
        const oldChildId = Object.keys(map).find((k) => map[k] === cid);
        const childSrc = snap.systems[oldChildId]?.kernelSource || KERNEL_SOURCE;
        sys.vfs.mkdirp('/Kernels');
        const kp = `/Kernels/${cid}.kernel`;
        sys.vfs.writeFile(kp, childSrc, { overwrite: true });
        child.kernelPath = kp;
      }
    }
    // Root's carrier is owned by parent (outside snapshot).
    parent.addCarrier(newRoot);
    // External projections inside a fork are dropped; internal ones are remapped.
    for (const sys of Object.values(systems)) {
      for (const w of sys.windows) {
        if (w.isProjection && w.sourceSystemId && !systems[w.sourceSystemId]) {
          // external source: projection no longer linked for fork; leave app to show ended
        }
      }
    }
    parent.children.push(newRoot.id);
    const baseBounds = this._defaultHostBounds(parent);
    const bounds = { ...baseBounds, x: clamp(baseBounds.x + 26, 8, Math.max(8, this.wsSize(parent).W - 360)), y: clamp(baseBounds.y + 22, 8, Math.max(8, this.wsSize(parent).H - 220)) };
    this._attachSubtreeViews(parent, newRoot, { bounds, state: 'normal' });
    this.reconcileProjections();
    this._markRestoredChartsViews(newRoot);
    for (const sys of Object.values(systems)) { this._updateSystemStateUI(sys, true); this.refreshAllTasks(); }
    this.refreshAllTasks();
    this.saveStateDebounced();
    this.notify(parent, { title: '已分叉新子树', body: `从 ${filePath} 创建独立子树 ${newRoot.id}；原子树保持不变。`, type: 'success' });
    for (const wv of this.windows.values()) if (wv.win.appId === 'tasks' && wv.win.systemId === parent.id) wv.appView?.refreshSnapshots?.();
    return { ok: true, rootId: newRoot.id, mode: 'fork' };
  }
  _markRestoredChartsViews(root) {
    for (const wv of this.windows.values()) {
      if (wv.win.appId === 'charts' && this.isSystemInSubtree(wv.win.systemId, root.id)) {
        wv.appView?.onRestored?.();
      }
    }
  }
  _attachSubtreeViews(parent, newRoot, opts = {}) {
    // 1. create the new system's host window in its parent.
    this.createSystemHostWindow(parent, newRoot, { bounds: opts.bounds, state: opts.state, prevBounds: opts.prevBounds, prevState: opts.prevState, winId: `sys:${newRoot.id}` });
    // 2. create all windows recorded in every system of the subtree in BFS order.
    const queue = [newRoot];
    const seen = new Set();
    while (queue.length) {
      const sys = queue.shift();
      if (seen.has(sys.id)) continue;
      seen.add(sys.id);
      const sv = this.views.get(sys.id);
      if (!sv) continue;
      const winDescriptors = sys.windows.slice();
      // Host windows first so child desktops exist before app windows mount.
      winDescriptors.sort((a, b) => (b.isSystemHost ? 1 : 0) - (a.isSystemHost ? 1 : 0) || a.createdSeq - b.createdSeq);
      for (const w of winDescriptors) {
        if (w.id === `sys:${sys.id}`) continue; // this node's own host window belongs to its parent
        if (this.windows.has(w.id)) continue;
        const wv = new WindowView(this, sv, w, { mount: true, silent: true, fromRestore: true });
        this.windows.set(w.id, wv);
        if (w.isSystemHost && w.childSystemId) {
          const c = this.systems.get(w.childSystemId);
          if (c) queue.push(c);
        }
        if (w.appId !== 'system') this._updateAppSynthetic(sys, w.appId, true);
      }
      sv.refreshTaskbar();
    }
    // 3. focus according to saved state and refresh UI.
    for (const sys of seen.size ? [newRoot, ...newRoot.descendants()] : []) {
      const sv = this.views.get(sys.id);
      if (!sv) continue;
      const focused = sys.windows.find((w) => w.id === sys.focusedWindowId && w.state !== 'minimized');
      if (focused) this.activateWindow(focused, { focusDom: false });
      else {
        const cand = sys.windows.filter((w) => w.state !== 'minimized').sort((a, b) => b.z - a.z)[0];
        if (cand) this.activateWindow(cand, { focusDom: false });
      }
      sv.refreshLive(true);
    }
  }
  // ---------------------------------------------------------------------
  // Process manager actions and runtime bridge
  // ---------------------------------------------------------------------
  serviceUnit(sys, proc) {
    if (proc.serviceRole === 'sys.window-manager' || proc.serviceRole === 'sys.file-manager') {
      if (!proc.messages.length) return false;
      const m = proc.messages.shift();
      proc.lastEvent = { type: m.type, at: sys.clock };
      if (!Array.isArray(proc.eventLog)) proc.eventLog = [];
      proc.eventLog.push({
        at: Number((sys.clock || 0).toFixed(3)),
        type: m.type,
        payload: m.payload && typeof m.payload === 'object' ? m.payload : { value: m.payload },
      });
      if (proc.eventLog.length > 16) proc.eventLog.splice(0, proc.eventLog.length - 16);
      proc.remaining = Math.max(0, proc.messages.length);
      return proc.messages.length > 0;
    }
    const wv = this.windows.get(proc.appWindowId);
    if (!wv || !wv.appView || typeof wv.appView.workUnit !== 'function') return false;
    return wv.appView.workUnit(proc, sys);
  }
  _sendToSystemService(sys, role, type, payload) {
    if (!sys) return false;
    const p = sys.processes.find((q) => q.kind === 'service' && q.serviceRole === role && !['ended', 'error'].includes(q.status));
    if (!p) return false;
    return sys.sendServiceMessage(null, p.pid, type, payload || {});
  }
  notifyWindowManager(sys, type, detail = {}) {
    return this._sendToSystemService(sys, 'sys.window-manager', 'wm.event', { type, ...detail, at: Number((sys.clock || 0).toFixed(3)) });
  }
  notifyFileManager(sys, type, detail = {}) {
    return this._sendToSystemService(sys, 'sys.file-manager', 'fm.event', { type, ...detail, at: Number((sys.clock || 0).toFixed(3)) });
  }
  onProcessEnded(sys, proc, reason) {
    const wv = proc.appWindowId ? this.windows.get(proc.appWindowId) : null;
    if (wv?.appView?.closing) return;
    if (wv && wv.appView?.onProcessEnded) {
      try { wv.appView.onProcessEnded(proc, reason); } catch (e) { console.warn(e); }
    }
    const win = wv?.win;
    if (win && !win.closing && !this.closingWindows.has(win.id)) {
      if (proc.kind === 'service' && ['player.timeline', 'player.scene', 'player.fx'].includes(proc.serviceRole)) {
        this.notify(sys, { title: '播放器进程已结束', body: `${proc.name} 已结束，源窗口关闭，投送随之取消。`, type: 'warning' });
        this.removeWindow(win, { source: 'process-ended', reason: '源应用已结束，投送结束' });
      } else if (proc.kind === 'service' && ['chart.data', 'chart.view'].includes(proc.serviceRole)) {
        this.notify(sys, { title: '图表进程已结束', body: `${proc.name} 已结束，图表窗口关闭。`, type: 'warning' });
        this.removeWindow(win, { source: 'process-ended', reason: '源应用已结束，投送结束' });
      }
    }
    this.refreshAllTasks();
  }
  onProgramOutput(sys, proc, line) {
    for (const wv of this.windows.values()) {
      if (wv.win.systemId === sys.id && wv.win.appId === 'editor') wv.appView?.onProgramOutput?.(proc, line);
    }
  }
  onFileChanged(sys, path) {
    this._pendingFileRefresh = true;
    for (const wv of this.windows.values()) {
      if (wv.win.systemId === sys.id && wv.win.appId === 'files') wv.appView?.scheduleRefresh?.();
      if (wv.win.systemId === sys.id && wv.win.appId === 'editor') wv.appView?.onExternalFileChange?.(path);
    }
  }
  getFlightSensors(sys, proc) {
    const wv = this.windows.get(proc.appWindowId);
    if (!wv?.appView?.getSensorsForFlight) return null;
    return wv.appView.getSensorsForFlight();
  }
  setFlightControl(sys, proc, ctrl) {
    const wv = this.windows.get(proc.appWindowId);
    if (!wv?.appView?.setControlFromFlight) return false;
    return wv.appView.setControlFromFlight(ctrl);
  }
  processAction(sys, proc, action) {
    if (!proc) return;
    if (action === 'suspend') {
      if (proc.kind === 'app') { this.notify(sys, { title: '无法挂起', body: '应用宿主进程由所属系统管理，请挂起对应服务进程或子系统。', type: 'warning' }); return; }
      sys.suspendProcess(proc.pid);
      this.notify(sys, { title: '已挂起进程', body: `${proc.name}（PID ${proc.pid}）保留执行状态，消息继续排队。`, type: 'info', silent: true });
    } else if (action === 'resume') {
      sys.resumeProcess(proc.pid);
    } else if (action === 'kill') {
      if (proc.kind === 'app') { this._killSyntheticApp(sys, proc); }
      else if (proc.kind === 'carrier') {
        const child = this.systems.get(proc.targetSystemId);
        if (child) this.stopSystem(child, 'carrier-ended');
      } else sys.killProcess(proc.pid, 'killed-by-user');
    }
    this.refreshAllTasks();
    this.saveStateDebounced();
  }
  _killSyntheticApp(sys, proc) {
    const appId = proc.appId;
    const wins = sys.windows.filter((w) => w.appId === appId && !w.isProjection);
    for (const w of wins) {
      if (appId === 'browser') this.removeWindow(w, { source: 'process-ended' });
      else this.removeWindow(w, { source: 'process-ended' });
    }
    sys.endSyntheticApp(appId);
    proc.exitReason = 'killed';
    this.notify(sys, { title: '应用已结束', body: `${APP_META[appId]?.name || appId} 的窗口与进程已结束。`, type: 'warning' });
  }
  refreshAllTasks() {
    for (const wv of this.windows.values()) {
      if (wv.win.appId === 'tasks') wv.appView?.scheduleRefresh?.();
    }
  }

  // ---------------------------------------------------------------------
  // Tick & rendering
  // ---------------------------------------------------------------------
  startTick() {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => this.tick(), TICK_MS);
  }
  tick() {
    if (!this.root || this.resetting) return;
    try {
      this.root.tick(TICK_DT);
      this.dataService.flushPending();
      this.tickWidgets();
    } catch (e) {
      console.error('[tick] simulation error', e);
    }
    this._tickCount++;
    const now = performance.now();
    // per-tick light UI updates
    for (const wv of this.windows.values()) {
      try { wv.tickUi(now, this._tickCount); } catch (e) { /* keep tick alive */ }
    }
    for (const sv of this.views.values()) {
      try { sv.refreshLive(false); } catch (e) { /* ignore */ }
    }
    // 30fps-ish 2D/3D paint
    if (now - this.lastFrameAt >= 28 || now < this.lastFrameAt) {
      this.lastFrameAt = now;
      // Bounded paint budget: when many independent 3D/chart views are
      // visible at once, rotate through them across ticks instead of letting
      // GPU compositing stall virtual-time scheduling. Cached static views
      // cost ~0ms, so ordinary desktops still redraw every active view.
      const list = [...this.windows.values()].filter((wv) => wv.win && wv.win.state !== 'minimized');
      const n = list.length;
      if (n) {
        let cursor = this._renderCursor || 0;
        if (cursor >= n) cursor = 0;
        let spent = 0;
        for (let k = 0; k < n; k++) {
          const idx = (cursor + k) % n;
          const t0 = performance.now();
          try { list[idx].renderFrame(now); } catch (e) { console.warn('renderFrame', e); }
          spent += performance.now() - t0;
          if (spent > 18 && k < n - 1) { this._renderCursor = (idx + 1) % n; break; }
          if (k === n - 1) this._renderCursor = 0;
        }
      }
    }
    if (this._pendingFileRefresh && now - (this._lastUiSlow || 0) > 500) {
      this._pendingFileRefresh = false; this._lastUiSlow = now;
      this.rootView?.refreshIcons();
      for (const sv of this.views.values()) sv.refreshIcons();
    }
  }

  // ---------------------------------------------------------------------
  // Pointer helpers shared by views
  // ---------------------------------------------------------------------
  wsPointer(wsEl, e) {
    const r = wsEl.getBoundingClientRect();
    const W = wsEl.clientWidth || 1, H = wsEl.clientHeight || 1;
    const sx = r.width > 0 ? r.width / W : 1, sy = r.height > 0 ? r.height / H : 1;
    return { x: (e.clientX - r.left) / sx, y: (e.clientY - r.top) / sy, sx, sy, W, H };
  }
  closeAllPopups(except = null) {
    for (const sv of this.views.values()) sv.closePopups(except);
    this.activePopup = null;
  }
  setActivePopup(sv, name) {
    for (const v of this.views.values()) if (v !== sv) v.closePopups();
    this.activePopup = { sysId: sv.sys.id, name };
  }
  showDragShield(on) {
    if (this.dragShield) this.dragShield.classList.toggle('active', !!on);
  }
  // Called by app views that need a direct async prompt from their system
  async prompt(sys, opts) {
    const sv = this.views.get(sys.id);
    if (!sv) return null;
    return sv.modal({ buttons: [{ label: '取消', value: null }, { label: '确定', value: 'ok', primary: true }], ...opts });
  }

  // ---------------------------------------------------------------------
  // Benchmark / automation API
  // ---------------------------------------------------------------------
  installBench() {
    const os = this;
    window.bench = {
      version: 1,
      ready: async () => {
        for (let i = 0; i < 80; i++) {
          if (os.loaded && os.root && os.rootView) break;
          await new Promise((r) => setTimeout(r, 50));
        }
        await waitPaint(60);
        return true;
      },
      reset: async () => { await os.benchReset(); return true; },
      inspect: () => os.benchInspect(),
      // Small helper surface beyond the required API, useful for developers.
      openApp: (sysId, appId) => { const s = os.systems.get(sysId); const w = s ? os.openApp(s, appId) : null; return w ? w.id : null; },
      screenshotTargets: () => [...os.windows.values()].length,
    };
  }
  async benchReset() {
    this.resetting = true;
    try {
      await window.nestedHost.resetState();
      this.settings = deepClone(DEFAULT_SETTINGS);
      this.systemsSerial = 0; this.orderSerial = 0;
      this.uiScale = 1;
      this.dataService = new DataService(this);
      this.assets = { ...this.assets };
      await this.buildFromPersistedOrSeed(false);
      this.applyRootSettings(false);
      this.saveStateNow();
      await waitPaint(60);
    } finally {
      this.resetting = false;
    }
  }
  benchInspect() {
    const systems = [];
    for (const sys of this.allSystemsOrdered()) {
      systems.push({
        id: sys.id, parentId: sys.parentId, name: sys.isRoot ? (this.settings.systemName || sys.name) : sys.name,
        state: sys.effectiveState(), ownState: sys.kernelError ? 'error' : sys.mode, depth: sys.depth(),
        clock: Number((sys.clock || 0).toFixed(3)), effectiveBudget: sys.isRoot ? sys.config.totalBudget : Math.min(sys.config.totalBudget, sys.config.parentGrant),
        scheduler: sys.isRoot ? 'round-robin' : (sys.kernelSettings.scheduler || 'round-robin'),
        kernelPath: sys.kernelPath, kernelError: sys.kernelError ? sys.kernelError.message : null,
        processCount: sys.processes.filter((p) => !['ended', 'error'].includes(p.status)).length,
      });
    }
    const windows = [];
    for (const sys of this.allSystemsOrdered()) {
      for (const w of sys.windows) {
        windows.push({
          id: w.id, systemId: w.systemId, appId: w.appId, title: w.title, state: w.state,
          x: Math.round(w.x), y: Math.round(w.y), w: Math.round(w.w), h: Math.round(w.h),
          focused: sys.focusedWindowId === w.id,
          ...(w.isSystemHost ? { childSystemId: w.childSystemId } : {}),
          ...(w.isProjection ? { sourceSystemId: w.sourceSystemId, sourceWindowId: w.sourceWindowId, sourceAppId: w.sourceAppId } : {}),
        });
      }
    }
    const browsers = [];
    for (const tab of this.browserTabs.values()) {
      const wv = this.windows.get(tab.windowId);
      if (!wv) continue;
      browsers.push({ windowId: tab.windowId, tabId: tab.tabId, url: tab.url, loadState: tab.loadState, title: tab.title, error: tab.error || null });
    }
    const players = [];
    const charts = [];
    for (const wv of this.windows.values()) {
      const win = wv.win;
      const app = wv.appView;
      if (!app) continue;
      if (win.appId === 'player' && app.inspectPlayer) {
        const info = app.inspectPlayer();
        if (info) players.push(info);
      }
      if (win.appId === 'charts' && app.inspectChart) {
        const info = app.inspectChart();
        if (info) charts.push(info);
      }
    }
    const projections = [];
    for (const wv of this.windows.values()) {
      const w = wv.win;
      if (!w.isProjection) continue;
      const srcSys = this.systems.get(w.sourceSystemId);
      projections.push({
        windowId: w.id, systemId: w.systemId, sourceSystemId: w.sourceSystemId, sourceWindowId: w.sourceWindowId,
        sourceAppId: w.sourceAppId, state: w.state,
        sourceSystemState: srcSys ? srcSys.effectiveState() : 'closed',
      });
    }
    return { version: 1, systems, windows, browsers, players, charts, projections };
  }
}

// ---------------------------------------------------------------------------
// SystemView: desktop, icons, taskbar, start menu, tray, overlays, modals
// ---------------------------------------------------------------------------
class SystemView {
  constructor(os, sys, opts = {}) {
    this.os = os;
    this.sys = sys;
    this.isRoot = !!opts.isRoot || sys.isRoot;
    this.container = opts.container;
    this.hostWin = opts.hostWin || null; // WindowView for child systems
    this.hostWinDesc = opts.hostWinDesc || null;
    this.winSeq = 0;
    this.iconEls = new Map();
    this.selectedIcons = new Set();
    this._lastEff = null;
    this._lastErr = null;
    this._lastClockMinute = null;
    this._lastUnread = -1;
    this._ro = null;
    this.wsEl = null;
    this.taskbarEl = null;
    this.startMenuEl = null;
    this.trayEl = null;
    this.contextMenuEl = null;
    this.projectMenuEl = null;
    this.modalLayerEl = null;
    this.toastLayerEl = null;
    this.errorScreenEl = null;
    this.stateVeilEl = null;
    this.snapPreviewEl = null;
    this._modals = [];
  }
  destroy() {
    if (this._ro) { try { this._ro.disconnect(); } catch (e) { /* ignore */ } this._ro = null; }
    if (this.desktopEl && this.desktopEl.parentNode) this.desktopEl.parentNode.removeChild(this.desktopEl);
    this.iconEls.clear();
    this.wsEl = null;
  }
  _taskbarH() { return this.isRoot ? TASKBAR_ROOT : TASKBAR_CHILD; }
  mount() {
    const sys = this.sys;
    const el = h('div', {
      class: `sys-desktop ${this.isRoot ? 'root-desktop' : 'child-desktop'}`,
      testid: 'os-desktop', dataset: { systemId: sys.id, depth: String(sys.depth()), ...(!this.isRoot && this.hostWinDesc ? { windowId: this.hostWinDesc.id } : {}) },
      style: { '--taskbar-h': this._taskbarH() + 'px' },
    });
    this.desktopEl = el;
    el.innerHTML = `
      <div class="sys-wallpaper" aria-hidden="true"></div>
      <div class="desktop-atmosphere" aria-hidden="true"></div>
      <div class="sys-workspace" data-system-id="${sys.id}">
        <div class="desktop-icons" role="group" aria-label="桌面图标"></div>
        <div class="desktop-grid-glow" aria-hidden="true"></div>
        <div class="snap-preview" aria-hidden="true"></div>
      </div>
      <div class="sys-taskbar" data-system-id="${sys.id}"></div>
      <div class="start-menu" data-testid="start-menu" data-system-id="${sys.id}" hidden></div>
      <div class="tray-panel" data-system-id="${sys.id}" hidden></div>
      <div class="state-veil" hidden></div>
      <div class="kernel-error-screen" data-testid="kernel-error" hidden></div>
      <div class="sys-toast-layer" aria-live="polite"></div>
      <div class="sys-modal-layer"></div>
    `;
    this.container.appendChild(el);
    this.wsEl = el.querySelector('.sys-workspace');
    this.iconsEl = el.querySelector('.desktop-icons');
    this.taskbarEl = el.querySelector('.sys-taskbar');
    this.startMenuEl = el.querySelector('.start-menu');
    this.trayEl = el.querySelector('.tray-panel');
    this.snapPreviewEl = el.querySelector('.snap-preview');
    this.stateVeilEl = el.querySelector('.state-veil');
    this.errorScreenEl = el.querySelector('.kernel-error-screen');
    this.toastLayerEl = el.querySelector('.sys-toast-layer');
    this.modalLayerEl = el.querySelector('.sys-modal-layer');
    this.applyWallpaper();
    this.buildTaskbar();
    this.buildStartMenu();
    this.buildTrayPanel();
    this.refreshIcons();
    this._bindWorkspace();
    this._ro = new ResizeObserver(() => {
      if (!this.wsEl) return;
      const W = this.wsEl.clientWidth, H = this.wsEl.clientHeight;
      if (W > 10 && H > 10) this.os.onSystemWorkspaceResize(this.sys);
    });
    try { this._ro.observe(this.wsEl); } catch (e) { /* ignore */ }
    this.refreshLive(true);
  }
  applyWallpaper() {
    if (!this.desktopEl) return;
    let wp = this.sys.ui?.wallpaper;
    if (this.isRoot) wp = this.os.settings.wallpaper || 'aurora-lake.svg';
    if (!wp) wp = CHILD_WALLPAPERS[(this.sys.createdOrder || 0) % CHILD_WALLPAPERS.length];
    const wEl = this.desktopEl.querySelector('.sys-wallpaper');
    if (wEl) wEl.style.backgroundImage = `url("/assets/wallpapers/${wp}")`;
    // Distinct accent hue per system while sharing the design language.
    const hues = ['139,108,255', '70,213,255', '255,190,77', '255,111,159', '64,220,156', '255,146,84'];
    const rgb = this.isRoot ? null : hues[(this.sys.createdOrder || 0) % hues.length];
    if (rgb) {
      this.desktopEl.style.setProperty('--sys-accent', `rgb(${rgb})`);
      this.desktopEl.style.setProperty('--sys-accent-rgb', rgb);
    } else {
      const acc = ACCENTS[this.os.settings.accent] || ACCENTS.violet;
      this.desktopEl.style.setProperty('--sys-accent', acc.color);
      this.desktopEl.style.setProperty('--sys-accent-rgb', acc.rgb);
    }
  }
  // ----- desktop icons -------------------------------------------------
  iconItems() {
    const sys = this.sys;
    if (this.isRoot) {
      return [
        { app: 'files', label: '文件管理器', icon: 'files', badge: 'blue' },
        { app: 'spreadsheet', label: '电子表格', icon: 'spreadsheet', badge: 'green' },
        { app: 'browser', label: 'Chromium 浏览器', icon: 'browser', badge: 'cyan' },
        { app: 'widgets', label: '小组件', icon: 'widgets', badge: 'amber' },
        { app: 'tasks', label: '任务管理器', icon: 'tasks', badge: 'coral' },
        { app: 'settings', label: '设置', icon: 'settings', badge: 'slate' },
        { app: 'manual', label: '操作说明', icon: 'manual', badge: 'violet' },
        { app: 'system-new', label: '启动子系统', icon: 'system', badge: 'stack' },
        { file: '/Demo/sample.sheet', label: 'sample.sheet', icon: 'sheet', badge: 'green-file' },
        { file: '/Demo/helicopter-24.scene', label: 'helicopter-24.scene', icon: 'scene', badge: 'gold-file' },
      ];
    }
    return [
      { app: 'player', label: '三维播放器', icon: 'player', badge: 'gold' },
      { app: 'charts', label: '图表工作台', icon: 'charts', badge: 'cyan' },
      { app: 'files', label: '文件管理', icon: 'files', badge: 'blue' },
      { app: 'tasks', label: '进程管理', icon: 'tasks', badge: 'coral' },
    ];
  }
  refreshIcons() {
    if (!this.iconsEl) return;
    const sys = this.sys;
    const items = this.iconItems();
    clear(this.iconsEl);
    this.iconEls.clear();
    this.iconsEl.classList.toggle('two-col', this.isRoot && items.length > 5);
    for (const item of items) {
      const badgeName = item.app ? ((APP_META[item.app] && APP_META[item.app].badge) || item.badge) : 'file';
      const ic = h('div', {
        class: 'desktop-icon', testid: 'desktop-icon', tabindex: 0, role: 'button',
        dataset: {
          systemId: sys.id,
          ...(item.app ? { appId: item.app } : {}),
          ...(item.file ? { filePath: item.file } : {}),
        },
        attrs: { 'aria-label': item.label, title: item.label },
      });
      const badge = h('div', {
        class: `icon-badge dd-badge ${item.app ? 'app-badge badge-' + badgeName : 'file-badge kind-' + (item.icon || 'file')}`,
        html: icon(item.icon || fileIconName(item.file)),
      });
      const label = h('div', { class: 'desktop-icon-label', text: item.label });
      ic.append(badge, label);
      ic.addEventListener('click', (e) => {
        e.stopPropagation();
        this._selectIcon(ic, e.ctrlKey || e.metaKey);
      });
      ic.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        this.os.openDesktopItem(sys, item);
      });
      ic.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.os.openDesktopItem(sys, item); }
      });
      ic.addEventListener('contextmenu', (e) => {
        e.preventDefault(); e.stopPropagation();
        this.os.closeAllPopups();
        this.showIconContextMenu(item, ic, e);
      });
      this.iconEls.set(item.app ? 'app:' + item.app : 'file:' + item.file, ic);
      this.iconsEl.appendChild(ic);
    }
  }
  _selectIcon(el, multi) {
    if (!multi) {
      for (const e of this.selectedIcons) e.classList.remove('selected');
      this.selectedIcons.clear();
    }
    if (this.selectedIcons.has(el)) { el.classList.remove('selected'); this.selectedIcons.delete(el); }
    else { el.classList.add('selected'); this.selectedIcons.add(el); }
    this._lastSelectedIcon = el;
  }
  showIconContextMenu(item, el, e) {
    const p = { x: e.clientX, y: e.clientY };
    const r = this.wsEl.getBoundingClientRect();
    const pos = { x: p.x - r.left, y: p.y - r.top };
    const items = [{ label: '打开', icon: 'open', action: () => this.os.openDesktopItem(this.sys, item) }];
    if (item.file) {
      items.push({ separator: true });
      items.push({
        label: '重命名…', icon: 'edit', action: async () => {
          const cur = baseName(item.file);
          const val = await this.modal({
            title: '重命名', message: `位于 ${dirName(item.file)}`, icon: 'edit', input: { value: cur, label: '新名称' },
            buttons: [{ label: '取消', value: null }, { label: '重命名', value: 'ok', primary: true }],
          });
          if (val !== null && String(val).trim()) this._renameFile(item.file, String(val).trim());
        },
      });
      items.push({
        label: '删除', icon: 'delete', danger: true, action: async () => {
          const ok = await this.modal({
            title: '删除文件？', message: `${item.file} 将移入回收站，可从文件管理器的回收站还原。`, icon: 'trash', danger: true,
            buttons: [{ label: '取消', value: null }, { label: '移入回收站', value: 'ok', primary: true, danger: true }],
          });
          if (ok === 'ok') this._trashFile(item.file);
        },
      });
      items.push({
        label: '属性', icon: 'info', action: () => {
          try {
            const st = this.sys.vfs.stat(item.file);
            if (st) this.modal({ title: '属性', message: `${st.name}\n类型：${st.type === 'dir' ? '文件夹' : '文件'}\n路径：${st.path}\n大小：${fmtBytes(st.size)}\n修改时间：${fmtDate(st.modifiedAt)}`, icon: 'info', buttons: [{ label: '关闭', value: 'ok', primary: true }] });
          } catch (err) { /* ignore */ }
        },
      });
    }
    this.showContextMenu(items, pos.x, pos.y);
  }
  _renameFile(path, newName) {
    try {
      const to = joinPath(dirName(path), newName);
      if (this.sys.vfs.exists(to)) { this.toast('同名文件已存在', 'warning'); return; }
      this.sys.vfs.rename(path, to);
      this.os.notify(this.sys, { title: '已重命名', body: `${baseName(path)} → ${newName}`, type: 'success', silent: true });
      this.os.onFileChanged(this.sys, to);
      this.refreshIcons();
      this.os.saveStateDebounced();
    } catch (e) { this.toast('重命名失败：' + e.message, 'error'); }
  }
  _trashFile(path) {
    try {
      if (this.sys.vfs.isDir(path)) { this.toast('暂不支持在桌面删除文件夹', 'warning'); return; }
      const content = this.sys.vfs.readFile(path);
      this.sys.vfs.mkdirp('/Trash');
      let name = baseName(path);
      let tp = joinPath('/Trash', name);
      let i = 1;
      while (this.sys.vfs.exists(tp)) { tp = joinPath('/Trash', `${name}.${i++}`); }
      const parent = this.sys.vfs.getNode(dirName(path));
      this.sys.vfs.writeFile(tp, content, { overwrite: true, meta: { originalPath: path, trashedAt: nowMs(), mime: this.sys.vfs.getNode(path)?.mime } });
      this.sys.vfs.remove(path);
      this.os.notify(this.sys, { title: '文件已移入回收站', body: `${path} → ${tp}（可还原）`, type: 'info', silent: true });
      this.os.onFileChanged(this.sys, tp);
      this.refreshIcons();
      this.os.saveStateDebounced();
    } catch (e) { this.toast('删除失败：' + e.message, 'error'); }
  }
  _bindWorkspace() {
    this.wsEl.addEventListener('pointerdown', (e) => {
      const t = e.target;
      const ownWin = t.closest('.app-window');
      if (ownWin && this.wsEl.contains(ownWin)) return;
      if (t.closest('.context-menu') || t.closest('.project-menu') || t.closest('.desktop-icon')) return;
      // blank desktop click: deselect icons, drop focus
      for (const el of this.selectedIcons) el.classList.remove('selected');
      this.selectedIcons.clear();
      this.closePopups();
      if (this.sys.focusedWindowId) {
        this.sys.focusedWindowId = null;
        this.os._refreshSysFocusUI(this.sys);
      }
    });
    this.wsEl.addEventListener('contextmenu', (e) => {
      const t = e.target;
      const ownWin = t.closest('.app-window');
      if (ownWin && this.wsEl.contains(ownWin)) return;
      if (t.closest('.desktop-icon')) return;
      e.preventDefault();
      this.os.closeAllPopups();
      const p = this.os.wsPointer(this.wsEl, e);
      this.showDesktopContextMenu(p.x, p.y);
    });
    // Custom window-manager hit rule: bottom-up dispatch can be selected by
    // editing /System/window-manager.nprog and restarting the system.
    this.wsEl.addEventListener('pointerdown', (e) => {
      if (this.sys.wmSettings.hit !== 'bottom-up') return;
      if (e.button !== 0) return;
      const domWin = e.target.closest('.app-window');
      if (!domWin || domWin.dataset.windowId?.startsWith('sys:')) return;
      const p = this.os.wsPointer(this.wsEl, e);
      const cands = this.sys.windows.filter((w) => w.state !== 'minimized' && ['normal', 'maximized'].includes(w.state))
        .sort((a, b) => a.z - b.z);
      for (const w of cands) {
        if (p.x >= w.x && p.x <= w.x + w.w && p.y >= w.y && p.y <= w.y + w.h) {
          if (w.id !== domWin.dataset.windowId) {
            e.stopPropagation(); e.preventDefault();
            this.os.activateWindow(w, { focusDom: true });
            const wv = this.os.windows.get(w.id);
            if (wv) {
              const localX = e.clientX - wv.el.getBoundingClientRect().left;
              const localY = e.clientY - wv.el.getBoundingClientRect().top;
              const el = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest && x.closest(`[data-window-id="${CSS.escape(w.id)}"]`)).find(Boolean);
              if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: e.clientX, clientY: e.clientY, button: 0 }));
            }
          }
          break;
        }
      }
    }, true);
  }
  // ----- taskbar -------------------------------------------------------
  pinnedApps() {
    return this.isRoot ? ['files', 'spreadsheet', 'browser', 'editor'] : ['files', 'editor', 'player', 'charts'];
  }
  buildTaskbar() {
    const sys = this.sys;
    const tb = this.taskbarEl;
    clear(tb);
    const start = h('button', {
      class: 'start-toggle', testid: 'start-toggle', dataset: { systemId: sys.id }, attrs: { 'aria-label': '打开开始菜单', title: '开始' },
      html: `<span class="start-logo"><span class="start-logo-core">N</span></span>`,
    });
    start.addEventListener('click', (e) => { e.stopPropagation(); this.toggleStartMenu(); });
    const pinned = h('div', { class: 'taskbar-pinned' });
    this.pinnedEl = pinned;
    const running = h('div', { class: 'taskbar-items', attrs: { 'aria-label': '运行中的窗口' } });
    this.runningEl = running;
    const tray = h('div', { class: 'taskbar-tray' });
    if (this.isRoot) {
      const wt = h('button', {
        class: 'tray-btn widget-toggle', testid: 'widgets-toggle', dataset: { systemId: sys.id },
        attrs: { 'aria-label': '打开小组件面板', title: '小组件面板' }, html: icon('widgets'),
      });
      wt.addEventListener('click', (e) => { e.stopPropagation(); this.os.openApp(sys, 'widgets'); });
      tray.appendChild(wt);
    }
    const newSys = h('button', {
      class: 'tray-btn new-system-btn', testid: 'system-new', dataset: { systemId: sys.id },
      attrs: { 'aria-label': '新建直属子系统', title: '新建直属子系统' },
    });
    newSys.innerHTML = `${icon('plus')}<span>子系统</span>`;
    newSys.addEventListener('click', (e) => { e.stopPropagation(); this.os.createChild(sys); });
    tray.appendChild(newSys);
    const quickBtn = h('button', {
      class: 'tray-btn tray-quick-btn', attrs: { 'aria-label': '快捷设置与系统托盘', title: '网络 · 音量 · 快捷设置' },
      html: `<span class="quick-icons">${icon('wifi')}${icon('volume')}${icon('battery')}</span>`,
    });
    quickBtn.addEventListener('click', (e) => { e.stopPropagation(); this.toggleTrayPanel(); });
    tray.appendChild(quickBtn);
    const clock = h('button', { class: 'tray-clock', attrs: { 'aria-label': '系统时钟' } });
    this.clockEl = clock;
    clock.addEventListener('click', (e) => { e.stopPropagation(); this.toggleTrayPanel(); });
    tray.appendChild(clock);
    const notif = h('button', {
      class: 'tray-btn notifications-btn', testid: 'notifications-toggle', dataset: { systemId: sys.id },
      attrs: { 'aria-label': '通知中心', title: '通知中心' }, html: icon('bell'),
    });
    this.notifBadgeEl = h('span', { class: 'notif-badge', hidden: true });
    notif.appendChild(this.notifBadgeEl);
    notif.addEventListener('click', (e) => { e.stopPropagation(); this.toggleTrayPanel(true); });
    tray.appendChild(notif);
    tb.append(start, pinned, running, tray);
    this.refreshPinned();
  }
  refreshPinned() {
    if (!this.pinnedEl) return;
    clear(this.pinnedEl);
    for (const appId of this.pinnedApps()) {
      const meta = APP_META[appId];
      const b = h('button', {
        class: 'pin-btn', title: meta.name, attrs: { 'aria-label': '打开' + meta.name },
        dataset: { pinApp: appId, systemId: this.sys.id },
      });
      b.innerHTML = `<span class="icon-badge pin-badge badge-${meta.badge}">${icon(meta.icon)}</span>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.os.openApp(this.sys, appId); });
      this.pinnedEl.appendChild(b);
    }
  }
  refreshTaskbar() {
    if (!this.runningEl) return;
    const sys = this.sys;
    clear(this.runningEl);
    const wins = sys.windows.slice().sort((a, b) => (a.isSystemHost ? 0 : 1) - (b.isSystemHost ? 0 : 1) || a.createdSeq - b.createdSeq);
    for (const w of wins) {
      const meta = APP_META[w.appId] || { name: w.title, icon: 'file', badge: 'slate' };
      const active = sys.focusedWindowId === w.id && w.state !== 'minimized';
      const item = h('button', {
        class: `taskbar-item ${active ? 'active' : ''} ${w.state === 'minimized' ? 'minimized' : ''} ${w.isSystemHost ? 'sys-item' : ''}`,
        testid: 'taskbar-item', dataset: { windowId: w.id, systemId: sys.id, appId: w.appId, state: w.state },
        attrs: { 'aria-label': `${w.title}${w.state === 'minimized' ? '（已最小化）' : ''}`, title: w.title },
      });
      const ic = h('span', { class: `icon-badge task-badge badge-${w.isSystemHost ? 'stack' : (meta.badge || 'slate')}`, html: icon(w.isSystemHost ? 'system' : (meta.icon || 'file')) });
      const lab = h('span', { class: 'task-label', text: w.isSystemHost ? (w.childSystemId || w.title) : w.title });
      item.append(ic, lab);
      if (w.isProjection) item.classList.add('projection-item');
      item.addEventListener('click', (e) => { e.stopPropagation(); this.os.taskbarItemClick(w); });
      item.addEventListener('contextmenu', (e) => {
        e.preventDefault(); e.stopPropagation();
        const p = this.os.wsPointer(this.wsEl, e);
        this.showTaskbarContextMenu(w, p.x, p.y);
      });
      this.runningEl.appendChild(item);
    }
  }
  showTaskbarContextMenu(win, x, y) {
    const items = [];
    if (!win.isSystemHost) {
      items.push({ label: win.state === 'minimized' ? '恢复' : '切换最小化', icon: 'minimize', action: () => this.os.taskbarItemClick(win) });
      if (win.state !== 'minimized') items.push({ label: win.state === 'maximized' ? '还原大小' : '最大化', icon: 'maximize', action: () => this.os.toggleMaximize(win) });
      if (win.isProjection) {
        items.push({ label: '打开来源窗口', icon: 'external', action: () => {
          const srcSys = this.os.systems.get(win.sourceSystemId);
          const src = srcSys?.windows.find((w) => w.id === win.sourceWindowId);
          if (src) this.os.activateWindow(src, { focusDom: true, unminimize: true });
        }});
        items.push({ separator: true });
        items.push({ label: '取消投送', icon: 'close', action: () => this.os.cancelProjection(win, 'user') });
      } else {
        items.push({ separator: true });
        items.push({ label: '关闭窗口', icon: 'close', danger: true, action: () => this.os.requestCloseWindow(win) });
      }
    } else {
      const child = this.os.systems.get(win.childSystemId);
      items.push({ label: '聚焦子系统桌面', icon: 'system', action: () => this.os.activateWindow(win, { focusDom: true }) });
      if (child) items.push({ label: '打开进程管理器', icon: 'tasks', action: () => this.os.openApp(child, 'tasks') });
      items.push({ separator: true });
      items.push({ label: '停止并关闭…', icon: 'close', danger: true, action: () => this.os.requestCloseWindow(win) });
    }
    this.showContextMenu(items, x, y);
  }
  // ----- start menu & tray --------------------------------------------
  startApps() { return this.isRoot ? ROOT_APPS : CHILD_APPS; }
  buildStartMenu() {
    const sys = this.sys;
    const sm = this.startMenuEl;
    clear(sm);
    const acc = this.isRoot ? (ACCENTS[this.os.settings.accent] || ACCENTS.violet) : null;
    const head = h('div', { class: 'start-head' });
    head.innerHTML = `
      <div class="start-user-avatar"><span>${this.isRoot ? 'N' : (sys.id.match(/\d+/)?.[0] || 'S')}</span></div>
      <div class="start-user-meta">
        <div class="start-user-name">${esc(this.os.systemLabel(sys))}</div>
        <div class="start-user-sub">${this.isRoot ? '根系统 · outer' : `${sys.id} · 父系统 ${sys.parentId} · 第 ${sys.depth() + 1} 层`}</div>
      </div>
      <span class="depth-chip">L${sys.depth() + 1}</span>`;
    const search = h('div', { class: 'start-search-wrap', html: icon('search') });
    const searchInput = h('input', {
      class: 'start-search-input', type: 'search', placeholder: '查找应用与文件…', autocomplete: 'off',
      attrs: { 'aria-label': '搜索应用与文件' },
    });
    search.appendChild(searchInput);
    const list = h('div', { class: 'start-app-list', attrs: { role: 'menu' } });
    const renderList = (q = '') => {
      clear(list);
      const needle = q.trim().toLowerCase();
      const apps = this.startApps().filter((id) => {
        const m = APP_META[id]; return !needle || m.name.toLowerCase().includes(needle) || id.includes(needle) || (id === 'files' && '文件'.includes(needle));
      });
      const groupTitle = h('div', { class: 'start-section-title', text: needle ? `搜索结果 · ${apps.length}` : '全部应用' });
      list.appendChild(groupTitle);
      for (const appId of apps) {
        const meta = APP_META[appId];
        const item = h('button', {
          class: 'start-app', testid: 'launch-' + appId, dataset: { systemId: sys.id, appId },
          attrs: { role: 'menuitem', 'aria-label': '启动 ' + meta.name }, type: 'button',
        });
        item.innerHTML = `<span class="icon-badge start-badge badge-${meta.badge}">${icon(meta.icon)}</span>
          <span class="start-app-text"><span class="start-app-name">${esc(meta.name)}</span>
          <span class="start-app-desc">${startAppDescription(appId)}</span></span>`;
        item.addEventListener('click', (e) => { e.stopPropagation(); this.closePopups(); this.os.openApp(sys, appId); });
        list.appendChild(item);
      }
      if (needle) {
        // Also search files in the system VFS (quick launch).
        let files = [];
        try {
          files = sys.vfs.findFiles((node, p) => p.toLowerCase().includes(needle), '/').slice(0, 7);
        } catch (e) { /* ignore */ }
        if (files.length) {
          list.appendChild(h('div', { class: 'start-section-title', text: '匹配的文件' }));
          for (const fp of files) {
            const item = h('button', { class: 'start-app start-file', type: 'button', dataset: { filePath: fp, systemId: sys.id } });
            item.innerHTML = `<span class="icon-badge start-badge file-badge kind-${fileIconName(fp)}">${icon(fileIconName(fp))}</span>
              <span class="start-app-text"><span class="start-app-name">${esc(baseName(fp))}</span><span class="start-app-desc">${esc(dirName(fp))}</span></span>`;
            item.addEventListener('click', (e) => { e.stopPropagation(); this.closePopups(); this.os.openPath(sys, fp); });
            list.appendChild(item);
          }
        }
      }
      if (!apps.length && !needle) list.appendChild(h('div', { class: 'empty-note', text: '没有可用应用' }));
    };
    renderList('');
    searchInput.addEventListener('input', () => renderList(searchInput.value));
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = list.querySelector('.start-app');
        if (first) first.click();
      }
      if (e.key === 'Escape') { this.closePopups(); }
    });
    const footer = h('div', { class: 'start-footer' });
    const newBtn = h('button', { class: 'start-footer-btn', testid: 'start-new-system', type: 'button', attrs: { 'aria-label': '新建直属子系统' } });
    newBtn.innerHTML = `${icon('plus')}<span>新建直属子系统</span>`;
    newBtn.addEventListener('click', (e) => { e.stopPropagation(); this.closePopups(); this.os.createChild(sys); });
    const manualBtn = h('button', { class: 'start-footer-btn', type: 'button', attrs: { 'aria-label': '打开操作说明' } });
    manualBtn.innerHTML = `${icon('manual')}<span>操作说明</span>`;
    manualBtn.addEventListener('click', (e) => { e.stopPropagation(); this.closePopups(); this.os.openApp(sys, 'manual'); });
    footer.append(newBtn, manualBtn);
    sm.append(head, search, list, footer);
    this._startSearchInput = searchInput;
    this._startRenderList = renderList;
  }
  refreshStartMenu() {
    if (!this.startMenuEl) return;
    const headName = this.startMenuEl.querySelector('.start-user-name');
    if (headName) headName.textContent = this.os.systemLabel(this.sys);
    const sub = this.startMenuEl.querySelector('.start-user-sub');
    if (sub) sub.textContent = this.isRoot ? '根系统 · outer' : `${this.sys.id} · 父系统 ${this.sys.parentId} · 第 ${this.sys.depth() + 1} 层`;
  }
  toggleStartMenu() {
    const open = this.startMenuEl.hidden;
    this.os.closeAllPopups();
    if (open) {
      this.startMenuEl.hidden = false;
      this.trayEl.hidden = true;
      setTimeout(() => { try { this._startSearchInput?.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 0);
      this.os.setActivePopup(this, 'start');
    } else this.closePopups();
  }
  toggleTrayPanel(notifications = false) {
    const wasHidden = this.trayEl.hidden;
    this.os.closeAllPopups();
    if (wasHidden) {
      this.refreshTrayPanel();
      this.trayEl.hidden = false;
      this.startMenuEl.hidden = true;
      this.os.setActivePopup(this, 'tray');
      if (notifications) this.os.markNotificationsRead(this.sys);
    } else this.closePopups();
  }
  buildTrayPanel() { this.refreshTrayPanel(); }
  refreshTrayPanel() {
    const sys = this.sys;
    const el = this.trayEl;
    if (!el) return;
    const dnd = sys.isRoot ? !!this.os.settings.dnd : !!sys.ui?.dnd;
    const notifications = sys.notifications || [];
    const unread = notifications.filter((n) => !n.read).length;
    const isRoot = sys.isRoot;
    el.innerHTML = '';
    const quick = h('div', { class: 'tray-quick-grid' });
    const mkQuick = (label, sub, iconName, active, onClick) => {
      const b = h('button', { class: `quick-tile ${active ? 'active' : ''}`, type: 'button', attrs: { 'aria-label': label + (active ? '，已开启' : '，已关闭') } });
      b.innerHTML = `<span class="quick-ico">${icon(iconName)}</span><span class="quick-text"><b>${label}</b><small>${sub}</small></span><span class="quick-state">${active ? '开' : '关'}</span>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
      return b;
    };
    if (isRoot) {
      quick.append(
        mkQuick('免打扰', dnd ? '通知静默记录' : '允许应用通知', 'dnd', dnd, () => { this.os.updateSettings({ dnd: !this.os.settings.dnd }); this.refreshTrayPanel(); }),
        mkQuick('无线网络', 'NESTED-LINK · 已连接', 'wifi', !!this.os.settings.quick.wifi, () => { this.os.updateSettings({ quick: { wifi: !this.os.settings.quick.wifi } }); this.refreshTrayPanel(); }),
        mkQuick('夜间护眼', '暖色温', 'sun', !!this.os.settings.quick.nightLight, () => { this.os.updateSettings({ quick: { nightLight: !this.os.settings.quick.nightLight } }); this.refreshTrayPanel(); }),
        mkQuick('更换壁纸', '下一张原创风景', 'scene', false, () => {
          const idx = WALLPAPERS.findIndex((w) => w.id === this.os.settings.wallpaper);
          const next = WALLPAPERS[(idx + 1 + WALLPAPERS.length) % WALLPAPERS.length].id;
          this.os.updateSettings({ wallpaper: next }); this.refreshTrayPanel();
        }),
      );
    } else {
      const localDnd = !!sys.ui?.dnd;
      quick.append(
        mkQuick('免打扰', localDnd ? '通知静默记录' : '允许通知', 'dnd', localDnd, () => { sys.ui = { ...(sys.ui || {}), dnd: !localDnd }; this.refreshTrayPanel(); }),
        mkQuick('窗口层叠', `规则：${sys.wmSettings.stacking}`, 'layers', sys.wmSettings.stacking === 'focus', () => { this.os.openApp(sys, 'tasks'); }),
        mkQuick('切换壁纸', '本实例专属壁纸', 'scene', false, () => {
          const cur = sys.ui?.wallpaper || CHILD_WALLPAPERS[0];
          const idx = CHILD_WALLPAPERS.indexOf(cur);
          sys.ui = { ...(sys.ui || {}), wallpaper: CHILD_WALLPAPERS[(idx + 1) % CHILD_WALLPAPERS.length] };
          this.applyWallpaper(); this.refreshTrayPanel();
        }),
        mkQuick('系统说明', '内核、程序与投送', 'manual', false, () => { this.os.openApp(sys, 'manual'); }),
      );
    }
    el.appendChild(quick);
    if (isRoot) {
      const sl = h('div', { class: 'quick-slider-row' });
      sl.innerHTML = `<span>${icon('volume')}</span><input type="range" min="0" max="100" value="${this.os.settings.quick.volume}" aria-label="音量"><span>${this.os.settings.quick.volume}%</span>`;
      sl.querySelector('input').addEventListener('input', (e) => { this.os.updateSettings({ quick: { volume: Number(e.target.value) } }); });
      sl.querySelector('input').addEventListener('change', () => this.refreshTrayPanel());
      el.appendChild(sl);
    }
    const header = h('div', { class: 'tray-notif-head' });
    header.innerHTML = `<div><b>通知中心</b><span class="notif-count">${unread ? `${unread} 条未读` : '全部已读'}${dnd ? ' · 免打扰' : ''}</span></div>`;
    const clearBtn = h('button', { class: 'mini-link', type: 'button', text: '清除全部', attrs: { 'aria-label': '清除全部通知' } });
    clearBtn.addEventListener('click', (e) => { e.stopPropagation(); this.os.clearNotifications(sys); this.refreshTrayPanel(); });
    header.appendChild(clearBtn);
    el.appendChild(header);
    const list = h('div', { class: 'tray-notif-list' });
    if (!notifications.length) {
      list.appendChild(h('div', { class: 'notif-empty', html: `${icon('bell')}<span>暂无通知。倒计时结束与文件操作会记录在这里。</span>` }));
    } else {
      for (const n of notifications.slice(0, 20)) {
        const item = h('div', { class: `tray-notif-item ${n.read ? '' : 'unread'} type-${n.type || 'info'}` });
        item.innerHTML = `<span class="notif-ico">${icon(n.type === 'error' ? 'error' : n.type === 'warning' ? 'warning' : n.type === 'success' ? 'check' : 'bell')}</span>
          <span class="notif-body"><b>${esc(n.title || '通知')}</b><small>${esc(n.body || '')}</small><em>${fmtDate(n.time, true)}${n.dnd ? ' · 免打扰期间记录' : ''}</em></span>`;
        list.appendChild(item);
      }
    }
    el.appendChild(list);
    this._lastUnread = unread;
  }
  updateNotificationBadge() {
    const unread = (this.sys.notifications || []).filter((n) => !n.read).length;
    if (this.notifBadgeEl) {
      this.notifBadgeEl.hidden = unread === 0;
      this.notifBadgeEl.textContent = unread > 9 ? '9+' : String(unread);
      this.notifBadgeEl.classList.toggle('pulse', unread > (this._lastUnread ?? 0));
    }
    if (this._lastUnread !== unread) {
      this._lastUnread = unread;
      if (!this.trayEl.hidden) this.refreshTrayPanel();
    }
  }
  closePopups(except = null) {
    if (except !== this) {
      if (this.startMenuEl) {
        if (this.startMenuEl.contains(document.activeElement)) { try { document.activeElement.blur(); } catch (e) { /* ignore */ } }
        this.startMenuEl.hidden = true;
      }
      if (this.trayEl) {
        if (this.trayEl.contains(document.activeElement)) { try { document.activeElement.blur(); } catch (e) { /* ignore */ } }
        this.trayEl.hidden = true;
      }
    }
    if (except !== 'context' && except !== 'keep-app-picker') {
      for (const w of this.sys.windows) {
        const wv = this.os.windows.get(w.id);
        try { wv?.appView?.closePopups?.(); } catch (e) { /* ignore */ }
      }
    }
    if (except === 'context') return;
    this._closeContextMenus();
  }
  _closeContextMenus() {
    if (this.contextMenuEl && this.contextMenuEl.parentNode) this.contextMenuEl.parentNode.removeChild(this.contextMenuEl);
    if (this.projectMenuEl && this.projectMenuEl.parentNode) this.projectMenuEl.parentNode.removeChild(this.projectMenuEl);
    this.contextMenuEl = null; this.projectMenuEl = null;
  }
  // ----- context menus / project menu ----------------------------------
  showContextMenu(items, x, y) {
    this._closeContextMenus();
    const menu = h('div', { class: 'context-menu', role: 'menu' });
    for (const it of items) {
      if (it.separator) { menu.appendChild(h('div', { class: 'menu-sep' })); continue; }
      const b = h('button', { class: `menu-item ${it.danger ? 'danger' : ''}`, type: 'button', attrs: { role: 'menuitem', 'aria-label': it.label, ...(it.testid ? { 'data-testid': it.testid } : {}), ...(it.dataset ? Object.fromEntries(Object.entries(it.dataset).map(([k, v]) => ['data-' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), v])) : {}) }, disabled: !!it.disabled });
      b.innerHTML = `${it.icon ? icon(it.icon) : '<span class="ui-icon"></span>'}<span>${esc(it.label)}</span>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); if (it.disabled) return; this._closeContextMenus(); this.os.closeAllPopups(); try { it.action && it.action(); } catch (err) { this.toast(String(err.message || err), 'error'); } });
      menu.appendChild(b);
    }
    const W = this.wsEl.clientWidth, H = this.wsEl.clientHeight;
    menu.style.left = clamp(Math.round(x), 4, Math.max(4, W - 210)) + 'px';
    menu.style.top = clamp(Math.round(y), 4, Math.max(4, H - 40 - items.length * 34)) + 'px';
    this.wsEl.appendChild(menu);
    this.contextMenuEl = menu;
    this.os.setActivePopup(this, 'context');
  }
  showDesktopContextMenu(x, y) {
    const sys = this.sys;
    const items = [
      { label: '刷新桌面', icon: 'refresh', action: () => { this.refreshIcons(); this.refreshTaskbar(); } },
      { label: '打开文件管理器', icon: 'files', action: () => this.os.openApp(sys, 'files') },
      { separator: true },
      {
        label: '新建文本文件', icon: 'text', action: () => {
          try {
            sys.vfs.mkdirp('/Documents');
            let i = 1, p = '/Documents/新建文本.txt';
            while (sys.vfs.exists(p)) p = `/Documents/新建文本-${++i}.txt`;
            if (!sys.canStoreKb(0.2)) { this.toast('存储配额不足', 'error'); return; }
            sys.vfs.writeFile(p, '', { overwrite: true });
            this.os.notify(sys, { title: '已新建文本文件', body: p, type: 'success', silent: true });
            this.os.openPath(sys, p);
            this.os.saveStateDebounced();
          } catch (e) { this.toast('新建失败：' + e.message, 'error'); }
        },
      },
      {
        label: '新建文件夹', icon: 'folder', action: () => {
          try {
            sys.vfs.mkdirp('/Documents');
            let i = 1, p = '/Documents/新建文件夹';
            while (sys.vfs.exists(p)) p = `/Documents/新建文件夹-${++i}`;
            sys.vfs.mkdirp(p);
            this.os.notify(sys, { title: '已新建文件夹', body: p, type: 'success', silent: true });
            this.os.onFileChanged(sys, p);
            this.os.saveStateDebounced();
          } catch (e) { this.toast('新建失败：' + e.message, 'error'); }
        },
      },
      { separator: true },
    ];
    if (this.isRoot) items.push({ label: '更换壁纸…', icon: 'scene', action: () => this.os.openApp(sys, 'settings') });
    else items.push({ label: '切换本实例壁纸', icon: 'scene', action: () => {
      const cur = sys.ui?.wallpaper || CHILD_WALLPAPERS[0];
      sys.ui = { ...(sys.ui || {}), wallpaper: CHILD_WALLPAPERS[(CHILD_WALLPAPERS.indexOf(cur) + 1) % CHILD_WALLPAPERS.length] };
      this.applyWallpaper(); this.os.saveStateDebounced();
    }});
    items.push({ label: '新建直属子系统', icon: 'plus', action: () => this.os.createChild(sys) });
    items.push({ label: '打开任务管理器', icon: 'tasks', action: () => this.os.openApp(sys, 'tasks') });
    this.showContextMenu(items, x, y);
  }
  showProjectMenu(win, x, y) {
    this._closeContextMenus();
    const sys = this.sys;
    const ancestors = sys.ancestors().reverse();
    const menu = h('div', { class: 'project-menu context-menu', role: 'menu' });
    const head = h('div', { class: 'menu-title', text: '投送到祖先桌面' });
    menu.appendChild(head);
    for (const target of ancestors) {
      const b = h('button', {
        class: 'menu-item project-target-item', testid: 'project-target', type: 'button', dataset: { targetSystemId: target.id, systemId: sys.id },
        attrs: { role: 'menuitem', 'aria-label': `投送到 ${target.id}`, 'data-target-system-id': target.id },
      });
      const state = target.effectiveState();
      b.innerHTML = `${icon(target.isRoot ? 'monitor' : 'system')}<span>投送到 ${esc(target.isRoot ? '根系统 outer' : target.id + ' · ' + target.name)}</span><small>${target.isRoot ? '根桌面' : 'L' + (target.depth() + 1)}${state === 'running' ? '' : ' · 已暂停'}</small>`;
      b.addEventListener('click', (e) => {
        e.stopPropagation(); this._closeContextMenus(); this.os.closeAllPopups();
        this.os.projectWindow(win, target.id);
      });
      menu.appendChild(b);
    }
    if (!ancestors.length) menu.appendChild(h('div', { class: 'empty-note', text: '根系统没有祖先桌面' }));
    const W = this.wsEl.clientWidth, H = this.wsEl.clientHeight;
    menu.style.left = clamp(Math.round(x), 4, Math.max(4, W - 270)) + 'px';
    menu.style.top = clamp(Math.round(y), 4, Math.max(4, H - 40 - ancestors.length * 50)) + 'px';
    this.wsEl.appendChild(menu);
    this.projectMenuEl = menu;
    this.os.setActivePopup(this, 'project');
  }
  // ----- modals / toasts ------------------------------------------------
  modal(opts = {}) {
    return new Promise((resolve) => {
      const layer = this.modalLayerEl;
      const backdrop = h('div', { class: 'modal-backdrop' });
      const card = h('div', { class: `modal-card ${opts.danger ? 'danger' : ''}`, attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title || '对话框' } });
      if (opts.title) {
        const hd = h('div', { class: 'modal-head' });
        if (opts.icon) hd.innerHTML = `<span class="modal-ico">${icon(opts.icon)}</span>`;
        hd.appendChild(h('div', { class: 'modal-title', text: opts.title }));
        card.appendChild(hd);
      }
      if (opts.message) card.appendChild(h('div', { class: 'modal-message', text: opts.message }));
      let inputEl = null;
      if (opts.input) {
        const wrap = h('label', { class: 'modal-input-wrap' });
        if (opts.input.label) wrap.appendChild(h('span', { class: 'modal-input-label', text: opts.input.label }));
        inputEl = h('input', { class: 'modal-input', type: 'text', value: opts.input.value ?? '', placeholder: opts.input.placeholder || '' });
        wrap.appendChild(inputEl);
        card.appendChild(wrap);
      }
      const buttons = opts.buttons || [{ label: '确定', value: 'ok', primary: true }];
      const foot = h('div', { class: 'modal-actions' });
      const finish = (val) => {
        document.removeEventListener('keydown', onKey, true);
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        const idx = this._modals.indexOf(entry);
        if (idx >= 0) this._modals.splice(idx, 1);
        resolve(val);
      };
      const entry = { finish };
      const onKey = (e) => {
        if (this._modals[this._modals.length - 1] !== entry) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
        else if (e.key === 'Enter') {
          if (e.target === inputEl || document.activeElement === inputEl) { e.preventDefault(); const primary = buttons.find((b) => b.primary) || buttons[buttons.length - 1]; finish(inputEl && opts.input?.useInput !== false ? inputEl.value : primary.value); }
          else { e.preventDefault(); const primary = buttons.find((b) => b.primary); if (primary) finish(primary.value); }
        }
      };
      for (const b of buttons) {
        const btn = h('button', {
          class: `ui-btn modal-btn ${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''}`, type: 'button',
          text: b.label, attrs: { 'aria-label': b.label },
        });
        btn.addEventListener('click', (e) => { e.stopPropagation(); finish(inputEl && b.primary && opts.input?.useInput !== false && b.useInput !== false ? inputEl.value : b.value); });
        foot.appendChild(btn);
      }
      card.appendChild(foot);
      backdrop.appendChild(card);
      backdrop.addEventListener('pointerdown', (e) => { if (e.target === backdrop) finish(null); });
      backdrop.addEventListener('keydown', (e) => e.stopPropagation());
      layer.appendChild(backdrop);
      this._modals.push(entry);
      document.addEventListener('keydown', onKey, true);
      setTimeout(() => { try { (inputEl || foot.querySelector('.primary') || foot.querySelector('button'))?.focus(); if (inputEl) inputEl.select(); } catch (e) { /* ignore */ } }, 0);
    });
  }
  toast(title, type = 'info', body = '', iconName = null) {
    const ic = iconName || (type === 'error' ? 'error' : type === 'warning' ? 'warning' : type === 'success' ? 'check' : 'info');
    const el = h('div', { class: `sys-toast type-${type}` });
    el.innerHTML = `<span class="toast-ico">${icon(ic)}</span><span class="toast-text"><b>${esc(title)}</b>${body ? `<small>${esc(body)}</small>` : ''}</span>`;
    this.toastLayerEl.appendChild(el);
    while (this.toastLayerEl.children.length > 4) this.toastLayerEl.removeChild(this.toastLayerEl.firstChild);
    setTimeout(() => { el.classList.add('leaving'); setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 320); }, type === 'error' ? 5200 : 3600);
  }
  // ----- state display --------------------------------------------------
  refreshLive(force = false) {
    const sys = this.sys, os = this.os;
    if (!this.desktopEl) return;
    const eff = sys.effectiveState();
    // clock update once per second
    const now = new Date();
    let timeStr, dateStr;
    if (this.isRoot) {
      timeStr = fmtClock(now);
      dateStr = `${now.getMonth() + 1}/${now.getDate()}`;
    } else {
      const total = 8 * 3600 + (sys.clock || 0);
      const hh = Math.floor(total / 3600) % 24, mm = Math.floor((total % 3600) / 60);
      timeStr = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      dateStr = `虚拟 T+${fmtTime(sys.clock || 0, false)}`;
    }
    if (this.clockEl && (force || timeStr !== this._lastClockMinute)) {
      this._lastClockMinute = timeStr;
      this.clockEl.innerHTML = `<span class="clock-time">${timeStr}</span><span class="clock-date">${dateStr}</span>`;
    }
    if (force || eff !== this._lastEff || sys.kernelError !== this._lastErr) {
      this._lastEff = eff;
      this._lastErr = sys.kernelError;
      this.desktopEl.dataset.state = eff;
      if (this.hostWin) this.hostWin.classList.toggle('state-paused', eff === 'paused');
      if (this.hostWin) this.hostWin.classList.toggle('state-error', eff === 'error');
      if (this.hostWin) this.hostWin.classList.toggle('state-stopped', eff === 'stopped');
      if (this.hostWinDesc) this.hostWinDesc.title = `${sys.id} · ${sys.name}${eff !== 'running' ? '（' + stateLabel(eff) + '）' : ''}`;
      const wv = this.hostWin ? os.windows.get(this.hostWinDesc?.id) : null;
      if (wv) wv.updateBadges(eff);
      // veil for paused / stopped
      const showVeil = (eff === 'paused' || eff === 'stopped');
      this.stateVeilEl.hidden = !showVeil;
      if (showVeil) {
        this.stateVeilEl.className = `state-veil show ${eff}`;
        const why = eff === 'paused' ? (sys.mode === 'paused' ? (sys.parentId === 'outer' && sys.mode === 'paused' ? '子系统已暂停' : '本系统已暂停') : '祖先系统已暂停') : '系统已停止';
        this.stateVeilEl.innerHTML = `<div class="veil-card"><span class="veil-ico">${icon(eff === 'paused' ? 'pause' : 'stop')}</span>
          <div><b>${why}</b><small>${eff === 'paused' ? `时钟停在 T+${fmtTime(sys.clock, false)} · 在父系统进程管理器中继续或单步` : '程序不再推进 · 可在父系统中重启或从快照恢复'}</small></div></div>`;
      }
      // kernel error screen
      const showErr = !!sys.kernelError;
      this.errorScreenEl.hidden = !showErr;
      if (showErr) {
        const err = sys.kernelError;
        this.errorScreenEl.innerHTML = `
          <div class="kernel-error-card">
            <div class="ke-orb">${icon('kernel')}</div>
            <div class="ke-kicker">KERNEL PANIC · ${esc(sys.id)}</div>
            <h2>内核程序无法启动</h2>
            <p class="ke-msg">${esc(err.message || String(err))}</p>
            <div class="ke-path"><span>内核源文件</span><code>${esc(sys.parentId)}:${esc(sys.kernelPath || '')}</code></div>
            <p class="ke-hint">本系统的程序已停止，父系统与兄弟系统不受影响。请在父系统编辑器中修正内核程序后，使用“重启”重新载入。</p>
            <div class="ke-badges"><span class="state-badge error">内核错误</span><span class="state-badge">子树已停止</span><span class="state-badge">文件保留</span></div>
          </div>`;
      }
      // close popups in inactive state
      if (eff !== 'running') { if (this.startMenuEl) this.startMenuEl.hidden = true; if (this.trayEl) this.trayEl.hidden = true; this._closeContextMenus(); }
      this.refreshTaskbar();
    }
    this.updateNotificationBadge();
  }
  updateSystemChrome() {
    // Root desktop system name shown in start menu and chrome.
    this.refreshStartMenu();
    if (this.hostWinDesc && !this.isRoot) {
      const nameEl = this.hostWin?.querySelector('.sys-title-name');
      if (nameEl) nameEl.textContent = this.sys.name;
    }
  }
  refreshFocus() {
    if (!this.taskbarEl) return;
    const fid = this.sys.focusedWindowId;
    for (const item of this.taskbarEl.querySelectorAll('.taskbar-item')) {
      item.classList.toggle('active', item.dataset.windowId === fid);
    }
  }
}

function startAppDescription(appId) {
  const map = {
    files: '浏览、复制、拖放与回收站', spreadsheet: '公式、选区与工作簿', browser: '真实 Chromium 网页',
    widgets: '时钟 · 倒计时 · 便笺 · 剪贴板', editor: '文本、程序与内核源文件', tasks: '进程、预算与系统树',
    settings: '壁纸、强调色与界面缩放', player: '三维直升机与飞行排演', charts: '根系统实时数据图表', manual: '程序格式、接口与操作方法',
  };
  return map[appId] || '';
}
function stateLabel(state) {
  return state === 'running' ? '运行中' : state === 'paused' ? '已暂停' : state === 'stopped' ? '已停止' : state === 'error' ? '内核错误' : state;
}

// ---------------------------------------------------------------------------
// WindowView: chrome, dragging, resizing, snapping, app view mounting
// ---------------------------------------------------------------------------
class WindowView {
  constructor(os, sysView, win, opts = {}) {
    this.os = os;
    this.sysView = sysView;
    this.sys = sysView.sys;
    this.win = win;
    this.appView = null;
    this._dragCleanup = null;
    this._sizeListeners = [];
    this.silent = !!opts.silent;
    this._build(opts);
  }
  _build(opts) {
    const win = this.win, os = this.os;
    const meta = APP_META[win.appId] || { name: win.title, icon: 'file', badge: 'slate' };
    const isSystem = win.isSystemHost, isProj = win.isProjection;
    const el = h('div', {
      class: `app-window ${isSystem ? 'system-window' : ''} ${isProj ? 'projection-window' : ''} ${win.state}`,
      testid: 'app-window', tabindex: -1,
      dataset: {
        windowId: win.id, appId: win.appId, systemId: win.systemId,
        ...(isProj ? { sourceSystemId: win.sourceSystemId, sourceWindowId: win.sourceWindowId, sourceAppId: win.sourceAppId } : {}),
      },
    });
    this.el = el;
    Object.assign(el.style, { left: win.x + 'px', top: win.y + 'px', width: win.w + 'px', height: win.h + 'px', zIndex: String(win.z + 10) });
    // Titlebar
    const bar = h('div', { class: 'window-titlebar', testid: 'window-titlebar', dataset: { systemId: win.systemId, windowId: win.id } });
    const left = h('div', { class: 'window-title-left' });
    const badgeClass = isSystem ? 'stack' : isProj ? 'amber' : (meta.badge || 'slate');
    const badge = h('span', { class: `icon-badge win-badge badge-${badgeClass}`, html: icon(isSystem ? 'system' : isProj ? 'projection' : (meta.icon || 'file')) });
    left.appendChild(badge);
    if (isSystem) {
      left.appendChild(h('span', { class: 'sys-title-id', text: win.childSystemId || 'sys' }));
      left.appendChild(h('span', { class: 'sys-title-name', text: this.sys ? (os.systems.get(win.childSystemId)?.name || '子系统') : '子系统' }));
      left.appendChild(h('span', { class: 'depth-mini', text: `L${(os.systems.get(win.childSystemId)?.depth() || 1) + 1}` }));
      this.sysBadge = h('span', { class: 'state-pill running', text: '运行中' });
      left.appendChild(this.sysBadge);
    } else {
      const title = h('span', { class: 'win-title', text: win.title });
      this.titleEl = title;
      left.appendChild(title);
      if (isProj) {
        const sourceSys = os.systems.get(win.sourceSystemId);
        const srcBadge = h('span', { class: 'projection-source-chip', text: `来自 ${win.sourceSystemId} · ${APP_META[win.sourceAppId]?.name || win.sourceAppId}` });
        left.appendChild(srcBadge);
      }
    }
    bar.appendChild(left);
    const controls = h('div', { class: 'window-controls' });
    if (isSystem) {
      const child = os.systems.get(win.childSystemId);
      const mkSysBtn = (testid, label, iconName, handler) => {
        const b = h('button', {
          class: 'win-ctl win-sys-ctl', testid, type: 'button',
          dataset: { systemId: win.systemId, windowId: win.id, targetSystemId: win.childSystemId },
          attrs: { 'aria-label': `${label} ${win.childSystemId}`, title: `${label} ${win.childSystemId}` }, html: icon(iconName),
        });
        b.addEventListener('click', (e) => {
          e.stopPropagation(); e.preventDefault();
          if (b.disabled) return;
          handler(child);
        });
        return b;
      };
      controls.appendChild(mkSysBtn('system-pause', '暂停实例', 'pause', (c) => { if (c) { const r = os.pauseSystem(c); if (!r.ok) this.sysView.toast(r.error || '暂停失败', 'warning'); } }));
      controls.appendChild(mkSysBtn('system-resume', '继续实例', 'play', (c) => { if (c) { const r = os.resumeSystem(c); if (!r.ok) this.sysView.toast(r.error || '继续失败', 'warning'); } }));
      controls.appendChild(mkSysBtn('system-restart', '重启实例', 'refresh', (c) => { if (c) os.restartSystem(c); }));
      controls.appendChild(mkSysBtn('kernel-open', '打开内核', 'kernel', (c) => { if (c) os.openKernelEditor(c); }));
      this.sysCtlBtns = [...controls.querySelectorAll('.win-sys-ctl')];
    }
    if (!isSystem && !isProj && ['player', 'charts'].includes(win.appId)) {
      this.projectBtn = h('button', {
        class: 'win-ctl project-btn', testid: 'window-project', type: 'button',
        dataset: { systemId: win.systemId, windowId: win.id },
        attrs: { 'aria-label': '投送到祖先桌面', title: '投送到祖先桌面' }, html: icon('projection'),
      });
      this.projectBtn.addEventListener('click', (e) => {
        e.stopPropagation(); e.preventDefault();
        if (this.sys.effectiveState() !== 'running') { this.sysView.toast('系统当前未运行，无法投送', 'warning'); return; }
        const r = this.sysView.wsEl.getBoundingClientRect();
        const scale = r.width / (this.sysView.wsEl.clientWidth || 1);
        const x = (e.clientX - r.left) / scale - 200;
        const y = (e.clientY - r.top) / scale + 10;
        if (this.sysView.projectMenuEl) { this.sysView._closeContextMenus(); return; }
        this.sysView.showProjectMenu(win, Math.max(8, x), Math.max(8, y));
      });
      controls.appendChild(this.projectBtn);
    }
    const mkCtl = (cls, testid, label, iconName, handler) => {
      const b = h('button', {
        class: 'win-ctl ' + cls, testid, type: 'button', dataset: { systemId: win.systemId, windowId: win.id },
        attrs: { 'aria-label': label, title: label }, html: icon(iconName),
      });
      b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); handler(); });
      b.addEventListener('dblclick', (e) => e.stopPropagation());
      return b;
    };
    this.minBtn = mkCtl('min-btn', 'window-minimize', '最小化', 'minimize', () => this.minimize());
    this.maxBtn = mkCtl('max-btn', 'window-maximize', '最大化', 'maximize', () => this.toggleMax());
    this.closeBtn = mkCtl('close-btn', 'window-close', isSystem ? '停止并关闭子系统' : '关闭窗口', 'close', () => this.os.requestCloseWindow(win));
    controls.append(this.minBtn, this.maxBtn, this.closeBtn);
    bar.appendChild(controls);
    bar.addEventListener('pointerdown', (e) => this._onTitlePointerDown(e));
    bar.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      if (this.sys.wmSettings.double_click_maximize === false) return;
      this.toggleMax();
    });
    bar.addEventListener('contextmenu', (e) => {
      e.preventDefault(); e.stopPropagation();
      const p = this.os.wsPointer(this.sysView.wsEl, e);
      const items = [
        { label: '最小化', icon: 'minimize', action: () => this.minimize() },
        { label: win.state === 'maximized' ? '还原' : '最大化', icon: 'maximize', action: () => this.toggleMax() },
        { label: '贴靠左半屏', icon: 'grid', action: () => this.os.snapWindow(win, 'left') },
        { label: '贴靠右半屏', icon: 'grid', action: () => this.os.snapWindow(win, 'right') },
        { separator: true },
        { label: isSystem ? '停止并关闭…' : '关闭', icon: 'close', danger: true, action: () => this.os.requestCloseWindow(win) },
      ];
      const menu = h('div', { class: 'context-menu window-menu', role: 'menu' });
      for (const it of items) {
        if (it.separator) { menu.appendChild(h('div', { class: 'menu-sep' })); continue; }
        const b = h('button', { class: 'menu-item', type: 'button', html: `${icon(it.icon)}<span>${it.label}</span>`, attrs: { role: 'menuitem' } });
        b.addEventListener('click', (e2) => { e2.stopPropagation(); menu.remove(); it.action(); });
        menu.appendChild(b);
      }
      menu.style.left = Math.max(4, p.x) + 'px'; menu.style.top = Math.max(4, p.y) + 'px';
      this.sysView.wsEl.appendChild(menu);
      this.sysView.contextMenuEl = menu;
      this.os.setActivePopup(this.sysView, 'context');
    });
    // Body
    const body = h('div', { class: 'window-body' });
    this.bodyEl = body;
    el.append(bar, body);
    // Resize handles
    for (const dir of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
      const hd = h('div', {
        class: `resize-handle rh-${dir}`, dataset: { dir, ...(dir === 'se' ? { systemId: win.systemId, windowId: win.id } : {}) },
        ...(dir === 'se' ? { testid: 'window-resize' } : {}),
      });
      hd.addEventListener('pointerdown', (e) => this._onResizePointerDown(e, dir));
      el.appendChild(hd);
    }
    this.sysView.wsEl.appendChild(el);
    // System content or app mounting
    if (isSystem) {
      const child = this.os.systems.get(win.childSystemId);
      this.childSysView = null;
      if (child) {
        this.childSysView = new SystemView(this.os, child, { container: body, hostWin: el, hostWinDesc: win });
        this.os.views.set(child.id, this.childSysView);
        this.childSysView.mount();
      } else {
        body.appendChild(h('div', { class: 'missing-system', text: '子系统已关闭' }));
      }
      this.updateBadges(child ? child.effectiveState() : 'stopped');
    } else {
      try {
        this.appView = createAppView(this.os, win, this, body);
        this._observeAppControls(body);
        if (this.titleEl && win.title) this.titleEl.textContent = win.title;
      } catch (e) {
        console.error('app mount failed', win.appId, e);
        body.innerHTML = `<div class="app-crash"><h3>应用启动失败</h3><pre>${esc(e.stack || e.message || e)}</pre></div>`;
      }
    }
    this.updateFocus();
    this.applyBounds(false);
    // ensure initial state class
    if (win.state === 'minimized') el.classList.add('minimized');
    if (win.state === 'minimized') el.style.display = 'none';
  }
  get rootEl() { return this.el; }
  _observeAppControls(body) {
    const win = this.win;
    const apply = (el) => {
      if (!el || el.nodeType !== 1 || !el.dataset) return;
      if (el.dataset.systemId === undefined) el.dataset.systemId = win.systemId;
      if (el.dataset.windowId === undefined) el.dataset.windowId = win.id;
    };
    const scan = (root) => {
      if (root.nodeType !== 1) return;
      if (root.matches?.('[data-testid]')) apply(root);
      root.querySelectorAll?.('[data-testid]').forEach(apply);
    };
    scan(body);
    try {
      this._ctrlObserver = new MutationObserver((muts) => {
        for (const m of muts) for (const n of m.addedNodes) scan(n);
      });
      this._ctrlObserver.observe(body, { childList: true, subtree: true });
    } catch (e) { /* ignore */ }
  }
  updateSysCtl() {
    if (!this.sysCtlBtns) return;
    const child = this.os.systems.get(this.win.childSystemId);
    const parentOk = this.sys?.isActive();
    const eff = child?.effectiveState();
    const set = (tid, dis) => { const b = this.sysCtlBtns.find((x) => x.dataset.testid === tid); if (b) b.disabled = !!dis; };
    set('system-pause', !parentOk || !child || eff !== 'running');
    set('system-resume', !parentOk || !child || child.mode !== 'paused' || eff === 'error' || eff === 'stopped');
    set('system-restart', !parentOk || !child);
    set('kernel-open', !parentOk || !child);
  }
  setTitle(title) {
    if (this.titleEl) this.titleEl.textContent = title;
    this.el.title = title;
  }
  updateBadges(eff) {
    if (this.sysBadge) {
      this.sysBadge.textContent = stateLabel(eff);
      this.sysBadge.className = 'state-pill ' + eff;
    }
    const child = this.os.systems.get(this.win.childSystemId);
    if (this.win.isSystemHost) {
      this.win.title = `${child?.id || this.win.childSystemId} · ${child?.name || '子系统'}`;
    }
    this.updateSysCtl?.();
  }
  updateFocus() {
    const focused = this.os.isWindowFocused(this.win);
    this.el.classList.toggle('focused', focused);
    this.el.classList.toggle('inactive', !focused);
  }
  refreshChrome() {
    if (this.projectBtn) this.projectBtn.classList.toggle('has-projection', !!this.win.projection);
  }
  minimize() { this.os.minimizeWindow(this.win); }
  toggleMax() { this.os.toggleMaximize(this.win); }
  applyBounds(save = true) {
    const win = this.win, el = this.el;
    el.classList.toggle('maximized', win.state === 'maximized');
    el.classList.toggle('minimized', win.state === 'minimized');
    el.classList.remove('normal');
    el.style.left = win.x + 'px'; el.style.top = win.y + 'px';
    el.style.width = Math.max(120, win.w) + 'px'; el.style.height = Math.max(80, win.h) + 'px';
    el.style.zIndex = String(win.z + 10);
    el.style.display = win.state === 'minimized' ? 'none' : '';
    if (this.maxBtn) {
      const isMax = win.state === 'maximized';
      this.maxBtn.innerHTML = icon(isMax ? 'restore' : 'maximize');
      this.maxBtn.setAttribute('aria-label', isMax ? '还原' : '最大化');
      this.maxBtn.title = isMax ? '还原' : '最大化';
    }
    if (this.win.isSystemHost) this.el.classList.toggle('sys-maximized', win.state === 'maximized');
    this.appView?.onWindowResized?.();
    if (save) this.sysView.refreshTaskbar();
  }
  // Drag
  _onTitlePointerDown(e) {
    if (e.button !== 0 || e.target.closest('button') || e.target.closest('.no-drag')) return;
    const win = this.win, os = this.os, sys = this.sys;
    if (sys.effectiveState() !== 'running' && !win.isSystemHost) return;
    os.activateWindow(win, { focusDom: true, raise: true });
    const ws = this.sysView.wsEl;
    const start = os.wsPointer(ws, e);
    let base = { x: win.x, y: win.y, w: win.w, h: win.h };
    if (win.state === 'maximized') {
      const prev = win.prevBounds || { x: 20, y: 20, w: Math.round(start.W * 0.7), h: Math.round(start.H * 0.7) };
      const ratio = clamp((e.clientX - this.el.getBoundingClientRect().left) / this.el.getBoundingClientRect().width, 0.05, 0.95);
      win.state = 'normal'; win.w = prev.w; win.h = prev.h;
      win.x = Math.round(start.x - win.w * ratio);
      win.y = Math.max(0, Math.round(start.y - 16));
      win.prevBounds = null;
      base = { x: win.x, y: win.y, w: win.w, h: win.h };
      this.applyBounds(false);
    }
    const sx = start.sx || 1, sy = start.sy || 1;
    const startClient = { x: e.clientX, y: e.clientY };
    let snapMode = null;
    const snapEnabled = this.sys.wmSettings?.snap !== false;
    const preview = this.sysView.snapPreviewEl;
    const move = (ev) => {
      const dx = (ev.clientX - startClient.x) / sx, dy = (ev.clientY - startClient.y) / sy;
      let nx = clamp(base.x + dx, 0, Math.max(0, start.W - win.w));
      let ny = clamp(base.y + dy, 0, Math.max(0, start.H - win.h));
      win.x = Math.round(nx); win.y = Math.round(ny);
      this.el.style.left = win.x + 'px'; this.el.style.top = win.y + 'px';
      const p = os.wsPointer(ws, ev);
      let mode = null;
      if (snapEnabled) {
        if (mode === null && p.x <= 22) mode = 'left';
        if (p.x >= start.W - 22) mode = 'right';
        if (p.y <= 9) mode = 'max';
      }
      snapMode = mode;
      if (preview) {
        if (snapMode) {
          preview.hidden = false;
          preview.dataset.mode = snapMode;
          if (snapMode === 'left') { preview.style.left = '4px'; preview.style.top = '4px'; preview.style.width = Math.round((start.W - 12) / 2) + 'px'; preview.style.height = (start.H - 8) + 'px'; preview.querySelector('.snap-label')?.remove(); preview.innerHTML = '<span class="snap-label">贴靠左半屏</span>'; }
          else if (snapMode === 'right') { const sw = Math.round((start.W - 12) / 2); preview.style.left = (start.W - sw - 4) + 'px'; preview.style.top = '4px'; preview.style.width = sw + 'px'; preview.style.height = (start.H - 8) + 'px'; preview.innerHTML = '<span class="snap-label">贴靠右半屏</span>'; }
          else { preview.style.left = '0px'; preview.style.top = '0px'; preview.style.width = start.W + 'px'; preview.style.height = start.H + 'px'; preview.innerHTML = '<span class="snap-label">最大化</span>'; }
        } else preview.hidden = true;
      }
    };
    const up = (ev) => {
      cleanup();
      if (preview) preview.hidden = true;
      if (snapMode) os.snapWindow(win, snapMode);
      else { os.saveStateDebounced(); this.sysView.refreshTaskbar(); }
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      os.showDragShield(false);
      this.el.classList.remove('dragging');
      if (preview) preview.hidden = true;
    };
    try { e.target.setPointerCapture?.(e.pointerId); } catch (err) { /* ignore */ }
    os.showDragShield(true);
    this.el.classList.add('dragging');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    e.preventDefault();
  }
  // Resize
  _onResizePointerDown(e, dir) {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    const win = this.win, os = this.os, sys = this.sys;
    if (win.state === 'maximized') return;
    os.activateWindow(win, { focusDom: false, raise: true });
    const ws = this.sysView.wsEl;
    const start = os.wsPointer(ws, e);
    const base = { x: win.x, y: win.y, w: win.w, h: win.h };
    const sx = start.sx || 1, sy = start.sy || 1;
    const startClient = { x: e.clientX, y: e.clientY };
    const minW = win.isSystemHost ? 340 : 300, minH = win.isSystemHost ? 210 : 170;
    const move = (ev) => {
      const dx = (ev.clientX - startClient.x) / sx, dy = (ev.clientY - startClient.y) / sy;
      let nx = base.x, ny = base.y, nw = base.w, nh = base.h;
      if (dir.includes('e')) nw = clamp(base.w + dx, minW, Math.max(minW, start.W - base.x));
      if (dir.includes('s')) nh = clamp(base.h + dy, minH, Math.max(minH, start.H - base.y));
      if (dir.includes('w')) {
        const right = base.x + base.w;
        nx = clamp(base.x + dx, 0, right - minW);
        nw = right - nx;
      }
      if (dir.includes('n')) {
        const bottom = base.y + base.h;
        ny = clamp(base.y + dy, 0, bottom - minH);
        nh = bottom - ny;
      }
      win.x = Math.round(nx); win.y = Math.round(ny); win.w = Math.round(nw); win.h = Math.round(nh);
      this.el.style.left = win.x + 'px'; this.el.style.top = win.y + 'px';
      this.el.style.width = win.w + 'px'; this.el.style.height = win.h + 'px';
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      os.showDragShield(false);
      this.el.classList.remove('resizing');
      os.onSystemWorkspaceResize(sys);
      os.saveStateDebounced();
    };
    os.showDragShield(true);
    this.el.classList.add('resizing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }
  tickUi(now, tickCount) {
    this.appView?.tickUi?.(now, tickCount);
    if (this.win.isSystemHost) {
      // Host window focus/paused classes updated by SystemView; keep titlebar badge in sync.
      const child = this.os.systems.get(this.win.childSystemId);
      if (child && (tickCount % 5 === 0)) {
        const eff = child.effectiveState();
        if (this.sysBadge && this.sysBadge.dataset.state !== eff) {
          this.sysBadge.dataset.state = eff; this.updateBadges(eff);
        }
      }
    }
  }
  renderFrame(now) {
    if (this.win.state === 'minimized') return;
    this.appView?.renderFrame?.(now);
  }
  destroy(force = false) {
    if (this._destroyed) return;
    this._destroyed = true;
    if (this._ctrlObserver) { try { this._ctrlObserver.disconnect(); } catch (e) { /* ignore */ } this._ctrlObserver = null; }
    if (this._dragCleanup) { try { this._dragCleanup(); } catch (e) { /* ignore */ } }
    if (this.sysView.contextMenuEl && this.sysView.contextMenuEl.parentNode) {
      this.sysView.contextMenuEl.remove();
    }
    if (this.appView) {
      try { this.appView.destroy(force); } catch (e) { console.warn('appView.destroy', e); }
    }
    if (this.win.isSystemHost && this.childSysView) {
      const childSys = this.os.systems.get(this.win.childSystemId);
      if (childSys) {
        const ids = new Set(childSys.subtreeSystems().map((s) => s.id));
        for (const [wid, nwv] of [...this.os.windows.entries()]) {
          if (wid === this.win.id) continue;
          if (ids.has(nwv.win.systemId)) {
            try { nwv.destroy(true); } catch (e) { /* ignore */ }
            this.os.windows.delete(wid);
          }
        }
        for (const id of ids) this.os.views.delete(id);
      }
      try { this.childSysView.destroy(); } catch (e) { /* ignore */ }
      this.os.views.delete(this.win.childSystemId);
    }
    if (this.el && this.el.parentNode) this.el.parentNode.removeChild(this.el);
    this.el = null;
  }
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
window.__nestedOS = new OS();
window.__nestedOS.init().catch((e) => {
  console.error('fatal boot', e);
  const boot = document.getElementById('boot-screen');
  if (boot) {
    const sub = boot.querySelector('.boot-sub');
    if (sub) sub.textContent = '启动失败：' + (e.message || e);
  }
});
