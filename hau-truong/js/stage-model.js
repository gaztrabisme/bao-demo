// GK-2A as a few solid shapes, in metres. x points east, y south, z to the Earth, as on the real satellite.
// Ported from web/src/scene/satellite.ts and corrected by ../research/advanced-satellite.md (S8 to S13, K2 to K5):
// a body of 2.9 x 2.4 x 4.6 m, one wing of two panels on the south side, three particle detectors on the far
// face, a magnetometer boom on the east wall, and no dish. Plain numbers only, so that the same shapes serve the 3D
// scene and the drawing that stands in for it. What is engraved on the skins (`SKIN`) is ornament, not a part.
import { add, cross, dot, unit, size } from './stage-geo.js';

export const BODY = [2.9, 2.4, 4.6];
export const ACROSS = 8.9; // from the north wall of the body to the end of the wing
export const TINT = { body: [230, 214, 182], ami: [244, 234, 213], tool: [198, 206, 188], cell: [104, 134, 117], frame: [190, 176, 148], dark: [58, 30, 19], back: [84, 98, 86], mirror: [198, 206, 188] };
export const SKIN = { plain: 0, shell: 1, cell: 2, mirror: 3, hatch: 4, inside: 5 }; // how stage-ink.js draws a face

const turn = (p, a) => { // round the north-south axis, so that the wing can follow the sun
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
};
// A convex solid from its corners and faces (corner numbers, counter-clockwise from outside).
function solid(part, corners, faces, look = {}) {
  const middle = corners.reduce((s, p) => add(s, p, 1 / corners.length), [0, 0, 0]);
  const made = faces.map((f) => {
    let pts = f.map((i) => corners[i]);
    let n = unit(cross(add(pts[1], pts[0], -1), add(pts[2], pts[1], -1)));
    if (dot(n, add(pts[0], middle, -1)) < 0) { pts = pts.reverse(); n = n.map((v) => -v); }
    const u = unit(add(pts[1], pts[0], -1));
    return { pts, n, u, v: cross(n, u) };
  });
  const seen = new Map(); // an edge is drawn where two faces meet at a clear angle
  for (const f of made) {
    f.pts.forEach((a, i) => {
      const b = f.pts[(i + 1) % f.pts.length];
      const key = [a, b].map((p) => p.map((x) => x.toFixed(3)).join()).sort().join('|');
      seen.set(key, [...(seen.get(key) ?? []), { a, b, n: f.n }]);
    });
  }
  const edges = [...seen.values()].filter((l) => l.length < 2 || dot(l[0].n, l[1].n) < 0.9).map((l) => ({ a: l[0].a, b: l[0].b, n: l.map((e) => e.n) }));
  return { part, faces: made, edges, middle, tint: TINT.body, skin: SKIN.plain, marks: [], ...look };
}
const SIX = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]];
function box(part, [x, y, z], [w, h, d], look, move = (p) => p) {
  const at = (i, j, k) => move([x + (i * w) / 2, y + (j * h) / 2, z + (k * d) / 2]);
  return solid(part, [at(-1, -1, -1), at(1, -1, -1), at(1, 1, -1), at(-1, 1, -1), at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)], SIX, look);
}
function rod(part, a, b, r, sides, look, r2 = r) {
  const w = unit(add(b, a, -1));
  const u = unit(cross(w, Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const v = cross(w, u);
  const ring = (c, q) => Array.from({ length: sides }, (_, i) => { const t = (i * 2 * Math.PI) / sides; return add(add(c, u, q * Math.cos(t)), v, q * Math.sin(t)); });
  const near = Array.from({ length: sides }, (_, i) => i);
  return solid(part, [...ring(a, r), ...ring(b, r2)], [near, near.map((i) => i + sides), ...near.map((i) => [i, (i + 1) % sides, ((i + 1) % sides) + sides, i + sides])], look);
}

// Faces that do not close up into a convex solid: each a list of corners, counter-clockwise from the side that is seen.
function shape(part, quads, edges, look) {
  const faces = quads.map(({ pts, ...own }) => {
    const n = unit(cross(add(pts[1], pts[0], -1), add(pts[2], pts[1], -1)));
    const u = unit(add(pts[1], pts[0], -1));
    return { pts, n, u, v: cross(n, u), ...own };
  });
  const all = quads.flatMap((q) => q.pts);
  return { part, faces, edges, middle: all.reduce((s, p) => add(s, p, 1 / all.length), [0, 0, 0]), tint: TINT.ami, skin: SKIN.hatch, marks: [], hollow: true, ...look };
}

// The camera: a deep opening, and in it one tilted scan mirror on its axle. `to` is where the mirror faces.
const MOUTH = { x: -0.42, y: -0.28, back: BODY[2] / 2, front: BODY[2] / 2 + 0.76, floor: BODY[2] / 2 + 0.16 };
function camera(to) {
  const { x, y, back, front, floor } = MOUTH;
  const ring = (w, h, z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * w, y + j * h, z]);
  const outer = [ring(0.725, 0.65, back), ring(0.725, 0.65, front)];
  const lip = ring(0.55, 0.5, front);
  const rim = ring(0.5, 0.45, front - 0.05);
  const base = ring(0.45, 0.4, floor);
  const belt = (a, b, look = {}) => [0, 1, 2, 3].map((i) => ({ pts: [a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]], ...look }));
  const loop = (r) => r.map((p, i) => ({ a: p, b: r[(i + 1) % 4] }));
  const box = shape('ami', [
    ...belt(outer[0], outer[1]), ...belt(outer[1], lip), ...belt(lip, rim, { skin: SKIN.plain, tint: TINT.tool }),
    ...belt(rim, base, { skin: SKIN.inside, tint: TINT.body }), { pts: base, skin: SKIN.inside, tint: TINT.dark },
  ], [...loop(outer[1]), ...loop(outer[0]), ...outer[0].map((p, i) => ({ a: p, b: outer[1][i] }))], {
    marks: [...loop(lip), ...loop(rim).map((e) => ({ ...e, thin: true })), ...rim.map((p, i) => ({ a: p, b: base[i], thin: true }))].map((e) => ({ ...e, n: [0, 0, 1] })),
  });
  const centre = [x, y, front - 0.26];
  const axle = Math.abs(to[2]) > 0.999 ? [0, 1, 0] : unit(cross(to, [0, 0, 1]));
  const across = cross(axle, to);
  const oval = (k, high) => Array.from({ length: 48 }, (_, i) => { const t = (i * Math.PI) / 24; return add(add(add(centre, axle, 0.375 * k * Math.cos(t)), across, 0.375 * k * Math.sin(t)), to, high); });
  const [glass, edge, under] = [oval(0.9, 0.012), oval(1, 0), oval(1, -0.045)];
  const hoop = (a, b, look) => a.map((p, i) => ({ pts: [p, a[(i + 1) % 48], b[(i + 1) % 48], b[i]], ...look }));
  const facing = dot(unit(cross(add(glass[1], glass[0], -1), add(glass[2], glass[1], -1))), to) > 0;
  const round = (q) => ({ ...q, pts: facing ? q.pts : [...q.pts].reverse() });
  const mirror = shape('ami', [{ pts: glass, skin: SKIN.mirror, tint: TINT.mirror }, ...hoop(edge, glass, { skin: SKIN.plain, tint: TINT.ami }), ...hoop(under, edge, { skin: SKIN.plain, tint: TINT.frame })].map(round), [], {
    marks: glass.map((p, i) => ({ a: p, b: glass[(i + 1) % 48], n: to, thin: true })), hollow: true,
  });
  const arms = [-1, 1].map((s) => rod('ami', add(centre, axle, 0.36 * s), add(centre, axle, 0.45 * s), 0.028, 8, { tint: TINT.tool, inner: true }));
  return { solids: [box, ...arms, mirror], centre, to };
}

