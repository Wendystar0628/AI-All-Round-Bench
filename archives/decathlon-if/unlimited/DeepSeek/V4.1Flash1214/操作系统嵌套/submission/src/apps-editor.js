import { normalizePath, joinPath, dirName, baseName, extName, byteLength } from './vfs.js';
import { h, clear, icon, esc, fmtBytes } from './ui.js';
import * as SIM from './sim.mjs';
import { getSceneDevice } from './scene3d.js';

export class EditorApp {
  constructor(os, win, wv, container) {
    this.os = os; this.win = win; this.wv = wv; this.system = os.systems.get(win.systemId);
    this.systemView = os.views.get(win.systemId);
    this.appState = win.appState;
    if (!Array.isArray(this.appState.runPids)) this.appState.runPids = [];
    if (!Array.isArray(this.appState.localLog)) this.appState.localLog = [];
    this.el = h('div', { class: 'editor-app' });
    container.appendChild(this.el);
    this._loadInitial();
    this._build();
    this._renderContent();
  }
  _loadInitial() {
    const st = this.appState;
    if (st.loaded) {
      this.path = st.path || null;
      this.kernelFor = st.kernelFor || null;
      this.text = st.text ?? '';
      this.savedText = st.savedText ?? this.text;
      return;
    }
    this.path = st.path ? normalizePath(st.path) : null;
    this.kernelFor = st.kernelFor || null;
    if (this.path && this.system.vfs.exists(this.path) && !this.system.vfs.isDir(this.path)) {
      try { this.text = this.system.vfs.readFile(this.path); } catch (e) { this.text = ''; }
    } else {
      this.text = '';
    }
    this.savedText = this.text;
    st.loaded = true;
    this._syncState();
  }
  _syncState() {
    const st = this.appState;
    st.path = this.path; st.kernelFor = this.kernelFor; st.text = this.text; st.savedText = this.savedText;
  }
  get dirty() { return this.text !== this.savedText; }
  _displayName() { return this.path ? baseName(this.path) : '未命名.nprog'; }
  _build() {
    this.el.innerHTML = '';
    const bar = h('div', { class: 'editor-toolbar' });
    const fileGroup = h('div', { class: 'editor-file-group' });
    this.openBtn = h('button', { class: 'ui-btn subtle', type: 'button', attrs: { 'aria-label': '打开文件', title: '打开本系统中的文件' }, html: `${icon('folder')}<span>打开</span>` });
    this.newBtn = h('button', { class: 'ui-btn subtle', type: 'button', attrs: { 'aria-label': '新建程序文件', title: '新建程序文件' }, html: `${icon('plus')}<span>新建</span>` });
    this.saveBtn = h('button', { class: 'ui-btn primary', testid: 'editor-save', type: 'button', attrs: { 'aria-label': '保存文件', title: '保存 (Ctrl+S)' }, html: `${icon('save')}<span>保存</span>` });
    this.runBtn = h('button', { class: 'ui-btn', type: 'button', attrs: { 'aria-label': '运行程序', title: '运行 (Ctrl+Enter)' }, html: `${icon('play')}<span>运行</span>` });
    this.compileBtn = h('button', { class: 'ui-btn subtle', type: 'button', attrs: { 'aria-label': '编译程序', title: '使用系统编译器编译并缓存字节码' }, html: `${icon('kernel')}<span>编译</span>` });
    fileGroup.append(this.openBtn, this.newBtn, this.saveBtn, this.runBtn, this.compileBtn);
    bar.appendChild(fileGroup);
    const docGroup = h('div', { class: 'editor-doc' });
    const ico = h('span', { class: `file-badge kind-${this.path && this.path.endsWith('.kernel') ? 'kernel' : (this.path && this.path.endsWith('.nprog') ? 'program' : 'text')}`, html: icon(this.path && this.path.endsWith('.kernel') ? 'kernel' : (this.path && this.path.endsWith('.nprog') ? 'program' : 'text')) });
    this.nameEl = h('span', { class: 'editor-filename', testid: 'editor-filename' });
    this.dirtyEl = h('span', { class: 'editor-dirty', text: '●' });
    docGroup.append(ico, this.nameEl, this.dirtyEl);
    bar.appendChild(docGroup);
    if (this.kernelFor) {
      this.scopeChip = h('span', { class: 'kernel-scope-chip', html: `${icon('kernel')}<span>内核源文件 · ${esc(this.kernelFor)}</span>` });
      bar.appendChild(this.scopeChip);
    }
    const spacer = h('span', { class: 'flex-spacer' });
    bar.appendChild(spacer);
    this.langEl = h('span', { class: 'editor-lang' });
    bar.appendChild(this.langEl);
    const main = h('div', { class: 'editor-main' });
    const gutter = h('div', { class: 'editor-gutter', attrs: { 'aria-hidden': 'true' } });
    this.gutterEl = gutter;
    this.textarea = h('textarea', {
      class: 'editor-textarea', testid: 'editor-text', spellcheck: 'false', wrap: 'off', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off',
      attrs: { 'aria-label': '程序源代码' },
    });
    this.textarea.value = this.text;
    this.textarea.addEventListener('input', () => {
      this.text = this.textarea.value;
      this._syncState();
      this._updateMeta();
      this.os.saveStateDebounced();
    });
    this.textarea.addEventListener('scroll', () => { gutter.scrollTop = this.textarea.scrollTop; });
    this.textarea.addEventListener('keydown', (e) => this._onKey(e));
    this.textarea.addEventListener('keyup', () => this._updateCursor());
    this.textarea.addEventListener('click', () => this._updateCursor());
    const scrollWrap = h('div', { class: 'editor-scroll-wrap' });
    scrollWrap.append(gutter, this.textarea);
    if (this.kernelFor) {
      const hint = h('div', { class: 'editor-kernel-banner' });
      hint.innerHTML = `${icon('info')}<span>这是 <b>${esc(this.kernelFor)}</b> 的内核源文件，保存在父系统 ${esc(this.system.id)} 的文件系统中。保存后，在父系统的进程管理器中点击“重启”才会生效；写坏内核只会停止该子树。</span>`;
      main.append(scrollWrap, hint);
    } else main.appendChild(scrollWrap);
    const consoleEl = h('div', { class: 'editor-console' });
    const ch = h('div', { class: 'editor-console-head' });
    ch.innerHTML = `<span>${icon('code')} 输出与编译结果</span>`;
    const clearBtn = h('button', { class: 'mini-link', type: 'button', text: '清空', attrs: { 'aria-label': '清空输出' } });
    clearBtn.addEventListener('click', () => { this.appState.localLog = []; this.el.querySelectorAll('.editor-run-output').forEach((x) => { x._rendered = ''; }); this._renderConsole(); });
    ch.appendChild(clearBtn);
    this.consoleEl = h('pre', { class: 'editor-console-body' });
    consoleEl.append(ch, this.consoleEl);
    this.consoleWrap = consoleEl;
    // Display device panel: programs submit copyable 2D display lists or 3D
    // scene resources through sys.draw()/sys.scene(); the host only draws them.
    const displayWrap = h('div', { class: 'editor-display-wrap', hidden: true });
    const displayHead = h('div', { class: 'editor-display-head' });
    displayHead.innerHTML = `<span>${icon('scene')} 程序显示提交</span>`;
    this.displayInfoEl = h('span', { class: 'editor-display-info' });
    displayHead.appendChild(this.displayInfoEl);
    this.displayCanvas = h('canvas', {
      class: 'editor-display-canvas', testid: 'editor-display',
      attrs: { 'aria-label': '程序提交的图形输出' },
    });
    displayWrap.append(displayHead, this.displayCanvas);
    this.displayWrap = displayWrap;
    this._displaySig = '';
    const status = h('div', { class: 'editor-status' });
    this.cursorEl = h('span', { class: 'editor-cursor' });
    this.statsEl = h('span', { class: 'editor-stats' });
    status.append(this.cursorEl, this.statsEl);
    this.el.append(bar, main, displayWrap, consoleEl, status);
    this.openBtn.addEventListener('click', () => this.showFilePicker());
    this.newBtn.addEventListener('click', () => this.newFile());
    this.saveBtn.addEventListener('click', () => this.save());
    this.runBtn.addEventListener('click', () => this.run());
    this.compileBtn.addEventListener('click', () => this.compile());
    this._updateMeta();
  }
  _renderContent() {
    if (this.textarea) this.textarea.value = this.text;
    this._updateMeta();
    this._renderConsole();
  }
  _renderConsole() {
    if (!this.consoleEl) return;
    // Build output from local log plus currently tracked run processes.
    let out = '';
    for (const line of this.appState.localLog) out += `[${line.kind || 'info'}] ${line.text}\n`;
    for (const pid of this.appState.runPids) {
      const p = this.system.findProc(pid);
      if (!p) { out += `[已结束] PID ${pid} 已不存在\n`; continue; }
      out += `[进程 PID ${pid}] ${p.name} · ${statusLabel(p.status)}\n`;
      for (const l of p.output || []) out += `  ${l}\n`;
      if (p.error) out += `  ✖ 第 ${p.error.line || '?'} 行：${p.error.message}\n`;
      else if (p.status === 'error' && p.error) out += `  ✖ ${p.error.message}\n`;
      if (p.status === 'ended') out += `  · 进程已结束（退出码 ${p.exitCode ?? 0}）\n`;
      if (p.lastError) out += `  · 最近系统错误：${p.lastError}\n`;
    }
    this.consoleEl.textContent = out || '尚无输出。点击“运行”可执行 .nprog 程序；点击“编译”会使用系统内的编译器程序生成 .nbyte 缓存。';
    this.consoleEl.scrollTop = this.consoleEl.scrollHeight;
  }
  _updateMeta() {
    if (!this.nameEl) return;
    const name = this._displayName();
    this.nameEl.textContent = name;
    this.dirtyEl.classList.toggle('show', this.dirty);
    this.wv?.setTitle(`${this.dirty ? '● ' : ''}${name}${this.kernelFor ? ' · 内核' : ''} — 编辑器`);
    const lines = this.text.split('\n');
    const ext = this.path ? extName(this.path) : '.nprog';
    const lang = ext === '.kernel' || ext === '.nprog' ? 'NestedOS 程序语言' : ext === '.md' ? 'Markdown' : ext === '.json' ? 'JSON' : '纯文本';
    this.langEl.textContent = lang;
    this.textarea.wrap = 'off';
    this.gutterEl.innerHTML = lines.map((_, i) => `<div>${i + 1}</div>`).join('');
    this.statsEl.textContent = `${lines.length} 行 · ${this.text.length} 字符 · ${fmtBytes(byteLength(this.text))}`;
    this._updateCursor();
  }
  _updateCursor() {
    if (!this.textarea || !this.cursorEl) return;
    const pos = this.textarea.selectionStart || 0;
    const before = this.text.slice(0, pos);
    const line = before.split('\n').length;
    const col = pos - before.lastIndexOf('\n');
    this.cursorEl.textContent = `行 ${line}，列 ${col}`;
  }
  _onKey(e) {
    if (!this.os.isWindowFocused?.(this.win)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); this.save(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); this.run(); return; }
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const s = this.textarea.selectionStart, en = this.textarea.selectionEnd;
      this.textarea.value = this.textarea.value.slice(0, s) + '  ' + this.textarea.value.slice(en);
      this.textarea.selectionStart = this.textarea.selectionEnd = s + 2;
      this.text = this.textarea.value; this._syncState(); this._updateMeta();
      return;
    }
    if (e.key === 'Escape' && this.pickerEl) { this.pickerEl.remove(); this.pickerEl = null; }
  }
  async _confirmDiscardIfDirty(actionLabel = '继续') {
    if (!this.dirty) return true;
    const ans = await this.systemView.modal({
      title: '文件尚未保存', icon: 'warning',
      message: `“${this._displayName()}” 有未保存的修改。要在${actionLabel}前保存吗？`,
      buttons: [{ label: '取消', value: null }, { label: '放弃修改', value: 'discard', danger: true }, { label: '保存', value: 'save', primary: true }],
    });
    if (ans === null) return false;
    if (ans === 'save') return await this.save(false);
    return true;
  }
  async openFileInteractive(path, mode = 'normal') {
    const p = normalizePath(path, this.path ? dirName(this.path) : '/');
    if (!this.system.vfs.exists(p) || this.system.vfs.isDir(p)) { this.systemView.toast('文件不存在', 'warning', p); return false; }
    if (this.path === p) return true;
    if (!(await this._confirmDiscardIfDirty('打开其他文件'))) return false;
    this.path = p;
    this.kernelFor = mode === 'kernel' ? (p.match(/inner-\d+/) || [null])[0] : (this.kernelFor && mode !== 'normal' ? this.kernelFor : null);
    if (mode === 'kernel') {
      // find which child owns this kernel path
      const child = this.system.childrenSystems().find((c) => c.kernelPath === p);
      this.kernelFor = child?.id || this.kernelFor;
    }
    try { this.text = this.system.vfs.readFile(p); } catch (e) { this.systemView.toast('读取失败：' + e.message, 'error'); return false; }
    this.savedText = this.text;
    this._syncState();
    this._rebuild();
    return true;
  }
  _rebuild() {
    const container = this.el.parentNode;
    this.el.remove();
    this.el = h('div', { class: 'editor-app' });
    container.appendChild(this.el);
    this._build();
    this._renderContent();
  }
  async newFile() {
    if (!(await this._confirmDiscardIfDirty('新建文件'))) return;
    try {
      this.system.vfs.mkdirp('/Programs');
      let i = 1, p = '/Programs/untitled.nprog';
      while (this.system.vfs.exists(p)) p = `/Programs/untitled-${++i}.nprog`;
      const tpl = `// 新建程序 — 可修改循环次数、消息内容与系统调用\nprogram untitled v1\n\nlet i = 0;\nwhile (i < 5) {\n  sys.print("hello " + i);\n  i = i + 1;\n}\n`;
      this.system.vfs.writeFile(p, tpl, { overwrite: false });
      this.path = p; this.kernelFor = null; this.text = tpl; this.savedText = tpl;
      this._syncState();
      this.os.onFileChanged(this.system, p);
      this.os.saveStateDebounced();
      this._rebuild();
    } catch (e) { this.systemView.toast('新建失败：' + e.message, 'error'); }
  }
  save(showNotify = true) {
    if (!this.path) {
      try {
        this.system.vfs.mkdirp('/Programs');
        let i = 1, p = '/Programs/untitled.nprog';
        while (this.system.vfs.exists(p)) p = `/Programs/untitled-${++i}.nprog`;
        this.path = p;
      } catch (e) { this.systemView.toast('保存失败：' + e.message, 'error'); return false; }
    }
    try {
      const oldSize = this.system.vfs.exists(this.path) && !this.system.vfs.isDir(this.path) ? byteLength(this.system.vfs.readFile(this.path)) : 0;
      const deltaKb = Math.max(0, (byteLength(this.text) - oldSize) / 1024);
      if (!this.system.canStoreKb(deltaKb)) { this.systemView.toast('保存失败：存储配额不足', 'error'); this.appState.localLog.push({ kind: 'error', text: '保存失败：存储配额不足' }); this._renderConsole(); return false; }
      this.system.vfs.writeFile(this.path, this.text, { overwrite: true });
      this.savedText = this.text;
      this._syncState();
      if (!this.path.endsWith('.kernel') && !this.path.endsWith('.nprog')) { /* still saved */ }
      this.os.onFileChanged(this.system, this.path);
      if (showNotify) this.os.notify(this.system, { title: '文件已保存', body: this.path, type: 'success', silent: true });
      this.appState.localLog.push({ kind: 'save', text: `已保存 ${this.path}（${byteLength(this.text)} 字节）` });
      this.os.saveStateDebounced();
      this._rebuild();
      return true;
    } catch (e) {
      this.systemView.toast('保存失败：' + e.message, 'error');
      this.appState.localLog.push({ kind: 'error', text: '保存失败：' + e.message });
      this._renderConsole();
      return false;
    }
  }
  run() {
    if (this.dirty || !this.path) {
      if (!this.save(false)) return;
    }
    if (!this.path) return;
    const ext = extName(this.path);
    this.appState.localLog = [];
    if (ext === '.kernel' || ext === '.nprog') {
      try {
        const program = this.system.compileSource(this.text, this.path);
        if (ext === '.kernel') {
          this.appState.localLog.push({ kind: 'compile', text: `内核源码语法有效 · ${program.opCount} 条字节码指令 · 常量折叠：${program.compiledWith.foldConstants ? '开' : '关'}` });
          this.appState.localLog.push({ kind: 'info', text: '内核修改会在父系统进程管理器中“重启”该实例后生效。' });
          this._renderConsole(); this._updateMeta();
          return;
        }
        const res = this.system.spawnProgram(this.path, { parentPid: 0, cwd: dirnameSafe(this.path) });
        if (!res.ok) {
          this.appState.localLog.push({ kind: 'error', text: `启动失败：${res.error}` });
        } else {
          this.appState.runPids.unshift(res.pid);
          if (this.appState.runPids.length > 8) this.appState.runPids.length = 8;
          this.appState.localLog.push({ kind: 'run', text: `已启动 ${baseName(this.path)} · PID ${res.pid} · ${program.opCount} 条字节码 · 优先级 ${res.proc.priority} · 配额 ${res.proc.quota}` });
          this.os.notify(this.system, { title: '程序已启动', body: `${baseName(this.path)} · PID ${res.pid}`, type: 'info', silent: true });
          this.os.saveStateDebounced();
        }
      } catch (e) {
        this.appState.localLog.push({ kind: 'error', text: `编译失败：${e.message}` });
      }
    } else {
      this.appState.localLog.push({ kind: 'info', text: `“${baseName(this.path)}” 不是 .nprog 程序文件；可用“编译”检查文本，但运行仅支持程序文件。` });
    }
    this._renderConsole();
    this._updateMeta();
  }
  compile() {
    if (!this.path) this.save(false);
    try {
      const info = this.system.getCompilerInfo();
      const path = this.path || '/Programs/untitled.nprog';
      const { program, cachePath } = this.system.compileSourceToCache(this.text, path);
      this.appState.localLog.push({ kind: 'compile', text: `编译器选项：optimize_constants=${info.options.optimize_constants}, strict=${info.options.strict}` });
      this.appState.localLog.push({ kind: 'compile', text: `编译成功：${program.opCount} 条字节码指令，${Object.keys(program.functions).length - 1} 个 proc，${Object.keys(program.syscalls).length} 个 syscall → ${cachePath}` });
      const cp = info.options.cache_dir || '/System/cache';
      this.os.notify(this.system, { title: '编译完成', body: `${program.opCount} 条指令 · ${cachePath}`, type: 'success', silent: true });
      this.os.onFileChanged(this.system, cachePath);
      this.os.saveStateDebounced();
    } catch (e) {
      this.appState.localLog.push({ kind: 'error', text: `编译失败：${e.message}` });
    }
    this._renderMeta();
  }
  _renderMeta() { this._renderConsole(); this._updateMeta(); }
  showFilePicker() {
    if (this.pickerEl) { this.pickerEl.remove(); this.pickerEl = null; return; }
    let files = [];
    try { files = this.system.vfs.findFiles((n, p) => /\.(nprog|kernel|txt|md|json|log|nbyte)$/i.test(p) || p.startsWith('/System/'), '/'); } catch (e) { /* ignore */ }
    const pop = h('div', { class: 'popover editor-picker' });
    pop.appendChild(h('div', { class: 'menu-title', text: '打开本系统文件' }));
    const list = h('div', { class: 'editor-picker-list' });
    for (const fp of files.slice(0, 80)) {
      const b = h('button', { class: `editor-pick-item ${fp === this.path ? 'active' : ''}`, type: 'button' });
      b.innerHTML = `<span class="file-badge kind-${fileIconName(fp)}">${icon(fileIconName(fp))}</span><span class="pick-text"><b>${esc(baseName(fp))}</b><small>${esc(dirName(fp))}</small></span>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.pickerEl?.remove(); this.pickerEl = null; this.openFileInteractive(fp, fp.endsWith('.kernel') ? 'kernel' : 'normal'); });
      list.appendChild(b);
    }
    if (!files.length) list.appendChild(h('div', { class: 'empty-note', text: '本系统没有可编辑的文本文件' }));
    pop.appendChild(list);
    const r = this.openBtn.getBoundingClientRect(), pr = this.el.getBoundingClientRect();
    const scale = pr.width / (this.el.offsetWidth || 1) || 1;
    pop.style.left = Math.max(8, (r.left - pr.left) / scale) + 'px';
    pop.style.top = ((r.bottom - pr.top) / scale + 6) + 'px';
    this.el.appendChild(pop);
    this.pickerEl = pop;
    this.os.setActivePopup(this.systemView, 'editor-picker');
  }
  onProgramOutput(proc, line) {
    if (this.appState.runPids.includes(proc.pid)) this._consoleDirty = true;
  }
  onExternalFileChange(path) {
    if (path === this.path && !this.dirty) {
      try {
        const t = this.system.vfs.readFile(path);
        if (t !== this.text) { this.text = t; this.savedText = t; this._syncState(); this.textarea.value = t; this._updateMeta(); }
      } catch (e) { /* ignore */ }
    }
  }
  tickUi(now, tickCount) {
    // Poll tracked process outputs at ~6 Hz.
    if (this._lastOutTick !== undefined && tickCount - this._lastOutTick < 5) return;
    this._lastOutTick = tickCount;
    if (this.appState.runPids.length) {
      let changed = !!this._consoleDirty;
      let sig = '';
      for (const pid of this.appState.runPids) {
        const p = this.system.findProc(pid);
        if (p) sig += `${pid}:${p.status}:${p.output.length}:${p.error?.message || ''}|`;
      }
      if (sig !== this._outSig) { this._outSig = sig; changed = true; }
      if (changed) { this._consoleDirty = false; this._renderConsole(); }
    }
    this._syncProgramDisplay();
  }
  _activeDisplayProc() {
    for (const pid of this.appState.runPids) {
      const p = this.system.findProc(pid);
      if (p && p.display) return p;
    }
    return null;
  }
  _syncProgramDisplay() {
    if (!this.displayWrap) return;
    const p = this._activeDisplayProc();
    if (!p) {
      if (!this.displayWrap.hidden) { this.displayWrap.hidden = true; this._displaySig = ''; }
      return;
    }
    if (this.displayWrap.hidden) this.displayWrap.hidden = false;
    const sig = `${p.pid}:${p.display.seq || 0}:${p.display.kind}`;
    if (sig === this._displaySig) return;
    this._displaySig = sig;
    try { this._renderProgramDisplay(p); }
    catch (e) {
      this.displayInfoEl.textContent = `PID ${p.pid} · 显示提交失败：${e.message || e}`;
    }
  }
  _renderProgramDisplay(proc) {
    const d = proc.display, c = this.displayCanvas;
    if (!d || !c) return;
    if (d.kind === '2d') {
      const spec = d.spec || {};
      const W = Math.max(64, Math.min(1920, Math.round(Number(spec.width) || 640)));
      const H = Math.max(48, Math.min(1080, Math.round(Number(spec.height) || 360)));
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const ctx = c.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = typeof spec.background === 'string' ? spec.background : '#0a0c18';
      ctx.fillRect(0, 0, W, H);
      const shapes = Array.isArray(spec.shapes) ? spec.shapes : [];
      for (const s of shapes) this._drawShape(ctx, s, W, H);
      this.displayInfoEl.textContent = `PID ${proc.pid} · 二维显示列表 #${d.seq} · ${W}×${H} · ${shapes.length} 个图元 · T+${Number(d.at || 0).toFixed(2)}s`;
      return;
    }
    if (d.kind === '3d') {
      const res = d.resource, st = d.state || {};
      let sim = null, fx = null, t = Number(st.t) || 0;
      if (res.simulated !== false) {
        sim = SIM.initialSim(res, { pad: st.pad || 'A' });
        fx = SIM.initialFx(res);
        if (st.sim && typeof st.sim === 'object') Object.assign(sim, st.sim);
        for (const k of ['t', 'x', 'y', 'z', 'rotor', 'yaw', 'pitch', 'roll', 'crashed']) {
          if (st[k] !== undefined) sim[k] = st[k];
        }
        if (st.pos && typeof st.pos === 'object') sim.pos = { ...sim.pos, ...st.pos };
        if (st.rotorDeg !== undefined) sim.rotorAngle = Number(st.rotorDeg) * Math.PI / 180;
        if (Number.isFinite(Number(st.t))) { sim.t = Number(st.t); fx.time = Number(st.t); }
        t = sim.t;
      }
      if (c.width < 4 || c.height < 4) { c.width = 960; c.height = 540; }
      const ok = getSceneDevice().renderView({
        canvas: c, resource: res, sim, fx, cameraMode: st.cameraMode || 'show',
        cameraState: st.camera || null, t,
      });
      this.displayInfoEl.textContent = `PID ${proc.pid} · 三维场景提交 #${d.seq} · ${res.name || res.id || '场景'} · ${ok ? '显示设备已绘制' : '等待画面区域'} · T+${Number(d.at || 0).toFixed(2)}s`;
      return;
    }
    this.displayInfoEl.textContent = `PID ${proc.pid} · 未知显示提交类型`;
  }
  _drawShape(ctx, s, W, H) {
    if (!s || typeof s !== 'object') return;
    const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
    const str = (v, d) => (typeof v === 'string' && v ? v : d);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, num(s.opacity, 1)));
    ctx.lineWidth = Math.max(0.1, num(s.lineWidth, 2));
    const fill = str(s.fill, null), stroke = str(s.stroke, null);
    if (fill) ctx.fillStyle = fill;
    if (stroke) ctx.strokeStyle = stroke;
    const type = String(s.type || '').toLowerCase();
    if (type === 'rect') {
      const x = num(s.x), y = num(s.y), w = num(s.w ?? s.width), hh = num(s.h ?? s.height);
      const r = Math.max(0, Math.min(num(s.radius ?? s.r, 0), Math.abs(w) / 2, Math.abs(hh) / 2));
      const path = () => {
        if (r > 0 && ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, hh, r); }
        else { ctx.beginPath(); ctx.rect(x, y, w, hh); }
      };
      if (fill) { path(); ctx.fill(); }
      if (stroke) { path(); ctx.stroke(); }
    } else if (type === 'circle' || type === 'ellipse') {
      const cx = num(s.cx ?? s.x), cy = num(s.cy ?? s.y);
      const rx = Math.max(0, num(s.r ?? s.rx, 8));
      const ry = Math.max(0, num(s.ry ?? s.r, rx));
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, num(s.rotation, 0), 0, Math.PI * 2);
      if (fill) ctx.fill();
      if (stroke) ctx.stroke();
    } else if (type === 'line') {
      ctx.beginPath();
      ctx.moveTo(num(s.x1 ?? s.x), num(s.y1 ?? s.y));
      ctx.lineTo(num(s.x2, W), num(s.y2, H));
      ctx.strokeStyle = stroke || fill || '#ffffff';
      ctx.stroke();
    } else if (type === 'poly' || type === 'polygon') {
      const pts = Array.isArray(s.points) ? s.points : [];
      if (pts.length >= 2) {
        ctx.beginPath();
        pts.forEach((p, i) => {
          const x = Array.isArray(p) ? num(p[0]) : num(p.x);
          const y = Array.isArray(p) ? num(p[1]) : num(p.y);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        if (s.closed !== false) ctx.closePath();
        if (fill) ctx.fill();
        if (stroke) ctx.stroke();
      }
    } else if (type === 'text') {
      const size = Math.max(6, Math.min(240, num(s.size, 16)));
      const weight = num(s.weight, 500);
      ctx.font = `${weight} ${size}px "Segoe UI", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = str(s.align, 'left');
      ctx.textBaseline = str(s.baseline, 'alphabetic');
      ctx.fillStyle = fill || '#f2efff';
      ctx.fillText(String(s.text ?? ''), num(s.x), num(s.y));
    }
    ctx.restore();
  }
  async beforeClose() {
    return await this._confirmDiscardIfDirty('关闭');
  }
  closePicker() { if (this.pickerEl) { this.pickerEl.remove(); this.pickerEl = null; } }
  onWindowResized() { this.closePicker(); }
  onRestored() { this._renderConsole(); }
  destroy() { this.closePicker(); }
}

function statusLabel(st) {
  return st === 'ready' ? '就绪' : st === 'running' ? '运行中' : st === 'waiting' ? '等待' : st === 'suspended' ? '已挂起' : st === 'ended' ? '已结束' : st === 'error' ? '异常' : st;
}
function dirnameSafe(p) {
  const i = String(p).lastIndexOf('/');
  return i <= 0 ? '/' : p.slice(0, i);
}
function fileIconName(p) {
  if (p.endsWith('.kernel')) return 'kernel';
  if (p.endsWith('.nprog') || p.endsWith('.nbyte')) return 'program';
  if (p.endsWith('.md') || p.endsWith('.txt') || p.endsWith('.json')) return 'text';
  return 'file';
}
