# PixelCity · 100 kiến trúc mới để duyệt

**Đã triển khai 100 mẫu voxel đầu tiên trong game.** Vào công cụ Buildings để lọc theo chức năng, tìm tên hoặc mã 001–100, xem hình khối thật và đặt từng công trình trên ô xây dựng hợp lệ.

Danh mục có 137 mục gồm 100 thiết kế mới, 28 kiến trúc cũ, 7 mẫu dịch vụ chuyên dụng đã có trong hệ thống và 2 mẫu địa hình dành cho Sandbox. Thiết kế có mã ổn định, trích vai trò từ hệ thống xây dựng Rust và giữ nguyên khi lưu/tải thành phố. Mẫu lớn được thu nhỏ đồng tỷ lệ vào một lô để giữ nguyên nền đường và ranh giới xây dựng.

**Lượt chỉnh hình học:** 90 mẫu đã được thiết kế lại với tiết diện tam giác, ngũ giác, lục giác, bát giác, khối xoắn, đường cong, mái vòm, cầu và vòng xuyến. Công trình Tổ Ong gồm các mô-đun lục giác, trường Bản Mạch có lõi bát giác, tháp hội tụ có tiết diện xoắn và chợ Đồng Hồ Cát có hai phần thu hẹp ở giữa. Những ý tưởng có hình hộp chủ đạo như phố container, bàn cờ và nhà sân trong vẫn giữ hình khối phù hợp với mô tả gốc.

Các bảng dưới đây lưu ý tưởng gốc về kích thước, hình dáng và chuyển động. Phiên bản hiện tại triển khai mô hình tĩnh. Các ga, cầu, bến phà, hầm và kiến trúc nổi có hình khối riêng, sử dụng vai trò công trình đang được mô phỏng trong game; các tuyến hoặc cơ chế giao thông mới và chuyển động riêng cần triển khai về sau.

[Mở bảng lọc và chọn mẫu](KIENTRUC_100.html) · [Kế hoạch game](../PIXEL_CITY_PLAN.md)

## Đề xuất chọn trước 12 mẫu

| Cảnh | Mã | Cách bố trí |
|---|---|---|
| Trung tâm tài chính | 001, 012, 016 | Đặt Nhật Thực ở cuối đại lộ. Cho hai siêu khối ở hai khu phố khác nhau, chừa khoảng trống nhìn qua khe tháp. |
| Bờ sông | 022, 026, 044 | Nhà hát quay về sông, vòm đánh dấu cửa vịnh, cầu ba ngả nằm ở điểm phân nhánh khác. |
| Tầng trời | 031, 034, 038 | Đảo trên hồ, bến tàu trên trục bay, vệ tinh ở xa. Không xếp chồng cả ba. |
| Đời sống dưới phố | 051, 061, 094 | Nhà ống tạo nền thấp phía trước hai điểm tụ tập, giữ lối đi bộ từ ga ra quảng trường. |

## Cách đọc và nguyên tắc bố trí đề xuất

- Kích thước theo ô mặt đất, một ô rộng 50 đơn vị. H là độ cao đỉnh dự kiến theo đơn vị game. Với mẫu bay, khoảng H ghi đáy–đỉnh và số ô là vùng chiếu cần giữ thông thoáng.
- Bản đồ nhỏ nên chọn một cảnh chủ đạo và vài mẫu bổ trợ. Mỗi siêu công trình chỉ xuất hiện một lần trên bản 12×12. Tránh hai mẫu cùng đường nét đứng kề nhau hoặc thẳng hàng theo góc camera.
- Nhận diện bằng đường nét ngay cả khi tắt hologram. Ưu tiên ba lớp thấp, trung và cao. Chừa hướng nhìn ra sân ga, nút giao và sông. Biển nằm trên mặt thấy được, tránh lặp cùng nội dung trong một khung.
- Tổ hợp lớn dùng chung đế, lối vào, chọn, khóa và hoàn tác. Từ 3 ô mỗi chiều cần thêm cơ chế giữ đất, đường xuyên hoặc cầu vượt để không cắt đường hiện hữu. Giữ lô khóa và file lưu cũ.
- Kiến trúc nổi cần vùng trống theo cả ba chiều, bóng trên mặt đất, đèn dưới bụng và điểm neo hoặc lực nâng nhìn thấy được. Tránh đường bay, đường ray, tháp và mặt cầu. Công trình ven sông phải giữ dòng chảy.
- Các mẫu trên 168 đơn vị cần mở rộng giới hạn dựng hình và kiểm tra cắt đỉnh khi kéo camera. Mỏ sâu, hầm và công trình chìm cần hỗ trợ địa hình bên dưới mặt đất. Các chức năng vận tải mới cần kế hoạch mô phỏng riêng.

