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
  remote: { url: typeof o.remote?.url === 'string' && /^https:\/\/[^\s]+$/.test(o.remote.url.trim()) ? o.remote.url.trim().replace(/\/+$/, '').slice(0, 200) : '', token: typeof o.remote?.token === 'string' ? o.remote.token.trim().slice(0, 200) : '' },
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
    // Pull snapshots from the user's own collector Worker. Pages of 20, newest ts last; duplicates by ts are skipped.
    async sync(fetchImpl = globalThis.fetch) {
      const r = cur.remote; if (!cur.enabled || !r.url || !r.token) return { ok: false, error: 'Turn on Trends and enter the collector URL and token first.' };
      const have = new Set(history.readAll().map((x) => x.ts)); let since = Math.max(0, ...have); let added = 0;
      try {
        for (let page = 0; page < 20; page++) {
          const res = await fetchImpl(`${r.url}/snapshots?since=${since}`, { headers: { authorization: `Bearer ${r.token}` }, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(20000) });
          if (!res.ok) return { ok: false, error: res.status === 401 ? 'The collector refused the token.' : `The collector answered ${res.status}.`, added };
          const d = await res.json(); const list = Array.isArray(d?.snapshots) ? d.snapshots : [];
          for (const x of list) {
            if (!x || !Number.isFinite(x.ts) || typeof x.charts !== 'object' || !x.charts || JSON.stringify(x).length > 2e6) continue;
            since = Math.max(since, x.ts);
            if (!have.has(x.ts)) { history.append({ ts: x.ts, charts: x.charts, phrases: x.phrases && typeof x.phrases === 'object' ? x.phrases : {}, details: x.details && typeof x.details === 'object' ? x.details : {} }); have.add(x.ts); added++; }
          }
          if (!d?.more || !list.length) break;
        }
        return { ok: true, added };
      } catch (e) { return { ok: false, error: 'Could not reach the collector.', added }; }
    },
    view() {
      const st = collector.status();
      const base = { enabled: cur.enabled, remote: { url: cur.remote.url, hasToken: Boolean(cur.remote.token) }, phrases: cur.phrases, ceiling: cur.ceiling, status: st };
      if (!cur.enabled) return base;
      return { ...base, result: compute(history.readAll(), { now: now(), phraseList: cur.phrases, ceiling: cur.ceiling }) };
    },
  };
}

module.exports = { createTrends, clean };
