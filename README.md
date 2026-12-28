# TERRA-FLUX

Game đua xe đối kháng 3D trên web, tối đa 8 người, chơi đơn hoặc theo đội. Mỗi trận có bao nhiêu máy là do người chơi chọn, không có máy nào cũng đua được. Chín con vật ngộ nghĩnh lái năm kiểu xe đồ chơi. Có mười ba bản đồ và bốn chế độ: Đua thường ba vòng, Giải đấu bốn chặng, Loại dần, Tranh hàng (hai đội chở hàng về kho).

## Chạy

Cần Node 22.18 trở lên.

```
npm install
npm run build
npm start
```

Mở http://127.0.0.1:8795. Muốn máy khác trong cùng mạng vào được thì đặt `HOST=0.0.0.0` trước khi chạy rồi mở bằng địa chỉ IP của máy chủ.

Khi sửa mã: chạy `npm start` và `npm run dev`, mở http://127.0.0.1:5180. Trang `/garage.html` bày cả bốn bộ sưu tập và mọi động tác.

## Đưa lên Cloudflare

Chạy được trên gói miễn phí (Workers và Durable Objects). Cần Node 22.19 trở lên.

```
npx wrangler login
npm run cf:deploy
```

Địa chỉ có dạng `https://terra-flux.<tài khoản>.workers.dev`. Nhạc có sẵn trong `client/public/music/` thì được đưa lên cùng, không qua git. Chạy giả lập trên máy: `npm run cf:dev`; thử bộ kiểm thử với bản giả lập đang chạy: đặt `AT=8787` rồi `npx vitest run test/server.test.ts`.

- Hạn mức mỗi ngày là 100.000 yêu cầu, cứ 20 tin gửi lên tính là một, nên được khoảng 9 giờ chơi cộng dồn mọi người. Hết thì game báo lỗi tới 7 giờ sáng giờ Việt Nam.
- Đưa bản mới lên là máy chủ khởi động lại, mọi phòng đang chơi đều mất.
- Mỗi lần deploy dùng một Durable Object mới, nên phòng đang mở không hiện ở bản mới; trận dở vẫn chạy nốt nhưng rớt mạng thì không vào lại được. Nên deploy lúc vắng người.
- Máy chủ xin đặt ở Đông Nam Á; Cloudflare chỉ cố gắng chứ không cam kết.

## Điều khiển

| Việc | Bàn phím | Tay cầm |
|---|---|---|
| Lái | A D (hoặc ← →) | cần trái |
| Tăng tốc (giữ) | W hoặc ↑ | RT, A |
| Drift (nạp Flux) | Shift hoặc Cách | LB |
| Phanh tay, giữ lâu thì lùi | S hoặc ↓ | LT |
| Dùng đồ | K hoặc chuột trái | RB, X |
| Móc kéo (giữ) | L hoặc chuột phải | B, Y |
| Cười, khóc, giận, vẫy tay | 1 2 3 4 | |

Xe luôn tự chạy tới. Tay trái lái, tăng tốc, drift và phanh; tay phải dùng đồ và móc; các phím hiện sẵn ở hai bên màn hình khi đua. Phím ảo bật tắt trong cài đặt.

Máy không có card rời thì chọn **Đồ họa: thấp** ở trang đầu hoặc trong cài đặt khi đua: bỏ bóng đổ, giảm độ nét. Mức nào cũng tự giảm nét thêm khi khung hình chậm kéo dài.

## Đồ trong hộp quà

| Món | Tác dụng | Cách tránh |
|---|---|---|
| Bình phóng | tăng tốc 1,4 giây, không tốn Flux | |
| Khiên | đỡ một đòn, giữ 6 giây | |
| Gờ chắn | dựng tường sau xe | lách, hoặc bay qua |
| Vũng nhớt | thả sau xe | lách |
| Bóng nảy | bắn thẳng, nảy vào rào | lách, gờ chắn, khiên |
| Ong đuổi | bám xe gần nhất phía trước | tăng tốc, thả gờ hoặc nhớt, khiên |
| Dậm đất | hất mọi xe trong 11 m | giữ khoảng cách, khiên |
| Sấm | làm chậm mọi đối thủ phía trước 2,5 giây | khiên |

