// Chapter 1: the eye in the sky. The scene, the names on it, the reader's hands, and what stands in when there is no 3D.
// `ctx.lend` (the living map, ../../mot-khung-3d-thu/js/deep.js) lends a scene that is there already: then its picture is
// the whole window, the parts of this chapter are given back in `parts`, and the lender puts them where they belong.
import { h } from './data.js';
import { kind } from './kind.js';
import { HOW, MIRROR, MODEL, NO_DISH, ORDER, PARTS, SKINS, VIEWS } from './stage-words.js';
import { Disk, HIMAWARI, look, onOrbit } from './stage-geo.js';
import { table } from './image-palette.js';
import { ISLES } from './image-words.js';
import { drawnSatellite, flatDisk, s } from './stage-flat.js';
import { Board, EARTH, LINE, SATELLITE, TEXT, away, beside, round } from './stage-names.js';
import { lightTime, story } from './stage-log.js';

const NB = '\u00a0';
const FRAME = 1000 / 30;
// The numbers of the file, for the day when there is no picture to read them from (L9).
const USUAL = { size: 1375, step: 4, cfac: 20425338.9, lfac: -20425338.9, coff: 2750.5, loff: 2750.5, sub_longitude: (128.2 * Math.PI) / 180, nominal_satellite_height: 42164000, earth_equatorial_radius: 6378137, earth_polar_radius: 6356752.3 };

