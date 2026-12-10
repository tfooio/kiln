import { h } from '../lib/dom.js';
import { pills } from '../lib/pills.js';
import { isNum, plural } from '../lib/format.js';

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

// Pure: asset-experiment rows in, per-model stats out.
export function compute(rows) {
  const ordered = rows.map((r, i) => [r, i]).sort((a, b) => String(a[0].date ?? '').localeCompare(String(b[0].date ?? '')) || a[1] - b[1]).map((p) => p[0]);
  const rated = ordered.filter((r) => isNum(r.rating));
  const byModel = new Map();
  for (const r of ordered) {
    const k = String(r.model ?? 'unknown');
    const m = byModel.get(k) || { model: k, runs: 0, ratings: [], seconds: [] };
    m.runs++;
    if (isNum(r.rating)) m.ratings.push(r.rating);
    if (isNum(r.seconds) && r.seconds > 0) m.seconds.push(r.seconds);
    byModel.set(k, m);
  }
  const models = [...byModel.values()]
    .map((m) => ({ model: m.model, runs: m.runs, rating: mean(m.ratings), seconds: mean(m.seconds) }))
    .sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
  return { ordered, models, rating: mean(rated.map((r) => r.rating)), series: rated.map((r) => r.rating) };
}

function summary(project) {
  if (!project.assets.length) return [];
  const m = compute(project.assets);
  const best = m.models.find((x) => x.rating != null);
  return [{
    key: 'rating', label: 'Mean asset rating',
    num: m.rating, fmt: (n) => n.toFixed(1), series: m.series,
    note: `${plural(project.assets.length, 'experiment')} · ${plural(m.models.length, 'model')}` + (best ? ` · top: ${best.model}` : ''),
    help: 'Mean of the rating field across image-generation experiments, oldest to newest in the sparkline. Rating scale is whatever you log.',
  }];
}

const val = (v, d = 1) => (isNum(v) ? v.toFixed(d) : '—');

function detail(project) {
  const { models, ordered } = compute(project.assets);
  const options = [{ key: 'all', label: 'All', count: ordered.length },
    ...models.map((m) => ({ key: m.model, label: m.model, count: m.runs }))];
  const runs = h('div', {});

  function paint() {
    const bar = pills('assets', options, paint);
    const rows = ordered.filter((r) => bar.current === 'all' || String(r.model ?? 'unknown') === bar.current);
    runs.replaceChildren(bar.el, h('div', { class: 'panel' },
      h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Task'), h('th', {}, 'Model'), h('th', { class: 'r' }, 'Rating'), h('th', { class: 'r' }, 'Seconds'))),
        h('tbody', {}, rows.slice(-30).reverse().map((r) => h('tr', {},
          h('td', {}, String(r.date ?? '\u2014')), h('td', { class: 'name', title: r.notes || null }, String(r.task ?? '')),
          h('td', { class: 'mono' }, String(r.model ?? '')), h('td', { class: 'r' }, val(r.rating, 0)), h('td', { class: 'r' }, val(r.seconds, 0))))))));
  }
  paint();

  return h('div', {},
    h('div', { class: 'panel' },
      h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Model'), h('th', { class: 'r' }, 'Runs'), h('th', { class: 'r' }, 'Mean rating'), h('th', { class: 'r' }, 'Mean seconds'))),
        h('tbody', {}, models.map((m) => h('tr', {},
          h('td', { class: 'name mono' }, m.model), h('td', { class: 'r' }, m.runs), h('td', { class: 'r' }, val(m.rating)), h('td', { class: 'r' }, val(m.seconds, 0)))))) ),
    h('h3', { class: 'sub-h' }, 'Runs'),
    runs);
}

export default {
  id: 'assets', nav: 'Assets', tag: 'roblox', icon: 'cube', title: 'Roblox · Assets',
  blurb: 'How each image model rates across your asset experiments.',
  source: 'assets', file: 'asset-experiments.jsonl', summary, detail,
};