// `wing` is the angle by which the wing is turned round its axis (0: its cells look away from the Earth).
// `glance`: where the scan mirror faces.
export function build(wing = 0, glance = [0, 0, 1]) {
  const [W, H, D] = BODY;
  const list = [];
  list.push(box('body', [0, 0, 0], BODY, { tint: TINT.body, skin: SKIN.shell }));

  const eye = camera(glance);
  list.push(...eye.solids);

  // three particle detectors on the face that looks away from the Earth: each looks two ways
  const spots = [[-0.85, -0.6, 0], [0.8, -0.55, 60], [0.05, 0.62, 120]];
  for (const [x, y, a] of spots) {
    const z = -D / 2 - 0.17;
    list.push(box('ksem', [x, y, z], [0.46, 0.4, 0.34], { tint: TINT.tool, skin: SKIN.hatch }));
    const t = (a * Math.PI) / 180;
    const way = unit([Math.cos(t), Math.sin(t), -0.55]);
    const other = unit([-Math.cos(t), -Math.sin(t), -0.55]);
    const top = [x, y, z - 0.1];
    for (const w of [way, other]) list.push(rod('ksem', add(top, w, 0.12), add(top, w, 0.42), 0.075, 10, { tint: TINT.ami }));
  }

  // the magnetometer boom on the east wall, about 1 m, with two of its four sensors
  const root = [W / 2, -0.55, -1.2];
  list.push(rod('boom', root, add(root, [1, 0, 0], 0.95), 0.032, 8, { tint: TINT.frame }));
  list.push(box('boom', add(root, [1, 0, 0], 0.92), [0.17, 0.17, 0.17], { tint: TINT.ami }));
  list.push(box('boom', add(root, [1, 0, 0], 0.52), [0.13, 0.13, 0.13], { tint: TINT.ami }));

  // the wing on the south wall: a V of two rods, then two panels
  const spin = (p) => turn(p, wing);
  const end = ACROSS - H / 2; // the wing's far edge, measured from the middle of the body
  const inner = H / 2 + 1.15;
  const long = (end - inner - 0.1) / 2;
  const wide = 2.5;
  for (const s of [-1, 1]) list.push(rod('wing', [0, H / 2, 0], spin([s * (wide / 2 - 0.12), inner + 0.02, 0]), 0.035, 8, { tint: TINT.frame }));
  list.push(rod('wing', [0, H / 2 - 0.02, 0], [0, H / 2 + 0.12, 0], 0.13, 12, { tint: TINT.frame }));
  for (let i = 0; i < 2; i++) {
    const y = inner + long / 2 + i * (long + 0.1);
    const marks = [];
    for (const z of [-0.034, 0.034]) {
      const line = (a, b, thin) => marks.push({ a: spin(a), b: spin(b), n: spin([0, 0, Math.sign(z)]), thin });
      for (let k = 1; k < 8; k++) line([-wide / 2 + (wide * k) / 8, y - long / 2, z], [-wide / 2 + (wide * k) / 8, y + long / 2, z], k % 4 !== 0);
      for (let k = 1; k < 9; k++) line([-wide / 2, y - long / 2 + (long * k) / 9, z], [wide / 2, y - long / 2 + (long * k) / 9, z], k % 3 !== 0);
    }
    const panel = box('wing', [0, y, 0], [wide, long, 0.06], { tint: TINT.cell, marks }, spin);
    for (const f of panel.faces) { const side = dot(f.n, spin([0, 0, -1])); if (side > 0.9) f.skin = SKIN.cell; else if (side < -0.9) Object.assign(f, { skin: SKIN.hatch, tint: TINT.back }); }
    list.push(panel);
    if (i) for (const s of [-1, 1]) list.push(box('wing', [s * 0.8, y - long / 2 - 0.05, 0], [0.12, 0.14, 0.07], { tint: TINT.frame }, spin));
  }
  const { x, y, back, front } = MOUTH;
  return {
    solids: list,
    blocks: [...list.filter((s) => !s.hollow && !s.inner), box('ami', [x, y, (back + front) / 2], [1.45, 1.3, front - back])], // what stands before what: closed solids only
    eye,
    // where the leader of each named part ends, and the side from which the part is seen best [east of far face, north]
    anchors: {
      ami: { at: [x - 0.64, y - 0.57, front], from: [148, 10], near: 0.4 },
      ksem: { at: [0.8, -0.72, -D / 2 - 0.34], from: [18, 26], near: 0.7 },
      boom: { at: add(root, [1, 0, 0], 1.03), from: [58, 20], near: 0.6 },
      wing: { at: spin([wide * 0.3, inner + long * 1.55, 0]), from: [24, -14], near: 1 },
    },
  };
}

// The camera's place round the satellite: `az` degrees from the far side towards the east, `el` towards the north.
export const mouth = MOUTH;
export function around(az, el) {
  const [a, e] = [(az * Math.PI) / 180, (el * Math.PI) / 180];
  return [Math.cos(e) * Math.sin(a), -Math.sin(e), -Math.cos(e) * Math.cos(a)];
}

// Is anything solid between the eye and a point on a part? (`eye` in the satellite's metres)
export function hidden(model, eye, point) {
  const way = add(point, eye, -1);
  const stop = 1 - 0.06 / size(way);
  return model.blocks.some((s) => {
    let [from, to] = [0, stop];
    for (const { n, pts } of s.faces) {
      const speed = dot(n, way);
      const gap = dot(n, add(pts[0], eye, -1));
      if (Math.abs(speed) < 1e-9) { if (gap < 0) return false; continue; }
      if (speed < 0) from = Math.max(from, gap / speed); else to = Math.min(to, gap / speed);
      if (from > to) return false;
    }
    return to - from > 1e-4;
  });
}
