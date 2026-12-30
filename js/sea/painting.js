// The painting: one element that hangs in whichever frame the reader can see. From the bottom up it is the
// painted board, the moving strokes, the threads and gold leaf, then names and buttons as ordinary text.
import { Field, loadCoast, mercY, clamp, between } from './geo.js';
import { paintBoard } from './ground.js';
import { Strokes, LeafBrush, PlainBrush, PACE } from './strokes.js';
import { smooth, centreAt, drawThreads, goldLeaf, chip } from './threads.js';
import { ISLES, paintInset, drawIsles } from './inset.js';
import { h } from '../dom.js';
import { svg, path } from '../pen.js';
import { W } from '../words.js';
import { clock } from '../clock.js';

const DATA = { w: 99.6, e: 130.2, s: mercY(4.6), n: mercY(25.4) };
const BOARD_NORTH = mercY(29.6); // beside the calendar's board the picture may run on over the land of the north
const TRIES = 64;
const SEA = ['sea', 'Biển Đông', 13.2, 113.8];
const AROUND = [[0, -44], [0, 44], [62, 0], [-62, 0], [62, 24], [-62, 24], [62, -24], [-62, -24]];
const KEY_REACH = 150; // px: a key further than this from the nearest dot explains nothing

export class Painting {
  constructor(onStep) {
    this.onStep = onStep;
    this.boards = [h('canvas'), h('canvas')];
    this.front = 0;
    this.over = h('canvas');
    this.names = h('div', { class: 'names' });
    this.el = h('div', { class: 'painting' }, this.boards, this.over, this.names);
    this.kind = null;
    this.pace = [];
    this.thin = 1;
    this.back = 1;
    this.brushes();
    clock.add(this.el, (dt, ms) => this.beat(dt, ms));
    new ResizeObserver(() => { if (this.ready && this.sized()) this.look(); }).observe(this.el);
  }

  brushes() { // the moving layer; a lost graphics chip is answered with plain lines on a fresh canvas
    const canvas = h('canvas');
    let brush;
    try { brush = new LeafBrush(canvas); } catch { brush = new PlainBrush(h('canvas')); }
    this.useBrush(brush);
    canvas.addEventListener('webglcontextlost', () => {
      this.useBrush(new PlainBrush(h('canvas')));
      if (this.ready) { this.fitCanvas(this.brush.canvas); this.drawStrokes(); }
    }, { once: true });
  }

  useBrush(brush) {
    this.brush?.canvas.remove();
    this.brush = brush;
    this.over.before(brush.canvas);
  }

  // ---- what to show
  // kind 'wind' needs a map; 'calm' has no weather in it; 'lines' is the drawing without colour
  // `step` may be a function that picks one once the paths are known (front.js)
  async show({ kind, map = null, home = null, dots = null, step = 0, extra = [] }) {
    const ticket = this.ticket = {};
    const coast = await loadCoast();
    if (ticket !== this.ticket) return false;
    Object.assign(this, { kind, map, home: home && { ...home, x: home.lon, y: mercY(home.lat) }, dots, step: 0, coast });
    this.fields = new Map();
    this.paths = map ? smooth(map.tracks) : [];
    this.storms = new Map();
    this.fewest = 6;
    this.step = step = typeof step === 'function' ? step(this) : step;
    this.strokes ??= new Strokes(coast);
    this.strokes.storm = this.storm(step);
    if (kind === 'wind') this.strokes.blow(this.field(step));
    this.names.replaceChildren(...extra);
    if (this.plain()) this.furnish(extra);
    else this.labels = [
      ...(home ? [['home', home.name, home.lat, home.lon]] : []),
      ...ISLES.map((i) => ['isle', i.name, ...i.at]),
      SEA,
    ].map(([cls, name, lat, lon]) => ({ cls, x: lon, y: mercY(lat), el: h('span', { class: `name ${cls}` }, name) }));
    this.key = this.paths.length && !this.plain() ? { cls: 'key', el: h('span', { class: 'name key' }) } : null;
    if (this.key) this.labels.splice(1, 0, this.key);
    for (const l of this.labels) l.isle = ISLES.find((i) => i.name === l.el.textContent && l.cls === 'isle') ?? null;
    this.names.append(...this.labels.map((l) => l.el));
    this.inset = null;
    this.ready = true;
    this.el.dataset.kind = kind;
    this.sized();
    this.look();
    return true;
  }

  // The first screen: only the sea, the storm and the reader's house. Nothing to read but the house's name and,
  // when the picture is of a later moment, which one.
  plain() { return this.el.parentElement?.dataset.slot === 'front'; }

