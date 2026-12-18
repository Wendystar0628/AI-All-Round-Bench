/*
 * Nexus — 嵌套操作系统的程序执行环境（Nexus Lisp 虚拟机）
 *
 * 设计要点：
 *  - CEK 抽象机，显式 continuation 栈，可任意时刻抢占/恢复
 *  - 机器状态全部是纯数据（可 JSON 序列化）→ 快照/恢复/分叉/存盘
 *  - 每步消耗执行预算（指令单位），预算由监督者逐级拨付
 *  - 系统调用以"陷阱"方式停机，由监督者（宿主或上层内核程序）解析后恢复
 *  - 环境服务原语：vm-load / vm-step / vm-resume / vm-serialize / vm-deserialize
 *    内核程序用 vm-step 调度自己的子进程，形成逐级调度
 */
(function (global) {
'use strict';

// ---------- 值表示 ----------
// nil=null, bool, number, string
// symbol 值: {$t:'sym', v}
// list: JS 数组
// dict: {$t:'dict', m:{k:v}}
// closure: {$t:'closure', params:[], body:[], env:id, name}
// prim: {$t:'prim', v:name}
// machine: {$t:'machine', ...state}
// AST 节点: 字面量直接是 JS 值; 符号 {$t:'sym',v}; 调用形式是数组; quote {$t:'quote', v}

function isSym(v) { return v && typeof v === 'object' && v.$t === 'sym'; }
function isDict(v) { return v && typeof v === 'object' && v.$t === 'dict'; }
function isClosure(v) { return v && typeof v === 'object' && v.$t === 'closure'; }
function isPrim(v) { return v && typeof v === 'object' && v.$t === 'prim'; }
function isMachine(v) { return v && typeof v === 'object' && v.$t === 'machine'; }
function sym(name) { return { $t: 'sym', v: name }; }
function dict(m) { return { $t: 'dict', m: m || {} }; }
function dictGet(d, k, def) {
  if (!isDict(d)) return def === undefined ? null : def;
  return Object.prototype.hasOwnProperty.call(d.m, k) ? d.m[k] : (def === undefined ? null : def);
}
function dictHas(d, k) { return isDict(d) && Object.prototype.hasOwnProperty.call(d.m, k); }
function dictPut(d, k, v) { d.m[k] = v; return d; }
function truthy(v) { return !(v === null || v === false); }

// ---------- 解析器 ----------
function tokenize(src) {
  const tokens = [];
  let i = 0, line = 1;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === ';') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '(' || c === ')') { tokens.push({ t: c, line }); i++; continue; }
    if (c === "'") { tokens.push({ t: "'", line }); i++; continue; }
    if (c === '"') {
      let j = i + 1, s = '';
      while (j < n && src[j] !== '"') {
        if (src[j] === '\\') {
          const e = src[j + 1];
          if (e === 'n') s += '\n'; else if (e === 't') s += '\t';
          else if (e === 'r') s += '\r'; else if (e === '"') s += '"';
          else if (e === '\\') s += '\\'; else s += e;
          j += 2;
        } else { if (src[j] === '\n') line++; s += src[j]; j++; }
      }
      if (j >= n) throw new Error('字符串未闭合 (行 ' + line + ')');
      tokens.push({ t: 'str', v: s, line }); i = j + 1; continue;
    }
    let j = i;
    while (j < n && !' \t\r\n();"\''.includes(src[j])) j++;
    const text = src.slice(i, j);
    if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text)) tokens.push({ t: 'num', v: parseFloat(text), line });
    else if (text === 'true') tokens.push({ t: 'bool', v: true, line });
    else if (text === 'false') tokens.push({ t: 'bool', v: false, line });
    else if (text === 'nil') tokens.push({ t: 'nil', line });
    else tokens.push({ t: 'sym', v: text, line });
    i = j;
  }
  return tokens;
}

function parseTokens(tokens) {
  let pos = 0;
  function parseExpr() {
    if (pos >= tokens.length) throw new Error('意外的文件结尾');
    const tk = tokens[pos];
    if (tk.t === '(') {
      pos++;
      const items = [];
      while (pos < tokens.length && tokens[pos].t !== ')') items.push(parseExpr());
      if (pos >= tokens.length) throw new Error('括号未闭合 (行 ' + tk.line + ')');
      pos++;
      return items;
    }
    if (tk.t === ')') throw new Error('多余的右括号 (行 ' + tk.line + ')');
    if (tk.t === "'") { pos++; return { $t: 'quote', v: parseExpr() }; }
    pos++;
    if (tk.t === 'str') return tk.v;
    if (tk.t === 'num') return tk.v;
    if (tk.t === 'bool') return tk.v;
    if (tk.t === 'nil') return null;
    return sym(tk.v);
  }
  const forms = [];
  while (pos < tokens.length) forms.push(parseExpr());
  return forms;
}

function parse(src) { return parseTokens(tokenize(src)); }

function astToData(node) {
  if (Array.isArray(node)) return node.map(astToData);
  if (node && typeof node === 'object' && node.$t === 'quote') return astToData(node.v);
  return node;
}

