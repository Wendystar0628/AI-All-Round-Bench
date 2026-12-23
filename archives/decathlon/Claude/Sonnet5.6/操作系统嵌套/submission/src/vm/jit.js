// 把字节码函数翻译成 JS 状态机。帧（pc + 寄存器数组）是显式数据，
// 因此任意基本块边界都可以抢占、序列化、恢复。
import { OP } from './opcodes.js';
import { BI } from './builtins.js';

function depthDelta(op, arg) {
  switch (op) {
    case OP.CONST: case OP.NULL: case OP.TRUE: case OP.FALSE:
    case OP.LOAD: case OP.GLOAD: case OP.FNREF: case OP.DUP: return 1;
    case OP.STORE: case OP.GSTORE: case OP.NEG: case OP.NOT: case OP.BNOT:
    case OP.TYPEOF: case OP.SWAP: case OP.JMP: case OP.GETP: return 0;
    case OP.ADD: case OP.SUB: case OP.MUL: case OP.DIV: case OP.MOD:
    case OP.EQ: case OP.NE: case OP.LT: case OP.GT: case OP.LE: case OP.GE:
    case OP.BAND: case OP.BOR: case OP.BXOR: case OP.SHL: case OP.SHR: case OP.USHR:
    case OP.POP: case OP.JF: case OP.GETI: case OP.SETP: return -1;
    case OP.SETI: return -2;
    case OP.DUP2: return 2;
    case OP.JFK: case OP.JTK: return -1; // 不跳转时弹出
    case OP.NEWARR: return 1 - arg;
    case OP.NEWOBJ: return 1 - 2 * arg;
    case OP.CALL: return 1 - (arg & 255);
    case OP.CALLV: return -(arg & 255);
    case OP.METHOD: return -(arg & 255);
    case OP.BUILTIN: return 1 - (arg & 255);
    case OP.RET: return 0;
    default: throw new Error('未知指令 ' + op);
  }
}

