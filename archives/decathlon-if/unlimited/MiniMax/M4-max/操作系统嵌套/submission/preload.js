/* 预加载：把主进程能力以最小接口暴露给渲染进程 */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nosHost', {
  info: function () { return ipcRenderer.invoke('nos:info'); },
  readData: function (name) { return ipcRenderer.invoke('nos:readData', name); },
  writeData: function (name, text) { return ipcRenderer.invoke('nos:writeData', name, text); },
  saveFile: function (name, data) { return ipcRenderer.invoke('nos:saveFile', name, data); },
  loadFile: function () { return ipcRenderer.invoke('nos:loadFile'); }
});
