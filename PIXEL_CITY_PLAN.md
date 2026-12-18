# Pixel City Generator

**Quy hoạch** · [Kế hoạch tổng thể Neon Bay](docs/CITY_MASTER_PLAN.md) · [Tra cứu 100 hạng mục đô thị](docs/CITY_MASTER_PLAN.html)

**Kiến trúc** · [Bảng chọn 100 kiến trúc](docs/KIENTRUC_100.html) · [Danh sách và lộ trình](docs/KIENTRUC_100.md)

Mục tiêu của bản đầu là tạo được một khu phố thuộc địa Sao Hỏa đáng để chụp ảnh ở cả góc gần và góc rộng. Người dùng đổi seed để sinh thành phố mới, chỉnh một công trình, đổi giờ trong ngày rồi xuất PNG và lưu công thức để mở lại.

## 1. Mốc hình ảnh

Đối chiếu với [bài của Jonas Hietala](https://www.jonashietala.se/blog/2026/12/14/pixel_art_for_an_incompetent_artist/). Bài mô tả cách sinh hình học bằng code, voxel hóa, xác định vật liệu và hướng bề mặt, tính sáng, bóng, cạnh rồi chia sáu mức sáng trước khi lên màu. Bài cũng minh họa khói, đèn di động và bão bụi. Các thông số bên dưới là đề xuất cho PixelCity. Trước khi chốt bảng màu và góc máy, cần xem trực tiếp ảnh gốc ở kích thước thật.

| Cảnh đối chiếu | Câu hỏi cần trả lời khi duyệt |
| --- | --- |
| [Cửa hàng phóng to](https://www.jonashietala.se/images/mars/how/shop_zoom.png) | Mái hiên, biển hiệu và thiết bị trên mái còn rõ ở 1× không? Khi phóng to, các đường chéo có đều bước không? |
| [Chín bước dựng nhà sân trong](https://www.jonashietala.se/images/mars/how/courtyard_cut.png) | Có phân biệt được mặt sáng, mặt khuất, lòng sân và bóng sát chân công trình không? |
| [Khu phố ban ngày](https://www.jonashietala.se/images/mars/town-day.png) | Đọc được hướng đường, nhịp cao thấp và công trình chính ngay khi thu nhỏ không? |
| [Thành phố đông đúc](https://www.jonashietala.se/images/mars/growing_town.png) | Các khu có bản sắc riêng và các khoảng nghỉ đủ rõ khi nhìn xa không? |

## 2. Cảnh mẫu đầu tiên — Chợ Trạm Bình Minh

Một phố chợ nằm ở giao điểm của hai tuyến đường. Góc gần là cửa hàng mái hiên sọc với biển hiệu phát sáng, bên kia đường là sân trong có hai nhà kính. Khối nhà giật cấp ở phía sau dẫn mắt lên tháp nước. Đường ống nối tới xưởng nhỏ ở rìa khu phố. Chừa một bãi đất trống với vệt bánh xe để thấy rõ bóng nắng và màu đất.

- Dựng trên lưới 8 × 8 ô đất với 12–18 công trình, gồm cả lô ghép. Cố định bố cục và seed 1842 cho lần duyệt đầu. Đặt nhà thấp phía trước để nhìn thấy cửa và mặt tiền phía sau.
- Thử phép chiếu song song với cạnh nền đi ngang 2 pixel mỗi khi lên 1 pixel. Một ô hình thoi 64 × 32 pixel. Khung chuẩn 640 × 360, hiển thị 2× hoặc 3× bằng nearest-neighbor. Cho phép kéo camera theo pixel nguyên.
- Thử nền đất đỏ gỉ, tường màu cát và kem, thép xanh xám, kính xanh ngọc và đèn vàng hổ phách. Mỗi vật liệu có dải sáu sắc độ riêng. Dùng màu nhấn tập trung ở lối vào, mái hiên và điểm mốc.
- Nắng từ trái trên, bóng đổ qua đường và lên nhà kế bên. Tối hơn ở chân tường, dưới mái và khe hẹp. Chỉ nhấn cạnh ở đường bao và chỗ đổi mặt rõ. Giữ mảng tường lớn sạch để cửa sổ không thành nhiễu.
- Mỗi nhà có một hình dáng chính, một chi tiết nhận diện ở mặt tiền và một cụm thiết bị trên mái. Thay đổi tỷ lệ, độ lùi, hướng cửa và cấu trúc mái trước khi đổi màu.

## 3. Các mốc triển khai

| Mốc | Việc cần làm | Điều kiện qua mốc |
| --- | --- | --- |
| M0 · Đối chiếu | Mở ảnh gốc, ghi nhận tỷ lệ ô, mật độ chi tiết, độ tương phản, hướng sáng. Dựng hai thử nghiệm cùng một cửa hàng với độ phân giải khác nhau. | Có ảnh 1× và 4× của cả hai phương án, chọn được tỷ lệ cho cửa, tầng và đường. |
| M1 · Một công trình | Dựng cửa hàng, nhà sân trong, nhà giật cấp. Thêm chế độ xem từng bước kết xuất. | Ba nhà nhận ra được khi chỉ xem hình bóng. Mái hiên không thủng, góc nhà không rò sáng, không có viền đen quanh từng viên voxel. |
| M2 · Khu phố mẫu | Hoàn thiện Chợ Trạm Bình Minh. Thêm đường, lề, nền đất, tháp, xưởng, bóng liên công trình, khói nhẹ và đèn. | Xuất cùng khung hình ban ngày, hoàng hôn và ban đêm. So cạnh ảnh tham chiếu ở cùng tỷ lệ. Nếu cảnh còn phẳng hoặc rối, sửa tại đây trước khi mở rộng. |
| M3 · Sinh thành phố | Tạo đường chính, đường nhánh, chia lô, chọn công trình theo khu và hướng cửa ra đường. Mở rộng lên 32 × 32 ô, 8 họ công trình. | Kiểm tra 20 seed về chồng lô, đường đứt và cửa bị chặn. Xem ảnh tổng hợp để phát hiện dãy nhà lặp và đường bị che. |
| M4 · Trình chỉnh sửa | Thêm bảng điều khiển, chọn lô, khóa, sinh lại, hoàn tác, lưu và xuất. | Khóa một lô rồi đổi các lô khác. Lưu và mở lại trên cùng bản dựng cho cùng bố cục, camera và thời điểm. PNG không chứa giao diện. |
| M5 · Chuyển động và hiệu năng | Thêm xe giao hàng, drone có đèn, khói theo gió. Đo thời gian dựng và vẽ. Thử bão bụi sau khi cảnh ngày và đêm đạt yêu cầu. | Quay thử 20 giây khi kéo camera và đổi giờ. Không rung cạnh, không xuyên mái, đèn đi qua vật cản có che khuất. Báo cáo cấu hình máy và số đo. |

**Mốc duyệt quan trọng nhất là M2.** Bàn giao một trang so sánh có nút 1×/2×/4×, ảnh ngày và đêm, bật tắt bóng, cạnh, bảng màu, kèm seed và thông số camera. Ghi rõ điểm còn kém ảnh tham chiếu và thử sửa trên cùng cảnh. Chưa cần mô phỏng dân số hay kinh tế trong phiên bản này.

## 4. Thiết kế kỹ thuật đề xuất

Ứng dụng web chạy cục bộ bằng Vite, TypeScript, Three.js và WebGL2. Dùng Three.js để quản lý camera, render target và các lớp hiệu ứng. Phần tạo voxel, xác định mặt thấy được và shader bảng màu cần tự triển khai.

1. **Công thức công trình.** Từ seed, mã lô và tham số, sinh hộp, trụ, mái dốc và các cụm cửa, bồn nước, lan can. Tách chuỗi số ngẫu nhiên của đường, lô và trang trí để chỉnh một mái nhà không làm đổi cả phố.
2. **Voxel và bề mặt.** Dùng lưới cục bộ cho từng mẫu nhà. Chỉ giữ mặt ngoài, ghép mặt liền cùng vật liệu. Cache theo công thức và hướng xoay. Tránh tạo một đối tượng Three.js cho mỗi voxel.
3. **Kết xuất.** Vẽ vào bộ đệm độ phân giải thấp, lưu mã vật liệu, pháp tuyến và độ sâu. Khôi phục vị trí thế giới từ độ sâu để tính độ cao và đèn cục bộ. Tính bóng mặt trời chung cho cả khu, bóng tiếp xúc và cạnh theo chênh lệch độ sâu/pháp tuyến. Chọn một trong sáu sắc độ vật liệu, sau đó ghép đèn, khói và phóng nguyên lần. Tắt khử răng cưa và lọc mượt ở lớp pixel.
4. **Ổn định hình ảnh.** Cố định camera vào lưới pixel, giữ họa tiết đất theo tọa độ thế giới. Khi zoom xa, dùng phiên bản ít chi tiết với các cụm cửa lớn hơn. Kiểm tra ở nhiều mức DPI và kích thước cửa sổ.
5. **Hiệu năng.** Chia bản đồ thành cụm 8 × 8 ô, chỉ dựng lại cụm thay đổi và cập nhật vùng bóng bị ảnh hưởng. Đo trước khi chuyển tác vụ nặng sang Web Worker. Mục tiêu thử nghiệm là 60 FPS khi kéo bản đồ 32 × 32 ở 640 × 360 nội bộ trên máy phát triển. Ghi thêm thời gian khung hình p95, GPU, trình duyệt và thời gian sinh thành phố. Đây là mục tiêu chưa đo.

## 5. Trải nghiệm sử dụng

- **Mở ứng dụng** hiện ngay phố chợ đã dàn cảnh. Thanh trên có seed, tạo mới, hoàn tác, lưu và xuất PNG. Có chế độ ẩn toàn bộ giao diện.
- **Chỉnh thành phố** bằng mật độ, chiều cao tối đa, tỷ lệ nhà ở/cửa hàng/xưởng, giờ và hướng nắng. Xem trước thay đổi bố cục trước khi áp dụng nếu có lô đã khóa.
- **Chỉnh từng lô** bằng cách bấm vào nhà để đổi kiểu, tầng, mái, vật liệu, phụ kiện hoặc sinh biến thể. Khi khóa lô, giữ cả diện tích lẫn đường tiếp cận. Báo xung đột nếu bố cục mới không thỏa.
- **Lưu dự án** bằng JSON chứa phiên bản bộ sinh, seed, mạng đường, lô, chỉnh sửa, khóa, bảng màu, camera và giờ. Cho phép xuất PNG 1×, 2×, 4×.

## 6. Kiểm tra trước khi bàn giao

- Chụp cùng seed và camera ở ba cỡ cảnh. Đánh giá ở kích thước thật trước khi phóng lớn. So sánh với ảnh gốc bằng mắt vì bố cục và thiết kế công trình riêng.
- Chạy kiểm tra tái tạo từ JSON, thay đổi cục bộ, lô khóa, lối vào, kết nối đường và giới hạn chiều cao. So ảnh hồi quy của chính PixelCity với thời gian, hạt khói và camera cố định.
- Ghi lại lỗi còn thấy, những góc chưa kiểm tra và kết quả hiệu năng thực tế. Chỉ đánh dấu đạt chất lượng hình ảnh sau khi xem ảnh render thật.

## 7. Khu trung tâm cyberpunk

Mở [thành phố ban đêm](http://localhost:5194/?time=night) với seed 1842. Dùng nút chọn giờ để xem lại cùng bố cục. Ảnh xuất từ game gồm [trung tâm](previews/central.png), [tháp Prism](previews/prism.png), [ban ngày](previews/day.png), [hoàng hôn](previews/sunset.png) và [toàn cảnh đêm](previews/night.png).

### Đã tích hợp

- Mỗi thành phố mới có một sông uốn lượn và một nhánh vòng qua đảo phía bắc, cầu ở các trục đường cắt sông, quảng trường hai lô, hồ cảnh quan, tượng hình thoi và một quả cầu chiếu sáng tại vòng xuyến. Kênh và công trình là các lô có thể sửa và khóa. Thay một lô kênh bằng nhà sẽ ngắt dòng nước.
- Với seed 1842 và mật độ 86%, [bản đồ 12 × 12](previews/skyline-wide.png) có 31 lô cao tầng. Ngoài trung tâm, các cụm cao ốc phân bố theo seed và mật độ. Cascade Arcology là khu ở có vườn giật cấp. Halo Exchange có đài quan sát hình vòng. Vector Twins nối hai tháp mái vát bằng sảnh kính. Skyspire tạo nền cho các công trình chính. Zenith Needle thu nhỏ theo từng tầng. Cloud Gardens nối ba khối tháp bằng vườn trên cao. Titan Gate có khoảng thông tầng và cầu nối. Prism Tower chiếu hình mặt nạ cáo và chữ NOVA lên hai mặt nhìn thấy từ camera. Mặt tiền, biển dọc, biển ngang và biển trên mái dùng chung đồng hồ với game.
- Đèn đỏ và xanh bám theo pha của mô phỏng xe. Vòng xuyến giữ luật ưu tiên. Đường vành đai có vạch phân luồng và biển chỉ hướng. Phố có thêm vỉa hè, người đi bộ, tàu tốc hành hai chiều trên cao, ga, drone và khí cầu.
- Mở JSON cũ giữ nguyên loại lô. Generate áp dụng quy hoạch mới cho các lô chưa khóa. Chiều cao của công trình biểu tượng cố định theo kiến trúc riêng, độc lập với giới hạn tầng của nhà thông thường.

### Di chuyển trong thành phố

- Bấm R hoặc chọn Metro để camera bám theo một cư dân đi làm. Mũi tên vàng chỉ vị trí. Khi người đó đến nơi, camera chờ khoảng ba giây rồi chuyển sang chuyến kế tiếp. Bấm R lần nữa để ngừng theo dõi, hoặc dùng nút căn giữa để về toàn cảnh. Phím P bật số liệu giao thông.
- Bản đồ 12 × 12 có ba tuyến, mỗi tuyến ba ga. A và B chạy Đông–Tây, C chạy Bắc–Nam. Hai cầu đi bộ nối A2 với C3 và B2 với C1. Khách đổi tuyến phải xuống tàu, đi sang sân ga kế tiếp và xếp hàng lại. Cư dân ở gần tuyến, có ga đi khác ga đến và cách nhau tối đa mười chặng có thể đi tàu. Mỗi nhóm bốn ID dành một người đi đường bộ. Tàu đón khách theo thứ tự đến ga, tối đa 36 người. Mỗi chặng kéo dài tám giây, gồm 3,2 giây ở ga. Lương chỉ được tính khi người lao động đã đến nơi làm trong ca trực. Hết ca, họ đi ngược lại.
- Tàu, hàng chờ và vị trí đi bộ cùng dùng đồng hồ mô phỏng. Khi khởi tạo bản đồ 12 × 12 có tối đa 3.000 dân, game chạy trước 400 bước để mở cảnh giữa ca. Lưu JSON vẫn chỉ giữ dự án, không giữ chính xác từng chuyến đang diễn ra.
- Đường trên cao Đông–Tây cách đường mặt đất 18 đơn vị. Cầu vượt Bắc–Nam lên đến 49 đơn vị, đi qua phía trên đường sắt và cao tốc Đông–Tây. Xe chọn đường theo chi phí hành trình và tình trạng ùn tắc. Hai tầng nối với đường phố ở hai đầu mỗi đoạn và nối trực tiếp với nhau bằng bốn nhánh cong hai chiều.
- Khi có người chờ ở lề, giao lộ dành một pha cho người đi bộ. Xe dừng ở mọi hướng trước khi đèn đi bộ xanh. Khi đèn vàng, người đã bước xuống đường đi tiếp và người ở lề chờ lượt sau. P hiển thị số lượt chuyển tuyến, số người đến chỗ làm sau chuyển tuyến, số bước xe nhường đường và số lượt vào nhánh cao tốc.
- [Chuyển tuyến](previews/line-Changing-lines.png) · [Nút giao](previews/interchange.png) · [Toàn cảnh](previews/metro-lines.png) · [Sông và đảo](previews/river.png) · [Đường trên cao](previews/flyover.png) · [Theo dõi hành khách](previews/commute-Boarding.png)

### Những phần còn thiếu

1. **Đi lại của cư dân.** Bổ sung vé tàu và tìm đường trên mạng vỉa hè. Hiện đường đi bộ dùng các điểm định sẵn ở mép lô và vỉa hè. Chưa có tránh va chạm riêng giữa từng người với xe và đồ trang trí. Drone và khí cầu vẫn là hoạt họa.
2. **Địa hình và mạng lưới.** Bổ sung bến tàu, cống và kiểm tra nối sông sau khi sửa lô. Hình dạng sông dùng tọa độ thế giới cố định. Generate giữ các lô khóa nên chúng có thể ngắt nhánh sông.
3. **Kiến trúc và trình chỉnh sửa.** Cho phép chọn nội dung và màu hologram, chỉnh mái và vật liệu, thiết kế tòa nhà nhiều lô và xem trước xung đột khi sinh lại. Kiểm tra khoảng hở ga, đường ray, cầu và công trình với các tổ hợp lô do người chơi tự đặt.
4. **Hình ảnh và kiểm thử.** Cần thêm ánh sáng hắt từ từng biển lên công trình lân cận, thời tiết, bão bụi, xuất ảnh nhiều tỷ lệ và trang so sánh vật liệu của M2. Kiểm tra riêng cảnh mới trên thiết bị di động thật. Kiểm thử parity chỉ đối chiếu bộ lô cũ trên hai bộ sinh trong cùng điều kiện chiếu sáng.

### Tư liệu kiến trúc

Tham khảo cách thu nhỏ tiết diện theo độ cao trong [Burj Khalifa của SOM](https://www.som.com/projects/burj-khalifa/), vườn liên kết ba khối nhà của [Marina Bay Sands](https://www.safdiearchitects.com/projects/marina-bay-sands-hotel-and-skypark) và cách tổ chức cụm cao ốc trong [Corpo Plaza](https://www.artstation.com/artwork/qJeykz). Các công trình, biểu tượng và biển hiệu trong game được dựng riêng bằng voxel và đồ họa thủ tục.

