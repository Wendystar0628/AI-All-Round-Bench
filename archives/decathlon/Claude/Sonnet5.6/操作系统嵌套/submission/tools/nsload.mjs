// 在 Node 里直接运行不含系统调用的 NovaScript 代码（NovaScript 语法是 JavaScript 子集）。
// 生成场景、调试飞行规则时使用；应用本身不依赖它。
import fs from 'node:fs';

const SHIM = `
const len = (a) => (typeof a === 'string' || Array.isArray(a) ? a.length : Object.keys(a).length);
const has = (o, k) => o !== null && Object.prototype.hasOwnProperty.call(o, k);
const keys = (o) => Object.keys(o);
const clone = (v) => structuredClone(v);
const str = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
const num = (v) => Number(v);
const int = (v) => Math.trunc(v);
`;

export function loadNs(files, names, extra = '') {
  const src = files.map((f) => fs.readFileSync(f, 'utf8').replace(/^import\s+"[^"]*";\s*$/gm, '')).join('\n');
  return new Function(SHIM + extra + src + `\nreturn {${names.join(',')}};`)();
}
