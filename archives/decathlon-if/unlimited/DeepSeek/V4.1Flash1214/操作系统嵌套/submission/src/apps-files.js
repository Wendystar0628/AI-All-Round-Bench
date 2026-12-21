import { normalizePath, joinPath, dirName, baseName, extName, byteLength } from './vfs.js';
import { h, clear, icon, fileIconName, fmtBytes, fmtDate, button as uiButton, clamp, esc } from './ui.js';

const SIDE_NAV = [
  { label: '根目录', path: '/', icon: 'home' },
  { label: '文档', path: '/Documents', icon: 'text' },
  { label: '演示与资源', path: '/Demo', icon: 'scene' },
  { label: '程序', path: '/Programs', icon: 'program' },
  { label: '下载', path: '/Downloads', icon: 'download' },
  { label: '回收站', path: '/Trash', icon: 'trash' },
  { label: '快照', path: '/Snapshots', icon: 'snapshot' },
];

export class FilesApp {
  constructor(os, win, wv, container) {
    this.os = os; this.win = win; this.wv = wv; this.system = os.systems.get(win.systemId);
    this.systemView = os.views.get(win.systemId);
    this.appState = win.appState;
    if (!this.appState.path) this.appState.path = '/Documents';
    if (!Array.isArray(this.appState.selected)) this.appState.selected = [];
    this.selected = new Set(this.appState.selected);
    this.anchorPath = null;
    this.refreshTimer = null;
    this.el = h('div', { class: 'files-app' });
    container.appendChild(this.el);
    this.system.reloadRuntimePrograms();
    this._build();
    this.navigate(this.appState.path, true);
  }
  isOpen() { return true; }
  _effectiveSort() {
    const fs = this.system.fileSettings || {};
    const k = this.system.kernelSettings || {};
    let sort = fs.sort || 'name-asc';
    if (sort === 'name-asc' && k.file_sort && k.file_sort !== 'name-asc') sort = k.file_sort;
    if (k.file_sort && fs.sort !== 'name-asc') sort = fs.sort;
    return sort;
  }
  _build() {
    const el = this.el;
    el.innerHTML = '';
    const top = h('div', { class: 'files-toolbar' });
    this.backBtn = h('button', { class: 'ui-btn icon-only', type: 'button', attrs: { 'aria-label': '后退', title: '后退' }, html: icon('chevron-left') });
    this.backBtn.addEventListener('click', () => this.goBack());
    const upBtn = h('button', { class: 'ui-btn icon-only', type: 'button', attrs: { 'aria-label': '上一级', title: '上一级' }, html: icon('arrow-up') });
    upBtn.addEventListener('click', () => this.navigate(dirName(this.currentPath())));
    const refreshBtn = h('button', { class: 'ui-btn icon-only', type: 'button', attrs: { 'aria-label': '刷新', title: '刷新' }, html: icon('refresh') });
    refreshBtn.addEventListener('click', () => this.refresh());
    this.pathInput = h('input', {
      class: 'files-path-input', testid: 'files-path', type: 'text', spellcheck: 'false', autocomplete: 'off',
      attrs: { 'aria-label': '当前路径' },
      on: {
        keydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); this.navigate(this.pathInput.value.trim()); } if (e.key === 'Escape') { this.pathInput.value = this.currentPath(); this.pathInput.blur(); } },
        change: () => { if (this.pathInput.value.trim() !== this.currentPath()) this.navigate(this.pathInput.value.trim()); },
      },
    });
    top.append(this.backBtn, upBtn, refreshBtn, this.pathInput);
    const actions = h('div', { class: 'files-actions' });
    const mk = (label, testid, iconName, handler, title) => {
      const b = uiButton(label, { testid, icon: iconName, cls: 'files-action', title: title || label, onClick: handler });
      return b;
    };
    this.newFileBtn = mk('新建文件', 'files-new-file', 'plus', () => this.createNewFile());
    this.newFolderBtn = mk('新建文件夹', 'files-new-folder', 'folder', () => this.createNewFolder());
    this.copyBtn = mk('复制', 'files-copy', 'copy', () => this.copySelected());
    this.cutBtn = mk('剪切', 'files-cut', 'cut', () => this.cutSelected());
    this.pasteBtn = mk('粘贴', 'files-paste', 'paste', () => this.pasteClipboard());
    this.openBtn = mk('打开', 'files-open', 'open', () => this.openSelected());
    actions.append(this.newFileBtn, this.newFolderBtn, this.copyBtn, this.cutBtn, this.pasteBtn, this.openBtn);
    const more = h('div', { class: 'files-more-actions' });
    const mkSmall = (label, fn, iconName = null, cls = '') => {
      const b = h('button', { class: `ui-btn subtle ${cls}`, type: 'button', attrs: { 'aria-label': label, title: label }, html: (iconName ? icon(iconName) : '') + `<span>${esc(label)}</span>` });
      b.addEventListener('click', fn);
      return b;
    };
    this.renameBtn = mkSmall('重命名', () => this.renameSelected(), 'edit');
    this.deleteBtn = mkSmall('删除', () => this.deleteSelected(), 'delete');
    this.restoreBtn = mkSmall('还原', () => this.restoreSelected(), 'restoreItem', 'restore-btn');
    this.exportBtn = mkSmall('导出到本机', () => this.exportSelected(), 'download');
    this.importBtn = mkSmall('从本机导入', () => this.importFromLocal(), 'upload');
    more.append(this.renameBtn, this.deleteBtn, this.restoreBtn, this.exportBtn, this.importBtn);
    top.appendChild(actions);
    top.appendChild(more);
    const body = h('div', { class: 'files-body' });
    const side = h('div', { class: 'files-sidebar', attrs: { 'aria-label': '目录导航' } });
    for (const nv of SIDE_NAV) {
      const b = h('button', {
        class: 'files-nav-item', testid: 'files-nav', type: 'button', dataset: { filePath: nv.path, systemId: this.system.id },
        attrs: { 'aria-label': nv.label }, html: `${icon(nv.icon)}<span>${nv.label}</span>`,
      });
      b.addEventListener('click', () => this.navigate(nv.path));
      side.appendChild(b);
    }
    const sideInfo = h('div', { class: 'files-side-info' });
    side.appendChild(sideInfo);
    this.sideInfoEl = sideInfo;
    const main = h('div', { class: 'files-main' });
    const listHead = h('div', { class: 'files-list-head' });
    listHead.innerHTML = '<span class="fh-name">名称</span><span class="fh-size">大小</span><span class="fh-date">修改时间</span><span class="fh-type">类型</span>';
    this.listEl = h('div', { class: 'files-list', testid: 'files-list', tabindex: 0, attrs: { role: 'listbox', 'aria-label': '文件列表', 'aria-multiselectable': 'true' } });
    this.dropHint = h('div', { class: 'files-drop-hint', hidden: true });
    main.append(listHead, this.listEl, this.dropHint);
    body.append(side, main);
    const status = h('div', { class: 'files-status' });
    this.statusEl = status;
    el.append(top, body, status);
    // Drag & drop cross-layer copy
    const canDrop = (e) => {
      if (!e.dataTransfer) return false;
      const types = Array.from(e.dataTransfer.types || []);
      return types.includes('application/x-nested-file') || types.includes('text/plain');
    };
    this.listEl.addEventListener('dragenter', (e) => {
      if (!canDrop(e)) return;
      e.preventDefault();
      this.listEl.classList.add('drop-target');
      const src = this.os.dragFileInfo;
      this.dropHint.hidden = false;
      this.dropHint.innerHTML = `${icon('download')}<span>释放以复制${src ? ` <b>${esc(baseName(src.path))}</b> 从 ${esc(src.sourceSystemId)} ` : ' '}到 <b>${esc(this.system.id)} · ${esc(this.currentPath())}</b></span>`;
    });
    this.listEl.addEventListener('dragover', (e) => {
      if (!canDrop(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    this.listEl.addEventListener('dragleave', (e) => {
      if (this.listEl.contains(e.relatedTarget)) return;
      this.listEl.classList.remove('drop-target'); this.dropHint.hidden = true;
    });
    this.listEl.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation();
      this.listEl.classList.remove('drop-target'); this.dropHint.hidden = true;
      let info = this.os.dragFileInfo;
      try {
        const raw = e.dataTransfer.getData('application/x-nested-file');
        if (raw) info = JSON.parse(raw);
      } catch (err) { /* use OS active drag info */ }
      if (info && info.sourceSystemId && info.path) {
        this.os.copyFileAcrossSystems(info.sourceSystemId, info.path, this.system, this.currentPath());
      }
    });
    this.listEl.addEventListener('dragover', (e) => {
      // allow internal copy drag even when type casing varies
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).length) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
    });
  }
  currentPath() {
    if (!this.appState.path || !this.system.vfs.isDir(this.appState.path)) this.appState.path = '/';
    return this.appState.path;
  }
  navigate(path, initial = false) {
    let p = normalizePath(String(path || '/'));
    if (!this.system.vfs.exists(p)) {
      this.systemView?.toast('路径不存在', 'warning', p);
      this.pathInput.value = this.currentPath();
      return;
    }
    if (!this.system.vfs.isDir(p)) { this.systemView?.toast('不是文件夹', 'warning', p); return; }
    if (!initial) this.appState.history = [...(this.appState.history || []), this.currentPath()].slice(-30);
    this.appState.path = p;
    this.selected.clear(); this.appState.selected = [];
    this.refresh();
    this.pathInput.value = p;
    for (const nav of this.el.querySelectorAll('.files-nav-item')) nav.classList.toggle('active', nav.dataset.filePath === p);
  }
  goBack() {
    const hist = this.appState.history || [];
    if (!hist.length) return;
    const prev = hist.pop();
    this.appState.history = hist;
    if (this.system.vfs.isDir(prev)) { this.appState.path = prev; this.selected.clear(); this.refresh(); this.pathInput.value = prev; }
  }
  scheduleRefresh() {
    if (this.refreshTimer) return;
    this.refreshTimer = setTimeout(() => { this.refreshTimer = null; try { this.refresh(); } catch (e) { /* ignore */ } }, 180);
  }
  entries() {
    const p = this.currentPath();
    let entries;
    try { entries = this.system.vfs.list(p); } catch (e) { return []; }
    const showHidden = !!this.system.fileSettings.show_hidden;
    if (!showHidden) entries = entries.filter((e) => !e.name.startsWith('.'));
    const sort = this._effectiveSort();
    const cmp = (a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      if (sort === 'size-desc') return (b.size || 0) - (a.size || 0) || a.name.localeCompare(b.name, 'zh');
      if (sort === 'newest') return (b.modifiedAt || 0) - (a.modifiedAt || 0) || a.name.localeCompare(b.name, 'zh');
      if (sort === 'extension') return (extName(a.name) || '').localeCompare(extName(b.name) || '') || a.name.localeCompare(b.name, 'zh');
      if (sort === 'name-desc') return b.name.localeCompare(a.name, 'zh');
      return a.name.localeCompare(b.name, 'zh', { numeric: true, sensitivity: 'base' });
    };
    entries.sort(cmp);
    return entries;
  }
  refresh() {
    if (!this.listEl) return;
    // Validate current path
    if (!this.system.vfs.isDir(this.appState.path)) this.appState.path = '/';
    this.pathInput.value = this.currentPath();
    const entries = this.entries();
    const sidebar = this.el.querySelector('.files-sidebar');
    for (const nav of sidebar.querySelectorAll('.files-nav-item')) nav.classList.toggle('active', nav.dataset.filePath === this.currentPath());
    clear(this.listEl);
    this._entries = entries;
    if (!entries.length) {
      const empty = h('div', { class: 'files-empty' });
      empty.innerHTML = `<div class="files-empty-ico">${icon(this.currentPath() === '/Trash' ? 'trash' : 'folder')}</div>
        <b>${this.currentPath() === '/Trash' ? '回收站是空的' : '此文件夹为空'}</b>
        <small>${this.currentPath() === '/Trash' ? '删除文件后会出现在这里，可随时还原。' : '使用“新建文件”或从其他系统拖入文件。'}</small>`;
      this.listEl.appendChild(empty);
    }
    const inTrash = this.currentPath() === '/Trash';
    for (const e of entries) {
      const selected = this.selected.has(e.path);
      const item = h('div', {
        class: `files-item ${selected ? 'selected' : ''}`, testid: 'files-item', role: 'option', tabindex: 0,
        dataset: { filePath: e.path, systemId: this.system.id, type: e.type, kind: fileIconName(e.name) },
        attrs: { 'aria-label': e.name, 'aria-selected': selected ? 'true' : 'false', draggable: 'true' },
      });
      const ic = h('span', { class: `file-row-icon file-badge kind-${e.type === 'dir' ? 'folder' : fileIconName(e.name)}`, html: icon(e.type === 'dir' ? 'folder' : fileIconName(e.name)) });
      const nm = h('span', { class: 'file-row-name', text: e.name });
      const meta = h('span', { class: 'file-row-meta' });
      if (inTrash) {
        try { const n = this.system.vfs.getNode(e.path); if (n?.originalPath) meta.textContent = `原位置：${n.originalPath}`; } catch (err) { /* ignore */ }
      }
      nm.appendChild(meta);
      const size = h('span', { class: 'file-row-size', text: e.type === 'dir' ? '文件夹' : fmtBytes(e.size) });
      const date = h('span', { class: 'file-row-date', text: fmtDate(e.modifiedAt, true) });
      const type = h('span', { class: 'file-row-type', text: e.type === 'dir' ? '文件夹' : (extName(e.name) || '文件').replace('.', '').toUpperCase() });
      item.append(ic, nm, size, date, type);
      item.addEventListener('click', (ev) => { ev.stopPropagation(); this._clickItem(e, item, ev); });
      item.addEventListener('dblclick', (ev) => { ev.stopPropagation(); this._openEntry(e); });
      item.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); this._openEntry(e); }
        if (ev.key === 'Delete') { ev.preventDefault(); this.deleteSelected(); }
      });
      item.addEventListener('contextmenu', (ev) => { ev.preventDefault(); ev.stopPropagation(); this._itemContext(e, ev); });
      item.addEventListener('dragstart', (ev) => {
        // If multiple selected and this item is selected, drag all.
        const paths = this.selected.has(e.path) && this.selected.size > 1 ? [...this.selected] : [e.path];
        const info = { sourceSystemId: this.system.id, path: e.path, paths, name: e.name };
        this.os.dragFileInfo = info;
        ev.dataTransfer.effectAllowed = 'copy';
        try {
          ev.dataTransfer.setData('application/x-nested-file', JSON.stringify(info));
          ev.dataTransfer.setData('text/plain', e.path);
        } catch (err) { /* ignore */ }
        ev.dataTransfer.setDragImage?.(item, 24, 24);
        document.body.classList.add('dragging-file');
        this.el.classList.add('dragging-source');
      });
      item.addEventListener('dragend', () => {
        document.body.classList.remove('dragging-file');
        this.el.classList.remove('dragging-source');
        this.os.dragFileInfo = null;
        for (const wv of this.os.windows.values()) wv.appView?.clearDropHint?.();
      });
      this.listEl.appendChild(item);
    }
    this._updateButtons();
    this._updateStatus(entries);
    try { this.os.notifyFileManager?.(this.system, 'list', { path: this.currentPath(), count: entries.length, sort: this._effectiveSort(), deleteMode: this.system.fileSettings?.delete_mode || 'trash' }); } catch (e) { /* ignore */ }
  }
  _updateStatus(entries) {
    const sel = this.selected.size;
    const total = entries.length;
    const dir = this.currentPath();
    this.statusEl.innerHTML = `<span>${total} 个项目${sel ? ` · 已选中 ${sel} 个` : ''}</span><span class="status-right">${this.system.effectiveState() === 'running' ? '' : '系统未运行 · '}排序 ${this._effectiveSort()} · 存储 ${fmtBytes(this.system.vfs.du(dir))}</span>`;
    this.sideInfoEl.innerHTML = `<div class="side-info-row"><span>${icon('disk')} 本系统存储</span><b>${(this.system.vfs.du('/') / 1024).toFixed(1)} / ${this.system.config.storageLimitKB} KB</b></div>
      <div class="side-info-row"><span>${icon('files')} 本目录</span><b>${total} 项</b></div>
      <div class="side-tip">${icon('mouse')}<span>双击打开 · 拖拽文件到其他系统的文件列表可复制独立副本</span></div>`;
  }
  _updateButtons() {
    const trash = this.currentPath() === '/Trash';
    this.restoreBtn.classList.toggle('hidden', !trash);
    this.restoreBtn.disabled = !trash || this.selected.size === 0;
    this.openBtn.disabled = this.selected.size === 0;
    this.copyBtn.disabled = this.selected.size === 0;
    this.cutBtn.disabled = this.selected.size === 0;
    this.deleteBtn.disabled = this.selected.size === 0;
    this.renameBtn.disabled = this.selected.size !== 1;
    this.exportBtn.disabled = this.selected.size === 0;
    this.pasteBtn.disabled = !this.os.fileClipboard;
    this.pasteBtn.title = this.os.fileClipboard ? `粘贴 ${this.os.fileClipboard.paths.length} 个项目` : '剪贴板为空';
  }
  _clickItem(entry, item, ev) {
    const path = entry.path;
    if (ev.shiftKey && this.anchorPath && this._entries) {
      const idxs = this._entries.map((x) => x.path);
      const a = idxs.indexOf(this.anchorPath), b = idxs.indexOf(path);
      if (a >= 0 && b >= 0) {
        if (!ev.ctrlKey && !ev.metaKey) this.selected.clear();
        for (let i = Math.min(a, b); i <= Math.max(a, b); i++) this.selected.add(idxs[i]);
      }
    } else if (ev.ctrlKey || ev.metaKey) {
      if (this.selected.has(path)) this.selected.delete(path); else this.selected.add(path);
      this.anchorPath = path;
    } else {
      this.selected.clear(); this.selected.add(path); this.anchorPath = path;
    }
    this.appState.selected = [...this.selected];
    for (const el of this.listEl.querySelectorAll('.files-item')) {
      const sel = this.selected.has(el.dataset.filePath);
      el.classList.toggle('selected', sel); el.setAttribute('aria-selected', sel ? 'true' : 'false');
    }
    this._updateButtons(); this._updateStatus(this._entries || []);
  }
  _openEntry(entry) {
    if (entry.type === 'dir') this.navigate(entry.path);
    else this.os.openPath(this.system, entry.path);
  }
  openSelected() {
    const entries = (this._entries || []).filter((e) => this.selected.has(e.path));
    if (!entries.length) return;
    for (const e of entries) {
      if (e.type === 'dir') { this.navigate(e.path); break; }
      this.os.openPath(this.system, e.path);
    }
  }
  _itemContext(entry, ev) {
    const p = this.os.wsPointer(this.systemView.wsEl, ev);
    const inTrash = this.currentPath() === '/Trash';
    if (!this.selected.has(entry.path)) {
      this.selected.clear(); this.selected.add(entry.path); this.appState.selected = [...this.selected];
      this.refresh();
    }
    const items = [
      { label: '打开', icon: 'open', action: () => this._openEntry(entry) },
      { separator: true },
      { label: inTrash ? '还原到原位置' : '重命名…', icon: inTrash ? 'restoreItem' : 'edit', action: () => inTrash ? this.restoreSelected() : this.renameSelected() },
      { label: '复制', icon: 'copy', action: () => this.copySelected() },
      { label: '剪切（移动）', icon: 'cut', action: () => this.cutSelected() },
      { label: '粘贴', icon: 'paste', action: () => this.pasteClipboard(), disabled: !this.os.fileClipboard },
      { label: '导出到本机…', icon: 'download', action: () => this.exportSelected() },
      { separator: true },
      { label: inTrash ? '永久删除' : '删除', icon: 'delete', danger: true, action: () => this.deleteSelected() },
      { label: '属性', icon: 'info', action: () => {
        try {
          const st = this.system.vfs.stat(entry.path);
          const n = this.system.vfs.getNode(entry.path);
          this.systemView.modal({ title: '属性', icon: 'info', message: `${st.name}\n类型：${st.type === 'dir' ? '文件夹' : (extName(st.name) || '文件')}\n路径：${st.path}\n大小：${fmtBytes(st.size)}\n修改时间：${fmtDate(st.modifiedAt)}\n${n?.originalPath ? '原位置：' + n.originalPath : ''}`, buttons: [{ label: '关闭', value: 'ok', primary: true }] });
        } catch (e) { /* ignore */ }
      } },
    ];
    this.systemView.showContextMenu(items, p.x, p.y);
  }
  _uniqueName(dir, base, ext = '') {
    let name = base + ext, i = 2;
    while (this.system.vfs.exists(joinPath(dir, name))) name = `${base} (${i++})${ext}`;
    return name;
  }
  createNewFile() {
    if (this.currentPath() === '/Trash') { this.systemView.toast('回收站中不能新建文件', 'warning'); return; }
    try {
      if (!this.system.canStoreKb(0.2)) { this.systemView.toast('存储配额不足', 'error'); return; }
      const name = this._uniqueName(this.currentPath(), '新建文本', '.txt');
      const p = joinPath(this.currentPath(), name);
      this.system.vfs.writeFile(p, '', { overwrite: false });
      this.system.chargeAppWork('files', 1);
      this.os.notify(this.system, { title: '已新建文件', body: p, type: 'success', silent: true });
      this.selected.clear(); this.selected.add(p); this.appState.selected = [p];
      this.refresh();
      this.os.onFileChanged(this.system, p);
      this.os.saveStateDebounced();
    } catch (e) { this.systemView.toast('新建失败：' + e.message, 'error'); }
  }
  createNewFolder() {
    if (this.currentPath() === '/Trash') { this.systemView.toast('回收站中不能新建文件夹', 'warning'); return; }
    try {
      const name = this._uniqueName(this.currentPath(), '新建文件夹', '');
      const p = joinPath(this.currentPath(), name);
      this.system.vfs.mkdirp(p);
      this.system.chargeAppWork('files', 1);
      this.os.notify(this.system, { title: '已新建文件夹', body: p, type: 'success', silent: true });
      this.selected.clear(); this.selected.add(p); this.appState.selected = [p];
      this.refresh();
      this.os.saveStateDebounced();
    } catch (e) { this.systemView.toast('新建失败：' + e.message, 'error'); }
  }
  copySelected() {
    const paths = [...this.selected];
    if (!paths.length) return;
    this.os.fileClipboard = { sourceSystemId: this.system.id, paths, cut: false };
    this.systemView.toast('已复制到剪贴板', 'info', `${paths.length} 个项目`);
    this._updateButtons();
  }
  cutSelected() {
    const paths = [...this.selected];
    if (!paths.length) return;
    this.os.fileClipboard = { sourceSystemId: this.system.id, paths, cut: true };
    this.systemView.toast('已剪切到剪贴板', 'info', `${paths.length} 个项目 · 粘贴后移动`);
    this._updateButtons();
  }
  async pasteClipboard() {
    const cb = this.os.fileClipboard;
    if (!cb || !cb.paths.length) return;
    const srcSys = this.os.systems.get(cb.sourceSystemId);
    if (!srcSys) { this.os.fileClipboard = null; return; }
    if (this.currentPath() === '/Trash') { this.systemView.toast('回收站中不能粘贴', 'warning'); return; }
    let movedAny = false;
    for (const srcPath of cb.paths) {
      if (cb.sourceSystemId === this.system.id) {
        if (cb.cut) {
          const ok = await this._moveWithin(srcPath, this.currentPath());
          if (ok) { movedAny = true; this.os.onFileChanged(this.system, srcPath); }
        } else await this._copyWithin(srcPath, this.currentPath(), true);
      } else {
        // Cross-system paste always transfers an independent copy.
        await this.os.copyFileAcrossSystems(cb.sourceSystemId, srcPath, this.system, this.currentPath(), { interactive: true, silentNoConflict: true });
      }
    }
    if (movedAny && cb.sourceSystemId === this.system.id) this.os.fileClipboard = null;
    this.refresh();
    this.os.saveStateDebounced();
  }
  async _moveWithin(srcPath, destDir) {
    try {
      if (dirName(srcPath) === destDir) return false;
      const name = baseName(srcPath);
      let dest = joinPath(destDir, name);
      if (this.system.vfs.exists(dest)) {
        const choice = await this.systemView.modal({
          title: '目标已存在', message: `${name} 已存在于 ${destDir}。`, icon: 'warning',
          buttons: [{ label: '取消', value: null }, { label: '保留两者', value: 'rename' }, { label: '覆盖', value: 'overwrite', primary: true }],
        });
        if (choice === null) return false;
        if (choice === 'rename') dest = joinPath(destDir, this._uniqueName(destDir, name.replace(/\.[^.]+$/, ''), extName(name)));
        else if (choice === 'overwrite') this.system.vfs.remove(dest);
      }
      this.system.vfs.rename(srcPath, dest);
      this.system.chargeAppWork('files', 1);
      this.os.notify(this.system, { title: '已移动', body: `${srcPath} → ${dest}`, type: 'success', silent: true });
      this.os.onFileChanged(this.system, dest);
      this.os.saveStateDebounced();
      return true;
    } catch (e) { this.systemView.toast('移动失败：' + e.message, 'error'); return false; }
  }
  async _copyWithin(srcPath, destDir, allowRename) {
    try {
      const name = baseName(srcPath);
      let dest = joinPath(destDir, name);
      if (dest === srcPath) { dest = joinPath(destDir, `副本 - ${name}`); }
      if (this.system.vfs.exists(dest)) {
        const choice = await this.systemView.modal({
          title: '目标已存在', message: `${baseName(dest)} 已存在于 ${destDir}。`, icon: 'warning',
          buttons: [{ label: '取消', value: null }, { label: '保留两者', value: 'rename' }, { label: '覆盖', value: 'overwrite', primary: true }],
        });
        if (choice === null) return false;
        if (choice === 'rename') dest = joinPath(destDir, this._uniqueName(destDir, name.replace(/\.[^.]+$/, ''), extName(name)));
        else if (choice === 'overwrite') this.system.vfs.remove(dest);
      }
      const sizeKb = this.system.vfs.stat(srcPath).size / 1024;
      if (!this.system.canStoreKb(sizeKb)) { this.systemView.toast('存储配额不足', 'error', destDir); return false; }
      this.system.vfs.copy(srcPath, dest, { overwrite: true });
      this.os.notify(this.system, { title: '已粘贴副本', body: `${baseName(srcPath)} → ${dest}`, type: 'success', silent: true });
      this.os.onFileChanged(this.system, dest);
      this.os.saveStateDebounced();
      return true;
    } catch (e) { this.systemView.toast('复制失败：' + e.message, 'error'); return false; }
  }
  async renameSelected() {
    if (this.selected.size !== 1) return;
    const p = [...this.selected][0];
    const cur = baseName(p);
    const val = await this.systemView.modal({
      title: '重命名', message: `位于 ${dirName(p)}`, icon: 'edit',
      input: { value: cur, label: '新名称' },
      buttons: [{ label: '取消', value: null }, { label: '重命名', value: 'ok', primary: true }],
    });
    if (val === null) return;
    const newName = String(val).trim();
    if (!newName || newName === cur) return;
    if (/[\\/]/.test(newName)) { this.systemView.toast('名称不能包含斜杠', 'warning'); return; }
    const to = joinPath(dirName(p), newName);
    try {
      if (this.system.vfs.exists(to)) { this.systemView.toast('同名项目已存在', 'warning'); return; }
      this.system.vfs.rename(p, to);
      this.os.notify(this.system, { title: '已重命名', body: `${cur} → ${newName}`, type: 'success', silent: true });
      this.selected.clear(); this.selected.add(to); this.appState.selected = [to];
      this.refresh();
      this.os.onFileChanged(this.system, to);
      this.os.saveStateDebounced();
    } catch (e) { this.systemView.toast('重命名失败：' + e.message, 'error'); }
  }
  async deleteSelected() {
    const paths = [...this.selected];
    if (!paths.length) return;
    const inTrash = this.currentPath() === '/Trash';
    const purgeMode = this.system.fileSettings.delete_mode === 'purge' || inTrash;
    if (purgeMode) {
      const ok = await this.systemView.modal({
        title: '永久删除？', message: `将永久删除 ${paths.length} 个项目：\n${paths.slice(0, 5).join('\n')}${paths.length > 5 ? '\n…' : ''}\n此操作无法从回收站还原。`, icon: 'trash', danger: true,
        buttons: [{ label: '取消', value: null }, { label: '永久删除', value: 'ok', primary: true, danger: true }],
      });
      if (ok !== 'ok') return;
      for (const p of paths) {
        try { this._removePathRecursive(p); } catch (e) { this.systemView.toast('删除失败：' + e.message, 'error'); }
      }
      this.os.notify(this.system, { title: '已永久删除', body: `${paths.length} 个项目`, type: 'warning', silent: true });
    } else {
      for (const p of paths) {
        try { this._trashOne(p); } catch (e) { this.systemView.toast('删除失败：' + e.message, 'error'); }
      }
      this.os.notify(this.system, { title: '已移入回收站', body: `${paths.length} 个项目 · 可从 /Trash 还原`, type: 'info', silent: true });
    }
    this.selected.clear(); this.appState.selected = [];
    this.refresh();
    this.os.onFileChanged(this.system, this.currentPath());
    this.os.saveStateDebounced();
  }
  _removePathRecursive(p) {
    if (p === '/' || p === this.currentPath()) throw new Error('不能删除当前目录或根目录');
    this.system.vfs.remove(p);
  }
  _trashOne(path) {
    const vfs = this.system.vfs;
    if (path === '/') throw new Error('不能删除根目录');
    const node = vfs.getNode(path);
    if (!node) throw new Error('路径不存在');
    if (path.startsWith('/Trash')) throw new Error('已在回收站中');
    vfs.mkdirp('/Trash');
    const name = baseName(path);
    let tp = joinPath('/Trash', name), i = 2;
    while (vfs.exists(tp)) tp = joinPath('/Trash', name.replace(/(\.[^.]+)?$/, ` (${i++})$1`));
    const sizeKb = vfs._duNode(node) / 1024;
    if (!this.system.canStoreKb(sizeKb)) throw new Error('存储配额不足');
    vfs.copy(path, tp, { overwrite: false });
    const tn = vfs.getNode(tp);
    if (tn) { tn.originalPath = path; tn.trashedAt = Date.now(); }
    vfs.remove(path);
  }
  async restoreSelected() {
    const paths = [...this.selected];
    let restored = 0;
    for (const p of paths) {
      try {
        const n = this.system.vfs.getNode(p);
        if (!n) continue;
        let orig = n.originalPath || joinPath('/Documents', baseName(p));
        const parentDir = dirName(orig);
        if (!this.system.vfs.isDir(parentDir)) this.system.vfs.mkdirp(parentDir);
        let dest = orig;
        if (this.system.vfs.exists(dest)) {
          dest = joinPath(parentDir, this._uniqueName(parentDir, baseName(orig).replace(/(\.[^.]+)?$/, ''), extName(orig)));
        }
        this.system.vfs.copy(p, dest, { overwrite: false });
        this.system.vfs.remove(p);
        restored++;
        this.os.notify(this.system, { title: '已从回收站还原', body: `${baseName(p)} → ${dest}`, type: 'success', silent: true });
      } catch (e) { this.systemView.toast('还原失败：' + e.message, 'error'); }
    }
    if (restored) {
      this.selected.clear(); this.appState.selected = [];
      this.refresh();
      this.os.onFileChanged(this.system, this.currentPath());
      this.os.saveStateDebounced();
    }
  }
  async exportSelected() {
    if (this.selected.size !== 1) { this.systemView.toast('请选择一个文件导出', 'info'); return; }
    const p = [...this.selected][0];
    if (this.system.vfs.isDir(p)) { this.systemView.toast('暂不支持导出文件夹', 'warning'); return; }
    const res = await window.nestedHost.saveFileDialog({ title: '保存到本机', defaultPath: baseName(p), data: this.system.vfs.readFile(p) });
    if (res.ok) {
      this.os.notify(this.system, { title: '已保存到本机', body: res.filePath, type: 'success' });
    } else if (!res.canceled) this.systemView.toast('保存失败：' + (res.error || ''), 'error');
  }
  async importFromLocal() {
    const res = await window.nestedHost.openFileDialog({ title: '从本机导入' });
    if (!res.ok) { if (!res.canceled) this.systemView.toast('导入失败：' + (res.error || ''), 'error'); return; }
    try {
      if (this.currentPath() === '/Trash') { this.systemView.toast('不能导入到回收站', 'warning'); return; }
      const name = this._uniqueName(this.currentPath(), res.name.replace(/\.[^.]+$/, ''), extName(res.name));
      const dest = joinPath(this.currentPath(), name);
      const sizeKb = byteLength(res.data) / 1024;
      if (!this.system.canStoreKb(sizeKb)) { this.systemView.toast('目标系统存储配额不足', 'error'); return; }
      this.system.vfs.writeFile(dest, res.data, { overwrite: false });
      this.os.notify(this.system, { title: '已从本机导入', body: `${res.name} → ${dest}`, type: 'success' });
      this.selected.clear(); this.selected.add(dest); this.appState.selected = [dest];
      this.refresh();
      this.os.onFileChanged(this.system, dest);
      this.os.saveStateDebounced();
    } catch (e) { this.systemView.toast('导入失败：' + e.message, 'error'); }
  }
  clearDropHint() {
    if (this.listEl) this.listEl.classList.remove('drop-target');
    if (this.dropHint) this.dropHint.hidden = true;
  }
  onRestored() { try { this.refresh(); } catch (e) { /* ignore */ } }
  onWindowResized() { /* layout adaptive CSS */ }
  beforeClose() { return true; }
  destroy() { if (this.refreshTimer) clearTimeout(this.refreshTimer); }
}
