// Electron 主进程：启动参数、数据目录、app:// 协议、浏览器网页视图的安全策略、本机文件导入导出。
import { app, BrowserWindow, protocol, net, ipcMain, dialog, session, Menu } from 'electron';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function argValue(name) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === name && i + 1 < argv.length) return argv[i + 1];
    if (argv[i].startsWith(name + '=')) return argv[i].slice(name.length + 1);
  }
  return null;
}

const dataDir = path.resolve(argValue('--data-dir') || path.join(app.getPath('appData'), 'nested-os-data'));
const width = Math.max(800, parseInt(argValue('--width') || '1600', 10) || 1600);
const height = Math.max(520, parseInt(argValue('--height') || '900', 10) || 900);
const exportDir = argValue('--export-dir');
fs.mkdirSync(dataDir, { recursive: true });
app.setPath('userData', path.join(dataDir, 'chromium'));
app.setName('Nested OS');

// 主窗口被完全盖住时也要继续运行和绘制
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

let mainWindow = null;

function safePath(rel) {
  const p = path.normalize(path.join(ROOT, rel));
  if (p !== ROOT && !p.startsWith(ROOT + path.sep)) return null;
  return p;
}

function storeFile(name) {
  if (!/^[\w.-]+$/.test(name)) throw new Error('无效的存储名');
  return path.join(dataDir, name);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width, height,
    useContentSize: true,
    enableLargerThanScreen: true,
    title: 'Nested OS',
    backgroundColor: '#101526',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(ROOT, 'src', 'main', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      backgroundThrottling: false,
    },
  });
  mainWindow.setContentSize(width, height);
  mainWindow.on('page-title-updated', (e) => e.preventDefault());
  mainWindow.loadURL('app://nos/src/renderer/index.html');
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() === 'webview') {
    // 网页打开的新页面在浏览器内部开新标签，不弹出到作品外
    contents.setWindowOpenHandler(({ url }) => {
      if (mainWindow && /^https?:/i.test(url)) mainWindow.webContents.send('browser-open', { url, from: contents.id });
      return { action: 'deny' };
    });
    contents.on('will-navigate', (ev, url) => {
      if (!/^(https?|data|about):/i.test(url)) ev.preventDefault();
    });
    return;
  }
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (ev, url) => { if (!url.startsWith('app://')) ev.preventDefault(); });
  contents.on('will-attach-webview', (ev, prefs, params) => {
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
    params.partition = 'persist:browser';
  });
});

app.whenReady().then(() => {
  console.log('[nested-os] 主进程 PID ' + process.pid);
  Menu.setApplicationMenu(null);
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    const file = safePath(decodeURIComponent(u.pathname).replace(/^\/+/, ''));
    if (!file) return new Response('forbidden', { status: 403 });
    if (!fs.existsSync(file)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  const browserSession = session.fromPartition('persist:browser');
  const ua = browserSession.getUserAgent().replace(/\s(Electron|nested-os|Nested OS)\/\S+/gi, '').replace(/\sNested\sOS\/\S+/i, '');
  browserSession.setUserAgent(ua);
  browserSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  browserSession.on('will-download', (ev) => ev.preventDefault());

  ipcMain.handle('store-read', (_e, name) => {
    try { return fs.readFileSync(storeFile(name), 'utf8'); } catch { return null; }
  });
  ipcMain.handle('store-write', (_e, name, text) => {
    const file = storeFile(name);
    fs.writeFileSync(file + '.tmp', text, 'utf8');
    fs.renameSync(file + '.tmp', file);
    return true;
  });
  ipcMain.handle('export-file', async (_e, name, content) => {
    let target = null;
    if (exportDir) {
      fs.mkdirSync(exportDir, { recursive: true });
      target = path.join(exportDir, path.basename(name));
    } else {
      const r = await dialog.showSaveDialog(mainWindow, { title: '保存到本机', defaultPath: path.basename(name) });
      if (r.canceled || !r.filePath) return null;
      target = r.filePath;
    }
    fs.writeFileSync(target, content, 'utf8');
    return target;
  });
  ipcMain.handle('import-file', async () => {
    let files = [];
    if (exportDir) {
      try { files = fs.readdirSync(exportDir).map((f) => path.join(exportDir, f)); } catch { files = []; }
    } else {
      const r = await dialog.showOpenDialog(mainWindow, { title: '从本机导入', properties: ['openFile', 'multiSelections'] });
      if (r.canceled) return [];
      files = r.filePaths;
    }
    return files.map((f) => ({ name: path.basename(f), content: fs.readFileSync(f, 'utf8') }));
  });
  createWindow();
});

app.on('window-all-closed', () => app.quit());
