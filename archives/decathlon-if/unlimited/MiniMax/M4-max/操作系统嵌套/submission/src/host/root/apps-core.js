/* 根系统桌面应用：文件管理器、编辑器、任务管理器、设置、系统管理 */
(function () {
  'use strict';
  var NOS = window.NOS;
  var Shell = NOS.Shell;
  var Root = NOS.Root;
  var el = Shell.el;

  function btn(text, testid, cls) {
    var b = el('button', 'btn' + (cls ? ' ' + cls : ''), text);
    if (testid) b.setAttribute('data-testid', testid);
    return b;
  }
  NOS.uiBtn = btn;

  function fmtSize(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }
  NOS.fmtSize = fmtSize;

  function fileIcon(name, type) {
    if (type === 'dir') return '📁';
    var ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
    if (ext === 'sheet') return '📊';
    if (ext === 'prog' || ext === 'x') return '📜';
    if (ext === 'scene') return '🚁';
    if (ext === 'txt' || ext === 'md') return '📄';
    if (ext === 'rec') return '🎬';
    return '📄';
  }

  // ===================================================================
  // 文件管理器
  // ===================================================================
  Shell.apps.files = {
    title: '文件管理器', icon: '📁', w: 820, h: 520,
    build: function (win, body) {
      var pid = Root.register('files', '文件管理器');
      // 内核把跨系统取回的文件交还给宿主应用
      NOS.RootApps.handlers.files = function (msg) {
        if (msg.type !== 'fileResult') return;
        var cb = Root._fetchCb && Root._fetchCb[msg.reqId];
        if (!cb) return;
        delete Root._fetchCb[msg.reqId];
        cb({ ok: !!msg.ok, name: msg.name, path: msg.path, err: msg.err });
      };
      var st = { path: '/', sel: [], items: [], clip: null, history: ['/'], hi: 0 };
      body.style.display = 'flex'; body.style.flexDirection = 'column';
      var bar = el('div', 'toolbar');
      var pathEl = el('input', 'ipt');
      pathEl.setAttribute('data-testid', 'files-path');
      pathEl.style.cssText = 'flex:1;min-width:160px;height:26px;';
      pathEl.value = st.path;
      var bNewFile = btn('新建文件', 'files-new-file');
      var bNewDir = btn('新建文件夹', 'files-new-folder');
      var bOpen = btn('打开', 'files-open');
      var bCopy = btn('复制', 'files-copy');
      var bPaste = btn('粘贴', 'files-paste');
      var bRename = btn('重命名', 'files-rename');
      var bDel = btn('删除', 'files-delete');
      var bRestore = btn('还原', 'files-restore');
      var bPurge = btn('彻底删除', 'files-purge');
      var bSave = btn('保存到本机', 'files-export');
      var bLoad = btn('从本机导入', 'files-import');
      [bNewFile, bNewDir, bOpen, bCopy, bPaste, bRename, bDel, bRestore, bPurge, bSave, bLoad].forEach(function (b) { bar.appendChild(b); });
      bar.appendChild(pathEl);
      var main = el('div', 'split');
      main.style.flex = '1';
      var side = el('div', 'sidebar');
      var list = el('div', 'filelist');
      list.setAttribute('data-testid', 'files-list');
      main.appendChild(side); main.appendChild(list);
      var status = el('div', 'statusbar');
      body.appendChild(bar); body.appendChild(main); body.appendChild(status);
      win.files = st;

      var NAV = [
        { label: '根目录', path: '/' },
        { label: '文档', path: '/Documents' },
        { label: '下载', path: '/Downloads' },
        { label: '演示素材', path: '/Demo' },
        { label: '程序', path: '/Programs' },
        { label: '系统', path: '/System' },
        { label: '回收站', path: '/.recycle' }
      ];
      NAV.forEach(function (n) {
        var d = el('div', 'nav', n.label);
        d.setAttribute('data-testid', 'files-nav');
        d.setAttribute('data-file-path', n.path);
        d.onclick = function () { go(n.path); };
        side.appendChild(d);
      });

      function refresh() {
        var r = Root.call(pid, 'list', [st.path]);
        list.innerHTML = '';
        st.sel = [];
        if (!r || !r.ok) { list.appendChild(el('div', 'muted', '无法打开：' + (r ? r.err : '错误'))); return; }
        var items = r.items.slice();
        items.sort(function (a, b) {
          if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
          return a.name < b.name ? -1 : 1;
        });
        st.items = items;
        if (st.path !== '/') {
          var up = el('div', 'fileitem');
          up.setAttribute('data-testid', 'files-item');
          up.setAttribute('data-file-path', '..');
          up.appendChild(el('span', 'fi', '↩'));
          up.appendChild(el('span', '', '返回上级'));
          up.ondblclick = function () { go(parentPath(st.path)); };
          list.appendChild(up);
        }
        items.forEach(function (it) {
          var full = (st.path === '/' ? '' : st.path) + '/' + it.name;
          var d = el('div', 'fileitem');
          d.setAttribute('data-testid', 'files-item');
          d.setAttribute('data-file-path', full);
          d.setAttribute('data-file-type', it.type);
          d.appendChild(el('span', 'fi', fileIcon(it.name, it.type)));
          d.appendChild(el('span', '', it.name));
          d.appendChild(el('span', 'fs', it.type === 'dir' ? '' : fmtSize(it.size)));
          d.onclick = function (e) {
            if (e.ctrlKey || e.metaKey) {
              var i = st.sel.indexOf(full);
              if (i >= 0) st.sel.splice(i, 1); else st.sel.push(full);
            } else if (e.shiftKey && st.sel.length) {
              st.sel = [st.sel[st.sel.length - 1], full];
            } else st.sel = [full];
            markSel();
          };
          d.ondblclick = function () { openPath(full, it.type); };
          // 拖放走统一的指针拖放（宿主在文档级处理）：可以拖到别的系统窗口里，也可以拖回本系统的文件夹
          d.onmousedown = function (e) {
            if (e.button !== 0) return;
            NOS.RootApps.press = { x: e.clientX, y: e.clientY, file: { sys: 'outer', path: full, name: it.name, type: it.type, size: it.size } };
          };
          list.appendChild(d);
        });
        markSel();
        status.textContent = st.path + ' · ' + items.length + ' 项';
        var navs = side.querySelectorAll('.nav');
        for (var i = 0; i < navs.length; i++) navs[i].classList.toggle('sel', navs[i].getAttribute('data-file-path') === st.path);
      }
      function markSel() {
        var all = list.querySelectorAll('.fileitem');
        for (var i = 0; i < all.length; i++) {
          var p = all[i].getAttribute('data-file-path');
          all[i].classList.toggle('sel', st.sel.indexOf(p) >= 0);
        }
      }
      function parentPath(p) {
        var i = p.lastIndexOf('/');
        return i <= 0 ? '/' : p.slice(0, i);
      }
      function go(p) {
        st.path = p; pathEl.value = p; refresh();
      }
      function openPath(p, type) {
        if (type === 'dir') { go(p); return; }
        var ext = p.slice(p.lastIndexOf('.') + 1).toLowerCase();
        if (ext === 'sheet') { Shell.launch('spreadsheet', { file: p }); return; }
        if (ext === 'scene') { Shell.notify('场景文件请在子系统播放器中打开：' + p); return; }
        Shell.launch('editor', { file: p });
      }
      function handleDrop(e, destDir) {
        var txt = e.dataTransfer.getData('text/nos-file');
        if (!txt) return;
        var f = JSON.parse(txt);
        var dest = (destDir === '/' ? '' : destDir) + '/' + f.name;
        if (f.sys === 'outer') {
          Root.call(pid, 'copy', [f.path, dest]);
          Root.charge(pid, 200 + (f.size || 0));
          Shell.notify('已复制 ' + f.name);
        } else {
          fetchFrom(f.sys, f.path, dest);
        }
        refresh();
      }
      function fetchFrom(srcSys, srcPath, dest) {
        Shell.notify('正在从 ' + srcSys + ' 传递文件…');
        Root.fetchFile(srcSys, srcPath, dest, function (r) {
          if (r && r.ok) Shell.notify('已接收 ' + r.name + ' 到 ' + dest);
          else Shell.notify('传递失败：' + (r && r.err ? r.err : '未知错误'));
          refresh();
        });
      }
      list.ondragover = function (e) { e.preventDefault(); };
      list.ondrop = function (e) { e.preventDefault(); handleDrop(e, st.path); };
      win.filesDrop = function (f, destDir) {
        var dir = destDir || st.path;
        var dest = (dir === '/' ? '' : dir) + '/' + f.name;
        if (!f.sys || f.sys === 'outer') {
          var r = Root.call(pid, 'copy', [f.path, dest]);
          Root.charge(pid, 200 + (f.size || 0));
          Shell.notify(r && r.ok === 0 ? ('复制失败：' + (r.msg || r.err)) : ('已复制 ' + f.name + ' 到 ' + dir));
          refresh();
        } else fetchFrom(f.sys, f.path, dest);
      };

      pathEl.onkeydown = function (e) { if (e.key === 'Enter') go(pathEl.value || '/'); };
      bNewFile.onclick = function () {
        Shell.prompt('新建文件', '文件名', '新建文件.txt', function (n) {
          if (!n) return;
          var r = Root.call(pid, 'write', [(st.path === '/' ? '' : st.path) + '/' + n, '']);
          if (r && r.ok) Shell.notify('已创建 ' + n); else Shell.notify('创建失败：' + (r ? r.msg : ''));
          refresh();
        });
      };
      bNewDir.onclick = function () {
        Shell.prompt('新建文件夹', '名称', '新建文件夹', function (n) {
          if (!n) return;
          Root.call(pid, 'mkdir', [(st.path === '/' ? '' : st.path) + '/' + n]);
          refresh();
        });
      };
      bOpen.onclick = function () {
        if (!st.sel.length) return;
        var p = st.sel[0];
        var it = null;
        for (var i = 0; i < st.items.length; i++) if ((st.path === '/' ? '' : st.path) + '/' + st.items[i].name === p) it = st.items[i];
        openPath(p, it ? it.type : 'file');
      };
      bCopy.onclick = function () { if (st.sel.length) { st.clip = st.sel.slice(); Shell.notify('已复制 ' + st.clip.length + ' 项'); } };
      bPaste.onclick = function () {
        if (!st.clip) return;
        st.clip.forEach(function (src) {
          var name = src.slice(src.lastIndexOf('/') + 1);
          var r = Root.call(pid, 'copy', [src, (st.path === '/' ? '' : st.path) + '/' + name]);
          if (r && !r.ok) Shell.notify('粘贴失败：' + r.msg);
        });
        st.clip = null;
        refresh();
      };
      bRename.onclick = function () {
        if (!st.sel.length) return;
        var p = st.sel[0];
        Shell.prompt('重命名', '新名称', p.slice(p.lastIndexOf('/') + 1), function (n) {
          if (!n) return;
          var r = Root.call(pid, 'rename', [p, parentPath(p) + '/' + n]);
          if (r && !r.ok) Shell.notify('重命名失败：' + r.msg);
          refresh();
        });
      };
      bDel.onclick = function () {
        st.sel.forEach(function (p) { Root.call(pid, 'del', [p]); });
        if (st.sel.length) Shell.notify('已移到回收站：' + st.sel.length + ' 项');
        refresh();
      };
      bRestore.onclick = function () {
        st.sel.forEach(function (p) {
          var r = Root.call(pid, 'restore', [p]);
          if (r && !r.ok) Shell.notify('还原失败：' + r.msg);
        });
        refresh();
      };
      bPurge.onclick = function () {
        st.sel.forEach(function (p) { Root.call(pid, 'purge', [p]); });
        refresh();
      };
      bSave.onclick = function () {
        if (!st.sel.length) return;
        var r = Root.call(pid, 'read', [st.sel[0]]);
        if (r && r.ok && window.nosHost) {
          window.nosHost.saveFile(st.sel[0].slice(st.sel[0].lastIndexOf('/') + 1), r.data).then(function (res) {
            Shell.notify(res.ok ? '已保存到 ' + res.path : '保存已取消');
          });
        }
      };
      bLoad.onclick = function () {
        if (!window.nosHost) return;
        window.nosHost.loadFile().then(function (res) {
          if (!res.ok) return;
          var r = Root.call(pid, 'write', [(st.path === '/' ? '' : st.path) + '/' + res.name, res.data]);
          Shell.notify(r && r.ok ? '已导入 ' + res.name : '导入失败：' + (r ? r.msg : ''));
          refresh();
        });
      };
      refresh();
    }
  };

  // 跨系统取文件（经内核接口）
  Root.fetchFile = function (srcSys, srcPath, destPath, cb) {
    var pid = Root.pid('files');
    Root._fetchCb = Root._fetchCb || {};
    var id = 'f' + Date.now() + Math.floor(Math.random() * 1000);
    Root._fetchCb[id] = cb;
    var r = Root.call(pid, 'fetchFile', [srcSys, srcPath, destPath, id]);
    if (!r || !r.ok) { cb({ ok: false, err: r ? r.msg : '无法发起请求' }); delete Root._fetchCb[id]; }
  };

  // ===================================================================
  // 编辑器
  // ===================================================================
  Shell.apps.editor = {
    title: '编辑器', icon: '✎', w: 780, h: 560,
    build: function (win, body, opts) {
      var pid = Root.register('editor', '编辑器');
      var st = { file: null, dirty: false, runPid: 0 };
      body.style.display = 'flex'; body.style.flexDirection = 'column';
      var bar = el('div', 'toolbar');
      var nameEl = el('input', 'ipt');
      nameEl.setAttribute('data-testid', 'editor-filename');
      nameEl.style.cssText = 'width:220px;height:26px;';
      nameEl.placeholder = '例如 /Programs/accumulate.prog';
      var bOpen = btn('打开', 'editor-open');
      var bNew = btn('新建', 'editor-new');
      var bSave = btn('保存', 'editor-save', 'primary');
      var bRun = btn('运行', 'editor-run');
      var bStop = btn('停止', 'editor-stop');
      var bOut = btn('输出', 'editor-output');
      [bNew, bOpen, bSave, bRun, bStop, bOut].forEach(function (b) { bar.appendChild(b); });
      bar.appendChild(nameEl);
      var ta = el('textarea', 'editor-area');
      ta.setAttribute('data-testid', 'editor-text');
      ta.spellcheck = false;
      var out = el('div', '');
      out.style.cssText = 'height:120px;overflow:auto;background:#101827;color:#cfe3ff;font-family:var(--mono);font-size:12px;padding:8px;display:none;white-space:pre-wrap;';
      out.setAttribute('data-testid', 'editor-output');
      var status = el('div', 'statusbar');
      body.appendChild(bar); body.appendChild(ta); body.appendChild(out); body.appendChild(status);

      function setStatus() {
        status.textContent = (st.file || '未命名') + (st.dirty ? ' · 未保存' : ' · 已保存') + (st.runPid ? ' · 运行中 pid ' + st.runPid : '');
      }
      function load(p) {
        var r = Root.call(pid, 'read', [p]);
        if (r && r.ok) { ta.value = r.data; st.file = p; nameEl.value = p; st.dirty = false; setStatus(); }
        else Shell.notify('无法打开 ' + p + '：' + (r ? r.msg : ''));
      }
      function save() {
        var p = nameEl.value.trim();
        if (!p) { Shell.notify('请先填写文件名'); return; }
        var r = Root.call(pid, 'write', [p, ta.value]);
        Root.charge(pid, 200 + ta.value.length);
        if (r && r.ok) { st.file = p; st.dirty = false; Shell.notify('已保存 ' + p); setStatus(); }
        else Shell.notify('保存失败：' + (r ? r.msg : ''));
      }
      ta.oninput = function () { st.dirty = true; setStatus(); };
      bNew.onclick = function () { ta.value = ''; st.file = null; nameEl.value = ''; st.dirty = false; setStatus(); };
      bOpen.onclick = function () {
        var p = nameEl.value.trim();
        if (st.dirty) {
          Shell.confirm('未保存的修改', '当前文件有未保存的修改，放弃修改并打开其他文件？', function (ok) { if (ok) load(p); });
        } else load(p);
      };
      bSave.onclick = save;
      bRun.onclick = function () {
        var p = nameEl.value.trim();
        if (!p) { Shell.notify('请先保存为程序文件'); return; }
        if (st.dirty) save();
        var r = Root.call(pid, 'spawn', [p, []]);
        if (typeof r === 'number' && r > 0) { st.runPid = r; out.style.display = 'block'; out.textContent = '已启动 pid ' + r + '\n'; setStatus(); }
        else Shell.notify('无法运行：' + JSON.stringify(r));
      };
      bStop.onclick = function () {
        if (st.runPid) { Root.call(pid, 'kill', [st.runPid]); out.textContent += '已结束 pid ' + st.runPid + '\n'; st.runPid = 0; setStatus(); }
      };
      bOut.onclick = function () { out.style.display = out.style.display === 'none' ? 'block' : 'none'; };
      win.onClose = function () { if (st.runPid) Root.call(pid, 'kill', [st.runPid]); };
      win.editorState = st;
      win.editorOut = out;
      if (win.openFile) load(win.openFile);
      else if (opts && opts.file) load(opts.file);
      else if (NOS.Editor && NOS.Editor.defaultFile) load(NOS.Editor.defaultFile);
      setStatus();
    }
  };

  // ===================================================================
  // 操作说明（随项目交付的说明文档，可从桌面直接打开）
  // ===================================================================
  Shell.apps.manual = {
    title: '操作说明', icon: '📖', w: 780, h: 600,
    build: function (win, body) {
      var pid = Root.register('manual', '操作说明');
      body.innerHTML = '';
      body.style.cssText = 'padding:16px 22px;overflow:auto;';
      var r = Root.call(pid, 'read', ['/Documents/操作说明.md']);
      var pre = el('div', '', r && r.ok ? r.data : '（缺少 /Documents/操作说明.md）');
      pre.setAttribute('data-testid', 'manual-text');
      pre.style.cssText = 'white-space:pre-wrap;font-size:13px;line-height:1.75;color:#1c2540;';
      body.appendChild(pre);
    }
  };

  // ===================================================================
  // 任务管理器
  // ===================================================================
  Shell.apps.tasks = {
    title: '任务管理器', icon: '⚙', w: 900, h: 560, singleton: true,
    build: function (win, body) {
      var pid = Root.register('tasks', '任务管理器');
      body.style.display = 'flex'; body.style.flexDirection = 'column';
      var bar = el('div', 'toolbar');
      var bRef = btn('刷新', 'tasks-refresh');
      var bSus = btn('挂起', 'tasks-suspend');
      var bRes = btn('继续', 'tasks-resume');
      var bEnd = btn('结束', 'tasks-end', 'danger');
      var budget = el('input', 'ipt'); budget.setAttribute('data-testid', 'tasks-budget'); budget.style.cssText = 'width:90px;height:26px;';
      var bBudget = btn('设置总预算', 'tasks-set-budget');
      var mem = el('input', 'ipt'); mem.setAttribute('data-testid', 'tasks-memory'); mem.style.cssText = 'width:90px;height:26px;';
      var bMem = btn('内存配额', 'tasks-set-memory');
      var sto = el('input', 'ipt'); sto.setAttribute('data-testid', 'tasks-storage'); sto.style.cssText = 'width:90px;height:26px;';
      var bSto = btn('存储配额', 'tasks-set-storage');
      [bRef, bSus, bRes, bEnd].forEach(function (b) { bar.appendChild(b); });
      bar.appendChild(el('span', 'muted', '总预算')); bar.appendChild(budget); bar.appendChild(bBudget);
      bar.appendChild(el('span', 'muted', '内存')); bar.appendChild(mem); bar.appendChild(bMem);
      bar.appendChild(el('span', 'muted', '存储')); bar.appendChild(sto); bar.appendChild(bSto);
      var stats = el('div', '');
      stats.style.cssText = 'padding:8px 10px;background:#f7f9fd;border-bottom:1px solid #d7deec;font-size:12px;display:grid;grid-template-columns:repeat(4,1fr);gap:6px;';
      var table = el('div', '');
      table.style.cssText = 'flex:1;overflow:auto;';
      var status = el('div', 'statusbar');
      body.appendChild(bar); body.appendChild(stats); body.appendChild(table); body.appendChild(status);
      var sel = 0;

      function render() {
        var st = Root.call(pid, 'sysStat', []);
        var procs = Root.call(pid, 'procs', []) || [];
        if (!st) return;
        stats.innerHTML = '';
        var cells = [
          ['系统', st.name + '（第 ' + st.depth + ' 层）'],
          ['虚拟时间', st.time.toFixed(2) + ' 秒 · 速率 ' + st.rate + 'x'],
          ['本步预算 / 已用', st.budget + ' / ' + st.stepUsed],
          ['内核自身 / 内部工作', st.kernelUnits + ' / ' + st.innerUnits],
          ['内存', fmtSize(st.memUsed) + ' / ' + fmtSize(st.memLimit)],
          ['存储', fmtSize(st.storageUsed) + ' / ' + fmtSize(st.storageLimit)],
          ['进程数', st.procCount],
          ['逻辑步长', (st.step * 1000).toFixed(2) + ' 毫秒']
        ];
        cells.forEach(function (c) {
          var d = el('div', '');
          d.innerHTML = '<span class="muted">' + c[0] + '：</span><b>' + c[1] + '</b>';
          stats.appendChild(d);
        });
        budget.value = st.budget; mem.value = st.memLimit; sto.value = st.storageLimit;
        table.innerHTML = '';
        var head = el('div', '');
        head.style.cssText = 'display:grid;grid-template-columns:60px 1.4fr 90px 80px 90px 90px 80px 1fr;gap:6px;padding:6px 10px;background:#eef2f9;font-size:12px;font-weight:600;color:#44506b;position:sticky;top:0;';
        ['PID', '名称', '类型', '状态', '额度', '已消耗', '内存', '错误 / 队列'].forEach(function (h) { head.appendChild(el('div', '', h)); });
        table.appendChild(head);
        procs.forEach(function (p) {
          var row = el('div', '');
          row.style.cssText = 'display:grid;grid-template-columns:60px 1.4fr 90px 80px 90px 90px 80px 1fr;gap:6px;padding:5px 10px;font-size:12px;border-bottom:1px solid #eef1f7;cursor:pointer;' +
            (sel === p.pid ? 'background:#e3ecff;' : '');
          row.setAttribute('data-testid', 'tasks-row');
          row.setAttribute('data-pid', p.pid);
          var kind = p.kind === 'carrier' ? '子系统承载' : (p.kind === 'host' ? '宿主应用' : (p.kind === 'service' ? '系统服务' : '自定义进程'));
          var stCls = p.state === 'running' || p.state === 'ready' ? 'run' : (p.state === 'waiting' ? 'wait' : (p.state === 'error' ? 'err' : (p.state === 'suspended' || p.state === 'paused' ? 'pause' : '')));
          row.appendChild(el('div', 'mono', p.pid));
          row.appendChild(el('div', '', p.name + (p.sysId ? ' → ' + p.sysId : '')));
          row.appendChild(el('div', '', kind));
          var stEl = el('div', '');
          var tag = el('span', 'tag ' + stCls, p.state);
          stEl.appendChild(tag);
          row.appendChild(stEl);
          row.appendChild(el('div', 'mono', p.quota));
          row.appendChild(el('div', 'mono', p.used));
          row.appendChild(el('div', 'mono', fmtSize(p.mem)));
          row.appendChild(el('div', 'muted', (p.err ? JSON.stringify(p.err) : '') + (p.queue ? ' 队列 ' + p.queue : '')));
          row.onclick = function () { sel = p.pid; render(); };
          table.appendChild(row);
        });
        status.textContent = '点击行选择进程；承载进程的读数区分子系统内核自身与内部工作（见"系统管理"）';
      }
      bRef.onclick = render;
      bSus.onclick = function () { if (sel) { Root.call(pid, 'suspend', [sel]); render(); } };
      bRes.onclick = function () { if (sel) { Root.call(pid, 'resume', [sel]); render(); } };
      bEnd.onclick = function () { if (sel) { Root.call(pid, 'kill', [sel]); sel = 0; render(); } };
      bBudget.onclick = function () { Root.call(pid, 'setBudget', [Number(budget.value) || 20000]); render(); };
      bMem.onclick = function () { Root.call(pid, 'setMemLimit', [Number(mem.value) || 4194304]); render(); };
      bSto.onclick = function () { Root.call(pid, 'setStorageLimit', [Number(sto.value) || 8388608]); render(); };
      win.tasksRefresh = render;
      render();
      win.timer = setInterval(render, 700);
      win.onClose = function () { clearInterval(win.timer); };
    }
  };

  // ===================================================================
  // 设置
  // ===================================================================
  Shell.apps.settings = {
    title: '设置', icon: '⚙', w: 520, h: 430, singleton: true,
    build: function (win, body) {
      var pid = Root.register('settings', '设置');
      body.style.cssText = 'padding:16px;overflow:auto;background:#fff;color:#1c2436;';
      var s = Shell.settings;
      var h = el('div', '', '系统设置');
      h.style.cssText = 'font-size:16px;font-weight:600;margin-bottom:14px;';
      body.appendChild(h);
      var kv = el('div', 'kv');
      body.appendChild(kv);
      function row(label, node) {
        var b = el('b', '', label);
        kv.appendChild(b); kv.appendChild(node);
      }
      var nameI = el('input', 'ipt'); nameI.value = s.name;
      nameI.setAttribute('data-testid', 'settings-name');
      row('系统名称', nameI);
      var wp = el('select', 'ipt');
      wp.setAttribute('data-testid', 'settings-wallpaper');
      Shell.WALLPAPERS.forEach(function (w) {
        var o = el('option', '', w.name);
        o.value = w.id;
        if (w.id === s.wallpaper) o.selected = true;
        wp.appendChild(o);
      });
      row('壁纸', wp);
      var acc = el('select', 'ipt');
      acc.setAttribute('data-testid', 'settings-accent');
      [['#4f8cff', '晴空蓝'], ['#7c5cff', '星云紫'], ['#00b894', '松石绿'], ['#e17055', '珊瑚橙'], ['#e84393', '蔷薇粉'], ['#fdcb6e', '琥珀黄']].forEach(function (a) {
        var o = el('option', '', a[1]);
        o.value = a[0];
        if (a[0] === s.accent) o.selected = true;
        acc.appendChild(o);
      });
      row('强调色', acc);
      var sc = el('select', 'ipt');
      sc.setAttribute('data-testid', 'settings-scale');
      [['1', '100%'], ['1.1', '110%'], ['1.25', '125%'], ['1.5', '150%'], ['0.9', '90%']].forEach(function (a) {
        var o = el('option', '', a[1]);
        o.value = a[0];
        if (String(s.scale) === a[0]) o.selected = true;
        sc.appendChild(o);
      });
      row('界面缩放', sc);
      var dnd = el('input'); dnd.type = 'checkbox'; dnd.checked = !!s.dnd;
      row('免打扰', dnd);
      var note = el('div', 'muted', '缩放后输入命中与窗口操作仍按指针所指对象工作。');
      note.style.marginTop = '14px';
      body.appendChild(note);

      function apply() {
        s.name = nameI.value || 'outer';
        s.wallpaper = wp.value;
        s.accent = acc.value;
        s.scale = Number(sc.value);
        s.dnd = dnd.checked;
        Shell.applySettings();
        Shell.saveSettings();
        Root.call(pid, 'setName', [s.name]);
      }
      [nameI, wp, acc, sc, dnd].forEach(function (n) { n.onchange = apply; });
    }
  };

  // ===================================================================
  // 系统管理（创建与管理直属子系统）
  // ===================================================================
  Shell.apps.systems = {
    title: '系统管理', icon: '◈', w: 860, h: 540, singleton: true,
    build: function (win, body) {
      var pid = Root.register('systems', '系统管理');
      body.style.display = 'flex'; body.style.flexDirection = 'column';
      var bar = el('div', 'toolbar');
      var bNew = btn('新建子系统', 'system-new', 'primary');
      var bRef = btn('刷新', 'systems-refresh');
      bar.appendChild(bNew); bar.appendChild(bRef);
      var rootBox = el('div', '');
      rootBox.style.cssText = 'padding:8px 10px;background:#f7f9fd;border-bottom:1px solid #d7deec;font-size:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;';
      var bRootPause = btn('暂停根系统', 'root-pause');
      var bRootResume = btn('继续', 'root-resume');
      var bRootStep = btn('单步', 'root-step');
      var rateSel = el('select', 'ipt');
      rateSel.setAttribute('data-testid', 'root-rate');
      ['0.25', '0.5', '1', '2', '4'].forEach(function (r) { var o = el('option', '', r + 'x'); o.value = r; if (r === '1') o.selected = true; rateSel.appendChild(o); });
      rootBox.appendChild(el('span', 'muted', '根系统时钟'));
      rootBox.appendChild(bRootPause); rootBox.appendChild(bRootResume); rootBox.appendChild(bRootStep);
      rootBox.appendChild(el('span', 'muted', '速率')); rootBox.appendChild(rateSel);
      var list = el('div', '');
      list.style.cssText = 'flex:1;overflow:auto;padding:8px;';
      var status = el('div', 'statusbar');
      body.appendChild(bar); body.appendChild(rootBox); body.appendChild(list); body.appendChild(status);

      bRootPause.onclick = function () { Root.paused = true; render(); };
      bRootResume.onclick = function () { Root.paused = false; render(); };
      bRootStep.onclick = function () { Root.paused = true; Host.stepRoot(); NOS.Device.forceRender = true; render(); };
      rateSel.onchange = function () { Root.rate = Number(rateSel.value); };

      function render() {
        var syss = Root.call(pid, 'systems', []) || [];
        var st = Root.call(pid, 'sysStat', []);
        list.innerHTML = '';
        if (st) {
          var info = el('div', '');
          info.style.cssText = 'font-size:12px;color:#44506b;margin-bottom:8px;';
          info.textContent = '根系统 outer · 时间 ' + st.time.toFixed(2) + ' 秒 · 预算 ' + st.budget + ' · 已用 ' + st.stepUsed +
            ' · 内存 ' + fmtSize(st.memUsed) + ' · 存储 ' + fmtSize(st.storageUsed) + (Root.paused ? ' · 已暂停' : '');
          list.appendChild(info);
        }
        if (!syss.length) {
          list.appendChild(el('div', 'muted', '还没有子系统。点击"新建子系统"创建第一个实例。'));
        }
        syss.forEach(function (s) {
          var card = el('div', '');
          card.style.cssText = 'border:1px solid #d7deec;border-radius:10px;padding:10px 12px;margin-bottom:8px;background:#fff;';
          card.setAttribute('data-testid', 'system-card');
          card.setAttribute('data-target-system-id', s.id);
          var top = el('div', '');
          top.style.cssText = 'display:flex;align-items:center;gap:10px;margin-bottom:6px;';
          var nm = el('div', '', s.name + '（' + s.id + '）');
          nm.style.cssText = 'font-size:14px;font-weight:600;';
          var tag = el('span', 'tag ' + (s.state === 'running' && !s.paused ? 'run' : (s.paused ? 'pause' : 'err')), s.carrierState || s.state);
          top.appendChild(nm); top.appendChild(tag);
          if (s.err) top.appendChild(el('span', 'tag err', '内核错误：' + (s.err.err || JSON.stringify(s.err))));
          card.appendChild(top);
          var meta = el('div', 'muted', '时间 ' + (s.time || 0).toFixed(2) + ' 秒 · 速率 ' + (s.rate || 1) + 'x · 预算 ' + (s.budget || 0) +
            ' · 拨付上限 ' + s.quota + ' · 承载进程消耗 ' + s.used + '（内核自身 ' + (s.kernelUnits || 0) + ' / 内部 ' + (s.innerUnits || 0) + '）' +
            ' · 内存 ' + fmtSize(s.memUsed || 0) + ' · 存储 ' + fmtSize(s.storageUsed || 0) + ' · 进程 ' + (s.procCount || 0));
          meta.style.cssText = 'font-size:12px;margin-bottom:8px;';
          card.appendChild(meta);
          var row = el('div', '');
          row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
          function mk(label, testid, fn, cls) {
            var b = btn(label, testid, cls);
            b.setAttribute('data-target-system-id', s.id);
            b.onclick = function () { fn(); setTimeout(render, 60); };
            row.appendChild(b);
          }
          if (!s.id) { card.appendChild(row); list.appendChild(card); return; }
          mk('打开窗口', 'system-open', function () { NOS.RootApps.openSystemWindow(s.id); });
          mk('暂停', 'system-pause', function () { Root.call(pid, 'systemCtl', [s.id, 'pause', 0]); });
          mk('继续', 'system-resume', function () { Root.call(pid, 'systemCtl', [s.id, 'resume', 0]); });
          mk('单步', 'system-step', function () { Root.call(pid, 'systemCtl', [s.id, 'step', 0]); });
          mk('调速', 'system-rate', function () {
            Shell.prompt('时间速率', '速率（0.25 ~ 8）', String(s.rate || 1), function (v) {
              if (v === null) return;
              Root.call(pid, 'systemCtl', [s.id, 'rate', Number(v) || 1]);
            });
          });
          mk('重启', 'system-restart', function () { Root.call(pid, 'systemCtl', [s.id, 'restart', 0]); });
          mk('关闭', 'system-close', function () {
            Shell.confirm('关闭子系统', '将停止 ' + s.name + ' 及其全部后代，已保存的快照仍可重新打开。', function (ok) {
              if (ok) Root.call(pid, 'systemCtl', [s.id, 'close', 0]);
            });
          });
          mk('内核源文件', 'kernel-open', function () { Shell.launch('editor', { file: '/Systems/' + s.name + '/kernel.prog' }); });
          mk('快照', 'system-snapshot', function () {
            var path = '/Snapshots/' + s.name + '-' + Math.floor(Date.now() / 1000) + '.snap';
            Root.call(pid, 'mkdir', ['/Snapshots']);
            var r = Root.call(pid, 'systemCtl', [s.id, 'snapshot', path]);
            Shell.notify(r && r.ok ? '已保存快照 ' + path + '（' + fmtSize(r.size) + '）' : '快照失败：' + (r ? r.msg : ''));
          });
          mk('恢复', 'system-restore', function () {
            Shell.prompt('恢复快照', '快照文件路径', '/Snapshots/' + s.name + '.snap', function (p) {
              if (!p) return;
              var r = Root.call(pid, 'systemCtl', [s.id, 'restore', p]);
              Shell.notify(r && r.ok ? '已恢复 ' + p : '恢复失败：' + (r ? r.msg : ''));
            });
          });
          mk('分叉', 'system-fork', function () {
            Shell.prompt('从快照分叉', '快照文件路径', '/Snapshots/' + s.name + '.snap', function (p) {
              if (!p) return;
              var r = Root.call(pid, 'systemCtl', [s.id, 'fork', { path: p, name: s.name + '-fork' }]);
              Shell.notify(r && r.ok ? '已分叉出新子系统 ' + r.id : '分叉失败：' + (r ? r.msg : ''));
            });
          });
          card.appendChild(row);
          list.appendChild(card);
        });
        status.textContent = '所有操作经根内核的 systemCtl 系统调用完成；子系统的工作逐级计入承载进程。';
      }
      bNew.onclick = function () {
        var syss = Root.call(pid, 'systems', []) || [];
        var name = 'inner-' + (NOS.Host.counter + 1);
        Shell.prompt('新建子系统', '实例名称', name, function (n) {
          if (!n) return;
          var r = Root.call(pid, 'systemCreate', [n, { budget: 45000, grant: 45000 }]);
          if (r && r.ok) {
            Shell.notify('已创建子系统 ' + n);
            setTimeout(function () { NOS.RootApps.openSystemWindow(r.pid ? NOS.Host.list[NOS.Host.list.length - 1].id : null); render(); }, 400);
          } else Shell.notify('创建失败：' + (r ? r.msg : ''));
          render();
        });
      };
      bRef.onclick = render;
      win.systemsRefresh = render;
      render();
      win.timer = setInterval(render, 900);
      win.onClose = function () { clearInterval(win.timer); };
    }
  };
})();
