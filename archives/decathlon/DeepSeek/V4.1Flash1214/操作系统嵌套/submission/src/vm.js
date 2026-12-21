// NestedOS program language: a small dynamically typed, resumable stack VM.
// Programs are stored as plain source in each system's VFS.  The VM executes
// a bounded number of bytecode instructions per logical work unit so a tight
// loop can always be preempted by the system scheduler.

export const OPS_PER_UNIT = 8;

export class VMRuntimeError extends Error {
  constructor(message, line = 0) {
    super(message);
    this.name = 'VMRuntimeError';
    this.line = line;
  }
}

// ---------------------------------------------------------------------------
// Lexer
// ---------------------------------------------------------------------------
const KEYWORDS = new Set(['let', 'if', 'else', 'while', 'return', 'break', 'continue', 'true', 'false', 'null', 'proc', 'syscall', 'setting']);
const TWO_CHAR = new Set(['==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=']);

function lex(source) {
  const tokens = [];
  let i = 0, line = 1, col = 1;
  const n = source.length;
  const push = (type, value) => tokens.push({ type, value, line, col });
  const adv = () => { if (source[i] === '\n') { line++; col = 1; } else col++; i++; };
  while (i < n) {
    const ch = source[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') { adv(); continue; }
    if (ch === '/' && source[i + 1] === '/') { while (i < n && source[i] !== '\n') adv(); continue; }
    if (ch === '#') { while (i < n && source[i] !== '\n') adv(); continue; }
    if (ch === '/' && source[i + 1] === '*') {
      adv(); adv();
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) adv();
      if (i < n) { adv(); adv(); }
      continue;
    }
    const startLine = line, startCol = col;
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(source[i + 1] || ''))) {
      let s = '';
      while (i < n && /[0-9]/.test(source[i])) { s += source[i]; adv(); }
      if (source[i] === '.') { s += '.'; adv(); while (i < n && /[0-9]/.test(source[i])) { s += source[i]; adv(); } }
      if (source[i] === 'e' || source[i] === 'E') {
        let e = source[i]; adv();
        if (source[i] === '+' || source[i] === '-') { e += source[i]; adv(); }
        while (i < n && /[0-9]/.test(source[i])) { e += source[i]; adv(); }
        s += e;
      }
      tokens.push({ type: 'num', value: Number(s), line: startLine, col: startCol });
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch; adv();
      let s = '';
      while (i < n && source[i] !== quote) {
        if (source[i] === '\\') {
          adv();
          const e = source[i];
          if (e === 'n') s += '\n';
          else if (e === 't') s += '\t';
          else if (e === 'r') s += '\r';
          else if (e === '"' || e === "'" || e === '\\') s += e;
          else s += e || '';
          if (i < n) adv();
        } else { s += source[i]; adv(); }
      }
      if (source[i] !== quote) throw new SyntaxError(`第 ${startLine} 行：字符串没有闭合`);
      adv();
      tokens.push({ type: 'str', value: s, line: startLine, col: startCol });
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let s = '';
      while (i < n && /[A-Za-z0-9_$]/.test(source[i])) { s += source[i]; adv(); }
      tokens.push({ type: KEYWORDS.has(s) ? 'kw' : 'id', value: s, line: startLine, col: startCol });
      continue;
    }
    if (TWO_CHAR.has(ch + (source[i + 1] || ''))) {
      const s = ch + source[i + 1]; adv(); adv();
      tokens.push({ type: 'op', value: s, line: startLine, col: startCol });
      continue;
    }
    if ('+-*/%<>=!&|(){}[];,:.?'.includes(ch)) {
      adv();
      tokens.push({ type: 'op', value: ch, line: startLine, col: startCol });
      continue;
    }
    throw new SyntaxError(`第 ${startLine} 行：无法识别的字符 “${ch}”`);
  }
  tokens.push({ type: 'eof', value: '<eof>', line, col });
  return tokens;
}

// ---------------------------------------------------------------------------
// Parser → AST
// ---------------------------------------------------------------------------
class Parser {
  constructor(tokens) { this.tokens = tokens; this.pos = 0; this.loopDepth = 0; this.funcDepth = 0; }
  peek(o = 0) { return this.tokens[Math.min(this.pos + o, this.tokens.length - 1)]; }
  next() { return this.tokens[this.pos++]; }
  is(type, value) { const t = this.peek(); return t.type === type && (value === undefined || t.value === value); }
  matchOp(v) { if (this.is('op', v)) { this.next(); return true; } return false; }
  matchKw(v) { if (this.is('kw', v)) { this.next(); return true; } return false; }
  expectOp(v) { if (!this.matchOp(v)) throw this.err(`需要 “${v}”`); }
  expectKw(v) { if (!this.matchKw(v)) throw this.err(`需要关键字 ${v}`); }
  expectId(what = '标识符') {
    const t = this.peek();
    if (t.type !== 'id' && t.type !== 'kw') throw this.err(`需要${what}`);
    this.next(); return t.value;
  }
  err(msg) {
    const t = this.peek();
    return new SyntaxError(`第 ${t.line} 行第 ${t.col} 列：${msg}（遇到 “${t.value}”）`);
  }

