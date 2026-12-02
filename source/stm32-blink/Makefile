CROSS_COMPILE ?= arm-none-eabi-
OUTPUT ?= ../../public/STM32Blink
TARGET = $(OUTPUT)/weact-g431-blink
FLAGS = -mcpu=cortex-m4 -mthumb -mfloat-abi=soft -Os -std=c11 -ffreestanding
FLAGS += -ffunction-sections -fdata-sections -Wall -Wextra -Werror

.PHONY: all test clean
all: $(TARGET).bin $(TARGET).hex

$(TARGET).elf: main.c blink.h startup.S stm32g431cb.ld
	mkdir -p $(OUTPUT)
	$(CROSS_COMPILE)gcc $(FLAGS) -nostdlib -Wl,--gc-sections,-z,noexecstack -T stm32g431cb.ld main.c startup.S -o $@
	$(CROSS_COMPILE)size $@

$(TARGET).bin: $(TARGET).elf
	$(CROSS_COMPILE)objcopy -O binary $< $@

$(TARGET).hex: $(TARGET).elf
	$(CROSS_COMPILE)objcopy -O ihex $< $@

test:
	$(CC) -std=c11 -Wall -Wextra -Werror test_blink.c -o /tmp/weact-g431-test
	/tmp/weact-g431-test
	rm -f /tmp/weact-g431-test

clean:
	rm -f $(TARGET).elf $(TARGET).bin $(TARGET).hex
