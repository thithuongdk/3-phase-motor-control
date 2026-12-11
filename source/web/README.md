# Web mo phong STM32G431 va motor ba pha

Web mô phỏng STM32G431CBU6 trên board WEACT-G431, ba bo gate driver A2415S + HCPL-3120, ba module nửa cầu SEMiX402GB066HDs và động cơ cảm ứng đấu tam giác. Triển khai production tại https://3-phase-motor-control.vercel.app/ qua GitHub và Vercel, phục vụ thư mục `public/`.

Hai nút **Giảm** và **Tăng** đi từng mức, giới hạn ở −3 và +3. Khởi động và reset về 0. Mức âm chạy nghịch, mức dương chạy thuận. Mức 0 tắt sáu PWM ngay. Chuyển chiều giảm tần số về 0 trước khi phát thứ tự pha đối diện. Rotor giảm tốc theo quán tính.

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

`source/web/stm32-runtime.mjs` là mô hình chức năng TIM1, phát cạnh PWM theo thời gian mô phỏng. TIM1 dùng clock 16 MHz, PWM đối xứng 10 kHz, bù common-mode SVPWM, dead time 4 µs và logic 3,3 V. Hai khóa cùng nhánh có khoảng tắt trước khi chuyển khóa đối diện. Các chân dự kiến của thiết kế là PA8/PB13 cho UH/UL, PA9/PB14 cho VH/VL, PA10/PB15 cho WH/WL. Hai nút ngoài Tăng/Giảm dự kiến PB0/PB1 nối GND và dùng pull-up cùng chống dội.

Board thật được nạp firmware C++ TIM1 đầy đủ trong `source/stm32/`, với EXTI0/EXTI1 nhận nút, SysTick chống dội/LED và TIM1 phát sáu PWM. Firmware dùng HSI16 16 MHz, carrier 10 kHz, dead time 4 µs và ba mức 15/30/50 Hz mỗi chiều. Tần số thực thay đổi 10 Hz/s, nghỉ 200 ms ở 0 trước khi đổi chiều. Web chạy mô hình TIM1 bằng JavaScript với ramp nhanh để quan sát mô phỏng.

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
| LED 7 mức | PC6 / C6 | P1.9 | 29 | Output, mức cao bật LED |
| KEY trên board | PC13 / C13 | P2.24 | 2 | Input pull-down, nhấn mức cao |
| BOOT0 | PB8 / B8 | P1.23 | 46 | Nút chọn boot |
| RESET | PG10/NRST | P2.19 | 7 | Nhấn kéo xuống GND |
| SWDIO | PA13 / DIO | P3.2 | 36 | Debug |
| SWCLK | PA14 / CLK | P3.3 | 37 | Debug |

PWM H/L của từng pha nối đầu vào bo driver tương ứng. GND nối COM phía đầu vào PWM của ba bo và GND của hai nút. Nguồn gate cách ly dùng COM/emitter riêng cho từng kênh. USB-C dùng PA11 D− và PA12 D+. VCC là đầu vào ổn áp, 3V3 là nguồn logic, V+ là VREF+ và VB là nguồn dự phòng RTC. Các đường nguồn được ghi chi tiết trên web.

Đối chiếu sơ đồ QFN48 V1.0 và bảng 12–13 của datasheet ST trong kho hãng. [WeAct Studio](https://github.com/WeActStudio/WeActStudio.STM32G431CoreBoard)

## LED PC6 báo 7 mức trên web

Mức 0 tắt liên tục. Mức nghịch sáng 25% chu kỳ và mức thuận sáng 75% chu kỳ. Chu kỳ mức 1/2/3 lần lượt 2000/1000/500 ms.

| Mức | Sáng | Tắt |
| --- | --- | --- |
| −3 | 125 ms | 375 ms |
| −2 | 250 ms | 750 ms |
| −1 | 500 ms | 1500 ms |
| 0 | Tắt liên tục | Tắt liên tục |
| +1 | 1500 ms | 500 ms |
| +2 | 750 ms | 250 ms |
| +3 | 375 ms | 125 ms |

Đèn trên giao diện phản ánh mức đang chọn theo thời gian thực trình duyệt, độc lập với nhịp bộ giải CircuitJS. Quy ước này dùng LED PC6 có sẵn trên board. Board thật đã được nạp cùng quy ước LED 7 mức bằng firmware PWM trong `source/stm32/`, sử dụng hai nút ngoài PB0/PB1 qua EXTI.

## Biến trở trên CircuitJS

Chọn **Đặt tốc độ bằng → Biến trở PA0**, bấm **Chạy** rồi kéo thanh **Biến trở PA0** ở bên phải CircuitJS. Chân giữa của B10K qua 1 kΩ đến nút PA0_ADC và tụ 100 nF về GND. Hai đầu biến trở nối 3V3 và GND. Mô hình TIM1 đọc điện áp PA0_ADC từ bộ giải để đặt 0–50 Hz. Vùng dưới 2% điện áp để dừng, đầu trên được hiệu chỉnh cho slider CircuitJS tránh điện trở 0 Ω. Mạng RC có thời gian quá độ theo đồng hồ mô phỏng.

Chọn Thuận/Nghịch để đổi chiều. Nút Dừng ngắt PWM ngay. Chuyển nguồn điều khiển hoặc Reset sẽ hủy lệnh Chạy. Chế độ Hai nút Tăng/Giảm tiếp tục dùng bảy mức. Firmware phần cứng trong `source/stm32/` hiện dùng hai nút, phần ADC biến trở ở đây thuộc mô hình web.

## Chế độ xem

- Sơ đồ CircuitJS cho phép bấm đúp các bo driver và module SEMiX để xem linh kiện bên trong.
- Tab UVW → αβ → dq dùng các cạnh PWM và điện áp cuộn dây đo từ bộ giải. Duty, góc và điện áp thuộc cùng chu kỳ PWM đã hoàn tất. Có thể bật/tắt lọc vector αβ.
- Bảng rotor hiển thị RPM, chiều và quán tính. Hình rotor quay ở nhịp dễ quan sát. CircuitJS dùng góc cơ mô phỏng.
- Đồ thị tần số dùng Hz đang phát và Hz đặt, kèm độ trễ khởi động theo giây thực và giây mô phỏng.
- Hệ số thời gian 0,5×–2× điều chỉnh nhịp xử lý. Ô nhịp đo được hiển thị tiến độ của bộ giải.

## Build và kiểm tra

```sh
node source/web/stm32-runtime.test.mjs
npx --yes esbuild source/web/panel.mjs --bundle --format=esm --outfile=public/panel.js
python3 -m http.server 5178 --directory public
```

Test bộ điều khiển kiểm tra bảy mức, đảo chiều, dừng, khóa bù không chồng dẫn, dead time và đầu vào không hợp lệ. `source/web/circuitjs/CircuitJS-source.tar.gz` chứa nguồn CircuitJS gốc, `source/web/circuitjs/CircuitJS-rotor-layout.patch` chứa các thay đổi bộ giải, rotor và API. Giải nén, áp dụng patch, chạy `npm install` và `npm run build` trong thư mục `ts/` để build CircuitJS. Giấy phép nằm trong `public/licenses/`.

