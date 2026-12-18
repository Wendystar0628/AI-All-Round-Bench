'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain, dialog, session, clipboard } = require('electron');
const { NestedOSEngine, TICK_MS } = require('../core/os-engine');

// ---------------------------------------------------------------------------
// Parse CLI arguments (--data-dir, --width, --height, --mute-audio)
// ---------------------------------------------------------------------------
function parseArg(name, fallback = null) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === name && i + 1 < argv.length) return argv[i + 1];
    if (a.startsWith(name + '=')) return a.slice(name.length + 1);
  }
  return fallback;
}

const cliWidth = parseInt(parseArg('--width', '1440'), 10) || 1440;
const cliHeight = parseInt(parseArg('--height', '900'), 10) || 900;
const cliDataDir = parseArg('--data-dir', null);
const cliMute = process.argv.includes('--mute-audio');

// Keep runtime data strictly inside --data-dir (or Electron userData), NEVER source tree!
const dataDir = cliDataDir ? path.resolve(cliDataDir) : path.join(app.getPath('userData'), 'nested-os-data');
fs.mkdirSync(dataDir, { recursive: true });
app.setPath('userData', path.join(dataDir, 'electron-profile'));

// Occlusion & background survival flags (section 4.6)
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-gpu-sandbox');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
if (cliMute) {
  app.commandLine.appendSwitch('mute-audio');
}

// Note: if someone passes --remote-debugging-port=..., Chromium handles it automatically.

let mainWin = null;
let engine = null;
let tickTimer = null;
let browserTabs = new Map(); // tabId -> { tabId, windowId, url, title, loadState, canGoBack, canGoForward, win, lastFrameAt, w, h, error }
let nextTabNum = 1;
const sentSceneHashes = new Set(); // Track which scene hashes renderer already cached

const OUTER_STATE_FILE = path.join(dataDir, 'outer-state.json');

function persistOuterState() {
  if (!engine) return;
  try {
    const data = {
      settings: engine.outer.settings,
      fs: engine.outer.fs,
      trashMeta: engine.outer.trashMeta,
      widgets: engine.outer.widgets,
      clipboardHistory: engine.outer.clipboardHistory,
    };
    fs.writeFileSync(OUTER_STATE_FILE, JSON.stringify(data), 'utf8');
  } catch (err) {
    // non-fatal
  }
}

let saveDebounce = null;
function scheduleSave() {
  if (saveDebounce) clearTimeout(saveDebounce);
  saveDebounce = setTimeout(persistOuterState, 400);
}

function loadOuterStateIfPresent() {
  try {
    if (!fs.existsSync(OUTER_STATE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(OUTER_STATE_FILE, 'utf8'));
    if (raw.settings) engine.outer.settings = { ...engine.outer.settings, ...raw.settings };
    if (raw.fs && raw.fs['/']) engine.outer.fs = raw.fs;
    if (raw.trashMeta) engine.outer.trashMeta = raw.trashMeta;
    if (raw.widgets) engine.outer.widgets = { ...engine.outer.widgets, ...raw.widgets, timerRunning: false, stopwatchRunning: false };
    if (Array.isArray(raw.clipboardHistory)) engine.outer.clipboardHistory = raw.clipboardHistory;
    engine.calcOuterStorage();
  } catch (err) {
    // corrupt state ignored gracefully
  }
}

// ---------------------------------------------------------------------------
// Offscreen Chromium Browser Tabs (section 2.5 & 4.6)
// Rendered via offscreen WebContents paint events straight onto a DOM <canvas>,
// so custom OS windows, Start menu, context menus, and dialogs ALWAYS layer above,
// and occluded host windows NEVER turn browser pages blank!
// ---------------------------------------------------------------------------
function getBrowserMetaList() {
  return Array.from(browserTabs.values()).map((t) => ({
    windowId: t.windowId,
    tabId: t.tabId,
    url: t.url,
    title: t.title || t.url || '新标签页',
    loadState: t.loadState,
    canGoBack: t.canGoBack,
    canGoForward: t.canGoForward,
    error: t.error || null,
    muted: t.muted,
  }));
}

function syncBrowsersToEngine() {
  if (!engine) return;
  engine.outer.browsers = getBrowserMetaList();
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('browser:tabs', getBrowserMetaList());
  }
}

