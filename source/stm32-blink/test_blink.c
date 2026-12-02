#include <assert.h>
#include <stdio.h>
#include "blink.h"

static void click(BlinkState *state, uint32_t *now, bool increase)
{
    blink_update(state, ++*now, increase, !increase);
    *now += 29U;
    const int8_t previous = state->level;
    blink_update(state, *now, increase, !increase);
    assert(state->level == previous);
    blink_update(state, ++*now, increase, !increase);
    // A held button generates one click.
    const int8_t accepted = state->level;
    *now += 2100U;
    blink_update(state, *now, increase, !increase);
    assert(state->level == accepted);
    blink_update(state, ++*now, false, false);
    *now += 30U;
    blink_update(state, *now, false, false);
}

int main(void)
{
    BlinkState state = {0};
    uint32_t now = 0;
    blink_update(&state, now, false, false);
    assert(state.level == 0 && !state.led_on);
    for (int level = 1; level <= 3; ++level) {
        click(&state, &now, true);
        assert(state.level == level);
    }
    click(&state, &now, true);
    assert(state.level == 3);
    for (int level = 2; level >= -3; --level) {
        click(&state, &now, false);
        assert(state.level == level);
    }
    click(&state, &now, false);
    assert(state.level == -3);
    for (int level = -2; level <= 0; ++level) {
        click(&state, &now, true);
        assert(state.level == level);
    }

    // Contact bounce shorter than 30 ms must be ignored on both buttons.
    for (unsigned int i = 0; i < 10; ++i) {
        now += 5U;
        blink_update(&state, now, i % 2U == 0U, i % 2U != 0U);
        assert(state.level == 0);
    }
    blink_update(&state, ++now, false, false);
    now += 30U;
    blink_update(&state, now, false, false);
    blink_update(&state, ++now, true, true);
    now += 30U;
    blink_update(&state, now, true, true);
    assert(state.level == 0);

    // Check every millisecond of all six blink patterns across two cycles.
    const uint16_t periods[4] = {0, 2000, 1000, 500};
    for (int level = -3; level <= 3; ++level) {
        if (level == 0) continue;
        const unsigned int period = periods[level < 0 ? -level : level];
        const unsigned int on_time = level > 0 ? period * 3U / 4U : period / 4U;
        state = (BlinkState){.level = level};
        for (unsigned int tick = 0; tick < 2U * period; ++tick) {
            blink_update(&state, tick, false, false);
            assert(state.led_on == (tick % period < on_time));
        }
    }

    // Both debounce and LED timing must survive the 32-bit SysTick rollover.
    state = (BlinkState){0};
    now = UINT32_MAX - 20U;
    blink_update(&state, now, true, false);
    now += 30U;
    blink_update(&state, now, true, false);
    assert(state.level == 1 && state.led_on);
    blink_update(&state, now + 1499U, true, false);
    assert(state.led_on);
    blink_update(&state, now + 1500U, true, false);
    assert(!state.led_on);
    state = (BlinkState){.level = -3, .led_period_started_at = UINT32_MAX - 100U};
    blink_update(&state, 23U, false, false);
    assert(state.led_on);
    blink_update(&state, 24U, false, false);
    assert(!state.led_on);
    puts("PASS: seven levels, both limits, two buttons, debounce, held and simultaneous presses, six LED patterns, timer rollover");
}
