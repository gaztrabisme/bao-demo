// The satellite scene itself: what is in it, where the eye stands, and one picture of it when asked. Nothing here
// knows about the page; stage.js decides when to draw.
import {
  WebGLRenderer, Scene, Group, PerspectiveCamera, Mesh, Points, BufferGeometry, Float32BufferAttribute, SphereGeometry,
  DataTexture, Vector2, Vector3, Vector4, Matrix3, Matrix4, Quaternion, RedFormat, UnsignedByteType, LinearFilter, LinearMipmapLinearFilter,
} from '../vendor/three.min.js';
import { earthInk, groundInk, layInk, lineInk, markInk, metalInk, ribbon } from './stage-ink.js';
import { DEG, HIMAWARI, ORBIT, add, cross, dot, mix, onOrbit, place, size, starAt, sun as sunAt, unit, up } from './stage-geo.js';
import { around, build, hidden, mouth } from './stage-model.js';
import { inside, outline } from './stage-names.js';

const RAD = Math.PI / 180;
const EGG = [244, 234, 213];
const DIM = [223, 205, 171];
const SILVER = [159, 178, 160]; // tarnished silver leaf
const GOLD = [240, 191, 91];
const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ORBIT_LIFT = -0.012; // the orbit is drawn this much deeper than it lies, so that it passes behind the body
const METRE = 0.002; // the least size of a metre close up, in Earth radii
const FACING = 52; // the opening pose: so many degrees off the axis on which the camera looks at the Earth
const APART = [112, 98]; // and then the eye sees the satellite and the Earth so many degrees apart: on a tall stage, on a wide one

export class Skies {
  constructor(canvas, gl, { disk, calm }) {
    this.canvas = canvas;
    this.renderer = new WebGLRenderer({ canvas, context: gl, antialias: true });
    this.renderer.setClearColor(0x120a07, 1);
    this.camera = new PerspectiveCamera(30, 1, 0.01, 160);
    this.scene = new Scene();
    this.calm = calm; // () -> does the reader want no movement?
    this.disk = disk;
    this.frames = 0;
    this.view = 'near';
    this.turn = { overview: [0, 0, 1], near: [180 - FACING, 8, 1] }; // what the reader has turned: two angles and how near
    this.first = { overview: [0, 0, 1], near: [180 - FACING, 8, 1] }; // the opening poses
    this.aim = { at: null, k: 0 }; // the part the eye goes to when it comes nearer
    this.inset = [0, 0, 0, 0]; // what the page has laid over the picture: top, right, bottom, left, in css px
    this.corner = null; // the upper left corner, taken by the title and the buttons: its right and its lower edge
    this.room = this.inset;
    this.band = new Float32Array(32);
    this.scan = null;
    this.flight = null;

    this.satLon = disk.lon0;
    this.sat = onOrbit(this.satLon, disk.h);
    const out = unit(this.sat);
    this.axes = { x: [-Math.sin(this.satLon * RAD), 0, -Math.cos(this.satLon * RAD)], y: [0, -1, 0], z: out.map((v) => -v) }; // east, south, to the Earth

    this.shared = {
      uDisk: { value: null }, uLut: { value: null }, uHas: { value: 0 }, uFlat: { value: disk.flat },
      uScan: { value: new Vector4(disk.kx, disk.ky, disk.cx, disk.cy) }, uGrid: { value: new Vector3(disk.step, disk.size, disk.h) },
      uTurn: { value: new Vector2(Math.cos(this.satLon * RAD), Math.sin(this.satLon * RAD)) }, uSat: { value: new Vector3(...this.sat) },
      uView: { value: new Vector2(1, 1) }, uDpr: { value: 1 }, uEye: { value: new Vector3() },
      uRound: { value: 0 }, uBands: { value: 0 }, uRim: { value: Math.asin(1 / disk.h) }, uBand: { value: this.band },
    };
    const sheet = new BufferGeometry();
    sheet.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.groundInk = groundInk(this.shared);
    this.ground = Object.assign(new Mesh(sheet, this.groundInk), { frustumCulled: false, renderOrder: -9 });
    this.scene.add(this.ground);
    this.earth = earthInk(this.shared);
    this.scene.add(new Mesh(new SphereGeometry(1.0002, 192, 128).scale(1, disk.flat, 1), this.earth));
    this.guides = new Group(); // orbit, distances, names: only in the wide view
    this.sky = new Group(); // stars: only from the satellite
    this.near = new Group(); // the satellite
    this.scene.add(this.guides, this.sky, this.near);
    this.#orbit();
  }

  #line(runs, look, to = this.scene) { const m = ribbon(runs, lineInk(this.shared, look)); m.runs = runs; to.add(m); return m; }

