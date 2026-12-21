import { SystemRuntime } from './runtime.js';
import { KERNEL_SOURCE, DEFAULT_SCENE } from './fixtures.js';
import { SceneEngine } from './scene.js';
import { icon } from './icons.js';
import { renderApp, renderProjection, handleAppKey, updateAppDynamic } from './apps.js';
import { el, clear, clone, uid, clamp, download, fmtTime } from './utils.js';

const APP_META = {
  files: ['文件管理器', 'files'], spreadsheet: ['电子表格', 'spreadsheet'], widgets: ['小组件', 'widgets'],
  editor: ['文本与程序编辑器', 'editor'], browser: ['Chromium 浏览器', 'browser'], tasks: ['任务与进程管理器', 'tasks'],
  settings: ['设置', 'settings'], systems: ['子系统管理', 'systems'], player: ['三维场景播放器', 'player'],
  charts: ['图表工作台', 'charts'], help: ['操作说明', 'help'], system: ['子系统桌面', 'systems'], projection: ['跨层投送', 'project']
};
const ROOT_APPS = ['files', 'spreadsheet', 'widgets', 'editor', 'browser', 'tasks', 'settings', 'systems', 'help'];
const INNER_APPS = ['player', 'charts', 'files', 'editor', 'tasks', 'systems', 'help'];

