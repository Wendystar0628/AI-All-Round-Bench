const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('host', {
  storeRead: (name) => ipcRenderer.invoke('store-read', name),
  storeWrite: (name, text) => ipcRenderer.invoke('store-write', name, text),
  exportFile: (name, content) => ipcRenderer.invoke('export-file', name, content),
  importFiles: () => ipcRenderer.invoke('import-file'),
  setZoom: (f) => webFrame.setZoomFactor(f),
  getZoom: () => webFrame.getZoomFactor(),
  onBrowserOpen: (fn) => ipcRenderer.on('browser-open', (_e, d) => fn(d)),
});
