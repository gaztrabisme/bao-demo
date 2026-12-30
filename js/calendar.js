// What a Vietnamese wall calendar prints under the date: the lunar day, the year's name and the solar term.
// Lunar dates follow Hồ Ngọc Đức's published method (new moons and the sun's longitude, in Vietnam time, UTC+7).
const PI = Math.PI;
const INT = Math.floor;
const TZ = 7;

function julian(d, m, y) {
  const a = INT((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return d + INT((153 * mm + 2) / 5) + 365 * yy + INT(yy / 4) - INT(yy / 100) + INT(yy / 400) - 32045;
}

function newMoon(k) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let jd = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  jd += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let c = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  c = c - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr) - 0.0004 * Math.sin(dr * 3 * Mpr);
  c = c + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  c = c - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  c = c - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  c = c + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const delta = T < -11
    ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
    : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return INT(jd + c - delta + 0.5 + TZ / 24);
}

function sunSector(jdn) {
  const T = (jdn - 0.5 - TZ / 24 - 2451545) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L -= PI * 2 * INT(L / (PI * 2));
  return INT((L / PI) * 6);
}

function month11(y) {
  const k = INT((julian(31, 12, y) - 2415021) / 29.530588853);
  const nm = newMoon(k);
  return sunSector(nm) >= 9 ? newMoon(k - 1) : nm;
}

function leapOffset(a11) {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let i = 1;
  let arc = sunSector(newMoon(k + i));
  let last;
  do {
    last = arc;
    i++;
    arc = sunSector(newMoon(k + i));
  } while (arc !== last && i < 14);
  return i - 1;
}

function lunar(d, m, y) {
  const day = julian(d, m, y);
  const k = INT((day - 2415021.076998695) / 29.530588853);
  let start = newMoon(k + 1);
  if (start > day) start = newMoon(k);
  let a11 = month11(y);
  let b11 = a11;
  let year;
  if (a11 >= start) {
    year = y;
    a11 = month11(y - 1);
  } else {
    year = y + 1;
    b11 = month11(y + 1);
  }
  const diff = INT((start - a11) / 29);
  let leap = false;
  let month = diff + 11;
  if (b11 - a11 > 365) {
    const at = leapOffset(a11);
    if (diff >= at) {
      month = diff + 10;
      leap = diff === at;
    }
  }
  if (month > 12) month -= 12;
  if (month >= 11 && diff < 4) year -= 1;
  return { day: day - start + 1, month, year, leap };
}

const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
const MONTHS = ['Giêng', 'Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy', 'Tám', 'Chín', 'Mười', 'Mười Một', 'Chạp'];

// { n: 15, day: 'Rằm', month: 'tháng Mười Một', year: 'Bính Ngọ' }
export function lunarWords(d, m, y) {
  const l = lunar(d, m, y);
  return {
    n: l.day,
    day: l.day === 15 ? 'Rằm' : l.day <= 10 ? `Mùng ${l.day}` : String(l.day),
    month: `tháng ${MONTHS[l.month - 1]}${l.leap ? ' nhuận' : ''}`,
    year: `${CAN[(l.year + 6) % 10]} ${CHI[(l.year + 8) % 12]}`,
  };
}

// The 24 solar terms: the sun's apparent longitude in steps of 15 degrees, starting from the spring equinox.
const TERMS = ['Xuân phân', 'Thanh minh', 'Cốc vũ', 'Lập hạ', 'Tiểu mãn', 'Mang chủng', 'Hạ chí', 'Tiểu thử', 'Đại thử', 'Lập thu', 'Xử thử', 'Bạch lộ',
  'Thu phân', 'Hàn lộ', 'Sương giáng', 'Lập đông', 'Tiểu tuyết', 'Đại tuyết', 'Đông chí', 'Tiểu hàn', 'Đại hàn', 'Lập xuân', 'Vũ thủy', 'Kinh trập'];
function sunLongitude(jd) { // degrees, good to about 0.01 (Meeus, chapter 25)
  const dr = PI / 180;
  const T = (jd + 0.0008 - 2451545) / 36525;
  const M = (357.52911 + 35999.05029 * T) * dr;
  const L = 280.46646 + 36000.76983 * T + (1.914602 - 0.004817 * T) * Math.sin(M) + 0.019993 * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const apparent = L - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * T) * dr);
  return ((apparent % 360) + 360) % 360;
}
// The term this day belongs to, and whether it begins on this very day in Vietnam.
export function solarTerm(d, m, y) {
  const midnight = julian(d, m, y) - 0.5 - TZ / 24;
  const at = (jd) => INT(sunLongitude(jd) / 15);
  const term = at(midnight + 1);
  return { name: TERMS[term], first: term !== at(midnight) };
}