Dẫn đầu dễ ra đồ thủ, bị bỏ xa dễ ra đồ đuổi. Trúng đòn thì quay gần 1 giây rồi được miễn đòn 2 giây. Đồ không hại đồng đội. Tỉ lệ nằm ở `ODDS`, các số khác ở `TUNE` trong `shared/sim.ts`.

## Chế độ chơi

| Chế độ | Luật |
|---|---|
| Đua thường | 3 vòng, ai về đích trước thì thắng |
| Giải đấu | 4 chặng trên 4 bản đồ, cộng điểm; nghỉ 20 giây giữa hai chặng |
| Loại dần | cứ 20 giây xe đứng cuối bị loại, trụ lại cuối cùng thì thắng |

Chọn ở trang đầu hoặc trong phòng (chủ phòng). Chế độ nào cũng chơi lẻ hoặc chia đội được; Giải đấu và Loại dần cần ít nhất hai đội. Luật đầy đủ và cách thêm chế độ mới ở [CHE-DO-CHOI.md](CHE-DO-CHOI.md).

## Màn xuất phát

Dài 7,5 giây, mọi máy cùng nhịp vì tính theo đồng hồ trận: lướt qua một đoạn đường (0–1,9), đi dọc dàn xe (1,9–4,1), xem mặt nhân vật mình rồi vòng ra sau xe (4,1–6), đếm 3-2-1 từ giây 4,5. Mốc nằm ở `INTRO` trong `client/src/race.ts` và `COUNTDOWN` trong `shared/sim.ts`. Đèn và lõi Flux ở `client/src/lights.ts`. Máy bật giảm chuyển động thì camera ở luôn sau xe.

## Xếp hạng và điểm đội

- Xe đầu tiên về đích thì các xe sau còn 40 giây. Hết giờ, hạng được chốt; trận đội công bố đội thắng ngay cả khi còn xe chưa về.
- Thứ tự: xe về đích theo thời gian, rồi xe chưa về theo quãng đường, rồi xe bỏ cuộc theo quãng đường lúc bỏ.
- Điểm theo hạng: 10, 8, 6, 5, 4, 3, 2, 1. Trận 6 xe chỉ dùng 6 mức đầu, trận 4 xe dùng 4 mức đầu. Điểm đội là tổng điểm các xe, máy cũng tính như người.
- Bằng điểm thì đội có xe hạng cao nhất thắng.
- Hạ đối thủ hay dùng đồ không được cộng điểm.

## Nhân vật, xe và phụ kiện

Chọn ở trang đầu, mục Tay đua và xe. Bốn bộ phối tự do với nhau và chỉ đổi vẻ ngoài: tốc độ, lái và va chạm của mọi xe như nhau.

- **Nhân vật**: ếch, cáo, tê tê, cá nóc, thỏ, rùa, cánh cụt, gấu mèo, gấu trúc. Mỗi con có động tác riêng, như cá nóc phồng to khi tăng tốc, rùa rụt đầu khi bị va, cáo vẫy đuôi khi vào cua.
- **Xe**: Terra Classic, Mini Monster, Flux Racer, Bubble Kart, Trail Explorer. Màu khung theo đội hoặc chỗ ngồi, số xe theo chỗ ngồi.
- **Đồ nhân vật**: Racer, Tự nhiên, Speed, Monster, Explorer, Mùa đông, Tết, Halloween.
- **Phụ kiện xe**: bốn mùa, Tết, Halloween; gắn được lên mọi xe.