## Trình tự sau khi được duyệt

1. Chọn mã và duyệt hình khối theo góc camera game, có mốc so với người, tàu và lô 1×1.
2. Dựng thử một cảnh nhỏ, so sánh ngày, hoàng hôn, đêm và góc thu xa. Kiểm tra độ lặp trước khi bổ sung chi tiết.
3. Kiểm tra lối đi, vùng chiếm chỗ, bóng, khóa, lưu, tải lại, hoàn tác và chi phí vẽ trên bản đồ nhỏ và lớn. Sau đó mới mở rộng theo nhóm.

## 1. Tháp và văn phòng

| Mã | Mẫu | Ô | H | Hình dáng và chuyển động đề xuất | Nơi đặt |
|---|---|---|---|---|---|
| 001 | Tháp Nhật Thực | 2×2 | 205 | Hai lưỡi thép ôm khoảng trống tròn, vành sáng khuyết dần theo giờ. | Trục nhìn cuối đại lộ |
| 002 | Cột Mưa | 1×2 | 148 | Ba vách kính lệch nhau hứng nước từ mái, đổ thành hai rèm nước xuống hồ. | Bờ kênh |
| 003 | Hải đăng tầng mây | 1×1 | 176 | Trục bê tông mảnh đội lăng kính tam giác, quét ánh sáng ngang tầng mây. | Cửa cảng |
| 004 | Tháp Địa Tầng | 2×2 | 132 | Các phiến đá đen tách lớp, khe đỏ sâu chạy chéo từ chân tới đỉnh. | Khu tài chính |
| 005 | Văn phòng Cánh Quạt | 2×1 | 120 | Năm cánh văn phòng bung dần quanh một bản lề lớn, mái ngoài phủ pin. | Phía tây quảng trường |
| 006 | Tháp Dải Lụa | 1×2 | 165 | Dải phố trắng quấn quanh lõi tối thành đường dốc liên tục, đỉnh xòe thành sân ngắm. | Quận thiết kế |
| 007 | Khối Cân Bằng | 2×2 | 158 | Hai khối hộp lệch tâm đặt trên trụ chữ Y, đối trọng treo lộ ra giữa hai nhánh. | Quận doanh nghiệp |
| 008 | Tháp Phím Đàn | 2×1 | 118 | Chín thanh đứng cao thấp khác nhau, cửa sổ sáng theo nhịp từ trái sang phải. | Phố âm nhạc |
| 009 | Tháp Kim Cương Rỗng | 2×2 | 184 | Bốn cạnh nghiêng tạo hình thoi, giữa treo phòng họp kính màu hổ phách. | Đảo thương mại |
| 010 | Tổng đài Sao Bắc | 1×1 | 150 | Thân lục giác thon, đỉnh tách thành chùm ăng-ten như chòm sao. | Đồi viễn thông |

## 2. Siêu khối đô thị

