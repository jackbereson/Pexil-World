# PixelCity · Từ Neon Bay đến các vì sao

**Đề xuất thiết kế 01 · Chưa triển khai trong game.** Tên loài, thế giới, chỉ số và điều kiện thắng dưới đây là phương án để duyệt. [Mở bản tương tác](PLANETARY_4X.html) · [Quy hoạch đô thị](CITY_MASTER_PLAN.md) · [Neon Bay](NEON_BAY_PLAN.md) · [Kiến trúc](KIENTRUC_100.md) · [Giao thông](ROAD_EDITOR_V2.md)

Bạn xây một khu phố bên sông. Nhiều năm sau, chính những người học nghề ở khu phố ấy lắp con tàu đầu tiên. Khi thuộc địa gửi chuyến hàng về, bạn có thể theo chiếc xe chở linh kiện từ cảng vũ trụ tới nhà máy cũ và nhìn thấy thành phố thay đổi nhờ thứ mình vừa khám phá.

## 01 · Một chiến dịch, bốn cấp độ

Đề xuất game xây thành phố và chiến lược 4X thời gian thực, chơi đơn, có tạm dừng để ra lệnh. Người chơi bắt đầu là người điều hành một đô thị và dần đại diện cho liên minh nhiều thế giới. Thành phố ban đầu vẫn hoạt động và có thể trở thành thủ đô, viện nghiên cứu hoặc cảng trung chuyển.

| Góc nhìn | Người chơi quyết định | Có thể truy ngược đến đâu |
| --- | --- | --- |
| Phố và quận | Đặt nhà, chia đất, sửa đường, mở ga, cấp dịch vụ, điều chỉnh thuế | Một hộ dân, ca làm, hóa đơn hoặc kiện hàng |
| Bề mặt hành tinh | Chọn vùng định cư, nối các thành phố, lập khu bảo tồn và hành lang vận tải | Bản đồ vùng cho biết nơi có nước, điện, tài nguyên, rủi ro và quyền sử dụng đất |
| Quỹ đạo và hệ hành tinh | Chọn tàu, tải trọng, bến, đường bay, nơi hạ cánh và tuyến tiếp tế | Mỗi chuyến hiện kho xuất, hàng đang bay, dự kiến đến và người nhận |
| Bản đồ các hệ sao | Khảo sát, đặt tiền đồn, ký hiệp ước, tranh chấp và phân bổ hạm đội | Chọn một tuyến bị phong tỏa để thấy thành phố và dịch vụ nào sắp thiếu hàng |

Nhấp đúp vào điểm đến để đi sâu. Khi quay ra, giữ camera, lớp dữ liệu và vị trí chọn tại từng cấp. Một thanh điều khiển thời gian chung có tạm dừng, tốc độ thường và tua nhanh tới sự kiện. Khi có nguy cơ hết khí trước chuyến cứu hộ, game dừng tại thời điểm còn kịp can thiệp.

The map roadmap is detailed in the English [Universal Map Implementation Plan](UNIVERSAL_MAP_IMPLEMENTATION_PLAN.md), covering seven map levels, seamless zoom, spatial data and replacement of the old regional, Terra and planetary survey screens. P0–P6 below remain the 4X gameplay milestones.

**Hai cách chơi.** Sandbox giữ khả năng tạo thành phố, xem cảnh và chỉnh sửa tự do hiện có. Chiến dịch có ngân sách, tiến độ xây, chi phí bảo trì, nghiên cứu và đối thủ. Bắt đầu bằng kịch bản hướng dẫn của loài Người ở Neon Bay. Sau khi có đủ nội dung, cho chọn một trong ba loài với quê nhà và cách mở màn riêng.

## 02 · Sáu giai đoạn phát triển

| Giai đoạn | Thành phố thay đổi thế nào | Việc phải chứng minh để bước tiếp |
| --- | --- | --- |
| I · Bến sông | Chợ, nhà thấp tầng, trường nghề và cầu nối hai bờ | Một hộ có nhà, việc làm và thực phẩm. Một cửa hàng được giao hàng và trả tiền |
| II · Công nghiệp | Kho cảng, nhà máy, đường hàng hóa, trạm điện và xử lý nước | Hoàn thành một đơn linh kiện trong nước mà khu dân cư vẫn đủ điện và nước |
| III · Đại đô thị | Metro, đại học, Helix Labs, cao ốc, trung tâm điều hành và khu phóng | Đưa đội kỹ thuật tới ca, cấp nguồn dự phòng và phóng vệ tinh khảo sát đầu tiên |
| IV · Quỹ đạo | Vệt phóng trên trời, bến trung chuyển, xưởng lắp tàu và trạm quan trắc | Thu dữ liệu từ vệ tinh, chọn bãi đáp và đưa kiện tiền trạm xuống vệ tinh tự nhiên |
| V · Liên hành tinh | Thành phố thứ hai có kho, nhà kín, xưởng, chính quyền và tuyến hàng hai chiều | Thuộc địa vượt một kỳ lỡ tiếp tế, xuất được lô hàng đầu tiên và tài trợ chuyến tới thế giới thứ ba |
| VI · Liên sao | Cổng vận tải, cảng ngoại giao, khu dân cư hỗn hợp và đô thị chuyên môn hóa | Kết nối hệ sao khác, giải quyết một tranh chấp và theo đuổi một mục tiêu chiến thắng |

Công nghệ mở bằng thành tựu và năng lực duy trì. Một đô thị đông dân vẫn có thể thiếu kỹ sư. Một thành phố nhỏ chuyên nghiên cứu có thể mua linh kiện từ đối tác. Công trình cũ có thể nâng cấp tại chỗ, tái sử dụng hoặc bảo tồn để giữ lịch sử phát triển.

## 03 · Ba loài khởi đầu

Cả ba đều có cư dân, nhu cầu, nền kinh tế và kiến trúc riêng. Loài quyết định cách sống. Chính thể quyết định chính sách ngoại giao. Hai thành phố cùng loài vẫn có thể cạnh tranh.

| Loài và quê nhà đề xuất | Hình dáng và cách quy hoạch | Lợi thế, đánh đổi và cách phục hồi |
| --- | --- | --- |
| Người · Trái Đất | Phố thương mại, ô nhà ghép, bê tông, thép, kính và bảng hiệu. Metro nối quận ở với khu sản xuất | Đổi công năng xưởng nhanh, mua được nhiều loại phụ tùng. Phụ thuộc giao nhận và nhân lực. Khi tắc đường có thể đổi ca, mở kho vệ tinh hoặc chuyển sang đường sắt |
| Nymari · Vườn Triều | Loài lưỡng cư sống cộng sinh với vườn lọc. Nhà dạng đài hoa, mái màng, kênh tuần hoàn và cầu rễ tỏa nhánh | Vườn trưởng thành tái chế nước và nuôi dân. Cần nước khởi động, thời gian sinh trưởng và độ ẩm ổn định. Có thể tách vườn bệnh, dùng bể dự phòng và gieo lại từ ngân hàng giống |
| Kharuun · Vành Đá | Loài có lớp giáp khoáng, sống theo cụm quanh lõi nhiệt. Tháp bậc, mái đa diện, hành lang ngầm và đường hàng nặng | Đúc cấu kiện từ đá địa phương, tận dụng nhiệt thải. Khởi động lò tốn điện, đào sâu làm chậm mở rộng. Có thể tách lò, dùng nhiệt tích trữ và nhập cấu kiện dựng sẵn |

**Mở màn khác nhau.** Người nối cảng với chợ và xưởng. Nymari khép vòng nước giữa hồ mẹ và vườn ươm. Kharuun đưa điện vào lõi nhiệt rồi mở trục vận tải từ mỏ tới khu ở. Mỗi loài có đường tự đạt công nghệ vũ trụ ngay cả khi chưa gặp đối tác.

