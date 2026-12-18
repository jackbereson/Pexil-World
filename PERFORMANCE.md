> Số liệu lịch sử trước khi chuyển sang Web Worker. Xem [kết quả mới với 100.000 dân](bench/RESULTS.md). Lệnh npm run bench hiện ghi bench/streamed.json.
# Pixel City • kiểm tra bản đồ lớn

## Kết quả

Máy thử dùng CPU i7-12700, Chrome headless 159.0.8154.59, ANGLE D3D11 xác nhận RTX 3060. Canvas 1360 × 820, seed 1842, mật độ 86, ban ngày. Các số sau là một lần chạy ngắn trên máy này.

| Cạnh | Tổng lô | Kịch bản | Lô giữ mesh cuối bài | MiB hình học | FPS | p95 ms |
|---:|---:|---|---:|---:|---:|---:|
|12|144|Kéo quanh tâm|140|14,4|60|16,9|
|24|576|Kéo quanh tâm|322|31,3|60|16,8|
|32|1.024|Kéo quanh tâm|328|31,5|60|16,8|
|64|4.096|Kéo quanh tâm|328|32,4|60|16,8|
|128|16.384|Kéo quanh tâm|328|30,5|60|16,9|
|128|16.384|Kéo nhanh|327|29,0|60|17,5|
|128|16.384|Thu xa tối đa rồi kéo|2.126|73,5|58,8|20,0|

Ở 32 × 32, đứng yên, dữ liệu hình học giảm từ 180,9 xuống 27,6 MiB. Ở 128 × 128, so với bản đã có cache nhưng chưa có LOD, chuyển trực tiếp từ 100% xuống 28% giảm từ 1.223 xuống 488 ms. Khi kéo ở mức xa, p95 giảm từ 47,3 xuống 20,0 ms. Vẫn có khựng rõ khi đổi LOD. Bản 12 × 12 giữ chi tiết đầy đủ ở mọi mức zoom.

## Đọc số liệu

- Chạy `npm run bench` để build bản có gắn đo lường riêng và khởi chạy Chrome. Kết quả ghi vào [after.json](bench/after.json). [before.json](bench/before.json) dùng bản cũ chỉ thay kích thước lưới. [pre-lod.json](bench/pre-lod.json) là mốc trước khi giảm chi tiết. Những bản này không đại diện cho mô phỏng kinh tế hay giao thông.
- Bài đo gọi draw trực tiếp mỗi requestAnimationFrame, bỏ 10 khung đầu, đo 60 khoảng thời gian tiếp theo. FPS là số khung chia thời gian, p95 là phân vị 95 của khoảng cách giữa hai khung. Bài đo bỏ qua giới hạn cập nhật của app. Bản cũ có ngưỡng 65 ms nên số đo render 60 FPS không phải FPS người dùng thấy ở bản cũ.
- Pan quanh tâm theo sóng sin biên độ 110 đơn vị. Fast đi 30 đơn vị/khung, far đi 10 đơn vị/khung. Mỗi lô rộng 50 đơn vị. Switch đo riêng lần đổi zoom có đọc lại một pixel để chờ GPU. Initial tính từ sinh thành phố tới lần đọc pixel đầu, chịu ảnh hưởng của cache shader, không phải thời gian tải trang.
- MiB chỉ cộng mảng thuộc tính và chỉ mục mesh từng lô. Không bao gồm toàn bộ heap, VRAM, shadow map, lịch sử undo hay bộ nhớ trình duyệt. Draw calls và số tam giác là mẫu khung cuối, có thể bao gồm lần cập nhật bóng.
- Mở [bản đồ 128 × 128](http://localhost:5194/?size=128&perf), nhấn P bật/tắt bảng đo thực tế. Chờ qua khoảng đầu có biên dịch shader. Chạy `npm run test:large` khi dev server ở cổng 5194 để kiểm tra chỉnh lô, khóa, zoom, kéo và mở lại save.

## Giới hạn và hướng tiếp theo

- 16.384 lô là kích thước dữ liệu thế giới. Ở mức xa nhất trong bài đo chỉ một phần bản đồ nằm trong camera. Xe vẫn là 48 mô hình trang trí chạy quanh trung tâm. Chưa chạy tìm đường, mô phỏng cư dân, điện nước hay kinh tế.
- Sinh mesh và chuyển LOD còn đồng bộ trên luồng chính. Ưu tiên chuyển sang worker, giới hạn số mesh tải lên mỗi frame và giữ mesh cũ đến khi mesh mới sẵn sàng. Theo dõi đổi zoom và p95 khi kéo qua khu chưa tải.
- Trước khi tăng số cư dân, cần bài đo tick mô phỏng riêng cho nhiều mức dân số, lưu lượng tìm đường, thời gian chờ của hàng đợi và thời gian lưu game. Chạy dài trên GPU tích hợp và thiết bị di động trước khi công bố cấu hình tối thiểu.

## Repo tham khảo

- [dgreenheck/simcity-threejs-clone](https://github.com/dgreenheck/simcity-threejs-clone) minh họa city builder bằng Three.js.
- [fenomas/noa](https://github.com/fenomas/noa/blob/master/docs/history.md) có ngưỡng nạp và gỡ chunk riêng. Pixel City dùng khoảng đệm theo camera trên từng lô.
- [RenaudRohlinger/stats-gl](https://github.com/RenaudRohlinger/stats-gl) hỗ trợ đo GPU/CPU cho WebGL. HUD hiện tại tự đo khoảng khung hình và thống kê Three.js, chưa dùng GPU timer query.
- [citybound/citybound](https://github.com/citybound/citybound) tham khảo mô hình actor cho phần mô phỏng sau này. Chưa tích hợp mã nguồn từ các repo này.

