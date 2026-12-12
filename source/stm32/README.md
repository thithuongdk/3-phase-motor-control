# WeAct STM32G431CBU6 - TIM1 SVPWM, ngat nut va LED 7 muc

Firmware C++17 cho board QFN48, dung HSI16 16 MHz, TIM1 va SysTick.

## Noi day

| Tin hieu | GPIO / nhan board | Giac | Chuc nang |
| --- | --- | --- | --- |
| UH | PA8 / A8 | P1.10 | TIM1_CH1 AF6 -> PWM H driver U |
| UL | PB13 / B13 | P1.6 | TIM1_CH1N AF6 -> PWM L driver U |
| VH | PA9 / A9 | P1.11 | TIM1_CH2 AF6 -> PWM H driver V |
| VL | PB14 / B14 | P1.7 | TIM1_CH2N AF6 -> PWM L driver V |
| WH | PA10 / A10 | P1.12 | TIM1_CH3 AF6 -> PWM H driver W |
| WL | PB15 / B15 | P1.8 | TIM1_CH3N AF4 -> PWM L driver W |
| TANG | PB0 / B0 | P2.9 | Nut thuong ho noi GND, input pull-up, EXTI0 |
| GIAM | PB1 / B1 | P2.10 | Nut thuong ho noi GND, input pull-up, EXTI1 |
| LED | PC6 / C6 | P1.9 | LED xanh co san, sang muc cao |
| GND | GND | P2.3/P2.4 | COM dau vao PWM cua driver va hai nut |

Nhin mat chip, USB-C ben trai. Cum P2 phia tren, cot thu 5 tinh tu USB co B0 sat chip va B1 sat mep board. KEY tren board la PC13, BOOT0 la PB8. USB CDC va ROM DFU dung PA11/PA12; SWD dung PA13/PA14. Phia gate cach ly cua driver noi COM/emitter rieng tung kenh theo so do.

## Muc va LED

| Muc | Tan so dien | Chieu | LED sang | LED tat |
| --- | --- | --- | --- | --- |
| -3 | 50 Hz | Nghich | 125 ms | 375 ms |
| -2 | 30 Hz | Nghich | 250 ms | 750 ms |
| -1 | 15 Hz | Nghich | 500 ms | 1500 ms |
| 0 | Tat ca 6 PWM | Dung | Tat lien tuc | Tat lien tuc |
| +1 | 15 Hz | Thuan | 1500 ms | 500 ms |
| +2 | 30 Hz | Thuan | 750 ms | 250 ms |
| +3 | 50 Hz | Thuan | 375 ms | 125 ms |

LED chi bao muc DUOC CHON, tan so PWM co the dang chuyen dan. Khoi dong va RESET ve 0. Moi lan nhan doi mot muc, giu nut chi doi mot lan, gioi han tai -3/+3. Hai nut cung nhan thi giu nguyen muc.

EXTI0/EXTI1 bat ca canh len va xuong. Handler chi xoa co va tang bo dem canh. SysTick doc lai GPIO khi bo dem canh thay doi, xac nhan muc on dinh 30 ms, cap nhat lenh va LED. Bo dem the he tranh mat canh khi SysTick bi EXTI chen vao. Thu tu uu tien la TIM1, EXTI, SysTick.

## PWM va chuyen muc

- TIM1 center-aligned, PSC = 0, ARR = 800, clock 16 MHz -> carrier 10 kHz.
- RCR = 1 -> update moi chu ky 100 us. CCR1/2/3 co preload, nap dong bo.
- CH1/2/3 va CH1N/2N/3N active high, DTG = 64, CKD = 0 -> dead time 4 us.
- LUT sin Q15 va common-mode min/max tao duty SVPWM. Bien do V/f tang den 50 Hz, modulation toi da 0.9.
- Ramp 1 milli-Hz moi khung = 10 Hz/s. Tu 0 den 15/30/50 Hz mat 1.5/3/5 giay.
- Chon 0 tat MOE ngay, ca sau ngo ve idle low. Rotor tiep tuc truot theo quan tinh.
- Doi chieu truc tiep ha tan so ve 0, tat PWM va nghi 200 ms truoc khi tang theo chieu moi. Lenh 0 cung giu khoang nghi truoc lan chay tiep.
- Moi lan khoi dong PWM cho mot update nap duty hop le truoc khi mo MOE.
- Ngoai le CPU hoac ISR TIM1 chua xong khi update moi toi se tat PWM, dua sau chan ve GPIO low va dung cho RESET.

