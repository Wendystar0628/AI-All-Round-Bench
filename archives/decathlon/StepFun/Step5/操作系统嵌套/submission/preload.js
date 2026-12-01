const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('desktopHost', {
  version: '1.0.0',
  platform: 'win32',
  saveFile(filename, content) {
    const { dialog } = require('electron');
    const fs = require('node:fs');
    return new Promise((resolve) => {
      dialog.showSaveDialog({ defaultPath: filename }).then((result) => {
        if (result.canceled || !result.filePath) return resolve(false);
        fs.writeFileSync(result.filePath, content, 'utf8');
        resolve(true);
      });
    });
  },
  openFile() {
    const { dialog } = require('electron');
    const fs = require('node:fs');
    return new Promise((resolve) => {
      dialog.showOpenDialog({ properties: ['openFile'] }).then((result) => {
        if (result.canceled || !result.filePaths[0]) return resolve(null);
        resolve({ name: result.filePaths[0].split(/[\\/]/).pop(), content: fs.readFileSync(result.filePaths[0], 'utf8') });
      });
    });
  }
});
