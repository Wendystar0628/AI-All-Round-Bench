/* Nested OS — 根系统应用注册表 + 文件管理器 + 编辑器 + 控制台 + 帮助 */
(function () {
'use strict';
const Host = window.Host;
const { Icons, FS, WM, Notifications, UI, Clipboard, Settings } = Host;

const Apps = Host.Apps = {
  _registry: {},
  _instances: {},
  register(def) { this._registry[def.appId] = def; },
  list() {
    return Object.values(this._registry)
      .filter(d => !d.hidden)
      .map(d => ({ appId: d.appId, name: d.name, icon: typeof d.icon === 'function' ? d.icon() : d.icon, keywords: d.keywords || '' }))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh'));
  },
  get(appId) { return this._registry[appId]; },
  launch(appId, args) {
    const def = this._registry[appId];
    if (!def) { UI.toast('无法打开', '未知应用: ' + appId); return null; }
    if (def.singleton !== false) {
      const existing = (WM.windowsOfApp(appId))[0];
      if (existing) {
        if (existing.minimized) WM.restore(existing);
        WM.focusWindow(existing);
        if (def.onReopen) def.onReopen(existing, args);
        return existing;
      }
    }
    return def.launch(args || {});
  }
};

// 按类型打开文件
Host.openPath = function (path, args) {
  args = args || {};
  const node = FS.getNode(path);
  if (!node) { UI.toast('无法打开', '路径不存在: ' + path); return; }
  if (node.type === 'dir') { Apps.launch('files', { path }); return; }
  const ext = (path.split('.').pop() || '').toLowerCase();
  if (ext === 'sheet') Apps.launch('spreadsheet', { path });
  else if (ext === 'nx' || ext === 'txt' || ext === 'md' || ext === 'json' || ext === 'log' || ext === 'scene') Apps.launch('editor', { path });
  else Apps.launch('editor', { path });
};

// 粘贴文件到目录
Host.pasteFilesTo = function (dir) {
  const cb = Clipboard.get();
  if (!cb || !cb.extra || !cb.extra.files) { UI.toast('粘贴', '剪贴板中没有文件'); return; }
  for (const src of cb.extra.files) {
    const name = FS.baseName(src);
    let dst = FS.join(dir, name);
    if (FS.exists(dst)) {
      const base = name.replace(/(\.[^.]+)?$/, '');
      const ext = (name.match(/\.[^.]+$/) || [''])[0];
      let i = 1;
      while (FS.exists(FS.join(dir, base + ' - 副本' + (i > 1 ? i : '') + ext))) i++;
      dst = FS.join(dir, base + ' - 副本' + (i > 1 ? i : '') + ext);
    }
    if (cb.extra.op === 'cut') {
      const r = FS.move(src, dst);
      if (!r.ok) UI.toast('移动失败', r.error);
    } else {
      const r = FS.copy(src, dst);
      if (!r.ok) UI.toast('复制失败', r.error);
    }
  }
  if (cb.extra.op === 'cut') Clipboard.set('', null);
};

// ================= 文件管理器 =================
Apps.register({
  appId: 'files', name: '文件管理器', icon: Icons.get('files'), keywords: 'file explorer 资源管理器',
  singleton: false,
  launch(args) {
    const state = {
      path: (args && args.path) || '/Documents',
      selected: new Set(),
      clipboard: null
    };
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;flex-direction:column;height:100%;';

    // 工具栏
    const toolbar = document.createElement('div');
    toolbar.className = 'toolbar';
    const mkBtn = (label, testid, fn, title) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (testid) b.dataset.testid = testid;
      if (title) b.title = title;
      b.addEventListener('click', fn);
      return b;
    };
    const upBtn = mkBtn('↑', null, () => navigate(FS.parent(state.path)), '上一级');
    const pathInput = document.createElement('input');
    pathInput.dataset.testid = 'files-path';
    pathInput.style.flex = '1';
    pathInput.value = state.path;
    pathInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') navigate(pathInput.value); });
    toolbar.appendChild(upBtn);
    toolbar.appendChild(pathInput);
    toolbar.appendChild(mkBtn('转到', null, () => navigate(pathInput.value)));
    toolbar.appendChild(mkBtn('新建文件', 'files-new-file', () => newFile()));
    toolbar.appendChild(mkBtn('新建文件夹', 'files-new-folder', () => newFolder()));
    toolbar.appendChild(mkBtn('打开', 'files-open', () => openSelected()));
    toolbar.appendChild(mkBtn('复制', 'files-copy', () => copySelected('copy')));
    toolbar.appendChild(mkBtn('剪切', null, () => copySelected('cut')));
    toolbar.appendChild(mkBtn('粘贴', 'files-paste', () => { Host.pasteFilesTo(state.path); render(); }));
    toolbar.appendChild(mkBtn('删除', null, () => deleteSelected()));
    toolbar.appendChild(mkBtn('刷新', null, () => render()));
    content.appendChild(toolbar);

    const body = document.createElement('div');
    body.style.cssText = 'flex:1;display:flex;min-height:0;';
    // 左侧导航
    const nav = document.createElement('div');
    nav.style.cssText = 'width:150px;border-right:1px solid var(--border);overflow-y:auto;padding:6px;font-size:12.5px;';
    const navItems = [
      { label: '文档', path: '/Documents', icon: 'folder' },
      { label: '下载', path: '/Download', icon: 'folder' },
      { label: '桌面', path: '/Desktop', icon: 'folder' },
      { label: '演示', path: '/Demo', icon: 'folder' },
      { label: '系统', path: '/System', icon: 'settings' },
      { label: '程序', path: '/Programs', icon: 'file-code' },
      { label: '回收站', path: '/Recycle', icon: 'recycle' }
    ];
    for (const ni of navItems) {
      const el = document.createElement('div');
      el.className = 'ctx-item';
      el.dataset.testid = 'files-nav';
      el.dataset.filePath = ni.path;
      el.style.cssText = 'display:flex;align-items:center;gap:7px;padding:6px 8px;';
      const img = document.createElement('img'); img.src = Icons.get(ni.icon); img.style.width = '16px'; img.style.height = '16px';
      const span = document.createElement('span'); span.textContent = ni.label;
      el.appendChild(img); el.appendChild(span);
      el.addEventListener('click', () => navigate(ni.path));
      nav.appendChild(el);
    }
    body.appendChild(nav);
    // 文件列表
    const listWrap = document.createElement('div');
    listWrap.style.cssText = 'flex:1;overflow-y:auto;position:relative;';
    const list = document.createElement('div');
    list.dataset.testid = 'files-list';
    list.style.cssText = 'display:flex;flex-direction:column;padding:4px;';
    listWrap.appendChild(list);
    body.appendChild(listWrap);
    content.appendChild(body);

    // 状态栏
    const status = document.createElement('div');
    status.className = 'statusbar';
    content.appendChild(status);

    function navigate(p) {
      p = FS.normalize(p);
      if (!FS.isDir(p)) { UI.toast('无法进入', '不是目录: ' + p); return; }
      state.path = p;
      state.selected.clear();
      pathInput.value = p;
      render();
    }

    function render() {
      list.innerHTML = '';
      const items = FS.list(state.path) || [];
      // 回收站特殊显示
      if (state.path === '/Recycle') {
        const rc = FS.recycleList();
        if (!rc.length) list.innerHTML = '<div class="dim" style="padding:20px;text-align:center">回收站为空</div>';
        for (const it of rc) {
          list.appendChild(makeRow(it.name + '（原位置: ' + it.origPath + '）', Icons.get('recycle'), 'recycle-item', it.name, true));
        }
        status.textContent = rc.length + ' 个项目';
        return;
      }
      if (!items.length) list.innerHTML = '<div class="dim" style="padding:20px;text-align:center">此文件夹为空</div>';
      for (const it of items) {
        const st = FS.stat(it.path);
        const sizeText = it.type === 'dir' ? (st.count || 0) + ' 项' : formatSize(st.size);
        const row = makeRow(it.name, Icons.fileIcon(it.path, it.type === 'dir'), it.type, it.path, false, sizeText, it);
        list.appendChild(row);
      }
      status.textContent = items.length + ' 个项目 · 已用存储 ' + formatSize(FS.usage());
    }

    function makeRow(name, icon, type, path, isRecycle, sizeText, item) {
      const row = document.createElement('div');
      row.dataset.testid = 'files-item';
      row.dataset.filePath = path;
      row.style.cssText = 'display:flex;align-items:center;gap:9px;padding:5px 9px;border-radius:6px;font-size:12.5px;cursor:default;border:1px solid transparent;';
      const img = document.createElement('img'); img.src = icon; img.style.width = '20px'; img.style.height = '20px'; img.draggable = false;
      const nameSpan = document.createElement('span'); nameSpan.textContent = name; nameSpan.style.flex = '1';
      nameSpan.style.overflow = 'hidden'; nameSpan.style.textOverflow = 'ellipsis'; nameSpan.style.whiteSpace = 'nowrap';
      row.appendChild(img); row.appendChild(nameSpan);
      if (sizeText) { const s = document.createElement('span'); s.className = 'dim'; s.style.fontSize = '11px'; s.textContent = sizeText; row.appendChild(s); }
      const selected = state.selected.has(path);
      if (selected) { row.style.background = 'rgba(79,195,247,0.18)'; row.style.borderColor = 'var(--accent)'; }
      row.addEventListener('click', (e) => {
        if (isRecycle) return;
        if (e.ctrlKey || e.metaKey) {
          if (state.selected.has(path)) state.selected.delete(path); else state.selected.add(path);
        } else if (e.shiftKey && state._lastPath) {
          // 范围选择
          const items = FS.list(state.path) || [];
          const i1 = items.findIndex(i => i.path === state._lastPath);
          const i2 = items.findIndex(i => i.path === path);
          if (i1 >= 0 && i2 >= 0) {
            for (let i = Math.min(i1, i2); i <= Math.max(i1, i2); i++) state.selected.add(items[i].path);
          }
        } else {
          state.selected.clear();
          state.selected.add(path);
          state._lastPath = path;
        }
        render();
      });
      row.addEventListener('dblclick', () => {
        if (isRecycle) {
          UI.confirm('恢复文件', '将「' + name + '」恢复到原位置？', { okLabel: '恢复' }).then(r => {
            if (r === 'ok') {
              const res = FS.recycleRestore(path);
              if (res.ok) Notifications.notify({ title: '已恢复', body: res.path, source: 'outer' });
              else UI.toast('恢复失败', res.error);
              render();
            }
          });
          return;
        }
        if (type === 'dir') navigate(path);
        else Host.openPath(path);
      });
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (isRecycle) {
          UI.ctxMenu(e.clientX, e.clientY, [
            { label: '恢复', action: () => { const r = FS.recycleRestore(path); if (r.ok) Notifications.notify({ title: '已恢复', body: r.path, source: 'outer' }); render(); } },
            { label: '彻底删除', action: () => { FS.del('/Recycle/' + path, { recycle: false }); render(); } }
          ]);
          return;
        }
        if (!state.selected.has(path)) { state.selected.clear(); state.selected.add(path); render(); }
        rowCtxMenu(e.clientX, e.clientY);
      });
      // 拖出
      row.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || isRecycle) return;
        const startX = e.clientX, startY = e.clientY;
        let started = false;
        const onMove = (ev) => {
          if (started) return;
          if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) > 6) {
            started = true;
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            const paths = state.selected.has(path) ? [...state.selected] : [path];
            Host.Drag.start({
              paths: paths.map(p => ({ path: p, name: FS.baseName(p), type: FS.isDir(p) ? 'dir' : 'file' })),
              sourceSystem: 'outer',
              sourceLabel: paths.length + ' 个项目'
            });
          }
        };
        const onUp = () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
      return row;
    }

    function rowCtxMenu(x, y) {
      const paths = [...state.selected];
      const one = paths.length === 1 ? paths[0] : null;
      UI.ctxMenu(x, y, [
        { label: '打开', disabled: !one, action: () => openSelected() },
        { label: '重命名', disabled: !one, action: async () => {
          const name = await UI.prompt('重命名', '新名称', FS.baseName(one));
          if (name) { const r = FS.rename(one, name); if (!r.ok) UI.toast('重命名失败', r.error); render(); }
        } },
        { label: '复制', action: () => copySelected('copy') },
        { label: '剪切', action: () => copySelected('cut') },
        { label: '粘贴', action: () => { Host.pasteFilesTo(state.path); render(); } },
        { sep: true },
        { label: '删除（移入回收站）', action: () => deleteSelected() },
        { sep: true },
        { label: '导出到本机…', disabled: !one || FS.isDir(one), action: () => exportToLocal(one) },
        { label: '从本机导入…', action: () => importFromLocal() },
        { label: '属性', disabled: !one, action: () => {
          const st = FS.stat(one);
          UI.confirm('属性', one + '\n类型: ' + st.type + '\n大小: ' + formatSize(st.size), { cancel: false, okLabel: '关闭' });
        } }
      ]);
    }

    function openSelected() {
      const paths = [...state.selected];
      if (!paths.length) return;
      for (const p of paths.slice(0, 5)) {
        if (FS.isDir(p)) navigate(p);
        else Host.openPath(p);
      }
    }
    function copySelected(op) {
      const paths = [...state.selected];
      if (!paths.length) return;
      Clipboard.set('', { files: paths, op });
      UI.toast(op === 'cut' ? '已剪切' : '已复制', paths.length + ' 个项目');
    }
    async function deleteSelected() {
      const paths = [...state.selected];
      if (!paths.length) return;
      const r = await UI.confirm('删除', '将 ' + paths.length + ' 个项目移入回收站？', { okLabel: '删除', yesNo: false });
      if (r !== 'ok') return;
      for (const p of paths) FS.del(p);
      Notifications.notify({ title: '文件已删除', body: paths.length + ' 个项目已移入回收站', source: 'outer' });
      state.selected.clear();
      render();
    }
    async function newFile() {
      const name = await UI.prompt('新建文件', '文件名', '新建文本文件.txt', { testid: 'files-new-file-input' });
      if (!name) return;
      const r = FS.write(FS.join(state.path, name), '');
      if (!r.ok) UI.toast('新建失败', r.error);
      render();
    }
    async function newFolder() {
      const name = await UI.prompt('新建文件夹', '文件夹名', '新建文件夹');
      if (!name) return;
      const r = FS.mkdir(FS.join(state.path, name));
      if (!r.ok) UI.toast('新建失败', r.error);
      render();
    }
    async function exportToLocal(path) {
      const content = FS.read(path);
      if (content === null) return;
      const r = await window.hostAPI.dialogSave(FS.baseName(path), content);
      if (r && !r.__error) Notifications.notify({ title: '已导出', body: String(r), source: 'outer' });
      else if (r && r.__error) UI.toast('导出失败', r.__error);
    }
    async function importFromLocal() {
      const r = await window.hostAPI.dialogOpen([]);
      if (!r) return;
      if (r.__error) { UI.toast('导入失败', r.__error); return; }
      const name = r.path.split(/[\\/]/).pop();
      const wr = FS.write(FS.join(state.path, name), r.content);
      if (wr.ok) Notifications.notify({ title: '已导入', body: name, source: 'outer' });
      else UI.toast('导入失败', wr.error);
      render();
    }

    // 跨层拖放：接收来自子系统的文件
    content.addEventListener('dragover', (e) => e.preventDefault());
    Host.registerDropTarget && Host.registerDropTarget({
      el: listWrap,
      systemId: 'outer',
      getDir: () => state.path,
      onDrop: async (paths, sourceSystem) => {
        for (const p of paths) {
          if (sourceSystem === 'outer') {
            const name = FS.baseName(p.path);
            let dst = FS.join(state.path, name);
            if (FS.exists(dst)) dst = FS.join(state.path, name + '.副本');
            if (p.type === 'dir') { UI.toast('拖放', '暂不支持跨系统拖放整个目录'); continue; }
            const r = FS.copy(p.path, dst);
            if (!r.ok) UI.toast('拖放失败', r.error);
          } else {
            // 来自子系统：通过载体管理器取回内容
            const data = await Host.Carriers.fetchRemoteFile(sourceSystem, p.path);
            if (data === null || data === undefined) { UI.toast('拖放失败', '无法读取 ' + p.path); continue; }
            const name = FS.baseName(p.path);
            let dst = FS.join(state.path, name);
            if (FS.exists(dst)) dst = FS.join(state.path, name + '.副本');
            FS.write(dst, data);
            Notifications.notify({ title: '已接收文件', body: name + ' 来自 ' + sourceSystem, source: 'outer' });
          }
        }
        render();
      }
    });

    render();
    const win = WM.createWindow({
      appId: 'files', title: '文件管理器 — ' + state.path, icon: Icons.get('files'),
      w: 760, h: 480, contentEl: content,
      onClose: () => { Host.unregisterDropTarget && Host.unregisterDropTarget(listWrap); }
    });
    const origRender = render;
    render = function () { origRender(); WM.setTitle(win, '文件管理器 — ' + state.path); };
    render();
    return win;
  }
});

