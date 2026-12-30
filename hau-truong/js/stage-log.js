// The story of one scan, told from the satellite's own notes.
import { h } from './data.js';
import { kind } from './kind.js';
import { s } from './stage-flat.js';
import { DEG, dot, onOrbit, starAt, unit } from './stage-geo.js';

const RAD = Math.PI / 180;
const NB = '\u00a0';

// Where the notes point: the disk, the strips, the coast marks and the stars, all in the satellite's own angles.
function chart(log, date, disk, coast) {
  const down = unit(onOrbit(disk.lon0).map((v) => -v));
  const east = [-Math.sin(disk.lon0 * RAD), 0, -Math.cos(disk.lon0 * RAD)];
  const R = Math.asin(1 / disk.h) * DEG; // half the width of the Earth, in degrees
  const angle = (p) => [((p[0] * disk.step - disk.cx) / disk.kx) * DEG, ((p[1] * disk.step - disk.cy) / -disk.ky) * DEG]; // pixel -> degrees, south down
  const k = 20; // drawing units in a degree
  const out = [];
  const n = log.swaths ?? 0;
  const lines = [];
  for (let i = 1; i < n; i++) {
    const y = -R + (2 * R * i) / n;
    const x = Math.sqrt(R * R - y * y);
    lines.push(`M${(-x * k).toFixed(1)} ${(y * k).toFixed(1)}H${(x * k).toFixed(1)}`);
  }
  out.push(s('circle', { r: R * k, class: 'ball' }));
  if (coast) {
    let d = '';
    for (const r of coast) {
      let last = null;
      for (let i = 0; i <= r.length; i += 2) {
        const p = i < r.length ? disk.at(r[i + 1], r[i]) : disk.at(r[1], r[0]);
        if (!p) { last = null; continue; }
        const [x, y] = angle(p).map((v) => v * k);
        if (last && i < r.length && Math.hypot(x - last[0], y - last[1]) < 1.6) continue;
        d += `${last ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
        last = [x, y];
      }
    }
    out.push(s('path', { d, class: 'shore' }));
  }
  out.push(s('path', { d: lines.join(''), class: 'strips' }));
  const cross = (x, y, r) => `M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`;
  const marks = (log.landmarks?.places ?? []).map((p) => disk.at(p.lat, p.lon)).filter(Boolean).map((p) => angle(p).map((v) => Math.round(v * k * 10) / 10));
  if (marks.length) out.push(s('path', { d: marks.map(([x, y]) => cross(x, y, 5)).join(''), class: 'marks' }));
  const seen = new Map();
  for (const l of [log.stars?.visible, log.stars?.infrared]) for (const st of l?.seen ?? []) seen.set(`${st.ra} ${st.dec}`, st);
  for (const st of seen.values()) {
    const v = starAt(st.ra, st.dec, date);
    if (dot(v, down) < 0.9) continue;
    const [x, y] = [Math.asin(dot(v, east)) * DEG * k, -Math.asin(v[1]) * DEG * k];
    out.push(s('path', { d: `M${x} ${y - 7}L${x + 1.6} ${y - 1.6}L${x + 7} ${y}L${x + 1.6} ${y + 1.6}L${x} ${y + 7}L${x - 1.6} ${y + 1.6}L${x - 7} ${y}L${x - 1.6} ${y - 1.6}Z`, class: 'star' }));
    if (st.name) out.push(s('text', { x: x - 12, y: y + 22, class: 'star-name', 'text-anchor': 'middle' }, st.name));
  }
  return { svg: s('svg', { viewBox: `${-12.9 * k} ${-10.9 * k} ${23.5 * k} ${21.8 * k}`, role: 'img', 'aria-label': `Đĩa Trái Đất nhìn từ vệ tinh, chia ${n} dải; các ngôi sao đã ngắm nằm sát ngoài mép đĩa; các mốc bờ biển đã khớp nằm trên đĩa.` }, out), stars: seen };
}

const inAustralia = (p) => p.lat < -10 && p.lat > -45 && p.lon > 112 && p.lon < 155;

export function story(ctx, disk) {
  const log = ctx.satellite?.newest;
  if (!log) return null;
  const { fmt } = ctx;
  const [start, end] = [new Date(log.start), new Date(log.end)];
  const long = Math.round((end - start) / 1000);
  const mid = new Date((start.getTime() + end.getTime()) / 2);
  const figure = h('figure', { class: 'notes-chart' });
  const { svg, stars } = chart(log, mid, disk, null);
  const seen = [...stars.values()];
  const named = seen.find((x) => x.name);
  figure.append(svg, h('figcaption', { class: 'small' }, kind('drawing'), ` dựng từ nhật ký. Dấu cộng: mốc bờ biển đã khớp. Ngôi sao: sao đã ngắm, đặt đúng vị trí trên bầu trời lúc ${fmt.time(mid)}. Các dải chia đều cho dễ hình dung.`));
  ctx.coast?.then((c) => { svg.replaceWith(chart(log, mid, disk, c).svg); }).catch(() => {});

  const row = (big, name, ...text) => h('li', {}, h('b', { class: 'big-n' }, big), h('div', {}, h('h4', {}, name), h('p', {}, ...text)));
  const rows = [];
  if (log.swaths) {
    rows.push(row(fmt.number(log.swaths), 'dải quét', `Một chiếc gương đưa tầm nhìn chạy ngang theo chiều đông–tây, thành một dải hẹp. Gương kia chuyển nó sang dải kế bên. Quét đủ ${fmt.number(log.swaths)} dải mới hết đĩa, nên dải đầu và dải cuối của cùng một tấm ảnh được chụp cách nhau mấy phút. Quét từ cực bắc hay cực nam trước thì chúng tôi chưa tìm được tài liệu ghi rõ.`));
  }
  const [vis, ir] = [log.stars?.visible?.count ?? 0, log.stars?.infrared?.count ?? 0];
  if (vis + ir) {
    const again = seen.length < vis + ir ? `, ngắm ${fmt.number(seen.length)} ngôi sao khác nhau` : '';
    rows.push(row(fmt.number(vis + ir), 'lần ngắm sao', `Trong lần chụp này nó còn nhìn ra ngoài mép Trái Đất${again}: ${fmt.number(vis)} lần bằng kênh ánh sáng nhìn thấy, ${fmt.number(ir)} lần bằng kênh hồng ngoại. `,
      named?.name === 'Rigel' ? `Trong đó có Rigel (xích kinh ${fmt.number(named.ra, 1)}°, xích vĩ ${fmt.number(named.dec, 1)}°).` : named ? `Trong đó có ${named.name}.` : ''));
  }
  const places = log.landmarks?.places ?? [];
  if (log.landmarks) {
    rows.push(row(fmt.number(log.landmarks.count), 'mốc bờ biển', places.length && places.every(inAustralia) ? 'Những khúc bờ biển trong ảnh đã khớp được với vị trí biết trước. Lần này mọi mốc đều ở Úc.' : 'Những khúc bờ biển trong ảnh đã khớp được với vị trí biết trước.'));
  }
  if (log.pointing) {
    const { ewMicrorad: e, nsMicrorad: n } = log.pointing;
    rows.push(row(`${fmt.number(Math.hypot(e, n), 1)}`, 'phần triệu radian', `Đó là độ lệch trung bình còn lại sau khi so khớp; một ô ảnh rộng 56 phần triệu radian (µrad). Vì là số trung bình, lệch hai phía bù cho nhau: từng chỗ có thể lệch tới khoảng một ô ảnh (nguồn: bài báo của Kim và cộng sự, 2021, không phải tệp ảnh).`));
  }
  const why = vis + ir && log.landmarks ? h('p', { class: 'small' }, 'Sao và mốc bờ biển giúp biết ống kính đang hướng vào đâu. Công dụng này là chúng tôi suy ra từ tên các mục trong tệp.') : null;
  return h('div', { class: 'notes' },
    h('div', { class: 'notes-text' },
      h('h3', {}, `Nhật ký một lần chụp`),
      h('p', { class: 'notes-time' }, h('b', {}, fmt.time(start, { seconds: true })), h('span', { class: 'notes-bar', 'aria-hidden': 'true' }), h('b', {}, fmt.time(end, { seconds: true }))),
      h('p', { class: 'small' }, `${fmt.date(start, { week: true })}, giờ Việt Nam. Từ dải đầu tới dải cuối: ${Math.floor(long / 60)}${NB}phút ${long % 60}${NB}giây. Mọi con số dưới đây ghi trong chính tệp ảnh, trừ chỗ có ghi nguồn khác.`),
      h('ol', { class: 'notes-list' }, rows), why),
    figure);
}
export const lightTime = (km) => km / 299792.458;
