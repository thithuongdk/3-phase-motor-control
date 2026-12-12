#ifndef WEACT_USB_CDC_H
#define WEACT_USB_CDC_H

#include <stdint.h>

bool start_usb_telemetry();
void service_usb_telemetry(uint32_t now_ms, uint32_t frequency_millihz);

#endif
