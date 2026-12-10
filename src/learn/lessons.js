// Lessons live in <project>/.workbench/lessons.json. Nothing here runs code from a lesson; text is stored and shown as plain text.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CAP = 12; const KEEP_REJECTED = 200;
const fileOf = (dir) => path.join(dir, '.workbench', 'lessons.json');

function read(dir) {
  try { const d = JSON.parse(fs.readFileSync(fileOf(dir), 'utf8')); return { lessons: Array.isArray(d.lessons) ? d.lessons : [], undo: d.undo || null, mtime: fs.statSync(fileOf(dir)).mtimeMs }; }
  catch { return { lessons: [], undo: null, mtime: 0 }; }
}

function write(dir, state, expectMtime) {
  const f = fileOf(dir);
  if (expectMtime !== undefined && fs.existsSync(f) && fs.statSync(f).mtimeMs !== expectMtime) return { ok: false, conflict: true };
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const keep = state.lessons.filter((l) => l.status !== 'rejected').concat(state.lessons.filter((l) => l.status === 'rejected').slice(-KEEP_REJECTED));
  const tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify({ lessons: keep, undo: state.undo }, null, 2)); fs.renameSync(tmp, f);
  return { ok: true };
}

const active = (lessons, area) => lessons.filter((l) => l.area === area && l.status === 'accepted');

function addProposals(dir, proposals) {
  const s = read(dir);
  for (const p of proposals) s.lessons.push({ id: crypto.randomUUID(), area: p.area, text: p.text, kind: p.kind, evidence: p.evidence, status: 'new', ts: Date.now() });
  return write(dir, s, s.mtime || undefined);
}

// action: accept | reject | retire | edit (needs text). Returns { ok, error?, conflict?, needsRetire? }
function act(dir, id, action, text) {
  const s = read(dir); const l = s.lessons.find((x) => x.id === id);
  if (!l) return { ok: false, error: 'Unknown lesson.' };
  s.undo = { id, status: l.status, text: l.text, ts: Date.now() };
  if (action === 'accept') {
    if (active(s.lessons, l.area).length >= CAP) return { ok: false, needsRetire: true, error: `${l.area} already has ${CAP} active lessons. Retire one first.` };
    l.status = 'accepted'; l.acceptedAt = Date.now();
  } else if (action === 'reject') l.status = 'rejected';
  else if (action === 'retire') { l.status = 'retired'; l.retiredAt = Date.now(); }
  else if (action === 'edit') { const t = String(text ?? '').replace(/\s+/g, ' ').trim(); if (t.length < 8 || t.length > 200) return { ok: false, error: 'A lesson must be 8 to 200 characters.' }; l.text = t; }
  else return { ok: false, error: 'Unknown action.' };
  return { ...write(dir, s, s.mtime), area: l.area };
}

function acceptAll(dir, area) {
  const s = read(dir); const touched = new Set(); let skipped = 0;
  for (const l of s.lessons) {
    if (l.status !== 'new' || (area && l.area !== area)) continue;
    if (active(s.lessons, l.area).length >= CAP) { skipped++; continue; }
    l.status = 'accepted'; l.acceptedAt = Date.now(); touched.add(l.area);
  }
  s.undo = null;
  return { ...write(dir, s, s.mtime), areas: [...touched], skipped };
}

function undo(dir) {
  const s = read(dir); if (!s.undo) return { ok: false, error: 'Nothing to undo.' };
  const l = s.lessons.find((x) => x.id === s.undo.id); if (!l) return { ok: false, error: 'Nothing to undo.' };
  l.status = s.undo.status; l.text = s.undo.text; const area = l.area; s.undo = null;
  return { ...write(dir, s, s.mtime), area };
}

module.exports = { read, addProposals, act, acceptAll, undo, active, CAP };