**Thành phố đa loài.** Loài cư trú, chủ sở hữu thành phố và nguồn gốc thiết kế là ba thuộc tính riêng. Ví dụ, một cảng do Người quản lý có thể mua giấy phép vườn lọc Nymari và thuê Kharuun xây móng. Chỉ nhận dân mới khi có nơi ở tương thích và tuyến đi làm an toàn. Hiển thị chính xác điều kiện còn thiếu trước khi ký thỏa thuận di cư.

## 04 · Môi trường quyết định cách xây

Mỗi thiên thể có nhiều vùng đáp. Điều kiện toàn cầu gồm khí quyển, trọng lực và chu kỳ sáng tối. Từng vùng có địa hình, nhiệt độ, nước có thể khai thác, khoáng sản, nguồn điện, thiên tai và sinh thái. Đây là các quy tắc mô phỏng giản lược cho game. Độ phù hợp được tính riêng cho từng loài.

| Môi trường | Chọn vị trí và cách di chuyển | Điều phải giải quyết |
| --- | --- | --- |
| Trái Đất · Khí hậu thuận lợi | Đồng bằng, cửa sông hoặc cao nguyên. Phố mở, cầu, xe, metro và phà | Nhà ở, tắc đường, ngập, ô nhiễm và cạnh tranh đất ven sông. Không cần mạng khí kín cho Người ở vùng thích hợp |
| Mặt Trăng · Không khí quyển | Gần nguồn băng giả định của bản đồ, khu nhận sáng hoặc hốc đá. Hành lang kín, cửa đệm, xe áp suất và robot ngoài trời | Kín khí, che chắn, tích điện và dự phòng. Nơi ở phải nối với nơi làm qua tuyến tương thích. Chia khoang để một sự cố không làm mất cả thành phố |
| Sao Hỏa · Khô lạnh, khí quyển mỏng | Thung lũng khuất gió, nền đá giàu vật liệu hoặc vùng băng nông. Cụm nhà bán ngầm, đường ống và đoàn xe kín | Giữ nhiệt, thu hồi nước, lọc bụi và duy trì điện qua bão. Khu dân cư vẫn cần khí thở. Bụi làm giảm sản lượng và kéo dài chuyến xe |

Ví dụ chọn bãi đáp trên Mặt Trăng, bãi A có băng gần nhưng cần pin lớn, bãi B dồi dào điện nhưng phải kéo tuyến nước xa, bãi C gần mỏ hiếm nhưng khó mở rộng. Cả ba hiện số chuyến tiếp tế dự kiến, chi phí xây, rủi ro và lý do trước khi xác nhận.

### Chín bộ kiến trúc đầu tiên

| Loài | Môi trường | Nhà ở và hình dáng từ xa | Sản xuất, di chuyển và công trình biểu tượng | Quyết định đặc trưng |
| --- | --- | --- | --- | --- |
| Người | Trái Đất | Khu phố thấp dần về sông, tháp kính cụm quanh ga | Xưởng lắp ghép, metro trên cao, Skyport và Prism Tower | Mở tuyến hàng vòng ngoài hay nâng ga để đưa thêm công nhân tới cảng |
| Người | Mặt Trăng | Ống nhà phủ đất, giếng sáng tròn, cửa đệm đánh số | Xưởng chân không điều khiển từ xa, tàu kín và tháp điều phối trên miệng hố | Nối thêm khoang ở hay lắp nhánh dự phòng trước khi nhận dân |
| Người | Sao Hỏa | Sân trong có mái, tường đất đỏ hai lớp và nhà kính dài | Trạm lọc bụi, đoàn xe kín, ga trú bão dưới chân tháp nhiệt | Dùng điện cho nhà kính hay dự trữ để qua kỳ bão |
| Nymari | Trái Đất | Cụm nhà nổi dạng cánh hoa, kênh xen giữa các vườn | Chợ bè, cầu rễ, vườn lọc bậc và hồ mẹ phát sáng | Chừa khoảng triều để vườn lan rộng hay xây thêm bến |
| Nymari | Mặt Trăng | Túi sinh cảnh nhỏ chôn dưới đá, nối nhau thành chuỗi hạt | Ống vận chuyển kín cạnh mạch nước hồi lưu, kho giống sâu và giếng quang học | Chia nước sang vườn mới hay giữ cụm mẹ đủ ẩm khi bơm hỏng |
| Nymari | Sao Hỏa | Vườn xoắn trong khe núi, màng kép phủ các bậc trồng | Tháp thu hồi hơi từ nhà kính, đường hầm ẩm và thánh đường hạt giống | Mở rộng theo chiều sâu hay tăng công suất xử lý nước băng |
| Kharuun | Trái Đất | Thành bậc thang bám vách đá, sân đá quanh lõi nhiệt | Đường ray hàng nặng, xưởng gốm và cầu lò vòm lớn | Đưa lò xa khu ở để giảm ô nhiễm hay thu nhiệt cho dịch vụ gần đó |
| Kharuun | Mặt Trăng | Nhà tổ ong khoét thành hố, cửa đa giác và mái chắn dày | Đường ray âm đá, xưởng đúc tự động và tháp tản nhiệt hình quạt | Dành vật liệu cho khoang trú ẩn hay cho tuyến khai khoáng xuất khẩu |
| Kharuun | Sao Hỏa | Pháo thành đất nung, phố ngầm bám sống núi và sân chắn bụi | Tuyến hàng dưới mái đá, xưởng ép gạch và quảng trường trên bể tích nhiệt | Chia nhiệt cho nhà ở xa hay giữ lò sản xuất qua bão |

**Quy tắc dựng tài sản.** Mỗi bộ cần có hình nhận diện khi tắt màu, một mặt cắt phố đặc trưng và dấu hiệu hoạt động nhìn được khi phóng gần. Dùng sáu chức năng chung gồm nhà, thực phẩm, điện, kho, xưởng và bến. Ghép hình khối theo loài với nền móng, lớp vỏ, cửa và hạ tầng theo môi trường. Kiểm tra 54 tổ hợp chức năng trước khi thêm biến thể trang trí. Ưu tiên dựng ba tổ hợp của Người trên Trái Đất và ba tổ hợp tương ứng trên Mặt Trăng cho vòng thử mỹ thuật đầu tiên gồm nhà, điện và kho.

**Sau ba môi trường đầu**, thử hành tinh đại dương với đô thị nổi, thế giới băng với cảng dưới lớp băng, thế giới núi lửa với các cầu nối nền đá ổn định và trạm quỹ đạo xoay. Cải tạo khí hậu là dự án cuối game theo vùng. Cho phép giữ hệ sinh thái gốc và thích nghi bằng kiến trúc thay vì buộc mọi hành tinh trở thành Trái Đất.

## 05 · Chuyến bay đầu tiên phải bắt đầu trên phố

