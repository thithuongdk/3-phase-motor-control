/*
 * WEACT STM32G431CBU6 / QFN48 - Dieu khien 29 muc bang TIM1 SVPWM.
 *
 * NGO VAO
 *   PB0 / B0 / P2.9  / pad 17 : nut TANG, nhan noi GND, pull-up noi.
 *   PB1 / B1 / P2.10 / pad 18 : nut GIAM, nhan noi GND, pull-up noi.
 *   GND / P2.3 hoac P2.4      : chan chung hai nut ngoai.
 *   PC13 / C13                : nut KEY co san tren board.
 *   PB8 / B8                  : nut BOOT0 de vao ROM DFU.
 *   NRST                      : RESET, khoi dong lai o muc 0.
 *
 * NGO RA PWM, ACTIVE HIGH 0..3.3 V
 *   UH / PA8  / P1.10 / pad 30 : TIM1_CH1,  AF6 -> PWM H driver U.
 *   UL / PB13 / P1.6  / pad 26 : TIM1_CH1N, AF6 -> PWM L driver U.
 *   VH / PA9  / P1.11 / pad 31 : TIM1_CH2,  AF6 -> PWM H driver V.
 *   VL / PB14 / P1.7  / pad 27 : TIM1_CH2N, AF6 -> PWM L driver V.
 *   WH / PA10 / P1.12 / pad 32 : TIM1_CH3,  AF6 -> PWM H driver W.
 *   WL / PB15 / P1.8  / pad 28 : TIM1_CH3N, AF4 -> PWM L driver W.
 *   GND board noi COM PHIA DAU VAO PWM cua ba bo driver.
 *   Ngo gate cach ly cua moi driver dung COM/emitter rieng theo so do.
 *
 * LED CHI BAO
 *   PC6 / C6 / P1.9 / pad 29 : LED xanh co san, muc cao bat LED.
 *   LED bao muc DAT. Tan so PWM dang chuyen dan co the chua dat muc nay.
 *   0 tat lien tuc. Am sang 25%, duong sang 75% chu ky.
 *   Chu ky LED giam tu 3000 den 500 ms theo do lon muc.
 *
 * QUY UOC DIEU KHIEN
 *   Muc am chay nghich, muc duong chay thuan. Moi chieu tu 30 den 1000 Hz.
 *   Bien do V/f giu o muc co so tu 50 Hz tro len.
 *   Hai nut di tung muc, chong doi 30 ms. Giu nut chi doi mot muc.
 *   Muc 0 tat ngay ca sau ngo. Tang/giam tan so toi da 10 Hz/s.
 *   Doi chieu ha tan so ve 0, tat PWM va nghi 200 ms truoc chieu moi.
 *   TIM1 tu tao H/L bo sung va dead time 4 us. Carrier doi xung 10 kHz.
 *   Khoi dong o mode nut vat ly, muc 0. Mode web can heartbeat qua USB.
 *
 * LUONG CHAY
 *   HSI16 -> GPIO low -> TIM1/preload -> noi AF -> NVIC -> SysTick.
 *   EXTI0/1 bao canh nut. SysTick 1 ms chong doi va cap nhat LED.
 *   TIM1 100 us tinh ba duty, uu tien cao nhat.
 *   Ngat TIM1 uu tien cao hon SysTick. Main phuc vu USB CDC roi ngu WFI.
 *   Qua han xu ly ngat TIM1 hoac ngoai le se tat PWM, can RESET.
 *   USB CDC va ROM DFU dung PA11/12. SWD dung PA13/14, CLK/DIO, 3V3 va GND.
 *
 * Tham chieu ST RM0440 va DS12589. TIM1_UP_TIM16 la IRQ so 25.
 */
#include "blink.h"
#include "tim1.h"
#include "button_irq.h"
#include "usb_cdc.h"

#define REG32(address) (*(volatile uint32_t *)(address))
#define REG8(address) (*(volatile uint8_t *)(address))
#define RCC_CR       REG32(0x40021000U)
#define RCC_CFGR     REG32(0x40021008U)
#define RCC_AHB2ENR  REG32(0x4002104CU)
#define RCC_APB2RSTR REG32(0x40021040U)
#define RCC_APB2ENR  REG32(0x40021060U)
#define GPIOC_BSRR   REG32(0x48000818U)
#define SYSTICK_CTRL REG32(0xE000E010U)
#define SYSTICK_LOAD REG32(0xE000E014U)
#define SYSTICK_VAL  REG32(0xE000E018U)
#define SYSCFG_EXTICR1 REG32(0x40010008U)
#define SCB_AIRCR    REG32(0xE000ED0CU)
#define SCB_VTOR     REG32(0xE000ED08U)
#define SCB_SHPR3    REG32(0xE000ED20U)
#define NVIC_ISER0   REG32(0xE000E100U)
#define NVIC_ICPR0   REG32(0xE000E280U)
#define NVIC_EXTI0_PRIORITY REG8(0xE000E406U)
#define NVIC_EXTI1_PRIORITY REG8(0xE000E407U)
#define NVIC_TIM1_PRIORITY REG8(0xE000E419U)

