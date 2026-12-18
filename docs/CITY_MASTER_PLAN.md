# PixelCity · Quy hoạch tổng thể Neon Bay

[Từ Neon Bay đến các vì sao · Kế hoạch 4X](PLANETARY_4X.md) · [So sánh 3 loài trên 3 môi trường](PLANETARY_4X.html)

**Bản đề xuất để duyệt** · [Bảng lọc 100 hạng mục](CITY_MASTER_PLAN.html) · [Bố cục Neon Bay](NEON_BAY_PLAN.md) · [100 kiến trúc](KIENTRUC_100.md) · [Trình sửa đường](ROAD_EDITOR_V2.md)

Mục tiêu là để người chơi có thể chọn bất cứ căn nhà, con tàu hay cửa hàng nào và hiểu nó phục vụ ai, lấy nguồn lực ở đâu và chuyện gì xảy ra khi một tuyến bị gián đoạn. Các mã ĐT dùng cho hệ thống đô thị. Mã KT tham chiếu bản 100 kiến trúc. Một tòa nhà có thể phục vụ nhiều hệ thống.

![Bố cục đề xuất của Neon Bay](assets/neon-bay-plan.png)

## 1. Điểm xuất phát

| Phần | Đã có nền trong game | Phần kế tiếp |
|---|---|---|
| Thành phố | Sinh lô theo seed, sông nhánh, quảng trường, cao ốc, một số cụm 2–4 ô | Quận có chức năng, cửa vào, địa chỉ, phân lớp cao độ, lô theo địa hình |
| Giao thông | Xe, đèn, nhường người, đường cao tầng, ba tuyến metro và đổi tàu | Vỉa hè nối cửa, xe buýt, đi tới điểm dịch vụ, lịch đêm và hàng hóa |
| Dân cư | Nơi ở, việc làm, đi làm, thu nhập | Hộ gia đình, nhu cầu ngoài công việc, cơ hội học tập, ngân sách |
| Biên tập | Sửa hướng hoặc đóng đoạn đường sẵn có, xem tải làn, lưu dự án | Vẽ tuyến mới, sửa mạng khi thành phố đang chạy, lưu tiếp một ngày dang dở |
| Mỹ thuật | Voxel, biển hologram, cảnh ngày, hoàng hôn và đêm | Lịch hoạt động, thời tiết, âm thanh, dấu hiệu từng quận |

Các bảng sau mô tả đích cần đạt, bao gồm nâng cấp phần đã có. Những nội dung này chưa phải báo cáo triển khai. Quy mô đề xuất đầu tiên là 32×32 theo Neon Bay. Bản 12×12 có thể gom nhiều dịch vụ vào một khối và dùng kết nối ngoài bản đồ.

## 2. Bảy quận, bảy nhịp sống

| Khu vực | Cảnh chính và khoảng trống cần giữ | Hoạt động tạo dòng người hoặc hàng | Mẫu KT |
|---|---|---|---|
| Central Core | Quảng trường giữa hai vành đai, trục nhìn xuyên cổng | Ban ngày làm thủ tục, tối xem trình diễn, sau sự kiện tăng chuyến | 001, 015, 061, 094 |
| Old Town | Hẻm đổi hướng, mái hiên, nhà sân trong, chừa phố đi bộ | Sáng họp chợ, trưa giao hàng, tối bán đồ ăn | 024, 051, 055, 056 |
| Prism District | Tháp kính sát ga, phố trên cao và sảnh đón rộng | Giờ đi làm, bữa trưa, khách sạn, ca trực đêm | 007, 009, 016, 041 |
| South Bank | Nhà ở xen sân chơi, tuyến đến trường tránh xe tải | Đưa đón trẻ, khám bệnh, mua thực phẩm, thể thao | 052, 057, 063, 064 |
| Harbor | Kho, bến phà, cần cẩu, vùng quay tàu | Đổi ca, bốc dỡ, nối tàu hàng với đường vành đai | 034, 048, 078, 082 |
| Riverfront | Bờ kè đi bộ liên tục, khoảng nhìn mặt nước, đảo nổi | Đi phà, tản bộ, du lịch, chuyển thành vùng chứa nước khi mưa | 022, 031, 044, 083 |
| Industrial Zone | Xưởng, bể chứa, hành lang điện và dải cây cách âm | Ca đêm, cấp điện, tái chế, xuất hàng thẳng tới cảng | 017, 073, 075, 079 |

