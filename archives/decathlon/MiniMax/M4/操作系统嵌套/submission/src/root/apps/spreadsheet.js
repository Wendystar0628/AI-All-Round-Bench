/* 根系统电子表格：单工作表、行列标题、单元格与区域选择、编辑、复制粘贴、撤销重做、
 * 公式（四则运算、括号、单元格与区域引用、SUM 等）、依赖重算与错误反馈、
 * 工作簿保存/打开，以及向子系统图表发布实时数据。 */
(function (root) {
  'use strict';
  const UI = root.UI;
  const h = UI.h;
  const VM = root.NSVM;

  const COLS = 20, ROWS = 40;
  function colName(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function colIndex(s) { let n = 0; for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }
  function addr(c, r) { return colName(c) + (r + 1); }
  function parseAddr(a) {
    const m = /^([A-Z]+)(\d+)$/.exec(String(a).toUpperCase().replace(/\$/g, ''));
    if (!m) return null;
    return { c: colIndex(m[1]), r: parseInt(m[2], 10) - 1 };
  }

  // ------------------------------------------------------------ 公式求值
  function evalFormula(raw, cells, seen) {
    const s = String(raw).slice(1);
    let pos = 0;
    function peek() { return s[pos]; }
    function ws() { while (pos < s.length && /\s/.test(s[pos])) pos++; }
    function err(code) { const e = new Error(code); e.code = code; throw e; }
    function parseExpr() {
      let v = parseTerm();
      for (;;) {
        ws();
        const c = peek();
        if (c === '+' || c === '-') { pos++; const r = parseTerm(); v = c === '+' ? v + r : v - r; }
        else return v;
      }
    }
    function parseTerm() {
      let v = parseFactor();
      for (;;) {
        ws();
        const c = peek();
        if (c === '*' || c === '/') {
          pos++; const r = parseFactor();
          if (c === '*') v = v * r;
          else { if (r === 0) err('#DIV/0!'); v = v / r; }
        } else return v;
      }
    }
    function parseFactor() {
      ws();
      const c = peek();
      if (c === '-') { pos++; return -parseFactor(); }
      if (c === '+') { pos++; return parseFactor(); }
      if (c === '(') { pos++; const v = parseExpr(); ws(); if (peek() !== ')') err('#ERROR!'); pos++; return v; }
      if (c === '"') { pos++; let t = ''; while (pos < s.length && s[pos] !== '"') t += s[pos++]; pos++; return t; }
      if (/[0-9.]/.test(c)) { let t = ''; while (pos < s.length && /[0-9.]/.test(s[pos])) t += s[pos++]; const n = parseFloat(t); if (isNaN(n)) err('#ERROR!'); return n; }
      if (/[A-Za-z$]/.test(c)) {
        let t = '';
        while (pos < s.length && /[A-Za-z0-9$_:]/.test(s[pos])) t += s[pos++];
        const up = t.toUpperCase();
        if (peek() === '(') {
          pos++;
          const args = [];
          ws();
          if (peek() !== ')') { for (;;) { args.push(parseExpr()); ws(); if (peek() === ',') { pos++; continue; } break; } }
          if (peek() !== ')') err('#ERROR!');
          pos++;
          return callFn(up, args);
        }
        if (up.indexOf(':') >= 0) { const [a, b] = up.split(':'); return rangeVals(a, b); }
        return cellVal(up);
      }
      err('#ERROR!');
    }
    function cellVal(a) {
      const p = parseAddr(a);
      if (!p || p.c < 0 || p.r < 0 || p.c >= COLS || p.r >= ROWS) err('#REF!');
      const key = addr(p.c, p.r);
      if (seen.has(key)) err('#CYCLE!');
      const cell = cells[key];
      if (!cell || cell.raw === '' || cell.raw === undefined) return 0;
      if (String(cell.raw)[0] === '=') {
        seen.add(key);
        try { const v = evalFormula(cell.raw, cells, seen); seen.delete(key); return typeof v === 'number' ? v : (isNaN(parseFloat(v)) ? 0 : parseFloat(v)); }
        catch (e) { seen.delete(key); throw e; }
      }
      const n = parseFloat(cell.raw);
      return isNaN(n) ? cell.raw : n;
    }
    function rangeVals(a, b) {
      const pa = parseAddr(a), pb = parseAddr(b);
      if (!pa || !pb) err('#REF!');
      const out = [];
      const c0 = Math.min(pa.c, pb.c), c1 = Math.max(pa.c, pb.c), r0 = Math.min(pa.r, pb.r), r1 = Math.max(pa.r, pb.r);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const key = addr(c, r);
        const cell = cells[key];
        if (!cell) { out.push(0); continue; }
        if (String(cell.raw)[0] === '=') {
          if (seen.has(key)) err('#CYCLE!');
          seen.add(key);
          try { out.push(evalFormula(cell.raw, cells, seen)); } finally { seen.delete(key); }
        } else {
          const n = parseFloat(cell.raw);
          out.push(isNaN(n) ? cell.raw : n);
        }
      }
      return out;
    }
    function flat(args) { const out = []; for (const a of args) { if (Array.isArray(a)) out.push(...flat(a)); else out.push(a); } return out; }
    function nums(args) { return flat(args).filter(x => typeof x === 'number' && !isNaN(x)); }
    function callFn(name, args) {
      switch (name) {
        case 'SUM': return nums(args).reduce((a, b) => a + b, 0);
        case 'AVERAGE': case 'AVG': { const n = nums(args); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0; }
        case 'MIN': { const n = nums(args); return n.length ? Math.min(...n) : 0; }
        case 'MAX': { const n = nums(args); return n.length ? Math.max(...n) : 0; }
        case 'COUNT': return nums(args).length;
        case 'ABS': return Math.abs(nums(args)[0] || 0);
        case 'ROUND': return Math.round((nums(args)[0] || 0) * Math.pow(10, nums(args)[1] || 0)) / Math.pow(10, nums(args)[1] || 0);
        case 'IF': { const c = args[0]; return (c && c !== 0 && c !== 'FALSE') ? args[1] : args[2]; }
        default: err('#NAME?');
      }
    }
    const v = parseExpr();
    ws();
    if (pos < s.length) err('#ERROR!');
    return v;
  }

  // ------------------------------------------------------------ 实时数据服务
  const DataService = {
    subs: new Map(),
    seq: 1,
    key(sys, app, id) { return sys + '|' + app + '|' + (id || ''); },
    subscribe(wm, from, payload) {
      const id = this.seq++;
      const sub = { id, sys: from, app: payload.app, docId: payload.docId, range: payload.range, label: payload.label, series: payload.series };
      this.subs.set(id, sub);
      const doc = root.Sheets && root.Sheets.get(payload.docId);
      if (doc) doc.publish(sub);
      return sub;
    },
    unsubscribe(id) { this.subs.delete(id); },
    publishDoc(doc) {
      this.subs.forEach((sub) => { if (sub.docId === doc.docId) doc.publish(sub); });
    },
    send(sub, data) {
      const payload = { kind: 'sub_data', sub: sub.id, docId: sub.docId, range: sub.range, version: data.version, rows: data.rows, title: data.title, cols: data.cols };
      root.NSVM.devCall(root.__rootKernel.m, null, 'dev_bus_send', ['outer', sub.sys, VM.obj([['from', 'outer'], ['data', payload]])]);
    }
  };
  root.DataService = DataService;

  const Sheets = new Map();
  root.Sheets = Sheets;

  class SpreadsheetApp {
    static open(wm, opts) {
      const k = wm.k;
      const docId = (opts.path || '/Documents/未命名.sheet') + '#' + (root.__sheetSeq = (root.__sheetSeq || 0) + 1);
      const st = {
        path: opts.path || null, cells: {}, sel: { c: 0, r: 0, c2: 0, r2: 0 }, edit: null,
        undo: [], redo: [], dirty: false, version: 0, docId: docId, title: '未命名'
      };
      const native = { path: '/apps/spreadsheet', mem: () => Object.keys(st.cells).length * 96, slice: () => 0, suspend() { }, resume() { }, onEnd() { } };

      const body = h('div', { class: 'sheet' });
      const bar = h('div', { class: 'toolbar' });
      const formula = h('input', { class: 'input grow', 'data-testid': 'sheet-formula', placeholder: '在此输入内容或公式，例如 =SUM(D2:D4)' });
      const nameEl = h('span', { class: 'tag', 'data-testid': 'sheet-filename', text: '未命名' });
      bar.appendChild(h('span', { class: 'tag', text: 'fx' }));
      bar.appendChild(formula);
      bar.appendChild(nameEl);
      const saveBtn = h('button', { class: 'btn primary', 'data-testid': 'sheet-save', text: '保存', onclick: () => save() });
      const openBtn = h('button', { class: 'btn', 'data-testid': 'sheet-open', text: '打开', onclick: () => openOther() });
      const newBtn = h('button', { class: 'btn', 'data-testid': 'sheet-new', text: '新建', onclick: () => newBook() });
      const undoBtn = h('button', { class: 'btn', 'data-testid': 'sheet-undo', text: '撤销', onclick: () => undo() });
      const redoBtn = h('button', { class: 'btn', 'data-testid': 'sheet-redo', text: '重做', onclick: () => redo() });
      const copyBtn = h('button', { class: 'btn', 'data-testid': 'sheet-copy', text: '复制', onclick: () => copySel() });
      const pasteBtn = h('button', { class: 'btn', 'data-testid': 'sheet-paste', text: '粘贴', onclick: () => pasteSel() });
      const boldBtn = h('button', { class: 'btn', 'data-testid': 'sheet-bold', text: 'B', title: '加粗', onclick: () => toggleBold() });
      bar.appendChild(saveBtn); bar.appendChild(openBtn); bar.appendChild(newBtn);
      bar.appendChild(undoBtn); bar.appendChild(redoBtn); bar.appendChild(copyBtn); bar.appendChild(pasteBtn); bar.appendChild(boldBtn);
      const grid = h('div', { class: 'sheet-grid scroll', 'data-testid': 'sheet-grid' });
      const status = h('div', { class: 'statusbar' });
      body.appendChild(bar); body.appendChild(grid); body.appendChild(status);

      const win = wm.createWindow({ app: 'spreadsheet', title: '电子表格', icon: 'spreadsheet', w: 860, h: 540, native, minW: 480, minH: 300 });
      win.content.appendChild(body);
      native.pid = win.native.pid;
      Sheets.set(docId, { docId, st, publish: (sub) => publishTo(sub) });

      // ---- 表格 DOM ----
      const table = h('table', { class: 'sheet-table' });
      const thead = h('thead');
      const hr = h('tr', {}, [h('th', { class: 'rowh', text: '' })]);
      for (let c = 0; c < COLS; c++) hr.appendChild(h('th', { text: colName(c), 'data-col': String(c) }));
      thead.appendChild(hr);
      const tbody = h('tbody');
      const cellEls = {};
      for (let r = 0; r < ROWS; r++) {
        const tr = h('tr', {}, [h('th', { class: 'rowh', text: String(r + 1) })]);
        for (let c = 0; c < COLS; c++) {
          const a = addr(c, r);
          const td = h('td');
          const el = h('div', { class: 'sheet-cell', 'data-testid': 'sheet-cell', 'data-cell-address': a });
          td.appendChild(el);
          tr.appendChild(td);
          cellEls[a] = el;
        }
        tbody.appendChild(tr);
      }
      table.appendChild(thead); table.appendChild(tbody);
      grid.appendChild(table);

      // ---- 计算与显示 ----
      function recalc() {
        const t0 = Object.keys(st.cells).length;
        for (const a of Object.keys(st.cells)) {
          const cell = st.cells[a];
          if (String(cell.raw)[0] === '=') {
            try { const v = evalFormula(cell.raw, st.cells, new Set([a])); cell.val = v; cell.err = null; }
            catch (e) { cell.val = null; cell.err = e.code || '#ERROR!'; }
          } else { cell.val = cell.raw; cell.err = null; }
        }
        if (wm.k.chargeWork) wm.k.chargeWork(native.pid, Math.max(1, t0 * 3));
      }
      function render() {
        for (const a of Object.keys(cellEls)) {
          const el = cellEls[a];
          const cell = st.cells[a];
          let txt = '';
          let cls = 'sheet-cell';
          if (cell) {
            if (cell.err) { txt = cell.err; cls += ' err'; }
            else if (cell.val !== undefined && cell.val !== null) {
              txt = typeof cell.val === 'number' ? UI.fmtNum(cell.val) : String(cell.val);
              if (typeof cell.val === 'number') cls += ' num';
            }
            if (cell.bold) el.style.fontWeight = '700'; else el.style.fontWeight = '';
            if (cell.align) el.style.justifyContent = cell.align; else el.style.justifyContent = '';
          } else { el.style.fontWeight = ''; el.style.justifyContent = ''; }
          el.textContent = txt;
          el.className = cls;
          const inSel = inRange(a);
          if (inSel) el.classList.add('inrange');
          if (a === addr(st.sel.c, st.sel.r)) el.classList.add('sel');
        }
        const cur = st.cells[addr(st.sel.c, st.sel.r)];
        formula.value = cur ? (cur.raw === undefined ? '' : cur.raw) : '';
        const r = rangeOf();
        status.textContent = '';
        status.appendChild(h('span', { text: '单元格 ' + addr(st.sel.c, st.sel.r) }));
        status.appendChild(h('span', { text: '区域 ' + addr(r.c0, r.r0) + ':' + addr(r.c1, r.r1) }));
        status.appendChild(h('span', { text: '版本 ' + st.version }));
        if (st.dirty) status.appendChild(h('span', { class: 'tag warn', text: '未保存' }));
        else status.appendChild(h('span', { class: 'tag ok', text: '已保存' }));
        if (cur && cur.err) status.appendChild(h('span', { class: 'tag err', text: '公式错误 ' + cur.err }));
        nameEl.textContent = (st.path || '未命名') + (st.dirty ? ' *' : '');
        wm.setTitle(win.id, '电子表格 · ' + (st.path || '未命名') + (st.dirty ? '（未保存）' : ''));
      }
      function inRange(a) {
        const p = parseAddr(a);
        const r = rangeOf();
        return p && p.c >= r.c0 && p.c <= r.c1 && p.r >= r.r0 && p.r <= r.r1;
      }
      function rangeOf() {
        return { c0: Math.min(st.sel.c, st.sel.c2), c1: Math.max(st.sel.c, st.sel.c2), r0: Math.min(st.sel.r, st.sel.r2), r1: Math.max(st.sel.r, st.sel.r2) };
      }

      // ---- 编辑 ----
      function snapshot() { return JSON.stringify(st.cells); }
      function pushUndo() { st.undo.push(snapshot()); if (st.undo.length > 60) st.undo.shift(); st.redo = []; }
      function commit() {
        recalc();
        st.version++;
        st.dirty = true;
        render();
        DataService.publishDoc(Sheets.get(docId));
      }
      function setCell(a, raw) {
        if (raw === '' || raw === null || raw === undefined) delete st.cells[a];
        else st.cells[a] = Object.assign(st.cells[a] || {}, { raw: String(raw) });
      }
      function beginEdit(a, initial) {
        if (st.edit) endEdit(true);
        const p = parseAddr(a);
        const el = cellEls[a];
        const rect = el.getBoundingClientRect();
        const gr = grid.getBoundingClientRect();
        const inp = h('input', { class: 'sheet-input', value: initial !== undefined ? initial : (st.cells[a] ? st.cells[a].raw : ''), 'data-testid': 'sheet-input' });
        inp.style.left = (rect.left - gr.left + grid.scrollLeft) + 'px';
        inp.style.top = (rect.top - gr.top + grid.scrollTop) + 'px';
        inp.style.width = Math.max(80, rect.width) + 'px';
        inp.style.height = rect.height + 'px';
        grid.appendChild(inp);
        st.edit = { a, inp };
        inp.focus();
        if (initial !== undefined) inp.setSelectionRange(inp.value.length, inp.value.length); else inp.select();
        inp.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Enter') { endEdit(true); moveSel(0, 1); }
          else if (e.key === 'Escape') { endEdit(false); }
          else if (e.key === 'Tab') { endEdit(true); moveSel(1, 0); e.preventDefault(); }
        });
        inp.addEventListener('blur', () => endEdit(true));
      }
      function endEdit(save2) {
        if (!st.edit) return;
        const { a, inp } = st.edit;
        st.edit = null;
        const val = inp.value;
        if (inp.parentNode) inp.parentNode.removeChild(inp);
        if (save2) {
          const before = st.cells[a] ? st.cells[a].raw : '';
          if (before !== val) { pushUndo(); setCell(a, val); commit(); }
        }
        render();
      }
      function moveSel(dc, dr, extend) {
        let c = extend ? st.sel.c2 : st.sel.c, r = extend ? st.sel.r2 : st.sel.r;
        if (!extend) { c = st.sel.c + dc; r = st.sel.r + dr; }
        c = Math.max(0, Math.min(COLS - 1, c)); r = Math.max(0, Math.min(ROWS - 1, r));
        if (extend) { st.sel.c2 = c; st.sel.r2 = r; }
        else { st.sel.c = c; st.sel.r = r; st.sel.c2 = c; st.sel.r2 = r; }
        render();
        const el = cellEls[addr(st.sel.c, st.sel.r)];
        if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }

      // ---- 鼠标与键盘 ----
      let dragging = false;
      table.addEventListener('mousedown', (e) => {
        const el = e.target.closest('.sheet-cell');
        if (!el) return;
        e.preventDefault();
        const a = el.getAttribute('data-cell-address');
        const p = parseAddr(a);
        if (st.edit) endEdit(true);
        if (e.shiftKey) { st.sel.c2 = p.c; st.sel.r2 = p.r; }
        else { st.sel.c = p.c; st.sel.r = p.r; st.sel.c2 = p.c; st.sel.r2 = p.r; dragging = true; }
        render();
      });
      table.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const el = e.target.closest('.sheet-cell');
        if (!el) return;
        const p = parseAddr(el.getAttribute('data-cell-address'));
        if (p.c !== st.sel.c2 || p.r !== st.sel.r2) { st.sel.c2 = p.c; st.sel.r2 = p.r; render(); }
      });
      window.addEventListener('mouseup', () => { dragging = false; });
      table.addEventListener('dblclick', (e) => {
        const el = e.target.closest('.sheet-cell');
        if (el) beginEdit(el.getAttribute('data-cell-address'));
      });
      formula.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { const a = addr(st.sel.c, st.sel.r); pushUndo(); setCell(a, formula.value); commit(); moveSel(0, 1); }
      });
      formula.addEventListener('mousedown', (e) => e.stopPropagation());
      body.addEventListener('keydown', (e) => {
        if (st.edit) return;
        if (e.target === formula) return;
        const k2 = e.key;
        if (k2 === 'ArrowUp') { moveSel(0, -1, e.shiftKey); e.preventDefault(); }
        else if (k2 === 'ArrowDown') { moveSel(0, 1, e.shiftKey); e.preventDefault(); }
        else if (k2 === 'ArrowLeft') { moveSel(-1, 0, e.shiftKey); e.preventDefault(); }
        else if (k2 === 'ArrowRight') { moveSel(1, 0, e.shiftKey); e.preventDefault(); }
        else if (k2 === 'Tab') { moveSel(1, 0); e.preventDefault(); }
        else if (k2 === 'Enter') { beginEdit(addr(st.sel.c, st.sel.r)); e.preventDefault(); }
        else if (k2 === 'Delete' || k2 === 'Backspace') { clearSel(); e.preventDefault(); }
        else if ((e.ctrlKey || e.metaKey) && (k2 === 'c' || k2 === 'C')) { copySel(); e.preventDefault(); }
        else if ((e.ctrlKey || e.metaKey) && (k2 === 'v' || k2 === 'V')) { pasteSel(); e.preventDefault(); }
        else if ((e.ctrlKey || e.metaKey) && (k2 === 'z' || k2 === 'Z')) { undo(); e.preventDefault(); }
        else if ((e.ctrlKey || e.metaKey) && (k2 === 'y' || k2 === 'Y')) { redo(); e.preventDefault(); }
        else if ((e.ctrlKey || e.metaKey) && (k2 === 's' || k2 === 'S')) { save(); e.preventDefault(); }
        else if (k2.length === 1 && !e.ctrlKey && !e.metaKey) { beginEdit(addr(st.sel.c, st.sel.r), k2); e.preventDefault(); }
      });
      body.tabIndex = 0;
      setTimeout(() => body.focus(), 40);

      function clearSel() {
        const r = rangeOf();
        pushUndo();
        for (let rr = r.r0; rr <= r.r1; rr++) for (let cc = r.c0; cc <= r.c1; cc++) delete st.cells[addr(cc, rr)];
        commit();
      }
      function toggleBold() {
        const a = addr(st.sel.c, st.sel.r);
        pushUndo();
        const cur = st.cells[a] || { raw: '' };
        st.cells[a] = Object.assign({}, cur, { bold: !cur.bold });
        commit();
      }
      function copySel() {
        const r = rangeOf();
        const lines = [];
        for (let rr = r.r0; rr <= r.r1; rr++) {
          const row = [];
          for (let cc = r.c0; cc <= r.c1; cc++) {
            const cell = st.cells[addr(cc, rr)];
            row.push(cell ? (cell.err ? cell.err : (cell.val === undefined ? '' : String(cell.val))) : '');
          }
          lines.push(row.join('\t'));
        }
        const text = lines.join('\n');
        st.clip = { c0: r.c0, r0: r.r0, text };
        if (root.hostAPI && root.hostAPI.clipboardWrite) root.hostAPI.clipboardWrite(text);
        if (root.ClipboardHistory) root.ClipboardHistory.push({ text, kind: '表格选区 ' + addr(r.c0, r.r0) + ':' + addr(r.c1, r.r1) });
        wm.notify('已复制', '选区 ' + addr(r.c0, r.r0) + ':' + addr(r.c1, r.r1));
      }
      function pasteSel() {
        let text = st.clip ? st.clip.text : '';
        if (root.hostAPI && root.hostAPI.clipboardRead) { const t = root.hostAPI.clipboardRead(); if (t) text = t; }
        if (!text) return;
        const rows = String(text).split('\n');
        pushUndo();
        for (let i = 0; i < rows.length; i++) {
          const cols = rows[i].split('\t');
          for (let j = 0; j < cols.length; j++) {
            const c = st.sel.c + j, r = st.sel.r + i;
            if (c >= COLS || r >= ROWS) continue;
            setCell(addr(c, r), cols[j]);
          }
        }
        commit();
      }
      function undo() {
        if (!st.undo.length) return;
        st.redo.push(snapshot());
        st.cells = JSON.parse(st.undo.pop());
        commit();
      }
      function redo() {
        if (!st.redo.length) return;
        st.undo.push(snapshot());
        st.cells = JSON.parse(st.redo.pop());
        commit();
      }

      // ---- 文件 ----
      function serialize() {
        return JSON.stringify({ v: 1, cols: COLS, rows: ROWS, cells: st.cells });
      }
      function load(text) {
        try {
          const j = JSON.parse(text);
          st.cells = j.cells || {};
        } catch (e) { st.cells = {}; }
        st.undo = []; st.redo = []; st.dirty = false;
        recalc(); st.version++; render();
        DataService.publishDoc(Sheets.get(docId));
      }
      function save() {
        if (!st.path) {
          UI.dialog({ title: '保存工作簿', text: '保存到根系统文件系统的路径：', input: '/Documents/工作簿.sheet', buttons: [{ label: '取消', value: 'cancel' }, { label: '保存', value: 'ok', primary: true }] })
            .then((r) => { if (r && r.value === 'ok' && r.text) { st.path = r.text; doSave(); } });
          return;
        }
        doSave();
      }
      function doSave() {
        const ok = k.write(st.path, serialize());
        if (!ok) { wm.notify('保存失败', '存储配额不足'); return; }
        st.dirty = false;
        render();
        wm.notify('已保存', st.path);
      }
      function confirmDiscard(next) {
        if (!st.dirty) { next(); return; }
        UI.dialog({
          title: '未保存的修改', text: '当前工作簿有未保存的修改。',
          buttons: [{ label: '取消', value: 'cancel' }, { label: '放弃修改', value: 'discard', danger: true }, { label: '保存', value: 'save', primary: true }]
        }).then((v) => {
          if (v === 'save') { save(); setTimeout(next, 60); }
          else if (v === 'discard') next();
        });
      }
      function openOther() {
        UI.dialog({
          title: '打开工作簿', text: '输入根系统文件系统中的路径：', input: '/Demo/sample.sheet',
          buttons: [{ label: '取消', value: 'cancel' }, { label: '打开', value: 'ok', primary: true }]
        }).then((r) => {
          if (!r || r.value !== 'ok') return;
          const text = k.read(r.text);
          if (text === null) { wm.notify('打开失败', '找不到 ' + r.text); return; }
          confirmDiscard(() => { st.path = r.text; load(text); });
        });
      }
      function newBook() {
        confirmDiscard(() => { st.path = null; st.cells = {}; st.undo = []; st.redo = []; st.dirty = false; recalc(); st.version++; render(); });
      }

      // ---- 发布给图表 ----
      function publishTo(sub) {
        const p0 = parseAddr(String(sub.range).split(':')[0]);
        const p1 = parseAddr(String(sub.range).split(':')[1] || String(sub.range).split(':')[0]);
        if (!p0 || !p1) return;
        const rows = [];
        for (let r = Math.min(p0.r, p1.r); r <= Math.max(p0.r, p1.r); r++) {
          const row = [];
          for (let c = Math.min(p0.c, p1.c); c <= Math.max(p0.c, p1.c); c++) {
            const cell = st.cells[addr(c, r)];
            row.push(cell ? (cell.err ? cell.err : (cell.val === undefined ? '' : cell.val)) : '');
          }
          rows.push(row);
        }
        DataService.send(sub, { version: st.version, rows, title: st.path || '未命名', cols: Math.abs(p1.c - p0.c) + 1 });
      }

      native.onMessage = (msg) => {
        const d = msg.data;
        if (d && d.get && d.get('kind') === 'sub_req') { DataService.subscribe(wm, msg.from, { app: d.get('app'), docId: st.docId, range: d.get('range'), label: d.get('label'), series: d.get('series') }); }
        if (d && d.get && d.get('kind') === 'sub_off') DataService.unsubscribe(d.get('sub'));
      };

      win.onClose = () => {
        // 关闭源工作簿时明确提示数据源已关闭，并释放相应订阅
        if (root.DataService) {
          root.DataService.subs.forEach((sub) => {
            if (sub.docId === docId) {
              wm.sendBus(sub.sys, { kind: 'sub_closed', docId: docId, app: sub.app });
              root.DataService.unsubscribe(sub.id);
            }
          });
        }
        Sheets.delete(docId);
        if (st.dirty) {
          UI.dialog({
            title: '关闭电子表格', text: '有未保存的修改。',
            buttons: [{ label: '取消', value: 'cancel' }, { label: '放弃', value: 'discard', danger: true }, { label: '保存', value: 'save', primary: true }]
          }).then((v) => { if (v === 'save') { doSave(); wm.close(win.id, true); } else if (v === 'discard') wm.close(win.id, true); });
          return false;
        }
        Sheets.delete(docId);
        return true;
      };

      if (opts.path) {
        const text = k.read(opts.path);
        if (text !== null) { st.path = opts.path; load(text); }
        else { st.path = opts.path; recalc(); render(); }
      } else { recalc(); render(); }
      return win;
    }
  }

  root.SpreadsheetApp = SpreadsheetApp;
  root.SheetUtil = { colName, colIndex, addr, parseAddr, COLS, ROWS };
})(typeof window !== 'undefined' ? window : globalThis);