function formatSize(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}
Host.formatSize = formatSize;

// ================= 文本与程序编辑器 =================
Apps.register({
  appId: 'editor', name: '文本与程序编辑器', icon: Icons.get('editor'), keywords: 'editor notepad 代码 程序',
  singleton: false,
  launch(args) {
    const state = { path: (args && args.path) || null, dirty: false };
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;flex-direction:column;height:100%;';
    const toolbar = document.createElement('div');
    toolbar.className = 'toolbar';
    const nameInput = document.createElement('input');
    nameInput.dataset.testid = 'editor-filename';
    nameInput.style.flex = '1';
    nameInput.placeholder = '文件路径，如 /Documents/note.txt 或 /System/inner-1/kernel.nx';
    nameInput.value = state.path || '';
    const openBtn = document.createElement('button'); openBtn.textContent = '打开';
    openBtn.addEventListener('click', () => openPath(nameInput.value));
    const saveBtn = document.createElement('button'); saveBtn.textContent = '保存'; saveBtn.dataset.testid = 'editor-save'; saveBtn.className = 'primary';
    saveBtn.addEventListener('click', () => save());
    const newBtn = document.createElement('button'); newBtn.textContent = '新建';
    newBtn.addEventListener('click', () => { state.path = null; state.dirty = false; ta.value = ''; nameInput.value = ''; updateTitle(); });
    const runBtn = document.createElement('button'); runBtn.textContent = '运行程序';
    runBtn.title = '运行 Nexus 程序（.nx）';
    runBtn.addEventListener('click', () => runProgram());
    toolbar.appendChild(nameInput);
    toolbar.appendChild(openBtn);
    toolbar.appendChild(saveBtn);
    toolbar.appendChild(newBtn);
    toolbar.appendChild(runBtn);
    content.appendChild(toolbar);
    const ta = document.createElement('textarea');
    ta.dataset.testid = 'editor-text';
    ta.spellcheck = false;
    ta.style.cssText = 'flex:1;width:100%;resize:none;border:none;border-radius:0;padding:12px;font-family:var(--mono);font-size:13px;line-height:1.6;background:rgba(0,0,0,0.25);color:var(--text);outline:none;white-space:pre;';
    ta.addEventListener('input', () => { state.dirty = true; updateTitle(); });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = ta.selectionStart, en = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(en);
        ta.selectionStart = ta.selectionEnd = s + 2;
        state.dirty = true;
      }
    });
    content.appendChild(ta);
    const status = document.createElement('div');
    status.className = 'statusbar';
    content.appendChild(status);

    function updateTitle() {
      if (!win) return;
      WM.setTitle(win, (state.dirty ? '● ' : '') + '编辑器 — ' + (state.path || '未命名'));
      status.textContent = (state.path || '未命名') + (state.dirty ? '（未保存）' : '') + ' · ' + ta.value.length + ' 字符';
    }
    function openPath(p) {
      p = FS.normalize(p);
      if (state.dirty) {
        UI.confirm('未保存的修改', '当前文件有未保存的修改，打开另一文件前要保存吗？', { yesNo: true, okLabel: '保存', noLabel: '放弃', cancelLabel: '取消' }).then(r => {
          if (r === 'cancel') return;
          if (r === 'ok') { if (!save()) return; }
          doOpen(p);
        });
        return;
      }
      doOpen(p);
    }
    function doOpen(p) {
      const content2 = FS.read(p);
      if (content2 === null) { UI.toast('打开失败', '文件不存在: ' + p); return; }
      state.path = p;
      state.dirty = false;
      ta.value = content2;
      nameInput.value = p;
      updateTitle();
    }
    function save() {
      let p = state.path || nameInput.value;
      if (!p) { UI.toast('保存失败', '请先填写文件路径'); return false; }
      p = FS.normalize(p);
      FS.ensureDir(FS.parent(p));
      const r = FS.write(p, ta.value);
      if (!r.ok) { UI.toast('保存失败', r.error); return false; }
      state.path = p;
      state.dirty = false;
      nameInput.value = p;
      updateTitle();
      Notifications.notify({ title: '文件已保存', body: p, source: 'outer' });
      return true;
    }
    function runProgram() {
      let p = state.path || nameInput.value;
      if (!p) { UI.toast('运行失败', '请先填写程序文件路径'); return; }
      p = FS.normalize(p);
      if (state.dirty) { if (!save()) return; }
      if (!FS.isFile(p)) { UI.toast('运行失败', '文件不存在: ' + p); return; }
      Host.RootPrograms.runFile(p);
    }

    const win = WM.createWindow({
      appId: 'editor', title: '编辑器', icon: Icons.get('editor'),
      w: 720, h: 520, contentEl: content,
      onClose: () => {
        if (state.dirty) {
          UI.confirm('未保存的修改', '「' + (state.path || '未命名') + '」有未保存的修改，关闭前要保存吗？', { yesNo: true, okLabel: '保存', noLabel: '放弃', cancelLabel: '取消' }).then(r => {
            if (r === 'cancel') return;
            if (r === 'ok') save();
            state.dirty = false;
            WM._removeWindow(win);
          });
          return false; // veto，等待用户选择
        }
        return true;
      }
    });
    if (state.path) doOpen(state.path);
    updateTitle();
    setTimeout(() => ta.focus(), 50);
    return win;
  }
});

