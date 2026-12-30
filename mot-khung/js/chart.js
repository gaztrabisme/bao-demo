// One drawing: the 64 runs' wind at home. Low and quiet it is a living thread; raised, it stands on its scale with the
// middle line and the band; opened, the 64 lines stand forward. Nothing is swapped, only raised. Every line lies where
// its numbers are, at every depth. Gold are the runs that the answer counts.
import { clamp, cubic, dice } from '../../js/sea/geo.js';
import { h } from '../../js/dom.js';
import { Soft } from './soft.js';

const NS = 'http://www.w3.org/2000/svg';
const SUB = 4;
const r0 = dice(64);
const SPARK = Array.from({ length: 64 }, () => [r0(), r0()]);
export const LEVELS = [10.8, 17.2];
export const STORM = 'M8 5.1a2.9 2.9 0 1 0 .01 0zM10.9 8.2C11 4.6 8.8 2 4.6 1.5M5.1 7.8C5 11.4 7.2 14 11.4 14.5'; // the sign of a storm, 16 by 16
const storm = new Path2D(STORM);
const [EGG, GOLD, PALE, TWO] = ['rgb(255 246 222)', 'rgb(255 201 79)', 'rgb(168 196 180)', 'rgb(122 200 240)'];

export class Chart {
  constructor() {
    this.canvas = h('canvas', { class: 'chart-ink', 'aria-hidden': 'true' });
    this.hits = document.createElementNS(NS, 'svg');
    this.hits.setAttribute('class', 'hits');
    this.top = new Soft(0);
    this.base = new Soft(0);
    this.max = new Soft(20);
    this.left = new Soft(0);
    this.right = new Soft(1);
    this.band = new Soft(0);
    this.lines = new Soft(0.5);
    this.marks = new Soft(0); // the scale, the levels, now, the hour
    this.bend = new Soft(1);
    this.lit = new Soft(0);
    this.olderOn = new Soft(0);
    this.twoOn = new Soft(0);
    this.here = new Soft(0); // is there anything to draw
    this.run = null;
    this.older = null;
    this.front = 0;
    this.gold = new Set();
    this.near = new Map();
    this.phase = 0;
  }

