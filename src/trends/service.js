// Ties settings, collector, history and metrics together. Nothing is requested unless the user turned Trends on.
const fs = require('node:fs');
const path = require('node:path');
const { createHistory } = require('./history');
const { createCollector } = require('./collect');
const { compute } = require('./metrics');

const DEFAULT_PHRASES = ['throw', 'pixel', '2d', 'obby'];
const clean = (o = {}) => ({
  enabled: o.enabled === true,
  ceiling: Number.isFinite(o.ceiling) && o.ceiling >= 100 && o.ceiling <= 1e7 ? Math.round(o.ceiling) : 25000,
  phrases: (Array.isArray(o.phrases) ? o.phrases : DEFAULT_PHRASES).map((p) => String(p).trim().toLowerCase().slice(0, 40)).filter(Boolean).filter((p, i, a) => a.indexOf(p) === i).slice(0, 20),
});

function createTrends({ dir, reader, now = Date.now }) {
  const file = path.join(dir, 'trends-settings.json');
  let cur; try { cur = clean(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { cur = clean(); }
  const history = createHistory(path.join(dir, 'trends'), now);
  const collector = createCollector({ reader, history, getPhrases: () => cur.phrases, now });
  const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(cur, null, 2)); };
  return {
    settings: () => cur,
    set(patch) { cur = clean({ ...cur, ...patch }); save(); return cur; },
    tick: () => (cur.enabled ? collector.refresh() : Promise.resolve({ ran: false })),
    refreshNow: () => (cur.enabled ? collector.refresh(true) : Promise.resolve({ ran: false })),
    clear: () => history.clear(),
    view() {
      const st = collector.status();
      const base = { enabled: cur.enabled, phrases: cur.phrases, ceiling: cur.ceiling, status: st };
      if (!cur.enabled) return base;
      return { ...base, result: compute(history.readAll(), { now: now(), phraseList: cur.phrases, ceiling: cur.ceiling }) };
    },
  };
}

module.exports = { createTrends, clean };
