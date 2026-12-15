# Mô phỏng động cơ ba pha

Trang chính hiện dùng [Arduino Mega 2560 và CircuitJS](../../README.md). Xem [hướng dẫn USB và hai nút D2/D3](../mega/README.md).

## Mô phỏng STM32G431 đã lưu trữ

Các mục bên dưới mô tả bản cũ trong `source/web/stm32.html`.

Web mô phỏng STM32G431CBU6 trên board WEACT-G431, ba bo gate driver A2415S + HCPL-3120, ba module nửa cầu SEMiX402GB066HDs và động cơ cảm ứng đấu tam giác.

Hai nút **Tăng** và **Giảm** chọn tần số điện và chiều quay trong mô phỏng. Mô hình dùng V/f vòng hở, tăng/giảm tối đa 1,8 Hz mỗi chu kỳ PWM 100 µs. RPM đồng bộ được tính bằng `120 × f / số cực từ`. RPM rotor có độ trượt và được đọc từ CircuitJS.

## 12 cuộn stator

Motor của người dùng có 12 cuộn stator chia thành 4 nhóm U/V/W. Web hiển thị đủ 12 cuộn theo nhóm. Phần điện trong CircuitJS dùng ba nhánh tương đương của các cuộn cùng pha, giữ tham số điện của mô hình hiện có. Vị trí hiển thị cuộn theo nhóm chỉ phục vụ nhận diện pha.

Số cực từ rotor chưa được cung cấp. Ô chọn số cực từ khởi tạo ở 4 cực từ mô hình trước, cho phép chọn 2/4/6/8/12 cực. Thay đổi số cực cập nhật trực tiếp hệ số đôi cực trong phương trình mômen và sức phản điện động của CircuitJS, đồng thời khởi tạo lại mô phỏng. Cần chọn theo thông số motor để có RPM phù hợp.

## Bộ điều khiển STM32 trên web

`source/web/stm32-runtime.mjs` là mô hình chức năng TIM1, phát cạnh PWM theo thời gian mô phỏng. TIM1 dùng clock 16 MHz, PWM đối xứng 10 kHz, bù common-mode SVPWM, dead time 4 µs và logic 3,3 V. Hai khóa cùng nhánh có khoảng tắt trước khi chuyển khóa đối diện. Các chân dự kiến của thiết kế là PA8/PB13 cho UH/UL, PA9/PB14 cho VH/VL, PA10/PB15 cho WH/WL. Hai nút ngoài Tăng/Giảm dự kiến PB0/PB1 nối GND và dùng pull-up cùng chống dội.

Firmware trong `source/stm32/` dùng EXTI0/EXTI1 nhận nút, SysTick chống dội/LED và TIM1 phát sáu PWM. TIM1 dùng HSI16 16 MHz, carrier 10 kHz và dead time 4 µs. Board có 16 mức mỗi chiều, từ 5 đến 1.000 Hz, với ramp 10 Hz/s và khoảng nghỉ 200 ms ở 0 trước khi đổi chiều.

## Tần số live từ board

Nạp firmware USB CDC trong `public/STM32Blink/`, khởi động board, rồi mở trang HTTPS trong Chrome hoặc Edge. Bấm **Kết nối STM32** và chọn cổng COM.

- **Nút trên board** dùng PB0/PB1 để đổi mức. Mô phỏng nhận mức đặt, chiều và tần số điện đang phát từ board.
- **Nút mô phỏng** gửi lệnh Tăng/Giảm từ web. Board xác nhận mức rồi web cập nhật mô phỏng theo dữ liệu trả về.

Đổi nguồn điều khiển đưa board về 0. Trong chế độ **Nút mô phỏng**, nếu ngắt USB hoặc mất liên lạc 750 ms, board tắt PWM và trở lại **Nút trên board**. Ô tần số hiển thị dấu gạch ngang khi dữ liệu ngừng đến.

Mỗi bo gate driver có hai kênh cách ly độc lập. Nguồn lý tưởng A2415S cấp +15 V và COM cho HCPL-3120, COM nối emitter tương ứng. Điện trở đầu vào LED trong mạch STM32 là 180 Ω cho mức logic 3,3 V. Điện trở gate là 8,2 Ω. Bus DC mô phỏng 300 V. Những giá trị linh kiện này thuộc mô hình.


## Map chân WeAct STM32G431CBU6

Bảng đầy đủ trên web tại `#stm32-pinmap` ghi số giắc P1/P2, tên GPIO, tên in trên board, số chân chip QFN48 và đầu dây cần nối. Hình board nhìn mặt chip, USB-C bên trái, P1 phía dưới và P2 phía trên. Sơ đồ con WEACT-G431 trong CircuitJS cũng có chú thích I/O.

