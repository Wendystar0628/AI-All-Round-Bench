// 出厂内容：随项目交付的系统程序、示例程序、场景、工作簿与文档，安装到根系统文件树。
import { bootstrapCompiler } from './bootstrap.js';
import { hashString } from '../vm/values.js';

export const FACTORY_VERSION = 'nos-factory-3';

// [项目内路径, 根系统中的路径]
const MANIFEST = [
  ['system/compiler.ns', '/System/compiler.ns'],
  ['system/kernel.ns', '/System/kernel.ns'],
  ['system/wm.ns', '/System/wm.ns'],
  ['system/lib/ui.ns', '/System/lib/ui.ns'],
  ['system/lib/icons.ns', '/System/lib/icons.ns'],
  ['system/lib/app.ns', '/System/lib/app.ns'],
  ['system/lib/flightsim.ns', '/System/lib/flightsim.ns'],
  ['system/lib/director.ns', '/System/lib/director.ns'],
  ['system/lib/fxsim.ns', '/System/lib/fxsim.ns'],
  ['system/apps/files.ns', '/System/apps/files.ns'],
  ['system/apps/editor.ns', '/System/apps/editor.ns'],
  ['system/apps/tasks.ns', '/System/apps/tasks.ns'],
  ['system/apps/systems.ns', '/System/apps/systems.ns'],
  ['system/apps/player.ns', '/System/apps/player.ns'],
  ['system/apps/flight.ns', '/System/apps/flight.ns'],
  ['system/apps/effects.ns', '/System/apps/effects.ns'],
  ['system/apps/charts.ns', '/System/apps/charts.ns'],
  ['system/apps/chartfeed.ns', '/System/apps/chartfeed.ns'],
  ['system/programs/controller.ns', '/Programs/controller.ns'],
  ['system/programs/sum.ns', '/Programs/sum.ns'],
  ['system/programs/send.ns', '/Programs/send.ns'],
  ['system/programs/recv.ns', '/Programs/recv.ns'],
  ['system/programs/spin.ns', '/Programs/spin.ns'],
  ['demo/helicopter-24.scene', '/Demo/helicopter-24.scene'],
  ['demo/minimal.scene', '/Demo/minimal.scene'],
  ['demo/sample.sheet', '/Documents/示例/示例工作簿.sheet'],
  ['docs/操作说明.md', '/Documents/说明.txt'],
];

const DIRS = [
  '/System', '/System/lib', '/System/apps', '/System/bin', '/System/kernels', '/Programs', '/Demo',
  '/Documents', '/Documents/示例', '/Downloads', '/Trash', '/Desktop', '/Snapshots',
];

export async function loadFactory() {
  const out = [];
  await Promise.all(MANIFEST.map(async ([src, dst]) => {
    try {
      const r = await fetch('app://nos/' + src.split('/').map(encodeURIComponent).join('/'));
      if (r.ok) out.push([dst, await r.text()]);
    } catch { /* 缺失项跳过 */ }
  }));
  out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return out;
}

export function installFactory(os, files) {
  const fs = os.fs;
  for (const d of DIRS) if (!fs.isDir(d)) fs.mkdir(d);
  for (const [dst, text] of files) fs.write(dst, text);
  fs.write('/Documents/欢迎.txt', '欢迎使用。\n\n开始菜单可以打开应用，也可以新建子系统。\n完整的操作说明见 /Documents/说明.txt。\n');
  fs.write('/Desktop/欢迎.txt', fs.read('/Documents/欢迎.txt'));
  // 预编译：与系统内编译器自编译结果一致，启动子系统时无需等待
  const read = (p) => fs.read(p);
  const compile = bootstrapCompiler(read('/System/compiler.ns'));
  const compilerText = JSON.stringify(compile('/System/compiler.ns', read));
  fs.write('/System/bin/compiler.nsb', compilerText);
  const ccHash = hashString(compilerText);
  const programs = files.map((f) => f[0]).filter((p) => p.endsWith('.ns') && !p.startsWith('/System/lib/') && p !== '/System/compiler.ns');
  for (const p of programs) {
    try {
      fs.write(os.kernel.cacheKey(p, read, ccHash), JSON.stringify(compile(p, read)));
    } catch (e) {
      console.error('预编译失败', p, e.message);
    }
  }
}