| Mã | Mẫu | Ô | H | Hình dáng và chuyển động đề xuất | Nơi đặt |
|---|---|---|---|---|---|
| 011 | Thành phố trong tường | 4×2 | 156 | Một bức tường nhà ở dài có ba khe phố xuyên chân và sân trường trên mái. | Vành đai dân cư |
| 012 | Kim tự tháp ngược | 3×3 | 142 | Tầng trên mở rộng như phễu, đáy hẹp dành chỗ cho chợ đêm và giếng sáng. | Quảng trường trung tâm |
| 013 | Thư viện Hẻm Sâu | 2×3 | 96 | Hai vách giá sách khổng lồ kẹp hẻm đọc sách, thang kính chạy dọc khe giữa. | Khu đại học |
| 014 | Pháo đài bánh xe | 3×3 | 112 | Mặt bằng bát giác có tám tháp góc, sân giữa chứa trạm tiếp tế xoay. | Khu hậu cần |
| 015 | Dinh Hội Đồng | 3×2 | 82 | Khán phòng hình quạt nhô khỏi bậc thềm lớn, mặt tiền hiện kết quả biểu quyết. | Quận hành chính |
| 016 | Tổ hợp Trục Nổi | 2×3 | 174 | Bốn lõi thang đỡ ba phố ngang ở các cao độ khác nhau, khoảng giữa để trống. | Cạnh ga liên vùng |
| 017 | Nhà máy thẳng đứng | 2×2 | 140 | Sàn sản xuất xếp như ngăn kéo, cẩu hàng chạy trên ray bên ngoài mặt đứng. | Vành đai nhà máy |
| 018 | Thành bậc thang | 4×3 | 116 | Sườn nhà liên tục lên dốc từ mặt nước, phố đi bộ cắt ngang mỗi bậc. | Bờ sông rộng |
| 019 | Khối Tổ Ong | 3×2 | 102 | Các ống lục giác xuyên ngang để lộ sân chung sâu, vài ống phát sáng như đèn lồng. | Khu ở đông dân |
| 020 | Vườn Khe Trời | 3×3 | 128 | Khối vuông khoét khe chữ S từ mái tới sân, cây lớn bắc qua hai bờ khe. | Quận sinh thái |

## 3. Vòm, mái và cổng

| Mã | Mẫu | Ô | H | Hình dáng và chuyển động đề xuất | Nơi đặt |
|---|---|---|---|---|---|
| 021 | Vòm Sứa | 2×2 | 62 | Mái bán cầu trong có gân tỏa tia, các dải đèn mềm rủ quanh mép. | Chợ hải sản |
| 022 | Nhà hát Vỏ Ốc | 3×2 | 72 | Mái cuộn xoắn mở miệng về phía khán đài nước, đèn chạy dọc đường cuộn. | Khúc sông cong |
| 023 | Vòm Sao Băng | 2×2 | 58 | Lưới tam giác bao bầu trời nhân tạo, vệt sáng chạy chéo qua các ô kính. | Khu thiên văn |
| 024 | Chợ Bảy Nhịp | 3×1 | 38 | Bảy vòm cuốn nối nhau, cửa mái kính màu đổ bóng thành sọc trên lối chợ. | Dưới cụm văn phòng |
| 025 | Cầu Nguyện Ánh Sáng | 1×2 | 86 | Chuỗi vòm nhọn thu dần về khe sáng dọc, tường ngoài bằng kính mờ. | Khu yên tĩnh |
| 026 | Cổng Thủy Triều | 3×1 | 92 | Một vòm thép bất đối xứng vượt hai bờ, bên trong hiện mực nước bằng vạch sáng. | Cửa vịnh |
| 027 | Vườn Ba Bong Bóng | 3×2 | 54 | Ba mái cầu kích thước khác nhau giao nhau quanh một thác nước nhỏ. | Công viên thực vật |
| 028 | Nhà ga Cánh Dơi | 3×2 | 64 | Hai vòm màng căng võng xuống giữa, đầu cánh nhọn vươn qua sân đón. | Ga phía nam |
| 029 | Vòm Trống Đồng | 2×2 | 51 | Mái tròn hơi dẹt, nhiều vòng hoa văn hình học phát sáng hướng tâm. | Quảng trường lễ hội |
| 030 | Mái Tuyết Nhân Tạo | 2×3 | 76 | Nửa ống kính trượt dài theo sườn dốc, đầu cao mở thành cửa hút gió. | Khu giải trí |