// ================= 控制台（根系统程序输出） =================
Apps.register({
  appId: 'console', name: '程序控制台', icon: Icons.get('console'), keywords: 'console 输出', hidden: true,
  singleton: false,
  launch(args) {
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;flex-direction:column;height:100%;background:#0a0e14;';
    const log = document.createElement('div');
    log.style.cssText = 'flex:1;overflow-y:auto;padding:10px;font-family:var(--mono);font-size:12px;white-space:pre-wrap;color:#c8d4e8;';
    content.appendChild(log);
    const status = document.createElement('div');
    status.className = 'statusbar';
    content.appendChild(status);
    const win = WM.createWindow({
      appId: 'console', title: (args && args.title) || '程序控制台', icon: Icons.get('console'),
      w: 520, h: 360, contentEl: content
    });
    return {
      win,
      logLine(text, cls) {
        const div = document.createElement('div');
        div.textContent = text;
        if (cls === 'err') div.style.color = 'var(--danger)';
        else if (cls === 'ok') div.style.color = 'var(--ok)';
        else if (cls === 'dim') div.style.color = 'var(--text-dim)';
        log.appendChild(div);
        log.scrollTop = log.scrollHeight;
      },
      setStatus(text) { status.textContent = text; WM.setTitle(win, (args && args.title) || '程序控制台' + ' — ' + text); }
    };
  }
});

