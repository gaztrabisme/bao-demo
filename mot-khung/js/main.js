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
import { Chart } from './chart.js';
import * as data from './data.js';

const root = document.documentElement;
const $ = (s) => document.querySelector(s);
const wide = matchMedia('(min-width: 900px)');
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
const NB = '\u00a0';
const TONES = { likely: [18, 8, 5], possible: [18, 8, 5], stale: [38, 35, 32], down: [38, 35, 32], wait: [38, 35, 32] };
const toneOf = (s) => TONES[s] ?? [12, 58, 46];
const good = (a) => a && a.state !== 'stale' && a.state !== 'down';

const S = { place: data.situation === 'gio-mua' ? "khanh-hoa" : placeById(store.get('noi')) ? store.get('noi') : data.firstHome, depth: 0, pick: false, run: null, layer: 0, hour: null, answer: null, runs: null, map: null, playing: false };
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
const sign = (d) => { const s = svg('0 0 24 24', 'sign'); s.append(...d.map((x) => path(x, ''))); return s; };
const GO = ['M7 4.5v15l12.5-7.5z'];
const STOP = ['M6 5h4.2v14H6z', 'M13.8 5H18v14h-4.2z'];

const dial = h('div', { class: 'dial', test: 'depth', role: 'group', 'aria-label': C.depth_label }, h('i', { 'aria-hidden': 'true' }),
  C.depth.map((name, d) => h('button', { type: 'button', test: `depth-${d}`, 'aria-pressed': 'false', onclick: () => go({ depth: d, pick: false }) }, name)));
const pause = h('button', { type: 'button', test: 'pause', onclick: () => { clock.toggle(); label(); } });
const label = () => { pause.replaceChildren(sign(clock.paused ? GO : STOP)); pause.setAttribute('aria-label', clock.paused ? W.play : W.pause); pause.hidden = clock.calm; };
clock.onChange(label);
label();
const size = h('button', { type: 'button', test: 'text-size', onclick: () => { root.dataset.size = String(((Number(root.dataset.size) || 1) % 3) + 1); store.set('co-chu', root.dataset.size); sized(); eight.wide = when.wide = 0; said = null; place_(true); markHours(); } }, 'Aa');
const sized = () => size.setAttribute('aria-label', `${W.size}: đang ${W.sizes[(Number(root.dataset.size) || 1) - 1]}. Bấm để đổi`);
sized();
const tools = h('div', { class: 'tools' }, pause, size);

// the chart
const plot = h('div', { class: 'plot' });
const play = h('button', { type: 'button', test: 'play', onclick: () => setPlaying(!S.playing) });
const title = h('span', {});
const days = h('div', { class: 'days chart-more' });
const eight = h('span', { class: 'on-chart eight chart-more' }, C.strong_line);
const nowAt = h('span', { class: 'on-chart now chart-more' }, C.now);
const hour = h('span', { class: 'on-chart hour chart-more' });
const ticks = [10, 20].map((v) => h('span', { class: 'on-chart tick chart-more' }, `${v}${NB}m/s`));
const empty = h('p', { class: 'empty chart-more', hidden: true });
const head = h('div', { class: 'chart-head chart-more' }, play, title);
const box = h('div', { class: 'chart', test: 'chart', role: 'slider', 'aria-valuemin': 0, 'aria-valuemax': 20 }, chart.hits, plot,
  head, days, ticks, eight, nowAt, hour, empty);

// depth 2
const chips = C.layers.map((name, k) => h('button', { type: 'button', test: `layer-${LAYERS[k]}`, onclick: () => setLayer(k) }, h('span', {}, name)));
const runBox = h('div', { 'aria-live': 'polite' });
const olderButton = h('button', { type: 'button', class: 'link', test: 'older', 'aria-pressed': 'false', onclick: () => setOlder(!S.older) }, C.older_runs);
const olderNote = h('p', { class: 'fine', hidden: true }, C.older_note);
const howBox = h('div', { class: 'how fine', hidden: true });
const howButton = h('button', { type: 'button', class: 'link', test: 'how', 'aria-expanded': 'false', onclick: () => { howBox.hidden = !howBox.hidden; howButton.setAttribute('aria-expanded', String(!howBox.hidden)); if (!howBox.hidden) howBox.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'instant' : 'smooth' }); } }, C.how);
const hint = h('p', { class: 'fine' }, C.point_hint);
const deep = h('div', { class: 'side deep' }, h('div', { class: 'layers', role: 'group', 'aria-label': C.layers_title }, h('h2', {}, C.layers_title), chips),
  h('div', { class: 'roll', tabindex: '-1' }, runBox, hint, h('div', {}, olderButton), olderNote, h('div', {}, howButton), howBox));