Khi mở rộng, đặt sân bay và vùng khai thác ngoài lõi. Gắn trường, phòng khám, công viên và điểm thu gom vào khu dân cư theo thời gian đi thực tế. Không buộc người ở mọi quận phải đi qua trung tâm để mua đồ thiết yếu.

## 3. Một ngày để duyệt trải nghiệm

| Giờ gợi ý | Việc nhìn thấy | Người chơi có thể làm gì |
|---|---|---|
| 05–07 | Cảng dỡ hàng, xe rác thu gom, chợ mở cửa | Theo kiện hàng đi qua kho tới quầy và xem khung giờ giao |
| 07–09 | Hộ gia đình đưa trẻ tới trường, đổi tàu đi làm | So thời gian đi bộ và chờ tàu, mở thêm lối vào ga |
| 11–14 | Nhân viên xuống phố ăn, khách mua thuốc | Xem quán thiếu hàng vì kho cạn hay vì xe bị kẹt |
| 16–19 | Trường tan, nhà máy đổi ca, trời mưa | Ưu tiên xe buýt, điều đội bơm, mở tuyến dự phòng |
| 19–23 | Sân khấu nổi sáng đèn, người xem ra ga cùng lúc | Thêm chuyến, mở lối thoát và giữ đường cho xe cứu thương |
| 23–05 | Ca đêm, bệnh viện và đội sửa đường vẫn hoạt động | Chọn thời điểm bảo trì, giữ tuyến về nhà cho người tan ca |

## 4. Thứ tự triển khai đề xuất

| Đợt | Phạm vi | Điều kiện chuyển tiếp |
|---|---|---|
| A · Nền thành phố | Theo [Neon Bay](NEON_BAY_PLAN.md) dựng sơ đồ 2D, địa chỉ, cửa và mạng đi bộ. Dùng ID ổn định, lưu phiên bản, kiểm tra không gian | Tìm được đường giữa hai bờ. Khóa, sửa, hoàn tác và tải dự án cũ không mất lô |
| B · Một khu phố sống | South Bank nối Prism bằng ga, xe buýt và đi bộ. Hộ dân đi học, đi làm, ghé chợ rồi về | Theo được một hộ qua cả ngày, giữ chỗ và tiền đúng khi lỡ tàu |
| C · Dòng hàng và tiền | Harbor → Industrial Zone → Old Town, kho, quán ăn, tiền công và thu chi | Theo được một đơn hàng từ nguồn tới người mua, đối chiếu tiền và hàng |
| D · Hạ tầng và dịch vụ | Điện, nước, rác, cứu hỏa, trường, viện, bảo trì | Cắt một nhánh chỉ ảnh hưởng vùng phụ thuộc, sửa xong phục hồi được |
| E · Cảnh quan và bản sắc | Hình dáng bảy quận, sông, thời tiết, không gian công cộng, sự kiện | Nhìn xa phân biệt được quận, đến gần thấy hành vi thay đổi theo giờ |
| F · Đô thị nhiều tầng | Mở tầng ngầm, công trình lớn, vùng trời, sân bay, phà và tàu liên vùng | Chuyển tầng không xuyên vật cản, giữ nguyên dòng chảy và tuyến cứu hộ |
| G · Mở rộng | Nối toàn bộ hệ thống, kịch bản khó, công cụ quản lý, tối ưu bản đồ lớn | Đo riêng một ngày mô phỏng và lúc lia camera ở 128×128 với 100.000 dân |

**Phạm vi thử đầu tiên sau khi duyệt** gồm hai cụm nhà, một trường, một chợ, một văn phòng, một ga mỗi bờ, một cầu có vỉa hè và một tuyến gom. Dùng nguồn điện, nước và hàng nhập ngoài bản đồ có công suất hiển thị được. Thay từng nguồn bằng mạng nội đô ở đợt C và D. Tạo hình công trình có thể đi cùng đợt tính năng tương ứng.

## 5. Quy tắc chung và kịch bản đối chiếu

