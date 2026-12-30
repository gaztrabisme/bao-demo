// Everything the graphics chip is told. Units: map degrees (longitude, Mercator latitude) for places, css px for
// the look of lines and grain, storm units (degrees / size) inside the cloud, height 0 to 1 from sea to cirrus.

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision mediump sampler3D;
`;
export const QUAD = `${HEAD}
void main(){ gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }`;

// ---------------------------------------------------------------- noise that repeats without a seam, made once
const HASH = `
uvec3 pcg(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 h3(ivec3 p, int n, int seed){ p = ((p % n) + n) % n; return vec3(pcg(uvec3(p + seed * 101 + 7))) / 4294967295.; }
float perlin(vec3 p, int n, int seed){
  ivec3 i = ivec3(floor(p)); vec3 f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.); float c[8];
  for (int k = 0; k < 8; k++) { ivec3 o = ivec3(k & 1, (k >> 1) & 1, k >> 2); c[k] = dot(normalize(h3(i + o, n, seed) * 2. - 1.), f - vec3(o)); }
  return mix(mix(mix(c[0], c[1], u.x), mix(c[2], c[3], u.x), u.y), mix(mix(c[4], c[5], u.x), mix(c[6], c[7], u.x), u.y), u.z);
}
float worley(vec3 p, int n, int seed){
  ivec3 i = ivec3(floor(p)); vec3 f = fract(p); float d = 1.;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec3 o = ivec3(x, y, z); vec3 q = vec3(o) + h3(i + o, n, seed) - f; d = min(d, dot(q, q)); }
  return 1. - sqrt(d);
}`;
export const NOISE3 = `${HEAD}${HASH}
uniform float uZ, uN; out vec4 o;
void main(){
  vec3 p = vec3(gl_FragCoord.xy / uN, uZ);
  float a = 0., k = 1.; for (int i = 0; i < 3; i++) { int n = 4 << i; a += k * perlin(p * float(n), n, i); k *= .5; }
  float w1 = worley(p * 5., 5, 11), w2 = worley(p * 10., 10, 12), w3 = worley(p * 20., 20, 13);
  float w = w1 * .6 + w2 * .28 + w3 * .12, pf = clamp(a * .75 + .5, 0., 1.);
  float pw = clamp((pf - (w - 1.)) / (2. - w) , 0., 1.);                       // soft clouds with billows cut into them
  o = vec4(clamp((pw - .42) * 2.2, 0., 1.), clamp(w1 * .35 + w2 * .42 + w3 * .23, 0., 1.), clamp(w2 * .5 + w3 * .5, 0., 1.), pf);
}`;
export const NOISE2 = `${HEAD}${HASH}
uniform float uN; out vec4 o;
void main(){
  vec3 p = vec3(gl_FragCoord.xy / uN, .5); ivec2 c = ivec2(gl_FragCoord.xy);
  float cloud = 0., mid = 0., k = 1.; for (int i = 0; i < 5; i++) { int n = 4 << i; cloud += k * perlin(p * float(n), n, 21 + i); k *= .58; }
  k = 1.; for (int i = 0; i < 3; i++) { int n = 32 << i; mid += k * perlin(p * float(n), n, 31 + i); k *= .6; }
  float fine = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) fine += h3(ivec3(c + ivec2(x, y), 0), int(uN), 5).x * (x == 0 && y == 0 ? 2. : x == 0 || y == 0 ? 1. : 0.);
  float w = worley(p * 24., 24, 41);
  o = vec4(clamp((fine / 6. - .5) * 1.4 + .5, 0., 1.), clamp(mid * .95 + .5, 0., 1.), clamp(cloud * .8 + .5, 0., 1.), w);
}`;

// ---------------------------------------------------------------- the ground: lacquer sea, brown land, Vietnam in old gold
const GROUND_UTIL = `
uniform sampler2D uCoast, uVietnam, uGrain; uniform vec4 uCoastBox, uVietnamBox;
float vietnam(vec2 m){ vec2 q = (m - uVietnamBox.xy) / uVietnamBox.zw; if (any(lessThan(q, vec2(0.))) || any(greaterThan(q, vec2(1.)))) return -.5; return texture(uVietnam, vec2(q.x, 1. - q.y)).r - .5; }
float shore(vec2 m){ vec2 q = clamp((m - uCoastBox.xy) / uCoastBox.zw, .001, .999); float v = texture(uCoast, vec2(q.x, 1. - q.y)).r * 2. - 1.; return .5 * v / max(1. - abs(v), .02); }
`;
export const GROUND = `${HEAD}
uniform vec2 uRes, uCam, uLight; uniform float uDpr, uScale; out vec4 o; ${GROUND_UTIL}
vec4 N(vec2 p){ return texture(uGrain, p / 512.); }
float h1(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
vec3 paint(vec2 m, float s, float d, float vn, float sea, float gloss){ // s: px in a degree, in whole doublings, so the grain holds to the map while the camera moves
  vec2 c = m * s; vec4 n0 = N(c * .9), n1 = N(c * .31 + 40.), n2 = N(c * .13);
  float px = 1. / uScale;
  // the sea: green lacquer over silver leaf laid by hand; deeper and blacker away from the shore
  float far_ = 1. - exp(-max(d, 0.) * .55);
  vec3 water = mix(vec3(.030, .118, .106), vec3(.015, .062, .061), far_) * (.78 + .50 * n2.b);
  vec2 lq = mat2(.995, .10, -.10, .995) * c / 92. + (n1.gb - .5) * .12, id = floor(lq), f = fract(lq);
  float sheet = h1(id + 3.), join = 1. - smoothstep(.4, 2.4, min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)) * 92. + (n0.r - .5) * 3.);
  vec3 silver = vec3(.34, .55, .48);
  water += silver * (.010 + .030 * sheet * sheet) * (.35 + .9 * gloss) * (.3 + 1.2 * n2.b);
  water = mix(water, silver * .26, join * .22 * smoothstep(.40, .75, n1.b));
  water += silver * smoothstep(.80, .92, n0.r) * smoothstep(.50, .8, n1.g) * .20;
  water *= 1. - .30 * exp(-max(d, 0.) * 9.);
  // the land
  float grain = N(vec2(c.x * 1.7 + c.y * .9, c.y * .55 - c.x * .5) * .8).b;
  vec3 land = mix(vec3(.078, .036, .024), vec3(.146, .064, .036), grain * .55 + n2.b * .45);
  land += vec3(.12, .055, .026) * exp(min(d, 0.) * 5.) * .40 + vec3(.10, .045, .02) * gloss * .22;
  float here = smoothstep(-.8 * px, .8 * px, vn);
  vec2 gq = mat2(.94, .34, -.34, .94) * c / 34. + (n1.gb - .5) * .34; gq.x += .5 * mod(floor(gq.y), 2.) + .3 * fract(floor(gq.y) * .37);
  vec2 gf = fract(gq); float leaf = h1(floor(gq) + 17.), seam = min(min(gf.x, 1. - gf.x), min(gf.y, 1. - gf.y)) * 34.;
  vec3 gold = mix(vec3(.250, .146, .040), vec3(.455, .302, .104), leaf * .30 + n2.b * .42 + grain * .32);
  gold *= 1. + (.24 * n0.r - .05) * (1. - smoothstep(.2, 1.6, seam));
  gold = mix(gold, land * 1.7, smoothstep(.50, .78, n1.b * .62 + n0.g * .38) * .55);
  gold *= .86 + .26 * exp(min(d, 0.) * 2.5);
  return mix(mix(land, gold, here), water, sea);
}
void main(){
  vec2 c = gl_FragCoord.xy / uDpr, m = uCam + (c - uRes * .5) / uScale;
  float d = shore(m), px = 1. / uScale, edge = smoothstep(93.6, 97.5, m.x) * smoothstep(.2, 2.6, m.y);
  d = mix(-2., d, step(93.6, m.x) * step(.2, m.y));
  float sea = smoothstep(-.7 * px, .7 * px, d), vn = vietnam(m), gloss = exp(-dot(uLight - c, uLight - c) / (uRes.x * uRes.x * .13));
  float l = log2(uScale), k = floor(l), f = smoothstep(.35, .65, l - k);
  vec3 col = f < 1. ? paint(m, exp2(k), d, vn, sea, gloss) : vec3(0.);
  if (f > 0.) col = mix(col, paint(m, exp2(k + 1.), d, vn, sea, gloss), f);
  float grain = N(m * exp2(k)).b, here = smoothstep(-.8 * px, .8 * px, vn), rim = 1. - smoothstep(.4, 1.3, abs(vn) * uScale);
  col = mix(col, vec3(.60, .44, .20), rim * .50 * (1. - sea));
  col = mix(col, mix(vec3(.055, .025, .016), col, edge), 1.);
  float line = (1. - smoothstep(.5, 1.5, abs(d) * uScale)) * edge;
  col = mix(col, mix(vec3(.38, .29, .18), vec3(.92, .72, .35), here), line * mix(.50, .88, here));
  o = vec4(col, 1.);
}`;

// ---------------------------------------------------------------- the storm
// How the cloud turns: faster near the middle. Two copies of the same flow, each carried a short while and faded into
// the other, so the arms are drawn out by the wind but never wind up.
const FLOW = `
uniform vec4 uStorm;  // middle x, y (map degrees), size (degrees for one storm unit), strength 0..1
uniform vec4 uShape;  // how well the runs agree, how much storm there is, lopsidedness x, y
uniform float uClock, uHalf; // seconds of cloud time; half width of the baked square, storm units
const float SPAN = 11.;
float omega(float r){ return (.66 / (1. + pow(r / .46, 1.4)) + .030) * mix(.45, 1., uStorm.w); }
vec2 turn(vec2 q, float a){ float c = cos(a), s = sin(a); return vec2(c * q.x - s * q.y, s * q.x + c * q.y); }
void phases(out vec2 tau, out vec2 w, out vec2 salt){
  vec2 f = fract(uClock / SPAN + vec2(0., .5)), n = floor(uClock / SPAN + vec2(0., .5));
  tau = (f - .5) * SPAN; w = 1. - abs(2. * f - 1.); w = w * w * (3. - 2. * w); w /= length(w); salt = fract(n * .377 + vec2(0., .5));
}`;

// The body of the storm seen from above, once for each picture: how much cloud, how high, how much ice cloud.
export const BODY = `${HEAD}${FLOW}
uniform sampler3D uNoise; uniform float uN; out vec4 o;
vec4 two(vec2 q, float r, float freq, float drawn, float z){ // noise carried round, drawn out along the arms
  vec2 tau, w, salt; phases(tau, w, salt); float a = drawn * log(max(r, .12)), om = omega(r);
  vec4 A = texture(uNoise, vec3(turn(q, a - om * tau.x) * freq, z + salt.x)), B = texture(uNoise, vec3(turn(q, a - om * tau.y) * freq, z + salt.y));
  return clamp(.5 + (A - .5) * w.x + (B - .5) * w.y, 0., 1.);
}
float shreds(float t, float r, float n, float m, float z){ // noise many times longer along the arm than across it, carried round
  vec2 tau, w, salt; phases(tau, w, salt); float om = omega(r), lr = log(max(r, .2));
  return clamp((texture(uNoise, vec3((t - om * tau.x) / 6.2831853 * n, lr * m, z + salt.x)).a - .5) * w.x + (texture(uNoise, vec3((t - om * tau.y) / 6.2831853 * n, lr * m, z + salt.y)).a - .5) * w.y, -.5, .5);
}
void main(){
  vec2 q = (gl_FragCoord.xy / uN * 2. - 1.) * uHalf; float r0 = length(q);
  float pw = uStorm.w, agree = uShape.x; vec2 dir = q / max(r0, .001);
  float side = dot(uShape.zw, dir) * smoothstep(.25, 1.1, r0);                // more cloud where the wind is stronger
  float formed = smoothstep(.34, .72, pw);
  if (formed < 1.) { vec4 pull = two(q, r0, .24, .5, .55); q += (1. - formed) * ((pull.ra - .5) * vec2(.42, .62) - uShape.zw * .55 * smoothstep(1.8, .2, r0)); r0 = length(q); dir = q / max(r0, .001); }   // a loose low has no true middle
  vec4 big = two(q, r0, .21, 1.0, .13), mid = two(q, r0, .62, 1.3, .41), low = two(q, r0, 1.15, .9, .77), tiny = two(q, r0, 2.3, .5, .27);
  float wob = big.a - .5, wob2 = mid.a - .5, r = r0 / (1. + .42 * side);
  r *= 1. + (.34 * wob + .16 * wob2) * smoothstep(.12, 1., r0) * mix(1.7, 1., pw);
  // the arms: rolled along a logarithmic spiral, one leading and lesser ones between
  float th = atan(q.y, q.x), psi = th + mix(1.7, 2.65, formed) * log(max(r, .06)) - uClock * .065 * mix(.4, 1., pw) + mix(4.2, 1.5, formed) * wob;
  float a1 = .5 + .5 * cos(psi), a2 = .5 + .5 * cos(3. * psi + 2.2 + wob * 2.6 + wob2 * 1.6), a3 = .5 + .5 * cos(7. * psi + 1.1 + wob * 5. + wob2 * 3.);
  float arms = a2 * (.40 + .30 * a1) + a3 * .28 + a1 * .12, grain = low.g * .40 + tiny.g * .60 - .5, ma = mid.a - .5, la = low.a - .5;
  float t0 = th + mix(1.7, 2.65, formed) * log(max(r0, .06)) + .8 * wob, sh = mix(la, shreds(t0, r0, 4., .42, .35), smoothstep(.30, .85, r0)), sh2 = mix(tiny.a - .5, shreds(t0, r0, 11., 1.1, .65), smoothstep(.30, .85, r0)), soft = sh * .60 + sh2 * .34;
  float outer = smoothstep(.95, 1.6, r), g = mix(grain, soft, outer);                                    // small heads near the middle, drawn-out shreds further out
  // the shield: whole and dense, its rim eaten away
  float shield = smoothstep(1.62 + .60 * (arms - .5), .84, r + 1.9 * mix(grain, soft, .7) * smoothstep(.5, 1.2, r) - .30 * (mid.r - .5));
  shield *= 1. - .55 * smoothstep(.46, .16, arms + (mid.g - .5) * .5) * smoothstep(.62, 1.2, r);
  // the arms further out: many small towers, crowded along the line of the arm and ever fewer outward
  float crowd = smoothstep(.22, .86, arms + mix(mid.r - .5, .5 * ma + .9 * sh, outer) * .42 + .16 * side) * smoothstep(4., 1.3, r);
  float bands = smoothstep(-.10, mix(.50, .86, outer), crowd * .80 - (.44 - 2.1 * g - .5 * grain * outer) * mix(.30, 1., smoothstep(.9, 2.2, r))) * mix(1., .74, smoothstep(1.1, 3., r));
  float whole = max(shield, bands);
  // a low that has not formed: one soft mass pushed to the windier side of the middle, and one loose arm that leaves it and thins out
  vec2 away = uShape.zw / max(length(uShape.zw), .05), qm = q - away * .34;
  float mass = smoothstep(1.08, .06, length(qm) * (1. - .22 * dot(away, qm / max(length(qm), .001))) + 1.5 * wob + .9 * ma + .7 * sh);
  float turnOf = th - atan(away.y, away.x + 1e-4), along = mod(turnOf + .75 + 3.1415927, 6.2831853) / 6.2831853;     // 0 where the arm begins, 1 a whole turn on
  float line = mix(.50, 2.15, along), arm = exp(-pow((r0 - line + .75 * wob + .34 * ma) / mix(.46, .27, along), 2.)) * smoothstep(.0, .20, along) * smoothstep(.90, .36, along);
  float heaps = 1. - (1. - mass) * (1. - arm * .88), patches = smoothstep(.05, 1.02, heaps + (.80 * sh + .45 * sh2 + .45 * la + .30 * ma) * smoothstep(.0, .25, heaps) * mix(1., .45, smoothstep(.5, 1., mass)));
  float C = mix(patches * .86, whole, formed);
  // the eye: only in a storm strong enough to have one
  float eye = smoothstep(.52, .86, pw) * mix(.35, 1., smoothstep(.15, .65, agree)), re = mix(.30, .19, pw);
  float re_ = r0 * (1. + .20 * wob2 + .10 * (low.a - .5)), hole = smoothstep(re * .74, re * 1.10, re_);
  C *= mix(1., hole, eye);
  float wall = exp(-pow((r0 - re * 1.65) / .17, 2.)) * eye;
  // how high: a broad flat shield with the wall above it, and single towers of every height beyond
  float flat_ = shield * formed, H = mix(.36 + .95 * g + .14 * crowd, .66 + .30 * grain + .20 * (arms - .5) * smoothstep(.25, .9, r) + .16 * (mid.r - .5) + .20 * smoothstep(.62, .85, low.g * .5 + mid.g * .5) * smoothstep(.35, .7, r), flat_);
  H = mix(H, .34 + .34 * smoothstep(.0, .7, heaps) + .15 * ma + .08 * sh + .11 * la + .10 * grain, 1. - formed) + .20 * wall; H *= mix(.80, 1., pw);
  H *= mix(1., smoothstep(re * .55, re * 1.55, re_) * .55 + .45, eye);           // the wall leans back like the steps of a stadium
  H *= smoothstep(0., .5, C) * .5 + .5;
  // where ice cloud streams out of the top (its strands are drawn with the light, where the picture is finer)
  float ice = smoothstep(3.7, .8, r * (1. - .22 * side) + 2.2 * (big.g - .5) + 1.1 * (mid.g - .5)) * smoothstep(.30, 1.1, r) * mix(.62, 1., pw);
  float much = uShape.y, edge = smoothstep(uHalf, uHalf * .84, r0);
  C *= smoothstep(0., .25, much); C = clamp(C - (1. - much) * .22, 0., 1.);
  o = vec4(C * edge, clamp(H, .04, 1.) , ice * much * edge * .9, 1.);
}`;

// What stands in the light: below which height a place lies in shade, how dark the shadow on the sea, and how high the
// cloud reaches anywhere near (the ray begins there and not in empty air).
export const SHADE = `${HEAD}
uniform sampler2D uBody; uniform vec3 uSun; uniform vec2 uReach; uniform float uN, uHalf; out vec4 o;
void main(){
  vec2 u = gl_FragCoord.xy / uN, k = uSun.xy * .5 / uHalf; float high = 0., dark = 0., near = 0.;
  for (int i = 0; i < 22; i++) {
    float s = (float(i) + .5) / 22.; s = 1.9 * s * s + .02; float dz = s * uSun.z;
    vec4 b = textureLod(uBody, u + k * s, 1.); float c = smoothstep(.10, .55, b.r);
    high = max(high, b.g * c - dz); dark += c * smoothstep(-.05, .12, b.g - dz) * (.25 + s) * .24 + b.b * .012;
  }
  for (int j = -2; j <= 2; j++) for (int i = -1; i <= 1; i++) { vec4 b = textureLod(uBody, u + vec2(i, j) * uReach, 2.); near = max(near, max(b.g * step(.004, b.r), b.b > .01 ? .93 : 0.)); }
  o = vec4(clamp(high, 0., 1.), 1. - exp(-dark * 1.5), near, 1.);
}`;

// The light in the cloud: one ray for each point of a smaller picture. Out: light, thinness, height, how much is hidden.
export const MARCH = `${HEAD}${FLOW}
uniform sampler2D uBody, uShade, uBlue; uniform sampler3D uNoise;
uniform vec2 uRes, uCam, uJit; uniform vec4 uLean; uniform vec3 uSun; uniform float uPix, uScale, uFrame, uAmount; uniform int uSteps;
out vec4 o;
mat2 M1, M2, F1, F2; vec2 W, Z; float soft_, loose, pale, lod1, lod2, lodB; // which size of each picture fits, reckoned once: inside a ray that may stop early the chip cannot tell
vec2 uvOf(vec2 q){ return q * .5 / uHalf + .5; }
float strands(vec2 q){ // out from the middle, bending the other way than the arms
  float r = max(length(q), .2), lr = log(r), t = atan(q.y, q.x) - .62 * lr * lr * sign(lr) + .25 * lr; vec3 s = vec3(t / 6.2831853, lr, uClock);
  float a = textureLod(uNoise, vec3(s.x * 2., s.y * .30 - s.z * .003, .85), 0.).a; s.x += (a - .5) * .07;
  float b = textureLod(uNoise, vec3(s.x * 7., s.y * .62 - s.z * .010, .2), 0.).a, c = textureLod(uNoise, vec3(s.x * 19., s.y * .9 - s.z * .018, .6), 0.).a, d = textureLod(uNoise, vec3(s.x * 53., s.y * 1.5 - s.z * .03, .4), 0.).a;
  float v = a * .55 + b * .46 + c * .32 + d * .14 - .235; return mix(.32, smoothstep(.36, .84, v), smoothstep(.7, 1.5, r));
}
float rough(vec2 q, float z){ vec4 n = .5 + (textureLod(uNoise, vec3(M1 * q, z * .55 + Z.x), lod1) - .5) * W.x + (textureLod(uNoise, vec3(M2 * q, z * .55 + Z.y), lod1) - .5) * W.y; return clamp(mix(n.g * .80 + n.b * .20, .5 + (n.a - .5) * 1.5, loose), 0., 1.); }
float billow(vec2 q, float z){ // two sizes of cauliflower; runs that disagree: a softer cloud
  vec4 n = .5 + (textureLod(uNoise, vec3(M1 * q, z * .55 + Z.x), lod1) - .5) * W.x + (textureLod(uNoise, vec3(M2 * q, z * .55 + Z.y), lod1) - .5) * W.y;
  vec4 m = .5 + (textureLod(uNoise, vec3(F1 * q, z * 1.3 + Z.y), lod2) - .5) * W.x + (textureLod(uNoise, vec3(F2 * q, z * 1.3 + Z.x), lod2) - .5) * W.y;
  return clamp(.5 + mix((n.g - .5) * .95 + (m.g - .5) * .85 + (m.a - .5) * .25, (n.a - .5) * .70 + (n.g - .5) * .45 + (m.a - .5) * .45 + (m.g - .5) * .60, loose), 0., 1.);   // loose cloud is shreds, not heads
}
float solid(vec4 b, float z){ float h = z / max(b.g, .02); return b.r * smoothstep(1.05, .60, h) * smoothstep(-.10, .12, h); }
float bite(float s, float z){ return mix(mix(.98, .50, smoothstep(.25, 1., s)), mix(.80, .46, smoothstep(.1, .9, s)), loose) * soft_; } // rims and tops are eaten most
float dens(vec2 q, float z, out vec4 b){
  b = textureLod(uBody, uvOf(q), lodB); float s = solid(b, z); if (s < .01) return 0.;
  s = s * s * (1.6 - .6 * s); float cut = (1. - billow(q, z)) * bite(s, z) + (1. - uAmount) * .9;
  return max(clamp((s - cut) / max(1. - cut, .05), 0., 1.), .05 * s * s * uAmount);                       // a breath of mist holds the towers together
}
float seen(vec2 q, float z, out vec4 b){ b = textureLod(uBody, uvOf(q), lodB); float s = solid(b, z); if (s < .01) return 0.; float cut = (1. - rough(q, z)) * bite(s, z); return clamp((s - cut) / max(1. - cut, .05), 0., 1.); }
void main(){
  vec2 c = (gl_FragCoord.xy + uJit) * uPix, m = uCam + (c - uRes * .5) / uScale;
  vec2 lean = uLean.xy + (c - uRes * .5) / uRes.y * uLean.z, q0 = (m - uStorm.xy) / uStorm.z;
  o = vec4(0.); if (max(abs(q0.x), abs(q0.y)) > uHalf) return;
  float top = textureLod(uShade, uvOf(q0), 0.).b; if (top <= .003) return;
  float r = length(q0), a = .8 * log(max(r, .14)), om = omega(r); vec2 tau; phases(tau, W, Z);
  float f = 1.25; vec2 e1 = turn(vec2(1., 0.), a - om * tau.x) * f, e2 = turn(vec2(1., 0.), a - om * tau.y) * f;
  M1 = mat2(e1.x, e1.y, -e1.y, e1.x); M2 = mat2(e2.x, e2.y, -e2.y, e2.x);
  float b0 = mix(2.1, .5, max(smoothstep(.8, 1.5, r), 1. - smoothstep(.34, .72, uStorm.w))) * log(max(r, .14)); e1 = turn(vec2(1., 0.), b0 - om * tau.x) * 3.1; e2 = turn(vec2(1., 0.), b0 - om * tau.y) * 3.1; // the finest strands lie along the arms
  F1 = mat2(e1.x, e1.y, -e1.y, e1.x); F2 = mat2(e2.x, e2.y, -e2.y, e2.x);
  soft_ = mix(.82, 1., uShape.x); float blur_ = 1.7 * (1. - uShape.x), unit = uPix / uScale / uStorm.z, n3 = float(textureSize(uNoise, 0).x);
  lod1 = max(0., log2(unit * n3 * 1.25) + .2) + blur_; lod2 = max(0., log2(unit * n3 * 3.1) + .2) + blur_; lodB = max(0., log2(unit * float(textureSize(uBody, 0).x) * .5 / uHalf));
  pale = 1. - smoothstep(.34, .72, uStorm.w); loose = max(pale, .55 * smoothstep(1., 1.6, r));
  float jit = fract(texelFetch(uBlue, ivec2(gl_FragCoord.xy) & 63, 0).r + uFrame * .61803399);
  float out_ = mix(1., .60, smoothstep(1.3, 2.7, r));
  int steps = uSteps - int(pale * float(uSteps) * .25 + .5);                  // soft cloud needs fewer looks
  float T = 1., lit = 0., thin = 0., high = 0., dz = top / float(steps); bool iced = false; vec4 b;
  for (int i = 0; i < steps; i++) {
    float z = top - (float(i) + jit) * dz; vec2 q = q0 - (z - uLean.w) * lean;
    if (!iced && z < .92) { // the ice cloud is one thin sheet
      iced = true; vec4 under = textureLod(uBody, uvOf(q), lodB); float ice = under.b * (1. - .85 * loose * smoothstep(.12, .55, under.r)) * uAmount * mix(1., 1.35, smoothstep(.8, 1.6, r)); if (ice > .004) ice *= strands(q); float al = 1. - exp(-ice * .66);
      float sh = textureLod(uShade, uvOf(q), 0.).r; float l = mix(.62, .96, smoothstep(.97, .6, sh));
      lit += T * al * l; thin += T * al; high += T * al * .92; T *= 1. - al;
    }
    float d = dens(q, z, b); if (d <= .004) continue;
    // light: the far shade from the baked map, the near one from two looks towards the sun
    float sh = textureLod(uShade, uvOf(q), 0.).r, open = smoothstep(-.16, .06, z - sh);
    vec4 b1, b2; float n1 = seen(q + uSun.xy * .045, z + uSun.z * .045, b1); b2 = textureLod(uBody, uvOf(q + uSun.xy * .13), lodB); float n2 = solid(b2, z + uSun.z * .13) * .62;
    float t = d * .25 + n1 * .75 + n2 * 1.05, sun = max(exp(-t * 1.0), .66 * exp(-t * .16)) * mix(.12, 1., open);
    float face = clamp(.95 - mix(4.2, 2.6, loose) * (b1.g - b.g) - 1.5 * (b2.g - b.g), .30, 1.25);                 // slopes that look at the light
    float l = sun * face * 1.95 + .20 * smoothstep(-.1, .8, z) * smoothstep(.1, 1., z / max(b.g, .05)) + .04 * (1. - T); l *= 1. + .24 * pale;
    float al = 1. - exp(-d * dz * mix(2.6, mix(12., 34., uShape.x) * mix(1., .42, loose), smoothstep(.20, .85, b.r) * smoothstep(.0, .45, d) * out_));
    lit += T * al * l; thin += T * al * (1. - smoothstep(.0, .30, d)) * open; high += T * al * z; T *= 1. - al;
    if (T < .015) { T = 0.; break; }
  }
  o = vec4(lit, thin, high, 1. - T);
}`;

// Pictures laid one over the other while the cloud turns under them: grain becomes smoothness.
export const SETTLE = `${HEAD}${FLOW}
uniform sampler2D uNow, uOld; uniform vec2 uRes, uCam, uCam0; uniform float uPix, uScale, uScale0, uKeep, uDt, uFree; out vec4 o;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), e = textureSize(uNow, 0) - 1;
  vec4 n = texelFetch(uNow, p, 0), lo = n, hi = n;
  for (int k = 0; k < 8; k++) { ivec2 d = ivec2[8](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1), ivec2(1, 1), ivec2(-1, 1), ivec2(1, -1), ivec2(-1, -1))[k]; vec4 s = texelFetch(uNow, clamp(p + d, ivec2(0), e), 0); lo = min(lo, s); hi = max(hi, s); }
  vec2 m = uCam + (gl_FragCoord.xy * uPix - uRes * .5) / uScale, q = (m - uStorm.xy) / uStorm.z;
  q = turn(q, -omega(length(q)) * uDt); m = uStorm.xy + q * uStorm.z;
  vec2 u = ((m - uCam0) * uScale0 + uRes * .5) / uRes; vec4 h = texture(uOld, u); if (uFree < .5) h = clamp(h, lo, hi);
  float k = any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.))) ? 0. : uKeep;
  o = mix(n, h, k);
}`;

// ---------------------------------------------------------------- the whole picture
export const FINAL = `${HEAD}
uniform sampler2D uGround, uCloud, uShade, uWind, uField, uBlue; uniform sampler3D uNoise; ${GROUND_UTIL}${FLOW}
uniform vec2 uRes, uCam, uLight, uCloudRes; uniform vec4 uWindBox, uFieldBox, uLean, uOn; uniform vec3 uHome, uSun; uniform float uDpr, uScale, uHas, uPace, uAsk;
out vec4 o; // uOn: cloud, pressure, spread, how solid the cloud lies
vec4 N(vec2 p){ return texture(uGrain, p / 512.); }
vec4 sharp(sampler2D t, vec2 u, vec2 size){ // Catmull-Rom in five looks
  vec2 p = u * size, c = floor(p - .5) + .5, f = p - c, f2 = f * f, f3 = f2 * f;
  vec2 w0 = -.5 * f3 + f2 - .5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1., w3 = .5 * f3 - .5 * f2, w2 = 1. - w0 - w1 - w3, w12 = w1 + w2;
  vec2 a = (c - 1.) / size, b = (c + w2 / w12) / size, d = (c + 2.) / size;
  vec4 s = texture(t, vec2(b.x, a.y)) * w12.x * w0.y + texture(t, vec2(a.x, b.y)) * w0.x * w12.y + texture(t, b) * w12.x * w12.y + texture(t, vec2(d.x, b.y)) * w3.x * w12.y + texture(t, vec2(b.x, d.y)) * w12.x * w3.y;
  return max(s / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.);
}
vec3 smoothField(vec2 u){ // B-spline in four looks: value of both numbers, so that lines have no corner
  vec2 size = vec2(textureSize(uField, 0)), p = u * (size - 1.) , i = floor(p), f = p - i, g = 1. - f;
  vec2 w0 = g * g * g / 6., w1 = (4. - 6. * f * f + 3. * f * f * f) / 6., w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, a = (i - 1. + w1 / g0 + .5) / size, b = (i + 1. + w3 / g1 + .5) / size;
  return vec3((texture(uField, a).rg * g0.x + texture(uField, vec2(b.x, a.y)).rg * g1.x) * g0.y + (texture(uField, vec2(a.x, b.y)).rg * g0.x + texture(uField, b).rg * g1.x) * g1.y, 1.);
}
vec3 egg(float l){ // from the deep of the lacquer, green and cool, up to polished egg-shell
  vec3 c = mix(vec3(.020, .040, .036), vec3(.078, .112, .100), smoothstep(.0, .16, l));
  c = mix(c, vec3(.270, .285, .250), smoothstep(.09, .26, l));
  c = mix(c, vec3(.660, .620, .530), smoothstep(.20, .42, l));
  c = mix(c, vec3(.930, .895, .805), smoothstep(.36, .60, l));
  return mix(c, vec3(1., .990, .950), smoothstep(.56, .86, l));
}
vec3 fine(vec2 q, vec2 sun, float r){ // the smallest detail, drawn at full size where the volume cannot reach: fibres along the flow and small heads, both lit from the side
  vec2 tau, w, salt; phases(tau, w, salt); float om = omega(r), lr = log(max(r, .14)), unit = 1. / (uScale * uDpr * uStorm.z), n3 = float(textureSize(uNoise, 0).x); vec4 f = vec4(0.);
  float l1 = max(0., log2(unit * n3 * 2.6)) , l2 = max(0., log2(unit * n3 * 5.2));
  for (int i = 0; i < 2; i++) { vec2 e = turn(vec2(1., 0.), 2.3 * lr - om * tau[i]), g = turn(vec2(1., 0.), .5 * lr - om * tau[i]);
    mat2 A = mat2(e.x, e.y, -e.y, e.x), B = mat2(g.x, g.y, -g.y, g.x); float z = salt[i];
    float a0 = textureLod(uNoise, vec3(A * q * 2.6, z), l1).a, a1 = textureLod(uNoise, vec3(A * (q + sun * .022) * 2.6, z), l1).a, b0 = textureLod(uNoise, vec3(B * q * 5.2, z + .4), l2).g, b1 = textureLod(uNoise, vec3(B * (q + sun * .009) * 5.2, z + .4), l2).g;
    f += w[i] * vec4(a0 - .5, a0 - a1, b0 - .5, b0 - b1); }
  return vec3(f.y * .62, f.w * .60, f.z + .5 * f.x);
}
void main(){
  vec2 c = gl_FragCoord.xy / uDpr, m = uCam + (c - uRes * .5) / uScale;
  vec3 col = texelFetch(uGround, ivec2(gl_FragCoord.xy), 0).rgb;
  float d = shore(m), sea = smoothstep(-.7 / uScale, .7 / uScale, d) * smoothstep(93.6, 97.5, m.x), vn = vietnam(m);
  float gloss = exp(-dot(uLight - c, uLight - c) / (uRes.x * uRes.x * .13));
  // the skin of the sea, carried by the wind: light on low swells
  float lvl = log2(uScale), k = floor(lvl), ff = smoothstep(.3, .7, lvl - k); vec2 wd = vec2(0.);
  if (sea > .002) {
    wd = uHas > .5 ? texture(uWind, clamp((m - uWindBox.xy) / uWindBox.zw, 0., 1.)).rg : vec2(0.); float sp = length(wd); if (sp < 2.) wd += vec2(1.2, .5);
    vec2 f = fract(uClock / 5. + vec2(0., .5)), w = 1. - abs(2. * f - 1.); float skin = 0., glint = 0.;
    float s = exp2(k); vec2 way = wd * uPace * 5. * s / uScale;
    for (int i = 0; i < 2; i++) { vec2 off = way * (f[i] - .5) - float(i) * 137.; vec4 a = N(m * s * vec2(.80, 1.25) - off * .7), b = N(m * s * .27 - off * .30 + 60.);
      if (ff > 0.) { a = mix(a, N(m * s * 2. * vec2(.80, 1.25) - off * .7), ff); b = mix(b, N(m * s * .54 - off * .30 + 60.), ff); }
      skin += w[i] * (a.g * .65 + b.g * .35); glint += w[i] * a.g * (.55 + .45 * b.g); }
    float lively = smoothstep(1., 16., sp);
    col += sea * vec3(.24, .40, .345) * ((skin - .47) * mix(.10, .15, lively) + pow(smoothstep(.34, .78, glint), 2.) * mix(.06, .13, lively) * (.45 + .8 * gloss));
  }
  float away = distance(c, uHome.xy);
  col += vec3(.50, .31, .11) * (exp(-away / 40.) * .7 + exp(-away / 150.) * .18) * uHome.z * (.8 + .3 * N(c).b);
  if (uStorm.w >= 0.) { vec2 z = (m - uStorm.xy) / uStorm.z; float pool = exp(-dot(z, z) / 13.) * uShape.y; col *= 1. + .75 * pool; col += sea * vec3(.010, .026, .022) * pool; }
  col *= 1. + .35 * exp(-away / 260.) * uHome.z;
  // the numbers laid into the ground
  if (uOn.y + uOn.z > .004) {
    vec2 u = (m - uFieldBox.xy) / uFieldBox.zw, half_ = uFieldBox.zw * .5, b = abs(m - uFieldBox.xy - half_) - half_ + 3.2;
    float in_ = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - 3.2; in_ += (N(m * 34.).b - .5) * .5; float soft = smoothstep(.0, -3.2, in_); soft *= soft; in_ = smoothstep(-.05, -1.9, in_);
    if (in_ > 0.) {
      // the slope is taken over a degree and a half, more than one square of the forecast: taken closer, the light would turn
      // over all at once along the lines of that grid
      vec2 e = .75 / uFieldBox.zw, f = smoothField(u).rg, gx = (smoothField(u + vec2(e.x, 0.)).rg - smoothField(u - vec2(e.x, 0.)).rg) / 1.5, gy = (smoothField(u + vec2(0., e.y)).rg - smoothField(u - vec2(0., e.y)).rg) / 1.5;
      if (uOn.y > .004) { // the hollow: coats of lacquer cut away step by step, lit from one side
        vec2 g = vec2(gx.r, gy.r); g /= sqrt(1. + dot(g, g) / 200.); // hPa in a degree
        float low = clamp((1011. - 1000. - f.x) / 42., 0., 1.); low = sqrt(low);
        vec3 nrm = normalize(vec3(-g * .17, 1.)); float light = dot(nrm, normalize(vec3(uSun.xy, 1.05))) / .72; // a bowl much deeper than it is, lit by the light of the page
        vec3 coat = mix(vec3(.060, .190, .165), vec3(.150, .185, .120), smoothstep(.10, .42, low));
        coat = mix(coat, vec3(.205, .138, .066), smoothstep(.34, .62, low)); coat = mix(coat, vec3(.205, .066, .036), smoothstep(.60, .86, low)); coat = mix(coat, vec3(.070, .018, .014), smoothstep(.84, 1., low));
        coat *= .80 + .42 * N(m * 26.).b;
        float lv = f.x / 2., w = max(fwidth(lv), 1e-4), near = abs(fract(lv + .5) - .5) / w;
        float step_ = fract(lv); coat *= 1. + .16 * (step_ - .5) * smoothstep(.5, .12, w);          // each coat a little edge
        vec3 r = coat * 1.22 * (.32 + 1.02 * pow(max(light, 0.), 1.6)) + vec3(.90, .70, .38) * pow(max(light - 1.02, 0.), 1.5) * .9;
        r *= 1. - .25 * smoothstep(.7, 1., low);                                                                                     // the bottom lies in the dark
        float tenth = step(abs(fract(lv / 5. + .5) - .5) * 5., .25), line = 1. - smoothstep(.30, 1.25 + .35 * tenth, near * 1.);
        float crowd = smoothstep(.42, .16, w);
        r = mix(r, vec3(.955, .885, .725) * (.72 + .26 * light), line * mix(.34, .66, tenth) * mix(.75, 1., crowd));
        float land = 1. - sea; r += col * mix(.10, .34, land);
        float deep = smoothstep(.34, .66, low);                                                                                       // where the air is no hollow only its fine lines lie on the sea
        vec3 flat_ = mix(col, vec3(.955, .885, .725), line * .34 * soft);
        col = mix(col, mix(flat_, r, deep), mix(soft, mix(soft, in_, .45), deep) * uOn.y);
      }
      if (uOn.z > .004) { // where the runs differ: breath on the lacquer, lit from below by gold
        float s = max(f.y, 0.), v = (1. - exp(-pow(s / 6., 1.1))) * smoothstep(1.4, 2.6, s) + .13 * smoothstep(1.7, 2.2, s), edge2 = (1. - smoothstep(.4, 1.5, abs(s - 2.) / max(fwidth(s), 1e-4))) * soft; /* 2 hPa: inside this line the runs differ */ vec2 q = m * 9.;
        float mist = .5 * N(q * 2.1 + vec2(uClock * 1.3, uClock * .5)).b + .5 * N(q * 5. - vec2(uClock * 1.1, -uClock * .9)).b;
        v *= .80 + .40 * mist; vec3 veil = mix(vec3(.50, .285, .085), vec3(.955, .840, .610), smoothstep(.12, .95, v));
        float dust = smoothstep(.70, .90, N(m * exp2(k) * .8).r) * v * .20;
        float tilt = -dot(vec2(gx.g, gy.g), uSun.xy); veil *= .90 + .10 * tilt / (2.5 + abs(tilt));   // a sheet with a little thickness, never a fold
        col = mix(col, veil, clamp(v * .76 + dust, 0., .88) * mix(soft, in_, .35) * uOn.z); col = mix(col, vec3(.95, .74, .36), edge2 * .80 * uOn.z);
      }
    }
  }
  // the cloud: first its shadow, then itself
  vec4 cl = vec4(0.);
  if (uStorm.w >= 0. && uOn.x > .004) {
    vec2 lean = uLean.xy + (c - uRes * .5) / uRes.y * uLean.z, q = (m - uStorm.xy) / uStorm.z + uLean.w * lean;
    vec2 u = q * .5 / uHalf + .5; float in_ = step(0., min(min(u.x, u.y), 1. - max(u.x, u.y)));
    float sh = texture(uShade, u).g * in_; col *= 1. - vec3(.88, .83, .80) * sh * uOn.x;
    cl = sharp(uCloud, gl_FragCoord.xy / uDpr / uRes, uCloudRes); cl.a = min(cl.a, 1.);
    if (cl.a > .002) {
      float l = cl.r / cl.a, th = cl.g / cl.a, high = cl.b / cl.a;
      vec2 qh = q - .62 * lean; float rh = length(qh); vec3 fi = fine(qh, uSun.xy, rh); float core = smoothstep(1.5, .7, rh), loose = max(1. - smoothstep(.34, .72, uStorm.w), .55 * smoothstep(1., 1.6, rh)), soft_ = mix(.35, 1., uShape.x);
      l = l * 1.10 - .03 + mix(.24, .17 * exp(-rh * rh * .55), smoothstep(.40, .75, uStorm.w)) * smoothstep(.10, .40, l) * (1. - th); l += (fi.x * mix(mix(.62, .66, core), .34, loose) + fi.y * mix(mix(1.05, .40, core), .42, loose)) * soft_ * smoothstep(.08, .5, l) * (1. - th);
      float rim = cl.a * (1. - cl.a) * 4. * smoothstep(.90, .60, cl.a); cl.a = clamp(cl.a + fi.z * rim * mix(2.6, .9, loose) * soft_ * (1. - th), 0., 1.);                                      // rims frayed by the same small heads
      vec3 e = egg(l); e = mix(e, vec3(.62, .60, .52) * (.35 + .75 * l), th * .65);                                      // the veil is cooler and lets the sea through
      e *= .975 + .05 * N(m * exp2(k) * 1.1).r; e += vec3(.05, .036, .014) * gloss * l;
      float a = cl.a * uOn.w; col = mix(col, e, a);
      float line = 1. - smoothstep(.4, 1.4, abs(d) * uScale); col = mix(col, vec3(.93, .70, .32), line * a * smoothstep(-.12, -.0, vn) * .55); // the country's shore shows through every coat
    }
  }
  col += (texelFetch(uBlue, ivec2(gl_FragCoord.xy) & 63, 0).r - .5) / 170.;
  o = vec4(col, 1.);
}`;

// ---------------------------------------------------------------- wind: each ribbon is the way of one grain of air, reckoned
// from a place in the middle of its life, so it bends as smoothly as the field and nothing has to be remembered
export const RIBBON_V = `${HEAD}
layout(location=0) in vec4 aPlace; layout(location=1) in vec3 aSelf; // anchor x, y, age, life; pace (degrees for a px), own number, how much it is there
uniform sampler2D uWind, uField; uniform vec4 uWindBox, uFieldBox; uniform vec2 uRes, uCam; uniform float uScale, uDpr, uPace, uSettle, uThick; uniform int uPieces;
out vec3 vA; out vec2 vM; out vec2 vK;
vec2 wind(vec2 m){ return texture(uWind, clamp((m - uWindBox.xy) / uWindBox.zw, 0., 1.)).rg; }
float hPa(vec2 m){ return texture(uField, clamp((m - uFieldBox.xy) / uFieldBox.zw, 0., 1.)).r; }
vec2 slope(vec2 m){ return vec2(hPa(m + vec2(.2, 0.)) - hPa(m - vec2(.2, 0.)), hPa(m + vec2(0., .2)) - hPa(m - vec2(0., .2))) / .4; }
float within(vec2 m, float steep){ vec2 e = min(m - uFieldBox.xy, uFieldBox.xy + uFieldBox.zw - m); return uSettle * smoothstep(.3, 1.8, min(e.x, e.y)) * smoothstep(.5, 2., steep); } // lines are only sought where there are any
vec2 go(vec2 m){ vec2 v = wind(m); if (uSettle > .001) { vec2 g = slope(m); float s = length(v), l = length(g); v = mix(v, vec2(-g.y, g.x) / max(l, .05) * s, within(m, l)); } float s = length(v); return v / max(s, .3) * (5. + uPace * s) * aSelf.x; }
void main(){
  int k = gl_VertexID >> 1; float side = float(gl_VertexID & 1) * 2. - 1., s = float(k) / float(uPieces);
  float speed0 = length(wind(aPlace.xy)), trail = mix(1.25, 1.7, fract(aSelf.y * 7.31)), tau = aPlace.z - aPlace.w * .5 - s * trail;
  vec2 m = aPlace.xy; float h = tau / 12.; vec2 v = go(m);
  for (int i = 0; i < 12; i++) { m += h * go(m + .5 * h * v); v = go(m); }
  if (uSettle > .001) { // the whole ribbon goes to one line, the one nearest to its middle
    float mine = floor(hPa(aPlace.xy) * .5 + .5) * 2., p = hPa(m); vec2 g = slope(m); float l = length(g), far_ = (mine - p) / max(l, .3);
    m += g / max(l, .01) * far_ / (1. + abs(far_) * 1.6) * within(m, l); }
  vec2 p = (m - uCam) * uScale, n = normalize(vec2(-v.y, v.x) + 1e-6); float speed = length(wind(m));
  vec2 e = min(m - uWindBox.xy, uWindBox.xy + uWindBox.zw - m); float in_ = smoothstep(0., 2.2, min(e.x, e.y));
  float t = aPlace.z / aPlace.w, env = smoothstep(0., .22, t) * smoothstep(1., .70, t), str = smoothstep(2., 26., speed);
  float wide = mix(.55, 1.25, str) * uThick * pow(1. - s, .7) * smoothstep(-.02, .05, s + .012) * mix(.75, 1.2, fract(aSelf.y * 3.7));
  float half_ = wide + .8 / uDpr;
  gl_Position = vec4((p + n * side * half_) / uRes * 2., 0., 1.);
  vA = vec3(side * half_, wide, env * aSelf.z * in_ * pow(1. - s, 1.35) * mix(.44, 1., str) * smoothstep(.8, 4., speed0 + 1.6)); vM = m; vK = vec2(s, speed);
}`;
export const RIBBON_F = `${HEAD}
in vec3 vA; in vec2 vM; in vec2 vK; uniform sampler2D uCloud; uniform vec2 uRes; uniform float uDpr, uOver, uAlpha; out vec4 o; ${GROUND_UTIL}
void main(){
  float a = vA.z * smoothstep(vA.y + .8 / uDpr, vA.y - .8 / uDpr, abs(vA.x)), land = 1. - smoothstep(-.05, .05, shore(vM));
  a *= mix(1., .50, land); float hidden = texture(uCloud, gl_FragCoord.xy / uDpr / uRes).a; a *= mix(1. - hidden, 1., uOver);
  vec3 c = mix(vec3(.50, .72, .635), vec3(.90, .865, .745), smoothstep(4., 15., vK.y)); c = mix(c, vec3(.985, .80, .46), smoothstep(14., 30., vK.y) * .72);
  float head = smoothstep(.16, .0, vK.x); c = mix(c, vec3(1., .975, .90), head * .8); a = min(a * (1. + .9 * head) * uAlpha, 1.);
  o = vec4(c * a, a);
}`;

// ---------------------------------------------------------------- the ways of the 64 storms
export const PATH_V = `${HEAD}
layout(location=0) in vec4 aAt; layout(location=1) in vec4 aWay; // x, y, step, side; direction x, y, member, own strength
uniform vec2 uRes, uCam; uniform float uScale, uDpr, uNow, uWide, uChosen, uPick; out vec4 vA; out vec3 vB;
void main(){
  float mine = float(abs(aWay.z - uChosen) < .5); vec2 n = normalize(vec2(-aWay.y, aWay.x)); float w = mix(uWide * mix(1., .55, clamp((aAt.z - uNow) / 9., 0., 1.)), uWide * 2.9, mine), half_ = w + mix(1.5, 2.6, mine);
  vec2 p = (aAt.xy - uCam) * uScale + n * aAt.w * half_; gl_Position = vec4(p / uRes * 2., 0., 1.);
  if (uPick > .5 != mine > .5) gl_Position = vec4(2., 2., 2., 1.);
  vA = vec4(aAt.w * half_, w, aAt.z, half_); vB = vec3(mine, aWay.z, aWay.w);
}`;
export const PATH_F = `${HEAD}
in vec4 vA; in vec3 vB; uniform float uDpr, uNow, uAlpha, uOpen, uDim; out vec4 o;
void main(){
  float px = .7 / uDpr, x = abs(vA.x), core = smoothstep(vA.y + px, vA.y - px, x), seat = smoothstep(vA.w, vA.y * .6, x);
  float ahead = vA.z - uNow, a = ahead < 0. ? .16 + .40 * exp(ahead * 1.2) : .17 + .42 * exp(-ahead / 4.2);
  a *= smoothstep(uOpen, uOpen - 1.5, abs(ahead)); a = mix(a * uDim, mix(.62, 1., step(0., ahead)) * smoothstep(uOpen, uOpen - 1.5, abs(ahead)), vB.x) * uAlpha;
  float tone = fract(vB.y * .618); vec3 c = mix(mix(vec3(.80, .71, .54), vec3(.985, .945, .85), tone), vec3(1., .79, .31), vB.x);
  float dark = seat * a * mix(.0, .85, vB.x), al = core * a; o = vec4(c * al + vec3(.05, .022, .012) * dark * (1. - al), al + dark * (1. - al));
}`;
export const BEAD_V = `${HEAD}
layout(location=0) in vec4 aBead; // x, y, member, strength
uniform vec2 uRes, uCam; uniform float uScale, uSize, uChosen; out vec2 vQ; out vec3 vB;
void main(){ vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; float mine = float(abs(aBead.z - uChosen) < .5), s = uSize * mix(1., 2.1, mine); vQ = q * 3.2; vB = vec3(mine, aBead.w, s); gl_Position = vec4(((aBead.xy - uCam) * uScale + q * s * 3.2) / uRes * 2., 0., 1.); }`;
export const BEAD_F = `${HEAD}
in vec2 vQ; in vec3 vB; uniform float uAlpha, uDim, uDpr; out vec4 o;
void main(){ float r = length(vQ), e = 1. / (vB.z * uDpr), core = smoothstep(1. + e, 1. - e, r), glow = exp(-max(r - .8, 0.) * 1.5) * smoothstep(3.2, 1.6, r) * .30, seat = smoothstep(1.7, 1.05, r) * .55;
  float a = vB.y * uAlpha * mix(uDim, 1., vB.x); vec3 c = mix(vec3(.985, .945, .85), vec3(1., .80, .33), vB.x) * (.86 + .22 * smoothstep(.9, -.6, vQ.x * -.6 - vQ.y * .7));
  float al = core * a; o = vec4(c * (al + glow * a * (1. - core)) + vec3(.05, .02, .01) * seat * a * (1. - al), max(al, seat * a)); }`;
