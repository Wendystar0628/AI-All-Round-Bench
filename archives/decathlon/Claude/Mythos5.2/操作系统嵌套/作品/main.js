// Electron 主进程：创建主窗口、解析启动参数、托管数据目录与文件对话框。
const { app, BrowserWindow, ipcMain, dialog, session, shell, Menu } = require('electron');
const fs = require('fs'), path = require('path');

// ---- 启动参数：--data-dir --width --height（--remote-debugging-port 由 Chromium 自己处理）
function argOf(name, def) {
  const pre = '--' + name + '=';
  for (let i = 0; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === '--' + name && i + 1 < process.argv.length) return process.argv[i + 1];
    if (a.startsWith(pre)) return a.substring(pre.length);
  }
  return def;
}
const dataDir = path.resolve(argOf('data-dir', path.join(app.getPath('appData'), 'nested-os-data')));
const wantW = parseInt(argOf('width', '1600'), 10), wantH = parseInt(argOf('height', '900'), 10);
fs.mkdirSync(dataDir, { recursive: true });
app.setPath('userData', path.join(dataDir, 'electron'));
// 被其他窗口完全盖住时，Chromium 会把窗口当作隐藏：关掉遮挡检测与后台节流，保证作品持续运行
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let win = null;
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';

function createWindow() {
  win = new BrowserWindow({
    width: wantW, height: wantH, useContentSize: true, show: false, title: 'Nested OS', backgroundColor: '#0b1020', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, webviewTag: true, backgroundThrottling: false, spellcheck: false }
  });
  Menu.setApplicationMenu(null);
  win.setContentSize(wantW, wantH);
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.once('ready-to-show', () => { win.center(); win.show(); });
  win.on('page-title-updated', (e) => e.preventDefault());
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) e.preventDefault(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

app.whenReady().then(() => {
  const ses = session.fromPartition('persist:nosbrowser');
  ses.setUserAgent(CHROME_UA);
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(false));
  createWindow();
});
app.on('window-all-closed', () => app.quit());

// 网页视图里打开的新页面：交给浏览器应用在内部新建标签，不弹到作品外
app.on('web-contents-created', (e, wc) => {
  if (wc.getType() === 'webview') {
    wc.setWindowOpenHandler(({ url }) => { if (win && !win.isDestroyed()) win.webContents.send('webview-newtab', { id: wc.id, url }); return { action: 'deny' }; });
    wc.on('will-attach-webview', () => {});
    wc.on('did-start-navigation', () => {});
  }
});
app.on('web-contents-created', (e, wc) => {
  wc.on('will-attach-webview', (ev, webPreferences) => { delete webPreferences.preload; webPreferences.nodeIntegration = false; webPreferences.contextIsolation = true; webPreferences.sandbox = true; });
});

// ---- IPC：数据目录文件 / 镜像 / 对话框
function safe(name) { return path.join(dataDir, path.basename(name)); }
ipcMain.handle('nos:info', () => ({ dataDir, width: wantW, height: wantH }));
ipcMain.handle('nos:readData', (e, name) => { try { return fs.readFileSync(safe(name), 'utf8'); } catch (x) { return null; } });
ipcMain.handle('nos:writeData', (e, name, text) => { try { fs.writeFileSync(safe(name), text); return true; } catch (x) { return false; } });
ipcMain.handle('nos:deleteData', (e, name) => { try { fs.unlinkSync(safe(name)); return true; } catch (x) { return false; } });
ipcMain.handle('nos:image', () => { const { readImage } = require('./tools/imageio.js'); return readImage(path.join(__dirname, 'nos')); });
ipcMain.handle('nos:saveAs', async (e, suggested, data) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: suggested, title: '保存到本机' });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  try { fs.writeFileSync(r.filePath, data); return { ok: true, path: r.filePath }; } catch (x) { return { ok: false, err: String(x) }; }
});
ipcMain.handle('nos:openFile', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], title: '从本机导入' });
  if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
  try { return { ok: true, name: path.basename(r.filePaths[0]), data: fs.readFileSync(r.filePaths[0], 'utf8') }; } catch (x) { return { ok: false, err: String(x) }; }
});
ipcMain.handle('nos:quit', () => app.quit());
