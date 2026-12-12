#include "usb_cdc.h"
#include "motor_levels.h"

namespace {

// STM32G431, RM0440: RCC, CRS va USB device FS. USB SRAM dung truy cap 16 bit.
volatile uint32_t &rcc_apb1_reset = *reinterpret_cast<volatile uint32_t *>(0x40021038U);
volatile uint32_t &rcc_apb1_enable = *reinterpret_cast<volatile uint32_t *>(0x40021058U);
volatile uint32_t &rcc_peripheral_clock = *reinterpret_cast<volatile uint32_t *>(0x40021088U);
volatile uint32_t &rcc_hsi48 = *reinterpret_cast<volatile uint32_t *>(0x40021098U);
volatile uint32_t &crs_control = *reinterpret_cast<volatile uint32_t *>(0x40002000U);
volatile uint32_t &crs_config = *reinterpret_cast<volatile uint32_t *>(0x40002004U);

constexpr uintptr_t usb_base = 0x40005c00U;
volatile uint16_t &usb_control = *reinterpret_cast<volatile uint16_t *>(usb_base + 0x40U);
volatile uint16_t &usb_status = *reinterpret_cast<volatile uint16_t *>(usb_base + 0x44U);
volatile uint16_t &usb_address = *reinterpret_cast<volatile uint16_t *>(usb_base + 0x4cU);
volatile uint16_t &usb_buffer_table = *reinterpret_cast<volatile uint16_t *>(usb_base + 0x50U);
volatile uint16_t &usb_charging = *reinterpret_cast<volatile uint16_t *>(usb_base + 0x58U);

constexpr uint16_t force_reset = 0x0001U;
constexpr uint16_t force_suspend = 0x0008U;
constexpr uint16_t bus_reset = 0x0400U;
constexpr uint16_t bus_suspend = 0x0800U;
constexpr uint16_t bus_wakeup = 0x1000U;
constexpr uint16_t bus_error_flags = 0x6000U;
constexpr uint16_t packet_memory_overrun = 0x4000U;
constexpr uint16_t function_enable = 0x0080U;
constexpr uint16_t dp_pullup = 0x8000U;

constexpr uint16_t transfer_rx = 0x8000U;
constexpr uint16_t transfer_tx = 0x0080U;
constexpr uint16_t rx_toggle = 0x4000U;
constexpr uint16_t tx_toggle = 0x0040U;
constexpr uint16_t rx_mask = 0x3000U;
constexpr uint16_t tx_mask = 0x0030U;
constexpr uint16_t endpoint_setup = 0x0800U;
constexpr uint16_t endpoint_fields = 0x070fU;
constexpr uint16_t control_status_out = 0x0100U;
constexpr uint16_t control_type = 0x0200U;
constexpr uint16_t interrupt_type = 0x0600U;
constexpr uint16_t rx_stall = 0x1000U;
constexpr uint16_t tx_stall = 0x0010U;
constexpr uint16_t rx_nak = 0x2000U;
constexpr uint16_t tx_nak = 0x0020U;
constexpr uint16_t rx_valid = 0x3000U;
constexpr uint16_t tx_valid = 0x0030U;

constexpr uint8_t control_ep = 0U;
constexpr uint8_t telemetry_ep = 1U;
constexpr uint8_t command_ep = 2U;
constexpr uint8_t notification_ep = 3U;
constexpr uint8_t packet_size = 64U;
constexpr uint16_t rx_size_64 = 0x8400U; // BL_SIZE = 1, NUM_BLOCK = 1: hai block 32 byte.
constexpr uint16_t control_tx_buffer = 0x20U;
constexpr uint16_t control_rx_buffer = 0x60U;
constexpr uint16_t telemetry_buffer = 0xa0U;
constexpr uint16_t command_buffer = 0xe0U;
constexpr uint16_t notification_buffer = 0x120U;

constexpr uint8_t device_descriptor[] = {
    18, 1, 0x00, 0x02, 0x02, 0x02, 0, packet_size,
    // VID/PID CDC-ACM dung chung cua Objective Development: dung driver class cua OS.
    0xc0, 0x16, 0xdd, 0x27, 0x00, 0x01, 0, 1, 0, 1
};
constexpr uint8_t configuration_descriptor[] = {
    9, 2, 67, 0, 2, 1, 0, 0x80, 50,                            // 100 mA tu USB
    9, 4, 0, 0, 1, 0x02, 0x02, 0, 0,                            // CDC ACM control
    5, 0x24, 0, 0x20, 0x01,                                     // CDC 1.20
    5, 0x24, 1, 0, 1,                                           // Call management
    4, 0x24, 2, 0x02,                                           // Line coding/control va serial state
    5, 0x24, 6, 0, 1,                                           // Union control 0, data 1
    7, 5, uint8_t(0x80U | notification_ep), 3, 16, 0, 16,        // Interrupt IN
    9, 4, 1, 0, 2, 0x0a, 0, 0, 0,                               // CDC data
    7, 5, command_ep, 2, packet_size, 0, 0,                      // Bulk OUT
    7, 5, uint8_t(0x80U | telemetry_ep), 2, packet_size, 0, 0     // Bulk IN
};
static_assert(sizeof(configuration_descriptor) == configuration_descriptor[2]);
constexpr uint8_t language_descriptor[] = {4, 3, 0x09, 0x04};
constexpr uint8_t product_descriptor[] = {
    48, 3, 'S', 0, 'T', 0, 'M', 0, '3', 0, '2', 0, 'G', 0, '4', 0, '3', 0, '1', 0,
    ' ', 0, 'U', 0, 'S', 0, 'B', 0, ' ', 0, 'T', 0, 'e', 0, 'l', 0, 'e', 0, 'm', 0, 'e', 0,
    't', 0, 'r', 0, 'y', 0
};
static_assert(sizeof(product_descriptor) == product_descriptor[0]);
constexpr uint8_t serial_state[] = {0xa1, 0x20, 0, 0, 0, 0, 2, 0, 3, 0};

struct BufferDescriptor {
    volatile uint16_t tx_address, tx_count, rx_address, rx_count;
};
static_assert(sizeof(BufferDescriptor) == 8U);

enum class ControlStage : uint8_t { idle, data_in, status_out, line_coding, status_in };
enum class AfterStatus : uint8_t { none, address, configuration, control_line_state };
enum class DtrState : uint8_t { unobserved, asserted, closed };

struct ControlTransfer {
    ControlStage stage;
    AfterStatus after_status;
    uint8_t value;
    const uint8_t *next;
    uint16_t remaining;
    bool needs_zero_packet;
};

ControlTransfer control;
bool attached;
bool phy_wait_started;
bool notification_pending;
uint8_t configuration;
uint8_t reply_bytes[2];
uint8_t line_coding[] = {0x00, 0xc2, 0x01, 0, 0, 0, 8}; // 115200 8N1.
uint32_t phy_wait_ms;
uint32_t last_tx_ms;
DtrState dtr_state;
bool session_reset;
uint32_t activation_sequence;
uint32_t requested_activation;
uint32_t transmitting_activation;
uint32_t acknowledged_activation;

// Mot packet 64 byte chua toi da 13 lenh (tinh ca lenh dang do).
constexpr uint8_t queue_capacity = 16U;
UsbCommand commands[queue_capacity];
uint8_t queue_head;
uint8_t queue_count;
uint8_t command_line[7]; // Lon nhat la SET,-14, chua tinh LF.
uint8_t command_length;
bool discard_line;

volatile uint16_t &endpoint(uint8_t number)
{
    return *reinterpret_cast<volatile uint16_t *>(usb_base + 4U * number);
}

volatile uint16_t *packet_memory(uint16_t offset)
{
    return reinterpret_cast<volatile uint16_t *>(0x40006000U + offset);
}

BufferDescriptor &buffer(uint8_t number)
{
    return *reinterpret_cast<BufferDescriptor *>(0x40006000U + 8U * number);
}

// STAT va DTOG doi bit khi ghi 1. CTR chi xoa khi ghi 0.
void endpoint_status(uint8_t number, uint16_t mask, uint16_t status, uint16_t cleared = 0U)
{
    const uint16_t previous = endpoint(number);
    endpoint(number) = (previous & endpoint_fields) |
        ((previous ^ status) & mask) | ((transfer_rx | transfer_tx) & ~cleared);
}

void control_rx_status(uint16_t status, bool status_out, uint16_t cleared = 0U)
{
    const uint16_t previous = endpoint(control_ep);
    endpoint(control_ep) = (previous & (endpoint_fields & ~control_status_out)) |
        (status_out ? control_status_out : 0U) | ((previous ^ status) & rx_mask) |
        ((transfer_rx | transfer_tx) & ~cleared);
}

void reset_endpoint(uint8_t number, uint16_t type, uint16_t status)
{
    endpoint(number) = number | type |
        ((endpoint(number) ^ status) & (rx_mask | tx_mask | rx_toggle | tx_toggle));
}

void reset_session()
{
    queue_head = 0U;
    queue_count = 0U;
    command_length = 0U;
    discard_line = false;
    requested_activation = 0U;
    transmitting_activation = 0U;
    acknowledged_activation = 0U;
    session_reset = true;
    if (configuration != 0U && (endpoint(command_ep) & transfer_rx) != 0U) {
        endpoint_status(command_ep, rx_mask, rx_valid, transfer_rx);
    }
}

template <unsigned Size>
bool command_starts_with(const char (&prefix)[Size])
{
    if (command_length < Size - 1U) return false;
    for (unsigned index = 0U; index < Size - 1U; ++index) {
        if (command_line[index] != uint8_t(prefix[index])) return false;
    }
    return true;
}

bool parse_command(UsbCommand &command)
{
    if (command_length == 4U && command_starts_with("PING")) {
        command = {UsbCommandKind::Ping, 0, 0U};
        return true;
    }
    if (command_length == 6U && command_starts_with("MODE,")) {
        if (command_line[5] == 'F') command = {UsbCommandKind::PhysicalMode, 0, 0U};
        else if (command_line[5] == 'W') command = {UsbCommandKind::WebMode, 0, 0U};
        else return false;
        return true;
    }
    if (command_length < 5U || !command_starts_with("SET,")) return false;
    unsigned index = 4U;
    const bool negative = command_line[index] == '-';
    if (negative) ++index;
    if (index == command_length) return false;
    if (command_line[index] == '0' && (negative || index + 1U != command_length)) return false;
    int level = 0;
    for (; index < command_length; ++index) {
        const uint8_t digit = command_line[index];
        if (digit < '0' || digit > '9') return false;
        level = 10 * level + (digit - '0');
        if (level > motor_level_limit) return false;
    }
    command = {UsbCommandKind::SetLevel, int8_t(negative ? -level : level), 0U};
    return true;
}

bool consume_command_byte(uint8_t byte)
{
    if (byte != '\n') {
        if (command_length < sizeof(command_line)) command_line[command_length++] = byte;
        else discard_line = true;
        return true;
    }

    UsbCommand command;
    const bool parsed = !discard_line && parse_command(command);
    command_length = 0U;
    discard_line = false;
    if (!parsed) return true;
    if (command.kind == UsbCommandKind::SetLevel) {
        if (requested_activation == 0U || acknowledged_activation != requested_activation) return true;
        command.activation = requested_activation;
    } else if (command.kind == UsbCommandKind::WebMode) {
        if (++activation_sequence == 0U) ++activation_sequence;
        requested_activation = activation_sequence;
        acknowledged_activation = 0U;
        command.activation = requested_activation;
    } else if (command.kind == UsbCommandKind::PhysicalMode) {
        requested_activation = 0U;
        acknowledged_activation = 0U;
    }
    if (queue_count == queue_capacity) {
        reset_session();
        return false;
    }
    const unsigned tail = (queue_head + queue_count) % queue_capacity;
    commands[tail] = command;
    ++queue_count;
    return true;
}

void receive_commands()
{
    const uint16_t length = buffer(command_ep).rx_count & 0x03ffU;
    if (length > packet_size) {
        reset_session();
        return;
    }
    if (!session_reset && dtr_state != DtrState::closed) {
        const auto *source = packet_memory(command_buffer);
        for (uint16_t offset = 0U; offset < length; offset += 2U) {
            const uint16_t word = *source++;
            if (!consume_command_byte(uint8_t(word))) return;
            if (offset + 1U < length && !consume_command_byte(uint8_t(word >> 8U))) return;
        }
    }
    // Phan cung giu RX = NAK va PMA on dinh toi khi xu ly xong packet.
    endpoint_status(command_ep, rx_mask, rx_valid, transfer_rx);
}

void transmit(uint8_t number, const uint8_t *data, uint16_t length)
{
    auto *destination = packet_memory(buffer(number).tx_address);
    for (uint16_t offset = 0; offset < length; offset += 2U) {
        uint16_t word = data[offset];
        if (offset + 1U < length) word |= uint16_t(data[offset + 1U]) << 8U;
        *destination++ = word;
    }
    buffer(number).tx_count = length;
    endpoint_status(number, tx_mask, tx_valid);
}

void receive_control(uint8_t *data, uint16_t length)
{
    const auto *source = packet_memory(control_rx_buffer);
    for (uint16_t offset = 0; offset < length; offset += 2U) {
        const uint16_t word = *source++;
        data[offset] = uint8_t(word);
        if (offset + 1U < length) data[offset + 1U] = uint8_t(word >> 8U);
    }
}

void configure_data(uint8_t value)
{
    reset_session();
    dtr_state = DtrState::unobserved;
    configuration = value;
    reset_endpoint(telemetry_ep, 0, value != 0U ? tx_nak : 0U);
    reset_endpoint(command_ep, 0, value != 0U ? rx_valid : 0U);
    reset_endpoint(notification_ep, interrupt_type, value != 0U ? tx_nak : 0U);
    notification_pending = value != 0U;
}

void reset_bus()
{
    control.stage = ControlStage::idle;
    control.after_status = AfterStatus::none;
    usb_buffer_table = 0U;
    buffer(control_ep).tx_address = control_tx_buffer;
    buffer(control_ep).rx_address = control_rx_buffer;
    buffer(control_ep).rx_count = rx_size_64;
    buffer(telemetry_ep).tx_address = telemetry_buffer;
    buffer(command_ep).rx_address = command_buffer;
    buffer(command_ep).rx_count = rx_size_64;
    buffer(notification_ep).tx_address = notification_buffer;
    configure_data(0U);
    reset_endpoint(control_ep, control_type, rx_valid | tx_nak);
    usb_address = function_enable;
}

void stall_control()
{
    control.stage = ControlStage::idle;
    endpoint_status(control_ep, rx_mask | tx_mask, rx_stall | tx_stall);
}

void acknowledge(AfterStatus next = AfterStatus::none, uint8_t value = 0U)
{
    control.stage = ControlStage::status_in;
    control.after_status = next;
    control.value = value;
    transmit(control_ep, nullptr, 0U);
}

void send_control_packet()
{
    const uint16_t length = control.remaining > packet_size ? packet_size : control.remaining;
    const uint8_t *const data = control.next;
    control.next += length;
    control.remaining -= length;
    if (length == 0U) control.needs_zero_packet = false;
    // RM0440: STALL OUT giua cac packet IN, NAK OUT trong packet IN cuoi.
    const bool last = control.remaining == 0U && !control.needs_zero_packet;
    control_rx_status(last ? rx_nak : rx_stall, false);
    transmit(control_ep, data, length);
}

void reply(const uint8_t *data, uint16_t length, uint16_t requested)
{
    if (requested == 0U) {
        acknowledge();
        return;
    }
    control.stage = ControlStage::data_in;
    control.next = data;
    control.remaining = length < requested ? length : requested;
    control.needs_zero_packet = length < requested && length % packet_size == 0U;
    send_control_packet();
}

bool describe(uint16_t value, uint16_t language, uint16_t length)
{
    switch (value) {
    case 0x0100:
        reply(device_descriptor, sizeof(device_descriptor), length);
        return true;
    case 0x0200:
        reply(configuration_descriptor, sizeof(configuration_descriptor), length);
        return true;
    case 0x0300:
        reply(language_descriptor, sizeof(language_descriptor), length);
        return true;
    case 0x0301:
        if (language != 0x0409U) return false;
        reply(product_descriptor, sizeof(product_descriptor), length);
        return true;
    default:
        return false;
    }
}

bool valid_data_endpoint(uint16_t address)
{
    return configuration != 0U && (address == (0x80U | telemetry_ep) ||
        address == command_ep || address == (0x80U | notification_ep));
}

bool endpoint_request(uint16_t request, uint16_t value, uint16_t index, uint16_t length)
{
    const bool is_in = (index & 0x80U) != 0;
    const uint8_t number = uint8_t(index & 0x0fU);
    if (request == 0x8200U && value == 0U && length == 2U) {
        if (index != 0U && index != 0x80U && !valid_data_endpoint(index)) return false;
        const uint16_t mask = is_in ? tx_mask : rx_mask;
        reply_bytes[0] = (endpoint(number) & mask) == (is_in ? tx_stall : rx_stall);
        reply_bytes[1] = 0U;
        reply(reply_bytes, 2U, length);
        return true;
    }
    if ((request != 0x0201U && request != 0x0203U) || value != 0U || length != 0U ||
        !valid_data_endpoint(index)) return false;
    if (number == command_ep) reset_session();
    if (request == 0x0203U) {
        endpoint_status(number, is_in ? tx_mask : rx_mask, is_in ? tx_stall : rx_stall);
    } else {
        reset_endpoint(number, number == notification_ep ? interrupt_type : 0U,
                       is_in ? tx_nak : rx_valid);
        if (number == notification_ep) notification_pending = true;
    }
    acknowledge();
    return true;
}

bool handle_setup(const uint8_t *setup)
{
    const uint16_t request = (uint16_t(setup[0]) << 8U) | setup[1];
    const uint16_t value = setup[2] | (uint16_t(setup[3]) << 8U);
    const uint16_t index = setup[4] | (uint16_t(setup[5]) << 8U);
    const uint16_t length = setup[6] | (uint16_t(setup[7]) << 8U);

    switch (request) {
    case 0x8006: // GET_DESCRIPTOR
        return describe(value, index, length);
    case 0x0005: // SET_ADDRESS, sau status IN.
        if (configuration != 0U || value > 127U || index != 0U || length != 0U) return false;
        acknowledge(AfterStatus::address, uint8_t(value));
        return true;
    case 0x8008: // GET_CONFIGURATION
        if (value != 0U || index != 0U || length != 1U) return false;
        reply(&configuration, 1U, length);
        return true;
    case 0x0009: // SET_CONFIGURATION
        if (value > 1U || index != 0U || length != 0U) return false;
        acknowledge(AfterStatus::configuration, uint8_t(value));
        return true;
    case 0x8000: // GET_STATUS, device
    case 0x8100: // GET_STATUS, interface
        if (value != 0U || length != 2U ||
            (request == 0x8000U ? index != 0U : configuration == 0U || index > 1U)) return false;
        reply_bytes[0] = reply_bytes[1] = 0U;
        reply(reply_bytes, 2U, length);
        return true;
    case 0x810a: // GET_INTERFACE
        if (configuration == 0U || value != 0U || index > 1U || length != 1U) return false;
        reply_bytes[0] = 0U;
        reply(reply_bytes, 1U, length);
        return true;
    case 0x010b: // SET_INTERFACE, chi co alternate setting 0.
        if (configuration == 0U || value != 0U || index > 1U || length != 0U) return false;
        if (index == 0U) {
            reset_endpoint(notification_ep, interrupt_type, tx_nak);
            notification_pending = true;
        } else {
            reset_session();
            reset_endpoint(telemetry_ep, 0U, tx_nak);
            reset_endpoint(command_ep, 0U, rx_valid);
        }
        acknowledge();
        return true;
    case 0x2120: // SET_LINE_CODING
        if (configuration == 0U || value != 0U || index != 0U || length != sizeof(line_coding)) return false;
        control.stage = ControlStage::line_coding;
        return true;
    case 0xa121: // GET_LINE_CODING
        if (configuration == 0U || value != 0U || index != 0U || length != sizeof(line_coding)) return false;
        reply(line_coding, sizeof(line_coding), length);
        return true;
    case 0x2122: // SET_CONTROL_LINE_STATE, theo doi DTR cua driver.
        if (configuration == 0U || index != 0U || length != 0U) return false;
        acknowledge(AfterStatus::control_line_state, uint8_t(value & 1U));
        return true;
    default:
        return endpoint_request(request, value, index, length);
    }
}

void finish_status_in()
{
    if (control.after_status == AfterStatus::address) usb_address = function_enable | control.value;
    if (control.after_status == AfterStatus::configuration) configure_data(control.value);
    if (control.after_status == AfterStatus::control_line_state) {
        if (control.value != 0U) dtr_state = DtrState::asserted;
        else if (dtr_state == DtrState::asserted) {
            dtr_state = DtrState::closed;
            reset_session();
        }
    }
    control.stage = ControlStage::idle;
    control.after_status = AfterStatus::none;
}

void service_control()
{
    const uint16_t status = endpoint(control_ep);
    if (status & transfer_tx) {
        endpoint_status(control_ep, 0U, 0U, transfer_tx);
        if (control.stage == ControlStage::status_in) {
            finish_status_in();
            if ((endpoint(control_ep) & transfer_rx) == 0U) control_rx_status(rx_valid, false);
        } else if ((status & (transfer_rx | endpoint_setup)) != (transfer_rx | endpoint_setup) &&
                   control.stage == ControlStage::data_in) {
            if (control.remaining != 0U || control.needs_zero_packet) {
                send_control_packet();
            } else {
                control.stage = ControlStage::status_out;
                // Cho phep goi OUT rong sau packet IN cuoi.
                control_rx_status(rx_valid, true);
            }
        }
    }
    if ((status & transfer_rx) == 0U) return;

    const uint16_t length = buffer(control_ep).rx_count & 0x03ffU;
    if (status & endpoint_setup) {
        control.stage = ControlStage::idle;
        control.after_status = AfterStatus::none;
        uint8_t setup[8];
        receive_control(setup, sizeof(setup));
        // CTR_RX van giu PMA on dinh cho den khi da doc xong setup.
        const uint16_t previous = endpoint(control_ep);
        endpoint(control_ep) = (previous & (endpoint_fields & ~control_status_out)) |
            ((previous ^ (rx_nak | tx_nak)) & (rx_mask | tx_mask)) | transfer_tx;
        if (length != sizeof(setup) || !handle_setup(setup)) {
            stall_control();
            return;
        }
        if (control.stage == ControlStage::line_coding) endpoint_status(control_ep, rx_mask, rx_valid);
        return;
    }

    if (control.stage == ControlStage::line_coding && length == sizeof(line_coding)) {
        receive_control(line_coding, sizeof(line_coding));
        endpoint_status(control_ep, rx_mask, rx_nak, transfer_rx);
        acknowledge();
    } else if (control.stage == ControlStage::status_out && length == 0U) {
        control.stage = ControlStage::idle;
        control_rx_status(rx_valid, false, transfer_rx);
    } else {
        endpoint_status(control_ep, 0U, 0U, transfer_rx);
        stall_control();
    }
}

uint8_t *append_signed(uint8_t *output, int32_t value)
{
    uint32_t magnitude = uint32_t(value);
    if (value < 0) {
        *output++ = '-';
        magnitude = 0U - magnitude;
    }
    uint8_t digits[10];
    unsigned count = 0;
    do {
        digits[count++] = uint8_t('0' + magnitude % 10U);
        magnitude /= 10U;
    } while (magnitude != 0U);
    while (count != 0U) *output++ = digits[--count];
    return output;
}

void send_telemetry(const UsbTelemetry &telemetry)
{
    constexpr uint8_t prefix[] = {'S', 'T', 'M', '3', '2', 'G', '4', '3', '1', ',', '3', ','};
    uint8_t frame[32];
    uint8_t *out = frame;
    for (const uint8_t byte : prefix) *out++ = byte;
    *out++ = telemetry.web_mode ? 'W' : 'F';
    *out++ = ',';
    out = append_signed(out, telemetry.level);
    *out++ = ',';
    out = append_signed(out, telemetry.applied_millihz);
    *out++ = '\n';
    transmitting_activation = telemetry.web_mode && telemetry.web_activation == requested_activation
                              ? requested_activation : 0U;
    transmit(telemetry_ep, frame, uint16_t(out - frame));
}

} // namespace

