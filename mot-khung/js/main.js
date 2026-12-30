// One living map in three depths. The state is small: where, how deep, choosing or not, which hour, run and layer.
// Every change sets that state, lets the style sheet lay the page out anew, and then everything travels from where
// it was to where it now belongs.
import { h } from '../../js/dom.js';
import { svg, path } from '../../js/pen.js';
import { W, vn, vnDay, phrase, bind, cap, plain, windFrom, howText } from '../../js/words.js';
import { PLACES, placeById } from '../../js/places.js';
import { clock } from '../../js/clock.js';
import { stepFor, moment } from '../../js/front.js';
import { mercY, clamp } from '../../js/sea/geo.js';
import { fmt } from '../../hau-truong/js/fmt.js';
import { C, fill } from './copy.js';
import { ease, reduced, tickAll, anyMoving, oneMovement, TRAVEL } from './soft.js';
import { Scene, COUNTRY, LAYERS } from './scene.js';
import { Chart, LEVELS, STORM } from './chart.js';
import * as data from './data.js';

const root = document.documentElement;
const $ = (s) => document.querySelector(s);
const wide = matchMedia('(min-width: 900px), (min-aspect-ratio: 5/4)');
const short = matchMedia('(max-height: 560px) and (min-aspect-ratio: 5/4)');
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
const NB = '\u00a0';
const TONES = { likely: [18, 8, 5], possible: [18, 8, 5], stale: [38, 35, 32], down: [38, 35, 32], wait: [38, 35, 32] };
const toneOf = (s) => TONES[s] ?? [12, 58, 46];
const good = (a) => a && a.state !== 'stale' && a.state !== 'down';

let under = null; // the fourth depth (deep.js), fetched when it is asked for
let opening = null;
const S = { stop: 1, trail: [], place: placeById(store.get('noi')) ? store.get('noi') : null, depth: 0, pick: false, run: null, layer: 0, hour: null, answer: null, runs: null, map: null, playing: false,
  picking: 'home', other: null, count: null, up: false, panel: null };
let ticket = 0;
let waiting = 0; // changes whose numbers are still on the way
let touch = [innerWidth / 2, innerHeight - 90]; // where the last touch was: deeper coats are sanded free from there

const scene = new Scene();
const chart = new Chart();
scene.places = PLACES.map(([id, name, lat, lon]) => ({ id, name, x: lon, y: mercY(lat) }));
const placeOf = (id) => scene.places.find((p) => p.id === id);

// ------------------------------------------------------------------------------------------------ what is on the page
const say = h('div', { class: 'say', 'aria-live': 'polite' });
const late = h('p', { class: 'late', role: 'status', hidden: true }, C.loading);
const facts = h('div', { class: 'side facts' });
const twin = h('button', { type: 'button', class: 'twin chart-more', test: 'compare', onclick: () => { if (S.other) stopCompare(); else go({ pick: true, picking: 'other' }); } }, C.compare);
const other = h('div', { class: 'other', 'aria-live': 'polite' });
const sign = (d) => { const s = svg('0 0 24 24', 'sign'); s.append(...d.map((x) => path(x, ''))); return s; };
const GO = ['M7 4.5v15l12.5-7.5z'];
const STOP = ['M6 5h4.2v14H6z', 'M13.8 5H18v14h-4.2z'];

const UNDER = 'Hậu trường';
const dial = h('div', { class: 'dial', test: 'depth', role: 'group', 'aria-label': C.depth_label }, h('i', { 'aria-hidden': 'true' }),
  [...C.depth, UNDER].map((name, d) => h('button', { type: 'button', test: `depth-${d}`, 'aria-pressed': 'false', onclick: () => go({ depth: d, pick: false }) }, name)));
dial.classList.add('four');
for (const pointed of ['pointerenter', 'focus', 'pointerdown']) dial.querySelector('[data-test="depth-3"]').addEventListener(pointed, () => openUnder().then(() => under?.prepare())); // nothing of it is loaded before its key is pointed at
const pause = h('button', { type: 'button', test: 'pause', onclick: () => { clock.toggle(); label(); } });
const label = () => { pause.replaceChildren(sign(clock.paused ? GO : STOP)); pause.setAttribute('aria-label', clock.paused ? W.play : W.pause); pause.hidden = clock.calm; };
clock.onChange(label);
label();
const size = h('button', { type: 'button', test: 'text-size', onclick: () => { root.dataset.size = String(((Number(root.dataset.size) || 1) % 3) + 1); store.set('co-chu', root.dataset.size); sized(); forgetWidths(); fit(); place_(true); markHours(); } }, 'Aa');
const sized = () => size.setAttribute('aria-label', `${W.size}: đang ${W.sizes[(Number(root.dataset.size) || 1) - 1]}. Bấm để đổi`);
sized();
const tools = h('div', { class: 'tools' }, pause, size);

// the chart
const plot = h('div', { class: 'plot' });
const play = h('button', { type: 'button', test: 'play', onclick: () => setPlaying(!S.playing) });
const title = h('span', { class: 'title' });
const days = h('div', { class: 'days chart-more' });
const eight = h('span', { class: 'on-chart eight chart-more' }, C.strong_line);
const six = h('span', { class: 'on-chart six chart-more' }, C.level6);
const two = h('span', { class: 'on-chart two chart-more', hidden: true });
const pasts = h('div', { class: 'pasts' });
const share = h('span', { class: 'share' });
const computed = h('span', { class: 'computed chart-more' });
const notes = h('div', { class: 'notes chart-more' }, computed, h('span', {}, C.six_hours));
const nowAt = h('span', { class: 'on-chart now chart-more' }, C.now);
const hour = h('span', { class: 'on-chart hour chart-more' });
const ticks = [10, 20].map((v) => h('span', { class: 'on-chart tick chart-more' }, `${v}${NB}m/s`));
const empty = h('p', { class: 'empty chart-more', hidden: true });
const head = h('div', { class: 'chart-head chart-more' }, play, title, share);
const box = h('div', { class: 'chart', test: 'chart', role: 'slider', 'aria-valuemin': 0, 'aria-valuemax': 20 }, chart.hits, plot,
  head, days, ticks, six, eight, nowAt, two, pasts, hour, empty, notes);
const forgetWidths = () => { for (const e of [when, eight, six, nowAt, two, ...ticks]) e.wide = 0; said = null; };
const grip = () => h('button', { type: 'button', class: 'grip', test: 'sheet', 'aria-label': W.toDetails, 'aria-expanded': 'false', onclick: () => raise(!S.up) });

// depth 2
const chips = C.layers.map((name, k) => h('button', { type: 'button', test: `layer-${LAYERS[k]}`, onclick: () => setLayer(k) }, h('span', {}, name)));
const runBox = h('div', { 'aria-live': 'polite' });
const olderButton = h('button', { type: 'button', class: 'link', test: 'older', 'aria-pressed': 'false', onclick: () => setOlder(!S.older) }, C.older_runs);
const olderNote = h('p', { class: 'fine', hidden: true }, C.older_note);
const howBox = h('div', { class: 'how fine', hidden: true });
const howButton = h('button', { type: 'button', class: 'link', test: 'how', 'aria-expanded': 'false', onclick: () => { howBox.hidden = !howBox.hidden; howButton.setAttribute('aria-expanded', String(!howBox.hidden)); if (!howBox.hidden) raise(true); fit(); if (!howBox.hidden) howBox.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'instant' : 'smooth' }); } }, C.how);
const hint = h('p', { class: 'fine' }, C.point_hint);
const mapNote = h('p', { class: 'fine map-note', 'aria-live': 'polite' });
const lowNote = h('p', { class: 'fine', hidden: true }, C.pressure_note);
const deep = h('div', { class: 'side deep' }, grip(), h('div', { class: 'layers', role: 'group', 'aria-label': C.layers_title }, h('h2', {}, C.layers_title), chips),
  h('div', { class: 'roll', tabindex: '-1' }, mapNote, lowNote, runBox, hint, h('div', {}, olderButton), olderNote, h('div', {}, howButton), howBox));
const pin = h('div', { class: 'pin', hidden: true });
const point = h('div', { class: 'plate point', test: 'point', role: 'status', hidden: true });

