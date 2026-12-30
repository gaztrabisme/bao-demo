// Values that travel. A new target is added on top of what is still moving, so quick actions join into one movement
// and a change can turn back midway: the speed never jumps. Time here is drawn time: a late frame makes a movement
// longer, never a jump.
import { clamp } from '../../js/sea/geo.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => calm.matches;
export const TRAVEL = 740; // ms
export const ease = (t) => { const u = clamp(t, 0, 1) ** 0.84; return u * u * (3 - 2 * u); };

const all = new Set();
let now = 0;
let due = 0; // a change that comes in two parts, the tap and then its numbers, still ends as one
export const oneMovement = () => { due = now + TRAVEL; };
const rest = () => (due > now ? clamp(due - now, 420, TRAVEL) : TRAVEL);
export class Soft {
  constructor(v) { this.to = this.v = v; this.moves = []; all.add(this); }
  set(v, { ms = rest(), wait = 0, now: at = false } = {}) {
    if (at || reduced()) { this.to = this.v = v; this.moves = []; return this; }
    if (v === this.to) return this;
    this.moves.push({ from: this.to - v, t0: now + wait, ms });
    this.to = v;
    return this;
  }
  get moving() { return this.moves.length > 0; }
  tick() {
    if (!this.moves.length) return;
    this.moves = this.moves.filter((m) => now < m.t0 + m.ms);
    this.v = this.to + this.moves.reduce((sum, m) => sum + m.from * (1 - ease((now - m.t0) / m.ms)), 0);
  }
  drop() { all.delete(this); }
}
export function tickAll(dt) { now += Math.min(dt, 30); for (const s of all) s.tick(); }
export const anyMoving = () => { for (const s of all) if (s.moving && !s.quiet) return true; return false; };
