// Where names may stand on the picture. One board of small squares holds everything a name must keep clear of: the
// satellite's outline, the Earth, marks, lines, buttons, and the names already placed. A name takes the best of its
// places where every square is free; if there is none, it is not shown. Numbers only: nothing here knows the page.
export const SATELLITE = 1;
export const EARTH = 2;
export const MARK = 4;
export const TEXT = 8; // names, buttons, the compass: whatever has letters
export const LINE = 16;
const ALL = 31;
const CELL = 5; // css px

// The convex outline round a cloud of points, in order.
export function outline(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && (out.at(-1)[0] - out.at(-2)[0]) * (q[1] - out.at(-2)[1]) - (out.at(-1)[1] - out.at(-2)[1]) * (q[0] - out.at(-2)[0]) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}
export function inside(shape, [x, y], grow = 0) { // is the point in a convex outline, or nearer to it than `grow`?
  if (shape.length < 3) return false;
  return shape.every((a, i) => {
    const b = shape[(i + 1) % shape.length];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    return dx * (y - a[1]) - dy * (x - a[0]) >= -grow * Math.hypot(dx, dy);
  });
}

function through(a, b, box) { // does a line run through a box?
  let [t0, t1] = [0, 1];
  for (const k of [0, 1]) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) { if (a[k] <= box[k] || a[k] >= box[k + 2]) return false; continue; }
    const [u, v] = [(box[k] - a[k]) / d, (box[k + 2] - a[k]) / d];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 < t1;
}

export class Board {
  constructor(width, height, margin = 8) {
    Object.assign(this, { width, height, margin, across: Math.ceil(width / CELL), down: Math.ceil(height / CELL), lines: [] });
    this.cells = new Uint8Array(this.across * this.down);
  }

  // Every square that a convex shape touches; `grow` px are left free round it.
  shape(points, kind, grow = 0) {
    let [top, bottom] = [Infinity, -Infinity];
    for (const p of points) { top = Math.min(top, p[1]); bottom = Math.max(bottom, p[1]); }
    const last = Math.min(this.down - 1, Math.floor((bottom + grow) / CELL));
    for (let j = Math.max(0, Math.floor((top - grow) / CELL)); j <= last; j++) {
      const [y0, y1] = [j * CELL - grow, (j + 1) * CELL + grow];
      let [left, right] = [Infinity, -Infinity];
      points.forEach((a, i) => { // how far the shape reaches within this row
        const b = points[(i + 1) % points.length];
        if (a[1] >= y0 && a[1] <= y1) { left = Math.min(left, a[0]); right = Math.max(right, a[0]); }
        for (const y of [y0, y1]) if ((a[1] - y) * (b[1] - y) < 0) { const x = a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]); left = Math.min(left, x); right = Math.max(right, x); }
      });
      const end = Math.min(this.across - 1, Math.floor((right + grow) / CELL));
      for (let i = Math.max(0, Math.floor((left - grow) / CELL)); i <= end; i++) this.cells[j * this.across + i] |= kind;
    }
  }
  box(x0, y0, x1, y1, kind, grow = 0) { this.shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], kind, grow); }
  mark([x, y], r) { this.box(x - r, y - r, x + r, y + r, MARK, 1); }
  line(a, b) { this.shape([a, b], LINE, 2); this.lines.push([a, b]); }

  free(x, y, w, h) { // may a name of this size stand here?
    const m = this.margin;
    if (!(x >= m && y >= m && x + w <= this.width - m && y + h <= this.height - m)) return false;
    const [i0, i1, j1] = [Math.floor(x / CELL), Math.floor((x + w) / CELL), Math.floor((y + h) / CELL)];
    for (let j = Math.floor(y / CELL); j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.cells[j * this.across + i] & ALL) return false;
    return true;
  }
  // Does a line from a name to its mark run through something? Its last few px belong to the mark itself: there only
  // letters are in the way.
  meets(a, b, kinds, spare = 12) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.ceil(long / (CELL * 0.8)) || 1;
    for (let n = 0; n <= steps; n++) { // both ends count
      const s = (long * n) / steps;
      const [i, j] = [Math.floor((a[0] + ((b[0] - a[0]) * n) / steps) / CELL), Math.floor((a[1] + ((b[1] - a[1]) * n) / steps) / CELL)];
      if (i < 0 || j < 0 || i >= this.across || j >= this.down || this.cells[j * this.across + i] & (s < long - spare ? kinds : kinds & TEXT)) return true;
    }
    return false;
  }
  crosses(a, b) { // another line?
    const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return this.lines.some(([c, d]) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0);
  }

  // `places`: [{x, y, cost, from}], `from` being where the line to the mark begins. `to`: the mark, if there is a line.
  // `never`: what that line may not run through; `rather`: what it runs through only if there is no other way.
  put([w, h], places, { to = null, never = TEXT | SATELLITE, rather = MARK } = {}) {
    const list = [...places].sort((a, b) => a.cost - b.cost);
    for (const strict of to ? [true, false] : [true]) {
      for (const p of list) {
        if (!this.free(p.x, p.y, w, h)) continue;
        if (to && (through(p.from, to, [p.x, p.y, p.x + w, p.y + h]) || this.meets(p.from, to, strict ? never | rather : never) || (strict && this.crosses(p.from, to)))) continue;
        this.box(p.x, p.y, p.x + w, p.y + h, TEXT, 3);
        if (to) this.line(p.from, to);
        return p;
      }
    }
    return null;
  }
}

