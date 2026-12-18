# Pixel City · Kế hoạch nâng cấp giao thông

**Trạng thái: Đề xuất, chưa triển khai.** Đã đo bản hiện tại với 100.000 cư dân. Các mục tiêu hiệu năng bên dưới dùng để nghiệm thu bản mới.

[Kế hoạch game](../PIXEL_CITY_PLAN.md) · [Hệ thống phân làn hiện tại](../bench/LANES.md) · [Dữ liệu đo trước khi nâng cấp](../bench/before-draw.json)

## Kết quả người chơi cần thấy

1. Mở **Roads** bằng B, chọn **Draw**, đặt điểm đầu, thêm các điểm uốn tùy ý rồi nối vào mạng đường. Xem trước đường, hướng xe và các điểm giao trước khi xây.
2. Xe đang chạy có thể chuyển sang làn cùng chiều để tránh hàng chờ hoặc chuẩn bị rẽ. Người chơi nhìn thấy xe dịch ngang và mức chiếm dụng thay đổi trên **Traffic** (T).
3. Khi xây, đóng, đảo chiều, xóa đường hoặc Undo, thành phố tiếp tục chạy. Cư dân giữ ID, nơi ở, việc làm, số dư và lịch làm việc. Xe và hành khách đang đi tiếp tục hành trình.
4. Giữ nguyên đồ họa cyberpunk, camera, ánh sáng, vật liệu voxel, metro và cầu vượt. Khi chưa sửa đường và đã tắt công cụ, ảnh thành phố phải khớp bản hiện tại trong cùng điều kiện.

## Mốc đo trước khi sửa

Chrome 159, RTX 3060, 1360 × 820, bốn Worker dựng hình. Thành phố 128 × 128, seed 1842, mật độ 86%, 100.000 cư dân. Bật heatmap, hai đoạn một chiều và một đoạn đóng. Mã nguồn đối chiếu nằm ở thư mục cục bộ `.baseline/before-draw`.

| Chỉ số | Kết quả một lượt |
|---|---:|
| Lia camera liên tục 1.800 khung | 59,6 FPS |
| Thời gian khung p95 / cao nhất | 20,5 / 28,9 ms |
| Khung trên 50 ms trong đoạn lia | 0 |
| Thời gian xử lý mỗi tick trung bình / p95 | 4,14 / 7,40 ms |
| Tần số Worker / số tick trễ trên 100 ms | 9,999 Hz / 0 |
| Thời gian ổn định sau ba lần thu nhỏ | 376,9 / 308,4 / 329,2 ms |

Đoạn `day` trong bài Chrome chỉ đo lia camera. Bài chạy đủ một ngày mô phỏng phải chạy riêng 3.600 tick. Một lượt đo chưa đủ để kết luận về chênh lệch nhỏ.

## 1. Sửa đường ngay trong mô phỏng

**Làm trước** vì cả công cụ vẽ và chuyển làn đều phụ thuộc vào cách cập nhật mạng đường.

Hiện tại `main.ts` gọi `population.reset()` khi áp dụng cấu hình đường. `src/population.ts` dừng Worker rồi tạo lại dân số. Rust trong `crates/core/src/plan.rs` chỉ cho cài mạng mới khi chưa có lượt tìm đường. Undo cũng đi qua `refresh()`.

