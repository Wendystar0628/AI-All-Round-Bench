'use strict';

// Root Spreadsheet Engine: single sheet, dependency-ordered formula evaluation,
// cell & range references, SUM, arithmetic + parentheses, error feedback
// (#DIV/0!, #REF!, #CYCLE!, #VALUE!), formatting, undo/redo, TSV copy/paste.

const COLS = 14; // A..N
const ROWS = 32; // 1..32

function colIndexToLetter(idx) {
  let s = '';
  let n = idx;
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

function colLetterToIndex(str) {
  let res = 0;
  const s = String(str).toUpperCase();
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 65 || c > 90) return -1;
    res = res * 26 + (c - 64);
  }
  return res - 1;
}

function parseAddress(addr) {
  const m = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(String(addr || '').trim());
  if (!m) return null;
  const col = colLetterToIndex(m[1]);
  const row = parseInt(m[2], 10) - 1;
  if (col < 0 || row < 0) return null;
  return { col, row, addr: colIndexToLetter(col) + (row + 1) };
}

function parseRange(rangeStr) {
  const parts = String(rangeStr || '').trim().split(':');
  if (parts.length === 1) {
    const p = parseAddress(parts[0]);
    return p ? { c1: p.col, r1: p.row, c2: p.col, r2: p.row } : null;
  }
  if (parts.length === 2) {
    const a = parseAddress(parts[0]);
    const b = parseAddress(parts[1]);
    if (!a || !b) return null;
    return {
      c1: Math.min(a.col, b.col),
      r1: Math.min(a.row, b.row),
      c2: Math.max(a.col, b.col),
      r2: Math.max(a.row, b.row),
    };
  }
  return null;
}

function makeAddress(col, row) {
  return colIndexToLetter(col) + (row + 1);
}

function isErrorVal(v) {
  return typeof v === 'string' && v.startsWith('#') && v.endsWith('!');
}

function evaluateFormula(raw, getCellVal) {
  const expr = String(raw || '').slice(1).trim();
  if (!expr) return { value: '', error: null };

  // Tokenize formula
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === ' ' || ch === '\t') { i++; continue; }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      const s = i;
      while (i < expr.length && ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.')) i++;
      tokens.push({ t: 'num', v: Number(expr.slice(s, i)) });
      continue;
    }
    if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '$') {
      const s = i;
      while (i < expr.length && /[A-Za-z0-9_$]/.test(expr[i])) i++;
      tokens.push({ t: 'id', v: expr.slice(s, i).toUpperCase() });
      continue;
    }
    if ('+-*/(),:'.includes(ch)) {
      tokens.push({ t: 'op', v: ch });
      i++;
      continue;
    }
    if (ch === '"') {
      i++;
      let str = '';
      while (i < expr.length && expr[i] !== '"') str += expr[i++];
      i++;
      tokens.push({ t: 'str', v: str });
      continue;
    }
    return { value: '#VALUE!', error: '无法识别的字符: ' + ch };
  }

  let pos = 0;
  const peek = () => tokens[pos] || null;
  const next = () => tokens[pos++];

  function parseRangeOrVal(addrStr) {
    const tk = peek();
    if (tk && tk.t === 'op' && tk.v === ':') {
      next();
      const endTk = next();
      if (!endTk || endTk.t !== 'id') throw '#REF!';
      const rng = parseRange(addrStr + ':' + endTk.v);
      if (!rng) throw '#REF!';
      const out = [];
      for (let r = rng.r1; r <= rng.r2; r++) {
        for (let c = rng.c1; c <= rng.c2; c++) {
          const val = getCellVal(makeAddress(c, r));
          if (isErrorVal(val)) throw val;
          out.push(val);
        }
      }
      return out;
    }
    const p = parseAddress(addrStr);
    if (!p) throw '#REF!';
    const val = getCellVal(p.addr);
    if (isErrorVal(val)) throw val;
    return val;
  }

  function toNum(v) {
    if (v === '' || v === null || v === undefined) return 0;
    if (typeof v === 'number') return v;
    const n = Number(v);
    if (Number.isNaN(n)) throw '#VALUE!';
    return n;
  }

  function parseAdd() {
    let left = parseMul();
    while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = next().v;
      const right = parseMul();
      left = op === '+' ? (toNum(left) + toNum(right)) : (toNum(left) - toNum(right));
    }
    return left;
  }

  function parseMul() {
    let left = parseUnary();
    while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/')) {
      const op = next().v;
      const right = parseUnary();
      const ln = toNum(left);
      const rn = toNum(right);
      if (op === '/') {
        if (rn === 0) throw '#DIV/0!';
        left = ln / rn;
      } else {
        left = ln * rn;
      }
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().t === 'op' && peek().v === '-') {
      next();
      return -toNum(parseUnary());
    }
    if (peek() && peek().t === 'op' && peek().v === '+') {
      next();
      return toNum(parseUnary());
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tk = next();
    if (!tk) throw '#VALUE!';
    if (tk.t === 'num' || tk.t === 'str') return tk.v;
    if (tk.t === 'op' && tk.v === '(') {
      const v = parseAdd();
      const close = next();
      if (!close || close.v !== ')') throw '#VALUE!';
      return v;
    }
    if (tk.t === 'id') {
      // Function call (SUM, etc.)
      if (peek() && peek().t === 'op' && peek().v === '(') {
        next();
        const fn = tk.v;
        const args = [];
        while (peek() && !(peek().t === 'op' && peek().v === ')')) {
          const cur = peek();
          if (cur.t === 'id') {
            // Check if range inside function args
            const idTk = next();
            if (peek() && peek().t === 'op' && peek().v === ':') {
              const vals = parseRangeOrVal(idTk.v);
              args.push(...vals);
            } else {
              pos--;
              args.push(parseAdd());
            }
          } else {
            args.push(parseAdd());
          }
          if (peek() && peek().t === 'op' && peek().v === ',') next();
        }
        const close = next();
        if (!close || close.v !== ')') throw '#VALUE!';
        if (fn === 'SUM') {
          let total = 0;
          for (const a of args) {
            if (isErrorVal(a)) throw a;
            if (a !== '' && a !== null && a !== undefined) {
              const n = Number(a);
              if (!Number.isNaN(n)) total += n;
            }
          }
          return total;
        }
        throw '#REF!';
      }
      // Single cell or range reference
      const p = parseAddress(tk.v);
      if (!p) throw '#REF!';
      const v = getCellVal(p.addr);
      if (isErrorVal(v)) throw v;
      return v;
    }
    throw '#VALUE!';
  }

  try {
    const val = parseAdd();
    if (pos < tokens.length) return { value: '#VALUE!', error: '多余表达式内容' };
    if (typeof val === 'number' && !Number.isFinite(val)) return { value: '#DIV/0!', error: '除零或溢出' };
    const clean = typeof val === 'number' ? Number(val.toFixed(10)) : val;
    return { value: clean, error: null };
  } catch (code) {
    const errCode = isErrorVal(code) ? code : '#VALUE!';
    const desc = errCode === '#DIV/0!' ? '除数不能为零'
      : errCode === '#REF!' ? '无效的单元格引用'
      : errCode === '#CYCLE!' ? '检测到循环依赖'
      : '公式值或语法无效';
    return { value: errCode, error: desc };
  }
}

