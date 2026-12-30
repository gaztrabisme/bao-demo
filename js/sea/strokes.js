// The wind that moves: brush strokes carried over the sea by the forecast wind itself.
// On the screen a stroke runs PACE css px a second for each m/s, so 20 m/s is four times as fast as 5 m/s and
// calm air stands still. Its tail is the way it came in the last second or so: strong wind also draws longer.
// Two hands paint it. Round a storm: many short strokes in bands. Wind without a storm, the monsoon above all, has no
// centre to hold it together, and many short strokes on a slant are what rain looks like: so there it is laid on in
// few long touches that bend with the flow, a wide dry brush here, single hairs there, gathered in gusts with still
// water between them.
import { between, clamp, dice, SWING } from './geo.js';
import { program, isWeak } from './ground.js';

export const PACE = 4.6;
const TAIL = [0.45, 1.75]; // seconds, shortest and longest
const JOINTS = 9;
const FLOATS = 9; // x, y, side, half width, alpha, tone, place along the stroke, its own number, wide dry brush or not
const SWEEP = 0.2; // how many of the long touches are made with the wide brush

export class Strokes {
  constructor(coast) {
    this.coast = coast;
    this.r = dice(1954);
    this.list = [];
    this.next = 1;
    this.field = this.old = null;
    this.mix = 1; // 0 the wind before, 1 the wind now
    this.storm = null;
    this.long = false; // which hand: long touches, or the storm's
    this.cloud = Float32Array.from({ length: 48 * 48 }, dice(77));
  }

  ring(x, y) { // how much of the painted storm is here
    const { storm } = this;
    if (!storm) return 0;
    const r = Math.hypot(x - storm.x, y - storm.y);
    return storm.much * between(0.15, 0.7, r) * (1 - between(1.1, storm.reach, r));
  }

  lie() { // which way the wind blows over the whole view: the bands lie that way
    const [sum, v] = [[0, 0], [0, 0]];
    for (let i = 0; i < 25; i++) {
      this.field.at(this.cam.x + (((i % 5) - 2) * this.w) / 5 / this.cam.s, this.cam.y + ((Math.floor(i / 5) - 2) * this.h) / 5 / this.cam.s, v);
      sum[0] += v[0];
      sum[1] += v[1];
    }
    const n = Math.hypot(...sum) || 1;
    this.way = [sum[0] / n, sum[1] / n];
  }

  band(x, y) { // 0 between two bands of the brush, 1 in the middle of one
    return this.long ? this.cloudy(x, y, 64, 420, 0.5, 260) : this.cloudy(x, y, 30, 170, 0.9, 70);
  }

  cloudy(x, y, wide, far, wave, period) { // soft patches, `wide` px across the wind and `far` px along it
    const { cam: { s }, way: [u, v] } = this;
    const [dx, dy] = [(x - 112) * s, (y - 15) * s];
    const across = (dy * u - dx * v) / wide + 480 + wave * Math.sin((dx * u + dy * v) / period);
    const along = (dx * u + dy * v) / far + 480;
    const [i, j] = [Math.floor(across), Math.floor(along)];
    const [a, b] = [between(0, 1, across - i), between(0, 1, along - j)];
    const at = (p, q) => this.cloud[((((j + q) % 48) + 48) % 48) * 48 + ((((i + p) % 48) + 48) % 48)];
    return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
  }

  blow(field, gently) {
    this.old = gently ? this.field : null;
    this.field = field;
    this.mix = this.old ? 0 : 1;
    if (this.cam) this.lie();
    if (this.long === !this.storm) return;
    this.long = !this.storm; // the other hand takes over: what is there fades, or is painted anew when nothing moves
    if (gently) for (const s of this.list) s.age = Math.max(s.age, s.life * 0.7);
    else if (this.cam) this.fill();
  }

  view(cam, w, h, thin = 1) {
    Object.assign(this, { cam, w, h });
    this.thin = thin;
    if (this.field) { this.lie(); this.fill(); }
  }

  many() {
    const { w, h, thin } = this;
    const n = this.long ? clamp((w * h) / (w > 900 ? 1700 : 1000), 120, 1000) : clamp((w * h) / (w > 900 ? 520 : 300), 180, 2300);
    return Math.max(60, Math.round(n * thin));
  }

  fill() { this.list = Array.from({ length: this.many() }, () => this.born({}, this.r())); }

  room() { return this.long ? 60 + clamp(this.w * 0.12, 40, 150) : 60; } // px outside the view where a stroke may still be