| Tín hiệu | GPIO / nhãn board | Giắc | Chân QFN48 | Cấu hình |
| --- | --- | --- | --- | --- |
| UH | PA8 / A8 | P1.10 | 30 | TIM1_CH1 AF6 |
| UL | PB13 / B13 | P1.6 | 26 | TIM1_CH1N AF6 |
| VH | PA9 / A9 | P1.11 | 31 | TIM1_CH2 AF6 |
| VL | PB14 / B14 | P1.7 | 27 | TIM1_CH2N AF6 |
| WH | PA10 / A10 | P1.12 | 32 | TIM1_CH3 AF6 |
| WL | PB15 / B15 | P1.8 | 28 | TIM1_CH3N AF4 |
| Tăng | PB0 / B0 | P2.9 | 17 | Input pull-up, nhấn nối GND |
| Giảm | PB1 / B1 | P2.10 | 18 | Input pull-up, nhấn nối GND |
| LED báo mức | PC6 / C6 | P1.9 | 29 | Output, mức cao bật LED |
| KEY trên board | PC13 / C13 | P2.24 | 2 | Input pull-down, nhấn mức cao |
| BOOT0 | PB8 / B8 | P1.23 | 46 | Nút chọn boot |
| RESET | PG10/NRST | P2.19 | 7 | Nhấn kéo xuống GND |
| SWDIO | PA13 / DIO | P3.2 | 36 | Debug |
| SWCLK | PA14 / CLK | P3.3 | 37 | Debug |

PWM H/L của từng pha nối đầu vào bo driver tương ứng. GND nối COM phía đầu vào PWM của ba bo và GND của hai nút. Nguồn gate cách ly dùng COM/emitter riêng cho từng kênh. USB-C dùng PA11 D− và PA12 D+. VCC là đầu vào ổn áp, 3V3 là nguồn logic, V+ là VREF+ và VB là nguồn dự phòng RTC. Các đường nguồn được ghi chi tiết trên web.

Đối chiếu sơ đồ QFN48 V1.0 và bảng 12–13 của datasheet ST trong kho hãng. [WeAct Studio](https://github.com/WeActStudio/WeActStudio.STM32G431CoreBoard)

## 33 nấc tần số

Mô phỏng khởi động ở mức 0. Mỗi lần bấm **Tăng** hoặc **Giảm** dịch một nấc trong dải −16 đến +16. Mức âm chạy nghịch, mức dương chạy thuận. Chọn mức khác 0 sẽ chạy mô phỏng ngay. Khi về mức 0, sáu ngõ PWM tắt ngay và rotor giảm tốc theo quán tính. Bấm **Đặt lại** để đưa mô phỏng về trạng thái ban đầu ở mức 0.

Board dùng firmware hiện tại và mô phỏng đều có các nấc 5, 10, 30, 50, 70, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900 và 1.000 Hz mỗi chiều. Trên 50 Hz, V/f giữ biên độ điện áp ở mức cơ sở. Firmware USB v4 có 33 mức. Khi kết nối board cũ, web vẫn dùng 29 mức của v2 (3–50 Hz) hoặc v3 (30–1.000 Hz).

## Chế độ xem

- **Mô phỏng** hiển thị sơ đồ CircuitJS, hình rotor quay và RPM trong một màn hình desktop. Theo góc nhìn hiển thị, chiều thuận quay cùng chiều kim đồng hồ. Bấm **Phóng to** để xem sơ đồ lớn hoặc bấm đúp bo driver và module SEMiX để xem bên trong.
- **Thông số** tập hợp đồ thị tần số, độ trễ khởi động, tốc độ rotor, số cực từ và quán tính, kèm hướng dẫn đọc hiện sóng và bảng 33 mức.
- **UVW → dq** hiển thị duty, góc và điện áp của cùng chu kỳ PWM. Tab này có lọc vector αβ và điều chỉnh hệ số thời gian 0,5×–2×.
- **Phần cứng** tập hợp bảng chân STM32, tài liệu linh kiện và các tệp tải xuống.

Thanh điều khiển và kết nối USB xuất hiện trong mọi tab.

## Build và kiểm tra

```sh
node source/web/stm32-runtime.test.mjs
node source/web/stm32-live.test.mjs
npx --yes esbuild source/web/panel.mjs --bundle --format=esm --outfile=public/panel.js
python3 -m http.server 5178 --directory public
```

Test bộ điều khiển kiểm tra các nấc tần số, đảo chiều, dừng, khóa bù không chồng dẫn, dead time và đầu vào không hợp lệ. `source/web/circuitjs/CircuitJS-source.tar.gz` chứa nguồn CircuitJS gốc, `source/web/circuitjs/CircuitJS-rotor-layout.patch` chứa các thay đổi bộ giải, rotor và API. Giải nén, áp dụng patch, chạy `npm install` và `npm run build` trong thư mục `ts/` để build CircuitJS. Giấy phép nằm trong `public/licenses/`.