const legend = h('div', { class: 'legend' }, h('span', {}), h('i', {}), h('span', {}));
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
main.replaceChildren(scene.el, chart.canvas, say, late, facts, box, deep, pick, legend, tools);
scene.el.append(point, hovered);
$('.foot').prepend(dial);
$('.example p').textContent = data.strip;
const menu = $('.example select');
menu.value = data.situation;
addEventListener('pageshow', () => { menu.value = data.situation; });
menu.addEventListener('change', () => { location.href = `${location.pathname}?vidu=${menu.value}`; });

// ------------------------------------------------------------------------------------------------ the answer in words
const words = (text) => bind(text).split(' ').flatMap((w, i) => [i ? ' ' : '', h('span', { class: 'w' }, w)]);
function sayAnswer(a) {
  const name = S.place && placeById(S.place)[1];
  const button = (text, cls = '') => h('button', { type: 'button', class: `home ${cls}`, test: 'change-home', 'aria-label': name ? `${name}. ${C.change_home}` : text, onclick: () => go({ pick: true }) }, h('span', {}, text));
  const { top, big, below } = a.front;
  const at = name ? top.indexOf(name) : -1;
  return h('div', {},
    h('p', { class: 'top' }, at < 0 ? words(top) : [words(top.slice(0, at).trim()), ' ', h('span', { class: 'w' }, button(name)), top.slice(at + name.length)], at < 0 && name ? [' ', h('span', { class: 'w apart' }, button(name))] : null),
    h('h1', { class: 'big', test: 'front-big' }, words(big)),
    h('p', { class: 'below' }, bind(below)),
    name ? null : button(W.chooseHome, 'choose'));
}
function sayFacts(a) {
  const t = a.text ?? {};
  const has = good(a) && S.runs;
  facts.replaceChildren(h('div', { class: 'roll', tabindex: '-1' },
    t.when && h('p', { class: 'strong' }, bind(t.when)),
    t.level && h('p', { class: 'strong' }, t.level),
    !t.when && t.headline && h('p', { class: 'strong' }, bind(t.headline)),
    t.sure && h('p', {}, bind(t.sure)),
    t.effect && h('p', {}, t.effect),
    t.after && h('p', {}, bind(t.after)),
    has && h('p', { class: 'fine' }, C.wind_unit, ' ', C.real_wind_note),
    !good(a) && t.official && h('p', {}, t.official)));
  howBox.replaceChildren(...howText(a.province ? a : null).map((x) => h('p', {}, x)));
}
const force = (v) => { const n = [0.3, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2].filter((x) => v >= x).length; return n >= 8 ? `cấp${NB}8${NB}trở${NB}lên` : `cấp${NB}${n} (${fmt.unit(v, 1, 'm/s')})`; };
function runWords(k) {
  const P = placeById(S.place)[1];
  const { wind, stormKm, times } = S.runs;
  const top = Math.max(...wind[k]);
  const km = (stormKm?.[k] ?? []).filter((x) => x !== null);
  return [fill(C.run_summary, { N: k + 1, P, W: force(top), T: phrase(times[wind[k].indexOf(top)]) }),
    km.length ? fill(C.run_storm, { P, K: fmt.number(Math.min(...km)) }) : C.run_no_storm];
}
function sayRun() {
  if (!S.runs) { runBox.replaceChildren(h('p', {}, S.answer?.text?.headline ?? S.answer?.front?.big ?? '')); return; }
  runBox.replaceChildren(...(S.run === null ? [h('h2', {}, C.runs_title), h('p', {}, C.runs_hint)]
    : [h('div', { class: 'run-head' }, h('h2', {}, fill(C.run_n, { N: S.run + 1 })), h('button', { type: 'button', class: 'link', test: 'all-runs', onclick: () => setRun(null) }, C.all_runs)), ...runWords(S.run).map((t) => h('p', {}, bind(t)))]));
}

