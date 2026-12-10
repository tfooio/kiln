const { app, BrowserWindow, Menu, Notification, safeStorage } = require('electron');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { createScanner } = require('./src/agents/scan');
const { createEvents } = require('./src/hooks/events');
const { registerScheme, serveWeb, createWindow } = require('./src/window');
const { registerIpc } = require('./src/ipc');
const { createKeystore } = require('./src/roblox/keystore');
const { createTeam } = require('./src/team/client');
const { createNotifier } = require('./src/notify/discord');
const { createApi, usernames } = require('./src/roblox/api');
const { createTrends } = require('./src/trends/service');
const { createReader } = require('./src/trends/fetch');
const { createStore } = require('./src/store');
const { createUpdater } = require('./src/updater');
const { createController } = require('./src/usage/controller');
const { createSettings } = require('./src/usage/settings');
const { readAll, readingFrom, append: appendReading } = require('./src/usage/log');
const { createQueue } = require('./src/dispatch/queue');
const { findClaude } = require('./src/dispatch/run');
const { createDispatchSettings } = require('./src/dispatch/settings');

const eventsFile = () => path.join(app.getPath('userData'), 'events.jsonl');

registerScheme();
if (!app.requestSingleInstanceLock()) app.quit();
app.whenReady().then(start);

// The GUI exe has no stdin on Windows, so Claude Code runs Kiln's pieces in Node mode through tiny launchers rewritten at every start (the install path may change).
function writeLauncher(name, script, pre = '') {
  const dir = app.getPath('userData');
  const file = path.join(dir, name);
  fs.writeFileSync(file, `@echo off\r\n${pre}set ELECTRON_RUN_AS_NODE=1\r\n"${process.execPath}" "${path.join(app.getAppPath(), 'src', 'hooks', script)}"\r\n`);
  return file;
}
function launchers() {
  if (!app.isPackaged) return { hook: process.env.KILN_HOOK_COMMAND || null, status: process.env.KILN_STATUS_COMMAND || null, gate: process.env.KILN_GATE_COMMAND || null };
  const flag = path.join(app.getPath('userData'), 'cap.flag');
  return {
    hook: `"${writeLauncher('kiln-hook.cmd', 'hook-cli.js')}" --kiln-hook`,
    status: `"${writeLauncher('kiln-statusline.cmd', 'statusline-cli.js')}" --kiln-statusline`,
    gate: `"${writeLauncher('kiln-gate.cmd', 'gate-cli.js', `if not exist "${flag}" exit /b 0\r\n`)}" --kiln-gate`,
  };
}

function start() {
  app.setAppUserModelId('app.kiln.desktop'); // Windows needs it for notifications to show under Kiln's name
  Menu.setApplicationMenu(null);
  serveWeb();
  let win = createWindow();
  const updater = createUpdater({
    isPackaged: app.isPackaged,
    feedUrl: process.env.KILN_UPDATE_FEED, // test hook: points the updater at a local feed
    onState: (s) => win && !win.isDestroyed() && win.webContents.send('update:state', s),
  });
  const store = createStore(path.join(app.getPath('userData'), 'projects.json'));
  const events = createEvents(eventsFile());
  const claudeDir = path.join(os.homedir(), '.claude');
  const scanner = createScanner({ claudeDir, getProjects: () => store.list(), hooks: events });
  const tick = () => { events.tick(); scanner.tick(); };
  tick();
  setInterval(tick, 2000).unref();
  const dataDir = app.getPath('userData');
  const usageSettings = createSettings(path.join(dataDir, 'usage-settings.json'));
  const usage = createController({ dir: dataDir, settings: usageSettings.get, readings: () => readAll(path.join(dataDir, 'usage.jsonl')),
    notify: (title, body) => { try { if (Notification.isSupported()) new Notification({ title, body }).show(); } catch { /* notifications are best effort */ } } });
  usage.tick();
  setInterval(() => { try { usage.tick(); } catch { /* keep the app alive */ } }, 5000).unref();
  const notifier = createNotifier({ dir: dataDir, keystore: createKeystore({ file: path.join(dataDir, 'notify-webhook.bin'), safeStorage }) });
  const dispatchSettings = createDispatchSettings(path.join(dataDir, 'dispatch-settings.json'));
  const queue = createQueue({ file: path.join(dataDir, 'queue.json'), limit: () => 2, canStart: () => !usage.state().capped,
    projectDir: (i) => store.list()[i] || null, claude: () => ({ bin: findClaude() }),
    onTask: (t) => { const w = { done: 'finished', failed: 'failed', 'needs-input': 'needs input', cancelled: null, interrupted: null }[t.status]; if (w) notifier.send(`${t.name || 'A task'} ${w} (${t.model}, ${t.mode === 'edit' ? 'edit' : 'plan'}).`); },
    onLimits: (payload) => { const rd = readingFrom(payload); if (rd) appendReading(path.join(dataDir, 'usage.jsonl'), rd); },
    onFinish: (t, r) => {
      if (t.purpose !== 'retro') return;
      const dir = store.list()[t.projectIndex]; if (!dir || t.status === 'failed') return;
      const lessons = require('./src/learn/lessons');
      const found = require('./src/learn/propose').parseProposals(r.result?.text, { areas: require('./src/agents/areas').loadAreas(dir).map((a) => a.name), existing: lessons.read(dir).lessons });
      lessons.addProposals(dir, found); t.found = found.length;
    } });
  setInterval(() => queue.pump(), 5000).unref();
  const trends = createTrends({ dir: dataDir, reader: createReader() });
  setInterval(() => { trends.tick().catch(() => {}); }, 5 * 60 * 1000).unref();
  trends.tick().catch(() => {});
  const rbxFile = path.join(dataDir, 'roblox-settings.json');
  const rbxSettings = { get: () => { try { const g = Number(JSON.parse(fs.readFileSync(rbxFile, 'utf8')).groupId); return { groupId: Number.isSafeInteger(g) && g > 0 ? g : null }; } catch { return { groupId: null }; } },
    set: (p) => fs.writeFileSync(rbxFile, JSON.stringify({ ...rbxSettings.get(), ...p })) };
  const rbxKeys = createKeystore({ file: path.join(dataDir, 'roblox-key.bin'), safeStorage });
  const roblox = { keystore: rbxKeys, settings: rbxSettings, api: createApi({ keystore: rbxKeys }), usernames };
  const team = createTeam({ dir: dataDir, memberKeys: createKeystore({ file: path.join(dataDir, 'team-token.bin'), safeStorage }), ownerKeys: createKeystore({ file: path.join(dataDir, 'team-owner.bin'), safeStorage }), getAgents: () => scanner.snapshot() });
  setInterval(() => { team.tick().catch(() => {}); }, 30000).unref();
  registerIpc({ notifier, team, roblox, trends, store, updater, getWindow: () => win, scanner, usage, usageSettings, dataDir, queue, dispatchSettings, settingsFile: path.join(claudeDir, 'settings.json'), commands: launchers() });

  app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus(); });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) win = createWindow(); });
}
app.on('window-all-closed', () => app.quit());
