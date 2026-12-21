/* 启动入口：node boot.js [--data-dir 目录] [--width 宽] [--height 高] [--remote-debugging-port 端口]
 * 负责完成项目所需的本地启动步骤（必要时重新生成种子数据），然后拉起 Electron 主窗口。
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const root = __dirname;
const seedData = path.join(root, 'src', 'seed-data.js');
if (!fs.existsSync(seedData)) {
  console.log('[boot] 生成种子数据…');
  require('child_process').execFileSync(process.execPath, [path.join(root, 'tools', 'build.js')], { stdio: 'inherit' });
}
const vendor = path.join(root, 'vendor', 'three.global.js');
if (!fs.existsSync(vendor)) {
  console.log('[boot] 生成三维库封装…');
  require('child_process').execFileSync(process.execPath, [path.join(root, 'tools', 'vendor.js')], { stdio: 'inherit' });
}

let electronPath;
try { electronPath = require('electron'); } catch (e) {
  console.error('[boot] 未找到 electron，请先执行 npm install');
  process.exit(1);
}
// Chromium 只认 --remote-debugging-port=端口 的等号写法，这里把空格写法统一过来
const raw = process.argv.slice(2);
const args = [path.join(root, 'main.js')];
for (let i = 0; i < raw.length; i++) {
  if (raw[i] === '--remote-debugging-port' && raw[i + 1]) { args.push(raw[i] + '=' + raw[++i]); continue; }
  args.push(raw[i]);
}
const child = spawn(electronPath, args, { stdio: 'inherit', cwd: root });
child.on('exit', function (code) { process.exit(code === null ? 0 : code); });
