# Arduino Mega 2560 qua USB

[Trang điều khiển](https://3-phase-motor-control.vercel.app/mega.html) · [Tải sketch](https://3-phase-motor-control.vercel.app/mega_web.zip)

`athanh1_ex.ino` là bản ADC gốc. Bản `mega_web/mega_web.ino` giữ D8–D13 và bảng 6 bước, bỏ A0. Trang web gửi lệnh trực tiếp từ máy tính đến USB của Mega. Vercel chỉ phục vụ các file tĩnh.

## Kết nối

1. Ngắt nguồn công suất trước khi cắm USB, nạp hoặc mở cổng. Mega có thể reset khi mở cổng. Sketch chỉ kiểm soát chân sau khi bootloader bàn giao.
2. Giải nén ZIP. Mở `mega_web/mega_web.ino` bằng Arduino IDE, chọn Arduino Mega or Mega 2560, ATmega2560 và đúng cổng. Upload rồi đóng Serial Monitor và Serial Plotter.
3. Trên máy nối USB, mở trang điều khiển bằng Chrome hoặc Edge. Chọn **Kết nối USB**, chọn cổng và chờ hai chỉ số về 0 Hz.
4. Chọn số nguyên từ −50 đến +50 rồi bấm **Gửi lệnh**. Dấu dương chạy theo thứ tự cũ. Dấu âm đi ngược bảng. **Dừng** đưa sáu ngõ ra về LOW. Đợi rotor dừng hẳn trước khi ra lệnh ngược chiều.
5. Khi kiểm tra tín hiệu hãy giữ tầng công suất ngắt. Kiểm tra cả lúc reset, timeout và khởi động lại. Trước khi thử có tải cần xác minh cách ly USB, bảo vệ quá dòng và ngắt khẩn cấp độc lập.

## Hành vi cần kiểm tra trên phần cứng

- Khi nhận lệnh từ 0, bắt đầu ở trị tuyệt đối nhỏ hơn giữa mức đặt và 33 Hz. Sau đó thay đổi tối đa 1 Hz mỗi 10 ms. Phần mềm chèn khoảng tắt 5 µs giữa các bước, cộng thời gian thao tác GPIO.
- Dưới 17 Hz, mỗi bước chỉ ra lệnh mở khoảng 10 ms rồi tắt đến bước tiếp theo. Ví dụ ở 1 Hz, một bước dài 166,7 ms. Đây là giới hạn thời gian của bản ADC, không đảm bảo dòng hay mô-men. Chưa có V/f, cảm biến dòng hoặc phản hồi rotor. Dải ADC cũ tương đương 16,67–47,62 Hz.
- Dừng là ngắt lệnh mở, rotor có thể tiếp tục quay. Board từ chối chạy lại trong 1 giây sau khi dừng. Lệnh ngược chiều trực tiếp chỉ dừng và bị bỏ, cần gửi lại sau khi rotor đứng yên.
- Nếu sketch cũ vẫn đang nạp trên Mega, nó có thể tự chạy khi reset dù chưa nhận lệnh web.

## Serial 115200 8N1

Mỗi dòng kết thúc bằng LF hoặc CRLF. Board gửi `MEGA6,1,session,targetHz,appliedHz,coasting` mỗi 100 ms. Hai cờ dùng 0/1. Tần số do firmware tính, không phải kết quả đo.

Web chờ đúng định danh trước khi gửi `M6,OPEN` để bắt đầu phiên ở 0 Hz. Sau khi board xác nhận, web gửi `M6,PING` mỗi 175 ms. Lệnh đặt là `M6,SET,-25` hoặc `M6,SET,25`. Lệnh `M6,STOP` và `M6,SET,0` đều tắt ngõ ra. Board hủy phiên khi sai cú pháp hoặc quá 750 ms không có heartbeat. Khi rời tab, web cố gửi STOP rồi đóng cổng.

## Kiểm tra từ gốc repo

```sh
arduino-cli compile --fqbn arduino:avr:mega:cpu=atmega2560 --warnings all source/mega/mega_web
clang++ -std=c++17 -Wall -Wextra -Werror source/mega/test_web.cpp -o /tmp/mega-test && /tmp/mega-test
(cd source/mega && zip -X ../../public/mega_web.zip mega_web/mega_web.ino)
unzip -p public/mega_web.zip mega_web/mega_web.ino | cmp - source/mega/mega_web/mega_web.ino
```
