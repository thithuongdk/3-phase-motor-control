#ifndef WEACT_BLINK_H
#define WEACT_BLINK_H

#include <stdbool.h>
#include <stdint.h>

// Moi nut co bo chong doi rieng. candidate la muc vua doc, stable la muc
// da giu du 30 ms. Thoi diem changed_at chi doi khi candidate thay doi.
typedef struct {
    uint32_t changed_at;
    bool candidate_pressed;
    bool stable_pressed;
} ButtonState;

// Toan bo trang thai ung dung. level co dau, nam trong [-3, +3].
// led_period_started_at la moc dau chu ky. led_on la ket qua dua ra PC6.
typedef struct {
    ButtonState increase;
    ButtonState decrease;
    uint32_t led_period_started_at;
    int8_t level;
    bool led_on;
} BlinkState;

// Tra ve true dung mot lan khi nut chuyen sang NHAN sau 30 ms on dinh.
// Thao tac nha nut cung duoc chong doi. Giu nut tao mot su kien duy nhat.
// now la so ms tu SysTick. Phep tru unsigned hoat dong khi bo dem tran.
static inline bool button_pressed(ButtonState *button, uint32_t now, bool pressed)
{
    if (pressed != button->candidate_pressed) {
        button->candidate_pressed = pressed;
        button->changed_at = now;
    }
    if (button->candidate_pressed == button->stable_pressed ||
        (uint32_t)(now - button->changed_at) < 30U) {
        return false;
    }
    button->stable_pressed = button->candidate_pressed;
    return button->stable_pressed;
}

// Goi moi 1 ms. Dau vao true co nghia la nut da nhan, sau khi doi cuc tinh
// active-low o main.cpp. Ham khong phu thuoc thanh ghi nen test duoc tren PC.
static inline void blink_update(BlinkState *state, uint32_t now,
                                bool increase_pressed, bool decrease_pressed)
{
    const bool increase = button_pressed(&state->increase, now, increase_pressed);
    const bool decrease = button_pressed(&state->decrease, now, decrease_pressed);
    int8_t next_level = state->level;

    // Hai nut cung bi nhan thi giu nguyen muc. Su kien duoc tieu thu, can
    // nha nut roi nhan lai. Muc den bien -3/+3 se dung tai bien do.
    if (increase && !decrease_pressed && next_level < 3) {
        ++next_level;
    }
    if (decrease && !increase_pressed && next_level > -3) {
        --next_level;
    }
    if (next_level != state->level) {
        state->level = next_level;
        // Bat dau chu ky LED moi tai luc doi muc, pha sang di truoc.
        state->led_period_started_at = now;
    }
    if (state->level == 0) {
        state->led_on = false;
        return;
    }

    //                  Do lon muc      1     2    3
    static const uint16_t periods_ms[4] = {0, 2000, 1000, 500};
    const unsigned int magnitude = state->level < 0 ? -state->level : state->level;
    const uint32_t period = periods_ms[magnitude];
    const uint32_t elapsed = (uint32_t)(now - state->led_period_started_at);
    const uint32_t position = elapsed % period;

    // Dua moc ve chu ky hien tai de pha LED lien tuc khi SysTick tran.
    state->led_period_started_at = now - position;
    // Thuan sang 75%, nghich sang 25%. LED tat trong phan chu ky con lai.
    const uint32_t on_time = state->level > 0 ? period * 3U / 4U : period / 4U;
    state->led_on = position < on_time;
}

#endif
