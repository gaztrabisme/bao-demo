// Paper in the wind. Only blank paper moves: the lower corner of the top leaf, the leaves underneath and the
// loose end of the cord. How far comes from the wind at the reader's place at the time shown on the painting.
import { h } from './dom.js';
import { clock } from './clock.js';
import { svg, path } from './pen.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lift = (ms) => (ms > 0 ? clamp((ms / 15) ** 1.15, 0.05, 1) : 0);

const gust = (t) => 0.5 * Math.sin(t * 0.9) + 0.3 * Math.sin(t * 2.1 + 1.3) + 0.2 * Math.sin(t * 4.3 + 4.1);

export class Paper {
  constructor(block) {
    this.block = block;
    this.under = [...block.querySelectorAll('.under')];
    const s = svg('0 0 130 64', 'corner');
    s.innerHTML = '<defs><linearGradient id="turned" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf6"/><stop offset=".55" stop-color="#ece5d3"/><stop offset="1" stop-color="#b9b09a"/></linearGradient>'
      + '<linearGradient id="below" x1="0" y1="0" x2="1" y2="1"><stop offset=".3" stop-color="#8f8774"/><stop offset="1" stop-color="#e4dcc8"/></linearGradient></defs>';
    this.lines = ['below', 'shade', 'flap'].map((c) => path('', c));
    s.append(...this.lines);
    block.append(s);
    this.corner = s;
    this.cord = [...block.parentElement.querySelectorAll('.loose')];
    this.t = 2;
    this.goal = this.now = 0;
    this.side = 1;
    this.pose();
    clock.add(block, (dt) => this.step(dt));
  }

  wind(u, v) { // m/s, east and north
    this.goal = lift(Math.hypot(u, v));
    this.side = u > 0.3 ? -1 : 1; // the corner on the side the wind comes from is the one it gets under
    if (!clock.moving) { this.now = this.goal; this.pose(); }
  }

  step(dt) {
    if (!this.goal && !this.now) return;
    this.t += dt * (0.7 + 1.9 * this.now);
    this.now += (this.goal - this.now) * Math.min(1, dt * 1.6);
    if (this.now < 0.002) this.now = 0;
    this.pose();
  }

  pose() {
    const { now: L, side } = this;
    const g = 0.72 + 0.34 * gust(this.t);
    const a = 20 + 88 * L * g; // along the bottom edge
    const b = 9 + 34 * L * (0.8 + 0.3 * gust(this.t * 1.3 + 2)); // up the side
    const [A, B] = [[130 - a, 64], [130, 64 - b]];
    const n = (a * b) / Math.hypot(a, b) ** 2;
    const T = [130 - 2 * n * b * 0.92, 64 - 2 * n * a * 0.80]; // the corner itself, folded over
    const bow = 0.16;
    const flap = `M${A}Q${A[0] + (T[0] - A[0]) * 0.35} ${A[1] + (T[1] - A[1]) * (0.35 + bow)} ${T}Q${T[0] + (B[0] - T[0]) * 0.6} ${T[1] + (B[1] - T[1]) * (0.6 - bow)} ${B}Z`;
    this.lines[0].setAttribute('d', `M${A}L${B}L130 64Z`);
    this.lines[1].setAttribute('d', `M${A[0] - 5} 64L${T[0] - 5} ${T[1] + 3}L${B[0]} ${B[1] - 6}L${B}Z`);
    this.lines[2].setAttribute('d', flap);
    this.corner.style.transform = side < 0 ? 'scaleX(-1)' : '';
    this.corner.classList.toggle('left', side < 0);
    this.under.forEach((u, i) => {
      const turn = side * (0.25 + 1.5 * L * (0.6 + 0.4 * gust(this.t * 0.8 - i * 0.7))) * (i ? 0.6 : 1);
      u.style.transform = `rotate(${turn.toFixed(3)}deg) translateY(${(2 + i * 2 + 3 * L).toFixed(1)}px)`;
    });
    if (this.cord.length) {
      const x = side * -(4 + 40 * L * (0.75 + 0.4 * gust(this.t * 1.1 + 5)));
      const d = `M238 15C${238 + x * 0.1} 34 ${238 + x * 0.5} 48 ${238 + x} ${66 - Math.abs(x) * 0.3}`;
      for (const p of this.cord) p.setAttribute('d', d);
    }
  }

  drop() { clock.remove(this.block); }
}

// A leaf is torn off only because the reader chose another day. It leaves with the wind; in still air it falls.
export function tear(leaf, u, v) {
  if (!clock.moving) return;
  const page = leaf.cloneNode(true);
  page.removeAttribute('data-test');
  page.classList.add('torn');
  page.setAttribute('aria-hidden', 'true');
  leaf.after(page);
  const speed = Math.hypot(u, v);
  const k = clamp(speed / 12, 0, 1);
  const dx = speed > 0.5 ? (u / speed) * (30 + 150 * k) : 6;
  const dy = speed > 0.5 ? (-v / speed) * (30 + 110 * k) + 70 * (1 - k) : 90;
  const spin = (dx < 0 ? -1 : 1) * (14 + 50 * k);
  page.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${dx * 0.12}px,${dy * 0.12 - 5}px) rotate(${spin * 0.2}deg) skewY(${spin * 0.12}deg)`, opacity: 1, offset: 0.3 },
    { transform: `translate(${dx}px,${dy}px) rotate(${spin}deg) skewY(${spin * -0.2}deg)`, opacity: 0 },
  ], { duration: 780, easing: 'cubic-bezier(.4,.1,.7,.7)', fill: 'both' }).finished.then(() => page.remove(), () => page.remove());
}

// What is left under the staples of all the days already torn off.
export function stub() {
  const s = svg('0 0 400 12', 'stub');
  s.setAttribute('preserveAspectRatio', 'none');
  let d = 'M0 0H400V7';
  for (let x = 400, i = 0; x > 0; i++) { x -= 3 + ((i * 7919) % 9); d += `L${Math.max(0, x)} ${(5 + ((i * 104729) % 50) / 10 + 1.6 * Math.sin(x / 31)).toFixed(1)}`; }
  s.append(path(`${d}V0Z`, 'rest'));
  return h('div', { class: 'binding', 'aria-hidden': 'true' }, h('i'), h('i'), s);
}

export function cord() { // on a wide screen the board hangs from a nail; one end of the cord is left loose
  const s = svg('0 0 476 92', 'cord');
  for (const c of ['', 'hemp']) s.append(path('M34 92L238 14L442 92', c), path('M238 15v50', `loose ${c}`));
  s.insertAdjacentHTML('beforeend', '<circle cx="238" cy="14" r="6.5" fill="#d9c08c" stroke="#120804" stroke-width="2"/><circle cx="236.4" cy="12" r="2" fill="#fff6dc"/>');
  return s;
}

export function moon(day) { // the moon of this lunar day: full on the 15th
  const s = svg('0 0 24 24', 'moon');
  const k = Math.cos((day / 29.53) * 2 * Math.PI); // 1 new, -1 full
  const waxing = day < 14.8;
  const r = 10;
  s.innerHTML = `<circle cx="12" cy="12" r="${r}" class="dark"/><path class="lit" d="M12 2A${r} ${r} 0 0 ${waxing ? 1 : 0} 12 22A${Math.abs(k) * r} ${r} 0 0 ${(k > 0) === waxing ? 0 : 1} 12 2Z"/>`;
  return s;
}