// ------------------------------------------------------------------------------------------------ where things belong
const rect = (e) => e.getBoundingClientRect();
function place_(now = false) { // the style sheet has laid the page out: send everything that is drawn to its new place
  root.style.setProperty('--label', `${$('.example').offsetHeight}px`);
  const D = S.depth;
  const w = innerWidth;
  const hi = innerHeight;
  const isWide = wide.matches;
  const said = rect(say.firstElementChild ?? say);
  if (isWide && D) root.style.setProperty('--side-top', `${Math.round(said.bottom + 14)}px`);
  const ink = rect(chart.canvas);
  const p = rect(plot);
  const open = S.pick ? 0 : D;
  chart.layout({ x0: p.left, x1: p.right, top: p.top, base: p.bottom, box: { left: ink.left, top: ink.top, width: ink.width, height: ink.height } }, open, now);
  const foot = rect($('.foot')).height;
  const c = rect(box);
  const { sheet } = scene;
  const label_ = $('.example').offsetHeight;
  const clear = { top: label_ + 54, right: isWide ? 44 : 14, bottom: 0, left: 14 };
  if (isWide) {
    sheet.left.set(S.pick ? 470 : D ? 500 : w * 0.505, { now });
    sheet.top.set(-30, { now });
    sheet.bottom.set(open ? foot + c.height + 4 : foot + 14, { now });
    clear.left = S.pick ? 480 : D ? 500 : w * 0.47;
    clear.bottom = foot + c.height + 10;
  } else {
    sheet.left.set(-60, { now });
    const upper = S.pick ? (D ? rect(pick).bottom : 0) : D ? said.bottom : 0;
    sheet.top.set(upper ? upper + 4 : -40, { now });
    const lower = S.pick ? (D ? c.top + 6 : rect(pick).top) : D ? rect(D === 1 ? facts : deep).top : said.top;
    sheet.bottom.set(hi - lower + 12, { now });
    if (upper) clear.top = upper + 16;
    clear.bottom = hi - lower + (D === 2 ? 14 : 22);
  }
  S.clear = scene.clear = clear;
  if (!D && !S.pick) S.clear0 = clear;
  scene.veilDirty = true;
  scene.aim(camera(clear), now);
  hitsDue = true;
  layDays();
}
function camera(clear) {
  if (S.pick || !S.place) return scene.frame(COUNTRY, clear, { most: 60, wide: true });
  const home = placeOf(S.place);
  const must = [[home.x - 0.9, home.y - 0.9], [home.x + 0.9, home.y + 0.9]];
  if (scene.kind !== 'wind') { must.push([home.x + 5, home.y - 2]); return scene.frame(must, clear, { most: 60 }); }
  const stormAt = (i) => { const s = scene.storm(i); if (s) { const r = 1.2 + 1.6 * s.much; must.push([s.x - r, s.y - r], [s.x + r, s.y + r]); } return s; };
  const seaward = () => must.push([Math.max(home.x + 7.5, 111), clamp(home.y - 3, mercY(9.5), mercY(17.5))]);
  if (S.depth === 0) { if (!stormAt(S.step)) seaward(); return scene.frame(must, clear, { most: wide.matches ? 84 : clamp(innerWidth / 9, 38, 84) }); }
  // deeper, the hours can be moved: the whole way of the storm belongs in the frame
  const any = Array.from({ length: scene.last + 1 }, (_, i) => scene.storm(i)).filter(Boolean);
  any.forEach((s) => must.push([s.x - 1.4, s.y - 1.4], [s.x + 1.4, s.y + 1.4]));
  if (!any.length) seaward();
  if (S.depth === 2) {
    const all = scene.paths.flatMap((p) => p.line);
    if (all.length) { const cut = (k, q) => all.map((c) => c[k]).sort((a, b) => a - b)[Math.floor((all.length - 1) * q)]; must.push([cut(1, 0.06), cut(2, 0.06)], [cut(1, 0.94), cut(2, 0.94)]); }
    if (wide.matches || !all.length) must.push([105, mercY(wide.matches ? 8.4 : 12)], [114.6, mercY(20)]); // a phone has no height for the whole sea and the runs
  }
  return scene.frame(must, clear, { most: 60, wide: true });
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
    b.style.left = `${chart.X(a)}px`;
    b.style.width = `${chart.X(z) - chart.X(a)}px`;
    b.style.fontSize = chart.X(z) - chart.X(a) < (wide.matches ? 80 : 44) ? '0' : '';
  }
}

