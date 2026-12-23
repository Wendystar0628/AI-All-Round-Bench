// 根桌面外壳：壁纸与图标、任务栏、开始菜单、通知中心、小组件面板。
import { h, icon, button, clockText, dateText } from './dom.js';
import { APPS, APP_ORDER } from '../apps/index.js';
import { WALLPAPERS } from './wallpapers.js';
import { mountWidgets, createWidgetStore } from '../apps/widgets.js';
import { fileActions } from '../apps/fileops.js';

const PINNED = ['files', 'spreadsheet', 'browser', 'editor', 'tasks'];
const DESKTOP_APPS = ['files', 'spreadsheet', 'browser', 'editor', 'widgets', 'tasks', 'settings', 'help'];

export class Shell {
  constructor(os, root) {
    this.os = os;
    this.root = root;
    this.selected = new Set();
    os.widgets = createWidgetStore(os);
    this.build();
    os.bus.on('windows', () => this.renderTaskbar());
    os.bus.on('fs', (p) => { if (p.startsWith('/Desktop') || p === '/') this.queueIcons(); });
    os.bus.on('settings', () => { this.applyWallpaper(); this.renderTaskbar(); });
    os.bus.on('notify', (n) => this.toast(n));
    document.addEventListener('copy', () => {
      const t = String(window.getSelection() || '');
      const a = document.activeElement;
      const s = t || (a && 'selectionStart' in a ? a.value.slice(a.selectionStart, a.selectionEnd) : '');
      if (s) os.services.clipboardSet(s, '文本');
    });
  }

  build() {
    this.wall = h('div', { class: 'wallpaper' });
    this.icons = h('div', { class: 'desk-icons', 'data-testid': 'os-desktop', 'data-system-id': 'outer' });
    this.levelTag = h('div', { class: 'level-tag' });
    this.root.append(this.wall, this.icons, this.levelTag);
    this.taskbar = document.getElementById('taskbar');
    this.overlay = document.getElementById('overlay');
    this.startBtn = h('button', { class: 'start-btn', type: 'button', 'data-testid': 'start-toggle', 'data-system-id': 'outer', onclick: () => this.toggleStart() });
    this.pins = h('div', { class: 'pins' });
    this.tasks = h('div', { class: 'task-items' });
    this.clock = h('button', { class: 'tray-clock', type: 'button', title: '时钟与日历', onclick: () => this.toggleWidgets() });
    this.badge = h('span', { class: 'badge', hidden: '' });
    this.widgetsBtn = button('', { testid: 'widgets-toggle', icon: 'widgets', title: '小组件', class: 'tray-btn', onclick: () => this.toggleWidgets() });
    this.notesBtn = button('', { testid: 'notifications-toggle', icon: 'bell', title: '通知', class: 'tray-btn', onclick: () => this.toggleNotes() });
    this.notesBtn.append(this.badge);
    this.taskbar.append(this.startBtn, this.pins, this.tasks, h('div', { class: 'tray' }, this.widgetsBtn, this.notesBtn, this.clock));
    this.toasts = h('div', { class: 'toasts' });
    this.overlay.append(this.toasts);
    this.bindDesktop();
    this.applyWallpaper();
    this.renderIcons();
    this.renderTaskbar();
    this.tick();
  }

  reset() {
    this.closeStart();
    this.closeNotes();
    this.closeWidgets();
    this.toasts.textContent = '';
    this.selected.clear();
    this.os.widgets.reset();
    this.applyWallpaper();
    this.renderIcons();
    this.renderTaskbar();
  }

  applyWallpaper() {
    const w = WALLPAPERS[this.os.settings.wallpaper] || WALLPAPERS.dawn;
    this.wall.style.backgroundImage = 'url("' + w.url + '")';
    this.wall.setAttribute('data-value', this.os.settings.wallpaper);
    this.levelTag.textContent = this.os.settings.name + '  ·  第 1 层桌面';
  }

  // ———————————————— 桌面图标 ————————————————
  queueIcons() {
    if (this.iconsQueued) return;
    this.iconsQueued = true;
    setTimeout(() => { this.iconsQueued = false; this.renderIcons(); }, 0);
  }

  iconItems() {
    const items = DESKTOP_APPS.map((id) => ({ key: 'app:' + id, app: id, label: APPS[id].name, icon: APPS[id].icon }));
    for (const e of this.os.fs.list('/Desktop') || []) {
      items.push({ key: 'file:' + e.path, path: e.path, label: e.name, dir: e.dir, icon: fileActions.iconFor(e.path, e.dir) });
    }
    return items;
  }

