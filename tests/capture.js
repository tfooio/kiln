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
const AREAS = ['UI', 'Models', 'Leaderboard', 'Gameplay', 'Unsorted'];
function fakeAgents(n, projectIndex) {
  const now = Date.now();
  return Array.from({ length: n }, (_, i) => {
    const working = i % 3 === 0, area = AREAS[i % AREAS.length];
    return { id: `agent-${i}`, kind: i % 7 ? 'subagent' : 'session', type: i % 7 ? ['builder', 'reviewer', 'tester'][i % 3] : 'main', area,
      name: area === 'Unsorted' ? 'builder' : `${area} Agent`, renamed: false, task: ['Polish 3: premium luck icons', 'Deep Space income: scaled veins', 'Number suffixes and band ceilings', 'Starting hub layout'][i % 4],
      model: i % 5 ? 'claude-sonnet-5-5' : 'claude-opus-5-5', status: working ? 'working' : i % 7 === 0 ? 'idle' : 'done', projectIndex,
      startedAt: new Date(now - (i + 1) * 420000).toISOString(), lastActiveAt: new Date(now - (working ? 3000 : i * 90000)).toISOString(),
      tokensIn: 12000 + i * 3100, tokensOut: 2200 + i * 410, cacheRead: 900000, files: 3 };
  });
}
const tkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiln-cap-tk-'));
fs.mkdirSync(path.join(tkDir, 'plugins'), { recursive: true });
fs.writeFileSync(path.join(tkDir, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'ponytail@ponytail': [], 'lihfolk@lihfolk': [], 'humanizer@humanizer': [] } }));
fs.writeFileSync(path.join(tkDir, 'settings.json'), JSON.stringify({ enabledPlugins: { 'ponytail@ponytail': true, 'lihfolk@lihfolk': true, 'humanizer@humanizer': false } }));
const fakeInstaller = { install: async () => ({ ok: false, message: 'Could not add the source: network unavailable (sample error)' }), remove: async () => ({ ok: true }) };
let dispatchOn = true;
const fakeQueue = { add() { return {}; }, cancel() { return true; }, list: () => [
  { id: 'q1', projectIndex: 1, text: 'Add a leaderboard that shows the top ten players by coins', status: 'running', model: 'sonnet', mode: 'plan', createdAt: Date.now() },
  { id: 'q2', projectIndex: 1, text: 'Review the shop UI for layout bugs', status: 'queued', model: 'haiku', mode: 'plan', createdAt: Date.now() },
  { id: 'q3', projectIndex: 1, text: 'Write tests for the data module', status: 'needs-input', note: '2 action(s) were refused by the permission mode. Re-run in Edit mode or do it yourself.', model: 'sonnet', mode: 'plan', createdAt: Date.now() },
  { id: 'q4', projectIndex: 1, text: 'Rename the Models folder', status: 'failed', note: 'Claude Code exited with code 1.', model: 'haiku', mode: 'plan', createdAt: Date.now() }] };
