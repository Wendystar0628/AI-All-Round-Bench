/* 根系统文件系统的预置内容：内核与系统程序、示例工作簿、直升机场景资源、预置程序与说明。 */
(function (root) {
  'use strict';

  const fs = require('fs');
  const path = require('path');
  const KC = root.KC;

  function langFile(name) {
    return fs.readFileSync(path.join(__dirname, 'src/lang', name), 'utf8');
  }
  function assetFile(rel) {
    return fs.readFileSync(path.join(__dirname, rel), 'utf8');
  }

  const SAMPLE_SHEET = JSON.stringify({
    v: 1, cols: 20, rows: 40,
    cells: {
      A1: { raw: '项目', bold: true }, B1: { raw: '数量', bold: true }, C1: { raw: '单价', bold: true }, D1: { raw: '小计', bold: true },
      A2: { raw: '项目 A' }, B2: { raw: '24' }, C2: { raw: '6' }, D2: { raw: '=B2*C2' },
      A3: { raw: '项目 B' }, B3: { raw: '12' }, C3: { raw: '8' }, D3: { raw: '=B3*C3' },
      A4: { raw: '项目 C' }, B4: { raw: '18' }, C4: { raw: '4' }, D4: { raw: '=B4*C4' }
    }
  });

  function buildSeed() {
    const files = {};
    const sys = ['kernel.k', 'compiler.k', 'lib.k', 'wm.k', 'files.k', 'editor.k', 'tasks.k', 'sysmgr.k', 'player.k', 'charts.k',
      'chartrecv.k', 'chartdraw.k', 'controller.k', 'timeline.k', 'scene.k', 'fx.k',
      'accumulate.k', 'sender.k', 'receiver.k', 'spinner.k'];
    for (const f of sys) {
      try { files['/sys/' + f] = langFile(f); } catch (e) { console.error('缺少程序文件 ' + f + '：' + e.message); }
    }
    try {
      const src = files['/sys/compiler.k'];
      files['/sys/compiler.src'] = src;
      const c = KC.compile(src);
      if (c.ok) files['/sys/compiler.kc'] = c.text;
      else throw new Error('编译器自举失败: ' + c.err);
    } catch (e) { files['/sys/compiler.kc'] = ''; console.error(e); }
    for (const f of ['accumulate.k', 'sender.k', 'receiver.k', 'spinner.k']) {
      if (files['/sys/' + f]) files['/Programs/' + f] = files['/sys/' + f];
    }
    files['/Demo/sample.sheet'] = SAMPLE_SHEET;
    try { files['/Demo/helicopter-24.scene'] = assetFile('assets/scene/helicopter-24.scene'); } catch (e) { }
    try { files['/Demo/场景说明.txt'] = assetFile('assets/scene/README.txt'); } catch (e) { }
    try { files['/Documents/操作说明.md'] = assetFile('docs/操作说明.md'); } catch (e) { }
    files['/Documents/欢迎.txt'] = '这是嵌套图形操作系统的根系统文档目录。\n可以从文件管理器把文件拖到子系统窗口里。\n';
    files['/Desktop/示例工作簿.sheet'] = SAMPLE_SHEET;
    files['/Config/settings.json'] = JSON.stringify({ name: 'outer', wallpaper: 'dawn', accent: '#7a3ff2', scale: 1, dnd: false });
    return files;
  }

  const DIRS = ['/Desktop', '/Documents', '/Downloads', '/Demo', '/Programs', '/sys', '/sys/cache', '/Systems', '/Snapshots', '/RecycleBin', '/Config'];

  root.Seed = {
    build: buildSeed,
    DIRS: DIRS,
    SAMPLE_SHEET: SAMPLE_SHEET,
    apply(kernel) {
      const files = buildSeed();
      for (const d of DIRS) kernel.mkdir(d);
      for (const p of Object.keys(files)) kernel.write(p, files[p]);
      return files;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