- Mỗi lô, tòa, cửa, điểm dừng, hộ và doanh nghiệp có ID riêng. Đường đi gồm từng chặng, phương tiện, thời điểm và chỗ đã giữ. Khi mạng đổi, tính lại chặng bị ảnh hưởng.
- Tách lượng cung, sức chứa, hàng chờ và nhu cầu chưa được đáp ứng. Một công trình đang xây, đóng cửa hoặc mất kết nối phải nêu rõ nguyên nhân. Tránh cộng trùng người trong nhà, trên tàu và ở ga.
- Chế độ sáng tạo cho phép bố trí và xem cảnh. Chế độ quản lý bổ sung chi phí và hậu quả. Lưu riêng cấu hình thành phố và ảnh chụp trạng thái mô phỏng. Giữ khả năng nạp dự án cũ.
- Khi thu xa, giảm chi tiết hiển thị và gộp các phép tính ít thay đổi. Camera không quyết định ai được trả lương, hàng nào đến kho hoặc xe nào tới đích. Mốc tham khảo là 10 bước mô phỏng mỗi giây theo game hiện tại.
- Mỗi đợt ghi lại cùng seed, dân số và thời điểm. Theo dõi thời gian đi lại trung vị và p95, lượt bỏ chuyến, tỷ lệ tiếp cận dịch vụ, thời gian phản ứng, số hộ thiếu tiện ích, tồn kho, ngân sách và thời gian dựng khung hình.

| Tình huống | Chuỗi tác động mong đợi | Dấu hiệu phục hồi |
|---|---|---|
| Mưa ngập đường cảng | Đường đóng → xe chuyển tuyến → kho giao muộn → cửa hàng thiếu hàng | Bơm rút nước, xe hoàn tất đơn tồn, hàng không bị nhân đôi |
| Mất điện đêm hội | Biển quảng cáo tắt trước → bệnh viện dùng pin → thang máy ngừng ở khu thiếu nguồn | Điện về theo từng nhánh, khách có tuyến tiếp cận phù hợp |
| Hỏng cầu giờ cao điểm | Người đổi sang phà hoặc tàu → ga tăng tải → ca làm bị trễ | Mở cầu, hàng chờ giảm, cư dân giữ ID và số dư |
| Cháy kho | Phong tỏa đoạn gần kho → xe cứu hỏa tới cửa phù hợp → hàng chuyển kho | Mở đường sau sửa, đối chiếu hàng mất và hàng chuyển |
| Đặt tháp dưới đường bay | Xem trước cảnh báo vùng giao cắt và tuyến bị ảnh hưởng | Dời tháp hoặc đổi hành lang trước khi xây |

## 6. Danh mục 100 hạng mục

### 01 Địa hình và đất đai

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 001 | Địa hình | Đồi, thung lũng, vách đá, nền bồi | Độ dốc quyết định tuyến đường và chi phí san nền | Đổi seed vẫn có lối ra cho từng quận |
| 002 | Lưu vực | Sông nhánh, hồ, kênh, cửa biển | Nước đi từ vùng cao ra vịnh, cầu giữ dòng chảy | Sửa bờ không tạo đoạn sông cụt ngoài ý muốn |
| 003 | Phân khu | Đất ở, thương mại, công nghiệp, hỗn hợp | Nhu cầu và hạ tầng giới hạn mật độ | Giải thích được vì sao lô trống |
| 004 | Quyền sử dụng không gian | Tầng ngầm, mặt đất, cầu, tầng bay | Giữ khoảng trống ba chiều cho từng công trình | Xem trước cho biết chính xác vị trí giao cắt |
| 005 | Ô phố và địa chỉ | Lô góc, hẻm, số nhà, cửa chính và cửa hàng hóa | Cửa nối đúng mạng đi bộ hoặc giao nhận | Chọn địa chỉ thấy tuyến đến tận cửa |

