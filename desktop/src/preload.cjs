const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('hr', { send: (c, d) => ipcRenderer.send('hr', c, d), ask: (c, d) => ipcRenderer.invoke('hr', c, d), on: f => ipcRenderer.on('hr', (e, c, d) => f(c, d)) });
