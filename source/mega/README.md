# Arduino Mega 2560 qua USB

[Trang điều khiển](https://3-phase-motor-control.vercel.app/) · [Tải sketch](https://3-phase-motor-control.vercel.app/mega_web.zip)

`athanh1_ex.ino` là bản ADC gốc. Bản `mega_web/mega_web.ino` giữ D8–D13 và bảng 6 bước, bỏ A0. Trang web gửi lệnh trực tiếp từ máy tính đến USB của Mega. Vercel chỉ phục vụ các file tĩnh.

## Hai nút nhấn độc lập

Dùng hai nút nhấn thường hở nối về GND phía logic của Mega. Sketch bật `INPUT_PULLUP`. Nút RESET có sẵn vẫn khởi động lại board.

| Nút | Đấu dây | Mỗi lần nhấn |
| --- | --- | --- |
| Tăng | D2 → nút → GND | Tăng một nấc, tối đa +8 kHz |
| Giảm | D3 → nút → GND | Giảm một nấc, tối thiểu −8 kHz |

- Có thể chạy bằng nút ngay cả khi không kết nối web. Cấp nguồn ở 0 Hz. Nhả cả hai nút ổn định 30 ms rồi nhấn một nút ít nhất 30 ms. Giữ không tự lặp. Bấm cả hai để tắt ngõ ra.
- Có 10 nấc mỗi bên và mức dừng 0. Tần số mỗi bên lần lượt là 15, 30, 50, 100, 200, 500, 1.000, 2.000, 4.000 và 8.000 Hz. Qua 0, chờ ít nhất 1 giây và xác nhận rotor đứng hẳn trước khi nhấn tiếp.
- Khi có phiên USB, **Nút mô phỏng** cho phép thay đổi mức trên web. **Nút trên board** khóa lệnh đổi mức từ web. Chuyển chế độ đưa board về 0 Hz. Nút vật lý vẫn hoạt động ở cả hai chế độ. Ô nhập và thanh trượt dùng riêng cho lệnh thủ công. Mở phiên hoặc mất heartbeat sẽ dừng cả khi đang chạy bằng nút. Sau khi mất phiên, nút vật lý vẫn có thể khởi động lại bằng lần nhấn mới.

## Kết nối

1. Ngắt nguồn công suất trước khi cắm USB, nạp hoặc mở cổng. Mega có thể reset khi mở cổng. Sketch chỉ kiểm soát chân sau khi bootloader bàn giao.
2. Giải nén ZIP. Mở `mega_web/mega_web.ino` bằng Arduino IDE, chọn Arduino Mega or Mega 2560, ATmega2560 và đúng cổng. Upload rồi đóng Serial Monitor và Serial Plotter.
3. Trên máy nối USB, mở trang điều khiển bằng Chrome hoặc Edge. Chọn **Kết nối Mega**, chọn cổng và chờ hai chỉ số về 0 Hz.
4. Bấm **− Giảm** hoặc **+ Tăng** để đổi một nấc. Trong tab **Thông số**, có thể nhập tần số có dấu của một nấc rồi nhấn Enter hoặc thả thanh trượt ở mức muốn đặt. Dấu dương chạy theo thứ tự cũ. Dấu âm đi ngược bảng. **Dừng** đưa sáu ngõ ra về LOW. Đợi rotor dừng hẳn trước khi ra lệnh ngược chiều.
5. Khi kiểm tra tín hiệu hãy giữ tầng công suất ngắt. Kiểm tra cả lúc reset, timeout và khởi động lại. Trước khi thử có tải cần xác minh cách ly USB, bảo vệ quá dòng và ngắt khẩn cấp độc lập.

## Hành vi cần kiểm tra trên phần cứng

**Chỉ kiểm tra tín hiệu logic khi đã ngắt tầng công suất.** Dải 8 kHz chưa được xác minh với driver, IGBT hay động cơ thật. Không suy ra khả năng chịu tải hoặc RPM thực từ tần số đặt.

- Sketch v4 dùng Timer1 riêng trên Mega 2560 16 MHz. Không dùng đồng thời thư viện khác chiếm Timer1. Tần số điện 8 kHz tương ứng 48.000 lần chuyển bước mỗi giây. Mỗi bước dài khoảng 20,83 µs. Kiểm tra D8–D13 bằng máy hiện sóng, kể cả khi có lưu lượng USB.

- Khi nhận lệnh từ 0, bắt đầu ở trị tuyệt đối nhỏ hơn giữa mức đặt và 33 Hz. Sau đó thay đổi tối đa 1 Hz mỗi 10 ms. Từ 0 lên 8 kHz mất khoảng 80 giây. Phần mềm chèn khoảng tắt 5 µs giữa các bước, cộng thời gian thao tác GPIO.
- Dưới 17 Hz, mỗi bước chỉ ra lệnh mở khoảng 10 ms rồi tắt đến bước tiếp theo. Ở 15 Hz, một bước dài khoảng 11,11 ms. Đây là giới hạn thời gian của bản ADC, không đảm bảo dòng hay mô-men. Chưa có V/f, cảm biến dòng hoặc phản hồi rotor. Dải ADC cũ tương đương 16,67–47,62 Hz.
- Dừng là ngắt lệnh mở, rotor có thể tiếp tục quay. Board từ chối chạy lại trong 1 giây sau khi dừng. Lệnh ngược chiều trực tiếp chỉ dừng và bị bỏ, cần gửi lại sau khi rotor đứng yên.
- Nếu sketch cũ vẫn đang nạp trên Mega, nó có thể tự chạy khi reset dù chưa nhận lệnh web.

## Serial 115200 8N1

Mỗi dòng kết thúc bằng LF hoặc CRLF. Board gửi `MEGA6,4,session,targetHz,appliedHz,coasting` mỗi 100 ms. Hai cờ dùng 0/1. Tần số do firmware tính, không phải kết quả đo.

Web chờ đúng định danh trước khi gửi `M6,OPEN` để bắt đầu phiên ở 0 Hz. Sau khi board xác nhận, web gửi `M6,PING` mỗi 175 ms. Lệnh `M6,UP` và `M6,DOWN` tăng hoặc giảm một nấc. Với v1/v2 và v3, web gửi trực tiếp các nấc trong giới hạn của sketch cũ, tối đa 50 Hz với v1/v2 hoặc 4 kHz với v3. Nút vật lý vẫn dùng bảng nấc của sketch đang nạp. Ví dụ lệnh đặt hợp lệ là `M6,SET,-15` hoặc `M6,SET,8000`. Bản v4 dừng và ngắt phiên nếu lệnh đặt nằm ngoài bảng. Lệnh `M6,STOP` và `M6,SET,0` đều tắt ngõ ra. Board hủy phiên khi sai cú pháp hoặc quá 750 ms không có heartbeat. Khi rời tab, web cố gửi STOP rồi đóng cổng.

## Kiểm tra từ gốc repo

```sh
arduino-cli compile --fqbn arduino:avr:mega:cpu=atmega2560 --warnings all source/mega/mega_web
clang++ -std=c++17 -Wall -Wextra -Werror source/mega/test_web.cpp -o /tmp/mega-test && /tmp/mega-test
(cd source/mega && zip -X ../../public/mega_web.zip mega_web/mega_web.ino)
unzip -p public/mega_web.zip mega_web/mega_web.ino | cmp - source/mega/mega_web/mega_web.ino
```