- [ ] Tách thao tác đường khỏi thao tác tạo thành phố. Gửi lệnh có mã yêu cầu, phiên bản mạng gốc và danh sách thay đổi qua `src/population.worker.ts`. Giữ Worker và Wasm hiện tại.
- [ ] Rust kiểm tra trên bản mạng tạm. Kiểm tra ID, chiều đi, sức chứa, kết nối hai chiều giữa các khu và xung đột hình học. Từ chối toàn bộ lệnh nếu một phần lỗi. Chỉ cập nhật bản lưu và lịch sử Undo sau khi Worker xác nhận.
- [ ] Áp dụng tại ranh giới tick. Khi tạm dừng, cho phép cập nhật mạng và trả ảnh trạng thái mà không tăng tick. Với `population=0`, vẫn cho chỉnh và lưu sau khi kiểm tra mạng.
- [ ] Đóng lối vào làn bị xóa hoặc đảo chiều. Giữ xe đang ở trên làn đi hết đoạn theo chiều cũ. Chỉ mở chiều ngược khi xe cuối cùng đã thoát. Hiển thị trạng thái đang chờ giải phóng. Xử lý cả trường hợp Undo trong lúc chờ.
- [ ] Giữ ID ổn định cho đoạn và làn. Không tái sử dụng ID còn xe hoặc tuyến đang tham chiếu. Đánh dấu tuyến bị ảnh hưởng, tính lại A* từ nút tiếp theo và giới hạn số lượt tính lại mỗi tick. Xe chưa có tuyến mới chờ ở vị trí an toàn. Xe trong hàng chờ xuất phát cũng phải kiểm tra lại lối ra.
- [ ] Undo đường gửi lệnh nghịch đảo. Tránh phục hồi đồng hồ hoặc ảnh dân số cũ. Không thay đổi quy tắc của Generate và Load khi thay cả thành phố.

**Nghiệm thu:** Đóng đường khi có xe, đổi chiều liên tiếp, Undo lúc đang chạy và lúc pause. Kiểm tra đồng hồ, số dư, số chuyến hoàn tất, hành khách trên tàu và ID xe qua mỗi lệnh. Không mất xe, nhân đôi xe, dịch chuyển tức thời hoặc khởi động lại 400 tick đầu.

## 2. Vẽ đường tự do

- [ ] Trong `src/road-editor.ts`, thêm Draw, chọn từng điểm hoặc kéo để vẽ, xem trước, lùi một điểm, xác nhận và hủy bằng Esc. Chuyển tọa độ màn hình sang mặt đất theo camera. Cho phép đặt điểm ngoài lưới và bắt dính vào nút hoặc giữa đoạn đường.
- [ ] Dùng đường gấp khúc làm dữ liệu gốc. Rút gọn mẫu kéo chuột, bỏ điểm trùng, làm tròn góc theo bán kính đủ cho xe. Đo chiều dài theo tuyến thực để tính sức chứa và thời gian chạy.
- [ ] Tạo nút tại giao cắt cùng cao độ và tách đoạn cũ. Khi tách, ánh xạ xe theo quãng đường đã đi, giữ thứ tự và hướng. Đường khác cao độ đi qua nhau độc lập. Không nối nhầm vào ray metro hoặc mặt cầu phía trên.
- [ ] Xem trước vùng chiếm đất. Mặc định báo đỏ khi đè công trình, lô khóa, trụ cầu hoặc luồng nước chưa có cầu. Giữ nguyên công trình khi hủy. Đề xuất xử lý phá dỡ và xây cầu mới bằng công cụ riêng về sau.
- [ ] Rust lưu nút, hình dạng tuyến, các làn và hướng hợp lệ. Kiểm tra lại ước lượng A* khi có đường chéo để không đánh giá cao hơn chi phí thực. Đối chiếu chi phí với Dijkstra trên bản đồ kiểm thử nhỏ.
- [ ] Dựng mặt đường, vạch phân làn, lề và giao lộ bằng bảng màu hiện tại. Dùng cùng hình học tuyến cho mesh, vị trí xe, chọn đường và heatmap. Chỉ dựng lại vùng thay đổi. Không xóa toàn bộ cache lô.
- [ ] Lưu mạng tùy chỉnh và ID trong JSON có phiên bản. Đọc bản cũ với mảng `roads` hiện tại, kiểm tra dữ liệu trước khi thay thành phố. Kiểm tra lưu → tải → chỉnh tiếp → Undo.

**Nghiệm thu:** Vẽ đường chéo, đường nhiều khúc, nối vào giữa đoạn cũ, cắt qua hai phố, hủy bản nháp và xóa đường có xe. Xác nhận A* thực sự chọn tuyến mới khi có lợi và xe bám đúng vạch ở cả hai hướng.

## 3. Chuyển làn giữa đoạn

