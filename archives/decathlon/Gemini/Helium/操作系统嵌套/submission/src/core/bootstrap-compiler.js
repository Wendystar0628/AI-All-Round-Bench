'use strict';

// Bootstrap SysScript -> Bytecode Compiler.
// Produces the exact same bytecode module format as /system/compiler.sys.
// Used only to compile the initial compiler.sys (and optional source-hash cache warmup).
// At runtime, subsystems execute their own /system/compiler.sys (self-hosted).

const { OP, BUILTIN_ID, hashSource } = require('./bytecode');

const KEYWORDS = new Set([
  'let', 'const', 'var', 'function', 'return', 'if', 'else',
  'while', 'for', 'break', 'continue', 'true', 'false', 'null',
  'try', 'catch', 'throw', 'switch', 'case', 'default', 'syscall',
]);

function tokenize(src) {
  const tokens = [];
  let i = 0;
  let line = 1;
  const n = src.length;

  while (i < n) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
    if (ch === '\n') { line++; i++; continue; }
    if (ch === '/' && src[i + 1] === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') line++;
        i++;
      }
      if (i >= n) throw new Error(`第 ${line} 行：块注释未闭合`);
      i += 2;
      continue;
    }
    // Number
    if (ch >= '0' && ch <= '9') {
      const start = i;
      if (ch === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) {
        i += 2;
        while (i < n && /[0-9a-fA-F]/.test(src[i])) i++;
        tokens.push({ t: 'num', v: parseInt(src.slice(start, i), 16), line });
      } else {
        while (i < n && src[i] >= '0' && src[i] <= '9') i++;
        if (src[i] === '.' && src[i + 1] >= '0' && src[i + 1] <= '9') {
          i++;
          while (i < n && src[i] >= '0' && src[i] <= '9') i++;
        }
        if ((src[i] === 'e' || src[i] === 'E')) {
          i++;
          if (src[i] === '+' || src[i] === '-') i++;
          while (i < n && src[i] >= '0' && src[i] <= '9') i++;
        }
        tokens.push({ t: 'num', v: Number(src.slice(start, i)), line });
      }
      continue;
    }
    // String
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const startLine = line;
      i++;
      let s = '';
      while (i < n && src[i] !== quote) {
        if (src[i] === '\\') {
          i++;
          const esc = src[i];
          if (esc === 'n') s += '\n';
          else if (esc === 'r') s += '\r';
          else if (esc === 't') s += '\t';
          else if (esc === '\\') s += '\\';
          else if (esc === '"') s += '"';
          else if (esc === "'") s += "'";
          else if (esc === '0') s += '\0';
          else if (esc === 'u') {
            const hex = src.slice(i + 1, i + 5);
            s += String.fromCharCode(parseInt(hex, 16) || 0);
            i += 4;
          } else s += esc;
        } else {
          if (src[i] === '\n') line++;
          s += src[i];
        }
        i++;
      }
      if (i >= n) throw new Error(`第 ${startLine} 行：字符串未闭合`);
      i++;
      tokens.push({ t: 'str', v: s, line: startLine });
      continue;
    }
    // Identifier / keyword
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$') {
      const start = i;
      i++;
      while (i < n) {
        const c = src[i];
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '$') i++;
        else break;
      }
      const word = src.slice(start, i);
      tokens.push({ t: KEYWORDS.has(word) ? 'kw' : 'id', v: word, line });
      continue;
    }
    // Multi-char operators
    const three = src.slice(i, i + 3);
    if (three === '===' || three === '!==') {
      tokens.push({ t: 'op', v: three === '===' ? '==' : '!=', line });
      i += 3;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '++', '--'].includes(two)) {
      tokens.push({ t: 'op', v: two, line });
      i += 2;
      continue;
    }
    if ('+-*/%<>=!(),;:{}.[]?'.includes(ch)) {
      tokens.push({ t: 'op', v: ch, line });
      i++;
      continue;
    }
    throw new Error(`第 ${line} 行：无法识别的字符 '${ch}'`);
  }
  tokens.push({ t: 'eof', v: '', line });
  return tokens;
}