## 4. Kiến trúc lơ lửng

| Mã | Mẫu | Ô | H | Hình dáng và chuyển động đề xuất | Nơi đặt |
|---|---|---|---|---|---|
| 031 | Đảo Lộn Ngược | 2×2 | 94–156 | Mỏm đá lơ lửng có rễ và thác nước rơi xuống bể hứng, trên đỉnh là vườn. | Trên hồ nhân tạo |
| 032 | Chợ Đèn Trời | 3×1 | 62–98 | Sáu khinh khí cầu neo vào sàn chợ treo, cầu dây nối từng quầy hàng. | Dọc bờ cảng |
| 033 | Khách sạn Mặt Trăng | 2×2 | 128–188 | Khối lưỡi liềm nổi dựng đứng, dãy phòng nhìn xuống thành phố từ mép trong. | Trên vịnh |
| 034 | Bến tàu Con Thoi | 3×2 | 106–138 | Sàn tam giác treo bằng ba cụm động cơ, có hốc đón tàu dưới bụng. | Hành lang hàng không |
| 035 | Tu viện Lơ Lửng | 1×1 | 74–115 | Các phiến đá tách rời nâng điện thờ nhỏ, chuông treo dưới đáy từng phiến. | Trên vườn tĩnh |
| 036 | Phòng hòa nhạc Không Trọng Lực | 2×2 | 80–137 | Khối cầu tách đôi, sân khấu tròn trôi giữa hai bán cầu phát sáng. | Trên quảng trường nhạc |
| 037 | Trạm lọc mây | 2×1 | 155–198 | Hai phễu hút sương đối đầu, nước ngưng tụ chảy theo dây dẫn xuống bồn. | Trên khu công nghiệp |
| 038 | Vệ tinh Mắt Bão | 1×1 | 168–210 | Con mắt cơ khí lơ lửng với ba khung quay vuông góc và đồng tử quét chậm. | Rìa thành phố |
| 039 | Nhà nổi Bầy Chim | 2×2 | 70–124 | Cụm năm căn nhà cánh tam giác giữ đội hình chữ V, cầu gập nối vào trụ neo. | Trên khu ở |
| 040 | Mỏ neo Thiên Đỉnh | 2×2 | 102–194 | Lăng trụ đen treo ngược, ba cáp sáng căng xuống sân neo hình sao. | Trên đảo đá |

## 5. Ga, cầu và giao thông

| Mã | Mẫu | Ô | H | Hình dáng và chuyển động đề xuất | Nơi đặt |
|---|---|---|---|---|---|
| 041 | Ga Đổi Tầng | 3×3 | 94 | Ba sân ga giao vuông góc quanh giếng thang kính, thấy dòng người đi từng tầng. | Nút đổi tuyến |
| 042 | Ga Đồng Hồ | 2×1 | 69 | Mặt đồng hồ xuyên thấu treo trong khung tròn ngay trên mái sân ga. | Ga phố cũ |
| 043 | Bến xe Xoắn Ốc | 2×2 | 56 | Một đường dốc xoắn quanh giếng trời, tầng đón và trả khách tách biệt. | Đầu cao tốc |
| 044 | Cầu Ba Ngả | 3×3 | 46 | Cầu chữ Y neo vào tháp giữa sông, ba nhánh mở ra ba bến khác nhau. | Ngã ba sông |
| 045 | Cầu phố đêm | 3×1 | 35 | Hai dãy cửa hàng chạy dọc cầu, mái kính che làn đi bộ ở giữa. | Kênh trung tâm |
| 046 | Trạm cáp treo | 1×2 | 83 | Bánh đà đỏ lớn lộ trên đỉnh, cabin nhỏ xếp hàng qua cửa hẹp. | Sườn dốc |
| 047 | Thang phố đứng | 1×1 | 91 | Thang lồng kính ghép vào chân cầu tầng cao, chiếu nghỉ vươn ra như ban công. | Giữa hai tầng phố |
| 048 | Ụ tàu bay | 4×2 | 88 | Hai hàm cửa kho mở theo chiều ngang, cánh tàu và cẩu trục lộ bên trong. | Sân bay ngoài đô thị |
| 049 | Trạm sạc Vây Cá | 2×1 | 32 | Các bản cực nghiêng như vây, màu chân cột thể hiện tình trạng sạc. | Trạm nghỉ cao tốc |
| 050 | Hầm xuyên sông | 2×1 | 27 | Cửa hầm gập khúc chìm xuống nước, có vòng chỉ hướng và quạt thông gió lớn. | Hai bờ đối diện |