// ================= 帮助 / 操作说明 =================
Apps.register({
  appId: 'help', name: '操作说明', icon: Icons.get('help'), keywords: 'help manual 文档 说明',
  launch(args) {
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;flex-direction:column;height:100%;';
    const toolbar = document.createElement('div');
    toolbar.className = 'toolbar';
    const title = document.createElement('span');
    title.style.fontWeight = 'bold';
    title.textContent = ' Nested OS 操作说明';
    toolbar.appendChild(title);
    content.appendChild(toolbar);
    const body = document.createElement('div');
    body.style.cssText = 'flex:1;overflow-y:auto;padding:18px 24px;font-size:13px;line-height:1.75;';
    content.appendChild(body);
    const win = WM.createWindow({
      appId: 'help', title: '操作说明', icon: Icons.get('help'),
      w: 780, h: 560, contentEl: content
    });
    const page = (args && args.page) || 'manual';
    if (page === 'about') {
      body.innerHTML = `<h2>关于 Nested OS</h2><p>递归嵌套图形操作系统演示作品。</p>
        <p>根系统 <b>outer</b> 由宿主直接实现；其下的每个子系统都是父系统中的一个承载进程，
        执行存放在父系统文件系统中的 <b>内核程序</b>（Nexus Lisp 编写）。内核程序实现子系统的进程表、
        调度、消息、文件系统、窗口管理与系统调用分发；子系统的窗口管理器、文件管理器、播放器、
        图表工作台等也都是内核启动的普通程序。</p>
        <p>版本 1.0 · 使用 Electron + 自制 Nexus 虚拟机 + Three.js 显示设备。</p>`;
      return win;
    }
    // 加载操作说明 markdown
    const md = FS.read('/Documents/操作说明.md') || '# 操作说明\n\n文档尚未生成。';
    body.innerHTML = miniMarkdown(md);
    return win;
  }
});

