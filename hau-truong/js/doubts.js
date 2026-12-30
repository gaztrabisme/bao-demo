// Chapter 6: where this can be wrong. How the last runs changed their mind, then the known weaknesses, each with its
// number and where the number comes from.
import { h, lastRuns } from './data.js';
import { fmt } from './fmt.js';
import { s, tag } from './worn.js';
import { kind } from './kind.js';
import { drawn } from './drawn.js';
import { NOTE } from './weathers.js';

const HOUR = 6; // 06:00 UTC is 13:00 in Vietnam: one value a day, the same hour for every run
const named = (run) => `${fmt.time(run.init)} ${fmt.date(run.init)}`;

// For each day ahead, what every saved run said of 13:00: one bar a run, oldest on the left.
function driftChart(runs, w, name) {
  const days = [...new Set(runs.flatMap((r) => r.times))].filter((t) => new Date(t).getUTCHours() === HOUR).sort()
    .map((t) => ({ t, says: runs.map((r) => { const k = r.times.indexOf(t); return k < 0 ? null : [r.p10[k], r.p50[k], r.p90[k]]; }) }))
    .filter((d) => d.says.filter(Boolean).length > 1);
  const top = Math.max(12, Math.ceil(Math.max(...days.flatMap((d) => d.says.filter(Boolean).map((v) => v[2]))) + 0.5));
  const narrow = w < 560;
  const [L, tall] = [34, narrow ? 280 : 330];
  const y0 = tall - 34;
  const Y = (v) => y0 - (v / top) * (y0 - 18);
  const room = (w - L) / days.length;
  const bar = Math.min(26, (room * 0.72) / runs.length);
  const said = s('text', { class: 'halo when', x: w, y: 13, 'text-anchor': 'end' });
  const marks = [];
  for (let v = 0; v < top; v += top > 24 ? 10 : 5) marks.push(s('path', { class: 'grid', d: `M${L} ${Y(v)}H${w}` }), s('text', { class: 'soft', x: L - 7, y: Y(v) + 5, 'text-anchor': 'end' }, String(v)));
  return s('svg', { width: w, height: tall, viewBox: `0 0 ${w} ${tall}`, role: 'img', 'aria-label': `Gió lúc 13:00 ở ${name} theo ${runs.length} lượt tính. ${days.map((d) => `${fmt.date(d.t)}: ${d.says.map((v) => (v ? fmt.number(v[1], 1) : 'chưa có')).join(', ')} m/s`).join('. ')}.` },
    marks, s('path', { class: 'level', d: `M${L} ${Y(10.8)}H${w}` }), s('text', { class: 'soft', x: 0, y: 11 }, 'm/s'),
    days.map((d, i) => {
      const gap = bar < 9 ? 1 : 3;
      const mid = L + room * (i + 0.5);
      const X = (k) => mid + (k - (runs.length - 1) / 2) * bar;
      const line = d.says.map((v, k) => v && `${X(k).toFixed(1)} ${Y(v[1]).toFixed(1)}`).filter(Boolean);
      return s('g', {}, (!narrow || room > 44 || i % 2 === 0) && s('text', { class: 'soft', x: mid, y: y0 + 22, 'text-anchor': 'middle' }, narrow ? String(fmt.parts(d.t).d) + '/' + fmt.parts(d.t).m : fmt.date(d.t, { week: true })),
        d.says.map((v, k) => v && s('g', { class: 'say', style: `--age:${(0.3 + 0.7 * (runs.length > 1 ? k / (runs.length - 1) : 1)).toFixed(2)}`, onpointerenter: () => { said.textContent = `Lượt ${named(runs[k])} dự báo cho ${fmt.date(d.t)}: ${fmt.number(v[1], 1)} m/s (${fmt.number(v[0], 1)} đến ${fmt.number(v[2], 1)})`; }, onpointerleave: () => { said.textContent = ''; } },
          s('rect', { class: 'reach', x: X(k) - bar / 2 + gap / 2, y: Y(v[2]), width: bar - gap, height: Math.max(1, Y(v[0]) - Y(v[2])) }),
          s('path', { class: 'middle', d: `M${X(k) - bar / 2 + gap / 2} ${Y(v[1])}h${bar - gap}` }), s('rect', { class: 'touch', x: X(k) - bar / 2, y: 18, width: bar, height: y0 - 18 }))),
        s('path', { class: 'thread', d: `M${line.join('L')}` }));
    }), tag(L + 8, Y(10.8) - 8, 'cấp 6', { anchor: 'start' }), said);
}
// The largest change of the middle value from one run to the next, for the same hour.
function turns(runs) {
  let most = null;
  let all = 0;
  let count = 0;
  for (let r = 1; r < runs.length; r++) runs[r].times.forEach((t, k) => {
    const j = runs[r - 1].times.indexOf(t);
    if (j < 0) return;
    const d = runs[r].p50[k] - runs[r - 1].p50[j];
    all += Math.abs(d); count++;
    if (!most || Math.abs(d) > Math.abs(most.d)) most = { d, t, from: runs[r - 1], to: runs[r] };
  });
  return most && { ...most, usual: all / count };
}