  furnish([moment = null]) {
    this.moment = moment;
    this.house = this.home && house();
    this.labels = this.home ? [{ cls: 'home', x: this.home.x, y: this.home.y, el: h('span', { class: 'name home', test: 'home-name' }, this.home.name) }] : [];
    if (this.house) this.names.append(this.house);
  }

  clear() {
    this.ticket = {};
    this.ready = false;
    this.kind = null;
    delete this.el.dataset.kind;
    this.names.replaceChildren();
  }

  field(step) {
    if (!this.fields.has(step)) this.fields.set(step, new Field(this.map.wind, step));
    return this.fields.get(step);
  }

  hang(slot) { // move to another frame, keeping the keyboard's place
    if (this.el.parentElement === slot) return;
    const focus = this.el.contains(document.activeElement) ? document.activeElement : null;
    slot.prepend(this.el);
    focus?.focus({ preventScroll: true });
    if (this.ready) { this.sized(); this.look(); }
  }

  goTo(step) {
    const to = clamp(step, 0, this.map.times.length - 1);
    if (to === this.step) return;
    this.step = to;
    this.strokes.storm = this.storm(to);
    this.strokes.blow(this.field(to), this.moving());
    this.paint(true);
    this.onStep?.(to); // the time plate first: a longer date takes room that the names must keep clear of
    this.nameThings();
    if (!this.moving()) this.drawStrokes();
  }

  // The storm to paint at a step: where the mean wind turns round the middle of the tries, and how much of it
  // there is (the share of the tries that have a centre then). Nothing when the wind does not turn there.
  storm(step) {
    if (!this.storms.has(step)) this.storms.set(step, this.findStorm(this.centres(step), step));
    return this.storms.get(step);
  }

  // how many tries must have a centre for a storm to be painted; 1 paints it however little the mean wind turns
  need(n) { this.fewest = n; this.storms.clear(); }

  members(step) { return new Set(this.paths.filter((p) => centreAt(p, step)).map((p) => p.member)).size; }

  findStorm(centres, step) {
    if (!centres.length || centres.length < this.fewest) return null;
    const mid = (k) => centres.map((c) => c[k]).sort((a, b) => a - b)[centres.length >> 1];
    const [mx, my] = [mid(0), mid(1)];
    const field = this.field(step);
    const v = [0, 0];
    let best = null;
    for (let i = -6; i <= 6; i++) {
      for (let j = -6; j <= 6; j++) {
        const [x, y] = [mx + i * 0.25, my + j * 0.25];
        let turn = 0;
        for (let k = 0; k < 16; k++) {
          const a = (k / 8) * Math.PI;
          const r = k % 2 ? 1.1 : 2.1;
          field.at(x + Math.cos(a) * r, y + Math.sin(a) * r, v);
          turn += (Math.cos(a) * v[1] - Math.sin(a) * v[0]) / 16;
        }
        const score = turn - 0.8 * Math.hypot(i, j) * 0.25;
        if (!best || score > best.score) best = { x, y, turn, score };
      }
    }
    const much = Math.min(1, centres.length / TRIES) ** 0.6 * between(0.6, 4, best.turn);
    return much > 0.08 || this.fewest === 1 ? { x: best.x, y: best.y, much: this.fewest === 1 ? Math.max(much, 0.3) : much, reach: 3.7 } : null;
  }

  windAt(lat, lon, step = this.step) { return this.field(step).at(lon, mercY(lat), [0, 0]); }

  // ---- the view
  sized() {
    const { clientWidth: w, clientHeight: hi } = this.el;
    if (!w || !hi || (w === this.w && hi === this.h)) return false;
    Object.assign(this, { w, h: hi, dpr: Math.min(devicePixelRatio || 1, 2) });
    return true;
  }

  fitCanvas(c) {
    const W = Math.round(this.w * this.dpr);
    const H = Math.round(this.h * this.dpr);
    if (c.width !== W || c.height !== H) Object.assign(c, { width: W, height: H });
  }

