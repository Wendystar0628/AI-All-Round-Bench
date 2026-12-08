/* NS 引导编译器（宿主实现）。仅用于构建期生成首个编译器镜像，以及开发期对照检查；
   运行时系统内使用的是用 NS 写成的 /System/compiler.ns（可在系统内修改并自举）。*/
(function (G) {
'use strict';
const OP = { K:1, NIL:2, TRUE:3, FALSE:4, LL:5, SL:6, LG:7, SG:8, POP:9, ADD:10, SUB:11, MUL:12, DIV:13, MOD:14, NEG:15, NOT:16,
  EQ:17, NE:18, LT:19, LE:20, GT:21, GE:22, JMP:23, JF:24, JT:25, JFK:26, JTK:27, IDX:28, SIDX:29, ARR:30, MAP:31, CALL:32, CALLB:33, RET:34, RETN:35, DUP:36 };
const KW = { let:1, fn:1, if:1, else:1, while:1, for:1, break:1, continue:1, return:1, include:1, true:1, false:1, nil:1 };

function preprocess(src, readFile, seen, depth) {
  seen = seen || {}; depth = depth || 0;
  if (depth > 12) throw new Error('include 嵌套过深');
  const lines = src.split('\n'); const out = [];
  for (const ln of lines) {
    const m = /^\s*include\s+"([^"]+)"\s*;?\s*$/.exec(ln);
    if (m) {
      if (seen[m[1]]) continue; seen[m[1]] = 1;
      const t = readFile(m[1]); if (typeof t !== 'string') throw new Error('include 找不到文件: ' + m[1]);
      out.push(preprocess(t, readFile, seen, depth + 1));
    } else out.push(ln);
  }
  return out.join('\n');
}

function lex(src) {
  const T = []; let i = 0, line = 1; const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if ((c >= '0' && c <= '9') || (c === '.' && src[i + 1] >= '0' && src[i + 1] <= '9' && false)) {
      let j = i; while (j < n && src[j] >= '0' && src[j] <= '9') j++;
      if (src[j] === '.' && src[j + 1] >= '0' && src[j + 1] <= '9') { j++; while (j < n && src[j] >= '0' && src[j] <= '9') j++; }
      if ((src[j] === 'e' || src[j] === 'E') && ((src[j + 1] >= '0' && src[j + 1] <= '9') || ((src[j + 1] === '-' || src[j + 1] === '+') && src[j + 2] >= '0' && src[j + 2] <= '9'))) { j += 2; while (j < n && src[j] >= '0' && src[j] <= '9') j++; }
      T.push(['n', parseFloat(src.substring(i, j)), line]); i = j; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, s = '';
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') { j++; const e = src[j]; s += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e === '0' ? '\0' : e; j++; }
        else { if (src[j] === '\n') line++; s += src[j]; j++; }
      }
      if (j >= n) throw new Error('第' + line + '行: 字符串未结束');
      T.push(['s', s, line]); i = j + 1; continue;
    }
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c > '\u007f') {
      let j = i; while (j < n && ((src[j] >= 'a' && src[j] <= 'z') || (src[j] >= 'A' && src[j] <= 'Z') || src[j] === '_' || (src[j] >= '0' && src[j] <= '9') || src[j] > '\u007f')) j++;
      const w = src.substring(i, j); T.push([KW[w] ? 'k' : 'i', w, line]); i = j; continue;
    }
    const two = src.substr(i, 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||' || two === '+=' || two === '-=' || two === '*=' || two === '/=' || two === '%=') { T.push(['p', two, line]); i += 2; continue; }
    if ('+-*/%<>=!(){}[],;.:?'.indexOf(c) >= 0) { T.push(['p', c, line]); i++; continue; }
    throw new Error('第' + line + '行: 非法字符 ' + c);
  }
  T.push(['e', '', line]);
  return T;
}

