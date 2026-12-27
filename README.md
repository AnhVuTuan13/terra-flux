# TERRA-FLUX

Game đua xe đối kháng 3D trên web, tối đa 8 người, chơi đơn hoặc theo đội. Mỗi trận có bao nhiêu máy là do người chơi chọn, không có máy nào cũng đua được. Xe khung ống nhỏ, tay đua là ếch, cáo, tê tê và cá nóc. Đây là bản thử đầu tiên: một đường đua, ba vòng.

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
| Lái | A D, hoặc ← → | cần trái |
| Phanh, giữ lâu thì lùi | Shift, S hoặc ↓ | LT |
| Drift (nạp Flux) | Cách | LB |
| Tăng tốc (giữ) | J, hoặc C | RT, A |
| Dùng đồ | K, hoặc X | RB, X |
| Móc kéo (giữ) | L, hoặc Z | B, Y |

Xe luôn tự chạy tới. Lái bằng A D thì tay phải dùng J K L; lái bằng mũi tên thì tay trái dùng C X Z. Phím ảo bật tắt trong cài đặt.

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

## Mã nguồn

- `shared/`: luật đua, chạy giống nhau ở máy chủ và máy người chơi. Số chỉnh cảm giác lái nằm ở `TUNE` trong `sim.ts`, hình đường đua ở `PLAN` trong `track.ts`.
- `server/`: phòng chơi và nhịp 60 tick/giây.
- `client/`: hình ảnh, âm thanh, điều khiển. Mô hình và âm thanh đều tạo bằng mã, không có file ảnh hay nhạc.

`npm test` chạy kiểm thử, `npm run typecheck` kiểm kiểu. Thiết kế đã chốt ở [THIET-KE.md](THIET-KE.md).
