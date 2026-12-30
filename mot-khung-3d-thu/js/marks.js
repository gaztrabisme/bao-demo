// What a stop draws on the big map itself, over the painting and under the names: strokes, circles, a net, numbers.
// Everything lies in map degrees, so it travels with the camera.
import { mercY, dice, clamp } from '../../js/sea/geo.js';
import { fmt } from '../../hau-truong/js/fmt.js';
import { Soft, reduced } from '../../mot-khung/js/soft.js';
import { latOf } from './bend.js';

const [EGG, GOLD, INK, BLUE] = ['#fff3d6', '#ffc94f', 'rgb(18 7 3)', '#7ac8f0'];
const KM = 111.195;
const NB = '\u00a0';
const USED = new Set([118, 266, 431, 557, 702, 829, 941]); // seven of a thousand, as in chapter 3
const SEEN = { w: 98.2, e: 127, s: mercY(5.4), n: mercY(26.6) };
const roll = dice(41);
const WINDS = Array.from({ length: 1000 }, () => [roll(), roll(), roll(), roll()]);

export class Marks {
  constructor(scene, page) {
    Object.assign(this, { scene, page, stop: 0, was: '', phase: 0 });
    this.canvas = Object.assign(document.createElement('canvas'), { className: 'marks' });
    this.canvas.setAttribute('aria-hidden', 'true');
    scene.el.insertBefore(this.canvas, scene.names);
    this.on = new Soft(0);
    this.flaw = 'way';
  }
  show(stop) { // the old drawing goes, then the new one comes
    if (stop === this.next) return;
    this.next = stop;
    const has = [3, 5, 6, 7].includes(stop);
    if (this.on.v < 0.02 || reduced()) { this.stop = stop; this.on.set(has ? 1 : 0, { ms: 700, wait: reduced() ? 0 : 260 }); } else this.on.set(0, { ms: 260 });
    this.dirty = true;
  }
  again() { this.dirty = true; }

