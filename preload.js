const { contextBridge, ipcRenderer } = require('electron');

// The only surface the page can reach. None of these take a file path.
contextBridge.exposeInMainWorld('workbench', {
  getData: () => ipcRenderer.invoke('data:get'),
  addProject: () => ipcRenderer.invoke('projects:add'),
  removeProject: (index) => ipcRenderer.invoke('projects:remove', index),
  version: () => ipcRenderer.invoke('app:version'),
  checkUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  updateState: () => ipcRenderer.invoke('update:state'),
  onUpdate: (fn) => ipcRenderer.on('update:state', (_e, s) => fn(s)),
});