Thêm mẫu mới: khai báo id trong `shared/net.ts`, rồi dựng ở `drivers.ts` (nhân vật), `cars.ts` (xe) hoặc `gear.ts` (phụ kiện). Ghế, vô lăng và điểm gắn phụ kiện dùng chung một hệ tọa độ.

## Bản đồ

Mỗi bản đồ có hình đường, chướng ngại và lợi thế riêng. Chọn ở trang đầu hoặc trong phòng (chủ phòng); chọn Ngẫu nhiên thì mỗi trận một bản đồ khác.

**Bốn mùa**

| Bản đồ | Khó | Lợi |
|---|---|---|
| Mùa xuân | Đàn vịt qua đường, cầu gỗ nhỏ, cánh hoa bay che mắt, một cái vực | Chạy qua thảm hoa để nạp Flux |
| Mùa hạ | Mưa làm đường trơn, vũng nước lớn làm trượt bánh, dông thì sét đánh | Nắng: ô nhựa nóng phóng nhanh. Mưa: drift nạp Flux gấp đôi |
| Mùa thu | Gió lạ thổi dạt xe, lốc lá cuốn xe, lá khô phủ đường rất trơn | Chạy xuôi gió thì nhanh hơn hẳn |
| Mùa đông | Cầu tuyết lăn, cầu băng nứt vỡ, đường tuyết hẹp, một cái vực | Trên băng xe lướt nhanh, phải drift mới ôm được cua; drift nạp Flux gấp đôi |

**Địa hình**

| Bản đồ | Khó | Lợi |
|---|---|---|
| Đồi núi | Quái thú đập tay xuống đường, đá lăn, cầu treo đung đưa, dốc đứng, vực sâu | Đổ dốc nhanh hơn hẳn; nhánh đường đất bên phải ngắn hơn nhưng chậm |
| Biển hồ | Sóng xô ngang, sóng lớn theo đợt, dòng xoáy, đường phao không rào, cầu gãy | Dòng nước xanh đẩy xe đi tới; lướt mép dòng xoáy thì được văng đi |
| Bầu trời | Hai vực rất rộng phải căn đúng lúc nhảy, nhiều quãng không rào, tối có mây dông | Luồng khí đưa lên đường tắt trên mây; đảo bay làm bàn đạp. Sáng có cầu vồng, tối có sao |
| Rừng nhiệt đới | Dây leo quật ngang, cây đổ chắn đường, bùn lầy | Nấm bật nhảy qua mọi thứ; hai đường đất tắt xuyên rừng |
| Sa mạc | Bão cát mù mịt, xương rồng giữa đường, cồn cát sụt thành hố | Trượt dốc cát rất nhanh; ốc đảo nạp Flux |

**Lễ hội và tương lai**

| Bản đồ | Khó | Lợi |
|---|---|---|
| Tết Nguyên Đán | Dây pháo nổ trên đường, múa lân nhảy ngang theo nhịp trống | Lì xì khắp đường: Flux nhiều ít tùy vận may, kèm phóng nhanh |
| Halloween | Ma bay ngang trong sương, bí ngô lăn, đường ma ám kéo xe, mạng nhện, một cái vực | Kẹo hay ghẹo: phần lớn được phóng nhanh, đôi khi bị chậm |
| Thành phố tương lai | Tia laser quét ngang, cửa chắn tự động, băng chuyền đổi hướng | Đường năng lượng nạp Flux, bệ phóng tốc độ |
| Quần đảo trọng lực | Đường leo lên tường rồi lộn ngược dưới bụng đảo, đá bay, cột năng lượng, hai vực rộng | Trọng lực thấp bay rất xa; luồng trọng lực đẩy xe, tinh thể nạp Flux, đường tắt trên đá nổi |

Lợi thế có trần: hệ số nạp khi drift tối đa 2, Flux nạp tối đa 45 mỗi giây, tốc độ tối đa 48 m/s dù gộp bao nhiêu thứ. Các số này là `chargeMax`, `fluxRate`, `extraMax`, `maxTop` trong `TUNE`.

## Nhạc