  draw(dt, cam, t) {
    if (this.on.v < 0.02 && !this.on.moving && this.stop !== this.next) { this.stop = this.next; this.on.set([3, 5, 6, 7].includes(this.stop) ? 1 : 0, { ms: 600 }); }
    const { scene, canvas } = this;
    const on = this.on.v;
    const show = on > 0.004;
    if (canvas.hidden === show) { canvas.hidden = !show; this.dirty = true; }
    if (!show) return;
    const living = this.stop === 3 && !reduced() && this.page.living();
    if (living) this.phase += dt;
    const key = `${cam.x} ${cam.y} ${cam.s} ${on} ${this.stop === 7 || this.stop === 6 ? t : ''} ${scene.w} ${scene.h}`;
    if (!this.dirty && !living && key === this.was) return;
    this.was = key;
    this.dirty = false;
    const { w, h, dpr } = scene;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) Object.assign(canvas, { width: Math.round(w * dpr), height: Math.round(h * dpr) });
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = ctx.lineJoin = 'round';
    const X = (x) => (x - cam.x) * cam.s + w / 2;
    const Y = (y) => h / 2 - (y - cam.y) * cam.s;
    const pen = { ctx, X, Y, on, cam, w, h, t, narrow: w < 700 };
    pen.circle = (lat, lon, km) => { // a true circle on the ground
      ctx.beginPath();
      for (let i = 0; i <= 72; i++) { const a = (i / 72) * Math.PI * 2; const la = lat + (km / KM) * Math.sin(a); ctx.lineTo(X(lon + ((km / KM) * Math.cos(a)) / Math.cos((lat * Math.PI) / 180)), Y(mercY(la))); }
      ctx.closePath();
    };
    pen.twice = (colour, wide, alpha = 1) => { ctx.globalAlpha = 0.75 * alpha * on; ctx.strokeStyle = INK; ctx.lineWidth = wide + 2.6; ctx.stroke(); ctx.globalAlpha = alpha * on; ctx.strokeStyle = colour; ctx.lineWidth = wide; ctx.stroke(); };
    pen.word = (text, x, y, { colour = EGG, size = 15, align = 'center', bold = 700, alpha = 1 } = {}) => {
      ctx.font = `${bold} ${size}px "Alegreya Sans", sans-serif`;
      ctx.textAlign = align; ctx.textBaseline = 'middle';
      ctx.globalAlpha = alpha * on; ctx.strokeStyle = 'rgb(18 8 5 / .85)'; ctx.lineWidth = size * 0.28; ctx.strokeText(text, x, y); ctx.fillStyle = colour; ctx.fillText(text, x, y);
    };
    ({ 3: () => this.#winds(pen), 5: () => this.#rule(pen), 6: () => this.#flaws(pen), 7: () => this.#numbers(pen) })[this.stop]?.();
    ctx.globalAlpha = 1;
  }

  // Stop 3. A thousand winds told by satellites, over the sea they come from: a drawing, not their true places.
  #winds({ ctx, X, Y, on, cam, w, h, narrow }) {
    ctx.globalAlpha = 0.45 * on;
    ctx.fillStyle = 'rgb(18 8 5)';
    ctx.fillRect(0, 0, w, h);
    const long = clamp(cam.s * 0.34, 5, 12);
    const lit = [];
    ctx.beginPath();
    WINDS.forEach(([a, b, c, d], i) => {
      const speed = 0.006 + 0.012 * d;
      let u = (a + this.phase * speed) % 1;
      const y = SEEN.s + (SEEN.n - SEEN.s) * b;
      const x = SEEN.w + (SEEN.e - SEEN.w) * u;
      const turn = 0.5 * Math.sin(x / 4.2) + 0.35 * Math.cos(y / 3) + (c - 0.5) * 0.3;
      u = Math.min(1, u * 14, (1 - u) * 14);
      const l = (USED.has(i) ? 1.9 : 1) * long * 0.5 * u;
      const p = [X(x) - l * Math.cos(turn), Y(y) + l * Math.sin(turn), X(x) + l * Math.cos(turn), Y(y) - l * Math.sin(turn)];
      if (USED.has(i)) lit.push(p); else { ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); }
    });
    ctx.globalAlpha = 0.8 * on;
    ctx.strokeStyle = 'rgb(182 208 192)';
    ctx.lineWidth = narrow ? 1 : 1.3;
    ctx.stroke();
    for (const [a, b, c, d] of lit) {
      ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d);
      ctx.globalAlpha = 0.28 * on; ctx.strokeStyle = GOLD; ctx.lineWidth = narrow ? 9 : 13; ctx.stroke();
      ctx.globalAlpha = on; ctx.lineWidth = narrow ? 3 : 4; ctx.stroke();
    }
  }

  // Stop 5. How far a storm may be, how near its centre must come, and the runs that are counted, by the limits in force.
  #rule(pen) {
    const { ctx, X, Y, on, narrow } = pen;
    const { rule } = this;
    if (!rule) return;
    const { lat, lon } = this.page.place();
    const trying = !rule.sameAsOurs;
    const lit = new Set(rule.counted);
    for (const { line, member } of this.scene.paths) {
      if (!lit.has(member)) continue;
      ctx.beginPath();
      line.forEach(([, x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
      ctx.globalAlpha = 0.6 * on; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
      ctx.globalAlpha = 0.85 * on; ctx.strokeStyle = GOLD; ctx.lineWidth = 1.4; ctx.stroke();
    }
    for (const [km, dash] of [[rule.rules.near_km, [2, 7]], [rule.rules.pass_km, []]]) {
      pen.circle(lat, lon, km);
      ctx.setLineDash(dash);
      if (!dash.length) { ctx.globalAlpha = 0.14 * on; ctx.fillStyle = GOLD; ctx.fill(); }
      pen.twice(trying ? BLUE : EGG, dash.length ? 2.2 : 1.8);
      ctx.setLineDash([]);
      if ((km / KM) * pen.cam.s < 20) continue; // too small for a name of its own
      const spot = [90, 60, 120, 40, 140, 20, 0, -30, -50, 210, -90].map((a) => [X(lon + ((km / KM) * Math.cos((a * Math.PI) / 180)) / Math.cos((lat * Math.PI) / 180)), Y(mercY(lat + (km / KM) * Math.sin((a * Math.PI) / 180)))]).find(([x, y]) => this.page.free(x, y - 12, 34, 12));
      if (spot) pen.word(`${fmt.number(km)}${NB}km`, spot[0], spot[1] - 12, { colour: trying ? '#bfe4f8' : EGG, size: narrow ? 14 : 17 });
    }
    // the reader's own level on the chart
    const { chart } = this.page;
    const v = rule.rules.level6;
    if (Math.abs(v - 10.8) > 0.04 && chart.data && v < chart.max.v) {
      const y = chart.Y(v);
      ctx.beginPath(); ctx.moveTo(chart.x0, y); ctx.lineTo(chart.x1, y);
      ctx.setLineDash([8, 5]); pen.twice(BLUE, 2.2); ctx.setLineDash([]);
      pen.word(fmt.unit(v, 1, 'm/s'), chart.x0 + (chart.x1 - chart.x0) * 0.62, y - 11, { colour: '#bfe4f8', size: 15 });
    }
  }

  #named(x, y, wide) { // a name of the map stands there
    return [...this.scene.names.children].some((n) => { if (getComputedStyle(n).opacity === '0') return false; const r = n.getBoundingClientRect(); return r.width && x + wide > r.left && x - wide < r.right && y + 12 > r.top && y - 12 < r.bottom; });
  }

  centre(t) { // where the storm is drawn at this hour, else the open sea off this home
    const { scene } = this;
    const s = scene.kind === 'wind' ? scene.storm_ ?? Array.from({ length: scene.last + 1 }, (_, i) => scene.storm(i)).find(Boolean) : null;
    return s ? [latOf(s.y), s.x, true] : [14.5, 112.2, false];
  }
  // Stop 6. What has a place on the map: how far a forecast path errs after so many days, and one storm on our net.
  #flaws(pen) {
    const { ctx, X, Y, on, cam, w, h, narrow } = pen;
    const [lat, lon] = this.held ??= this.centre();
    if (this.flaw === 'way') {
      const rows = [[5, 512], [4, 304], [3, 180], [2, 104], [1, 66]];
      rows.forEach(([, km], i) => { pen.circle(lat, lon, km); ctx.globalAlpha = 0.09 * on; ctx.fillStyle = EGG; ctx.fill(); pen.twice(i ? EGG : GOLD, i ? 1.3 : 2.6, i ? 0.8 : 1); });
      ctx.beginPath(); ctx.arc(X(lon), Y(mercY(lat)), 3.4, 0, 7); ctx.globalAlpha = on; ctx.fillStyle = GOLD; ctx.fill();
      for (const [day, km] of rows) {
        const [x, y] = [[lat - km / KM, lon], [lat + km / KM, lon]].map(([a, b]) => [X(b), Y(mercY(a))]).concat(day === 5 ? [[X(lon), Y(mercY(lat + km / KM)) + 32]] : []).find(([a, b]) => this.page.free(a, b - 11, 52, 12) && !this.#named(a, b - 11, 60)) ?? [];
        if (x === undefined) continue;
        if (((narrow || cam.s < 26) && day < 4) || (cam.s < 15 && day < 5)) continue;
        pen.word(`${day}${NB}ngày: ${km}${NB}km`, x, y - (narrow ? 10 : 12), { colour: day === 5 ? GOLD : EGG, size: day === 5 ? (narrow ? 16 : 20) : 14 });
      }
      return;
    }
    if (this.flaw === 'cell') { // the net of 0.25 degrees; the ring of strongest wind of Lane, 15 km from its centre
      const [a, b] = [Math.floor((cam.x - w / 2 / cam.s) * 4) / 4, (cam.x + w / 2 / cam.s)];
      ctx.beginPath();
      for (let x = a; x < b; x += 0.25) { ctx.moveTo(X(x), 0); ctx.lineTo(X(x), h); }
      const [s, n] = [latOf(cam.y - h / 2 / cam.s), latOf(cam.y + h / 2 / cam.s)];
      for (let y = Math.floor(s * 4) / 4; y < n; y += 0.25) { ctx.moveTo(0, Y(mercY(y))); ctx.lineTo(w, Y(mercY(y))); }
      ctx.globalAlpha = 0.5 * on; ctx.strokeStyle = '#cfe0d0'; ctx.lineWidth = 1; ctx.stroke();
      const [cy, cx] = [Math.round(lat * 4) / 4 + 0.125, Math.round(lon * 4) / 4 + 0.125];
      pen.circle(cy, cx, 15);
      ctx.globalAlpha = 0.3 * on; ctx.fillStyle = GOLD; ctx.fill(); pen.twice(GOLD, 3);
      const r = Math.abs(Y(mercY(cy + 15 / KM)) - Y(mercY(cy)));
      pen.word(`15${NB}km`, X(cx), Y(mercY(cy)) - r - 14, { colour: GOLD, size: narrow ? 16 : 19 });
      ctx.beginPath(); ctx.rect(X(cx - 0.125 - 0.5), Y(mercY(cy + 0.125 - 0.5)), 0.25 * cam.s, Y(mercY(cy - 0.125 - 0.5)) - Y(mercY(cy + 0.125 - 0.5))); pen.twice(EGG, 2.4);
      pen.word(`ô 28${NB}km`, X(cx - 0.5), Y(mercY(cy - 0.125 - 0.5)) + 14, { size: narrow ? 15 : 17 });
    }
  }

  // Stop 7. The painting laid open: the numbers it is painted from, one at each point of the net.
  #numbers(pen) {
    const { ctx, X, Y, on, cam, w, h, t, narrow } = pen;
    ctx.globalAlpha = 0.58 * on;
    ctx.fillStyle = 'rgb(18 8 5)';
    ctx.fillRect(0, 0, w, h);
    const wind = this.scene.kind === 'wind' ? this.scene.map.wind : null;
    if (!wind) return;
    const step = cam.s < 13 ? 3 : cam.s < 27 ? 2 : 1;
    const size = clamp(cam.s * step * 0.42, 11, narrow ? 14 : 17);
    const i = Math.min(Math.floor(t), wind.u.length - 2);
    const f = t - i;
    const at = (list, k) => list[i][k] * (1 - f) + list[i + 1][k] * f;
    for (let r = 0; r < wind.ny; r += step) for (let c = 0; c < wind.nx; c += step) {
      const [x, y] = [X(wind.lon0 + c * wind.dlon), Y(mercY(wind.lat0 + r * wind.dlat))];
      if (x < -20 || y < -20 || x > w + 20 || y > h + 20 || !this.page.free(x, y, 13, 9)) continue;
      const k = r * wind.nx + c;
      const v = Math.hypot(at(wind.u, k), at(wind.v, k));
      const strong = clamp((v - 2) / 9, 0, 1);
      pen.word(fmt.number(v, v < 9.95 ? 1 : 0), x, y, { size, bold: v >= 10.8 ? 700 : 500, colour: v >= 10.8 ? GOLD : EGG, alpha: 0.5 + 0.5 * strong });
    }
  }
  destroy() { this.on.drop(); this.canvas.remove(); }
}
