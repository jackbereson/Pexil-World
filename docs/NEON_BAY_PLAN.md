# PixelCity — Organic City và Neon Bay

**Trạng thái** · Đề xuất quy hoạch, chưa triển khai trong game.  
**Mốc đầu tiên** · Prototype 2D Neon Bay trên phạm vi tương đương bản đồ 32 × 32 hiện tại.

## Mục tiêu

Khi thu nhỏ, người chơi nhận ra thành phố qua hình dáng dòng sông, vành đai trung tâm, các cầu và khu cảng. Khi phóng gần, hướng nhà, bề rộng đường và khoảng cách giữa các giao lộ thay đổi theo từng quận. Giữ phong cách voxel cyberpunk, quảng trường hologram và các công trình đặc trưng của PixelCity.

Giữ lưới vuông ở những nơi có lý do quy hoạch rõ ràng như cảng và khu tài chính. Dùng địa hình, lịch sử phát triển và chức năng từng khu để quyết định hướng đường ở những nơi còn lại.

## Bản đồ đề xuất

![Sơ đồ Neon Bay với trung tâm hướng tâm, ba cầu và cảng phía đông nam](assets/neon-bay-plan.png)

Sơ đồ minh họa bố cục, chưa theo tỉ lệ. Đường vàng biểu thị đại lộ và cầu, màu hồng là metro trên cao, màu xanh ngọc là hành lang cây xanh ven sông.

### Ý tưởng từ bốn ảnh tham khảo

| Ảnh | Áp dụng vào PixelCity |
| --- | --- |
| [Ảnh 1](assets/neon-bay-ref-01.png) | Dùng đường hướng tâm và vành đai bao quanh quảng trường. Đổi hướng các cụm phố ở rìa trung tâm. |
| [Ảnh 2](assets/neon-bay-ref-02.png) | Để dòng sông chia các quận. Đặt cầu tại các trục có nhu cầu kết nối rõ ràng. |
| [Ảnh 3](assets/neon-bay-ref-03.png) | Thay đổi mật độ xây dựng, tạo bờ vịnh bất quy tắc và các tuyến phố nhỏ xen giữa trục lớn. |
| [Ảnh 4](assets/neon-bay-ref-04.png) | Phân cấp đường bằng bề rộng, bổ sung đường chéo, cao tốc, nút giao khác mức và cảng. |

Bốn ảnh gốc do người dùng cung cấp để tham khảo quy hoạch. Sơ đồ Neon Bay là phương án riêng của PixelCity.

### Bố cục Neon Bay

Một dòng sông uốn qua phía đông và phía nam lõi trung tâm. Ba cầu đường bộ lần lượt kết nối lõi với khu tài chính phía đông, tuyến đi cảng phía đông nam và khu dân cư phía tây nam. Cao tốc chạy vòng ngoài để xe hàng tiếp cận cảng mà không cần xuyên quảng trường.

| Khu vực | Quy hoạch và công trình |
| --- | --- |
| Central Core | Quảng trường hologram, hai vành đai, đại lộ hướng tâm và cụm cao ốc. |
| Old Town | Phố nhỏ đổi hướng, ngã ba chữ T, nhà thấp tầng, cửa hàng san sát. |
| Prism District | Trung tâm tài chính, Prism Tower, biển quảng cáo lớn, đại lộ và ga metro. |
| South Bank | Nhà ở, đường cong nhẹ, công viên và trường học. |
| Harbor | Cầu cảng, container, kho, cần cẩu và đường sắt vận chuyển hàng hóa. |
| Riverfront | Tuyến đi bộ liên tục ven sông, bờ kè, cây xanh và bến tàu. |
| Industrial Zone | Nhà máy, cơ sở lọc dầu, đường xe tải nối cảng và cao tốc. |

## Mạng lưới đường

