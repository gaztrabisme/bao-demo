// Which screen, which numbers, and what happens when they grow old.
import { h } from './dom.js';
import { W, vn } from './words.js';
import { placeById } from './places.js';
import { clock } from './clock.js';
import { Painting } from './sea/painting.js';
import { loadCoast } from './sea/geo.js';
import { Paper, cord } from './paper.js';
import { answerScreen, plates } from './answer.js';
import { blankLeaf, block } from './leaf.js';
import { pickerScreen } from './picker.js';
import { frontScreen, stepFor, moment, fit } from './front.js';

const root = document.documentElement;
const $main = document.querySelector('main');
const $example = document.querySelector('.example');
const wide = matchMedia('(min-width: 1080px)');
const asked = new URLSearchParams(location.search).get('vidu');
const known = ["chac", "co-the", "som", "xa", "gio-mua", "yen", "cu", "mat"];
const shownNow = known.includes(asked) ? asked : known[0];
const scenario = `vi-du-${shownNow}`;
$example.querySelector('p').textContent = ["gio-mua", "yen", "mat"].includes(shownNow) ? "Ví dụ: không phải thời tiết thật" : "Ví dụ: bão giả, không phải thời tiết thật";
const menu = $example.querySelector('select');
addEventListener('pageshow', () => { menu.value = shownNow; });
menu.value = shownNow;
menu.addEventListener('change', () => { location.search = `?vidu=${menu.value}`; });
const STALE_AFTER = 30 * 3600e3;
const ASK_AGAIN = 10 * 60e3;

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};
let place = shownNow === 'gio-mua' ? "khanh-hoa" : placeById(store.get('noi')) ? store.get('noi') : shownNow === known[0] ? null : "hai-phong";
let screen = null; // what is on the page now: nodes, hero, paper, map ...
let answer = null;
let answeredAt = 0;
let drawnOn = null; // the day in Vietnam, by this device's clock, on which the screen was made: its 'today' is good for that day only
let ticket = 0; // a late reply for an earlier choice is dropped
let view = 'front'; // 'front' one sentence over the painting, 'details' the whole answer, 'pick' choosing a place
let chose = false; // a place was chosen: the answer takes the keyboard's place
const picking = () => view === 'pick';

let sea = null; // the winds of the whole sea: the same for every province, so kept for a while, unless there is a newer run
let seaAt = 0;
let plate = null;
let opened = 0; // the step at which the painting opened
let coming = null; // asked for once, also when the place is chosen before it has come
const seaOf = async (run) => (run && sea?.run === run && Date.now() - seaAt < ASK_AGAIN ? sea
  : (coming ??= getJson(`data/${scenario}/map.json`).finally(() => { coming = null; })));

const painting = new Painting((step) => shown(step));

