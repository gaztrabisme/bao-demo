// The first screen: one sentence over the painting, understood in five seconds (SPEC section 11).
import { h } from './dom.js';
import { W, vn, bind, gap } from './words.js';
import { svg, path } from './pen.js';
import { mercY } from './sea/geo.js';

const COMING = ['likely', 'possible'];
const NEAR = 4.5; // map degrees: a storm this close to a place reads as beside it

// `a` has a state and `front`, three lines; without them the screen waits.
export function frontScreen(a, { clock, details, choose, change }) {
  const hero = h('div', { class: 'slot', 'data-slot': 'front' });
  const words = h('div', { class: 'words', test: 'front-words', tabindex: '-1' }, a ? [
    h('p', { class: 'top', test: 'front-top' }, bindName(bind(a.front.top), a.province?.name)),
    h('h1', { class: 'big', test: 'front-big' }, whole(a.front.big, a.province?.name)),
    h('p', { class: 'below', test: 'front-below' }, bind(a.front.below)),
    change ? h('button', { type: 'button', class: 'go', test: 'to-details', onclick: details }, W.toDetails)
      : h('button', { type: 'button', class: 'go', test: 'choose-home', onclick: choose }, W.chooseHome),
  ] : h('p', { class: 'below', role: 'status' }, W.waitFront));
  const moves = a && a.state !== 'stale' && a.state !== 'down';
  const pause = moves && pauseButton(clock);
  const tools = h('div', { class: 'top-edge' }, change && h('button', { type: 'button', class: 'plate', test: 'change-province', 'aria-label': W.changeHome, onclick: change }, tooMany(a) ? W.change : W.changeHome), pause?.button);
  // the words come first for a keyboard and a reading voice
  const el = h('div', { class: `opening${moves && a.state !== 'quiet' ? ' dated' : ''}`, test: 'front', 'data-state': a?.state ?? 'wait', 'aria-busy': !a && 'true' }, words, tools, hero);
  return { nodes: [el], hero, words, drop: pause?.drop };
}

// At most 42 words on this screen: with a long name or a long hour the button takes its shorter words.
const count = (...said) => said.join(' ').split(/\s+/).filter(Boolean).length;
function tooMany(a) {
  if (!a) return false;
  const plate = a.time ? count(W.plateWind(short(a.time.earliest))) - (a.state === 'windy' ? 0 : 1) : a.state === 'quiet' ? 0 : 5;
  return plate + count(a.front.top, a.front.big, a.front.below, a.province?.name, W.toDetails, W.changeHome, document.querySelector('.unofficial').textContent) > 42;
}

// Large letters: a short name is never broken, a long one only between its words that belong apart.
const NBSP = '\u00a0';
function bindName(text, name) { return name ? text.replaceAll(name, name.replaceAll(' ', NBSP)) : text; }
function whole(text, name) {
  if (!name || !text.includes(name)) return text;
  const [before, after] = text.split(name);
  const words = name.split(' ');
  const parts = words.length > 2 ? [words.slice(0, 2), words.slice(2)] : [words];
  return [before, parts.flatMap((p, i) => [i ? ' ' : '', h('span', { class: 'whole' }, p.join(' '))]), after];
}

// The headline is set as large as its width allows; a long name makes it a little smaller instead of breaking, but
// never so small that it stops being the first thing seen: then the name takes two lines.
const LEAST = 1.86; // times the lines round it
export function fit({ words }) {
  const big = words.querySelector('.big');
  if (!big) return;
  big.style.fontSize = '';
  big.classList.remove('broken');
  const room = big.clientWidth;
  const widest = Math.max(0, ...[...big.querySelectorAll('.whole')].map((s) => s.offsetWidth));
  if (widest <= room) return;
  const size = (el) => parseFloat(getComputedStyle(el).fontSize);
  const fits = Math.floor(size(big) * (room / widest) * 10) / 10;
  if (fits >= LEAST * size(words.querySelector('.top'))) big.style.fontSize = `${fits}px`;
  else big.classList.add('broken');
}

function pauseButton(clock) {
  const button = h('button', { type: 'button', class: 'plate still', test: 'pause', onclick: () => { clock.toggle(); label(); } });
  const label = () => {
    const s = svg('0 0 24 24', 'sign');
    s.append(...(clock.paused ? [path('M7 4.5v15l12.5-7.5z', '')] : [path('M6 5h4.2v14H6z', ''), path('M13.8 5H18v14h-4.2z', '')]));
    button.replaceChildren(s);
    button.setAttribute('aria-label', clock.paused ? W.play : W.pause);
    button.hidden = clock.calm;
  };
  label();
  return { button, drop: clock.onChange(label) };
}

// Which moment the painting shows: the one that the words are about. `a` is an answer or the country's.
const HALF = 32; // of the 64 tries
const DAY = 864e5;
export function stepFor(a) {
  return (painting) => {
    const { times, places } = painting.map;
    const steps = times.map((_, i) => i);
    const first = (ok) => steps.find(ok);
    const storm = (i) => painting.storm(i);
    // no storm is painted where the words say that none is seen
    if (a.state === 'quiet' || a.state === 'windy') painting.need(Infinity);
    const chosen = () => {
      if (a.state === 'quiet') return 0;
      if (a.time) return first((i) => Date.parse(times[i]) >= Date.parse(a.time.earliest)) ?? 0;
      if (COMING.includes(a.state)) { // the country: the storm beside the first place that it may reach
        const hit = places.filter((p) => p.state === a.state);
        const beside = (i) => { const s = storm(i); return s && hit.some((p) => Math.hypot(s.x - p.lon, s.y - mercY(p.lat)) < NEAR); };
        return first(beside) ?? first(storm);
      }
      if (a.state === 'early') {
        const day = earlyDay(a);
        const then = day ? (i) => vn(times[i]).iso === day : (i) => Date.parse(times[i]) - Date.now() >= 3 * DAY;
        return first((i) => then(i) && storm(i)) ?? first((i) => then(i) && painting.members(i)) ?? first(storm);
      }
      if ((a.atSea ?? painting.members(0) >= HALF) && painting.members(0)) return 0;
      return first((i) => painting.members(i) >= HALF);
    };
    const most = () => steps.reduce((best, i) => (painting.members(i) > painting.members(best) ? i : best), 0);
    const step = chosen() ?? most();
    // too few tries, or too far apart, to turn the mean wind: it is still the storm that the words speak of
    if (!storm(step) && painting.members(step)) painting.need(1);
    return step;
  };
}
// The day that `early` names, as the server finds it: the first marked one, else the day after the last one shown.
function earlyDay({ outlook }) {
  if (!outlook?.length) return null;
  return outlook.find((o) => o.early)?.date ?? new Date(Date.parse(outlook[outlook.length - 1].date) + DAY).toISOString().slice(0, 10);
}

const short = (iso) => { const v = vn(iso); return W.moment(v, gap(vn(Date.now()).iso, v.iso)); };
// `Bão tối mai`: what the picture shows and when, if that is later than now. The time is said as under the headline.
export function moment() {
  const el = h('p', { class: 'moment', test: 'map-time' });
  el.hidden = true;
  return {
    el,
    set(iso, storm) {
      el.hidden = Date.parse(iso) <= Date.now();
      el.dataset.at = iso;
      el.textContent = el.hidden ? '' : bind(storm ? W.plateStorm(short(iso)) : W.plateWind(short(iso)));
    },
  };
}