// another place
const search = h('input', { type: 'search', test: 'search', placeholder: C.search_place, 'aria-label': C.search_place, autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search', oninput: () => filter(), onkeydown: (e) => { if (e.key === 'Enter') { const first = list.querySelector('button'); if (first) choose(first.dataset.id); } } });
const list = h('ul', {});
const none = h('p', { class: 'fine', role: 'status' }, C.tap_map);
const pick = h('div', { class: 'pick' }, h('label', {}, search), none, list);
const hovered = h('span', { class: 'plate hovered', hidden: true });
const items = PLACES.map(([id, name]) => h('li', {}, h('button', { type: 'button', test: `place-${id}`, 'data-id': id, onclick: () => choose(id) }, name)));

const when = moment(); // the small plate at the storm, as on today's front
delete when.el.dataset.test;
scene.names.append(when.el, pin);
const main = $('main');
main.replaceChildren(scene.el, chart.canvas, say, other, twin, late, facts, box, deep, pick, tools);
scene.el.append(point, hovered);
$('.foot').prepend(dial);
$('.example').hidden = data.scenario === 'live';

// ------------------------------------------------------------------------------------------------ the answer in words
const words = (text) => bind(text).split(' ').flatMap((w, i) => [i ? ' ' : '', h('span', { class: 'w' }, w)]);
function sayAnswer(a) {
  const name = S.place && placeById(S.place)[1];
  const button = (text, cls = '') => h('button', { type: 'button', class: `home ${cls}`, test: 'change-home', 'aria-label': name ? `${name}. ${C.change_home}` : text, onclick: () => go({ pick: true, picking: 'home' }) }, h('span', {}, text));
  const { big, below } = a.front;
  const top = name && a.state === 'stale' ? fill(C.stale_place, { P: name }) : a.front.top;
  const at = name ? top.indexOf(name) : -1;
  return h('div', {},
    at < 0 && name ? h('p', { class: 'top' }, h('span', { class: 'w' }, button(name))) : null,
    h('p', { class: 'top' }, at < 0 ? words(top) : [words(top.slice(0, at).trim()), ' ', h('span', { class: 'w' }, button(name)), top.length > at + name.length ? ' ' : null, words(top.slice(at + name.length).trim())]),
    h('h1', { class: 'big', test: 'front-big' }, words(big)),
    h('p', { class: 'below' }, bind(below)),
    name ? null : button(W.chooseHome, 'choose'));
}
const nothing = (a) => a?.state === 'down' && S.place && fill(C.no_data_place, { place: placeById(S.place)[1] });
function sayFacts(a) {
  const t = a.text ?? {};
  const has = good(a) && S.runs;
  const { N, W: strong, C: centre } = S.count ?? {};
  const mark = svg('0 0 16 16', 'stormy');
  mark.append(path(STORM, ''));
  // the last sentence of `counted_both` (some have both) is left out where no run can have both
  const both = N !== undefined && fill(C.counted_both.slice(0, strong + centre > N ? undefined : C.counted_both.indexOf('. ') + 1), { N, P: S.place && placeById(S.place)[1], W: strong, C: '{C}' }).split('{C}');
  facts.replaceChildren(grip(), h('div', { class: 'roll', tabindex: '-1' },
    t.when && h('p', { class: 'strong' }, bind(t.when)),
    t.level && h('p', { class: 'strong' }, t.level),
    has && S.count?.raised && h('p', { test: 'raised' }, S.count.n8 ? fill(C.level_raised, { n8: S.count.n8 }) : C.level_raised_none),
    !t.when && (nothing(a) || t.headline) && h('p', { class: 'strong' }, bind(nothing(a) || t.headline)),
    t.sure && h('p', {}, bind(t.sure)),
    has && both && h('p', { test: 'counted' }, N ? h('i', { class: 'swatch' }) : null, both[0], centre ? mark : null, String(centre), both[1]),
    has && centre > strong && h('p', {}, C.why_centre),
    has && N > 0 && S.count.until && h('p', { class: 'fine' }, W.farDays),
    t.effect && h('p', {}, t.effect),
    t.after && h('p', {}, bind(t.after)),
    has && h('p', { class: 'fine' }, C.wind_unit, ' ', C.real_wind_note),
    !good(a) && t.official && h('p', {}, t.official)));
  howBox.replaceChildren(...howText(a.province ? a : null).map((x) => h('p', {}, x)), h('p', {}, C.source), h('button', { type: 'button', class: 'link', onclick: () => go({ depth: 3, pick: false }) }, W.toAdvanced));
}
const force = (v) => { const n = [0.3, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2].filter((x) => v >= x).length; return n >= 8 ? `cấp${NB}8${NB}trở${NB}lên` : `cấp${NB}${n} (${fmt.unit(v, 1, 'm/s')})`; };
function runWords(k) {
  const P = placeById(S.place)[1];
  const { wind, stormKm, times } = S.runs;
  const top = Math.max(...wind[k]);
  const km = (stormKm?.[k] ?? []).filter((x) => x !== null);
  return [fill(C.run_summary, { N: k + 1, P, W: force(top), T: phrase(times[wind[k].indexOf(top)]) }),
    S.count && (S.count.runs.has(k) ? C.counted_run : C.not_counted_run),
    km.length ? fill(C.run_storm, { P, K: fmt.number(Math.min(...km)) }) : C.run_no_storm,
    S.count?.until && !S.count.runs.has(k) && S.count.late.has(k) && W.farDays].filter(Boolean);
}
function sayRun() {
  if (!S.runs) { runBox.replaceChildren(h('p', {}, nothing(S.answer) || (S.answer?.text?.headline ?? S.answer?.front?.big ?? ''))); return; }
  runBox.replaceChildren(...(S.run === null ? [h('h2', {}, C.runs_title), h('p', {}, C.runs_hint)]
    : [h('div', { class: 'run-head' }, h('h2', {}, fill(C.run_n, { N: S.run + 1 })), h('button', { type: 'button', class: 'link', test: 'all-runs', onclick: () => setRun(null) }, C.all_runs)), ...runWords(S.run).map((t) => h('p', {}, bind(t)))]));
  fit();
}
const keyEnds = (k, flat) => { const [a, b] = k === 1 ? (flat ? ['992', '1014'] : ['970', '1010']) : ['0', flat ? '6' : '10']; return [a, h('i', {}), `${b}${NB}hPa`]; };
function sayMap() { // what the map shows, in one line, with the key of its colours
  const ownRun = layerNow() === 1 && S.run !== null;
  const flat = scene.weak || scene.skyFailed; // the older painting, with its own colours and no gold line
  const key = S.layer === 1 || S.layer === 2;
  const clouds = !flat && scene.kind === 'wind' && scene.stormy;
  const line = S.layer === 2 ? (flat ? C.spread_note : `${C.differ_line}.`) : S.layer === 3 && scene.paths.length ? C.paths_note : ownRun ? fill(C.one_run_note, { N: S.run + 1 })
    : [S.layer === 0 && clouds && C.cloud_drawn, S.run !== null && S.layer !== 1 ? C.mean_wind_only : C.mean_note].filter(Boolean).join(' ');
  mapNote.replaceChildren(...[key && h('span', { class: flat ? 'key plain' : 'key', 'data-k': S.layer }, ...keyEnds(S.layer, flat)), line].filter(Boolean));
  lowNote.hidden = S.layer !== 1 && (flat || S.layer !== 2);
  lowNote.textContent = S.layer === 2 ? C.spread_note : C.pressure_note;
  scene.whose(ownRun ? S.run : null);
  fit();
}

// ------------------------------------------------------------------------------------------------ the sheet of words
// It is as high as whole pieces of text need: nothing is cut in half at its edge.
function whole(roll, room, least = 0) {
  const top = rect(roll).top - roll.scrollTop;
  let end = 0;
  for (const e of roll.querySelectorAll('p, h2, .run-head, .link')) {
    const r = e.getBoundingClientRect();
    if (r.height && (r.bottom - top <= room || (!end && least))) end = Math.max(end, r.bottom - top);
  }
  return Math.ceil(end || room);
}
const sheets = [facts, deep];
function fit() {
  if (S.depth === 3) { if (!S.pick) under?.fit(); return; }
  const el = S.depth === 1 ? facts : S.depth === 2 ? deep : null;
  if (!el || S.pick) return;
  const roll = el.querySelector('.roll');
  if (!roll) return;
  const [hi, foot] = [innerHeight, rect($('.foot')).height];
  const chrome = rect(roll).top - rect(el).top;
  if (wide.matches) {
    const from = sideTop();
    root.style.setProperty('--side-top', `${from}px`);
    const under = short.matches ? foot + 4 : foot + box.offsetHeight + 6;
    roll.style.height = `${whole(roll, hi - under - from - chrome - 8, 1)}px`;
    el.classList.toggle('more', roll.scrollHeight > roll.offsetHeight + 12);
    return;
  }
  const head_ = Math.max(rect(sayNow()).height, S.other ? rect(other).height : 0);
  const first = Math.max(whole(roll, 1, 1), el === deep ? 34 * (Number(root.dataset.size) > 1 ? 1.2 : 1) : 0); // room for two lines, so that the chart stands still
  const bare = 'bare' in root.dataset;
  const peek = bare ? whole(roll, 200, 1) + chrome + 8 : Math.max(first + chrome + 4, Math.min(200, Math.floor(hi - labelHigh() - hi * (hi < 740 ? 0.392 : 0.43) - head_ - 10 - box.offsetHeight - foot)));
  setPeek(peek);
  const room = hi - labelHigh() - 60 - foot - chrome - 10 - head_ - 8;
  const h_ = S.up ? whole(roll, room, 1) : whole(roll, peek - chrome - 2, 1);
  roll.style.height = `${h_}px`;
  el.classList.toggle('more', roll.scrollHeight > h_ + 6);
  const height = Math.max(h_ + chrome + 10, peek + box.offsetHeight); // drawn up, it covers the whole chart, never half of it
  for (const e of sheets) e.style.setProperty('--sheet', S.up && e === el ? `${height}px` : 'var(--peek)');
  lift(S.up ? height : 0, head_);
}
// The place and its answer ride on top of the sheet: the name can be tapped however high the sheet stands.
function lift(height, head_ = Math.max(say.offsetHeight, S.other ? other.offsetHeight : 0)) {
  const up = Math.max(0, Math.round(height - peeked - box.offsetHeight - 2));
  root.style.setProperty('--lift', `${-up}px`);
  root.style.setProperty('--cover', `${up ? -head_ - 10 : 0}px`);
}
function setPeek(peek) { if (peek === peeked) return; peeked = peek; root.style.setProperty('--peek', `${peek}px`); if (ready && !placing) queueMicrotask(() => place_()); }
let peeked = 0;
let placing = false;
const sayNow = () => say.querySelector(':scope > div:not(.old)') ?? say;
const labelHigh = () => $('.example').offsetHeight;
function sideTop() {
  const said_ = rect(sayNow());
  let y = said_.bottom;
  if (S.other) { root.style.setProperty('--other', `${Math.round(said_.bottom + (short.matches ? 4 : 12))}px`); y = rect(other).bottom; }
  if (twinBelow) y += short.matches ? 32 : 40;
  return Math.round(y + (short.matches ? 6 : 12));
}
function raise(on) {
  if (wide.matches || on === S.up) return;
  S.up = on;
  if (on) root.dataset.up = ''; else delete root.dataset.up;
  for (const e of document.querySelectorAll('.grip')) { e.setAttribute('aria-expanded', String(on)); e.setAttribute('aria-label', on ? W.back : W.toDetails); }
  if (!on) for (const e of sheets) { const r = e.querySelector('.roll'); if (r) r.scrollTop = 0; }
  fit();
}
let pull = null;
let pulled = 0; // a pull is not also a tap
function pulls(e) {
  e.addEventListener('pointerdown', (ev) => { if (!wide.matches && (!S.up || !ev.target.closest('.roll'))) pull = { y: ev.clientY, h: rect(e).height, up: S.up, on: false }; });
  e.addEventListener('pointermove', (ev) => {
    if (!pull) return;
    const dy = pull.y - ev.clientY;
    if (!pull.on) { if (Math.abs(dy) < 7) return; pull.on = true; e.setPointerCapture(ev.pointerId); e.classList.add('held'); if (dy > 0) raise(true); }
    const height = clamp(pull.h + dy, 60, innerHeight - labelHigh() - 150 - rect($('.foot')).height);
    e.style.setProperty('--sheet', `${height}px`);
    lift(height);
  });
  const end = (ev) => {
    if (pull?.on) {
      pulled = performance.now();
      e.classList.remove('held');
      const dy = pull.y - ev.clientY;
      const up = pull.up ? dy > -40 : dy > 30;
      if (up === S.up) fit(); else raise(up);
    }
    pull = null;
  };
  e.addEventListener('pointerup', end);
  e.addEventListener('pointercancel', end);
  e.addEventListener('click', (ev) => { if (performance.now() - pulled < 250) { ev.stopPropagation(); ev.preventDefault(); } }, true);
}
sheets.forEach(pulls);
let panelTimer = 0;
let gone = -1000; // when the last words left their place
function showPanel() { // what goes is gone before the next words come; behind a travelling headline neither is seen
  const next = S.pick ? null : [null, facts, deep, under?.el][S.depth];
  clearTimeout(panelTimer);
  if (next === S.panel) return;
  if (S.panel) { S.panel.classList.remove('on'); S.panel = null; gone = performance.now(); }
  const wait = gone + 130 - performance.now();
  const come = () => { S.panel = next; next?.classList.add('on'); };
  if (reduced() || !ready || wait <= 0) come(); else panelTimer = setTimeout(come, wait);
}

// ------------------------------------------------------------------------------------------------ where things belong
const rect = (e) => e.getBoundingClientRect();
let twinBelow = false;
function placeTwin() {
  const D = S.depth === 3 ? 0 : S.depth;
  twin.textContent = S.other ? C.stop_compare : C.compare;
  twin.dataset.test = S.other ? 'stop-compare' : 'compare';
  twin.style.display = D && S.runs ? '' : 'none';
  if (!D || !S.runs) { twinBelow = false; return; }
  const word = S.other ? other.querySelector('.top span') : sayNow().querySelector?.('.home')?.closest('.w');
  if (!word) return;
  const o_ = S.other ? other : say;
  const row = word.closest('.top');
  const end = [...row.children].filter((e) => e.textContent.trim()).pop() ?? word; // the button stands after the whole line, not only after the name
  const from = { left: o_.offsetLeft + row.offsetLeft, top: o_.offsetTop + row.offsetTop }; // where the name will stand when it has arrived
  const text = end.querySelector('.home > span') ?? end;
  const name = { top: from.top + text.offsetTop, height: text.offsetHeight, right: from.left + end.offsetLeft + end.offsetWidth };
  const w = twin.offsetWidth;
  const edge = parseFloat(getComputedStyle($('.foot')).paddingLeft);
  const mid = name.top + name.height / 2 - 22;
  let [x, y] = [0, 0];
  twinBelow = false;
  if (wide.matches) {
    const room = short.matches ? innerWidth * 0.44 - 6 : edge + 430;
    [x, y] = [name.right + (short.matches ? 14 : 26), mid];
    if (x + w > room) { twinBelow = true; const b = rect(S.other ? other : sayNow()).bottom; [x, y] = [edge, b - (short.matches ? 4 : 2)]; }
  } else if (S.other) { const b = rect(box); [x, y] = [innerWidth - edge - w, b.top - 6]; }
  else { [x, y] = [innerWidth - edge - w, mid]; if (name.right + 12 > x) y = say.offsetTop - 44; }
  const moved = twin.style.transform && !reduced() && getComputedStyle(twin).opacity > 0.5;
  twin.style.transition = moved ? '' : 'none';
  twin.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  if (!moved) { twin.offsetWidth; twin.style.transition = ''; }
}
function place_(now = false) { // the style sheet has laid the page out: send everything that is drawn to its new place
  root.style.setProperty('--label', `${$('.example').offsetHeight}px`);
  const D = S.depth;
  const w = innerWidth;
  const hi = innerHeight;
  const isWide = wide.matches;
  placing = true;
  fit();
  placing = false;
  placeTwin();
  if (isWide) fit();
  if (!isWide) root.style.setProperty('--other', `${say.offsetTop}px`);
  const said = { top: say.offsetTop, bottom: say.offsetTop + say.offsetHeight }; // where they belong, however far the sheet has carried them
  const ink = rect(chart.canvas);
  const p = rect(plot);
  const open = S.pick ? 0 : D;
  chart.layout({ x0: p.left, x1: p.right, top: p.top, base: p.bottom, box: { left: ink.left, top: ink.top, width: ink.width, height: ink.height } }, Math.min(2, open), now, (S.pick && !isWide) || (S.depth === 3 && !!under?.hidesChart()));
  const foot = rect($('.foot')).height;
  const c = rect(box);
  const { sheet } = scene;
  const label_ = $('.example').offsetHeight;
  const clear = { top: label_ + 54, right: isWide ? 44 : 14, bottom: 0, left: 14 };
  if (isWide) {
    const col = short.matches ? w * 0.44 : 460;
    const bare = 'bare' in root.dataset;
    sheet.left.set(S.pick ? col + 20 : D ? col + 40 : short.matches ? col + 50 : w * 0.505, { now });
    sheet.top.set(-30, { now });
    sheet.bottom.set(open ? foot + c.height + 4 : foot + (short.matches ? c.height : 14), { now });
    clear.left = S.pick || D ? col + 40 : w * 0.47;
    clear.bottom = foot + c.height + (bare ? 0 : 10);
    if (short.matches) Object.assign(clear, { top: label_ + (D ? 30 : 12), right: D ? 20 : 30 });
  } else {
    sheet.left.set(-60, { now });
    sheet.top.set(-40, { now });
    const lower = S.pick ? rect(pick).top : S.depth === 3 ? rect(under.el).top : said.top; // in the fourth depth the answer stands at the top
    sheet.bottom.set(hi - lower + 8, { now });
    clear.top = label_ + (D ? 30 : 54);
    clear.bottom = hi - lower + 22;
  }
  if (S.depth === 3 && !S.pick) under?.clear(clear, now);
  S.clear = scene.clear = clear;
  if (!D && !S.pick) S.clear0 = clear;
  scene.veilDirty = true;
  scene.aim(camera(clear), now);
  hitsDue = true;
  beat.was = true; // the names on the chart are laid again even when nothing travels
  layDays();
}
function camera(clear) {
  const deepCam = S.depth === 3 && !S.pick && under?.camera(clear);
  if (deepCam) return deepCam;
  if (!S.place || (S.pick && wide.matches)) return scene.frame(COUNTRY, clear, { most: 60, wide: true });
  const home = placeOf(S.place);
  if (S.pick) return scene.frame([[home.x - 3.4, home.y - 2.1], [home.x + 3.4, home.y + 2.1]], clear, { most: 42 }); // the strip above the list has room for the neighbours, large enough to be tapped
  const must = [[home.x - 0.9, home.y - 0.9], [home.x + 0.9, home.y + 0.9]];
  const second = S.depth && S.other ? placeOf(S.other.id) : null;
  if (second) must.push([second.x - 0.9, second.y - 0.9], [second.x + 0.9, second.y + 0.9]);
  if (scene.kind !== 'wind') { must.push([home.x + 5, home.y - 2]); return scene.frame(must, clear, { most: 60 }); }
  const stormAt = (i) => { const s = scene.storm(i); if (s) { const r = 1.2 + 1.6 * s.much; must.push([s.x - r, s.y - r], [s.x + r, s.y + r]); } return s; };
  const seaward = () => must.push([Math.max(home.x + 7.5, 111), clamp(home.y - 3, mercY(9.5), mercY(17.5))]);
  if (S.depth === 0) { if (!stormAt(S.step)) seaward(); return scene.frame(must, clear, { most: wide.matches ? 84 : clamp(innerWidth / 9, 38, 84) }); }
  // deeper, the hours can be moved: home, the storm at this hour and the way of the next day. Without a storm, the whole sea.
  const from = stormNear(scene.t.to);
  if (from === null) {
    seaward();
    if (S.depth === 2) must.push([105, mercY(wide.matches ? 8.4 : 12)], [114.6, mercY(20)]);
    return scene.frame(must, clear, { most: 60, wide: true });
  }
  stormAt(from);
  const own = scene.ownStorm(from); // a chosen run has its own storm, somewhere else
  if (own) must.push([own.x - 1.6, own.y - 1.6], [own.x + 1.6, own.y + 1.6]);
  for (let i = from + 1; i <= Math.min(from + 4, scene.last); i++) { const s = scene.storm(i); if (s) must.push([s.x - 0.9, s.y - 0.9], [s.x + 0.9, s.y + 0.9]); }
  if (S.depth >= 2) {
    const next = scene.paths.flatMap((p) => p.line).filter(([t]) => t >= from && t <= from + 4);
    const cut = (k, q) => next.map((c) => c[k]).sort((a, b) => a - b)[Math.floor((next.length - 1) * q)];
    if (next.length > 20) must.push([cut(1, 0.12), cut(2, 0.12)], [cut(1, 0.88), cut(2, 0.88)]);
  }
  return scene.frame(must, clear, { most: wide.matches ? 84 : 48, wide: true });
}
function stormNear(t) { // the step nearest to an hour at which there is a storm
  const all = Array.from({ length: scene.last + 1 }, (_, i) => i).filter((i) => scene.storm(i));
  return all.length ? all.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a)) : null;
}
// The camera stands still while the hours pass, and moves on only when the storm is about to leave what is seen.
function keepStorm() {
  if (!S.depth || S.pick || scene.kind !== 'wind' || waiting || !S.clear) return;
  const i = Math.round(scene.t.v);
  const key = `${i}/${scene.chosen}`;
  if (key === keepStorm.at) return;
  keepStorm.at = key;
  const s = scene.ownStorm(i) ?? scene.storm(i);
  if (!s || s.much < 0.5) return; // what is left of it over the mountains is not followed
  const [x, y] = scene.px(s.x, s.y, scene.goal);
  const edge = (0.7 + 0.5 * s.much) * scene.goal.s;
  const c = S.clear;
  if (x - edge > c.left && x + edge < innerWidth - c.right + 30 && y - edge > c.top - 30 && y + edge < innerHeight - c.bottom + 12) return;
  if (reduced()) scene.still();
  scene.aim(camera(c));
  beat.was = true;
}
const later = (iso) => (Date.parse(iso) - Date.parse(S.runs?.times?.[0] ?? S.map?.times?.[0] ?? iso)) / 216e5; // in steps of six hours
function layDays() {
  if (!S.runs) { days.replaceChildren(); return; }
  const last = S.runs.times.length - 1;
  const start = (iso) => later(`${iso}T00:00:00+07:00`);
  const all = [...new Set(S.runs.times.map((t) => vn(t).iso))];
  chart.days = all.map(start).filter((x) => x > 0 && x < last);
  if (days.childElementCount !== all.length || days.firstChild.dataset.iso !== all[0]) {
    days.replaceChildren(...all.map((iso) => { const v = vnDay(iso); return h('button', { type: 'button', test: `chart-day-${iso}`, 'data-iso': iso, 'aria-label': bind(`${v.week} ${v.d}/${v.m}`), onclick: () => toDay(iso) }, v.week.replace(' ', NB), h('span', {}, ` ${v.d}/${v.m}`)); }));
  }
  for (const b of days.children) {
    const [a, z] = [clamp(start(b.dataset.iso), 0, last), clamp(start(b.dataset.iso) + 4, 0, last)];
    const [l, r] = [a, z].map((i) => chart.left.to + ((chart.right.to - chart.left.to) * i) / last);
    b.style.left = `${l - rect(box).left}px`;
    b.style.width = `${r - l}px`;
    b.style.fontSize = r - l < (wide.matches && !short.matches ? 92 : 44) ? '0' : '';
  }
}

