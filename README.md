# WEACT-G431 điều khiển nghịch lưu ba pha

Web mô phỏng STM32G431CBU6 trên board WEACT-G431, ba bo gate driver A2415S + HCPL-3120, ba module nửa cầu SEMiX402GB066HDs và động cơ cảm ứng đấu tam giác. Triển khai production tại https://3-phase-motor-control.vercel.app/ qua GitHub và Vercel, phục vụ thư mục `public/`.

Hai nút **Giảm** và **Tăng** đi từng mức, giới hạn ở −3 và +3. Khởi động và reset về 0. Mức âm chạy nghịch, mức dương chạy thuận. Mức 0 giảm tần số về 0 rồi tắt sáu PWM. Chuyển chiều giảm tần số về 0 trước khi phát thứ tự pha đối diện. Rotor giảm tốc theo quán tính.

| Mức | Chiều | Tần số điện | RPM đồng bộ với 4 cực |
| --- | --- | --- | --- |
| −3 | Nghịch | 50 Hz | 1.500 |
| −2 | Nghịch | 30 Hz | 900 |
| −1 | Nghịch | 15 Hz | 450 |
| 0 | Dừng | 0 Hz | 0 |
| +1 | Thuận | 15 Hz | 450 |
| +2 | Thuận | 30 Hz | 900 |
| +3 | Thuận | 50 Hz | 1.500 |

Các tần số 15/30/50 Hz là giá trị demo được chọn cho ba mức. Mô hình dùng V/f vòng hở, tăng/giảm tối đa 1,8 Hz mỗi chu kỳ PWM 100 µs. RPM đồng bộ được tính bằng `120 × f / số cực từ`. RPM rotor có độ trượt và được đọc từ CircuitJS.

## 12 cuộn stator

Motor của người dùng có 12 cuộn stator chia thành 4 nhóm U/V/W. Web hiển thị đủ 12 cuộn theo nhóm. Phần điện trong CircuitJS dùng ba nhánh tương đương của các cuộn cùng pha, giữ tham số điện của mô hình hiện có. Vị trí hiển thị cuộn theo nhóm chỉ phục vụ nhận diện pha.

Số cực từ rotor chưa được cung cấp. Ô chọn số cực từ khởi tạo ở 4 cực từ mô hình trước, cho phép chọn 2/4/6/8/12 cực. Thay đổi số cực cập nhật trực tiếp hệ số đôi cực trong phương trình mômen và sức phản điện động của CircuitJS, đồng thời khởi tạo lại mô phỏng. Cần chọn theo thông số motor để có RPM phù hợp.

## Bộ điều khiển STM32 trên web

`source/stm32-runtime.mjs` là mô hình chức năng TIM1, phát cạnh PWM theo thời gian mô phỏng. TIM1 dùng clock 170 MHz, PWM đối xứng 10 kHz, bù common-mode SVPWM, dead time 4 µs và logic 3,3 V. Hai khóa cùng nhánh có khoảng tắt trước khi chuyển khóa đối diện. Các chân dự kiến của thiết kế là PA8/PB13 cho UH/UL, PA9/PB14 cho VH/VL, PA10/PB15 cho WH/WL. Hai nút ngoài Tăng/Giảm dự kiến PB0/PB1 nối GND và dùng pull-up cùng chống dội.

Board thật hiện chạy firmware LED trong `source/stm32-blink/`, đã được nạp và kiểm tra riêng. Web chạy mô hình TIM1 bằng JavaScript trong trình duyệt. Điều khiển motor thật cần firmware PWM và tầng công suất được triển khai riêng.

Mỗi bo gate driver có hai kênh cách ly độc lập. Nguồn lý tưởng A2415S cấp +15 V và COM cho HCPL-3120, COM nối emitter tương ứng. Điện trở đầu vào LED trong mạch STM32 là 180 Ω cho mức logic 3,3 V. Điện trở gate là 8,2 Ω. Bus DC mô phỏng 300 V. Những giá trị linh kiện này thuộc mô hình.

## Chế độ xem

- Sơ đồ CircuitJS cho phép bấm đúp các bo driver và module SEMiX để xem linh kiện bên trong.
- Tab UVW → αβ → dq dùng các cạnh PWM và điện áp cuộn dây đo từ bộ giải. Duty, góc và điện áp thuộc cùng chu kỳ PWM đã hoàn tất. Có thể bật/tắt lọc vector αβ.
- Bảng rotor hiển thị RPM, chiều và quán tính. Hình rotor quay ở nhịp dễ quan sát. CircuitJS dùng góc cơ mô phỏng.
- Đồ thị tần số dùng Hz đang phát và Hz đặt, kèm độ trễ khởi động theo giây thực và giây mô phỏng.
- Hệ số thời gian 0,5×–2× điều chỉnh nhịp xử lý. Ô nhịp đo được hiển thị tiến độ của bộ giải.

## Build và kiểm tra

```sh
node source/stm32-runtime.test.mjs
npx --yes esbuild source/panel.mjs --bundle --format=esm --outfile=public/panel.js
python3 -m http.server 5178 --directory public
```

Test bộ điều khiển kiểm tra bảy mức, đảo chiều, dừng, khóa bù không chồng dẫn, dead time và đầu vào không hợp lệ. `source/CircuitJS-source.tar.gz` chứa nguồn CircuitJS gốc, `source/CircuitJS-rotor-layout.patch` chứa các thay đổi bộ giải, rotor và API. Giải nén, áp dụng patch, chạy `npm install` và `npm run build` trong thư mục `ts/` để build CircuitJS. Giấy phép nằm trong `public/licenses/`.

Các tệp Arduino cũ được lưu trong `public/ArduinoInverter/`, `public/arduino-inverter.circuitjs` và `source/uno-runtime.mjs`. Trang hiện tại dùng `public/stm32-inverter.circuitjs` và bộ điều khiển STM32.
