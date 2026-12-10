import { h } from './dom.js';

// A horizontal gauge: value 0-100, optional pace tick, tone changes at 80% and 100%.
export function gauge({ label, value, sub, pace = null, max = 100 }) {
  const v = Math.max(0, Math.min(100, (value / max) * 100));
  const tone = value >= max ? 'bad' : value >= max * 0.8 ? 'warn' : 'ok';
  // Inline style attributes are blocked by the page's CSP; setting through the style object is allowed.
  const fill = h('div', { class: 'gauge-fill' });
  fill.style.width = '0%';
  const tick = pace !== null ? h('div', { class: 'gauge-pace', title: 'Where an even pace would be' }) : null;
  if (tick) tick.style.left = `${Math.max(0, Math.min(100, pace))}%`;
  requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${v}%`; }));
  return h('div', { class: 'gauge', 'data-tone': tone },
    h('div', { class: 'gauge-top' }, h('span', {}, label), h('span', { class: 'mono' }, `${Math.round(value)}${max === 100 ? '%' : `/${max}%`}`)),
    h('div', { class: 'gauge-track', role: 'meter', 'aria-label': label, 'aria-valuenow': Math.round(value), 'aria-valuemin': 0, 'aria-valuemax': max },
      fill, tick),
    sub && h('div', { class: 'gauge-sub' }, sub));
}

export function until(ms, now = Date.now()) {
  if (!ms) return '';
  const m = Math.round((ms - now) / 60000);
  if (m <= 0) return 'now';
  if (m < 60) return `${m}m`;
  if (m < 48 * 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
}
