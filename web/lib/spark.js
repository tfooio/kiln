import { spring } from './spring.js';
import { svg } from './dom.js';

const W = 120, H = 36, PAD = 3;

// y values in 0..1, 1 = top. A single point becomes a flat line.
function normalize(series) {
  if (!series.length) return [];
  const s = series.length === 1 ? [series[0], series[0]] : series;
  const lo = Math.min(...s), hi = Math.max(...s);
  return s.map((v) => (hi === lo ? 0.5 : (v - lo) / (hi - lo)));
}

function resample(a, n) {
  if (a.length === n) return a;
  return Array.from({ length: n }, (_, i) => {
    const t = (i * (a.length - 1)) / (n - 1);
    const l = Math.floor(t), r = Math.min(l + 1, a.length - 1);
    return a[l] + (a[r] - a[l]) * (t - l);
  });
}

export function createSpark(series = []) {
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'spark', 'aria-hidden': 'true' });
  const area = svg('path', { class: 'spark-area' });
  const line = svg('path', { class: 'spark-line' });
  el.append(area, line);
  let shown = [], anim;

  function draw(ys) {
    shown = ys;
    line.classList.toggle('flat', !ys.length);
    if (!ys.length) {
      line.setAttribute('d', `M0 ${H / 2}H${W}`);
      area.setAttribute('d', '');
      return;
    }
    const d = 'M' + ys.map((y, i) => `${((i * W) / (ys.length - 1)).toFixed(1)} ${(PAD + (1 - y) * (H - 2 * PAD)).toFixed(1)}`).join('L');
    line.setAttribute('d', d);
    area.setAttribute('d', `${d}L${W} ${H}L0 ${H}Z`);
  }

  // Morph from what is on screen to the new series so a data update reads as a change, not a redraw.
  function set(next) {
    const to = normalize(next);
    anim?.stop();
    if (!shown.length || !to.length) return draw(to);
    const n = Math.max(shown.length, to.length), a = resample(shown, n), b = resample(to, n);
    anim = spring(0, 1, (p) => draw(a.map((v, i) => v + (b[i] - v) * p)));
  }

  draw(normalize(series));
  return { el, set };
}
