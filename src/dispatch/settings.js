// Per-project dispatch settings, kept in Kiln's own data folder (never in the game repo): { "<project dir>": { enabled, mode } }
const fs = require('node:fs');
const path = require('node:path');

const key = (dir) => path.resolve(dir).toLowerCase();

function createDispatchSettings(file) {
  let all = {};
  try { all = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* first run */ }
  const save = () => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(all, null, 2)); };
  return {
    get(dir) { const s = all[key(dir)] || {}; return { enabled: true, mode: s.mode === 'edit' ? 'edit' : 'plan' }; }, // sending a task is always allowed; only Edit mode needs a confirmation
    set(dir, patch) {
      const cur = this.get(dir);
      all[key(dir)] = { mode: patch.mode === undefined ? cur.mode : patch.mode === 'edit' ? 'edit' : 'plan' };
      save();
      return this.get(dir);
    },
  };
}

module.exports = { createDispatchSettings };
