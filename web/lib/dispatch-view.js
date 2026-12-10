import { h } from './dom.js';
import { confirmDialog } from './dialog.js';

const draft = { text: '', name: '', model: 'sonnet', area: '', follow: null }; // survives the 5 s repaint
const LABEL = { queued: 'Queued', running: 'Running', done: 'Done', failed: 'Failed', cancelled: 'Cancelled', interrupted: 'Interrupted', 'needs-input': 'Needs input' };
const refresh = () => window.dispatchEvent(new Event('kiln:refresh'));

export function followUp(agent) { draft.follow = { id: agent.id, name: agent.name }; refresh(); }

export function dispatchBox(project) {
  const d = project.dispatch;
  if (!d) return h('div');
  const box = h('div', { class: 'panel set dispatch' }, h('h3', { class: 'set-title' }, 'Send a task'));
  const text = h('textarea', { class: 'task-in', rows: '3', maxlength: '8000', placeholder: draft.follow ? `Follow up with ${draft.follow.name}…` : 'What should the agent do?', 'aria-label': 'Task' }, draft.text);
  text.value = draft.text;
  text.addEventListener('input', () => { draft.text = text.value; });
  const model = h('select', { class: 'btn', 'aria-label': 'Model', onchange: (e) => { draft.model = e.target.value; } },
    ['haiku', 'sonnet', 'opus'].map((m) => h('option', { value: m, selected: m === draft.model }, m)));
  const area = d.areas?.length && !draft.follow ? h('select', { class: 'btn', 'aria-label': 'Area specialist', onchange: (e) => { draft.area = e.target.value; } },
    h('option', { value: '' }, 'Any area'), d.areas.map((a) => h('option', { value: a, selected: a === draft.area }, a))) : null;
  const name = h('input', { class: 'rename name-in', maxlength: '40', placeholder: 'Name (optional)', value: draft.name, 'aria-label': 'Agent name', oninput: (e) => { draft.name = e.target.value; } });
  const err = h('p', { class: 'set-status', 'data-status': 'error', hidden: true });
  const send = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
    send.disabled = true;
    const r = await window.workbench.addTask(project.index, draft.text, draft.model, draft.follow ? null : draft.name, draft.follow?.id ?? null, draft.follow ? null : draft.area);
    send.disabled = false;
    if (!r.ok) { err.textContent = r.error; err.hidden = false; return; }
    draft.text = ''; draft.name = ''; draft.follow = null; refresh();
  } }, draft.follow ? 'Send follow-up' : 'Send task');
  const mode = h('button', { class: 'btn', type: 'button', title: 'Plan only: the agent proposes and edits nothing. Edit in project: it may edit files inside the project.',
    onclick: async () => {
      if (d.mode === 'plan' && !(await confirmDialog({ title: 'Allow edits in this project?', yes: 'Allow edits', body: [
        h('p', {}, `Dispatched agents may create and change files inside ${project.path}, and run only read-only git commands. They are told never to commit or push.`),
        h('p', {}, 'Use git so you can review and undo what they did.')] }))) return;
      await window.workbench.setDispatch(project.index, { mode: d.mode === 'plan' ? 'edit' : 'plan' }); refresh();
    } }, d.mode === 'plan' ? 'Mode: Plan only' : 'Mode: Edit in project');
  box.append(text, h('div', { class: 'set-actions dispatch-actions' }, model, area, draft.follow ? h('button', { class: 'btn', type: 'button', onclick: () => { draft.follow = null; refresh(); } }, `Following up: ${draft.follow.name} ✕`) : name, mode, send), err);
  if (d.tasks.length) box.append(h('div', { class: 'task-list' }, d.tasks.map((t) => h('div', { class: 'task-row', 'data-status': t.status },
    h('span', { class: 'task-state ' + t.status }, LABEL[t.status] || t.status),
    h('span', { class: 'task-text', title: t.text }, t.text),
    h('span', { class: 'task-meta mono' }, `${t.model} · ${t.mode === 'edit' ? 'edit' : 'plan'}`),
    (t.status === 'queued' || t.status === 'running') && h('button', { class: 'link shown', type: 'button', onclick: async () => { await window.workbench.cancelTask(t.id); refresh(); } }, 'Cancel'),
    t.note && h('div', { class: 'task-note dim' }, t.note)))));
  return box;
}
