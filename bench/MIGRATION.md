# Pixel City • Rust/WASM và TypeScript với 100.000 cư dân

[Mở bản mới](http://localhost:5194/?size=128&population=100000&perf) · [Dữ liệu TypeScript](typescript-100k.json) · [Dữ liệu Rust](rust-100k.json) · [Đo xen kẽ](ticks.json)

## Phạm vi

Bản đối chứng là [mã TypeScript trước khi chuyển lõi](reference-ts), đã có bốn worker dựng mesh và một worker mô phỏng. Cả hai bản dùng Three.js, shader, camera, UI, phân giải voxel theo mức zoom và cơ chế tải dần như nhau. Rust thay thế bộ sinh số theo seed, quy tắc lô, đường và vòng xoay, địa hình voxel, 11 họ công trình, tạo mesh và mô phỏng cư dân. Nền sa mạc bằng shader, xe trang trí, khói, biên tập, lưu và đọc JSON vẫn ở frontend. Ngoài việc chuyển ngôn ngữ, bản Rust tính tốc độ di chuyển một lần cho mỗi nút trong mỗi tick và dùng mặt nạ bit cho kích thước phù hợp.

## Đo trong Chrome

Máy thử dùng i7-12700 và RTX 3060 qua ANGLE D3D11. Chrome 159.0.8154.59 headless, canvas 1360 × 820, bản đồ 128 × 128, seed 1842, mật độ 86. Chạy hai bản production lần lượt trên cùng máy, cùng đường camera. Mỗi bản có lượt 0 dân rồi lượt 100.000 dân. Kết quả dưới đây thuộc lượt 100.000 dân.

| Chỉ số | TypeScript | Rust/WASM |
| --- | ---: | ---: |
| Thời gian đo mô phỏng | 41,61 s | 41,41 s |
| Số bước | 416 | 414 |
| Tần số thực | 9,998 Hz | 9,996 Hz |
| Thời gian trung bình mỗi bước | 2,77 ms | 2,11 ms |
| Phân vị 95 mỗi bước | 5,00 ms | 3,60 ms |
| Bước chậm nhất | 10,80 ms | 22,10 ms |
| Bước bắt đầu muộn hơn 100 ms | 0 | 0 |
| Đứng yên / kéo gần / kéo nhanh | 60 / 60 / 60 FPS | 60 / 60 / 60 FPS |
| Kéo ở góc xa trong 1.800 khung | 59,9 FPS | 59,9 FPS |
| Phân vị 95 của khoảng khung khi kéo xa | 17,2 ms | 17,2 ms |
| Trung vị khoảng khung đầu khi thu xa | 16,6 ms | 16,7 ms |
| Trung vị tải đủ sau khi thu xa | 459,3 ms | 317,2 ms |
| Khung chậm nhất trong ba lần thu xa | 99,5 ms | 84,9 ms |
| Mảng trạng thái dân và giao thông | 1.432.768 byte | 1.432.768 byte |

Thời gian CPU tính theo đồng hồ của worker giảm khoảng 24% trung bình và 28% ở p95. Bước chậm nhất tăng hơn gấp đôi. Tần số mục tiêu vẫn là 10 Hz. Tải đủ khi thu xa giảm khoảng 31% trong cặp lượt này. Ba lần thu từ 100% xuống 28% lần lượt mất 464,0 / 378,2 / 459,3 ms với TypeScript và 398,1 / 317,2 / 307,8 ms với Rust. Ảnh bắt đầu đổi trước khi tải đủ. FPS trong các cửa sổ 30 khung này lần lượt là 45,0 / 51,4 / 48,7 và 50,0 / 56,3 / 58,1.

[Script đo](workload.mjs) thay vòng UI bằng một vòng requestAnimationFrame để phát lại đường camera. Mốc tải đủ gồm lúc hàng đợi mesh đích về 0 và GPU trả về một pixel. Khoảng khung đầu không đo độ trễ chuột đến màn hình. Thời gian bước gồm xử lý trong worker và đọc kết quả, không đo tổng CPU hay toàn bộ RAM. Bản đồ chứa 16.384 lô, cuối lượt kéo xa giữ 2.124 mesh. Các lô mới có thể đang chờ trong lúc di chuyển.

## Kiểm tra độ tin cậy

- Tải nền biến động. Trong hai lần thăm dò đầu, [TypeScript](typescript-first.json) đạt 1,93 ms trung bình, [Rust trước tối ưu tính tốc độ](rust-loaded.json) đạt 7,29 ms và trễ 3 bước. CPU toàn máy được ghi nhận ở 93% trong lần Rust. Các lượt đó khác tải và khác phiên bản tối ưu. Giữ lại dữ liệu để đọc cùng cặp lượt mới. Không coi tốc độ cải thiện là mức đảm bảo trên máy khác.
- [Đo riêng trong Node](ticks.mjs) đảo thứ tự gọi TypeScript và Wasm sau mỗi bước. Sau 360 bước làm nóng, trung vị 720 bước đạt 2,76 và 1,74 ms tương ứng. Kiểm tra cùng dữ liệu đầu ra sau từng bước. Không chạy render trong phép đo này.
- [Đối chiếu dữ liệu](parity.json) kiểm tra 66.672 lô ở năm kích thước và ba seed. 1.296 bộ mesh khớp byte vị trí, pháp tuyến, màu và chỉ mục, gồm cả lô trống, 11 họ công trình, 2 mức chi tiết. Báo cáo 100.000 dân khớp từng bước trong 720 bước. Đây là đối chiếu báo cáo tổng hợp.
- [Đối chiếu ảnh](visual.json) so SHA-256 của RGBA trên WebGL ở 6 cảnh với cùng thời điểm 12,5 giây, cùng seed và camera. Cả 6 cặp khớp. Ảnh PNG được tạo ở thư mục visual khi chạy lại.
- Dân cư di chuyển theo lưới Manhattan, có pha ca làm, giới hạn tốc độ do tải nút và số dư cơ bản. Không có A* trên mạng đường tự do hay render từng người. 48 xe trang trí độc lập với mô phỏng. Trạng thái dân cư được khởi tạo lại khi mở dự án hoặc thay đổi loại công trình.

## Chạy lại

Cài Rust stable cùng target wasm32-unknown-unknown, Node 26 và Chrome. Từ thư mục dự án chạy `npm ci`, `npm run parity` rồi `npm run compare`. Chạy tuần tự, không chạy thêm benchmark cùng lúc. Mỗi lần chạy ghi lại các tệp JSON. Các bản đối chứng trong reference-ts chỉ dành cho kiểm thử, không được nhập vào ứng dụng phát hành.
