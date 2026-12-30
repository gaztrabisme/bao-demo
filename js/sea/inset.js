// Hoàng Sa and Trường Sa belong on every map of the country. Where the picture does not reach them, or the leaves
// hang over them, they are painted in a small framed corner of their own, as on printed maps: the same lacquer and
// the same gold, no wind and no storm in it. What is in the frame is not on the painting as well: no island twice.
import { dice, mercY } from './geo.js';
import { paintBoard } from './ground.js';
import { h } from '../dom.js';

// where the name goes, the islands as they are in the picture of the coast, and the sea they lie in: [west, south, east, north]
export const ISLES = [
  { name: 'Hoàng Sa', at: [16.55, 112.0], sea: [110.9, 15.4, 113.2, 17.3], islands: [[16.98, 112.26], [16.84, 112.35], [16.68, 112.72], [16.54, 111.6], [16.46, 111.75], [15.79, 111.2]] },
  { name: 'Trường Sa', at: [9.3, 113.9], sea: [111.2, 7.2, 116.3, 12.0], islands: [[11.44, 114.32], [11.07, 114.28], [10.93, 114.0], [10.38, 114.48], [10.19, 114.35], [9.9, 114.34], [8.96, 113.7], [8.86, 112.2], [8.66, 111.92], [7.9, 112.92]] },
].map((i) => ({ ...i, x: i.at[1], y: mercY(i.at[0]), sea: i.sea.map((v, k) => (k % 2 ? mercY(v) : v)), islands: i.islands.map(([lat, lon]) => [lon, mercY(lat)]) }));

const GOLD = ['#f3c65c', '#e6b14a', '#ffdf92'];

// `cell` is [width, height] of the room for one archipelago, `foot` the height kept for its name
export function paintInset(isles, { coast, kind, dpr, cell: [w, hi], foot }) {
  const W = isles.length * w;
  const canvas = h('canvas', { width: Math.round(W * dpr), height: Math.round(hi * dpr), 'aria-hidden': 'true' });
  const ctx = canvas.getContext('2d');
  const grey = kind === 'lines';
  isles.forEach((isle, k) => {
    const [xs, ys] = [0, 1].map((i) => isle.islands.map((p) => p[i]));
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const s = Math.min((w - 34) / (x1 - x0), (hi - foot - 22) / (y1 - y0));
    const cam = { s, x: (x0 + x1) / 2, y: (y0 + y1) / 2 - (foot - 4) / 2 / s };
    // the water is a piece of the open sea, so that only the flecks of gold are islands
    const ground = paintBoard(coast, { w, h: hi, dpr, cam: { s: 46, x: 113.4 + k, y: mercY(13.6) }, kind: grey ? 'lines' : 'calm', home: null, light: [0.7, 0.8], storm: null, field: null });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(ground, Math.round(k * w * dpr), 0);
    ctx.setTransform(dpr, 0, 0, dpr, k * w * dpr, 0);
    const r = dice(7 + k);
    isle.islands.forEach(([x, y], i) => fleck(ctx, (x - cam.x) * s + w / 2, hi / 2 - (y - cam.y) * s, (w < 100 ? 1.9 : 2.3) + 0.8 * r(), r, grey ? '#e6dac0' : GOLD[i % 3]));
  });
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  frame(ctx, W, hi, isles.length > 1 ? w : 0, grey);
  return canvas;
}

// the same islands on the painting itself: the picture of the coast knows them only as rings
export function drawIsles(ctx, px, s, grey, framed = []) {
  for (const [k, isle] of ISLES.entries()) {
    if (framed.includes(isle)) continue;
    const r = dice(7 + k);
    isle.islands.forEach((p, i) => fleck(ctx, ...px(...p), Math.min(3, 1.5 + s * 0.025) + 0.7 * r(), r, grey ? '#e6dac0' : GOLD[i % 3]));
  }
}

function fleck(ctx, x, y, size, r, colour) { // a crumb of gold leaf in its dark seat
  const turn = r() * 6.28;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = turn + (i + 0.4 * r()) * 1.0472;
    const d = size * (0.82 + 0.3 * r());
    ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgb(14 6 3 / .85)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = colour;
  ctx.fill();
}

function frame(ctx, w, h_, middle, grey) { // two lines of gold drawn by hand along a ruler: never quite even
  const r = dice(1802);
  const line = (x0, y0, x1, y1, width, light) => {
    const steps = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 14));
    for (let i = 0; i < steps; i++) {
      const at = (t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
      ctx.beginPath();
      ctx.moveTo(...at(i / steps));
      ctx.lineTo(...at((i + 1.06) / steps));
      ctx.lineWidth = width * (0.85 + 0.3 * r());
      ctx.strokeStyle = grey ? tone([176, 166, 148], light, r()) : tone([222, 170, 78], light, r());
      ctx.stroke();
    }
  };
  const tone = (rgb, light, x) => `rgb(${rgb.map((v) => Math.round(v * light * (0.88 + 0.2 * x))).join(' ')})`; // opaque, so that the joins do not show
  const box = (d, width, light) => { line(d, d, w - d, d, width, light); line(w - d, d, w - d, h_ - d, width, light); line(w - d, h_ - d, d, h_ - d, width, light); line(d, h_ - d, d, d, width, light); };
  ctx.lineCap = 'butt';
  const w_ = grey ? 0.8 : 1;
  ctx.strokeStyle = 'rgb(12 5 3 / .9)';
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, w - 5, h_ - 5);
  box(1, 1.6 * w_, 1);
  box(4.5, 0.8, 0.55);
  if (middle) line(middle, 4.5, middle, h_ - 4.5, 0.9, 0.7);
}
