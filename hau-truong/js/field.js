// Pressure on the 1 degree grid: colours on one scale, a finer grid for the large map, and its isobars.
import { ask, getJson, members, scenario } from './data.js';
import { cubic, clamp } from '../../js/sea/geo.js';

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const ramp = (stops) => {
  const c = stops.map(hex);
  const out = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const x = (i / 255) * (c.length - 1);
    const k = Math.min(c.length - 2, Math.floor(x));
    const [r, g, b] = [0, 1, 2].map((j) => Math.round(c[k][j] + (c[k + 1][j] - c[k][j]) * (x - k)));
    out[i] = (255 << 24) | (b << 16) | (g << 8) | r;
  }
  return out;
};
// High pressure is the dark ground, low pressure the shell: a storm shows as a bright spot.
const DEPTH = ['#0c100d', '#1a2a22', '#2f4a3d', '#527061', '#839e8c', '#bccbb9', '#f4f1e2'];
// Above and below the mean of the 64: silver-green and copper, dark where there is no difference.
const APART = ['#c4dccb', '#7f9f8d', '#3d5346', '#191512', '#5c3526', '#a8623f', '#eab08a'];
const tables = { value: ramp(DEPTH), apart: ramp(APART) };
export const css = (kind) => (kind === 'value' ? DEPTH : APART).join(',');

// Colours by number, for a map that shares the scale of another picture: [[share, colour], ...] between `from` and `to`, hPa.
export function scaleOf(from, to, stops) {
  const even = Array.from({ length: 51 }, (_, i) => { // the stops need not stand at even steps
    const x = i / 50;
    const j = Math.max(0, Math.min(stops.length - 2, stops.findIndex((s, k) => k === stops.length - 2 || stops[k + 1][0] >= x)));
    const [[a, p], [b, q]] = [stops[j], stops[j + 1]];
    const f = clamp((x - a) / (b - a || 1), 0, 1);
    return `#${hex(p).map((v, c) => Math.round(v + (hex(q)[c] - v) * f).toString(16).padStart(2, '0')).join('')}`;
  });
  return { from, to, table: ramp(even) };
}

export class Pressure {
  constructor({ data, shape }, grid) {
    [this.n, this.steps, this.ny, this.nx] = shape;
    this.data = data;
    this.grid = grid;
    this.cells = this.ny * this.nx;
    let [low, high] = [65535, 0];
    for (const v of data) { if (v < low) low = v; if (v > high) high = v; }
    this.lowest = low / 10;
    this.highest = high / 10;
    // one scale for every map and every hour; a storm's centre may go off its end, and the key says so
    const top = Math.ceil(high / 20) * 2;
    this.top = top;
    this.bottom = Math.max(top - 24, Math.min(top - 10, Math.floor(low / 20) * 2));
    this.means = new Map();
    let far = 0;
    let square = 0;
    for (let t = 0; t < this.steps; t++) { const m = this.mean(t); for (let k = 0; k < this.n; k++) { const o = this.start(k, t); for (let i = 0; i < this.cells; i++) { const d = data[o + i] / 10 - m[i]; far = Math.max(far, Math.abs(d)); square += d * d; } } }
    this.farthest = far;
    this.reach = Math.max(0.5, Math.ceil(Math.sqrt(square / data.length) * 5) / 2); // two and a half times the usual gap
  }
  start(member, t) { return (member * this.steps + t) * this.cells; }
  mean(t) {
    if (!this.means.has(t)) {
      const m = new Float32Array(this.cells);
      for (let k = 0; k < this.n; k++) { const o = this.start(k, t); for (let i = 0; i < this.cells; i++) m[i] += this.data[o + i]; }
      this.means.set(t, m.map((v) => v / this.n / 10));
    }
    return this.means.get(t);
  }
  // the largest gap between any two of the 64 at one place, hPa
  gap(t) {
    let most = 0;
    for (let i = 0; i < this.cells; i++) {
      let [low, high] = [65535, 0];
      for (let k = 0; k < this.n; k++) { const v = this.data[this.start(k, t) + i]; if (v < low) low = v; if (v > high) high = v; }
      most = Math.max(most, high - low);
    }
    return most / 10;
  }
  // A map as colours, `per` pixels to a degree, north at the top. kind: 'value' or 'apart' (from the mean).
  // With a scale of another picture (`scaleOf`), 'apart' is how far from the mean, up or down.
  paint(member, t, kind, per, image, scale = null) {
    const { nx, ny, data } = this;
    const o = this.start(member, t);
    const mean = kind === 'apart' ? this.mean(t) : null;
    const table = scale?.table ?? tables[kind];
    const v = scale ? (i) => ((mean ? Math.abs(data[o + i] / 10 - mean[i]) : data[o + i] / 10) - scale.from) / (scale.to - scale.from) : (i) => (mean ? (mean[i] - data[o + i] / 10) / this.reach / 2 + 0.5 : (this.top - data[o + i] / 10) / (this.top - this.bottom));
    const w = (nx - 1) * per + 1;
    const h = (ny - 1) * per + 1;
    const out = new Uint32Array(image.data.buffer);
    for (let y = 0, p = 0; y < h; y++) {
      const fy = (ny - 1) - y / per;
      const j = Math.min(ny - 2, Math.floor(fy));
      const b = fy - j;
      for (let x = 0; x < w; x++, p++) {
        const fx = x / per;
        const i = Math.min(nx - 2, Math.floor(fx));
        const a = fx - i;
        const k = j * nx + i;
        const z = (v(k) * (1 - a) + v(k + 1) * a) * (1 - b) + (v(k + nx) * (1 - a) + v(k + nx + 1) * a) * b;
        out[p] = table[z <= 0 ? 0 : z >= 1 ? 255 : (z * 255) | 0];
      }
    }
  }
  // the same map drawn smoothly between the points: { data, w, h }, hPa, north row first
  fine(member, t, per) {
    const { nx, ny, data } = this;
    const o = this.start(member, t);
    const w = (nx - 1) * per + 1;
    const h = (ny - 1) * per + 1;
    const out = new Float32Array(w * h);
    const at = (j, i) => data[o + clamp(j, 0, ny - 1) * nx + clamp(i, 0, nx - 1)] / 10;
    for (let y = 0, p = 0; y < h; y++) {
      const fy = (ny - 1) - y / per;
      const j = Math.min(ny - 2, Math.floor(fy));
      for (let x = 0; x < w; x++) {
        const fx = x / per;
        const i = Math.min(nx - 2, Math.floor(fx));
        const row = (k) => cubic(at(j + k, i - 1), at(j + k, i), at(j + k, i + 1), at(j + k, i + 2), fx - i);
        out[p++] = cubic(row(-1), row(0), row(1), row(2), fy - j);
      }
    }
    return { data: out, w, h };
  }
  colour(z) { const v = (this.top - z) / (this.top - this.bottom); return tables.value[v <= 0 ? 0 : v >= 1 ? 255 : (v * 255) | 0]; }
}