| Cấp đường | Vai trò và thiết kế đề xuất |
| --- | --- |
| Expressway | 6–8 làn, có đoạn trên cao và nhánh ra vào. |
| Boulevard | 4–6 làn, dải phân cách và hàng cây. |
| Avenue | 4 làn, kết nối các quận. |
| Local Street | 2 làn, tiếp cận nhà ở và cửa hàng. |
| Alley | Hẻm nhỏ giữa các công trình. |
| Pedestrian | Phố đi bộ, quảng trường và lối đi ven sông. |

Dùng vòng xoay lớn hoặc nhỏ, ngã ba T và Y, đường cong, đường chéo và đường cụt trong khu dân cư. Với cao tốc, xem xét cầu vượt, hầm chui, nút giao trumpet và diamond. Hai tuyến cắt nhau ở cao độ khác nhau chỉ kết nối khi có nhánh chuyển làn phù hợp.

## Trình tự sinh thành phố

1. Từ seed và kích thước bản đồ, tạo địa hình, sông, biển và hồ.
2. Chọn vị trí trung tâm, ranh giới quận và các điểm đến chính.
3. Đặt hành lang cao tốc, vành đai, cầu và các đại lộ liên quận.
4. Sinh đường nội khu theo hướng bờ sông, địa hình và quy tắc của từng quận.
5. Tách các khối phố theo ranh đường, chừa vỉa hè rồi chia lô có lối tiếp cận.
6. Xoay công trình theo mặt đường. Dùng đất tam giác hoặc lô quá nhỏ cho cây xanh, quảng trường, bãi đỗ xe hoặc công trình nhỏ phù hợp.
7. Gắn điểm ra vào cho dân cư, xe và metro. Kiểm tra khả năng đi lại trước khi chạy mô phỏng.

## Tích hợp với PixelCity

Hiện tại, [world.ts](../src/world.ts) đặt các lô cách nhau 50 đơn vị. [roads.rs](../crates/core/src/roads.rs) dùng bước đường 100 đơn vị và [voxel.rs](../crates/core/src/voxel.rs) dựng đường theo chỉ số lô chẵn. Đổi hình dạng mặt đường riêng lẻ có thể khiến xe, đèn và lối vào nhà lệch khỏi đường.

- **Dữ liệu chung** — Đề xuất lưu nút giao, hình tuyến, bề rộng, cao độ và hướng đi trong cùng một mạng đường cho phần dựng hình và mô phỏng. Lưới tải cảnh vẫn có thể tồn tại độc lập với hình dạng lô đất.
- **Tìm đường** — Rà soát chi phí A*, độ dài làn và sức chứa theo chiều dài thực của tuyến cong. Kiểm tra ưu tiên vòng xoay và đèn tại ngã ba trong [traffic.rs](../crates/core/src/traffic.rs) và [streets.ts](../src/streets.ts).
- **Metro và dân cư** — Đồng bộ vị trí ga, đường đi bộ, tuyến tàu và điểm chuyển tuyến giữa [rail.rs](../crates/core/src/rail.rs), [population.rs](../crates/core/src/population.rs) và [transit.ts](../src/transit.ts).
- **Tương thích** — Giữ Classic Grid cho save cũ. Đề xuất lưu loại và phiên bản generator cùng seed và các chỉnh sửa của người chơi. Không tự chuyển save hiện có sang Organic City.

## Lộ trình và tiêu chí kiểm tra