class WorkbookDoc {
  constructor(docId, filePath, initialData = null) {
    this.docId = docId;
    this.filePath = filePath;
    this.title = filePath ? filePath.split('/').pop() : '新建工作簿.sheet';
    this.cols = COLS;
    this.rows = ROWS;
    this.cells = {}; // addr -> { raw, format? }
    this.computed = {}; // addr -> value
    this.errors = {}; // addr -> string
    this.undoStack = [];
    this.redoStack = [];
    this.version = 1;
    this.dirty = false;
    this.lastCalcCost = 0;

    if (initialData && initialData.cells) {
      this.cells = JSON.parse(JSON.stringify(initialData.cells));
      this.cols = Math.max(COLS, initialData.cols || COLS);
      this.rows = Math.max(ROWS, initialData.rows || ROWS);
    }
    this.recalculate();
  }

  snapshotCells() {
    return JSON.parse(JSON.stringify(this.cells));
  }

  getRaw(addr) {
    const key = String(addr).toUpperCase();
    return this.cells[key] ? this.cells[key].raw : '';
  }

  getFormat(addr) {
    const key = String(addr).toUpperCase();
    return (this.cells[key] && this.cells[key].format) || {};
  }

  getDisplay(addr) {
    const key = String(addr).toUpperCase();
    const v = this.computed[key];
    return v === undefined || v === null ? '' : v;
  }

  setCell(addr, raw, opts = {}) {
    const key = String(addr).toUpperCase();
    if (!opts.skipUndo) {
      this.undoStack.push(this.snapshotCells());
      if (this.undoStack.length > 60) this.undoStack.shift();
      this.redoStack = [];
    }
    const prev = this.cells[key] || { raw: '', format: {} };
    const cleanRaw = raw === undefined || raw === null ? '' : String(raw);
    if (cleanRaw === '' && Object.keys(prev.format || {}).length === 0 && !opts.format) {
      delete this.cells[key];
    } else {
      this.cells[key] = {
        raw: cleanRaw,
        format: opts.format ? { ...prev.format, ...opts.format } : (prev.format || {}),
      };
    }
    this.recalculate();
    this.version++;
    this.dirty = true;
  }

