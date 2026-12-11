// Read-only check of the Claude-to-Studio setup. Returns booleans only; no paths or file contents leave this module.
const fs = require('node:fs');
const path = require('node:path');

const PLUGINS = { rojo: /rojo/i, vfx: /vfx studio/i, eclipse: /eclipse/i, framewisp: /framewisp/i, moon: /moon\s*animator/i };
const norm = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

// default.project.json at the top, or one folder down (many people keep several games under games/<name>/).
function hasProjectFile(dir, exists, readdir) {
  const f = 'default.project.json'; const skip = new Set(['node_modules', '.git', '.claude']);
  if (exists(path.join(dir, f))) return true;
  const subs = (d) => { try { return readdir(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !skip.has(e.name)).slice(0, 60).map((e) => path.join(d, e.name)); } catch { return []; } };
  return subs(dir).some((d) => exists(path.join(d, f)) || (path.basename(d) === 'games' && subs(d).some((g) => exists(path.join(g, f)))));
}

function check({ home, localAppData, projectDir, pathDirs = [], exists = fs.existsSync, readdir = fs.readdirSync, read = (f) => fs.readFileSync(f, 'utf8') }) {
  const safe = (fn, dflt) => { try { return fn(); } catch { return dflt; } };
  const rojoBins = [path.join(home, '.rokit', 'bin', 'rojo.exe'), path.join(home, '.aftman', 'bin', 'rojo.exe'), ...pathDirs.map((d) => path.join(d, 'rojo.exe'))];
  const files = safe(() => readdir(path.join(localAppData, 'Roblox', 'Plugins')), []);
  const plugins = Object.fromEntries(Object.entries(PLUGINS).map(([k, re]) => [k, files.some((f) => re.test(f))]));
  const known = (servers) => Object.keys(servers || {}).some((k) => k.toLowerCase() === 'roblox_studio');
  const cfg = safe(() => JSON.parse(read(path.join(home, '.claude.json'))), {});
  const proj = Object.entries(cfg.projects || {}).find(([k]) => projectDir && norm(k) === norm(projectDir))?.[1];
  const mcpJson = projectDir ? safe(() => JSON.parse(read(path.join(projectDir, '.mcp.json'))).mcpServers, {}) : {};
  const toolFile = projectDir && ['rokit.toml', 'aftman.toml', 'foreman.toml'].some((f) => exists(path.join(projectDir, f)) && safe(() => /rojo/i.test(read(path.join(projectDir, f))), false));
  return {
    rojo: rojoBins.some((p) => exists(p)),
    rojoPlugin: plugins.rojo,
    rojoProject: Boolean(projectDir) && hasProjectFile(projectDir, exists, readdir),
    rojoPinned: Boolean(toolFile),
    studioMcp: exists(path.join(localAppData, 'Roblox', 'mcp.bat')),
    claudeKnows: known(cfg.mcpServers) || known(proj?.mcpServers) || known(mcpJson),
    plugins,
  };
}

module.exports = { check };