export async function mountStage(el, ctx) {
  const { fmt } = ctx;
  const newest = ctx.satellite?.newest ?? null;
  const disk = new Disk(ctx.satellite?.disk ?? USUAL);
  const taken = newest ? new Date((Date.parse(newest.start) + Date.parse(newest.end)) / 2) : new Date();
  const { lend } = ctx;
  let view = lend ? 'overview' : 'near';
  let part = null;
  let gone = false;
  let picture = lend?.skies ? (newest ? (lend.skies.id ? 'there' : 'failed') : 'none') : newest ? 'coming' : 'none'; // the photograph on the globe: 'coming', 'there', 'failed', or 'none' to be had
  let touched = false; // has the reader turned it yet?

  // ---- the page around the scene
  const canvas = lend?.canvas ?? h('canvas', { class: 'sky' });
  for (const [k, v] of Object.entries({ tabindex: '0', role: 'application', 'aria-describedby': 'stage-says' })) canvas.setAttribute(k, v);
  canvas.removeAttribute('aria-hidden');
  const wires = s('svg', { class: 'wires', 'aria-hidden': 'true' });
  const names = h('div', { class: 'names' });
  const tabs = VIEWS.map(([id, name]) => h('button', { type: 'button', class: 'key', 'aria-pressed': String(id === view), onclick: () => show(id) }, name));
  const views = h('div', { class: 'stage-views', role: 'group', 'aria-label': 'Góc nhìn' }, tabs);
  const $hint = h('span', { class: 'hint', 'aria-hidden': 'true' }, 'Kéo để xoay');
  const $scan = h('button', { type: 'button', class: 'key', onclick: () => (skies?.scan && skies.scan.t < 1 ? endScan() : startScan()) }, 'Xem một lần quét');
  const $lost = h('button', { type: 'button', class: 'key', hidden: true, onclick: () => getPicture() }, 'Chưa lấy được ảnh. Thử lại');
  const $clock = h('span', { class: 'scan-clock', 'aria-hidden': 'true' });
  const $order = h('p', { class: 'scan-order', hidden: true });
  const tools = h('div', { class: 'stage-tools' }, $order, h('div', { class: 'tools-row' }, newest?.swaths ? $scan : null, $lost, $clock, $hint));
  const slip = h('aside', { class: 'slip part-slip', hidden: true, 'aria-live': 'polite' });
  const sky = h('div', { class: 'stage-sky' }, lend?.canvas ? null : canvas, wires, names);
  const stage = h('div', { class: 'stage', test: 'stage', role: 'group', 'aria-label': 'Hình ba chiều: vệ tinh GK-2A và Trái Đất' }, views, sky, tools, slip);
  const says = h('div', { class: 'stage-says', id: 'stage-says', 'aria-live': 'polite' });
  const below = h('div', { class: 'stage-foot' }, says);
  const box = h('div', { class: 'stage-box' }, stage, below);
  const notes = story(ctx, disk);
  const body = h('div', { class: 'ch1' }, box, notes);
  if (!lend) el.append(body);

  const touch = matchMedia('(pointer: coarse)').matches;
  const when = newest ? `${fmt.time(newest.start)} đến ${fmt.time(newest.end)}, ${fmt.date(newest.start, { week: true })}` : '';
  const again = (act) => h('button', { type: 'button', class: 'word', onclick: act }, 'Thử lại');
  const photo = (brief = false) => ({
    there: () => h('p', { class: 'small' }, kind('photo'), brief ? ` GK-2A, kênh IR105, ${when}. Phần Trái Đất chỉ có nét khắc là nơi vệ tinh không nhìn thấy.` : ` GK-2A, kênh hồng ngoại IR105, ${when} (giờ Việt Nam). Mây lạnh sáng như vỏ trứng, biển ấm tối.`, ctx.example ? h('b', {}, ' Đây là ảnh thật, không liên quan tới thời tiết giả định trong ví dụ.') : null),
    coming: () => h('p', { class: 'small' }, 'Đang lấy ảnh vệ tinh…'),
    failed: () => h('p', { class: 'small' }, `Chưa lấy được ảnh lúc ${fmt.time(newest.start)}, nên quả đất chỉ có nét khắc. `, again(getPicture)),
    none: () => h('p', { class: 'small' }, ctx.satellite ? 'Trang này chưa có ảnh vệ tinh nào, nên quả đất chỉ có nét khắc.' : 'Chưa lấy được ảnh vệ tinh, nên quả đất chỉ có nét khắc.'),
  }[picture]());
  const distance = () => {
    const far = look(ctx.province.lat, ctx.province.lon, disk.lon0);
    return [`Từ đó tới ${ctx.province.name} là `, h('b', { class: 'home-n' }, `${fmt.number(far.km)}${NB}km`),
      `; ánh sáng đi hết ${fmt.number(lightTime(far.km), 2)}${NB}giây. Nhìn từ nhà bạn, vệ tinh lệch ${fmt.number(far.zenith, 1)}° so với đỉnh đầu.`];
  };
  const SEES = `Từ chỗ đứng đó, nó chỉ thấy khoảng 42% bề mặt Trái Đất (chúng tôi tính), không phải một nửa.`;

  function tell() {
    const far = look(ctx.province.lat, ctx.province.lon, disk.lon0);
    const text = {
      overview: () => [
        h('p', {}, h('b', {}, 'Trái Đất và quỹ đạo vẽ đúng tỉ lệ.'), ` Vệ tinh ở độ cao 35.786${NB}km trên xích đạo, bằng 5,6 lần bán kính Trái Đất. `, distance(), ' Riêng vệ tinh được vẽ to lên, không đúng tỉ lệ.'),
        h('p', { class: 'small' }, `Phần quả đất chỉ có nét khắc là nơi vệ tinh không nhìn thấy. ${SEES} Chấm xanh trên quỹ đạo là Himawari-9 của Nhật Bản, đứng ở 140,7°Đ.`),
        photo()],
      near: () => [h('p', {}, h('b', {}, 'Thân dài 4,6 m, nặng 3,5 tấn lúc phóng.'), ` Thực tế, máy ảnh luôn hướng về Trái Đất. Trong hình này, chúng tôi xoay vệ tinh để bạn thấy ống kính; nắng chiếu lên thân đúng theo hướng lúc chụp ảnh. ${MODEL} ${NO_DISH}`),
        h('p', { class: 'small' }, kind('drawing', ', không đúng tỉ lệ'), ` Vệ tinh được phóng to rất nhiều và vẽ gần Trái Đất hơn thực tế. ${SKINS}`),
        photo(true),
        h('p', { class: 'small' }, `${HOW[touch ? 'touch' : 'mouse']} Bàn phím: mũi tên, + và −.`)],
      seen: () => [
        h('p', {}, h('b', {}, 'Đây là những gì vệ tinh nhìn thấy.'), ` Trái Đất chiếm một góc 17,4°.${newest?.stars ? ' Mấy chấm sáng sát ngoài mép đĩa là những ngôi sao vệ tinh đã ngắm trong lúc chụp, đặt đúng vị trí trên bầu trời.' : ''}`),
        photo()],
    }[view]();
    if (lend) lend.tell(view, text.filter(Boolean), h('p', {}, distance()), view === 'near' ? h('dl', { class: 'flat-parts' }, PARTS.map(([, name, words]) => [h('dt', {}, name), h('dd', { class: 'small' }, words)])) : null); else says.replaceChildren(...text.filter(Boolean));
    canvas.setAttribute('aria-label', {
      overview: `Trái Đất, quỹ đạo và vệ tinh GK-2A nhìn từ xa. Một đường vàng nối vệ tinh với ${ctx.province.name}, dài ${fmt.number(far.km)} km. Phím mũi tên để xoay.`,
      near: 'Vệ tinh GK-2A nhìn gần, bên cạnh Trái Đất. Phím mũi tên để xoay, phím + và − để tới gần hay lùi xa.',
      seen: 'Đĩa Trái Đất như vệ tinh nhìn thấy: mây lạnh sáng, biển ấm tối.',
    }[view]);
    $hint.hidden = touched || view === 'seen';
    $scan.hidden = view === 'near' || picture !== 'there';
    $lost.hidden = picture !== 'failed';
    room();
  }
  function tellPart() {
    const p = PARTS.find((x) => x[0] === part);
    slip.hidden = !p;
    if (p) slip.replaceChildren(h('h3', {}, p[1]), h('p', {}, p[2], part === 'ami' && picture === 'there' ? ` ${MIRROR}` : ''), h('button', { type: 'button', class: 'word', onclick: () => open(null) }, 'Xem toàn bộ vệ tinh'));
    stage.classList.toggle('has-slip', Boolean(p));
  }
  // What lies over the picture: the scene keeps clear of it. Top, right, bottom, left; and the upper left corner, where
  // on a wide screen the title of the chapter stands over the view buttons.
  const head = () => el.querySelector('.ch-head');
  let laid = []; // the boxes of all of it, for the names
  function room() {
    const [W, H] = [sky.clientWidth, sky.clientHeight];
    if (!W) return;
    if (lend) { laid = lend.taken().map((n) => { const r = n.getBoundingClientRect(); return Object.assign([r.left, r.top, r.right, r.bottom], { clear: 6 }); }).filter((r) => r[2] > r[0] && r[3] > r[1]); if (lend.on()) skies?.setRoom(lend.room(view)); return; }
    stage.classList.toggle('flip', view === 'near' && skies?.side < 0); // the Earth hangs at the left: what stands under it moves over
    const from = canvas.getBoundingClientRect();
    const boxOf = (n) => { const r = n.getBoundingClientRect(); return [r.left - from.left, r.top - from.top, r.right - from.left, r.bottom - from.top]; };
    const shown = [head()?.querySelector('h2'), head()?.querySelector('.ch-n'), ...tabs, $order, $scan, $lost, $clock, $hint, slip].filter((n) => n?.offsetWidth && n.offsetHeight);
    laid = shown.map((n) => Object.assign(boxOf(n), { clear: tabs.includes(n) && W >= 700 ? 22 : 6 })).filter((r) => r[3] > 0 && r[2] > 0);
    const over = laid.slice(0, shown.length).filter((r) => r[1] < H * 0.4 && r[0] < W * 0.5 && r[3] < H * 0.5);
    const corner = over.length ? [Math.max(...over.map((r) => r[2])) + 16, Math.max(...over.map((r) => r[3])) + 12] : null;
    const foot = tools.offsetHeight;
    const beneath = !slip.hidden && slip.offsetWidth > W * 0.8;
    let free = [0, 0, beneath ? H - boxOf(slip)[1] + 6 : foot ? foot + 4 : 8, !slip.hidden && !beneath ? boxOf(slip)[2] : 0];
    if (corner && view === 'overview') free = [corner[1] + 2, 0, foot, 0];
    if (corner && view === 'near' && !free[3]) free = [6, 0, 14, 0];
    if (!corner && view === 'seen' && W > H * 1.5 && foot < 64) free = [0, 0, 0, 0]; // the one button stands beside the disk
    if (corner && view === 'seen') { // the disk is as high as the stage and stands clear of the title
      const r = (H / 2) * 0.965;
      const drop = Math.max(0, H / 2 - corner[1]);
      free = [0, 0, 0, Math.max(0, 2 * Math.min(corner[0] + Math.sqrt(Math.max(0, r * r - drop * drop)) + 12, W - H / 2) - W)];
    }
    skies?.setRoom(free, corner);
  }

  // ---- the scene
  let skies = null;
  let onScreen = false;
  let ticking = 0;
  let last = 0;
  let due = 0;
  let slow = 0; // pictures in a row that took too long; from the third on the scene is drawn with fewer dots while it moves
  let share = 1;
  let spin = [0, 0]; // what is left of a push, degrees a second
  const awake = () => skies && (lend ? lend.on() : onScreen) && !document.hidden;
  const frame = lend ? FRAME / 2 : FRAME;
  function ask() { if (awake() && !ticking) { last = 0; ticking = requestAnimationFrame(tick); } }
  function tick(now) {
    ticking = 0;
    if (!awake()) return;
    if (now < due - 1) { ticking = requestAnimationFrame(tick); return; } // at most 30 pictures a second
    due = Math.max(due + frame, now + frame * 0.5);
    if (now - due > 200 || due - now > frame) due = now + frame;
    const took = last ? now - last : 0;
    if (took > 130) slow++; else if (took && share === 1) slow = 0;
    const dt = last ? Math.min(0.25, (now - last) / 1000) : frame / 1000;
    last = now;
    let more = skies.step(dt);
    if (skies.scan) tellScan();
    if (Math.hypot(...spin) > 1.5 && !hand) {
      skies.moved(view, spin[0] * dt, spin[1] * dt, 1);
      spin = spin.map((v) => v * Math.exp(-dt * 5));
      more = true;
    } else if (!hand) spin = [0, 0];
    const next = more || hand ? (slow > 2 ? (slow > 8 ? 0.4 : 0.6) : share) : 1; // the picture that stays is always the full one
    if (next !== share) { share = next; skies.thin(share); }
    skies.draw();
    write();
    if (more) ticking = requestAnimationFrame(tick);
  }

  function press() {
    tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(VIEWS[i][0] === view)));
    for (const b of partButtons) b.setAttribute('aria-expanded', String(b.dataset.part === part));
    stage.dataset.view = view;
  }
  function show(id) { // pressed again, a view goes back to its opening pose
    endScan();
    part = null;
    spin = [0, 0];
    if (id !== view) { view = id; skies?.go(id); } else skies?.reopen(id);
    press();
    tellPart();
    tell();
    ask();
  }
  function open(key) {
    endScan();
    part = part === key ? null : key;
    spin = [0, 0];
    const was = view;
    view = 'near';
    press();
    tellPart();
    if (was !== 'near') tell(); else room();
    const a = part && skies?.model.anchors[key];
    if (a) skies.face(a.from, a.near, a.at); else skies?.reopen('near');
    ask();
  }

  // ---- one scan, from the satellite's own notes
  function startScan() {
    if (!skies || picture !== 'there') return;
    if (view !== 'seen') show('seen');
    skies.startScan(newest.swaths);
    $order.hidden = false;
    $order.textContent = `${ctx.reducedMotion ? '' : `Nhanh gấp khoảng ${fmt.number((Date.parse(newest.end) - Date.parse(newest.start)) / 9500)} lần. `}${ORDER}`;
    tellScan();
    room();
    ask();
  }
  function endScan() {
    if (!skies?.scan) return;
    skies.stopScan();
    $order.hidden = true;
    $clock.textContent = '';
    $scan.textContent = 'Xem một lần quét';
    room();
    ask();
  }
  function tellScan() {
    const { t, done, strips } = skies.scan;
    const [a, b] = [Date.parse(newest.start), Date.parse(newest.end)];
    const label = t < 1 ? 'Dừng' : 'Xem lại lần quét';
    if ($scan.textContent !== label) { $scan.textContent = label; }
    $clock.textContent = t < 1 ? `${fmt.time(a + (b - a) * t, { seconds: true })}, ${done}/${strips} dải` : `${strips} dải, ${fmt.time(a, { seconds: true })} đến ${fmt.time(b, { seconds: true })}`;
  }

  // ---- the names on the picture
  const label = (cls, ...kids) => { const n = h('span', { class: `on ${cls}`, style: 'display:none' }, ...kids); names.append(n); return n; };
  const $sat = label('strong', 'GK-2A');
  const $down = label('quiet', `35.786${NB}km`);
  const $hima = label('quiet', `Himawari-9, 140,7°Đ`);
  const $home = label('yours', '');
  const $way = label('yours', '');
  const $angle = label('yours', '');
  const $blind = label('quiet', 'Vệ tinh không thấy phần này');
  const $isles = ISLES.map((i) => [label('quiet isle', i.name), ...i.at]);
  const partButtons = PARTS.map(([key, name]) => h('button', { type: 'button', class: 'on part', 'data-part': key, 'aria-expanded': 'false', onclick: () => open(key) }, name));
  names.append(...partButtons);
  const $star = label('quiet', 'Rigel');
  const $axes = ['Bắc', 'Đông', 'Trái Đất'].map((n) => label('quiet axis', n));
  const marked = new Map(); // the names that stand on the picture now, each with the point it speaks of
  const sizes = new Map(); // a name's size is measured once: reading it in every picture would make the browser lay the page out again
  const measure = () => { sizes.clear(); for (const n of names.children) { const shown = n.style.display; n.style.display = ''; sizes.set(n, [n.offsetWidth, n.offsetHeight]); n.style.display = shown; } };

  // One board for each picture: first everything that lies on it, then the names, each to the best place still free.
  function write() {
    if (!skies) return;
    const { width: W, height: H } = skies;
    const lines = []; // [from, to, look]
    const dots = [];
    marked.clear();
    const hidden = new Set(names.children);
    const still = !skies.flight || Boolean(skies.flight.spin);
    if (still) {
      const board = new Board(W, H, W < 700 ? 5 : 8);
      for (const r of laid) board.box(...r, TEXT, r.clear); // a name so near the view buttons would read as one of them
      for (const shape of skies.shapes) board.shape(shape, SATELLITE, 7);
      const earth = skies.limb();
      if (earth) board.shape(earth, EARTH, 5);
      const stand = (n, at) => {
        hidden.delete(n);
        n.style.display = '';
        n.style.transform = `translate(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px)`;
      };
      const put = (n, places, line = null, look = '') => { // -> did it find a place?
        const [w, t] = sizes.get(n) ?? [80, 20];
        const at = board.put([w, t], places([w, t]), line ?? {});
        if (!at) return false;
        stand(n, at);
        marked.set(n, line?.to ?? null);
        if (line) lines.push([at.from, line.to, look]);
        return true;
      };
      const on = (p) => p && p[0] > 4 && p[1] > 4 && p[0] < W - 4 && p[1] < H - 4;
      const home = skies.onGround(ctx.province.lat, ctx.province.lon);
      const isles = $isles.map(([n, lat, lon]) => [n, skies.onGround(lat, lon)]);
      if (on(home)) board.mark(home, 8);
      for (const [, at] of isles) if (on(at)) { board.mark(at, 4); dots.push(at); }
      ({ near: writeNear, overview: writeWide, seen: writeSeen })[view]({ W, H, board, put, stand, on, home, isles, earth, lines });
    }
    for (const n of hidden) n.style.display = 'none';
    const small = (skies.ball()?.r ?? 0) < 110;
    wires.replaceChildren(
      ...lines.map(([a, b, cls]) => s('path', { class: `wire ${cls}`, d: `M${a.map((v) => v.toFixed(1)).join(' ')}L${b.map((v) => v.toFixed(1)).join(' ')}` })),
      ...lines.filter((l) => l[2] === 'pin').map(([, b]) => s('circle', { class: 'pin', cx: b[0].toFixed(1), cy: b[1].toFixed(1), r: 3.5 })),
      ...dots.map((p) => s('circle', { class: 'islet', cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: small ? 1.7 : 2.6 })));
  }

  const angle = (a, b) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const middle = (shape) => [0, 1].map((k) => (Math.min(...shape.map((p) => p[k])) + Math.max(...shape.map((p) => p[k]))) / 2);
  // The reader's place and the two archipelagos: a dot at the true place, the name in the dark beside the Earth and a
  // line between them, so that no name hides a cloud or lies on another country's land.
  function writeGround({ put, on, home, isles, earth }, all = true) {
    if (!earth) return;
    const mid = middle(earth);
    const r = (Math.max(...earth.map((p) => p[1])) - Math.min(...earth.map((p) => p[1]))) / 2;
    const list = [[$home, home, 'isle yours'], ...(all ? isles.map(([n, at]) => [n, at, 'isle']) : [])].filter(([, at]) => on(at));
    for (const [n, at, look] of list) {
      const side = at[0] <= mid[0] + r * 0.3 ? -1 : 1;
      const level = Math.asin(Math.max(-0.95, Math.min(0.95, (at[1] - mid[1]) / r))) * (180 / Math.PI);
      const up = n === $isles[0][0] ? -14 : n === $isles[1][0] ? 16 : 0; // the northern one looks upwards, the southern one downwards
      put(n, (size) => round(earth, size, { wish: side > 0 ? level + up : 180 - level - up, to: at }), { to: at }, look);
    }
  }
  function writeNear({ W, H, board, put, stand, on, home, isles, earth, lines }) {
    const parts = PARTS.map(([key], i) => ({ n: partButtons[i], ...skies.part(key) })).filter((p) => p.xy).map((p) => {
      if (on(p.xy)) return p;
      const [x, y] = [p.xy[0] - W / 2, p.xy[1] - H / 2]; // beyond the edge of the stage: the line goes to the edge, and the name can still be pressed
      const k = Math.min((W / 2 - 6) / Math.abs(x), (H / 2 - 6) / Math.abs(y));
      return { ...p, xy: [W / 2 + x * k, H / 2 + y * k], hidden: true, out: true };
    });
    for (const p of parts) if (!p.hidden) board.mark(p.xy, 5);
    const slim = W < 700;
    const heart = skies.metre([0, 1.5, 0]) ?? [W / 2, H / 2];
    // the compass keeps a corner for itself, if there is one
    const arm = 36;
    const [cw, ch] = [168, 124];
    const compass = () => {
      const box = slim ? null : board.put([cw, ch], [[W - cw - 20, 20], [W - cw - 20, H - ch - 14], [W * 0.62, H - ch - 14], [20, H - ch - 14], [W * 0.62, 20], [W * 0.36, H - ch - 14], [W * 0.4, 20], [20, H * 0.42]].map(([x, y], cost) => ({ x, y, cost })));
      if (!box) return;
      const foot = [box.x + cw / 2, box.y + ch / 2];
      const own = new Board(W, H, 0); // inside its own box it has a board of its own
      const tips = ['north', 'east', 'earth'].map((name) => {
        const d = skies.axis(name);
        const l = Math.hypot(...d);
        const long = Math.min(1, l / (H * 0.115)) * arm;
        return l > 0.5 ? [foot[0] + (d[0] / l) * long, foot[1] + (d[1] / l) * long] : foot;
      });
      for (const t of tips) own.line(foot, t);
      tips.forEach((t, i) => {
        const [w, tall] = sizes.get($axes[i]) ?? [50, 20];
        const fits = beside(t, [w, tall], { gap: 4, wish: angle(foot, t), far: 3, weight: 0.4 }).filter((p) => p.x >= box.x && p.y >= box.y && p.x + w <= box.x + cw && p.y + tall <= box.y + ch);
        const at = Math.hypot(t[0] - foot[0], t[1] - foot[1]) > 5 && own.put([w, tall], fits);
        if (!at) return; // an axis that points at the eye, or has no room for its name, is left out
        lines.push([foot, t, 'axis']);
        stand($axes[i], at);
      });
    };
    compass();
    if (!(slim && part)) { // with the text of a part open, a phone has no room for names
      for (const p of parts.sort((a, b) => a.hidden - b.hidden)) {
        const placed = put(p.n, (size) => away(p.xy, size, { wish: angle(heart, p.xy), near: slim ? 18 : 40, far: slim ? 260 : 420, weight: slim ? 0.35 : 0.9 }), { to: p.xy, never: TEXT, rather: 0 }, p.hidden ? 'behind' : 'pin');
        if (!placed && p.out) put(p.n, (size) => beside(p.xy, size, { gap: 10, wish: angle(p.xy, [W / 2, H / 2]), far: 14 }));
        p.n.classList.toggle('behind', p.hidden);
      }
    }
    writeGround({ put, on, home, isles, earth }, false);
  }
  function writeWide({ W, board, put, on, home, isles, earth, lines }) {
    const p = skies.points;
    const big = W > 800;
    const at = (q) => { const xy = skies.clear(q) ? skies.spot(q) : null; return on(xy) ? xy : null; };
    const sat = skies.metre([0, 0, 0]);
    const [a, b] = [home ?? (skies.clear(p.home) ? skies.spot(p.home) : null), sat];
    const down = [skies.spot(skies.sat.map((v) => v / disk.h)), sat];
    for (const piece of skies.drawn()) board.shape(piece, LINE, 3);
    const hima = at(onOrbit(HIMAWARI));
    if (hima) board.mark(hima, 6);
    const body = (lend ? skies.shapes : skies.shapes.slice(0, 2)).flat(); // on the living map the name stands clear of the wing too
    if (body.length) {
      const [x0, x1, y0, y1] = [0, 1].flatMap((k) => [Math.min(...body.map((q) => q[k])), Math.max(...body.map((q) => q[k]))]);
      put($sat, (size) => beside([x0, y0, x1, y1], size, { gap: 10, wish: big ? 0 : -90, far: 5 }));
    }
    writeGround({ put, on, home, isles, earth });
    const its = big ? 'Himawari-9, 140,7°Đ' : 'Himawari-9';
    if ($hima.textContent !== its) { $hima.textContent = its; measure(); }
    if (hima && put($hima, (size) => beside(hima, size, { gap: 12, wish: 0, far: 6 }))) marked.set($hima, hima);
    if (a && b) { // the lengths are written along their lines, each on its own side
      const along = (from, to, t) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      const up = angle(a, b) - 90;
      const side = Math.sin((up * Math.PI) / 180) <= 0 ? up : up + 180;
      const rows = [0.56, 0.64, 0.48, 0.72, 0.4];
      put($way, (size) => rows.flatMap((t, i) => beside(along(a, b, t), size, { gap: 8, wish: side, far: 3, cost: i * 6 })));
      if (down[0]) put($down, (size) => rows.flatMap((t, i) => beside(along(...down, t), size, { gap: 8, wish: side + 180, far: 3, cost: i * 6 })));
    }
    if (big && home) { const q = at(p.plumb); if (q) put($angle, (size) => away(q, size, { wish: -35, near: 20 }), { to: q }, 'isle yours'); }
    const blind = skies.onGround(-22, disk.lon0 - 98) ?? skies.onGround(12, disk.lon0 - 100) ?? skies.onGround(38, disk.lon0 - 108);
    if (big && blind && earth) put($blind, (size) => round(earth, size, { wish: angle(middle(earth), blind) }), { to: blind }); // on a phone the words below say it
  }
  function writeSeen({ board, put, on, home, isles, earth }) {
    const stars = (skies.stars ?? []).map((x) => [x, skies.spot(x.at)]).filter(([, q]) => on(q));
    for (const [, q] of stars) board.mark(q, 4);
    writeGround({ put, on, home, isles, earth });
    const rigel = stars.find(([x]) => x.name === 'Rigel')?.[1];
    if (rigel) put($star, (size) => beside(rigel, size, { gap: 13, wish: earth && rigel[0] < middle(earth)[0] ? 180 : 0, far: 2 }));
  }

  function setNames() {
    const far = look(ctx.province.lat, ctx.province.lon, disk.lon0);
    $home.textContent = ctx.province.name;
    $way.textContent = `${fmt.number(far.km)}${NB}km`;
    $angle.textContent = `lệch đỉnh đầu ${fmt.number(far.zenith, 1)}°`;
    measure();
  }

  // ---- hands: one finger or the mouse turns, two fingers or the wheel come nearer
  let hand = null;
  const fingers = new Map();
  const turned = () => { if (!touched) { touched = true; $hint.hidden = true; room(); } };
  let apart = 0;
  let pushed = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (view === 'seen' || (e.pointerType === 'mouse' && e.button)) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    canvas.setPointerCapture(e.pointerId);
    hand = e.pointerId;
    spin = [0, 0];
    apart = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!was || !skies) return;
    const [dx, dy] = [e.clientX - was[0], e.clientY - was[1]];
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    turned();
    if (fingers.size > 1) {
      const [a, b] = [...fingers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (apart) skies.moved(view, 0, 0, apart / d);
      apart = d;
    } else if (e.pointerId === hand) {
      const k = 0.32;
      skies.moved(view, -dx * k, dy * k, 1);
      const dt = Math.max(8, e.timeStamp - pushed) / 1000;
      pushed = e.timeStamp;
      if (!ctx.reducedMotion) spin = [spin[0] * 0.6 + (-dx * k / dt) * 0.4, spin[1] * 0.6 + (dy * k / dt) * 0.4].map((v) => Math.max(-160, Math.min(160, v)));
    }
    ask();
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    apart = 0;
    if (e.timeStamp - pushed > 60) spin = [0, 0];
    hand = fingers.size ? [...fingers.keys()][0] : null;
    ask();
  };
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, lift);
  let held = false; // the wheel is the page's until the reader takes hold, and again once the pointer has left
  canvas.addEventListener('focus', () => { held = true; });
  canvas.addEventListener('pointerdown', () => { held = true; });
  for (const n of ['blur', 'pointerleave']) canvas.addEventListener(n, () => { held = false; });
  canvas.addEventListener('wheel', (e) => { // only after the reader has taken hold of the picture: else the page scrolls on
    if (!skies || view === 'seen' || (!held && !e.ctrlKey)) return;
    const before = skies.turn[view][2];
    skies.moved(view, 0, 0, Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022));
    if (skies.turn[view][2] === before && !e.ctrlKey) return;
    e.preventDefault();
    ask();
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key];
    const zoom = { '+': 0.88, '=': 0.88, '-': 1 / 0.88, _: 1 / 0.88 }[e.key];
    if ((!step && !zoom) || !skies || view === 'seen' || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    turned();
    skies.moved(view, ...(step ?? [0, 0]), zoom ?? 1);
    ask();
  });

  // ---- when there is no 3D: the drawing, the flat disk, all the words
  let flat = null;
  let flatSays = null;
  const tellFlat = () => flatSays?.replaceChildren(
    h('p', {}, `Vệ tinh ở độ cao 35.786${NB}km trên xích đạo, tại 128,2°Đ. `, distance()),
    h('p', {}, `${SEES} Vệ tinh Himawari-9 của Nhật Bản đứng ở 140,7°Đ, nhìn cùng vùng này.`),
    photo(), h('p', { class: 'small' }, `${MODEL} ${NO_DISH}`));
  async function standIn(why) {
    if (gone || flat) return;
    flat = h('div', { class: 'stage flat', test: 'stage' });
    if (!lend) skies?.destroy();
    skies = null;
    cancelAnimationFrame(ticking);
    ticking = 0;
    const east = [-Math.sin(disk.lon0 * Math.PI / 180), 0, -Math.cos(disk.lon0 * Math.PI / 180)];
    const out = onOrbit(disk.lon0, 1);
    flat.append(
      h('figure', { class: 'flat-sat' }, drawnSatellite(taken, { x: east, y: [0, -1, 0], z: out.map((v) => -v) }, PARTS.map((p) => [p[0], p[1]])),
        h('figcaption', { class: 'small' }, kind('drawing', ', không đúng tỉ lệ'), ` vệ tinh GK-2A. ${why}`)));
    if (!lend) stage.replaceWith(flat);
    flatSays = h('div', { class: 'stage-says' });
    tellFlat();
    const list = h('dl', { class: 'flat-parts' }, PARTS.map(([, name, text]) => [h('dt', {}, name), h('dd', { class: 'small' }, text)]));
    if (lend) lend.flat(flat, flatSays, list); else below.replaceWith(h('div', { class: 'stage-foot flat-foot' }, flatSays, list));
    await getPicture();
  }

  // ---- the photograph of the whole disk
  async function getPicture() {
    if (!newest || gone) return;
    const say = () => { if (flat) tellFlat(); else tell(); };
    if (picture === 'failed') { picture = 'coming'; say(); }
    const bytes = await ctx.bytes(newest.id, 'ir105', 'disk').catch((e) => { console.warn(e); return null; });
    if (gone) return;
    if (bytes) {
      const colours = table('ir105', 'K', ctx.satellite.scale);
      if (flat) { if (!flat.querySelector('.flat-disk')) flat.append(h('figure', { class: 'flat-disk' }, flatDisk(bytes, disk.size, colours), h('figcaption', { class: 'small' }, kind('photo'), ` cả đĩa Trái Đất, ${when}.`))); }
      else skies?.setDisk(newest.id, bytes, colours);
    }
    picture = bytes ? 'there' : 'failed';
    say();
    ask();
  }

  // ---- start
  press();
  tell();
  const gl = lend ? null : (() => { try { return canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' }); } catch { return null; } })();
  const seeing = new IntersectionObserver((list) => { onScreen = list.at(-1).isIntersecting; if (onScreen) ask(); });
  const woke = () => ask();
  const sized = new ResizeObserver(() => {
    if (!skies || !sky.clientWidth) return;
    const [w, t] = [sky.clientWidth, sky.clientHeight];
    const dpr = Math.min(2, Math.max(1.5, devicePixelRatio || 1), Math.sqrt(5e6 / (w * t)));
    if (!lend) skies.resize(w, t, dpr);
    share = 1;
    measure();
    room();
    ask();
  });
  if (lend?.skies) {
    skies = lend.skies;
    canvas.addEventListener('webglcontextlost', () => standIn('Hình 3D vừa ngừng chạy, nên đây là hình vẽ phẳng.'));
    tell();
    setNames();
    document.fonts?.ready.then(() => { if (!gone && skies) { measure(); room(); ask(); } });
    sized.observe(sky);
    document.addEventListener('visibilitychange', woke);
  } else if (!gl) await standIn('Máy này không mở được hình 3D, nên đây là hình vẽ phẳng.');
  else {
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); standIn('Hình 3D vừa ngừng chạy, nên đây là hình vẽ phẳng.'); });
    try {
      const { Skies } = await import('./stage-scene.js');
      if (gone) return { destroy() {}, setProvince() {} };
      skies = new Skies(canvas, gl, { disk, calm: () => ctx.reducedMotion });
      skies.setMoment(taken, uniqueStars(newest));
      skies.setHome(ctx.province);
      setNames();
      document.fonts?.ready.then(() => { if (!gone && skies) { measure(); room(); ask(); } });
      sized.observe(sky);
      seeing.observe(stage);
      document.addEventListener('visibilitychange', woke);
      ctx.coast?.then((c) => { if (skies) { skies.setCoast(c); ask(); } }).catch(() => {});
      getPicture();
    } catch (e) {
      console.warn(e);
      await standIn('Hình 3D không mở được, nên đây là hình vẽ phẳng.');
    }
  }
  window.hauTruong = Object.assign(window.hauTruong ?? {}, {
    probe: () => ({
      view: skies ? view : 'flat',
      disk: skies?.id ?? null,
      project: (lat, lon) => { const p = skies?.onGround(lat, lon); return p ? [p[0], p[1] + sky.offsetTop] : null; }, // on the stage
      frames: skies?.frames ?? 0,
      get pose() { return skies?.pose() ?? null; },
      get orbit() { return skies?.orbit() ?? null; },
      get parts() { // where each named part stands, in metres east, south and towards the Earth; one of the two mirrors is drawn
        const m = skies?.model;
        return m ? { ...Object.fromEntries(PARTS.map(([key, name]) => [name, m.anchors[key].at])), mirrors: [m.eye.to] } : null;
      },
      get shapes() { return skies ? { satellite: skies.shapes, earth: skies.limb(), marks: [...wires.querySelectorAll('circle')].map((c) => ['cx', 'cy', 'r'].map((k) => Number(c.getAttribute(k)))) } : null; },
    }),
  });

  return {
    parts: { sky, views, tools, slip, says, notes },
    arrive() { view = 'overview'; part = null; spin = [0, 0]; press(); tellPart(); tell(); measure(); room(); ask(); }, // the lent scene stands in its whole view
    rest() { endScan(); for (const n of names.children) n.style.display = 'none'; wires.replaceChildren(); },
    seen() { // what stands on the picture, in px of the window: for a check of the page
      const ball = skies?.ball();
      if (!ball) return null;
      const from = canvas.getBoundingClientRect();
      const all = skies.shapes.flat();
      const [x, y] = [0, 1].map((k) => all.map((p) => p[k]));
      const edge = (n) => { const { left, top, right, bottom } = n.getBoundingClientRect(); return { left, top, right, bottom }; };
      return {
        disc: { x: ball.xy[0] + from.left, y: ball.xy[1] + from.top, r: ball.r }, view: [view, ...(skies.turn[view] ?? [])],
        satellite: all.length ? { left: Math.min(...x) + from.left, right: Math.max(...x) + from.left, top: Math.min(...y) + from.top, bottom: Math.max(...y) + from.top } : null,
        names: [...marked].map(([n, at]) => ({ text: n.textContent, ...edge(n), mark: at && { x: at[0] + from.left, y: at[1] + from.top } })),
      };
    },
    flying: () => Boolean(skies?.flight && !skies.flight.spin),
    show, ask, room: () => { room(); ask(); }, view: () => (flat ? 'flat' : view),
    setProvince(p) {
      if (skies) { skies.setHome(p); setNames(); }
      if (flat) tellFlat(); else tell();
      ask();
    },
    destroy() {
      gone = true;
      cancelAnimationFrame(ticking);
      seeing.disconnect();
      sized.disconnect();
      document.removeEventListener('visibilitychange', woke);
      if (!lend) skies?.destroy();
      skies = null;
      body.remove();
      delete window.hauTruong?.probe;
    },
  };
}

// The notes list a star again each time it was sighted.
function uniqueStars(newest) {
  const seen = new Map();
  for (const l of [newest?.stars?.visible, newest?.stars?.infrared]) for (const st of l?.seen ?? []) seen.set(`${st.ra} ${st.dec}`, st);
  return [...seen.values()];
}
