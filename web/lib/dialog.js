import { h } from './dom.js';
import { enter } from './spring.js';

// Modal confirmation. Resolves true on the primary button, false on Cancel, Escape or a click outside.
export function confirmDialog({ title, body, yes = 'Turn on', no = 'Cancel' }) {
  return new Promise((resolve) => {
    const opener = document.activeElement;
    const finish = (v) => { document.removeEventListener('keydown', onKey, true); scrim.remove(); opener?.focus?.(); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); finish(false); } };
    const cancel = h('button', { class: 'btn', type: 'button', onclick: () => finish(false) }, no);
    const ok = h('button', { class: 'btn primary', type: 'button', onclick: () => finish(true) }, yes);
    const box = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('h3', { class: 'set-title' }, title), h('div', { class: 'dialog-body' }, ...body.filter(Boolean)), h('div', { class: 'set-actions' }, cancel, ok));
    const scrim = h('div', { class: 'scrim', onclick: (e) => { if (e.target === scrim) finish(false); } }, box);
    document.addEventListener('keydown', onKey, true);
    document.body.append(scrim);
    enter(box, { dy: 10 });
    cancel.focus();
  });
}