1. **Chuẩn bị.** Harbor nhận vật liệu, Industrial Zone chế tạo linh kiện, Helix Labs kiểm định. Xe chở kiện có mã đơn tới khu lắp ráp. Nếu xe kẹt ở cầu, chọn kiện để xem tuyến, chi phí trễ và đổi kho hoặc ưu tiên giao hàng.
2. **Khảo sát.** Phóng tên lửa đưa vệ tinh lên quỹ đạo. Chọn mục tiêu quét địa hình, dò tài nguyên hoặc dự báo rủi ro. Dữ liệu sơ bộ cho khoảng ước tính, tàu thăm dò xác nhận bãi đáp.
3. **Lập chuyến.** Chọn phương tiện, đích, tải hàng, dự trữ và lịch bay. Màn hình so sánh giờ đến với thời điểm kho đích cạn. Có thể thuê chuyến đắt hơn hoặc chờ ghép hàng. Phi hành đoàn chỉ lên tàu sau khi xác nhận nơi trú hoạt động.
4. **Phóng và bay.** Thấy xe rời bệ, tháp tách, tên lửa cất cánh qua đường chân trời Neon Bay. Camera tùy chọn bám tàu lên quỹ đạo, ra bản đồ hệ, theo đường bay rồi hạ xuống bãi đáp. Có thể bỏ qua cảnh, quay về sửa phố và nhảy tới lúc tàu đến. Lệnh phóng và giao hàng tồn tại độc lập với camera.
5. **Dựng tiền trạm.** Robot mở nguồn điện, kho, liên lạc và nơi trú. Kiểm tra kín khí và cấp nước, sau đó mới mở chuyến chở người. Nếu thất bại, gửi robot sửa, đổi bãi hoặc thu hồi thiết bị còn dùng được.
6. **Khép vòng kinh tế.** Xưởng Mặt Trăng xuất gốm cách nhiệt cho Neon Bay. Nhà máy bên sông dùng nó nâng cấp kho lạnh hoặc tàu đi Sao Hỏa. Người chơi thấy rõ lợi ích của thuộc địa ngay trên phố cũ.

**Bài toán tải trọng mẫu.** Tàu hàng có 100 đơn vị tải giả định. Bộ điện 20, nơi trú 25, tái chế 15, robot 10, vật tư dự phòng 10. Còn 20 để chọn máy khai thác băng, bộ pin hoặc xưởng xuất khẩu. Giao diện tính số ngày tự chủ theo từng bãi đáp. Với bãi thiếu điện, xưởng kiếm tiền sớm có thể nằm im suốt kỳ tối.

**Vai trò phương tiện.** Tên lửa đưa hàng từ mặt đất lên quỹ đạo. Tàu vận tải chạy tuyến dài. Tàu đổ bộ nối tàu mẹ với mặt đất. Tàu khảo sát, cứu hộ, hộ tống và tàu thế hệ đi liên sao mở dần. Bản chơi thử gộp cả hành trình vào một lệnh, có thể xem từng chặng. Dùng thời gian và chi phí tuyến giản lược, chưa cần lái thủ công.

## 06 · Kinh tế, sinh tồn và nghiên cứu

| Lớp | Tài nguyên hoặc chỉ số | Quyết định và phản hồi |
| --- | --- | --- |
| Nội đô | Ngân sách, việc làm, học nghề, thực phẩm, nhà ở | Cấp đất cho khu phóng làm tăng giá đất. Phải giữ đường tới chợ, trường và bệnh viện trong ngày phóng |
| Hạ tầng | Công suất điện, nhiệt, nước và khí thở tại từng mạng | Ưu tiên nơi trú, bơm và y tế. Cắt xưởng trước. Hiển thị khu mất dịch vụ, nguyên nhân và hành động sửa |
| Kho vận | Vật liệu, linh kiện, vật tư sinh hoạt, nhiên liệu và hàng chuyên biệt | Theo dõi lượng có thể dùng, đã giữ chỗ, đang vận chuyển và sắp đến. Điện tức thời thuộc mạng địa phương, pin là hàng có thể chở |
| Chiến lược | Dữ liệu khảo sát, giấy phép, năng lực bến và ảnh hưởng ngoại giao | Đổi dữ liệu lấy quyền cập cảng hoặc tự tài trợ trạm độc lập |

**Kiểm kê mẫu.** Một trạm còn 36 đơn vị nước, tiêu thụ 12 và thu hồi 8 mỗi ngày nên còn 9 ngày. Nếu bơm hỏng khiến thu hồi giảm còn 3, trạm chỉ còn 4 ngày. Tàu sẽ tới sau 6 ngày. Người chơi có thể đóng vườn phụ, đổi chuyến, mua nước của đối tác hoặc sơ tán. Nếu thu hồi đủ dùng, vẫn cảnh báo khi mất điện có thể làm ngừng bơm.

**Chống bế tắc.** Trước khi nhận thêm dân, so dự trữ với lịch tàu và một khoảng trễ. Cho phép tạm ngưng dân nhập cư, niêm phong khoang, mượn hàng và cứu hộ. Một thuộc địa có thể bị bỏ hoang rồi tái lập. Nếu mất thủ đô, được chuyển quyền điều hành tới đô thị còn sống.

**Bốn nhánh nghiên cứu** dùng cùng ngân sách và nhân lực. Mỗi nhánh có một ứng dụng sớm trong thành phố, một công nghệ không gian và một lựa chọn cuối chiến dịch.

| Nhánh | Nội đô | Liên hành tinh | Cuối chiến dịch |
| --- | --- | --- | --- |
| Sinh thái | Tái chế nước | Sinh cảnh khép kín | Phục hồi sinh quyển hoặc thành phố kín tự chủ |
| Công nghiệp | Tự động hóa kho | Đúc tại chỗ | Xưởng quỹ đạo hoặc mạng nhà máy phân tán |
| Vận tải | Điều phối ga hàng | Tàu tái sử dụng và bến quỹ đạo | Cổng liên sao hoặc đoàn tàu đường dài |
| Xã hội | Trường nghề, dịch vụ công | Hội đồng thuộc địa và phiên dịch | Liên bang đa loài hoặc các đô thị tự trị |

## 07 · Bốn trụ cột 4X

| Trụ cột | Hành động chính | Hệ quả nhìn thấy trong thành phố |
| --- | --- | --- |
| Khám phá | Phái tàu dò, lập bản đồ, giải mã tín hiệu, tìm đường sang hệ sao khác | Nhận thiết kế mới, xuất hiện đơn hàng khảo sát và khu nghiên cứu |
| Mở rộng | Thương lượng quyền đáp, đặt tiền trạm, chuyển dân, nâng cấp thành đô thị | Khu xuất cư thiếu lao động, cảng mới hút việc làm, đô thị vệ tinh mở dịch vụ |
| Khai thác | Chọn vùng mỏ, lập xưởng, chuyên môn hóa và thiết kế tuyến hàng hai chiều | Giá thành thay đổi, nảy sinh hàng chờ xe, ô nhiễm hoặc nhu cầu nhà ở |
| Chinh phục | Tranh quyền kiểm soát bến và tuyến, hộ tống, phong tỏa, giao chiến theo hạm đội, buộc đối phương đầu hàng hoặc rút quân | Cảng thiếu hàng, nhà máy đổi ca, dân di tản. Hậu chiến cần phục hồi dịch vụ và lòng tin |

**Ngoại giao.** Mỗi chính thể AI có nhu cầu hàng hóa, mức tin cậy, vùng tuyên bố chủ quyền và giới hạn nhượng bộ. Dùng chung quy tắc tải hàng và dự trữ với người chơi. Đối tác có thể bán giấy phép, thuê bến, trao đổi công nghệ, cùng bảo vệ tuyến hoặc yêu cầu quyền tự trị. Trước khi ký, hiển thị nghĩa vụ, thời hạn và điều kiện phá hợp đồng.

**Tình huống thử.** Nymari giữ nguồn băng, Kharuun vận hành tuyến hàng và thuộc địa Người sắp thiếu nước. Có thể đổi suất bến lấy nước, đầu tư dây chuyền tái chế, hợp tác xây kho dùng chung hoặc giành quyền kiểm soát tuyến. Đo tác động trong ba kỳ bằng giá nước, lượng dự trữ, số chuyến thành công và quan hệ. Đối tác từng bị cưỡng ép có thể chuyển giao thương sang bến khác.

**Tự quản.** Khi có nhiều nơi định cư, giao hội đồng từng nơi mục tiêu dự trữ, trần chi và ưu tiên xuất khẩu. Chỉ báo việc cần can thiệp như tuyến bị cắt, sắp thiếu khí hoặc hiệp ước hết hạn. Người chơi có thể mở một thành phố và điều hành trực tiếp bất kỳ lúc nào.

