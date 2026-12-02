# WeAct STM32G431CBU6

Project gom firmware C++ cho board WeAct QFN48, web mo phong motor ba pha va cac file de nap qua USB DFU.

Web production tai https://3-phase-motor-control.vercel.app/.

## Cau truc

```text
source/
  stm32/                     Firmware C++17 cho board that
    main.cpp                 Khoi tao clock, GPIO, SysTick va vong lap chinh
    blink.h                  Hai nut, 7 muc va quy uoc LED
    startup.S                Vector ngat va khoi tao RAM
    stm32g431cb.ld            Bo tri Flash/RAM
    test_blink.cpp           Test logic tren PC
    Makefile                 Build BIN, HEX, ELF
    README.md                Dau day, build va nap
  web/                       Ma giao dien va mo hinh PWM trong trinh duyet
    panel.mjs                Diem vao giao dien
    stm32-runtime.mjs        Mo hinh TIM1 va quy uoc LED
    transform-*.mjs          Bien doi UVW -> alpha-beta -> dq
    frequency-plot.mjs       Do thi tan so
    stm32-runtime.test.mjs   Test mo hinh PWM va LED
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

Firmware hien tai doc hai nut ngoai va phat mau LED PC6 cho 7 muc -3..+3. Khoi dong o muc 0, LED tat. Nut TANG noi B0/PB0 voi GND, nut GIAM noi B1/PB1 voi GND. Moi lan nhan doi mot muc, chong doi 30 ms, gioi han tai -3 va +3.

LED nghich sang 25% chu ky, LED thuan sang 75% chu ky. Do lon 1/2/3 dung chu ky 2000/1000/500 ms. Khoi GPIO duoc ghi chu chi tiet trong `main.cpp`. Web co mo hinh PWM TIM1 cho tang cong suat va motor, chay trong trinh duyet.

Xem [huong dan firmware va map chan](source/stm32/README.md) va [huong dan web](source/web/README.md).

## Build firmware va test

Can Arm GNU Toolchain voi `arm-none-eabi-g++`, `objcopy`, `size` tren PATH. Test tren may tinh dung compiler C++17.

```sh
make -C source/stm32 all test
node source/web/stm32-runtime.test.mjs
```

File BIN/HEX/ELF duoc tao trong `public/STM32Blink/`. BIN nap tai `0x08000000`, HEX da chua dia chi. Chu thich trong source C++, assembly, linker script va ma web tu viet dung tieng Viet khong dau.

## Build va chay web

```sh
npx --yes esbuild source/web/panel.mjs --bundle --format=esm --outfile=public/panel.js
python3 -m http.server 5178 --directory public
```

Mo http://localhost:5178. Vercel phuc vu `public/` theo `vercel.json`. Nguon CircuitJS va patch nam trong `source/web/circuitjs/` de build lai bo giai khi can.
