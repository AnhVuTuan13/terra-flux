# TERRA-FLUX

Game đua xe đối kháng 3D trên web, tối đa 8 người, chơi đơn hoặc theo đội. Mỗi trận có bao nhiêu máy là do người chơi chọn, không có máy nào cũng đua được. Xe khung ống nhỏ, tay đua là ếch, cáo, tê tê và cá nóc. Có chín bản đồ, mỗi trận ba vòng.

## Chạy

Cần Node 22.18 trở lên.

```
npm install
npm run build
npm start
```

Mở http://127.0.0.1:8795. Muốn máy khác trong cùng mạng vào được thì đặt `HOST=0.0.0.0` trước khi chạy rồi mở bằng địa chỉ IP của máy chủ.

Khi sửa mã: chạy `npm start` và `npm run dev`, mở http://127.0.0.1:5180. Trang `/garage.html` để xem mẫu xe.

## Điều khiển

| Việc | Bàn phím | Tay cầm |
|---|---|---|
| Lái | A D (hoặc ← →) | cần trái |
| Tăng tốc (giữ) | W hoặc ↑ | RT, A |
| Drift (nạp Flux) | Shift hoặc Cách | LB |
| Phanh tay, giữ lâu thì lùi | S hoặc ↓ | LT |
| Dùng đồ | K | RB, X |
| Móc kéo (giữ) | L | B, Y |

Xe luôn tự chạy tới. Tay trái lái, tăng tốc, drift và phanh; tay phải dùng đồ và móc; các phím hiện sẵn ở hai bên màn hình khi đua. Phím ảo bật tắt trong cài đặt.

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

## Bản đồ

Mỗi bản đồ có hình đường, chướng ngại và lợi thế riêng. Chọn ở trang đầu hoặc trong phòng (chủ phòng); chọn Ngẫu nhiên thì mỗi trận một bản đồ khác.

| Bản đồ | Khó | Lợi |
|---|---|---|
| Mùa xuân | Đàn vịt qua đường, một cái vực | Chạy qua thảm hoa để nạp Flux |
| Mùa hạ | Mưa làm đường trơn, dông thì sét đánh | Nắng: ô nhựa nóng phóng nhanh. Mưa: drift nạp Flux gấp đôi |
| Mùa thu | Gió lạ thổi dạt xe, lốc lá cuốn xe | Chạy xuôi gió thì nhanh hơn hẳn |
| Mùa đông | Cầu tuyết lăn, đường đóng băng, một cái vực | Trên băng xe lướt nhanh, drift nạp Flux gấp đôi |
| Đồi núi | Quái thú đập tay xuống đường, đá lăn, vực sâu | Dốc cao: đổ dốc nhanh hơn hẳn |
| Biển hồ | Sóng xô ngang, sóng lớn theo đợt, dòng xoáy, cua bò, đường phao không rào, cầu gãy | Dòng nước xanh đẩy xe đi tới; mép dòng xoáy phía giữa đường văng xe đi |
| Bầu trời | Hai vực rất rộng phải căn lúc nhảy, nhiều quãng không rào, tối có mây dông | Luồng khí, đảo bay, hai đường tắt trên mây. Sáng có cầu vồng phóng, tối có sao nạp Flux |
| Tết Nguyên Đán | Dây pháo nổ trên đường, múa lân đi ngang | Lì xì khắp đường: Flux và phóng nhanh |
| Halloween | Ma bay ngang trong sương, bí ngô lăn, một cái vực | Kẹo hay ghẹo: phần lớn được phóng nhanh, đôi khi bị chậm |

## Phòng

- Danh sách phòng nằm bên phải trang đầu: tên, mã, bản đồ, số người, có mật khẩu hay không. Bấm vào để vào phòng.
- Phòng không còn ai thì đóng sau 3 phút. Phòng chờ quá 10 phút mà chưa đua thì tự đóng; đua xong thì tính lại từ đầu. Hai số này là `EMPTY_MS` và `WAIT_MS` trong `server/server.ts`.
- Nhập sai mật khẩu 15 lần trong một phút thì phòng tạm không nhận mật khẩu.

## Mã nguồn

- `shared/`: luật đua, chạy giống nhau ở máy chủ và máy người chơi. Số chỉnh cảm giác lái nằm ở `TUNE` trong `sim.ts`, bản đồ khai báo trong `maps.ts`, chướng ngại và thời tiết tính từ số tick trong `hazards.ts` nên không phải gửi qua mạng.
- `server/`: phòng chơi và nhịp 60 tick/giây.
- `client/`: hình ảnh, âm thanh, điều khiển. Màu sắc, bầu trời, cây cối của từng bản đồ ở `themes.ts`. Mô hình và âm thanh đều tạo bằng mã, không có file ảnh hay nhạc.

`npm test` chạy kiểm thử, `npm run typecheck` kiểm kiểu. Thiết kế đã chốt ở [THIET-KE.md](THIET-KE.md).
