const { app, BrowserWindow, Menu } = require('electron');
const path = require('node:path');
const { registerScheme, serveWeb, createWindow } = require('./src/window');
const { registerIpc } = require('./src/ipc');
const { createStore } = require('./src/store');
const { createUpdater } = require('./src/updater');

registerScheme();
if (!app.requestSingleInstanceLock()) app.quit();

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  serveWeb();
  let win = createWindow();
  const updater = createUpdater({
    isPackaged: app.isPackaged,
    feedUrl: process.env.KILN_UPDATE_FEED, // test hook: points the updater at a local feed
    onState: (s) => win && !win.isDestroyed() && win.webContents.send('update:state', s),
  });
  registerIpc({ store: createStore(path.join(app.getPath('userData'), 'projects.json')), updater, getWindow: () => win });

  app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus(); });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) win = createWindow(); });
});
app.on('window-all-closed', () => app.quit());
