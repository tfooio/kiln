import { h } from './dom.js';
import { spring } from './spring.js';
import { createSpark } from './spark.js';

// One metric: label, one main number, a sparkline, a short note.
// spec: { key, label, num (number|null), fmt(num) -> string, series[], note, help }
export function createMetric(spec, { large = false, onclick } = {}) {
  const label = h('div', { class: 'label' });
  const num = h('div', { class: 'num' });
  const note = h('div', { class: 'note' });
  const spark = createSpark([]);
  const el = h(onclick ? 'button' : 'div', { class: 'card' + (large ? ' large' : ''), onclick, type: onclick ? 'button' : null },
    label, num, spark.el, note);
  let shown = null, anim;

  function update(s, { animate = true } = {}) {
    label.textContent = s.label;
    note.textContent = s.note || '';
    spark.set(s.series);
    anim?.stop();
    num.classList.toggle('muted', s.num == null);
    if (s.num == null) {
      shown = null;
      num.textContent = '—';
    } else if (shown == null || !animate) {
      shown = s.num;
      num.textContent = s.fmt(s.num);
    } else {
      anim = spring(shown, s.num, (v) => { shown = v; num.textContent = s.fmt(v); });
    }
  }

  update(spec, { animate: false });
  return { el, update };
}
