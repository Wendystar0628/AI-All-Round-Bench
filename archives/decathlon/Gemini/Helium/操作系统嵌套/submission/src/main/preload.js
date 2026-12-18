'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('osBridge', {
  init: () => ipcRenderer.invoke('os:init'),
  reset: () => ipcRenderer.invoke('os:reset'),
  inspect: () => ipcRenderer.invoke('os:inspect'),
  reportOuterWindows: (list) => ipcRenderer.invoke('os:report-outer-windows', list),

  onState: (cb) => {
    ipcRenderer.on('os:state', (_e, payload) => cb(payload));
  },
  onBrowserTabs: (cb) => {
    ipcRenderer.on('browser:tabs', (_e, tabs) => cb(tabs));
  },
  onBrowserFrame: (cb) => {
    ipcRenderer.on('browser:frame', (_e, frame) => cb(frame));
  },
  onBrowserOpenTabEvent: (cb) => {
    ipcRenderer.on('browser:open-tab-event', (_e, ev) => cb(ev));
  },

  outer: {
    updateSettings: (patch) => ipcRenderer.invoke('outer:update-settings', patch),
    updateWidgets: (patch) => ipcRenderer.invoke('outer:update-widgets', patch),
    pushClipboard: (text, src) => ipcRenderer.invoke('outer:clipboard-push', text, src),
    clearNotifications: () => ipcRenderer.invoke('outer:notifications-clear'),
    setBudget: (b) => ipcRenderer.invoke('outer:set-budget', b),
    setQuotas: (q) => ipcRenderer.invoke('outer:set-quotas', q),
  },

  fs: {
    list: (sysId, dirPath) => ipcRenderer.invoke('fs:list', sysId, dirPath),
    read: (sysId, filePath) => ipcRenderer.invoke('fs:read', sysId, filePath),
    write: (sysId, filePath, content) => ipcRenderer.invoke('fs:write', sysId, filePath, content),
    mkdir: (sysId, dirPath) => ipcRenderer.invoke('fs:mkdir', sysId, dirPath),
    rename: (sysId, oldPath, newPath) => ipcRenderer.invoke('fs:rename', sysId, oldPath, newPath),
    delete: (sysId, filePath, permanent) => ipcRenderer.invoke('fs:delete', sysId, filePath, permanent),
    restore: (trashPath) => ipcRenderer.invoke('fs:restore', trashPath),
    emptyTrash: () => ipcRenderer.invoke('fs:empty-trash'),
    copy: (sysId, srcPath, dstPath) => ipcRenderer.invoke('fs:copy', sysId, srcPath, dstPath),
    crossCopy: (srcSysId, srcPath, dstSysId, dstDir, overwrite) => ipcRenderer.invoke('fs:cross-copy', srcSysId, srcPath, dstSysId, dstDir, overwrite),
    exportHost: (sysId, filePath) => ipcRenderer.invoke('fs:export-host', sysId, filePath),
    importHost: (sysId, dstDir) => ipcRenderer.invoke('fs:import-host', sysId, dstDir),
  },

  sheet: {
    open: (filePath, createIfMissing) => ipcRenderer.invoke('sheet:open', filePath, createIfMissing),
    get: (docId) => ipcRenderer.invoke('sheet:get', docId),
    setCell: (docId, addr, raw, fmt) => ipcRenderer.invoke('sheet:set-cell', docId, addr, raw, fmt),
    setBatch: (docId, updates) => ipcRenderer.invoke('sheet:set-batch', docId, updates),
    undo: (docId) => ipcRenderer.invoke('sheet:undo', docId),
    redo: (docId) => ipcRenderer.invoke('sheet:redo', docId),
    save: (docId, targetPath) => ipcRenderer.invoke('sheet:save', docId, targetPath),
    close: (docId) => ipcRenderer.invoke('sheet:close', docId),
    listOpen: () => ipcRenderer.invoke('sheet:list-open'),
  },

  sys: {
    create: (parentId, opts) => ipcRenderer.invoke('sys:create', parentId, opts),
    pause: (sysId) => ipcRenderer.invoke('sys:pause', sysId),
    resume: (sysId) => ipcRenderer.invoke('sys:resume', sysId),
    step: (sysId) => ipcRenderer.invoke('sys:step', sysId),
    rate: (sysId, rate) => ipcRenderer.invoke('sys:rate', sysId, rate),
    restart: (sysId) => ipcRenderer.invoke('sys:restart', sysId),
    stop: (sysId) => ipcRenderer.invoke('sys:stop', sysId),
    budget: (sysId, b) => ipcRenderer.invoke('sys:budget', sysId, b),
    quotas: (sysId, q) => ipcRenderer.invoke('sys:quotas', sysId, q),
    childGrant: (parentId, childId, g) => ipcRenderer.invoke('sys:child-grant', parentId, childId, g),
    rename: (sysId, name) => ipcRenderer.invoke('sys:rename', sysId, name),
  },

  proc: {
    spawn: (sysId, progPath, name, args, opts) => ipcRenderer.invoke('proc:spawn', sysId, progPath, name, args, opts),
    kill: (sysId, pid) => ipcRenderer.invoke('proc:kill', sysId, pid),
    suspend: (sysId, pid) => ipcRenderer.invoke('proc:suspend', sysId, pid),
    resume: (sysId, pid) => ipcRenderer.invoke('proc:resume', sysId, pid),
    quota: (sysId, pid, quota) => ipcRenderer.invoke('proc:quota', sysId, pid, quota),
    compileSelf: (sysId, compPath) => ipcRenderer.invoke('proc:compile-self', sysId, compPath),
  },

  snap: {
    create: (sysId, savePath) => ipcRenderer.invoke('snap:create', sysId, savePath),
    restore: (sysId, parentId, snapPath) => ipcRenderer.invoke('snap:restore', sysId, parentId, snapPath),
    fork: (parentId, snapSrcSysId, snapPath) => ipcRenderer.invoke('snap:fork', parentId, snapSrcSysId, snapPath),
  },

  wm: {
    msg: (sysId, payload) => ipcRenderer.invoke('wm:msg', sysId, payload),
    rawInput: (sysId, raw) => ipcRenderer.invoke('wm:raw-input', sysId, raw),
  },

  app: {
    msg: (sysId, appId, windowId, payload) => ipcRenderer.invoke('app:msg', sysId, appId, windowId, payload),
  },

  proj: {
    create: (srcSysId, srcWinId, srcAppId, targetSysId) => ipcRenderer.invoke('proj:create', srcSysId, srcWinId, srcAppId, targetSysId),
    close: (projId) => ipcRenderer.invoke('proj:close', projId),
    input: (projId, appId, payload) => ipcRenderer.invoke('proj:input', projId, appId, payload),
    ancestors: (sysId) => ipcRenderer.invoke('proj:ancestors', sysId),
  },

  browser: {
    newTab: (windowId, url) => ipcRenderer.invoke('browser:new-tab', windowId, url),
    navigate: (tabId, url) => ipcRenderer.invoke('browser:navigate', tabId, url),
    back: (tabId) => ipcRenderer.invoke('browser:back', tabId),
    forward: (tabId) => ipcRenderer.invoke('browser:forward', tabId),
    reload: (tabId) => ipcRenderer.invoke('browser:reload', tabId),
    stop: (tabId) => ipcRenderer.invoke('browser:stop', tabId),
    closeTab: (tabId) => ipcRenderer.invoke('browser:close-tab', tabId),
    closeWindow: (windowId) => ipcRenderer.invoke('browser:close-window', windowId),
    resize: (tabId, w, h) => ipcRenderer.invoke('browser:resize', tabId, w, h),
    toggleMute: (tabId) => ipcRenderer.invoke('browser:toggle-mute', tabId),
    sendInput: (tabId, ev) => ipcRenderer.send('browser:input', tabId, ev),
    insertText: (tabId, text) => ipcRenderer.invoke('browser:insert-text', tabId, text),
    list: () => ipcRenderer.invoke('browser:list'),
  },
});
