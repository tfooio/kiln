// Export and import of a setup. Nothing in a pack is ever run as written: entries are validated into a fixed shape and
// turned into `claude` arguments by install.js. Commands, paths and secrets never travel in a pack.
const catalog = require('./catalog.json').entries;

const PLUGIN = /^[a-z0-9][a-z0-9._-]{0,63}@[a-z0-9][a-z0-9._-]{0,63}$/i;
const NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const GITHUB = /^[a-z0-9][\w.-]{0,38}\/[\w.-]{1,100}$/i;
const GITURL = /^https:\/\/[a-z0-9.-]+\/[\w./-]+(\.git)?$/i;
const HTTPS = /^https:\/\/[a-z0-9.-]+(:\d+)?\/[^\s"'`<>\\]{0,300}$/i;
const byId = new Map(catalog.map((e) => [e.id, e]));

const sourceOk = (s) => typeof s === 'string' && (GITHUB.test(s) || GITURL.test(s));

// Installed plugins -> pack. Private or local-only things are left out; catalog items are written by id only.
function buildPack({ plugins, marketplaces }) {
  const out = [];
  for (const id of plugins) {
    const hit = catalog.find((e) => e.plugin === id);
    if (hit) { out.push({ catalog: hit.id }); continue; }
    const [, mk] = id.split('@');
    const src = marketplaces[mk];
    if (PLUGIN.test(id) && sourceOk(src)) out.push({ plugin: id, marketplace: { name: mk, source: src } });
  }
  return { kiln: 'toolkit', version: 1, entries: out };
}

// Untrusted file text -> { items, rejected }. items are { key, kind, label, source, reviewed, entry }.
function readPack(text) {
  let d;
  try { d = JSON.parse(text); } catch { return { items: [], rejected: ['That file is not valid JSON.'] }; }
  if (!d || d.kiln !== 'toolkit' || !Array.isArray(d.entries)) return { items: [], rejected: ['That is not a Kiln setup file.'] };
  const items = []; const rejected = []; const seen = new Set();
  for (const e of d.entries.slice(0, 200)) {
    if (e && typeof e.catalog === 'string') {
      const c = byId.get(e.catalog);
      if (!c) { rejected.push(`Unknown catalog item "${String(e.catalog).slice(0, 40)}".`); continue; }
      if (!seen.has(c.id)) { seen.add(c.id); items.push({ key: c.id, kind: c.kind, label: c.name, source: c.kind === 'plugin' ? c.marketplace.source : c.kind === 'skills' ? `github.com/${c.repo}` : c.mcp.url, reviewed: true, entry: c }); }
    } else if (e && typeof e.plugin === 'string' && PLUGIN.test(e.plugin) && e.marketplace && NAME.test(String(e.marketplace.name)) && sourceOk(e.marketplace.source) && e.plugin.endsWith('@' + e.marketplace.name)) {
      if (seen.has(e.plugin)) continue; seen.add(e.plugin);
      const known = catalog.find((c) => c.plugin === e.plugin);
      if (known) { items.push({ key: known.id, kind: 'plugin', label: known.name, source: known.marketplace.source, reviewed: true, entry: known }); continue; }
      items.push({ key: e.plugin, kind: 'plugin', label: e.plugin, source: e.marketplace.source, reviewed: false, entry: { id: e.plugin, kind: 'plugin', name: e.plugin, plugin: e.plugin, marketplace: { name: e.marketplace.name, source: e.marketplace.source } } });
    } else if (e && e.mcp && typeof e.mcp === 'object' && e.mcp.transport === 'http' && NAME.test(String(e.mcp.name)) && HTTPS.test(String(e.mcp.url))) {
      const key = 'mcp:' + e.mcp.name; if (seen.has(key)) continue; seen.add(key);
      items.push({ key, kind: 'mcp', label: e.mcp.name, source: e.mcp.url, reviewed: false, entry: { id: key, kind: 'mcp', name: e.mcp.name, mcp: { name: e.mcp.name, transport: 'http', url: e.mcp.url } } });
    } else rejected.push('Skipped an entry that is not a plain plugin or web (https) MCP server. Kiln never imports commands or local paths.');
  }
  return { items, rejected };
}

module.exports = { buildPack, readPack, catalog, byId, PLUGIN, NAME };
