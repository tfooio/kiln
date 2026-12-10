// Reads the two log files of each project folder. Nothing else is ever opened.
const fs = require('node:fs');
const path = require('node:path');

const LOG_FILES = { tasks: 'tasks.jsonl', assets: 'asset-experiments.jsonl' };

// Returns { rows, skipped }; rows is null when the file cannot be read.
function readJsonl(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return { rows: null, skipped: 0 };
  }
  const rows = [];
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const obj = JSON.parse(line);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) rows.push(obj);
      else skipped++;
    } catch {
      skipped++;
    }
  }
  return { rows, skipped };
}

function loadProject(dir, name = path.basename(dir)) {
  const project = { name, path: dir, tasks: [], assets: [], skipped: {}, missing: [] };
  for (const [key, filename] of Object.entries(LOG_FILES)) {
    const { rows, skipped } = readJsonl(path.join(dir, 'logs', filename));
    if (rows === null) project.missing.push(filename);
    project[key] = rows || [];
    project.skipped[key] = skipped;
  }
  return project;
}

function loadAll(dirs) {
  const seen = {};
  return dirs.map((dir) => {
    const base = path.basename(dir) || dir;
    seen[base] = (seen[base] || 0) + 1;
    return loadProject(dir, seen[base] === 1 ? base : `${base} (${seen[base]})`);
  });
}

module.exports = { readJsonl, loadProject, loadAll, LOG_FILES };