bool start_usb_telemetry()
{
    constexpr uint32_t usb_and_crs = (1U << 23) | (1U << 8);
    rcc_hsi48 |= 1U;
    // Motor van chay neu HSI48 khong khoi dong. Khong doi vo han.
    for (unsigned attempt = 0U; (rcc_hsi48 & 2U) == 0U; ++attempt) {
        if (attempt == 16000U) return false;
    }
    rcc_peripheral_clock &= ~(3U << 26); // CLK48SEL = HSI48, khong doi HSI16 cua TIM1.
    rcc_apb1_enable |= usb_and_crs;
    const uint32_t enabled_clocks = rcc_apb1_enable;
    (void)enabled_clocks;
    // Khoi phuc trang thai chuan ca khi ROM DFU chuyen thang vao ung dung.
    rcc_apb1_reset |= usb_and_crs;
    rcc_apb1_reset &= ~usb_and_crs;
    crs_config = (2U << 28) | (34U << 16) | 47999U; // SOF 1 kHz, FELIM = 34, RELOAD = 47999.
    crs_control |= (1U << 6) | (1U << 5); // AUTOTRIMEN, CEN.
    // PHY ket noi truc tiep PA11/PA12 khi bat, MODER giu muc analog sau reset.
    usb_control = force_reset; // Bat transceiver (PDWN = 0), giu FRES de on dinh.
    return true;
}

