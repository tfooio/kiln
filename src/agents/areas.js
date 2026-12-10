// Game areas from <project>/.workbench/areas.json: { "areas": [{ "name": "UI", "globs": ["src/ui/**"] }] }
const fs = require('node:fs');
const path = require('node:path');

const UNSORTED = 'Unsorted';
const norm = (p) => p.replace(/\\/g, '/').toLowerCase();

function globToRegExp(glob) {
  let re = '';
  const g = norm(glob).replace(/^\.\//, '');
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') { re += '.*'; i++; if (g[i + 1] === '/') i++; }
    else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

function loadAreas(projectDir) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(path.join(projectDir, '.workbench', 'areas.json'), 'utf8')); } catch { return []; }
  if (!raw || !Array.isArray(raw.areas)) return [];
  return raw.areas
    .filter((a) => a && typeof a.name === 'string' && a.name.trim() && Array.isArray(a.globs))
    .map((a) => ({ name: a.name.trim().slice(0, 40), tests: a.globs.filter((g) => typeof g === 'string').map(globToRegExp) }));
}

// files: Map<absPath, {count, seq}>. The area with the most touched files wins; ties go to the most recent touch.
function assignArea(files, projectDir, areas) {
  const root = norm(projectDir).replace(/\/$/, '') + '/';
  const score = new Map();
  for (const [abs, info] of files) {
    const p = norm(abs);
    if (!p.startsWith(root)) continue;
    const rel = p.slice(root.length);
    const area = areas.find((a) => a.tests.some((t) => t.test(rel)));
    if (!area) continue;
    const s = score.get(area.name) || { n: 0, seq: 0 };
    score.set(area.name, { n: s.n + 1, seq: Math.max(s.seq, info.seq) });
  }
  let best = null;
  for (const [name, s] of score) if (!best || s.n > best.n || (s.n === best.n && s.seq > best.seq)) best = { name, ...s };
  return best ? best.name : UNSORTED;
}

module.exports = { loadAreas, assignArea, globToRegExp, UNSORTED };
