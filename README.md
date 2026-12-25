# TERRA-FLUX

Game đua xe đối kháng 3D trên web, tối đa 8 người, chơi đơn hoặc theo đội. Xe khung ống nhỏ, tay đua là ếch, cáo, tê tê và cá nóc. Đây là bản thử đầu tiên: một đường đua, ba vòng.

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
| Lái, ga, phanh | mũi tên hoặc WASD | cần trái, RT, LT |
| Drift (nạp Flux) | Cách | RB |
| Tăng tốc | Shift | X |
| Móc kéo (giữ) | E | LB |
| Dựng gờ chắn | Q | Y |

Phím ảo bật tắt trong cài đặt.

## Mã nguồn

- `shared/`: luật đua, chạy giống nhau ở máy chủ và máy người chơi. Số chỉnh cảm giác lái nằm ở `TUNE` trong `sim.ts`, hình đường đua ở `PLAN` trong `track.ts`.
- `server/`: phòng chơi và nhịp 60 tick/giây.
- `client/`: hình ảnh, âm thanh, điều khiển. Mô hình và âm thanh đều tạo bằng mã, không có file ảnh hay nhạc.

`npm test` chạy kiểm thử, `npm run typecheck` kiểm kiểu. Thiết kế đã chốt ở [THIET-KE.md](THIET-KE.md).
