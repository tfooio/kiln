// One refresh: charts + tracked phrases + details for new games. At most one run per interval; backs off after errors.
const MIN_GAP = 30 * 60 * 1000;

function createCollector({ reader, history, getPhrases, now = Date.now, gap = MIN_GAP }) {
  let last = 0; let failures = 0; let nextOk = 0; let lastError = null; let running = false;
  const known = new Set(); // universe ids whose details were already stored this session
  return {
    status: () => ({ last, failures, lastError, nextAt: Math.max(last + gap, nextOk) }),
    async refresh(force = false) {
      const t = now();
      if (running || (!force && (t < last + gap || t < nextOk))) return { ran: false };
      running = true;
      try {
        const snap = { ts: t, charts: {}, phrases: {}, details: {} };
        for (const id of ['top-trending', 'up-and-coming', 'top-playing-now']) snap.charts[id] = await reader.chart(id);
        for (const p of getPhrases().slice(0, 20)) snap.phrases[p] = await reader.search(p);
        const ids = new Set();
        for (const list of [...Object.values(snap.charts), ...Object.values(snap.phrases)]) for (const g of list) if (!known.has(g.id)) ids.add(g.id);
        const det = await reader.details([...ids]);
        for (const [id, d] of det) { snap.details[id] = d; known.add(id); }
        history.append(snap); history.prune();
        last = t; failures = 0; lastError = null;
        return { ran: true, games: ids.size };
      } catch (e) {
        failures += 1; lastError = e.message;
        nextOk = t + Math.min(6 * 3600000, (e.rateLimited ? 15 : 2) * 60000 * 2 ** Math.min(failures, 6));
        return { ran: true, error: e.message };
      } finally { running = false; }
    },
  };
}

module.exports = { createCollector, MIN_GAP };
