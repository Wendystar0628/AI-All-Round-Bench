/* 电子表格引擎：单工作表、公式（四则、括号、单元格与区域引用、SUM 等）、依赖重算、错误反馈、撤销与重做。*/
(function (G) {
'use strict';
const MAXR = 100, MAXC = 26;
function colName(i) { return String.fromCharCode(65 + i); }
function colIndex(s) { return s.toUpperCase().charCodeAt(0) - 65; }
function parseAddr(a) { const m = /^\$?([A-Za-z])\$?(\d+)$/.exec(a); if (!m) return null; const c = colIndex(m[1]), r = parseInt(m[2], 10) - 1; if (c < 0 || c >= MAXC || r < 0 || r >= MAXR) return null; return { c, r }; }
function addr(c, r) { return colName(c) + (r + 1); }
function parseRange(s) { const p = s.split(':'); const a = parseAddr(p[0].trim()); const b = parseAddr((p[1] || p[0]).trim()); if (!a || !b) return null; return { c0: Math.min(a.c, b.c), r0: Math.min(a.r, b.r), c1: Math.max(a.c, b.c), r1: Math.max(a.r, b.r) }; }

class FormulaError extends Error { constructor(code) { super(code); this.code = code; } }

class Sheet {
  constructor() { this.raw = new Map(); this.fmt = new Map(); this.cache = null; this.cost = 0; this.undoS = []; this.redoS = []; this.version = 0; }
  getRaw(a) { return this.raw.has(a) ? this.raw.get(a) : ''; }
  getFmt(a) { return this.fmt.get(a) || null; }
  // ---- 单元格设置（不入撤销栈；撤销栈由 commit 管理）
  setRaw(a, text) { if (text === '' || text == null) this.raw.delete(a); else this.raw.set(a, String(text)); this.cache = null; }
  setFmt(a, f) { if (!f || !Object.keys(f).length) this.fmt.delete(a); else this.fmt.set(a, f); }
  // 一次提交：多个单元格改动作为一步（可撤销/重做）
  commit(changes) {
    const rec = []; for (const ch of changes) { const old = this.getRaw(ch.addr); const oldF = this.getFmt(ch.addr); rec.push({ addr: ch.addr, old, oldF: oldF ? Object.assign({}, oldF) : null, nw: ch.raw !== undefined ? ch.raw : old, nwF: ch.fmt !== undefined ? ch.fmt : oldF }); }
    for (const r of rec) { this.setRaw(r.addr, r.nw); if (r.nwF !== undefined) this.setFmt(r.addr, r.nwF ? Object.assign({}, r.nwF) : null); }
    this.undoS.push(rec); if (this.undoS.length > 200) this.undoS.shift(); this.redoS = []; this.version++; this.recalc(); return rec.length;
  }
  undo() { const rec = this.undoS.pop(); if (!rec) return false; for (const r of rec) { this.setRaw(r.addr, r.old); this.setFmt(r.addr, r.oldF); } this.redoS.push(rec); this.version++; this.recalc(); return true; }
  redo() { const rec = this.redoS.pop(); if (!rec) return false; for (const r of rec) { this.setRaw(r.addr, r.nw); this.setFmt(r.addr, r.nwF); } this.undoS.push(rec); this.version++; this.recalc(); return true; }
  // ---- 重算
  recalc() { this.cache = new Map(); this.cost = 0; for (const a of this.raw.keys()) this.value(a); return this.cost; }
  value(a) { // 返回 {v: 数值|字符串|null, err: 错误码|null}
    if (!this.cache) this.cache = new Map(); const hit = this.cache.get(a); if (hit) { if (hit === 'busy') return { v: null, err: '#CIRC!' }; return hit; }
    const raw = this.getRaw(a); this.cost += 1; let res;
    if (raw === '') res = { v: null, err: null };
    else if (raw[0] === '=') { this.cache.set(a, 'busy'); try { res = { v: this.evalFormula(raw.substring(1)), err: null }; } catch (e) { res = { v: null, err: e instanceof FormulaError ? e.code : '#ERR!' }; } }
    else { const n = Number(raw); res = (raw.trim() !== '' && !Number.isNaN(n)) ? { v: n, err: null } : { v: raw, err: null }; }
    this.cache.set(a, res); return res;
  }
  display(a) { const r = this.value(a); if (r.err) return r.err; if (r.v == null) return ''; if (typeof r.v === 'number') { const x = Math.round(r.v * 1e9) / 1e9; return String(x); } return String(r.v); }
  // ---- 公式解析与求值（递归下降）
  evalFormula(src) {
    const toks = []; const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|(\$?[A-Za-z]\$?\d+(?::\$?[A-Za-z]\$?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|"([^"]*)"|(<=|>=|<>|[-+*/^(),:<>=&]))/y; let p = 0;
    while (p < src.length) { re.lastIndex = p; const m = re.exec(src); if (!m) { if (/^\s*$/.test(src.substring(p))) break; throw new FormulaError('#ERR!'); } p = re.lastIndex; if (m[1] !== undefined) toks.push({ t: 'n', v: parseFloat(m[1]) }); else if (m[2] !== undefined) toks.push({ t: 'r', v: m[2] }); else if (m[3] !== undefined) toks.push({ t: 'f', v: m[3].toUpperCase() }); else if (m[4] !== undefined) toks.push({ t: 's', v: m[4] }); else toks.push({ t: 'p', v: m[5] }); }
    let i = 0; const me = this; const peek = () => toks[i]; const isP = (v) => toks[i] && toks[i].t === 'p' && toks[i].v === v;
    const num = (x) => { if (x == null) return 0; if (typeof x === 'number') return x; const n = Number(x); if (x !== '' && !Number.isNaN(n)) return n; throw new FormulaError('#VALUE!'); };
    const cellVal = (ad) => { const pa = parseAddr(ad); if (!pa) throw new FormulaError('#REF!'); const r = me.value(addr(pa.c, pa.r)); if (r.err) throw new FormulaError(r.err); return r.v; };
    const rangeVals = (rs) => { const rg = parseRange(rs); if (!rg) throw new FormulaError('#REF!'); const out = []; for (let r = rg.r0; r <= rg.r1; r++) for (let c = rg.c0; c <= rg.c1; c++) { const v = me.value(addr(c, r)); me.cost++; if (v.err) throw new FormulaError(v.err); out.push(v.v); } return out; };
    function expr() { let l = cmp(); return l; }
    function cmp() { let l = add(); while (peek() && peek().t === 'p' && ['<', '>', '=', '<=', '>=', '<>'].includes(peek().v)) { const o = toks[i++].v; const r = add(); const a = num(l), b = num(r); l = o === '<' ? +(a < b) : o === '>' ? +(a > b) : o === '=' ? +(a === b) : o === '<=' ? +(a <= b) : o === '>=' ? +(a >= b) : +(a !== b); } return l; }
    function add() { let l = mul(); while (isP('+') || isP('-') || isP('&')) { const o = toks[i++].v; const r = mul(); if (o === '&') l = String(l == null ? '' : l) + String(r == null ? '' : r); else l = o === '+' ? num(l) + num(r) : num(l) - num(r); } return l; }
    function mul() { let l = unary(); while (isP('*') || isP('/')) { const o = toks[i++].v; const r = unary(); if (o === '*') l = num(l) * num(r); else { const d = num(r); if (d === 0) throw new FormulaError('#DIV/0!'); l = num(l) / d; } } return l; }
    function unary() { if (isP('-')) { i++; return -num(unary()); } if (isP('+')) { i++; return num(unary()); } return pow(); }
    function pow() { const b = prim(); if (isP('^')) { i++; return Math.pow(num(b), num(unary())); } return b; }
    function args() { const out = []; if (isP(')')) return out; for (;;) { const t = peek(); if (t && t.t === 'r' && t.v.includes(':')) { i++; out.push({ range: rangeVals(t.v) }); } else out.push(expr()); if (isP(',')) { i++; continue; } break; } return out; }
    function prim() {
      const t = toks[i++]; if (!t) throw new FormulaError('#ERR!');
      if (t.t === 'n') return t.v; if (t.t === 's') return t.v;
      if (t.t === 'p' && t.v === '(') { const v = expr(); if (!isP(')')) throw new FormulaError('#ERR!'); i++; return v; }
      if (t.t === 'r') { if (t.v.includes(':')) throw new FormulaError('#VALUE!'); return cellVal(t.v); }
      if (t.t === 'f') {
        if (!isP('(')) throw new FormulaError(/^[A-Z]+d+$/.test(t.v) ? '#REF!' : '#NAME?'); i++; const a = args(); if (!isP(')')) throw new FormulaError('#ERR!'); i++;
        const flat = []; for (const x of a) { if (x && x.range) { for (const v of x.range) if (typeof v === 'number') flat.push(v); } else flat.push(num(x)); }
        switch (t.v) {
          case 'SUM': return flat.reduce((s, x) => s + x, 0); case 'AVERAGE': if (!flat.length) throw new FormulaError('#DIV/0!'); return flat.reduce((s, x) => s + x, 0) / flat.length;
          case 'MIN': return flat.length ? Math.min(...flat) : 0; case 'MAX': return flat.length ? Math.max(...flat) : 0; case 'COUNT': return flat.length;
          case 'ABS': return Math.abs(flat[0]); case 'ROUND': return Math.round(flat[0] * Math.pow(10, flat[1] || 0)) / Math.pow(10, flat[1] || 0);
          default: throw new FormulaError('#NAME?');
        }
      }
      throw new FormulaError('#ERR!');
    }
    const v = expr(); if (i < toks.length) throw new FormulaError('#ERR!'); return v;
  }
  // ---- 序列化
  toJSON() { const cells = {}; for (const [a, r] of this.raw) cells[a] = { r }; for (const [a, f] of this.fmt) { cells[a] = cells[a] || { r: '' }; Object.assign(cells[a], f); } return JSON.stringify({ format: 'nos-sheet/1', rows: MAXR, cols: MAXC, cells }); }
  static fromJSON(text) {
    const o = JSON.parse(text); if (o.format !== 'nos-sheet/1') throw new Error('不是 nos-sheet/1 工作簿'); const s = new Sheet();
    for (const a in o.cells) { const c = o.cells[a]; if (c.r !== '' && c.r != null) s.raw.set(a, String(c.r)); const f = {}; for (const k of ['b', 'al', 'bg', 'fg']) if (c[k] != null) f[k] = c[k]; if (Object.keys(f).length) s.fmt.set(a, f); }
    s.recalc(); return s;
  }
  rangeValues(rg) { const rows = []; for (let r = rg.r0; r <= rg.r1; r++) { const row = []; for (let c = rg.c0; c <= rg.c1; c++) { const v = this.value(addr(c, r)); this.cost++; row.push(v.err ? v.err : (v.v == null ? '' : v.v)); } rows.push(row); } return rows; }
}
G.NOSSheet = { Sheet, MAXR, MAXC, colName, colIndex, parseAddr, parseRange, addr };
if (typeof module !== 'undefined' && module.exports) module.exports = G.NOSSheet;
})(typeof globalThis !== 'undefined' ? globalThis : window);