  parseProgram() {
    const settings = [];
    const functions = [];
    const syscalls = [];
    const top = [];
    while (!this.is('eof')) {
      if (this.matchOp(';')) continue;
      if (this.is('kw', 'setting')) {
        this.next();
        const name = this.expectId('配置名');
        this.expectOp('=');
        const value = this.parseExpression();
        this.expectOp(';');
        settings.push({ name, value, line: this.peek().line });
        continue;
      }
      if (this.is('kw', 'proc') || this.is('kw', 'syscall')) {
        const kind = this.next().value;
        const name = this.expectId('函数名');
        this.expectOp('(');
        const params = [];
        if (!this.is('op', ')')) {
          params.push(this.expectId('参数名'));
          while (this.matchOp(',')) params.push(this.expectId('参数名'));
        }
        this.expectOp(')');
        this.funcDepth++;
        const body = this.parseBlock();
        this.funcDepth--;
        const fn = { name, params, body, kind };
        (kind === 'syscall' ? syscalls : functions).push(fn);
        continue;
      }
      const stmt = this.parseStatement();
      if (stmt) top.push(stmt);
    }
    return { settings, functions, syscalls, top };
  }

  parseBlock() {
    this.expectOp('{');
    const body = [];
    while (!this.is('op', '}')) {
      if (this.is('eof')) throw this.err('缺少右花括号 “}”');
      const s = this.parseStatement();
      if (s) body.push(s);
    }
    this.expectOp('}');
    return { type: 'Block', body };
  }

  parseStatement() {
    const t = this.peek();
    if (this.matchOp(';')) return null;
    if (this.is('op', '{')) return this.parseBlock();
    if (this.is('kw', 'let')) {
      this.next();
      const name = this.expectId('变量名');
      let init = null;
      if (this.matchOp('=')) init = this.parseExpression();
      this.expectOp(';');
      return { type: 'Let', name, init, line: t.line };
    }
    if (this.is('kw', 'if')) {
      this.next(); this.expectOp('(');
      const test = this.parseExpression();
      this.expectOp(')');
      const cons = this.parseStatement();
      let alt = null;
      if (this.matchKw('else')) alt = this.parseStatement();
      return { type: 'If', test, cons, alt, line: t.line };
    }
    if (this.is('kw', 'while')) {
      this.next(); this.expectOp('(');
      const test = this.parseExpression();
      this.expectOp(')');
      this.loopDepth++;
      const body = this.parseStatement();
      this.loopDepth--;
      return { type: 'While', test, body, line: t.line };
    }
    if (this.is('kw', 'return')) {
      this.next();
      let value = null;
      if (!this.is('op', ';')) value = this.parseExpression();
      this.expectOp(';');
      if (!this.funcDepth) throw this.err('return 只能出现在 proc / syscall 内');
      return { type: 'Return', value, line: t.line };
    }
    if (this.is('kw', 'break') || this.is('kw', 'continue')) {
      const kind = this.next().value;
      this.expectOp(';');
      if (!this.loopDepth) throw this.err(`${kind} 只能出现在 while 循环内`);
      return { type: kind === 'break' ? 'Break' : 'Continue', line: t.line };
    }
    // assignment: id (=|+=|-=|*=|/=) expr ;
    if ((t.type === 'id' || t.type === 'kw') && ['=', '+=', '-=', '*=', '/='].includes(this.peek(1).value) && this.peek(1).type === 'op') {
      const name = this.next().value;
      const op = this.next().value;
      const value = this.parseExpression();
      this.expectOp(';');
      return { type: 'Assign', name, op, value, line: t.line };
    }
    // indexed assignment: id [ expr ] = expr ;
    if ((t.type === 'id' || t.type === 'kw') && this.peek(1).type === 'op' && this.peek(1).value === '[') {
      const save = this.pos;
      const name = this.next().value;
      this.next(); // [
      const idx = this.parseExpression();
      if (this.matchOp(']') && this.is('op', '=')) {
        this.next();
        const value = this.parseExpression();
        this.expectOp(';');
        return { type: 'IndexAssign', name, index: idx, value, line: t.line };
      }
      this.pos = save;
    }
    const expr = this.parseExpression();
    this.expectOp(';');
    return { type: 'ExprStmt', expr, line: t.line };
  }

