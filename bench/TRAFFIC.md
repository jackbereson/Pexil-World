# Pixel City · Giao thông với 100.000 cư dân

[Mở bản thử](http://localhost:5194/?size=128&population=100000&perf) và nhấn P để bật hoặc tắt chỉ số.

## Chrome

Bản production, Chrome 159, RTX 3060 qua D3D11, cửa sổ 1360 × 820, bốn Worker dựng hình. Bản đồ 128 × 128, seed 1842. Mỗi lần chạy có một lượt 0 dân và một lượt 100.000 dân. Bảng dưới dùng lượt 100.000 dân. Cột FPS đo 1.800 khung hình lia camera liên tục, khoảng 30 giây. Thống kê Worker lấy trên toàn lượt khoảng 41 giây. Cột zoom đo trung vị ba lần thu nhỏ đến khi hàng đợi dựng hình hết việc và GPU trả kết quả.

| Bản | FPS lia | p95 khung (ms) | Zoom (ms) | Tick TB / p95 / max (ms) | Hz | Trễ hơn 100 ms |
|---|---:|---:|---:|---:|---:|---:|
| [Rust cũ](pre-traffic.json) | 59,9 | 16,9 | 444,4 | 1,95 / 3,70 / 8,60 | 10,00 | 0 |
| [Giao thông, lần 1](traffic-first.json) | 59,6 | 18,8 | 425,0 | 9,41 / 36,80 / 98,40 | 9,94 | 1 |
| [Giao thông, lần 2](traffic-100k.json) | 60,0 | 16,8 | 332,8 | 2,43 / 3,80 / 9,40 | 10,00 | 0 |

Khung lâu nhất khi thu nhỏ ở hai lượt mới mất 87,5 và 87,9 ms. Vẫn có thể thấy khựng khi đổi mức chi tiết. Số lượt ít và chênh lệch giữa các lượt lớn, chưa thể kết luận zoom nhanh hơn. Chưa xác định nguyên nhân dao động thời gian Worker.

Bản cũ dùng chuyển động Manhattan đơn giản, 48 xe trang trí và 360 tick/ngày. Bản mới có 3.600 tick/ngày để xe đi qua nhiều ô trên từng đoạn đường. So sánh này đo chi phí chạy hai phiên bản với cùng dân số và thao tác camera. Số chuyến và quỹ đạo khác nhau. Tên bài đo Chrome `day` chỉ đoạn lia camera dài.

## Một ngày mô phỏng

Node chạy Wasm liên tục 3.600 tick, bỏ thời gian chờ và dựng hình. Trong game, một ngày dài 6 phút ở 10 Hz. Mỗi người có ca làm lệch giờ, số dư và điểm đi, đến gần nhà và nơi làm việc. Chuyến đang chạy tiếp tục đến đích khi đổi ca. Hai địa điểm dùng chung nút đường thì không cần xe.

| Kết quả | [Mặc định](traffic-day.json) | [Phân việc ngẫu nhiên](random-jobs-stress.json) |
|---|---:|---:|
| Lượt tìm đường A* | 199.734 | 205.761 |
| Lần đổi tuyến thành công | 0 | 40.477 |
| Chuyến đã hoàn tất | 186.595 | 70.782 |
| Đang đi, gồm cả chờ lúc cuối ngày | 13.139 | 94.498 |
| Chờ nhập làn | 76 | 22.686 |
| Dừng trên đường | 2.977 | 70.410 |
| Không có đường lúc khởi hành | 0 | 0 |

Mặc định 80% cư dân chọn nơi gần nhà nhất trong sáu nơi làm việc lấy mẫu ngẫu nhiên, 20% chọn tự do. Chuyến hoàn tất mất trung bình 224,2 tick. Khi mọi người đều chọn ngẫu nhiên toàn thành phố, hàng đợi lan ngược qua các giao lộ và mạng bị tắc nghiêm trọng. Đây là giả định về nhu cầu đi lại, chưa hiệu chỉnh từ dữ liệu thực địa.

## Phạm vi và kiểm tra

- Rust tạo 4.371 nút, 17.180 đoạn làn một chiều trên bố cục đường cố định, gồm đường vành đai và vòng xuyến. A* dùng khoảng cách Manhattan và chi phí tăng theo mức chiếm làn.
- Mỗi ô chỉ chứa một xe. Xe xếp hàng tại điểm xuất phát, chờ đèn theo trục, nhường xe trong vòng xuyến và cần chỗ trống để ra khỏi giao lộ. Khi lối ra tắc từ 24 tick, hệ thống có thể tìm đường khác, tối đa 16 lượt mỗi tick. Chưa mô phỏng gia tốc hay va chạm vật lý liên tục.
- Worker xử lý toàn bộ dân số, gửi tối đa 128 vị trí xe gần camera mỗi tick. Three.js nội suy theo ID. Trường bytes chỉ ước tính một phần bộ đệm.
- [66.672 lô và 1.296 mẫu hình học](traffic-parity.json) khớp bản TypeScript gốc. [Sáu khung WebGL](traffic-visual.json) khớp từng pixel khi tắt lớp xe và cố định thời gian. Xe đang chạy có vị trí khác do theo lộ trình.
- Chạy `npm run compare` để đo lại bản Rust cũ trong `bench/reference-rust`, bản hiện tại và một ngày mặc định. Chạy riêng `npm run bench:stress` cho phân việc ngẫu nhiên. Các lệnh ghi lại JSON tương ứng, trừ bản lưu lần 1.
