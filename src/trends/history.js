// Snapshots on disk: <dir>/YYYY-MM-DD.jsonl, one line per refresh: { ts, charts: {sortId: [game...]}, phrases: {phrase: [game...]}, details: {id: {...}} }
const fs = require('node:fs');
const path = require('node:path');

const KEEP_DAYS = 30;
const dayName = (ms) => new Date(ms).toISOString().slice(0, 10);

function createHistory(dir, now = Date.now) {
  const files = () => { try { return fs.readdirSync(dir).filter((f) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f)).sort(); } catch { return []; } };
  return {
    append(snapshot) {
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(path.join(dir, dayName(snapshot.ts) + '.jsonl'), JSON.stringify(snapshot) + '\n');
    },
    prune() {
      const cutoff = dayName(now() - KEEP_DAYS * 86400000);
      for (const f of files()) if (f.slice(0, 10) < cutoff) { try { fs.rmSync(path.join(dir, f)); } catch { /* ignore */ } }
    },
    clear() { for (const f of files()) { try { fs.rmSync(path.join(dir, f)); } catch { /* ignore */ } } },
    // All readable snapshots, oldest first. Corrupt lines are skipped.
    readAll() {
      const out = [];
      for (const f of files()) {
        let text = ''; try { text = fs.readFileSync(path.join(dir, f), 'utf8'); } catch { continue; }
        for (const l of text.split('\n')) { if (!l) continue; try { const s = JSON.parse(l); if (typeof s.ts === 'number') out.push(s); } catch { /* skip */ } }
      }
      return out.sort((a, b) => a.ts - b.ts);
    },
  };
}

module.exports = { createHistory, KEEP_DAYS };
