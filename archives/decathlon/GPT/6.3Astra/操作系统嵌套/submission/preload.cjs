const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('onNewPage',fn=>ipcRenderer.on('newPage',(_,url)=>fn(url)))
contextBridge.exposeInMainWorld('desktopState',data=>ipcRenderer.sendSync('state',data))
