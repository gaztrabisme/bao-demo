// The edge where one coat of lacquer has been sanded through to the next: a few hairlines that wander and never
// cross, in the colours of the coats. The same edge every time.
import { dice } from '../../js/sea/geo.js';

const NS = 'http://www.w3.org/2000/svg';
export const s = (tag, attrs = {}, ...kids) => { // an SVG element
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
};
const COATS = [['#7a3b22', 1.4], ['#8c9a86', 0.8], ['#dfcdab', 0.7], ['#4d5b4c', 0.8], ['#5a2a1a', 1.2]];
export function worn(seed, { w = 1440, high = 34 } = {}) {
  const roll = dice(seed * 7919 + 3);
  const waves = Array.from({ length: 5 }, (_, i) => [(1 + i * 1.7 + roll()) * 0.0042, roll() * 6.3, 1 / (1 + i * 0.9)]);
  const wander = (x) => waves.reduce((sum, [f, p, a]) => sum + a * Math.sin(x * f * 2 + p), 0);
  const gaps = COATS.map(() => [roll() * 6.3, 0.0035 + roll() * 0.004]);
  let base = [];
  const lines = COATS.map(([colour, width], k) => {
    const row = [];
    for (let x = 0, i = 0; x <= w; x += 8, i++) {
      const y = k === 0 ? high * 0.32 + wander(x) * high * 0.1 : base[i] + 1.2 + (1 + Math.sin(x * gaps[k][1] * 2 + gaps[k][0])) * high * 0.055;
      row.push(y);
    }
    base = row;
    return s('path', { d: `M${row.map((y, i) => `${i * 8} ${y.toFixed(1)}`).join('L')}`, fill: 'none', stroke: colour, 'stroke-width': width, 'vector-effect': 'non-scaling-stroke' });
  });
  return s('svg', { class: 'worn', viewBox: `0 0 ${w} ${high}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, lines);
}
// Words on top of a picture, on a dark plate of their own size so that they can be read on any colour.
export function tag(x, y, words, { cls = '', size = 15, anchor = 'middle' } = {}) {
  const wide = String(words).length * size * 0.5 + 9;
  const left = anchor === 'middle' ? x - wide / 2 : anchor === 'end' ? x - wide + 4 : x - 5;
  return s('g', { class: `tag ${cls}` }, s('rect', { x: left, y: y - size * 0.86, width: wide, height: size * 1.16 }), s('text', { x, y, 'text-anchor': anchor, style: `font-size:${size}px` }, words));
}
