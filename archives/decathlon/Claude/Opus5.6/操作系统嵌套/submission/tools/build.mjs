// 构建：引导编译器、编译全部预置程序、生成随项目交付的初始文件系统 dist/preset.json
import fs from 'node:fs'; import path from 'node:path'; import { bootstrap, compileWith, ROOT } from './nlc.mjs'; import { hashStr } from '../src/machine/vm.js';
const t0 = performance.now(), SYS = path.join(ROOT, 'system'), files = {}, only = process.argv[2];
const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name), r = rel + '/' + e.name; if (e.isDirectory()) walk(p, r); else files[r] = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n').replace(/^\uFEFF/, ''); } };
for (const d of ['lib', 'apps', 'root']) if (fs.existsSync(path.join(SYS, d))) walk(path.join(SYS, d), '/System/' + d);
if (fs.existsSync(path.join(SYS, 'demo'))) walk(path.join(SYS, 'demo'), '/Demo');
if (fs.existsSync(path.join(SYS, 'docs'))) walk(path.join(SYS, 'docs'), '/Documents');
files['/System/kernel.nl'] = fs.readFileSync(path.join(SYS, 'kernel.nl'), 'utf8').replace(/\r\n/g, '\n');
const { img, cost, src } = bootstrap(); files['/System/compiler.nl'] = src; const ch = hashStr(src);
files['/System/compiler.img'] = img; files['/System/compiler.base.img'] = img; files['/System/compiler.of'] = ch;
files['/System/safe/wm.nl'] = files['/System/apps/wm.nl']; files['/System/config.json'] = JSON.stringify({ budget: 3000000, mem: 2000000000, storage: 1500000000 });
let bad = 0; const rep = [];
for (const p of Object.keys(files).filter(f => f.endsWith('.nl') && !f.startsWith('/System/lib/'))) {
  try { const st = {}; const im = p === '/System/compiler.nl' ? img : compileWith(img, p, files[p], st); const key = '/System/cache/' + hashStr(files[p]); files[key + '.img'] = im; files[key + '.dep'] = JSON.stringify({ ch, deps: JSON.parse(im).deps.slice(1) }); rep.push(`${p} ${files[p].length}→${im.length} 指令 ${st.cost || cost}`); }
  catch (e) { bad++; console.error('✗ ' + p + '\n  ' + e.message); }
}
if (bad) process.exit(1);
fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'dist', 'preset.json'), JSON.stringify(files));
if (process.argv.includes('-v')) console.log(rep.join('\n'));
console.log(`构建完成：${rep.length} 个程序，${Object.keys(files).length} 个文件，${(JSON.stringify(files).length / 1024).toFixed(0)} KB，${(performance.now() - t0).toFixed(0)} ms`);