  setCellsBatch(updates) {
    this.undoStack.push(this.snapshotCells());
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack = [];
    for (const { addr, raw, format } of updates) {
      const key = String(addr).toUpperCase();
      const prev = this.cells[key] || { raw: '', format: {} };
      const cleanRaw = raw === undefined || raw === null ? '' : String(raw);
      if (cleanRaw === '' && !format && Object.keys(prev.format || {}).length === 0) {
        delete this.cells[key];
      } else {
        this.cells[key] = {
          raw: cleanRaw,
          format: format ? { ...prev.format, ...format } : (prev.format || {}),
        };
      }
    }
    this.recalculate();
    this.version++;
    this.dirty = true;
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.snapshotCells());
    this.cells = this.undoStack.pop();
    this.recalculate();
    this.version++;
    this.dirty = true;
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.snapshotCells());
    this.cells = this.redoStack.pop();
    this.recalculate();
    this.version++;
    this.dirty = true;
    return true;
  }

  recalculate() {
    const computed = {};
    const errors = {};
    const visiting = new Set();
    const visited = new Set();
    let calcOps = 0;

    const resolve = (addr) => {
      const key = String(addr).toUpperCase();
      calcOps++;
      if (visited.has(key)) return computed[key] !== undefined ? computed[key] : '';
      if (visiting.has(key)) {
        errors[key] = '检测到循环依赖';
        computed[key] = '#CYCLE!';
        return '#CYCLE!';
      }
      const cell = this.cells[key];
      if (!cell || cell.raw === '') {
        computed[key] = '';
        visited.add(key);
        return '';
      }
      const raw = String(cell.raw);
      if (raw.startsWith('=')) {
        visiting.add(key);
        const res = evaluateFormula(raw, (ref) => resolve(ref));
        visiting.delete(key);
        computed[key] = res.value;
        if (res.error) errors[key] = res.error;
        visited.add(key);
        return res.value;
      }
      const num = Number(raw);
      computed[key] = raw.trim() !== '' && Number.isFinite(num) ? num : raw;
      visited.add(key);
      return computed[key];
    };

    for (const k of Object.keys(this.cells)) {
      resolve(k);
    }
    this.computed = computed;
    this.errors = errors;
    this.lastCalcCost = calcOps;
  }

  // Extract a cloned range snapshot for live chart subscriptions (header row + data rows)
  extractRangeSnapshot(rangeStr) {
    const rng = parseRange(rangeStr || 'A1:D4');
    if (!rng) return { headers: {}, colNames: [], rows: [] };
    const headers = {};
    const colNames = [];
    for (let c = rng.c1; c <= rng.c2; c++) {
      const letter = colIndexToLetter(c);
      colNames.push(letter);
      headers[letter] = String(this.getDisplay(makeAddress(c, rng.r1)));
    }
    const rows = [];
    for (let r = rng.r1 + 1; r <= rng.r2; r++) {
      const rowObj = {};
      for (let c = rng.c1; c <= rng.c2; c++) {
        const letter = colIndexToLetter(c);
        rowObj[letter] = this.getDisplay(makeAddress(c, r));
      }
      rows.push(rowObj);
    }
    return {
      headers,
      colNames,
      rows,
    };
  }

  toJSON() {
    return {
      format: 'nestedos-sheet-v1',
      title: this.title,
      cols: this.cols,
      rows: this.rows,
      cells: this.snapshotCells(),
    };
  }

  serialize() {
    return JSON.stringify(this.toJSON(), null, 2);
  }
}

function createSampleWorkbookJSON() {
  return {
    format: 'nestedos-sheet-v1',
    title: 'sample.sheet',
    cols: COLS,
    rows: ROWS,
    cells: {
      A1: { raw: '项目', format: { bold: true, bg: '#EEF2FF' } },
      B1: { raw: '数量', format: { bold: true, bg: '#EEF2FF', align: 'right' } },
      C1: { raw: '单价', format: { bold: true, bg: '#EEF2FF', align: 'right' } },
      D1: { raw: '小计', format: { bold: true, bg: '#EEF2FF', align: 'right' } },
      A2: { raw: '项目 A', format: {} },
      B2: { raw: '24', format: { align: 'right' } },
      C2: { raw: '6', format: { align: 'right' } },
      D2: { raw: '=B2*C2', format: { align: 'right', bold: true } },
      A3: { raw: '项目 B', format: {} },
      B3: { raw: '12', format: { align: 'right' } },
      C3: { raw: '8', format: { align: 'right' } },
      D3: { raw: '=B3*C3', format: { align: 'right', bold: true } },
      A4: { raw: '项目 C', format: {} },
      B4: { raw: '18', format: { align: 'right' } },
      C4: { raw: '4', format: { align: 'right' } },
      D4: { raw: '=B4*C4', format: { align: 'right', bold: true } },
    },
  };
}

module.exports = {
  COLS,
  ROWS,
  colIndexToLetter,
  colLetterToIndex,
  parseAddress,
  parseRange,
  makeAddress,
  WorkbookDoc,
  createSampleWorkbookJSON,
};
