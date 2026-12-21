/* 根系统窗口管理与桌面。
 * 采用 Windows 的布局与操作逻辑：桌面图标、任务栏（开始按钮、固定应用、运行窗口、托盘、时钟、通知入口）、
 * 开始菜单、窗口标题栏与右上角按钮、拖动、缩放、最小化、最大化、左右半屏贴靠、焦点与遮挡顺序。
 */
(function (root) {
  'use strict';
  const VM = root.NSVM;
  const D = root.NSDisplay;
  const UI = root.UI;
  const h = UI.h;

  const TB = 42;
  const TH = 32;

  class RootWM {
    constructor(kernel, host) {
      this.k = kernel;
      this.host = host;
      this.windows = new Map();
      this.z = [];
      this.focus = 0;
      this.nextId = 1;
      this.apps = {};           // appId -> {title, icon, w, h, open}
      this.notifications = [];
      this.settings = { name: 'outer', wallpaper: 'dawn', accent: '#7a3ff2', scale: 1, dnd: false };
      this.startOpen = false;
      this.notifOpen = false;
      this.widgetsOpen = false;
      this.drag = null;
      this.container = document.getElementById('os-root');
      this.build();
      this.applySettings();
    }

    // ---------------------------------------------------------- 构建桌面
    build() {
      this.root = h('div', { class: 'os-desktop', 'data-testid': 'os-desktop', 'data-system-id': 'outer' });
      this.wallEl = h('div', { class: 'os-wallpaper', 'data-testid': 'os-wallpaper' });
      this.iconsEl = h('div', { class: 'os-icons' });
      this.winLayer = h('div', { class: 'os-windows' });
      this.snapHint = h('div', { class: 'snap-hint' });
      this.toastStack = h('div', { class: 'toast-stack' });
      this.notifEl = h('div', { class: 'notif-center', 'data-testid': 'widget-notifications' });
      this.widgetsEl = h('div', { class: 'widgets-panel', 'data-testid': 'widgets' });
      this.startEl = h('div', { class: 'start-menu', 'data-testid': 'start-menu' });
      this.taskbar = h('div', { class: 'os-taskbar', 'data-testid': 'taskbar' });
      this.root.appendChild(this.wallEl);
      this.root.appendChild(this.iconsEl);
      this.root.appendChild(this.winLayer);
      this.root.appendChild(this.snapHint);
      this.root.appendChild(this.toastStack);
      this.root.appendChild(this.notifEl);
      this.root.appendChild(this.widgetsEl);
      this.root.appendChild(this.startEl);
      this.root.appendChild(this.taskbar);
      this.container.appendChild(this.root);

      this.root.addEventListener('mousedown', (e) => this.onDesktopDown(e));
      this.root.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const t = e.target;
        if (t === this.root || t === this.wallEl || t === this.iconsEl || t === this.winLayer) this.onContext(e);
      });
      window.addEventListener('mousemove', (e) => this.onMove(e));
      window.addEventListener('mouseup', (e) => this.onUp(e));
      window.addEventListener('keydown', (e) => this.onKey(e), true);
      window.addEventListener('resize', () => this.onResize());
    }

    registerApp(id, def) { this.apps[id] = def; }

    applySettings() {
      const s = this.settings;
      document.documentElement.style.setProperty('--accent', s.accent);
      document.documentElement.style.setProperty('--scale', String(s.scale));
      this.wallEl.style.backgroundImage = 'url("' + this.wallpaperUrl(s.wallpaper) + '")';
      this.renderIcons();
      this.renderTaskbar();
      if (this.onSettingsChanged) this.onSettingsChanged(s);
    }
    wallpaperUrl(name) {
      const list = root.WALLPAPERS || [];
      const w = list.find(x => x.id === name) || list[0];
      return w ? w.url : '';
    }

    // ---------------------------------------------------------- 桌面图标
    renderIcons() {
      this.iconsEl.textContent = '';
      const items = [];
      for (const id of Object.keys(this.apps)) {
        if (this.apps[id].desktop === false) continue;
        items.push({ kind: 'app', id: id, label: this.apps[id].title, icon: this.apps[id].icon });
      }
      const desk = this.k.list('/Desktop');
      for (const f of desk) items.push({ kind: 'file', path: f.path, label: f.name, icon: f.type === 'd' ? 'folder' : this.iconForFile(f.name) });
      for (const it of items) {
        const el = h('div', {
          class: 'os-icon', 'data-testid': 'desktop-icon',
          'data-app-id': it.kind === 'app' ? it.id : undefined,
          'data-file-path': it.kind === 'file' ? it.path : undefined,
          title: it.label
        }, [UI.icon(it.icon, 40), h('div', { class: 'lbl', text: it.label })]);
        el.addEventListener('mousedown', (e) => { e.stopPropagation(); this.selectIcon(el); });
        el.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          if (it.kind === 'app') this.openApp(it.id);
          else this.openFile(it.path);
        });
        this.iconsEl.appendChild(el);
      }
    }
    selectIcon(el) {
      for (const c of this.iconsEl.children) c.classList.remove('sel');
      el.classList.add('sel');
    }
    iconForFile(name) {
      const n = String(name).toLowerCase();
      if (n.endsWith('.sheet')) return 'spreadsheet';
      if (n.endsWith('.scene')) return 'player';
      if (n.endsWith('.k')) return 'editor';
      if (n.endsWith('.png') || n.endsWith('.jpg')) return 'widgets';
      return 'file';
    }

    // ---------------------------------------------------------- 任务栏
    renderTaskbar() {
      this.taskbar.textContent = '';
      const startBtn = h('button', { class: 'start-toggle', 'data-testid': 'start-toggle', title: '开始' }, [UI.icon('systems', 22), '开始']);
      startBtn.addEventListener('click', (e) => { e.stopPropagation(); this.toggleStart(); });
      this.taskbar.appendChild(startBtn);
      const pins = ['files', 'spreadsheet', 'browser', 'editor', 'widgets', 'tasks', 'settings'];
      for (const id of pins) {
        if (!this.apps[id]) continue;
        const b = h('button', { class: 'tb-pin', 'data-testid': 'taskbar-pin', 'data-app-id': id, title: this.apps[id].title }, [UI.icon(this.apps[id].icon, 24)]);
        b.addEventListener('click', (e) => { e.stopPropagation(); this.openApp(id); });
        this.taskbar.appendChild(b);
      }
      const items = h('div', { class: 'tb-items' });
      for (const id of this.z) {
        const w = this.windows.get(id);
        if (!w) continue;
        const b = h('button', {
          class: 'taskbar-item' + (id === this.focus && w.state !== 'min' ? ' active' : ''),
          'data-testid': 'taskbar-item', 'data-window-id': id, 'data-app-id': w.app, title: w.title
        }, [UI.icon(w.icon, 20), h('span', { class: 't', text: w.title })]);
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          if (id === this.focus && w.state !== 'min') this.minimize(id); else this.restore(id);
        });
        items.appendChild(b);
      }
      this.taskbar.appendChild(items);
      const tray = h('div', { class: 'tb-tray' });
      const nb = h('button', { class: 'tray-btn', 'data-testid': 'notifications-toggle', title: '通知中心' }, ['🔔']);
      if (this.notifications.length) nb.appendChild(h('span', { class: 'tray-badge', text: String(this.notifications.length) }));
      nb.addEventListener('click', (e) => { e.stopPropagation(); this.toggleNotifications(); });
      const wb = h('button', { class: 'tray-btn', 'data-testid': 'widgets-toggle', title: '小组件' }, ['❖']);
      wb.addEventListener('click', (e) => { e.stopPropagation(); this.toggleWidgets(); });
      this.clockEl = h('div', { class: 'tray-clock' }, [h('div', { class: 'time', text: '00:00:00' }), h('div', { class: 'date', text: '' })]);
      tray.appendChild(wb); tray.appendChild(nb); tray.appendChild(this.clockEl);
      this.taskbar.appendChild(tray);
      this.updateClock();
    }
    updateClock() {
      if (!this.clockEl) return;
      const t = this.k.time;
      this.clockEl.children[0].textContent = UI.fmtTime(t);
      this.clockEl.children[1].textContent = this.settings.name + ' · 第 ' + this.k.stepCount + ' 步';
    }

    // ---------------------------------------------------------- 开始菜单
    toggleStart(force) {
      this.startOpen = force === undefined ? !this.startOpen : force;
      if (this.startOpen) { this.notifOpen = false; this.widgetsOpen = false; }
      this.renderStart();
      this.renderNotif();
      this.renderWidgets();
    }
    renderStart() {
      this.startEl.className = 'start-menu' + (this.startOpen ? ' open' : '');
      if (!this.startOpen) { this.startEl.textContent = ''; return; }
      this.startEl.textContent = '';
      this.startEl.appendChild(h('h3', { text: '开始 · ' + this.settings.name }));
      const q = h('input', { class: 'start-search', 'data-testid': 'start-search', placeholder: '查找应用…' });
      const list = h('div', { class: 'start-list' });
      const render = (filter) => {
        list.textContent = '';
        for (const id of Object.keys(this.apps)) {
          const a = this.apps[id];
          if (filter && a.title.toLowerCase().indexOf(filter) < 0 && id.indexOf(filter) < 0) continue;
          const b = h('button', { class: 'start-item', 'data-testid': 'launch-' + id, 'data-app-id': id }, [UI.icon(a.icon, 26), a.title]);
          b.addEventListener('click', (e) => { e.stopPropagation(); this.toggleStart(false); this.openApp(id); });
          list.appendChild(b);
        }
      };
      q.addEventListener('input', () => render(q.value.trim().toLowerCase()));
      q.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const f = q.value.trim().toLowerCase();
          for (const id of Object.keys(this.apps)) {
            const a = this.apps[id];
            if (!f || a.title.toLowerCase().indexOf(f) >= 0 || id.indexOf(f) >= 0) { this.toggleStart(false); this.openApp(id); break; }
          }
        }
        e.stopPropagation();
      });
      this.startEl.appendChild(q);
      this.startEl.appendChild(list);
      this.startEl.appendChild(h('div', { class: 'start-foot', text: '系统 outer · 根桌面' }));
      render('');
      setTimeout(() => q.focus(), 30);
    }

    // ---------------------------------------------------------- 通知
    notify(title, text, kind) {
      const n = { title, text, kind: kind || 'info', t: this.k.time };
      this.notifications.push(n);
      if (this.notifications.length > 50) this.notifications.shift();
      if (!this.settings.dnd) {
        const el = h('div', { class: 'toast', 'data-testid': 'toast' }, [h('div', { class: 'tt', text: title }), h('div', { class: 'tx', text: text })]);
        this.toastStack.appendChild(el);
        setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 4500);
      }
      this.renderNotif();
      this.renderTaskbar();
    }
    toggleNotifications(force) {
      this.notifOpen = force === undefined ? !this.notifOpen : force;
      if (this.notifOpen) { this.startOpen = false; this.widgetsOpen = false; }
      this.renderStart(); this.renderNotif(); this.renderWidgets();
    }
    renderNotif() {
      this.notifEl.className = 'notif-center' + (this.notifOpen ? ' open' : '');
      if (!this.notifOpen) { this.notifEl.textContent = ''; return; }
      this.notifEl.textContent = '';
      const head = h('div', { class: 'notif-head' }, [h('b', { text: '通知中心' })]);
      const clear = h('button', { class: 'btn', 'data-testid': 'notifications-clear', text: '清空', onclick: () => { this.notifications = []; this.renderNotif(); this.renderTaskbar(); } });
      const dnd = h('button', { class: 'btn', 'data-testid': 'notifications-dnd', text: this.settings.dnd ? '免打扰：开' : '免打扰：关', onclick: () => { this.settings.dnd = !this.settings.dnd; this.renderNotif(); } });
      head.appendChild(dnd); head.appendChild(clear);
      this.notifEl.appendChild(head);
      if (!this.notifications.length) this.notifEl.appendChild(h('div', { class: 'muted', text: '暂无通知' }));
      for (let i = this.notifications.length - 1; i >= 0; i--) {
        const n = this.notifications[i];
        this.notifEl.appendChild(h('div', { class: 'notif-item', 'data-testid': 'notification-item' }, [h('div', { class: 'tt', text: n.title }), h('div', { class: 'tx', text: n.text })]));
      }
    }
    toggleWidgets(force) {
      this.widgetsOpen = force === undefined ? !this.widgetsOpen : force;
      if (this.widgetsOpen) { this.startOpen = false; this.notifOpen = false; }
      this.renderStart(); this.renderNotif(); this.renderWidgets();
    }
    renderWidgets() {
      this.widgetsEl.className = 'widgets-panel' + (this.widgetsOpen ? ' open' : '');
      if (!this.widgetsOpen) { this.widgetsEl.textContent = ''; return; }
      this.widgetsEl.textContent = '';
      if (root.WidgetsApp) root.WidgetsApp.renderPanel(this, this.widgetsEl);
    }

    // ---------------------------------------------------------- 窗口
    openApp(id, opts) {
      const a = this.apps[id];
      if (!a) return null;
      return a.open(this, opts || {});
    }
    openFile(path) {
      const name = path.slice(path.lastIndexOf('/') + 1);
      const n = name.toLowerCase();
      if (n.endsWith('.sheet')) return this.openApp('spreadsheet', { path });
      if (n.endsWith('.scene')) return this.openApp('player', { path });
      if (n.endsWith('.k') || n.endsWith('.txt') || n.endsWith('.json') || n.endsWith('.snap') || n.endsWith('.md')) return this.openApp('editor', { path });
      return this.openApp('editor', { path });
    }

    createWindow(o) {
      const id = this.nextId++;
      const w = {
        id, app: o.app, title: o.title || '', icon: o.icon || 'file', x: o.x, y: o.y, w: o.w, h: o.h,
        state: 'normal', save: null, el: null, content: null, native: o.native || null, onClose: o.onClose,
        minW: o.minW || 260, minH: o.minH || 160, sys: o.sys || null, proj: o.proj || null, onResize: o.onResize
      };
      const titleEl = h('span', { class: 'win-title', text: w.title, 'data-testid': 'window-titlebar', title: w.title });
      const btn = (tid, label, cls, fn) => {
        const b = h('button', { class: 'win-btn ' + cls, 'data-testid': tid, title: label, text: label === '最小化' ? '–' : (label === '最大化' ? '□' : '×') });
        b.addEventListener('mousedown', (e) => e.stopPropagation());
        b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
        return b;
      };
      const bar = h('div', { class: 'win-titlebar' }, [
        UI.icon(w.icon, 20), titleEl,
        h('div', { class: 'win-btns' }, [
          btn('window-minimize', '最小化', 'min', () => this.minimize(id)),
          btn('window-maximize', '最大化', 'max', () => this.toggleMax(id)),
          btn('window-close', '关闭', 'close', () => this.close(id))
        ])
      ]);
      bar.addEventListener('mousedown', (e) => this.startDrag(e, w, 'move'));
      bar.addEventListener('dblclick', (e) => { e.stopPropagation(); this.toggleMax(id); });
      const content = h('div', { class: 'win-content' });
      const el = h('div', {
        class: 'app-window', 'data-testid': 'app-window', 'data-app-id': w.app, 'data-window-id': id,
        'data-system-id': 'outer', 'data-source-system-id': w.proj ? w.proj.sys : undefined,
        'data-source-window-id': w.proj ? w.proj.wid : undefined, 'data-source-app-id': w.proj ? w.proj.app : undefined
      }, [bar, content,
        h('div', { class: 'win-edge e', onmousedown: (e) => this.startDrag(e, w, 'e') }),
        h('div', { class: 'win-edge s', onmousedown: (e) => this.startDrag(e, w, 's') }),
        h('div', { class: 'win-edge w', onmousedown: (e) => this.startDrag(e, w, 'w') }),
        h('div', { class: 'win-resize', 'data-testid': 'window-resize', onmousedown: (e) => this.startDrag(e, w, 'resize') })
      ]);
      el.addEventListener('mousedown', (e) => { this.focusWindow(id); });
      w.el = el; w.content = content; w.titleEl = titleEl;
      this.windows.set(id, w);
      this.z.push(id);
      this.winLayer.appendChild(el);
      this.placeWindow(w);
      this.focusWindow(id);
      return w;
    }
    placeWindow(w) {
      w.el.style.left = w.x + 'px'; w.el.style.top = w.y + 'px';
      w.el.style.width = w.w + 'px'; w.el.style.height = w.h + 'px';
    }
    focusWindow(id) {
      if (this.focus === id) return;
      const w = this.windows.get(id);
      if (w && w.state === 'min') w.state = 'normal';
      this.focus = id;
      const i = this.z.indexOf(id);
      if (i >= 0) { this.z.splice(i, 1); this.z.push(id); }
      for (const k of this.z) {
        const x = this.windows.get(k);
        if (!x) continue;
        x.el.style.zIndex = String(100 + this.z.indexOf(k));
        x.el.classList.toggle('focused', k === id);
      }
      this.renderTaskbar();
      if (w && w.onFocus) w.onFocus();
    }
    minimize(id) {
      const w = this.windows.get(id);
      if (!w) return;
      w.state = 'min';
      w.el.classList.add('minimized');
      if (this.focus === id) {
        this.focus = 0;
        for (let i = this.z.length - 1; i >= 0; i--) {
          const x = this.windows.get(this.z[i]);
          if (x && x.state !== 'min') { this.focusWindow(x.id); break; }
        }
      }
      this.renderTaskbar();
    }
    restore(id) {
      const w = this.windows.get(id);
      if (!w) return;
      w.state = 'normal';
      w.el.classList.remove('minimized');
      this.focusWindow(id);
      this.renderTaskbar();
    }
    toggleMax(id) {
      const w = this.windows.get(id);
      if (!w) return;
      if (w.state === 'max') {
        if (w.save) { w.x = w.save.x; w.y = w.save.y; w.w = w.save.w; w.h = w.save.h; }
        w.state = 'normal';
      } else {
        w.save = { x: w.x, y: w.y, w: w.w, h: w.h };
        w.x = 0; w.y = 0; w.w = window.innerWidth; w.h = window.innerHeight - TB;
        w.state = 'max';
      }
      this.placeWindow(w);
      this.notifyResize(w);
    }
    snap(id, side) {
      const w = this.windows.get(id);
      if (!w) return;
      w.save = { x: w.x, y: w.y, w: w.w, h: w.h };
      const W = window.innerWidth, H = window.innerHeight - TB;
      if (side === 'left') { w.x = 0; w.y = 0; w.w = Math.floor(W / 2); w.h = H; }
      else if (side === 'right') { w.x = Math.floor(W / 2); w.y = 0; w.w = W - Math.floor(W / 2); w.h = H; }
      else if (side === 'max') { w.x = 0; w.y = 0; w.w = W; w.h = H; }
      w.state = 'normal';
      this.placeWindow(w);
      this.notifyResize(w);
    }
    notifyResize(w) {
      const cw = w.el.clientWidth, ch = w.el.clientHeight - TH;
      if (w.sys) this.k.handleSyscall ? this.host.resizeSystem(w.sys, cw, ch) : 0;
      if (w.proj) this.requestFrame(w);
      if (w.onResize) w.onResize(cw, ch);
    }
    close(id, force) {
      const w = this.windows.get(id);
      if (!w) return;
      if (w.sys && !force) {
        UI.dialog({
          title: '关闭系统窗口', text: '要停止 ' + w.sys + ' 及其全部后代系统吗？已保存的快照仍可重新打开。',
          buttons: [{ label: '取消', value: 'cancel' }, { label: '停止整个子树', value: 'ok', danger: true }]
        }).then((v) => { if (v === 'ok') { this.close(id, true); this.k.systemCtl(w.sys, 'shutdown', null); } });
        return;
      }
      if (w.onClose && !force) { let r; try { r = w.onClose(); } catch (e) { r = true; } if (r === false) return; }
      if (w.native) { const p = this.k.procs.get(w.native.pid); if (p && p.state !== 'ended') this.k.finish(p, 'ended', null); }
      if (w.proj) this.k.deliver ? this.sendBus(w.proj.sys, { kind: 'proj_close', target: { sys: 'outer', wid: id }, srcwid: w.proj.wid }) : 0;
      if (w.el.parentNode) w.el.parentNode.removeChild(w.el);
      this.windows.delete(id);
      const i = this.z.indexOf(id);
      if (i >= 0) this.z.splice(i, 1);
      if (this.focus === id) {
        this.focus = 0;
        for (let j = this.z.length - 1; j >= 0; j--) {
          const x = this.windows.get(this.z[j]);
          if (x && x.state !== 'min') { this.focusWindow(x.id); break; }
        }
      }
      this.renderTaskbar();
    }
    setTitle(id, t) { const w = this.windows.get(id); if (w) { w.title = t; w.titleEl.textContent = t; this.renderTaskbar(); } }

    // ---------------------------------------------------------- 拖动与缩放
    startDrag(e, w, kind) {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      this.focusWindow(w.id);
      if (w.state === 'max' && kind === 'move') {
        const ratio = (e.clientX - w.x) / w.w;
        w.state = 'normal';
        if (w.save) { w.w = w.save.w; w.h = w.save.h; }
        w.x = Math.round(e.clientX - w.w * ratio); w.y = Math.max(0, e.clientY - 16);
        this.placeWindow(w);
      }
      this.drag = { w, kind, sx: e.clientX, sy: e.clientY, ox: w.x, oy: w.y, ow: w.w, oh: w.h };
    }
    onMove(e) {
      const d = this.drag;
      if (!d) return;
      const w = d.w;
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
      if (d.kind === 'move') {
        w.x = d.ox + dx; w.y = d.oy + dy;
        if (w.y < 0) w.y = 0;
        this.placeWindow(w);
        // 贴靠预览
        const W = window.innerWidth, H = window.innerHeight - TB;
        let hint = null;
        if (e.clientX <= 8) hint = { x: 0, y: 0, w: W / 2, h: H };
        else if (e.clientX >= W - 8) hint = { x: W / 2, y: 0, w: W / 2, h: H };
        else if (e.clientY <= 6) hint = { x: 0, y: 0, w: W, h: H };
        if (hint) {
          this.snapHint.style.display = 'block';
          this.snapHint.style.left = hint.x + 'px'; this.snapHint.style.top = hint.y + 'px';
          this.snapHint.style.width = hint.w + 'px'; this.snapHint.style.height = hint.h + 'px';
        } else this.snapHint.style.display = 'none';
      } else {
        if (d.kind === 'resize' || d.kind === 'e') w.w = Math.max(w.minW, d.ow + dx);
        if (d.kind === 'resize' || d.kind === 's') w.h = Math.max(w.minH, d.oh + dy);
        if (d.kind === 'w') { const nw = Math.max(w.minW, d.ow - dx); w.x = d.ox + (d.ow - nw); w.w = nw; }
        this.placeWindow(w);
        this.notifyResize(w);
      }
    }
    onUp(e) {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      this.snapHint.style.display = 'none';
      if (d.kind === 'move') {
        const W = window.innerWidth;
        if (e.clientX <= 8) this.snap(d.w.id, 'left');
        else if (e.clientX >= W - 8) this.snap(d.w.id, 'right');
        else if (e.clientY <= 6) this.snap(d.w.id, 'max');
      }
      this.notifyResize(d.w);
    }
    onResize() {
      for (const w of this.windows.values()) {
        if (w.state === 'max') { w.w = window.innerWidth; w.h = window.innerHeight - TB; this.placeWindow(w); this.notifyResize(w); }
      }
    }

    // ---------------------------------------------------------- 输入
    onDesktopDown(e) {
      if (e.target === this.root || e.target === this.wallEl || e.target === this.iconsEl || e.target === this.winLayer) {
        this.toggleStart(false);
        this.toggleNotifications(false);
        this.toggleWidgets(false);
        for (const c of this.iconsEl.children) c.classList.remove('sel');
      }
    }
    onContext(e) {
      e.preventDefault();
      const items = [
        { label: '打开文件管理器', action: () => this.openApp('files') },
        { label: '新建子系统', action: () => this.openApp('systems') },
        { label: '打开电子表格', action: () => this.openApp('spreadsheet') },
        { sep: true },
        { label: '刷新桌面', action: () => { this.renderIcons(); this.notify('桌面已刷新', '图标与文件列表已更新'); } },
        { label: '个性化设置', action: () => this.openApp('settings') }
      ];
      UI.contextMenu(e.clientX, e.clientY, items, this.root);
    }
    onKey(e) {
      if (e.key === 'Escape') {
        UI.closeMenu();
        if (this.startOpen || this.notifOpen || this.widgetsOpen) {
          this.toggleStart(false); this.toggleNotifications(false); this.toggleWidgets(false);
          e.preventDefault();
          return;
        }
      }
      // 焦点在子系统或投送窗口时，按键只交给它们
      const w = this.windows.get(this.focus);
      if (w && (w.sys || w.proj) && w.state !== 'min') {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        const ev = { type: 'key', action: e.type === 'keydown' ? 'down' : 'up', key: e.key, code: e.code, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey };
        if (w.sys) this.host.inputSystem(w.sys, ev);
        else this.sendBus(w.proj.sys, { kind: 'proj_input', target: { sys: 'outer', wid: w.id }, srcwid: w.proj.wid, ev });
        e.preventDefault();
        e.stopPropagation();
      }
    }

    // ---------------------------------------------------------- 子系统窗口
    openSystemWindow(sid, title) {
      const w = this.createWindow({ app: 'system', title: title || sid, icon: 'systems', w: 920, h: 580, sys: sid, minW: 380, minH: 240 });
      const canvas = document.createElement('canvas');
      const overlay = h('div', { class: 'a11y-overlay' });
      const box = h('div', { class: 'sys-screen' }, [canvas, overlay]);
      w.content.appendChild(box);
      const m = VM.Host.machines.get(sid);
      if (m) {
        D.bindScreen(m, canvas);
        m.screen.overlay = overlay;
      }
      w.canvas = canvas; w.overlay = overlay;
      this.routeInput(w, box);
      const fit = () => {
        const cw = w.el.clientWidth || (w.w - 2), ch = (w.el.clientHeight || w.h) - TH;
        this.host.resizeSystem(sid, Math.max(120, cw), Math.max(90, ch));
      };
      setTimeout(fit, 30);
      return w;
    }
    routeInput(w, box) {
      const toEv = (e, action) => {
        const r = box.getBoundingClientRect();
        return {
          type: 'mouse', action, x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top),
          button: e.button, dx: e.deltaX || 0, dy: e.deltaY || 0, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey
        };
      };
      box.addEventListener('mousedown', (e) => { this.focusWindow(w.id); this.sendInput(w, toEv(e, 'down')); e.preventDefault(); });
      box.addEventListener('mouseup', (e) => { this.sendInput(w, toEv(e, 'up')); });
      box.addEventListener('mousemove', (e) => { this.sendInput(w, toEv(e, 'move')); });
      box.addEventListener('wheel', (e) => { this.sendInput(w, toEv(e, 'wheel')); e.preventDefault(); }, { passive: false });
      box.addEventListener('contextmenu', (e) => e.preventDefault());
      box.addEventListener('dblclick', (e) => { this.sendInput(w, toEv(e, 'dblclick')); });
    }
    sendInput(w, ev) {
      if (w.sys) { this.host.inputSystem(w.sys, ev); return; }
      if (w.proj) this.sendBus(w.proj.sys, { kind: 'proj_input', app: w.proj.app, target: { sys: 'outer', wid: w.id }, srcwid: w.proj.wid, ev });
    }
    sendBus(target, payload) {
      VM.devCall(this.k.m, null, 'dev_bus_send', ['outer', target, O([['from', 'outer'], ['data', payload]])]);
    }

    // ---------------------------------------------------------- 投送窗口（目标侧）
    openProjection(body) {
      const src = body.src;
      for (const id of this.z) {
        const x = this.windows.get(id);
        if (x && x.proj && x.proj.sys === src.sys && x.proj.wid === src.wid) { this.focusWindow(id); this.requestFrame(x); return; }
      }
      const w = this.createWindow({
        app: 'projection', title: '投送 · ' + body.title, icon: body.icon || 'projection',
        w: body.w || 640, h: body.h || 420, proj: { sys: src.sys, wid: src.wid, app: src.app }, minW: 260, minH: 180
      });
      const canvas = document.createElement('canvas');
      const overlay = h('div', { class: 'a11y-overlay' });
      const box = h('div', { class: 'sys-screen' }, [canvas, overlay, h('div', { class: 'proj-badge', text: '投送自 ' + src.sys + ' · ' + src.app })]);
      w.content.appendChild(box);
      w.canvas = canvas; w.overlay = overlay;
      w.sid = VM.devCall(this.k.m, null, 'dev_surface_create', ['outer', Math.max(8, body.w - 2), Math.max(8, body.h - TH - 1)]);
      D.bindSurface(this.k.m, w.sid, canvas);
      this.k.m.surfaces.get(w.sid).overlay = overlay;
      this.routeInput(w, box);
      this.requestFrame(w);
      return w;
    }
    requestFrame(w) {
      if (!w.proj) return;
      const cw = w.el.clientWidth, ch = w.el.clientHeight - TH;
      if (w.sid) {
        VM.devCall(this.k.m, null, 'dev_surface_resize', ['outer', w.sid, Math.max(8, cw), Math.max(8, ch)]);
      }
      this.sendBus(w.proj.sys, { kind: 'proj_req', app: w.proj.app, srcwid: w.proj.wid, target: { sys: 'outer', wid: w.id }, w: cw, h: ch });
    }
    applyFrame(body) {
      const t = body.target;
      let w = t && t.wid ? this.windows.get(t.wid) : null;
      if (!w && body.src) {
        for (const id of this.z) {
          const x = this.windows.get(id);
          if (x && x.proj && x.proj.sys === body.src.sys) { w = x; break; }
        }
      }
      if (!w || !w.proj) return;
      const d = body.data;
      if (!d) return;
      const cw = Math.max(8, w.el.clientWidth), ch = Math.max(8, w.el.clientHeight - TH);
      if (!w.sid) return;
      if (d.get && d.get('ops')) {
        VM.devCall(this.k.m, null, 'dev_surface_resize', ['outer', w.sid, cw, ch]);
        VM.devCall(this.k.m, null, 'dev_surface_set', ['outer', w.sid, d.get('ops')]);
      }
      if (d.get && d.get('scene')) {
        VM.devCall(this.k.m, null, 'dev_surface_3d', ['outer', w.sid, d.get('scene'), d.get('state')]);
      }
    }
    closeProjectionFrom(srcsys, srcwid) {
      for (const id of this.z.slice()) {
        const x = this.windows.get(id);
        if (x && x.proj && x.proj.sys === srcsys && x.proj.wid === srcwid) {
          this.close(id, true);
          this.notify('投送已结束', '源窗口 ' + srcsys + ' / ' + srcwid + ' 已关闭');
        }
      }
    }
  }

  root.RootWM = RootWM;
})(typeof window !== 'undefined' ? window : globalThis);