**Điều kiện thắng mẫu** cho chiến dịch ba chính thể, kiểm tra lại sau chơi thử. Cho phép tiếp tục xây sau chiến thắng.

- Liên bang — cả ba chính thể phê chuẩn hiến chương và duy trì tuyến dân sự phục vụ ba loài trong ba kỳ.
- Khoa học — xây mạng quan trắc ở ba môi trường, mở đường tới hệ khác và đưa đoàn thám hiểm trở về.
- Kinh tế — duy trì ba đô thị tự cân đối vận hành và giao đủ mọi hợp đồng liên hành tinh trong ba kỳ liên tiếp.
- Thống lĩnh — kiểm soát các đầu mối chiến lược được đánh dấu đầu ván và khiến các đối thủ còn lại chấp nhận quyền lãnh đạo.
- Thất bại chiến dịch khi không còn khu dân cư sống được, tàu mang dân có thể tái định cư hoặc thỏa thuận cứu hộ. Sandbox có thể tắt điều kiện thất bại.

## 08 · Nối với tiến độ PixelCity

| Nền hiện tại | Phần cần bổ sung | Dùng trong chiến dịch |
| --- | --- | --- |
| [Danh mục lô](../src/world.ts) có Launch pad, Observatory, Solar farm, Freight depot, Helix Labs và Skyport | Gắn kho, công suất, nhân sự, trạng thái xây và lệnh nhiệm vụ cho mô hình. Tách Skyport dân dụng với bệ phóng | Theo dõi lô vật tư qua xưởng tới tên lửa |
| [Mô phỏng dân cư](../crates/core/src/population.rs), [đường](../crates/core/src/roads.rs) và [metro](../crates/core/src/rail.rs) | Thêm điểm giao hàng, nghề, ca trực, giới hạn môi trường và đường đi kín | Một ca kỹ thuật trễ có thể dời lịch phóng. Tàu tới sớm cũng phải chờ người dỡ |
| [Neon Bay](NEON_BAY_PLAN.md) và [Road Editor V2](ROAD_EDITOR_V2.md) đang ở mức kế hoạch trong tài liệu | Thử tuyến hàng trên bản đồ hiện có trước, tách cấu hình địa hình khỏi địa chỉ lô | Trái Đất dùng bờ sông, Mặt Trăng dùng miệng hố, Sao Hỏa dùng thung lũng |
| [Kế hoạch đô thị](CITY_MASTER_PLAN.md) đợt A–D | Ưu tiên ĐT 005, 016–020, 036, 041–042, 053–054, 057 cho địa chỉ, sản xuất, điện nước, đào tạo và ngân sách | Mở dự án không gian khi đã có một đơn hàng thật và một mạng điện có giới hạn |
| Đợt E–G và [100 kiến trúc đề xuất](KIENTRUC_100.md) | Thử KT 034 cho bến con thoi và KT 038 cho cảnh quan trắc. Giữ mã ý tưởng riêng với ID lô trong save | Duyệt hình dáng chín đô thị và kiểm tra hiệu năng sau khi có vòng chơi |

**Phạm vi tái sử dụng.** Giữ góc nhìn isometric, voxel, thẩm mỹ neon, công cụ theo dõi cư dân và kiểm tra tải đường. Trên thiên thể không có sông, bỏ quy tắc đặt kênh, phà và cây ngoài trời. Thay chúng bằng địa hình, cửa đệm và đường vận tải phù hợp. Mô hình bệ phóng hiện có mới là điểm khởi đầu cho phần hình ảnh.

## 09 · Mô phỏng nhiều nơi và lưu chiến dịch

- **Định danh.** Lưu ID ổn định cho chiến dịch, hệ sao, thiên thể, vùng, thành phố, lô, bến, chuyến và kiện hàng. Một thiên thể có nhiều thành phố. Bản đầu chỉ mở một vùng xây trên mỗi thiên thể.
- **Thời gian.** Dùng một đồng hồ chiến dịch, quy đổi thời lượng ngày địa phương để tính nắng và tiêu thụ. Khi đang xem phố, mô phỏng xe và cư dân chi tiết. Nơi khác cập nhật theo lô sản xuất, ca làm và sự kiện đến hạn. Khi tua nhanh, dừng ở sự kiện quan trọng gần nhất.
- **Chuyển cảnh.** Trước khi rời thành phố, ghi số dư, hàng đang giao và vị trí trong lịch sản xuất. Khi quay lại, dựng lại cảnh từ trạng thái đã tiến triển. So sánh với lần chạy không đổi camera trên cùng lịch lệnh. Dân số, tồn kho và trạng thái nhiệm vụ phải khớp trong bài thử cố định.
- **Giao hàng.** Giữ chỗ tại kho nguồn, trừ khi xếp lên tàu, cộng vào kho đích một lần khi dỡ. Hủy trước phóng trả hàng về nguồn. Chuyển hướng sau phóng đổi nơi nhận. Hết chỗ thì hàng vẫn trên tàu. Lưu giữa chuyến rồi mở lại không tạo thêm tàu, tiền hoặc dân.
- **Tương thích.** Giữ JSON v1 cho Sandbox. Chiến dịch có loại tệp và phiên bản riêng, lưu seed, phiên bản generator, công nghệ, quan hệ, sở hữu, dân cư, kho và sự kiện đang chờ. Nhập phố cũ thành bản sao thử nghiệm sau khi kiểm tra cấu hình. Không ghi đè save gốc.
- **Kiểm soát tải.** Rust/Wasm quản lý sổ kho, sản xuất và lịch sự kiện. Three.js hiển thị cảnh gần và biểu tượng ở xa. Chỉ tải hình học chi tiết của nơi đang xem. Đo riêng một đô thị lớn và nhiều đô thị chạy nền trước khi đặt giới hạn dân số chiến dịch. Mốc thử 100.000 dân của thành phố đơn chưa chứng minh được quy mô đa hành tinh.

## 10 · Lộ trình chơi thử

| Mốc | Phạm vi có thể chơi | Bằng chứng để chuyển tiếp |
| --- | --- | --- |
| P0 · Phố sống | Dùng khu phố mẫu A–B, hai cụm nhà, chợ, trường nghề, một cầu và hai ga. Cho phép nguồn nhập ngoài bản đồ có giới hạn | Theo được một hộ qua ca làm và một kiện hàng từ kho tới cửa. Đóng cầu cho thấy lý do đơn trễ |
| P1 · Xưởng và ngân sách | Lấy phần cần thiết của C–D, một xưởng, một mạng điện, một nguồn nước và hợp đồng cung cấp linh kiện | Mất điện làm dừng xưởng, hóa đơn và hàng tồn khớp sau khi phục hồi và tải lại |
| P2 · Lần phóng đầu | Neon Bay, một vệ tinh, ba bãi khảo sát và giao diện lập chuyến | Người chơi chọn bãi vì dữ liệu khảo sát, thấy tên lửa cất cánh và có thể rời camera giữa chuyến |
| P3 · Hai thành phố | Một loài, Trái Đất và Mặt Trăng, tiền trạm robot, chuyến chở dân, một tuyến hàng hai chiều | Chơi từ khu phố tới lô gốm đầu tiên về xưởng. Thử mất điện, cứu hộ, lưu giữa chuyến và đổi thành phố liên tục |
| P4 · Ba môi trường | Thêm Sao Hỏa, bão bụi, ba vùng đáp mỗi thế giới đích, nghiên cứu và quản lý tự động | Cùng một thiết kế khu phố phải điều chỉnh khi sang môi trường khác. Cả ba đô thị vẫn hoạt động khi tua nhanh |
| P5 · Ba loài | Mở Nymari và Kharuun, chín bộ kiến trúc, hai đối thủ AI và hiệp ước thương mại | Chơi độc lập được từng loài. Duyệt chín ảnh cùng tỉ lệ, tắt màu và nhận ra loài lẫn môi trường |
| P6 · Chiến dịch 4X | Nhiều hệ sao, tranh chấp, hạm đội, tự trị và bốn đường thắng | Chạy trọn một chiến dịch hòa bình và một chiến dịch cạnh tranh. Kiểm tra kết quả sau khi tải lại |