- [ ] Mở rộng `crates/core/src/traffic.rs`. Chỉ xét làn liền kề cùng chiều, đang mở và có đủ khoảng trống phía trước lẫn phía sau. Không chuyển trong giao lộ, trên vòng xuyến hoặc qua vạch cấm.
- [ ] Ưu tiên chuẩn bị rẽ, tiếp theo là tránh hàng xe đứng. Thêm thời gian chờ giữa hai lần đổi để tránh đảo làn liên tục. Giữ lựa chọn tất định theo tick và ID.
- [ ] Mỗi tick chia ba bước đề xuất, giải quyết tranh chấp, áp dụng. Giữ chỗ đích trong lúc chuyển, không cho hai xe đổi chéo xuyên nhau. Chỉ đếm mỗi xe một lần trong dân số và heatmap.
- [ ] Gửi tiến độ đổi làn cho xe trong vùng nhìn. Nội suy ngang trong `traffic.ts`, giữ hướng tiếp tuyến và cao độ. Khi sửa đường giữa lúc đổi làn, bảo toàn chỗ đã giữ tới khi xe hoàn tất hoặc trở về làn an toàn.
- [ ] Bổ sung số lần đổi thành công, bị từ chối, số xe đang đổi, hàng chờ tính lại tuyến và thời gian áp dụng lệnh vào chỉ số chẩn đoán.

**Nghiệm thu:** Có xe vượt hàng chờ khi làn bên thông thoáng, từ chối khi xe sau quá gần, hai xe tranh một ô chỉ có một xe thắng. Kiểm tra cả hai hướng một chiều, đường cong và đảo chiều khi đang đổi làn.

## 4. Kiểm thử và benchmark 100.000 dân

| Kịch bản | Bằng chứng cần lưu |
|---|---|
| A · Bản cũ và bản mới, cùng cấu hình ba đoạn đường | FPS, p95/p99 khung, khung trên 50 ms, zoom, thời gian tick và Hz |
| B · Vẽ và xóa đường khi đang lia camera | Độ trễ từ Apply đến xác nhận và khung hiển thị đầu tiên, số mesh dựng lại, số tuyến phải tính lại |
| C · Đóng, đảo chiều và Undo khi đường đông | Tick trước/sau, xe chờ thoát, hàng đợi A*, thời gian thông đường, số lần đổi làn |
| D · Một ngày 3.600 tick với lịch thao tác cố định | Tổng dân từng tick, số chuyến đường bộ và metro, số dư, đổi làn, số xe mất hoặc trùng, lỗi tìm đường |
| E · Đối chiếu hình ảnh | Sáu góc ngày, hoàng hôn, đêm, gần và xa với thời gian cố định, công cụ tắt và dân số 0. Chụp thêm đoạn đường mới có xe chạy |

Chạy tuần tự ít nhất ba lượt mỗi cấu hình trên cùng máy. Báo trung vị và lượt xấu nhất, ghi rõ phiên bản Chrome, GPU, seed và cỡ cửa sổ. Tách thời gian xử lý lệnh sửa mạng khỏi thời gian tick thường. Lưu JSON riêng trong `bench/` để giữ nguyên dữ liệu trước khi sửa.

**Mục tiêu đề xuất:** Worker đạt ít nhất 9,9 Hz, p95 tick thường dưới 10 ms, FPS lia camera giảm không quá 5% so với bản đối chiếu cùng phiên đo. Ưu tiên tính đúng của mô phỏng. Mọi lượt phải bảo toàn 100.000 cư dân, không có xe trùng ô hoặc tự biến mất và không có lệnh sửa đường nào làm đồng hồ quay về đầu ngày.

**Các lệnh hiện có:** `cargo test`, `cargo clippy --all-targets -- -D warnings`, `npm run unit`, `npm run lint`, `npm run build`, `npm test`, `npm run test:roads`, `npm run test:large`, `npm run bench:100k` và `npm run bench:lanes`. Cần bổ sung kịch bản B–D và cập nhật bài so ảnh để dùng đúng mốc trước khi vẽ tự do.