// The headline travels from one layout to the next as one piece. While it is under way nothing else is written: what
// stood beside it goes first, what belongs to the new layout comes when it has arrived (`data-fly` in khung.css), so
// that words never lie over words, also when the change is turned back midway. Where its lines break anew, it does so in
// one dimmed moment, while it is small.
const units = () => [...say.querySelectorAll(':scope > div:not(.old) .w')];
const FLY = 540; // ms
const [HOLD, NUDGE] = [80, 300];
const DIM = 0.36;
let flight = 0;
const flying = () => flight !== 0;
function fly(ms) {
  root.dataset.fly = '';
  clearTimeout(flight);
  const settled = () => [chart.top, chart.base].every((s) => Math.abs(s.v - s.to) < 5); // the names on the chart come when it stands
  const land = () => { if (S.depth && !settled()) flight = setTimeout(land, 30); else { flight = 0; delete root.dataset.fly; } };
  flight = setTimeout(land, ms);
}
const mix = (p, q, f) => p + (q - p) * f;
const corner = (r) => [Math.min(...r.map((x) => x.left)), Math.min(...r.map((x) => x.top))];
const breaks = (r) => r.map((x, i) => (i && x.top > r[i - 1].top + r[i - 1].height * 0.5 ? '|' : '.')).join('');
function flow(change) {
  const old = say.querySelector('.old');
  const block = sayNow();
  const words_ = units();
  const seen_ = Math.max(Number(getComputedStyle(block).opacity), old ? Number(getComputedStyle(old).opacity) : 0);
  const was = words_.map(rect);
  const below = block.querySelector?.('.below');
  const last = below && !flying() && getComputedStyle(below).visibility === 'visible' ? [rect(below), getComputedStyle(below).opacity] : null;
  const seen = moving().map((e) => [e, rect(e), getComputedStyle(e).opacity > 0.05]);
  change();
  if (reduced()) return;
  words_.forEach((e) => e.getAnimations().forEach((a) => a.cancel()));
  const to = words_.map(rect);
  const far = Math.max(0, ...was.map((r, i) => Math.max(Math.abs(r.left - to[i].left), Math.abs(r.top - to[i].top), Math.abs(r.height - to[i].height))));
  if (far >= 1) travel(block, words_, was, to, { old, seen_, near: far < 70 });
  if (last && S.depth) { // the line under the headline stays where it was and goes
    const n = rect(below);
    const stay = { visibility: 'visible', width: `${last[0].width}px`, transform: `translate(${last[0].left - n.left}px,${last[0].top - n.top}px)` };
    below.animate([{ ...stay, opacity: last[1] }, { ...stay, opacity: 0 }], { duration: 90 });
  }
  // the sheets beside: what goes stays where it was while it fades, what remains comes along
  for (const [e, r, on] of seen) {
    if (!on) continue;
    e.getAnimations().filter((a) => a.id === 'way').forEach((a) => a.cancel());
    const n = rect(e);
    const [dx, dy] = [r.left - n.left, r.top - n.top];
    if (Math.abs(dx) + Math.abs(dy) < 1) continue;
    const stays = getComputedStyle(e).visibility === 'visible' && remains(e);
    e.animate(FRAMES.map((t) => ({ transform: `translate(${dx * (stays ? 1 - ease(t) : 1)}px,${dy * (stays ? 1 - ease(t) : 1)}px)` })), { duration: stays ? TRAVEL : 320, id: 'way' });
  }
}
const FRAMES = Array.from({ length: 25 }, (_, j) => j / 24);
function travel(block, words_, was, to, { old, seen_, near }) {
  const b = Math.max(0, words_.findIndex((e) => e.closest('.big')));
  const hold = flying() ? 0 : HOLD;
  const again = breaks(was) !== breaks(to);
  const ms = near && !again ? NUDGE : hold + FLY - HOLD;
  const k = was[b].height / (to[b].height || 1); // how much larger the headline is seen now than it will be
  const [o, n] = [corner(was), corner(to)];
  const way = (t) => ease((t * ms - hold) / (ms - hold));
  const small = k > 1 ? (k - 1.3) / (k - 1) : 0.3 / (1 / k - 1); // the point at which it is a third larger than its smaller size
  const turn = clamp(Number.isFinite(small) ? small : 0.5, k > 1 ? 0.5 : 0.08, k > 1 ? 0.92 : 0.5);
  let at = 0;
  while (at < 1 && way(at) < turn) at += 0.01;
  at = clamp(at, 0.02, 0.98);
  const steps = FRAMES.flatMap((t, i) => (again && t >= at && (i === 0 || FRAMES[i - 1] < at) ? [[at, 0], [at, 1], ...(t > at ? [[t, 1]] : [])] : [[t, again && t < at ? 0 : 1]]));
  words_.forEach((e, i) => {
    e.animate(steps.map(([t, after]) => {
      const f = way(t);
      const [x0, y0] = [mix(o[0], n[0], f), mix(o[1], n[1], f)];
      let [x, y, size] = [mix(was[i].left, to[i].left, f), mix(was[i].top, to[i].top, f), mix(was[i].height, to[i].height, f)];
      if (again) {
        const [r, from, s] = after ? [to[i], n, mix(k, 1, f)] : [was[i], o, mix(1, 1 / k, f)];
        [x, y, size] = [x0 + (r.left - from[0]) * s, y0 + (r.top - from[1]) * s, r.height * s];
      }
      return { offset: t, transform: `translate(${(x - to[i].left).toFixed(2)}px,${(y - to[i].top).toFixed(2)}px) scale(${(size / (to[i].height || 1)).toFixed(4)})` };
    }), { duration: ms });
  });
  old?.remove(); // words of before, still going: these take their place as bright as those were
  block.getAnimations().forEach((a) => a.cancel());
  const dims = [[0, seen_], [Math.min(110 / ms, 0.9), 1]];
  if (again) { const w = 100 / ms; dims.splice(1, 1, ...(at > w + 0.02 ? [[at - w, 1]] : []), [at, DIM], [Math.min(at + w, 0.99), 1]); }
  block.animate([...dims, [1, 1]].map(([offset, opacity]) => ({ offset, opacity })), { duration: ms });
  fly(ms);
}
const moving = () => (wide.matches ? [facts, deep, head, days, notes] : [head, days, notes.lastChild]); // on a phone the first of the notes hangs at the top of the map
const remains = (e) => !S.pick && (e === facts || e === deep ? false : S.depth > 0);
const OUT = 120; // ms
function swapWords(a) { // new words in the place of the old ones
  const fresh = sayAnswer(a);
  const old = say.querySelector(':scope > div:not(.old)');
  const held = old?.contains(document.activeElement);
  if (old && !reduced() && !S.pick && old.textContent !== fresh.textContent) {
    old.classList.add('old');
    old.inert = true;
    old.setAttribute('aria-hidden', 'true');
    old.querySelectorAll('[data-test]').forEach((e) => delete e.dataset.test);
    if (S.depth && wide.matches) old.style.inset = '0 0 auto';
    // one after the other in the same place: never both at once
    old.animate([{ opacity: getComputedStyle(old).opacity }, { opacity: DIM, offset: 0.99 }, { opacity: 0 }], { duration: OUT, fill: 'forwards' }).finished.then(() => old.remove(), () => {});
    say.prepend(fresh);
    fresh.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: DIM, offset: 0.301 }, { opacity: 1 }], { duration: OUT / 0.3 });
  } else { const same = old?.textContent === fresh.textContent; say.replaceChildren(fresh); if (!reduced() && !same && !S.pick) fresh.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }); }
  if (held) fresh.querySelector('.home')?.focus({ preventScroll: true });
}