## 6. Nhà ở và phố nhỏ

| Mã | Mẫu | Ô | H | Hình dáng và chuyển động đề xuất | Nơi đặt |
|---|---|---|---|---|---|
| 051 | Nhà ống xếp quạt | 1×1 | 42 | Năm căn hẹp xoay nhẹ quanh sân chung, ban công bậc thấp che hàng quán. | Hẻm thương mại |
| 052 | Chung cư Giếng Trời | 2×2 | 87 | Khối nhà hình chữ U có sân giếng, thang ngoài sơn màu và dây phơi bắc ngang. | Khu công nhân |
| 053 | Phố Container | 2×1 | 36 | Thùng hàng cải tạo xếp so le, thang thép vàng chạy zíc zắc trước cửa. | Bến hàng |
| 054 | Nhà Cây đô thị | 1×1 | 59 | Một lõi như thân cây đỡ các căn phòng trên nhánh, cầu thang ôm thân. | Vườn cộng đồng |
| 055 | Nhà trọ Đèn Lồng | 1×1 | 48 | Ban công tròn lệch tầng được bọc rèm đỏ bán trong, tầng trệt có tiệm ăn. | Phố đêm |
| 056 | Khu nhà sân trong | 2×2 | 28 | Bốn dãy mái ngói dốc ôm hồ vuông, có lối đi xuyên các góc. | Phố di sản |
| 057 | Tháp Ký Túc | 1×2 | 77 | Hai dãy phòng mảnh nối bằng bậc thang ngoài trời dạng đàn xếp. | Sau đại học |
| 058 | Căn hộ đường ray cũ | 3×1 | 33 | Toa xe cũ cải tạo thành phòng ở trên bệ ray, sân nhỏ nằm giữa các toa. | Ga đã dừng hoạt động |
| 059 | Nhà trú bụi | 1×1 | 22 | Khối thấp nửa chìm dưới đất, lối vào hai lớp và ống lọc gió lớn trên mái. | Ngoại vi sa mạc |
| 060 | Biệt thự hồ treo | 2×1 | 52 | Khối kính nhô khỏi đế đá, bể bơi đáy trong vươn ra trên sân. | Sườn bờ cao |

## 7. Văn hóa và dịch vụ

