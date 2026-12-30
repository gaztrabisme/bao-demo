// The two sheets the graphics chip lays: `Mix` puts painted boards together under a moving camera, with the pressure
// and the disagreement inlaid; `Veil` is the lacquer that words lie on, rubbed away along a grainy edge.
import { program } from '../../js/sea/ground.js';

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const NOISE = `
float h1(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p){ vec2 i = floor(p), f = p - i; f *= f * (3. - 2. * f);
  return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + vec2(1.)), f.x), f.y); }
float grain(vec2 c){ return .50 * vn(c / 46.) + .32 * vn(c / 13. + 7.) + .18 * vn(c / 2.1 + 31.); }
// what is already sanded free, seen from the point that was touched; .y is the rim, where the older coats show
vec2 sanded(vec2 c, vec2 at, float R){ float d = distance(c, at) + (grain(c) - .5) * 170.; return vec2(smoothstep(R + 5., R - 5., d), smoothstep(9., 1., abs(d - R + 5.))); }`;

const MIX = `#version 300 es
precision highp float;
uniform vec2 uRes, uCam, uTouch; uniform float uDpr, uScale, uLayA, uLayB, uSand;
uniform sampler2D uP0, uP1, uP2, uP3, uField; uniform vec4 uV[4]; uniform vec3 uS[4]; // camera and strength; size, base or not
uniform vec4 uBox; uniform vec3 uHome;
out vec4 o;
${NOISE}
vec4 lay(sampler2D t, vec2 m, vec4 v, vec3 s){
  vec2 q = (m - v.xy) * v.z / s.xy; q = vec2(q.x + .5, .5 - q.y);
  vec2 e = min(q, 1. - q);
  float a = s.z > .5 ? 1. : v.w * smoothstep(0., .07, e.x) * smoothstep(0., .07, e.y);
  return vec4(texture(t, clamp(q, .001, .999)).rgb, a);
}
vec3 layer(float k, vec3 c, vec2 m, vec2 px){
  if (k < .5) return c;
  if (k > 2.5) return c * .62;
  vec2 q = (m - uBox.xy) / uBox.zw, e = min(q, 1. - q);
  float in_ = smoothstep(.02, .15, min(e.x, e.y) + (grain(px) - .5) * .09);
  vec2 f = texture(uField, clamp(q, 0., 1.)).rg;
  if (k < 1.5) { // pressure: cinnabar where it is low, the lines of equal pressure in eggshell
    float low = clamp((14. - f.x) / 22., 0., 1.);
    vec3 tint = mix(vec3(.030, .075, .080), mix(vec3(.36, .060, .030), vec3(.92, .52, .16), smoothstep(.45, 1., low)), smoothstep(.0, .5, low));
    tint *= .82 + .36 * grain(px * .8 + 60.);
    float at = f.x / 2., w = fwidth(at), line = 1. - smoothstep(.6, 1.5, abs(fract(at + .5) - .5) / max(w, 1e-4));
    vec3 r = mix(c, tint + c * .35, .74);
    return mix(c * .7, mix(r, vec3(.95, .88, .72), line * .62), in_);
  }
  // disagreement: eggshell laid piece by piece, denser where the runs differ more
  vec2 g = m * 5.2, id = floor(g), b = g - id; float d1 = 9., d2 = 9., n = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 k2 = vec2(i, j), s = id + k2; float r = h1(s), d = length(k2 + vec2(r, h1(s + 19.)) * .8 + .1 - b);
    if (d < d1) { d2 = d1; d1 = d; n = h1(s + 5.); } else d2 = min(d2, d);
  }
  float dense = smoothstep(.5, 5.5, f.y), on = smoothstep(n - .06, n + .06, dense * 1.08) * smoothstep(.02, .10, d2 - d1);
  vec3 egg = mix(vec3(.66, .58, .43), vec3(.96, .90, .77), h1(floor(n * 900.) + vec2(3.))) * (.86 + .22 * grain(px));
  return mix(c * .7, mix(c * .55 + vec3(.05, .02, .01), egg, on * .88), in_);
}
void main(){
  vec2 c = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 m = uCam + vec2(c.x - uRes.x * .5, uRes.y * .5 - c.y) / uScale;
  vec3 col = lay(uP0, m, uV[0], uS[0]).rgb;
  vec4 t = lay(uP1, m, uV[1], uS[1]); col = mix(col, t.rgb, t.a);
  t = lay(uP2, m, uV[2], uS[2]); col = mix(col, t.rgb, t.a);
  t = lay(uP3, m, uV[3], uS[3]); col = mix(col, t.rgb, t.a);
  vec2 s = sanded(c, uTouch, uSand);
  if (uLayA + uLayB > .01) {
    vec3 a = layer(uLayA, col, m, c), b = layer(uLayB, col, m, c);
    col = mix(a, b, s.x);
    col = mix(col, mix(vec3(.55, .10, .05), vec3(.96, .74, .34), grain(c * 2.3)), s.y * .75 * step(.5, abs(uLayA - uLayB)));
  }
  float away = distance(c, uHome.xy);
  col += vec3(.50, .31, .11) * (exp(-away / 40.) * .7 + exp(-away / 150.) * .18) * uHome.z * (.7 + .5 * grain(c));
  o = vec4(col, 1.);
}`;