// ------------------------------------------------------------------------------------------------ changes
function settleHour(now = false) { // which hour the picture shows: on the first layer always the one the words speak of
  if (scene.kind !== 'wind') return;
  const next = Math.min(scene.last, Math.ceil(later(new Date().toISOString()))); // the first hour from now on
  const to = S.depth === 0 ? S.step : S.hour ?? Math.max(S.step, next);
  scene.t.set(to, { now });
}
const layerNow = () => (S.depth === 3 ? (S.stop === 4 ? (under?.apart() ? 2 : 1) : 0) : S.layer);
function dress() { // attributes and coats that follow from the state
  root.dataset.depth = Math.min(2, S.depth); // the fourth depth is laid out as the third, and `data-stop` says the rest
  if (S.pick) root.dataset.pick = ''; else if ('pick' in root.dataset) { delete root.dataset.pick; gone = performance.now(); }
  dial.style.setProperty('--at', S.depth);
  [...dial.querySelectorAll('button')].forEach((b, d) => b.setAttribute('aria-pressed', String(d === S.depth)));
  scene.from = touch;
  counted_ ||= S.depth === 3 && S.stop > 2;
  const all = S.depth >= 2 && !S.pick;
  scene.pathsOn.set(all && (S.depth === 2 || [4, 5, 6].includes(S.stop)) ? 1 : 0);
  scene.placesOn.set(S.pick ? 1 : 0);
  const isles = S.pick || S.depth === 2 || (S.depth === 3 && S.stop > 2);
  scene.islesOn.set(isles ? 1 : 0, isles ? {} : { ms: 200 });
  scene.layer(all && scene.kind === 'wind' ? layerNow() : 0, touch);
  scene.look = all || (S.depth === 3 && S.stop === 4 && !S.pick) ? LAYERS[layerNow()] : 'storm';
  scene.chosen = runShown() ? S.run : null;
  if (S.depth === 0 || S.pick) raise(false);
  if (S.other) root.dataset.two = ''; else delete root.dataset.two;
  scene.two = !!S.other && S.depth > 0 && !S.pick;
  if (!S.pick && S.depth && !wide.matches) fit();
  showPanel();
  address();
  if (S.depth === 0) { box.removeAttribute('tabindex'); setPlaying(false); } else box.tabIndex = 0;
  if (S.depth !== 2 || S.pick) hidePoint();
  chips.forEach((b, k) => b.setAttribute('aria-pressed', String(k === S.layer)));
}
function pickRoom() { // the whole side, or a sheet over most of the map: whole rows only
  const [label_, foot] = [labelHigh(), rect($('.foot')).height];
  const [row, chrome] = [short.matches ? 38 : 44, (short.matches ? 42 : 48) + 28];
  const top = short.matches ? label_ + 6 : wide.matches ? label_ + 20 : label_ + innerHeight * 0.2;
  const under = innerHeight - foot - (wide.matches && !short.matches ? 74 : 8);
  const rows = Math.max(3, Math.floor((under - top - chrome) / row));
  root.style.setProperty('--rows', `${rows * row}px`);
  root.style.setProperty('--pick-top', `${Math.round(wide.matches ? top : under - chrome - rows * row)}px`);
}
function needPressure() { if (S.depth >= 2) data.pressure().then((p) => { if (scene.pressure !== p && good(S.answer)) { scene.setPressure(p); dress(); } }).catch(() => {}); }
function openUnder() {
  return (opening ??= import('../../mot-khung-3d-thu/js/deep.js').then((m) => { under = m.mountDeep(lends); sheets.push(under.el); pulls(under.el); }).catch((e) => { console.warn(e); opening = null; }));
}
// The fourth depth opens when all of it is there: its style, its first words, the globe. Until then this page stays as it is
// and can be used; the key says that it was pressed, and the waiting words stand where nothing else is.
let knock = null;
function letGo() { clearTimeout(knock?.slow); knock = null; late.hidden = true; late.removeAttribute('style'); late.textContent = C.loading; dial.style.setProperty('--at', S.depth); }
function knockAt(next, fromHistory) {
  if (knock) letGo();
  const mine = knock = { slow: setTimeout(() => sayWait(C.loading), 260) };
  dial.style.setProperty('--at', 3);
  openUnder().then(() => under?.ready(next.stop ?? 1)).then(() => {
    if (knock !== mine) return; // another key was pressed meanwhile
    if (under) { letGo(); go(next, { fromHistory }); return; }
    clearTimeout(mine.slow);
    sayWait(C.failed);
    setTimeout(() => { if (knock === mine) letGo(); }, 4000);
  });
}
function sayWait(words) {
  late.textContent = words;
  late.hidden = false;
  const { offsetWidth: w, offsetHeight: hi } = late;
  const top = $('.example').offsetHeight + 8;
  const full = [...document.querySelectorAll('.say .w, .other .w, .twin, .computed, .tools button, .names > *, .side.on .roll > *, .side.on .layers, .chart-head, .on-chart, .plate, .pick, .foot')]
    .filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map(rect).filter((r) => r.width && r.height);
  const free = (x, y) => full.every((r) => x + w + 6 < r.left || x - 6 > r.right || y + hi + 4 < r.top || y - 4 > r.bottom);
  let at = null;
  for (let y = top; !at && y < innerHeight - hi - 90; y += 14) for (const x of [(innerWidth - w) / 2, innerWidth - w - 14, 14, innerWidth * 0.7 - w / 2]) if (!at && x + w < innerWidth && free(x, y)) at = [x, y];
  Object.assign(late.style, { left: `${Math.round((at ?? [14])[0])}px`, top: `${Math.round((at ?? [0, top])[1])}px`, right: 'auto' });
}
function goStop(n, { fromHistory = false } = {}) {
  if (n === S.stop || S.depth !== 3) return;
  if (reduced()) scene.still();
  if (!fromHistory) S.trail.push(S.stop);
  S.stop = n;
  raise(false);
  under.at(n);
  dress();
  sayMap();
  place_();
  under.travel();
  if (!fromHistory) level();
}
function go(next, { fromHistory = false } = {}) {
  if (next.depth === 3 && S.depth !== 3 && !under?.made(next.stop ?? 1)) { knockAt(next, fromHistory); return; }
  if (knock) letGo();
  const before = { depth: S.depth, pick: S.pick };
  Object.assign(S, next);
  if (before.depth === S.depth && before.pick === S.pick) return;
  if (reduced()) scene.still();
  if (S.pick && !before.pick) {
    search.value = '';
    filter();
    pickRoom();
  }
  if (before.depth !== S.depth) raise(false);
  if (before.depth !== 3 && S.depth === 3) { S.trail = []; S.stop = next.stop ?? 1; }
  const went = under?.at(S.depth === 3 ? S.stop : 0);
  flow(() => { dress(); });
  if (before.pick !== S.pick && (S.pick ? before.depth === 2 && S.depth === 2 : S.depth) && !reduced() && !flying()) fly(300); // the names on the chart wait until it stands
  if (S.depth < 2) setRun(null); // a run has its words only below: it is let go with them
  settleHour();
  if (went) sayMap();
  place_();
  if (went) under.travel();
  needPressure();
  if (S.pick && !before.pick && matchMedia('(pointer: fine)').matches) search.focus({ preventScroll: true });
  if (!S.pick && before.pick && (document.activeElement === document.body || pick.contains(document.activeElement))) { document.activeElement.blur(); if (byKey) say.querySelector('.home')?.focus({ preventScroll: true }); }
  if (!fromHistory) level();
}

