/* Nested OS — 电子表格（公式引擎 / 撤销重做 / 存盘）+ 跨层数据发布中心 SheetHub */
(function () {
'use strict';
const Host = window.Host;
const { Icons, FS, WM, Notifications, UI, Clipboard } = Host;
const Apps = Host.Apps;

// ---------- 地址工具 ----------
function colToNum(col) { let n = 0; for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
function numToCol(n) { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }
function parseAddr(addr) {
  const m = /^([A-Z]+)([0-9]+)$/.exec(addr);
  if (!m) return null;
  return { c: colToNum(m[1]), r: parseInt(m[2], 10) };
}
function makeAddr(c, r) { return numToCol(c) + r; }
function parseRange(str) {
  // "A1:D4" -> {c1,r1,c2,r2}
  const m = /^([A-Z]+[0-9]+):([A-Z]+[0-9]+)$/.exec(str.trim());
  if (!m) { const a = parseAddr(str.trim()); return a ? { c1: a.c, r1: a.r, c2: a.c, r2: a.r } : null; }
  const a = parseAddr(m[1]), b = parseAddr(m[2]);
  if (!a || !b) return null;
  return { c1: Math.min(a.c, b.c), r1: Math.min(a.r, b.r), c2: Math.max(a.c, b.c), r2: Math.max(a.r, b.r) };
}
Host.SheetUtil = { colToNum, numToCol, parseAddr, makeAddr, parseRange };

// ---------- 公式引擎 ----------
const Formula = {
  tokenize(src) {
    const tokens = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === ' ' || ch === '\t') { i++; continue; }
      if (/[0-9.]/.test(ch)) {
        let j = i;
        while (j < src.length && /[0-9.]/.test(src[j])) j++;
        tokens.push({ t: 'num', v: parseFloat(src.slice(i, j)) });
        i = j; continue;
      }
      if (/[A-Za-z]/.test(ch)) {
        let j = i;
        while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
        tokens.push({ t: 'ident', v: src.slice(i, j).toUpperCase() });
        i = j; continue;
      }
      if ('+-*/%(),:'.includes(ch)) { tokens.push({ t: ch }); i++; continue; }
      if (ch === '"') {
        let j = i + 1, s = '';
        while (j < src.length && src[j] !== '"') { s += src[j]; j++; }
        tokens.push({ t: 'str', v: s });
        i = j + 1; continue;
      }
      throw new Error('公式无法解析: ' + src);
    }
    return tokens;
  },
  parse(src) {
    const tokens = this.tokenize(src);
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    function parseExpr() {
      let left = parseTerm();
      while (peek() && (peek().t === '+' || peek().t === '-')) {
        const op = next().t;
        const right = parseTerm();
        left = { t: 'bin', op, l: left, r: right };
      }
      return left;
    }
    function parseTerm() {
      let left = parseFactor();
      while (peek() && (peek().t === '*' || peek().t === '/' || peek().t === '%')) {
        const op = next().t;
        const right = parseFactor();
        left = { t: 'bin', op, l: left, r: right };
      }
      return left;
    }
    function parseFactor() {
      const tk = peek();
      if (!tk) throw new Error('公式不完整');
      if (tk.t === '-') { next(); return { t: 'neg', x: parseFactor() }; }
      if (tk.t === '+') { next(); return parseFactor(); }
      if (tk.t === '(') { next(); const e = parseExpr(); if (!peek() || next().t !== ')') throw new Error('括号不匹配'); return e; }
      if (tk.t === 'num') { next(); return { t: 'num', v: tk.v }; }
      if (tk.t === 'str') { next(); return { t: 'str', v: tk.v }; }
      if (tk.t === 'ident') {
        next();
        const name = tk.v;
        if (peek() && peek().t === '(') {
          // 函数调用
          next();
          const args = [];
          if (peek() && peek().t !== ')') {
            args.push(parseExpr());
            while (peek() && peek().t === ',') { next(); args.push(parseExpr()); }
          }
          if (!peek() || next().t !== ')') throw new Error('括号不匹配');
          return { t: 'func', name, args };
        }
        // 单元格引用或区域
        if (/^[A-Z]+[0-9]+$/.test(name)) {
          if (peek() && peek().t === ':') {
            next();
            const tk2 = next();
            if (!tk2 || tk2.t !== 'ident' || !/^[A-Z]+[0-9]+$/.test(tk2.v)) throw new Error('无效区域引用');
            return { t: 'range', a: name, b: tk2.v };
          }
          return { t: 'ref', addr: name };
        }
        throw new Error('未知名称: ' + name);
      }
      throw new Error('公式无法解析');
    }
    const ast = parseExpr();
    if (pos < tokens.length) throw new Error('公式存在多余内容');
    return ast;
  },
  collectRefs(ast, out) {
    out = out || new Set();
    if (!ast) return out;
    if (ast.t === 'ref') out.add(ast.addr);
    else if (ast.t === 'range') {
      const r = parseRange(ast.a + ':' + ast.b);
      if (r) for (let c = r.c1; c <= r.c2; c++) for (let rr = r.r1; rr <= r.r2; rr++) out.add(makeAddr(c, rr));
    } else if (ast.t === 'bin') { this.collectRefs(ast.l, out); this.collectRefs(ast.r, out); }
    else if (ast.t === 'neg') this.collectRefs(ast.x, out);
    else if (ast.t === 'func') for (const a of ast.args) this.collectRefs(a, out);
    return out;
  },
  eval(ast, getValue) {
    // getValue(addr) -> {v: number|string|null, err: string|null}
    switch (ast.t) {
      case 'num': return { v: ast.v };
      case 'str': return { v: ast.v };
      case 'neg': { const r = this.eval(ast.x, getValue); if (r.err) return r; return { v: -toNum(r.v) }; }
      case 'ref': {
        const cell = getValue(ast.addr);
        if (cell.err) return { err: cell.err };
        return { v: cell.v };
      }
      case 'range': {
        const r = parseRange(ast.a + ':' + ast.b);
        if (!r) return { err: '#REF!' };
        const values = [];
        for (let c = r.c1; c <= r.c2; c++) for (let rr = r.r1; rr <= r.r2; rr++) {
          const cell = getValue(makeAddr(c, rr));
          if (cell.err) return { err: cell.err };
          values.push(cell.v);
        }
        return { v: values, isRange: true };
      }
      case 'bin': {
        const l = this.eval(ast.l, getValue);
        if (l.err) return l;
        const r = this.eval(ast.r, getValue);
        if (r.err) return r;
        const ln = toNum(l.v), rn = toNum(r.v);
        if (ln === null || rn === null) return { err: '#VALUE!' };
        switch (ast.op) {
          case '+': return { v: ln + rn };
          case '-': return { v: ln - rn };
          case '*': return { v: ln * rn };
          case '/': if (rn === 0) return { err: '#DIV/0!' }; return { v: ln / rn };
          case '%': if (rn === 0) return { err: '#DIV/0!' }; return { v: ln % rn };
        }
        return { err: '#VALUE!' };
      }
      case 'func': {
        const name = ast.name;
        if (name === 'SUM') {
          let total = 0;
          for (const a of ast.args) {
            const r = this.eval(a, getValue);
            if (r.err) return r;
            if (r.isRange) { for (const v of r.v) { const n = toNum(v); if (n !== null) total += n; } }
            else { const n = toNum(r.v); if (n !== null) total += n; }
          }
          return { v: total };
        }
        if (name === 'AVG' || name === 'AVERAGE') {
          let total = 0, count = 0;
          for (const a of ast.args) {
            const r = this.eval(a, getValue);
            if (r.err) return r;
            const vals = r.isRange ? r.v : [r.v];
            for (const v of vals) { const n = toNum(v); if (n !== null) { total += n; count++; } }
          }
          if (count === 0) return { err: '#DIV/0!' };
          return { v: total / count };
        }
        if (name === 'MAX' || name === 'MIN') {
          const vals = [];
          for (const a of ast.args) {
            const r = this.eval(a, getValue);
            if (r.err) return r;
            const arr = r.isRange ? r.v : [r.v];
            for (const v of arr) { const n = toNum(v); if (n !== null) vals.push(n); }
          }
          if (!vals.length) return { v: 0 };
          return { v: name === 'MAX' ? Math.max.apply(null, vals) : Math.min.apply(null, vals) };
        }
        if (name === 'ABS') { const r = this.eval(ast.args[0], getValue); if (r.err) return r; return { v: Math.abs(toNum(r.v)) }; }
        if (name === 'ROUND') { const r = this.eval(ast.args[0], getValue); if (r.err) return r; const d = ast.args[1] ? toNum(this.eval(ast.args[1], getValue).v) : 0; const f = Math.pow(10, d || 0); return { v: Math.round(toNum(r.v) * f) / f }; }
        return { err: '#NAME?' };
      }
    }
    return { err: '#VALUE!' };
  }
};
function toNum(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '') { const n = parseFloat(v); return isFinite(n) ? n : null; }
  if (v === null || v === undefined || v === '') return 0;
  return null;
}
Host.Formula = Formula;

