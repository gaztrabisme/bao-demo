// The one painting. It is made once and never leaves; a camera travels over it. Boards are painted by the same hand as
// today's front (sea/ground.js) for the view that is being travelled to, and mixed under the moving camera; the
// strokes live in map degrees, so they keep blowing on the way.
// Where there is a graphics chip with WebGL2, that painting is only the first one: the sky (weather.js: ground, wind, cloud,
// pressure, ways in one canvas) is made ready behind it, comes in over it and then paints alone. Without it, without
// an answer ('lines'), or when the chip lets go, the painting below goes on as it always did.
import { Field, loadCoast, mercY, clamp, between, dice } from '../../js/sea/geo.js';
import { paintBoard, isWeak } from '../../js/sea/ground.js';
import { Strokes, LeafBrush } from '../../js/sea/strokes.js';
import { smooth, centreAt, chip, goldLeaf } from '../../js/sea/threads.js';
import { ISLES, drawIsles } from '../../js/sea/inset.js';
import { h } from '../../js/dom.js';
import { svg, path } from '../../js/pen.js';
import { Soft, reduced } from './soft.js';
import { Mix, Veil } from './glass.js';
import { Storms } from './storm.js';
import { PlainMix, PlainVeil, PlainStrokes } from './plain.js';

const DATA = { w: 99.6, e: 130.2, s: mercY(4.6), n: mercY(25.4) };
const NORTH = mercY(29.6);
const WHOLE = { x: 113, y: 16.2, w: 40, h: 36 }; // map degrees under everything: what is not yet painted finely
const TRIES = 64;
const Storms_ = Storms.prototype;
export const COUNTRY = [[102.2, mercY(8.2)], [114.6, mercY(23.6)]];
export const LAYERS = ['wind', 'pressure', 'spread', 'paths'];
const MORE = 1.14; // a board is painted a little larger than the window
const GRID = 4; // points per degree of the inlaid fields

export class Scene {
  constructor() {
    const canvas = (cls) => h('canvas', { class: cls, 'aria-hidden': 'true' });
    this.over = canvas('over');
    this.ghost = canvas('ghost');
    this.names = h('div', { class: 'names' });
    this.house = svg('0 0 44 44', 'house');
    this.house.append(path('M22 4 3 21h6v19h26V21h6z', 'walls'), path('M18 40V28h8v12z', 'door'));
    this.second = this.house.cloneNode(true); // the house of the place that is compared
    this.second.classList.add('second');
    this.names.append(this.house, this.second);
    const either = (Chip, Plain, cls) => { try { return new Chip(canvas(cls)); } catch { return new Plain(canvas(cls)); } }; // a canvas that was asked for one kind gives no other
    this.mix = either(Mix, PlainMix, 'ground');
    this.veil = either(Veil, PlainVeil, 'veil');
    this.brush = either(LeafBrush, PlainStrokes, 'strokes');
    this.el = h('div', { class: 'painting', test: 'painting', role: 'img' }, this.mix.canvas, this.brush.canvas, this.over, this.names, this.veil.canvas, this.ghost);
    this.sky = null; // Weather, once it is asked for
    this.skyOn = 0; // 0: the painting below; 1: the sky is coming in over it; 2: the sky alone
    this.look = 'storm';
    this.chosen = null; // the run whose storm and way are shown
    this.weak = this.mix instanceof PlainMix || isWeak(this.mix.gl); // no graphics chip: the processor paints, smaller and less often
    this.isles = ISLES.map((i) => ({ x: i.x, y: i.y, el: h('span', { class: 'name isle' }, i.name) }));
    this.names.append(...this.isles.map((i) => i.el));

    [this.cx, this.cy, this.cs] = [new Soft(108), new Soft(16), new Soft(Math.log(30))];
    [this.hx, this.hy, this.hon] = [new Soft(106), new Soft(16), new Soft(0)];
    this.t = new Soft(0);
    this.sheet = { top: new Soft(0), left: new Soft(0), bottom: new Soft(0) };
    this.wash = new Soft(4000);
    this.sand = new Soft(4000);
    this.inlay = [0, 0];
    this.strong = new Soft(1); // the strokes
    this.pathsOn = new Soft(0);
    this.placesOn = new Soft(0);
    this.islesOn = new Soft(0);
    this.lit = new Soft(0);
    this.member = null; // whose pressure is inlaid: the mean of all, or one run's own
    this.ownOn = new Soft(1);
    this.tone = { old: [38, 35, 32], now: [38, 35, 32] };
    this.touch = [0, 0];
    this.plates = [];
    this.run = null;
    this.drawn = 0;
    this.rng = dice(9);
    for (const k of ['mix', 'veil', 'brush']) this[k].canvas.addEventListener('webglcontextlost', () => this.lost(canvas), { once: true });
  }

