const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('host', {
  boot: () => ipcRenderer.invoke('boot'), reset: () => ipcRenderer.invoke('reset'), files: l => ipcRenderer.send('files', l),
  exportInfo: () => ipcRenderer.invoke('export-info'), exportFile: (file, data) => ipcRenderer.invoke('export', { file, data }), importFile: f => ipcRenderer.invoke('import', f), pick: o => ipcRenderer.invoke('pick', o),
  onNewTab: f => ipcRenderer.on('new-tab', (_e, x) => f(x)), onHotkey: f => ipcRenderer.on('hotkey', (_e, x) => f(x))
});
