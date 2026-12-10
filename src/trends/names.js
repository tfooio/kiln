// Name normalisation for finding games built on the same idea. A heuristic: the page says so.
const STOP = new Set(['the', 'and', 'for', 'new', 'update', 'upd', 'upd3', 'game', 'games', 'roblox', 'simulator', 'sim', 'tycoon', 'beta', 'alpha', 'with', 'from', 'of', 'in', 'to', 'my', 'your', 'free', 'code', 'codes', 'event', 'hot', 'best']);

function normalize(name) {
  return String(name || '')
    .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, ' ') // [DAY 10], (BETA), {x}
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ') // drops emoji, digits, punctuation, non-latin
    .replace(/\s+/g, ' ').trim();
}

const tokens = (name) => [...new Set(normalize(name).split(' ').filter((t) => t.length >= 3 && !STOP.has(t)))];
const key = (name) => normalize(name).split(' ').filter((t) => !STOP.has(t)).join(' ');

module.exports = { normalize, tokens, key, STOP };
