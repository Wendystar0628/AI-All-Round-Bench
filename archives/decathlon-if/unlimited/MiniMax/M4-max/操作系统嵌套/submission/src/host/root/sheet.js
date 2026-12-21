/* 根系统电子表格：单工作表、公式与依赖重算、撤销重做、复制粘贴、存取工作簿、实时数据连接（发布端） */
(function () {
  'use strict';
  var NOS = window.NOS;
  var Shell = NOS.Shell;
  var Root = NOS.Root;
  var el = Shell.el;
  var btn = NOS.uiBtn;

  var COLS = 26, ROWS = 40;
  var pid = 0;
  var wins = [];          // 打开的表格窗口
  var clip = null;        // 内部剪贴板 { cells: {addr: cell}, c0, r0, w, h }

  // -------------------------------------------------------------------
  // 地址与工具
  // -------------------------------------------------------------------
  function colName(i) { return String.fromCharCode(65 + i); }
  function addr(c, r) { return colName(c) + (r + 1); }
  function parseAddr(a) {
    a = String(a).toUpperCase();
    var m = /^([A-Z]+)([0-9]+)$/.exec(a);
    if (!m) return null;
    var c = 0;
    for (var i = 0; i < m[1].length; i++) c = c * 26 + (m[1].charCodeAt(i) - 64);
    return { c: c - 1, r: parseInt(m[2], 10) - 1 };
  }
  function inGrid(c, r) { return c >= 0 && c < COLS && r >= 0 && r < ROWS; }
  function fmtNum(v) {
    if (typeof v !== 'number') return String(v);
    if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
    return String(Math.round(v * 1e6) / 1e6);
  }

  // -------------------------------------------------------------------
  // 文档
  // -------------------------------------------------------------------
  function newDoc(path) {
    return {
      format: 'sheet-1', path: path || '', title: path ? path.slice(path.lastIndexOf('/') + 1) : '未命名',
      cells: {}, colW: {}, dirty: false, version: 0, vals: {},
      sel: { c: 0, r: 0, c2: 0, r2: 0 }, undo: [], redo: [], subs: 0
    };
  }

  function serialize(doc) {
    return JSON.stringify({ format: 'sheet-1', title: doc.title, cells: doc.cells, colW: doc.colW });
  }

  function loadText(doc, text) {
    var o = null;
    try { o = JSON.parse(text); } catch (e) { return false; }
    if (!o || o.format !== 'sheet-1' || !o.cells) return false;
    doc.cells = o.cells || {};
    doc.colW = o.colW || {};
    doc.dirty = false;
    doc.undo = []; doc.redo = [];
    return true;
  }

  // -------------------------------------------------------------------
  // 公式：四则运算、括号、单元格与区域引用、SUM 等函数
  // -------------------------------------------------------------------
  function err(code) { var e = new Error(code); e.code = code; return e; }

  function lex(src) {
    var out = [], i = 0;
    while (i < src.length) {
      var c = src.charAt(i);
      if (c === ' ' || c === '\t') { i++; continue; }
      if (c === '"') {
        var j = i + 1, s = '';
        while (j < src.length && src.charAt(j) !== '"') { s += src.charAt(j); j++; }
        out.push(['s', s]); i = j + 1; continue;
      }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src.charAt(i + 1)))) {
        var k = i;
        while (k < src.length && /[0-9.]/.test(src.charAt(k))) k++;
        out.push(['n', parseFloat(src.slice(i, k))]); i = k; continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        var m = i;
        while (m < src.length && /[A-Za-z0-9_.]/.test(src.charAt(m))) m++;
        var w = src.slice(i, m);
        if (src.charAt(m) === '(') { out.push(['f', w.toUpperCase()]); i = m; continue; }
        if (/^[A-Za-z]+[0-9]+$/.test(w)) {
          var p = parseAddr(w);
          if (!p || !inGrid(p.c, p.r)) throw err('#REF!');
          out.push(['c', w.toUpperCase()]); i = m; continue;
        }
        if (w.toUpperCase() === 'TRUE' || w.toUpperCase() === 'FALSE') { out.push(['b', w.toUpperCase() === 'TRUE']); i = m; continue; }
        throw err('#NAME?');
      }
      if ('+-*/^(),:'.indexOf(c) >= 0) { out.push(['o', c]); i++; continue; }
      if (c === '=' || c === '<' || c === '>') {
        var two = src.substr(i, 2);
        if (two === '<=' || two === '>=' || two === '<>') { out.push(['o', two]); i += 2; continue; }
        out.push(['o', c]); i++; continue;
      }
      throw err('#VALUE!');
    }
    return out;
  }

  function num(v) {
    if (v.t === 'n') return v.v;
    if (v.t === 'b') return v.v ? 1 : 0;
    if (v.t === 's') { if (v.v === '') return 0; var n = Number(v.v); if (isNaN(n)) throw err('#VALUE!'); return n; }
    if (v.t === 'e') throw err(v.v);
    return 0;
  }

  function evalFormula(src, get) {
    var t = lex(src), pos = 0;
    function peek() { return t[pos]; }
    function take() { return t[pos++]; }
    function expect(o) { var x = take(); if (!x || x[0] !== 'o' || x[1] !== o) throw err('#VALUE!'); }

    function range() {
      var a = take();
      if (!a || a[0] !== 'c') throw err('#VALUE!');
      var first = a[1];
      if (peek() && peek()[0] === 'o' && peek()[1] === ':') {
        take();
        var b = take();
        if (!b || b[0] !== 'c') throw err('#REF!');
        return { range: [first, b[1]] };
      }
      return { cell: first };
    }

    function primary() {
      var x = take();
      if (!x) throw err('#VALUE!');
      if (x[0] === 'n') return { t: 'n', v: x[1] };
      if (x[0] === 's') return { t: 's', v: x[1] };
      if (x[0] === 'b') return { t: 'b', v: x[1] };
      if (x[0] === 'c') return get(x[1]);
      if (x[0] === 'o' && x[1] === '(') {
        var v = expr();
        expect(')');
        return v;
      }
      if (x[0] === 'f') {
        expect('(');
        var args = [];
        if (!(peek() && peek()[0] === 'o' && peek()[1] === ')')) {
          for (;;) {
            var p = peek();
            if (p && p[0] === 'c') {
              var r = range();
              if (r.range) {
                var pa = parseAddr(r.range[0]), pb = parseAddr(r.range[1]);
                var c0 = Math.min(pa.c, pb.c), c1 = Math.max(pa.c, pb.c), r0 = Math.min(pa.r, pb.r), r1 = Math.max(pa.r, pb.r);
                for (var rr = r0; rr <= r1; rr++) for (var cc = c0; cc <= c1; cc++) args.push(get(addr(cc, rr)));
              } else args.push(get(r.cell));
            } else args.push(expr());
            var nx = peek();
            if (nx && nx[0] === 'o' && nx[1] === ',') { take(); continue; }
            break;
          }
        }
        expect(')');
        return callFn(x[1], args);
      }
      throw err('#VALUE!');
    }

    function power() {
      var base = primary();
      if (peek() && peek()[0] === 'o' && peek()[1] === '^') { take(); var e = power(); return { t: 'n', v: Math.pow(num(base), num(e)) }; }
      return base;
    }
    function unary() {
      var x = peek();
      if (x && x[0] === 'o' && (x[1] === '-' || x[1] === '+')) {
        take();
        var v = num(unary());
        return { t: 'n', v: x[1] === '-' ? -v : v };
      }
      return power();
    }
    function term() {
      var v = unary();
      for (;;) {
        var x = peek();
        if (!x || x[0] !== 'o' || (x[1] !== '*' && x[1] !== '/')) return v;
        take();
        var r = num(unary());
        var l = num(v);
        if (x[1] === '*') v = { t: 'n', v: l * r };
        else { if (r === 0) throw err('#DIV/0!'); v = { t: 'n', v: l / r }; }
      }
    }
    function expr() {
      var v = term();
      for (;;) {
        var x = peek();
        if (!x || x[0] !== 'o' || (x[1] !== '+' && x[1] !== '-')) return v;
        take();
        var r = term();
        if (x[1] === '+') {
          if (v.t === 's' || r.t === 's') v = { t: 's', v: (v.t === 's' ? v.v : fmtNum(num(v))) + (r.t === 's' ? r.v : fmtNum(num(r))) };
          else v = { t: 'n', v: num(v) + num(r) };
        } else v = { t: 'n', v: num(v) - num(r) };
      }
    }

    var res = expr();
    if (pos < t.length) throw err('#VALUE!');
    return res;
  }

  function callFn(name, args) {
    var nums = [], i;
    for (i = 0; i < args.length; i++) {
      var a = args[i];
      if (a.t === 'e') throw err(a.v);
      if (a.t === 'n') nums.push(a.v);
      else if (a.t === 'b') nums.push(a.v ? 1 : 0);
    }
    switch (name) {
      case 'SUM': { var s = 0; for (i = 0; i < nums.length; i++) s += nums[i]; return { t: 'n', v: s }; }
      case 'AVG': case 'AVERAGE': {
        if (!nums.length) throw err('#DIV/0!');
        var s2 = 0; for (i = 0; i < nums.length; i++) s2 += nums[i];
        return { t: 'n', v: s2 / nums.length };
      }
      case 'MIN': { if (!nums.length) return { t: 'n', v: 0 }; var m = nums[0]; for (i = 1; i < nums.length; i++) if (nums[i] < m) m = nums[i]; return { t: 'n', v: m }; }
      case 'MAX': { if (!nums.length) return { t: 'n', v: 0 }; var M = nums[0]; for (i = 1; i < nums.length; i++) if (nums[i] > M) M = nums[i]; return { t: 'n', v: M }; }
      case 'COUNT': return { t: 'n', v: nums.length };
      case 'ABS': return { t: 'n', v: Math.abs(num(args[0])) };
      case 'ROUND': { var d = args.length > 1 ? num(args[1]) : 0; var k = Math.pow(10, d); return { t: 'n', v: Math.round(num(args[0]) * k) / k }; }
      case 'IF': return truthy(args[0]) ? args[1] : (args[2] || { t: 'b', v: false });
      case 'LEN': return { t: 'n', v: String(args[0].t === 's' ? args[0].v : fmtNum(num(args[0]))).length };
      default: throw err('#NAME?');
    }
  }
  function truthy(v) {
    if (v.t === 'b') return v.v;
    if (v.t === 'n') return v.v !== 0;
    if (v.t === 's') return v.v !== '';
    return false;
  }

  // 按依赖关系重算：深度优先， visiting 状态用于检出循环依赖
  function compute(doc) {
    var vals = {}, state = {};
    function get(a) {
      if (state[a] === 2) return vals[a];
      if (state[a] === 1) return { t: 'e', v: '#CYCLE!' };
      state[a] = 1;
      var cell = doc.cells[a];
      var res;
      if (!cell || cell.v === undefined || cell.v === null || cell.v === '') res = { t: 'b', v: '' };
      else if (String(cell.v).charAt(0) === '=') {
        try { res = evalFormula(String(cell.v).substring(1), get); }
        catch (e) { res = { t: 'e', v: e.code || '#ERROR!' }; }
      } else {
        var raw = String(cell.v), n = Number(raw);
        res = (raw.trim() !== '' && !isNaN(n)) ? { t: 'n', v: n } : { t: 's', v: raw };
      }
      state[a] = 2;
      vals[a] = res;
      return res;
    }
    for (var a in doc.cells) get(a);
    doc.vals = vals;
  }

  function cellText(doc, a) {
    var v = doc.vals[a];
    if (!v) return '';
    if (v.t === 'e') return v.v;
    if (v.t === 'n') return fmtNum(v.v);
    if (v.t === 'b') return v.v ? 'TRUE' : (v.v === '' ? '' : 'FALSE');
    return v.v;
  }

  function usedRange(doc) {
    var c1 = -1, r1 = -1;
    for (var a in doc.cells) {
      var p = parseAddr(a);
      if (!p) continue;
      if (p.c > c1) c1 = p.c;
      if (p.r > r1) r1 = p.r;
    }
    if (c1 < 0) return 'A1:A1';
    return 'A1:' + addr(c1, r1);
  }

  // -------------------------------------------------------------------
  // 数据连接（发布端）
  // -------------------------------------------------------------------
  function publishDoc(doc) {
    if (!pid || !doc.path) return;
    var cells = {};
    for (var a in doc.vals) {
      var v = doc.vals[a];
      cells[a] = v.t === 'e' ? null : (v.t === 'n' ? v.v : (v.t === 'b' ? (v.v ? 1 : 0) : v.v));
    }
    doc.version++;
    try { Root.call(pid, 'publish', [doc.path, usedRange(doc), doc.version, cells]); } catch (e) { }
    updateStatus();
  }

  function findDoc(docId) {
    for (var i = 0; i < wins.length; i++) if (wins[i].doc.path === docId) return wins[i].doc;
    return null;
  }

  function installService() {
    if (!pid) return;
    try { Root.call(pid, 'service', ['sheet', pid]); } catch (e) { }
    var h = NOS.RootApps.handlers;
    h.spreadsheet = function (msg, from) {
      if (msg.type === 'dataRequest') {
        var d = findDoc(msg.docId);
        if (d) { d.subs++; publishDoc(d); }
        else {
          try { Root.call(pid, 'xsend', [msg.srcSys, msg.srcPid, { type: 'sourceClosed', subId: msg.subId, docId: msg.docId, title: msg.docId }]); } catch (e) { }
        }
      } else if (msg.type === 'dataSources') {
        var docs = wins.map(function (w) { return { docId: w.doc.path, title: w.doc.title, usedRange: usedRange(w.doc), version: w.doc.version }; });
        try { Root.call(pid, 'xsend', [msg.srcSys, msg.srcPid, { type: 'dataSourcesReply', docs: docs }]); } catch (e) { }
      } else if (msg.type === 'dataUnsub') {
        var d2 = findDoc(msg.docId);
        if (d2 && d2.subs > 0) d2.subs--;
        updateStatus();
      }
    };
  }

  function closeSource(doc) {
    if (!pid || !doc.path) return;
    try { Root.call(pid, 'xsend', [Root.sys.id, 0, { type: 'sourceClosing', docId: doc.path, title: doc.title }]); } catch (e) { }
  }

  // -------------------------------------------------------------------
  // 样式
  // -------------------------------------------------------------------
  var styleInjected = false;
  function injectStyle() {
    if (styleInjected) return;
    styleInjected = true;
    var st = document.createElement('style');
    st.textContent = [
      '.sheet-wrap{position:relative;flex:1;overflow:auto;background:#f7f8fc;}',
      '.sheet-tab{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0;font-size:13px;color:#1c2540;}',
      '.sheet-tab th{position:sticky;top:0;background:#e9edf7;color:#5a6785;font-weight:600;height:24px;min-width:88px;border:1px solid #d5dbea;z-index:2;user-select:none;}',
      '.sheet-tab td.rh{position:sticky;left:0;background:#e9edf7;color:#5a6785;text-align:center;width:38px;min-width:38px;border:1px solid #d5dbea;z-index:1;user-select:none;}',
      '.sheet-tab td.sc{height:24px;border:1px solid #e1e6f2;background:#fff;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px;cursor:cell;}',
      '.sheet-tab td.sc.sel{outline:2px solid #4c6fff;outline-offset:-2px;}',
      '.sheet-tab td.sc.rng{background:#dfe7ff;}',
      '.sheet-tab td.sc.err{color:#c0392b;font-weight:600;}',
      '.sheet-tab td.sc.num{text-align:right;}',
      '.sheet-tab td.sc.hd{background:#eef2fb;font-weight:600;}',
      '.sheet-edit{position:absolute;z-index:5;height:26px;border:2px solid #4c6fff;outline:none;font-size:13px;padding:0 4px;box-sizing:border-box;}',
      '.sheet-fbar{display:flex;gap:6px;align-items:center;padding:6px 8px;background:#f1f3fa;border-bottom:1px solid #dde3f0;}',
      '.sheet-name{width:64px;height:26px;text-align:center;}',
      '.sheet-formula{flex:1;height:26px;}',
      '.sheet-status{display:flex;gap:14px;align-items:center;}'
    ].join('\n');
    document.head.appendChild(st);
  }

  // -------------------------------------------------------------------
  // 窗口
  // -------------------------------------------------------------------
  var SAMPLE = {
    A1: { v: '项目', b: 1 }, B1: { v: '数量', b: 1 }, C1: { v: '单价', b: 1 }, D1: { v: '小计', b: 1 },
    A2: { v: '项目 A' }, B2: { v: '24' }, C2: { v: '6' }, D2: { v: '=B2*C2' },
    A3: { v: '项目 B' }, B3: { v: '12' }, C3: { v: '8' }, D3: { v: '=B3*C3' },
    A4: { v: '项目 C' }, B4: { v: '18' }, C4: { v: '4' }, D4: { v: '=B4*C4' }
  };

  function build(win, body, opts) {
    injectStyle();
    pid = Root.register('spreadsheet', '电子表格');
    installService();
    var doc = newDoc('');
    if (opts && opts.file) {
      var r = Root.call(pid, 'read', [opts.file]);
      if (r && r.ok && loadText(doc, r.data)) doc.path = opts.file;
      else doc.cells = JSON.parse(JSON.stringify(SAMPLE));
    } else {
      doc.cells = JSON.parse(JSON.stringify(SAMPLE));
    }
    doc.title = doc.path ? doc.path.slice(doc.path.lastIndexOf('/') + 1) : '未命名';
    compute(doc);

    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    var bar = el('div', 'toolbar');
    var bNew = btn('新建', 'sheet-new');
    var bOpen = btn('打开', 'sheet-open');
    var bSave = btn('保存', 'sheet-save');
    var bSaveAs = btn('另存为', 'sheet-save-as');
    var bUndo = btn('撤销', 'sheet-undo');
    var bRedo = btn('重做', 'sheet-redo');
    var bCopy = btn('复制', 'sheet-copy');
    var bPaste = btn('粘贴', 'sheet-paste');
    var bBold = btn('加粗', 'sheet-bold');
    var bSum = btn('求和', 'sheet-sum');
    var bConn = btn('数据连接', 'sheet-connections');
    [bNew, bOpen, bSave, bSaveAs, bUndo, bRedo, bCopy, bPaste, bBold, bSum, bConn].forEach(function (b) { bar.appendChild(b); });

    var fbar = el('div', 'sheet-fbar');
    var nameBox = el('input', 'ipt sheet-name');
    nameBox.setAttribute('data-testid', 'sheet-name');
    nameBox.readOnly = true;
    var fx = el('span', 'muted', 'fx');
    var formula = el('input', 'ipt sheet-formula');
    formula.setAttribute('data-testid', 'sheet-formula');
    formula.placeholder = '输入内容或公式，例如 =SUM(D2:D4)';
    fbar.appendChild(nameBox); fbar.appendChild(fx); fbar.appendChild(formula);

    var wrap = el('div', 'sheet-wrap');
    wrap.setAttribute('data-testid', 'spreadsheet');
    var tab = el('table', 'sheet-tab');
    var head = el('tr', '');
    head.appendChild(el('th', '', ''));
    for (var c = 0; c < COLS; c++) {
      var th = el('th', '', colName(c));
      th.setAttribute('data-testid', 'sheet-col');
      th.setAttribute('data-col', colName(c));
      head.appendChild(th);
    }
    tab.appendChild(head);
    var cellEls = {};
    for (var r2 = 0; r2 < ROWS; r2++) {
      var tr = el('tr', '');
      var rh = el('td', 'rh', String(r2 + 1));
      rh.setAttribute('data-testid', 'sheet-row');
      tr.appendChild(rh);
      for (var c2 = 0; c2 < COLS; c2++) {
        var a = addr(c2, r2);
        var td = el('td', 'sc');
        td.setAttribute('data-testid', 'sheet-cell');
        td.setAttribute('data-cell', a);
        cellEls[a] = td;
        tr.appendChild(td);
      }
      tab.appendChild(tr);
    }
    wrap.appendChild(tab);
    var editor = el('input', 'sheet-edit');
    editor.setAttribute('data-testid', 'sheet-editor');
    editor.style.display = 'none';
    wrap.appendChild(editor);

    var status = el('div', 'statusbar sheet-status');
    var stDoc = el('span', '', '');
    stDoc.setAttribute('data-testid', 'sheet-status');
    var stSel = el('span', 'muted', '');
    var stConn = el('span', 'muted', '');
    stConn.setAttribute('data-testid', 'sheet-connection-status');
    status.appendChild(stDoc); status.appendChild(stSel); status.appendChild(stConn);
    body.appendChild(bar); body.appendChild(fbar); body.appendChild(wrap); body.appendChild(status);

    var W = { win: win, doc: doc, body: body, cellEls: cellEls, editor: editor, formula: formula, nameBox: nameBox, editing: null, drag: null };
    wins.push(W);
    win.sheet = W;
    win.onClose = function () {
      var i = wins.indexOf(W);
      if (i >= 0) wins.splice(i, 1);
      closeSource(doc);
    };
    win.confirmClose = {
      title: '关闭工作簿', text: '“' + doc.title + '”有未保存的修改。',
      buttons: [{ label: '保存', testid: 'sheet-close-save', primary: true }, { label: '不保存', testid: 'sheet-close-discard' }, { label: '取消', testid: 'sheet-close-cancel' }],
      onPick: function (i, doClose) {
        if (i === 0) { save(function (ok) { if (ok) doClose(); }); }
        else if (i === 1) doClose();
      }
    };

    // ---------------- 绘制 ----------------
    function selRect() {
      var s = doc.sel;
      return { c0: Math.min(s.c, s.c2), c1: Math.max(s.c, s.c2), r0: Math.min(s.r, s.r2), r1: Math.max(s.r, s.r2) };
    }
    function render() {
      for (var a in cellEls) {
        var td = cellEls[a], cell = doc.cells[a];
        var txt = cellText(doc, a);
        if (td.textContent !== txt) td.textContent = txt;
        var cls = 'sc';
        var v = doc.vals[a];
        if (v && v.t === 'e') cls += ' err';
        else if (v && v.t === 'n') cls += ' num';
        if (cell && cell.b) cls += ' hd';
        var R = selRect();
        var p = parseAddr(a);
        if (p.c === doc.sel.c && p.r === doc.sel.r) cls += ' sel';
        else if (p.c >= R.c0 && p.c <= R.c1 && p.r >= R.r0 && p.r <= R.r1) cls += ' rng';
        if (td.className !== cls) td.className = cls;
        if (cell && cell.bg) td.style.background = cell.bg; else td.style.background = '';
        if (cell && cell.al) td.style.textAlign = cell.al; else td.style.textAlign = '';
        if (cell && cell.b) td.style.fontWeight = '600'; else td.style.fontWeight = '';
        var title = cell && cell.v && String(cell.v).charAt(0) === '=' ? (cell.v + ' = ' + txt) : txt;
        if (td.title !== title) td.title = title;
      }
      var a2 = addr(doc.sel.c, doc.sel.r);
      nameBox.value = a2;
      if (!W.editing) formula.value = (doc.cells[a2] && doc.cells[a2].v !== undefined) ? String(doc.cells[a2].v) : '';
      updateStatus();
      if (win.titleEl) win.titleEl.textContent = '电子表格 — ' + doc.title + (doc.dirty ? ' ●' : '');
    }
    function updateStatus() {
      var R = selRect();
      var sum = 0, n = 0;
      for (var r = R.r0; r <= R.r1; r++) for (var c = R.c0; c <= R.c1; c++) {
        var v = doc.vals[addr(c, r)];
        if (v && v.t === 'n') { sum += v.v; n++; }
      }
      var range = addr(R.c0, R.r0) + ':' + addr(R.c1, R.r1);
      stDoc.textContent = doc.path ? doc.path : '未保存';
      stSel.textContent = '选区 ' + range + (n ? ' · 求和 ' + fmtNum(sum) + ' · 平均 ' + fmtNum(sum / n) + ' · 计数 ' + n : '');
      stConn.textContent = doc.path ? ('数据连接：' + doc.subs + ' 个订阅 · 版本 ' + doc.version) : '数据连接：保存后可供子系统订阅';
    }

    // ---------------- 撤销 / 重做 ----------------
    function snapshot() { return JSON.stringify(doc.cells); }
    function pushUndo() {
      doc.undo.push(snapshot());
      if (doc.undo.length > 100) doc.undo.shift();
      doc.redo = [];
      doc.dirty = true;
    }
    function undo() {
      if (!doc.undo.length) return;
      doc.redo.push(snapshot());
      doc.cells = JSON.parse(doc.undo.pop());
      afterChange(false);
    }
    function redo() {
      if (!doc.redo.length) return;
      doc.undo.push(snapshot());
      doc.cells = JSON.parse(doc.redo.pop());
      afterChange(false);
    }
    function afterChange(pub) {
      compute(doc);
      render();
      if (pub !== false) publishDoc(doc);
    }

    // ---------------- 编辑 ----------------
    function setCell(a, v) {
      if (v === '' || v === null || v === undefined) { if (doc.cells[a]) delete doc.cells[a]; }
      else doc.cells[a] = { v: String(v) };
    }
    function startEdit(initial) {
      var a = addr(doc.sel.c, doc.sel.r);
      var td = cellEls[a];
      W.editing = a;
      editor.style.display = 'block';
      editor.style.left = (td.offsetLeft) + 'px';
      editor.style.top = (td.offsetTop) + 'px';
      editor.style.width = Math.max(88, td.offsetWidth) + 'px';
      editor.value = initial !== undefined ? initial : ((doc.cells[a] && doc.cells[a].v !== undefined) ? String(doc.cells[a].v) : '');
      formula.value = editor.value;
      editor.focus();
      if (initial === undefined) editor.select();
    }
    function commitEdit(move) {
      if (!W.editing) return;
      var a = W.editing, v = editor.value;
      W.editing = null;
      editor.style.display = 'none';
      var old = doc.cells[a] ? String(doc.cells[a].v) : '';
      if (old !== v) { pushUndo(); setCell(a, v); afterChange(); }
      else render();
      if (move === 'down') moveSel(0, 1, false);
      else if (move === 'right') moveSel(1, 0, false);
    }
    function cancelEdit() { W.editing = null; editor.style.display = 'none'; render(); }
    function moveSel(dc, dr, ext) {
      var s = doc.sel;
      if (ext) { s.c2 = Math.max(0, Math.min(COLS - 1, s.c2 + dc)); s.r2 = Math.max(0, Math.min(ROWS - 1, s.r2 + dr)); }
      else {
        s.c = Math.max(0, Math.min(COLS - 1, s.c + dc));
        s.r = Math.max(0, Math.min(ROWS - 1, s.r + dr));
        s.c2 = s.c; s.r2 = s.r;
      }
      var a = addr(ext ? s.c2 : s.c, ext ? s.r2 : s.r);
      var td = cellEls[a];
      if (td && td.scrollIntoView) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      render();
    }

    // ---------------- 复制 / 粘贴 ----------------
    function copySel(cut) {
      var R = selRect();
      var cells = {}, text = [];
      for (var r = R.r0; r <= R.r1; r++) {
        var line = [];
        for (var c = R.c0; c <= R.c1; c++) {
          var a = addr(c, r);
          if (doc.cells[a]) cells[a] = JSON.parse(JSON.stringify(doc.cells[a]));
          line.push(cellText(doc, a));
        }
        text.push(line.join('\t'));
      }
      clip = { cells: cells, c0: R.c0, r0: R.r0, text: text.join('\n') };
      if (cut) { pushUndo(); for (var r2 = R.r0; r2 <= R.r1; r2++) for (var c2 = R.c0; c2 <= R.c1; c2++) delete doc.cells[addr(c2, r2)]; afterChange(); }
      stSel.textContent = '已复制 ' + clip.text.replace(/\t/g, ' ').slice(0, 40);
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(clip.text); } catch (e) { }
      return clip.text;
    }
    function pasteText(text) {
      var rows = String(text).replace(/\r/g, '').split('\n');
      pushUndo();
      for (var r = 0; r < rows.length; r++) {
        var cols = rows[r].split('\t');
        for (var c = 0; c < cols.length; c++) {
          var cc = doc.sel.c + c, rr = doc.sel.r + r;
          if (inGrid(cc, rr)) setCell(addr(cc, rr), cols[c]);
        }
      }
      afterChange();
    }
    function pasteSel() {
      if (clip) {
        pushUndo();
        for (var a in clip.cells) {
          var p = parseAddr(a);
          var nc = doc.sel.c + (p.c - clip.c0), nr = doc.sel.r + (p.r - clip.r0);
          if (inGrid(nc, nr)) doc.cells[addr(nc, nr)] = JSON.parse(JSON.stringify(clip.cells[a]));
        }
        afterChange();
      }
    }

    // ---------------- 文件 ----------------
    function save(cb) {
      if (!doc.path) return saveAs(cb);
      var r = Root.call(pid, 'write', [doc.path, serialize(doc)]);
      if (r && r.ok) { doc.dirty = false; render(); if (cb) cb(true); }
      else { Shell.notify('保存失败：' + (r ? r.err : '未知错误'), 'error'); if (cb) cb(false); }
    }
    function saveAs(cb) {
      Shell.prompt('另存为', '保存到根系统文件系统的路径', doc.path || '/Documents/未命名.sheet', function (p) {
        if (!p) { if (cb) cb(false); return; }
        if (p.slice(-6) !== '.sheet') p += '.sheet';
        doc.path = p;
        doc.title = p.slice(p.lastIndexOf('/') + 1);
        save(cb);
      });
    }
    function openPath(p) {
      var r = Root.call(pid, 'read', [p]);
      if (!r || !r.ok) { Shell.notify('无法打开 ' + p, 'error'); return; }
      if (!loadText(doc, r.data)) { Shell.notify('不是工作簿文件：' + p, 'error'); return; }
      doc.path = p;
      doc.title = p.slice(p.lastIndexOf('/') + 1);
      doc.sel = { c: 0, r: 0, c2: 0, r2: 0 };
      afterChange();
      publishDoc(doc);
    }
    function guardDirty(next) {
      if (!doc.dirty) { next(); return; }
      Shell.choose('未保存的修改', '“' + doc.title + '”有未保存的修改。', [
        { label: '保存', testid: 'sheet-close-save', primary: true },
        { label: '不保存', testid: 'sheet-close-discard' },
        { label: '取消', testid: 'sheet-close-cancel' }
      ], function (i) { if (i === 0) save(function (ok) { if (ok) next(); }); else if (i === 1) next(); });
    }

    // ---------------- 事件 ----------------
    bNew.onclick = function () { guardDirty(function () { closeSource(doc); doc = W.doc = newDoc(''); doc.cells = {}; compute(doc); render(); }); };
    bOpen.onclick = function () {
      Shell.prompt('打开工作簿', '根系统文件系统中的路径', '/Demo/sample.sheet', function (p) { if (p) guardDirty(function () { openPath(p); }); });
    };
    bSave.onclick = function () { save(); };
    bSaveAs.onclick = function () { saveAs(); };
    bUndo.onclick = undo;
    bRedo.onclick = redo;
    bCopy.onclick = function () { copySel(false); };
    bPaste.onclick = pasteSel;
    bBold.onclick = function () {
      var R = selRect();
      pushUndo();
      var a0 = addr(doc.sel.c, doc.sel.r);
      var on = !(doc.cells[a0] && doc.cells[a0].b);
      for (var r = R.r0; r <= R.r1; r++) for (var c = R.c0; c <= R.c1; c++) {
        var a = addr(c, r);
        if (!doc.cells[a]) doc.cells[a] = { v: '' };
        if (on) doc.cells[a].b = 1; else delete doc.cells[a].b;
      }
      afterChange();
    };
    bSum.onclick = function () {
      var R = selRect();
      var target = addr(R.c0, Math.min(ROWS - 1, R.r1 + 1));
      var range = addr(R.c0, R.r0) + ':' + addr(R.c1, R.r1);
      pushUndo();
      setCell(target, '=SUM(' + range + ')');
      doc.sel = { c: R.c0, r: Math.min(ROWS - 1, R.r1 + 1), c2: R.c0, r2: Math.min(ROWS - 1, R.r1 + 1) };
      afterChange();
    };
    bConn.onclick = function () {
      Shell.notify('数据连接：' + (doc.path ? doc.path : '未保存') + ' · ' + doc.subs + ' 个订阅 · 版本 ' + doc.version + '。子系统“图表工作台”可订阅本工作簿的任意区域。', 'info');
    };

    tab.addEventListener('mousedown', function (e) {
      var td = e.target.closest ? e.target.closest('td.sc') : null;
      if (!td) return;
      var p = parseAddr(td.getAttribute('data-cell'));
      if (W.editing) commitEdit();
      if (e.shiftKey) { doc.sel.c2 = p.c; doc.sel.r2 = p.r; }
      else { doc.sel.c = doc.sel.c2 = p.c; doc.sel.r = doc.sel.r2 = p.r; }
      W.drag = true;
      render();
      wrap.focus();
      e.preventDefault();
    });
    tab.addEventListener('mouseover', function (e) {
      if (!W.drag) return;
      var td = e.target.closest ? e.target.closest('td.sc') : null;
      if (!td) return;
      var p = parseAddr(td.getAttribute('data-cell'));
      if (p.c === doc.sel.c2 && p.r === doc.sel.r2) return;
      doc.sel.c2 = p.c; doc.sel.r2 = p.r;
      render();
    });
    window.addEventListener('mouseup', function () { W.drag = null; });
    tab.addEventListener('dblclick', function (e) {
      var td = e.target.closest ? e.target.closest('td.sc') : null;
      if (!td) return;
      var p = parseAddr(td.getAttribute('data-cell'));
      doc.sel.c = doc.sel.c2 = p.c; doc.sel.r = doc.sel.r2 = p.r;
      startEdit();
    });

    editor.addEventListener('input', function () { formula.value = editor.value; });
    editor.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { commitEdit('down'); e.preventDefault(); }
      else if (e.key === 'Tab') { commitEdit('right'); e.preventDefault(); }
      else if (e.key === 'Escape') { cancelEdit(); e.preventDefault(); }
      e.stopPropagation();
    });
    formula.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        var a = addr(doc.sel.c, doc.sel.r);
        var old = doc.cells[a] ? String(doc.cells[a].v) : '';
        if (old !== formula.value) { pushUndo(); setCell(a, formula.value); afterChange(); } else render();
        moveSel(0, 1, false);
        wrap.focus();
        e.preventDefault();
      } else if (e.key === 'Escape') { render(); wrap.focus(); }
      e.stopPropagation();
    });

    wrap.tabIndex = 0;
    wrap.style.outline = 'none';
    wrap.addEventListener('keydown', function (e) {
      if (W.editing) return;
      var k = e.key;
      if (k === 'ArrowUp') moveSel(0, -1, e.shiftKey);
      else if (k === 'ArrowDown') moveSel(0, 1, e.shiftKey);
      else if (k === 'ArrowLeft') moveSel(-1, 0, e.shiftKey);
      else if (k === 'ArrowRight') moveSel(1, 0, e.shiftKey);
      else if (k === 'Tab') moveSel(e.shiftKey ? -1 : 1, 0, false);
      else if (k === 'Enter') moveSel(0, 1, false);
      else if (k === 'F2') startEdit();
      else if (k === 'Delete' || k === 'Backspace') {
        var R = selRect();
        pushUndo();
        for (var r = R.r0; r <= R.r1; r++) for (var c = R.c0; c <= R.c1; c++) delete doc.cells[addr(c, r)];
        afterChange();
      } else if ((e.ctrlKey || e.metaKey) && (k === 'c' || k === 'C')) copySel(false);
      else if ((e.ctrlKey || e.metaKey) && (k === 'x' || k === 'X')) copySel(true);
      else if ((e.ctrlKey || e.metaKey) && (k === 'v' || k === 'V')) pasteSel();
      else if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) undo();
      else if ((e.ctrlKey || e.metaKey) && (k === 'y' || k === 'Y')) redo();
      else if ((e.ctrlKey || e.metaKey) && (k === 'b' || k === 'B')) bBold.onclick();
      else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) startEdit(k);
      else return;
      e.preventDefault();
    });
    wrap.addEventListener('paste', function (e) {
      var t = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
      if (t) { pasteText(t); e.preventDefault(); }
    });

    render();
    if (doc.path) publishDoc(doc);
    setTimeout(function () { wrap.focus(); }, 30);
    return W;
  }

  function updateStatus() {
    for (var i = 0; i < wins.length; i++) if (wins[i].render) wins[i].render();
  }

  Shell.apps.spreadsheet = {
    title: '电子表格', icon: '📊', w: 900, h: 580,
    build: function (win, body, opts) {
      var W = build(win, body, opts);
      W.render = function () { };
    }
  };

  // 供自动化与数据连接查询
  NOS.Sheet = {
    docs: function () { return wins.map(function (w) { return { path: w.doc.path, title: w.doc.title, version: w.doc.version, subs: w.doc.subs, usedRange: usedRange(w.doc) }; }); },
    open: function (path) { Shell.launch('spreadsheet', { file: path }); },
    sample: '/Demo/sample.sheet'
  };
})();
