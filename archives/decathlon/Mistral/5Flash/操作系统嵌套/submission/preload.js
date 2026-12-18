// Preload: expose minimal host API to the renderer (contextIsolation on)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hostAPI', {
  dataRead: (name) => ipcRenderer.invoke('data:read', name),
  dataWrite: (name, content) => ipcRenderer.invoke('data:write', name, content),
  dataList: (sub) => ipcRenderer.invoke('data:list', sub),
  dataDelete: (name) => ipcRenderer.invoke('data:delete', name),
  dataDir: () => ipcRenderer.invoke('data:dir'),
  dialogSave: (defaultName, content) => ipcRenderer.invoke('dialog:save', defaultName, content),
  dialogOpen: (filters) => ipcRenderer.invoke('dialog:open', filters),
  resRead: (relPath) => ipcRenderer.invoke('res:read', relPath),
  resList: (relDir) => ipcRenderer.invoke('res:list', relDir)
});
