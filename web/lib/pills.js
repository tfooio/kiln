import { h } from './dom.js';

const chosen = new Map(); // id -> key, so a filter survives the 5 s data refresh

// options: [{ key, label, count }]. Returns { el, current } and calls onChange after a click.
export function pills(id, options, onChange) {
  const current = options.some((o) => o.key === chosen.get(id)) ? chosen.get(id) : options[0].key;
  const el = h('div', { class: 'pills', role: 'group' }, options.map((o) =>
    h('button', {
      type: 'button', class: 'pill', 'aria-pressed': String(o.key === current),
      onclick: () => { chosen.set(id, o.key); onChange(); },
    }, o.label, h('span', { class: 'count' }, o.count))));
  return { el, current };
}