Nhạc là tệp mp3 đặt ở `client/public/music/`, đúng tên trong bảng, rồi chạy `npm run build`. Thiếu tệp nào thì đoạn đó im lặng, game vẫn chạy.

| Tệp | Bài, tác giả (Pixabay) | Phát khi |
| --- | --- | --- |
| `race.mp3` | [The Race Is On](https://pixabay.com/music/video-games-the-race-is-on-racing-soundtrack-videogame-instrumental-378331/), melodyayresgriffiths | Mùa hạ, Mùa thu, Biển hồ, Rừng nhiệt đới |
| `playful.mp3` | [Playful Game Adventure](https://pixabay.com/music/upbeat-playful-game-adventure-430153/), 51604229 | Trang đầu, phòng chờ, đếm ngược, Mùa xuân, Mùa đông, Tết |
| `snazzy.mp3` | [Snazzy Speeding](https://pixabay.com/music/upbeat-snazzy-speeding-252069/), AberrantRealities | Đồi núi, Bầu trời, Sa mạc |
| `otoon.mp3` | [GameOtoon](https://pixabay.com/music/happy-childrens-tunes-gameotoon-481311/), SlimeyFox | Halloween |
| `arcade.mp3` | [Music for Arcade Style Game](https://pixabay.com/music/video-games-music-for-arcade-style-game-146875/), lucadialessandro | Thành phố tương lai, Quần đảo trọng lực, hoặc đua một mình không có máy |
| `winner.mp3` | [Instrumental winner](https://pixabay.com/music/cartoons-instrumental-winner-11040/), 24288995 | Về nhất, đội thắng |
| `level.mp3` | [VICTORY _ LEVEL COMPLETE MUSIC 4](https://pixabay.com/music/happy-childrens-tunes-victory-level-complete-music-4-466090/), cartoon_music | Về nhì, ba; chạy một mình xong; đợi kết quả đội |
| `vodevil.mp3` | [Vodevil](https://pixabay.com/music/comedy-vodevil-15550/), SergeQuadrado | Về cuối, đội thua |
| `comedy.mp3` | [Funny Comedy Cartoon Background Music](https://pixabay.com/music/cartoons-funny-comedy-cartoon-background-music-340853/), ViacheslavStarostin | Từ hạng tư tới trước hạng cuối |
| `cargo.mp3` | [Cartoon Chase](https://pixabay.com/music/cartoons-cartoon-chase-295741/), Echo_Media | Tranh hàng ở Sân kho hàng; nhanh hơn 6% ở 30 giây cuối |
| `port.mp3` | [Buccaneer](https://pixabay.com/music/upbeat-buccaneer-swashbuckler-pirate-instrumental-high-seas-adventure-132858/), melodyayresgriffiths | Tranh hàng ở Cảng Container; cũng nhanh hơn ở cuối trận |

Pixabay cho dùng miễn phí trong game nhưng cấm phát tán lại nguyên bài, nên các tệp mp3 không đưa vào git. Hai bài `vodevil` và `comedy` có đăng ký Content ID: video quay màn hình có nhạc này có thể bị YouTube nhận bản quyền.

Lúc đếm ngược nhạc nhỏ lại; tăng tốc thì vẫn bài đó, chỉ to và sáng tiếng hơn; về đích thì nhạc đua nhỏ dần rồi mới tới nhạc kết quả. Chỉnh trong `client/src/music.ts`.

## Màn hình tải

Hiện khi mở trang và trước mỗi trận phải đổi cảnh. Phía sau nó game dựng cảnh, dịch shader và tải nhạc trận. Máy chủ đợi mọi người dựng xong rồi mới đếm giờ, lâu nhất 15 giây (`LOAD` trong `server/room.ts`); ai chưa xong thì vào sau.

## Phòng

- Nút Chép link mời cho link dạng `/?phong=ABCD`; mở link là vào thẳng phòng, phòng có mật khẩu thì hỏi mật khẩu. Hình xem trước khi gửi link là `client/public/cover.jpg`; đổi tên miền thì sửa `og:image` trong `client/index.html`.
- Biểu cảm gửi được ở phòng chờ, khi đua và ở bảng kết quả, cách nhau ít nhất 0,9 giây. Thêm biểu cảm ở `MOODS` trong `shared/net.ts`.
- Danh sách phòng nằm bên phải trang đầu: tên, mã, bản đồ, số người, có mật khẩu hay không. Bấm vào để vào phòng.
- Phòng không còn ai thì đóng sau 3 phút. Phòng chờ quá 10 phút mà chưa đua thì tự đóng; đua xong thì tính lại từ đầu. Hai số này là `EMPTY_MS` và `WAIT_MS` trong `server/server.ts`.
- Vào lúc phòng đang đua thì ngồi xem: A D hoặc nút ◀ ▶ để đổi xe đang xem, trận sau tự có xe. Người xem cũng tính vào số người tối đa của phòng. Người đua rời hết thì cả phòng về phòng chờ.
- Nhập sai mật khẩu 15 lần trong một phút thì phòng tạm không nhận mật khẩu.

## Rớt mạng

- Đứt kết nối thì máy người chơi tự nối lại, không phải bấm gì. Tải lại trang (F5) cũng vào lại đúng chỗ.
- Đang đua: máy lái tạm, chỗ được giữ 60 giây. Quá hạn thì tính là bỏ cuộc.
- Đua một mình: trận dừng đợi tối đa 3 phút.
- Phòng chờ: giữ chỗ 20 giây. Chủ phòng rớt thì người vào kế tiếp tạm làm chủ, chủ cũ quay lại thì nhận lại quyền.
- Bấm Rời trận hoặc Rời phòng là rời hẳn, không giữ chỗ. Tắt hẳn trang thì máy chủ không phân biệt được với rớt mạng nên vẫn giữ chỗ tới hết hạn.
- Máy chủ khởi động lại thì mọi phòng đều mất, không vào lại được.

Thời hạn là `RACE_HOLD_MS`, `LOBBY_HOLD_MS`, `EMPTY_MS` trong `server/server.ts`. Phần tự nối lại ở `client/src/link.ts`.

## Mã nguồn

- `shared/`: luật đua, chạy giống nhau ở máy chủ và máy người chơi. Số chỉnh cảm giác lái nằm ở `TUNE` trong `sim.ts`, bản đồ khai báo trong `maps.ts`, chướng ngại và thời tiết tính từ số tick trong `hazards.ts` nên không phải gửi qua mạng.
- `server/`: phòng chơi và nhịp 60 tick/giây. `hub.ts` giữ mọi phòng và dùng chung; `server.ts` là vỏ Node.
- `cloudflare/`: vỏ Cloudflare, cấu hình ở `wrangler.jsonc`.
- Đường nghiêng và lộn ngược (Quần đảo trọng lực): luật đua vẫn tính trên đường trải phẳng, nên A/D, vật phẩm, máy lái, hồi sinh và vào lại trận đều như bản đồ khác. `roll` của một đoạn trong `maps.ts` cho biết mặt đường lật bao nhiêu độ, `Track.twist(s)` đưa từ đường phẳng ra chỗ vẽ thật; phần hình ở `client/src/twist.ts`. Cộng dồn các lần lật phải tròn 360 độ, cua trong lúc nghiêng phải tự bù cho nhau và độ cao phải giữ nguyên thì vòng mới khép kín.
- `client/`: hình ảnh, âm thanh, điều khiển. Màu sắc, bầu trời, cây cối của từng bản đồ ở `themes.ts`. Mô hình và tiếng động đều tạo bằng mã; chỉ nhạc nền là tệp.

`npm test` chạy kiểm thử, `npm run typecheck` kiểm kiểu. Thiết kế đã chốt ở [THIET-KE.md](THIET-KE.md).