  born(s, at = 0) { // anywhere in view, more often at sea
    const { cam, w, h, r, storm, long } = this;
    const out = 2 * (this.room() - 30);
    for (let i = 0; i < 6; i++) {
      const round = storm && r() < 0.34 * storm.much; // the storm gets more of the gold
      const [far, turn] = [round ? 0.35 + r() * (storm.reach - 0.4) : 0, r() * 6.283];
      s.x = round ? storm.x + Math.cos(turn) * far : cam.x + ((r() - 0.5) * (w + out)) / cam.s;
      s.y = round ? storm.y + Math.sin(turn) * far : cam.y + ((r() - 0.5) * (h + out)) / cam.s;
      s.sea = this.coast.at(s.x, s.y) > 0;
      if ((s.sea || r() < 0.10) && (!long || r() < 0.15 + between(0.3, 0.7, this.band(s.x, s.y)))) break;
    }
    s.id = this.next++;
    s.life = 2.2 + r() * 2.6;
    s.age = at * s.life;
    s.weight = r();
    s.long = TAIL[0] + (TAIL[1] - TAIL[0]) * r() ** 1.7;
    s.sway = (r() - 0.5) * 2;
    s.wide = 0;
    if (long) {
      s.wide = r() < SWEEP ? 1 : 0;
      s.life = 5 + r() * 4;
      s.age = at * s.life;
      s.long = (s.wide ? 2.6 + 2.6 * r() : 1.3 + 3.9 * r() ** 1.5) * clamp(w / 900, 0.62, 1);
    }
    return s;
  }

  at(x, y, out) {
    this.field.at(x, y, out);
    if (this.mix < 1) {
      const [u, v] = out;
      this.old.at(x, y, out);
      out[0] += (u - out[0]) * this.mix;
      out[1] += (v - out[1]) * this.mix;
    }
    return out;
  }

  step(dt) {
    if (this.mix < 1) this.mix = Math.min(1, this.mix + dt / 0.7);
    const v = [0, 0];
    const k = (PACE * dt) / this.cam.s;
    const { cam } = this;
    const room = this.room();
    const rx = (this.w / 2 + room) / cam.s;
    const ry = (this.h / 2 + room) / cam.s;
    const n = this.many();
    while (this.list.length < n) this.list.push(this.born({}));
    for (const s of this.list) {
      this.at(s.x, s.y, v);
      s.x += v[0] * k;
      s.y += v[1] * k;
      s.age += dt;
      if (s.age > s.life || Math.abs(s.x - cam.x) > rx || Math.abs(s.y - cam.y) > ry) {
        if (this.list.length > n) s.gone = true; else this.born(s);
      }
    }
    if (this.list.length > n) this.list = this.list.filter((s) => !s.gone);
  }

  // Every stroke as joints from head to tail: calls each(joints, half width, alpha, tone, wide brush, its number)
  shape(each) {
    const v = [0, 0];
    const { cam, w, h } = this;
    const pts = new Float32Array(JOINTS * 2);
    if (this.long) { this.touches(each, pts); return; }
    for (const s of this.list) {
      const inside = this.field.inside(s.x, s.y);
      if (inside < 0.02) continue;
      let { x, y } = s;
      let speed = 0;
      let tone = 0;
      let band = 1;
      const ring = this.ring(x, y);
      const k = (PACE * s.long * (1 + 0.5 * ring)) / (JOINTS - 1) / cam.s;
      for (let i = 0; i < JOINTS; i++) {
        pts[i * 2] = (x - cam.x) * cam.s + w / 2;
        pts[i * 2 + 1] = h / 2 - (y - cam.y) * cam.s;
        this.at(x, y, v);
        const now = Math.hypot(v[0], v[1]);
        if (!i) { speed = now; tone = Math.max(between(6, 20, speed), ring); band = this.band(x, y); }
        if (i && now > 0.3) { // the tail sways off the straight line, the head keeps to the wind
          const off = (s.sway * Math.min(5, speed * 0.5) * Math.sin((i / (JOINTS - 1)) * 3.6)) / now;
          pts[i * 2] += v[1] * off;
          pts[i * 2 + 1] += v[0] * off;
        }
        x -= v[0] * k;
        y -= v[1] * k;
      }
      const t = s.age / s.life;
      const fade = between(0, 0.22, t) * (1 - between(0.7, 1, t));
      const at = this.coast.at(s.x, s.y);
      const strong = Math.max(between(2, 15, speed), ring);
      const alpha = fade * inside * (at > 0 ? 0.40 + 0.60 * strong : 0.20 + 0.45 * ring) * (0.45 + 0.55 * s.weight) * (0.22 + 0.98 * Math.max(between(0.3, 0.68, band), ring));
      each(pts, 0.45 + 0.95 * s.weight ** 2 + 0.45 * between(8, 26, speed) + 0.5 * ring, alpha, at > 0 ? tone : 0.7, 0, s.weight);
    }
  }

