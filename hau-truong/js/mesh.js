// How one step of the model goes, as a drawing: two states in, a mesh of triangles, 24 layers that all listen
// to the same 32 random numbers, one state out, and again.
import { s } from './worn.js';
import { dice } from '../../js/sea/geo.js';

const nice = (v) => v.toFixed(1);
function ball(r) { // an icosahedron refined twice (the real one six times), seen from the front
  const g = (1 + Math.sqrt(5)) / 2;
  let v = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]];
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const unit = (p) => { const l = Math.hypot(...p); return p.map((x) => x / l); };
  v = v.map(unit);
  for (let n = 0; n < 2; n++) {
    const mid = new Map();
    const half = (a, b) => { const k = a < b ? `${a} ${b}` : `${b} ${a}`; if (!mid.has(k)) { mid.set(k, v.length); v.push(unit(v[a].map((x, i) => x + v[b][i]))); } return mid.get(k); };
    f = f.flatMap(([a, b, c]) => { const [d, e, g_] = [half(a, b), half(b, c), half(c, a)]; return [[a, d, g_], [b, e, d], [c, g_, e], [d, e, g_]]; });
  }
  const [ca, sa, cb, sb] = [Math.cos(0.5), Math.sin(0.5), Math.cos(0.42), Math.sin(0.42)];
  const p = v.map(([x, y, z]) => { const X = x * ca + z * sa; const Z = z * ca - x * sa; return [X * r, -(y * cb - Z * sb) * r, y * sb + Z * cb]; });
  const seen = new Set();
  const near = [];
  const far = [];
  for (const t of f) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) {
    const k = a < b ? a * 1000 + b : b * 1000 + a;
    if (seen.has(k)) continue;
    seen.add(k);
    (p[a][2] + p[b][2] > 0.02 ? near : far).push(`M${nice(p[a][0])} ${nice(p[a][1])}L${nice(p[b][0])} ${nice(p[b][1])}`);
  }
  return s('g', {}, s('path', { class: 'line faint', d: far.join('') }), s('path', { class: 'line', d: near.join('') }));
}
// A map lying in perspective, with a few lines of equal pressure on it.
function sheet(turn = 0) {
  const P = (u, v) => [u * 124 + v * 34 - 79, v * 62 - 31 - u * 12 + 6];
  const line = (f) => `M${Array.from({ length: 13 }, (_, i) => P(...f(i / 12)).map(nice).join(' ')).join('L')}`;
  const grid = [];
  for (let i = 0; i <= 8; i++) grid.push(line((t) => [i / 8, t]));
  for (let i = 0; i <= 5; i++) grid.push(line((t) => [t, i / 5]));
  const [cx, cy] = [0.36 + turn * 0.13, 0.55 - turn * 0.07];
  const rings = [0.1, 0.2, 0.31].map((r) => `M${Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return P(cx + r * 0.72 * Math.cos(a) * (1 + 0.14 * Math.sin(a * 2 + turn)), cy + r * Math.sin(a) * 1.05).map(nice).join(' '); }).join('L')}`);
  const edge = `M${[P(0, 0), P(1, 0), P(1, 1), P(0, 1)].map((q) => q.map(nice).join(' ')).join('L')}Z`;
  return s('g', {}, s('path', { class: 'plate', d: edge }), s('path', { class: 'line faint', d: grid.join('') }), s('path', { class: 'line strong', d: rings.join('') }));
}
const text = (x, y, ...lines) => lines.map((l, i) => s('text', { x, y: y + i * 19, class: i || lines.soft ? 'soft' : '', 'text-anchor': 'middle' }, l));
const put = (x, y, ...kids) => s('g', { transform: `translate(${x} ${y})` }, kids);
const arrow = (d, head) => s('path', { class: 'flow', d: d + head });
const right = (x, y) => `M${x - 7} ${y - 5}l7 5l-7 5`;

