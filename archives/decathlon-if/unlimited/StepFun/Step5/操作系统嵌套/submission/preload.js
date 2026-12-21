const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopHost', {
  version: '1.0.0',
  platform: 'win32',
  saveFile(filename, content) {
    return ipcRenderer.invoke('nested-os:save-file', filename, content);
  },
  openFile() {
    return ipcRenderer.invoke('nested-os:open-file');
  }
});