  // The first screen: home and the painted storm, both in the part that the words leave free; without a storm home and
  // the sea before it; without a home the whole coast.
  frontFrame() {
    const css = getComputedStyle(this.el);
    const [top, right, bottom, left] = ['top', 'right', 'bottom', 'left'].map((k) => parseFloat(css.getPropertyValue(`--clear-${k}`)) || 0);
    const beside = left > 100; // the words stand beside the picture, not under it
    const { home } = this;
    const whirl = this.whirl();
    const must = home ? [[home.x - 0.9, home.y - 0.9], [home.x + 0.9, home.y + 0.9]] : [[102.2, mercY(8.2)], [109.8, mercY(23.6)]];
    if (whirl) { const r = 1.2 + 1.6 * whirl.much; must.push([whirl.x - r, whirl.y - r], [whirl.x + r, whirl.y + r]); }
    else if (home) must.push([Math.max(home.x + 7.5, 111), clamp(home.y - 3, mercY(9.5), mercY(17.5))]);
    const [x0, x1, y0, y1] = [0, 1].flatMap((k) => [Math.min(...must.map((p) => p[k])), Math.max(...must.map((p) => p[k]))]);
    const free = [this.w - left - right, this.h - top - bottom];
    const s = clamp(Math.min(free[0] / (x1 - x0), free[1] / (y1 - y0)), beside ? 10 : 0.8 * this.w / (DATA.e - DATA.w), beside ? 84 : clamp(this.w / 9, 38, 84));
    const cam = { s, x: (x0 + x1) / 2 + (right - left) / 2 / s, y: (y0 + y1) / 2 + (top - bottom) / 2 / s };
    const half = [this.w / 2 / s, this.h / 2 / s];
    const hold = (v, lo, hi, r) => (hi - lo >= 2 * r - 1e-6 ? clamp(v, lo + r, hi - r) : v);
    if (!beside) cam.x = half[0] * 2 > DATA.e - DATA.w ? Math.max(cam.x, 95 + half[0]) : hold(cam.x, DATA.w, DATA.e, half[0]); // west of that the board is bare
    else cam.x = Math.min(cam.x, DATA.e - half[0]); // no bare board at the right; at the left the words' colour covers it
    cam.y = hold(cam.y, beside ? DATA.s : DATA.s - bottom / s, BOARD_NORTH, half[1]);
    if (home) cam.y = clamp(cam.y, home.y + (top + 34) / s - half[1], home.y + half[1] - (bottom + 26) / s);
    return cam;
  }

  whirl() { return this.kind === 'wind' ? this.storm(this.step) : null; }

  frame() { // which part of the sea: what must be seen, and the room that the leaf and the buttons take
    if (this.plain()) return this.frontFrame();
    const slot = this.el.parentElement?.dataset.slot;
    const css = getComputedStyle(this.el);
    const pad = Object.fromEntries(['top', 'right', 'bottom', 'left'].map((k) => [k, parseFloat(css.getPropertyValue(`--clear-${k}`)) || 0]));
    const { home } = this;
    const must = [];
    if (home) must.push([home.x - 0.8, home.y - 0.8], [home.x + 0.8, home.y + 0.8]);
    const storm = this.centres(this.step);
    const open = pad.left < 100; // no board over the left side: the frame must not look past the edge of the data
    if (this.strip()) return this.stripFrame();
    if (slot === 'hero' && home && this.kind !== 'lines') {
      if (storm.length) must.push(...middle(storm));
      else must.push([Math.max(home.x + 7.5, 111), clamp(home.y - 3, mercY(9.5), mercY(17.5))]);
    } else if (slot === 'pick') must.push([102.4, mercY(8.2)], [open ? 112 : 114, mercY(23.6)]);
    else if (storm.length && !open) must.push(...middle(storm, 1.6));
    else {
      must.push([102.6, mercY(8.2)], [115.6, mercY(open ? 22 : 23.4)]);
      if (storm.length) must.push(...middle(storm));
    }
    const box = [0, 1].map((k) => [Math.min(...must.map((p) => p[k])), Math.max(...must.map((p) => p[k]))]);
    const free = [this.w - pad.left - pad.right, this.h - pad.top - pad.bottom];
    const s = clamp(Math.min(free[0] / (box[0][1] - box[0][0]), free[1] / (box[1][1] - box[1][0])), open ? this.w / (DATA.e - DATA.w) : 10, slot === 'hero' ? clamp(this.w / 12.5, 34, 62) : 60) * this.back;
    // on a wide wall the storm and the house hang a little above the middle, clear of the banner and the day leaves
    const lift = open ? 0 : Math.max(0, free[1] - (box[1][1] - box[1][0]) * s) * 0.10;
    const cam = {
      s,
      x: (box[0][0] + box[0][1]) / 2 - (pad.left - pad.right) / 2 / s,
      y: (box[1][0] + box[1][1]) / 2 + ((pad.top - pad.bottom) / 2 - lift) / s,
    };
    // stay inside the data where the frame allows it
    const half = [(this.w / 2) / s, (this.h / 2) / s];
    const hold = (v, lo, hi, r) => (hi - lo >= 2 * r - 1e-6 ? clamp(v, lo + r, hi - r) : v);
    if (open) cam.x = hold(cam.x, DATA.w, DATA.e, half[0]);
    cam.y = hold(cam.y, open ? DATA.s : DATA.s - pad.bottom / s, open ? DATA.n : BOARD_NORTH, half[1]);
    // a storm far to the north of home needs the height: home goes down beside the time plate, not above it
    this.low = !!home && open && slot === 'hero' && storm.length > 0 && middle(storm, 0)[0][1] - home.y > 5;
    // when home and storm do not both fit, home stays, clear of the buttons above and the time below
    if (home) cam.y = clamp(cam.y, home.y + (pad.top + 16) / s - half[1], home.y + half[1] - (pad.bottom + (slot === 'hero' && this.kind === 'wind' && !this.low ? 48 : 12)) / s);
    return cam;
  }

