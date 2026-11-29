const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('loot', {
  getState: () => ipcRenderer.invoke('state'),
  versions: () => ipcRenderer.invoke('versions'),
  login: () => ipcRenderer.invoke('login'),
  logout: () => ipcRenderer.invoke('logout'),
  saveSettings: (s) => ipcRenderer.invoke('settings', s),
  play: (update) => ipcRenderer.invoke('play', { update }),
  openFolder: () => ipcRenderer.invoke('open-folder'),
  launcherState: () => ipcRenderer.invoke('launcher-update-state'),
  launcherInstall: () => ipcRenderer.invoke('launcher-install'),
  on: (channel, fn) => ipcRenderer.on(channel, (_e, data) => fn(data)),
});
