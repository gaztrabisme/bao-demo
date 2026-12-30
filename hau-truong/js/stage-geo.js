// Where things are, seen from 36,000 km: the Earth as an ellipsoid, the satellite, the sun and the stars.
// One unit is the Earth's radius at the equator. The axes are the ones three.js likes: y to the North Pole,
// x to 0°E on the equator, z to 90°W.
const RAD = Math.PI / 180;
export const DEG = 180 / Math.PI;
export const EARTH_KM = 6378.137;
export const FLAT = 6356.7523 / 6378.137; // polar radius over equatorial radius
export const ORBIT = 42164 / 6378.137;
export const HIMAWARI = 140.7;
export const SUB_LON = 128.2;

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const size = (a) => Math.hypot(...a);
export const unit = (a) => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Straight up at a place (the direction in which a plumb line hangs, turned round).
export const up = (lat, lon) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.sin(lat * RAD), -Math.cos(lat * RAD) * Math.sin(lon * RAD)];

// A place on the ellipsoid, `high` radii above the ground.
export function place(lat, lon, high = 0) {
  const n = up(lat, lon);
  const e2 = 1 - FLAT * FLAT;
  const r = 1 / Math.sqrt(1 - e2 * n[1] * n[1]);
  return [n[0] * (r + high), n[1] * (r * (1 - e2) + high), n[2] * (r + high)];
}
export const onOrbit = (lon, r = ORBIT) => [r * Math.cos(lon * RAD), 0, -r * Math.sin(lon * RAD)];

// How a place sees a satellite: distance, angle from straight up, and the compass direction to it.
export function look(lat, lon, satLon = SUB_LON) {
  const here = place(lat, lon);
  const to = add(onOrbit(satLon), here, -1);
  const n = up(lat, lon);
  const east = [-Math.sin(lon * RAD), 0, -Math.cos(lon * RAD)];
  const north = cross(n, east);
  const zenith = Math.acos(dot(unit(to), n)) * DEG;
  return { km: size(to) * EARTH_KM, zenith, azimuth: (Math.atan2(dot(to, east), dot(to, north)) * DEG + 360) % 360, seen: zenith < 90 };
}
// Size on the ground of one 56 µrad pixel (P1): across the line of sight, and along it.
export function pixelKm(lat, lon, satLon = SUB_LON) {
  const s = look(lat, lon, satLon);
  const across = 56e-6 * s.km;
  return { across, along: across / Math.cos(s.zenith * RAD), zenith: s.zenith };
}
// How far, and which way, a cloud top this high is drawn from the place under it.
export function drift(lat, lon, highKm, satLon = SUB_LON) {
  const s = look(lat, lon, satLon);
  return { km: highKm * Math.tan(s.zenith * RAD), towards: (s.azimuth + 180) % 360 };
}

// ---- the picture: pixel <-> place, from the numbers in the file (as bao/gk2a.py `pixel`)
export class Disk {
  constructor(g) {
    this.lon0 = g.sub_longitude * DEG;
    this.h = g.nominal_satellite_height / g.earth_equatorial_radius;
    this.flat = g.earth_polar_radius / g.earth_equatorial_radius;
    this.size = g.size;
    this.kx = DEG * 2 ** -16 * g.cfac;
    this.ky = DEG * 2 ** -16 * g.lfac;
    this.cx = g.coff - 1;
    this.cy = g.loff - 1;
    this.step = g.step;
  }

  // Column and row in the disk we have, counted from 0; null where the satellite cannot see.
  at(lat, lon) {
    const [x3, z, y3] = place(lat, lon);
    const c = Math.cos(this.lon0 * RAD);
    const s = Math.sin(this.lon0 * RAD);
    const x = x3 * c - y3 * s;
    const y = -x3 * s - y3 * c;
    if (this.h * x <= 1) return null;
    const ahead = this.h - x;
    return [(this.cx + this.kx * Math.atan2(y, ahead)) / this.step, (this.cy + this.ky * Math.asin(z / Math.hypot(ahead, y, z))) / this.step];
  }
}

// ---- the sky at a moment. Good to a hundredth of a degree, far finer than a line on the screen.
const days = (date) => date / 864e5 + 2440587.5 - 2451545;
export const siderealDeg = (date) => (((280.46061837 + 360.98564736629 * days(date)) % 360) + 360) % 360;
// A star's direction in the axes that turn with the Earth.
export const starAt = (ra, dec, date) => up(dec, ra - siderealDeg(date));
export function sun(date) {
  const n = days(date);
  const g = (357.528 + 0.9856003 * n) * RAD;
  const l = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const tilt = 23.439 * RAD;
  const ra = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l)) * DEG;
  const dec = Math.asin(Math.sin(tilt) * Math.sin(l)) * DEG;
  return { lat: dec, lon: ((((ra - siderealDeg(date)) % 360) + 540) % 360) - 180, dir: starAt(ra, dec, date) };
}

const WINDS = ['bắc', 'đông bắc', 'đông', 'đông nam', 'nam', 'tây nam', 'tây', 'tây bắc'];
export const compass = (deg) => WINDS[Math.round(deg / 45) % 8];