// ---------- 打印器 ----------
function printValue(v, out) {
  out = out || [];
  if (v === null || v === undefined) out.push('nil');
  else if (typeof v === 'number') out.push(String(v));
  else if (typeof v === 'boolean') out.push(v ? 'true' : 'false');
  else if (typeof v === 'string') out.push('"' + v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"');
  else if (isSym(v)) out.push(v.v);
  else if (isDict(v)) {
    out.push('{');
    let first = true;
    for (const k of Object.keys(v.m)) {
      if (!first) out.push(' ');
      first = false;
      out.push(':' + k + ' ');
      printValue(v.m[k], out);
    }
    out.push('}');
  }
  else if (isClosure(v)) out.push('#<closure ' + (v.name || 'lambda') + '>');
  else if (isPrim(v)) out.push('#<prim ' + v.v + '>');
  else if (isMachine(v)) out.push('#<machine>');
  else if (Array.isArray(v)) {
    out.push('(');
    for (let i = 0; i < v.length; i++) { if (i) out.push(' '); printValue(v[i], out); }
    out.push(')');
  }
  else out.push('#<object>');
  return out;
}
function print(v) { return printValue(v, []).join(''); }

// ---------- 序列化（处理环形引用） ----------
function serialize(root) {
  const table = [];
  const seen = new Map();
  function enc(v) {
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'number' && !isFinite(v)) return { $t: 'num', v: String(v) };
      return v;
    }
    if (seen.has(v)) return { $ref: seen.get(v) };
    const id = table.length;
    seen.set(v, id);
    table.push(null);
    let copy;
    if (Array.isArray(v)) copy = v.map(enc);
    else {
      copy = {};
      for (const k of Object.keys(v)) copy[k] = enc(v[k]);
    }
    table[id] = copy;
    return { $ref: id };
  }
  const rootEnc = enc(root);
  return { table, root: rootEnc };
}
function deserialize(data) {
  const table = data.table.map(() => null);
  function dec(v) {
    if (v === null || typeof v !== 'object') return v;
    if (v.$ref !== undefined) {
      const id = v.$ref;
      if (table[id] === null) {
        const src = data.table[id];
        const copy = Array.isArray(src) ? [] : {};
        table[id] = copy;
        if (Array.isArray(src)) { for (const item of src) copy.push(dec(item)); }
        else { for (const k of Object.keys(src)) copy[k] = dec(src[k]); }
      }
      return table[id];
    }
    if (v.$t === 'num') return Number(v.v);
    const copy = {};
    for (const k of Object.keys(v)) copy[k] = dec(v[k]);
    return copy;
  }
  return dec(data.root);
}

// ---------- 原语登记 ----------
const PRIMS = {};
const SYSCALLS = new Set();
const ENVPRIMS = new Set();

function defPrim(name, fn) { PRIMS[name] = fn; }
function defSyscall(name) {
  SYSCALLS.add(name);
  defPrim(name, function (args) { return { __trap: 'syscall', name, args }; });
}
function defEnvPrim(name, fn) { ENVPRIMS.add(name); defPrim(name, fn); }

function num(v, what) {
  if (typeof v !== 'number' || !isFinite(v)) throw new Error('需要有限数值' + (what ? '(' + what + ')' : '') + ': ' + print(v));
  return v;
}
function str(v, what) {
  if (typeof v !== 'string') throw new Error('需要字符串' + (what ? '(' + what + ')' : '') + ': ' + print(v));
  return v;
}
function lst(v, what) {
  if (!Array.isArray(v)) throw new Error('需要列表' + (what ? '(' + what + ')' : '') + ': ' + print(v));
  return v;
}

// ---------- 算术 ----------
defPrim('+', a => a.reduce((x, y) => x + num(y), 0));
defPrim('-', a => {
  if (a.length === 0) throw new Error('- 需要参数');
  if (a.length === 1) return -num(a[0]);
  return a.slice(1).reduce((x, y) => x - num(y), num(a[0]));
});
defPrim('*', a => a.reduce((x, y) => x * num(y), 1));
defPrim('/', a => {
  if (a.length === 0) throw new Error('/ 需要参数');
  if (a.length === 1) { const d = num(a[0]); if (d === 0) throw new Error('除零错误'); return 1 / d; }
  return a.slice(1).reduce((x, y) => { const d = num(y); if (d === 0) throw new Error('除零错误'); return x / d; }, num(a[0]));
});
defPrim('%', a => { const d = num(a[1]); if (d === 0) throw new Error('除零错误'); return num(a[0]) % d; });
defPrim('mod', a => { const d = num(a[1]); if (d === 0) throw new Error('除零错误'); return ((num(a[0]) % d) + d) % d; });
defPrim('=', a => { for (let i = 1; i < a.length; i++) if (num(a[i]) !== num(a[i - 1])) return false; return true; });
defPrim('!=', a => num(a[0]) !== num(a[1]));
defPrim('<', a => { for (let i = 1; i < a.length; i++) if (!(num(a[i - 1]) < num(a[i]))) return false; return true; });
defPrim('>', a => { for (let i = 1; i < a.length; i++) if (!(num(a[i - 1]) > num(a[i]))) return false; return true; });
defPrim('<=', a => { for (let i = 1; i < a.length; i++) if (!(num(a[i - 1]) <= num(a[i]))) return false; return true; });
defPrim('>=', a => { for (let i = 1; i < a.length; i++) if (!(num(a[i - 1]) >= num(a[i]))) return false; return true; });
defPrim('abs', a => Math.abs(num(a[0])));
defPrim('floor', a => Math.floor(num(a[0])));
defPrim('ceil', a => Math.ceil(num(a[0])));
defPrim('round', a => Math.round(num(a[0])));
defPrim('sqrt', a => { const x = num(a[0]); if (x < 0) throw new Error('sqrt 负数'); return Math.sqrt(x); });
defPrim('sin', a => Math.sin(num(a[0])));
defPrim('cos', a => Math.cos(num(a[0])));
defPrim('tan', a => Math.tan(num(a[0])));
defPrim('asin', a => Math.asin(num(a[0])));
defPrim('acos', a => Math.acos(num(a[0])));
defPrim('atan', a => Math.atan(num(a[0])));
defPrim('atan2', a => Math.atan2(num(a[0]), num(a[1])));
defPrim('exp', a => Math.exp(num(a[0])));
defPrim('log', a => { const x = num(a[0]); if (x <= 0) throw new Error('log 非正数'); return Math.log(x); });
defPrim('pow', a => Math.pow(num(a[0]), num(a[1])));
defPrim('min', a => Math.min.apply(null, a.map(x => num(x))));
defPrim('max', a => Math.max.apply(null, a.map(x => num(x))));
defPrim('not', a => !truthy(a[0]));

