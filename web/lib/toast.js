import { h } from './dom.js';

// One visible result for every action: green = done, yellow = working, red = failed. Replaces any toast already showing.
export function flash(tone, text) {
  let box = document.querySelector('.toasts');
  if (!box) { box = h('div', { class: 'toasts', 'aria-live': 'polite' }); document.body.append(box); }
  box.replaceChildren(h('div', { class: 'toast set-status', 'data-status': tone, role: tone === 'error' ? 'alert' : 'status' }, text));
  clearTimeout(flash.t);
  if (tone !== 'idle') flash.t = setTimeout(() => box.replaceChildren(), tone === 'error' ? 12000 : 5000);
}
