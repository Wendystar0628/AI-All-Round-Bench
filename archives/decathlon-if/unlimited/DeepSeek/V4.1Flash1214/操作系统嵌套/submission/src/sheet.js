// Spreadsheet engine: coordinate helpers, a small formula language, dependency
// evaluation, error feedback and copy/paste helpers.

export function colName(c) {
  let n = c + 1, s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
export function colIndex(name) {
  let n = 0;
  for (const ch of String(name || '').toUpperCase()) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) return -1;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}
export function parseAddress(addr) {
  const m = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(String(addr || '').trim());
  if (!m) return null;
  const c = colIndex(m[1]);
  const r = parseInt(m[2], 10);
  if (c < 0 || r < 1 || c > 16383 || r > 1048576) return null;
  return { c, r, col: m[1].toUpperCase(), row: r, address: m[1].toUpperCase() + r };
}
export function makeAddress(c, r) { return colName(c) + r; }
export function parseRangeRef(text) {
  const m = /^\$?([A-Za-z]+)\$?(\d+)(?::\$?([A-Za-z]+)\$?(\d+))?$/.exec(String(text || '').trim());
  if (!m) return null;
  const c1 = colIndex(m[1]), r1 = parseInt(m[2], 10);
  const c2 = m[3] ? colIndex(m[3]) : c1, r2 = m[4] ? parseInt(m[4], 10) : r1;
  if (c1 < 0 || c2 < 0 || r1 < 1 || r2 < 1) return null;
  return { c1: Math.min(c1, c2), r1: Math.min(r1, r2), c2: Math.max(c1, c2), r2: Math.max(r1, r2) };
}
export function rangeText(c1, r1, c2, r2) {
  const a = makeAddress(Math.min(c1, c2), Math.min(r1, r2));
  const b = makeAddress(Math.max(c1, c2), Math.max(r1, r2));
  return a === b ? a : `${a}:${b}`;
}

const ERROR = (code, msg) => ({ __error: code, message: msg || code });
export function isErrorValue(v) { return !!(v && typeof v === 'object' && v.__error); }
function errCode(v) { return v && v.__error ? v.__error : '#值!'; }

function tokenizeFormula(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let s = '';
      while (i < src.length && /[0-9.]/.test(src[i])) { s += src[i++]; }
      if (s === '.' || Number.isNaN(Number(s))) throw new SyntaxError('数字格式错误');
      tokens.push({ type: 'num', value: Number(s) });
      continue;
    }
    if (ch === '"') {
      let s = ''; i++;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === '"' && src[i + 1] === '"') { s += '"'; i += 2; } else s += src[i++];
      }
      if (src[i] !== '"') throw new SyntaxError('字符串未闭合');
      i++;
      tokens.push({ type: 'str', value: s });
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let s = '';
      while (i < src.length && /[A-Za-z0-9_$]/.test(src[i])) { s += src[i++]; }
      tokens.push({ type: 'id', value: s });
      continue;
    }
    if ('+-*/^(),:%<>=&'.includes(ch)) {
      if ((ch === '<' || ch === '>' || ch === '=') && src[i + 1] === '=') { tokens.push({ type: 'op', value: ch + '=' }); i += 2; continue; }
      if (ch === '<' && src[i + 1] === '>') { tokens.push({ type: 'op', value: '<>' }); i += 2; continue; }
      tokens.push({ type: 'op', value: ch }); i++; continue;
    }
    throw new SyntaxError(`无法识别的字符 “${ch}”`);
  }
  return tokens;
}

const FUNCS = new Set(['SUM', 'AVERAGE', 'AVG', 'MIN', 'MAX', 'COUNT', 'ROUND', 'ABS', 'INT', 'IF']);

