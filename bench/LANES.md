# Pixel City · Chỉnh đường và phân làn

[Chơi bản 100.000 dân](http://localhost:5194/?size=128&population=100000&perf). B mở Roads, T bật Traffic, Esc tắt cả hai. Chọn đoạn đường, chọn chiều theo mũi tên trên màn hình rồi bấm Apply. Dùng Undo để quay lại. Thay đổi đường khởi động lại các chuyến đi. Save lưu cấu hình đường và lô, không lưu trạng thái từng xe.

## Đo trong Chrome

Chrome 159, RTX 3060, D3D11, 1360 × 820, 4 worker dựng hình. Map cyberpunk 128 × 128, seed 1842, mật độ 86%, 100.000 cư dân. Cùng tuyến camera và thiết lập đồ họa. Mỗi cấu hình chạy một lượt có dân sau một lượt 0 dân. So sánh với bản cyberpunk ngay trước khi thêm công cụ, đồng bộ hai tệp bố cục và trang trí phố để các lượt dùng cùng cảnh.

| Kịch bản | FPS lia camera | Khung p95 | Zoom trung vị | Worker TB / p95 | Tần số |
|---|---:|---:|---:|---:|---:|
| [Trước cập nhật](before-lanes.json) | 56,5 | 18,1 ms | 378,2 ms | 3,43 / 4,60 ms | 10,00 Hz |
| [Bản mới, mặc định](lanes-100k.json) | 57,2 | 18,1 ms | 351,6 ms | 3,48 / 4,90 ms | 10,00 Hz |
| [Đã chỉnh đường + heatmap](lanes-heat-100k.json) | 57,1 | 18,1 ms | 329,1 ms | 3,34 / 4,50 ms | 10,00 Hz |

FPS và p95 tính trên 1.800 khung lia camera. Thời gian xử lý Worker tính trên cả lượt khoảng 43 giây. Không có tick bắt đầu muộn hơn lịch quá 100 ms. Trung vị zoom là thời gian chờ dựng xong sau ba lần thu nhỏ, có đồng bộ GPU. Bản cũ có hai khung trên 50 ms khi lia, khung lâu nhất 351,9 ms. Hai bản mới không ghi nhận khung trên 50 ms khi lia. Khi thu nhỏ, khung lâu nhất ở bản mới mặc định mất 55,9 ms. Tần số khung hình thay đổi cả ở lượt 0 dân. Mẫu này chưa đủ để kết luận tốc độ tăng.

## [Một ngày mô phỏng](lanes-day.json)

Node chạy cùng Wasm, 3.600 tick liên tục, bật lấy số liệu 16.128 làn bề mặt mỗi tick. Đổi đoạn 4001 và 4128 thành hai làn một chiều theo hai hướng khác nhau, đóng đoạn 4003 (ID từ 0). Còn 17.226 làn đang hoạt động trên toàn mạng, gồm đường cao tốc và các nhánh. Mỗi tick kiểm tra hai làn đóng đều trống, đủ 100.000 cư dân và không có lỗi tìm đường lúc khởi hành.

- 181.519 chuyến đường bộ và 3.116 chuyến metro hoàn tất. 3.227 lượt đổi tuyến đường bộ thành công.
- Cuối ngày có 42.595 người ở nhà, 42.264 người làm việc, 15.141 người đang đi hoặc chờ. 3.777 xe dừng trên đường và 77 xe chờ nhập làn.
- CPU trung bình 3,04 ms/tick, p95 3,84 ms. Bài Node bỏ thời gian chờ và dựng hình.

## Phạm vi

Công cụ chỉnh 8.064 đoạn có sẵn giữa các nút mặt đất. Có thể đóng hoặc mở lại, đổi chiều và dành cả hai làn cho cùng một hướng. Mặt đường vẫn được giữ khi đóng. Xe chọn làn khi vào đoạn, ưu tiên lối trống rồi đến hướng rẽ và hàng xe ngắn hơn. Chưa có chuyển làn giữa đoạn hay vẽ tuyến tự do xuyên công trình. Heatmap hiển thị tỷ lệ số xe trên sức chứa từng làn ở tick mới nhất. Chưa phủ đường vành đai, cầu vượt, nhánh nối và vòng xuyến.

Chạy `npm run bench:100k` và `npm run bench:lanes` riêng trên máy rảnh. Chạy `npm run test:roads` khi server ở cổng 5194. Kiểm tra hình ảnh bằng `node bench/visual.mjs --roads` với bản lưu cục bộ `.baseline/before-lanes`. [Đối chiếu khung WebGL](lanes-visual.json) tắt dân số và lớp công cụ, cố định thời gian và camera.
