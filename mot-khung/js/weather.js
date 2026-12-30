// The weather on the map, in one canvas and one graphics context: lacquer ground, shadow, wind, cloud, coast.
//
//   const w = new Weather(canvas, { coast, onLost, onBack });   // coast from js/sea/geo.js loadCoast(); throws without WebGL2
//   w.setMap(map); w.setPressure(p);                            // /api/map as it is; { mean, sd, own, nt, ny, nx, lat0, lon0 }
//   w.camera({ x, y, s }, width, height, dpr); w.time(t); w.mode('storm' | 'wind' | 'pressure' | 'spread' | 'paths');
//   w.choose(member | null); w.home(x, y, on); w.light([x, y]); w.calm(true);
//   w.ready: the shaders are compiled and the noise is made, a little in each w.draw(), so the page never waits for it;
//   w.draw(dt) -> true when something was drawn; w.under(x, y); w.grid; w.storm; w.stats(); w.destroy();
import { isWeak } from '../../js/sea/ground.js';
import { COAST, VIETNAM, mercY, clamp, cubic, dice } from '../../js/sea/geo.js';
import { Storms, carry } from './storm.js';
import * as S from './shaders.js';

const WHOLE = 4.3; // half width of the baked square, storm units
const PIECES = 26;
const PACE = 4.3; // px a second for each m/s
const OWN = 7; // numbers each ribbon has
const GRID = 4; // points a degree of the pressure field
// from finest to plainest: size of the cloud picture (of css px), looks into it, ribbons for a million css px, side of the baked storm
const STEPS = [
  { cloud: 1.2, looks: 32, ribbons: 2700, body: 896, dpr: 2 },
  { cloud: 0.9, looks: 20, ribbons: 2500, body: 704, dpr: 2 },
  { cloud: 0.62, looks: 20, ribbons: 2200, body: 512, dpr: 1.75 },
  { cloud: 0.48, looks: 16, ribbons: 1700, body: 384, dpr: 1.5 },
  { cloud: 0.36, looks: 12, ribbons: 1200, body: 320, dpr: 1.25 },
  { cloud: 0.28, looks: 9, ribbons: 800, body: 256, dpr: 1 },
];
// how much of each thing is in each mode: cloud there, cloud solid, wind, wind over the cloud, settled on lines, hollow, breath, ways, heads of the ways
const MODES = {
  storm: { cloud: 1, solid: 1, wind: 0.66, over: 0.0, settle: 0, pressure: 0, spread: 0, paths: 0, beads: 0 },
  wind: { cloud: 1, solid: 0.86, wind: 1, over: 0.5, settle: 0, pressure: 0, spread: 0, paths: 0, beads: 0 },
  pressure: { cloud: 0, solid: 0.7, wind: 0, over: 1, settle: 1, pressure: 1, spread: 0, paths: 0, beads: 0 },
  spread: { cloud: 0, solid: 0.7, wind: 0.22, over: 1, settle: 0, pressure: 0, spread: 1, paths: 0, beads: 0.75 },
  paths: { cloud: 0.72, solid: 0.34, wind: 0.28, over: 0.3, settle: 0, pressure: 0, spread: 0, paths: 1, beads: 1 },
};

class Eased { // moves like a thing with weight: a change half way keeps its speed
  constructor(v) { this.v = this.to = v; this.d = 0; }
  tick(dt) {
    if (this.v === this.to && !this.d) return false;
    const w = 9.5;
    const a = this.v - this.to; const b = this.d + w * a; const e = Math.exp(-w * dt);
    this.v = this.to + (a + b * dt) * e; this.d = (this.d - w * b * dt) * e;
    if (Math.abs(this.v - this.to) < 0.01 && Math.abs(this.d) < 0.12) { this.v = this.to; this.d = 0; }
    return true;
  }
  jump(v) { this.v = this.to = v; this.d = 0; }
}

export class Weather {
  constructor(canvas, { coast, onLost, onBack, onFail, quality = null } = {}) {
    Object.assign(this, { canvas, coast, onLost, onBack, onFail });
    this.level = quality ?? 1;
    this.fixed = quality !== null;
    this.w = this.h = 0; this.dpr = 1;
    this.cam = { x: 111, y: 17, s: 30 };
    this.on = Object.fromEntries(Object.entries(MODES.storm).map(([k, v]) => [k, new Eased(v)]));
    this.open = new Eased(0); // how far the ways are drawn out from the hour
    this.homeAt = [0, 0, 0]; this.lightAt = [0.72, 0.82];
    this.clock = 40; this.t = 0; this.still = false; this.settled = 0; this.frame = 0;
    this.member = null; this.pick = new Eased(0); this.own = new Eased(1);
    this.rng = dice(77);
    this.times = []; this.gpu = null; this.wait = 0; this.ups = 0;
    this.lost = (e) => { e.preventDefault(); this.dead = true; this.onLost?.(); };
    this.back = () => { this.dead = false; this.setUp(); this.refill(); this.onBack?.(); };
    canvas.addEventListener('webglcontextlost', this.lost);
    canvas.addEventListener('webglcontextrestored', this.back);
    this.setUp();
  }

