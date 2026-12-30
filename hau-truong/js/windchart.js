// The wind here in all 64, against time: one line each, the chosen one picked out. And how far apart they are.
import { h } from './data.js';
import { fmt } from './fmt.js';
import { s, tag } from './worn.js';
import { drawn } from './drawn.js';

const at = (row, X, Y) => `M${row.map((v, k) => `${X(k).toFixed(1)} ${Y(v).toFixed(1)}`).join('L')}`;
export function windChart(m, { step, member, move, name }) {
  const chart = h('div', { class: 'wind-chart', test: 'wind-chart' });
  const wide = h('div', { class: 'spread' });
  const last = m.times.length - 1;
  const top = Math.max(12, Math.ceil(Math.max(...m.wind.flat()) + 0.6));
  let parts = null;
  let small = null;
  const L = 34;
  const midnights = m.times.map((t, k) => [k, fmt.parts(t)]).filter(([, p]) => p.hour === 1); // the first step of each day in Vietnam

  const days = (w, X, y, tall) => midnights.map(([k, p], i) => {
    const x = X(k - 1 / 6);
    const end = i + 1 < midnights.length ? X(midnights[i + 1][0] - 1 / 6) : w;
    return s('g', {}, s('path', { class: 'day-line', d: `M${x} ${y - tall}V${y + 6}` }),
      end - x > 44 && s('text', { class: 'soft', x: x + 5, y: y + 19 }, end - x > 118 ? `${p.week} ${p.d}/${p.m}` : `${p.d}/${p.m}`));
  });
  drawn(chart, (w) => {
    const high = w < 500 ? 266 : 344;
    const roof = 32; // the value at the chosen hour stands above it, clear of the lines
    const y0 = high - 26;
    const X = (k) => L + (k / last) * (w - L - 8);
    const Y = (v) => y0 - (v / top) * (y0 - roof);
    const every = top > 24 ? 10 : 5;
    const marks = [];
    for (let v = 0; v < top; v += every) marks.push(s('path', { class: 'grid', d: `M${L} ${Y(v)}H${w}` }), s('text', { class: 'soft', x: L - 7, y: Y(v) + 5, 'text-anchor': 'end' }, String(v)));
    const { p10, p50, p90 } = m.stats;
    const level = (v, words) => v < top && [s('path', { class: 'level', d: `M${L} ${Y(v)}H${w}` }), tag(L + 8, Y(v) - 8, words, { anchor: 'start' })];
    parts = {
      X, Y, y0,
      hover: s('path', { class: 'hover' }), line: s('path', { class: 'chosen' }), dots: s('g', { class: 'chosen-dots' }),
      cursor: s('path', { class: 'cursor' }), now: s('circle', { class: 'now', r: 6 }), said: s('text', { class: 'when' }),
    };
    const svg = s('svg', { width: w, height: high, viewBox: `0 0 ${w} ${high}`, role: 'img', 'aria-label': `Gió ở ${name} trong ${m.members} lượt chạy, ${m.times.length} mốc giờ, mỗi lượt một đường. Bảng số ở dưới.` },
      marks, days(w, X, y0, y0 - roof),
      s('path', { class: 'band', d: `${at(p90, X, Y)}L${p10.map((v, k) => `${X(k).toFixed(1)} ${Y(v).toFixed(1)}`).reverse().join('L')}Z` }),
      s('path', { class: 'many', d: m.wind.map((row) => at(row, X, Y)).join('') }), s('path', { class: 'median', d: at(p50, X, Y) }),
      level(m.levels.six, 'cấp 6'), level(m.levels.eight, 'cấp 8'),
      parts.cursor, parts.hover, parts.line, parts.dots, parts.now, parts.said, s('text', { class: 'soft', x: 0, y: 11 }, 'm/s'));
    const go = (e) => move(Math.max(0, Math.min(last, Math.round(((e.clientX - svg.getBoundingClientRect().left - L) / (w - L - 8)) * last))));
    svg.addEventListener('pointerdown', (e) => { go(e); if (e.pointerType === 'mouse') svg.setPointerCapture(e.pointerId); });
    svg.addEventListener('pointermove', (e) => { if (e.buttons) go(e); });
    choose(member());
    turn(step());
    return svg;
  });
  drawn(wide, (w) => {
    const X = (k) => L + (k / last) * (w - L - 8);
    const y0 = 64;
    const most = Math.max(1, ...m.stats.sd);
    const Y = (v) => y0 - (v / most) * 44;
    const { sd } = m.stats;
    small = { X, Y, dot: s('circle', { class: 'now', r: 5 }), said: s('text', { class: 'when' }), under: s('rect', { class: 'under-said' }) };
    const svg = s('svg', { width: w, height: 88, viewBox: `0 0 ${w} 88`, role: 'img', 'aria-label': `Độ phân tán giữa ${m.members} lượt chạy: ${fmt.number(sd[0], 1)} m/s lúc đầu, ${fmt.number(sd[last], 1)} m/s ở mốc cuối.` },
      s('path', { class: 'spread-area', d: `${at(sd, X, Y)}L${X(last)} ${y0}L${X(0)} ${y0}Z` }), s('path', { class: 'spread-line', d: at(sd, X, Y) }),
      days(w, X, y0, 50), s('path', { class: 'grid', d: `M${L} ${y0}H${w}` }), small.dot, small.under, small.said);
    turn(step());
    return svg;
  });
  function choose(k) {
    if (!parts) return;
    const row = m.wind[k];
    parts.line.setAttribute('d', at(row, parts.X, parts.Y));
    parts.dots.replaceChildren(...row.map((v, i) => s('circle', { cx: parts.X(i), cy: parts.Y(v), r: 3 })));
    turn(step());
  }
  function hover(k) { parts?.hover.setAttribute('d', k === null ? '' : at(m.wind[k], parts.X, parts.Y)); }
  const beside = ({ said: text, under }, x, y, w, words) => { const left = x > w - 90; text.textContent = words; const wide = words.length * 9 + 8; under.setAttribute('x', left ? x - 8 - wide : x + 8); under.setAttribute('y', y - 16); under.setAttribute('width', wide); under.setAttribute('height', 21); for (const [n, v] of Object.entries({ x: x + (left ? -12 : 12), y, 'text-anchor': left ? 'end' : 'start' })) text.setAttribute(n, v); };
  function turn(t) {
    if (parts) {
      const v = m.wind[member()][t];
      const [x, y] = [parts.X(t), parts.Y(v)];
      parts.cursor.setAttribute('d', `M${x} 24V${parts.y0}`);
      parts.now.setAttribute('cx', x); parts.now.setAttribute('cy', y);
      parts.said.textContent = fmt.unit(v, 1, 'm/s');
      parts.said.setAttribute('x', Math.max(78, Math.min(chart.drawnFor - 34, x))); parts.said.setAttribute('y', 17); parts.said.setAttribute('text-anchor', 'middle');
    }
    if (small) {
      const v = m.stats.sd[t];
      small.dot.setAttribute('cx', small.X(t)); small.dot.setAttribute('cy', small.Y(v));
      beside(small, small.X(t), Math.max(18, small.Y(v) - 7), wide.drawnFor, fmt.number(v, 1));
    }
  }
  return { chart, wide, choose, hover, turn };
}