  // m: wind[64][21], stats; ceiling: the top of the scale, one for the whole forecast; count: what the answer counts
  set(m, { ceiling = 20, count = null, now = false } = {}) {
    const next = m && { wind: m.wind, p10: m.stats.p10, p50: m.stats.p50, p90: m.stats.p90 };
    if (next && this.data && !now) {
      this.old = this.shown();
      this.bend.set(0, { now: true });
      this.bend.set(1);
    } else { this.old = null; this.bend.set(1, { now: true }); }
    this.gold = count?.runs ?? new Set();
    this.near = count?.near ?? new Map();
    this.until = count?.until ?? null;
    if (next) {
      this.data = next;
      this.n = next.p50.length;
      this.max.set(ceiling, { now });
    }
    this.on = !!next;
    this.here.set(next ? 1 : 0, { ms: 400, now });
    this.dirty = true;
  }
  second(m) { if (m) this.other = m.stats; this.twoOn.set(m ? 1 : 0); this.dirty = true; }
  shown() {
    const f = this.bend.v;
    const { data, old } = this;
    if (!old || f >= 1) return data;
    const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * f);
    return { wind: data.wind.map((w, k) => mix(old.wind[k], w)), p10: mix(old.p10, data.p10), p50: mix(old.p50, data.p50), p90: mix(old.p90, data.p90) };
  }

  layout({ x0, x1, top, base, box }, depth, now = false, hidden = false) {
    Object.assign(this, { box, depth });
    this.left.set(x0, { now });
    this.right.set(x1, { now });
    this.top.set(top, { now });
    this.base.set(base, { now });
    this.band.set([0.12, 1, 0.30][depth], { now });
    this.lines.set([0.42, 0.62, 1][depth], { now });
    this.marks.set(depth ? 1 : 0, { now });
    this.here.set(this.on && !hidden ? 1 : 0, { now, ms: 300 });
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    const [W, H] = [Math.round(box.width * this.dpr), Math.round(box.height * this.dpr)];
    if (this.canvas.width !== W || this.canvas.height !== H) Object.assign(this.canvas, { width: W, height: H });
    this.dirty = true;
  }

  get x0() { return this.left.v; }
  get x1() { return this.right.v; }
  X(i) { return this.x0 + ((this.x1 - this.x0) * i) / (this.n - 1); }
  Y(v) { return this.base.v - ((this.base.v - this.top.v) * v) / this.max.v; }
  stepAt(x) { return clamp(((x - this.x0) / (this.x1 - this.x0)) * (this.n - 1), 0, this.n - 1); }
  at(list, t) { const i = clamp(Math.floor(t), 0, list.length - 2); return list[i] + (list[i + 1] - list[i]) * (t - i); }
  get moving() { return [this.top, this.base, this.left, this.right, this.max, this.band, this.lines, this.marks, this.bend, this.lit, this.olderOn, this.twoOn, this.here].some((s) => s.moving); }

  curve(ys) { // through every number, eased between them
    const pts = [];
    for (let i = 0; i < ys.length; i++) {
      pts.push(this.X(i), ys[i]);
      if (i === ys.length - 1) break;
      for (let k = 1; k < SUB; k++) {
        const v = cubic(ys[Math.max(0, i - 1)], ys[i], ys[i + 1], ys[Math.min(ys.length - 1, i + 2)], k / SUB);
        pts.push(this.X(i + k / SUB), clamp(v, Math.min(ys[i], ys[i + 1]), Math.max(ys[i], ys[i + 1])));
      }
    }
    return pts;
  }

  draw(dt, { t, now, living }) {
    if (!this.data || !this.box) return;
    const alive = living && this.depth === 0 && this.here.v > 0;
    if (!this.dirty && !this.moving && !alive && t === this.t) return;
    this.dirty = false;
    this.t = t;
    if (living) this.phase += dt;
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(this.dpr, 0, 0, this.dpr, -this.box.left * this.dpr, -this.box.top * this.dpr);
    ctx.clearRect(this.box.left, this.box.top, this.box.width, this.box.height);
    const all = this.here.v;
    if (all < 0.01) return;
    const d = this.shown();
    const { n } = this;
    const ys = d.wind.map((w) => w.map((v) => this.Y(v)));
    const curves = ys.map((y) => this.curve(y));
    const y0 = this.Y(0);
    const line = (p) => { ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); };
    const band = (hi, lo, style, alpha) => {
      const [a, b] = [this.curve(hi.map((v) => this.Y(v))), this.curve(lo.map((v) => this.Y(v)))];
      line(a);
      for (let i = b.length - 2; i >= 0; i -= 2) ctx.lineTo(b[i], b[i + 1]);
      ctx.closePath();
      ctx.globalAlpha = alpha * all;
      ctx.fillStyle = style;
      ctx.fill();
    };
    ctx.lineJoin = ctx.lineCap = 'round';
    const M = this.marks.v;
    const m = M * all;
    if (m > 0.01) this.scale(ctx, m, y0, now);
    if (this.band.v > 0.01) band(d.p90, d.p10, 'rgb(190 206 180)', 0.26 * this.band.v);
    const dim = (1 - 0.62 * this.lit.v) * (1 - 0.8 * this.olderOn.v) * (1 - 0.45 * this.twoOn.v);
    ctx.lineWidth = this.depth === 0 ? 0.9 : 1.1;
    for (const gold of [false, true]) {
      ctx.strokeStyle = gold ? GOLD : PALE;
      ctx.globalAlpha = Math.min(1, this.lines.v * all * dim * (gold ? 0.78 : this.depth === 1 ? 0.28 : 0.42 + 0.3 * (1 - M)));
      curves.forEach((p, k) => { if (this.gold.has(k) === gold) { line(p); ctx.stroke(); } });
    }
    const mid = d.p50.map((v) => this.Y(v));
    const soft = 1 - 0.35 * this.lit.v - 0.75 * this.olderOn.v * (1 - this.lit.v);
    line(this.curve(mid));
    if (M > 0.5) { ctx.globalAlpha = 0.6 * m * soft; ctx.strokeStyle = 'rgb(18 7 3)'; ctx.lineWidth = 4.6; ctx.stroke(); }
    ctx.globalAlpha = all * (0.55 + 0.45 * M) * soft;
    ctx.lineWidth = 1.2 + 1.4 * M;
    ctx.strokeStyle = EGG;
    ctx.stroke();
    const dots = (list, style, r, a) => { // the model gives one number every six hours: these
      ctx.globalAlpha = a;
      ctx.fillStyle = style;
      ctx.strokeStyle = 'rgb(18 7 3)';
      ctx.lineWidth = 1;
      list.forEach((y, i) => { ctx.beginPath(); ctx.arc(this.X(i), y, r, 0, 7); ctx.fill(); ctx.stroke(); });
    };
    if (m > 0.01) dots(mid, EGG, this.x1 - this.x0 > 600 ? 3.4 : 2, m * soft);
    if (1 - M > 0.02) { // the wind runs along the thread
      ctx.strokeStyle = 'rgb(255 240 200)';
      ctx.lineWidth = 1.5;
      curves.forEach((p, k) => {
        const [a, b] = SPARK[k];
        const at = ((a + this.phase * (0.035 + 0.05 * b)) % 1) * (p.length / 2 - 4);
        const i = Math.floor(at);
        ctx.globalAlpha = 0.75 * all * (1 - M) * Math.sin((at / (p.length / 2 - 4)) * Math.PI);
        ctx.beginPath();
        for (let q = 0; q < 3; q++) { const j = (i + q) * 2; const f = at - i; const [x, y] = [p[j] + (p[j + 2] - p[j]) * f, p[j + 1] + (p[j + 3] - p[j + 1]) * f]; if (q) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.stroke();
      });
    }
    if (m > 0.01 && this.bend.v > 0.6) {
      const small = this.x1 - this.x0 <= 600;
      const put = []; // on a small chart one sign stands for those that would lie over it
      for (const [k, i] of this.near) {
        const [x, y] = [this.X(i), this.at(ys[k], i)];
        if (small && put.some(([a, b]) => Math.hypot(a - x, b - y) < 10.5)) continue;
        put.push([x, y]);
        this.stormMark(ctx, x, y, m * dim * (this.depth === 1 ? 0.85 : 1), small ? 8 : 10);
      }
    }
    if (this.other && this.twoOn.v > 0.01) { // the second place, in its own colour
      const o = this.other;
      band(o.p90, o.p10, TWO, 0.22 * this.twoOn.v * M);
      const y = o.p50.map((v) => this.Y(v));
      line(this.curve(y));
      ctx.globalAlpha = 0.6 * this.twoOn.v * m; ctx.strokeStyle = 'rgb(18 7 3)'; ctx.lineWidth = 5; ctx.stroke();
      ctx.globalAlpha = this.twoOn.v * m; ctx.strokeStyle = TWO; ctx.lineWidth = 2.8; ctx.stroke();
      dots(y, TWO, 2.8, this.twoOn.v * m);
    }
    if (this.until !== null && this.until < n - 1 && m > 0.01) { // after the third day nothing is counted: that part lies under a coat
      const [a, b] = [this.X(this.until), this.x1 + 3];
      const coat = ctx.createLinearGradient(a, 0, Math.min(b, a + 26), 0);
      coat.addColorStop(0, `rgb(${this.coat ?? '18 8 5'} / 0)`);
      coat.addColorStop(1, `rgb(${this.coat ?? '18 8 5'} / .52)`);
      ctx.globalAlpha = m * (1 - this.lit.v) * (1 - this.olderOn.v) * (1 - this.twoOn.v);
      ctx.fillStyle = coat;
      ctx.fillRect(a, this.top.v, b - a, y0 - this.top.v + 1);
    }
    if (this.older && this.olderOn.v > 0.01) this.drawOlder(ctx, m);
    if (this.run !== null && this.lit.v > 0.01) {
      const gold = this.gold.has(this.run);
      ctx.globalAlpha = this.lit.v * all * M;
      line(curves[this.run]);
      ctx.strokeStyle = 'rgb(18 7 3)'; ctx.lineWidth = 6.5; ctx.stroke();
      ctx.strokeStyle = gold ? GOLD : EGG; ctx.lineWidth = 3; ctx.stroke();
      if (m > 0.01) dots(ys[this.run], gold ? GOLD : EGG, 3.2, this.lit.v * m);
      if (this.near.has(this.run) && m > 0.01) { const i = this.near.get(this.run); this.stormMark(ctx, this.X(i), this.at(ys[this.run], i), this.lit.v * m, 17); }
    }
    if (m > 0.01) { // the hour that the map shows
      const x = this.X(t);
      const y = this.at(this.run !== null ? ys[this.run] : mid, t);
      ctx.globalAlpha = m;
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x, this.top.v - 2); ctx.lineTo(x, y0); ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.strokeStyle = 'rgb(18 7 3)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  stormMark(ctx, x, y, alpha, size) {
    ctx.save();
    ctx.beginPath();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 16, size / 16);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = 'rgb(18 7 3)'; ctx.lineWidth = 6; ctx.stroke(storm);
    ctx.strokeStyle = 'rgb(255 120 80)'; ctx.lineWidth = 2.6; ctx.stroke(storm);
    ctx.restore();
  }

  scale(ctx, m, y0, now) {
    const { x0, x1 } = this;
    ctx.globalAlpha = 0.30 * m;
    ctx.strokeStyle = 'rgb(244 234 213)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0);
    for (const x of this.days ?? []) { ctx.moveTo(this.X(x), y0); ctx.lineTo(this.X(x), this.top.v); }
    ctx.stroke();
    LEVELS.forEach((v, k) => {
      ctx.globalAlpha = (k ? 0.95 : 0.8) * m;
      ctx.strokeStyle = k ? 'rgb(226 92 58)' : 'rgb(222 150 70)';
      ctx.lineWidth = k ? 1.6 : 1.3;
      ctx.setLineDash(k ? [7, 5] : [3, 5]);
      ctx.beginPath(); ctx.moveTo(x0, this.Y(v)); ctx.lineTo(x1, this.Y(v)); ctx.stroke();
    });
    ctx.setLineDash([]);
    if (now >= 0 && now <= this.n - 1) { ctx.globalAlpha = 0.7 * m; ctx.strokeStyle = 'rgb(244 234 213)'; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(this.X(now), this.top.v); ctx.lineTo(this.X(now), y0); ctx.stroke(); ctx.setLineDash([]); }
  }

  drawOlder(ctx, m) { // the middle line of the last runs, the older the fainter; the one that was tapped in front
    const order = this.older.map((_, k) => k).reverse().filter((k) => k !== this.front).concat(this.front);
    for (const k of order) {
      const o = this.older[k];
      const first = k === this.front;
      ctx.beginPath();
      let pen = false;
      o.at.forEach((i, j) => { if (i < 0 || i > this.n - 1) return; if (pen) ctx.lineTo(this.X(i), this.Y(o.p50[j])); else ctx.moveTo(this.X(i), this.Y(o.p50[j])); pen = true; });
      if (first) { ctx.globalAlpha = this.olderOn.v * m; ctx.strokeStyle = 'rgb(18 7 3)'; ctx.lineWidth = 6; ctx.stroke(); }
      ctx.globalAlpha = this.olderOn.v * m * (first ? 1 : 0.8 - 0.12 * k);
      ctx.strokeStyle = k ? 'rgb(240 124 84)' : EGG;
      ctx.lineWidth = first ? 3 : 1.8;
      ctx.stroke();
      if (o.label) { ctx.lineWidth = 1; ctx.globalAlpha *= 0.7; ctx.beginPath(); ctx.moveTo(this.X(o.last), this.Y(o.end)); ctx.lineTo(...o.label); ctx.stroke(); }
    }
  }

  // which run lies under the finger: the nearest line, or none
  runAt(x, y, reach = 20) {
    const t = this.stepAt(x);
    const i = Math.min(Math.floor(t), this.n - 2);
    let best = null;
    this.data.wind.forEach((w, k) => {
      const v = this.Y(w[i] + (w[i + 1] - w[i]) * (t - i));
      const steep = (this.Y(w[i + 1]) - this.Y(w[i])) / (this.X(1) - this.X(0));
      const d = Math.abs(v - y) / Math.hypot(1, steep);
      if (d < reach && (!best || d < best[0])) best = [d, k];
    });
    return best?.[1] ?? null;
  }

  // For a keyboard and a reading voice each run is a path of its own; the ink above draws it.
  place(on, { name, pick }) {
    if (!on || !this.data) { this.hits.replaceChildren(); return; }
    const { box } = this;
    this.hits.setAttribute('viewBox', `${box.left} ${box.top} ${box.width} ${box.height}`);
    if (this.hits.childElementCount !== this.data.wind.length) {
      this.hits.replaceChildren(...this.data.wind.map((_, k) => {
        const p = document.createElementNS(NS, 'path');
        p.dataset.test = `run-line-${k + 1}`;
        p.setAttribute('role', 'button');
        p.addEventListener('keydown', (e) => {
          const by = { ArrowUp: 1, ArrowDown: -1 }[e.key];
          if (!by && e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          const next = by ? (k + by + 64) % 64 : k;
          pick(next);
          this.hits.children[next].focus();
        });
        p.addEventListener('focus', () => { if (p.matches(':focus-visible')) pick(k); });
        return p;
      }));
    }
    this.data.wind.forEach((w, k) => {
      const c = this.curve(w.map((v) => this.Y(v)));
      let s = `M${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
      for (let i = 2; i < c.length; i += 2) s += `L${c[i].toFixed(1)} ${c[i + 1].toFixed(1)}`;
      this.hits.children[k].setAttribute('d', s);
      this.hits.children[k].setAttribute('aria-label', name(k));
      this.hits.children[k].dataset.counted = this.gold.has(k);
    });
    this.mark();
  }
  mark() { [...this.hits.children].forEach((p, k) => { p.setAttribute('class', k === this.run ? 'on' : ''); p.setAttribute('tabindex', k === (this.run ?? 0) ? 0 : -1); p.setAttribute('aria-pressed', k === this.run); }); }
}