function compileSysScript(src, name = '<script>') {
  const tokens = tokenize(src);
  let pos = 0;

  const peek = (off = 0) => tokens[Math.min(pos + off, tokens.length - 1)];
  const next = () => tokens[pos++];
  const match = (t, v) => {
    const tk = peek();
    if (tk.t === t && (v === undefined || tk.v === v)) { pos++; return tk; }
    return null;
  };
  const expect = (t, v, msg) => {
    const tk = match(t, v);
    if (!tk) {
      const cur = peek();
      throw new Error(`第 ${cur.line} 行：语法错误，期望 ${msg || v || t}，实际为 '${cur.v || cur.t}'`);
    }
    return tk;
  };

  const consts = [];
  const constMap = new Map();
  function addConst(val) {
    const key = typeof val + ':' + String(val);
    if (constMap.has(key)) return constMap.get(key);
    const idx = consts.length;
    consts.push(val);
    constMap.set(key, idx);
    return idx;
  }

  const funcs = [];
  function createFn(fnName, parent, params = []) {
    const fn = {
      name: fnName,
      numParams: params.length,
      numLocals: params.length,
      code: [],
      lines: [],
      slots: new Map(),
      parent,
      isTop: parent === null,
      blockDepth: 0,
      blockScopes: [],
    };
    for (let i = 0; i < params.length; i++) fn.slots.set(params[i], i);
    const idx = funcs.length;
    funcs.push(fn);
    return { fn, idx };
  }

  let cur = null;
  const loopStack = [];

  function emit(op, a, b, line) {
    const ln = line !== undefined ? line : peek().line;
    const ins = b !== undefined ? [op, a, b] : (a !== undefined ? [op, a] : [op]);
    cur.code.push(ins);
    cur.lines.push(ln);
    return cur.code.length - 1;
  }

  function patch(idx, target) {
    cur.code[idx][1] = target;
  }

  function declareVar(varName) {
    if (cur.isTop) return { kind: 'global', name: varName };
    if (cur.slots.has(varName)) return { kind: 'local', slot: cur.slots.get(varName) };
    const slot = cur.numLocals++;
    cur.slots.set(varName, slot);
    return { kind: 'local', slot };
  }

  function resolveVar(varName) {
    let f = cur;
    let depth = 0;
    while (f && !f.isTop) {
      if (f.slots.has(varName)) {
        const slot = f.slots.get(varName);
        if (depth === 0) return { kind: 'local', slot };
        return { kind: 'up', depth, slot };
      }
      f = f.parent;
      depth++;
    }
    return { kind: 'global', name: varName };
  }

  function emitLoad(varName, line) {
    const r = resolveVar(varName);
    if (r.kind === 'local') emit(OP.LOAD_LOCAL, r.slot, undefined, line);
    else if (r.kind === 'up') emit(OP.LOAD_UP, r.depth, r.slot, line);
    else emit(OP.LOAD_GLOBAL, addConst(r.name), undefined, line);
  }

  function emitStore(varName, line) {
    const r = resolveVar(varName);
    if (r.kind === 'local') emit(OP.STORE_LOCAL, r.slot, undefined, line);
    else if (r.kind === 'up') emit(OP.STORE_UP, r.depth, r.slot, line);
    else emit(OP.STORE_GLOBAL, addConst(r.name), undefined, line);
  }

  function parseProgram() {
    const root = createFn('<main>', null, []);
    cur = root.fn;
    while (peek().t !== 'eof') {
      parseStatement();
    }
    emit(OP.PUSH_NULL);
    emit(OP.RET);
    // Clean temporary compiler metadata from funcs
    const cleanFuncs = funcs.map((f) => ({
      name: f.name,
      numParams: f.numParams,
      numLocals: f.numLocals,
      code: f.code,
      lines: f.lines,
    }));
    return {
      format: 'sysbc-v1',
      name,
      hash: hashSource(src),
      consts,
      funcs: cleanFuncs,
    };
  }

  function hoistBlockFunctions() {
    if (cur.isTop) return;
    let depth = 0;
    let k = pos;
    while (k < tokens.length) {
      const tk = tokens[k];
      if (tk.t === 'eof') break;
      if (tk.t === 'op' && tk.v === '{') depth++;
      else if (tk.t === 'op' && tk.v === '}') {
        if (depth === 0) break;
        depth--;
      } else if (depth === 0 && tk.t === 'kw' && tk.v === 'function') {
        const nextTk = tokens[k + 1];
        if (nextTk && nextTk.t === 'id') declareVar(nextTk.v);
      }
      k++;
    }
  }

  function parseBlock() {
    expect('op', '{', "'{'");
    hoistBlockFunctions();
    while (!(peek().t === 'op' && peek().v === '}') && peek().t !== 'eof') {
      parseStatement();
    }
    expect('op', '}', "'}'");
  }

  function parseFunctionBody(fnName, isExpr) {
    const line = peek().line;
    expect('op', '(', "'('");
    const params = [];
    if (!(peek().t === 'op' && peek().v === ')')) {
      do {
        const pt = expect('id', undefined, '参数名');
        params.push(pt.v);
      } while (match('op', ','));
    }
    expect('op', ')', "')'");
    const prev = cur;
    const created = createFn(fnName || '<anon>', prev, params);
    cur = created.fn;
    parseBlock();
    emit(OP.PUSH_NULL);
    emit(OP.RET);
    cur = prev;

    emit(OP.MAKE_CLOSURE, created.idx, undefined, line);
    if (!isExpr && fnName) {
      const decl = declareVar(fnName);
      if (decl.kind === 'global') {
        emit(OP.DEF_GLOBAL, addConst(fnName), undefined, line);
      } else {
        emit(OP.STORE_LOCAL, decl.slot, undefined, line);
      }
      emit(OP.POP, undefined, undefined, line);
    }
  }

  function parseVarDecl(allowSemi = true) {
    const line = peek().line;
    next(); // let / const / var
    do {
      const id = expect('id', undefined, '变量名');
      const decl = declareVar(id.v);
      if (match('op', '=')) {
        parseExpr();
      } else {
        emit(OP.PUSH_NULL, undefined, undefined, line);
      }
      if (decl.kind === 'global') emit(OP.DEF_GLOBAL, addConst(id.v), undefined, line);
      else emit(OP.STORE_LOCAL, decl.slot, undefined, line);
      emit(OP.POP, undefined, undefined, line);
    } while (match('op', ','));
    if (allowSemi) match('op', ';');
  }

  function parseStatement() {
    const tk = peek();
    if (tk.t === 'op' && tk.v === ';') { next(); return; }
    if (tk.t === 'op' && tk.v === '{') { parseBlock(); return; }
    if (tk.t === 'kw' && (tk.v === 'let' || tk.v === 'const' || tk.v === 'var')) {
      parseVarDecl(true);
      return;
    }
    if (tk.t === 'kw' && tk.v === 'function') {
      next();
      const nameTk = expect('id', undefined, '函数名');
      // Hoist slot so recursion works cleanly!
      if (!cur.isTop) declareVar(nameTk.v);
      parseFunctionBody(nameTk.v, false);
      return;
    }
    if (tk.t === 'kw' && tk.v === 'return') {
      const line = next().line;
      if ((peek().t === 'op' && (peek().v === ';' || peek().v === '}')) || peek().t === 'eof') {
        emit(OP.PUSH_NULL, undefined, undefined, line);
      } else {
        parseExpr();
      }
      match('op', ';');
      emit(OP.RET, undefined, undefined, line);
      return;
    }
    if (tk.t === 'kw' && tk.v === 'if') {
      const line = next().line;
      expect('op', '(', "'('");
      parseExpr();
      expect('op', ')', "')'");
      const jFalse = emit(OP.JMP_IF_FALSE, 0, undefined, line);
      parseStatement();
      if (match('kw', 'else')) {
        const jEnd = emit(OP.JMP, 0, undefined, line);
        patch(jFalse, cur.code.length);
        parseStatement();
        patch(jEnd, cur.code.length);
      } else {
        patch(jFalse, cur.code.length);
      }
      return;
    }
    if (tk.t === 'kw' && tk.v === 'while') {
      const line = next().line;
      const start = cur.code.length;
      const loop = { breaks: [], continues: [], continueTarget: start };
      loopStack.push(loop);
      expect('op', '(', "'('");
      parseExpr();
      expect('op', ')', "')'");
      const jEnd = emit(OP.JMP_IF_FALSE, 0, undefined, line);
      parseStatement();
      emit(OP.JMP, start, undefined, line);
      const endPos = cur.code.length;
      patch(jEnd, endPos);
      for (const b of loop.breaks) patch(b, endPos);
      for (const c of loop.continues) patch(c, start);
      loopStack.pop();
      return;
    }
    if (tk.t === 'kw' && tk.v === 'for') {
      const line = next().line;
      expect('op', '(', "'('");
      if (peek().t === 'kw' && (peek().v === 'let' || peek().v === 'const' || peek().v === 'var')) {
        parseVarDecl(false);
        expect('op', ';', "';'");
      } else if (!(peek().t === 'op' && peek().v === ';')) {
        parseExpr();
        emit(OP.POP);
        expect('op', ';', "';'");
      } else {
        next();
      }
      const condPos = cur.code.length;
      let jEnd = -1;
      if (!(peek().t === 'op' && peek().v === ';')) {
        parseExpr();
        jEnd = emit(OP.JMP_IF_FALSE, 0, undefined, line);
      }
      expect('op', ';', "';'");
      // Skip update until body finishes using jumps
      const jToBody = emit(OP.JMP, 0, undefined, line);
      const updatePos = cur.code.length;
      if (!(peek().t === 'op' && peek().v === ')')) {
        parseExpr();
        emit(OP.POP);
      }
      emit(OP.JMP, condPos, undefined, line);
      expect('op', ')', "')'");
      patch(jToBody, cur.code.length);
      const loop = { breaks: [], continues: [], continueTarget: updatePos };
      loopStack.push(loop);
      parseStatement();
      emit(OP.JMP, updatePos, undefined, line);
      const endPos = cur.code.length;
      if (jEnd >= 0) patch(jEnd, endPos);
      for (const b of loop.breaks) patch(b, endPos);
      for (const c of loop.continues) patch(c, updatePos);
      loopStack.pop();
      return;
    }
    if (tk.t === 'kw' && tk.v === 'switch') {
      const line = next().line;
      expect('op', '(', "'('");
      parseExpr();
      const tmpName = `__sw_${cur.code.length}`;
      const tmpDecl = declareVar(tmpName);
      if (tmpDecl.kind === 'global') emit(OP.DEF_GLOBAL, addConst(tmpName), undefined, line);
      else emit(OP.STORE_LOCAL, tmpDecl.slot, undefined, line);
      emit(OP.POP);
      expect('op', ')', "')'");
      expect('op', '{', "'{'");
      const loop = { breaks: [], continues: null };
      loopStack.push(loop);
      const caseEntries = [];
      let defaultIdx = -1;
      while (!(peek().t === 'op' && peek().v === '}') && peek().t !== 'eof') {
        if (match('kw', 'case')) {
          const valLine = peek().line;
          const flag = caseEntries.length === 0 ? declareVar(`__sm_${cur.code.length}`) : caseEntries[0].flag;
          if (caseEntries.length === 0) {
            emit(OP.PUSH_FALSE, undefined, undefined, valLine);
            if (flag.kind === 'global') emit(OP.DEF_GLOBAL, addConst(flag.name), undefined, valLine);
            else emit(OP.STORE_LOCAL, flag.slot, undefined, valLine);
            emit(OP.POP);
          }
          // If already matched, jump straight to body (fallthrough!)
          if (flag.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(flag.name), undefined, valLine);
          else emit(OP.LOAD_LOCAL, flag.slot, undefined, valLine);
          const jFall = emit(OP.JMP_IF_TRUE, 0, undefined, valLine);
          // Compare switch value == case value
          if (tmpDecl.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(tmpName), undefined, valLine);
          else emit(OP.LOAD_LOCAL, tmpDecl.slot, undefined, valLine);
          parseExpr();
          expect('op', ':', "':'");
          emit(OP.EQ, undefined, undefined, valLine);
          const jSkip = emit(OP.JMP_IF_FALSE, 0, undefined, valLine);
          // Set matched flag = true
          emit(OP.PUSH_TRUE, undefined, undefined, valLine);
          if (flag.kind === 'global') emit(OP.STORE_GLOBAL, addConst(flag.name), undefined, valLine);
          else emit(OP.STORE_LOCAL, flag.slot, undefined, valLine);
          emit(OP.POP);
          patch(jFall, cur.code.length);
          caseEntries.push({ flag });
          while (peek().t !== 'eof' && !(peek().t === 'kw' && (peek().v === 'case' || peek().v === 'default')) && !(peek().t === 'op' && peek().v === '}')) {
            parseStatement();
          }
          patch(jSkip, cur.code.length);
        } else if (match('kw', 'default')) {
          const dLine = peek().line;
          expect('op', ':', "':'");
          let jSkipDef = -1;
          if (caseEntries.length > 0) {
            const flag = caseEntries[0].flag;
            if (flag.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(flag.name), undefined, dLine);
            else emit(OP.LOAD_LOCAL, flag.slot, undefined, dLine);
            jSkipDef = emit(OP.JMP_IF_TRUE, 0, undefined, dLine);
          }
          defaultIdx = cur.code.length;
          while (peek().t !== 'eof' && !(peek().t === 'kw' && (peek().v === 'case' || peek().v === 'default')) && !(peek().t === 'op' && peek().v === '}')) {
            parseStatement();
          }
          if (jSkipDef >= 0) patch(jSkipDef, cur.code.length);
        } else {
          throw new Error(`第 ${peek().line} 行：switch 内期望 case 或 default`);
        }
      }
      expect('op', '}', "'}'");
      const endPos = cur.code.length;
      for (const b of loop.breaks) patch(b, endPos);
      loopStack.pop();
      return;
    }
    if (tk.t === 'kw' && tk.v === 'break') {
      const line = next().line;
      match('op', ';');
      if (!loopStack.length) throw new Error(`第 ${line} 行：break 必须在循环或 switch 内`);
      loopStack[loopStack.length - 1].breaks.push(emit(OP.JMP, 0, undefined, line));
      return;
    }
    if (tk.t === 'kw' && tk.v === 'continue') {
      const line = next().line;
      match('op', ';');
      let found = null;
      for (let k = loopStack.length - 1; k >= 0; k--) {
        if (loopStack[k].continues) { found = loopStack[k]; break; }
      }
      if (!found) throw new Error(`第 ${line} 行：continue 必须在循环内`);
      found.continues.push(emit(OP.JMP, 0, undefined, line));
      return;
    }
    if (tk.t === 'kw' && tk.v === 'try') {
      const line = next().line;
      const jCatch = emit(OP.TRY, 0, undefined, line);
      parseBlock();
      emit(OP.END_TRY, undefined, undefined, line);
      const jEnd = emit(OP.JMP, 0, undefined, line);
      expect('kw', 'catch', 'catch');
      expect('op', '(', "'('");
      const errId = expect('id', undefined, '异常变量名');
      expect('op', ')', "')'");
      patch(jCatch, cur.code.length);
      const decl = declareVar(errId.v);
      if (decl.kind === 'global') emit(OP.DEF_GLOBAL, addConst(errId.v), undefined, line);
      else emit(OP.STORE_LOCAL, decl.slot, undefined, line);
      emit(OP.POP);
      parseBlock();
      patch(jEnd, cur.code.length);
      return;
    }
    if (tk.t === 'kw' && tk.v === 'throw') {
      const line = next().line;
      parseExpr();
      match('op', ';');
      emit(OP.THROW, undefined, undefined, line);
      return;
    }
    parseExpr();
    match('op', ';');
    emit(OP.POP);
  }

  function parseExpr() {
    parseAssign();
  }

  function parseAssign() {
    const startCodeLen = cur.code.length;
    const tk0 = peek();
    // Simple LHS detection by parsing ternary first, then patching last load if assignment follows
    parseTernary();
    const op = peek();
    if (op.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%='].includes(op.v)) {
      const line = next().line;
      const last = cur.code[cur.code.length - 1];
      const compound = op.v !== '=';
      const arithOp = { '+=': OP.ADD, '-=': OP.SUB, '*=': OP.MUL, '/=': OP.DIV, '%=': OP.MOD }[op.v];

      if (last && (last[0] === OP.LOAD_LOCAL || last[0] === OP.LOAD_UP || last[0] === OP.LOAD_GLOBAL)) {
        if (!compound) {
          cur.code.pop();
          cur.lines.pop();
          parseAssign();
          if (last[0] === OP.LOAD_LOCAL) emit(OP.STORE_LOCAL, last[1], undefined, line);
          else if (last[0] === OP.LOAD_UP) emit(OP.STORE_UP, last[1], last[2], line);
          else emit(OP.STORE_GLOBAL, last[1], undefined, line);
        } else {
          parseAssign();
          emit(arithOp, undefined, undefined, line);
          if (last[0] === OP.LOAD_LOCAL) emit(OP.STORE_LOCAL, last[1], undefined, line);
          else if (last[0] === OP.LOAD_UP) emit(OP.STORE_UP, last[1], last[2], line);
          else emit(OP.STORE_GLOBAL, last[1], undefined, line);
        }
        return;
      }
      if (last && last[0] === OP.GET_PROP) {
        if (!compound) {
          cur.code.pop();
          cur.lines.pop();
          parseAssign();
          emit(OP.SET_PROP, undefined, undefined, line);
        } else {
          // Compound property assign: save key/target with simple eval-once? For safety/simplicity, re-use stack:
          // Actually pop GET_PROP, use DUP+SWAP on a temp slot!
          cur.code.pop();
          cur.lines.pop();
          const keyTmp = declareVar(`__ck_${startCodeLen}`);
          const objTmp = declareVar(`__co_${startCodeLen}`);
          // stack: target, key
          if (keyTmp.kind === 'global') emit(OP.DEF_GLOBAL, addConst(keyTmp.name), undefined, line);
          else emit(OP.STORE_LOCAL, keyTmp.slot, undefined, line);
          emit(OP.POP);
          if (objTmp.kind === 'global') emit(OP.DEF_GLOBAL, addConst(objTmp.name), undefined, line);
          else emit(OP.STORE_LOCAL, objTmp.slot, undefined, line);
          // keep target on stack: reload target, key for GET_PROP
          if (keyTmp.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(keyTmp.name), undefined, line);
          else emit(OP.LOAD_LOCAL, keyTmp.slot, undefined, line);
          emit(OP.GET_PROP, undefined, undefined, line);
          parseAssign();
          emit(arithOp, undefined, undefined, line);
          const valTmp = declareVar(`__cv_${startCodeLen}`);
          if (valTmp.kind === 'global') emit(OP.DEF_GLOBAL, addConst(valTmp.name), undefined, line);
          else emit(OP.STORE_LOCAL, valTmp.slot, undefined, line);
          emit(OP.POP);
          if (objTmp.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(objTmp.name), undefined, line);
          else emit(OP.LOAD_LOCAL, objTmp.slot, undefined, line);
          if (keyTmp.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(keyTmp.name), undefined, line);
          else emit(OP.LOAD_LOCAL, keyTmp.slot, undefined, line);
          if (valTmp.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(valTmp.name), undefined, line);
          else emit(OP.LOAD_LOCAL, valTmp.slot, undefined, line);
          emit(OP.SET_PROP, undefined, undefined, line);
        }
        return;
      }
      throw new Error(`第 ${tk0.line} 行：无效的赋值目标`);
    }
  }

  function parseTernary() {
    parseOr();
    if (match('op', '?')) {
      const line = peek().line;
      const jFalse = emit(OP.JMP_IF_FALSE, 0, undefined, line);
      parseAssign();
      const jEnd = emit(OP.JMP, 0, undefined, line);
      expect('op', ':', "':'");
      patch(jFalse, cur.code.length);
      parseAssign();
      patch(jEnd, cur.code.length);
    }
  }

  function parseOr() {
    parseAnd();
    while (match('op', '||')) {
      const line = peek().line;
      emit(OP.DUP, undefined, undefined, line);
      const jEnd = emit(OP.JMP_IF_TRUE, 0, undefined, line);
      emit(OP.POP, undefined, undefined, line);
      parseAnd();
      patch(jEnd, cur.code.length);
    }
  }

  function parseAnd() {
    parseEq();
    while (match('op', '&&')) {
      const line = peek().line;
      emit(OP.DUP, undefined, undefined, line);
      const jEnd = emit(OP.JMP_IF_FALSE, 0, undefined, line);
      emit(OP.POP, undefined, undefined, line);
      parseEq();
      patch(jEnd, cur.code.length);
    }
  }

  function parseEq() {
    parseRel();
    while (peek().t === 'op' && (peek().v === '==' || peek().v === '!=')) {
      const op = next();
      parseRel();
      emit(op.v === '==' ? OP.EQ : OP.NE, undefined, undefined, op.line);
    }
  }

  function parseRel() {
    parseAdd();
    while (peek().t === 'op' && ['<', '<=', '>', '>='].includes(peek().v)) {
      const op = next();
      parseAdd();
      const map = { '<': OP.LT, '<=': OP.LE, '>': OP.GT, '>=': OP.GE };
      emit(map[op.v], undefined, undefined, op.line);
    }
  }

  function parseAdd() {
    parseMul();
    while (peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = next();
      parseMul();
      emit(op.v === '+' ? OP.ADD : OP.SUB, undefined, undefined, op.line);
    }
  }

  function parseMul() {
    parseUnary();
    while (peek().t === 'op' && ['*', '/', '%'].includes(peek().v)) {
      const op = next();
      parseUnary();
      emit(op.v === '*' ? OP.MUL : (op.v === '/' ? OP.DIV : OP.MOD), undefined, undefined, op.line);
    }
  }

  function parseUnary() {
    const tk = peek();
    if (tk.t === 'op' && tk.v === '!') {
      next();
      parseUnary();
      emit(OP.NOT, undefined, undefined, tk.line);
      return;
    }
    if (tk.t === 'op' && tk.v === '-') {
      next();
      parseUnary();
      emit(OP.NEG, undefined, undefined, tk.line);
      return;
    }
    if (tk.t === 'op' && tk.v === '+') {
      next();
      parseUnary();
      return;
    }
    if (tk.t === 'op' && (tk.v === '++' || tk.v === '--')) {
      next();
      const delta = tk.v === '++' ? OP.ADD : OP.SUB;
      parseUnary();
      const last = cur.code[cur.code.length - 1];
      if (last && (last[0] === OP.LOAD_LOCAL || last[0] === OP.LOAD_UP || last[0] === OP.LOAD_GLOBAL)) {
        emit(OP.PUSH_CONST, addConst(1), undefined, tk.line);
        emit(delta, undefined, undefined, tk.line);
        if (last[0] === OP.LOAD_LOCAL) emit(OP.STORE_LOCAL, last[1], undefined, tk.line);
        else if (last[0] === OP.LOAD_UP) emit(OP.STORE_UP, last[1], last[2], tk.line);
        else emit(OP.STORE_GLOBAL, last[1], undefined, tk.line);
      } else {
        throw new Error(`第 ${tk.line} 行：无效的前置自增/自减目标`);
      }
      return;
    }
    parsePostfix();
  }

  function parsePostfix() {
    parsePrimary();
    while (true) {
      const tk = peek();
      if (tk.t === 'op' && tk.v === '.') {
        next();
        const prop = tokens[pos++];
        if (!prop || (prop.t !== 'id' && prop.t !== 'kw')) {
          throw new Error(`第 ${tk.line} 行：'.' 后期望属性名`);
        }
        emit(OP.PUSH_CONST, addConst(prop.v), undefined, tk.line);
        emit(OP.GET_PROP, undefined, undefined, tk.line);
      } else if (tk.t === 'op' && tk.v === '[') {
        next();
        parseExpr();
        expect('op', ']', "']'");
        emit(OP.GET_PROP, undefined, undefined, tk.line);
      } else if (tk.t === 'op' && tk.v === '(') {
        // Check if previous instruction was a builtin load we should fold into OP.BUILTIN!
        const last = cur.code[cur.code.length - 1];
        let builtinName = null;
        if (last && last[0] === OP.LOAD_GLOBAL) {
          const gname = consts[last[1]];
          if (Object.prototype.hasOwnProperty.call(BUILTIN_ID, gname)) {
            builtinName = gname;
            cur.code.pop();
            cur.lines.pop();
          }
        }
        next();
        let argc = 0;
        if (!(peek().t === 'op' && peek().v === ')')) {
          do {
            parseExpr();
            argc++;
          } while (match('op', ','));
        }
        expect('op', ')', "')'");
        if (builtinName !== null) {
          emit(OP.BUILTIN, BUILTIN_ID[builtinName], argc, tk.line);
        } else {
          emit(OP.CALL, argc, undefined, tk.line);
        }
      } else if (tk.t === 'op' && (tk.v === '++' || tk.v === '--')) {
        const last = cur.code[cur.code.length - 1];
        if (last && (last[0] === OP.LOAD_LOCAL || last[0] === OP.LOAD_UP || last[0] === OP.LOAD_GLOBAL)) {
          next();
          const delta = tk.v === '++' ? OP.ADD : OP.SUB;
          // Return old value: stack already has old value from last load!
          emit(OP.DUP, undefined, undefined, tk.line);
          emit(OP.PUSH_CONST, addConst(1), undefined, tk.line);
          emit(delta, undefined, undefined, tk.line);
          if (last[0] === OP.LOAD_LOCAL) emit(OP.STORE_LOCAL, last[1], undefined, tk.line);
          else if (last[0] === OP.LOAD_UP) emit(OP.STORE_UP, last[1], last[2], tk.line);
          else emit(OP.STORE_GLOBAL, last[1], undefined, tk.line);
          emit(OP.POP, undefined, undefined, tk.line);
        } else if (last && last[0] === OP.GET_PROP) {
          next();
          const delta = tk.v === '++' ? OP.ADD : OP.SUB;
          cur.code.pop();
          cur.lines.pop();
          const tag = cur.code.length;
          const kt = declareVar(`__pk_${tag}`);
          const ot = declareVar(`__po_${tag}`);
          const vt = declareVar(`__pv_${tag}`);
          if (kt.kind === 'global') emit(OP.DEF_GLOBAL, addConst(kt.name), undefined, tk.line);
          else emit(OP.STORE_LOCAL, kt.slot, undefined, tk.line);
          emit(OP.POP, undefined, undefined, tk.line);
          if (ot.kind === 'global') emit(OP.DEF_GLOBAL, addConst(ot.name), undefined, tk.line);
          else emit(OP.STORE_LOCAL, ot.slot, undefined, tk.line);
          if (kt.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(kt.name), undefined, tk.line);
          else emit(OP.LOAD_LOCAL, kt.slot, undefined, tk.line);
          emit(OP.GET_PROP, undefined, undefined, tk.line);
          if (vt.kind === 'global') emit(OP.DEF_GLOBAL, addConst(vt.name), undefined, tk.line);
          else emit(OP.STORE_LOCAL, vt.slot, undefined, tk.line);
          emit(OP.POP, undefined, undefined, tk.line);
          if (ot.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(ot.name), undefined, tk.line);
          else emit(OP.LOAD_LOCAL, ot.slot, undefined, tk.line);
          if (kt.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(kt.name), undefined, tk.line);
          else emit(OP.LOAD_LOCAL, kt.slot, undefined, tk.line);
          if (vt.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(vt.name), undefined, tk.line);
          else emit(OP.LOAD_LOCAL, vt.slot, undefined, tk.line);
          emit(OP.PUSH_CONST, addConst(1), undefined, tk.line);
          emit(delta, undefined, undefined, tk.line);
          emit(OP.SET_PROP, undefined, undefined, tk.line);
          emit(OP.POP, undefined, undefined, tk.line);
          if (vt.kind === 'global') emit(OP.LOAD_GLOBAL, addConst(vt.name), undefined, tk.line);
          else emit(OP.LOAD_LOCAL, vt.slot, undefined, tk.line);
        } else {
          break;
        }
      } else {
        break;
      }
    }
  }

  function parsePrimary() {
    const tk = peek();
    if (tk.t === 'num') { next(); emit(OP.PUSH_CONST, addConst(tk.v), undefined, tk.line); return; }
    if (tk.t === 'str') { next(); emit(OP.PUSH_CONST, addConst(tk.v), undefined, tk.line); return; }
    if (tk.t === 'kw' && tk.v === 'true') { next(); emit(OP.PUSH_TRUE, undefined, undefined, tk.line); return; }
    if (tk.t === 'kw' && tk.v === 'false') { next(); emit(OP.PUSH_FALSE, undefined, undefined, tk.line); return; }
    if (tk.t === 'kw' && tk.v === 'null') { next(); emit(OP.PUSH_NULL, undefined, undefined, tk.line); return; }
    if (tk.t === 'kw' && tk.v === 'syscall') {
      next();
      expect('op', '(', "'('");
      let argc = 0;
      if (!(peek().t === 'op' && peek().v === ')')) {
        parseExpr(); // syscall name
        while (match('op', ',')) {
          parseExpr();
          argc++;
        }
      } else {
        throw new Error(`第 ${tk.line} 行：syscall() 需要至少一个系统调用名称参数`);
      }
      expect('op', ')', "')'");
      emit(OP.SYSCALL, argc, undefined, tk.line);
      return;
    }
    if (tk.t === 'kw' && tk.v === 'function') {
      next();
      let fnName = '<anon>';
      if (peek().t === 'id') fnName = next().v;
      parseFunctionBody(fnName, true);
      return;
    }
    if (tk.t === 'id') {
      next();
      emitLoad(tk.v, tk.line);
      return;
    }
    if (tk.t === 'op' && tk.v === '(') {
      next();
      parseExpr();
      expect('op', ')', "')'");
      return;
    }
    if (tk.t === 'op' && tk.v === '[') {
      next();
      let count = 0;
      if (!(peek().t === 'op' && peek().v === ']')) {
        do {
          if (peek().t === 'op' && peek().v === ']') break;
          parseExpr();
          count++;
        } while (match('op', ','));
      }
      expect('op', ']', "']'");
      emit(OP.NEW_ARRAY, count, undefined, tk.line);
      return;
    }
    if (tk.t === 'op' && tk.v === '{') {
      next();
      let count = 0;
      if (!(peek().t === 'op' && peek().v === '}')) {
        do {
          if (peek().t === 'op' && peek().v === '}') break;
          const kt = next();
          if (kt.t === 'id' || kt.t === 'kw' || kt.t === 'str' || kt.t === 'num') {
            emit(OP.PUSH_CONST, addConst(String(kt.v)), undefined, kt.line);
            if (match('op', ':')) {
              parseExpr();
            } else if (kt.t === 'id') {
              emitLoad(kt.v, kt.line);
            } else {
              throw new Error(`第 ${kt.line} 行：对象字面量缺少 ':'`);
            }
            count++;
          } else {
            throw new Error(`第 ${kt.line} 行：无效的对象键`);
          }
        } while (match('op', ','));
      }
      expect('op', '}', "'}'");
      emit(OP.NEW_OBJECT, count, undefined, tk.line);
      return;
    }
    throw new Error(`第 ${tk.line} 行：意外的符号 '${tk.v || tk.t}'`);
  }

  return parseProgram();
}

module.exports = { compileSysScript, tokenize };
