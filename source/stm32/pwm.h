#ifndef WEACT_PWM_H
#define WEACT_PWM_H

#include <stdint.h>
#include "motor_levels.h"

// HSI16 cap truc tiep cho TIM1. Dem len/xuong 800 tick tao chu ky 100 us.
// CKD = 0 nen DTG = 64 tao dead time 64 / 16 MHz = 4 us.
constexpr uint32_t timer_clock_hz = 16000000U;
constexpr uint32_t pwm_frequency_hz = 10000U;
constexpr uint16_t pwm_reload = 800U;
constexpr uint16_t pwm_dead_ticks = 64U;
constexpr uint16_t reversal_coast_frames = 2000U; // 200 ms o 10 kHz.
constexpr int32_t vf_base_millihz = 50000;
static_assert(timer_clock_hz / (2U * pwm_reload) == pwm_frequency_hz, "PWM frequency");

// Trang thai chi do ngat TIM1 so huu. Don vi tan so la milli-Hz.
// Moi khung tang/giam 1 milli-Hz, tuong ung 10 Hz/s.
struct MotorState {
    uint32_t frequency_millihz = 0;
    uint32_t phase = 0;               // 0..2^32-1 tuong ung mot vong dien.
    uint16_t coast_frames = 0;
    bool forward = true;
};

// CCR1/2/3 la duty khoa tren U/V/W. TIM1 tu tao ba khoa duoi bo sung.
// enabled = false yeu cau MOE = 0, ca sau ngo ve idle low.
struct PwmPlan {
    uint16_t compare[3] = {pwm_reload / 2, pwm_reload / 2, pwm_reload / 2};
    bool enabled = false;
};

// Bang sin mot phan tu vong, Q15. Dung tinh doi xung cho ca vong 256 mau.
// Chi dung so nguyen de ngat 10 kHz khong can thu vien float/sin.
constexpr int16_t quarter_sine[65] = {
    0, 804, 1608, 2410, 3212, 4011, 4808, 5602, 6393, 7179,
    7962, 8739, 9512, 10278, 11039, 11793, 12539, 13279, 14010, 14732,
    15446, 16151, 16846, 17530, 18204, 18868, 19519, 20159, 20787, 21403,
    22005, 22594, 23170, 23731, 24279, 24811, 25329, 25832, 26319, 26790,
    27245, 27683, 28105, 28510, 28898, 29268, 29621, 29956, 30273, 30571,
    30852, 31113, 31356, 31580, 31785, 31971, 32137, 32285, 32412, 32521,
    32609, 32678, 32728, 32757, 32767
};

static inline int32_t sine_sample(uint32_t index)
{
    index &= 255U;
    const uint32_t offset = index & 63U;
    switch (index >> 6) {
    case 0: return quarter_sine[offset];
    case 1: return quarter_sine[64U - offset];
    case 2: return -quarter_sine[offset];
    default: return -quarter_sine[64U - offset];
    }
}

// Noi suy giua hai mau de goc dien tang lien tuc, ke ca khi qua goc 360 do.
static inline int32_t sine_q15(uint32_t phase)
{
    const uint32_t index = phase >> 24;
    const int32_t fraction = (phase >> 16) & 255U;
    const int32_t first = sine_sample(index);
    return first + (sine_sample(index + 1U) - first) * fraction / 256;
}

// Lam tron frequency * 2^32 / (1000 * 10000) bang phep tinh 32 bit.
// He so 429.49673 co sai so nho hon 1 LSB pha trong dai 0..1000 Hz.
static inline uint32_t phase_increment(uint32_t frequency_millihz)
{
    // Tach tich phan le tai moi 50000 mHz de giu tich duoi 2^32.
    // Moi khoi gop 49673/2 LSB, can giu ca nua LSB khi lam tron.
    const uint32_t coarse = (frequency_millihz / 50000U) * 49673U;
    const uint32_t fine = (frequency_millihz % 50000U) * 49673U;
    return frequency_millihz * 429U + coarse / 2U +
           (fine + (coarse % 2U) * 50000U + 50000U) / 100000U;
}

// Goi dung mot lan moi chu ky PWM. Lenh muc dat nam trong -14..+14.
// Muc 0 tat ngay. Khi doi chieu truc tiep, ha tan so ve 0 va nghi 200 ms.
static inline PwmPlan update_motor(MotorState *state, int level)
{
    PwmPlan plan;
    if (level == 0 || !valid_motor_level(level)) {
        if (state->frequency_millihz != 0) state->coast_frames = reversal_coast_frames;
        state->frequency_millihz = 0;
        state->phase = 0;
        if (state->coast_frames != 0) --state->coast_frames;
        return plan;
    }

    const bool wanted_forward = level > 0;
    const uint32_t magnitude = wanted_forward ? level : -level;

    // Doi huong chi khi da het tan so cu va ket thuc khoang nghi.
    if (state->frequency_millihz == 0) {
        if (state->coast_frames != 0) {
            --state->coast_frames;
            return plan;
        }
        state->forward = wanted_forward;
    }
    const uint32_t target = state->forward == wanted_forward ? motor_level_millihz[magnitude] : 0U;
    if (state->frequency_millihz < target) ++state->frequency_millihz;
    else if (state->frequency_millihz > target) --state->frequency_millihz;
    if (state->frequency_millihz == 0) {
        state->coast_frames = reversal_coast_frames;
        state->phase = 0;
        return plan;
    }

    const uint32_t increment = phase_increment(state->frequency_millihz);
    state->phase = state->forward ? state->phase + increment : state->phase - increment;

    // Cos ba pha lech nhau 120 do. Goc quay co dau quyet dinh thu tu pha.
    const int32_t u = sine_q15(state->phase + 0x40000000U);
    const int32_t v = sine_q15(state->phase + 0x40000000U - 0x55555555U);
    const int32_t w = sine_q15(state->phase + 0x40000000U + 0x55555555U);
    int32_t minimum = u, maximum = u;
    if (v < minimum) minimum = v;
    if (w < minimum) minimum = w;
    if (v > maximum) maximum = v;
    if (w > maximum) maximum = w;
    const int32_t common = -(minimum + maximum) / 2;
    const int32_t reference[3] = {u + common, v + common, w + common};

    // Tang bien do theo V/f den 50 Hz, sau do giu modulation toi da 0.9.
    // Gioi han tan so tinh bien do truoc khi nhan de tich vua trong int32_t.
    const int32_t frequency = int32_t(state->frequency_millihz);
    const int32_t voltage_frequency = frequency < vf_base_millihz ? frequency : vf_base_millihz;
    for (unsigned int i = 0; i < 3; ++i) {
        const int32_t scaled = reference[i] * voltage_frequency / vf_base_millihz;
        plan.compare[i] = uint16_t(pwm_reload / 2 + scaled * 360 / 32768);
    }
    plan.enabled = true;
    return plan;
}

#endif
