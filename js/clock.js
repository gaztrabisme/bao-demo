// One clock for everything that moves. It ticks at most 30 times a second, only for what is on the screen,
// and stops for the pause button, a hidden tab and readers who asked their device for less motion.
const GAP = 1000 / 31;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const parts = new Map(); // element -> { step, seen }
const told = new Set();
let paused = false;
let frame = 0;
let last = 0;

const seen = new IntersectionObserver((list) => {
  for (const e of list) if (parts.has(e.target)) parts.get(e.target).seen = e.isIntersecting;
  run();
}, { rootMargin: '30px' });

export const clock = {
  get calm() { return calm.matches; },
  get paused() { return paused; },
  get moving() { return !paused && !document.hidden && !calm.matches; },
  add(el, step) { parts.set(el, { step, seen: false }); seen.observe(el); },
  remove(el) { parts.delete(el); seen.unobserve(el); },
  toggle() { paused = !paused; run(); },
  onChange(f) { told.add(f); return () => told.delete(f); }, // the answer stops it
};

function run() {
  const on = clock.moving && [...parts.values()].some((p) => p.seen);
  if (on && !frame) { last = 0; frame = requestAnimationFrame(beat); }
  if (!on && frame) { cancelAnimationFrame(frame); frame = 0; }
}
function beat(now) {
  frame = requestAnimationFrame(beat);
  const gone = now - last;
  if (last && gone < GAP) return;
  const dt = last ? Math.min(gone, 120) / 1000 : 0;
  last = now;
  for (const p of parts.values()) if (p.seen) p.step(dt, gone);
}
const changed = () => { run(); told.forEach((f) => f()); };
document.addEventListener('visibilitychange', changed);
calm.addEventListener('change', changed);
