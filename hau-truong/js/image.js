// Chapter 2: reading the picture. The cells are the real ones; everything said about them is said beside them.
import { h } from './data.js';
import { kind } from './kind.js';
import { CHANNELS, CLEAN, ISLES, limits, meaning } from './image-words.js';
import { Grid, coastPath, coldByte, contour, drawPicture, isLight, paintCells, shown, table } from './image-picture.js';
import { COLD_TOP, lacquer, RANGES } from './image-palette.js';
import { kmBetween, profile } from './image-profile.js';
import { compass, drift, pixelKm, look } from './stage-geo.js';
import { lightTime } from './stage-log.js';
import { s } from './stage-flat.js';

const NB = '\u00a0';
const HOURLY = 'ir105';
// `ctx.lend` (the living map) lends the whole window: { px(lat, lon), at(x, y) -> [lat, lon], paint({ cells, grid, shot, cold }), frame },
// and the picture's own box is then as large as the window.
const MOST = 24; // frames that are played: a day of them

export async function mountImage(el, ctx) {
  const { fmt } = ctx;
  const sat = ctx.satellite;
  const frames = sat?.frames ?? [];
  const newest = sat?.newest ?? null;
  const { lend } = ctx;
  const scene = sat?.scene ?? null;
  const has = new Map((scene?.channels ?? []).map((c) => [c.id, c]));
  const root = h('div', { class: 'ch2' });
  el.append(root);

  const $limits = h('p', {}, limits(HOURLY));
  const cannot = h('aside', { class: 'slip cannot' }, h('h3', {}, 'Điều ảnh không nói'),
    h('p', {}, 'Ảnh không cho biết gió ở nhà bạn mạnh hay yếu. Vệ tinh nhìn từ trên xuống, không thấy được bên dưới mây dày.'), $limits,
    ctx.example ? h('p', {}, h('b', {}, 'Đây là ảnh thật, không liên quan tới thời tiết giả định trong ví dụ.')) : null);

  if (!newest && !scene) {
    root.append(h('div', { class: 'picture none', test: 'image' }, h('p', {}, 'Trang này chưa có ảnh vệ tinh nào. Khi máy lấy được ảnh đầu tiên, ảnh sẽ hiện ở đây.')), cannot);
    return { setProvince() {}, destroy() { root.remove(); } };
  }

  const grid = new Grid(sat.grid);
  const scale = sat.scale;
  let wanted = newest || has.has(HOURLY) ? HOURLY : scene.channels[0].id; // the channel asked for last
  let shot = null; // {id, start, end, bytes, unit, channel}: everything the page says about the picture is said about this one
  let at = [ctx.province.lat, ctx.province.lon]; // the place that is read out
  let ends = null; // the line A to B
  let gone = false;
  let ticket = 0;
  let playing = 0;

  // ---- the parts of the page
  const base = h('canvas', { class: 'cells', 'aria-hidden': 'true' });
  const over = h('canvas', { class: 'over', tabindex: '0', role: 'application', 'aria-label': 'Ảnh vệ tinh quanh Việt Nam. Phím mũi tên để dời điểm đọc nhiệt độ, giữ Shift để dời nhanh.', 'aria-describedby': 'image-read' });
  const tag = (cls, text) => h('span', { class: `tag ${cls}` }, text);
  const $home = tag('yours', ctx.province.name);
  const $here = tag('here-value', ''); // what the reader points at, beside the cross: on a phone the side text is out of sight
  $here.hidden = true;
  const isles = ISLES.map((i) => [tag('isle', i.name), i]);
  const grip = (name) => h('button', { type: 'button', class: 'grip', 'aria-label': `Đầu ${name} của đường cắt. Phím mũi tên để dời.` }, h('span', {}, name));
  const grips = [grip('A'), grip('B')];
  const $failed = h('div', { class: 'picture-failed', hidden: true }, h('p', {}, 'Chưa lấy được ảnh.'), h('button', { type: 'button', class: 'key', onclick: () => choose(wanted) }, 'Thử lại'));
  const lats = [5, 10, 15, 20, 25].map((v) => [tag('deg lat', `${v}°B`), v, 98]);
  const lons = [105, 110, 115, 120].map((v) => [tag('deg lon', `${v}°Đ`), 26, v]);
  const picture = h('div', { class: 'picture', test: 'image', role: 'group', 'aria-label': 'Ảnh vệ tinh quanh Việt Nam, có đường bờ biển', style: lend ? null : `aspect-ratio: ${grid.nx} / ${grid.ny}` }, lend ? null : base, over, $home, $here, isles.map((i) => i[0]), lats.map((l) => l[0]), lons.map((l) => l[0]), grips, $failed);

  const $when = h('p', { class: 'image-when' });
  const $value = h('b', { class: 'value' });
  const $what = h('span', { class: 'what-is' });
  const $height = h('p', { class: 'small' });
  const $where = h('p', { class: 'small where-is' });
  const lens = h('canvas', { class: 'lens', width: 11, height: 11, role: 'img', 'aria-label': 'Vùng mười một nhân mười một ô ảnh quanh điểm đang đọc, được phóng to.' });
  const read = h('div', { class: 'read-out', id: 'image-read' }, h('p', { class: 'reading' }, $value, ' ', $what), $height, h('div', { class: 'lens-row' }, h('div', { class: 'lens-box' }, lens), $where));
  const play = h('button', { type: 'button', class: 'key', onclick: () => (playing ? stop() : run()) }, 'Chạy lại');
  const played = frames.slice(-MOST);
  const bar = h('canvas', { class: 'bar-colours', height: 1, 'aria-hidden': 'true' });
  const ticks = h('div', { class: 'bar-ticks' });
  const barBox = h('div', { class: 'colour-bar' }, bar, ticks);
  const $bar = h('p', { class: 'small bar-says' });

  const cut = profile(fmt, (t) => { mark = t; cut.point(t); veil(); });
  const $cut = h('p', { class: 'small' });
  const have = (c) => has.has(c.id) || (c.id === HOURLY && newest);
  const buttons = CHANNELS.filter(have).map((c) => h('button', { type: 'button', class: 'channel', 'data-channel': c.id, 'aria-pressed': 'false', onclick: () => choose(c.id) }, h('b', {}, c.name), ' ', h('span', {}, fmt.number(c.um, 2))));
  const fan = s('svg', { class: 'fan', role: 'img', 'aria-label': 'Thước bước sóng từ 0,4 tới 14 µm, nối tới tên các kênh' });
  const $use = h('p', { class: 'channel-use' });
  const missing = CHANNELS.filter((c) => !have(c)).map((c) => c.name);
  const row = h('div', { class: 'channels', role: 'group', 'aria-label': 'Chọn kênh, theo bước sóng tính bằng µm' }, buttons);
  const $late = h('p', { class: 'channel-late', role: 'status', hidden: true });
  const ruler = h('div', { class: 'ruler' },
    h('h3', {}, '12 trong 16 kênh vệ tinh, cùng một lúc'), h('p', { class: 'small' }, '4 kênh ánh sáng nhìn thấy không được lưu ở đây.'), row, $late, fan, $use, $bar,
    h('p', { class: 'small' }, `Số dưới tên kênh là bước sóng, tính bằng µm (phần nghìn milimét).${missing.length ? ` Vệ tinh chụp 16 kênh; trang này chưa tải ${missing.length} kênh ${missing.join(', ')}.` : ''}`));

  const notes = h('div', { class: 'image-notes' });
  root.append(
    h('div', { class: 'image-main' },
      h('div', { class: 'image-left' }, picture, barBox, ruler),
      h('div', { class: 'image-side' }, h('div', { class: 'image-read' }, $when, played.length >= 3 ? play : null, read), cannot)),
    h('div', { class: 'image-under' },
      h('div', { class: 'cut-part' }, h('h3', {}, 'Cắt ngang qua mây'), $cut, cut.el),
      notes));

  // ---- the picture
  let cells = null;
  let cold = null;
  let shore = null;
  let mark = null;
  let dpr = 1;
  let colours = null;
  const meta = (id) => (id === HOURLY && newest ? { id: newest.id, start: newest.start, end: newest.end } : { id: scene.id, start: scene.start, end: scene.end });
  async function load(id, one = meta(id)) {
    const bytes = await ctx.bytes(one.id, id, 'vn');
    return { ...one, bytes, channel: id, unit: has.get(id)?.unit ?? 'K' };
  }
  function put(next) {
    const other = !shot || shot.channel !== next.channel;
    shot = next;
    root.dataset.state = 'there'; // before the bar is measured
    $failed.hidden = $late.hidden = true;
    if (other) { colours = table(shot.channel, shot.unit, scale); colourBar(); tellChannel(); }
    cells = paintCells(shot.bytes, grid, colours);
    const level = coldByte(shot.channel, scale);
    cold = level ? contour(shot.bytes, grid, level) : null;
    if (!ends) { ends = through(); names(); }
    still();
    tellTime();
    readOut();
    section();
  }
  function coldest() {
    let [best, where] = [999, 0];
    shot.bytes.forEach((v, i) => { if (v && v < best) { best = v; where = i; } });
    return grid.place(where % grid.nx, Math.floor(where / grid.nx));
  }
  function through() { // from home over the coldest cell and a little beyond, so that both sides of the cloud are seen
    const a = [ctx.province.lat, ctx.province.lon];
    const b = coldest();
    const far = Math.min(1.25, ...reach().map(([lo, hi], i) => (b[i] === a[i] ? 9 : ((b[i] > a[i] ? hi : lo) - a[i]) / (b[i] - a[i]))));
    return [a, [0, 1].map((i) => a[i] + (b[i] - a[i]) * far)];
  }
  function reach() { // how far the line may go: to the picture's edge, on the big map to the edge of what is in view
    const all = [[grid.south, grid.lat0], [grid.lon0, grid.east]];
    if (!lend) return all;
    const [t, r, b, l] = lend.free();
    const [s, w] = lend.goal(l + 24, picture.clientHeight - b - 24);
    const [n, e] = lend.goal(picture.clientWidth - r - 24, t + 24);
    return [[Math.max(s, all[0][0]), Math.min(n, all[0][1])], [Math.max(w, all[1][0]), Math.min(e, all[1][1])]];
  }
  const edge = () => { const [x, y] = spot(grid.lat0, 98); const f = lend.free(); return [Math.max(x, f[3]), Math.max(y, f[0])]; }; // where the degrees stand
  // where a place lies in the box, and which place lies under a point of it
  const spot = (lat, lon) => { if (lend) return lend.px(lat, lon); const [x, y] = grid.part(lat, lon); return [x * picture.clientWidth, y * picture.clientHeight]; };
  function still() { if (lend) { if (cells) lend.paint({ cells, grid, shot, cold, colours }); } else if (cells && base.width > 1) drawPicture(base, cells, grid, { shore, cold, dpr }); veil(); }

  // ---- what moves: the cross where it reads, the line, home and the islands
  function veil() {
    const c = over.getContext('2d');
    const [W, H] = [over.width / dpr, over.height / dpr];
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    if (!shot) return;
    const xy = ([lat, lon]) => spot(lat, lon);
    const [left, top] = lend ? edge() : [0, 0];
    const twice = (draw, colour, wide) => { for (const [k, w] of [['rgb(14 5 2 / .75)', wide + 2.4], [colour, wide]]) { c.strokeStyle = k; c.lineWidth = w; c.beginPath(); draw(); c.stroke(); } };
    // the frame's degrees: short strokes at the edge, as on an engraved map
    twice(() => { for (const v of [5, 10, 15, 20, 25]) { const y = xy([v, 98])[1]; c.moveTo(left, y); c.lineTo(left + 7, y); } for (const v of [100, 105, 110, 115, 120, 125]) { const x = xy([20, v])[0]; c.moveTo(x, top); c.lineTo(x, top + 7); } }, '#f4ead5', 1);
    c.fillStyle = '#f4ead5';
    c.strokeStyle = 'rgb(14 5 2 / .8)';
    c.lineWidth = 1.5;
    for (const [, i] of isles) for (const p of i.islands) { const [x, y] = xy(p); c.beginPath(); c.arc(x, y, 1.7, 0, 7); c.stroke(); c.fill(); }
    if (ends) {
      const [a, b] = ends.map(xy);
      twice(() => { c.moveTo(...a); c.lineTo(...b); }, '#f4ead5', 1.3);
      if (mark !== null) { const p = [a[0] + (b[0] - a[0]) * mark, a[1] + (b[1] - a[1]) * mark]; twice(() => { c.arc(...p, 5, 0, 7); }, '#f4ead5', 2); }
    }
    const here = xy([ctx.province.lat, ctx.province.lon]);
    twice(() => { c.arc(...here, 6, 0, 7); }, '#f0bf5b', 2.2);
    c.fillStyle = '#f0bf5b';
    c.beginPath(); c.arc(...here, 2, 0, 7); c.fill();
    const [x, y] = xy(at);
    twice(() => { for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x + dx * 5, y + dy * 5); c.lineTo(x + dx * 15, y + dy * 15); } }, '#fff', 1.6);
  }
  function names() {
    const [W, H] = [picture.clientWidth, picture.clientHeight];
    const set = (n, lat, lon, dx, dy) => { const [x, y] = spot(lat, lon); n.style.transform = `translate(${(x + dx).toFixed(1)}px,${(y + dy).toFixed(1)}px)`; };
    // home's name goes to the land side, away from the line and the islands
    set($home, ctx.province.lat, ctx.province.lon, -$home.offsetWidth - 13, -$home.offsetHeight / 2);
    for (const [n, i] of isles) { const low = Math.min(...i.islands.map((p) => p[0])); set(n, low, i.at[1], -n.offsetWidth / 2, 5); }
    for (const [n, v] of lats) if (lend) n.style.transform = `translate(${(edge()[0] + 9).toFixed(1)}px,${(spot(v, 98)[1] - n.offsetHeight / 2).toFixed(1)}px)`; else set(n, v, 98, 9, -n.offsetHeight / 2);
    for (const [n, , v] of lons) { if (lend) { const x = spot(20, v)[0]; n.style.transform = `translate(${(x - n.offsetWidth / 2).toFixed(1)}px,${(edge()[1] + 8).toFixed(1)}px)`; n.style.visibility = x < edge()[0] + 60 || x > W - 116 ? 'hidden' : ''; } else set(n, 26, v, -n.offsetWidth / 2, 8); }
    const [hx, hy] = spot(ctx.province.lat, ctx.province.lon).map((v, i) => (i ? v : v - 13));
    const left = lend ? edge()[0] : 0; // no degree under the name of home
    for (const [n, v] of lats) n.style.visibility = (lend && spot(v, 98)[1] < edge()[1] + 22) || Math.abs(spot(v, 98)[1] - hy) < 24 && hx - $home.offsetWidth < left + 9 + n.offsetWidth + 6 ? 'hidden' : '';
    if (ends) { // the letters stand just beyond the ends of the line, so that they hide nothing
      const [a, b] = ends.map((p) => spot(...p));
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const off = [((b[0] - a[0]) / l) * 21, ((b[1] - a[1]) / l) * 21];
      if (lend && Math.hypot(a[0] - hx - 13, a[1] - hy) < 30) $home.style.transform = `translate(${(hx - $home.offsetWidth).toFixed(1)}px,${(off[1] > 0 ? hy + 5 : hy - $home.offsetHeight - 5).toFixed(1)}px)`; // clear of the letter A
      const free = lend?.free() ?? [0, 0, 0, 0]; // top, right, bottom, left: what the page's words take
      [a, b].forEach(([x, y], i) => { const k = i ? 1 : -1; const [gx, gy] = [Math.min(W - 14 - free[1], Math.max(14 + free[3], x + off[0] * k)), Math.min(H - 14 - free[2], Math.max(14 + free[0], y + off[1] * k))]; grips[i].style.transform = `translate(${(gx - 22).toFixed(1)}px,${(gy - 22).toFixed(1)}px)`; });
    }
  }

  // ---- reading
  const valueAt = (lat, lon) => {
    const c = shot && grid.cell(lat, lon);
    return c ? shown(shot.bytes[c[1] * grid.nx + c[0]], shot.unit, scale) : null;
  };
  function readOut() {
    const v = valueAt(...at);
    const light = isLight(shot.unit);
    const [what, height] = v === null ? ['không có số liệu ở đây', ''] : meaning(shot.channel, v, at[0]);
    $value.textContent = v === null ? '–' : light ? `${fmt.number(v)}%` : fmt.celsius(v);
    $what.textContent = what;
    $height.replaceChildren(...height.split(/(1–2\u00a0km)/).map((x, i) => (i % 2 ? h('span', { class: 'whole' }, x) : x)));
    $here.textContent = $value.textContent;
    placeHere();
    const near = kmBetween(at, [ctx.province.lat, ctx.province.lon]);
    $where.textContent = `${fmt.number(at[0], 2)}°B ${fmt.number(at[1], 2)}°Đ${near < 5 ? `, tại ${ctx.province.name}` : ''}. Khung bên phóng to từng ô ảnh quanh điểm này.`;
    const [c, r] = grid.cell(...at);
    const l = lens.getContext('2d');
    l.fillStyle = '#120a07';
    l.fillRect(0, 0, 11, 11);
    for (let j = -5; j <= 5; j++) {
      for (let i = -5; i <= 5; i++) {
        if (c + i < 0 || r + j < 0 || c + i >= grid.nx || r + j >= grid.ny) continue;
        const k = shot.bytes[(r + j) * grid.nx + c + i] * 4;
        l.fillStyle = `rgb(${colours[k]},${colours[k + 1]},${colours[k + 2]})`;
        l.fillRect(i + 5, j + 5, 1, 1);
      }
    }
    veil();
  }
  function placeHere() {
    if ($here.hidden) return;
    const [W, H] = [picture.clientWidth, picture.clientHeight];
    const [x, y] = spot(...at);
    const [w, t] = [$here.offsetWidth, $here.offsetHeight];
    const left = x + 14 + w > W ? x - 14 - w : x + 14;
    const top = y - 26 - t < 0 ? y + 20 : y - 14 - t;
    $here.style.transform = `translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`;
  }
  function go(lat, lon) {
    if (!shot) return;
    $here.hidden = false;
    at = [Math.min(grid.lat0, Math.max(grid.south, lat)), Math.min(grid.east, Math.max(grid.lon0, lon))];
    if (shot) readOut();
  }
  const placeOf = (e) => { if (lend) return lend.at(e.clientX, e.clientY); const b = picture.getBoundingClientRect(); return grid.from((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); };
  over.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) go(...placeOf(e)); });
  over.addEventListener('pointerdown', (e) => go(...placeOf(e)));
  const ARROWS = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] };
  over.addEventListener('keydown', (e) => {
    const d = ARROWS[e.key];
    if (!d || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    read.setAttribute('aria-live', 'polite');
    const k = grid.dlon * (e.shiftKey ? 25 : 3);
    const [c, r] = grid.cell(...at);
    const [lat, lon] = grid.place(c, r);
    go(lat + d[0] * k, lon + d[1] * k);
  });

  // ---- the line across the clouds
  function section() {
    if (!shot || !ends) return;
    const [a, b] = ends;
    const n = Math.min(260, Math.max(60, Math.round((cut.el.clientWidth || 600) / 3)));
    const values = Array.from({ length: n }, (_, i) => valueAt(a[0] + ((b[0] - a[0]) * i) / (n - 1), a[1] + ((b[1] - a[1]) * i) / (n - 1)));
    const own = kmBetween(a, [ctx.province.lat, ctx.province.lon]) < 5;
    cut.draw({ values, km: kmBetween(a, b), channel: shot.channel, unit: shot.unit, from: own ? ctx.province.name : 'A', to: 'B' });
    $cut.textContent = `${moved ? 'Đường A–B bạn vừa đặt.' : `Từ ${ctx.province.name} (A) qua chỗ lạnh nhất trong ảnh.`} ${isLight(shot.unit) ? 'Trên biểu đồ, càng cao càng sáng.' : 'Trên biểu đồ, càng cao càng lạnh.'} Kéo A hoặc B trên ảnh để cắt chỗ khác.`;
  }
  let moved = false;
  grips.forEach((g, i) => {
    const to = (lat, lon) => { ends[i] = [Math.min(grid.lat0, Math.max(grid.south, lat)), Math.min(grid.east, Math.max(grid.lon0, lon))]; moved = true; names(); veil(); section(); };
    g.addEventListener('pointerdown', (e) => { g.setPointerCapture(e.pointerId); e.preventDefault(); g.focus({ preventScroll: true }); });
    g.addEventListener('pointermove', (e) => { if (g.hasPointerCapture(e.pointerId)) to(...placeOf(e)); });
    g.addEventListener('keydown', (e) => {
      const d = ARROWS[e.key];
      if (!d) return;
      e.preventDefault();
      const k = e.shiftKey ? 2 : 0.4;
      to(ends[i][0] + d[0] * k, ends[i][1] + d[1] * k);
    });
  });

  // ---- colours, channels, times
  function colourBar() {
    const light = isLight(shot.unit);
    const [warm, coldEnd] = RANGES[shot.channel];
    const end = light ? coldEnd : coldEnd - 20;
    bar.width = 512;
    const c = bar.getContext('2d');
    for (let i = 0; i < 512; i++) { c.fillStyle = `rgb(${lacquer(((warm + ((end - warm) * i) / 511) - warm) / (coldEnd - warm))})`; c.fillRect(i, 0, 1, 1); }
    const step = 20;
    const marks = [];
    for (let v = light ? 0 : Math.floor(warm / step) * step; light ? v <= end : v >= end; v += light ? step : -step) {
      const t = (v - warm) / (end - warm);
      if (t < -0.001 || t > 1.001) continue;
      marks.push(h('span', { class: t < 0.05 ? 'first' : t > 0.95 ? 'last' : '', style: `left:${(t * 100).toFixed(2)}%` }, light ? `${v}%` : `${fmt.number(v)}°C`));
    }
    ticks.replaceChildren(...marks);
    const [end_, near_] = [marks.at(-1), marks.at(-2)]; // on a narrow screen the last two may touch
    if (near_ && end_.getBoundingClientRect().left < near_.getBoundingClientRect().right + 6) near_.remove();
    const lined = CLEAN.includes(shot.channel);
    $bar.replaceChildren(light ? 'Tối: dội lại ít ánh sáng. Sáng: dội lại nhiều.' : `Tối là ấm, sáng là lạnh; độ sáng thay đổi đều theo nhiệt độ.${lined ? ` Chỗ lạnh hơn ${fmt.celsius(COLD_TOP)} có một đường viền sẫm bao quanh.` : ''} Số liệu trong ảnh chia theo nấc 0,6${NB}°C.`);
  }
  function tellTime() {
    const old = Math.max(0, Math.round((Date.now() - Date.parse(shot.start)) / 60000));
    $when.replaceChildren(kind('photo'), h('span', {}, ` GK-2A, kênh ${shot.channel.toUpperCase()}`), h('b', { class: 'clock' }, fmt.time(shot.start)), h('span', {}, `${fmt.date(shot.start, { week: true })}, giờ Việt Nam.`, window.still ? '' : ``)); // in the public copy the clock stands still: no age
  }
  async function choose(id) {
    stop();
    const mine = ++ticket;
    wanted = id;
    let next;
    try { next = await load(id); } catch (e) {
      if (!gone && mine === ticket) { console.warn(e); failed(id); }
      return;
    }
    if (!gone && mine === ticket) put(next);
  }
  function failed(id) { // the request failed: that is not the same as having no picture, and an older one stays what it is
    if (!shot) { root.dataset.state = 'failed'; $failed.hidden = false; return; }
    $late.replaceChildren(`Chưa lấy được kênh ${id.toUpperCase()}. Ảnh đang hiện vẫn là kênh ${shot.channel.toUpperCase()}. `, h('button', { type: 'button', class: 'key', onclick: () => choose(id) }, 'Thử lại'));
    $late.hidden = false;
  }
  function tellChannel() {
    const channel = shot.channel;
    $limits.textContent = limits(channel);
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.channel === channel));
    const c = CHANNELS.find((x) => x.id === channel);
    const use = has.get(channel)?.use ?? 'Nhiệt độ đỉnh mây, cả ngày lẫn đêm.';
    $use.replaceChildren(h('b', {}, `${c.name}, ${fmt.number(c.um, 2)}${NB}µm.`), ` ${use}`, scene && newest && channel !== HOURLY && scene.id.slice(6) !== newest.id.slice(6) ? ` Trang chỉ có kênh này ở lần chụp ${fmt.time(scene.start)} ${fmt.date(scene.start)}.` : '');
    fanOut();
  }
  function fanOut() { // from the name to the true wavelength on the scale below it
    const W = fan.clientWidth;
    if (!W) return;
    const [a, b] = [Math.log(0.42), Math.log(14.5)];
    const x = (um) => ((Math.log(um) - a) / (b - a)) * W;
    const box = fan.getBoundingClientRect();
    const parts = [s('path', { d: `M0 46H${W}`, class: 'rule' })];
    for (const v of [0.5, 1, 2, 3, 4, 5, 6, 8, 10, 14]) parts.push(s('path', { d: `M${x(v)} 46v7`, class: 'rule' }), s('text', { x: Math.min(x(v), W - (v === 14 ? 21 : 0)), y: 69, 'text-anchor': 'middle' }, `${fmt.number(v, v < 1 ? 1 : 0)}${v === 14 ? ' µm' : ''}`));
    for (const c of CHANNELS) {
      const b = buttons.find((q) => q.dataset.channel === c.id);
      if (!b) { parts.push(s('path', { d: `M${x(c.um).toFixed(1)} 22V46`, class: 'ray off' })); continue; }
      const r = b.getBoundingClientRect();
      const to = r.left + r.width / 2 - box.left;
      parts.push(s('path', { d: `M${to.toFixed(1)} 2C${to.toFixed(1)} 32 ${x(c.um).toFixed(1)} 18 ${x(c.um).toFixed(1)} 40V46`, class: `ray${c.id === shot?.channel ? ' on' : ''}` }));
    }
    fan.setAttribute('viewBox', `0 0 ${W} 74`);
    fan.replaceChildren(...parts);
  }

  // ---- playing the hours
  async function run() {
    const mine = ++ticket;
    playing = -1;
    play.textContent = 'Dừng';
    let any = false;
    for (const f of played) {
      const next = await load(HOURLY, f).catch(() => null);
      if (gone || mine !== ticket) return;
      if (!next) continue;
      any = true;
      put(next); // only now is the channel another one
      await new Promise((done) => { playing = setTimeout(done, 650); });
      if (gone || mine !== ticket) return;
    }
    stop();
    if (!any) failed(HOURLY);
  }
  function stop() { if (!playing) return; clearTimeout(playing); playing = 0; ticket++; play.textContent = 'Chạy lại'; }

  // ---- what an expert would ask
  function tellNotes() {
    const p = ctx.province;
    const d = drift(p.lat, p.lon, 15);
    const size = pixelKm(p.lat, p.lon);
    const far = look(p.lat, p.lon);
    notes.replaceChildren(
      h('h3', {}, 'Đọc cho đúng'),
      h('dl', {},
        h('dt', {}, 'Mây cao bị vẽ lệch chỗ'),
        h('dd', {}, `Vệ tinh nhìn nghiêng, nên ở vùng này một đỉnh mây cao 15${NB}km bị vẽ lệch khoảng 7–11${NB}km về phía tây bắc. Ngay trên ${p.name} chúng tôi tính ra `, h('b', {}, `${fmt.number(d.km)}${NB}km về phía ${compass(d.towards)}`), '. Ảnh này chưa chỉnh lại độ lệch đó.'),
        h('dt', {}, 'Một ô ảnh không phải 2 km'),
        h('dd', {}, 'Đó là cỡ ô ngay dưới vệ tinh. Ở ', p.name, ' chúng tôi tính ra ', h('b', {}, `${fmt.number(size.across, 1)} × ${fmt.number(size.along, 1)}${NB}km`), `. Ảnh vùng này trên trang lấy mỗi ô ứng với 0,04 độ, tức khoảng 4,4${NB}km.`),
        h('dt', {}, 'Không phải ảnh trực tiếp'),
        h('dd', {}, `Ánh sáng chỉ mất ${fmt.number(lightTime(far.km), 2)}${NB}giây để tới vệ tinh. Nhưng phải khoảng 24${NB}phút sau giờ ghi trên ảnh, ảnh mới có trên kho công khai${window.still ? '' : ', và mỗi giờ trang này lấy một ảnh'}. Mỗi ngày kho trống hai lượt ảnh, thường là 6:50 sáng và một lượt khác; có vẻ là lịch định sẵn (chúng tôi suy ra), không phải lỗi.`),
        h('dt', {}, 'Nhiệt độ được tính ra'),
        h('dd', {}, `Vệ tinh đo bức xạ. Công thức Planck đổi bức xạ thành nhiệt độ, với bước sóng thật của kênh (IR105 là 10,35${NB}µm, không phải 10,5 như trên nhãn; lấy theo nhãn thì sai khoảng 1,6${NB}độ).`)));
  }

  // ---- sizes
  const sized = new ResizeObserver(() => {
    const [w, t] = [picture.clientWidth, picture.clientHeight];
    if (!w || !t) return;
    dpr = Math.min(2, devicePixelRatio || 1);
    for (const c of lend ? [over] : [base, over]) { c.width = Math.round(w * dpr); c.height = Math.round(t * dpr); }
    still();
    names();
    fanOut();
    section();
  });

  tellNotes();
  ctx.coast?.then((rings) => { if (!gone) { shore = coastPath(rings.near ?? rings, grid); still(); } }).catch(() => {});
  document.fonts?.ready.then(() => { if (!gone) names(); });
  window.hauTruong = Object.assign(window.hauTruong ?? {}, {
    imageAt(lat, lon) { const v = valueAt(lat, lon); return v === null ? null : { value: v, unit: isLight(shot.unit) ? '%' : '°C' }; },
  });
  root.dataset.state = 'coming';
  await choose(wanted);
  sized.observe(picture);

  return {
    parts: { when: $when, play: played.length >= 3 ? play : null, read, reading: read.firstChild, height: $height, lens: read.lastChild, cannot, bar: barBox, barSays: $bar, ruler, row, late: $late, fan, use: $use, cut: cut.el, cutSays: $cut, notes, picture },
    moved() { names(); veil(); placeHere(); }, // the lent camera has moved
    settled() { if (shot && !moved) { ends = through(); names(); veil(); section(); } }, // the lent camera has come to rest in its place: the line goes as far as can be seen
    redraw() { fanOut(); section(); if (shot) colourBar(); },
    setProvince(p) {
      at = [p.lat, p.lon];
      $here.hidden = true;
      if (!moved && shot) ends = through();
      $home.textContent = p.name;
      names();
      tellNotes();
      if (shot) { readOut(); section(); }
    },
    destroy() { gone = true; stop(); sized.disconnect(); root.remove(); delete window.hauTruong?.imageAt; },
  };
}