  // A low strip over the leaf: home and its name at the left, the framed islands at the right.
  stripFrame() {
    const { room: [left, , , bottom], plates } = this.open();
    const free = this.w - 2 * this.cell()[0] - 26;
    const { el } = this.labels.find((l) => l.cls === 'home');
    el.style.cssText = '';
    if (el.offsetWidth > free - left - 4) el.style.cssText = `white-space:normal;text-align:center;width:min-content;min-width:${free - left - 24}px`; // the longest names in two lines
    const name = el.offsetWidth;
    const top = Math.max(8, ...plates.filter((p) => p[0] < free).map((p) => p[3]));
    const level = name + 48 <= free;
    const [x, y] = level ? [(free - name - 48) / 2 + 20, (top + bottom) / 2] : [Math.max(free / 2, left + 6 + name / 2), top + 15];
    const s = 34;
    return { s, x: this.home.x - (x - this.w / 2) / s, y: this.home.y + (y - this.h / 2) / s };
  }

  strip() { return this.kind === 'lines' && !!this.home && this.w < 1080 && this.h < 420; }

  cell() { return this.w < 350 ? [70, 72] : this.w < 640 ? [88, 88] : this.w < 1700 ? [108, 112] : [128, 134]; } // one archipelago in the inset

  centres(step) { return this.paths.map((p) => centreAt(p, step)).filter(Boolean); }

  look() {
    if (!this.w) return;
    // one or two steps back from the wall where the frame of the islands would else hang on the wrong side
    for (this.back = 1; ; this.back *= 0.93) {
      this.cam = this.frame();
      this.setApart(ISLES.filter((i) => !this.inPicture(i)));
      if (!this.inset?.wrong || this.w < 1080 || this.back < 0.6) break;
    }
    for (const c of [...this.boards, this.brush.canvas, this.over]) this.fitCanvas(c);
    this.strokes.view(this.cam, this.w, this.h, this.thin * (this.brush.weak ? 0.8 : 1));
    this.paint(false);
    this.drawStrokes();
    this.nameThings();
  }

  // ---- the islands that the picture does not show
  // On the first view of a phone the painting is a detail beside the answer; the full map follows further down.
  full() { return !this.plain() && (this.kind === 'lines' || this.w >= 1080 || this.el.parentElement?.dataset.slot === 'sea'); }

  open() { // what is free to look at: [left, top, right, bottom], and the plates lying on it
    const css = getComputedStyle(this.el);
    const edge = (k) => parseFloat(css.getPropertyValue(`--clear-${k}`)) || 0;
    const me = this.el.getBoundingClientRect();
    const plates = [...(this.el.closest('section, .opening') ?? this.names).querySelectorAll('.plate')].filter((p) => p.offsetWidth).map((p) => {
      const r = p.getBoundingClientRect();
      return [r.left - me.left - 6, r.top - me.top - 6, r.right - me.left + 6, r.bottom - me.top + 6];
    });
    return { room: [edge('left'), edge('top') - 6, this.w, this.h - edge('covered')], plates };
  }

  inPicture(isle) { // most of its islands can be seen
    if (this.strip()) return false;
    const { room, plates } = this.open();
    const seen = isle.islands.filter((p) => {
      const [x, y] = this.px(...p);
      return x > room[0] + 6 && x < room[2] - 6 && y > room[1] && y < room[3] - 4 && !plates.some((t) => x > t[0] && x < t[2] && y > t[1] && y < t[3]);
    }).length;
    return seen >= 0.6 * isle.islands.length;
  }

  // The coast as it is painted here: islands that have their place in the frame are not on the painting too.
  shores() {
    const framed = this.inset?.isles ?? [];
    const key = framed.map((i) => i.name).join();
    if (!key) return this.coast;
    this.bare ??= {};
    return (this.bare[key] ??= this.coast.without(framed.map((i) => i.sea)));
  }

  setApart(isles) {
    this.inset?.el.remove();
    this.inset = null;
    for (const l of this.labels) l.apart = isles.includes(l.isle);
    if (!isles.length || !this.full()) return;
    const cell = this.cell();
    const foot = this.w < 350 ? 22 : this.w < 640 ? 25 : this.w < 1700 ? 30 : 36;
    const el = h('div', { class: 'inset', test: 'inset' }, paintInset(isles, { coast: this.coast, kind: this.kind, dpr: this.dpr, cell, foot }),
      isles.map((i) => h('span', { class: 'name isle' }, i.name)));
    el.style.cssText = `width:${cell[0] * isles.length}px;height:${cell[1]}px;--cell:${cell[0]}px`;
    this.names.append(el);
    const [x, y, wrong] = this.corner(cell[0] * isles.length, cell[1]);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.inset = { el, isles, wrong, box: [x - 8, y - 8, x + cell[0] * isles.length + 8, y + cell[1] + 8] };
  }

