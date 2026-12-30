// The one hand on the calendar: school-violet ink. It circles the day and the place, crosses out
// an old date and counts tries, ten at a time, the way votes are counted in every Vietnamese class:
// four sides of a square, then the diagonal.
const NS = 'http://www.w3.org/2000/svg';

export function svg(viewBox, cls) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', viewBox);
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  s.setAttribute('class', cls);
  return s;
}
export function path(d, cls) {
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d);
  p.setAttribute('class', cls);
  p.setAttribute('pathLength', '1');
  return p;
}

const RING = [
  'M35 14C44 13 70 8 87 7C105 6 122 5 138 9C154 13 173 20 182 29C191 38 191 51 193 63C195 74 198 87 192 98C187 109 176 122 162 129C148 135 126 134 109 135C91 135 73 136 57 132C41 128 23 119 14 110C5 100 6 87 5 75C3 63 0 50 6 39C12 28 25 15 40 9C55 3 86 5 95 4',
  'M153 7C145 7 121 3 105 2C89 2 72 1 57 4C42 7 23 14 14 23C5 32 3 45 1 56C-1 67 -0 78 3 88C7 99 11 111 21 119C32 127 50 132 65 135C80 138 96 138 111 137C127 136 146 136 160 131C173 126 186 115 192 105C199 96 197 83 197 72C197 62 197 51 192 41C186 31 169 18 164 14',
];
// The line keeps clear of the figures: it goes round the day, it must never look like striking it out.
// firm: two passes of the pen. Otherwise one broken line: not sure yet.
export function ring(kind) {
  const s = svg('0 0 200 140', `ring ring-${kind}`);
  s.setAttribute('preserveAspectRatio', 'none');
  s.append(path(RING[0], 'stroke'));
  if (kind === 'firm') s.append(path(RING[1], 'stroke second'));
  return s;
}
export function cross() {
  const s = svg('0 0 200 140', 'ring cross');
  s.setAttribute('preserveAspectRatio', 'none');
  s.append(path('M14 122C58 92 128 42 190 12', 'stroke'), path('M20 16C72 44 134 88 184 128', 'stroke second'));
  return s;
}

const SIDES = [
  ['M4.5 3C4 10 5 19 4.2 26', 'M5 2.4C4.6 11 4.2 18 5 26.4'],
  ['M3 25.4C11 26 19 25 27 25.6', 'M2.6 26C10 25 20 26.4 26.6 25.2'],
  ['M25.6 27C26 19 25 10 25.8 2.6', 'M26 26.6C25.2 18 26.2 11 25.4 3'],
  ['M27 4C19 3.6 11 4.6 2.6 3.8', 'M27.4 3.6C18 4.6 12 3.4 3 4.4'],
  ['M3.4 27C11 19 19 11 27.4 2.4', 'M4 26.4C12 20 18 10 26.6 3.2'],
];
// total strokes, the first `inked` of them drawn in ink, the rest only waiting.
export function tally(total, inked, cls = '') {
  const box = document.createElement('span');
  box.className = `tally ${cls}`;
  box.setAttribute('aria-hidden', 'true');
  for (let n = 0; n < total; n += 5) {
    const s = svg('0 0 30 30', 'square');
    // waiting strokes first, so ink always lies on top
    for (const ink of [false, true]) {
      for (let i = 0; i < 5 && n + i < total; i++) {
        if ((n + i < inked) === ink) s.append(path(SIDES[i][((n + i) * 7 + (n >> 2)) % 2], ink ? 'ink' : 'wait'));
      }
    }
    box.append(s);
  }
  return box;
}