// Back goes one depth up. The browser's history is walked after the page, one step for each depth.
let index = history.state?.mk ?? 0;
let walking = false;
const wanted = () => (knock ? 3 : S.depth) + (S.pick ? 1 : 0) + (S.depth === 3 ? S.trail.length : 0);
function level() {
  if (walking) return;
  while (index < wanted()) history.pushState({ mk: ++index }, '');
  if (index > wanted()) { walking = true; history.go(wanted() - index); }
}
addEventListener('popstate', (e) => {
  if (e.state === null && readHash()) { openAddress(); return; } // an address typed or followed on this same page
  const to = e.state?.mk ?? 0;
  const by = to - index;
  index = to;
  if (walking) { walking = false; level(); return; }
  if (by < 0 && S.depth === 3 && !S.pick && S.trail.length) { // the stop before, then up one depth
    const back = S.trail.splice(Math.max(0, S.trail.length + by));
    if (-by <= back.length) goStop(back[0], { fromHistory: true }); else go({ depth: Math.max(0, 3 + by + back.length) }, { fromHistory: true });
  } else if (by < 0) go(S.pick ? { pick: false } : { depth: Math.max(0, S.depth + by) }, { fromHistory: true });
  else if (by > 0) go({ depth: Math.min(3, S.depth + by) }, { fromHistory: true });
  level();
});

let asking = 0;
async function choose(id) {
  if (S.picking === 'other') { compareWith(id); return; }
  const mine = ++ticket;
  const all = Promise.allSettled([data.answer(id), data.runs(id), data.rules(id), data.seaMap()]);
  store.set('noi', id);
  const home = placeOf(id);
  const from = S.place;
  waiting++;
  clearTimeout(asking);
  asking = setTimeout(() => { late.hidden = mine !== ticket; }, 600);
  try {
    if (reduced()) { await all; if (mine !== ticket) return; scene.still(); } else { // the house sets out at once; the words come with their numbers
      scene.hx.set(home.x, { now: !from });
      scene.hy.set(home.y, { now: !from });
      await Promise.race([all, new Promise((r) => { setTimeout(r, 130); })]);
      if (mine !== ticket) return;
    }
    oneMovement();
    S.place = id;
    if (S.other?.id === id) S.other = null;
    scene.hx.set(home.x, { now: !from });
    scene.hy.set(home.y, { now: !from });
    scene.hon.set(1);
    const here = load(id);
    await Promise.race([here, new Promise((r) => { setTimeout(r, 30); })]); // numbers that are there already come with the first step
    go({ pick: false });
  } finally { waiting--; }
}

// Another example, chosen in the strip of the public copy: the same frame, place and depth; storm, wind, chart and words
// flow over as for another place. `home`: the first home of that example, for a reader who has chosen none.
let counted_ = false; // the later rooms of the fourth depth keep numbers of the example they were made in
async function turnTo({ situation, home }) {
  if (counted_) { location.href = `${location.pathname}?vidu=${situation}${hash().replace(/^(#\/[a-z-]+\/[012]).*/, '$1')}`; return; }
  const mine = ++ticket;
  const id = home ?? S.place;
  data.turn(situation);
  waiting++;
  when.el.classList.add('off'); // it names the storm of before
  const words = S.depth > 0 && !S.pick && !reduced(); // the words beside go first and come back after the headline
  if (words) fly(300);
  const faded = new Promise((r) => setTimeout(r, reduced() ? 0 : 95));
  clearTimeout(asking);
  asking = setTimeout(() => { late.hidden = false; }, 600);
  try {
    const beside = S.other?.id !== id ? S.other?.id : null;
    const [, , , , a, m] = (await Promise.allSettled([id ? data.answer(id) : data.country(), data.seaMap(), id && data.runs(id), id && data.rules(id), beside && data.answer(beside), beside && data.runs(beside), S.depth >= 2 && data.pressure(), faded])).map((r) => r.value);
    if (mine !== ticket) return;
    if (reduced()) scene.still();
    oneMovement();
    if (words) fly(300);
    setPlaying(false);
    hidePoint();
    setRun(null);
    S.hour = null;
    if (id !== S.place) { S.place = id; const p = placeOf(id); scene.hx.set(p.x); scene.hy.set(p.y); }
    if (S.other) setOther(beside && good(a) && m?.status === 'ok' ? { id: beside, a, m } : null);
    await load(id);
    if (S.pick) go({ pick: false }); else if (S.depth === 3 && !good(S.answer)) go({ depth: 2 });
  } finally { waiting--; if (mine === ticket || !waiting) setTimeout(() => when.el.classList.remove('off'), reduced() ? 0 : TRAVEL - 200); }
}
addEventListener('situation', (e) => { if (!ready) return; e.preventDefault(); turnTo(e.detail); });

// ---- a second place on the same chart and map
async function compareWith(id) {
  if (id === S.place) { go({ pick: false, picking: 'home' }); return; }
  waiting++;
  try {
    const [a, m] = await Promise.all([data.answer(id), data.runs(id)]).catch(() => []);
    if (a && good(a) && m?.status === 'ok') setOther({ id, a, m });
    go({ pick: false, picking: 'home' });
    place_();
  } finally { waiting--; }
}
function setOther(o) {
  S.other = o;
  chart.second(o?.m ?? null);
  if (o) {
    const p = placeOf(o.id);
    scene.other = p;
    other.replaceChildren(h('p', { class: 'top' }, h('span', {}, p.name)), h('p', { class: 'big', test: 'other-big', style: ['likely', 'possible'].includes(o.a.state) ? '--loud:#ffc94f' : '--loud:#fff3d6' }, bind(o.a.front.big)));
    two.textContent = p.name;
    two.wide = 0;
  } else setTimeout(() => { if (!S.other) other.replaceChildren(); }, reduced() ? 0 : 260);
  two.hidden = !o;
}
async function stopCompare() {
  const was = S.other;
  if (reduced()) scene.still(); else { // what stands under the second answer comes up only when that is gone
    fly(300);
    await new Promise((r) => setTimeout(r, 95));
    if (!was || S.other !== was || S.pick) return;
    fly(300);
  }
  flow(() => { setOther(null); delete root.dataset.two; });
  dress();
  place_();
}

