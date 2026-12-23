// 电子表格：选区、编辑、复制粘贴、撤销重做、公式、基本格式、工作簿读写与实时数据发布。
import { h, icon, button } from '../desktop/dom.js';
import { Sheet, SheetError, COLS, ROWS, colName, addr, parseAddr, shiftFormula } from './sheet-model.js';
import { baseName, parentPath, normPath } from '../os/fs.js';

let docSeq = 1;
let sheetClip = null; // {text, cells:[[{…}]], origin:{c,r}}

export default {
  id: 'spreadsheet', name: '电子表格', icon: 'spreadsheet', desc: '工作簿、公式与数据源', width: 820, height: 520, minW: 420, minH: 280,
  reuse: true,
  mount(ctx) {
    const { os, win } = ctx;
    const fs = os.fs;
    let sheet = new Sheet();
    let path = ctx.args.path || null;
    let savedText = sheet.serialize();
    let undo = [], redo = [];
    let cur = { c: 0, r: 0 }, anchor = { c: 0, r: 0 };
    let editing = false, typingMode = false;

    const doc = {
      docId: 'd' + docSeq++,
      title: () => (path ? baseName(path) : '未命名工作簿'),
      get dirty() { return sheet.serialize() !== savedText; },
      rangeValues(range) {
        const out = [];
        for (let r = range.r1; r <= range.r2; r++) {
          const row = [];
          for (let c = range.c1; c <= range.c2; c++) {
            const v = sheet.value(addr(c, r));
            row.push(v instanceof SheetError ? v.code : v);
          }
          out.push(row);
        }
        return out;
      },
    };
    os.docs.add(doc);
    ctx.onClose(() => { os.docs.delete(doc); os.services.documentClosed(doc.docId); });

    // ———— 界面 ————
    const nameInput = h('input', { class: 'field path', 'data-testid': 'sheet-filename', 'aria-label': '工作簿路径', spellcheck: 'false' });
    const boldBtn = button('', { testid: 'sheet-bold', title: '加粗 (Ctrl+B)', class: 'fmt b', onclick: () => format((c) => ({ ...c, b: !activeCell().b || undefined })) }, h('b', { text: 'B' }));
    const italicBtn = button('', { title: '斜体', class: 'fmt i', onclick: () => format((c) => ({ ...c, i: !activeCell().i || undefined })) }, h('i', { text: 'I' }));
    const alignBtns = ['left', 'center', 'right'].map((al) => button({ left: '左', center: '中', right: '右' }[al], { testid: 'sheet-align-' + al, class: 'fmt', title: { left: '左对齐', center: '居中', right: '右对齐' }[al], onclick: () => format((c) => ({ ...c, al })) }));
    const decBtn = button('.00', { testid: 'sheet-decimals', class: 'fmt', title: '两位小数', onclick: () => format((c) => ({ ...c, dec: activeCell().dec === undefined ? 2 : undefined })) });
    const fills = ['', '#fff3bf', '#d3f9d8', '#d0ebff', '#ffe0e6'];
    const fillRow = h('span', { class: 'fill-row' }, fills.map((c) => h('button', { type: 'button', class: 'fill-opt', title: c ? '底色' : '无底色', 'data-testid': 'sheet-fill', 'data-value': c || 'none', style: { background: c || '#fff' }, onclick: () => format((cell) => ({ ...cell, bg: c || undefined })) })));
    const tools = h('div', { class: 'toolbar' },
      button('新建', { testid: 'sheet-new', icon: 'plus', onclick: () => newBook() }),
      button('打开', { testid: 'sheet-open', icon: 'open', onclick: () => openDialog() }),
      button('保存', { testid: 'sheet-save', icon: 'save', primary: true, onclick: () => save() }),
      button('另存为', { testid: 'sheet-save-as', onclick: () => saveAs() }),
      nameInput);
    const tools2 = h('div', { class: 'toolbar actions' },
      button('撤销', { testid: 'sheet-undo', icon: 'back', onclick: () => doUndo() }),
      button('重做', { testid: 'sheet-redo', icon: 'forward', onclick: () => doRedo() }),
      h('span', { class: 'sep' }),
      button('复制', { testid: 'sheet-copy', icon: 'file', onclick: () => copy(false) }),
      button('剪切', { testid: 'sheet-cut', onclick: () => copy(true) }),
      button('粘贴', { testid: 'sheet-paste', icon: 'clipboard', onclick: () => pasteFromButton() }),
      h('span', { class: 'sep' }), boldBtn, italicBtn, ...alignBtns, decBtn, fillRow);
    const nameBox = h('span', { class: 'name-box', 'data-testid': 'sheet-selection' });
    const formula = h('input', { class: 'field formula', 'data-testid': 'sheet-formula', 'aria-label': '编辑栏', spellcheck: 'false' });
    const fbar = h('div', { class: 'formula-bar' }, nameBox, h('span', { class: 'fx', text: 'fx' }), formula);
    const table = h('table', { class: 'grid' });
    const thead = h('tr', {}, h('th', { class: 'corner' }), Array.from({ length: COLS }, (_, c) => h('th', { class: 'col-head', 'data-col': String(c), text: colName(c) })));
    table.append(h('thead', {}, thead));
    const tbody = h('tbody');
    const tds = [];
    for (let r = 0; r < ROWS; r++) {
      const tr = h('tr', {}, h('th', { class: 'row-head', 'data-row': String(r), text: String(r + 1) }));
      const row = [];
      for (let c = 0; c < COLS; c++) {
        const td = h('td', { 'data-testid': 'sheet-cell', 'data-cell-address': addr(c, r) });
        row.push(td);
        tr.append(td);
      }
      tds.push(row);
      tbody.append(tr);
    }
    table.append(tbody);
    const ed = h('input', { class: 'cell-editor idle', 'data-testid': 'sheet-editor', 'aria-label': '单元格编辑', spellcheck: 'false', autocomplete: 'off' });
    const scroller = h('div', { class: 'grid-scroll', 'data-testid': 'sheet-grid', role: 'grid' }, table, ed);
    const status = h('div', { class: 'statusbar' });
    ctx.body.append(h('div', { class: 'app-col' }, tools, tools2, fbar, scroller, status));

    const curAddr = () => addr(cur.c, cur.r);
    const activeCell = () => sheet.cells.get(curAddr()) || {};
    const box = () => ({ c1: Math.min(cur.c, anchor.c), c2: Math.max(cur.c, anchor.c), r1: Math.min(cur.r, anchor.r), r2: Math.max(cur.r, anchor.r) });
    const eachSel = (fn) => { const b = box(); for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) fn(addr(c, r), c, r); };

    // ———— 绘制 ————
    function paintCells() {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const a = addr(c, r);
          const td = tds[r][c];
          const cell = sheet.cells.get(a);
          const text = cell ? sheet.display(a) : '';
          if (td.textContent !== text) td.textContent = text;
          const v = cell ? sheet.value(a) : '';
          let cls = typeof v === 'number' ? 'num' : v instanceof SheetError ? 'err' : '';
          if (cell?.b) cls += ' b';
          if (cell?.i) cls += ' i';
          if (cell?.al) cls += ' al-' + cell.al;
          const sel = td._sel || '';
          td.className = cls + sel;
          td.style.background = cell?.bg || '';
          td.title = v instanceof SheetError ? v.text : '';
        }
      }
    }

    function paintSelection() {
      const b = box();
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const td = tds[r][c];
          const inSel = c >= b.c1 && c <= b.c2 && r >= b.r1 && r <= b.r2;
          const s = c === cur.c && r === cur.r ? ' sel cur' : inSel ? ' sel' : '';
          if ((td._sel || '') !== s) {
            td.className = td.className.replace(/ sel( cur)?/g, '') + s;
            td._sel = s;
          }
          td.setAttribute('aria-selected', inSel ? 'true' : 'false');
        }
      }
      for (const th of thead.children) if (th.dataset.col !== undefined) th.classList.toggle('on', +th.dataset.col >= b.c1 && +th.dataset.col <= b.c2);
      for (let r = 0; r < ROWS; r++) tbody.children[r].firstChild.classList.toggle('on', r >= b.r1 && r <= b.r2);
      nameBox.textContent = b.c1 === b.c2 && b.r1 === b.r2 ? curAddr() : addr(b.c1, b.r1) + ':' + addr(b.c2, b.r2);
      if (document.activeElement !== formula) formula.value = sheet.raw(curAddr());
      placeEditor();
      const nums = [];
      let filled = 0;
      eachSel((a) => { if (sheet.cells.has(a) && sheet.raw(a) !== '') { filled++; const v = sheet.value(a); if (typeof v === 'number') nums.push(v); } });
      const sum = nums.reduce((s, v) => s + v, 0);
      const cell = activeCell();
      const v = sheet.cells.has(curAddr()) ? sheet.value(curAddr()) : '';
      status.textContent = (v instanceof SheetError ? v.code + ' ' + v.text + '　·　' : '') + (filled > 1 ? '计数 ' + filled + (nums.length ? '　求和 ' + Math.round(sum * 1e8) / 1e8 + '　平均 ' + Math.round((sum / nums.length) * 1e6) / 1e6 : '') : '就绪') + '　·　' + (doc.dirty ? '未保存' : '已保存');
      boldBtn.classList.toggle('active', !!cell.b);
      italicBtn.classList.toggle('active', !!cell.i);
    }

    function placeEditor() {
      const td = tds[cur.r][cur.c];
      ed.style.left = td.offsetLeft + 'px';
      ed.style.top = td.offsetTop + 'px';
      ed.style.minWidth = td.offsetWidth + 'px';
      ed.style.height = td.offsetHeight + 'px';
    }

    function reveal() {
      const td = tds[cur.r][cur.c];
      const s = scroller;
      const headW = 44, headH = 26;
      if (td.offsetLeft - headW < s.scrollLeft) s.scrollLeft = td.offsetLeft - headW;
      else if (td.offsetLeft + td.offsetWidth > s.scrollLeft + s.clientWidth) s.scrollLeft = td.offsetLeft + td.offsetWidth - s.clientWidth;
      if (td.offsetTop - headH < s.scrollTop) s.scrollTop = td.offsetTop - headH;
      else if (td.offsetTop + td.offsetHeight > s.scrollTop + s.clientHeight) s.scrollTop = td.offsetTop + td.offsetHeight - s.clientHeight;
    }

    function markDirty() {
      ctx.setDirty(doc.dirty);
      ctx.setTitle('电子表格 · ' + doc.title());
    }

    // 每次提交：重算、重画、按规模计费后向订阅方发布新版本
    function committed() {
      sheet.cache.clear();
      sheet.work = 0;
      paintCells();
      paintSelection();
      markDirty();
      const cost = 200 + sheet.work * 20 + sheet.cells.size * 10;
      ctx.job(cost, () => os.services.publish(doc), '发布数据');
    }

    function apply(changes) {
      const rec = [];
      for (const [a, after] of changes) {
        const before = sheet.cells.get(a) ? { ...sheet.cells.get(a) } : null;
        if (JSON.stringify(before) === JSON.stringify(after && (after.v !== '' || after.b || after.i || after.al || after.bg || after.dec !== undefined) ? after : null)) continue;
        sheet.set(a, after ? clean(after) : null);
        rec.push([a, before, sheet.cells.get(a) ? { ...sheet.cells.get(a) } : null]);
      }
      if (!rec.length) return;
      undo.push({ rec, cur: { ...cur }, anchor: { ...anchor } });
      if (undo.length > 200) undo.shift();
      redo = [];
      committed();
    }
    const clean = (c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined));

    function doUndo() {
      if (editing) cancelEdit();
      const step = undo.pop();
      if (!step) return;
      for (const [a, before] of step.rec) sheet.set(a, before ? { ...before } : null);
      redo.push(step);
      cur = { ...step.cur };
      anchor = { ...step.anchor };
      committed();
      reveal();
      focusGrid();
    }
    function doRedo() {
      const step = redo.pop();
      if (!step) return;
      for (const [a, , after] of step.rec) sheet.set(a, after ? { ...after } : null);
      undo.push(step);
      cur = { ...step.cur };
      anchor = { ...step.anchor };
      committed();
      focusGrid();
    }

    function format(fn) {
      finishEdit();
      const changes = [];
      eachSel((a) => changes.push([a, clean(fn({ v: sheet.raw(a), ...sheet.cells.get(a) }))]));
      apply(changes);
      focusGrid();
    }

    function setValue(a, v) {
      const old = sheet.cells.get(a) || {};
      apply([[a, { ...old, v }]]);
    }

    // ———— 编辑 ————
    function focusGrid() { ed.focus({ preventScroll: true }); }

    function startEdit(initial, typing) {
      editing = true;
      typingMode = typing;
      ed.classList.remove('idle');
      if (initial !== null) ed.value = initial;
      placeEditor();
      formula.value = ed.value;
      focusGrid();
    }

    function finishEdit() {
      if (!editing) return;
      editing = false;
      const v = ed.value;
      ed.classList.add('idle');
      ed.value = '';
      if (v !== sheet.raw(curAddr())) setValue(curAddr(), v);
      else paintSelection();
    }

    function cancelEdit() {
      editing = false;
      ed.classList.add('idle');
      ed.value = '';
      paintSelection();
    }

    function move(dc, dr, extend) {
      cur = { c: Math.max(0, Math.min(COLS - 1, cur.c + dc)), r: Math.max(0, Math.min(ROWS - 1, cur.r + dr)) };
      if (!extend) anchor = { ...cur };
      paintSelection();
      reveal();
    }

    function select(c, r, extend) {
      finishEdit();
      cur = { c, r };
      if (!extend) anchor = { c, r };
      paintSelection();
      focusGrid();
    }

    // ———— 剪贴板 ————
    function selectionData() {
      const b = box();
      const cells = [], lines = [];
      for (let r = b.r1; r <= b.r2; r++) {
        const row = [], line = [];
        for (let c = b.c1; c <= b.c2; c++) {
          const a = addr(c, r);
          row.push(sheet.cells.get(a) ? { ...sheet.cells.get(a) } : { v: '' });
          line.push(sheet.cells.has(a) ? sheet.display(a) : '');
        }
        cells.push(row);
        lines.push(line.join('\t'));
      }
      return { text: lines.join('\n'), cells, origin: { c: b.c1, r: b.r1 } };
    }

    function copy(cut, event) {
      finishEdit();
      const data = selectionData();
      sheetClip = { ...data, cut: cut ? { doc: doc.docId, box: box() } : null };
      if (event) { event.clipboardData.setData('text/plain', data.text); event.preventDefault(); }
      else navigator.clipboard.writeText(data.text).catch(() => {});
      os.services.clipboardSet(data.text, '表格选区');
      status.textContent = (cut ? '已剪切 ' : '已复制 ') + nameBox.textContent;
      focusGrid();
    }

    function paste(text) {
      finishEdit();
      let cells, origin = null;
      if (sheetClip && sheetClip.text.replace(/\r/g, '') === String(text).replace(/\r/g, '')) {
        cells = sheetClip.cells;
        origin = sheetClip.origin;
      } else {
        if (!text) return;
        cells = String(text).replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t').map((v) => ({ v })));
      }
      const b = box();
      const h0 = cells.length, w0 = cells[0].length;
      const rows = Math.max(h0, (b.r2 - b.r1 + 1) % h0 === 0 ? b.r2 - b.r1 + 1 : h0);
      const cols = Math.max(w0, (b.c2 - b.c1 + 1) % w0 === 0 ? b.c2 - b.c1 + 1 : w0);
      const changes = [];
      const cut = sheetClip && sheetClip.cut && origin && sheetClip.cut.doc === doc.docId ? sheetClip.cut.box : null;
      if (cut) for (let r = cut.r1; r <= cut.r2; r++) for (let c = cut.c1; c <= cut.c2; c++) changes.push([addr(c, r), null]);
      for (let r = 0; r < rows && b.r1 + r < ROWS; r++) {
        for (let c = 0; c < cols && b.c1 + c < COLS; c++) {
          const src = cells[r % h0][c % w0];
          const tc = b.c1 + c, tr = b.r1 + r;
          let v = src.v;
          if (origin && !cut) v = shiftFormula(v, tc - (origin.c + (c % w0)), tr - (origin.r + (r % h0)));
          changes.push([addr(tc, tr), { ...src, v }]);
        }
      }
      if (cut) sheetClip.cut = null;
      anchor = { c: b.c1, r: b.r1 };
      cur = { c: Math.min(COLS - 1, b.c1 + cols - 1), r: Math.min(ROWS - 1, b.r1 + rows - 1) };
      // 同一地址的多次修改只保留最后一次
      apply([...new Map(changes).entries()]);
      paintSelection();
      focusGrid();
    }

    async function pasteFromButton() {
      let text = '';
      try { text = await navigator.clipboard.readText(); } catch { text = sheetClip?.text || os.services.clipboardGet(); }
      paste(text);
    }

    function clearSelection() {
      const changes = [];
      eachSel((a) => { const c = sheet.cells.get(a); if (c) changes.push([a, { ...c, v: '' }]); });
      apply(changes);
    }

    // ———— 文件 ————
    async function confirmDiscard() {
      finishEdit();
      if (!doc.dirty) return true;
      const r = await ctx.dialog({
        title: '保存更改？', message: doc.title() + ' 有未保存的修改。',
        buttons: [{ id: 'cancel', label: '取消' }, { id: 'discard', label: '放弃修改', danger: true }, { id: 'ok', label: '保存', primary: true }],
      });
      if (r.button === 'ok') return save();
      return r.button === 'discard';
    }

    function load(p) {
      let s = new Sheet();
      if (p) {
        const text = fs.read(p);
        if (text === null) { os.notify('打开失败', p + ' 不存在', 'error'); p = null; }
        else {
          try { s = Sheet.parse(text); } catch (e) { os.notify('打开失败', baseName(p) + '：' + e.message, 'error'); p = null; }
        }
      }
      sheet = s;
      path = p;
      savedText = sheet.serialize();
      undo = [];
      redo = [];
      cur = { c: 0, r: 0 };
      anchor = { c: 0, r: 0 };
      nameInput.value = p || '';
      scroller.scrollTo(0, 0);
      paintCells();
      paintSelection();
      markDirty();
      ctx.job(300 + sheet.cells.size * 30, () => os.services.publish(doc), '发布数据');
    }

    function writeTo(target) {
      const res = fs.write(target, sheet.serialize());
      if (res !== true) { os.notify('保存失败', res.err, 'error'); return false; }
      path = target;
      savedText = sheet.serialize();
      nameInput.value = target;
      markDirty();
      paintSelection();
      os.notify('工作簿已保存', target, 'ok');
      return true;
    }

    async function save() {
      finishEdit();
      const typed = nameInput.value.trim();
      if (!path && !typed) return saveAs();
      const target = normPath(typed || path);
      if (target !== path && fs.isFile(target)) {
        const r = await ctx.dialog({ title: '覆盖文件？', message: target + ' 已存在。', buttons: [{ id: 'cancel', label: '取消' }, { id: 'ok', label: '覆盖', danger: true }] });
        if (r.button !== 'ok') return false;
      }
      return writeTo(target);
    }

    async function saveAs() {
      const r = await ctx.dialog({ title: '另存为', input: true, value: path || '/Documents/新建工作簿.sheet' });
      if (r.button !== 'ok') return false;
      let target = normPath(r.value);
      if (!target.endsWith('.sheet')) target += '.sheet';
      if (target !== path && fs.isFile(target)) {
        const c = await ctx.dialog({ title: '覆盖文件？', message: target + ' 已存在。', buttons: [{ id: 'cancel', label: '取消' }, { id: 'ok', label: '覆盖', danger: true }] });
        if (c.button !== 'ok') return false;
      }
      return writeTo(target);
    }

    async function newBook() {
      if (await confirmDiscard()) load(null);
      focusGrid();
    }

    async function openDialog() {
      if (!(await confirmDiscard())) return;
      const list = [];
      const walk = (d) => { for (const e of fs.list(d) || []) { if (e.dir) { if (!e.path.startsWith('/Trash') && !e.path.startsWith('/System')) walk(e.path); } else if (e.name.endsWith('.sheet')) list.push(e.path); } };
      walk('/');
      let chosen = list[0] || '';
      const body = h('div', { class: 'pick-list', 'data-testid': 'sheet-open-list' }, list.map((p) => {
        const row = h('button', { type: 'button', class: 'pick-item' + (p === chosen ? ' selected' : ''), 'data-file-path': p, onclick: () => { chosen = p; input.value = p; for (const x of body.children) x.classList.toggle('selected', x === row); } }, icon('spreadsheet', 14), h('span', { text: p }));
        return row;
      }));
      const input = h('input', { class: 'field', value: chosen, 'aria-label': '工作簿路径' });
      const r = await ctx.dialog({ title: '打开工作簿', body: h('div', {}, body, input), buttons: [{ id: 'cancel', label: '取消' }, { id: 'ok', label: '打开', primary: true }] });
      if (r.button === 'ok' && input.value) load(normPath(input.value));
      focusGrid();
    }

    // ———— 事件 ————
    let dragSel = false;
    table.addEventListener('pointerdown', (e) => {
      const td = e.target.closest('td, th');
      if (!td || e.button === 2) return;
      e.preventDefault();
      if (td.tagName === 'TH') {
        finishEdit();
        if (td.dataset.col !== undefined) { anchor = { c: +td.dataset.col, r: 0 }; cur = { c: +td.dataset.col, r: ROWS - 1 }; }
        else if (td.dataset.row !== undefined) { anchor = { c: 0, r: +td.dataset.row }; cur = { c: COLS - 1, r: +td.dataset.row }; }
        else { anchor = { c: 0, r: 0 }; cur = { c: COLS - 1, r: ROWS - 1 }; }
        paintSelection();
        focusGrid();
        return;
      }
      const p = parseAddr(td.dataset.cellAddress);
      // 正在写公式时点击单元格插入引用
      if (editing && ed.value.startsWith('=') && /[=+\-*/(,:^&]\s*$/.test(ed.value)) {
        ed.value += addr(p.c, p.r);
        formula.value = ed.value;
        return;
      }
      select(p.c, p.r, e.shiftKey);
      dragSel = true;
    });
    table.addEventListener('pointerover', (e) => {
      if (!dragSel || !(e.buttons & 1)) return;
      const td = e.target.closest('td');
      if (!td) return;
      const p = parseAddr(td.dataset.cellAddress);
      cur = p;
      paintSelection();
    });
    window.addEventListener('pointerup', stopDrag);
    ctx.onClose(() => window.removeEventListener('pointerup', stopDrag));
    function stopDrag() { dragSel = false; }
    table.addEventListener('dblclick', (e) => {
      if (e.target.closest('td')) startEdit(sheet.raw(curAddr()), false);
    });
    table.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const td = e.target.closest('td');
      if (td && !td._sel) { const p = parseAddr(td.dataset.cellAddress); select(p.c, p.r); }
      os.wm.menu(e.clientX, e.clientY, [
        { label: '复制', icon: 'file', hint: 'Ctrl+C', action: () => copy(false) },
        { label: '剪切', hint: 'Ctrl+X', action: () => copy(true) },
        { label: '粘贴', icon: 'clipboard', hint: 'Ctrl+V', action: () => pasteFromButton() },
        { sep: true },
        { label: '清除内容', hint: 'Delete', action: clearSelection },
      ]);
    });
    ed.addEventListener('input', () => {
      if (!editing) startEdit(null, true);
      formula.value = ed.value;
    });
    ed.addEventListener('compositionstart', () => { if (!editing) startEdit(null, true); });
    ed.addEventListener('copy', (e) => { if (!editing) copy(false, e); });
    ed.addEventListener('cut', (e) => { if (!editing) copy(true, e); });
    ed.addEventListener('paste', (e) => { if (!editing) { e.preventDefault(); paste(e.clipboardData.getData('text/plain')); } });
    ed.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (ctrl && k === 's') { e.preventDefault(); save(); return; }
      if (editing) {
        if (k === 'Enter') { e.preventDefault(); finishEdit(); move(0, e.shiftKey ? -1 : 1); }
        else if (k === 'Tab') { e.preventDefault(); finishEdit(); move(e.shiftKey ? -1 : 1, 0); }
        else if (k === 'Escape') { e.preventDefault(); cancelEdit(); }
        else if (typingMode && k.startsWith('Arrow') && !ed.value.startsWith('=')) {
          e.preventDefault();
          finishEdit();
          move(k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0);
        }
        return;
      }
      const nav = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], PageUp: [0, -15], PageDown: [0, 15] }[k];
      if (nav) { e.preventDefault(); move(nav[0], nav[1], e.shiftKey); return; }
      if (k === 'Enter') { e.preventDefault(); move(0, e.shiftKey ? -1 : 1); }
      else if (k === 'Tab') { e.preventDefault(); move(e.shiftKey ? -1 : 1, 0); }
      else if (k === 'Home') { e.preventDefault(); move(-cur.c, ctrl ? -cur.r : 0, e.shiftKey); }
      else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); clearSelection(); }
      else if (k === 'F2') { e.preventDefault(); startEdit(sheet.raw(curAddr()), false); }
      else if (ctrl && k === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
      else if (ctrl && k === 'y') { e.preventDefault(); doRedo(); }
      else if (ctrl && k === 'b') { e.preventDefault(); boldBtn.click(); }
      else if (ctrl && k === 'a') { e.preventDefault(); anchor = { c: 0, r: 0 }; cur = { c: COLS - 1, r: ROWS - 1 }; paintSelection(); }
    });
    formula.addEventListener('focus', () => { if (editing) finishEdit(); });
    formula.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); setValue(curAddr(), formula.value); move(0, 1); focusGrid(); }
      else if (e.key === 'Escape') { formula.value = sheet.raw(curAddr()); focusGrid(); }
    });
    formula.addEventListener('blur', () => { if (!editing && formula.value !== sheet.raw(curAddr())) setValue(curAddr(), formula.value); });
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });

    load(path);
    setTimeout(placeEditor, 0);
    return {
      focus: focusGrid,
      matches: (args) => args.path && args.path === path,
      canClose: () => confirmDiscard(),
      open: (args) => { if (args.path) confirmDiscard().then((ok) => ok && load(args.path)); },
    };
  },
};
