// Choosing a place: a leaf with the question, and one small leaf for each province.
import { h } from './dom.js';
import { W, plain } from './words.js';
import { PLACES } from './places.js';
import { block } from './leaf.js';
import { stub } from './paper.js';

export function pickerScreen({ chosen, tools, choose, onFilter }) {
  const items = PLACES.map(([id, name, lat, lon]) => {
    const b = h('button', { type: 'button', test: `province-${id}`, 'aria-current': id === chosen && 'true', onclick: () => choose(id) }, name);
    const p = plain(name);
    return { b, lat, lon, name: p, whole: p.replaceAll(' ', '') };
  });
  const none = h('p', { class: 'none', role: 'status' });
  // 0 the name starts with it, 1 one of its words does, 2 it is somewhere inside, 3 not there
  const rank = (i, q) => (i.name.startsWith(q) || i.whole.startsWith(q) ? 0 : ` ${i.name}`.includes(` ${q}`) ? 1 : i.name.includes(q) || i.whole.includes(q) ? 2 : 3);
  const left = () => items.filter((i) => !i.b.hidden);
  const input = h('input', {
    type: 'search', id: 'tim', test: 'picker-search', autocomplete: 'off', autocapitalize: 'off', placeholder: W.forInstance, spellcheck: 'false', enterkeyhint: 'go',
    oninput: () => {
      const q = plain(input.value);
      for (const i of items) { i.rank = q === '' ? 0 : rank(i, q); i.b.hidden = i.rank === 3; }
      places.append(...[...items].sort((a, b) => a.rank - b.rank).map((i) => i.b)); // the best first; the rest keep their order
      none.textContent = left().length ? '' : W.none;
      onFilter(dots());
    },
    onkeydown: (e) => { if (e.key === 'Enter' && left().length === 1) left()[0].b.click(); },
  });
  const dots = () => (plain(input.value) ? items.map(({ lat, lon, b }) => ({ lat, lon, on: !b.hidden })) : []);
  const hero = h('div', { class: 'slot hero', 'data-slot': 'pick' });
  const paper = block(h('div', { class: 'leaf leaf-pick' }, stub(), h('h1', { class: 'headline' }, W.ask),
    h('label', { for: 'tim' }, h('b', {}, W.where), ` ${W.search}`), input, none));
  const places = h('div', { class: 'places' }, items.map((i) => i.b));
  const el = h('div', { class: 'picker', test: 'picker' },
    h('section', { class: 'first first-pick' }, h('div', { class: 'hang' }, tools, paper), hero), places);
  return { nodes: [el], hero, paper, dots: [] };
}