// The old answer stays until the new one is ready; then words, chart, colour and hour change together.
async function load(id, first = false) {
  const mine = ++ticket;
  waiting++;
  try {
    const wanted_ = id ? data.answer(id) : data.country();
    let [a, m, map, law] = await Promise.all([wanted_.catch(() => null), id ? data.runs(id).catch(() => null) : null, data.seaMap().catch(() => null), id ? data.rules(id).catch(() => null) : null]);
    if (mine !== ticket) return;
    a ??= { state: 'down', front: W.frontDown, text: { headline: C.failed, official: W.official }, province: id && { id, name: placeById(id)[1] } };
    if (!good(a) || !map?.times?.length) map = null;
    if (!good(a) || m?.status !== 'ok') m = null;
    if (map !== S.map || first) {
      const pressed = !first && map && (scene.pressure || S.depth >= 2) ? await data.pressure().catch(() => null) : null;
      if (mine !== ticket) return;
      S.map = map;
      await scene.load(map, first, pressed);
      if (mine !== ticket) return;
    }
    Object.assign(S, { answer: a, runs: m, count: data.counted(a, m, law) });
    if (!m) { S.run = null; if (S.other) setOther(null); }
    if (map) {
      const saved = scene.fewest;
      scene.need(a.state === 'quiet' || a.state === 'windy' ? Infinity : 6);
      S.step = stepFor(a)(scene);
      if (saved !== scene.fewest) scene.at_ = null;
      const stormy = !!scene.storm(S.step);
      when.set(map.times[S.step], stormy);
      if (stormy && !when.el.hidden) when.el.textContent = fill(C.storm_label, { when: when.el.textContent.slice(W.plateStorm('').length) });
      when.wide = 0;
    } else when.el.hidden = true;
    if (reduced() && !first) scene.still();
    clearTimeout(asking);
    late.hidden = true;
    root.dataset.state = a.state;
    if (m) delete root.dataset.bare; else root.dataset.bare = '';
    if (m && !m.tracks.length) root.dataset.calm = ''; else delete root.dataset.calm;
    swapWords(a);
    sayFacts(a);
    if (!first && !reduced()) facts.lastChild.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 320 });
    sayRun();
    sayMap();
    title.textContent = m ? fill(C.wind_here, { P: placeById(id)[1] }) : '';
    computed.textContent = m && a.run ? fill(C.computed_at, { T: phrase(a.run) }) : '';
    empty.hidden = !!m || !good(a); // no answer at all: the sentences above have said so already
    empty.textContent = empty.hidden ? '' : id ? a.text?.headline ?? C.failed : '';
    [play, eight, six, nowAt, hour, ...ticks, hint, mapNote, chart.hits].forEach((e) => { e.style.display = m ? '' : 'none'; });
    chips.forEach((c) => { c.disabled = !map; c.parentElement.style.display = map ? '' : 'none'; });
    box.setAttribute('aria-label', [id && fill(C.wind_here, { P: placeById(id)[1] }), a.text?.when, a.text?.level, a.text?.sure].filter(Boolean).join('. '));
    setOlder(false);
    olderButton.hidden = data.scenario !== 'live' || !m; // the last runs are real ones: they have no place beside an example
    chart.set(m, { ceiling: ceiling(m), count: S.count, now: first });
    scene.colour(toneOf(a.state), first);
    root.style.setProperty('--coat', toneOf(a.state).join(' '));
    chart.coat = toneOf(a.state).join(' ');
    said = null;
    if (S.depth === 3) under?.setPlace();
    dress();
    if (first) scene.hon.set(id ? 1 : 0, { now: true });
    settleHour(first);
    if (first && map) scene.blend(scene.t.v);
    if (first && map) scene.strokes.storm = scene.storm_;
    place_(first);
  } finally { waiting--; }
}
// One scale for the whole forecast, whatever the place: the deeper its storms, the higher the wind the chart has room for.
function ceiling(m) {
  if (!m) return 20;
  const deep_ = Math.min(...m.tracks.flatMap((t) => t.points.map((p) => p[3])), 1010);
  const room = m.tracks.length ? [[970, 25], [940, 32], [915, 40], [0, 54]].find(([hPa]) => deep_ >= hPa)[1] : 20;
  return Math.max(room, Math.ceil(Math.max(...m.wind.map((w) => Math.max(...w))))); // never a line cut off at the top
}

// ---- the address holds the view: place, depth, time, run
let addressed = 0;
const stamp = (t) => new Date(Date.parse(S.runs.times[0]) + Math.round(t) * 216e5).toISOString().slice(0, 13);
const hash = () => S.depth === 3 ? `#/${S.place ?? '-'}/3/${S.stop}${S.stop === 4 && S.runs && S.run !== null && under?.chosen() ? `/${stamp(scene.t.to)}Z/${S.run + 1}` : ''}${under?.tail() ?? ''}` : `#/${S.place ?? '-'}/${S.depth}${S.depth && S.runs ? `/${stamp(scene.t.to)}Z${S.run === null ? '' : `/${S.run + 1}`}` : ''}`;
function address() {
  clearTimeout(addressed);
  if (!ready) return;
  addressed = setTimeout(() => { if (S.pick || waiting || drag || S.playing) { address(); return; } const to = data.search() + hash(); if (location.search + location.hash !== to) history.replaceState(history.state, '', location.pathname + to); }, 160);
}
function readHash() {
  const u = /^#\/([a-z-]+)\/3(?:\/([1-7])(?:\/(\d{4}-\d\d-\d\dT\d\d)Z\/(\d\d?))?(\/khac)?(?:\/([a-z]+=[\d.]+(?:,[a-z]+=[\d.]+)*))?)?$/.exec(location.hash);
  if (u && (u[1] === '-' || placeById(u[1]))) return { place: u[1] === '-' ? null : u[1], depth: 3, stop: Number(u[2] ?? 1), run: u[4] >= 1 && u[4] <= 64 ? u[4] - 1 : null, time: u[3] && Date.parse(`${u[3]}:00:00Z`), apart: !!u[5], limits: u[6] && Object.fromEntries(u[6].split(',').map((x) => x.split('='))) };
  const m = /^#\/([a-z-]+)\/([012])(?:\/(\d{4}-\d\d-\d\dT\d\d)Z)?(?:\/(\d\d?))?$/.exec(location.hash);
  if (!m || (m[1] !== '-' && !placeById(m[1]))) return null;
  return { place: m[1] === '-' ? null : m[1], depth: Number(m[2]), time: m[3] && Date.parse(`${m[3]}:00:00Z`), run: m[4] >= 1 && m[4] <= 64 ? m[4] - 1 : null };
}
function openView(v) { // hour and run of an address, once its numbers are here
  if (!S.runs) return;
  const t = v.time ? (v.time - Date.parse(S.runs.times[0])) / 216e5 : NaN;
  if (t >= 0 && t <= scene.last) setHour(Math.round(t));
  if (v.depth === 2 || (v.stop === 4 && v.run !== null)) setRun(v.run);
}

function setHour(t, ms = 0) { S.hour = clamp(t, 0, scene.last); address(); scene.t.set(S.hour, ms ? { ms } : { now: true }); }
function toDay(iso) { // the hour of a day that says most: when the wind is likely to come, else the afternoon
  setPlaying(false);
  const steps = S.runs.times.map((t, i) => ({ i, v: vn(t), at: Date.parse(t) })).filter((s) => s.v.iso === iso);
  const likely = steps.find((s) => s.at === Date.parse(S.answer.time?.likely));
  setHour((likely ?? steps.find((s) => s.v.part === 'chiều') ?? steps[0]).i, 700);
}
function setPlaying(on) {
  S.playing = on && !!S.runs;
  if (S.playing && scene.t.v >= scene.last - 0.05) setHour(0);
  play.replaceChildren(sign(S.playing ? STOP : GO));
  play.setAttribute('aria-label', S.playing ? C.pause : C.play);
}
function setRun(k) {
  if (k === S.run) return;
  const held = runBox.contains(document.activeElement);
  if (reduced()) scene.still();
  if (k !== null) {
    if (S.run === null) { chart.lit.set(0, { now: true }); scene.lit.set(0, { now: true }); }
    S.run = chart.run = scene.run = k;
  } else S.run = null;
  for (const s of [chart.lit, scene.lit]) s.set(k === null ? 0 : 1, { ms: 380 });
  if (k === null) setTimeout(() => { if (S.run === null) { chart.run = scene.run = null; chart.dirty = scene.dirty = true; } }, reduced() ? 0 : 400);
  chart.dirty = scene.dirty = true;
  chart.mark();
  scene.chosen = runShown() ? k : null;
  sayRun();
  sayMap();
  address();
  if (S.depth === 3) under?.run(k);
  if (held) chart.hits.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
}
function runShown() { return !S.pick && (S.depth === 2 || (S.depth === 3 && S.stop === 4)); } // where the map is one run's own
function setLayer(k) {
  if (reduced()) scene.still();
  S.layer = k;
  dress();
  sayMap();
}
async function setOlder(on) {
  S.older = on;
  olderButton.setAttribute('aria-pressed', String(on));
  olderNote.hidden = !on;
  if (on) root.dataset.older = ''; else delete root.dataset.older;
  chart.olderOn.set(0, { ms: 300 });
  pasts.replaceChildren();
  fit();
  if (!on) return;
  const id = S.place;
  const last = await data.older(id).catch(() => null);
  if (!last || id !== S.place || !S.older) { if (!last) olderNote.textContent = C.failed; return; }
  olderNote.textContent = C.older_note;
  const zero = Date.parse(S.runs.times[0]);
  chart.older = last.map((o) => { // only what lies in these days can be drawn
    const at = o.times.map((t) => (Date.parse(t) - zero) / 216e5);
    const inside = at.map((i, j) => [i, j]).filter(([i]) => i >= 0 && i <= scene.last);
    return { init: o.init, p50: o.p50, at, n: inside.length, last: inside.at(-1)?.[0], end: o.p50[inside.at(-1)?.[1]] };
  }).filter((o) => o.n > 1);
  chart.front = 0;
  pasts.replaceChildren(...chart.older.map((o, k) => h('button', { type: 'button', class: 'on-chart past', test: `older-${k}`, 'aria-pressed': String(!k), onclick: () => { chart.front = k; [...pasts.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === k))); chart.dirty = true; } }, k ? phrase(o.init) : C.older_latest)));
  pastAt = null;
  beat.was = true;
  if (!reduced()) pasts.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 });
  chart.olderOn.set(1, { ms: 500 });
  raise(false);
}

