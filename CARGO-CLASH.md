# TERRA-FLUX: Tranh hàng

Bản đã duyệt lại từ tài liệu "CARGO CLASH", đối chiếu với code. **Trạng thái: bản thử đã chơi được, chưa có vật phẩm.** **Mọi con số là giá trị cho bản thử, chưa con số nào là chính thức.** Số nào qua chơi thử mà giữ lại thì ghi "đã chốt" ngay cạnh nó; đừng chỉnh chỉ vì một vài trận. Trong code, các số này là `HAUL` ở `shared/haul.ts`; máy lái ở `shared/haulbot.ts`, hình và tiếng ở `client/src/cargo.ts`, tìm đường của máy lái ở `shared/way.ts`. Hình từng sân là `YARDS` ở `shared/haul.ts`, cảnh ở `client/src/arena.ts`.

Hai đội lái xe tự do trong một sân mở, móc hàng ở giữa sân chở về kho mình. Hết giờ, đội nhiều điểm hơn thắng. Không có vòng đua, không có vạch đích.

## Những chỗ đã sửa so với bản đầu

| Bản đầu | Sửa thành | Vì sao |
|---|---|---|
| 5 phút, đạt 15 điểm là thắng sớm | 3 phút, không có thắng sớm | Tính thử: 15 điểm xong trong 20–35 giây |
| 6–10 kiện khắp sân | Số xe mỗi đội + 1, chỉ ở dải giữa sân | Nhiều hàng thì ai chở phần nấy, không cần tranh |
| Kiện nặng 5 điểm | 3 điểm | Tính thử: 5 điểm thì một nửa tổng điểm đến từ kiện nặng, hàng thường thành phụ |
| Hàng thường gần như không làm chậm xe | Mọi hàng đều làm chậm | Một chuyến chỉ 3 giây thì đối thủ không kịp cản |
| Móc kéo cướp được hàng của xe khác | Phải làm rơi rồi mới nhặt | Mục 1.1 và 5.2 của bản đầu nói ngược nhau |
| Dây kéo vật lý, có độ trễ, bị địa hình cản | Hàng bám cố định sau xe, phần lắc lư chỉ để nhìn | Dễ giật khi mạng chậm, dễ kẹt |
| Móc hàng có thể tốn Flux | Miễn phí | Hết Flux thì đứng cạnh hàng mà không nhặt được |
| Rơi khi va "đủ mạnh", đòn "hợp lệ" | Ngưỡng cụ thể ở mục Làm rơi hàng | Chưa thành luật thì chưa viết được |
| Hồi sinh, vùng bảo vệ gần kho | Bỏ ở bản đầu | Sân phẳng có rào kín, không có chỗ để rơi |
| Hòa: hiệp phụ, chưa chốt | Giao kiện tiếp theo thì thắng, tối đa 60 giây | Ngắn và dễ hiểu |
| Nút Ready, đổi phím, 3 mức độ khó của bot | Bỏ khỏi tài liệu này | Game chưa có; mỗi thứ là một việc riêng |
| Giữ chỗ 20–30 giây khi rớt mạng | 60 giây như hiện có | Không tạo hai luật khác nhau |
| 6 trạng thái hàng, mã phiên bản, cây hệ thống con | 3 trạng thái, nằm trong `World` | Máy chủ vốn gửi trọn trạng thái trận |
| Giai đoạn 1 là một xe chở một kiện | Giai đoạn 1 là 2v2 có bot, làm rơi và cướp được | Cái cần kiểm tra là có vui không, mà cái vui nằm ở tranh cướp |

## Trận đấu

- Đúng 2 đội: **Đội 2** (2v2), **Đội 3** (3v3), **Đội 4** (4v4). Không chơi Đơn lẻ.
- Đội 2 ở chế độ này là 4 xe, khác 8 xe ở các chế độ đua.
- Chủ phòng chọn kiểu đội. Phòng đang ở Đơn lẻ, hoặc đông hơn số chỗ, thì tự chuyển sang kiểu nhỏ nhất đủ chỗ:

  | Người thật | Kiểu nhỏ nhất | Máy lấp vào |
  |---|---|---|
  | 1 / 2 / 3 / 4 | 2v2 | 3 / 2 / 1 / 0 |
  | 5 / 6 | 3v3 | 1 / 0 |
  | 7 / 8 | 4v4 | 1 / 0 |

  Hai người bạn vẫn chọn được 4v4 với 6 máy.
