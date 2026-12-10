// Per-agent renames, shared with teammates through the game repo: <project>/.workbench/agent-names.json
const fs = require('node:fs');
const path = require('node:path');

const THIRTY_DAYS = 30 * 24 * 3600 * 1000;
const file = (dir) => path.join(dir, '.workbench', 'agent-names.json');

function loadNames(dir) {
  try {
    const n = JSON.parse(fs.readFileSync(file(dir), 'utf8')).names;
    return n && typeof n === 'object' && !Array.isArray(n) ? n : {};
  } catch { return {}; }
}

const clean = (s) => String(s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

// An empty name removes the rename. Entries older than 30 days are dropped on every write.
function setName(dir, id, name, now = Date.now()) {
  if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id)) throw new Error('bad agent id');
  const names = loadNames(dir);
  for (const [k, v] of Object.entries(names)) if (!v || typeof v.ts !== 'number' || now - v.ts > THIRTY_DAYS) delete names[k];
  const c = clean(name ?? '');
  if (c) names[id] = { name: c, ts: now }; else delete names[id];
  const f = file(dir);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ names }, null, 2));
  fs.renameSync(tmp, f);
  return names;
}

module.exports = { loadNames, setName };
