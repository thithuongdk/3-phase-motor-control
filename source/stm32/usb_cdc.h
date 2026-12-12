#ifndef WEACT_USB_CDC_H
#define WEACT_USB_CDC_H

#include <stdint.h>

enum class UsbCommandKind : uint8_t { None, PhysicalMode, WebMode, SetLevel, Ping, SessionReset };

struct UsbCommand {
    UsbCommandKind kind;
    int8_t level;
    uint32_t activation;
};

struct UsbTelemetry {
    bool web_mode;
    int8_t level;
    int32_t applied_millihz;
    uint32_t web_activation;
};

// Chi goi tu main. Xu ly reset phien truoc khi lay lenh tiep theo.
bool start_usb_telemetry();
void service_usb_telemetry(uint32_t now_ms, const UsbTelemetry &telemetry);
bool take_usb_session_reset();
bool take_usb_command(UsbCommand &command);

#endif
