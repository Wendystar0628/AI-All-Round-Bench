// Nested OS 宿主进程（Electron main）
// 启动参数：--data-dir <目录> --width <px> --height <px> [--remote-debugging-port=<port>]
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

function argValue(name) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--' + name) return argv[i + 1];
    if (argv[i].startsWith('--' + name + '=')) return argv[i].slice(name.length + 3);
  }
  return null;
}

const dataDirArg = argValue('data-dir');
const dataDir = dataDirArg
  ? path.resolve(dataDirArg)
  : path.join(app.getPath('userData'), 'data');
fs.mkdirSync(dataDir, { recursive: true });

const width = parseInt(argValue('width') || '1600', 10);
const height = parseInt(argValue('height') || '900', 10);

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width, height,
    minWidth: 900, minHeight: 560,
    title: 'Nested OS',
    backgroundColor: '#10131c',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webviewTag: true,
      spellcheck: false
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'), {
    query: { 'data-dir': dataDir }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { app.quit(); });
