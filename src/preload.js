const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('loot', {
  getState: () => ipcRenderer.invoke('state'),
  login: () => ipcRenderer.invoke('login'),
  logout: () => ipcRenderer.invoke('logout'),
  saveSettings: (s) => ipcRenderer.invoke('settings', s),
  update: () => ipcRenderer.invoke('update'),
  play: () => ipcRenderer.invoke('play'),
  openFolder: () => ipcRenderer.invoke('open-folder'),
  on: (channel, fn) => ipcRenderer.on(channel, (_e, data) => fn(data)),
});