  parseExpression() { return this.parseOr(); }
  parseOr() {
    let left = this.parseAnd();
    while (this.matchOp('||')) left = { type: 'Binary', op: '||', left, right: this.parseAnd(), line: left.line };
    return left;
  }
  parseAnd() {
    let left = this.parseEquality();
    while (this.matchOp('&&')) left = { type: 'Binary', op: '&&', left, right: this.parseEquality(), line: left.line };
    return left;
  }
  parseEquality() {
    let left = this.parseComparison();
    while (this.is('op', '==') || this.is('op', '!=')) {
      const op = this.next().value;
      left = { type: 'Binary', op, left, right: this.parseComparison(), line: left.line };
    }
    return left;
  }
  parseComparison() {
    let left = this.parseAdditive();
    while (['<', '<=', '>', '>='].some((o) => this.is('op', o))) {
      const op = this.next().value;
      left = { type: 'Binary', op, left, right: this.parseAdditive(), line: left.line };
    }
    return left;
  }
  parseAdditive() {
    let left = this.parseMultiplicative();
    while (this.is('op', '+') || this.is('op', '-')) {
      const op = this.next().value;
      left = { type: 'Binary', op, left, right: this.parseMultiplicative(), line: left.line };
    }
    return left;
  }
  parseMultiplicative() {
    let left = this.parseUnary();
    while (this.is('op', '*') || this.is('op', '/') || this.is('op', '%')) {
      const op = this.next().value;
      left = { type: 'Binary', op, left, right: this.parseUnary(), line: left.line };
    }
    return left;
  }
  parseUnary() {
    if (this.is('op', '!') || this.is('op', '-') || this.is('op', '+')) {
      const op = this.next();
      return { type: 'Unary', op: op.value, arg: this.parseUnary(), line: op.line };
    }
    return this.parsePostfix();
  }
  parsePostfix() {
    let expr = this.parsePrimary();
    for (;;) {
      if (this.matchOp('.')) {
        const prop = this.expectId('属性名');
        if (this.matchOp('(')) {
          const args = this.parseArgs(')');
          if (expr.type === 'Var' && expr.name === 'sys') {
            expr = { type: 'SysCall', method: prop, args, line: expr.line };
          } else {
            expr = { type: 'MethodCall', object: expr, method: prop, args, line: expr.line };
          }
        } else {
          expr = { type: 'Member', object: expr, prop, line: expr.line };
        }
        continue;
      }
      if (this.matchOp('[')) {
        const index = this.parseExpression();
        this.expectOp(']');
        expr = { type: 'Index', object: expr, index, line: expr.line };
        continue;
      }
      if (this.is('op', '(')) {
        this.next();
        const args = this.parseArgs(')');
        expr = { type: 'Call', callee: expr, args, line: expr.line };
        continue;
      }
      return expr;
    }
  }
  parseArgs(close) {
    const args = [];
    if (!this.is('op', close)) {
      args.push(this.parseExpression());
      while (this.matchOp(',')) args.push(this.parseExpression());
    }
    this.expectOp(close);
    return args;
  }
  parsePrimary() {
    const t = this.peek();
    if (t.type === 'num') { this.next(); return { type: 'Num', value: t.value, line: t.line }; }
    if (t.type === 'str') { this.next(); return { type: 'Str', value: t.value, line: t.line }; }
    if (this.is('kw', 'true')) { this.next(); return { type: 'Bool', value: true, line: t.line }; }
    if (this.is('kw', 'false')) { this.next(); return { type: 'Bool', value: false, line: t.line }; }
    if (this.is('kw', 'null')) { this.next(); return { type: 'Null', line: t.line }; }
    if (t.type === 'id' || t.type === 'kw') { this.next(); return { type: 'Var', name: t.value, line: t.line }; }
    if (this.matchOp('(')) {
      const e = this.parseExpression();
      this.expectOp(')');
      return e;
    }
    if (this.matchOp('[')) {
      const items = [];
      if (!this.is('op', ']')) {
        items.push(this.parseExpression());
        while (this.matchOp(',')) { if (this.is('op', ']')) break; items.push(this.parseExpression()); }
      }
      this.expectOp(']');
      return { type: 'Array', items, line: t.line };
    }
    if (this.matchOp('{')) {
      const entries = [];
      if (!this.is('op', '}')) {
        for (;;) {
          const kt = this.peek();
          let key;
          if (kt.type === 'id' || kt.type === 'kw' || kt.type === 'str') { key = kt.value; this.next(); }
          else throw this.err('对象字面量需要字段名');
          this.expectOp(':');
          entries.push({ key, value: this.parseExpression() });
          if (!this.matchOp(',')) break;
          if (this.is('op', '}')) break;
        }
      }
      this.expectOp('}');
      return { type: 'Object', entries, line: t.line };
    }
    throw this.err('无法解析的表达式');
  }
}

