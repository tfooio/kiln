import { h } from '../lib/dom.js';
import { pills } from '../lib/pills.js';
import { createSpark } from '../lib/spark.js';
import { fmtInt, fmtPct } from '../lib/format.js';
import { icon } from '../lib/icons.js';

let data = null; let loading = false; let busy = false; let error = '';
const refresh = () => window.dispatchEvent(new Event('kiln:refresh'));
const wb = () => window.workbench;

async function load(done) {
  if (loading) return; loading = true;
  try { data = await wb().trendsGet(); } finally { loading = false; }
  done();
}
async function call(fn) { busy = true; error = ''; refresh(); try { data = await fn(); } catch (e) { error = 'Something went wrong.'; } busy = false; refresh(); }

const ago = (ts) => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
const signed = (n, f) => `${n >= 0 ? '+' : '−'}${f(Math.abs(n))}`;

function summary(project) {
  const t = project.trends;
  if (!t || !t.enabled) return [{ key: 'state', label: 'Roblox trends', num: 0, fmt: () => 'Off', series: [], note: 'Turn on to start collecting charts', help: 'Reads Roblox\'s public charts and search. Off until you turn it on.' }];
  if (!t.ready) return [{ key: 'state', label: 'Roblox trends', num: 0, fmt: () => 'Collecting', series: [], note: t.error ? `Last try failed: ${t.error}` : 'First readings are coming in', help: 'The first refresh takes a few seconds.' }];
  const c = [{ key: 'top', label: 'Biggest genre right now', num: t.topShare * 100, fmt: fmtPct, series: [], note: `${t.topGenre} · share of players in the charts I can see`,
    help: 'Share of all players across the three charts Kiln reads (trending, up-and-coming, top playing). It is not all of Roblox.' }];
  if (t.rising) c.push({ key: 'rising', label: 'Fastest-rising genre', num: t.rising.delta * 100, fmt: (n) => signed(n, (x) => `${x.toFixed(1)} pts`), series: [], note: `${t.rising.genre} · change in share over 24 h`, help: 'How much a genre\'s share of chart players changed compared with about 24 hours ago.' });
  else c.push({ key: 'rising', label: 'Fastest-rising genre', num: null, fmt: fmtInt, series: [], note: `Collecting history, ${Math.floor(t.hours)} h so far (needs 24)`, help: 'Growth needs a reading from about a day ago.' });
  if (t.fastest) c.push({ key: 'fast', label: 'Fastest-growing game', num: t.fastest.growth * 100, fmt: (n) => signed(n, (x) => `${Math.round(x)}%`), series: [], note: t.fastest.name, help: 'Players now against about 24 hours ago, for games that had at least 50 players then.' });
  c.push({ key: 'waves', label: 'Clone waves', num: t.waves, fmt: fmtInt, series: [], note: 'Groups of 3+ games from different creators built on one idea', help: 'A guess based on game names and genre. Open the list to judge each group yourself.' });
  c.push({ key: 'early', label: 'Early signals', num: t.early, fmt: fmtInt, series: [], note: t.early ? `${t.early} watched phrase${t.early === 1 ? '' : 's'}: ${t.earlyNames.join(', ')}` : 'No watched phrase fits the early-signal rule yet', help: '3 or more games made in the last 30 days, rising total players, and no game above your player ceiling. A lead to check, not a prediction.' });
  return c;
}

function bar(share, big) {
  const fill = h('div', { class: 'tr-fill' }); fill.style.width = `${Math.max(1, Math.round(Math.min(1, share / (big || 1)) * 100))}%`;
  return h('div', { class: 'tr-bar' }, fill);
}

const gameLink = (g) => (g.place ? h('button', { class: 'tr-link', type: 'button', title: 'Open on roblox.com', onclick: () => wb().trendsOpen(g.place) }, g.name || 'Untitled') : h('span', {}, g.name || 'Untitled'));

