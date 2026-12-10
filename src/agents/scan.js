// Watches Claude Code transcripts and reports which sessions and subagents are working or done.
// Read-only. Reads appended bytes only, so a 40 MB transcript is read once.
const fs = require('node:fs');
const path = require('node:path');
const { emptyState, fold, parseLine, totals } = require('./parse');
const { loadAreas, assignArea, UNSORTED } = require('./areas');
const { loadNames } = require('./names');

const DAY = 24 * 3600 * 1000;
const MAX_FILE = 300 * 1024 * 1024;
const CHUNK = 1 << 20;
const norm = (p) => String(p).replace(/\\/g, '/').toLowerCase().replace(/\/$/, '');

function readAppended(f) {
  let fd;
  try { fd = fs.openSync(f.path, 'r'); } catch { return false; }
  try {
    const size = fs.fstatSync(fd).size;
    if (size < f.offset) { f.offset = 0; f.carry = Buffer.alloc(0); f.state = emptyState(); } // truncated or replaced
    if (size > MAX_FILE) return false;
    const buf = Buffer.allocUnsafe(CHUNK);
    let pos = f.offset + f.carry.length;
    while (pos < size) {
      const n = fs.readSync(fd, buf, 0, Math.min(CHUNK, size - pos), pos);
      if (n <= 0) break;
      pos += n;
      const data = Buffer.concat([f.carry, buf.subarray(0, n)]);
      const cut = data.lastIndexOf(10); // only complete lines; a half-written last line waits for the next read
      if (cut < 0) { f.carry = data; continue; }
      for (const line of data.subarray(0, cut).toString('utf8').split('\n')) if (line.trim()) fold(f.state, parseLine(line));
      f.offset += cut + 1;
      f.carry = data.subarray(cut + 1);
    }
    return true;
  } finally { fs.closeSync(fd); }
}

function readMeta(f) {
  try {
    const m = JSON.parse(fs.readFileSync(f.metaPath, 'utf8'));
    f.meta = { type: typeof m.agentType === 'string' ? m.agentType.slice(0, 60) : null, task: typeof m.description === 'string' ? m.description.slice(0, 160) : null,
      model: typeof m.model === 'string' ? m.model.slice(0, 80) : null, finished: typeof m.finished === 'boolean' ? m.finished : null };
  } catch { /* not written yet */ }
}

function createScanner({ claudeDir, getProjects, now = Date.now, hooks = null, windowMs = DAY, liveMs = 15000, rediscoverMs = 10000 }) {
  const files = new Map();
  const history = new Map();
  let lastDiscover = -Infinity;

  function discover() {
    const root = path.join(claudeDir, 'projects');
    let dirs = [];
    try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { return; }
    const cutoff = now() - windowMs;
    const add = (p, kind, id, sessionId, metaPath) => {
      if (files.has(p)) return;
      try { if (fs.statSync(p).mtimeMs < cutoff) return; } catch { return; }
      files.set(p, { path: p, kind, id, sessionId, metaPath, offset: 0, carry: Buffer.alloc(0), state: emptyState(), meta: null, mtimeMs: 0 });
    };
    for (const d of dirs) {
      const pdir = path.join(root, d.name);
      let entries = [];
      try { entries = fs.readdirSync(pdir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (e.isFile() && e.name.endsWith('.jsonl')) add(path.join(pdir, e.name), 'session', e.name.slice(0, -6), e.name.slice(0, -6));
        else if (e.isDirectory()) {
          const sub = path.join(pdir, e.name, 'subagents');
          let subs = [];
          try { subs = fs.readdirSync(sub); } catch { continue; }
          for (const s of subs) if (/^agent-.+\.jsonl$/.test(s)) add(path.join(sub, s), 'subagent', s.slice(0, -6), e.name, path.join(sub, s.replace(/\.jsonl$/, '.meta.json')));
        }
      }
    }
  }

  function tick() {
    if (now() - lastDiscover >= rediscoverMs) { discover(); lastDiscover = now(); }
    for (const [p, f] of files) {
      let st;
      try { st = fs.statSync(p); } catch { files.delete(p); continue; }
      const grew = st.size !== f.offset + f.carry.length || st.mtimeMs !== f.mtimeMs;
      f.mtimeMs = st.mtimeMs;
      if (grew) readAppended(f);
      if (f.kind === 'subagent' && (!f.meta || f.meta.finished !== true)) readMeta(f);
    }
    const snap = snapshot();
    getProjects().forEach((_, i) => {
      const h = history.get(i) || [];
      h.push(snap.filter((a) => a.projectIndex === i && a.status === 'working').length);
      history.set(i, h.slice(-30));
    });
  }

  function status(f) {
    const age = now() - f.mtimeMs;
    if (f.kind === 'subagent') {
      if (hooks?.agentDone(f.id.replace(/^agent-/, ''))) return 'done';
      if (f.meta?.finished === true) return 'done';
      if (f.meta?.finished === false) return age > 30 * 60 * 1000 ? 'idle' : 'working';
      return age < liveMs ? 'working' : 'done';
    }
    const h = hooks?.session(f.id);
    if (h === 'working') return age > 10 * 60 * 1000 ? 'idle' : 'working';
    if (h === 'idle' || h === 'ended') return 'idle';
    return age < liveMs ? 'working' : 'idle';
  }

  function snapshot() {
    const projects = getProjects().map((p) => ({ dir: p, key: norm(p) }));
    const cutoff = now() - windowMs;
    const perProject = new Map();
    const ctx = (i) => {
      if (!perProject.has(i)) perProject.set(i, { areas: loadAreas(projects[i].dir), names: loadNames(projects[i].dir) });
      return perProject.get(i);
    };
    const out = [];
    for (const f of files.values()) {
      if (f.mtimeMs < cutoff || !f.state.cwd) continue;
      const cwd = norm(f.state.cwd);
      let idx = -1;
      projects.forEach((p, i) => { if ((cwd === p.key || cwd.startsWith(p.key + '/')) && (idx < 0 || p.key.length > projects[idx].key.length)) idx = i; });
      if (idx < 0) continue;
      const { areas, names } = ctx(idx);
      const area = assignArea(f.state.files, projects[idx].dir, areas);
      const type = f.kind === 'subagent' ? f.meta?.type || 'subagent' : 'main';
      const fallback = area !== UNSORTED ? `${area} Agent` : f.kind === 'subagent' ? type : 'Main session';
      const t = totals(f.state);
      out.push({
        id: f.id, kind: f.kind, type, area, name: names[f.id]?.name || fallback, renamed: Boolean(names[f.id]),
        task: (f.kind === 'subagent' ? f.meta?.task : f.state.title) || null,
        model: f.meta?.model || f.state.model || null, status: status(f), projectIndex: idx,
        startedAt: f.state.first, lastActiveAt: new Date(f.mtimeMs).toISOString(),
        tokensIn: t.input + t.cacheCreate, tokensOut: t.output, cacheRead: t.cacheRead, files: f.state.files.size,
      });
    }
    return out;
  }

  return { tick, snapshot, history: (i) => history.get(i) || [], tracked: () => files.size };
}

module.exports = { createScanner };