// Words that move from one layout to the next: each line travels as one, from where the eye last saw it. A line that
// joins the one above first goes to its side and then up, one that leaves it first goes down: no word crosses another.
const units = () => [...say.querySelectorAll(':scope > div:not(.old) .w')];
const FRAMES = Array.from({ length: 25 }, (_, j) => j / 24);
function flow(change) {
  const words_ = units();
  const was = words_.map(rect);
  const seen = moving().map((e) => [e, rect(e), getComputedStyle(e).opacity > 0.05]);
  change();
  if (reduced()) return;
  words_.forEach((e) => e.getAnimations().forEach((a) => a.cancel()));
  const to = words_.map(rect);
  const big = words_.map((e) => !!e.closest('.big'));
  const first = big.indexOf(true);
  const line = (r, i) => (big[i] ? Math.round((r[i].top - r[first].top) / r[i].height) : 0);
  const leads = new Map();
  words_.forEach((e, i) => {
    const [a, b] = [line(was, i), line(to, i)];
    const key = `${big[i]}${a}${b}`;
    if (!leads.has(key)) leads.set(key, i);
    const l = leads.get(key);
    const row = Math.sign(a - b);
    const k = was[i].height / (to[i].height || 1);
    if (Math.abs(was[i].left - to[i].left) + Math.abs(was[i].top - to[i].top) < 1 && Math.abs(k - 1) < 0.01) return;
    e.animate(FRAMES.map((t) => {
      const go_ = ease(t);
      const side = ease(row > 0 ? t / 0.62 : row < 0 ? (t - 0.2) / 0.8 : t);
      const under = row > 0 ? to[i].height * (ease(t / 0.45) - ease((t - 0.40) / 0.6)) : row < 0 ? to[i].height * 0.9 * (ease(t / 0.42) - ease((t - 0.1) / 0.9)) : 0;
      const mix = (p, q, f) => p + (q - p) * f;
      const x = mix(was[l].left, to[l].left, side) + mix(was[i].left - was[l].left, to[i].left - to[l].left, go_);
      return { transform: `translate(${(x - to[i].left).toFixed(2)}px,${(mix(was[i].top, to[i].top, go_) - to[i].top + under).toFixed(2)}px) scale(${mix(k, 1, go_).toFixed(4)})` };
    }), { duration: TRAVEL });
  });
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
const moving = () => [facts, deep, head, days];
const remains = (e) => !S.pick && (e === facts ? S.depth === 1 : e === deep ? S.depth === 2 : S.depth > 0);
function swapWords(a) { // new words in the place of the old ones
  const fresh = sayAnswer(a);
  const old = say.querySelector(':scope > div:not(.old)');
  const held = old?.contains(document.activeElement);
  if (old && !reduced() && !S.pick && !('late' in root.dataset) && old.textContent !== fresh.textContent) {
    old.classList.add('old');
    old.inert = true;
    old.setAttribute('aria-hidden', 'true');
    old.querySelectorAll('[data-test]').forEach((e) => delete e.dataset.test);
    if (S.depth) old.style.inset = '0 0 auto';
    old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }).finished.then(() => old.remove(), () => {});
    say.prepend(fresh);
    fresh.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], { duration: 520 });
  } else { say.replaceChildren(fresh); if (!reduced()) fresh.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }); }
  if (held) fresh.querySelector('.home')?.focus({ preventScroll: true });
}