| Mã | Mẫu | Ô | H | Hình dáng và chuyển động đề xuất | Nơi đặt |
|---|---|---|---|---|---|
| 061 | Rạp Hologram | 2×2 | 67 | Bốn máy chiếu dựng một sinh vật ánh sáng nguyên bản trên sân khấu trống. | Phố giải trí |
| 062 | Bảo tàng Khối Vỡ | 2×2 | 63 | Bảy mảnh đa diện chĩa về các hướng, hành lang trong suốt khâu các mảnh lại. | Quận nghệ thuật |
| 063 | Đại học Bản Mạch | 3×2 | 57 | Các phòng học hình chip nối bằng hành lang phát sáng như mạch in. | Gần ga sinh viên |
| 064 | Bệnh viện Chữ Thập | 2×2 | 84 | Bốn cánh bệnh phòng nối lõi cấp cứu, sân đáp có đèn hiệu và thang ngoài. | Gần đại lộ |
| 065 | Nhà tắm Khoáng Nhiệt | 2×1 | 31 | Mái răng cưa để lộ các bể ngoài trời nghi ngút hơi và đường ống đồng. | Khu suối nóng |
| 066 | Tòa án Cán Cân | 2×2 | 78 | Hai phòng xử án hình đĩa treo hai đầu dầm, thềm vào rộng ở giữa. | Quảng trường luật |
| 067 | Rạp phim xếp lớp | 1×2 | 46 | Ba hộp chiếu phim lệch góc, mặt dưới mỗi hộp là một bảng phim ngang. | Phố mua sắm |
| 068 | Sân đua trên mái | 3×2 | 48 | Đường đua số tám vượt nhau trên mái, khán đài men theo hai khúc cua. | Khu thể thao |
| 069 | Chợ Đồng Hồ Cát | 2×2 | 73 | Hai nón lưới chạm cổ, quầy hàng bám theo vành, hạt sáng rơi giữa lõi. | Phố giao dịch |
| 070 | Đài phát thanh sóng âm | 1×1 | 97 | Các đĩa phát thanh lõm quay ra nhiều phía, vạch âm lượng chạy trên thân trụ. | Đầu phố truyền thông |

## 8. Công nghiệp và năng lượng

| Mã | Mẫu | Ô | H | Hình dáng và chuyển động đề xuất | Nơi đặt |
|---|---|---|---|---|---|
| 071 | Viện Tảo Quang | 2×1 | 47 | Dãy ống tảo xanh lớn sủi bọt, cầu bảo trì bao quanh từng bồn. | Cạnh nhà máy nước |
| 072 | Lò nhiệt Mặt Trời | 3×3 | 104 | Hàng gương tạo vòng cung chiếu vào tháp hấp thụ có đầu trắng rực. | Ngoài khu dân cư |
| 073 | Xưởng Robot chân nhện | 2×2 | 68 | Sáu chân cần cẩu gập quanh dây chuyền lắp ráp để hở ở giữa. | Khu chế tạo |
| 074 | Trung tâm dữ liệu băng | 2×3 | 71 | Các phiến máy chủ xanh lạnh nhô khỏi hồ giải nhiệt, chân có hơi nước. | Hồ làm mát |
| 075 | Tháp Tích Điện | 1×2 | 86 | Ba cuộn dây đồng phình giữa, tia điện ngắn nhảy trong khoang kính. | Cạnh trạm điện |
| 076 | Mỏ tầng sâu | 3×3 | 24 | Các vòng khai thác hạ dần xuống hố, băng chuyền đưa khoáng lên miệng mỏ. | Rìa địa hình đá |
| 077 | Vườn turbine | 2×2 | 81 | Các turbine trục đứng hình cánh xoắn cao thấp xoay độc lập trên thềm. | Hành lang gió |
| 078 | Kho Nhiên Liệu | 2×1 | 39 | Ba bình cầu trắng trên chân chữ X, ống đỏ nối tới trạm bơm thấp. | Cảng hàng hóa |
| 079 | Nhà tái chế Vòng Kín | 2×2 | 55 | Băng chuyền hình móng ngựa đi qua máy ép, khối vật liệu xếp ở sân sau. | Khu thu hồi |
| 080 | Tháp Phóng Từ | 2×2 | 196 | Hai ray dựng nghiêng kẹp khoang phóng, đèn đếm ngược chạy từ đáy lên. | Vùng cấm bay ngoài đô thị |

## 9. Mặt nước và thiên nhiên

