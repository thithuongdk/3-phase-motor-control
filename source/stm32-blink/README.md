# LED 5 nấc trên WeAct STM32G431CBU6

Firmware thử board WeAct G431, bản QFN48 dùng STM32G431CBU6. LED người dùng nối PC6. Nút KEY nối PC13, tác động mức cao. Chân được đối chiếu với mã `board.h` và `board.c` của hãng ở commit `005af63f390b6c74aecebdf362efb4929ffe4e2b`.

Khởi động ở nấc 1. Mỗi lần bấm KEY tăng một nấc, nấc 5 quay về nấc 1. Giữ nút chỉ tăng một lần. Chống dội cho cả bấm và thả là 30 ms. RESET khởi động lại ở nấc 1.

| Nấc | Thời gian sáng | Thời gian tắt | Chu kỳ đầy đủ |
| --- | --- | --- | --- |
| 1 | 1000 ms | 1000 ms | 2 giây |
| 2 | 500 ms | 500 ms | 1 giây |
| 3 | 250 ms | 250 ms | 500 ms |
| 4 | 125 ms | 125 ms | 250 ms |
| 5 | 50 ms | 50 ms | 100 ms |

Firmware dùng HSI16 và SysTick 1 ms. Chương trình đặt ở `0x08000000`, dành 128 KiB Flash và 22 KiB SRAM liên tục. Chip còn có 10 KiB CCM SRAM riêng. Các tệp được build bằng Arm GNU GCC 12.2.1, không cần thư viện Arduino.

## Build và kiểm tra logic

Từ thư mục này, chạy với Arm GNU Toolchain có trên PATH.

```sh
make
make test
```

`make test` dùng trình biên dịch C trên máy để kiểm tra năm chu kỳ, chống dội, giữ nút, quay về nấc 1 và tràn bộ đếm thời gian. Kết quả build nằm trong `public/STM32Blink/`, gồm BIN, HEX và ELF. Chạy `make clean all` để biên dịch lại.

## Nạp qua USB DFU

1. Kết nối board bằng cáp USB có truyền dữ liệu. Giữ BOOT0, bấm rồi thả RESET, sau khoảng 0,5 giây thả BOOT0. Thiết bị sẽ hiện là STM32 Bootloader trong chế độ DFU.
2. Mở STM32CubeProgrammer trên máy đang cắm board, chọn USB rồi Connect.
3. Chọn `weact-g431-blink.hex`, dùng Download với Verify. Tệp HEX chứa địa chỉ nạp. Nếu dùng BIN, đặt địa chỉ bắt đầu là `0x08000000`.
4. Thả BOOT0, bấm RESET để chạy. Kiểm tra LED ở nấc 1, bấm KEY qua đủ năm nấc và giữ KEY để kiểm tra tốc độ chỉ thay đổi một lần.

Nếu dùng STM32CubeProgrammer CLI, kiểm tra thiết bị trước khi nạp.

```sh
STM32_Programmer_CLI -l usb
STM32_Programmer_CLI -c port=USB1 -d weact-g431-blink.hex -v
```

Lệnh nạp ghi đè chương trình hiện tại trong Flash ứng dụng. Sau khi nạp, dùng nút RESET theo bước 4. Máy Cloud của phiên làm việc này chưa có USB chuyển tiếp từ máy đang cắm board, nên việc xác nhận nạp và đo tốc độ LED trên phần cứng còn chờ kết nối thiết bị.

Tài liệu chân board và USB DFU của hãng nằm trong kho WeAct. [WeAct G431](https://github.com/WeActStudio/WeActStudio.STM32G431CoreBoard)