**Bản demo đầu tiên kết thúc ở P3.** Dùng một bản đồ hiện có để thử sản xuất và chuyến bay trong lúc Neon Bay hoàn thiện. Không cần chờ đủ 100 hệ thống đô thị hoặc 100 ý tưởng kiến trúc. Dành cho giai đoạn sau các tính năng lái tàu trực tiếp, chiến đấu chiến thuật chi tiết, nhiều người chơi và cải tạo toàn hành tinh.

**Tiêu chí duyệt quan trọng nhất.** Sau khi tàu về, người chơi chỉ được thứ đã thay đổi ở khu phố ban đầu, giải thích được vì sao thuộc địa còn sống và có lý do để thực hiện chuyến bay thứ hai.

## 11 · Danh mục 20 thế giới

Đây là 20 mẫu môi trường dùng cho thiết kế game. Một số mô tả cả thiên thể, số khác mô tả vùng hoặc điều kiện có thể kết hợp. Một hành tinh kiểu Trái Đất có thể có cả quần đảo, lãnh nguyên và sa mạc. Mặt Trăng và Titan là vệ tinh. Tên tiếng Anh là nhãn tra cứu. Các giải pháp kiến trúc là giả tưởng.

### 01 · Trái Đất / Terran

Độ khó 1/5. Cửa sông trù phú, đất sát ga đắt và có nguy cơ ngập.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 100% | Tháp kính Prism | Phố thấp dần ra sông, metro trên cao nối xưởng và Skyport. Chừa đường xe hàng riêng ra cảng. |
| Nymari | 90% | Hồ mẹ | Nhà cánh hoa nổi quanh vườn lọc. Cầu rễ mở nhịp cho chợ bè theo triều. |
| Kharuun | 70% | Cầu lò | Nhà đá giật cấp ôm lõi nhiệt. Ray hàng nặng vượt sông, tách xưởng gốm khỏi khu ở. |

### 02 · Nhiệt đới / Tropical

Độ khó 2/5. Mưa mùa và lũ tạo hai cao độ giao thông.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 80% | Phố chân cột | Khối ở nâng trên trụ, mái hứng mưa. Tầng dưới làm bến phà khi đường ngập. |
| Nymari | 100% | Tán mưa | Đài lá xếp tầng gom nước về vườn treo. Thuyền luồn dưới cầu dây sống. |
| Kharuun | 40% | Đập bậc | Thềm đá thoát nước xuyên móng. Kho khô trên đỉnh đập, tời đưa hàng lên từ chân thác. |

### 03 · Quần đảo / Archipelago

Độ khó 2/5. Đảo nhỏ thiếu đất và dễ mất kết nối khi bão.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 85% | Chuỗi hải đăng | Chung cư mảnh sát bến phà, ga hàng trên cầu vượt eo. Bố trí kho dự phòng mỗi đảo. |
| Nymari | 95% | Vành san hô | Vườn ươm bám đầm nông, cầu phao sinh học tháo rời trước bão. Chợ nổi di chuyển theo mùa. |
| Kharuun | 45% | Pháo đài mũi đá | Tháp neo khoét mỏm đá giữ cáp hàng xuyên eo. Xà lan cập trong đê chắn sóng. |

### 04 · Đại dương / Ocean World

Độ khó 3/5. Ít đất nổi. Sóng lớn và độ sâu giới hạn xây dựng.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 60% | Vịnh ghép | Phao lục giác mang nhà kính và xưởng khử mặn. Thang lặn nối cảng ngầm với sân đáp. |
| Nymari | 100% | Đô thị sứa | Bầu cư trú trôi theo dòng, rễ lọc thả sâu. Tàu lặn cập mặt dưới vườn tảo. |
| Kharuun | 20% | Trụ vực sâu | Cụm kín neo sườn núi ngầm, bệ dằn khoáng chống lắc. Tời kín nối mỏ với ụ nổi. |

### 05 · Núi cao / Mountain

Độ khó 3/5. Đất bằng ít, sạt lở và vực chia cắt các thung lũng.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 65% | Ga vách đứng | Nhà công xôn gắn sườn núi. Cáp treo chở khách, thang hàng đặt trong lõi đá. |
| Nymari | 55% | Vườn mây | Túi nhà treo dưới tán đón sương. Suối bậc thang cấp nước dọc cầu thân leo. |
| Kharuun | 90% | Thành xuyên núi | Đại sảnh trong đỉnh đá nối bằng hầm ray. Trục nâng quặng kiêm giếng thoát nhiệt. |

### 06 · Lãnh nguyên / Tundra

Độ khó 3/5. Mùa ấm ngắn, đất đóng băng có thể lún khi tan.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 50% | Phố ống ấm | Nhà trên cọc điều chỉnh được, phố đi bộ có mái nối nhà sưởi với ga xe tuyết. |
| Nymari | 35% | Đầm ngủ đông | Cụm mầm bọc sợi co lại mùa lạnh. Hồ ấm trung tâm giữ giống cho mùa tan băng. |
| Kharuun | 65% | Vòng than hồng | Nhà vòm đá thấp trên chân cách nhiệt. Đường hàng bao quanh bể tích nhiệt để tránh làm lún nền. |

### 07 · Rừng khổng lồ / Jungle

Độ khó 3/5. Tán dày che sáng, rễ lớn chặn đường mặt đất.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 55% | Ga ngọn cây | Trụ độc lập xuyên tán mang tàu treo. Giếng trời đưa sáng xuống xưởng và trạm y tế. |
| Nymari | 95% | Thành cộng sinh | Nhà mọc theo chạc cây, nhánh non dành cho cầu mới. Kho hạt đặt trong thân mẹ. |
| Kharuun | 45% | Cổng rễ đá | Phố bám mỏm đá giữa rễ, vòm bảo vệ tuyến quặng. Thông gió qua tháp vượt tán. |

### 08 · Sa mạc nóng / Desert

Độ khó 3/5. Nước hiếm và cát dịch chuyển thường xuyên.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 60% | Giếng gió | Nhà sân trong nửa chìm, mái che ga và tháp gom ẩm. Xe hàng chạy đêm. |
| Nymari | 20% | Hạt ốc đảo | Vòm nhỏ giữ ẩm quanh bể ngầm. Mỗi cụm chỉ nảy nhánh khi đường nước đủ dự phòng. |
| Kharuun | 95% | Đô thị khe đá | Hẻm sâu rợp bóng, lò gốm dưới mái đá. Băng chuyền kín xuyên đụn cát. |

### 09 · Sao Hỏa / Mars-like

Độ khó 4/5. Khí quyển mỏng, lạnh và bão bụi làm giảm điện.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 35% | Sân đỏ | Tường đất hai lớp ôm nhà kính kín khí. Đoàn xe áp suất trú dưới ga lọc bụi. |
| Nymari | 15% | Vườn xoắn | Màng kép phủ sườn khe, tháp thu hồi hơi nối hầm ẩm với thánh đường hạt giống. |
| Kharuun | 80% | Thành đất nung | Phố ngầm theo sống núi, ray dưới mái chắn bụi. Quảng trường nhận nhiệt từ lò ép gạch. |

### 10 · Không khí quyển / Airless