  #orbit() {
    const ring = Array.from({ length: 721 }, (_, i) => onOrbit(this.satLon + i / 2, this.disk.h));
    this.#line([ring], { color: SILVER, wide: 1.5, alpha: 0.95, fade: [30, 48], lift: ORBIT_LIFT }, this.guides);
    const ticks = [];
    for (let i = 0; i < 360; i += 5) ticks.push([onOrbit(i, this.disk.h), onOrbit(i, this.disk.h + (i % 30 ? 0.09 : 0.2))]);
    this.#line(ticks, { color: SILVER, wide: 1, alpha: 0.75, fade: [30, 48] }, this.guides);
    // straight down from the satellite, with a stroke at each Earth radius
    const out = unit(this.sat);
    this.#line([[out, this.sat]], { color: DIM, wide: 1, alpha: 0.75 }, this.guides);
    const mark = [];
    for (let r = 2; r < this.disk.h; r++) mark.push([add(out.map((v) => v * r), [0, 1, 0], -0.07), add(out.map((v) => v * r), [0, 1, 0], 0.07)]);
    this.#line(mark, { color: DIM, wide: 1.2, alpha: 0.9 }, this.guides);
    // the edge of what the satellite can see
    const edge = [];
    const c = 1 / this.disk.h;
    for (let i = 0; i <= 240; i++) {
      const a = i * 1.5 * RAD;
      const s = Math.sqrt(1 - c * c);
      const n = add(add(out.map((v) => v * c), this.axes.x, s * Math.cos(a)), [0, 1, 0], s * Math.sin(a));
      edge.push([n[0] * 1.002, n[1] * this.disk.flat * 1.002, n[2] * 1.002]);
    }
    this.edge = this.#line([edge], { color: EGG, wide: 1.1, alpha: 0.75, dash: 0.05, lift: 0.0002 }, this.guides);
  }

  setCoast(rings) {
    const runs = [];
    for (const r of rings) {
      let run = [];
      const cutOff = () => { if (run.length > 1) runs.push(run); run = []; };
      for (let i = 0; i <= r.length; i += 2) {
        const [lon, lat] = i < r.length ? [r[i], r[i + 1]] : [r[0], r[1]];
        const before = i ? [r[i - 2], r[i - 1]] : null;
        // where the flat map was cut there is no coast
        if (before && ((Math.abs(lon) > 179.9 && Math.abs(before[0]) > 179.9) || (lat < -89 && before[1] < -89) || Math.abs(lon - before[0]) > 180)) cutOff();
        run.push(place(lat, lon, 0.0012));
      }
      cutOff();
    }
    this.coast = this.#line(runs, { color: EGG, wide: 0.9, alpha: 0.55, coast: true, lift: 0.00002 });
  }

  // The newest picture: bytes of the disk, and the colour of each byte.
  setDisk(id, bytes, table) {
    const { size: n } = this.disk;
    const t = new DataTexture(bytes, n, n, RedFormat, UnsignedByteType);
    Object.assign(t, { minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, unpackAlignment: 1, needsUpdate: true });
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const lut = new DataTexture(new Uint8Array(table), 256, 1);
    Object.assign(lut, { minFilter: LinearFilter, magFilter: LinearFilter, needsUpdate: true });
    this.shared.uDisk.value = t;
    this.shared.uLut.value = lut;
    this.shared.uHas.value = 1;
    this.id = id;
  }

  setHome(home) {
    this.home = home;
    for (const m of this.homeLines ?? []) { this.guides.remove(m); m.geometry.dispose(); m.material.dispose(); }
    const here = place(home.lat, home.lon, 0.002);
    const n = up(home.lat, home.lon);
    const way = unit(add(this.sat, here, -1));
    const angle = Math.acos(dot(way, n));
    const arc = Array.from({ length: 25 }, (_, i) => { // from straight up to the satellite
      const t = i / 24;
      return add(here, unit(mix(n, way, Math.sin(t * angle) / (Math.sin(t * angle) + Math.sin((1 - t) * angle)))), 0.55);
    });
    this.homeLines = [
      this.#line([[here, this.sat]], { color: GOLD, wide: 1.8, alpha: 0.95 }, this.guides),
      this.#line([[here, add(here, n, 0.8)]], { color: GOLD, wide: 1.2, alpha: 0.9, dash: 0.07 }, this.guides),
      this.#line([arc], { color: GOLD, wide: 1.2, alpha: 0.9 }, this.guides),
    ];
    this.points = { home: here, plumb: add(here, n, 0.8), arc: arc[12], half: mix(here, this.sat, 0.5), down: mix(unit(this.sat), this.sat, 0.5) };
    this.#marks();
  }

  #marks() {
    for (const m of [this.dots, this.homeDot]) if (m) { m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); }
    this.dots = this.#points([[onOrbit(HIMAWARI, ORBIT), 9, SILVER, 0]], this.guides);
    this.homeDot = this.#points([[place(this.home.lat, this.home.lon, 0.002), 10, GOLD, 1]], this.scene);
    this.homeDot.material.depthTest = false; // it lies flat on the ground: only the far side of the Earth hides it
  }

  #points(list, to) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(list.flatMap((p) => p[0]), 3));
    g.setAttribute('aSize', new Float32BufferAttribute(list.map((p) => p[1]), 1));
    g.setAttribute('aLook', new Float32BufferAttribute(list.flatMap((p) => [...p[2].map((v) => v / 255), p[3]]), 4));
    const m = Object.assign(new Points(g, markInk(this.shared)), { frustumCulled: false, renderOrder: 5 });
    to.add(m);
    return m;
  }

  // The sky and the sun at the moment of the picture.
  setMoment(date, stars) {
    this.stars = stars.map((s) => ({ ...s, at: add(this.sat, starAt(s.ra, s.dec, date), 40) }));
    if (this.stars.length) this.#points(this.stars.map((s) => [s.at, s.name ? 6 : 4, EGG, 0]), this.sky);
    const day = sunAt(date);
    const s = [this.axes.x, this.axes.y, this.axes.z].map((a) => dot(a, day.dir)); // in the satellite's own axes
    // the wing is turned towards the sun round its north-south axis; its cells are the side away from the Earth at 0
    // The opening pose stands on the side the sun is on, a little north or south of the middle, whichever is brighter.
    const side = s[0] >= 0 ? 1 : -1;
    const open = [side > 0 ? 180 - FACING : FACING - 180, s[1] > 0.12 ? -10 : 12, 1];
    this.first.near = open;
    this.side = side;
    if (!this.turnedNear) this.turn.near = [...open];
    const model = build(Math.atan2(-s[0], -s[2]), unit(add(around(open[0], open[1]), [0, 0, 1])));
    this.model = model;
    model.anchors.ami.from = [open[0] + 5 * side, open[1]]; // from here the mirror shows the Earth
    const once = (list) => [...new Map(list.map((q) => [q.map((v) => v.toFixed(3)).join(), q])).values()];
    this.lumps = model.solids.filter((x) => !x.inner && x.faces.length < 40).map((x) => once(x.faces.flatMap((f) => f.pts))); // each solid by its corners, for its outline on the canvas
    this.corners = once(this.lumps.flat());
    this.posed = null;
    this.lit = dot(day.dir, this.axes.z) < Math.sqrt(1 - 1 / this.disk.h ** 2); // else the Earth stands before the sun
    this.sun = s;
    this.sunny = day.dir;

    const [pos, nor, tint, cut, span] = [[], [], [], [], []];
    const edges = new Map();
    const draw = (kind, a, b) => { if (!edges.has(kind)) edges.set(kind, []); edges.get(kind).push([a, b]); };
    for (const solid of model.solids) {
      for (const f of solid.faces) {
        const at = f.pts.map((p) => [dot(add(p, f.pts[0], -1), f.u), dot(add(p, f.pts[0], -1), f.v)]);
        const low = [0, 1].map((i) => Math.min(...at.map((p) => p[i])));
        const high = [0, 1].map((i) => Math.max(...at.map((p) => p[i])));
        const own = (f.n[0] * 3 + f.n[1] * 5 + f.n[2] * 7 + f.pts[0][1]) % 11; // no two faces carry the same pieces
        for (let i = 2; i < f.pts.length; i++) {
          for (const k of [0, i - 1, i]) {
            pos.push(...f.pts[k]); nor.push(...f.n); tint.push(...(f.tint ?? solid.tint).map((v) => v / 255));
            cut.push(at[k][0] - low[0], at[k][1] - low[1], f.skin ?? solid.skin, own); span.push(high[0] - low[0], high[1] - low[1]);
          }
        }
      }
      for (const e of solid.edges) draw(solid.part === 'body' || solid.part === 'wing' || solid.part === 'ami' ? 'strong' : 'fine', e.a, e.b);
      for (const e of solid.marks) draw(e.thin ? 'cell' : 'fine', e.a, e.b);
    }
    const g = new BufferGeometry();
    for (const [name, list, n] of [['position', pos, 3], ['normal', nor, 3], ['aTint', tint, 3], ['aCut', cut, 4], ['aSize', span, 2]]) g.setAttribute(name, new Float32BufferAttribute(list, n));
    const ink = metalInk(this.shared, {
      uSun: { value: new Vector3(...s) }, uLit: { value: this.lit ? 1 : 0.12 }, uFull: { value: (1 - s[2]) / 2 }, // how much of the lit half of the Earth it has before it
      uFrom: { value: new Vector3() }, uGlass: { value: new Vector3(...model.eye.centre) }, uMouth: { value: new Vector4(mouth.x, mouth.y, mouth.front, 0) }, uAxes: { value: new Matrix3() },
    });
    this.skin = ink;
    this.near.add(Object.assign(new Mesh(g, ink), { frustumCulled: false }));
    for (const [kind, look] of [['cell', { color: EGG, wide: 0.7, alpha: 0.3 }], ['fine', { color: EGG, wide: 0.9, alpha: 0.62 }], ['strong', { color: EGG, wide: 1.2, alpha: 0.9 }]]) {
      this.#line(edges.get(kind), look, this.near);
    }
    const { x, y, z } = this.axes;
    this.near.matrixAutoUpdate = false;
    this.basis = new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z));
    ink.uniforms.uAxes.value.setFromMatrix4(this.basis);
  }

  thin(share) { // fewer dots while it moves, for a computer that draws slowly
    const dpr = this.dpr * share;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.shared.uView.value.set(this.width * dpr, this.height * dpr);
    this.shared.uDpr.value = dpr;
  }
  #layGround() {
    const { width: w, height: h } = this.renderer.domElement;
    const others = this.scene.children.filter((m) => m !== this.ground && m.visible);
    for (const m of others) m.visible = false;
    this.ground.material = this.groundInk;
    this.renderer.render(this.scene, this.camera);
    const dots = new Uint8Array(w * h * 4);
    const gl = this.renderer.getContext();
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, dots);
    for (const m of others) m.visible = true;
    this.laid?.uniforms.uPicture.value.dispose();
    this.laid?.dispose();
    const picture = new DataTexture(dots, w, h);
    picture.minFilter = picture.magFilter = LinearFilter;
    picture.needsUpdate = true;
    this.laid = this.ground.material = layInk(picture);
  }
  resize(width, height, dpr) {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.thin(1);
    this.#layGround();
    this.now = null;
  }

  // ---- where the eye stands: {eye, right, up, fov, scale of the satellite, what is shown}
  #stand(view) {
    const { x: east, z: down } = this.axes;
    const out = down.map((v) => -v);
    const [top, right, bottom, left] = this.inset;
    const wide = Math.max(60, this.width - left - right) / Math.max(60, this.height - top - bottom);
    if (view === 'seen') {
      // as the satellite sees it: the Earth is 17.4 degrees across and fills the height, or the width of a narrow screen
      const half = Math.atan(1 / Math.sqrt(this.disk.h ** 2 - 1) / 0.965 / Math.min(1, wide)) * DEG;
      return { eye: this.sat, q: this.#looking(down, [0, 1, 0], 0), fov: half * 2, scale: METRE * 1e-3, sky: 1, guides: 0, round: 0, bend: new Quaternion(), hold: 1 };
    }
    if (view === 'near') return this.#close(wide);
    // the wide view: the eye is placed so that the Earth, the satellite and Himawari-9 just fit
    const [az, el, zoom] = this.turn.overview;
    const near = this.big; // asked for by the living map: the Earth as large as it can be, the orbit may leave the picture; one pose for every shape of the room, which changes with the words
    const slim = !near && wide < 1.15;
    const a = (this.satLon - (near ? 8 : slim ? 31 : 41) + az) * RAD;
    const e = ((near ? -13 : slim ? 22 : -8) + el) * RAD;
    const to = [Math.cos(e) * Math.cos(a), Math.sin(e), -Math.cos(e) * Math.sin(a)];
    const q = this.#looking(to.map((v) => -v), [0, 1, 0], slim ? 48 : 0);
    const [r, u] = [[1, 0, 0], [0, 1, 0]].map((v) => new Vector3(...v).applyQuaternion(q).toArray());
    const fov = 11; // from far off, else the Earth, which is the farther one, would be small
    const ty = Math.tan((fov / 2) * RAD);
    const tx = ty * wide;
    const pad = slim ? [0.9, 0.92] : [0.84, 0.97];
    const ball = Array.from({ length: 12 }, (_, i) => add(add([0, 0, 0], r, 1.02 * Math.cos(i / 6 * Math.PI)), u, 1.02 * Math.sin(i / 6 * Math.PI)));
    // On a wide stage the whole height of the orbit is kept clear of the title and the buttons, wherever it is cut off.
    const level = unit([to[0], 0, to[2]]);
    const loop = slim || near ? [] : [1, -1].map((v) => level.map((x) => x * v * this.disk.h)); // its nearest and its farthest point
    const scale = slim ? 0.105 : 0.075;
    const drawn = (this.corners ?? []).map((p) => [0, 1, 2].map((i) => this.sat[i] + scale * (east[i] * p[0] + this.axes.y[i] * p[1] + down[i] * p[2])));
    const things = [...ball, ...loop, ...drawn, add(this.sat, u, slim ? 0.45 : 0.19), add(this.sat, u, -0.45), add(this.sat, r, 0.3), onOrbit(HIMAWARI)];
    let middle = this.sat.map((v) => v * 0.45);
    let far = 36;
    for (let i = 0; i < 24; i++) {
      const eye = add(middle, to, far);
      let [l, rr, b, t] = [9, -9, 9, -9];
      for (const p of things) {
        const v = add(p, eye, -1);
        const depth = -dot(v, to);
        const [px, py] = [dot(v, r) / depth / tx, dot(v, u) / depth / ty];
        l = Math.min(l, px); rr = Math.max(rr, px); b = Math.min(b, py); t = Math.max(t, py);
      }
      middle = add(add(middle, r, ((l + rr) / 2) * tx * far * 0.8), u, ((b + t) / 2) * ty * far * 0.8);
      far *= clamp(Math.max((rr - l) / 2 / pad[0], (t - b) / 2 / pad[1]), 0.7, 1.4) ** 0.8;
    }
    // coming nearer, only so far that the satellite does not run under the title or the buttons
    const stays = (z) => { const eye = add(middle, to, far * z); return drawn.every((p) => { const v = add(p, eye, -1); return Math.abs(dot(v, u)) < -dot(v, to) * ty; }); };
    let nearer = zoom;
    if (zoom < 1 && !stays(zoom)) {
      let [bad, good] = [zoom, 1];
      for (let i = 0; i < 8; i++) { const z = (bad + good) / 2; if (stays(z)) good = z; else bad = z; }
      nearer = good;
    }
    return { eye: add(middle, to, far * nearer), q, fov, scale, sky: 0, guides: 1, round: 1, bend: new Quaternion(), hold: 1 };
  }

  // ---- the close view. The sizes are not the true ones, the directions are: the camera points at the Earth, the sun
  // shines from where it stood. Seen from beside the satellite the Earth hangs about 100 degrees away, too far for one picture,
  // so the two are drawn nearer together: the satellite is swung round the eye towards the Earth (`bend`), which
  // changes nothing in how either of them looks.
  #fit(pose, roll, wide, zoom = 1) { // -> the eye's distance and aim, in metres, so that the satellite fills its part of the picture
    const d = around(pose[0], pose[1]);
    const x0 = unit(cross([0, -1, 0], d));
    const y0 = cross(d, x0);
    const [c, s] = [Math.cos(roll * RAD), Math.sin(roll * RAD)];
    const r = add(x0.map((v) => v * c), y0, s);
    const u = add(y0.map((v) => v * c), x0, -s);
    const flat = smooth(clamp((wide - 1) / 0.5, 0, 1)); // 0 on a tall picture, 1 on a wide one
    const between = (tall, broad) => tall + (broad - tall) * flat;
    const fov = between(32, 26);
    const ty = Math.tan((fov / 2) * RAD);
    const tx = ty * wide;
    const [top, right, bottom, left] = this.inset;
    const half = [Math.max(60, this.width - left - right) / 2, Math.max(60, this.height - top - bottom) / 2];
    // The title and the buttons stand in the upper left corner. How far must the satellite move, to the right and down,
    // to come clear of it? Negative: so much is to spare.
    const edge = this.corner && [this.corner[0] - left - half[0], half[1] - (this.corner[1] - top)]; // px from the middle, up is plus
    const way = [0.78, -0.62];
    const seen = (middle, far) => this.corners.map((p) => {
      const v = add(p, add(middle, d, far), -1);
      const depth = Math.max(0.4, -dot(v, d));
      return [(dot(v, r) / depth / tx) * half[0], (dot(v, u) / depth / ty) * half[1]];
    });
    const short = (spots) => {
      if (!edge) return -1e3;
      const hull = outline(spots);
      const lack = ([x, y]) => Math.min((edge[0] - x) / way[0], (edge[1] - y) / way[1]);
      return Math.max(...hull.map((p, i) => {
        const q = hull[(i + 1) % hull.length];
        // on a side of the outline the worst point is an end, or where both lacks are the same
        const [a, b] = [p, q].map(([x, y]) => (edge[0] - x) / way[0] - (edge[1] - y) / way[1]);
        const t = a * b < 0 ? a / (a - b) : 0;
        return Math.max(lack(p), lack([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]));
      }));
    };
    const at = [between(-0.26, -0.3) * r[2], between(-0.36, -0.1) * u[2]]; // it leaves the side free on which the Earth hangs
    const fill = [between(0.84, 0.62), between(0.66, 0.9)];
    let middle = [0, 2.4, 0];
    let far = 26;
    let push = 0;
    for (let i = 0; i < 18; i++) {
      const spots = seen(middle, far);
      const [xs, ys] = [0, 1].map((k) => spots.map((p) => p[k] / half[k]));
      const [l, rr, b, t] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      push = Math.max(0, push + 0.7 * short(spots.map(([x, y]) => [x - ((l + rr) / 2 - to(0)) * half[0], y - ((b + t) / 2 - to(1)) * half[1]])));
      const goal = [to(0), to(1)];
      middle = add(add(middle, r, ((l + rr) / 2 - goal[0]) * tx * far * 0.8), u, ((b + t) / 2 - goal[1]) * ty * far * 0.8);
      const room = [0, 1].map((k) => Math.max(0.25, Math.min(fill[k], 0.97 - Math.abs(goal[k]))));
      far *= clamp(Math.max((rr - l) / 2 / room[0], (t - b) / 2 / room[1]), 0.6, 1.6) ** 0.8;
    }
    function to(k) { return at[k] + (push * way[k]) / half[k]; }
    const aside = (m, away) => { // the last px: what is deeper moves less than the middle, so it takes a few steps
      let moved = false;
      for (let i = 0; i < 6; i++) {
        const more = short(seen(m, away)) + 2;
        if (more <= 0) break;
        moved = true;
        m = add(add(m, r, ((-more * way[0]) / half[0]) * tx * away * 1.1), u, ((-more * way[1]) / half[1]) * ty * away * 1.1);
      }
      return { m, moved };
    };
    middle = aside(middle, far).m;
    // Coming nearer, the eye goes to the part that was asked for, else to the camera while that can be seen. It comes
    // only so near that the satellite can still keep clear of the title.
    if (zoom < 1) {
      const eye = this.model.eye.centre;
      const goal = this.aim.at ? mix(eye, this.aim.at, this.aim.k) : eye;
      const nearer = (z) => {
        const k = clamp((1 - z) / 0.5, 0, 1) * Math.max(this.aim.k, clamp(d[2] * 2, 0, 1));
        const { m, moved } = aside(mix(middle, goal, k), far * z);
        const depth = -dot(add(goal, add(m, d, far * z), -1), d);
        const on = [dot(add(goal, m, -1), r) / depth / tx, dot(add(goal, m, -1), u) / depth / ty];
        return { ok: !moved || (Math.abs(on[0]) < 0.62 && Math.abs(on[1]) < 0.5), m, z };
      };
      let best = nearer(zoom);
      if (!best.ok) {
        let [bad, good] = [zoom, 1];
        for (let i = 0; i < 9; i++) { const z = (bad + good) / 2; if (nearer(z).ok) good = z; else bad = z; }
        best = nearer(good);
      }
      return { d, r, u, fov, tx, ty, flat, middle: best.m, far: far * best.z, zoom: best.z };
    }
    return { d, r, u, fov, tx, ty, flat, middle, far: far * zoom, zoom };
  }

  // How the picture is composed: the turn of the whole of it, and how far from the satellite the Earth is drawn. Worked
  // out on the opening pose: the Earth is large, and the edge of the stage cuts off the side the satellite cannot see.
  #compose(wide) {
    const key = [wide, this.width, this.height, this.corner, this.side, this.inset].join();
    if (this.posed?.key === key) return this.posed;
    const pose = this.first.near;
    const side = this.side ?? 1;
    let roll = 0;
    let shown = 0.5;
    for (let i = 0; i < 7; i++) {
      const f = this.#fit(pose, roll, wide);
      const depth = dot(add(f.middle, f.d, f.far), f.d);
      const a = [-dot(f.middle, f.r) / depth, -dot(f.middle, f.u) / depth]; // the satellite on the picture's plane
      const { eye } = this.#eye(f);
      const rim = Math.tan(Math.asin(clamp(1 / size(eye), 0, 0.5)));
      const ceiling = this.corner ? f.ty * (1 - (2 * (this.corner[1] - this.inset[0])) / (this.height - this.inset[0] - this.inset[2])) - 1.32 * rim : 0; // on the left the Earth stays under the title
      const t = mix([side * (f.tx - (side > 0 ? 0.42 : 0.62) * rim), -f.ty + 0.05 * rim], side > 0 ? [f.tx - 0.5 * rim, 0.14 * f.ty] : [-f.tx + 0.55 * rim, Math.min(-0.2 * f.ty, ceiling)], f.flat);
      const want = Math.atan2(t[1] - a[1], t[0] - a[0]);
      const is = Math.atan2(f.u[2], f.r[2]);
      roll += ((((is - want) / RAD + 540) % 360) - 180);
      shown = Math.acos(clamp(dot(unit([...a, 1]), unit([...t, 1])), -1, 1));
    }
    this.posed = { key, roll, shown };
    return this.posed;
  }
  #eye({ d, middle, far, zoom, flat }) { // -> where the eye truly stands, and how large the satellite is drawn for that
    const world = (p) => [0, 1, 2].map((i) => this.axes.x[i] * p[0] + this.axes.y[i] * p[1] + this.axes.z[i] * p[2]);
    const a = Math.acos(clamp(d[2], -1, 1)) * DEG;
    const sum0 = FACING + APART[0] + (APART[1] - APART[0]) * flat;
    const sum = sum0 + (180.5 - sum0) * smooth(clamp((a - FACING) / 72, 0, 1));
    const reach = sum < 180 ? ((this.disk.h * Math.sin(sum * RAD)) / Math.sin((sum - a) * RAD)) * smooth(clamp((a - 8) / 32, 0, 1)) : 0; // from in front of the camera the Earth is behind the reader
    const scale = clamp((reach / far) * zoom ** 0.62, METRE, 1.3);
    return { eye: add(add(this.sat, world(middle), scale), world(d), far * scale), scale };
  }
  #close(wide) {
    const { roll, shown } = this.#compose(wide);
    const [az, el, zoom] = this.turn.near;
    const f = this.#fit([az, el], roll, wide, zoom);
    const { eye, scale } = this.#eye(f);
    const world = [0, 1, 2].map((i) => this.axes.x[i] * f.d[0] + this.axes.y[i] * f.d[1] + this.axes.z[i] * f.d[2]);
    const [toSat, toEarth] = [unit(add(this.sat, eye, -1)), unit(eye.map((v) => -v))];
    const apart = Math.acos(clamp(dot(toSat, toEarth), -1, 1));
    const turn = cross(toSat, toEarth);
    const bend = new Quaternion();
    if (size(turn) > 1e-5) bend.setFromAxisAngle(new Vector3(...unit(turn)), apart * (1 - Math.min(0.95, shown / ((APART[0] + (APART[1] - APART[0]) * f.flat) * RAD))));
    const reach = size(add(eye, this.sat, -1));
    return {
      eye, q: bend.clone().multiply(this.#looking(world.map((v) => -v), [0, 1, 0], roll)), fov: f.fov, scale, sky: 0, guides: 0, round: 1, bend,
      hold: Math.min(1, (0.8 * (size(eye) - 1)) / (reach + 9 * scale)), // drawn smaller and nearer by the same share, the satellite is always before the Earth
    };
  }

  #looking(way, north, roll) { // the eye's own axes: x right, y up, z back
    const z = way.map((v) => -v);
    const x = unit(cross(north, z));
    const y = cross(z, x);
    const m = new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z));
    return new Quaternion().setFromRotationMatrix(m).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll * RAD));
  }

  // ---- moving from one place to another. The clock is the scene's own, so a hidden page simply waits.
  go(view, cut = false) {
    const from = this.now ?? this.#stand(this.view);
    this.view = view;
    if (cut || this.calm()) { this.flight = null; this.now = null; return; }
    this.flight = { from, t: 0, long: 1.5 };
  }

  moved(view, da, de, zoom) { // the reader turns the scene
    const s = this.turn[view];
    if (view === 'near') this.turnedNear = true;
    if (this.flight?.spin) { this.flight = null; this.now = null; }
    s[0] = view === 'near' ? (s[0] + da + 540) % 360 - 180 : clamp(s[0] + da, -75, 75);
    s[1] = view === 'near' ? clamp(s[1] + de, -80, 80) : clamp(s[1] + de, -35, 55);
    s[2] = clamp(s[2] * zoom, view === 'near' ? 0.22 : 0.5, view === 'near' ? 1.5 : 1.25);
    if (!this.flight) this.now = null;
  }

  // Turn by the shorter way round, to a part of the satellite or back to the opening pose.
  face(from, zoom, at) { this.turnedNear = true; this.#spin('near', [...from, zoom], { at, k: 1 }); }
  reopen(view) { if (view === 'seen') return; this.#spin(view, this.first[view], { at: this.aim.at, k: 0 }); }
  #spin(view, to, aim) {
    const a = [...this.turn[view]];
    const da = ((to[0] - a[0] + 540) % 360) - 180;
    const was = { at: this.aim.at ?? aim.at, k: this.aim.k };
    if (this.view !== view || this.calm()) {
      this.turn[view] = [...to];
      if (view === 'near') this.aim = aim;
      if (this.view !== view) this.go(view); else { this.flight = null; this.now = null; }
      return;
    }
    this.flight = { spin: { a, d: [da, to[1] - a[1], Math.log(to[2] / a[2])] }, was, aim, t: 0, long: 0.55 + Math.abs(da) / 170 };
  }

  // The page lays something over the picture, or takes it away: the scene moves aside.
  setRoom(room, corner = null) { this.room = room; if (String(corner) !== String(this.corner)) { this.corner = corner; if (!this.flight) this.now = null; } if (this.calm() || !this.frames) { this.inset = room; if (!this.flight) this.now = null; } }

  // One scan. Its notes give the first and the last moment and the number of strips, not their order: so the strips
  // come in out of order, on purpose.
  startScan(strips) {
    const order = Array.from({ length: strips }, (_, i) => (i * 7 + 4) % strips);
    this.scan = { t: 0, strips, order: new Set(order).size === strips ? order : order.map((_, i) => i), done: 0 };
    this.shared.uBands.value = strips;
    this.band.fill(this.calm() ? 1 : 0);
    if (this.calm()) this.scan = { ...this.scan, t: 1, done: strips };
  }
  stopScan() { this.scan = null; this.shared.uBands.value = 0; }
  #sweep(dt) {
    const s = this.scan;
    if (!s || s.t >= 1) return false;
    s.t = Math.min(1, s.t + dt / 9.5); // nine minutes in nine and a half seconds
    s.done = 0;
    s.order.forEach((strip, i) => { const k = clamp((s.t * s.strips - i) * 1.1, 0, 1); this.band[strip] = k; if (k >= 0.9) s.done++; });
    if (s.t >= 1) { this.band.fill(1); s.done = s.strips; }
    return true;
  }

  step(dt) { // -> does it go on moving?
    let more = this.#sweep(dt);
    const gap = Math.max(...this.room.map((v, i) => Math.abs(v - this.inset[i])));
    if (gap > 0) {
      const k = gap < 0.6 ? 1 : 1 - Math.exp(-dt * 9);
      this.inset = this.inset.map((v, i) => v + (this.room[i] - v) * k);
      if (!this.flight) this.now = null;
      more = true;
    }
    const f = this.flight;
    if (!f) return more;
    f.t = Math.min(1, f.t + dt / f.long);
    const k = smooth(f.t);
    if (f.spin) {
      const { a, d } = f.spin;
      this.turn[this.view] = [((a[0] + d[0] * k + 540) % 360) - 180, a[1] + d[1] * k, a[2] * Math.exp(d[2] * k)];
      if (this.view === 'near') this.aim = { at: f.was.at && f.aim.at ? mix(f.was.at, f.aim.at, k) : f.aim.at, k: f.was.k + (f.aim.k - f.was.k) * k };
      this.now = null;
      if (f.t >= 1) this.flight = null;
      return true;
    }
    if (f.t >= 1) { this.flight = null; this.now = null; return true; }
    const [a, b] = [f.from, this.#stand(this.view)];
    const [va, vb] = [add(a.eye, this.sat, -1), add(b.eye, this.sat, -1)];
    const [la, lb] = [Math.max(size(va), 1e-3), Math.max(size(vb), 1e-3)];
    const [da, db] = [size(va) > 1e-6 ? unit(va) : unit(vb), size(vb) > 1e-6 ? unit(vb) : unit(va)];
    const far = Math.exp(Math.log(la) + (Math.log(lb) - Math.log(la)) * k);
    const way = unit(add(mix(da, db, k), [0, 1, 0], 0.25 * Math.sin(k * Math.PI) * (dot(da, db) < -0.5 ? 1 : 0)));
    const late = clamp(k * 1.6 - 0.6, 0, 1);
    this.now = {
      eye: add(this.sat, way, far), q: a.q.clone().slerp(b.q, k), fov: a.fov + (b.fov - a.fov) * k,
      scale: Math.exp(Math.log(a.scale) + (Math.log(b.scale) - Math.log(a.scale)) * k),
      sky: b.sky ? late : a.sky * (1 - Math.min(1, k * 3)), guides: b.guides ? late : a.guides * (1 - Math.min(1, k * 2.4)), round: a.round + (b.round - a.round) * k,
      bend: a.bend.clone().slerp(b.bend, k), hold: a.hold + (b.hold - a.hold) * k,
    };
    return true;
  }

  lay() { // the camera alone, as `now` has it: from here on spot() answers for it
    const s = (this.now ??= this.#stand(this.view));
    const c = this.camera;
    c.position.set(...s.eye);
    c.quaternion.copy(s.q);
    c.fov = s.fov;
    const [top, right, bottom, left] = this.inset;
    const [w, h] = [Math.max(60, this.width - left - right), Math.max(60, this.height - top - bottom)];
    c.aspect = w / h;
    c.setViewOffset(w, h, -left, -top, this.width, this.height); // the scene is composed for what is left free; the picture goes on under the rest
    const toSat = size(add(s.eye, this.sat, -1));
    c.near = clamp(toSat * s.hold * 0.05, 0.002, 1);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    return s;
  }
  draw() {
    const s = this.lay();
    const c = this.camera;
    this.shared.uEye.value.set(...s.eye);
    if (this.coast) this.coast.material.uniforms.uWide.value = 0.9 * clamp((this.ball()?.r ?? 200) / 200, 0.55, 1); // a small Earth is not drowned in its coasts
    this.shared.uRound.value = s.round;
    if (this.skin) { const d = add(s.eye, this.sat, -1); this.skin.uniforms.uFrom.value.set(...[this.axes.x, this.axes.y, this.axes.z].map((a) => dot(a, d) / s.scale)); }
    this.guides.visible = s.guides > 0.01;
    this.sky.visible = s.sky > 0.01;
    for (const m of this.guides.children) if (m.material.uniforms.uAlpha) { m.userData.a ??= m.material.uniforms.uAlpha.value; m.material.uniforms.uAlpha.value = m.userData.a * s.guides; }
    for (const m of this.sky.children) m.material.uniforms.uAlpha.value = s.sky;
    this.near.visible = this.view !== 'seen' || Boolean(this.flight);
    const eye = new Vector3(...s.eye);
    this.near.matrix.copy(this.basis).scale(new Vector3(s.scale, s.scale, s.scale)).setPosition(...this.sat)
      .premultiply(new Matrix4().makeTranslation(eye.clone().negate())).premultiply(new Matrix4().compose(eye, s.bend, new Vector3(s.hold, s.hold, s.hold)));
    this.near.matrixWorldNeedsUpdate = true;
    this.onCanvas = new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).multiply(this.near.matrix);
    this.shapes = this.near.visible ? this.lumps.map((l) => outline(l.map((p) => this.metre(p)).filter(Boolean))) : [];
    if (this.homeDot) this.homeDot.visible = Boolean(this.onGround(this.home.lat, this.home.lon));
    this.renderer.render(this.scene, c);
    this.frames++;
  }

  // ---- from a point in space to the canvas, in css px
  spot(p) {
    const v = new Vector3(...p).applyMatrix4(this.camera.matrixWorldInverse);
    if (v.z > -1e-6) return null;
    v.applyMatrix4(this.camera.projectionMatrix);
    return [((v.x + 1) / 2) * this.width, ((1 - v.y) / 2) * this.height];
  }
  ball() { // the Earth as a circle on the canvas; null when it is behind the eye or all round it
    if (!this.now) return null;
    const far = size(this.now.eye);
    const xy = this.spot([0, 0, 0]);
    const [top, , bottom] = this.inset;
    return xy && far > 1.05 ? { xy, r: (Math.tan(Math.asin(1 / far)) * (this.height - top - bottom)) / 2 / Math.tan((this.now.fov / 2) * RAD) } : null;
  }
  metre(p) { // a point of the satellite, in its own metres
    const v = new Vector4(...p, 1).applyMatrix4(this.onCanvas);
    return v.w > 1e-6 ? [((v.x / v.w + 1) / 2) * this.width, ((1 - v.y / v.w) / 2) * this.height] : null;
  }
  onGround(lat, lon) { // null: beyond the edge of the Earth, or behind the satellite
    if (!this.now) return null;
    const p = place(lat, lon);
    if (dot(up(lat, lon), add(this.now.eye, p, -1)) <= 0) return null;
    const xy = this.spot(p);
    return xy && !this.behind(xy, p) ? xy : null;
  }
  behind(xy, p) { // is a point hidden by the satellite, or so near its edge that its mark would lie on it?
    const { eye, hold } = this.now;
    if (size(add(p, eye, -1)) < size(add(this.sat, eye, -1)) * hold) return false;
    return this.shapes.some((shape) => inside(shape, xy, 7));
  }
  limb() { // the edge of the Earth on the canvas; null when a part of it lies beside or behind the eye
    if (!this.now) return null;
    const far = size(this.now.eye);
    if (far < 1.05) return null;
    const n = unit(this.now.eye);
    const a = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const b = cross(n, a);
    const r = Math.sqrt(1 - 1 / far ** 2);
    const front = new Vector3(0, 0, -1).applyQuaternion(this.now.q).toArray();
    const ring = Array.from({ length: 144 }, (_, i) => add(add(n.map((v) => v / far), a, r * Math.cos((i * Math.PI) / 72)), b, r * Math.sin((i * Math.PI) / 72)));
    return ring.every((p) => dot(unit(add(p, this.now.eye, -1)), front) > 0.15) ? outline(ring.map((p) => this.spot(p))) : null;
  }
  // Every line of the wide view as it is drawn, in short pieces on the screen: the names keep clear of them all.
  drawn() {
    const out = [];
    for (const { runs, visible } of this.guides.children) for (const run of (visible && runs) || []) {
      let last = null;
      run.forEach((p, i) => {
        const from = run[i - 1] ?? p;
        const n = Math.ceil(Math.hypot(...add(p, from, -1)) / 0.3) || 1;
        for (let k = i ? 1 : n; k <= n; k++) {
          const q = mix(from, p, k / n);
          const xy = this.clear(q) ? this.spot(q) : null;
          if (last && xy) out.push([last, xy]);
          last = xy;
        }
      });
    }
    return out;
  }
  clear(p) { // is the point in front of the Earth, or beside it?
    const eye = this.now.eye;
    const d = unit(add(p, eye, -1));
    const b = dot(eye, d);
    const h = b * b - dot(eye, eye) + 1;
    return h < 0 || -b < 0 || size(add(p, eye, -1)) < -b - Math.sqrt(h) + 0.02;
  }
  part(key) { // where a part of the satellite is on the canvas, and whether the eye can see it
    const s = this.now;
    const d = add(s.eye, this.sat, -1);
    const eye = [this.axes.x, this.axes.y, this.axes.z].map((a) => dot(a, d) / s.scale);
    const { at } = this.model.anchors[key];
    return { xy: this.metre(at), hidden: hidden(this.model, eye, at) };
  }
  axis(name) { // the direction of an axis on the canvas, from the satellite's middle
    const way = { north: [0, -2, 0], east: [2, 0, 0], earth: [0, 0, 2] }[name];
    const [a, b] = [this.metre([0, 0, 0]), this.metre(way)];
    return a && b ? [b[0] - a[0], b[1] - a[1]] : [0, 0];
  }

  // ---- what a check asks of the scene
  pose() { // cosine between the camera's axis and the line to the eye; how much of the Earth's disk is on the stage, and how much of that is the photographed side; how the sun stands over the side that is seen
    const s = this.now;
    if (!s) return null;
    const edge = this.limb();
    let [all, on, seen] = [0, 0, 0];
    if (edge) {
      const [x0, x1, y0, y1] = [0, 1].flatMap((k) => [Math.min(...edge.map((p) => p[k])), Math.max(...edge.map((p) => p[k]))]);
      const inverse = new Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).invert();
      for (let j = 0; j < 60; j++) {
        for (let i = 0; i < 60; i++) {
          const [x, y] = [x0 + ((i + 0.5) / 60) * (x1 - x0), y0 + ((j + 0.5) / 60) * (y1 - y0)];
          const way = unit(add(new Vector3((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, 0.5).applyMatrix4(inverse).toArray(), s.eye, -1));
          const b = dot(s.eye, way);
          const h = b * b - dot(s.eye, s.eye) + 1;
          if (h < 0 || b > 0) continue;
          all++;
          if (x < 0 || y < 0 || x > this.width || y > this.height || this.shapes.some((q) => inside(q, [x, y]))) continue;
          on++;
          if (dot(add(s.eye, way, -b - Math.sqrt(h)), unit(this.sat)) > 1 / this.disk.h) seen++;
        }
      }
    }
    const v = unit(add(s.eye, this.sat, -1));
    return { ami: dot(v, this.axes.z), earth: all ? on / all : 0, photo: on ? seen / on : 0, sun: this.sunny ? dot(this.sunny, unit(s.eye)) : null };
  }
  orbit() { // where the orbit meets the body in the wide view: is it drawn behind the body or across it?
    const s = this.#stand('overview');
    const c = new PerspectiveCamera(s.fov, Math.max(60, this.width - this.inset[1] - this.inset[3]) / Math.max(60, this.height - this.inset[0] - this.inset[2]), 0.05, 160);
    c.position.set(...s.eye);
    c.quaternion.copy(s.q);
    c.updateMatrixWorld();
    const flat = new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const on = (p) => { const v = new Vector3(...p).applyMatrix4(flat); return [v.x, v.y, v.z]; };
    const axes = [this.axes.x, this.axes.y, this.axes.z];
    const eye = axes.map((a) => dot(a, add(s.eye, this.sat, -1)) / s.scale);
    const body = this.model.solids.find((x) => x.part === 'body');
    const shape = outline(body.faces.flatMap((f) => f.pts).map((p) => on([0, 1, 2].map((i) => this.sat[i] + s.scale * (axes[0][i] * p[0] + axes[1][i] * p[1] + axes[2][i] * p[2]))).slice(0, 2)));
    let met = false;
    for (let i = -80; i <= 80; i++) {
      const p = onOrbit(this.satLon + i / 20, this.disk.h);
      const xyz = on(p);
      if (!inside(shape, xyz)) continue;
      met = true;
      // the front of the body on the line from the eye through this point
      const to = axes.map((a) => dot(a, add(p, this.sat, -1)) / s.scale);
      const way = add(to, eye, -1);
      let into = 0;
      for (const { n, pts } of body.faces) { const speed = dot(n, way); if (speed < -1e-9) into = Math.max(into, dot(n, add(pts[0], eye, -1)) / speed); }
      const front = on(add(s.eye, add(p, s.eye, -1), into))[2];
      if (xyz[2] - ORBIT_LIFT < front) return 'before';
    }
    return met ? 'behind' : null;
  }

  destroy() {
    this.scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.shared.uDisk.value?.dispose();
    this.shared.uLut.value?.dispose();
    this.laid?.uniforms.uPicture.value.dispose();
    this.groundInk.dispose();
    this.renderer.dispose();
  }
}