function createBrowserTab(windowId, initialUrl = '') {
  const tabId = 'tab-' + (nextTabNum++);
  const ses = session.fromPartition('persist:nested-browser');
  // Strict sandboxed session: zero Node/FS/internal object exposure!
  const bWin = new BrowserWindow({
    show: false,
    width: 1024,
    height: 640,
    webPreferences: {
      offscreen: true,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      session: ses,
      spellcheck: false,
    },
  });
  bWin.webContents.setFrameRate(24);
  if (cliMute) bWin.webContents.setAudioMuted(true);

  const tab = {
    tabId,
    windowId,
    url: initialUrl || '',
    title: initialUrl ? '正在加载...' : '新标签页',
    loadState: initialUrl ? 'loading' : 'idle',
    canGoBack: false,
    canGoForward: false,
    error: null,
    muted: cliMute,
    win: bWin,
    lastPaintSend: 0,
    pendingFrame: null,
    w: 1024,
    h: 640,
  };
  browserTabs.set(tabId, tab);

  const pushNavState = () => {
    if (bWin.isDestroyed()) return;
    try {
      tab.canGoBack = bWin.webContents.navigationHistory ? bWin.webContents.navigationHistory.canGoBack() : bWin.webContents.canGoBack();
      tab.canGoForward = bWin.webContents.navigationHistory ? bWin.webContents.navigationHistory.canGoForward() : bWin.webContents.canGoForward();
    } catch {
      tab.canGoBack = false;
      tab.canGoForward = false;
    }
    syncBrowsersToEngine();
  };

  bWin.webContents.on('did-start-loading', () => {
    tab.loadState = 'loading';
    tab.error = null;
    pushNavState();
  });
  bWin.webContents.on('did-finish-load', () => {
    tab.loadState = 'loaded';
    tab.url = bWin.webContents.getURL();
    tab.title = bWin.webContents.getTitle() || tab.url;
    tab.error = null;
    pushNavState();
    bWin.webContents.invalidate();
  });
  bWin.webContents.on('did-fail-load', (_e, errorCode, errorDesc, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // ignore ERR_ABORTED
    tab.loadState = 'error';
    tab.error = `加载失败 (${errorCode}): ${errorDesc || '无法连接到目标页面'}`;
    if (validatedURL) tab.url = validatedURL;
    pushNavState();
  });
  bWin.webContents.on('page-title-updated', (_e, title) => {
    tab.title = title;
    pushNavState();
  });
  bWin.webContents.on('did-navigate', (_e, url) => {
    tab.url = url;
    pushNavState();
  });
  bWin.webContents.on('did-navigate-in-page', (_e, url) => {
    tab.url = url;
    pushNavState();
  });
  // Keep links that open new windows INSIDE our browser as internal tabs!
  bWin.webContents.setWindowOpenHandler(({ url }) => {
    if (url && /^https?:\/\//i.test(url)) {
      const nt = createBrowserTab(windowId, url);
      if (mainWin && !mainWin.isDestroyed()) {
        mainWin.webContents.send('browser:open-tab-event', { windowId, tabId: nt.tabId });
      }
    }
    return { action: 'deny' };
  });

  // Paint frame delivery to renderer canvas (throttled cleanly at ~25fps)
  const flushPaint = () => {
    if (!tab.pendingFrame || !mainWin || mainWin.isDestroyed()) return;
    const { image } = tab.pendingFrame;
    tab.pendingFrame = null;
    tab.lastPaintSend = Date.now();
    try {
      const sz = image.getSize();
      if (sz.width === 0 || sz.height === 0) return;
      const jpeg = image.toJPEG(82);
      mainWin.webContents.send('browser:frame', {
        tabId: tab.tabId,
        width: sz.width,
        height: sz.height,
        data: jpeg,
      });
    } catch {
      // ignore disposed image
    }
  };

  bWin.webContents.on('paint', (_e, _dirty, image) => {
    tab.pendingFrame = { image };
    const elapsed = Date.now() - tab.lastPaintSend;
    if (elapsed >= 38) flushPaint();
    else if (!tab._paintTimer) {
      tab._paintTimer = setTimeout(() => {
        tab._paintTimer = null;
        flushPaint();
      }, 40 - elapsed);
    }
  });

  if (initialUrl) {
    loadTabUrl(tab, initialUrl);
  }
  syncBrowsersToEngine();
  return tab;
}

function normalizeUrlInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || /^about:/i.test(s)) return s;
  if (/^[\w-]+(\.[\w-]+)+([:/?].*)?$/.test(s)) return 'https://' + s;
  // Treat plain text as Bilibili/web search fallback? Use Bing/Baidu search cleanly
  return 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(s);
}

