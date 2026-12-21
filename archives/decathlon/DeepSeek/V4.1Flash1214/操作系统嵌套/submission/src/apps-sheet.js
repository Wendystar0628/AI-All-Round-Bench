import { normalizePath, joinPath, dirName, baseName, extName, byteLength } from './vfs.js';
import {
  Workbook, parseAddress, makeAddress, colName, colIndex, parseRangeRef, rangeText,
  shiftFormula, parseTSV, toTSV, isErrorValue,
} from './sheet.js';
import { h, clear, icon, esc, fmtDate, button as uiButton, clamp } from './ui.js';

const MAX_COLS = 18;
const MAX_ROWS = 60;

export class SheetApp {
  constructor(os, win, wv, container) {
    this.os = os; this.win = win; this.wv = wv; this.system = os.systems.get(win.systemId);
    this.systemView = os.views.get(win.systemId);
    this.appState = win.appState;
    this.el = h('div', { class: 'sheet-app' });
    container.appendChild(this.el);
    this.wb = null; this.path = null; this.docId = null; this.dirty = false; this.closed = false;
    this.cellsByAddr = new Map();
    this.sel = { c1: 0, r1: 0, c2: 0, r2: 0 };
    this.active = { c: 0, r: 0 };
    this.anchor = { c: 0, r: 0 };
    this.editing = null;
    this.undoStack = []; this.redoStack = [];
    this.savedSnapshot = '';
    this.dragSelecting = false;
    this._lastPicker = null;
    this._build();
    const openPath = this.appState.openPath || null;
    if (openPath && this.system.vfs.exists(openPath)) this._loadFromPath(openPath, { first: true });
    else this._loadNew({ first: true, silent: true });
  }
  isOpen() { return !this.closed && !!this.wb && !!this.docId; }
  sourceInfo() {
    if (!this.isOpen()) return null;
    return { docId: this.docId, title: this.path ? baseName(this.path) : (this.wb.name || '未命名.sheet'), path: this.path, view: this };
  }
  readRange(parsed) {
    if (!this.wb) return null;
    // Clamp to grid bounds; out-of-range cells are blank/0.
    return { values: this.wb.rangeValues(parsed.c1, parsed.r1, parsed.c2, parsed.r2), startCol: parsed.c1, startRow: parsed.r1 };
  }
  _build() {
    this.el.innerHTML = '';
    const bar = h('div', { class: 'sheet-toolbar' });
    const mk = (label, iconName, handler, opts = {}) => {
      const b = uiButton(label, { icon: iconName, cls: 'sheet-tool ' + (opts.cls || ''), testid: opts.testid, onClick: handler, title: opts.title || label, disabled: opts.disabled });
      return b;
    };
    this.newBtn = mk('新建', 'plus', () => this.newWorkbook(), { title: '新建工作簿' });
    this.openBtn = mk('打开', 'folder', () => this.showWorkbookPicker(), { title: '打开工作簿' });
    this.saveBtn = mk('保存', 'save', () => this.save(), { testid: 'sheet-save', cls: 'primary', title: '保存工作簿 (Ctrl+S)' });
    this.undoBtn = mk('撤销', 'undo', () => this.undo(), { cls: 'icon-only', title: '撤销 (Ctrl+Z)' });
    this.redoBtn = mk('重做', 'redo', () => this.redo(), { cls: 'icon-only', title: '重做 (Ctrl+Y)' });
    this.copyBtn = mk('复制', 'copy', () => this.copySelection(), { cls: 'icon-only', title: '复制选区 (Ctrl+C)' });
    this.pasteBtn = mk('粘贴', 'paste', () => this.pasteClipboard(), { cls: 'icon-only', title: '粘贴 (Ctrl+V)' });
    bar.append(this.newBtn, this.openBtn, this.saveBtn, h('span', { class: 'toolbar-sep' }), this.undoBtn, this.redoBtn, h('span', { class: 'toolbar-sep' }), this.copyBtn, this.pasteBtn);
    const doc = h('div', { class: 'sheet-doc-meta' });
    this.fileIcon = h('span', { class: 'file-badge kind-sheet', html: icon('sheet') });
    this.filenameEl = h('span', { class: 'sheet-filename', testid: 'sheet-filename' });
    this.dirtyEl = h('span', { class: 'sheet-dirty-dot', title: '有未保存的修改', text: '●' });
    doc.append(this.fileIcon, this.filenameEl, this.dirtyEl);
    bar.appendChild(doc);
    const formulaRow = h('div', { class: 'sheet-formula-row' });
    this.nameBox = h('div', { class: 'sheet-namebox', text: 'A1', attrs: { 'aria-label': '当前单元格' } });
    const fx = h('span', { class: 'sheet-fx', text: 'ƒx' });
    this.formulaInput = h('input', {
      class: 'sheet-formula-input', testid: 'sheet-formula', type: 'text', spellcheck: 'false', autocomplete: 'off',
      attrs: { 'aria-label': '公式栏' },
    });
    this.formulaInput.addEventListener('focus', () => { this._formulaFocused = true; this._formulaActive = { ...this.active }; });
    this.formulaInput.addEventListener('blur', () => {
      if (!this._formulaFocused) return;
      this._formulaFocused = false;
      const addr = this._formulaActive ? makeAddress(this._formulaActive.c, this._formulaActive.r) : null;
      if (addr && this.formulaInput.value !== this.wb.raw(addr)) this._setCellRaw(addr, this.formulaInput.value);
    });
    this.formulaInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const addr = makeAddress(this.active.c, this.active.r);
        const v = this.formulaInput.value;
        this._formulaFocused = false;
        this._setCellRaw(addr, v);
        this._moveActive(1, 0);
        this.formulaInput.blur();
        this.gridEl?.focus({ preventScroll: true });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this._formulaFocused = false;
        this.formulaInput.value = this.wb.raw(makeAddress(this.active.c, this.active.r));
        this.formulaInput.blur();
        this.gridEl?.focus({ preventScroll: true });
      }
    });
    formulaRow.append(this.nameBox, fx, this.formulaInput);
    this.gridWrap = h('div', { class: 'sheet-grid-wrap' });
    this.gridEl = h('div', { class: 'sheet-grid', testid: 'sheet-grid', tabindex: 0, attrs: { role: 'grid', 'aria-label': '工作表', 'aria-rowcount': String(MAX_ROWS), 'aria-colcount': String(MAX_COLS) } });
    this.gridWrap.appendChild(this.gridEl);
    const status = h('div', { class: 'sheet-status' });
    this.selStatusEl = h('span', { class: 'sheet-sel-status' });
    this.calcStatusEl = h('span', { class: 'sheet-calc-status' });
    status.append(this.selStatusEl, this.calcStatusEl);
    this.el.append(bar, formulaRow, this.gridWrap, status);
    this._bindGrid();
    this._bindKeys();
  }
  _updateFilename() {
    const name = this.path ? baseName(this.path) : (this.wb?.name || '未命名.sheet');
    this.filenameEl.textContent = name;
    this.dirtyEl.classList.toggle('show', !!this.dirty);
    this.wv?.setTitle(`${this.dirty ? '● ' : ''}${name} — 电子表格`);
    this.undoBtn.disabled = !this.undoStack.length;
    this.redoBtn.disabled = !this.redoStack.length;
  }
  _snapshot() {
    return JSON.stringify({ cells: this.wb.cells, colWidths: this.wb.colWidths, rowHeights: this.wb.rowHeights, headerRow: this.wb.headerRow, title: this.wb.title });
  }
  _loadNew(opts = {}) {
    const wb = new Workbook({ name: '新工作簿.sheet', title: '', cells: { A1: '' }, colWidths: { A: 128 }, headerRow: 1 }, null);
    const prevDoc = this.docId;
    if (!opts.first && prevDoc) this.os.dataService.sourceClosed(prevDoc);
    this.wb = wb; this.path = null; this.docId = 'wb:doc:' + Date.now() + ':' + Math.random().toString(36).slice(2, 6);
    this.closed = false; this.os.sheetView = this;
    this.undoStack = []; this.redoStack = [];
    this.savedSnapshot = this._snapshot(); this.dirty = !opts.first;
    this._resetSelection();
    this._buildGrid();
    this._refreshAllCells();
    this._syncDocState();
    this._updateFilename();
    if (!opts.silent) this.systemView?.toast('已新建空白工作簿', 'success', '保存后将写入 /Documents');
  }
  _loadFromPath(path, opts = {}) {
    const p = normalizePath(path);
    let data;
    try { data = JSON.parse(this.system.vfs.readFile(p)); }
    catch (e) { this.systemView?.toast('无法打开工作簿：' + (e.message || e), 'error'); return false; }
    if (!data || typeof data !== 'object' || !data.cells) {
      this.systemView?.toast('工作簿格式无效', 'error', p); return false;
    }
    const prevDoc = this.docId;
    if (!opts.first && prevDoc && prevDoc !== 'wb:' + p) this.os.dataService.sourceClosed(prevDoc);
    let wb;
    try { wb = new Workbook(data, p); } catch (e) { this.systemView?.toast('工作簿内容损坏：' + e.message, 'error'); return false; }
    this.wb = wb; this.path = p; this.docId = 'wb:' + p;
    this.closed = false; this.os.sheetView = this;
    this.undoStack = []; this.redoStack = [];
    this.savedSnapshot = this._snapshot(); this.dirty = false;
    this._resetSelection();
    this._buildGrid();
    this._refreshAllCells();
    this._syncDocState();
    this._updateFilename();
    this.system.chargeAppWork('spreadsheet', Math.max(1, Math.ceil(wb.lastEvalCount * 0.4 + wb.lastOpCount * 0.2)));
    if (!opts.first) this.os.notify(this.system, { title: '已打开工作簿', body: p, type: 'info', silent: true });
    return true;
  }
  _resetSelection() {
    this.active = { c: 0, r: 0 }; this.anchor = { c: 0, r: 0 }; this.sel = { c1: 0, r1: 0, c2: 0, r2: 0 };
    this.formulaInput.value = this.wb ? this.wb.raw('A1') : '';
    this.nameBox.textContent = 'A1';
  }
  _syncDocState() {
    this.appState.docId = this.docId; this.appState.path = this.path; this.appState.dirty = this.dirty;
    this.appState.openPath = null;
    this.os.saveStateDebounced();
  }
  async openPathInteractive(path, from = 'open') {
    const p = normalizePath(path);
    if (!this.system.vfs.exists(p) || this.system.vfs.isDir(p)) { this.systemView?.toast('工作簿不存在', 'warning', p); return false; }
    if (this.path === p) return true;
    if (this.dirty) {
      const ans = await this.systemView.modal({
        title: '当前工作簿尚未保存', icon: 'warning',
        message: `“${this.path ? baseName(this.path) : this.wb.name}” 有未保存的修改。打开其他工作簿之前要保存吗？`,
        buttons: [{ label: '取消', value: null }, { label: '放弃修改', value: 'discard', danger: true }, { label: '保存并打开', value: 'save', primary: true }],
      });
      if (ans === null) return false;
      if (ans === 'save') { if (!this.save(false)) return false; }
    }
    this._closeSourceOnly();
    return this._loadFromPath(p, { from });
  }
  _closeSourceOnly() {
    if (this.docId) {
      const old = this.docId;
      this.os.dataService.sourceClosed(old);
    }
  }
  async newWorkbook() {
    if (this.dirty) {
      const ans = await this.systemView.modal({
        title: '当前工作簿尚未保存', icon: 'warning',
        message: '新建空白工作簿前要保存当前修改吗？',
        buttons: [{ label: '取消', value: null }, { label: '放弃修改', value: 'discard', danger: true }, { label: '保存', value: 'save', primary: true }],
      });
      if (ans === null) return;
      if (ans === 'save') { if (!this.save(false)) return; }
    }
    this._closeSourceOnly();
    this._loadNew({});
  }
  showWorkbookPicker() {
    if (this._lastPicker) { this._lastPicker.remove(); this._lastPicker = null; return; }
    let files = [];
    try { files = this.system.vfs.findFiles((n, p) => p.endsWith('.sheet'), '/'); } catch (e) { /* ignore */ }
    const pop = h('div', { class: 'popover sheet-picker' });
    pop.appendChild(h('div', { class: 'menu-title', text: '打开根系统中的工作簿' }));
    const list = h('div', { class: 'editor-picker-list' });
    for (const fp of files) {
      const b = h('button', { class: `editor-pick-item ${fp === this.path ? 'active' : ''}`, type: 'button' });
      b.innerHTML = `<span class="file-badge kind-sheet">${icon('sheet')}</span><span class="pick-text"><b>${esc(baseName(fp))}</b><small>${esc(dirName(fp))}</small></span>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); pop.remove(); this._lastPicker = null; this.openPathInteractive(fp, 'open'); });
      list.appendChild(b);
    }
    if (!files.length) list.appendChild(h('div', { class: 'empty-note', text: '没有 .sheet 工作簿' }));
    pop.appendChild(list);
    const r = this.openBtn.getBoundingClientRect(), pr = this.el.getBoundingClientRect();
    const scale = pr.width / (this.el.offsetWidth || 1) || 1;
    pop.style.left = Math.max(8, (r.left - pr.left) / scale) + 'px';
    pop.style.top = ((r.bottom - pr.top) / scale + 6) + 'px';
    this.el.appendChild(pop);
    this._lastPicker = pop;
    this.os.setActivePopup(this.systemView, 'sheet-picker');
  }
  closePopups() { if (this._lastPicker) { this._lastPicker.remove(); this._lastPicker = null; } }
  // --- grid construction ------------------------------------------------
  _colWidth(c) { return Number(this.wb.colWidths[colName(c)]) || (c === 0 ? 126 : 92); }
  _rowHeight(r) { return Number(this.wb.rowHeights[r + 1]) || 27; }
  _buildGrid() {
    clear(this.gridEl);
    this.cellsByAddr.clear();
    const table = h('table', { class: 'sheet-table', attrs: { role: 'presentation' } });
    const cg = h('colgroup');
    cg.appendChild(h('col', { style: { width: '42px' } }));
    for (let c = 0; c < MAX_COLS; c++) cg.appendChild(h('col', { style: { width: this._colWidth(c) + 'px' } }));
    table.appendChild(cg);
    const thead = h('thead');
    const hr = h('tr');
    hr.appendChild(h('th', { class: 'sheet-corner', attrs: { 'aria-hidden': 'true' } }));
    for (let c = 0; c < MAX_COLS; c++) hr.appendChild(h('th', { class: 'sheet-colhead', text: colName(c), dataset: { col: colName(c) } }));
    thead.appendChild(hr); table.appendChild(thead);
    const tbody = h('tbody');
    for (let r = 0; r < MAX_ROWS; r++) {
      const tr = h('tr', { style: { height: this._rowHeight(r) + 'px' } });
      tr.appendChild(h('th', { class: 'sheet-rowhead', text: String(r + 1), attrs: { scope: 'row' } }));
      for (let c = 0; c < MAX_COLS; c++) {
        const addr = makeAddress(c, r + 1);
        const td = h('td', {
          class: 'sheet-cell', testid: 'sheet-cell', dataset: { cellAddress: addr, row: String(r + 1), col: colName(c) },
          attrs: { role: 'gridcell', 'data-cell-address': addr, 'aria-label': `单元格 ${addr}` },
        });
        this.cellsByAddr.set(addr, td);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    this.gridEl.appendChild(table);
    this.tableEl = table;
    this._applySelectionHighlight();
  }
  _refreshAllCells() {
    for (let r = 0; r < MAX_ROWS; r++) for (let c = 0; c < MAX_COLS; c++) this._updateCell(makeAddress(c, r + 1));
    this._applySelectionHighlight();
    this._updateStatus();
  }
  _updateCell(addr) {
    const td = this.cellsByAddr.get(addr); if (!td) return;
    const p = parseAddress(addr);
    const raw = this.wb.raw(addr);
    const v = this.wb.value(addr);
    const disp = this.wb.display(addr);
    if (this.editing && this.editing.addr === addr) return;
    td.textContent = disp;
    td.classList.toggle('is-error', isErrorValue(v));
    td.classList.toggle('is-number', typeof v === 'number' && raw !== '' && !isErrorValue(v));
    td.classList.toggle('is-empty', raw === '');
    td.classList.toggle('is-formula', raw.startsWith('='));
    td.classList.toggle('header-cell', p && p.r === (this.wb.headerRow || 1));
  }
  _applySelectionHighlight() {
    const sel = this.sel;
    for (const [addr, td] of this.cellsByAddr) {
      const p = parseAddress(addr);
      const inSel = p.c >= sel.c1 && p.c <= sel.c2 && p.r >= sel.r1 + 1 && p.r <= sel.r2 + 1;
      td.classList.toggle('selected', inSel);
      td.classList.toggle('active', !!p && p.c === this.active.c && p.r - 1 === this.active.r);
    }
    const ac = colName(this.active.c), ar = String(this.active.r + 1);
    for (const th of this.gridEl.querySelectorAll('.sheet-colhead')) th.classList.toggle('active', th.dataset.col === ac);
    for (const th of this.gridEl.querySelectorAll('.sheet-rowhead')) th.classList.toggle('active', th.textContent === ar);
  }
  _updateStatus() {
    const s = this.sel;
    this.nameBox.textContent = makeAddress(this.active.c, this.active.r + 1);
    const text = rangeText(s.c1, s.r1 + 1, s.c2, s.r2 + 1);
    const rows = s.r2 - s.r1 + 1, cols = s.c2 - s.c1 + 1;
    this.selStatusEl.textContent = `选区 ${text} · ${rows} 行 × ${cols} 列${this.dirty ? ' · 未保存' : ''}`;
    this.calcStatusEl.textContent = `${this.wb ? this.wb.lastEvalCount : 0} 个已求值单元格 · 计算 ${this.wb ? this.wb.lastOpCount : 0} 步 · 公式实时发布`;
  }
  // --- selection / events ----------------------------------------------
  _normSel() {
    const a = this.anchor, b = this.active;
    this.sel = { c1: Math.min(a.c, b.c), r1: Math.min(a.r, b.r), c2: Math.max(a.c, b.c), r2: Math.max(a.r, b.r) };
  }
  _setActive(c, r, { extend = false, keepAnchor = false, ensureVisible = true } = {}) {
    c = clamp(c, 0, MAX_COLS - 1); r = clamp(r, 0, MAX_ROWS - 1);
    this.active = { c, r };
    if (!extend) this.anchor = { c, r };
    this._normSel();
    this._applySelectionHighlight();
    if (!this._formulaFocused) this.formulaInput.value = this.wb.raw(makeAddress(c, r + 1));
    this._updateStatus();
    if (ensureVisible) {
      const td = this.cellsByAddr.get(makeAddress(c, r + 1));
      if (td) td.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }
  _bindGrid() {
    const getCell = (target) => {
      const td = target.closest && target.closest('td.sheet-cell');
      if (!td || !this.gridEl.contains(td)) return null;
      const p = parseAddress(td.dataset.cellAddress);
      return p ? { c: p.c, r: p.r - 1, addr: p.address, td } : null;
    };
    this.gridEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const cell = getCell(e.target);
      if (!cell) return;
      if (this.editing) this._commitEdit();
      e.preventDefault();
      this.gridEl.focus({ preventScroll: true });
      const extend = e.shiftKey;
      if (!extend) this.anchor = { c: cell.c, r: cell.r };
      this.active = { c: cell.c, r: cell.r };
      this._normSel(); this._applySelectionHighlight();
      if (!this._formulaFocused) this.formulaInput.value = this.wb.raw(cell.addr);
      this._updateStatus();
      this.dragSelecting = true;
    });
    this.gridEl.addEventListener('pointerover', (e) => {
      if (!this.dragSelecting) return;
      const cell = getCell(e.target);
      if (!cell) return;
      this.active = { c: cell.c, r: cell.r };
      this._normSel(); this._applySelectionHighlight(); this._updateStatus();
    });
    this._boundPointerUp = () => { this.dragSelecting = false; };
    window.addEventListener('pointerup', this._boundPointerUp);
    this.gridEl.addEventListener('dblclick', (e) => {
      const cell = getCell(e.target);
      if (cell) this._startEdit(cell.addr, null);
    });
    this.gridEl.addEventListener('contextmenu', (e) => {
      const cell = getCell(e.target);
      if (!cell) return;
      e.preventDefault(); e.stopPropagation();
      if (!(cell.c >= this.sel.c1 && cell.c <= this.sel.c2 && cell.r >= this.sel.r1 && cell.r <= this.sel.r2)) {
        this.anchor = { c: cell.c, r: cell.r }; this.active = { c: cell.c, r: cell.r }; this._normSel(); this._applySelectionHighlight(); this.formulaInput.value = this.wb.raw(cell.addr);
      }
      const p = this.os.wsPointer(this.systemView.wsEl, e);
      this.systemView.showContextMenu([
        { label: '复制', icon: 'copy', action: () => this.copySelection() },
        { label: '粘贴', icon: 'paste', action: () => this.pasteClipboard() },
        { label: '清除内容', icon: 'delete', action: () => this.clearSelection() },
        { separator: true },
        { label: '撤销', icon: 'undo', action: () => this.undo(), disabled: !this.undoStack.length },
        { label: '重做', icon: 'redo', action: () => this.redo(), disabled: !this.redoStack.length },
      ], p.x, p.y);
    });
  }
  _bindKeys() {
    this._keyHandler = (e) => {
      if (this.editing || this._formulaFocused) return;
      if (!this.os.isWindowFocused?.(this.win)) return;
      const active = document.activeElement;
      if (active && active !== this.gridEl && !this.gridEl.contains(active)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key;
      if (ctrl && key.toLowerCase() === 's') { e.preventDefault(); this.save(); return; }
      if (ctrl && key.toLowerCase() === 'z') { e.preventDefault(); this.undo(); return; }
      if (ctrl && key.toLowerCase() === 'y') { e.preventDefault(); this.redo(); return; }
      if (ctrl && key.toLowerCase() === 'c') { e.preventDefault(); this.copySelection(); return; }
      if (ctrl && key.toLowerCase() === 'x') { e.preventDefault(); this.copySelection(); this.clearSelection(); return; }
      if (ctrl && key.toLowerCase() === 'v') { e.preventDefault(); this.pasteClipboard(); return; }
      if (ctrl && key.toLowerCase() === 'a') { e.preventDefault(); const u = this.wb.usedRange(); this.anchor = { c: u.c1, r: u.r1 - 1 }; this.active = { c: u.c2, r: u.r2 - 1 }; this._normSel(); this._applySelectionHighlight(); this._updateStatus(); return; }
      if (key === 'ArrowUp') { e.preventDefault(); this._setActive(this.active.c, this.active.r - 1, { extend: e.shiftKey }); return; }
      if (key === 'ArrowDown') { e.preventDefault(); this._setActive(this.active.c, this.active.r + 1, { extend: e.shiftKey }); return; }
      if (key === 'ArrowLeft') { e.preventDefault(); this._setActive(this.active.c - 1, this.active.r, { extend: e.shiftKey }); return; }
      if (key === 'ArrowRight') { e.preventDefault(); this._setActive(this.active.c + 1, this.active.r, { extend: e.shiftKey }); return; }
      if (key === 'Tab') { e.preventDefault(); this._setActive(this.active.c + (e.shiftKey ? -1 : 1), this.active.r); return; }
      if (key === 'Enter') { e.preventDefault(); this._startEdit(makeAddress(this.active.c, this.active.r + 1), null); return; }
      if (key === 'F2') { e.preventDefault(); this._startEdit(makeAddress(this.active.c, this.active.r + 1), null); return; }
      if (key === 'Delete' || key === 'Backspace') { e.preventDefault(); this.clearSelection(); return; }
      if (key === 'Escape') { this.formulaInput.blur(); return; }
      if (!ctrl && !e.altKey && key.length === 1) {
        e.preventDefault();
        this._startEdit(makeAddress(this.active.c, this.active.r + 1), key);
      }
    };
    document.addEventListener('keydown', this._keyHandler);
  }
  _moveActive(dc, dr) {
    this._setActive(this.active.c + dc, this.active.r + dr);
    this.formulaInput.value = this.wb.raw(makeAddress(this.active.c, this.active.r + 1));
  }
  // --- editing ----------------------------------------------------------
  _startEdit(addr, initialText) {
    if (this.editing) this._commitEdit();
    const p = parseAddress(addr); if (!p) return;
    this._setActive(p.c, p.r - 1);
    const td = this.cellsByAddr.get(p.address); if (!td) return;
    const raw = this.wb.raw(addr);
    const input = h('input', { class: 'cell-editor', type: 'text', spellcheck: 'false', autocomplete: 'off', attrs: { 'aria-label': `编辑 ${addr}` } });
    input.value = initialText !== null ? initialText : raw;
    td.textContent = '';
    td.classList.add('editing');
    td.appendChild(input);
    this.editing = { addr, input, td };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); this._commitEdit(); this._moveActive(0, 1); this.gridEl.focus({ preventScroll: true }); }
      else if (e.key === 'Escape') { e.preventDefault(); this._cancelEdit(); this.gridEl.focus({ preventScroll: true }); }
      else if (e.key === 'Tab') { e.preventDefault(); const v = input.value; this._commitEdit(); this._setActive(p.c + (e.shiftKey ? -1 : 1), p.r - 1); this.gridEl.focus({ preventScroll: true }); }
    });
    input.addEventListener('blur', () => { if (this.editing && this.editing.input === input) this._commitEdit(); });
    setTimeout(() => { try { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } catch (e) { /* ignore */ } }, 0);
  }
  _commitEdit() {
    if (!this.editing) return;
    const { addr, input, td } = this.editing;
    const v = input.value;
    this.editing = null;
    td.classList.remove('editing');
    if (v !== this.wb.raw(addr)) {
      this.editing = null;
      this._setCellRaw(addr, v);
    } else {
      this._updateCell(addr);
    }
    this.editing = null;
    this._applySelectionHighlight();
  }
  _cancelEdit() {
    if (!this.editing) return;
    const { addr, td } = this.editing;
    this.editing = null; td.classList.remove('editing'); this._updateCell(addr);
    this._applySelectionHighlight();
  }
  _pushUndo() {
    this.undoStack.push(this._snapshot());
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.redoStack = [];
  }
  _applyRawChanges(changes) {
    let n = 0;
    for (const [addr, raw] of Object.entries(changes)) {
      if (!parseAddress(addr)) continue;
      const before = this.wb.raw(addr);
      if (before === raw) continue;
      this.wb.setRaw(addr, raw);
      n++;
    }
    if (!n) return false;
    this.wb.recalcAll();
    this.dirty = this._snapshot() !== this.savedSnapshot;
    for (let r = 0; r < MAX_ROWS; r++) for (let c = 0; c < MAX_COLS; c++) this._updateCell(makeAddress(c, r + 1));
    if (!this._formulaFocused) this.formulaInput.value = this.wb.raw(makeAddress(this.active.c, this.active.r + 1));
    this._applySelectionHighlight();
    this._updateFilename();
    this._updateStatus();
    this._syncDocState();
    this.system.chargeAppWork('spreadsheet', Math.max(1, Math.ceil(this.wb.lastEvalCount * 0.45 + this.wb.lastOpCount * 0.2)));
    try { this.os.dataService.publish(this.docId); } catch (e) { console.warn('publish', e); }
    this.os.saveStateDebounced();
    return true;
  }
  _setCellRaw(addr, raw) {
    this._pushUndo();
    const ok = this._applyRawChanges({ [addr]: String(raw ?? '') });
    if (!ok) { this.undoStack.pop(); }
    this._updateCell(addr);
  }
  clearSelection() {
    const changes = {};
    for (let r = this.sel.r1; r <= this.sel.r2; r++) for (let c = this.sel.c1; c <= this.sel.c2; c++) {
      const addr = makeAddress(c, r + 1);
      if (this.wb.raw(addr) !== '') changes[addr] = '';
    }
    if (!Object.keys(changes).length) return;
    this._pushUndo();
    if (!this._applyRawChanges(changes)) this.undoStack.pop();
  }
  undo() {
    if (!this.undoStack.length) return;
    this._commitEdit();
    this.redoStack.push(this._snapshot());
    this._restoreSnapshot(JSON.parse(this.undoStack.pop()));
  }
  redo() {
    if (!this.redoStack.length) return;
    this._commitEdit();
    this.undoStack.push(this._snapshot());
    this._restoreSnapshot(JSON.parse(this.redoStack.pop()));
  }
  _restoreSnapshot(snap) {
    this.wb.cells = snap.cells || {}; this.wb.colWidths = snap.colWidths || {}; this.wb.rowHeights = snap.rowHeights || {}; this.wb.headerRow = snap.headerRow ?? 1; this.wb.title = snap.title || '';
    this.wb.recalcAll();
    this.dirty = this._snapshot() !== this.savedSnapshot;
    this._refreshAllCells();
    this.formulaInput.value = this.wb.raw(makeAddress(this.active.c, this.active.r + 1));
    this._updateFilename();
    this.system.chargeAppWork('spreadsheet', Math.max(1, Math.ceil(this.wb.lastEvalCount * 0.45 + this.wb.lastOpCount * 0.2)));
    this.os.dataService.publish(this.docId);
    this.os.saveStateDebounced();
  }
  copySelection() {
    const s = this.sel;
    const values = this.wb.rangeValues(s.c1, s.r1 + 1, s.c2, s.r2 + 1);
    const text = toTSV(values);
    const rawCells = [];
    for (let r = s.r1; r <= s.r2; r++) {
      const row = [];
      for (let c = s.c1; c <= s.c2; c++) row.push(this.wb.raw(makeAddress(c, r + 1)));
      rawCells.push(row);
    }
    const range = rangeText(s.c1, s.r1 + 1, s.c2, s.r2 + 1);
    this.os.writeSystemClipboard(text, { source: `电子表格选区 ${range}`, kind: 'table', record: true });
    this.os.sheetClipboard = { rawCells, c1: s.c1, r1: s.r1 + 1, c2: s.c2, r2: s.r2 + 1, sourceDocId: this.docId, text, range };
    this.systemView?.toast('已复制表格选区', 'success', `${range} · ${values.length} 行 × ${values[0]?.length || 1} 列`, 'copy');
    return text;
  }
  async pasteClipboard() {
    const clip = this.os.sheetClipboard;
    if (clip && clip.rawCells) {
      const dc = this.active.c - clip.c1;
      const dr = (this.active.r + 1) - clip.r1;
      const changes = {};
      const rows = clip.rawCells.length, cols = clip.rawCells[0]?.length || 0;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const tr = this.active.r + r, tc = this.active.c + c;
        if (tr >= MAX_ROWS || tc >= MAX_COLS) continue;
        let raw = clip.rawCells[r][c] ?? '';
        if (raw.startsWith('=')) raw = shiftFormula(raw, dc, dr);
        changes[makeAddress(tc, tr + 1)] = raw;
      }
      if (!Object.keys(changes).length) return;
      this._pushUndo();
      if (!this._applyRawChanges(changes)) this.undoStack.pop();
      const endC = Math.min(MAX_COLS - 1, this.active.c + cols - 1), endR = Math.min(MAX_ROWS - 1, this.active.r + rows - 1);
      this.anchor = { c: this.active.c, r: this.active.r };
      this.active = { c: endC, r: endR };
      // active stays top-left for editing; show pasted range selected
      const top = { c: this.anchor.c, r: this.anchor.r };
      this.sel = { c1: top.c, r1: top.r, c2: endC, r2: endR };
      this.active = top;
      this._applySelectionHighlight(); this._updateStatus();
      this.formulaInput.value = this.wb.raw(makeAddress(top.c, top.r + 1));
      return;
    }
    // external text via system clipboard
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch (e) { text = ''; }
    if (!text) { this.systemView?.toast('剪贴板为空或无法读取', 'info'); return; }
    const rows = parseTSV(text);
    const changes = {};
    rows.forEach((row, r) => row.forEach((val, c) => {
      const tr = this.active.r + r, tc = this.active.c + c;
      if (tr < MAX_ROWS && tc < MAX_COLS) changes[makeAddress(tc, tr + 1)] = val;
    }));
    if (!Object.keys(changes).length) return;
    this._pushUndo();
    if (!this._applyRawChanges(changes)) this.undoStack.pop();
    else {
      const endC = Math.min(MAX_COLS - 1, this.active.c + rows[0].length - 1), endR = Math.min(MAX_ROWS - 1, this.active.r + rows.length - 1);
      this.anchor = { ...this.active }; this.sel = { c1: this.anchor.c, r1: this.anchor.r, c2: endC, r2: endR };
      this._applySelectionHighlight(); this._updateStatus();
    }
  }
  save(notify = true) {
    try {
      if (!this.path) {
        this.system.vfs.mkdirp('/Documents');
        let i = 1, p = '/Documents/新工作簿.sheet';
        while (this.system.vfs.exists(p)) p = `/Documents/新工作簿-${++i}.sheet`;
        this.path = p;
      }
      this.wb.updatedAt = Date.now();
      this.wb.name = baseName(this.path);
      const text = JSON.stringify(this.wb.toJSON(), null, 2);
      const oldSize = this.system.vfs.exists(this.path) ? byteLength(this.system.vfs.readFile(this.path)) : 0;
      const deltaKb = Math.max(0, (byteLength(text) - oldSize) / 1024);
      if (!this.system.canStoreKb(deltaKb)) {
        this.systemView?.toast('保存失败：根系统存储配额不足', 'error');
        return false;
      }
      this.system.vfs.writeFile(this.path, text, { overwrite: true });
      this.savedSnapshot = this._snapshot(); this.dirty = false;
      this._syncDocState();
      this._updateFilename();
      this.system.chargeAppWork('spreadsheet', Math.max(1, Math.ceil(byteLength(text) / 2048)));
      if (notify) this.os.notify(this.system, { title: '工作簿已保存', body: `${this.path} · ${fmtDate(Date.now())}`, type: 'success' });
      this.os.onFileChanged(this.system, this.path);
      this.os.saveStateDebounced();
      return true;
    } catch (e) {
      this.systemView?.toast('保存失败：' + (e.message || e), 'error');
      return false;
    }
  }
  async beforeClose() {
    this._commitEdit();
    if (!this.dirty) return true;
    const ans = await this.systemView.modal({
      title: '工作簿尚未保存', icon: 'warning',
      message: `“${this.path ? baseName(this.path) : this.wb.name}” 有未保存的修改。关闭之前要保存吗？`,
      buttons: [{ label: '取消', value: null }, { label: '放弃修改', value: 'discard', danger: true }, { label: '保存并关闭', value: 'save', primary: true }],
    });
    if (ans === null) return false;
    if (ans === 'save') return this.save(true);
    return true;
  }
  closeSource() {
    if (this.closed) return;
    this.closed = true;
    if (this.os.sheetView === this) this.os.sheetView = null;
    if (this.docId) {
      try { this.os.dataService.sourceClosed(this.docId); } catch (e) { /* ignore */ }
    }
  }
  destroy(force = false) {
    document.removeEventListener('keydown', this._keyHandler);
    if (this._boundPointerUp) window.removeEventListener('pointerup', this._boundPointerUp);
    this.closePopups();
    this.closeSource();
  }
  tickUi(now, tickCount) {
    if ((tickCount % 8) === 0) this._updateStatus();
  }
  onWindowResized() { this.closePopups(); }
  onExternalFileChange(path) { /* do not reload over unsaved edits */ }
  onRestored() { this._refreshAllCells(); }
}