// ---------------------------------------------------------------------------
// Compiler → stack bytecode
// ---------------------------------------------------------------------------
export function evalConst(node) {
  if (!node) return null;
  switch (node.type) {
    case 'Num': case 'Str': case 'Bool': return node.value;
    case 'Null': return null;
    case 'Unary': {
      const v = evalConst(node.arg);
      if (node.op === '-') return -Number(v);
      if (node.op === '+') return Number(v);
      if (node.op === '!') return !v;
      break;
    }
    case 'Binary': {
      const a = evalConst(node.left), b = evalConst(node.right);
      if (typeof a === 'number' && typeof b === 'number') {
        if (node.op === '+') return a + b;
        if (node.op === '-') return a - b;
        if (node.op === '*') return a * b;
        if (node.op === '/') return b === 0 ? NaN : a / b;
        if (node.op === '%') return a % b;
      }
      break;
    }
    case 'Array': return node.items.map(evalConst);
    case 'Object': {
      const o = {};
      for (const e of node.entries) o[e.key] = evalConst(e.value);
      return o;
    }
  }
  throw new Error('配置值必须是常量');
}

const BUILTINS = new Set(['len', 'str', 'num', 'min', 'max', 'abs', 'floor', 'ceil', 'round', 'sqrt', 'sin', 'cos', 'tan', 'atan2', 'clamp', 'typeof', 'keys', 'values']);

