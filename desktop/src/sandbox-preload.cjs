const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('box', { call: (k, n, i) => ipcRenderer.invoke('call', k, n, i), job: () => ipcRenderer.invoke('job'), done: r => ipcRenderer.send('done', r) });