// ---------- 随机数（机器内确定性 PRNG，状态可序列化） ----------
function nextRandom(m) {
  let x = m.prng | 0;
  x ^= (x << 13); x |= 0;
  x ^= (x >>> 17);
  x ^= (x << 5); x |= 0;
  m.prng = x >>> 0;
  return (m.prng >>> 0) / 4294967296;
}
defPrim('random', (a, m) => nextRandom(m));
defPrim('random-int', (a, m) => Math.floor(nextRandom(m) * num(a[0])));
defPrim('random-seed!', (a, m) => { m.prng = (num(a[0]) >>> 0) || 1; return null; });

// ---------- 类型判断 ----------
defPrim('nil?', a => a[0] === null);
defPrim('bool?', a => typeof a[0] === 'boolean');
defPrim('number?', a => typeof a[0] === 'number');
defPrim('string?', a => typeof a[0] === 'string');
defPrim('sym?', a => isSym(a[0]));
defPrim('list?', a => Array.isArray(a[0]));
defPrim('dict?', a => isDict(a[0]));
defPrim('closure?', a => isClosure(a[0]));
defPrim('machine?', a => isMachine(a[0]));
defPrim('type-of', a => {
  const v = a[0];
  if (v === null) return 'nil';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'string') return 'string';
  if (typeof v === 'boolean') return 'bool';
  if (isSym(v)) return 'sym';
  if (Array.isArray(v)) return 'list';
  if (isDict(v)) return 'dict';
  if (isClosure(v)) return 'closure';
  if (isPrim(v)) return 'prim';
  if (isMachine(v)) return 'machine';
  return 'object';
});
defPrim('eq?', a => a[0] === a[1]);
defPrim('equal?', a => print(a[0]) === print(a[1]));

// ---------- 列表 ----------
defPrim('list', a => a.slice());
defPrim('car', a => { const l = lst(a[0]); return l.length ? l[0] : null; });
defPrim('cdr', a => { const l = lst(a[0]); return l.slice(1); });
defPrim('cons', (a, m) => { m.memUsed += 8; return [a[0]].concat(lst(a[1])); });
defPrim('append', (a, m) => {
  let out = [];
  for (const l of a) out = out.concat(lst(l));
  m.memUsed += out.length * 8;
  return out;
});
defPrim('length', a => { const v = a[0]; if (typeof v === 'string') return v.length; return lst(v).length; });
defPrim('nth', a => { const l = lst(a[0]); const i = num(a[1]); return (i >= 0 && i < l.length) ? l[i] : (a.length > 2 ? a[2] : null); });
defPrim('set-nth!', (a, m) => { const l = lst(a[0]); const i = num(a[1]); if (i < 0 || i >= l.length) throw new Error('set-nth! 越界'); l[i] = a[2]; return l; });
defPrim('reverse', (a, m) => { const l = lst(a[0]).slice(); l.reverse(); m.memUsed += l.length * 8; return l; });
defPrim('take', a => lst(a[0]).slice(0, num(a[1])));
defPrim('drop', a => lst(a[0]).slice(num(a[1])));
defPrim('member?', a => { const l = lst(a[1]); for (const x of l) if (print(x) === print(a[0])) return true; return false; });
defPrim('list-add!', (a, m) => { const l = lst(a[0]); l.push(a[1]); m.memUsed += 8; return l; });
defPrim('list-add-all!', (a, m) => { const l = lst(a[0]); const src = lst(a[1]); for (const x of src) l.push(x); m.memUsed += src.length * 8; return l; });
defPrim('list-clear!', (a) => { const l = lst(a[0]); l.length = 0; return l; });
defPrim('list-pop!', (a) => { const l = lst(a[0]); return l.length ? l.pop() : null; });
defPrim('sort', (a, m) => {
  const l = lst(a[0]).slice();
  const cmp = a[1];
  m.memUsed += l.length * 8;
  if (isPrim(cmp) && PRIMS[cmp.v] && !SYSCALLS.has(cmp.v)) {
    const f = PRIMS[cmp.v];
    l.sort((x, y) => truthy(f([x, y], m, {})) ? -1 : (truthy(f([y, x], m, {})) ? 1 : 0));
  } else {
    l.sort((x, y) => {
      if (typeof x === 'number' && typeof y === 'number') return x - y;
      const sx = print(x), sy = print(y);
      return sx < sy ? -1 : (sx > sy ? 1 : 0);
    });
  }
  return l;
});

