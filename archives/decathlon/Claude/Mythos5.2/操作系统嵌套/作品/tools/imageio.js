// 读取 nos/ 目录为 {路径: 内容}（供预加载脚本、构建脚本与测试使用）
const fs = require('fs'), path = require('path');
function readImage(dir, base) {
  const out = {}; base = base || dir;
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else { const rel = '/' + path.relative(base, p).split(path.sep).join('/'); out[rel] = fs.readFileSync(p, 'utf8'); }
    }
  })(dir);
  return out;
}
module.exports = { readImage };
