#ifndef WEACT_BLINK_H
#define WEACT_BLINK_H

#include <stdbool.h>
#include <stdint.h>
#include "motor_levels.h"
#include "usb_cdc.h"

constexpr uint32_t button_debounce_ms = 30;
constexpr uint32_t web_mode_timeout_ms = 750;

// Moi nut co bo chong doi rieng. candidate la muc vua doc, stable la muc
// da giu du 30 ms. Thoi diem changed_at chi doi khi candidate thay doi.
typedef struct {
    uint32_t changed_at;
    bool candidate_pressed;
    bool stable_pressed;
} ButtonState;

// SysTick so huu trang thai dieu khien. Mac dinh la mode nut vat ly o muc 0.
// led_period_started_at la moc dau chu ky. led_on la ket qua dua ra PC6.
typedef struct {
    ButtonState increase;
    ButtonState decrease;
    uint32_t web_activation;
    uint32_t last_heartbeat_at;
    uint32_t led_period_started_at;
    int8_t level;
    bool led_on;
    bool buttons_armed;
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
        (uint32_t)(now - button->changed_at) < button_debounce_ms) {
        return false;
    }
    button->stable_pressed = button->candidate_pressed;
    return button->stable_pressed;
}

// Goi moi 1 ms. Dau vao true co nghia la nut da nhan, sau khi doi cuc tinh
// active-low o main.cpp. Ham khong phu thuoc thanh ghi nen test duoc tren PC.
static inline void blink_update(BlinkState *state, uint32_t now,
                                bool increase_pressed, bool decrease_pressed,
                                UsbCommand command = {})
{
    const bool increase = button_pressed(&state->increase, now, increase_pressed);
    const bool decrease = button_pressed(&state->decrease, now, decrease_pressed);
    int8_t next_level = state->level;

    if (state->web_activation != 0 && (now - state->last_heartbeat_at >= web_mode_timeout_ms ||
                                      command.kind == UsbCommandKind::PhysicalMode ||
                                      command.kind == UsbCommandKind::SessionReset)) {
        state->web_activation = 0;
        state->buttons_armed = false;
        next_level = 0;
    } else if (command.kind == UsbCommandKind::WebMode && command.activation != 0) {
        state->web_activation = command.activation;
        state->last_heartbeat_at = now;
        next_level = 0;
    } else if (state->web_activation != 0) {
        if (command.kind == UsbCommandKind::Ping) state->last_heartbeat_at = now;
        if (command.kind == UsbCommandKind::SetLevel &&
            command.activation == state->web_activation && valid_motor_level(command.level)) {
            next_level = command.level;
        }
    } else if (!state->buttons_armed) {
        // Nut giu khi khoi dong hoac doi mode phai nha on dinh truoc khi nhan lai.
        state->buttons_armed = !increase_pressed && !decrease_pressed &&
            now - state->increase.changed_at >= button_debounce_ms &&
            now - state->decrease.changed_at >= button_debounce_ms;
    } else {
        // Hai nut cung bi nhan thi giu nguyen muc. Giu nut chi tao mot su kien.
        if (increase && !decrease_pressed && next_level < motor_level_limit) ++next_level;
        if (decrease && !increase_pressed && next_level > -motor_level_limit) --next_level;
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

    static constexpr uint16_t periods_ms[] = {
        0, 3500, 3250, 3000, 2750, 2500, 2250, 2000, 1800, 1600, 1400,
        1200, 1000, 875, 750, 625, 500
    };
    static_assert(sizeof(periods_ms) / sizeof(periods_ms[0]) == motor_level_limit + 1,
                  "Chu ky LED cho moi muc");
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
