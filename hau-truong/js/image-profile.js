// The cut along a line: how warm or cold the picture is from A to B. Up is cold, because cold usually means high.
import { s } from './stage-flat.js';
import { h } from './data.js';
import { lacquer, RANGES, COLD_TOP } from './image-palette.js';

const RAD = Math.PI / 180;
export function kmBetween([a, b], [c, d]) {
  const q = Math.sin(((c - a) * RAD) / 2) ** 2 + Math.cos(a * RAD) * Math.cos(c * RAD) * Math.sin(((d - b) * RAD) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(q));
}

export function profile(fmt, onPoint) {
  const svg = s('svg', { class: 'cut', role: 'img' });
  const el = h('div', { class: 'cut-box' }, svg);
  let last = null;
  const inside = (e) => {
    if (!last) return;
    const r = svg.getBoundingClientRect();
    const t = (e.clientX - r.left - last.left) / (last.W - last.left - last.right);
    onPoint(t < 0 || t > 1 ? null : t);
  };
  svg.addEventListener('pointermove', inside);
  svg.addEventListener('pointerdown', inside);
  svg.addEventListener('pointerleave', () => onPoint(null));

  function draw({ values, km, channel, unit, from, to }) { // values: numbers as shown, or null
    const W = Math.max(280, el.clientWidth);
    const H = W < 600 ? 190 : 216;
    const [left, right, top, foot] = [W < 600 ? 46 : 58, 10, 16, 30];
    const light = unit !== 'K';
    const [warm, cold] = RANGES[channel];
    const known = values.filter((v) => v !== null);
    const [lo, hi] = light ? [0, Math.max(20, ...known)] : [Math.max(warm, ...known), Math.min(-20, ...known) - 4];
    const x = (t) => left + t * (W - left - right);
    const y = (v) => H - foot - ((v - lo) / (hi - lo)) * (H - foot - top);
    const out = [];
    const step = 20;
    for (let v = Math.ceil(Math.min(lo, hi) / step) * step; v <= Math.max(lo, hi); v += step) {
      out.push(s('path', { d: `M${left} ${y(v).toFixed(1)}H${W - right}`, class: v === COLD_TOP && !light ? 'rule cold' : 'rule' }), s('text', { x: left - 8, y: y(v) + 5, 'text-anchor': 'end' }, light ? `${v}%` : `${fmt.number(v)}°`));
    }
    const n = values.length;
    let d = '';
    let pen = false;
    values.forEach((v, i) => {
      if (v === null) { pen = false; return; }
      const [r, g, b] = lacquer((v - warm) / (cold - warm));
      out.push(s('path', { d: `M${x(i / (n - 1)).toFixed(1)} ${H - foot}V${y(v).toFixed(1)}`, stroke: `rgb(${r},${g},${b})`, 'stroke-width': Math.max(1, ((W - left - right) / n) * 0.62).toFixed(2), class: 'cut-bar' }));
      d += `${pen ? 'L' : 'M'}${x(i / (n - 1)).toFixed(1)} ${y(v).toFixed(1)}`;
      pen = true;
    });
    out.push(s('path', { d, class: 'edge' }));
    const every = km > 1600 ? 500 : km > 600 ? 200 : km > 200 ? 100 : 20;
    for (let k = every; x(k / km) < W - right - (W < 600 ? 40 : 105); k += every) out.push(s('path', { d: `M${x(k / km)} ${H - foot}v5`, class: 'rule' }), s('text', { x: x(k / km), y: H - 8, 'text-anchor': 'middle' }, fmt.number(k)));
    out.push(s('text', { x: left, y: H - 8, class: 'end' }, 'A'), s('text', { x: W - right, y: H - 8, 'text-anchor': 'end', class: 'end' }, W < 600 ? 'B' : `B, ${fmt.number(km)} km`));
    const mark = s('path', { d: '', class: 'here' });
    out.push(mark);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.style.height = `${H}px`;
    svg.replaceChildren(...out);
    svg.setAttribute('aria-label', known.length ? `Từ ${from} tới ${to}, ${fmt.number(km)} km: ${light ? `từ ${fmt.number(Math.min(...known))} tới ${fmt.number(Math.max(...known))} phần trăm` : `ấm nhất ${fmt.celsius(Math.max(...known))}, lạnh nhất ${fmt.celsius(Math.min(...known))}`}.` : 'Đường cắt không có số liệu.');
    last = { W, H, left, right, top, foot, x, mark };
  }
  return { el, draw, point(t) { last?.mark.setAttribute('d', t === null ? '' : `M${last.x(t).toFixed(1)} ${last.top}V${last.H - last.foot}`); } };
}
