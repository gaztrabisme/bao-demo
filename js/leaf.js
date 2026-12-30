// The calendar leaf: the answer. Its date is the day that matters, not always today.
import { h } from './dom.js';
import { W, URL_OFFICIAL, vn, vnDay, gap, nearness, cap, keep, bind } from './words.js';
import { lunarWords, solarTerm } from './calendar.js';
import { ring, cross } from './pen.js';
import { stub, moon } from './paper.js';

const WHEN = /(rạng sáng|sáng|trưa|chiều|tối) (?:thứ \p{L}+|Chủ nhật) \d+\/\d+/gu;
// Moments in bold, each kept together with its day.
export function withTimes(text) {
  const out = [];
  let from = 0;
  for (const m of text.matchAll(WHEN)) {
    out.push(text.slice(from, m.index), h('b', {}, bind(m[0])));
    from = m.index + m[0].length;
  }
  return [...out, text.slice(from)];
}
export const officialButton = () => h('a', { class: 'button', href: URL_OFFICIAL, rel: 'noopener noreferrer' }, W.open);

const numeral = (v, mark, struck) => h('p', { class: `date ${v.ink}`, test: 'date', 'data-date': v.iso }, h('span', {}, String(v.d), struck), mark);
const daySide = (v, today, { first = false } = {}, ...more) => h('div', { class: 'side' },
  h('p', { class: 'near' }, first ? `${W.earliest} ${nearness(gap(today, v.iso)).toLowerCase()}` : nearness(gap(today, v.iso))),
  h('p', { class: `week ${v.ink}` }, cap(v.week)), more);
// The reader's own place is laid in gold wherever it is named large, as on the painting.
const withPlace = (text, name) => { const n = keep(name, name); return text.split(n).flatMap((t, i) => (i ? [h('mark', { class: 'mine' }, n), t] : [t])); };

function almanac(v) { // the small print of a Vietnamese calendar
  const l = lunarWords(v.d, v.m, v.y);
  const t = solarTerm(v.d, v.m, v.y);
  return h('p', { class: 'almanac' }, 'Âm lịch', moon(l.n), h('b', {}, `${l.day} ${l.month}`), ` năm ${l.year}. ${t.first ? 'Vào tiết' : 'Tiết'} ${t.name}.`);
}

export function answerLeaf(a, retry) {
  const { text: x, state } = a;
  const today = a.days?.[0]?.date ?? vn(Date.now()).iso; // the server's day where there is one: a clock in a phone can be wrong
  const say = (key, tag = 'p') => x[key] && h(tag, { class: key, test: key }, withTimes(x[key]));
  const sentences = keep(x.headline, a.province.name).split(/(?<=\.) /);
  const body = [h('h1', { class: 'headline', test: 'headline' }, sentences.length > 1 ? sentences.map((t) => h('span', {}, `${t} `)) : withPlace(sentences[0], a.province.name))];
  const alsoWhere = [x.also && h('p', { class: 'where' }, withTimes(x.also)), x.where && h('p', { class: 'where' }, x.where)];
  let day = null;

  if (a.time) {
    day = vn(a.time.earliest);
    const mark = ring(state === 'possible' ? 'loose' : 'firm');
    // the ring is on the earliest day; where the wind more likely comes on a later one, the leaf says so
    const first = day.iso !== vn(a.time.likely).iso;
    body.push(h('div', { class: 'day-row' }, numeral(day, mark), daySide(day, today, { first }), x.level && h('p', { class: 'level', test: 'level' }, keep(x.level, x.level.slice(4)))),
      say('when'), alsoWhere, say('effect'));
  } else if (state === 'early') {
    // no day marked: the storm comes only after them, at the end of the five days, and the headline counts so too
    day = a.outlook.some((d) => d.early) ? vnDay(a.outlook.find((d) => d.early).date) : vn(Date.parse(`${a.outlook.at(-1).date}T05:00:00Z`) + 864e5);
    body.push(h('div', { class: 'day-row' }, numeral(day, ring('loose')), daySide(day, today, {}, h('p', {}, `tháng ${day.m} năm ${day.y}`))),
      say('sure'), alsoWhere);
  } else if (state === 'stale') {
    day = vn(a.run);
    const t = vnDay(today);
    body.push(h('div', { class: 'day-row old' }, numeral(day, null, cross()), h('div', { class: 'side' },
      h('p', { test: 'updated' }, bind(`Số liệu chỉ có đến ${a.updated}.`)), h('p', {}, bind(`Hôm nay là ${t.week}, ngày ${t.d}/${t.m}.`)))),
    h('p', { class: 'official' }, x.official), officialButton(), a.nextUpdate && h('p', { class: 'soon', test: 'updated' }, bind(`Có thể có số liệu mới từ ${a.nextUpdate}.`)));
  } else if (state === 'down') {
    body.push(h('p', { class: 'official' }, x.official), officialButton(), h('button', { type: 'button', class: 'button plain', onclick: retry }, W.retry));
  } else {
    day = vnDay(today);
    body.push(h('div', { class: 'day-row whole-row' }, numeral(day), daySide(day, today, {}, h('p', {}, `tháng ${day.m} năm ${day.y}`))), almanac(day),
      alsoWhere, x.note && h('p', { class: 'note' }, x.note));
  }
  return h('article', { class: `leaf leaf-${state}`, test: 'answer', 'data-state': state, tabindex: '-1' }, stub(), body);
}

export const blankLeaf = (words) => h('article', { class: 'leaf leaf-wait', 'aria-busy': 'true' }, stub(), h('p', { class: 'waiting', role: 'status' }, words));

export const block = (leaf) => h('div', { class: 'block' },
  h('div', { class: 'under', 'aria-hidden': 'true' }), h('div', { class: 'under', 'aria-hidden': 'true' }), leaf);
