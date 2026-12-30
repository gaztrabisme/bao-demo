// The painted board itself: lacquer sea over silver leaf, brown land, the shore. It is painted once for each
// view and forecast step, then kept as a plain picture, so it costs nothing while the wind blows and it stays
// when the graphics chip lets the page down. Kinds: 'wind', 'calm' (no weather in it), 'lines' (no data).
import { COAST, VIETNAM, SWING, clamp, between, dice } from './geo.js';

const KIND = { wind: 0, calm: 1, lines: 2 };

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const HEAD = `#version 300 es
precision highp float;
uniform vec2 uRes;      // css px
uniform vec2 uCam;      // map degrees at the centre
uniform float uScale;   // css px per degree
uniform sampler2D uNoise;
uniform vec4 uStorm;    // its middle in map degrees, how much of it there is (0..1), its reach in degrees
out vec4 o;
float ringOf(float r){ return smoothstep(.10, .75, r) * (1. - smoothstep(1.1, uStorm.w, r)); }`;

// Brush marks laid along the wind: noise smeared along each streamline, longer where the wind is stronger.
const BRUSH = `${HEAD}
uniform float uPix; uniform sampler2D uWind; uniform vec4 uBox; uniform float uGrain, uLong; // uLong: 1 with a storm, more without one
vec2 wind(vec2 m){ return texture(uWind, clamp((m - uBox.xy) / uBox.zw, 0., 1.)).rg; }
vec2 drawn(vec2 m){ // the way the brush takes: with the wind, and without a storm swinging to either side of it (as in strokes.js)
  vec2 v = wind(m), p = m * uScale; if (uLong <= 1.) return v;
  float a = SWING * (sin(dot(p, vec2(.0190, .0085)) + 1.3) + .6 * sin(dot(p, vec2(-.0130, .0250)) + 4.1)), c = cos(a), s = sin(a);
  return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}
void main(){
  vec2 m = uCam + (gl_FragCoord.xy * uPix - uRes * .5) / uScale;
  vec2 e = min(m - uBox.xy, uBox.xy + uBox.zw - m);
  float speed = length(wind(m)), fine = 0., wide = 0., sum = 0.;
  int steps = uLong > 1. ? STEPS * 3 : STEPS;
  float pull = 1. + 1.5 * uStorm.z * ringOf(distance(m, uStorm.xy)); // round a storm the brush is drawn longer
  for (int side = 0; side < 2; side++) {
    vec2 q = m; float way = side == 0 ? 1. : -1.;
    for (int i = 0; i < steps; i++) {
      vec2 v = drawn(q); float s = length(v), t = float(i) / float(steps), k = (.5 + .5 * cos(3.14159 * t)) * (side == 1 && i == 0 ? 0. : 1.);
      fine += texture(uNoise, q * uGrain).r * k; wide += texture(uNoise, q * uGrain * .23 + .37).a * k; sum += k;
      q += way * v / max(s, .5) * (.55 + .85 * min(s / 13., 1.5)) * (22. / float(steps)) * pull * uLong / uScale;
    }
  }
  o = vec4(clamp((fine / sum - .5) * 2.9 + .5, 0., 1.), clamp((wide / sum - .5) * 3. + .5, 0., 1.),
    clamp(speed / 40., 0., 1.), smoothstep(-.2, 1.4, min(e.x, e.y)));
}`;