function loadTabUrl(tab, rawUrl) {
  const url = normalizeUrlInput(rawUrl);
  if (!url) return;
  tab.url = url;
  tab.error = null;
  tab.loadState = 'loading';
  syncBrowsersToEngine();
  tab.win.loadURL(url, { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36' }).catch((err) => {
    if (err && err.code === 'ERR_ABORTED') return;
    tab.loadState = 'error';
    tab.error = '导航失败: ' + (err ? err.message : '未知错误');
    syncBrowsersToEngine();
  });
}

function closeBrowserTab(tabId) {
  const tab = browserTabs.get(tabId);
  if (!tab) return;
  if (tab._paintTimer) clearTimeout(tab._paintTimer);
  if (!tab.win.isDestroyed()) tab.win.destroy();
  browserTabs.delete(tabId);
  syncBrowsersToEngine();
}

function closeAllTabsForWindow(windowId) {
  for (const [id, tab] of Array.from(browserTabs.entries())) {
    if (tab.windowId === windowId) closeBrowserTab(id);
  }
}

function destroyAllBrowserTabs() {
  for (const id of Array.from(browserTabs.keys())) closeBrowserTab(id);
}

// ---------------------------------------------------------------------------
// State Snapshot Builder pushed from Main Process -> Renderer at 25 Hz
// Only sends heavy sceneJson ONCE per unique hash!
// ---------------------------------------------------------------------------
function buildRenderPayload() {
  const newScenes = {};
  const systemsOut = [];

  for (const sys of engine.systems.values()) {
    // Check if any sceneStore entry has a hash not yet cached by renderer
    const sceneRefs = {};
    for (const [wid, ent] of Object.entries(sys.sceneStore)) {
      sceneRefs[wid] = ent.hash;
      if (!sentSceneHashes.has(ent.hash)) {
        newScenes[ent.hash] = ent.sceneJson;
        sentSceneHashes.add(ent.hash);
      }
    }

    // Include loaded 3D display resource footprint in reported subsystem memory usage (2.8)
    let deviceMemBytes = 0;
    for (const ent of Object.values(sys.sceneStore)) deviceMemBytes += (ent.bytes || 0);
    const summary = sys.lastSummary || {};
    systemsOut.push({
      id: sys.id,
      parentId: sys.parentId,
      depth: sys.depth,
      name: sys.name,
      kernelFilePath: sys.kernelFilePath,
      status: sys.status,
      effectivelyPaused: engine.isEffectivelyPaused(sys.id),
      paused: sys.paused,
      ancestorPaused: engine.isAncestorPaused(sys.id),
      kernelError: sys.kernelError,
      virtualTime: sys.virtualTime,
      timeRate: sys.timeRate,
      totalBudget: sys.totalBudget,
      memQuota: sys.memQuota,
      storageQuota: sys.storageQuota,
      maxProcs: sys.maxProcs,
      memUsed: (sys.memUsed || 0) + deviceMemBytes,
      deviceMemBytes,
      storageUsed: sys.storageUsed,
      scheduler: sys.scheduler,
      msgFifo: sys.msgFifo,
      compilerTag: sys.compilerTag,
      childIds: [...sys.childIds],
      grant: { ...sys.pendingGrant },
      stats: { ...sys.stats },
      procs: summary.procs || [],
      logs: summary.logs || [],
      wm: sys.displayState.wm,
      apps: sys.displayState.apps,
      charts: sys.displayState.charts,
      players: sys.displayState.players,
      fx: sys.displayState.fx,
      sceneHashes: sceneRefs,
    });
  }

  const uiEvents = engine.uiEvents.splice(0, engine.uiEvents.length);
  const outerMemUsed = systemsOut.filter((s) => s.parentId === 'outer').reduce((sum, s) => sum + (s.memUsed || 0), 0);

  return {
    tickSeq: engine.nextTickSeq,
    outer: {
      id: 'outer',
      name: engine.outer.settings.systemName,
      paused: engine.outer.paused,
      totalBudget: engine.outer.totalBudget,
      memQuota: engine.outer.memQuota,
      memUsed: outerMemUsed,
      storageQuota: engine.outer.storageQuota,
      storageUsed: engine.outer.storageUsed,
      maxProcs: engine.outer.maxProcs,
      settings: engine.outer.settings,
      childGrants: engine.outer.childGrants,
      lastStats: engine.outer.lastStats,
      widgets: engine.outer.widgets,
      clipboardHistory: engine.outer.clipboardHistory,
      notifications: engine.outer.notifications.slice(0, 40),
      openWorkbooks: engine.outer.openWorkbookIds.map((id) => {
        const d = engine.outer.workbooks[id];
        return d ? { docId: d.docId, filePath: d.filePath, title: d.title, version: d.version, dirty: d.dirty } : null;
      }).filter(Boolean),
    },
    systems: systemsOut,
    projections: Array.from(engine.projections.values()),
    subscriptions: Array.from(engine.subscriptions.values()).map((s) => ({
      ...s,
      backlogCount: (engine.subBacklog.get(s.subId) || []).length,
    })),
    browsers: getBrowserMetaList(),
    newScenes,
    uiEvents,
  };
}

