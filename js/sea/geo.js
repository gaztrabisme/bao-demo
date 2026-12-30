// Places on the painting. Everything is kept in "map degrees": longitude, and latitude stretched the way a
// Mercator map does, so that a wind direction on the sea is the same direction on the screen.
const RAD = Math.PI / 180;
export const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;
const latOf = (y) => (2 * Math.atan(Math.exp(y * RAD)) - Math.PI / 2) / RAD;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const between = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const cubic = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

export const SWING = 0.3; // radians: how far a long brush stroke swings to either side of the wind it follows

// The same dice every time: the painting must not change between two visits.
export function dice(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- the wind at one step of the forecast, resampled smoothly from the 1 degree data
const PER_DEGREE = 4;
export class Field {
  constructor(wind, step) {
    const { lat0, lon0, dlat, dlon, ny, nx } = wind;
    const north = mercY(lat0 + (ny - 1) * dlat);
    this.west = lon0;
    this.south = mercY(lat0);
    this.width = (nx - 1) * dlon;
    this.height = north - this.south;
    this.nx = Math.round(this.width * PER_DEGREE) + 1;
    this.ny = Math.round(this.height * PER_DEGREE) + 1;
    this.data = new Float32Array(this.nx * this.ny * 2); // u, v in m/s, rows from the south
    const near = (i, n) => clamp(i, 0, n - 1);
    for (let j = 0, o = 0; j < this.ny; j++) {
      const fy = clamp((latOf(this.south + (this.height * j) / (this.ny - 1)) - lat0) / dlat, 0, ny - 1.001);
      const y = Math.floor(fy);
      for (let i = 0; i < this.nx; i++) {
        const fx = clamp((i / (this.nx - 1)) * (nx - 1), 0, nx - 1.001);
        const x = Math.floor(fx);
        for (const f of [wind.u[step], wind.v[step]]) {
          const row = (k) => {
            const b = near(y + k, ny) * nx;
            return cubic(f[b + near(x - 1, nx)], f[b + x], f[b + near(x + 1, nx)], f[b + near(x + 2, nx)], fx - x);
          };
          this.data[o++] = cubic(row(-1), row(0), row(1), row(2), fy - y);
        }
      }
    }
  }

  at(x, y, out) {
    const { nx, ny, data } = this;
    const fx = clamp(((x - this.west) / this.width) * (nx - 1), 0, nx - 1.001);
    const fy = clamp(((y - this.south) / this.height) * (ny - 1), 0, ny - 1.001);
    const i = fx | 0;
    const j = fy | 0;
    const a = fx - i;
    const b = fy - j;
    const p = (j * nx + i) * 2;
    const q = p + nx * 2;
    const k00 = (1 - a) * (1 - b);
    const k10 = a * (1 - b);
    const k01 = (1 - a) * b;
    const k11 = a * b;
    out[0] = data[p] * k00 + data[p + 2] * k10 + data[q] * k01 + data[q + 2] * k11;
    out[1] = data[p + 1] * k00 + data[p + 3] * k10 + data[q + 1] * k01 + data[q + 3] * k11;
    return out;
  }

  // 1 well inside the data, 0 at its edge and beyond
  inside(x, y) {
    const e = Math.min(x - this.west, this.west + this.width - x, y - this.south, this.south + this.height - y);
    return between(-0.2, 1.4, e);
  }
}

// ---- the coast: a small picture of distances to the shore, baked from Natural Earth
// 720 x 653 px, 93-129 E and 0-31 N; value = 0.5 + 0.5 d / (|d| + 0.5), d in degrees, sea positive.
export const COAST = { west: 93, south: 0, width: 36, height: mercY(31) };
// Which land is Vietnam, islands included: the same kind of picture, baked from the Natural Earth countries.
// 320 x 380 px; value = 0.5 + d, d in degrees, inside the country positive. At sea it only names the nearest land.
export const VIETNAM = { west: 102, south: mercY(6), width: 16, height: 19 };
async function grey(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('picture');
  const image = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const rgba = ctx.getImageData(0, 0, c.width, c.height).data;
  return { px: Uint8Array.from({ length: c.width * c.height }, (_, i) => rgba[i * 4]), w: c.width, h: c.height };
}
let coast = null;
export function loadCoast() {
  return (coast ??= Promise.all([grey(new URL('../../img/coast.webp', import.meta.url)), grey(new URL('../../img/vietnam.webp', import.meta.url))])
    .then(([shore, vietnam]) => new Coast(shore, vietnam)).catch((e) => { coast = null; throw e; }));
}
class Coast {
  constructor(shore, vietnam) { Object.assign(this, shore, { vietnam }); }
  // The same coast with open water where these groups of islands lie ([west, south, east, north] of each): the
  // distances round them are measured again, to the shores that stay.
  without(groups) {
    const { px, w, h } = this;
    const out = px.slice();
    const [sx, sy] = [w / COAST.width, h / COAST.height]; // pixels in a degree
    const cut = ([x0, y0, x1, y1], r) => [Math.max(1, Math.floor((x0 - r - COAST.west) * sx)), Math.max(1, Math.floor(h - (y1 + r - COAST.south) * sy)),
      Math.min(w - 1, Math.ceil((x1 + r - COAST.west) * sx)), Math.min(h - 1, Math.ceil(h - (y0 - r - COAST.south) * sy))];
    for (const group of groups) {
      const isles = cut(group, 0);
      const [l, t, r, b] = cut(group, 6);
      const land = (i, j) => px[j * w + i] < 128 && !(i >= isles[0] && i < isles[2] && j >= isles[1] && j < isles[3]);
      const near = new Int32Array(w * h).fill(-1); // for each place the shore nearest to it, handed on from neighbour to neighbour
      const away = (i, j, q) => (q < 0 ? Infinity : ((q % w - i) / sx) ** 2 + ((Math.floor(q / w) - j) / sy) ** 2);
      const take = (i, j, steps) => {
        const p = j * w + i;
        let least = away(i, j, near[p]);
        for (const d of steps) { const a = away(i, j, near[p + d]); if (a < least) { least = a; near[p] = near[p + d]; } }
      };
      for (let j = t; j < b; j++) for (let i = l; i < r; i++) if (land(i, j)) near[j * w + i] = j * w + i;
      for (let j = t; j < b; j++) { for (let i = l; i < r; i++) take(i, j, [-1, -w, -w - 1, 1 - w]); for (let i = r - 1; i >= l; i--) take(i, j, [1]); }
      for (let j = b - 1; j >= t; j--) { for (let i = r - 1; i >= l; i--) take(i, j, [1, w, w + 1, w - 1]); for (let i = l; i < r; i++) take(i, j, [-1]); }
      const [l2, t2, r2, b2] = cut(group, 3); // no island is the nearest shore further out than this
      for (let j = t2; j < b2; j++) {
        for (let i = l2; i < r2; i++) {
          if (land(i, j)) continue;
          const p = j * w + i;
          const d = Math.min(6, Math.sqrt(away(i, j, near[p]))) - 0.05; // a pixel less, so that the shores that stay do not move
          out[p] = Math.max(px[p], Math.round((0.5 + (0.5 * d) / (Math.abs(d) + 0.5)) * 255));
        }
      }
    }
    return new Coast({ px: out, w, h }, this.vietnam);
  }
  home(x, y) { // is this land Vietnam?
    const { px, w, h } = this.vietnam;
    const i = Math.floor(((x - VIETNAM.west) / VIETNAM.width) * w);
    const j = Math.floor((1 - (y - VIETNAM.south) / VIETNAM.height) * h);
    return i >= 0 && j >= 0 && i < w && j < h && px[j * w + i] > 127;
  }
  at(x, y) { // distance to the shore in degrees, positive at sea
    const fx = clamp(((x - COAST.west) / COAST.width) * this.w - 0.5, 0, this.w - 1.001);
    const fy = clamp((1 - (y - COAST.south) / COAST.height) * this.h - 0.5, 0, this.h - 1.001);
    const i = fx | 0;
    const j = fy | 0;
    const a = fx - i;
    const b = fy - j;
    const p = j * this.w + i;
    const v = ((this.px[p] * (1 - a) + this.px[p + 1] * a) * (1 - b)
      + (this.px[p + this.w] * (1 - a) + this.px[p + this.w + 1] * a) * b) / 127.5 - 1;
    return (0.5 * v) / Math.max(1 - Math.abs(v), 0.02);
  }
}
