// The real picture laid flat on the map: its cells are drawn anew on the map's own net (Mercator), so that they lie in
// register with the painted coast under any camera. Round the cut-out the whole disk goes on, where there is one.
import { mercY, clamp } from '../../js/sea/geo.js';
import { Soft } from '../../mot-khung/js/soft.js';
import { blob } from '../../mot-khung/js/scene.js';
import { latOf } from './bend.js';

const FINE = 2; // points of the new net for one cell
const ROUND = { w: 72, e: 150, s: mercY(-8), n: mercY(38), per: 11 }; // what the window can show beside the cut-out

// a canvas made in slices of a few milliseconds, so that a move under way is not held up; `still()` false: no longer wanted
async function slowly(box, nx, ny, bytes, colours, from, still) {
  const c = lay(box, nx, ny, bytes, colours, from, 0, 0);
  const H = c.height;
  const ctx = c.getContext('2d');
  for (let j = 0; j < H;) {
    const t = performance.now();
    while (j < H && performance.now() - t < 5) { const to = Math.min(H, j + 8); ctx.putImageData(lay(box, nx, ny, bytes, colours, from, j, to, true), 0, j); j = to; }
    await new Promise((r) => setTimeout(r, 0));
    if (!still()) return null;
  }
  return c;
}
// bytes on any net -> a canvas on the map's net; `from(lon, lat)` gives column and row in the bytes, or null
function lay({ w, e, s, n, per }, nx, ny, bytes, colours, from, j0 = 0, j1 = Infinity, raw = false) {
  const [W, H] = [Math.round((e - w) * per), Math.round((n - s) * per)];
  const last = Math.min(H, j1);
  const image = last > j0 ? new ImageData(W, last - j0) : null;
  const out = image && new Uint32Array(image.data.buffer);
  const table = new Uint32Array(colours.buffer);
  for (let j = j0, o = 0; j < last; j++) {
    const lat = latOf(n - (j + 0.5) / per);
    for (let i = 0; i < W; i++, o++) {
      const at = from(w + (i + 0.5) / per, lat);
      if (!at) continue;
      const [x, y] = [clamp(at[0], 0, nx - 1.001), clamp(at[1], 0, ny - 1.001)];
      const [a, b] = [x | 0, y | 0];
      const [f, g] = [x - a, y - b];
      const k = b * nx + a;
      const [p, q, r, t] = [bytes[k], bytes[k + 1], bytes[k + nx], bytes[k + nx + 1]];
      out[o] = table[p && q && r && t ? Math.round((p * (1 - f) + q * f) * (1 - g) + (r * (1 - f) + t * f) * g) : p];
    }
  }
  if (raw) return image;
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  if (image) c.getContext('2d').putImageData(image, 0, j0);
  return c;
}

// the same for a net of even degrees, where columns and rows can be worked out once: a few milliseconds
function layEven(box, grid, bytes, colours) {
  const { nx, ny } = grid;
  const [W, H] = [Math.round((box.e - box.w) * box.per), Math.round((box.n - box.s) * box.per)];
  const table = new Uint32Array(colours.buffer);
  const image = new ImageData(W, H);
  const out = new Uint32Array(image.data.buffer);
  const col = new Int32Array(W);
  const part = new Float32Array(W);
  for (let i = 0; i < W; i++) { const x = clamp((box.w + (i + 0.5) / box.per - grid.lon0) / grid.dlon, 0, nx - 1.001); col[i] = x | 0; part[i] = x - col[i]; }
  for (let j = 0, o = 0; j < H; j++) {
    const y = clamp((latOf(box.n - (j + 0.5) / box.per) - grid.lat0) / grid.dlat, 0, ny - 1.001);
    const b = y | 0;
    const g = y - b;
    for (let i = 0; i < W; i++, o++) {
      const k = b * nx + col[i];
      const f = part[i];
      const p = bytes[k]; const q = bytes[k + 1]; const r = bytes[k + nx]; const t = bytes[k + nx + 1];
      out[o] = table[p && q && r && t ? ((p + (q - p) * f) * (1 - g) + (r + (t - r) * f) * g + 0.5) | 0 : p];
    }
  }
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  c.getContext('2d').putImageData(image, 0, 0);
  return c;
}

