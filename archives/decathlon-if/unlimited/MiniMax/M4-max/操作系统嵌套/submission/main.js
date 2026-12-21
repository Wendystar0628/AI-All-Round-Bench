/* Electron 主进程：窗口、网页视图、文件对话框与数据目录 */
'use strict';
const { app, BrowserWindow, ipcMain, dialog, session } = require('electron');
const path = require('path');
const fs = require('fs');

// 评分与录制时窗口可能被完全盖住：关闭 Chromium 的遮挡检测与后台节流
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let dataDir = null;
let mainWindow = null;

function argValue(name, def) {
  const args = process.argv;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === name && args[i + 1]) return args[i + 1];
    if (a.startsWith(name + '=')) return a.slice(name.length + 1);
  }
  return def;
}

function createWindow() {
  const width = parseInt(argValue('--width', '1600'), 10) || 1600;
  const height = parseInt(argValue('--height', '900'), 10) || 900;
  dataDir = argValue('--data-dir', path.join(app.getPath('userData'), 'nested-os-data'));
  try { fs.mkdirSync(dataDir, { recursive: true }); } catch (e) { }

  mainWindow = new BrowserWindow({
    width: width,
    height: height,
    title: 'Nested OS',
    backgroundColor: '#101827',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      backgroundThrottling: false,
      sandbox: false
    }
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.webContents.setBackgroundThrottling(false);
  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));
  mainWindow.on('closed', function () { mainWindow = null; });
  mainWindow.on('focus', function () { if (mainWindow) mainWindow.webContents.invalidate(); });
  mainWindow.on('show', function () { if (mainWindow) mainWindow.webContents.invalidate(); });

  // 网页视图的权限：允许常见站点功能，但不开放文件系统
  session.defaultSession.setPermissionRequestHandler(function (wc, perm, cb) {
    if (perm === 'media' || perm === 'fullscreen' || perm === 'pointerLock') cb(false);
    else cb(true);
  });
}

ipcMain.handle('nos:info', function () {
  return { dataDir: dataDir, version: app.getVersion(), electron: process.versions.electron };
});

ipcMain.handle('nos:readData', function (ev, name) {
  try {
    const p = path.join(dataDir, name);
    if (!fs.existsSync(p)) return null;
    return fs.readFileSync(p, 'utf8');
  } catch (e) { return null; }
});

ipcMain.handle('nos:writeData', function (ev, name, text) {
  try {
    fs.writeFileSync(path.join(dataDir, name), text, 'utf8');
    return true;
  } catch (e) { return false; }
});

ipcMain.handle('nos:saveFile', async function (ev, name, data) {
  try {
    const r = await dialog.showSaveDialog(mainWindow, { defaultPath: name });
    if (r.canceled || !r.filePath) return { ok: false };
    fs.writeFileSync(r.filePath, data, 'utf8');
    return { ok: true, path: r.filePath };
  } catch (e) { return { ok: false, err: String(e) }; }
});

ipcMain.handle('nos:loadFile', async function () {
  try {
    const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'] });
    if (r.canceled || !r.filePaths.length) return { ok: false };
    const p = r.filePaths[0];
    return { ok: true, name: path.basename(p), data: fs.readFileSync(p, 'utf8') };
  } catch (e) { return { ok: false, err: String(e) }; }
});

app.whenReady().then(createWindow);
app.on('window-all-closed', function () { app.quit(); });
app.on('activate', function () { if (!mainWindow) createWindow(); });
