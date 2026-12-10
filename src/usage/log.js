// usage.jsonl: one line per status-line refresh that carried rate limits. Holds only times and the two windows.
const fs = require('node:fs');
const path = require('node:path');

const ROTATE = 2 * 1024 * 1024;
const KEEP_MS = 35 * 24 * 3600 * 1000;

const pct = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : null);
const secs = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const win = (w) => (w && typeof w === 'object' && pct(w.used_percentage) !== null ? { pct: pct(w.used_percentage), resets: secs(w.resets_at) } : null);

// Status line payload -> allowlisted reading, or null when it has no rate limits.
function readingFrom(payload, nowMs = Date.now()) {
  const rl = payload && typeof payload === 'object' ? payload.rate_limits : null;
  if (!rl || typeof rl !== 'object') return null;
  const five = win(rl.five_hour); const week = win(rl.seven_day);
  return five || week ? { ts: nowMs, five, week } : null;
}

function append(file, reading) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try { if (fs.statSync(file).size > ROTATE) fs.renameSync(file, file + '.1'); } catch { /* none yet */ }
  fs.appendFileSync(file, JSON.stringify(reading) + '\n');
}

function readAll(file, nowMs = Date.now()) {
  let text = '';
  for (const f of [file + '.1', file]) { try { text += fs.readFileSync(f, 'utf8') + '\n'; } catch { /* missing */ } }
  const out = [];
  for (const l of text.split('\n')) {
    if (!l.trim()) continue;
    try { const r = JSON.parse(l); if (typeof r.ts === 'number' && nowMs - r.ts < KEEP_MS) out.push({ ts: r.ts, five: win2(r.five), week: win2(r.week) }); } catch { /* skip */ }
  }
  return out.sort((a, b) => a.ts - b.ts);
}
const win2 = (w) => (w && typeof w.pct === 'number' ? { pct: pct(w.pct), resets: secs(w.resets) } : null);

module.exports = { readingFrom, append, readAll };
