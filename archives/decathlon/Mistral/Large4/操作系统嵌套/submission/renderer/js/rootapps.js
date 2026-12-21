/* 根系统应用（宿主直接实现）：文件管理器、电子表格、小组件、编辑器、任务管理器、设置、操作说明。 */
(function () {
  'use strict';
  const { fsGet, fsWrite, fsList, fsMkdir, fsDelete, fsRename, fsCopy, fsRead } = SysCore;
  const W = () => window.World;

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, text, testid, fn) { const b = el('button', cls, text); if (testid) b.dataset.testid = testid; b.addEventListener('click', (e) => { e.stopPropagation(); fn(e); }); return b; }

  // ============ 电子表格 ============
  const COLS = 12, ROWS = 40;
  const colName = (i) => String.fromCharCode(65 + i);
  const addrOf = (r, c) => colName(c) + (r + 1);
  function parseAddr(a) { const m = /^([A-Z]+)([0-9]+)$/.exec(a); return { c: m[1].charCodeAt(0) - 65, r: parseInt(m[2]) - 1 }; }

  class Spreadsheet {
    constructor(win) {
      this.win = win;
      this.wb = { format: 'nos-sheet/1', title: '未命名工作簿', cells: {}, dirty: false };
      this.path = null;
      this.sel = null; this.editing = null;
      this.undoStack = []; this.redoStack = [];
      this.clip = null;
    }
    mount(body) {
      this.root = el('div', 'sheet-wrap');
      const bar = el('div', 'sheet-toolbar');
      this.fileInput = el('input', 'input'); this.fileInput.dataset.testid = 'sheet-filename'; this.fileInput.style.width = '180px';
      this.formula = el('input', 'input sheet-formula'); this.formula.dataset.testid = 'sheet-formula';
      bar.appendChild(btn('btn', '新建', 'sheet-new', () => this.newWb()));
      bar.appendChild(btn('btn', '打开', 'sheet-open', () => this.openDlg()));
      bar.appendChild(btn('btn', '保存', 'sheet-save', () => this.save()));
      bar.appendChild(btn('btn', '撤销', 'sheet-undo', () => this.undo()));
      bar.appendChild(btn('btn', '重做', 'sheet-redo', () => this.redo()));
      bar.appendChild(btn('btn', '复制', 'sheet-copy', () => this.copy()));
      bar.appendChild(btn('btn', '粘贴', 'sheet-paste', () => this.paste()));
      bar.appendChild(this.fileInput);
      bar.appendChild(this.formula);
      this.root.appendChild(bar);
      const gw = el('div', 'sheet-grid-wrap');
      this.grid = el('table', 'sheet-grid'); this.grid.dataset.testid = 'sheet-grid';
      gw.appendChild(this.grid);
      this.root.appendChild(gw);
      this.status = el('div', 'sheet-status', '');
      this.root.appendChild(this.status);
      body.appendChild(this.root);
      this.render();
      if (this._pendingPath) { const p = this._pendingPath; this._pendingPath = null; this.openFile(p); }
    }
    newWb() { this.wb = { format: 'nos-sheet/1', title: '未命名工作簿', cells: {}, dirty: true }; this.path = null; this.render(); }
    openFile(path) {
      const r = fsRead(W().root.fs, path);
      if (!r.ok) { this.status.textContent = '打开失败: ' + r.err; return; }
      try { this.wb = JSON.parse(r.content); this.wb.dirty = false; this.path = path; this.pushUndo(); this.render(); } catch (e) { this.status.textContent = '解析失败'; }
    }
    openDlg() {
      const p = prompt('输入工作簿路径（如 /Demo/sample.sheet）:', this.path || '/Demo/sample.sheet');
      if (p) this.openFile(p);
    }
    save() {
      if (!this.path) { this.path = prompt('保存路径:', '/Documents/' + this.wb.title + '.sheet'); if (!this.path) return; }
      const r = fsWrite(W().root.fs, this.path, JSON.stringify(this.wb));
      if (r.ok) { this.wb.dirty = false; W().saveSoon(); this.status.textContent = '已保存到 ' + this.path; this.render(); }
      else this.status.textContent = '保存失败: ' + r.err;
    }
    pushUndo() { this.undoStack.push(JSON.stringify(this.wb.cells)); if (this.undoStack.length > 50) this.undoStack.shift(); this.redoStack = []; }
    undo() { if (this.undoStack.length) { this.redoStack.push(JSON.stringify(this.wb.cells)); this.wb.cells = JSON.parse(this.undoStack.pop()); this.wb.dirty = true; this.recalc(); this.publish(); this.render(); } }
    redo() { if (this.redoStack.length) { this.undoStack.push(JSON.stringify(this.wb.cells)); this.wb.cells = JSON.parse(this.redoStack.pop()); this.wb.dirty = true; this.recalc(); this.publish(); this.render(); } }
    copy() {
      if (this.sel) { const a = parseAddr(this.sel); this.clip = { addr: this.sel, cell: this.wb.cells[this.sel] || null };
        W().clipboard.push(this.sel + ' = ' + this.cellDisplay(this.sel)); }
    }
    paste() {
      if (!this.clip || !this.sel) return;
      this.pushUndo();
      const a = parseAddr(this.sel);
      if (this.clip.cell) this.wb.cells[this.sel] = JSON.parse(JSON.stringify(this.clip.cell));
      else delete this.wb.cells[this.sel];
      this.wb.dirty = true; this.recalc(); this.publish(); this.render();
    }
    cellDisplay(addr) {
      const c = this.wb.cells[addr];
      if (!c) return '';
      return c.f ? ('=' + c.f + ' → ' + (c.v ?? '')) : String(c.v ?? '');
    }
    setCell(addr, text) {
      this.pushUndo();
      if (text === '') { delete this.wb.cells[addr]; }
      else if (text.startsWith('=')) {
        const f = text.slice(1);
        const r = evalFormula(f.replace(/^=/, ''), this.wb.cells);
        this.wb.cells[addr] = { f, v: r.ok ? r.v : undefined, err: r.ok ? undefined : r.err };
      } else {
        const n = parseFloat(text);
        this.wb.cells[addr] = { v: (text !== '' && !isNaN(n)) ? n : text };
      }
      this.wb.dirty = true;
      this.recalc(); this.publish(); this.render();
    }
    recalc() {
      // 迭代重算直到稳定，检测循环依赖
      for (let iter = 0; iter < 20; iter++) {
        let changed = false, cyc = false;
        for (const addr of Object.keys(this.wb.cells)) {
          const c = this.wb.cells[addr];
          if (c.f) {
            const r = evalFormula(c.f, this.wb.cells);
            const nv = r.ok ? r.v : undefined;
            if (r.err === '循环依赖') cyc = true;
            if (nv !== c.v || (r.err && r.err !== c.err)) { c.v = nv; c.err = r.err; changed = true; }
          }
        }
        if (!changed) break;
        if (cyc) break;
      }
      this.status.textContent = (this.wb.dirty ? '● 未保存' : '已保存') + (this.path ? ' · ' + this.path : '') + (Object.keys(this.wb.cells).some(a => this.wb.cells[a].err) ? ' · 存在错误: ' + Object.keys(this.wb.cells).filter(a => this.wb.cells[a].err).map(a => a + ':' + this.wb.cells[a].err).join(', ') : '');
    }
    publish() {
      // 发布所有匹配的订阅
      const subs = W().chartSubs.filter(s => s.workbook === (this.wb.title + (this.path ? ' (' + this.path + ')' : '')) || s.workbookPath === this.path || s.workbook === this.wb.title);
      for (const s of W().chartSubs) {
        if (s.workbookPath === this.path || s.workbook === this.wb.title) {
          const vals = readRange(this.wb.cells, s.range);
          s.version++;
          W().deliver(s.sysId, { type: 'data', subId: s.subId, version: s.version, workbook: this.wb.title, range: s.range, labelCol: s.labelCol, series: s.series, values: vals });
        }
      }
    }
    render() {
      this.fileInput.value = this.path || this.wb.title + (this.wb.dirty ? ' *' : '');
      this.grid.innerHTML = '';
      const hr = el('tr');
      hr.appendChild(el('th', '', ''));
      for (let c = 0; c < COLS; c++) hr.appendChild(el('th', '', colName(c)));
      this.grid.appendChild(hr);
      for (let r = 0; r < ROWS; r++) {
        const tr = el('tr');
        const th = el('th', 'rowhead', String(r + 1));
        tr.appendChild(th);
        for (let c = 0; c < COLS; c++) {
          const addr = addrOf(r, c);
          const td = el('td');
          td.dataset.testid = 'sheet-cell';
          td.dataset.cellAddress = addr;
          const cell = this.wb.cells[addr];
          td.textContent = cell ? (cell.err ? '#ERR' : (cell.v !== undefined ? String(cell.v) : '')) : '';
          if (cell && cell.err) td.title = cell.err;
          if (this.sel === addr) td.classList.add('sel');
          td.addEventListener('click', (e) => { e.stopPropagation(); this.sel = addr; this.editing = addr; this.formula.value = cell && cell.f ? '=' + cell.f : (cell ? String(cell.v ?? '') : ''); this.render(); const td2 = this.grid.querySelector('[data-cell-address="' + addr + '"]'); if (td2) this.startEdit(td2, addr); });
          td.addEventListener('dblclick', (e) => { e.stopPropagation(); });
          tr.appendChild(td);
        }
        this.grid.appendChild(tr);
      }
      this.recalc();
    }
    startEdit(td, addr) {
      // 双击/再次点击进入编辑：用输入框覆盖
      if (this._editInput) return;
      const inp = document.createElement('input');
      inp.className = 'input'; inp.style.cssText = 'width:100%;padding:1px 4px';
      inp.value = this.formula.value;
      td.textContent = ''; td.appendChild(inp); td.classList.add('editing');
      inp.focus(); inp.select();
      const done = (commit) => {
        if (commit) this.setCell(addr, inp.value);
        else { this.editing = null; this._editInput = null; this.render(); }
      };
      inp.addEventListener('blur', () => { const v = inp.value; this._editInput = null; this.editing = null; this.setCell(addr, v); });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); const v = inp.value; inp.blur(); this.setCell(addr, v); this.sel = addrOf(parseAddr(addr).r + 1, parseAddr(addr).c); this.render(); }
        else if (e.key === 'Escape') { this._editInput = null; this.editing = null; this.render(); }
        e.stopPropagation();
      });
      this._editInput = inp;
    }
  }
  function readRange(cells, range) {
    const m = /^([A-Z]+)([0-9]+):([A-Z]+)([0-9]+)$/.exec(range);
    const rows = [];
    if (!m) return { rows };
    const c1 = m[1].charCodeAt(0) - 65, r1 = parseInt(m[2]) - 1, c2 = m[3].charCodeAt(0) - 65, r2 = parseInt(m[4]) - 1;
    for (let r = r1; r <= r2; r++) {
      const row = {};
      for (let c = c1; c <= c2; c++) row[colName(c)] = cells[addrOf(r, c)] ? (cells[addrOf(r, c)].v ?? '') : '';
      rows.push(row);
    }
    return { rows };
  }
  // 公式求值：四则/括号/单元格与区域引用/SUM
  function evalFormula(f, cells, stack) {
    stack = stack || [];
    let i = 0;
    const s = f;
    function peek() { return s[i]; }
    function parseExpr() {
      let v = parseTerm();
      while (peek() === '+' || peek() === '-') { const o = s[i++]; const r = parseTerm(); v = o === '+' ? v + r : v - r; }
      return v;
    }
    function parseTerm() {
      let v = parseFactor();
      while (peek() === '*' || peek() === '/') { const o = s[i++]; const r = parseFactor(); if (o === '/' && r === 0) throw { err: '除以零' }; v = o === '*' ? v * r : v / r; }
      return v;
    }
    function parseFactor() {
      if (peek() === '-') { i++; return -parseFactor(); }
      if (peek() === '(') { i++; const v = parseExpr(); if (peek() !== ')') throw { err: '缺少括号' }; i++; return v; }
      if (/[0-9.]/.test(peek() || '')) { let j = i; while (/[0-9.]/.test(s[j] || '')) j++; const v = parseFloat(s.slice(i, j)); i = j; return v; }
      if (/[A-Za-z]/.test(peek() || '')) {
        let j = i; while (/[A-Za-z0-9:]/.test(s[j] || '')) j++;
        const tok = s.slice(i, j).toUpperCase(); i = j;
        if (peek() === '(') { // 函数
          i++;
          if (tok === 'SUM') {
            const arg = parseExpr();
            if (peek() !== ')') throw { err: '缺少括号' }; i++;
            if (!Array.isArray(arg)) throw { err: 'SUM 参数应为区域' };
            let sum = 0; for (const v of arg) sum += (typeof v === 'number' ? v : 0);
            return sum;
          }
          throw { err: '未知函数 ' + tok };
        }
        const rm = /^([A-Z]+)([0-9]+):([A-Z]+)([0-9]+)$/.exec(tok);
        if (rm) {
          const c1 = rm[1].charCodeAt(0) - 65, r1 = parseInt(rm[2]) - 1, c2 = rm[3].charCodeAt(0) - 65, r2 = parseInt(rm[4]) - 1;
          const out = [];
          for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
            const a = addrOf(r, c);
            if (stack.includes(a)) throw { err: '循环依赖' };
            const cell = cells[a];
            out.push(cell ? (typeof cell.v === 'number' ? cell.v : (cell.f ? evalFormula(cell.f.replace(/^=/, ''), cells, stack.concat(a)).v : parseFloat(cell.v) || 0)) : 0);
          }
          return out;
        }
        const m2 = /^([A-Z]+)([0-9]+)$/.exec(tok);
        if (m2) {
          if (stack.includes(tok)) throw { err: '循环依赖' };
          const cell = cells[tok];
          if (!cell) return 0;
          if (cell.f) { const r = evalFormula(cell.f.replace(/^=/, ''), cells, stack.concat(tok)); if (!r.ok) throw r; return typeof r.v === 'number' ? r.v : 0; }
          return typeof cell.v === 'number' ? cell.v : (parseFloat(cell.v) || 0);
        }
        throw { err: '无效引用 ' + tok };
      }
      throw { err: '无效表达式' };
    }
    try { const v = parseExpr(); return { ok: true, v }; } catch (e) { return { ok: false, err: e.err || '无效公式' }; }
  }

  // ============ 文件管理器 ============
  class FilesApp {
    constructor(win, sys) { this.win = win; this.sys = sys || W().root; this.cwd = '/'; this.sel = new Set(); this.clip = null; }
    mount(body) {
      this.root = el('div', 'fm');
      this.nav = el('div', 'fm-nav');
      this.main = el('div', 'fm-main');
      const tb = el('div', 'fm-toolbar');
      tb.appendChild(btn('btn', '新建文件', 'files-new-file', () => this.newFile()));
      tb.appendChild(btn('btn', '新建目录', 'files-new-folder', () => { fsMkdir(this.sys.fs, this.cwd + '/新建目录'); this.render(); }));
      tb.appendChild(btn('btn', '重命名', 'files-rename', () => this.rename()));
      tb.appendChild(btn('btn', '复制', 'files-copy', () => { this.clip = [...this.sel].map(s => this.join(s)); }));
      tb.appendChild(btn('btn', '粘贴', 'files-paste', () => this.paste()));
      tb.appendChild(btn('btn', '删除', 'files-delete', () => this.del()));
      tb.appendChild(btn('btn', '打开', 'files-open', () => this.openSel()));
      this.main.appendChild(tb);
      this.pathInput = el('input', 'input'); this.pathInput.dataset.testid = 'files-path';
      const pbar = el('div', 'fm-path'); pbar.appendChild(this.pathInput);
      this.main.appendChild(pbar);
      this.list = el('div', 'fm-list'); this.list.dataset.testid = 'files-list';
      this.list.addEventListener('dragover', (e) => { e.preventDefault(); });
      this.list.addEventListener('drop', (e) => {
        e.preventDefault();
        const data = e.dataTransfer.getData('text/nos-file');
        if (!data) return;
        const [srcSysId, srcPath] = data.split('|');
        const srcSys = W().get(srcSysId);
        if (!srcSys) return;
        const name = srcPath.split('/').pop();
        const dst = this.join(name);
        const r = fsCopy(srcSys.fs, srcPath, this.sys.fs, dst);
        if (!r.ok) window.UI.toast('传递失败: ' + r.err + '（可能存储配额不足）');
        else { window.UI.notify('文件传递', srcSys.name + ' → ' + this.sys.name + ': ' + name); W().saveSoon(); }
        this.render();
      });
      this.main.appendChild(this.list);
      this.root.appendChild(this.nav); this.root.appendChild(this.main);
      body.appendChild(this.root);
      this.pathInput.addEventListener('change', () => { this.cwd = this.pathInput.value || '/'; this.render(); });
      this.render();
    }
    join(name) { return this.cwd === '/' ? '/' + name : this.cwd + '/' + name; }
    navItems() { return this.sys.isRoot ? ['/', '/Documents', '/Demo', '/Downloads', '/System', '/回收站'] : ['/', '/Apps', '/Programs', '/System', '/Demo', '/Documents']; }
    render() {
      this.pathInput.value = this.cwd;
      this.nav.innerHTML = '';
      for (const p of this.navItems()) {
        const d = el('div', 'fm-nav-item' + (this.cwd === p ? ' cur' : ''), p);
        d.dataset.testid = 'files-nav'; d.dataset.filePath = p;
        d.addEventListener('click', () => { this.cwd = p; this.sel.clear(); this.render(); });
        this.nav.appendChild(d);
      }
      this.list.innerHTML = '';
      let items = [];
      if (this.sys.isRoot && this.cwd === '/回收站') items = W().recycle.map((f, i) => ({ name: f.name, type: 'file', size: (f.content || '').length, _rec: i }));
      else { const r = fsList(this.sys.fs, this.cwd); items = r && r.ok !== false && Array.isArray(r) ? r : (r && r.children ? r.children : []); }
      for (const it of items) {
        const path = this.join(it.name);
        const d = el('div', 'fm-item' + (this.sel.has(it.name) ? ' sel' : ''), (it.type === 'dir' ? '📁 ' : '📄 ') + it.name + (it.type === 'file' ? '  ' + (it.size || 0) + 'B' : ''));
        d.dataset.testid = 'files-item'; d.dataset.filePath = path; d.draggable = true;
        d.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/nos-file', this.sys.id + '|' + path); e.dataTransfer.effectAllowed = 'copy'; });
        d.addEventListener('click', (e) => { e.stopPropagation(); if (e.ctrlKey || e.metaKey) { this.sel.has(it.name) ? this.sel.delete(it.name) : this.sel.add(it.name); } else this.sel = new Set([it.name]); this.render(); });
        d.addEventListener('dblclick', (e) => { e.stopPropagation(); if (it.type === 'dir') { this.cwd = path; this.render(); } else this.openPath(path, it); });
        d.addEventListener('contextmenu', (e) => { e.preventDefault(); this.sel = new Set([it.name]); this.render(); });
        this.list.appendChild(d);
      }
    }
    newFile() { const name = prompt('文件名:', '新建文件.txt'); if (name) { fsWrite(this.sys.fs, this.join(name), ''); this.render(); } }
    rename() { for (const s of this.sel) { const nn = prompt('重命名为:', s); if (nn) fsRename(this.sys.fs, this.join(s), this.join(nn)); } this.render(); }
    del() {
      for (const s of this.sel) {
        const p = this.join(s);
        if (this.sys.isRoot) {
          const r = fsRead(this.sys.fs, p);
          if (r.ok) W().recycle.push({ name: s, content: r.content, from: p });
          fsDelete(this.sys.fs, p);
          window.UI.notify('文件删除', s + ' 已移入回收站');
        } else fsDelete(this.sys.fs, p);
      }
      this.sel.clear(); this.render(); W().saveSoon();
    }
    paste() {
      if (!this.clip) return;
      for (const src of this.clip) {
        const name = src.split('/').pop();
        const dst = this.join(name);
        if (fsGet(this.sys.fs, dst)) { if (!confirm('覆盖 ' + name + ' ?')) continue; }
        fsCopy(this.sys.fs, src, this.sys.fs, dst);
      }
      this.render();
    }
    openSel() { for (const s of this.sel) this.openPath(this.join(s)); }
    openPath(path, it) {
      if (this.sys.isRoot && this.cwd === '/回收站') {
        const idx = it._rec;
        const f = W().recycle[idx];
        if (f) { fsWrite(this.sys.fs, f.from || ('/Documents/' + f.name), f.content); W().recycle.splice(idx, 1); window.UI.notify('已恢复', f.name); this.render(); W().saveSoon(); }
        return;
      }
      if (path.endsWith('.sheet')) window.UI.openApp('spreadsheet', { path });
      else if (path.endsWith('.scene')) { const s = W().root.children[0]; window.UI.toast('在子系统中用播放器打开: ' + path); if (s) W().deliver(s.id, { type: 'input', kind: 'launch', app: '/Apps/player.mos', arg: path }); }
      else window.UI.openApp('editor', { path, sys: this.sys });
    }
  }

  // ============ 小组件 ============
  class WidgetsApp {
    constructor(win) { this.win = win; }
    mount(body) {
      const p = el('div');
      p.style.cssText = 'height:100%;overflow:auto;padding:10px;display:flex;flex-direction:column;gap:10px;background:#12141f;color:#eee';
      p.dataset.testid = 'widgets-panel';
      // 时钟日历
      const cal = el('div', 'widget-card'); cal.dataset.testid = 'widget-calendar';
      cal.innerHTML = '<h4>时钟与日历</h4>';
      this.clockEl = el('div', '', ''); this.clockEl.style.fontSize = '22px';
      this.calEl = el('div', '', '');
      const row = el('div', 'row');
      row.appendChild(btn('btn', '上月', 'widget-cal-prev', () => { this.calOffset--; this.renderCal(); }));
      row.appendChild(btn('btn', '下月', 'widget-cal-next', () => { this.calOffset++; this.renderCal(); }));
      cal.appendChild(this.clockEl); cal.appendChild(this.calEl); cal.appendChild(row);
      // 倒计时
      const tm = el('div', 'widget-card');
      tm.innerHTML = '<h4>倒计时</h4>';
      this.tmInput = el('input', 'input'); this.tmInput.dataset.testid = 'widget-timer-input'; this.tmInput.placeholder = '秒数'; this.tmInput.style.width = '80px';
      this.tmDisp = el('span', '', '0');
      tm.appendChild(this.tmInput); tm.appendChild(this.tmDisp);
      tm.appendChild(btn('btn primary', '开始', 'widget-timer-start', () => this.startTimer()));
      tm.appendChild(btn('btn', '暂停', 'widget-timer-pause', () => { this.tmPaused = !this.tmPaused; }));
      tm.appendChild(btn('btn', '重置', 'widget-timer-reset', () => { this.tmLeft = 0; this.tmDisp.textContent = '0'; }));
      // 秒表
      const sw = el('div', 'widget-card'); sw.innerHTML = '<h4>秒表</h4>';
      this.swDisp = el('span', '', '0.0s');
      sw.appendChild(this.swDisp);
      sw.appendChild(btn('btn', '开始/暂停', 'widget-stopwatch-toggle', () => { this.swRun = !this.swRun; }));
      sw.appendChild(btn('btn', '复位', 'widget-stopwatch-reset', () => { this.swRun = false; this.swT = 0; this.swDisp.textContent = '0.0s'; }));
      // 便笺
      const nt = el('div', 'widget-card'); nt.innerHTML = '<h4>便笺</h4>';
      this.note = el('textarea', 'input'); this.note.dataset.testid = 'widget-note-text'; this.note.style.cssText = 'width:100%;height:60px';
      nt.appendChild(this.note);
      nt.appendChild(btn('btn', '保存', 'widget-note-save', () => { W().notes.push(this.note.value); W().saveSoon(); window.UI.toast('便笺已保存'); }));
      // 剪贴板
      const cb = el('div', 'widget-card'); cb.innerHTML = '<h4>剪贴板历史</h4>';
      this.cbList = el('div'); this.cbList.dataset.testid = 'widget-clipboard-list';
      cb.appendChild(this.cbList);
      // 通知中心
      const nc = el('div', 'widget-card'); nc.innerHTML = '<h4>通知中心</h4>';
      this.ncList = el('div'); this.ncList.dataset.testid = 'widget-notifications';
      nc.appendChild(this.ncList);
      nc.appendChild(btn('btn', W().dnd ? '关闭免打扰' : '开启免打扰', 'widget-dnd', () => { W().dnd = !W().dnd; W().saveSoon(); this.render(); }));
      p.appendChild(cal); p.appendChild(tm); p.appendChild(sw); p.appendChild(nt); p.appendChild(cb); p.appendChild(nc);
      body.appendChild(p);
      this.calOffset = 0; this.tmLeft = 0; this.tmPaused = false; this.swRun = false; this.swT = 0;
      this.renderCal();
      this.tickInt = setInterval(() => this.tick(), 250);
      this.render();
    }
    renderCal() {
      const d = new Date();
      this.clockEl.textContent = d.toLocaleTimeString('zh-CN');
      const now = new Date(); now.setMonth(now.getMonth() + this.calOffset);
      const y = now.getFullYear(), m = now.getMonth();
      const first = new Date(y, m, 1).getDay();
      const days = new Date(y, m + 1, 0).getDate();
      let html = y + '年' + (m + 1) + '月<br>';
      const names = ['日', '一', '二', '三', '四', '五', '六'];
      html += names.map(n => n).join(' ') + '<br>';
      for (let i = 0; i < first; i++) html += '　';
      for (let d = 1; d <= days; d++) { html += (d === new Date().getDate() && this.calOffset === 0 ? '<b>' + d + '</b>' : d) + ' '; if ((first + d) % 7 === 0) html += '<br>'; }
      this.calEl.innerHTML = html;
    }
    startTimer() {
      const s = parseFloat(this.tmInput.value);
      if (isNaN(s) || s <= 0) return;
      this.tmLeft = s; this.tmPaused = false;
      this.tmEnd = W().root.clock + s;
    }
    tick() {
      this.clockEl && (this.clockEl.textContent = new Date().toLocaleTimeString('zh-CN'));
      if (this.tmEnd) {
        if (!this.tmPaused) this.tmLeft = Math.max(0, this.tmEnd - W().root.clock);
        this.tmDisp.textContent = this.tmLeft.toFixed(1);
        if (this.tmLeft <= 0 && !this._fired) { this._fired = true; window.UI.notify('倒计时结束', '设定的倒计时已到时'); setTimeout(() => this._fired = false, 1000); }
      }
      if (this.swRun) { this.swT += 0.25; this.swDisp.textContent = this.swT.toFixed(1) + 's'; }
      this.render();
    }
    render() {
      if (this.cbList) {
        this.cbList.innerHTML = '';
        for (const c of W().clipboard.slice(-20).reverse()) { const d = el('div', '', '📋 ' + c); d.style.cssText = 'padding:2px 4px;font-size:11px'; this.cbList.appendChild(d); }
      }
      if (this.ncList) {
        this.ncList.innerHTML = '';
        for (const n of W().notifications.slice(-30).reverse()) {
          const d = el('div', 'notif-item');
          d.innerHTML = '<div>' + n.text + '</div><div class="t">' + n.title + ' · t=' + n.t.toFixed(1) + 's</div>';
          this.ncList.appendChild(d);
        }
      }
    }
    unmount() { clearInterval(this.tickInt); }
  }

  // ============ 编辑器（根） ============
  class EditorApp {
    constructor(win, opts) { this.win = win; this.opts = opts || {}; }
    mount(body) {
      const ed = el('div', 'editor');
      const bar = el('div', 'editor-bar');
      this.fileInput = el('input', 'input'); this.fileInput.dataset.testid = 'editor-filename'; this.fileInput.style.width = '260px';
      bar.appendChild(btn('btn', '保存', 'editor-save', () => this.save()));
      bar.appendChild(btn('btn primary', '运行', 'editor-run', () => this.run()));
      bar.appendChild(this.fileInput);
      ed.appendChild(bar);
      this.ta = el('textarea'); this.ta.dataset.testid = 'editor-text'; this.ta.spellcheck = false;
      ed.appendChild(this.ta);
      body.appendChild(ed);
      const p = this.opts.path;
      if (p) this.open(p);
      else { this.path = '/Documents/新建.txt'; this.ta.value = ''; this.fileInput.value = this.path; }
    }
    open(path) {
      this.path = path;
      const sys = this.opts.sys || W().root;
      const r = fsRead(sys.fs, path);
      this.ta.value = r.ok ? r.content : '';
      this.fileInput.value = path;
    }
    save() {
      this.path = this.fileInput.value;
      const sys = this.opts.sys || W().root;
      const r = fsWrite(sys.fs, this.path, this.ta.value);
      window.UI.toast(r.ok ? '已保存 ' + this.path : '保存失败 ' + r.err);
      W().saveSoon();
    }
    run() {
      this.save();
      const s = W().root.children[0];
      if (!s) { window.UI.toast('请先新建一个子系统再运行程序'); return; }
      W().deliver(s.id, { type: 'input', kind: 'launch', app: '/Apps/term.mos', arg: this.path });
      window.UI.toast('已在子系统 ' + s.name + ' 中运行 ' + this.path);
    }
  }

  // ============ 任务管理器（根） ============
  class TasksApp {
    constructor(win) { this.win = win; }
    mount(body) {
      this.root = el('div', 'tasks');
      body.appendChild(this.root);
      this.render();
      this.int = setInterval(() => this.render(), 500);
    }
    unmount() { clearInterval(this.int); }
    render() {
      const w = W();
      const root = w.root;
      let html = `<div class="row" style="margin-bottom:8px;flex-wrap:wrap">
        <b>任务管理器（根系统 outer）</b> 每步总预算 <input class="input" data-testid="tasks-budget" value="${root.budget}" style="width:90px">
        <button class="btn" data-testid="tasks-setbudget">设置</button>
        内存配额 <input class="input" data-testid="tasks-memory" value="${root.memQuota}" style="width:110px">
        存储配额 <input class="input" data-testid="tasks-storage" value="${root.storageQuota}" style="width:110px">
        <span style="color:#9aa0b8">已用内存 ${Math.floor(root.memUsed / 1024)}KB / 存储 ${Math.floor(SysCore.fsSize(root.fs) / 1024)}KB</span>
      </div>`;
      html += '<table><tr><th>类型</th><th>名称</th><th>状态</th><th>本步消耗/拨付</th><th>待处理消息</th><th>错误</th><th>操作</th></tr>';
      for (const app of window.UI.rootAppsList()) {
        html += `<tr><td>应用</td><td>${app.title}</td><td>${app.state}</td><td>-</td><td>-</td><td></td><td><button class="btn" data-testid="tasks-kill-app" data-app="${app.id}">结束</button></td></tr>`;
      }
      for (const c of root.children) {
        html += `<tr data-testid="tasks-sysrow" data-sys="${c.id}"><td>子系统承载进程</td><td>${c.name} (内核)</td><td>${c.state}${c.kernelError ? ' 内核错误' : ''}</td><td>${c.usedOfParent}/${c.grant}</td><td>-</td><td>${c.kernelError || ''}</td>
        <td>
          <button class="btn" data-testid="tasks-suspend" data-target-system-id="${c.id}">挂起</button>
          <button class="btn" data-testid="tasks-resume" data-target-system-id="${c.id}">继续</button>
          <input class="input" data-testid="tasks-grant" data-target-system-id="${c.id}" value="${c.grant}" style="width:80px">
          <button class="btn" data-testid="tasks-setgrant" data-target-system-id="${c.id}">设拨付</button>
          <button class="btn" data-testid="system-restart" data-target-system-id="${c.id}">重启</button>
          <button class="btn" data-testid="kernel-open" data-target-system-id="${c.id}">内核源</button>
        </td></tr>`;
        // 子系统内部进程
        const procs = w.procsOf(c);
        for (const p of procs) {
          html += `<tr><td>　进程</td><td>${p.name} (pid ${p.pid})</td><td>${p.status}</td><td>quota ${p.quota || '-'}</td><td>${p.msgs}</td><td>${p.err || ''}</td>
          <td><button class="btn" data-testid="tasks-proc-suspend" data-sys="${c.id}" data-pid="${p.pid}">挂起</button>
          <button class="btn" data-testid="tasks-proc-resume" data-sys="${c.id}" data-pid="${p.pid}">继续</button>
          <button class="btn" data-testid="tasks-proc-kill" data-sys="${c.id}" data-pid="${p.pid}">结束</button></td></tr>`;
        }
      }
      html += '</table>';
      this.root.innerHTML = html;
      this.root.querySelectorAll('[data-testid="tasks-setbudget"]').forEach(b => b.onclick = () => { root.budget = parseInt(this.root.querySelector('[data-testid="tasks-budget"]').value) || root.budget; });
      this.root.querySelectorAll('[data-testid="tasks-memory"]').forEach(i => i.onchange = () => { root.memQuota = parseInt(i.value) || root.memQuota; });
      this.root.querySelectorAll('[data-testid="tasks-storage"]').forEach(i => i.onchange = () => { root.storageQuota = parseInt(i.value) || root.storageQuota; });
      this.root.querySelectorAll('[data-testid="tasks-suspend"]').forEach(b => b.onclick = () => w.pause(w.get(b.dataset.targetSystemId)));
      this.root.querySelectorAll('[data-testid="tasks-resume"]').forEach(b => b.onclick = () => w.resume(w.get(b.dataset.targetSystemId)));
      this.root.querySelectorAll('[data-testid="tasks-setgrant"]').forEach(b => b.onclick = () => w.setGrant(w.get(b.dataset.targetSystemId), parseInt(b.previousElementSibling.value) || 0));
      this.root.querySelectorAll('[data-testid="system-restart"]').forEach(b => b.onclick = () => w.restartSystem(w.get(b.dataset.targetSystemId)));
      this.root.querySelectorAll('[data-testid="kernel-open"]').forEach(b => b.onclick = () => window.UI.openKernelSource(w.get(b.dataset.targetSystemId)));
      this.root.querySelectorAll('[data-testid="tasks-proc-suspend"]').forEach(b => b.onclick = () => w.setProcStatus(w.get(b.dataset.sys), parseInt(b.dataset.pid), 'suspended'));
      this.root.querySelectorAll('[data-testid="tasks-proc-resume"]').forEach(b => b.onclick = () => w.setProcStatus(w.get(b.dataset.sys), parseInt(b.dataset.pid), 'ready'));
      this.root.querySelectorAll('[data-testid="tasks-proc-kill"]').forEach(b => b.onclick = () => w.killProc(w.get(b.dataset.sys), parseInt(b.dataset.pid)));
      this.root.querySelectorAll('[data-testid="tasks-kill-app"]').forEach(b => b.onclick = () => window.UI.closeApp(b.dataset.app));
    }
  }

  // ============ 设置 ============
  class SettingsApp {
    constructor(win) { this.win = win; }
    mount(body) {
      const s = el('div', 'settings');
      s.innerHTML = '<h3 style="font-size:14px">设置</h3>';
      const mkRow = (label, inner) => { const r = el('div', 'set-row'); const l = el('label', '', label); r.appendChild(l); r.appendChild(inner); s.appendChild(r); };
      // 名称
      const nameRow = el('div');
      const nameInp = el('input', 'input'); nameInp.dataset.testid = 'settings-name'; nameInp.value = W().root.settings.sysName;
      nameInp.addEventListener('change', () => { W().root.settings.sysName = nameInp.value; W().saveSoon(); window.UI.renderRoot(); });
      mkRow('系统名称', nameRow); nameRow.appendChild(nameInp);
      // 壁纸
      const wp = el('div');
      for (const k of Object.keys(Assets.wallpapers)) {
        const sw = el('div', 'swatch' + (W().root.settings.wallpaper === k ? ' sel' : ''));
        sw.dataset.testid = 'settings-wallpaper'; sw.dataset.value = k;
        sw.style.background = k === 'aurora' ? 'linear-gradient(180deg,#4b2a7a,#f2b134)' : k === 'dusk' ? 'linear-gradient(135deg,#0b3d5c,#123c2e)' : 'linear-gradient(180deg,#2a1650,#0d0a1e)';
        sw.addEventListener('click', () => { W().root.settings.wallpaper = k; W().saveSoon(); window.UI.renderRoot(); this.mount(body); body.innerHTML = ''; this.mount(body); });
        wp.appendChild(sw);
      }
      mkRow('壁纸', wp);
      // 强调色
      const ac = el('div');
      for (const c of ['#7c5cff', '#facc15', '#22d3ee', '#f472b6', '#34d399']) {
        const sw = el('div', 'swatch' + (W().root.settings.accent === c ? ' sel' : ''));
        sw.dataset.testid = 'settings-accent'; sw.dataset.value = c;
        sw.style.background = c;
        sw.addEventListener('click', () => { W().root.settings.accent = c; document.documentElement.style.setProperty('--accent', c); W().saveSoon(); body.innerHTML = ''; this.mount(body); });
        ac.appendChild(sw);
      }
      mkRow('强调色', ac);
      // 缩放
      const sc = el('div');
      const sel = el('select', 'input'); sel.dataset.testid = 'settings-scale';
      for (const v of [0.8, 1, 1.25, 1.5]) {
        const o = el('option', '', 'x' + v); o.value = v; o.dataset.value = v; if (W().root.settings.scale === v) o.selected = true;
        sel.appendChild(o);
      }
      sel.addEventListener('change', () => { W().root.settings.scale = parseFloat(sel.value); document.documentElement.style.setProperty('--scale', sel.value); window.UI.applyScale(); W().saveSoon(); });
      sc.appendChild(sel);
      mkRow('界面缩放', sc);
      body.appendChild(s);
    }
  }

  // ============ 操作说明 ============
  class HelpApp {
    constructor(win) { this.win = win; }
    mount(body) {
      const d = el('div');
      d.style.cssText = 'height:100%;overflow:auto;padding:14px;color:#e8e8f0;font-size:13px;line-height:1.7;white-space:pre-wrap';
      d.dataset.testid = 'help-content';
      d.textContent = window.HELP_TEXT || '（操作说明加载中）';
      body.appendChild(d);
    }
  }

  window.RootApps = { Spreadsheet, FilesApp, WidgetsApp, EditorApp, TasksApp, SettingsApp, HelpApp, readRange, evalFormula };
})();
