const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

function argValue(name, fallback) {
  const prefix = `--${name}=`;
  const direct = process.argv.find((item) => item.startsWith(prefix));
  if (direct) return direct.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const dataDir = path.resolve(argValue('data-dir', app.getPath('userData')));
app.setPath('userData', dataDir);
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('mute-audio');

ipcMain.handle('nested-os:save-file', async (event, filename, content) => {
  const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), { defaultPath: filename });
  if (result.canceled || !result.filePath) return false;
  await fs.writeFile(result.filePath, String(content), 'utf8');
  return true;
});
ipcMain.handle('nested-os:open-file', async (event) => {
  const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { properties: ['openFile'] });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0];
  return { name: path.basename(filePath), content: await fs.readFile(filePath, 'utf8') };
});

let mainWindow;
function createWindow() {
  const width = Math.max(960, Number(argValue('width', 1440)) || 1440);
  const height = Math.max(640, Number(argValue('height', 900)) || 900);
  mainWindow = new BrowserWindow({
    width,
    height,
    useContentSize: true,
    minWidth: 960,
    minHeight: 640,
    title: 'Nested OS · 操作系统嵌套',
    backgroundColor: '#07111f',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      backgroundThrottling: false
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
