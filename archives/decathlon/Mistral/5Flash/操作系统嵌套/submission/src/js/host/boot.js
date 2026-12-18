/* Nested OS — 宿主引导：资源加载 / 根文件系统种子 / 编译服务 / 磁盘构建 / 拖放路由 / bench 接口 */
(function () {
'use strict';
const Host = window.Host;
const Nexus = window.Nexus;

// ---------- 资源读取（项目 src 目录，只读，带缓存）----------
Host.resRead = async function (relPath) {
  try {
    const text = await window.hostAPI.resRead(relPath);
    return (text && !text.__error) ? text : null;
  } catch (e) { return null; }
};

// ---------- 全局实例编号 ----------
Host.nextGlobalId = 1;

// ---------- 编译服务：运行 /System/compiler.nx 程序 ----------
Host.compileSource = function (text) {
  const compilerSrc = Host.FS.read('/System/compiler.nx');
  if (!compilerSrc) {
    try { return Nexus.parse(text); } catch (e) { return null; }
  }
  try {
    const cm = Nexus.createMachine(compilerSrc, Nexus.dict({}));
    const ctx = { remaining: 20000000 };
    let fed = false, result = null, steps = 0;
    while (!result && steps < 20000000) {
      const r = Nexus.runMachine(cm, ctx, 100000);
      steps += r.steps;
      if (r.status === 'syscall') {
        const nm = r.event.name;
        const args = r.event.args;
        if (nm === 'sys-recv') {
          Nexus.resumeFromTrap(cm, fed ? null : text);
          fed = true;
        } else if (nm === 'sys-parse') {
          try { Nexus.resumeFromTrap(cm, Nexus.parse(String(args[0]))); }
          catch (e) { Nexus.resumeFromTrap(cm, Nexus.dict({ error: String(e.message || e) })); }
        } else if (nm === 'sys-send') {
          result = args[1];
          Nexus.resumeFromTrap(cm, Nexus.dict({ ok: true }));
        } else if (nm === 'sys-read') {
          Nexus.resumeFromTrap(cm, Host.FS.read(String(args[0])));
        } else {
          Nexus.resumeFromTrap(cm, null);
        }
        continue;
      }
      if (r.status === 'done') { result = cm.result; break; }
      if (r.status === 'error') { console.warn('compiler error:', cm.error); return null; }
      if (r.steps === 0) break;
    }
    if (result && Nexus.dictGet(result, 'ok')) return Nexus.dictGet(result, 'forms');
    return null;
  } catch (e) {
    console.warn('compileSource exception:', e);
    return null;
  }
};

// ---------- 磁盘构建 ----------
function esc(s) { return String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n'); }

Host.buildInitialDisk = async function (id) {
  // 从项目资源构建子系统初始磁盘（s 表达式格式）
  const files = {};
  const dirs = ['/System', '/System/apps', '/Programs', '/Documents', '/Desktop', '/Demo', '/Records'];
  for (const d of dirs) files[d] = null;
  const put = async (resPath, fsPath) => {
    const text = await Host.resRead(resPath);
    if (text !== null) files[fsPath] = text;
  };
  await put('kernel/wm.nx', '/System/wm.nx');
  await put('kernel/compiler.nx', '/System/compiler.nx');
  await put('kernel/ui.nx', '/System/ui.nx');
  await put('kernel/flycast.nx', '/System/flycast.nx');
  // apps
  let apps = [];
  try {
    const list = await window.hostAPI.resList('kernel/apps');
    if (Array.isArray(list)) apps = list.filter(d => !d.dir).map(d => d.name);
  } catch (e) {}
  for (const name of apps) {
    await put('kernel/apps/' + name, '/System/apps/' + name);
  }
  // 预置程序
  let progs = [];
  try {
    const list = await window.hostAPI.resList('kernel/programs');
    if (Array.isArray(list)) progs = list.filter(d => !d.dir).map(d => d.name);
  } catch (e) {}
  for (const name of progs) {
    await put('kernel/programs/' + name, '/Programs/' + name);
  }
  // 场景资源副本
  await put('scenes/helicopter-24.scene', '/Demo/helicopter-24.scene');
  // 文档
  await put('docs/子系统指南.md', '/Documents/子系统指南.md');

  let out = '(disk (version 1)';
  for (const p of Object.keys(files)) {
    if (files[p] === null) out += ` (entry (path "${esc(p)}") (type "dir"))`;
    else out += ` (entry (path "${esc(p)}") (type "file") (content "${esc(files[p])}"))`;
  }
  out += ')';
  return out;
};

// ---------- 根文件系统种子 ----------
Host.sampleWorkbookJSON = function () {
  return JSON.stringify({
    format: 'nested-sheet', version: 1, name: 'sample.sheet',
    cells: {
      'A1': { v: '项目' }, 'B1': { v: '数量' }, 'C1': { v: '单价' }, 'D1': { v: '小计' },
      'A2': { v: '项目 A' }, 'B2': { v: 24 }, 'C2': { v: 6 }, 'D2': { v: '', f: 'B2*C2' },
      'A3': { v: '项目 B' }, 'B3': { v: 12 }, 'C3': { v: 8 }, 'D3': { v: '', f: 'B3*C3' },
      'A4': { v: '项目 C' }, 'B4': { v: 18 }, 'C4': { v: 4 }, 'D4': { v: '', f: 'B4*C4' }
    }
  }, null, 1);
};

Host.seedRootFS = async function () {
  const FS = Host.FS;
  FS.tree = { type: 'dir', children: {}, meta: { created: Date.now() } };
  const dirs = ['/Documents', '/Download', '/Desktop', '/Demo', '/System', '/Programs', '/Recycle'];
  for (const d of dirs) FS.ensureDir(d);
  // 示例工作簿
  FS.write('/Demo/sample.sheet', Host.sampleWorkbookJSON());
  // 场景源文件（用于跨层传递）
  const scene = await Host.resRead('scenes/helicopter-24.scene');
  if (scene) FS.write('/Demo/helicopter-24.scene', scene);
  // 编译器程序（根系统使用）
  const compiler = await Host.resRead('kernel/compiler.nx');
  if (compiler) FS.write('/System/compiler.nx', compiler);
  // 内核程序模板（创建子系统时复制）
  const kernel = await Host.resRead('kernel/kernel.nx');
  if (kernel) FS.write('/System/kernel-template.nx', kernel);
  // 预置程序
  let progs = [];
  try {
    const list = await window.hostAPI.resList('kernel/programs');
    if (Array.isArray(list)) progs = list.filter(d => !d.dir).map(d => d.name);
  } catch (e) {}
  for (const name of progs) {
    const text = await Host.resRead('kernel/programs/' + name);
    if (text) FS.write('/Programs/' + name, text);
  }
  // 文档
  const manual = await Host.resRead('docs/操作说明.md');
  FS.write('/Documents/操作说明.md', manual || '# 操作说明\n\n文档生成中。');
  const guide = await Host.resRead('docs/子系统指南.md');
  if (guide) FS.write('/Documents/子系统指南.md', guide);
  FS.write('/Documents/欢迎.txt', '欢迎使用 Nested OS！\n\n这是递归嵌套图形操作系统演示。\n在桌面空白处右键可以新建子系统。\n每个子系统由父系统文件系统中的内核程序驱动。\n');
  await FS.save();
};

// ---------- 拖放路由 ----------
Host._dropTargets = [];
Host.registerDropTarget = function (t) { Host._dropTargets.push(t); };
Host.unregisterDropTarget = function (el) {
  Host._dropTargets = Host._dropTargets.filter(t => t.el !== el);
};
Host._dragHighlight = null;

function findDropTarget(x, y) {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  for (const t of Host._dropTargets) {
    if (t.el === el || t.el.contains(el) || el.contains(t.el)) return t;
  }
  return null;
}

Host.onDragMove = function (e, dragData) {
  const t = findDropTarget(e.clientX, e.clientY);
  if (Host._dragHighlight && Host._dragHighlight !== (t && t.el)) {
    Host._dragHighlight.style.outline = '';
    Host._dragHighlight = null;
  }
  if (t) {
    if (Host._dragHighlight !== t.el) {
      t.el.style.outline = '2px dashed var(--accent)';
      Host._dragHighlight = t.el;
    }
    if (t.onHover) {
      const rect = t.el.getBoundingClientRect();
      t.onHover(e.clientX - rect.left, e.clientY - rect.top, dragData.paths, dragData.sourceSystem);
    }
  }
};

Host.onDragDrop = async function (e, dragData) {
  if (Host._dragHighlight) { Host._dragHighlight.style.outline = ''; Host._dragHighlight = null; }
  if (!dragData) return;
  const t = findDropTarget(e.clientX, e.clientY);
  if (t && t.onDrop) {
    const rect = t.el.getBoundingClientRect();
    await t.onDrop(dragData.paths, dragData.sourceSystem, e.clientX - rect.left, e.clientY - rect.top);
    return;
  }
  // dropped on desktop background → copy to /Desktop (only from outer)
  const deskEl = document.getElementById('desktop');
  if (deskEl && (e.target === deskEl || e.target.id === 'desktop-icons')) {
    if (dragData.sourceSystem === 'outer') {
      for (const p of dragData.paths) {
        if (p.type === 'dir') continue;
        const name = Host.FS.baseName(p.path);
        let dst = Host.FS.join('/Desktop', name);
        if (Host.FS.exists(dst)) dst = Host.FS.join('/Desktop', name + '.副本');
        Host.FS.copy(p.path, dst);
      }
    }
  }
};

// ---------- bench 接口 ----------
let bootResolve;
Host.bootPromise = new Promise((r) => { bootResolve = r; });

window.bench = {
  version: 1,
  ready() { return Host.bootPromise; },
  async reset() {
    // 关闭所有子系统与程序，恢复初态
    for (const c of [...Host.Carriers.carriers]) Host.Carriers.close(c.id);
    for (const p of [...Host.RootPrograms.processes]) Host.RootPrograms.kill(p.pid);
    for (const w of [...Host.WM.windows]) { w.onClose = null; Host.WM._removeWindow(w); }
    Host.Carriers.resetCounter();
    Host.nextGlobalId = 1;
    Host.Notifications.clear();
    Host.Clipboard.history = [];
    Host.Clipboard.current = null;
    Host.Settings.data = {
      systemName: 'Aurora OS', wallpaper: 'assets/wallpapers/dusk-lake.png',
      accent: '#4fc3f7', scale: 1, dnd: false,
      rootBudget: 260000, memQuota: 8000000, storageQuota: 50000000
    };
    Host.Settings.apply();
    await Host.Settings.save();
    await Host.seedRootFS();
    Host.Shell.refreshDesktopIcons();
    await Host.FS.save();
    return true;
  },
  async inspect() {
    const systems = [{ id: 'outer', parentId: null, name: Host.Settings.data.systemName, state: 'running' }];
    const windows = Host.WM.windows.map(w => ({
      id: w.id, systemId: w.systemId, appId: w.appId, title: w.title,
      state: w.minimized ? 'minimized' : (Host.WM.focusedId === w.id ? 'focused' : 'normal')
    }));
    const browsers = Host.Browser ? Host.Browser.listViews() : [];
    const players = [], charts = [], projections = [];
    // 根桌面上的投送窗口
    for (const w of Host.WM.windows) {
      if (w.appId === 'projection') {
        projections.push({
          windowId: w.id, systemId: 'outer',
          sourceSystemId: w.el.dataset.sourceSystemId || '',
          sourceWindowId: w.el.dataset.sourceWindowId || '',
          sourceAppId: w.el.dataset.sourceAppId || '',
          state: w.minimized ? 'minimized' : 'normal'
        });
      }
    }
    for (const c of Host.Carriers.carriers) {
      systems.push({ id: c.id, parentId: 'outer', name: c.id, state: c.state });
    }
    // 请求各承载进程的子树报告
    try {
      const reports = await Host.Carriers.inspectSubtree();
      for (const r of reports) {
        if (!r) continue;
        const rep = r.report || r;
        if (rep.systems) for (const s of rep.systems) systems.push(s);
        if (rep.windows) for (const w of rep.windows) windows.push(w);
        if (rep.players) for (const p of rep.players) players.push(p);
        if (rep.charts) for (const c of rep.charts) charts.push(c);
        if (rep.projections) for (const p of rep.projections) projections.push(p);
      }
    } catch (e) {}
    return { systems, windows, browsers, players, charts, projections };
  }
};

// ---------- 启动 ----------
Host.boot = async function () {
  const FS = Host.FS;
  // 1. 加载或种子根文件系统
  const loaded = await FS.load();
  if (!loaded) await Host.seedRootFS();
  // 2. 加载设置
  await Host.Settings.load();
  // 状态持久化（实例编号）
  try {
    const st = await window.hostAPI.dataRead('state.json');
    if (st && !st.__error) {
      const s = JSON.parse(st);
      if (s.nextGlobalId) Host.nextGlobalId = s.nextGlobalId;
    }
  } catch (e) {}
  // 3. 初始化界面
  Host.WM.init(document.getElementById('desktop'));
  Host.Notifications.init();
  Host.Clipboard.init();
  Host.Shell.init();
  Host.Widgets.init();
  // 4. 启动调度器
  Host.Scheduler.start();
  // 5. 就绪
  bootResolve(true);
  // 定期持久化实例编号
  setInterval(() => {
    window.hostAPI.dataWrite('state.json', JSON.stringify({ nextGlobalId: Host.nextGlobalId }));
  }, 5000);
};

})();
