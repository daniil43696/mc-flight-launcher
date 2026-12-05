const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (s) => ipcRenderer.invoke('save-settings', s),
  getVersions: () => ipcRenderer.invoke('get-versions'),
  launch: () => ipcRenderer.invoke('launch-game'),
  installMod: (p) => ipcRenderer.invoke('install-mod', p),
  installedMods: () => ipcRenderer.invoke('installed-mods'),
  installFabric: (v) => ipcRenderer.invoke('install-fabric', v),
  applySkin: (o) => ipcRenderer.invoke('apply-skin', o),
  winCtrl: (a) => ipcRenderer.send('window-control', a),
  onLog: (cb) => ipcRenderer.on('log', (e, data) => cb(data)),
  onProgress: (cb) => ipcRenderer.on('progress', (e, data) => cb(data)),
  onGameClosed: (cb) => ipcRenderer.on('game-closed', (e, data) => cb(data))
});
