/* 根系统电子表格应用 + 工作簿服务（向子系统图表发布实时数据）。*/
(function (G) {
'use strict';
const { h, ico, btn } = G.NOSDom; const SH = G.NOSSheet; const { Sheet, MAXR, MAXC, colName, addr, parseAddr, parseRange } = SH; const NS = G.NS;
const COLORS = ['#ffffff', '#fde68a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#fecaca', '#e5e7eb'];
let docCounter = 0;

class SpreadsheetApp {
  constructor(desk, win, opts) {
    this.desk = desk; this.win = win; this.root = desk.root; this.ctx = G.NOS; this.sheet = new Sheet(); this.path = opts.path || null; this.title = '新建工作簿'; this.savedVer = 0; this.doc = null; this.cells = {};
    this.a = { c: 0, r: 0 }; this.b = { c: 0, r: 0 }; this.editing = null; this.work = 0; this.clip = null;
    if (this.path) { const t = this.root.disk.get(this.path); if (t != null) { try { this.sheet = Sheet.fromJSON(t); this.title = this.path.split('/').pop(); } catch (e) { desk.notify('无法打开', this.path + '：' + e.message, 'err'); } } else desk.notify('无法打开', '文件不存在 ' + this.path, 'err'); }
    this.docId = 'wb' + (++docCounter); this.savedVer = this.sheet.version;
  }
  mount(body) {
    body.classList.add('col'); this.body = body;
    this.fname = h('span', { class: 'mono', tid: 'sheet-filename', aria: '文件名', style: 'font-weight:700' });
    this.dirtyEl = h('span', { style: 'color:#d97706;margin-left:6px' });
    const T = (label, icon, fn, tid) => btn(label, fn, { icon, tid, aria: label });
    this.formula = h('input', { class: 'in mono', style: 'flex:1', tid: 'sheet-formula', aria: '公式栏', placeholder: '选中单元格后在此查看或编辑内容（以 = 开头为公式）', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); this.commitFormula(); } else if (e.key === 'Escape') { this.refreshFormula(); this.grid.focus(); } e.stopPropagation(); } });
    this.addrBox = h('span', { class: 'mono', style: 'width:52px;text-align:center;font-weight:700;color:var(--acc-d)', tid: 'sheet-active-address' });
    const toolbar = h('div', { class: 'toolbar', tid: 'sheet-toolbar' }, T('新建', 'newfile', () => this.guard(() => this.newBook()), 'sheet-new'), T('打开', 'folder', () => this.guard(() => this.openDialog()), 'sheet-open'), T('保存', 'save', () => this.save(), 'sheet-save'), T('另存为', 'save', () => this.saveAsDialog(), 'sheet-saveas'),
      h('span', { style: 'width:1px;height:20px;background:var(--line)' }), T('撤销', 'undo', () => this.undo(), 'sheet-undo'), T('重做', 'redo', () => this.redo(), 'sheet-redo'), T('复制', 'copy', () => this.copy(), 'sheet-copy'), T('粘贴', 'paste', () => this.paste(), 'sheet-paste'),
      h('span', { style: 'width:1px;height:20px;background:var(--line)' }), T('加粗', 'edit', () => this.toggleFmt('b'), 'sheet-bold'), T('居中', 'menu', () => this.setFmt('al', 'c'), 'sheet-align'), this.colorBox(), h('span', { class: 'sp' }), this.fname, this.dirtyEl);
    const fbar = h('div', { class: 'row gap', style: 'padding:5px 8px;background:#fff;border-bottom:1px solid var(--line)' }, this.addrBox, h('span', { class: 'dim', text: 'ƒx' }), this.formula);
    this.grid = h('div', { class: 'grow scroll', style: 'background:#fff;position:relative', tabindex: 0, tid: 'sheet-grid', aria: '表格', 'd-system-id': 'outer' }); this.status = h('div', { class: 'statusbar', tid: 'sheet-status' });
    body.append(toolbar, fbar, this.grid, this.status); this.buildGrid(); this.refreshAll(); this.registerDoc();
    this.grid.addEventListener('keydown', (e) => this.gridKey(e)); this.grid.addEventListener('pointerdown', () => { if (!this.editing) this.grid.focus(); });
  }
  colorBox() { const w = h('span', { class: 'row', style: 'gap:3px' }); for (const c of COLORS) w.appendChild(h('button', { class: 'btn icon', style: 'width:20px;height:20px;min-width:20px;border-radius:4px;background:' + c, tid: 'sheet-fill', 'd-value': c, aria: '填充色 ' + c, title: '填充色', onclick: () => this.setFmt('bg', c === '#ffffff' ? null : c) })); return w; }
  // ---- 网格
  buildGrid() {
    const tbl = h('table', { style: 'border-collapse:collapse;table-layout:fixed;font-size:13px;user-select:none' }); const head = h('tr'); head.appendChild(h('th', { class: 'sh', style: 'width:42px;min-width:42px' }));
    for (let c = 0; c < MAXC; c++) head.appendChild(h('th', { class: 'sh', style: 'width:96px;min-width:96px', text: colName(c) })); tbl.appendChild(head);
    for (let r = 0; r < MAXR; r++) { const tr = h('tr'); tr.appendChild(h('th', { class: 'sh', text: r + 1 })); for (let c = 0; c < MAXC; c++) { const a = addr(c, r); const td = h('td', { class: 'sc', tid: 'sheet-cell', 'd-cell-address': a, 'd-system-id': 'outer', aria: a }); td._a = { c, r }; this.cells[a] = td; tr.appendChild(td); } tbl.appendChild(tr); }
    const style = h('style', { text: '.sh{position:sticky;background:#eef1f8;color:#667188;font-weight:600;border:1px solid #d6dcea;height:24px;z-index:2;top:0} tr>th.sh:first-child{left:0;z-index:3} tr:not(:first-child)>th.sh{top:auto;left:0;z-index:1} .sc{border:1px solid #e3e7f1;height:24px;padding:0 6px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;cursor:cell;background:#fff} .sc.in-sel{background:#dbe7ff!important} .sc.active{outline:2px solid var(--acc);outline-offset:-2px;background:#fff!important} .sc.err{color:#c2410c}' });
    this.grid.append(style, tbl);
    tbl.addEventListener('pointerdown', (e) => { const td = e.target.closest('.sc'); if (!td || e.button !== 2 && e.button !== 0) return; if (this.editing) this.finishEdit(true); const p = td._a; if (e.shiftKey) { this.b = p; } else { this.a = p; this.b = p; } this.dragging = true; this.paintSel(); this.refreshFormula(); tbl.setPointerCapture && 0; });
    tbl.addEventListener('pointerover', (e) => { if (!this.dragging || !(e.buttons & 1)) return; const td = e.target.closest('.sc'); if (td) { this.b = td._a; this.paintSel(); } });
    document.addEventListener('pointerup', () => { this.dragging = false; });
    tbl.addEventListener('dblclick', (e) => { const td = e.target.closest('.sc'); if (td) this.startEdit(false); });
  }
  paintSel() {
    const r = this.selRange(); for (const a in this.cells) { const td = this.cells[a]; const p = td._a; const inS = p.c >= r.c0 && p.c <= r.c1 && p.r >= r.r0 && p.r <= r.r1; td.classList.toggle('in-sel', inS && !(p.c === this.a.c && p.r === this.a.r && r.c0 === r.c1 && r.r0 === r.r1)); td.classList.toggle('active', p.c === this.a.c && p.r === this.a.r); }
    const ad = addr(this.a.c, this.a.r); this.addrBox.textContent = ad; this.status.textContent = (r.c0 === r.c1 && r.r0 === r.r1) ? '选中 ' + ad : '选区 ' + addr(r.c0, r.r0) + ':' + addr(r.c1, r.r1) + '（' + (r.c1 - r.c0 + 1) * (r.r1 - r.r0 + 1) + ' 格）';
    const t = this.cells[ad]; if (t && t.scrollIntoView) t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  selRange() { return { c0: Math.min(this.a.c, this.b.c), c1: Math.max(this.a.c, this.b.c), r0: Math.min(this.a.r, this.b.r), r1: Math.max(this.a.r, this.b.r) }; }
  refreshCell(a) { const td = this.cells[a]; if (!td) return; const s = this.sheet; const f = s.getFmt(a) || {}; const v = s.value(a); td.textContent = s.display(a); td.style.fontWeight = f.b ? '700' : ''; td.style.textAlign = f.al === 'c' ? 'center' : (f.al === 'r' || (typeof v.v === 'number' && !f.al) ? 'right' : ''); td.style.background = f.bg || ''; td.classList.toggle('err', !!v.err); }
  refreshAll() { for (const a in this.cells) this.refreshCell(a); this.paintSel(); this.refreshFormula(); this.refreshTitle(); }
  refreshFormula() { this.formula.value = this.sheet.getRaw(addr(this.a.c, this.a.r)); }
  dirty() { return this.sheet.version !== this.savedVer; }
  refreshTitle() { this.fname.textContent = (this.path || '未保存的新工作簿'); this.dirtyEl.textContent = this.dirty() ? '● 未保存' : ''; this.win.setTitle('电子表格 · ' + (this.path ? this.path.split('/').pop() : '新工作簿') + (this.dirty() ? ' ●' : '')); this.sheetTitleForDoc(); }
  sheetTitleForDoc() { if (this.doc) this.doc.title = this.path ? this.path.split('/').pop() : '新工作簿（未保存）'; }
  // ---- 编辑
  startEdit(replace, firstChar) {
    const a = addr(this.a.c, this.a.r); const td = this.cells[a]; if (this.editing) return; const raw = this.sheet.getRaw(a);
    const inp = h('input', { class: 'in mono', tid: 'sheet-cell-input', 'd-cell-address': a, 'd-system-id': 'outer', style: 'position:absolute;z-index:10;height:26px;width:200px', value: replace ? (firstChar || '') : raw });
    td.textContent = ''; td.style.position = 'relative'; td.appendChild(inp); this.editing = { a, inp }; inp.focus(); if (!replace) inp.select(); else inp.setSelectionRange(inp.value.length, inp.value.length);
    inp.addEventListener('input', () => { this.formula.value = inp.value; });
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); this.finishEdit(true); this.move(0, 1); } else if (e.key === 'Tab') { e.preventDefault(); this.finishEdit(true); this.move(1, 0); } else if (e.key === 'Escape') { this.finishEdit(false); } });
    inp.addEventListener('blur', () => { if (this.editing && this.editing.inp === inp) this.finishEdit(true); });
  }
  finishEdit(save) { const ed = this.editing; if (!ed) return; this.editing = null; const val = ed.inp.value; const td = this.cells[ed.a]; ed.inp.remove(); td.style.position = ''; if (save && val !== this.sheet.getRaw(ed.a)) this.commit([{ addr: ed.a, raw: val }]); else this.refreshCell(ed.a); this.refreshFormula(); this.grid.focus(); }
  commitFormula() { const a = addr(this.a.c, this.a.r); const v = this.formula.value; if (v !== this.sheet.getRaw(a)) this.commit([{ addr: a, raw: v }]); this.grid.focus(); }
  commit(changes) { const n = this.sheet.commit(changes); this.afterChange(); return n; }
  afterChange() {
    this.work += this.sheet.cost; this.root.appWork(this.sheet.cost); this.refreshAll(); this.publish(); this.root.fsChanged && 0;
    const errs = []; for (const a of this.sheet.raw.keys()) { const v = this.sheet.value(a); if (v.err) errs.push(a + ' ' + v.err); } if (errs.length) this.status.textContent += ' · 有错误：' + errs.slice(0, 3).join('；');
  }
  undo() { if (this.editing) return; if (this.sheet.undo()) this.afterChange(); else this.desk.notify('撤销', '没有可撤销的操作', 'info', true); }
  redo() { if (this.editing) return; if (this.sheet.redo()) this.afterChange(); else this.desk.notify('重做', '没有可重做的操作', 'info', true); }
  move(dc, dr) { this.a = { c: Math.max(0, Math.min(MAXC - 1, this.a.c + dc)), r: Math.max(0, Math.min(MAXR - 1, this.a.r + dr)) }; this.b = this.a; this.paintSel(); this.refreshFormula(); }
  gridKey(e) {
    if (this.editing) return; const k = e.key;
    if (e.ctrlKey && (k === 'c' || k === 'C')) { e.preventDefault(); this.copy(); return; } if (e.ctrlKey && (k === 'v' || k === 'V')) { e.preventDefault(); this.paste(); return; } if (e.ctrlKey && (k === 'z' || k === 'Z')) { e.preventDefault(); this.undo(); return; } if (e.ctrlKey && (k === 'y' || k === 'Y')) { e.preventDefault(); this.redo(); return; } if (e.ctrlKey && (k === 's' || k === 'S')) { e.preventDefault(); this.save(); return; }
    if (k === 'ArrowUp') { e.preventDefault(); this.moveSel(0, -1, e.shiftKey); } else if (k === 'ArrowDown') { e.preventDefault(); this.moveSel(0, 1, e.shiftKey); } else if (k === 'ArrowLeft') { e.preventDefault(); this.moveSel(-1, 0, e.shiftKey); } else if (k === 'ArrowRight') { e.preventDefault(); this.moveSel(1, 0, e.shiftKey); }
    else if (k === 'Enter') { e.preventDefault(); this.startEdit(false); } else if (k === 'F2') { e.preventDefault(); this.startEdit(false); } else if (k === 'Tab') { e.preventDefault(); this.move(e.shiftKey ? -1 : 1, 0); }
    else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); const r = this.selRange(); const ch = []; for (let rr = r.r0; rr <= r.r1; rr++) for (let c = r.c0; c <= r.c1; c++) { const a = addr(c, rr); if (this.sheet.getRaw(a) !== '') ch.push({ addr: a, raw: '' }); } if (ch.length) this.commit(ch); }
    else if (k.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); this.startEdit(true, k); }
  }
  moveSel(dc, dr, extend) { if (extend) { this.b = { c: Math.max(0, Math.min(MAXC - 1, this.b.c + dc)), r: Math.max(0, Math.min(MAXR - 1, this.b.r + dr)) }; this.paintSel(); } else this.move(dc, dr); }
  onKey(e, dn) { if (!dn) return; if (document.activeElement === this.grid || !this.body.contains(document.activeElement)) this.gridKey(e); }
  focus() { if (!this.editing && this.grid) setTimeout(() => this.grid.focus(), 0); }
  // ---- 复制/粘贴
  copy() {
    const r = this.selRange(); const rows = [], raws = []; for (let rr = r.r0; rr <= r.r1; rr++) { const row = [], rw = []; for (let c = r.c0; c <= r.c1; c++) { const a = addr(c, rr); row.push(this.sheet.display(a)); rw.push(this.sheet.getRaw(a)); } rows.push(row); raws.push(rw); }
    const text = rows.map((x) => x.join('\t')).join('\n'); this.clip = { raws, text }; try { navigator.clipboard.writeText(text); } catch (e) { }
    G.NOSClip = G.NOSClip || []; G.NOSClip.unshift({ text, src: '电子表格 ' + addr(r.c0, r.r0) + ':' + addr(r.c1, r.r1), t: Date.now() }); if (G.NOSClip.length > 40) G.NOSClip.pop(); this.root.emit('clip');
    this.desk.notify('已复制', '选区内容已进入剪贴板历史', 'ok', true);
  }
  async paste() {
    let raws; if (this.clip) raws = this.clip.raws; else { let t = ''; try { t = await navigator.clipboard.readText(); } catch (e) { } if (!t) return; raws = t.split(/\r?\n/).filter((x, i, arr) => !(i === arr.length - 1 && x === '')).map((l) => l.split('\t')); }
    const ch = []; raws.forEach((row, i) => row.forEach((v, j) => { const c = this.a.c + j, r = this.a.r + i; if (c < MAXC && r < MAXR) ch.push({ addr: addr(c, r), raw: v }); })); if (ch.length) this.commit(ch);
  }
  setFmt(key, val) { const r = this.selRange(); const ch = []; for (let rr = r.r0; rr <= r.r1; rr++) for (let c = r.c0; c <= r.c1; c++) { const a = addr(c, rr); const f = Object.assign({}, this.sheet.getFmt(a) || {}); if (val == null) delete f[key]; else f[key] = val; ch.push({ addr: a, fmt: Object.keys(f).length ? f : null }); } this.commit(ch); }
  toggleFmt(key) { const f = this.sheet.getFmt(addr(this.a.c, this.a.r)) || {}; this.setFmt(key, f[key] ? null : 1); }
  // ---- 文件
  newBook() { this.sheet = new Sheet(); this.path = null; this.savedVer = this.sheet.version; this.a = { c: 0, r: 0 }; this.b = this.a; this.refreshAll(); this.publish(); }
  save() { if (!this.path) return this.saveAsDialog(); return this.doSave(this.path); }
  doSave(p) { try { this.root.disk.put(p, this.sheet.toJSON(), Date.now()); } catch (e) { this.desk.notify('保存失败', String(e), 'err'); return false; } this.path = p; this.savedVer = this.sheet.version; this.refreshTitle(); this.root.fsChanged && this.root.fsChanged(); this.desk.notify('已保存', p, 'ok'); return true; }
  askPath(title, def, ok) {
    const inp = h('input', { class: 'in mono', style: 'width:100%', value: def, tid: 'sheet-dialog-input', aria: '路径' }); const err = h('div', { style: 'color:#d93636;min-height:18px;margin-top:6px' });
    const dlg = h('div', { class: 'ctxmenu', style: 'position:absolute;left:50%;top:30%;transform:translateX(-50%);width:380px;padding:16px', tid: 'sheet-dialog', aria: title }, h('b', { text: title }), h('div', { style: 'margin:10px 0' }, inp), err,
      h('div', { class: 'row gap', style: 'justify-content:flex-end' }, btn('确定', () => { const r = ok(inp.value.trim()); if (r === true) dlg.remove(); else err.textContent = r; }, { cls: 'p', tid: 'sheet-dialog-ok' }), btn('取消', () => dlg.remove(), { tid: 'sheet-dialog-cancel' })));
    this.body.appendChild(dlg); inp.focus(); inp.select(); inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') dlg.querySelector('[data-testid=sheet-dialog-ok]').click(); else if (e.key === 'Escape') dlg.remove(); });
  }
  saveAsDialog() { this.askPath('另存为（路径）', this.path || '/Documents/新建工作簿.sheet', (p) => { if (!p.startsWith('/')) return '请填写以 / 开头的绝对路径'; if (!p.endsWith('.sheet')) p += '.sheet'; return this.doSave(p) ? true : '保存失败'; }); }
  openDialog() { this.askPath('打开工作簿（路径）', '/Demo/sample.sheet', (p) => { const t = this.root.disk.get(p); if (t == null) return '文件不存在：' + p; try { this.sheet = Sheet.fromJSON(t); } catch (e) { return '格式无效：' + e.message; } this.path = p; this.savedVer = this.sheet.version; this.a = { c: 0, r: 0 }; this.b = this.a; this.refreshAll(); this.publish(); return true; }); }
  guard(next) { if (!this.dirty()) { next(); return; } this.confirm3('有未保存的修改', '是否保存对 ' + (this.path || '新工作簿') + ' 的修改？', async (r) => { if (r === 'save') { if (this.save() !== false) next(); } else if (r === 'discard') { this.savedVer = this.sheet.version; next(); } }); }
  confirm3(title, text, cb) { return new Promise((res) => { const dlg = h('div', { class: 'ctxmenu', style: 'position:absolute;left:50%;top:28%;transform:translateX(-50%);width:380px;padding:16px;z-index:50', tid: 'sheet-confirm', aria: title }, h('b', { text: title }), h('div', { style: 'margin:10px 0', text }), h('div', { class: 'row gap', style: 'justify-content:flex-end' }, btn('保存', () => { dlg.remove(); cb('save'); res('save'); }, { cls: 'p', tid: 'sheet-confirm-save' }), btn('放弃修改', () => { dlg.remove(); cb('discard'); res('discard'); }, { cls: 'd', tid: 'sheet-confirm-discard' }), btn('取消', () => { dlg.remove(); cb('cancel'); res('cancel'); }, { tid: 'sheet-confirm-cancel' }))); this.body.appendChild(dlg); }); }
  async canClose() { if (!this.dirty()) return true; const r = await this.confirm3('有未保存的修改', '关闭前是否保存 ' + (this.path || '新工作簿') + '？', () => { }); if (r === 'save') return this.save() !== false && !this.dirty(); return r === 'discard'; }
  // ---- 工作簿文档登记与实时数据发布
  registerDoc() { const ctx = this.ctx; this.doc = { id: this.docId, title: this.path ? this.path.split('/').pop() : '新工作簿（未保存）', app: this }; ctx.sheetDocs.set(this.docId, this.doc); this.root.emit('sheets'); }
  publish() { G.NOSSheetHost.publish(this.ctx, this.doc); }
  destroy() { this.finishEdit(false); G.NOSSheetHost.closeDoc(this.ctx, this.doc); this.ctx.sheetDocs.delete(this.docId); this.root.emit('sheets'); }
  mem() { return this.sheet.raw.size * 120; }
}