const VEIL = `#version 300 es
precision highp float;
uniform vec2 uRes, uHouse; uniform float uDpr, uWash; uniform vec3 uOld, uNew; uniform vec4 uSheet; // top, left, bottom, how solid
out vec4 o;
${NOISE}
void main(){
  vec2 c = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  float g = grain(c), rough = (g - .5) * 34.;
  rough = (vn(vec2(c.x / 90., 1.)) - .5) * 12. + (vn(vec2(c.x / 17., 5.)) - .5) * 5. + (g - .5) * 5.;
  float up = uSheet.z - (uRes.y - c.y), side = uSheet.y - c.x, down = uSheet.x - c.y;
  float B = up + rough, L = side + rough * 1.5, T = down + rough;
  float soft = clamp(uSheet.y * .26, 1., 190.);
  float a = max(max(smoothstep(-3., 5., B), smoothstep(-soft * .55, soft, L)), smoothstep(-26., 22., T));
  if (a < .004) { o = vec4(0.); return; }
  vec2 s = sanded(c, uHouse, uWash);
  vec3 col = mix(uOld, uNew, s.x);
  col *= .84 + .34 * (.6 * vn(c / 120.) + .4 * g);
  col += vec3(.30, .20, .08) * step(.9935, h1(floor(c / 1.7))) * vn(c / 60. + 9.) * .8;       // dust of gold in the coat
  float free_ = 1. - smoothstep(-soft * .5, soft * .2, L), wear = smoothstep(.34, .62, vn(vec2(c.x / 38., 4.)));  // the older coats at the sanded edge
  col = mix(col, vec3(.36, .062, .030), smoothstep(11., 2., abs(B - 6.)) * free_ * .85 * step(1., uSheet.z));
  col = mix(col, mix(vec3(.62, .40, .15), vec3(1., .82, .45), vn(c / 9.)), smoothstep(2.2, .6, abs(B - 2.5)) * free_ * wear * step(1., uSheet.z));
  col = mix(col, mix(vec3(.50, .10, .05), vec3(.95, .74, .36), g), s.y * .6);
  a *= uSheet.w;
  o = vec4(col * a, a);
}`;

class Sheet {
  constructor(canvas, fs, alpha) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('no webgl');
    this.p = program(gl, VS, fs);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(this.p.p);
  }
  u(name) { return this.p.u[name] ?? null; }
  texture() {
    const { gl } = this;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    return t;
  }
  go() { const { gl, canvas } = this; gl.viewport(0, 0, canvas.width, canvas.height); gl.drawArrays(gl.TRIANGLES, 0, 3); }
}

export class Mix extends Sheet {
  constructor(canvas) {
    super(canvas, MIX, false);
    this.field = this.texture();
    this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RG16F, 1, 1, 0, this.gl.RG, this.gl.FLOAT, new Float32Array([12, 0]));
    this.box = [0, 0, 1, 1];
  }
  upload(tex, canvas) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  }
  setField({ nx, ny, data, box }) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.field);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, nx, ny, 0, gl.RG, gl.FLOAT, data);
    this.box = box;
  }
  draw({ w, h, dpr, cam, plates, layers: [a, b], touch, sand, home }) {
    const { gl } = this;
    gl.uniform2f(this.u('uRes'), w, h);
    gl.uniform1f(this.u('uDpr'), dpr);
    gl.uniform2f(this.u('uCam'), cam.x, cam.y);
    gl.uniform1f(this.u('uScale'), cam.s);
    gl.uniform1f(this.u('uLayA'), a);
    gl.uniform1f(this.u('uLayB'), b);
    gl.uniform2f(this.u('uTouch'), ...touch);
    gl.uniform1f(this.u('uSand'), sand);
    gl.uniform4f(this.u('uBox'), ...this.box);
    gl.uniform3f(this.u('uHome'), ...home);
    const v = new Float32Array(16);
    const s = new Float32Array(12);
    for (let i = 0; i < 4; i++) {
      const p = plates[i] ?? plates[0];
      v.set([p.cam.x, p.cam.y, p.cam.s, plates[i] ? p.alpha.v : 0], i * 4);
      s.set([p.w, p.h, i ? 0 : 1], i * 3);
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.uniform1i(this.u(`uP${i}`), i);
    }
    gl.uniform4fv(this.u('uV[0]'), v);
    gl.uniform3fv(this.u('uS[0]'), s);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.field);
    gl.uniform1i(this.u('uField'), 4);
    this.go();
  }
}

export class Veil extends Sheet {
  constructor(canvas) { super(canvas, VEIL, true); }
  draw({ w, h, dpr, sheet, old, now, wash, house }) {
    const { gl } = this;
    gl.uniform2f(this.u('uRes'), w, h);
    gl.uniform1f(this.u('uDpr'), dpr);
    gl.uniform4f(this.u('uSheet'), ...sheet);
    gl.uniform3f(this.u('uOld'), ...old.map((c) => c / 255));
    gl.uniform3f(this.u('uNew'), ...now.map((c) => c / 255));
    gl.uniform1f(this.u('uWash'), wash);
    gl.uniform2f(this.u('uHouse'), ...house);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.go();
  }
}
