// One drawing: the 64 runs' wind at home. Low and quiet it is a living thread; raised, the lines gather into the band
// with its middle line; opened, they fan out to where they really are. Nothing is swapped, only bent.
import { clamp, cubic, dice } from '../../js/sea/geo.js';
import { h } from '../../js/dom.js';
import { Soft } from './soft.js';

const NS = 'http://www.w3.org/2000/svg';
const SUB = 4;
const r0 = dice(64);
const SPARK = Array.from({ length: 64 }, () => [r0(), r0()]);

export class Chart {
  constructor() {
    this.canvas = h('canvas', { class: 'chart-ink', 'aria-hidden': 'true' });
    this.hits = document.createElementNS(NS, 'svg');
    this.hits.setAttribute('class', 'hits');
    this.top = new Soft(0);
    this.base = new Soft(0);
    this.max = new Soft(24);
    this.gather = new Soft(0); // 0 each line where it is, 1 all inside the band
    this.band = new Soft(0);
    this.lines = new Soft(0.5);
    this.marks = new Soft(0); // the scale, level 8, now, the hour
    this.bend = new Soft(1);
    this.lit = new Soft(0);
    this.olderOn = new Soft(0);
    this.here = new Soft(0); // is there anything to draw
    this.run = null;
    this.older = null;
    this.phase = 0;
  }

