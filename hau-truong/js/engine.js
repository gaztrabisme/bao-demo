// Chapter 7: the engine room. What this machine did last, what it keeps, how to ask it yourself, whose work it stands on.
import { h, engine, carry, scenario } from './data.js';
import { fmt } from './fmt.js';

const link = (href, words) => h('a', { href, ...(href.startsWith('http') ? { rel: 'noreferrer' } : {}) }, words);
const line = (name, ...what) => h('div', {}, h('dt', {}, name), h('dd', {}, what));
const channel = (id) => { const [, letters, n] = /^([a-z]+)(\d+)$/.exec(id) ?? []; return n ? `${letters.toUpperCase()}${n}` : id; };
const still = Boolean(window.still); // the public copy: no server behind it, a clock that stands still
const at = (t) => `${fmt.time(t)} ${fmt.date(t)}`;

const moment = (id) => id?.replace(/^\D*(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:00Z');
// The date of access that KMA asks for. The hourly picture is fetched within hours of its scan; the set of 12 channels has its own day.
function accessed(e) {
  const day = (t) => { const p = fmt.parts(t); return `${p.d}/${p.m}/${p.y}`; };
  const id = (kind) => (e.images ?? []).findLast((i) => i.id.startsWith(kind))?.id;
  const [frame, scene] = [id('frame'), id('scene')].map((x) => x && day(moment(x)));
  const newest = !still && e.satellite?.ok && e.satellite.at ? day(e.satellite.at) : frame;
  if (!newest && !scene) return '';
  return `, lấy ngày ${!scene || scene === newest ? newest : !newest ? scene : `${newest} (ảnh từng giờ) và ${scene} (bộ 12 kênh)`}`;
}

function log(e) {
  if (!e.runs?.length && !e.images?.length && !e.forecast) return [];
  const upd = (u, what) => (u.at ? `${u.ok === false ? 'lần cập nhật cuối bị lỗi' : 'lần cuối'} lúc ${at(u.at)}${u.reason ? `: ${u.reason}` : ''}` : `${what} chưa cập nhật lần nào từ khi máy khởi động`) + (u.on ? '.' : '. Trên bản này, tự cập nhật đang tắt.');
  const pictures = new Map();
  for (const i of e.images ?? []) { if (!pictures.has(i.id)) pictures.set(i.id, []); pictures.get(i.id).push(i); }
  const most = Math.max(1, ...(e.runs ?? []).map((r) => r.bytes), ...[...pictures.values()].map((l) => l.reduce((n, i) => n + i.bytes, 0)));
  const weight = (b) => h('span', { class: 'weight' }, h('i', { style: `width:${((b / most) * 100).toFixed(1)}%` }), fmt.size(b));
  const when = (id) => at(moment(id));
  const told = still ? [] : [h('h3', {}, 'Sổ máy'), // nothing is updated, counted or installed in the public copy
    h('dl', { class: 'log' },
      line('Dự báo', upd(e.forecast, 'Dự báo')), line('Ảnh vệ tinh', upd(e.satellite, 'Ảnh')),
      line('Phần mềm', Object.entries(e.versions).map(([n, v]) => `${n}\u00a0${v}`).join(', '), '. Trang này không dùng framework nào, chỉ có HTML, SVG và three.js.'))];
  return [...told,
    h('table', { class: 'store' }, h('caption', {}, 'Đang giữ trong máy'),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Thứ gì'), h('th', { scope: 'col' }, 'Nặng'))),
      h('tbody', {}, (e.runs ?? []).map((r) => h('tr', {}, h('th', { scope: 'row' }, `Lượt tính ${at(r.init)}`, h('small', {}, `về máy lúc ${at(r.saved)}`)), h('td', {}, weight(r.bytes)))),
        [...pictures].map(([id, l]) => h('tr', {}, h('th', { scope: 'row' }, `Ảnh ${when(id)}`, h('small', {}, ((all) => (all.length > 1 ? `bộ ${all.length} kênh: ${all.join(', ')}` : `riêng kênh ${all[0]}`))([...new Set(l.map((i) => channel(i.channel)))]))), h('td', {}, weight(l.reduce((n, i) => n + i.bytes, 0))))))),
  ];
}

export function mountEngine(el, ctx) {
  const book = h('div', {});
  const taken = h('span', {});
  const asks = h('ul', { class: 'asks-list' });
  const fill = () => {
    const q = `province=${ctx.province.id}&scenario=${scenario}`;
    asks.replaceChildren(...[
      ['may', 'sổ máy này, dạng thô'],
      [`tong-quan?${q}`, 'chuỗi số ở đầu trang'],
      [`thanh-vien?${q}`, '64 đường tốc độ gió và đường đi của bão'],
      [`luat?${q}&gio=13.9`, 'đếm lại với ngưỡng gió 13,9 m/s'],
      [`cac-lan?province=${ctx.province.id}`, 'các lượt tính gần đây, để xem máy đổi ý thế nào'],
      ['ve-tinh', 'ảnh nào, kênh nào, chụp lúc nào'],
    ].map(([a, words]) => h('li', {}, ((href, what) => (still ? what : link(href, what)))(`/api/hau-truong/${a}`, h('code', {}, `/api/hau-truong/${a.replace(/province=[^&]*&scenario=[^&]*&?/, '').replace(/\?.*province=[^&]*$|\?$/, '')}`)), h('span', { class: 'small' }, words))));
  };
  fill();
  el.append(
    h('div', { class: 'split wide-left' }, h('div', { class: 'engine', test: 'engine' }, book,
      h('div', { class: 'credits' }, h('h3', {}, 'Dựng trên công sức của ai'),
        h('dl', { class: 'log' },
          line('Ảnh', 'KMA GK-2A Satellite Data', taken, ', từ ', link('https://registry.opendata.aws/noaa-gk2a-pds/', 'kho mở của NOAA trên AWS'), '. Chúng tôi đã cắt và tô màu lại. NOAA không bảo trợ trang này.'),
          line('Bờ biển', link('https://www.naturalearthdata.com/', 'Natural Earth'), ', thuộc phạm vi công cộng.'),
          line('Hình 3D', link('https://threejs.org/', 'three.js'), ', giấy phép MIT.'),
          line('Chữ', 'Alegreya Sans và So Lich, giấy phép OFL.')))),
    h('div', { class: 'read ask-it' }, h('h3', {}, 'Tự hỏi máy'), h('p', {}, 'Dữ liệu dự báo, số đếm và thông tin ảnh trên trang này lấy từ mấy địa chỉ dưới đây. Mở ra là thấy dữ liệu thô, giờ ghi theo UTC, tức giờ Việt Nam trừ 7.'), asks)),
    h('p', { class: 'way-out' }, link(`../${carry}`, 'Về trang chính, xem câu trả lời cho nơi bạn ở')));
  function ask() {
    book.replaceChildren(h('p', { class: 'waiting' }, 'Đang mở sổ máy…'));
    engine().then((e) => { book.replaceChildren(...log(e)); taken.textContent = accessed(e); })
      .catch(() => book.replaceChildren(h('p', {}, 'Chưa lấy được sổ máy.'), h('button', { type: 'button', class: 'key', onclick: ask }, 'Thử lại')));
  }
  ask();
  return { setProvince: fill };
}
