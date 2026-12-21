import { parseAddress, addressOf, rangeAddresses, columnName } from './utils.js';

class FormulaParser {
  constructor(text) { this.text = String(text); this.pos = 0; }
  peek() { return this.text[this.pos]; }
  skip() { while (/\s/.test(this.peek() || '')) this.pos++; }
  parse() { const value = this.expression(); this.skip(); if (this.pos < this.text.length) throw new Error(`公式多余内容：${this.text.slice(this.pos)}`); return value; }
  expression() { let v = this.term(); while (true) { this.skip(); const c = this.peek(); if (c !== '+' && c !== '-') return v; this.pos++; v = c === '+' ? v + this.term() : v - this.term(); } }
  term() { let v = this.factor(); while (true) { this.skip(); const c = this.peek(); if (c !== '*' && c !== '/') return v; this.pos++; const r = this.factor(); if (c === '/' && Number(r) === 0) throw new Error('除零错误'); v = c === '*' ? v * r : v / r; } }
  factor() {
    this.skip(); const c = this.peek();
    if (c === '+') { this.pos++; return this.factor(); }
    if (c === '-') { this.pos++; return -this.factor(); }
    if (c === '(') { this.pos++; const v = this.expression(); this.skip(); if (this.peek() !== ')') throw new Error('缺少右括号'); this.pos++; return v; }
    if (c === '"' || c === "'") {
      const quote = c; let value = ''; this.pos++;
      while (this.pos < this.text.length && this.text[this.pos] !== quote) value += this.text[this.pos++];
      if (this.text[this.pos] !== quote) throw new Error('字符串未闭合'); this.pos++; return value;
    }
    const rest = this.text.slice(this.pos);
    const ref = rest.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?/i);
    if (ref) {
      if (!parseAddress(`${ref[1]}${ref[2]}`) || (ref[3] && !parseAddress(`${ref[3]}${ref[4]}`))) throw new Error('无效单元格引用');
      this.pos += ref[0].length;
      if (ref[3]) return rangeAddresses(`${ref[1]}${ref[2]}:${ref[3]}${ref[4]}`).map((addr) => this.resolve(addr));
      return this.resolve(`${ref[1]}${ref[2]}`);
    }
    const num = rest.match(/^(?:\d+\.\d*|\d*\.\d+|\d+)/);
    if (num) { this.pos += num[0].length; return Number(num[0]); }
    const id = rest.match(/^([A-Za-z_][\w]*)/);
    if (id) {
      this.pos += id[0].length; this.skip();
      if (this.peek() === '(') {
        this.pos++; const args = [];
        if (this.peek() !== ')') { do { args.push(this.expression()); this.skip(); } while (this.peek() === ',' && this.pos++); }
        if (this.peek() !== ')') throw new Error('函数缺少右括号'); this.pos++;
        if (id[1].toUpperCase() === 'SUM') return args.flat(Infinity).reduce((sum, v) => sum + (Number(v) || 0), 0);
        throw new Error(`未知函数：${id[1]}`);
      }
      throw new Error(`未知名称：${id[1]}`);
    }
    throw new Error(`无法解析公式位置 ${this.pos + 1}`);
  }
  resolve(address) { return this.context.cell(address.toUpperCase(), this.stack || []); }
}

export class SheetModel {
  constructor(data = {}) {
    this.cells = { ...(data.cells || {}) };
    this.formats = { ...(data.formats || {}) };
    this.title = data.title || '未命名工作簿';
    this.errors = new Map();
    this.values = new Map();
    this.version = 0;
    this.recalculate();
  }
  cell(address, stack = []) {
    const addr = address.toUpperCase();
    if (this.values.has(addr)) return this.values.get(addr);
    if (stack.includes(addr)) { const err = `循环依赖：${[...stack.slice(stack.indexOf(addr)), addr].join(' → ')}`; this.errors.set(addr, err); throw new Error(err); }
    const raw = this.cells[addr] ?? '';
    try {
      let value;
      if (typeof raw === 'string' && raw.startsWith('=')) {
        const parser = new FormulaParser(raw.slice(1)); parser.context = this; parser.stack = [...stack, addr]; value = parser.parse();
      } else if (raw === '') value = '';
      else if (typeof raw === 'number') value = raw;
      else if (/^-?\d+(\.\d+)?$/.test(String(raw).trim())) value = Number(raw);
      else value = raw;
      this.values.set(addr, value); this.errors.delete(addr); return value;
    } catch (e) { this.errors.set(addr, e.message); throw e; }
  }
  recalculate() {
    this.values.clear(); this.errors.clear();
    const addresses = new Set(Object.keys(this.cells));
    for (const m of Object.values(this.cells).join(' ').matchAll(/\b[A-Z]+\d+\b/g)) addresses.add(m[0]);
    for (const addr of addresses) { try { this.cell(addr); } catch {} }
    this.version++;
    return this.errors;
  }
  set(address, value) { this.cells[address.toUpperCase()] = value; this.formats[address.toUpperCase()] = this.formats[address.toUpperCase()] || {}; this.recalculate(); }
  remove(address) { delete this.cells[address.toUpperCase()]; this.recalculate(); }
  snapshot() { return { cells: { ...this.cells }, formats: JSON.parse(JSON.stringify(this.formats)) }; }
  restore(snapshot) { this.cells = { ...snapshot.cells }; this.formats = JSON.parse(JSON.stringify(snapshot.formats || {})); this.recalculate(); }
  serialize() { return { format: 'nested-sheet-1', title: this.title, ...this.snapshot() }; }
  rangeValues(range) {
    const addresses = rangeAddresses(range);
    const rows = [];
    for (const addr of addresses) {
      let value;
      try { value = this.cell(addr); } catch { value = this.errors.get(addr) || '#ERROR'; }
      rows.push({ address: addr, value });
    }
    return rows;
  }
  shiftFormula(formula, dc, dr) {
    return String(formula).replace(/(\$?[A-Z]+)(\$?\d+)/g, (all, col, row) => {
      const p = parseAddress(col.replace('$', '') + row.replace('$', ''));
      return `${col.startsWith('$') ? col : columnName(p.col + dc)}${row.startsWith('$') ? row : p.row + dr + 1}`;
    });
  }
}
