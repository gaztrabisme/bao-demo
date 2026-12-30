// The same two sheets as in glass.js without a graphics chip: boards laid as plain pictures, the lacquer as a plain coat.
// Nothing a reader needs (words, chart, choosing a place) depends on which of the two is there.
import { PlainBrush } from '../../js/sea/strokes.js';

const board = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export class PlainMix {
  constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.gl = { deleteTexture() {} }; }
  texture() { return { board: null }; }
  upload(tex, canvas) { // the easel is shared: keep a copy
    tex.board = board(canvas.width, canvas.height);
    tex.board.getContext('2d').drawImage(canvas, 0, 0);
  }
  setField(field) { this.field = field; this.tints = {}; }
  tint(k) { // the inlaid layer as one small picture that is drawn large
    const { nx, ny, data } = this.field;
    if (this.tints[k]) return this.tints[k];
    const c = board(nx, ny);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(nx, ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const [p, sd] = [data[(j * nx + i) * 2], data[(j * nx + i) * 2 + 1]];
        const v = Math.min(1, Math.max(0, k === 1 ? (14 - p) / 22 : (sd - 0.5) / 5));
        const line = k === 1 && Math.abs(((((p / 2) % 1) + 1) % 1) - 0.5) > 0.44;
        img.data.set(k === 1 ? (line ? [242, 224, 184, 150] : [90 + 145 * v, 20 + 112 * v * v, 12 + 28 * v, 70 + 130 * v]) : [240, 228, 196, 210 * v], ((ny - 1 - j) * nx + i) * 4);
      }
    }
    ctx.putImageData(img, 0, 0);
    return (this.tints[k] = c);
  }
  draw({ w, h, dpr, cam, plates, layers: [, k], home }) {
    const { ctx } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const p of plates) {
      const f = cam.s / p.cam.s;
      ctx.globalAlpha = p.alpha.v;
      ctx.drawImage(p.tex.board, (p.cam.x - cam.x) * cam.s + w / 2 - (p.w * f) / 2, h / 2 - (p.cam.y - cam.y) * cam.s - (p.h * f) / 2, p.w * f, p.h * f);
    }
    ctx.globalAlpha = 1;
    if (k) { ctx.fillStyle = 'rgb(12 6 4 / .36)'; ctx.fillRect(0, 0, w, h); }
    if ((k === 1 || k === 2) && this.field) {
      const [x, y, wide, high] = this.field.box;
      ctx.drawImage(this.tint(k), (x - cam.x) * cam.s + w / 2, h / 2 - (y + high - cam.y) * cam.s, wide * cam.s, high * cam.s);
    }
    if (home[2] > 0.01) {
      const glow = ctx.createRadialGradient(home[0], home[1], 0, home[0], home[1], 130);
      glow.addColorStop(0, `rgb(255 190 90 / ${0.4 * home[2]})`);
      glow.addColorStop(1, 'rgb(255 190 90 / 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(home[0] - 130, home[1] - 130, 260, 260);
    }
  }
}

export class PlainVeil {
  constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); }
  draw({ w, h, dpr, sheet: [top, left, bottom, solid], old, now, wash, house }) {
    const { ctx } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'copy';
    ctx.fillStyle = `rgb(${old.join(' ')})`;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    if (wash > 0) { ctx.fillStyle = `rgb(${now.join(' ')})`; ctx.beginPath(); ctx.arc(...house, wash, 0, 7); ctx.fill(); }
    ctx.globalCompositeOperation = 'destination-in'; // what is left of the coat: below, at the left, above
    const mask = this.mask ??= board(1, 1);
    Object.assign(mask, { width: w, height: h });
    const m = mask.getContext('2d');
    const soft = Math.min(190, Math.max(1, left * 0.26));
    const side = m.createLinearGradient(left - soft, 0, left + soft * 0.55, 0);
    side.addColorStop(0, `rgb(0 0 0 / ${solid})`);
    side.addColorStop(1, 'rgb(0 0 0 / 0)');
    m.fillStyle = side;
    m.fillRect(0, 0, w, h);
    m.fillStyle = `rgb(0 0 0 / ${solid})`;
    if (bottom > 0) { m.clearRect(0, h - bottom, w, bottom); m.fillRect(0, h - bottom, w, bottom); }
    if (top > 0) { m.clearRect(0, 0, w, top); m.fillRect(0, 0, w, top); }
    ctx.drawImage(mask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    if (bottom > 0) { ctx.fillStyle = '#8f3a1c'; ctx.fillRect(Math.max(0, left), h - bottom - 1, w, 2.5); }
  }
}

export class PlainStrokes extends PlainBrush { // the shared brush clears only a part of a canvas that is coarser than the window
  draw(strokes, dpr) {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    super.draw(strokes, dpr);
  }
}