function compileAst(ast, options) {
  const functions = {};
  const syscalls = {};
  const fold = !!options.foldConstants;
  const compileFunction = (fn) => {
    const code = [];
    const loopStack = [];
    const emit = (op, a = null, b = null, line = 0) => { code.push({ op, a, b, line }); return code.length - 1; };
    const patch = (idx, target) => { code[idx].a = target; };
    let tmp = 0;

    function compileExpr(node) {
      if (!node) { emit('PUSH', null, null); return; }
      if (fold) {
        if ((node.type === 'Binary' && ['+', '-', '*', '/', '%'].includes(node.op)) || node.type === 'Unary') {
          // Fold only when every leaf is a literal number / bool / string.
          const tryLiteral = (n) => {
            if (n.type === 'Num' || n.type === 'Str' || n.type === 'Bool') return true;
            if (n.type === 'Unary') return tryLiteral(n.arg);
            if (n.type === 'Binary' && ['+', '-', '*', '/', '%'].includes(n.op)) {
              if (n.left.type === 'Str' || n.right.type === 'Str') return false;
              return tryLiteral(n.left) && tryLiteral(n.right);
            }
            return false;
          };
          if (tryLiteral(node)) {
            try {
              const v = evalConst(node);
              if (typeof v === 'number' && !Number.isNaN(v)) { emit('PUSH', v, null, node.line); return; }
            } catch (e) { /* fall through */ }
          }
        }
      }
      switch (node.type) {
        case 'Num': case 'Str': case 'Bool': emit('PUSH', node.value, null, node.line); break;
        case 'Null': emit('PUSH', null, null, node.line); break;
        case 'Var': emit('LOAD', node.name, null, node.line); break;
        case 'Array':
          for (const it of node.items) compileExpr(it);
          emit('MAKE_ARRAY', node.items.length, null, node.line);
          break;
        case 'Object':
          for (const e of node.entries) { emit('PUSH', e.key, null, node.line); compileExpr(e.value); }
          emit('MAKE_OBJECT', node.entries.length, null, node.line);
          break;
        case 'Member':
          compileExpr(node.object);
          emit('GETPROP', node.prop, null, node.line);
          break;
        case 'Index':
          compileExpr(node.object);
          compileExpr(node.index);
          emit('GETIDX', null, null, node.line);
          break;
        case 'Unary':
          compileExpr(node.arg);
          emit('UNARY', node.op, null, node.line);
          break;
        case 'Binary': {
          if (node.op === '&&' || node.op === '||') {
            compileExpr(node.left);
            emit('DUP', null, null, node.line);
            const j = emit('JMPF_KEEP', null, null, node.line);
            emit('POP', null, null, node.line);
            compileExpr(node.right);
            patch(j, code.length);
            break;
          }
          compileExpr(node.left);
          compileExpr(node.right);
          emit('BINARY', node.op, null, node.line);
          break;
        }
        case 'Call':
          if (node.callee.type !== 'Var') throw new SyntaxError(`第 ${node.line} 行：只能调用函数名或 sys 接口`);
          for (const a of node.args) compileExpr(a);
          if (BUILTINS.has(node.callee.name)) emit('BUILTIN', node.callee.name, node.args.length, node.line);
          else emit('CALL', node.callee.name, node.args.length, node.line);
          break;
        case 'SysCall':
          for (const a of node.args) compileExpr(a);
          emit('NATIVECALL', node.method, node.args.length, node.line);
          break;
        case 'MethodCall':
          throw new SyntaxError(`第 ${node.line} 行：不支持在普通对象上调用方法 ${node.method}`);
        default:
          throw new SyntaxError(`第 ${node.line || 0} 行：未知表达式 ${node.type}`);
      }
    }

    function compileStmt(node) {
      if (!node) return;
      switch (node.type) {
        case 'Block': for (const s of node.body) compileStmt(s); break;
        case 'Let':
          if (node.init) compileExpr(node.init); else emit('PUSH', null, null, node.line);
          emit('DECLARE', node.name, null, node.line);
          break;
        case 'Assign':
          if (node.op === '=') {
            compileExpr(node.value);
          } else {
            emit('LOAD', node.name, null, node.line);
            compileExpr(node.value);
            emit('BINARY', node.op[0], null, node.line);
          }
          emit('STORE', node.name, null, node.line);
          break;
        case 'IndexAssign':
          emit('LOAD', node.name, null, node.line);
          compileExpr(node.index);
          compileExpr(node.value);
          emit('SETIDX', null, null, node.line);
          break;
        case 'ExprStmt':
          compileExpr(node.expr);
          emit('POP', null, null, node.line);
          break;
        case 'If': {
          compileExpr(node.test);
          const jf = emit('JMPF', null, null, node.line);
          compileStmt(node.cons);
          if (node.alt) {
            const je = emit('JMP', null, null, node.line);
            patch(jf, code.length);
            compileStmt(node.alt);
            patch(je, code.length);
          } else patch(jf, code.length);
          break;
        }
        case 'While': {
          const start = code.length;
          compileExpr(node.test);
          const jf = emit('JMPF', null, null, node.line);
          loopStack.push({ breaks: [], continues: [], start });
          compileStmt(node.body);
          const lp = loopStack[loopStack.length - 1];
          for (const b of lp.breaks) patch(b, code.length + 1);
          const j = emit('JMP', start, null, node.line);
          for (const c of lp.continues) patch(c, start);
          loopStack.pop();
          patch(jf, code.length);
          break;
        }
        case 'Break': {
          const lp = loopStack[loopStack.length - 1];
          if (!lp) throw new SyntaxError(`第 ${node.line} 行：break 不在循环内`);
          lp.breaks.push(emit('JMP', null, null, node.line));
          break;
        }
        case 'Continue': {
          const lp = loopStack[loopStack.length - 1];
          if (!lp) throw new SyntaxError(`第 ${node.line} 行：continue 不在循环内`);
          lp.continues.push(emit('JMP', lp.start, null, node.line));
          break;
        }
        case 'Return':
          if (node.value) compileExpr(node.value); else emit('PUSH', null, null, node.line);
          emit('RET', null, null, node.line);
          break;
        default: throw new SyntaxError(`未知语句 ${node.type}`);
      }
    }
    compileStmt(fn.body);
    emit('PUSH', null, null, 0);
    emit('RET', null, null, 0);
    return code;
  };

  // __main__ wrapper
  const mainCode = [];
  const mEmit = (op, a = null, b = null) => mainCode.push({ op, a, b, line: 0 });
  const mainWrapper = { name: '__main__', params: [], kind: 'proc', body: { type: 'Block', body: [] } };
  // compile top-level statements into __main__ body
  mainWrapper.body.body = ast.top || [];
  const topCode = compileFunction(mainWrapper);
  // Remove the trailing PUSH null; RET; and replace with call to main if needed
  topCode.pop(); topCode.pop();
  for (let i = 0; i < topCode.length; i++) if (topCode[i].op === 'RET') {
    // top-level return is rejected by parser
  }
  const hasExplicitMain = ast.functions.some((f) => f.name === 'main');
  if (hasExplicitMain) {
    topCode.push({ op: 'CALL', a: 'main', b: 0, line: 0 });
    topCode.push({ op: 'POP', a: null, b: null, line: 0 });
  }
  topCode.push({ op: 'HALT', a: null, b: null, line: 0 });
  functions.__main__ = topCode;
  for (const fn of ast.functions) {
    if (fn.name === 'main' && functions.__main__) { /* separate function 'main' */ }
    functions[fn.name] = compileFunction(fn);
  }
  for (const fn of ast.syscalls) syscalls[fn.name] = compileFunction(fn);

  return { functions, syscalls, params: Object.fromEntries(ast.functions.map((f) => [f.name, f.params])), syscallParams: Object.fromEntries(ast.syscalls.map((f) => [f.name, f.params])) };
}

