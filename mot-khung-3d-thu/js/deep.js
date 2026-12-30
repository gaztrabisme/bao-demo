// The fourth depth, "Hậu trường": seven stops on the one picture. The words, numbers and controls are those of the seven
// chapters (../../hau-truong/js), each lent the big map, the chart and the globe instead of a page of its own.
//
//   const under = mountDeep(page);             // see the end of this file for what `page` gives
//   if (under.at(stop)) { ...the page lays itself out...; under.travel(); }   // stop 1 to 7, or 0: up and out of this depth
//   under.setPlace(); under.resize(); under.destroy(); under.busy();
//   if (under.before()) scene.draw(...);       // in each picture: does the painting have to be drawn at all?
//   under.draw(dt);                            // right after scene.draw, in the same picture
//   under.camera(clear); under.clear(clear); under.fit();   // while the page lays itself out
import { h } from '../../js/dom.js';
import { mercY, clamp } from '../../js/sea/geo.js';
import { paintBoard } from '../../js/sea/ground.js';
import { W } from '../../js/words.js';
import { clock } from '../../js/clock.js';
import * as numbers from '../../hau-truong/js/data.js';
import { fmt } from '../../hau-truong/js/fmt.js';
import { coldByte } from '../../hau-truong/js/image-picture.js';
import { kind } from '../../hau-truong/js/kind.js';
import { NOT_INPUT } from '../../hau-truong/js/not-input.js';
import { C, fill } from '../../mot-khung/js/copy.js';
import { Globe } from './globe.js';
import { Photo } from './photo.js';
import { Marks } from './marks.js';
import { scaleOf } from '../../hau-truong/js/field.js';
import { latOf } from './bend.js';
import { W3 } from './words-missing.js';

export const STOPS = ['Con mắt trên cao', 'Đọc bức ảnh', 'Điểm xuất phát', '64 kịch bản', 'Luật đếm', 'Sai ở đâu', 'Phòng máy'];
const WAIT = 'Đang mở…'; // these three are of hau-truong/js/main.js and image.js
const FAILED = ['Chưa lấy được phần này.', 'Thử lại'];
const [NOT_USED, ...WHY_NOT_USED] = NOT_INPUT.split(/(?<=\.) /);
const still = Boolean(window.still); // the public copy: made-up numbers, no server, a clock that stands still
const method = () => (still ? h('p', { class: 'fine method', test: 'method' }, W3.method_real) : null);
const why = () => h('p', {}, still && `${W3.method_real} `, WHY_NOT_USED.join(' ')); // "it starts from ..." is said of the model, never of made-up numbers
const CHARTED = new Set([4, 5, 6, 7]);
const rect = (e) => e.getBoundingClientRect();
const soft = (t, a, b) => { const v = clamp((t - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };

const sheet = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('../css/deep.css', import.meta.url).href });
const dressed = new Promise((done) => { sheet.onload = sheet.onerror = done; });
document.head.append(sheet);
await dressed; // nothing of this depth is on the page before its style is

