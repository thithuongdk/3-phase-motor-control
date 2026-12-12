# Bien dich C++17 cho Cortex-M4, bo khoi tao tu dong va thu vien C++ runtime.
# startup.S va linker script tu quan ly vector ngat, RAM, Flash va diem vao.
CROSS_COMPILE ?= arm-none-eabi-
OUTPUT ?= ../../public/STM32Blink
TARGET = $(OUTPUT)/weact-g431-blink
FLAGS = -mcpu=cortex-m4 -mthumb -mfloat-abi=soft -Os -std=c++17 -ffreestanding
FLAGS += -fno-exceptions -fno-rtti -ffunction-sections -fdata-sections
FLAGS += -Wall -Wextra -Werror

.PHONY: all test clean
all: $(TARGET).bin $(TARGET).hex

# Ten file phat hanh duoc giu co dinh cho cac link tai tren web.
$(TARGET).elf: main.cpp blink.h motor_levels.h pwm.h tim1.h button_irq.h usb_cdc.cpp usb_cdc.h startup.S stm32g431cb.ld Makefile
	mkdir -p $(OUTPUT)
	$(CROSS_COMPILE)g++ $(FLAGS) -nostdlib -Wl,--gc-sections,-z,noexecstack -T stm32g431cb.ld main.cpp usb_cdc.cpp startup.S -o $@
	$(CROSS_COMPILE)size $@

$(TARGET).bin: $(TARGET).elf
	$(CROSS_COMPILE)objcopy -O binary $< $@

$(TARGET).hex: $(TARGET).elf
	$(CROSS_COMPILE)objcopy -O ihex $< $@

# Test logic tren may tinh bang C++17, dung cung blink.h voi firmware.
test:
	$(CXX) -std=c++17 -Wall -Wextra -Werror test_blink.cpp -o /tmp/weact-g431-test
	/tmp/weact-g431-test
	$(CXX) -std=c++17 -Wall -Wextra -Werror test_pwm.cpp -o /tmp/weact-g431-pwm-test
	/tmp/weact-g431-pwm-test
	rm -f /tmp/weact-g431-test /tmp/weact-g431-pwm-test

# Chi xoa cac san pham build cua firmware trong OUTPUT.
clean:
	rm -f $(TARGET).elf $(TARGET).bin $(TARGET).hex