// The 64 of one province: its wind and storms, and the pressure of the same run from the same hour on. The page may
// stay open over a 6-hour step or a new run, so a kept reply is used only when both sides name the same two times.
let held = null; // { key, maps }
const keyOf = (m) => `${m.run} ${m.times[0]}`;
async function fetchMaps(grid) {
  const r = await ask('ap-suat', { scenario });
  const shape = r.headers.get('X-Shape').split(',').map(Number);
  const view = new DataView(await r.arrayBuffer()); // little-endian on every machine
  const data = new Uint16Array(view.byteLength / 2);
  for (let i = 0; i < data.length; i++) data[i] = view.getUint16(i * 2, true);
  return { key: `${r.headers.get('X-Run')} ${r.headers.get('X-First-Time')}`, maps: data.length ? new Pressure({ data, shape }, grid) : null };
}
export async function together(province) {
  let m = await members(province);
  if (m.status !== 'ok') return { m };
  if (held?.key !== keyOf(m)) {
    const got = await fetchMaps(m.grid);
    if (got.key !== keyOf(m)) m = await getJson('thanh-vien', { province, scenario }); // the kept wind was the older one
    if (m.status !== 'ok') return { m };
    if (got.key !== keyOf(m) || got.maps?.steps !== m.times.length) throw new Error('wind and pressure are not of the same run and hour');
    held = got;
  }
  return { m, maps: held.maps };
}

// Lines of equal value through a field: [[x, y], ...] in its own pixels, the pieces joined.
export function isolines({ data, w, h }, level) {
  const next = new Map();
  const key = (e) => e[0] * 1e5 + e[1] + e[2] * 0.5; // an edge of the grid: x, y, across or down
  const point = new Map();
  const cross = (x, y, down) => {
    const a = data[y * w + x];
    const b = data[(y + down) * w + x + 1 - down];
    const t = (level - a) / (b - a);
    const k = key([x, y, down]);
    if (!point.has(k)) point.set(k, down ? [x, y + t] : [x + t, y]);
    return k;
  };
  const link = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { if (!next.has(p)) next.set(p, []); next.get(p).push(q); } };
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const o = y * w + x;
      const c = (data[o] > level) | ((data[o + 1] > level) << 1) | ((data[o + w + 1] > level) << 2) | ((data[o + w] > level) << 3);
      if (c === 0 || c === 15) continue;
      const sides = [];
      if ((c & 1) !== ((c >> 1) & 1)) sides.push(cross(x, y, 0));
      if (((c >> 1) & 1) !== ((c >> 2) & 1)) sides.push(cross(x + 1, y, 1));
      if (((c >> 2) & 1) !== ((c >> 3) & 1)) sides.push(cross(x, y + 1, 0));
      if (((c >> 3) & 1) !== (c & 1)) sides.push(cross(x, y, 1));
      link(sides[0], sides[1]);
      if (sides.length === 4) link(sides[2], sides[3]);
    }
  }
  const lines = [];
  const used = new Set();
  const walk = (from) => {
    const line = [from];
    used.add(from);
    for (let at = from; ;) {
      const to = next.get(at).find((k) => !used.has(k));
      if (to === undefined) { if (line.length > 2 && next.get(at).includes(from)) line.push(from); break; }
      used.add(to);
      line.push(to);
      at = to;
    }
    lines.push(line.map((k) => point.get(k)));
  };
  for (const [k, to] of next) if (to.length === 1 && !used.has(k)) walk(k); // lines that leave the map
  for (const k of next.keys()) if (!used.has(k)) walk(k); // rings
  return lines;
}