  lost(canvas) { // the graphics chip went away: go on without it, on fresh canvases
    if (this.mix instanceof PlainMix) return;
    for (const [k, Plain, cls] of [['mix', PlainMix, 'ground'], ['veil', PlainVeil, 'veil'], ['brush', PlainStrokes, 'strokes']]) {
      const next = new Plain(canvas(cls));
      this[k].canvas.replaceWith(next.canvas);
      this[k] = next;
    }
    this.weak = true;
    this.w = 0;
    this.size();
    if (!this.plates.length) return;
    this.plates.splice(0).forEach((p) => p.alpha.drop());
    if (this.skyOn === 2) return;
    this.base();
    this.board(this.goal, 0);
    if (this.pressure && this.at_ !== null) this.refield();
    this.veilDirty = this.dirty = true;
  }

  get cam() { return { x: this.cx.v, y: this.cy.v, s: Math.exp(this.cs.v) }; }
  get goal() { return { x: this.cx.to, y: this.cy.to, s: Math.exp(this.cs.to) }; }
  px(x, y, cam = this.cam) { return [(x - cam.x) * cam.s + this.w / 2, this.h / 2 - (y - cam.y) * cam.s]; }
  map_(px, py, cam = this.cam) { return [cam.x + (px - this.w / 2) / cam.s, cam.y - (py - this.h / 2) / cam.s]; }

  size() {
    const [w, hi] = [innerWidth, innerHeight];
    if (w === this.w && hi === this.h) return false;
    Object.assign(this, { w, h: hi, dpr: this.weak ? 0.6 : Math.min(devicePixelRatio || 1, 2) });
    for (const c of [this.mix.canvas, this.brush.canvas, this.over, this.ghost]) Object.assign(c, { width: Math.round(w * this.dpr), height: Math.round(hi * this.dpr) });
    this.vd = this.weak ? 0.5 : Math.min(this.dpr, 1.5);
    Object.assign(this.veil.canvas, { width: Math.round(w * this.vd), height: Math.round(hi * this.vd) });
    return true;
  }

  // ---- the sky
  async openSky() { // once, after the first words: nothing here holds the page up
    if (this.skyAsked || this.weak) return;
    this.skyAsked = performance.now();
    try {
      const { Weather } = await import('./weather.js');
      const canvas = h('canvas', { class: 'sky', 'aria-hidden': 'true' });
      const gone = () => { this.land(); canvas.style.opacity = 0; };
      const sky = new Weather(canvas, { coast: this.coast, onLost: gone, onFail: (e) => { console.warn(e); gone(); this.skyFailed = true; } });
      this.brush.canvas.after(canvas);
      sky.setMap(this.kind === 'wind' ? this.map : null);
      sky.need(this.fewest);
      if (this.pressure) sky.setPressure(this.pressure);
      this.sky = sky;
    } catch (e) { console.warn(e); this.skyFailed = true; }
  }
  // the first pictures of the sky are still on the way: the page counts as busy, but never for long
  get rising() { return !this.weak && !this.skyFailed && this.kind === 'wind' && this.skyOn < 2 && !this.sky?.dead && !(performance.now() - this.skyAsked > 6000); }
  heaven(dt, blowing, cam) {
    const { sky } = this;
    if (!sky || sky.dead || this.kind !== 'wind') return;
    const now = reduced();
    sky.camera(cam, this.w, this.h, Math.min(devicePixelRatio || 1, 2));
    sky.time(clamp(this.t.v, 0, this.last));
    sky.home(this.hx.v, this.hy.v, this.hon.v);
    sky.calm(!blowing);
    sky.choose(this.chosen, { now });
    sky.mode(this.look, { now });
    const drawn = sky.draw(dt);
    if (this.skyOn === 2 || (!this.skyOn && !drawn)) return; // at rest it draws nothing, and is there all the same
    const at = performance.now();
    if (!this.skyOn) { this.skyOn = 1; this.skyAt = at; const ms = now ? 160 : 700; this.skyFull = at + ms; Object.assign(sky.canvas.style, { transition: `opacity ${ms}ms ease-in-out`, opacity: 1 }); this.dirty = true; } else if (at > this.skyFull + 40) {
      this.skyOn = 2;
      this.mix.canvas.hidden = this.brush.canvas.hidden = true;
      this.dirty = true;
    }
  }
  land() { // back to the painting below, for the view and hour that are shown
    if (!this.skyOn) return;
    const alone = this.skyOn === 2;
    this.skyOn = 0;
    if (this.sky) Object.assign(this.sky.canvas.style, { transition: 'none', opacity: 0 });
    this.mix.canvas.hidden = false;
    if (!alone || !this.plates.length) return;
    this.at_ = null;
    if (this.kind === 'wind') { this.blend(clamp(this.t.v, 0, this.last)); this.strokes.storm = this.storm_; this.strokes.view(this.goal, this.w, this.h, this.weak ? 0.5 : 1); }
    this.plates.splice(0).forEach((p) => this.free(p));
    this.base();
    this.board(this.goal, 0);
    this.veilDirty = true;
  }
  get storm3() { this.sky?.resolve(); return this.skyOn ? this.sky.storm : this.storm_; } // the storm as it is drawn at this hour