// ------------------------------------------------------------------------------------------------ changes
function settleHour(now = false) { // which hour the picture shows: on the first layer always the one the words speak of
  if (scene.kind !== 'wind') return;
  const to = S.depth === 0 || S.hour === null ? S.step : S.hour;
  scene.t.set(to, { now });
}
function dress() { // attributes and coats that follow from the state
  root.dataset.depth = S.depth;
  if (S.pick) root.dataset.pick = ''; else delete root.dataset.pick;
  dial.style.setProperty('--at', S.depth);
  [...dial.querySelectorAll('button')].forEach((b, d) => b.setAttribute('aria-pressed', String(d === S.depth)));
  scene.from = touch;
  const all = S.depth === 2 && !S.pick;
  scene.pathsOn.set(all ? 1 : 0);
  scene.placesOn.set(S.pick ? 1 : 0);
  scene.islesOn.set(S.pick || S.depth === 2 ? 1 : 0);
  scene.layer(all && scene.kind === 'wind' ? S.layer : 0, touch);
  legend.classList.toggle('on', all && (S.layer === 1 || S.layer === 2) && scene.kind === 'wind' && !!scene.pressure);
  if (S.depth === 0) { box.removeAttribute('tabindex'); setPlaying(false); } else box.tabIndex = 0;
  if (!all) hidePoint();
  chips.forEach((b, k) => b.setAttribute('aria-pressed', String(k === S.layer)));
}
function go(next, { fromHistory = false } = {}) {
  const before = { depth: S.depth, pick: S.pick };
  Object.assign(S, next);
  if (before.depth === S.depth && before.pick === S.pick) return;
  if (reduced()) scene.still();
  if (S.pick && !before.pick) {
    const at = rect(say.querySelector('.home') ?? say);
    root.style.setProperty('--pick-top', `${Math.round(clamp(at.top - 6, $('.example').offsetHeight + 4, innerHeight - 330))}px`);
    search.value = '';
    filter();
  }
  flow(() => { dress(); });
  settleHour();
  place_();
  if (S.depth === 2) data.pressure().then((p) => { if (scene.pressure !== p && good(S.answer)) { scene.setPressure(p); dress(); } }).catch(() => {});
  if (S.pick && !before.pick && matchMedia('(pointer: fine)').matches) search.focus({ preventScroll: true });
  if (!S.pick && before.pick && (document.activeElement === document.body || pick.contains(document.activeElement))) { document.activeElement.blur(); if (byKey) say.querySelector('.home')?.focus({ preventScroll: true }); }
  if (!fromHistory) level();
}

// Back goes one depth up. The browser's history is walked after the page, one step for each depth.
let index = history.state?.mk ?? 0;
let walking = false;
const wanted = () => S.depth + (S.pick ? 1 : 0);
function level() {
  if (walking) return;
  while (index < wanted()) history.pushState({ mk: ++index }, '');
  if (index > wanted()) { walking = true; history.go(wanted() - index); }
}
addEventListener('popstate', (e) => {
  const to = e.state?.mk ?? 0;
  const by = to - index;
  index = to;
  if (walking) { walking = false; level(); return; }
  if (by < 0) go(S.pick ? { pick: false } : { depth: Math.max(0, S.depth + by) }, { fromHistory: true });
  else if (by > 0) go({ depth: Math.min(2, S.depth + by) }, { fromHistory: true });
  level();
});

async function choose(id) {
  if (reduced()) { ++ticket; await Promise.allSettled([data.answer(id), data.runs(id), data.seaMap()]); } // no travel: one change, when all is here
  oneMovement();
  const from = S.place;
  S.place = id;
  store.set('noi', id);
  if (reduced()) scene.still();
  const home = placeOf(id);
  scene.hx.set(home.x, { now: !from });
  scene.hy.set(home.y, { now: !from });
  scene.hon.set(1);
  if (id !== from) { root.dataset.late = ''; setTimeout(() => { if (root.dataset.late === '') late.hidden = false; }, 500); }
  go({ pick: false });
  load(id);
}

// The old answer stays until the new one is ready; then words, chart, colour and hour change together.
async function load(id, first = false) {
  const mine = ++ticket;
  waiting++;
  try {
    const wanted_ = id ? data.answer(id) : data.country();
    let [a, m, map] = await Promise.all([wanted_.catch(() => null), id ? data.runs(id).catch(() => null) : null, data.seaMap().catch(() => null)]);
    if (mine !== ticket) return;
    a ??= { state: 'down', front: W.frontDown, text: { headline: C.failed, official: W.official }, province: id && { id, name: placeById(id)[1] } };
    if (!good(a) || !map?.times?.length) map = null;
    if (!good(a) || m?.status !== 'ok') m = null;
    if (map !== S.map || first) { S.map = map; await scene.load(map); if (mine !== ticket) return; }
    Object.assign(S, { answer: a, runs: m });
    if (!m) S.run = null;
    if (map) {
      const saved = scene.fewest;
      scene.need(a.state === 'quiet' || a.state === 'windy' ? Infinity : 6);
      S.step = stepFor(a)(scene);
      if (saved !== scene.fewest) scene.at_ = null;
      when.set(map.times[S.step], !!scene.storm(S.step));
    } else when.el.hidden = true;
    if (reduced() && !first) scene.still();
    late.hidden = true;
    root.dataset.state = a.state;
    swapWords(a);
    delete root.dataset.late;
    sayFacts(a);
    sayRun();
    title.textContent = m ? fill(C.wind_here, { P: placeById(id)[1] }) : '';
    empty.hidden = !!m || !good(a); // no answer at all: the sentences above have said so already
    empty.textContent = empty.hidden ? '' : id ? a.text?.headline ?? C.failed : '';
    [play, eight, nowAt, hour, ...ticks, hint, chart.hits].forEach((e) => { e.style.display = m ? '' : 'none'; });
    chips.forEach((c) => { c.disabled = !map; c.parentElement.style.display = map ? '' : 'none'; });
    box.setAttribute('aria-label', [id && fill(C.wind_here, { P: placeById(id)[1] }), a.text?.when, a.text?.level, a.text?.sure].filter(Boolean).join('. '));
    setOlder(false);
    olderButton.hidden = data.scenario !== 'live' || !m; // the last runs are real ones: they have no place beside an example
    chart.set(m, first);
    scene.colour(toneOf(a.state), first);
    dress();
    if (first) scene.hon.set(id ? 1 : 0, { now: true });
    settleHour(first);
    if (first && map) scene.blend(scene.t.v);
    if (first && map) scene.strokes.storm = scene.storm_;
    place_(first);
  } finally { waiting--; }
}

