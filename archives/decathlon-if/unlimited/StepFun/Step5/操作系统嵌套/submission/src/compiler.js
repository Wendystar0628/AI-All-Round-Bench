// A small, sandboxed source language for Nested OS.
// The interpreter never uses eval/Function; programs can only reach services via built-ins.

class Lexer {
  constructor(source) { this.source = String(source); this.pos = 0; this.tokens = []; }
  tokenize() {
    const s = this.source;
    while (this.pos < s.length) {
      const c = s[this.pos];
      if (/\s/.test(c)) { this.pos++; continue; }
      if (s.startsWith('//', this.pos)) { while (this.pos < s.length && s[this.pos] !== '\n') this.pos++; continue; }
      if (s.startsWith('/*', this.pos)) { const end = s.indexOf('*/', this.pos + 2); this.pos = end < 0 ? s.length : end + 2; continue; }
      if (c === '"' || c === "'") {
        const quote = c; let value = ''; this.pos++;
        while (this.pos < s.length && s[this.pos] !== quote) {
          if (s[this.pos] === '\\') {
            this.pos++;
            value += ({ n: '\n', t: '\t', r: '\r' })[s[this.pos]] || s[this.pos];
            this.pos++;
          } else value += s[this.pos++];
        }
        if (s[this.pos] !== quote) throw new Error(`第 ${this.pos + 1} 列：字符串未闭合`);
        this.pos++; this.tokens.push({ type: 'string', value }); continue;
      }
      const number = s.slice(this.pos).match(/^(?:\d+\.\d*|\d*\.\d+|\d+)/);
      if (number) { this.tokens.push({ type: 'number', value: Number(number[0]) }); this.pos += number[0].length; continue; }
      const ident = s.slice(this.pos).match(/^[A-Za-z_$一-鿿][\w$一-鿿]*/);
      if (ident) { this.tokens.push({ type: 'id', value: ident[0] }); this.pos += ident[0].length; continue; }
      const op = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/='].find((x) => s.startsWith(x, this.pos));
      if (op) { this.tokens.push({ type: 'op', value: op }); this.pos += op.length; continue; }
      if ('{}()[];,:.+-*/%<>=!?'.includes(c)) { this.tokens.push({ type: 'op', value: c }); this.pos++; continue; }
      throw new Error(`第 ${this.pos + 1} 列：无法识别字符“${c}”`);
    }
    this.tokens.push({ type: 'eof', value: 'eof' });
    return this.tokens;
  }
}

