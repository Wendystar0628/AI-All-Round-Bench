const { app, BrowserWindow, ipcMain, dialog, session } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');

// ---------------------------------------------------------------------------
// Nested OS — Electron host
// The host only supplies the Chromium window, the local web server, real
// browser views and user-selected file dialogs.  Everything the user sees is
// rendered by the root system inside the renderer; nested systems are
// interpreted by their own kernel programs in the root renderer.
// ---------------------------------------------------------------------------

app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('autoplay-policy', 'document-user-activation-required');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('force-color-profile', 'srgb');

function readArg(name, fallback) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === `--${name}` && i + 1 < argv.length) return argv[i + 1];
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3);
  }
  return fallback;
}

const projectRoot = __dirname;
const rawDataDir = readArg('data-dir', '');
const dataDir = rawDataDir
  ? path.resolve(rawDataDir)
  : path.join(app.getPath('userData'), 'nested-os-data');
fs.mkdirSync(dataDir, { recursive: true });
const profileDir = path.join(dataDir, 'chromium-profile');
fs.mkdirSync(profileDir, { recursive: true });
app.setPath('userData', profileDir);

const requestedWidth = Math.max(1000, parseInt(readArg('width', '1500'), 10) || 1500);
const requestedHeight = Math.max(640, parseInt(readArg('height', '940'), 10) || 940);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

let mainWindow = null;
let uiServer = null;

function startUiServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const u = new URL(req.url, 'http://127.0.0.1');
        let rel = decodeURIComponent(u.pathname);
        if (rel === '/') rel = '/index.html';
        const abs = path.resolve(projectRoot, '.' + rel);
        const rootWithSep = projectRoot.endsWith(path.sep) ? projectRoot : projectRoot + path.sep;
        if (abs !== projectRoot && !abs.startsWith(rootWithSep)) {
          res.writeHead(403); res.end('forbidden'); return;
        }
        fs.stat(abs, (err, stat) => {
          if (err || !stat.isFile()) { res.writeHead(404); res.end('not found'); return; }
          const ext = path.extname(abs).toLowerCase();
          const headers = {
            'Content-Type': MIME[ext] || 'application/octet-stream',
            'Cache-Control': 'no-store',
            'Content-Length': stat.size,
            'Access-Control-Allow-Origin': '*',
          };
          res.writeHead(200, headers);
          if (req.method === 'HEAD') { res.end(); return; }
          fs.createReadStream(abs).pipe(res);
        });
      } catch (e) {
        res.writeHead(500); res.end('server error');
      }
    });
    const tryListen = (port, next) => {
      server.once('error', (err) => next(err));
      server.listen(port, '127.0.0.1', () => {
        server.removeAllListeners('error');
        resolve(server);
      });
    };
    tryListen(18105, () => {
      tryListen(0, () => reject(new Error('unable to start local UI server')));
    });
  });
}

function browserPartition() {
  const ses = session.fromPartition('persist:nested-browser');
  // Present as a normal Chromium desktop browser to real websites.  No preload,
  // no Node integration and no host objects are exposed to web content.
  ses.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36');
  ses.setPermissionRequestHandler((wc, permission, callback) => {
    if (['fullscreen', 'clipboard-read', 'clipboard-sanitized-write'].includes(permission)) callback(true);
    else callback(false);
  });
  return ses;
}

async function createWindow() {
  browserPartition();
  mainWindow = new BrowserWindow({
    width: requestedWidth,
    height: requestedHeight,
    useContentSize: true,
    minWidth: 1000,
    minHeight: 640,
    show: false,
    title: 'Nested OS',
    backgroundColor: '#090b16',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(projectRoot, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      backgroundThrottling: false,
      spellcheck: false,
      sandbox: false,
    },
  });
  mainWindow.setMenu(null);
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Lock down every <webview> guest: muted, sandboxed, no popup windows.
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.backgroundThrottling = false;
  });
  mainWindow.webContents.on('did-attach-webview', (event, guest) => {
    guest.setAudioMuted(true);
    guest.setWindowOpenHandler(({ url }) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('browser:new-tab', { url });
      }
      return { action: 'deny' };
    });
    guest.on('before-input-event', (ev, input) => {
      // F12 must never open a developer tools window outside the artwork.
      if (input.key === 'F12') ev.preventDefault();
    });
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('before-input-event', (ev, input) => {
    if (input.key === 'F12') ev.preventDefault();
  });

  const port = uiServer.address().port;
  await mainWindow.loadURL(`http://127.0.0.1:${port}/index.html`);
  mainWindow.on('closed', () => { mainWindow = null; });
}

ipcMain.handle('app:get-info', () => ({
  dataDir,
  projectRoot,
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  platform: process.platform,
  width: requestedWidth,
  height: requestedHeight,
  uiPort: uiServer ? uiServer.address().port : 18105,
}));

ipcMain.handle('state:load', async () => {
  try {
    const p = path.join(dataDir, 'state.json');
    if (!fs.existsSync(p)) return null;
    return fs.readFileSync(p, 'utf8');
  } catch (e) { return null; }
});

ipcMain.handle('state:save', async (event, text) => {
  try {
    const p = path.join(dataDir, 'state.json');
    const tmp = p + '.tmp';
    fs.writeFileSync(tmp, String(text), 'utf8');
    fs.renameSync(tmp, p);
    return { ok: true };
  } catch (e) { return { ok: false, error: String(e) }; }
});

ipcMain.handle('state:reset', async () => {
  try {
    const p = path.join(dataDir, 'state.json');
    if (fs.existsSync(p)) fs.unlinkSync(p);
    return { ok: true };
  } catch (e) { return { ok: false, error: String(e) }; }
});

ipcMain.handle('dialog:save-file', async (event, opts = {}) => {
  if (!mainWindow) return { ok: false, canceled: true };
  const result = await dialog.showSaveDialog(mainWindow, {
    title: opts.title || '保存到本机',
    defaultPath: opts.defaultPath || 'nested-os-file.txt',
    filters: opts.filters || [{ name: '所有文件', extensions: ['*'] }],
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  try {
    fs.writeFileSync(result.filePath, opts.data ?? '', opts.encoding === 'base64' ? 'base64' : 'utf8');
    return { ok: true, filePath: result.filePath };
  } catch (e) { return { ok: false, error: String(e) }; }
});

ipcMain.handle('dialog:open-file', async (event, opts = {}) => {
  if (!mainWindow) return { ok: false, canceled: true };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: opts.title || '从本机导入',
    properties: ['openFile'],
    filters: opts.filters || [{ name: '所有文件', extensions: ['*'] }],
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  try {
    const p = result.filePaths[0];
    const stat = fs.statSync(p);
    if (stat.size > 32 * 1024 * 1024) return { ok: false, error: '文件过大（上限 32 MB）' };
    return { ok: true, filePath: p, name: path.basename(p), data: fs.readFileSync(p, 'utf8') };
  } catch (e) { return { ok: false, error: String(e) }; }
});

ipcMain.handle('browser:stats', () => {
  try {
    return app.getAppMetrics().map((m) => ({
      pid: m.pid,
      type: m.type,
      memoryKB: Math.round((m.memory?.workingSetSize || 0)),
      cpu: m.cpu?.percentCPUUsage || 0,
    }));
  } catch (e) { return []; }
});

app.whenReady().then(async () => {
  try {
    uiServer = await startUiServer();
    await createWindow();
  } catch (e) {
    console.error('[NestedOS] startup failed', e);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
