// Chapter 4: the 64 forecasts. A tray of 64 real pressure maps round the one that is open, the wind here in all of
// them, and one hour for everything.
import { h, coast } from './data.js';
import { fmt } from './fmt.js';
import { s, tag } from './worn.js';
import { kind, numbersOf } from './kind.js';
import { drawn } from './drawn.js';
import { mechanism } from './mesh.js';
import { windChart } from './windchart.js';
import { together, isolines, css } from './field.js';

const AROUND = []; // the 64 places of the tray, 10 by 10 with a window of 6 by 6: [row, column]
for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) if (r < 2 || r > 7 || c < 2 || c > 7) AROUND.push([r, c]);
const SQUARE = Array.from({ length: 64 }, (_, k) => [k >> 3, k % 8]); // without the window: `ctx.lend` (the living map) shows the open one itself
const TALL = 1.035; // a degree of latitude is this much longer than one of longitude at 15°N
const PER = 4;
const ISLES = [['Hoàng Sa', 16.5, 112], ['Trường Sa', 9.6, 113.6]];
const REAL = 'Gió thật trong bão thường mạnh hơn.';
export const NOTE = `Gió là số của mô hình trên lưới 0,25 độ, mỗi ô khoảng 28 km. ${REAL}`;
export const note = (ctx) => (ctx.example ? `Số dựng để làm ví dụ, theo khuôn của mô hình WeatherNext\u00a02: gió trên lưới 0,25 độ, mỗi ô khoảng 28 km. ${REAL}` : NOTE);
const FIELD = 'Áp suất và tâm bão lấy từ các điểm cách nhau 1 độ, khoảng 110 km; hình được làm mượt. Chỉ tìm tâm bão trong vùng từ 8 đến 22 độ vĩ bắc, từ 103 đến 115 độ kinh đông.';
const NARROW = matchMedia('(max-width: 899px)');
export const WHY_NOT = {
  stale: 'Số liệu đã cũ: lượt tính này bắt đầu hơn 30 giờ trước. Trang không vẽ và không đếm từ số liệu cũ.',
  down: 'Chưa lấy được số liệu dự báo, nên ở đây chưa có gì để xem.',
};