class FormulaParser {
  constructor(tokens) { this.t = tokens; this.i = 0; }
  peek() { return this.t[this.i]; }
  next() { return this.t[this.i++]; }
  match(v) { if (this.peek() && this.peek().type === 'op' && this.peek().value === v) { this.i++; return true; } return false; }
  parse() {
    if (!this.t.length) throw new SyntaxError('公式为空');
    const e = this.parseComparison();
    if (this.i < this.t.length) throw new SyntaxError(`多余的内容 ${this.peek().value}`);
    return e;
  }
  parseComparison() {
    let left = this.parseConcat();
    while (this.peek() && this.peek().type === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(this.peek().value)) {
      const op = this.next().value;
      left = { k: 'bin', op, a: left, b: this.parseConcat() };
    }
    return left;
  }
  parseConcat() {
    let left = this.parseAdd();
    while (this.peek() && this.peek().type === 'op' && this.peek().value === '&') { this.next(); left = { k: 'bin', op: '&', a: left, b: this.parseAdd() }; }
    return left;
  }
  parseAdd() {
    let left = this.parseMul();
    while (this.peek() && this.peek().type === 'op' && ['+', '-'].includes(this.peek().value)) {
      const op = this.next().value;
      left = { k: 'bin', op, a: left, b: this.parseMul() };
    }
    return left;
  }
  parseMul() {
    let left = this.parsePow();
    while (this.peek() && this.peek().type === 'op' && ['*', '/'].includes(this.peek().value)) {
      const op = this.next().value;
      left = { k: 'bin', op, a: left, b: this.parsePow() };
    }
    return left;
  }
  parsePow() {
    let left = this.parseUnary();
    if (this.peek() && this.peek().type === 'op' && this.peek().value === '^') {
      this.next();
      return { k: 'bin', op: '^', a: left, b: this.parsePow() };
    }
    return left;
  }
  parseUnary() {
    if (this.peek() && this.peek().type === 'op' && ['+', '-'].includes(this.peek().value)) {
      const op = this.next().value;
      return { k: 'un', op, a: this.parseUnary() };
    }
    return this.parsePrimary();
  }
  parsePrimary() {
    const t = this.peek();
    if (!t) throw new SyntaxError('公式不完整');
    if (t.type === 'num' || t.type === 'str') { this.next(); return { k: 'lit', v: t.value }; }
    if (t.type === 'op' && t.value === '(') {
      this.next();
      const e = this.parseComparison();
      if (!this.match(')')) throw new SyntaxError('缺少右括号');
      return e;
    }
    if (t.type === 'id') {
      // Function call
      if (this.t[this.i + 1] && this.t[this.i + 1].type === 'op' && this.t[this.i + 1].value === '(') {
        const name = this.next().value.toUpperCase();
        if (!FUNCS.has(name)) throw new SyntaxError(`未知函数 ${name}`);
        this.next(); // (
        const args = [];
        if (this.peek() && !(this.peek().type === 'op' && this.peek().value === ')')) {
          args.push(this.parseComparison());
          while (this.match(',')) args.push(this.parseComparison());
        }
        if (!this.match(')')) throw new SyntaxError('函数参数缺少右括号');
        return { k: 'call', name, args };
      }
      // Range ref: ID ':' ID (the lexer splits the colon as an operator)
      if (this.t[this.i + 1] && this.t[this.i + 1].type === 'op' && this.t[this.i + 1].value === ':' &&
          this.t[this.i + 2] && this.t[this.i + 2].type === 'id') {
        const left = this.next().value, right = this.next(), rightId = this.next().value;
        const r = parseRangeRef(left + ':' + rightId);
        if (!r) throw new SyntaxError('区域引用无效');
        return { k: 'range', ...r };
      }
      // Cell reference vs named boolean
      if (/^(TRUE|FALSE)$/i.test(t.value)) { this.next(); return { k: 'lit', v: /^TRUE$/i.test(t.value) }; }
      const ref = parseAddress(t.value);
      if (ref && /^\$?[A-Za-z]+\$?\d+$/.test(t.value)) { this.next(); return { k: 'ref', address: ref.address, c: ref.c, r: ref.r }; }
      throw new SyntaxError(`无效的引用 ${t.value}`);
    }
    throw new SyntaxError(`无法解析 ${t.value}`);
  }
}

function toNum(v) {
  if (isErrorValue(v)) return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined) return 0;
  if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) return Number(v);
  return 0;
}
function toStr(v) {
  if (isErrorValue(v)) return v;
  if (v === null || v === undefined) return '';
  return String(v);
}
function compareVals(a, b) {
  if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b, 'zh');
  return (toNum(a) || 0) - (toNum(b) || 0);
}

