# Điều khiển động cơ ba pha bằng Arduino Mega 2560

[Trang điều khiển](https://3-phase-motor-control.vercel.app/) · [Tải sketch](https://3-phase-motor-control.vercel.app/mega_web.zip) · [Đấu nối và kiểm tra](source/mega/README.md)

Khi chưa kết nối USB, các nút trên trang chính điều khiển mô phỏng CircuitJS. Khi có board, web dùng Web Serial qua USB 115200 baud. Mở bằng Chrome hoặc Edge trên máy tính nối với Mega. Bấm **−5 Hz** hoặc **+5 Hz** để thay đổi ngay mức board đã nhận. Muốn đặt từng Hz, nhập số rồi nhấn Enter hoặc thả thanh trượt. Dải điều khiển từ −50 đến +50 Hz. Bấm **Dừng** và chờ rotor đứng yên trước khi đổi chiều.

- `source/mega/mega_web/mega_web.ino` điều khiển sáu bước, nhận nút D2/D3 và lệnh USB.
- `source/mega/athanh1_ex.ino` là sketch dùng biến trở ban đầu.
- `public/index.html` và `public/mega.js` là giao diện chính. Đường dẫn cũ `/mega.html` chuyển về `/`.
- `public/mega_web.zip` chứa sketch để mở trong Arduino IDE.

## Mô phỏng Mega

`public/mega-inverter.circuitjs` dùng sáu nguồn logic 0–5 V. `public/mega-model.mjs` tạo trình tự đóng cắt, khoảng tắt 5 µs và giới hạn 10 ms mỗi bước theo sketch. `public/mega-circuit.js` cấp tín hiệu cho CircuitJS theo đồng hồ của bộ giải. Mạch mô phỏng giữ driver, bus DC 300 V và tải tam giác của mô hình cũ. Các giá trị này chỉ dùng trong mô hình.

Giả định D8, D9, D10 là UH, VH, WH và D11, D12, D13 là UL, VL, WL. Với thứ tự pha này, dấu RPM của mô hình 4 cực ngược với dấu tần số lệnh ở trạng thái ổn định. Cần đối chiếu với dây thực tế. Khi có USB, mạch dùng tần số board báo. Bước chuyển mạch, góc rotor, thời gian và RPM do bộ giải tính, không đo trực tiếp từ board. Dùng `node --test source/web/mega-model.test.mjs` để kiểm tra.

## Chạy web trên máy tính

```sh
python3 -m http.server 5178 --bind 127.0.0.1 --directory public
```

Mở http://localhost:5178/. Vercel phục vụ trực tiếp thư mục `public/`.

## Tài liệu cũ

Bản mô phỏng STM32 được lưu ở [source/web/stm32.html](source/web/stm32.html). Để xem lại trên máy, dùng bản sao của thư mục `public/` và thay `index.html` trong bản sao bằng file này. Xem [firmware cũ](source/stm32/README.md) và [mô phỏng cũ](source/web/README.md).
