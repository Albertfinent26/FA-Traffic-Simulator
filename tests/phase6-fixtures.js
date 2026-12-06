// Expected chính thức chép từ PLAN.md; không sinh từ implementation.
export const phase6Definitions = {
  "F27": [
    "Lọc/xóa/copy/giới hạn",
    "Log >500; lọc input n và đích q4; clear; clipboard denied",
    "Giữ 500 gần nhất, ID/counters không bị giảm; filter giao hai điều kiện; clear không đổi state/timer; copy fallback có thật"
  ],
  "F28": [
    "Save/load config",
    "Apply 20/4/25/3, reload",
    "Đọc đúng config; live q0 idle với 20s; không khôi phục timer đang chạy"
  ],
  "F29": [
    "Storage hỏng",
    "JSON sai, version lạ, thiếu field, thời lượng âm",
    "Dùng default có thông báo; không đưa dữ liệu lỗi vào controller"
  ],
  "F30": [
    "Storage không dùng được",
    "Adapter ném lỗi đọc/ghi/quota; có khóa của ứng dụng khác",
    "App vẫn chạy bằng RAM; báo chưa lưu; không xóa khóa khác hoặc localStorage.clear"
  ],
  "F31": [
    "History thật và giới hạn",
    "51 kết quả; chuỗi >1.000; chọn/xóa; reload",
    "Giữ 50; chuỗi dài không persist và có thông báo; chọn chỉ nạp input; không log mỗi Step; xóa không đụng config"
  ],
  "F32": [
    "Runner dùng actual và bắt lỗi",
    "Suite có hàm đúng, hàm stub sai một fixture, hàm ném exception",
    "Case đúng Pass; stub sai/exception Fail với actual/error; các ca chưa chạy Not Run; không đổi live session"
  ],
  "F33": [
    "Dashboard thống kê",
    "Run mới chưa chạy; rồi 8 Pass,2 Fail,5 Not Run trong bộ thử runner",
    "Ban đầu rate “—”; sau đó total15, passed8, failed2, notRun5, rate80%; manual không bị tự đánh Pass"
  ],
  "F34": [
    "Export JSON",
    "Run có Pass/Fail/Not Run, bấm export",
    "JSON parse được, số ca/expected/actual/status/environment khớp; không request upload"
  ],
  "C01": [
    "Rà lý thuyết",
    "Nội dung FA/DFA/NFA/ε-NFA/FSM/Moore/Mealy",
    "Đủ §12 PROMPT; công thức đúng kiểu; ghi nguồn và xử lý DOC-01–13; không dạy ε là symbol DFA hiện tại"
  ],
  "C02": [
    "Rà tám ứng dụng",
    "Mỗi mục ứng dụng",
    "Có bài toán/states/inputs/transitions/vai trò/ví dụ/lợi ích/giới hạn; nguồn bổ sung xác minh được; không khẳng định hệ thực chỉ là DFA đơn giản"
  ],
  "C03": [
    "Acceptance khác Safety",
    "t→q1; n→q4; r→q0; xem chú thích",
    "q1/q4 Rejected nhưng không vi phạm bất biến màu; q0 Accepted không chứng minh đủ vòng; ghi chú học tập và hạn chế rõ"
  ],
  "NF06": [
    "Privacy và injection",
    "Input HTML/script; storage object lạ; theo dõi Network; clear dữ liệu",
    "Hiện text hoặc Invalid Input, không thực thi; chỉ request asset cục bộ; không upload log/input/documents; không xóa khóa khác"
  ],
  "H01": [
    "History schema/Unicode/persist",
    "1004t; r; dữ liệu giả;51",
    "Persist≤1000; schema chặn giả;50 tối đa"
  ],
  "H02": [
    "Log500/clear/ID",
    "504 tín hiệu tner",
    "IDs5..504; clear giữ last; tiếp505"
  ],
  "H03": [
    "Bảy mục và độc lập",
    "LiveNight, ValidatorStep",
    "Giữ cảhai phiên và graphobjects"
  ],
  "H04": [
    "Config defensivecopy/domain",
    "mutation và số sai miền",
    "Không ghi sai miền; khôngalias"
  ],
  "H05": [
    "VoiceOver Phase6",
    "Log/storage/history/dashboard",
    "Tên, feedback đọc được; khôngfocus bất thường"
  ],
  "H06": [
    "ObjectURL cleanup",
    "JSONexport với adapterURL",
    "Blob JSON, downloadlocal,revoke,removeanchor"
  ]
};
