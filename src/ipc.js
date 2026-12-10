const { app, dialog, ipcMain } = require('electron');
const { loadAll } = require('./projects');

// Every handler takes at most a project index. Paths only ever come from the native folder dialog.
function registerIpc({ store, updater, getWindow }) {
  ipcMain.handle('data:get', () => ({ projects: loadAll(store.list()) }));
  ipcMain.handle('projects:add', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { title: 'Choose a project folder', properties: ['openDirectory'] });
    if (!r.canceled && r.filePaths[0]) store.add(r.filePaths[0]);
    return store.list();
  });
  ipcMain.handle('projects:remove', (_e, index) => store.remove(index));
  ipcMain.handle('app:version', () => app.getVersion());
  ipcMain.handle('update:check', () => updater.check());
  ipcMain.handle('update:install', () => updater.install());
  ipcMain.handle('update:state', () => updater.state());
}

module.exports = { registerIpc };
