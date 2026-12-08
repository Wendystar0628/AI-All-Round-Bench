/* 根系统桌面（宿主实现）：窗口、任务栏、开始菜单、托盘、通知、拖放。*/
(function (G) {
'use strict';
const { h, ico, btn } = G.NOSDom;
const ACCENTS = { blue: '#2f8cff', teal: '#19b394', amber: '#e8a22c', rose: '#e5566d', violet: '#8b5cf6' };
const APPDEFS = {
  files: { title: '文件管理器', icon: 'folder', w: 760, h: 480 }, spreadsheet: { title: '电子表格', icon: 'sheet', w: 900, h: 540 },
  widgets: { title: '小组件', icon: 'clock', w: 520, h: 560 }, editor: { title: '文本与程序编辑器', icon: 'code', w: 800, h: 520 },
  browser: { title: '浏览器', icon: 'globe', w: 1000, h: 640 }, tasks: { title: '任务管理器', icon: 'cpu', w: 900, h: 560 },
  settings: { title: '设置', icon: 'gear', w: 720, h: 500 }, help: { title: '操作说明', icon: 'doc', w: 760, h: 560 },
  sysview: { title: '系统窗口', icon: 'monitor', w: 900, h: 600 }, projection: { title: '投送窗口', icon: 'cast', w: 760, h: 520 }
};
const TASK_H = 44;
let winCounter = 0;

class Win {
  constructor(desk, appId, opts) {
    this.desk = desk; this.appId = appId; this.id = 'outer-w' + (++winCounter); this.opts = opts || {};
    const def = APPDEFS[appId] || {};
    this.title = this.opts.title || def.title || appId; this.icon = def.icon || 'file'; this.state = 'normal'; this.suspended = false;
    const W = desk.size();
    let w = this.opts.w || def.w || 700, hh = this.opts.h || def.h || 480; w = Math.min(w, W.w - 20); hh = Math.min(hh, W.h - TASK_H - 16);
    const n = desk.windows.length % 8; this.x = this.opts.x != null ? this.opts.x : 120 + n * 28; this.y = this.opts.y != null ? this.opts.y : 20 + n * 26; this.w = w; this.h = hh;
    if (this.x + w > W.w) this.x = Math.max(0, W.w - w - 10); if (this.y + hh > W.h - TASK_H) this.y = Math.max(0, W.h - TASK_H - hh - 6);
    this.rest = null; this.build();
  }
  build() {
    const d = this.desk;
    this.tt = h('span', { class: 'tt', text: this.title });
    const mk = (cls, tid, lb, icon, fn) => h('button', { class: 'wb ' + cls, tid, aria: lb, onclick: (e) => { e.stopPropagation(); fn(); }, onpointerdown: (e) => e.stopPropagation(), title: lb }, ico(icon, 15));
    this.maxBtn = mk('', 'window-maximize', '最大化', 'max', () => this.toggleMax());
    this.tb = h('div', { class: 'tb', tid: 'window-titlebar', aria: '标题栏 ' + this.title }, ico(this.icon, 16), this.tt, mk('', 'window-minimize', '最小化', 'min', () => this.minimize()), this.maxBtn, mk('cl', 'window-close', '关闭', 'close', () => this.requestClose()));
    this.body = h('div', { class: 'body' });
    this.el = h('div', { class: 'win', tid: 'app-window', 'd-window-id': this.id, 'd-app-id': this.appId, 'd-system-id': 'outer', aria: this.title }, this.tb, this.body);
    this.rs = h('div', { class: 'rs', tid: 'window-resize', aria: '缩放窗口' }); this.el.appendChild(this.rs);
    for (const e of ['n', 's', 'e', 'w', 'ne', 'nw', 'sw']) { const r = h('div', { class: 're ' + e }); r.dataset.edge = e; this.el.appendChild(r); }
    this.layout(); d.layer.appendChild(this.el);
    this.el.addEventListener('pointerdown', () => d.focus(this), true);
    this.tb.addEventListener('pointerdown', (e) => this.beginDrag(e)); this.tb.addEventListener('dblclick', () => this.toggleMax());
    this.rs.addEventListener('pointerdown', (e) => this.beginResize(e, 'se'));
    this.el.querySelectorAll('.re').forEach((r) => r.addEventListener('pointerdown', (e) => this.beginResize(e, r.dataset.edge)));
  }
  layout() { const s = this.el.style; s.left = this.x + 'px'; s.top = this.y + 'px'; s.width = this.w + 'px'; s.height = this.h + 'px'; }
  setTitle(t) { this.title = t; this.tt.textContent = t; this.el.setAttribute('aria-label', t); this.desk.refreshTaskbar(); this.desk.publish(); }
  beginDrag(e) {
    if (e.button !== 0) return; const d = this.desk; const W = d.size(); const sx = e.clientX / d.scale, sy = e.clientY / d.scale; let ox = sx - this.x, oy = sy - this.y; let moved = false;
    try { this.tb.setPointerCapture(e.pointerId); } catch (x) { }
    const mv = (ev) => {
      const px = ev.clientX / d.scale, py = ev.clientY / d.scale;
      if (!moved && Math.abs(px - sx) + Math.abs(py - sy) < 3) return; moved = true;
      if (this.state !== 'normal') { const rw = this.rest ? this.rest.w : 700; this.restoreState(); this.x = px - rw / 2; ox = px - this.x; oy = py - this.y; }
      this.x = Math.min(Math.max(px - ox, -this.w + 100), W.w - 100); this.y = Math.min(Math.max(py - oy, 0), W.h - TASK_H - 24); this.layout();
      let snap = null; if (py <= 2) snap = 'max'; else if (px <= 2) snap = 'left'; else if (px >= W.w - 3) snap = 'right'; d.showSnap(snap);
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
      try { this.tb.releasePointerCapture(e.pointerId); } catch (x) { }
      const px = ev.clientX / d.scale, py = ev.clientY / d.scale; d.showSnap(null);
      if (moved) { if (py <= 2) this.setState('max'); else if (px <= 2) this.setState('left'); else if (px >= W.w - 3) this.setState('right'); }
      d.publish();
    };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  }
  beginResize(e, edge) {
    if (e.button !== 0 || this.state !== 'normal') return; e.preventDefault(); e.stopPropagation(); const d = this.desk; const el = e.currentTarget;
    const sx = e.clientX / d.scale, sy = e.clientY / d.scale; const o = { x: this.x, y: this.y, w: this.w, h: this.h }; try { el.setPointerCapture(e.pointerId); } catch (x) { }
    const mv = (ev) => {
      const dx = ev.clientX / d.scale - sx, dy = ev.clientY / d.scale - sy; let { x, y, w, h: hh } = o;
      if (edge.includes('e')) w = Math.max(320, o.w + dx); if (edge.includes('s')) hh = Math.max(200, o.h + dy);
      if (edge.includes('w')) { w = Math.max(320, o.w - dx); x = o.x + o.w - w; } if (edge.includes('n')) { hh = Math.max(200, o.h - dy); y = Math.max(0, o.y + o.h - hh); hh = o.y + o.h - y; }
      this.x = x; this.y = y; this.w = w; this.h = hh; this.layout(); this.onResize();
    };
    const up = () => { window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); try { el.releasePointerCapture(e.pointerId); } catch (x) { } d.publish(); };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  }
  onResize() { if (this.app && this.app.resize) this.app.resize(); }
  setState(st) {
    const W = this.desk.size(); if (this.state === 'normal') this.rest = { x: this.x, y: this.y, w: this.w, h: this.h };
    const wh = W.h - TASK_H;
    if (st === 'max') { this.x = 0; this.y = 0; this.w = W.w; this.h = wh; } else if (st === 'left') { this.x = 0; this.y = 0; this.w = Math.floor(W.w / 2); this.h = wh; } else if (st === 'right') { this.x = Math.floor(W.w / 2); this.y = 0; this.w = W.w - Math.floor(W.w / 2); this.h = wh; }
    this.state = st; this.el.classList.toggle('max', st === 'max'); this.layout(); this.onResize(); this.el.setAttribute('data-window-state', st); this.desk.publish();
  }
  restoreState() { if (this.rest) { this.x = this.rest.x; this.y = this.rest.y; this.w = this.rest.w; this.h = this.rest.h; } this.state = 'normal'; this.el.classList.remove('max'); this.layout(); this.onResize(); this.el.setAttribute('data-window-state', 'normal'); this.desk.publish(); }
  toggleMax() { if (this.state === 'max') this.restoreState(); else this.setState('max'); }
  minimize() { this.minimized = true; this.el.classList.add('min'); this.el.setAttribute('data-window-state', 'minimized'); this.desk.afterHide(this); if (this.app && this.app.onHide) this.app.onHide(); }
  restore() { if (!this.minimized) return; this.minimized = false; this.el.classList.remove('min'); this.el.setAttribute('data-window-state', this.state); if (this.app && this.app.onShow) this.app.onShow(); this.desk.focus(this); this.onResize(); }
  async requestClose() { if (this.app && this.app.canClose) { const ok = await this.app.canClose(); if (!ok) return; } this.close(); }
  close() { this.desk.removeWin(this); }
}

class Desktop {
  constructor(el, root, display) {
    this.el = el; this.root = root; this.display = display; this.windows = []; this.focused = null; this.apps = {}; this.notifs = []; this.scale = 1;
    this.settings = { name: '我的根系统', wallpaper: 'dawn', accent: 'blue', scale: 100, dnd: false };
    this.listeners = [];
    this.build();
  }
  size() { return { w: Math.round(this.el.clientWidth), h: Math.round(this.el.clientHeight) }; }
  build() {
    this.wp = h('canvas', { class: 'wp' }); this.icons = h('div', { class: 'dicons', tid: 'os-desktop', aria: '桌面', 'd-system-id': 'outer' }); this.layer = h('div', { style: 'position:absolute;inset:0;bottom:0;pointer-events:none' });
    this.layer.style.pointerEvents = 'none'; this.layerWrap = h('div', { style: 'position:absolute;left:0;top:0;right:0;bottom:0' }); this.layerWrap.appendChild(this.layer);
    this.layer.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none'; this.layer.classList.add('winlayer');
    this.tbEl = h('div', { class: 'taskbar', tid: 'taskbar', 'd-system-id': 'outer', aria: '任务栏' });
    this.startEl = h('div', { class: 'startmenu', tid: 'start-menu', 'd-system-id': 'outer', aria: '开始菜单' });
    this.toasts = h('div', { class: 'toasts' }); this.snap = h('div', { class: 'snapprev', style: 'display:none' });
    this.notifPanel = h('div', { class: 'panel-pop', tid: 'notification-center', 'd-system-id': 'outer', aria: '通知中心' }); this.quickPanel = h('div', { class: 'panel-pop', tid: 'quick-settings', 'd-system-id': 'outer', style: 'width:320px', aria: '快捷设置' });
    this.el.append(this.wp, this.icons, this.layer, this.tbEl, this.startEl, this.notifPanel, this.quickPanel, this.toasts, this.snap);
    this.layer.style.pointerEvents = 'none';
    new MutationObserver(() => { }).observe(this.layer, { childList: true });
    this.el.addEventListener('pointerdown', (e) => { if (!this.startEl.contains(e.target) && !e.target.closest('.tbtn.start')) this.closeStart(); if (!e.target.closest('.panel-pop') && !e.target.closest('[data-testid=notifications-toggle]') && !e.target.closest('[data-testid=quick-toggle]')) this.closePanels(); if (!e.target.closest('.ctxmenu')) this.closeCtx(); }, true);
    this.icons.addEventListener('pointerdown', (e) => { if (e.target === this.icons) { this.icons.querySelectorAll('.dicon.sel').forEach((x) => x.classList.remove('sel')); this.focus(null); } });
    this.icons.addEventListener('contextmenu', (e) => { if (e.target === this.icons) { e.preventDefault(); this.showCtx(e.clientX / this.scale, e.clientY / this.scale, this.desktopMenu()); } });
    document.addEventListener('keydown', (e) => this.onKey(e), true); document.addEventListener('keyup', (e) => this.onKeyUp(e), true);
    window.addEventListener('resize', () => { this.applyScale(); this.fitAll(); this.drawWall(); });
    this.buildTaskbar(); this.buildStart(); this.applySettings(); this.setupWindowLayerEvents();
  }
  setupWindowLayerEvents() { const obs = new MutationObserver(() => { }); }
  on(fn) { this.listeners.push(fn); }
  // ---- 设置
  applySettings() {
    const s = this.settings; const acc = ACCENTS[s.accent] || s.accent || ACCENTS.blue;
    document.documentElement.style.setProperty('--acc', acc); document.documentElement.style.setProperty('--acc-d', `color-mix(in srgb, ${acc} 78%, #000)`); document.documentElement.style.setProperty('--acc-l', `color-mix(in srgb, ${acc} 14%, #fff)`);
    this.applyScale(); this.drawWall(); this.buildTaskbar(); this.relayoutIcons(); if (this.save) this.save();
  }
  applyScale() { const sc = (this.settings.scale || 100) / 100; this.scale = sc; this.el.style.zoom = sc; this.el.style.width = (window.innerWidth / sc) + 'px'; this.el.style.height = (window.innerHeight / sc) + 'px'; this.drawWall(); this.relayoutIcons(); this.fitAll(); }
  drawWall() {
    const W = this.size(); const w = Math.max(2, W.w), hh = Math.max(2, W.h); if (this.wp.width !== w || this.wp.height !== hh || this.wpKind !== this.settings.wallpaper) {
      this.wp.width = w; this.wp.height = hh; this.wpKind = this.settings.wallpaper; const g = this.wp.getContext('2d'); g.drawImage(G.NOSDisplay.wallCanvas(w, hh, 'root:' + this.settings.wallpaper, 'outer'), 0, 0);
    }
    this.wp.setAttribute('data-wallpaper', this.settings.wallpaper);
  }
  fitAll() { const W = this.size(); for (const w of this.windows) { if (w.state === 'max' || w.state === 'left' || w.state === 'right') w.setState(w.state === 'max' ? 'max' : w.state); else { w.w = Math.min(w.w, W.w); w.h = Math.min(w.h, W.h - TASK_H); w.x = Math.max(-w.w + 100, Math.min(w.x, W.w - 100)); w.y = Math.max(0, Math.min(w.y, W.h - TASK_H - 24)); w.layout(); w.onResize(); } } }
  // ---- 窗口管理
  open(appId, opts) {
    opts = opts || {}; if (appId === 'spreadsheet' && opts.path && !opts.reuse) opts.reuse = 'sheet:' + opts.path; const Cls = this.apps[appId]; if (!Cls) { this.notify('无法打开', '没有应用 ' + appId, 'err'); return null; }
    if (opts.reuse) { const ex = this.windows.find((w) => w.appId === appId && w.reuseKey === opts.reuse); if (ex) { if (ex.minimized) ex.restore(); this.focus(ex); return ex; } }
    const win = new Win(this, appId, opts); win.reuseKey = opts.reuse; this.windows.push(win); win.app = new Cls(this, win, opts); win.app.mount(win.body); if (win.app.title) win.setTitle(win.app.title);
    this.focus(win); this.refreshTaskbar(); this.publish(); this.root.emit('procs'); return win;
  }
  removeWin(win) {
    const i = this.windows.indexOf(win); if (i < 0) return; try { if (win.app && win.app.destroy) win.app.destroy(); } catch (e) { console.error(e); }
    this.windows.splice(i, 1); win.el.remove(); if (this.focused === win) { this.focused = null; this.focusTop(); } this.refreshTaskbar(); this.publish(); this.root.emit('procs');
  }
  focusTop() { for (let i = this.windows.length - 1; i >= 0; i--) if (!this.windows[i].minimized) { this.focus(this.windows[i]); return; } this.refreshTaskbar(); }
  afterHide(win) { if (this.focused === win) { this.focused = null; win.el.classList.remove('focus'); this.focusTop(); } this.refreshTaskbar(); this.publish(); }
  focus(win) {
    if (win && win.minimized) return;
    if (this.focused === win) { this.refreshTaskbar(); return; }
    const old = this.focused; this.focused = win;
    if (old) { old.el.classList.remove('focus'); if (old.app && old.app.blur) old.app.blur(); }
    if (win) { win.el.classList.add('focus'); const i = this.windows.indexOf(win); if (i >= 0) { this.windows.splice(i, 1); this.windows.push(win); } this.windows.forEach((w, k) => { w.el.style.zIndex = 10 + k; }); win.el.style.pointerEvents = 'auto'; if (win.app && win.app.focus) win.app.focus(); }
    this.refreshTaskbar(); this.publish();
  }
  showSnap(kind) {
    if (!kind) { this.snap.style.display = 'none'; return; } const W = this.size(); const wh = W.h - TASK_H; const s = this.snap.style; s.display = 'block';
    if (kind === 'max') { s.left = '0'; s.top = '0'; s.width = W.w + 'px'; s.height = wh + 'px'; } else if (kind === 'left') { s.left = '0'; s.top = '0'; s.width = W.w / 2 + 'px'; s.height = wh + 'px'; } else { s.left = W.w / 2 + 'px'; s.top = '0'; s.width = W.w / 2 + 'px'; s.height = wh + 'px'; }
  }
  winsOf(appId) { return this.windows.filter((w) => w.appId === appId); }
  // ---- 任务栏 / 开始菜单 / 托盘
  buildTaskbar() {
    this.tbEl.textContent = '';
    this.startBtn = h('button', { class: 'tbtn start', tid: 'start-toggle', aria: '开始菜单', onclick: () => this.toggleStart() }, ico('start', 20));
    this.tbEl.appendChild(this.startBtn);
    for (const a of ['files', 'browser', 'spreadsheet', 'tasks']) this.tbEl.appendChild(h('button', { class: 'tbtn pin', tid: 'taskbar-pin', 'd-app-id': a, aria: '固定：' + APPDEFS[a].title, title: APPDEFS[a].title, onclick: () => this.launch(a) }, ico(APPDEFS[a].icon, 18)));
    this.tbEl.appendChild(h('span', { style: 'width:1px;height:24px;background:rgba(255,255,255,.2);margin:0 4px' }));
    this.tbWins = h('div', { style: 'display:flex;gap:5px;flex:1;min-width:0;overflow:hidden' }); this.tbEl.appendChild(this.tbWins);
    this.chip = h('span', { class: 'chip', tid: 'system-chip', aria: '根系统', text: 'L0 · outer' });
    this.bell = h('button', { class: 'tbtn', tid: 'notifications-toggle', aria: '通知中心', onclick: () => this.togglePanel('notif') }, ico('bell', 17)); this.badge = h('span', { class: 'badge', style: 'display:none' }); this.bell.appendChild(this.badge);
    this.quick = h('button', { class: 'tbtn', tid: 'quick-toggle', aria: '快捷设置', onclick: () => this.togglePanel('quick') }, ico('gear', 17));
    this.wbtn = h('button', { class: 'tbtn', tid: 'widgets-toggle', aria: '小组件面板', title: '小组件', onclick: () => this.launch('widgets') }, ico('clock', 17));
    this.clock = h('div', { class: 'clock', tid: 'tray-clock', aria: '系统时间' }); this.clockT = h('b'); this.clockD = h('span'); this.clock.append(this.clockT, this.clockD);
    this.tbEl.appendChild(h('div', { class: 'tray', tid: 'tray', aria: '系统托盘' }, this.chip, this.wbtn, this.quick, this.bell, this.clock));
    this.refreshTaskbar(); this.tickClock();
  }
  refreshTaskbar() {
    if (!this.tbWins) return; this.tbWins.textContent = '';
    for (const w of this.windows) {
      const b = h('button', { class: 'tbtn' + (this.focused === w && !w.minimized ? ' on' : '') + (w.minimized ? ' minz' : ''), tid: 'taskbar-item', 'd-window-id': w.id, 'd-app-id': w.appId, 'd-system-id': 'outer', aria: w.title, title: w.title,
        onclick: () => { if (w.minimized) w.restore(); else if (this.focused === w) w.minimize(); else this.focus(w); } }, ico(w.icon, 16), h('span', { class: 'lb', text: w.title }));
      this.tbWins.appendChild(b);
    }
  }
  tickClock() { const d = new Date(this.root.wallBase + this.root.clock); const p = G.NOSDom.pad2; if (this.clockT) { this.clockT.textContent = p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); this.clockD.textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日'; } }
  buildStart() {
    const list = ['files', 'spreadsheet', 'widgets', 'editor', 'browser', 'tasks', 'settings', 'help'];
    this.startInput = h('input', { tid: 'start-search', aria: '搜索应用', placeholder: '搜索应用…', oninput: () => this.filterStart(), onkeydown: (e) => { if (e.key === 'Enter') { const it = this.startList.querySelector('.sitem:not([hidden])'); if (it) it.click(); } else if (e.key === 'Escape') this.closeStart(); } });
    this.startList = h('div'); for (const a of list) this.startList.appendChild(h('button', { class: 'sitem', tid: 'launch-' + a, 'd-app-id': a, aria: APPDEFS[a].title, onclick: () => { this.closeStart(); this.launch(a); } }, h('span', { class: 'sb' }, ico(APPDEFS[a].icon, 16, '#fff')), h('span', { text: APPDEFS[a].title })));
    this.startEl.append(h('div', { class: 'sh', id: 'start-head', text: '根系统  ·  第 0 层' }), this.startInput, h('div', { class: 'sl', text: '应用' }), this.startList);
  }
  filterStart() { const q = this.startInput.value.trim().toLowerCase(); this.startList.querySelectorAll('.sitem').forEach((it) => { const t = it.getAttribute('aria-label').toLowerCase() + ' ' + it.getAttribute('data-app-id'); it.hidden = q && !t.includes(q); }); }
  toggleStart() { if (this.startEl.classList.contains('open')) this.closeStart(); else { this.closePanels(); this.startEl.classList.add('open'); this.startBtn.classList.add('open'); this.startInput.value = ''; this.filterStart(); this.startInput.focus(); } }
  closeStart() { this.startEl.classList.remove('open'); if (this.startBtn) this.startBtn.classList.remove('open'); }
  launch(appId, opts) { const ex = (appId === 'widgets' || appId === 'settings' || appId === 'tasks') ? this.windows.find((w) => w.appId === appId) : null; if (ex) { if (ex.minimized) ex.restore(); else this.focus(ex); return ex; } return this.open(appId, opts); }
  // ---- 桌面图标
  setIcons(list) { this.iconDefs = list; this.relayoutIcons(); }
  relayoutIcons() {
    if (!this.iconDefs) return; this.icons.textContent = ''; const W = this.size(); const maxRow = Math.max(1, Math.floor((W.h - TASK_H - 16) / 94)); let col = 0, row = 0;
    for (const d of this.iconDefs) {
      const el = h('div', { class: 'dicon', tid: 'desktop-icon', 'd-app-id': d.app, 'd-file-path': d.path, 'd-system-id': 'outer', aria: d.label, style: `left:${10 + col * 92}px;top:${10 + row * 94}px`, ondblclick: () => d.open(), onpointerdown: (e) => { this.icons.querySelectorAll('.dicon.sel').forEach((x) => x.classList.remove('sel')); el.classList.add('sel'); },
        oncontextmenu: (e) => { e.preventDefault(); e.stopPropagation(); this.showCtx(e.clientX / this.scale, e.clientY / this.scale, [{ label: '打开', fn: () => d.open() }]); } }, h('div', { class: 'ib' }, ico(d.icon, 24, '#fff')), h('div', { class: 'il', text: d.label }));
      this.icons.appendChild(el); row++; if (row >= maxRow) { row = 0; col++; }
    }
  }
  desktopMenu() {
    return [{ label: '新建文件夹', fn: () => this.newOnDesktop('d') }, { label: '新建文本文件', fn: () => this.newOnDesktop('f') }, { sep: true }, { label: '打开文件管理器', fn: () => this.launch('files') }, { label: '任务管理器', fn: () => this.launch('tasks') }, { label: '个性化（设置）', fn: () => this.launch('settings') }, { sep: true }, { label: '刷新', fn: () => { this.relayoutIcons(); this.notify('桌面', '已刷新', 'ok'); } }];
  }
  newOnDesktop(kind) {
    const fs = this.root.disk; let n = kind === 'd' ? '新建文件夹' : '新建文本.txt', k = 1; const mk = (nm) => '/Documents/' + nm;
    while (fs.stat(mk(n))) { k++; n = kind === 'd' ? '新建文件夹 ' + k : '新建文本 ' + k + '.txt'; }
    if (kind === 'd') fs.mkdir(mk(n), Date.now()); else fs.put(mk(n), '', Date.now()); this.root.fsChanged && this.root.fsChanged(); this.notify('已新建', '/Documents/' + n, 'ok');
  }
  // ---- 右键菜单
  showCtx(x, y, items) {
    this.closeCtx(); const m = h('div', { class: 'ctxmenu', tid: 'context-menu', 'd-system-id': 'outer', aria: '右键菜单' });
    for (const it of items) { if (it.sep) { m.appendChild(h('div', { class: 'cs' })); continue; } m.appendChild(h('div', { class: 'ci' + (it.disabled ? ' dis' : ''), tid: 'ctx-item', aria: it.label, onclick: () => { this.closeCtx(); it.fn && it.fn(); } }, it.icon ? ico(it.icon, 14) : null, it.label)); }
    this.el.appendChild(m); const W = this.size(); m.style.left = Math.min(x, W.w - m.offsetWidth - 6) + 'px'; m.style.top = Math.min(y, W.h - TASK_H - m.offsetHeight - 6) + 'px'; this.ctx = m;
  }
  closeCtx() { if (this.ctx) { this.ctx.remove(); this.ctx = null; } }
  // ---- 通知
  notify(title, text, kind, silent) {
    const n = { title, text, kind: kind || 'info', t: Date.now() }; this.notifs.unshift(n); if (this.notifs.length > 60) this.notifs.pop(); this.updateBadge(); if (this.panelOpen === 'notif') this.renderNotif();
    this.root.emit('notify', n); if (this.settings.dnd || silent) return;
    const el = h('div', { class: 'toast ' + (kind || ''), tid: 'toast', aria: title + ' ' + text }, h('div', { class: 't1', text: title }), h('div', { class: 't2', text })); this.toasts.appendChild(el); setTimeout(() => el.remove(), 4800);
  }
  updateBadge() { const n = this.notifs.filter((x) => !x.read).length; this.badge.style.display = n ? 'block' : 'none'; this.badge.textContent = n; }
  togglePanel(kind) { if (this.panelOpen === kind) { this.closePanels(); return; } this.closeStart(); this.closePanels(); this.panelOpen = kind; if (kind === 'notif') { this.renderNotif(); this.notifPanel.classList.add('open'); this.notifs.forEach((n) => (n.read = true)); this.updateBadge(); } else { this.renderQuick(); this.quickPanel.classList.add('open'); } }
  closePanels() { this.panelOpen = null; this.notifPanel.classList.remove('open'); this.quickPanel.classList.remove('open'); }
  renderNotif() {
    const p = this.notifPanel; p.textContent = ''; const dnd = h('button', { class: 'btn' + (this.settings.dnd ? ' on' : ''), tid: 'notif-dnd', aria: '免打扰', onclick: () => { this.settings.dnd = !this.settings.dnd; this.applySettings(); this.renderNotif(); } }, ico('bell', 14), this.settings.dnd ? '免打扰：开' : '免打扰：关');
    p.appendChild(h('div', { class: 'ph' }, ico('bell', 16), '通知中心', h('span', { class: 'sp' }), dnd, btn('清空', () => { this.notifs = []; this.updateBadge(); this.renderNotif(); }, { tid: 'notif-clear' })));
    const b = h('div', { class: 'pb', tid: 'widget-notifications' }); if (!this.notifs.length) b.appendChild(h('div', { class: 'dim', style: 'padding:24px;text-align:center', text: '暂无通知' }));
    for (const n of this.notifs) b.appendChild(h('div', { class: 'card', style: 'margin-bottom:8px', tid: 'notification-item' }, h('div', { style: 'font-weight:700', text: n.title }), h('div', { class: 'dim', text: n.text }), h('div', { class: 'dim', style: 'font-size:11px;margin-top:4px', text: new Date(n.t).toLocaleTimeString() })));
    p.appendChild(b);
  }
  renderQuick() {
    const p = this.quickPanel; p.textContent = ''; p.appendChild(h('div', { class: 'ph' }, ico('gear', 16), '快捷设置'));
    const b = h('div', { class: 'pb' }); const tog = (label, key, icon) => h('button', { class: 'btn' + (this.settings[key] ? ' on' : ''), style: 'width:100%;margin-bottom:8px;height:36px', tid: 'quick-' + key, aria: label, onclick: () => { this.settings[key] = !this.settings[key]; this.applySettings(); this.renderQuick(); } }, ico(icon, 15), label + (this.settings[key] ? '：开' : '：关'));
    b.appendChild(tog('免打扰', 'dnd', 'bell'));
    const acc = h('div', { class: 'row gap', style: 'margin:6px 0 10px' }); for (const k in ACCENTS) acc.appendChild(h('button', { class: 'btn icon' + (this.settings.accent === k ? ' on' : ''), tid: 'quick-accent', 'd-value': k, aria: '强调色 ' + k, style: `background:${ACCENTS[k]};border-color:${ACCENTS[k]}`, onclick: () => { this.settings.accent = k; this.applySettings(); this.renderQuick(); } }, this.settings.accent === k ? ico('check', 14, '#fff') : null));
    b.appendChild(h('div', { class: 'dim', text: '强调色' })); b.appendChild(acc);
    const sc = h('div', { class: 'row gap' }); for (const v of [90, 100, 110, 125, 150]) sc.appendChild(h('button', { class: 'btn' + (this.settings.scale === v ? ' on' : ''), tid: 'quick-scale', 'd-value': v, aria: '缩放 ' + v + '%', onclick: () => { this.settings.scale = v; this.applySettings(); this.renderQuick(); } }, v + '%'));
    b.appendChild(h('div', { class: 'dim', style: 'margin-top:6px', text: '界面缩放（与设置应用同一份状态）' })); b.appendChild(sc);
    b.appendChild(h('div', { style: 'margin-top:12px' }, btn('打开设置', () => { this.closePanels(); this.launch('settings'); }, { icon: 'gear' }), ' ', btn('任务管理器', () => { this.closePanels(); this.launch('tasks'); }, { icon: 'cpu' }))); p.appendChild(b);
  }
  // ---- 键盘路由：只有获得焦点的窗口处理键盘
  onKey(e) {
    const t = e.target; const editing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable || t.tagName === 'WEBVIEW');
    if (e.key === 'Escape') { if (this.ctx) { this.closeCtx(); return; } if (this.startEl.classList.contains('open')) { this.closeStart(); return; } if (this.panelOpen) { this.closePanels(); return; } }
    if (editing) { return; }
    const f = this.focused; if (f && f.app && f.app.onKey) { if (f.app.onKey(e, true) !== false) { /* handled */ } }
  }
  onKeyUp(e) { const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'WEBVIEW')) return; const f = this.focused; if (f && f.app && f.app.onKey) f.app.onKey(e, false); }
  // ---- 巡检与进程列表
  publish() { for (const fn of this.listeners) fn(); }
  inspectWindows() { return this.windows.map((w) => ({ id: w.id, systemId: 'outer', appId: w.appId, title: w.title, state: w.minimized ? 'minimized' : (w.state === 'max' ? 'maximized' : (w.state === 'left' || w.state === 'right') ? 'snapped' : 'normal'), focused: this.focused === w })); }
}
G.NOSDesktop = { Desktop, Win, ACCENTS, APPDEFS, TASK_H };
})(window);