static GpioRegisters *const gpio_a = reinterpret_cast<GpioRegisters *>(0x48000000U);
static GpioRegisters *const gpio_b = reinterpret_cast<GpioRegisters *>(0x48000400U);
static GpioRegisters *const gpio_c = reinterpret_cast<GpioRegisters *>(0x48000800U);
static Tim1Registers *const tim1 = reinterpret_cast<Tim1Registers *>(0x40012c00U);
static ExtiRegisters *const exti = reinterpret_cast<ExtiRegisters *>(0x40010400U);
constexpr uint32_t led_pin = 1U << 6;

// Cac word volatile doc/ghi nguyen ven tren Cortex-M4.
// SysTick so huu buttons, TIM1 so huu motor/prepared. Khong dung chung cac struct.
static volatile int requested_level;
static volatile uint32_t milliseconds;
static volatile int32_t applied_frequency_millihz;
static volatile uint32_t web_activation;
// Main ghi du lieu truoc kind. SysTick lay toi da mot lenh moi ms.
static volatile UsbCommandKind pending_usb_kind;
static volatile int8_t pending_usb_level;
static volatile uint32_t pending_usb_activation;
static BlinkState buttons;
static MotorState motor;
static bool prepared;
static int32_t prepared_frequency_millihz;
// Hai EXTI cung uu tien, khong chen nhau. Bo dem tang tren moi canh.
// SysTick so sanh the he thay vi doc/xoa co, tranh mat canh khi bi chen ngat.
static volatile uint32_t button_generation;
static uint32_t sampled_generation;
static uint32_t sampled_button_levels = 3U;

// Tat gate bang timer va GPIO ca khi mot ngat chua duoc xu ly xay ra.
extern "C" __attribute__((noreturn)) void Fault_Handler(void)
{
    __asm volatile ("cpsid i");
    RCC_APB2ENR |= (1U << 11) | 1U;
    RCC_AHB2ENR |= 7U;
    (void)RCC_AHB2ENR;
    tim1->bdtr &= ~timer_main_output;
    force_pwm_low(gpio_a, gpio_b);
    requested_level = 0;
    applied_frequency_millihz = 0;
    web_activation = 0;
    GPIOC_BSRR = led_pin << 16;
    for (;;) __asm volatile ("wfi");
}

extern "C" void EXTI0_IRQHandler(void)
{
    if ((exti->pr1 & 1U) == 0U) return;
    exti->pr1 = 1U;
    ++button_generation;
}

extern "C" void EXTI1_IRQHandler(void)
{
    if ((exti->pr1 & 2U) == 0U) return;
    exti->pr1 = 2U;
    ++button_generation;
}

extern "C" void SysTick_Handler(void)
{
    const uint32_t generation = button_generation;
    if (generation != sampled_generation) {
        sampled_generation = generation;
        sampled_button_levels = gpio_b->idr & 3U;
    }
    // Dung muc da chup khi EXTI bao canh. Moi ms xac nhan on dinh 30 ms
    // va tinh pha LED. GPIO chi duoc doc lai khi nut co canh moi.
    const UsbCommand command = {pending_usb_kind, pending_usb_level, pending_usb_activation};
    pending_usb_kind = UsbCommandKind::None;
    blink_update(&buttons, ++milliseconds,
                 (sampled_button_levels & 1U) == 0U,
                 (sampled_button_levels & 2U) == 0U,
                 command);
    requested_level = buttons.level;
    web_activation = buttons.web_activation;
    // Lenh 0 co hieu luc ngay, ke ca khi duty moi dang cho nap tu preload.
    if (buttons.level == 0) {
        tim1->bdtr &= ~timer_main_output;
        applied_frequency_millihz = 0;
    }
    GPIOC_BSRR = buttons.led_on ? led_pin : led_pin << 16;
}