class Parser {
  constructor(source) { this.tokens = new Lexer(source).tokenize(); this.pos = 0; }
  peek(value) { const t = this.tokens[this.pos]; return value === undefined ? t : t.value === value; }
  take() { return this.tokens[this.pos++]; }
  eat(value) { if (this.peek(value)) return this.take(); return null; }
  expect(value) { const t = this.eat(value); if (!t) throw new Error(`第 ${this.tokens[this.pos].pos || this.pos} 个符号：期待 ${value}，实际 ${this.peek().value}`); return t; }
  id() { const t = this.take(); if (t.type !== 'id') throw new Error(`期待标识符，实际 ${t.value}`); return t.value; }
  program() { const body = []; while (!this.peek('eof')) body.push(this.statement()); return { type: 'program', body }; }
  statement() {
    if (this.peek(';')) { this.take(); return { type: 'empty' }; }
    if (this.peek('func') || this.peek('function')) { this.take(); return this.functionDecl(); }
    if (this.peek('var') || this.peek('let') || this.peek('const')) { this.take(); return this.varDecl(); }
    if (this.peek('if')) { this.take(); return this.ifStmt(); }
    if (this.peek('while')) { this.take(); return this.whileStmt(); }
    if (this.peek('for')) { this.take(); return this.forStmt(); }
    if (this.peek('return')) { this.take(); const argument = this.peek(';') || this.peek('}') ? null : this.expression(); this.eat(';'); return { type: 'return', argument }; }
    if (this.peek('break')) { this.take(); this.eat(';'); return { type: 'break' }; }
    if (this.peek('continue')) { this.take(); this.eat(';'); return { type: 'continue' }; }
    const expression = this.expression(); this.eat(';'); return { type: 'expr', expression };
  }
  block() { this.expect('{'); const body = []; while (!this.peek('}')) { if (this.peek('eof')) throw new Error('代码块未闭合'); body.push(this.statement()); } this.take(); return body; }
  functionDecl() { const name = this.id(); this.expect('('); const params = []; if (!this.peek(')')) { do { params.push(this.id()); } while (this.eat(',')); } this.expect(')'); const body = this.block(); return { type: 'function', name, params, body }; }
  varDecl() { const declarations = []; do { const name = this.id(); const init = this.eat('=') ? this.expression() : null; declarations.push({ name, init }); } while (this.eat(',')); this.eat(';'); return { type: 'var', declarations }; }
  ifStmt() { this.expect('('); const test = this.expression(); this.expect(')'); const consequent = this.block(); let alternate = null; if (this.eat('else')) alternate = this.peek('if') ? [(this.take(), this.ifStmt())] : this.block(); return { type: 'if', test, consequent, alternate }; }
  whileStmt() { this.expect('('); const test = this.expression(); this.expect(')'); const body = this.block(); return { type: 'while', test, body }; }
  forStmt() {
    this.expect('('); let init = null;
    if (!this.peek(';')) {
      if (this.peek('var') || this.peek('let') || this.peek('const')) { this.take(); init = this.varDecl(); }
      else { const e = this.expression(); init = { type: 'expr', expression: e }; this.eat(';'); }
    } else this.take();
    let test = null; if (!this.peek(';')) test = this.expression(); this.expect(';');
    let update = null; if (!this.peek(')')) update = this.expression(); this.expect(')');
    return { type: 'for', init, test, update, body: this.block() };
  }
  expression() { return this.assignment(); }
  assignment() {
    const left = this.logicalOr();
    const t = this.peek();
    if (['=', '+=', '-=', '*=', '/='].includes(t.value)) {
      this.take(); const right = this.assignment();
      return { type: 'assign', operator: t.value, left, right };
    }
    return left;
  }
  logicalOr() { let left = this.logicalAnd(); while (this.peek('||')) { this.take(); left = { type: 'binary', op: '||', left, right: this.logicalAnd() }; } return left; }
  logicalAnd() { let left = this.equality(); while (this.peek('&&')) { this.take(); left = { type: 'binary', op: '&&', left, right: this.equality() }; } return left; }
  equality() { let left = this.comparison(); while (['==', '!=', '===', '!=='].includes(this.peek().value)) { const op = this.take().value; left = { type: 'binary', op, left, right: this.comparison() }; } return left; }
  comparison() { let left = this.additive(); while (['<', '>', '<=', '>='].includes(this.peek().value)) { const op = this.take().value; left = { type: 'binary', op, left, right: this.additive() }; } return left; }
  additive() { let left = this.multiplicative(); while (['+', '-'].includes(this.peek().value)) { const op = this.take().value; left = { type: 'binary', op, left, right: this.multiplicative() }; } return left; }
  multiplicative() { let left = this.unary(); while (['*', '/', '%'].includes(this.peek().value)) { const op = this.take().value; left = { type: 'binary', op, left, right: this.unary() }; } return left; }
  unary() { if (['!', '-', '+'].includes(this.peek().value)) { const op = this.take().value; return { type: 'unary', op, argument: this.unary() }; } return this.postfix(); }
  postfix() {
    let node = this.primary();
    while (true) {
      if (this.eat('.')) node = { type: 'member', object: node, property: this.id() };
      else if (this.eat('[')) { const property = this.expression(); this.expect(']'); node = { type: 'member', object: node, property }; }
      else if (this.eat('(')) { const args = []; if (!this.peek(')')) { do { args.push(this.expression()); } while (this.eat(',')); } this.expect(')'); node = { type: 'call', callee: node, args }; }
      else break;
    }
    return node;
  }
  primary() {
    const t = this.take();
    if (t.type === 'number' || t.type === 'string') return { type: 'literal', value: t.value };
    if (t.value === 'true') return { type: 'literal', value: true };
    if (t.value === 'false') return { type: 'literal', value: false };
    if (t.value === 'null') return { type: 'literal', value: null };
    if (t.type === 'id') return { type: 'identifier', name: t.value };
    if (t.value === '(') { const e = this.expression(); this.expect(')'); return e; }
    if (t.value === '[') { const items = []; if (!this.peek(']')) { do { items.push(this.expression()); } while (this.eat(',')); } this.expect(']'); return { type: 'array', items }; }
    if (t.value === '{') {
      const properties = [];
      if (!this.peek('}')) {
        do {
          const keyToken = this.take();
          const key = keyToken.type === 'string' ? keyToken.value : keyToken.value;
          this.expect(':'); properties.push({ key, value: this.expression() });
        } while (this.eat(','));
      }
      this.expect('}'); return { type: 'object', properties };
    }
    throw new Error(`无法解析符号 ${t.value}（符号 ${this.pos - 1}）`);
  }
}

