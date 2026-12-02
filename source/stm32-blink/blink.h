#ifndef WEACT_BLINK_H
#define WEACT_BLINK_H

#include <stdbool.h>
#include <stdint.h>

typedef struct {
    uint32_t changed_at;
    bool candidate_pressed;
    bool stable_pressed;
} ButtonState;

typedef struct {
    ButtonState increase;
    ButtonState decrease;
    uint32_t led_period_started_at;
    int8_t level;
    bool led_on;
} BlinkState;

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

static inline void blink_update(BlinkState *state, uint32_t now,
                                bool increase_pressed, bool decrease_pressed)
{
    const bool increase = button_pressed(&state->increase, now, increase_pressed);
    const bool decrease = button_pressed(&state->decrease, now, decrease_pressed);
    int8_t next_level = state->level;
    // Consume both buttons when they are pressed together. Release to re-arm.
    if (increase && !decrease_pressed && next_level < 3) {
        ++next_level;
    }
    if (decrease && !increase_pressed && next_level > -3) {
        --next_level;
    }
    if (next_level != state->level) {
        state->level = next_level;
        state->led_period_started_at = now;
    }
    if (state->level == 0) {
        state->led_on = false;
        return;
    }
    static const uint16_t periods_ms[4] = {0, 2000, 1000, 500};
    const unsigned int magnitude = state->level < 0 ? -state->level : state->level;
    const uint32_t period = periods_ms[magnitude];
    const uint32_t elapsed = (uint32_t)(now - state->led_period_started_at);
    const uint32_t position = elapsed % period;
    // Keep the epoch close to now so SysTick wrap preserves the blink phase.
    state->led_period_started_at = now - position;
    const uint32_t on_time = state->level > 0 ? period * 3U / 4U : period / 4U;
    state->led_on = position < on_time;
}

#endif