function layPasts(taken = []) { // each label as near to the end of its line as there is room
  if (!pasts.childElementCount) return;
  const off = rect(box);
  const line = parseFloat(getComputedStyle(pasts.firstChild).fontSize) + 5;
  const put = [...taken];
  const p = rect(play);
  if (p.width) put.push([p.left, p.top, p.width, p.height]);
  chart.older.forEach((o, k) => {
    const e = pasts.children[k];
    const w = e.offsetWidth;
    const [ex, ey] = [chart.X(o.last), chart.Y(o.end)];
    let best = null;
    for (let y = off.top + 2; y < ey - line - 6; y += 4) {
      for (let x = chart.x0; x <= chart.x1 - w + 1; x += 8) {
        if (put.some(([a, b, c, d]) => x < a + c + 8 && a < x + w + 8 && y < b + d + 1 && b < y + line + 1)) continue;
        const far = Math.abs(x + w - 6 - ex) + 1.5 * Math.abs(ey - line - 14 - y);
        if (!best || far < best[2]) best = [x, y, far];
      }
    }
    best ??= [clamp(ex - w, chart.x0, chart.x1 - w), off.top + 2];
    const [x, y] = best;
    put.push([x, y, w, line]);
    o.label = [clamp(ex, x + 6, x + w - 6), y + line - 3];
    e.style.transform = `translate(${x - off.left}px,${y - off.bottom}px)`;
  });
  chart.dirty = true;
}

// ------------------------------------------------------------------------------------------------ choosing a place
function filter() {
  const q = plain(search.value);
  const found = scene.places.filter((p) => !q || plain(p.name).split(' ').some((_, i, all) => all.slice(i).join(' ').startsWith(q)) || plain(p.name).replaceAll(' ', '').startsWith(q.replaceAll(' ', '')));
  for (const p of scene.places) { p.on = found.includes(p); p.few = !!q; }
  list.replaceChildren(...items.filter((_, i) => scene.places[i].on));
  items.forEach((li, i) => { if (PLACES[i][0] === S.place) li.firstChild.setAttribute('aria-current', 'true'); else li.firstChild.removeAttribute('aria-current'); });
  none.textContent = found.length ? C.tap_map : C.nearby_none;
  scene.dirty = true;
}
const nearest = (x, y, reach) => {
  const best = scene.places.filter((p) => p.on !== false).map((p) => { const [a, b] = scene.px(p.x, p.y); return [Math.hypot(a - x, b - y), p]; }).sort((a, b) => a[0] - b[0])[0];
  return best && best[0] < reach ? best[1] : null;
};
function hoverPlace(x, y) {
  const p = S.pick ? nearest(x, y, 34) : null;
  if (p?.id === scene.hover && !hovered.hidden === !!p) return;
  scene.hover = p?.id ?? null;
  scene.dirty = true;
  hovered.hidden = !p;
  if (!p) return;
  data.answer(p.id).catch(() => {});
  data.runs(p.id).catch(() => {});
  hovered.textContent = p.name;
  const [a, b] = scene.px(p.x, p.y);
  hovered.style.transform = `translate(${clamp(a + 14, 4, innerWidth - hovered.offsetWidth - 4)}px,${b - 38}px)`;
}
scene.el.addEventListener('pointermove', (e) => hoverPlace(e.clientX, e.clientY));
scene.el.addEventListener('pointerdown', (e) => hoverPlace(e.clientX, e.clientY));
scene.el.addEventListener('pointerleave', () => hoverPlace(-999, -999));
list.addEventListener('pointerover', (e) => { const id = e.target.closest?.('button')?.dataset.id; if (!id) return; scene.hover = id; scene.dirty = true; data.answer(id).catch(() => {}); data.runs(id).catch(() => {}); });
scene.el.addEventListener('click', (e) => {
  const [x, y] = [e.clientX, e.clientY];
  if (S.pick) { const p = nearest(x, y, 44); hovered.hidden = true; scene.hover = null; if (p) choose(p.id); else go({ pick: false }); return; }
  if (S.up) { raise(false); return; }
  if (S.depth !== 2 || scene.kind !== 'wind') return;
  let best = null;
  if (S.layer === 3 || (S.layer === 0 && !scene.skyOn)) for (const p of scene.paths) for (const [, a, b] of p.line) { const [u, v] = scene.px(a, b); const d = Math.hypot(u - x, v - y); if (d < 11 && (!best || d < best[0])) best = [d, p.member]; }
  if (best && S.runs) { hidePoint(); setRun(best[1]); return; }
  showPoint(...scene.map_(x, y));
});
function showPoint(x, y) { S.point = { x, y }; pin.hidden = point.hidden = false; tellPoint(); scene.dirty = true; }
function hidePoint() { S.point = null; pin.hidden = point.hidden = true; }
const latOf = (y) => ((2 * Math.atan(Math.exp((y * Math.PI) / 180)) - Math.PI / 2) * 180) / Math.PI;
function tellPoint() {
  const u = scene.under(S.point.x, S.point.y);
  if (!u) { hidePoint(); return; }
  const [a, b] = u.wind;
  const row = (name, value) => h('div', {}, `${name} `, h('b', {}, value));
  const [lon, lat] = [S.point.x, latOf(S.point.y)];
  const time = new Date(Date.parse(S.map.times[0]) + scene.t.v * 216e5).toISOString();
  point.replaceChildren(h('div', { class: 'where' }, cap(phrase(time)), h('br', {}), `${fmt.number(lat, 1)}°B ${fmt.number(lon, 1)}°Đ`),
    row(`${C.layers[0]} ${windFrom(a, b)}`, fmt.unit(Math.hypot(a, b), 1, 'm/s')),
    ...(u.pressure === undefined ? [] : [row(C.layers[1], fmt.unit(u.pressure, 0, 'hPa')), row(C.layers[2], fmt.unit(u.spread, 1, 'hPa'))]),
    h('div', { class: 'small' }, C.grid_note));
}

// ------------------------------------------------------------------------------------------------ the chart under a finger
let drag = null;
box.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button') || !S.runs) return;
  if (S.depth === 0 || S.pick) return;
  drag = { x: e.clientX, y: e.clientY, on: false };
  box.setPointerCapture(e.pointerId);
});
box.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (!drag.on && Math.abs(e.clientX - drag.x) < 5) return;
  drag.on = true;
  setPlaying(false);
  setHour(chart.stepAt(e.clientX));
});
box.addEventListener('pointerup', (e) => {
  const d = drag;
  drag = null;
  if (!d) return;
  if (d.on) return;
  const k = S.depth >= 2 ? chart.runAt(e.clientX, e.clientY) : null;
  if (k !== null) setRun(k); else { setPlaying(false); setHour(chart.stepAt(e.clientX), 420); }
});
box.addEventListener('pointercancel', () => { drag = null; });
box.addEventListener('click', (e) => { if (S.depth === 0 && !S.pick && S.runs && !e.target.closest('button')) go({ depth: 1 }); }); // the thread itself can be pulled up
box.addEventListener('keydown', (e) => {
  if (e.target !== box || !S.runs) return;
  const to = { ArrowRight: Math.floor(scene.t.to + 1.001), ArrowLeft: Math.ceil(scene.t.to - 1.001), Home: 0, End: scene.last }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  setPlaying(false);
  setHour(to, 260);
});

let byKey = false;
addEventListener('pointerdown', (e) => { byKey = false; touch = [e.clientX, e.clientY]; }, true);
addEventListener('keydown', (e) => {
  byKey = true;
  const r = document.activeElement && document.activeElement !== document.body ? rect(document.activeElement) : null;
  if (r) touch = [r.left + r.width / 2, r.top + r.height / 2];
  if (e.key === 'Escape') { if (S.up) raise(false); else if (S.pick) go({ pick: false }); else if (S.depth) go({ depth: S.depth - 1 }); }
}, true);