### 02 Nhà ở và con người

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 006 | Hộ gia đình | Phòng trọ, chung cư, nhà phố, nhà xã hội | Hộ chọn nhà theo giá, chỗ trống và giờ đi làm | Không vượt số giường |
| 007 | Nhịp sinh hoạt | Ca sáng, ca đêm, ngày nghỉ, giờ tan học | Lịch tạo chuyến đi có mục đích | Theo một người qua trọn ngày |
| 008 | Độ tuổi và khả năng đi lại | Trẻ em, người lớn tuổi, người dùng xe lăn | Ưu tiên tuyến phù hợp thang máy và dốc | Khi thang hỏng có tuyến thay thế hoặc báo thiếu |
| 009 | Thuê và chuyển nhà | Bảng cho thuê, nhà trống, xe chuyển đồ | Thu nhập và tiền thuê ảnh hưởng quyết định ở lại | Chuyển nhà giữ ID và số dư |
| 010 | Đời sống cộng đồng | Nhà sinh hoạt, sân chơi, vườn chung | Giờ rảnh và sức chứa quyết định lượt ghé | Cuối tuần sân chơi đông hơn giờ đi làm |

### 03 Việc làm và thương mại

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 011 | Thị trường lao động | Văn phòng, xưởng, ca trực | Doanh nghiệp tuyển theo chỗ và kỹ năng | Một vị trí có một người trong mỗi ca |
| 012 | Cửa hàng thiết yếu | Tạp hóa, hiệu thuốc, siêu thị, chợ tươi | Hộ mua theo giá, thời gian đi và tồn kho | Hết hàng làm người mua đổi điểm đến |
| 013 | Ăn uống | Quán cà phê, xe đồ ăn, phố hàng rong | Nhu cầu tăng theo giờ nghỉ và khách qua phố | Bữa trưa tạo hàng chờ có giới hạn |
| 014 | Dịch vụ cá nhân | Giặt ủi, sửa xe, cắt tóc, phòng tập | Khách đặt lịch hoặc xếp hàng | Hết giờ mở cửa ngừng nhận khách |
| 015 | Kinh tế đêm | Chợ đêm, câu lạc bộ, nhà hàng khuya | Ca đêm kéo theo nhu cầu tàu muộn và an ninh | Đóng chợ làm giảm khách về khuya |

### 04 Sản xuất và chuỗi cung ứng

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 016 | Nguồn nguyên liệu | Mỏ, bãi vật liệu, nhập hàng qua cảng | Giá và lượng nhập chi phối nguồn cung | Không có hàng khi kho nguồn rỗng |
| 017 | Chế biến | Xưởng robot, thực phẩm, linh kiện | Cần lao động, điện và vật tư theo lô | Thiếu một đầu vào giảm sản lượng |
| 018 | Kho vận | Kho lạnh, bãi container, trung tâm phân phối | Gom đơn và phân chuyến theo tải trọng | Kiểm kê khớp nhập, xuất và hao hụt |
| 019 | Chặng cuối | Xe tải nhỏ, xe đạp hàng, tủ nhận bưu kiện | Dừng đúng cửa giao hàng và khung giờ | Không giao xuyên tường hoặc nhận trùng |
| 020 | Xây dựng | Cẩu tháp, giàn giáo, công trường, phá dỡ | Vật liệu và nhân công quyết định tiến độ | Công trình chưa hoàn thành chưa đón cư dân |

### 05 Đường phố và giao thông cá nhân

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 021 | Phân cấp đường | Vành đai, đại lộ, phố gom, ngõ | Xe xuyên thành phố ưu tiên trục chính | Xe hàng có thể tránh quảng trường |
| 022 | Nút giao | Làn rẽ, vòng xoay, đèn mũi tên, làn khẩn cấp | Giữ chỗ ở lối ra trước khi vào nút | Hàng chờ không khóa ngang giao lộ |
| 023 | Đi bộ | Vỉa hè rộng, vạch qua đường, cầu bộ hành | Tìm đường liên tục từ cửa đến cửa | Qua đường đúng pha, tránh thân công trình |
| 024 | Xe hai bánh | Làn xe đạp, xe máy, điểm thuê, giá gửi | Đổi phương tiện ở đầu và cuối hành trình | Xe thuê quay về điểm có chỗ |
| 025 | Bãi đỗ | Hầm xe, nhà xe tầng, lề đón trả, trạm sạc | Tính thời gian tìm chỗ và đi bộ sau đỗ | Bãi đầy chuyển hướng xe đến |

