import { h } from '../lib/dom.js';
import { pills } from '../lib/pills.js';
import { confirmDialog } from '../lib/dialog.js';
import { fmtInt, fmtPct } from '../lib/format.js';

let data = null; let loading = false; let message = ''; let editing = null;
const refresh = () => window.dispatchEvent(new Event('kiln:refresh'));
const wb = () => window.workbench;

async function load(index, done) {
  if (loading) return; loading = true;
  try { data = await wb().lessonsGet(index); } finally { loading = false; }
  done();
}
async function run(fn) { const r = await fn(); message = r.ok ? '' : (r.error || 'That did not work.'); data = null; refresh(); return r; }

function summary(project) {
  const l = project.lessons;
  if (!l) return [];
  return [
    { key: 'pending', label: 'Lessons to review', num: l.pending, fmt: fmtInt, series: [], note: l.pending ? 'Accept or reject them in this tab' : 'Nothing waiting', help: 'Short lessons proposed from your task logs. Nothing reaches an agent until you accept it.' },
    { key: 'active', label: 'Active lessons', num: l.active, fmt: fmtInt, series: [], home: false, note: 'Loaded by the matching specialist agent only', help: 'Accepted lessons, written into each area\'s specialist file in .claude/agents.' },
  ];
}

function effectBox(e) {
  if (!e) return null;
  const f = (s) => (s.n ? `${s.n} tasks · ${fmtPct((s.firstPass ?? 0) * 100)} first pass · ${s.tokens === null ? '—' : fmtInt(s.tokens)} tokens each` : 'no tasks');
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Did it help?'),
    h('p', {}, h('span', { class: 'dim' }, 'Before the first accepted lesson: '), f(e.before)), h('p', {}, h('span', { class: 'dim' }, 'Since: '), f(e.after)),
    h('p', { class: 'dim' }, e.enough ? 'This compares the last 10 tasks before with the first 10 after. It does not prove the lessons caused the change.' : 'Too few tasks to say yet (needs 5 on each side).'));
}

function row(index, l) {
  if (editing === l.id) {
    const input = h('input', { class: 'rename tr-in', type: 'text', maxlength: '200', value: l.text, 'aria-label': 'Lesson text' });
    return h('div', { class: 'tk-row' }, h('div', { class: 'tk-main' }, input), h('div', { class: 'tk-act' },
      h('button', { class: 'btn primary', type: 'button', onclick: async () => { editing = null; await run(() => wb().lessonsAct(index, l.id, 'edit', input.value)); } }, 'Save'),
      h('button', { class: 'btn', type: 'button', onclick: () => { editing = null; refresh(); } }, 'Cancel')));
  }
  const btn = (label, action, primary) => h('button', { class: 'btn' + (primary ? ' primary' : ''), type: 'button', onclick: () => run(() => wb().lessonsAct(index, l.id, action)) }, label);
  return h('div', { class: 'tk-row' },
    h('div', { class: 'tk-main' }, h('div', { class: 'tk-name' }, l.text, h('span', { class: 'agent-tag mono' }, l.kind === 'worked' ? 'worked' : 'mistake')),
      l.evidence.length ? h('div', { class: 'dim mono tk-src' }, `Evidence: ${l.evidence.join(', ')}`) : null),
    h('div', { class: 'tk-act' }, l.status === 'new' && [btn('Accept', 'accept', true), btn('Reject', 'reject')],
      l.status === 'accepted' && btn('Retire', 'retire'),
      l.status !== 'retired' && h('button', { class: 'btn', type: 'button', onclick: () => { editing = l.id; refresh(); } }, 'Edit')));
}

function detail(project) {
  const index = project.index; const root = h('div', {});
  const paint = () => {
    if (!data) { root.replaceChildren(h('p', { class: 'dim' }, 'Loading…')); load(index, paint); return; }
    if (!data.ok) { root.replaceChildren(h('p', { class: 'dim' }, 'Project not found.')); return; }
    if (!data.areas.length) { root.replaceChildren(h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Add game areas first'),
      h('p', { class: 'dim' }, 'Each area (UI, Data, Models ...) gets its own specialist agent and its own short list of lessons. Describe your areas in .workbench/areas.json in the game folder, the same file the Agents page uses to group work.'))); return; }
    const retroRunning = data.retro && (data.retro.status === 'queued' || data.retro.status === 'running');
    const bar = pills('lessons', [['new', 'New'], ['accepted', 'Accepted'], ['retired', 'Retired']].map(([key, label]) => ({ key, label, count: data.lessons.filter((l) => l.status === key).length })), refresh);
    const shown = data.lessons.filter((l) => l.status === bar.current);
    const pending = data.lessons.filter((l) => l.status === 'new').length;
    const top = h('div', { class: 'set-actions tk-top' },
      h('button', { class: 'btn primary', type: 'button', disabled: retroRunning, onclick: () => run(() => wb().lessonsFind(index)) }, retroRunning ? 'Looking…' : 'Find improvements'),
      pending > 0 && h('button', { class: 'btn', type: 'button', onclick: async () => { if (await confirmDialog({ title: 'Accept all lessons?', yes: 'Accept all', body: [h('p', {}, `${pending} lessons will go into their area's specialist file. Areas already at ${data.cap} lessons are skipped.`)] })) run(() => wb().lessonsAcceptAll(index)); } }, `Accept all (${pending})`),
      data.canUndo && h('button', { class: 'btn', type: 'button', onclick: () => run(() => wb().lessonsUndo(index)) }, 'Undo last'),
      data.retro && h('span', { class: 'dim' }, retroRunning ? 'A cheap model is reading your task log…' : data.retro.status === 'failed' ? `Last search failed: ${data.retro.note || 'unknown error'}` : data.retro.found === null ? '' : `Last search found ${data.retro.found} new.`),
      message && h('span', { class: 'set-status', 'data-status': 'error' }, message));
    const groups = data.areas.map((a) => [a, shown.filter((l) => l.area === a)]).filter(([, ls]) => ls.length);
    root.replaceChildren(...[top, !data.hasEvidence && !data.lessons.length && h('p', { class: 'dim' }, 'No task records to learn from yet. Finished tasks in logs/tasks.jsonl feed this tab.'), bar.el,
      groups.length ? groups.map(([a, ls]) => h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, `${a} · ${data.lessons.filter((l) => l.area === a && l.status === 'accepted').length} of ${data.cap} active`), ...ls.map((l) => row(index, l))))
        : h('div', { class: 'panel set' }, h('p', { class: 'dim' }, 'Nothing here.')),
      effectBox(data.effect)].flat().filter(Boolean));
  };
  paint();
  if (data) load(index, paint);
  return root;
}

export default {
  id: 'lessons', nav: 'Lessons', tag: 'claude', icon: 'agents', title: 'Claude · Lessons',
  blurb: 'Short lessons from your finished tasks. Accept the ones worth keeping; each goes only to the specialist agent for its area.',
  empty: '', source: 'lessons', file: '', summary, detail,
};