// ------------------------------------------------------------------------------------------------ names that hang on the map
scene.follows = (cam) => {
  if (!when.el.hidden) {
    const st = scene.kind === 'wind' && S.step !== undefined ? scene.storm(S.step) : null;
    const home = S.place && placeOf(S.place);
    const at = st ?? home;
    if (at && S.clear0) {
      const clear = S.clear0;
      const [x, y] = scene.px(at.x, at.y, cam);
      const goal = scene.px(at.x, at.y, scene.goal)[1];
      const [w, hi] = [when.wide ||= when.el.offsetWidth, 34];
      const reach = (st ? 1.15 + 1.1 * st.much : 0.8) * cam.s;
      const under = S.depth || S.pick ? when.under : (when.under = goal + reach + hi < innerHeight - clear.bottom + 8);
      const left = clamp(x - w / 2, wide.matches ? scene.sheet.left.to + 26 : 10, innerWidth - w - 10); // clear of the shade under the words
      let top_ = clamp(under ? y + reach : y - reach - hi, clear.top - 46, innerHeight - 40);
      if (st && home) { // never on the house: below it, or on the other side of the storm
        const [a, b] = scene.px(home.x, home.y, cam);
        const half = scene.w >= 900 ? 34 : 24;
        if (left < a + half && left + w > a - half && top_ < b + half && top_ + hi > b - half) top_ = under ? b + half : Math.min(y + reach * 0.75, innerHeight - clear.bottom - hi + 14);
      }
      when.el.style.transform = `translate(${left}px,${top_}px)`;
    }
  }
  if (S.point) {
    const [x, y] = scene.px(S.point.x, S.point.y, cam);
    pin.style.transform = `translate(${x}px,${y}px) rotate(45deg)`;
    const [w, hi] = [point.offsetWidth, point.offsetHeight];
    const c = S.clear;
    const houses = [placeOf(S.place), scene.two && scene.other].filter(Boolean).map((p) => scene.px(p.x, p.y, cam));
    const [top_, low] = [labelHigh() + (wide.matches ? 6 : 4), Math.max(labelHigh() + 4, innerHeight - c.bottom - hi + 12)];
    const from = c.left > 200 ? c.left : 6;
    const spots = [[x + 18, y - hi / 2], [x - 18 - w, y - hi / 2], [x - w / 2, y + 18], [x - w / 2, y - hi - 18], [innerWidth - w - 6, top_], [innerWidth - w - 6, low], [from, low], [from, top_]].map(([a, b]) => {
      const [p, q] = [clamp(a, from, innerWidth - w - 6), clamp(b, top_, low)];
      const over = (m, n, r) => Math.max(0, Math.min(p + w, m + r) - Math.max(p, m - r)) * Math.max(0, Math.min(q + hi, n + r) - Math.max(q, n - r));
      return [p, q, houses.reduce((t, [m, n]) => t + over(m, n, 26), 0) * 20 + over(x, y, 10) * 3];
    });
    const best = spots.reduce((a, b) => (b[2] < a[2] - 1 ? b : a));
    point.style.transform = `translate(${best[0]}px,${best[1]}px)`;
  }
};
let said = null;
let shared = null;
let pastAt = null; // where the hour stood when the labels of the earlier forecasts were laid
function markHours() { // names on the chart follow its lines
  if (!S.runs || !chart.box) return;
  const off = rect(box);
  const t = scene.t.v;
  const at = (e, x, y) => { e.style.transform = `translate(${(x - off.left).toFixed(1)}px,${(y - off.bottom).toFixed(1)}px)`; };
  const iso = new Date(Date.parse(S.runs.times[0]) + t * 216e5).toISOString();
  const text = cap(phrase(iso));
  if (text !== said) {
    shared = null;
    said = hour.textContent = text;
    box.setAttribute('aria-valuenow', Math.round(t));
    box.setAttribute('aria-valuetext', text);
    const day = vn(iso).iso;
    for (const b of days.children) b.setAttribute('aria-pressed', String(b.dataset.iso === day));
    hour.wide = hour.offsetWidth;
  }
  const step = clamp(Math.round(t), 0, S.runs.times.length - 1);
  if (step !== shared) { shared = step; const [A, B] = LEVELS.map((v) => S.runs.wind.filter((w) => w[step] >= v).length); share.textContent = fill(C.share_above, { A, B }); }
  const k = Number(root.dataset.size) > 1 ? 1.15 : 1;
  const [hx, hy] = [clamp(chart.X(t) - hour.wide / 2, 4 + (short.matches ? off.left : 0), innerWidth - hour.wide - 4), chart.top.v - 8];
  at(hour, hx, hy);
  const taken = [[hx, hy, hour.wide, 24]]; // names give way to the hour and to each other
  const put = (e, spots, tall = 15 * k) => {
    const w = (e.wide ||= e.offsetWidth);
    const spot = spots.find(([x, y]) => !taken.some(([a, b, c, d]) => x < a + c + 5 && a < x + w + 5 && y < b + d && b < y + tall));
    e.style.opacity = spot ? '' : 0;
    e.style.transition = spot ? '' : 'none'; // what gives way is gone at once
    if (spot) { taken.push([...spot, w, tall]); at(e, ...spot); }
  };
  const right = (e) => chart.x1 - (e.wide ||= e.offsetWidth) - 2;
  const near = chart.x0 + 62 * k;
  const tall_ = parseFloat(getComputedStyle(six).fontSize);
  const between = chart.Y(LEVELS[0]) - chart.Y(LEVELS[1]) > tall_;
  six.classList.toggle('over', !between);
  const [y8, y6] = [chart.Y(LEVELS[1]) - 17 * k, between ? chart.Y(LEVELS[0]) - tall_ - 1 : chart.Y(LEVELS[0]) + 3];
  if (pasts.childElementCount) { if (hx !== pastAt || chart.top.moving || chart.left.moving) { pastAt = hx; layPasts(taken); } for (const b of pasts.children) { const r = rect(b); taken.push([r.left, r.top, r.width, r.height]); } }
  put(eight, [[right(eight), y8], [near, y8]]);
  put(six, [[right(six), y6], [near, y6]]);
  ticks.forEach((e, i) => { const v = [10, 20][i]; if (v < chart.max.v - 1) put(e, [[chart.x0 + 2, chart.Y(v) - 7 * k], [chart.x0 + 2, chart.Y(v) + 2]]); else e.style.opacity = 0; });
  const n = later(new Date().toISOString());
  const from = chart.X(n) + 5;
  const x_ = chart.X(t) > from - 5 && chart.X(t) < from + (nowAt.wide ||= nowAt.offsetWidth) + 4 ? chart.X(t) + 7 : from; // not under the line of the hour
  if (n >= 0 && n <= scene.last) put(nowAt, [[x_, chart.top.v + 3], [x_, chart.top.v + 20]]); else nowAt.style.opacity = 0;
  if (S.other) { // the second place's name on its own line
    const o = S.other.m.stats;
    const w = (two.wide ||= two.offsetWidth);
    const spots = o.p50.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 8).flatMap(([, i]) => [[clamp(chart.X(i) - w / 2, chart.x0, chart.x1 - w), chart.Y(o.p90[i]) - 17 * k], [clamp(chart.X(i) - w / 2, chart.x0, chart.x1 - w), chart.Y(o.p50[i]) + 7]]);
    put(two, spots.filter(([, y]) => y > chart.top.v && y < chart.base.v - 14));
  }
}

// ------------------------------------------------------------------------------------------------ the one clock of this page
let before = 0;
let ready = false;
let count = 0;
function beat(at) {
  requestAnimationFrame(beat);
  const dt = Math.min(at - (before || at), 120);
  before = at;
  if (!ready) return;
  count++;
  if (S.playing && !drag) { const next = scene.t.v + dt / 620; if (next >= scene.last) { setHour(scene.last); setPlaying(false); } else setHour(next); }
  tickAll(dt);
  const t = scene.t.v;
  const turned = t !== beat.t;
  const moving = anyMoving();
  if (turned || moving) keepStorm();
  if (!under || under.before(dt / 1000)) scene.draw(dt / 1000, { blowing: clock.moving, idle: !moving && !under?.busy() });
  under?.draw(dt / 1000);
  chart.draw(dt / 1000, { t, now: S.runs ? later(new Date().toISOString()) : -1, living: clock.moving });
  if (turned || moving || beat.was) { markHours(); if (S.point && turned) { tellPoint(); scene.follows(scene.cam); } }
  if (hitsDue && !moving) { hitsDue = false; chart.place(S.depth >= 2 && !S.pick && !(S.depth === 3 && under?.hidesChart()), { name: (k) => fill(C.run_n, { N: k + 1 }), pick: (k) => setRun(k) }); }
  beat.t = t;
  beat.was = moving;
}

let hitsDue = false;
let laid = 0;
addEventListener('resize', () => { cancelAnimationFrame(laid); laid = requestAnimationFrame(() => { if (ready && scene.size()) { forgetWidths(); if (S.pick) pickRoom(); place_(true); markHours(); under?.resize(); } }); });
for (const m of [wide, short]) m.addEventListener('change', () => { if (!ready) return; S.up = false; delete root.dataset.up; for (const e of sheets) e.style.removeProperty('--sheet'); forgetWidths(); place_(true); under?.resize(); });
setInterval(() => { if (!document.hidden && !S.pick) { data.forget(); if (scene.pressure) data.pressure().then((p) => scene.setPressure(p)).catch(() => {}); load(S.place); } }, 10 * 60e3);

const lends = { // what the fourth depth needs of this page
  scene, chart, root, main, box, say, tools, foot: $('.foot'), label: $('.example'), wide, short, name: UNDER, example: data.scenario !== 'live',
  reduced, grip, raise, goStop, place_, setRun, sayMap, labelHigh, said: sayNow, peek: setPeek,
  place: () => { const [id, name, lat, lon] = placeById(S.place) ?? placeById('ha-noi'); return { id, name, lat, lon }; },
  answer: () => S.answer, run: () => S.run, up: () => S.up, free: () => S.clear, touch: () => touch,
  settle: () => scene.aim(scene.goal, true),
  address, relayer: () => { dress(); sayMap(); },
  flat: () => scene.weak || scene.skyFailed, // the older painting has its own colours
  keyOf: (k) => { const flat = scene.weak || scene.skyFailed; return [h('span', { class: flat ? 'key plain' : 'key', 'data-k': k }, ...keyEnds(k, flat))]; },
  setOlder: (on) => { if (on !== !!S.older && (!on || (data.scenario === 'live' && S.runs))) setOlder(on); },
  late: (on) => { late.hidden = !on; },
  count: (list) => { // the runs that stand in gold; null: those that our own rules count
    const c = S.count;
    chart.gold = list ? new Set(list) : c?.runs ?? new Set();
    chart.near = list ? new Map([...(c?.near ?? [])].filter(([k]) => chart.gold.has(k))) : c?.near ?? new Map();
    chart.dirty = true;
  },
};
window.motKhung = {
  depth: () => S.depth, place: () => S.place, camera: () => scene.cam, step: () => scene.t.v, run: () => (S.run === null ? null : S.run + 1),
  layer: () => LAYERS[S.layer], busy: () => !ready || waiting > 0 || flying() || !!knock || anyMoving() || scene.rising || (S.depth === 3 ? !under || under.busy() : !!under?.busy()), stop: () => (S.depth === 3 ? S.stop : null), under: () => under, earth: () => under?.earth() ?? null, frames: () => count,
  storm: () => { const s = scene.kind === 'wind' ? scene.storm3 : null; return { centre: s ? [latOf(s.y), s.x] : null }; },
  cloud: (on) => { scene.sky?.bare(!on); return !!scene.sky; },
};

async function openAddress() {
  const v = readHash();
  history.replaceState({ mk: index }, '');
  S.place = v.place ?? S.place;
  if (S.place) { const p = placeOf(S.place); scene.hx.set(p.x); scene.hy.set(p.y); scene.hon.set(1); }
  await load(S.place);
  if (v.stop) { await openUnder(); under?.asked(v); }
  if (v.stop && S.depth === 3) goStop(v.stop); else go({ depth: v.depth, pick: false, stop: v.stop ?? 1 });
  openView(v);
}

(async () => {
  const asked = readHash();
  if (asked) { S.place = asked.place ?? S.place; S.depth = Math.min(2, asked.depth); }
  index = history.state?.mk === S.depth ? S.depth : 0;
  history.replaceState({ mk: index }, '');
  label();
  setPlaying(false);
  scene.size();
  if (S.place) { const p = placeOf(S.place); scene.hx.set(p.x, { now: true }); scene.hy.set(p.y, { now: true }); }
  requestAnimationFrame(beat);
  await Promise.race([Promise.all(['400 40px "So Lich"', '700 24px "Alegreya Sans"', '500 24px "Alegreya Sans"'].map((f) => document.fonts.load(f, 'ệ'))), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
  await load(S.place, true);
  if (asked) openView(asked);
  ready = true;
  level();
  needPressure();
  showPanel();
  place_(true);
  if (asked && asked.depth < 3) address();
  if (asked?.depth === 3) await openUnder();
  if (asked?.depth === 3) under?.asked(asked);
  if (asked?.depth === 3) go({ depth: 3, pick: false, stop: asked.stop });
  when.wide = when.el.offsetWidth;
  scene.dirty = scene.veilDirty = true;
  requestAnimationFrame(() => setTimeout(() => scene.openSky().then(sayMap), 60)); // the words and the first painting are on the screen
})();