export function mountWeathers(el, ctx) {
  const { lend } = ctx;
  const how = h('div', { class: 'mechanism' });
  const body = h('div', { class: 'members', test: 'members' }, h('p', { class: 'waiting' }, 'Đang lấy 64 bản đồ…'));
  const read = h('div', { class: 'read' },
    h('p', {}, 'Không ai biết chắc thời tiết sẽ ra sao nên máy tính không tính một lần mà đến 64 lần, mỗi lượt chạy cho một kịch bản.',
      window.still && ' Trong thực tế, một mạng nơ ron đã học từ hàng chục năm dữ liệu thời tiết sẽ tính toán.',
    ),
    ctx.example && h('p', {}, 'Trong ví dụ này, 64 kịch bản là số dựng sẵn, theo khuôn của WeatherNext 2.'));
  const why = h('p', {}, `${ctx.example ? 'Ở lượt tính thật, cả' : 'Cả'} 64 lượt đều xuất phát từ cùng một bản phân tích. Chúng khác nhau vì ở mỗi bước 6 giờ, mỗi lượt chạy rút 32 con số ngẫu nhiên. Các số ấy không rắc lên bản đồ. Chúng chỉnh nhẹ cả mạng cùng lúc, nên gió ở Đà Nẵng và áp suất ngoài Biển Đông thay đổi ăn khớp với nhau.`);
  const nets = h('p', { class: 'small read aside' }, `${ctx.example ? 'Ở lượt tính thật,' : 'Thật ra'} có bốn mạng như thế, huấn luyện riêng, mỗi mạng khoảng 180 triệu tham số. Chia đều thì mỗi mạng tính 16 lượt (suy ra: 64 chia 4).`);
  const figure = h('figure', { class: 'figure' }, how, h('figcaption', { class: 'small' }, kind('drawing'), ' Một bước của một lượt chạy, vẽ theo bài báo năm 2025 về mô hình này.'));
  const top = h('div', { class: 'split wide-left' }, read);
  const later = h('div', { class: 'read later' }, h('h3', {}, 'Vì sao 64 lượt không giống nhau'));
  if (!lend) el.append(body);
  // On a narrow screen the maps come first and how they are made after them. The maps themselves are never moved.
  function arrange() {
    if (lend) return;
    if (NARROW.matches) { body.before(top); later.append(why, nets); body.after(later, figure); } else { read.append(why); top.append(nets); body.before(top, figure); later.remove(); }
  }
  arrange();
  NARROW.addEventListener('change', arrange);
  drawn(how, mechanism);

  let live = null;
  let ticket = 0;
  let where = null; // the hour and the member the reader was looking at, kept when the place changes
  const close = new IntersectionObserver((list) => { if (list.some((e) => e.isIntersecting)) { close.disconnect(); load(); } }, { rootMargin: '1200px 0px' });
  if (lend) load(); else close.observe(body);
  async function load() {
    const mine = ++ticket;
    const place = ctx.province; // every number that comes back is this place's
    const late = () => { if (mine !== ticket) return true; if (ctx.province.id !== place.id) { load(); return true; } return false; };
    try {
      const [{ m, maps }, land] = await Promise.all([together(place.id), coast().catch(() => null)]);
      if (late()) return;
      if (m.status !== 'ok') { live = null; body.replaceChildren(h('p', { class: 'slip empty' }, WHY_NOT[m.status] ?? WHY_NOT.down)); return; }
      live = tray(body, ctx, place, m, maps, land, where);
      lend?.ready({ ...live.parts, start: live.start }, m, maps);
    } catch (e) {
      console.warn(e);
      if (!late()) body.replaceChildren(h('p', {}, 'Chưa lấy được 64 bản đồ.'), h('button', { type: 'button', class: 'key', onclick: load }, 'Thử lại'));
    }
  }
  const state = () => live?.state() ?? where;
  return {
    parts: { read, why, nets, figure, how, later, body },
    turn(t) { live?.turn(t); }, choose(k) { live?.choose(k); }, look(v) { live?.look(v); }, repaint() { live?.repaint(); }, fit() { live?.fit(); },
    setProvince() { if (ticket) { where = state(); load(); } },
    state, // what the reader chose: { k: member from 0, time: ISO, view }, only those that were chosen; or null
    restore(s) { where = s; if (live) load(); },
  };
}

