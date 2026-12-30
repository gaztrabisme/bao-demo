// The sheet that becomes a ball. Every point of the ground has two places: on the flat Mercator map, held against the
// Earth where the camera stands, and on the true ellipsoid. `uBend` leads from the first to the second. The picture,
// the painting and the coastlines all go through this one function, so nothing can slip against anything else.
import { ShaderMaterial, BufferGeometry, Float32BufferAttribute, Mesh, Vector2, Vector3, Vector4, DoubleSide } from '../../hau-truong/vendor/three.min.js';
import { earthInk, lineInk, ribbon } from '../../hau-truong/js/stage-ink.js';
import { FLAT, add, cross, mix, place, up } from '../../hau-truong/js/stage-geo.js';
import { mercY } from '../../js/sea/geo.js';

const RAD = Math.PI / 180;
export const latOf = (y) => Math.atan(Math.sinh(y * RAD)) / RAD;
const EGG = [244, 234, 213];

export const BEND = `
uniform float uBend, uDeg, uLiftUp; uniform vec2 uAnchor; uniform vec3 uFoot, uEast, uNorth;
const float E2 = ${(1 - FLAT * FLAT).toFixed(10)}, RADI = .017453292519943295;
vec3 sheet(vec2 off){ return uFoot + (uEast * off.x + uNorth * off.y) * uDeg; }
vec3 bent(vec3 p){ // from a place on the ellipsoid
  vec3 q = p * (1. + uLiftUp);
  if (uBend >= 1.) return q;
  float lon = atan(-p.z, p.x) / RADI, t = p.y / (${(FLAT * FLAT).toFixed(10)} * length(p.xz)), y = sign(t) * log(abs(t) + sqrt(t * t + 1.)) / RADI;
  return mix(sheet(vec2(mod(lon - uAnchor.x + 540., 360.) - 180., y - uAnchor.y)), q, uBend);
}`;

export class Bend {
  constructor() {
    this.u = {
      uBend: { value: 0 }, uDeg: { value: 1 }, uLiftUp: { value: 0.0002 }, uAnchor: { value: new Vector2() },
      uFoot: { value: new Vector3() }, uEast: { value: new Vector3() }, uNorth: { value: new Vector3() },
    };
  }
  // where the sheet touches the ball: map degrees
  hold(x, y) {
    const lat = latOf(y);
    Object.assign(this, { x, y, foot: place(lat, x), out: up(lat, x), east: [-Math.sin(x * RAD), 0, -Math.cos(x * RAD)] });
    this.north = cross(this.out, this.east);
    this.deg = Math.hypot(this.foot[0], this.foot[2]) * RAD; // Earth radii in one map degree: here sheet and ball agree
    this.u.uAnchor.value.set(x, y);
    this.u.uDeg.value = this.deg;
    this.u.uFoot.value.set(...this.foot);
    this.u.uEast.value.set(...this.east);
    this.u.uNorth.value.set(...this.north);
  }
  set k(v) { this.u.uBend.value = v; }
  get k() { return this.u.uBend.value; }
  at(x, y) { // the same in numbers: map degrees -> space
    const flat = add(add(this.foot, this.east, (((x - this.x + 540) % 360) - 180) * this.deg), this.north, (y - this.y) * this.deg);
    return mix(flat, place(latOf(y), x), this.k);
  }
}

