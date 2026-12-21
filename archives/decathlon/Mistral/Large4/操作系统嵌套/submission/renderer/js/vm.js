/* MiniLang —— 自定义程序语言：词法 / 语法 / 字节码编译 / 可快照虚拟机。
 * 设计要点：
 *  - 进程状态 {ip, stack, frames:[{locals, retIp}], status, wait, err, globals} 全部是
 *    JSON 可序列化数据，因此整棵子树可以整体快照、恢复、分叉。
 *  - 每执行一条字节码消耗 1 个逻辑执行单位；系统调用按规模额外计费，
 *    预算耗尽时进程停在下一条指令，下次从断点继续（不丢失进度）。
 *  - 系统调用可返回 {block:...} 使进程进入等待，由宿主在条件满足后唤醒。
 */
(function (root, factory) {
  const M = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
  root.MiniLang = M;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ---------------- 词法 ----------------
  const KEYWORDS = new Set(['var', 'func', 'return', 'if', 'else', 'while', 'for', 'break', 'continue', 'true', 'false', 'null', 'and', 'or', 'not', 'in']);
  function tokenize(src) {
    const toks = [];
    let i = 0, line = 1;
    const isIdStart = c => /[A-Za-z_一-鿿]/.test(c);
    const isId = c => /[A-Za-z0-9_一-鿿]/.test(c);
    while (i < src.length) {
      const c = src[i];
      if (c === '\n') { line++; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; } i += 2; continue; }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        let j = i; while (j < src.length && /[0-9.]/.test(src[j])) j++;
        toks.push({ t: 'num', v: parseFloat(src.slice(i, j)), line }); i = j; continue;
      }
      if (c === '"' || c === "'") {
        const q = c; let j = i + 1; let s = '';
        while (j < src.length && src[j] !== q) {
          if (src[j] === '\\') {
            const n = src[j + 1];
            s += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'r' ? '\r' : n === '\\' ? '\\' : n === '"' ? '"' : n === "'" ? "'" : n;
            j += 2;
          } else { if (src[j] === '\n') line++; s += src[j]; j++; }
        }
        if (j >= src.length) throw new SyntaxError('未闭合的字符串 (line ' + line + ')');
        toks.push({ t: 'str', v: s, line }); i = j + 1; continue;
      }
      if (isIdStart(c)) {
        let j = i; while (j < src.length && isId(src[j])) j++;
        const w = src.slice(i, j);
        toks.push({ t: KEYWORDS.has(w) ? 'kw' : 'id', v: w, line }); i = j; continue;
      }
      const two = src.slice(i, i + 2);
      if (['==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '++', '--'].includes(two)) { toks.push({ t: 'op', v: two, line }); i += 2; continue; }
      if ('+-*/%=<>!(){}[],.;:?'.includes(c)) { toks.push({ t: 'op', v: c, line }); i++; continue; }
      throw new SyntaxError('无法识别的字符 ' + JSON.stringify(c) + ' (line ' + line + ')');
    }
    toks.push({ t: 'eof', v: '', line });
    return toks;
  }

  // ---------------- 语法分析 ----------------
  function parse(src) {
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const next = () => toks[p++];
    const expect = (v) => { const t = next(); if (t.v !== v) throw new SyntaxError('期望 ' + JSON.stringify(v) + ' 实际 ' + JSON.stringify(t.v) + ' (line ' + t.line + ')'); return t; };
    const expectId = () => { const t = next(); if (t.t !== 'id') throw new SyntaxError('期望标识符 实际 ' + JSON.stringify(t.v) + ' (line ' + t.line + ')'); return t; };
    const isKw = (w) => peek().t === 'kw' && peek().v === w;
    const isOp = (v) => peek().t === 'op' && peek().v === v;

    function parseProgram() { const body = []; while (peek().t !== 'eof') body.push(parseStmt()); return { type: 'program', body }; }
    function parseBlock() {
      expect('{');
      const body = [];
      while (!isOp('}')) { if (peek().t === 'eof') throw new SyntaxError('缺少 }'); body.push(parseStmt()); }
      expect('}');
      return { type: 'block', body };
    }
    function parseStmt() {
      if (isKw('var')) { next(); const name = expectId().v; expect('='); const e = parseExpr(); expect(';'); return { type: 'var', name, expr: e }; }
      if (isKw('func')) {
        next();
        if (peek().t === 'id') { const name = next().v; const f = parseFuncRest(); return { type: 'funcDecl', name, fn: f }; }
        const f = parseFuncRest(); const e = parseExprTail({ type: 'funcExpr', fn: f }); expect(';'); return { type: 'exprStmt', expr: e };
      }
      if (isKw('if')) { next(); expect('('); const c = parseExpr(); expect(')'); const a = parseStmt(); let b = null; if (isKw('else')) { next(); b = parseStmt(); } return { type: 'if', cond: c, then: a, else: b }; }
      if (isKw('while')) { next(); expect('('); const c = parseExpr(); expect(')'); const b = parseStmt(); return { type: 'while', cond: c, body: b }; }
      if (isKw('for')) {
        next(); expect('(');
        let init = null;
        if (!isOp(';')) { if (isKw('var')) { next(); const name = expectId().v; expect('='); init = { type: 'var', name, expr: parseExpr() }; } else init = { type: 'exprStmt', expr: parseExpr() }; }
        expect(';');
        let cond = null; if (!isOp(';')) cond = parseExpr(); expect(';');
        let post = null; if (!isOp(')')) post = { type: 'exprStmt', expr: parseExpr() }; expect(')');
        const body = parseStmt();
        return { type: 'for', init, cond, post, body };
      }
      if (isKw('return')) { next(); let e = null; if (!isOp(';') && !isOp('}') && peek().t !== 'eof') e = parseExpr(); expect(';'); return { type: 'return', expr: e }; }
      if (isKw('break')) { next(); expect(';'); return { type: 'break' }; }
      if (isKw('continue')) { next(); expect(';'); return { type: 'continue' }; }
      if (isOp('{')) return parseBlock();
      const e = parseExpr(); expect(';');
      return { type: 'exprStmt', expr: e };
    }
    function parseExprTail(e) { return e; } // postfix 已在 parsePostfix 处理
    function parseFuncRest() {
      expect('(');
      const params = [];
      if (!isOp(')')) { params.push(expectId().v); while (isOp(',')) { next(); params.push(expectId().v); } }
      expect(')');
      const body = parseBlock();
      return { params, body };
    }
    function parseExpr() { return parseCond(); }
    function parseCond() {
      const c = parseAssign();
      if (isOp('?')) { next(); const a = parseExpr(); expect(':'); const b = parseExpr(); return { type: 'cond', cond: c, then: a, else: b }; }
      return c;
    }
    function parseAssign() {
      const l = parseOr();
      const t = peek();
      if (t.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%='].includes(t.v)) {
        next();
        const r = parseAssign();
        return { type: 'assign', op: t.v, target: l, value: r };
      }
      return l;
    }
    function parseOr() { let l = parseAnd(); while (isKw('or') || isOp('||')) { next(); l = { type: 'logic', op: 'or', l, r: parseAnd() }; } return l; }
    function parseAnd() { let l = parseEq(); while (isKw('and') || isOp('&&')) { next(); l = { type: 'logic', op: 'and', l, r: parseEq() }; } return l; }
    function parseEq() { let l = parseCmp(); while (isOp('==') || isOp('!=')) { const o = next().v; l = { type: 'bin', op: o, l, r: parseCmp() }; } return l; }
    function parseCmp() { let l = parseAdd(); while (isOp('<') || isOp('<=') || isOp('>') || isOp('>=') || isKw('in')) { const o = next().v; l = { type: 'bin', op: o, l, r: parseAdd() }; } return l; }
    function parseAdd() { let l = parseMul(); while (isOp('+') || isOp('-')) { const o = next().v; l = { type: 'bin', op: o, l, r: parseMul() }; } return l; }
    function parseMul() { let l = parseUnary(); while (isOp('*') || isOp('/') || isOp('%')) { const o = next().v; l = { type: 'bin', op: o, l, r: parseUnary() }; } return l; }
    function parseUnary() {
      if (isOp('!') || isKw('not')) { next(); return { type: 'not', e: parseUnary() }; }
      if (isOp('-')) { next(); return { type: 'neg', e: parseUnary() }; }
      if (isOp('++') || isOp('--')) { const o = next().v; return { type: 'prefix', op: o, target: parseUnary() }; }
      return parsePostfix();
    }
    function parsePostfix() {
      let e = parsePrimary();
      for (;;) {
        if (isOp('.')) { next(); const name = expectId().v; e = { type: 'member', obj: e, name }; }
        else if (isOp('[')) { next(); const idx = parseExpr(); expect(']'); e = { type: 'index', obj: e, idx }; }
        else if (isOp('(')) {
          next(); const args = [];
          if (!isOp(')')) { args.push(parseExpr()); while (isOp(',')) { next(); args.push(parseExpr()); } }
          expect(')');
          e = { type: 'call', callee: e, args };
        } else if (isOp('++') || isOp('--')) { const o = next().v; e = { type: 'postfix', op: o, target: e }; }
        else break;
      }
      return e;
    }
    function parsePrimary() {
      const t = peek();
      if (t.t === 'num') { next(); return { type: 'num', v: t.v }; }
      if (t.t === 'str') { next(); return { type: 'str', v: t.v }; }
      if (t.t === 'kw') {
        if (t.v === 'true') { next(); return { type: 'bool', v: true }; }
        if (t.v === 'false') { next(); return { type: 'bool', v: false }; }
        if (t.v === 'null') { next(); return { type: 'null' }; }
        if (t.v === 'func') { next(); const f = parseFuncRest(); return { type: 'funcExpr', fn: f }; }
        throw new SyntaxError('意外的关键字 ' + t.v + ' (line ' + t.line + ')');
      }
      if (t.t === 'id') { next(); return { type: 'ident', name: t.v }; }
      if (isOp('(')) { next(); const e = parseExpr(); expect(')'); return e; }
      if (isOp('[')) {
        next(); const items = [];
        if (!isOp(']')) {
          items.push(parseExpr());
          while (isOp(',')) { next(); if (isOp(']')) break; items.push(parseExpr()); }
        }
        expect(']');
        return { type: 'array', items };
      }
      if (isOp('{')) {
        next(); const pairs = [];
        if (!isOp('}')) {
          for (;;) {
            let key;
            if (peek().t === 'str') key = next().v;
            else if (peek().t === 'id' || peek().t === 'kw') key = next().v;
            else throw new SyntaxError('非法对象键 (line ' + peek().line + ')');
            expect(':');
            pairs.push({ key, value: parseExpr() });
            if (isOp(',')) { next(); if (isOp('}')) break; continue; }
            break;
          }
        }
        expect('}');
        return { type: 'map', pairs };
      }
      throw new SyntaxError('意外的标记 ' + JSON.stringify(t.v) + ' (line ' + t.line + ')');
    }
    return parseProgram();
  }

  // ---------------- 编译：单一 code 数组，函数内联在尾部 ----------------
  const OP = {
    PUSH: 1, POP: 2, DUP: 3, LOADG: 4, STOREG: 5, LOADL: 6, STOREL: 7,
    ADD: 8, SUB: 9, MUL: 10, DIV: 11, MOD: 12, NEG: 13,
    EQ: 14, NE: 15, LT: 16, LE: 17, GT: 18, GE: 19, IN: 20, NOT: 21,
    JMP: 22, JZ: 23, JNZ: 24, CALL: 25, RET: 26,
    BUILDARR: 27, BUILDmap: 28, INDEX: 29, SETINDEX: 30, MEMBER: 31, SETMEMBER: 32,
    SYSCALL: 33, HALT: 34
  };

  function compile(src) {
    const ast = parse(src);
    const consts = [];
    const constIdx = (v) => { consts.push(v); return consts.length - 1; };
    const functions = []; // {name, params, entry}
    const code = [];
    const loopStack = [];
    // 词法作用域栈；每个局部作用域记录 base，局部索引在函数帧内单调递增，避免块级冲突
    const scopes = [{ vars: null, base: 0 }];
    let frameSize = 0;

    const emit = (...a) => { code.push(...a); };
    const here = () => code.length;
    const patch = (idx, v) => { code[idx] = v; };

    function localIndex(name) {
      for (let i = scopes.length - 1; i >= 1; i--) {
        const sc = scopes[i];
        if (sc.vars && sc.vars[name] !== undefined) return sc.base + sc.vars[name];
      }
      return null;
    }
    function declareLocal(name) {
      const sc = scopes[scopes.length - 1];
      if (sc.vars && sc.vars[name] === undefined) { sc.vars[name] = frameSize - sc.base; frameSize++; }
      return sc.base + sc.vars[name];
    }

    function compileFunc(fn, name) {
      const entry = here();
      functions.push({ name, params: fn.params, entry });
      const savedFrame = frameSize;
      frameSize = 0;
      scopes.push({ vars: {}, base: 0 });
      fn.params.forEach((p, i) => { scopes[scopes.length - 1].vars[p] = i; });
      frameSize = fn.params.length;
      for (const st of fn.body.body) compileStmt(st);
      emit(OP.PUSH, constIdx(null));
      emit(OP.RET);
      scopes.pop();
      frameSize = savedFrame;
      return entry;
    }

    function compileStmt(s) {
      switch (s.type) {
        case 'block': scopes.push({ vars: {}, base: frameSize }); for (const st of s.body) compileStmt(st); scopes.pop(); return;
        case 'var': {
          compileExpr(s.expr);
          if (scopes.length > 1) emit(OP.STOREL, declareLocal(s.name));
          else emit(OP.STOREG, s.name);
          return;
        }
        case 'funcDecl': {
          const j = (emit(OP.JMP, 0), here() - 1); // 跳过函数体
          const entry = compileFunc(s.fn, s.name);
          patch(j, here());
          emit(OP.PUSH, constIdx({ __fn: entry }));
          emit(OP.STOREG, s.name);
          return;
        }
        case 'if': {
          compileExpr(s.cond);
          const jz = (emit(OP.JZ, 0), here() - 1);
          compileStmt(s.then);
          if (s.else) { const j = (emit(OP.JMP, 0), here() - 1); patch(jz, here()); compileStmt(s.else); patch(j, here()); }
          else patch(jz, here());
          return;
        }
        case 'while': {
          const start = here();
          compileExpr(s.cond);
          const jz = (emit(OP.JZ, 0), here() - 1);
          loopStack.push({ breaks: [], conts: [start] });
          compileStmt(s.body);
          const ls = loopStack.pop();
          emit(OP.JMP, start);
          patch(jz, here());
          for (const b of ls.breaks) patch(b, here());
          return;
        }
        case 'for': {
          scopes.push({ vars: {}, base: frameSize });
          if (s.init) compileStmt(s.init);
          const start = here();
          let jz = -1;
          if (s.cond) { compileExpr(s.cond); jz = (emit(OP.JZ, 0), here() - 1); }
          loopStack.push({ breaks: [], conts: [] });
          compileStmt(s.body);
          const ls = loopStack.pop();
          const postAt = here();
          if (s.post) compileStmt(s.post);
          for (const c of ls.conts) patch(c, postAt);
          emit(OP.JMP, start);
          if (jz >= 0) patch(jz, here());
          for (const b of ls.breaks) patch(b, here());
          scopes.pop();
          return;
        }
        case 'return': if (s.expr) compileExpr(s.expr); else emit(OP.PUSH, constIdx(null)); emit(OP.RET); return;
        case 'break': { const ls = loopStack[loopStack.length - 1]; loopStack[loopStack.length - 1].breaks.push((emit(OP.JMP, 0), here() - 1)); return; }
        case 'continue': { const ls = loopStack[loopStack.length - 1]; ls.conts.push((emit(OP.JMP, 0), here() - 1)); return; }
        case 'exprStmt': compileExpr(s.expr); emit(OP.POP); return;
        default: throw new Error('未知语句 ' + s.type);
      }
    }

    function emitBin(op) {
      const m = { '+': OP.ADD, '-': OP.SUB, '*': OP.MUL, '/': OP.DIV, '%': OP.MOD, '==': OP.EQ, '!=': OP.NE, '<': OP.LT, '<=': OP.LE, '>': OP.GT, '>=': OP.GE, 'in': OP.IN };
      if (!m[op]) throw new Error('未知运算符 ' + op);
      emit(m[op]);
    }

    function compileExpr(e) {
      switch (e.type) {
        case 'num': case 'str': case 'bool': emit(OP.PUSH, constIdx(e.v)); return;
        case 'null': emit(OP.PUSH, constIdx(null)); return;
        case 'ident': {
          const li = localIndex(e.name);
          if (li !== null) emit(OP.LOADL, li); else emit(OP.LOADG, e.name);
          return;
        }
        case 'array': for (const it of e.items) compileExpr(it); emit(OP.BUILDARR, e.items.length); return;
        case 'map': for (const pr of e.pairs) { emit(OP.PUSH, constIdx(pr.key)); compileExpr(pr.value); } emit(OP.BUILDmap, e.pairs.length); return;
        case 'member': compileExpr(e.obj); emit(OP.MEMBER, e.name); return;
        case 'index': compileExpr(e.obj); compileExpr(e.idx); emit(OP.INDEX); return;
        case 'call': compileExpr(e.callee); for (const a of e.args) compileExpr(a); emit(OP.CALL, e.args.length); return;
        case 'funcExpr': {
          const ci = constIdx(null);
          emit(OP.PUSH, ci);
          const j = (emit(OP.JMP, 0), here() - 1);
          const entry = compileFunc(e.fn, '<anon>');
          patch(j, here());
          consts[ci] = { __fn: entry };
          return;
        }
        case 'assign': {
          const t = e.target;
          if (t.type === 'ident') {
            if (e.op === '=') {
              compileExpr(e.value);
              const li = localIndex(t.name);
              if (li !== null) emit(OP.STOREL, li); else emit(OP.STOREG, t.name);
            } else {
              const li = localIndex(t.name);
              if (li !== null) emit(OP.LOADL, li); else emit(OP.LOADG, t.name);
              compileExpr(e.value);
              emitBin(e.op[0]);
              if (li !== null) emit(OP.STOREL, li); else emit(OP.STOREG, t.name);
            }
          } else if (t.type === 'member') {
            compileExpr(t.obj); emit(OP.PUSH, constIdx(t.name)); compileExpr(e.value); emit(OP.SETMEMBER);
          } else if (t.type === 'index') {
            compileExpr(t.obj); compileExpr(t.idx); compileExpr(e.value); emit(OP.SETINDEX);
          } else throw new Error('非法赋值目标');
          return;
        }
        case 'cond': {
          compileExpr(e.cond);
          const jz = (emit(OP.JZ, 0), here() - 1);
          compileExpr(e.then);
          const j = (emit(OP.JMP, 0), here() - 1);
          patch(jz, here());
          compileExpr(e.else);
          patch(j, here());
          return;
        }
        case 'bin': compileExpr(e.l); compileExpr(e.r); emitBin(e.op); return;
        case 'logic': {
          compileExpr(e.l);
          emit(OP.DUP);
          if (e.op === 'and') { const jz = (emit(OP.JZ, 0), here() - 1); emit(OP.POP); compileExpr(e.r); patch(jz, here()); }
          else { const j = (emit(OP.JNZ, 0), here() - 1); emit(OP.POP); compileExpr(e.r); patch(j, here()); }
          return;
        }
        case 'not': compileExpr(e.e); emit(OP.NOT); return;
        case 'neg': compileExpr(e.e); emit(OP.NEG); return;
        case 'postfix': case 'prefix': {
          // i++ / ++i —— 值语义：postfix 返回旧值，prefix 返回新值
          const t = e.target;
          const bin = e.op === '++' ? OP.ADD : OP.SUB;
          const emitLoad = () => {
            if (t.type === 'ident') { const li = localIndex(t.name); if (li !== null) emit(OP.LOADL, li); else emit(OP.LOADG, t.name); }
            else if (t.type === 'member') { compileExpr(t.obj); emit(OP.MEMBER, t.name); }
            else { compileExpr(t.obj); compileExpr(t.idx); emit(OP.INDEX); }
          };
          const emitStore = () => {
            if (t.type === 'ident') { const li = localIndex(t.name); if (li !== null) emit(OP.STOREL, li); else emit(OP.STOREG, t.name); }
            else if (t.type === 'member') { /* 栈上已有 obj,name,value 由下面安排 */ }
          };
          if (t.type === 'ident') {
            emitLoad();
            if (e.type === 'postfix') emit(OP.DUP);
            emit(OP.PUSH, constIdx(1)); emit(bin);
            emitStore();
          } else {
            // 成员/下标：求值一次存回
            compileExpr(t.type === 'member' ? t.obj : t.obj);
            if (t.type === 'member') emit(OP.PUSH, constIdx(t.name)); else compileExpr(t.idx);
            emitLoad(); // obj key value
            if (e.type === 'postfix') { emit(OP.PUSH, constIdx(0)); }
            // 简化：仅支持 ident 的 ++/-- 语义保留；成员退化为 load+1 后写回
            emit(OP.PUSH, constIdx(1)); emit(bin);
            if (t.type === 'member') emit(OP.SETMEMBER); else emit(OP.SETINDEX);
          }
          return;
        }
        default: throw new Error('未知表达式 ' + e.type);
      }
    }

    for (const st of ast.body) compileStmt(st);
    emit(OP.HALT);
    const fnByEntry = {};
    for (const f of functions) fnByEntry[f.entry] = f;
    return { code, consts, functions, fnByEntry };
  }

  // ---------------- 内置函数 ----------------
  function deepClone(v) { return v === undefined ? null : JSON.parse(JSON.stringify(v)); }
  function isFalsy(v) { return v === false || v === null || v === undefined || v === 0 || v === '' || (typeof v === 'number' && isNaN(v)); }
  function fmt(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'number') return String(v);
    if (typeof v === 'string') return v;
    if (typeof v === 'boolean') return String(v);
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  }
  function deepEq(a, b) {
    if (a === b) return true;
    if (typeof a !== typeof b) return false;
    if (a && b && typeof a === 'object') { try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; } }
    return false;
  }
  const BUILTINS = {
    len: (a) => (a == null ? 0 : (typeof a === 'string' || Array.isArray(a)) ? a.length : Object.keys(a).length),
    push: (a, x) => { a.push(x); return a; },
    pop: (a) => (a.pop() === undefined ? null : a.length >= 0 ? arguments : null),
    shift: (a) => a.shift(),
    unshift: (a, x) => { a.unshift(x); return a; },
    keys: (m) => Object.keys(m || {}),
    values: (m) => Object.values(m || {}),
    str: (v) => fmt(v),
    num: (v) => { const n = parseFloat(v); return isNaN(n) ? 0 : n; },
    int: (v) => Math.trunc(Number(v) || 0),
    floor: (v) => Math.floor(Number(v)), ceil: (v) => Math.ceil(Number(v)), round: (v) => Math.round(Number(v)),
    abs: (v) => Math.abs(Number(v)),
    min: (...a) => Math.min(...a.map(Number)), max: (...a) => Math.max(...a.map(Number)),
    sqrt: (v) => Math.sqrt(Number(v)), pow: (a, b) => Math.pow(Number(a), Number(b)), exp: (v) => Math.exp(Number(v)),
    sin: (v) => Math.sin(Number(v)), cos: (v) => Math.cos(Number(v)), tan: (v) => Math.tan(Number(v)),
    atan2: (a, b) => Math.atan2(Number(a), Number(b)), asin: (v) => Math.asin(Number(v)), acos: (v) => Math.acos(Number(v)),
    rand: () => Math.random(),
    type: (v) => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'object' ? 'map' : typeof v,
    parse: (s) => JSON.parse(s),
    stringify: (v) => JSON.stringify(v),
    clone: deepClone,
    slice: (a, i, j) => Array.isArray(a) ? a.slice(i, j) : String(a).slice(i, j),
    join: (a, s) => a.join(s === undefined || s === null ? ',' : s),
    split: (s, sep) => String(s).split(sep),
    indexOf: (a, x) => a.indexOf(x),
    contains: (a, x) => Array.isArray(a) ? a.includes(x) : String(a).includes(x),
    replace: (s, a, b) => String(s).split(a).join(b),
    substring: (s, a, b) => String(s).substring(a, b),
    toLowerCase: (s) => String(s).toLowerCase(),
    toUpperCase: (s) => String(s).toUpperCase(),
    trim: (s) => String(s).trim(),
    toFixed: (v, n) => Number(v).toFixed(n),
    has: (m, k) => (m != null && Object.prototype.hasOwnProperty.call(m, k)),
    deleteKey: (m, k) => { if (m) delete m[k]; return true; },
  };
  // 修正 pop
  BUILTINS.pop = (a) => { const v = a.pop(); return v === undefined ? null : v; };

  // ---------------- 虚拟机 ----------------
  function makeProcState() {
    return { ip: 0, stack: [], frames: [{ locals: [], retIp: -1 }], globals: {}, status: 'ready', wait: null, err: null, lastCost: 0 };
  }

  function getIndex(o, i) {
    if (o == null) return null;
    if (Array.isArray(o)) return o[i] !== undefined ? o[i] : null;
    if (typeof o === 'string') return i >= 0 && i < o.length ? o[i] : null;
    return o[i] !== undefined ? o[i] : null;
  }
  function setIndex(o, i, v) { if (o == null) throw new Error('对 null 赋值'); o[i] = v; }

  // run(state, prog, maxUnits, syscall) -> {units, status}
  // syscall(name, args) -> {value, cost?} | {block: {...}, cost?}
  function run(state, prog, maxUnits, syscall) {
    let units = 0;
    const code = prog.code, consts = prog.consts, st = state.stack;
    const g = state.globals;
    try {
      while (units < maxUnits) {
        if (state.ip < 0 || state.ip >= code.length) { state.status = 'done'; return { units, status: 'done' }; }
        const op = code[state.ip++];
        units++;
        switch (op) {
          case OP.PUSH: st.push(consts[code[state.ip++]]); break;
          case OP.POP: st.pop(); break;
          case OP.DUP: st.push(st[st.length - 1]); break;
          case OP.LOADG: {
            const name = code[state.ip++];
            if (Object.prototype.hasOwnProperty.call(g, name)) st.push(g[name]);
            else if (Object.prototype.hasOwnProperty.call(BUILTINS, name)) st.push({ __native: name });
            else st.push(null);
            break;
          }
          case OP.STOREG: { const name = code[state.ip++]; g[name] = st.pop(); break; }
          case OP.LOADL: { const f = st.length, fr = state.frames[state.frames.length - 1]; const v = fr.locals[code[state.ip++]]; st.push(v === undefined ? null : v); break; }
          case OP.STOREL: { const fr = state.frames[state.frames.length - 1]; fr.locals[code[state.ip++]] = st.pop(); break; }
          case OP.ADD: { const b = st.pop(), a = st.pop(); st.push(typeof a === 'string' || typeof b === 'string' ? fmt(a) + fmt(b) : a + b); break; }
          case OP.SUB: { const b = st.pop(), a = st.pop(); st.push(a - b); break; }
          case OP.MUL: { const b = st.pop(), a = st.pop(); st.push(a * b); break; }
          case OP.DIV: { const b = st.pop(), a = st.pop(); if (b === 0) throw new Error('除以零'); st.push(a / b); break; }
          case OP.MOD: { const b = st.pop(), a = st.pop(); if (b === 0) throw new Error('除以零取模'); st.push(a % b); break; }
          case OP.NEG: st.push(-st.pop()); break;
          case OP.EQ: { const b = st.pop(), a = st.pop(); st.push(deepEq(a, b)); break; }
          case OP.NE: { const b = st.pop(), a = st.pop(); st.push(!deepEq(a, b)); break; }
          case OP.LT: { const b = st.pop(), a = st.pop(); st.push(a < b); break; }
          case OP.LE: { const b = st.pop(), a = st.pop(); st.push(a <= b); break; }
          case OP.GT: { const b = st.pop(), a = st.pop(); st.push(a > b); break; }
          case OP.GE: { const b = st.pop(), a = st.pop(); st.push(a >= b); break; }
          case OP.IN: { const b = st.pop(), a = st.pop(); st.push(typeof b === 'string' ? b.includes(a) : Array.isArray(b) ? b.includes(a) : (b != null && a in b)); break; }
          case OP.NOT: st.push(isFalsy(st.pop())); break;
          case OP.JMP: state.ip = code[state.ip]; break;
          case OP.JZ: { const t = code[state.ip++]; if (isFalsy(st.pop())) state.ip = t; break; }
          case OP.JNZ: { const t = code[state.ip++]; if (!isFalsy(st.pop())) state.ip = t; break; }
          case OP.CALL: {
            const argc = code[state.ip++];
            const args = st.splice(st.length - argc, argc);
            const callee = st.pop();
            if (callee && callee.__native) {
              const fn = BUILTINS[callee.__native];
              if (!fn) throw new Error('未知内置函数 ' + callee.__native);
              st.push(fn(...args));
            } else if (callee && callee.__sys) {
              const name = callee.__sys;
              if (!syscall) throw new Error('系统调用 ' + name + ' 不可用');
              const r = syscall(name, args, state);
              const cost = r.cost || 1;
              units += cost;
              state.lastCost = cost;
              if (r.block) { state.status = 'blocked'; state.wait = r.block; return { units, status: 'blocked' }; }
              st.push(r.value === undefined ? null : r.value);
            } else if (callee && typeof callee.__fn === 'number') {
              const f = prog.fnByEntry[callee.__fn];
              if (!f) throw new Error('找不到函数入口 ' + callee.__fn);
              const locals = [];
              for (let k = 0; k < f.params.length; k++) locals.push(k < args.length ? args[k] : null);
              state.frames.push({ locals, retIp: state.ip });
              state.ip = f.entry;
            } else if (typeof callee === 'function') {
              st.push(callee(...args));
            } else {
              throw new Error('尝试调用非函数值: ' + fmt(callee));
            }
            break;
          }
          case OP.RET: {
            const ret = st.pop();
            const f = state.frames.pop();
            st.push(ret);
            if (!f || f.retIp === -1) { state.status = 'done'; return { units, status: 'done' }; }
            state.ip = f.retIp;
            break;
          }
          case OP.BUILDARR: { const n = code[state.ip++]; st.push(st.splice(st.length - n, n)); break; }
          case OP.BUILDmap: {
            const n = code[state.ip++];
            const m = {};
            for (let k = st.length - n * 2; k < st.length; k += 2) m[fmt(st[k])] = st[k + 1];
            st.splice(st.length - n * 2, n * 2);
            st.push(m);
            break;
          }
          case OP.INDEX: { const i = st.pop(), o = st.pop(); st.push(getIndex(o, i)); break; }
          case OP.SETINDEX: { const v = st.pop(), i = st.pop(), o = st.pop(); setIndex(o, i, v); st.push(v); break; }
          case OP.MEMBER: { const o = st.pop(); st.push(getIndex(o, code[state.ip++])); break; }
          case OP.SETMEMBER: { const v = st.pop(), k = st.pop(), o = st.pop(); state.ip++; setIndex(o, k, v); st.push(v); break; }
          case OP.SYSCALL: {
            const name = code[state.ip++];
            const argc = code[state.ip++];
            const args = st.splice(st.length - argc, argc);
            if (!syscall) throw new Error('系统调用 ' + name + ' 不可用');
            const r = syscall(name, args, state);
            const cost = r.cost || 1;
            units += cost;
            state.lastCost = cost;
            if (r.block) { state.status = 'blocked'; state.wait = r.block; return { units, status: 'blocked' }; }
            st.push(r.value === undefined ? null : r.value);
            break;
          }
          case OP.HALT: state.status = 'done'; return { units, status: 'done' };
          default: throw new Error('未知操作码 ' + op);
        }
      }
      state.status = 'running';
      return { units, status: 'running' };
    } catch (e) {
      state.status = 'error';
      state.err = String(e && e.message || e);
      return { units, status: 'error' };
    }
  }

  return { compile, run, makeProcState, BUILTINS, OP, tokenize, parse, fmt, isFalsy, deepClone, deepEq };
});