- Người mới vào phòng được xếp vào đội đang ít người thật hơn, sau đó tự đổi chỗ được. Hai người muốn cùng đội đấu với máy thì chỉ cần đổi chỗ.
- Đang chọn Tranh hàng thì nút Đơn lẻ mờ đi. Đổi về chế độ đua thì Đội 2 lại có 8 chỗ.
- Bắt đầu trận thì máy tự ngồi vào mọi chỗ trống, nên hai đội luôn đủ xe.
- Chơi một mình: 2v2, một máy cùng đội và hai máy đối thủ; ô chọn số máy ở trang đầu ẩn đi.
- Người rời trận hoặc rớt mạng quá 60 giây: máy lái thay tới hết trận. Vào muộn thì ngồi xem như các chế độ khác.
- Trận dài 180 giây, đếm bằng tick của máy chủ từ lúc GO. Giao đúng tick cuối vẫn tính; sau đó thì không, kể cả hàng còn trên xe.
- Hòa: chơi tiếp trên sân đang có, hàng vẫn ra như thường, đội đầu tiên vượt lên là thắng. Quá 60 giây vẫn bằng thì hòa.
- Hai đội giao cùng một tick thì cộng cả hai rồi mới xét thắng, nên thứ tự xe không quyết định trận đấu.

### Thứ tự xử lý trong một tick

1. Xe chạy, móc và thả.
2. Va chạm và trúng đòn, rồi làm rơi hàng.
3. Xe **còn** chở hàng mà đang ở trong kho mình thì giao. Vừa rơi hàng ở bước 2 thì không được điểm.
4. Cộng điểm cả hai đội, rồi mới xét hết giờ và thắng thua.
5. Hàng rơi, hàng bỏ lâu và hàng mới về đúng chỗ.

## Sân

Có hai sân: **Sân kho hàng** (`san`) và **Cảng Container** (`cang`). Chủ phòng chọn ở ô bản đồ, hoặc để ngẫu nhiên; ngẫu nhiên thì không ra lại sân vừa chơi. Sân được nhớ riêng với bản đồ đua. Hai sân chỉ khác vật cản, cảnh và nhạc; cỡ sân, kho, điểm ra hàng, chỗ xuất phát và luật giống hệt nhau.

Sân phẳng 220 × 130 m, rào kín, đối xứng hai bên. Dài là trục nối hai kho.

Tọa độ tính bằng mét, gốc ở giữa sân. X là chiều dài, từ −110 tới 110; Z là chiều rộng, từ −65 tới 65 (trong code, Y là chiều cao).

| Vật | Tọa độ (X, Z) |
|---|---|
| Kho, bán kính 9 m | (±85, 0) |
| Sân kho hàng: 4 bồn cây tròn, bán kính 6 m | (±45, ±30) |
| Cảng Container: 8 dãy container 26 × 10 m, cao 1,7 m | (±41, ±12) và (±41, ±36) |
| 12 điểm ra hàng | X là −16, 0, 16; Z là −36, −12, 12, 36 |
| Xuất phát 2v2 | X ±70; Z là −4, 4 |
| Xuất phát 3v3 | X ±70; Z là −8, 0, 8 |
| Xuất phát 4v4 | X ±70; Z là −12, −4, 4, 12 |

- Hai đội quay mặt vào giữa sân.
- Sau kho còn 16 m trống để xe giao xong không đâm rào.
- Cảng có mỗi bên 5 lối về kho: lối giữa và hai lối cạnh rộng 14 m, hai lối sát rào rộng 24 m. Container thấp hơn camera để không che hàng.
- Vật cản cách điểm ra hàng và chỗ xuất phát hơn 6 m, cách nhau và cách rào ít nhất 14 m. Xe tì vào thì tự xoay dọc theo mặt vật, không kẹt.
- Chưa có dốc, cầu, vực.

### Thêm sân mới