const BOARD = `${HEAD}
uniform float uDpr, uKind; uniform sampler2D uBrush, uCoast, uVietnam; uniform vec4 uCoastBox, uVietnamBox; uniform vec3 uHome; uniform vec2 uLight;
float vietnam(vec2 m){ // 1 inside the country
  vec2 q = (m - uVietnamBox.xy) / uVietnamBox.zw;
  if (any(lessThan(q, vec2(0.))) || any(greaterThan(q, vec2(1.)))) return -.5;
  return texture(uVietnam, vec2(q.x, 1. - q.y)).r - .5;
}
float shore(vec2 m){
  vec2 q = clamp((m - uCoastBox.xy) / uCoastBox.zw, .001, .999);
  float v = texture(uCoast, vec2(q.x, 1. - q.y)).r * 2. - 1.;
  return .5 * v / max(1. - abs(v), .02);
}
vec4 N(vec2 p){ return texture(uNoise, p / 256.); }
void main(){
  vec2 c = gl_FragCoord.xy / uDpr;                  // css px, y up
  vec2 m = uCam + (c - uRes * .5) / uScale;
  vec4 n0 = N(c * .9), n1 = N(c * .31 + 40.), n2 = N(m * uScale * .12);
  float d = shore(m), px = 1. / uScale, wild = smoothstep(94.2, 98.5, m.x) * smoothstep(.4, 2.6, m.y); // west and south of the data the board is bare lacquer
  d = mix(-2., d, step(94.2, m.x) * step(.4, m.y));
  float sea = smoothstep(-.7 * px, .7 * px, d), line = (1. - smoothstep(.5, 1.5, abs(d) * uScale)) * wild;
  float gloss = exp(-dot(uLight - c, uLight - c) / 260000.);
  vec3 col;
  if (uKind > 1.5) {
    // the drawing before any colour: chalk on the first grey coat, the shore repeated outwards as on old charts
    float worn = n2.b * .6 + n1.b * .4;
    col = mix(vec3(.105, .098, .092), vec3(.165, .155, .146), worn) + .035 * gloss;
    float chalk = .55 + .45 * smoothstep(.35, .62, n0.r * .5 + n1.r * .5);
    float ripple = 0.;
    for (int i = 1; i < 6; i++) { float at = float(i) * (6. + 1.6 * float(i)); ripple += (1. - smoothstep(.3, 1.2, abs(d * uScale - at))) * (.44 - .075 * float(i)); }
    col += vec3(.80, .765, .70) * (line * .92 + ripple * wild * .8) * chalk;
    float hatch = 1. - smoothstep(.35, 1.1, abs(fract((c.x + c.y) / 9.) - .5) * 9.);
    col += vec3(.80, .765, .70) * hatch * (1. - sea) * wild * smoothstep(1.4, .0, -d) * .13 * chalk;
    float vn = vietnam(m), here = (1. - sea) * smoothstep(-.7 * px, .7 * px, vn); // only the country is hatched twice, so it stands out of the chalk
    float cross_ = 1. - smoothstep(.35, 1.1, abs(fract((c.x - c.y) / 7.) - .5) * 7.);
    col += vec3(.80, .765, .70) * here * (.10 + .16 * cross_ * chalk);
  } else {
    vec4 L = texture(uBrush, c / uRes);
    float sp = L.b * 40., has = L.a;
    if (uKind > .5) { L.r = .5 + (n1.r - .5) * .5; L.g = n2.b; sp = 3.; has = 1.; }
    // The mean of 64 storms in 64 places is a weak wind. So a storm is painted as one: gold arms winding in along
    // the wind, and a dark eye. How strongly depends on how many of the tries have it, not on a wind speed.
    vec2 q = m - uStorm.xy; float r = length(q), storm = uKind < .5 ? uStorm.z : 0., ring = storm * ringOf(r);
    float turn = atan(q.y, q.x) + log(max(r, .05)) / .46 + (n2.b - .5) * 1.1;
    float arms = .5 + .5 * cos(turn * 2.), thin = .5 + .5 * cos(turn * 5. + 1.7);
    float arm = ring * smoothstep(.12, .95, arms * .72 + thin * .28);
    sp = max(sp, 25. * ring);
    L.r = mix(L.r, clamp(L.r * .92 + arm * .34 - (1. - arms) * .20, 0., 1.), ring); L.g = mix(L.g, clamp(L.g * .55 + .55 * arm, 0., 1.), ring);
    has = max(has, ring);
    float blow = smoothstep(4., 19., sp), gale = smoothstep(13., 24., sp);
    // green lacquer over silver leaf; in strong wind the ground warms to brown and the leaf turns gold
    vec3 deep = mix(vec3(.011, .044, .041), vec3(.030, .112, .098), n2.b * .75 + L.g * .4);
    deep = mix(deep, mix(vec3(.040, .024, .015), vec3(.118, .064, .028), L.g), gale * .85);
    // sheets of leaf laid by hand: each takes the lacquer a little differently and the joins show
    vec2 lq = mat2(.995, .10, -.10, .995) * m * uScale / 86. + (n1.ba - .5) * .10; vec2 id = floor(lq), f = fract(lq);
    float sheet = fract(sin(dot(id, vec2(12.99, 78.23))) * 4375.85);
    float edge = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)) * 86.;
    float join = 1. - smoothstep(.4, 2.2, edge + (n0.b - .5) * 3.);
    float mark = smoothstep(.40, .98, L.r) * (.45 + .75 * L.g);
    vec3 silver = mix(vec3(.36, .56, .50), vec3(.84, .72, .47), smoothstep(6., 16., sp));
    vec3 water = deep * (.74 + .5 * L.r * has) + silver * mark * mix(.30, .84, blow) * (.62 + .72 * sheet) * has * .46;
    water += silver * (.030 + .060 * sheet * sheet) * (.4 + gloss) * (.5 + n2.b) * (1. - gale);
    water = mix(water, silver * .34, join * .46 * n1.b * (1. - gale));
    water += silver * smoothstep(.42, .95, L.g) * (.07 + .16 * gloss) * has;
    water += silver * step(.990, n0.r) * step(.55, n1.g) * .42 * (.3 + L.g);
    water += vec3(.84, .62, .29) * arm * smoothstep(.42, .92, L.r) * .26;
    water *= 1. - .82 * storm * (1. - smoothstep(.10, .52, r));
    water *= mix(.6, 1., has) * (1. - .34 * exp(-max(d, 0.) * 7.));
    float grain = N(vec2(m.x * 1.7 + m.y * .9, m.y * .55 - m.x * .5) * uScale * .8).b;
    vec3 land = mix(vec3(.066, .026, .017), vec3(.118, .047, .026), grain * .55 + n2.b * .45);
    land += vec3(.12, .055, .026) * exp(min(d, 0.) * 5.) * .45 * wild + vec3(.10, .045, .02) * gloss * .3;
    // Vietnam is laid in old gold under the lacquer: small sheets, their joins, and places worn through to the brown
    float vn = vietnam(m), here = smoothstep(-.8 * px, .8 * px, vn), rim = 1. - smoothstep(.4, 1.3, abs(vn) * uScale);
    vec2 gq = mat2(.94, .34, -.34, .94) * c / 34. + (n1.ba - .5) * .34; gq.x += .5 * mod(floor(gq.y), 2.) + .3 * fract(floor(gq.y) * .37);
    vec2 gf = fract(gq);
    float leaf = fract(sin(dot(floor(gq), vec2(12.99, 78.23))) * 4375.85), seam = min(min(gf.x, 1. - gf.x), min(gf.y, 1. - gf.y)) * 34.;
    vec3 gold = mix(vec3(.255, .150, .042), vec3(.450, .300, .105), leaf * .30 + n2.b * .42 + grain * .32);
    gold *= 1. + (.24 * n0.r - .05) * (1. - smoothstep(.2, 1.6, seam)); // where two sheets overlap the gold is a little thicker
    gold = mix(gold, land * 1.7, smoothstep(.50, .78, n1.b * .62 + n0.g * .38) * .62);
    gold *= .86 + .22 * exp(min(d, 0.) * 2.5);
    land = mix(land, gold, here);
    land = mix(land, vec3(.60, .44, .20), rim * .55 * wild * (1. - sea));
    land += silver * ring * smoothstep(.45, .95, L.r) * .30 * (.4 + .6 * arm);
    col = mix(land, mix(land * .7, water, wild), sea);
    col = mix(col, mix(vec3(.46, .36, .24), vec3(.90, .70, .34), here), line * mix(.55, .85, here));
    vec2 h = c - ((uHome.xy - uCam) * uScale + uRes * .5); float away = length(h);
    col += vec3(.50, .31, .11) * (exp(-away / 40.) * .85 + exp(-away / 150.) * .20) * uHome.z * (.55 + .5 * mix(grain, L.r * 1.5, sea));
  }
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 110.;
  o = vec4(col, 1.);
}`;

