# WeAct STM32G431CBU6

Board và mô phỏng có 33 mức từ −16 đến +16. Mức âm chạy nghịch, mức dương chạy thuận và mức 0 dừng. Khi kết nối USB, công tắc trên web chọn dùng nút trên board hoặc nút mô phỏng. Mô phỏng đồng bộ mức đặt và tần số điện đang phát từ board.

Board WeAct STM32G431CBU6 nhận 5 V qua USB Type-C hoặc VCC, bộ ổn áp trên board tạo 3,3 V cho chip. Mỗi bo gate driver nhận 24 VDC, qua hai kênh DC/DC cách ly A2415S để cấp 15 V cho HCPL-3120 nhánh trên và dưới. Mỗi COM đầu ra nối VEE và emitter của IGBT tương ứng. Chú thích nguồn STM32 nằm trong sơ đồ con WEACT-G431, mở bằng cách bấm đúp board trong mạch. Chú thích 24 V → 15 V nằm trong các khối driver.

Project gom firmware C++ cho board WeAct QFN48, web mo phong motor ba pha va cac file de nap qua USB DFU.

Web production tai https://3-phase-motor-control.vercel.app/.

## Cau truc

```text
source/
  stm32/                     Firmware C++17 cho board that
    main.cpp                 Khoi tao clock, GPIO, SysTick va vong lap chinh
    blink.h                  Chong doi hai nut va LED
    button_irq.h             Route PB0/PB1 vao EXTI0/EXTI1
    pwm.h                    V/f SVPWM, ramp va dao chieu
    tim1.h                   Cau hinh TIM1 va sau chan AF
    startup.S                Vector ngat va khoi tao RAM
    stm32g431cb.ld            Bo tri Flash/RAM
    test_blink.cpp           Test nut va LED tren PC
    test_pwm.cpp             Test PWM va route thanh ghi
    Makefile                 Build BIN, HEX, ELF
    README.md                Dau day, build va nap
  web/                       Ma giao dien va mo hinh PWM trong trinh duyet
    panel.mjs                Diem vao giao dien
    stm32-runtime.mjs        Mo hinh TIM1 va 33 nac tan so web
    transform-*.mjs          Bien doi UVW -> alpha-beta -> dq
    frequency-plot.mjs       Do thi tan so
    stm32-runtime.test.mjs   Test mo hinh PWM va cac nac tan so
    circuitjs/               Nguon goc, commit va patch CircuitJS
public/                      Cac tep Vercel phuc vu
  index.html                 Trang web
  panel.js                   Bundle giao dien
  STM32Blink/                File nap firmware
    weact-g431-blink.bin
    weact-g431-blink.hex
    weact-g431-blink.elf
  stm32-inverter.circuitjs    Mach mo phong
  assets/                    Anh board
  falstad/                   Bo giai CircuitJS
  licenses/                  Giay phep phan mem
vercel.json                  Cau hinh phuc vu public/
```

## Firmware tren board

Firmware C++ dung TIM1 phat PWM doi xung 10 kHz, dead time 4 us tren PA8/PA9/PA10 va PB13/PB14/PB15. HSI16 cap clock 16 MHz cho CPU va timer. PB15 dung AF4, nam chan PWM con lai dung AF6.

Nut TANG noi B0/PB0 voi GND, nut GIAM noi B1/PB1 voi GND. Ngat EXTI0/EXTI1 ghi nhan ca canh nhan va tha. SysTick 1 ms xac nhan on dinh 30 ms. Giu nut chi doi mot muc, gioi han -16..+16. TIM1 co uu tien ngat cao nhat, EXTI o giua, SysTick thap hon.

Tan so board va mo phong moi chieu gom 5, 10, 30, 50, 70, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900 va 1.000 Hz. Tan so board chuyen dan 10 Hz/s. Doi chieu truc tiep ha ve 0 va nghi 200 ms. Chon muc 0 tat ngay ca sau ngo, rotor tiep tuc truot theo quan tinh. Ngoai le CPU hoac qua han xu ly TIM1 dua PWM ve low va dung de cho RESET.

LED C6 chi bao muc dat. Muc 0 tat, muc am sang 25% chu ky, muc duong sang 75%. Chu ky ngan dan khi do lon muc tang.

Web mo phong cung cac chan PWM va dead time, dung ramp nhanh o che do doc lap. Tren 50 Hz, firmware va mo hinh giu bien do dien ap o muc co so.

Sau khi nap firmware, mo web bang Chrome hoac Edge tren may tinh, bam **Ket noi STM32** va chon cong COM cua board. Doi nguon dieu khien dua board ve 0. Neu mat ket noi khi dung nut mo phong, firmware dua PWM ve 0 va tra quyen cho nut tren board.

Xem [huong dan firmware va map chan](source/stm32/README.md) va [huong dan web](source/web/README.md).

## Build firmware va test

Can Arm GNU Toolchain voi `arm-none-eabi-g++`, `objcopy`, `size` tren PATH. Test tren may tinh dung compiler C++17.

```sh
make -C source/stm32 all test
node source/web/stm32-runtime.test.mjs
node source/web/stm32-live.test.mjs
```

File BIN/HEX/ELF duoc tao trong `public/STM32Blink/`. BIN nap tai `0x08000000`, HEX da chua dia chi. Chu thich trong source C++, assembly, linker script va ma web tu viet dung tieng Viet khong dau.

## Build va chay web

```sh
npx --yes esbuild source/web/panel.mjs --bundle --format=esm --outfile=public/panel.js
python3 -m http.server 5178 --directory public
```

Mo http://localhost:5178. Vercel phuc vu `public/` theo `vercel.json`. Nguon CircuitJS va patch nam trong `source/web/circuitjs/` de build lai bo giai khi can.
