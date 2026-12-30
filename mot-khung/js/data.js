// What the server knows, asked for once and kept while it is good.
const asked = new URLSearchParams(location.search).get('vidu');
const known = ["chac", "co-the", "som", "xa", "gio-mua", "yen", "cu", "mat"];
export const situation = known.includes(asked) ? asked : known[0];
export const scenario = `vi-du-${situation}`;
export const strip = ["gio-mua", "yen", "mat"].includes(situation) ? "Ví dụ: không phải thời tiết thật" : "Ví dụ: bão giả, không phải thời tiết thật";
export const firstHome = situation === 'gio-mua' ? "khanh-hoa" : "hai-phong";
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
const at = `data/${scenario}`;

export const country = () => get('country', () => json(`${at}/country.json`));
export const seaMap = () => get('map', () => json(`${at}/map.json`));
export const answer = (id) => get(`a-${id}`, async () => {
  const a = await json(`${at}/${encodeURIComponent(id)}.json`);
  if (!a?.state || !a.front?.big) throw new Error('shape');
  return a;
});
export const runs = (id) => get(`m-${id}`, () => json(`${at}/runs-${encodeURIComponent(id)}.json`));
export const older = (id) => get(`o-${id}`, () => Promise.resolve([]));
export const forget = () => kept.clear();
// 64 pressure maps, boiled down here to their mean and how far they lie apart
export const pressure = () => get('p', async () => {
  const r = await ask(`${at}/pressure.bin`);
  const [nm, nt, ny, nx] = await json(`${at}/pressure-shape.json`);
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
  return { mean, sd, nt, ny, nx, lat0: 7, lon0: 102 };
});