  // ---- what the numbers give to paint. kind 'wind', or 'lines' when there is no answer
  async load(map, first = true, pressure = null) {
    this.coast ??= await loadCoast();
    const flow = !first && !reduced() && !!this.kind;
    const was = flow && this.skyOn && this.sky.windNow ? { storm: this.sky.storm, wind: this.sky.windNow.slice(), mean: this.sky.pressure?.mean } : null;
    if (flow && !map?.times?.length && this.kind === 'wind') this.still(420); // no numbers: the picture goes and leaves the coast
    this.kind = map?.times?.length ? 'wind' : 'lines';
    this.map = map;
    this.fields = new Map();
    this.storms = new Map();
    this.fewest = 6;
    this.paths = this.kind === 'wind' ? smooth(map.tracks) : [];
    this.last = this.kind === 'wind' ? map.times.length - 1 : 0;
    this.strokes ??= new Strokes(this.coast);
    this.field = null;
    this.at_ = this.painted = null;
    if (this.kind === 'wind') { this.blend(clamp(this.t.v, 0, this.last)); this.strokes.blow(this.field); this.strokes.storm = this.storm_; } else this.land();
    this.sky?.setMap(this.kind === 'wind' ? map : null);
    this.pressure = this.kept = this.inlayGrid = null;
    if (pressure && this.kind === 'wind') this.setPressure(pressure);
    this.renewed = !first;
    if (was && this.kind === 'wind') this.pour(was);
  }
  // Another map under the same sky: the storm grows or goes from the shape and place it has, the wind turns, both in one
  // movement. The sky mixes from one run to another already; here the picture of before is given to it as the first.
  pour({ storm, wind, mean }) {
    const { sky } = this;
    const { storms, own } = sky;
    sky.from = storm;
    sky.before = undefined;
    if (mean && sky.pressure && mean.length === sky.pressure.mean.length) { sky.kept.set('was', mean); sky.before = 'was'; }
    own.jump(0);
    own.to = 1;
    for (const e of [sky.on.paths, sky.on.beads, sky.open]) { const { to } = e; e.jump(0); e.to = to; }
    storms.field = function field(i) {
      const real = Storms_.field.call(this, i);
      if (own.v >= 1) { delete this.field; return real; }
      if (!this.kept.has(`${i}/all`) || real.data.length !== wind.length) return real; // where the new storm is, is asked of the new wind alone
      const data = real.data.map((v, k) => wind[k] + (v - wind[k]) * own.v);
      return Object.assign(Object.create(Field.prototype), real, { data });
    };
    this.dirty = true;
  }
  fieldAt(i) { if (!this.fields.has(i)) this.fields.set(i, new Field(this.map.wind, i)); return this.fields.get(i); }
  centres(t) { return this.paths.map((p) => centreAt(p, t)).filter(Boolean); }
  members(i) { return new Set(this.paths.filter((p) => centreAt(p, i)).map((p) => p.member)).size; }
  need(n) { this.sky?.need(n); this.fewest = n; this.storms.clear(); this.at_ = null; }
  get stormy() { return Array.from({ length: this.last + 1 }, (_, i) => this.storm(i)).some(Boolean); }
  ownStorm(i) { return this.chosen !== null && this.skyOn && this.sky.storms ? this.sky.storms.at(i, this.chosen) : null; }
  storm(i) {
    if (this.skyOn && this.sky.storms) { const s = this.sky.storms.at(i, null); return s && s.much > 0.03 ? s : null; } // the same storm that is painted
    if (!this.storms.has(i)) this.storms.set(i, this.findStorm(this.centres(i), i));
    return this.storms.get(i);
  }
  findStorm(centres, step) { // as on today's front: where the mean wind turns round the middle of the tries
    if (!centres.length || centres.length < this.fewest) return null;
    const mid = (k) => centres.map((c) => c[k]).sort((a, b) => a - b)[centres.length >> 1];
    const [mx, my] = [mid(0), mid(1)];
    const field = this.fieldAt(step);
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

  // the wind and the storm between two steps of the forecast
  blend(t) {
    if (t === this.at_) return false;
    this.at_ = t;
    const i = Math.min(Math.floor(t), Math.max(0, this.last - 1));
    const f = t - i;
    const [a, b] = [this.fieldAt(i), this.fieldAt(Math.min(i + 1, this.last))];
    if (!this.field) this.field = Object.assign(Object.create(Field.prototype), a, { data: new Float32Array(a.data.length) });
    const { data } = this.field;
    for (let k = 0; k < data.length; k++) data[k] = a.data[k] + (b.data[k] - a.data[k]) * f;
    const [p, q] = [this.storm(i), this.storm(Math.min(i + 1, this.last))];
    const mixed = p && q ? { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, much: p.much + (q.much - p.much) * f, reach: 3.7 }
      : p ? { ...p, much: p.much * (1 - f) } : q ? { ...q, much: q.much * f } : null;
    this.storm_ = mixed && mixed.much > 0.03 ? mixed : null;
    if (this.pressure) this.inlayField(i, f);
    return true;
  }

  setPressure(p) { this.sky?.setPressure(p); this.pressure = p; this.kept = null; if (this.kind === 'wind' && this.at_ !== null) { const t = this.at_; this.at_ = null; this.blend(t); this.dirty = true; } }
  whose(member) {
    if (member === this.member) return;
    [this.before, this.member] = [this.member, member];
    this.ownOn.set(0, { now: true });
    this.ownOn.set(1, { ms: 420 });
    if (this.pressure && this.at_ !== null && this.skyOn < 2) this.refield();
  }
  refield() { const i = Math.min(Math.floor(this.at_), Math.max(0, this.last - 1)); this.inlayField(i, this.at_ - i); this.dirty = true; }
  numbers(member) { // hPa of the mean or of one run, by step and place
    if (member === null || member === undefined) return this.pressure.mean;
    this.kept ??= new Map();
    if (!this.kept.has(member)) { if (this.kept.size > 3) this.kept.clear(); this.kept.set(member, this.pressure.own(member)); }
    return this.kept.get(member);
  }
  inlayField(i, f) {
    const { sd, nt, ny, nx, lat0, lon0 } = this.pressure;
    const mean = this.numbers(this.member);
    const [was, part] = [this.numbers(this.before), this.ownOn.v];
    const [W, H] = [(nx - 1) * GRID + 1, (ny - 1) * GRID + 1];
    const south = mercY(lat0);
    const height = mercY(lat0 + ny - 1) - south;
    const data = this.inlaid ??= new Float32Array(W * H * 2);
    const j2 = Math.min(i + 1, nt - 1);
    const n = nx * ny;
    const cub = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    this.rows ??= Array.from({ length: H }, (_, j) => { const y = south + (height * j) / (H - 1); return clamp((2 * Math.atan(Math.exp((y * Math.PI) / 180)) - Math.PI / 2) * (180 / Math.PI) - lat0, 0, ny - 1.001); });
    [mean, sd].forEach((src, c) => {
      const g = this.tmp ??= new Float32Array(n);
      for (let k = 0; k < n; k++) g[k] = src[i * n + k] * (1 - f) + src[j2 * n + k] * f;
      if (!c && part < 1) for (let k = 0; k < n; k++) g[k] = g[k] * part + (was[i * n + k] * (1 - f) + was[j2 * n + k] * f) * (1 - part);
      const at = (x, y) => g[clamp(y, 0, ny - 1) * nx + clamp(x, 0, nx - 1)];
      for (let j = 0; j < H; j++) {
        const fy = this.rows[j];
        const y = Math.floor(fy);
        for (let k = 0; k < W; k++) {
          const fx = Math.min(k / GRID, nx - 1.001);
          const x = Math.floor(fx);
          const row = (r) => cub(at(x - 1, y + r), at(x, y + r), at(x + 1, y + r), at(x + 2, y + r), fx - x);
          data[(j * W + k) * 2 + c] = cub(row(-1), row(0), row(1), row(2), fy - y) - (c ? 0 : 1000); // small numbers: the texture has few digits
        }
      }
    });
    this.mix.setField({ nx: W, ny: H, data, box: [lon0, south, nx - 1, height] });
    this.inlayGrid = { W, H, data, lon0, south, w: nx - 1, height };
  }
  // the numbers under a point: mean wind of the runs, mean pressure and how far the runs differ
  under(x, y) {
    if (this.kind !== 'wind') return null;
    if (this.skyOn) return this.sky.under(x, y);
    const out = { wind: this.field.at(x, y, [0, 0]) };
    const f = this.field;
    if (x < f.west || x > f.west + f.width || y < f.south || y > f.south + f.height) return null;
    const g = this.inlayGrid;
    if (g) {
      const [u, v] = [((x - g.lon0) / g.w) * (g.W - 1), ((y - g.south) / g.height) * (g.H - 1)];
      if (u >= 0 && v >= 0 && u <= g.W - 1 && v <= g.H - 1) { const k = (Math.round(v) * g.W + Math.round(u)) * 2; out.pressure = g.data[k] + 1000; out.spread = Math.max(0, g.data[k + 1]); }
    }
    return out;
  }

  // ---- the camera
  frame(must, clear, { most = 84, wide = false } = {}) { // the box that must be seen, inside the part that the sheets leave free
    const [x0, x1, y0, y1] = [0, 1].flatMap((k) => [Math.min(...must.map((p) => p[k])), Math.max(...must.map((p) => p[k]))]);
    const free = [Math.max(60, this.w - clear.left - clear.right), Math.max(60, this.h - clear.top - clear.bottom)];
    const s = clamp(Math.min(free[0] / (x1 - x0), free[1] / (y1 - y0)), wide ? 7 : 12, most);
    const cam = { s, x: (x0 + x1) / 2 + (clear.right - clear.left) / 2 / s, y: (y0 + y1) / 2 + (clear.top - clear.bottom) / 2 / s };
    const half = [this.w / 2 / s, this.h / 2 / s];
    if (clear.left > 200) cam.x = Math.min(cam.x, Math.max(DATA.e - half[0], (x0 + x1) / 2 - (clear.left - clear.right) / 2 / s));
    else cam.x = half[0] * 2 > DATA.e - DATA.w ? Math.max(cam.x, 95 + half[0]) : clamp(cam.x, DATA.w + half[0], DATA.e - half[0]);
    const [lo, hi] = [DATA.s - clear.bottom / s + half[1], NORTH + (clear.top > 90 ? clear.top / s : 0) - half[1]];
    if (hi > lo) cam.y = clamp(cam.y, lo, hi);
    return cam;
  }

  aim(cam, now = false) {
    const g = this.goal;
    const same = !now && !this.renewed && Math.abs(g.s / cam.s - 1) < 0.004 && Math.hypot(g.x - cam.x, g.y - cam.y) * cam.s < 1.5;
    if (!same) {
      this.cx.set(cam.x, { now });
      this.cy.set(cam.y, { now });
      this.cs.set(Math.log(cam.s), { now });
    }
    if (this.skyOn === 2) { this.dirty = true; return; }
    const key = [this.w, this.h, this.kind, this.at_, cam.x, cam.y, cam.s].join();
    if (now && key === this.painted && this.plates.length) { this.dirty = true; return; } // the very same view: painted already
    this.painted = now ? key : null;
    this.renewed = false;
    if (now) { this.strokes.view(cam, this.w, this.h, this.weak ? 0.5 : 1); this.plates.splice(0).forEach((p) => this.free(p)); }
    if (!this.plates.length) this.base();
    if (!same || now) this.board(this.goal, now ? 0 : 480, now ? 0 : 90);
  }

  free(p) { this.mix.gl.deleteTexture(p.tex); p.alpha.drop(); }
  view(cam, w, hi, dpr) { return { w, h: hi, dpr, cam, kind: this.kind, home: null, light: [0.72, 0.82], storm: this.kind === 'wind' ? this.storm_ : null, field: this.kind === 'wind' ? this.field : null }; }
  base() {
    const s = clamp(this.w / 34, 22, 40);
    const p = this.plates[0] ?? { tex: this.mix.texture(), alpha: new Soft(1) };
    Object.assign(p, { cam: { x: WHOLE.x, y: WHOLE.y, s }, w: Math.round(WHOLE.w * s), h: Math.round(WHOLE.h * s) });
    this.mix.upload(p.tex, paintBoard(this.coast, this.view(p.cam, p.w, p.h, this.weak ? 0.28 : 1)));
    this.plates[0] = p;
  }
  board(cam, ms = 300, wait = 0) {
    const p = { tex: this.mix.texture(), alpha: new Soft(0), cam: { ...cam }, w: Math.round(this.w * MORE), h: Math.round(this.h * MORE) };
    if (this.plates.length > 3) this.free(this.plates.splice(1, 1)[0]);
    this.plates.push(p);
    this.again(p, this.dpr);
    p.alpha.set(1, { ms: ms || 1, wait, now: !ms });
    return p;
  }
  again(p, dpr) { this.mix.upload(p.tex, paintBoard(this.coast, this.view(p.cam, p.w, p.h, dpr))); this.dirty = true; }

  // the lacquer colour of the answer, washed over from the house
  colour(rgb, now = false) {
    if (rgb.join() === this.tone.now.join()) return;
    this.tone = { old: this.wash.moving ? this.tone.old : this.tone.now, now: rgb };
    const far = Math.hypot(this.w, this.h) + 120;
    if (now || reduced()) { this.wash.set(far, { now: true }); return; }
    this.wash.set(-90, { now: true });
    this.wash.set(far);
  }
  layer(k, at) {
    if (this.inlay[1] === k) return;
    this.inlay = [this.sand.moving && this.sand.v < 300 ? this.inlay[0] : this.inlay[1], k];
    this.touch = at ?? [this.w * 0.6, this.h * 0.35];
    const far = Math.hypot(this.w, this.h) + 120;
    this.sand.set(-90, { now: true });
    this.sand.set(far, { ms: 800 });
    this.strong.set([1, 0.4, 0.3, 0.45][k]);
  }

  // ---- one picture
  draw(dt, { blowing, idle }) {
    if (!this.coast) return;
    const cam = this.cam;
    const travel = this.cx.moving || this.cy.moving || this.cs.moving;
    this.heaven(dt, blowing, cam);
    const alone = this.skyOn === 2;
    const hour = clamp(this.t.v, 0, this.last);
    const turned = this.kind === 'wind' && (alone ? hour !== this.at_ : this.blend(hour));
    if (alone) { this.at_ = hour; this.rough = 0; } else if (turned) {
      const { strokes } = this;
      const had = strokes.storm;
      strokes.storm = this.storm_;
      if (!had !== !this.storm_) strokes.blow(this.field, blowing); else if (strokes.cam) strokes.lie();
      this.rough = 1;
      if (!this.weak) this.again(this.plates[this.plates.length - 1], this.w > 700 ? Math.min(0.85, this.dpr) : 1);
      else if (this.rough_ = ((this.rough_ ?? 0) + 1) % 6) this.dirty = true; else this.again(this.plates[this.plates.length - 1], 0.5);
    } else if (this.rough && ++this.rough > 8 && !travel) { this.rough = 0; this.base(); this.board(this.goal, 220).alpha.quiet = true; } // the same picture, painted finely
    if (alone) this.sharing = false; else if (this.ownOn.moving && this.pressure) { this.refield(); this.sharing = true; } else if (this.sharing) { this.sharing = false; this.refield(); }
    const calm = !travel && !turned && !this.sand.moving && !this.ownOn.moving && this.inlay[1] === 1; // the numbers on the lines are written when all is at rest
    if (calm !== this.numbered) { this.numbered = calm; this.dirty = true; }
    const top = this.plates[this.plates.length - 1];
    if (!alone && this.plates.length > 2 && !top.alpha.moving && !travel) { this.plates.splice(1, this.plates.length - 2).forEach((p) => this.free(p)); this.dirty = true; }

    const { w, h: hi, dpr } = this;
    const [hx, hy] = this.px(this.hx.v, this.hy.v, cam);
    const fresh = travel || turned || this.dirty || (!alone && top.alpha.moving) || this.sand.moving || this.hon.moving || this.hx.moving;
    if (fresh && !alone) {
      this.mix.draw({ w, h: hi, dpr, cam, plates: this.plates, layers: this.inlay, touch: this.touch, sand: this.sand.v, home: [hx, hy, this.kind === 'wind' ? this.hon.v : 0] });
    }
    if (fresh || this.pathsOn.moving || this.placesOn.moving || this.lit.moving) this.drawOver(cam);
    const s = this.sheet;
    if (fresh || s.top.moving || s.left.moving || s.bottom.moving || this.wash.moving || this.veilDirty) {
      this.veil.draw({ w, h: hi, dpr: this.vd, sheet: [s.top.v, s.left.v, s.bottom.v, 0.89], old: this.tone.old, now: this.tone.now, wash: this.wash.v, house: [hx, hy] });
      this.veilDirty = false;
    }
    if (fresh) this.nameThings(cam, hx, hy);
    this.dirty = false;

    this.brush.canvas.hidden = alone || this.kind !== 'wind';
    if (this.brush.canvas.hidden) return;
    const st = this.strokes;
    if (travel) this.follow(cam);
    Object.assign(st, { cam, w, h: hi });
    if (this.weak) st.thin = 0.5;
    if (!st.list.length) st.view(cam, w, hi, this.weak ? 0.5 : 1);
    this.owed = (this.owed ?? 0) + dt;
    if (!blowing && !fresh) return;
    this.beat = (this.beat ?? 0.03) * 0.9 + Math.min(dt, 0.12) * 0.1;
    // the wind alone needs no more than thirty pictures a second; where the processor paints, only as many as leave it time for a tap
    if (idle && !fresh && this.owed < (this.weak ? clamp(3 * this.beat, 0.066, 0.2) : 0.028)) return;
    if (blowing) st.step(Math.min(this.owed, 0.12));
    this.owed = 0;
    this.brush.canvas.style.opacity = this.strong.v.toFixed(3);
    this.brush.draw(st, dpr);
  }

  // the camera drew back: strokes that would crowd in the middle are laid down anew over the wider view
  follow(cam) {
    const st = this.strokes;
    const f = cam.s / (st.cam?.s ?? cam.s);
    if (f >= 1) return;
    const p = Math.min(0.5, (1 - f * f) * 1.5);
    Object.assign(st, { cam });
    for (const s of st.list) if (this.rng() < p) st.born(s, 0.12);
  }

  drawOver(cam) {
    const { over, dpr, w, h: hi } = this;
    const ctx = over.getContext('2d');
    const X = (x) => (x - cam.x) * cam.s + w / 2;
    const Y = (y) => hi / 2 - (y - cam.y) * cam.s;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hi);
    const on = this.skyOn ? 0 : this.pathsOn.v; // the sky draws the ways itself
    if (on > 0.01) {
      const t = this.t.v;
      const main = this.inlay[1] === 3 ? 1.9 : 0.8;
      const dim = this.run === null ? 1 : 1 - 0.68 * this.lit.v;
      ctx.lineCap = ctx.lineJoin = 'round';
      const trace = (line, from, to) => {
        ctx.beginPath();
        let pen = false;
        for (const [when, x, y] of line) {
          if (when < from || when > to) continue;
          if (pen) ctx.lineTo(X(x), Y(y)); else ctx.moveTo(X(x), Y(y));
          pen = true;
        }
        ctx.stroke();
      };
      ctx.strokeStyle = '#f6ecd6';
      for (const { line } of this.paths) { // the way gone is a trace, the way ahead is bright and then frays
        ctx.lineWidth = 0.9;
        ctx.globalAlpha = 0.16 * on * main * dim;
        trace(line, -1, 99);
        ctx.lineWidth = 1.15;
        ctx.globalAlpha = 0.30 * on * main * dim;
        trace(line, t - 0.13, t + 6);
      }
      for (const p of this.paths) {
        const c = alongAt(p, t);
        if (!c) continue;
        ctx.globalAlpha = on * (p.member === this.run ? 1 : dim);
        chip(ctx, X(c[0]), Y(c[1]), w > 700 ? 3 : 2.4, p.member);
      }
      if (this.run !== null) {
        for (const p of this.paths.filter((q) => q.member === this.run)) {
          ctx.globalAlpha = on * this.lit.v;
          ctx.strokeStyle = 'rgb(18 7 3)'; ctx.lineWidth = 6; trace(p.line, -1, 99);
          ctx.strokeStyle = '#ffc94f'; ctx.lineWidth = 2.8; trace(p.line, -1, 99);
          const c = alongAt(p, t);
          if (c) goldLeaf(ctx, X(c[0]), Y(c[1]), { size: 6.5 });
        }
      }
      ctx.globalAlpha = 1;
      // the paths too are sanded free from the point that was touched
      const R = on * (Math.hypot(w, hi) + 80);
      if (this.pathsOn.moving) { ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(blob(), this.from[0] - R * 1.25, this.from[1] - R * 1.25, R * 2.5, R * 2.5); ctx.globalCompositeOperation = 'source-over'; }
    }
    if (this.numbered && (this.skyOn ? this.pressure : this.inlayGrid)) this.hPa(ctx, cam);
    drawIsles(ctx, (x, y) => [X(x), Y(y)], cam.s, this.kind === 'lines');
    const dots = this.placesOn.v;
    if (dots > 0.01) {
      for (const p of this.places) {
        const [x, y] = [X(p.x), Y(p.y)];
        const hot = p.id === this.hover;
        ctx.globalAlpha = dots * (p.on === false ? 0.22 : 1);
        goldLeaf(ctx, x, y, { size: (hot ? 9 : p.on && p.few ? 7 : w > 700 ? 4.2 : 3.2) * (0.4 + 0.6 * dots), bare: false });
      }
      ctx.globalAlpha = 1;
    }
  }