  corner(w, hi) { // one place for all the hours, so that it stays put: where it hides least of the storm and the land
    const { room: [left, top, right, bottom], plates } = this.open();
    const side = this.w >= 1080 ? 32 : 10;
    const bar = this.names.querySelector('.bar'); // as wide as it gets when it says `Rạng sáng Chủ nhật 27/12`
    if (bar?.offsetWidth) plates.push([bar.offsetLeft - 6, bar.offsetTop - 6, bar.offsetLeft + Math.max(bar.offsetWidth, 23 * parseFloat(getComputedStyle(bar.firstChild).fontSize)) + 6, bar.offsetTop + bar.offsetHeight + 6]);
    const [r, b] = [right - side - w, bottom - 12 - hi];
    const dots = this.paths.length ? this.map.times.flatMap((_, t) => this.centres(t)).map((c) => this.px(...c)) : [];
    const home = this.home && this.px(this.home.x, this.home.y);
    // the painted storm at every hour, the one the page opens at most of all
    const whirls = this.paths.length ? this.map.times.flatMap((_, t) => { const q = this.storm(t); return q ? [[...this.px(q.x, q.y), 2.9 * this.cam.s * q.much ** 0.5, t === this.step ? 2 : 1.2 / this.map.times.length]] : []; }) : [];
    // Trường Sa lies to the south of Hoàng Sa. Where one of them is named in the picture, the frame with the other
    // must not say anything else: the eye reads its place as a place on the map. Nor may it hide the one that is there.
    const known = this.labels.find((l) => l.isle && !l.apart);
    const mark = known && this.px(known.isle.x, known.isle.y);
    const wrong = ([x, y]) => !!known && ((known.isle === ISLES[0] ? x + 0.75 * w < mark[0] || y < mark[1] : y + hi > mark[1])
      || known.isle.islands.some((p) => { const [a, c] = this.px(...p); return a > x - 10 && a < x + w + 10 && c > y - 10 && c < y + hi + 10; }));
    const spots = [];
    for (let y = Math.max(8, this.strip() ? 8 : top); y <= Math.max(8, b); y += 6) for (let x = left + 8; x <= r; x += 6) spots.push([x, y]);
    if (!spots.length || b > top) spots.push([r, b]);
    const cost = ([x, y]) => {
      const over = ([a, c, d, e], m = 0) => x < d + m && x + w > a - m && y < e + m && y + hi > c - m;
      let n = 0.6 * (r - x) / this.w + 0.6 * Math.abs(b - y) / this.h; // the lower right corner, as on a printed map
      if (plates.some((p) => over(p, 4))) n += 100;
      if (wrong([x, y])) n += 60;
      if (home && over([home[0] - 24, home[1] - 26, home[0] + 170, home[1] + 26])) n += 20;
      n += 30 * dots.filter((d) => over([d[0], d[1], d[0], d[1]], 14)).length / (dots.length || 1);
      for (let i = 0; i < 25; i++) { // never over the country
        const [a, c] = [x + (w * (i % 5)) / 4, y + (hi * Math.floor(i / 5)) / 4];
        const [lon, lat] = [this.cam.x + (a - this.w / 2) / this.cam.s, this.cam.y - (c - this.h / 2) / this.cam.s];
        if (this.coast.at(lon, lat) < 0 && this.coast.home(lon, lat)) n += 0.4;
      }
      for (const [a, c, reach, much] of whirls) n += much * between(-reach, 0, -Math.hypot(Math.max(0, x - a, a - x - w), Math.max(0, y - c, c - y - hi)));
      for (const i of this.labels) if (i.isle && !i.apart) n += i.isle.islands.filter((p) => { const q = this.px(...p); return over([q[0], q[1], q[0], q[1]], 40); }).length;
      return n;
    };
    const best = spots.map((s) => [cost(s), s]).sort((p, q) => p[0] - q[0])[0][1];
    return [...best, wrong(best)];
  }

