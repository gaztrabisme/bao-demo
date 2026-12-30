// Numbers and moments as they are written in Vietnam. The clock is always Vietnam's (UTC+7).
const NB = '\u00a0';
const forms = new Map();
const form = (d) => { if (!forms.has(d)) forms.set(d, new Intl.NumberFormat('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d })); return forms.get(d); };
export const number = (x, digits = 0) => (Number.isFinite(x) ? form(digits).format(x).replace(/^-(?=[0.,]+$)/, '').replace('-', '−') : '');

const WEEK = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'].map((w) => w.replace(' ', NB));
const two = (n) => String(n).padStart(2, '0');
export function parts(when) {
  const t = new Date(new Date(when).getTime() + 7 * 3600e3);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), hour: t.getUTCHours(), min: t.getUTCMinutes(), sec: t.getUTCSeconds(), week: WEEK[t.getUTCDay()], iso: t.toISOString().slice(0, 10) };
}
export const time = (when, { seconds = false } = {}) => { const p = parts(when); return `${two(p.hour)}:${two(p.min)}${seconds ? `:${two(p.sec)}` : ''}`; }; // 09:00
export const date = (when, { week = false } = {}) => { const p = parts(when); return `${week ? `${p.week}${NB}` : ''}${p.d}/${p.m}`; }; // 25/12, thứ Sáu 25/12
export const moment = (when) => `${time(when)} ${date(when, { week: true })}`; // 19:00 thứ Sáu 25/12
export const celsius = (c, digits = 0) => `${number(c, digits)}${NB}°C`;
export const unit = (x, digits, u) => `${number(x, digits)}${NB}${u}`;
export function span(minutes) { // 69 -> 1 giờ 9 phút
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}${NB}phút`;
  if (m >= 48 * 60) return `${Math.floor(m / 1440)}${NB}ngày`;
  return `${Math.floor(m / 60)}${NB}giờ${m % 60 ? ` ${m % 60}${NB}phút` : ''}`;
}
export const size = (b) => (b >= 1e6 ? unit(b / 1e6, 1, 'MB') : unit(b / 1e3, 0, 'kB'));
export const cap = (s) => s[0].toLocaleUpperCase('vi') + s.slice(1);
export const fmt = { number, time, date, celsius, moment, unit, span, size, parts, cap };