export function compileProgram(source, options = {}) {
  if (typeof source !== 'string') throw new SyntaxError('程序源文件必须是文本');
  // `program name v1` is a human-readable header, not executable syntax.
  const cleaned = source.replace(/^\uFEFF/, '').replace(/^[ \t]*program[ \t]+[^\n]*$/gm, '// program header');
  const tokens = lex(cleaned);
  const parser = new Parser(tokens);
  const ast = parser.parseProgram();
  const settings = {};
  for (const s of ast.settings) {
    try { settings[s.name] = evalConst(s.value); }
    catch (e) { throw new SyntaxError(`第 ${s.line || '?'} 行：配置 ${s.name} 必须是常量（${e.message}）`); }
  }
  if (options.strict && !ast.top.length && !ast.functions.some((f) => f.name === 'main')) {
    throw new SyntaxError('编译器严格模式：脚本必须包含可执行入口或 proc main');
  }
  const compiled = compileAst(ast, options);
  const opCount = Object.values(compiled.functions).reduce((n, c) => n + c.length, 0)
    + Object.values(compiled.syscalls).reduce((n, c) => n + c.length, 0);
  return {
    format: 'nbyte-v1',
    functions: compiled.functions,
    syscalls: compiled.syscalls,
    params: compiled.params,
    syscallParams: compiled.syscallParams,
    settings,
    opCount,
    sourceLength: source.length,
    compiledWith: { foldConstants: !!options.foldConstants, strict: !!options.strict },
  };
}

// ---------------------------------------------------------------------------
// Runtime VM
// ---------------------------------------------------------------------------
function truthy(v) {
  if (v === false || v === null || v === undefined || v === 0 || v === '') return false;
  return true;
}
function toNum(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined) return 0;
  const n = Number(v);
  return Number.isNaN(n) ? 0 : n;
}
function toStr(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'object') { try { return JSON.stringify(v); } catch (e) { return String(v); } }
  return String(v);
}
function typeName(v) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}
function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a && b && typeof a === 'object') { try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; } }
  return false;
}

