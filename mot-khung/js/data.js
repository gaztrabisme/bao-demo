// What the server knows, asked for once and kept while it is good.
const named = (word) => (word && /^[a-z-]{1,20}$/.test(word) ? `vi-du-${word}` : 'live');
export let scenario = named(new URLSearchParams(location.search).get('vidu'));
export function turn(word) { scenario = named(word); kept.clear(); } // another example, on the same page
// the address with the example that is shown now: the steps back in the history may still name the one before
export const search = () => { const u = new URLSearchParams(location.search); if (scenario !== 'live') u.set('vidu', scenario.slice(6)); return u.size ? `?${u}` : ''; };
const KEEP = 10 * 60e3;

const kept = new Map();
function get(key, make) {
  const old = kept.get(key);
  if (old && Date.now() - old.at < KEEP) return old.p;
  const p = make();
  kept.set(key, { at: Date.now(), p });
  p.catch(() => { if (kept.get(key)?.p === p) kept.delete(key); });
  return p;
}
async function ask(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout?.(20000) });
  if (!r.ok) throw new Error(String(r.status));
  return r;
}
const json = async (url) => (await ask(url)).json();
const q = () => `scenario=${scenario}`;

export const country = () => get('country', () => json(`/api/country?${q()}`));
export const seaMap = () => get('map', () => json(`/api/map?${q()}`));
export const answer = (id) => get(`a-${id}`, async () => {
  const a = await json(`/api/answer?province=${encodeURIComponent(id)}&${q()}`);
  if (!a?.state || !a.front?.big) throw new Error('shape');
  return a;
});
export const runs = (id) => get(`m-${id}`, () => json(`/api/hau-truong/thanh-vien?province=${encodeURIComponent(id)}&${q()}`));
export const rules = (id) => get(`l-${id}`, () => json(`/api/hau-truong/luat?province=${encodeURIComponent(id)}&${q()}`));
export const older = (id) => get(`o-${id}`, () => json(`/api/hau-truong/cac-lan?province=${encodeURIComponent(id)}`));
export const forget = () => kept.clear();
// 64 pressure maps, boiled down here to their mean and how far they lie apart
export const pressure = () => get('p', async () => {
  const r = await ask(`/api/hau-truong/ap-suat?${q()}`);
  const [nm, nt, ny, nx] = JSON.parse(`[${(r.headers.get('X-Shape') ?? '').replace(/[^\d,]/g, '')}]`);
  const v = new Uint16Array(await r.arrayBuffer());
  const n = nt * ny * nx;
  if (!nm || v.length !== nm * n) throw new Error('shape');
  const mean = new Float32Array(n);
  const sd = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let [a, b] = [0, 0];
    for (let m = 0; m < nm; m++) { const x = v[m * n + k] / 10 - 1000; a += x; b += x * x; }
    a /= nm;
    mean[k] = a + 1000;
    sd[k] = Math.sqrt(Math.max(0, b / nm - a * a));
  }
  const own = (m) => Float32Array.from(v.subarray(m * n, (m + 1) * n), (x) => x / 10); // one run by itself
  return { mean, sd, own, nt, ny, nx, lat0: 7, lon0: 102 };
});

// Which runs the answer counts, as the server counts them, and when the storm's centre is nearest in each of them.
const NEAR = 120; // km, the server's limit for a centre that passes
const [SIX, STORM] = [10.8, 500];
export function counted(a, m, law) {
  if (!m || !law?.counted) return null;
  const now = Date.now();
  const lead = m.times.map((t) => (Date.parse(t) - now) / 36e5);
  const early = a.state === 'early'; // that answer looks at the days after the third
  const within = lead.map((x) => (early ? x > 72 && x <= 120 : x >= 0 && x <= 72));
  const near = new Map();
  const rad = Math.PI / 180;
  for (const { member, points } of m.tracks) {
    for (const { lat, lon } of m.places) {
      const at = points.map(([i, la, lo]) => [i, (la - lat) * 111.195, (lo - lon) * 111.195 * Math.cos(lat * rad)]);
      at.forEach(([i, y, x], k) => {
        const next = at[k + 1];
        let [f, dy, dx] = [0, 0, 0];
        if (next && next[0] === i + 1) { [dy, dx] = [next[1] - y, next[2] - x]; f = Math.min(1, Math.max(0, -(y * dy + x * dx) / Math.max(dy * dy + dx * dx, 1e-9))); }
        const km = Math.hypot(y + f * dy, x + f * dx);
        if (km > NEAR || !within[f > 0.5 ? i + 1 : i]) return;
        if (!near.has(member) || km < near.get(member).km) near.set(member, { km, t: i + f });
      });
    }
  }
  const wind = m.wind.filter((w, k) => w.some((v, i) => within[i] && v >= SIX && m.stormKm?.[k]?.[i] !== null && m.stormKm?.[k]?.[i] <= STORM)).length;
  const runs = new Set(law.counted);
  // runs that have strong storm wind or a near centre only after the days that are counted
  const late = new Set(m.wind.flatMap((w, k) => (w.some((v, i) => lead[i] > 72 && ((v >= SIX && m.stormKm?.[k]?.[i] !== null && m.stormKm?.[k]?.[i] <= STORM) || (m.stormKm?.[k]?.[i] ?? 999) <= NEAR)) ? [k] : [])));
  const until = early ? null : (now + 72 * 36e5 - Date.parse(m.times[0])) / 216e5; // where the counting ends, in steps
  // the level was raised because a deep centre passes: the runs that reach it are too few for it by themselves
  const raised = a.level === '8+' && law.n8 < Math.ceil(m.wind.length / 10);
  return { until, late, raised, n8: law.n8, runs, N: runs.size, W: early ? wind : a.state === 'windy' ? law.nWindy : law.n6, C: early ? near.size : law.nc, near: new Map([...near].filter(([k]) => runs.has(k)).map(([k, v]) => [k, v.t])), passes: near.size };
}
