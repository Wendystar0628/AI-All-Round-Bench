// 代码与文本编辑器（根系统）：保存、编译检查、运行程序、安装编译器、重启对应子系统。
import { h, button } from '../desktop/dom.js';
import { fileActions } from './fileops.js';
import { baseName, parentPath, normPath, extName } from '../os/fs.js';

export default {
  id: 'editor', name: '编辑器', icon: 'editor', desc: '程序与文本编辑', width: 860, height: 560, minW: 480, minH: 300,
  reuse: true,
  mount(ctx) {
    const { os, win } = ctx;
    const fs = os.fs;
    let path = ctx.args.path || null;
    let saved = '';
    const readonly = !!ctx.args.readonly;

    const nameInput = h('input', { class: 'field path', 'data-testid': 'editor-filename', 'aria-label': '文件路径', spellcheck: 'false' });
    const text = h('textarea', { class: 'code', 'data-testid': 'editor-text', 'aria-label': '内容', spellcheck: 'false', wrap: 'off', readonly: readonly || null });
    const gutter = h('pre', { class: 'gutter', 'aria-hidden': 'true' });
    const out = h('pre', { class: 'console', 'data-testid': 'editor-output', hidden: '' });
    const status = h('div', { class: 'statusbar' });
    const btnSave = button('保存', { testid: 'editor-save', icon: 'save', primary: true, onclick: () => save() });
    const btnOpen = button('打开', { testid: 'editor-open', icon: 'open', onclick: () => openDialog() });
    const btnNew = button('新建', { icon: 'plus', onclick: () => newFile() });
    const btnCheck = button('编译检查', { testid: 'editor-compile', icon: 'check', onclick: () => compile() });
    const btnRun = button('运行', { testid: 'editor-run', icon: 'play', onclick: () => run() });
    const btnInstall = button('编译并安装编译器', { testid: 'editor-install', icon: 'kernel', onclick: () => install() });
    const btnRestart = button('保存并重启子系统', { testid: 'editor-restart', icon: 'restart', onclick: () => restartChild() });
    const tools = h('div', { class: 'toolbar' }, btnNew, btnOpen, btnSave, nameInput, btnCheck, btnRun, btnInstall, btnRestart);
    ctx.body.append(h('div', { class: 'app-col' }, tools, h('div', { class: 'code-wrap' }, gutter, text), out, status));

    const dirty = () => text.value !== saved;

    function update() {
      const d = dirty();
      ctx.setDirty(d);
      const lines = text.value.split('\n').length;
      if (gutter._n !== lines) {
        gutter._n = lines;
        gutter.textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\n');
      }
      const pos = text.value.slice(0, text.selectionStart).split('\n');
      status.textContent = (path ? path : '未命名') + '　·　第 ' + pos.length + ' 行，第 ' + (pos[pos.length - 1].length + 1) + ' 列　·　' + (d ? '未保存' : '已保存') + (readonly ? '　·　只读' : '');
      const isCode = path && extName(path) === 'ns';
      btnCheck.hidden = btnRun.hidden = !isCode;
      btnInstall.hidden = path !== '/System/compiler.ns';
      btnRestart.hidden = !(path && path.startsWith('/System/kernels/'));
      btnSave.disabled = readonly;
    }

    function load(p) {
      path = p;
      const content = p ? fs.read(p) : '';
      saved = content ?? '';
      text.value = saved;
      nameInput.value = p || '';
      text.scrollTop = 0;
      text.setSelectionRange(0, 0);
      ctx.setTitle('编辑器 · ' + (p ? baseName(p) : '未命名'));
      if (p && content === null) log('找不到文件 ' + p, true);
      update();
    }

    function log(msg, error) {
      out.hidden = false;
      out.textContent += (out.textContent ? '\n' : '') + msg;
      out.classList.toggle('error', !!error);
      out.scrollTop = out.scrollHeight;
    }

    async function save() {
      if (readonly) return false;
      let target = nameInput.value.trim() || path;
      if (!target) {
        const r = await ctx.dialog({ title: '保存为', input: true, value: '/Documents/未命名.txt' });
        if (r.button !== 'ok') return false;
        target = r.value;
      }
      target = normPath(target);
      if (target !== path && fs.isFile(target)) {
        const r = await ctx.dialog({ title: '覆盖文件？', message: target + ' 已存在。', buttons: [{ id: 'cancel', label: '取消' }, { id: 'ok', label: '覆盖', danger: true }] });
        if (r.button !== 'ok') return false;
      }
      const res = fs.write(target, text.value);
      if (res !== true) { os.notify('保存失败', res.err, 'error'); log('保存失败: ' + res.err, true); return false; }
      path = target;
      saved = text.value;
      nameInput.value = target;
      ctx.setTitle('编辑器 · ' + baseName(target));
      update();
      return true;
    }

    async function confirmDiscard() {
      if (!dirty()) return true;
      const r = await ctx.dialog({
        title: '保存更改？', message: (path ? baseName(path) : '未命名文件') + ' 有未保存的修改。',
        buttons: [{ id: 'cancel', label: '取消' }, { id: 'discard', label: '不保存', danger: true }, { id: 'ok', label: '保存', primary: true }],
      });
      if (r.button === 'ok') return save();
      return r.button === 'discard';
    }

    async function openDialog() {
      if (!(await confirmDiscard())) return;
      const r = await ctx.dialog({ title: '打开文件', message: '输入文件路径', input: true, value: path ? parentPath(path) + '/' : '/Programs/' });
      if (r.button === 'ok') load(normPath(r.value));
    }

    async function newFile() {
      if (!(await confirmDiscard())) return;
      load(null);
      text.focus();
    }

    async function compile() {
      if (!(await save())) return;
      out.textContent = '';
      log('交给系统内的编译器程序…');
      os.kernel.compileCheck(path, (r) => {
        if (r.state === 'error' || !r.value) log('编译失败: ' + r.error, true);
        else log('编译通过（' + r.value.F.length + ' 个函数）。运行或重启对应系统后生效。');
      });
    }

    async function run() {
      if (!(await save())) return;
      out.textContent = '';
      log('启动 ' + path);
      const pid = os.kernel.startProgram(path, null, {});
      if (typeof pid !== 'number') { log(pid.err, true); return; }
      const proc = os.kernel.procs.get(pid);
      let shown = 0;
      const off = os.bus.on('tick', () => {
        while (shown < proc.out.length) log(proc.out[shown++]);
        if (proc.state === 'exited' || proc.state === 'error') {
          log('进程 ' + pid + (proc.state === 'error' ? ' 出错结束' : ' 已结束'), proc.state === 'error');
          off();
        }
      });
      win.closers.push(off);
      log('进程号 ' + pid + '（可在任务管理器中查看、挂起或结束）');
    }

    async function install() {
      if (!(await save())) return;
      out.textContent = '';
      log('用当前编译器编译 compiler.ns，再用新编译器编译自身…');
      os.kernel.installCompiler((r) => {
        if (r.ok) log('新编译器已安装。之后启动的程序和内核都由它编译。');
        else log('安装失败，仍使用原编译器: ' + r.error, true);
      });
    }

    async function restartChild() {
      if (!(await save())) return;
      const id = baseName(path).replace('.ns', '');
      const c = os.kernel.childById(id);
      if (!c) return log('没有名为 ' + id + ' 的直属子系统在本系统中运行', true);
      os.kernel.childControl(c.key, 'restart');
      log('已重启 ' + id + '，它将用修改后的内核启动');
    }

    text.addEventListener('input', update);
    text.addEventListener('keyup', update);
    text.addEventListener('click', update);
    text.addEventListener('scroll', () => { gutter.scrollTop = text.scrollTop; });
    text.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        document.execCommand('insertText', false, '  ');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        save();
      } else if (e.key === 'Enter') {
        const before = text.value.slice(0, text.selectionStart);
        const line = before.slice(before.lastIndexOf('\n') + 1);
        const indent = /^\s*/.exec(line)[0] + (line.trimEnd().endsWith('{') ? '  ' : '');
        if (indent) { e.preventDefault(); document.execCommand('insertText', false, '\n' + indent); }
      }
    });
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const p = normPath(nameInput.value); if (fs.isFile(p) && !dirty()) load(p); else save(); } });
    ctx.on('fs', (p) => {
      // 外部修改且本地无改动时跟随最新内容
      if (p === path && !dirty()) {
        const c = fs.read(path);
        if (c !== null && c !== saved) { saved = c; text.value = c; update(); }
      }
    });
    load(path);
    return {
      focus: () => text.focus({ preventScroll: true }),
      matches: (args) => args.path && args.path === path,
      canClose: () => confirmDiscard(),
      open: (args) => { if (args.path) confirmDiscard().then((ok) => ok && load(args.path)); },
    };
  },
};
export { fileActions };