Giao dien web dung ramp nhanh de quan sat bo giai. Tham so vat ly cua firmware o `pwm.h` va `tim1.h`. Motor hien co 12 cuon stator, 4 nhom U/V/W. Toc do RPM phu thuoc so doi cuc rotor va do truot cua motor.

## Tep source

- `main.cpp` noi clock, GPIO, EXTI, NVIC, SysTick va TIM1.
- `blink.h` xu ly chong doi, muc va mau LED.
- `button_irq.h` route PB0/PB1 vao EXTI0/EXTI1.
- `pwm.h` tao duty, ramp va logic dao chieu.
- `tim1.h` cau hinh thanh ghi timer, alternate function va idle low.
- `usb_cdc.cpp` xu ly cong USB CDC va gui tan so tu vong lap chinh.
- `startup.S` bang vector cho SysTick, EXTI0/1, TIM1_UP_TIM16 va ngoai le.
- `stm32g431cb.ld` Flash 128 KiB, SRAM lien tuc 22 KiB, stack toi thieu 1 KiB.
- `test_blink.cpp`, `test_pwm.cpp` kiem tra tren PC bang C++17.

## Build va nap

Tu goc repo, can Arm GNU Toolchain tren PATH.

```sh
make -C source/stm32 all test
```

San pham o `public/STM32Blink/weact-g431-blink.bin`, `.hex`, `.elf`. Ten tep duoc giu on dinh cho link tai tren web. BIN nap tai `0x08000000`, HEX da co dia chi.

Giu BOOT0 khi cam USB, cho 1 giay roi tha, hoac giu BOOT0 va bam/tha RESET. Board hien `0483:df11` trong DFU.

```sh
dfu-util -l
dfu-util -d 0483:df11 -a 0 -s 0x08000000 -D public/STM32Blink/weact-g431-blink.bin
```

Sau khi nap, doc lai dung so byte BIN de so sanh. Tha BOOT0 va bam RESET de khoi dong tu Flash.

Sau khi khoi dong tu Flash, firmware tao cong serial USB CDC ACM. Khi cong mo, board gui dong ASCII `STM32G431,<milliHz>\n` moi 50 ms. Vi du, `STM32G431,15000` la 15 Hz. Gia tri la do lon tan so dien firmware dang ap dung. Khi tat PWM hoac nghi de dao chieu, gia tri ve 0. Web mo cong o 115200 baud danh nghia va hien thi Hz.

Che do CDC dung VID/PID dung chung `16C0:27DD` va driver CDC co san cua he dieu hanh. Trinh duyet yeu cau chon cong COM. [Quy tac USB ID dung chung](https://github.com/obdev/v-usb/blob/master/usbdrv/USB-IDs-for-free.txt)

Test PC kiem route AF cua sau chan, EXTI hai canh, cau hinh carrier/dead time/preload, ramp, dao chieu, gioi han duty tren toan vong dien va tat muc 0. File ARM da duoc kiem bang mo phong CPU cho luong khoi dong, bang vector, thanh ghi GPIO/TIM1/EXTI va hanh vi nut. Viec do tan so/dead time tai chan va chay motor can thiet bi do tren phan cung.

Tham chieu chinh thuc. [ST RM0440](https://www.st.com/resource/en/reference_manual/rm0440-stm32g4-series-advanced-armbased-32bit-mcus-stmicroelectronics.pdf), [ST CMSIS STM32G431](https://github.com/STMicroelectronics/cmsis-device-g4/blob/master/Include/stm32g431xx.h), [WeAct QFN48](https://github.com/WeActStudio/WeActStudio.STM32G431CoreBoard/tree/master/Hardware/QFN48).
