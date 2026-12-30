// Chapter 3: what the calculation starts from, when it reached us, and how little of what satellites see is in it.
import { h, engine } from './data.js';
import { fmt } from './fmt.js';
import { s } from './worn.js';
import { kind } from './kind.js';
import { NOT_INPUT } from './not-input.js';
import { dice } from '../../js/sea/geo.js';
import { drawn } from './drawn.js';

const HOUR = 3600e3;
const still = Boolean(window.still); // the public copy: no run has reached it, so it shows the daily timetable, without a date
const nb = (t) => t.replaceAll('_', '\u00a0');

// Hours after the nominal start: Set I, and the publisher's dissemination page, usually within 15 minutes.
const steps = (run, now) => [
  { at: 0, name: 'Giờ gốc của lượt tính', says: 'trạng thái khí quyển tại mốc này', up: true },
  { at: 5 + 40 / 60, name: 'ECMWF giao bản phân tích', says: 'theo lịch thường ngày', up: false },
  { at: 6 + 50 / 60, name: 'Google công bố 64 lượt chạy', says: 'theo lịch, sớm muộn 15 phút', up: true },
  { at: (now - Date.parse(run.init)) / HOUR, name: 'Bây giờ', says: 'lúc bạn mở trang', up: true, real: true },
].filter((e) => !still || !e.real);
const clock = (run, hours) => { const t = Date.parse(run.init) + hours * HOUR; return still ? fmt.time(t) : `${fmt.time(t)}, ${fmt.date(t)}`; };

function along(run, now, w) { // the wide drawing: time runs to the right
  const list = steps(run, now);
  const end = Math.max(...list.map((e) => e.at)) + 1.2;
  const last = 190;
  const X = (t) => 2 + ((t + 3) / (end + 3)) * (w - last);
  const y = 170;
  const roll = dice(17);
  const seen = Array.from({ length: 800 }, () => { const x = X(-3 + 8 * roll()); const a = y - 8 - 44 * roll() ** 1.4; return `M${x.toFixed(1)} ${a.toFixed(1)}v${-(2 + 5 * roll()).toFixed(1)}`; }).join('');
  const ticks = [];
  for (let t = -3; t <= end; t++) ticks.push(`M${X(t).toFixed(1)} ${y}v${(t + 24) % 6 === 0 ? 11 : 5}`);
  return s('svg', { viewBox: `0 0 ${w} 300`, width: w, height: 300, role: 'img', 'aria-label': `Trục thời gian của lượt tính: ${list.map((e) => `${clock(run, e.at)} ${e.name}`).join('; ')}.` },
    s('path', { class: 'grain', d: seen }), s('path', { class: 'hair', d: `M0 ${y}H${w}${ticks.join('')}` }),
    s('text', { class: 'soft', x: X(-3), y: y + 34 }, '8 giờ gom quan trắc'), s('text', { class: 'soft', x: X(-3), y: y + 53 }, `từ ${clock(run, -3)} (suy ra)`),
    list.map((e) => { const x = X(e.at); const top = e.up ? 18 : y + 64;
      const back = x > 200 && list.some((o) => o !== e && o.up === e.up && X(o.at) > x && X(o.at) < x + 190); // the next one stands close: this one's words go to the other side of its line
      const put = { x: x + (back ? -9 : 9), ...(back ? { 'text-anchor': 'end' } : {}) };
      return s('g', { class: e.real ? 'real' : '' }, s('path', { class: 'stem', d: e.up ? `M${x} ${y}V12` : `M${x} ${y}V${y + 112}` }), s('circle', { cx: x, cy: y, r: e.real ? 6 : 4 }),
        s('text', { class: 'when', ...put, y: top + 6 }, clock(run, e.at)), s('text', { ...put, y: top + 27 }, e.name), s('text', { class: 'soft', ...put, y: top + 46 }, e.says)); }));
}
function down(run, now, w) { // on a phone it runs down the page
  const list = steps(run, now);
  const per = 23;
  const Y = (t) => 16 + (t + 3) * per;
  const x = 14;
  let free = Y(-3) + 66;
  const rows = list.map((e) => { const y = Y(e.at); const at = Math.max(y, free); free = at + 68; return { ...e, y, put: at }; });
  const tall = Math.max(free, Y(list.at(-1).at)) + 4;
  const roll = dice(17);
  const seen = Array.from({ length: 460 }, () => `M${(x + 4 + 26 * roll() ** 1.4).toFixed(1)} ${Y(-3 + 8 * roll()).toFixed(1)}h${(2 + 4 * roll()).toFixed(1)}`).join('');
  return s('svg', { viewBox: `0 0 ${w} ${tall}`, width: w, height: tall, role: 'img', 'aria-label': `Trục thời gian của lượt tính: ${list.map((e) => `${clock(run, e.at)} ${e.name}`).join('; ')}.` },
    s('path', { class: 'grain', d: seen }), s('path', { class: 'hair', d: `M${x} 4V${tall}` }),
    s('text', { class: 'soft', x: x + 46, y: Y(-3) + 5 }, '8 giờ gom quan trắc,'), s('text', { class: 'soft', x: x + 46, y: Y(-3) + 24 }, `từ ${clock(run, -3)} (suy ra)`),
    rows.map((e) => s('g', { class: e.real ? 'real' : '' }, s('path', { class: 'stem', d: `M${x} ${e.y}h26L${x + 40} ${e.put}` }), s('circle', { cx: x, cy: e.y, r: e.real ? 6 : 4 }),
      s('text', { class: 'when', x: x + 46, y: e.put + 6 }, clock(run, e.at)), s('text', { x: x + 46, y: e.put + 26 }, e.name), s('text', { class: 'soft', x: x + 46, y: e.put + 45 }, e.says))));
}