| Mã | Mẫu | Ô | H | Hình dáng và chuyển động đề xuất | Nơi đặt |
|---|---|---|---|---|---|
| 081 | Nhà thuyền nổi | 1×2 | 21 | Các căn cabin gỗ trên phao nâng hạ theo nước, nối bờ bằng cầu bản lề. | Nhánh sông nhỏ |
| 082 | Bến phà Cánh Sen | 2×1 | 34 | Bốn mái cánh sen phủ cầu dẫn, phao chỉ lối bám theo mép nước. | Cặp bến hai bờ |
| 083 | Công viên ngập nước | 3×2 | 18 | Lối gỗ uốn chữ S qua đầm cạn, chòi quan sát nhô giữa đám lau. | Vùng ngã sông |
| 084 | Đập bậc thác | 3×1 | 44 | Ba cửa xả lệch cao độ tạo màn nước nhiều tầng, lối đi bộ trên đỉnh. | Đoạn sông thắt |
| 085 | Thủy cung dưới cầu | 2×1 | 26 | Ống kính xanh chìm một phần dưới nước, vây cá chiếu bóng lên mặt lát. | Dưới cầu cao |
| 086 | Nông trại trên phao | 2×2 | 29 | Bè trồng cây hình cánh hoa xoay quanh kho trung tâm, kênh nhỏ giữa các bè. | Hồ nội đô |
| 087 | Vườn Thẳng Đứng | 1×2 | 94 | Vách trồng cây nhiều màu, sàn chăm sóc treo chạy lên xuống bên ngoài. | Đầu khu ở |
| 088 | Đồi nhân tạo | 3×3 | 49 | Mái cỏ phủ cả khu kỹ thuật, lối dốc vòng lên đài nhìn và cửa hang kính. | Vành đai công viên |
| 089 | Trạm nghiên cứu san hô | 2×2 | 37 | Các nhánh ống trắng như san hô đội phòng kính tròn, chân cắm xuống nước. | Vịnh nông |
| 090 | Đền trên đảo | 2×2 | 58 | Mái cong hai lớp và tháp hương mảnh, đường đá chỉ lộ khi nước thấp. | Đảo giữa dòng |

## 10. Biểu tượng và không gian công cộng

| Mã | Mẫu | Ô | H | Hình dáng và chuyển động đề xuất | Nơi đặt |
|---|---|---|---|---|---|
| 091 | Cây Thời Gian | 1×1 | 54 | Cành kim loại mang các mặt đồng hồ nhỏ, lá đổi màu theo buổi. | Sảnh ra ga |
| 092 | Cổng Mã Vạch | 2×1 | 42 | Các thanh sáng rời ghép thành biểu tượng khi nhìn theo trục phố. | Lối vào chợ |
| 093 | Tượng Người Giữ Lửa | 1×1 | 68 | Tượng robot thợ máy quỳ một gối nâng lò sáng trong hai bàn tay. | Quảng trường nhà máy |
| 094 | Đài phun Hình Xuyến | 2×2 | 32 | Vòng thép nghiêng phun nước vào lòng chảo, sương nước hứng hình chiếu. | Sân trung tâm |
| 095 | Vườn Gương | 2×1 | 23 | Những trụ gương vát cao thấp ghép thành mê cung, lối thoát có đèn sàn. | Phố thời trang |
| 096 | Cột chỉ đường đa tầng | 1×1 | 48 | Các mũi tên lớn ở nhiều cao độ chỉ đúng hướng ga, bến và quảng trường. | Nút giao đông người |
| 097 | Tháp chuông gió | 1×1 | 62 | Dàn ống dài treo lệch trên khung tam giác, từng ống sáng theo gió. | Ven đê |
| 098 | Quảng trường Bàn Cờ | 2×2 | 14 | Nền ô vuông biến thành ghế và bục sân khấu khi có sự kiện. | Khu sinh viên |
| 099 | Hành lang sao | 1×3 | 26 | Hàng khung vuông xoay dần tạo đường hầm thị giác, đèn dẫn theo người đi. | Lối đi bộ giữa ga và phố |
| 100 | Cổng Bình Minh | 3×1 | 74 | Hai cánh thép gập mở để ánh mặt trời lọt qua khe chính giữa mỗi sáng. | Cửa ngõ phía đông |