// ---------- 工作簿模型 ----------
class Workbook {
  constructor(path, name) {
    this.path = path || null;
    this.name = name || '未命名工作簿';
    this.cells = {}; // addr -> {v: raw, f: formula|null}
    this.computed = {}; // addr -> {v, err}
    this.version = 0;
    this.dirty = false;
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = [];
  }
  static fromJSON(path, json) {
    const wb = new Workbook(path, json.name);
    if (json.cells) {
      for (const addr of Object.keys(json.cells)) {
        const c = json.cells[addr];
        wb.cells[addr] = { v: c.v, f: c.f || null };
      }
    }
    wb.recalcAll();
    wb.dirty = false;
    return wb;
  }
  toJSON() {
    const cells = {};
    for (const addr of Object.keys(this.cells)) {
      const c = this.cells[addr];
      if (c.v !== '' && c.v !== null && c.v !== undefined || c.f) cells[addr] = { v: c.v, f: c.f };
    }
    return { format: 'nested-sheet', version: 1, name: this.name, cells };
  }
  snapshot() { return JSON.stringify(this.cells); }
  pushUndo() {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }
  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.snapshot());
    this.cells = JSON.parse(this.undoStack.pop());
    this.recalcAll();
    this.dirty = true;
    this.emit();
    return true;
  }
  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.snapshot());
    this.cells = JSON.parse(this.redoStack.pop());
    this.recalcAll();
    this.dirty = true;
    this.emit();
    return true;
  }
  getRaw(addr) { const c = this.cells[addr]; return c ? c.v : ''; }
  getFormula(addr) { const c = this.cells[addr]; return c && c.f ? c.f : null; }
  setCell(addr, raw) {
    // raw: 用户输入；以 = 开头为公式
    let f = null, v = raw;
    if (typeof raw === 'string' && raw.startsWith('=')) {
      f = raw.slice(1);
      v = '';
    }
    this.cells[addr] = { v, f };
    this.dirty = true;
  }
  clearCell(addr) { delete this.cells[addr]; this.dirty = true; }
  getComputed(addr) {
    const c = this.computed[addr];
    if (!c) return { v: null, err: null };
    return c;
  }
  recalcAll() {
    const addrs = Object.keys(this.cells);
    const dirty = new Set(addrs);
    // 也需要重算被引用但已清空的单元格
    for (const addr of Object.keys(this.computed)) dirty.add(addr);
    this._recalc(dirty);
  }
  recalcFrom(changedAddrs) {
    // 计算受影响集合：changed + 所有依赖它们的单元格（传递）
    const deps = this._buildReverseDeps();
    const affected = new Set(changedAddrs);
    const queue = [...changedAddrs];
    while (queue.length) {
      const a = queue.pop();
      const dependents = deps[a] || [];
      for (const d of dependents) {
        if (!affected.has(d)) { affected.add(d); queue.push(d); }
      }
    }
    // 清空的单元格也要重算
    for (const a of Object.keys(this.computed)) if (!this.cells[a] && !affected.has(a)) affected.add(a);
    this._recalc(affected);
  }
  _buildReverseDeps() {
    const deps = {};
    for (const addr of Object.keys(this.cells)) {
      const c = this.cells[addr];
      if (!c.f) continue;
      let ast = null;
      try { ast = Formula.parse(c.f); } catch (e) { continue; }
      const refs = Formula.collectRefs(ast);
      for (const r of refs) {
        (deps[r] = deps[r] || []).push(addr);
      }
    }
    return deps;
  }
  _recalc(addrs) {
    const state = {}; // addr -> 'visiting' | 'done'
    const self = this;
    function compute(addr) {
      if (state[addr] === 'done') return self.computed[addr] || { v: null, err: null };
      if (state[addr] === 'visiting') return { v: null, err: '#CYCLE!' };
      state[addr] = 'visiting';
      const cell = self.cells[addr];
      let result;
      if (!cell) result = { v: null, err: null };
      else if (cell.f) {
        let ast;
        try { ast = Formula.parse(cell.f); }
        catch (e) { result = { v: null, err: '#ERROR!' }; }
        if (ast) {
          if (Host.charge) Host.charge(20); // 公式重算按规模计费
          const r = Formula.eval(ast, (refAddr) => {
            if (refAddr === addr) return { v: null, err: '#CYCLE!' };
            return compute(refAddr);
          });
          result = r.err ? { v: null, err: r.err } : { v: r.v, err: null };
        }
      } else {
        const raw = cell.v;
        if (raw === '' || raw === null || raw === undefined) result = { v: null, err: null };
        else if (typeof raw === 'number') result = { v: raw, err: null };
        else {
          const n = parseFloat(raw);
          result = { v: isFinite(n) && String(n) === String(raw).trim() ? n : raw, err: null };
          if (typeof raw === 'string' && raw.trim() !== '' && isFinite(parseFloat(raw))) result.v = parseFloat(raw);
        }
      }
      state[addr] = 'done';
      self.computed[addr] = result;
      return result;
    }
    for (const addr of addrs) compute(addr);
    // 清理已不存在单元格的计算缓存
    for (const addr of Object.keys(this.computed)) {
      if (!this.cells[addr] && !addrs.has(addr)) delete this.computed[addr];
    }
  }
  getRangeValues(range) {
    // range: {c1,r1,c2,r2} -> 二维数组 of computed values
    const out = [];
    for (let r = range.r1; r <= range.r2; r++) {
      const row = [];
      for (let c = range.c1; c <= range.c2; c++) {
        const cell = this.getComputed(makeAddr(c, r));
        row.push(cell.err ? { err: cell.err } : (cell.v === undefined ? null : cell.v));
      }
      out.push(row);
    }
    return out;
  }
  emit() {
    this.version++;
    for (const fn of this.listeners) { try { fn(this); } catch (e) {} }
    if (Host.SheetHub) Host.SheetHub.publish(this);
  }
  onChange(fn) { this.listeners.push(fn); }
}
Host.Workbook = Workbook;