| Giai đoạn | Công việc | Điều kiện hoàn thành đề xuất |
| --- | --- | --- |
| 01 · Prototype 2D | Vẽ Neon Bay, đổi seed, bật tắt lớp nước, đường, quận và lô đất. | So sánh nhiều seed ở cùng mức zoom. Cùng seed và cấu hình cho cùng bố cục. Nhận ra lõi, ba cầu và cảng khi thu nhỏ. |
| 02 · Địa hình | Sinh sông, bờ biển, đảo, bờ kè và công viên. | Không có lô nhà dưới nước. Bờ sông liền mạch qua ranh vùng tải. |
| 03 · Mạng đường | Dựng tuyến cong, chéo, vành đai, cầu và giao lộ. | Tìm được đường từ mỗi quận tới lõi và cảng. Xe chỉ vượt sông qua cầu và không rẽ tại giao cắt khác mức. |
| 04 · Khối phố và lô đất | Chia lô bất quy tắc và đặt nhà theo mặt đường. | Nhà nằm trong lô, không đè lên đường hoặc nhà bên cạnh. Mỗi lô có người ở đều có lối tiếp cận. |
| 05 · Thành phố 3D | Tích hợp voxel, landmark, ánh sáng và biển hiệu. | Kiểm tra góc isometric ngày và đêm, cận cảnh và toàn cảnh, nhất là mép cầu và các lô chéo. |
| 06 · Mô phỏng | Nối xe, người đi bộ, tín hiệu giao thông và metro. | Theo dõi trọn chuyến đi từ nhà đến nơi làm việc, gồm qua cầu và chuyển tuyến. Kiểm tra hàng xe ở giờ cao điểm. |
| 07 · Hiệu năng và save | Tối ưu LOD, tải cảnh, đo với 100.000 dân và thử lưu lại. | So sánh thời gian khung hình, bộ nhớ và tốc độ mô phỏng với Classic Grid trên cùng máy. Mở lại save cũ và mới, đối chiếu các lô đã sửa. |

### Phạm vi bản thử đầu tiên

Dùng bản đồ 2D độc lập để duyệt bố cục trước khi sửa Rust, renderer 3D hoặc hệ thống dân cư. Đặt cạnh nhau một bản Classic Grid và các biến thể Neon Bay cùng quy mô. Kiểm tra ba câu hỏi sau.

- Khi ẩn tên quận, còn nhận ra trung tâm, phố cũ, khu cảng và bờ nam qua hình dạng đường không?
- Ba cầu có nối các điểm đến khác nhau và tạo đường thay thế khi một tuyến bị tắc không?
- Khi phóng gần, các mảnh đất dọc đường cong có đủ chỗ đặt nhà và lối đi không?

## Cách triển khai bản thử 2D

**Quyết định cần rút ra từ bản thử** — Khi bỏ màu quận và tên địa danh, liệu người xem có phân biệt được từng khu qua đường phố và khoảng trống giữa các khối nhà? So sánh ba phương án cùng phạm vi và cùng vị trí camera.

| Phương án | Giữ cố định | Thay đổi để đánh giá |
| --- | --- | --- |
| A · Classic Grid | Seed, mật độ và giới hạn tầng | Dùng bản đồ hiện có làm mốc so sánh. |
| B · Neon Bay gọn | Sông, ba đầu mối qua sông, lõi và cảng của bản Organic | Hai vành đai rõ, các quận dùng lưới xoay theo trục chính. |
| C · Neon Bay theo địa hình | Dùng cùng nền địa hình và đầu mối của B | Ngắt một phần vành đai ngoài sát sông, uốn phố ven bờ, thêm ngã ba và quảng trường nhỏ. |

Ưu tiên thử B trước để có mốc so sánh. Chọn C nếu hình dáng các quận rõ hơn mà đường đi không vòng quá xa. Đánh giá bằng các cặp hành trình cố định từ Bờ Nam tới Prism, phố cũ tới quảng trường và khu công nghiệp tới cảng. Ghi chiều dài, số lần rẽ và đường thay thế khi đóng từng cầu. Chỉ đo thời gian hành trình thực khi đã có mô phỏng.

### Danh sách việc theo thứ tự