const fakeDispatch = { get: () => ({ enabled: dispatchOn, mode: 'plan' }), set() {} };
let capped = false;
const fakeUsage = { tick() {}, override() {}, state: () => ({ capped, reason: 'day', allowance: { hasData: true, capPct: 15, ratio: 0.62, used: 9.3, partial: false, stale: false, updatedAt: Date.now() - 120000, boundary: Date.now() - 6 * 3600000,
  five: { pct: 48, resetsAt: Date.now() + 2.4 * 3600000 }, week: { pct: 41, resetsAt: Date.now() + 3.1 * 86400000 }, pace: 55 } }) };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'kiln-capture-')));
  serveWeb();
  fs.mkdirSync(out, { recursive: true });
  const store = createStore(path.join(app.getPath('userData'), 'projects.json'));
  let win;
  const state = { status: 'ready', version: '0.1.1' };
  let agentCount = 14;
  const scanner = { snapshot: () => fakeAgents(agentCount, 1), history: () => [0, 1, 1, 2, 3, 3, 4, 5, 4, 5] };
  const settingsFile = path.join(os.tmpdir(), `kiln-cap-settings-${process.pid}.json`);
  fs.writeFileSync(settingsFile, JSON.stringify({ model: 'x' }));
  const { createTrends } = require('../src/trends/service');
  const { createHistory } = require('../src/trends/history');
  const tdir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiln-cap-trends-'));
  const trends = createTrends({ dir: tdir, reader: { chart: async () => [], search: async () => [], details: async () => new Map() } });
  const DAY = 864e5;
  const mk = (ts, k) => {
    const gm = (id, name, pl, genre, creator, age) => ({ g: { id, place: id + 1, name, players: Math.round(pl), up: 9, down: 1, genre }, d: { created: new Date(Date.now() - age * DAY).toISOString(), creatorId: creator } });
    const list = [gm(1, 'Adopt Me!', 400000, 'Roleplay & Avatar Sim', 1, 3000), gm(2, 'Grow a Garden', 250000 * k, 'Simulation', 2, 200), gm(3, 'Throw a Cat into Space', 18000 * k * k, 'Action', 3, 6), gm(4, 'Throw Dog into Void', 9000 * k * k, 'Action', 4, 9), gm(5, 'Throw a Brainrot', 6000 * k * k, 'Action', 5, 4),
      gm(6, 'Pixel Slayer 2D', 12000 * k, 'RPG', 6, 11), gm(7, 'Pixel Dungeon 2D', 8000 * k, 'RPG', 7, 20), gm(8, 'Obby Escape', 30000, 'Obby & Platformer', 8, 90), gm(9, 'Tower Defense Pixel', 5000 * k, 'Strategy', 9, 25)];
    return { ts, charts: { 'top-trending': list.map((x) => x.g), 'up-and-coming': list.slice(2).map((x) => x.g), 'top-playing-now': list.slice(0, 5).map((x) => x.g) },
      phrases: { throw: list.slice(2, 5).map((x) => x.g), pixel: [list[5].g, list[6].g, list[8].g], '2d': [list[5].g, list[6].g], obby: [list[7].g] }, details: Object.fromEntries(list.map((x) => [x.g.id, x.d])) };
  };
  const hist = createHistory(path.join(tdir, 'trends'));
  for (let i = 0; i <= 24; i++) hist.append(mk(Date.now() - (24 - i) * 3600000, 0.8 + (i / 24) * 0.4));
  let rbxKey = false; let rbxGroup = null;
  const fakeRbx = { keystore: { available: () => true, has: () => rbxKey, set: () => { rbxKey = true; return { ok: true }; }, clear: () => { rbxKey = false; } }, settings: { get: () => ({ groupId: rbxGroup }), set: (p) => { rbxGroup = p.groupId; } },
    usernames: async () => new Map([[1, 'BuilderOne'], [2, 'ScripterTwo'], [3, 'ArtistThree'], [4, 'NewPlayer']]),
    api: { group: async () => ({ ok: true, group: { id: 42, name: 'Sample Studio', members: 4, owner: 'users/1', locked: false } }), roles: async () => ({ ok: true, roles: [{ id: 3, name: 'Owner', rank: 255, members: 1 }, { id: 2, name: 'Developer', rank: 100, members: 2 }, { id: 1, name: 'Member', rank: 1, members: 1 }] }),
      members: async () => ({ ok: true, next: null, members: [{ membership: 'm1', userId: 1, roleId: 3 }, { membership: 'm2', userId: 2, roleId: 2 }, { membership: 'm3', userId: 3, roleId: 2 }] }), requests: async () => ({ ok: true, requests: [{ id: 'r1', userId: 4 }] }), assign: async () => ({ ok: true }), answer: async () => ({ ok: true }), createExperience: async () => ({ ok: true, universeId: 1, rootPlaceId: 2 }) } };
  let teamJoined = false;
  const fakeTeam = { view: () => ({ url: 'https://kiln-team-relay.example.workers.dev', name: 'You', sharing: true, joined: teamJoined, isOwner: true, at: Date.now(), error: '', members: teamJoined ? [
    { id: 'a', name: 'You', self: true, online: true, updated: Date.now() - 20000, agents: [{ name: 'UI Agent', area: 'UI', status: 'working', model: 'sonnet', kind: 'subagent' }] },
    { id: 'b', name: 'Friend', self: false, online: true, updated: Date.now() - 50000, agents: [{ name: 'Data Agent', area: 'Data', status: 'idle', model: 'haiku', kind: 'main' }, { name: 'Models Agent', area: 'Models', status: 'working', model: 'sonnet', kind: 'subagent' }] }] : [] }) };
  const { createNotifier } = require('../src/notify/discord'); const { createKeystore } = require('../src/roblox/keystore');
  const ndir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiln-cap-notify-'));
  const fakeSafe = { isEncryptionAvailable: () => true, encryptString: (x) => Buffer.from(x), decryptString: (b) => b.toString() };
  const notifier = createNotifier({ dir: ndir, keystore: createKeystore({ file: path.join(ndir, 'w.bin'), safeStorage: fakeSafe }), fetchImpl: async () => ({ ok: true, status: 204 }) });
  registerIpc({ notifier, team: fakeTeam, roblox: fakeRbx, trends, store, getWindow: () => win, scanner, settingsFile, commands: { hook: '"C:\\Kiln\\k.cmd" --kiln-hook', status: '"C:\\Kiln\\s.cmd" --kiln-statusline', gate: '"C:\\Kiln\\g.cmd" --kiln-gate' }, dataDir: path.join(os.tmpdir(), `kiln-cap-data-${process.pid}`), usageSettings: { get: () => ({ capPct: 15, dayStartHour: 4, fiveStop: 95, enforce: false, notify: true }), set() {} }, toolkit: { configDir: tkDir, homeJson: path.join(tkDir, 'none.json'), installer: fakeInstaller }, usage: fakeUsage, queue: fakeQueue, dispatchSettings: fakeDispatch, updater: { check() {}, install() {}, state: () => state } });
  win = createWindow({ show: true });
  win.setOpacity(0); // visible to Chromium (so animations run) but not to the user
  win.setSize(1280, 800);
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  const dbg = win.webContents.debugger;
  dbg.attach('1.3');

  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => { await wait(1100); fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  win.webContents.on('console-message', (_e, ...a) => { const m = a.find((x) => typeof x === 'string' && x) || (a[0] && a[0].message) || ''; if (/error|undefined|null/i.test(m)) console.log('PAGE:', m.slice(0, 200)); });
  window_onerror: win.webContents.executeJavaScript("addEventListener('error', (e) => console.error('ERR ' + e.message))").catch(() => {});
  const go = async (hash) => { await js(`location.hash = ${JSON.stringify(hash)}`); await wait(150); };
  const theme = async (t) => { nativeTheme.themeSource = t; await wait(150); };
  const results = {};

  for (const t of ['dark', 'light']) {
    await theme(t);
    await go('#/settings'); await shot(`m1-settings-empty-${t}`);
    await go('#/'); await shot(`m1-onboarding-${t}`);
    for (const id of ['studio', 'team', 'toolkit']) { await go(`#/${id}`); await shot(`m1-noproject-${id}-${t}`); console.log('NOPROJECT-' + id, await js(`document.querySelector('main')?.innerText.slice(0, 60).replace(/\\n/g, ' | ')`)); }
  }
  store.add(path.join(root, 'examples', 'empty'));
  const sampleDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kiln-cap-proj-')), 'sample');
  fs.cpSync(path.join(root, 'examples', 'sample'), sampleDir, { recursive: true });
  fs.mkdirSync(path.join(sampleDir, '.workbench'), { recursive: true });
  fs.writeFileSync(path.join(sampleDir, '.workbench', 'areas.json'), JSON.stringify({ areas: [{ name: 'UI', globs: ['src/ui/**'] }, { name: 'Data', globs: ['src/data/**'] }] }));
  fs.appendFileSync(path.join(sampleDir, 'logs', 'tasks.jsonl'), '\n' + JSON.stringify({ task: 'shop-ui', retries: 2, escalations: 1, passed: true, notes: 'UIListLayout set after sizing; first build failed review' }) + '\n');
  require('../src/learn/lessons').addProposals(sampleDir, [
    { area: 'UI', text: 'Set UIListLayout before sizing child frames, or the shop grid collapses.', kind: 'mistake', evidence: ['shop-ui'] },
    { area: 'UI', text: 'Anchor popups to the screen center with AnchorPoint 0.5 so they scale on phones.', kind: 'worked', evidence: ['shop-ui'] },
    { area: 'Data', text: 'Save inventory with UpdateAsync, not SetAsync, to avoid losing items on server shutdown.', kind: 'mistake', evidence: ['shop-ui'] }]);
  store.add(sampleDir);
  await js('1'); await wait(5600); // let the 5 s poll pick up the new folders
  await js(`document.querySelector('select').selectedIndex = 0; document.querySelector('select').dispatchEvent(new Event('change'))`);
  for (const t of ['dark', 'light']) {
    await theme(t);
    await go('#/'); await shot(`m1-empty-${t}`);
  }
  await js(`document.querySelector('select').selectedIndex = 1; document.querySelector('select').dispatchEvent(new Event('change'))`);
  for (const t of ['dark', 'light']) {
    await theme(t);
    for (const [name, hash] of [['home', '#/'], ['efficiency', '#/efficiency'], ['assets', '#/assets'], ['agents', '#/agents'], ['usage', '#/usage'], ['toolkit', '#/toolkit'], ['usage-detail', '#/usage/allowance'], ['detail', '#/efficiency/tokens'], ['settings', '#/settings']]) {
      await go(hash); await shot(`m1-${name}-${t}`);
    }
    capped = true; fakeUsage.state = ((f) => () => ({ ...f(), capped: true }))(fakeUsage.state); await wait(5600); await go('#/usage/allowance'); await shot(`m2-usage-capped-${t}`);
    fakeUsage.state = (() => { const o = fakeUsage.state; return o; })();
    dispatchOn = false; await wait(5600); await go('#/agents'); await shot(`m2-dispatch-off-${t}`); dispatchOn = true; await wait(5600);
    await go('#/trends'); await wait(500); await shot(`m6-trends-off-${t}`);
    trends.set({ enabled: true }); await wait(300); await go('#/'); await wait(500); await shot(`m6-home-trends-${t}`);
    await go('#/trends'); await wait(900); await shot(`m6-trends-${t}`);
    await js(`document.querySelector('.stage').scrollTo(0, 99999)`); await wait(300); await shot(`m6-trends-bottom-${t}`);
    trends.set({ enabled: false });
    rbxKey = false; rbxGroup = null; await go('#/group'); await wait(600); await shot(`m8-group-off-${t}`);
    await js(`(() => { const k = document.querySelector('input[aria-label="Roblox API key"]'); const g = document.querySelector('input[aria-label="Group id"]'); k.value = 'x'.repeat(40); g.value = '42'; [...document.querySelectorAll('button')].find(b => b.textContent === 'Save').click(); })()`);
    await wait(1200); console.log('GROUP-SAVE', await js(`[...document.querySelectorAll('.set-status')].map(e => e.dataset.status + ':' + e.textContent).join(' | ')`)); await shot(`m8-group-save-${t}`);
    rbxKey = true; rbxGroup = 42; await go('#/'); await wait(300); await go('#/group'); await wait(900); await shot(`m8-group-${t}`);
    await js(`document.querySelector('.stage').scrollTo(0, 99999)`); await wait(300); await shot(`m8-group-bottom-${t}`);
    await js(`[...document.querySelectorAll('button')].find(b => b.textContent === 'Decline')?.click()`); await wait(500); console.log('TOAST', await js(`document.querySelector('.toast')?.dataset.status + ':' + document.querySelector('.toast')?.textContent`)); await shot(`m8-group-toast-${t}`);
    await go('#/team'); await wait(500); await shot(`m9-team-off-${t}`); teamJoined = true; await go('#/'); await wait(300); await go('#/team'); await wait(800); await shot(`m9-team-${t}`); teamJoined = false;
    await go('#/studio'); await wait(900); await shot(`m10-studio-${t}`);
    await go('#/team'); await wait(800);
    console.log('NOTIFY-BEFORE', await js(`document.querySelector('.stage').innerText.slice(-300)`));
    await js(`(() => { const i = [...document.querySelectorAll('input')].find(x => x.type === 'password' && /webhook/i.test(x.getAttribute('aria-label')||'')); i.focus(); i.value = 'https://discord.com/api/webhooks/123456789012345678/' + 'a'.repeat(60); [...document.querySelectorAll('button')].find(b => b.textContent === 'Save' && b.parentElement.contains(i)).click(); })()`);
    await wait(1500); console.log('NOTIFY-AFTER', await js(`document.querySelector('.stage').innerText.slice(-400)`)); await shot(`m11-notify-${t}`);
    await go('#/lessons'); await wait(700); await shot(`m7-lessons-${t}`);
    await go('#/toolkit'); await wait(400); await js(`[...document.querySelectorAll('.tk-row button')].find(b => b.textContent === 'Install').click()`); await shot(`m5-toolkit-dialog-${t}`);
    await js(`[...document.querySelectorAll('.dialog button')].find(b => b.textContent === 'Install').click()`); await wait(600); await shot(`m5-toolkit-error-${t}`);
    await go('#/settings'); await wait(300);
    await js(`[...document.querySelectorAll('button')].find(b => b.textContent === 'Turn on').click()`); await shot(`m2-hooks-dialog-${t}`);
    await js(`[...document.querySelectorAll('.dialog button')].find(b => b.textContent === 'Turn on').click()`); await wait(400); await shot(`m2-hooks-on-${t}`);
    await js(`[...document.querySelectorAll('button')].find(b => b.textContent === 'Turn off').click()`); await wait(400);
    agentCount = 72; await wait(5600); await go('#/agents'); await shot(`m2-agents-many-${t}`); agentCount = 14; await wait(5600);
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
