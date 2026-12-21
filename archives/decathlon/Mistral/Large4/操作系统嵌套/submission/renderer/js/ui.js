/* ui.js —— 根系统桌面（宿主实现）与全局装配：根窗口管理、投送、图表管线、持久化、bench 接口。 */
(function () {
  'use strict';
  const { fsGet, fsWrite, fsList, fsMkdir, fsRead, fsCopy, fsSize } = SysCore;

  const params = new URLSearchParams(location.search);
  const dataDir = params.get('data-dir') || '';
  const fs = require('fs');
  const path = require('path');

  const world = new SysCore.World();
  window.World = world;
  world.kernelTemplate = Assets.kernel;
  world.seedFiles = Object.assign(Assets.seedFiles(), { '/Apps/term.mos': Assets.wm && readAsset('apps/term.mos') });
  function readAsset(rel) { return fs.readFileSync(path.join(fs.existsSync(path.join(__dirname, 'assets')) ? path.join(__dirname, 'assets') : path.join(__dirname, '..', 'assets'), rel), 'utf8'); }
  world.seedFiles['/Apps/term.mos'] = readAsset('apps/term.mos');

  // ---------- 持久化 ----------
  const storeFile = path.join(dataDir, 'world.json');
  world.recycle = [];
  world.clipboard = [];
  world.notifications = [];
  world.notes = [];
  world.dnd = false;
  function seedRoot() {
    const r = world.root.fs;
    fsMkdir(r, '/Documents'); fsMkdir(r, '/Demo'); fsMkdir(r, '/Downloads'); fsMkdir(r, '/System');
    fsWrite(r, '/Demo/sample.sheet', Assets.workbook);
    fsWrite(r, '/Demo/helicopter-24.scene', Assets.scene);
    fsWrite(r, '/Documents/欢迎.txt', '欢迎使用 Nested OS！\n\n桌面右键可新建子系统；子系统的内核源文件在 /System/<名称>/kernel.mos。\n');
    fsWrite(r, '/Documents/操作说明.md', window.HELP_TEXT || '');
    fsWrite(r, '/Downloads/下载说明.txt', '下载目录。\n');
  }
  function saveNow() {
    try {
      fs.writeFileSync(storeFile, JSON.stringify({
        innerCounter: world.innerCounter,
        rootFs: world.root.fs,
        settings: world.root.settings,
        recycle: world.recycle, clipboard: world.clipboard,
        notifications: world.notifications.slice(-100), notes: world.notes, dnd: world.dnd
      }));
    } catch (e) { console.error('save failed', e); }
  }
  world.saveSoon = (() => { let t = null; return () => { clearTimeout(t); t = setTimeout(saveNow, 800); }; })();
  function loadPersist() {
    try {
      if (fs.existsSync(storeFile)) {
        const d = JSON.parse(fs.readFileSync(storeFile, 'utf8'));
        world.innerCounter = d.innerCounter || 0;
        if (d.rootFs) world.root.fs = d.rootFs;
        if (d.settings) world.root.settings = d.settings;
        world.recycle = d.recycle || []; world.clipboard = d.clipboard || [];
        world.notifications = d.notifications || []; world.notes = d.notes || []; world.dnd = !!d.dnd;
        return true;
      }
    } catch (e) { console.error(e); }
    return false;
  }

  // ---------- 世界辅助 ----------
  world.procsOf = function (sys) {
    if (!sys.kernelProc) return [];
    const procs = sys.kernelProc.state.globals.procs || {};
    return Object.keys(procs).map(k => {
      const h = procs[k];
      return { pid: h.pid, name: h.name, status: h.state.status, msgs: h.msgs.length, quota: h.quota, err: h.state.err, handle: h };
    });
  };
  world.setProcStatus = function (sys, pid, st) {
    const procs = sys.kernelProc && sys.kernelProc.state.globals.procs || {};
    const h = procs[String(pid)];
    if (h) { h.state.status = st; h.status = st; }
  };
  world.killProc = function (sys, pid) {
    const procs = sys.kernelProc && sys.kernelProc.state.globals.procs || {};
    const h = procs[String(pid)];
    if (h) { h.state.status = 'done'; h.status = 'ended'; }
  };

  // ---------- 根桌面 ----------
  const UI = {
    rootWindows: [], winSeq: 1, zSeq: 10,
    projections: [],
    startOpen: false, ctxMenu: null,
    sysViews: new Map(), // sysId -> SysView
  };
  window.UI = UI;
  UI.renderRoot = () => renderRoot();

  const appRoot = document.getElementById('app');
  let deskEl, iconLayer, taskbarEl, startMenuEl, winLayer, overlayLayer;

  const ROOT_APPS = {
    files: { title: '文件管理器', glyph: '🗂', make: (w, o) => new RootApps.FilesApp(w, o && o.sys) },
    spreadsheet: { title: '电子表格', glyph: '📗', make: (w, o) => { const s = new RootApps.Spreadsheet(w); if (o && o.path) s._pendingPath = o.path; return s; } },
    widgets: { title: '小组件', glyph: '🧩', make: (w) => new RootApps.WidgetsApp(w) },
    editor: { title: '程序编辑器', glyph: '📝', make: (w, o) => new RootApps.EditorApp(w, o) },
    browser: { title: '浏览器', glyph: '🌐', make: (w) => new BrowserApp(w) },
    tasks: { title: '任务管理器', glyph: '⚙', make: (w) => new RootApps.TasksApp(w) },
    settings: { title: '设置', glyph: '🔧', make: (w) => new RootApps.SettingsApp(w) },
    help: { title: '操作说明', glyph: '❓', make: (w) => new RootApps.HelpApp(w) },
  };

  const DESKTOP_ICONS = [
    { app: 'files', label: '文件管理器', glyph: '🗂' },
    { app: 'spreadsheet', label: '电子表格', glyph: '📗' },
    { app: 'widgets', label: '小组件', glyph: '🧩' },
    { app: 'editor', label: '程序编辑器', glyph: '📝' },
    { app: 'browser', label: '浏览器', glyph: '🌐' },
    { app: 'tasks', label: '任务管理器', glyph: '⚙' },
    { app: 'settings', label: '设置', glyph: '🔧' },
    { app: 'help', label: '操作说明', glyph: '❓' },
    { app: 'system-new', label: '新建子系统', glyph: '🖥' },
  ];

  function renderRoot() {
    appRoot.innerHTML = '';
    deskEl = document.createElement('div');
    deskEl.className = 'desktop';
    deskEl.dataset.testid = 'os-desktop';
    deskEl.dataset.systemId = 'outer';
    const wp = Assets.wallpapers[world.root.settings.wallpaper] || Assets.wallpapers.aurora;
    deskEl.style.background = `url("${wp}") center/cover`;
    appRoot.appendChild(deskEl);
    iconLayer = document.createElement('div');
    iconLayer.className = 'desktop-icons';
    for (const ic of DESKTOP_ICONS) {
      const d = document.createElement('div');
      d.className = 'dicon'; d.dataset.testid = 'desktop-icon'; d.dataset.appId = ic.app;
      d.innerHTML = `<div class="glyph">${ic.glyph}</div><div>${ic.label}</div>`;
      d.addEventListener('click', (e) => { e.stopPropagation(); selectIcon(d); });
      d.addEventListener('dblclick', (e) => { e.stopPropagation(); launchIcon(ic); });
      iconLayer.appendChild(d);
    }
    deskEl.appendChild(iconLayer);
    winLayer = document.createElement('div');
    winLayer.style.cssText = 'position:absolute;inset:0;bottom:44px;pointer-events:none';
    deskEl.appendChild(winLayer);
    overlayLayer = document.createElement('div');
    overlayLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:90000';
    deskEl.appendChild(overlayLayer);
    // 任务栏
    taskbarEl = document.createElement('div');
    taskbarEl.className = 'taskbar'; taskbarEl.dataset.testid = 'taskbar';
    const start = document.createElement('button');
    start.className = 'start-btn'; start.dataset.testid = 'start-toggle'; start.textContent = '⊞';
    start.addEventListener('click', (e) => { e.stopPropagation(); UI.startOpen = !UI.startOpen; renderStartMenu(); });
    taskbarEl.appendChild(start);
    const items = document.createElement('div'); items.className = 'task-items'; items.dataset.testid = 'task-items';
    for (const w of UI.rootWindows) {
      const b = document.createElement('button');
      b.className = 'task-item' + (w.focused && w.state !== 'min' ? ' active' : '');
      b.dataset.testid = 'taskbar-item'; b.dataset.windowId = w.id;
      b.textContent = w.title;
      b.addEventListener('click', () => { if (w.state === 'min') { w.state = 'normal'; } focusWin(w); renderWindows(); });
      items.appendChild(b);
    }
    taskbarEl.appendChild(items);
    const tray = document.createElement('div'); tray.className = 'tray';
    const wbtn = document.createElement('button'); wbtn.className = 'tray-btn'; wbtn.dataset.testid = 'widgets-toggle'; wbtn.textContent = '🧩';
    wbtn.addEventListener('click', () => { UI.widgetsOpen = !UI.widgetsOpen; renderOverlay(); });
    const nbtn = document.createElement('button'); nbtn.className = 'tray-btn'; nbtn.dataset.testid = 'notifications-toggle'; nbtn.textContent = '🔔';
    nbtn.addEventListener('click', () => { UI.notifOpen = !UI.notifOpen; renderOverlay(); });
    const clock = document.createElement('span'); clock.className = 'clock'; clock.dataset.testid = 'clock'; clock.textContent = world.root.clock.toFixed(1) + 's';
    tray.appendChild(wbtn); tray.appendChild(nbtn); tray.appendChild(clock);
    taskbarEl.appendChild(tray);
    deskEl.appendChild(taskbarEl);
    // 右键菜单
    deskEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showContextMenu(null, e.clientX, e.clientY, deskEl);
    });
    deskEl.addEventListener('pointerdown', (e) => {
      if (e.target === deskEl || e.target === iconLayer) { clearSel(); closeStart(); }
    });
    renderStartMenu();
    renderOverlay();
    renderWindows();
  }

  function selectIcon(d) { document.querySelectorAll('.dicon.sel').forEach(x => x.classList.remove('sel')); d.classList.add('sel'); }
  function clearSel() { document.querySelectorAll('.dicon.sel').forEach(x => x.classList.remove('sel')); }
  function launchIcon(ic) {
    if (ic.app === 'system-new') {
      const s = world.createSubsystem(world.root, world.kernelTemplate, world.seedFiles);
      openSystemWindow(s);
      toast('已创建子系统 ' + s.name);
    } else openApp(ic.app);
  }

  function renderStartMenu() {
    if (startMenuEl) { startMenuEl.remove(); startMenuEl = null; }
    if (!UI.startOpen) return;
    startMenuEl = document.createElement('div');
    startMenuEl.className = 'start-menu'; startMenuEl.dataset.testid = 'start-menu';
    const search = document.createElement('input'); search.className = 'search'; search.placeholder = '搜索应用…'; search.dataset.testid = 'start-search';
    startMenuEl.appendChild(search);
    for (const [id, a] of Object.entries(ROOT_APPS)) {
      const d = document.createElement('div');
      d.className = 'start-item'; d.dataset.testid = 'launch-' + id;
      d.innerHTML = `<div class="glyph">${a.glyph}</div><div>${a.title}</div>`;
      d.addEventListener('click', () => { closeStart(); openApp(id); });
      startMenuEl.appendChild(d);
    }
    deskEl.appendChild(startMenuEl);
  }
  function closeStart() { UI.startOpen = false; if (startMenuEl) { startMenuEl.remove(); startMenuEl = null; } }

  function renderOverlay() {
    if (!overlayLayer) return;
    overlayLayer.innerHTML = '';
    overlayLayer.style.pointerEvents = 'none';
    if (UI.widgetsOpen) {
      const w = new RootApps.WidgetsApp({});
      const holder = document.createElement('div');
      holder.className = 'widgets-panel'; holder.dataset.testid = 'widgets-panel';
      holder.style.pointerEvents = 'auto';
      w.mount(holder);
      UI._widgetsApp = w;
      overlayLayer.appendChild(holder);
    }
    if (UI.notifOpen) {
      const p = document.createElement('div');
      p.className = 'notif-center'; p.dataset.testid = 'notif-center'; p.style.pointerEvents = 'auto';
      p.innerHTML = '<b>通知中心</b>' + (world.dnd ? '（免打扰中）' : '');
      const list = document.createElement('div'); list.dataset.testid = 'widget-notifications';
      for (const n of world.notifications.slice(-30).reverse()) {
        const d = document.createElement('div'); d.className = 'notif-item';
        d.innerHTML = `<div>${n.text}</div><div class="t">${n.title} · 系统虚拟时 t=${n.t.toFixed(1)}s</div>`;
        list.appendChild(d);
      }
      p.appendChild(list);
      overlayLayer.appendChild(p);
    }
  }

  // ---------- 根窗口管理 ----------
  function openApp(appId, opts) {
    const def = ROOT_APPS[appId];
    if (!def) return null;
    const id = 'rw' + UI.winSeq++;
    const w = { id, appId, title: def.title, x: 120 + (UI.winSeq % 8) * 36, y: 60 + (UI.winSeq % 8) * 30, w: 760, h: 500, z: UI.zSeq++, state: 'normal', focused: true, opts };
    UI.rootWindows.push(w);
    for (const o of UI.rootWindows) o.focused = false;
    w.focused = true;
    renderWindows();
    renderRootTaskbarOnly();
    return w;
  }
  UI.openApp = openApp;
  UI.rootAppsList = () => UI.rootWindows.filter(w => w.appId !== 'system' && w.appId !== 'projection').map(w => ({ id: w.id, title: w.title, state: w.state }));
  UI.closeApp = (id) => { const i = UI.rootWindows.findIndex(w => w.id === id); if (i >= 0) { const w = UI.rootWindows[i]; w.app && w.app.unmount && w.app.unmount(); UI.rootWindows.splice(i, 1); renderWindows(); renderRootTaskbarOnly(); } };

  function openSystemWindow(sys) {
    const id = 'rw' + UI.winSeq++;
    const w = { id, appId: 'system', sysId: sys.id, title: '子系统 ' + sys.name, x: 160 + (UI.winSeq % 6) * 40, y: 50 + (UI.winSeq % 6) * 28, w: 900, h: 620, z: UI.zSeq++, state: 'normal', focused: true };
    UI.rootWindows.push(w);
    renderWindows();
    renderRootTaskbarOnly();
    return w;
  }
  UI.openSystemWindow = openSystemWindow;

  function focusWin(w) {
    for (const o of UI.rootWindows) o.focused = false;
    w.focused = true; w.z = UI.zSeq++;
    renderWindows(); renderRootTaskbarOnly();
  }

  function renderRootTaskbarOnly() {
    const items = taskbarEl && taskbarEl.querySelector('.task-items');
    if (!items) return;
    items.innerHTML = '';
    for (const w of UI.rootWindows) {
      const b = document.createElement('button');
      b.className = 'task-item' + (w.focused && w.state !== 'min' ? ' active' : '');
      b.dataset.testid = 'taskbar-item'; b.dataset.windowId = w.id;
      b.textContent = w.title;
      b.addEventListener('click', () => { if (w.state === 'min') w.state = 'normal'; focusWin(w); });
      items.appendChild(b);
    }
  }

  function renderWindows() {
    if (!winLayer) return;
    winLayer.innerHTML = '';
    const sorted = [...UI.rootWindows].sort((a, b) => a.z - b.z);
    for (const w of sorted) {
      if (w.state === 'min') continue;
      const el = document.createElement('div');
      el.className = 'app-window' + (w.focused ? ' focused' : '');
      el.dataset.testid = 'app-window';
      el.dataset.windowId = w.id;
      el.dataset.appId = w.appId;
      el.dataset.systemId = w.appId === 'system' ? w.sysId : 'outer';
      if (w.appId === 'projection') {
        el.dataset.sourceSystemId = w.srcSysId;
        el.dataset.sourceWindowId = w.srcWinId;
        el.dataset.sourceAppId = w.srcAppId;
      }
      el.style.cssText = `position:absolute;left:${w.x}px;top:${w.y}px;width:${w.w}px;height:${w.h}px;z-index:${w.z};pointer-events:auto`;
      // 标题栏
      const tb = document.createElement('div');
      tb.className = 'window-titlebar'; tb.dataset.testid = 'window-titlebar';
      tb.innerHTML = `<span class="wicon">${(ROOT_APPS[w.appId] || { glyph: '🖥' }).glyph || '🖥'}</span><span class="wtitle"></span>`;
      tb.querySelector('.wtitle').textContent = w.title + (w.appId === 'projection' ? `（投送自 ${w.srcSysId}/${w.srcAppId}）` : '');
      const btns = document.createElement('div'); btns.className = 'win-btns';
      const mkb = (t, id, fn) => { const b = document.createElement('button'); b.className = 'win-btn'; b.textContent = t; b.dataset.testid = id; b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); btns.appendChild(b); };
      mkb('—', 'window-minimize', () => { w.state = 'min'; renderWindows(); renderRootTaskbarOnly(); });
      mkb('▢', 'window-maximize', () => {
        if (w.state === 'max') { w.state = 'normal'; Object.assign(w, w.prev); }
        else { w.prev = { x: w.x, y: w.y, w: w.w, h: w.h }; w.state = 'max'; w.x = 0; w.y = 0; w.w = deskEl.clientWidth; w.h = deskEl.clientHeight - 44; }
        renderWindows();
      });
      mkb('✕', 'window-close', () => {
        if (w.appId === 'system') {
          const sys = world.get(w.sysId);
          if (sys && !confirm('关闭系统窗口将停止整个子树 ' + sys.name + '，是否继续？')) return;
          if (sys) world.closeSystem(sys);
        }
        if (w.appId === 'projection') { endProjection(w); }
        UI.closeApp(w.id);
      });
      tb.appendChild(btns);
      tb.addEventListener('dblclick', () => { const b = el => {}; tb.querySelector('[data-testid="window-maximize"]').click(); });
      el.appendChild(tb);
      // 内容
      const body = document.createElement('div');
      body.className = 'window-body';
      if (w.appId === 'system') {
        const sys = world.get(w.sysId);
        if (sys) {
          const holder = document.createElement('div');
          holder.style.cssText = 'position:absolute;inset:0';
          body.appendChild(holder);
          const sv = new SysView.SysView(world, sys, holder);
          UI.sysViews.set(sys.id, sv);
          w.sysView = sv;
        } else body.innerHTML = '<div style="color:#f88;padding:10px">子系统已关闭</div>';
      } else if (w.appId === 'projection') {
        mountProjectionContent(w, body);
      } else {
        w.app = ROOT_APPS[w.appId].make(w, w.opts);
        w.app.mount(body);
      }
      el.appendChild(body);
      // 拖动/缩放
      attachRootWinDrag(w, el, tb, body);
      winLayer.appendChild(el);
    }
  }

  function attachRootWinDrag(w, el, tb, body) {
    tb.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.win-btn')) return;
      focusWin(w);
      if (w.state === 'max') return;
      const sx = e.clientX, sy = e.clientY, ox = w.x, oy = w.y;
      let snap = null;
      const mv = (ev) => {
        w.x = ox + ev.clientX - sx; w.y = oy + ev.clientY - sy;
        if (ev.clientY < 8) snap = 'max';
        else if (ev.clientX < 6) snap = 'left';
        else if (ev.clientX > window.innerWidth - 6) snap = 'right';
        else snap = null;
        renderWindows();
      };
      const up = (ev) => {
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
        if (snap === 'left') { w.x = 0; w.y = 0; w.w = deskEl.clientWidth / 2; w.h = deskEl.clientHeight - 44; }
        else if (snap === 'right') { w.x = deskEl.clientWidth / 2; w.y = 0; w.w = deskEl.clientWidth / 2; w.h = deskEl.clientHeight - 44; }
        else if (snap === 'max') { w.state = 'max'; w.x = 0; w.y = 0; w.w = deskEl.clientWidth; w.h = deskEl.clientHeight - 44; }
        renderWindows();
      };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
    });
    const rz = document.createElement('div');
    rz.className = 'window-resize'; rz.dataset.testid = 'window-resize';
    rz.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); e.preventDefault();
      if (w.state === 'max') return;
      let lx = e.clientX, ly = e.clientY;
      const mv = (ev) => { w.w = Math.max(260, w.w + ev.clientX - lx); w.h = Math.max(180, w.h + ev.clientY - ly); lx = ev.clientX; ly = ev.clientY; renderWindows(); };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
    });
    el.appendChild(rz);
  }

  // ---------- 右键菜单 ----------
  function showContextMenu(sys, x, y, host) {
    closeCtx();
    const m = document.createElement('div');
    m.className = 'ctx-menu';
    const mk = (label, fn) => { const d = document.createElement('div'); d.className = 'ctx-item'; d.textContent = label; d.addEventListener('click', () => { closeCtx(); fn(); }); m.appendChild(d); };
    mk('新建子系统', () => { const s = world.createSubsystem(sys || world.root, world.kernelTemplate, world.seedFiles); if (!sys || sys.isRoot) openSystemWindow(s); else sysInputTo(sys, { kind: 'syscmd', cmd: 'new' }); toast('已创建 ' + s.name); });
    mk('刷新', () => renderRoot());
    m.style.left = Math.min(x, window.innerWidth - 200) + 'px';
    m.style.top = Math.min(y, window.innerHeight - 120) + 'px';
    (host || document.body).appendChild(m);
    UI.ctxMenu = m;
    setTimeout(() => document.addEventListener('pointerdown', closeCtx, { once: true }), 0);
  }
  UI.showContextMenu = showContextMenu;
  function sysInputTo(sys, ev) { world.deliver(sys.id, Object.assign({ type: 'input' }, ev)); }
  function closeCtx() { if (UI.ctxMenu) { UI.ctxMenu.remove(); UI.ctxMenu = null; } }

  // ---------- 提示/通知 ----------
  UI.toast = function (text) {
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = text;
    appRoot.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  };
  UI.notify = function (title, text) {
    if (!world.dnd) world.notifications.push({ title, text, t: world.root.clock });
    world.saveSoon();
    renderOverlay();
  };
  UI.openKernelSource = function (sys) {
    openApp('editor', { path: '/System/' + sys.name + '/kernel.mos' });
  };
  UI.applyScale = function () {
    document.documentElement.style.fontSize = (16 * (world.root.settings.scale || 1)) + 'px';
  };

  // ---------- 投送 ----------
  function createProjection(srcSysId, srcWinId, targetSysId) {
    // 每个源窗口至多一个投送窗口
    const exist = UI.projections.find(p => p.srcSysId === srcSysId && p.srcWinId === srcWinId);
    if (exist) { focusWin(exist.win); return; }
    const srcSys = world.get(srcSysId);
    const target = world.get(targetSysId) || world.root;
    const w = { id: 'rw' + UI.winSeq++, appId: 'projection', srcSysId, srcWinId, srcAppId: srcSys && srcSys.display.ops['wins'] ? (srcSys.display.ops['wins'].list.find(x => x.id === srcWinId) || {}).app || 'app' : 'app', title: '投送', x: 200, y: 120, w: 640, h: 420, z: UI.zSeq++, state: 'normal', focused: true };
    UI.projections.push({ win: w, srcSysId, srcWinId, targetId: target.id });
    if (target.isRoot) {
      UI.rootWindows.push(w);
      for (const o of UI.rootWindows) o.focused = false;
      w.focused = true;
      renderWindows(); renderRootTaskbarOnly();
    } else {
      // 投送到子系统桌面：由宿主在目标桌面渲染投送外框
      const sv = UI.sysViews.get(target.id);
      if (sv) { w.hostEl = mountProjectionOnSysView(sv, w); }
    }
    toast('已投送到 ' + target.name);
  }
  function endProjection(pw) {
    const i = UI.projections.findIndex(p => p.win === pw);
    if (i >= 0) UI.projections.splice(i, 1);
    if (pw.hostEl) pw.hostEl.remove();
    const srcSys = world.get(pw.srcSysId);
    if (srcSys) world.deliver(pw.srcSysId, { type: 'input', kind: 'unprojected', winid: pw.srcWinId });
  }
  function mountProjectionContent(w, body) {
    const srcSys = world.get(w.srcSysId);
    if (!srcSys) { body.innerHTML = '<div style="color:#f88;padding:8px">源系统已关闭，投送结束</div>'; return; }
    const has3d = srcSys.display.scene['win:' + w.srcWinId] || srcSys.display.scene['res:' + w.srcWinId];
    if (has3d) {
      const cv = document.createElement('canvas');
      cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
      body.appendChild(cv);
      const gs = new GLScene(cv);
      w.gl = gs;
      const res = srcSys.display.scene['res:' + w.srcWinId];
      if (res) gs.loadResource(res);
      const fr = srcSys.display.scene['win:' + w.srcWinId];
      if (fr) gs.renderFrame(fr);
      w.paintHandler = (sid, key) => {
        if (sid !== w.srcSysId) return;
        if (key === 'res:' + w.srcWinId) { const r = world.get(w.srcSysId).display.scene[key]; if (r) gs.loadResource(r); }
        if (key === 'win:' + w.srcWinId) { const f = world.get(w.srcSysId).display.scene[key]; if (f) gs.renderFrame(f); }
      };
      world.on('paint3d', w.paintHandler);
    } else {
      const holder = document.createElement('div');
      holder.style.cssText = 'position:absolute;inset:0;overflow:auto';
      body.appendChild(holder);
      w.paintHandler = (sid, key) => {
        if (sid !== w.srcSysId || key !== 'win:' + w.srcWinId) return;
        const ops = world.get(w.srcSysId).display.ops[key];
        holder.innerHTML = '';
        if (ops) holder.appendChild(SysView.renderView(ops, null, null));
      };
      world.on('paint', w.paintHandler);
      const ops = srcSys.display.ops['win:' + w.srcWinId];
      if (ops) holder.appendChild(SysView.renderView(ops, null, null));
    }
    // 输入转发到源系统
    body.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const r = body.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height;
      world.deliver(w.srcSysId, { type: 'input', kind: 'content', winid: w.srcWinId, ev: { kind: 'pointer', x: nx, y: ny, btn: e.button } });
    });
    body.addEventListener('wheel', (e) => { e.stopPropagation(); world.deliver(w.srcSysId, { type: 'input', kind: 'content', winid: w.srcWinId, ev: { kind: 'wheel', d: e.deltaY / 100 } }); }, { passive: true });
    body.addEventListener('click', (e) => {
      const t = e.target.closest('[data-testid]');
      e.stopPropagation();
      world.deliver(w.srcSysId, { type: 'input', kind: 'content', winid: w.srcWinId, ev: { kind: 'click', id: t && t.dataset.testid, testid: t && t.dataset.testid, value: t && t.value } });
    });
  }
  function mountProjectionOnSysView(sv, w) {
    const el = document.createElement('div');
    el.className = 'app-window';
    el.dataset.testid = 'app-window';
    el.dataset.appId = 'projection';
    el.dataset.systemId = sv.sys.id;
    el.dataset.sourceSystemId = w.srcSysId;
    el.dataset.sourceWindowId = w.srcWinId;
    el.style.cssText = `position:absolute;left:${w.x}px;top:${w.y}px;width:${w.w}px;height:${w.h}px;z-index:9000`;
    el.innerHTML = '<div class="window-titlebar" data-testid="window-titlebar"><span class="wtitle">投送</span></div><div class="window-body"></div>';
    sv.winLayer.appendChild(el);
    mountProjectionContent(w, el.querySelector('.window-body'));
    return el;
  }
  world.on('project', (srcSysId, winId, targetSysId) => createProjection(srcSysId, winId, targetSysId || 'outer'));
  world.on('unproject', (srcSysId, winId) => {
    const p = UI.projections.find(p => p.srcSysId === srcSysId && p.srcWinId === winId);
    if (p) endProjection(p.win);
  });

  // ---------- 图表数据管线（根系统侧） ----------
  function processRootInbox() {
    const evs = world.root.inbox.splice(0);
    for (const ev of evs) {
      if (ev.type === 'chart-sub') {
        const exists = world.chartSubs.find(s => s.subId === ev.subId);
        if (!exists) {
          world.chartSubs.push({ subId: ev.subId, sysId: ev.sysId, workbook: ev.workbook, workbookPath: null, range: ev.range, labelCol: ev.labelCol, series: ev.series, version: 0 });
        }
        const sub = world.chartSubs.find(s => s.subId === ev.subId);
        // 找到已打开的工作簿：按路径匹配打开中的电子表格窗口
        const sheetWin = UI.rootWindows.find(w => w.appId === 'spreadsheet' && w.app && w.app.path);
        if (sheetWin) {
          sub.workbookPath = sheetWin.app.path;
          sub.workbook = sheetWin.app.wb.title;
          const vals = RootApps.readRange(sheetWin.app.wb.cells, sub.range);
          sub.version++;
          world.deliver(sub.sysId, { type: 'data', subId: sub.subId, version: sub.version, workbook: sub.workbook, range: sub.range, labelCol: sub.labelCol, series: sub.series, values: vals });
        } else {
          world.deliver(ev.sysId, { type: 'data', subId: ev.subId, version: 0, workbook: ev.workbook, range: ev.range, labelCol: ev.labelCol, series: ev.series, values: { rows: [] }, err: '请先在根系统打开工作簿' });
        }
      } else if (ev.type === 'chart-unsub') {
        world.chartSubs = world.chartSubs.filter(s => s.subId !== ev.subId);
      }
    }
  }

  // ---------- 主循环 ----------
  let lastPaint = 0;
  function frame() {
    try {
      world.tick();
      processRootInbox();
      const clock = taskbarEl && taskbarEl.querySelector('.clock');
      if (clock) clock.textContent = world.root.clock.toFixed(1) + 's';
      const now = performance.now();
      if (now - lastPaint > 120) {
        lastPaint = now;
        for (const [id, sv] of UI.sysViews) { if (world.get(id)) { try { sv.paint(); } catch (e) { console.error(e); } } }
        renderRootTaskbarOnly();
      }
    } catch (e) {
      console.error('frame error', e);
      window.__frameErr = String(e.stack || e);
    }
    requestAnimationFrame(frame);
  }
  // 即使窗口被遮挡 rAF 停摆，也用定时器兜底推进（作品不能因遮挡停止）
  setInterval(() => { try { world.tick(); processRootInbox(); } catch (e) { console.error(e); } }, 50);

  // 世界变化时刷新根界面
  world.on('change', () => { renderRoot(); });
  world.on('kernelError', (sys) => { UI.toast('子系统 ' + sys.name + ' 内核错误: ' + sys.kernelError); });

  // ---------- 启动 ----------
  function boot() {
    if (!loadPersist()) seedRoot();
    document.documentElement.style.setProperty('--accent', world.root.settings.accent || '#7c5cff');
    UI.applyScale();
    renderRoot();
    requestAnimationFrame(frame);
  }

  // ---------- bench 接口 ----------
  window.bench = {
    version: 1,
    ready() { return Promise.resolve(); },
    reset() {
      return new Promise((resolve) => {
        try { fs.rmSync(dataDir, { recursive: true, force: true }); fs.mkdirSync(dataDir, { recursive: true }); } catch (e) {}
        world.chartSubs = [];
        for (const c of [...world.root.children]) world.closeSystem(c);
        world.root.inbox = [];
        world.innerCounter = 0;
        world.recycle = []; world.clipboard = []; world.notifications = []; world.notes = []; world.dnd = false;
        world.root.settings = { wallpaper: 'aurora', accent: '#7c5cff', scale: 1, sysName: 'outer' };
        world.root.fs = SysCore.fsNode('', 'dir');
        world.root.clock = 0;
        seedRoot();
        UI.rootWindows.slice().forEach(w => UI.closeApp(w.id));
        UI.projections.slice().forEach(p => endProjection(p.win));
        UI.sysViews.clear();
        document.documentElement.style.setProperty('--accent', '#7c5cff');
        UI.applyScale();
        renderRoot();
        resolve();
      });
    },
    inspect() {
      const systems = world.allSystems().map(s => ({ id: s.id, parentId: s.parent ? s.parent.id : null, name: s.name, state: s.state }));
      const windows = [];
      for (const w of UI.rootWindows) windows.push({ id: w.id, systemId: w.appId === 'system' ? w.sysId : 'outer', appId: w.appId, title: w.title, state: w.state });
      for (const s of world.allSystems()) {
        if (s.isRoot) continue;
        const wl = s.display.ops['wins'];
        if (wl && wl.list) for (const x of wl.list) windows.push({ id: x.id, systemId: s.id, appId: x.app, title: x.title, state: x.state });
      }
      const browsers = [];
      for (const w of UI.rootWindows) {
        if (w.appId === 'browser' && w.app) {
          for (const t of w.app.tabs) browsers.push({ windowId: w.id, tabId: t.id, url: t.view.getAttribute('src') || t.url, loadState: w.app.loading ? 'loading' : 'complete' });
        }
      }
      const players = [];
      for (const s of world.allSystems()) {
        if (s.isRoot) continue;
        for (const key of Object.keys(s.display.scene)) {
          const m = /^win:(.+)$/.exec(key);
          if (!m) continue;
          const f = s.display.scene[key];
          const wl = (s.display.ops['wins'] || { list: [] }).list.find(x => x.id === m[1]);
          players.push({ windowId: m[1], systemId: s.id, state: f.mode || 'show', position: f.t || 0, duration: f.dur || 15, rate: f.rate || 1, scene: '/Demo/helicopter-24.scene', frameTime: f.t || 0 });
        }
      }
      const charts = world.chartSubs.map(s => {
        const sys = world.get(s.sysId);
        let windowId = null;
        if (sys) { const wl = (sys.display.ops['wins'] || { list: [] }).list; const c = wl.find(x => (x.app || '').includes('charts')); if (c) windowId = c.id; }
        return { windowId, systemId: s.sysId, sourceTitle: s.workbook, range: s.range, chartType: 'bar', connectionState: '已连接 v' + s.version };
      });
      const projections = UI.projections.map(p => ({ windowId: p.win.id, systemId: p.win.appId === 'projection' && p.targetId !== 'outer' ? p.targetId : 'outer', sourceSystemId: p.srcSysId, sourceWindowId: p.srcWinId, sourceAppId: p.win.srcAppId, state: 'open' }));
      return { systems, windows, browsers, players, charts, projections };
    }
  };

  window.HELP_TEXT = HELP_TEXT;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeCtx(); closeStart(); } });
  boot();
})();