export function compileFunction(fdef, consts) {
  const code = fdef.c;
  const n = code.length >> 1;
  const nlocals = fdef.l;
  const depth = new Int32Array(n).fill(-1);
  const leaders = new Set([0]);
  const work = [[0, 0]];
  let maxDepth = 0;
  const constName = (i) => {
    const v = consts[i];
    if (typeof v !== 'string') throw new Error('无效的名称常量');
    return v;
  };
  const isSuspending = (name) => name === 'sys' || name === 'vm_run';

  while (work.length) {
    let [pc, d] = work.pop();
    while (pc < n) {
      if (depth[pc] >= 0) {
        if (depth[pc] !== d) throw new Error('栈深度不一致 ' + fdef.n);
        break;
      }
      depth[pc] = d;
      const op = code[pc * 2], arg = code[pc * 2 + 1];
      const nd = d + depthDelta(op, arg);
      if (nd < 0) throw new Error('栈下溢 ' + fdef.n);
      maxDepth = Math.max(maxDepth, d + 2, nd);
      if (op === OP.JMP) { leaders.add(arg); work.push([arg, d]); leaders.add(pc + 1); break; }
      if (op === OP.JF) { leaders.add(arg); work.push([arg, nd]); leaders.add(pc + 1); }
      if (op === OP.JFK || op === OP.JTK) { leaders.add(arg); work.push([arg, d]); leaders.add(pc + 1); }
      if (op === OP.CALL || op === OP.CALLV) leaders.add(pc + 1);
      if (op === OP.METHOD) { leaders.add(pc); leaders.add(pc + 1); }
      if (op === OP.BUILTIN) {
        const name = constName(arg >> 8);
        const b = BI.get(name);
        if (!b) throw new Error('未知内建函数 ' + name);
        if (b.cost) leaders.add(pc);
        if (isSuspending(name)) { leaders.add(pc); leaders.add(pc + 1); }
      }
      if (op === OP.RET) { leaders.add(pc + 1); break; }
      d = nd;
      pc++;
    }
  }

  const S = (d) => 'r[' + (nlocals + d) + ']';
  const lit = (i) => {
    const v = consts[i];
    if (typeof v === 'number') {
      if (Object.is(v, -0)) return '-0';
      return Number.isFinite(v) ? (v < 0 ? '(' + v + ')' : String(v)) : (v > 0 ? 'Infinity' : v < 0 ? '-Infinity' : 'NaN');
    }
    return JSON.stringify(v);
  };

  const sorted = [...leaders].filter((p) => p < n && depth[p] >= 0).sort((a, b) => a - b);
  let out = '"use strict";\nreturn function(M, fr){\nconst r = fr.r;\nfor(;;) switch(fr.pc){\n';
  for (let li = 0; li < sorted.length; li++) {
    const start = sorted[li];
    let end = start;
    // 找出基本块末尾
    while (end < n) {
      end++;
      if (end >= n || leaders.has(end)) break;
    }
    const count = end - start;
    out += 'case ' + start + ':\n';
    const firstOp = code[start * 2], firstArg = code[start * 2 + 1];
    let paidHead = false;
    if (firstOp === OP.METHOD) {
      const nargs = firstArg & 255;
      const d = depth[start];
      const obj = nlocals + d - nargs - 1;
      const name = JSON.stringify(constName(firstArg >> 8));
      out += 'if(!M.pay(fr, ' + count + ' + M.methodCost(r[' + obj + '], ' + name + ', r, ' + obj + ', ' + nargs + '))) return 1;\n';
      paidHead = true;
    } else if (firstOp === OP.BUILTIN) {
      const name = constName(firstArg >> 8);
      const b = BI.get(name);
      if (b.cost) {
        const nargs = firstArg & 255;
        const d = depth[start];
        const args = [];
        for (let i = 0; i < nargs; i++) args.push(S(d - nargs + i));
        out += 'if(!M.pay(fr, ' + count + ' + M.B[' + JSON.stringify(name) + '].cost(M' + (args.length ? ', ' + args.join(', ') : '') + '))) return 1;\n';
        paidHead = true;
      }
    }
    if (!paidHead) {
      out += 'if(M.fuel <= 0) return 1; M.fuel -= ' + count + ';\n';
    }
    let terminated = false;
    for (let pc = start; pc < end; pc++) {
      const op = code[pc * 2], arg = code[pc * 2 + 1];
      const d = depth[pc];
      const a = S(d - 2), b = S(d - 1), t = S(d);
      switch (op) {
        case OP.CONST: out += t + ' = ' + lit(arg) + ';\n'; break;
        case OP.NULL: out += t + ' = null;\n'; break;
        case OP.TRUE: out += t + ' = true;\n'; break;
        case OP.FALSE: out += t + ' = false;\n'; break;
        case OP.LOAD: out += t + ' = r[' + arg + '];\n'; break;
        case OP.STORE: out += 'r[' + arg + '] = ' + b + ';\n'; break;
        case OP.GLOAD: out += t + ' = M.G[' + arg + '];\n'; break;
        case OP.GSTORE: out += 'M.G[' + arg + '] = ' + b + ';\n'; break;
        case OP.FNREF: out += t + ' = M.fnref(' + arg + ');\n'; break;
        case OP.ADD: out += a + ' = (typeof ' + a + " === 'number' && typeof " + b + " === 'number') ? " + a + ' + ' + b + ' : M.add(' + a + ', ' + b + ');\n'; break;
        case OP.SUB: out += a + ' = ' + a + ' - ' + b + ';\n'; break;
        case OP.MUL: out += a + ' = ' + a + ' * ' + b + ';\n'; break;
        case OP.DIV: out += a + ' = ' + a + ' / ' + b + ';\n'; break;
        case OP.MOD: out += a + ' = ' + a + ' % ' + b + ';\n'; break;
        case OP.NEG: out += b + ' = -' + b + ';\n'; break;
        case OP.NOT: out += b + ' = !' + b + ';\n'; break;
        case OP.BNOT: out += b + ' = ~' + b + ';\n'; break;
        case OP.TYPEOF: out += b + ' = M.typeofv(' + b + ');\n'; break;
        case OP.EQ: out += a + ' = ' + a + ' === ' + b + ';\n'; break;
        case OP.NE: out += a + ' = ' + a + ' !== ' + b + ';\n'; break;
        case OP.LT: out += a + ' = ' + a + ' < ' + b + ';\n'; break;
        case OP.GT: out += a + ' = ' + a + ' > ' + b + ';\n'; break;
        case OP.LE: out += a + ' = ' + a + ' <= ' + b + ';\n'; break;
        case OP.GE: out += a + ' = ' + a + ' >= ' + b + ';\n'; break;
        case OP.BAND: out += a + ' = ' + a + ' & ' + b + ';\n'; break;
        case OP.BOR: out += a + ' = ' + a + ' | ' + b + ';\n'; break;
        case OP.BXOR: out += a + ' = ' + a + ' ^ ' + b + ';\n'; break;
        case OP.SHL: out += a + ' = ' + a + ' << ' + b + ';\n'; break;
        case OP.SHR: out += a + ' = ' + a + ' >> ' + b + ';\n'; break;
        case OP.USHR: out += a + ' = ' + a + ' >>> ' + b + ';\n'; break;
        case OP.POP: break;
        case OP.DUP: out += t + ' = ' + b + ';\n'; break;
        case OP.DUP2: out += t + ' = ' + a + '; ' + S(d + 1) + ' = ' + b + ';\n'; break;
        case OP.SWAP: out += '{const x = ' + a + '; ' + a + ' = ' + b + '; ' + b + ' = x;}\n'; break;
        case OP.JMP: out += 'fr.pc = ' + arg + '; continue;\n'; terminated = true; break;
        case OP.JF: out += 'fr.pc = ' + b + ' ? ' + (pc + 1) + ' : ' + arg + '; continue;\n'; terminated = true; break;
        case OP.JFK: out += 'fr.pc = ' + b + ' ? ' + (pc + 1) + ' : ' + arg + '; continue;\n'; terminated = true; break;
        case OP.JTK: out += 'fr.pc = ' + b + ' ? ' + arg + ' : ' + (pc + 1) + '; continue;\n'; terminated = true; break;
        case OP.NEWARR: {
          const items = [];
          for (let i = 0; i < arg; i++) items.push(S(d - arg + i));
          out += S(d - arg) + ' = M.newarr([' + items.join(',') + ']);\n';
          break;
        }
        case OP.NEWOBJ: {
          const items = [];
          for (let i = 0; i < 2 * arg; i++) items.push(S(d - 2 * arg + i));
          out += S(d - 2 * arg) + ' = M.newobj([' + items.join(',') + ']);\n';
          break;
        }
        case OP.GETI: out += a + ' = (Array.isArray(' + a + ') && typeof ' + b + " === 'number') ? (" + a + '[' + b + '] ?? null) : M.geti(' + a + ', ' + b + ');\n'; break;
        case OP.SETI: {
          const o = S(d - 3), k = a, v = b;
          out += 'M.seti(' + o + ', ' + k + ', ' + v + '); ' + o + ' = ' + v + ';\n';
          break;
        }
        case OP.GETP: out += b + ' = M.getp(' + b + ', ' + lit(arg) + ');\n'; break;
        case OP.SETP: out += 'M.setp(' + a + ', ' + lit(arg) + ', ' + b + '); ' + a + ' = ' + b + ';\n'; break;
        case OP.CALL: {
          const fi = arg >> 8, na = arg & 255;
          out += 'fr.pc = ' + (pc + 1) + '; M.call(' + fi + ', r, ' + (nlocals + d - na) + ', ' + na + '); return 2;\n';
          terminated = true;
          break;
        }
        case OP.CALLV: {
          const na = arg & 255;
          out += 'fr.pc = ' + (pc + 1) + '; M.callv(r, ' + (nlocals + d - na - 1) + ', ' + na + '); return 2;\n';
          terminated = true;
          break;
        }
        case OP.METHOD: {
          const na = arg & 255;
          const obj = nlocals + d - na - 1;
          out += 'fr.pc = ' + (pc + 1) + '; if(M.method(' + JSON.stringify(constName(arg >> 8)) + ', r, ' + obj + ', ' + na + ')) return 2; continue;\n';
          terminated = true;
          break;
        }
        case OP.BUILTIN: {
          const na = arg & 255;
          const name = constName(arg >> 8);
          const args = [];
          for (let i = 0; i < na; i++) args.push(S(d - na + i));
          const dst = S(d - na);
          if (name === 'sys') {
            out += 'fr.pc = ' + (pc + 1) + '; M.trap(r, ' + (nlocals + d - na) + ', ' + na + '); return 3;\n';
            terminated = true;
          } else if (name === 'vm_run') {
            out += 'fr.pc = ' + (pc + 1) + '; M.vmrun(' + (nlocals + d - na) + ', ' + (args[0] || 'null') + ', ' + (args[1] || '0') + ', ' + (args[2] || 'null') + '); return 4;\n';
            terminated = true;
          } else {
            out += dst + ' = M.B[' + JSON.stringify(name) + '].fn(M' + (args.length ? ', ' + args.join(', ') : '') + ');\n';
          }
          break;
        }
        case OP.RET: out += 'M.ret(' + b + '); return 2;\n'; terminated = true; break;
        default: throw new Error('无法翻译指令 ' + op);
      }
    }
    if (!terminated) out += 'fr.pc = ' + end + '; continue;\n';
  }
  out += 'default: throw new Error("非法的程序位置 " + fr.pc);\n}\n}';
  const fn = new Function(out)();
  return { fn, size: nlocals + maxDepth + 2, name: fdef.n, params: fdef.p, lines: fdef.L };
}
