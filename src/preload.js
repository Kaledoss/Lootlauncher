const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('loot', {
  getState: () => ipcRenderer.invoke('state'),
  versions: () => ipcRenderer.invoke('versions'),
  login: () => ipcRenderer.invoke('login'),
  logout: () => ipcRenderer.invoke('logout'),
  saveSettings: (s) => ipcRenderer.invoke('settings', s),
  updates: () => ipcRenderer.invoke('updates'),
  play: (update) => ipcRenderer.invoke('play', { update }),
  openFolder: () => ipcRenderer.invoke('open-folder'),
  shaders: {
    list: () => ipcRenderer.invoke('shaders-list'),
    set: (name) => ipcRenderer.invoke('shaders-set', name),
    remove: (name) => ipcRenderer.invoke('shaders-remove', name),
    search: (q) => ipcRenderer.invoke('shaders-search', q),
    install: (id, activate) => ipcRenderer.invoke('shaders-install', { id, activate }),
    import: () => ipcRenderer.invoke('shaders-import'),
    openFolder: () => ipcRenderer.invoke('shaders-open-folder'),
  },
  friends: {
    list: () => ipcRenderer.invoke('friends-list'),
    add: (name) => ipcRenderer.invoke('friends-add', name),
    act: (op, u) => ipcRenderer.invoke('friends-act', { op, u }),
  },
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  launcherState: () => ipcRenderer.invoke('launcher-update-state'),
  launcherInstall: () => ipcRenderer.invoke('launcher-install'),
  on: (channel, fn) => ipcRenderer.on(channel, (_e, data) => fn(data)),
});
