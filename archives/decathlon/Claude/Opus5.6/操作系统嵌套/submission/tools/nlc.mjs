// 构建辅助：引导编译器并在虚拟机里编译 .nl 程序。
// 第 0 代：编译器源码恰好也是合法 JS，用垫片直接运行一次；之后一律由虚拟机里的编译器映像完成。
import fs from 'node:fs'; import path from 'node:path';
import { newRoot, run, toJS, toNL, jsonOut, hashStr } from '../src/machine/vm.js';
export const ROOT = path.resolve(import.meta.dirname, '..');
export const readSys = p => { // 系统路径 → 工程内 system/ 目录
  const f = path.join(ROOT, 'system', p.replace(/^\/System\//, '')); return fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
function stage0(src, p) {
  const names = 'len,push,pop,remove,indexof,code,substr,join,trim,starts,chr,num,str,type,has,hash,json,floor,sys'.split(',');
  const sh = { len: a => a.length, push: (a, v) => a.push(v), pop: a => a.pop(), remove: (a, i, n) => a.splice(i, n), indexof: (a, x, f) => a.indexOf(x, f ?? 0), code: (s, i) => { const c = s.charCodeAt(i ?? 0); return c === c ? c : -1; }, substr: (s, i, j) => s.substring(i, j), join: (a, d) => a.join(d), trim: s => s.trim(), starts: (s, q) => s.startsWith(q), chr: n => String.fromCharCode(n), num: s => Number(s), str: v => typeof v === 'object' ? JSON.stringify(v) : String(v), type: v => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v, has: (o, k) => Object.hasOwn(o, k), hash: hashStr, json: v => JSON.stringify(v), floor: Math.floor, sys: (n, a) => n === 'args' ? { path: p, src } : readSys(a) };
  return new Function(...names, src + '\nreturn start();')(...names.map(n => sh[n]));
}
export function compileWith(img, p, src, stat) {
  const c = newRoot(img, 1e10, null); c.priv = false; let n = 0;
  for (;;) {
    const r = run(c, 1e9); n += c.last;
    if (r === 1) { const [call, a] = c.trap; let v; try { v = call === 'args' ? { path: p, src } : call === 'read' ? readSys(a) : null; } catch (e) { throw new Error('读取失败 ' + a); } c.st = 0; c.stack[c.stack.length - 1].r.push(toNL(v)); c.trap = null; continue; }
    if (r === 3) throw new Error(c.err.replace(/（.*?）$/, '')); if (r === 2) { if (stat) stat.cost = n; return c.result; }
  }
}
export function bootstrap() {
  const src = readSys('/System/compiler.nl'); const a = stage0(src, '/System/compiler.nl');
  const b = compileWith(a, '/System/compiler.nl', src), st = {}, c = compileWith(b, '/System/compiler.nl', src, st);
  if (b !== c) throw new Error('编译器自举结果不一致'); return { img: c, cost: st.cost, src };
}