function broadcastState() {
  if (!mainWin || mainWin.isDestroyed() || !engine) return;
  mainWin.webContents.send('os:state', buildRenderPayload());
}

// ---------------------------------------------------------------------------
// IPC Handlers
// ---------------------------------------------------------------------------
function registerIpc() {
  ipcMain.handle('os:init', () => {
    return {
      state: buildRenderPayload(),
      dataDir,
      muted: cliMute,
    };
  });

  ipcMain.handle('os:reset', () => {
    destroyAllBrowserTabs();
    sentSceneHashes.clear();
    if (fs.existsSync(OUTER_STATE_FILE)) {
      try { fs.unlinkSync(OUTER_STATE_FILE); } catch {}
    }
    engine.reset();
    broadcastState();
    return { ok: true, state: buildRenderPayload() };
  });

  ipcMain.handle('os:inspect', () => {
    engine.outer.browsers = getBrowserMetaList();
    return engine.getBenchInspect();
  });

  ipcMain.handle('os:report-outer-windows', (_e, winList) => {
    engine.outer.windows = Array.isArray(winList) ? winList : [];
    return true;
  });

  // Outer settings & widgets
  ipcMain.handle('outer:update-settings', (_e, patch) => {
    engine.outer.settings = { ...engine.outer.settings, ...patch };
    scheduleSave();
    broadcastState();
    return engine.outer.settings;
  });
  ipcMain.handle('outer:update-widgets', (_e, patch) => {
    engine.outer.widgets = { ...engine.outer.widgets, ...patch };
    scheduleSave();
    broadcastState();
    return engine.outer.widgets;
  });
  ipcMain.handle('outer:clipboard-push', (_e, text, source) => {
    engine.pushClipboard(text, source);
    if (text) clipboard.writeText(String(text));
    scheduleSave();
    broadcastState();
    return true;
  });
  ipcMain.handle('outer:notifications-clear', () => {
    engine.outer.notifications = [];
    broadcastState();
    return true;
  });
  ipcMain.handle('outer:set-budget', (_e, budget) => {
    engine.setSubsystemBudget('outer', budget);
    broadcastState();
    return true;
  });
  ipcMain.handle('outer:set-quotas', (_e, q) => {
    if (q.memQuota != null) engine.outer.memQuota = Math.max(1024 * 1024, Number(q.memQuota));
    if (q.storageQuota != null) engine.outer.storageQuota = Math.max(512 * 1024, Number(q.storageQuota));
    if (q.maxProcs != null) engine.outer.maxProcs = Math.max(8, Number(q.maxProcs));
    broadcastState();
    return true;
  });

  // VFS across ANY layer
  ipcMain.handle('fs:list', (_e, sysId, dirPath) => engine.listSysDir(sysId, dirPath));
  ipcMain.handle('fs:read', (_e, sysId, filePath) => engine.readSysFile(sysId, filePath));
  ipcMain.handle('fs:write', (_e, sysId, filePath, content) => {
    const r = engine.writeSysFile(sysId, filePath, content);
    if (sysId === 'outer') scheduleSave();
    broadcastState();
    return r;
  });
  ipcMain.handle('fs:mkdir', (_e, sysId, dirPath) => {
    if (sysId === 'outer') {
      const ok = engine.outerEnsureDir(dirPath);
      scheduleSave();
      broadcastState();
      return { ok };
    }
    const sys = engine.systems.get(sysId);
    if (sys) sys.eventQueue.push({ type: 'fs_mkdir', path: dirPath });
    return { ok: true };
  });
  ipcMain.handle('fs:rename', (_e, sysId, oldPath, newPath) => {
    if (sysId === 'outer') {
      const r = engine.outerMove(oldPath, newPath);
      scheduleSave();
      broadcastState();
      return r;
    }
    const sys = engine.systems.get(sysId);
    if (sys) sys.eventQueue.push({ type: 'fs_rename', oldPath, newPath });
    return { ok: true };
  });
  ipcMain.handle('fs:delete', (_e, sysId, filePath, permanent) => {
    if (sysId === 'outer') {
      const r = permanent ? engine.outerDeletePermanent(filePath) : engine.outerDeleteToTrash(filePath);
      scheduleSave();
      broadcastState();
      return r;
    }
    const sys = engine.systems.get(sysId);
    if (sys) sys.eventQueue.push({ type: 'fs_delete', path: filePath });
    return { ok: true };
  });
  ipcMain.handle('fs:restore', (_e, trashPath) => {
    const r = engine.outerRestoreFromTrash(trashPath);
    scheduleSave();
    broadcastState();
    return r;
  });
  ipcMain.handle('fs:empty-trash', () => {
    const r = engine.outerEmptyTrash();
    scheduleSave();
    broadcastState();
    return r;
  });
  ipcMain.handle('fs:copy', (_e, sysId, srcPath, dstPath) => {
    if (sysId === 'outer') {
      const r = engine.outerCopy(srcPath, dstPath);
      scheduleSave();
      broadcastState();
      return r;
    }
    return engine.crossLayerCopyFile(sysId, srcPath, sysId, dstPath.split('/').slice(0, -1).join('/') || '/', true);
  });
  ipcMain.handle('fs:cross-copy', (_e, srcSysId, srcPath, dstSysId, dstDir, overwrite) => {
    const r = engine.crossLayerCopyFile(srcSysId, srcPath, dstSysId, dstDir, Boolean(overwrite));
    if (dstSysId === 'outer' && r.ok) scheduleSave();
    broadcastState();
    return r;
  });

  // Host disk Export / Import (section 2.11 & 2.12)
  ipcMain.handle('fs:export-host', async (_e, sysId, filePath) => {
    const rd = engine.readSysFile(sysId, filePath);
    if (!rd.ok) return rd;
    const defaultName = filePath.split('/').pop() || 'export.txt';
    const { canceled, filePath: hostPath } = await dialog.showSaveDialog(mainWin, {
      title: '保存到本机',
      defaultPath: defaultName,
    });
    if (canceled || !hostPath) return { ok: false, canceled: true };
    fs.writeFileSync(hostPath, rd.content, 'utf8');
    engine.pushNotification('已导出到本机', `${defaultName} 已保存至 ${hostPath}`, 'file');
    broadcastState();
    return { ok: true, hostPath };
  });
  ipcMain.handle('fs:import-host', async (_e, sysId, dstDir) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, {
      title: '从本机导入文件',
      properties: ['openFile'],
    });
    if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };
    const hp = filePaths[0];
    const name = path.basename(hp);
    const content = fs.readFileSync(hp, 'utf8');
    const dstPath = (dstDir === '/' ? '/' : dstDir + '/') + name;
    const r = engine.writeSysFile(sysId, dstPath, content);
    if (r.ok) {
      if (sysId === 'outer') scheduleSave();
      engine.pushNotification('已从本机导入', `${name} 已导入到 ${sysId}:${dstPath}`, 'file');
    }
    broadcastState();
    return { ...r, dstPath, name, content };
  });

  // Spreadsheets (outer)
  ipcMain.handle('sheet:open', (_e, filePath, createIfMissing) => {
    try {
      const doc = engine.openWorkbook(filePath, Boolean(createIfMissing));
      broadcastState();
      return { ok: true, doc: { docId: doc.docId, filePath: doc.filePath, title: doc.title, version: doc.version, dirty: doc.dirty, cols: doc.cols, rows: doc.rows, cells: doc.cells, computed: doc.computed, errors: doc.errors } };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('sheet:get', (_e, docId) => {
    const doc = engine.outer.workbooks[docId];
    if (!doc) return null;
    return { docId: doc.docId, filePath: doc.filePath, title: doc.title, version: doc.version, dirty: doc.dirty, cols: doc.cols, rows: doc.rows, cells: doc.cells, computed: doc.computed, errors: doc.errors };
  });
  ipcMain.handle('sheet:set-cell', (_e, docId, addr, raw, format) => {
    const doc = engine.outer.workbooks[docId];
    if (!doc) return { ok: false };
    doc.setCell(addr, raw, { format });
    engine.publishWorkbookUpdate(docId);
    broadcastState();
    return { ok: true, doc: { docId: doc.docId, version: doc.version, dirty: doc.dirty, cells: doc.cells, computed: doc.computed, errors: doc.errors } };
  });
  ipcMain.handle('sheet:set-batch', (_e, docId, updates) => {
    const doc = engine.outer.workbooks[docId];
    if (!doc) return { ok: false };
    doc.setCellsBatch(updates);
    engine.publishWorkbookUpdate(docId);
    broadcastState();
    return { ok: true, doc: { docId: doc.docId, version: doc.version, dirty: doc.dirty, cells: doc.cells, computed: doc.computed, errors: doc.errors } };
  });
  ipcMain.handle('sheet:undo', (_e, docId) => {
    const doc = engine.outer.workbooks[docId];
    if (!doc) return { ok: false };
    const changed = doc.undo();
    if (changed) engine.publishWorkbookUpdate(docId);
    broadcastState();
    return { ok: true, doc: { docId: doc.docId, version: doc.version, dirty: doc.dirty, cells: doc.cells, computed: doc.computed, errors: doc.errors } };
  });
  ipcMain.handle('sheet:redo', (_e, docId) => {
    const doc = engine.outer.workbooks[docId];
    if (!doc) return { ok: false };
    const changed = doc.redo();
    if (changed) engine.publishWorkbookUpdate(docId);
    broadcastState();
    return { ok: true, doc: { docId: doc.docId, version: doc.version, dirty: doc.dirty, cells: doc.cells, computed: doc.computed, errors: doc.errors } };
  });
  ipcMain.handle('sheet:save', (_e, docId, targetPath) => {
    const r = engine.saveWorkbook(docId, targetPath);
    if (r.ok) scheduleSave();
    broadcastState();
    return r;
  });
  ipcMain.handle('sheet:close', (_e, docId) => {
    engine.closeWorkbook(docId);
    broadcastState();
    return { ok: true };
  });
  ipcMain.handle('sheet:list-open', () => {
    return engine.outer.openWorkbookIds.map((id) => {
      const d = engine.outer.workbooks[id];
      return d ? { docId: d.docId, filePath: d.filePath, title: d.title, version: d.version, dirty: d.dirty } : null;
    }).filter(Boolean);
  });

  // Subsystem Lifecycle, Kernel, Compiler, Resources
  ipcMain.handle('sys:create', (_e, parentId, opts) => {
    try {
      const sys = engine.createSubsystem(parentId || 'outer', opts || {});
      broadcastState();
      return { ok: true, sysId: sys.id, parentId: sys.parentId, name: sys.name, depth: sys.depth };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('sys:pause', (_e, sysId) => {
    if (sysId === 'outer') engine.outer.paused = true;
    else engine.pauseSubsystem(sysId);
    broadcastState();
    return { ok: true };
  });
  ipcMain.handle('sys:resume', (_e, sysId) => {
    if (sysId === 'outer') engine.outer.paused = false;
    else engine.resumeSubsystem(sysId);
    broadcastState();
    return { ok: true };
  });
  ipcMain.handle('sys:step', (_e, sysId) => {
    const r = engine.stepSubsystemOnce(sysId);
    broadcastState();
    return r;
  });
  ipcMain.handle('sys:rate', (_e, sysId, rate) => {
    engine.setSubsystemRate(sysId, rate);
    broadcastState();
    return { ok: true };
  });
  ipcMain.handle('sys:restart', (_e, sysId) => {
    const r = engine.restartSubsystem(sysId);
    broadcastState();
    return r;
  });
  ipcMain.handle('sys:stop', (_e, sysId) => {
    const r = engine.stopSubsystem(sysId);
    broadcastState();
    return r;
  });
  ipcMain.handle('sys:budget', (_e, sysId, budget) => {
    engine.setSubsystemBudget(sysId, budget);
    broadcastState();
    return { ok: true };
  });
  ipcMain.handle('sys:quotas', (_e, sysId, quotas) => {
    const sys = engine.systems.get(sysId);
    if (sys) sys.eventQueue.push({ type: 'set_quotas', ...quotas });
    return { ok: true };
  });
  ipcMain.handle('sys:child-grant', (_e, parentId, childId, grants) => {
    engine.setChildGrant(parentId, childId, grants);
    broadcastState();
    return { ok: true };
  });
  ipcMain.handle('sys:rename', (_e, sysId, name) => {
    const sys = engine.systems.get(sysId);
    if (sys) {
      sys.name = String(name || sys.name);
      sys.eventQueue.push({ type: 'set_name', name: sys.name });
    }
    broadcastState();
    return { ok: true };
  });

  // Process controls inside a subsystem
  ipcMain.handle('proc:spawn', (_e, sysId, progPath, name, args, opts) => {
    engine.spawnInSubsystem(sysId, progPath, name, args || [], opts || {});
    return { ok: true };
  });
  ipcMain.handle('proc:kill', (_e, sysId, pid) => {
    const sys = engine.systems.get(sysId);
    if (sys) sys.eventQueue.push({ type: 'kill_proc', pid });
    return { ok: true };
  });
  ipcMain.handle('proc:suspend', (_e, sysId, pid) => {
    const sys = engine.systems.get(sysId);
    if (sys) sys.eventQueue.push({ type: 'suspend_proc', pid });
    return { ok: true };
  });
  ipcMain.handle('proc:resume', (_e, sysId, pid) => {
    const sys = engine.systems.get(sysId);
    if (sys) sys.eventQueue.push({ type: 'resume_proc', pid });
    return { ok: true };
  });
  ipcMain.handle('proc:quota', (_e, sysId, pid, quota) => {
    const sys = engine.systems.get(sysId);
    if (sys) sys.eventQueue.push({ type: 'set_proc_quota', pid, quota });
    return { ok: true };
  });
  ipcMain.handle('proc:compile-self', (_e, sysId, compPath) => {
    const sys = engine.systems.get(sysId);
    if (!sys) return { ok: false, error: '子系统不存在' };
    sys.eventQueue.push({ type: 'compile_self', path: compPath || '/system/compiler.sys' });
    return { ok: true };
  });

  // Snapshots / Restore / Fork
  ipcMain.handle('snap:create', (_e, sysId, savePath) => {
    const r = engine.createSnapshot(sysId, savePath);
    if (r.ok) {
      const sys = engine.systems.get(sysId);
      if (sys && sys.parentId === 'outer') scheduleSave();
    }
    broadcastState();
    return { ok: r.ok, path: r.path, size: r.size, error: r.error };
  });
  ipcMain.handle('snap:restore', (_e, sysId, parentId, snapPath) => {
    const rd = engine.readSysFile(parentId, snapPath);
    if (!rd.ok) return rd;
    const r = engine.restoreSnapshot(sysId, rd.content);
    broadcastState();
    return r;
  });
  ipcMain.handle('snap:fork', (_e, parentId, snapSrcSysId, snapPath) => {
    const rd = engine.readSysFile(snapSrcSysId, snapPath);
    if (!rd.ok) return rd;
    const r = engine.forkFromSnapshot(parentId, rd.content);
    broadcastState();
    return r;
  });

  // Messages to subsystem WM & Apps (strictly through kernel message queues!)
  ipcMain.handle('wm:msg', (_e, sysId, payload) => {
    engine.sendWmMsg(sysId, payload);
    return true;
  });
  ipcMain.handle('wm:raw-input', (_e, sysId, raw) => {
    engine.sendRawInput(sysId, raw);
    return true;
  });
  ipcMain.handle('app:msg', (_e, sysId, appId, windowId, payload) => {
    engine.sendAppMsg(sysId, appId, windowId, payload);
    return true;
  });

  // Cross-layer projections
  ipcMain.handle('proj:create', (_e, srcSysId, srcWinId, srcAppId, targetSysId) => {
    const p = engine.createProjection(srcSysId, srcWinId, srcAppId, targetSysId);
    broadcastState();
    return { ok: true, proj: p };
  });
  ipcMain.handle('proj:close', (_e, projId) => {
    engine.removeProjection(projId, 'user_closed');
    broadcastState();
    return { ok: true };
  });
  ipcMain.handle('proj:input', (_e, projId, appId, payload) => {
    const r = engine.forwardProjectionInput(projId, appId, payload);
    return r;
  });
  ipcMain.handle('proj:ancestors', (_e, sysId) => engine.getAncestors(sysId));

  // Browser tab IPC (Chromium offscreen WebContents)
  ipcMain.handle('browser:new-tab', (_e, windowId, url) => {
    const t = createBrowserTab(windowId, url || '');
    return { tabId: t.tabId, url: t.url, title: t.title, loadState: t.loadState };
  });
  ipcMain.handle('browser:navigate', (_e, tabId, url) => {
    const t = browserTabs.get(tabId);
    if (!t) return { ok: false };
    loadTabUrl(t, url);
    return { ok: true };
  });
  ipcMain.handle('browser:back', (_e, tabId) => {
    const t = browserTabs.get(tabId);
    if (t && !t.win.isDestroyed()) t.win.webContents.goBack();
    return true;
  });
  ipcMain.handle('browser:forward', (_e, tabId) => {
    const t = browserTabs.get(tabId);
    if (t && !t.win.isDestroyed()) t.win.webContents.goForward();
    return true;
  });
  ipcMain.handle('browser:reload', (_e, tabId) => {
    const t = browserTabs.get(tabId);
    if (t && !t.win.isDestroyed()) t.win.webContents.reload();
    return true;
  });
  ipcMain.handle('browser:stop', (_e, tabId) => {
    const t = browserTabs.get(tabId);
    if (t && !t.win.isDestroyed()) t.win.webContents.stop();
    return true;
  });
  ipcMain.handle('browser:close-tab', (_e, tabId) => {
    closeBrowserTab(tabId);
    return true;
  });
  ipcMain.handle('browser:close-window', (_e, windowId) => {
    closeAllTabsForWindow(windowId);
    return true;
  });
  ipcMain.handle('browser:resize', (_e, tabId, w, h) => {
    const t = browserTabs.get(tabId);
    if (!t || t.win.isDestroyed()) return false;
    const rw = Math.max(240, Math.min(2560, Math.round(w)));
    const rh = Math.max(160, Math.min(1440, Math.round(h)));
    if (t.w !== rw || t.h !== rh) {
      t.w = rw; t.h = rh;
      t.win.setContentSize(rw, rh);
      t.win.webContents.invalidate();
    }
    return true;
  });
  ipcMain.handle('browser:toggle-mute', (_e, tabId) => {
    const t = browserTabs.get(tabId);
    if (!t || t.win.isDestroyed()) return false;
    t.muted = cliMute ? true : !t.muted;
    t.win.webContents.setAudioMuted(t.muted);
    syncBrowsersToEngine();
    return t.muted;
  });
  ipcMain.on('browser:input', (_e, tabId, ev) => {
    const t = browserTabs.get(tabId);
    if (!t || t.win.isDestroyed() || !ev) return;
    try {
      t.win.webContents.sendInputEvent(ev);
      if (ev.type === 'mouseWheel') {
        t.win.webContents.invalidate();
      }
    } catch {
      // ignore unsupported event fields
    }
  });
  ipcMain.handle('browser:insert-text', (_e, tabId, text) => {
    const t = browserTabs.get(tabId);
    if (!t || t.win.isDestroyed()) return false;
    t.win.webContents.insertText(String(text || ''));
    return true;
  });
  ipcMain.handle('browser:list', () => getBrowserMetaList());
}

// ---------------------------------------------------------------------------
// App Startup
// ---------------------------------------------------------------------------
function createMainWindow() {
  mainWin = new BrowserWindow({
    title: 'Nested OS',
    width: cliWidth,
    height: cliHeight,
    useContentSize: true,
    backgroundColor: '#122036',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      webgl: true,
    },
  });

  mainWin.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  mainWin.on('closed', () => {
    destroyAllBrowserTabs();
    mainWin = null;
  });
}

app.whenReady().then(() => {
  engine = new NestedOSEngine({
    onOuterStateDirty: scheduleSave,
  });
  loadOuterStateIfPresent();
  registerIpc();
  createMainWindow();

  // Drive logical ticks from main process so occluded Windows Chromium never pauses OS!
  let broadcastCounter = 0;
  tickTimer = setInterval(() => {
    if (!engine) return;
    engine.tick(TICK_MS);
    broadcastCounter++;
    // Push updates at 25 Hz
    if (broadcastCounter >= 1) {
      broadcastCounter = 0;
      broadcastState();
    }
  }, TICK_MS);
});

app.on('before-quit', () => {
  if (tickTimer) clearInterval(tickTimer);
  persistOuterState();
  destroyAllBrowserTabs();
});

app.on('window-all-closed', () => {
  app.quit();
});
