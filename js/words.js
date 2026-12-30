// Labels the page puts around the server's own sentences, and the words for moments in Vietnam.
export const W = {
  ask: 'Bão có tới nhà mình không?',
  where: 'Nhà mình ở đâu?',
  search: 'Gõ tên tỉnh, thành phố hoặc chọn ở dưới.',
  forInstance: 'Ví dụ: hai phong',
  none: 'Không thấy tên này. Thử gõ ít chữ hơn.',
  back: 'Quay lại',
  change: 'Đổi nơi',
  size: 'Cỡ chữ',
  sizes: ['vừa', 'to', 'rất to'],
  stop: 'Dừng hình',
  go: 'Cho hình chạy',
  wait: 'Đang lấy số liệu…',
  failed: 'Chưa lấy được số liệu. Trang này chưa trả lời được.',
  official: 'Trước khi làm gì, hãy xem bản tin chính thức.',
  open: 'Mở bản tin chính thức',
  retry: 'Thử lại',
  earliest: 'Sớm nhất là',
  sure: 'Chắc đến đâu?',
  tally: 'Mỗi nét là 1 trong 10 lần thử. Nét tím: lần có gió mạnh do bão.',
  tallyWind: 'Mỗi nét là 1 trong 10 lần thử. Nét tím: lần có gió mạnh.',
  days: 'Từng ngày',
  seeWind: 'Xem gió',
  maybe: 'Có thể có bão.',
  soon: 'Còn quá sớm để nói chắc.', // follows the one above
  notYet: 'chưa thấy gì, nhưng còn quá sớm để nói chắc.', // follows the one below
  storm: 'Bão',
  farDays: 'Hai ngày sau còn xa, nên chỉ xem có bão hay không.',
  lasting: (end) => `Gió mạnh có thể kéo dài đến ${end}. Hai ngày dưới đây chỉ nói về bão.`,
  lastingStorm: (end) => `Gió cơn bão này có thể còn mạnh đến ${end}. Hai ngày dưới đây chỉ xem có bão hay không.`,
  calmStorm: 'Chưa thấy gió mạnh do bão.',
  calmWind: 'Chưa thấy gió mạnh.',
  past: 'đã qua',
  few: 'rất ít',
  atMost: 'Gió mạnh',
  map: 'Gió trên Biển Đông',
  mean: 'Gió trên hình là trung bình của 64 lần thử, nên nhẹ hơn gió thật khi có bão.',
  outside: 'Nơi nằm ngoài các đường này vẫn có thể có gió mạnh.',
  dots: 'Chấm trắng: tâm bão trong 64 lần thử',
  stormFar: 'Bão còn ở xa',
  paths: 'Mỗi đường mờ là đường đi của tâm bão trong một lần thử, tất cả là 64 lần.',
  chips: 'Mỗi chấm trắng là vị trí tâm bão lúc đó.',
  someChips: (n) => `Lúc đó chỉ ${n} trong 64 lần thử có tâm bão trong hình, mỗi lần là một chấm trắng.`,
  noChips: 'Lúc đó không lần thử nào có tâm bão trong hình.',
  noMap: 'Chưa vẽ được hình gió. Câu trả lời ở trên vẫn dựa theo số liệu mới nhất.',
  again: 'Vẽ lại',
  fresh: 'Vừa có số liệu mới.',
  before: 'Trước',
  after: 'Sau',
  tell: 'Báo cho người nhà',
  share: 'Gửi cho người nhà',
  shared: 'Đã mở phần gửi tin.',
  copied: 'Đã sao chép. Mở Zalo hoặc tin nhắn rồi dán vào.',
  notCopied: 'Máy không cho sao chép. Hãy chụp màn hình để gửi.',
  how: 'Trang này tính bằng cách nào?',
  // the first screen
  toDetails: 'Xem rõ hơn',
  chooseHome: 'Chọn nơi mình ở',
  changeHome: 'Đổi nơi ở',
  moment: ({ part, week }, days) => `${part} ${days <= 0 ? 'nay' : days === 1 ? 'mai' : week}`, // the short form of the server's {T}
  plateStorm: (t) => `Bão ${t}`,
  plateWind: (t) => `Gió mạnh ${t}`,
  pause: 'Tạm dừng',
  play: 'Chạy tiếp',
  waitFront: 'Chờ một chút nhé...',
  frontDown: { top: 'Chưa lấy được tin mới', big: 'Chưa trả lời được', below: 'Lát nữa mở lại hoặc xem Tin chính thức.' },
  toAdvanced: 'Thích kỹ thuật? Xem hậu trường',
};
export const URL_OFFICIAL = 'https://nchmf.gov.vn';