### 06 Giao thông công cộng

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 026 | Xe buýt | Trạm mái che, tuyến gom, xe đêm, làn riêng | Lịch xe khớp giờ tàu và ca làm | Khách lỡ xe chờ chuyến tiếp |
| 027 | Metro | Tuyến xuyên tâm, vành đai, ga chuyển tầng | Cân thời gian đi bộ, chờ, đổi tàu và đông đúc | Đổi tuyến giữ đúng hành khách và đích |
| 028 | Đường sắt vùng | Ga liên tỉnh, đường tàu hàng, bãi bảo dưỡng | Tách lịch hàng và khách tại đoạn chung | Tàu không chiếm cùng đoạn ray |
| 029 | Taxi và xe chung | Bến taxi, xe theo yêu cầu, điểm ghép chuyến | Điều xe gần nhất có đủ chỗ | Tiền cước chỉ ghi một lần |
| 030 | Vé và thông tin | Thẻ liên thông, bảng giờ, biển chỉ tuyến | Thông báo chuyến cuối, chậm tàu và tuyến thay | Hành khách biết ga cần đổi trước khi lên |

### 07 Cảng, sân bay và tầng trời

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 031 | Bến phà | Cầu dẫn, bến đôi, phà khách và xe | Tuyến phà nối mạng phố hai bờ | Đóng bến làm đổi đường đi |
| 032 | Cảng biển | Luồng tàu, hải đăng, ụ sửa, cẩu bờ | Cấp cầu bến theo mớn nước và lịch hàng | Tàu chờ ngoài luồng khi hết chỗ |
| 033 | Sân bay | Nhà ga, đường băng, sân đỗ, tháp điều hành | Tổ chức lượt cất hạ cánh và nối xe buýt | Hành khách tới nhà ga trước chuyến |
| 034 | Tàu bay đô thị | Sân đáp mái, trạm sạc, hành lang bay | Chọn độ cao tránh tháp, vòm và khối nổi | Tàu đổi hướng khi thêm cao ốc |
| 035 | Drone giao hàng | Trạm mái, tủ nhận, vùng hạn chế bay | Có đơn, tải, pin và điểm về | Hết pin dự phòng phải hạ ở trạm gần |

### 08 Điện, nhiệt và liên lạc

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 036 | Phát điện | Mặt trời, turbine, địa nhiệt, nhà máy dự phòng | Công suất thay đổi theo giờ và thời tiết | Đêm phải dùng nguồn thay thế |
| 037 | Lưới điện | Trạm biến áp, cáp ngầm, ngắt mạch | Tải từng đoạn giới hạn lượng điện tới quận | Cô lập được đoạn hỏng |
| 038 | Lưu trữ | Pin khu phố, máy phát bệnh viện | Ưu tiên tải thiết yếu khi thiếu điện | Pin cạn đúng theo lượng tiêu thụ |
| 039 | Nhiệt và làm mát | Trạm lạnh, đường ống, thu nhiệt thải | Nắng nóng đẩy nhu cầu lên cao | Mảng cây giảm tải khu lân cận |
| 040 | Viễn thông | Cáp quang, trạm sóng, trung tâm dữ liệu | Kết nối ảnh hưởng bảng điện tử và dịch vụ số | Khu mất mạng vẫn có biển chỉ dẫn tĩnh |

### 09 Nước, vệ sinh và chất thải

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 041 | Nước sạch | Trạm hút, lọc, bể mái, tháp áp lực | Lưu lượng và độ cao giới hạn cấp nước | Tầng cao cần bơm tăng áp |
| 042 | Nước thải | Cống riêng, trạm bơm, nhà máy xử lý | Nước dùng sinh nước thải theo tỷ lệ cấu hình | Quá tải hiện ở đúng cửa xả |
| 043 | Nước mưa | Miệng thu, hồ điều hòa, cống tràn, đê | Mưa dồn xuống vùng thấp theo lưu vực | Nước rút khi trạm bơm hoạt động |
| 044 | Rác sinh hoạt | Thùng rác, xe gom, trạm ép, phân loại | Lịch gom và tải xe quyết định rác tồn | Xe đầy phải về trạm |
| 045 | Chất thải đặc biệt | Rác y tế, pin cũ, hóa chất, khu tái chế | Tách tuyến và nơi tiếp nhận theo loại | Vật tư tái chế quay về xưởng đúng lượng |

