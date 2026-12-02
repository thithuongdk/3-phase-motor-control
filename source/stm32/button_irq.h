#ifndef WEACT_BUTTON_IRQ_H
#define WEACT_BUTTON_IRQ_H

#include <stddef.h>
#include <stdint.h>

// EXTI STM32G4, cac thanh ghi dau tien cua bank 1.
struct ExtiRegisters {
    volatile uint32_t imr1, emr1, rtsr1, ftsr1, swier1, pr1;
};
static_assert(offsetof(ExtiRegisters, pr1) == 0x14, "EXTI PR1 offset");

// PB0 -> EXTI0, PB1 -> EXTI1. Ma port B = 1 trong SYSCFG_EXTICR1.
// Bat canh xuong de nhan nut va canh len de nha nut, dung pull-up noi.
static inline void configure_button_interrupts(volatile uint32_t *exticr1, ExtiRegisters *exti)
{
    exti->imr1 &= ~3U;
    *exticr1 = (*exticr1 & ~0xffU) | 0x11U;
    exti->rtsr1 |= 3U;
    exti->ftsr1 |= 3U;
    exti->pr1 = 3U; // Ghi 1 de xoa hai co pending cu.
    exti->imr1 |= 3U;
}

#endif
