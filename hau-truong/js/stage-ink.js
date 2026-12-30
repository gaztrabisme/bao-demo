// The inks of the scene: the lacquer ground, the Earth's skin, lines of any width, and the lit skin of the satellite.
import {
  ShaderMaterial, InstancedBufferGeometry, InstancedBufferAttribute, Float32BufferAttribute, Mesh, Vector2, Vector3, DoubleSide,
} from '../vendor/three.min.js';

// The place on the satellite's picture of a point of the ground: the same geostationary projection as in the file
// (bao/gk2a.py `pixel`), with its ellipsoid and its longitude. `rise`: how high the satellite stands in that place's
// sky, as a cosine; below 0 it cannot see the place at all.
export const SCAN = `
uniform sampler2D uDisk; uniform sampler2D uLut; uniform float uHas;
uniform vec4 uScan; uniform vec3 uGrid; uniform vec2 uTurn; uniform vec3 uSat; uniform float uFlat;
float rise(vec3 p){ vec3 n = normalize(vec3(p.x, p.y / (uFlat * uFlat), p.z)); return dot(n, normalize(uSat - p)); }
float count(vec3 p){
  float x = p.x * uTurn.x - p.z * uTurn.y, y = -p.x * uTurn.y - p.z * uTurn.x, ahead = uGrid.z - x;
  vec2 at = uScan.zw + uScan.xy * vec2(atan(y, ahead), asin(p.y / length(vec3(ahead, y, p.y))));
  return texture2D(uDisk, (at / uGrid.x + .5) / uGrid.y).r;
}
vec3 paint(float v){ return texture2D(uLut, vec2((v * 255. + .5) / 256., .5)).rgb; }
`;

