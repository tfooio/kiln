const { app, clipboard, dialog, ipcMain, shell } = require('electron');
const { loadAll } = require('./projects');
const { setName } = require('./agents/names');
const hooks = require('./hooks/settings');
const fsp = require('node:fs/promises');
const { catalog, byId, buildPack, readPack } = require('./toolkit/pack');
const { readState, statusOf } = require('./toolkit/state');
const { createInstaller } = require('./toolkit/install');
const { check: studioCheck } = require('./studio/check');
const { copyPlugins } = require('./studio/import');
const { findClaude } = require('./dispatch/run');
const L = require('./learn/lessons');
const AF = require('./learn/agents-file');
const { buildPrompt, readTasks } = require('./learn/evidence');
const { effect } = require('./learn/effect');
const { loadAreas } = require('./agents/areas');

// Every handler takes at most a project index. Paths only ever come from the native folder dialog.
const path = require('node:path');
const os = require('node:os');
const { readAll } = require('./usage/log');

function registerIpc({ store, updater, getWindow, scanner, settingsFile, commands = {}, usage, usageSettings, dataDir, queue, dispatchSettings, trends, roblox, team, notifier, toolkit = {} }) {
  const tkState = () => readState(toolkit.configDir, toolkit.homeJson);
  const installer = toolkit.installer || createInstaller({ knownMarketplaces: () => tkState().marketplaces, configDir: toolkit.configDir });
  let lastImport = new Map();
  const toolkitSummary = () => { const st = tkState(); return { installed: catalog.filter((e) => statusOf(e, st) !== 'missing').length, total: catalog.length }; };
  const hookCommand = commands.hook;
  const originalFile = dataDir && path.join(dataDir, 'statusline-original.json');
  const usageView = () => {
    if (!usage) return null;
    const st = usage.state();
    const series = readAll(path.join(dataDir, 'usage.jsonl')).filter((r) => r.week).slice(-40).map((r) => r.week.pct);
    return { ...st, settings: usageSettings.get(), series };
  };
  const dispatchView = (index) => {
    const dir = store.list()[index];
    if (!queue || !dir) return null;
    return { ...dispatchSettings.get(dir), areas: loadAreas(dir).map((x) => x.name), tasks: queue.list().filter((t) => t.projectIndex === index).slice(-15).reverse().map(({ id, text, status, note, model, mode, name, createdAt, sessionId }) => ({ id, text: text.slice(0, 300), status, note, model, mode, name, createdAt, sessionId })) };
  };
  const guard = (fn) => { try { return { ok: true, ...fn() }; } catch (e) { return { ok: false, error: e.message }; } };
  const lessonsSummary = (index) => { const dir = store.list()[index]; if (!dir) return null; const l = L.read(dir).lessons; return { pending: l.filter((x) => x.status === 'new').length, active: l.filter((x) => x.status === 'accepted').length }; };
  const trendsSummary = () => {
    if (!trends) return null;
    const v = trends.view(); if (!v.enabled) return { enabled: false };
    const r = v.result;
    if (!r || r.empty) return { enabled: true, ready: false, error: v.status.lastError };
    return { enabled: true, ready: true, hours: r.historyHours, topGenre: r.topGenre?.genre || '', topShare: r.topGenre?.share || 0,
      rising: r.risingGenre ? { genre: r.risingGenre.genre, delta: r.risingGenre.deltaShare } : null,
      fastest: r.fastestGame ? { name: r.fastestGame.name, growth: r.fastestGame.growth } : null, waves: r.waves.length, early: r.phrases.filter((p) => p.early).length, earlyNames: r.phrases.filter((p) => p.early).map((p) => p.phrase).slice(0, 4) };
  };
  ipcMain.handle('data:get', () => {
    const snap = scanner ? scanner.snapshot() : [];
    return { projects: loadAll(store.list()).map((p, index) => ({ ...p, index, lessons: lessonsSummary(index), toolkit: toolkitSummary(), trends: trendsSummary(), team: team ? (() => { const v = team.view(); return { joined: v.joined, members: v.members.length, online: v.members.filter((m) => m.online).length }; })() : null, rbx: roblox ? { connected: roblox.keystore.has() && Boolean(roblox.settings.get().groupId) } : null, usage: usageView(), dispatch: dispatchView(index), agents: snap.filter((a) => a.projectIndex === index), agentHistory: scanner ? scanner.history(index) : [] })) };
  });
  ipcMain.handle('hooks:status', () => ({ ...hooks.status(settingsFile), available: Boolean(hookCommand), events: hooks.EVENTS }));
  ipcMain.handle('hooks:set', (_e, on) => {
    if (!hookCommand) return { ok: false, error: 'Hooks can only be turned on from the installed app.' };
    try { return { ok: true, ...(on ? hooks.enable(settingsFile, hookCommand) : hooks.disable(settingsFile)) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('usage:status', () => ({
    statusLine: commands.status ? hooks.statusLine.status(settingsFile, originalFile) : { state: 'off', unavailable: true },
    gate: hooks.gate.status(settingsFile), available: Boolean(commands.status && commands.gate), file: settingsFile, settings: usageSettings.get(),
  }));
  ipcMain.handle('usage:statusline', (_e, on) => commands.status ? guard(() => (on ? hooks.statusLine.enable(settingsFile, originalFile, commands.status) : hooks.statusLine.disable(settingsFile, originalFile))) : { ok: false, error: 'Available in the installed app.' });
  ipcMain.handle('usage:settings', (_e, patch) => {
    if (!patch || typeof patch !== 'object') return { ok: false };
    const { capPct, dayStartHour, fiveStop, notify } = patch;
    usageSettings.set({ capPct, dayStartHour, fiveStop, notify });
    usage.tick();
    return { ok: true };
  });
  ipcMain.handle('usage:enforce', (_e, on) => {
    if (!commands.gate) return { ok: false, error: 'Available in the installed app.' };
    const r = guard(() => (on ? hooks.gate.enable(settingsFile, commands.gate) : hooks.gate.disable(settingsFile)));
    if (r.ok) { usageSettings.set({ enforce: Boolean(on) }); usage.tick(); }
    return r;
  });
  ipcMain.handle('usage:override', () => { usage.override(); return { ok: true }; });
  ipcMain.handle('dispatch:settings', (_e, index, patch) => {
    const dir = store.list()[index];
    if (!dir || !patch || typeof patch !== 'object') return { ok: false };
    dispatchSettings.set(dir, { mode: patch.mode });
    return { ok: true };
  });
  ipcMain.handle('dispatch:add', (_e, index, text, model, name, resumeId, area) => {
    const dir = store.list()[index];
    if (!dir) return { ok: false, error: 'Unknown project.' };
    const set = dispatchSettings.get(dir);
    return guard(() => { const a = typeof area === 'string' && loadAreas(dir).some((x) => x.name === area) ? area : null;
      const t = queue.add({ projectIndex: index, text: a && !resumeId ? `Use the "${AF.slug(a)}" subagent (.claude/agents/${AF.slug(a)}.md) for this task.\n\n${text}` : text, model, mode: set.mode, name, resumeId: typeof resumeId === 'string' && resumeId ? resumeId : null });
      if (t.name) setName(dir, t.sessionId, t.name); return { id: t.id }; });
  });
  ipcMain.handle('dispatch:cancel', (_e, id) => ({ ok: queue.cancel(String(id)) }));
  const projDir = (i) => (Number.isInteger(i) ? store.list()[i] : null);
  const syncAreas = (dir, areas) => { for (const a of areas) AF.render(dir, a, L.active(L.read(dir).lessons, a).map((l) => l.text)); };
  ipcMain.handle('lessons:get', (_e, index) => {
    const dir = projDir(index); if (!dir) return { ok: false };
    const areas = loadAreas(dir).map((a) => a.name); const st = L.read(dir);
    const accepted = st.lessons.filter((l) => l.status === 'accepted' && l.acceptedAt).map((l) => l.acceptedAt);
    const retro = queue.list().filter((t) => t.purpose === 'retro' && t.projectIndex === index).pop() || null;
    return { ok: true, areas, cap: L.CAP, hasEvidence: Boolean(areas.length && buildPrompt(dir, areas)), canUndo: Boolean(st.undo),
      lessons: st.lessons.filter((l) => l.status !== 'rejected').map(({ id, area, text, kind, evidence, status, ts }) => ({ id, area, text, kind, evidence, status, ts })),
      effect: accepted.length ? effect(readTasks(dir), Math.min(...accepted)) : null,
      retro: retro ? { status: retro.status, note: retro.note || null, found: retro.found ?? null } : null };
  });
  ipcMain.handle('lessons:find', (_e, index) => {
    const dir = projDir(index); if (!dir) return { ok: false, error: 'Unknown project.' };
    const areas = loadAreas(dir).map((a) => a.name); if (!areas.length) return { ok: false, error: 'Add areas first (.workbench/areas.json).' };
    const prompt = buildPrompt(dir, areas); if (!prompt) return { ok: false, error: 'No task records to learn from yet.' };
    try { queue.add({ projectIndex: index, text: prompt, model: 'haiku', mode: 'plan', purpose: 'retro', name: 'Find improvements' }); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('lessons:act', (_e, index, id, action, text) => {
    const dir = projDir(index); if (!dir) return { ok: false, error: 'Unknown project.' };
    const r = L.act(dir, String(id), String(action), text); if (r.ok) syncAreas(dir, [r.area]); return r;
  });
  ipcMain.handle('lessons:accept-all', (_e, index, area) => {
    const dir = projDir(index); if (!dir) return { ok: false, error: 'Unknown project.' };
    const r = L.acceptAll(dir, typeof area === 'string' && area ? area : null); if (r.ok) syncAreas(dir, r.areas); return r;
  });
  ipcMain.handle('lessons:undo', (_e, index) => {
    const dir = projDir(index); if (!dir) return { ok: false, error: 'Unknown project.' };
    const r = L.undo(dir); if (r.ok) syncAreas(dir, [r.area]); return r;
  });
  ipcMain.handle('notify:get', () => (notifier ? notifier.view() : { unavailable: true }));
  ipcMain.handle('notify:set-url', (_e, key) => notifier.setUrl(key));
  ipcMain.handle('notify:enable', (_e, on) => notifier.setEnabled(on));
  ipcMain.handle('notify:test', () => notifier.test());
  ipcMain.handle('notify:clear', () => notifier.clear());
  ipcMain.handle('team:get', () => (team ? team.view() : { unavailable: true }));
  ipcMain.handle('team:set', (_e, patch) => team.configure(patch || {}));
  ipcMain.handle('team:join', async (_e, code) => { const r = await team.join(code); if (r.ok) await team.tick(); return r; });
  ipcMain.handle('team:sharing', (_e, on) => team.setSharing(on));
  ipcMain.handle('team:owner-token', (_e, key) => team.setOwnerToken(key));
  ipcMain.handle('team:invite', async () => { const r = await team.invite(); if (r.ok) clipboard.writeText(r.teamCode); return r; });
  ipcMain.handle('team:remove', (_e, id) => team.remove(id));
  ipcMain.handle('team:leave', () => team.leave());
  ipcMain.handle('team:refresh', async () => { await team.tick(); return team.view(); });
  // Roblox group tools. The key is stored encrypted and never leaves the main process.
  const rbxLinks = { credentials: () => 'https://create.roblox.com/dashboard/credentials', creations: () => 'https://create.roblox.com/dashboard/creations',
    configure: (g) => `https://www.roblox.com/communities/configure?id=${g}`, group: (g) => `https://www.roblox.com/communities/${g}`, teamcreate: () => 'https://create.roblox.com/docs/projects/collaboration' };
  ipcMain.handle('roblox:status', () => (roblox ? { available: roblox.keystore.available(), hasKey: roblox.keystore.has(), groupId: roblox.settings.get().groupId } : { unavailable: true }));
  ipcMain.handle('roblox:set-key', (_e, key) => roblox.keystore.set(key));
  ipcMain.handle('roblox:clear-key', () => { roblox.keystore.clear(); return { ok: true }; });
  ipcMain.handle('roblox:set-group', (_e, id) => { const n = Number(id); if (!Number.isSafeInteger(n) || n <= 0) return { ok: false, error: 'That is not a group id. A group id is a shorter number (usually 6 to 9 digits) from your group page address: roblox.com/communities/<number>/name.' }; roblox.settings.set({ groupId: n }); return { ok: true }; });
  ipcMain.handle('roblox:overview', async () => {
    const gid = roblox.settings.get().groupId; if (!gid) return { ok: false, error: 'Enter your group id first.' };
    const [group, roles, members, requests] = await Promise.all([roblox.api.group(gid), roblox.api.roles(gid), roblox.api.members(gid), roblox.api.requests(gid)]);
    if (!group.ok) return group;
    const names = await roblox.usernames([...(members.members || []).map((m) => m.userId), ...(requests.requests || []).map((r) => r.userId)]);
    const nm = (id) => names.get(id) || (id ? `User ${id}` : 'Unknown');
    return { ok: true, group: group.group, roles: roles.ok ? roles.roles : [], rolesError: roles.ok ? null : roles.error,
      members: members.ok ? members.members.map((m) => ({ ...m, name: nm(m.userId) })) : [], membersError: members.ok ? null : members.error, moreMembers: Boolean(members.next),
      requests: requests.ok ? requests.requests.map((r) => ({ ...r, name: nm(r.userId) })) : [], requestsError: requests.ok ? null : requests.error };
  });
  ipcMain.handle('roblox:assign', (_e, membership, role, on) => roblox.api.assign(roblox.settings.get().groupId, String(membership), role, Boolean(on)).catch(() => ({ ok: false, error: 'Invalid request.' })));
  ipcMain.handle('roblox:answer', (_e, request, accept) => roblox.api.answer(roblox.settings.get().groupId, String(request), Boolean(accept)).catch(() => ({ ok: false, error: 'Invalid request.' })));
  ipcMain.handle('roblox:create', (_e, opts) => { const o = opts || {}; return roblox.api.createExperience({ templatePlaceId: o.template, groupId: o.owner === 'group' ? roblox.settings.get().groupId : undefined, publish: o.publish === true, name: typeof o.name === 'string' ? o.name : '' }).catch(() => ({ ok: false, error: 'Check the template place id (a positive number) and the group id.' })); });
  ipcMain.handle('roblox:open', (_e, which) => { const f = rbxLinks[which]; const gid = roblox.settings.get().groupId; if (!f || (f.length && !gid)) return false; shell.openExternal(f(gid)); return true; });
  ipcMain.handle('trends:get', () => (trends ? trends.view() : { enabled: false, unavailable: true }));
  ipcMain.handle('trends:enable', async (_e, on) => { trends.set({ enabled: Boolean(on) }); if (on) await trends.refreshNow(); return trends.view(); });
  ipcMain.handle('trends:refresh', async () => { await trends.refreshNow(); return trends.view(); });
  ipcMain.handle('trends:settings', (_e, patch) => { const p = patch || {}; trends.set({ phrases: p.phrases, ceiling: p.ceiling }); return trends.view(); });
  ipcMain.handle('trends:remote', (_e, patch) => { const p = patch || {}; const cur = trends.settings().remote; trends.set({ remote: { url: typeof p.url === 'string' ? p.url : cur.url, token: typeof p.token === 'string' && p.token ? p.token : cur.token } }); return trends.view(); });
  ipcMain.handle('trends:sync', async () => ({ ...(await trends.sync()), view: trends.view() }));
  ipcMain.handle('trends:clear', () => { trends.clear(); return trends.view(); });
  // Only a numeric place id is accepted; the URL is built here, never taken from the page.
  ipcMain.handle('trends:open', (_e, place) => { if (!Number.isSafeInteger(place) || place <= 0) return false; shell.openExternal(`https://www.roblox.com/games/${place}`); return true; });
  ipcMain.handle('studio:check', (_e, index) => { const p = store.list()[index]; const la = process.env.LOCALAPPDATA || ''; return studioCheck({ home: os.homedir(), localAppData: la, projectDir: typeof p === 'string' ? p : p?.path, pathDirs: String(process.env.PATH || '').split(path.delimiter).filter(Boolean) }); });
  ipcMain.handle('studio:import', async () => {
    const la = process.env.LOCALAPPDATA; if (!la) return { ok: false, error: 'Could not find your Roblox folder.' };
    const r = await dialog.showOpenDialog(getWindow?.() || undefined, { title: 'Choose Studio plugin files', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Studio plugins', extensions: ['rbxm', 'rbxmx'] }] });
    if (r.canceled || !r.filePaths.length) return { ok: true, copied: [], skipped: [] };
    return { ok: true, ...copyPlugins({ files: r.filePaths.slice(0, 20), destDir: path.join(la, 'Roblox', 'Plugins') }) };
  });
  // The page names which command to copy; the text lives here, so the page cannot put anything else on the clipboard.
  const copyable = { 'studio-mcp': 'claude mcp add --scope user Roblox_Studio -- cmd.exe /c "%LOCALAPPDATA%\\Roblox\\mcp.bat"' };
  const SETUP_REPO = /^[A-Za-z0-9_.-]{1,39}\/[A-Za-z0-9_.-]{1,100}$/;
  // The page sends 'setup:owner/name'; the prompt text is built here from the validated name only.
  const setupPrompt = (repo) => `Please set up this Roblox project for me on Windows: https://github.com/${repo}\n\nI am new to GitHub, so do each step for me and tell me in plain words what you are doing. Ask before installing anything. Stop and tell me clearly if a step fails.\n\n1. Check whether git and the GitHub CLI (gh) are installed. If not, offer to install them with winget (Git.Git and GitHub.cli).\n2. Check "gh auth status". If I am not signed in, tell me to type "! gh auth login --web" myself, choose GitHub.com and HTTPS, and finish the sign-in in my browser. Wait until I say it is done. (I must have accepted the repo invite from my email first.)\n3. Clone the repo into %USERPROFILE%\\Documents\\Projects\\ (create the folder if needed) with "gh repo clone ${repo}". Do not clone inside another git repo.\n4. In the cloned folder, read README.md and follow its Set up section: install Rokit and run "rokit install", then "rojo plugin install". Show me any download script before you run it.\n5. Tell me the full folder path and remind me to add it as a project in Kiln, then restart Studio.\n\nNever ask for my GitHub password, and do not put any token in a file or in the repo.`;
  ipcMain.handle('studio:copy', (_e, which) => { const m = /^setup:(.+)$/.exec(String(which)); if (m) { if (!SETUP_REPO.test(m[1])) return false; clipboard.writeText(setupPrompt(m[1])); return true; } const t = copyable[which]; if (!t) return false; clipboard.writeText(t); return true; });
  const studioLinks = { mcpdocs: 'https://create.roblox.com/docs/studio/mcp', rojo: 'https://rojo.space/docs/v7/getting-started/installation/', rokit: 'https://github.com/rojo-rbx/rokit/releases/latest' };
  ipcMain.handle('studio:open', (_e, which) => { if (which === 'plugins') { const d = path.join(process.env.LOCALAPPDATA || '', 'Roblox', 'Plugins'); if (!process.env.LOCALAPPDATA) return false; shell.openPath(d); return true; } const u = studioLinks[which]; if (!u) return false; shell.openExternal(u); return true; });
  ipcMain.handle('toolkit:get', () => {
    const st = tkState();
    return { claudeFound: Boolean(toolkit.installer || findClaude()), skills: st.skills,
      items: catalog.map((e) => ({ id: e.id, kind: e.kind, name: e.name, blurb: e.blurb, tags: e.tags, credit: e.credit || null, source: e.kind === 'plugin' ? e.marketplace.source : e.kind === 'skills' ? `github.com/${e.repo}` : e.mcp.url, status: statusOf(e, st) })) };
  });
  const change = async (id, fn) => { const e = byId.get(String(id)); if (!e) return { ok: false, message: 'Unknown item.' }; return fn(e); };
  ipcMain.handle('toolkit:install', (_e, id) => change(id, (e) => installer.install(e)));
  ipcMain.handle('toolkit:remove', (_e, id) => change(id, (e) => installer.remove(e)));
  ipcMain.handle('toolkit:export', async () => {
    const r = await dialog.showSaveDialog(getWindow(), { title: 'Save your setup', defaultPath: 'kiln-setup.json', filters: [{ name: 'Kiln setup', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    const st = tkState();
    const pack = buildPack({ plugins: st.plugins, marketplaces: st.marketplaces });
    await fsp.writeFile(r.filePath, JSON.stringify(pack, null, 2));
    return { ok: true, count: pack.entries.length };
  });
  ipcMain.handle('toolkit:import', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { title: 'Open a Kiln setup file', properties: ['openFile'], filters: [{ name: 'Kiln setup', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    const st = await fsp.stat(r.filePaths[0]);
    if (st.size > 256 * 1024) return { ok: false, message: 'That file is too big to be a setup file.' };
    const { items, rejected } = readPack(await fsp.readFile(r.filePaths[0], 'utf8'));
    lastImport = new Map(items.map((i) => [i.key, i.entry]));
    const have = tkState();
    return { ok: true, rejected: rejected.slice(0, 5), items: items.map(({ key, kind, label, source, reviewed, entry }) => ({ key, kind, label, source, reviewed, status: statusOf(entry, have) })) };
  });
  ipcMain.handle('toolkit:import-install', async (_e, keys) => {
    const results = [];
    for (const k of Array.isArray(keys) ? keys.slice(0, 200) : []) {
      const entry = lastImport.get(String(k));
      if (!entry) continue;
      const r = await installer.install(entry);
      results.push({ key: k, ok: r.ok, message: r.ok ? '' : r.message });
    }
    return { ok: true, results };
  });
  ipcMain.handle('agents:rename', (_e, index, id, name) => {
    const dir = store.list()[index];
    if (!dir || typeof name !== 'string') return false;
    setName(dir, id, name);
    return true;
  });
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
