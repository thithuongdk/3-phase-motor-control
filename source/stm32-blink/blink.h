#ifndef WEACT_BLINK_H
#define WEACT_BLINK_H

#include <stdbool.h>
#include <stdint.h>

typedef struct {
    uint32_t button_changed_at;
    uint32_t led_changed_at;
    uint8_t speed;
    bool candidate_pressed;
    bool stable_pressed;
    bool led_on;
} BlinkState;

static inline void blink_update(BlinkState *state, uint32_t now, bool pressed)
{
    // Half periods. One complete on/off cycle lasts twice this duration.
    static const uint16_t half_period_ms[5] = {1000, 500, 250, 125, 50};

    if (pressed != state->candidate_pressed) {
        state->candidate_pressed = pressed;
        state->button_changed_at = now;
    }
    if (state->candidate_pressed != state->stable_pressed &&
        (uint32_t)(now - state->button_changed_at) >= 30U) {
        state->stable_pressed = state->candidate_pressed;
        if (state->stable_pressed) {
            state->speed = (state->speed + 1U) % 5U;
            state->led_on = true;
            state->led_changed_at = now;
        }
    }
    if ((uint32_t)(now - state->led_changed_at) >= half_period_ms[state->speed]) {
        state->led_on = !state->led_on;
        state->led_changed_at = now;
    }
}

#endif
