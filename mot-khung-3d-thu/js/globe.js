// The fourth depth: the flat painting draws back, takes the curve of the Earth and becomes the globe with GK-2A on
// its orbit; and the same way home. One number `p` leads from the map (0) to the orbit (1), forwards or backwards.
// At 0 this picture and the painting under it are the same, dot for dot, so changing from one to the other is not seen.
//
//   const globe = new Globe({ host, before, painting, board, calm, room, onMove, onRest });
//   await globe.prepare(camera, home);     // loads three.js, the picture and the coast
//   globe.enter(camera, home, { bare });   // camera {x, y, s} of the map now, home {lat, lon}
//   globe.leave({ camera, bare });         // back to the map; either can be called while the other is under way
//   globe.step(dt); ...the painting is drawn...; globe.draw();   // once in each picture of the page's own clock
//   globe.busy(); globe.destroy();
//
// `bare`: at the map's end there is no painting but the real picture itself, flat and in register (stop 2).
// `painting()` -> { live, cam, shot, over, overCam }: the map's canvas, painted in this very picture for the camera `cam`. Between
// step and draw the page paints it for `globe.wants`, the part of the map that is in sight, so the painting is whole and
// sharp all the way and never ends in an edge. Without the sky (`live` false) -> { cam, ink, shot, strokes, over, changed }:
// one picture of the window, taken along, with the board round it; `changed: false`: only the strokes move.
// `board()` -> { canvas, cam, w, h }: the same painting over a wider view, laid outside the window.
// Once it has arrived, `skies` is the reader's: hau-truong/js/stage.js turns it and writes the names.
import { mercY } from '../../js/sea/geo.js';
import * as data from '../../hau-truong/js/data.js';
import { table } from '../../hau-truong/js/image-palette.js';

const RAD = Math.PI / 180;
export const LONG = 2.7; // seconds, one way
const FOV = 26;
const BOX = [94.4, 0.6, 131.5, mercY(30.4)]; // the painting knows this part of the world
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const soft = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;
const RIM = [0, 0.25, 0.5, 0.75, 1].flatMap((k) => [[k, 0], [k, 1], [0, k], [1, k]]);
const [OFF, ON] = [0.24, 0.34]; // it starts, goes evenly, and comes to rest: no rush in the middle
const ease = (p) => { const v = 1 / (1 - (OFF + ON) / 2); return p < OFF ? (v * p * p) / (2 * OFF) : p > 1 - ON ? 1 - (v * (1 - p) ** 2) / (2 * ON) : v * (p - OFF / 2); };
// When each thing happens, on the eased way from 0 to 1; `sand` on the way itself, so that the painting has time to give way.
const WHEN = { bend: [0.0, 0.40], sand: [0.03, 0.72], coast: [0.10, 0.40], turn: [0.12, 1], orbit: [0.60, 1], house: [0.34, 0.52] };

export class Globe {
  constructor({ host, before = null, painting, board, calm = () => false, room = () => [0, 0, 0, 0], onMove = () => {}, onRest = () => {} }) {
    Object.assign(this, { host, painting, board, calm, room, onMove, onRest });
    this.p = 0; // where on the way
    this.speed = 0;
    this.to = 0;
    this.shown = false;
    this.canvas = Object.assign(document.createElement('canvas'), { className: 'globe' });
    this.canvas.setAttribute('aria-hidden', 'true');
    Object.assign(this.canvas.style, { visibility: 'hidden', pointerEvents: 'none', touchAction: 'none' });
    host.insertBefore(this.canvas, before);
  }