  // How far the brush swings to the side of the wind at a place, in radians: neighbours swing together, so the touches
  // wind like water instead of falling side by side like rain. The painted board does the same (ground.js).
  swing(x, y) {
    const { s } = this.cam;
    return SWING * (Math.sin((x * 0.019 + y * 0.0085) * s + 1.3) + 0.6 * Math.sin((-x * 0.013 + y * 0.025) * s + 4.1));
  }

  // The long touches. The head runs with the wind; behind it the touch bends to one side, as its neighbours do.
  touches(each, pts) {
    const v = [0, 0];
    const { cam, w, h } = this;
    for (const s of this.list) {
      const inside = this.field.inside(s.x, s.y);
      if (inside < 0.02) continue;
      let { x, y } = s;
      this.at(x, y, v);
      const speed = Math.hypot(v[0], v[1]);
      const length = PACE * s.long * speed;
      const bend = length * (0.40 * (this.cloudy(x, y, 230, 520, 0, 1) - 0.5) + 0.04 * s.sway);
      const band = this.band(x, y);
      const k = (PACE * s.long) / (JOINTS - 1) / cam.s;
      for (let i = 0; i < JOINTS; i++) {
        pts[i * 2] = (x - cam.x) * cam.s + w / 2;
        pts[i * 2 + 1] = h / 2 - (y - cam.y) * cam.s;
        this.at(x, y, v);
        const now = Math.hypot(v[0], v[1]);
        if (i && now > 0.3) {
          const t = i / (JOINTS - 1);
          const off = (bend * t * t + s.sway * Math.min(4, length * 0.03) * Math.sin(t * 5)) / now;
          pts[i * 2] += v[1] * off;
          pts[i * 2 + 1] += v[0] * off;
        }
        const a = this.swing(x, y) * Math.min(1, i / 2);
        const [c, d] = [Math.cos(a), Math.sin(a)];
        x -= (c * v[0] - d * v[1]) * k;
        y -= (d * v[0] + c * v[1]) * k;
      }
      const t = s.age / s.life;
      const fade = between(0, 0.3, t) * (1 - between(0.6, 1, t));
      const sea = this.coast.at(s.x, s.y) > 0;
      const strong = between(1.5, 14, speed);
      const gust = 0.12 + 0.95 * between(0.28, 0.7, band);
      const alpha = fade * inside * (sea ? 0.3 + 0.7 * strong : 0.16) * gust * (s.wide ? 0.6 + 0.4 * s.weight : 0.3 + 0.7 * s.weight ** 1.4);
      const half = s.wide ? (3.5 + 7 * s.weight) * (0.45 + 0.55 * strong) * clamp(w / 700, 0.7, 1) : 0.4 + 1.0 * s.weight ** 3;
      each(pts, half, alpha, sea ? between(6, 17, speed) * (0.45 + 0.55 * s.weight) : 0.7, s.wide, s.weight);
    }
  }

  heads() {
    const { cam, w, h } = this;
    return this.list.map((s) => ({ id: s.id, x: (s.x - cam.x) * cam.s + w / 2, y: h / 2 - (s.y - cam.y) * cam.s }));
  }
}

const VS = `#version 300 es
in vec4 a; in vec2 b; in vec3 c; uniform vec2 uRes; out vec4 v; out vec3 w;
void main(){ w = c; v = vec4(a.zw, b); gl_Position = vec4(a.x / uRes.x * 2. - 1., 1. - a.y / uRes.y * 2., 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
in vec4 v; in vec3 w; uniform float uDpr; out vec4 o; // side -1..1, half width, alpha, tone; along, number, wide
float dot_(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 4375.85); }
float grain(vec2 p){
  vec2 i = floor(p), f = p - i; f *= f * (3. - 2. * f);
  return mix(mix(dot_(i), dot_(i + vec2(1., 0.)), f.x), mix(dot_(i + vec2(0., 1.)), dot_(i + vec2(1., 1.)), f.x), f.y);
}
void main(){
  float half_ = v.y + .5 / uDpr, edge = clamp((1. - abs(v.x)) * half_ * uDpr, 0., 1.);
  if (w.z > .5) { // a wide brush with little on it: the hairs show, and further back they leave the board dry
    float side = v.x * half_ + w.y * 900., hair = .65 * grain(vec2(side / 1.15, w.x * 3. + w.y * 50.)) + .35 * grain(vec2(side / 3.1, w.x * 7. + w.y * 90.));
    edge = smoothstep(0., .45, 1. - abs(v.x)) * smoothstep(mix(.26, .52, w.x), mix(.62, .80, w.x), hair);
  }
  vec3 leaf = mix(vec3(.66, .83, .76), vec3(.98, .86, .58), v.w) * (.86 + .22 * v.x); // lit from one side, like a laid thread
  o = vec4(leaf, 1.) * edge * v.z;
}`;

