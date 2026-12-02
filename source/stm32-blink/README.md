# Hai nút và LED báo 7 mức trên WeAct STM32G431CBU6

Firmware dùng LED xanh PC6 của board QFN48 và hai nút nhấn thường hở lắp ngoài. Nút Tăng nối PB0/B0 (P2.9) với GND, nút Giảm nối PB1/B1 (P2.10) với GND. Hai ngõ vào dùng pull-up nội, nhấn tác động mức thấp. Nút KEY có sẵn trên board nối PC13, còn BOOT0 nối PB8.

Khởi động và RESET về mức 0, LED tắt liên tục. Mỗi lần nhấn Tăng hoặc Giảm đổi một mức trong −3…0…+3, giới hạn tại hai đầu. Chống dội bấm/thả 30 ms. Giữ nút chỉ đổi một lần. Nhấn cả hai nút cùng lúc giữ nguyên mức, thả nút trước khi thao tác tiếp.

| Mức | Sáng | Tắt | Chu kỳ |
| --- | --- | --- | --- |
| −3 | 125 ms | 375 ms | 500 ms |
| −2 | 250 ms | 750 ms | 1000 ms |
| −1 | 500 ms | 1500 ms | 2000 ms |
| 0 | Tắt liên tục | Tắt liên tục | — |
| +1 | 1500 ms | 500 ms | 2000 ms |
| +2 | 750 ms | 250 ms | 1000 ms |
| +3 | 375 ms | 125 ms | 500 ms |

Mức nghịch có thời gian sáng bằng 25% chu kỳ. Mức thuận có thời gian sáng bằng 75% chu kỳ. PC6 xuất mức cao khi LED sáng.

Bản firmware này xử lý hai nút và LED báo mức. Các GPIO dùng cho PWM motor trong thiết kế web chưa được cấu hình trong bản này.

Bản BIN hiện tại dài 1032 byte, đã nạp vào board serial `208435863130` tại `0x08000000` qua DFU và đọc lại khớp từng byte. SHA-256 là `c56a27104d113bf28e4f6111492b11eb86edcc9905b203cac6d3b75bf1a9c1bd`.

## Build và kiểm tra

Firmware dùng HSI16 và SysTick 1 ms, đặt ở `0x08000000`, dành 128 KiB Flash và 22 KiB SRAM liên tục. Chip còn có 10 KiB CCM SRAM riêng. Build dùng Arm GNU GCC, không cần thư viện Arduino.

```sh
make
make test
```

Kết quả build trong `public/STM32Blink/` gồm `weact-g431-blink.bin`, `.hex` và `.elf`. Test trên máy kiểm tra cả hai nút, giới hạn ±3, đi qua 0, chống dội, giữ nút, nhấn đồng thời, toàn bộ thời gian sáng/tắt và tràn bộ đếm SysTick.

## Nạp qua USB DFU

Kết nối cáp USB có truyền dữ liệu. Giữ BOOT0, bấm rồi thả RESET, sau khoảng 0,5 giây thả BOOT0. Hoặc giữ BOOT0 khi cắm cáp USB rồi thả sau 1 giây. Board hiện dưới tên DFU in FS Mode, VID/PID `0483:df11`.

```sh
dfu-util -l
dfu-util -d 0483:df11 -a 0 -s 0x08000000 -D ../../public/STM32Blink/weact-g431-blink.bin
```

Đọc lại đúng số byte của BIN và so sánh trước khi cho chạy. Thả BOOT0 và bấm RESET để khởi động. Kiểm tra mức 0 tắt LED, nhấn hai nút ngoài qua đủ bảy mức và kiểm tra hai đầu ±3.

Chân board được đối chiếu với sơ đồ QFN48 V1.0 và mã `board.h`/`board.c` của hãng. [WeAct STM32G431](https://github.com/WeActStudio/WeActStudio.STM32G431CoreBoard)
