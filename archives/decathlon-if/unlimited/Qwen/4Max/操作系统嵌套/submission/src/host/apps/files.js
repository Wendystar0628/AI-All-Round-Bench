'use strict';
// 根系统文件管理器：目录导航、多选、新建/重命名/复制/移动/删除、回收站、本机保存/导入、跨层拖放。
const { el, iconEl } = require('../desktop.js');

class FilesApp {
  constructor(os) {
    this.os = os;
    this.win = null;
    this.path = '/';
    this.selected = new Set();
    this.clip = null; // {mode:'copy'|'cut', items:[{path,name,content,dir}]}
    this.renamePath = null;
    this.dropHighlight = false;
    this._drag = null;
  }
  reset() { this.path = '/'; this.selected.clear(); this.clip = null; if (this.win) { this.os.desktop.removeWin(this.win); this.win = null; } }
  currentPath() { return this.path; }
  setDropHighlight(on) {
    this.dropHighlight = on;
    if (this.win && this.win._list) this.win._list.classList.toggle('drop-over', on);
  }
  open(startPath) {
    if (startPath) this.path = startPath;
    if (this.win) { this.os.desktop.focusWin(this.win.id); this.render(); return; }
    const w = this.os.desktop.createWindow({ appId: 'files', title: '文件管理', w: 720, h: 480 });
    this.win = w;
    const body = el('div', 'app-body');
    const toolbar = el('div', 'app-toolbar');
    const mk = (label, testid, fn, icon) => {
      const b = el('button', 'btn small');
      if (testid) b.dataset.testid = testid;
      if (icon) b.appendChild(iconEl(icon, 13, 'currentColor'));
      b.appendChild(document.createTextNode(label));
      b.onclick = fn;
      toolbar.appendChild(b);
      return b;
    };
    mk('新建文件', 'files-new-file', () => this.newFile(), 'plus');
    mk('新建文件夹', 'files-new-folder', () => this.newFolder(), 'folder');
    mk('打开', 'files-open', () => this.openSelected(), 'file');
    mk('复制', 'files-copy', () => this.copySel('copy'), 'copy');
    mk('剪切', null, () => this.copySel('cut'), 'copy');
    mk('粘贴', 'files-paste', () => this.paste(), 'paste');
    mk('重命名', null, () => this.startRename(), 'edit');
    mk('删除', null, () => this.deleteSel(), 'trash');
    mk('保存到本机', null, () => this.exportHost(), 'download');
    mk('从本机导入', null, () => this.importHost(), 'upload');
    const main = el('div');
    main.style.cssText = 'flex:1;display:flex;overflow:hidden;';
    const nav = el('div');
    nav.style.cssText = 'width:150px;border-right:1px solid var(--line);padding:8px;overflow:auto;flex:0 0 150px;';
    const right = el('div');
    right.style.cssText = 'flex:1;display:flex;flex-direction:column;overflow:hidden;';
    const pathbar = el('div', 'app-toolbar');
    pathbar.style.borderBottom = '1px solid var(--line)';
    const pathInput = el('input', 'field files-path');
    pathInput.dataset.testid = 'files-path';
    pathInput.style.flex = '1';
    pathInput.addEventListener('keydown', e => { if (e.key === 'Enter') { this.navigate(pathInput.value); } e.stopPropagation(); });
    pathbar.appendChild(pathInput);
    const list = el('div', 'files-list');
    list.dataset.testid = 'files-list';
    const status = el('div', 'files-status');
    right.append(pathbar, list, status);
    main.append(nav, right);
    body.append(toolbar, main);
    w.contentEl.appendChild(body);
    w._list = list; w._nav = nav; w._path = pathInput; w._status = status;
    w.onClose = () => { this.win = null; };
    this.render();
  }
  navItems() {
    return [
      { label: '此系统', path: '/', icon: 'cpu' },
      { label: '文档', path: '/Documents', icon: 'folder' },
      { label: '下载', path: '/Downloads', icon: 'download' },
      { label: '演示资源', path: '/Demo', icon: 'file-scene' },
      { label: '回收站', path: '/回收站', icon: 'trash' }
    ];
  }
  render() {
    if (!this.win) return;
    const { _nav, _path, _list, _status } = this.win;
    _path.value = this.path;
    _nav.innerHTML = '';
    for (const it of this.navItems()) {
      const b = el('button', 'ctx-item');
      b.dataset.testid = 'files-nav';
      b.dataset.filePath = it.path;
      b.style.display = 'flex'; b.style.alignItems = 'center'; b.style.gap = '7px';
      b.appendChild(iconEl(it.icon, 15, it.path === this.path ? '#f5b942' : '#9aa0b8'));
      b.appendChild(document.createTextNode(it.label));
      if (it.path === this.path) b.style.background = 'rgba(139,92,246,0.2)';
      b.onclick = () => this.navigate(it.path);
      _nav.appendChild(b);
    }
    _list.innerHTML = '';
    const items = this.listDir(this.path);
    for (const it of items) {
      const row = el('div', 'files-row' + (this.selected.has(it.path) ? ' selected' : ''));
      row.dataset.testid = 'files-item';
      row.dataset.filePath = it.path;
      row.appendChild(iconEl(this.iconFor(it), 17, it.dir ? '#f5b942' : '#9aa0b8', '#8b5cf6'));
      const nm = el('span', 'fname');
      if (this.renamePath === it.path) {
        const inp = el('input', 'field');
        inp.value = it.name;
        inp.style.flex = '1';
        inp.onclick = e => e.stopPropagation();
        inp.addEventListener('keydown', e => {
          e.stopPropagation();
          if (e.key === 'Enter') this.commitRename(it.path, inp.value);
          if (e.key === 'Escape') { this.renamePath = null; this.render(); }
        });
        inp.addEventListener('blur', () => { if (this.renamePath === it.path) this.commitRename(it.path, inp.value); });
        nm.appendChild(inp);
        setTimeout(() => { inp.focus(); inp.select(); }, 0);
      } else nm.textContent = it.name;
      const sz = el('span', 'fsize');
      sz.textContent = it.dir ? '—' : it.size + ' B';
      row.append(nm, sz);
      row.addEventListener('pointerdown', e => {
        if (e.target.tagName === 'INPUT') return;
        e.preventDefault();
        this.select(it.path, e.ctrlKey, e.shiftKey, items);
        this._drag = { path: it.path, name: it.name, dir: it.dir, sx: e.clientX, sy: e.clientY, started: false };
        const move = ev => {
          if (!this._drag || this._drag.started) return;
          if (Math.abs(ev.clientX - this._drag.sx) + Math.abs(ev.clientY - this._drag.sy) > 8 && !this._drag.dir) {
            this._drag.started = true;
            const f = this.os.rootFS[it.path];
            if (f) {
              this.os.fileDrag = { files: [{ name: it.name, content: f.content }], sourceSystemId: 'outer', sourcePid: 0 };
              this.os.beginFileDrag();
              this.os.desktop.showDragGhost(it.name, ev.clientX, ev.clientY);
            }
          }
        };
        const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); this._drag = null; };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });
      row.addEventListener('dblclick', () => this.openItem(it));
      row.addEventListener('contextmenu', e => {
        e.preventDefault(); e.stopPropagation();
        this.select(it.path, false, false, items);
        this.os.desktop.contextMenu(e.clientX, e.clientY, [
          { label: '打开', fn: () => this.openItem(it) },
          { label: '复制', fn: () => this.copySel('copy') },
          { label: '剪切', fn: () => this.copySel('cut') },
          { label: '重命名', fn: () => this.startRename() },
          { label: this.path === '/回收站' ? '恢复' : '删除', fn: () => this.path === '/回收站' ? this.restoreSel() : this.deleteSel() },
          { label: '保存到本机', fn: () => this.exportHost() }
        ]);
      });
      _list.appendChild(row);
    }
    if (!items.length) {
      const empty = el('div');
      empty.style.cssText = 'padding:30px;text-align:center;color:var(--fg2);font-size:12.5px;';
      empty.textContent = this.path === '/回收站' ? '回收站为空' : '空目录';
      _list.appendChild(empty);
    }
    _status.textContent = items.length + ' 项 · 已选 ' + this.selected.size + ' · ' + this.path + (this.dropHighlight ? ' · 释放以传递文件' : '');
  }
  listDir(p) {
    const fs = this.os.rootFS;
    const out = [];
    for (const k of Object.keys(fs)) {
      if (k !== p && this.os.parentPath(k) === p) {
        if (p === '/回收站' && this.os.baseName(k) === '.trashmeta') continue;
        out.push({ name: this.os.baseName(k), path: k, dir: fs[k].dir, size: fs[k].content.length });
      }
    }
    out.sort((a, b) => (b.dir - a.dir) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    return out;
  }
  iconFor(it) {
    if (it.dir) return 'folder';
    if (it.name.endsWith('.os')) return 'file-code';
    if (it.name.endsWith('.sheet')) return 'file-sheet';
    if (it.name.endsWith('.scene')) return 'file-scene';
    if (it.name.endsWith('.flightrec') || it.name.endsWith('.ossnap')) return 'snapshot';
    return 'file-text';
  }
  navigate(p) {
    p = this.os.normPath(p);
    if (p !== '/' && (!this.os.rootFS[p] || !this.os.rootFS[p].dir)) { this.os.notifyRoot('文件管理', '目录不存在: ' + p); return; }
    this.path = p; this.selected.clear(); this.renamePath = null; this.render();
  }
  select(path, ctrl, shift, items) {
    if (shift && this._anchor) {
      const ia = items.findIndex(x => x.path === this._anchor);
      const ib = items.findIndex(x => x.path === path);
      if (ia >= 0 && ib >= 0) {
        this.selected.clear();
        for (let i = Math.min(ia, ib); i <= Math.max(ia, ib); i++) this.selected.add(items[i].path);
      }
    } else if (ctrl) {
      if (this.selected.has(path)) this.selected.delete(path); else this.selected.add(path);
      this._anchor = path;
    } else { this.selected.clear(); this.selected.add(path); this._anchor = path; }
    this.render();
  }
  openItem(it) {
    if (it.dir) { this.navigate(it.path); return; }
    this.openPath(it.path);
  }
  openPath(p) {
    if (p.endsWith('.sheet')) this.os.apps.spreadsheet.openFile(p);
    else if (p.endsWith('.scene') || p.endsWith('.flightrec')) this.os.notifyRoot('场景文件', '直升机场景请在子系统的播放器中打开（系统管理 → 新建子系统）');
    else this.os.apps.editor.openFile(p);
  }
  openSelected() {
    const first = Array.from(this.selected)[0];
    if (!first) { this.os.notifyRoot('文件管理', '请先选择文件'); return; }
    const it = { path: first, dir: this.os.rootFS[first].dir, name: this.os.baseName(first) };
    this.openItem(it);
  }
  newFile() {
    let name = '新建文件.txt', n = 1;
    while (this.os.rootFS[this.join(name)]) { name = '新建文件' + (++n) + '.txt'; }
    const p = this.join(name);
    this.os.rootFS[p] = { dir: false, content: '' };
    this.os.onRootFSChanged();
    this.os.notifyRoot('文件操作', '已新建 ' + p);
    this.selected.clear(); this.selected.add(p); this.renamePath = p; this.render();
  }
  newFolder() {
    let name = '新建文件夹', n = 1;
    while (this.os.rootFS[this.join(name)]) { name = '新建文件夹' + (++n); }
    const p = this.join(name);
    this.os.rootEnsureDir(p);
    this.os.onRootFSChanged();
    this.os.notifyRoot('文件操作', '已新建 ' + p);
    this.selected.clear(); this.selected.add(p); this.renamePath = p; this.render();
  }
  join(name) { return this.path === '/' ? '/' + name : this.path + '/' + name; }
  startRename() {
    const first = Array.from(this.selected)[0];
    if (!first) { this.os.notifyRoot('文件管理', '请选择一项重命名'); return; }
    this.renamePath = first; this.render();
  }
  commitRename(oldPath, newName) {
    this.renamePath = null;
    newName = (newName || '').trim();
    if (!newName) { this.render(); return; }
    const dst = this.os.parentPath(oldPath) === '/' ? '/' + newName : this.os.parentPath(oldPath) + '/' + newName;
    if (dst === oldPath) { this.render(); return; }
    if (this.os.rootFS[dst]) { this.os.notifyRoot('文件管理', '目标已存在: ' + newName); this.render(); return; }
    const fs = this.os.rootFS;
    for (const k of Object.keys(fs)) {
      if (k === oldPath) { fs[dst] = fs[k]; delete fs[k]; }
      else if (k.startsWith(oldPath + '/')) { fs[dst + k.slice(oldPath.length)] = fs[k]; delete fs[k]; }
    }
    this.os.onRootFSChanged();
    this.selected.clear(); this.selected.add(dst); this.render();
  }
  copySel(mode) {
    if (!this.selected.size) { this.os.notifyRoot('文件管理', '请先选择文件'); return; }
    const items = [];
    for (const p of this.selected) {
      const f = this.os.rootFS[p];
      if (f && !f.dir) items.push({ path: p, name: this.os.baseName(p), content: f.content, dir: false });
    }
    this.clip = { mode, items };
    this.os.notifyRoot('文件管理', (mode === 'copy' ? '已复制 ' : '已剪切 ') + items.length + ' 项');
  }
  paste() {
    if (!this.clip || !this.clip.items.length) { this.os.notifyRoot('文件管理', '剪贴板为空'); return; }
    for (const it of this.clip.items) {
      let dst = this.join(it.name);
      if (this.os.rootFS[dst]) { this.os.notifyRoot('文件管理', '目标已存在: ' + it.name); continue; }
      this.os.rootFS[dst] = { dir: false, content: it.content };
      if (this.clip.mode === 'cut') {
        delete this.os.rootFS[it.path];
      }
    }
    if (this.clip.mode === 'cut') this.clip = null;
    this.os.onRootFSChanged();
    this.os.notifyRoot('文件操作', '已粘贴到 ' + this.path);
    this.render();
  }
  trashMeta() {
    const f = this.os.rootFS['/回收站/.trashmeta'];
    if (f) { try { return JSON.parse(f.content); } catch (e) { } }
    return {};
  }
  saveTrashMeta(m) { this.os.rootFS['/回收站/.trashmeta'] = { dir: false, content: JSON.stringify(m) }; }
  deleteSel() {
    if (!this.selected.size) { this.os.notifyRoot('文件管理', '请先选择文件'); return; }
    this.os.rootEnsureDir('/回收站');
    const meta = this.trashMeta();
    let count = 0;
    for (const p of Array.from(this.selected)) {
      if (p.startsWith('/回收站')) { // 回收站内彻底删除
        for (const k of Object.keys(this.os.rootFS)) if (k === p || k.startsWith(p + '/')) delete this.os.rootFS[k];
        count++; continue;
      }
      const name = this.os.baseName(p);
      let tname = name, n = 1;
      while (this.os.rootFS['/回收站/' + tname]) { tname = name + '.' + (++n); }
      const tp = '/回收站/' + tname;
      const isDir = this.os.rootFS[p].dir;
      for (const k of Object.keys(this.os.rootFS)) {
        if (k === p) { this.os.rootFS[tp] = this.os.rootFS[k]; delete this.os.rootFS[k]; }
        else if (k.startsWith(p + '/')) { this.os.rootFS[tp + k.slice(p.length)] = this.os.rootFS[k]; delete this.os.rootFS[k]; }
      }
      meta[tname] = { orig: p, dir: isDir };
      count++;
    }
    this.saveTrashMeta(meta);
    this.selected.clear();
    this.os.onRootFSChanged();
    this.os.notifyRoot('文件操作', '已删除 ' + count + ' 项到回收站');
    this.render();
  }
  restoreSel() {
    const meta = this.trashMeta();
    let count = 0;
    for (const p of Array.from(this.selected)) {
      const name = this.os.baseName(p);
      const m = meta[name];
      if (!m) continue;
      let dst = m.orig;
      if (this.os.rootFS[dst]) { this.os.notifyRoot('文件管理', '原位置已存在: ' + dst); continue; }
      this.os.rootEnsureDir(this.os.parentPath(dst));
      for (const k of Object.keys(this.os.rootFS)) {
        if (k === p) { this.os.rootFS[dst] = this.os.rootFS[k]; delete this.os.rootFS[k]; }
        else if (k.startsWith(p + '/')) { this.os.rootFS[dst + k.slice(p.length)] = this.os.rootFS[k]; delete this.os.rootFS[k]; }
      }
      delete meta[name];
      count++;
    }
    this.saveTrashMeta(meta);
    this.selected.clear();
    this.os.onRootFSChanged();
    this.os.notifyRoot('文件操作', '已恢复 ' + count + ' 项');
    this.render();
  }
  exportHost() {
    const first = Array.from(this.selected)[0];
    if (!first) { this.os.notifyRoot('文件管理', '请选择一个文件保存到本机'); return; }
    const f = this.os.rootFS[first];
    if (!f || f.dir) { this.os.notifyRoot('文件管理', '请选择文件（非目录）'); return; }
    this.os.hostBridge.saveFile({ defaultPath: this.os.baseName(first), content: f.content, title: '保存到本机' })
      .then(r => { this.os.notifyRoot('保存到本机', r.ok ? '已保存: ' + r.path : (r.error || '已取消')); });
  }
  importHost() {
    this.os.hostBridge.openFile({ title: '从本机导入' }).then(r => {
      if (!r.ok) { if (r.error) this.os.notifyRoot('导入失败', r.error); return; }
      let dst = this.join(r.name);
      if (this.os.rootFS[dst]) { this.os.notifyRoot('文件管理', '目标已存在: ' + r.name); return; }
      this.os.rootFS[dst] = { dir: false, content: r.content };
      this.os.onRootFSChanged();
      this.os.notifyRoot('文件操作', '已导入 ' + r.name);
      this.render();
    });
  }
  receiveDrop(files, targetPath) {
    const prevPath = this.path;
    if (targetPath) this.path = targetPath;
    let ok = 0;
    for (const f of files) {
      const dst = this.join(f.name);
      if (this.os.rootFS[dst]) {
        this.os.desktop.confirm('文件已存在', '覆盖 ' + dst + '？', () => {
          this.os.rootFS[dst] = { dir: false, content: f.content };
          this.os.onRootFSChanged(); this.render();
        }, '覆盖');
        continue;
      }
      this.os.rootFS[dst] = { dir: false, content: f.content };
      ok++;
    }
    this.os.onRootFSChanged();
    this.os.notifyRoot('跨层传递', '已接收 ' + ok + ' 个文件到 ' + this.path);
    this.render();
    this.path = prevPath === targetPath ? this.path : this.path;
  }
}

module.exports = { FilesApp };