function setHour(t, ms = 0) { S.hour = clamp(t, 0, scene.last); scene.t.set(S.hour, ms ? { ms } : { now: true }); }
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
  sayRun();
  if (held) chart.hits.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
}
function setLayer(k) {
  if (reduced()) scene.still();
  S.layer = k;
  dress();
  const [a, , b] = legend.children;
  legend.dataset.k = k;
  if (k === 1) [a.textContent, b.textContent] = ['992', `1014${NB}hPa`];
  if (k === 2) [a.textContent, b.textContent] = ['0', `6${NB}hPa`];
}
async function setOlder(on) {
  S.older = on;
  olderButton.setAttribute('aria-pressed', String(on));
  olderNote.hidden = !on;
  chart.olderOn.set(0, { ms: 300 });
  if (!on) return;
  const id = S.place;
  const last = await data.older(id).catch(() => null);
  if (!last || id !== S.place || !S.older) { if (!last) olderNote.textContent = C.failed; return; }
  olderNote.textContent = C.older_note;
  const zero = Date.parse(S.runs.times[0]);
  chart.older = last.map((o) => ({ p50: o.p50, at: o.times.map((t) => (Date.parse(t) - zero) / 216e5) }));
  chart.olderOn.set(1, { ms: 500 });
  olderNote.scrollIntoView({ block: 'nearest' });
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
  if (S.depth !== 2 || scene.kind !== 'wind') return;
  let best = null;
  for (const p of scene.paths) for (const [, a, b] of p.line) { const [u, v] = scene.px(a, b); const d = Math.hypot(u - x, v - y); if (d < 11 && (!best || d < best[0])) best = [d, p.member]; }
  if (best && S.runs) { hidePoint(); setRun(best[1]); return; }
  showPoint(...scene.map_(x, y));
});
function showPoint(x, y) { S.point = { x, y }; pin.hidden = point.hidden = false; tellPoint(); scene.dirty = true; }
function hidePoint() { S.point = null; hint.textContent = C.point_hint; pin.hidden = point.hidden = true; }
function tellPoint() {
  const u = scene.under(S.point.x, S.point.y);
  if (!u) { hidePoint(); return; }
  const [a, b] = u.wind;
  const row = (name, value) => h('div', {}, `${name} `, h('b', {}, value));
  point.replaceChildren(row(`${C.layers[0]} ${windFrom(a, b)}`, fmt.unit(Math.hypot(a, b), 1, 'm/s')),
    ...(u.pressure === undefined ? [] : [row(C.layers[1], fmt.unit(u.pressure, 0, 'hPa')), row(C.layers[2], fmt.unit(u.spread, 1, 'hPa'))]));
  hint.textContent = W.mean;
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
  const k = S.depth === 2 ? chart.runAt(e.clientX, e.clientY) : null;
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
  if (e.key === 'Escape') { if (S.pick) go({ pick: false }); else if (S.depth) go({ depth: S.depth - 1 }); }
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
      when.el.style.transform = `translate(${clamp(x - w / 2, 10, innerWidth - w - 10)}px,${clamp(under ? y + reach : y - reach - hi, clear.top - 46, innerHeight - 40)}px)`;
    }
  }
  if (S.point) {
    const [x, y] = scene.px(S.point.x, S.point.y, cam);
    pin.style.transform = `translate(${x}px,${y}px) rotate(45deg)`;
    const [w, hi] = [point.offsetWidth, point.offsetHeight];
    const left = x + 18 + w < innerWidth - 6 ? x + 18 : x - 18 - w;
    point.style.transform = `translate(${clamp(left, 6, innerWidth - w - 6)}px,${clamp(y - hi / 2, S.clear.top - 40, Math.max(S.clear.top - 40, innerHeight - S.clear.bottom - hi))}px)`;
  }
};
let said = null;
function markHours() { // names on the chart follow its lines
  if (!S.runs || !chart.box) return;
  const off = rect(box);
  const t = scene.t.v;
  const at = (e, x, y) => { e.style.transform = `translate(${x.toFixed(1)}px,${(y - off.bottom).toFixed(1)}px)`; };
  at(eight, chart.x1 - (eight.wide ||= eight.offsetWidth) - 2, chart.Y(17.2) - 20 * (Number(root.dataset.size) > 1 ? 1.15 : 1));
  ticks.forEach((e, i) => { const v = [10, 20][i]; e.style.opacity = S.depth === 2 && v < chart.max.v - 1 && (i === 0 || wide.matches) ? '' : 0; at(e, chart.x0 + 2, chart.Y(v) - 7); });
  const iso = new Date(Date.parse(S.runs.times[0]) + t * 216e5).toISOString();
  const text = cap(phrase(iso));
  if (text !== said) {
    said = hour.textContent = text;
    box.setAttribute('aria-valuenow', Math.round(t));
    box.setAttribute('aria-valuetext', text);
    const day = vn(iso).iso;
    for (const b of days.children) b.setAttribute('aria-pressed', String(b.dataset.iso === day));
    hour.wide = hour.offsetWidth;
  }
  at(hour, clamp(chart.X(t) - hour.wide / 2, 4, innerWidth - hour.wide - 4), chart.top.v - 8);
  const n = later(new Date().toISOString());
  nowAt.style.visibility = n >= 0 && n <= scene.last && Math.abs(chart.X(t) - chart.X(n)) > (hour.wide + 20) / 2 + (nowAt.wide ||= nowAt.offsetWidth) * (t > n ? 1 : 0) - 10 ? '' : 'hidden';
  at(nowAt, chart.X(clamp(n, 0, scene.last)) + 5, chart.top.v + 20);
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
  scene.draw(dt / 1000, { blowing: clock.moving, idle: !moving });
  chart.draw(dt / 1000, { t, now: S.runs ? later(new Date().toISOString()) : -1, living: clock.moving });
  if (turned || moving || beat.was) { markHours(); if (S.point && turned) { tellPoint(); scene.follows(scene.cam); } }
  if (hitsDue && !moving) { hitsDue = false; chart.place(S.depth === 2 && !S.pick, { name: (k) => fill(C.run_n, { N: k + 1 }), pick: (k) => setRun(k) }); }
  beat.t = t;
  beat.was = moving;
}