void service_usb_telemetry(uint32_t now_ms, const UsbTelemetry &telemetry)
{
    if (!attached) {
        // Cho hai tick sau khi bat transceiver truoc khi nha FRES.
        if (!phy_wait_started) {
            phy_wait_ms = now_ms;
            phy_wait_started = true;
        }
        if (now_ms - phy_wait_ms < 2U) return;
        usb_control = 0U;
        usb_status = 0U;
        reset_bus();
        usb_charging = dp_pullup;
        attached = true;
        return;
    }

    const uint16_t status = usb_status;
    if (status & bus_reset) {
        usb_status = 0U;
        usb_control = 0U;
        reset_bus();
        return;
    }
    if (status & (bus_suspend | packet_memory_overrun)) reset_session();
    if (status & bus_wakeup) usb_control = 0U;
    else if (status & bus_suspend) usb_control = force_suspend;
    const uint16_t acknowledged = status & (bus_wakeup | bus_suspend | bus_error_flags);
    if (acknowledged != 0U) usb_status = uint16_t(~acknowledged);
    if (usb_control & force_suspend) return;

    service_control();
    if (configuration == 0U) return;
    const uint16_t telemetry_status = endpoint(telemetry_ep);
    if (telemetry_status & transfer_tx) {
        endpoint_status(telemetry_ep, 0U, 0U, transfer_tx);
        // Host phai nhan duoc trang thai W cua lan chon che do moi nhat truoc SET.
        if (transmitting_activation == requested_activation) acknowledged_activation = transmitting_activation;
        transmitting_activation = 0U;
    }
    if (endpoint(command_ep) & transfer_rx) receive_commands();
    if (endpoint(notification_ep) & transfer_tx) endpoint_status(notification_ep, 0U, 0U, transfer_tx);
    if (notification_pending && (endpoint(notification_ep) & tx_mask) == tx_nak) {
        transmit(notification_ep, serial_state, sizeof(serial_state));
        notification_pending = false;
    }
    if (!session_reset && now_ms - last_tx_ms >= 50U && (telemetry_status & tx_mask) == tx_nak) {
        send_telemetry(telemetry);
        last_tx_ms = now_ms;
    }
}

bool take_usb_session_reset()
{
    const bool reset = session_reset;
    session_reset = false;
    return reset;
}

bool take_usb_command(UsbCommand &command)
{
    if (session_reset) return false;
    while (queue_count != 0U) {
        command = commands[queue_head];
        queue_head = (queue_head + 1U) % queue_capacity;
        --queue_count;
        // MODE moi huy lenh dat cu da vao hang doi nhung chua giao cho motor.
        if (command.kind != UsbCommandKind::SetLevel || command.activation == requested_activation) return true;
    }
    return false;
}