export class Photo {
  constructor(scene) {
    this.scene = scene;
    this.canvas = Object.assign(document.createElement('canvas'), { className: 'photo' });
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.hidden = true;
    scene.el.insertBefore(this.canvas, scene.over);
    this.on = new Soft(0);
    this.from = [0, 0];
  }
  // the coast in map degrees, once
  shore(rings) {
    const p = new Path2D();
    const trace = (list, skip) => {
      for (const r of list) {
        let pen = false;
        for (let i = 0; i < r.length; i += 2) {
          const [x, y] = [r[i], r[i + 1]];
          const far = x < ROUND.w - 4 || x > ROUND.e + 4 || y < -14 || y > 44 || skip?.(x, y);
          const jump = i && Math.max(Math.abs(x - r[i - 2]), Math.abs(y - r[i - 1])) > 1.2;
          if (far) { pen = false; continue; }
          if (pen && !jump) p.lineTo(x, mercY(y)); else p.moveTo(x, mercY(y));
          pen = true;
        }
      }
    };
    const [w, s, e, n] = rings.nearBox;
    trace(rings.near);
    trace(rings, (x, y) => x > w && x < e && y > s && y < n);
    this.coast = p;
    this.dirty = true;
  }
  set({ grid, shot, cold, colours }) { // the cut-out round Vietnam
    const at = { w: grid.lon0 - grid.dlon / 2, e: grid.east + grid.dlon / 2, s: mercY(grid.south + grid.dlat / 2), n: mercY(grid.lat0 - grid.dlat / 2), per: FINE / grid.dlon };
    this.cut = { at, canvas: layEven(at, grid, shot.bytes, colours) };
    this.shot = shot;
    this.grid = grid;
    this.cold = cold; // a line in cells: bent into map degrees when it is drawn
    this.edge = null;
    if (cold) { this.edge = this.#bent(shot.bytes, grid, shot.level); }
    this.dirty = true;
  }
  #bent(bytes, grid, level) { // the line round the coldest tops, in map degrees
    if (!level) return null;
    const p = new Path2D();
    const { nx, ny } = grid;
    const X = (c) => grid.lon0 + c * grid.dlon;
    const Y = Array.from({ length: ny + 1 }, (_, r) => mercY(grid.lat0 + r * grid.dlat));
    const y = (r) => { const k = r | 0; return Y[k] + (Y[Math.min(ny, k + 1)] - Y[k]) * (r - k); };
    for (let r = 0; r < ny - 1; r++) for (let c = 0; c < nx - 1; c++) {
      const i = r * nx + c;
      const [a, b, d, e] = [bytes[i], bytes[i + 1], bytes[i + nx + 1], bytes[i + nx]];
      const k = (a < level) | ((b < level) << 1) | ((d < level) << 2) | ((e < level) << 3);
      if (k === 0 || k === 15 || !a || !b || !d || !e) continue;
      const cut = (u, v) => (level - u) / (v - u);
      const side = [];
      if ((a < level) !== (b < level)) side.push([X(c + cut(a, b)), y(r)]);
      if ((b < level) !== (d < level)) side.push([X(c + 1), y(r + cut(b, d))]);
      if ((e < level) !== (d < level)) side.push([X(c + cut(e, d)), y(r + 1)]);
      if ((a < level) !== (e < level)) side.push([X(c), y(r + cut(a, e))]);
      for (let q = 0; q + 1 < side.length; q += 2) { p.moveTo(...side[q]); p.lineTo(...side[q + 1]); }
    }
    return p;
  }
  // the rest of the disk, for the picture of one moment and one channel
  around(id, disk, bytes, colours) {
    if (this.laying === id) return;
    this.laying = id;
    slowly(ROUND, disk.size, disk.size, bytes, colours, (lon, lat) => disk.at(lat, lon), () => this.laying === id && !this.gone).then((canvas) => { if (canvas) { this.wide = { id, canvas }; this.dirty = true; } if (this.laying === id) this.laying = null; });
  }
  show(on, { from, now = false, ms = 900 } = {}) { if (from) this.from = from; this.on.set(on ? 1 : 0, { now, ms }); this.dirty = true; }

  draw(cam) {
    const { canvas, scene } = this;
    const on = this.on.v;
    const show = on > 0.002 && Boolean(this.cut || this.wide);
    if (canvas.hidden === show) { canvas.hidden = !show; this.dirty = true; }
    if (!show) return;
    const key = `${cam.x} ${cam.y} ${cam.s} ${on} ${scene.w} ${scene.h}`;
    if (!this.dirty && key === this.was) return;
    this.was = key;
    this.dirty = false;
    const { w, h, dpr } = scene;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) Object.assign(canvas, { width: Math.round(w * dpr), height: Math.round(h * dpr) });
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#120a07';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    const X = (x) => (x - cam.x) * cam.s + w / 2;
    const Y = (y) => h / 2 - (y - cam.y) * cam.s;
    const put = (c, b) => ctx.drawImage(c, X(b.w), Y(b.n), (b.e - b.w) * cam.s, (b.n - b.s) * cam.s);
    if (this.wide && (!this.shot || this.wide.id === `${this.shot.id} ${this.shot.channel}`)) put(this.wide.canvas, ROUND);
    if (this.cut) put(this.cut.canvas, this.cut.at);
    ctx.save();
    ctx.setTransform(cam.s * dpr, 0, 0, -cam.s * dpr, X(0) * dpr, Y(0) * dpr);
    ctx.lineJoin = 'round';
    const stroke = (p, colour, wide) => { ctx.strokeStyle = colour; ctx.lineWidth = wide / cam.s; ctx.stroke(p); };
    if (this.edge) stroke(this.edge, 'rgb(74 28 14)', 1.3);
    if (this.coast) { stroke(this.coast, 'rgb(18 8 4 / .62)', 2.6); stroke(this.coast, 'rgb(244 234 213 / .92)', 0.95); }
    ctx.restore();
    if (on < 0.998) { // the painting is sanded away from the point that was touched
      const R = on * (Math.hypot(w, h) + 80) * 1.25;
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(blob(), this.from[0] - R, this.from[1] - R, R * 2, R * 2);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  destroy() { this.gone = true; this.on.drop(); this.canvas.remove(); this.cut = this.wide = null; }
}