function noise(across) { // 32 numbers from the bell curve, drawn once
  const roll = dice(64);
  const bell = () => Math.sqrt(-2 * Math.log(roll() || 0.5)) * Math.cos(6.2832 * roll());
  return Array.from({ length: 32 }, (_, i) => { const v = Math.max(-2.4, Math.min(2.4, bell())) * 13; const x = (i - 15.5) * across; return `M${nice(x)} 0V${nice(-v)}`; }).join('');
}
export function mechanism(w) {
  const label = 'Hình vẽ một bước tính: hai trạng thái mới nhất đi vào, được chuyển lên một lưới tam giác bọc quanh Trái Đất, qua 24 lớp của mạng, rồi ra trạng thái 6 giờ sau. 32 số ngẫu nhiên chỉnh cả 24 lớp cùng lúc. Trạng thái mới lại được đưa vào đầu, lặp tiếp.';
  if (w >= 860) {
    const X = (v) => (v / 1328) * w;
    const y = 214;
    const layers = Array.from({ length: 24 }, (_, i) => X(660) + i * X(11.4));
    const mid = (layers[0] + layers[23]) / 2;
    return s('svg', { width: w, height: 396, viewBox: `0 0 ${w} 396`, role: 'img', 'aria-label': label },
      put(X(92), y - 44, sheet(0)), put(X(118), y + 26, sheet(1)), text(X(104), y + 88, 'Hai trạng thái mới nhất', '6 giờ trước và lúc này'),
      arrow(`M${X(206)} ${y}H${X(268)}`, right(X(268), y)), text(X(237), y - 14, 'encoder'),
      put(X(400), y, ball(Math.min(104, X(104)))), text(X(400), y + 128, 'Lưới tam giác quanh Trái Đất', 'hình này chia nhỏ 2 lần, thực tế 6 lần'),
      arrow(`M${X(526)} ${y}H${X(630)}`, right(X(630), y)),
      s('path', { class: 'line strong', d: layers.map((x) => `M${nice(x)} ${y - 60}l10 -12v132l-10 12z`).join('') }), text(mid, y + 100, '24 lớp của mạng', 'mỗi điểm của lưới nhìn sang các điểm khác'),
      put(mid, 52, s('path', { class: 'bars', d: noise(X(9)) })),
      s('path', { class: 'line faint', d: layers.map((x) => `M${nice(mid + (x - mid) * 0.5)} 92L${nice(x + 5)} ${y - 70}`).join('') }),
      s('text', { x: mid + X(165), y: 40 }, '32 số ngẫu nhiên'), s('text', { class: 'soft', x: mid + X(165), y: 60 }, 'mỗi lượt chạy, mỗi bước lại rút bộ mới;'), s('text', { class: 'soft', x: mid + X(165), y: 79 }, 'cả 24 lớp cùng được chỉnh theo'),
      arrow(`M${X(946)} ${y}H${X(1046)}`, right(X(1046), y)), text(X(996), y - 14, 'decoder'),
      put(X(1150), y, sheet(2)), text(X(1150), y + 62, 'Khí quyển 6 giờ sau'),
      s('path', { class: 'flow back', d: `M${X(1150)} ${y + 92}V${y + 172}H${X(6)}V${y - 20}H${X(14)}` }), s('path', { class: 'flow', d: right(X(20), y - 20) }), s('text', { class: 'soft', x: X(880), y: y + 162 }, 'đưa lại vào đầu, lặp 60 bước là đủ 15 ngày'));
  }
  if (w >= 690) { // a tablet: across, then down and back
    const X = (v) => (v / 740) * w;
    const y = 206;
    const layers = Array.from({ length: 24 }, (_, i) => X(476) + i * X(10));
    const mid = (layers[0] + layers[23]) / 2 + 5;
    return s('svg', { width: w, height: 476, viewBox: `0 0 ${w} 476`, role: 'img', 'aria-label': label },
      put(X(82), y - 44, sheet(0)), put(X(94), y + 26, sheet(1)), text(X(88), y + 88, 'Hai trạng thái mới nhất', '6 giờ trước và lúc này'),
      arrow(`M${X(180)} ${y}H${X(230)}`, right(X(230), y)), text(X(204), y - 14, 'encoder'),
      put(X(328), y, ball(X(84))), text(X(328), y + X(84) + 24, 'Lưới tam giác quanh Trái Đất', 'hình này chia nhỏ 2 lần, thực tế 6 lần'),
      arrow(`M${X(422)} ${y}H${X(464)}`, right(X(464), y)),
      text(mid, 18, '32 số ngẫu nhiên', 'mỗi lượt chạy, mỗi bước lại rút bộ mới'), put(mid, 82, s('path', { class: 'bars', d: noise(X(7.4)) })),
      s('path', { class: 'line faint', d: layers.map((x) => `M${nice(mid + (x - mid) * 0.7)} 120L${nice(x + 5)} 138`).join('') }),
      s('path', { class: 'line strong', d: layers.map((x) => `M${nice(x)} 154l10 -12v124l-10 12z`).join('') }), text(mid, 300, '24 lớp của mạng', 'cùng được chỉnh theo 32 số ấy'),
      arrow(`M${nice(mid)} 332V366`, `M${nice(mid - 5)} 359l5 7l5 -7`), s('text', { x: mid + 12, y: 354 }, 'decoder'),
      put(mid, 410, sheet(2)), text(mid, 466, 'Khí quyển 6 giờ sau'),
      s('path', { class: 'flow back', d: `M${nice(mid - 92)} 410H${X(88)}V332` }), s('path', { class: 'flow', d: `M${X(88) - 5} 339l5 -7l5 7` }),
      s('text', { class: 'soft', x: X(104), y: 400 }, 'đưa lại vào đầu, lặp 60 bước là đủ 15 ngày'));
  }
  const c = w / 2;
  const layers = Array.from({ length: 24 }, (_, i) => c - 120 + i * 10);
  return s('svg', { width: w, height: 800, viewBox: `0 0 ${w} 800`, role: 'img', 'aria-label': label },
    put(c - 84, 42, sheet(0)), put(c + 84, 42, sheet(1)), text(c, 108, 'Hai trạng thái mới nhất', '6 giờ trước và lúc này'),
    arrow(`M${c} 140V176`, `M${c - 5} 169l5 7l5 -7`), s('text', { x: c + 12, y: 163 }, 'encoder'),
    put(c, 276, ball(88)), text(c, 388, 'Lưới tam giác quanh Trái Đất', 'hình này chia nhỏ 2 lần, thực tế 6 lần'),
    text(c, 442, '32 số ngẫu nhiên', 'mỗi lượt chạy, mỗi bước lại rút bộ mới'), put(c, 500, s('path', { class: 'bars', d: noise(6) })),
    s('path', { class: 'line faint', d: layers.map((x) => `M${nice(c + (x - c) * 0.7)} 536L${x + 5} 556`).join('') }),
    s('path', { class: 'line strong', d: layers.map((x) => `M${x} 568l8 -10v64l-8 10z`).join('') }), text(c, 658, '24 lớp của mạng', 'cùng được chỉnh theo 32 số ấy'),
    put(c, 726, sheet(2)), text(c, 782, 'Khí quyển 6 giờ sau, rồi lặp tiếp'));
}
