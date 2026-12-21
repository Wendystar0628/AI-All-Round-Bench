'use strict';
// 启动入口：装配 OS、显示设备、根桌面与各应用，提供 window.bench 自动化接口。
const { ipcRenderer } = require('electron');
const fs = require('fs');
const path = require('path');
const { OS } = require('./os.js');
const { Device } = require('./device.js');
const { RootDesktop } = require('./desktop.js');
const { FilesApp } = require('./apps/files.js');
const { SpreadsheetApp } = require('./apps/spreadsheet.js');
const { WidgetsApp } = require('./apps/widgets.js');
const { EditorApp } = require('./apps/editor.js');
const { BrowserApp } = require('./apps/browser.js');
const { TasksApp } = require('./apps/tasks.js');
const { SettingsApp } = require('./apps/settings.js');
const { SystemsApp } = require('./apps/systems.js');
const { HelpApp } = require('./apps/help.js');

async function boot() {
  const args = await ipcRenderer.invoke('get-args');
  const hostBridge = {
    saveFile: o => ipcRenderer.invoke('save-file-dialog', o),
    openFile: o => ipcRenderer.invoke('open-file-dialog', o)
  };
  let settings = null;
  try { settings = JSON.parse(fs.readFileSync(path.join(args.dataDir, 'settings.json'), 'utf8')); } catch (e) { }

  const device = new Device(null);
  const os = new OS({ dataDir: args.dataDir, device, hostBridge, settings: settings || undefined, freshFS: false });
  device.os = os;
  os.clipboardHistory = [];

  const desktop = new RootDesktop(os);
  os.desktop = desktop;

  os.apps = {
    files: new FilesApp(os),
    spreadsheet: new SpreadsheetApp(os),
    widgets: new WidgetsApp(os),
    editor: new EditorApp(os),
    browser: new BrowserApp(os),
    tasks: new TasksApp(os),
    settings: new SettingsApp(os),
    systems: new SystemsApp(os),
    help: new HelpApp(os)
  };

  // 桌面右键“新建子系统”等入口已在 desktop 内绑定到 os.apps.systems
  os.start();

  const readyPromise = new Promise(resolve => {
    let n = 0;
    const check = () => {
      n++;
      if (document.getElementById('root-taskbar') && document.getElementById('root-taskbar').children.length && n > 2) resolve(true);
      else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });

  window.bench = {
    version: 1,
    ready: () => readyPromise,
    reset: async () => {
      os.reset();
      await new Promise(r => setTimeout(r, 120));
      return true;
    },
    inspect: () => os.inspect(),
    // 便于自动化定位的辅助
    os: os
  };
  window.nestedOS = os;

  await readyPromise;
  console.log('NestedOS booted', args.dataDir);
}

boot().catch(e => {
  console.error('boot failed', e);
  document.body.innerHTML = '<pre style="color:#ff8a94;padding:20px;">启动失败: ' + (e.stack || e) + '</pre>';
});
