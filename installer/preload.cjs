'use strict'
const { contextBridge, ipcRenderer } = require('electron')

// the only things the page may ask for; it never gets Node or the file system itself
contextBridge.exposeInMainWorld('setup', {
  info: () => ipcRenderer.invoke('info'),
  checkDir: (dir) => ipcRenderer.invoke('checkDir', dir),
  pickDir: (current) => ipcRenderer.invoke('pickDir', current),
  install: (opts) => ipcRenderer.invoke('install', opts),
  finish: (launch, target, builder) => ipcRenderer.invoke('finish', launch, target, builder),
  openLog: () => ipcRenderer.invoke('openLog'),
  minimize: () => ipcRenderer.invoke('minimize'),
  close: () => ipcRenderer.invoke('close'),
  onProgress: (cb) => {
    const h = (_e, p) => cb(p)
    ipcRenderer.on('progress', h)
    return () => ipcRenderer.removeListener('progress', h)
  }
})
