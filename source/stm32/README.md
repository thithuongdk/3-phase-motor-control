# Hai nut va LED bao 7 muc tren WeAct STM32G431CBU6

Firmware dung LED xanh PC6 cua board QFN48 va hai nut nhan thuong ho lap ngoai. Nut Tang noi PB0/B0 (P2.9) voi GND, nut Giam noi PB1/B1 (P2.10) voi GND. Hai ngo vao dung pull-up noi, nhan tac dong muc thap. Nut KEY co san tren board noi PC13, con BOOT0 noi PB8.

Khoi dong va RESET ve muc 0, LED tat lien tuc. Moi lan nhan Tang hoac Giam doi mot muc trong −3…0…+3, gioi han tai hai dau. Chong doi bam/tha 30 ms. Giu nut chi doi mot lan. Nhan ca hai nut cung luc giu nguyen muc, tha nut truoc khi thao tac tiep.

| Muc | Sang | Tat | Chu ky |
| --- | --- | --- | --- |
| −3 | 125 ms | 375 ms | 500 ms |
| −2 | 250 ms | 750 ms | 1000 ms |
| −1 | 500 ms | 1500 ms | 2000 ms |
| 0 | Tat lien tuc | Tat lien tuc | — |
| +1 | 1500 ms | 500 ms | 2000 ms |
| +2 | 750 ms | 250 ms | 1000 ms |
| +3 | 375 ms | 125 ms | 500 ms |

Muc nghich co thoi gian sang bang 25% chu ky. Muc thuan co thoi gian sang bang 75% chu ky. PC6 xuat muc cao khi LED sang.

Ban firmware nay xu ly hai nut va LED bao muc. Cac GPIO dung cho PWM motor trong thiet ke web chua duoc cau hinh trong ban nay.

Ban C++ tao BIN 1032 byte, cung ma SHA-256 voi ban da nap vao board serial `208435863130` tai `0x08000000` qua DFU va doc lai khop tung byte. SHA-256 la `c56a27104d113bf28e4f6111492b11eb86edcc9905b203cac6d3b75bf1a9c1bd`.

## Build va kiem tra

Firmware dung HSI16 va SysTick 1 ms, dat o `0x08000000`, danh 128 KiB Flash va 22 KiB SRAM lien tuc. Chip con co 10 KiB CCM SRAM rieng. Build dung Arm GNU G++ voi C++17. `main.cpp` la diem vao, `blink.h` chua logic co the test tren PC.

```sh
make
make test
```

Ket qua build trong `public/STM32Blink/` gom `weact-g431-blink.bin`, `.hex` va `.elf`. Test tren may kiem tra ca hai nut, gioi han ±3, di qua 0, chong doi, giu nut, nhan dong thoi, toan bo thoi gian sang/tat va tran bo dem SysTick.

## Nap qua USB DFU

Ket noi cap USB co truyen du lieu. Giu BOOT0, bam roi tha RESET, sau khoang 0,5 giay tha BOOT0. Hoac giu BOOT0 khi cam cap USB roi tha sau 1 giay. Board hien duoi ten DFU in FS Mode, VID/PID `0483:df11`.

```sh
dfu-util -l
dfu-util -d 0483:df11 -a 0 -s 0x08000000 -D ../../public/STM32Blink/weact-g431-blink.bin
```

Doc lai dung so byte cua BIN va so sanh truoc khi cho chay. Tha BOOT0 va bam RESET de khoi dong. Kiem tra muc 0 tat LED, nhan hai nut ngoai qua du bay muc va kiem tra hai dau ±3.

Chan board duoc doi chieu voi so do QFN48 V1.0 va ma `board.h`/`board.c` cua hang. [WeAct STM32G431](https://github.com/WeActStudio/WeActStudio.STM32G431CoreBoard)
