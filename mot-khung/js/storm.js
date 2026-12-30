// From the forecast to the few numbers the cloud is painted with, one set for each step: where, how large, how strong,
// how lopsided, how many runs have it and how closely they agree. Nothing here is made up; what the numbers do not
// say (the eye, the single towers) is left to the painter and is only allowed where the storm is strong enough.
import { Field, clamp, between, cubic } from '../../js/sea/geo.js';
import { smooth, centreAt } from '../../js/sea/threads.js';

const middle = (a) => { const b = [...a].sort((x, y) => x - y); const n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : NaN; };
const lerp = (a, b, f) => a + (b - a) * f;

export class Storms {
  constructor(map) {
    this.map = map;
    this.steps = map.times.length;
    this.paths = smooth(map.tracks ?? []);
    this.low = (map.tracks ?? []).map((t) => new Map(t.points.map((p) => [p[0], p[3]]))); // lowest pressure, by step
    this.members = Math.max(64, new Set(this.paths.map((p) => p.member)).size);
    this.fewest = 6;
    this.fields = new Map();
    this.kept = new Map();
  }
  field(i) { if (!this.fields.has(i)) this.fields.set(i, new Field(this.map.wind, i)); return this.fields.get(i); }

  // the wind round a place: how strongly it turns at a distance, and which side is stronger
  ring(f, x, y, r) {
    const v = [0, 0];
    let [turn, ax, ay, sum] = [0, 0, 0, 0];
    for (let k = 0; k < 24; k++) {
      const a = (k / 12) * Math.PI;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      f.at(x + c * r, y + s * r, v);
      const sp = Math.hypot(v[0], v[1]);
      turn += (c * v[1] - s * v[0]) / 24;
      sum += sp / 24; ax += (c * sp) / 12; ay += (s * sp) / 12;
    }
    return { turn, sum, ax, ay };
  }

  at(i, member) { // step i, all runs together or one of them
    const key = `${i}/${member ?? 'all'}`;
    if (this.kept.has(key)) return this.kept.get(key);
    const here = [];
    this.paths.forEach((p, k) => { if (member !== null && p.member !== member) return; const c = centreAt(p, i); if (c) here.push([c[0], c[1], this.low[k].get(i) ?? 1004, p.member]); });
    let out = null;
    const share = member === null ? new Set(here.map((c) => c[3])).size / this.members : here.length ? 1 : 0;
    if (here.length && (member !== null || share * this.members >= this.fewest - 0.5)) {
      const f = this.field(i);
      const [mx, my, p] = [0, 1, 2].map((k) => middle(here.map((c) => c[k])));
      const apart = Math.sqrt(here.reduce((s, c) => s + (c[0] - mx) ** 2 + (c[1] - my) ** 2, 0) / here.length / 2);
      let [x, y] = [mx, my];
      if (member === null) { // the wind shown is the mean of all runs: the cloud sits where that wind turns
        const score = (a, b) => (this.ring(f, a, b, 0.9).turn + this.ring(f, a, b, 1.8).turn) / 2 - 0.9 * ((a - mx) ** 2 + (b - my) ** 2);
        for (let h = 0.4; h > 0.02; h /= 2) for (let go = 0; go < 6; go++) {
          let best = score(x, y); let to = null;
          for (const [a, b] of [[h, 0], [-h, 0], [0, h], [0, -h]]) { const s = score(x + a, y + b); if (s > best) { best = s; to = [x + a, y + b]; } }
          if (!to) break;
          [x, y] = to;
        }
      }
      const rings = [0.6, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5].map((r) => ({ r, ...this.ring(f, x, y, r) }));
      const most = Math.max(...rings.map((q) => q.turn), 0.1);
      const edge = rings.filter((q) => q.turn > Math.max(7, most * 0.42)).pop()?.r ?? 1.5; // how far the strong turning reaches
      const two = rings.filter((q) => q.r >= 1 && q.r <= 3);
      const lop = ['ax', 'ay'].map((k) => two.reduce((s, q) => s + q[k] / Math.max(q.sum, 3), 0) / two.length);
      const long = Math.hypot(...lop);
      out = { x, y, power: clamp((1005 - p) / 43, 0, 1), size: clamp(0.62 + 0.16 * edge, 0.78, 1.28), agree: member === null ? Math.exp(-((apart / 1.05) ** 2)) : 1,
        much: this.fewest === 1 ? Math.max(0.3, between(0.05, 0.75, share)) : between(0.05, 0.75, share), lop: long > 0.9 ? lop.map((v) => (v / long) * 0.9) : lop, hPa: p, apart, share };
    }
    this.kept.set(key, out);
    return out;
  }

  // between two steps: the place on a smooth curve, the rest straight
  between(t, member) {
    const last = this.steps - 1;
    const i = Math.min(Math.floor(clamp(t, 0, last)), Math.max(0, last - 1));
    const f = clamp(t, 0, last) - i;
    const [z, a, b, c] = [i - 1, i, i + 1, i + 2].map((k) => (k < 0 || k > last ? null : this.at(k, member)));
    if (!a && !b) return null;
    if (!a || !b) { const s = a ?? b; const w = a ? 1 - f : f; return { ...s, much: s.much * w * w * (3 - 2 * w), i, f, a: s, b: s }; }
    const along = (k) => cubic((z ?? a)[k], a[k], b[k], (c ?? b)[k], f);
    const out = { x: along('x'), y: along('y'), lop: [lerp(a.lop[0], b.lop[0], f), lerp(a.lop[1], b.lop[1], f)], i, f, a, b };
    for (const k of ['power', 'size', 'agree', 'much', 'hPa', 'apart', 'share']) out[k] = lerp(a[k], b[k], f);
    return out;
  }
}

// A field between two steps. The storm travels, so near it each step is first shifted to where the storm is now: one
// storm that moves, and not one that fades while another comes.
export function carry(s, x, y, side, out) { // false: too far from the storm to matter
  if (!s) return false;
  const far = (x - s.x) * (x - s.x) + (y - s.y) * (y - s.y);
  if (far > 90) return false;
  const from = side ? s.b : s.a;
  const near = Math.exp(-far / 14);
  out[0] = x + (from.x - s.x) * near; out[1] = y + (from.y - s.y) * near;
  return true;
}
