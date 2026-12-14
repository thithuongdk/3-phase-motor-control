#ifndef WEACT_MOTOR_LEVELS_H
#define WEACT_MOTOR_LEVELS_H

#include <stdint.h>

// Bang tan so vat ly cho ca hai chieu, don vi milli-Hz.
constexpr uint32_t motor_level_millihz[] = {
    0, 5000, 10000, 30000, 50000, 70000, 90000, 100000, 200000, 300000, 400000,
    500000, 600000, 700000, 800000, 900000, 1000000
};
constexpr int motor_level_limit = sizeof(motor_level_millihz) / sizeof(motor_level_millihz[0]) - 1;
constexpr uint32_t motor_max_millihz = motor_level_millihz[motor_level_limit];
static_assert(motor_max_millihz <= 1000000U, "Gioi han tan so dien vat ly");

static inline bool valid_motor_level(int level)
{
    return -motor_level_limit <= level && level <= motor_level_limit;
}

#endif
