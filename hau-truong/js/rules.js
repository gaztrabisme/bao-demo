// Chapter 5: from 64 forecasts to one sentence. The server counts; this page only shows what it says.
import { h, ask as request, getJson, scenario } from './data.js';
import { fmt } from './fmt.js';
import { s } from './worn.js';
import { numbersOf } from './kind.js';
import { WHY_NOT, note } from './weathers.js';
import { dice } from '../../js/sea/geo.js';

const nb = '\u00a0';
const pct = (x) => `${fmt.number(x * 100)}%`;
// The five limits: name in the address, name in the reply, words, how the number is said.
const LIMITS = [
  ['gio', 'level6', 'Gió từ mức nào thì tính là mạnh', 5, 25, 0.1, (v) => fmt.unit(v, 1, 'm/s'), 'trang dùng 10,8 m/s, tức cấp 6'],
  ['xa', 'near_km', 'Tâm bão trong tầm nào thì gió tính là do bão', 100, 1000, 25, (v) => fmt.unit(v, 0, 'km'), 'trang dùng 500 km'],
  ['gan', 'pass_km', 'Tâm bão vào gần tới đâu thì tính là đi qua', 25, 400, 5, (v) => fmt.unit(v, 0, 'km'), 'trang dùng 120 km'],
  ['co', 'some', 'Bao nhiêu phần trăm số lượt thì nói “có thể”', 0.02, 0.5, 0.01, pct, 'trang dùng 10%'],
  ['nhieu', 'many', 'Bao nhiêu phần trăm số lượt thì nói “nhiều khả năng”', 0.1, 1, 0.01, pct, 'trang dùng 50%'],
];

// The 95% Wilson interval: how far the count may lie from what endless draws of the same model would give.
export function wilson(n, of) {
  const z = 1.96;
  const p = n / of;
  const mid = (p + (z * z) / (2 * of)) / (1 + (z * z) / of);
  const half = (z / (1 + (z * z) / of)) * Math.sqrt((p * (1 - p)) / of + (z * z) / (4 * of * of));
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}
const luck = (n, of) => {
  const [a, b] = wilson(n, of);
  if (n === 0) return `dưới khoảng ${pct(b)} trong mô hình này, không phải không thể`;
  if (n === of) return `trên khoảng ${pct(a)} trong mô hình này, không phải chắc chắn`;
  return `nằm trong khoảng ${pct(a)} đến ${pct(b)}`;
};

// Each question of the trace, in the order the server asks them. `n` is the larger of two counts, never both together.
const asks = (reply, name) => {
  const r = reply.rules;
  const wind = fmt.unit(r.level6, 1, 'm/s');
  const six = r.level6 === 10.8 ? `gió cấp${nb}6 (${wind}) trở lên` : `gió từ ${wind} trở lên`;
  const times = (n) => h('b', {}, `${n}${nb}lượt`);
  const month = fmt.parts(Date.now()).m;
  return {
    down: ['Có lượt tính nào dùng được không?', null, 'Có', 'Không có'],
    stale: ['Lượt tính đã cũ quá 30 giờ chưa?', null, 'Chưa', 'Quá rồi'],
    likely: ['Có đủ số lượt để nói “nhiều khả năng” không?', `Trong 3 ngày tới, đếm riêng hai thứ ở ${name} rồi lấy số lớn hơn, không gộp lại.`, null, null,
      h('ul', { class: 'two small' }, h('li', {}, `Có ${six} khi tâm bão ở trong vòng ${fmt.unit(r.near_km, 0, 'km')}: `, times(reply.n6)),
        h('li', {}, `Có tâm bão đi qua trong vòng ${fmt.unit(r.pass_km, 0, 'km')}: `, times(reply.nc)))],
    possible: ['Vậy có đủ để nói “có thể” không?', 'Vẫn số vừa đếm, nhưng ngưỡng thấp hơn.'],
    early: ['Ngày thứ 4 và thứ 5 thì sao?', 'Cùng cách đếm, cho hai ngày cuối.'],
    far: ['Có tâm bão nào ở chỗ khác không?', 'Đếm số lượt có tâm bão tồn tại ít nhất 24 giờ trong vùng tìm, dù không tới đây. Bão ở phía đông 115°Đ không nằm trong số này.'],
    windy: ['Không bão, nhưng gió có mạnh không?', `Đếm số lượt ${name} có ${six} trong 3 ngày tới.${month >= 10 || month <= 4 ? ' Mùa này thường là gió mùa đông bắc.' : ''}`],
    quiet: ['Không câu nào ở trên đúng.', 'Vậy thì chưa thấy bão hay gió mạnh. Câu này chỉ nói về gió, không nói về mưa.'],
  };
};

