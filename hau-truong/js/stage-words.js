// What chapter 1 says. Every fact is a row of ../research/advanced-satellite.md: its id stands beside it.
export const VIEWS = [['near', 'Lại gần vệ tinh'], ['overview', 'Toàn cảnh'], ['seen', 'Nhìn từ vệ tinh']];

export const PARTS = [
  ['ami', 'AMI', // A1 to A6, A2
    'Máy ảnh của vệ tinh, nặng 338 kg, gắn ở mặt luôn hướng về Trái Đất. Nó không chụp cả đĩa một lần: hai chiếc gương quay quét từng dải hẹp theo chiều đông–tây. Bức xạ thu vào được tách thành 16 kênh. Đầu dò hồng ngoại được làm lạnh tới khoảng 60 K, tức −213 °C. Hình chỉ vẽ một gương.'],
  ['ksem', 'KSEM: máy đo hạt', // K2, K5
    'Ba hộp nhỏ ở mặt quay lưng về phía Trái Đất, nhìn ra sáu hướng. Chúng đếm các hạt electron và proton bay tới từ không gian. KSEM theo dõi “thời tiết vũ trụ”, tách riêng với việc chụp ảnh mây.'],
  ['boom', 'KSEM: từ kế', // K3, K5
    'Một cần dài khoảng 1 m ở vách phía đông, mang hai trong bốn đầu đo từ trường. Hai đầu đo còn lại nằm trong thân.'],
  ['wing', 'Tấm pin mặt trời', // S8, S9, S11, S12
    'Một cánh duy nhất gồm hai tấm, nối với thân bằng cặp thanh hình chữ V. Công suất điện cấp cho cả vệ tinh là 2,6 kW. Lúc phóng cánh gập lại; mở ra thì vệ tinh rộng 8,9 m. Trong hình, chúng tôi xoay cánh về phía mặt trời. Phía đặt cánh và số tấm là suy ra từ hình vẽ của KMA.'],
];
export const MIRROR = 'Bóng Trái Đất trong gương lấy từ chính tấm ảnh thật.';
export const MODEL = 'Hình đơn giản hóa, dựng theo hình vẽ của KMA. Số tấm pin và phía đặt cánh là suy ra từ hình vẽ, chưa có văn bản xác nhận.'; //
export const NO_DISH = 'Chúng tôi không vẽ ăng-ten, vì chưa tìm được tài liệu nào mô tả nó.'; // S13
export const SKINS = 'Vân khảm vỏ trứng và nét khắc trên thân chỉ để trang trí.';
export const HOW = { mouse: 'Bấm vào hình rồi lăn chuột để tới gần.', touch: 'Kéo ngang để xoay, tách hoặc chụm hai ngón để tới gần hay lùi xa.' };
export const ORDER = 'Chưa có tài liệu nào ghi dải nào quét trước, nên các dải hiện ra xen kẽ, không phải thứ tự thật.'; // "Not found" in the research
