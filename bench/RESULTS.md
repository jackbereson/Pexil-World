# Pixel City • Web Worker và 100.000 cư dân

[Mở bản thử](http://localhost:5194/?size=128&population=100000&perf) hoặc chọn **100k** trong City settings. Nhấn P để xem thống kê. Bản đồ thông thường mặc định tắt mô phỏng dân số.

## Kết quả trên máy thử

Chrome headless 159.0.8154.59, GPU RTX 3060 qua ANGLE D3D11, CPU i7-12700, canvas 1360 × 820, seed 1842, mật độ 86, bản đồ 128 × 128. Mỗi bên chạy trên bản build riêng. Kiểm tra cùng đường camera và độ phân giải. Các kết quả là một đợt đo ngắn, không đại diện cho mọi GPU.

| Kịch bản | Đồng bộ, 0 dân | Worker, 0 dân | Worker, 100.000 dân |
| --- | ---: | ---: | ---: |
| Trung vị khoảng khung đầu khi thu xa | 380,7 ms | 16,7 ms | 16,7 ms |
| Trung vị thời gian tải đủ khi thu xa | 380,2 ms | 288,5 ms | 290,2 ms |
| Khung chậm nhất trong 3 lượt thu xa | 417,2 ms | 27,9 ms | 54,5 ms |
| Kéo nhanh, 120 khung | 60 FPS | 60 FPS | 60 FPS |
| Kéo ở góc xa, 120 khung | 60 FPS | 60 FPS | 60 FPS |

Với 100.000 dân, ba lần thu từ 100% xuống 28% lần lượt đạt 52,9 / 60 / 60 FPS trong cửa sổ 30 khung. Thời gian tải đủ là 362,4 / 279,1 / 290,2 ms. Một khung vượt 50 ms. Hai lần phóng gần tải đủ trong 85,7 và 79,6 ms. Kéo xa liên tục 1.800 khung đạt 60 FPS, p95 16,9 ms, tối đa 21,8 ms. Góc xa chỉ hiển thị một phần thành phố.

Khoảng khung đầu đo từ callback requestAnimationFrame bắt đầu đổi zoom đến callback tiếp theo, không phải phép đo độ trễ từ chuột tới màn hình. Thời gian tải đủ tính đến khi hết yêu cầu mesh của khung đích và đọc lại một pixel GPU. Khi kéo liên tục, worker có thể còn yêu cầu đang chờ. FPS cao không đảm bảo mọi lô đã hiện đủ. Bài đo chủ động điều khiển camera bằng một vòng requestAnimationFrame thay cho vòng UI, giữ mô phỏng chạy theo thời gian thực.

## Mô phỏng

- Một worker cập nhật 100.000 bản ghi mỗi 100 ms, một ngày bằng 360 tick. Mỗi cư dân có nút nhà và nơi làm việc lấy từ các lô của bản đồ, vị trí, pha ca làm, phần đường đã đi và số dư. Khi thiếu loại lô cần thiết, chọn từ các lô có công trình.
- Một nút đại diện cho cụm 2 × 2 lô. Mỗi tick chọn trục di chuyển theo khoảng cách Manhattan. Tải tại nút ở tick trước làm giảm tốc độ. Bài thử khởi tạo người dân ở đầu bên kia của hành trình để tạo tải đi lại cao.
- 412 tick trong 41,2 giây, đạt 10 Hz. Thời gian tính trong worker trung bình 2,16 ms, p95 4,2 ms, tối đa 10,1 ms. Không có tick bắt đầu trễ quá 100 ms. Tổng dung lượng các mảng trạng thái chính là 1.432.768 byte, chưa gồm chi phí trình duyệt, worker, renderer và các cấu trúc phụ.
- Đây là tải mô phỏng đơn giản. Chưa có A* trên mạng đường tùy chỉnh, va chạm, kinh tế thị trường hay vẽ từng cư dân. 48 xe trang trí độc lập với cư dân. Tạm dừng cũng dừng mô phỏng. Đổi loại lô, sinh lại thành phố, mở save hoặc hoàn tác sẽ khởi tạo lại dân số. Save JSON vẫn chỉ lưu dự án thành phố.

## Tái lập

- Chạy riêng `npm run bench:100k` trên Node 26 với Chrome. Kết quả mới ghi vào [workers.json](workers.json). [sync.json](sync.json) là lần đo bản đồng bộ trước thay đổi, lưu trong thư mục cục bộ .baseline/pre-workers. Tùy chọn `--before` của bench/workload.mjs cần bản sao đó.
- Chạy `npm run bench` để kiểm tra năm cỡ bản đồ và xem [streamed.json](streamed.json). Đây là bộ đo khác, lấy một lần chuyển zoom và 60 khoảng khung sau giai đoạn làm nóng.
- Với dev server cổng 5194, `npm run test:large` kiểm tra HUD, ảnh sau khi đổi zoom, generate, undo liên tiếp lúc tạm dừng, chỉnh lô, khóa và mở lại JSON. `npm run unit` kiểm tra tính xác định, tổng cư dân, ngân sách và kích thước mảng.

## Luồng render

Tối đa bốn worker dựng voxel và mesh theo lô 12 yêu cầu, trả mảng bằng transferable buffers. Camera mới thay hàng đợi cũ. Main thread kiểm tra đúng yêu cầu trước khi nhận dữ liệu, ưu tiên vùng trống và giữ mesh cũ cho tới khi có bản thay thế. Mỗi lần vẽ nhận tối đa 120 mesh và giới hạn thời gian xử lý phía CPU khoảng 3 ms trước bước render. Đây là ngân sách mềm, không giới hạn thời gian driver GPU. Khi thu xa, camera mở dần theo tiến độ. Export PNG chờ tải đủ. Nếu worker dựng hình không khả dụng, ứng dụng chuyển sang dựng theo từng đợt trên main thread.
