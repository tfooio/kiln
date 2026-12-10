import { h } from '../lib/dom.js';
import { pills } from '../lib/pills.js';
import { enter } from '../lib/spring.js';
import { dispatchBox, followUp } from '../lib/dispatch-view.js';
import { fmtInt, fmtTokens, plural } from '../lib/format.js';

const seen = new Set(); // rows already shown, so only new ones animate in

function elapsed(a) {
  const end = a.status === 'working' ? Date.now() : Date.parse(a.lastActiveAt);
  const mins = Math.max(0, Math.round((end - Date.parse(a.startedAt || a.lastActiveAt)) / 60000));
  return mins < 1 ? '<1m' : mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function summary(project) {
  const all = project.agents || [];
  if (!all.length) return [];
  const working = all.filter((a) => a.status === 'working').length;
  return [{
    key: 'working', label: 'Agents working now',
    num: working, fmt: fmtInt, series: project.agentHistory || [],
    note: `${all.length - working} finished or idle \u00b7 ${plural(all.length, 'agent')} in the last 24 h`,
    help: 'Claude Code sessions and subagents for this project. Subagents are working until Claude Code marks them finished; a main session counts as working for 15 seconds after its last transcript write. The sparkline is the working count sampled while Kiln has been open.',
  }];
}

function row(project, a) {
  const input = h('input', { class: 'rename', value: a.name, maxlength: '40', 'aria-label': 'Agent name' });
  const nameEl = h('span', { class: 'agent-name' }, a.name);
  const edit = h('button', { class: 'link', type: 'button', onclick: () => {
    nameEl.replaceWith(input); edit.hidden = true; input.focus(); input.select();
  } }, 'Rename');
  const follow = a.kind === 'session' && a.status !== 'working' && project.dispatch ? h('button', { class: 'link', type: 'button', onclick: () => followUp(a) }, 'Follow up') : null;
  const save = async () => {
    await window.workbench.renameAgent(project.index, a.id, input.value);
    window.dispatchEvent(new Event('kiln:refresh'));
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { input.replaceWith(nameEl); edit.hidden = false; } });
  input.addEventListener('blur', () => { if (input.isConnected) { input.replaceWith(nameEl); edit.hidden = false; } });
  const el = h('div', { class: 'agent-row', 'data-status': a.status },
    h('div', { class: 'agent-top' }, nameEl, h('span', { class: 'agent-tag mono' }, a.type), edit, follow, h('span', { class: 'agent-time' }, elapsed(a))),
    h('div', { class: 'agent-line' },
      h('span', { class: 'agent-state ' + a.status }, a.status === 'working' ? 'Working' : a.status === 'idle' ? 'Idle' : 'Done'),
      a.task && h('span', { class: 'agent-task', title: a.task }, ` \u00b7 ${a.task}`)),
    h('div', { class: 'agent-meta mono', title: `cache read: ${fmtTokens(a.cacheRead)}` },
      `${a.model || 'unknown model'} \u00b7 ${fmtTokens(a.tokensIn)} in \u00b7 ${fmtTokens(a.tokensOut)} out`));
  if (!seen.has(a.id)) { seen.add(a.id); queueMicrotask(() => el.isConnected && enter(el, { dy: 8 })); }
  return el;
}

function detail(project) {
  const all = project.agents || [];
  const isWorking = (a) => a.status === 'working';
  const filters = { working: isWorking, done: (a) => !isWorking(a), all: () => true };
  const options = [['working', 'Working'], ['done', 'Done'], ['all', 'All']].map(([key, label]) => ({ key, label, count: all.filter(filters[key]).length }));
  const root = h('div', {});
  const dispatch = h('div', {}, dispatchBox(project));
  function paint() {
    const bar = pills('agents', options, paint);
    const rows = all.filter(filters[bar.current]).sort((a, b) => (isWorking(b) - isWorking(a)) || b.lastActiveAt.localeCompare(a.lastActiveAt));
    const groups = new Map();
    for (const a of rows) groups.set(a.area, [...(groups.get(a.area) || []), a]);
    const names = [...groups.keys()].sort((a, b) => (a === 'Unsorted') - (b === 'Unsorted') || a.localeCompare(b));
    root.replaceChildren(dispatch, bar.el, ...(names.length ? names.map((n) => h('section', { class: 'agent-group' },
      h('h3', { class: 'sub-h' }, `${n} `, h('span', { class: 'mono dim' }, groups.get(n).length)),
      h('div', { class: 'panel agent-list' }, groups.get(n).map((a) => row(project, a))))) : [h('div', { class: 'empty' }, 'Nothing here.')]));
  }
  paint();
  return root;
}

export default {
  id: 'agents', nav: 'Agents', tag: 'claude', icon: 'agents', title: 'Claude \u00b7 Agents',
  blurb: 'Sessions and subagents for this project, grouped by game area. Area rules live in .workbench/areas.json in the project.',
  empty: 'No Claude Code activity for this project in the last 24 hours.', source: 'agents', file: '', summary, detail,
};
