// The same things without a 3D scene: a drawing of the satellite from the same solids, and the disk laid flat.
import { h } from './data.js';
import { cross, dot, unit, sun } from './stage-geo.js';
import { around, build } from './stage-model.js';

const NS = 'http://www.w3.org/2000/svg';
export const s = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  el.append(...kids.flat());
  return el;
};

// The disk as the satellite saw it, one dot for one byte.
export function flatDisk(bytes, size, table) {
  const c = h('canvas', { width: size, height: size, role: 'img', 'aria-label': 'Ảnh thật: cả đĩa Trái Đất do GK-2A chụp, mây lạnh sáng, biển ấm tối.' });
  const ctx = c.getContext('2d');
  const px = ctx.createImageData(size, size);
  const colours = new Uint32Array(table.buffer);
  new Uint32Array(px.data.buffer).set(Uint32Array.from(bytes, (v) => colours[v]));
  ctx.putImageData(px, 0, 0);
  return c;
}

// The satellite with its camera towards us, lit by the sun of that moment.
export function drawnSatellite(date, axes, names) {
  const day = sun(date).dir;
  const light = [axes.x, axes.y, axes.z].map((a) => dot(a, day));
  const model = build(Math.atan2(-light[0], -light[2]));
  const to = around(149, 20);
  const x = unit(cross([0, -1, 0], to));
  const y = cross(to, x);
  const [c, d] = [Math.cos(0.55), Math.sin(0.55)]; // laid on its side: the wing goes to the lower left
  const flat = (p) => { const [a, b] = [dot(p, x), dot(p, y)]; return [(a * c + b * d) * 50, (a * d - b * c) * 50]; };
  const box = [9e9, 9e9, -9e9, -9e9];
  const line = (pts) => pts.map((p) => { const q = flat(p); box[0] = Math.min(box[0], q[0]); box[1] = Math.min(box[1], q[1]); box[2] = Math.max(box[2], q[0]); box[3] = Math.max(box[3], q[1]); return q.map((v) => v.toFixed(1)).join(' '); }).join(' L');
  const out = [];
  for (const solid of [...model.solids].sort((a, b) => dot(a.middle, to) - dot(b.middle, to))) {
    const depth = (f) => f.pts.reduce((a, p) => a + dot(p, to), 0) / f.pts.length; // an open shell shows its floor before its rim
    for (const f of [...solid.faces].sort((a, b) => depth(a) - depth(b))) {
      if (dot(f.n, to) <= 0) continue;
      const tone = 0.24 + 0.68 * Math.max(0, dot(f.n, light)) ** 0.8;
      const fill = solid.tint.map((v, i) => Math.round([19, 8, 5][i] + (v - [19, 8, 5][i]) * tone));
      out.push(s('path', { d: `M${line(f.pts)}Z`, fill: `rgb(${fill})`, class: 'face' }));
    }
    for (const m of solid.marks) if (dot(m.n, to) > 0) out.push(s('path', { d: `M${line([m.a, m.b])}`, class: 'cell' }));
  }
  const at = {};
  for (const [key, name] of names) {
    const p = flat(model.anchors[key].at);
    at[key] = p;
    out.push(s('circle', { cx: p[0], cy: p[1], r: 5, class: 'pin' }), s('text', { x: p[0] + ({ wing: 60, boom: -14 }[key] ?? 14), y: p[1] + (key === 'wing' ? 6 : -10), 'text-anchor': key === 'boom' ? 'end' : 'start', class: 'pin-name' }, name));
  }
  return s('svg', { viewBox: `${box[0] - 110} ${box[1] - 50} ${box[2] - box[0] + 230} ${box[3] - box[1] + 80}`, class: 'drawn', role: 'img', 'aria-label': 'Hình minh họa: vệ tinh GK-2A, thân hộp, một cánh pin hai tấm.' }, out);
}
