/* Electron 主进程：窗口、数据目录与本地 IPC。
 * 启动参数：--data-dir <目录> --width <宽> --height <高> --remote-debugging-port=<端口>
 */
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// 被其他窗口完全盖住时仍然继续运行与绘制
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

function argOf(name, def) {
  const a = process.argv;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--' + name && i + 1 < a.length) return a[i + 1];
    if (a[i].startsWith('--' + name + '=')) return a[i].slice(name.length + 3);
  }
  return def;
}

const DATA_DIR = path.resolve(argOf('data-dir', path.join(__dirname, 'data')));
const WIDTH = parseInt(argOf('width', '1600'), 10) || 1600;
const HEIGHT = parseInt(argOf('height', '960'), 10) || 960;

let win = null;

function ensureDir() {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { }
}

function createWindow() {
  win = new BrowserWindow({
    width: WIDTH, height: HEIGHT,
    title: 'Nested OS',
    backgroundColor: '#120e1c',
    show: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webviewTag: true,
      backgroundThrottling: false,
      spellcheck: false,
      sandbox: false
    }
  });
  win.setContentSize(WIDTH, HEIGHT);
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('closed', () => { win = null; });
  win.webContents.on('did-finish-load', () => {
    try { win.webContents.setZoomFactor(1); } catch (e) { }
  });
}

app.on('ready', () => {
  ensureDir();
  createWindow();
});

app.on('window-all-closed', () => { app.quit(); });

// ---------------------------------------------------------------- 数据目录
ipcMain.handle('data-load', () => {
  ensureDir();
  const out = {};
  try {
    for (const f of fs.readdirSync(DATA_DIR)) {
      if (!f.endsWith('.json')) continue;
      try { out[f.slice(0, -5)] = fs.readFileSync(path.join(DATA_DIR, f), 'utf8'); } catch (e) { }
    }
  } catch (e) { }
  return { dir: DATA_DIR, files: out };
});

ipcMain.handle('data-save', (ev, key, text) => {
  ensureDir();
  const safe = String(key).replace(/[^A-Za-z0-9_.\-@]/g, '_');
  try {
    if (text === null) { fs.unlinkSync(path.join(DATA_DIR, safe + '.json')); return true; }
    fs.writeFileSync(path.join(DATA_DIR, safe + '.json'), text);
    return true;
  } catch (e) { return false; }
});

ipcMain.handle('data-clear', () => {
  ensureDir();
  try { for (const f of fs.readdirSync(DATA_DIR)) { if (f.endsWith('.json')) fs.unlinkSync(path.join(DATA_DIR, f)); } } catch (e) { }
  return true;
});

ipcMain.handle('data-dir', () => DATA_DIR);

// ---------------------------------------------------------------- 本机文件导入导出
ipcMain.handle('pick-open', async (ev, opts) => {
  const r = await dialog.showOpenDialog(win, {
    title: (opts && opts.title) || '导入文件',
    properties: ['openFile'],
    filters: (opts && opts.filters) || [{ name: '所有文件', extensions: ['*'] }]
  });
  if (r.canceled || !r.filePaths.length) return null;
  try { return { path: r.filePaths[0], name: path.basename(r.filePaths[0]), text: fs.readFileSync(r.filePaths[0], 'utf8') }; }
  catch (e) { return { error: String(e.message || e) }; }
});

ipcMain.handle('pick-save', async (ev, opts) => {
  const r = await dialog.showSaveDialog(win, {
    title: (opts && opts.title) || '保存到本机',
    defaultPath: (opts && opts.name) || 'untitled.txt'
  });
  if (r.canceled || !r.filePath) return null;
  try { fs.writeFileSync(r.filePath, opts.text); return { path: r.filePath }; }
  catch (e) { return { error: String(e.message || e) }; }
});

ipcMain.handle('open-external', (ev, url) => { shell.openExternal(url); return true; });
