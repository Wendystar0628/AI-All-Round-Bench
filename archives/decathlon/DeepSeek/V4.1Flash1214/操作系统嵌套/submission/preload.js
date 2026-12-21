const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nestedHost', {
  getInfo: () => ipcRenderer.invoke('app:get-info'),
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (text) => ipcRenderer.invoke('state:save', text),
  resetState: () => ipcRenderer.invoke('state:reset'),
  saveFileDialog: (opts) => ipcRenderer.invoke('dialog:save-file', opts),
  openFileDialog: (opts) => ipcRenderer.invoke('dialog:open-file', opts),
  getBrowserStats: () => ipcRenderer.invoke('browser:stats'),
  onBrowserNewTab: (cb) => {
    const listener = (_e, data) => { try { cb(data); } catch (e) { console.warn(e); } };
    ipcRenderer.on('browser:new-tab', listener);
    return () => ipcRenderer.removeListener('browser:new-tab', listener);
  },
});