export { Lexer };
export function compile(source) {
  const ast = new Parser(source).program();
  let count = 0;
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'type') continue;
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === 'object') walk(value);
    }
    if (node.type) count++;
  };
  walk(ast);
  return { ast, instructionCount: count, source };
}

class ReturnSignal { constructor(value) { this.value = value; } }
class BreakSignal {}
class ContinueSignal {}

class Environment {
  constructor(parent = null) { this.parent = parent; this.values = new Map(); }
  define(name, value) { this.values.set(name, value); }
  has(name) { return this.values.has(name) || !!this.parent?.has(name); }
  get(name) { if (this.values.has(name)) return this.values.get(name); if (this.parent) return this.parent.get(name); throw new Error(`未定义变量：${name}`); }
  set(name, value) { if (this.values.has(name) || !this.parent) this.values.set(name, value); else this.parent.set(name, value); }
  snapshot() { const out = {}; for (const [k, v] of this.values) out[k] = v; return out; }
}

export class VM {
  constructor(program, runtime, process) {
    this.program = program;
    this.runtime = runtime;
    this.process = process;
    this.globals = new Environment();
    this.generator = null;
    this.done = false;
    this.steps = 0;
    this.replaying = false;
    this.replayReturns = [];
    this.returnTrace = [];
    this.trace = [];
    this.traceTruncated = false;
    this.pendingWork = 0;
    this.traceTruncated = false;
    this.waiting = null;
    this.start();
  }
  recordReturn(name, value) {
    if (!this.replaying && !this.traceTruncated) {
      if (this.returnTrace.length >= 60000) this.traceTruncated = true;
      else this.returnTrace.push({ name, value: value === undefined ? null : JSON.parse(JSON.stringify(value)) });
    }
    return value;
  }
  consumeReturn(name) {
    const entry = this.replayReturns.shift();
    if (entry?.name === name) return entry.value;
    return undefined;
  }
  start() {
    const env = this.globals;
    this.generator = this.execBlock(this.program.ast.body, env);
  }
  *execBlock(body, env) {
    for (const stmt of body) {
      const signal = yield* this.execStmt(stmt, env);
      if (signal instanceof ReturnSignal) return signal.value;
      yield { type: 'quantum' };
    }
    return undefined;
  }
  *execStmt(stmt, env) {
    switch (stmt.type) {
      case 'empty': return;
      case 'var':
        for (const d of stmt.declarations) env.define(d.name, d.init ? yield* this.evalExpr(d.init, env) : null);
        return;
      case 'function':
        env.define(stmt.name, (...args) => {
          const local = new Environment(env);
          stmt.params.forEach((p, i) => local.define(p, args[i]));
          return this.callSync(stmt.body, local);
        });
        return;
      case 'expr': yield* this.evalExpr(stmt.expression, env); return;
      case 'if': {
        const test = yield* this.evalExpr(stmt.test, env);
        if (test) return yield* this.execBlock(stmt.consequent, env);
        if (stmt.alternate) return yield* this.execBlock(stmt.alternate, env);
        return;
      }
      case 'while': {
        while (yield* this.evalExpr(stmt.test, env)) {
          try { yield* this.execBlock(stmt.body, env); }
          catch (e) { if (e instanceof BreakSignal) break; if (!(e instanceof ContinueSignal)) throw e; }
        }
        return;
      }
      case 'for': {
        if (stmt.init) {
          if (stmt.init.type === 'var') for (const d of stmt.init.declarations) env.define(d.name, d.init ? yield* this.evalExpr(d.init, env) : null);
          else yield* this.evalExpr(stmt.init.expression, env);
        }
        while (!stmt.test || (yield* this.evalExpr(stmt.test, env))) {
          try { yield* this.execBlock(stmt.body, env); }
          catch (e) { if (e instanceof BreakSignal) break; if (!(e instanceof ContinueSignal)) throw e; }
          if (stmt.update) yield* this.evalExpr(stmt.update, env);
        }
        return;
      }
      case 'return': throw new ReturnSignal(stmt.argument ? yield* this.evalExpr(stmt.argument, env) : undefined);
      case 'break': throw new BreakSignal();
      case 'continue': throw new ContinueSignal();
      default: throw new Error(`未知语句：${stmt.type}`);
    }
  }
  callSync(body, env) {
    // User functions are synchronous and bounded. Loops still yield to the outer VM quantum.
    const gen = this.execBlock(body, env);
    let result;
    let guard = 0;
    try {
      result = gen.next();
      while (!result.done) {
        if (result.value?.type === 'quantum') {
          if (++guard > 2000) throw new Error('函数循环超过安全上限');
          this.pendingWork++;
        } else if (result.value?.type === 'sleep') {
          throw new Error('sleep 只能用于进程主循环');
        }
        result = gen.next();
      }
      return result.value;
    } catch (e) {
      if (e instanceof ReturnSignal) return e.value;
      throw e;
    }
  }
  *evalExpr(expr, env) {
    switch (expr.type) {
      case 'literal': return expr.value;
      case 'identifier': return env.get(expr.name);
      case 'array': { const out = []; for (const item of expr.items) out.push(yield* this.evalExpr(item, env)); return out; }
      case 'object': { const out = {}; for (const p of expr.properties) out[p.key] = yield* this.evalExpr(p.value, env); return out; }
      case 'member': {
        const object = yield* this.evalExpr(expr.object, env);
        const property = typeof expr.property === 'string' ? expr.property : yield* this.evalExpr(expr.property, env);
        return object == null ? undefined : object[property];
      }
      case 'unary': { const v = yield* this.evalExpr(expr.argument, env); return expr.op === '!' ? !v : expr.op === '-' ? -v : +v; }
      case 'assign': {
        const value = yield* this.evalExpr(expr.right, env);
        if (expr.left.type === 'identifier') {
          const next = expr.operator === '=' ? value : this.binary(expr.operator[0], env.get(expr.left.name), value);
          env.set(expr.left.name, next); return next;
        }
        if (expr.left.type === 'member') {
          const object = yield* this.evalExpr(expr.left.object, env);
          const key = typeof expr.left.property === 'string' ? expr.left.property : yield* this.evalExpr(expr.left.property, env);
          const next = expr.operator === '=' ? value : this.binary(expr.operator[0], object[key], value);
          object[key] = next; return next;
        }
        throw new Error('赋值目标无效');
      }
      case 'binary': {
        const left = yield* this.evalExpr(expr.left, env);
        if (expr.op === '&&') return left && (yield* this.evalExpr(expr.right, env));
        if (expr.op === '||') return left || (yield* this.evalExpr(expr.right, env));
        const right = yield* this.evalExpr(expr.right, env);
        return this.binary(expr.op, left, right);
      }
      case 'call': {
        let fn;
        if (expr.callee.type === 'identifier') fn = env.get(expr.callee.name);
        else if (expr.callee.type === 'member') {
          const object = yield* this.evalExpr(expr.callee.object, env);
          const key = expr.callee.property;
          fn = object?.[key];
          if (typeof fn === 'function') fn = fn.bind(object);
        } else fn = yield* this.evalExpr(expr.callee, env);
        if (typeof fn !== 'function') throw new Error('尝试调用非函数值');
        const args = []; for (const arg of expr.args) args.push(yield* this.evalExpr(arg, env));
        const result = fn(...args);
        if (result && result.__vmYield) return yield result.yield;
        return result;
      }
      default: throw new Error(`未知表达式：${expr.type}`);
    }
  }
  binary(op, a, b) {
    switch (op) {
      case '+': return typeof a === 'string' || typeof b === 'string' ? String(a) + String(b) : a + b;
      case '-': return a - b; case '*': return a * b; case '/': if (Number(b) === 0) throw new Error('除零错误'); return a / b; case '%': return a % b;
      case '==': case '===': return a == b; case '!=': case '!==': return a != b;
      case '<': return a < b; case '>': return a > b; case '<=': return a <= b; case '>=': return a >= b;
      default: throw new Error(`未知运算符 ${op}`);
    }
  }
  next(value) {
    if (this.done) return { done: true };
    const entry = { input: value === undefined ? null : JSON.parse(JSON.stringify(value)) };
    if (!this.replaying) {
      if (this.trace.length >= 60000) this.traceTruncated = true;
      else this.trace.push(entry);
    }
    try {
      const result = this.generator.next(value);
      this.steps++;
      entry.done = result.done;
      entry.signal = result.done ? { done: true } : JSON.parse(JSON.stringify(result.value));
      if (result.done) { this.done = true; this.process.state = 'ended'; this.process.exitCode = result.value; }
      return { done: result.done, value: result.value, signal: result.value };
    } catch (e) {
      entry.done = true; entry.error = e.message;
      this.done = true; this.process.state = 'error'; this.process.error = e.message;
      this.runtime.reportProcessError(this.process, e);
      return { done: true, error: e };
    }
  }
}