export class Workbook {
  constructor(data, path = null) {
    this.format = 'nested-sheet-v1';
    this.name = data?.name || (path ? path.split('/').pop() : '未命名.sheet');
    this.title = data?.title || '';
    this.cells = {};
    if (data && data.cells && typeof data.cells === 'object') {
      for (const [addr, raw] of Object.entries(data.cells)) {
        const p = parseAddress(addr);
        if (p) this.cells[p.address] = String(raw ?? '');
      }
    }
    this.colWidths = { ...(data?.colWidths || {}) };
    this.rowHeights = { ...(data?.rowHeights || {}) };
    this.headerRow = data?.headerRow ?? 1;
    this.updatedAt = data?.updatedAt || Date.now();
    this.path = path;
    this.cache = new Map();
    this.errors = new Map();
    this.lastEvalCount = 0;
    this.lastOpCount = 0;
    this.recalcAll();
  }
  toJSON() {
    const cells = {};
    for (const addr of Object.keys(this.cells).sort()) if (this.cells[addr] !== '') cells[addr] = this.cells[addr];
    return {
      format: this.format, name: this.name, title: this.title, cells,
      colWidths: this.colWidths, rowHeights: this.rowHeights, headerRow: this.headerRow, updatedAt: this.updatedAt,
    };
  }
  raw(addr) { const p = parseAddress(addr); if (!p) return ''; return this.cells[p.address] ?? ''; }
  setRaw(addr, value) {
    const p = parseAddress(addr); if (!p) return;
    const v = value == null ? '' : String(value);
    if (v === '') delete this.cells[p.address]; else this.cells[p.address] = v;
  }
  recalcAll() {
    this.cache.clear(); this.errors.clear();
    this.lastEvalCount = 0; this.lastOpCount = 0;
    const addresses = Object.keys(this.cells);
    for (const a of addresses) this.evaluate(a, []);
  }
  evaluate(addr, stack) {
    const p = parseAddress(addr);
    if (!p) return ERROR('#引用!');
    const address = p.address;
    if (this.cache.has(address)) return this.cache.get(address);
    if (stack.includes(address)) return ERROR('#循环!');
    const raw = this.cells[address];
    if (raw === undefined) { this.cache.set(address, 0); return 0; }
    this.lastEvalCount++;
    let value;
    if (typeof raw === 'string' && raw.startsWith('=')) {
      try {
        const tokens = tokenizeFormula(raw.slice(1));
        const ast = new FormulaParser(tokens).parse();
        value = this._evalNode(ast, stack.concat(address));
      } catch (e) {
        value = ERROR('#语法!');
      }
    } else {
      const t = raw.trim();
      if (t === '') value = '';
      else if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) value = Number(t);
      else if (/^(TRUE|FALSE)$/i.test(t)) value = /^TRUE$/i.test(t);
      else value = raw;
    }
    this.cache.set(address, value);
    if (isErrorValue(value)) this.errors.set(address, value);
    return value;
  }
  _evalNode(node, stack) {
    switch (node.k) {
      case 'lit': return node.v;
      case 'ref': {
        const v = this.evaluate(node.address, stack);
        return v;
      }
      case 'range': return ERROR('#值!');
      case 'un': {
        const v = this._evalNode(node.a, stack);
        if (isErrorValue(v)) return v;
        return node.op === '-' ? -toNum(v) : toNum(v);
      }
      case 'bin': {
        const a = this._evalNode(node.a, stack);
        if (isErrorValue(a)) return a;
        const b = this._evalNode(node.b, stack);
        if (isErrorValue(b)) return b;
        this.lastOpCount++;
        if (node.op === '+') return toNum(a) + toNum(b);
        if (node.op === '-') return toNum(a) - toNum(b);
        if (node.op === '*') return toNum(a) * toNum(b);
        if (node.op === '/') { if (toNum(b) === 0) return ERROR('#DIV/0!'); return toNum(a) / toNum(b); }
        if (node.op === '^') return Math.pow(toNum(a), toNum(b));
        if (node.op === '&') return toStr(a) + toStr(b);
        if (node.op === '=') return toNum(a) === toNum(b) || String(a) === String(b);
        if (node.op === '<>') return !(toNum(a) === toNum(b) || String(a) === String(b));
        if (node.op === '<') return compareVals(a, b) < 0;
        if (node.op === '>') return compareVals(a, b) > 0;
        if (node.op === '<=') return compareVals(a, b) <= 0;
        if (node.op === '>=') return compareVals(a, b) >= 0;
        return ERROR('#值!');
      }
      case 'call': {
        const name = node.name;
        if (name === 'IF') {
          if (node.args.length < 2) return ERROR('#值!');
          const cond = this._evalNode(node.args[0], stack);
          if (isErrorValue(cond)) return cond;
          const truthy = typeof cond === 'string' ? cond.length > 0 : !!toNum(cond);
          if (truthy) return this._evalNode(node.args[1], stack);
          return node.args[2] ? this._evalNode(node.args[2], stack) : false;
        }
        const values = [];
        for (const arg of node.args) {
          if (arg.k === 'range') {
            const r = arg;
            if (r.c2 - r.c1 > 400 || r.r2 - r.r1 > 2000) return ERROR('#引用!');
            for (let rr = r.r1; rr <= r.r2; rr++) {
              for (let cc = r.c1; cc <= r.c2; cc++) {
                const a = makeAddress(cc, rr);
                const raw = this.cells[a];
                if (raw === undefined) continue;
                const v = this.evaluate(a, stack);
                if (isErrorValue(v)) return v;
                values.push(v);
                this.lastOpCount++;
              }
            }
          } else {
            const v = this._evalNode(arg, stack);
            if (isErrorValue(v)) return v;
            values.push(v);
          }
        }
        const nums = values.filter((v) => typeof v === 'number').map((v) => v);
        switch (name) {
          case 'SUM': return nums.reduce((s, v) => s + v, 0);
          case 'AVERAGE': case 'AVG': if (!nums.length) return ERROR('#DIV/0!'); return nums.reduce((s, v) => s + v, 0) / nums.length;
          case 'MIN': return nums.length ? Math.min(...nums) : 0;
          case 'MAX': return nums.length ? Math.max(...nums) : 0;
          case 'COUNT': return values.filter((v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)))).length;
          case 'ROUND': { const d = node.args[1] ? toNum(this._evalNode(node.args[1], stack)) : 0; const p = Math.pow(10, d); return Math.round(toNum(values[0]) * p) / p; }
          case 'ABS': return Math.abs(toNum(values[0]));
          case 'INT': return Math.floor(toNum(values[0]));
          default: return ERROR('#语法!');
        }
      }
      default: return ERROR('#语法!');
    }
  }
  value(addr) {
    const p = parseAddress(addr); if (!p) return '';
    return this.evaluate(p.address, []);
  }
  display(addr) {
    const p = parseAddress(addr);
    if (!p) return '';
    const raw = this.cells[p.address];
    if (raw === undefined || raw === '') return '';
    const v = this.value(addr);
    if (isErrorValue(v)) return v.__error;
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) return '#NUM!';
      return String(Math.round(v * 1e10) / 1e10);
    }
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    return v == null ? '' : String(v);
  }
  rangeValues(c1, r1, c2, r2) {
    const vals = [];
    for (let r = r1; r <= r2; r++) {
      const row = [];
      for (let c = c1; c <= c2; c++) {
        const v = this.value(makeAddress(c, r));
        row.push(isErrorValue(v) ? v.__error : (v === undefined || v === null ? '' : v));
      }
      vals.push(row);
    }
    return vals;
  }
  usedRange() {
    let maxC = 0, maxR = 1;
    for (const a of Object.keys(this.cells)) {
      const p = parseAddress(a);
      if (p) { maxC = Math.max(maxC, p.c); maxR = Math.max(maxR, p.r); }
    }
    return { c1: 0, r1: 1, c2: Math.max(maxC, 3), r2: Math.max(maxR, 4) };
  }
}