// A thousand winds told by satellites, laid out like a sea with a current; five to seven of them are used.
function thousand() {
  const roll = dice(41);
  const dim = [];
  const lit = [];
  const used = new Set([118, 266, 431, 557, 702, 829, 941]);
  for (let i = 0; i < 1000; i++) {
    const x = (i % 50) * 12 + 6 + (roll() - 0.5) * 5;
    const y = Math.floor(i / 50) * 9 + 6 + (roll() - 0.5) * 3;
    const a = 0.5 * Math.sin(x / 130) + 0.35 * Math.cos(y / 50) + (roll() - 0.5) * 0.3;
    const l = used.has(i) ? 6.5 : 3.6;
    (used.has(i) ? lit : dim).push(`M${(x - l * Math.cos(a)).toFixed(1)} ${(y - l * Math.sin(a)).toFixed(1)}l${(2 * l * Math.cos(a)).toFixed(1)} ${(2 * l * Math.sin(a)).toFixed(1)}`);
  }
  return s('svg', { viewBox: '0 0 600 184', role: 'img', 'aria-label': 'Hình vẽ 1.000 nét gió, chỉ 7 nét sáng.' }, s('path', { class: 'grain', d: dim.join('') }), s('path', { class: 'bright', d: lit.join('') }));
}