function optIn() {
  return h('div', { class: 'panel set' },
    h('h3', { class: 'set-title' }, 'Roblox trends is off'),
    h('p', { class: 'dim' }, 'Kiln can read Roblox\'s public charts and search every 30 minutes to show which genres and game ideas are rising. It sends no account details and uses no login. It keeps 30 days of readings on this PC, and growth numbers need about a day of readings first. Nothing is requested until you turn it on.'),
    h('div', { class: 'set-actions' }, h('button', { class: 'btn primary', type: 'button', disabled: busy, onclick: () => call(() => wb().trendsEnable(true)) }, busy ? 'Turning on…' : 'Turn on')));
}

function genresView(r) {
  const max = r.genres[0]?.share || 1;
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Genres by players in the charts'),
    ...r.genres.slice(0, 10).map((g) => h('div', { class: 'tr-row' }, h('span', { class: 'tr-name' }, g.genre), bar(g.share, max),
      h('span', { class: 'tr-num mono' }, fmtPct(g.share * 100)), h('span', { class: 'tr-num mono dim' }, g.deltaShare === null ? '—' : signed(g.deltaShare * 100, (x) => `${x.toFixed(1)}`)))),
    h('p', { class: 'dim' }, r.hasDay ? 'Right column is the change in share over 24 h, in percentage points.' : `Change over 24 h appears once there is a day of readings (${Math.floor(r.historyHours)} h so far).`));
}

function phrasesView(d) {
  const r = d.result;
  const rows = r.phrases.slice().sort((a, b) => b.score - a.score || b.new30 - a.new30).map((p) => {
    const sp = createSpark(p.series.length > 1 ? p.series : []); sp.set(p.series.length > 1 ? p.series : []);
    return h('div', { class: 'tr-phrase' },
      h('div', { class: 'tr-phrase-head' }, h('strong', {}, p.phrase), p.early && h('span', { class: 'tr-flag' }, 'early signal'),
        h('span', { class: 'dim' }, `${p.games} games · ${p.new30} new in 30 days · ${fmtInt(p.players)} players${p.growth === null ? '' : ` · ${signed(p.growth * 100, (x) => `${Math.round(x)}%`)} in 24 h`}`)),
      h('div', { class: 'tr-spark' }, sp.el), h('div', { class: 'dim tr-games' }, p.top.map((g, i) => [i ? ', ' : '', gameLink(g)]).flat()));
  });
  const input = h('input', { class: 'rename tr-in', type: 'text', value: d.phrases.join(', '), 'aria-label': 'Phrases to watch' });
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Phrases you watch'),
    h('p', { class: 'dim' }, `An early signal means 3 or more games made in the last 30 days, rising total players, and no game above ${fmtInt(d.ceiling)} players. It is a lead to check, not a prediction.`),
    ...rows,
    h('div', { class: 'set-actions' }, input, h('button', { class: 'btn', type: 'button', disabled: busy, onclick: () => call(() => wb().trendsSettings({ phrases: input.value.split(',') })) }, 'Save phrases')));
}

function wavesView(r) {
  if (!r.waves.length) return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Clone waves'), h('p', { class: 'dim' }, 'No group of 3 or more games from different creators found in the charts right now.'));
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Clone waves'),
    h('p', { class: 'dim' }, 'Games built on the same idea, found by matching names and genre. This is a guess; the games are listed so you can judge.'),
    ...r.waves.slice(0, 12).map((w) => h('div', { class: 'tr-phrase' },
      h('div', { class: 'tr-phrase-head' }, h('strong', {}, w.label || 'unnamed'), h('span', { class: 'agent-tag mono' }, w.kind === 'title' ? 'same title' : 'same gameplay'),
        h('span', { class: 'dim' }, `${w.count} games · ${fmtInt(w.players)} players · ${w.newThisWeek} new this week${w.original ? ` · oldest: ${w.original}` : ''}`)),
      h('div', { class: 'dim tr-games' }, w.games.slice(0, 6).map((g, i) => [i ? ', ' : '', gameLink(g)]).flat()))));
}