- [ ] **01a** — Dựng màn hình so sánh đồng bộ pan và zoom. Cho nhập lại chính xác seed, tách nút tạo seed ngẫu nhiên khỏi nút dựng lại. Hiển thị seed, phiên bản, kích thước và thông số trên ảnh xuất.
- [ ] **01b** — Vẽ lớp đất, nước, bờ kè và vùng cấm xây. Đánh dấu hai bờ của mỗi cầu trước khi chia khu. Để dành hành lang ga, metro, đường cao tốc và khoảng trống quanh chân cầu.
- [ ] **01c** — Sinh đường chính rồi đường nhánh. Cho bật riêng các lớp tim đường, chiều đi, điểm giao, vùng phủ mặt đường, ranh quận, lô và lối vào. Chế độ xem đen trắng giúp đánh giá bố cục khi ẩn nhãn.
- [ ] **01d** — Thêm thao tác chọn hai điểm để xem đường đi, thử đóng từng cầu, đánh dấu lô bị cô lập và hiển thị lỗi ngay tại vị trí phát sinh.
- [ ] **01e** — Xuất một bộ ảnh cùng tỉ lệ cho A/B/C, dữ liệu bố cục và bảng lỗi theo seed. Dùng seed 1842 làm mốc đầu tiên, thêm hai seed cố định khác và giữ lại mọi seed gây lỗi để kiểm thử lại.
- [ ] **01f** — Duyệt bố cục ở ba mức nhìn toàn thành phố, một quận và một giao lộ. Chọn một phương án để dựng thử lát cắt 3D từ quảng trường qua cầu tới Prism trước khi phủ cả bản đồ.

## Quy tắc tạo hình và xử lý ngoại lệ

| Tình huống | Cách xử lý đề xuất |
| --- | --- |
| Hai lưới phố gặp nhau | Nối bằng đường gom hoặc ngã ba. Nếu hai nút quá gần để chứa một xe chờ và vạch qua đường, gộp nút hoặc bỏ nhánh phụ. |
| Đường ôm sông | Chừa lối đi bộ và cây xanh trước khi chia lô. Chỉ cho mặt đường cắt nước tại đoạn cầu được khai báo. |
| Cầu và đường cao tốc | Gắn cao độ tại đầu, cuối và dọc tuyến. Kiểm tra khoảng thông xe cả trên và dưới cầu. Không tạo nút giao chỉ vì hai đường trùng nhau trên hình chiếu. |
| Lô hình nêm | Thử nhà nhỏ theo cạnh giáp phố dài nhất. Nếu không vừa, dùng khoảng xanh hoặc ghép với lô liền kề cùng khối. Không ép méo mô hình. |
| Nhiều tháp che nhau | Hạ dần chiều cao về phía camera và mép nước. Giữ khoảng nhìn tới hologram và Prism Tower từ đầu cầu. |
| Seed không đặt đủ ba cầu | Thử vị trí khác theo thứ tự xác định, giới hạn số lần thử. Nếu vẫn thất bại, giữ bản hợp lệ trước đó và báo đoạn bờ gây lỗi. Không âm thầm đổi seed. |

**Kiến trúc và góc nhìn.** Dùng [danh sách 100 ý tưởng](KIENTRUC_100.md) và [bảng chọn mẫu](KIENTRUC_100.html) để thử các nhóm 001/012/016 quanh khu tài chính, 022/026/044 ở bờ sông và 051/061/094 trên đường đi bộ từ ga. Đây là mã ý tưởng, không dùng làm ID công trình trong save. Cầu ba ngả 044 là biến thể nghiên cứu sau bản ba cầu cơ bản. Kiểm tra hiện tượng biển hiệu chồng nhau như RUSH và KITSU bằng hình chiếu từ camera thực ở cả ngày, hoàng hôn và đêm.

## Dữ liệu chung cho bản đồ, trình sửa và mô phỏng

| Đối tượng | Dữ liệu tối thiểu đề xuất | Nơi sử dụng |
| --- | --- | --- |
| Bố cục | Loại bản đồ, phiên bản generator, seed, kích thước, tham số, mã kiểm tra bố cục | Dựng lại, lưu và đối chiếu giữa các worker |
| Nút giao | ID, vị trí, cao độ, nhánh vào/ra, hướng rẽ hợp lệ, pha đèn, vạch qua đường | Tìm đường, tín hiệu và người đi bộ |
| Đoạn đường | ID ổn định, hai nút đầu cuối, chuỗi điểm, chiều dài tích lũy, bề rộng, loại công trình, làn và chiều đi | Vẽ mặt đường, đặt xe theo quãng đường, sửa làn, thống kê |
| Khối phố và lô | Đa giác, quận, cạnh mặt tiền, lối vào, góc nhà, vùng chiếm đất, nhóm công trình và trạng thái khóa | Chọn lô, dựng nhà, tìm đường tới cửa và hoàn tác |
| Ga và lối đi | Sân ga, điểm lên xuống, liên kết đi bộ, cầu chuyển tuyến và cao độ | Theo dõi hành trình cư dân và kiểm tra tiếp cận ga |

