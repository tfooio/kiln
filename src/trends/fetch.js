// Reads Roblox's public chart, search and game-detail endpoints. Main process only. No cookies, no login, two allowed hosts.
const crypto = require('node:crypto');

const HOSTS = new Set(['apis.roblox.com', 'games.roblox.com']);
const UA = 'Kiln/0.2 (Roblox trends reader)';
const CHARTS = ['top-trending', 'up-and-coming', 'top-playing-now'];
const SORT_OK = /^[a-z0-9-]{1,40}$/;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const str = (v, n = 120) => (typeof v === 'string' ? v.slice(0, n) : null);

function makeGet(fetchImpl = globalThis.fetch, timeoutMs = 12000) {
  return async function get(url) {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !HOSTS.has(u.hostname)) throw new Error(`blocked host ${u.hostname}`);
    const res = await fetchImpl(url, { headers: { 'user-agent': UA, accept: 'application/json' }, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 429) { const e = new Error('rate limited'); e.rateLimited = true; throw e; }
    if (!res.ok) throw new Error(`http ${res.status}`);
    return res.json();
  };
}

const game = (g) => {
  const id = num(g?.universeId);
  if (id === null) return null;
  return { id, place: num(g.rootPlaceId), name: str(g.name) || '', players: num(g.playerCount) ?? 0, up: num(g.totalUpVotes) ?? 0, down: num(g.totalDownVotes) ?? 0, genre: str(g.genreL1, 60) || 'Unknown' };
};

function createReader(opts = {}) {
  const get = makeGet(opts.fetchImpl, opts.timeoutMs);
  const session = () => crypto.randomUUID();
  return {
    async chart(sortId) {
      if (!SORT_OK.test(sortId)) throw new Error('bad chart id');
      const d = await get(`https://apis.roblox.com/explore-api/v1/get-sort-content?sessionId=${session()}&sortId=${sortId}&device=computer&country=all`);
      return (Array.isArray(d?.games) ? d.games : []).map(game).filter(Boolean);
    },
    async search(phrase) {
      const q = String(phrase).trim().slice(0, 40);
      if (!q) return [];
      const d = await get(`https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(q)}&sessionId=${session()}&pageType=all`);
      const out = [];
      for (const grp of Array.isArray(d?.searchResults) ? d.searchResults : []) {
        if (grp?.contentGroupType !== 'Game') continue;
        for (const c of Array.isArray(grp.contents) ? grp.contents : []) { const g = game(c); if (g) out.push(g); }
      }
      return out;
    },
    // ids -> Map(id -> { created, updated, visits, favorites, creatorId })
    async details(ids) {
      const out = new Map();
      const list = [...new Set(ids.filter((x) => Number.isInteger(x)))];
      for (let i = 0; i < list.length; i += 30) {
        const d = await get(`https://games.roblox.com/v1/games?universeIds=${list.slice(i, i + 30).join(',')}`);
        for (const g of Array.isArray(d?.data) ? d.data : []) {
          const id = num(g?.id); if (id === null) continue;
          out.set(id, { created: str(g.created, 40), updated: str(g.updated, 40), visits: num(g.visits), favorites: num(g.favoritedCount), creatorId: num(g?.creator?.id) });
        }
      }
      return out;
    },
  };
}

module.exports = { createReader, makeGet, CHARTS, HOSTS };
