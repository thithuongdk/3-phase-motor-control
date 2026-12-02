#ifndef WEACT_TIM1_H
#define WEACT_TIM1_H

#include <stddef.h>
#include <stdint.h>
#include "pwm.h"

// Cac thanh ghi lien tuc tu TIM1_CR1 den TIM1_BDTR theo ST RM0440.
// Dung cung cau truc cho dia chi phan cung va test thanh ghi tren PC.
struct Tim1Registers {
    volatile uint32_t cr1, cr2, smcr, dier, sr, egr;
    volatile uint32_t ccmr1, ccmr2, ccer, cnt, psc, arr, rcr;
    volatile uint32_t ccr1, ccr2, ccr3, ccr4, bdtr;
};
static_assert(offsetof(Tim1Registers, ccer) == 0x20, "TIM1 CCER offset");
static_assert(offsetof(Tim1Registers, ccr1) == 0x34, "TIM1 CCR1 offset");
static_assert(offsetof(Tim1Registers, bdtr) == 0x44, "TIM1 BDTR offset");
constexpr uint32_t timer_main_output = 1U << 15;

// PSC = 0, ARR = 800, center-aligned, RCR = 1 -> ngat update 10 kHz.
// PWM1 + preload tren CH1/2/3, cuc tinh H va L deu active high.
static inline void configure_tim1(Tim1Registers *timer)
{
    timer->cr1 = 0;
    timer->cr2 = 0; // OIS1/1N/2/2N/3/3N = 0, tat la muc thap.
    timer->smcr = 0;
    timer->dier = 0;
    timer->ccer = 0;
    timer->psc = 0;
    timer->arr = pwm_reload;
    timer->rcr = 1;
    timer->cnt = 0;
    timer->ccr1 = timer->ccr2 = timer->ccr3 = pwm_reload / 2;
    timer->ccr4 = 0;
    timer->ccmr1 = 0x6868; // OC1M/OC2M = 110, OC1PE/OC2PE = 1.
    timer->ccmr2 = 0x68;   // OC3M = 110, OC3PE = 1.
    timer->ccer = 0x555;   // CC1E/1NE, CC2E/2NE, CC3E/3NE = 1.
    // OSSI/OSSR giu quyen dieu khien va dua tat ca ngo ve idle low khi MOE = 0.
    // AOE = 0, BKE = 0. MOE chi duoc mo boi phan mem sau khi duty da nap.
    timer->bdtr = pwm_dead_ticks | (1U << 10) | (1U << 11);
    timer->cr1 = (1U << 5) | (1U << 7); // CMS = 01, ARPE = 1, CKD = 00.
    timer->egr = 1; // UG nap PSC, ARR, RCR va ba CCR tu preload.
    timer->sr = 0;
    timer->dier = 1; // UIE, main se cho phep NVIC va CEN sau khi GPIO san sang.
}

// Duty ghi vao preload se co hieu luc tai update event tiep theo.
// Cho mot update nap duty hop le truoc khi mo MOE de bat dau phat xung.
static inline void apply_pwm_plan(Tim1Registers *timer, bool *prepared, const PwmPlan &plan)
{
    if (!plan.enabled) {
        timer->bdtr &= ~timer_main_output;
        *prepared = false;
        return;
    }
    timer->ccr1 = plan.compare[0];
    timer->ccr2 = plan.compare[1];
    timer->ccr3 = plan.compare[2];
    if (*prepared) timer->bdtr |= timer_main_output;
    *prepared = true;
}

// GPIO STM32G4. AFRH chua alternate function cua chan 8..15.
struct GpioRegisters {
    volatile uint32_t moder, otyper, speed, pupdr, idr, odr, bsrr, lckr, afrl, afrh;
};
static_assert(offsetof(GpioRegisters, afrh) == 0x24, "GPIO AFRH offset");
constexpr uint32_t phase_a_pins = 0x700;
constexpr uint32_t phase_b_pins = 0xe000;
constexpr uint32_t phase_a_modes = 0x3f0000;
constexpr uint32_t phase_b_modes = 0xfc000000;

// Dung GPIO output low trong luc khoi dong va khi co ngoai le.
static inline void force_pwm_low(GpioRegisters *a, GpioRegisters *b)
{
    a->bsrr = phase_a_pins << 16;
    b->bsrr = phase_b_pins << 16;
    a->otyper &= ~phase_a_pins;
    b->otyper &= ~phase_b_pins;
    a->moder = (a->moder & ~phase_a_modes) | 0x150000U;
    b->moder = (b->moder & ~phase_b_modes) | 0x54000000U;
}

// PA8/9/10 = AF6; PB13/14 = AF6; PB15 = AF4 theo DS12589, bang 13.
// Chi sua ba chan tren moi port, giu PB0/PB1 va PA11/12/13/14 rieng.
static inline void connect_pwm_pins(GpioRegisters *a, GpioRegisters *b)
{
    a->afrh = (a->afrh & ~0xfffU) | 0x666U;
    b->afrh = (b->afrh & ~0xfff00000U) | 0x46600000U;
    a->speed = (a->speed & ~phase_a_modes) | 0x150000U;
    b->speed = (b->speed & ~phase_b_modes) | 0x54000000U;
    a->pupdr = (a->pupdr & ~phase_a_modes) | 0x2a0000U;
    b->pupdr = (b->pupdr & ~phase_b_modes) | 0xa8000000U;
    a->moder = (a->moder & ~phase_a_modes) | 0x2a0000U;
    b->moder = (b->moder & ~phase_b_modes) | 0xa8000000U;
}

#endif