function chartView(r) {
  const opts = [['all', 'All'], ['new', 'New (14 days)']].map(([key, label]) => ({ key, label, count: key === 'all' ? r.rows.length : r.rows.filter((x) => x.created && Date.now() - Date.parse(x.created) < 14 * 864e5).length }));
  const bar_ = pills('trends-chart', opts, refresh);
  const rows = r.rows.filter((x) => bar_.current === 'all' || (x.created && Date.now() - Date.parse(x.created) < 14 * 864e5)).sort((a, b) => b.players - a.players).slice(0, 40);
  return h('div', {}, bar_.el, h('div', { class: 'panel tk-list' }, rows.length ? rows.map((g) => h('div', { class: 'tr-game' },
    h('div', { class: 'tr-gmain' }, gameLink(g), h('span', { class: 'dim' }, ` ${g.genre}${g.created ? ` · ${Math.max(0, Math.round((Date.now() - Date.parse(g.created)) / 864e5))} days old` : ''}`)),
    h('span', { class: 'mono' }, fmtInt(g.players)), h('span', { class: 'mono dim tr-num' }, g.growth === null ? '—' : signed(g.growth * 100, (x) => `${Math.round(x)}%`)))) : h('div', { class: 'empty' }, 'Nothing here.')));
}

let syncMsg = '';
function collectorView(d) {
  const url = h('input', { class: 'rename tr-in', type: 'text', value: d.remote.url, placeholder: 'https://kiln-trends-collector.<you>.workers.dev', 'aria-label': 'Collector URL' });
  const tok = h('input', { class: 'rename tr-in', type: 'password', placeholder: d.remote.hasToken ? 'Token saved (type to replace)' : 'Access token', 'aria-label': 'Collector token', autocomplete: 'off' });
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Always-on collector (optional)'),
    h('p', { class: 'dim' }, 'A free Cloudflare Worker you deploy yourself (see the collector folder in the Kiln repo) collects readings around the clock. Sync pulls them in. The token stays on this PC.'),
    h('div', { class: 'set-actions' }, url, tok),
    h('div', { class: 'set-actions' }, h('button', { class: 'btn', type: 'button', disabled: busy, onclick: async () => { busy = true; syncMsg = ''; refresh(); await wb().trendsRemote({ url: url.value, token: tok.value }); const r = await wb().trendsSync(); syncMsg = r.ok ? `Added ${r.added} readings.` : r.error; data = r.view; busy = false; refresh(); } }, busy ? 'Syncing…' : 'Save and sync'),
      syncMsg && h('span', { class: 'dim' }, syncMsg)));
}

function detail() {
  const root = h('div', {});
  const paint = () => {
    if (!data) { root.replaceChildren(h('p', { class: 'dim' }, 'Loading…')); load(paint); return; }
    if (!data.enabled) { root.replaceChildren(optIn()); return; }
    const r = data.result;
    const head = h('div', { class: 'set-actions tk-top' },
      h('button', { class: 'btn', type: 'button', disabled: busy, onclick: () => call(() => wb().trendsRefresh()) }, busy ? 'Refreshing…' : 'Refresh now'),
      h('span', { class: 'dim' }, r?.ts ? `Last updated ${ago(r.ts)}` : 'No readings yet'), error && h('span', { class: 'set-status', 'data-status': 'error' }, error),
      data.status.lastError && h('span', { class: 'set-status', 'data-status': 'error' }, `Last try failed: ${data.status.lastError}`));
    const foot = h('div', { class: 'set-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => call(() => wb().trendsEnable(false)) }, 'Turn off'),
      h('button', { class: 'btn', type: 'button', onclick: () => call(() => wb().trendsClear()) }, 'Delete stored readings'));
    root.replaceChildren(...[head, !r || r.empty ? h('p', { class: 'dim' }, 'No readings yet. The first refresh takes a few seconds.') : [genresView(r), phrasesView(data), wavesView(r), chartView(r), collectorView(data)], foot].flat().filter(Boolean));
  };
  paint();
  if (data) load(paint); // refresh quietly in the background; the cached view shows meanwhile
  return root;
}

export default {
  id: 'trends', nav: 'Trends', tag: 'roblox', icon: 'trend', title: 'Roblox · Trends',
  blurb: 'Which genres and game ideas are rising on Roblox right now, from its public charts and search.',
  empty: '', source: 'trends', file: '', summary, detail,
};