// ---------- 字符串 ----------
defPrim('concat', (a, m) => { const s = a.map(x => typeof x === 'string' ? x : print(x)).join(''); m.memUsed += s.length; return s; });
defPrim('substring', a => { const s = str(a[0]); return s.substring(num(a[1]), a.length > 2 ? num(a[2]) : s.length); });
defPrim('strlen', a => str(a[0]).length);
defPrim('char-at', a => { const s = str(a[0]); const i = num(a[1]); return i >= 0 && i < s.length ? s.charCodeAt(i) : null; });
defPrim('code-char', a => String.fromCharCode(num(a[0])));
defPrim('string->number', a => { const n = parseFloat(str(a[0])); return isFinite(n) ? n : null; });
defPrim('number->string', a => String(num(a[0])));
defPrim('str-split', (a, m) => { const s = str(a[0]).split(str(a[1])); m.memUsed += s.length * 8; return s; });
defPrim('str-join', (a, m) => { const l = lst(a[0]).map(x => typeof x === 'string' ? x : print(x)); const s = l.join(str(a[1])); m.memUsed += s.length; return s; });
defPrim('str-contains?', a => str(a[0]).includes(str(a[1])));
defPrim('str-prefix?', a => str(a[0]).startsWith(str(a[1])));
defPrim('str-replace', (a, m) => { const s = str(a[0]).split(str(a[1])).join(str(a[2])); m.memUsed += s.length; return s; });
defPrim('str-trim', (a, m) => { const s = str(a[0]).trim(); m.memUsed += s.length; return s; });

// ---------- 字典 ----------
defPrim('dict', (a, m) => {
  const d = dict({});
  for (let i = 0; i + 1 < a.length; i += 2) {
    const k = a[i];
    d.m[isSym(k) ? k.v : String(typeof k === 'string' ? k : print(k))] = a[i + 1];
  }
  m.memUsed += 32 + a.length * 8;
  return d;
});
defPrim('dict-get', a => dictGet(a[0], isSym(a[1]) ? a[1].v : String(a[1]), a.length > 2 ? a[2] : null));
defPrim('dict-put!', (a, m) => { const d = a[0]; if (!isDict(d)) throw new Error('dict-put! 需要字典'); d.m[isSym(a[1]) ? a[1].v : String(a[1])] = a[2]; m.memUsed += 8; return d; });
defPrim('dict-has?', a => dictHas(a[0], isSym(a[1]) ? a[1].v : String(a[1])));
defPrim('dict-keys', (a, m) => { const d = a[0]; if (!isDict(d)) return []; const ks = Object.keys(d.m); m.memUsed += ks.length * 8; return ks; });
defPrim('dict-vals', (a, m) => { const d = a[0]; if (!isDict(d)) return []; const vs = Object.keys(d.m).map(k => d.m[k]); m.memUsed += vs.length * 8; return vs; });
defPrim('dict-del!', a => { const d = a[0]; if (isDict(d)) delete d.m[isSym(a[1]) ? a[1].v : String(a[1])]; return d; });
defPrim('dict-copy', (a, m) => { const d = a[0]; if (!isDict(d)) return dict({}); const c = dict(Object.assign({}, d.m)); m.memUsed += 32; return c; });

// ---------- 输出与错误 ----------
defPrim('print', (a, m, ctx) => {
  const s = a.map(x => typeof x === 'string' ? x : print(x)).join(' ');
  if (ctx && ctx.log) ctx.log(s);
  return null;
});
defPrim('error', a => { throw new Error(a.map(x => typeof x === 'string' ? x : print(x)).join(' ')); });

// ---------- 机器 ----------
let nextMachineId = 1;

function makeGlobalEnv(globals) {
  const vars = {};
  for (const name of Object.keys(PRIMS)) vars[name] = { $t: 'prim', v: name };
  if (globals && isDict(globals)) {
    for (const k of Object.keys(globals.m)) vars[k] = globals.m[k];
  }
  return { vars, parent: null };
}

function createMachine(src, globals, ctx) {
  let forms;
  if (typeof src === 'string') {
    forms = parse(src);
  } else if (Array.isArray(src)) {
    forms = src;
  } else if (isDict(src) && dictGet(src, 'format') === 'nexus-ast') {
    forms = dictGet(src, 'forms');
  } else {
    throw new Error('vm-load: 无法识别的程序形式');
  }
  const g = makeGlobalEnv(globals);
  const m = {
    $t: 'machine',
    id: nextMachineId++,
    expr: null,
    env: 1,
    envs: { 0: g, 1: { vars: {}, parent: 0 } },
    nextEnvId: 2,
    kont: [],
    mode: 'eval',
    value: null,
    prng: 88675123,
    steps: { self: 0, child: 0 },
    memUsed: 64,
    done: false,
    error: null,
    result: null,
    waiting: null,
    trapEvent: null
  };
  if (forms.length === 0) { m.done = true; m.result = null; }
  else if (forms.length === 1) { m.expr = forms[0]; }
  else { m.expr = forms[0]; m.kont.push({ k: 'begin', exprs: forms, i: 1, env: 1 }); }
  return m;
}

