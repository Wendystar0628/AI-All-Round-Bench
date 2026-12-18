// Nested OS - Electron main process
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// Prevent Windows occlusion / background throttling from stopping the work.
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('mute-audio');

function argValue(name, def) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--' + name) return argv[i + 1];
    if (argv[i].startsWith('--' + name + '=')) return argv[i].slice(name.length + 3);
  }
  return def;
}

const DATA_DIR = argValue('data-dir', path.join(os.tmpdir(), 'nested-os-default'));
const WIDTH = parseInt(argValue('width', '1280'), 10);
const HEIGHT = parseInt(argValue('height', '800'), 10);
let win = null;

function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }
ensureDir(DATA_DIR);

function dataPath(name) { return path.join(DATA_DIR, name); }

function createWindow() {
  win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    title: 'Nested OS',
    backgroundColor: '#10131c',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true,
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
      sandbox: false
    }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.on('closed', () => { win = null; });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => { app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

// ---- IPC: data-dir persistence ----
ipcMain.handle('data:read', (e, name) => {
  try {
    const p = dataPath(name);
    if (!fs.existsSync(p)) return null;
    return fs.readFileSync(p, 'utf8');
  } catch (err) { return { __error: String(err) }; }
});
ipcMain.handle('data:write', (e, name, content) => {
  try {
    ensureDir(path.dirname(dataPath(name)));
    const tmp = dataPath(name) + '.tmp';
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, dataPath(name));
    return true;
  } catch (err) { return { __error: String(err) }; }
});
ipcMain.handle('data:list', (e, sub) => {
  try {
    const dir = path.join(DATA_DIR, sub || '');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir);
  } catch (err) { return { __error: String(err) }; }
});
ipcMain.handle('data:delete', (e, name) => {
  try {
    const p = dataPath(name);
    if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
    return true;
  } catch (err) { return { __error: String(err) }; }
});
ipcMain.handle('data:dir', () => DATA_DIR);

// ---- IPC: native dialogs for export/import to local machine ----
ipcMain.handle('dialog:save', async (e, defaultName, content) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: defaultName });
  if (r.canceled || !r.filePath) return null;
  try { fs.writeFileSync(r.filePath, content, 'utf8'); return r.filePath; }
  catch (err) { return { __error: String(err) }; }
});
ipcMain.handle('dialog:open', async (e, filters) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: filters || [] });
  if (r.canceled || !r.filePaths.length) return null;
  try { return { path: r.filePaths[0], content: fs.readFileSync(r.filePaths[0], 'utf8') }; }
  catch (err) { return { __error: String(err) }; }
});

// ---- IPC: 项目资源（只读，来自项目 src 目录）----
const RES_ROOT = path.join(__dirname, 'src');
ipcMain.handle('res:read', (e, relPath) => {
  try {
    const p = path.join(RES_ROOT, String(relPath).replace(/^[/\\]+/, ''));
    if (!p.startsWith(RES_ROOT)) return { __error: 'invalid path' };
    if (!fs.existsSync(p)) return null;
    return fs.readFileSync(p, 'utf8');
  } catch (err) { return { __error: String(err) }; }
});
ipcMain.handle('res:list', (e, relDir) => {
  try {
    const p = path.join(RES_ROOT, String(relDir || '').replace(/^[/\\]+/, ''));
    if (!p.startsWith(RES_ROOT)) return { __error: 'invalid path' };
    if (!fs.existsSync(p)) return [];
    return fs.readdirSync(p, { withFileTypes: true }).map(d => ({ name: d.name, dir: d.isDirectory() }));
  } catch (err) { return { __error: String(err) }; }
});
