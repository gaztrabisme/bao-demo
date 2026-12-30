// The colours of the satellite pictures: lacquer sanded back to eggshell. Warm sea is the dark ground, cold cloud is
// shell. Lightness climbs evenly from one degree to the next (OKLab), so equal steps of temperature look equal, also
// to a reader who cannot tell red from green. Colder than -60 °C the shell turns from cream to a cool white, and
// chapter 2 draws a line round it: the line is what counts, not the tint.
export const COLD_TOP = -60;
export const KELVIN = 273.15;

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
export function toLab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function toRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((v) => Math.round(255 * gam(Math.min(1, Math.max(0, v)))));
}

// Only the tint comes from these; the lightness is a straight line from L0 to L1.
const TINTS = ['#1a0a05', '#3a1409', '#5a2a1a', '#7a573f', '#9b8263', '#bdaa89', '#dccdaf', '#f4ead5'].map(toLab);
const L0 = 0.165;
const L1 = 0.94;
const tint = (t) => {
  const x = Math.min(0.9999, Math.max(0, t)) * (TINTS.length - 1);
  const i = Math.floor(x);
  return [1, 2].map((k) => TINTS[i][k] + (TINTS[i + 1][k] - TINTS[i][k]) * (x - i));
};
// t from 0 (ground) to 1 (shell); above 1 the cool white of the coldest tops, reached at 1.35.
export function lacquer(t) {
  if (t <= 1) return toRgb([L0 + (L1 - L0) * Math.max(0, t), ...tint(t)]);
  const k = Math.min(1, (t - 1) / 0.35);
  const [a, b] = tint(1);
  return toRgb([L1 + (0.99 - L1) * k, a * (1 - k) - 0.006 * k, b * (1 - k) + 0.004 * k]);
}

// What the two ends of the scale are, by channel: [ground, shell].
export const WINDOW = [32, COLD_TOP];
export const RANGES = {
  sw038: WINDOW, ir087: WINDOW, ir105: WINDOW, ir112: WINDOW, ir123: WINDOW,
  wv063: [-15, COLD_TOP], wv069: [-2, COLD_TOP], wv073: [12, COLD_TOP], ir096: [8, COLD_TOP], ir133: [12, COLD_TOP],
  nr013: [0, 60], nr016: [0, 80],
};
export const isLight = (unit) => unit !== 'K';
// The number a reader sees for a byte: °C, or per cent of the light sent back.
export const shown = (v, unit, scale) => {
  if (!v) return null;
  const { zero, step } = scale[isLight(unit) ? 'reflectance' : 'K'];
  const x = zero + step * (v - 1);
  return isLight(unit) ? x * 100 : x - KELVIN;
};
// 256 colours, one for each byte (RGBA). Byte 0, no value, is clear.
export function table(channel, unit, scale) {
  const [from, to] = RANGES[channel] ?? (isLight(unit) ? [0, 80] : WINDOW);
  const out = new Uint8ClampedArray(1024);
  for (let v = 1; v < 256; v++) {
    const [r, g, b] = lacquer((shown(v, unit, scale) - from) / (to - from));
    out.set([r, g, b, 255], v * 4);
  }
  return out;
}