function newEnv(m, vars, parent) {
  const id = m.nextEnvId++;
  m.envs[id] = { vars: vars || {}, parent: parent === undefined ? m.env : parent };
  m.memUsed += 32;
  return id;
}

function lookupEnv(m, envId, name) {
  let id = envId;
  while (id !== null && id !== undefined) {
    const e = m.envs[id];
    if (!e) return { found: false };
    if (Object.prototype.hasOwnProperty.call(e.vars, name)) return { found: true, value: e.vars[name], envId: id };
    id = e.parent;
  }
  return { found: false };
}

function resumeMachine(m, value) {
  if (isDict(value) && dictHas(value, '__eval')) {
    m.expr = dictGet(value, '__eval');
    m.mode = 'eval';
  } else {
    m.value = value === undefined ? null : value;
    m.mode = 'return';
  }
  m.waiting = null;
  m.trapEvent = null;
  return m;
}

const SPECIAL = new Set(['quote', 'if', 'cond', 'let', 'let*', 'lambda', 'define', 'set!', 'begin', 'while', 'and', 'or', 'dotimes', 'when', 'unless']);

function stepMachine(m, ctx) {
  if (m.done || m.error) return false;
  if (m.mode === 'eval') return stepEval(m, ctx);
  return stepReturn(m, ctx);
}

function stepEval(m, ctx) {
  const expr = m.expr;
  if (expr === null || typeof expr === 'number' || typeof expr === 'string' || typeof expr === 'boolean') {
    m.value = expr; m.mode = 'return'; return true;
  }
  if (isSym(expr)) {
    const r = lookupEnv(m, m.env, expr.v);
    if (!r.found) { m.error = { message: '未绑定符号: ' + expr.v }; return false; }
    m.value = r.value; m.mode = 'return'; return true;
  }
  if (typeof expr === 'object' && !Array.isArray(expr) && expr.$t === 'quote') {
    m.value = astToData(expr.v); m.mode = 'return'; return true;
  }
  if (Array.isArray(expr)) {
    if (expr.length === 0) { m.value = null; m.mode = 'return'; return true; }
    const head = expr[0];
    if (isSym(head) && SPECIAL.has(head.v)) {
      return stepSpecial(m, ctx, head.v, expr);
    }
    m.kont.push({ k: 'call', phase: 'op', exprs: expr.slice(1), args: [], i: 0, env: m.env });
    m.expr = head;
    return true;
  }
  m.error = { message: '无法求值的表达式: ' + print(expr) };
  return false;
}

// 将语法糖 desugar 为核心形式
function desugar(name, args) {
  if (name === 'when') {
    return [sym('if'), args[0], [sym('begin')].concat(args.slice(1))];
  }
  if (name === 'unless') {
    return [sym('if'), args[0], null, [sym('begin')].concat(args.slice(1))];
  }
  if (name === 'dotimes') {
    const spec = args[0];
    const varName = spec[0];
    const countExpr = spec[1];
    const body = args.slice(1);
    return [
      sym('let'),
      [[varName, 0], [sym('lim%'), countExpr]],
      [sym('while'), [sym('<'), varName, sym('lim%')]].concat(body).concat([
        [sym('set!'), varName, [sym('+'), varName, 1]]
      ])
    ];
  }
  return null;
}

function stepSpecial(m, ctx, name, expr) {
  const args = expr.slice(1);
  switch (name) {
    case 'quote':
      m.value = astToData(args[0] === undefined ? null : args[0]);
      m.mode = 'return';
      return true;
    case 'if': {
      if (args.length < 2) { m.error = { message: 'if 需要至少 2 个参数' }; return false; }
      m.kont.push({ k: 'if', then: args[1], else: args.length > 2 ? args[2] : null, env: m.env });
      m.expr = args[0];
      return true;
    }
    case 'when':
    case 'unless':
    case 'dotimes': {
      const d = desugar(name, args);
      if (!d) { m.error = { message: name + ' 语法错误' }; return false; }
      m.expr = d;
      return true;
    }
    case 'cond': {
      m.kont.push({ k: 'cond', clauses: args, i: 0, env: m.env, pendingBody: null });
      return stepCondNext(m);
    }
    case 'let':
    case 'let*': {
      const bindings = args[0];
      if (!Array.isArray(bindings)) { m.error = { message: 'let 需要绑定列表' }; return false; }
      const body = args.slice(1);
      m.kont.push({ k: 'let', sequential: name === 'let*', bindings, i: 0, values: {}, body, env: m.env });
      if (bindings.length === 0) return stepLetDone(m);
      m.expr = bindings[0][1];
      return true;
    }
    case 'lambda': {
      const params = args[0];
      if (!Array.isArray(params)) { m.error = { message: 'lambda 需要参数列表' }; return false; }
      const names = params.map(p => isSym(p) ? p.v : String(p));
      m.value = { $t: 'closure', params: names, body: args.slice(1), env: m.env, name: null };
      m.mode = 'return';
      m.memUsed += 16;
      return true;
    }
    case 'define': {
      const target = args[0];
      if (Array.isArray(target)) {
        const fname = isSym(target[0]) ? target[0].v : String(target[0]);
        const params = target.slice(1).map(p => isSym(p) ? p.v : String(p));
        const clo = { $t: 'closure', params, body: args.slice(1), env: m.env, name: fname };
        m.envs[m.env].vars[fname] = clo;
        m.memUsed += 16;
        m.value = sym(fname);
        m.mode = 'return';
        return true;
      }
      if (!isSym(target)) { m.error = { message: 'define 需要符号' }; return false; }
      m.kont.push({ k: 'define', name: target.v, env: m.env });
      m.expr = args.length > 1 ? args[1] : null;
      return true;
    }
    case 'set!': {
      const target = args[0];
      if (!isSym(target)) { m.error = { message: 'set! 需要符号' }; return false; }
      m.kont.push({ k: 'set!', name: target.v, env: m.env });
      m.expr = args[1];
      return true;
    }
    case 'begin': {
      if (args.length === 0) { m.value = null; m.mode = 'return'; return true; }
      m.kont.push({ k: 'begin', exprs: args, i: 1, env: m.env });
      m.expr = args[0];
      return true;
    }
    case 'while': {
      m.kont.push({ k: 'while', cond: args[0], body: args.slice(1), env: m.env, phase: 'cond' });
      m.expr = args[0];
      return true;
    }
    case 'and': {
      if (args.length === 0) { m.value = true; m.mode = 'return'; return true; }
      m.kont.push({ k: 'and', exprs: args, i: 1, env: m.env });
      m.expr = args[0];
      return true;
    }
    case 'or': {
      if (args.length === 0) { m.value = false; m.mode = 'return'; return true; }
      m.kont.push({ k: 'or', exprs: args, i: 1, env: m.env });
      m.expr = args[0];
      return true;
    }
  }
  m.error = { message: '未知特殊形式: ' + name };
  return false;
}