let grains = null;
function noise() { // 256 x 256: three fine grains and, in blue, one cloudy one
  if (grains) return grains;
  const n = 256;
  const r = dice(64);
  const soft = () => {
    const a = Float32Array.from({ length: n * n }, r);
    return a.map((v, i) => {
      const at = (x, y) => a[(((i >> 8) + y) & 255) * n + ((i + x) & 255)];
      return 0.5 + 1.35 * ((v * 2 + at(1, 0) + at(-1, 0) + at(0, 1) + at(0, -1)) / 6 - 0.5);
    });
  };
  const fine = [soft(), soft(), soft()];
  const cloud = new Float32Array(n * n);
  let total = 0;
  for (let cells = 4, amp = 1; cells <= 128; cells *= 2, amp *= 0.58) {
    const g = Float32Array.from({ length: cells * cells }, r);
    total += amp;
    for (let i = 0; i < n * n; i++) {
      const fx = ((i & 255) / n) * cells;
      const fy = ((i >> 8) / n) * cells;
      const x = fx | 0;
      const y = fy | 0;
      const u = between(0, 1, fx - x);
      const v = between(0, 1, fy - y);
      const p = (k, l) => g[((y + l) % cells) * cells + ((x + k) % cells)];
      cloud[i] += amp * ((p(0, 0) * (1 - u) + p(1, 0) * u) * (1 - v) + (p(0, 1) * (1 - u) + p(1, 1) * u) * v);
    }
  }
  grains = new Uint8Array(n * n * 4);
  const byte = (v) => clamp(Math.round(v * 255), 0, 255);
  for (let i = 0; i < n * n; i++) {
    grains.set([byte(fine[0][i]), byte(fine[1][i]), byte((cloud[i] / total - 0.5) * 1.8 + 0.5), byte(fine[2][i])], i * 4);
  }
  return grains;
}