  prepare(camera = { x: 108, y: 16, s: 30 }, home = { lat: 16, lon: 108 }) { return (this.ready ??= this.#prepare(camera, home).catch((e) => { this.ready = null; throw e; })); }
  async #prepare(camera, home) {
    const [three, scene, geo, ink, bend, sat, coast] = await Promise.all([
      import('../../hau-truong/vendor/three.min.js'), import('../../hau-truong/js/stage-scene.js'), import('../../hau-truong/js/stage-geo.js'),
      import('../../hau-truong/js/stage-ink.js'), import('./bend.js'), data.satellite(), data.coast(),
    ]);
    if (this.gone) return;
    Object.assign(this, { T: three, geo, bendIt: bend });
    const gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) throw new Error('no webgl');
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.#lost(); });
    const { newest } = sat;
    this.newest = newest;
    const disk = new geo.Disk(sat.disk);
    const skies = new scene.Skies(this.canvas, gl, { disk, calm: this.calm });
    const seen = new Map();
    for (const l of [newest?.stars?.visible, newest?.stars?.infrared]) for (const s of l?.seen ?? []) seen.set(`${s.ra} ${s.dec}`, s);
    skies.setMoment(newest ? new Date((Date.parse(newest.start) + Date.parse(newest.end)) / 2) : new Date(), [...seen.values()]);
    // our own ground and coast in the place of the scene's
    this.bend = new bend.Bend();
    this.bend.hold(108, 16);
    this.tex = Object.fromEntries(['uShot', 'uStrokes', 'uOver', 'uBoard'].map((k) => [k, this.#texture()]));
    this.coat = bend.coatUniforms(this.tex);
    this.coat.uBox.value.set(...BOX);
    this.ball = skies.scene.children.find((m) => m.material === skies.earth);
    this.cap = bend.capMesh(skies.shared, this.bend, this.coat);
    skies.coast = bend.coastMesh(skies.shared, this.bend, { world: coast, near: coast.near, box: coast.nearBox });
    skies.scene.add(this.cap, skies.coast);
    if (newest) await data.bytes(newest.id, 'ir105', 'disk').then((b) => skies.setDisk(newest.id, b, table('ir105', 'K', sat.scale))).catch(() => { this.noPicture = true; });
    if (this.gone) { skies.destroy(); return; }
    skies.setHome(home);
    skies.big = true; // the Earth as large as it can be
    this.skies = skies;
    this.home = home;
    this.#size();
    // everything is drawn once behind the painting, so that the first move does not wait for the graphics card
    this.#aim(camera);
    for (const p of [0, 0.3, 0.6, 1]) { this.#way(p); this.#lay(true); this.#paint(); await new Promise((r) => setTimeout(r, 30)); }
  }

  #texture() {
    const { DataTexture, LinearFilter, LinearMipmapLinearFilter } = this.T;
    const t = new DataTexture(null, 1, 1);
    t.isDataTexture = false; // it takes a canvas
    return Object.assign(t, { minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, premultiplyAlpha: true, flipY: false });
  }
  #take(t, canvas) {
    if (t.image !== canvas || t.wide !== canvas.width || t.high !== canvas.height) { t.dispose(); Object.assign(t, { image: canvas, wide: canvas.width, high: canvas.height }); }
    t.needsUpdate = true;
    this.skies.renderer.initTexture(t);
  }
  #at(v, cam) { const { bend, skies: { width: w, height: h } } = this; v.set(0.5 + ((bend.x - cam.x) * cam.s) / w, 0.5 - ((bend.y - cam.y) * cam.s) / h, cam.s / w, -cam.s / h); }
  #lay(force = false) { // the painting as it is at this moment
    const { bend, coat } = this;
    const now = this.painting(force);
    coat.uLive.value = now.live ? 1 : 0;
    if (now.live) {
      const { uShot, uOver } = this.tex;
      Object.assign(uShot, { generateMipmaps: false, minFilter: this.T.LinearFilter });
      if (now.fresh || force || !this.taken) this.#take(uShot, now.shot);
      this.#at(coat.uShotAt.value, now.cam);
      const n = this.laid = this.taken ? this.laid + 1 : 0;
      if (n < 4 || n % 8 === 0 || this.p < 0.12 || now.moving) this.#take(uOver, now.over);
      this.#at(coat.uOverAt.value, now.overCam);
      this.taken = true;
      return;
    }
    if (!this.boarded) { this.#layBoard(); this.boarded = true; }
    if (now.changed !== false || !this.taken) { this.#take(this.tex.uShot, now.shot); this.#take(this.tex.uOver, now.over); this.taken = true; }
    this.#take(this.tex.uStrokes, now.strokes);
    const b = this.boardIs;
    coat.uBoardAt.value.set(0.5 + ((bend.x - b.cam.x) * b.cam.s) / b.w, 0.5 - ((bend.y - b.cam.y) * b.cam.s) / b.h, b.cam.s / b.w, -b.cam.s / b.h);
    coat.uInk.value = now.ink ?? 1;
    this.#at(coat.uShotAt.value, now.cam);
  }
  #layBoard() {
    const { canvas, cam, w, h } = this.board();
    this.#take(this.tex.uBoard, canvas);
    this.boardIs = { cam, w, h };
  }

  #size() {
    const [w, h] = [this.host.clientWidth, this.host.clientHeight];
    const dpr = Math.min(devicePixelRatio || 1, 2); // as the painting has it
    if (this.w === w && this.h === h && this.dpr === dpr) return false;
    Object.assign(this, { w, h, dpr });
    this.skies.resize(w, h, dpr);
    return true;
  }

  // ---- the two ends of the way, each as: turn of the eye, the point it looks at, how large a radius of the Earth is there
  #foot(camera) { // the map's end of the way
    const { bend } = this;
    this.cam = { ...camera };
    bend.hold(camera.x, camera.y);
    const m = new this.T.Matrix4().makeBasis(...[bend.east, bend.north, bend.out].map((v) => new this.T.Vector3(...v)));
    this.a = { q: new this.T.Quaternion().setFromRotationMatrix(m), at: bend.foot, size: camera.s / bend.deg, fov: FOV, scale: 0.02, guides: 0, sky: 0, round: 0, bend: new this.T.Quaternion(), hold: 1, inset: [0, 0, 0, 0] };
  }
  #aim(camera) {
    const { skies } = this;
    this.#foot(camera);
    this.b = this.#pose(() => { skies.view = 'overview'; skies.turn.overview = [...skies.first.overview]; skies.flight = null; skies.now = null; });
  }
  #pose(set) { // where the scene itself would stand, without drawing it
    const { skies } = this;
    skies.inset = skies.room = this.room(this.w, this.h);
    set?.();
    const { renderer } = skies;
    skies.renderer = { render() {} };
    try { skies.draw(); } finally { skies.renderer = renderer; }
    const s = skies.now;
    const z = new this.T.Vector3(0, 0, 1).applyQuaternion(s.q).toArray();
    const { add, dot, size } = this.geo;
    let deep = dot(s.eye, z);
    if (deep < 0.5) deep = Math.max(0.5, size(add(s.eye, skies.sat, -1)));
    return { ...s, q: s.q.clone(), at: add(s.eye, z, -deep), size: this.#px(s.fov, skies.inset) / deep, inset: skies.inset, bend: s.bend.clone() };
  }
  #px(fov, [top, , bottom]) { return (this.h - top - bottom) / 2 / Math.tan((fov / 2) * RAD); }

  // ---- one point of the way
  #way(p) {
    const { a, b, skies, bend, coat } = this;
    const e = ease(p);
    this.e = e;
    const on = (k) => soft(...WHEN[k], e);
    const size = Math.exp(mix(Math.log(a.size), Math.log(b.size), e));
    const near = clamp((1 / size - 1 / b.size) / (1 / a.size - 1 / b.size), 0, 1); // so that the eye draws straight back from one fixed point
    const fov = mix(a.fov, b.fov, e);
    const inset = a.inset.map((v, i) => mix(v, b.inset[i], e));
    const q = a.q.clone().slerp(b.q, on('turn'));
    const z = new this.T.Vector3(0, 0, 1).applyQuaternion(q).toArray();
    const at = this.geo.mix(b.at, a.at, near);
    const orbit = on('orbit');
    skies.inset = skies.room = inset;
    skies.now = {
      eye: this.geo.add(at, z, this.#px(fov, inset) / size), q, fov, scale: Math.exp(mix(Math.log(a.scale), Math.log(b.scale), e)),
      sky: 0, guides: mix(a.guides, b.guides, orbit), round: mix(0, b.round, soft(0.1, 0.5, e)), bend: a.bend.clone().slerp(b.bend, e), hold: mix(1, b.hold, e),
    };
    bend.k = on('bend');
    const sand = this.bare ? 1 : soft(...WHEN.sand, p);
    const x = this.home.lon - bend.x;
    const y = mercY(this.home.lat) - bend.y;
    const reach = Math.hypot(this.w / 2 / this.cam.s + Math.abs(x), this.h / 2 / this.cam.s + Math.abs(y)) + 3.6; // beyond the corners of the window
    coat.uHome.value.set(this.home.lon, mercY(this.home.lat));
    coat.uFront.value = mix(reach, -3.4, sand);
    coat.uLoose.value = mix(40, -1.5, soft(0.0, 0.3, p));
    coat.uFeather.value = 0.14 * soft(0.0, 0.12, e);
    this.covered = sand < 1;
    bend.u.uLiftUp.value = mix(0.0001, 0.0012, soft(0.4, 0.9, e));
    this.coastOn = this.bare ? 1 : on('coast');
    this.houseOn = this.bare ? 0 : 1 - on('house');
    this.through = this.bare ? soft(0.0, 0.05, p) : 1; // over the flat picture it comes and goes like a breath: both show the same
  }

  #paint() {
    const { skies, bend } = this;
    this.cap.visible = bend.k < 1 || this.covered;
    this.ball.visible = bend.k >= 1;
    skies.coast.visible = this.coastOn > 0.003;
    skies.coast.material.uniforms.uAlpha.value = 0.55 * this.coastOn;
    skies.homeDot.material.uniforms.uAlpha.value = 1 - this.houseOn;
    skies.draw();
    if (!this.fading) this.canvas.style.opacity = this.through < 1 ? this.through.toFixed(3) : '';
  }

  #show(on) {
    if (this.shown === on) return;
    this.shown = on;
    this.canvas.style.visibility = on ? 'visible' : 'hidden';
  }

  // ---- what the page asks
  enter(camera, home, { bare = false } = {}) {
    if (!this.skies || this.dead) return false;
    if (this.p === 0) {
      this.bare = bare;
      this.home = home;
      if (home.lat !== this.skies.home.lat || home.lon !== this.skies.home.lon) this.skies.setHome(home);
      this.#size();
      this.#aim(camera);
      this.boarded = this.taken = false;
    }
    this.#set(1);
    return true;
  }
  leave({ camera, bare = false } = {}) {
    if (!this.skies || this.to === 0) return;
    if (this.p === 1) { // from wherever the reader has turned it to, and down to where the map is wanted now
      this.skies.flight = null;
      const from = this.#pose();
      this.bare = bare;
      if (camera) { this.#aim(camera); this.boarded = this.taken = false; }
      this.b = from;
    }
    this.#set(0);
  }
  #set(to) {
    this.to = to;
    this.canvas.style.pointerEvents = 'none';
    if (this.calm()) { // no travel: one picture fades into the other
      this.p = to;
      this.speed = 0;
      this.#way(to);
      this.fresh = true;
      const was = Number(getComputedStyle(this.canvas).opacity);
      const from = this.shown ? was : 0;
      this.canvas.getAnimations().forEach((x) => x.cancel());
      if (to) { this.#lay(); this.#paint(); this.#show(true); }
      this.fading = this.canvas.animate([{ opacity: from }, { opacity: to }], { duration: 130, easing: 'linear', fill: 'forwards' });
      this.fading.finished.then(() => { this.fading.cancel(); this.fading = null; if (!to) this.#show(false); this.#rest(); }, () => {});
      this.#tell();
      return;
    }
    if (this.p === 0 && to) this.speed = 1;
    if (this.p === 1 && !to) this.speed = -1;
    this.moving = true;
  }
  #rest() {
    this.moving = false;
    this.canvas.style.pointerEvents = this.to ? 'auto' : 'none';
    if (this.to) this.skies.view = 'overview';
    this.onRest(this.to);
  }
  busy() { return Boolean(this.moving || this.fading); }
  get at() { return this.p === 0 ? 'map' : this.p === 1 ? this.skies.view : 'way'; }
  // does the painting have to be drawn under or into this picture? Asked after `step`; a little earlier than it is seen
  get needsPainting() { return this.p < 1 && (!this.shown || this.covered !== false || (!this.bare && this.p < 0.86)); }
  // the part of the map that is in sight, as a camera for the painting; null: the map's own
  get wants() { return this.moving && !this.bare && this.p > 0 && this.p < 1 ? this.sight : null; }
  #back(px, py, x, y) { // which place of the map lies at this point of the window? sought from (x, y) on; null: none
    const { bend, skies } = this;
    const see = (a, b) => skies.spot(bend.at(a, b));
    for (let i = 0; i < 7; i++) {
      const [o, u, v] = [see(x, y), see(x + 0.05, y), see(x, y + 0.05)];
      if (!o || !u || !v) return null;
      const [a, b, c, d] = [(u[0] - o[0]) / 0.05, (v[0] - o[0]) / 0.05, (u[1] - o[1]) / 0.05, (v[1] - o[1]) / 0.05];
      const det = a * d - b * c;
      const [ex, ey] = [px - o[0], py - o[1]];
      if (Math.hypot(ex, ey) < 0.05) return [x, y];
      if (Math.abs(det) < 1e-3) return null;
      const [dx, dy] = [(ex * d - ey * b) / det, (ey * a - ex * c) / det];
      const k = Math.min(1, 14 / Math.hypot(dx, dy)); // the ball falls away: small steps
      x += dx * k; y += dy * k;
    }
    const o = see(x, y);
    return o && Math.hypot(px - o[0], py - o[1]) < 2 ? [x, y] : null;
  }
  #look() { // -> this.sight
    const { w, h, bend } = this;
    const s = Math.exp(mix(Math.log(this.a.size), Math.log(this.b.size), this.e)) / bend.deg; // px in one map degree, about
    this.skies.lay(); // the camera of this moment
    const old = this.sight ?? this.cam;
    const mid = this.#back(w / 2, h / 2, old.x, old.y) ?? [old.x, old.y];
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [i, j] of RIM) {
      const from = [mid[0] + ((i - 0.5) * w) / s, mid[1] - ((j - 0.5) * h) / s];
      const at = this.#back(i * w, j * h, ...from) ?? [i < 0.5 ? BOX[0] : BOX[2], j < 0.5 ? BOX[3] : BOX[1]];
      [x0, x1, y0, y1] = [Math.min(x0, at[0]), Math.max(x1, at[0]), Math.min(y0, at[1]), Math.max(y1, at[1])];
    }
    if (this.e > 0.02) [x0, y0, x1, y1] = [Math.max(x0, BOX[0] - 1), Math.max(y0, BOX[1] - 1), Math.min(x1, BOX[2] + 1), Math.min(y1, BOX[3] + 1)]; // beyond it the painting is sanded away
    if (!(x1 - x0 > 1 && y1 - y0 > 1)) [x0, y0, x1, y1] = BOX;
    this.sight = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.min(w / (x1 - x0), h / (y1 - y0)) / (1 + 0.012 * soft(0, 0.01, this.e)) };
  }

  // a place of the map on the screen, on the sheet, half bent or on the ball: [x, y], or null when it is behind
  spot(lat, lon) {
    if (!this.skies?.now) return null;
    if (this.bend.k >= 1) return this.skies.onGround(lat, lon);
    return this.skies.spot(this.bend.at(lon, mercY(lat)));
  }

  // ---- one picture
  step(dt, cam) { // `cam`: the map's camera now. It may still be on its way itself; the globe comes down where it is
    if (!this.skies || this.dead || this.fading) return;
    if (this.moving) {
      if (cam && (cam.x !== this.cam.x || cam.y !== this.cam.y || cam.s !== this.cam.s)) this.#foot(cam);
      const way = this.to ? 1 : -1;
      this.speed = clamp(this.speed + way * dt / 0.16, -1, 1); // turned back midway it slows, stands and comes back
      this.p = clamp(this.p + (this.speed * Math.min(dt, 0.05)) / LONG, 0, 1);
      if (this.p === 1 - this.to) this.speed = way;
      this.#way(this.p);
      if (!this.bare && this.p > 0 && this.p < 1) this.#look(); else this.sight = null;
      this.due = true;
    }
  }
  draw() {
    if (!this.skies || this.dead || this.fading || !this.due) return;
    this.due = false;
    if (this.moving) {
      const there = this.p === this.to;
      if (this.covered && !this.bare && this.p > 0) this.#lay();
      if (there && this.to) { this.#settle(); }
      this.#paint();
      this.#show(!(there && !this.to));
      if (there) this.#rest();
      this.#tell();
      return;
    }
  }
  #settle() { this.skies.inset = this.skies.room = this.b.inset; this.skies.now = { ...this.skies.now, guides: this.b.guides }; }
  #tell() { if (this.gone) return; this.onMove({ p: this.p, e: this.e, home: this.home && this.spot(this.home.lat, this.home.lon), house: this.houseOn, size: this.skies.now ? this.#scaleAtHome() : 1, view: this.skies.view }); }
  #scaleAtHome() { return Math.exp(mix(Math.log(this.a.size), Math.log(this.b.size), this.e)) / this.a.size; }

  resize() { // -> has the size changed?
    if (!this.skies || !this.#size()) return;
    if (this.p === 0) return;
    const { view } = this.skies;
    if (this.p === 1) { this.skies.inset = this.skies.room = this.room(this.w, this.h); this.skies.now = null; return; }
    this.#aim(this.painting().cam);
    this.skies.view = view;
    this.boarded = this.taken = false;
  }

  #lost() { if (this.gone) return; this.dead = true; this.p = this.to = 0; this.moving = false; this.#show(false); this.onLost?.(); }
  destroy() {
    this.gone = this.dead = true;
    for (const t of Object.values(this.tex ?? {})) t.dispose();
    this.skies?.destroy();
    this.canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); // the memory is given back at once, not when the browser comes round to it
    this.skies = null;
    this.canvas.remove();
  }
}