Tách chuỗi số ngẫu nhiên cho địa hình, đường, lô và trang trí. Thay biển hiệu hoặc mật độ nhà không được làm dịch cầu. Gán ID từ bố cục ổn định trước khi chia vùng tải. Không lấy thứ tự hoàn thành của worker làm ID. Khi đổi bản đồ, bỏ kết quả trả muộn của lượt trước.

### Các phụ thuộc kỹ thuật cần kiểm tra sớm

- [plan.rs](../crates/core/src/plan.rs) hiện đánh số đoạn theo hàng và cột. Giữ cách đọc đó cho Classic. Với Organic, ánh xạ ID đoạn sang các làn có hướng và giữ nguyên ID khi đảo chiều hay đóng đường.
- [roads.rs](../crates/core/src/roads.rs) dùng khoảng cách Manhattan. Khi thêm đường chéo và chi phí theo tốc độ, kiểm tra A* bằng cách đối chiếu với Dijkstra trên cùng mạng có hướng. Nếu chưa có ước lượng bảo đảm không vượt chi phí tối ưu, tạm dùng ước lượng bằng 0.
- [world.ts](../src/world.ts) hiện tính nhóm lô theo ô liền nhau. Kiểm tra toàn bộ vùng chiếm đất, khóa và hoàn tác cả cụm khi người chơi chọn một phần của công trình nhiều lô.
- [tiles.ts](../src/tiles.ts) và [pool.ts](../src/pool.ts) cần thống nhất vùng sở hữu của công trình cắt ranh tải. Dùng cùng tọa độ mép nối cho hai mảnh đường liền kề. Kiểm tra khi kéo camera nhanh và đổi mức chi tiết.
- [engine.ts](../src/engine.ts) và worker mô phỏng phải đọc cùng phiên bản mạng đường. Sao chép dữ liệu cần giữ trước khi bộ nhớ Wasm tăng. Không gửi lại toàn bộ mạng đường mỗi nhịp.

## Hành vi khi chỉnh sửa, lưu và mở lại

| Thao tác | Kết quả mong đợi |
| --- | --- |
| B · Roads | Chọn đúng đoạn cong bằng khoảng cách đến đường tâm và cao độ. Giữ hai chiều, hai làn cùng chiều, một làn mở, đóng, mở lại và đặt lại. Giai đoạn đầu chỉ sửa đường mặt đất được hỗ trợ như Classic. |
| T · Traffic | Hiển thị từng làn đúng phía kể cả sau khi đảo chiều. Giữ ngưỡng màu và ký hiệu đóng làn hiện có. Khi đóng công cụ, ngừng truyền dữ liệu lớp này. |
| Đóng một đoạn | Kiểm tra cả chiều đi và về trước khi áp dụng. Nếu bị cô lập, tô vùng bị ảnh hưởng và giữ nguyên cấu hình đang chạy. Thử đóng cầu ở bản phân tích riêng khi cầu chưa cho sửa trong game. |
| Chỉnh mật độ, đổi nhà hoặc khóa | Giữ hình tuyến, lô khóa và toàn bộ cụm công trình. Khi đổi seed làm mất vị trí lô khóa, báo xung đột và cho giữ bản hiện tại. |
| Undo và Reset | Undo khôi phục đồng bộ đường, lô và lựa chọn tương ứng. Reset đường chỉ đưa các làn về mặc định của bố cục. Không xóa chỉnh sửa nhà. |
| Nạp JSON | Save v1 mở ở Classic đúng kích thước, thiếu cấu hình đường thì dùng hai chiều. Organic kiểm tra phiên bản, mã bố cục và các ID trước khi áp dụng. Nếu không khớp, giữ thành phố đang mở và báo nguyên nhân. |
| Xuất PNG | Chờ tải xong hình học, cho xuất bản sạch và bản kèm lớp phân tích. Kiểm tra cả khi chuyển seed trong lúc đang tải. |

