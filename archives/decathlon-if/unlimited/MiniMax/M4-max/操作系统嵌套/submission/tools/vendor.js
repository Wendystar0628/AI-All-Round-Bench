/* 把 three.js 的 CommonJS 构建封装成浏览器全局变量：vendor/three.global.js */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const src = path.join(root, 'node_modules', 'three', 'build', 'three.cjs');
const outDir = path.join(root, 'vendor');
const out = path.join(outDir, 'three.global.js');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
const code = fs.readFileSync(src, 'utf8');
const wrapped = '/* three.js r170（MIT）—— 由 tools/vendor.js 从 node_modules/three/build/three.cjs 封装 */\n' +
  'var THREE = (function () {\n' +
  'var module = { exports: {} }, exports = module.exports;\n' +
  code + '\n' +
  'return module.exports;\n' +
  '})();\n';
fs.writeFileSync(out, wrapped);
console.log('vendor/three.global.js ' + wrapped.length + ' 字节');
