/* Kiem tra PWM, dung/dao chieu va thanh ghi TIM1/EXTI tren PC.
 * Cac gia tri route AF va bit thanh ghi duoc doi chieu ST DS12589/RM0440.
 */
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include "tim1.h"
#include "button_irq.h"

static void check_plan(const PwmPlan &plan)
{
    if (!plan.enabled) return;
    for (const uint16_t compare : plan.compare) {
        // Hai phan chu ky deu dai hon dead time, tranh xung mat canh.
        assert(compare > pwm_dead_ticks);
        assert(compare < pwm_reload - pwm_dead_ticks);
    }
}

static void reach_level(MotorState *motor, int level)
{
    constexpr uint32_t expected_hz[] = {
        0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 35, 40, 45, 50
    };
    const uint32_t target = 1000U * expected_hz[level < 0 ? -level : level];
    for (uint32_t i = 0; i < 55000U; ++i) {
        const uint32_t previous = motor->frequency_millihz;
        const PwmPlan plan = update_motor(motor, level);
        check_plan(plan);
        assert(motor->frequency_millihz <= previous + 1U);
        assert(previous <= motor->frequency_millihz + 1U);
    }
    assert(motor->frequency_millihz == target);
    assert(motor->forward == (level > 0));
}

int main(void)
{
    // Sai AF cua PB15 se mat WL du du lieu CCR van dung.
    GpioRegisters a = {}, b = {};
    a.moder = b.moder = 0xffffffffU;
    a.afrh = 0xabcd0000U;
    b.afrh = 0x000abcdeU;
    b.pupdr = 5U;
    force_pwm_low(&a, &b);
    assert(a.bsrr == 0x07000000U && b.bsrr == 0xe0000000U);
    assert((a.moder & phase_a_modes) == 0x150000U);
    assert((b.moder & phase_b_modes) == 0x54000000U);
    connect_pwm_pins(&a, &b);
    assert(a.afrh == 0xabcd0666U);
    assert(b.afrh == 0x466abcdeU);
    assert((a.moder & phase_a_modes) == 0x2a0000U);
    assert((b.moder & phase_b_modes) == 0xa8000000U);
    assert((a.moder & ~phase_a_modes) == (0xffffffffU & ~phase_a_modes));
    assert((b.moder & ~phase_b_modes) == (0xffffffffU & ~phase_b_modes));
    assert((b.pupdr & 15U) == 5U); // Giu pull-up PB0/PB1.

    volatile uint32_t exticr1 = 0xabcdffffU;
    ExtiRegisters exti = {};
    exti.imr1 = exti.rtsr1 = exti.ftsr1 = 0x100U;
    configure_button_interrupts(&exticr1, &exti);
    assert(exticr1 == 0xabcdff11U);
    assert(exti.imr1 == 0x103U && exti.rtsr1 == 0x103U && exti.ftsr1 == 0x103U);
    assert(exti.pr1 == 3U);

    Tim1Registers timer = {};
    configure_tim1(&timer);
    assert(timer.psc == 0 && timer.arr == 800 && timer.rcr == 1);
    assert(timer.cr1 == 0xa0U && timer.cr2 == 0);
    assert(timer.ccmr1 == 0x6868U && timer.ccmr2 == 0x68U);
    assert(timer.ccer == 0x555U);
    assert(timer.bdtr == 0xc40U && (timer.bdtr & timer_main_output) == 0);
    assert((timer.bdtr & 255U) * 1000000U / timer_clock_hz == 4U);
    assert(timer.dier == 1 && timer.egr == 1 && timer.sr == 0);
    assert(timer.ccr1 == 400 && timer.ccr2 == 400 && timer.ccr3 == 400);

    MotorState motor;
    bool prepared = false;
    const PwmPlan off = update_motor(&motor, 0);
    assert(!off.enabled && motor.frequency_millihz == 0);
    apply_pwm_plan(&timer, &prepared, off);
    const PwmPlan first = update_motor(&motor, 1);
    apply_pwm_plan(&timer, &prepared, first);
    assert(prepared && (timer.bdtr & timer_main_output) == 0);
    // Update tiep theo da nap du ba CCR, luc nay moi duoc mo MOE.
    apply_pwm_plan(&timer, &prepared, update_motor(&motor, 1));
    assert((timer.bdtr & timer_main_output) != 0);
    assert(timer.ccr1 >= 400 && timer.ccr2 <= 400 && timer.ccr3 <= 400);

    for (int level = 1; level <= motor_level_limit; ++level) reach_level(&motor, level);
    // Lenh 0 phai tat ngay, khong doi tan so giam dan.
    apply_pwm_plan(&timer, &prepared, update_motor(&motor, 0));
    assert(!prepared && (timer.bdtr & timer_main_output) == 0);
    assert(motor.frequency_millihz == 0);
    for (int level = -1; level >= -motor_level_limit; --level) reach_level(&motor, level);

    // Doi truc tiep -14 sang +14 can ha 50 Hz ve 0, nghi du 200 ms.
    for (unsigned int i = 0; i < 50000U; ++i) {
        const PwmPlan plan = update_motor(&motor, motor_level_limit);
        assert(!motor.forward);
        assert(plan.enabled == (i != 49999U));
    }
    assert(motor.frequency_millihz == 0 && motor.coast_frames == 2000);
    for (unsigned int i = 0; i < 2000U; ++i) assert(!update_motor(&motor, motor_level_limit).enabled);
    assert(update_motor(&motor, motor_level_limit).enabled && motor.forward);
    assert(motor.frequency_millihz == 1);
    reach_level(&motor, motor_level_limit);
    reach_level(&motor, 1); // Giam muc cung phai dung ramp 10 Hz/s.
    reach_level(&motor, motor_level_limit);

    // Kiem tra toan vong dien, duty cac pha va sai so noi suy sin.
    for (uint32_t i = 0; i < 65536U; ++i) {
        const uint32_t angle = i << 16;
        assert(fabs(sine_q15(angle) - 32767 * sin(i * 6.283185307179586 / 65536)) < 4);
        motor.phase = angle;
        const PwmPlan plan = update_motor(&motor, motor_level_limit);
        check_plan(plan);
        uint16_t minimum = plan.compare[0], maximum = plan.compare[0];
        for (const uint16_t compare : plan.compare) {
            if (compare < minimum) minimum = compare;
            if (compare > maximum) maximum = compare;
        }
        assert(minimum + maximum >= 799 && minimum + maximum <= 801);
    }
    const double measured_hz = double(phase_increment(50000U)) * pwm_frequency_hz / 4294967296.0;
    assert(fabs(measured_hz - 50.0) < 0.00001);
    assert(!update_motor(&motor, motor_level_limit + 1).enabled && motor.frequency_millihz == 0);
    assert(!update_motor(&motor, -motor_level_limit - 1).enabled);
    puts("PASS: 6 GPIO AF routes, EXTI edges, TIM1 timing/dead time, preload start/stop, all levels, ramps, reversal coast, full-angle SVPWM, frequency");
}
