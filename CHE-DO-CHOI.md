# TERRA-FLUX: các chế độ chơi

Bản đã duyệt lại từ tài liệu "Grand Prix & Elimination Race", đối chiếu với code. Luật đua thường không đổi.

Hai thứ độc lập, ghép tự do với nhau:

- **Chế độ** (`Rule`): luật thắng thua. Đua thường, Giải đấu, Loại dần, Tranh hàng.
- **Kiểu chia đội** (`Mode`): Đơn lẻ, Đội 2 (tối đa 4 đội), Đội 3, Đội 4.

## Những chỗ đã sửa so với bản đầu

| Bản đầu | Sửa thành | Vì sao |
|---|---|---|
| Người chơi bấm Ready | Bỏ; chủ phòng bắt đầu, nghỉ giữa chặng có đồng hồ | Game không có Ready; một người treo máy sẽ chặn cả giải |
| Đội 2 là 2v2 | 2 tới 4 đội, mỗi đội 2 xe | Game đã cho 8 xe ở Đội 2 |
| Giữ chỗ 20–30 giây khi rớt mạng | 60 giây như hiện có | Không tạo hai luật khác nhau |
| Lưu điểm bền vững | Giữ trong bộ nhớ của phòng | Mọi phòng đều sống trong bộ nhớ; máy chủ khởi động lại thì giải mất, giống phòng thường |
| Hòa điểm: xét hạng cao nhất, rồi số lần nhất, nhì, ba… rồi đồng hạng hoặc đua thêm | Số lần nhất, rồi nhì, ba…; vẫn bằng thì ai đứng trên ở chặng cuối | Bước "hạng cao nhất" đã nằm trong các bước sau; chặng cuối luôn phân được nên không cần đồng hạng |
| Tiến độ tính theo vòng, checkpoint, phần đoạn | Dùng quãng đường `prog` đang xếp hạng xe | Đã là tiến độ dọc đường, tính cả đường tắt và Quần đảo trọng lực; ngã thì lùi lại |
| Máy người chơi tự tính theo luật chung | Chỉ máy chủ được loại xe | Máy người chơi chạy trước vài tick, tự loại thì có lúc loại nhầm rồi hiện lại |
| Bốn màn hình riêng cho mỗi chế độ | Dùng lại phòng chờ, HUD và bảng kết quả | Thêm chế độ sau này không phải dựng màn hình mới |

## Giải đấu

- 4 chặng trên 4 bản đồ khác nhau, mỗi chặng đúng luật đua thường: 3 vòng, xe đầu về đích thì xe sau còn 40 giây.
- Chủ phòng chọn từng bản đồ và thứ tự, hoặc để ngẫu nhiên từng ô. Chọn bản đồ đã có ở ô khác thì hai ô đổi chỗ. Bản đồ ngẫu nhiên được bốc lúc bắt đầu giải.
- Cần ít nhất 2 đội (đơn lẻ: 2 xe). Máy tính điểm như người.
- Điểm mỗi chặng 10, 8, 6, 5, 4, 3, 2, 1. Đội cộng điểm mọi xe. Không thưởng điểm cho đồ, móc hay hạ đối thủ.
- Hòa điểm: nhiều lần nhất hơn đứng trên, rồi nhiều lần nhì, ba…; vẫn bằng thì ai đứng trên ở chặng cuối.
- Mọi người về đích thì nghỉ 20 giây rồi tự sang chặng sau; chủ phòng bấm để sang ngay. Máy chưa về lúc đó xếp theo quãng đường.
- Đội hình khóa trong cả giải. Người vào giữa giải thì ngồi xem tới hết giải.
- Người rời giải hoặc rớt mạng quá 60 giây: máy lái thay xe đó tới hết giải, điểm giữ nguyên. Nhờ vậy đội không thiếu xe.
- Chủ phòng dừng giải được ở lúc nghỉ giữa chặng (bấm hai lần). Chủ phòng rời đi thì người kế làm chủ, giải chạy tiếp.
- Người đua đi hết thì giải dừng.

## Loại dần

- Tính từ lúc GO, cứ 20 giây xe đi được ít quãng đường nhất bị loại. Không có số vòng.
- Mỗi lần đúng một xe, kể cả khi đấu đội. Bằng nhau tuyệt đối thì xe đứng sau ở vạch xuất phát bị loại.
- Hết trận khi chỉ còn xe của một đội (đơn lẻ: một xe). 8 xe đơn lẻ dài tối đa 2 phút 20 giây.
- Cần ít nhất 2 đội.
- Xe bị loại biến khỏi đường, mất đồ đang cầm. Đồ đã thả ra đường vẫn còn tới hết hạn như thường.
- Người bị loại chuyển sang xem, đổi xe bằng A D. Rớt mạng rồi vào lại vẫn là đã bị loại.
- Bỏ cuộc thì tính là bị loại ngay lúc đó; đồng hồ 20 giây không đổi.
- Xếp hạng: bị loại càng muộn hạng càng cao. Đấu đội: đội còn xe thắng, không dùng điểm 10–8–6.
- Người thật bị loại hết thì hiện kết quả luôn, không phải đợi các máy đua nốt.
- Đồ và Flux giữ nguyên chỉ số.

## Tranh hàng

Hai đội móc hàng ở giữa một sân mở, chở về kho mình trong 3 phút. Có hai sân: Sân kho hàng và Cảng Container. Luật riêng ở [CARGO-CLASH.md](CARGO-CLASH.md). Không chơi Đơn lẻ được; Đội 2 ở đây là 2v2; máy tự ngồi vào mọi chỗ trống.

## Giao diện khi có nhiều chế độ

- Trang đầu và phòng chờ có một thẻ **Chế độ**; bấm vào mở bảng chọn, giống cách chọn bản đồ. Thêm chế độ là thêm một thẻ trong bảng, không thêm nút ở trang đầu.
- Ô bản đồ đổi theo chế độ: Giải đấu hiện 4 ô nhỏ có số chặng, chế độ khác hiện một bản đồ.
- Chế độ và bản đồ đã chọn ở trang đầu được dùng cho cả đua một mình lẫn phòng mới tạo.
- Danh sách phòng ghi tên chế độ.
- Lúc giới thiệu đường có dòng nhắc luật của chế độ.
- HUD giữ nguyên chỗ, chỉ đổi nội dung: Giải đấu thêm số chặng; Loại dần thay số vòng bằng số xe còn lại, thêm đồng hồ và cảnh báo đứng cuối.
- Bảng kết quả dùng chung khung: Giải đấu có cột hạng từng chặng và tổng điểm, chặng cuối có bục; Loại dần có giờ bị loại.

## Thêm chế độ mới

1. Thêm một dòng vào `RULES` trong `shared/net.ts` và hình ở `client/src/rulecard.ts`.
2. Luật trong trận để ở `shared/sim.ts`; việc nhiều trận nối nhau để ở `server/room.ts`.
3. Thêm nội dung HUD và kết quả trong `client/src/main.ts`.

## Để sau

- Chọn 15/20/30 giây cho Loại dần: đợi chơi thử xem 20 giây có hợp không.
- Vật phẩm cho Tranh hàng: đợi chơi thử bản không vật phẩm.
- Giữ vương miện, Bắn bóng bay, Luật vui, Đua với bóng ma.
