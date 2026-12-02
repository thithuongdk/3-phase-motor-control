#include "blink.h"

// STM32G431CBU6, WeAct QFN48 board. Register addresses follow RM0440.
#define REG32(address) (*(volatile uint32_t *)(address))
#define RCC_CR       REG32(0x40021000U)
#define RCC_CFGR     REG32(0x40021008U)
#define RCC_AHB2ENR  REG32(0x4002104CU)
#define GPIOC_MODER  REG32(0x48000800U)
#define GPIOC_OTYPER REG32(0x48000804U)
#define GPIOC_SPEED  REG32(0x48000808U)
#define GPIOC_PUPDR  REG32(0x4800080CU)
#define GPIOC_IDR    REG32(0x48000810U)
#define GPIOC_BSRR   REG32(0x48000818U)
#define SYSTICK_CTRL REG32(0xE000E010U)
#define SYSTICK_LOAD REG32(0xE000E014U)
#define SYSTICK_VAL  REG32(0xE000E018U)
#define SCB_VTOR     REG32(0xE000ED08U)

#define LED_PIN (1U << 6)
#define KEY_PIN (1U << 13)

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

    RCC_AHB2ENR |= 1U << 2;
    (void)RCC_AHB2ENR;
    // PC6 LED, push-pull output. PC13 KEY, active high with pull-down.
    GPIOC_BSRR = LED_PIN << 16;
    GPIOC_MODER = (GPIOC_MODER & ~((3U << 12) | (3U << 26))) | (1U << 12);
    GPIOC_OTYPER &= ~LED_PIN;
    GPIOC_SPEED &= ~(3U << 12);
    GPIOC_PUPDR = (GPIOC_PUPDR & ~((3U << 12) | (3U << 26))) | (2U << 26);

    SYSTICK_LOAD = 16000U - 1U;
    SYSTICK_VAL = 0U;
    SYSTICK_CTRL = 7U;

    BlinkState blink = {.led_on = true};
    for (;;) {
        blink_update(&blink, milliseconds, (GPIOC_IDR & KEY_PIN) != 0U);
        GPIOC_BSRR = blink.led_on ? LED_PIN : LED_PIN << 16;
        __asm volatile ("wfi");
    }
}