### 10 Y tế và chăm sóc

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 046 | Y tế cơ sở | Phòng khám, nha khoa, nhà thuốc | Phân ca và lượt khám theo khu dân cư | Có báo thời gian chờ |
| 047 | Bệnh viện | Khoa cấp cứu, phòng mổ, giường bệnh | Điều phối theo chuyên khoa và giường trống | Hết giường chuyển sang viện khác |
| 048 | Cứu thương | Trạm trực, xe cứu thương, bãi đáp | Điều phương tiện theo thời gian đến | Theo dõi được từ cuộc gọi tới bàn giao |
| 049 | Chăm sóc dài hạn | Viện dưỡng lão, phục hồi, chăm sóc tại nhà | Nhân viên đi từng điểm theo lịch | Khu xa vẫn đo được tỷ lệ phục vụ |
| 050 | An sinh | Bếp cộng đồng, nơi tạm trú, tư vấn | Hỗ trợ hộ thiếu nhà và thu nhập | Số người được hỗ trợ khớp sức chứa |

### 11 Giáo dục và tri thức

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 051 | Mầm non | Nhà trẻ, sân chơi rào thấp, điểm đón | Bố mẹ ghé trường trên tuyến đi làm | Không xếp trẻ vượt số chỗ |
| 052 | Phổ thông | Trường học, sân tập, xe đưa đón | Giờ tan trường tạo dòng người qua đường | Đo được đường đi học an toàn |
| 053 | Đại học | Ký túc, giảng đường, phòng thí nghiệm | Học kỳ tạo nhu cầu ở và đi lại | Kỳ nghỉ giảm tải ga sinh viên |
| 054 | Dạy nghề | Xưởng thực hành, trung tâm chuyển nghề | Chương trình học gắn nhu cầu tuyển dụng | Tốt nghiệp thay đổi nhóm việc có thể nhận |
| 055 | Tri thức công cộng | Thư viện, phòng máy, không gian sáng tạo | Dùng chung theo thẻ và khung giờ | Khu ít dịch vụ thấy rõ khoảng thiếu |

### 12 Chính quyền và tài chính

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 056 | Tòa thị chính | Hội đồng, quầy dịch vụ, bảng quy hoạch | Điều chỉnh chính sách theo quận | Hiện nhóm chịu tác động trước khi áp dụng |
| 057 | Ngân sách | Thuế, phí, trợ giá, chi xây dựng và bảo trì | Sổ thu chi từng kỳ nối với ngân quỹ | Đối chiếu được số dư đầu và cuối kỳ |
| 058 | Tài chính hộ | Ngân hàng, ATM, quỹ tín dụng | Ghi lương, tiền thuê, vé và mua sắm | Theo dõi được từng giao dịch |
| 059 | Đăng ký đất đai | Giấy phép, bảo tồn, quyền mở rộng | Khóa công trình và xem diện tích bị ảnh hưởng | Quy hoạch lại giữ đúng vùng bảo tồn |
| 060 | Tiếng nói cư dân | Điểm tiếp dân, khảo sát, bản tin quận | Phản ánh phát sinh từ sự cố thực tế | Khắc phục đúng nguyên nhân làm giảm phản ánh |

### 13 An toàn và ứng phó

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 061 | Cứu hỏa | Trạm, vòi nước, xe thang, sân tiếp cận | Thời gian tới và áp lực nước ảnh hưởng dập lửa | Nhà cao cần lối tiếp cận phù hợp |
| 062 | An ninh | Đồn khu vực, chốt sự kiện, tuần tra | Điều lực lượng theo mật độ và sự cố | Theo dõi thời gian phản hồi từng khu |
| 063 | Cứu hộ đường thủy | Xuồng, trạm bờ, phao và đèn dẫn | Điều xuồng theo luồng còn mở | Tiếp cận được cả hai nhánh sông |
| 064 | Sơ tán | Loa, biển thoát, nơi trú, tuyến dự phòng | Chia người theo sức chứa khi có thiên tai | Không dồn người vào điểm đã đầy |
| 065 | Bảo trì khẩn cấp | Cứu kéo, sửa cáp, dọn đường, đội vá ống | Khoanh vùng, điều đội và mở lại sau sửa | Khôi phục kết nối không nhân đôi chuyến |