// Shift relative references in a formula when copying by (dc, dr). Supports
// $A$1 absolute anchors and skips string literals.
export function shiftFormula(formula, dc, dr) {
  if (typeof formula !== 'string' || !formula.startsWith('=')) return formula;
  let out = '', i = 1;
  const src = formula;
  while (i < src.length) {
    if (src[i] === '"') {
      out += src[i++];
      while (i < src.length) { out += src[i]; if (src[i] === '"' && src[i + 1] === '"') { out += src[++i]; i++; continue; } if (src[i] === '"') { i++; break; } i++; }
      continue;
    }
    const m = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)/.exec(src.slice(i));
    if (m && (i === 0 || !/[A-Za-z0-9_]/.test(src[i - 1]))) {
      const absC = m[1] === '$', absR = m[3] === '$';
      const c = colIndex(m[2]), r = parseInt(m[4], 10);
      if (c >= 0 && r >= 1) {
        const nc = absC ? c : c + dc, nr = absR ? r : r + dr;
        if (nc < 0 || nr < 1) { out += '#REF!'; } else out += `${absC ? '$' : ''}${colName(nc)}${absR ? '$' : ''}${nr}`;
        i += m[0].length;
        continue;
      }
    }
    out += src[i++];
  }
  return '=' + out;
}

export function parseTSV(text) {
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  const s = String(text ?? '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false; }
      else cell += ch;
    } else if (ch === '"' && cell === '') inQuotes = true;
    else if (ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch === '\r') { /* skip */ }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.length ? rows : [['']];
}
export function toTSV(rows) {
  return rows.map((r) => r.map((v) => {
    const s = v == null ? '' : String(v);
    return /[\t\n\r"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join('\t')).join('\n');
}