  // each line of equal pressure says its number, where a few rays from the middle of the storm cross it
  hPa(ctx, cam) {
    const [g, c] = [this.skyOn ? this.sky.grid : this.inlayGrid, this.clear ?? { left: 0, right: 0, top: 0, bottom: 0 }];
    const at = (x, y) => {
      const [m, n] = this.map_(x, y, cam);
      const [u, v] = [((m - g.lon0) / g.w) * (g.W - 1), ((n - g.south) / g.height) * (g.H - 1)];
      if (u < 3 || v < 3 || u > g.W - 4 || v > g.H - 4) return null;
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const q = (a, b) => g.data[((j + b) * g.W + i + a) * 2];
      return 1000 + (q(0, 0) * (1 - u + i) + q(1, 0) * (u - i)) * (1 - v + j) + (q(0, 1) * (1 - u + i) + q(1, 1) * (u - i)) * (v - j);
    };
    const free = [Math.max(8, c.left > 200 ? c.left : 8), c.top + 4, this.w - 8, this.h - c.bottom];
    let low = null;
    for (let y = free[1]; y < free[3]; y += 10) for (let x = free[0]; x < free[2]; x += 10) { const p = at(x, y); if (p !== null && (!low || p < low[2])) low = [x, y, p]; }
    if (!low) return;
    const wide = this.w > 700;
    ctx.font = `700 ${wide ? 14 : 12.5}px "Alegreya Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const put = [];
    const house = this.px(this.hx.v, this.hy.v, cam);
    const step = low[2] < 996 ? 4 : 2;
    for (const angle of [0.35, 2.5, 4.4, 5.6, 1.4, 3.5]) {
      let was = low[2];
      for (let r = 4; r < 1400; r += 4) {
        const [x, y] = [low[0] + Math.cos(angle) * r, low[1] + Math.sin(angle) * r];
        const p = at(x, y);
        if (p === null) break;
        const line = Math.floor(Math.max(p, was) / step) * step;
        const crossed = line > Math.min(p, was);
        was = p;
        if (!crossed || x < free[0] + 16 || x > free[2] - 16 || y < free[1] + 8 || y > free[3] - 10 || (x > this.w - 118 && y < c.top + 34)) continue; // nor under the buttons in the corner
        if (Math.hypot(house[0] - x, house[1] - y) < (wide ? 58 : 40) || put.some(([a, b, l]) => Math.hypot(a - x, b - y) < (l === line ? 150 : 46))) continue;
        put.push([x, y, line]);
        const text = put.length === 1 ? `${line}\u00a0hPa` : String(line);
        ctx.strokeStyle = 'rgb(18 8 5 / .85)';
        ctx.lineWidth = 4;
        ctx.strokeText(text, x, y);
        ctx.fillStyle = '#fff3d6';
        ctx.fillText(text, x, y);
      }
    }
  }

  nameThings(cam, hx, hy) {
    const size = this.w >= 900 ? 58 : 40;
    this.house.style.width = this.house.style.height = `${size}px`;
    this.house.style.transform = `translate(${hx - size / 2}px,${hy - size * 0.6}px)`;
    this.house.style.opacity = this.hon.v;
    if (this.other) {
      const [x, y] = this.px(this.other.x, this.other.y, cam);
      Object.assign(this.second.style, { width: `${size}px`, height: `${size}px`, transform: `translate(${x - size / 2}px,${y - size * 0.6}px)` });
    }
    this.second.classList.toggle('on', !!this.other && this.two);
    const on = this.islesOn.v;
    const near = Math.abs(this.isles[0].y - this.isles[1].y) * cam.s < 62;
    for (const i of this.isles) {
      const [x, y] = this.px(i.x, i.y, cam);
      const above = i === this.isles[1] || near || (this.clear && y > this.h - this.clear.bottom - 26);
      i.el.style.transform = `translate(${x}px,${y}px) translate(-50%, ${above ? -32 : 12}px)`;
      const c = this.clear;
      i.el.style.opacity = c && (y < c.top || y > this.h - c.bottom) ? 0 : on; // never half under a sheet
    }
    this.follows?.(cam);
  }

  still(ms = 170) { // readers who want no travel get a short fade from the picture before
    if (!this.w || !this.plates.length) return;
    const ctx = this.ghost.getContext('2d');
    ctx.clearRect(0, 0, this.ghost.width, this.ghost.height);
    if (this.skyOn) ctx.drawImage(this.sky.snapshot(), 0, 0, this.ghost.width, this.ghost.height);
    for (const c of [...(this.skyOn ? [] : [this.mix.canvas, this.brush.canvas]), this.over, this.veil.canvas]) if (!c.hidden) { ctx.globalAlpha = c === this.brush.canvas ? this.strong.v : 1; ctx.drawImage(c, 0, 0, this.ghost.width, this.ghost.height); }
    ctx.globalAlpha = 1;
    this.ghost.getAnimations().forEach((a) => a.cancel());
    this.ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'linear' });
  }
}

export function alongAt({ line }, t) { // the centre between the points, so that it glides with the hours
  if (t < line[0][0] || t > line[line.length - 1][0]) return null;
  let i = 1;
  while (i < line.length - 1 && line[i][0] < t) i++;
  const [a, b] = [line[i - 1], line[i]];
  const f = b[0] === a[0] ? 0 : (t - a[0]) / (b[0] - a[0]);
  return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

let mask = null;
export function blob() { // a rubbed place with a grainy edge: full in the middle, gone at 0.8 of its half width
  if (mask) return mask;
  const n = 512;
  mask = Object.assign(document.createElement('canvas'), { width: n, height: n });
  const ctx = mask.getContext('2d');
  const img = ctx.createImageData(n, n);
  const r = dice(5);
  const cells = Array.from({ length: 65 * 65 }, r);
  const soft = (x, y) => { const [i, j] = [x | 0, y | 0]; const [a, b] = [between(0, 1, x - i), between(0, 1, y - j)]; const c = (p, q) => cells[(j + q) * 65 + i + p]; return (c(0, 0) * (1 - a) + c(1, 0) * a) * (1 - b) + (c(0, 1) * (1 - a) + c(1, 1) * a) * b; };
  for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) {
    const d = Math.hypot(x - n / 2, y - n / 2) / (n / 2) + (soft(x / 8, y / 8) - 0.5) * 0.16 + (r() - 0.5) * 0.08;
    img.data[o + 3] = 255 * (1 - between(0.76, 0.82, d));
  }
  ctx.putImageData(img, 0, 0);
  return mask;
}
