// The fourth depth: the flat painting draws back, takes the curve of the Earth and becomes the globe with GK-2A on
// its orbit; and the same way home. One number `p` leads from the map (0) to the orbit (1), forwards or backwards.
// At 0 this picture and the painting under it are the same, dot for dot, so changing from one to the other is not seen.
//
//   const globe = new Globe({ host, before, painting, board, calm, room, onMove, onRest });
//   await globe.prepare(camera, home);     // loads three.js, the picture and the coast
//   globe.enter(camera, home, { bare });   // camera {x, y, s} of the map now, home {lat, lon}
//   globe.leave({ camera, bare });         // back to the map; either can be called while the other is under way
//   globe.draw(dt);                        // once in each picture of the page's own clock, after the painting was drawn
//   globe.busy(); globe.destroy();
//
// `bare`: at the map's end there is no painting but the real picture itself, flat and in register (stop 2).
// `painting()` -> { cam, ink, shot, strokes, over, changed }: the map's camera, how strong the strokes are, and its canvases;
// `changed: false` says that only the strokes move, so the rest is taken once.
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
    this.#layBoard();
    for (const p of [0, 0.3, 0.6, 1]) { this.#way(p); this.#lay(); this.#paint(); await new Promise((r) => setTimeout(r, 30)); }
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
  #lay() { // the painting as it is at this moment
    const { bend, coat, skies: { width: w, height: h } } = this;
    const now = this.painting();
    if (now.changed !== false || !this.taken) { this.#take(this.tex.uShot, now.shot); this.#take(this.tex.uOver, now.over); this.taken = true; }
    this.#take(this.tex.uStrokes, now.strokes);
    const { cam } = now;
    coat.uInk.value = now.ink ?? 1;
    coat.uShotAt.value.set(0.5 + ((bend.x - cam.x) * cam.s) / w, 0.5 - ((bend.y - cam.y) * cam.s) / h, cam.s / w, -cam.s / h);
  }
  #layBoard() {
    const { canvas, cam, w, h } = this.board();
    this.#take(this.tex.uBoard, canvas);
    this.coat.uBoardAt.value.set(0.5 + ((this.bend.x - cam.x) * cam.s) / w, 0.5 - ((this.bend.y - cam.y) * cam.s) / h, cam.s / w, -cam.s / h);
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
  #aim(camera) {
    const { bend, skies } = this;
    this.cam = { ...camera };
    bend.hold(camera.x, camera.y);
    const m = new this.T.Matrix4().makeBasis(...[bend.east, bend.north, bend.out].map((v) => new this.T.Vector3(...v)));
    this.a = { q: new this.T.Quaternion().setFromRotationMatrix(m), at: bend.foot, size: camera.s / bend.deg, fov: FOV, scale: 0.02, guides: 0, sky: 0, round: 0, bend: new this.T.Quaternion(), hold: 1, inset: [0, 0, 0, 0] };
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
    this.through = this.bare || this.painting().alive ? soft(0.0, 0.05, p) : 1; // over the flat picture it comes and goes like a breath: both show the same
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
      this.#layBoard();
      this.taken = false;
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
      if (camera) { this.#aim(camera); this.#layBoard(); this.taken = false; }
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
  // does the painting have to be drawn under or into this picture?
  get needsPainting() { return this.p < 1 && (!this.shown || this.covered !== false); }

  // a place of the map on the screen, on the sheet, half bent or on the ball: [x, y], or null when it is behind
  spot(lat, lon) {
    if (!this.skies?.now) return null;
    if (this.bend.k >= 1) return this.skies.onGround(lat, lon);
    return this.skies.spot(this.bend.at(lon, mercY(lat)));
  }

  // ---- one picture
  draw(dt) {
    const { skies } = this;
    if (!skies || this.dead) return;
    if (this.fading) return;
    if (this.moving) {
      const way = this.to ? 1 : -1;
      this.speed = clamp(this.speed + way * dt / 0.16, -1, 1); // turned back midway it slows, stands and comes back
      this.p = clamp(this.p + (this.speed * Math.min(dt, 0.05)) / LONG, 0, 1);
      if (this.p === 1 - this.to) this.speed = way;
      const there = this.p === this.to;
      this.#way(this.p);
      if (this.covered) this.#lay();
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
    this.taken = false;
    this.#layBoard();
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
