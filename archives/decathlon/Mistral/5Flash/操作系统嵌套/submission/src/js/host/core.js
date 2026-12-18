/* Nested OS — 根系统核心：文件系统 / 窗口管理器 / 桌面 / 任务栏 / 开始菜单 /通知 / 剪贴板 / 图标 */
(function () {
'use strict';

const Host = window.Host = window.Host || {};

// ================= 图标库（全部自绘 SVG） =================
const Icons = Host.Icons = {
  _cache: {},
  svg(inner, viewBox) {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox || '0 0 48 48'}">${inner}</svg>`);
  },
  get(name, color) {
    const key = name + '|' + (color || '');
    if (this._cache[key]) return this._cache[key];
    const c = color || '#4fc3f7';
    const c2 = '#e8edf5';
    let inner = '';
    switch (name) {
      case 'files': inner = `<path d="M6 12a4 4 0 0 1 4-4h10l4 5h14a4 4 0 0 1 4 4v19a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="${c}" opacity="0.9"/><path d="M6 20h36v16a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="#000" opacity="0.18"/>`; break;
      case 'spreadsheet': inner = `<rect x="6" y="8" width="36" height="32" rx="4" fill="${c}"/><path d="M6 18h36M6 28h36M18 8v32M30 8v32" stroke="#0d1117" stroke-width="2.5"/><rect x="6" y="8" width="36" height="32" rx="4" fill="none" stroke="#0d1117" stroke-width="2"/>`; break;
      case 'widgets': inner = `<circle cx="24" cy="24" r="17" fill="none" stroke="${c}" stroke-width="4"/><path d="M24 13v11l8 5" stroke="${c2}" stroke-width="4" fill="none" stroke-linecap="round"/>`; break;
      case 'editor': inner = `<rect x="9" y="6" width="30" height="36" rx="4" fill="${c}"/><path d="M15 16h18M15 23h18M15 30h12" stroke="#0d1117" stroke-width="3" stroke-linecap="round"/>`; break;
      case 'browser': inner = `<circle cx="24" cy="24" r="18" fill="none" stroke="${c}" stroke-width="4"/><ellipse cx="24" cy="24" rx="8" ry="18" fill="none" stroke="${c}" stroke-width="3"/><path d="M6 24h36M9 14h30M9 34h30" stroke="${c}" stroke-width="3"/>`; break;
      case 'tasks': inner = `<rect x="6" y="30" width="8" height="12" rx="2" fill="${c}"/><rect x="20" y="20" width="8" height="22" rx="2" fill="${c}" opacity="0.75"/><rect x="34" y="10" width="8" height="32" rx="2" fill="${c}" opacity="0.5"/>`; break;
      case 'settings': inner = `<circle cx="24" cy="24" r="7" fill="${c}"/><path d="M24 4v6M24 38v6M4 24h6M38 24h6M10 10l4 4M34 34l4 4M38 10l-4 4M14 34l-4 4" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`; break;
      case 'player': inner = `<rect x="5" y="8" width="38" height="32" rx="5" fill="${c}"/><path d="M20 17l12 7-12 7z" fill="#0d1117"/>`; break;
      case 'charts': inner = `<path d="M8 40V8M8 40h32" stroke="${c2}" stroke-width="3" stroke-linecap="round"/><rect x="14" y="24" width="6" height="12" fill="${c}"/><rect x="24" y="16" width="6" height="20" fill="${c}" opacity="0.8"/><rect x="34" y="28" width="6" height="8" fill="${c}" opacity="0.6"/>`; break;
      case 'system': inner = `<rect x="5" y="7" width="38" height="26" rx="4" fill="none" stroke="${c}" stroke-width="3.5"/><rect x="12" y="14" width="24" height="16" rx="3" fill="${c}" opacity="0.85"/><rect x="17" y="19" width="14" height="9" rx="2" fill="#0d1117"/>`; break;
      case 'help': inner = `<circle cx="24" cy="24" r="18" fill="${c}"/><path d="M18 18a6 6 0 1 1 8 5.6c-1.6.8-2 1.8-2 3.4" stroke="#0d1117" stroke-width="3.5" fill="none" stroke-linecap="round"/><circle cx="24" cy="33" r="2.4" fill="#0d1117"/>`; break;
      case 'console': inner = `<rect x="5" y="8" width="38" height="32" rx="5" fill="#1a2230" stroke="${c}" stroke-width="2.5"/><path d="M12 18l7 6-7 6M22 32h12" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`; break;
      case 'projection': inner = `<rect x="6" y="10" width="24" height="18" rx="3" fill="none" stroke="${c}" stroke-width="3"/><path d="M30 22l12-8v20l-12-8z" fill="${c}"/>`; break;
      case 'folder': inner = `<path d="M6 12a4 4 0 0 1 4-4h10l4 5h14a4 4 0 0 1 4 4v19a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="#e8b04a"/>`; break;
      case 'file-text': inner = `<rect x="10" y="5" width="28" height="38" rx="4" fill="#9aa8bd"/><path d="M16 15h16M16 22h16M16 29h10" stroke="#0d1117" stroke-width="3" stroke-linecap="round"/>`; break;
      case 'file-sheet': inner = `<rect x="10" y="5" width="28" height="38" rx="4" fill="#5ac98a"/><path d="M10 16h28M10 26h28M10 36h28M20 5v38M30 5v38" stroke="#0d1117" stroke-width="2"/>`; break;
      case 'file-code': inner = `<rect x="10" y="5" width="28" height="38" rx="4" fill="#c792ea"/><path d="M18 18l-5 6 5 6M30 18l5 6-5 6" stroke="#0d1117" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`; break;
      case 'file-scene': inner = `<rect x="10" y="5" width="28" height="38" rx="4" fill="#e07a5f"/><path d="M24 12l9 16H15z" fill="#0d1117"/><circle cx="24" cy="34" r="3" fill="#0d1117"/>`; break;
      case 'recycle': inner = `<path d="M14 14h20l-2 26H16z" fill="none" stroke="${c}" stroke-width="3.5" stroke-linejoin="round"/><path d="M10 14h28M20 14V9h8v5M21 20v14M27 20v14" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`; break;
      case 'note': inner = `<rect x="8" y="8" width="32" height="32" rx="4" fill="#e8d44a"/><path d="M14 18h20M14 25h20M14 32h12" stroke="#6b5d12" stroke-width="3" stroke-linecap="round"/>`; break;
      case 'clock': inner = `<circle cx="24" cy="24" r="17" fill="none" stroke="${c}" stroke-width="4"/><path d="M24 13v11l8 5" stroke="${c2}" stroke-width="4" fill="none" stroke-linecap="round"/>`; break;
      case 'heli': inner = `<ellipse cx="24" cy="14" rx="16" ry="3.5" fill="${c}"/><rect x="22" y="14" width="4" height="14" fill="${c2}"/><ellipse cx="24" cy="30" rx="9" ry="6" fill="${c}"/><path d="M33 30h9M38 26v8" stroke="${c2}" stroke-width="3"/>`; break;
      default: inner = `<rect x="8" y="8" width="32" height="32" rx="6" fill="${c}"/>`;
    }
    const url = this.svg(inner);
    this._cache[key] = url;
    return url;
  },
  fileIcon(path, isDir) {
    if (isDir) return this.get('folder');
    const ext = (path.split('.').pop() || '').toLowerCase();
    if (ext === 'sheet') return this.get('file-sheet');
    if (ext === 'nx') return this.get('file-code');
    if (ext === 'scene') return this.get('file-scene');
    if (ext === 'md' || ext === 'txt' || ext === 'json' || ext === 'log') return this.get('file-text');
    return this.get('file-text');
  }
};

// ================= 虚拟文件系统（根系统） =================
const FS = Host.FS = {
  tree: null,
  _saveTimer: null,
  _listeners: [],

  normalize(path) {
    if (!path) return '/';
    let p = String(path).replace(/\\/g, '/');
    if (!p.startsWith('/')) p = '/' + p;
    const parts = [];
    for (const seg of p.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') { parts.pop(); continue; }
      parts.push(seg);
    }
    return '/' + parts.join('/');
  },
  join(dir, name) { return this.normalize((dir === '/' ? '' : dir) + '/' + name); },
  parent(path) {
    const p = this.normalize(path);
    if (p === '/') return '/';
    const i = p.lastIndexOf('/');
    return i <= 0 ? '/' : p.slice(0, i);
  },
  baseName(path) {
    const p = this.normalize(path);
    return p === '/' ? '/' : p.slice(p.lastIndexOf('/') + 1);
  },
  getNode(path) {
    const p = this.normalize(path);
    if (p === '/') return this.tree;
    let node = this.tree;
    for (const seg of p.slice(1).split('/')) {
      if (!node || node.type !== 'dir' || !node.children[seg]) return null;
      node = node.children[seg];
    }
    return node;
  },
  exists(path) { return !!this.getNode(path); },
  isDir(path) { const n = this.getNode(path); return !!n && n.type === 'dir'; },
  isFile(path) { const n = this.getNode(path); return !!n && n.type === 'file'; },
  list(path) {
    const n = this.getNode(path);
    if (!n || n.type !== 'dir') return null;
    return Object.keys(n.children).sort((a, b) => {
      const na = n.children[a], nb = n.children[b];
      if (na.type !== nb.type) return na.type === 'dir' ? -1 : 1;
      return a.localeCompare(b, 'zh');
    }).map(name => ({ name, path: this.join(path, name), type: n.children[name].type, node: n.children[name] }));
  },
  read(path) {
    const n = this.getNode(path);
    if (!n || n.type !== 'file') return null;
    return n.content;
  },
  write(path, content) {
    const p = this.normalize(path);
    const parent = this.getNode(this.parent(p));
    if (!parent || parent.type !== 'dir') return { ok: false, error: '目录不存在: ' + this.parent(p) };
    const name = this.baseName(p);
    const existing = parent.children[name];
    if (existing && existing.type === 'dir') return { ok: false, error: '同名目录已存在' };
    parent.children[name] = { type: 'file', content: String(content), meta: existing ? existing.meta : { created: Date.now() } };
    parent.children[name].meta.modified = Date.now();
    this.changed();
    return { ok: true };
  },
  mkdir(path) {
    const p = this.normalize(path);
    if (p === '/') return { ok: true };
    const parent = this.getNode(this.parent(p));
    if (!parent || parent.type !== 'dir') return { ok: false, error: '父目录不存在' };
    const name = this.baseName(p);
    if (parent.children[name]) return { ok: false, error: '已存在同名项' };
    parent.children[name] = { type: 'dir', children: {}, meta: { created: Date.now() } };
    this.changed();
    return { ok: true };
  },
  ensureDir(path) {
    const p = this.normalize(path);
    if (this.isDir(p)) return true;
    const parent = this.parent(p);
    if (parent !== p && !this.isDir(parent)) this.ensureDir(parent);
    return this.mkdir(p).ok || this.isDir(p);
  },
  del(path, opts) {
    const p = this.normalize(path);
    if (p === '/') return { ok: false, error: '不能删除根目录' };
    const parent = this.getNode(this.parent(p));
    if (!parent) return { ok: false, error: '路径不存在' };
    const name = this.baseName(p);
    const node = parent.children[name];
    if (!node) return { ok: false, error: '文件不存在' };
    delete parent.children[name];
    if (!opts || opts.recycle !== false) {
      // 移入回收站
      this.ensureDir('/Recycle');
      const rc = this.getNode('/Recycle');
      let rcName = name;
      let i = 1;
      while (rc.children[rcName]) { rcName = name + '.' + (i++); }
      node.meta = node.meta || {};
      node.meta.origPath = p;
      node.meta.deletedAt = Date.now();
      rc.children[rcName] = node;
    }
    this.changed();
    return { ok: true };
  },
  recycleList() {
    const n = this.getNode('/Recycle');
    if (!n) return [];
    return Object.keys(n.children).map(name => ({
      name, node: n.children[name],
      origPath: (n.children[name].meta && n.children[name].meta.origPath) || '?'
    }));
  },
  recycleRestore(name) {
    const rc = this.getNode('/Recycle');
    if (!rc || !rc.children[name]) return { ok: false, error: '回收站中没有该项目' };
    const node = rc.children[name];
    const orig = (node.meta && node.meta.origPath) || ('/Documents/' + name);
    let target = orig;
    if (this.exists(target)) {
      const base = this.baseName(orig), parent = this.parent(orig);
      let i = 1;
      while (this.exists(this.join(parent, base + '.恢复' + (i > 1 ? i : '')))) i++;
      target = this.join(parent, base + '.恢复' + (i > 1 ? i : ''));
    }
    this.ensureDir(this.parent(target));
    const parent = this.getNode(this.parent(target));
    parent.children[this.baseName(target)] = node;
    delete rc.children[name];
    this.changed();
    return { ok: true, path: target };
  },
  recycleEmpty() {
    const rc = this.getNode('/Recycle');
    if (rc) rc.children = {};
    this.changed();
  },
  copy(src, dst) {
    const s = this.getNode(src);
    if (!s) return { ok: false, error: '源不存在' };
    const d = this.normalize(dst);
    if (this.exists(d)) return { ok: false, error: '目标已存在' };
    const parent = this.getNode(this.parent(d));
    if (!parent || parent.type !== 'dir') return { ok: false, error: '目标目录不存在' };
    parent.children[this.baseName(d)] = JSON.parse(JSON.stringify(s));
    this.changed();
    return { ok: true };
  },
  move(src, dst) {
    const s = this.getNode(src);
    if (!s) return { ok: false, error: '源不存在' };
    const d = this.normalize(dst);
    if (this.exists(d)) return { ok: false, error: '目标已存在' };
    if (d.startsWith(this.normalize(src) + '/')) return { ok: false, error: '不能移动到自身子目录' };
    const parent = this.getNode(this.parent(d));
    if (!parent || parent.type !== 'dir') return { ok: false, error: '目标目录不存在' };
    const sp = this.getNode(this.parent(src));
    delete sp.children[this.baseName(src)];
    parent.children[this.baseName(d)] = s;
    this.changed();
    return { ok: true };
  },
  rename(path, newName) {
    const p = this.normalize(path);
    if (p === '/') return { ok: false, error: '不能重命名根目录' };
    if (!newName || /[\/\\]/.test(newName)) return { ok: false, error: '名称无效' };
    const parent = this.getNode(this.parent(p));
    const name = this.baseName(p);
    if (!parent || !parent.children[name]) return { ok: false, error: '文件不存在' };
    if (parent.children[newName]) return { ok: false, error: '同名项已存在' };
    parent.children[newName] = parent.children[name];
    delete parent.children[name];
    this.changed();
    return { ok: true, path: this.join(this.parent(p), newName) };
  },
  stat(path) {
    const n = this.getNode(path);
    if (!n) return null;
    if (n.type === 'file') return { type: 'file', size: (n.content || '').length, meta: n.meta || {} };
    let size = 0, count = 0;
    const walk = (node) => {
      for (const k of Object.keys(node.children || {})) {
        const c = node.children[k];
        count++;
        if (c.type === 'file') size += (c.content || '').length;
        else walk(c);
      }
    };
    walk(n);
    return { type: 'dir', size, count, meta: n.meta || {} };
  },
  usage() {
    const s = this.stat('/');
    return s ? s.size : 0;
  },
  changed() {
    for (const fn of this._listeners) { try { fn(); } catch (e) {} }
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.save(), 400);
  },
  onChange(fn) { this._listeners.push(fn); },
  async save() {
    try { await window.hostAPI.dataWrite('rootfs.json', JSON.stringify(this.tree)); } catch (e) {}
  },
  async load() {
    try {
      const text = await window.hostAPI.dataRead('rootfs.json');
      if (text && !text.__error) {
        this.tree = JSON.parse(text);
        if (this.tree && this.tree.type === 'dir') return true;
      }
    } catch (e) {}
    return false;
  },
  reset(tree) { this.tree = tree; this.changed(); }
};