extern "C" void TIM1_UP_TIM16_IRQHandler(void)
{
    if ((tim1->sr & 1U) == 0U) return;
    tim1->sr = ~1U; // UIF xoa bang ghi 0. Cac co khac duoc giu nguyen.
    const PwmPlan plan = update_motor(&motor, requested_level);
    apply_pwm_plan(tim1, &prepared, plan);
    // CCR cua khung truoc vua nap tu preload. MOE phai bat de co tin hieu ra.
    applied_frequency_millihz = (tim1->bdtr & timer_main_output) != 0U ?
        prepared_frequency_millihz : 0U;
    const int32_t next_frequency = int32_t(motor.frequency_millihz);
    prepared_frequency_millihz = motor.forward ? next_frequency : -next_frequency;
    // Neu mot update moi da toi, CPU da vuot ngan sach 100 us cua khung nay.
    if ((tim1->sr & 1U) != 0U) Fault_Handler();
}

int main(void)
{
    // HSI16, AHB/APB chia 1. TIM1 nhan 16 MHz truc tiep.
    SCB_VTOR = 0x08000000U;
    RCC_CR |= 1U << 8;
    while ((RCC_CR & (1U << 10)) == 0U) {}
    RCC_CFGR = (RCC_CFGR & ~3U) | 1U;
    while ((RCC_CFGR & 12U) != 4U) {}
    RCC_CFGR &= ~((15U << 4) | (7U << 8) | (7U << 11));

    // Cho phep GPIOA/B/C, cap clock va reset rieng TIM1 ve trang thai xac dinh.
    RCC_AHB2ENR |= 7U;
    (void)RCC_AHB2ENR;
    force_pwm_low(gpio_a, gpio_b);
    RCC_APB2ENR |= (1U << 11) | 1U;
    RCC_APB2RSTR |= 1U << 11;
    RCC_APB2RSTR &= ~(1U << 11);

    // PB0/PB1 input pull-up. PC6 push-pull output low de bao muc 0.
    gpio_b->moder &= ~15U;
    gpio_b->pupdr = (gpio_b->pupdr & ~15U) | 5U;
    gpio_c->bsrr = led_pin << 16;
    gpio_c->moder = (gpio_c->moder & ~(3U << 12)) | (1U << 12);
    gpio_c->otyper &= ~led_pin;
    gpio_c->speed &= ~(3U << 12);
    gpio_c->pupdr &= ~(3U << 12);

    // MOE dang tat khi noi alternate function, ca sau ngo deu idle low.
    configure_tim1(tim1);
    connect_pwm_pins(gpio_a, gpio_b);
    // PRIGROUP = 3 de 4 bit priority deu la preemption tren STM32G431.
    SCB_AIRCR = 0x05fa0300U;
    __asm volatile ("dsb\n\tisb");
    configure_button_interrupts(&SYSCFG_EXTICR1, exti);
    sampled_button_levels = gpio_b->idr & 3U;
    NVIC_EXTI0_PRIORITY = NVIC_EXTI1_PRIORITY = 0x40U;
    NVIC_TIM1_PRIORITY = 0;
    NVIC_ICPR0 = (1U << 25) | (1U << 6) | (1U << 7);
    NVIC_ISER0 = (1U << 25) | (1U << 6) | (1U << 7);
    tim1->cr1 |= 1U; // CEN. PWM chi bat sau khi nhan nut chon muc khac 0.

    // SysTick uu tien 0x80, thap hon TIM1. Tat ca du lieu da khoi tao trong startup.S.
    SCB_SHPR3 = (SCB_SHPR3 & 0x00ffffffU) | 0x80000000U;
    SYSTICK_LOAD = 16000U - 1U;
    SYSTICK_VAL = 0U;
    SYSTICK_CTRL = 7U;
    const bool usb_ready = start_usb_telemetry();
    for (;;) {
        if (usb_ready) {
            const uint32_t now = milliseconds;
            const uint32_t activation = web_activation;
            const UsbTelemetry telemetry = {
                activation != 0, int8_t(requested_level), applied_frequency_millihz, activation
            };
            // Khong xuat snapshot neu SysTick vua cap nhat mode hoac muc.
            if (now == milliseconds) service_usb_telemetry(now, telemetry);

            // Mat phien USB huy ca lenh da xep cho nhung chua vao SysTick.
            if (take_usb_session_reset()) {
                pending_usb_kind = UsbCommandKind::SessionReset;
            } else if (pending_usb_kind == UsbCommandKind::None) {
                UsbCommand command;
                if (take_usb_command(command)) {
                    pending_usb_level = command.level;
                    pending_usb_activation = command.activation;
                    pending_usb_kind = command.kind;
                }
            }
        }
        __asm volatile ("wfi");
    }
}