Giữ quy ước hiện tại về lưu thành phố và camera. Việc lưu tiếp từng chuyến đi, hàng đợi và số dư cư dân là hạng mục riêng ngoài phạm vi bản đầu. Khi thay đổi làm khởi động lại mô phỏng, giao diện cần báo rõ tác động.

## Kiểm thử và quyết định chuyển giai đoạn

| Mốc | Bằng chứng cần lưu | Điều kiện dừng để sửa |
| --- | --- | --- |
| Duyệt 2D | Ảnh A/B/C, seed và thông số, danh sách nút lỗi, kết quả thử ba cầu | Đường xuyên nước, lô xây dựng chồng nhau, hướng đi bị đứt hoặc cùng cấu hình sinh hai bố cục khác nhau. |
| Duyệt 3D | Ảnh cùng camera ở ba thời điểm, hành trình qua cầu và đoạn sát ranh tải | Nhà tràn lòng đường, mặt cầu hở, xe lơ lửng, biển hiệu che mất chữ hoặc chọn nhầm lô. |
| Duyệt mô phỏng | Chuyến đi bộ qua đường, chuyến xe vòng tránh và chuyến metro có chuyển tuyến. Theo dõi bằng R và số liệu P. | Xe vào làn đóng, người đi xuyên nước, chuyến đổi tuyến không kết thúc hoặc A* trả chi phí sai. |
| Duyệt tương thích | Save v1 cũ, save có đường một chiều, cụm nhà khóa, save Organic và tệp cố tình sai ID | Mất chỉnh sửa, tự chuyển loại bản đồ hoặc nạp lỗi làm thay đổi thành phố đang mở. |
| Duyệt hiệu năng | Cùng máy, trình duyệt, camera và dân số. Ghi thời gian sinh, khung hình trung vị và p95, bộ nhớ đỉnh, thời gian mỗi nhịp và số chuyến hoàn tất. | Mô phỏng không giữ được nhịp mục tiêu 10 Hz hoặc bộ nhớ tăng liên tục sau nhiều lần đổi seed. Đặt ngân sách đồ họa sau khi đo Classic. |

**Ma trận chạy đề xuất.** Giữ Classic 12 × 12 để kiểm tra hành vi cũ. Dùng Organic 32 × 32 cho bản thử, 64 × 64 để kiểm tra tải cảnh, 128 × 128 với 100.000 cư dân cho kiểm thử tải. Chạy riêng trường hợp không có cư dân để phân biệt chi phí vẽ với chi phí mô phỏng.

**Công cụ sẵn có.** Tham khảo [README](../README.md) và [kế hoạch game](../PIXEL_CITY_PLAN.md). Dùng npm run unit, npm run lint, npm run build và npm test để kiểm tra hồi quy. Mở rộng npm run bench, npm run bench:100k và npm run bench:day để chọn đúng generator, ghi loại bản đồ vào báo cáo và so sánh cùng điều kiện. Kết quả Classic không thay cho kết quả Organic.

**Phát hành thử.** Giữ Classic là mặc định trong thời gian thử nghiệm. Cho chọn Organic riêng, lưu tệp riêng và giữ đường mở lại Classic nếu phải tắt tính năng. Chỉ cân nhắc đổi mặc định sau khi có kết quả kiểm thử trên và duyệt hình ảnh.

## Các preset có thể phát triển sau Neon Bay

| Preset | Đặc điểm |
| --- | --- |
| Neon Bay | Thành phố ven vịnh, sông lớn và cảng. |
| Ring Capital | Thủ đô hướng tâm với nhiều vành đai. |
| River Delta | Đồng bằng chia cắt bởi nhiều nhánh sông và đảo. |
| Mountain City | Thành phố sườn núi, cầu cao và đường hầm. |
| Metro Archipelago | Cụm đảo đô thị nối bằng metro và cầu. |
| Classic Grid | Giữ bố cục lưới hiện tại và hỗ trợ các save cũ. |

