#ifndef WEACT_MOTOR_LEVELS_H
#define WEACT_MOTOR_LEVELS_H

#include <stdint.h>

// Bang tan so vat ly cho ca hai chieu, don vi milli-Hz.
constexpr uint32_t motor_level_millihz[] = {
    0, 3000, 6000, 9000, 12000, 15000, 18000, 21000, 24000,
    27000, 30000, 35000, 40000, 45000, 50000
};
constexpr int motor_level_limit = sizeof(motor_level_millihz) / sizeof(motor_level_millihz[0]) - 1;
constexpr uint32_t motor_max_millihz = motor_level_millihz[motor_level_limit];
static_assert(motor_max_millihz <= 50000U, "Gioi han tan so dien vat ly");

static inline bool valid_motor_level(int level)
{
    return -motor_level_limit <= level && level <= motor_level_limit;
}

#endif