Độ khó 4/5. Mặt Trăng là bản mẫu. Cần khoang kín, che chắn và tích điện.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 15% | Giếng trăng | Ống nhà phủ đất, cửa đệm đánh số và ga tàu kín. Tháp điều phối trên vành hố. |
| Nymari | 5% | Chuỗi hạt | Túi vườn dưới đá nối mạch nước hồi lưu. Giếng quang học chiếu tới kho giống sâu. |
| Kharuun | 55% | Tổ ong đá | Khoang đa giác khoét thành hố. Ray âm đá cấp xưởng đúc tự động bên tháp tản nhiệt. |

### 11 · Băng giá / Frozen

Độ khó 4/5. Băng dày và nứt gãy. Chỉ một số vùng có biển ngầm.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 35% | Cảng xuyên băng | Trục thang kín nối sân đáp với bến lặn. Khớp trượt bảo vệ nhà khi băng dịch chuyển. |
| Nymari | 30% | Hoa dưới băng | Vườn ấm treo dưới trần băng, ống sáng xuyên mặt. Tàu sinh học chạy giữa các hồ. |
| Kharuun | 60% | Giếng địa nhiệt | Khu ở neo vào đá dưới lớp băng. Ray xoắn hạ hàng tới xưởng quanh giếng nóng. |

### 12 · Núi lửa / Volcanic

Độ khó 5/5. Tro và dòng dung nham thay đổi hành lang xây dựng.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 10% | Phố cầu tháo lắp | Trạm lọc tro trên đảo đá ổn định, cầu thép có nhịp rút. Bến sơ tán đặt đón gió. |
| Nymari | 5% | Hạt trú nhiệt | Kén nhiều lớp trong hang nguội, vườn làm mát tuần hoàn. Cầu ống có van cô lập. |
| Kharuun | 90% | Vành lò | Tháp đúc bám vách bazan, đường ray trên vòm chịu nhiệt. Kênh chắn bảo vệ kho lạnh. |

### 13 · Khí độc / Toxic

Độ khó 5/5. Khí ăn mòn đòi hỏi kiểm soát nhiễm bẩn ở mỗi cửa.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 15% | Tháp áp dương | Lõi dân cư kín nối phố ống. Cổng hàng hai lớp có phòng rửa xe robot. |
| Nymari | 25% | Vườn lọc tầng | Ba lớp màng sinh học bao vườn sạch. Kênh thải đi riêng tới bè xử lý độc chất. |
| Kharuun | 45% | Tường men | Khu ở phủ gốm trơ, hầm kín chia khoang. Cần trục ngoài tường chuyển thùng cách ly. |

### 14 · Áp suất cực cao / Venus-like

Độ khó 5/5. Mặt đất quá nóng cho khu dân sự. Đề xuất định cư trên tầng mây.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 10% | Cảng khí cầu | Khí nang ghép đôi đỡ boong ở. Tháp neo đón tàu bay và thiết bị thăm dò thả sâu. |
| Nymari | 10% | Vườn phù không | Chùm bọng khí nhẹ bọc vườn sương kín. Màng ngoài thay từng cánh khi bị ăn mòn. |
| Kharuun | 20% | Bè gốm rỗng | Sườn gốm tổ ong trên cụm khí nang. Tời kéo khoáng từ robot bên dưới, kho nặng ở quỹ đạo. |

### 15 · Khóa thủy triều / Tidally Locked

Độ khó 5/5. Kịch bản có vùng chạng vạng ở được giữa hai cực nóng lạnh.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 45% | Đại lộ hoàng hôn | Phố dài theo dải ôn hòa. Ray ngang chuyển điện từ phía sáng và băng từ phía tối. |
| Nymari | 50% | Vành lá | Cánh thu sáng hướng ngày, bể lạnh hướng đêm. Nhà mọc thành chuỗi dọc kênh cân nhiệt. |
| Kharuun | 65% | Cổng giao nhiệt | Xưởng trên sườn nóng nối kho lạnh bằng cầu đá kín. Khu ở nằm giữa hai trạm trao đổi nhiệt. |

### 16 · Trọng lực cao / High Gravity

Độ khó 4/5. Chi phí nâng hàng cao, kết cấu cao tầng chịu tải lớn.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 30% | Khu phố một tầng | Khối nhà thấp, móng bè rộng, đường dốc thoải. Tàu hàng chạy ngang tới bãi phóng xa. |
| Nymari | 20% | Thảm sống | Vườn trải sát đất, rễ đan phân tải. Kênh nông đỡ bè chở hàng thay cần cẩu. |
| Kharuun | 90% | Kim tự tháp lùn | Thềm đá rộng thu dần về lõi, kho đặt sát nền. Ray kéo bám sườn thay thang đứng. |

### 17 · Khí khổng lồ / Gas Giant

Độ khó 5/5. Không có nền rắn để xây phố. Điểm ở là trạm quỹ đạo hỗ trợ thu khí.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 10% | Vòng bến | Vành nhà quay quanh ụ tàu. Tàu thu khí không người lái lên xuống theo chu kỳ bão. |
| Nymari | 10% | Tán buồm | Cánh vườn xòe quanh bể dinh dưỡng kín. Khoang thu khí cập trục cố định giữa các cánh. |
| Kharuun | 15% | Xưởng vệ tinh | Khối luyện kim đặt trên vệ tinh lân cận. Bến quỹ đạo hình càng nhận khí và chuyển nhiên liệu. |

### 18 · Băng khổng lồ / Ice Giant

Độ khó 5/5. Không có mặt băng để đặt móng. Ánh sáng yếu, tuyến tiếp tế dài.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 10% | Kính viễn lam | Trạm quan trắc quanh lõi điện độc lập. Ụ bảo trì tàu dò đặt đối diện dãy cảm biến. |
| Nymari | 5% | Đài cực quang | Túi vườn nhận sáng nhân tạo từ trục chung, kho nước bọc phòng ngủ. Tàu nhỏ đổi mô-đun. |
| Kharuun | 15% | Lõi lam | Các khoang dày ghép quanh nguồn nhiệt. Cầu cảng gập đưa mẫu khí vào phòng lạnh cách ly. |

### 19 · Biển methane / Methane World

Độ khó 5/5. Kiểu Titan, hồ hydrocarbon cực lạnh. Nước sinh hoạt nằm trong mạng riêng.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 15% | Bến hổ phách | Ụ tàu cách nhiệt, nhà kín trên cọc. Hai đường ống tách nước sạch khỏi hàng lỏng. |
| Nymari | 10% | Bong bóng ấm | Túi nước ấm treo trên bờ, màng đôi cách hồ lạnh. Thuyền tự hành cấp hàng qua cửa khô. |
| Kharuun | 35% | Cảng gốm lạnh | Kè khớp co giãn quanh bồn chứa. Ray thấp đưa thùng kín tới xưởng tách hóa chất. |

### 20 · Lang thang / Rogue Planet

Độ khó 5/5. Không có sao chủ chiếu sáng. Kịch bản cần nguồn nhiệt địa phương hoặc điện nhập.

| Loài | Thích nghi | Mẫu | Kiến trúc và vận tải |
| --- | --- | --- | --- |
| Người | 10% | Phố bình minh | Đèn trần tạo chu kỳ ngày trong hầm. Ga tàu cạnh lõi điện, đài dẫn đường đặt trên mặt tối. |
| Nymari | 5% | Hồ đêm | Vườn phát sáng quanh giếng ấm, kén ngủ đông dự phòng. Kênh kín dẫn thực phẩm tới kho sâu. |
| Kharuun | 40% | Thành lõi sâu | Các tầng cư trú ôm trục nhiệt dưới đá. Tời hàng lên hải đăng bề mặt chỉ chạy khi tàu đến. |

## 12 · Sinh thế giới và cải tạo môi trường