// ---- places to try
// Beside a point or a box: `gap` px off, in every direction, the wished one (an angle, 0 = right, 90 = down) first.
export function beside([x0, y0, x1 = x0, y1 = y0], [w, h], { gap = 10, wish = 0, far = 1, weight = 0.25, cost = 0 } = {}) {
  const out = [];
  const [cx, cy, a, b] = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2];
  for (let ring = 0; ring < far; ring++) {
    const g = gap + ring * 14;
    for (let deg = 0; deg < 360; deg += 15) {
      const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      const k = 1 / Math.max(Math.abs(c) / (a + g + w / 2), Math.abs(s) / (b + g + h / 2)); // round a rectangle, not a circle
      const off = Math.abs(((deg - wish + 540) % 360) - 180);
      out.push({ x: cx + c * k - w / 2, y: cy + s * k - h / 2, cost: cost + off * weight + ring * 9 });
    }
  }
  return out;
}
// Away from a mark, with a line to it: the line begins at the side of the name that is turned to the mark.
export function away([x, y], [w, h], { wish = 0, near = 34, far = 330, weight = 0.9 } = {}) {
  const out = [];
  for (let r = near; r <= far; r += 14) {
    for (let deg = 0; deg < 360; deg += 10) {
      const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      const right = c >= 0;
      const from = [x + c * r, y + s * r];
      const off = Math.abs(((deg - wish + 540) % 360) - 180);
      const flat = Math.abs(c) < 0.35; // straight up or down: the name stands over the end of the line
      out.push(flat ? { x: from[0] - w / 2, y: s < 0 ? from[1] - h - 4 : from[1] + 4, from, cost: r + off * weight }
        : { x: right ? from[0] + 6 : from[0] - 6 - w, y: from[1] - h / 2, from, cost: r + off * weight });
    }
  }
  return out;
}
// Round the outside of an outline (the Earth), with a line to a mark on it. `wish`: the angle that is wanted.
export function round(shape, [w, h], { wish = 0, gap = 10, rings = 3, weight = 0.7, to = null } = {}) {
  const mid = [0, 1].map((k) => shape.reduce((n, p) => n + p[k], 0) / shape.length);
  const out = [];
  for (const p of shape) {
    const [dx, dy] = [p[0] - mid[0], p[1] - mid[1]];
    const r = Math.hypot(dx, dy) || 1;
    const [c, s] = [dx / r, dy / r];
    const off = Math.abs((((Math.atan2(dy, dx) * 180) / Math.PI - wish + 540) % 360) - 180);
    const long = to ? Math.hypot(p[0] - to[0], p[1] - to[1]) * 0.35 : 0; // rather a short line
    for (let ring = 0; ring < rings; ring++) {
      const from = [p[0] + c * (gap + ring * 16), p[1] + s * (gap + ring * 16)];
      const over = Math.abs(c) < 0.45; // above or below the ball
      out.push(over ? { x: from[0] - w / 2 + (c * w) / 2, y: s < 0 ? from[1] - h - 2 : from[1] + 2, from, cost: off * weight + ring * 14 + long }
        : { x: c > 0 ? from[0] + 3 : from[0] - 3 - w, y: from[1] - h / 2 + (s * h) / 2, from, cost: off * weight + ring * 14 + long });
    }
  }
  return out;
}
