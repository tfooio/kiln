// Reads what is installed. Only names are extracted; nothing else from these files is kept.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const cache = new Map(); // file -> { mtime, value }
function readJson(file, pick) {
  try {
    const m = fs.statSync(file).mtimeMs;
    const c = cache.get(file);
    if (c && c.mtime === m) return c.value;
    const value = pick(JSON.parse(fs.readFileSync(file, 'utf8')));
    cache.set(file, { mtime: m, value });
    return value;
  } catch { return pick({}); }
}

const keys = (o) => (o && typeof o === 'object' ? Object.keys(o) : []);

function readState(configDir = path.join(os.homedir(), '.claude'), homeJson = path.join(os.homedir(), '.claude.json')) {
  const plugins = readJson(path.join(configDir, 'plugins', 'installed_plugins.json'), (d) => keys(d.plugins));
  const enabled = readJson(path.join(configDir, 'settings.json'), (d) => Object.entries(d.enabledPlugins || {}).filter(([, v]) => v === true).map(([k]) => k));
  const marketplaces = readJson(path.join(configDir, 'plugins', 'known_marketplaces.json'), (d) => {
    const m = {};
    for (const [k, v] of Object.entries(d || {})) { const s = v && v.source; if (s) m[k] = s.repo || s.url || null; }
    return m;
  });
  const mcp = new Set([...readJson(homeJson, (d) => keys(d.mcpServers)), ...readJson(path.join(configDir, 'mcp.json'), (d) => keys(d.mcpServers || d))]);
  let skills = [];
  try { skills = fs.readdirSync(path.join(configDir, 'skills')).filter((n) => !n.startsWith('.')).sort(); } catch { /* none */ }
  let skillpacks = {}; try { skillpacks = JSON.parse(fs.readFileSync(path.join(configDir, 'skills', '.kiln-skillpacks.json'), 'utf8')) || {}; } catch { /* none installed by Kiln */ }
  return { plugins, enabled, marketplaces, mcp: [...mcp], skills, skillpacks };
}

const statusOf = (entry, st) => (entry.kind === 'skills'
  ? ((st.skillpacks?.[entry.id] || []).some((n) => st.skills.includes(n)) ? 'installed' : 'missing')
  : entry.kind === 'mcp'
  ? (st.mcp.includes(entry.mcp.name) ? 'installed' : 'missing')
  : st.plugins.includes(entry.plugin) ? (st.enabled.includes(entry.plugin) ? 'installed' : 'disabled') : 'missing');

module.exports = { readState, statusOf };