function compile(src, opts) {
  opts = opts || {};
  if (opts.readFile) src = preprocess(src, opts.readFile);
  const T = lex(src); let tp = 0;
  const consts = [], cmap = Object.create(null);
  const gnames = [], gmap = Object.create(null);
  const funcs = [], fmap = Object.create(null);
  const lines = []; const warn = [];
  // 预扫描函数名
  for (let i = 0; i < T.length - 1; i++) if (T[i][0] === 'k' && T[i][1] === 'fn' && T[i + 1][0] === 'i') {
    if (fmap[T[i + 1][1]] !== undefined) throw new Error('第' + T[i][2] + '行: 函数重复定义 ' + T[i + 1][1]);
    fmap[T[i + 1][1]] = funcs.length; funcs.push([T[i + 1][1], 0, 0, 0]);
  }
  let cur = [], curLines = [], inFn = false, locals = null, nlocals = 0, loops = [];
  const builtinsUsed = {};

  const fail = (m) => { throw new Error('第' + T[tp][2] + '行: ' + m + '（遇到 ' + (T[tp][1] === '' ? '文件结尾' : T[tp][1]) + '）'); };
  const peek = () => T[tp], isP = (v) => T[tp][0] === 'p' && T[tp][1] === v, isK = (v) => T[tp][0] === 'k' && T[tp][1] === v;
  const adv = () => T[tp++];
  const expectP = (v) => { if (!isP(v)) fail('需要 ' + v); tp++; };
  const emit = (op, a, b) => { cur.push(op); if (a !== undefined) cur.push(a); if (b !== undefined) cur.push(b); };
  const constIdx = (v) => { const key = (typeof v === 'string' ? 's:' : 'n:') + v; let k = cmap[key]; if (k === undefined) { k = consts.length; consts.push(v); cmap[key] = k; } return k; };
  const gidx = (name) => { let g = gmap[name]; if (g === undefined) { g = gnames.length; gnames.push(name); gmap[name] = g; } return g; };
  const jump = (op) => { cur.push(op); cur.push(0); return cur.length - 1; };
  const patch = (j) => { cur[j] = cur.length - (j + 1); };
  const mark = () => { curLines.push(cur.length, T[tp][2]); };

  function loadVar(name) { if (inFn && locals[name] !== undefined) emit(OP.LL, locals[name]); else emit(OP.LG, gidx(name)); }
  function storeVar(name) { if (inFn && locals[name] !== undefined) emit(OP.SL, locals[name]); else emit(OP.SG, gidx(name)); }
  function declVar(name) { if (inFn) { if (locals[name] === undefined) locals[name] = nlocals++; } else gidx(name); }

  function primary() {
    const t = peek();
    if (t[0] === 'n') { adv(); emit(OP.K, constIdx(t[1])); return; }
    if (t[0] === 's') { adv(); emit(OP.K, constIdx(t[1])); return; }
    if (t[0] === 'k') {
      if (t[1] === 'true') { adv(); emit(OP.TRUE); return; }
      if (t[1] === 'false') { adv(); emit(OP.FALSE); return; }
      if (t[1] === 'nil') { adv(); emit(OP.NIL); return; }
      fail('表达式中不能出现关键字');
    }
    if (t[0] === 'i') {
      adv();
      if (isP('(')) { // 调用
        adv(); let argc = 0;
        if (!isP(')')) { for (;;) { expr(); argc++; if (isP(',')) { adv(); continue; } break; } }
        expectP(')');
        const f = fmap[t[1]];
        if (f !== undefined) emit(OP.CALL, f, argc); else { builtinsUsed[t[1]] = t[2]; emit(OP.CALLB, constIdx(t[1]), argc); }
        return;
      }
      loadVar(t[1]); return;
    }
    if (t[0] === 'p') {
      if (t[1] === '(') { adv(); expr(); expectP(')'); return; }
      if (t[1] === '[') { adv(); let n = 0; if (!isP(']')) { for (;;) { expr(); n++; if (isP(',')) { adv(); if (isP(']')) break; continue; } break; } } expectP(']'); emit(OP.ARR, n); return; }
      if (t[1] === '{') {
        adv(); let n = 0;
        if (!isP('}')) {
          for (;;) {
            const kt = peek(); if (kt[0] === 'i' || kt[0] === 's' || kt[0] === 'k') { adv(); emit(OP.K, constIdx(String(kt[1]))); } else if (kt[0] === 'n') { adv(); emit(OP.K, constIdx(String(kt[1]))); } else fail('映射键无效');
            expectP(':'); expr(); n++;
            if (isP(',')) { adv(); if (isP('}')) break; continue; } break;
          }
        }
        expectP('}'); emit(OP.MAP, n); return;
      }
    }
    fail('表达式无效');
  }
  function postfix() {
    primary();
    for (;;) {
      if (isP('[')) { adv(); expr(); expectP(']'); emit(OP.IDX); }
      else if (isP('.')) { adv(); const t = adv(); if (t[0] !== 'i' && t[0] !== 'k') { tp--; fail('需要字段名'); } emit(OP.K, constIdx(t[1])); emit(OP.IDX); }
      else break;
    }
  }
  function unary() {
    if (isP('-')) { adv(); unary(); emit(OP.NEG); return; }
    if (isP('!')) { adv(); unary(); emit(OP.NOT); return; }
    postfix();
  }
  function mul() { unary(); while (isP('*') || isP('/') || isP('%')) { const o = adv()[1]; unary(); emit(o === '*' ? OP.MUL : o === '/' ? OP.DIV : OP.MOD); } }
  function add() { mul(); while (isP('+') || isP('-')) { const o = adv()[1]; mul(); emit(o === '+' ? OP.ADD : OP.SUB); } }
  function cmp() { add(); while (isP('<') || isP('<=') || isP('>') || isP('>=')) { const o = adv()[1]; add(); emit(o === '<' ? OP.LT : o === '<=' ? OP.LE : o === '>' ? OP.GT : OP.GE); } }
  function eq() { cmp(); while (isP('==') || isP('!=')) { const o = adv()[1]; cmp(); emit(o === '==' ? OP.EQ : OP.NE); } }
  function andx() { eq(); const ps = []; while (isP('&&')) { adv(); ps.push(jump(OP.JFK)); eq(); } for (const j of ps) patch(j); }
  function orx() { andx(); const ps = []; while (isP('||')) { adv(); ps.push(jump(OP.JTK)); andx(); } for (const j of ps) patch(j); }
  function expr() {
    orx();
    if (isP('?')) { adv(); const jf = jump(OP.JF); expr(); expectP(':'); const je = jump(OP.JMP); patch(jf); expr(); patch(je); }
  }

  const ASSIGN = { '=': 1, '+=': 1, '-=': 1, '*=': 1, '/=': 1, '%=': 1 };
  function accessorEnd(p) { // 返回访问器之后的 token 下标
    if (T[p][0] === 'p' && T[p][1] === '.') return p + 2;
    let d = 0; let q = p;
    for (;;) { if (T[q][0] === 'p') { if (T[q][1] === '[') d++; else if (T[q][1] === ']') { d--; if (d === 0) return q + 1; } } else if (T[q][0] === 'e') return q; q++; }
  }
  function isAssignStmt() {
    let p = tp + 1;
    for (;;) {
      const t = T[p];
      if (t[0] === 'p' && ASSIGN[t[1]]) return true;
      if (t[0] === 'p' && (t[1] === '[' || t[1] === '.')) { p = accessorEnd(p); continue; }
      return false;
    }
  }
  const BIN = { '+=': OP.ADD, '-=': OP.SUB, '*=': OP.MUL, '/=': OP.DIV, '%=': OP.MOD };
  function assignStmt() {
    const start = tp; const name = adv()[1];
    if (T[tp][0] === 'p' && ASSIGN[T[tp][1]]) {
      const o = adv()[1];
      if (o === '=') { expr(); storeVar(name); }
      else { loadVar(name); expr(); emit(BIN[o]); storeVar(name); }
      return;
    }
    loadVar(name);
    for (;;) {
      const last = (T[accessorEnd(tp)][0] === 'p' && ASSIGN[T[accessorEnd(tp)][1]]);
      if (isP('[')) { adv(); expr(); expectP(']'); } else { adv(); const t = adv(); emit(OP.K, constIdx(t[1])); }
      if (last) break; emit(OP.IDX);
    }
    const o = adv()[1];
    if (o === '=') { expr(); emit(OP.SIDX); return; }
    // 复合赋值：重新求值左侧得到当前值
    const save = tp; tp = start; adv(); loadVar(name);
    for (;;) {
      const last = (T[accessorEnd(tp)][0] === 'p' && ASSIGN[T[accessorEnd(tp)][1]]);
      if (isP('[')) { adv(); expr(); expectP(']'); } else { adv(); const t = adv(); emit(OP.K, constIdx(t[1])); }
      emit(OP.IDX); if (last) break;
    }
    tp = save; expr(); emit(BIN[o]); emit(OP.SIDX);
  }
  function simpleStmt() { // 用于 for 的 init/step：let / 赋值 / 表达式
    if (isK('let')) { letStmt(); return; }
    if (peek()[0] === 'i' && isAssignStmt()) { assignStmt(); return; }
    expr(); emit(OP.POP);
  }
  function letStmt() {
    adv(); const t = adv(); if (t[0] !== 'i') { tp--; fail('需要变量名'); }
    declVar(t[1]);
    if (isP('=')) { adv(); expr(); } else emit(OP.NIL);
    storeVar(t[1]);
  }
  function block() { expectP('{'); while (!isP('}')) { if (peek()[0] === 'e') fail('缺少 }'); stmt(); } adv(); }
  function stmt() {
    const t = peek(); mark();
    if (t[0] === 'k') {
      switch (t[1]) {
        case 'let': letStmt(); expectP(';'); return;
        case 'fn': fnDecl(); return;
        case 'if': {
          adv(); expectP('('); expr(); expectP(')'); const jf = jump(OP.JF); block();
          if (isK('else')) { adv(); const je = jump(OP.JMP); patch(jf); if (isK('if')) stmt(); else block(); patch(je); } else patch(jf);
          return; }
        case 'while': {
          adv(); const top = cur.length; expectP('('); expr(); expectP(')'); const jf = jump(OP.JF);
          const L = { brk: [], cont: [] }; loops.push(L); block(); loops.pop();
          cur.push(OP.JMP); cur.push(top - (cur.length + 1)); patch(jf);
          for (const j of L.brk) patch(j); for (const j of L.cont) cur[j] = top - (j + 1);
          return; }
        case 'for': {
          adv(); expectP('(');
          if (!isP(';')) simpleStmt(); expectP(';');
          const top = cur.length; let jf = -1;
          if (!isP(';')) { expr(); jf = jump(OP.JF); } expectP(';');
          const saved = cur, savedL = curLines; cur = []; curLines = [];
          if (!isP(')')) simpleStmt(); expectP(')');
          const stepBuf = cur; cur = saved; curLines = savedL;
          const L = { brk: [], cont: [] }; loops.push(L); block(); loops.pop();
          const stepPos = cur.length; for (const x of stepBuf) cur.push(x);
          cur.push(OP.JMP); cur.push(top - (cur.length + 1));
          if (jf >= 0) patch(jf);
          for (const j of L.brk) patch(j); for (const j of L.cont) cur[j] = stepPos - (j + 1);
          return; }
        case 'break': { adv(); expectP(';'); if (!loops.length) fail('break 不在循环内'); loops[loops.length - 1].brk.push(jump(OP.JMP)); return; }
        case 'continue': { adv(); expectP(';'); if (!loops.length) fail('continue 不在循环内'); loops[loops.length - 1].cont.push(jump(OP.JMP)); return; }
        case 'return': { adv(); if (isP(';')) { adv(); emit(OP.RETN); return; } expr(); expectP(';'); emit(OP.RET); return; }
        case 'include': fail('include 只能独占一行（由预处理处理）');
      }
    }
    if (t[0] === 'p' && t[1] === '{') { block(); return; }
    if (t[0] === 'i' && isAssignStmt()) { assignStmt(); expectP(';'); return; }
    expr(); emit(OP.POP); expectP(';');
  }
  function fnDecl() {
    if (inFn) fail('不支持嵌套函数');
    adv(); const nm = adv()[1]; const idx = fmap[nm];
    expectP('('); locals = Object.create(null); nlocals = 0;
    if (!isP(')')) { for (;;) { const p = adv(); if (p[0] !== 'i') { tp--; fail('需要参数名'); } locals[p[1]] = nlocals++; if (isP(',')) { adv(); continue; } break; } }
    expectP(')'); const nargs = nlocals;
    const savedCur = cur, savedLines = curLines, savedLoops = loops; cur = []; curLines = []; loops = []; inFn = true;
    block(); emit(OP.RETN);
    funcs[idx][2] = nargs; funcs[idx][3] = nlocals; funcs[idx].buf = cur; funcs[idx].lines = curLines;
    cur = savedCur; curLines = savedLines; loops = savedLoops; inFn = false; locals = null;
  }

  while (peek()[0] !== 'e') stmt();
  if (fmap['main'] !== undefined) { emit(OP.CALL, fmap['main'], 0); emit(OP.RET); } else emit(OP.RETN);
  // 布局：主程序 + 各函数
  const code = cur.slice(); const allLines = curLines.slice();
  for (const f of funcs) {
    f[1] = code.length; if (!f.buf) throw new Error('函数未定义 ' + f[0]);
    for (let i = 0; i < f.lines.length; i += 2) allLines.push(code.length + f.lines[i], f.lines[i + 1]);
    for (const x of f.buf) code.push(x);
  }
  const fl = funcs.map((f) => [f[0], f[1], f[2], f[3]]);
  const out = { code, consts, funcs: fl, ng: gnames.length, gn: gnames, lines: allLines };
  if (opts.check) {
    const BI = G.NS && G.NS.BI;
    for (const nme in builtinsUsed) if (BI && !(nme in BI) && !(opts.extraBuiltins && opts.extraBuiltins[nme])) warn.push('第' + builtinsUsed[nme] + '行: 未知函数 ' + nme);
  }
  return { obj: out, warn };
}

const NSC = { compile, lex, preprocess, OP };
G.NSC = NSC;
if (typeof module !== 'undefined' && module.exports) module.exports = NSC;
})(typeof globalThis !== 'undefined' ? globalThis : window);