  // m: wind[64][21], stats
  set(m, now = false) {
    const next = m && { wind: m.wind, p10: m.stats.p10, p50: m.stats.p50, p90: m.stats.p90 };
    if (next && this.data && !now) {
      this.old = this.shown();
      this.bend.set(0, { now: true });
      this.bend.set(1);
    } else { this.old = null; this.bend.set(1, { now: true }); }
    if (next) {
      this.data = next;
      this.n = next.p50.length;
      this.max.set(Math.max(21, 1.12 * Math.max(...next.wind.map((w) => Math.max(...w)))), { now });
    }
    this.here.set(next ? 1 : 0, { ms: 400, now });
    this.dirty = true;
  }
  shown() {
    const f = this.bend.v;
    const { data, old } = this;
    if (!old || f >= 1) return data;
    const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * f);
    return { wind: data.wind.map((w, k) => mix(old.wind[k], w)), p10: mix(old.p10, data.p10), p50: mix(old.p50, data.p50), p90: mix(old.p90, data.p90) };
  }

  layout({ x0, x1, top, base, box }, depth, now = false) {
    Object.assign(this, { x0, x1, box, depth });
    this.top.set(top, { now });
    this.base.set(base, { now });
    this.gather.set(depth === 1 ? 1 : 0, { now });
    this.band.set([0.12, 1, 0.42][depth], { now });
    this.lines.set([0.42, 0.10, 0.50][depth], { now });
    this.marks.set(depth ? 1 : 0, { now });
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    const [W, H] = [Math.round(box.width * this.dpr), Math.round(box.height * this.dpr)];
    if (this.canvas.width !== W || this.canvas.height !== H) Object.assign(this.canvas, { width: W, height: H });
    this.dirty = true;
  }

  X(i) { return this.x0 + ((this.x1 - this.x0) * i) / (this.n - 1); }
  Y(v) { return this.base.v - ((this.base.v - this.top.v) * v) / this.max.v; }
  stepAt(x) { return clamp(((x - this.x0) / (this.x1 - this.x0)) * (this.n - 1), 0, this.n - 1); }
  get moving() { return [this.top, this.base, this.max, this.gather, this.band, this.lines, this.marks, this.bend, this.lit, this.olderOn, this.here].some((s) => s.moving); }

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
    const g = this.gather.v;
    const { n } = this;
    const ys = d.wind.map((w) => w.map((v, i) => { // gathered: a far run lies at the edge of the band, a near one inside
      const mid = d.p50[i];
      const room = v > mid ? d.p90[i] - mid : mid - d.p10[i];
      const inside = room > 0.01 ? mid + Math.sign(v - mid) * room * Math.tanh(Math.abs(v - mid) / room) : mid;
      return this.Y(v + (inside - v) * g);
    }));
    const curves = ys.map((y) => this.curve(y));
    const [y0, y8] = [this.Y(0), this.Y(17.2)];
    const ramp = ctx.createLinearGradient(0, y0, 0, Math.min(y8, y0 - 1)); // weak wind silver-green, strong wind gold: as the strokes on the sea
    ramp.addColorStop(0, 'rgb(128 178 162)');
    ramp.addColorStop(0.5, 'rgb(206 212 176)');
    ramp.addColorStop(1, 'rgb(255 205 95)');
    const line = (p) => { ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); };
    ctx.lineJoin = ctx.lineCap = 'round';
    const m = this.marks.v * all;
    if (m > 0.01) this.scale(ctx, m, y0, y8, now);
    if (this.band.v > 0.01) {
      const [a, b] = [this.curve(d.p90.map((v) => this.Y(v))), this.curve(d.p10.map((v) => this.Y(v)))];
      line(a);
      for (let i = b.length - 2; i >= 0; i -= 2) ctx.lineTo(b[i], b[i + 1]);
      ctx.closePath();
      ctx.globalAlpha = 0.36 * this.band.v * all;
      ctx.fillStyle = ramp;
      ctx.fill();
    }
    ctx.strokeStyle = ramp;
    const dim = (1 - 0.62 * this.lit.v) * (1 - 0.6 * this.olderOn.v);
    ctx.lineWidth = this.depth === 0 ? 0.9 : 1.1;
    ctx.globalAlpha = this.lines.v * all * dim;
    curves.forEach((p) => { line(p); ctx.stroke(); });
    const mid = this.curve(d.p50.map((v) => this.Y(v)));
    ctx.globalAlpha = all * (0.55 + 0.45 * this.marks.v) * (1 - 0.35 * this.lit.v);
    ctx.lineWidth = 1.2 + 1.8 * this.marks.v;
    ctx.strokeStyle = this.marks.v > 0.02 ? 'rgb(255 246 222)' : ramp;
    line(mid);
    ctx.stroke();
    if (1 - this.marks.v > 0.02) { // the wind runs along the thread
      ctx.strokeStyle = 'rgb(255 240 200)';
      ctx.lineWidth = 1.5;
      curves.forEach((p, k) => {
        const [a, b] = SPARK[k];
        const at = ((a + this.phase * (0.035 + 0.05 * b)) % 1) * (p.length / 2 - 4);
        const i = Math.floor(at);
        ctx.globalAlpha = 0.75 * all * (1 - this.marks.v) * Math.sin((at / (p.length / 2 - 4)) * Math.PI);
        ctx.beginPath();
        for (let q = 0; q < 3; q++) { const j = (i + q) * 2; const f = at - i; const [x, y] = [p[j] + (p[j + 2] - p[j]) * f, p[j + 1] + (p[j + 3] - p[j + 1]) * f]; if (q) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.stroke();
      });
    }
    if (this.older && this.olderOn.v > 0.01) this.drawOlder(ctx);
    if (this.run !== null && this.lit.v > 0.01) {
      ctx.globalAlpha = this.lit.v * all;
      line(curves[this.run]);
      ctx.strokeStyle = 'rgb(18 7 3)'; ctx.lineWidth = 6.5; ctx.stroke();
      ctx.strokeStyle = '#ffc94f'; ctx.lineWidth = 3; ctx.stroke();
    }
    if (m > 0.01) { // the hour that the map shows
      const x = this.X(t);
      const i = Math.min(Math.floor(t), n - 2);
      const src = this.run !== null ? ys[this.run] : d.p50.map((v) => this.Y(v));
      const y = src[i] + (src[i + 1] - src[i]) * (t - i);
      ctx.globalAlpha = m;
      ctx.strokeStyle = '#ffc94f';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x, this.top.v - 2); ctx.lineTo(x, y0); ctx.stroke();
      ctx.fillStyle = '#ffc94f';
      ctx.strokeStyle = 'rgb(18 7 3)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  scale(ctx, m, y0, y8, now) {
    const { x0, x1 } = this;
    ctx.globalAlpha = 0.30 * m;
    ctx.strokeStyle = 'rgb(244 234 213)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0);
    for (const x of this.days ?? []) { ctx.moveTo(this.X(x), y0); ctx.lineTo(this.X(x), this.top.v); }
    ctx.stroke();
    ctx.globalAlpha = 0.95 * m;
    ctx.strokeStyle = 'rgb(226 92 58)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(x0, y8); ctx.lineTo(x1, y8); ctx.stroke();
    ctx.setLineDash([]);
    if (now >= 0 && now <= this.n - 1) { ctx.globalAlpha = 0.7 * m; ctx.strokeStyle = 'rgb(244 234 213)'; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(this.X(now), this.top.v); ctx.lineTo(this.X(now), y0); ctx.stroke(); ctx.setLineDash([]); }
  }

  drawOlder(ctx) { // the middle line of the last runs, the older the paler
    this.older.forEach((o, k) => {
      ctx.globalAlpha = this.olderOn.v * (0.95 - 0.13 * k);
      ctx.strokeStyle = k ? 'rgb(236 116 78)' : 'rgb(255 246 222)';
      ctx.lineWidth = k ? 2 : 3;
      ctx.beginPath();
      let pen = false;
      o.at.forEach((i, j) => { if (i < 0 || i > this.n - 1) return; if (pen) ctx.lineTo(this.X(i), this.Y(o.p50[j])); else ctx.moveTo(this.X(i), this.Y(o.p50[j])); pen = true; });
      ctx.stroke();
    });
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
        p.setAttribute('aria-label', name(k));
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
    });
    this.mark();
  }
  mark() { [...this.hits.children].forEach((p, k) => { p.setAttribute('class', k === this.run ? 'on' : ''); p.setAttribute('tabindex', k === (this.run ?? 0) ? 0 : -1); p.setAttribute('aria-pressed', k === this.run); }); }
}