async function getJson(url) {
  const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout?.(20000) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

// ---- the screen and its frames
function put(next) {
  screen?.lift?.drop();
  screen?.drop?.();
  plate?.drop();
  plate = null;
  screen = next;
  root.dataset.view = view;
  if (view === 'details') $main.dataset.test = 'details'; else delete $main.dataset.test;
  $main.replaceChildren(...next.nodes);
  frames.disconnect();
  frames.observe(next.hero);
  hang();
  if (next.paper) screen.lift = new Paper(next.paper);
}
// The painting hangs in the frame the reader sees: the top one, or the large one further down.
const heights = new WeakMap();
const frames = new IntersectionObserver((list) => {
  for (const e of list) heights.set(e.target, e.intersectionRect.height);
  hang();
}, { threshold: [0, 0.1, 0.3, 0.6] });
function hang() {
  const { hero, map } = screen;
  const low = map && (wide.matches || heights.get(hero) <= 20); // it moves down as soon as the top one is left, so it is there on arrival
  painting.hang(low ? map.slot : hero);
}
// a jump down the page shows the lower frame at once, not one picture later when the observer has its say
addEventListener('scroll', () => {
  if (!screen?.map || wide.matches) return;
  const { top, bottom } = screen.hero.getBoundingClientRect();
  heights.set(screen.hero, Math.min(bottom, innerHeight) - Math.max(top, 0));
  hang();
}, { passive: true });
wide.addEventListener('change', () => { if (screen) hang(); });

const button = (test, words, onclick) => h('button', { type: 'button', class: 'plate', test, onclick }, words);
function sizeButton() {
  const now = () => Number(root.dataset.size) || 1;
  const b = button('text-size', W.size, () => {
    root.dataset.size = String((now() % 3) + 1);
    store.set('co-chu', root.dataset.size);
    name();
    requestAnimationFrame(() => painting.look());
  });
  const name = () => b.setAttribute('aria-label', `${W.size}: đang ${W.sizes[now() - 1]}. Bấm để đổi`);
  name();
  return b;
}
const tools = () => h('div', { class: 'tools' }, cord(), button('to-front', W.back, toFront), button('change-province', W.change, () => pick(true)), sizeButton());

// ---- the three views. Each has its place in the browser's history, so that Back does what it says.
const viewNow = () => (history.state?.view === 'pick' ? 'pick' : history.state?.view === 'details' && place ? 'details' : 'front');
function open(next, focus = false) {
  view = next;
  scrollTo({ top: 0, behavior: 'instant' });
  if (next === 'pick') { pick(false); return; }
  const mine = answer && (answer.province?.id ?? null) === place;
  if (!mine || drawnOn !== vn(Date.now()).iso || Date.now() - answeredAt >= ASK_AGAIN) { load(focus); return; }
  // the same answer, already here
  ticket++;
  painting.clear();
  showAnswer(answer, answeredAt);
  if (focus) takeFocus();
  if (hasAnswer(answer)) findSea(answer, ticket);
}
const takeFocus = () => document.querySelector(view === 'front' ? '[data-test="front-words"]' : '[data-test="answer"]')?.focus({ preventScroll: true });
function toDetails() { history.pushState({ view: 'details' }, ''); open('details', true); }
function toFront() { if (history.state?.view === 'details') history.back(); else open('front', true); }

// ---- choosing a place
function pick(push) {
  ticket++;
  if (push) history.pushState({ view: 'pick', over: view }, '');
  view = 'pick';
  painting.clear();
  root.dataset.state = 'pick';
  $example.hidden = scenario === 'live';
  const next = pickerScreen({
    chosen: place, choose, onFilter: (dots) => painting.light(dots),
    tools: h('div', { class: 'tools' }, cord(), button('picker-back', W.back, back), sizeButton()),
  });
  put(next);
  drawPicker(next, ticket);
  scrollTo({ top: 0, behavior: 'instant' });
}
// The country in gold with the wind of this moment round it. Without good data the sea stays calm.
async function drawPicker(next, mine) {
  const asked = seaOf(sea?.run); // first of all: the answer needs it too
  asked.catch(() => {});
  await painting.show({ kind: 'calm', dots: next.dots }).catch(() => {});
  try {
    const map = await asked;
    if (!map.times?.length || mine !== ticket) return;
    keepSea(map);
    plate = plates({ clock, move() {} });
    plate.set(map, 0, [0, 0]);
    await painting.show({ kind: 'wind', map: { ...map, tracks: [] }, dots: painting.dots, extra: plate.nodes });
  } catch { /* it stays calm */ }
}
const keepSea = (map) => { if (map !== sea) seaAt = Date.now(); sea = map; };
function back() { if (history.state?.view === 'pick') history.back(); else open('front'); }
addEventListener('popstate', () => {
  const next = viewNow();
  if (next !== view || chose) open(next, true);
  chose = false;
});
function choose(id) {
  place = id;
  store.set('noi', id);
  scrollTo({ top: 0, behavior: 'instant' });
  answer = null;
  // back to the front that is already there, over the details if they were open, so that no old answer lies behind it
  if (history.state?.view === 'pick') { chose = true; history.go(history.state.over === 'details' ? -2 : -1); } else open('front', true);
}

// ---- the answer
async function load(focus = false) {
  const mine = ++ticket;
  answer = null;
  root.dataset.state = 'wait';
  $example.hidden = scenario === 'live';
  painting.clear();
  const front = view === 'front';
  const type = front && letters();
  if (front) putFront(null); // one calm screen until words and picture can both take their places
  else {
    const hero = h('div', { class: 'slot hero', 'data-slot': 'hero' });
    const paper = block(blankLeaf(W.wait));
    put({ nodes: [h('section', { class: 'first first-wait' }, h('div', { class: 'hang' }, tools(), paper), hero)], hero, paper });
  }
  const early = seaOf(sea?.run);
  early.catch(() => {});
  let a;
  try { a = await ask(); } catch { a = noAnswer(); }
  if (front && mine === ticket) await Promise.all([type, atMost(PICTURE_WAIT, Promise.all([loadCoast(), hasAnswer(a) && early]))]);
  if (mine !== ticket) return;
  showAnswer(a);
  if (focus) takeFocus();
  if (hasAnswer(a)) await findSea(a, mine, early);
}
const PICTURE_WAIT = 1500; // ms: the words do not wait longer than this for a slow picture; it then comes in behind them
const atMost = (ms, promise) => Promise.race([Promise.resolve(promise).catch(() => {}), new Promise((done) => setTimeout(done, ms))]);
const letters = () => atMost(3000, Promise.all(['400 40px "So Lich"', '700 24px "Alegreya Sans"', '500 24px "Alegreya Sans"'].map((f) => document.fonts.load(f, 'ệ'))));
const hasAnswer = (a) => a.state !== 'stale' && a.state !== 'down';
async function ask() {
  if (!place) {
    const c = await getJson(`data/${scenario}/country.json`);
    if (!c?.state || !c.front?.big) throw new Error('shape');
    return c;
  }
  const a = await getJson(`data/${scenario}/${encodeURIComponent(place)}.json`);
  if (!a?.state || !a.text?.headline || !a.front?.big || a.province?.id !== place) throw new Error('shape');
  return a;
}
async function findSea(a, mine, asked_ = seaOf(a.run)) {
  try {
    let map = await asked_;
    if (map.run !== a.run) map = await seaOf(a.run); // a new run came in between
    if (mine === ticket) await showSea(map);
  } catch { if (mine === ticket) noSea(a, mine); }
}
function noSea(a, mine) { // the front keeps its words over a sea without weather, and tries again by itself
  if (view === 'details') { screen.map.fail(() => findSea(a, mine)); return; }
  painting.show({ kind: 'calm' }).catch(() => {}); // without the house: its place depends on the storm, and it must not move once shown
  clearTimeout(again);
  again = setTimeout(() => { if (mine === ticket) findSea(a, mine); }, 30e3);
}
let again = 0;
const noAnswer = () => ({
  state: 'down', example: scenario !== 'live', province: place && { id: place, name: placeById(place)[1] }, text: { headline: W.failed, official: W.official }, front: W.frontDown,
});

function putFront(a) {
  put(frontScreen(a, { clock, details: toDetails, choose: () => pick(true), change: place && (() => pick(true)) }));
  wordsBox.disconnect();
  wordsBox.observe(screen.words);
  measure();
}
// The painting keeps home and storm clear of the words, however tall they are.
function measure() {
  if (view !== 'front' || !screen?.words) return;
  fit(screen);
  // from the foot line up to their first line as the page opens; at the largest letters they run on below it
  const tall = `${Math.max(0, Math.round(innerHeight - document.querySelector('.unofficial').offsetHeight - screen.words.getBoundingClientRect().top - scrollY))}px`;
  if (root.style.getPropertyValue('--words') === tall) return;
  root.style.setProperty('--words', tall);
  if (painting.ready) painting.look();
}
const wordsBox = new ResizeObserver(measure);
addEventListener('resize', measure);

function showAnswer(a, at = Date.now()) {
  answer = a;
  answeredAt = at;
  drawnOn = vn(Date.now()).iso;
  root.dataset.state = a.state;
  $example.hidden = !a.example;
  if (view === 'front') putFront(a); else put(answerScreen(a, { tools: tools(), retry: () => load() }));
  if (!hasAnswer(a)) painting.show({ kind: 'lines', home: home() }).catch(() => {});
  if (screen.days) {
    for (const { button: b, iso } of screen.days.buttons) b.addEventListener('click', () => turnTo(iso));
    belowDays.disconnect();
    belowDays.observe(screen.days.rail);
  }
}
const home = () => { if (!place) return null; const [, name, lat, lon] = placeById(place); return { name, lat, lon }; };

async function showSea(map, when = null) {
  if (!map.times?.length) throw new Error('empty');
  keepSea(map);
  if (view === 'front') { await frontSea(map); return; }
  const here = map.places.find((p) => p.id === place) ?? home();
  const likely = when ?? answer.time?.likely;
  const at = likely ? map.times.findIndex((t) => Date.parse(t) >= Date.parse(likely)) : 0;
  plate?.drop();
  plate = plates({ clock, move: (by) => painting.goTo(painting.step + by) });
  plate.set(map, Math.max(0, at), [0, 0]); // its words first: the painting keeps clear of the plate
  if (await painting.show({ kind: 'wind', map, step: Math.max(0, at), home: { ...home(), lat: here.lat, lon: here.lon }, extra: plate.nodes })) {
    opened = when ? -1 : painting.step;
    shown(painting.step);
    screen.days.ready();
    painting.nameThings();
  }
}
async function frontSea(map) {
  const a = answer;
  const when = moment();
  const step = (p) => {
    const i = stepFor(a)(p);
    when.set(map.times[i], !!p.storm(i));
    return i;
  };
  const here = place && map.places.find((p) => p.id === place);
  await painting.show({ kind: 'wind', map, step, home: here ? { ...home(), lat: here.lat, lon: here.lon } : home(), extra: [when.el] });
}
function shown(step) { // everything on the page that follows the time shown on the painting
  const { lat, lon } = painting.home;
  const wind = painting.windAt(lat, lon);
  plate.set(sea, step, wind);
  screen.map.say(sea, step, wind, painting.centres(step).length);
  screen.days.mark(vn(sea.times[step]).iso);
  screen.lift.wind(...wind);
}
function turnTo(iso) { // the moment of a day that says most: when the wind is likely to come, else the afternoon
  if (!painting.ready || painting.kind !== 'wind') return;
  const steps = sea.times.map((t, i) => ({ i, v: vn(t) })).filter((s) => s.v.iso === iso);
  if (!steps.length) return;
  const likely = answer.time && steps.find((s) => Date.parse(sea.times[s.i]) === Date.parse(answer.time.likely));
  const today = iso === answer.days[0].date;
  painting.goTo((likely || (today ? steps[0] : steps.find((s) => s.v.part === 'chiều')) || steps[0]).i);
  if (!wide.matches) screen.map.el.scrollIntoView({ block: 'start', behavior: clock.calm ? 'instant' : 'smooth' });
}
// On a wide screen the day leaves lie over the lower edge of the painting: keep names and storm clear of them.
const belowDays = new ResizeObserver(([e]) => {
  const over = getComputedStyle(e.target).position === 'fixed' ? innerHeight - e.target.getBoundingClientRect().top : 0;
  root.style.setProperty('--over', `${Math.round(over)}px`);
  if (painting.ready) painting.look();
});

// A page left open asks again, and never keeps an answer that has grown old.
async function freshen() {
  if (!answer || picking() || document.hidden) return;
  const newDay = drawnOn !== vn(Date.now()).iso;
  const lost = view === 'front' && answer.state === 'down'; // nothing to read yet: ask every minute
  if (!newDay && !lost && Date.now() - answeredAt < ASK_AGAIN) return;
  const mine = ticket;
  const old = answer;
  try {
    const a = await ask();
    if (mine !== ticket) return;
    answeredAt = Date.now();
    if (newDay || a.run !== old.run || a.state !== old.state || a.text?.headline !== old.text?.headline || a.front.below !== old.front?.below || a.days?.[0]?.date !== old.days?.[0]?.date) {
      const map = hasAnswer(a) ? await seaOf(a.run).catch(() => null) : null;
      if (mine === ticket) await swap(a, map?.run === a.run ? map : null, a.run !== old.run);
    }
  } catch {
    if (mine !== ticket) return;
    // no new answer: an old run or yesterday's "today" must not stay
    if (old.state === 'stale') { if (newDay) await swap(old, null, false); }
    else if (hasAnswer(old) && (newDay || Date.now() - Date.parse(old.run) > STALE_AFTER)) await swap(noAnswer(), null, false);
    else if (newDay) drawnOn = vn(Date.now()).iso;
  }
}
// A new answer takes the place of the old one while somebody may be reading: no blank leaf, the same place on the
// page, what was open stays open, the painting stays at the moment that was chosen.
async function swap(a, map, isNew) {
  const mine = ++ticket;
  const at = document.activeElement;
  const hook = at?.dataset.test ?? (at?.matches('summary') ? 'summary' : null);
  const open = document.querySelector('.how')?.open;
  const looked = painting.ready && painting.kind === 'wind' && sea && painting.step !== opened ? sea.times[painting.step] : null;
  const y = scrollY;
  if (hasAnswer(a) && map === null) painting.clear();
  showAnswer(a);
  if (open) document.querySelector('.how').open = true;
  scrollTo({ top: y, behavior: 'instant' });
  if (isNew && hasAnswer(a) && view === 'details') tell(W.fresh);
  if (hasAnswer(a)) {
    if (map) await showSea(map, looked && Date.parse(looked) >= Date.parse(map.times[0]) ? looked : null).catch(() => mine === ticket && noSea(a, mine));
    else await findSea(a, mine);
  }
  if (!hook) return;
  await new Promise((done) => setTimeout(done, 150)); // until the painting hangs in the frame that is seen
  if (mine === ticket && document.activeElement === document.body) (hook === 'summary' ? document.querySelector('.how summary') : document.querySelector(`[data-test="${hook}"]`))?.focus({ preventScroll: true });
}
const $news = document.querySelector('.news');
let quiet = 0;
function tell(words) { // one line inside the bar that is always there; it goes by itself
  $news.textContent = words;
  clearTimeout(quiet);
  quiet = setTimeout(() => { $news.textContent = ''; }, 20e3);
}
setInterval(freshen, 60e3);
document.addEventListener('visibilitychange', freshen);

// How much of the window the two fixed lines take; both grow with the text size.
const linesOf = () => {
  root.style.setProperty('--label', `${$example.offsetHeight}px`);
  root.style.setProperty('--bar', `${document.querySelector('.unofficial').offsetHeight}px`);
  measure();
};
const lines = new ResizeObserver(linesOf);
lines.observe($example);
lines.observe(document.querySelector('.unofficial'));

window.baoMap = { probe: (lat, lon) => painting.probe(lat, lon), heads: () => painting.heads(), dots: () => painting.dotsNow().map(([x, y]) => ({ x, y })) }; // what the painting really draws, for the tests
document.fonts.ready.then(() => { measure(); if (painting.ready) painting.look(); });
// Every load opens on the front. If it was the details or the picker that was loaded again, the front's own place in the
// history is one or two steps back: go there too, so that Back never seems to do nothing.
const left = history.state;
root.dataset.view = 'front';
$example.hidden = scenario === 'live';
linesOf(); // before the first picture, so that nothing on it shifts
open('front');
if (left?.view === 'details' || left?.view === 'pick') history.go(left.over === 'details' ? -2 : -1);
