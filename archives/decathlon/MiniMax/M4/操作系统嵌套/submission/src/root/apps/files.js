/* 根系统文件管理器：目录导航、路径与文件列表、多选、新建、重命名、复制、移动、删除、打开，
 * 回收站（删除的文件可以恢复），以及与子系统之间的文件拖放。 */
(function (root) {
  'use strict';
  const UI = root.UI;
  const h = UI.h;

  const NAV = [
    { label: '桌面', path: '/Desktop' },
    { label: '文档', path: '/Documents' },
    { label: '下载', path: '/Downloads' },
    { label: '示例', path: '/Demo' },
    { label: '程序', path: '/Programs' },
    { label: '系统程序', path: '/sys' },
    { label: '子系统', path: '/Systems' },
    { label: '快照', path: '/Snapshots' },
    { label: '回收站', path: '/RecycleBin' }
  ];

  class FilesApp {
    static open(wm, opts) {
      const k = wm.k;
      const st = { path: opts.path || '/Desktop', sel: [], hist: [], hi: -1, clip: null };
      const native = {
        path: '/apps/files',
        mem: () => 0,
        slice: () => 0,
        suspend() { }, resume() { },
        onEnd() { }
      };
      const body = h('div', { class: 'files' });
      const bar = h('div', { class: 'toolbar' });
      const pathIn = h('input', { class: 'input grow', 'data-testid': 'files-path', value: st.path });
      const nav = h('div', { class: 'files-nav' });
      const list = h('div', { class: 'files-list', 'data-testid': 'files-list' });
      const status = h('div', { class: 'statusbar' });
      body.appendChild(bar); body.appendChild(h('div', { class: 'files-body' }, [nav, list])); body.appendChild(status);

      const win = wm.createWindow({ app: 'files', title: '文件管理器', icon: 'files', w: 760, h: 480, native, minW: 420, minH: 260 });
      win.content.appendChild(body);
      native.pid = win.native.pid;

      const btn = (tid, label, fn, title) => {
        const b = h('button', { class: 'btn', 'data-testid': tid, text: label, title: title || label, onclick: (e) => { e.stopPropagation(); fn(); } });
        bar.appendChild(b);
        return b;
      };
      btn('files-back', '←', () => { if (st.hi > 0) { st.hi--; st.path = st.hist[st.hi]; refresh(); } }, '后退');
      btn('files-up', '↑', () => go(parentOf(st.path)), '上一级');
      bar.appendChild(pathIn);
      btn('files-new-file', '新建文件', () => newFile());
      btn('files-new-folder', '新建文件夹', () => newFolder());
      btn('files-open', '打开', () => openSel());
      btn('files-copy', '复制', () => copySel());
      btn('files-paste', '粘贴', () => paste());
      btn('files-rename', '重命名', () => renameSel());
      btn('files-delete', '删除', () => deleteSel());
      btn('files-import', '导入', () => importFile());
      btn('files-export', '保存到本机', () => exportFile());
      pathIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { go(pathIn.value.trim()); } e.stopPropagation(); });
      pathIn.addEventListener('mousedown', (e) => e.stopPropagation());

      function parentOf(p) { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); }
      function go(p) {
        if (!p) return;
        if (!k.isDir(p)) { wm.notify('无法打开', p + ' 不是目录'); return; }
        st.path = p; st.sel = [];
        st.hist = st.hist.slice(0, st.hi + 1); st.hist.push(p); st.hi = st.hist.length - 1;
        refresh();
      }
      function refresh() {
        pathIn.value = st.path;
        win.title = '文件管理器 · ' + st.path;
        wm.setTitle(win.id, win.title);
        nav.textContent = '';
        for (const n of NAV) {
          const el = h('div', { class: 'nav-item' + (n.path === st.path ? ' active' : ''), 'data-testid': 'files-nav', 'data-file-path': n.path }, [UI.icon(n.path === '/RecycleBin' ? 'trash' : 'folder', 18), n.label]);
          el.addEventListener('click', () => go(n.path));
          nav.appendChild(el);
        }
        list.textContent = '';
        const items = k.list(st.path).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : (a.type === 'd' ? -1 : 1)));
        if (st.path === '/RecycleBin') {
          const meta = k.read('/RecycleBin/.index');
          const idx = meta ? JSON.parse(meta) : {};
          for (const it of items) {
            if (it.name === '.index') continue;
            const orig = idx[it.name];
            list.appendChild(row(it, orig ? '原位置 ' + orig : ''));
          }
        } else {
          for (const it of items) list.appendChild(row(it, ''));
        }
        if (!list.children.length) list.appendChild(h('div', { class: 'muted', style: 'padding:1rem;', text: '此文件夹为空' }));
        status.textContent = '';
        status.appendChild(h('span', { text: items.length + ' 项' }));
        status.appendChild(h('span', { text: '已选 ' + st.sel.length + ' 项' }));
        if (st.clip) status.appendChild(h('span', { text: '剪贴板：' + st.clip.length + ' 项' }));
      }
      function row(it, note) {
        const el = h('div', {
          class: 'files-row' + (st.sel.indexOf(it.path) >= 0 ? ' sel' : ''),
          'data-testid': 'files-item', 'data-file-path': it.path, 'data-file-type': it.type, draggable: 'true'
        }, [
          UI.icon(it.type === 'd' ? 'folder' : wm.iconForFile(it.name), 18),
          h('span', { class: 'nm', text: it.name }),
          h('span', { class: 'ty', text: it.type === 'd' ? '文件夹' : '文件' }),
          h('span', { class: 'sz', text: it.type === 'd' ? '' : UI.fmtSize(it.size) })
        ]);
        if (note) el.appendChild(h('span', { class: 'tag', text: note }));
        el.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          if (e.ctrlKey || e.shiftKey) {
            if (st.sel.indexOf(it.path) >= 0) st.sel = st.sel.filter(x => x !== it.path); else st.sel.push(it.path);
          } else st.sel = [it.path];
          for (const c of list.children) c.classList.toggle('sel', st.sel.indexOf(c.getAttribute('data-file-path')) >= 0);
          status.children[1].textContent = '已选 ' + st.sel.length + ' 项';
        });
        el.addEventListener('dblclick', (e) => { e.stopPropagation(); if (it.type === 'd') go(it.path); else wm.openFile(it.path); });
        el.addEventListener('contextmenu', (e) => {
          e.preventDefault(); e.stopPropagation();
          if (st.sel.indexOf(it.path) < 0) st.sel = [it.path];
          const items = [
            { label: '打开', action: () => (it.type === 'd' ? go(it.path) : wm.openFile(it.path)) },
            { label: '复制', action: () => copySel() },
            { label: '重命名', action: () => renameSel() },
            { sep: true },
            { label: st.path === '/RecycleBin' ? '还原' : '删除', action: () => (st.path === '/RecycleBin' ? restoreSel() : deleteSel()) },
            { label: '保存到本机', action: () => exportFile(it.path) }
          ];
          UI.contextMenu(e.clientX, e.clientY, items, wm.root);
        });
        el.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', JSON.stringify({ sys: 'outer', path: it.path, name: it.name }));
          e.dataTransfer.effectAllowed = 'copy';
          root.__drag = { sys: 'outer', path: it.path, name: it.name };
        });
        return el;
      }
      list.addEventListener('contextmenu', (e) => {
        if (e.target !== list) return;
        e.preventDefault();
        UI.contextMenu(e.clientX, e.clientY, [
          { label: '新建文件', action: () => newFile() },
          { label: '新建文件夹', action: () => newFolder() },
          { label: '粘贴', action: () => paste() },
          { label: '导入本机文件', action: () => importFile() }
        ], wm.root);
      });
      list.addEventListener('dragover', (e) => { e.preventDefault(); list.classList.add('drop-target'); });
      list.addEventListener('dragleave', () => list.classList.remove('drop-target'));
      list.addEventListener('drop', (e) => {
        e.preventDefault(); list.classList.remove('drop-target');
        let d = null;
        try { d = JSON.parse(e.dataTransfer.getData('text/plain')); } catch (x) { }
        if (d && d.path) receiveDrop(d, st.path);
      });

      function newFile() {
        UI.dialog({ title: '新建文件', text: '请输入文件名：', input: '新建文件.txt', buttons: [{ label: '取消', value: 'cancel' }, { label: '创建', value: 'ok', primary: true }] })
          .then((r) => { if (r && r.value === 'ok' && r.text) { k.write(st.path + '/' + r.text, ''); refresh(); wm.notify('已创建文件', st.path + '/' + r.text); } });
      }
      function newFolder() {
        UI.dialog({ title: '新建文件夹', text: '请输入文件夹名：', input: '新建文件夹', buttons: [{ label: '取消', value: 'cancel' }, { label: '创建', value: 'ok', primary: true }] })
          .then((r) => { if (r && r.value === 'ok' && r.text) { k.mkdir(st.path + '/' + r.text); refresh(); } });
      }
      function openSel() { if (!st.sel.length) return; const p = st.sel[0]; if (k.isDir(p)) go(p); else wm.openFile(p); }
      function copySel() { st.clip = st.sel.slice(); refresh(); wm.notify('已复制', st.clip.length + ' 项已放入剪贴板'); }
      function paste() {
        if (!st.clip || !st.clip.length) return;
        for (const src of st.clip) {
          const name = src.slice(src.lastIndexOf('/') + 1);
          const dst = st.path + '/' + name;
          if (k.isDir(src)) { k.mkdir(dst); for (const it of k.list(src)) copyInto(it.path, dst + '/' + it.name); }
          else k.write(dst, k.read(src) || '');
        }
        wm.notify('已粘贴', st.clip.length + ' 项');
        refresh();
      }
      function copyInto(src, dst) {
        if (k.isDir(src)) { k.mkdir(dst); for (const it of k.list(src)) copyInto(it.path, dst + '/' + it.name); }
        else k.write(dst, k.read(src) || '');
      }
      function renameSel() {
        if (!st.sel.length) return;
        const p = st.sel[0];
        UI.dialog({ title: '重命名', text: '新的名称：', input: p.slice(p.lastIndexOf('/') + 1), buttons: [{ label: '取消', value: 'cancel' }, { label: '重命名', value: 'ok', primary: true }] })
          .then((r) => { if (r && r.value === 'ok' && r.text) { k.rename(p, parentOf(p) + '/' + r.text); st.sel = []; refresh(); } });
      }
      function deleteSel() {
        if (!st.sel.length) return;
        const idxName = '/RecycleBin/.index';
        const meta = k.read(idxName);
        const idx = meta ? JSON.parse(meta) : {};
        k.mkdir('/RecycleBin');
        for (const p of st.sel) {
          const name = p.slice(p.lastIndexOf('/') + 1);
          const dst = '/RecycleBin/' + name;
          if (k.isDir(p)) { k.mkdir(dst); for (const it of k.list(p)) copyInto(it.path, dst + '/' + it.name); }
          else k.write(dst, k.read(p) || '');
          idx[name] = p;
          k.remove(p);
        }
        k.write(idxName, JSON.stringify(idx));
        wm.notify('已移入回收站', st.sel.length + ' 项可在回收站恢复');
        st.sel = [];
        refresh();
        wm.renderIcons();
      }
      function restoreSel() {
        const idxName = '/RecycleBin/.index';
        const meta = k.read(idxName);
        const idx = meta ? JSON.parse(meta) : {};
        for (const p of st.sel) {
          const name = p.slice(p.lastIndexOf('/') + 1);
          const orig = idx[name] || ('/Documents/' + name);
          const dir = parentOf(orig);
          k.mkdir(dir);
          k.rename(p, orig);
          delete idx[name];
        }
        k.write(idxName, JSON.stringify(idx));
        st.sel = [];
        refresh();
        wm.notify('已还原', '文件已回到原位置');
      }
      async function importFile() {
        const r = await root.hostAPI.pickOpen({ title: '导入文件到 ' + st.path });
        if (!r || r.error) { if (r && r.error) wm.notify('导入失败', r.error); return; }
        k.write(st.path + '/' + r.name, r.text);
        refresh();
        wm.notify('导入完成', r.name);
      }
      async function exportFile(p) {
        const src = p || st.sel[0];
        if (!src) return;
        const name = src.slice(src.lastIndexOf('/') + 1);
        const r = await root.hostAPI.pickSave({ title: '保存到本机', name, text: k.read(src) || '' });
        if (r && r.path) wm.notify('已保存到本机', r.path);
      }
      // 接收来自其他系统的文件投放
      function receiveDrop(d, dir) {
        if (d.sys === 'outer') {
          const dst = dir + '/' + d.name;
          if (k.fs.has(dst)) {
            UI.dialog({ title: '覆盖确认', text: dir + ' 中已存在 ' + d.name + '，要覆盖吗？', buttons: [{ label: '取消', value: 'cancel' }, { label: '覆盖', value: 'ok', danger: true }] })
              .then((v) => { if (v === 'ok') { copyInto(d.path, dst); refresh(); } });
          } else { copyInto(d.path, dst); refresh(); wm.notify('已复制文件', d.name + ' → ' + dir); }
          return;
        }
        // 来自子系统：请求源系统提供文件内容
        wm.sendBus(d.sys, { kind: 'file_req', src: { sys: d.sys, path: d.path }, target: { sys: 'outer', path: dir }, name: d.name, reply: { sys: 'outer', app: 'files', win: win.id } });
        wm.notify('正在传输', '从 ' + d.sys + ' 复制 ' + d.name);
      }
      native.onMessage = (msg) => {
        const d = msg.data;
        if (d && d.get && d.get('kind') === 'file_data') {
          const dir = d.get('dir') || st.path;
          const name = d.get('name');
          const dst = dir + '/' + name;
          const write = () => { k.write(dst, d.get('data')); refresh(); wm.notify('文件已传输', name + ' → ' + dir); };
          if (k.fs.has(dst)) {
            UI.dialog({ title: '覆盖确认', text: dir + ' 中已存在 ' + name + '，要覆盖吗？', buttons: [{ label: '取消', value: 'cancel' }, { label: '覆盖', value: 'ok', danger: true }] })
              .then((v) => { if (v === 'ok') write(); });
          } else write();
        }
      };
      native.pid = win.native.pid;
      go(st.path);
      return win;
    }
  }

  root.FilesApp = FilesApp;
  root.NAV_PATHS = NAV;
})(typeof window !== 'undefined' ? window : globalThis);
