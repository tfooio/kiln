// Pure maths over stored snapshots. Everything is derived; nothing here touches the network or disk.
const { tokens, key } = require('./names');

const H = 3600 * 1000; const DAY = 24 * H;

function latestOf(snaps) { return snaps.length ? snaps[snaps.length - 1] : null; }

// The snapshot closest to `target`, within `tol` of it; null when none qualifies.
function nearest(snaps, target, tol = 6 * H) {
  let best = null;
  for (const s of snaps) if (Math.abs(s.ts - target) <= tol && (!best || Math.abs(s.ts - target) < Math.abs(best.ts - target))) best = s;
  return best;
}

function details(snaps) { const m = new Map(); for (const s of snaps) for (const [id, d] of Object.entries(s.details || {})) m.set(Number(id), d); return m; }

function union(snap, chartIds) {
  const m = new Map();
  for (const c of chartIds) for (const g of snap.charts?.[c] || []) if (!m.has(g.id) || m.get(g.id).players < g.players) m.set(g.id, g);
  return m;
}

function genreShare(map) {
  const by = new Map(); let total = 0;
  for (const g of map.values()) { by.set(g.genre, (by.get(g.genre) || 0) + g.players); total += g.players; }
  return { total, genres: [...by.entries()].map(([genre, players]) => ({ genre, players, share: total ? players / total : 0 })).sort((a, b) => b.players - a.players) };
}

const ageDays = (created, now) => (created ? (now - Date.parse(created)) / DAY : null);