export class VM {
  constructor(program, state = null) {
    this.program = program;
    if (state) {
      this.frames = state.frames;
      this.stack = state.stack;
      this.globals = state.globals;
      this.wait = state.wait || null;
      this.halted = !!state.halted;
      this.exitCode = state.exitCode || 0;
      this.error = state.error || null;
      this.ops = state.ops || 0;
      this.retValue = state.retValue ?? null;
    } else {
      this.frames = [{ func: '__main__', ip: 0, locals: {}, stackBase: 0 }];
      this.stack = [];
      this.globals = {};
      this.wait = null;
      this.halted = false;
      this.exitCode = 0;
      this.error = null;
      this.ops = 0;
      this.retValue = null;
    }
  }
  serialize() {
    return {
      program: this.program, frames: this.frames, stack: this.stack, globals: this.globals,
      wait: this.wait, halted: this.halted, exitCode: this.exitCode, error: this.error, ops: this.ops, retValue: this.retValue,
    };
  }
  get frame() { return this.frames[this.frames.length - 1]; }
  push(v) { this.stack.push(v); }
  pop() { return this.stack.length ? this.stack.pop() : null; }
  lookup(name, frame) {
    if (frame && frame.locals && Object.prototype.hasOwnProperty.call(frame.locals, name)) return frame.locals[name];
    if (Object.prototype.hasOwnProperty.call(this.globals, name)) return this.globals[name];
    throw new VMRuntimeError(`未定义的变量 ${name}`, this.currentLine || 0);
  }
  declare(name, value, frame) {
    if (this.frames.length <= 1) this.globals[name] = value;
    else frame.locals[name] = value;
  }
  store(name, value, frame) {
    if (this.frames.length > 1) {
      if (Object.prototype.hasOwnProperty.call(frame.locals, name)) { frame.locals[name] = value; return; }
      // Assigning an existing global from a function updates the global.
      if (Object.prototype.hasOwnProperty.call(this.globals, name)) { this.globals[name] = value; return; }
      frame.locals[name] = value; return;
    }
    this.globals[name] = value;
  }
  resumeWith(value) {
    if (!this.wait) return;
    this.wait = null;
    this.push(value === undefined ? null : value);
  }
  // Executes up to maxOps instructions. Returns {status:'ok'|'waiting'|'halted'|'error', wait?, error?}
  runOps(sys, proc, maxOps) {
    if (this.halted) return { status: 'halted', exitCode: this.exitCode };
    if (this.wait) return { status: 'waiting', wait: this.wait };
    let executed = 0;
    try {
      while (executed < maxOps) {
        if (this.halted) return { status: 'halted', exitCode: this.exitCode };
        if (this.wait) return { status: 'waiting', wait: this.wait };
        const frame = this.frame;
        if (!frame) { this.halted = true; return { status: 'halted', exitCode: 0 }; }
        const code = this.program.functions[frame.func];
        if (!code) throw new VMRuntimeError(`找不到函数 ${frame.func}`, 0);
        if (frame.ip >= code.length) {
          // implicit return null
          this._ret(null);
          continue;
        }
        const ins = code[frame.ip++];
        this.currentLine = ins.line || 0;
        executed++;
        this.ops++;
        this._exec(ins, sys, proc);
      }
    } catch (e) {
      if (e instanceof VMRuntimeError) {
        this.error = { message: e.message, line: e.line || this.currentLine || 0 };
      } else {
        this.error = { message: String(e && e.message ? e.message : e), line: this.currentLine || 0 };
      }
      this.halted = true;
      return { status: 'error', error: this.error };
    }
    if (this.halted) return { status: 'halted', exitCode: this.exitCode };
    if (this.wait) return { status: 'waiting', wait: this.wait };
    return { status: 'ok', executed };
  }
  _ret(value) {
    if (this.frames.length <= 1) {
      this.halted = true; this.exitCode = 0; this.retValue = value;
      return;
    }
    const f = this.frames.pop();
    this.stack.length = f.stackBase;
    this.stack.push(value === undefined ? null : value);
  }
  _exec(ins, sys, proc) {
    const f = this.frame;
    const line = ins.line || 0;
    switch (ins.op) {
      case 'PUSH': this.push(ins.a); break;
      case 'POP': this.pop(); break;
      case 'DUP': this.push(this.stack[this.stack.length - 1]); break;
      case 'LOAD': this.push(this.lookup(ins.a, f)); break;
      case 'DECLARE': this.declare(ins.a, this.pop(), f); break;
      case 'STORE': this.store(ins.a, this.pop(), f); break;
      case 'GETPROP': {
        const obj = this.pop();
        if (obj === null || obj === undefined) throw new VMRuntimeError(`无法读取 null 的属性 ${ins.a}`, line);
        if (ins.a === 'length') {
          if (typeof obj === 'string' || Array.isArray(obj)) { this.push(obj.length); break; }
        }
        this.push(obj[ins.a] === undefined ? null : obj[ins.a]);
        break;
      }
      case 'GETIDX': {
        const idx = this.pop(); const obj = this.pop();
        if (obj === null || obj === undefined) throw new VMRuntimeError('无法索引 null', line);
        if (typeof obj === 'string') this.push(obj[Math.trunc(toNum(idx))] || '');
        else if (Array.isArray(obj)) this.push(obj[Math.trunc(toNum(idx))] === undefined ? null : obj[Math.trunc(toNum(idx))]);
        else this.push(obj[idx] === undefined ? null : obj[idx]);
        break;
      }
      case 'SETIDX': {
        const value = this.pop(); const idx = this.pop(); const obj = this.pop();
        if (obj === null || typeof obj !== 'object') throw new VMRuntimeError('只能给数组或对象赋值下标', line);
        if (Array.isArray(obj)) obj[Math.trunc(toNum(idx))] = value; else obj[idx] = value;
        break;
      }
      case 'MAKE_ARRAY': {
        const n = ins.a || 0;
        const arr = this.stack.splice(this.stack.length - n, n);
        this.push(arr);
        break;
      }
      case 'MAKE_OBJECT': {
        const n = ins.a || 0;
        const pairs = this.stack.splice(this.stack.length - n * 2, n * 2);
        const o = {};
        for (let i = 0; i < pairs.length; i += 2) o[pairs[i]] = pairs[i + 1];
        this.push(o);
        break;
      }
      case 'UNARY': {
        const v = this.pop();
        if (ins.a === '!') this.push(!truthy(v));
        else if (ins.a === '-') this.push(-toNum(v));
        else this.push(toNum(v));
        break;
      }
      case 'BINARY': {
        const b = this.pop(), a = this.pop();
        this.push(this._binary(ins.a, a, b, line));
        break;
      }
      case 'JMP': f.ip = ins.a; break;
      case 'JMPF': { const v = this.pop(); if (!truthy(v)) f.ip = ins.a; break; }
      case 'JMPF_KEEP': { const v = this.stack[this.stack.length - 1]; if (!truthy(v)) f.ip = ins.a; break; }
      case 'CALL': {
        const fnName = ins.a, argc = ins.b || 0;
        const fnCode = this.program.functions[fnName];
        if (!fnCode) throw new VMRuntimeError(`未定义的函数 ${fnName}`, line);
        const args = this.stack.splice(this.stack.length - argc, argc);
        const params = this.program.params[fnName] || [];
        const locals = {};
        for (let i = 0; i < params.length; i++) locals[params[i]] = args[i] === undefined ? null : args[i];
        this.frames.push({ func: fnName, ip: 0, locals, stackBase: this.stack.length });
        break;
      }
      case 'RET': this._ret(this.pop()); break;
      case 'BUILTIN': this.push(this._builtin(ins.a, this.stack.splice(this.stack.length - (ins.b || 0), ins.b || 0), line)); break;
      case 'NATIVECALL': {
        const args = this.stack.splice(this.stack.length - (ins.b || 0), ins.b || 0);
        const out = sys.nativeCall(this, proc, ins.a, args);
        if (out && out.__nestedWait) {
          this.wait = { ...out.__nestedWait, resumeValue: null };
        } else if (out && out.__nestedExit) {
          this.exitCode = out.code || 0;
          this.halted = true;
        } else {
          this.push(out === undefined ? null : out);
        }
        break;
      }
      case 'HALT': this.halted = true; this.exitCode = 0; break;
      default: throw new VMRuntimeError(`未知字节码 ${ins.op}`, line);
    }
  }
  _binary(op, a, b, line) {
    switch (op) {
      case '+':
        if (typeof a === 'string' || typeof b === 'string') return toStr(a) + toStr(b);
        return toNum(a) + toNum(b);
      case '-': return toNum(a) - toNum(b);
      case '*': return toNum(a) * toNum(b);
      case '/':
        if (toNum(b) === 0) throw new VMRuntimeError('除数不能为 0', line);
        return toNum(a) / toNum(b);
      case '%':
        if (toNum(b) === 0) throw new VMRuntimeError('除数不能为 0', line);
        return toNum(a) % toNum(b);
      case '==': return deepEqual(a, b);
      case '!=': return !deepEqual(a, b);
      case '<': return toNum(a) < toNum(b);
      case '<=': return toNum(a) <= toNum(b);
      case '>': return toNum(a) > toNum(b);
      case '>=': return toNum(a) >= toNum(b);
      case '&&': return truthy(a) && truthy(b);
      case '||': return truthy(a) || truthy(b);
      default: throw new VMRuntimeError(`未知运算符 ${op}`, line);
    }
  }
  _builtin(name, args, line) {
    const a = args;
    switch (name) {
      case 'len': {
        const v = a[0];
        if (v == null) return 0;
        if (typeof v === 'string' || Array.isArray(v)) return v.length;
        if (typeof v === 'object') return Object.keys(v).length;
        return 0;
      }
      case 'str': return toStr(a[0]);
      case 'num': return toNum(a[0]);
      case 'min': return Math.min(...a.map(toNum));
      case 'max': return Math.max(...a.map(toNum));
      case 'abs': return Math.abs(toNum(a[0]));
      case 'floor': return Math.floor(toNum(a[0]));
      case 'ceil': return Math.ceil(toNum(a[0]));
      case 'round': return Math.round(toNum(a[0]));
      case 'sqrt': return Math.sqrt(toNum(a[0]));
      case 'sin': return Math.sin(toNum(a[0]));
      case 'cos': return Math.cos(toNum(a[0]));
      case 'tan': return Math.tan(toNum(a[0]));
      case 'atan2': return Math.atan2(toNum(a[0]), toNum(a[1]));
      case 'clamp': { const v = toNum(a[0]), lo = toNum(a[1]), hi = toNum(a[2]); return v < lo ? lo : v > hi ? hi : v; }
      case 'typeof': return typeName(a[0]);
      case 'keys': return a[0] && typeof a[0] === 'object' ? Object.keys(a[0]) : [];
      case 'values': return a[0] && typeof a[0] === 'object' ? Object.values(a[0]) : [];
      default: throw new VMRuntimeError(`未知内置函数 ${name}`, line);
    }
  }
}