1. Thêm mã vào `YARD_IDS` và tên vào `MAPS` ở `shared/maps.ts`, hình sân vào `YARDS` ở `shared/haul.ts`. Có vật cản tròn (`posts`) và chữ nhật (`stacks`); va chạm, chỗ hàng rơi, đường đi của máy lái, bản đồ nhỏ và ảnh chọn sân tự theo đó.
2. Thêm màu ở `client/src/themes.ts`, nhạc ở `client/src/music.ts`, cảnh riêng ở `client/src/arena.ts`.
3. `npm test` tự kiểm sân mới: đối xứng, khe đủ rộng, chỗ ra hàng thoáng, máy lái tới được mọi nơi và không kẹt.

Dự kiến tiếp theo: Trạm băng tuyết, Kho rừng nhiệt đới, Nhà máy Flux. Nhạc cho Kho rừng đã chọn là [Chee Zee Jungle](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100684), Kevin MacLeod, dài 2:42; giấy phép CC BY 4.0 nên **bắt buộc hiện dòng ghi công trong game**.

## Hàng

| | Thường | Nặng |
|---|---|---|
| Điểm | 1 | 3 |
| Tốc độ tối đa khi chở | 85% | 60% |
| Độ quay đầu xe | 100% | 85% |
| Số kiện cùng lúc | phần còn lại | tối đa 1 |

- **Tốc độ tối đa** = tốc độ tối đa bình thường hoặc khi Boost, nhân với phần trăm của hàng. Boost vẫn có tác dụng khi chở:

  | m/s | Không hàng | Thường | Nặng |
  |---|---|---|---|
  | Chạy thường | 30 | 25,5 | 18 |
  | Boost | 41 | 34,9 | 24,6 |

- **Độ quay đầu xe** là tốc độ xoay của xe, không phải góc bẻ lái tối đa.
- Mỗi xe chỉ chở một kiện. Không chuyển thẳng được cho đồng đội; phải thả ra để họ móc.
- Tổng số kiện luôn là số xe mỗi đội + 1, tính cả kiện nằm sân, đang chở và chờ ra.

### Ra hàng

- Đầu trận: mọi kiện là hàng thường, nằm ở các điểm X = 0 để hai đội cách đều. 4v4 có 5 kiện mà chỉ có 4 điểm như vậy, nên kiện thứ năm ra sau 4 giây.
- Giao xong thì bốc loại kiện mới ngay: chưa có kiện nặng nào (kể cả đang chờ ra) thì 25% là kiện nặng, còn lại là thường. Loại đã bốc thì không bốc lại.
- Giây thứ 3: chọn điểm và báo trước ở đó. Giây thứ 4: kiện hiện ra.
- Điểm hợp lệ là điểm không có kiện nào, kiện đang báo trước nào hay xe nào trong vòng 6 m. Chưa có điểm hợp lệ thì đợi. Đã báo trước thì giữ điểm đó, dù có xe chạy tới.
- Kiện nằm yên 15 giây không ai lấy thì biến mất rồi ra lại ở điểm khác như trên, **giữ nguyên loại**.

### Móc và thả

Phím móc là L, chuột phải, hoặc nút trên điện thoại. Việc sẽ làm được chốt **ngay lúc nhấn xuống** và giữ tới khi nhả, nên một lần nhấn không bao giờ làm hai việc.

| Lúc nhấn xuống | Kết quả |
|---|---|
| Đang chở, móc được chưa tới 0,3 giây | Không làm gì, để khỏi thả nhầm |
| Đang chở, đã quá 0,3 giây | Thả |
| Không chở, có hàng trong tầm | Móc kiện gần nhất, không tốn Flux, không phải giữ |
| Không chở, không có hàng trong tầm | Móc xe như cũ: giữ phím, tốn Flux |

- Điện thoại dùng cùng một nút, không cần phân biệt chạm với giữ: chạm vào là móc hàng, còn móc xe thì giữ.
- Trong tầm là cách tối đa 12 m trước đầu xe, theo góc móc xe hiện nay; hoặc cách tối đa 4 m ở bất kỳ phía nào, để chạy sát hàng thì luôn móc được.
- Hai xe móc cùng tick: xe gần hơn được; bằng nhau thì không ai được, bấm lại.
- Móc được hàng thì mất trạng thái miễn đòn sau khi trúng đòn; Khiên thì giữ nguyên. Không thì xe vừa trúng đòn nhặt lại hàng rồi chở gần tới kho mà không ai cản được.

### Làm rơi hàng

Hàng không bao giờ vỡ. Xe đang chở bị rơi hàng khi:

1. Va với **xe đối phương** khi tốc độ áp sát từ 12 m/s. Đây là chênh lệch tốc độ theo hướng va, code va chạm đang tính sẵn: hai xe chạy 15 và 14 m/s cùng hướng chỉ là 1 m/s, không rơi. Cả hai cùng chở thì cả hai cùng rơi.
2. Trúng đòn làm xe quay tròn: Gờ chắn, Vũng nhớt, Bóng nảy, Ong đuổi, Dậm đất. Sấm chỉ làm chậm, không làm rơi.
3. Tự thả.

Không làm rơi: va đồng đội, va rào, va khối cản, bị móc kéo, bị kho đối phương đẩy ra.

Khiên đỡ một lần, dù là va hay trúng đòn, rồi vỡ. Ngay sau đó xe được miễn cả hai trong 0,7 giây như hiện nay.

Hàng rơi văng 4 m theo hướng bị đẩy, luôn nằm trong sân, ngoài khối cản và ngoài hai kho. Xe vừa mất hàng chờ 1 giây mới móc lại được; xe khác móc được ngay.

### Giao

- Xe đang chở vào kho đội mình là được điểm, không cần dừng.
- Kho đối phương không nhận hàng và đẩy xe lạ ra ngoài, nên không ai đứng chặn trong kho được.

## Flux và vật phẩm

- Drift, Boost giữ nguyên. Va chạm vẫn nạp Flux như hiện nay.
- Phần tự hồi theo hạng đổi thành 2,5 mỗi giây cho mọi xe, vì không còn hạng.
- Móc, thả, giao hàng không cho Flux, nên không cày được.
- Luồng gió sau xe trước: tắt.

Vật phẩm **chưa có ở bản thử**, thêm ở giai đoạn 2. Hộp quà nằm ngoài dải hàng, hai bên đối xứng; mọi món ra đều nhau.

| Vật phẩm | Trong Tranh hàng |
|---|---|
| Bình phóng | Như cũ, vẫn chịu giới hạn tốc độ khi chở |
| Khiên | Như cũ, đỡ thêm cú va làm rơi hàng |
| Gờ chắn, Vũng nhớt | Như cũ, không đặt được trong kho |
| Bóng nảy | Bay thẳng theo đầu xe, nảy vào rào |
| Ong đuổi | Đuổi xe đối phương gần nhất phía trước, ưu tiên xe đang chở |
| Dậm đất | Như cũ |
| Sấm | Làm chậm các xe đối phương **đang chở hàng**, không làm rơi |

## Bot

- Chọn kiện theo điểm chia cho thời gian dự kiến, gồm chạy tới kiện và chở về kho với tốc độ khi chở. Hai bot cùng đội không nhắm một kiện.
- Đi theo đường ngắn nhất quanh vật cản và kho đối phương, kể cả khi đuổi xe khác.
- Đang chở thì về kho, lách xe đối phương.
- Thấy xe đối phương chở hàng ở gần thì một phần bot lao vào va; mỗi đội tối đa một nửa số xe làm việc này.
- Kẹt quá 1,5 giây thì lùi rồi quay đầu.
- Tay lái chênh nhau theo từng bot như hiện nay, không tăng tốc độ lén.

## Giao diện

- Thêm một thẻ trong bảng Chế độ. Ô bản đồ hiện sân đấu, bấm vào để chọn sân.
- Đầu trận: "Móc hàng ở giữa sân, chở về kho đội mình".
- HUD thay số vòng và hạng bằng điểm hai đội và đồng hồ.
- Mũi tên trên xe: chưa chở thì chỉ kiện gần nhất, đang chở thì chỉ kho. Kho có cột sáng màu đội.
- Kiện móc được thì sáng viền; nút móc đổi hình theo việc sẽ làm khi nhấn: móc hàng, thả, móc xe.
- Bản đồ nhỏ: kho, hàng, xe.
- Kết quả: điểm đội; từng người có số kiện đã giao, điểm mang về, số lần làm đối phương rơi hàng.

## Nhạc và tiếng động