// ---------- 跨层数据发布中心 ----------
const SheetHub = Host.SheetHub = {
  workbooks: {}, // path -> Workbook（已打开的工作簿）
  subscriptions: [], // {connId, docPath, range, labelCol, valueCols, subscriber:{sys,pid}, version, state, lastValues}
  _connCounter: 1,

  registerWorkbook(wb) {
    if (wb.path) this.workbooks[wb.path] = wb;
  },
  unregisterWorkbook(wb) {
    if (wb.path && this.workbooks[wb.path] === wb) delete this.workbooks[wb.path];
    // 通知订阅者数据源已关闭
    for (const sub of this.subscriptions) {
      if (sub.docPath === wb.path && sub.state === 'active') {
        sub.state = 'source-closed';
        this._sendTo(sub, { type: 'sheet-source-closed', connId: sub.connId, docPath: sub.docPath });
      }
    }
  },
  getWorkbook(path) { return this.workbooks[path] || null; },

  subscribe(req) {
    // req: {docPath, range, labelCol, valueCols, subscriber:{sys,pid}, corrId}
    if (typeof req.range === 'string') {
      const parsed = Host.SheetUtil.parseRange(req.range);
      if (parsed) req.range = parsed;
    }
    const wb = this.workbooks[req.docPath];
    const connId = 'conn-' + (this._connCounter++);
    const sub = {
      connId,
      docPath: req.docPath,
      range: req.range,
      labelCol: req.labelCol,
      valueCols: req.valueCols || [],
      subscriber: req.subscriber,
      version: 0,
      state: wb ? 'active' : 'source-closed',
      lastValues: null,
      createdAt: Date.now()
    };
    this.subscriptions.push(sub);
    // 初始数据：当前完整选区
    if (wb) {
      sub.lastValues = wb.getRangeValues(req.range);
      sub.version = wb.version;
      this._sendTo(sub, {
        type: 'sheet-init', connId, docPath: req.docPath, range: req.range,
        labelCol: req.labelCol, valueCols: req.valueCols,
        version: sub.version, values: sub.lastValues, workbookName: wb.name
      });
    } else {
      this._sendTo(sub, { type: 'sheet-source-closed', connId, docPath: req.docPath });
    }
    return { connId, state: sub.state };
  },
  unsubscribe(connId, subscriber) {
    const i = this.subscriptions.findIndex(s => s.connId === connId);
    if (i >= 0) {
      const sub = this.subscriptions[i];
      this.subscriptions.splice(i, 1);
      this._sendTo(sub, { type: 'sheet-unsubscribed', connId });
      return true;
    }
    return false;
  },
  publish(wb) {
    // 工作簿内容变化：向受影响订阅推送新版本
    for (const sub of this.subscriptions) {
      if (sub.docPath !== wb.path || sub.state !== 'active') continue;
      sub.lastValues = wb.getRangeValues(sub.range);
      sub.version = wb.version;
      this._sendTo(sub, {
        type: 'sheet-update', connId: sub.connId, docPath: sub.docPath,
        range: sub.range, version: sub.version, values: sub.lastValues, workbookName: wb.name
      });
    }
  },
  reconnect(connId) {
    const sub = this.subscriptions.find(s => s.connId === connId);
    if (!sub) return { ok: false, error: '连接不存在' };
    const wb = this.workbooks[sub.docPath];
    if (!wb) { sub.state = 'source-closed'; return { ok: false, error: '数据源未打开' }; }
    sub.state = 'active';
    sub.lastValues = wb.getRangeValues(sub.range);
    sub.version = wb.version;
    this._sendTo(sub, {
      type: 'sheet-init', connId: sub.connId, docPath: sub.docPath, range: sub.range,
      labelCol: sub.labelCol, valueCols: sub.valueCols,
      version: sub.version, values: sub.lastValues, workbookName: wb.name, reconnected: true
    });
    return { ok: true };
  },
  _sendTo(sub, msg) {
    if (Host.Carriers && Host.Carriers.sendToSystem) {
      Host.Carriers.sendToSystem(sub.subscriber.sys, {
        type: 'xmsg',
        from: { sys: 'outer', service: 'sheet-hub' },
        to: { sys: sub.subscriber.sys, pid: sub.subscriber.pid },
        body: msg
      });
    }
  },
  listForInspect() {
    return this.subscriptions.map(s => ({
      connId: s.connId, docPath: s.docPath, range: s.range,
      subscriber: s.subscriber, version: s.version, state: s.state
    }));
  }
};