const PRESS = Array.from({ length: JOINTS }, (_, i) => { const t = i / (JOINTS - 1); return between(-0.02, 0.32, t) * (1 - between(0.35, 1.02, t)); });

export class LeafBrush { // WebGL: tapered ribbons
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) throw new Error('no webgl');
    this.weak = isWeak(gl);
    this.ink = program(gl, VS, FS);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    for (const [name, size, off] of [['a', 4, 0], ['b', 2, 16], ['c', 3, 24]]) {
      gl.enableVertexAttribArray(this.ink.at(name));
      gl.vertexAttribPointer(this.ink.at(name), size, gl.FLOAT, false, FLOATS * 4, off);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    this.room = 0;
  }

  reserve(n) {
    if (n <= this.room) return;
    this.room = n;
    this.data = new Float32Array(n * JOINTS * 2 * FLOATS);
    const index = new Uint32Array(n * (JOINTS - 1) * 6);
    for (let s = 0, o = 0; s < n; s++) {
      for (let i = 0; i < JOINTS - 1; i++) {
        const p = (s * JOINTS + i) * 2;
        index.set([p, p + 1, p + 2, p + 1, p + 3, p + 2], o);
        o += 6;
      }
    }
    this.gl.bufferData(this.gl.ELEMENT_ARRAY_BUFFER, index, this.gl.STATIC_DRAW);
  }

  draw(strokes, dpr) {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return;
    this.reserve(strokes.list.length);
    const { data } = this;
    let o = 0;
    let n = 0;
    strokes.shape((p, half, alpha, tone, broad, number) => {
      const long = strokes.long;
      n++;
      for (let i = 0; i < JOINTS; i++) {
        const a = Math.max(0, i - 1) * 2;
        const b = Math.min(JOINTS - 1, i + 1) * 2;
        const dx = p[b] - p[a];
        const dy = p[b + 1] - p[a + 1];
        const len = Math.hypot(dx, dy) || 1;
        const t = i / (JOINTS - 1);
        // round a storm a blunt head and a thin tail; a long touch is set down softly, pressed, and lifted
        const wide = half * (long ? 0.3 + 0.7 * PRESS[i] : i ? 1 - 0.75 * t : 0.7);
        const r = wide + 0.5 / dpr;
        for (const side of [1, -1]) {
          data[o++] = p[i * 2] - (dy / len) * r * side;
          data[o++] = p[i * 2 + 1] + (dx / len) * r * side;
          data[o++] = side;
          data[o++] = wide;
          data[o++] = alpha * (long ? PRESS[i] : (1 - t) ** 1.2);
          data[o++] = tone;
          data[o++] = t;
          data[o++] = number;
          data[o++] = broad;
        }
      }
    });
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!n) return;
    gl.useProgram(this.ink.p);
    gl.uniform2f(this.ink.u.uRes, strokes.w, strokes.h);
    gl.uniform1f(this.ink.u.uDpr, dpr);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, o), gl.DYNAMIC_DRAW);
    gl.drawElements(gl.TRIANGLES, n * (JOINTS - 1) * 6, gl.UNSIGNED_INT, 0);
  }
}

export class PlainBrush { // no WebGL: the same strokes as plain lines
  constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.weak = true; }

  draw(strokes, dpr) {
    const { ctx, canvas } = this;
    const bins = new Map();
    strokes.shape((p, half, alpha, tone, broad) => {
      const key = `${Math.ceil(alpha * (broad ? 2.5 : 5))},${Math.round(tone * 2)},${broad ? Math.round(half / 2) * 2 : 1.5}`;
      if (!bins.has(key)) bins.set(key, new Path2D());
      const path = bins.get(key);
      path.moveTo(p[0], p[1]);
      for (let i = 2; i < JOINTS - 1; i += 2) path.lineTo(p[i * 2], p[i * 2 + 1]);
    });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const [key, path] of bins) {
      const [a, tone, wide] = key.split(',').map(Number);
      ctx.lineWidth = wide;
      ctx.strokeStyle = `rgb(${['168 212 194', '209 216 172', '250 219 148'][tone]} / ${(a / 5) * 0.8})`;
      ctx.stroke(path);
    }
  }
}