export function earthInk(shared) {
  return new ShaderMaterial({
    uniforms: shared,
    vertexShader: 'varying vec3 vAt; void main(){ vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `precision highp float; varying vec3 vAt; uniform vec3 uEye; uniform float uRound, uBands, uRim, uBand[32]; ${SCAN}
float cut(float x, float w){ float d = abs(fract(x - .5) - .5) / fwidth(x); return 1. - smoothstep(w - .5, w + .5, d); }
void main(){
  vec3 n = normalize(vec3(vAt.x, vAt.y / uFlat, vAt.z)), p = n * vec3(1., uFlat, 1.); // back onto the true ellipsoid
  float facing = dot(n, normalize(uEye - p));
  // the ground nobody has painted: lacquer cut with one set of parallels, as an engraver gives a ball its roundness
  float lat = degrees(asin(n.y)), shade = smoothstep(.0, .95, facing);
  float fine = cut(lat / 2.5, .3 + .55 * shade) * smoothstep(.04, .26, facing);
  vec3 col = mix(vec3(.082, .034, .02), vec3(.118, .047, .027), shade);
  col = mix(col, vec3(.62, .55, .43), fine * (.3 + .32 * shade));
  float up = rise(p);
  if (uHas > .5) {
    float seen = smoothstep(.02, .09, up); // the last degrees at the rim read falsely cold
    vec3 real = paint(count(p));
    if (uBands > 0.) { // one scan: the strips that are in lie open, the others are still under the lacquer
      vec3 to = p - uSat; float y = (1. - asin(to.y / length(to)) / uRim) * .5 * uBands, k = uBand[int(clamp(y, 0., uBands - 1.))];
      real = mix(mix(col, real, .1), real, smoothstep(0., .6, k));
      float line = 1. - smoothstep(.4, 1.6, abs(fract(y + .5) - .5) / fwidth(y));
      real = mix(real, vec3(.62, .7, .63), .5 * line + (1. - k) * step(.001, k) * .75);
    }
    col = mix(col, real, seen);
  }
  col *= mix(1., mix(.55, 1.04, pow(max(facing, 0.), .55)), uRound); // seen from the side the ball is given its roundness
  gl_FragColor = vec4(col, 1.);
}`,
  });
}

// Lines as flat ribbons that keep their width on the screen: a graphics card draws plain lines one dot wide, which on a
// fine screen is too thin to read. Each piece is a copy of one small rectangle.
const RIBBON_VS = `
attribute vec3 aFrom, aTo; attribute vec2 aAlong; uniform vec2 uView; uniform float uWide, uDpr, uLift;
varying float vAcross, vAlong, vFar; varying vec3 vAt;
void main(){
  mat4 m = projectionMatrix * modelViewMatrix;
  vec4 a = m * vec4(aFrom, 1.), b = m * vec4(aTo, 1.);
  float near = 1e-5; // a piece that begins behind the eye is cut where it comes into sight
  float ka = 0., kb = 1.;
  if (a.w < near && b.w > near) { ka = (near - a.w) / (b.w - a.w); a = mix(a, b, ka + 1e-4); }
  else if (b.w < near && a.w > near) { kb = (near - a.w) / (b.w - a.w); b = mix(a, b, kb - 1e-4); }
  vec2 way = (b.xy / b.w - a.xy / a.w) * uView; way = length(way) > 1e-6 ? normalize(way) : vec2(1., 0.);
  vec4 q = position.x < .5 ? a : b; float wide = uWide * uDpr, half_ = wide * .5 + 1.;
  vec2 off = vec2(-way.y, way.x) * position.y * half_ + way * (position.x - .5) * wide * .5;
  q.xy += off / uView * 2. * q.w; q.z -= uLift * q.w;
  if (a.w < near && b.w < near) q = vec4(2., 2., 2., 1.);
  vAcross = position.y * half_; vAlong = position.x < .5 ? aAlong.x : aAlong.y; vAt = position.x < .5 ? aFrom : aTo; vFar = q.w;
  gl_Position = q;
}`;
export function lineInk(shared, { color, wide = 1, alpha = 1, dash = 0, lift = 0, coast = false, fade = null, over = false }) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: !over, side: DoubleSide,
    uniforms: {
      ...(coast ? shared : {}), uView: shared.uView, uDpr: shared.uDpr, uWide: { value: wide }, uLift: { value: lift },
      uColor: { value: new Vector3(...color.map((v) => v / 255)) }, uAlpha: { value: alpha }, uDash: { value: dash }, uFade: { value: new Vector2(...(fade ?? [0, 0])) },
    },
    vertexShader: RIBBON_VS,
    fragmentShader: `precision highp float; varying float vAcross, vAlong, vFar; varying vec3 vAt;
uniform float uWide, uDpr, uAlpha, uDash; uniform vec3 uColor; uniform vec2 uFade; ${coast ? `uniform vec3 uEye; ${SCAN}` : ''}
void main(){
  float w = uWide * uDpr, a = clamp(w * .5 + .5 - abs(vAcross), 0., 1.) * min(1., w) * uAlpha; vec3 col = uColor;
  if (uDash > 0.) a *= step(fract(vAlong / uDash), .5);
  if (uFade.y > 0.) a *= mix(1., .28, smoothstep(uFade.x, uFade.y, vFar));
  ${coast ? 'a *= smoothstep(.03, .16, dot(normalize(vAt), normalize(uEye - vAt))); if (uHas > .5) { float k = smoothstep(.05, .1, rise(vAt)), l = dot(paint(count(vAt)), vec3(.3, .6, .1)); col = mix(col, vec3(.11, .04, .02), k * smoothstep(.42, .58, l)); a *= 1. + .25 * k; }' : ''}
  if (a < .004) discard; gl_FragColor = vec4(col, a);
}`,
  });
}
// `runs`: lists of points, each joined up in order. `long` measures along the line, for dashes.
export function ribbon(runs, ink) {
  const n = runs.reduce((s, r) => s + Math.max(0, r.length - 1), 0);
  const from = new Float32Array(n * 3);
  const to = new Float32Array(n * 3);
  const along = new Float32Array(n * 2);
  let k = 0;
  for (const run of runs) {
    let far = 0;
    for (let i = 1; i < run.length; i++, k++) {
      const [a, b] = [run[i - 1], run[i]];
      from.set(a, k * 3); to.set(b, k * 3);
      along[k * 2] = far; far += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); along[k * 2 + 1] = far;
    }
  }
  const g = new InstancedBufferGeometry();
  g.instanceCount = n;
  g.setAttribute('position', new Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aFrom', new InstancedBufferAttribute(from, 3));
  g.setAttribute('aTo', new InstancedBufferAttribute(to, 3));
  g.setAttribute('aAlong', new InstancedBufferAttribute(along, 2));
  return Object.assign(new Mesh(g, ink), { frustumCulled: false });
}

// Small marks that keep their size: x y z, size in css px, colour, and whether it is a ring.
export function markInk(shared) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uDpr: shared.uDpr, uAlpha: { value: 1 } },
    vertexShader: `attribute vec4 aLook; attribute float aSize; uniform float uDpr; varying vec4 vLook; varying float vSize;
void main(){ vLook = aLook; vSize = (aSize + 1.5) * uDpr; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = vSize; }`,
    fragmentShader: `precision highp float; varying vec4 vLook; varying float vSize; uniform float uDpr, uAlpha;
void main(){ float r = length(gl_PointCoord - .5) * vSize, e = vSize * .5 - .75 * uDpr, a = clamp(e - r + .5, 0., 1.);
  if (vLook.a > .5) a *= clamp(r - (e - 1.6 * uDpr) + .5, 0., 1.) + clamp(1.6 * uDpr - r + .5, 0., 1.);
  a *= uAlpha; if (a < .01) discard; gl_FragColor = vec4(vLook.rgb, a); }`,
  });
}

// The satellite's skin. Real light: the tone of a face is how squarely the sun of that moment stands to it, and the
// Earth lights what faces the Earth. The skins are those of a lacquer painter: eggshell laid in lacquer, engraved lines.
// They melt into an even tone where they are too fine to tell apart. All of it in the satellite's own axes and metres.
export function metalInk(shared, own) {
  return new ShaderMaterial({
    side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, uniforms: { ...shared, ...own },
    vertexShader: `attribute vec3 aTint; attribute vec4 aCut; attribute vec2 aSize; varying vec3 vN, vTint, vP; varying vec4 vCut; varying vec2 vSize;
void main(){ vN = normal; vTint = aTint; vCut = aCut; vSize = aSize; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `precision highp float; varying vec3 vN, vTint, vP; varying vec4 vCut; varying vec2 vSize;
uniform vec3 uSun, uFrom, uGlass; uniform float uLit, uFull; uniform mat3 uAxes; uniform vec4 uMouth; ${SCAN}
const vec3 ground = vec3(.075, .031, .018);
float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 h3(vec2 p){ return vec3(h1(p), h1(p + 17.3), h1(p + 41.7)); }
vec3 shard(vec2 x){ // how far from the nearest crack, and the number of the piece
  vec2 g = floor(x), f = fract(x), id = g; float a = 9., b = 9.;
  for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) {
    vec2 q = vec2(i, j), r = q + .08 + .84 * vec2(h1(g + q), h1(g + q + 17.3)) - f; float d = dot(r, r);
    if (d < a) { b = a; a = d; id = g + q; } else if (d < b) b = d;
  }
  return vec3(sqrt(b) - sqrt(a), id);
}
float cut(float x, float w){ float f = fwidth(x), d = abs(fract(x) - .5); return mix(w * 2., 1. - smoothstep(w - f, w + f, d), 1. - smoothstep(.22, .45, f)); }
void main(){
  vec3 n = normalize(vN), v = normalize(uFrom - vP), tint = vTint; if (dot(n, v) < 0.) n = -n;
  int skin = int(vCut.z + .5); float open = 1., gloss = .12, tight = 26.;
  if (skin == 3 || skin == 5) { // inside the camera the sun comes only through the opening
    vec2 at = vP.xy + uSun.xy / max(uSun.z, .001) * (uMouth.z - vP.z) - uMouth.xy;
    open = uSun.z > .001 ? 1. - smoothstep(.44, .56, max(abs(at.x) * .92, abs(at.y))) : 0.;
  }
  float w = 0.; vec3 inlay = ground;
  if (skin == 1) { // eggshell pressed into lacquer, inside an engraved border: pale crushed shell with hair-thin joints, here and there a piece missing
    vec2 uv = vCut.xy, e = min(uv, vSize - uv); float d = min(e.x, e.y), px = fwidth(d) + 1e-5, aa = fwidth(uv.x * 12.) + fwidth(uv.y * 12.), fine = 1. - smoothstep(.45, 1.3, aa);
    vec2 bent = uv + .035 * vec2(sin(uv.y * 9. + vCut.w), sin(uv.x * 7.3 + vCut.w * 2.)); // so that no rows can be seen
    vec3 s = shard(bent * 12. + vCut.w * 7.), m = h3(s.yz), s2 = shard(bent * 27. + s.yz * 1.7), m2 = h3(s2.yz);
    float joint = 1. - smoothstep(.0, .05 + .34 * aa, s.x), split = (1. - smoothstep(.0, .06 + .5 * aa, s2.x)) * step(.35, m.z) * (1. - smoothstep(.2, .8, aa));
    float gap = step(.98, m.y) + step(.985, m2.y) * step(.35, m.z);
    n = normalize(n + (m - .5) * .09 * fine);
    tint *= mix(1., .95 + .08 * m.x + .05 * (m2.x - .5) * step(.35, m.z), fine);
    w = mix(.15, max(max(joint * .5, split * .27), min(gap, 1.) * .62), fine); gloss = .24; tight = 34.;
    float band = 1. - smoothstep(.15 - px, .15 + px, d);
    float along = e.x < e.y ? uv.y : uv.x, rule = max(1. - smoothstep(.006, .006 + px * 1.5, abs(d - .045)), 1. - smoothstep(.006, .006 + px * 1.5, abs(d - .138)));
    float tick = cut(along / .062, .17) * smoothstep(.05, .06, d) * (1. - smoothstep(.12, .13, d));
    w = mix(w, .86 - .72 * max(rule, tick * .62), band);
  } else if (skin == 2) { // cells: each takes the light a little differently
    vec2 g = vCut.xy / vSize * vec2(8., 9.); vec3 m = h3(floor(g) + vCut.w);
    n = normalize(n + (m - .5) * .16); tint = mix(tint, vec3(.62, .72, .66), .22 * m.x); tint *= .86 + .2 * m.y;
    w = cut(g.x * 5., .07) * .2; gloss = .3; tight = 30.;
  } else if (skin == 4) w = cut(vCut.y / .05, .15) * .5;
  else if (skin == 5) w = clamp((uMouth.z - vP.z) / .62, 0., 1.) * .5 + cut((uMouth.z - vP.z) / .052, .17) * .34;
  float sun = max(0., dot(n, uSun)) * uLit * open, home = max(0., n.z);
  float day = 1. - exp(-3.4 * sun), earth = home * (.08 + .36 * uFull), rest = .1 + .1 * max(0., dot(n, vec3(-.36, -.48, .8))) + .06 * (1. - abs(n.y));
  float tone = min(1., day * .92 + earth + rest);
  vec3 col = mix(ground, tint * mix(vec3(.88, .95, .94), vec3(1.05, 1., .93), clamp(day * 1.6 - earth, 0., 1.)), tone); // the sun is warm, the light from the Earth cool
  col = mix(col, inlay, w * (.55 + .45 * smoothstep(.05, .4, tone)));
  float glint = pow(max(0., dot(n, normalize(v + uSun))), tight) * step(0., dot(n, uSun)) * uLit * open + .3 * uFull * pow(max(0., dot(n, normalize(v + vec3(0., 0., 1.)))), tight);
  col += vec3(1., .95, .84) * gloss * glint * (1. - w);
  if (skin == 3) { // the scan mirror, a little rounded here so that the whole Earth fits into it: the real picture, thrown back
    vec3 off = vP - uGlass; float r = length(off) / .3375;
    vec3 back = reflect(-v, normalize(n + off * .52)), way = uAxes * back;
    float b = dot(uSat, way), h = b * b - dot(uSat, uSat) + 1., line = 0.;
    vec3 dark = mix(vec3(.05, .035, .03), vec3(.30, .33, .30), smoothstep(-.9, 1., back.z) * .55 + .25 * r * r);
    line = cut(r * 7., .06) * .16;
    col = mix(dark, vec3(.62, .68, .62), line);
    if (b < 0. && h > 0.) { vec3 p = uSat + way * (-b - sqrt(h)); float up = rise(vec3(p.x, p.y * uFlat, p.z));
      vec3 real = uHas > .5 ? paint(count(vec3(p.x, p.y * uFlat, p.z))) : vec3(.46, .4, .3); col = mix(col, real * 1.06, smoothstep(.0, .2, up)); }
    float slide = dot(off, vec3(.8, .6, 0.)) / .3375 - (v.x * .9 + v.y * .5) * .5; // the glint: two strokes of light that run over the glass as it turns
    float g1 = 1. - smoothstep(.05, .075, abs(slide - .34)), g2 = 1. - smoothstep(.012, .03, abs(slide - .47));
    col = mix(col, vec3(1., .97, .89), max(g1 * .62, g2 * .5) * (1. - smoothstep(.86, .97, r)));
    col += vec3(1., .95, .84) * pow(max(0., dot(back, uSun)), 90.) * uLit * open;
  }
  gl_FragColor = vec4(min(col, 1.), 1.);
}`,
  });
}

// The ground of the picture: black lacquer sanded by hand. Very faint; it stands still while the scene turns.
// The ground stands still, so it is worked out once for each size and laid down as a picture afterwards.
export const layInk = (picture) => new ShaderMaterial({
  depthTest: false, depthWrite: false, uniforms: { uPicture: { value: picture } },
  vertexShader: 'varying vec2 vAt; void main(){ vAt = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }',
  fragmentShader: 'precision highp float; varying vec2 vAt; uniform sampler2D uPicture; void main(){ gl_FragColor = texture2D(uPicture, vAt); }',
});
export function groundInk(shared) {
  return new ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { uView: shared.uView, uDpr: shared.uDpr },
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `precision highp float; uniform vec2 uView; uniform float uDpr;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
void main(){
  vec2 p = gl_FragCoord.xy / uDpr;
  vec2 q = p / 260.; float a = noise(q + 3.1) * .6 + noise(q * 2.3 + 9.7) * .28 + noise(q * 5.1) * .12;
  float rub = noise(vec2(p.x / 90. + p.y / 26., p.y / 3.2 - p.x / 60.)) * noise(p / 60. + 5.); // strokes of the sanding stone
  float x = a * 9., f = fwidth(x) * 1.1, ring = 1. - smoothstep(f, f * 2., abs(fract(x) - .5));
  float fleck = step(.9975, h(floor(p / 2.))) * noise(p / 40.);
  vec3 col = vec3(.0706, .0392, .0275) + vec3(.046, .018, .010) * (a - .5) * 1.5 + vec3(.050, .031, .020) * (rub - .22) * .85 + vec3(.066, .046, .032) * ring * .28 + vec3(.19, .15, .10) * fleck * .7;
  gl_FragColor = vec4(col, 1.);
}`,
  });
}