const PARTS = [['rạng sáng', 5], ['sáng', 11], ['trưa', 13], ['chiều', 18], ['tối', 24]];
const WEEK = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'];
export const cap = (s) => s[0].toLocaleUpperCase('vi') + s.slice(1);

// A moment on a wall clock in Vietnam (UTC+7, no summer time).
export function vn(when) {
  const t = new Date(new Date(when).getTime() + 7 * 3600e3);
  const hour = t.getUTCHours();
  const day = t.getUTCDay();
  return {
    y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), iso: t.toISOString().slice(0, 10),
    part: PARTS.find((p) => hour < p[1])[0], week: WEEK[day], ink: ['sunday', '', '', '', '', '', 'saturday'][day],
  };
}
export const vnDay = (iso) => vn(`${iso}T05:00:00Z`); // noon there
export const bind = (s) => s.replace(/(thứ|Chủ) (?=\p{L})/gu, '$1\u00a0'); // the two words of a weekday stay together
export const phrase = (when) => { const v = vn(when); return bind(`${v.part} ${v.week}\u00a0${v.d}/${v.m}`); };
export const gap = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
export const nearness = (n) => ['Hôm nay', 'Ngày mai', 'Ngày kia'][n] ?? (n < 0 ? `${-n} ngày trước` : `${n} ngày nữa`);
export const tenths = (share) => (share <= 0 ? 0 : share >= 1 ? 10 : Math.min(9, Math.max(1, Math.floor(share * 10 + 0.5))));
export const plain = (s) => s.normalize('NFD').replace(/\p{Mn}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const keep = (text, name) => (name ? text.replaceAll(name, name.replaceAll(' ', '\u00a0')) : text); // a name stays in one piece

const SIDES = ['bắc', 'đông bắc', 'đông', 'đông nam', 'nam', 'tây nam', 'tây', 'tây bắc'];
export const windFrom = (u, v) => SIDES[Math.round(((Math.atan2(-u, -v) * 180) / Math.PI + 360) / 45) % 8];

export function howText() {
  return [
    "Mọi thứ trên trang này đều dựng sẵn để xem thử trang trông ra sao. Các con số ở đây không lấy từ dự báo nào cả. Muốn biết thời tiết thật, mình xem bản tin chính thức nhé.",
    "Khi dùng thật, máy tính chạy thử 64 lần cho cùng một cơn bão. Trang sẽ đếm xem có bao nhiêu lần gió bão mạnh tới chỗ nhà mình.",
    `Nếu 60 trên 64 lần giống nhau thì khá chắc. Nếu chỉ 10 trên 64 lần thì có thể có, có thể không.`,
    'Trang này chỉ nói về gió. Trang không có thông tin về mưa lớn, ngập lụt, nước biển dâng và sạt lở đất. Những thứ đó có thể nguy hiểm hơn gió, nên hãy xem bản tin chính thức.',
    "Trang không hỏi tên tuổi và cũng không theo dõi ai cả. Nơi mình chọn và cỡ chữ chỉ lưu ngay trên máy này thôi.",
    'Bờ biển: Natural Earth.',
    'KMA / NMSC GK-2A · NOAA Open Data.',
  ];
}
