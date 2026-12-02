#include <assert.h>
#include <stdio.h>
#include "blink.h"

int main(void)
{
    BlinkState state = {.led_on = true};
    const uint16_t half_period_ms[5] = {1000, 500, 250, 125, 50};
    uint32_t now = 0;
    for (unsigned int speed = 0; speed < 5; ++speed) {
        assert(state.speed == speed);
        const bool initial_led = state.led_on;
        now = state.led_changed_at + half_period_ms[speed] - 1U;
        blink_update(&state, now, false);
        assert(state.led_on == initial_led);
        blink_update(&state, ++now, false);
        assert(state.led_on != initial_led);

        // Simulated contact bounce must not change speed.
        blink_update(&state, now + 1, true);
        blink_update(&state, now + 5, false);
        blink_update(&state, now + 9, true);
        blink_update(&state, now + 38, true);
        assert(state.speed == speed);
        blink_update(&state, now + 39, true);
        assert(state.speed == (speed + 1U) % 5U);
        // Holding the button must not repeat the click.
        blink_update(&state, now + 2000, true);
        assert(state.speed == (speed + 1U) % 5U);
        blink_update(&state, now + 2001, false);
        blink_update(&state, now + 2031, false);
    }
    assert(state.speed == 0);

    // SysTick's 32-bit millisecond counter wraps after about 49 days.
    state = (BlinkState){.led_changed_at = UINT32_MAX - 20U};
    blink_update(&state, UINT32_MAX - 10U, true);
    blink_update(&state, 19U, true);
    assert(state.speed == 1);
    assert(state.led_on);
    blink_update(&state, 518U, true);
    assert(state.led_on);
    blink_update(&state, 519U, true);
    assert(!state.led_on);
    puts("PASS: five rates, click debounce, held button, wrap to level one, timer overflow");
}