export function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  const u = {};
  for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
    const { name } = gl.getActiveUniform(p, i);
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u, at: (name) => gl.getAttribLocation(p, name) };
}
export function isWeak(gl) { // no graphics chip: the processor paints
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return /swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

// One off-screen easel, shared by every view of the painting.
class Easel {
  constructor(coast) {
    this.canvas = document.createElement('canvas');
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('no webgl');
    this.weak = isWeak(gl);
    this.brush = program(gl, VS, BRUSH.replaceAll('STEPS', this.weak ? '12' : '22').replace('SWING', SWING.toFixed(2)));
    this.board = program(gl, VS, BOARD);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.noise = this.texture(gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise());
    this.coast = this.texture(gl.CLAMP_TO_EDGE);
    this.vietnam = this.texture(gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, coast.vietnam.w, coast.vietnam.h, 0, gl.RED, gl.UNSIGNED_BYTE, coast.vietnam.px);
    this.wind = this.texture(gl.CLAMP_TO_EDGE);
    this.marks = this.texture(gl.CLAMP_TO_EDGE);
    this.frame = gl.createFramebuffer();
  }

  texture(wrap) {
    const { gl } = this;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, wrap);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    return t;
  }

  paint(coast, { w, h, dpr, cam, kind, field, home, light, storm }) {
    const { gl, canvas } = this;
    const W = Math.round(w * dpr);
    const H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) Object.assign(canvas, { width: W, height: H });
    const use = ({ p, u }) => {
      gl.useProgram(p);
      gl.uniform2f(u.uRes, w, h);
      gl.uniform2f(u.uCam, cam.x, cam.y);
      gl.uniform1f(u.uScale, cam.s);
      gl.uniform4f(u.uStorm, storm?.x ?? 0, storm?.y ?? 0, storm?.much ?? 0, storm?.reach ?? 3);
      return u;
    };
    const bind = (unit, tex, where) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(where, unit); };
    gl.activeTexture(gl.TEXTURE0);
    if (this.shore !== coast.px) { // with or without the islands that have a frame of their own
      gl.bindTexture(gl.TEXTURE_2D, this.coast);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, coast.w, coast.h, 0, gl.RED, gl.UNSIGNED_BYTE, coast.px);
      this.shore = coast.px;
    }
    if (kind === 'wind') {
      const q = Math.min(1.5, dpr) * (this.weak ? 0.75 : 1);
      const fw = Math.round(w * q);
      const fh = Math.round(h * q);
      gl.bindTexture(gl.TEXTURE_2D, this.wind);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, field.nx, field.ny, 0, gl.RG, gl.FLOAT, field.data);
      gl.bindTexture(gl.TEXTURE_2D, this.marks);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.marks, 0);
      gl.viewport(0, 0, fw, fh);
      const u = use(this.brush);
      gl.uniform1f(u.uPix, w / fw);
      gl.uniform1f(u.uGrain, cam.s / (256 * 1.75));
      gl.uniform1f(u.uLong, storm ? 1 : 2.4);
      gl.uniform4f(u.uBox, field.west, field.south, field.width, field.height);
      bind(1, this.noise, u.uNoise);
      bind(0, this.wind, u.uWind);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, W, H);
    const u = use(this.board);
    gl.uniform1f(u.uDpr, dpr);
    gl.uniform1f(u.uKind, KIND[kind]);
    gl.uniform4f(u.uCoastBox, COAST.west, COAST.south, COAST.width, COAST.height);
    gl.uniform4f(u.uVietnamBox, VIETNAM.west, VIETNAM.south, VIETNAM.width, VIETNAM.height);
    gl.uniform3f(u.uHome, home?.x ?? 0, home?.y ?? 0, home ? 1 : 0);
    gl.uniform2f(u.uLight, light[0] * w, light[1] * h);
    bind(1, this.noise, u.uNoise);
    bind(2, this.coast, u.uCoast);
    bind(3, this.vietnam, u.uVietnam);
    bind(0, this.marks, u.uBrush);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.isContextLost()) throw new Error('lost');
    return canvas;
  }
}