Điểm thích nghi 0–100 là thông số cân bằng thử, không phải xác suất sống. Điểm thấp làm tăng chi phí bảo trì nơi ở và nhu cầu nhập vật tư. Điều kiện bắt buộc như khoang kín, nguồn điện và đường đi an toàn luôn được kiểm tra trước. Với trạm khí khổng lồ, điểm áp dụng cho việc duy trì căn cứ trong khu vực.

| Cấp sinh | Thông số | Tác động |
| --- | --- | --- |
| Hệ sao | Sao chủ hoặc không có sao chủ, quỹ đạo, vệ tinh, vành đai và liên kết sang hệ khác | Chiếu sáng, lịch bay và điểm trung chuyển |
| Thiên thể | Kích thước, trọng lực thử 0,2–3 g cho nơi đáp, khí quyển, chu kỳ ngày đêm, mùa và khóa thủy triều | Tải trọng, kiểu móng, áp suất và điện dự phòng |
| Vùng | Nhiệt độ, diện tích nước 0–100%, loại chất lỏng, lục địa, đảo, cao độ, độ sâu, băng và hang | Phân định vùng xây, cửa biển, đèo, cầu và vùng cấm |
| Tài nguyên và sinh thái | Khoáng, khí, tinh thể, nước, vi sinh, rừng và hệ sinh thái phức tạp | Chuyên môn hóa vùng, bảo tồn, đầu vào cho công nghiệp |
| Rủi ro và xã hội | Bão bụi, sóng, núi lửa, động đất, thiên thạch, cộng đồng bản địa, thuộc địa và đế chế | Bảo hiểm, quyền khai thác, hiệp ước, yêu cầu sơ tán |

Sinh thiên thể trước, kiểm tra tính tương thích rồi đặt vùng. Không tạo cảng biển chỉ vì vùng có băng. Thế giới không nền rắn dùng nút quỹ đạo. Đường giao thương nối các bến thực sự tiếp cận được. Lưu seed riêng theo cấp để sửa một khu phố không xáo trộn toàn hệ.

**Cải tạo theo vùng.** Đất cằn → robot → mái vòm → đô thị kín → thử cải tạo một lưu vực → phục hồi sinh thái → mở phố ngoài trời khi đạt ngưỡng của loài. Mỗi dự án hiển thị ngân sách, nước, điện, thời gian và sinh cảnh có thể mất. Cho phép tạm dừng và duy trì khu bảo tồn. Không mở công trình ngoài trời khi ngừng duy trì sẽ khiến vùng mất an toàn. Chỉ áp dụng ở thế giới phù hợp.

**Bảy nơi định cư bổ sung.** Thuộc địa vệ tinh dùng tàu đổ bộ. Mỏ tiểu hành tinh dùng tàu kéo quặng. Trạm quỹ đạo làm kho trung chuyển. Trạm vành quay cung cấp trọng lực nhân tạo. Tàu thế hệ mang cả đô thị đi xa. Hành tinh nhân tạo và vành đai quanh sao là hai đại dự án cuối game, cần nguồn vật liệu và mạng vận tải liên hệ sao.

**Thứ tự mở rộng.** Giữ ba mẫu Trái Đất, Mặt Trăng, Sao Hỏa cho P0–P5. Thêm đại dương, núi lửa và băng giá để thử vận tải biển, sơ tán và đô thị ngầm. 14 mẫu còn lại là thư viện mở rộng. 20 môi trường × 3 loài × 6 giai đoạn cho 360 trường hợp lý thuyết. Loại những tổ hợp chưa đủ công nghệ trước khi duyệt tài sản.

## 13 · Giao thông và kinh tế từ vùng tới vùng sao

Một đơn hàng có thể đi qua nhiều chặng. Cư dân đi từ cửa nhà tới bến, đổi phương tiện rồi tới địa chỉ cuối cùng. Hàng hóa đi từ kho nguồn tới kho nhận. Khi một cầu, cảng hoặc cổng dừng hoạt động, tất cả các cấp đều tính lại thời điểm đến và dự trữ.

| Phạm vi | Phương tiện và bến | Quyết định kinh tế |
| --- | --- | --- |
| Trong vùng | Đi bộ, xe đạp, xe buýt, metro, xe tải nhỏ, phà sông và drone. Chợ, ga gom và kho quận | Tần suất giao hàng, giá vé, trợ giá dịch vụ công và giờ cấm tải |
| Giữa vùng cùng châu lục | Xe khách, đường sắt nhanh, tàu hàng, xà lan, cao tốc, đường ống. Cảng cạn và ga liên vận | Đầu tư tuyến cố định khi sản lượng đủ lớn, thuê xe khi nhu cầu thất thường. So sánh giá nông sản, vật liệu và nhân công |
| Giữa châu lục | Tàu biển, máy bay, tàu bay và đường hầm ngắn qua eo. Cảng nước sâu, sân bay và kho ngoại quan | Đổi tốc độ lấy giá cước, thuế nhập, phí bốc dỡ, kho lạnh và rủi ro thời tiết. Có thể nhập lương thực hoặc đầu tư tự chủ |
| Bề mặt tới quỹ đạo | Tên lửa, tàu con thoi, tàu đổ bộ, thang quỹ đạo ở nơi công nghệ cho phép. Bệ phóng và ụ ghép | Gom tải để giảm giá mỗi kiện, giữ suất cho cứu hộ, đối chiếu chi phí lên và xuống theo trọng lực |
| Giữa hành tinh cùng hệ | Tàu container, tàu lạnh, tàu chở dân, tàu bồn, tàu kéo và cứu hộ. Trạm nhiên liệu, cảng quỹ đạo | Lập lịch hai chiều, tính hàng hồi chuyến, hao hụt, thời gian chờ cửa sổ bay và hợp đồng cung ứng dài hạn |
| Giữa hệ sao | Tàu thăm dò, tàu thế hệ, đoàn vận tải đường dài, tàu hộ tống và cổng cặp | Mang thiết bị dựng đầu cổng đầu tiên bằng tàu. Chọn hành lang thương mại, trạm sửa chữa và thỏa thuận quá cảnh |
| Giữa vùng sao | Cụm nhiều hệ với cảng đầu mối, mạng cổng nối tiếp và tuyến tàu dự phòng | Liên minh thuế quan, hạn ngạch, dự trữ vùng, phân chia phí cổng và phong tỏa. Một vùng có thể tự chủ khi mất liên lạc |

### Đội tàu thủy và kiến trúc cảng

| Phương tiện | Công việc | Hạ tầng và hạn chế |
| --- | --- | --- |
| Thuyền nhỏ, tàu buýt sông, phà khách | Đi học, đi làm và du lịch giữa hai bờ | Cầu tàu nông, lối đi bộ đến ga. Kiểm tra giờ chờ và khoảng tĩnh không dưới cầu |
| Phà xe và tàu chở xe | Đưa xe cùng hành khách qua eo biển | Dốc lên xuống, bãi chờ, nối đường hai bờ. Xe tiếp tục hành trình sau khi cập |
| Xà lan, tàu kéo và tàu hàng rời | Quặng, ngũ cốc và vật liệu nặng | Độ sâu luồng, âu tàu, máy rót, silo và ray ra mỏ |
| Tàu container, tàu lạnh | Linh kiện, thuốc và thực phẩm | Cẩu bờ, bãi container, ổ điện lạnh. Mất điện làm giảm hạn sử dụng |
| Tàu bồn | Nước, nhiên liệu và chất lỏng chuyên dụng | Cầu cảng và đường ống riêng theo loại hàng. Chặn đưa methane vào mạng nước |
| Tàu phá băng, tàu ngầm, tàu cứu nạn | Mở luồng băng, vận chuyển dưới biển và cứu hộ | Ụ kín, trạm áp suất, giới hạn độ sâu và dự báo băng |
| Tàu nghiên cứu, tuần tra và hộ tống | Dò luồng, bảo vệ tuyến và tiếp tế đảo | Bến bảo trì, ngân sách công, tầm hoạt động và quyền đi qua |