// Execute a kernel-defined syscall synchronously in a fresh VM.
export function executeProgramFunction(sys, proc, program, fnName, args, maxOps = 4000) {
  const code = (program.syscalls && program.syscalls[fnName]) || (program.functions && program.functions[fnName]);
  if (!code) throw new VMRuntimeError(`内核没有定义系统调用 ${fnName}`);
  const params = (program.syscallParams && program.syscallParams[fnName]) || (program.params && program.params[fnName]) || [];
  const locals = {};
  for (let i = 0; i < params.length; i++) locals[params[i]] = args[i] === undefined ? null : args[i];
  const vm = new VM({ ...program, functions: { ...program.functions, ...(program.syscalls || {}) } }, {
    frames: [{ func: fnName, ip: 0, locals, stackBase: 0 }],
    stack: [], globals: {}, wait: null, halted: false, exitCode: 0, error: null, ops: 0, retValue: null,
  });
  const res = vm.runOps(sys, proc, maxOps);
  if (res.status === 'error') throw new VMRuntimeError(`系统调用 ${fnName} 失败：${vm.error.message}`, vm.error.line);
  if (res.status === 'waiting') throw new VMRuntimeError(`系统调用 ${fnName} 不允许等待`);
  let val = vm.retValue;
  if (val === null && vm.stack.length && vm.frames.length > 0) val = vm.stack[vm.stack.length - 1];
  return val;
}

// Parse only settings from a program file (used for WM / file manager / charts
// without executing side effects).
export function parseProgramSettings(source) {
  const cleaned = String(source).replace(/^\uFEFF/, '').replace(/^[ \t]*program[ \t]+[^\n]*$/gm, '// program header');
  const tokens = lex(cleaned);
  const parser = new Parser(tokens);
  const ast = parser.parseProgram();
  const settings = {};
  for (const s of ast.settings) settings[s.name] = evalConst(s.value);
  return settings;
}
