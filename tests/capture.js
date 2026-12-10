// Renders every view in dark/light (and reduced motion) to screenshots/. Run: npm run capture
const { app, nativeTheme } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { registerScheme, serveWeb, createWindow } = require('../src/window');
const { registerIpc } = require('../src/ipc');
const { createStore } = require('../src/store');

registerScheme();
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'screenshots');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'kiln-capture-')));
  serveWeb();
  fs.mkdirSync(out, { recursive: true });
  const store = createStore(path.join(app.getPath('userData'), 'projects.json'));
  let win;
  const state = { status: 'ready', version: '0.1.1' };
  registerIpc({ store, getWindow: () => win, updater: { check() {}, install() {}, state: () => state } });
  win = createWindow({ show: true });
  win.setOpacity(0); // visible to Chromium (so animations run) but not to the user
  win.setSize(1280, 800);
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  const dbg = win.webContents.debugger;
  dbg.attach('1.3');

  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => { await wait(1100); fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  const go = async (hash) => { await js(`location.hash = ${JSON.stringify(hash)}`); await wait(150); };
  const theme = async (t) => { nativeTheme.themeSource = t; await wait(150); };
  const results = {};

  for (const t of ['dark', 'light']) {
    await theme(t);
    await go('#/settings'); await shot(`m1-settings-empty-${t}`);
    await go('#/'); await shot(`m1-onboarding-${t}`);
  }
  store.add(path.join(root, 'examples', 'empty'));
  store.add(path.join(root, 'examples', 'sample'));
  await js('1'); await wait(5600); // let the 5 s poll pick up the new folders
  await js(`document.querySelector('select').selectedIndex = 0; document.querySelector('select').dispatchEvent(new Event('change'))`);
  for (const t of ['dark', 'light']) {
    await theme(t);
    await go('#/'); await shot(`m1-empty-${t}`);
  }
  await js(`document.querySelector('select').selectedIndex = 1; document.querySelector('select').dispatchEvent(new Event('change'))`);
  for (const t of ['dark', 'light']) {
    await theme(t);
    for (const [name, hash] of [['home', '#/'], ['efficiency', '#/efficiency'], ['assets', '#/assets'], ['detail', '#/efficiency/tokens'], ['settings', '#/settings']]) {
      await go(hash); await shot(`m1-${name}-${t}`);
    }
  }
  // reduced motion: the view switch must complete with no inline animation styles
  await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await go('#/'); await wait(200);
  await go('#/efficiency'); await wait(30);
  results.reducedMotion = await js(`({ views: document.querySelectorAll('.view').length, style: document.querySelector('.view').getAttribute('style') })`);
  results.banner = await js(`document.querySelector('.banner')?.innerText || null`);
  // every update state must render in Settings
  await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [] });
  await go('#/settings');
  results.updateStates = {};
  for (const st of [{ status: 'idle' }, { status: 'checking' }, { status: 'uptodate' }, { status: 'downloading', version: '0.1.1', percent: 42 }, { status: 'ready', version: '0.1.1' }, { status: 'error', message: 'feed unreachable' }]) {
    win.webContents.send('update:state', st); await wait(250);
    results.updateStates[st.status] = await js(`document.querySelector('.set-status').textContent`);
  }
  // time from reload to first card
  store.remove(0); // sample becomes the first project after a reload
  const t0 = Date.now(); win.webContents.reload();
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  await js('location.hash = "#/"');
  for (let i = 0; i < 300 && !(await js(`!!document.querySelector('.card')`)); i++) await wait(10);
  results.msToFirstCard = Date.now() - t0;
  console.log(JSON.stringify(results));
  app.exit(0);
});