  renderIcons() {
    this.icons.textContent = '';
    for (const it of this.iconItems()) {
      const el = h('button', {
        type: 'button', class: 'desk-icon' + (it.app ? ' app' : ' file') + (this.selected.has(it.key) ? ' selected' : ''),
        'data-testid': 'desktop-icon', 'data-system-id': 'outer', 'data-app-id': it.app || null, 'data-file-path': it.path || null,
        'aria-selected': this.selected.has(it.key) ? 'true' : 'false',
      }, h('span', { class: 'tile' }, icon(it.icon, 26)), h('span', { class: 'label', text: it.label }));
      el.addEventListener('pointerdown', (e) => {
        if (e.button === 0) {
          if (e.ctrlKey) this.selected.has(it.key) ? this.selected.delete(it.key) : this.selected.add(it.key);
          else if (!this.selected.has(it.key)) { this.selected.clear(); this.selected.add(it.key); }
          this.markSelected();
          if (it.path) this.beginFileDrag(e, it);
        }
        this.os.wm.focusDesktop();
        e.stopPropagation();
      });
      el.addEventListener('dblclick', () => this.openItem(it));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); this.openItem(it); }
        if (e.key === 'Delete' && it.path) fileActions.trash(this.os, this.selectedPaths());
      });
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.selected.has(it.key)) { this.selected.clear(); this.selected.add(it.key); this.markSelected(); }
        this.iconMenu(e, it);
      });
      el.__key = it.key;
      this.icons.append(el);
    }
  }

  markSelected() {
    for (const el of this.icons.children) {
      const on = this.selected.has(el.__key);
      el.classList.toggle('selected', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  selectedPaths() {
    return [...this.selected].filter((k) => k.startsWith('file:')).map((k) => k.slice(5));
  }

  beginFileDrag(e, it) {
    const start = { x: e.clientX, y: e.clientY };
    const move = (ev) => {
      if (Math.abs(ev.clientX - start.x) + Math.abs(ev.clientY - start.y) < 8) return;
      done();
      const paths = this.selectedPaths().length ? this.selectedPaths() : [it.path];
      const files = fileActions.collect(this.os.fs, paths);
      this.os.input.startFileDrag(files, this.os.settings.name);
    };
    const done = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', done); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', done);
  }

  openItem(it) {
    if (it.app) this.os.wm.launch(it.app);
    else fileActions.open(this.os, it.path);
  }

  iconMenu(e, it) {
    const items = [{ label: '打开', icon: 'open', action: () => this.openItem(it) }];
    if (it.path) {
      items.push(
        { label: '复制', icon: 'file', action: () => fileActions.copy(this.os, this.selectedPaths()) },
        { label: '重命名', icon: 'text', action: () => fileActions.rename(this.os, null, it.path) },
        { label: '保存到本机', icon: 'save', action: () => fileActions.exportFile(this.os, it.path) },
        { sep: true },
        { label: '移到回收站', icon: 'trash', action: () => fileActions.trash(this.os, this.selectedPaths()) });
    }
    this.os.wm.menu(e.clientX, e.clientY, items);
  }

  bindDesktop() {
    const desk = this.icons;
    desk.addEventListener('pointerdown', (e) => {
      if (e.target !== desk) return;
      this.selected.clear();
      this.markSelected();
      this.os.wm.focusDesktop();
    });
    desk.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (e.target !== desk) return;
      this.os.wm.menu(e.clientX, e.clientY, [
        { label: '新建文本文件', icon: 'plus', action: () => fileActions.create(this.os, null, '/Desktop', false) },
        { label: '新建文件夹', icon: 'folder', action: () => fileActions.create(this.os, null, '/Desktop', true) },
        { label: '粘贴', icon: 'file', disabled: !fileActions.canPaste(), action: () => fileActions.paste(this.os, null, '/Desktop') },
        { sep: true },
        { label: '打开桌面文件夹', icon: 'files', action: () => this.os.wm.launch('files', { path: '/Desktop' }) },
        { label: '新建子系统', icon: 'systems', testid: 'system-new', action: () => this.newSystem() },
        { label: '个性化设置', icon: 'settings', action: () => this.os.wm.launch('settings') },
        { label: '操作说明', icon: 'help', action: () => this.os.wm.launch('help') },
      ]);
    });
    desk.__drop = {
      over: () => this.os.settings.name + ' · /Desktop',
      drop: (files) => fileActions.receive(this.os, null, '/Desktop', files),
    };
  }

  newSystem() {
    const r = this.os.kernel.createChild();
    if (r.err) this.os.notify('无法创建子系统', r.err, 'error');
    else this.os.notify('正在启动子系统', r.name, 'info');
  }

  // ———————————————— 任务栏 ————————————————
  renderTaskbar() {
    const os = this.os;
    this.startBtn.replaceChildren(icon('logo', 18), h('span', { text: os.settings.name }));
    this.startBtn.setAttribute('aria-label', '开始菜单');
    if (!this.pins.children.length) {
      for (const id of PINNED) {
        this.pins.append(button('', { icon: APPS[id].icon, title: APPS[id].name, class: 'pin', iconSize: 19, testid: 'taskbar-pin', attrs: { 'data-app-id': id }, onclick: () => os.wm.launch(id) }));
      }
    }
    const wins = [...os.wm.wins.values()].sort((a, b) => a.num - b.num);
    const keep = new Set(wins.map((w) => w.id));
    for (const el of [...this.tasks.children]) if (!keep.has(el.getAttribute('data-window-id'))) el.remove();
    for (const w of wins) {
      let el = this.tasks.querySelector('[data-window-id="' + w.id + '"]');
      if (!el) {
        el = h('button', { type: 'button', class: 'task-item', 'data-testid': 'taskbar-item', 'data-window-id': w.id, 'data-app-id': w.appId, 'data-system-id': 'outer' },
          h('span', { class: 'task-icon' }, icon(w.icon, 16)), h('span', { class: 'task-title' }));
        el.addEventListener('click', () => {
          const cur = os.wm.wins.get(w.id);
          if (!cur) return;
          if (cur.state === 'min') os.wm.restore(cur);
          else if (os.wm.focused === cur) os.wm.minimize(cur);
          else os.wm.focus(cur);
        });
        el.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          const cur = os.wm.wins.get(w.id);
          if (!cur) return;
          os.wm.menu(e.clientX, e.clientY, [
            { label: cur.state === 'min' ? '恢复' : '最小化', icon: 'min', action: () => (cur.state === 'min' ? os.wm.restore(cur) : os.wm.minimize(cur)) },
            { label: '关闭窗口', icon: 'close', action: () => os.wm.close(cur) },
          ]);
        });
        this.tasks.append(el);
      }
      el.title = w.title;
      el.lastChild.textContent = w.title + (w.dirty ? ' •' : '');
      el.classList.toggle('active', os.wm.focused === w && w.state !== 'min');
      el.classList.toggle('min', w.state === 'min');
      el.setAttribute('aria-pressed', os.wm.focused === w ? 'true' : 'false');
    }
  }

  tick() {
    const now = this.os.kernel.now;
    const sec = Math.floor(now / 1000);
    if (sec !== this.lastSec) {
      this.lastSec = sec;
      this.clock.replaceChildren(h('b', { text: clockText(now) }), h('span', { text: dateText(now) }));
    }
    this.os.widgets.tick();
    const unread = this.os.unread;
    if (this.lastUnread !== unread) {
      this.lastUnread = unread;
      this.badge.hidden = unread === 0;
      this.badge.textContent = String(Math.min(99, unread));
    }
  }

  // ———————————————— 开始菜单 ————————————————
  toggleStart() {
    if (this.startEl) return this.closeStart();
    this.closeNotes();
    this.closeWidgets();
    const os = this.os;
    const list = h('div', { class: 'start-list' });
    const fill = (q) => {
      list.textContent = '';
      for (const id of APP_ORDER) {
        const a = APPS[id];
        if (q && !(a.name + id).toLowerCase().includes(q.toLowerCase())) continue;
        list.append(h('button', {
          type: 'button', class: 'start-app', 'data-testid': 'launch-' + id, 'data-app-id': id,
          onclick: () => { this.closeStart(); os.wm.launch(id); },
        }, h('span', { class: 'tile' }, icon(a.icon, 20)), h('span', { class: 'name', text: a.name }), h('span', { class: 'desc', text: a.desc })));
      }
    };
    const search = h('input', { class: 'field start-search', placeholder: '搜索应用', 'aria-label': '搜索应用' });
    search.addEventListener('input', () => fill(search.value.trim()));
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') list.firstElementChild?.click();
      if (e.key === 'Escape') this.closeStart();
    });
    fill('');
    this.startEl = h('div', { class: 'start-menu panel', 'data-testid': 'start-menu', 'data-system-id': 'outer' },
      h('div', { class: 'start-head' }, icon('logo', 28), h('div', {}, h('b', { text: os.settings.name }), h('span', { text: '根系统 · 第 1 层' }))),
      search, list,
      button('新建子系统', { primary: true, icon: 'plus', testid: 'system-new', class: 'start-new', onclick: () => { this.closeStart(); this.newSystem(); } }));
    this.overlay.append(this.startEl);
    this.startBtn.classList.add('open');
    this.outside(this.startEl, this.startBtn, () => this.closeStart(), 'startOut');
    search.focus();
  }

  outside(panel, trigger, close, key) {
    const down = (e) => { if (!panel.contains(e.target) && !trigger.contains(e.target) && !e.target.closest?.('.menu,.dialog-back')) close(); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', esc, true);
    this[key] = () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', esc, true); };
  }

  closeStart() {
    this.startOut?.();
    this.startOut = null;
    this.startEl?.remove();
    this.startEl = null;
    this.startBtn?.classList.remove('open');
  }

  // ———————————————— 通知中心 ————————————————
  toggleNotes() {
    if (this.notesEl) return this.closeNotes();
    this.closeStart();
    this.closeWidgets();
    const os = this.os;
    this.notesList = h('div', { class: 'notes-list', 'data-testid': 'widget-notifications' });
    const dnd = h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: os.dnd, onchange: (e) => { os.dnd = e.target.checked; os.bus.emit('dnd'); } }), h('span', { text: '勿扰' }));
    this.notesEl = h('div', { class: 'notes-panel panel', 'data-testid': 'notifications-panel' },
      h('div', { class: 'panel-head' }, h('b', { text: '通知中心' }), h('span', { class: 'spacer' }), dnd,
        button('清空', { testid: 'notifications-clear', onclick: () => { os.notifications.length = 0; this.fillNotes(); } })),
      this.notesList);
    this.overlay.append(this.notesEl);
    this.fillNotes();
    os.unread = 0;
    this.outside(this.notesEl, this.notesBtn, () => this.closeNotes(), 'notesOut');
  }

  fillNotes() {
    const list = this.notesList;
    list.textContent = '';
    if (!this.os.notifications.length) list.append(h('div', { class: 'empty', text: '没有通知' }));
    for (const n of this.os.notifications) {
      list.append(h('div', { class: 'note ' + n.level }, h('div', { class: 'note-head' }, h('b', { text: n.title }), h('time', { text: clockText(n.at) })), h('p', { text: n.text })));
    }
  }

  closeNotes() {
    this.notesOut?.();
    this.notesOut = null;
    this.notesEl?.remove();
    this.notesEl = null;
  }

  toast(n) {
    if (this.notesEl) { this.fillNotes(); this.os.unread = 0; return; }
    if (this.os.dnd) return;
    const el = h('div', { class: 'toast ' + n.level, 'data-testid': 'toast', onclick: () => el.remove() }, h('b', { text: n.title }), h('span', { text: n.text }));
    this.toasts.append(el);
    while (this.toasts.children.length > 3) this.toasts.firstChild.remove();
    setTimeout(() => el.remove(), 4500);
  }

  // ———————————————— 小组件面板 ————————————————
  toggleWidgets() {
    if (this.widgetsEl) return this.closeWidgets();
    this.closeStart();
    this.closeNotes();
    const body = h('div', { class: 'widgets-body' });
    this.widgetsEl = h('div', { class: 'widgets-panel panel', 'data-testid': 'widgets-panel' },
      h('div', { class: 'panel-head' }, h('b', { text: '小组件' }), h('span', { class: 'spacer' }),
        button('在窗口中打开', { onclick: () => { this.closeWidgets(); this.os.wm.launch('widgets'); } }),
        button('', { icon: 'close', title: '收起', onclick: () => this.closeWidgets() })),
      body);
    this.overlay.append(this.widgetsEl);
    this.widgetsUnmount = mountWidgets(this.os, body);
    this.outside(this.widgetsEl, this.widgetsBtn, () => { if (!this.clockHit) this.closeWidgets(); }, 'widgetsOut');
  }

  closeWidgets() {
    this.widgetsOut?.();
    this.widgetsOut = null;
    this.widgetsUnmount?.();
    this.widgetsUnmount = null;
    this.widgetsEl?.remove();
    this.widgetsEl = null;
  }
}
