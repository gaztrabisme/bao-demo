// Everything the page asks the server for. One reply is kept for each question.
import { h } from '../../js/dom.js';

const BASE = '/api/hau-truong';
const word = new URLSearchParams(location.search).get('vidu');
export const vidu = word && /^[a-z-]{1,20}$/.test(word) ? word : null;
export const scenario = vidu ? `vi-du-${vidu}` : 'live';
export const carry = vidu ? `?vidu=${vidu}` : ''; // what links to the other page take along
export { h };

export async function ask(what, query = {}, { signal } = {}) {
  const q = new URLSearchParams(query);
  const r = await fetch(`${what[0] === '/' ? '' : `${BASE}/`}${what}${q.size ? `?${q}` : ''}`, { signal: signal ?? AbortSignal.timeout?.(20000) });
  if (!r.ok) throw Object.assign(new Error(String(r.status)), { status: r.status, said: (await r.json().catch(() => null))?.detail });
  return r;
}
export const getJson = (what, query, more) => ask(what, query, more).then((r) => r.json());

const kept = new Map(); // a failed question may be asked again
function once(key, make) {
  if (!kept.has(key)) kept.set(key, make().catch((e) => { kept.delete(key); throw e; }));
  return kept.get(key);
}
export const overview = (province) => once(`o ${province}`, () => getJson('tong-quan', { province, scenario }));
export const answer = (province) => once(`a ${province}`, () => ask('/api/answer', { province, scenario }).then((r) => r.json())); // as the simple page has it
export const forget = (province) => { for (const k of ['o', 'a', 'm']) kept.delete(`${k} ${province}`); };
export const members = (province) => once(`m ${province}`, () => getJson('thanh-vien', { province, scenario }));
export const lastRuns = (province) => once(`r ${province}`, () => getJson('cac-lan', { province }));
export const engine = () => once('e', () => getJson('may'));
export const satellite = () => once('s', () => getJson('ve-tinh'));

// The bytes of a picture, row by row. crop: 'vn' or 'disk'.
export const bytes = (frame, channel, crop) => once(`b ${frame} ${channel} ${crop}`, async () => {
  const r = await ask(`anh/${encodeURIComponent(frame)}/${encodeURIComponent(channel)}/${crop}`);
  return new Uint8Array(await r.arrayBuffer());
});
export const SCALE = { K: { zero: 170, step: 0.6 }, reflectance: { zero: 0, step: 0.005 } }; // as `ve-tinh` says it, should that be missing
// A byte as kelvin or as reflectance; null where the picture has no value. unit: 'K' or 'reflectance'.
export function byteToValue(v, unit, scale = SCALE) {
  if (!v) return null;
  const { zero, step } = scale[unit];
  return zero + step * (v - 1);
}

// The coast: an array of rings, each ring flat [lon, lat, lon, lat, ...] and closed by going back to its first point.
// The array itself is the side of the Earth GK-2A sees (Natural Earth 1:50m); its property `near` is a finer set
// (1:10m) for `nearBox` = [west, south, east, north] = [95, 1, 129, 29].
export const coast = () => once('c', async () => {
  const r = await fetch(new URL('../data/coast.json', import.meta.url));
  if (!r.ok) throw new Error(String(r.status));
  const { world, near, nearBox } = await r.json();
  return Object.assign(world, { near, nearBox });
});