function stepCondNext(m) {
  const f = m.kont[m.kont.length - 1];
  if (f.i >= f.clauses.length) { m.kont.pop(); m.value = null; m.mode = 'return'; m.env = f.env; return true; }
  const clause = f.clauses[f.i];
  if (!Array.isArray(clause)) { m.error = { message: 'cond 子句错误' }; return false; }
  const test = clause[0];
  if (isSym(test) && test.v === 'else') {
    m.kont.pop();
    m.env = f.env;
    if (clause.length === 1) { m.value = null; m.mode = 'return'; return true; }
    m.kont.push({ k: 'begin', exprs: clause.slice(1), i: 1, env: f.env });
    m.expr = clause[1];
    m.mode = 'eval';
    return true;
  }
  f.pendingBody = clause.slice(1);
  m.expr = test;
  m.mode = 'eval';
  m.env = f.env;
  return true;
}

function stepLetDone(m) {
  const f = m.kont[m.kont.length - 1];
  m.kont.pop();
  const envId = newEnv(m, f.values, f.env);
  m.env = envId;
  if (f.body.length === 0) { m.value = null; m.mode = 'return'; return true; }
  m.kont.push({ k: 'begin', exprs: f.body, i: 1, env: envId });
  m.expr = f.body[0];
  m.mode = 'eval';
  return true;
}

