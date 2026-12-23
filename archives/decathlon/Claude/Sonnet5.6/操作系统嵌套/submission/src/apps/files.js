// 文件管理器：导航、列表、新建/重命名/复制/移动/删除/打开，回收站还原，跨系统拖放。
import { h, icon, button, fmtBytes, dateText, clockText } from '../desktop/dom.js';
import { fileActions } from './fileops.js';
import { parentPath, baseName, joinPath, normPath } from '../os/fs.js';

const PLACES = [
  ['/Desktop', '桌面', 'systems'], ['/Documents', '文档', 'text'], ['/Downloads', '下载', 'import'],
  ['/Demo', '演示场景', 'helicopter'], ['/Programs', '程序', 'code'], ['/Snapshots', '快照', 'snapshot'],
  ['/System', '系统', 'kernel'], ['/Trash', '回收站', 'trash'], ['/', '根目录', 'disk'],
];

export default {
  id: 'files', name: '文件管理器', icon: 'files', desc: '浏览与整理文件', width: 780, height: 500, minW: 460, minH: 300,
  mount(ctx) {
    const { os, win } = ctx;
    const fs = os.fs;
    let path = ctx.args.path && os.fs.isDir(ctx.args.path) ? ctx.args.path : '/Documents';
    const back = [], fwd = [];
    const sel = new Set();
    let anchor = null;

    const pathInput = h('input', { class: 'field path', 'data-testid': 'files-path', 'aria-label': '路径', spellcheck: 'false' });
    const list = h('div', { class: 'file-list', 'data-testid': 'files-list', tabindex: '0', role: 'listbox', 'aria-multiselectable': 'true' });
    const status = h('div', { class: 'statusbar' });
    const nav = h('nav', { class: 'side', 'aria-label': '位置' }, PLACES.map(([p, label, ic]) => {
      const b = h('button', { type: 'button', class: 'side-item', 'data-testid': 'files-nav', 'data-file-path': p, onclick: () => go(p) }, icon(ic, 15), h('span', { text: label }));
      b.__drop = {
        over: () => os.settings.name + ' · ' + p,
        drop: (files) => fileActions.receive(os, win, p, files),
      };
      return b;
    }));
    const btnBack = button('', { icon: 'back', title: '后退', onclick: () => { if (back.length) { fwd.push(path); show(back.pop()); } } });
    const btnFwd = button('', { icon: 'forward', title: '前进', onclick: () => { if (fwd.length) { back.push(path); show(fwd.pop()); } } });
    const btnUp = button('', { icon: 'up', title: '上一级', onclick: () => go(parentPath(path)) });
    const tools = h('div', { class: 'toolbar' },
      btnBack, btnFwd, btnUp, pathInput,
      button('新建文件', { testid: 'files-new-file', icon: 'plus', onclick: () => fileActions.create(os, win, path, false) }),
      button('新建文件夹', { testid: 'files-new-folder', icon: 'folder', onclick: () => fileActions.create(os, win, path, true) }));
    const btnOpen = button('打开', { testid: 'files-open', icon: 'open', onclick: () => openSelected() });
    const btnCopy = button('复制', { testid: 'files-copy', icon: 'file', onclick: () => fileActions.copy(os, [...sel]) });
    const btnPaste = button('粘贴', { testid: 'files-paste', icon: 'clipboard', onclick: () => fileActions.paste(os, win, path) });
    const btnRename = button('重命名', { icon: 'text', onclick: () => fileActions.rename(os, win, [...sel][0]) });
    const btnMove = button('移动到…', { icon: 'forward', onclick: () => moveSelected() });
    const btnDelete = button('删除', { icon: 'trash', onclick: () => fileActions.trash(os, [...sel]) });
    const btnRestore = button('还原', { icon: 'restore', onclick: () => { fileActions.restore(os, [...sel]); } });
    const btnEmpty = button('清空回收站', { icon: 'trash', danger: true, onclick: () => fileActions.emptyTrash(os, win) });
    const btnExport = button('保存到本机', { icon: 'export', onclick: () => sel.size === 1 && fileActions.exportFile(os, [...sel][0]) });
    const btnImport = button('从本机导入', { icon: 'import', onclick: () => fileActions.importFiles(os, win, path) });
    const actions = h('div', { class: 'toolbar actions' }, btnOpen, btnCopy, btnPaste, btnRename, btnMove, btnDelete, btnRestore, btnEmpty, h('span', { class: 'spacer' }), btnImport, btnExport);
    const main = h('div', { class: 'files-main' }, h('div', { class: 'file-head' }, h('span', { text: '名称' }), h('span', { text: '类型' }), h('span', { text: '大小' }), h('span', { text: '修改时间' })), list);
    ctx.body.append(h('div', { class: 'app-col' }, tools, actions, h('div', { class: 'app-row' }, nav, main), status));

    async function moveSelected() {
      if (!sel.size) return;
      const r = await ctx.dialog({ title: '移动到', message: '输入目标文件夹路径', input: true, value: path });
      if (r.button !== 'ok') return;
      const dir = normPath(r.value);
      if (!fs.isDir(dir)) return os.notify('移动失败', '目标文件夹不存在', 'error');
      for (const p of sel) {
        const to = joinPath(dir, baseName(p));
        if (to === p) continue;
        if (fs.exists(to)) { os.notify('移动失败', baseName(p) + ' 在目标位置已存在', 'error'); continue; }
        const res = fs.move(p, to, false);
        if (res !== true) os.notify('移动失败', res.err, 'error');
      }
    }

    function go(p) {
      p = normPath(p);
      if (!fs.isDir(p)) { os.notify('无法打开', p + ' 不是文件夹', 'error'); pathInput.value = path; return; }
      if (p !== path) { back.push(path); fwd.length = 0; }
      show(p);
    }

    function show(p) {
      path = p;
      sel.clear();
      render();
    }

    function openSelected() {
      for (const p of sel) {
        if (fs.isDir(p)) { go(p); return; }
        fileActions.open(os, p);
      }
    }

    function syncSelection() {
      for (const el of list.children) {
        const on = sel.has(el.getAttribute('data-file-path'));
        el.classList.toggle('selected', on);
        el.setAttribute('aria-selected', on ? 'true' : 'false');
      }
      const trash = path === '/Trash' || path.startsWith('/Trash/');
      btnOpen.disabled = btnCopy.disabled = btnDelete.disabled = sel.size === 0;
      btnRename.disabled = sel.size !== 1 || trash;
      btnMove.disabled = sel.size === 0;
      btnRestore.hidden = !trash;
      btnEmpty.hidden = !trash;
      btnRestore.disabled = sel.size === 0;
      btnPaste.disabled = !fileActions.canPaste() || trash;
      btnExport.disabled = sel.size !== 1 || fs.isDir([...sel][0]);
      const items = list.children.length;
      status.textContent = items + ' 个项目' + (sel.size ? '，已选 ' + sel.size + ' 个' : '') + '　·　本系统存储已用 ' + fmtBytes(fs.disk.used) + ' / ' + fmtBytes(fs.disk.quota);
    }

    function render() {
      if (!fs.isDir(path)) path = '/';
      pathInput.value = path;
      btnBack.disabled = !back.length;
      btnFwd.disabled = !fwd.length;
      btnUp.disabled = path === '/';
      ctx.setTitle('文件管理器 · ' + (path === '/' ? '根目录' : baseName(path)));
      for (const el of nav.children) el.classList.toggle('active', el.getAttribute('data-file-path') === path);
      list.textContent = '';
      const items = fs.list(path) || [];
      for (const k of [...sel]) if (!fs.exists(k)) sel.delete(k);
      for (const e of items) {
        const row = h('div', { class: 'file-row', role: 'option', 'data-testid': 'files-item', 'data-file-path': e.path, 'data-type': e.dir ? 'dir' : 'file' },
          h('span', { class: 'fname' }, icon(fileActions.iconFor(e.path, e.dir), 17), h('span', { text: e.name })),
          h('span', { text: fileActions.typeName(e.path, e.dir) }),
          h('span', { text: e.dir ? '' : fmtBytes(e.size) }),
          h('span', { text: e.mtime ? dateText(e.mtime) + ' ' + clockText(e.mtime, false) : '' }));
        row.addEventListener('pointerdown', (ev) => {
          list.focus({ preventScroll: true });
          if (ev.button !== 0) return;
          if (ev.ctrlKey) { sel.has(e.path) ? sel.delete(e.path) : sel.add(e.path); anchor = e.path; }
          else if (ev.shiftKey && anchor) {
            const all = items.map((x) => x.path);
            const i = all.indexOf(anchor), j = all.indexOf(e.path);
            sel.clear();
            for (let k = Math.min(i, j); k <= Math.max(i, j); k++) sel.add(all[k]);
          } else if (!sel.has(e.path)) { sel.clear(); sel.add(e.path); anchor = e.path; }
          syncSelection();
          beginDrag(ev);
        });
        row.addEventListener('click', (ev) => {
          if (!ev.ctrlKey && !ev.shiftKey && sel.size > 1) { sel.clear(); sel.add(e.path); syncSelection(); }
        });
        row.addEventListener('dblclick', () => { if (e.dir) go(e.path); else fileActions.open(os, e.path); });
        row.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (!sel.has(e.path)) { sel.clear(); sel.add(e.path); syncSelection(); }
          rowMenu(ev);
        });
        if (e.dir) {
          row.__drop = {
            over: () => os.settings.name + ' · ' + e.path,
            drop: (files) => fileActions.receive(os, win, e.path, files),
          };
        }
        list.append(row);
      }
      if (!items.length) list.append(h('div', { class: 'empty', text: '这个文件夹是空的' }));
      syncSelection();
    }

    function rowMenu(ev) {
      const trash = path === '/Trash' || path.startsWith('/Trash/');
      os.wm.menu(ev.clientX, ev.clientY, [
        { label: '打开', icon: 'open', action: openSelected },
        { label: '复制', icon: 'file', action: () => fileActions.copy(os, [...sel]) },
        trash ? { label: '还原', icon: 'restore', action: () => fileActions.restore(os, [...sel]) } : { label: '重命名', icon: 'text', disabled: sel.size !== 1, action: () => fileActions.rename(os, win, [...sel][0]) },
        trash ? null : { label: '移动到…', icon: 'forward', action: moveSelected },
        { label: '保存到本机', icon: 'export', disabled: sel.size !== 1, action: () => fileActions.exportFile(os, [...sel][0]) },
        { sep: true },
        { label: trash ? '永久删除' : '移到回收站', icon: 'trash', action: () => fileActions.trash(os, [...sel]) },
      ]);
    }

    function beginDrag(e) {
      const start = { x: e.clientX, y: e.clientY };
      const move = (ev) => {
        if (Math.abs(ev.clientX - start.x) + Math.abs(ev.clientY - start.y) < 8) return;
        done();
        if (sel.size) os.input.startFileDrag(fileActions.collect(fs, [...sel]), os.settings.name);
      };
      const done = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', done); };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', done);
    }

    list.addEventListener('pointerdown', (e) => { if (e.target === list) { sel.clear(); syncSelection(); } });
    list.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      os.wm.menu(e.clientX, e.clientY, [
        { label: '新建文本文件', icon: 'plus', action: () => fileActions.create(os, win, path, false) },
        { label: '新建文件夹', icon: 'folder', action: () => fileActions.create(os, win, path, true) },
        { label: '粘贴', icon: 'clipboard', disabled: !fileActions.canPaste(), action: () => fileActions.paste(os, win, path) },
        { label: '从本机导入', icon: 'import', action: () => fileActions.importFiles(os, win, path) },
      ]);
    });
    list.addEventListener('keydown', (e) => {
      if (e.key === 'Delete') fileActions.trash(os, [...sel]);
      else if (e.key === 'Enter') openSelected();
      else if (e.key === 'F2' && sel.size === 1) fileActions.rename(os, win, [...sel][0]);
      else if (e.key === 'Backspace') go(parentPath(path));
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') fileActions.copy(os, [...sel]);
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') fileActions.paste(os, win, path);
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { sel.clear(); for (const x of fs.list(path) || []) sel.add(x.path); syncSelection(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const all = (fs.list(path) || []).map((x) => x.path);
        const i = all.indexOf([...sel].pop());
        const next = all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (next) { sel.clear(); sel.add(next); anchor = next; syncSelection(); }
      } else return;
      e.preventDefault();
    });
    pathInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(pathInput.value); });
    main.__drop = {
      over: () => os.settings.name + ' · ' + path,
      drop: (files) => fileActions.receive(os, win, path, files),
    };

    let queued = false;
    ctx.on('fs', () => { if (!queued) { queued = true; setTimeout(() => { queued = false; render(); }, 0); } });
    ctx.on('fileclip', () => syncSelection());
    render();
    return {
      focus: () => list.focus({ preventScroll: true }),
      open: (args) => { if (args.path) go(args.path); },
    };
  },
};
