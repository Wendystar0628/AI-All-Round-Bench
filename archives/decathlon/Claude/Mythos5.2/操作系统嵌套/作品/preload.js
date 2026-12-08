const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('nosHost', {
  info: () => ipcRenderer.invoke('nos:info'),
  readData: (n) => ipcRenderer.invoke('nos:readData', n),
  writeData: (n, t) => ipcRenderer.invoke('nos:writeData', n, t),
  deleteData: (n) => ipcRenderer.invoke('nos:deleteData', n),
  image: () => ipcRenderer.invoke('nos:image'),
  saveAs: (s, d) => ipcRenderer.invoke('nos:saveAs', s, d),
  openFile: () => ipcRenderer.invoke('nos:openFile'),
  onNewTab: (cb) => ipcRenderer.on('webview-newtab', (e, p) => cb(p)),
  quit: () => ipcRenderer.invoke('nos:quit')
});