  // ------------------------------------------------------------------------------------------ graphics memory
  setUp() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('no webgl2');
    this.weak = isWeak(gl);
    if (this.weak && !this.fixed) this.level = STEPS.length - 1;
    this.float = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.asked = [];
    gl.disable(gl.DEPTH_TEST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.p = {};
    this.empty = gl.createVertexArray();
    this.fbo = gl.createFramebuffer();
    this.tex = {};
    const byte = (px, w, h) => { const t = this.texture(gl.LINEAR, gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, px); return t; };
    this.tex.coast = byte(this.coast.px, this.coast.w, this.coast.h);
    this.tex.vietnam = byte(this.coast.vietnam.px, this.coast.vietnam.w, this.coast.vietnam.h);
    this.tex.wind = this.texture(gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, 1, 1, 0, gl.RG, gl.FLOAT, new Float32Array(2));
    this.tex.field = this.texture(gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, 1, 1, 0, gl.RG, gl.FLOAT, new Float32Array([12, 0]));
    // ribbons
    this.ribbonVao = gl.createVertexArray(); this.ribbonBuf = gl.createBuffer();
    gl.bindVertexArray(this.ribbonVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonBuf);
    for (const [i, n, at] of [[0, 4, 0], [1, 3, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, OWN * 4, at); gl.vertexAttribDivisor(i, 1); }
    this.pathVao = gl.createVertexArray(); this.pathBuf = gl.createBuffer();
    gl.bindVertexArray(this.pathVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.pathBuf);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); }
    this.beadVao = gl.createVertexArray(); this.beadBuf = gl.createBuffer();
    gl.bindVertexArray(this.beadVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.beadBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);
    this.sizeKey = this.groundKey = this.bodySize = null;
    this.ready = false; this.todo = this.make();
  }
  // What takes long, in small pieces: the page draws and answers between them.
  * make() {
    const { gl } = this;
    const beside = gl.getExtension('KHR_parallel_shader_compile');
    const made = [];
    for (const [k, v, f] of [['noise3', S.QUAD, S.NOISE3], ['noise2', S.QUAD, S.NOISE2], ['ground', S.QUAD, S.GROUND], ['body', S.QUAD, S.BODY], ['shade', S.QUAD, S.SHADE], ['march', S.QUAD, S.MARCH],
      ['settle', S.QUAD, S.SETTLE], ['final', S.QUAD, S.FINAL], ['ribbon', S.RIBBON_V, S.RIBBON_F], ['path', S.PATH_V, S.PATH_F], ['bead', S.BEAD_V, S.BEAD_F]]) {
      const p = gl.createProgram();
      const parts = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
      gl.linkProgram(p);
      made.push([k, p, parts]);
      if (!beside) { gl.flush(); yield true; }
    }
    gl.flush();
    const dust_ = blue();
    for (let r = dust_.next(); ; r = dust_.next()) { if (r.done) { this.tex.blue = this.texture(gl.NEAREST, gl.REPEAT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 64, 64, 0, gl.RED, gl.UNSIGNED_BYTE, r.value); break; } yield false; }
    for (const [k, p, parts] of made) {
      if (beside) while (!gl.isContextLost() && !gl.getProgramParameter(p, beside.COMPLETION_STATUS_KHR)) yield true;
      if (gl.isContextLost()) return;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${k}: ${parts.map((s) => gl.getShaderInfoLog(s)).join(' ')} ${gl.getProgramInfoLog(p)}`);
      const u = {};
      for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
      parts.forEach((s) => gl.deleteShader(s));
      this.p[k] = { p, u };
      yield !beside;
    }
    yield* this.makeNoise();
  }
  prepare(ms = 4) { // true once everything is there
    if (this.ready || this.dead) return this.ready;
    const end = performance.now() + ms;
    try {
      do { const r = this.todo.next(); if (r.done) { this.ready = !this.gl.isContextLost(); break; } if (r.value) break; } while (performance.now() < end); // true: nothing more to do in this picture
    } catch (e) { this.dead = true; this.onFail?.(e); if (!this.onFail) throw e; }
    return this.ready;
  }
  texture(filter, wrap, target = this.gl.TEXTURE_2D, mip = false) {
    const { gl } = this;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(target, t);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : filter);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(target, k, wrap);
    return t;
  }
  * makeNoise() {
    const { gl } = this;
    const n = this.weak ? 48 : 96;
    const t = this.tex.noise = this.texture(gl.LINEAR, gl.REPEAT, gl.TEXTURE_3D, true);
    const mips = Math.floor(Math.log2(n)) + 1;
    gl.texStorage3D(gl.TEXTURE_3D, mips, gl.RGBA8, n, n, n);
    for (let z = 0; z < n; z++) {
      if (z % 8 === 0) {
        if (z) { gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); yield true; }
        gl.bindVertexArray(this.empty); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, n, n);
        gl.useProgram(this.p.noise3.p); gl.uniform1f(this.p.noise3.u.uN, n);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, null);
      }
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, z); gl.uniform1f(this.p.noise3.u.uZ, (z + 0.5) / n); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindTexture(gl.TEXTURE_3D, t); gl.generateMipmap(gl.TEXTURE_3D); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    yield true;
    gl.bindVertexArray(this.empty); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    const m = 512;
    const g = this.tex.grain = this.texture(gl.LINEAR, gl.REPEAT, gl.TEXTURE_2D, true);
    gl.texStorage2D(gl.TEXTURE_2D, 10, gl.RGBA8, m, m); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, g, 0); gl.viewport(0, 0, m, m);
    gl.useProgram(this.p.noise2.p); gl.uniform1f(this.p.noise2.u.uN, m); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, g); gl.generateMipmap(gl.TEXTURE_2D); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    yield true;
  }
  picture(name, w, h, { form = null, mips = 1, filter = this.gl.LINEAR } = {}) { // a picture that can be painted on
    const { gl } = this;
    const old = this.tex[name];
    if (old && old.w === w && old.h === h) return old;
    if (old) gl.deleteTexture(old);
    const t = this.texture(filter, gl.CLAMP_TO_EDGE, gl.TEXTURE_2D, mips > 1);
    gl.texStorage2D(gl.TEXTURE_2D, mips, form ?? (this.float ? gl.RGBA16F : gl.RGBA8), w, h);
    Object.assign(t, { w, h });
    return (this.tex[name] = t);
  }
  into(t) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? this.fbo : null);
    if (t) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, t ? t.w : this.canvas.width, t ? t.h : this.canvas.height);
  }
  use(name, uniforms, textures = {}) {
    const { gl } = this;
    const { p, u } = this.p[name];
    gl.useProgram(p);
    let unit = 0;
    for (const [k, t] of Object.entries(textures)) {
      if (!u[k]) continue;
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(k === 'uNoise' ? gl.TEXTURE_3D : gl.TEXTURE_2D, t); gl.uniform1i(u[k], unit); unit += 1;
    }
    for (const [k, v] of Object.entries(uniforms)) {
      if (!u[k]) continue;
      if (k === 'uSteps' || k === 'uPieces') gl.uniform1i(u[k], v);
      else if (typeof v === 'number') gl.uniform1f(u[k], v);
      else gl[`uniform${v.length}f`](u[k], ...v);
    }
  }
  quad() { this.gl.bindVertexArray(this.empty); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  // ------------------------------------------------------------------------------------------ what is shown
  setMap(map) {
    this.map = map?.times?.length ? map : null;
    this.storms = this.map ? new Storms(this.map) : null;
    this.at_ = null; this.pressure = null; this.kept = null; this.owed = null; this.fieldNow = null;
    this.member = null; this.pick.jump(0);
    this.layWays();
    this.list = null; this.wake();
  }
  setPressure(p) { this.pressure = p; this.kept = new Map(); this.at_ = null; this.wake(); }
  camera(cam, w, h, dpr = Math.min(globalThis.devicePixelRatio || 1, 2)) {
    if (w !== this.w || h !== this.h || dpr !== this.askedDpr) { Object.assign(this, { w, h, askedDpr: dpr }); this.sizeKey = null; this.list = null; this.wake(); }
    if (cam.x !== this.cam.x || cam.y !== this.cam.y || cam.s !== this.cam.s) { this.cam = { x: cam.x, y: cam.y, s: cam.s }; this.wake(); }
  }
  mode(name, { now = false } = {}) {
    const to = MODES[name];
    if (!to || name === this.name) return;
    this.name = name;
    for (const [k, v] of Object.entries(to)) { if (now) this.on[k].jump(v); else this.on[k].to = v; }
    if (now) this.open.jump(to.paths ? 1 : 0); else this.open.to = to.paths ? 1 : 0;
    this.wake();
  }
  set(name, v, now = false) { if (now) this.on[name].jump(v); else this.on[name].to = v; this.wake(); } // one thing by itself, for example the ways over the wind
  time(t) { if (t !== this.t) { this.t = t; this.wake(); } }
  need(n) { if (this.storms && this.storms.fewest !== n) { this.storms.fewest = n; this.storms.kept.clear(); this.at_ = null; this.wake(); } } // how many runs must have a storm before one is drawn (scene.need)
  bare(on) { if (on !== this.noCloud) { this.noCloud = on; this.fresh = 0; this.wake(); } } // the same picture without the cloud: for the checks
  snapshot() { this.wake(); this.draw(0); return this.canvas; } // the picture as it is, to be copied in the same moment
  choose(member, { now = false } = {}) {
    if (member === this.member) return;
    [this.before, this.member] = [this.member, member];
    this.from = this.storm; this.own.jump(0); this.own.to = 1; this.pick.to = member === null ? 0 : 1; if (member !== null) this.shown = member;
    if (now) { this.own.jump(1); this.pick.jump(this.pick.to); }
    this.at_ = null; this.wake();
  }
  home(x, y, on) { if (this.homeAt.join() !== [x, y, on].join()) { this.homeAt = [x, y, on]; this.wake(); } }
  light(at) { if (this.lightAt.join() !== at.join()) { this.lightAt = at; this.groundKey = null; this.wake(); } }
  calm(on) { if (on !== this.still) { this.still = on; this.wake(); } }
  wake() { this.settled = 0; }

  // ------------------------------------------------------------------------------------------ the numbers at this hour
  numbers(member) { if (member === null) return this.pressure.mean; if (!this.kept.has(member)) { if (this.kept.size > 4) this.kept.clear(); this.kept.set(member, this.pressure.own(member)); } return this.kept.get(member); }
  resolve() {
    const share = this.own.v;
    const key = `${this.t}/${this.member}/${share.toFixed(3)}/${!!this.pressure}`;
    if (key === this.at_ || !this.map) return;
    this.at_ = key;
    const { gl, storms } = this;
    const mean = storms.between(this.t, null);
    let st = this.member === null ? mean : storms.between(this.t, this.member);
    this.meanStorm = mean;
    if (share < 1 && this.from !== undefined) { // from one run's storm to the other's
      const a = this.from; const b = st;
      if (a && b) { st = { ...b }; for (const k of ['x', 'y', 'power', 'size', 'agree', 'much']) st[k] = a[k] + (b[k] - a[k]) * share; st.lop = a.lop.map((v, i) => v + (b.lop[i] - v) * share); } else if (a) st = { ...a, much: a.much * (1 - share) }; else if (b) st = { ...b, much: b.much * share };
    }
    this.storm = st && st.much > 0.02 ? st : null;
    // wind
    const last = storms.steps - 1;
    const i = Math.min(Math.floor(clamp(this.t, 0, last)), Math.max(0, last - 1));
    const f = clamp(this.t, 0, last) - i;
    const [A, B] = [storms.field(i), storms.field(Math.min(i + 1, last))];
    const { nx, ny, west, south, width, height } = A;
    const out = this.windNow ??= new Float32Array(nx * ny * 2);
    const [p, q, to] = [[0, 0], [0, 0], [0, 0]];
    for (let j = 0, o = 0; j < ny; j++) {
      const y = south + (height * j) / (ny - 1);
      for (let k = 0; k < nx; k++, o += 2) {
        const x = west + (width * k) / (nx - 1);
        if (mean && f > 0 && carry(mean, x, y, 0, to)) { A.at(to[0], to[1], p); carry(mean, x, y, 1, to); B.at(to[0], to[1], q); } else { p[0] = A.data[o]; p[1] = A.data[o + 1]; q[0] = B.data[o]; q[1] = B.data[o + 1]; }
        out[o] = p[0] + (q[0] - p[0]) * f; out[o + 1] = p[1] + (q[1] - p[1]) * f;
      }
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex.wind);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, nx, ny, 0, gl.RG, gl.FLOAT, out);
    this.windBox = [west, south, width, height];
    this.windField = Object.assign(Object.create(Object.getPrototypeOf(A)), A, { data: out });
    this.owed = this.pressure ? [i, f, mean, share] : null; // the pressure is only reckoned when it is looked at
  }
  get grid() { this.resolve(); if (this.owed) { this.resolvePressure(...this.owed); this.owed = null; } return this.pressure ? this.grid_ : null; }
  resolvePressure(i, f, mean, share) {
    const { gl } = this;
    const { sd, nt, nx, ny, lat0, lon0 } = this.pressure;
    const n = nx * ny;
    const j2 = Math.min(i + 1, nt - 1);
    const s = this.member === null ? mean : this.storms.between(this.t, this.member);
    const [now, was] = [this.numbers(this.member), share < 1 && this.before !== undefined ? this.numbers(this.before) : null];
    const [W, H] = [(nx - 1) * GRID + 1, (ny - 1) * GRID + 1];
    const south = mercY(lat0); const height = mercY(lat0 + ny - 1) - south;
    const data = this.fieldNow ??= new Float32Array(W * H * 2);
    const latOf = (y) => (2 * Math.atan(Math.exp((y * Math.PI) / 180)) - Math.PI / 2) * (180 / Math.PI);
    const r = [0, 0, 0, 0];
    const look = (src, off, x, y) => { // y already as a row
      const fx = clamp(x - lon0, 0, nx - 1.001); const fy = clamp(y, 0, ny - 1.001);
      const a = fx | 0; const b = fy | 0; const [a0, a2, a3] = [a ? a - 1 : 0, a + 1, Math.min(a + 2, nx - 1)];
      for (let k = -1; k < 3; k++) { const o = off + Math.min(Math.max(b + k, 0), ny - 1) * nx; r[k + 1] = cubic(src[o + a0], src[o + a], src[o + a2], src[o + a3], fx - a); }
      return cubic(r[0], r[1], r[2], r[3], fy - b);
    };
    const [one, two] = [[0, 0], [0, 0]];
    for (let j = 0, o = 0; j < H; j++) {
      const y = south + (height * j) / (H - 1);
      for (let k = 0; k < W; k++, o += 2) {
        const x = lon0 + k / GRID;
        one[0] = two[0] = x; one[1] = two[1] = y;
        if (f > 0 && carry(s, x, y, 0, one)) carry(s, x, y, 1, two);
        const [y1, y2] = [latOf(one[1]) - lat0, latOf(two[1]) - lat0];
        const mixed = (src) => { const v = look(src, i * n, one[0], y1); return f > 0 ? v + (look(src, j2 * n, two[0], y2) - v) * f : v; };
        let v = mixed(now);
        if (was) v = mixed(was) * (1 - share) + v * share;
        data[o] = v - 1000; data[o + 1] = mixed(sd);
      }
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex.field);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, W, H, 0, gl.RG, gl.FLOAT, data);
    this.fieldBox = [lon0, south, nx - 1, height];
    this.grid_ = { W, H, data, lon0, south, w: nx - 1, height };
  }
  under(x, y) { // the numbers at a place, the same that are drawn
    const f = this.windField;
    if (!f || x < f.west || x > f.west + f.width || y < f.south || y > f.south + f.height) return null;
    const out = { wind: f.at(x, y, [0, 0]) };
    const g = this.grid;
    if (g) { const [u, v] = [((x - g.lon0) / g.w) * (g.W - 1), ((y - g.south) / g.height) * (g.H - 1)]; if (u >= 0 && v >= 0 && u <= g.W - 1 && v <= g.H - 1) { const k = (Math.round(v) * g.W + Math.round(u)) * 2; out.pressure = g.data[k] + 1000; out.spread = Math.max(0, g.data[k + 1]); } }
    return out;
  }
  layWays() {
    const { gl } = this;
    const d = [];
    for (const { member, line } of this.storms?.paths ?? []) {
      line.forEach(([t, x, y], i) => {
        const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
        const l = Math.hypot(b[1] - a[1], b[2] - a[2]) || 1;
        const v = (side) => [x, y, t, side, (b[1] - a[1]) / l, (b[2] - a[2]) / l, member, 1];
        if (!i) d.push(...v(-1)); // joined to the way before by pieces without area
        d.push(...v(-1), ...v(1));
        if (i === line.length - 1) d.push(...v(1));
      });
    }
    this.wayCount = d.length / 8;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pathBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
  }
  beads() {
    const d = [];
    for (const { member, line } of this.storms?.paths ?? []) {
      const [a, b] = [line[0], line[line.length - 1]];
      const { t } = this;
      const here = clamp(Math.min(t - a[0], b[0] - t) * 3 + 1, 0, 1); // it lights up and goes out, never jumps
      if (here <= 0) continue;
      let i = 1; while (i < line.length - 1 && line[i][0] < t) i++;
      const [p, q] = [line[i - 1], line[i]];
      const f = clamp((t - p[0]) / Math.max(q[0] - p[0], 1e-6), 0, 1);
      const lit = this.pick.v > 0.01 && member === this.shown ? Math.max(this.pick.v, this.on.beads.v) : this.on.beads.v;
      if (lit > 0.004) d.push(p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f, member, here * lit);
    }
    return new Float32Array(d);
  }

  // ------------------------------------------------------------------------------------------ the grains of air
  // Each has its own spot on the screen from an even scatter and is born near it, in map degrees; when the camera has
  // taken it far from its spot it fades at once and is born again there. So the cover stays even on every journey.
  sow() {
    const n = Math.round(((this.w * this.h) / 1e6) * STEPS[this.level].ribbons * (this.w < 700 ? 1.35 : 1));
    if (this.list?.length === n * OWN) return;
    this.list = new Float32Array(n * OWN);
    this.spot = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { // R2: an even scatter without a grid
      this.spot[i * 2] = (0.5 + (i + 1) * 0.7548776662466927) % 1; this.spot[i * 2 + 1] = (0.5 + (i + 1) * 0.5698402909980532) % 1;
      this.bear(i, this.rng(), 1);
    }
  }
  bear(i, at = 0, there = 1) {
    const { list, spot, cam, w, h, rng } = this;
    const gap = Math.sqrt((w * h) / (list.length / OWN));
    const [px, py] = [(spot[i * 2] * 1.12 - 0.06) * w + (rng() - 0.5) * gap * 1.3, (spot[i * 2 + 1] * 1.12 - 0.06) * h + (rng() - 0.5) * gap * 1.3];
    const life = 2.4 + rng() * 2.2;
    list.set([cam.x + (px - w / 2) / cam.s, cam.y + (py - h / 2) / cam.s, at * life, life, 1 / cam.s, rng(), there], i * OWN);
  }
  blow(dt) {
    const { list, spot, cam, w, h } = this;
    const quick = this.still ? 1 : dt * 6.5;
    for (let i = 0, o = 0; o < list.length; i++, o += OWN) {
      list[o + 2] += dt;
      const [dx, dy] = [(list[o] - cam.x) * cam.s + w / 2 - (spot[i * 2] * 1.12 - 0.06) * w, (list[o + 1] - cam.y) * cam.s + h / 2 - (spot[i * 2 + 1] * 1.12 - 0.06) * h];
      if (Math.abs(dx) + Math.abs(dy) > 60 + 90 * list[o + 5]) { // carried off by the camera
        list[o + 6] -= quick;
        if (list[o + 6] <= 0 || Math.abs(dx) > w || Math.abs(dy) > h) this.bear(i, 0.2 + 0.45 * this.rng(), 0);
      } else if (list[o + 6] < 1) list[o + 6] = Math.min(1, list[o + 6] + quick);
      if (list[o + 2] >= list[o + 3]) this.bear(i);
    }
  }

  // ------------------------------------------------------------------------------------------ one picture
  draw(dt) {
    if (this.dead || !this.w || !this.prepare()) return false;
    const { gl, on } = this;
    dt = Math.min(dt, 0.05);
    let moving = false;
    for (const e of [...Object.values(on), this.open, this.pick, this.own]) if (e.tick(dt)) moving = true;
    if (moving) this.wake();
    if (this.still && this.settled > 12 && !moving) return false; // at rest and grown smooth: nothing to do
    const q = STEPS[this.level];
    const dpr = Math.min(this.askedDpr, q.dpr);
    const key = `${this.w}/${this.h}/${dpr}/${q.cloud}`;
    if (key !== this.sizeKey) {
      this.sizeKey = key; this.dpr = dpr;
      Object.assign(this.canvas, { width: Math.round(this.w * dpr), height: Math.round(this.h * dpr) });
      this.picture('ground', this.canvas.width, this.canvas.height, { form: gl.RGB10_A2, filter: gl.NEAREST });
      const [cw, ch] = [Math.round(this.w * q.cloud), Math.round(this.h * q.cloud)];
      for (const k of ['now', 'old0', 'old1']) this.picture(k, cw, ch);
      this.groundKey = null; this.fresh = 0;
    }
    const step = this.still ? 0 : dt;
    this.clock += step; this.frame += 1; this.settled += 1;
    this.resolve();
    this.sow(); this.blow(step);
    const fielded = !!this.pressure && (on.pressure.v > 0.004 || on.spread.v > 0.004 || on.settle.v > 0.001) && !!this.grid;
    const query = this.ask();

    const { cam, w, h } = this;
    const view = { uRes: [w, h], uCam: [cam.x, cam.y], uScale: cam.s, uDpr: dpr };
    const land = { uCoast: this.tex.coast, uVietnam: this.tex.vietnam, uGrain: this.tex.grain };
    const boxes = { uCoastBox: [COAST.west, COAST.south, COAST.width, COAST.height], uVietnamBox: [VIETNAM.west, VIETNAM.south, VIETNAM.width, VIETNAM.height] };
    const light = [this.lightAt[0] * w, this.lightAt[1] * h];
    gl.disable(gl.BLEND);
    const gk = `${cam.x}/${cam.y}/${cam.s}`;
    if (gk !== this.groundKey) { this.groundKey = gk; this.into(this.tex.ground); this.use('ground', { ...view, ...boxes, uLight: light }, land); this.quad(); }

    const st = this.storm;
    const sun = [0.66, 0.75, 1.05];
    const lean = [0, 0.16, 0.30, 0.5]; // how much a height of one leans: always, and more away from the middle of the view; the height that stays in place
    const storm = st ? { uStorm: [st.x, st.y, st.size, st.power], uShape: [st.agree, st.much, ...st.lop], uClock: this.clock, uHalf: WHOLE } : { uStorm: [0, 0, 1, -1], uShape: [0, 0, 0, 0], uClock: this.clock, uHalf: WHOLE };
    const clouded = st && !this.noCloud && on.cloud.v > 0.004;
    if (clouded) this.paintCloud(q, view, storm, sun, lean, step); else this.fresh = 0;
    const cloud = clouded ? this.tex[`old${this.turn}`] : this.none();

    this.into(null);
    const wind = { uWind: this.tex.wind, uWindBox: this.windBox };
    this.use('final', { ...view, ...boxes, ...storm, uLight: light, uCloudRes: [cloud.w, cloud.h], uWindBox: this.windBox ?? [0, 0, 1, 1], uFieldBox: this.fieldBox ?? [0, 0, 1, 1], uLean: lean, uSun: sun,
      uOn: [clouded ? clamp(on.cloud.v * 1.5, 0, 1) * clamp(st.much * 2, 0, 1) : 0, fielded ? on.pressure.v : 0, fielded ? on.spread.v : 0, on.solid.v + (0.86 - on.solid.v) * this.pick.v * clamp(on.paths.v, 0, 1)], uHome: [(this.homeAt[0] - cam.x) * cam.s + w / 2, (this.homeAt[1] - cam.y) * cam.s + h / 2, this.homeAt[2]], uHas: this.map ? 1 : 0, uPace: PACE },
    { uGround: this.tex.ground, uCloud: cloud, uShade: clouded ? this.tex.shade : this.none(), uWind: wind.uWind, uField: this.tex.field, uBlue: this.tex.blue, uNoise: this.tex.noise, ...land });
    this.quad();

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (this.map && on.wind.v > 0.004) {
      const n = this.list.length / OWN;
      gl.bindVertexArray(this.ribbonVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonBuf); gl.bufferData(gl.ARRAY_BUFFER, this.list, gl.DYNAMIC_DRAW);
      this.use('ribbon', { ...view, ...boxes, uWindBox: this.windBox, uFieldBox: this.fieldBox ?? [0, 0, 1, 1], uPace: PACE, uPieces: PIECES, uSettle: fielded ? on.settle.v : 0, uThick: w < 700 ? 0.9 : 1, uOver: on.over.v, uAlpha: on.wind.v * 0.92 * (1 - 0.66 * this.pick.v) },
        { uWind: this.tex.wind, uField: this.tex.field, uCloud: cloud, ...land });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (PIECES + 1) * 2, n);
      this.drawn = n;
    }
    const chosen = this.pick.v > 0.01 ? this.shown : -9;
    const dim = 1 - 0.62 * this.pick.v;
    if (this.wayCount && (on.paths.v > 0.004 || this.pick.v > 0.01)) {
      gl.bindVertexArray(this.pathVao);
      const u = { ...view, uNow: this.t, uWide: w < 700 ? 0.42 : 0.5, uChosen: chosen, uOpen: 0.1 + 24 * this.open.v ** 1.6, uDim: dim, uAlpha: on.paths.v };
      if (on.paths.v > 0.004) { this.use('path', { ...u, uPick: 0 }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.wayCount); }
      const gone = this.member !== null && this.before != null && this.own.v < 1 ? this.before : -9; // the run chosen before goes while the new one is drawn out from the hour
      if (gone >= 0) { this.use('path', { ...u, uChosen: gone, uPick: 1, uOpen: 30, uAlpha: this.pick.v * (1 - this.own.v) }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.wayCount); }
      if (chosen >= 0) { const out = this.member === null ? this.pick.v : Math.min(this.pick.v, this.own.v); this.use('path', { ...u, uPick: 1, uOpen: 0.1 + 24 * out ** 1.6, uAlpha: Math.min(1, out * 2) }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.wayCount); }
    }
    if (this.storms && (on.beads.v > 0.004 || this.pick.v > 0.01)) {
      const d = this.beads();
      if (d.length) {
        gl.bindVertexArray(this.beadVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.beadBuf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
        this.use('bead', { ...view, uSize: w < 700 ? 1.15 : 1.4, uChosen: chosen, uAlpha: 1, uDim: dim });
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, d.length / 4);
      }
    }
    gl.bindVertexArray(null);
    if (query) gl.endQuery(this.timer.TIME_ELAPSED_EXT);
    this.judge(dt);
    return true;
  }
  none() { const { gl } = this; if (!this.tex.none) { this.picture('none', 1, 1, { form: gl.RGBA8 }); this.into(this.tex.none); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); this.into(null); } return this.tex.none; }

  paintCloud(q, view, storm, sun, lean, dt) {
    const { gl } = this;
    const N = q.body;
    const body = this.picture('body', N, N, { mips: 4 });
    const shade = this.picture('shade', N / 2, N / 2);
    this.into(body); this.use('body', { ...storm, uN: N }, { uNoise: this.tex.noise }); this.quad();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, body); gl.generateMipmap(gl.TEXTURE_2D);
    this.into(shade); this.use('shade', { ...storm, uN: N / 2, uSun: sun, uReach: [0.05 / WHOLE, 0.05 / WHOLE] }, { uBody: body }); this.quad();
    if (this.still && this.settled === 3) this.fresh = this.frame = 0; // the same looks in the same order: the same picture each time
    for (let k = this.still && this.settled > 2 ? 5 : 1; k > 0; k--) { this.look(q, view, storm, sun, lean, dt, body, shade); this.frame += k > 1 ? 1 : 0; } // at rest: many looks at once, so that the picture stands still soon
  }
  look(q, view, storm, sun, lean, dt, body, shade) {
    const now = this.tex.now;
    const j = this.fresh ? [halton(this.frame % 16 + 1, 2) - 0.5, halton(this.frame % 16 + 1, 3) - 0.5] : [0, 0];
    this.into(now);
    this.use('march', { ...view, ...storm, uPix: this.w / now.w, uJit: j, uLean: lean, uSun: sun, uSteps: q.looks, uFrame: this.frame % 32, uAmount: this.on.cloud.v }, { uBody: body, uShade: shade, uBlue: this.tex.blue, uNoise: this.tex.noise });
    this.quad();
    const [from, to] = [this.turn ?? 0, 1 - (this.turn ?? 0)];
    const old = this.was ?? { cam: this.cam };
    this.into(this.tex[`old${to}`]);
    const free = this.still && this.settled > 2; // nothing changes any more: the pictures are simply averaged
    const keep = this.fresh ? Math.min(this.still ? 0.98 : 0.91, this.fresh / (this.fresh + 1)) : 0;
    this.use('settle', { ...view, ...storm, uPix: this.w / now.w, uCam0: [old.cam.x, old.cam.y], uScale0: old.cam.s, uKeep: keep, uFree: free ? 1 : 0, uDt: dt }, { uNow: now, uOld: this.tex[`old${from}`] });
    this.quad();
    this.turn = to; this.fresh += 1; this.was = { cam: this.cam };
  }

  // ------------------------------------------------------------------------------------------ measured, not guessed
  ask() {
    const { gl, timer, asked } = this;
    if (!timer) return null;
    while (asked.length && gl.getQueryParameter(asked[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = asked.shift();
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gpu = this.gpu === null ? ms : this.gpu * 0.9 + ms * 0.1; }
      gl.deleteQuery(q);
    }
    if (asked.length > 4) return null;
    const q = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, q); asked.push(q); return q;
  }
  judge(dt) { // over a second too slow: one step plainer; long with much room: one step finer, twice at most
    this.times.push(dt * 1000); if (this.times.length > 90) this.times.shift();
    if (this.fixed || this.still || ++this.wait < 60) return;
    const mid = [...this.times].sort((a, b) => a - b)[this.times.length >> 1];
    const slow = this.gpu !== null ? this.gpu > 6 : mid > 24;
    const easy = this.gpu !== null ? this.gpu < 3.2 : mid < 17.5 && this.wait > 400;
    if (slow && this.level < STEPS.length - 1) { this.level += 1; this.wait = 0; this.gpu = null; } else if (easy && this.level > 0 && this.ups < 2 && this.wait > 150) { this.level -= 1; this.ups += 1; this.wait = 0; this.gpu = null; }
  }
  stats() { return { level: this.level, ...STEPS[this.level], dpr: this.dpr, gpu: this.gpu, timer: !!this.timer, ribbons: this.drawn ?? 0, storm: this.storm && Object.fromEntries(['x', 'y', 'power', 'size', 'agree', 'much', 'hPa', 'apart'].map((k) => [k, +(this.storm[k] ?? 0).toFixed(2)])), mode: this.name, t: this.t }; }

  refill() { this.at_ = null; this.fresh = 0; this.was = null; this.gpu = null; this.layWays(); this.list = null; this.wake(); }
  destroy() {
    this.canvas.removeEventListener('webglcontextlost', this.lost); this.canvas.removeEventListener('webglcontextrestored', this.back);
    this.dead = true; this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

const halton = (i, b) => { let [f, r] = [1, 0]; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };

// 64 x 64 thresholds, each far from its like: what is grainy looks like fine dust and never like a pattern
let dust = null;
function* blue() {
  if (dust) return dust;
  const n = 64; const N = n * n; const r = dice(3);
  const e = new Float32Array(N); const near = [];
  for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) near.push([x, y, Math.exp(-(x * x + y * y) / (2 * 1.9 * 1.9))]);
  for (let i = 0; i < N; i++) e[i] = r() * 1e-3;
  const made = new Uint8Array(N); const taken = new Uint8Array(N);
  for (let k = 0; k < N; k++) {
    if (k % 128 === 127) yield;
    let at = 0; let least = Infinity;
    for (let i = 0; i < N; i++) if (!taken[i] && e[i] < least) { least = e[i]; at = i; }
    taken[at] = 1; made[at] = (k * 256) / N;
    for (const [x, y, g] of near) e[(((at >> 6) + y) & 63) * n + ((at + x) & 63)] += g;
  }
  return (dust = made);
}