function waves(map, det, now) {
  const list = [...map.values()].map((g) => ({ ...g, created: det.get(g.id)?.created || null, creatorId: det.get(g.id)?.creatorId ?? null }));
  const groups = [];
  const byKey = new Map();
  for (const g of list) { const k = key(g.name); if (k.length >= 4) byKey.set(k, [...(byKey.get(k) || []), g]); }
  const used = new Set();
  for (const [k, gs] of byKey) {
    const creators = new Set(gs.map((g) => g.creatorId ?? `n${g.id}`));
    if (gs.length >= 3 && creators.size >= 3) { groups.push({ kind: 'title', label: k, games: gs }); gs.forEach((g) => used.add(g.id)); }
  }
  const rest = list.filter((g) => !used.has(g.id));
  const parent = new Map(rest.map((g) => [g.id, g.id]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const toks = new Map(rest.map((g) => [g.id, new Set(tokens(g.name))]));
  for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) {
    if (rest[i].genre !== rest[j].genre) continue;
    let shared = 0; for (const t of toks.get(rest[i].id)) if (toks.get(rest[j].id).has(t)) shared++;
    if (shared >= 2) parent.set(find(rest[i].id), find(rest[j].id));
  }
  const comp = new Map();
  for (const g of rest) comp.set(find(g.id), [...(comp.get(find(g.id)) || []), g]);
  for (const gs of comp.values()) if (gs.length >= 3 && new Set(gs.map((g) => g.creatorId ?? `n${g.id}`)).size >= 3) {
    const common = [...toks.get(gs[0].id)].filter((t) => gs.every((g) => toks.get(g.id).has(t)));
    groups.push({ kind: 'gameplay', label: common.join(' ') || tokens(gs[0].name).slice(0, 2).join(' '), games: gs });
  }
  return groups.map((w) => {
    const dated = w.games.filter((g) => g.created).sort((a, b) => Date.parse(a.created) - Date.parse(b.created));
    return { kind: w.kind, label: w.label, count: w.games.length, players: w.games.reduce((a, g) => a + g.players, 0),
      original: dated[0]?.name || null, newThisWeek: w.games.filter((g) => ageDays(g.created, now) !== null && ageDays(g.created, now) <= 7).length,
      games: w.games.sort((a, b) => b.players - a.players).map((g) => ({ id: g.id, place: g.place, name: g.name, players: g.players, created: g.created })) };
  }).sort((a, b) => b.newThisWeek - a.newThisWeek || b.players - a.players);
}

// Tracked phrases: size, newness, growth of total players against ~24 h ago, and the early-signal flag with its evidence.
function phrases(snaps, det, now, list, ceiling) {
  const last = latestOf(snaps); const old = nearest(snaps, now - DAY);
  return list.map((p) => {
    const games = last?.phrases?.[p] || [];
    const total = games.reduce((a, g) => a + g.players, 0);
    const prev = old?.phrases?.[p]; const prevTotal = prev ? prev.reduce((a, g) => a + g.players, 0) : null;
    const ages = games.map((g) => ageDays(det.get(g.id)?.created, now));
    const new14 = ages.filter((a) => a !== null && a <= 14).length; const new30 = ages.filter((a) => a !== null && a <= 30).length;
    const biggest = games.reduce((m, g) => Math.max(m, g.players), 0);
    const growth = prevTotal ? (total - prevTotal) / prevTotal : null;
    const series = snaps.filter((s) => s.phrases?.[p]).map((s) => s.phrases[p].reduce((a, g) => a + g.players, 0));
    const early = new30 >= 3 && biggest < ceiling && growth !== null && growth > 0;
    return { phrase: p, games: games.length, players: total, new14, new30, biggest, growth, series: series.slice(-48), early, needsHistory: growth === null,
      score: early ? new30 * growth : 0,
      top: games.slice().sort((a, b) => b.players - a.players).slice(0, 5).map((g) => ({ id: g.id, place: g.place, name: g.name, players: g.players, created: det.get(g.id)?.created || null })) };
  });
}

function compute(snaps, { now = Date.now(), chartIds = ['top-trending', 'up-and-coming', 'top-playing-now'], phraseList = [], ceiling = 25000 } = {}) {
  const last = latestOf(snaps);
  if (!last) return { empty: true };
  const det = details(snaps);
  const nowMap = union(last, chartIds);
  const old = nearest(snaps, now - DAY);
  const oldMap = old ? union(old, chartIds) : null;
  const span = snaps[0] ? last.ts - snaps[0].ts : 0;
  const now_ = genreShare(nowMap); const before = oldMap ? genreShare(oldMap) : null;
  const genres = now_.genres.map((g) => {
    const b = before?.genres.find((x) => x.genre === g.genre);
    return { ...g, deltaShare: before ? g.share - (b?.share || 0) : null, deltaPlayers: b && b.players ? (g.players - b.players) / b.players : null };
  });
  const rows = [...nowMap.values()].map((g) => {
    const prev = oldMap?.get(g.id); const d = det.get(g.id);
    return { id: g.id, place: g.place, name: g.name, genre: g.genre, players: g.players, up: g.up, down: g.down, created: d?.created || null, visits: d?.visits ?? null,
      growth: prev && prev.players >= 50 ? (g.players - prev.players) / prev.players : null, growthAbs: prev ? g.players - prev.players : null };
  });
  const fastestGame = rows.filter((r) => r.growth !== null).sort((a, b) => b.growth - a.growth)[0] || null;
  const newcomers = rows.filter((r) => r.created && (now - Date.parse(r.created)) / DAY <= 14).sort((a, b) => b.players - a.players);
  const w = waves(nowMap, det, now);
  const ph = phrases(snaps, det, now, phraseList, ceiling);
  const rising = genres.filter((g) => g.deltaShare !== null).sort((a, b) => b.deltaShare - a.deltaShare)[0] || null;
  return { empty: false, ts: last.ts, snapshots: snaps.length, historyHours: span / H, hasDay: Boolean(old), totalPlayers: now_.total, genres, rows,
    topGenre: genres[0] || null, risingGenre: rising, fastestGame, newcomer: newcomers[0] || null, waves: w, phrases: ph,
    charts: chartIds.map((id) => ({ id, games: (last.charts?.[id] || []).map((g) => g.id) })) };
}

module.exports = { compute, nearest, genreShare, waves, phrases, DAY, H };
