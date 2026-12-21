/* 构建脚本：把 seed/ 目录打包成 src/seed-data.js，并用宿主参考编译器预编译各 .prog
 * 用法：node tools/build.js
 */
'use strict';
var fs = require('fs'), path = require('path');
var root = path.join(__dirname, '..');
['values', 'compiler', 'builtins', 'sysapi', 'vm'].forEach(function (f) {
  require(path.join(root, 'src', 'core', f + '.js'));
});
var NOS = globalThis.NOS;

var seedDir = path.join(root, 'seed');
var files = [];
function walk(dir, prefix) {
  var ents = fs.readdirSync(dir, { withFileTypes: true });
  ents.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
  for (var i = 0; i < ents.length; i++) {
    var e = ents[i];
    var p = path.join(dir, e.name);
    var rel = prefix + '/' + e.name;
    if (e.isDirectory()) walk(p, rel);
    else if (e.name.charAt(0) !== '.') {
      files.push({ path: rel, data: fs.readFileSync(p, 'utf8') });
    }
  }
}
walk(seedDir, '');

// 预编译 .prog -> .x
var compiled = [];
files.forEach(function (f) {
  if (f.path.slice(-5) !== '.prog') return;
  var name = path.basename(f.path, '.prog');
  var prog;
  try { prog = NOS.compile(f.data, name); }
  catch (e) { console.error('编译失败 ' + f.path + ': ' + e.message); process.exit(1); }
  compiled.push({ path: f.path.slice(0, -5) + '.x', data: 'HASH:' + NOS.srcSig(f.data) + '\n' + JSON.stringify(prog) });
});
files = files.concat(compiled);

var manifest = files.map(function (f) { return f.path; });
manifest.push('/System/seed.manifest');     // 清单把自己也列进去：子系统才能把清单传给下一层
files.push({ path: '/System/seed.manifest', data: JSON.stringify(manifest) });

var out = '/* 由 tools/build.js 生成：种子文件系统（预置程序、内核源文件、场景资源等） */\n' +
  '(typeof window !== "undefined" ? window : globalThis).NOS = (typeof window !== "undefined" ? window : globalThis).NOS || {};\n' +
  'NOS.SEED = ' + JSON.stringify(files) + ';\n';
fs.writeFileSync(path.join(root, 'src', 'seed-data.js'), out);
console.log('种子文件 ' + files.length + ' 个，其中预编译 ' + compiled.length + ' 个，合计 ' + out.length + ' 字节');
