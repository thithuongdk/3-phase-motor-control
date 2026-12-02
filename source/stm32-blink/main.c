#include "blink.h"

// STM32G431CBU6, WeAct QFN48 board. Register addresses follow RM0440.
#define REG32(address) (*(volatile uint32_t *)(address))
#define RCC_CR       REG32(0x40021000U)
#define RCC_CFGR     REG32(0x40021008U)
#define RCC_AHB2ENR  REG32(0x4002104CU)
#define GPIOB_MODER  REG32(0x48000400U)
#define GPIOB_PUPDR  REG32(0x4800040CU)
#define GPIOB_IDR    REG32(0x48000410U)
#define GPIOC_MODER  REG32(0x48000800U)
#define GPIOC_OTYPER REG32(0x48000804U)
#define GPIOC_SPEED  REG32(0x48000808U)
#define GPIOC_PUPDR  REG32(0x4800080CU)
#define GPIOC_BSRR   REG32(0x48000818U)
#define SYSTICK_CTRL REG32(0xE000E010U)
#define SYSTICK_LOAD REG32(0xE000E014U)
#define SYSTICK_VAL  REG32(0xE000E018U)
#define SCB_VTOR     REG32(0xE000ED08U)

#define LED_PIN (1U << 6)
#define INCREASE_PIN (1U << 0)
#define DECREASE_PIN (1U << 1)

static volatile uint32_t milliseconds;

void SysTick_Handler(void)
{
    ++milliseconds;
}

int main(void)
{
    SCB_VTOR = 0x08000000U;
    // Use the internal 16 MHz oscillator and AHB/APB dividers of one.
    RCC_CR |= 1U << 8;
    while ((RCC_CR & (1U << 10)) == 0U) {}
    RCC_CFGR = (RCC_CFGR & ~3U) | 1U;
    while ((RCC_CFGR & 12U) != 4U) {}
    RCC_CFGR &= ~((15U << 4) | (7U << 8) | (7U << 11));

    RCC_AHB2ENR |= (1U << 1) | (1U << 2);
    (void)RCC_AHB2ENR;
    // PB0/PB1 external buttons, active low with internal pull-ups.
    GPIOB_MODER &= ~15U;
    GPIOB_PUPDR = (GPIOB_PUPDR & ~15U) | 5U;
    // PC6 is the active-high user LED on the QFN48 board.
    GPIOC_BSRR = LED_PIN << 16;
    GPIOC_MODER = (GPIOC_MODER & ~(3U << 12)) | (1U << 12);
    GPIOC_OTYPER &= ~LED_PIN;
    GPIOC_SPEED &= ~(3U << 12);
    GPIOC_PUPDR &= ~(3U << 12);

    SYSTICK_LOAD = 16000U - 1U;
    SYSTICK_VAL = 0U;
    SYSTICK_CTRL = 7U;

    BlinkState blink = {0};
    for (;;) {
        const uint32_t inputs = GPIOB_IDR;
        blink_update(&blink, milliseconds,
                     (inputs & INCREASE_PIN) == 0U,
                     (inputs & DECREASE_PIN) == 0U);
        GPIOC_BSRR = blink.led_on ? LED_PIN : LED_PIN << 16;
        __asm volatile ("wfi");
    }
}
