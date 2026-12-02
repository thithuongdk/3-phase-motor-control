/*
 * WEACT STM32G431CBU6 / QFN48 - Hai nut va LED bao 7 muc.
 *
 * NOI DAY TREN BOARD
 *   PB0 / B0 / P2.9  / pad 17 : nut TANG, nhan noi xuong GND.
 *   PB1 / B1 / P2.10 / pad 18 : nut GIAM, nhan noi xuong GND.
 *   PC6 / C6 / P1.9  / pad 29 : LED xanh co san, muc cao bat LED.
 *   GND / P2.3 hoac P2.4      : chan chung cua hai nut ngoai.
 *   PC13 / C13                : nut KEY co san tren board.
 *   PB8 / B8                  : nut BOOT0 de vao ROM DFU.
 *   NRST                      : nut RESET, khoi dong lai o muc 0.
 *
 * DE TIM B0/B1
 *   Nhin mat co chip, USB-C ben trai. Cum P2 nam phia tren board.
 *   Dem tu USB sang phai, cot thu 5 co B0 o hang sat chip va B1 o
 *   hang sat mep board. Chu in B0/B1 tuong ung GPIO PB0/PB1.
 *
 * QUY UOC LED
 *   Muc  0       : tat lien tuc.
 *   Muc -1/-2/-3 : sang 25%, tat 75% chu ky.
 *   Muc +1/+2/+3 : sang 75%, tat 25% chu ky.
 *   Do lon 1/2/3 : chu ky 2000/1000/500 ms.
 *   Moi lan nhan doi mot muc, gioi han -3..+3, chong doi 30 ms.
 *
 * LUONG CHAY
 *   Reset_Handler -> main -> HSI16 -> GPIO -> SysTick 1 ms.
 *   Vong lap doc hai nut, cap nhat muc va LED, roi ngu bang WFI.
 *   SysTick danh thuc CPU moi ms. Logic thoi gian nam trong blink.h.
 *   Firmware hien tai thuc hien hai nut va LED. Web co mo hinh PWM
 *   TIM1 rieng de mo phong tang driver va motor.
 *
 * MAP NGOAI VI TRONG THIET KE WEB
 *   UH / PA8  / P1.10 : TIM1_CH1,  AF6.
 *   UL / PB13 / P1.6  : TIM1_CH1N, AF6.
 *   VH / PA9  / P1.11 : TIM1_CH2,  AF6.
 *   VL / PB14 / P1.7  : TIM1_CH2N, AF6.
 *   WH / PA10 / P1.12 : TIM1_CH3,  AF6.
 *   WL / PB15 / P1.8  : TIM1_CH3N, AF4.
 *   USB-C dung PA11 D- va PA12 D+ cho ROM DFU.
 *   SWD dung PA13 DIO, PA14 CLK, 3V3 va GND.
 *   Sau ngo TIM1 tren duoc mo phong boi source/web/stm32-runtime.mjs.
 *   Ma GPIO duoi day cau hinh PB0, PB1 va PC6 cho ung dung nut/LED.
 *
 * Thanh ghi va bit cau hinh theo ST RM0440.
 */
#include "blink.h"

// Moi thanh ghi 32 bit phai doc/ghi truc tiep, tranh compiler giu gia tri cu.
#define REG32(address) (*(volatile uint32_t *)(address))

// RCC cap clock HSI16 va cho phep truy cap GPIOB/GPIOC tren bus AHB2.
#define RCC_CR       REG32(0x40021000U)
#define RCC_CFGR     REG32(0x40021008U)
#define RCC_AHB2ENR  REG32(0x4002104CU)

// MODER chon che do chan, PUPDR chon dien tro keo, IDR doc muc chan.
#define GPIOB_MODER  REG32(0x48000400U)
#define GPIOB_PUPDR  REG32(0x4800040CU)
#define GPIOB_IDR    REG32(0x48000410U)