export function mountDeep(page) {
  const { scene, chart, reduced, wide, short } = page;
  let stop = 0; // 0: not here
  let gone = false;
  const slim = () => !wide.matches;
  const ceiling = () => page.labelHigh() + (slim() || short.matches ? page.said().offsetHeight + 8 : 0); // under the slim line of a phone

  // ---------------------------------------------------------------------------------------------- the row and the side
  const keys = STOPS.map((name, i) => h('button', { type: 'button', test: `stop-${i + 1}`, 'aria-pressed': 'false', onclick: () => press(i + 1) }, name));
  const row = h('div', { class: 'stops', role: 'group', 'aria-label': page.name }, keys);
  const rooms = STOPS.map((_, i) => h('div', { class: `room room-${i + 1}`, hidden: true }, h('p', { class: 'fine' }, WAIT)));
  const roll = h('div', { class: 'roll', tabindex: '-1' }, rooms);
  const el = h('div', { class: 'side under u3', test: 'under' }, page.grip(), roll);
  const layer = h('div', { class: 'u3 on-map' }); // what lies on the picture itself: names of the satellite, the cross, the letters A and B
  const line = h('div', { class: 'u3 strip', hidden: true }); // where the chart stands at the other stops
  const legend = h('div', { class: 'u3 legend', hidden: true });
  const shade = h('div', { class: 'shade', 'aria-hidden': 'true' }, h('i', {}), h('i', {})); // under the words while the Earth moves behind them
  scene.el.append(layer);
  scene.el.insertBefore(shade, scene.names);
  page.main.append(el, line, legend);
  page.foot.prepend(row);
  roll.addEventListener('toggle', (e) => { // one fold is open at a time
    if (e.target.open) for (const d of e.target.parentElement.querySelectorAll(':scope > details[open]')) if (d !== e.target) d.open = false;
    if (e.target.open && slim()) page.raise(true);
    fit();
    if (e.target.open) e.target.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'instant' : 'smooth' });
  }, true);
  const fold = (title, ...what) => h('details', { class: 'fold' }, h('summary', {}, title), h('div', {}, what));
  const KIND = kind(page.example ? 'example' : 'model').textContent;
  const real = (of) => { // in an example: the picture is real, the storm is not in it
    const t = of ?? ctx.satellite?.frames?.at(-1)?.start;
    return page.example && t ? h('p', { class: 'real-one', test: 'real-picture' }, fill(W3.real_picture, { D: `${fmt.date(t)}/${fmt.parts(t).y}` })) : null;
  };
  const unused = () => h('p', { class: 'fine unused', test: 'not-input' }, h('b', {}, NOT_USED));

  // ---------------------------------------------------------------------------------------------- what the chapters are given
  const asPlace = () => page.place();
  const ctx = {
    scenario: numbers.scenario, example: page.example, vidu: numbers.vidu, province: asPlace(), guessed: false, satellite: null,
    get overview() { return page.answer() && { answer: page.answer() }; },
    get reducedMotion() { return reduced(); },
    bytes: numbers.bytes, coast: numbers.coast(), fmt, h,
    byteToValue: (v, unit) => numbers.byteToValue(v, unit, ctx.satellite?.scale ?? numbers.SCALE),
  };
  ctx.coast.catch(() => {});
  const mounted = {};
  const opening = {};
  const lent = (lend) => Object.create(Object.getPrototypeOf(ctx), { ...Object.getOwnPropertyDescriptors(ctx), lend: { value: lend }, province: { get: () => ctx.province }, satellite: { get: () => ctx.satellite } });

  function open(n) { // -> the chapter of this stop, made once
    return (opening[n] ??= MAKE[n]().then((m) => { if (gone) { m?.destroy?.(); return null; } mounted[n] = m; if (m && m.place && m.place !== ctx.province.id) m.setProvince?.(ctx.province); fit(); requestAnimationFrame(() => { if (stop === n && !gone) page.place_(); }); return m; }).catch((e) => {
      console.warn(e);
      opening[n] = null;
      rooms[n - 1].replaceChildren(h('p', {}, FAILED[0]), h('button', { type: 'button', class: 'key', onclick: () => { rooms[n - 1].replaceChildren(h('p', { class: 'fine' }, WAIT)); open(n).then(() => arrived()); } }, FAILED[1]));
      fit();
      return null;
    }));
  }
  const put = (n, ...nodes) => { rooms[n - 1].replaceChildren(...nodes.flat().filter(Boolean)); requestAnimationFrame(() => foresee(rooms[n - 1])); };
  // The drawings in closed folds are made for the width they will have, so that a fold opens with its picture in it.
  function foresee(room) { const w = Math.min(roll.clientWidth, el.clientWidth) - (slim() ? 36 : parseFloat(getComputedStyle(roll).paddingLeft) + parseFloat(getComputedStyle(roll).paddingRight)); if (w > 60) for (const e of room.querySelectorAll('details:not([open]) *')) if (e.redraw && !e.drawnFor) e.redraw(w); }
  const loose = () => h('div', {}); // a chapter that wants a section of its own gets one that is on no page
  const satellite = async () => { ctx.satellite ??= await numbers.satellite(); return ctx.satellite; };

  const MAKE = {
    // ---- 1. the satellite, on the globe that the map has become
    1: async () => {
      const { mountStage } = await import('../../hau-truong/js/stage.js');
      await satellite().catch(() => null);
      const brief = h('div', { class: 'brief', id: 'stage-says', 'aria-live': 'polite' });
      const more = fold(C.depth[1]);
      let flatly = null;
      let story = null;
      let title = '';
      const dull = () => put(1, flatly, fold(title, story));
      const m = await mountStage(loose(), lent({
        skies: globe?.skies ?? null, canvas: globe?.skies ? globe.canvas : undefined,
        on: () => stop === 1 && globe?.p === 1 && !globe.busy(),
        room: () => skyRoom(),
        taken: () => [page.say, el, page.foot, page.tools, page.label].filter((n) => n && getComputedStyle(n).visibility !== 'hidden'),
        tell(view, text, distance, parts) {
          const [first, ...rest] = text;
          const lead = h('p', { class: 'lead' }, first.firstChild);
          const photo = rest.find((p) => p.querySelector?.('[data-kind="photo"]')) ?? rest.at(-1);
          for (const b of photo.querySelectorAll('b')) if (page.example && b.textContent.includes('ảnh thật,')) b.remove(); // said once, with its day
          const others = [first, ...rest.filter((p) => p !== photo)];
          brief.replaceChildren(...[lead, real(), photo, unused(), view !== 'near' ? distance : null].filter(Boolean));
          more.lastChild.replaceChildren(...[...others, parts, why()].filter(Boolean));
          fit();
        },
        flat(pic, says, list) { layer.replaceChildren(pic); flatly = [says, real(), unused(), fold(C.depth[1], why(), list)]; page.root.dataset.flat = ''; if (story) { dull(); fit(); } },
      }));
      story = m.parts.notes;
      const head = story.querySelector('h3');
      title = head.textContent;
      head.remove();
      if (flatly) { dull(); return m; }
      layer.append(m.parts.sky);
      put(1, m.parts.views, m.parts.slip, h('div', { class: 'rest' }, brief, m.parts.tools), more, fold(title, story));
      new MutationObserver(() => { fit(); if (!m.parts.slip.hidden) roll.scrollTop = 0; }).observe(m.parts.slip, { attributes: true, childList: true });
      return m;
    },

    // ---- 2. the picture itself, over the flat map
    2: async () => {
      const [{ mountImage }, stageGeo] = await Promise.all([import('../../hau-truong/js/image.js'), import('../../hau-truong/js/stage-geo.js'), satellite()]);
      photo ??= new Photo(scene);
      ctx.coast.then((rings) => photo?.shore(rings)).catch(() => {});
      const box = loose();
      const m = await mountImage(box, lent({
        px: (lat, lon) => scene.px(lon, mercY(lat)),
        at: (x, y) => { const [a, b] = scene.map_(x, y); return [latOf(b), a]; },
        goal: (x, y) => [latOf(scene.goal.y + (innerHeight / 2 - y) / scene.goal.s), scene.goal.x + (x - innerWidth / 2) / scene.goal.s], // the same once the camera has come to rest
        free: () => (slim() ? [page.label.offsetHeight, 0, innerHeight - rect(el).top, 0] : [page.label.offsetHeight, 0, page.foot.offsetHeight, rect(el).right]),
        paint(what) {
          what.shot.level = coldByte(what.shot.channel, ctx.satellite.scale);
          photo.set(what);
          const said = rooms[1].querySelector('.real-one');
          if (page.example) { shotAt = what.shot.start; said?.replaceWith(real(shotAt)); } // another channel may be of another day
          const { newest, disk } = ctx.satellite;
          if (what.shot.channel === 'ir105' && what.shot.id === newest?.id && disk) {
            const id = `${what.shot.id} ir105`;
            if (photo.wide?.id !== id) ctx.bytes(newest.id, 'ir105', 'disk').then((b) => photo?.around(id, new stageGeo.Disk(disk), b, what.colours)).catch(() => {});
          }
        },
      }));
      const p = m.parts;
      for (const b of p?.cannot.querySelectorAll('b') ?? []) if (page.example && b.textContent.includes('ảnh thật,')) b.parentElement.remove();
      if (!p) { put(2, box); return m; }
      p.picture.classList.add('whole');
      layer.append(p.picture);
      p.ruler.querySelector('h3').remove();
      const cannot = p.cannot.querySelector('h3');
      cannot.remove();
      p.notes.querySelector('h3')?.remove();
      const correct = h('div', { class: 'keeps' }, p.notes);
      put(2, h('div', { class: 'now-read' }, p.reading, p.height), h('div', { class: 'said-of' }, p.when, real(shotAt), unused()),
        h('div', { class: 'of-channels' }, h('p', { class: 'fold-head' }, '12 trong 16 kênh vệ tinh, cùng một lúc'), p.row, h('p', { class: 'fine' }, '4 kênh ánh sáng nhìn thấy không được lưu ở đây.'), p.late, p.use, p.bar), p.play,
        fold('Cắt ngang qua mây', p.cutSays, p.cut), fold('Điều ảnh không nói', p.cannot), fold('Đọc cho đúng', correct, p.lens), fold(C.depth[1], p.fan, p.barSays, p.ruler.lastChild, why()));
      roll.addEventListener('toggle', () => m.redraw(), true);
      return m;
    },

    // ---- 3. what the calculation starts from: a thousand winds over the sea they come from, and the clock of this run
    3: async () => {
      const { mountStart } = await import('../../hau-truong/js/start.js');
      const box = loose();
      const m = mountStart(box, lent({}));
      const [lead, once] = box.querySelectorAll('.split .read')[0].children;
      const clocked = box.querySelector('.clocked');
      const used = [...box.querySelectorAll('.wide-right .read p')];
      const caption = box.querySelector('.wide-right figcaption');
      const timeline = clocked.querySelector('.timeline');
      const title = clocked.querySelector('h3');
      const clockBox = h('div', { class: 'clock-box' }, h('p', { class: 'strip-head' }, title.textContent), timeline);
      const clockFold = fold(title.textContent, clocked.querySelector('figcaption'), clocked.querySelector('p.small.read'));
      const settle = () => { if (wide.matches && !short.matches) { if (clockBox.parentElement !== line) line.append(clockBox); } else if (clockBox.parentElement !== clockFold.lastChild) clockFold.lastChild.prepend(clockBox); };
      settle();
      wide.addEventListener('change', settle);
      put(3, h('p', { class: 'lead' }, `${lead.textContent.split(/(?<=\.) /)[0]}`), method(), h('p', {}, once.textContent), clockFold,
        fold(box.querySelector('.wide-right h3').textContent, used, h('p', { class: 'fine' }, [...caption.childNodes].map((n) => n.cloneNode(true)))), fold(NOT_USED, why()), fold('Bản phân tích', lead));
      m.caption = caption;
      new ResizeObserver(() => { if (stop === 3 && !line.hidden) page.place_(); }).observe(line);
      return m;
    },

    // ---- 4. 64 small maps; the chosen one is the big map
    4: async () => {
      const { mountWeathers } = await import('../../hau-truong/js/weathers.js');
      const box = loose();
      const keyed = h('div', { class: 'small' });
      const own = h('p', { class: 'fine own-map', 'aria-live': 'polite' });
      let parts = null;
      const m = mountWeathers(box, lent({
        ready(p) {
          parts = p;
          const said = m_().parts;
          put(4, h('div', { class: 'tray-top' }, p.told, p.picks), method(), p.pane, h('div', { class: 'views-line' }, p.views, keyed), own,
            fold('Vì sao 64 lượt không giống nhau', said.read, said.why, said.nets, said.figure, h('p', { class: 'fine' }, '32 số ngẫu nhiên: mỗi lượt chạy, mỗi bước lại rút bộ mới; cả 24 lớp cùng được chỉnh theo. 24 lớp của mạng: mỗi điểm của lưới nhìn sang các điểm khác. Khí quyển 6 giờ sau (decoder): đưa lại vào đầu, lặp 60 bước là đủ 15 ngày.')) /* the wide drawing's own labels, which the column has no room for */,
            fold('Độ phân tán', h('p', { class: 'fine' }, p.lead), p.agree, p.spreadSays, p.spread), fold(KIND, h('p', {}, 'Đường cong nối những chỗ áp suất bằng nhau (đường đẳng áp, isobar).'), p.whence, p.six, p.table));
          m_().turn(Math.round(scene.t.v));
          if (stop === 4) { p.pane.hidden = false; const k = page.run() ?? p.start.k; page.setRun(k); m_().choose(k); }
          m_().look(view);
          queueMicrotask(() => { m_().fit(); fit(); });
        },
        chose(k) { if (stop === 4 && parts) page.setRun(k); tellMap(k); },
        scale: (v) => scales()[v], // the small maps wear the colours of the large one: one scale for both
        looks(v) { if (v === view) return; view = v; tellMap(page.run() ?? parts.start.k); if (stop === 4) page.relayer(); },
      }));
      const m_ = () => m;
      function tellMap(k) { keyed.replaceChildren(...page.keyOf(view === 'apart' ? 2 : 1), view === 'apart' ? '' : h('small', {}, 'thấp ← áp suất → cao')); own.replaceChildren(...[view === 'apart' ? [page.flat() ? '' : `${C.differ_line}. `, C.spread_note] : `${fill(C.one_run_note, { N: k + 1 })} ${C.pressure_note}`].flat()); }
      m.start = () => parts?.start.k;
      const set = m.setProvince;
      m.setProvince = (p) => { set(p); };
      const watch = new MutationObserver(() => { if (!parts || !m.parts.body.childElementCount) return; const t = m.parts.body.textContent; if (t && !m.parts.body.querySelector('.waiting')) { put(4, m.parts.body, method()); fit(); } });
      watch.observe(m.parts.body, { childList: true }); // no numbers, or a failure: the chapter's own words say so
      rooms[3].replaceChildren(...[m.parts.body, method()].filter(Boolean));
      m.stopped = () => watch.disconnect();
      return m;
    },

    // ---- 5. the rules, tried on the chart and the map
    5: async () => {
      const { mountRules } = await import('../../hau-truong/js/rules.js');
      const m = mountRules(loose(), lent({
        limits: () => limits,
        counted(r, tried = {}) { rule = r; limits = tried; page.address(); if (stop === 5) count(); if (!r) put(5, m.body); },
        laid(p) {
          p.luck.firstChild.remove();
          const title = p.centre.querySelector('b').textContent;
          put(5, p.slip, p.ours, h('div', { class: 'tries', id: 'thu-nguong' }, h('div', { class: 'tries-head' }, h('h3', {}, 'Thử đổi ngưỡng'), p.back), p.wrong, p.rows),
            fold(W3.questions, p.intro, p.asked, p.list), fold(W3.strokes, p.strokes, p.legend, p.counts), fold('Đây không phải toàn bộ sai số.', p.luck), fold(title, p.centre), fold(KIND, p.whence));
          fit();
        },
      }));
      return m;
    },

    // ---- 6. where it is wrong, each weakness shown where it lives
    6: async () => {
      const { mountDoubts } = await import('../../hau-truong/js/doubts.js');
      const box = loose();
      const m = mountDoubts(box, lent({}));
      const lead = box.querySelector(':scope > p');
      const SHOWN = ['strong', 'strong', 'cell', 'way'];
      const flaws = [...box.querySelectorAll('.flaw')].map((f, i) => {
        const [much, text, pic] = f.children;
        const d = h('details', { class: 'fold flaw-fold', 'data-shows': SHOWN[i] }, h('summary', {}, much, h('span', { class: 'flaw-name' }, text.querySelector('h3').textContent)), h('div', {}, [...text.children].slice(1), pic));
        return d;
      });
      const others = [...box.querySelectorAll('.more-flaws dl > div')].map((d) => fold(d.querySelector('dt').textContent, h('p', {}, ...d.querySelector('dd').childNodes)));
      const unmeasured = box.querySelector('.unmeasured');
      const drift = box.querySelector('.drift');
      const drifted = h('details', { class: 'fold', 'data-shows': 'drift' }, h('summary', {}, ''), h('div', {}, drift));
      const nameIt = () => { const t = drift.querySelector('h3'); if (t && t.textContent !== drifted.firstChild.textContent) drifted.firstChild.textContent = t.textContent; fit(); };
      new MutationObserver(nameIt).observe(drift, { childList: true });
      nameIt();
      const un = unmeasured.querySelector('h3');
      un.remove();
      put(6, lead, method(), [flaws[3], flaws[2], flaws[0], flaws[1]], !still && drifted, fold(un.textContent, unmeasured), others);
      rooms[5].addEventListener('toggle', (e) => { // what is opened is what the big picture shows
        const open_ = rooms[5].querySelector(':scope > details[open]');
        if (!e.target.open && open_) return;
        const next = open_?.dataset.shows ?? 'way';
        if (next !== flaw) { flaw = next; showFlaw(); tellLegend(); } page.place_();
      }, true);
      return m;
    },

    // ---- 7. the engine room; the painting laid open to its numbers
    7: async () => {
      const { mountEngine } = await import('../../hau-truong/js/engine.js');
      const box = loose();
      const m = mountEngine(box, lent({}));
      const book = box.querySelector('.engine > div');
      const credits = box.querySelector('.credits');
      const asks = box.querySelector('.ask-it');
      const [c, a] = [credits, asks].map((x) => { const t = x.querySelector('h3'); t.remove(); return t.textContent; });
      const store = h('div', {});
      const kept = fold('Đang giữ trong máy', store);
      const tidy = () => { const t = book.querySelector('.store'); if (t) { store.replaceChildren(t); t.querySelector('caption')?.remove(); } book.querySelector('h3')?.remove(); fit(); };
      new MutationObserver(tidy).observe(book, { childList: true });
      tidy();
      put(7, still && h('p', { class: 'method', test: 'method' }, W3.method_real), book, kept, !still && fold(a, asks), fold(c, credits));
      return m;
    },
  };

  // ---------------------------------------------------------------------------------------------- the globe
  let globe = null;
  let photo = null;
  let shotAt = null;
  let flat = false;
  const BOARD = { x: 113, y: 16.2, w: 40, h: 36, s: 30 };
  function skyRoom() { // top, right, bottom, left of the window that the words take
    if (slim()) return [ceiling() + 6, 0, innerHeight - rect(el).top + (page.up() ? 0 : 4), 0];
    const left = rect(el).right;
    return [page.labelHigh(), 0, page.foot.offsetHeight, short.matches ? left : left - 10];
  }
  // Where the sky is drawn (scene.sky: ground, wind and cloud in one picture), it goes on living while the map becomes a globe:
  // it is painted for the part of the map that is in sight, and the globe takes it in the same picture. The graphics card keeps nothing.
  const none = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
  let lentSky = null;
  let painted = false;
  function lendSky() {
    const { sky } = scene;
    if (!sky || sky === lentSky) return;
    lentSky = sky;
    const own = Object.getPrototypeOf(sky);
    sky.camera = (cam, ...size) => own.camera.call(sky, globe?.wants ?? cam, ...size);
    sky.draw = (dt) => { const did = own.draw.call(sky, dt); painted ||= did; return did; };
  }
  function returnSky() { if (lentSky) { delete lentSky.camera; delete lentSky.draw; lentSky = null; } }
  function heaven(force) {
    if (force) { scene.sky.snapshot(); painted = true; }
    const fresh = painted;
    painted = false;
    return { live: true, fresh, cam: scene.sky.cam, shot: scene.sky.canvas, over: scene.over, overCam: scene.cam, moving: scene.t.moving || scene.cx.moving };
  }
  function makeGlobe() {
    globe = new Globe({
      host: scene.el, before: shade, calm: reduced, room: () => skyRoom(),
      painting: (force) => (scene.skyOn && scene.sky ? heaven(force)
        : { cam: scene.cam, ink: scene.strong.v, shot: scene.mix.canvas, strokes: scene.kind === 'wind' ? scene.brush.canvas : none, over: scene.over, changed: false }),
      board: () => { const [w, hi] = [BOARD.w * BOARD.s, BOARD.h * BOARD.s]; const cam = { x: BOARD.x, y: BOARD.y, s: BOARD.s }; return { canvas: paintBoard(scene.coast, scene.view(cam, w, hi, 1)), cam, w, h: hi }; },
      onMove: moved, onRest: rested,
    });
    globe.onLost = () => { flat = true; page.root.dataset.flat = ''; };
    return globe;
  }
  // everything that this stop shows when it opens: the page waits for it before it lets the reader in
  async function ready(n) {
    if (n !== 1) { await open(n); return; }
    await prepare();
    await open(1);
  }
  const made = (n) => Boolean(mounted[n]) && (n !== 1 || flat || Boolean(globe?.skies));
  let pressed = 0;
  async function press(n) { // a key of the row: the chapter comes with the movement, not after it
    if (n === stop || !stop) return;
    pressed = n;
    if (!made(n)) {
      keys.forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === n)));
      await Promise.race([ready(n), new Promise((r) => setTimeout(r, 2500))]);
      if (gone || !stop || pressed !== n) return;
    }
    pressed = 0;
    if (n !== stop) page.goStop(n);
  }
  let warm = null;
  const prepare = () => (warm ??= (async () => { // asked for: by pressing the key of this depth, or only by pointing at it
    await dressed;
    await satellite().catch(() => null);
    if (gone || flat) return;
    const g = globe ?? makeGlobe();
    const p = ctx.province;
    try { await g.prepare(scene.goal, { lat: p.lat, lon: p.lon }); } catch (e) { console.warn(e); g.destroy(); globe = null; flat = true; }
  })());

  function moved({ p, e, home, house }) {
    page.root.dataset.sky = p > 0 ? 'on' : '';
    if (!p) delete page.root.dataset.sky;
    scene.veil.canvas.style.opacity = p >= 1 ? 0 : 1 - soft(e, 0.03, 0.2) || 0;
    const c = page.free();
    const air = soft(e, 0.01, 0.09);
    shade.style.opacity = p > 0 ? air : 0;
    if (c) { shade.style.setProperty('--side', `${c.left > 200 ? c.left + (stop ? 56 : 6) : 0}px`); shade.style.setProperty('--low', `${Math.max(c.bottom, page.foot.offsetHeight)}px`); }
    if (home && p > 0) {
      const size = scene.w >= 900 ? 58 : 40;
      Object.assign(scene.house.style, { transform: `translate(${home[0] - size / 2}px,${home[1] - size * 0.6}px) scale(${1 - 0.62 * soft(e, 0.02, 0.5)})`, transformOrigin: '50% 60%', opacity: scene.hon.v * house * (c ? 1 - air * (1 - soft(Math.min(home[1] - c.top + 40, innerHeight - c.bottom - home[1] + 30, home[0] - (c.left > 200 ? c.left - 40 : -40)), 0, 24)) : 1) }); // never over the words
    }
    if (!p) { scene.house.style.transformOrigin = ''; scene.dirty = scene.veilDirty = true; }
  }
  function rested(to) {
    scene.veil.canvas.style.opacity = to ? 0 : '';
    if (to) { if (stop === 1) arrived(); return; }
    if (!stop) free();
  }
  function free() { // the reader has left this depth: the graphics card gets its memory back
    mounted[1]?.destroy?.();
    mounted[2]?.destroy?.();
    globe?.destroy();
    returnSky();
    photo?.destroy();
    globe = photo = warm = null;
    for (const n of [1, 2]) { delete mounted[n]; opening[n] = null; rooms[n - 1].replaceChildren(h('p', { class: 'fine' }, WAIT)); }
    layer.replaceChildren();
    shade.style.opacity = 0;
    scene.veil.canvas.style.opacity = '';
    delete page.root.dataset.sky;
    scene.dirty = scene.veilDirty = true;
  }

  // ---------------------------------------------------------------------------------------------- going from stop to stop
  let rule = null;
  let flaw = 'way';
  const before = {}; // what the chart and the map showed before a stop took them
  const marks = new Marks(scene, { place: asPlace, chart, living: () => clock.moving, free: isFree });
  function isFree(x, y, dx = 0, dy = 0) {
    const c = page.free();
    for (const e of [legend, page.tools]) { const r = rect(e); if (r.width && x + dx > r.left && x - dx < r.right && y + dy > r.top && y - dy < r.bottom) return false; }
    return c && x - dx > c.left - 6 && x + dx < innerWidth - 6 && y - dy > Math.max(c.top - 36, ceiling() + 3) && y + dy < innerHeight - c.bottom + 4 && !(page.up() && slim() && y + dy > sheetTop());
  }
  function count() { page.count(rule && !rule.sameAsOurs ? rule.counted : null); marks.rule = rule?.members ? rule : null; marks.again(); }
  const sheetTop = () => innerHeight - page.foot.offsetHeight - (parseFloat(el.style.getPropertyValue('--sheet')) || 0);
  const drawPaths = () => { if (stop === 6) scene.pathsOn.set(flaw === 'cell' || flaw === 'drift' ? 0 : 1, { ms: 500 }); };
  // the colours of the large map (khung.css, [data-k]): pressure, and how far the runs lie apart
  const SCALES = {
    value: [970, 1010, [[0, '#2a0b07'], [0.44, '#7d2c17'], [0.76, '#8e6530'], [0.95, '#4f6040'], [1, '#1b4d44']]], apart: [0, 10, [[0, '#0a211d'], [0.2, '#2f3a2a'], [0.4, '#5f6248'], [0.7, '#a69c73'], [1, '#e3d9b2']]],
    flat: { value: [992, 1014, [[0, '#f0a03a'], [0.4, '#b8381a'], [0.7, '#5b1a10'], [1, '#0c2022']]], apart: [0, 6, [[0, '#2a140b'], [1, '#f1e5c8']]] },
  };
  let made_ = null;
  function scales() {
    const dull_ = page.flat();
    if (!made_ || made_.dull_ !== dull_) { const of = dull_ ? SCALES.flat : SCALES; made_ = { dull_, value: scaleOf(...of.value), apart: scaleOf(...of.apart) }; }
    return made_;
  }
  function showFlaw() {
    drawPaths(); marks.flaw = flaw; marks.held = null; marks.again(); page.setOlder(flaw === 'drift' && stop === 6 && !slim()); }
  const centre = () => { if (stop) row.scrollTo({ left: keys[stop - 1].offsetLeft + keys[stop - 1].offsetWidth / 2 - row.clientWidth / 2, behavior: reduced() ? 'instant' : 'smooth' }); };
  dressed.then(() => setTimeout(centre, 60));
  const lettered = () => fit(); // the letters have come: the lines are other lines
  document.fonts?.addEventListener('loadingdone', lettered);
  const grown = new ResizeObserver(() => { if (stop) { foresee(rooms[stop - 1]); fit(); } }); // what a chapter writes later counts too
  for (const r of rooms) grown.observe(r);
  function lay(was) { // what the map, the chart and the row show at this stop
    keys.forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === stop)));
    rooms.forEach((r, i) => { r.hidden = i + 1 !== stop; });
    for (const d of rooms[stop - 1]?.querySelectorAll(':scope > details[open]') ?? []) if (stop !== was) d.open = false;
    roll.scrollTop = 0;
    centre();
    if (stop === 4 && was !== 4) { before.run = page.run(); const k = mounted[4]?.start(); if (k !== undefined) page.setRun(before.run ?? k); }
    if (stop !== 4 && was === 4) page.setRun(before.run ?? null);
    if (was === 5 && stop !== 5) page.count(null);
    if (stop === 5) count();
    if (was === 6 && stop !== 6) { page.setOlder(false); flaw = 'way'; }
    marks.held = null;
    marks.show(stop);
    if (stop === 6) showFlaw();
    line.hidden = stop !== 3 || slim() || short.matches;
    if (stop && !reduced()) rooms[stop - 1].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, delay: was ? 0 : 120, fill: 'backwards' });
    tellLegend();
  }
  function tellLegend() {
    const what = stop === 3 ? [...(mounted[3]?.caption?.childNodes ?? [])].map((n) => n.cloneNode(true))
      : stop === 6 && flaw === 'cell' ? [kind('drawing'), ' đúng tỉ lệ']
        : stop === 7 && scene.kind === 'wind' ? [W3.numbers_here] : [];
    if (stop === 3 && (slim() || short.matches) && what.length) { const t = what.at(-1); t.textContent = t.textContent.split(/(?<=\.) /)[0]; } // a phone: the first sentence, all of it in the fold
    const was = legend.offsetHeight;
    legend.replaceChildren(...what);
    legend.hidden = !what.length;
    if (slim() && legend.offsetHeight !== was) queueMicrotask(() => { if (stop && !gone) page.place_(); }); // the map stands clear of it
  }
  let view = 'value'; // chapter 4: pressure, or how far the runs lie apart
  let limits = {}; // chapter 5: those the reader has moved
  let wait = false; // on the way to a stop, or waiting for its chapter
  function arrived(n = stop) { // the picture of this stop is there: its chapter takes the reader's hands
    if (!stop || stop !== n || gone) return;
    if (n !== 1 && aloft()) { requestAnimationFrame(() => arrived(n)); return; } // the globe is still on its way down: no names over it yet
    if (stop === 1) open(1).then((m) => { if (stop !== 1) return; wait = false; page.root.dataset.at = '1'; if (m && !flat) m.arrive?.(); fit(); });
    else { wait = false; page.root.dataset.at = String(stop); }
    const next = stop % 7 + 1;
    clearTimeout(soon);
    soon = setTimeout(() => { if (stop && !gone && !globe?.busy() && !scene.moving) ahead(next, stop); }, 1200); // the other stops are made while this one is read, the next one first
  }
  let soon = 0;
  async function ahead(n, at_) {
    for (let k = 0; k < 6; k++, n = n % 7 + 1) {
      while (globe?.busy() || scene.moving || pressed) { await new Promise((r) => setTimeout(r, 300)); if (stop !== at_ || gone) return; }
      if (n !== 1) await open(n);
      await new Promise((r) => setTimeout(r, 2500)); // one at a time, so that a key pressed meanwhile finds free hands
      await new Promise((r) => (window.requestIdleCallback ?? setTimeout)(r));
      if (stop !== at_ || gone) return;
    }
  }
  const bare = (a, b) => (a === 2 || b === 2) && Boolean(photo?.cut); // between the picture and the globe there is no painting

  let came = 0;
  function at(n) { // -> is this another stop? The state only; the page then lays itself out, and `travel` sets out
    pressed = 0;
    if (n === stop) return false;
    came = stop;
    stop = n;
    delete page.root.dataset.at;
    if (n) page.root.dataset.stop = n; else { delete page.root.dataset.stop; delete page.root.dataset.flat; }
    if (!came) { ctx.province = asPlace(); rule = null; for (const m of Object.values(mounted)) m?.setProvince?.(ctx.province); }
    if (came === 1) mounted[1]?.rest?.();
    lay(came);
    fit();
    return true;
  }
  const land = () => { if (globe.p === 1) page.settle(); }; // from the height the map can be set right at once; half way it glides there, and the globe comes down where it is
  const aloft = () => Boolean(globe && (globe.p > 0 || globe.busy()));
  async function travel() {
    const [n, from] = [stop, came];
    if (!n) { // up to the depths above
      wait = false;
      if (aloft()) { photo?.show(false, { now: true }); land(); globe.leave({ camera: scene.cam }); return; }
      photo?.show(false, { from: page.touch() });
      setTimeout(() => { if (!stop) free(); }, reduced() ? 50 : 1000);
      return;
    }
    wait = true;
    if (n !== 1) {
      const flying = aloft();
      if (flying && !mounted[n]) { // made before the move sets out, so that nothing holds it up on the way
        await Promise.race([open(n), new Promise((r) => setTimeout(r, 900))]);
        if (stop !== n || gone) return;
      }
      const known = Boolean(photo?.cut);
      if (flying) {
        photo?.show(n === 2 && known, { now: true });
        land();
        if (n === 2 && known) { photo.draw(scene.cam); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); if (stop !== n || gone) return; } // the large picture is drawn once under the globe before it sets out
        globe.leave({ camera: scene.cam, bare: bare(from, n) });
      }
      const m = await open(n);
      if (stop !== n || gone) return;
      if (n === 2) { photo?.show(true, { from: page.touch(), now: flying && known }); m?.moved?.(); m?.redraw?.(); } else photo?.show(false, { from: page.touch() });
      if (n === 4 && m) { if (page.run() === null && m.start() !== undefined) page.setRun(m.start()); m.fit(); }
      tellLegend();
      page.place_();
      if (n === 2) { m?.redraw?.(); m?.settled?.(); }
      arrived();
      return;
    }
    const slow = setTimeout(() => page.late(true), 250);
    await prepare();
    if (stop === 1 && !gone) await open(1);
    clearTimeout(slow);
    page.late(false);
    if (stop !== 1 || gone) return;
    if (flat || !globe?.skies) { flat = true; page.root.dataset.flat = ''; arrived(); return; }
    const p = ctx.province;
    globe.enter(scene.cam, { lat: p.lat, lon: p.lon }, { bare: from === 2 && bare(from, 1) });
  }

  // ---------------------------------------------------------------------------------------------- the page lays itself out
  const boxed = (must, clear, most) => { // the part of the map that must be seen, in the middle of what the words leave free
    const [x0, x1, y0, y1] = [0, 1].flatMap((k) => [Math.min(...must.map((p) => p[k])), Math.max(...must.map((p) => p[k]))]);
    const s = Math.min((innerWidth - clear.left - clear.right) / (x1 - x0), (innerHeight - clear.top - clear.bottom) / (y1 - y0), most);
    return { s, x: (x0 + x1) / 2 + (clear.right - clear.left) / 2 / s, y: (y0 + y1) / 2 + (clear.top - clear.bottom) / 2 / s };
  };
  const sea = (n) => (slim() ? [[102, mercY(7.5)], [116.5, mercY(23)]] : [[100, mercY(6)], [121 + n, mercY(23.4)]]);
  function camera(clear) { // null: as in the depth above
    const p = ctx.province;
    const [x, y] = [p.lon, mercY(p.lat)];
    if (stop === 1) return scene.goal;
    if (stop === 2) return boxed(slim() ? [[99.5, mercY(5.5)], [122, mercY(24.5)]] : [[98.6, mercY(4.6)], [125.4, mercY(25.6)]], clear, 60);
    if (stop === 3 || stop === 7) return boxed(sea(stop === 3 ? 4 : 0), clear, 60); // the whole country, from Hà Giang to Cà Mau
    if (stop === 5) { const r = 4.9; return boxed([[x - r, y - r], [x + r + (slim() ? 1.7 : 0), y + r]], clear, 60); } // on a phone the islands' name comes into the picture whole
    if (stop === 6) {
      const [lat, lon] = marks.held ??= marks.centre(scene.t.v);
      if (flaw === 'cell') { const r = 0.62; return boxed([[lon - r * 1.1, mercY(lat) - r], [lon + r, mercY(lat) + r]], clear, 420); }
      if (flaw === 'way') { const r = 5; return boxed([[lon - r, mercY(lat) - r], [lon + r, mercY(lat) + r], ...(short.matches ? [[x, y + 1.8]] : [])], clear, 60); } // on a low window the house stays whole
    }
    return null;
  }
  const hidesChart = () => stop > 0 && (!CHARTED.has(stop) || (stop === 7 && (slim() || short.matches)));
  function clear(c, now) { // the parts of the window that the words take
    const foot = page.foot.offsetHeight;
    if (slim()) { c.top = ceiling() + 12 + ((stop === 3 || stop === 7) && !legend.hidden ? legend.offsetHeight + 14 : 0); c.bottom = innerHeight - (page.up() ? (stop === 4 || stop === 6 ? sheetTop() : innerHeight - foot - lowSheet) : CHARTED.has(stop) && stop !== 7 ? rect(page.box).top : innerHeight - foot - lowSheet) + 8; if (stop === 2) c.left = c.right = 0; if (CHARTED.has(stop) && stop !== 7) scene.sheet.bottom.set(innerHeight - rect(page.box).top + 6, { now }); } else {
      c.left = rect(el).right + (short.matches ? 14 : 24);
      c.right = short.matches ? 14 : 30;
      c.bottom = foot + (hidesChart() ? 12 : page.box.offsetHeight + 8);
      if (stop === 3 && !line.hidden) { c.bottom = foot + line.offsetHeight + 24; scene.sheet.bottom.set(c.bottom - 8, { now }); }
      c.top = page.labelHigh() + (short.matches ? 12 : 24);
    }
    return c;
  }
  // How much of the text is shown: whole lines and whole pieces only.
  function whole(room) {
    const top = rect(roll).top - roll.scrollTop;
    let end = 0;
    for (const e of roll.querySelectorAll('p:not(.fold-head), h3, summary, .key, .reading, li, .channels, .tray, .limit, svg, .bar-ticks, dd, tr')) {
      if (e.tagName !== 'SUMMARY' && e.closest('details:not([open])')) continue; // what a closed fold holds has a place too, unseen
      const r = rect(e);
      if (!r.height) continue; // not shown
      if (r.bottom - top <= room) end = Math.max(end, r.bottom - top);
      else if (e.tagName === 'P' && r.top - top < room) { // a long text: its whole lines
        const line = parseFloat(getComputedStyle(e).lineHeight);
        if (line) end = Math.max(end, r.top - top + Math.floor((room - r.top + top) / line) * line - 3); // the marks above the capitals of the next line stand high
      }
    }
    return Math.ceil(end > room * 0.5 ? end : room);
  }
  let asked = 0;
  let lowSheet = 0;
  let wasUp = false;
  function fit() { cancelAnimationFrame(asked); asked = requestAnimationFrame(() => { if (stop && !gone) { fitNow(); } }); fitNow(); }
  function fitNow() {
    if (!stop) return;
    const hi = innerHeight;
    const foot = page.foot.offsetHeight;
    const chrome = rect(roll).top - rect(el).top;
    page.root.style.setProperty('--line', `${ceiling() - page.labelHigh()}px`);
    if (!slim()) {
      const from = short.matches ? ceiling() + 8 : Math.round(rect(page.said()).bottom + 14);
      page.root.style.setProperty('--side-top', `${from}px`);
      const most = Math.max(60, hi - foot - from - 10);
      roll.style.height = `${roll.scrollHeight > most + 6 ? whole(most) : most}px`;
    } else {
      const room = rooms[stop - 1];
      const charted = CHARTED.has(stop) && stop !== 7;
      const most = Math.min(charted ? 104 : stop === 1 && page.example ? 226 : stop === 2 ? 178 : stop === 1 ? 192 : 168, hi * (charted ? 0.17 : stop === 1 && page.example ? 0.34 : 0.29));
      const peek = room.childElementCount ? Math.max(64, whole(most)) : 90;
      page.peek(peek + chrome + 8);
      if (lowSheet !== peek + chrome + 8) { lowSheet = peek + chrome + 8; queueMicrotask(() => { if (stop && !gone) page.place_(); }); } // the map stands over the words: other words, another view
      if (page.up() !== wasUp) { wasUp = page.up(); if (stop === 4 || stop === 6) queueMicrotask(() => page.place_()); } // the map makes itself small over the open sheet, and large again
      const h_ = page.up() ? Math.min(roll.scrollHeight, hi - ceiling() - foot - chrome - Math.max(96, hi * ({ 4: 0.31, 6: 0.36 }[stop] ?? 0.2))) : peek;
      roll.style.height = `${h_}px`;
      el.style.setProperty('--sheet', page.up() ? `${h_ + chrome + 10}px` : 'var(--peek)');
    }
    el.classList.toggle('more', roll.scrollHeight > roll.offsetHeight + 6);
    if (stop === 1 && mounted[1]?.room && globe?.p === 1) mounted[1].room();
  }

  let camWas = '';
  let step = -1;
  return {
    el, row, roll, stop: () => stop, globe: () => globe, prepare, name: (n) => STOPS[n - 1],
    at, travel, camera, clear, fit, ready, made,
    busy: () => wait || pressed > 0 || Boolean(globe?.busy()) || Boolean(stop === 1 && mounted[1]?.flying?.()) || Boolean(photo?.on.moving),
    hidesChart,
    apart: () => view === 'apart',
    chosen: () => view === 'apart' || page.run() !== mounted[4]?.start?.(), // another run than the one the chapter opens with
    tail: () => (stop === 5 && Object.keys(limits).length ? `/${Object.entries(limits).map(([k, v]) => `${k}=${v}`).join(',')}` : stop === 4 && view === 'apart' ? '/khac' : ''),
    asked(v) { // what the address says of a chapter
      if (v.stop === 4) { const to = v.apart ? 'apart' : 'value'; if (mounted[4]?.look) mounted[4].look(to); if (view !== to) { view = to; page.relayer(); } }
      if (v.stop === 5) { limits = v.limits ?? {}; mounted[5]?.limits?.(limits); }
    },
    earth: () => (stop === 1 && globe?.p === 1 && !globe.busy() ? mounted[1]?.seen?.() ?? null : null), // for a check of the page
    run(k) { if (stop === 4 && k !== null) mounted[4]?.choose(k); marks.again(); }, // chosen on the chart
    older: () => flaw === 'drift',
    setPlace() { // the answer of another place, or of a newer run, is on the page
      numbers.forget(ctx.province.id);
      ctx.province = asPlace();
      rule = null;
      marks.rule = null;
      marks.held = null;
      globe?.skies?.setHome(ctx.province);
      for (const m of Object.values(mounted)) m?.setProvince?.(ctx.province);
      if (stop === 6) showFlaw();
    },
    before(dt) {
      if (!globe) return true;
      if (scene.skyOn) lendSky();
      globe.step(dt, scene.cam);
      if (globe.p === 0) return true;
      if (globe.p === 1 && !globe.busy()) return false;
      if (!clock.moving) scene.dirty = true; // the strokes' canvas keeps nothing: painted in the picture in which the globe takes it
      return globe.needsPainting;
    },
    draw(dt) {
      const cam = scene.cam;
      photo?.draw(cam);
      globe?.draw();
      const t = scene.t.v;
      marks.draw(dt, cam, t);
      if (stop === 4 && Math.round(t) !== step) { step = Math.round(t); mounted[4]?.turn(step); }
      const key = `${cam.x} ${cam.y} ${cam.s} ${scene.w} ${scene.h}`;
      if (key !== camWas) { camWas = key; if (stop === 2) mounted[2]?.moved?.(); }
    },
    resize() { if (!stop) { globe?.resize(); return; } fit(); globe?.resize(); mounted[1]?.room?.(); camWas = ''; marks.again(); if (photo) photo.dirty = true; line.hidden = stop !== 3 || slim() || short.matches; mounted[4]?.fit(); },
    destroy() { gone = true; document.fonts?.removeEventListener('loadingdone', lettered); grown.disconnect(); free(); marks.destroy(); for (const n of [el, row, layer, shade, line, legend, sheet]) n.remove(); },
  };
}