// ---------------------------------------------------------------- 工作簿服务（经系统服务把数据副本传给任意深度的图表）
const Host = {
  call(ctx, a) { // a = [sysid, op, o]
    const root = ctx.root; const sysid = a[0], op = a[1], o = a[2] || {}; const M = G.NOSRoot.M;
    if (op === 'list') return Array.from(ctx.sheetDocs.values()).map((d) => M({ doc: d.id, title: d.title, path: d.app.path || '', dirty: d.app.dirty(), ver: d.app.sheet.version, rows: MAXR, cols: MAXC }));
    if (op === 'sub') {
      const doc = ctx.sheetDocs.get(o.doc); if (!doc) return M({ err: 'ENODOC', msg: '工作簿不存在或已关闭' }); const rg = parseRange(String(o.range)); if (!rg) return M({ err: 'ERANGE', msg: '区域无效' });
      const key = sysid + '|' + o.sub; root.subs.set(key, { sys: sysid, pid: o.pid, doc: o.doc, range: String(o.range), sub: o.sub, rg }); Host.sendData(ctx, root.subs.get(key), doc); return M({ ok: true, ver: doc.app.sheet.version });
    }
    if (op === 'unsub') { root.subs.delete(sysid + '|' + o.sub); return true; }
    return M({ err: 'EINVAL' });
  },
  sendData(ctx, s, doc) {
    const sh = doc.app.sheet; const rows = sh.rangeValues(s.rg); const ver = ++doc.pubVer || (doc.pubVer = 1); ctx.root.appWork(sh.cost); sh.cost = 0;
    ctx.root.sendTo(s.sys, s.pid, { t: 'data', sub: s.sub, doc: doc.id, title: doc.title, range: s.range, ver: doc.app.sheet.version, rows, path: doc.app.path || '' });
  },
  publish(ctx, doc) { if (!doc) return; for (const s of ctx.root.subs.values()) if (s.doc === doc.id) Host.sendData(ctx, s, doc); },
  closeDoc(ctx, doc) { if (!doc) return; for (const [k, s] of Array.from(ctx.root.subs)) if (s.doc === doc.id) { ctx.root.sendTo(s.sys, s.pid, { t: 'data_closed', sub: s.sub, doc: doc.id, title: doc.title }); ctx.root.subs.delete(k); } }
};
G.NOSSheetHost = Host;
G.NOSApps = G.NOSApps || { classes: {} }; G.NOSApps.classes.spreadsheet = SpreadsheetApp;
})(window);