function stepReturn(m, ctx) {
  const value = m.value;
  if (m.kont.length === 0) {
    m.done = true;
    m.result = value;
    return false;
  }
  const f = m.kont[m.kont.length - 1];
  switch (f.k) {
    case 'if':
      m.kont.pop();
      m.env = f.env;
      if (truthy(value)) {
        m.expr = f.then; m.mode = 'eval';
      } else if (f.else === null || f.else === undefined) {
        m.value = null; m.mode = 'return';
      } else {
        m.expr = f.else; m.mode = 'eval';
      }
      return true;
    case 'cond': {
      if (truthy(value)) {
        m.kont.pop();
        m.env = f.env;
        const body = f.pendingBody || [];
        if (body.length === 0) { m.value = value; m.mode = 'return'; return true; }
        m.kont.push({ k: 'begin', exprs: body, i: 1, env: f.env });
        m.expr = body[0]; m.mode = 'eval';
      } else {
        f.i++;
        f.pendingBody = null;
        stepCondNext(m);
      }
      return true;
    }
    case 'let': {
      const b = f.bindings[f.i];
      const bname = isSym(b[0]) ? b[0].v : String(b[0]);
      f.values[bname] = value;
      f.i++;
      if (f.i >= f.bindings.length) return stepLetDone(m);
      m.expr = f.bindings[f.i][1];
      m.mode = 'eval';
      m.env = f.env;
      return true;
    }
    case 'define': {
      m.kont.pop();
      m.envs[f.env].vars[f.name] = value;
      m.env = f.env;
      m.value = sym(f.name);
      m.mode = 'return';
      m.memUsed += 8;
      return true;
    }
    case 'set!': {
      m.kont.pop();
      const r = lookupEnv(m, f.env, f.name);
      if (!r.found) { m.error = { message: 'set! 未绑定符号: ' + f.name }; return false; }
      m.envs[r.envId].vars[f.name] = value;
      m.env = f.env;
      m.value = value;
      m.mode = 'return';
      return true;
    }
    case 'begin': {
      if (f.i >= f.exprs.length) {
        m.kont.pop();
        m.env = f.env;
        m.mode = 'return';
        return true;
      }
      m.expr = f.exprs[f.i];
      f.i++;
      m.env = f.env;
      m.mode = 'eval';
      return true;
    }
    case 'while': {
      if (f.phase === 'cond') {
        if (truthy(value)) {
          f.phase = 'body';
          m.env = f.env;
          if (f.body.length === 0) {
            f.phase = 'cond';
            m.expr = f.cond; m.mode = 'eval';
            return true;
          }
          m.kont.push({ k: 'begin', exprs: f.body, i: 1, env: f.env });
          m.expr = f.body[0]; m.mode = 'eval';
        } else {
          m.kont.pop();
          m.value = null; m.mode = 'return'; m.env = f.env;
        }
        return true;
      }
      // phase === 'body'：体执行完毕，回到条件
      f.phase = 'cond';
      m.env = f.env;
      m.expr = f.cond;
      m.mode = 'eval';
      return true;
    }
    case 'and': {
      if (!truthy(value)) { m.kont.pop(); m.value = value; m.mode = 'return'; m.env = f.env; return true; }
      if (f.i >= f.exprs.length) { m.kont.pop(); m.value = value; m.mode = 'return'; m.env = f.env; return true; }
      m.expr = f.exprs[f.i]; f.i++; m.mode = 'eval'; m.env = f.env;
      return true;
    }
    case 'or': {
      if (truthy(value)) { m.kont.pop(); m.value = value; m.mode = 'return'; m.env = f.env; return true; }
      if (f.i >= f.exprs.length) { m.kont.pop(); m.value = value; m.mode = 'return'; m.env = f.env; return true; }
      m.expr = f.exprs[f.i]; f.i++; m.mode = 'eval'; m.env = f.env;
      return true;
    }
    case 'call': {
      if (f.phase === 'op') {
        f.fn = value;
        f.phase = 'args';
        m.env = f.env;
        if (f.exprs.length === 0) return applyValue(m, ctx, f);
        m.expr = f.exprs[0];
        f.i = 1;
        m.mode = 'eval';
        return true;
      }
      f.args.push(value);
      m.env = f.env;
      if (f.i >= f.exprs.length) return applyValue(m, ctx, f);
      m.expr = f.exprs[f.i];
      f.i++;
      m.mode = 'eval';
      return true;
    }
    case 'after-call': {
      m.kont.pop();
      m.env = f.env;
      m.mode = 'return';
      return true;
    }
  }
  m.error = { message: '未知 continuation 帧: ' + f.k };
  return false;
}

function applyValue(m, ctx, f) {
  const fn = f.fn;
  const args = f.args;
  m.kont.pop(); // 弹出 call 帧
  if (isPrim(fn)) {
    const name = fn.v;
    if (SYSCALLS.has(name)) {
      m.waiting = { type: 'syscall', name, args };
      m.trapEvent = { name, args };
      m.kont.push({ k: 'after-call', env: f.env });
      return false;
    }
    const prim = PRIMS[name];
    if (!prim) { m.error = { message: '未知原语: ' + name }; return false; }
    let r;
    try {
      r = prim(args, m, ctx || {});
    } catch (e) {
      m.error = { message: name + ': ' + String((e && e.message) || e) };
      return false;
    }
    if (r && typeof r === 'object' && r.__trap === 'syscall') {
      m.waiting = { type: 'syscall', name: r.name, args: r.args };
      m.trapEvent = { name: r.name, args: r.args };
      m.kont.push({ k: 'after-call', env: f.env });
      return false;
    }
    m.value = r === undefined ? null : r;
    m.mode = 'return';
    m.env = f.env;
    return true;
  }
  if (isClosure(fn)) {
    if (args.length !== fn.params.length) {
      m.error = { message: '参数数量不符: 期望 ' + fn.params.length + ' 得到 ' + args.length + (fn.name ? ' (' + fn.name + ')' : '') };
      return false;
    }
    const vars = {};
    for (let i = 0; i < fn.params.length; i++) vars[fn.params[i]] = args[i];
    const envId = newEnv(m, vars, fn.env);
    m.kont.push({ k: 'after-call', env: f.env });
    m.env = envId;
    if (fn.body.length === 0) { m.value = null; m.mode = 'return'; return true; }
    m.kont.push({ k: 'begin', exprs: fn.body, i: 1, env: envId });
    m.expr = fn.body[0];
    m.mode = 'eval';
    m.memUsed += 16;
    return true;
  }
  m.error = { message: '尝试调用非函数值: ' + print(fn) };
  return false;
}

function runMachine(m, ctx, maxSteps) {
  ctx = ctx || { remaining: Infinity };
  let steps = 0;
  const limit = maxSteps === undefined ? Infinity : maxSteps;
  while (steps < limit) {
    if (ctx.remaining !== undefined && ctx.remaining <= 0) return { status: 'budget', steps };
    if (m.done) return { status: 'done', steps };
    if (m.error) return { status: 'error', steps };
    if (m.waiting && m.waiting.type === 'syscall') return { status: 'syscall', steps, event: m.trapEvent };
    if (ctx.remaining !== undefined) ctx.remaining--;
    m.steps.self++;
    steps++;
    let cont = true;
    try {
      cont = stepMachine(m, ctx);
    } catch (e) {
      m.error = { message: String((e && e.message) || e) };
      return { status: 'error', steps };
    }
    if (!cont) {
      if (m.done) return { status: 'done', steps };
      if (m.error) return { status: 'error', steps };
      if (m.waiting && m.waiting.type === 'syscall') return { status: 'syscall', steps, event: m.trapEvent };
      return { status: 'stop', steps };
    }
  }
  return { status: 'ok', steps };
}