// 极简 markdown 渲染
function miniMarkdown(md) {
  const lines = md.split('\n');
  let html = '';
  let inCode = false, inList = false, inTable = false;
  const inline = (s) => s
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code style="background:rgba(255,255,255,0.1);padding:1px 5px;border-radius:4px;font-family:var(--mono);font-size:12px">$1</code>');
  for (const line of lines) {
    if (line.startsWith('```')) {
      if (inCode) { html += '</pre>'; inCode = false; }
      else { html += '<pre style="background:rgba(0,0,0,0.35);padding:10px;border-radius:8px;overflow-x:auto;font-family:var(--mono);font-size:12px;line-height:1.6">'; inCode = true; }
      continue;
    }
    if (inCode) { html += line.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '\n'; continue; }
    if (line.startsWith('|')) {
      if (!inTable) { html += '<table style="border-collapse:collapse;margin:8px 0;font-size:12px">'; inTable = true; }
      const cells = line.split('|').slice(1, -1);
      const isSep = cells.every(c => /^\s*:?-+:?\s*$/.test(c));
      if (!isSep) {
        html += '<tr>' + cells.map((c, i) => `<td style="border:1px solid var(--border);padding:4px 10px${i === 0 ? ';font-weight:bold' : ''}">${inline(c.trim())}</td>`).join('') + '</tr>';
      }
      continue;
    }
    if (inTable) { html += '</table>'; inTable = false; }
    if (/^\s*[-*] /.test(line)) {
      if (!inList) { html += '<ul style="margin:6px 0 6px 22px">'; inList = true; }
      html += '<li>' + inline(line.replace(/^\s*[-*] /, '')) + '</li>';
      continue;
    }
    if (inList) { html += '</ul>'; inList = false; }
    if (line.startsWith('### ')) html += '<h3 style="margin:14px 0 6px;color:var(--accent)">' + inline(line.slice(4)) + '</h3>';
    else if (line.startsWith('## ')) html += '<h2 style="margin:18px 0 8px;color:var(--accent);border-bottom:1px solid var(--border);padding-bottom:4px">' + inline(line.slice(3)) + '</h2>';
    else if (line.startsWith('# ')) html += '<h1 style="margin:6px 0 12px">' + inline(line.slice(2)) + '</h1>';
    else if (line.trim() === '') html += '<div style="height:8px"></div>';
    else html += '<p style="margin:4px 0">' + inline(line) + '</p>';
  }
  if (inList) html += '</ul>';
  if (inTable) html += '</table>';
  if (inCode) html += '</pre>';
  return html;
}
Host.miniMarkdown = miniMarkdown;

})();
