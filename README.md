# Điều khiển động cơ ba pha bằng Arduino Mega 2560

[Trang điều khiển](https://3-phase-motor-control.vercel.app/) · [Tải sketch](https://3-phase-motor-control.vercel.app/mega_web.zip) · [Đấu nối và kiểm tra](source/mega/README.md)

Khi chưa kết nối USB, các nút trên trang chính điều khiển mô phỏng CircuitJS. Khi có board, web dùng Web Serial qua USB 115200 baud. Mở bằng Chrome hoặc Edge trên máy tính nối với Mega. Bấm **− Giảm** hoặc **+ Tăng** để chuyển một nấc. Trong [Thông số](https://3-phase-motor-control.vercel.app/#measurements), dùng thanh trượt theo nấc hoặc nhập tần số của một nấc rồi nhấn Enter. Bấm **Dừng** và chờ rotor đứng yên trước khi đổi dấu.

Mô phỏng và sketch Mega v4 dùng 21 nấc từ −10 đến +10. Nấc 0 dừng phát xung. Mỗi bên có 10 tần số điện 15, 30, 50, 100, 200, 500, 1.000, 2.000, 4.000 và 8.000 Hz. Khi tăng hoặc giảm tốc, tần số đang phát có thể nằm giữa các nấc.

**Chỉ thử ở mức tín hiệu logic, với tầng công suất ngắt.** 8 kHz là tần số điện đặt. Khả năng hoạt động của driver, IGBT và động cơ ở dải này chưa được xác minh.

- `source/mega/mega_web/mega_web.ino` điều khiển sáu bước, nhận nút D2/D3 và lệnh USB.
- `source/mega/athanh1_ex.ino` là sketch dùng biến trở ban đầu.
- `public/index.html` và `public/mega.js` là giao diện chính. Đường dẫn cũ `/mega.html` chuyển về `/`.
- `public/mega_web.zip` chứa sketch để mở trong Arduino IDE.

## Mô phỏng Mega

`public/mega-inverter.circuitjs` dùng sáu nguồn logic 0–5 V. `public/mega-model.mjs` tạo trình tự đóng cắt, khoảng tắt 5 µs và giới hạn 10 ms mỗi bước theo sketch. `public/mega-circuit.js` cấp tín hiệu cho CircuitJS theo đồng hồ của bộ giải. Mạch mô phỏng giữ driver, bus DC 300 V và tải tam giác của mô hình cũ. Các giá trị này chỉ dùng trong mô hình.

Giả định D8, D9, D10 là UH, VH, WH và D11, D12, D13 là UL, VL, WL. Trong CircuitJS, U/V/W phía nghịch lưu nối tới U/V/W tương ứng ở động cơ. GH/GL đo phía driver. Điện áp dây và dòng nhánh đo phía motor. Cần đối chiếu với dây thực tế. Khi có USB, mạch dùng tần số board báo. Khi không có USB, thay đổi liên quan tới mức trên 50 Hz áp dụng ngay để xem dạng sóng mà không phải chờ ramp của board. Bước thời gian tối đa 5 µs chỉ cho khoảng 4–5 mẫu mỗi bước chuyển mạch ở 8 kHz. Bước chuyển mạch, góc rotor, thời gian và RPM do bộ giải tính, không đo trực tiếp từ board. Dùng `node --test source/web/mega-model.test.mjs` để kiểm tra.

## Giao diện

- **Mô phỏng** hiển thị CircuitJS, stator, rotor và RPM. Khi có USB, chọn **Nút trên board** để khóa thay đổi mức từ web hoặc **Nút mô phỏng** để điều khiển trực tiếp. Đổi chế độ yêu cầu dừng. Firmware v4 nhận D2/D3 ở cả hai chế độ theo cùng bảng nấc với web. Với bản cũ, web chỉ gửi các nấc đến 50 Hz trên v1/v2 và 4 kHz trên v3. Nút vật lý vẫn hoạt động theo sketch đang nạp.
- **Thông số** hiển thị tần số có dấu, thời gian khởi động, số cực và quán tính. Đổi số cực đặt lại mô phỏng và yêu cầu dừng nếu có kết nối USB.
- **UVW → dq** hiển thị xung D8–D10 trong tối đa một chu kỳ điện. Điện áp trung bình từng 10 µs lấy từ CircuitJS. Góc tham chiếu bắt đầu ở 120° với thứ tự V+ W− ở motor, giảm 60° mỗi bước khi lệnh dương.
- **Phần cứng** chứa [pinout Arduino Mega 2560 Rev3](https://content.arduino.cc/assets/Pinout-Mega2560rev3_latest.png), bảng đấu nối, tệp mạch và sketch.

## Chạy web trên máy tính

Khi sửa mô hình hoặc biểu đồ, tạo lại bundle từ gốc repo.

```sh
npx --yes esbuild source/web/mega-dashboard.mjs --bundle --format=esm --minify --outfile=public/mega-circuit.js
node --test source/web/*.test.mjs
```


```sh
python3 -m http.server 5178 --bind 127.0.0.1 --directory public
```

Mở http://localhost:5178/. Vercel phục vụ trực tiếp thư mục `public/`.

## Tài liệu cũ

Bản mô phỏng STM32 được lưu ở [source/web/stm32.html](source/web/stm32.html). Để xem lại trên máy, dùng bản sao của thư mục `public/` và thay `index.html` trong bản sao bằng file này. Xem [firmware cũ](source/stm32/README.md) và [mô phỏng cũ](source/web/README.md).
