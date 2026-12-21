'use strict';
// 根系统文本与程序编辑器：打开/编辑/保存/运行程序，可打开直属子系统内核源文件。
const { el, iconEl } = require('../desktop.js');

class EditorApp {
  constructor(os) {
    this.os = os;
    this.wins = new Map(); // path|'' -> win
    this.counter = 0;
  }
  reset() { for (const w of Array.from(this.wins.values())) this.os.desktop.removeWin(w); this.wins.clear(); }
  openFile(path) {
    const f = this.os.rootFS[path];
    if (!f || f.dir) { this.os.notifyRoot('编辑器', '文件不存在: ' + path); return; }
    for (const w of this.wins.values()) if (w._path === path) { this.os.desktop.focusWin(w.id); return; }
    this.makeWin(path, f.content);
  }
  newFile() { this.makeWin('', ''); }
  open(args) { if (args && args[0]) this.openFile(args[0]); else this.newFile(); }
  makeWin(path, content) {
    const id = 'e' + (++this.counter);
    const w = this.os.desktop.createWindow({ appId: 'editor', title: '编辑 · ' + (path ? this.os.baseName(path) : '未命名'), w: 680, h: 480 });
    w._path = path;
    this.wins.set(id, w);
    const body = el('div', 'app-body');
    const toolbar = el('div', 'app-toolbar');
    const fname = el('span', 'lbl');
    fname.dataset.testid = 'editor-filename';
    fname.style.marginRight = 'auto';
    const mk = (label, testid, fn, primary) => {
      const b = el('button', 'btn small' + (primary ? ' primary' : ''));
      if (testid) b.dataset.testid = testid;
      b.textContent = label;
      b.onclick = fn;
      toolbar.appendChild(b);
      return b;
    };
    toolbar.appendChild(fname);
    mk('新建', null, () => this.newFile());
    mk('保存', 'editor-save', () => this.save(w), true);
    mk('运行程序', 'editor-run', () => this.run(w));
    mk('重编译编译器', null, () => this.recompile(w));
    const wrap = el('div', 'editor-wrap');
    const gutter = el('div', 'editor-gutter');
    const ta = el('textarea', 'editor-text');
    ta.dataset.testid = 'editor-text';
    ta.spellcheck = false;
    ta.value = content;
    ta.addEventListener('input', () => { w._dirty = true; this.updateTitle(w); this.updateGutter(w); });
    ta.addEventListener('scroll', () => { gutter.scrollTop = ta.scrollTop; });
    ta.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.ctrlKey && e.key === 's') { e.preventDefault(); this.save(w); }
      if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = s + 2; w._dirty = true; this.updateTitle(w); }
    });
    wrap.append(gutter, ta);
    const status = el('div', 'files-status');
    body.append(toolbar, wrap, status);
    w.contentEl.appendChild(body);
    w._ta = ta; w._gutter = gutter; w._fname = fname; w._status = status; w._dirty = false;
    w.onClose = () => {
      if (w._dirty) {
        const mask = el('div', 'dialog-mask');
        const dlg = el('div', 'dialog');
        dlg.innerHTML = '<h3>未保存的修改</h3><p>“' + (w._path || '未命名') + '”有未保存的修改。</p>';
        const btns = el('div', 'dlg-btns');
        const cancel = el('button', 'btn'); cancel.textContent = '取消';
        const discard = el('button', 'btn'); discard.textContent = '放弃';
        const save = el('button', 'btn primary'); save.textContent = '保存';
        cancel.onclick = () => mask.remove();
        discard.onclick = () => { mask.remove(); this.closeWin(id, w); };
        save.onclick = () => { this.save(w); mask.remove(); this.closeWin(id, w); };
        btns.append(cancel, discard, save);
        dlg.appendChild(btns); mask.appendChild(dlg);
        this.os.desktop.overlaysEl.appendChild(mask);
        return;
      }
      this.closeWin(id, w);
    };
    this.updateTitle(w); this.updateGutter(w);
    setTimeout(() => ta.focus(), 0);
  }
  closeWin(id, w) { this.wins.delete(id); this.os.desktop.removeWin(w); }
  updateTitle(w) {
    const name = w._path ? this.os.baseName(w._path) : '未命名';
    w._fname.textContent = (w._path || '未命名') + (w._dirty ? ' ●' : '');
    this.os.desktop.setTitle(w, '编辑 · ' + name + (w._dirty ? ' ●' : ''));
    w._status.textContent = (w._path || '未保存') + ' · ' + (w._dirty ? '有未保存修改' : '已保存') + ' · Ctrl+S 保存';
  }
  updateGutter(w) {
    const lines = w._ta.value.split('\n').length;
    let html = '';
    for (let i = 1; i <= lines; i++) html += '<div>' + i + '</div>';
    w._gutter.innerHTML = html;
  }
  save(w) {
    let path = w._path;
    if (!path) { path = '/Documents/未命名' + (this.counter) + '.os'; w._path = path; }
    this.os.rootFS[path] = { dir: false, content: w._ta.value };
    this.os.onRootFSChanged();
    w._dirty = false;
    this.updateTitle(w);
    this.os.notifyRoot('文件操作', '已保存 ' + path);
  }
  run(w) {
    if (w._dirty || !w._path) this.save(w);
    const path = w._path;
    this.os.root.requestCompile(w._ta.value, {
      caller: 1, name: this.os.baseName(path), path, args: null, tag: 'editor',
      resolve: r => {
        if (r.ok) this.os.notifyRoot('运行程序', '已启动进程 pid ' + r.pid + '（输出见程序输出窗口）');
        else this.os.notifyRoot('运行失败', r.error);
      }
    });
  }
  recompile(w) {
    if (w._dirty || !w._path) this.save(w);
    if (w._path !== '/System/compiler.os') { this.os.notifyRoot('重编译', '请打开 /System/compiler.os 后重编译'); return; }
    this.os.root.requestCompile(w._ta.value, {
      caller: 1, name: '编译器', tag: 'recompile',
      resolve: r => this.os.notifyRoot('编译器', r.ok ? '编译器已重新编译并替换' : ('失败: ' + r.error))
    });
  }
}

module.exports = { EditorApp };
