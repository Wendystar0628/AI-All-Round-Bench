// 工作簿模型与公式：加减乘除、乘方、括号、单元格与区域引用、SUM 等函数；
// 除零、无效引用、循环引用分别报错。

export const COLS = 26;
export const ROWS = 100;
export const colName = (c) => String.fromCharCode(65 + c);
export const addr = (c, r) => colName(c) + (r + 1);
export function parseAddr(a) {
  const m = /^([A-Z])(\d+)$/.exec(a);
  if (!m) return null;
  const c = m[1].charCodeAt(0) - 65, r = Number(m[2]) - 1;
  return r >= 0 && r < ROWS ? { c, r } : null;
}

export class SheetError {
  constructor(code, text) { this.code = code; this.text = text; }
  toString() { return this.code; }
}
const E = {
  div0: () => new SheetError('#DIV/0!', '除数为零'),
  ref: () => new SheetError('#REF!', '无效引用'),
  cycle: () => new SheetError('#CYCLE!', '循环引用'),
  value: () => new SheetError('#VALUE!', '参与运算的内容不是数值'),
  name: () => new SheetError('#NAME?', '无法识别的名称'),
  syntax: () => new SheetError('#ERROR!', '公式写法错误'),
};

const TOKEN = /\s*(?:(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+)|"((?:[^"]|"")*)"|(#REF!)|(\$?[A-Za-z]+\$?\d+)|([A-Za-z_][A-Za-z_0-9]*)|(<=|>=|<>|[-+*/^(),:%=<>&]))/y;

function tokenize(src) {
  const out = [];
  TOKEN.lastIndex = 0;
  const s = src.trimEnd();
  while (TOKEN.lastIndex < s.length) {
    const m = TOKEN.exec(s);
    if (!m) throw E.syntax();
    if (m[1] !== undefined) out.push({ t: 'num', v: Number(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'str', v: m[2].replace(/""/g, '"') });
    else if (m[3] !== undefined) out.push({ t: 'badref' });
    else if (m[4] !== undefined) out.push({ t: 'ref', v: m[4].toUpperCase() });
    else if (m[5] !== undefined) out.push({ t: 'name', v: m[5].toUpperCase() });
    else out.push({ t: 'op', v: m[6] });
  }
  return out;
}

function refNode(text) {
  const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(text);
  if (!m || m[1].length > 1) return { k: 'err', e: E.ref() };
  const c = m[1].charCodeAt(0) - 65, r = Number(m[2]) - 1;
  if (r < 0 || r >= ROWS) return { k: 'err', e: E.ref() };
  return { k: 'ref', c, r };
}

export function parseFormula(src) {
  const toks = tokenize(src);
  let i = 0;
  const peek = () => toks[i];
  const isOp = (v) => toks[i] && toks[i].t === 'op' && toks[i].v === v;
  const expect = (v) => { if (!isOp(v)) throw E.syntax(); i++; };
  const cmp = () => {
    let l = concat();
    while (peek() && peek().t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(peek().v)) {
      const op = toks[i++].v;
      l = { k: 'bin', op, l, r: concat() };
    }
    return l;
  };
  const concat = () => {
    let l = additive();
    while (isOp('&')) { i++; l = { k: 'bin', op: '&', l, r: additive() }; }
    return l;
  };
  const additive = () => {
    let l = term();
    while (isOp('+') || isOp('-')) { const op = toks[i++].v; l = { k: 'bin', op, l, r: term() }; }
    return l;
  };
  const term = () => {
    let l = power();
    while (isOp('*') || isOp('/')) { const op = toks[i++].v; l = { k: 'bin', op, l, r: power() }; }
    return l;
  };
  const power = () => {
    let l = unary();
    while (isOp('^')) { i++; l = { k: 'bin', op: '^', l, r: unary() }; }
    return l;
  };
  const unary = () => {
    if (isOp('-')) { i++; return { k: 'neg', v: unary() }; }
    if (isOp('+')) { i++; return unary(); }
    let v = primary();
    while (isOp('%')) { i++; v = { k: 'bin', op: '/', l: v, r: { k: 'num', v: 100 } }; }
    return v;
  };
  const primary = () => {
    const t = toks[i++];
    if (!t) throw E.syntax();
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'str') return { k: 'str', v: t.v };
    if (t.t === 'badref') return { k: 'err', e: E.ref() };
    if (t.t === 'ref') {
      const a = refNode(t.v);
      if (isOp(':')) {
        i++;
        const t2 = toks[i++];
        if (!t2 || (t2.t !== 'ref' && t2.t !== 'badref')) throw E.syntax();
        const b = t2.t === 'ref' ? refNode(t2.v) : { k: 'err', e: E.ref() };
        if (a.k === 'err' || b.k === 'err') return { k: 'err', e: E.ref() };
        return { k: 'range', a, b };
      }
      return a;
    }
    if (t.t === 'name') {
      if (!isOp('(')) throw E.name();
      i++;
      const args = [];
      if (!isOp(')')) {
        do { args.push(cmp()); } while (isOp(',') && ++i);
      }
      expect(')');
      return { k: 'call', name: t.v, args };
    }
    if (t.t === 'op' && t.v === '(') {
      const v = cmp();
      expect(')');
      return v;
    }
    throw E.syntax();
  };
  const ast = cmp();
  if (i !== toks.length) throw E.syntax();
  return ast;
}