export function mountStart(el, ctx) {
  const line = h('div', { class: 'timeline' });
  const note = h('figcaption', { class: 'small' }, kind('drawing'), ' ', h('span', {},
    still && 'Giờ Việt Nam. Chấm nhỏ theo lịch của ECMWF và Google.',
  ));
  el.append(
    h('div', { class: 'split wide-left' },
      h('div', { class: 'read' },
        h('p', {}, 'Muốn tính thời tiết ngày mai thì phải biết thời tiết lúc này, ở mọi nơi và mọi độ cao. Không trạm nào, vệ tinh nào thấy hết được. ECMWF, trung tâm dự báo của châu Âu, gom quan trắc trong 8 giờ rồi dựng thành một bức tranh khí quyển trọn vẹn, gọi là ', h('b', {}, 'bản phân tích'), ' (analysis).'),
        h('p', {}, `WeatherNext\u00a02 không đọc quan trắc. Nó chỉ nhận hai bức tranh như thế, cách nhau 6\u00a0giờ, rồi tính tiếp. ${ctx.example ? 'Ở lượt tính thật, cả' : 'Cả'} 64 lượt chạy đều bắt đầu từ cùng hai bức tranh ấy.`)),
      h('p', { class: 'slip not-input', test: 'not-input' }, NOT_INPUT)),
    h('figure', { class: 'figure clocked' }, h('h3', {}, still ? 'Theo lịch thường ngày' : 'Từ lúc quan trắc đến lúc bạn đọc'), line, note,
      h('p', { class: 'small read' }, 'Riêng phần tính bằng AI rất ngắn: một lượt chạy 15 ngày mất chưa đến một phút trên một con chip TPU v5p của Google. Phần lớn thời gian là chờ quan trắc, dựng bản phân tích và chuyển số liệu (suy ra từ các mốc giờ này).')),
    h('div', { class: 'split wide-right' },
      h('div', { class: 'read' }, h('h3', {}, 'Vệ tinh góp vào bao nhiêu'),
        h('p', {}, 'Từ ảnh vệ tinh, máy theo dõi mây và hơi nước trôi đi để suy ra gió (atmospheric motion vectors). ECMWF nhận rất nhiều số liệu gió như thế nhưng chỉ dùng chưa tới 1%.'),
        h('p', {}, nb('Riêng loại số liệu gió này, vùng biển của ta còn là chỗ trống. Tính đến mùa hè 2026, gió suy từ mây tầng thấp và tầng giữa trên ảnh hồng ngoại, trong dải từ 25°_Nam đến 25°_Bắc, chưa được dùng, kể cả của Himawari-9. ECMWF định dùng phần tầng thấp từ tháng 1/2027.')),
        h('p', {}, 'Với số đo bức xạ hồng ngoại, ECMWF chỉ dùng những chỗ trời quang. Vì vậy, dưới lớp mây dày của một cơn bão, loại số đo này giúp được ít (suy ra). Câu này chỉ nói về bức xạ hồng ngoại, không phải về mọi số liệu vệ tinh.')),
      h('figure', { class: 'figure' }, thousand(),
        h('figcaption', { class: 'small' }, kind('drawing'), ' ', h('span', {}, 'Mỗi nét là một phần nghìn số liệu gió ECMWF nhận về. Nét sáng là phần được dùng: 5 đến 7 trên 1.000, vì hai báo cáo của chính ECMWF cho hai số khác nhau (cùng lượt 13/2/2026).')))));

  let run = null;
  const opened = Date.now();
  const { lend } = ctx; // the living map has room for the wide drawing below 860 too, a little smaller
  drawn(line, (w) => run && (w < (lend ? 520 : 860) ? down : along)(run, opened, lend && w >= 520 ? Math.max(860, w) : w));
  function ask() {
    if (still) { run = { init: '2026-10-14T00:00:00Z' }; line.redraw(); return; } // the run of 07:00 of any day
    line.replaceChildren(h('p', { class: 'waiting' }, 'Đang mở sổ máy…'));
    engine().then((e) => {
      [run] = e.runs; // always the newest real run, also beside an example
      if (!run) { line.replaceChildren(h('p', {}, 'Chưa có lượt tính nào về tới máy này.')); return; }
      line.redraw();
      if (ctx.example) note.append(' Đây là lượt chạy thật mới nhất, không phải ví dụ.');
    }).catch(() => line.replaceChildren(h('p', {}, 'Chưa lấy được các mốc giờ của lượt tính.'), h('button', { type: 'button', class: 'key', onclick: ask }, 'Thử lại')));
  }
  ask();
  return { setProvince() {} };
}
