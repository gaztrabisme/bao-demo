// The answer screen, top to bottom: the leaf, how sure, day by day, the whole sea, telling the family, how it works.
import { h } from './dom.js';
import { W, URL_OFFICIAL, vn, vnDay, phrase, gap, nearness, cap, tenths, bind, windFrom, howText } from './words.js';
import { ring, tally } from './pen.js';
import { answerLeaf, block, officialButton, withTimes } from './leaf.js';
import { tear, stub } from './paper.js';

const answered = (a) => a.state !== 'stale' && a.state !== 'down';

export function answerScreen(a, { tools, retry }) {
  const live = answered(a);
  const hero = h('div', { class: 'slot hero', 'data-slot': 'hero' });
  const paper = block(answerLeaf(a, retry));
  // the leaf and its buttons come before the painting for a keyboard and a reading voice, as they do for the eye
  const first = h('section', { class: `first first-${a.state}` }, h('div', { class: 'hang' }, tools, paper), hero);
  if (!live) return { nodes: [first, h('section', { class: 'slip last-part' }, stub(), how(a))], hero, paper };
  const days = daysPart(a);
  const map = mapPart(a);
  map.el.append(days.rail);
  return { nodes: [first, surePart(a), days.el, map.el, sharePart(a)], hero, paper, days, map };
}

function surePart(a) {
  const x = a.text;
  const windy = a.state === 'windy';
  const counted = windy ? a.windy?.tenths : ['likely', 'possible'].includes(a.state) ? a.tenths : null; // ten strokes, or none where nothing is counted
  const acting = ['likely', 'possible'].includes(a.state);
  return h('section', { class: 'slip sure-part' }, stub(),
    x.after && h('p', { class: 'after', test: 'after' }, withTimes(x.after)),
    h('h2', {}, W.sure),
    a.state === 'early'
      ? h('p', {}, 'Trong 3 ngày tới, hầu như chưa thấy gió mạnh do bão. Sau đó có thể có, nhưng còn xa nên số liệu chưa chắc.')
      : h('p', { class: 'sure', test: 'sure' }, x.sure),
    counted !== null && counted !== undefined && h('div', { class: 'ten' }, tally(10, counted, 'large'), h('p', { class: 'small' }, windy ? W.tallyWind : W.tally)),
    a.change && h('p', { class: 'small' }, a.change.text),
    h('p', { class: 'official' }, acting ? x.official : h('a', { class: 'textlink', href: URL_OFFICIAL, rel: 'noopener noreferrer' }, x.official)),
    acting && officialButton());
}

// ---- day by day: one leaf with a row for each day. Each day is also a button that turns the painting to it.
// On a wide wall the same five days hang as small leaves on a cord along the painting.
function daysPart(a) {
  const windy = a.state === 'windy';
  const mattered = a.time ? vn(a.time.earliest).iso : null;
  const today = a.days[0].date;
  const buttons = [];
  const markOf = (d) => (d.date === mattered ? ring(a.state === 'possible' ? 'loose' : 'firm') : d.early && !mattered ? ring('loose') : null);
  const turner = (d, cls, ...kids) => {
    const v = vnDay(d.date);
    const button = h('button', { type: 'button', class: cls, disabled: true, 'aria-label': `${W.seeWind} ${nearness(gap(today, d.date)).toLowerCase()}, ${v.week} ${v.d}/${v.m}` },
      h('span', { class: `num ${v.ink}` }, h('span', {}, String(v.d)), markOf(d)),
      h('span', { class: 'day-name' }, h('b', {}, nearness(gap(today, d.date))), h('span', {}, cap(v.week))), kids);
    buttons.push({ button, iso: d.date });
    return button;
  };
  const row = (d, body) => h('li', { class: `day${'early' in d ? ' later' : ''}` },
    turner(d, 'day-top', h('span', { class: 'see', 'aria-hidden': 'true' }, W.seeWind)), h('div', { class: 'day-body' }, body));
  const counted = a.days.some((d) => d.parts.some((p) => shareOf(p, windy) > 0));
  // Days 4 and 5 speak of storms only. Where the wind may still blow by then, that is said first, or
  // "nothing seen" would read as the end of it.
  const lasts = a.time && vn(a.time.end).iso >= a.outlook[0].date;
  const between = lasts ? withTimes((windy ? W.lasting : W.lastingStorm)(phrase(a.time.end))) : W.farDays;
  const el = h('section', { class: 'slip days-part', test: 'days' }, stub(), h('h2', {}, W.days),
    counted && h('p', { class: 'small key' }, windy ? 'Số lần có gió mạnh (không phải do bão) trong 10 lần thử.' : 'Số lần có gió mạnh do bão trong 10 lần thử.'),
    h('ol', { class: 'days' }, a.days.map((d) => row(d, partsOf(d, windy))),
      h('li', { class: 'between' }, h('p', {}, between)),
      a.outlook.map((d) => row(d, h('p', {}, farOf(d))))));
  const rail = h('div', { class: 'rail', role: 'group', 'aria-label': W.days },
    [...a.days, ...a.outlook].map((d) => turner(d, 'hung', h('span', { class: 'short' }, 'early' in d ? farOf(d) : shortOf(d, windy)))));
  return {
    el, rail, buttons,
    ready() { for (const b of buttons) b.button.disabled = false; },
    mark(iso) { for (const b of buttons) b.button.setAttribute('aria-current', String(b.iso === iso)); },
  };
}
// Days 4 and 5: the same full sentence in the list and on the cord, so that a day with a possible storm never reads like one with nothing seen.
const farOf = (day) => (day.early ? [h('b', { class: 'lead' }, W.maybe), ` ${W.soon}`] : [h('b', {}, `${W.storm}: `), W.notYet]);
const shareOf = (p, windy) => (windy ? p.windShare : p.share);
const few = (share) => share > 0 && share < 0.05; // one or two or three of the 64: not yet one in ten
function shortOf(day, windy) { // the part of the day with most of the wind
  const top = day.parts.filter((p) => !p.past).sort((p, q) => shareOf(q, windy) - shareOf(p, windy))[0];
  if (!top || !shareOf(top, windy)) return windy ? W.calmWind : W.calmStorm;
  return [`${W.atMost} `, h('b', {}, few(shareOf(top, windy)) ? W.few : `${tenths(shareOf(top, windy))} trong 10`.replaceAll(' ', '\u00a0')), ` (${top.part.replaceAll(' ', '\u00a0')})`];
}
function partsOf(day, windy) {
  if (!day.parts.some((p) => shareOf(p, windy) > 0)) return h('p', {}, windy ? W.calmWind : W.calmStorm);
  return h('ul', { class: 'parts' }, day.parts.map((p) => {
    const share = shareOf(p, windy);
    const n = few(share) ? 0 : tenths(share);
    return h('li', { class: p.past && 'past' }, h('span', {}, p.part),
      p.past ? h('span', { class: 'count' }, W.past)
        : [tally(10, n), few(share) ? h('span', { class: 'count' }, W.few) : h('span', { class: `count${n ? ' some' : ''}` }, h('b', {}, String(n)), ' trong 10')]);
  }));
}