// ---------- 电子表格应用 ----------
const COLS = 26, ROWS = 200;

Apps.register({
  appId: 'spreadsheet', name: '电子表格', icon: Icons.get('spreadsheet'), keywords: 'sheet excel 表格 公式',
  singleton: false,
  launch(args) {
    const state = {
      wb: null,
      anchor: { r: 1, c: 1 },
      focus: { r: 1, c: 1 },
      editing: false
    };
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;flex-direction:column;height:100%;';

    // 工具栏
    const toolbar = document.createElement('div');
    toolbar.className = 'toolbar';
    const nameInput = document.createElement('input');
    nameInput.dataset.testid = 'sheet-filename';
    nameInput.style.width = '220px';
    nameInput.placeholder = '工作簿路径，如 /Demo/sample.sheet';
    const openBtn = document.createElement('button'); openBtn.textContent = '打开';
    openBtn.addEventListener('click', () => openWorkbook(nameInput.value));
    const newBtn = document.createElement('button'); newBtn.textContent = '新建';
    newBtn.addEventListener('click', () => newWorkbook());
    const saveBtn = document.createElement('button'); saveBtn.textContent = '保存'; saveBtn.dataset.testid = 'sheet-save'; saveBtn.className = 'primary';
    saveBtn.addEventListener('click', () => saveWorkbook());
    const undoBtn = document.createElement('button'); undoBtn.textContent = '撤销';
    undoBtn.addEventListener('click', () => { if (state.wb && state.wb.undo()) { render(); } });
    const redoBtn = document.createElement('button'); redoBtn.textContent = '重做';
    redoBtn.addEventListener('click', () => { if (state.wb && state.wb.redo()) { render(); } });
    toolbar.appendChild(nameInput);
    toolbar.appendChild(openBtn);
    toolbar.appendChild(newBtn);
    toolbar.appendChild(saveBtn);
    toolbar.appendChild(undoBtn);
    toolbar.appendChild(redoBtn);
    content.appendChild(toolbar);

    // 公式栏
    const formulaBar = document.createElement('div');
    formulaBar.style.cssText = 'display:flex;align-items:center;gap:8px;padding:4px 8px;border-bottom:1px solid var(--border);';
    const addrLabel = document.createElement('span');
    addrLabel.style.cssText = 'width:56px;text-align:center;font-family:var(--mono);font-size:12px;color:var(--accent);';
    addrLabel.textContent = 'A1';
    const formulaInput = document.createElement('input');
    formulaInput.dataset.testid = 'sheet-formula';
    formulaInput.style.flex = '1';
    formulaInput.placeholder = '输入内容或公式，如 =SUM(D2:D4)';
    formulaBar.appendChild(addrLabel);
    formulaBar.appendChild(formulaInput);
    content.appendChild(formulaBar);

    // 网格
    const gridWrap = document.createElement('div');
    gridWrap.style.cssText = 'flex:1;overflow:auto;position:relative;background:rgba(0,0,0,0.2);';
    const table = document.createElement('table');
    table.dataset.testid = 'sheet-grid';
    table.style.cssText = 'border-collapse:collapse;table-layout:fixed;font-size:12px;';
    gridWrap.appendChild(table);
    content.appendChild(gridWrap);

    // 状态栏
    const status = document.createElement('div');
    status.className = 'statusbar';
    content.appendChild(status);

    // 编辑输入框（覆盖在单元格上）
    const editor = document.createElement('input');
    editor.style.cssText = 'position:absolute;display:none;z-index:5;font-family:var(--mono);font-size:12px;padding:1px 4px;border:2px solid var(--accent);border-radius:0;outline:none;background:#0d1117;color:var(--text);';
    gridWrap.appendChild(editor);

    function cellEl(r, c) { return table.querySelector(`td[data-r="${r}"][data-c="${c}"]`); }

    function buildGrid() {
      table.innerHTML = '';
      const headRow = document.createElement('tr');
      const corner = document.createElement('th');
      corner.style.cssText = 'position:sticky;top:0;left:0;z-index:3;background:var(--panel-solid);border:1px solid var(--border);width:44px;min-width:44px;height:26px;';
      headRow.appendChild(corner);
      for (let c = 1; c <= COLS; c++) {
        const th = document.createElement('th');
        th.textContent = numToCol(c);
        th.style.cssText = 'position:sticky;top:0;z-index:2;background:var(--panel-solid);border:1px solid var(--border);width:96px;min-width:96px;height:26px;font-weight:normal;color:var(--text-dim);font-size:11px;';
        headRow.appendChild(th);
      }
      table.appendChild(headRow);
      for (let r = 1; r <= ROWS; r++) {
        const tr = document.createElement('tr');
        const rh = document.createElement('th');
        rh.textContent = r;
        rh.style.cssText = 'position:sticky;left:0;z-index:2;background:var(--panel-solid);border:1px solid var(--border);height:24px;font-weight:normal;color:var(--text-dim);font-size:11px;';
        tr.appendChild(rh);
        for (let c = 1; c <= COLS; c++) {
          const td = document.createElement('td');
          td.dataset.r = r; td.dataset.c = c;
          td.dataset.testid = 'sheet-cell';
          td.dataset.cellAddress = makeAddr(c, r);
          td.style.cssText = 'border:1px solid rgba(120,140,180,0.18);height:24px;padding:1px 5px;overflow:hidden;white-space:nowrap;max-width:96px;cursor:cell;color:var(--text);';
          tr.appendChild(td);
        }
        table.appendChild(tr);
      }
    }

    function selectionRange() {
      return {
        r1: Math.min(state.anchor.r, state.focus.r), r2: Math.max(state.anchor.r, state.focus.r),
        c1: Math.min(state.anchor.c, state.focus.c), c2: Math.max(state.anchor.c, state.focus.c)
      };
    }

    function render() {
      if (!state.wb) return;
      const sel = selectionRange();
      for (let r = 1; r <= ROWS; r++) {
        for (let c = 1; c <= COLS; c++) {
          const td = cellEl(r, c);
          if (!td) continue;
          const addr = makeAddr(c, r);
          const comp = state.wb.getComputed(addr);
          let text = '';
          if (comp.err) text = comp.err;
          else if (comp.v !== null && comp.v !== undefined) text = String(comp.v);
          if (td.textContent !== text) td.textContent = text;
          const inSel = r >= sel.r1 && r <= sel.r2 && c >= sel.c1 && c <= sel.c2;
          const isFocus = r === state.focus.r && c === state.focus.c;
          td.style.background = isFocus ? 'rgba(79,195,247,0.25)' : (inSel ? 'rgba(79,195,247,0.12)' : (comp.err ? 'rgba(224,90,90,0.12)' : ''));
          td.style.color = comp.err ? 'var(--danger)' : '';
          td.style.outline = isFocus ? '2px solid var(--accent)' : '';
          td.style.outlineOffset = '-2px';
        }
      }
      const addr = makeAddr(state.focus.c, state.focus.r);
      addrLabel.textContent = addr;
      if (!state.editing) {
        const raw = state.wb.getFormula(addr);
        formulaInput.value = raw !== null ? '=' + raw : String(state.wb.getRaw(addr) === null ? '' : state.wb.getRaw(addr));
      }
      const sel2 = selectionRange();
      const count = (sel2.r2 - sel2.r1 + 1) * (sel2.c2 - sel2.c1 + 1);
      status.textContent = (state.wb.path || '未命名') + (state.wb.dirty ? ' ●未保存' : '') +
        ' · 版本 v' + state.wb.version + ' · 选区 ' + count + ' 格' +
        (count > 1 ? ' · 合计 ' + sumSelection(sel2) : '');
      WM.setTitle(win, (state.wb.dirty ? '● ' : '') + '电子表格 — ' + (state.wb.name || '未命名'));
    }

    function sumSelection(sel) {
      let total = 0;
      for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) {
        const comp = state.wb.getComputed(makeAddr(c, r));
        if (!comp.err && typeof comp.v === 'number') total += comp.v;
      }
      return Math.round(total * 100) / 100;
    }

    function setFocus(r, c, extend) {
      r = Math.max(1, Math.min(ROWS, r));
      c = Math.max(1, Math.min(COLS, c));
      if (!extend) state.anchor = { r, c };
      state.focus = { r, c };
      render();
      const td = cellEl(r, c);
      if (td) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    function startEdit(initial) {
      if (!state.wb) return;
      state.editing = true;
      const td = cellEl(state.focus.r, state.focus.c);
      if (!td) return;
      const addr = makeAddr(state.focus.c, state.focus.r);
      const raw = state.wb.getFormula(addr);
      editor.value = initial !== undefined ? initial : (raw !== null ? '=' + raw : String(state.wb.getRaw(addr) || ''));
      const wrapRect = gridWrap.getBoundingClientRect();
      const tdRect = td.getBoundingClientRect();
      editor.style.display = 'block';
      editor.style.left = (tdRect.left - wrapRect.left + gridWrap.scrollLeft) + 'px';
      editor.style.top = (tdRect.top - wrapRect.top + gridWrap.scrollTop) + 'px';
      editor.style.width = Math.max(tdRect.width, 120) + 'px';
      editor.style.height = tdRect.height + 'px';
      editor.focus();
      if (initial === undefined) editor.select();
      else editor.setSelectionRange(editor.value.length, editor.value.length);
    }

    function commitEdit(moveDown) {
      if (!state.editing) return;
      state.editing = false;
      editor.style.display = 'none';
      const addr = makeAddr(state.focus.c, state.focus.r);
      const value = editor.value;
      const oldRaw = state.wb.getFormula(addr) !== null ? '=' + state.wb.getFormula(addr) : String(state.wb.getRaw(addr) || '');
      if (value !== oldRaw) {
        state.wb.pushUndo();
        if (value === '') state.wb.clearCell(addr);
        else state.wb.setCell(addr, value);
        if (Host.charge) Host.charge(10);
        state.wb.recalcFrom([addr]);
        state.wb.emit();
      }
      if (moveDown) setFocus(state.focus.r + 1, state.focus.c);
      else render();
    }

    editor.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); commitEdit(true); }
      else if (e.key === 'Escape') { state.editing = false; editor.style.display = 'none'; render(); }
      else if (e.key === 'Tab') { e.preventDefault(); commitEdit(false); setFocus(state.focus.r, state.focus.c + 1); }
    });
    editor.addEventListener('blur', () => { if (state.editing) commitEdit(false); });

    formulaInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const addr = makeAddr(state.focus.c, state.focus.r);
        const value = formulaInput.value;
        const oldRaw = state.wb.getFormula(addr) !== null ? '=' + state.wb.getFormula(addr) : String(state.wb.getRaw(addr) || '');
        if (value !== oldRaw) {
          state.wb.pushUndo();
          if (value === '') state.wb.clearCell(addr);
          else state.wb.setCell(addr, value);
          state.wb.recalcFrom([addr]);
          state.wb.emit();
        }
        setFocus(state.focus.r + 1, state.focus.c);
        gridWrap.focus();
      }
    });
    formulaInput.addEventListener('focus', () => { state.editing = true; });
    formulaInput.addEventListener('blur', () => { state.editing = false; });

    // 鼠标选择
    let selecting = false;
    table.addEventListener('mousedown', (e) => {
      const td = e.target.closest('td');
      if (!td) return;
      if (state.editing) commitEdit(false);
      const r = parseInt(td.dataset.r), c = parseInt(td.dataset.c);
      selecting = true;
      setFocus(r, c, e.shiftKey);
      e.preventDefault();
    });
    table.addEventListener('mouseover', (e) => {
      if (!selecting) return;
      const td = e.target.closest('td');
      if (!td) return;
      setFocus(parseInt(td.dataset.r), parseInt(td.dataset.c), true);
    });
    window.addEventListener('mouseup', () => { selecting = false; });
    table.addEventListener('dblclick', (e) => {
      const td = e.target.closest('td');
      if (!td) return;
      setFocus(parseInt(td.dataset.r), parseInt(td.dataset.c));
      startEdit();
    });

    // 键盘
    gridWrap.tabIndex = 0;
    gridWrap.addEventListener('keydown', (e) => {
      if (!state.wb || state.editing) return;
      const k = e.key;
      if (k === 'ArrowUp') { setFocus(state.focus.r - 1, state.focus.c, e.shiftKey); e.preventDefault(); }
      else if (k === 'ArrowDown') { setFocus(state.focus.r + 1, state.focus.c, e.shiftKey); e.preventDefault(); }
      else if (k === 'ArrowLeft') { setFocus(state.focus.r, state.focus.c - 1, e.shiftKey); e.preventDefault(); }
      else if (k === 'ArrowRight') { setFocus(state.focus.r, state.focus.c + 1, e.shiftKey); e.preventDefault(); }
      else if (k === 'Enter') { startEdit(); e.preventDefault(); }
      else if (k === 'Delete' || k === 'Backspace') {
        const sel = selectionRange();
        state.wb.pushUndo();
        const changed = [];
        for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) {
          const addr = makeAddr(c, r);
          if (state.wb.cells[addr]) { state.wb.clearCell(addr); changed.push(addr); }
        }
        if (changed.length) { state.wb.recalcFrom(changed); state.wb.emit(); }
        render();
        e.preventDefault();
      }
      else if (k === 'F2') { startEdit(); e.preventDefault(); }
      else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'c') { copySelection(); e.preventDefault(); }
      else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'x') { copySelection(); deleteSelection(); e.preventDefault(); }
      else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'v') { pasteSelection(); e.preventDefault(); }
      else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { if (state.wb.undo()) render(); e.preventDefault(); }
      else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'y') { if (state.wb.redo()) render(); e.preventDefault(); }
      else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        startEdit(k);
        e.preventDefault();
      }
    });

    function copySelection() {
      const sel = selectionRange();
      const lines = [];
      for (let r = sel.r1; r <= sel.r2; r++) {
        const row = [];
        for (let c = sel.c1; c <= sel.c2; c++) {
          const addr = makeAddr(c, r);
          const f = state.wb.getFormula(addr);
          row.push(f !== null ? '=' + f : String(state.wb.getRaw(addr) || ''));
        }
        lines.push(row.join('\t'));
      }
      const text = lines.join('\n');
      Clipboard.set(text, { sheet: true, range: sel, wbPath: state.wb.path });
      status.textContent = '已复制 ' + ((sel.r2 - sel.r1 + 1) * (sel.c2 - sel.c1 + 1)) + ' 格到剪贴板';
      Notifications.notify({ title: '已复制', body: '表格选区 ' + makeAddr(sel.c1, sel.r1) + ':' + makeAddr(sel.c2, sel.r2), source: 'outer' });
    }

    function deleteSelection() {
      const sel = selectionRange();
      state.wb.pushUndo();
      const changed = [];
      for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) {
        const addr = makeAddr(c, r);
        if (state.wb.cells[addr]) { state.wb.clearCell(addr); changed.push(addr); }
      }
      if (changed.length) { state.wb.recalcFrom(changed); state.wb.emit(); }
      render();
    }

    function pasteSelection() {
      const cb = Clipboard.get();
      if (!cb || !cb.text) { status.textContent = '剪贴板为空'; return; }
      const rows = cb.text.split('\n').map(l => l.split('\t'));
      state.wb.pushUndo();
      const changed = [];
      const r0 = state.focus.r, c0 = state.focus.c;
      rows.forEach((row, ri) => {
        row.forEach((val, ci) => {
          const r = r0 + ri, c = c0 + ci;
          if (r > ROWS || c > COLS) return;
          const addr = makeAddr(c, r);
          if (val === '') state.wb.clearCell(addr);
          else state.wb.setCell(addr, val);
          changed.push(addr);
        });
      });
      if (changed.length) { state.wb.recalcFrom(changed); state.wb.emit(); }
      render();
      status.textContent = '已粘贴 ' + changed.length + ' 格';
    }

    // ---------- 工作簿操作 ----------
    function attachWorkbook(wb) {
      if (state.wb) {
        state.wb.listeners = state.wb.listeners.filter(f => f !== wbListener);
        SheetHub.unregisterWorkbook(state.wb);
      }
      state.wb = wb;
      wb.onChange(wbListener);
      SheetHub.registerWorkbook(wb);
      nameInput.value = wb.path || '';
      buildGrid();
      render();
    }
    function wbListener() { render(); }

    function newWorkbook() {
      if (state.wb && state.wb.dirty) {
        UI.confirm('未保存的修改', '当前工作簿有未保存的修改，新建前要保存吗？', { yesNo: true, okLabel: '保存', noLabel: '放弃', cancelLabel: '取消' }).then(r => {
          if (r === 'cancel') return;
          if (r === 'ok' && !saveWorkbook()) return;
          attachWorkbook(new Workbook(null, '未命名工作簿'));
        });
        return;
      }
      attachWorkbook(new Workbook(null, '未命名工作簿'));
    }

    function openWorkbook(path) {
      path = FS.normalize(path);
      const doOpen = () => {
        const text = FS.read(path);
        if (text === null) { UI.toast('打开失败', '文件不存在: ' + path); return; }
        try {
          const json = JSON.parse(text);
          if (json.format !== 'nested-sheet') throw new Error('不是工作簿文件');
          attachWorkbook(Workbook.fromJSON(path, json));
          Notifications.notify({ title: '工作簿已打开', body: path, source: 'outer' });
        } catch (e) {
          UI.toast('打开失败', String(e.message || e));
        }
      };
      if (state.wb && state.wb.dirty) {
        UI.confirm('未保存的修改', '当前工作簿有未保存的修改，打开另一文件前要保存吗？', { yesNo: true, okLabel: '保存', noLabel: '放弃', cancelLabel: '取消' }).then(r => {
          if (r === 'cancel') return;
          if (r === 'ok' && !saveWorkbook()) return;
          doOpen();
        });
        return;
      }
      doOpen();
    }

    function saveWorkbook() {
      if (!state.wb) return false;
      let path = state.wb.path || nameInput.value;
      if (!path) { UI.toast('保存失败', '请先填写工作簿路径'); return false; }
      path = FS.normalize(path);
      if (!path.endsWith('.sheet')) path += '.sheet';
      FS.ensureDir(FS.parent(path));
      state.wb.path = path;
      state.wb.name = FS.baseName(path);
      const r = FS.write(path, JSON.stringify(state.wb.toJSON(), null, 1));
      if (!r.ok) { UI.toast('保存失败', r.error); return false; }
      state.wb.dirty = false;
      SheetHub.unregisterWorkbook(state.wb);
      SheetHub.registerWorkbook(state.wb);
      nameInput.value = path;
      render();
      Notifications.notify({ title: '工作簿已保存', body: path, source: 'outer' });
      return true;
    }

    const win = WM.createWindow({
      appId: 'spreadsheet', title: '电子表格', icon: Icons.get('spreadsheet'),
      w: 860, h: 560, contentEl: content,
      onClose: () => {
        if (state.wb && state.wb.dirty) {
          UI.confirm('未保存的修改', '「' + state.wb.name + '」有未保存的修改，关闭前要保存吗？', { yesNo: true, okLabel: '保存', noLabel: '放弃', cancelLabel: '取消' }).then(r => {
            if (r === 'cancel') return;
            if (r === 'ok') saveWorkbook();
            state.wb.dirty = false;
            SheetHub.unregisterWorkbook(state.wb);
            WM._removeWindow(win);
          });
          return false;
        }
        if (state.wb) SheetHub.unregisterWorkbook(state.wb);
        return true;
      }
    });

    // 初始内容
    if (args && args.path) {
      openWorkbook(args.path);
    } else {
      const samplePath = '/Demo/sample.sheet';
      if (FS.isFile(samplePath)) openWorkbook(samplePath);
      else attachWorkbook(new Workbook(null, '未命名工作簿'));
    }
    setTimeout(() => gridWrap.focus(), 60);
    return win;
  }
});

})();
