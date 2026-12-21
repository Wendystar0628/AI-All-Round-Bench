/* 根系统文本与程序编辑器：新建、编辑、保存、运行自定义程序，
 * 也能打开直属子系统的内核源文件。 */
(function (root) {
  'use strict';
  const UI = root.UI;
  const VM = root.NSVM;
  const h = UI.h;

  class EditorApp {
    static open(wm, opts) {
      const k = wm.k;
      const st = { path: opts.path || null, dirty: false };
      const native = { path: '/apps/editor', mem: () => 0, slice: () => 0, suspend() { }, resume() { }, onEnd() { } };
      const bar = h('div', { class: 'toolbar' });
      const nameEl = h('input', { class: 'input', 'data-testid': 'editor-filename', value: st.path || '', placeholder: '/Programs/新程序.k', style: 'width:16rem;' });
      const area = h('textarea', { class: 'editor-area', 'data-testid': 'editor-text', spellcheck: 'false' });
      const status = h('div', { class: 'statusbar' });
      const body = h('div', { class: 'editor' }, [bar, area, status]);
      const win = wm.createWindow({ app: 'editor', title: '编辑器', icon: 'editor', w: 780, h: 520, native, minW: 380, minH: 240 });
      win.content.appendChild(body);
      native.pid = win.native.pid;

      const btn = (tid, label, fn, cls) => { const b = h('button', { class: 'btn ' + (cls || ''), 'data-testid': tid, text: label, onclick: (e) => { e.stopPropagation(); fn(); } }); bar.appendChild(b); return b; };
      btn('editor-new', '新建', () => { if (confirmDiscard(() => { st.path = null; area.value = ''; st.dirty = false; render(); })) { } });
      btn('editor-open', '打开', () => openDialog());
      btn('editor-save', '保存', () => save(), 'primary');
      btn('editor-save-as', '另存为', () => saveAs());
      btn('editor-run', '运行程序', () => run(), 'primary');
      btn('editor-stop', '结束进程', () => stop());
      bar.appendChild(nameEl);
      nameEl.addEventListener('mousedown', (e) => e.stopPropagation());
      nameEl.addEventListener('keydown', (e) => e.stopPropagation());

      let runPid = 0;
      let outWin = null;
      function render() {
        nameEl.value = st.path || '';
        wm.setTitle(win.id, '编辑器 · ' + (st.path || '未命名') + (st.dirty ? '（未保存）' : ''));
        status.textContent = '';
        status.appendChild(h('span', { text: st.path || '未命名' }));
        status.appendChild(h('span', { text: st.dirty ? '未保存' : '已保存' }));
        if (runPid) status.appendChild(h('span', { class: 'tag ok', text: '运行中 pid ' + runPid }));
        const p = k.procs.get(runPid);
        if (p && p.result !== null && p.result !== undefined) status.appendChild(h('span', { class: 'tag', text: '结果：' + String(p.result).slice(0, 60) }));
        if (p && p.err) status.appendChild(h('span', { class: 'tag err', text: '错误：' + String(p.err).slice(0, 60) }));
      }
      area.addEventListener('input', () => { st.dirty = true; render(); });
      area.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Tab') { e.preventDefault(); const s = area.selectionStart; area.value = area.value.slice(0, s) + '  ' + area.value.slice(area.selectionEnd); area.selectionStart = area.selectionEnd = s + 2; }
        if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) { e.preventDefault(); save(); }
      });
      area.addEventListener('mousedown', (e) => e.stopPropagation());

      function confirmDiscard(next) {
        if (!st.dirty) { next(); return true; }
        UI.dialog({ title: '未保存的修改', text: '当前文件有未保存的修改。', buttons: [{ label: '取消', value: 'cancel' }, { label: '放弃', value: 'discard', danger: true }, { label: '保存', value: 'save', primary: true }] })
          .then((v) => { if (v === 'save') { save(); next(); } else if (v === 'discard') next(); });
        return false;
      }
      function openDialog() {
        UI.dialog({ title: '打开文件', text: '输入根系统文件系统中的路径：', input: '/Programs/accumulate.k', buttons: [{ label: '取消', value: 'cancel' }, { label: '打开', value: 'ok', primary: true }] })
          .then((r) => { if (r && r.value === 'ok') openPath(r.text); });
      }
      function openPath(p) {
        const text = k.read(p);
        if (text === null) { wm.notify('打开失败', '找不到 ' + p); return; }
        confirmDiscard(() => { st.path = p; area.value = text; st.dirty = false; render(); });
      }
      function save() { if (!st.path) return saveAs(); const ok = k.write(st.path, area.value); if (!ok) { wm.notify('保存失败', '存储配额不足'); return; } st.dirty = false; render(); wm.notify('已保存', st.path); }
      function saveAs() {
        UI.dialog({ title: '另存为', text: '保存路径：', input: st.path || '/Programs/新程序.k', buttons: [{ label: '取消', value: 'cancel' }, { label: '保存', value: 'ok', primary: true }] })
          .then((r) => { if (r && r.value === 'ok' && r.text) { st.path = r.text; save(); } });
      }
      function run() {
        if (!st.path) { wm.notify('无法运行', '请先保存为 .k 程序文件'); return; }
        if (st.dirty) save();
        const r = k.requestCompile(st.path, 'user:' + st.path.slice(st.path.lastIndexOf('/') + 1), [], 0, 'program');
        if (!r.ok) { wm.notify('启动失败', r.err || '未知错误'); return; }
        if (r.now) { runPid = r.pid; afterRun(); return; }
        wm.pendingRun = { path: st.path, done: (pid) => { runPid = pid; afterRun(); } };
        wm.notify('正在编译', st.path + ' 编译完成后自动启动');
      }
      function afterRun() {
        wm.notify('程序已启动', '进程 ' + runPid + ' 正在运行');
        render();
        if (!outWin || !wm.windows.has(outWin.id)) outWin = wm.openApp('program', { pid: runPid, title: '程序输出 · ' + st.path });
      }
      function stop() { if (runPid > 0) { k.killTree(runPid); runPid = 0; render(); } }

      native.onMessage = (msg) => { render(); };
      const iv = setInterval(render, 400);
      win.onClose = () => { clearInterval(iv); if (st.dirty) { UI.dialog({ title: '关闭编辑器', text: '有未保存的修改。', buttons: [{ label: '取消', value: 'cancel' }, { label: '放弃', value: 'discard', danger: true }, { label: '保存', value: 'save', primary: true }] }).then((v) => { if (v === 'save') { save(); wm.close(win.id, true); } else if (v === 'discard') wm.close(win.id, true); }); return false; } return true; };

      if (opts.path) { const t = k.read(opts.path); if (t !== null) { st.path = opts.path; area.value = t; } }
      else area.value = '// K 语言程序\nfunc main() {\n  let i = 0;\n  while (i < 10) {\n    syscall("report", "i=" + i, null);\n    i = i + 1;\n    syscall("sleep", 0.2);\n  }\n  syscall("report", "完成", null);\n}\n';
      render();
      setTimeout(() => area.focus(), 40);
      return win;
    }
  }

  // 程序输出窗口：显示自定义程序提交的画面与结果
  class ProgramApp {
    static open(wm, opts) {
      const k = wm.k;
      const pid = opts.pid;
      const body = h('div', { style: 'height:100%;display:flex;flex-direction:column;' });
      const bar = h('div', { class: 'toolbar' });
      const info = h('div', { class: 'statusbar' });
      const canvas = document.createElement('canvas');
      const overlay = h('div', { class: 'a11y-overlay' });
      const box = h('div', { class: 'sys-screen', style: 'flex:1;' }, [canvas, overlay]);
      body.appendChild(bar); body.appendChild(box); body.appendChild(info);
      const win = wm.createWindow({ app: 'program', title: opts.title || '程序输出', icon: 'run', w: 520, h: 380 });
      win.content.appendChild(body);
      bar.appendChild(h('button', { class: 'btn', 'data-testid': 'program-stop', text: '结束进程', onclick: () => { k.killTree(pid); wm.notify('已结束', '进程 ' + pid + ' 已结束'); } }));
      bar.appendChild(h('span', { class: 'tag', text: 'pid ' + pid }));
      win.pid = pid;
      win.canvas = canvas; win.overlay = overlay;
      const sid = VM.devCall(k.m, null, 'dev_surface_create', ['outer', 400, 260]);
      root.NSDisplay.bindSurface(k.m, sid, canvas);
      k.m.surfaces.get(sid).overlay = overlay;
      win.sid = sid;
      const iv = setInterval(() => {
        const p = k.procs.get(pid);
        info.textContent = '';
        if (!p) { info.appendChild(h('span', { text: '进程已结束' })); clearInterval(iv); return; }
        info.appendChild(h('span', { text: '状态 ' + p.state }));
        info.appendChild(h('span', { text: '已执行 ' + p.total + ' 指令' }));
        if (p.result !== null && p.result !== undefined) info.appendChild(h('span', { class: 'tag ok', text: '结果：' + String(p.result).slice(0, 80) }));
        if (p.err) info.appendChild(h('span', { class: 'tag err', text: '错误：' + String(p.err).slice(0, 80) }));
      }, 300);
      win.onClose = () => { clearInterval(iv); return true; };
      return win;
    }
  }

  root.EditorApp = EditorApp;
  root.ProgramApp = ProgramApp;
})(typeof window !== 'undefined' ? window : globalThis);