let hitsDue = false;
let laid = 0;
addEventListener('resize', () => { cancelAnimationFrame(laid); laid = requestAnimationFrame(() => { if (ready && scene.size()) { when.wide = eight.wide = 0; place_(true); markHours(); } }); });
wide.addEventListener('change', () => { if (ready) place_(true); });
setInterval(() => { if (!document.hidden && !S.pick) { data.forget(); if (scene.pressure) data.pressure().then((p) => scene.setPressure(p)).catch(() => {}); load(S.place); } }, 10 * 60e3);

window.motKhung = {
  depth: () => S.depth, place: () => S.place, camera: () => scene.cam, step: () => scene.t.v, run: () => (S.run === null ? null : S.run + 1),
  layer: () => LAYERS[S.layer], busy: () => !ready || waiting > 0 || anyMoving(), frames: () => count,
};

(async () => {
  if (index) history.replaceState({ mk: index = 0 }, '');
  label();
  setPlaying(false);
  scene.size();
  if (S.place) { const p = placeOf(S.place); scene.hx.set(p.x, { now: true }); scene.hy.set(p.y, { now: true }); }
  requestAnimationFrame(beat);
  await Promise.race([Promise.all(['400 40px "So Lich"', '700 24px "Alegreya Sans"', '500 24px "Alegreya Sans"'].map((f) => document.fonts.load(f, 'ệ'))), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
  await load(S.place, true);
  ready = true;
  when.wide = when.el.offsetWidth;
  scene.dirty = scene.veilDirty = true;
})();