  paint(gently) {
    const { w, dpr, cam, kind, home } = this;
    const view = { w, h: this.h, dpr, cam, kind, home, light: [0.72, 0.82], storm: kind === 'wind' ? this.storm(this.step) : null, field: kind === 'wind' ? this.field(this.step) : null };
    const coast = this.strokes.coast = this.shores();
    this.front = gently ? 1 - this.front : this.front;
    const board = this.boards[this.front];
    board.getContext('2d').drawImage(paintBoard(coast, view), 0, 0, board.width, board.height);
    this.boards.forEach((b, i) => b.classList.toggle('front', i === this.front));
    const ctx = this.over.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, this.h);
    drawIsles(ctx, (x, y) => this.px(x, y), cam.s, kind === 'lines', this.inset?.isles);
    if (this.plain()) return;
    if (kind === 'wind') drawThreads(ctx, this.paths, this.step, view, this.coast);
    if (this.dots) this.drawDots(ctx);
    if (home) goldLeaf(ctx, ...this.px(home.x, home.y), { bare: kind === 'lines' });
  }

  drawDots(ctx) { // choosing a place: the country is one piece of gold, and what is typed lights up its provinces
    for (const d of this.dots) if (d.on) goldLeaf(ctx, ...this.px(d.lon, mercY(d.lat)), { size: 7 });
  }

  light(dots) { this.dots = dots; if (this.ready && this.w) this.paint(false); }

  px(x, y) { return [(x - this.cam.x) * this.cam.s + this.w / 2, this.h / 2 - (y - this.cam.y) * this.cam.s]; }

  // Names go beside what they name, wherever there is room; one that has none is left out.
  nameThings() {
    if (this.plain()) { this.nameHome(); return; }
    // the time plate of the first view goes to the corner where the storm is not
    const storm = this.centres(this.step).map((c) => this.px(...c)[0]).sort((a, b) => a - b);
    this.el.classList.toggle('time-right', this.low || storm.length > 0 && storm[storm.length >> 1] < this.w * 0.42);
    const { room: [left, top, , bottom], plates: taken } = this.open();
    if (this.inset) taken.push(this.inset.box);
    if (this.key) this.explain();
    const chips = this.dotsNow();
    const isles = ISLES.flatMap((i) => i.islands).map((p) => this.px(...p));
    const inView = chips.filter(([x, y]) => x > left && y > top && y < bottom); // not those behind the leaves
    const whirl = this.storm(this.step);
    const eye = whirl && [...this.px(whirl.x, whirl.y), 2.5 * this.cam.s * whirl.much]; // the bright gold round it is no ground for letters
    if (this.home) { const [x, y] = this.px(this.home.x, this.home.y); taken.push([x - 13, y - 13, x + 13, y + 13]); }
    // in the first view the key to the dots comes before the names of the islands, on the large picture after them
    const first = this.el.parentElement?.dataset.slot === 'hero' ? ['home', 'key', 'isle', 'sea'] : ['home', 'isle', 'key', 'sea'];
    for (const l of [...this.labels].sort((p, q) => first.indexOf(p.cls) - first.indexOf(q.cls))) {
      if (l.apart || (l === this.key && !inView.length)) { l.el.classList.add('out'); continue; }
      const { offsetWidth: w, offsetHeight: hi } = l.el;
      const [x, y] = l === this.key ? [0, 0] : this.px(l.x, l.y);
      // an island's name must stay at its island; the sea is wide
      const spots = l === this.key ? beside(chips, w, hi, this.w, this.h, eye) : l.cls === 'home'
        ? [[x + 17, y - hi / 2], [x - 17 - w, y - hi / 2], [x - w / 2, y - hi - 15], [x - w / 2, y + 15], [x + 12, y + 12], [x + 12, y - hi - 12], [x - w - 12, y + 12]]
        : [[0, 0], [0, -26], [0, 26], [40, 0], [-40, 0], ...(l.isle ? AROUND : [[40, 26], [-40, 26], [40, -26], [-40, -26], [70, 46], [-70, 46], [0, 60]])].map(([a, b]) => [x - w / 2 + a, y - hi / 2 + b]);
      const air = l === this.key ? 9 : 0; // the key is a sentence of its own, not a second line of a name
      const fits = ([a, b]) => a >= left + 4 && b >= top && a + w <= this.w - 4 && b + hi <= bottom - 2
        && !taken.some((t) => a < t[2] && a + w > t[0] && b - air < t[3] && b + hi + air > t[1]);
      const near = ([a, b]) => l !== this.key || inView.some(([p, q]) => Math.hypot(Math.max(0, a - p, p - a - w), Math.max(0, b - q, q - b - hi)) <= KEY_REACH);
      const over = (dots, [a, b]) => dots.filter(([p, q]) => p > a - 4 && p < a + w + 4 && q > b && q < b + hi).length;
      const hides = (at) => over(chips, at) + (l.cls === 'home' ? 0 : over(isles, at)); // dots and islands stay in sight
      const spot = spots.filter((at) => fits(at) && near(at)).sort((p, q) => hides(p) - hides(q))[0]; // the first of the best: nearest comes first
      l.el.classList.toggle('out', !spot);
      if (!spot) continue;
      l.el.style.transform = `translate(${Math.round(spot[0])}px,${Math.round(spot[1])}px)`;
      taken.push([spot[0] - 4, spot[1], spot[0] + w + 4, spot[1] + hi]);
    }
    // an island that can be seen but has no room for its name gets its place in the frame too
    const nameless = this.labels.filter((l) => l.isle && !l.apart && l.el.classList.contains('out'));
    if (nameless.length && this.full()) {
      this.setApart(this.labels.filter((l) => l.isle && (l.apart || nameless.includes(l))).map((l) => l.isle));
      this.paint(false);
      this.nameThings();
    }
  }

  // The house, its name beside it, and the plate that says when. The plate dates the storm, so it stands on it or
  // close to it, and always nearer to it than to the house; the name gives way where both want one place.
  nameHome() {
    const { room: [left, top, , bottom], plates } = this.open();
    const inside = ([a, b], w, hi) => a >= left + 6 && b >= top && a + w <= this.w - 6 && b + hi <= bottom;
    const free = ([a, b], w, hi, taken) => !taken.some((t) => a < t[2] && a + w > t[0] && b < t[3] && b + hi > t[1]);
    const put = (el, [x, y]) => { el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`; };
    const whirl = this.whirl();
    const [ex, ey, reach] = whirl ? [...this.px(whirl.x, whirl.y), (1 + 1.3 * whirl.much) * this.cam.s] : [this.w, bottom, 0];
    const gap = ([a, b], w, hi, [x0, y0, x1, y1] = [ex, ey, ex, ey]) => Math.hypot(Math.max(0, a - x1, x0 - a - w), Math.max(0, b - y1, y0 - b - hi));
    const inland = ([x, y], w, hi) => [0, 0.5, 1].flatMap((i) => [0, 1].map((j) => [x + w * i, y + hi * j])).map(([a, b]) => [this.cam.x + (a - this.w / 2) / this.cam.s, this.cam.y - (b - this.h / 2) / this.cam.s]).filter((m) => this.coast.at(...m) < 0 && this.coast.home(...m)).length; // rather over the sea than over the country
    let names = [[0, null, plates]];
    let hut = null;
    if (this.home) {
      const [x, y] = this.px(this.home.x, this.home.y);
      const size = this.house.clientWidth;
      put(this.house, [x - size / 2, y - size * 0.6]);
      hut = [x - size / 2, y - size * 0.6, x + size / 2, y + size * 0.4];
      const { el } = this.labels[0];
      const [w, hi] = [el.offsetWidth, el.offsetHeight];
      const over = y - size * 0.6 - hi - 1;
      const across = clamp(x - w / 2, left + 8, this.w - w - 8);
      const spots = [[x + size / 2 + 4, y - hi / 2 - 2], [x - w / 2, over], [x - size / 2 - 4 - w, y - hi / 2 - 2], [across, over], [across, y + size * 0.4 + 2]];
      const cover = (at) => Math.max(0, reach - gap(at, w, hi)) / (reach || 1); // letters are hard to read on the gold of the storm
      names = spots.map((at, i) => [(inside(at, w, hi) && free(at, w, hi, [...plates, hut]) ? 0 : 1000) + 40 * cover(at) + 2 * i, at, [...plates, hut, [at[0] - 6, at[1] - 2, at[0] + w + 6, at[1] + hi + 2]]]);
    }
    const dated = this.moment && !this.moment.hidden;
    const [w, hi] = dated ? [this.moment.offsetWidth, this.moment.offsetHeight] : [0, 0];
    const middle = hut && [(hut[0] + hut[2]) / 2, (hut[1] + hut[3]) / 2];
    const wrong = (at) => { // how far a place breaks the rule above
      if (!whirl) return 0;
      const [mx, my] = [at[0] + w / 2, at[1] + hi / 2];
      const far = Math.max(0, gap(at, w, hi) - reach - 40);
      const nearer = hut ? Math.max(0, gap(at, w, hi) + 8 - gap(at, w, hi, hut), Math.hypot(mx - ex, my - ey) + 8 - Math.hypot(mx - middle[0], my - middle[1])) : 0;
      return (far && 200 + far) + (nearer && 200 + nearer);
    };
    let best = null;
    for (const [cost, at, taken] of names) {
      let plate = [0, null];
      if (dated) {
        plate = [600, [left + 10, bottom - hi]]; // never left out: a coming storm must not look like now
        for (let y = top + 4; y <= bottom - hi; y += 6) {
          for (let x = left + 10; x <= this.w - w - 10; x += 8) {
            const spot = [x, y];
            if (!free(spot, w, hi, taken)) continue;
            const c = wrong(spot) + Math.abs(gap(spot, w, hi) - reach * 0.8) + 0.35 * Math.abs(x + w / 2 - ex) + (y < ey ? 30 : 0) + 14 * inland(spot, w, hi);
            if (c < plate[0]) plate = [c, spot];
          }
        }
      }
      if (!best || cost + plate[0] < best[0]) best = [cost + plate[0], at, plate[1]];
    }
    if (best[1]) put(this.labels[0].el, best[1]);
    if (best[2]) put(this.moment, best[2]);
  }

  explain() { // what the white dots are, and, when the storm is far from this reader, that it is
    const centres = this.centres(this.step);
    if (!centres.length) return;
    const mid = (k) => centres.map((c) => c[k]).sort((a, b) => a - b)[centres.length >> 1];
    const { home } = this;
    const km = Math.hypot((mid(0) - home.x), (mid(1) - home.y)) * 111 * Math.cos((home.lat * Math.PI) / 180);
    const dot = h('canvas', { width: 28, height: 28, 'aria-hidden': 'true' });
    const ctx = dot.getContext('2d');
    ctx.scale(2, 2);
    chip(ctx, 7, 7, 4.4, 1);
    this.key.el.replaceChildren(...(km > 500 && this.storm(this.step) && this.members(this.step) >= TRIES / 2 ? [h('b', {}, `${W.stormFar} ${home.name}.`), ' '] : []), h('span', {}, dot, W.dots));
  }

  // ---- movement
  moving() { return this.ready && this.kind === 'wind' && clock.moving; }

  beat(dt, ms) {
    if (!this.moving() || !this.w) return;
    this.strokes.step(dt);
    if (dt) this.easeOff(ms);
    this.drawStrokes();
  }

  easeOff(ms) { // a slow phone gets fewer strokes, never slower wind
    this.pace.push(ms);
    if (this.pace.length < 20) return;
    const mean = this.pace.reduce((a, b) => a + b) / this.pace.length;
    this.pace = [];
    if (mean > 60 && this.thin > 0.3) { this.thin *= 0.7; this.strokes.thin *= 0.7; this.strokes.list.length = Math.round(this.strokes.list.length * 0.7); }
  }

  drawStrokes() {
    this.brush.canvas.hidden = this.kind !== 'wind';
    if (this.kind === 'wind' && this.w) this.brush.draw(this.strokes, this.dpr);
  }

  // ---- for tests: what is really used to draw
  probe(lat, lon) {
    const [u, v] = this.strokes.at(lon, mercY(lat), [0, 0]);
    return { vx: u * PACE, vy: -v * PACE };
  }

  // the storm centres on the picture now: one for each try that has one there
  dotsNow() { return this.kind === 'wind' && this.w && !this.plain() ? this.centres(this.step).map((c) => this.px(...c)).filter(([x, y]) => x >= 0 && y >= 0 && x <= this.w && y <= this.h) : []; }

  heads() { return this.kind === 'wind' ? this.strokes.heads() : []; }
}

function house() {
  const s = svg('0 0 44 44', 'house');
  s.append(path('M22 4 3 21h6v19h26V21h6z', 'walls'), path('M18 40V28h8v12z', 'door'));
  return s;
}

function middle(points, room = 0.7) { // the box that holds most of them: one stray try must not push the rest out of view
  const cut = (k, q) => points.map((p) => p[k]).sort((a, b) => a - b)[Math.round((points.length - 1) * q)];
  return [[cut(0, 0.08) - room, cut(1, 0.08) - room], [cut(0, 0.92) + room, cut(1, 0.92) + room]];
}

function beside(points, w, hi, W_, H_, eye) { // places for a note next to a cloud of dots, the nearest first
  const cut = (k, q) => points.map((p) => p[k]).sort((a, b) => a - b)[Math.round((points.length - 1) * q)];
  const [x0, x1, y0, y1] = [cut(0, 0.05), cut(0, 0.95), cut(1, 0.05), cut(1, 0.95)];
  const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const spots = [];
  for (let b = 0; b <= H_ - hi; b += 10) for (let a = 4; a <= W_ - w - 4; a += 12) spots.push([a, b]);
  const away = ([a, b]) => Math.hypot(Math.max(0, x0 - 8 - a - w, a - x1 - 8), Math.max(0, y0 - 8 - b - hi, b - y1 - 8)) + 0.15 * Math.hypot(a + w / 2 - x, b + hi / 2 - y);
  const glare = ([a, b]) => (eye ? 1.7 * Math.max(0, eye[2] - Math.hypot(Math.max(0, a - eye[0], eye[0] - a - w), Math.max(0, b - eye[1], eye[1] - b - hi))) : 0);
  return spots.map((p) => [away(p) + glare(p), p]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
}