// 把公式里的相对引用平移 (dc, dr)；移出表格的引用变为 #REF!
export function shiftFormula(text, dc, dr) {
  if (!text.startsWith('=')) return text;
  return text.replace(/"(?:[^"]|"")*"|(\$?)([A-Za-z])(\$?)(\d+)(?![A-Za-z0-9_(])/g, (m, fc, col, fr, row) => {
    if (col === undefined) return m;
    let c = col.toUpperCase().charCodeAt(0) - 65, r = Number(row) - 1;
    if (!fc) c += dc;
    if (!fr) r += dr;
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return '#REF!';
    return fc + colName(c) + fr + (r + 1);
  });
}

const asNumber = (v) => {
  if (v instanceof SheetError) throw v;
  if (v === '' || v === null || v === undefined) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = Number(String(v).replace(/,/g, ''));
  if (String(v).trim() !== '' && Number.isFinite(n)) return n;
  throw E.value();
};

export class Sheet {
  constructor() {
    this.cells = new Map(); // 地址 → {v, b, i, al, bg, dec}
    this.cache = new Map();
    this.work = 0;
  }

  raw(a) { return this.cells.get(a)?.v ?? ''; }

  set(a, cell) {
    if (!cell || (cell.v === '' && !cell.b && !cell.i && !cell.al && !cell.bg && cell.dec === undefined)) this.cells.delete(a);
    else this.cells.set(a, cell);
    this.cache.clear();
  }

  value(a, stack = new Set()) {
    if (this.cache.has(a)) return this.cache.get(a);
    const raw = this.raw(a);
    let out;
    if (typeof raw === 'string' && raw.startsWith('=') && raw.length > 1) {
      if (stack.has(a)) return E.cycle();
      stack.add(a);
      this.work += 4;
      try {
        out = this.evaluate(parseFormula(raw.slice(1)), stack);
        if (typeof out === 'number' && !Number.isFinite(out)) out = E.value();
      } catch (e) {
        out = e instanceof SheetError ? e : E.syntax();
      }
      stack.delete(a);
    } else {
      this.work += 1;
      const n = Number(raw);
      out = raw !== '' && String(raw).trim() !== '' && Number.isFinite(n) ? n : raw;
    }
    this.cache.set(a, out);
    return out;
  }

  evaluate(n, stack) {
    this.work += 1;
    switch (n.k) {
      case 'num': case 'str': return n.v;
      case 'err': throw n.e;
      case 'ref': {
        const v = this.value(addr(n.c, n.r), stack);
        if (v instanceof SheetError) throw v;
        return v === '' ? 0 : v;
      }
      case 'range': throw E.value();
      case 'neg': return -asNumber(this.evaluate(n.v, stack));
      case 'bin': {
        const l = this.evaluate(n.l, stack), r = this.evaluate(n.r, stack);
        if (n.op === '&') return String(l) + String(r);
        if (n.op === '=') return l === r ? 1 : 0;
        if (n.op === '<>') return l !== r ? 1 : 0;
        const a = asNumber(l), b = asNumber(r);
        switch (n.op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/': if (b === 0) throw E.div0(); return a / b;
          case '^': return a ** b;
          case '<': return a < b ? 1 : 0;
          case '>': return a > b ? 1 : 0;
          case '<=': return a <= b ? 1 : 0;
          case '>=': return a >= b ? 1 : 0;
          default: throw E.syntax();
        }
      }
      case 'call': {
        const nums = [];
        for (const arg of n.args) {
          if (arg.k === 'range') {
            const c1 = Math.min(arg.a.c, arg.b.c), c2 = Math.max(arg.a.c, arg.b.c);
            const r1 = Math.min(arg.a.r, arg.b.r), r2 = Math.max(arg.a.r, arg.b.r);
            for (let r = r1; r <= r2; r++) {
              for (let c = c1; c <= c2; c++) {
                const v = this.value(addr(c, r), stack);
                if (v instanceof SheetError) throw v;
                if (typeof v === 'number') nums.push(v);
              }
            }
          } else {
            nums.push(asNumber(this.evaluate(arg, stack)));
          }
        }
        this.work += nums.length;
        switch (n.name) {
          case 'SUM': return nums.reduce((s, v) => s + v, 0);
          case 'AVERAGE': if (!nums.length) throw E.div0(); return nums.reduce((s, v) => s + v, 0) / nums.length;
          case 'MIN': return nums.length ? Math.min(...nums) : 0;
          case 'MAX': return nums.length ? Math.max(...nums) : 0;
          case 'COUNT': return nums.length;
          case 'ROUND': return Math.round((nums[0] || 0) * 10 ** (nums[1] || 0)) / 10 ** (nums[1] || 0);
          case 'ABS': return Math.abs(nums[0] || 0);
          default: throw E.name();
        }
      }
      default: throw E.syntax();
    }
  }

  display(a) {
    const v = this.value(a);
    if (v instanceof SheetError) return v.code;
    const cell = this.cells.get(a);
    if (typeof v === 'number') {
      if (cell?.dec !== undefined) return v.toFixed(cell.dec);
      return String(Math.round(v * 1e10) / 1e10);
    }
    return String(v);
  }

  serialize() {
    return JSON.stringify({ format: 'nos-sheet-1', cells: Object.fromEntries(this.cells) }, null, 1);
  }

  static parse(text) {
    const s = new Sheet();
    if (!text || !text.trim()) return s;
    const d = JSON.parse(text);
    if (d.format !== 'nos-sheet-1') throw new Error('不是工作簿文件');
    for (const k in d.cells) if (parseAddr(k)) s.cells.set(k, d.cells[k]);
    return s;
  }
}
