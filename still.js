// The public copy has no server: this answers the page's /api/ questions from the files under data/.
// A classic script, loaded before the page's own. Made-up storms, a frozen clock, never a live forecast.
(() => {
  const NOW = Date.UTC(2026, 9, 14, 5, 10); // 14 October 2026, 12:10 in Vietnam
  const NAMES = ['chac', 'co-the', 'som', 'xa', 'gio-mua', 'yen', 'cu', 'mat'];
  const HOME = 'hai-phong';
  const WINDY_HOME = 'khanh-hoa';
  const root = new URL('.', document.currentScript.src);
  // The clock is the forecast's, not the satellite's: page code must not give an age to a picture while this is set.
  window.still = Object.freeze({ now: NOW });

  window.Date = class extends Date {
    constructor(...a) { if (a.length) super(...a); else super(NOW); }
    static now() { return NOW; }
  };
  try { document.documentElement.dataset.size = localStorage.getItem('co-chu') || 1; } catch { /* private window */ }

  // no situation asked, or one we do not have: the first one, written into the address
  const url = new URL(location.href);
  const asked = url.searchParams.get('vidu');
  const opened = NAMES.includes(asked) ? asked : NAMES[0];
  let situation = opened; // the strip's menu changes it
  if (asked !== situation) {
    url.searchParams.set('vidu', situation);
    history.replaceState(history.state, '', url.href);
  }

  // a first home for who has chosen none; the strong wind without a storm blows in one place only
  const own = (name) => (name === 'gio-mua' ? WINDY_HOME : HOME);
  const stored = Storage.prototype.getItem;
  Storage.prototype.getItem = function getItem(key) {
    if (key !== 'noi') return stored.call(this, key);
    return situation === 'gio-mua' ? WINDY_HOME : stored.call(this, key) ?? own(situation);
  };

  // the strip's menu
  addEventListener('DOMContentLoaded', () => {
    const strip = document.querySelector('.example[data-calm]');
    if (!strip) return;
    const menu = strip.querySelector('select');
    const line = strip.querySelector('p');
    const stormy = line.textContent;
    const say = () => { line.textContent = strip.dataset.calmFor.split(' ').includes(situation) ? strip.dataset.calm : stormy; menu.value = situation; };
    say();
    addEventListener('pageshow', say);
    // The page goes over to the other situation by itself (its event is taken), else it is opened anew.
    menu.addEventListener('change', () => {
      const before = situation;
      situation = menu.value;
      let chosen = null;
      try { chosen = stored.call(localStorage, 'noi'); } catch { /* private window */ }
      const place = window.motKhung?.place();
      const home = chosen === null && place === own(before) ? own(situation) : null;
      say();
      if (dispatchEvent(new CustomEvent('situation', { cancelable: true, detail: { situation, home } }))) location.href = `${location.pathname}?vidu=${situation}`;
    });
  });

  const real = window.fetch.bind(window);
  const TYPE = { json: 'application/json', bin: 'application/octet-stream' };
  const reply = (body, status = 200, headers = {}) => new Response(body, { status, headers: { 'Content-Type': TYPE.json, ...headers } });
  const read = async (path, signal) => {
    const r = await real(new URL(`data/${path}`, root), { signal });
    if (!r.ok) throw Object.assign(new Error(`data/${path}`), { status: r.status });
    return r;
  };
  const value = (path, signal) => read(path, signal).then((r) => r.json());
  const file = async (path, signal, headers) => reply(await (await read(path, signal)).arrayBuffer(), 200, headers);

  async function answer(what, query, signal) {
    const common = await value('common.json', signal);
    const no = (detail, status = 404) => reply(JSON.stringify({ detail }), status);
    const last = (name) => query.getAll(name).at(-1);
    const scene = last('scenario');
    // parts of the page that were loaded before the menu was used go on asking for the situation of then
    const wanted = NAMES.find((n) => `vi-du-${n}` === scene) ?? situation;
    const folder = `vi-du-${wanted === opened ? situation : wanted}`;
    const id = last('province') ?? '';
    const known = common.provinces.includes(id);
    if (what === 'country' || what === 'map') return file(`${folder}/${what}.json`, signal);
    if (what === 'answer') return known ? file(`${folder}/answer/${id}.json`, signal) : no(common.errors.province);
    const inner = /^hau-truong\/(.+)$/.exec(what)?.[1];
    if (inner === 've-tinh' || inner === 'may') return file(`${inner}.json`, signal);
    if (inner === 'bo-bien') return file('coast.json', signal);
    if (inner === 'ap-suat') return file(`${folder}/pressure.bin`, signal, { ...(await value(`${folder}/pressure.json`, signal)), 'Content-Type': TYPE.bin });
    const picture = /^anh\/([^/]+\/[^/]+\/[^/]+)$/.exec(inner ?? '')?.[1];
    if (picture) {
      const shape = common.pictures[picture];
      return shape ? file(`anh/${picture}.bin`, signal, { 'X-Shape': shape, 'Content-Type': TYPE.bin }) : no(common.errors.picture);
    }
    const about = { 'tong-quan': 'overview', 'thanh-vien': 'members', luat: 'luat', 'cac-lan': 'runs' }[inner];
    if (!about) return no(common.errors.other);
    if (!known) return no(common.errors.province);
    if (about === 'runs') return reply('[]'); // only real forecasts have earlier runs
    if (about !== 'luat') return file(`${folder}/${about}/${id}.json`, signal);
    const [{ recount }, law, place] = await Promise.all([
      import(new URL('luat.js', root).href), value('luat.json', signal), value(`${folder}/luat/${id}.json`, signal),
    ]);
    const [status, body] = recount(law, place, query);
    return reply(JSON.stringify(body), status);
  }

  window.fetch = async (input, init) => {
    const asks = input instanceof Request ? input : null;
    const to = new URL(asks ? asks.url : input, location.href);
    if (to.origin !== location.origin || !to.pathname.startsWith('/api/')) return real(input, init);
    const signal = init?.signal ?? asks?.signal;
    signal?.throwIfAborted();
    return answer(decodeURIComponent(to.pathname.slice(5)), to.searchParams, signal);
  };
})();