const N = 64;
// A count against what was needed, on a line of 64: the bar, the limit, and the interval of luck.
function measure(step) {
  const [a, b] = wilson(step.count, step.members);
  const X = (v) => (v / step.members) * 640;
  return s('svg', { class: 'measure', viewBox: '0 0 640 30', preserveAspectRatio: 'none', role: 'img', 'aria-label': `${step.count} trên ${step.members}, cần ít nhất ${step.need}.` },
    s('path', { class: 'rail', d: 'M0 15H640' }), step.count > 0 && s('path', { class: 'fill', d: `M0 15H${X(step.count)}` }),
    s('path', { class: 'range', d: `M${X(a * step.members)} 15H${X(b * step.members)}M${X(a * step.members)} 9v12M${X(b * step.members)} 9v12` }),
    s('path', { class: 'need', d: `M${X(step.need)} 0V30` }));
}

// 64 strokes of a pen, one for each forecast. The ones the server counted are in ink.
function strokes() {
  const roll = dice(2026);
  const marks = Array.from({ length: N }, (_, i) => {
    const x = (i % 16) * 36 + 20 + Math.floor((i % 16) / 4) * 14;
    const y = Math.floor(i / 16) * 46 + 6;
    const [a, b, c] = [roll() * 6 - 3, roll() * 6 - 3, roll() * 5 - 2.5];
    return s('path', { d: `M${(x + a).toFixed(1)} ${y}q${c.toFixed(1)} 17 ${(b - a).toFixed(1)} 34` });
  });
  const svg = s('svg', { class: 'strokes', viewBox: '0 0 640 184', role: 'img' }, marks);
  return { svg, light(list, of) { const on = new Set(list); marks.forEach((m, i) => { m.setAttribute('class', on.has(i) ? 'on' : ''); m.style.display = i < of ? '' : 'none'; }); svg.setAttribute('aria-label', list.length ? `${list.length} nét mực tím trong ${of} nét: lượt ${list.map((k) => k + 1).join(', ')}.` : `${of} nét, không có nét mực tím nào.`); } };
}