function resumeFromTrap(m, value) {
  return resumeMachine(m, value);
}

// ---------- 环境服务原语（在 PRIMS 登记之后定义，引用 runMachine 等） ----------
defEnvPrim('vm-load', (a, m, ctx) => {
  const src = a[0];
  const globals = a.length > 1 && isDict(a[1]) ? a[1] : null;
  return createMachine(src, globals, ctx);
});
defEnvPrim('vm-step', (a, m, ctx) => {
  const child = a[0];
  if (!isMachine(child)) throw new Error('vm-step 需要机器值');
  const maxSteps = a.length > 1 ? num(a[1]) : 1000;
  const beforeSelf = child.steps.self;
  const beforeChild = child.steps.child;
  const r = runMachine(child, ctx, maxSteps);
  const usedSelf = child.steps.self - beforeSelf;
  const usedChild = child.steps.child - beforeChild;
  m.steps.child += usedSelf + usedChild;
  const ev = dict({ status: r.status, steps: usedSelf + usedChild, state: child });
  if (r.status === 'syscall') dictPut(ev, 'event', dict({ name: r.event.name, args: r.event.args }));
  if (r.status === 'done') dictPut(ev, 'result', child.result);
  if (r.status === 'error') dictPut(ev, 'error', child.error ? child.error.message : '未知错误');
  return ev;
});
defEnvPrim('vm-resume', (a) => {
  const child = a[0];
  if (!isMachine(child)) throw new Error('vm-resume 需要机器值');
  resumeMachine(child, a.length > 1 ? a[1] : null);
  return child;
});
defEnvPrim('vm-serialize', (a) => JSON.stringify(serialize(a[0])));
defEnvPrim('vm-deserialize', (a) => deserialize(JSON.parse(str(a[0]))));
defEnvPrim('vm-status', (a) => {
  const child = a[0];
  if (!isMachine(child)) return dict({ status: 'none' });
  return dict({
    status: child.done ? (child.error ? 'error' : 'done') : 'alive',
    stepsSelf: child.steps.self, stepsChild: child.steps.child,
    memUsed: child.memUsed,
    error: child.error ? child.error.message : null,
    result: child.done && !child.error ? child.result : null
  });
});
defEnvPrim('vm-global', (a) => {
  const m = a[0];
  if (!isMachine(m)) return null;
  const name = isSym(a[1]) ? a[1].v : String(a[1]);
  const e1 = m.envs[1];
  if (e1 && Object.prototype.hasOwnProperty.call(e1.vars, name)) return e1.vars[name];
  const e0 = m.envs[0];
  if (e0 && Object.prototype.hasOwnProperty.call(e0.vars, name)) return e0.vars[name];
  return null;
});
defEnvPrim('vm-set-global!', (a) => {
  const m = a[0];
  if (!isMachine(m)) return null;
  const name = isSym(a[1]) ? a[1].v : String(a[1]);
  const e1 = m.envs[1];
  if (e1) e1.vars[name] = a[2];
  else if (m.envs[0]) m.envs[0].vars[name] = a[2];
  return a[2];
});
defPrim('str->sym', (a) => sym(str(a[0])));
defPrim('sym->str', (a) => { if (!isSym(a[0])) throw new Error('sym->str 需要符号'); return a[0].v; });

// ---------- 系统调用 ----------
[
  'sys-time', 'sys-sleep', 'sys-self', 'sys-spawn', 'sys-kill', 'sys-suspend', 'sys-resume-proc',
  'sys-send', 'sys-recv', 'sys-try-recv',
  'sys-read', 'sys-write', 'sys-list', 'sys-del', 'sys-mkdir', 'sys-copy', 'sys-move', 'sys-stat',
  'sys-draw', 'sys-scene', 'sys-load', 'sys-parse',
  'sys-proc-info', 'sys-proc-control', 'sys-set-quota', 'sys-quota-info',
  'sys-sub-new', 'sys-sub-pause', 'sys-sub-resume', 'sys-sub-step', 'sys-sub-rate',
  'sys-sub-restart', 'sys-sub-close', 'sys-sub-snapshot', 'sys-sub-restore', 'sys-sub-fork',
  'sys-sub-list', 'sys-sub-grant', 'sys-sub-set',
  'sys-project', 'sys-unproject', 'sys-projections',
  'sys-subscribe', 'sys-unsubscribe', 'sys-connections',
  'sys-log', 'sys-budget-info', 'sys-input-focus', 'sys-set-clock'
].forEach(defSyscall);

const Nexus = {
  version: 1,
  parse, print, serialize, deserialize,
  createMachine, runMachine, resumeMachine, resumeFromTrap, stepMachine,
  sym, dict, dictGet, dictPut, dictHas,
  isSym, isDict, isClosure, isPrim, isMachine, isList: Array.isArray, truthy,
  PRIMS, SYSCALLS, ENVPRIMS,
  nextRandom, printValue, lookupEnv
};

global.Nexus = Nexus;
if (typeof module !== 'undefined' && module.exports) module.exports = Nexus;
})(typeof window !== 'undefined' ? window : globalThis);