**Ba kiểu cảng.** Người dùng bãi container chữ nhật, cẩu giàn và ga đường sắt xuyên kho. Nymari dùng đầm đệm, cửa rễ co giãn và bến nổi chuyển hàng theo thủy triều. Kharuun dùng ụ khoét đá, cần trục đối trọng và tuyến ray thấp vào lò. Chuẩn container chung cho phép giao thương. Sinh vật sống và hàng đặc biệt cần mô-đun tương thích.

## 14 · Cổng dịch chuyển và thị trường

**Cổng dịch chuyển là công nghệ giả tưởng cuối game.** Cổng nội vùng vận chuyển người và kiện nhỏ giữa hai đô thị. Cổng quỹ đạo nhận container và tàu con thoi. Cổng liên sao nối hai hệ đã khảo sát. Nhiều cặp liên kết thành tuyến xuyên vùng sao. Mỗi loại có danh sách tải cho phép, khối lượng tối đa, năng lượng mỗi lượt, thời gian hồi, phí và quyền truy cập.

1. Đưa tàu tới đích trước, xây hai đầu, cấp điện, đồng bộ và chạy một chuyến kiểm tra. Cổng không tự khám phá hệ chưa tới.
2. Đặt chỗ theo khung giờ, giữ suất cho cứu nạn, xếp hàng theo hợp đồng rồi thứ tự đến. Mỗi lần đi chiếm công suất hai đầu. Phí thu một lần theo giao dịch.
3. Mất nguồn trước lúc đi thì hoàn chỗ và tính lại tuyến. Sau khi đã chuyển, hàng thuộc bộ đệm đầu nhận dù kho đầy. Không tạo bản sao và không làm biến mất hành khách khi lưu giữa chừng.
4. Cổng nhanh nhưng đắt và có giới hạn. Hàng nặng vẫn có lý do đi tàu. Khi cổng đóng, cho xem kho nào cạn trước, thuê tàu, đổi cặp cổng hoặc chấp nhận giao trễ.

### Từ nhà sản xuất đến người mua

- Mỗi địa phương có sản lượng, nhu cầu, tồn kho thật, đơn đã giữ chỗ và mục tiêu dự trữ. Giá tham chiếu tăng khi thiếu hàng và giảm khi dư, có giới hạn biến động mỗi kỳ. Hàng đang bay chỉ tính vào dự báo.
- Người chơi mở tuyến cố định hoặc đấu thầu từng chuyến, chọn kho, loại hàng, lịch, mức tải tối thiểu, hạn đến, hàng chiều về và dự trữ không được bán. Cho phép hợp đồng hành khách công ích dù doanh thu vé thấp.
- Giá giao đến kho bằng giá mua cộng cước vận tải, bốc dỡ, thuế, phí, bảo quản và tổn thất dự kiến. Lợi nhuận thực thu bằng doanh thu hàng đã nhận trừ chi phí thực. Phí nội bộ phải có khoản thu đối ứng khi tổng hợp toàn đế chế.
- So sánh tuyến rẻ nhất, nhanh nhất và ít rủi ro. Loại trước những tuyến không đủ tải, giấy phép, điều kiện sống hoặc kho lạnh. Tính thời gian chờ chuyến, xếp hàng, chuyển bến và thông quan.
- Giao diện cho xem bản đồ luồng người và hàng, chiều tuyến, hàng rỗng chiều về, thời gian cạn kho, giá tại nguồn và đích. Chọn cảnh báo để mở đúng bến đang nghẽn. Phân biệt thuế của chính quyền, lãi doanh nghiệp và chi tiêu hộ dân.

### Ví dụ đối chiếu một lô linh kiện

Một lô 100 kiện mua ở Industrial Zone giá 1.000 tín dụng, bán tại vùng sao khác được 2.400. Chi phí dưới đây tính cho cả lô một chiều, thời gian theo giờ chiến dịch và gồm chờ bến. Giả định không hao hụt, mọi điểm đã có quyền thông quan.

| Chặng | Phương tiện | Giờ | Tín dụng |
| --- | --- | --- | --- |
| Xưởng đến ga gom | Xe tải | 2 | 40 |
| Qua vùng tới Harbor | Tàu hàng | 6 | 60 |
| Qua đại dương đến lục địa có bệ phóng | Tàu container | 48 | 120 |
| Mặt đất lên quỹ đạo | Tàu con thoi | 4 | 180 |
| Quỹ đạo Trái Đất tới bến Sao Hỏa | Tàu liên hành tinh | 120 | 200 |
| Qua hệ trung chuyển tới vùng sao đích | Hai lượt cổng hoặc đoàn tàu đường dài | 8 hoặc 480 | 400 hoặc 160 |
| Từ cảng đích tới kho người mua | Tàu đổ bộ và xe tải | 6 | 100 |

Qua cổng mất 194 giờ, lãi 300. Đi tàu mất 666 giờ, lãi 540. Nếu hợp đồng phạt 400 khi quá 240 giờ, lãi của tuyến tàu giảm còn 140. Nếu chưa mở cổng, có thể thương lượng lại hạn giao. Đây là số giả lập để thử cơ chế, không phải thời gian bay thực.

## 15 · Lộ trình vận tải và kiểm thử

| Mốc | Tích hợp | Kiểm tra trước khi mở rộng |
| --- | --- | --- |
| P0–P1 | Nối xưởng, xe, đường sắt, cảng sông và phà. Một tuyến nhập hàng ngoài bản đồ có lịch và giá | Đóng cầu, thử chuyển sang phà. Xe, dân, tiền vé và kiện hàng không bị nhân đôi khi đổi phương tiện |
| P2–P3 | Tuyến bệ phóng tới Mặt Trăng và hàng hồi chuyến | Tạm ngừng bến nhận, lưu giữa chuyến, mở lại và dỡ hàng đúng một lần |
| P4 | Mở nhiều vùng, hai châu lục, đường biển, hàng không và tuyến Sao Hỏa | Bão đóng cảng, so sánh chuyển hàng lạnh sang máy bay với chờ tàu. Khu nội địa vẫn có giá và tồn kho riêng |
| P5 | Bến ba loài, giao dịch AI, quyền cư trú, hàng đặc chủng | Từ chối kiện không tương thích và đề xuất bến thay thế. Đối chiếu tiền thuế, phí và tài khoản hai bên |
| P6 | Nhiều hệ và vùng sao, cổng cặp, hiệp định và tự quản | Cắt đầu cổng khi đang xếp hàng, thử lịch cứu trợ và tuyến vòng. Đóng lớp hiển thị vẫn giữ đúng công suất và số dư |

Lưu hành trình dưới dạng chuỗi chặng có ID, lịch khởi hành, công suất còn trống, kho đệm, chủ sở hữu và trạng thái chuyển giao. Tính mạng liên vùng bằng lịch sự kiện. Chỉ mô phỏng chuyển động chi tiết của phương tiện gần camera. Ghi riêng lượng hàng tạo ra, tiêu thụ, hao hụt, đang đi và tồn cuối kỳ để đối chiếu.

**Đối chiếu khoa học.** [Các nhóm ngoại hành tinh của NASA](https://science.nasa.gov/exoplanets/planet-types/), [Sao Kim](https://science.nasa.gov/venus/facts/) và [Titan](https://science.nasa.gov/saturn/moons/titan/facts/) là nguồn tham khảo cho bối cảnh. Phân nhóm gameplay, sinh vật, kinh tế và công nghệ tương lai là đề xuất riêng của PixelCity.

