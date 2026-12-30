// The 64 tries: one fine thread for each path of the storm's centre, one chip of eggshell for where that centre
// is at the time shown. They lie quietly over the storm itself, which the board and the strokes paint.
// Also the reader's own place in gold leaf. Drawn once for each view and step.
import { between, clamp, cubic, dice, mercY } from './geo.js';

const EGG = ['#efe4ca', '#e2d5b6', '#d5c6a3'];

export function smooth(tracks) { // each path, eased of its small kinks and cut into short pieces
  return tracks.map(({ member, points }) => {
    const p = points.map(([t, lat, lon]) => [t, lon, mercY(lat)]);
    for (let pass = 0; pass < 2; pass++) {
      const q = p.map((a) => [...a]);
      for (let i = 1; i < p.length - 1; i++) for (const k of [1, 2]) p[i][k] = (q[i - 1][k] + 2 * q[i][k] + q[i + 1][k]) / 4;
    }
    const at = (i) => p[clamp(i, 0, p.length - 1)];
    const line = [];
    for (let i = 0; i < p.length - 1; i++) {
      for (let s = 0; s < 4; s++) {
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        const f = s / 4;
        line.push([b[0] + (c[0] - b[0]) * f, cubic(a[1], b[1], c[1], d[1], f), cubic(a[2], b[2], c[2], d[2], f)]);
      }
    }
    line.push(at(p.length));
    return { member, line };
  });
}

// where this path's storm is at step t, or null while there is none: never before its first point, never after its last
export function centreAt({ line }, t) {
  if (t < line[0][0] || t > line[line.length - 1][0]) return null;
  const near = line.reduce((best, q) => (Math.abs(q[0] - t) < Math.abs(best[0] - t) ? q : best));
  return [near[1], near[2]];
}

export function drawThreads(ctx, paths, t, view, coast) {
  const X = (x) => (x - view.cam.x) * view.cam.s + view.w / 2;
  const Y = (y) => view.h / 2 - (y - view.cam.y) * view.cam.s;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#f6ecd6';
  for (const { line } of paths) {
    let was = -1;
    line.forEach(([when, x, y], i) => {
      const ahead = when - t;
      // brightest just ahead of the storm, then it frays; the way already gone is only a trace
      let a = ahead < 0 ? 0.05 * Math.exp(ahead / 6) : 0.42 * Math.exp(-ahead / 2.6) + 0.055;
      a *= 0.25 + 0.75 * between(-1.0, 0.1, coast.at(x, y));
      const bin = Math.max(1, Math.round(a * 20));
      if (i) ctx.lineTo(X(x), Y(y));
      if (bin !== was) {
        if (i) ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(X(x), Y(y));
        ctx.globalAlpha = bin / 20;
        ctx.lineWidth = 0.7 + bin * 0.04;
        was = bin;
      }
    });
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const size = chipSize(view.w);
  for (const path of paths) {
    const c = centreAt(path, t);
    if (c) chip(ctx, X(c[0]), Y(c[1]), size, path.member);
  }
}

export const chipSize = (w) => (w > 700 ? 3 : 2.3);
export function chip(ctx, x, y, size, seed) { // an uneven piece of eggshell in its dark seat
  const r = dice(seed * 977 + 5);
  const turn = r() * 6.28;
  const pts = Array.from({ length: 5 }, (_, i) => {
    const a = turn + (i + 0.55 * r()) * 1.2566;
    const d = size * (0.74 + 0.4 * r());
    return [x + Math.cos(a) * d, y + Math.sin(a) * d];
  });
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
  ctx.closePath();
  ctx.strokeStyle = 'rgb(16 7 4 / .8)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = EGG[seed % 3];
  ctx.fill();
}

// A torn square of gold, as it comes off its paper. Bare: only its place, where no gold has been laid yet.
export function goldLeaf(ctx, x, y, { size = 9.5, bare = false } = {}) {
  const r = dice(34);
  const edge = [];
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < 6; i++) {
      const along = -1 + (i / 6) * 2;
      const out = 1 + (r() - 0.5) * 0.2;
      const [a, b] = [[along, -out], [out, along], [-along, out], [-out, -along]][k];
      edge.push([a * size, b * size]);
    }
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.22);
  ctx.beginPath();
  edge.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
  ctx.closePath();
  ctx.strokeStyle = 'rgb(18 7 3 / .9)';
  ctx.lineWidth = 4;
  ctx.stroke();
  if (bare) {
    ctx.strokeStyle = '#f4ead5';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    return;
  }
  const g = ctx.createLinearGradient(-size, -size, size, size);
  [[0, '#ffe7a3'], [0.38, '#f3c052'], [0.55, '#ffdf8f'], [1, '#c98a27']].forEach(([at, c]) => g.addColorStop(at, c));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = '#a56b18';
  ctx.lineWidth = 0.8;
  for (const [a, b, c, d] of [[-0.7, -0.2, 0.1, 0.5], [-0.1, -0.9, 0.5, -0.1], [0.2, 0.4, 0.9, 0.2]]) {
    ctx.beginPath();
    ctx.moveTo(a * size, b * size);
    ctx.lineTo(c * size, d * size);
    ctx.stroke();
  }
  ctx.restore();
}
