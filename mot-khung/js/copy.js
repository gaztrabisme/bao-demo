// Words of this page, as delivered in product/one-frame/copy.json. Do not write others here.
export const C = {
  "depth_label": "Xem gọn hay kỹ",
  "depth": [
    "Xem nhanh",
    "Theo giờ",
    "Đầy đủ"
  ],
  "change_home": "Chọn nơi khác",
  "search_place": "Tìm tỉnh, thành phố",
  "tap_map": "Hoặc chạm bản đồ",
  "nearby_none": "Không tìm thấy nơi này",
  "wind_here": "Gió theo giờ ở {P}",
  "wind_unit": "Đường đậm là mức giữa 64 lượt chạy; dải mờ là phần lớn các lượt.",
  "strong_line": "Từ cấp 8",
  "real_wind_note": "Gần bão, gió thật thường mạnh hơn trên biểu đồ này.",
  "runs_title": "64 lượt chạy thử",
  "runs_hint": "Chạm một đường để xem lượt đó trên bản đồ",
  "run_n": "Lượt chạy số {N}",
  "run_summary": "Trong lượt {N}, gió mạnh nhất ở {P} đạt {W} vào {T}.",
  "run_storm": "Trong lượt này, tâm bão đi qua cách {P} gần nhất {K} km.",
  "run_no_storm": "Trong lượt này không có bão.",
  "all_runs": "Xem cả 64",
  "layers_title": "Bản đồ đang hiện",
  "layers": [
    "Gió",
    "Áp suất",
    "Mức khác nhau",
    "Đường đi bão"
  ],
  "point_hint": "Chạm điểm bất kỳ trên biển để xem số liệu",
  "older_runs": "Dự báo trước đó nói gì",
  "older_note": "Dự báo được làm hai lần mỗi ngày; mỗi đường là một lần dự báo.",
  "how": "Làm sao mình biết được?",
  "play": "Chạy",
  "pause": "Dừng",
  "now": "Bây giờ",
  "loading": "Đợi một chút nhé",
  "failed": "Chưa tải được, chạm để thử lại."
};
export const fill = (s, v) => s.replace(/\{(\w)\}/g, (_, k) => v[k]);