### 14 Văn hóa, tín ngưỡng và ký ức

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 066 | Di sản | Nhà cổ, xưởng cũ, bảo tàng, bia ký | Hình thành các lớp lịch sử theo tuổi khu | Tái thiết vẫn giữ điểm mốc đã chọn |
| 067 | Tín ngưỡng | Đền, nhà nguyện, sân lễ, lối hành hương | Sinh hoạt định kỳ theo lịch địa phương | Khách tập trung và rời đi theo giờ |
| 068 | Nghệ thuật | Nhà hát, phòng tranh, rạp chiếu, sân khấu nổi | Suất diễn có vé, lối vào và thời gian kết thúc | Tạo đợt khách ra ga sau buổi diễn |
| 069 | Truyền thông | Đài phát thanh, tòa soạn, màn hình công cộng | Hiện tin địa phương và cảnh báo theo vùng | Thông tin khẩn được ưu tiên hơn quảng cáo |
| 070 | Tưởng niệm | Nghĩa trang, đài tưởng niệm, vườn tro cốt | Giữ không gian yên tĩnh và tuyến thăm viếng | Quảng cáo lớn tránh mặt chính khu tưởng niệm |

### 15 Công viên, thể thao và du lịch

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 071 | Mạng cây xanh | Công viên túi, vườn mái, dải xanh, rừng ngập | Nối tuyến đi bộ có bóng mát | Đo khoảng đi bộ thực tới mảng xanh |
| 072 | Thể thao thường ngày | Sân bóng, hồ bơi, đường chạy, sân trượt | Khung giờ rảnh và sức chứa quyết định khách | Có lượt dùng sáng sớm và chiều tối |
| 073 | Sự kiện lớn | Sân vận động, hội chợ, khu hòa nhạc | Mở cổng theo đợt, thêm tàu và chặn xe tạm | Đám đông giải tán có trật tự |
| 074 | Lưu trú | Khách sạn, hostel, căn hộ ngắn hạn | Du khách đặt phòng theo giá và thời gian ở | Khách trả phòng và rời thành phố |
| 075 | Điểm ngắm cảnh | Đài quan sát, phố đi bộ, bến ngắm tàu | Tạo tuyến tham quan qua nhiều quận | Khách không lặp vô hạn cùng một điểm |

### 16 Chi tiết đường phố

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 076 | Mặt tiền | Cửa cuốn, mái hiên, biển số, menu, quầy | Cửa và đèn theo giờ kinh doanh | Nhận ra quán đóng hay mở khi phóng gần |
| 077 | Tiện ích công cộng | Ghế, mái che, toilet, vòi uống, tủ đồ | NPC nghỉ, tránh mưa và xếp hàng | Không chặn luồng đi bộ |
| 078 | Chỉ dẫn | Tên đường, bản đồ, bảng ga, dải dẫn nổi | Lấy dữ liệu từ địa chỉ và mạng đường | Đổi tuyến cập nhật đúng mũi tên |
| 079 | Hạ tầng nhỏ | Nắp cống, bó vỉa, cọc, tủ điện, lan can | Đặt theo mép đường và vùng bảo trì | Không che vạch qua đường |
| 080 | Dấu vết sinh hoạt | Chim, thú nuôi, xe đẩy, dây phơi, hơi bếp | Xuất hiện theo loại phố, giờ và thời tiết | Khu ở khác khu cảng ngay ở mặt đất |

### 17 Kiến trúc và tầng không gian

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 081 | Chân đế công trình | Sảnh, cửa phụ, sân nhận hàng, mái đón | Chia lối cư dân và dịch vụ trong cùng tòa | Xe giao hàng không chắn sảnh chính |
| 082 | Siêu công trình | Khối nhiều ô, phố xuyên chân, sân trong | Chung mã cụm, chia chức năng theo tầng | Chọn, khóa, thay và hoàn tác trọn cụm |
| 083 | Tầng ngầm | Hầm đi bộ, bãi xe, ga, hành lang kỹ thuật | Phân lớp cao độ và vị trí thang | Cắt lớp thấy lối thoát và hạ tầng giao nhau |
| 084 | Cầu trên không | Cầu kính, hành lang nối mái, thang máy | Rút ngắn đường đi khi cửa nối được mở | Đóng cầu dẫn khách xuống mặt phố |
| 085 | Công trình lơ lửng | Đảo bay, vườn treo, bến tàu, trạm neo | Giữ vùng bay, nguồn nâng, bóng và lối tiếp cận | Không xuyên tháp hoặc đường bay |

