/* 嵌套系统 —— 程序语言编译器（宿主参考实现）
 * 源文件（.prog）→ 可执行形式（扁平节点数组，JSON 可序列化）。
 * 同一份语法也由系统内的 /System/compiler.prog 自举实现。
 * 语言是 JavaScript 的一个子集：var / if / while / for / function / return /
 * break / continue / try-catch / throw / 表达式（算术、比较、逻辑、三元、数组、对象、成员访问）。
 */
(function (root) {
  'use strict';
  var NOS = root.NOS = root.NOS || {};

  var GLOBALS = ['ARGS', 'arguments', 'undefined', 'Math', 'JSON', 'Object', 'Array', 'String', 'Number', 'Boolean',
    'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'sys', 'exec', 'console'];
  var KEYWORDS = { var: 1, if: 1, else: 1, while: 1, for: 1, return: 1, break: 1, continue: 1,
    function: 1, true: 1, false: 1, null: 1, typeof: 1, try: 1, catch: 1, throw: 1, in: 1, delete: 1 };

  function isIdStart(c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c === '$' || c.charCodeAt(0) > 127; }
  function isIdChar(c) { return isIdStart(c) || (c >= '0' && c <= '9'); }
  function isDigit(c) { return c >= '0' && c <= '9'; }

  function lex(src) {
    var toks = [], i = 0, n = src.length, line = 1;
    while (i < n) {
      var c = src.charAt(i);
      if (c === '\n') { line++; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
      if (c === '/' && src.charAt(i + 1) === '/') { while (i < n && src.charAt(i) !== '\n') i++; continue; }
      if (c === '/' && src.charAt(i + 1) === '*') {
        i += 2;
        while (i < n && !(src.charAt(i) === '*' && src.charAt(i + 1) === '/')) { if (src.charAt(i) === '\n') line++; i++; }
        i += 2; continue;
      }
      if (isDigit(c) || (c === '.' && isDigit(src.charAt(i + 1)))) {
        var s = i;
        if (c === '0' && (src.charAt(i + 1) === 'x' || src.charAt(i + 1) === 'X')) {
          i += 2; while (i < n && /[0-9a-fA-F]/.test(src.charAt(i))) i++;
          toks.push(['num', parseInt(src.substring(s, i), 16), line]); continue;
        }
        while (i < n && isDigit(src.charAt(i))) i++;
        if (src.charAt(i) === '.') { i++; while (i < n && isDigit(src.charAt(i))) i++; }
        if (src.charAt(i) === 'e' || src.charAt(i) === 'E') {
          i++;
          if (src.charAt(i) === '+' || src.charAt(i) === '-') i++;
          while (i < n && isDigit(src.charAt(i))) i++;
        }
        toks.push(['num', parseFloat(src.substring(s, i)), line]); continue;
      }
      if (c === '"' || c === "'") {
        var q = c, buf = '', startLine = line; i++;
        while (i < n && src.charAt(i) !== q) {
          var ch = src.charAt(i);
          if (ch === '\\') {
            i++; var e = src.charAt(i);
            if (e === 'n') buf += '\n'; else if (e === 't') buf += '\t'; else if (e === 'r') buf += '\r';
            else if (e === '0') buf += '\0'; else if (e === 'u') { buf += String.fromCharCode(parseInt(src.substr(i + 1, 4), 16)); i += 4; }
            else buf += e;
            i++;
          } else { if (ch === '\n') line++; buf += ch; i++; }
        }
        i++;
        toks.push(['str', buf, startLine]); continue;
      }
      if (isIdStart(c)) {
        var s2 = i; while (i < n && isIdChar(src.charAt(i))) i++;
        var w = src.substring(s2, i);
        toks.push([KEYWORDS[w] ? 'kw' : 'id', w, line]); continue;
      }
      var three = src.substr(i, 3), two = src.substr(i, 2);
      if (three === '===' || three === '!==') { toks.push(['op', three, line]); i += 3; continue; }
      if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||' ||
        two === '+=' || two === '-=' || two === '*=' || two === '/=' || two === '%=' || two === '++' || two === '--' ||
        two === '<<' || two === '>>') { toks.push(['op', two, line]); i += 2; continue; }
      if ('+-*/%!<>?:.,;()[]{}=&|^'.indexOf(c) >= 0) { toks.push(['op', c, line]); i++; continue; }
      throw new Error('词法错误：第 ' + line + ' 行无法识别的字符 "' + c + '"');
    }
    toks.push(['eof', null, line]);
    return toks;
  }

  function hashStr(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) & 1073741823;
    return h.toString(16);
  }

  // 源码指纹：长度 + 每 61 个字符抽一个样。用于核对 .x 是否对应当前源码，
  // 开销与源码长度成正比但常数极小（内核在每次启动程序前都要算一遍）。
  function srcSig(s) {
    var h = 5381, n = s.length;
    for (var i = 0; i < n; i += 61) h = ((h * 33) ^ s.charCodeAt(i)) & 1073741823;
    h = ((h * 33) ^ n) & 1073741823;
    return n + '-' + h.toString(16);
  }
  NOS.srcSig = srcSig;

  function compile(src, name) {
    var toks = lex(src);
    var pos = 0, nodes = [], fns = [], scopes = [], deferred = [], line = 1;

    function peek(o) { return toks[pos + (o || 0)]; }
    function next() { var t = toks[pos++]; line = t[2]; return t; }
    function isOp(v, o) { var t = toks[pos + (o || 0)]; return t[0] === 'op' && t[1] === v; }
    function isKw(v, o) { var t = toks[pos + (o || 0)]; return t[0] === 'kw' && t[1] === v; }
    function expectOp(v) { if (!isOp(v)) throw new Error('语法错误：第 ' + peek()[2] + ' 行期望 "' + v + '"，实际 "' + peek()[1] + '"'); return next(); }
    function expectKw(v) { if (!isKw(v)) throw new Error('语法错误：第 ' + peek()[2] + ' 行期望 ' + v); return next(); }

    function mk(t, props) {
      var o = { t: t, ln: line };
      if (props) for (var k in props) o[k] = props[k];
      nodes.push(o);
      return nodes.length - 1;
    }

    function curScope() { return scopes[scopes.length - 1]; }
    function pushScope(fnIndex) {
      var sc = { vars: {}, count: 0, fn: fnIndex, parent: scopes.length ? scopes[scopes.length - 1] : null };
      scopes.push(sc); return sc;
    }
    function popScope() { return scopes.pop(); }
    function declare(name) {
      var sc = curScope();
      if (sc.vars[name] === undefined) sc.vars[name] = sc.count++;
      return sc.vars[name];
    }
    function lookup(name, fromScope) {
      var d = 0, sc = fromScope;
      while (sc) { if (sc.vars[name] !== undefined) return { d: d, s: sc.vars[name] }; sc = sc.parent; d++; }
      return null;
    }
    // 尚未见到声明的标识符先记下来，等整份程序解析完再解析（var 声明会提升）。
    // 赋值与自增节点会拷贝目标变量的槽位，所以它们也要跟着延迟解析。
    var pending = {};
    function refVar(name) {
      var r = lookup(name, curScope());
      var id = mk('var', { d: 0, s: 0, n: name });
      if (r) { nodes[id].d = r.d; nodes[id].s = r.s; }
      else {
        var df = { id: id, name: name, sc: curScope(), ln: line };
        deferred.push(df);
        pending[id] = df;
      }
      return id;
    }
    function deferFrom(srcId, newId) {
      var df = pending[srcId];
      if (!df) return;
      var d2 = { id: newId, name: df.name, sc: df.sc, ln: line };
      deferred.push(d2);
      pending[newId] = d2;
    }

    // ---- 表达式 ----
    function parseExpr() { return parseAssign(); }
    function parseAssign() {
      var left = parseTernary();
      var t = peek();
      if (t[0] === 'op' && (t[1] === '=' || t[1] === '+=' || t[1] === '-=' || t[1] === '*=' || t[1] === '/=' || t[1] === '%=')) {
        next();
        var op = t[1];
        var right = parseAssign();
        var ln = nodes[left];
        var value = right;
        if (op !== '=') {
          var bin = mk('bin', { o: op.charAt(0), l: left, r: right });
          value = bin;
        }
        if (ln.t === 'var') { var aid = mk('asg', { d: ln.d, s: ln.s, v: value }); deferFrom(left, aid); return aid; }
        if (ln.t === 'idx') return mk('sid', { o: ln.o, k: ln.k, v: value });
        if (ln.t === 'dot') return mk('sdot', { o: ln.o, k: ln.k, v: value });
        throw new Error('语法错误：第 ' + line + ' 行不能给该表达式赋值');
      }
      return left;
    }
    function parseTernary() {
      var c = parseOr();
      if (isOp('?')) {
        next(); var a = parseAssign(); expectOp(':'); var b = parseAssign();
        return mk('cnd', { c: c, a: a, b: b });
      }
      return c;
    }
    function binLevel(nextFn, ops) {
      return function () {
        var l = nextFn();
        for (;;) {
          var t = peek();
          if (t[0] === 'op' && ops.indexOf(t[1]) >= 0) {
            next(); var r = nextFn();
            if (t[1] === '&&') l = mk('and', { l: l, r: r });
            else if (t[1] === '||') l = mk('or', { l: l, r: r });
            else l = mk('bin', { o: t[1], l: l, r: r });
          } else return l;
        }
      };
    }
    var parseOr = binLevel(function () { return parseAnd(); }, ['||']);
    var parseAnd = binLevel(function () { return parseBitOr(); }, ['&&']);
    var parseBitOr = binLevel(function () { return parseBitXor(); }, ['|']);
    var parseBitXor = binLevel(function () { return parseBitAnd(); }, ['^']);
    var parseBitAnd = binLevel(function () { return parseEq(); }, ['&']);
    var parseEq = binLevel(function () { return parseRel(); }, ['==', '!=', '===', '!==']);
    var parseRel = binLevel(function () { return parseAdd(); }, ['<', '>', '<=', '>=']);
    var parseAdd = binLevel(function () { return parseMul(); }, ['+', '-']);
    var parseMul = binLevel(function () { return parseUnary(); }, ['*', '/', '%']);
    function incdec(left, op, isPost) {
      var ln = nodes[left];
      if (isPost) {
        if (ln.t === 'var') { var pid = mk('pinc', { d: ln.d, s: ln.s, o: op }); deferFrom(left, pid); return pid; }
        if (ln.t === 'idx') return mk('pinc', { o: ln.o, k: ln.k, p: op });
        if (ln.t === 'dot') return mk('pinc', { o: ln.o, k: mk('str', { v: ln.k }), p: op });
        throw new Error('语法错误：第 ' + line + ' 行 ++/-- 只能作用于变量或成员');
      }
      var one = mk('num', { v: 1 });
      var bin = mk('bin', { o: op, l: left, r: one });
      if (ln.t === 'var') { var aid2 = mk('asg', { d: ln.d, s: ln.s, v: bin }); deferFrom(left, aid2); return aid2; }
      if (ln.t === 'idx') return mk('sid', { o: ln.o, k: ln.k, v: bin });
      if (ln.t === 'dot') return mk('sdot', { o: ln.o, k: ln.k, v: bin });
      throw new Error('语法错误：第 ' + line + ' 行 ++/-- 只能作用于变量或成员');
    }
    function parseUnary() {
      var t = peek();
      if (t[0] === 'op' && (t[1] === '!' || t[1] === '-' || t[1] === '+')) { next(); return mk('un', { o: t[1], e: parseUnary() }); }
      if (t[0] === 'op' && (t[1] === '++' || t[1] === '--')) { next(); return incdec(parseUnary(), t[1] === '++' ? '+' : '-', false); }
      if (t[0] === 'kw' && t[1] === 'typeof') { next(); return mk('un', { o: 'typeof', e: parseUnary() }); }
      return parsePostfix();
    }
    function parsePostfix() {
      var e = parsePrimary();
      for (;;) {
        if (isOp('.')) { next(); var id = next(); if (id[0] !== 'id' && id[0] !== 'kw') throw new Error('语法错误：第 ' + line + ' 行属性名无效'); e = mk('dot', { o: e, k: id[1] }); }
        else if (isOp('[')) { next(); var k = parseExpr(); expectOp(']'); e = mk('idx', { o: e, k: k }); }
        else if (isOp('(')) {
          next(); var args = [];
          if (!isOp(')')) { for (;;) { args.push(parseExpr()); if (isOp(',')) { next(); continue; } break; } }
          expectOp(')');
          e = mk('call', { f: e, a: args });
        }
        else if (isOp('++') || isOp('--')) { var op = next()[1]; return incdec(e, op === '++' ? '+' : '-', true); }
        else return e;
      }
    }
    function parsePrimary() {
      var t = peek();
      if (t[0] === 'num') { next(); return mk('num', { v: t[1] }); }
      if (t[0] === 'str') { next(); return mk('str', { v: t[1] }); }
      if (t[0] === 'kw' && (t[1] === 'true' || t[1] === 'false' || t[1] === 'null')) { next(); return mk('lit', { v: t[1] === 'true' ? true : (t[1] === 'false' ? false : null) }); }
      if (t[0] === 'id') { next(); return refVar(t[1]); }
      if (t[0] === 'op' && t[1] === '(') { next(); var e = parseExpr(); expectOp(')'); return e; }
      if (t[0] === 'op' && t[1] === '[') {
        next(); var items = [];
        if (!isOp(']')) { for (;;) { items.push(parseExpr()); if (isOp(',')) { next(); if (isOp(']')) break; continue; } break; } }
        expectOp(']'); return mk('arr', { e: items });
      }
      if (t[0] === 'op' && t[1] === '{') {
        next(); var keys = [], vals = [];
        if (!isOp('}')) {
          for (;;) {
            var kt = next();
            var key = kt[1];
            if (kt[0] === 'num') key = String(kt[1]);
            else if (kt[0] !== 'id' && kt[0] !== 'str' && kt[0] !== 'kw') throw new Error('语法错误：第 ' + line + ' 行对象键无效');
            expectOp(':');
            keys.push(key); vals.push(parseExpr());
            if (isOp(',')) { next(); if (isOp('}')) break; continue; }
            break;
          }
        }
        expectOp('}'); return mk('obj', { k: keys, e: vals });
      }
      if (t[0] === 'kw' && t[1] === 'function') { next(); return parseFunction(false); }
      throw new Error('语法错误：第 ' + line + ' 行意外的符号 "' + (t[1] === null ? 'EOF' : t[1]) + '"');
    }

    function parseFunction(isDecl) {
      var fname = null;
      if (isDecl) { var nt = next(); fname = nt[1]; }
      else if (peek()[0] === 'id') { fname = next()[1]; }
      expectOp('(');
      var idx = fns.length;
      var fn = { name: fname || '', ps: [], ns: 0, body: -1, slot: -1, owner: curScope().fn };
      fns.push(fn);
      var sc = pushScope(idx);
      declare('arguments');
      if (!isOp(')')) {
        for (;;) {
          var pt = next();
          if (pt[0] !== 'id') throw new Error('语法错误：第 ' + line + ' 行参数名无效');
          fn.ps.push(declare(pt[1]));
          if (isOp(',')) { next(); continue; }
          break;
        }
      }
      expectOp(')');
      fn.body = parseBlock();
      fn.ns = sc.count;
      popScope();
      if (isDecl) {
        var slot = declare(fname);
        fn.slot = slot;
        return -1;
      }
      return mk('fn', { i: idx });
    }

    function parseBlock() {
      expectOp('{');
      var stmts = [];
      while (!isOp('}')) {
        if (peek()[0] === 'eof') throw new Error('语法错误：第 ' + line + ' 行缺少 "}"');
        stmts.push(parseStmt());
      }
      expectOp('}');
      return mk('blk', { e: stmts });
    }

    function parseStmt() {
      var t = peek();
      if (t[0] === 'kw') {
        if (t[1] === 'var') {
          next();
          var decls = [];
          for (;;) {
            var nt = next();
            if (nt[0] !== 'id') throw new Error('语法错误：第 ' + line + ' 行变量名无效');
            var slot = declare(nt[1]);
            var v = -1;
            if (isOp('=')) { next(); v = parseAssign(); }
            decls.push({ s: slot, v: v });
            if (isOp(',')) { next(); continue; }
            break;
          }
          if (isOp(';')) next();
          return mk('vdc', { d: decls });
        }
        if (t[1] === 'if') {
          next(); expectOp('('); var c = parseExpr(); expectOp(')');
          var a = parseStmt();
          var b = -1;
          if (isKw('else')) { next(); b = parseStmt(); }
          return mk('if', { c: c, a: a, b: b });
        }
        if (t[1] === 'while') {
          next(); expectOp('('); var wc = parseExpr(); expectOp(')');
          var wb = parseStmt();
          return mk('whl', { c: wc, b: wb });
        }
        if (t[1] === 'for') {
          next(); expectOp('(');
          var init = -1, cond = -1, step = -1, body, isIn = false, inName = null, inExpr = -1, inSlot = -1;
          if (isOp(';')) next();
          else if (isKw('var')) {
            next(); var vt = next(); inName = vt[1];
            var slot2 = declare(inName);
            if (isKw('in')) {
              next(); isIn = true; inExpr = parseExpr(); expectOp(')');
              inSlot = slot2;
            } else {
              var v2 = -1;
              if (isOp('=')) { next(); v2 = parseAssign(); }
              init = mk('vdc', { d: [{ s: slot2, v: v2 }] });
              expectOp(';');
            }
          } else { init = mk('exp', { e: parseExpr() }); expectOp(';'); }
          if (isIn) {
            body = parseStmt();
            return mk('forin', { s: inSlot, o: inExpr, b: body });
          }
          if (!isOp(';')) cond = parseExpr();
          expectOp(';');
          if (!isOp(')')) step = mk('exp', { e: parseExpr() });
          expectOp(')');
          body = parseStmt();
          return mk('for', { i: init, c: cond, s: step, b: body });
        }
        if (t[1] === 'return') {
          next();
          var rv = -1;
          if (!isOp(';') && !isOp('}') && peek()[0] !== 'eof') rv = parseExpr();
          if (isOp(';')) next();
          return mk('ret', { v: rv });
        }
        if (t[1] === 'break') { next(); if (isOp(';')) next(); return mk('brk', {}); }
        if (t[1] === 'continue') { next(); if (isOp(';')) next(); return mk('cnt', {}); }
        if (t[1] === 'throw') { next(); var tv = parseExpr(); if (isOp(';')) next(); return mk('thr', { v: tv }); }
        if (t[1] === 'try') {
          next();
          var tb = parseBlock();
          var cb = -1, cs = -1;
          if (isKw('catch')) {
            next(); expectOp('('); var ct = next(); cs = declare(ct[1]); expectOp(')');
            cb = parseBlock();
          }
          return mk('try', { b: tb, c: cb, s: cs });
        }
        if (t[1] === 'function') { next(); parseFunction(true); return mk('blk', { e: [] }); }
        if (t[1] === 'delete') {
          next();
          var de = parsePostfix();
          var dn = nodes[de];
          if (isOp(';')) next();
          if (dn.t === 'idx') return mk('del', { o: dn.o, k: dn.k });
          if (dn.t === 'dot') return mk('del', { o: dn.o, k: mk('str', { v: dn.k }) });
          throw new Error('语法错误：第 ' + line + ' 行 delete 只能作用于成员');
        }
      }
      if (t[0] === 'op' && t[1] === '{') return parseBlock();
      var e = parseExpr();
      if (isOp(';')) next();
      return mk('exp', { e: e });
    }

    // ---- 顶层 ----
    pushScope(-1);
    for (var gi = 0; gi < GLOBALS.length; gi++) declare(GLOBALS[gi]);
    var main = mk('blk', { e: [] });
    var stmts = [];
    while (peek()[0] !== 'eof') stmts.push(parseStmt());
    nodes[main].e = stmts;
    var gslots = curScope().count;

    // 延迟解析的标识符
    for (var di = 0; di < deferred.length; di++) {
      var df = deferred[di];
      var r = lookup(df.name, df.sc);
      if (!r) throw new Error('编译错误：第 ' + df.ln + ' 行未声明的标识符 "' + df.name + '"');
      nodes[df.id].d = r.d; nodes[df.id].s = r.s;
    }
    popScope();

    return {
      v: 1, name: name || 'program', hash: hashStr(src), gs: gslots,
      fns: fns, main: main, nodes: nodes, globals: GLOBALS
    };
  }

  NOS.GLOBALS = GLOBALS;
  NOS.compile = compile;
  NOS.compileToText = function (src, name) { return JSON.stringify(compile(src, name)); };
  NOS.lex = lex;
})(typeof window !== 'undefined' ? window : globalThis);