// The same board without WebGL: flat colours, the shore, brighter water where the wind is stronger.
function plainBoard(coast, { w, h, dpr, cam, kind, field, home, storm }) {
  const k = Math.min(1, dpr);
  const W = Math.round(w * k);
  const H = Math.round(h * k);
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const v = [0, 0];
  const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  for (let j = 0, o = 0; j < H; j++) {
    const y = cam.y - (j / k - h / 2) / cam.s;
    for (let i = 0; i < W; i++, o += 4) {
      const x = cam.x + (i / k - w / 2) / cam.s;
      const d = x < 94.2 || y < 0.4 ? -2 : coast.at(x, y);
      const vn = d < 0.1 && coast.home(x, y);
      const sea = between(-0.7, 0.7, d * cam.s);
      const line = 1 - between(0.5, 1.6, Math.abs(d) * cam.s);
      let c;
      if (kind === 'lines') c = mix(vn && sea < 0.5 ? [66, 62, 57] : [34, 32, 30], [205, 196, 180], line * 0.85);
      else {
        const sp = kind === 'wind' ? Math.hypot(...field.at(x, y, v)) : 3;
        const r = storm ? Math.hypot(x - storm.x, y - storm.y) : 9;
        const ring = storm ? storm.much * between(0.1, 0.8, r) * (1 - between(1.1, storm.reach, r)) : 0;
        c = mix(mix(vn ? [84, 54, 20] : [24, 10, 6], [5, 24, 21], sea), [70, 58, 34], sea * between(5, 26, sp));
        const arm = 0.5 + 0.5 * Math.cos(2 * (Math.atan2(y - (storm?.y ?? 0), x - (storm?.x ?? 0)) + Math.log(Math.max(r, 0.05)) / 0.46));
        c = mix(c, mix([44, 26, 13], [214, 168, 88], arm), ring * (0.35 + 0.65 * sea));
        if (home) c = mix(c, [150, 96, 36], 0.6 * Math.exp((-Math.hypot(x - home.x, y - home.y) * cam.s) / 40));
        c = mix(c, vn ? [230, 178, 87] : [117, 92, 61], line * 0.7);
      }
      img.data.set([c[0], c[1], c[2], 255], o);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

let easel = null;
export function paintBoard(coast, view) {
  for (let tries = 0; tries < 2; tries++) { // a lost easel is set up again once
    try {
      easel ??= new Easel(coast);
      return easel.paint(coast, view);
    } catch { easel = null; }
  }
  return plainBoard(coast, view);
}
