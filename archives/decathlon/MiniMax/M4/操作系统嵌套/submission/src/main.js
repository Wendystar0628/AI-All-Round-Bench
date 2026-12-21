/* 渲染进程入口：创建根系统、运行逻辑步、绘制画面、提供 window.bench 接口。 */
(function (root) {
  'use strict';
  const VM = root.NSVM;
  const D = root.NSDisplay;
  const UI = root.UI;
  const { ipcRenderer } = require('electron');

  const DT = 1 / 60;
  const STEP_MS = 1000 / 60;

  // ------------------------------------------------------------ 本机数据目录缓存
  const DataCache = new Map();
  let saveTimer = null;
  const dirtyKeys = new Set();

  function toMap(o) {
    if (o === null || o === undefined) return null;
    if (o instanceof Map || Array.isArray(o)) return o;
    if (typeof o === 'object') { const m = new Map(); for (const k of Object.keys(o)) m.set(k, toMap(o[k])); return m; }
    return o;
  }

  root.hostAPI = {
    pickOpen: (o) => ipcRenderer.invoke('pick-open', o),
    pickSave: (o) => ipcRenderer.invoke('pick-save', o),
    openExternal: (u) => ipcRenderer.invoke('open-external', u),
    clipboardWrite: (t) => { try { require('electron').clipboard.writeText(t); } catch (e) { } },
    clipboardRead: () => { try { return require('electron').clipboard.readText(); } catch (e) { return ''; } }
  };

  VM.Host.hooks.loadAll = (key) => {
    const m = new Map();
    const obj = DataCache.get(key);
    if (obj) for (const k of Object.keys(obj)) m.set(k, obj[k]);
    return m;
  };
  VM.Host.hooks.persist = (key, name, text) => {
    let obj = DataCache.get(key);
    if (!obj) { obj = {}; DataCache.set(key, obj); }
    if (text === null) delete obj[name]; else obj[name] = text;
    dirtyKeys.add(key);
    if (!saveTimer) {
      saveTimer = setTimeout(() => {
        saveTimer = null;
        for (const k of dirtyKeys) ipcRenderer.invoke('data-save', k, JSON.stringify(DataCache.get(k) || {}));
        dirtyKeys.clear();
      }, 400);
    }
  };

  // ------------------------------------------------------------ 壁纸清单
  root.WALLPAPERS = [
    { id: 'dawn', label: '晨曦山谷', url: 'assets/wallpapers/dawn.png' },
    { id: 'dusk', label: '紫金黄昏', url: 'assets/wallpapers/dusk.png' },
    { id: 'teal', label: '青湖远山', url: 'assets/wallpapers/teal.png' },
    { id: 'night', label: '星夜海岸', url: 'assets/wallpapers/night.png' }
  ];

  // ------------------------------------------------------------ 宿主对象
  const host = {
    resizeSystem(sid, w, h) {
      const m = VM.Host.machines.get(sid);
      if (!m) return;
      VM.devCall(rootKernel.m, null, 'dev_resize', [sid, Math.max(16, w | 0), Math.max(16, h | 0)]);
    },
    inputSystem(sid, ev) {
      VM.devCall(rootKernel.m, null, 'dev_input', [sid, toMap(ev)]);
    },
    injectClick(m, x, y, dbl) {
      const n = dbl ? 2 : 1;
      for (let i = 0; i < n; i++) {
        VM.devCall(rootKernel.m, null, 'dev_input', [m.id, toMap({ type: 'mouse', action: 'down', x: Math.round(x), y: Math.round(y), button: 0 })]);
        VM.devCall(rootKernel.m, null, 'dev_input', [m.id, toMap({ type: 'mouse', action: 'up', x: Math.round(x), y: Math.round(y), button: 0 })]);
      }
    }
  };
  root.host = host;

  let rootKernel = null;
  let wm = null;
  let booted = false;

  function startOS() {
    // 清理旧的运行状态
    for (const id of Array.from(VM.Host.machines.keys())) {
      const m = VM.Host.machines.get(id);
      m.procs.forEach(p => { p.dead = true; });
      VM.freeMachine(id);
    }
    VM.Host.sysSeq = 0;
    const container = document.getElementById('os-root');
    container.textContent = '';

    const m = VM.newMachine({ id: 'outer', name: 'outer', parent: null, w: window.innerWidth, h: window.innerHeight, memLimit: 512 * 1024 * 1024, storageLimit: 256 * 1024 * 1024, storageKey: 'root' });
    VM.Host.rootId = 'outer';
    m.time = 0;
    rootKernel = new root.RootKernel(m);
    root.__rootKernel = rootKernel;
    m.time = 0;
    rootKernel.fsLoad();
    rootKernel.time = new Date().getHours() * 3600 + new Date().getMinutes() * 60 + new Date().getSeconds();
    m.time = rootKernel.time;

    if (rootKernel.read('/sys/kernel.k') === null) {
      root.Seed.apply(rootKernel);
    } else {
      for (const d of root.Seed.DIRS) rootKernel.mkdir(d);
      // 预置程序随项目更新：若源码目录中有新版本则覆盖
      const files = root.Seed.build();
      for (const p of Object.keys(files)) {
        if (p.startsWith('/sys/') || p === '/Demo/helicopter-24.scene' || p === '/Documents/操作说明.md') rootKernel.write(p, files[p]);
      }
    }
    const settingsText = rootKernel.read('/Config/settings.json');
    const settings = settingsText ? JSON.parse(settingsText) : { name: 'outer', wallpaper: 'dawn', accent: '#7a3ff2', scale: 1, dnd: false };

    wm = new root.RootWM(rootKernel, host);
    wm.settings = Object.assign({ name: 'outer', wallpaper: 'dawn', accent: '#7a3ff2', scale: 1, dnd: false }, settings);
    wm.applySettings();
    root.__wm = wm;

    // 注册应用
    wm.registerApp('files', { title: '文件管理器', icon: 'files', open: (w, o) => root.FilesApp.open(w, o) });
    wm.registerApp('spreadsheet', { title: '电子表格', icon: 'spreadsheet', open: (w, o) => root.SpreadsheetApp.open(w, o) });
    wm.registerApp('widgets', { title: '小组件', icon: 'widgets', desktop: false, open: (w, o) => root.WidgetsApp.open(w, o) });
    wm.registerApp('editor', { title: '编辑器', icon: 'editor', open: (w, o) => root.EditorApp.open(w, o) });
    wm.registerApp('tasks', { title: '任务管理器', icon: 'tasks', open: (w, o) => root.TasksApp.open(w, o) });
    wm.registerApp('settings', { title: '设置', icon: 'settings', open: (w, o) => root.SettingsApp.open(w, o) });
    wm.registerApp('browser', { title: '浏览器', icon: 'browser', open: (w, o) => root.BrowserApp.open(w, o) });
    wm.registerApp('systems', { title: '子系统管理', icon: 'systems', open: (w, o) => root.SysMgrApp.open(w, o) });
    wm.registerApp('program', { title: '程序输出', icon: 'run', desktop: false, open: (w, o) => root.ProgramApp.open(w, o) });
    wm.registerApp('help', { title: '操作说明', icon: 'file', desktop: false, open: (w, o) => root.HelpApp.open(w, o) });
    wm.registerApp('player', { title: '三维场景播放器', icon: 'player', desktop: false, open: (w, o) => root.PlayerHostApp.open(w, o) });
    wm.registerApp('charts', { title: '图表工作台', icon: 'charts', desktop: false, open: (w, o) => root.ChartsHostApp.open(w, o) });
    wm.registerApp('projection', { title: '投送', icon: 'projection', desktop: false, open: (w, o) => w.openProjection(o) });
    wm.applySettings();

    // 事件接线
    rootKernel.onEvent = (e) => {
      if (e.type === 'notify') wm.notify(e.title, e.text);
      if (e.type === 'spawned' && wm.pendingRun && wm.pendingRun.path === e.path) { const f = wm.pendingRun.done; wm.pendingRun = null; f(e.pid); }
      if (e.type === 'compile_error') wm.notify('编译失败', e.path + '：' + e.err);
    };
    rootKernel.onInput = (ev) => {
      if (ev && ev.get && ev.get('type') === 'restored') wm.notify('已恢复', '系统从快照恢复');
    };
    rootKernel.onBus = (from, payload) => {
      const kind = payload.get ? payload.get('kind') : null;
      if (kind === 'proj_open') { wm.openProjection({ src: payload.get('src'), title: payload.get('title'), icon: payload.get('icon'), w: payload.get('w'), h: payload.get('h') }); return; }
      if (kind === 'proj_frame') { wm.applyFrame({ target: payload.get('target'), data: payload.get('data') }); return; }
      if (kind === 'proj_close') { wm.closeProjectionFrom(from, payload.get('srcwid')); return; }
      if (kind === 'file_req') {
        const src = payload.get('src');
        const text = rootKernel.read(src.get('path'));
        if (text === null) { wm.notify('传输失败', '源文件不存在：' + src.get('path')); return; }
        const reply = payload.get('reply');
        if (reply && reply.get('sys') === 'outer') {
          const target = payload.get('target');
          wm.sendBus(from, { kind: 'file_data', name: payload.get('name'), dir: target.get('path'), data: text });
        }
        return;
      }
      if (kind === 'sub_list') {
        const docs = [];
        if (root.Sheets) root.Sheets.forEach((doc) => { docs.push({ id: doc.docId, title: doc.st.path || '未命名' }); });
        wm.sendBus(from, { kind: 'sub_docs', docs: docs, app: payload.get('app') });
        return;
      }
      if (kind === 'sub_req') { root.DataService.subscribe(wm, from, { app: payload.get('app'), docId: payload.get('docId'), range: payload.get('range'), label: payload.get('label'), series: payload.get('series') }); return; }
      if (kind === 'sub_off') { root.DataService.unsubscribe(payload.get('sub')); return; }
      if (kind === 'sub_ack') { return; }
      // 其他消息交给已注册的应用
      const app = payload.get ? payload.get('app') : null;
      if (app) {
        for (const pid of rootKernel.order) {
          const p = rootKernel.procs.get(pid);
          if (p && p.native && p.name === app) { rootKernel.deliver(pid, payload.get('body'), 0); return; }
        }
      }
    };

    // 启动根系统的编译器进程（用于编译子系统内核）
    rootKernel.compilerSrc = rootKernel.read('/sys/compiler.src') || '';
    rootKernel.startCompiler();
    rootKernel.write('/sys/cache/compiler.stamp', rootKernel.compilerSrc);

    booted = true;
    lastT = performance.now();
  }

  // ------------------------------------------------------------ 主循环
  let lastT = 0;
  let frames = 0;
  function dirtyScreen(m, depth) {
    if (depth > 8) return false;
    const sc = m.screen;
    if (!sc.canvas) return false;
    if (sc.renderedRev !== sc.rev || sc.force) return true;
    const ops = sc.ops;
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i];
      const op = D.gv(o, 'op', '');
      if (op === 'blit') {
        const s = m.surfaces.get(D.gn(o, 'surface', -1));
        if (s && (s.renderedRev !== s.rev || s.kind === '3d')) return true;
      } else if (op === 'subscreen') {
        const c = VM.Host.machines.get(D.gv(o, 'sys', ''));
        if (c && dirtyScreen(c, depth + 1)) return true;
      }
    }
    return false;
  }
  function renderAll() {
    VM.Host.machines.forEach((m) => {
      if (!m.screen.canvas) return;
      if (dirtyScreen(m, 0)) {
        D.renderScreen(m);
        m.screen.renderedRev = m.screen.rev;
        m.screen.force = false;
      }
      if (m.screen.overlay) D.buildA11y(m, host);
    });
    for (const w of (wm ? wm.windows.values() : [])) {
      if (w.proj && w.sid) {
        const s = rootKernel.m.surfaces.get(w.sid);
        if (s && (s.renderedRev !== s.rev || s.kind === '3d')) D.renderSurface(rootKernel.m, s);
        if (s && s.overlay) { s.overlay._m = rootKernel.m; }
      }
    }
  }

  function tick() {
    if (!booted) return;
    const now = performance.now();
    let due = Math.floor((now - lastT) / STEP_MS);
    // 帧率偏低时（窗口被遮挡、调试器附加等）按真实时间补步，保证系统时间与墙钟同步
    if (due > 30) { due = 30; lastT = now; }
    for (let i = 0; i < due; i++) rootKernel.step(DT);
    if (due) lastT += due * STEP_MS;
    if (root.WidgetTick) root.WidgetTick(wm);
    if (wm) wm.updateClock();
    try { renderAll(); } catch (e) { if (!window.__renderErr) { window.__renderErr = String(e && e.stack || e); console.error(e); } }
    frames++;
  }

  let rafLast = 0;
  function rafLoop() {
    rafLast = performance.now();
    tick();
    requestAnimationFrame(rafLoop);
  }
  // 被遮挡或后台时 rAF 可能停止，这里用定时器兜底，保证系统继续运行与绘制
  setInterval(() => {
    if (performance.now() - rafLast > 60) tick();
  }, 40);

  // ------------------------------------------------------------ window.bench
  const bench = {
    version: 1,
    async ready() {
      await new Promise((res) => {
        const chk = () => { if (booted && wm && frames > 2) res(true); else setTimeout(chk, 30); };
        chk();
      });
      return true;
    },
    async reset() {
      await ipcRenderer.invoke('data-clear');
      DataCache.clear();
      dirtyKeys.clear();
      startOS();
      await bench.ready();
      return true;
    },
    async inspect() {
      const systems = [];
      VM.Host.machines.forEach((m) => {
        const s = rootKernel.systems.get(m.id);
        let state = 'running';
        if (m.paused) state = 'paused';
        if (m.kernelErr) state = 'error';
        if (m.id !== 'outer' && s && s.state === 'starting') state = 'starting';
        systems.push({ id: m.id, parentId: m.parent, name: m.name, state });
      });
      const windows = [];
      for (const w of wm.windows.values()) {
        windows.push({ id: w.id, systemId: 'outer', appId: w.app, title: w.title, state: w.state });
      }
      VM.Host.machines.forEach((m) => {
        if (m.id === 'outer') return;
        const list = (m.screen.winList || []);
        for (const w of list) windows.push({ id: w.wid, systemId: m.id, appId: w.app, title: w.title, state: w.state });
      });
      const browsers = [];
      for (const w of wm.windows.values()) {
        if (w.app !== 'browser' || !w.browserState) continue;
        for (const t of w.browserState.tabs) browsers.push({ windowId: w.id, tabId: t.id, url: t.url, loadState: t.loadState, title: t.title });
      }
      const players = [];
      const charts = [];
      VM.Host.machines.forEach((m) => {
        if (!m.views) return;
        const pl = m.views.get('player');
        if (pl) players.push({ windowId: pl.get('windowId'), systemId: m.id, state: pl.get('state'), position: pl.get('position'), duration: pl.get('duration'), rate: pl.get('rate'), scene: pl.get('scene'), frameTime: pl.get('frameTime') });
        const ch = m.views.get('charts');
        if (ch) charts.push({ windowId: ch.get('windowId'), systemId: m.id, sourceTitle: ch.get('sourceTitle'), range: ch.get('range'), chartType: ch.get('chartType'), connectionState: ch.get('connectionState') });
      });
      const projections = [];
      for (const w of wm.windows.values()) {
        if (w.app === 'projection' && w.proj) projections.push({ windowId: w.id, systemId: 'outer', sourceSystemId: w.proj.sys, sourceWindowId: w.proj.wid, sourceAppId: w.proj.app, state: w.state });
      }
      VM.Host.machines.forEach((m) => {
        if (m.id === 'outer') return;
        for (const w of (m.screen.winList || [])) {
          if (w.app === 'projection') projections.push({ windowId: w.wid, systemId: m.id, sourceSystemId: w.srcsys, sourceWindowId: w.srcwid, sourceAppId: w.srcapp, state: w.state });
        }
      });
      return { systems, windows, browsers, players, charts, projections };
    }
  };
  window.bench = bench;

  // ------------------------------------------------------------ 启动
  (async function () {
    const data = await ipcRenderer.invoke('data-load');
    if (data && data.files) for (const k of Object.keys(data.files)) { try { DataCache.set(k, JSON.parse(data.files[k])); } catch (e) { } }
    try { startOS(); } catch (e) { window.__lastErr = String(e && e.stack || e); console.error(e); }
    requestAnimationFrame(rafLoop);
    window.addEventListener('resize', () => {
      const m = VM.Host.machines.get('outer');
      if (m) { m.screen.w = window.innerWidth; m.screen.h = window.innerHeight; }
    });
  })();

  root.__bench = bench;
  root.__startOS = startOS;
})(typeof window !== 'undefined' ? window : globalThis);