// ---- the whole sea
function mapPart(a) {
  const slot = h('div', { class: 'slot sea', 'data-slot': 'sea', test: 'map', role: 'group', 'aria-label': W.map });
  const said = h('div', { test: 'map-text', 'aria-live': 'polite' });
  const words = h('div', { class: 'map-words' }, h('p', { class: 'small' }, W.mean), said);
  return {
    el: h('section', { class: 'map-part' }, h('h2', {}, W.map), slot, words),
    slot,
    say(map, step, [u, v], centres) {
      const when = cap(phrase(map.times[step]));
      const wind = Math.hypot(u, v) < 0.5 ? `${when}, ở ${a.province.name} gần như lặng gió.` : `${when}, gió ở ${a.province.name} thổi từ hướng ${windFrom(u, v)}.`;
      said.replaceChildren(h('p', {}, `${wind} Nét dài và sáng là gió mạnh, nét ngắn và mờ là gió nhẹ.`),
        ...(map.tracks.length ? [h('p', {}, `${W.paths} ${!centres ? W.noChips : centres < 32 ? W.someChips(centres) : W.chips}`), h('p', {}, W.outside)] : []));
    },
    fail(again) {
      words.hidden = true;
      const note = h('div', { class: 'nomap' }, h('p', {}, W.noMap), h('button', { type: 'button', class: 'plate', onclick: () => { note.remove(); words.hidden = false; again(); } }, W.again));
      slot.append(note);
    },
  };
}

// The plates lying on the painting: the time shown, one step back or on, and the pause button.
export function plates({ move, clock }) {
  const leaf = h('span', { class: 'time-leaf', 'aria-hidden': 'true' });
  const time = h('span', { class: 'time-text' });
  const pause = h('button', { type: 'button', class: 'plate pause', test: 'pause', onclick: () => { clock.toggle(); label(); } });
  const label = () => {
    const words = clock.paused ? W.go : W.stop;
    pause.replaceChildren(h('span', {}, words)); // on a narrow phone only a sign, so the words are its label too
    pause.setAttribute('aria-label', words);
    pause.classList.toggle('paused', clock.paused);
    pause.hidden = clock.calm;
  };
  const drop = clock.onChange(label);
  label();
  const step = (name, words, by) => h('button', { type: 'button', class: `plate ${name}`, test: name, onclick: () => move(by) }, words);
  const prev = step('map-prev', W.before, -1);
  const next = step('map-next', W.after, 1);
  let shown = null;
  return {
    drop,
    nodes: [h('div', { class: 'bar' }, prev, h('p', { class: 'plate time', test: 'map-time' }, leaf, time), next), pause],
    set(map, step_, wind) {
      const v = vn(map.times[step_]);
      time.textContent = cap(phrase(map.times[step_]));
      if (shown && shown !== v.iso) tear(leaf, ...wind);
      if (shown !== v.iso) { leaf.className = `time-leaf ${v.ink}`; leaf.replaceChildren(String(v.d)); }
      shown = v.iso;
      prev.disabled = step_ === 0;
      next.disabled = step_ === map.times.length - 1;
    },
  };
}

// ---- where it comes from. The demo has no share button: a made-up storm must not travel.
const sharePart = (a) => h('section', { class: 'slip last-part' }, stub(),
  h('p', { class: 'small', test: 'updated' }, "Thông tin này là dựng sẵn, không phải thật."), how(a));
const how = (a) => h('details', { class: 'how', test: 'how' }, h('summary', {}, W.how), howText(a).map((t) => h('p', {}, t)));
