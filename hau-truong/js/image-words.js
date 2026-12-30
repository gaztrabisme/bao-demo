// What chapter 2 knows about the sixteen channels and about clouds. The ids are rows of ../research/advanced-satellite.md
// (S, K, A, L, P) and advanced-weather.md (W).
import { number as n } from './fmt.js';

// Centre of each channel in micrometres (table "The 16 channels"); null: we have not downloaded it.
export const CHANNELS = [
  ['vi004', 0.47, null], ['vi005', 0.509, null], ['vi006', 0.639, null], ['vi008', 0.863, null],
  ['nr013', 1.374], ['nr016', 1.609], ['sw038', 3.827], ['wv063', 6.182], ['wv069', 6.937], ['wv073', 7.325],
  ['ir087', 8.584], ['ir096', 9.616], ['ir105', 10.35], ['ir112', 11.214], ['ir123', 12.336], ['ir133', 13.284],
].map(([id, um, have]) => ({ id, um, have: have !== null, name: id.toUpperCase() }));

// Height of the air that is this cold in the standard tropical profile (W08, the table under "Height from temperature").
const TALL = [[10, 3], [0, 4.6], [-20, 7.6], [-40, 10.6], [-60, 13.6], [-70, 15.1], [-78, 17]];
export function heightOf(c) {
  for (let i = 1; i < TALL.length; i++) {
    const [[t0, h0], [t1, h1]] = [TALL[i - 1], TALL[i]];
    if (c <= t0 && c >= t1) return h0 + ((h1 - h0) * (t0 - c)) / (t0 - t1);
  }
  return null;
}

// Cloud words belong to the clean window channels alone (spec 9.1); a height to IR105 alone.
export const CLEAN = ['ir087', 'ir105', 'ir112', 'ir123'];
const GAS = { ir096: 'ozon', ir133: 'CO₂' };
const cloud = (c) => (c > 10 ? 'biển, đất hoặc mây thấp' : c > 0 ? 'thường là mây thấp' : c > -20 ? 'thường là mây tầng trung' : c > -60 ? 'thường là mây cao' : 'đỉnh mây dông rất cao, hoặc mây ti dày'); // W07 with W16

// What a value usually is: [in a few words, the height or why there is none].
export function meaning(channel, c, lat) {
  if (channel.startsWith('nr')) return ['phần ánh sáng mặt trời dội lại', channel === 'nr013' ? 'Kênh này nhạy với mây ti mỏng ở rất cao.' : 'Mây nước phản xạ mạnh, mây băng yếu hơn, nên kênh này giúp phân biệt hai loại.'];
  if (channel.startsWith('wv')) return ['nhiệt độ của hơi ẩm hoặc đỉnh mây, không phải mặt đất', `Khi trời quang, kênh này nhìn ở độ cao khoảng ${{ wv063: '8–10', wv069: '6–8', wv073: '3–6' }[channel]}\u00a0km. Độ cao này là ước tính; mây dày che hết phần bên dưới.`];
  if (channel === 'sw038') return ['tia hồng ngoại lẫn ánh nắng', `Ban ngày kênh này lẫn ánh nắng dội lại, nên số này không phải nhiệt độ thật của mây.${c < -40 ? ' Ngoài ra, kênh này không chính xác với mây rất lạnh.' : ''}`];
  if (GAS[channel]) return [`nhiệt độ đo xuyên qua khí ${GAS[channel]}`, `Khí ${GAS[channel]} hấp thụ một phần, nên biển quang mây cũng hiện ra lạnh.`];
  const what = lat > 23 && c <= 10 ? 'mây, hoặc đất lạnh' : cloud(c); // in winter the ground north of 23°N is as cold as a cloud, in every window channel
  if (channel !== 'ir105') return [what, 'Độ cao chỉ tính ở kênh IR105.'];
  if (c > 10) return [cloud(c), 'Ấm thế này thì không suy ra được độ cao.'];
  if (lat > 23) return [what, 'Không tính độ cao ở phía bắc 23°B: không khí mùa đông ở đó không khớp bảng tra nhiệt đới.'];
  if (lat < 4) return [cloud(c), 'Trang này chỉ tính độ cao trong khoảng từ 4 đến 23°B.'];
  if (c < -78) return [cloud(c), 'Lạnh hơn mức của bảng: đỉnh mây vượt cao.'];
  return [cloud(c), `Đỉnh mây cao khoảng ${n(heightOf(c), 0)}\u00a0km, có thể thấp hơn thật 1–2\u00a0km; mây mỏng cho kết quả sai nhiều hơn.`];
}

// What the bright parts are not, by channel: the slip "Điều ảnh không nói".
export function limits(channel) {
  if (channel.startsWith('nr')) return 'Chỗ sáng là nơi dội lại nhiều ánh nắng. Kênh này không cho biết mây lạnh hay ấm, cũng không cho biết ở đó có mưa hay không.';
  if (channel.startsWith('wv')) return 'Chỗ sáng là hơi ẩm hoặc mây ở trên cao, không chắc là bên dưới có mưa.';
  if (channel === 'sw038') return 'Ban ngày, ánh nắng dội lại làm đỉnh mây trông ấm hơn thật, nên mây dông rất lạnh cũng có thể không sáng.';
  if (GAS[channel]) return `Chỗ sáng là chỗ lạnh, nhưng không chắc là mây: khí ${GAS[channel]} làm cả biển quang mây cũng hiện ra lạnh.`;
  return 'Chỗ sáng là đỉnh mây lạnh, không chắc là mưa to: mây ti dày cũng lạnh như thế.';
}

// The two archipelagos: where the name goes, and islands as on the simple page (js/sea/inset.js).
export const ISLES = [
  { name: 'Hoàng Sa', at: [16.55, 112.0], islands: [[16.98, 112.26], [16.84, 112.35], [16.68, 112.72], [16.54, 111.6], [16.46, 111.75], [15.79, 111.2]] },
  { name: 'Trường Sa', at: [9.3, 113.9], islands: [[11.44, 114.32], [11.07, 114.28], [10.93, 114.0], [10.38, 114.48], [10.19, 114.35], [9.9, 114.34], [8.96, 113.7], [8.86, 112.2], [8.66, 111.92], [7.9, 112.92]] },
];