// ---- small drawings, each true to its numbers
const bars = (rows, max, unit) => (w) => {
  const L = Math.min(190, Math.max(152, w * 0.44));
  return s('svg', { width: w, height: rows.length * 30 + 4, viewBox: `0 0 ${w} ${rows.length * 30 + 4}`, role: 'img', 'aria-label': rows.map(([n, v]) => `${n}: ${v}${unit}`).join('; ') + '.' },
    rows.map(([n, v, lit], i) => { const y = i * 30 + 17; const len = (v / max) * (w - L - 74); return s('g', {}, s('text', { x: 0, y: y + 5 }, n), s('path', { class: lit ? 'bar lit' : 'bar', d: `M${L} ${y}h${Math.max(1.5, len)}` }), s('text', { class: 'num', x: L + Math.max(1.5, len) + 8, y: y + 5 }, `${fmt.number(v)}${unit}`)); }));
};
const cell = (w) => { // grid of 28 km and a storm's strongest ring, radius 15 km, on one scale
  const px = Math.min(3.1, w / 118);
  const step = 28 * px;
  const [W, H] = [Math.min(w, step * 4.2), step * 2.3];
  const [cx, cy] = [step * 1.62, step * 1.18];
  const lines = [];
  for (let x = step * 0.1; x < W; x += step) lines.push(`M${x} 0V${H}`);
  for (let y = step * 0.15; y < H; y += step) lines.push(`M0 ${y}H${W}`);
  return s('svg', { width: W, height: H + 4, viewBox: `0 0 ${W} ${H + 4}`, role: 'img', 'aria-label': 'Một ô lưới 28 km đặt cạnh vòng gió mạnh nhất (bán kính 15 km quanh tâm bão), cùng tỉ lệ: cả vòng chỉ rộng bằng khoảng một ô.' },
    s('path', { class: 'grid strong', d: lines.join('') }), s('circle', { class: 'eye', cx, cy, r: 15 * px }), s('circle', { class: 'heart', cx, cy, r: 2.6 }), s('path', { class: 'flow', d: `M${cx} ${cy}h${15 * px}` }),
    s('text', { class: 'halo', x: cx + 15 * px + 9, y: cy + 5 }, '15 km'), s('text', { class: 'halo', x: step * 3.1 - 6, y: step * 0.15 + 20, 'text-anchor': 'end' }, 'ô 28 km'));
};
const link = (href, words) => h('a', { href, rel: 'noreferrer' }, words);
const SEVERE = 'https://arxiv.org/pdf/2610.22077';
const flaws = () => [
  { big: '0', of: 'trên 26 cơn bão', title: 'Bão rất mạnh thì mô hình tính quá yếu',
    says: ['Người ta đã thử mô hình lõi của WeatherNext 2 trên 26 cơn bão năm 2025 có gió từ 33 m/s trở lên theo bản phân tích. Không lượt chạy nào chạm tới mức gió lúc bão mạnh nhất. Với bộ dự báo nhiều lượt chạy của ECMWF thì 36% số lượt chạm tới.', 'Vì vậy trang chính chỉ nói tới “cấp 6–7” hoặc “cấp 8 trở lên”, và gió thật có thể mạnh hơn. Bão mạnh đến đâu thì phải xem bản tin chính thức.'],
    from: [link(SEVERE, 'arXiv 2610.22077')], draw: bars([['WeatherNext 2 (FGN)', 0, true], ['ECMWF, nhiều lượt chạy', 36]], 100, '%') },
  { big: '74%', of: 'mức tăng gió cần có', title: 'Áp suất tụt sâu mà gió tăng không kịp',
    says: ['Áp suất ở tâm bão tụt càng sâu thì gió quanh tâm phải càng mạnh. Xét 49 cơn bão năm 2025, với cùng một mức tụt áp, mức tăng gió của mô hình chỉ bằng 74% so với bản phân tích của ECMWF. Khi hiệu chỉnh tốc độ gió bằng thống kê thì đạt 93%. Trang này không hiệu chỉnh gì.'],
    from: [link(SEVERE, 'arXiv 2610.22077')], draw: bars([['Bản phân tích', 100], ['ECMWF, nhiều lượt chạy', 96], ['WeatherNext 2 (FGN)', 74, true]], 100, '%') },
  { big: '28 km', of: 'một ô lưới', title: 'Lõi bão chỉ to cỡ một ô lưới',
    says: ['Bão Lane năm 2018 có gió mạnh nhất chỉ cách tâm 15 km. Trên lưới 28 km, cả vòng gió ấy chỉ rộng khoảng một ô, nên bị làm nhòe và yếu hơn thực tế.', 'ERA5, bộ số liệu mô hình dùng để học, cũng có lưới cỡ này. Với 16 cơn bão từng ảnh hưởng Thượng Hải, gió mạnh nhất trong ERA5 hụt khoảng 4 m/s với bão yếu và hơn 20 m/s với bão rất mạnh.'],
    from: [link('https://par.nsf.gov/servlets/purl/10521565', 'Avenas và cộng sự, 2023'), link('https://journal.hep.com.cn/fesci/EN/10.1007/s11707-022-0972-7', 'Front. Earth Sci., phần tóm tắt')], draw: cell },
  { big: '512 km', of: 'sai sau 5 ngày', title: 'Đường đi của bão: càng xa càng lệch',
    says: ['Đây là sai số của cơ quan khí tượng Nhật Bản (JMA) năm 2025, không phải của trang này. Nó cho thấy bài toán khó đến đâu: sau 5 ngày, vị trí tâm bão lệch trung bình 512 km, hơn bốn phần năm đường chim bay từ Hà Nội tới Đà Nẵng (khoảng 610 km, chúng tôi tự tính).'],
    from: [link('https://www.jma.go.jp/jma/jma-eng/jma-center/rsmc-hp-pub-eg/AnnualReport/2025/Text/Text2025.pdf', 'Báo cáo năm 2025 của JMA')], draw: bars([['sau 1 ngày', 66], ['2 ngày', 104], ['3 ngày', 180], ['4 ngày', 304], ['5 ngày', 512, true]], 512, ' km') },
];
const others = () => [
  ['64 lượt chạy giống nhau quá mức.', 'Khi gặp bão, các lượt chạy của dự báo AI thường phân tán quá ít. Khi 63 trên 64 lượt nói giống nhau, thực tế vẫn có thể nằm ngoài cả 64.', link(SEVERE, 'arXiv 2610.22077')],
  ['Nguồn đầu vào đã đổi từ tháng 5/2026.', 'Ngày 12/5/2026, ECMWF thay hệ thống tạo bản phân tích. Google báo rằng từ đó WeatherNext 2 có thể kém chính xác hơn và khuyên dùng WeatherNext 3, ra mắt ngày 3/9/2026.' + (window.still ? '' : ' Trang này còn dùng bản 2.'), link('https://developers.google.com/weathernext/guides/deprecation', 'thông báo của Google')],
  ['Số liệu gió ở đây không phải gió giật.', 'Đó là gió đúng vào mốc giờ. Gió giật chỉ kéo dài khoảng 2 giây và mạnh hơn. Bản tin chính thức ghi gió giật riêng.', null],
  ['Trang chỉ đếm gió.', 'Mưa lớn, ngập lụt, nước biển dâng và sạt lở không nằm trong số đếm nào ở đây. “Chưa thấy bão” không có nghĩa là không có mưa lớn. Những thứ đó, hãy xem bản tin chính thức.', null],
  ['Đỉnh gió có thể lọt giữa hai mốc.', 'Mô hình chỉ cho số liệu 6 giờ một lần. Một trận gió dữ kéo dài hai tiếng có thể không hiện ra ở mốc nào.', null],
  ['Bão và gió mùa có thể đến cùng lúc.', 'Luật đếm tách hai thứ, còn ngoài trời chúng cộng vào nhau. Khi không khí lạnh gặp bão, câu trả lời trên trang có thể gọi sai nguyên nhân.', null],
];

