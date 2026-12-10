// Wraps electron-updater into one small state object the UI can render.
const { autoUpdater } = require('electron-updater');

const FOUR_HOURS = 4 * 60 * 60 * 1000;

function createUpdater({ isPackaged, feedUrl, onState }) {
  let state = { status: 'idle' };
  const set = (next) => { state = next; onState(state); };

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  if (feedUrl) { // test feed: lets a local server stand in for GitHub Releases
    autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
    autoUpdater.forceDevUpdateConfig = true;
  }
  autoUpdater.on('checking-for-update', () => set({ status: 'checking' }));
  autoUpdater.on('update-not-available', () => set({ status: 'uptodate' }));
  autoUpdater.on('update-available', (i) => set({ status: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => set({ status: 'downloading', version: state.version, percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => set({ status: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => set({ status: 'error', message: String(e?.message || e).split('\n')[0].slice(0, 160) }));

  const enabled = isPackaged || Boolean(feedUrl);
  const check = () => {
    if (!enabled) return set({ status: 'error', message: 'Updates only run in the installed app.' });
    return autoUpdater.checkForUpdates().catch(() => {}); // failures arrive via the 'error' event
  };
  if (enabled) {
    setTimeout(check, 10_000);
    setInterval(check, FOUR_HOURS).unref();
  }
  return {
    check,
    install: () => autoUpdater.quitAndInstall(true, true),
    state: () => state,
  };
}

module.exports = { createUpdater };
