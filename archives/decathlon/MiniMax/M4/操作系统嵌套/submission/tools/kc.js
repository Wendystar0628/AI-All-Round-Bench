/* 引导编译器（JS 实现）：把 K 语言源文件编译成虚拟机可执行的指令表。
 * 运行时的编译器是系统内的程序 /sys/compiler.k（同一算法的 K 语言实现），
 * 本文件只用于生成随项目交付的引导编译结果 /sys/compiler.kc。
 *
 * K 语言语法：
 *   let x = 1;  func f(a,b){ ... }  if/else while for break continue return
 *   表达式：+ - * / % == != < <= > >= && || !  索引 a[i]  成员 a.b  调用 f(x)
 *   字面量：数字、字符串、true/false/null、数组 [..]、对象 {"k":v}
 *   系统调用：syscall("name", 参数...)
 */
(function (root) {
  'use strict';

  const KW = { let: 1, var: 1, func: 1, if: 1, else: 1, while: 1, for: 1, break: 1, continue: 1, return: 1, true: 1, false: 1, null: 1 };
  const TWO = ['==', '!=', '<=', '>=', '&&', '||'];
  const BUILTINS = ['len', 'push', 'pop', 'insert', 'remove', 'slice', 'keys', 'values', 'has', 'del', 'type', 'str', 'num',
    'clone', 'floor', 'ceil', 'round', 'abs', 'min', 'max', 'sqrt', 'sin', 'cos', 'atan2', 'pow', 'rand', 'randint',
    'sub', 'idx', 'ridx', 'split', 'join', 'replace', 'upper', 'lower', 'trim', 'char', 'code', 'starts', 'ends',
    'json', 'unjson', 'sort', 'reverse', 'concat', 'contains', 'find', 'range', 'sum', 'obj', 'arr', 'pad', 'fmt'];

  function isDigit(c) { return c >= '0' && c <= '9'; }
  function isIdStart(c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c === '$'; }
  function isIdChar(c) { return isIdStart(c) || isDigit(c); }

  function tokenize(src) {
    const toks = [];
    let i = 0, line = 1;
    const n = src.length;
    while (i < n) {
      const c = src.charAt(i);
      if (c === '\n') { line++; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
      if (c === '/' && src.charAt(i + 1) === '/') { while (i < n && src.charAt(i) !== '\n') i++; continue; }
      if (c === '/' && src.charAt(i + 1) === '*') {
        i += 2;
        while (i < n && !(src.charAt(i) === '*' && src.charAt(i + 1) === '/')) { if (src.charAt(i) === '\n') line++; i++; }
        i += 2; continue;
      }
      if (isDigit(c)) {
        let j = i;
        while (j < n && (isDigit(src.charAt(j)) || src.charAt(j) === '.')) j++;
        toks.push(['num', parseFloat(src.substring(i, j)), line]); i = j; continue;
      }
      if (c === '"') {
        let j = i + 1, s = '';
        while (j < n && src.charAt(j) !== '"') {
          const ch = src.charAt(j);
          if (ch === '\\') {
            const e = src.charAt(j + 1);
            if (e === 'n') s += '\n';
            else if (e === 't') s += '\t';
            else if (e === 'r') s += '\r';
            else if (e === '"') s += '"';
            else if (e === '\\') s += '\\';
            else s += e;
            j += 2;
          } else { if (ch === '\n') line++; s += ch; j++; }
        }
        toks.push(['str', s, line]); i = j + 1; continue;
      }
      if (isIdStart(c)) {
        let j = i;
        while (j < n && isIdChar(src.charAt(j))) j++;
        const w = src.substring(i, j);
        toks.push([KW[w] ? 'kw' : 'id', w, line]); i = j; continue;
      }
      const two = src.substr(i, 2);
      if (TWO.indexOf(two) >= 0) { toks.push(['op', two, line]); i += 2; continue; }
      toks.push(['op', c, line]); i++;
    }
    toks.push(['eof', '', line]);
    return toks;
  }

  function compile(src) {
    const toks = tokenize(src);
    let pos = 0;
    let code = [];
    let funcs = [];
    const fnIndex = {};
    const globals = [];
    const globalIndex = {};
    let scope = null;
    let loops = [];
    let funcDefs = [];
    let err = null;

    function fail(msg, line) { if (!err) err = { msg: msg, line: line || (toks[pos] ? toks[pos][2] : 0) }; throw new Error(msg); }
    function peek(k) { return toks[pos + (k || 0)]; }
    function next() { return toks[pos++]; }
    function isOp(t, v) { return t[0] === 'op' && t[1] === v; }
    function isKw(t, v) { return t[0] === 'kw' && t[1] === v; }
    function expectOp(v) { const t = peek(); if (!isOp(t, v)) fail('缺少 "' + v + '"'); pos++; }
    function expectId() { const t = peek(); if (t[0] !== 'id') fail('需要标识符'); pos++; return t[1]; }
    function emit() { const a = Array.prototype.slice.call(arguments); code.push(a); return code.length - 1; }

    // ---- 预扫描：函数签名与顶层全局变量 ----
    (function preScan() {
      let depth = 0, i = 0;
      while (i < toks.length && toks[i][0] !== 'eof') {
        const t = toks[i];
        if (isOp(t, '{')) { depth++; i++; continue; }
        if (isOp(t, '}')) { depth--; i++; continue; }
        if (depth === 0 && isKw(t, 'func')) {
          const name = toks[i + 1][1];
          const params = [];
          let j = i + 3;
          while (!isOp(toks[j], ')')) { if (toks[j][0] === 'id') params.push(toks[j][1]); j++; }
          j++; // 指向 '{'
          if (!isOp(toks[j], '{')) fail('函数体缺少 {', toks[i][2]);
          const bodyStart = j;
          let d = 0;
          while (j < toks.length) {
            if (isOp(toks[j], '{')) d++;
            else if (isOp(toks[j], '}')) { d--; if (d === 0) break; }
            j++;
          }
          if (fnIndex[name] !== undefined) fail('重复的函数 ' + name, toks[i][2]);
          fnIndex[name] = funcs.length;
          funcs.push({ name: name, args: params.length, locals: 0, start: 0, end: 0 });
          funcDefs.push({ name: name, params: params, startTok: i, bodyTok: bodyStart, endTok: j + 1 });
          i = j + 1; continue;
        }
        if (depth === 0 && isKw(t, 'let')) {
          const nm = toks[i + 1][1];
          if (globalIndex[nm] === undefined) { globalIndex[nm] = globals.length; globals.push(nm); }
          i += 2; continue;
        }
        i++;
      }
    })();

    function declare(name) {
      if (scope.isMain) {
        if (globalIndex[name] === undefined) { globalIndex[name] = globals.length; globals.push(name); }
        return;
      }
      let i = scope.locals.indexOf(name);
      if (i < 0) { scope.locals.push(name); i = scope.locals.length - 1; }
    }
    function lookup(name) {
      if (!scope.isMain) {
        const i = scope.locals.indexOf(name);
        if (i >= 0) return { k: 'name', slot: scope.nargs + i };
        if (scope.params.indexOf(name) >= 0) return { k: 'name', slot: scope.params.indexOf(name) };
      }
      if (globalIndex[name] !== undefined) return { k: 'name', g: globalIndex[name] };
      return null;
    }

    // ---- 表达式 ----
    function parsePrimary() {
      const t = next();
      if (t[0] === 'num' || t[0] === 'str') return { k: 'const', v: t[1] };
      if (isKw(t, 'true')) return { k: 'const', v: true };
      if (isKw(t, 'false')) return { k: 'const', v: false };
      if (isKw(t, 'null')) return { k: 'const', v: null };
      if (t[0] === 'id') {
        // 只有在调用位置才把标识符当作函数/内建函数名，变量名可以与内建函数同名
        const callPos = isOp(peek(), '(');
        if (callPos && (fnIndex[t[1]] !== undefined || t[1] === 'syscall' || BUILTINS.indexOf(t[1]) >= 0)) return { k: 'fname', name: t[1] };
        const d = lookup(t[1]);
        if (!d) fail('未定义的变量 ' + t[1], t[2]);
        return { k: 'name', slot: d.slot, g: d.g, name: t[1] };
      }
      if (isOp(t, '(')) { const d = parseExpr(); expectOp(')'); return d; }
      if (isOp(t, '[')) {
        const items = [];
        if (!isOp(peek(), ']')) {
          for (;;) { items.push(parseExpr()); if (isOp(peek(), ',')) { pos++; continue; } break; }
        }
        expectOp(']');
        return { k: 'arr', items: items };
      }
      if (isOp(t, '{')) {
        const pairs = [];
        if (!isOp(peek(), '}')) {
          for (;;) {
            const kt = next();
            let key;
            if (kt[0] === 'str' || kt[0] === 'num') key = { k: 'const', v: String(kt[1]) };
            else if (kt[0] === 'id') key = { k: 'const', v: kt[1] };
            else fail('对象键必须是字符串或标识符', kt[2]);
            expectOp(':');
            pairs.push([key, parseExpr()]);
            if (isOp(peek(), ',')) { pos++; continue; }
            break;
          }
        }
        expectOp('}');
        return { k: 'obj', pairs: pairs };
      }
      if (isOp(t, '-')) return { k: 'un', op: 'NEG', v: parseUnary() };
      if (isOp(t, '!')) return { k: 'un', op: 'NOT', v: parseUnary() };
      fail('无法识别的表达式', t[2]);
    }
    function parseUnary() {
      if (isOp(peek(), '-')) { pos++; return { k: 'un', op: 'NEG', v: parseUnary() }; }
      if (isOp(peek(), '!')) { pos++; return { k: 'un', op: 'NOT', v: parseUnary() }; }
      return parsePostfix();
    }
    function parsePostfix() {
      let d = parsePrimary();
      for (;;) {
        const t = peek();
        if (isOp(t, '[')) { pos++; const kd = parseExpr(); expectOp(']'); d = { k: 'idx', obj: d, key: kd }; continue; }
        if (isOp(t, '.')) { pos++; const nm = expectId(); d = { k: 'idx', obj: d, key: { k: 'const', v: nm } }; continue; }
        if (isOp(t, '(')) {
          pos++;
          const args = [];
          if (!isOp(peek(), ')')) {
            for (;;) { args.push(parseExpr()); if (isOp(peek(), ',')) { pos++; continue; } break; }
          }
          expectOp(')');
          d = { k: 'call', fn: d, args: args };
          continue;
        }
        break;
      }
      return d;
    }
    function parseBin(level) {
      if (level >= 6) return parseUnary();
      let left = parseBin(level + 1);
      for (;;) {
        const t = peek();
        if (t[0] !== 'op') break;
        const v = t[1];
        let ok = false;
        if (level === 0) ok = (v === '||');
        else if (level === 1) ok = (v === '&&');
        else if (level === 2) ok = (v === '==' || v === '!=');
        else if (level === 3) ok = (v === '<' || v === '<=' || v === '>' || v === '>=');
        else if (level === 4) ok = (v === '+' || v === '-');
        else if (level === 5) ok = (v === '*' || v === '/' || v === '%');
        if (!ok) break;
        pos++;
        const right = parseBin(level + 1);
        left = { k: 'bin', op: v, l: left, r: right };
      }
      return left;
    }
    function parseExpr() { return parseAssign(); }
    function parseTernary() {
      const c = parseBin(0);
      if (isOp(peek(), '?')) {
        pos++;
        const a = parseTernary();
        expectOp(':');
        const b = parseTernary();
        return { k: 'tern', c: c, a: a, b: b };
      }
      return c;
    }
    function parseAssign() {
      const d = parseTernary();
      if (isOp(peek(), '=')) {
        pos++;
        const v = parseAssign();
        if (d.k === 'name') return { k: 'assign', target: d, value: v };
        if (d.k === 'idx') return { k: 'assign', target: d, value: v };
        fail('赋值目标无效');
      }
      return d;
    }

    const BINOP = { '+': 'ADD', '-': 'SUB', '*': 'MUL', '/': 'DIV', '%': 'MOD', '==': 'EQ', '!=': 'NE', '<': 'LT', '<=': 'LE', '>': 'GT', '>=': 'GE' };
    function emitDesc(d) {
      switch (d.k) {
        case 'const': emit('PUSH', d.v); break;
        case 'name': if (d.g !== undefined) emit('GLOAD', d.g); else emit('LOAD', d.slot); break;
        case 'idx': emitDesc(d.obj); emitDesc(d.key); emit('IDX'); break;
        case 'un': emitDesc(d.v); emit(d.op); break;
        case 'arr': for (const it of d.items) emitDesc(it); emit('NEWARR', d.items.length); break;
        case 'obj': for (const p of d.pairs) { emitDesc(p[0]); emitDesc(p[1]); } emit('NEWOBJ', d.pairs.length); break;
        case 'call': {
          let fname = null;
          if (d.fn.k === 'name' || d.fn.k === 'fname') fname = d.fn.name;
          if (fname === 'syscall') {
            // 系统调用的名字是指令的操作数，不入栈；否则会在调用者栈上留下多余的值
            const nm = d.args.length && d.args[0].k === 'const' ? String(d.args[0].v) : null;
            if (nm === null) fail('syscall 的第一个参数必须是字符串常量');
            for (let i = 1; i < d.args.length; i++) emitDesc(d.args[i]);
            emit('SYSCALL', nm, d.args.length - 1);
          } else {
            for (const a of d.args) emitDesc(a);
            if (fname !== null && fnIndex[fname] !== undefined) emit('CALL', fnIndex[fname], d.args.length);
            else if (fname !== null) emit('BUILTIN', fname, d.args.length);
            else fail('只能调用具名函数');
          }
          break;
        }
        case 'bin': {
          if (d.op === '&&') {
            emitDesc(d.l); emit('DUP'); const j1 = emit('JZ', 0);
            emit('POP'); emitDesc(d.r); code[j1][1] = code.length;
          } else if (d.op === '||') {
            emitDesc(d.l); emit('DUP'); const j1 = emit('JNZ', 0);
            emit('POP'); emitDesc(d.r); code[j1][1] = code.length;
          } else {
            emitDesc(d.l); emitDesc(d.r); emit(BINOP[d.op]);
          }
          break;
        }
        case 'tern': {
          emitDesc(d.c);
          const j1 = emit('JZ', 0);
          emitDesc(d.a);
          const j2 = emit('JMP', 0);
          code[j1][1] = code.length;
          emitDesc(d.b);
          code[j2][1] = code.length;
          break;
        }
        case 'assign': {
          const t = d.target;
          if (t.k === 'name') {
            emitDesc(d.value);
            if (t.g !== undefined) emit('GSTORE', t.g); else emit('STORE', t.slot);
          } else {
            emitDesc(t.obj); emitDesc(t.key); emitDesc(d.value); emit('SIDX');
          }
          break;
        }
        default: fail('无法生成的表达式');
      }
    }

    // ---- 语句 ----
    function parseBlock() {
      expectOp('{');
      while (!isOp(peek(), '}')) {
        if (peek()[0] === 'eof') fail('缺少 }');
        parseStmt();
      }
      expectOp('}');
    }
    function parseStmt() {
      const t = peek();
      if (isKw(t, 'let') || isKw(t, 'var')) {
        pos++;
        const nm = expectId();
        declare(nm);
        const d = lookup(nm);
        if (isOp(peek(), '=')) { pos++; emitDesc(parseExpr()); }
        else emit('PUSH', null);
        if (d.g !== undefined) emit('GSTORE', d.g); else emit('STORE', d.slot);
        expectOp(';');
        return;
      }
      if (isKw(t, 'if')) {
        pos++; expectOp('('); emitDesc(parseExpr()); expectOp(')');
        const jz = emit('JZ', 0);
        parseBlock();
        if (isKw(peek(), 'else')) {
          pos++;
          const jmp = emit('JMP', 0);
          code[jz][1] = code.length;
          if (isKw(peek(), 'if')) parseStmt(); else parseBlock();
          code[jmp][1] = code.length;
        } else code[jz][1] = code.length;
        return;
      }
      if (isKw(t, 'while')) {
        pos++; expectOp('(');
        const start = code.length;
        emitDesc(parseExpr()); expectOp(')');
        const jz = emit('JZ', 0);
        const lp = { breaks: [], conts: [], start: start, isFor: false };
        loops.push(lp);
        parseBlock();
        loops.pop();
        emit('JMP', start);
        code[jz][1] = code.length;
        for (const b of lp.breaks) code[b][1] = code.length;
        for (const c of lp.conts) code[c][1] = start;
        return;
      }
      if (isKw(t, 'for')) { parseForStmt(); return; }
      if (isKw(t, 'break')) {
        pos++; expectOp(';');
        if (!loops.length) fail('break 只能在循环内使用');
        loops[loops.length - 1].breaks.push(emit('JMP', 0));
        return;
      }
      if (isKw(t, 'continue')) {
        pos++; expectOp(';');
        if (!loops.length) fail('continue 只能在循环内使用');
        loops[loops.length - 1].conts.push(emit('JMP', 0));
        return;
      }
      if (isKw(t, 'return')) {
        pos++;
        if (isOp(peek(), ';')) { pos++; emit('RET', 0); }
        else { emitDesc(parseExpr()); expectOp(';'); emit('RET', 1); }
        return;
      }
      if (isOp(t, '{')) { parseBlock(); return; }
      emitDesc(parseExpr());
      emit('POP');
      expectOp(';');
    }

    // for 循环：步进表达式保存 token 区间，循环体之后再生成
    function parseForStmt() {
      pos++; expectOp('(');
      if (!isOp(peek(), ';')) {
        if (isKw(peek(), 'let') || isKw(peek(), 'var')) {
          pos++; const nm = expectId(); declare(nm); const d = lookup(nm);
          if (isOp(peek(), '=')) { pos++; emitDesc(parseExpr()); } else emit('PUSH', null);
          if (d.g !== undefined) emit('GSTORE', d.g); else emit('STORE', d.slot);
        } else emitDesc(parseExpr());
      }
      expectOp(';');
      const start = code.length;
      let jz = -1;
      if (!isOp(peek(), ';')) { emitDesc(parseExpr()); jz = emit('JZ', 0); }
      expectOp(';');
      const stepTokStart = pos;
      let depth = 0;
      while (!(depth === 0 && isOp(peek(), ')'))) {
        if (isOp(peek(), '(')) depth++;
        if (isOp(peek(), ')')) depth--;
        if (peek()[0] === 'eof') fail('for 缺少 )');
        pos++;
      }
      const stepTokEnd = pos;
      expectOp(')');
      const lp = { breaks: [], conts: [] };
      loops.push(lp);
      parseBlock();
      loops.pop();
      const contTarget = code.length;
      const saved = pos;
      pos = stepTokStart;
      if (stepTokEnd > stepTokStart) { emitDesc(parseExpr()); emit('POP'); }
      pos = saved;
      emit('JMP', start);
      if (jz >= 0) code[jz][1] = code.length;
      for (const b of lp.breaks) code[b][1] = code.length;
      for (const c of lp.conts) code[c][1] = contTarget;
    }

    // ---- 生成 ----
    try {
      scope = { isMain: true, locals: [], params: [], nargs: 0 };
      emit('JMP', 0);
      while (peek()[0] !== 'eof') {
        let skipped = false;
        for (const f of funcDefs) { if (pos === f.startTok) { pos = f.endTok; skipped = true; break; } }
        if (skipped) continue;
        parseStmt();
      }
      code[0][1] = code.length;
      const mainEnd = code.length;
      if (fnIndex['main'] !== undefined) {
        // 源码自带 main：顶层语句作为全局初始化函数 __globals，进程先执行它再进入 main
        funcs.push({ name: '__globals', args: 0, locals: 0, start: 1, end: mainEnd });
      } else {
        funcs.push({ name: 'main', args: 0, locals: 0, start: 1, end: mainEnd });
      }
      for (const f of funcDefs) {
        scope = { isMain: false, locals: [], params: f.params, nargs: f.params.length };
        const start = code.length;
        pos = f.bodyTok;
        parseBlock();
        emit('RET', 0);
        const fi = fnIndex[f.name];
        funcs[fi] = { name: f.name, args: f.params.length, locals: scope.locals.length, start: start, end: code.length };
      }
    } catch (e) {
      if (!err) err = { msg: String(e.message || e), line: 0 };
      return { ok: false, err: err.msg + '（第 ' + err.line + ' 行）', line: err.line };
    }

    const out = { v: 1, src: src, globals: globals, funcs: funcs, code: code };
    return { ok: true, prog: out, text: JSON.stringify(out) };
  }

  root.KC = { compile: compile, tokenize: tokenize };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KC;
})(typeof window !== 'undefined' ? window : globalThis);