// ---- the ground: the real picture, and the painting lying on it until it is sanded away
const COAT = `
varying vec2 vOff; // map degrees from the anchor
uniform vec2 uAnchor, uHome; uniform sampler2D uShot, uStrokes, uOver, uBoard; uniform vec4 uShotAt, uOverAt, uBoardAt, uBox; uniform float uInk, uFront, uLoose, uFeather, uLive;
float h1(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p){ vec2 i = floor(p), f = p - i; f *= f * (3. - 2. * f);
  return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + vec2(1.)), f.x), f.y); }
vec3 coat(vec3 real){
  vec2 m = vOff + uAnchor, far = max(uBox.xy - m, m - uBox.zw);
  float px = length(fwidth(vOff)), fine = 1. - smoothstep(.05, .22, px); // too fine to be seen from here: left out
  vec2 a = mat2(.80, .60, -.60, .80) * m, b = mat2(.34, .94, -.94, .34) * m; a += .5 * vec2(vn(b / .7 + 3.), vn(b / .7 + 60.)); // turned and bent, so that no squares show
  float g = .66 * vn(a / 3.4 + 40.) + .25 * vn(b / 1.3 + a / 5. + 7.) + .09 * mix(.5, vn(a / .13 + b / .4 + 31.), fine);
  float d = max(distance(m, uHome) - uFront, max(far.x, far.y) - uLoose) + (g - .5) * 6.; // what is outside is sanded free
  float soft = .10 + px, there = 1. - smoothstep(-soft, soft, d);
  if (there < .002 && d > 1.6) return real;
  vec2 q; vec3 col;
  if (uLive > .5) { // painted anew in each picture for just what is in sight
    col = texture2D(uShot, clamp(vOff * uShotAt.zw + uShotAt.xy, 0., 1.)).rgb;
    q = vOff * uOverAt.zw + uOverAt.xy; vec4 o = texture2D(uOver, clamp(q, 0., 1.)); vec2 n = min(q, 1. - q); col = mix(col, col * (1. - o.a) + o.rgb, step(0., min(n.x, n.y)));
  } else {
  q = vOff * uBoardAt.zw + uBoardAt.xy; col = texture2D(uBoard, clamp(q, .001, .999)).rgb;
  q = vOff * uShotAt.zw + uShotAt.xy; vec2 e = min(q, 1. - q); float in_ = min(e.x, e.y), whole = uFeather > 0. ? smoothstep(0., uFeather, in_) : 1.;
  if (in_ > -.02) { q = clamp(q, 0., 1.);
    vec3 shot = texture2D(uShot, q).rgb; vec4 s = texture2D(uStrokes, q) * uInk, o = texture2D(uOver, q);
    shot = shot * (1. - s.a) + s.rgb; shot = shot * (1. - o.a) + o.rgb; col = mix(col, shot, whole); } }
  // the older coats at the sanded edge: gold leaf, then cinnabar, then the ground
  float rim = smoothstep(1.5, .1, d) * step(0., d), leaf = smoothstep(.20, .05, abs(d + .10)) * smoothstep(.42, .72, vn(m / 3.1 + 3.));
  vec3 under = mix(vec3(.30, .055, .028), vec3(.075, .030, .018), smoothstep(.1, 1.1, d));
  col = mix(mix(real, under, rim * .8), col, there);
  return mix(col, vec3(.93, .72, .36), leaf * .5);
}
void main(){`;
const CAP_VS = `varying vec3 vAt; varying vec2 vOff; ${BEND}
void main(){
  vOff = position.xy; float lon = (uAnchor.x + position.x) * RADI, y = (uAnchor.y + position.y) * RADI;
  float t = .5 * (exp(y) - exp(-y)), c = 1. / sqrt(1. + t * t), s = t * c, r = 1. / sqrt(1. - E2 * s * s);
  vAt = vec3(c * cos(lon) * r, s * r * (1. - E2), -c * sin(lon) * r);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(mix(sheet(vOff), vAt, uBend), 1.);
}`;
const swap = (text, a, b) => { if (!text.includes(a)) throw new Error(`the ink has changed: ${a}`); return text.replaceAll(a, b); };

export function capMesh(shared, bend, coat) {
  const [W, H] = [200, 220]; // one map degree is one square; beyond that the ball itself is seen
  const at = [];
  const index = [];
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) at.push(i - W / 2, j - H / 2, 0);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i; index.push(a, a + 1, a + W + 2, a, a + W + 2, a + W + 1); }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(at, 3));
  g.setIndex(index);
  const ink = new ShaderMaterial({
    side: DoubleSide, uniforms: { ...shared, ...bend.u, ...coat }, vertexShader: CAP_VS,
    fragmentShader: swap(swap(earthInk(shared).fragmentShader, 'void main(){', COAT), 'vec4(col, 1.)', 'vec4(coat(col), 1.)'),
  });
  return Object.assign(new Mesh(g, ink), { frustumCulled: false, renderOrder: -1 });
}
export const coatUniforms = (textures) => ({
  ...Object.fromEntries(Object.entries(textures).map(([k, t]) => [k, { value: t }])), uHome: { value: new Vector2() }, uShotAt: { value: new Vector4() }, uOverAt: { value: new Vector4() }, uLive: { value: 0 }, uBoardAt: { value: new Vector4() },
  uBox: { value: new Vector4() }, uInk: { value: 1 }, uFront: { value: 999 }, uLoose: { value: 999 }, uFeather: { value: 0 },
});

// The coastlines, bent with the ground. Round Vietnam the finer set is used, elsewhere the coarser one; never both.
export function coastMesh(shared, bend, { world, near, box: [w, s, e, n] }) {
  const runs = [];
  const inBox = (x, y) => x > w && x < e && y > s && y < n;
  const onEdge = (a, b) => [[0, w], [0, e], [1, s], [1, n]].some(([k, v]) => Math.abs(a[k] - v) < 0.02 && Math.abs(b[k] - v) < 0.02);
  const trace = (rings, bad) => {
    for (const r of rings) {
      let run = [];
      const cut = () => { if (run.length > 1) runs.push(run); run = []; };
      for (let i = 0; i <= r.length; i += 2) {
        const p = i < r.length ? [r[i], r[i + 1]] : [r[0], r[1]];
        const was = i ? [r[i - 2], r[i - 1]] : null;
        if (was && bad(was, p)) cut();
        run.push(place(p[1], p[0]));
      }
      cut();
    }
  };
  trace(world, (a, b) => (Math.abs(a[0]) > 179.9 && Math.abs(b[0]) > 179.9) || (a[1] < -89 && b[1] < -89) || Math.abs(a[0] - b[0]) > 180 || inBox((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
  trace(near, onEdge);
  const ink = lineInk({ ...shared }, { color: EGG, wide: 0.9, alpha: 0.55, coast: true, lift: 0.00004 });
  Object.assign(ink.uniforms, bend.u);
  ink.vertexShader = swap(swap(swap(ink.vertexShader, 'void main(){', `${BEND}\nvoid main(){`), 'vec4(aFrom, 1.)', 'vec4(bent(aFrom), 1.)'), 'vec4(aTo, 1.)', 'vec4(bent(aTo), 1.)');
  return ribbon(runs, ink);
}
export { mercY };