// ================= 窗口管理器 =================
const WM = Host.WM = {
  windows: [],
  zCounter: 10,
  focusedId: null,
  _idCounter: 1,
  desktopEl: null,
  snapPreview: null,

  init(desktopEl) {
    this.desktopEl = desktopEl;
    this.snapPreview = document.createElement('div');
    this.snapPreview.id = 'snap-preview';
    desktopEl.appendChild(this.snapPreview);
    window.addEventListener('resize', () => this._onResize());
  },

  desktopArea() {
    const taskbarH = 44;
    return { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight - taskbarH };
  },

  createWindow(opts) {
    const id = 'w' + (this._idCounter++);
    const area = this.desktopArea();
    const w = Math.min(opts.w || 640, area.w - 20);
    const h = Math.min(opts.h || 420, area.h - 20);
    const x = opts.x !== undefined ? opts.x : Math.max(8, Math.round((area.w - w) / 2) + (this.windows.length % 5) * 24 - 48);
    const y = opts.y !== undefined ? opts.y : Math.max(8, Math.round((area.h - h) / 3) + (this.windows.length % 5) * 20 - 40);

    const el = document.createElement('div');
    el.className = 'window' + (opts.className ? ' ' + opts.className : '');
    el.dataset.testid = 'app-window';
    el.dataset.appId = opts.appId;
    el.dataset.windowId = id;
    el.dataset.systemId = opts.systemId || 'outer';
    if (opts.sourceSystemId) el.dataset.sourceSystemId = opts.sourceSystemId;
    if (opts.sourceWindowId) el.dataset.sourceWindowId = opts.sourceWindowId;
    if (opts.sourceAppId) el.dataset.sourceAppId = opts.sourceAppId;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    el.style.width = w + 'px'; el.style.height = h + 'px';
    el.style.zIndex = ++this.zCounter;

    const titlebar = document.createElement('div');
    titlebar.className = 'titlebar';
    titlebar.dataset.testid = 'window-titlebar';
    const iconImg = document.createElement('img');
    iconImg.className = 'win-icon';
    iconImg.src = opts.icon || Icons.get('file-text');
    const titleSpan = document.createElement('span');
    titleSpan.className = 'win-title';
    titleSpan.textContent = opts.title || '窗口';
    titlebar.appendChild(iconImg);
    titlebar.appendChild(titleSpan);
    if (opts.badge) {
      const badge = document.createElement('span');
      badge.className = 'sys-badge';
      badge.textContent = opts.badge;
      badge.style.color = opts.badgeColor || '';
      titlebar.appendChild(badge);
    }
    const btns = document.createElement('div');
    btns.className = 'win-buttons';
    const mkBtn = (testid, label, cls, fn) => {
      const b = document.createElement('button');
      b.dataset.testid = testid;
      b.textContent = label;
      if (cls) b.className = cls;
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      b.addEventListener('mousedown', (e) => e.stopPropagation());
      return b;
    };
    const win = {
      id, appId: opts.appId, systemId: opts.systemId || 'outer',
      title: opts.title || '窗口', el, titlebar, titleSpan, iconImg,
      x, y, w, h, z: el.style.zIndex,
      minimized: false, maximized: false, prevRect: null,
      contentEl: null, taskbarEl: null,
      closable: opts.closable !== false,
      onClose: opts.onClose || null, onFocus: opts.onFocus || null, onBlur: opts.onBlur || null,
      onResize: opts.onResize || null, onMove: opts.onMove || null,
      resizable: opts.resizable !== false,
      taskbar: opts.taskbar !== false,
      data: opts.data || {}
    };
    if (opts.minimizable !== false) btns.appendChild(mkBtn('window-minimize', '–', '', () => this.minimize(win)));
    if (opts.maximizable !== false) btns.appendChild(mkBtn('window-maximize', '□', '', () => this.toggleMaximize(win)));
    if (win.closable) btns.appendChild(mkBtn('window-close', '×', 'close', () => this.closeWindow(win)));
    titlebar.appendChild(btns);

    const content = document.createElement('div');
    content.className = 'window-content';
    win.contentEl = content;

    el.appendChild(titlebar);
    el.appendChild(content);

    if (win.resizable) {
      for (const dir of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
        const h2 = document.createElement('div');
        h2.className = 'resize-handle';
        h2.dataset.dir = dir;
        h2.dataset.testid = 'window-resize';
        h2.addEventListener('mousedown', (e) => { e.stopPropagation(); e.preventDefault(); this._startResize(win, dir, e); });
        el.appendChild(h2);
      }
    }

    el.addEventListener('mousedown', () => this.focusWindow(win), true);
    titlebar.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      this._startMove(win, e);
    });
    titlebar.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      this.toggleMaximize(win);
    });

    this.desktopEl.appendChild(el);
    this.windows.push(win);
    if (win.taskbar) this._addTaskbarItem(win, opts);
    this.focusWindow(win);
    if (opts.contentEl) content.appendChild(opts.contentEl);
    return win;
  },

  _addTaskbarItem(win, opts) {
    const bar = document.getElementById('taskbar-windows');
    if (!bar) return;
    const item = document.createElement('div');
    item.className = 'taskbar-item';
    item.dataset.testid = 'taskbar-item';
    item.dataset.windowId = win.id;
    const img = document.createElement('img');
    img.src = opts.icon || Icons.get('file-text');
    const span = document.createElement('span');
    span.textContent = win.title;
    item.appendChild(img); item.appendChild(span);
    item.addEventListener('click', () => {
      if (win.minimized) this.restore(win);
      else if (this.focusedId === win.id) this.minimize(win);
      else this.focusWindow(win);
    });
    bar.appendChild(item);
    win.taskbarEl = item;
    win.taskbarImg = img;
    win.taskbarSpan = span;
  },

  setTitle(win, title, icon) {
    win.title = title;
    win.titleSpan.textContent = title;
    if (win.taskbarSpan) win.taskbarSpan.textContent = title;
    if (icon) { win.iconImg.src = icon; if (win.taskbarImg) win.taskbarImg.src = icon; }
  },

  focusWindow(win) {
    if (!win || win.minimized) return;
    if (this.focusedId === win.id) return;
    const prev = this.getWindow(this.focusedId);
    if (prev && prev.onBlur) { try { prev.onBlur(); } catch (e) {} }
    this.focusedId = win.id;
    win.el.style.zIndex = ++this.zCounter;
    win.z = win.el.style.zIndex;
    for (const w of this.windows) w.el.classList.toggle('focused', w.id === win.id);
    for (const w of this.windows) {
      if (w.taskbarEl) w.taskbarEl.classList.toggle('active', w.id === win.id && !w.minimized);
    }
    if (win.onFocus) { try { win.onFocus(); } catch (e) {} }
    if (Host.onRootFocusChange) Host.onRootFocusChange(win);
  },

  minimize(win) {
    win.minimized = true;
    win.el.classList.add('minimized');
    if (win.taskbarEl) { win.taskbarEl.classList.add('minimized'); win.taskbarEl.classList.remove('active'); }
    if (this.focusedId === win.id) {
      this.focusedId = null;
      const top = this._topVisibleWindow();
      if (top) this.focusWindow(top);
      if (Host.onRootFocusChange) Host.onRootFocusChange(top || null);
    }
  },

  restore(win) {
    win.minimized = false;
    win.el.classList.remove('minimized');
    if (win.taskbarEl) win.taskbarEl.classList.remove('minimized');
    this.focusWindow(win);
  },

  toggleMaximize(win) {
    if (win.maximized) {
      win.maximized = false;
      const r = win.prevRect || { x: 60, y: 40, w: 640, h: 420 };
      win.x = r.x; win.y = r.y; win.w = r.w; win.h = r.h;
      win.el.classList.remove('maximized');
    } else {
      win.prevRect = { x: win.x, y: win.y, w: win.w, h: win.h };
      win.maximized = true;
      const a = this.desktopArea();
      win.x = a.x; win.y = a.y; win.w = a.w; win.h = a.h;
      win.el.classList.add('maximized');
    }
    this._applyRect(win);
    if (win.onResize) win.onResize(win);
  },

  snap(win, side) {
    const a = this.desktopArea();
    if (!win.maximized) win.prevRect = { x: win.x, y: win.y, w: win.w, h: win.h };
    win.maximized = false;
    win.el.classList.remove('maximized');
    if (side === 'left') { win.x = a.x; win.y = a.y; win.w = Math.floor(a.w / 2); win.h = a.h; }
    else { win.x = a.x + Math.floor(a.w / 2); win.y = a.y; win.w = Math.ceil(a.w / 2); win.h = a.h; }
    this._applyRect(win);
    if (win.onResize) win.onResize(win);
  },

  _applyRect(win) {
    win.el.style.left = win.x + 'px';
    win.el.style.top = win.y + 'px';
    win.el.style.width = win.w + 'px';
    win.el.style.height = win.h + 'px';
  },

  _startMove(win, e) {
    if (win.maximized) {
      // 从最大化状态拖动时恢复为浮动窗口
      const ratio = (e.clientX - win.x) / Math.max(win.w, 1);
      this.toggleMaximize(win);
      win.x = Math.round(e.clientX - win.w * ratio);
      win.y = Math.max(0, e.clientY - 16);
      this._applyRect(win);
    }
    const startX = e.clientX, startY = e.clientY;
    const origX = win.x, origY = win.y;
    let snapSide = null;
    const onMove = (ev) => {
      const a = this.desktopArea();
      win.x = origX + ev.clientX - startX;
      win.y = Math.min(Math.max(origY + ev.clientY - startY, -win.h + 40), a.h - 30);
      win.x = Math.min(Math.max(win.x, -win.w + 60), a.w - 60);
      this._applyRect(win);
      // 贴靠检测
      snapSide = null;
      if (ev.clientY < a.h - 4) {
        if (ev.clientX <= 2) snapSide = 'left';
        else if (ev.clientX >= a.w - 3) snapSide = 'right';
      }
      if (snapSide) {
        const r = snapSide === 'left'
          ? { x: a.x, y: a.y, w: Math.floor(a.w / 2), h: a.h }
          : { x: a.x + Math.floor(a.w / 2), y: a.y, w: Math.ceil(a.w / 2), h: a.h };
        Object.assign(this.snapPreview.style, {
          display: 'block', left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px'
        });
      } else {
        this.snapPreview.style.display = 'none';
      }
      if (win.onMove) win.onMove(win);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      this.snapPreview.style.display = 'none';
      if (snapSide) this.snap(win, snapSide);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  },

  _startResize(win, dir, e) {
    const startX = e.clientX, startY = e.clientY;
    const o = { x: win.x, y: win.y, w: win.w, h: win.h };
    const onMove = (ev) => {
      const dx = ev.clientX - startX, dy = ev.clientY - startY;
      let { x, y, w, h } = o;
      if (dir.includes('e')) w = Math.max(220, o.w + dx);
      if (dir.includes('s')) h = Math.max(120, o.h + dy);
      if (dir.includes('w')) { w = Math.max(220, o.w - dx); x = o.x + (o.w - w); }
      if (dir.includes('n')) { h = Math.max(120, o.h - dy); y = o.y + (o.h - h); }
      win.x = x; win.y = y; win.w = w; win.h = h;
      this._applyRect(win);
      if (win.onResize) win.onResize(win);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  },

  closeWindow(win) {
    if (win.onClose) {
      const r = win.onClose(win);
      if (r === false) return; // veto
    }
    this._removeWindow(win);
  },

  _removeWindow(win) {
    const i = this.windows.indexOf(win);
    if (i >= 0) this.windows.splice(i, 1);
    win.el.remove();
    if (win.taskbarEl) win.taskbarEl.remove();
    if (this.focusedId === win.id) {
      this.focusedId = null;
      const top = this._topVisibleWindow();
      if (top) this.focusWindow(top);
      if (Host.onRootFocusChange) Host.onRootFocusChange(top || null);
    }
    if (Host.onWindowClosed) Host.onWindowClosed(win);
  },

  _topVisibleWindow() {
    let top = null, topZ = -1;
    for (const w of this.windows) {
      if (w.minimized) continue;
      const z = parseInt(w.el.style.zIndex) || 0;
      if (z > topZ) { topZ = z; top = w; }
    }
    return top;
  },

  getWindow(id) { return this.windows.find(w => w.id === id) || null; },
  windowsOfApp(appId) { return this.windows.filter(w => w.appId === appId); },

  _onResize() {
    const a = this.desktopArea();
    for (const w of this.windows) {
      if (w.maximized) {
        w.x = a.x; w.y = a.y; w.w = a.w; w.h = a.h;
        this._applyRect(w);
        if (w.onResize) w.onResize(w);
      } else {
        w.x = Math.min(w.x, Math.max(0, a.w - 80));
        w.y = Math.min(w.y, Math.max(0, a.h - 40));
        this._applyRect(w);
      }
    }
  },

  findWindowAt(x, y) {
    let top = null, topZ = -1;
    for (const w of this.windows) {
      if (w.minimized) continue;
      if (x >= w.x && x < w.x + w.w && y >= w.y && y < w.y + w.h) {
        const z = parseInt(w.el.style.zIndex) || 0;
        if (z > topZ) { topZ = z; top = w; }
      }
    }
    return top;
  }
};

// ================= 通知中心 =================
const Notifications = Host.Notifications = {
  items: [],
  dnd: false,
  panelEl: null,
  listEl: null,
  toastsEl: null,
  _unread: 0,

  init() {
    this.toastsEl = document.getElementById('toasts');
    this.panelEl = document.getElementById('notify-panel');
    this.listEl = document.getElementById('notify-list');
  },
  notify(opts) {
    const item = {
      id: 'n' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      title: opts.title || '通知',
      body: opts.body || '',
      source: opts.source || 'outer',
      time: new Date(),
      read: false
    };
    this.items.unshift(item);
    if (this.items.length > 100) this.items.pop();
    this._unread++;
    this._renderList();
    this._updateDot();
    if (!this.dnd) this._toast(item);
    if (Host.onNotify) Host.onNotify(item);
    return item;
  },
  _toast(item) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<div class="t-title"></div><div class="t-body"></div>`;
    el.querySelector('.t-title').textContent = item.title;
    el.querySelector('.t-body').textContent = item.body;
    this.toastsEl.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.4s'; setTimeout(() => el.remove(), 420); }, 4200);
  },
  _renderList() {
    if (!this.listEl) return;
    this.listEl.innerHTML = '';
    if (this.items.length === 0) {
      this.listEl.innerHTML = '<div class="dim" style="padding:16px;text-align:center">暂无通知</div>';
      return;
    }
    for (const it of this.items) {
      const el = document.createElement('div');
      el.className = 'notify-item';
      el.dataset.testid = 'widget-notifications';
      const t = document.createElement('div'); t.textContent = it.title; t.style.fontWeight = 'bold';
      const b = document.createElement('div'); b.textContent = it.body; b.className = 'dim';
      const time = document.createElement('div'); time.className = 'n-time';
      time.textContent = it.time.toLocaleTimeString('zh-CN') + ' · ' + it.source;
      el.appendChild(t); el.appendChild(b); el.appendChild(time);
      this.listEl.appendChild(el);
    }
  },
  _updateDot() {
    const dot = document.querySelector('#notifications-toggle .dot');
    if (dot) dot.style.display = this._unread > 0 ? 'block' : 'none';
  },
  markAllRead() { this._unread = 0; for (const it of this.items) it.read = true; this._updateDot(); },
  togglePanel() {
    this.panelEl.classList.toggle('open');
    if (this.panelEl.classList.contains('open')) this.markAllRead();
  },
  clear() { this.items = []; this._unread = 0; this._renderList(); this._updateDot(); }
};

// ================= 剪贴板 =================
const Clipboard = Host.Clipboard = {
  current: null,
  history: [],
  set(text, extra) {
    this.current = { text: String(text === undefined ? '' : text), extra: extra || null, time: new Date() };
    this.history.unshift(this.current);
    if (this.history.length > 50) this.history.pop();
    if (Host.onClipboard) Host.onClipboard(this.current);
  },
  get() { return this.current; },
  init() {
    document.addEventListener('copy', (e) => {
      const sel = window.getSelection ? String(window.getSelection()) : '';
      if (sel) this.set(sel);
    });
    document.addEventListener('paste', (e) => {
      // 允许默认粘贴行为
    });
  }
};

// ================= UI 工具：右键菜单 / 对话框 =================
const UI = Host.UI = {
  _ctxEl: null,
  ctxMenu(x, y, items) {
    this.closeCtx();
    const el = document.createElement('div');
    el.className = 'ctx-menu';
    for (const it of items) {
      if (it.sep) {
        const s = document.createElement('div'); s.className = 'ctx-sep'; el.appendChild(s); continue;
      }
      const item = document.createElement('div');
      item.className = 'ctx-item' + (it.disabled ? ' disabled' : '');
      const label = document.createElement('span'); label.textContent = it.label;
      item.appendChild(label);
      if (it.hint) { const h = document.createElement('span'); h.className = 'dim'; h.textContent = it.hint; item.appendChild(h); }
      if (it.testid) item.dataset.testid = it.testid;
      item.addEventListener('click', () => { this.closeCtx(); if (it.action) it.action(); });
      el.appendChild(item);
    }
    document.getElementById('desktop').appendChild(el);
    const rect = el.getBoundingClientRect();
    el.style.left = Math.min(x, window.innerWidth - rect.width - 8) + 'px';
    el.style.top = Math.min(y, window.innerHeight - rect.height - 50) + 'px';
    this._ctxEl = el;
    setTimeout(() => {
      window.addEventListener('mousedown', this._ctxCloser = (e) => {
        if (!el.contains(e.target)) this.closeCtx();
      });
      window.addEventListener('keydown', this._ctxKey = (e) => { if (e.key === 'Escape') this.closeCtx(); });
    }, 0);
  },
  closeCtx() {
    if (this._ctxEl) { this._ctxEl.remove(); this._ctxEl = null; }
    if (this._ctxCloser) { window.removeEventListener('mousedown', this._ctxCloser); this._ctxCloser = null; }
    if (this._ctxKey) { window.removeEventListener('keydown', this._ctxKey); this._ctxKey = null; }
  },

  confirm(title, message, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.style.cssText = 'position:absolute;inset:0;background:rgba(0,0,0,0.45);z-index:30000;display:flex;align-items:center;justify-content:center;';
      const box = document.createElement('div');
      box.style.cssText = 'width:380px;background:var(--panel-solid);border:1px solid var(--border);border-radius:12px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,0.6);';
      const t = document.createElement('div'); t.style.cssText = 'font-size:15px;font-weight:bold;margin-bottom:10px;'; t.textContent = title;
      const m = document.createElement('div'); m.style.cssText = 'font-size:12.5px;color:var(--text-dim);margin-bottom:18px;line-height:1.6;white-space:pre-wrap;'; m.textContent = message;
      const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;';
      const mk = (label, cls, val) => {
        const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls;
        b.addEventListener('click', () => { overlay.remove(); resolve(val); });
        return b;
      };
      if (opts.cancel !== false) row.appendChild(mk(opts.cancelLabel || '取消', '', 'cancel'));
      if (opts.no !== false && opts.yesNo) row.appendChild(mk(opts.noLabel || '否', '', 'no'));
      row.appendChild(mk(opts.okLabel || '确定', 'primary', 'ok'));
      box.appendChild(t); box.appendChild(m); box.appendChild(row);
      overlay.appendChild(box);
      document.getElementById('desktop').appendChild(overlay);
    });
  },

  prompt(title, label, defaultValue, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.style.cssText = 'position:absolute;inset:0;background:rgba(0,0,0,0.45);z-index:30000;display:flex;align-items:center;justify-content:center;';
      const box = document.createElement('div');
      box.style.cssText = 'width:400px;background:var(--panel-solid);border:1px solid var(--border);border-radius:12px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,0.6);';
      const t = document.createElement('div'); t.style.cssText = 'font-size:15px;font-weight:bold;margin-bottom:12px;'; t.textContent = title;
      const lab = document.createElement('div'); lab.style.cssText = 'font-size:12px;color:var(--text-dim);margin-bottom:6px;'; lab.textContent = label;
      const input = document.createElement('input');
      input.style.cssText = 'width:100%;padding:8px 10px;font-size:13px;margin-bottom:16px;';
      input.value = defaultValue || '';
      if (opts.testid) input.dataset.testid = opts.testid;
      const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;';
      const done = (val) => { overlay.remove(); resolve(val); };
      const ok = document.createElement('button'); ok.textContent = opts.okLabel || '确定'; ok.className = 'primary';
      ok.addEventListener('click', () => done(input.value));
      const cancel = document.createElement('button'); cancel.textContent = '取消';
      cancel.addEventListener('click', () => done(null));
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value); if (e.key === 'Escape') done(null); });
      row.appendChild(cancel); row.appendChild(ok);
      box.appendChild(t); box.appendChild(lab); box.appendChild(input); box.appendChild(row);
      overlay.appendChild(box);
      document.getElementById('desktop').appendChild(overlay);
      input.focus(); input.select();
    });
  },

  toast(title, body) { Notifications.notify({ title, body }); }
};

// ================= 拖放管理器（跨层文件拖放） =================
const Drag = Host.Drag = {
  active: null,
  start(opts) {
    // opts: {paths:[{path,name,type,content?}], sourceSystem, sourceLabel}
    this.active = opts;
    const ghost = document.createElement('div');
    ghost.style.cssText = 'position:fixed;z-index:40000;pointer-events:none;background:var(--panel-solid);border:1px solid var(--accent);border-radius:8px;padding:6px 12px;font-size:12px;box-shadow:0 6px 20px rgba(0,0,0,0.5);';
    ghost.textContent = opts.sourceLabel || (opts.paths.length + ' 个项目');
    document.body.appendChild(ghost);
    this._ghost = ghost;
    const onMove = (e) => {
      ghost.style.left = (e.clientX + 14) + 'px';
      ghost.style.top = (e.clientY + 14) + 'px';
      if (Host.onDragMove) Host.onDragMove(e, opts);
    };
    const onUp = (e) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      ghost.remove();
      const a = this.active;
      this.active = null;
      if (Host.onDragDrop) Host.onDragDrop(e, a);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    if (Host.onDragStart) Host.onDragStart(opts);
  },
  cancel() {
    if (this._ghost) { this._ghost.remove(); this._ghost = null; }
    this.active = null;
  }
};

})();
