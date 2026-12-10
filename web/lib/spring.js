export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Damped spring from `from` to `to`. Under reduced motion it jumps straight to `to`.
export function spring(from, to, onUpdate, { stiffness = 170, damping = 22 } = {}) {
  if (reducedMotion() || from === to) {
    onUpdate(to);
    return { stop() {}, finished: Promise.resolve() };
  }
  const range = Math.abs(to - from) || 1;
  let x = from, v = 0, last = performance.now(), raf, done;
  const finished = new Promise((r) => (done = r));
  const step = (now) => {
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    v += (-stiffness * (x - to) - damping * v) * dt;
    x += v * dt;
    if (Math.abs(x - to) < 0.002 * range && Math.abs(v) < 0.02 * range) {
      onUpdate(to);
      return done();
    }
    onUpdate(x);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return { stop() { cancelAnimationFrame(raf); done(); }, finished };
}

const place = (el, p, dx, dy) => {
  el.style.opacity = Math.max(0, Math.min(p, 1));
  el.style.transform = `translate(${dx * (1 - p)}px, ${dy * (1 - p)}px) scale(${0.985 + 0.015 * p})`;
};

export function enter(el, { dx = 0, dy = 12 } = {}) {
  const a = spring(0, 1, (p) => place(el, p, dx, dy));
  a.finished.then(() => { el.style.opacity = ''; el.style.transform = ''; });
  return a;
}

// Reverse of enter: p goes 0 -> 1 as the view leaves.
export function leave(el, { dx = 0, dy = 0 } = {}) {
  return spring(0, 1, (p) => place(el, 1 - p, -dx, -dy), { stiffness: 480, damping: 46 }); // exits fast so old and new text never overlap
}