### 18 Môi trường và thời gian

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 086 | Đồng hồ đô thị | Ngày, đêm, tuần, kỳ nghỉ, lịch lễ | Các hệ thống dùng chung giờ mô phỏng | Tạm dừng giữ nguyên hoạt động theo giờ |
| 087 | Thời tiết | Mưa, sương, bão bụi, gió ven vịnh | Thay tầm nhìn, nhu cầu đi lại và sản lượng | Mưa dẫn người vào mái che |
| 088 | Chất lượng sống | Bụi, tiếng ồn, nhiệt, ánh sáng, chất lượng nước | Nguồn phát và khoảng cách tạo vùng ảnh hưởng | Đổi tuyến tải giảm ồn đúng khu phố |
| 089 | Sinh thái | Cá, chim di trú, cây ven kè, bãi bồi | Sức khỏe sinh cảnh theo độ sạch và mùa | Khôi phục bờ làm tăng sinh vật sau thời gian trễ |
| 090 | Lão hóa đô thị | Mòn mặt đường, rỉ sét, cây lớn, nhà bỏ trống | Tuổi và kinh phí ảnh hưởng tình trạng | Bảo trì cải thiện đúng tài sản |

### 19 Bản sắc cyberpunk

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 091 | Quảng cáo hologram | Biển ngang, dọc, góc phố, phủ tòa nhà | Chọn mặt nhìn thấy, giới hạn trùng nhãn | Không chiếu xuyên cửa sổ hoặc che tín hiệu |
| 092 | Ánh sáng khu phố | Đèn phố, đèn cầu, hắt sáng, phản xạ mưa | Màu riêng từng quận, giảm khi thiếu điện | Vẫn đọc rõ giao lộ trong cảnh đêm |
| 093 | Robot dịch vụ | Robot vệ sinh, giao hàng, sửa đường | Nhận nhiệm vụ, di chuyển, sạc và quay về | Không lặp lại đơn đã hoàn thành |
| 094 | Không gian số | Sân khấu ảo, bản đồ nổi, hướng dẫn ở ga | Nội dung gắn sự kiện và lịch vận tải thật | Chuyến hủy biến mất khỏi bảng |
| 095 | Âm thanh đô thị | Loa ga, còi tàu, quán nhạc, mưa trên mái | Âm lượng theo vị trí camera, cao độ và giờ | Tắt riêng từng nhóm âm thanh |

### 20 Công cụ để chơi và quản lý

| ĐT | Hạng mục | Chi tiết cần có | Cách vận hành | Điều kiện quan sát được |
|---|---|---|---|---|
| 096 | Sinh bản đồ | Seed, mật độ, loại quận, vùng khóa | Cân đối nhà, việc, dịch vụ và tuyến kết nối | Cùng cấu hình sinh lại cùng kết quả |
| 097 | Biên tập | Vẽ đường, chỉnh bờ, đặt cụm, hoàn tác | Xem chi phí, va chạm và kết nối trước khi xây | Sửa đường giữ hành trình hợp lệ |
| 098 | Theo dõi | Thẻ cư dân, hộ, doanh nghiệp, tàu, kiện hàng | Truy ngược nguyên nhân chậm, thiếu hoặc đóng | Đi từ cảnh báo tới đúng đối tượng |
| 099 | Bản đồ chuyên đề | Giao thông, điện, nước, giá thuê, dịch vụ | So sánh trước sau ở cấp lô và quận | Có chú giải và mốc thời gian |
| 100 | Lưu và hiệu năng | Lưu dự án, lưu mô phỏng, xuất ảnh, đo tải | Tách dữ liệu mô phỏng khỏi chi tiết camera | Tải lại giữ số dư, chuyến, hàng và trạng thái mạng |
