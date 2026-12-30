// The cut-out round Vietnam on a canvas: the real cells in our colours, the shore, and a line round the coldest tops.
import { COLD_TOP, isLight, shown, table } from './image-palette.js';
import { CLEAN } from './image-words.js';

export class Grid {
  constructor(g) { Object.assign(this, g); this.dlat = -Math.abs(g.dlat); }
  get east() { return this.lon0 + this.dlon * (this.nx - 1); }
  get south() { return this.lat0 + this.dlat * (this.ny - 1); }
  cell(lat, lon) { // nearest cell, or null outside
    const c = Math.round((lon - this.lon0) / this.dlon);
    const r = Math.round((lat - this.lat0) / this.dlat);
    return c >= 0 && r >= 0 && c < this.nx && r < this.ny ? [c, r] : null;
  }
  place(c, r) { return [this.lat0 + r * this.dlat, this.lon0 + c * this.dlon]; }
  // share of the width and height at which a place lies: cells are squares round their own middle
  part(lat, lon) { return [((lon - this.lon0) / this.dlon + 0.5) / this.nx, ((lat - this.lat0) / this.dlat + 0.5) / this.ny]; }
  from(x, y) { return [this.lat0 + (y * this.ny - 0.5) * this.dlat, this.lon0 + (x * this.nx - 0.5) * this.dlon]; }
}

// The picture itself, one dot for one cell.
export function paintCells(bytes, grid, colours) {
  const c = Object.assign(document.createElement('canvas'), { width: grid.nx, height: grid.ny });
  const ctx = c.getContext('2d');
  const px = ctx.createImageData(grid.nx, grid.ny);
  const all = new Uint32Array(colours.buffer);
  const out = new Uint32Array(px.data.buffer);
  for (let i = 0; i < bytes.length; i++) out[i] = all[bytes[i]];
  ctx.putImageData(px, 0, 0);
  return c;
}

// The line at which the picture passes a temperature, cell by cell (marching squares), as one path in cells.
export function contour(bytes, { nx, ny }, level) {
  const p = new Path2D();
  let any = false;
  for (let r = 0; r < ny - 1; r++) {
    for (let c = 0; c < nx - 1; c++) {
      const i = r * nx + c;
      const [a, b, d, e] = [bytes[i], bytes[i + 1], bytes[i + nx + 1], bytes[i + nx]];
      const k = (a < level) | ((b < level) << 1) | ((d < level) << 2) | ((e < level) << 3);
      if (k === 0 || k === 15 || !a || !b || !d || !e) continue;
      const cut = (u, v) => (level - u) / (v - u);
      const T = () => [c + cut(a, b), r];
      const R = () => [c + 1, r + cut(b, d)];
      const B = () => [c + cut(e, d), r + 1];
      const L = () => [c, r + cut(a, e)];
      const pairs = { 1: [L, T], 14: [L, T], 2: [T, R], 13: [T, R], 4: [R, B], 11: [R, B], 8: [B, L], 7: [B, L], 3: [L, R], 12: [L, R], 6: [T, B], 9: [T, B], 5: [L, T, R, B], 10: [T, R, B, L] }[k];
      for (let q = 0; q < pairs.length; q += 2) { p.moveTo(...pairs[q]()); p.lineTo(...pairs[q + 1]()); any = true; }
    }
  }
  return any ? p : null;
}

export function coastPath(rings, grid) {
  const p = new Path2D();
  for (const r of rings) {
    let pen = false;
    for (let i = 0; i < r.length; i += 2) {
      const [lon, lat] = [r[i], r[i + 1]];
      const inside = lon > grid.lon0 - 2 && lon < grid.east + 2 && lat < grid.lat0 + 2 && lat > grid.south - 2;
      const cutHere = i && Math.max(Math.abs(lon - r[i - 2]), Math.abs(lat - r[i - 1])) > 1.2; // where the finer coast was cut out there is no shore
      const [x, y] = [(lon - grid.lon0) / grid.dlon, (lat - grid.lat0) / grid.dlat];
      if (!inside) { pen = false; continue; }
      if (pen && !cutHere) p.lineTo(x, y); else p.moveTo(x, y);
      pen = true;
    }
  }
  return p;
}

// Draw everything that stays still while the reader points about.
export function drawPicture(canvas, cells, grid, { shore, cold, dpr }) {
  const ctx = canvas.getContext('2d');
  const [w, h] = [canvas.width, canvas.height];
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cells, 0, 0, w, h);
  const k = w / grid.nx;
  ctx.save();
  ctx.setTransform(k, 0, 0, h / grid.ny, k / 2, h / grid.ny / 2);
  ctx.lineJoin = 'round';
  const stroke = (path, colour, wide) => { ctx.strokeStyle = colour; ctx.lineWidth = (wide * dpr) / k; ctx.stroke(path); };
  if (cold) stroke(cold, 'rgb(74 28 14)', 1.3);
  if (shore) { stroke(shore, 'rgb(18 8 4 / .62)', 2.6); stroke(shore, 'rgb(244 234 213 / .92)', 0.95); }
  ctx.restore();
}

// Byte at which the coldest tops begin; only the window channels show them as cloud tops.
export const coldByte = (channel, scale) => (CLEAN.includes(channel) ? (COLD_TOP + 273.15 - scale.K.zero) / scale.K.step + 1 : null);
export { isLight, shown, table };
