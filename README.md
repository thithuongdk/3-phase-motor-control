# Điều khiển động cơ ba pha bằng Arduino Mega 2560

[Trang điều khiển](https://3-phase-motor-control.vercel.app/) · [Tải sketch](https://3-phase-motor-control.vercel.app/mega_web.zip) · [Đấu nối và kiểm tra](source/mega/README.md)

Khi chưa kết nối USB, các nút trên trang chính điều khiển mô phỏng CircuitJS. Khi có board, web dùng Web Serial qua USB 115200 baud. Mở bằng Chrome hoặc Edge trên máy tính nối với Mega. Bấm **− Giảm** hoặc **+ Tăng** để thay đổi ngay 5 Hz. Muốn đặt từng Hz, mở [Thông số](https://3-phase-motor-control.vercel.app/#measurements), nhập số rồi nhấn Enter hoặc thả thanh trượt. Dải điều khiển từ −50 đến +50 Hz. Bấm **Dừng** và chờ rotor đứng yên trước khi đổi chiều.

Từ 0, nút D2/D3 và nút trên web chọn 10 nấc mỗi bên, cách nhau 5 Hz. Ô nhập và thanh trượt cho phép đặt 101 giá trị nguyên từ −50 đến +50 Hz. Nếu đang dùng sketch v3 hoặc v4, nạp lại bản ±50 Hz trong ZIP để đồng bộ với web.

**Chỉ thử tín hiệu logic khi đã ngắt tầng công suất.**

- `source/mega/mega_web/mega_web.ino` điều khiển sáu bước, nhận nút D2/D3 và lệnh USB.
- `source/mega/athanh1_ex.ino` là sketch dùng biến trở ban đầu.
- `public/index.html` và `public/mega.js` là giao diện chính. Đường dẫn cũ `/mega.html` chuyển về `/`.
- `public/mega_web.zip` chứa sketch để mở trong Arduino IDE.

## Mô phỏng Mega

`public/mega-inverter.circuitjs` dùng sáu nguồn logic 0–5 V. `public/mega-model.mjs` tạo trình tự đóng cắt, khoảng tắt 5 µs và giới hạn 10 ms mỗi bước theo sketch. `public/mega-circuit.js` cấp tín hiệu cho CircuitJS theo đồng hồ của bộ giải. Mạch mô phỏng giữ driver, bus DC 300 V và tải tam giác của mô hình cũ. Các giá trị này chỉ dùng trong mô hình.

Giả định D8, D9, D10 là UH, VH, WH và D11, D12, D13 là UL, VL, WL. Trong CircuitJS, U/V/W phía nghịch lưu nối tới U/V/W tương ứng ở động cơ. GH/GL đo phía driver. Điện áp dây và dòng nhánh đo phía motor. Cần đối chiếu với dây thực tế. Khi có USB, mạch dùng tần số board báo. Bước chuyển mạch, góc rotor, thời gian và RPM do bộ giải tính, không đo trực tiếp từ board. Dùng `node --test source/web/mega-model.test.mjs` để kiểm tra.

## Giao diện

- **Mô phỏng** hiển thị CircuitJS, stator, rotor và RPM. Khi có USB, chọn **Nút trên board** để khóa thay đổi mức từ web hoặc **Nút mô phỏng** để điều khiển trực tiếp. Đổi chế độ yêu cầu dừng. Sketch ±50 Hz dùng Timer1 và giao thức USB v2. D2/D3 hoạt động ở cả hai chế độ.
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