export function mountRules(el, ctx) {
  const body = h('div', { class: 'rules', test: 'rules' }, h('p', { class: 'waiting' }, 'Đang đếm…'));
  const toLimits = h('a', { href: '#thu-nguong', onclick: (e) => {
    const box = document.getElementById('thu-nguong');
    e.preventDefault();
    box?.scrollIntoView({ block: 'start', behavior: ctx.reducedMotion ? 'instant' : 'smooth' });
    box?.querySelector('input').focus({ preventScroll: true });
  } }, 'thử kéo');
  const asked = h('p', {}, 'Dưới đây là các câu hỏi, với số đếm của bản dự báo này. Mấy cái ngưỡng là do chúng tôi chọn. Bạn ', toLimits, ' xem câu trả lời đổi lúc nào; trang chính không đổi theo.');
  const centre = h('p', { class: 'small read aside' }, h('b', {}, '“Tâm bão”'), ' ở đây là chỗ áp suất thấp hơn xung quanh ít nhất 4 hPa và không quá 1004 hPa, kéo dài từ 24 giờ. Nó gồm cả áp thấp nhiệt đới, nên chưa chắc là bão theo cách gọi chính thức (từ cấp 8). Trang chỉ tìm trong vùng từ 8 đến 22 độ vĩ bắc, từ 103 đến 115 độ kinh đông.');
  const intro = h('div', { class: 'split wide-left' }, h('div', { class: 'read' },
    h('p', {}, 'Từ 64 lượt chạy đến một câu trả lời không có gì bí ẩn: chỉ là đếm, rồi hỏi lượt lượt vài câu. Câu nào đúng trước thì dừng ở đó.'), asked), centre);
  const { lend } = ctx; // the living map: it is told of every count (`counted`) and lays the parts out itself (`laid`)
  if (!lend) el.append(intro, body);
  let ticket = 0;
  // the limits the reader has moved; from an address only those that a slider here can show
  const valid = (list) => Object.fromEntries(LIMITS.flatMap(([id, , , min, max]) => { const v = Number(list?.[id]); return list?.[id] !== undefined && v >= min && v <= max ? [[id, String(v)]] : []; }));
  let mine = valid(lend?.limits?.());
  let place = ctx.province; // the place of every number that is shown
  const question = () => ({ province: place.id, scenario });
  const whole = (text) => text.replaceAll(place.name, place.name.replaceAll(' ', nb)); // a name is not broken over two lines

  async function first() {
    const now = ++ticket;
    const here = ctx.province;
    const tried = { ...mine };
    const late = () => { if (now !== ticket) return true; if (ctx.province.id !== here.id) { first(); return true; } return false; };
    const q = { province: here.id, scenario };
    try {
      const [r, own] = await Promise.all([getJson('luat', { ...q, ...tried }), Object.keys(tried).length ? getJson('luat', q) : null]);
      if (late()) return;
      place = here;
      asked.hidden = centre.hidden = r.members === null;
      if (r.members === null) { lend?.counted(null); body.replaceChildren(h('ol', { class: 'asks short' }, path(r)), h('p', { class: 'slip empty' }, WHY_NOT[r.state] ?? WHY_NOT.down)); return; }
      build(own ?? r).say(r);
      if (JSON.stringify(tried) !== JSON.stringify(mine)) first(); // a limit was moved while the server counted
    } catch {
      if (late()) return;
      lend?.counted(null);
      body.replaceChildren(h('p', {}, 'Chưa lấy được kết quả đếm.'), h('button', { type: 'button', class: 'key', onclick: first }, 'Thử lại'));
    }
  }

  function path(r) { // the questions down to the one that stops
    const words = asks(r, place.name);
    const rows = r.trace.map((step) => {
      const [q, how, no, yes, more] = words[step.id];
      const counted = step.count !== null && step.count !== undefined;
      const always = step.id === 'far' && step.pass && step.count < step.need; // the mean of the 64 shows a storm by itself
      return h('li', { class: step.pass ? 'stop' : '' }, h('div', { class: 'q' }, h('h3', {}, q), how && h('p', { class: 'small' }, how), more),
        h('div', { class: 'a' }, counted ? [h('p', { class: 'tally' }, h('b', {}, String(step.count)), ` trên ${step.members}, cần ít nhất ${step.need}`), measure(step), h('p', { class: 'small' }, step.pass ? (always ? 'Đủ, vì chính bản đồ trung bình cũng có một tâm bão.' : 'Đủ. Dừng ở đây.') : 'Không đủ, hỏi tiếp.')]
          : h('p', { class: 'tally' }, h('b', {}, step.id === 'quiet' ? 'Dừng ở đây.' : step.pass ? `${yes}. Dừng ở đây.` : no))));
    });
    const left = 8 - r.trace.length;
    return [...rows, ...(left > 0 ? [h('li', { class: 'rest-of-it small' }, `Còn ${left} câu nữa nhưng không cần hỏi.`)] : [])];
  }
  function build(r0) { // r0: a reply to our own limits
    const marks = strokes();
    const list = h('ol', { class: 'asks' });
    // The slip: the answer by the limits as they stand, right over the strokes it lights up. While these are the reader's
    // own, the page's answer goes under them, so that no number of ours stands over strokes that are not ours.
    const slip = h('div', { class: 'verdict in-force', 'aria-live': 'polite' });
    const ours = h('div', { class: 'verdict beside' });
    const counts = h('p', { class: 'small counts' });
    const legend = h('p', { class: 'small' });
    // The same answer once more over the sliders, and always in sight with them: the slip may be off the screen by then.
    const echo = h('p', { class: 'echo', 'aria-hidden': 'true' });
    const wrong = h('div', { class: 'small wrong', role: 'status' });
    const back = h('button', { type: 'button', class: 'key', onclick: () => { mine = {}; wrong.replaceChildren(); for (const x of sliders) x.set(r0.ours[x.rule]); ask(0); } }, 'Về luật của trang');
    const sliders = LIMITS.map(([id, rule, words, min, max, step, say, own]) => {
      const out = h('output', { for: `luat-${id}` });
      const input = h('input', { type: 'range', id: `luat-${id}`, min, max, step, oninput: () => moved(id) });
      const at = ((r0.ours[rule] - min) / (max - min)) * 100;
      const row = h('div', { class: 'limit' }, h('label', { for: `luat-${id}` }, words), out, h('div', { class: 'run', style: `--ours:${at}` }, input), h('span', { class: 'small own' }, own));
      const show = () => { const t = say(Number(input.value)); out.textContent = t; input.setAttribute('aria-valuetext', t); row.classList.toggle('changed', id in mine); };
      return { id, rule, row, input, show, set(v) { input.value = String(v); show(); } };
    });
    const get = (id) => sliders.find((x) => x.id === id);
    let timer = 0;
    function moved(id) {
      const x = get(id);
      const v = Number(x.input.value);
      if (Math.abs(v - r0.ours[x.rule]) < 1e-9) delete mine[id]; else mine[id] = String(v);
      // “nhiều khả năng” can never ask for less than “có thể”: one pushes the other along
      const [low, high] = [get('co'), get('nhieu')];
      if (Number(low.input.value) > Number(high.input.value)) {
        const other = id === 'co' ? high : low;
        other.input.value = x.input.value;
        mine[other.id] = other.input.value;
        other.show();
      }
      x.show();
      ask(140);
    }
    function ask(wait) {
      if (ctx.province.id !== place.id) return; // the numbers of another place are on their way, and take the limits along
      const now = ++ticket;
      clearTimeout(timer);
      body.classList.add('asking');
      timer = setTimeout(async () => {
        try {
          const r = await getJson('luat', { ...question(), ...mine });
          if (now !== ticket) return; // the limits have moved on
          wrong.replaceChildren();
          if (r.members === null || !mate(r)) { first(); return; } // the run is another one by now
          say(r);
        } catch (e) { if (now === ticket) wrong.replaceChildren(h('p', {}, e.said ?? 'Máy chủ chưa đếm lại được. Kết quả đang hiện vẫn là của ngưỡng trước.'), ...(e.said ? [] : [h('button', { type: 'button', class: 'key', onclick: () => ask(0) }, 'Thử lại')])); }
        if (now === ticket) body.classList.remove('asking');
      }, wait);
    }
    const runs = `lượt chạy${ctx.example ? ' giả định' : ''}`;
    // the number the answer rests on, and what it counts
    const share = (r) => {
      if (r.state === 'early') return [r.nLater, `${runs}, cho ngày thứ 4 và 5. Đếm riêng gió mạnh do bão và tâm bão đi qua, rồi lấy số lớn hơn.`];
      if (r.state === 'windy') return [r.nWindy, `${runs} có gió mạnh trong 3 ngày tới.`];
      return [r.n, `${runs} ${r.nc > r.n6 ? 'có tâm bão đi qua' : 'có gió mạnh do bão'}.`];
    };
    const mate = (r) => r.our.n === r0.our.n && r.our.headline === r0.our.headline; // still the run of r0
    function verdict(box, title, headline, [n, what], of, more) {
      box.replaceChildren(h('p', { class: 'small who' }, title), h('p', { class: 'result' }, whole(headline)),
        h('p', { class: more ? '' : 'small' }, h('b', {}, `${n} trên ${of}`), ` ${what}`), ...(more ? [h('p', { class: 'small' }, more)] : []));
    }
    const chance = (r) => {
      const [n] = share(r);
      const model = n === 0 || n === r.members ? 'Đó không phải là' : 'Đó là chuyện trong mô hình, không phải'; // `luck` has named the model already
      return `Chỉ tính ${r.members} lượt thì có phần may rủi. Nếu tính mãi, tỉ lệ này có lẽ ${luck(n, r.members)}. ${model} xác suất ${r.state === 'windy' ? 'có gió mạnh ở' : 'bão tới'} nhà bạn.`;
    };
    // The main page may say “cấp 8 trở lên” though next to no forecast has that wind here: then the level comes from the
    // pressure at the centre. It is asked for only where this can be, and holds for our own limits only.
    let deep = false;
    const needsWord = (r) => ['likely', 'possible'].includes(r.state) && r.n8 < r.ours.some * r.members;
    if (r0.sameAsOurs && needsWord(r0)) request('/api/answer', question()).then((a) => a.json()).then((a) => { deep = a.run === r0.run && a.level === '8+'; if (deep && shown) say(shown); }).catch(() => {});
    const EIGHT = `Mức “cấp${nb}8${nb}trở${nb}lên” trên trang chính lấy từ áp suất ở tâm bão: trong ít nhất một nửa số lượt tâm bão đi qua gần, áp suất xuống tới 995${nb}hPa hoặc thấp hơn.`;
    let shown = null;
    function say(r) {
      const trying = !r.sameAsOurs;
      const own = mate(r) ? share(r0) : [r.our.n, `${runs}, số lớn hơn trong hai cách đếm.`];
      list.replaceChildren(...path(r));
      lend?.counted(r, { ...mine });
      shown = r;
      verdict(slip, trying ? 'Luật bạn đang thử' : 'Luật của trang', trying ? r.headline : r.our.headline, share(r), r.members, chance(r));
      slip.classList.toggle('trying', trying);
      ours.hidden = !trying;
      if (trying) verdict(ours, 'Luật của trang', r.our.headline, own, r.members); else ours.replaceChildren();
      echo.classList.toggle('stuck', trying);
      echo.replaceChildren(...(trying ? [h('span', {}, h('span', { class: 'who' }, 'Luật bạn đang thử: '), h('b', {}, whole(r.headline)), ` ${share(r)[0]}${nb}trên${nb}${r.members}.`),
        h('span', { class: 'small page-rule' }, `Luật của trang: ${own[0]}${nb}trên${nb}${r.members}. ${whole(r.our.headline)}`)] : ['Kéo một thanh: câu trả lời theo luật của bạn hiện ngay ở đây.']));
      marks.light(r.counted, r.members);
      legend.textContent = `Mỗi nét là một lượt chạy, từ lượt 1 đến lượt 64. Nét mực tím là lượt được đếm${trying ? ' theo luật bạn đang thử' : ''}.`;
      counts.textContent = `Về bão, ${trying ? 'vẫn' : 'trang'} đếm riêng hai thứ rồi lấy số lớn hơn: ${r.n6} lượt có gió mạnh khi bão ở gần, ${r.nc} lượt có tâm bão đi qua. ${r.n8 ? `Trong ${r.n8} lượt, gió bão từ` : 'Không lượt nào có gió bão từ'} cấp${nb}8 trở lên.${deep && !trying ? ` ${EIGHT}` : ''}`;
      counts.hidden = !(r.n6 || r.nc);
      back.disabled = !trying;
      body.classList.remove('asking');
    }
    for (const x of sliders) x.set(mine[x.id] ?? r0.ours[x.rule]);
    body.replaceChildren(
      h('div', { class: 'decide' }, list,
        h('div', { class: 'slip sum' }, slip, h('div', { class: 'tallies' }, marks.svg, legend, counts), ours,
          h('p', { class: 'small luck' }, h('b', {}, 'Đây không phải toàn bộ sai số.'), ` Khoảng may rủi tính theo công thức Wilson 95%, như thể 64 lượt hoàn toàn độc lập. ${ctx.example ? 'Ở lượt tính thật, 64 lượt' : 'Thật ra chúng'} đến từ bốn mạng, nên khoảng thật có thể rộng hơn. Nó chỉ cho biết tính 64 lượt có đủ nhiều không. Không nói mô hình đúng hay sai.`)),
        h('div', { class: 'limits', id: 'thu-nguong' }, h('div', { class: 'limits-head' }, h('h3', {}, 'Thử đổi ngưỡng'), back), echo, h('div', { class: 'limits-rows' }, sliders.map((x) => x.row)), wrong)),
      h('p', { class: 'small read' }, numbersOf(ctx), ` ${note(ctx)} Vạch đứng là ngưỡng, thanh sáng là số đếm được, đoạn mảnh có hai đầu chặn là khoảng may rủi.`));
    if (lend) lend.laid({ list, slip, ours, counts, legend, echo, wrong, back, strokes: marks.svg, rows: sliders.map((x) => x.row), luck: body.querySelector('.luck'), whence: body.querySelector(':scope > .read'), centre, intro: intro.querySelector('p'), asked });
    return { say };
  }
  first();
  return {
    body, setProvince() { first(); },
    state: () => (Object.keys(mine).length ? { ...mine } : null), // for the way back to this page
    limits(list) { mine = valid(list); first(); }, // of an address
    restore(s) { mine = { ...s }; first(); },
  };
}
