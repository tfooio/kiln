import { h } from '../lib/dom.js';
import { gauge, until } from '../lib/gauge.js';
import { fmtPct } from '../lib/format.js';

const ago = (ts) => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };

function summary(project) {
  const u = project.usage;
  const a = u?.allowance;
  if (!a?.hasData) return [];
  const stale = a.stale ? ` · last reading ${ago(a.updatedAt)}` : '';
  const cards = [];
  if (a.ratio !== undefined) cards.push({
    key: 'allowance', label: "Today's allowance used", num: Math.min(a.ratio * 100, 999), fmt: fmtPct, series: u.series,
    note: u.capped ? 'Cap reached · agents stopped at a checkpoint' : `${a.used.toFixed(1)}% of the weekly limit used today, cap ${a.capPct}%${a.partial ? ' (counted from first reading)' : ''}${stale}`,
    help: `Share of your weekly limit used since ${new Date(a.boundary).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}, as a percentage of your daily cap (${a.capPct}% of the weekly limit). Numbers come from Claude Code's status line and update only while a session is open. The sparkline is the weekly percentage over recent readings.`,
  });
  if (a.five) cards.push({
    key: 'five', label: '5-hour window', num: a.five.pct, fmt: fmtPct, series: [], home: false,
    note: `Resets in ${until(a.five.resetsAt)}${stale}`, help: 'How full the current 5-hour limit window is, as reported by Claude Code.',
  });
  if (a.week) cards.push({
    key: 'week', label: 'Weekly limit', num: a.week.pct, fmt: fmtPct, series: u.series, home: false,
    note: `Resets in ${until(a.week.resetsAt)}${a.pace !== null && a.pace !== undefined ? ` · even pace is ${Math.round(a.pace)}%` : ''}${stale}`, help: 'How much of the weekly limit is used, as reported by Claude Code.',
  });
  return cards;
}

function detail(project) {
  const u = project.usage; const a = u.allowance;
  const rows = [];
  if (u.capped) rows.push(h('div', { class: 'panel set cap-banner' },
    h('h3', { class: 'set-title' }, 'Agents are stopped'),
    h('p', { class: 'dim' }, u.reason === 'five' ? 'The 5-hour window is nearly full.' : "Today's allowance is used up."),
    h('div', { class: 'set-actions' }, h('button', { class: 'btn primary', type: 'button', onclick: async () => { await window.workbench.overrideCap(); window.dispatchEvent(new Event('kiln:refresh')); } }, 'Override for today'))));
  const g = h('div', { class: 'panel set gauges' });
  if (a.ratio !== undefined) g.append(gauge({ label: "Today's allowance", value: a.ratio * 100, sub: `${a.used.toFixed(1)}% of the weekly limit used since the day started (cap ${a.capPct}%)` }));
  if (a.five) g.append(gauge({ label: '5-hour window', value: a.five.pct, sub: `Resets in ${until(a.five.resetsAt)}` }));
  if (a.week) g.append(gauge({ label: 'Weekly limit', value: a.week.pct, pace: a.pace, sub: `Resets in ${until(a.week.resetsAt)} · the tick marks an even pace` }));
  rows.push(g);
  rows.push(h('p', { class: 'dim' }, `Last reading ${ago(a.updatedAt)}.${a.stale ? ' Readings only update while a Claude Code session is open.' : ''} Change the cap and day start in Settings.`));
  return h('div', {}, ...rows);
}

export default {
  id: 'usage', nav: 'Usage', tag: 'claude', icon: 'gauge', title: 'Claude · Usage',
  blurb: 'Your Claude plan limits and the daily allowance you set.',
  empty: 'No usage readings yet. Turn on usage tracking in Settings, then use Claude Code once.', source: 'usage', file: '', summary, detail,
};