const cellOk = (k, m) => Number.isInteger(k) && k >= 0 && k < m.wind.length;
function tray(body, ctx, place, m, P, land, before) {
  const { grid } = m;
  const { lend } = ctx;
  const RING = lend ? SQUARE : AROUND;
  const COLS = lend ? 8 : 10;
  const peak = m.wind.map((row) => Math.max(...row));
  const nearest = m.stormKm?.map((row) => Math.min(...row.map((v) => v ?? Infinity)));
  const least = (list) => list.indexOf(Math.min(...list));
  const strongest = peak.indexOf(Math.max(...peak));
  const now = Math.max(0, m.times.findLastIndex((t) => Date.parse(t) <= Date.now()));
  // Opened where it matters: with a storm or strong wind at the windiest hour, else now.
  const most = Math.max(...m.stats.p90);
  const lively = m.tracks.length || most >= m.levels.six || ctx.overview?.answer?.state === 'windy';
  const chosen = { ...before }; // only what the reader chose goes along to another place
  const state = { t: lively ? m.stats.p90.indexOf(most) : now, k: strongest, view: m.tracks.length || lend ? 'value' : 'apart' };
  if (before) { // the same moment, though the list may start later by now
    const t = m.times.findIndex((x) => Date.parse(x) >= Date.parse(before.time));
    if (t >= 0) state.t = t;
    if (cellOk(before.k, m)) state.k = before.k;
    if (before.view === 'value' || before.view === 'apart') state.view = before.view;
  }
  const paths = m.wind.map((_, k) => m.tracks.filter((x) => x.member === k).map((x) => x.points));
  const west = grid.lon0;
  const north = grid.lat0 + (grid.ny - 1) * grid.dlat;
  const cols = (grid.nx - 1) * grid.dlon;
  const rows = (grid.ny - 1) * grid.dlat;

  // ---- the parts
  const range = h('input', { type: 'range', min: 0, max: m.times.length - 1, step: 1, value: state.t, id: 'gio-xem', 'aria-label': 'Giờ của các bản đồ', oninput: () => turn(Number(range.value)) });
  const clock = h('output', { class: 'hour-now', for: 'gio-xem' });
  const lead = h('span', { class: 'small lead-time' });
  const canvas = h('canvas', { role: 'img', 'aria-label': '64 bản đồ nhỏ, mỗi lượt chạy một ô. Danh sách ngay sau đây mô tả từng ô.' });
  const big = h('canvas', { role: 'img' });
  const over = s('svg', { role: 'img' });
  const cells = RING.map(([r, c], k) => h('div', { class: 'mini', role: 'option', id: `lan-${k + 1}`, 'aria-selected': 'false', tabindex: '-1', 'aria-label': `Lượt ${k + 1}, gió mạnh nhất ${fmt.number(peak[k], 1)} m/s`, style: `grid-area:${r + 1}/${c + 1}` }));
  const box = h('div', { class: 'cells', role: 'listbox', 'aria-label': '64 bản đồ áp suất' }, cells);
  const pane = h('div', { class: 'tray' }, canvas, box, h('div', { class: 'window', hidden: Boolean(lend) }, big, over));
  const views = [['value', 'Áp suất'], ['apart', 'Mức khác nhau']].map(([v, words]) => h('button', { type: 'button', class: 'key', 'aria-pressed': 'false', onclick: () => look(v) }, words));
  const scale = h('div', { class: 'scale' });
  const farther = h('p', { class: 'small', hidden: true, style: 'flex-basis:100%;margin:0' }, 'Trên mỗi bản đồ nhỏ, màu càng sáng thì lượt chạy đó càng lệch xa mức trung bình của cả 64 lượt.'); // true of the colours the living map lends
  const told = h('p', { class: 'told', 'aria-live': 'polite' });
  const agree = h('p', { class: 'agree' });
  const keyWords = h('p', { class: 'small key-words' }, [['many', 'mỗi lượt chạy'], ['chosen', 'lượt đang mở'], ['median', 'mức giữa'], ['band', 'khoảng chứa 80% số lượt']].map(([k, words]) => h('span', {}, h('i', { class: `k-${k}` }), words)));
  const w = windChart(m, { step: () => state.t, member: () => state.k, move: (t) => turn(t), name: place.name });
  const pick = (words, k) => h('button', { type: 'button', class: 'key', onclick: () => { chosen.k = k; choose(k); } }, words);
  const { stats } = m;
  const table = h('details', { class: 'numbers small' }, h('summary', {}, 'Xem bằng bảng số'), h('table', {}, h('caption', {}, `Gió ở ${place.name}, m/s`),
    h('thead', {}, h('tr', {}, ['Giờ Việt Nam', '10% thấp', 'mức giữa', '10% cao', 'độ phân tán'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, m.times.map((t, i) => h('tr', {}, h('th', { scope: 'row' }, `${fmt.time(t)} ${fmt.date(t)}`), [stats.p10, stats.p50, stats.p90, stats.sd].map((x) => h('td', {}, fmt.number(x[i], 1))))))));
  const winds = m.places.map((p) => p.name).filter(Boolean);
  const picks = h('div', { class: 'keys picks' }, pick('Lượt gió mạnh nhất', strongest), nearest && Number.isFinite(Math.min(...nearest)) && pick('Lượt bão vào gần nhất', least(nearest)), pick('Lượt gió nhẹ nhất', least(peak)));
  const spreadSays = h('p', { class: 'small tan' }, `Độ phân tán (độ lệch chuẩn giữa 64 lượt), m/s${stats.sd.at(-1) > 1.5 * stats.sd[0] && stats.sd.at(-1) > 0.9 * Math.max(...stats.sd) ? '. Càng về sau càng phân tán.' : `. Phân tán nhất lúc ${fmt.moment(m.times[stats.sd.indexOf(Math.max(...stats.sd))])}.`}`);
  const whence = h('p', { class: 'small' }, numbersOf(ctx), ` ${note(ctx)} ${FIELD} Mỗi đường là gió lớn nhất trong ${winds.length || m.places.length} nơi${winds.length ? `: ${winds.join(', ')}` : ''}.`);
  const six = h('p', {}, 'Mô hình chỉ cho số liệu 6 giờ một lần, ứng với các chấm. Đoạn nối giữa hai chấm chỉ để dễ nhìn: lúc gió mạnh nhất có thể rơi vào giữa.');
  if (!lend) body.replaceChildren(
    h('div', {}, h('div', { class: 'hour' }, h('label', { for: 'gio-xem', class: 'hour-line' }, clock, ' ', lead), range),
    h('div', { class: 'bench' },
      h('div', { class: 'left' }, pane,
        h('div', { class: 'under' }, h('div', { class: 'keys', role: 'group', 'aria-label': 'Các ô nhỏ vẽ gì' }, views), scale),
        h('p', { class: 'small tan' }, 'Ô lớn: áp suất của lượt đang mở, càng sáng càng thấp. Đường cong nối những chỗ áp suất bằng nhau (đường đẳng áp, isobar).')),
      h('div', { class: 'right' }, told,
        picks,
        h('h3', {}, `Gió ở ${place.name}, 64 lượt chạy${ctx.example ? ' giả định' : ''}`), w.chart,
        keyWords, spreadSays, w.wide))),
    h('div', { class: 'split wide-left after' },
      h('div', { class: 'read' }, agree,
        whence),
      h('div', { class: 'small read' }, six, table)));

  // ---- the 64 small maps on one canvas
  const mapW = (grid.nx - 1) * PER + 1;
  const mapH = (grid.ny - 1) * PER + 1;
  const sheet = h('canvas', { width: mapW, height: mapH });
  const sheetTo = sheet.getContext('2d');
  const image = sheetTo.createImageData(mapW, mapH);
  let shape = null; // sizes for the width the tray has now
  const trace = (ring, X, Y) => { const p = new Path2D(); for (let i = 0; i < ring.length; i += 2) p[i ? 'lineTo' : 'moveTo'](X(ring[i]), Y(ring[i + 1])); p.closePath(); return p; };
  const inside = land ? land.near.filter((r) => { for (let i = 0; i < r.length; i += 2) if (r[i] > west - 1 && r[i] < west + cols + 1 && r[i + 1] > north - rows - 1 && r[i + 1] < north + 1) return true; return false; }) : [];
  function fit() {
    const width = pane.clientWidth;
    if (!width || shape?.width === width) return;
    const ratio = Math.min(3, devicePixelRatio || 1);
    const cw = width / COLS;
    const ch = (cw / cols) * rows * TALL;
    shape = { width, ratio, cw, ch };
    pane.style.height = `${ch * COLS}px`;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(ch * COLS * ratio);
    const [W, H] = [over.parentElement.clientWidth, over.parentElement.clientHeight];
    Object.assign(shape, { W, H });
    big.width = Math.round(W * ratio); big.height = Math.round(H * ratio);
    over.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const shore = (W, H, small) => { const p = new Path2D(); for (const r of inside) if (!small || r.length > 90) p.addPath(trace(r, (x) => ((x - west) / cols) * W, (y) => ((north - y) / rows) * H)); return p; };
    shape.small = shore((cw - 1) * ratio, (ch - 1) * ratio, true);
    shape.large = shore(big.width, big.height);
    paint();
  }
  let asked = 0;
  const paint = () => { cancelAnimationFrame(asked); asked = requestAnimationFrame(() => { if (!shape) return; small(); if (!lend) large(); }); };
  function small() {
    const { ratio, cw, ch } = shape;
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    const [W, H] = [(cw - 1) * ratio, (ch - 1) * ratio];
    RING.forEach(([r, c], k) => {
      P.paint(k, state.t, state.view, PER, image, lend?.scale(state.view));
      sheetTo.putImageData(image, 0, 0);
      const [x, y] = [c * cw * ratio, r * ch * ratio];
      g.setTransform(1, 0, 0, 1, x, y);
      g.save();
      g.beginPath(); g.rect(0, 0, W, H); g.clip();
      g.imageSmoothingQuality = 'high';
      g.drawImage(sheet, 0, 0, W, H);
      g.strokeStyle = 'rgb(10 6 4 / .55)'; g.lineWidth = 2 * ratio; g.stroke(shape.small); g.strokeStyle = 'rgb(244 234 213 / .5)'; g.lineWidth = 0.7 * ratio; g.stroke(shape.small);
      for (const points of paths[k]) {
        const xy = (p) => [((p[2] - west) / cols) * W, ((north - p[1]) / rows) * H];
        const gone = points.filter((p) => p[0] <= state.t);
        if (!gone.length) continue;
        g.beginPath(); gone.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...xy(p)));
        g.strokeStyle = '#120a07'; g.lineWidth = 2.6 * ratio; g.stroke(); g.strokeStyle = '#fffdf6'; g.lineWidth = 1.1 * ratio; g.stroke();
      }
      g.restore();
    });
  }

  // ---- the one that is open: smooth colours, isobars, the path of its storm, names
  function large() {
    const { W, H, ratio } = shape;
    const field = P.fine(state.k, state.t, 10);
    const pic = new ImageData(field.w, field.h);
    const out = new Uint32Array(pic.data.buffer);
    for (let i = 0; i < out.length; i++) out[i] = P.colour(field.data[i]);
    const plate = h('canvas', { width: field.w, height: field.h });
    plate.getContext('2d').putImageData(pic, 0, 0);
    const g = big.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(plate, 0, 0, big.width, big.height);
    g.lineJoin = 'round'; g.strokeStyle = 'rgb(10 6 4 / .6)'; g.lineWidth = 2.6 * ratio; g.stroke(shape.large); g.strokeStyle = '#f4ead5'; g.lineWidth = 1.1 * ratio; g.stroke(shape.large);
    const [kx, ky] = [W / (field.w - 1), H / (field.h - 1)];
    let [low, high, lowAt] = [Infinity, -Infinity, 0];
    field.data.forEach((v, i) => { if (v < low) { low = v; lowAt = i; } if (v > high) high = v; });
    const thin = [];
    const names = [];
    const step = high - low > 24 ? 4 : high - low < 6 ? 1 : 2;
    const isles = ISLES.map(([n, lat, lon]) => [n, Math.min(((lon - west) / cols) * W, W - n.length * 3.75 - 8), ((north - lat) / rows) * H]);
    const taken = isles.map(([, x, y]) => [x, y - 5]);
    const [hx, hy] = [((place.lon - west) / cols) * W, ((north - place.lat) / rows) * H];
    for (let x = hx; x < hx + 100; x += 40) taken.push([x, hy]);
    for (const p of paths[state.k].flat()) if (p[0] === state.t) taken.push([((p[2] - west) / cols) * W, ((north - p[1]) / rows) * H]);
    const free = (x, y) => x > 22 && x < W - 22 && y > 18 && y < H - 12 && taken.every(([a, b]) => Math.abs(a - x) > 62 || Math.abs(b - y) > 20);
    for (let v = Math.ceil(low / step) * step; v < high; v += step) {
      for (const line of isolines(field, v)) {
        if (line.length < 8) continue;
        thin.push(`M${line.map(([x, y]) => `${(x * kx).toFixed(1)} ${(y * ky).toFixed(1)}`).join('L')}`);
        if (line.length < 60 || (v / step) % 2) continue;
        const spot = [0.5, 0.3, 0.7, 0.15, 0.85].map((f) => line[Math.floor(f * (line.length - 1))]).find(([x, y]) => free(x * kx, y * ky));
        if (spot) { const [x, y] = [spot[0] * kx, spot[1] * ky]; taken.push([x, y]); names.push(tag(x, y + 5, String(v), { size: 13.5 })); }
      }
    }
    const X = (lon) => ((lon - west) / cols) * W;
    const Y = (lat) => ((north - lat) / rows) * H;
    const storm = paths[state.k].map((points) => s('g', { class: 'storm' }, s('path', { d: `M${points.map((p) => `${X(p[2]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('L')}` }),
      points.map((p) => s('circle', { class: p[0] <= state.t ? 'gone' : '', cx: X(p[2]), cy: Y(p[1]), r: p[0] === state.t ? 6 : 2.6 }))));
    const home = [X(place.lon), Y(place.lat)];
    const low_ = !paths[state.k].length && lowAt % field.w > 6 && lowAt % field.w < field.w - 7 && lowAt / field.w > 8 && lowAt / field.w < field.h - 8;
    big.setAttribute('aria-label', `Màu áp suất của lượt ${state.k + 1}.`);
    over.setAttribute('aria-label', `Bản đồ áp suất của lượt ${state.k + 1}, thấp nhất ${Math.round(low)} hPa, cao nhất ${Math.round(high)} hPa.`);
    over.replaceChildren(s('path', { class: 'isobar', d: thin.join('') }), ...storm, ...names,
      ...isles.map(([n, x, y]) => tag(x, y, n)),
      ...(low_ ? [tag((lowAt % field.w) * kx, Math.floor(lowAt / field.w) * ky + 6, 'thấp')] : []),
      s('circle', { class: 'home-dot', cx: home[0], cy: home[1], r: 5 }), tag(home[0] + 13, home[1] + 5, place.name, { cls: 'home-name', size: 16, anchor: 'start' }));
  }

  // ---- choosing and saying
  function key() {
    farther.hidden = state.view === 'value';
    const [ends, words] = state.view === 'value'
      ? [[`${P.lowest < P.bottom ? '≤\u00a0' : ''}${P.bottom}`, `${P.top}\u00a0hPa`], 'thấp ← áp suất → cao']
      : [[`≤\u00a0−${fmt.number(P.reach, P.reach % 1 ? 1 : 0)}`, `≥\u00a0+${fmt.number(P.reach, P.reach % 1 ? 1 : 0)}\u00a0hPa`], 'thấp hơn ← trung bình 64 lượt → cao hơn'];
    const colours = css(state.view).split(',').reverse().join(',');
    scale.replaceChildren(h('span', {}, ends[0]), h('i', { style: `background:linear-gradient(90deg,${colours})` }), h('span', {}, ends[1]), h('small', {}, words));
  }
  function say() {
    key();
    views.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0) === (state.view === 'value'))));
    const t = m.times[state.t];
    const words = fmt.moment(t);
    const hours = Math.round((Date.parse(t) - Date.parse(m.run)) / 3600e3);
    clock.textContent = words;
    lead.textContent = hours ? `${hours} giờ sau giờ gốc` : '';
    range.value = String(state.t);
    range.setAttribute('aria-valuetext', words);
    const { k } = state;
    const top = m.wind[k].indexOf(peak[k]);
    const far = m.stormKm?.[k][state.t];
    told.replaceChildren(h('b', {}, `Lượt ${k + 1}`), `${lend ? '' : ' đang mở ở giữa'}. Vào giờ này, gió ở ${place.name} là `, h('b', {}, fmt.unit(m.wind[k][state.t], 1, 'm/s')), `; mạnh nhất ${fmt.unit(peak[k], 1, 'm/s')}, lúc ${fmt.moment(m.times[top])}.`,
      far !== null && far !== undefined ? ` Tâm bão đang cách ${fmt.unit(far, 0, 'km')}.` : m.stormKm && paths[k].length ? ' Vào giờ này chưa có hoặc không còn tâm bão.' : '');
    const gap = P.gap(state.t);
    agree.replaceChildren(gap < 4 ? h('b', {}, '64 bản đồ gần như chồng khít.') : gap < 12 ? h('b', {}, '64 bản đồ đã tách nhau ra.') : h('b', {}, '64 bản đồ rất khác nhau.'),
      ` Vào giờ này, hai lượt chạy lệch nhau nhiều nhất ${fmt.unit(gap, 1, 'hPa')} ở cùng một chỗ. ${gap < 4 ? `${lend || state.view === 'value' ? '' : `Thang màu đã được phóng đại: cả thang chỉ rộng ${fmt.unit(P.reach * 2, P.reach * 2 % 1 ? 1 : 0, 'hPa')}. `}Tức là máy khá nhất quán với chính nó, chưa phải là chắc chắn đúng.` : 'Mỗi lượt là một câu chuyện có thể xảy ra, không lượt nào là “đáp án”.'}`);
  }
  function look(v) { if (v !== state.view) { chosen.view = state.view = v; paint(); say(); } lend?.looks?.(v); }
  function turn(t) { if (t === state.t) return; state.t = t; chosen.time = m.times[t]; say(); w.turn(t); paint(); lend?.turned?.(t); }
  function choose(k, focus = false) {
    cells[state.k].setAttribute('aria-selected', 'false');
    cells[state.k].tabIndex = -1;
    state.k = k;
    cells[k].setAttribute('aria-selected', 'true');
    cells[k].tabIndex = 0;
    if (focus) cells[k].focus({ preventScroll: true });
    say();
    w.choose(k);
    if (lend) lend.chose(k); else if (shape) large();
  }
  box.addEventListener('click', (e) => { const k = cells.indexOf(e.target); if (k >= 0) { chosen.k = k; choose(k, true); } });
  box.addEventListener('pointerover', (e) => { const k = cells.indexOf(e.target); if (e.pointerType === 'mouse') w.hover(k < 0 || k === state.k ? null : k); });
  box.addEventListener('pointerleave', () => w.hover(null));
  box.addEventListener('keydown', (e) => {
    const by = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
    let k = null;
    if (by) { // on to the next map that way, across the window if need be
      let [r, c] = RING[state.k];
      do { r += by[0]; c += by[1]; k = RING.findIndex((p) => p[0] === r && p[1] === c); } while (k < 0 && r >= 0 && r < COLS && c >= 0 && c < COLS);
      if (k < 0) k = by[1] ? Math.max(0, Math.min(63, state.k + by[1])) : null;
    } else if (e.key === 'Home') k = 0; else if (e.key === 'End') k = 63; else if (e.key === 'Enter' || e.key === ' ') k = state.k;
    else return;
    e.preventDefault();
    if (k !== null) { chosen.k = k; choose(k, true); }
  });
  new ResizeObserver(fit).observe(pane);
  choose(state.k);
  fit();
  return { parts: { pane, views: h('div', { class: 'keys', role: 'group', 'aria-label': 'Các ô nhỏ vẽ gì' }, lend ? [...views, farther] : []), scale, told, picks, agree, lead, clock, keyWords, spreadSays, spread: w.wide, whence, six, table }, start: { ...state },
    turn, fit, look, repaint: paint, choose: (k) => { if (k !== state.k) choose(k); }, state: () => (Object.keys(chosen).length ? { ...chosen } : null) };
}
