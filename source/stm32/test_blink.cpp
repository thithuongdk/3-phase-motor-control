/* Test C++ tren PC. assert dung ngay khi chong doi, muc hoac pha LED sai. */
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
    // Giu nut hon mot chu ky LED van chi doi muc mot lan.
    const int8_t accepted = state->level;
    *now += 3600U;
    blink_update(state, *now, increase, !increase);
    assert(state->level == accepted);
    blink_update(state, ++*now, false, false);
    *now += 30U;
    blink_update(state, *now, false, false);
}

int main(void)
{
    BlinkState state = {};
    uint32_t now = 0;
    blink_update(&state, now, false, false);
    assert(state.level == 0 && !state.led_on && state.web_activation == 0);
    now += button_debounce_ms;
    blink_update(&state, now, false, false);
    for (int level = 1; level <= motor_level_limit; ++level) {
        click(&state, &now, true);
        assert(state.level == level);
    }
    click(&state, &now, true);
    assert(state.level == motor_level_limit);
    for (int level = motor_level_limit - 1; level >= -motor_level_limit; --level) {
        click(&state, &now, false);
        assert(state.level == level);
    }
    click(&state, &now, false);
    assert(state.level == -motor_level_limit);
    for (int level = -motor_level_limit + 1; level <= 0; ++level) {
        click(&state, &now, true);
        assert(state.level == level);
    }

    // Rung tiep diem 5 ms qua lai tren ca hai nut phai giu nguyen muc.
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

    // Kiem tung ms trong hai chu ky cua ca 32 mau nhay LED.
    const uint16_t periods[] = {
        0, 3500, 3250, 3000, 2750, 2500, 2250, 2000, 1800, 1600, 1400,
        1200, 1000, 875, 750, 625, 500
    };
    for (int level = -motor_level_limit; level <= motor_level_limit; ++level) {
        if (level == 0) continue;
        const unsigned int period = periods[level < 0 ? -level : level];
        const unsigned int on_time = level > 0 ? period * 3U / 4U : period / 4U;
        state = {};
        state.level = level;
        for (unsigned int tick = 0; tick < 2U * period; ++tick) {
            blink_update(&state, tick, false, false);
            assert(state.led_on == (tick % period < on_time));
        }
    }

    // Kiem chong doi va pha LED qua lan tran SysTick 32 bit.
    state = {};
    now = UINT32_MAX - 20U;
    blink_update(&state, now, false, false);
    blink_update(&state, ++now, true, false);
    now += 30U;
    blink_update(&state, now, true, false);
    assert(state.level == 1 && state.led_on);
    blink_update(&state, now + 2624U, true, false);
    assert(state.led_on);
    blink_update(&state, now + 2625U, true, false);
    assert(!state.led_on);
    state = {};
    state.level = -motor_level_limit;
    state.led_period_started_at = UINT32_MAX - 100U;
    blink_update(&state, 23U, false, false);
    assert(state.led_on);
    blink_update(&state, 24U, false, false);
    assert(!state.led_on);
    // Chuyen mode luon ve muc 0, lenh web chi duoc ap dung trong mode web.
    state = {};
    now = 0;
    blink_update(&state, ++now, true, false);
    now += 100U;
    blink_update(&state, now, true, false);
    assert(state.level == 0 && !state.buttons_armed); // Khong chay khi giu nut luc boot.
    blink_update(&state, ++now, false, false);
    now += button_debounce_ms;
    blink_update(&state, now, false, false, {UsbCommandKind::SetLevel, 16, 0});
    assert(state.level == 0 && state.buttons_armed);
    click(&state, &now, true);
    assert(state.level == 1);
    blink_update(&state, ++now, false, false, {UsbCommandKind::SessionReset, 0, 0});
    assert(state.level == 1 && state.web_activation == 0); // USB khong can cho mode vat ly.
    blink_update(&state, ++now, false, false, {UsbCommandKind::WebMode, 0, 1});
    assert(state.level == 0 && state.web_activation == 1);
    blink_update(&state, ++now, true, false);
    now += 30U;
    blink_update(&state, now, true, false);
    assert(state.level == 0); // Giu nut vat ly khong thay doi mode web.
    blink_update(&state, ++now, true, false, {UsbCommandKind::SetLevel, -16, 1});
    blink_update(&state, ++now, true, false, {UsbCommandKind::SetLevel, 17, 1});
    blink_update(&state, ++now, true, false, {UsbCommandKind::SetLevel, 10, 2});
    assert(state.level == -16);
    blink_update(&state, ++now, true, false, {UsbCommandKind::WebMode, 0, 2});
    assert(state.level == 0 && state.web_activation == 2);
    blink_update(&state, ++now, true, false, {UsbCommandKind::SetLevel, 16, 2});
    now += 400U;
    blink_update(&state, now, true, false, {UsbCommandKind::Ping, 0, 0});
    now += web_mode_timeout_ms - 1;
    blink_update(&state, now, true, false, {UsbCommandKind::SetLevel, -13, 2});
    assert(state.level == -13 && state.web_activation == 2);
    blink_update(&state, ++now, true, false, {UsbCommandKind::Ping, 0, 0});
    assert(state.level == 0 && state.web_activation == 0 && !state.buttons_armed);
    now += 100U;
    blink_update(&state, now, true, false);
    assert(state.level == 0 && !state.buttons_armed);
    blink_update(&state, ++now, false, false);
    now += button_debounce_ms - 1;
    blink_update(&state, now, false, false);
    assert(!state.buttons_armed);
    blink_update(&state, ++now, false, false);
    click(&state, &now, false);
    assert(state.level == -1);

    constexpr UsbCommandKind fallback_reasons[] = {
        UsbCommandKind::PhysicalMode, UsbCommandKind::SessionReset
    };
    for (const UsbCommandKind reason : fallback_reasons) {
        blink_update(&state, ++now, false, false, {UsbCommandKind::WebMode, 0, 3});
        blink_update(&state, ++now, false, false, {UsbCommandKind::SetLevel, 7, 3});
        assert(state.level == 7 && state.web_activation == 3);
        blink_update(&state, ++now, false, false, {reason, 0, 0});
        assert(state.level == 0 && state.web_activation == 0 && !state.buttons_armed);
    }
    now = UINT32_MAX - 300U;
    blink_update(&state, now, false, false, {UsbCommandKind::WebMode, 0, 4});
    blink_update(&state, now + web_mode_timeout_ms - 1, false, false);
    assert(state.web_activation == 4);
    blink_update(&state, now + web_mode_timeout_ms, false, false);
    assert(state.web_activation == 0 && state.level == 0);
    puts("PASS: 33 levels, debounce, mode handoff, heartbeat, USB loss, LED patterns and timer rollover");
}
