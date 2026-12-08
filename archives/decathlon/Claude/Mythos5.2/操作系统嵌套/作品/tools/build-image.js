// 构建期：用 NS 编译器（引导版）生成 compiler.nsc，再用系统内编译器（NS 程序）为 nos/ 下全部 .ns 生成 .nsc 缓存。
const fs = require('fs'), path = require('path');
global.window = undefined;
const NS = require('../app/js/nsvm.js'); const NSC = require('../app/js/nsc.js');
for (const f of ['../app/js/physics.js']) { try { require(f); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; } }
const { readImage } = require('./imageio.js');
const dir = path.join(__dirname, '..', 'nos');
let img = readImage(dir);
for (const k of Object.keys(img)) if (k.endsWith('.nsc')) { fs.unlinkSync(path.join(dir, k)); delete img[k]; }
// 1) 引导编译器 → compiler.nsc
const csrc = img['/System/compiler.ns'];
const boot = NSC.compile(csrc, { check: true });
const ccode = new NS.Code(boot.obj); const cid = ccode.id;
function hdr(h, deps) { return 'NSC1\t' + h + '\t' + cid + '\t' + JSON.stringify(deps || []); }
fs.writeFileSync(path.join(dir, 'System/compiler.nsc'), hdr(NS.hashStr(csrc), []) + '\n' + JSON.stringify(ccode.toJSON()));
// 2) 用系统内编译器编译其余程序
function nsCompile(src, p) {
  const vm = new NS.VM(ccode, NS.mapOf({ src, path: p }), { mem: 1 << 28 }); let used = 0;
  for (;;) {
    const r = NS.run(vm, 1e10); used += r.used;
    if (r.st === 'sys') { vm.waitRet = false; const n = vm.pend.name, a = vm.pend.args; vm.stack[vm.sp++] = n === 'readfile' ? (img[a[0]] ?? NS.mapOf({ err: 'ENOENT' })) : null; continue; }
    if (r.st === 'done') return Object.assign({ used }, vm.result);
    throw new Error('编译器异常 ' + p + ': ' + vm.err);
  }
}
let total = 0, bad = 0;
for (const p of Object.keys(img).sort()) {
  if (!p.endsWith('.ns') || p === '/System/compiler.ns') continue;
  if (p.startsWith('/Lib/')) { } // 库文件也编译（检查语法）
  const r = nsCompile(img[p], p);
  if (!r.ok) { console.error('编译失败', p, r.err); bad++; continue; }
  const code = new NS.Code(r.obj); const warn = NSC.compile(img[p], { check: true, readFile: (x) => img[x] }).warn;
  if (warn.length) console.warn(p, warn.slice(0, 8));
  fs.writeFileSync(path.join(dir, p.slice(1) + 'c'), hdr(NS.hashStr(img[p]), r.deps) + '\n' + JSON.stringify(code.toJSON()));
  total += r.used;
}
console.log('构建完成，编译器 id', cid, '文件数', Object.keys(img).length, bad ? '失败 ' + bad : '全部成功', '总指令', total);
process.exit(bad ? 1 : 0);