| Lúc | Nhạc |
|---|---|
| Phòng chờ, đếm ngược | `playful` như hiện nay |
| Cả trận ở Cảng Container | [Buccaneer](https://pixabay.com/music/upbeat-buccaneer-swashbuckler-pirate-instrumental-high-seas-adventure-132858/), melodyayresgriffiths, dài 3:43, tự lặp; tệp `port.mp3` |
| Cả trận ở Sân kho hàng, cả hiệp phụ | [Cartoon Chase](https://pixabay.com/music/cartoons-cartoon-chase-295741/), Echo_Media, dài 2:06, tự lặp |
| Thắng / thua / hòa | `winner` / `vodevil` / `level` như hiện nay |

- **Nguồn phát (đã chốt):** tệp `client/public/music/cargo.mp3`, đưa lên Cloudflare cùng các bài khác, không stream từ Pixabay. Tệp không vào git. Thiếu tệp thì trận im nhạc, game vẫn chạy.
- Dự phòng nếu nghe không hợp: [Arcade Party](https://pixabay.com/music/video-games-arcade-party-173553/), Lesiakower, dài 2:06.
- **30 giây cuối:** vẫn bài đó, phát nhanh hơn khoảng 6% và giữ nguyên cao độ. Bài là một tệp liền nên không có lớp nhạc riêng để chồng thêm. Hiệp phụ giữ nhịp nhanh này.
- Không đổi nhạc khi giao hàng, bị cướp hay dẫn điểm.
- Độ to: đo bài mới rồi bù về mức chung với các bài kia, dùng nút nhạc tắt/nhỏ/vừa/to có sẵn. Không thêm thanh chỉnh riêng cho từng loại tiếng.
- Tiếng động tạo bằng mã như mọi tiếng khác trong game: móc hàng, thả, rơi, giao thường, giao nặng, còn 30 giây.
- Tiếng của xe mình luôn nghe rõ; của xe khác nhỏ dần theo khoảng cách. Đồng đội giao hàng có tiếng ngắn, đối phương giao chỉ nháy bảng điểm. Báo động chỉ kêu khi chính hàng của mình vừa bị đối phương nhặt mất.

## Kỹ thuật

- Mô phỏng xe hiện gắn chặt với đường đua: `place`, `fence`, `floor`, bốn vật phẩm và toàn bộ bot dùng tọa độ dọc đường `s`, `d`. Cần nhánh riêng cho sân mở, dùng chung phần lái, drift và va chạm xe. Đường đua không đổi kết quả.
- `World` thêm danh sách kiện (loại, trạng thái, vị trí, xe chở, giờ), điểm hai đội, giờ hết trận. Ba trạng thái: nằm sân, đang chở, chờ ra.
- **Máy người chơi đoán trước** việc móc và thả của chính mình. **Chỉ máy chủ** quyết định rơi hàng, giao hàng, điểm và hết trận; tiếng và hiệu ứng của chúng chờ tin máy chủ.
- Trường mới phải chịu được giá trị thiếu, vì ngay sau khi deploy có thể còn gặp máy chủ bản cũ.
- Dựng cảnh, bản đồ nhỏ và camera đang lấy từ đường đua, cần bản cho sân mở.

## Các giai đoạn

1. **Bản thử:** sân phẳng hình khối đơn giản, 2v2, hàng thường và nặng, móc, thả, rơi, cướp, giao, bot, đồng hồ, điểm, mũi tên, nhạc trận, tiếng móc, rơi, giao, bảng thắng thua đơn giản. Chưa có vật phẩm. Vào được từ đua một mình và phòng. **Đã làm**, kèm luôn 3v3, 4v4, bản đồ nhỏ, bảng kết quả từng người, chữ trên nút móc đổi theo việc sẽ làm.
2. **Đủ luật:** vật phẩm, chỉnh số theo kết quả chơi thử.
3. **Hoàn thiện:** cảnh đẹp, dốc và cầu, lõi Flux (điểm tính lại sau), thêm sân, vài kiện là con vật cần cứu.

Sau giai đoạn 1 chơi thử rồi mới quyết định có làm tiếp.

### Chơi thử thì nhìn gì

| Câu hỏi | Mong đợi | Lệch thì chỉnh |
|---|---|---|
| Mỗi đội được bao nhiêu điểm một phút ở 2v2? | 7–12 | Số kiện, tốc độ khi chở |
| Một chuyến chở mất bao lâu? | 4–7 giây | Độ dài sân, tốc độ khi chở |
| Hàng rơi bao nhiêu lần một phút ở 2v2? | 2–6 | Ngưỡng va 12 m/s |
| Người mới có tự hiểu phải làm gì? | Giao được kiện đầu trong 30 giây | Mũi tên, dòng nhắc |

### Kiểm thử tự động

Hàng và điểm:
- Hai xe móc cùng một kiện: chỉ một xe được. Một kiện không được tính điểm hai lần.
- Tổng số kiện không đổi trong cả trận, không bao giờ có hai kiện nặng, kể cả khi một kiện đang chờ ra.
- Mọi điểm ra hàng bị chiếm: kiện đợi, giữ nguyên loại.
- Hàng rơi sát rào, sát khối cản, trong kho: vẫn nằm chỗ móc được.

Rơi và giao:
- Va ở ngay dưới và ngay trên 12 m/s; hai xe cùng chở va nhau; hai xe chạy nhanh cùng hướng chạm nhẹ.
- Rơi hàng đúng tick vào kho: không được điểm. Chở vào kho đối phương: không điểm, không rơi.
- Hai đội giao cùng tick; giao đúng tick cuối và tick ngay sau; hòa quá 60 giây.
- Đổi thứ tự xe trong `World` không làm đổi kết quả của các trường hợp trên.

Phím móc:
- Một lần nhấn không vừa móc hàng vừa móc xe; nhấn lại trong 0,3 giây không thả.

Cả trận:
- 4 xe cùng vào kho mình: không kẹt.
- Hai bot cùng đội không nhắm một kiện. Bot khác đội thì được tranh nhau.
- Máy lái thay người rời trận: hàng đang chở và điểm đội giữ nguyên.
- Toàn máy đấu máy ở 2v2, 3v3, 4v4: đội nào cũng có điểm, không xe nào kẹt, hai bên thắng xấp xỉ nhau qua nhiều trận.
- Các bài kiểm tra của Đua thường, Giải đấu, Loại dần vẫn qua.

## Máy đấu máy trong game thật

Đo bằng luật và máy lái thật, 40 trận 2v2, 24 trận 3v3, 24 trận 4v4 mỗi sân. Người thật chơi sẽ khác.

| | Điểm mỗi đội một phút | Một chuyến | Rơi một phút | Kiện nặng góp |
|---|---|---|---|---|
| Sân kho hàng 2v2 | 10,5 | 4,5 giây | 2,5 | 37% điểm |
| Sân kho hàng 3v3 | 14,1 | 4,3 giây | 4,8 | 31% điểm |
| Sân kho hàng 4v4 | 16,9 | 4,2 giây | 8,4 | 28% điểm |
| Cảng 2v2 | 8,8 | 5,2 giây | 3,3 | 36% điểm |
| Cảng 3v3 | 11,7 | 5,2 giây | 5,8 | 29% điểm |
| Cảng 4v4 | 14,2 | 5,0 giây | 9,3 | 28% điểm |

Hai bên cân nhau: 200 trận 2v2 với tay lái ngang nhau, đội xanh thắng 113 ở Sân kho hàng và 99 ở Cảng. Ở Cảng, máy chở hàng qua lối giữa 40%, hai lối cạnh 44%, hai lối sát rào 16%.

## Các con số lấy từ đâu

Từ một mô hình tính nhanh dùng tốc độ, gia tốc, phanh và độ quay thật của xe, 40–60 trận mỗi cấu hình. Mô hình tự nhặt hàng khi tới gần 5 m, và **không có** khối cản, vật phẩm, Boost; máy lái không mắc lỗi, nên trận thật có thể khác.

| | Điểm mỗi đội một phút | Một chuyến | Rơi một phút |
|---|---|---|---|
| Bố cục cũ (160 × 110 m, nhiều hàng), 2v2 | 22 | 3 giây | 5 |
| Bố cục cũ, 4v4 | 38 | 3 giây | 16 |
| Bản này, 2v2 | 12 | 4,2 giây | 4 |
| Bản này, 4v4 | 18 | 4,3 giây | 12 |

Hai dòng "Bố cục cũ" tính kiện nặng 5 điểm và ngưỡng va 8 m/s; hai dòng "Bản này" tính 3 điểm và 12 m/s. Kiện nặng góp khoảng một phần ba tổng điểm, cuối trận hai đội chênh nhau trung bình 7–9 điểm. 4v4 rơi hàng dày, có thể hơi loạn, cần để ý ở giai đoạn 2.