export function installBuiltins(vm) {
  const r = vm.runtime, p = vm.process;
  const call = (name, fn) => (...args) => vm.replaying ? vm.consumeReturn(name) : vm.recordReturn(name, fn(...args));
  const builtins = {
    get_time: call('get_time', () => r.time),
    running: call('running', () => !['stopped', 'error', 'ended'].includes(r.state) && p.state !== 'ended'),
    sleep: call('sleep', (seconds) => ({ __vmYield: true, yield: { type: 'sleep', duration: Math.max(0.001, Number(seconds) || 0.01) } })),
    self: call('self', () => p.id),
    start: call('start', (source) => r.startProgram(source, { caller: p.id })),
    end: call('end', (pid) => r.endProcess(pid)),
    send: call('send', (pid, message) => r.sendMessage(pid, message, p.id)),
    recv: call('recv', () => ({ __vmYield: true, yield: { type: 'recv' } })),
    file_read: call('file_read', (path) => r.vfs.read(path)),
    file_write: call('file_write', (path, content) => r.vfs.write(path, content)),
    report: call('report', (message) => r.report(p, String(message))),
    submit: call('submit', (data) => r.submitDisplay(p, data)),
    syscall: call('syscall', (name, ...args) => r.syscall(p, name, args)),
    register: call('register', (name, functionName) => r.registerSyscall(name, vm.globals.get(functionName))),
    len: call('len', (value) => Array.isArray(value) || typeof value === 'string' ? value.length : Object.keys(value || {}).length),
    sensor: call('sensor', () => {
      if (p.kind !== 'flight') throw new Error('sensor 仅允许飞控进程调用');
      return r.flightSensor(p);
    }),
    control: call('control', (value) => {
      if (p.kind !== 'flight') throw new Error('control 仅允许飞控进程调用');
      return r.flightControl(value, p);
    })
  };
  for (const [name, fn] of Object.entries(builtins)) vm.globals.define(name, fn);
}
