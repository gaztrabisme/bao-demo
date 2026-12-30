// Words that the pages which exist do not have. Plain English until the Vietnamese writer has given them.
// key: [placeholder, what it must say, where it shows, longest length in letters]
export const MISSING = {};
// Given by the Vietnamese writer (product/one-frame/copy-deep.json). {D} is the day of the satellite picture.
export const GIVEN = {
  questions: 'Từng câu hỏi một',
  strokes: 'Những lượt chạy nào được tính',
  numbers_here: 'Những con số tạo nên bức tranh này: gió trung bình 64 lượt chạy, tính bằng m/s',
  real_picture: 'Ảnh vệ tinh chụp thật ngày {D}, không có cơn bão trong ví dụ này.',
  pictures_by: 'Ảnh:',
  method_real: 'Khi dùng thật, trang này đọc dữ liệu từ mô hình dự báo WeatherNext 2 của Google. Bản công khai này dùng số liệu giả định, không kết nối với mô hình đó.',
};
export const W3 = Object.fromEntries(Object.entries(MISSING).map(([k, v]) => [k, v[0]]).concat(Object.entries(GIVEN)));