export class NestedOS {
  constructor(stage) {
    this.stage = stage;
    this.systems = new Map();
    this.systemViews = new Map();
    this.windowViews = new Map();
    this.projections = new Map();
    this.pendingUpdates = [];
    this.activeFocus = null;
    this.innerCounter = 0;
    this.dragState = null;
    this.settings = { name: 'Nested OS', wallpaper: 'root', accent: '#8b7bff', scale: 1, dnd: false, wifi: true, bluetooth: true, focusMode: false, volume: 68 };
    this.notifications = [];
    this.clipboardHistory = [];
    this.stopwatch = { running: false, elapsed: 0, last: 0 };
    this.timer = null;
    this.loadSettings();
    this.root = new SystemRuntime(this, { id: 'outer', name: this.settings.name });
    this.root.systemRef = this.root;
    this.systems.set(this.root.id, this.root);
    this.loadSession();
    this.engine = new SceneEngine(this);
    this.mountSystem(this.root, this.stage);
    this.applySettings();
    this.installGlobalEvents();
    this.tickTimer = setInterval(() => this.root.tick(.1), 100);
    this.uiTimer = setInterval(() => this.updateDynamic(), 180);
    this.saveTimer = setInterval(() => this.saveSession(), 3500);
    this.readyPromise = new Promise((resolve) => setTimeout(() => { document.getElementById('boot-screen')?.classList.add('done'); resolve(true); }, 450));
    this.installBench();
  }
  loadSettings() {
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('nested-os-settings-v1') || '{}')); } catch {}
  }
  saveSettings() { localStorage.setItem('nested-os-settings-v1', JSON.stringify(this.settings)); this.applySettings(); }
  applySettings() {
    document.documentElement.style.setProperty('--accent', this.settings.accent);
    const rootView = this.systemViews.get('outer');
    if (rootView) {
      rootView.desktop.style.zoom = String(this.settings.scale || 1);
      rootView.desktop.style.width = `${100 / (this.settings.scale || 1)}%`;
      rootView.desktop.style.height = `${100 / (this.settings.scale || 1)}%`;
      rootView.desktop.style.backgroundImage = `url("./assets/${this.settings.wallpaper === 'inner' ? 'wallpaper-inner' : 'wallpaper-root'}.svg")`;
      rootView.name.textContent = this.settings.name;
    }
    for (const [id, view] of this.systemViews) this.updateWatermark(id);
  }
  mountSystem(system, container) {
    if (this.systemViews.has(system.id)) return this.systemViews.get(system.id);
    system.systemRef = system;
    const desktop = el('div', { class: 'os-desktop', dataset: { testid: 'os-desktop', systemId: system.id, depth: system.depth }, tabindex: -1 });
    desktop.style.backgroundImage = `url("./assets/${system.isRoot ? (this.settings.wallpaper === 'inner' ? 'wallpaper-inner' : 'wallpaper-root') : 'wallpaper-inner'}.svg")`;
    const watermark = el('div', { class: 'desktop-watermark' }, el('span', { class: 'dot' }), el('span', { class: 'wm-name' }), el('span', { class: 'wm-state' }));
    const icons = el('div', { class: 'desktop-icons' });
    const layer = el('div', { class: 'window-layer' });
    const taskbar = el('div', { class: 'taskbar' });
    const start = el('div', { class: 'start-menu', dataset: { testid: 'start-menu', systemId: system.id } });
    const context = el('div', { class: 'context-menu', dataset: { systemId: system.id } });
    const toasts = el('div', { class: 'system-toasts', dataset: { systemId: system.id } });
    desktop.append(watermark, icons, layer, taskbar, start, context, toasts);
    container.append(desktop);
    const view = { system, desktop, watermark, icons, layer, taskbar, start, context, toasts, name: watermark.querySelector('.wm-name'), state: watermark.querySelector('.wm-state') };
    this.systemViews.set(system.id, view);
    this.renderDesktopIcons(system);
    this.renderTaskbar(system);
    this.renderStartMenu(system);
    this.updateWatermark(system.id);
    desktop.addEventListener('contextmenu', (event) => {
      if (event.target.closest('.app-window') || event.target.closest('.taskbar') || event.target.closest('.start-menu')) return;
      event.preventDefault(); this.selectDesktopIcon(system, null);
      this.showContextMenu(system, event.clientX, event.clientY, [
        { label: '刷新桌面', action: () => this.renderDesktopIcons(system) },
        { label: '新建文件夹', action: async () => { const name = await this.prompt(system, '新建文件夹', '输入文件夹名称', '新建文件夹'); if (name) { try { system.vfs.mkdir(`/Documents/${name}`); this.notify(system, `已创建文件夹 ${name}`, 'good'); this.refreshFiles(system); } catch (e) { this.toast(system, e.message, 'bad'); } } } },
        { label: '更换壁纸', action: () => this.openApp(system, system.isRoot ? 'settings' : 'systems') },
        { label: '子系统管理', action: () => this.openApp(system, 'systems') },
        { label: '操作说明', action: () => this.openApp(system, 'help') }
      ]);
    });
    desktop.addEventListener('pointerdown', (event) => {
      if (event.target === desktop || event.target.classList.contains('desktop-icons')) this.closeMenus(system);
    });
    for (const win of system.windows.values()) {
      if (win.appId === 'spreadsheet') this.ensureWorkbook(system, win, win.data.path);
      this.renderWindow(system, win);
    }
    return view;
  }
  renderDesktopIcons(system) {
    const view = this.systemViews.get(system.id); if (!view) return;
    clear(view.icons);
    const items = system.isRoot ? [
      { appId: 'files', label: '文件管理器' }, { appId: 'spreadsheet', label: '电子表格' },
      { appId: 'browser', label: '浏览器' }, { appId: 'widgets', label: '小组件' },
      { appId: 'systems', label: '子系统' }, { appId: 'settings', label: '设置' },
      { filePath: '/Demo/sample.sheet', label: '示例工作簿' }, { filePath: '/Demo/helicopter-24.scene', label: '24 号场景' },
      { appId: 'help', label: '操作说明' }
    ] : [
      { appId: 'player', label: '三维播放器' }, { appId: 'charts', label: '图表工作台' },
      { appId: 'files', label: '文件管理器' }, { appId: 'editor', label: '程序编辑器' },
      { appId: 'tasks', label: '进程管理器' }, { appId: 'systems', label: '子系统' },
      { filePath: '/Demo/helicopter-24.scene', label: '24 号场景' }, { appId: 'help', label: '操作说明' }
    ];
    for (const item of items) {
      const art = item.filePath ? icon(item.filePath.endsWith('.sheet') ? 'spreadsheet' : item.filePath.endsWith('.scene') ? 'helicopter' : 'document') : icon(APP_META[item.appId]?.[1] || 'document');
      const button = el('button', { class: 'desktop-icon', dataset: { testid: 'desktop-icon', systemId: system.id, ...(item.appId ? { appId: item.appId } : { filePath: item.filePath }) }, title: item.label }, art, el('span', { class: 'icon-label' }, item.label));
      button.addEventListener('click', (event) => { event.stopPropagation(); this.selectDesktopIcon(system, button); });
      button.addEventListener('dblclick', () => { if (item.appId) this.openApp(system, item.appId); else this.openFile(system, item.filePath); });
      button.addEventListener('contextmenu', (event) => {
        event.preventDefault(); event.stopPropagation(); this.selectDesktopIcon(system, button);
        this.showContextMenu(system, event.clientX, event.clientY, [
          { label: '打开', action: () => item.appId ? this.openApp(system, item.appId) : this.openFile(system, item.filePath) },
          ...(item.filePath ? [{ label: '在编辑器中打开', action: () => this.openEditor(system, item.filePath) }, { label: '复制到本机', action: () => download(item.filePath.split('/').pop(), system.vfs.read(item.filePath)) }] : [])
        ]);
      });
      view.icons.append(button);
    }
  }
  selectDesktopIcon(system, selected) {
    const view = this.systemViews.get(system.id);
    view?.icons.querySelectorAll('.desktop-icon').forEach((n) => n.classList.toggle('selected', n === selected));
  }
  renderStartMenu(system) {
    const view = this.systemViews.get(system.id); if (!view) return;
    clear(view.start);
    const search = el('div', { class: 'start-search' }, icon('search'), el('input', { placeholder: '搜索应用、文件与设置', 'aria-label': '搜索应用', oninput: (e) => this.filterStartMenu(system, e.target.value) }));
    const section = el('div', { class: 'start-section' }, system.isRoot ? '根系统应用' : `${system.name} · 第 ${system.depth} 层`);
    const apps = el('div', { class: 'start-apps' });
    const list = system.isRoot ? ROOT_APPS : INNER_APPS;
    for (const appId of list) {
      const [title, iconName] = APP_META[appId];
      const button = el('button', { class: 'start-app', dataset: { testid: `launch-${appId}`, systemId: system.id, appId, search: `${title} ${appId}` } }, icon(iconName), el('span', {}, title, el('small', {}, appId === 'systems' ? '创建 · 暂停 · 快照 · 分叉' : appId === 'player' ? '演出 · 排演 · 记录回放' : appId === 'charts' ? '实时表格数据' : '在此系统中运行')));
      button.addEventListener('click', () => { this.closeMenus(system); this.openApp(system, appId); });
      apps.append(button);
    }
    const footer = el('div', { class: 'start-footer' }, el('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } }, el('div', { class: 'avatar' }, system.isRoot ? 'N' : system.depth), el('div', {}, el('div', {}, system.name), el('div', { style: { fontSize: '9px', color: 'var(--muted)' } }, `层级 ${system.depth} · ${system.id}`))), el('button', { class: 'btn small', onclick: () => { this.closeMenus(system); this.openApp(system, 'help'); } }, '使用说明'));
    view.start.append(search, section, apps, footer);
  }
  filterStartMenu(system, query) {
    const view = this.systemViews.get(system.id); const q = query.trim().toLowerCase();
    view?.start.querySelectorAll('.start-app').forEach((button) => { button.style.display = !q || button.dataset.search.toLowerCase().includes(q) ? '' : 'none'; });
  }
  renderTaskbar(system) {
    const view = this.systemViews.get(system.id); if (!view) return;
    clear(view.taskbar);
    const startButton = el('button', { class: 'start-button', dataset: { testid: 'start-toggle', systemId: system.id }, 'aria-label': '开始', onclick: (event) => { event.stopPropagation(); view.start.classList.toggle('open'); this.closeOtherMenus(system); } }, icon('systems'));
    const pinned = el('div', { class: 'taskbar-pinned' });
    for (const appId of system.isRoot ? ['files', 'editor', 'browser'] : ['player', 'charts', 'files']) {
      const button = el('button', { class: 'taskbar-pin', dataset: { systemId: system.id, appId }, title: APP_META[appId][0], onclick: () => this.openApp(system, appId) }, icon(APP_META[appId][1]));
      if ([...system.windows.values()].some((w) => w.appId === appId)) button.classList.add('running'); pinned.append(button);
    }
    const items = el('div', { class: 'taskbar-items' });
    for (const win of [...system.windows.values()].sort((a, b) => a.z - b.z)) {
      const button = el('button', { class: `taskbar-item${system.focusWindowId === win.id && !win.minimized ? ' active' : ''}`, dataset: { testid: 'taskbar-item', systemId: system.id, windowId: win.id }, title: win.title }, icon(APP_META[win.appId]?.[1] || 'document'), el('span', {}, win.title));
      button.addEventListener('click', () => {
        if (system.focusWindowId === win.id && !win.minimized) system.minimizeWindow(win.id);
        else if (win.minimized) system.restoreWindow(win.id);
        else system.focusWindow(win.id);
        if (!win.minimized) this.setActiveFocus(system.id, win.id);
      });
      items.append(button);
    }
    const tray = el('div', { class: 'taskbar-tray' });
    const notifyButton = el('button', { class: 'tray-button', dataset: { testid: 'notifications-toggle', systemId: system.id }, 'aria-label': '通知中心', onclick: (event) => { event.stopPropagation(); this.toggleNotifications(system); } }, icon('notification'));
    const clock = el('button', { class: 'tray-button tray-clock', dataset: { systemId: system.id }, onclick: () => this.openApp(system, system.isRoot ? 'widgets' : 'help') }, el('span', { class: 'clock-time' }), el('small', { class: 'clock-date' }));
    tray.append(notifyButton, clock);
    view.taskbar.append(startButton, pinned, items, tray);
  }
  updateWatermark(systemId) {
    const system = this.systems.get(systemId), view = this.systemViews.get(systemId); if (!system || !view) return;
    view.name.textContent = system.isRoot ? this.settings.name : system.name;
    const labels = { running: '运行中', paused: '已暂停', stopped: '已停止', error: '内核错误' };
    view.state.textContent = `${system.id} · ${labels[system.displayState] || system.displayState} · ${system.rate}×`;
    view.watermark.classList.toggle('paused', system.displayState === 'paused');
    view.watermark.classList.toggle('error', system.displayState === 'error');
    let errorView = view.desktop.querySelector('.kernel-error');
    if (system.state === 'error' && !errorView) {
      errorView = el('div', { class: 'kernel-error', dataset: { testid: 'kernel-error', systemId: system.id } }, icon('settings'), el('b', {}, '内核程序错误'), el('div', {}, '此子系统已停止，父系统与兄弟实例不受影响。'), el('code', {}, system.error || '未知内核错误'), el('div', { style: { display: 'flex', gap: '8px', marginTop: '8px' } }, system.parent ? el('button', { class: 'btn primary', dataset: { testid: 'system-restart', systemId: system.parent.id, targetSystemId: system.id }, onclick: () => this.restartSystem(system) }, '修复后重启') : null));
      view.desktop.append(errorView);
    } else if (system.state !== 'error' && errorView) errorView.remove();
  }
  renderWindow(system, win) {
    if (this.windowViews.has(win.id)) { this.updateWindowGeometry(system, win); return this.windowViews.get(win.id); }
    const view = this.systemViews.get(system.id); if (!view) return null;
    const node = el('div', { class: 'app-window', dataset: { testid: 'app-window', systemId: system.id, windowId: win.id, appId: win.appId, ...(win.projection ? { sourceSystemId: win.projection.sourceSystemId, sourceWindowId: win.projection.sourceWindowId, sourceAppId: win.projection.sourceAppId } : {}) }, tabindex: -1 });
    const titlebar = el('div', { class: 'window-titlebar', dataset: { testid: 'window-titlebar', systemId: system.id, windowId: win.id } });
    const title = el('div', { class: 'window-title' }, win.title);
    const badge = el('span', { class: 'window-badge' }, system.id);
    const controls = el('div', { class: 'window-controls' });
    const mkControl = (testid, label, action, svgName) => {
      const button = el('button', { class: `window-control ${testid === 'window-close' ? 'close' : ''}`, dataset: { testid, systemId: system.id, windowId: win.id }, 'aria-label': label, onclick: (event) => { event.stopPropagation(); action(); } }, icon(svgName));
      controls.append(button); return button;
    };
    if (['player', 'charts'].includes(win.appId)) {
      const project = el('button', { class: 'window-control', dataset: { testid: 'window-project', systemId: system.id, windowId: win.id }, title: '投送到祖先桌面', 'aria-label': '投送到祖先桌面', onpointerdown: (e) => e.stopPropagation(), onclick: (e) => { e.stopPropagation(); this.showProjectTargets(system, win, e.currentTarget); } }, icon('project'));
      controls.append(project);
    }
    mkControl('window-minimize', '最小化', () => system.minimizeWindow(win.id), 'minimize');
    mkControl('window-maximize', '最大化或还原', () => win.maximized ? system.restoreMaximized(win.id) : system.maximizeWindow(win.id), win.maximized ? 'restore' : 'maximize');
    mkControl('window-close', '关闭', () => this.requestCloseWindow(system, win), 'close');
    titlebar.append(icon(APP_META[win.appId]?.[1] || 'document', 'title-icon'), title, badge, controls);
    const content = el('div', { class: `window-content${['files', 'spreadsheet'].includes(win.appId) ? ' light' : ''}` });
    node.append(titlebar, content);
    for (const dir of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) node.append(el('div', { class: `window-resize ${dir}`, dataset: { testid: 'window-resize', systemId: system.id, windowId: win.id, direction: dir } }));
    view.layer.append(node);
    const wv = { el: node, titlebar, title, content, win, system, render: null };
    this.windowViews.set(win.id, wv);
    node.addEventListener('pointerdown', () => this.setActiveFocus(system.id, win.id), true);
    titlebar.addEventListener('pointerdown', (event) => this.startDrag(event, system, win, 'move'));
    titlebar.addEventListener('dblclick', (event) => { if (!event.target.closest('button')) win.maximized ? system.restoreMaximized(win.id) : system.maximizeWindow(win.id); });
    node.querySelectorAll('.window-resize').forEach((handle) => handle.addEventListener('pointerdown', (event) => this.startDrag(event, system, win, 'resize', handle.dataset.direction)));
    if (win.appId === 'system') {
      const child = this.systems.get(win.data.childId);
      if (child) { this.mountSystem(child, content); child.parentWindowId = win.id; }
    } else if (win.appId === 'projection') {
      renderProjection(this, system, win, content);
    } else {
      wv.render = () => renderApp(this, system, win, content);
      wv.render();
    }
    this.updateWindowGeometry(system, win);
    return wv;
  }
  updateWindowGeometry(system, win) {
    const wv = this.windowViews.get(win.id); if (!wv) return;
    const desktop = this.systemViews.get(system.id)?.desktop; if (!desktop) return;
    let { x, y, w, h } = win;
    if (win.maximized) { x = 0; y = 0; w = desktop.clientWidth; h = Math.max(200, desktop.clientHeight - 54); }
    Object.assign(wv.el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, zIndex: String(win.z) });
    wv.el.classList.toggle('focused', system.focusWindowId === win.id);
    wv.el.classList.toggle('minimized', win.minimized);
    wv.el.classList.toggle('maximized', win.maximized);
    wv.title.textContent = win.title;
    const maxButton = wv.titlebar.querySelector('[data-testid="window-maximize"]');
    if (maxButton && maxButton.dataset.mode !== (win.maximized ? 'restore' : 'maximize')) {
      maxButton.dataset.mode = win.maximized ? 'restore' : 'maximize';
      maxButton.replaceChildren(icon(win.maximized ? 'restore' : 'maximize'));
    }
  }
  refreshWindow(system, win) {
    const wv = this.windowViews.get(win.id); if (!wv) return;
    if (win.appId === 'projection') renderProjection(this, system, win, wv.content);
    else if (wv.render) { clear(wv.content); wv.render(); }
    this.updateWindowGeometry(system, win);
    if (win.appId !== 'projection') {
      for (const projection of this.projections.values()) {
        if (projection.sourceSystemId !== system.id || projection.sourceWindowId !== win.id) continue;
        const target = this.systems.get(projection.targetSystemId), projectedWin = target?.windows.get(projection.windowId), projectedView = this.windowViews.get(projection.windowId);
        if (target && projectedWin && projectedView) renderProjection(this, target, projectedWin, projectedView.content);
      }
    }
  }
  setActiveFocus(systemId, windowId) {
    if (this.activeFocus?.systemId === systemId && this.activeFocus?.windowId === windowId) return;
    this.activeFocus = { systemId, windowId };
    const system = this.systems.get(systemId); if (system) system.focusWindow(windowId);
  }
  startDrag(event, system, win, mode, direction = 'se') {
    if (event.button !== 0 || event.target.closest('button')) return;
    event.preventDefault(); event.stopPropagation();
    this.setActiveFocus(system.id, win.id);
    const desktop = this.systemViews.get(system.id).desktop;
    const rect = desktop.getBoundingClientRect(); const scale = Math.max(.1, rect.width / Math.max(1, desktop.clientWidth));
    this.dragState = { mode, direction, system, win, desktop, startX: event.clientX, startY: event.clientY, orig: { x: win.x, y: win.y, w: win.w, h: win.h }, scale, moved: false };
    this.windowViews.get(win.id)?.el.classList.add('dragging');
  }
  installGlobalEvents() {
    document.addEventListener('pointermove', (event) => {
      const d = this.dragState; if (!d) return;
      const dx = (event.clientX - d.startX) / d.scale, dy = (event.clientY - d.startY) / d.scale;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      const maxW = Math.max(280, d.desktop.clientWidth), maxH = Math.max(180, d.desktop.clientHeight - 54);
      if (d.mode === 'move') {
        if (d.win.maximized) { d.win.maximized = false; d.orig = { x: 80, y: 50, w: Math.min(900, maxW * .7), h: Math.min(600, maxH * .78) }; }
        d.win.x = clamp(d.orig.x + dx, -d.win.w + 120, maxW - 120);
        d.win.y = clamp(d.orig.y + dy, 0, maxH - 38);
        const rect = d.desktop.getBoundingClientRect();
        d.snap = event.clientX < rect.left + rect.width * .18 ? 'left' : event.clientX > rect.left + rect.width * .82 ? 'right' : null;
        this.windowViews.get(d.win.id)?.el.classList.toggle('snap-preview', !!d.snap);
      } else {
        const o = d.orig;
        if (d.direction.includes('e')) d.win.w = clamp(o.w + dx, 280, maxW - o.x);
        if (d.direction.includes('s')) d.win.h = clamp(o.h + dy, 180, maxH - o.y);
        if (d.direction.includes('w')) { d.win.w = clamp(o.w - dx, 280, o.x + o.w); d.win.x = clamp(o.x + dx, 0, o.x + o.w - 280); }
        if (d.direction.includes('n')) { d.win.h = clamp(o.h - dy, 180, o.y + o.h); d.win.y = clamp(o.y + dy, 0, o.y + o.h - 180); }
      }
      this.updateWindowGeometry(d.system, d.win);
    });
    document.addEventListener('pointerup', () => {
      const d = this.dragState; if (!d) return; this.dragState = null;
      this.windowViews.get(d.win.id)?.el.classList.remove('dragging', 'snap-preview');
      if (d.mode === 'move' && d.moved && d.snap) {
          const half = Math.floor(d.desktop.clientWidth / 2);
          if (d.snap === 'left') { d.win.x = 0; d.win.w = half; }
          else { d.win.x = half; d.win.w = d.desktop.clientWidth - half; }
          d.win.y = 0; d.win.h = Math.max(200, d.desktop.clientHeight - 54);
        }
      this.updateWindowGeometry(d.system, d.win);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { for (const view of this.systemViews.values()) { view.start.classList.remove('open'); view.context.classList.remove('open'); } return; }
      const target = event.target;
      if (!this.activeFocus) return;
      const system = this.systems.get(this.activeFocus.systemId); let win = system?.windows.get(this.activeFocus.windowId);
      if (!win) return;
      if (win.appId === 'projection') {
        const sourceSystem = this.systems.get(win.projection.sourceSystemId); win = sourceSystem?.windows.get(win.projection.sourceWindowId);
        if (!win || !sourceSystem || sourceSystem.effectivelyPaused) return; handleAppKey(this, sourceSystem, win, event);
      } else {
        if (system.effectivelyPaused) return;
        handleAppKey(this, system, win, event);
      }
    });
    document.addEventListener('copy', () => {
      const text = String(window.getSelection() || '').trim();
      if (!text) return;
      this.clipboardHistory.unshift({ type: '文本', text, at: Date.now() });
      this.clipboardHistory = this.clipboardHistory.slice(0, 30);
    });
    window.addEventListener('resize', () => { for (const [id, system] of this.systems) for (const win of system.windows.values()) if (win.maximized) this.updateWindowGeometry(system, win); });
    window.addEventListener('beforeunload', () => this.saveSession());
  }
  requestCloseWindow(system, win) {
    if (win.appId === 'system') {
      const child = this.systems.get(win.data.childId);
      this.confirm(system, '关闭子系统窗口', `关闭“${child?.name || win.title}”会停止它及其全部后代。已保存的快照仍可恢复。`).then((ok) => { if (ok) this.closeSystem(child); });
    } else if (win.appId === 'projection') {
      this.closeProjection(win);
    } else {
      if (win.appId === 'spreadsheet' && win.data.dirty) {
        this.dialog(system, { title: '工作簿有未保存修改', message: '是否在关闭前保存到当前系统文件？', buttons: ['取消', '放弃', '保存'] }).then(async (choice) => { if (choice === 0) return; if (choice === 2) await this.saveWorkbook(system, win); system.closeWindow(win.id); this.onWindowClosed(system, win); });
      } else { system.closeWindow(win.id); this.onWindowClosed(system, win); }
    }
  }
  onWindowClosed(system, win) {
    const wv = this.windowViews.get(win.id); if (wv) { wv.el.remove(); this.windowViews.delete(win.id); }
    if (win.appId === 'player') this.engine?.release(win.id);
    if (win.appId === 'browser') this.closeBrowserViews(win);
    if (win.appId === 'spreadsheet') {
      for (const s of this.systems.values()) for (const chart of s.getChartWindows()) if (chart.data.docId === win.data.path) { chart.data.connectionState = 'source-closed'; chart.data.pendingUpdates = []; this.notify(s, `数据源工作簿已关闭：${win.data.path}，保留最后图表`, 'warn'); this.refreshWindow(s, chart); }
    }
    if (system.focusWindowId !== win.id) this.setActiveFocus(system.id, system.focusWindowId);
  }
  onWindowChange(system) {
    for (const win of system.windows.values()) this.updateWindowGeometry(system, win);
    if (this.activeFocus?.systemId === system.id && this.activeFocus.windowId !== system.focusWindowId) this.activeFocus = system.focusWindowId ? { systemId: system.id, windowId: system.focusWindowId } : null;
    this.renderTaskbar(system); this.updateWatermark(system.id);
  }
  onSystemChange(system) { this.updateWatermark(system.id); this.renderTaskbar(system); this.updateProjections(); }
  onSystemStopped(system) {
    const ids = this.allSystemIds(system);
    for (const id of ids) this.closeProjectionsFor(id, null, null);
    for (const id of ids) {
      this.systems.delete(id);
      const view = this.systemViews.get(id); if (view) { view.desktop.remove(); this.systemViews.delete(id); }
      for (const [wid, wv] of [...this.windowViews]) if (wv.system.id === id) { wv.el.remove(); this.windowViews.delete(wid); }
    }
    if (system.parent) {
      system.parent.children = system.parent.children.filter((c) => c.id !== system.id);
      for (const [pid, p] of system.parent.processes) if (p.kind === 'carrier' && p.childId === system.id) system.parent.processes.delete(pid);
      const parentWindow = [...system.parent.windows.values()].find((w) => w.appId === 'system' && w.data.childId === system.id);
      if (parentWindow) { system.parent.closeWindow(parentWindow.id, { force: true }); this.onWindowClosed(system.parent, parentWindow); }
      this.renderTaskbar(system.parent);
    }
    this.updateWatermark(system.parent?.id);
  }
  onSystemRestart(system) { this.rebuildSystemTree(system, true); }
  rebuildSystemTree(system, openDefaults = true) {
    const ids = [system.id, ...system.children.flatMap((c) => this.allSystemIds(c))];
    for (const id of ids) {
      for (const [wid, wv] of [...this.windowViews]) if (wv.system.id === id) { wv.el.remove(); this.windowViews.delete(wid); }
      const view = this.systemViews.get(id); if (view) clear(view.layer);
    }
    for (const id of ids) {
      const s = this.systems.get(id); if (!s) continue;
      const parentWindow = s.parent ? [...s.parent.windows.values()].find((w) => w.appId === 'system' && w.data.childId === s.id) : null;
      if (s.parent && !parentWindow) this.openChildSystem(s, false);
      for (const win of s.windows.values()) this.renderWindow(s, win);
      this.renderTaskbar(s); this.updateWatermark(s.id);
    }
    if (openDefaults) {
      for (const s of system.children) this.openDefaultPlayer(s);
      this.openDefaultPlayer(system);
    }
    this.updateProjections();
  }
  allSystemIds(system) { return [system.id, ...system.children.flatMap((c) => this.allSystemIds(c))]; }
  openApp(system, appId, options = {}) {
    if (!system) return null;
    const existing = [...system.windows.values()].find((w) => w.appId === appId && !options.alwaysNew);
    if (existing) {
      if (options.path && ['files', 'editor'].includes(appId) && existing.data.path !== options.path) {
        existing.data.path = options.path;
        if (appId === 'editor') { existing.data.text = undefined; existing.data.dirty = false; }
        this.refreshWindow(system, existing);
      }
      system.restoreWindow(existing.id); return existing;
    }
    const [title] = APP_META[appId] || ['应用'];
    const width = Math.min(system.isRoot ? 980 : 900, Math.max(520, (this.systemViews.get(system.id)?.desktop.clientWidth || 1000) - 80));
    const height = Math.min(system.isRoot ? 650 : 590, Math.max(360, (this.systemViews.get(system.id)?.desktop.clientHeight || 700) - 110));
    const offset = (system.windows.size % 5) * 28;
    const win = system.createWindow(appId, `${title}${appId === 'systems' ? ` · ${system.name}` : ''}`, { x: 70 + offset, y: 42 + offset, w: width, h: height, ...options });
    if (!win) return null;
    if (appId === 'spreadsheet') this.ensureWorkbook(system, win, options.path);
    if (appId === 'editor') win.data.path = options.path || '/Documents/未命名.os';
    if (appId === 'files') win.data.path = options.path || '/Documents';
    if (appId === 'player') this.initPlayer(system, win, options.scenePath);
    if (appId === 'charts') this.initChart(system, win);
    if (appId === 'browser') this.initBrowser(system, win);
    this.renderWindow(system, win);
    this.setActiveFocus(system.id, win.id);
    return win;
  }
  openChildSystem(child, showDefault = true) {
    if (!child || !child.parent) return;
    const parent = child.parent;
    const existing = [...parent.windows.values()].find((w) => w.appId === 'system' && w.data.childId === child.id);
    if (existing) { parent.restoreWindow(existing.id); return existing; }
    const desktop = this.systemViews.get(parent.id)?.desktop;
    const w = Math.min(1120, Math.max(720, (desktop?.clientWidth || 1200) * .82));
    const h = Math.min(720, Math.max(500, (desktop?.clientHeight || 760) * .8));
    const win = parent.createWindow('system', `${child.name} · 子系统桌面`, { x: Math.max(40, ((desktop?.clientWidth || 1200) - w) / 2), y: 28, w, h, data: { childId: child.id }, memory: 512 * 1024 });
    if (!win) return null;
    child.parentWindowId = win.id;
    this.renderWindow(parent, win);
    if (showDefault) setTimeout(() => this.openDefaultPlayer(child), 60);
    return win;
  }
  openDefaultPlayer(system) {
    if (system.isRoot || system.getPlayerWindows().length) return;
    const win = this.openApp(system, 'player', { scenePath: '/Demo/helicopter-24.scene', alwaysNew: true });
    if (win) { win.x = 105; win.y = 44; win.w = Math.min(880, Math.max(560, (this.systemViews.get(system.id)?.desktop.clientWidth || 900) - 150)); win.h = Math.min(570, Math.max(390, (this.systemViews.get(system.id)?.desktop.clientHeight || 650) - 125)); this.updateWindowGeometry(system, win); }
  }
  createChild(parent) {
    const name = `inner-${++this.innerCounter}`;
    const kernelPath = `/System/kernels/${name}.kernel`;
    parent.vfs.write(kernelPath, KERNEL_SOURCE);
    const child = new SystemRuntime(this, { id: name, parent, name, kernelSource: KERNEL_SOURCE, kernelPath });
    this.systems.set(name, child); parent.children.push(child);
    parent.addProcess({ id: `${parent.id}:carrier-${name}`, name: `${name} 承载进程`, kind: 'carrier', childId: name, memory: child.memoryUsed(), quota: child.budget, native: true });
    this.openChildSystem(child);
    this.notify(parent, `已创建并启动 ${name}`, 'good');
    return child;
  }
  closeSystem(system) {
    if (!system || system.isRoot) return;
    this.closeProjectionsFor(system.id, null, null);
    system.stop(false);
    if (system.parent) {
      system.parent.children = system.parent.children.filter((c) => c.id !== system.id);
      for (const [pid, p] of system.parent.processes) if (p.kind === 'carrier' && p.childId === system.id) system.parent.processes.delete(pid);
    }
    for (const id of this.allSystemIds(system)) { this.systems.delete(id); const view = this.systemViews.get(id); if (view) { view.desktop.remove(); this.systemViews.delete(id); } for (const [wid, wv] of [...this.windowViews]) if (wv.system.id === id) { wv.el.remove(); this.windowViews.delete(wid); } }
    if (system.parent) {
      const pw = [...system.parent.windows.values()].find((w) => w.appId === 'system' && w.data.childId === system.id);
      if (pw) { system.parent.closeWindow(pw.id, { force: true }); this.onWindowClosed(system.parent, pw); }
      this.notify(system.parent, `${system.name} 已关闭，快照保留`, 'warn');
    }
  }
  restartSystem(system) { system.restart(); this.notify(system.parent || system, `${system.name} 已按内核源文件重启`, 'good'); }
  singleStepSystem(system) { const ok = system.singleStep(.1); this.toast(system, ok ? '已执行固定 0.1 秒逻辑步' : '祖先系统暂停或停止，无法单步', ok ? 'good' : 'warn'); }
  pauseSystem(system) { system.pause(); this.notify(system, `${system.name} 子树已暂停`, 'warn'); }
  resumeSystem(system) { system.resume(); this.notify(system, `${system.name} 子树继续运行`, 'good'); }
  showProjectTargets(system, win, anchor) {
    const existing = this.projections.get(`${system.id}:${win.id}`);
    if (existing) { const target = this.systems.get(existing.targetSystemId); const pw = target?.windows.get(existing.windowId); if (pw) { target.restoreWindow(pw.id); return; } }
    const rect = anchor.getBoundingClientRect();
    this.showContextMenu(system, rect.right - 160, rect.bottom + 4, system.ancestors.map((target) => ({ label: `投送到 ${target.name} · ${target.id}`, testid: 'project-target', targetSystemId: target.id, action: () => this.projectWindow(system, win, target) })));
  }
  projectWindow(sourceSystem, sourceWin, targetSystem) {
    const key = `${sourceSystem.id}:${sourceWin.id}`;
    const old = this.projections.get(key);
    if (old) { const w = targetSystem.windows.get(old.windowId); if (w) { targetSystem.restoreWindow(w.id); return w; } }
    const win = targetSystem.createWindow('projection', `投送 · ${sourceWin.title}`, { x: 150, y: 80, w: 860, h: 570, memory: 384 * 1024, projection: { sourceSystemId: sourceSystem.id, sourceWindowId: sourceWin.id, sourceAppId: sourceWin.appId } });
    if (!win) return null;
    this.projections.set(key, { windowId: win.id, targetSystemId: targetSystem.id, sourceSystemId: sourceSystem.id, sourceWindowId: sourceWin.id });
    this.renderWindow(targetSystem, win);
    this.notify(targetSystem, `已接收来自 ${sourceSystem.id} 的${APP_META[sourceWin.appId]?.[0] || '应用'}投送`, 'good');
    return win;
  }
  closeProjection(win) {
    for (const [key, p] of this.projections) if (p.windowId === win.id) this.projections.delete(key);
    const wv = this.windowViews.get(win.id); wv?.el.remove(); this.windowViews.delete(win.id);
    const target = this.systems.get(win.systemId);
    target?.closeWindow(win.id, { force: true });
    if (target) this.renderTaskbar(target);
  }
  closeProjectionsFor(sourceSystemId, sourceWindowId, sourceAppId) {
    for (const [key, p] of [...this.projections]) {
      if (p.sourceSystemId !== sourceSystemId || (sourceWindowId && p.sourceWindowId !== sourceWindowId)) continue;
      const target = this.systems.get(p.targetSystemId), win = target?.windows.get(p.windowId);
      if (win) { this.closeProjection(win); this.notify(target, '源应用已关闭，投送已结束', 'warn'); }
      this.projections.delete(key);
    }
  }
  updateProjections() {
    for (const [key, p] of [...this.projections]) {
      const target = this.systems.get(p.targetSystemId), source = this.systems.get(p.sourceSystemId), sourceWin = source?.windows.get(p.sourceWindowId), win = target?.windows.get(p.windowId);
      if (!target || !source || !sourceWin || !win) { if (win) this.closeProjection(win); this.projections.delete(key); continue; }
      const overlay = this.windowViews.get(win.id)?.content.querySelector('.projection-disabled');
      if (overlay) { const paused = source.effectivelyPaused; overlay.classList.toggle('show', paused); overlay.textContent = paused ? `来源 ${source.id} 或祖先已暂停 · 外框仍可操作` : ''; }
      const projectionView = this.windowViews.get(win.id);
      if (projectionView && sourceWin.appId === 'player') {
        const time = projectionView.content.querySelector('.player-time'); if (time) time.textContent = `${fmtTime(sourceWin.data.position)} / ${fmtTime(sourceWin.data.duration)}`;
        const cover = projectionView.content.querySelector('.player-paused-cover'); if (cover) cover.classList.toggle('show', !sourceWin.data.playing);
        const playButton = projectionView.content.querySelector('[data-testid="player-play"], [data-testid="player-pause"]');
        if (playButton) { const wanted = sourceWin.data.playing ? 'player-pause' : 'player-play'; if (playButton.dataset.testid !== wanted) { playButton.dataset.testid = wanted; playButton.textContent = sourceWin.data.playing ? '暂停' : '播放'; } }
        const alt = projectionView.content.querySelector('.tele-altitude'); if (alt) alt.textContent = `${(sourceWin.data.frame?.pos?.y || 0).toFixed(1)} m`;
        const rotor = projectionView.content.querySelector('.tele-rotor'); if (rotor) rotor.textContent = `${Math.round(clamp((sourceWin.data.frame?.rotor || 0) / 30 * 100, 0, 100))}%`;
        const state = projectionView.content.querySelector('.tele-state'); if (state) state.textContent = sourceWin.data.frame?.crashed ? '已坠毁' : sourceWin.data.frame?.warning ? '故障征兆' : sourceWin.data.playing ? '飞行中' : '已暂停';
        const seek = projectionView.content.querySelector('.player-seek'); if (seek && document.activeElement !== seek) seek.value = sourceWin.data.position;
        const rate = projectionView.content.querySelector('[data-testid="player-rate"]'); if (rate) rate.value = String(sourceWin.data.rate);
        const camera = projectionView.content.querySelector('[data-testid="player-camera"]'); if (camera) camera.value = sourceWin.data.cameraMode;
        const loop = projectionView.content.querySelector('[data-testid="player-loop"]'); if (loop) loop.textContent = sourceWin.data.loop ? '循环 开' : '循环 关';
        const selection = projectionView.content.querySelector('[data-testid="player-selection"]'); if (selection) selection.textContent = sourceWin.data.selection || '点击直升机部件查看名称与损坏状态';
      }
      if (projectionView && sourceWin.appId === 'charts' && sourceWin.data.transitioning) renderProjection(this, target, win, projectionView.content);
    }
  }
  toggleNotifications(system) {
    const view = this.systemViews.get(system.id); if (!view) return;
    view.start.classList.remove('open');
    let panel = view.desktop.querySelector('.notification-panel');
    if (panel) { panel.remove(); return; }
    panel = el('div', { class: 'start-menu notification-panel open', style: { left: 'auto', right: '10px', width: '350px' } });
    const list = system.isRoot ? this.notifications : system.notifications;
    panel.append(el('div', { class: 'start-section' }, '通知中心'), el('div', { style: { padding: '0 16px 12px', overflow: 'auto' } }, ...(list.length ? list.slice().reverse().map((n) => el('div', { class: 'widget-list-item' }, n.message, el('small', {}, new Date(n.at).toLocaleTimeString('zh-CN')))) : [el('div', { class: 'empty-state', style: { height: '120px' } }, '暂无通知')])));
    const dnd = el('button', { class: `btn ${system.isRoot && this.settings.dnd ? 'accent' : ''}`, onclick: () => { if (system.isRoot) { this.settings.dnd = !this.settings.dnd; this.saveSettings(); } dnd.classList.toggle('accent'); dnd.textContent = this.settings.dnd ? '免打扰已开启' : '开启免打扰'; } }, system.isRoot && this.settings.dnd ? '免打扰已开启' : '开启免打扰');
    panel.append(el('div', { class: 'start-footer' }, el('span', {}, `${list.length} 条实际事件`), dnd));
    view.desktop.append(panel);
  }
  showContextMenu(system, clientX, clientY, items) {
    const view = this.systemViews.get(system.id); if (!view) return;
    for (const v of this.systemViews.values()) v.context.classList.remove('open');
    clear(view.context);
    for (const item of items) {
      const button = el('button', { class: item.danger ? 'danger' : '', dataset: { ...(item.testid ? { testid: item.testid } : {}), ...(item.targetSystemId ? { targetSystemId: item.targetSystemId } : {}), systemId: system.id }, onclick: () => { view.context.classList.remove('open'); item.action?.(); } }, el('span', {}, item.label), item.shortcut ? el('small', { style: { color: 'var(--soft)' } }, item.shortcut) : null);
      view.context.append(button);
    }
    view.context.classList.add('open');
    const desktopRect = view.desktop.getBoundingClientRect(), scale = view.desktop.getBoundingClientRect().width / Math.max(1, view.desktop.clientWidth);
    const menuWidth = view.context.offsetWidth || 200, menuHeight = view.context.offsetHeight || items.length * 34;
    view.context.style.left = `${clamp((clientX - desktopRect.left) / scale, 6, view.desktop.clientWidth - menuWidth - 6)}px`;
    view.context.style.top = `${clamp((clientY - desktopRect.top) / scale, 6, view.desktop.clientHeight - menuHeight - 60)}px`;
  }
  closeMenus(system) { const v = this.systemViews.get(system.id); v?.start.classList.remove('open'); v?.context.classList.remove('open'); v?.desktop.querySelector('.notification-panel')?.remove(); }
  closeOtherMenus(system) { for (const [id, v] of this.systemViews) if (id !== system.id) { v.start.classList.remove('open'); v.context.classList.remove('open'); v.desktop.querySelector('.notification-panel')?.remove(); } }
  toast(system, message, type = '') {
    const target = system?.id ? this.systemViews.get(system.id) : null;
    const node = el('div', { class: `system-toast ${type}` }, message);
    if (target) { target.toasts.append(node); setTimeout(() => node.remove(), 3800); }
    else { const global = el('div', { class: `global-toast ${type}` }, message); document.getElementById('global-toasts').append(global); setTimeout(() => global.remove(), 3800); }
  }
  notify(system, message, type = '') {
    if (system.isRoot && this.settings.dnd && type !== 'bad') return;
    const item = { message, type, at: Date.now() }; system.notifications.push(item); if (system.notifications.length > 80) system.notifications.shift();
    if (system.isRoot) { this.notifications.push(item); if (this.notifications.length > 100) this.notifications.shift(); }
    this.toast(system, message, type);
  }
  onKernelError(system, error) { this.notify(system, `内核错误：${error.message}`, 'bad'); this.updateWatermark(system.id); }
  onProcessChange() { for (const [id, system] of this.systems) { const app = [...system.windows.values()].find((w) => w.appId === 'tasks'); if (app) this.refreshWindow(system, app); } }
  onProgramOutput(system, p, message) {
    const candidates = [...system.windows.values()].filter((w) => w.appId === 'editor' && (w.data.path === p.source || p.kind === 'compiler-program'));
    for (const app of candidates) { const out = this.windowViews.get(app.id)?.content.querySelector('.editor-output'); if (out) { out.textContent = (out.textContent + message + '\n').slice(-12000); out.style.display = 'block'; } }
  }
  onVFSChange(system) { this.refreshFiles(system); }
  onTick() { for (const [id, system] of this.systems) this.updateWatermark(id); this.updateProjections(); }
  refreshFiles(system) { for (const w of system.windows.values()) if (w.appId === 'files') this.refreshWindow(system, w); }
  updateDynamic() {
    for (const [id, system] of this.systems) {
      const view = this.systemViews.get(id); if (!view) continue;
      const now = new Date();
      const time = view.taskbar.querySelector('.clock-time'), date = view.taskbar.querySelector('.clock-date');
      if (time) time.textContent = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
      if (date) date.textContent = now.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit', weekday: 'short' });
      for (const win of system.windows.values()) updateAppDynamic(this, system, win);
    }
    this.updateProjections();
    if (this.timer?.running) {
      this.timer.remaining = Math.max(0, this.timer.endAt - this.root.time);
      if (this.timer.remaining <= 0 && !this.timer.fired) { this.timer.running = false; this.timer.fired = true; this.notify(this.root, `倒计时结束：${this.timer.duration} 秒`, 'good'); }
    }
    if (this.stopwatch.running) this.stopwatch.elapsed += Math.max(0, this.root.time - (this.stopwatch.last ?? this.root.time));
    this.stopwatch.last = this.root.time;
  }
  dialog(system, { title, message, input, placeholder, buttons = ['取消', '确定'] }) {
    return new Promise((resolve) => {
      const desktop = this.systemViews.get(system.id)?.desktop || this.stage;
      const backdrop = el('div', { class: 'modal-backdrop' });
      const value = el('input', { value: input || '', placeholder: placeholder || '', onkeydown: (e) => { if (e.key === 'Enter') done(buttons.length - 1); if (e.key === 'Escape') done(0); } });
      const modal = el('div', { class: 'modal', role: 'dialog' }, el('h3', {}, title), message ? el('p', {}, message) : null, input !== undefined ? value : null, el('div', { class: 'modal-actions' }));
      const done = (index) => {
        backdrop.remove();
        if (buttons.length === 3) resolve(index);
        else resolve(index === buttons.length - 1 ? (input !== undefined ? value.value : true) : null);
      };
      buttons.forEach((label, i) => modal.querySelector('.modal-actions').append(el('button', { class: `btn ${i === buttons.length - 1 ? 'primary' : ''}`, onclick: () => done(i) }, label)));
      backdrop.append(modal); desktop.append(backdrop); setTimeout(() => value.focus(), 20);
    });
  }
  prompt(system, title, message, placeholder = '') { return this.dialog(system, { title, message, input: '', placeholder }); }
  confirm(system, title, message) { return this.dialog(system, { title, message, buttons: ['取消', '确定'] }); }
  ensureWorkbook(system, win, path) {
    path = path || '/Documents/未命名工作簿.sheet';
    let doc = system.workbooks?.get(path);
    if (!doc) {
      const cached = system.workbookData?.find((item) => item.path === path);
      if (cached) {
        const { SheetModel } = window.__sheetModule;
        doc = { path, model: new SheetModel(cached.data), dirty: cached.dirty, history: cached.history || [], historyIndex: cached.historyIndex ?? -1 };
      } else {
        try {
          const data = system.vfs.exists(path) ? system.vfs.readJSON(path) : { format: 'nested-sheet-1', title: path.split('/').pop(), cells: {}, formats: {} };
          const { SheetModel } = window.__sheetModule;
          doc = { path, model: new SheetModel(data), dirty: false, history: [], historyIndex: -1 };
        } catch (e) { const { SheetModel } = window.__sheetModule; doc = { path, model: new SheetModel({ title: path.split('/').pop(), cells: {}, formats: {} }), dirty: false, history: [], historyIndex: -1 }; }
      }
    }
    system.workbooks = system.workbooks || new Map(); system.workbooks.set(path, doc);
    win.data.docId = path; win.data.path = path; win.data.selection = 'A1'; win.data.activeCell = 'A1'; win.data.dirty = doc.dirty;
    return doc;
  }
  openWorkbook(system, path) {
    const existing = [...system.windows.values()].find((w) => w.appId === 'spreadsheet' && w.data.path === path);
    if (existing) { system.restoreWindow(existing.id); return existing; }
    if ([...system.windows.values()].some((w) => w.appId === 'spreadsheet' && w.data.dirty)) {
      this.dialog(system, { title: '当前工作簿未保存', message: '打开另一工作簿前，是否保存当前修改？', buttons: ['取消', '放弃', '保存'] }).then(async (choice) => { if (choice === 0) return; if (choice === 2) { const current = [...system.windows.values()].find((w) => w.appId === 'spreadsheet'); if (current) this.saveWorkbook(system, current); } this.openApp(system, 'spreadsheet', { path, alwaysNew: true }); });
      return null;
    }
    return this.openApp(system, 'spreadsheet', { path, alwaysNew: true });
  }
  saveWorkbook(system, win) {
    const doc = system.workbooks?.get(win.data.path); if (!doc) return false;
    try {
      system.vfs.write(doc.path, JSON.stringify(doc.model.serialize(), null, 2)); doc.dirty = false; win.data.dirty = false;
      this.notify(system, `工作簿已保存：${doc.path}`, 'good'); this.refreshWindow(system, win); this.saveSession(); return true;
    } catch (e) { this.toast(system, e.message, 'bad'); return false; }
  }
  sendChartUpdate(system, update) {
    const program = [...system.processes.values()].find((p) => p.kind === 'chart-program' && !['ended', 'error'].includes(p.state));
    if (program) system.sendMessage(program.id, { type: 'update', update }, 'outer:spreadsheet');
    else system.sendMessage('chart-receiver', update, 'outer:spreadsheet');
  }
  publishWorkbook(system, doc) {
    doc.model.version++;
    for (const s of this.systems.values()) for (const w of s.getChartWindows()) {
      const d = w.data; if (d.docId !== doc.path || d.connectionState === 'disconnected') continue;
      const update = { windowId: w.id, docId: doc.path, connectionId: d.connectionId, sourceTitle: doc.model.title, range: d.range, version: doc.model.version, values: doc.model.rangeValues(d.range) };
      if (s.effectivelyPaused) this.pendingUpdates.push({ systemId: s.id, update: clone(update) });
      else this.sendChartUpdate(s, update);
    }
  }
  flushPendingUpdates(system) {
    const ids = new Set(this.allSystemIds(system));
    const keep = [];
    for (const item of this.pendingUpdates) {
      if (ids.has(item.systemId)) { const s = this.systems.get(item.systemId); if (s && !s.effectivelyPaused) this.sendChartUpdate(s, item.update); else keep.push(item); }
      else keep.push(item);
    }
    this.pendingUpdates = keep;
  }
  getRootWorkbooks() {
    const out = [];
    for (const w of this.root.windows.values()) if (w.appId === 'spreadsheet') { const doc = this.root.workbooks?.get(w.data.path); if (doc) out.push({ id: doc.path, title: doc.model.title, path: doc.path, model: doc.model, windowId: w.id }); }
    return out;
  }
  connectChart(system, win) {
    const d = win.data, source = this.getRootWorkbooks().find((w) => w.id === d.docId);
    if (!source) { this.toast(system, '请先在根系统打开一个工作簿', 'warn'); return; }
    const values = source.model.rangeValues(d.range);
    if (d.docId !== d.connectedDocId) d.processedVersion = 0;
    d.connectedDocId = d.docId; d.connectionId = uid('connection'); d.sourceTitle = source.model.title;
    d.pendingUpdates = []; d.connectionState = 'connecting'; d.transitionStart = system.time; d.transitioning = false;
    const update = { windowId: win.id, docId: d.docId, connectionId: d.connectionId, sourceTitle: source.model.title, range: d.range, version: source.model.version, values, initial: true };
    this.sendChartUpdate(system, update);
    this.notify(system, `正在通过图表接收进程连接 ${source.title} · ${d.range}`, 'good'); this.refreshWindow(system, win);
  }
  disconnectChart(system, win) { win.data.connectionState = 'disconnected'; win.data.connectionId = uid('closed-connection'); win.data.pendingUpdates = []; this.notify(system, '实时连接已断开，保留最后数据', 'warn'); this.refreshWindow(system, win); }
  openFile(system, path) {
    const stat = system.vfs.stat(path); if (!stat) return this.toast(system, '文件不存在', 'bad');
    if (stat.type === 'dir') return this.openApp(system, 'files', { path });
    if (path.endsWith('.sheet')) return this.openWorkbook(system, path);
    if (path.endsWith('.scene')) return this.openApp(system, 'player', { scenePath: path, alwaysNew: true });
    if (path.endsWith('.record')) {
      const win = this.openApp(system, 'player', { alwaysNew: true });
      if (win) { try { const record = system.vfs.readJSON(path); const d = win.data; d.record = record; d.scene = record.scene || d.scene; d.scenePath = record.scenePath || d.scenePath; d.mode = 'record'; d.duration = record.duration || Math.max(.1, record.samples?.at(-1)?.t || 1); d.position = 0; d.frameTime = 0; d.playing = false; d.frame = system.samplePlayer(win); this.engine.release(win.id); this.refreshWindow(system, win); } catch (e) { this.toast(system, e.message, 'bad'); } }
      return win;
    }
    if (path.endsWith('.snap')) return this.openSnapshotFile(system, path);
    return this.openEditor(system, path);
  }
  openEditor(system, path) {
    const existing = [...system.windows.values()].find((w) => w.appId === 'editor' && w.data.path === path);
    if (existing) { system.restoreWindow(existing.id); return existing; }
    return this.openApp(system, 'editor', { path, alwaysNew: true });
  }
  openSnapshotFile(system, path) {
    try {
      const snap = JSON.parse(system.vfs.read(path));
      const existing = this.systems.get(snap.id);
      if (existing?.parent === system) this.restoreSnapshot(existing, snap, path);
      else this.importSnapshot(system, snap);
    } catch (e) { this.toast(system, `快照无法恢复：${e.message}`, 'bad'); }
  }
  importSnapshot(parent, snap) {
    if (!snap || snap.version !== 1) return this.toast(parent, '快照格式无效', 'bad');
    const existing = parent?.children?.find((c) => c.id === snap.id);
    if (existing) return this.restoreSnapshot(existing, snap, '本机导入');
    return this.forkSnapshot(parent, snap);
  }
  initPlayer(system, win, scenePath = '/Demo/helicopter-24.scene') {
    try {
      const scene = system.vfs.readJSON(scenePath);
      win.data = { ...win.data, scenePath, scene, sceneVersion: 1, position: 0, duration: scene.duration || 15, rate: 1, playing: false, loop: false, mode: 'show', cameraMode: 'show', cameraOrbit: { theta: .72, phi: 1.08, radius: 22 }, selection: '', frame: null, frameTime: 0, effectsTime: 0, initialized: true, lastTickTime: system.time, record: null, rehearsalInputs: { wind: 0, heading: 0, faultTime: 999 }, rehearsalElapsed: 0 };
      win.title = scene.title || '24 号直升机';
    } catch (e) { this.toast(system, `场景加载失败：${e.message}`, 'bad'); win.data.error = e.message; }
  }
  initChart(system, win) {
    win.data = { ...win.data, docId: '', connectedDocId: '', connectionId: '', sourceTitle: '', range: 'A1:D4', labelColumn: 'A', seriesColumns: ['D'], chartType: 'bar', connectionState: 'disconnected', data: null, previousData: null, pendingUpdates: [], processedVersion: 0, transitionStart: system.time, transitioning: false, selectedIndex: -1, showTable: false };
  }
  initBrowser(system, win) {
    win.data.tabs = [{ id: uid('tab'), url: 'about:blank', title: '新标签页', loadState: 'complete' }];
    win.data.activeTabId = win.data.tabs[0].id; win.browserViews = new Map();
  }
  closeBrowserViews(win) { for (const view of win.browserViews?.values() || []) view.remove(); win.browserViews?.clear(); }
  transferFiles(sourceSystem, paths, targetSystem, targetPath) {
    let count = 0;
    const destination = targetSystem.vfs.normalize(targetPath || '/Documents');
    targetSystem.vfs.mkdir(destination);
    for (const sourcePath of paths) {
      try {
        const stat = sourceSystem.vfs.stat(sourcePath); if (!stat) continue;
        let target = `${destination.replace(/\/$/, '')}/${sourceSystem.vfs.base(sourcePath)}`;
        if (targetSystem.vfs.exists(target)) target = targetSystem.vfs.uniquePath(target);
        const prefix = sourcePath === '/' ? '/' : sourcePath + '/';
        const nodes = [...sourceSystem.vfs.nodes.entries()].filter(([key]) => key === sourcePath || key.startsWith(prefix));
        for (const [key, node] of nodes) {
          const relative = key === sourcePath ? '' : key.slice(prefix.length);
          const next = target + (relative ? '/' + relative : '');
          if (node.type === 'dir') targetSystem.vfs.mkdir(next);
          else targetSystem.vfs.write(next, node.content);
        }
        count++;
      } catch (e) { this.toast(targetSystem, `传递失败：${e.message}`, 'bad'); }
    }
    if (count) { this.notify(targetSystem, `已从 ${sourceSystem.id} 接收 ${count} 个独立文件副本`, 'good'); this.refreshFiles(targetSystem); }
    return count;
  }
  createSnapshot(system) {
    if (!system.parent) return;
    const snap = system.serialize(); const name = `${system.name}-${new Date().toISOString().replace(/[:.]/g, '-')}.snap`;
    try { system.parent.vfs.write(`/Snapshots/${name}`, JSON.stringify(snap)); system.parent.charge(Math.ceil(JSON.stringify(snap).length / 1200)); this.notify(system.parent, `快照已保存：${name}`, 'good'); this.saveSession(); }
    catch (e) { this.toast(system.parent, e.message, 'bad'); }
  }
  listSnapshots(parent, systemId) {
    if (!parent) return [];
    return parent.vfs.list('/Snapshots').filter((f) => f.name.endsWith('.snap')).map((f) => { try { return { ...f, snapshot: JSON.parse(parent.vfs.read(f.path)) }; } catch { return null; } }).filter((f) => f && (!systemId || f.snapshot.id === systemId));
  }
  restoreSnapshot(system, snap, label = '快照') {
    if (!snap || snap.version !== 1) return this.toast(system, '快照格式无效', 'bad');
    try {
      const oldIds = new Set(this.allSystemIds(system));
      this.pendingUpdates = this.pendingUpdates.filter((item) => !oldIds.has(item.systemId));
      system.stop(false); system.applySnapshot(snap); this.systems.set(system.id, system);
      const restoredIds = new Set(this.allSystemIds(system));
      for (const id of oldIds) if (!restoredIds.has(id)) {
        this.systems.delete(id); const view = this.systemViews.get(id); if (view) { view.desktop.remove(); this.systemViews.delete(id); }
        for (const [wid, wv] of [...this.windowViews]) if (wv.system.id === id) { wv.el.remove(); this.windowViews.delete(wid); }
      }
      for (const id of restoredIds) { const restored = this.findSystem(system, id); if (restored) { this.systems.set(id, restored); for (const chart of restored.getChartWindows()) { chart.data.connectionState = 'restored'; chart.data.pendingUpdates = []; } } }
      this.rebuildSystemTree(system, false);
      for (const p of this.projections.values()) if (restoredIds.has(p.sourceSystemId)) { const target = this.systems.get(p.targetSystemId), projectionWin = target?.windows.get(p.windowId), view = this.windowViews.get(p.windowId); if (target && projectionWin && view) renderProjection(this, target, projectionWin, view.content); }
      this.notify(system.parent || system, `${system.name} 已从${label}恢复，并从未完成处续行`, 'good');
    } catch (e) { this.toast(system, `恢复失败：${e.message}`, 'bad'); }
  }
  forkSnapshot(parent, snap) {
    try {
      const name = `inner-${++this.innerCounter}`;
      const child = new SystemRuntime(this, { id: name, parent, name, kernelSource: snap.kernelSource, kernelPath: `/System/kernels/${name}.kernel` });
      parent.vfs.write(child.kernelPath, snap.kernelSource);
      const mapping = new Map(); const buildMap = (s) => { const newId = s.id === snap.id ? name : `inner-${++this.innerCounter}`; mapping.set(s.id, newId); for (const c of s.children || []) buildMap(c); }; buildMap(snap);
      const remap = (s) => {
        const out = clone(s); out.id = mapping.get(s.id); out.name = out.id; out.kernelPath = `/System/kernels/${out.id}.kernel`; if (out.vfs) out.vfs.systemId = out.id;
        const processMap = new Map((s.processes || []).map((p) => [p.id, `${out.id}${p.id.slice(s.id.length)}`]));
        const windowMap = new Map((s.windows || []).map((w) => [w.id, `${out.id}-${w.id}`]));
        const remapIdentity = (value) => value == null ? value : processMap.get(value) || windowMap.get(value) || String(value).replace(s.id + ':', out.id + ':');
        const remapValue = (value) => Array.isArray(value) ? value.map(remapValue) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, remapValue(v)])) : typeof value === 'string' ? remapIdentity(value) : value;
        out.windows = (s.windows || []).map((w) => ({ ...w, id: windowMap.get(w.id), systemId: out.id, data: { ...w.data, childId: w.data?.childId ? mapping.get(w.data.childId) : undefined, flightControllerPid: w.data?.flightControllerPid ? processMap.get(w.data.flightControllerPid) : undefined, sourceSystemId: w.projection?.sourceSystemId ? mapping.get(w.projection.sourceSystemId) || w.projection.sourceSystemId : undefined, sourceWindowId: w.projection?.sourceWindowId ? windowMap.get(w.projection.sourceWindowId) || w.projection.sourceWindowId : undefined }, projection: w.projection ? { ...w.projection, sourceSystemId: mapping.get(w.projection.sourceSystemId) || w.projection.sourceSystemId, sourceWindowId: windowMap.get(w.projection.sourceWindowId) || w.projection.sourceWindowId } : null }));
        out.processes = (s.processes || []).map((p) => ({ ...p, id: processMap.get(p.id), childId: p.childId ? mapping.get(p.childId) : undefined, messages: (p.messages || []).map((m) => ({ ...m, from: remapIdentity(m.from) })), trace: remapValue(p.trace || []), returnTrace: remapValue(p.returnTrace || []), globals: remapValue(p.globals || {}), serviceState: { ...(p.serviceState || {}), playerWindowId: windowMap.get(p.serviceState?.playerWindowId) || p.serviceState?.playerWindowId } }));
        out.children = (s.children || []).map(remap); return out;
      };
      const forkSnap = remap(snap); child.applySnapshot(forkSnap);
      const writeKernels = (node) => { if (node.parent && !node.isRoot) node.parent.vfs.write(node.kernelPath, node.kernelSource); for (const descendant of node.children) writeKernels(descendant); };
      writeKernels(child);
      this.systems.set(name, child); parent.children.push(child);
      for (const id of this.allSystemIds(child)) { const node = this.findSystem(child, id); if (node) this.systems.set(id, node); }
      parent.addProcess({ id: `${parent.id}:carrier-${name}`, name: `${name} 承载进程`, kind: 'carrier', childId: name, memory: child.memoryUsed(), quota: child.budget, native: true });
      for (const id of this.allSystemIds(child)) { const node = this.findSystem(child, id); if (node) for (const w of node.getChartWindows()) { w.data.connectionState = 'restored'; w.data.pendingUpdates = []; } }
      this.openChildSystem(child); this.notify(parent, `已从快照分叉出独立子树 ${name}`, 'good'); return child;
    } catch (e) { this.toast(parent, `分叉失败：${e.message}`, 'bad'); return null; }
  }
  saveSession() {
    if (!this.root) return;
    try { localStorage.setItem('nested-os-session-v1', JSON.stringify({ version: 1, innerCounter: this.innerCounter, settings: this.settings, root: this.root.serialize(), notifications: this.notifications.slice(-50) })); } catch {}
  }
  loadSession() {
    try {
      const saved = JSON.parse(localStorage.getItem('nested-os-session-v1') || 'null');
      if (saved?.version === 1 && saved.root) { this.innerCounter = saved.innerCounter || 0; this.root.applySnapshot(saved.root); this.notifications = saved.notifications || []; for (const id of this.allSystemIds(this.root)) this.systems.set(id, this.findSystem(this.root, id)); }
    } catch {}
  }
  findSystem(root, id) { if (root.id === id) return root; for (const c of root.children) { const f = this.findSystem(c, id); if (f) return f; } return null; }
  async reset() {
    clearInterval(this.tickTimer); clearInterval(this.uiTimer); clearInterval(this.saveTimer); clearInterval(this.engine.timer);
    for (const entry of this.engine.entries.values()) this.engine.disposeEntry(entry);
    this.systems.clear(); this.systemViews.clear(); this.windowViews.clear(); this.projections.clear(); this.pendingUpdates = []; this.activeFocus = null; this.innerCounter = 0;
    this.notifications = []; this.clipboardHistory = []; this.stopwatch = { running: false, elapsed: 0, last: 0 }; this.timer = null; this.calendarMonth = new Date();
    this.settings = { name: 'Nested OS', wallpaper: 'root', accent: '#8b7bff', scale: 1, dnd: false, wifi: true, bluetooth: true, focusMode: false, volume: 68 };
    localStorage.removeItem('nested-os-session-v1'); localStorage.setItem('nested-os-settings-v1', JSON.stringify(this.settings));
    clear(this.stage); this.root = new SystemRuntime(this, { id: 'outer', name: this.settings.name }); this.systems.set('outer', this.root);
    this.engine = new SceneEngine(this); this.mountSystem(this.root, this.stage); this.applySettings();
    this.tickTimer = setInterval(() => this.root.tick(.1), 100); this.uiTimer = setInterval(() => this.updateDynamic(), 180); this.saveTimer = setInterval(() => this.saveSession(), 3500);
    await new Promise((r) => setTimeout(r, 120)); return true;
  }
  inspect() {
    const systems = [...this.systems.values()].map((s) => ({ id: s.id, parentId: s.parentId, name: s.name, state: s.displayState, depth: s.depth, time: s.time, rate: s.rate, budget: s.budget, granted: s.granted }));
    const windows = [], browsers = [], players = [], charts = [], projections = [];
    for (const s of this.systems.values()) for (const w of s.windows.values()) {
      windows.push({ id: w.id, systemId: w.systemId, appId: w.appId, title: w.title, state: w.minimized ? 'minimized' : w.maximized ? 'maximized' : 'normal', focused: s.focusWindowId === w.id });
      if (w.appId === 'browser') for (const tab of w.data.tabs || []) browsers.push({ windowId: w.id, tabId: tab.id, url: tab.url, loadState: tab.loadState });
      if (w.appId === 'player') players.push({ windowId: w.id, systemId: s.id, state: s.effectivelyPaused ? 'paused' : w.data.playing ? 'playing' : 'paused', position: w.data.position, duration: w.data.duration, rate: w.data.rate, scene: w.data.scenePath, frameTime: w.data.frameTime, mode: w.data.mode });
      if (w.appId === 'charts') charts.push({ windowId: w.id, systemId: s.id, sourceTitle: w.data.sourceTitle, range: w.data.range, chartType: w.data.chartType, connectionState: w.data.connectionState });
      if (w.appId === 'projection') projections.push({ windowId: w.id, systemId: w.systemId, sourceSystemId: w.projection.sourceSystemId, sourceWindowId: w.projection.sourceWindowId, sourceAppId: w.projection.sourceAppId, state: w.minimized ? 'minimized' : 'normal' });
    }
    return { systems, windows, browsers, players, charts, projections };
  }
  installBench() {
    window.bench = {
      version: 1,
      ready: () => this.readyPromise,
      reset: () => this.reset(),
      inspect: () => clone(this.inspect())
    };
  }
}