export function mountDoubts(el, ctx) {
  const box = h('section', { class: 'drift', test: 'drift' });
  const list = flaws();
  el.append(
    h('p', { class: 'read' }, 'Một dự báo chỉ đáng tin khi nói rõ nó hay sai ở đâu. Dưới đây là những chỗ chúng tôi biết, và cả chỗ chúng tôi chưa biết.'),
    box,
    h('div', { class: 'flaws' }, list.map((f) => {
      const pic = h('div', { class: 'flaw-pic' });
      drawn(pic, f.draw);
      return h('article', { class: 'flaw' }, h('p', { class: 'how-much' }, h('b', {}, f.big), ' ', h('span', {}, f.of)),
        h('div', { class: 'read' }, h('h3', {}, f.title), f.says.map((t) => h('p', {}, t)), h('p', { class: 'small from' }, 'Nguồn: ', f.from.flatMap((a, i) => (i ? ['; ', a] : [a])))),
        h('div', {}, pic, f.draw === cell && h('p', { class: 'small' }, kind('drawing'), ' đúng tỉ lệ')));
    })),
    h('div', { class: 'split wide-left more-flaws' },
      h('dl', { class: 'read' }, others().map(([t, d, a]) => h('div', {}, h('dt', {}, t), h('dd', {}, d, a && h('span', { class: 'small from' }, ' Nguồn: ', a))))),
      h('div', { class: 'slip unmeasured' }, h('h3', {}, 'Điều chúng tôi chưa đo'),
        h('p', {}, 'Chúng tôi chưa so các lượt tính trên trang này với gió đo thật ở trạm nào. Nên chưa thể nói trang đúng bao nhiêu phần trăm, và chúng tôi không nói.'),
        h('p', { class: 'small' }, 'Muốn biết, phải ghi lại dự báo mỗi ngày rồi đối chiếu với trạm đo qua ít nhất một mùa bão.'))));
  let ticket = 0;
  async function load() {
    const mine = ++ticket;
    const { name } = ctx.province;
    const head = h('h3', {}, `Mấy lượt tính gần đây nói gì về ${name}`);
    let runs;
    try { runs = [...await lastRuns(ctx.province.id)].reverse(); } catch {
      if (mine === ticket) box.replaceChildren(head, h('p', {}, 'Chưa lấy được các lượt tính cũ.'), h('button', { type: 'button', class: 'key', onclick: load }, 'Thử lại'));
      return;
    }
    if (mine !== ticket) return;
    const t = turns(runs);
    if (!t) { box.replaceChildren(head, h('p', { class: 'read' }, runs.length ? `Máy này mới lưu một lượt tính, bắt đầu lúc ${named(runs[0])}. Có thêm lượt nữa mới so được.` : 'Máy này chưa lưu lượt tính nào.')); return; }
    const chart = h('div', { class: 'drift-chart' });
    drawn(chart, (w) => driftChart(runs, w, name));
    box.replaceChildren(h('div', { class: 'drift-head' }, head,
      h('p', { class: 'read' }, `Cứ 12 giờ trang này lấy một lượt tính mới, và dự báo được phép đổi ý. Ở cùng một mốc giờ, mức giữa của lượt sau thường lệch lượt trước ${fmt.unit(t.usual, 1, 'm/s')}. Lần đổi nhiều nhất: gió lúc ${fmt.moment(t.t)}, từ ${fmt.number(t.from.p50[t.from.times.indexOf(t.t)], 1)} ${t.d > 0 ? 'lên' : 'xuống'} ${fmt.unit(t.to.p50[t.to.times.indexOf(t.t)], 1, 'm/s')}.`)),
      h('figure', {}, chart, h('figcaption', { class: 'small' }, h('p', { class: 'run-names' }, h('span', {}, 'Gió lúc 13:00 mỗi ngày. Trong mỗi nhóm, từ trái sang: lượt '), runs.map((r, i) => [i ? ', ' : '', h('span', { class: 'run-name' }, h('i', { style: `--age:${(0.3 + (0.7 * i) / (runs.length - 1)).toFixed(2)}` }), named(r))]), '.'),
        h('p', {}, kind('model'), ctx.example ? ' Các lượt chạy thật gần đây, không phải ví dụ. ' : ' ', `Cột là khoảng chứa 80% số lượt, vạch ngang là mức giữa. ${NOTE}`))));
  }
  load();
  return { setProvince() { load(); } };
}