// BSRR cho phep bat/tat PC6 bang mot lan ghi, khong sua cac chan khac.
#define GPIOC_MODER  REG32(0x48000800U)
#define GPIOC_OTYPER REG32(0x48000804U)
#define GPIOC_SPEED  REG32(0x48000808U)
#define GPIOC_PUPDR  REG32(0x4800080CU)
#define GPIOC_BSRR   REG32(0x48000818U)

// SysTick la bo dem Cortex-M4, VTOR chon bang vector ngat trong Flash.
#define SYSTICK_CTRL REG32(0xE000E010U)
#define SYSTICK_LOAD REG32(0xE000E014U)
#define SYSTICK_VAL  REG32(0xE000E018U)
#define SCB_VTOR     REG32(0xE000ED08U)

#define LED_PIN (1U << 6)
#define INCREASE_PIN (1U << 0)
#define DECREASE_PIN (1U << 1)

// Bien dung chung voi ngat. Phep tru uint32_t trong blink.h xu ly tran bo dem.
static volatile uint32_t milliseconds;

// Giu ten ham theo ABI C de vector trong startup.S tim dung dia chi ham ngat.
extern "C" void SysTick_Handler(void)
{
    ++milliseconds;
}

int main(void)
{
    // Dia chi nap ung dung. ROM DFU chuyen quyen cho Reset_Handler tai day.
    SCB_VTOR = 0x08000000U;

    // HSION = bit 8, HSIRDY = bit 10. Cho clock on dinh truoc khi chon HSI.
    RCC_CR |= 1U << 8;
    while ((RCC_CR & (1U << 10)) == 0U) {}
    // SW = 01 chon HSI16. SWS = 01 xac nhan da chuyen clock thanh cong.
    RCC_CFGR = (RCC_CFGR & ~3U) | 1U;
    while ((RCC_CFGR & 12U) != 4U) {}
    // HPRE, PPRE1, PPRE2 = 0. Clock CPU, AHB va APB deu la 16 MHz.
    RCC_CFGR &= ~((15U << 4) | (7U << 8) | (7U << 11));

    // GPIOBEN = bit 1, GPIOCEN = bit 2. Doc lai de clock kip co hieu luc.
    RCC_AHB2ENR |= (1U << 1) | (1U << 2);
    (void)RCC_AHB2ENR;

    // PB0/PB1 o che do input (MODER = 00), pull-up (PUPDR = 01).
    // Nut nha doc 1, nut noi GND doc 0. Hai chan dung chung boi GPIOB_IDR.
    GPIOB_MODER &= ~15U;
    GPIOB_PUPDR = (GPIOB_PUPDR & ~15U) | 5U;

    // Tat LED truoc khi chuyen PC6 sang output de khoi dong o muc 0.
    // BSRR bit 16+6 reset PC6. MODER = 01, push-pull, toc do thap, bo pull.
    GPIOC_BSRR = LED_PIN << 16;
    GPIOC_MODER = (GPIOC_MODER & ~(3U << 12)) | (1U << 12);
    GPIOC_OTYPER &= ~LED_PIN;
    GPIOC_SPEED &= ~(3U << 12);
    GPIOC_PUPDR &= ~(3U << 12);

    // 16000 nhip HSI16 = 1 ms. CTRL = 7 bat counter, ngat va clock CPU.
    SYSTICK_LOAD = 16000U - 1U;
    SYSTICK_VAL = 0U;
    SYSTICK_CTRL = 7U;

    // Khoi tao tat ca truong ve 0, gom muc 0, nut da nha va LED dang tat.
    BlinkState blink = {};
    for (;;) {
        // Chup ca hai nut trong mot lan doc de xu ly nhan dong thoi.
        const uint32_t inputs = GPIOB_IDR;
        blink_update(&blink, milliseconds,
                     (inputs & INCREASE_PIN) == 0U,
                     (inputs & DECREASE_PIN) == 0U);
        GPIOC_BSRR = blink.led_on ? LED_PIN : LED_PIN << 16;
        // Cho ngat SysTick tiep theo, khong dung delay chan vong lap.
        __asm volatile ("wfi");
    }
}
